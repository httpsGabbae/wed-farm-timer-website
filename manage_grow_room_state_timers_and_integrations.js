(function registerGrowRoomEngineModule(globalScope) {
  "use strict";

  const mathModule =
    globalScope && globalScope.RobRunGrowRoom && globalScope.RobRunGrowRoom.math
      ? globalScope.RobRunGrowRoom.math
      : typeof require === "function"
        ? require("./calculate_timers_payouts_and_screenshot_bars.js")
        : null;

  if (!mathModule) {
    throw new Error("calculate_timers_payouts_and_screenshot_bars.js must load before engine.");
  }

  const {
    MAX_TABLES_PER_ROOM,
    MAX_BUSHES_PER_TABLE,
    MAX_NOTORIETY_BONUS_PERCENT,
    HARVEST_WARNING_SECONDS,
    MINIMUM_CYCLE_SECONDS,
    STORAGE_KEY,
    RAILWAY_SYNC_STORAGE_KEY,
    UI_PREFERENCES_STORAGE_KEY,
    clampBoosterCount,
    mapBushCountsToSixSlots,
    mapSixSlotsToBushCounts,
    calculateTotalBoosterPercent,
    calculateGrowCycleSeconds,
    calculateTableProfitEstimates,
    formatDurationShort,
    formatClockCountdown,
    parseMinutesOrClockInput,
    detectGrowProgressBarsFromRgba,
    calculateRemainingSecondsFromGrowthPercent,
    normalizeRailwayApiUrl,
    isValidDiscordWebhookUrl,
    createEmptyTableRecord,
    createDefaultRoomState,
    sanitizeLoadedRoomState,
    sanitizeUiPreferences,
  } = mathModule;

  const VALID_SLOT_RARITIES = ["empty", "uncommon", "epic", "legendary"];
  const VALID_BUSH_FIELDS = ["uncommonBushCount", "epicBushCount", "legendaryBushCount"];
  const TICK_INTERVAL_MS = 1000;
  const RAILWAY_POLL_INTERVAL_MS = 10000;
  const TEST_ALARM_DELAY_SECONDS = 5;
  const BUSH_SYNC_DEBOUNCE_MS = 250;

  const eventListeners = {
    stateChange: new Set(),
    tick: new Set(),
    connectionChange: new Set(),
    screenshotChange: new Set(),
    toast: new Set(),
  };

  let isEngineInitialized = false;
  let masterTickIntervalId = null;
  let railwayPollIntervalId = null;
  let testAlarmCountdownIntervalId = null;
  let testAlarmTimeoutId = null;

  let roomState = createDefaultRoomState();
  let railwayConfig = { apiUrl: "", passcode: "", farmId: null, actorName: "" };
  let uiPreferences = { activeView: "overview", sidebarCollapsed: false };

  let railwayStatus = "disconnected";
  let availableRailwayFarms = [];
  let availableDiscordTargets = {
    channels: [],
    roles: [],
    members: [],
    membersIntentEnabled: false,
  };
  let currentRailwayFarmMeta = {
    channelId: null,
    ownerUserId: null,
    pingRoleId: null,
    farmMode: null,
  };
  let isSyncRequestInFlight = false;
  let inFlightBushSyncCount = 0;
  let lastRailwaySyncedAtMs = null;
  let lastRailwayError = null;
  let railwayFeedbackMessage = "";
  let railwayFeedbackTone = "neutral";

  let isTestAlarmArmed = false;
  let testAlarmSecondsLeft = 0;
  let sharedAudioContext = null;
  let harvestActionInFlight = false;
  let nextToastSequenceId = 1;
  let lastObservedReadyCount = 0;

  const tableErrorsByNumber = new Map();
  const notifiedWarningCycleKeys = new Set();
  const notifiedReadyCycleKeys = new Set();
  const pendingBushSyncByTable = new Map();

  let screenshotSession = createEmptyScreenshotSession(1);

  function createEmptyScreenshotSession(targetTableNumber) {
    return {
      targetTableNumber: targetTableNumber || 1,
      imageElement: null,
      imageWidth: 0,
      imageHeight: 0,
      cropBoxNormalized: null,
      detectedBars: [],
      medianGrowthPercent: null,
      suggestedRemainingSeconds: null,
      manualTimeText: "",
      hasAttemptedScan: false,
      statusMessage: "",
      statusTone: "neutral",
    };
  }

  function hasWindowStorage() {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  }

  function isRailwayConnected() {
    return railwayStatus === "connected" && railwayConfig.farmId !== null;
  }

  function isRailwayAuthenticated() {
    return railwayStatus === "connected" || railwayStatus === "authenticated_no_farm";
  }

  function emitEvent(eventName, payload) {
    const listeners = eventListeners[eventName];
    if (!listeners || listeners.size === 0) {
      return;
    }
    listeners.forEach((listener) => {
      try {
        listener(payload);
      } catch {
        // Keep engine loop resilient against subscriber errors
      }
    });
  }

  function emitToast(tone, title, message) {
    const toastPayload = {
      id: nextToastSequenceId,
      tone: tone || "info",
      title: String(title || ""),
      message: String(message || ""),
    };
    nextToastSequenceId += 1;
    emitEvent("toast", toastPayload);
  }

  function subscribe(eventName, listener) {
    if (!eventListeners[eventName] || typeof listener !== "function") {
      return function noopUnsubscribe() {};
    }
    eventListeners[eventName].add(listener);
    return function unsubscribe() {
      eventListeners[eventName].delete(listener);
    };
  }

  function loadRoomStateFromStorage() {
    if (!hasWindowStorage()) {
      return createDefaultRoomState();
    }
    try {
      const savedText = window.localStorage.getItem(STORAGE_KEY);
      if (!savedText) {
        return createDefaultRoomState();
      }
      const parsed = JSON.parse(savedText);
      return sanitizeLoadedRoomState(parsed);
    } catch {
      return createDefaultRoomState();
    }
  }

  function saveRoomStateToStorage() {
    if (!hasWindowStorage() || isRailwayConnected()) {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(roomState));
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  function saveLocalNotificationPreferencesOnly() {
    if (!hasWindowStorage()) {
      return;
    }
    if (!isRailwayConnected()) {
      saveRoomStateToStorage();
      return;
    }
    try {
      const existingLocalState = loadRoomStateFromStorage();
      existingLocalState.soundEnabled = Boolean(roomState.soundEnabled);
      existingLocalState.discordWebhookUrl = roomState.discordWebhookUrl || "";
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(existingLocalState));
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  function loadRailwayConfigFromStorage() {
    const emptyConfig = { apiUrl: "", passcode: "", farmId: null, actorName: "" };
    if (!hasWindowStorage()) {
      return emptyConfig;
    }
    try {
      const savedText = window.localStorage.getItem(RAILWAY_SYNC_STORAGE_KEY);
      if (!savedText) {
        return emptyConfig;
      }
      const parsed = JSON.parse(savedText);
      if (!parsed || typeof parsed !== "object") {
        return emptyConfig;
      }
      return {
        apiUrl: typeof parsed.apiUrl === "string" ? parsed.apiUrl : "",
        passcode: typeof parsed.passcode === "string" ? parsed.passcode : "",
        farmId: Number.isInteger(parsed.farmId) ? parsed.farmId : null,
        actorName: typeof parsed.actorName === "string" ? parsed.actorName : "",
      };
    } catch {
      return emptyConfig;
    }
  }

  function saveRailwayConfigToStorage() {
    if (!hasWindowStorage()) {
      return;
    }
    try {
      window.localStorage.setItem(RAILWAY_SYNC_STORAGE_KEY, JSON.stringify(railwayConfig));
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  function loadUiPreferencesFromStorage() {
    if (!hasWindowStorage()) {
      return sanitizeUiPreferences(null);
    }
    try {
      const savedText = window.localStorage.getItem(UI_PREFERENCES_STORAGE_KEY);
      if (!savedText) {
        return sanitizeUiPreferences(null);
      }
      return sanitizeUiPreferences(JSON.parse(savedText));
    } catch {
      return sanitizeUiPreferences(null);
    }
  }

  function saveUiPreferencesToStorage() {
    if (!hasWindowStorage()) {
      return;
    }
    try {
      window.localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify(uiPreferences));
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  function getBrowserNotificationPermission() {
    if (typeof Notification === "undefined") {
      return "unsupported";
    }
    if (Notification.permission === "granted" || Notification.permission === "denied") {
      return Notification.permission;
    }
    return "default";
  }

  function findTableByNumber(tableNumber) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    return roomState.tables.find((table) => table.tableNumber === targetNumber) || null;
  }

  function findNextAvailableTableNumber() {
    const usedNumbers = new Set(roomState.tables.map((table) => table.tableNumber));
    let candidate = 1;
    while (usedNumbers.has(candidate) && candidate <= MAX_TABLES_PER_ROOM) {
      candidate += 1;
    }
    return candidate <= MAX_TABLES_PER_ROOM ? candidate : null;
  }

  function ensureScreenshotTargetTableValid() {
    const exists = roomState.tables.some(
      (table) => table.tableNumber === screenshotSession.targetTableNumber
    );
    if (!exists && roomState.tables.length > 0) {
      screenshotSession.targetTableNumber = roomState.tables[0].tableNumber;
    }
  }

  function getTableCycleAndProfit(tableRecord) {
    const cycleSeconds = calculateGrowCycleSeconds(
      tableRecord.fanCount,
      tableRecord.waterPumpCount,
      tableRecord.uvLampCount,
      roomState.formulaMode,
      tableRecord.customDurationMinutes
    );
    const baseProfit = calculateTableProfitEstimates(
      tableRecord.uncommonBushCount,
      tableRecord.epicBushCount,
      tableRecord.legendaryBushCount,
      roomState.notorietyBonusPercent,
      cycleSeconds
    );
    return {
      cycleSeconds,
      profit: {
        ...baseProfit,
        projectedDailyDollars: baseProfit.averageHourlyDollars * 24,
      },
    };
  }

  function computeLiveTablesAndMetrics(nowMs) {
    const tablesLive = [];
    const tablesLiveByNumber = {};

    let runningCount = 0;
    let readyCount = 0;
    let idleCount = 0;
    let emptyCount = 0;
    let totalBushesPlanted = 0;
    let soonestTableNumber = null;
    let soonestReadySeconds = null;
    let soonestReadyAtMs = null;
    let combinedHourlyDollars = 0;
    let activeHourlyDollars = 0;

    for (const tableRecord of roomState.tables) {
      const { cycleSeconds, profit } = getTableCycleAndProfit(tableRecord);
      const totalBoosterPercent = calculateTotalBoosterPercent(
        tableRecord.fanCount,
        tableRecord.waterPumpCount,
        tableRecord.uvLampCount
      );
      const slots = mapBushCountsToSixSlots(tableRecord);
      const isRunning = Boolean(
        tableRecord.isTimerRunning && Number.isFinite(Number(tableRecord.timerReadyAtMs))
      );
      const rawRemainingSeconds = isRunning
        ? (tableRecord.timerReadyAtMs - nowMs) / 1000
        : cycleSeconds;
      const isReady = isRunning && rawRemainingSeconds <= 0;
      const remainingSeconds = isRunning ? Math.max(0, rawRemainingSeconds) : cycleSeconds;

      let progressPercent = 0;
      if (isReady) {
        progressPercent = 100;
      } else if (isRunning) {
        const fallbackWindowMs = Math.max(1000, cycleSeconds * 1000);
        const totalWindowMs = Number.isFinite(Number(tableRecord.timerStartedAtMs))
          ? Math.max(1000, tableRecord.timerReadyAtMs - tableRecord.timerStartedAtMs)
          : fallbackWindowMs;
        const effectiveStartMs = Number.isFinite(Number(tableRecord.timerStartedAtMs))
          ? tableRecord.timerStartedAtMs
          : tableRecord.timerReadyAtMs - totalWindowMs;
        const elapsedMs = Math.max(0, nowMs - effectiveStartMs);
        progressPercent = Math.min(100, (elapsedMs / totalWindowMs) * 100);
      }

      const tableError = tableErrorsByNumber.get(tableRecord.tableNumber) || null;
      let status = "idle";
      if (tableError) {
        status = "error";
      } else if (isReady) {
        status = "ready";
      } else if (isRunning) {
        status = "running";
      } else if (profit.totalBushCount === 0) {
        status = "empty";
      }

      if (isReady) {
        readyCount += 1;
        activeHourlyDollars += profit.averageHourlyDollars;
      } else if (isRunning) {
        runningCount += 1;
        activeHourlyDollars += profit.averageHourlyDollars;
        if (soonestReadySeconds === null || remainingSeconds < soonestReadySeconds) {
          soonestReadySeconds = remainingSeconds;
          soonestTableNumber = tableRecord.tableNumber;
          soonestReadyAtMs = tableRecord.timerReadyAtMs;
        }
      } else if (profit.totalBushCount === 0) {
        emptyCount += 1;
      } else {
        idleCount += 1;
      }

      totalBushesPlanted += profit.totalBushCount;
      combinedHourlyDollars += profit.averageHourlyDollars;

      const liveRecord = {
        ...tableRecord,
        cycleSeconds,
        totalBoosterPercent,
        profit,
        slots,
        status,
        isRunning,
        isReady,
        remainingSeconds,
        progressPercent,
        expectedReadyAtMs: isRunning ? tableRecord.timerReadyAtMs : null,
        tableError,
      };
      tablesLive.push(liveRecord);
      tablesLiveByNumber[tableRecord.tableNumber] = liveRecord;
    }

    const chronologicalSchedule = [...tablesLive].sort((firstTable, secondTable) => {
      const firstRank = firstTable.isReady ? 0 : firstTable.isRunning ? 1 : 2;
      const secondRank = secondTable.isReady ? 0 : secondTable.isRunning ? 1 : 2;
      if (firstRank !== secondRank) {
        return firstRank - secondRank;
      }
      if (firstRank < 2 && firstTable.expectedReadyAtMs !== secondTable.expectedReadyAtMs) {
        return firstTable.expectedReadyAtMs - secondTable.expectedReadyAtMs;
      }
      return firstTable.tableNumber - secondTable.tableNumber;
    });

    const roomMetrics = {
      nowMs,
      activeTableCount: runningCount + readyCount,
      runningCount,
      readyCount,
      idleCount,
      emptyCount,
      totalTableCount: roomState.tables.length,
      maxTables: MAX_TABLES_PER_ROOM,
      totalBushesPlanted,
      maxBushCapacity: roomState.tables.length * MAX_BUSHES_PER_TABLE,
      soonestTableNumber,
      soonestReadySeconds,
      soonestReadyAtMs,
      combinedHourlyDollars,
      activeHourlyDollars,
      projectedDailyDollars: combinedHourlyDollars * 24,
      activeProjectedDailyDollars: activeHourlyDollars * 24,
      totalHarvestCount: roomState.totalHarvestCount,
      estimatedCumulativeEarnings: roomState.estimatedCumulativeEarnings,
      chronologicalSchedule,
    };

    return { tablesLive, tablesLiveByNumber, roomMetrics };
  }

  function hasPendingBushSyncs() {
    return pendingBushSyncByTable.size > 0;
  }

  function clearAllPendingBushSyncTimers() {
    pendingBushSyncByTable.forEach((entry) => {
      if (entry.timerId !== null) {
        clearTimeout(entry.timerId);
        entry.timerId = null;
      }
    });
    pendingBushSyncByTable.clear();
  }

  function buildRailwaySnapshot() {
    const activeFarmRecord = availableRailwayFarms.find(
      (farm) => farm.farmId === railwayConfig.farmId
    );
    return {
      status: railwayStatus,
      isConnected: isRailwayConnected(),
      isAuthenticated: isRailwayAuthenticated(),
      isSyncInFlight: isSyncRequestInFlight || inFlightBushSyncCount > 0,
      config: {
        apiUrl: railwayConfig.apiUrl || "",
        hasPasscode: Boolean(railwayConfig.passcode),
        passcodeValue: railwayConfig.passcode || "",
        farmId: railwayConfig.farmId,
        actorName: railwayConfig.actorName || "",
      },
      availableFarms: availableRailwayFarms.map((farm) => ({ ...farm })),
      activeFarmName: activeFarmRecord ? activeFarmRecord.farmName : null,
      currentFarmMeta: { ...currentRailwayFarmMeta },
      discordTargets: {
        channels: [...availableDiscordTargets.channels],
        roles: [...availableDiscordTargets.roles],
        members: [...availableDiscordTargets.members],
        membersIntentEnabled: Boolean(availableDiscordTargets.membersIntentEnabled),
      },
      lastSyncedAtMs: lastRailwaySyncedAtMs,
      lastError: lastRailwayError,
      feedbackMessage: railwayFeedbackMessage,
      feedbackTone: railwayFeedbackTone,
    };
  }

  function buildScreenshotSnapshot() {
    ensureScreenshotTargetTableValid();
    const hasImage = Boolean(screenshotSession.imageElement);
    const parsedManualSeconds = parseMinutesOrClockInput(screenshotSession.manualTimeText);
    const isReadyToConfirm = Boolean(parsedManualSeconds);

    let currentStep = 1;
    if (hasImage) {
      if (isReadyToConfirm) {
        currentStep = 6;
      } else if (screenshotSession.hasAttemptedScan) {
        currentStep = 5;
      } else if (screenshotSession.cropBoxNormalized) {
        currentStep = 4;
      } else {
        currentStep = 3;
      }
    } else if (isReadyToConfirm) {
      currentStep = 6;
    }

    return {
      targetTableNumber: screenshotSession.targetTableNumber,
      hasImage,
      imageWidth: screenshotSession.imageWidth,
      imageHeight: screenshotSession.imageHeight,
      imageElement: screenshotSession.imageElement,
      cropBoxNormalized: screenshotSession.cropBoxNormalized
        ? { ...screenshotSession.cropBoxNormalized }
        : null,
      detectedBars: screenshotSession.detectedBars.map((bar) => ({ ...bar })),
      medianGrowthPercent: screenshotSession.medianGrowthPercent,
      suggestedRemainingSeconds: screenshotSession.suggestedRemainingSeconds,
      manualTimeText: screenshotSession.manualTimeText,
      statusMessage: screenshotSession.statusMessage,
      statusTone: screenshotSession.statusTone,
      currentStep,
      isReadyToConfirm,
    };
  }

  function getSnapshot(nowMs = Date.now()) {
    const { tablesLive, roomMetrics } = computeLiveTablesAndMetrics(nowMs);
    return {
      roomState: {
        ...roomState,
        tables: roomState.tables.map((table) => ({ ...table })),
        recentHarvests: roomState.recentHarvests.map((entry) => ({ ...entry })),
      },
      tablesLive,
      roomMetrics,
      railway: buildRailwaySnapshot(),
      notifications: {
        browserPermission: getBrowserNotificationPermission(),
        warningFiveMinutesEnabled: Boolean(roomState.warningFiveMinutesEnabled),
        harvestWarningSeconds: HARVEST_WARNING_SECONDS,
        soundEnabled: Boolean(roomState.soundEnabled),
        hasWebhook: Boolean(roomState.discordWebhookUrl),
        webhookUrlValue: roomState.discordWebhookUrl || "",
        isTestAlarmArmed,
        testAlarmSecondsLeft,
        webhookBypassedByRailway: isRailwayConnected(),
      },
      screenshot: buildScreenshotSnapshot(),
      uiPreferences: { ...uiPreferences },
    };
  }

  function updateDocumentTitleFromMetrics(roomMetrics) {
    if (typeof document === "undefined") {
      return;
    }
    if (roomMetrics.readyCount > 0) {
      document.title = `READY (${roomMetrics.readyCount}) — ROB RUN`;
    } else if (roomMetrics.soonestReadySeconds !== null && roomMetrics.soonestTableNumber !== null) {
      document.title = `${formatClockCountdown(roomMetrics.soonestReadySeconds)} T${roomMetrics.soonestTableNumber} — ROB RUN`;
    } else {
      document.title = "ROB RUN Grow Room Timer";
    }
  }

  function playAlertChime(isReadyTone) {
    if (!roomState.soundEnabled || typeof window === "undefined") {
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }
    try {
      if (!sharedAudioContext || sharedAudioContext.state === "closed") {
        sharedAudioContext = new AudioContextClass();
      }
      if (sharedAudioContext.state === "suspended") {
        sharedAudioContext.resume().catch(() => {});
      }

      const notes = isReadyTone ? [587.33, 880.0, 1174.66] : [523.25, 659.25];
      notes.forEach((frequency, index) => {
        const oscillator = sharedAudioContext.createOscillator();
        const gainNode = sharedAudioContext.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.value = frequency;
        const startTime = sharedAudioContext.currentTime + index * 0.14;
        gainNode.gain.setValueAtTime(0.001, startTime);
        gainNode.gain.exponentialRampToValueAtTime(0.18, startTime + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + 0.24);
        oscillator.connect(gainNode);
        gainNode.connect(sharedAudioContext.destination);
        oscillator.start(startTime);
        oscillator.stop(startTime + 0.25);
      });
    } catch {
      // Browser autoplay policy may block audio before first interaction
    }
  }

  function sendBrowserNotification(titleText, bodyText) {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") {
      return;
    }
    try {
      new Notification(titleText, { body: bodyText });
    } catch {
      // Ignore notification failure on unsupported browsers
    }
  }

  async function sendOptionalDiscordWebhook(messageContent) {
    if (isRailwayConnected()) {
      return;
    }
    const webhookUrl = String(roomState.discordWebhookUrl || "").trim();
    if (!webhookUrl) {
      return;
    }
    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      emitToast(
        "error",
        "Invalid webhook URL",
        "Discord webhook URL must start with https://discord.com/api/webhooks/..."
      );
      return;
    }
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: messageContent }),
      });
      if (!response.ok) {
        emitToast(
          "error",
          "Discord webhook failed",
          `Discord webhook returned HTTP ${response.status}. Verify that the webhook is still active.`
        );
      }
    } catch {
      emitToast(
        "error",
        "Webhook unreachable",
        "Could not reach the configured Discord webhook. Check the link and your internet connection."
      );
    }
  }

  function evaluateRoomAlerts(nowMs) {
    const runningTables = roomState.tables.filter(
      (table) => table.isTimerRunning && Number.isFinite(Number(table.timerReadyAtMs))
    );
    if (runningTables.length === 0) {
      return false;
    }

    const latestReadyAtMs = Math.max(...runningTables.map((table) => table.timerReadyAtMs));
    const secondsUntilLastReady = (latestReadyAtMs - nowMs) / 1000;
    const runningTableCount = runningTables.length;
    const roomScopeLabel =
      runningTableCount === 1
        ? `Table ${runningTables[0].tableNumber}`
        : `All ${runningTableCount} tables`;

    const alertCycleKey = runningTables
      .map((table) => `${table.tableNumber}:${table.timerReadyAtMs}`)
      .sort()
      .join("|");

    const hasUnnotifiedReady = runningTables.some((table) => !table.readyAlertSent);
    const hasUnnotifiedWarning = runningTables.some(
      (table) => !table.fiveMinuteWarningSent && !table.readyAlertSent
    );

    if (
      hasUnnotifiedReady &&
      secondsUntilLastReady <= 0 &&
      !notifiedReadyCycleKeys.has(alertCycleKey)
    ) {
      notifiedReadyCycleKeys.add(alertCycleKey);
      notifiedWarningCycleKeys.add(alertCycleKey);
      runningTables.forEach((table) => {
        table.readyAlertSent = true;
        table.fiveMinuteWarningSent = true;
      });
      playAlertChime(true);
      sendBrowserNotification(
        `ROB RUN — Final Harvest: ${roomScopeLabel} ready now`,
        `${roomScopeLabel} finished growing — final harvest notification. Click Harvest all to sync every table for the next cycle.`
      );
      sendOptionalDiscordWebhook(
        `🌿 **ROB RUN Grow Room — FINAL HARVEST** — ${roomScopeLabel} ${runningTableCount === 1 ? "is" : "are"} **READY TO HARVEST NOW!**`
      );
      emitToast(
        "warning",
        "Final harvest ready",
        `${roomScopeLabel} finished growing — final harvest ready now! Click Harvest all to keep tables synced.`
      );
      return true;
    }

    if (
      roomState.warningFiveMinutesEnabled &&
      hasUnnotifiedWarning &&
      secondsUntilLastReady > 0 &&
      secondsUntilLastReady <= HARVEST_WARNING_SECONDS &&
      !notifiedWarningCycleKeys.has(alertCycleKey)
    ) {
      notifiedWarningCycleKeys.add(alertCycleKey);
      runningTables.forEach((table) => {
        table.fiveMinuteWarningSent = true;
      });
      playAlertChime(false);
      sendBrowserNotification(
        `ROB RUN — 1-Minute Harvest Warning (${roomScopeLabel})`,
        "Warning to harvest: about 1 minute left until final harvest."
      );
      sendOptionalDiscordWebhook(
        `⏳ **ROB RUN Grow Room — 1-MINUTE HARVEST WARNING** — ${roomScopeLabel} ready to harvest in about 1 minute!`
      );
      emitToast(
        "warning",
        "1-minute harvest warning",
        `Warning to harvest: ${roomScopeLabel} will be ready for final harvest in 1 minute.`
      );
      return true;
    }

    return false;
  }

  function runMasterTimerTick() {
    const nowMs = Date.now();
    const stateChangedByAlert = evaluateRoomAlerts(nowMs);
    const { tablesLiveByNumber, roomMetrics } = computeLiveTablesAndMetrics(nowMs);
    const readyCountChanged = roomMetrics.readyCount !== lastObservedReadyCount;
    lastObservedReadyCount = roomMetrics.readyCount;
    updateDocumentTitleFromMetrics(roomMetrics);

    if (stateChangedByAlert) {
      saveRoomStateToStorage();
    }
    if (stateChangedByAlert || readyCountChanged) {
      emitEvent("stateChange", getSnapshot(nowMs));
    }

    emitEvent("tick", {
      nowMs,
      tablesLiveByNumber,
      roomMetrics,
    });
  }

  function startTableTimerRecord(tableRecord, overrideRemainingSeconds = null, sharedTimestampMs = Date.now()) {
    const nowMs = sharedTimestampMs;
    const { cycleSeconds } = getTableCycleAndProfit(tableRecord);
    const durationSeconds =
      overrideRemainingSeconds !== null && overrideRemainingSeconds !== undefined
        ? overrideRemainingSeconds
        : cycleSeconds;

    tableRecord.isTimerRunning = true;
    tableRecord.timerStartedAtMs = nowMs;
    tableRecord.timerReadyAtMs = nowMs + durationSeconds * 1000;
    tableRecord.fiveMinuteWarningSent = durationSeconds <= HARVEST_WARNING_SECONDS;
    tableRecord.readyAlertSent = false;
    tableErrorsByNumber.delete(tableRecord.tableNumber);
  }

  function stopTableTimerRecord(tableRecord) {
    tableRecord.isTimerRunning = false;
    tableRecord.timerStartedAtMs = null;
    tableRecord.timerReadyAtMs = null;
    tableRecord.fiveMinuteWarningSent = false;
    tableRecord.readyAlertSent = false;
    tableErrorsByNumber.delete(tableRecord.tableNumber);
  }

  function harvestTableRecordAndRestart(tableRecord, sharedTimestampMs = Date.now()) {
    const nowMs = sharedTimestampMs;
    const { cycleSeconds, profit } = getTableCycleAndProfit(tableRecord);

    tableRecord.totalHarvestCount += 1;
    tableRecord.estimatedCumulativeEarnings += profit.averageHarvestDollars;
    roomState.totalHarvestCount += 1;
    roomState.estimatedCumulativeEarnings += profit.averageHarvestDollars;

    roomState.recentHarvests.unshift({
      tableNumber: tableRecord.tableNumber,
      harvestedAtMs: nowMs,
      estimatedPayout: profit.averageHarvestDollars,
    });
    roomState.recentHarvests = roomState.recentHarvests.slice(0, 12);

    startTableTimerRecord(tableRecord, cycleSeconds, nowMs);
  }

  function setRailwayFeedback(message, tone = "info") {
    railwayFeedbackMessage = String(message || "");
    railwayFeedbackTone = tone;
  }

  async function callRailwayApi(path, method = "GET", bodyPayload = null) {
    const headers = {
      Authorization: `Bearer ${railwayConfig.passcode}`,
    };
    const fetchOptions = { method, headers };
    if (bodyPayload !== null) {
      headers["Content-Type"] = "application/json";
      fetchOptions.keepalive = true;
      fetchOptions.body = JSON.stringify({
        ...bodyPayload,
        actorName: railwayConfig.actorName.trim() || "Web Dashboard",
      });
    }

    const response = await fetch(`${railwayConfig.apiUrl}${path}`, fetchOptions);
    let parsedJson = null;
    try {
      parsedJson = await response.json();
    } catch {
      parsedJson = null;
    }
    if (!response.ok) {
      const errorDetail =
        parsedJson && parsedJson.error ? parsedJson.error : `HTTP ${response.status}`;
      throw new Error(errorDetail);
    }
    return parsedJson;
  }

  function applyRailwayFarmPayload(payload) {
    const nowMs = Date.now();
    const serverOffsetMs =
      typeof payload.serverTimeMs === "number" && Math.abs(nowMs - payload.serverTimeMs) > 3000
        ? nowMs - payload.serverTimeMs
        : 0;

    const syncedTables = Array.isArray(payload.tables)
      ? payload.tables.map((table) => {
          const baseTable = {
            ...createEmptyTableRecord(table.tableNumber),
            ...table,
            fanCount: clampBoosterCount(table.fanCount),
            waterPumpCount: clampBoosterCount(table.waterPumpCount),
            uvLampCount: clampBoosterCount(table.uvLampCount),
            timerStartedAtMs:
              table.timerStartedAtMs !== null && table.timerStartedAtMs !== undefined
                ? table.timerStartedAtMs + serverOffsetMs
                : null,
            timerReadyAtMs:
              table.timerReadyAtMs !== null && table.timerReadyAtMs !== undefined
                ? table.timerReadyAtMs + serverOffsetMs
                : null,
          };

          const pendingBushEntry = pendingBushSyncByTable.get(baseTable.tableNumber);
          if (pendingBushEntry && pendingBushEntry.farmId === railwayConfig.farmId) {
            baseTable.uncommonBushCount = pendingBushEntry.targetCounts.uncommonBushCount;
            baseTable.epicBushCount = pendingBushEntry.targetCounts.epicBushCount;
            baseTable.legendaryBushCount = pendingBushEntry.targetCounts.legendaryBushCount;
          }
          return baseTable;
        })
      : [createEmptyTableRecord(1)];

    currentRailwayFarmMeta = {
      channelId: payload.channelId ? String(payload.channelId) : null,
      ownerUserId: payload.ownerUserId ? String(payload.ownerUserId) : null,
      pingRoleId: payload.pingRoleId ? String(payload.pingRoleId) : null,
      farmMode: payload.farmMode || null,
    };

    roomState = {
      ...roomState,
      formulaMode: payload.formulaMode === "time_reduction" ? "time_reduction" : "speed_multiplier",
      warningFiveMinutesEnabled: Boolean(payload.warningFiveMinutesEnabled),
      notorietyBonusPercent: Number(payload.notorietyBonusPercent) || 0,
      totalHarvestCount: Number(payload.totalHarvestCount) || 0,
      estimatedCumulativeEarnings: Number(payload.estimatedCumulativeEarnings) || 0,
      tables: syncedTables,
      recentHarvests: Array.isArray(payload.recentHarvests) ? payload.recentHarvests : [],
    };

    lastRailwaySyncedAtMs = nowMs;
    lastRailwayError = null;
    ensureScreenshotTargetTableValid();
    recalculateScreenshotSuggestedTime();

    const snapshot = getSnapshot(nowMs);
    updateDocumentTitleFromMetrics(snapshot.roomMetrics);
    emitEvent("connectionChange", snapshot.railway);
    emitEvent("stateChange", snapshot);
    emitEvent("screenshotChange", snapshot.screenshot);
  }

  async function flushTableBushSync(tableNumber) {
    const entry = pendingBushSyncByTable.get(tableNumber);
    if (!entry) {
      return { ok: true };
    }
    if (entry.timerId !== null) {
      clearTimeout(entry.timerId);
      entry.timerId = null;
    }

    if (entry.inFlightPromise) {
      await entry.inFlightPromise;
      const followUpEntry = pendingBushSyncByTable.get(tableNumber);
      if (followUpEntry && !followUpEntry.inFlightPromise) {
        return flushTableBushSync(tableNumber);
      }
      return { ok: true };
    }

    const targetFarmId = entry.farmId;
    const sentRevision = entry.revision;
    const sentCounts = { ...entry.targetCounts };
    const capturedApiUrl = railwayConfig.apiUrl;
    const capturedPasscode = railwayConfig.passcode;
    const capturedActorName = railwayConfig.actorName.trim() || "Web Dashboard";

    if (!capturedApiUrl || !capturedPasscode || targetFarmId === null) {
      pendingBushSyncByTable.delete(tableNumber);
      return { ok: false, error: "Not connected to Railway." };
    }

    entry.inFlightRevision = sentRevision;

    const syncPromise = (async () => {
      inFlightBushSyncCount += 1;
      emitEvent("connectionChange", buildRailwaySnapshot());
      try {
        const response = await fetch(`${capturedApiUrl}/api/farms/${targetFarmId}/action`, {
          method: "POST",
          keepalive: true,
          headers: {
            Authorization: `Bearer ${capturedPasscode}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "set_table_bushes",
            tableNumber,
            uncommonBushCount: sentCounts.uncommonBushCount,
            epicBushCount: sentCounts.epicBushCount,
            legendaryBushCount: sentCounts.legendaryBushCount,
            actorName: capturedActorName,
          }),
        });
        let parsedJson = null;
        try {
          parsedJson = await response.json();
        } catch {
          parsedJson = null;
        }
        if (!response.ok) {
          const errorDetail =
            parsedJson && parsedJson.error ? parsedJson.error : `HTTP ${response.status}`;
          throw new Error(errorDetail);
        }

        const currentEntry = pendingBushSyncByTable.get(tableNumber);
        if (!currentEntry || currentEntry.farmId !== targetFarmId) {
          return { ok: true };
        }

        currentEntry.lastConfirmedCounts = { ...sentCounts };
        currentEntry.inFlightRevision = null;
        currentEntry.inFlightPromise = null;

        if (currentEntry.revision === sentRevision) {
          pendingBushSyncByTable.delete(tableNumber);
          tableErrorsByNumber.delete(tableNumber);
          if (isRailwayConnected() && railwayConfig.farmId === targetFarmId && parsedJson) {
            applyRailwayFarmPayload(parsedJson);
          }
          return { ok: true };
        }

        if (isRailwayConnected() && railwayConfig.farmId === targetFarmId && parsedJson) {
          applyRailwayFarmPayload(parsedJson);
        }
        if (currentEntry.timerId === null) {
          return flushTableBushSync(tableNumber);
        }
        return { ok: true };
      } catch (actionError) {
        const safeErrorMsg =
          actionError && actionError.message ? actionError.message : "Request failed.";
        const currentEntry = pendingBushSyncByTable.get(tableNumber);

        if (currentEntry && currentEntry.farmId === targetFarmId) {
          currentEntry.inFlightRevision = null;
          currentEntry.inFlightPromise = null;

          if (currentEntry.revision === sentRevision) {
            const rollbackCounts = { ...currentEntry.lastConfirmedCounts };
            pendingBushSyncByTable.delete(tableNumber);

            if (isRailwayConnected() && railwayConfig.farmId === targetFarmId) {
              const liveTable = findTableByNumber(tableNumber);
              if (liveTable) {
                liveTable.uncommonBushCount = rollbackCounts.uncommonBushCount;
                liveTable.epicBushCount = rollbackCounts.epicBushCount;
                liveTable.legendaryBushCount = rollbackCounts.legendaryBushCount;
              }
              lastRailwayError = safeErrorMsg;
              tableErrorsByNumber.set(tableNumber, safeErrorMsg);
              emitToast("error", "Railway sync error", safeErrorMsg);
              const snapshot = getSnapshot();
              emitEvent("connectionChange", snapshot.railway);
              emitEvent("stateChange", snapshot);
            }
            return { ok: false, error: safeErrorMsg };
          }

          if (currentEntry.timerId === null) {
            return flushTableBushSync(tableNumber);
          }
        }
        return { ok: false, error: safeErrorMsg };
      } finally {
        inFlightBushSyncCount = Math.max(0, inFlightBushSyncCount - 1);
        emitEvent("connectionChange", buildRailwaySnapshot());
      }
    })();

    entry.inFlightPromise = syncPromise;
    return syncPromise;
  }

  async function flushAllPendingBushSyncs() {
    if (pendingBushSyncByTable.size === 0) {
      return;
    }
    const tableNumbersToFlush = Array.from(pendingBushSyncByTable.keys());
    await Promise.all(tableNumbersToFlush.map((tableNum) => flushTableBushSync(tableNum)));
  }

  function applyOptimisticTableBushCounts(tableNumber, tableRecord, updatedCounts) {
    const previousCounts = {
      uncommonBushCount: tableRecord.uncommonBushCount,
      epicBushCount: tableRecord.epicBushCount,
      legendaryBushCount: tableRecord.legendaryBushCount,
    };

    tableRecord.uncommonBushCount = updatedCounts.uncommonBushCount;
    tableRecord.epicBushCount = updatedCounts.epicBushCount;
    tableRecord.legendaryBushCount = updatedCounts.legendaryBushCount;
    tableErrorsByNumber.delete(tableNumber);

    if (!isRailwayConnected()) {
      commitLocalStateChange();
      return { ok: true };
    }

    const activeFarmId = railwayConfig.farmId;
    let pendingEntry = pendingBushSyncByTable.get(tableNumber);
    if (!pendingEntry || pendingEntry.farmId !== activeFarmId) {
      if (pendingEntry && pendingEntry.timerId !== null) {
        clearTimeout(pendingEntry.timerId);
      }
      pendingEntry = {
        revision: 0,
        timerId: null,
        inFlightRevision: null,
        inFlightPromise: null,
        targetCounts: { ...updatedCounts },
        lastConfirmedCounts: previousCounts,
        farmId: activeFarmId,
      };
      pendingBushSyncByTable.set(tableNumber, pendingEntry);
    }

    pendingEntry.revision += 1;
    pendingEntry.targetCounts = { ...updatedCounts };

    if (pendingEntry.timerId !== null) {
      clearTimeout(pendingEntry.timerId);
    }
    pendingEntry.timerId = setTimeout(() => {
      flushTableBushSync(tableNumber);
    }, BUSH_SYNC_DEBOUNCE_MS);

    const snapshot = getSnapshot();
    updateDocumentTitleFromMetrics(snapshot.roomMetrics);
    emitEvent("stateChange", snapshot);
    return { ok: true };
  }

  async function executeRailwayFarmAction(actionPayload, successMessage = null, tableNumberForError = null) {
    if (!isRailwayConnected()) {
      return { ok: false, error: "Not connected to Railway." };
    }
    if (actionPayload && actionPayload.action !== "set_table_bushes") {
      await flushAllPendingBushSyncs();
    }
    isSyncRequestInFlight = true;
    emitEvent("connectionChange", buildRailwaySnapshot());
    try {
      const updatedPayload = await callRailwayApi(
        `/api/farms/${railwayConfig.farmId}/action`,
        "POST",
        actionPayload
      );
      if (tableNumberForError !== null) {
        tableErrorsByNumber.delete(tableNumberForError);
      }
      applyRailwayFarmPayload(updatedPayload);
      if (successMessage) {
        emitToast("success", "Synced with Railway", successMessage);
      }
      return { ok: true, payload: updatedPayload };
    } catch (actionError) {
      const safeErrorMsg = actionError && actionError.message ? actionError.message : "Request failed.";
      lastRailwayError = safeErrorMsg;
      if (tableNumberForError !== null) {
        tableErrorsByNumber.set(tableNumberForError, safeErrorMsg);
      }
      emitToast("error", "Railway sync error", safeErrorMsg);
      const snapshot = getSnapshot();
      emitEvent("connectionChange", snapshot.railway);
      emitEvent("stateChange", snapshot);
      return { ok: false, error: safeErrorMsg };
    } finally {
      isSyncRequestInFlight = false;
      emitEvent("connectionChange", buildRailwaySnapshot());
    }
  }

  async function pollRailwayFarmState(manualRefresh = false) {
    if (!isRailwayConnected() || isSyncRequestInFlight) {
      return false;
    }
    if (!manualRefresh && (hasPendingBushSyncs() || inFlightBushSyncCount > 0)) {
      return false;
    }
    if (!manualRefresh && typeof document !== "undefined" && document.visibilityState !== "visible") {
      return false;
    }
    isSyncRequestInFlight = true;
    if (manualRefresh) {
      emitEvent("connectionChange", buildRailwaySnapshot());
    }
    try {
      const farmPayload = await callRailwayApi(`/api/farms/${railwayConfig.farmId}`, "GET");
      applyRailwayFarmPayload(farmPayload);
      if (manualRefresh) {
        emitToast("success", "Refreshed", "Synced latest timers from Railway.");
      }
      return true;
    } catch (pollError) {
      if (manualRefresh) {
        const safeErrorMsg = pollError && pollError.message ? pollError.message : "Network error.";
        lastRailwayError = safeErrorMsg;
        setRailwayFeedback(`Refresh failed: ${safeErrorMsg}`, "error");
        emitToast("error", "Refresh failed", safeErrorMsg);
      }
      return false;
    } finally {
      isSyncRequestInFlight = false;
      emitEvent("connectionChange", buildRailwaySnapshot());
    }
  }

  async function loadDiscordTargets() {
    if (!isRailwayAuthenticated()) {
      return availableDiscordTargets;
    }
    try {
      const responsePayload = await callRailwayApi("/api/discord-targets", "GET");
      availableDiscordTargets = {
        channels: Array.isArray(responsePayload.channels) ? responsePayload.channels : [],
        roles: Array.isArray(responsePayload.roles) ? responsePayload.roles : [],
        members: Array.isArray(responsePayload.members) ? responsePayload.members : [],
        membersIntentEnabled: Boolean(responsePayload.membersIntentEnabled),
      };
    } catch {
      availableDiscordTargets = {
        channels: [],
        roles: [],
        members: [],
        membersIntentEnabled: false,
      };
    }
    const snapshot = getSnapshot();
    emitEvent("connectionChange", snapshot.railway);
    emitEvent("stateChange", snapshot);
    return availableDiscordTargets;
  }

  async function connectRailway(credentials = {}, options = {}) {
    const silentOnStartup = Boolean(options && options.silent);
    const nextApiUrl =
      credentials.apiUrl !== undefined ? String(credentials.apiUrl).trim() : railwayConfig.apiUrl;
    const nextPasscode =
      credentials.passcode !== undefined
        ? String(credentials.passcode).trim()
        : railwayConfig.passcode;
    const nextActorName =
      credentials.actorName !== undefined
        ? String(credentials.actorName).trim().slice(0, 32)
        : railwayConfig.actorName;

    railwayConfig.apiUrl = nextApiUrl;
    railwayConfig.passcode = nextPasscode;
    railwayConfig.actorName = nextActorName;

    const normalized = normalizeRailwayApiUrl(railwayConfig.apiUrl);
    if (normalized.error) {
      railwayStatus = "failed";
      lastRailwayError = normalized.error;
      if (!silentOnStartup) {
        setRailwayFeedback(normalized.error, "error");
        emitToast("error", "Invalid Railway URL", normalized.error);
      }
      emitEvent("connectionChange", buildRailwaySnapshot());
      emitEvent("stateChange", getSnapshot());
      return { ok: false, error: normalized.error };
    }

    if (!railwayConfig.passcode) {
      const missingPasscodeMsg = "Enter the WEB_SYNC_PASSCODE configured in your Railway Variables.";
      railwayStatus = "failed";
      lastRailwayError = missingPasscodeMsg;
      if (!silentOnStartup) {
        setRailwayFeedback(missingPasscodeMsg, "error");
        emitToast("error", "Missing passcode", missingPasscodeMsg);
      }
      emitEvent("connectionChange", buildRailwaySnapshot());
      emitEvent("stateChange", getSnapshot());
      return { ok: false, error: missingPasscodeMsg };
    }

    railwayConfig.apiUrl = normalized.url;
    railwayStatus = "connecting";
    lastRailwayError = null;
    if (!silentOnStartup) {
      setRailwayFeedback("Connecting to Railway...", "info");
    }
    emitEvent("connectionChange", buildRailwaySnapshot());
    emitEvent("stateChange", getSnapshot());

    try {
      const listResponse = await callRailwayApi("/api/farms", "GET");
      availableRailwayFarms = Array.isArray(listResponse.farms) ? listResponse.farms : [];
      railwayStatus = "authenticated_no_farm";
      await loadDiscordTargets();

      if (availableRailwayFarms.length === 0) {
        railwayConfig.farmId = null;
        saveRailwayConfigToStorage();
        const emptyFarmsMsg =
          "Connected to Railway! Create your first Discord farm below to link it 24/7.";
        setRailwayFeedback(emptyFarmsMsg, "success");
        if (!silentOnStartup) {
          emitToast("success", "Connected to Railway", emptyFarmsMsg);
        }
        const snapshot = getSnapshot();
        emitEvent("connectionChange", snapshot.railway);
        emitEvent("stateChange", snapshot);
        return { ok: true, needsFarmCreation: true };
      }

      const matchingFarm = availableRailwayFarms.find(
        (farm) => farm.farmId === railwayConfig.farmId
      );
      railwayConfig.farmId = matchingFarm ? matchingFarm.farmId : availableRailwayFarms[0].farmId;
      const farmPayload = await callRailwayApi(`/api/farms/${railwayConfig.farmId}`, "GET");

      railwayStatus = "connected";
      saveRailwayConfigToStorage();
      const connectedMsg = `Synced live with "${farmPayload.farmName}" — Discord alerts run 24/7.`;
      setRailwayFeedback(connectedMsg, "success");
      applyRailwayFarmPayload(farmPayload);
      if (!silentOnStartup) {
        emitToast("success", "Synced 24/7", connectedMsg);
      }
      return { ok: true, farmName: farmPayload.farmName };
    } catch (connectError) {
      const errorDetail =
        connectError && connectError.message ? connectError.message : "Could not reach Railway.";
      railwayStatus = "failed";
      lastRailwayError = errorDetail;
      const failureMsg = `Connection failed: ${errorDetail}`;
      if (!silentOnStartup) {
        setRailwayFeedback(failureMsg, "error");
        emitToast("error", "Railway connection failed", errorDetail);
      } else {
        setRailwayFeedback(failureMsg, "error");
      }
      const snapshot = getSnapshot();
      emitEvent("connectionChange", snapshot.railway);
      emitEvent("stateChange", snapshot);
      return { ok: false, error: errorDetail };
    }
  }

  async function refreshRailwayState() {
    return pollRailwayFarmState(true);
  }

  function disconnectRailway() {
    if (hasPendingBushSyncs()) {
      flushAllPendingBushSyncs();
      clearAllPendingBushSyncTimers();
    }
    railwayStatus = "disconnected";
    availableRailwayFarms = [];
    availableDiscordTargets = {
      channels: [],
      roles: [],
      members: [],
      membersIntentEnabled: false,
    };
    currentRailwayFarmMeta = {
      channelId: null,
      ownerUserId: null,
      pingRoleId: null,
      farmMode: null,
    };
    lastRailwaySyncedAtMs = null;
    lastRailwayError = null;
    railwayConfig.farmId = null;
    railwayConfig.passcode = "";
    saveRailwayConfigToStorage();

    roomState = loadRoomStateFromStorage();
    tableErrorsByNumber.clear();
    ensureScreenshotTargetTableValid();
    recalculateScreenshotSuggestedTime();

    setRailwayFeedback("Disconnected — using local browser timers.", "warning");
    emitToast(
      "warning",
      "Disconnected from Railway",
      "Switched back to your preserved local browser grow room."
    );
    const snapshot = getSnapshot();
    updateDocumentTitleFromMetrics(snapshot.roomMetrics);
    emitEvent("connectionChange", snapshot.railway);
    emitEvent("stateChange", snapshot);
    emitEvent("screenshotChange", snapshot.screenshot);
  }

  async function selectRailwayFarm(farmId) {
    const parsedId = Number.parseInt(farmId, 10);
    if (Number.isNaN(parsedId) || !isRailwayConnected()) {
      return { ok: false, error: "Select a valid synced farm." };
    }
    await flushAllPendingBushSyncs();
    railwayConfig.farmId = parsedId;
    saveRailwayConfigToStorage();
    const ok = await pollRailwayFarmState(true);
    return { ok };
  }

  async function saveDiscordAssignment({ channelId, assignedUserId, pingRoleId }) {
    const cleanedChannelId = String(channelId || "").trim();
    const cleanedUserId = String(assignedUserId || "").trim() || null;
    const cleanedRoleId = cleanedUserId ? null : String(pingRoleId || "").trim() || null;

    if (!cleanedChannelId) {
      const msg = "Select a Discord text channel for alerts.";
      setRailwayFeedback(msg, "error");
      emitToast("error", "Missing channel", msg);
      emitEvent("connectionChange", buildRailwaySnapshot());
      return { ok: false, error: msg };
    }

    const result = await executeRailwayFarmAction(
      {
        action: "set_notification_target",
        channelId: cleanedChannelId,
        assignedUserId: cleanedUserId,
        pingRoleId: cleanedRoleId,
      },
      "Saved Discord person & channel assignment."
    );
    if (result.ok) {
      setRailwayFeedback("Saved Discord person & channel assignment.", "success");
      emitEvent("connectionChange", buildRailwaySnapshot());
    } else {
      setRailwayFeedback(result.error, "error");
      emitEvent("connectionChange", buildRailwaySnapshot());
    }
    return result;
  }

  async function createDiscordFarm({
    farmName,
    channelId,
    assignedUserId,
    pingRoleId,
    carryOverLocalTables = true,
  }) {
    if (!isRailwayAuthenticated()) {
      const msg = "Connect to Railway first before creating a Discord farm.";
      emitToast("error", "Not connected", msg);
      return { ok: false, error: msg };
    }

    const cleanedFarmName = String(farmName || "").trim();
    const cleanedChannelId = String(channelId || "").trim();
    const cleanedUserId = String(assignedUserId || "").trim() || null;
    const cleanedRoleId = cleanedUserId ? null : String(pingRoleId || "").trim() || null;

    if (!cleanedFarmName || cleanedFarmName.length > 40) {
      const msg = "Enter a short farm name (1 to 40 characters, e.g. Alex Farm).";
      setRailwayFeedback(msg, "error");
      emitToast("error", "Invalid farm name", msg);
      emitEvent("connectionChange", buildRailwaySnapshot());
      return { ok: false, error: msg };
    }
    if (!cleanedChannelId) {
      const msg = "Select a writable Discord channel first.";
      setRailwayFeedback(msg, "error");
      emitToast("error", "Missing channel", msg);
      emitEvent("connectionChange", buildRailwaySnapshot());
      return { ok: false, error: msg };
    }

    isSyncRequestInFlight = true;
    setRailwayFeedback("Creating farm and posting dashboard to Discord...", "info");
    emitEvent("connectionChange", buildRailwaySnapshot());

    try {
      const createPayload = {
        farmName: cleanedFarmName,
        channelId: cleanedChannelId,
        assignedUserId: cleanedUserId,
        pingRoleId: cleanedRoleId,
        formulaMode: roomState.formulaMode,
        warningFiveMinutesEnabled: roomState.warningFiveMinutesEnabled,
        notorietyBonusPercent: roomState.notorietyBonusPercent,
        tables: carryOverLocalTables ? roomState.tables : [],
      };
      const createdFarmState = await callRailwayApi("/api/farms", "POST", createPayload);
      const listResponse = await callRailwayApi("/api/farms", "GET");
      availableRailwayFarms = Array.isArray(listResponse.farms) ? listResponse.farms : [];
      railwayConfig.farmId = createdFarmState.farmId;
      railwayStatus = "connected";
      saveRailwayConfigToStorage();

      const createdMsg = `Created "${createdFarmState.farmName}" in Discord and linked 24/7!`;
      setRailwayFeedback(createdMsg, "success");
      applyRailwayFarmPayload(createdFarmState);
      emitToast("success", "Discord farm created", createdMsg);
      return { ok: true, farmId: createdFarmState.farmId };
    } catch (createError) {
      const errorDetail =
        createError && createError.message ? createError.message : "Could not create farm.";
      lastRailwayError = errorDetail;
      setRailwayFeedback(`Could not create farm: ${errorDetail}`, "error");
      emitToast("error", "Farm creation failed", errorDetail);
      emitEvent("connectionChange", buildRailwaySnapshot());
      return { ok: false, error: errorDetail };
    } finally {
      isSyncRequestInFlight = false;
      emitEvent("connectionChange", buildRailwaySnapshot());
    }
  }

  function commitLocalStateChange(toastTone = null, toastTitle = "", toastMessage = "") {
    ensureScreenshotTargetTableValid();
    recalculateScreenshotSuggestedTime();
    saveRoomStateToStorage();
    const snapshot = getSnapshot();
    updateDocumentTitleFromMetrics(snapshot.roomMetrics);
    emitEvent("stateChange", snapshot);
    emitEvent("screenshotChange", snapshot.screenshot);
    if (toastTone && toastMessage) {
      emitToast(toastTone, toastTitle, toastMessage);
    }
  }

  async function addTable() {
    if (roomState.tables.length >= MAX_TABLES_PER_ROOM) {
      emitToast("warning", "Room full", `Maximum ${MAX_TABLES_PER_ROOM} grow tables reached.`);
      return { ok: false, error: "Maximum table limit reached." };
    }
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "add_table" },
        "Added a new table on Railway & Discord."
      );
    }
    const nextNumber = findNextAvailableTableNumber();
    if (nextNumber === null) {
      return { ok: false, error: "Maximum table limit reached." };
    }
    roomState.tables.push(createEmptyTableRecord(nextNumber));
    roomState.tables.sort((firstTable, secondTable) => firstTable.tableNumber - secondTable.tableNumber);
    commitLocalStateChange("success", "Table added", `Added Table ${nextNumber}.`);
    return { ok: true, tableNumber: nextNumber };
  }

  async function removeTable(tableNumber) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    if (roomState.tables.length <= 1) {
      emitToast("warning", "Minimum 1 table", "A grow room must keep at least 1 table.");
      return { ok: false, error: "A grow room must keep at least 1 table." };
    }
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "remove_table", tableNumber: targetNumber },
        `Removed Table ${targetNumber} on Railway.`
      );
    }
    const existing = findTableByNumber(targetNumber);
    if (!existing) {
      return { ok: false, error: "Table not found." };
    }
    tableErrorsByNumber.delete(targetNumber);
    roomState.tables = roomState.tables.filter((table) => table.tableNumber !== targetNumber);
    commitLocalStateChange("info", "Table removed", `Removed Table ${targetNumber}.`);
    return { ok: true };
  }

  async function startTable(tableNumber, overrideRemainingSeconds = null) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }

    if (isRailwayConnected()) {
      const payload = { action: "start_table", tableNumber: targetNumber };
      let successMsg = `Started Table ${targetNumber} on Railway.`;
      if (overrideRemainingSeconds !== null && overrideRemainingSeconds !== undefined) {
        payload.remainingSeconds = overrideRemainingSeconds;
        successMsg = `Synced Table ${targetNumber} to ${formatClockCountdown(overrideRemainingSeconds)} remaining (Discord updated).`;
      }
      return executeRailwayFarmAction(payload, successMsg, targetNumber);
    }

    startTableTimerRecord(tableRecord, overrideRemainingSeconds);
    const message =
      overrideRemainingSeconds !== null && overrideRemainingSeconds !== undefined
        ? `Synced Table ${targetNumber} to ${formatClockCountdown(overrideRemainingSeconds)} remaining.`
        : `Started Table ${targetNumber}.`;
    commitLocalStateChange("success", "Timer started", message);
    return { ok: true };
  }

  async function stopTable(tableNumber) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "stop_table", tableNumber: targetNumber },
        `Stopped Table ${targetNumber} on Railway.`,
        targetNumber
      );
    }
    stopTableTimerRecord(tableRecord);
    commitLocalStateChange("info", "Timer stopped", `Stopped Table ${targetNumber}.`);
    return { ok: true };
  }

  async function resetTableTimer(tableNumber) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "start_table", tableNumber: targetNumber },
        `Reset Table ${targetNumber} timer to full cycle on Railway.`,
        targetNumber
      );
    }
    startTableTimerRecord(tableRecord, null);
    commitLocalStateChange(
      "info",
      "Timer reset",
      `Reset Table ${targetNumber} to full grow cycle without logging a harvest.`
    );
    return { ok: true };
  }

  async function harvestTable(tableNumber) {
    if (harvestActionInFlight) {
      return { ok: false, error: "Harvest already in progress." };
    }
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }

    harvestActionInFlight = true;
    try {
      if (isRailwayConnected()) {
        return await executeRailwayFarmAction(
          { action: "harvest_table", tableNumber: targetNumber },
          `Logged harvest on Table ${targetNumber} and restarted timer on Railway.`,
          targetNumber
        );
      }
      harvestTableRecordAndRestart(tableRecord);
      commitLocalStateChange(
        "success",
        "Harvest logged",
        `Logged harvest on Table ${targetNumber} and restarted timer.`
      );
      return { ok: true };
    } finally {
      harvestActionInFlight = false;
    }
  }

  async function harvestAllTables() {
    if (harvestActionInFlight) {
      return { ok: false, error: "Harvest already in progress." };
    }
    harvestActionInFlight = true;
    try {
      if (isRailwayConnected()) {
        return await executeRailwayFarmAction(
          { action: "harvest_all" },
          "Harvested and synced all tables on Railway."
        );
      }
      const sharedNowMs = Date.now();
      roomState.tables.forEach((table) => harvestTableRecordAndRestart(table, sharedNowMs));
      commitLocalStateChange(
        "success",
        "All tables harvested",
        `Harvested and synced all ${roomState.tables.length} table(s).`
      );
      return { ok: true, harvestedCount: roomState.tables.length };
    } finally {
      harvestActionInFlight = false;
    }
  }

  async function harvestReadyTables() {
    if (harvestActionInFlight) {
      return { ok: false, error: "Harvest already in progress." };
    }
    const nowMs = Date.now();
    const readyTables = roomState.tables.filter(
      (table) => table.isTimerRunning && Number.isFinite(table.timerReadyAtMs) && table.timerReadyAtMs <= nowMs
    );
    if (readyTables.length === 0) {
      emitToast("info", "None ready yet", "No tables have finished growing yet.");
      return { ok: false, harvestedCount: 0, error: "No tables are ready." };
    }

    harvestActionInFlight = true;
    try {
      if (isRailwayConnected()) {
        if (readyTables.length === roomState.tables.length) {
          return await executeRailwayFarmAction(
            { action: "harvest_all" },
            `Harvested all ${readyTables.length} ready table(s) on Railway.`
          );
        }
        let harvestedCount = 0;
        for (const readyTable of readyTables) {
          const result = await executeRailwayFarmAction(
            { action: "harvest_table", tableNumber: readyTable.tableNumber },
            null,
            readyTable.tableNumber
          );
          if (result.ok) {
            harvestedCount += 1;
          }
        }
        if (harvestedCount > 0) {
          emitToast(
            "success",
            "Ready tables harvested",
            `Harvested ${harvestedCount} ready table(s) on Railway.`
          );
        }
        return { ok: harvestedCount > 0, harvestedCount };
      }

      readyTables.forEach((table) => harvestTableRecordAndRestart(table, nowMs));
      commitLocalStateChange(
        "success",
        "Ready tables harvested",
        `Harvested ${readyTables.length} ready table(s) and restarted their timers.`
      );
      return { ok: true, harvestedCount: readyTables.length };
    } finally {
      harvestActionInFlight = false;
    }
  }

  async function startAllTables() {
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "start_all" },
        "Started tables on Railway — Discord alerts armed 24/7."
      );
    }
    const sharedNowMs = Date.now();
    const stoppedTables = roomState.tables.filter((table) => !table.isTimerRunning);
    const targetTables = stoppedTables.length > 0 ? stoppedTables : roomState.tables;
    targetTables.forEach((table) => startTableTimerRecord(table, null, sharedNowMs));
    commitLocalStateChange("success", "Timers started", `Started ${targetTables.length} table(s).`);
    return { ok: true, startedCount: targetTables.length };
  }

  async function stopAllTables() {
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "stop_all" },
        "Stopped all table timers on Railway."
      );
    }
    roomState.tables.forEach((table) => stopTableTimerRecord(table));
    commitLocalStateChange("info", "Timers stopped", "Stopped all table timers.");
    return { ok: true };
  }

  async function toggleTableBooster(tableNumber, boosterType) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }

    let fieldName = null;
    if (boosterType === "fan") {
      fieldName = "fanCount";
    } else if (boosterType === "pump") {
      fieldName = "waterPumpCount";
    } else if (boosterType === "uv") {
      fieldName = "uvLampCount";
    } else {
      return { ok: false, error: "Unknown booster type." };
    }

    const nextValue = tableRecord[fieldName] > 0 ? 0 : 1;
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        {
          action: "set_table_boosters",
          tableNumber: targetNumber,
          [fieldName]: nextValue,
        },
        null,
        targetNumber
      );
    }

    tableRecord[fieldName] = nextValue;
    tableRecord.customDurationMinutes = null;
    tableErrorsByNumber.delete(targetNumber);
    commitLocalStateChange();
    return { ok: true };
  }

  async function adjustTableBushCount(tableNumber, rarityField, delta) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord || !VALID_BUSH_FIELDS.includes(rarityField)) {
      return { ok: false, error: "Invalid table or bush rarity." };
    }

    const numericDelta = Number.parseInt(delta, 10) || 0;
    const currentTotal =
      tableRecord.uncommonBushCount + tableRecord.epicBushCount + tableRecord.legendaryBushCount;
    const nextCount = (tableRecord[rarityField] || 0) + numericDelta;

    if (nextCount < 0) {
      return { ok: false, error: "Bush count cannot be negative." };
    }
    if (numericDelta > 0 && currentTotal >= MAX_BUSHES_PER_TABLE) {
      emitToast(
        "warning",
        "Table full",
        `Table ${targetNumber} already has ${MAX_BUSHES_PER_TABLE} bushes (room max per table).`
      );
      return { ok: false, error: "Table already at 6 bushes." };
    }

    const updatedCounts = {
      uncommonBushCount:
        rarityField === "uncommonBushCount" ? nextCount : tableRecord.uncommonBushCount,
      epicBushCount: rarityField === "epicBushCount" ? nextCount : tableRecord.epicBushCount,
      legendaryBushCount:
        rarityField === "legendaryBushCount" ? nextCount : tableRecord.legendaryBushCount,
    };

    return applyOptimisticTableBushCounts(targetNumber, tableRecord, updatedCounts);
  }

  async function setTableBushSlot(tableNumber, slotIndex, rarityChoice) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const parsedSlotIndex = Number.parseInt(slotIndex, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (
      !tableRecord ||
      Number.isNaN(parsedSlotIndex) ||
      parsedSlotIndex < 0 ||
      parsedSlotIndex >= MAX_BUSHES_PER_TABLE ||
      !VALID_SLOT_RARITIES.includes(rarityChoice)
    ) {
      return { ok: false, error: "Invalid bush slot selection." };
    }

    const updatedSlots = mapBushCountsToSixSlots(tableRecord);
    updatedSlots[parsedSlotIndex] = rarityChoice;
    const updatedCounts = mapSixSlotsToBushCounts(updatedSlots);

    return applyOptimisticTableBushCounts(targetNumber, tableRecord, updatedCounts);
  }

  async function setTableCustomMinutes(tableNumber, rawText) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }

    const cleaned = String(rawText === null || rawText === undefined ? "" : rawText).trim();
    if (cleaned === "" || cleaned === "0") {
      if (isRailwayConnected()) {
        return executeRailwayFarmAction(
          { action: "set_table_custom_minutes", tableNumber: targetNumber, customDurationMinutes: null },
          `Cleared custom timer on Table ${targetNumber}.`,
          targetNumber
        );
      }
      tableRecord.customDurationMinutes = null;
      tableErrorsByNumber.delete(targetNumber);
      commitLocalStateChange("info", "Custom timer cleared", `Cleared custom timer on Table ${targetNumber}.`);
      return { ok: true };
    }

    const parsedSeconds = parseMinutesOrClockInput(cleaned);
    if (!parsedSeconds || parsedSeconds < MINIMUM_CYCLE_SECONDS || parsedSeconds > 1440 * 60) {
      const errorMsg = "Custom duration must be between 1 minute and 1440 minutes (e.g. 30 or 45:36).";
      tableErrorsByNumber.set(targetNumber, errorMsg);
      emitToast("error", "Invalid custom cycle", errorMsg);
      emitEvent("stateChange", getSnapshot());
      return { ok: false, error: errorMsg };
    }

    const customMinutes = parsedSeconds / 60;
    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        {
          action: "set_table_custom_minutes",
          tableNumber: targetNumber,
          customDurationMinutes: customMinutes,
        },
        `Set Table ${targetNumber} custom cycle to ${formatDurationShort(parsedSeconds)}.`,
        targetNumber
      );
    }

    tableRecord.customDurationMinutes = customMinutes;
    tableErrorsByNumber.delete(targetNumber);
    commitLocalStateChange(
      "success",
      "Custom cycle saved",
      `Set Table ${targetNumber} custom cycle to ${formatDurationShort(parsedSeconds)}.`
    );
    return { ok: true };
  }

  async function syncTableRemainingTime(tableNumber, rawText) {
    const targetNumber = Number.parseInt(tableNumber, 10);
    const tableRecord = findTableByNumber(targetNumber);
    if (!tableRecord) {
      return { ok: false, error: "Table not found." };
    }
    const parsedSeconds = parseMinutesOrClockInput(rawText);
    if (!parsedSeconds) {
      const errorMsg = "Enter a positive remaining time like 14:30 or 18.";
      tableErrorsByNumber.set(targetNumber, errorMsg);
      emitToast("error", "Invalid time", errorMsg);
      emitEvent("stateChange", getSnapshot());
      return { ok: false, error: errorMsg };
    }
    tableErrorsByNumber.delete(targetNumber);
    return startTable(targetNumber, parsedSeconds);
  }

  async function setFormulaMode(mode) {
    const nextFormula = mode === "speed_multiplier" ? "speed_multiplier" : "time_reduction";
    if (isRailwayConnected()) {
      return executeRailwayFarmAction({ action: "set_room_settings", formulaMode: nextFormula });
    }
    roomState.formulaMode = nextFormula;
    commitLocalStateChange();
    return { ok: true };
  }

  async function setNotorietyBonusPercent(rawValue) {
    const parsedBonus = Number(rawValue);
    const cleanedBonus =
      Number.isFinite(parsedBonus) && parsedBonus >= 0 && parsedBonus <= MAX_NOTORIETY_BONUS_PERCENT
        ? Math.round(parsedBonus)
        : 0;
    if (isRailwayConnected()) {
      return executeRailwayFarmAction({
        action: "set_room_settings",
        notorietyBonusPercent: cleanedBonus,
      });
    }
    roomState.notorietyBonusPercent = cleanedBonus;
    commitLocalStateChange();
    return { ok: true, value: cleanedBonus };
  }

  async function setFiveMinuteWarningEnabled(enabled) {
    const nextWarning = Boolean(enabled);
    if (isRailwayConnected()) {
      return executeRailwayFarmAction({
        action: "set_room_settings",
        warningFiveMinutesEnabled: nextWarning,
      });
    }
    roomState.warningFiveMinutesEnabled = nextWarning;
    commitLocalStateChange();
    return { ok: true };
  }

  function setSoundEnabled(enabled) {
    roomState.soundEnabled = Boolean(enabled);
    saveLocalNotificationPreferencesOnly();
    emitEvent("stateChange", getSnapshot());
    return { ok: true };
  }

  function setDiscordWebhookUrl(rawUrl) {
    const trimmedUrl = String(rawUrl || "").trim();
    if (trimmedUrl && !isValidDiscordWebhookUrl(trimmedUrl)) {
      const errorMsg = "Webhook URL must start with https://discord.com/api/webhooks/...";
      emitToast("error", "Invalid webhook URL", errorMsg);
      return { ok: false, error: errorMsg };
    }
    roomState.discordWebhookUrl = trimmedUrl;
    saveLocalNotificationPreferencesOnly();
    emitEvent("stateChange", getSnapshot());
    emitToast(
      "success",
      trimmedUrl ? "Webhook saved" : "Webhook cleared",
      trimmedUrl ? "Saved optional Discord webhook URL." : "Cleared optional Discord webhook URL."
    );
    return { ok: true };
  }

  async function requestBrowserNotificationPermission() {
    if (typeof Notification === "undefined") {
      emitToast("warning", "Unsupported", "Desktop notifications are not supported in this browser.");
      emitEvent("stateChange", getSnapshot());
      return "unsupported";
    }
    try {
      const permissionResult = await Notification.requestPermission();
      emitEvent("stateChange", getSnapshot());
      if (permissionResult === "granted") {
        emitToast("success", "Alerts enabled", "Desktop notifications are now enabled.");
      } else {
        emitToast("warning", "Permission not granted", "Browser notifications remain disabled.");
      }
      return permissionResult;
    } catch {
      emitEvent("stateChange", getSnapshot());
      return getBrowserNotificationPermission();
    }
  }

  function clearTestAlarmTimers() {
    if (testAlarmCountdownIntervalId !== null) {
      clearInterval(testAlarmCountdownIntervalId);
      testAlarmCountdownIntervalId = null;
    }
    if (testAlarmTimeoutId !== null) {
      clearTimeout(testAlarmTimeoutId);
      testAlarmTimeoutId = null;
    }
  }

  function triggerTestAlarm() {
    if (isTestAlarmArmed) {
      return { ok: false, error: "Test alarm is already armed." };
    }
    clearTestAlarmTimers();
    isTestAlarmArmed = true;
    testAlarmSecondsLeft = TEST_ALARM_DELAY_SECONDS;
    emitEvent("stateChange", getSnapshot());
    emitToast(
      "info",
      "Test alarm armed",
      isRailwayConnected()
        ? "Sending live Discord bot ping + local chime in 5 seconds..."
        : "Firing sound chime, desktop notification, and optional webhook in 5 seconds..."
    );

    testAlarmCountdownIntervalId = setInterval(() => {
      testAlarmSecondsLeft = Math.max(0, testAlarmSecondsLeft - 1);
      emitEvent("stateChange", getSnapshot());
    }, 1000);

    testAlarmTimeoutId = setTimeout(() => {
      clearTestAlarmTimers();
      isTestAlarmArmed = false;
      testAlarmSecondsLeft = 0;

      playAlertChime(true);
      sendBrowserNotification(
        "ROB RUN Test Alarm",
        "Your browser alert chime and notification are working."
      );

      if (isRailwayConnected()) {
        executeRailwayFarmAction(
          { action: "test_alarm" },
          "Test alarm fired! Check Discord for the live bot ping."
        );
      } else {
        sendOptionalDiscordWebhook("🧪 **[TEST ALARM]** 🌿 ROB RUN web timer webhook ping succeeded!");
        emitToast(
          "warning",
          "Test alarm fired",
          "Sound chime, browser notification, and webhook (if configured) triggered."
        );
      }
      emitEvent("stateChange", getSnapshot());
    }, TEST_ALARM_DELAY_SECONDS * 1000);

    return { ok: true };
  }

  async function sendInstantDiscordTestPing() {
    if (!isRailwayConnected()) {
      const errorMessage = "Connect to your Railway Discord bot and select a farm first.";
      setRailwayFeedback(errorMessage, "error");
      emitToast("error", "Not connected", errorMessage);
      return { ok: false, error: errorMessage };
    }

    setRailwayFeedback("Sending test notification to Discord...", "info");
    emitEvent("connectionChange", buildRailwaySnapshot());

    const result = await executeRailwayFarmAction({ action: "test_alarm" }, null);
    if (result.ok) {
      const delivery = result.payload && result.payload.testAlarmDelivery;
      if (delivery && delivery.hasPingTarget === false) {
        const noTargetMsg = `Sent to #${delivery.channelName || "channel"}, but no user or role is saved to ping. Pick a person or paste their Discord User ID in Section D and click Save assignment.`;
        setRailwayFeedback(noTargetMsg, "warning");
        emitToast("warning", "No @ping assigned", noTargetMsg);
      } else if (delivery && delivery.channelName) {
        const deliveredMsg = `Test notification sent to #${delivery.channelName} (${delivery.pingMention}).`;
        setRailwayFeedback(deliveredMsg, "success");
        emitToast("success", "Discord ping sent", deliveredMsg);
      } else {
        const fallbackMsg = "Test notification sent to Discord! Check your assigned channel.";
        setRailwayFeedback(fallbackMsg, "success");
        emitToast("success", "Discord ping sent", fallbackMsg);
      }
    } else {
      setRailwayFeedback(result.error || "Could not send test Discord notification.", "error");
    }
    emitEvent("connectionChange", buildRailwaySnapshot());
    return result;
  }

  async function executeWipeReset() {
    notifiedReadyCycleKeys.clear();
    notifiedWarningCycleKeys.clear();
    tableErrorsByNumber.clear();

    if (isRailwayConnected()) {
      return executeRailwayFarmAction(
        { action: "wipe_reset" },
        "Wipe reset complete on Railway & Discord. Tables, boosters, and bushes were preserved."
      );
    }

    roomState.totalHarvestCount = 0;
    roomState.estimatedCumulativeEarnings = 0;
    roomState.recentHarvests = [];
    roomState.tables.forEach((table) => {
      stopTableTimerRecord(table);
      table.totalHarvestCount = 0;
      table.estimatedCumulativeEarnings = 0;
    });
    commitLocalStateChange(
      "warning",
      "Wipe reset complete",
      "Season stats cleared and timers stopped. Tables, boosters, and bushes were preserved."
    );
    return { ok: true };
  }

  function setUiPreferences(partialPreferences) {
    if (!partialPreferences || typeof partialPreferences !== "object") {
      return uiPreferences;
    }
    uiPreferences = sanitizeUiPreferences({
      ...uiPreferences,
      ...partialPreferences,
    });
    saveUiPreferencesToStorage();
    emitEvent("stateChange", getSnapshot());
    return { ...uiPreferences };
  }

  function recalculateScreenshotSuggestedTime() {
    ensureScreenshotTargetTableValid();
    if (screenshotSession.medianGrowthPercent === null) {
      return;
    }
    const targetTable =
      findTableByNumber(screenshotSession.targetTableNumber) || roomState.tables[0];
    if (!targetTable) {
      return;
    }
    const { cycleSeconds } = getTableCycleAndProfit(targetTable);
    const remainingSeconds = calculateRemainingSecondsFromGrowthPercent(
      screenshotSession.medianGrowthPercent,
      cycleSeconds
    );
    screenshotSession.suggestedRemainingSeconds = remainingSeconds;

    if (remainingSeconds === 0) {
      screenshotSession.manualTimeText = "00:01";
      screenshotSession.statusMessage = `Measured ${screenshotSession.medianGrowthPercent}% grown (ready now on Table ${targetTable.tableNumber}). Review and confirm sync below.`;
      screenshotSession.statusTone = "success";
    } else if (remainingSeconds !== null) {
      screenshotSession.manualTimeText = formatClockCountdown(remainingSeconds);
      screenshotSession.statusMessage = `Measured ${screenshotSession.medianGrowthPercent}% grown on ${screenshotSession.detectedBars.length} bar(s) — ${formatClockCountdown(remainingSeconds)} left on Table ${targetTable.tableNumber} (${formatDurationShort(cycleSeconds)} cycle). Review and confirm sync.`;
      screenshotSession.statusTone = "success";
    }
  }

  function setScreenshotTargetTable(tableNumber) {
    const parsedNumber = Number.parseInt(tableNumber, 10);
    if (!findTableByNumber(parsedNumber)) {
      return;
    }
    screenshotSession.targetTableNumber = parsedNumber;
    recalculateScreenshotSuggestedTime();
    emitEvent("screenshotChange", buildScreenshotSnapshot());
  }

  function setScreenshotCropBox(boxOrNull) {
    if (
      boxOrNull &&
      typeof boxOrNull === "object" &&
      Number.isFinite(boxOrNull.x) &&
      Number.isFinite(boxOrNull.y) &&
      Number.isFinite(boxOrNull.w) &&
      Number.isFinite(boxOrNull.h) &&
      boxOrNull.w > 0.02 &&
      boxOrNull.h > 0.02
    ) {
      screenshotSession.cropBoxNormalized = {
        x: Math.max(0, Math.min(1, boxOrNull.x)),
        y: Math.max(0, Math.min(1, boxOrNull.y)),
        w: Math.max(0.02, Math.min(1, boxOrNull.w)),
        h: Math.max(0.02, Math.min(1, boxOrNull.h)),
      };
    } else {
      screenshotSession.cropBoxNormalized = null;
    }
    screenshotSession.detectedBars = [];
    emitEvent("screenshotChange", buildScreenshotSnapshot());
  }

  function scanScreenshotProgressBars() {
    if (!screenshotSession.imageElement || typeof document === "undefined") {
      screenshotSession.statusMessage = "Upload, drop, or paste a Grow Table screenshot first.";
      screenshotSession.statusTone = "warning";
      emitEvent("screenshotChange", buildScreenshotSnapshot());
      return { ok: false, error: screenshotSession.statusMessage };
    }

    const imageEl = screenshotSession.imageElement;
    const cropBox = screenshotSession.cropBoxNormalized;
    const sourceX = cropBox ? Math.round(cropBox.x * imageEl.width) : 0;
    const sourceY = cropBox ? Math.round(cropBox.y * imageEl.height) : 0;
    const sourceW = cropBox
      ? Math.max(20, Math.round(cropBox.w * imageEl.width))
      : imageEl.width;
    const sourceH = cropBox
      ? Math.max(8, Math.round(cropBox.h * imageEl.height))
      : imageEl.height;

    const analysisCanvas = document.createElement("canvas");
    analysisCanvas.width = sourceW;
    analysisCanvas.height = sourceH;
    const analysisContext = analysisCanvas.getContext("2d");
    analysisContext.drawImage(
      imageEl,
      sourceX,
      sourceY,
      sourceW,
      sourceH,
      0,
      0,
      sourceW,
      sourceH
    );

    const pixelData = analysisContext.getImageData(0, 0, sourceW, sourceH).data;
    const detection = detectGrowProgressBarsFromRgba(pixelData, sourceW, sourceH);

    screenshotSession.hasAttemptedScan = true;
    screenshotSession.detectedBars = detection.bars.map((bar) => ({
      x: sourceX + bar.x,
      y: sourceY + bar.y,
      width: bar.width,
      height: bar.height,
      filledWidth: bar.filledWidth,
      growthPercent: bar.growthPercent,
    }));
    screenshotSession.medianGrowthPercent = detection.medianGrowthPercent;

    if (detection.medianGrowthPercent !== null) {
      recalculateScreenshotSuggestedTime();
      emitToast(
        "success",
        "Progress bar detected",
        `Found ${detection.bars.length} grow bar(s) at ${detection.medianGrowthPercent}% grown. Confirm to apply.`
      );
    } else {
      screenshotSession.suggestedRemainingSeconds = null;
      screenshotSession.manualTimeText = "";
      screenshotSession.statusMessage =
        "No white-on-gray grow bar found. Drag a crop box around one progress bar or type remaining time manually.";
      screenshotSession.statusTone = "warning";
      emitToast(
        "warning",
        "No progress bar detected",
        "Drag a crop box around one progress bar or enter the remaining time manually."
      );
    }

    emitEvent("screenshotChange", buildScreenshotSnapshot());
    return {
      ok: detection.medianGrowthPercent !== null,
      medianGrowthPercent: detection.medianGrowthPercent,
      barCount: detection.bars.length,
    };
  }

  function resetScreenshotCrop() {
    screenshotSession.cropBoxNormalized = null;
    screenshotSession.detectedBars = [];
    if (screenshotSession.imageElement) {
      return scanScreenshotProgressBars();
    }
    emitEvent("screenshotChange", buildScreenshotSnapshot());
    return { ok: true };
  }

  function loadScreenshotBlob(imageBlob) {
    if (!imageBlob || typeof imageBlob !== "object") {
      const msg = "Please choose a valid image file.";
      screenshotSession.statusMessage = msg;
      screenshotSession.statusTone = "error";
      emitToast("error", "Invalid image", msg);
      emitEvent("screenshotChange", buildScreenshotSnapshot());
      return Promise.resolve({ ok: false, error: msg });
    }
    if (imageBlob.type && !imageBlob.type.startsWith("image/")) {
      const msg = "Only image files (PNG, JPG, WebP) can be scanned.";
      screenshotSession.statusMessage = msg;
      screenshotSession.statusTone = "error";
      emitToast("error", "Unsupported file", msg);
      emitEvent("screenshotChange", buildScreenshotSnapshot());
      return Promise.resolve({ ok: false, error: msg });
    }

    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(imageBlob);
      const previewImage = new Image();
      previewImage.onload = () => {
        URL.revokeObjectURL(objectUrl);
        screenshotSession = {
          ...createEmptyScreenshotSession(screenshotSession.targetTableNumber),
          imageElement: previewImage,
          imageWidth: previewImage.width,
          imageHeight: previewImage.height,
        };
        emitEvent("screenshotChange", buildScreenshotSnapshot());
        const scanResult = scanScreenshotProgressBars();
        resolve({ ok: true, scanResult });
      };
      previewImage.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        const msg = "Could not decode that image file. Try a PNG or JPG screenshot.";
        screenshotSession.statusMessage = msg;
        screenshotSession.statusTone = "error";
        emitToast("error", "Image load failed", msg);
        emitEvent("screenshotChange", buildScreenshotSnapshot());
        resolve({ ok: false, error: msg });
      };
      previewImage.src = objectUrl;
    });
  }

  async function pasteScreenshotFromClipboardApi() {
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.read) {
      try {
        const clipboardItems = await navigator.clipboard.read();
        for (const item of clipboardItems) {
          const imageType = item.types.find((typeName) => typeName.startsWith("image/"));
          if (imageType) {
            const imageBlob = await item.getType(imageType);
            return loadScreenshotBlob(imageBlob);
          }
        }
        const msg = "No image on your clipboard. Take a screenshot first, then press Ctrl+V.";
        screenshotSession.statusMessage = msg;
        screenshotSession.statusTone = "warning";
        emitToast("warning", "Clipboard empty", msg);
        emitEvent("screenshotChange", buildScreenshotSnapshot());
        return { ok: false, error: msg };
      } catch {
        // Fall through to standard Ctrl+V instructions
      }
    }
    const hintMsg = "Take a screenshot (Win+Shift+S), click anywhere on this page, and press Ctrl+V.";
    screenshotSession.statusMessage = hintMsg;
    screenshotSession.statusTone = "info";
    emitToast("info", "Paste with Ctrl+V", hintMsg);
    emitEvent("screenshotChange", buildScreenshotSnapshot());
    return { ok: false, error: hintMsg };
  }

  function setScreenshotManualTimeText(text) {
    screenshotSession.manualTimeText = String(text === null || text === undefined ? "" : text);
    emitEvent("screenshotChange", buildScreenshotSnapshot());
  }

  function clearScreenshotSession() {
    const keepTargetTable = screenshotSession.targetTableNumber;
    screenshotSession = createEmptyScreenshotSession(keepTargetTable);
    emitEvent("screenshotChange", buildScreenshotSnapshot());
  }

  async function confirmApplyScreenshotSync(rawTimeText) {
    ensureScreenshotTargetTableValid();
    const effectiveTimeText =
      rawTimeText !== undefined ? String(rawTimeText) : screenshotSession.manualTimeText;
    const parsedSeconds = parseMinutesOrClockInput(effectiveTimeText);
    if (!parsedSeconds) {
      const errorMsg = "Enter a positive remaining time like 24:30 or 18 before syncing.";
      screenshotSession.statusMessage = errorMsg;
      screenshotSession.statusTone = "error";
      emitToast("error", "Invalid time", errorMsg);
      emitEvent("screenshotChange", buildScreenshotSnapshot());
      return { ok: false, error: errorMsg };
    }

    const targetTableNumber = screenshotSession.targetTableNumber;
    const result = await startTable(targetTableNumber, parsedSeconds);
    if (result.ok) {
      screenshotSession.manualTimeText = formatClockCountdown(parsedSeconds);
      screenshotSession.statusMessage = `Applied ${formatClockCountdown(parsedSeconds)} remaining to Table ${targetTableNumber}.`;
      screenshotSession.statusTone = "success";
      emitEvent("screenshotChange", buildScreenshotSnapshot());
    }
    return {
      ...result,
      tableNumber: targetTableNumber,
      remainingSeconds: parsedSeconds,
    };
  }

  function handleWindowVisibilityOrFocus() {
    runMasterTimerTick();
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      isRailwayConnected() &&
      (!lastRailwaySyncedAtMs || Date.now() - lastRailwaySyncedAtMs >= RAILWAY_POLL_INTERVAL_MS)
    ) {
      pollRailwayFarmState(false);
    }
  }

  function handlePageHide() {
    if (hasPendingBushSyncs()) {
      flushAllPendingBushSyncs();
    }
  }

  function handleBeforeUnload(unloadEvent) {
    if (hasPendingBushSyncs()) {
      flushAllPendingBushSyncs();
    }
    if (isSyncRequestInFlight || hasPendingBushSyncs() || inFlightBushSyncCount > 0) {
      unloadEvent.preventDefault();
      unloadEvent.returnValue = "";
    }
  }

  function initializeEngine() {
    if (isEngineInitialized) {
      return getSnapshot();
    }
    isEngineInitialized = true;

    roomState = loadRoomStateFromStorage();
    railwayConfig = loadRailwayConfigFromStorage();
    uiPreferences = loadUiPreferencesFromStorage();
    ensureScreenshotTargetTableValid();

    const initialSnapshot = getSnapshot();
    lastObservedReadyCount = initialSnapshot.roomMetrics.readyCount;
    updateDocumentTitleFromMetrics(initialSnapshot.roomMetrics);

    if (typeof window !== "undefined") {
      masterTickIntervalId = window.setInterval(runMasterTimerTick, TICK_INTERVAL_MS);
      railwayPollIntervalId = window.setInterval(() => {
        pollRailwayFarmState(false);
      }, RAILWAY_POLL_INTERVAL_MS);

      window.addEventListener("focus", handleWindowVisibilityOrFocus);
      window.addEventListener("beforeunload", handleBeforeUnload);
      window.addEventListener("pagehide", handlePageHide);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleWindowVisibilityOrFocus);
    }

    if (railwayConfig.apiUrl && railwayConfig.passcode) {
      connectRailway(
        {
          apiUrl: railwayConfig.apiUrl,
          passcode: railwayConfig.passcode,
          actorName: railwayConfig.actorName,
        },
        { silent: true }
      );
    }

    return initialSnapshot;
  }

  function destroyEngineForTests() {
    if (masterTickIntervalId !== null) {
      clearInterval(masterTickIntervalId);
      masterTickIntervalId = null;
    }
    if (railwayPollIntervalId !== null) {
      clearInterval(railwayPollIntervalId);
      railwayPollIntervalId = null;
    }
    clearTestAlarmTimers();
    clearAllPendingBushSyncTimers();
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", handleWindowVisibilityOrFocus);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleWindowVisibilityOrFocus);
    }
    isEngineInitialized = false;
  }

  const exportedEngineApi = {
    initializeEngine,
    destroyEngineForTests,
    subscribe,
    getSnapshot,
    addTable,
    removeTable,
    startTable,
    stopTable,
    resetTableTimer,
    harvestTable,
    harvestAllTables,
    harvestReadyTables,
    startAllTables,
    stopAllTables,
    toggleTableBooster,
    adjustTableBushCount,
    setTableBushSlot,
    setTableCustomMinutes,
    syncTableRemainingTime,
    setFormulaMode,
    setNotorietyBonusPercent,
    setFiveMinuteWarningEnabled,
    setSoundEnabled,
    setDiscordWebhookUrl,
    requestBrowserNotificationPermission,
    triggerTestAlarm,
    sendInstantDiscordTestPing,
    executeWipeReset,
    setUiPreferences,
    setScreenshotTargetTable,
    loadScreenshotBlob,
    pasteScreenshotFromClipboardApi,
    setScreenshotCropBox,
    resetScreenshotCrop,
    scanScreenshotProgressBars,
    setScreenshotManualTimeText,
    clearScreenshotSession,
    confirmApplyScreenshotSync,
    connectRailway,
    refreshRailwayState,
    disconnectRailway,
    selectRailwayFarm,
    loadDiscordTargets,
    saveDiscordAssignment,
    createDiscordFarm,
  };

  if (globalScope && typeof globalScope === "object") {
    globalScope.RobRunGrowRoom = globalScope.RobRunGrowRoom || {};
    globalScope.RobRunGrowRoom.engine = exportedEngineApi;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedEngineApi;
  }
})(typeof window !== "undefined" ? window : globalThis);
