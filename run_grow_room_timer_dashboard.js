const BASE_GROW_DURATION_SECONDS = 3600;
const FAN_BOOST_PERCENT = 12;
const WATER_PUMP_BOOST_PERCENT = 14;
const UV_LAMP_BOOST_PERCENT = 24;
const MAX_BOOSTERS_PER_TYPE = 1;
const MAX_TABLES_PER_ROOM = 6;
const MAX_BUSHES_PER_TABLE = 6;
const FIVE_MINUTE_WARNING_SECONDS = 300;
const MINIMUM_CYCLE_SECONDS = 60;

const UNCOMMON_BAG_VALUE = 4000;
const EPIC_BAG_VALUE = 6000;
const LEGENDARY_BAG_VALUE = 8000;

const STORAGE_KEY = "robrun_grow_room_web_state_v1";

function clampBoosterCount(rawCount) {
  const numericValue = Number.parseInt(rawCount, 10);
  if (Number.isNaN(numericValue)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_BOOSTERS_PER_TYPE, numericValue));
}

function calculateTotalBoosterPercent(fanCount, waterPumpCount, uvLampCount) {
  return (
    clampBoosterCount(fanCount) * FAN_BOOST_PERCENT +
    clampBoosterCount(waterPumpCount) * WATER_PUMP_BOOST_PERCENT +
    clampBoosterCount(uvLampCount) * UV_LAMP_BOOST_PERCENT
  );
}

function calculateGrowCycleSeconds(
  fanCount,
  waterPumpCount,
  uvLampCount,
  formulaMode,
  customDurationMinutes
) {
  if (
    customDurationMinutes !== null &&
    customDurationMinutes !== undefined &&
    Number.isFinite(Number(customDurationMinutes)) &&
    Number(customDurationMinutes) > 0
  ) {
    return Math.max(MINIMUM_CYCLE_SECONDS, Math.round(Number(customDurationMinutes) * 60));
  }

  const totalBoosterPercent = calculateTotalBoosterPercent(fanCount, waterPumpCount, uvLampCount);
  let calculatedSeconds;
  if (formulaMode === "speed_multiplier") {
    calculatedSeconds = Math.round(BASE_GROW_DURATION_SECONDS / (1 + totalBoosterPercent / 100));
  } else {
    calculatedSeconds = Math.round(BASE_GROW_DURATION_SECONDS * (1 - totalBoosterPercent / 100));
  }
  return Math.max(MINIMUM_CYCLE_SECONDS, calculatedSeconds);
}

function calculateTableProfitEstimates(
  uncommonBushCount,
  epicBushCount,
  legendaryBushCount,
  notorietyBonusPercent,
  cycleDurationSeconds
) {
  const safeGreen = Math.max(0, Number.parseInt(uncommonBushCount, 10) || 0);
  const safePurple = Math.max(0, Number.parseInt(epicBushCount, 10) || 0);
  const safeGold = Math.max(0, Number.parseInt(legendaryBushCount, 10) || 0);
  const safeNotoriety = Math.max(0, Number(notorietyBonusPercent) || 0);
  const safeCycleSeconds = Math.max(MINIMUM_CYCLE_SECONDS, Number(cycleDurationSeconds) || BASE_GROW_DURATION_SECONDS);

  const totalBushCount = safeGreen + safePurple + safeGold;
  const priceMultiplier = 1 + safeNotoriety / 100;
  const singleBagValue =
    (safeGreen * UNCOMMON_BAG_VALUE + safePurple * EPIC_BAG_VALUE + safeGold * LEGENDARY_BAG_VALUE) *
    priceMultiplier;

  const minimumHarvestDollars = Math.round(singleBagValue * 2);
  const averageHarvestDollars = Math.round(singleBagValue * 3);
  const maximumHarvestDollars = Math.round(singleBagValue * 4);
  const averageHourlyDollars = Math.round(averageHarvestDollars * (3600 / safeCycleSeconds));

  return {
    totalBushCount,
    minimumHarvestDollars,
    averageHarvestDollars,
    maximumHarvestDollars,
    averageHourlyDollars,
  };
}

function formatDurationShort(totalSeconds) {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0 && seconds > 0) {
    return `${hours}h ${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (seconds > 0) {
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }
  return `${minutes}m`;
}

function formatClockCountdown(totalSeconds) {
  const safeSeconds = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatDollars(amount) {
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

function parseMinutesOrClockInput(rawText) {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) {
    return null;
  }

  if (cleaned.includes(":")) {
    const parts = cleaned.split(":").map((segment) => segment.trim());
    if (parts.length === 2) {
      const minutes = Number.parseInt(parts[0], 10);
      const seconds = Number.parseInt(parts[1], 10);
      if (Number.isNaN(minutes) || Number.isNaN(seconds) || minutes < 0 || seconds < 0 || seconds >= 60) {
        return null;
      }
      const totalSeconds = minutes * 60 + seconds;
      return totalSeconds > 0 ? totalSeconds : null;
    }
    if (parts.length === 3) {
      const hours = Number.parseInt(parts[0], 10);
      const minutes = Number.parseInt(parts[1], 10);
      const seconds = Number.parseInt(parts[2], 10);
      if (
        Number.isNaN(hours) ||
        Number.isNaN(minutes) ||
        Number.isNaN(seconds) ||
        hours < 0 ||
        minutes < 0 ||
        minutes >= 60 ||
        seconds < 0 ||
        seconds >= 60
      ) {
        return null;
      }
      const totalSeconds = hours * 3600 + minutes * 60 + seconds;
      return totalSeconds > 0 ? totalSeconds : null;
    }
    return null;
  }

  const decimalMinutes = Number(cleaned);
  if (!Number.isFinite(decimalMinutes) || decimalMinutes <= 0 || decimalMinutes > 1440) {
    return null;
  }
  return Math.max(1, Math.round(decimalMinutes * 60));
}

function isValidDiscordWebhookUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    const allowedHost = parsed.hostname === "discord.com" || parsed.hostname === "discordapp.com";
    return parsed.protocol === "https:" && allowedHost && parsed.pathname.startsWith("/api/webhooks/");
  } catch {
    return false;
  }
}

function createEmptyTableRecord(tableNumber) {
  return {
    tableNumber,
    fanCount: 0,
    waterPumpCount: 0,
    uvLampCount: 0,
    customDurationMinutes: null,
    uncommonBushCount: 0,
    epicBushCount: 0,
    legendaryBushCount: 0,
    isTimerRunning: false,
    timerStartedAtMs: null,
    timerReadyAtMs: null,
    fiveMinuteWarningSent: false,
    readyAlertSent: false,
    totalHarvestCount: 0,
    estimatedCumulativeEarnings: 0,
  };
}

function createDefaultRoomState() {
  return {
    formulaMode: "time_reduction",
    warningFiveMinutesEnabled: true,
    soundEnabled: true,
    notorietyBonusPercent: 0,
    discordWebhookUrl: "",
    tables: [createEmptyTableRecord(1)],
    recentHarvests: [],
    totalHarvestCount: 0,
    estimatedCumulativeEarnings: 0,
  };
}

if (typeof document !== "undefined") {
  let roomState = loadRoomStateFromStorage();
  let openSyncTableNumber = null;
  let openCustomTableNumber = null;
  let statusBannerTimeoutId = null;

  const tablesRackElement = document.getElementById("tablesRack");
  const tablesHeadingElement = document.getElementById("tablesHeading");
  const nextHarvestReadoutElement = document.getElementById("nextHarvestReadout");
  const combinedHourlyReadoutElement = document.getElementById("combinedHourlyReadout");
  const seasonEarningsReadoutElement = document.getElementById("seasonEarningsReadout");
  const statusBannerElement = document.getElementById("statusBanner");

  const harvestReadyButton = document.getElementById("harvestReadyButton");
  const startAllButton = document.getElementById("startAllButton");
  const stopAllButton = document.getElementById("stopAllButton");
  const addTableButton = document.getElementById("addTableButton");
  const formulaToggleButton = document.getElementById("formulaToggleButton");
  const warningToggleButton = document.getElementById("warningToggleButton");
  const soundToggleButton = document.getElementById("soundToggleButton");

  const notorietyBonusInput = document.getElementById("notorietyBonusInput");
  const enableBrowserAlertsButton = document.getElementById("enableBrowserAlertsButton");
  const discordWebhookInput = document.getElementById("discordWebhookInput");
  const testAlarmButton = document.getElementById("testAlarmButton");
  const wipeResetButton = document.getElementById("wipeResetButton");
  const harvestLogList = document.getElementById("harvestLogList");
  const harvestCountBadge = document.getElementById("harvestCountBadge");

  function loadRoomStateFromStorage() {
    try {
      const savedText = window.localStorage.getItem(STORAGE_KEY);
      if (!savedText) {
        return createDefaultRoomState();
      }
      const parsed = JSON.parse(savedText);
      if (!parsed || !Array.isArray(parsed.tables) || parsed.tables.length === 0) {
        return createDefaultRoomState();
      }
      return {
        ...createDefaultRoomState(),
        ...parsed,
        tables: parsed.tables.slice(0, MAX_TABLES_PER_ROOM).map((table, index) => ({
          ...createEmptyTableRecord(index + 1),
          ...table,
          fanCount: clampBoosterCount(table.fanCount),
          waterPumpCount: clampBoosterCount(table.waterPumpCount),
          uvLampCount: clampBoosterCount(table.uvLampCount),
        })),
      };
    } catch {
      return createDefaultRoomState();
    }
  }

  function saveRoomStateToStorage() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(roomState));
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  function showStatusBanner(messageText, tone = "success") {
    statusBannerElement.textContent = messageText;
    statusBannerElement.className = "status-banner";
    if (tone === "warning") {
      statusBannerElement.classList.add("is-warning");
    } else if (tone === "error") {
      statusBannerElement.classList.add("is-error");
    }
    statusBannerElement.hidden = false;

    if (statusBannerTimeoutId !== null) {
      window.clearTimeout(statusBannerTimeoutId);
    }
    statusBannerTimeoutId = window.setTimeout(() => {
      statusBannerElement.hidden = true;
    }, 5500);
  }

  function playAlertChime(isReadyTone) {
    if (!roomState.soundEnabled) {
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }
    try {
      const audioContext = new AudioContextClass();
      const notes = isReadyTone ? [587.33, 880.0, 1174.66] : [523.25, 659.25];
      notes.forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.value = frequency;
        const startTime = audioContext.currentTime + index * 0.14;
        gainNode.gain.setValueAtTime(0.001, startTime);
        gainNode.gain.exponentialRampToValueAtTime(0.18, startTime + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + 0.24);
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        oscillator.start(startTime);
        oscillator.stop(startTime + 0.25);
      });
    } catch {
      // Browser autoplay policy may block audio before first click
    }
  }

  function sendBrowserNotification(titleText, bodyText) {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") {
      return;
    }
    try {
      new Notification(titleText, { body: bodyText });
    } catch {
      // Ignore notification construction failure on unsupported mobile browsers
    }
  }

  async function sendOptionalDiscordWebhook(messageContent) {
    const webhookUrl = String(roomState.discordWebhookUrl || "").trim();
    if (!webhookUrl) {
      return;
    }
    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      showStatusBanner("Discord webhook URL must start with https://discord.com/api/webhooks/...", "error");
      return;
    }
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: messageContent }),
      });
    } catch {
      showStatusBanner("Could not reach Discord webhook URL. Check the link and your internet connection.", "error");
    }
  }

  function findTableByNumber(tableNumber) {
    return roomState.tables.find((table) => table.tableNumber === tableNumber) || null;
  }

  function getTableCycleAndProfit(tableRecord) {
    const cycleSeconds = calculateGrowCycleSeconds(
      tableRecord.fanCount,
      tableRecord.waterPumpCount,
      tableRecord.uvLampCount,
      roomState.formulaMode,
      tableRecord.customDurationMinutes
    );
    const profit = calculateTableProfitEstimates(
      tableRecord.uncommonBushCount,
      tableRecord.epicBushCount,
      tableRecord.legendaryBushCount,
      roomState.notorietyBonusPercent,
      cycleSeconds
    );
    return { cycleSeconds, profit };
  }

  function startTableTimer(tableRecord, overrideRemainingSeconds = null) {
    const nowMs = Date.now();
    const { cycleSeconds } = getTableCycleAndProfit(tableRecord);
    const durationSeconds = overrideRemainingSeconds !== null ? overrideRemainingSeconds : cycleSeconds;

    tableRecord.isTimerRunning = true;
    tableRecord.timerStartedAtMs = nowMs;
    tableRecord.timerReadyAtMs = nowMs + durationSeconds * 1000;
    tableRecord.fiveMinuteWarningSent = durationSeconds <= FIVE_MINUTE_WARNING_SECONDS;
    tableRecord.readyAlertSent = false;
  }

  function harvestTableAndRestart(tableRecord) {
    const nowMs = Date.now();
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

    startTableTimer(tableRecord, cycleSeconds);
  }

  function stopTableTimer(tableRecord) {
    tableRecord.isTimerRunning = false;
    tableRecord.timerStartedAtMs = null;
    tableRecord.timerReadyAtMs = null;
    tableRecord.fiveMinuteWarningSent = false;
    tableRecord.readyAlertSent = false;
  }

  function updateSettingsControls() {
    formulaToggleButton.textContent =
      roomState.formulaMode === "speed_multiplier" ? "Formula: Speed multiplier" : "Formula: Time reduction";
    warningToggleButton.textContent = `5-min warning: ${roomState.warningFiveMinutesEnabled ? "On" : "Off"}`;
    soundToggleButton.textContent = `Sound chime: ${roomState.soundEnabled ? "On" : "Off"}`;
    notorietyBonusInput.value = String(roomState.notorietyBonusPercent);
    discordWebhookInput.value = roomState.discordWebhookUrl || "";
    addTableButton.disabled = roomState.tables.length >= MAX_TABLES_PER_ROOM;

    if (typeof Notification === "undefined") {
      enableBrowserAlertsButton.textContent = "Unsupported in this browser";
      enableBrowserAlertsButton.disabled = true;
    } else if (Notification.permission === "granted") {
      enableBrowserAlertsButton.textContent = "Browser alerts enabled";
      enableBrowserAlertsButton.disabled = true;
    } else if (Notification.permission === "denied") {
      enableBrowserAlertsButton.textContent = "Blocked in browser settings";
      enableBrowserAlertsButton.disabled = true;
    } else {
      enableBrowserAlertsButton.textContent = "Enable browser alerts";
      enableBrowserAlertsButton.disabled = false;
    }
  }

  function renderHarvestLog() {
    harvestCountBadge.textContent = `${roomState.totalHarvestCount} total`;
    harvestLogList.innerHTML = "";

    if (!roomState.recentHarvests.length) {
      const emptyItem = document.createElement("li");
      emptyItem.className = "empty-log-item";
      emptyItem.textContent = "No harvests logged yet. Click Harvest on any table when ready.";
      harvestLogList.appendChild(emptyItem);
      return;
    }

    roomState.recentHarvests.slice(0, 8).forEach((entry) => {
      const listItem = document.createElement("li");
      listItem.className = "harvest-log-item";
      const timeLabel = new Date(entry.harvestedAtMs).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      const payoutLabel = entry.estimatedPayout > 0 ? formatDollars(entry.estimatedPayout) : "Bushes not set";
      listItem.innerHTML = `
        <span><strong>Table ${entry.tableNumber}</strong> harvested</span>
        <span class="harvest-log-meta tabular-number">${payoutLabel} at ${timeLabel}</span>
      `;
      harvestLogList.appendChild(listItem);
    });
  }

  function renderTablesRack() {
    tablesHeadingElement.textContent = `Grow tables (${roomState.tables.length} of ${MAX_TABLES_PER_ROOM})`;
    tablesRackElement.innerHTML = "";

    const nowMs = Date.now();

    roomState.tables.forEach((tableRecord) => {
      const { cycleSeconds, profit } = getTableCycleAndProfit(tableRecord);
      const isRunning = Boolean(tableRecord.isTimerRunning && tableRecord.timerReadyAtMs);
      const remainingSeconds = isRunning ? (tableRecord.timerReadyAtMs - nowMs) / 1000 : cycleSeconds;
      const isReady = isRunning && remainingSeconds <= 0;

      const cardElement = document.createElement("article");
      cardElement.className = "table-unit";
      cardElement.dataset.tableNumber = String(tableRecord.tableNumber);
      if (isReady) {
        cardElement.classList.add("is-ready");
      } else if (isRunning) {
        cardElement.classList.add("is-growing");
      }

      const statusLabel = isReady ? "Ready to harvest" : isRunning ? "Growing" : "Stopped";
      const statusClass = isReady ? "is-ready" : isRunning ? "is-growing" : "";
      const countdownDisplay = isReady
        ? "READY"
        : isRunning
          ? formatClockCountdown(remainingSeconds)
          : formatClockCountdown(cycleSeconds);

      const readyAtLabel = isRunning
        ? `Ready at ${new Date(tableRecord.timerReadyAtMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : `Cycle ${formatDurationShort(cycleSeconds)}`;

      const totalBushesOnTable = profit.totalBushCount;
      const canAddMoreBushes = totalBushesOnTable < MAX_BUSHES_PER_TABLE;
      const customNote =
        tableRecord.customDurationMinutes !== null && tableRecord.customDurationMinutes > 0
          ? `Custom ${formatDurationShort(cycleSeconds)}`
          : `Cycle ${formatDurationShort(cycleSeconds)}`;

      const showSyncRow = openSyncTableNumber === tableRecord.tableNumber;
      const showCustomRow = openCustomTableNumber === tableRecord.tableNumber;

      cardElement.innerHTML = `
        <div class="table-top-row">
          <div class="table-title-group">
            <h3 class="table-title">Table ${tableRecord.tableNumber}</h3>
            <span class="table-status-pill ${statusClass}" data-role="status-pill">${statusLabel}</span>
          </div>
          ${
            roomState.tables.length > 1
              ? `<button type="button" class="button-ghost button-compact" data-action="remove-table" data-table="${tableRecord.tableNumber}">Remove</button>`
              : ""
          }
        </div>

        <div class="table-clock-panel">
          <div class="table-clock-header">
            <span class="table-countdown tabular-number ${isReady ? "is-ready" : ""}" data-role="countdown">${countdownDisplay}</span>
            <span class="table-cycle-meta" data-role="cycle-meta">${readyAtLabel}<br />${customNote}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${isReady ? "is-ready" : ""}" data-role="progress-fill"></div>
          </div>
        </div>

        <div class="table-controls-row">
          <button type="button" class="button-primary button-compact ${isReady ? "is-ready-action" : ""}" data-action="harvest-table" data-table="${tableRecord.tableNumber}">
            Harvested (restart)
          </button>
          <button type="button" class="button-secondary button-compact" data-action="${isRunning ? "stop-table" : "start-table"}" data-table="${tableRecord.tableNumber}">
            ${isRunning ? "Stop" : "Start"}
          </button>
          <button type="button" class="button-ghost button-compact" data-action="toggle-sync-row" data-table="${tableRecord.tableNumber}">
            Sync time
          </button>
          <button type="button" class="button-ghost button-compact" data-action="toggle-custom-row" data-table="${tableRecord.tableNumber}">
            Custom min
          </button>
        </div>

        ${
          showSyncRow
            ? `<div class="inline-sync-bar">
                <input type="text" data-role="sync-input" placeholder="Remaining (e.g. 14:30 or 18)" />
                <button type="button" class="button-primary button-compact" data-action="apply-sync" data-table="${tableRecord.tableNumber}">Set</button>
              </div>`
            : ""
        }

        ${
          showCustomRow
            ? `<div class="inline-sync-bar">
                <input type="text" data-role="custom-input" value="${tableRecord.customDurationMinutes || ""}" placeholder="Custom minutes (blank clears)" />
                <button type="button" class="button-primary button-compact" data-action="apply-custom" data-table="${tableRecord.tableNumber}">Save</button>
              </div>`
            : ""
        }

        <div>
          <p class="sub-label">Boosters on Table ${tableRecord.tableNumber} (1 max each)</p>
          <div class="boosters-row">
            <button type="button" class="booster-toggle-button ${tableRecord.fanCount > 0 ? "is-active" : ""}" data-action="cycle-fan" data-table="${tableRecord.tableNumber}">
              <span class="booster-name">Fan</span>
              <span class="booster-count tabular-number">${tableRecord.fanCount > 0 ? "On (+12%)" : "Off"}</span>
            </button>
            <button type="button" class="booster-toggle-button ${tableRecord.waterPumpCount > 0 ? "is-active" : ""}" data-action="cycle-pump" data-table="${tableRecord.tableNumber}">
              <span class="booster-name">Water pump</span>
              <span class="booster-count tabular-number">${tableRecord.waterPumpCount > 0 ? "On (+14%)" : "Off"}</span>
            </button>
            <button type="button" class="booster-toggle-button is-uv ${tableRecord.uvLampCount > 0 ? "is-active" : ""}" data-action="cycle-uv" data-table="${tableRecord.tableNumber}">
              <span class="booster-name">UV lamp</span>
              <span class="booster-count tabular-number">${tableRecord.uvLampCount > 0 ? "On (+24%)" : "Off"}</span>
            </button>
          </div>
        </div>

        <div>
          <p class="sub-label">Bushes on Table ${tableRecord.tableNumber} (${totalBushesOnTable} of ${MAX_BUSHES_PER_TABLE})</p>
          <div class="bushes-row">
            <div class="bush-stepper is-green">
              <span class="bush-label">Green ($4k)</span>
              <div class="stepper-controls">
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="uncommonBushCount" data-delta="-1" data-table="${tableRecord.tableNumber}" ${tableRecord.uncommonBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="stepper-value tabular-number">${tableRecord.uncommonBushCount}</span>
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="uncommonBushCount" data-delta="1" data-table="${tableRecord.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>
            <div class="bush-stepper is-purple">
              <span class="bush-label">Purple ($6k)</span>
              <div class="stepper-controls">
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="epicBushCount" data-delta="-1" data-table="${tableRecord.tableNumber}" ${tableRecord.epicBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="stepper-value tabular-number">${tableRecord.epicBushCount}</span>
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="epicBushCount" data-delta="1" data-table="${tableRecord.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>
            <div class="bush-stepper is-gold">
              <span class="bush-label">Gold ($8k)</span>
              <div class="stepper-controls">
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="legendaryBushCount" data-delta="-1" data-table="${tableRecord.tableNumber}" ${tableRecord.legendaryBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="stepper-value tabular-number">${tableRecord.legendaryBushCount}</span>
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="legendaryBushCount" data-delta="1" data-table="${tableRecord.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>
          </div>
        </div>

        <div class="table-footer-meta tabular-number">
          <span>${
            totalBushesOnTable > 0
              ? `Avg ${formatDollars(profit.averageHarvestDollars)}/harvest (${formatDollars(profit.averageHourlyDollars)}/hr)`
              : "Set bushes to estimate payout"
          }</span>
          <span>${tableRecord.totalHarvestCount} harvests</span>
        </div>
      `;

      tablesRackElement.appendChild(cardElement);
    });

    updateLiveCountdownsAndMetrics();
  }

  function updateLiveCountdownsAndMetrics() {
    const nowMs = Date.now();
    let soonestReadySeconds = null;
    let soonestTableNumber = null;
    let readyCount = 0;
    let combinedHourlyDollars = 0;
    let stateChangedByAlert = false;

    roomState.tables.forEach((tableRecord) => {
      const { cycleSeconds, profit } = getTableCycleAndProfit(tableRecord);
      combinedHourlyDollars += profit.averageHourlyDollars;

      const cardElement = tablesRackElement.querySelector(
        `[data-table-number="${tableRecord.tableNumber}"]`
      );
      const isRunning = Boolean(tableRecord.isTimerRunning && tableRecord.timerReadyAtMs);
      const remainingSeconds = isRunning ? (tableRecord.timerReadyAtMs - nowMs) / 1000 : cycleSeconds;
      const isReady = isRunning && remainingSeconds <= 0;

      if (isReady) {
        readyCount += 1;
        if (!tableRecord.readyAlertSent) {
          tableRecord.readyAlertSent = true;
          tableRecord.fiveMinuteWarningSent = true;
          stateChangedByAlert = true;
          playAlertChime(true);
          sendBrowserNotification(
            `ROB RUN — Table ${tableRecord.tableNumber} ready`,
            `Table ${tableRecord.tableNumber} finished growing and is ready to harvest.`
          );
          sendOptionalDiscordWebhook(
            `🌿 **ROB RUN Grow Room — Table ${tableRecord.tableNumber}** is **READY TO HARVEST!**`
          );
          showStatusBanner(`Table ${tableRecord.tableNumber} is ready to harvest!`, "warning");
        }
      } else if (isRunning) {
        if (soonestReadySeconds === null || remainingSeconds < soonestReadySeconds) {
          soonestReadySeconds = remainingSeconds;
          soonestTableNumber = tableRecord.tableNumber;
        }
        if (
          roomState.warningFiveMinutesEnabled &&
          !tableRecord.fiveMinuteWarningSent &&
          remainingSeconds <= FIVE_MINUTE_WARNING_SECONDS
        ) {
          tableRecord.fiveMinuteWarningSent = true;
          stateChangedByAlert = true;
          playAlertChime(false);
          sendBrowserNotification(
            `ROB RUN — Table ${tableRecord.tableNumber} ready in 5 minutes`,
            "Finish your heist and head back to base."
          );
          sendOptionalDiscordWebhook(
            `⏳ **ROB RUN Grow Room — Table ${tableRecord.tableNumber}** is ready in under 5 minutes!`
          );
          showStatusBanner(`Heads-up: Table ${tableRecord.tableNumber} finishes in under 5 minutes.`, "warning");
        }
      }

      if (!cardElement) {
        return;
      }

      const countdownElement = cardElement.querySelector('[data-role="countdown"]');
      const progressFillElement = cardElement.querySelector('[data-role="progress-fill"]');
      const statusPillElement = cardElement.querySelector('[data-role="status-pill"]');

      let progressPercent = 0;
      if (isReady) {
        progressPercent = 100;
      } else if (isRunning && tableRecord.timerStartedAtMs) {
        const totalWindowMs = Math.max(1000, tableRecord.timerReadyAtMs - tableRecord.timerStartedAtMs);
        const elapsedMs = Math.max(0, nowMs - tableRecord.timerStartedAtMs);
        progressPercent = Math.min(100, (elapsedMs / totalWindowMs) * 100);
      }

      if (countdownElement) {
        countdownElement.textContent = isReady
          ? "READY"
          : isRunning
            ? formatClockCountdown(remainingSeconds)
            : formatClockCountdown(cycleSeconds);
        countdownElement.classList.toggle("is-ready", isReady);
      }
      if (progressFillElement) {
        progressFillElement.style.width = `${progressPercent.toFixed(1)}%`;
        progressFillElement.classList.toggle("is-ready", isReady);
      }
      if (statusPillElement) {
        statusPillElement.textContent = isReady ? "Ready to harvest" : isRunning ? "Growing" : "Stopped";
        statusPillElement.classList.toggle("is-ready", isReady);
        statusPillElement.classList.toggle("is-growing", isRunning && !isReady);
      }
      cardElement.classList.toggle("is-ready", isReady);
      cardElement.classList.toggle("is-growing", isRunning && !isReady);
    });

    if (readyCount > 0) {
      nextHarvestReadoutElement.textContent = `${readyCount} table${readyCount > 1 ? "s" : ""} ready now`;
      nextHarvestReadoutElement.classList.add("is-ready");
      harvestReadyButton.textContent = `Harvest ready (${readyCount})`;
      harvestReadyButton.classList.add("is-ready-action");
    } else if (soonestReadySeconds !== null) {
      nextHarvestReadoutElement.textContent = `Table ${soonestTableNumber} in ${formatClockCountdown(soonestReadySeconds)}`;
      nextHarvestReadoutElement.classList.remove("is-ready");
      harvestReadyButton.textContent = "Harvest all";
      harvestReadyButton.classList.remove("is-ready-action");
    } else {
      nextHarvestReadoutElement.textContent = "No active timers";
      nextHarvestReadoutElement.classList.remove("is-ready");
      harvestReadyButton.textContent = "Harvest all";
      harvestReadyButton.classList.remove("is-ready-action");
    }

    combinedHourlyReadoutElement.textContent = `${formatDollars(combinedHourlyDollars)}/hr`;
    seasonEarningsReadoutElement.textContent = formatDollars(roomState.estimatedCumulativeEarnings);

    if (stateChangedByAlert) {
      saveRoomStateToStorage();
      renderTablesRack();
    }
  }

  function renderEntirePage() {
    updateSettingsControls();
    renderTablesRack();
    renderHarvestLog();
  }

  tablesRackElement.addEventListener("click", (clickEvent) => {
    const actionButton = clickEvent.target.closest("[data-action]");
    if (!actionButton) {
      return;
    }

    const actionName = actionButton.dataset.action;
    const tableNumber = Number.parseInt(actionButton.dataset.table, 10);
    const tableRecord = findTableByNumber(tableNumber);
    if (!tableRecord) {
      return;
    }

    if (actionName === "harvest-table") {
      harvestTableAndRestart(tableRecord);
      showStatusBanner(`Logged harvest on Table ${tableNumber} and restarted timer.`);
    } else if (actionName === "start-table") {
      startTableTimer(tableRecord);
      showStatusBanner(`Started Table ${tableNumber}.`);
    } else if (actionName === "stop-table") {
      stopTableTimer(tableRecord);
      showStatusBanner(`Stopped Table ${tableNumber}.`);
    } else if (actionName === "toggle-sync-row") {
      openSyncTableNumber = openSyncTableNumber === tableNumber ? null : tableNumber;
      openCustomTableNumber = null;
    } else if (actionName === "toggle-custom-row") {
      openCustomTableNumber = openCustomTableNumber === tableNumber ? null : tableNumber;
      openSyncTableNumber = null;
    } else if (actionName === "apply-sync") {
      const cardElement = actionButton.closest(".table-unit");
      const syncInput = cardElement ? cardElement.querySelector('[data-role="sync-input"]') : null;
      const parsedSeconds = parseMinutesOrClockInput(syncInput ? syncInput.value : "");
      if (!parsedSeconds) {
        showStatusBanner("Enter a positive remaining time like 14:30 or 18.", "error");
        return;
      }
      startTableTimer(tableRecord, parsedSeconds);
      openSyncTableNumber = null;
      showStatusBanner(`Synced Table ${tableNumber} to ${formatClockCountdown(parsedSeconds)} remaining.`);
    } else if (actionName === "apply-custom") {
      const cardElement = actionButton.closest(".table-unit");
      const customInput = cardElement ? cardElement.querySelector('[data-role="custom-input"]') : null;
      const rawCustom = customInput ? customInput.value.trim() : "";
      if (rawCustom === "" || rawCustom === "0") {
        tableRecord.customDurationMinutes = null;
        openCustomTableNumber = null;
        showStatusBanner(`Cleared custom timer on Table ${tableNumber}.`);
      } else {
        const parsedSeconds = parseMinutesOrClockInput(rawCustom);
        if (!parsedSeconds || parsedSeconds < MINIMUM_CYCLE_SECONDS) {
          showStatusBanner("Custom duration must be at least 1 minute (e.g. 30 or 45:36).", "error");
          return;
        }
        tableRecord.customDurationMinutes = parsedSeconds / 60;
        openCustomTableNumber = null;
        showStatusBanner(`Set Table ${tableNumber} custom cycle to ${formatDurationShort(parsedSeconds)}.`);
      }
    } else if (actionName === "cycle-fan") {
      tableRecord.fanCount = tableRecord.fanCount > 0 ? 0 : 1;
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "cycle-pump") {
      tableRecord.waterPumpCount = tableRecord.waterPumpCount > 0 ? 0 : 1;
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "cycle-uv") {
      tableRecord.uvLampCount = tableRecord.uvLampCount > 0 ? 0 : 1;
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "bush-delta") {
      const rarityField = actionButton.dataset.rarity;
      const delta = Number.parseInt(actionButton.dataset.delta, 10);
      const currentTotal =
        tableRecord.uncommonBushCount + tableRecord.epicBushCount + tableRecord.legendaryBushCount;
      const nextCount = (tableRecord[rarityField] || 0) + delta;
      if (nextCount < 0) {
        return;
      }
      if (delta > 0 && currentTotal >= MAX_BUSHES_PER_TABLE) {
        showStatusBanner(`Table ${tableNumber} already has ${MAX_BUSHES_PER_TABLE} bushes (room max per table).`, "warning");
        return;
      }
      tableRecord[rarityField] = nextCount;
    } else if (actionName === "remove-table") {
      if (roomState.tables.length <= 1) {
        return;
      }
      roomState.tables = roomState.tables.filter((table) => table.tableNumber !== tableNumber);
      showStatusBanner(`Removed Table ${tableNumber}.`);
    }

    saveRoomStateToStorage();
    renderEntirePage();
  });

  harvestReadyButton.addEventListener("click", () => {
    const nowMs = Date.now();
    const readyTables = roomState.tables.filter(
      (table) => table.isTimerRunning && table.timerReadyAtMs && table.timerReadyAtMs <= nowMs
    );
    const targetTables = readyTables.length > 0 ? readyTables : roomState.tables;
    targetTables.forEach((table) => harvestTableAndRestart(table));
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(
      readyTables.length > 0
        ? `Harvested and restarted ${readyTables.length} ready table(s).`
        : `Harvested and restarted all ${targetTables.length} table(s).`
    );
  });

  startAllButton.addEventListener("click", () => {
    const stoppedTables = roomState.tables.filter((table) => !table.isTimerRunning);
    const targetTables = stoppedTables.length > 0 ? stoppedTables : roomState.tables;
    targetTables.forEach((table) => startTableTimer(table));
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Started ${targetTables.length} table(s).`);
  });

  stopAllButton.addEventListener("click", () => {
    roomState.tables.forEach((table) => stopTableTimer(table));
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner("Stopped all table timers.");
  });

  addTableButton.addEventListener("click", () => {
    if (roomState.tables.length >= MAX_TABLES_PER_ROOM) {
      return;
    }
    const usedNumbers = new Set(roomState.tables.map((table) => table.tableNumber));
    let nextNumber = 1;
    while (usedNumbers.has(nextNumber) && nextNumber <= MAX_TABLES_PER_ROOM) {
      nextNumber += 1;
    }
    roomState.tables.push(createEmptyTableRecord(nextNumber));
    roomState.tables.sort((firstTable, secondTable) => firstTable.tableNumber - secondTable.tableNumber);
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Added Table ${nextNumber}.`);
  });

  formulaToggleButton.addEventListener("click", () => {
    roomState.formulaMode =
      roomState.formulaMode === "speed_multiplier" ? "time_reduction" : "speed_multiplier";
    saveRoomStateToStorage();
    renderEntirePage();
  });

  warningToggleButton.addEventListener("click", () => {
    roomState.warningFiveMinutesEnabled = !roomState.warningFiveMinutesEnabled;
    saveRoomStateToStorage();
    updateSettingsControls();
  });

  soundToggleButton.addEventListener("click", () => {
    roomState.soundEnabled = !roomState.soundEnabled;
    saveRoomStateToStorage();
    updateSettingsControls();
  });

  notorietyBonusInput.addEventListener("change", () => {
    const parsedBonus = Number(notorietyBonusInput.value);
    roomState.notorietyBonusPercent =
      Number.isFinite(parsedBonus) && parsedBonus >= 0 && parsedBonus <= 500 ? parsedBonus : 0;
    saveRoomStateToStorage();
    renderEntirePage();
  });

  discordWebhookInput.addEventListener("change", () => {
    const rawWebhook = discordWebhookInput.value.trim();
    if (rawWebhook && !isValidDiscordWebhookUrl(rawWebhook)) {
      showStatusBanner("Webhook URL must start with https://discord.com/api/webhooks/...", "error");
      return;
    }
    roomState.discordWebhookUrl = rawWebhook;
    saveRoomStateToStorage();
    showStatusBanner(rawWebhook ? "Saved Discord webhook URL." : "Cleared Discord webhook URL.");
  });

  enableBrowserAlertsButton.addEventListener("click", async () => {
    if (typeof Notification === "undefined") {
      return;
    }
    const permissionResult = await Notification.requestPermission();
    updateSettingsControls();
    if (permissionResult === "granted") {
      showStatusBanner("Desktop notifications enabled.");
    } else {
      showStatusBanner("Notifications were not granted by the browser.", "warning");
    }
  });

  testAlarmButton.addEventListener("click", () => {
    showStatusBanner("Test alarm armed. Firing in 5 seconds...");
    window.setTimeout(() => {
      playAlertChime(true);
      sendBrowserNotification("ROB RUN Test Alarm", "Your browser alert chime and notification are working.");
      sendOptionalDiscordWebhook("🧪 **[TEST ALARM]** 🌿 ROB RUN web timer webhook ping succeeded!");
      showStatusBanner("Test alarm fired! Sound, browser alert, and webhook (if set) triggered.", "warning");
    }, 5000);
  });

  wipeResetButton.addEventListener("click", () => {
    const confirmed = window.confirm(
      "Reset season harvest counts, clear history, and stop all timers? Your tables, boosters, and bushes will stay saved."
    );
    if (!confirmed) {
      return;
    }
    roomState.totalHarvestCount = 0;
    roomState.estimatedCumulativeEarnings = 0;
    roomState.recentHarvests = [];
    roomState.tables.forEach((table) => {
      stopTableTimer(table);
      table.totalHarvestCount = 0;
      table.estimatedCumulativeEarnings = 0;
    });
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner("Wipe reset complete. Tables, boosters, and bush counts were preserved.");
  });

  renderEntirePage();
  window.setInterval(updateLiveCountdownsAndMetrics, 1000);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    calculateGrowCycleSeconds,
    calculateTableProfitEstimates,
    parseMinutesOrClockInput,
    isValidDiscordWebhookUrl,
    formatDurationShort,
    formatClockCountdown,
  };
}
