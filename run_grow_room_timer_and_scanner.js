const BASE_GROW_DURATION_SECONDS = 3600;
const FAN_BOOST_PERCENT = 12;
const WATER_PUMP_BOOST_PERCENT = 14;
const UV_LAMP_BOOST_PERCENT = 24;
const MAX_BOOSTERS_PER_TYPE = 3;
const MAX_TABLES_PER_ROOM = 6;
const MAX_BUSHES_PER_TABLE = 6;
const FIVE_MINUTE_WARNING_SECONDS = 300;
const MINIMUM_CYCLE_SECONDS = 60;

const UNCOMMON_BAG_VALUE = 4000;
const EPIC_BAG_VALUE = 6000;
const LEGENDARY_BAG_VALUE = 8000;

const STORAGE_KEY = "robrun_grow_room_web_state_v1";
const TESSERACT_CDN_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";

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

function extractGrowTableHintsFromOcrText(rawOcrText, targetCycleSeconds) {
  const normalizedText = String(rawOcrText || "").replace(/\s+/g, " ").trim();
  const loweredText = normalizedText.toLowerCase();

  let remainingSeconds = null;
  let timeDetectionNote = "";

  const hmsMatch = normalizedText.match(/\b(\d{1,2})\s*:\s*([0-5]\d)\s*:\s*([0-5]\d)\b/);
  const msMatch = normalizedText.match(/\b(\d{1,2})\s*:\s*([0-5]\d)\b/);
  const hoursMinutesMatch = loweredText.match(/\b(\d{1,2})\s*h(?:r|rs|our|ours)?\s*(\d{1,2})\s*m(?:in|ins)?\b/);
  const minutesOnlyMatch = loweredText.match(/\b(\d{1,3})\s*(?:m|min|mins|minute|minutes)\b/);
  const percentMatch = normalizedText.match(/\b(100|[1-9]?\d)\s*%/);

  if (hmsMatch) {
    const candidateSeconds =
      Number.parseInt(hmsMatch[1], 10) * 3600 +
      Number.parseInt(hmsMatch[2], 10) * 60 +
      Number.parseInt(hmsMatch[3], 10);
    if (candidateSeconds > 0 && candidateSeconds <= 86400) {
      remainingSeconds = candidateSeconds;
      timeDetectionNote = `Matched clock ${hmsMatch[0]}`;
    }
  } else if (msMatch) {
    const candidateSeconds = Number.parseInt(msMatch[1], 10) * 60 + Number.parseInt(msMatch[2], 10);
    if (candidateSeconds > 0 && candidateSeconds <= 7200) {
      remainingSeconds = candidateSeconds;
      timeDetectionNote = `Matched timer ${msMatch[0]}`;
    }
  } else if (hoursMinutesMatch) {
    const candidateSeconds =
      Number.parseInt(hoursMinutesMatch[1], 10) * 3600 + Number.parseInt(hoursMinutesMatch[2], 10) * 60;
    if (candidateSeconds > 0 && candidateSeconds <= 86400) {
      remainingSeconds = candidateSeconds;
      timeDetectionNote = `Matched duration ${hoursMinutesMatch[0]}`;
    }
  } else if (minutesOnlyMatch) {
    const candidateMinutes = Number.parseInt(minutesOnlyMatch[1], 10);
    if (candidateMinutes > 0 && candidateMinutes <= 240) {
      remainingSeconds = candidateMinutes * 60;
      timeDetectionNote = `Matched ${candidateMinutes}m`;
    }
  } else if (percentMatch) {
    const progressPercent = Number.parseInt(percentMatch[1], 10);
    if (progressPercent >= 0 && progressPercent < 100) {
      const safeCycle = Math.max(MINIMUM_CYCLE_SECONDS, Number(targetCycleSeconds) || BASE_GROW_DURATION_SECONDS);
      remainingSeconds = Math.max(1, Math.round(safeCycle * (1 - progressPercent / 100)));
      timeDetectionNote = `Converted ${progressPercent}% progress using target table cycle`;
    }
  }

  let detectedFans = 0;
  let detectedPumps = 0;
  let detectedUvs = 0;

  const textWithoutClocks = loweredText
    .replace(/\b\d{1,2}\s*:\s*[0-5]\d(?:\s*:\s*[0-5]\d)?\b/g, " ")
    .replace(/\b(?:100|[1-9]?\d)\s*%/g, " ");

  const fanCountMatch = textWithoutClocks.match(/\b([1-3])\s*(?:x\s*)?fans?\b|\bfans?\s*(?:x\s*)?([1-3])\b/);
  if (fanCountMatch) {
    detectedFans = clampBoosterCount(fanCountMatch[1] || fanCountMatch[2]);
  } else if (/\bfans?\b/.test(textWithoutClocks)) {
    detectedFans = 1;
  }

  const pumpCountMatch = textWithoutClocks.match(
    /\b([1-3])\s*(?:x\s*)?(?:water\s*)?pumps?\b|\b(?:water\s*)?pumps?\s*(?:x\s*)?([1-3])\b/
  );
  if (pumpCountMatch) {
    detectedPumps = clampBoosterCount(pumpCountMatch[1] || pumpCountMatch[2]);
  } else if (/\b(?:water\s*pumps?|pumps?)\b/.test(textWithoutClocks)) {
    detectedPumps = 1;
  }

  const uvCountMatch = textWithoutClocks.match(
    /\b([1-3])\s*(?:x\s*)?uv(?:\s*lamps?|\s*lights?)?\b|\buv(?:\s*lamps?|\s*lights?)?\s*(?:x\s*)?([1-3])\b/
  );
  if (uvCountMatch) {
    detectedUvs = clampBoosterCount(uvCountMatch[1] || uvCountMatch[2]);
  } else if (/\buv\b/.test(textWithoutClocks)) {
    detectedUvs = 1;
  }

  let textRarityHint = null;
  if (/\b(?:legendary|gold)\b/.test(loweredText)) {
    textRarityHint = "gold";
  } else if (/\b(?:epic|purple)\b/.test(loweredText)) {
    textRarityHint = "purple";
  } else if (/\b(?:uncommon|green)\b/.test(loweredText)) {
    textRarityHint = "green";
  }

  return {
    remainingSeconds,
    timeDetectionNote,
    detectedFans,
    detectedPumps,
    detectedUvs,
    hasBoosterHints: detectedFans > 0 || detectedPumps > 0 || detectedUvs > 0,
    textRarityHint,
    normalizedText,
  };
}

function detectDominantBushColorFromRgba(pixelBytes) {
  let greenVotes = 0;
  let purpleVotes = 0;
  let goldVotes = 0;

  // Sample every 4th pixel for fast local scan on large screenshots
  for (let offset = 0; offset < pixelBytes.length; offset += 16) {
    const red = pixelBytes[offset] / 255;
    const green = pixelBytes[offset + 1] / 255;
    const blue = pixelBytes[offset + 2] / 255;

    const maxChannel = Math.max(red, green, blue);
    const minChannel = Math.min(red, green, blue);
    const chroma = maxChannel - minChannel;
    if (maxChannel < 0.25 || chroma < 0.18) {
      continue;
    }

    const saturation = chroma / maxChannel;
    if (saturation < 0.35) {
      continue;
    }

    let hueDegrees = 0;
    if (maxChannel === red) {
      hueDegrees = ((green - blue) / chroma) % 6;
    } else if (maxChannel === green) {
      hueDegrees = (blue - red) / chroma + 2;
    } else {
      hueDegrees = (red - green) / chroma + 4;
    }
    hueDegrees *= 60;
    if (hueDegrees < 0) {
      hueDegrees += 360;
    }

    if (hueDegrees >= 85 && hueDegrees <= 155) {
      greenVotes += 1;
    } else if (hueDegrees >= 255 && hueDegrees <= 310) {
      purpleVotes += 1;
    } else if (hueDegrees >= 32 && hueDegrees <= 62) {
      goldVotes += 1;
    }
  }

  const totalVotes = greenVotes + purpleVotes + goldVotes;
  if (totalVotes < 25) {
    return null;
  }
  if (goldVotes >= greenVotes && goldVotes >= purpleVotes) {
    return "gold";
  }
  if (purpleVotes >= greenVotes && purpleVotes >= goldVotes) {
    return "purple";
  }
  return "green";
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

  let loadedScannerImage = null;
  let cropRegionNormalized = null;
  let isDraggingCrop = false;
  let dragStartPoint = null;
  let activeScreenStream = null;
  let tesseractScriptPromise = null;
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

  const scanTargetTableSelect = document.getElementById("scanTargetTableSelect");
  const pasteHintButton = document.getElementById("pasteHintButton");
  const imageFileInput = document.getElementById("imageFileInput");
  const startScreenCaptureButton = document.getElementById("startScreenCaptureButton");
  const liveCaptureControls = document.getElementById("liveCaptureControls");
  const liveScreenVideo = document.getElementById("liveScreenVideo");
  const snapshotScreenButton = document.getElementById("snapshotScreenButton");
  const stopScreenCaptureButton = document.getElementById("stopScreenCaptureButton");
  const scannerStage = document.getElementById("scannerStage");
  const scannerPlaceholder = document.getElementById("scannerPlaceholder");
  const scannerCanvas = document.getElementById("scannerCanvas");
  const scannerRunRow = document.getElementById("scannerRunRow");
  const runOcrScanButton = document.getElementById("runOcrScanButton");
  const clearCropButton = document.getElementById("clearCropButton");
  const clearScannerImageButton = document.getElementById("clearScannerImageButton");
  const scannerProgressText = document.getElementById("scannerProgressText");

  const scanReviewForm = document.getElementById("scanReviewForm");
  const scanRawSummary = document.getElementById("scanRawSummary");
  const reviewRemainingTimeInput = document.getElementById("reviewRemainingTimeInput");
  const reviewBushColorSelect = document.getElementById("reviewBushColorSelect");
  const reviewBushCountInput = document.getElementById("reviewBushCountInput");
  const reviewFanCountInput = document.getElementById("reviewFanCountInput");
  const reviewPumpCountInput = document.getElementById("reviewPumpCountInput");
  const reviewUvCountInput = document.getElementById("reviewUvCountInput");
  const reviewApplyBoostersCheckbox = document.getElementById("reviewApplyBoostersCheckbox");
  const cancelScanReviewButton = document.getElementById("cancelScanReviewButton");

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

  function updateScanTargetSelect() {
    const previousSelection = Number.parseInt(scanTargetTableSelect.value, 10);
    scanTargetTableSelect.innerHTML = "";
    roomState.tables.forEach((tableRecord) => {
      const optionElement = document.createElement("option");
      optionElement.value = String(tableRecord.tableNumber);
      optionElement.textContent = `Table ${tableRecord.tableNumber}`;
      scanTargetTableSelect.appendChild(optionElement);
    });
    if (roomState.tables.some((table) => table.tableNumber === previousSelection)) {
      scanTargetTableSelect.value = String(previousSelection);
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
          <p class="sub-label">Boosters on Table ${tableRecord.tableNumber} (tap to cycle 0–3)</p>
          <div class="boosters-row">
            <button type="button" class="booster-toggle-button ${tableRecord.fanCount > 0 ? "is-active" : ""}" data-action="cycle-fan" data-table="${tableRecord.tableNumber}">
              <span class="booster-name">Fans</span>
              <span class="booster-count tabular-number">${tableRecord.fanCount}/3 (+${tableRecord.fanCount * FAN_BOOST_PERCENT}%)</span>
            </button>
            <button type="button" class="booster-toggle-button ${tableRecord.waterPumpCount > 0 ? "is-active" : ""}" data-action="cycle-pump" data-table="${tableRecord.tableNumber}">
              <span class="booster-name">Pumps</span>
              <span class="booster-count tabular-number">${tableRecord.waterPumpCount}/3 (+${tableRecord.waterPumpCount * WATER_PUMP_BOOST_PERCENT}%)</span>
            </button>
            <button type="button" class="booster-toggle-button is-uv ${tableRecord.uvLampCount > 0 ? "is-active" : ""}" data-action="cycle-uv" data-table="${tableRecord.tableNumber}">
              <span class="booster-name">UV lamps</span>
              <span class="booster-count tabular-number">${tableRecord.uvLampCount}/3 (+${tableRecord.uvLampCount * UV_LAMP_BOOST_PERCENT}%)</span>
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
    updateScanTargetSelect();
    renderTablesRack();
    renderHarvestLog();
  }

  // --- Room and Table Button Events ---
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
      tableRecord.fanCount = (clampBoosterCount(tableRecord.fanCount) + 1) % (MAX_BOOSTERS_PER_TYPE + 1);
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "cycle-pump") {
      tableRecord.waterPumpCount = (clampBoosterCount(tableRecord.waterPumpCount) + 1) % (MAX_BOOSTERS_PER_TYPE + 1);
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "cycle-uv") {
      tableRecord.uvLampCount = (clampBoosterCount(tableRecord.uvLampCount) + 1) % (MAX_BOOSTERS_PER_TYPE + 1);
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

  // --- Scanner: Image Loading, Crop Canvas, Live Screen Capture, and Local OCR ---
  function drawScannerCanvas() {
    if (!loadedScannerImage) {
      scannerCanvas.hidden = true;
      scannerPlaceholder.hidden = false;
      scannerRunRow.hidden = true;
      return;
    }

    const maxPreviewWidth = 520;
    const scaleFactor = Math.min(1, maxPreviewWidth / loadedScannerImage.width);
    const canvasWidth = Math.max(1, Math.round(loadedScannerImage.width * scaleFactor));
    const canvasHeight = Math.max(1, Math.round(loadedScannerImage.height * scaleFactor));

    scannerCanvas.width = canvasWidth;
    scannerCanvas.height = canvasHeight;
    scannerCanvas.hidden = false;
    scannerPlaceholder.hidden = true;
    scannerRunRow.hidden = false;

    const context = scannerCanvas.getContext("2d");
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    context.drawImage(loadedScannerImage, 0, 0, canvasWidth, canvasHeight);

    if (cropRegionNormalized) {
      const rectX = cropRegionNormalized.x * canvasWidth;
      const rectY = cropRegionNormalized.y * canvasHeight;
      const rectW = cropRegionNormalized.w * canvasWidth;
      const rectH = cropRegionNormalized.h * canvasHeight;

      context.fillStyle = "rgba(10, 14, 12, 0.48)";
      context.fillRect(0, 0, canvasWidth, canvasHeight);
      context.drawImage(
        loadedScannerImage,
        cropRegionNormalized.x * loadedScannerImage.width,
        cropRegionNormalized.y * loadedScannerImage.height,
        cropRegionNormalized.w * loadedScannerImage.width,
        cropRegionNormalized.h * loadedScannerImage.height,
        rectX,
        rectY,
        rectW,
        rectH
      );
      context.strokeStyle = "#e6a93c";
      context.lineWidth = 2;
      context.strokeRect(rectX, rectY, rectW, rectH);
    }
  }

  function loadImageBlobIntoScanner(imageBlob) {
    const objectUrl = URL.createObjectURL(imageBlob);
    const previewImage = new Image();
    previewImage.onload = () => {
      URL.revokeObjectURL(objectUrl);
      loadedScannerImage = previewImage;
      cropRegionNormalized = null;
      scanReviewForm.hidden = true;
      scannerProgressText.hidden = true;
      drawScannerCanvas();
      showStatusBanner("Image loaded. Drag to crop the timer area if needed, then click Scan image.");
    };
    previewImage.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      showStatusBanner("Could not read that image file.", "error");
    };
    previewImage.src = objectUrl;
  }

  function getPointerNormalizedCoords(pointerEvent) {
    const bounds = scannerCanvas.getBoundingClientRect();
    const clampedX = Math.max(0, Math.min(1, (pointerEvent.clientX - bounds.left) / bounds.width));
    const clampedY = Math.max(0, Math.min(1, (pointerEvent.clientY - bounds.top) / bounds.height));
    return { x: clampedX, y: clampedY };
  }

  scannerCanvas.addEventListener("pointerdown", (pointerEvent) => {
    if (!loadedScannerImage) {
      return;
    }
    scannerCanvas.setPointerCapture(pointerEvent.pointerId);
    isDraggingCrop = true;
    dragStartPoint = getPointerNormalizedCoords(pointerEvent);
    cropRegionNormalized = null;
    drawScannerCanvas();
  });

  scannerCanvas.addEventListener("pointermove", (pointerEvent) => {
    if (!isDraggingCrop || !dragStartPoint) {
      return;
    }
    const currentPoint = getPointerNormalizedCoords(pointerEvent);
    const minX = Math.min(dragStartPoint.x, currentPoint.x);
    const minY = Math.min(dragStartPoint.y, currentPoint.y);
    const width = Math.abs(currentPoint.x - dragStartPoint.x);
    const height = Math.abs(currentPoint.y - dragStartPoint.y);

    if (width > 0.02 && height > 0.02) {
      cropRegionNormalized = { x: minX, y: minY, w: width, h: height };
      drawScannerCanvas();
    }
  });

  scannerCanvas.addEventListener("pointerup", () => {
    isDraggingCrop = false;
    dragStartPoint = null;
  });

  window.addEventListener("paste", (pasteEvent) => {
    const clipboardItems = pasteEvent.clipboardData ? pasteEvent.clipboardData.items : [];
    for (const item of clipboardItems) {
      if (item.type && item.type.startsWith("image/")) {
        const pastedFile = item.getAsFile();
        if (pastedFile) {
          loadImageBlobIntoScanner(pastedFile);
          return;
        }
      }
    }
  });

  pasteHintButton.addEventListener("click", async () => {
    if (navigator.clipboard && navigator.clipboard.read) {
      try {
        const clipboardContents = await navigator.clipboard.read();
        for (const clipboardItem of clipboardContents) {
          const imageType = clipboardItem.types.find((typeName) => typeName.startsWith("image/"));
          if (imageType) {
            const imageBlob = await clipboardItem.getType(imageType);
            loadImageBlobIntoScanner(imageBlob);
            return;
          }
        }
        showStatusBanner("No image found on your clipboard. Take a screenshot first, then press Ctrl+V.", "warning");
        return;
      } catch {
        // Fall back to standard Ctrl+V hint if browser requires manual paste
      }
    }
    showStatusBanner("Take a screenshot (Win+Shift+S), click anywhere on this page, and press Ctrl+V.");
  });

  imageFileInput.addEventListener("change", () => {
    const selectedFile = imageFileInput.files && imageFileInput.files[0];
    if (selectedFile) {
      loadImageBlobIntoScanner(selectedFile);
      imageFileInput.value = "";
    }
  });

  scannerStage.addEventListener("dragover", (dragEvent) => {
    dragEvent.preventDefault();
  });

  scannerStage.addEventListener("drop", (dropEvent) => {
    dropEvent.preventDefault();
    const droppedFile = dropEvent.dataTransfer && dropEvent.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith("image/")) {
      loadImageBlobIntoScanner(droppedFile);
    }
  });

  function stopActiveScreenCapture() {
    if (activeScreenStream) {
      activeScreenStream.getTracks().forEach((track) => track.stop());
      activeScreenStream = null;
    }
    liveScreenVideo.srcObject = null;
    liveCaptureControls.hidden = true;
  }

  startScreenCaptureButton.addEventListener("click", async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      showStatusBanner(
        "Live screen capture needs HTTPS (Vercel) or localhost on desktop. Use Paste (Ctrl+V) or Upload photo instead.",
        "warning"
      );
      return;
    }
    try {
      stopActiveScreenCapture();
      activeScreenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 10, max: 15 } },
        audio: false,
      });
      liveScreenVideo.srcObject = activeScreenStream;
      liveCaptureControls.hidden = false;
      activeScreenStream.getVideoTracks()[0].addEventListener("ended", () => {
        stopActiveScreenCapture();
      });
      showStatusBanner("Screen share active. Click Grab frame from screen whenever you're looking at your Grow Table.");
    } catch {
      showStatusBanner("Screen share canceled or blocked by browser permissions.", "warning");
    }
  });

  snapshotScreenButton.addEventListener("click", () => {
    if (!activeScreenStream || !liveScreenVideo.videoWidth) {
      showStatusBanner("Waiting for video frame from screen share...", "warning");
      return;
    }
    const grabCanvas = document.createElement("canvas");
    grabCanvas.width = liveScreenVideo.videoWidth;
    grabCanvas.height = liveScreenVideo.videoHeight;
    grabCanvas.getContext("2d").drawImage(liveScreenVideo, 0, 0);
    grabCanvas.toBlob((frameBlob) => {
      if (frameBlob) {
        loadImageBlobIntoScanner(frameBlob);
      }
    }, "image/png");
  });

  stopScreenCaptureButton.addEventListener("click", () => {
    stopActiveScreenCapture();
    showStatusBanner("Stopped screen share.");
  });

  clearCropButton.addEventListener("click", () => {
    cropRegionNormalized = null;
    drawScannerCanvas();
  });

  clearScannerImageButton.addEventListener("click", () => {
    loadedScannerImage = null;
    cropRegionNormalized = null;
    scanReviewForm.hidden = true;
    scannerProgressText.hidden = true;
    drawScannerCanvas();
  });

  function ensureTesseractLoaded() {
    if (window.Tesseract) {
      return Promise.resolve(window.Tesseract);
    }
    if (tesseractScriptPromise) {
      return tesseractScriptPromise;
    }
    tesseractScriptPromise = new Promise((resolve, reject) => {
      const scriptElement = document.createElement("script");
      scriptElement.src = TESSERACT_CDN_URL;
      scriptElement.onload = () => {
        if (window.Tesseract) {
          resolve(window.Tesseract);
        } else {
          reject(new Error("OCR library did not initialize."));
        }
      };
      scriptElement.onerror = () => reject(new Error("Failed to load in-browser OCR library."));
      document.head.appendChild(scriptElement);
    });
    return tesseractScriptPromise;
  }

  function buildCroppedCanvasesForScan() {
    const sourceX = cropRegionNormalized ? Math.round(cropRegionNormalized.x * loadedScannerImage.width) : 0;
    const sourceY = cropRegionNormalized ? Math.round(cropRegionNormalized.y * loadedScannerImage.height) : 0;
    const sourceW = cropRegionNormalized
      ? Math.max(10, Math.round(cropRegionNormalized.w * loadedScannerImage.width))
      : loadedScannerImage.width;
    const sourceH = cropRegionNormalized
      ? Math.max(10, Math.round(cropRegionNormalized.h * loadedScannerImage.height))
      : loadedScannerImage.height;

    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = sourceW;
    colorCanvas.height = sourceH;
    const colorContext = colorCanvas.getContext("2d");
    colorContext.drawImage(loadedScannerImage, sourceX, sourceY, sourceW, sourceH, 0, 0, sourceW, sourceH);

    // Upscale and increase contrast for OCR readability on dark game UIs
    const upscaleFactor = sourceW < 700 ? 2 : 1;
    const ocrCanvas = document.createElement("canvas");
    ocrCanvas.width = sourceW * upscaleFactor;
    ocrCanvas.height = sourceH * upscaleFactor;
    const ocrContext = ocrCanvas.getContext("2d");
    ocrContext.filter = "grayscale(100%) contrast(175%)";
    ocrContext.drawImage(colorCanvas, 0, 0, ocrCanvas.width, ocrCanvas.height);

    return { colorCanvas, ocrCanvas };
  }

  runOcrScanButton.addEventListener("click", async () => {
    if (!loadedScannerImage) {
      return;
    }
    runOcrScanButton.disabled = true;
    scannerProgressText.hidden = false;
    scannerProgressText.textContent = "Loading local OCR engine (first scan takes a few seconds)...";

    try {
      const { colorCanvas, ocrCanvas } = buildCroppedCanvasesForScan();
      const colorPixels = colorCanvas
        .getContext("2d")
        .getImageData(0, 0, colorCanvas.width, colorCanvas.height).data;
      const dominantColorHint = detectDominantBushColorFromRgba(colorPixels);

      const targetTableNumber = Number.parseInt(scanTargetTableSelect.value, 10) || 1;
      const targetTable = findTableByNumber(targetTableNumber) || roomState.tables[0];
      const { cycleSeconds } = getTableCycleAndProfit(targetTable);

      const TesseractLib = await ensureTesseractLoaded();
      const ocrResult = await TesseractLib.recognize(ocrCanvas, "eng", {
        logger: (progressInfo) => {
          if (progressInfo.status === "recognizing text") {
            const percentDone = Math.round((progressInfo.progress || 0) * 100);
            scannerProgressText.textContent = `Scanning image locally... ${percentDone}%`;
          }
        },
      });

      const rawText = ocrResult && ocrResult.data ? ocrResult.data.text : "";
      const extractedHints = extractGrowTableHintsFromOcrText(rawText, cycleSeconds);
      const chosenColorHint = extractedHints.textRarityHint || dominantColorHint || "keep";

      reviewRemainingTimeInput.value = extractedHints.remainingSeconds
        ? formatClockCountdown(extractedHints.remainingSeconds)
        : "";
      reviewBushColorSelect.value = chosenColorHint;
      reviewBushCountInput.value = "6";
      reviewFanCountInput.value = String(extractedHints.detectedFans);
      reviewPumpCountInput.value = String(extractedHints.detectedPumps);
      reviewUvCountInput.value = String(extractedHints.detectedUvs);
      reviewApplyBoostersCheckbox.checked = extractedHints.hasBoosterHints;

      const summaryBits = [];
      summaryBits.push(extractedHints.timeDetectionNote || "No timer text found — type time manually below");
      if (chosenColorHint !== "keep") {
        summaryBits.push(`Color hint: ${chosenColorHint}`);
      }
      if (extractedHints.hasBoosterHints) {
        summaryBits.push(
          `Boosters found: ${extractedHints.detectedFans}F / ${extractedHints.detectedPumps}P / ${extractedHints.detectedUvs}UV`
        );
      }
      scanRawSummary.textContent = summaryBits.join(" | ");
      scanReviewForm.hidden = false;
      scannerProgressText.hidden = true;
    } catch (scanError) {
      scannerProgressText.hidden = true;
      showStatusBanner(
        `Local scan could not finish (${scanError.message}). You can still sync the timer manually on the table.`,
        "error"
      );
    } finally {
      runOcrScanButton.disabled = false;
    }
  });

  scanReviewForm.addEventListener("submit", (submitEvent) => {
    submitEvent.preventDefault();
    const targetTableNumber = Number.parseInt(scanTargetTableSelect.value, 10);
    const targetTable = findTableByNumber(targetTableNumber);
    if (!targetTable) {
      return;
    }

    const appliedUpdates = [];

    if (reviewApplyBoostersCheckbox.checked) {
      targetTable.fanCount = clampBoosterCount(reviewFanCountInput.value);
      targetTable.waterPumpCount = clampBoosterCount(reviewPumpCountInput.value);
      targetTable.uvLampCount = clampBoosterCount(reviewUvCountInput.value);
      targetTable.customDurationMinutes = null;
      appliedUpdates.push("boosters");
    }

    const chosenBushColor = reviewBushColorSelect.value;
    if (chosenBushColor !== "keep") {
      const bushCount = Math.max(1, Math.min(MAX_BUSHES_PER_TABLE, Number.parseInt(reviewBushCountInput.value, 10) || 6));
      targetTable.uncommonBushCount = chosenBushColor === "green" ? bushCount : 0;
      targetTable.epicBushCount = chosenBushColor === "purple" ? bushCount : 0;
      targetTable.legendaryBushCount = chosenBushColor === "gold" ? bushCount : 0;
      appliedUpdates.push(`${bushCount} ${chosenBushColor} bushes`);
    }

    const timeInputText = reviewRemainingTimeInput.value.trim();
    if (timeInputText) {
      const parsedRemainingSeconds = parseMinutesOrClockInput(timeInputText);
      if (!parsedRemainingSeconds) {
        showStatusBanner("Enter a valid time remaining like 24:30 or 18 (or leave blank to keep timer).", "error");
        return;
      }
      startTableTimer(targetTable, parsedRemainingSeconds);
      appliedUpdates.push(`timer (${formatClockCountdown(parsedRemainingSeconds)})`);
    }

    if (!appliedUpdates.length) {
      showStatusBanner("Nothing selected to apply. Enter a time, color, or check boosters.", "warning");
      return;
    }

    saveRoomStateToStorage();
    renderEntirePage();
    scanReviewForm.hidden = true;
    showStatusBanner(`Applied to Table ${targetTable.tableNumber}: ${appliedUpdates.join(", ")}.`);
  });

  cancelScanReviewButton.addEventListener("click", () => {
    scanReviewForm.hidden = true;
  });

  renderEntirePage();
  window.setInterval(updateLiveCountdownsAndMetrics, 1000);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    calculateGrowCycleSeconds,
    calculateTableProfitEstimates,
    parseMinutesOrClockInput,
    extractGrowTableHintsFromOcrText,
    detectDominantBushColorFromRgba,
    isValidDiscordWebhookUrl,
    formatDurationShort,
    formatClockCountdown,
  };
}
