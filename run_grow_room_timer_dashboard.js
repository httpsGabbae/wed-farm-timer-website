const BASE_GROW_DURATION_SECONDS = 3600;
const FAN_BOOST_PERCENT = 12;
const WATER_PUMP_BOOST_PERCENT = 14;
const UV_LAMP_BOOST_PERCENT = 24;
const MAX_BOOSTERS_PER_TYPE = 1;
const MAX_TABLES_PER_ROOM = 6;
const MAX_BUSHES_PER_TABLE = 6;
const MAX_NOTORIETY_BONUS_PERCENT = 500;
const FIVE_MINUTE_WARNING_SECONDS = 300;
const MINIMUM_CYCLE_SECONDS = 60;

const UNCOMMON_BAG_VALUE = 4000;
const EPIC_BAG_VALUE = 6000;
const LEGENDARY_BAG_VALUE = 8000;

const STORAGE_KEY = "robrun_grow_room_web_state_v1";
const RAILWAY_SYNC_STORAGE_KEY = "robrun_railway_sync_config_v1";

function clampBoosterCount(rawCount) {
  const numericValue = Number.parseInt(rawCount, 10);
  if (Number.isNaN(numericValue)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_BOOSTERS_PER_TYPE, numericValue));
}

function clampTableBushCounts(rawGreen, rawPurple, rawGold) {
  let greenCount = Math.max(0, Number.parseInt(rawGreen, 10) || 0);
  let purpleCount = Math.max(0, Number.parseInt(rawPurple, 10) || 0);
  let goldCount = Math.max(0, Number.parseInt(rawGold, 10) || 0);

  let remainingSlots = MAX_BUSHES_PER_TABLE;
  const safeGold = Math.min(goldCount, remainingSlots);
  remainingSlots -= safeGold;

  const safePurple = Math.min(purpleCount, remainingSlots);
  remainingSlots -= safePurple;

  const safeGreen = Math.min(greenCount, remainingSlots);

  return {
    uncommonBushCount: safeGreen,
    epicBushCount: safePurple,
    legendaryBushCount: safeGold,
  };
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
  const safeNotoriety = Math.max(0, Math.min(MAX_NOTORIETY_BONUS_PERCENT, Number(notorietyBonusPercent) || 0));
  const safeCycleSeconds = Math.max(
    MINIMUM_CYCLE_SECONDS,
    Number(cycleDurationSeconds) || BASE_GROW_DURATION_SECONDS
  );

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

function calculateRgbDistance(firstRgb, secondRgb) {
  const redDiff = firstRgb[0] - secondRgb[0];
  const greenDiff = firstRgb[1] - secondRgb[1];
  const blueDiff = firstRgb[2] - secondRgb[2];
  return Math.sqrt(redDiff * redDiff + greenDiff * greenDiff + blueDiff * blueDiff);
}

function isBrightBarWhitePixel(red, green, blue) {
  const minChannel = Math.min(red, green, blue);
  const maxChannel = Math.max(red, green, blue);
  return minChannel >= 195 && maxChannel - minChannel <= 45;
}

function readAverageRgbAt(pixelBytes, imageWidth, startX, rowY, sampleCount) {
  let redSum = 0;
  let greenSum = 0;
  let blueSum = 0;
  let actualSamples = 0;

  for (let offset = 0; offset < sampleCount; offset += 1) {
    const sampleX = startX + offset;
    if (sampleX < 0 || sampleX >= imageWidth) {
      continue;
    }
    const byteIndex = (rowY * imageWidth + sampleX) * 4;
    redSum += pixelBytes[byteIndex];
    greenSum += pixelBytes[byteIndex + 1];
    blueSum += pixelBytes[byteIndex + 2];
    actualSamples += 1;
  }

  if (actualSamples === 0) {
    return [0, 0, 0];
  }
  return [redSum / actualSamples, greenSum / actualSamples, blueSum / actualSamples];
}

function detectGrowProgressBarsFromRgba(pixelBytes, imageWidth, imageHeight) {
  if (!pixelBytes || imageWidth < 20 || imageHeight < 8) {
    return { bars: [], medianGrowthPercent: null };
  }

  const maxBarHeight = Math.max(24, Math.round(imageHeight * 0.05));
  const horizontalJoinTolerance = Math.max(5, Math.round(imageWidth * 0.008));

  const finishedBands = [];
  let activeBands = [];

  for (let rowY = 0; rowY < imageHeight; rowY += 1) {
    const rowWhiteRuns = [];
    let runStartX = -1;

    for (let colX = 0; colX < imageWidth; colX += 1) {
      const byteIndex = (rowY * imageWidth + colX) * 4;
      const isWhite = isBrightBarWhitePixel(
        pixelBytes[byteIndex],
        pixelBytes[byteIndex + 1],
        pixelBytes[byteIndex + 2]
      );
      if (isWhite) {
        if (runStartX === -1) {
          runStartX = colX;
        }
      } else if (runStartX !== -1) {
        if (colX - runStartX >= 3) {
          rowWhiteRuns.push({ startX: runStartX, endX: colX - 1 });
        }
        runStartX = -1;
      }
    }
    if (runStartX !== -1 && imageWidth - runStartX >= 3) {
      rowWhiteRuns.push({ startX: runStartX, endX: imageWidth - 1 });
    }

    const nextActiveBands = [];
    const matchedBandIndexes = new Set();

    for (const run of rowWhiteRuns) {
      let matchedIndex = -1;
      for (let bandIndex = 0; bandIndex < activeBands.length; bandIndex += 1) {
        if (matchedBandIndexes.has(bandIndex)) {
          continue;
        }
        const candidate = activeBands[bandIndex];
        if (
          candidate.bottomY === rowY - 1 &&
          Math.abs(candidate.startX - run.startX) <= horizontalJoinTolerance &&
          Math.abs(candidate.endX - run.endX) <= horizontalJoinTolerance
        ) {
          matchedIndex = bandIndex;
          break;
        }
      }

      if (matchedIndex !== -1) {
        matchedBandIndexes.add(matchedIndex);
        const existingBand = activeBands[matchedIndex];
        existingBand.bottomY = rowY;
        existingBand.startX = Math.min(existingBand.startX, run.startX);
        existingBand.endX = Math.max(existingBand.endX, run.endX);
        nextActiveBands.push(existingBand);
      } else {
        nextActiveBands.push({
          startX: run.startX,
          endX: run.endX,
          topY: rowY,
          bottomY: rowY,
        });
      }
    }

    for (let bandIndex = 0; bandIndex < activeBands.length; bandIndex += 1) {
      if (!matchedBandIndexes.has(bandIndex)) {
        finishedBands.push(activeBands[bandIndex]);
      }
    }
    activeBands = nextActiveBands;
  }

  for (const remainingBand of activeBands) {
    finishedBands.push(remainingBand);
  }

  const partialBars = [];
  const fullWhiteCandidateBars = [];

  for (const band of finishedBands) {
    const barHeight = band.bottomY - band.topY + 1;
    const filledWidth = band.endX - band.startX + 1;
    if (barHeight < 2 || barHeight > maxBarHeight || filledWidth < 3) {
      continue;
    }

    const centerY = Math.floor((band.topY + band.bottomY) / 2);
    const referenceBackgroundY =
      band.topY >= 5 ? band.topY - 5 : Math.min(imageHeight - 1, band.bottomY + 5);

    const trackStartX = band.endX + 2;
    let foundUnfilledTrack = false;

    if (trackStartX + 3 < imageWidth) {
      const referenceTrackRgb = readAverageRgbAt(pixelBytes, imageWidth, trackStartX, centerY, 3);
      const backgroundAboveRgb = readAverageRgbAt(pixelBytes, imageWidth, trackStartX, referenceBackgroundY, 3);

      const trackChannelSpread =
        Math.max(referenceTrackRgb[0], referenceTrackRgb[1], referenceTrackRgb[2]) -
        Math.min(referenceTrackRgb[0], referenceTrackRgb[1], referenceTrackRgb[2]);

      if (
        calculateRgbDistance(referenceTrackRgb, backgroundAboveRgb) >= 20 &&
        trackChannelSpread <= 55
      ) {
        let trackEndX = trackStartX;
        let mismatchStreak = 0;

        for (let scanX = trackStartX; scanX < imageWidth; scanX += 1) {
          const byteIndex = (centerY * imageWidth + scanX) * 4;
          const currentRgb = [
            pixelBytes[byteIndex],
            pixelBytes[byteIndex + 1],
            pixelBytes[byteIndex + 2],
          ];
          if (calculateRgbDistance(currentRgb, referenceTrackRgb) <= 30) {
            trackEndX = scanX;
            mismatchStreak = 0;
          } else {
            mismatchStreak += 1;
            if (mismatchStreak >= 2) {
              break;
            }
          }
        }

        const totalBarWidth = trackEndX - band.startX + 1;
        const trackMidX = Math.floor((trackStartX + trackEndX) / 2);
        const midTrackRgb = readAverageRgbAt(pixelBytes, imageWidth, trackMidX, centerY, 3);
        const midBackgroundRgb = readAverageRgbAt(pixelBytes, imageWidth, trackMidX, referenceBackgroundY, 3);

        if (
          totalBarWidth >= filledWidth + 4 &&
          totalBarWidth >= barHeight * 8 &&
          calculateRgbDistance(midTrackRgb, midBackgroundRgb) >= 22
        ) {
          const growthPercent = Math.max(1, Math.min(99.5, (filledWidth / totalBarWidth) * 100));
          partialBars.push({
            x: band.startX,
            y: band.topY,
            width: totalBarWidth,
            height: barHeight,
            filledWidth,
            growthPercent,
          });
          foundUnfilledTrack = true;
        }
      }
    }

    if (!foundUnfilledTrack && filledWidth >= barHeight * 12) {
      const fillRgb = readAverageRgbAt(pixelBytes, imageWidth, band.startX + 2, centerY, 3);
      const backgroundRgb = readAverageRgbAt(pixelBytes, imageWidth, band.startX + 2, referenceBackgroundY, 3);
      if (calculateRgbDistance(fillRgb, backgroundRgb) >= 60) {
        fullWhiteCandidateBars.push({
          x: band.startX,
          y: band.topY,
          width: filledWidth,
          height: barHeight,
          filledWidth,
          growthPercent: 100,
        });
      }
    }
  }

  const chosenBars = partialBars.length > 0 ? partialBars : fullWhiteCandidateBars;
  if (chosenBars.length === 0) {
    return { bars: [], medianGrowthPercent: null };
  }

  const sortedPercents = chosenBars
    .map((bar) => bar.growthPercent)
    .sort((firstValue, secondValue) => firstValue - secondValue);
  const middleIndex = Math.floor(sortedPercents.length / 2);
  const medianGrowthPercent =
    sortedPercents.length % 2 === 1
      ? sortedPercents[middleIndex]
      : (sortedPercents[middleIndex - 1] + sortedPercents[middleIndex]) / 2;

  return {
    bars: chosenBars,
    medianGrowthPercent: Math.round(medianGrowthPercent * 10) / 10,
  };
}

function calculateRemainingSecondsFromGrowthPercent(growthPercent, targetCycleSeconds) {
  const safePercent = Math.max(0, Math.min(100, Number(growthPercent)));
  if (!Number.isFinite(safePercent)) {
    return null;
  }
  const safeCycle = Math.max(MINIMUM_CYCLE_SECONDS, Number(targetCycleSeconds) || BASE_GROW_DURATION_SECONDS);
  if (safePercent >= 99.5) {
    return 0;
  }
  return Math.max(1, Math.round(safeCycle * (1 - safePercent / 100)));
}

function normalizeRailwayApiUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  if (!trimmed) {
    return { url: null, error: "Enter your Railway public URL (https://....up.railway.app)." };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.hostname.endsWith(".railway.internal")) {
      return {
        url: null,
        error:
          "That is Railway's private internal address. Open Railway Settings → Networking → Public Networking → Generate Domain for a public https://....up.railway.app URL.",
      };
    }
    const isLocalhost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !isLocalhost) {
      return { url: null, error: "Railway URL must use https://." };
    }
    return { url: parsed.origin, error: null };
  } catch {
    return { url: null, error: "Enter a valid Railway URL like https://your-bot.up.railway.app." };
  }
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

function sanitizeLoadedRoomState(rawParsed) {
  const defaults = createDefaultRoomState();
  if (!rawParsed || typeof rawParsed !== "object" || !Array.isArray(rawParsed.tables) || rawParsed.tables.length === 0) {
    return defaults;
  }

  const safeFormulaMode =
    rawParsed.formulaMode === "speed_multiplier" ? "speed_multiplier" : "time_reduction";
  const parsedNotoriety = Number(rawParsed.notorietyBonusPercent);
  const safeNotoriety =
    Number.isFinite(parsedNotoriety) && parsedNotoriety >= 0
      ? Math.min(MAX_NOTORIETY_BONUS_PERCENT, Math.round(parsedNotoriety))
      : 0;
  const rawWebhook = typeof rawParsed.discordWebhookUrl === "string" ? rawParsed.discordWebhookUrl.trim() : "";
  const safeWebhook = rawWebhook && isValidDiscordWebhookUrl(rawWebhook) ? rawWebhook : "";

  const usedNumbers = new Set();
  const sanitizedTables = [];

  for (const rawTable of rawParsed.tables.slice(0, MAX_TABLES_PER_ROOM)) {
    if (!rawTable || typeof rawTable !== "object") {
      continue;
    }

    let candidateNumber = Number.parseInt(rawTable.tableNumber, 10);
    if (
      Number.isNaN(candidateNumber) ||
      candidateNumber < 1 ||
      candidateNumber > MAX_TABLES_PER_ROOM ||
      usedNumbers.has(candidateNumber)
    ) {
      candidateNumber = 1;
      while (usedNumbers.has(candidateNumber) && candidateNumber <= MAX_TABLES_PER_ROOM) {
        candidateNumber += 1;
      }
    }
    if (candidateNumber > MAX_TABLES_PER_ROOM) {
      break;
    }
    usedNumbers.add(candidateNumber);

    const clampedBushes = clampTableBushCounts(
      rawTable.uncommonBushCount,
      rawTable.epicBushCount,
      rawTable.legendaryBushCount
    );

    const parsedCustomMinutes = Number(rawTable.customDurationMinutes);
    const safeCustomMinutes =
      rawTable.customDurationMinutes !== null &&
      rawTable.customDurationMinutes !== undefined &&
      Number.isFinite(parsedCustomMinutes) &&
      parsedCustomMinutes >= 1 &&
      parsedCustomMinutes <= 1440
        ? parsedCustomMinutes
        : null;

    const isTimerRunning = Boolean(rawTable.isTimerRunning && Number.isFinite(Number(rawTable.timerReadyAtMs)));
    const safeReadyAtMs = isTimerRunning ? Number(rawTable.timerReadyAtMs) : null;
    const safeStartedAtMs =
      isTimerRunning && Number.isFinite(Number(rawTable.timerStartedAtMs))
        ? Number(rawTable.timerStartedAtMs)
        : null;

    sanitizedTables.push({
      ...createEmptyTableRecord(candidateNumber),
      tableNumber: candidateNumber,
      fanCount: clampBoosterCount(rawTable.fanCount),
      waterPumpCount: clampBoosterCount(rawTable.waterPumpCount),
      uvLampCount: clampBoosterCount(rawTable.uvLampCount),
      customDurationMinutes: safeCustomMinutes,
      uncommonBushCount: clampedBushes.uncommonBushCount,
      epicBushCount: clampedBushes.epicBushCount,
      legendaryBushCount: clampedBushes.legendaryBushCount,
      isTimerRunning,
      timerStartedAtMs: safeStartedAtMs,
      timerReadyAtMs: safeReadyAtMs,
      fiveMinuteWarningSent: Boolean(rawTable.fiveMinuteWarningSent),
      readyAlertSent: Boolean(rawTable.readyAlertSent),
      totalHarvestCount: Math.max(0, Number.parseInt(rawTable.totalHarvestCount, 10) || 0),
      estimatedCumulativeEarnings: Math.max(0, Math.round(Number(rawTable.estimatedCumulativeEarnings) || 0)),
    });
  }

  if (sanitizedTables.length === 0) {
    return defaults;
  }

  sanitizedTables.sort((firstTable, secondTable) => firstTable.tableNumber - secondTable.tableNumber);

  const safeRecentHarvests = Array.isArray(rawParsed.recentHarvests)
    ? rawParsed.recentHarvests
        .slice(0, 12)
        .filter((entry) => entry && typeof entry === "object" && Number.isFinite(Number(entry.harvestedAtMs)))
        .map((entry) => ({
          tableNumber: Math.max(1, Math.min(MAX_TABLES_PER_ROOM, Number.parseInt(entry.tableNumber, 10) || 1)),
          harvestedAtMs: Number(entry.harvestedAtMs),
          estimatedPayout: Math.max(0, Math.round(Number(entry.estimatedPayout) || 0)),
        }))
    : [];

  return {
    formulaMode: safeFormulaMode,
    warningFiveMinutesEnabled:
      typeof rawParsed.warningFiveMinutesEnabled === "boolean" ? rawParsed.warningFiveMinutesEnabled : true,
    soundEnabled: typeof rawParsed.soundEnabled === "boolean" ? rawParsed.soundEnabled : true,
    notorietyBonusPercent: safeNotoriety,
    discordWebhookUrl: safeWebhook,
    tables: sanitizedTables,
    recentHarvests: safeRecentHarvests,
    totalHarvestCount: Math.max(0, Number.parseInt(rawParsed.totalHarvestCount, 10) || 0),
    estimatedCumulativeEarnings: Math.max(0, Math.round(Number(rawParsed.estimatedCumulativeEarnings) || 0)),
  };
}

if (typeof document !== "undefined") {
  let roomState = loadRoomStateFromStorage();
  let railwayConfig = loadRailwayConfigFromStorage();
  let isConnectedToRailway = false;
  let isAuthenticatedWithRailway = false;
  let availableRailwayFarms = [];
  let availableDiscordTargets = { channels: [], roles: [], members: [], membersIntentEnabled: false };
  let currentRailwayFarmMeta = { channelId: null, ownerUserId: null, pingRoleId: null, farmMode: null };
  let isSyncRequestInFlight = false;
  let openSyncTableNumber = null;
  let openCustomTableNumber = null;
  let statusBannerTimeoutId = null;
  let sharedAudioContext = null;
  let dragDepthCounter = 0;

  let loadedScreenshotImage = null;
  let cropBoxNormalized = null;
  let isDraggingCropBox = false;
  let cropDragStartPoint = null;
  let detectedBarOverlays = [];
  let lastDetectedGrowthPercent = null;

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

  const syncTargetTableSelect = document.getElementById("syncTargetTableSelect");
  const pasteScreenshotButton = document.getElementById("pasteScreenshotButton");
  const screenshotFileInput = document.getElementById("screenshotFileInput");
  const syncDropStage = document.getElementById("syncDropStage");
  const syncPlaceholderText = document.getElementById("syncPlaceholderText");
  const syncPreviewCanvas = document.getElementById("syncPreviewCanvas");
  const syncActionRow = document.getElementById("syncActionRow");
  const readTimerButton = document.getElementById("readTimerButton");
  const resetCropButton = document.getElementById("resetCropButton");
  const clearScreenshotButton = document.getElementById("clearScreenshotButton");
  const syncProgressNote = document.getElementById("syncProgressNote");
  const syncApplyForm = document.getElementById("syncApplyForm");
  const detectedTimeInput = document.getElementById("detectedTimeInput");

  const railwayStatusPill = document.getElementById("railwayStatusPill");
  const railwayConnectForm = document.getElementById("railwayConnectForm");
  const railwayUrlInput = document.getElementById("railwayUrlInput");
  const railwayPasscodeInput = document.getElementById("railwayPasscodeInput");
  const railwayActorNameInput = document.getElementById("railwayActorNameInput");
  const railwayConnectButton = document.getElementById("railwayConnectButton");
  const railwaySyncNowButton = document.getElementById("railwaySyncNowButton");
  const railwayDisconnectButton = document.getElementById("railwayDisconnectButton");
  const railwayFeedbackNote = document.getElementById("railwayFeedbackNote");
  const railwayFarmPickerRow = document.getElementById("railwayFarmPickerRow");
  const railwayFarmSelect = document.getElementById("railwayFarmSelect");
  const toggleAssignDiscordFarmButton = document.getElementById("toggleAssignDiscordFarmButton");
  const toggleCreateDiscordFarmButton = document.getElementById("toggleCreateDiscordFarmButton");
  const railwayAssignForm = document.getElementById("railwayAssignForm");
  const assignDiscordChannelSelect = document.getElementById("assignDiscordChannelSelect");
  const assignDiscordMemberSelect = document.getElementById("assignDiscordMemberSelect");
  const assignDiscordManualUserIdRow = document.getElementById("assignDiscordManualUserIdRow");
  const assignDiscordManualUserIdInput = document.getElementById("assignDiscordManualUserIdInput");
  const assignDiscordRoleSelect = document.getElementById("assignDiscordRoleSelect");
  const saveAssignDiscordFarmButton = document.getElementById("saveAssignDiscordFarmButton");
  const cancelAssignDiscordFarmButton = document.getElementById("cancelAssignDiscordFarmButton");
  const railwayCreateFarmForm = document.getElementById("railwayCreateFarmForm");
  const newDiscordFarmNameInput = document.getElementById("newDiscordFarmNameInput");
  const newDiscordChannelSelect = document.getElementById("newDiscordChannelSelect");
  const newDiscordMemberSelect = document.getElementById("newDiscordMemberSelect");
  const newDiscordManualUserIdRow = document.getElementById("newDiscordManualUserIdRow");
  const newDiscordManualUserIdInput = document.getElementById("newDiscordManualUserIdInput");
  const newDiscordRoleSelect = document.getElementById("newDiscordRoleSelect");
  const copyWebsiteTablesCheckbox = document.getElementById("copyWebsiteTablesCheckbox");
  const createDiscordFarmSubmitButton = document.getElementById("createDiscordFarmSubmitButton");
  const cancelCreateDiscordFarmButton = document.getElementById("cancelCreateDiscordFarmButton");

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
      return sanitizeLoadedRoomState(parsed);
    } catch {
      return createDefaultRoomState();
    }
  }

  function loadRailwayConfigFromStorage() {
    try {
      const savedText = window.localStorage.getItem(RAILWAY_SYNC_STORAGE_KEY);
      if (!savedText) {
        return { apiUrl: "", passcode: "", farmId: null, actorName: "" };
      }
      const parsed = JSON.parse(savedText);
      return {
        apiUrl: typeof parsed.apiUrl === "string" ? parsed.apiUrl : "",
        passcode: typeof parsed.passcode === "string" ? parsed.passcode : "",
        farmId: Number.isInteger(parsed.farmId) ? parsed.farmId : null,
        actorName: typeof parsed.actorName === "string" ? parsed.actorName : "",
      };
    } catch {
      return { apiUrl: "", passcode: "", farmId: null, actorName: "" };
    }
  }

  function saveRailwayConfigToStorage() {
    try {
      window.localStorage.setItem(RAILWAY_SYNC_STORAGE_KEY, JSON.stringify(railwayConfig));
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  function updateRailwayConnectionUi() {
    railwayUrlInput.value = railwayConfig.apiUrl || "";
    railwayPasscodeInput.value = railwayConfig.passcode || "";
    railwayActorNameInput.value = railwayConfig.actorName || "";

    if (isConnectedToRailway && railwayConfig.farmId !== null) {
      railwayStatusPill.textContent = "Synced 24/7";
      railwayStatusPill.classList.add("is-growing");
      railwayConnectButton.textContent = "Reconnect";
      railwaySyncNowButton.hidden = false;
      railwayDisconnectButton.hidden = false;
      railwayFarmPickerRow.hidden = false;
    } else if (isAuthenticatedWithRailway) {
      railwayStatusPill.textContent = "Ready to create";
      railwayStatusPill.classList.remove("is-growing");
      railwayConnectButton.textContent = "Reconnect";
      railwaySyncNowButton.hidden = true;
      railwayDisconnectButton.hidden = false;
      railwayFarmPickerRow.hidden = true;
    } else {
      railwayStatusPill.textContent = "Local only";
      railwayStatusPill.classList.remove("is-growing");
      railwayConnectButton.textContent = "Connect";
      railwaySyncNowButton.hidden = true;
      railwayDisconnectButton.hidden = true;
      railwayFarmPickerRow.hidden = true;
      railwayCreateFarmForm.hidden = true;
      railwayAssignForm.hidden = true;
    }

    railwayFarmSelect.innerHTML = "";
    availableRailwayFarms.forEach((farmSummary) => {
      const optionEl = document.createElement("option");
      optionEl.value = String(farmSummary.farmId);
      optionEl.textContent = `${farmSummary.farmName} (${farmSummary.tableCount} tables)`;
      railwayFarmSelect.appendChild(optionEl);
    });
    if (railwayConfig.farmId !== null) {
      railwayFarmSelect.value = String(railwayConfig.farmId);
    }
  }

  function refreshMemberAndRoleSelectsForChannel(
    channelSelectElement,
    memberSelectElement,
    roleSelectElement,
    manualUserRowElement,
    manualUserInputElement,
    presetValues = null
  ) {
    const selectedOption = channelSelectElement.options[channelSelectElement.selectedIndex];
    const selectedGuildId = selectedOption ? selectedOption.dataset.guildId : null;
    const membersIntentEnabled = Boolean(availableDiscordTargets.membersIntentEnabled);

    const guildMembers = (availableDiscordTargets.members || []).filter(
      (memberItem) => !selectedGuildId || String(memberItem.guildId) === String(selectedGuildId)
    );
    const guildRoles = (availableDiscordTargets.roles || []).filter(
      (roleItem) => !selectedGuildId || String(roleItem.guildId) === String(selectedGuildId)
    );

    memberSelectElement.innerHTML = "";
    const noPersonOption = document.createElement("option");
    noPersonOption.value = "";
    noPersonOption.textContent = membersIntentEnabled
      ? "No specific person"
      : "No specific person (enable Server Members Intent for list)";
    memberSelectElement.appendChild(noPersonOption);

    guildMembers.forEach((memberItem) => {
      const optionEl = document.createElement("option");
      optionEl.value = String(memberItem.userId);
      const handleSuffix =
        memberItem.username && memberItem.username.toLowerCase() !== memberItem.displayName.toLowerCase()
          ? ` (@${memberItem.username})`
          : "";
      optionEl.textContent = `${memberItem.displayName}${handleSuffix}`;
      memberSelectElement.appendChild(optionEl);
    });

    manualUserRowElement.hidden = membersIntentEnabled && guildMembers.length > 0;

    roleSelectElement.innerHTML = "";
    const noneRoleOption = document.createElement("option");
    noneRoleOption.value = "";
    noneRoleOption.textContent = "None (person or channel alert)";
    roleSelectElement.appendChild(noneRoleOption);

    guildRoles.forEach((roleItem) => {
      const optionEl = document.createElement("option");
      optionEl.value = String(roleItem.roleId);
      optionEl.textContent = `@${roleItem.roleName}`;
      roleSelectElement.appendChild(optionEl);
    });

    if (presetValues) {
      if (presetValues.ownerUserId) {
        const hasMemberOption = Array.from(memberSelectElement.options).some(
          (opt) => opt.value === String(presetValues.ownerUserId)
        );
        if (hasMemberOption) {
          memberSelectElement.value = String(presetValues.ownerUserId);
          manualUserInputElement.value = "";
        } else {
          memberSelectElement.value = "";
          manualUserInputElement.value = String(presetValues.ownerUserId);
        }
      } else {
        memberSelectElement.value = "";
        manualUserInputElement.value = "";
      }

      if (presetValues.pingRoleId && !presetValues.ownerUserId) {
        roleSelectElement.value = String(presetValues.pingRoleId);
      } else {
        roleSelectElement.value = "";
      }
    }
  }

  function populateDiscordTargetFormSelects(
    channelSelectElement,
    memberSelectElement,
    roleSelectElement,
    manualUserRowElement,
    manualUserInputElement,
    presetValues = null
  ) {
    const channels = availableDiscordTargets.channels || [];
    channelSelectElement.innerHTML = "";
    if (channels.length === 0) {
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "No writable Discord channels found";
      channelSelectElement.appendChild(emptyOpt);
    } else {
      channels.forEach((channelItem) => {
        const optionEl = document.createElement("option");
        optionEl.value = String(channelItem.channelId);
        optionEl.dataset.guildId = String(channelItem.guildId);
        optionEl.textContent = `#${channelItem.channelName} (${channelItem.guildName})`;
        channelSelectElement.appendChild(optionEl);
      });
    }

    if (presetValues && presetValues.channelId) {
      const hasChannel = Array.from(channelSelectElement.options).some(
        (opt) => opt.value === String(presetValues.channelId)
      );
      if (hasChannel) {
        channelSelectElement.value = String(presetValues.channelId);
      }
    }

    refreshMemberAndRoleSelectsForChannel(
      channelSelectElement,
      memberSelectElement,
      roleSelectElement,
      manualUserRowElement,
      manualUserInputElement,
      presetValues
    );
  }

  async function loadDiscordTargetsForForms() {
    try {
      const responsePayload = await callRailwayApi("/api/discord-targets", "GET");
      availableDiscordTargets = {
        channels: Array.isArray(responsePayload.channels) ? responsePayload.channels : [],
        roles: Array.isArray(responsePayload.roles) ? responsePayload.roles : [],
        members: Array.isArray(responsePayload.members) ? responsePayload.members : [],
        membersIntentEnabled: Boolean(responsePayload.membersIntentEnabled),
      };
    } catch {
      availableDiscordTargets = { channels: [], roles: [], members: [], membersIntentEnabled: false };
    }
    populateDiscordTargetFormSelects(
      newDiscordChannelSelect,
      newDiscordMemberSelect,
      newDiscordRoleSelect,
      newDiscordManualUserIdRow,
      newDiscordManualUserIdInput
    );
    populateDiscordTargetFormSelects(
      assignDiscordChannelSelect,
      assignDiscordMemberSelect,
      assignDiscordRoleSelect,
      assignDiscordManualUserIdRow,
      assignDiscordManualUserIdInput,
      currentRailwayFarmMeta
    );
  }

  function applyRailwayFarmPayload(payload) {
    const serverOffsetMs =
      typeof payload.serverTimeMs === "number" && Math.abs(Date.now() - payload.serverTimeMs) > 3000
        ? Date.now() - payload.serverTimeMs
        : 0;

    const syncedTables = Array.isArray(payload.tables)
      ? payload.tables.map((table) => ({
          ...createEmptyTableRecord(table.tableNumber),
          ...table,
          fanCount: clampBoosterCount(table.fanCount),
          waterPumpCount: clampBoosterCount(table.waterPumpCount),
          uvLampCount: clampBoosterCount(table.uvLampCount),
          timerStartedAtMs: table.timerStartedAtMs !== null ? table.timerStartedAtMs + serverOffsetMs : null,
          timerReadyAtMs: table.timerReadyAtMs !== null ? table.timerReadyAtMs + serverOffsetMs : null,
        }))
      : [createEmptyTableRecord(1)];

    currentRailwayFarmMeta = {
      channelId: payload.channelId ? String(payload.channelId) : null,
      ownerUserId: payload.ownerUserId ? String(payload.ownerUserId) : null,
      pingRoleId: payload.pingRoleId ? String(payload.pingRoleId) : null,
      farmMode: payload.farmMode || null,
    };

    roomState = {
      ...roomState,
      formulaMode: payload.formulaMode === "speed_multiplier" ? "speed_multiplier" : "time_reduction",
      warningFiveMinutesEnabled: Boolean(payload.warningFiveMinutesEnabled),
      notorietyBonusPercent: Number(payload.notorietyBonusPercent) || 0,
      totalHarvestCount: Number(payload.totalHarvestCount) || 0,
      estimatedCumulativeEarnings: Number(payload.estimatedCumulativeEarnings) || 0,
      tables: syncedTables,
      recentHarvests: Array.isArray(payload.recentHarvests) ? payload.recentHarvests : [],
    };

    if (!isUserTypingInInlineTableForm()) {
      renderEntirePage();
    } else {
      updateSettingsControls();
      updateSyncTargetDropdown();
      renderHarvestLog();
    }
    updateDetectedTimeForSelectedTable();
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
      const errorDetail = parsedJson && parsedJson.error ? parsedJson.error : `HTTP ${response.status}`;
      throw new Error(errorDetail);
    }
    return parsedJson;
  }

  function showRailwayFeedback(messageText, tone = "success") {
    railwayFeedbackNote.textContent = messageText;
    railwayFeedbackNote.className = "railway-feedback-note";
    if (tone === "warning") {
      railwayFeedbackNote.classList.add("is-warning");
    } else if (tone === "error") {
      railwayFeedbackNote.classList.add("is-error");
    }
    railwayFeedbackNote.hidden = false;
  }

  async function connectToRailwayBot(silentOnStartup = false) {
    const normalized = normalizeRailwayApiUrl(railwayConfig.apiUrl);
    if (normalized.error) {
      if (!silentOnStartup) {
        showRailwayFeedback(normalized.error, "error");
        showStatusBanner(normalized.error, "error");
      }
      return false;
    }
    if (!railwayConfig.passcode.trim()) {
      const missingPasscodeMsg = "Enter the WEB_SYNC_PASSCODE you configured in Railway Variables.";
      if (!silentOnStartup) {
        showRailwayFeedback(missingPasscodeMsg, "error");
        showStatusBanner(missingPasscodeMsg, "error");
      }
      return false;
    }

    railwayConfig.apiUrl = normalized.url;
    railwayConnectButton.disabled = true;
    if (!silentOnStartup) {
      showRailwayFeedback("Connecting to Railway...", "warning");
    }
    try {
      const listResponse = await callRailwayApi("/api/farms", "GET");
      availableRailwayFarms = Array.isArray(listResponse.farms) ? listResponse.farms : [];
      isAuthenticatedWithRailway = true;
      await loadDiscordTargetsForForms();

      if (availableRailwayFarms.length === 0) {
        isConnectedToRailway = false;
        saveRailwayConfigToStorage();
        updateRailwayConnectionUi();
        railwayCreateFarmForm.hidden = false;
        const emptyFarmsMsg = "Connected to Railway! Create your first Discord farm below to link it 24/7.";
        if (!silentOnStartup) {
          showRailwayFeedback(emptyFarmsMsg, "success");
          showStatusBanner(emptyFarmsMsg);
        }
        return false;
      }

      const matchingFarm = availableRailwayFarms.find((farm) => farm.farmId === railwayConfig.farmId);
      railwayConfig.farmId = matchingFarm ? matchingFarm.farmId : availableRailwayFarms[0].farmId;
      const farmPayload = await callRailwayApi(`/api/farms/${railwayConfig.farmId}`, "GET");

      isConnectedToRailway = true;
      railwayCreateFarmForm.hidden = true;
      saveRailwayConfigToStorage();
      updateRailwayConnectionUi();
      applyRailwayFarmPayload(farmPayload);
      const connectedMsg = `Synced live with "${farmPayload.farmName}" — Discord alerts run 24/7.`;
      showRailwayFeedback(connectedMsg, "success");
      if (!silentOnStartup) {
        showStatusBanner(connectedMsg);
      }
      return true;
    } catch (connectError) {
      isConnectedToRailway = false;
      isAuthenticatedWithRailway = false;
      updateRailwayConnectionUi();
      const failureMsg = `Connection failed: ${connectError.message}`;
      if (!silentOnStartup) {
        showRailwayFeedback(failureMsg, "error");
        showStatusBanner(failureMsg, "error");
      }
      return false;
    } finally {
      railwayConnectButton.disabled = false;
    }
  }

  async function pollRailwayFarmState() {
    if (!isConnectedToRailway || railwayConfig.farmId === null || isSyncRequestInFlight) {
      return;
    }
    if (document.visibilityState !== "visible") {
      return;
    }
    isSyncRequestInFlight = true;
    try {
      const farmPayload = await callRailwayApi(`/api/farms/${railwayConfig.farmId}`, "GET");
      applyRailwayFarmPayload(farmPayload);
    } catch {
      // Keep local view active during transient network blips
    } finally {
      isSyncRequestInFlight = false;
    }
  }

  async function executeRailwayFarmAction(actionPayload, successMessage = null) {
    if (!isConnectedToRailway || railwayConfig.farmId === null) {
      return false;
    }
    isSyncRequestInFlight = true;
    try {
      const updatedPayload = await callRailwayApi(
        `/api/farms/${railwayConfig.farmId}/action`,
        "POST",
        actionPayload
      );
      applyRailwayFarmPayload(updatedPayload);
      if (successMessage) {
        showStatusBanner(successMessage);
      }
      return true;
    } catch (actionError) {
      showStatusBanner(`Railway sync error: ${actionError.message}`, "error");
      return true;
    } finally {
      isSyncRequestInFlight = false;
    }
  }

  function saveRoomStateToStorage() {
    if (isConnectedToRailway) {
      return;
    }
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
    if (isConnectedToRailway) {
      return;
    }
    const webhookUrl = String(roomState.discordWebhookUrl || "").trim();
    if (!webhookUrl) {
      return;
    }
    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      showStatusBanner("Discord webhook URL must start with https://discord.com/api/webhooks/...", "error");
      return;
    }
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: messageContent }),
      });
      if (!response.ok) {
        showStatusBanner(
          `Discord webhook returned HTTP ${response.status}. Verify that the webhook is still active.`,
          "error"
        );
      }
    } catch {
      showStatusBanner("Could not reach Discord webhook URL. Check the link and your internet connection.", "error");
    }
  }

  function findTableByNumber(tableNumber) {
    return roomState.tables.find((table) => table.tableNumber === tableNumber) || null;
  }

  function findNextAvailableTableNumber() {
    const usedNumbers = new Set(roomState.tables.map((table) => table.tableNumber));
    let candidate = 1;
    while (usedNumbers.has(candidate) && candidate <= MAX_TABLES_PER_ROOM) {
      candidate += 1;
    }
    return candidate <= MAX_TABLES_PER_ROOM ? candidate : null;
  }

  function addNewGrowTable() {
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "add_table" }, "Added a new table on Railway & Discord.");
      return;
    }
    const nextNumber = findNextAvailableTableNumber();
    if (nextNumber === null) {
      return;
    }
    roomState.tables.push(createEmptyTableRecord(nextNumber));
    roomState.tables.sort((firstTable, secondTable) => firstTable.tableNumber - secondTable.tableNumber);
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Added Table ${nextNumber}.`);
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

  function buildTableCycleMetaHtml(tableRecord, isRunning, isReady, cycleSeconds) {
    let primaryLine = "Standby";
    if (isReady) {
      primaryLine = "Ready now";
    } else if (isRunning && tableRecord.timerReadyAtMs) {
      const readyTimeText = new Date(tableRecord.timerReadyAtMs).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      primaryLine = `Ready ${readyTimeText}`;
    }

    const totalBoosterPercent = calculateTotalBoosterPercent(
      tableRecord.fanCount,
      tableRecord.waterPumpCount,
      tableRecord.uvLampCount
    );
    let secondaryLine;
    if (tableRecord.customDurationMinutes !== null && tableRecord.customDurationMinutes > 0) {
      secondaryLine = `Custom ${formatDurationShort(cycleSeconds)}`;
    } else if (totalBoosterPercent > 0) {
      const boostSuffix =
        roomState.formulaMode === "speed_multiplier"
          ? `+${totalBoosterPercent}% spd`
          : `-${totalBoosterPercent}%`;
      secondaryLine = `Cycle ${formatDurationShort(cycleSeconds)} (${boostSuffix})`;
    } else {
      secondaryLine = `Cycle ${formatDurationShort(cycleSeconds)}`;
    }

    return `<span class="table-cycle-meta-primary">${primaryLine}</span><span>${secondaryLine}</span>`;
  }

  function buildBushCapacityPipsHtml(tableRecord) {
    const pipClasses = [];
    for (let index = 0; index < tableRecord.uncommonBushCount; index += 1) {
      pipClasses.push("is-green");
    }
    for (let index = 0; index < tableRecord.epicBushCount; index += 1) {
      pipClasses.push("is-purple");
    }
    for (let index = 0; index < tableRecord.legendaryBushCount; index += 1) {
      pipClasses.push("is-gold");
    }
    while (pipClasses.length < MAX_BUSHES_PER_TABLE) {
      pipClasses.push("");
    }
    return pipClasses
      .slice(0, MAX_BUSHES_PER_TABLE)
      .map((pipClass) => `<span class="bush-pip ${pipClass}"></span>`)
      .join("");
  }

  function startTableTimer(tableRecord, overrideRemainingSeconds = null, sharedTimestampMs = Date.now()) {
    const nowMs = sharedTimestampMs;
    const { cycleSeconds } = getTableCycleAndProfit(tableRecord);
    const durationSeconds = overrideRemainingSeconds !== null ? overrideRemainingSeconds : cycleSeconds;

    tableRecord.isTimerRunning = true;
    tableRecord.timerStartedAtMs = nowMs;
    tableRecord.timerReadyAtMs = nowMs + durationSeconds * 1000;
    tableRecord.fiveMinuteWarningSent = durationSeconds <= FIVE_MINUTE_WARNING_SECONDS;
    tableRecord.readyAlertSent = false;
  }

  function harvestTableAndRestart(tableRecord, sharedTimestampMs = Date.now()) {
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

    startTableTimer(tableRecord, cycleSeconds, nowMs);
  }

  function stopTableTimer(tableRecord) {
    tableRecord.isTimerRunning = false;
    tableRecord.timerStartedAtMs = null;
    tableRecord.timerReadyAtMs = null;
    tableRecord.fiveMinuteWarningSent = false;
    tableRecord.readyAlertSent = false;
  }

  function isUserTypingInInlineTableForm() {
    const activeElement = document.activeElement;
    if (!activeElement || !tablesRackElement.contains(activeElement)) {
      return false;
    }
    return activeElement.matches('[data-role="sync-input"], [data-role="custom-input"]');
  }

  function updateSettingsControls() {
    formulaToggleButton.textContent =
      roomState.formulaMode === "speed_multiplier" ? "Formula: Speed multiplier" : "Formula: Time reduction";
    warningToggleButton.textContent = `5-min warning: ${roomState.warningFiveMinutesEnabled ? "On" : "Off"}`;
    warningToggleButton.setAttribute("aria-pressed", String(roomState.warningFiveMinutesEnabled));
    warningToggleButton.classList.toggle("is-active", roomState.warningFiveMinutesEnabled);

    soundToggleButton.textContent = `Sound chime: ${roomState.soundEnabled ? "On" : "Off"}`;
    soundToggleButton.setAttribute("aria-pressed", String(roomState.soundEnabled));
    soundToggleButton.classList.toggle("is-active", roomState.soundEnabled);

    notorietyBonusInput.value = String(roomState.notorietyBonusPercent);
    discordWebhookInput.value = roomState.discordWebhookUrl || "";
    addTableButton.disabled = roomState.tables.length >= MAX_TABLES_PER_ROOM;

    if (typeof Notification === "undefined") {
      enableBrowserAlertsButton.textContent = "Unsupported in browser";
      enableBrowserAlertsButton.disabled = true;
    } else if (Notification.permission === "granted") {
      enableBrowserAlertsButton.textContent = "Browser alerts on";
      enableBrowserAlertsButton.disabled = true;
    } else if (Notification.permission === "denied") {
      enableBrowserAlertsButton.textContent = "Blocked in browser";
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
      emptyItem.textContent = "No harvests logged yet. Click Harvest on any bench when ready.";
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
    tablesHeadingElement.textContent = `Grow benches (${roomState.tables.length} of ${MAX_TABLES_PER_ROOM})`;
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
      const countdownStateClass = isReady ? "is-ready" : isRunning ? "is-growing" : "";
      const cycleMetaHtml = buildTableCycleMetaHtml(tableRecord, isRunning, isReady, cycleSeconds);

      const totalBushesOnTable = profit.totalBushCount;
      const canAddMoreBushes = totalBushesOnTable < MAX_BUSHES_PER_TABLE;
      const showSyncRow = openSyncTableNumber === tableRecord.tableNumber;
      const showCustomRow = openCustomTableNumber === tableRecord.tableNumber;
      const harvestCountLabel = tableRecord.totalHarvestCount === 1 ? "1 harvest" : `${tableRecord.totalHarvestCount} harvests`;

      let primaryControlsHtml;
      if (isReady) {
        primaryControlsHtml = `
          <button type="button" class="button-primary button-compact is-ready-action" data-action="harvest-table" data-table="${tableRecord.tableNumber}">
            Harvest now
          </button>
          <button type="button" class="button-secondary button-compact" data-action="stop-table" data-table="${tableRecord.tableNumber}">
            Stop
          </button>
        `;
      } else if (isRunning) {
        primaryControlsHtml = `
          <button type="button" class="button-secondary button-compact" data-action="stop-table" data-table="${tableRecord.tableNumber}">
            Stop
          </button>
          <button type="button" class="button-secondary button-compact" data-action="harvest-table" data-table="${tableRecord.tableNumber}">
            Harvest
          </button>
        `;
      } else {
        primaryControlsHtml = `
          <button type="button" class="button-primary button-compact" data-action="start-table" data-table="${tableRecord.tableNumber}">
            Start
          </button>
          <button type="button" class="button-secondary button-compact" data-action="harvest-table" data-table="${tableRecord.tableNumber}">
            Harvest
          </button>
        `;
      }

      cardElement.innerHTML = `
        <div class="table-top-row">
          <div class="table-title-group">
            <span class="table-code">T${tableRecord.tableNumber}</span>
            <h3 class="table-title">Table ${tableRecord.tableNumber}</h3>
            <span class="table-status-pill ${statusClass}" data-role="status-pill">${statusLabel}</span>
          </div>
          ${
            roomState.tables.length > 1
              ? `<button type="button" class="button-ghost button-compact" data-action="remove-table" data-table="${tableRecord.tableNumber}" aria-label="Remove Table ${tableRecord.tableNumber}">Remove</button>`
              : ""
          }
        </div>

        <div class="table-clock-panel">
          <div class="table-clock-header">
            <span class="table-countdown tabular-number ${countdownStateClass}" data-role="countdown">${countdownDisplay}</span>
            <span class="table-cycle-meta" data-role="cycle-meta">${cycleMetaHtml}</span>
          </div>
          <div class="progress-track" data-role="progress-track" role="progressbar" aria-label="Table ${tableRecord.tableNumber} grow progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="progress-fill ${isReady ? "is-ready" : ""}" data-role="progress-fill"></div>
          </div>
        </div>

        <div class="table-controls-row">
          ${primaryControlsHtml}
          <button type="button" class="button-ghost button-compact" data-action="toggle-sync-row" data-table="${tableRecord.tableNumber}" aria-expanded="${showSyncRow}">
            Sync
          </button>
          <button type="button" class="button-ghost button-compact" data-action="toggle-custom-row" data-table="${tableRecord.tableNumber}" aria-expanded="${showCustomRow}">
            Custom
          </button>
        </div>

        ${
          showSyncRow
            ? `<form class="inline-sync-bar" data-form-action="apply-sync" data-table="${tableRecord.tableNumber}">
                <input type="text" data-role="sync-input" placeholder="Remaining (e.g. 14:30 or 18)" aria-label="Remaining time for Table ${tableRecord.tableNumber}" />
                <button type="submit" class="button-primary button-compact" data-action="apply-sync" data-table="${tableRecord.tableNumber}">Set</button>
              </form>`
            : ""
        }

        ${
          showCustomRow
            ? `<form class="inline-sync-bar" data-form-action="apply-custom" data-table="${tableRecord.tableNumber}">
                <input type="text" data-role="custom-input" value="${tableRecord.customDurationMinutes || ""}" placeholder="Custom minutes (blank clears)" aria-label="Custom cycle minutes for Table ${tableRecord.tableNumber}" />
                <button type="submit" class="button-primary button-compact" data-action="apply-custom" data-table="${tableRecord.tableNumber}">Save</button>
              </form>`
            : ""
        }

        <div>
          <p class="sub-label">Boosters (1 max each)</p>
          <div class="boosters-row">
            <button type="button" class="booster-toggle-button is-fan ${tableRecord.fanCount > 0 ? "is-active" : ""}" data-action="cycle-fan" data-table="${tableRecord.tableNumber}" aria-pressed="${tableRecord.fanCount > 0}">
              <span class="booster-toggle-header">
                <span class="booster-indicator" aria-hidden="true"></span>
                <span class="booster-name">Fan</span>
              </span>
              <span class="booster-state tabular-number">${tableRecord.fanCount > 0 ? "+12% on" : "Off"}</span>
            </button>
            <button type="button" class="booster-toggle-button is-pump ${tableRecord.waterPumpCount > 0 ? "is-active" : ""}" data-action="cycle-pump" data-table="${tableRecord.tableNumber}" aria-pressed="${tableRecord.waterPumpCount > 0}">
              <span class="booster-toggle-header">
                <span class="booster-indicator" aria-hidden="true"></span>
                <span class="booster-name">Water pump</span>
              </span>
              <span class="booster-state tabular-number">${tableRecord.waterPumpCount > 0 ? "+14% on" : "Off"}</span>
            </button>
            <button type="button" class="booster-toggle-button is-uv ${tableRecord.uvLampCount > 0 ? "is-active" : ""}" data-action="cycle-uv" data-table="${tableRecord.tableNumber}" aria-pressed="${tableRecord.uvLampCount > 0}">
              <span class="booster-toggle-header">
                <span class="booster-indicator" aria-hidden="true"></span>
                <span class="booster-name">UV lamp</span>
              </span>
              <span class="booster-state tabular-number">${tableRecord.uvLampCount > 0 ? "+24% on" : "Off"}</span>
            </button>
          </div>
        </div>

        <div>
          <div class="bushes-header-row">
            <p class="sub-label">Bushes (${totalBushesOnTable} of ${MAX_BUSHES_PER_TABLE})</p>
            <div class="bush-capacity-pips" aria-hidden="true">
              ${buildBushCapacityPipsHtml(tableRecord)}
            </div>
          </div>
          <div class="bushes-row">
            <div class="bush-stepper is-green">
              <span class="bush-label">Green ($4k)</span>
              <div class="stepper-controls">
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="uncommonBushCount" data-delta="-1" data-table="${tableRecord.tableNumber}" aria-label="Remove one Green bush from Table ${tableRecord.tableNumber}" ${tableRecord.uncommonBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="stepper-value tabular-number">${tableRecord.uncommonBushCount}</span>
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="uncommonBushCount" data-delta="1" data-table="${tableRecord.tableNumber}" aria-label="Add one Green bush to Table ${tableRecord.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>
            <div class="bush-stepper is-purple">
              <span class="bush-label">Purple ($6k)</span>
              <div class="stepper-controls">
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="epicBushCount" data-delta="-1" data-table="${tableRecord.tableNumber}" aria-label="Remove one Purple bush from Table ${tableRecord.tableNumber}" ${tableRecord.epicBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="stepper-value tabular-number">${tableRecord.epicBushCount}</span>
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="epicBushCount" data-delta="1" data-table="${tableRecord.tableNumber}" aria-label="Add one Purple bush to Table ${tableRecord.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>
            <div class="bush-stepper is-gold">
              <span class="bush-label">Gold ($8k)</span>
              <div class="stepper-controls">
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="legendaryBushCount" data-delta="-1" data-table="${tableRecord.tableNumber}" aria-label="Remove one Gold bush from Table ${tableRecord.tableNumber}" ${tableRecord.legendaryBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="stepper-value tabular-number">${tableRecord.legendaryBushCount}</span>
                <button type="button" class="stepper-button" data-action="bush-delta" data-rarity="legendaryBushCount" data-delta="1" data-table="${tableRecord.tableNumber}" aria-label="Add one Gold bush to Table ${tableRecord.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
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
          <span>${harvestCountLabel}</span>
        </div>
      `;

      tablesRackElement.appendChild(cardElement);
    });

    const nextTableNumber = findNextAvailableTableNumber();
    if (nextTableNumber !== null) {
      const addSlotButton = document.createElement("button");
      addSlotButton.type = "button";
      addSlotButton.className = "add-table-slot";
      addSlotButton.dataset.action = "add-table-inline";
      addSlotButton.innerHTML = `
        <span class="add-table-slot-title">+ Add Table ${nextTableNumber}</span>
        <span class="add-table-slot-hint">Track up to ${MAX_TABLES_PER_ROOM} benches with independent timers and boosters</span>
      `;
      tablesRackElement.appendChild(addSlotButton);
    }

    updateLiveCountdownsAndMetrics();
  }

  function updateLiveCountdownsAndMetrics() {
    const nowMs = Date.now();
    let soonestReadySeconds = null;
    let soonestTableNumber = null;
    let readyCount = 0;
    let combinedHourlyDollars = 0;
    let stateChangedByAlert = false;
    const runningTables = [];

    roomState.tables.forEach((tableRecord) => {
      const { cycleSeconds, profit } = getTableCycleAndProfit(tableRecord);
      combinedHourlyDollars += profit.averageHourlyDollars;

      const cardElement = tablesRackElement.querySelector(
        `[data-table-number="${tableRecord.tableNumber}"]`
      );
      const isRunning = Boolean(tableRecord.isTimerRunning && tableRecord.timerReadyAtMs);
      const remainingSeconds = isRunning ? (tableRecord.timerReadyAtMs - nowMs) / 1000 : cycleSeconds;
      const isReady = isRunning && remainingSeconds <= 0;

      if (isRunning) {
        runningTables.push(tableRecord);
      }

      if (isReady) {
        readyCount += 1;
      } else if (isRunning) {
        if (soonestReadySeconds === null || remainingSeconds < soonestReadySeconds) {
          soonestReadySeconds = remainingSeconds;
          soonestTableNumber = tableRecord.tableNumber;
        }
      }

      if (!cardElement) {
        return;
      }

      const countdownElement = cardElement.querySelector('[data-role="countdown"]');
      const cycleMetaElement = cardElement.querySelector('[data-role="cycle-meta"]');
      const progressTrackElement = cardElement.querySelector('[data-role="progress-track"]');
      const progressFillElement = cardElement.querySelector('[data-role="progress-fill"]');
      const statusPillElement = cardElement.querySelector('[data-role="status-pill"]');
      const harvestButtonElement = cardElement.querySelector('[data-action="harvest-table"]');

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
        countdownElement.classList.toggle("is-growing", isRunning && !isReady);
      }
      if (cycleMetaElement) {
        cycleMetaElement.innerHTML = buildTableCycleMetaHtml(tableRecord, isRunning, isReady, cycleSeconds);
      }
      if (progressTrackElement) {
        progressTrackElement.setAttribute("aria-valuenow", String(Math.round(progressPercent)));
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
      if (harvestButtonElement) {
        harvestButtonElement.textContent = isReady ? "Harvest now" : "Harvest";
        harvestButtonElement.classList.toggle("button-primary", isReady);
        harvestButtonElement.classList.toggle("is-ready-action", isReady);
        harvestButtonElement.classList.toggle("button-secondary", !isReady);
      }
      cardElement.classList.toggle("is-ready", isReady);
      cardElement.classList.toggle("is-growing", isRunning && !isReady);
    });

    if (runningTables.length > 0) {
      const latestReadyAtMs = Math.max(...runningTables.map((table) => table.timerReadyAtMs));
      const secondsUntilLastReady = (latestReadyAtMs - nowMs) / 1000;
      const runningTableCount = runningTables.length;
      const roomScopeLabel =
        runningTableCount === 1
          ? `Table ${runningTables[0].tableNumber}`
          : `All ${runningTableCount} tables`;

      const hasUnnotifiedReady = runningTables.some((table) => !table.readyAlertSent);
      const hasUnnotifiedWarning = runningTables.some(
        (table) => !table.fiveMinuteWarningSent && !table.readyAlertSent
      );

      if (hasUnnotifiedReady && secondsUntilLastReady <= 0) {
        runningTables.forEach((table) => {
          table.readyAlertSent = true;
          table.fiveMinuteWarningSent = true;
        });
        stateChangedByAlert = true;
        playAlertChime(true);
        sendBrowserNotification(
          `ROB RUN — ${roomScopeLabel} ready`,
          `${roomScopeLabel} finished growing. Click Harvest all to sync every table for the next cycle.`
        );
        sendOptionalDiscordWebhook(
          `🌿 **ROB RUN Grow Room** — ${roomScopeLabel} ${runningTableCount === 1 ? "is" : "are"} **READY TO HARVEST!**`
        );
        showStatusBanner(`${roomScopeLabel} ready to harvest! Click Harvest all to keep tables synced.`, "warning");
      } else if (
        roomState.warningFiveMinutesEnabled &&
        hasUnnotifiedWarning &&
        secondsUntilLastReady > 0 &&
        secondsUntilLastReady <= FIVE_MINUTE_WARNING_SECONDS
      ) {
        runningTables.forEach((table) => {
          table.fiveMinuteWarningSent = true;
        });
        stateChangedByAlert = true;
        playAlertChime(false);
        sendBrowserNotification(
          `ROB RUN — ${roomScopeLabel} ready in 5 minutes`,
          "Finish your heist and head back to base."
        );
        sendOptionalDiscordWebhook(
          `⏳ **ROB RUN Grow Room** — ${roomScopeLabel} ready in under 5 minutes!`
        );
        showStatusBanner(`Heads-up: ${roomScopeLabel} finish in under 5 minutes.`, "warning");
      }
    }

    if (readyCount > 0) {
      nextHarvestReadoutElement.textContent = `${readyCount} bench${readyCount > 1 ? "es" : ""} ready now`;
      nextHarvestReadoutElement.classList.add("is-ready");
      nextHarvestReadoutElement.classList.remove("is-growing");
      harvestReadyButton.textContent = `Harvest all (${readyCount} ready)`;
      harvestReadyButton.classList.add("is-ready-action");
      document.title = `READY (${readyCount}) — ROB RUN`;
    } else if (soonestReadySeconds !== null) {
      const soonestClock = formatClockCountdown(soonestReadySeconds);
      nextHarvestReadoutElement.textContent = `T${soonestTableNumber} in ${soonestClock}`;
      nextHarvestReadoutElement.classList.remove("is-ready");
      nextHarvestReadoutElement.classList.add("is-growing");
      harvestReadyButton.textContent = "Harvest all";
      harvestReadyButton.classList.remove("is-ready-action");
      document.title = `${soonestClock} T${soonestTableNumber} — ROB RUN`;
    } else {
      nextHarvestReadoutElement.textContent = "No active timers";
      nextHarvestReadoutElement.classList.remove("is-ready");
      nextHarvestReadoutElement.classList.remove("is-growing");
      harvestReadyButton.textContent = "Harvest all";
      harvestReadyButton.classList.remove("is-ready-action");
      document.title = "ROB RUN Grow Room Timer";
    }

    combinedHourlyReadoutElement.textContent = `${formatDollars(combinedHourlyDollars)}/hr`;
    seasonEarningsReadoutElement.textContent = formatDollars(roomState.estimatedCumulativeEarnings);

    if (stateChangedByAlert) {
      saveRoomStateToStorage();
      if (!isUserTypingInInlineTableForm()) {
        renderTablesRack();
      }
    }
  }

  function updateSyncTargetDropdown() {
    const previousSelection = Number.parseInt(syncTargetTableSelect.value, 10);
    syncTargetTableSelect.innerHTML = "";
    roomState.tables.forEach((tableRecord) => {
      const optionElement = document.createElement("option");
      optionElement.value = String(tableRecord.tableNumber);
      optionElement.textContent = `Table ${tableRecord.tableNumber}`;
      syncTargetTableSelect.appendChild(optionElement);
    });
    if (roomState.tables.some((table) => table.tableNumber === previousSelection)) {
      syncTargetTableSelect.value = String(previousSelection);
    }
  }

  function renderEntirePage() {
    updateSettingsControls();
    updateSyncTargetDropdown();
    renderTablesRack();
    renderHarvestLog();
  }

  function applyInlineSyncForm(tableNumber, cardElement) {
    const tableRecord = findTableByNumber(tableNumber);
    if (!tableRecord) {
      return;
    }
    const syncInput = cardElement ? cardElement.querySelector('[data-role="sync-input"]') : null;
    const parsedSeconds = parseMinutesOrClockInput(syncInput ? syncInput.value : "");
    if (!parsedSeconds) {
      showStatusBanner("Enter a positive remaining time like 14:30 or 18.", "error");
      if (syncInput) {
        syncInput.focus();
      }
      return;
    }
    if (isConnectedToRailway) {
      openSyncTableNumber = null;
      executeRailwayFarmAction(
        { action: "start_table", tableNumber, remainingSeconds: parsedSeconds },
        `Synced Table ${tableNumber} to ${formatClockCountdown(parsedSeconds)} remaining (Discord updated).`
      );
      return;
    }
    startTableTimer(tableRecord, parsedSeconds);
    openSyncTableNumber = null;
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Synced Table ${tableNumber} to ${formatClockCountdown(parsedSeconds)} remaining.`);
  }

  function applyInlineCustomForm(tableNumber, cardElement) {
    const tableRecord = findTableByNumber(tableNumber);
    if (!tableRecord) {
      return;
    }
    const customInput = cardElement ? cardElement.querySelector('[data-role="custom-input"]') : null;
    const rawCustom = customInput ? customInput.value.trim() : "";
    if (rawCustom === "" || rawCustom === "0") {
      openCustomTableNumber = null;
      if (isConnectedToRailway) {
        executeRailwayFarmAction(
          { action: "set_table_custom_minutes", tableNumber, customDurationMinutes: null },
          `Cleared custom timer on Table ${tableNumber}.`
        );
        return;
      }
      tableRecord.customDurationMinutes = null;
      saveRoomStateToStorage();
      renderEntirePage();
      showStatusBanner(`Cleared custom timer on Table ${tableNumber}.`);
      return;
    }
    const parsedSeconds = parseMinutesOrClockInput(rawCustom);
    if (!parsedSeconds || parsedSeconds < MINIMUM_CYCLE_SECONDS) {
      showStatusBanner("Custom duration must be at least 1 minute (e.g. 30 or 45:36).", "error");
      if (customInput) {
        customInput.focus();
      }
      return;
    }
    openCustomTableNumber = null;
    if (isConnectedToRailway) {
      executeRailwayFarmAction(
        { action: "set_table_custom_minutes", tableNumber, customDurationMinutes: parsedSeconds / 60 },
        `Set Table ${tableNumber} custom cycle to ${formatDurationShort(parsedSeconds)}.`
      );
      return;
    }
    tableRecord.customDurationMinutes = parsedSeconds / 60;
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Set Table ${tableNumber} custom cycle to ${formatDurationShort(parsedSeconds)}.`);
  }

  function focusInlineTableInput(tableNumber, inputRole) {
    const cardElement = tablesRackElement.querySelector(`[data-table-number="${tableNumber}"]`);
    const targetInput = cardElement ? cardElement.querySelector(`[data-role="${inputRole}"]`) : null;
    if (targetInput) {
      targetInput.focus();
      targetInput.select();
    }
  }

  tablesRackElement.addEventListener("submit", (submitEvent) => {
    const inlineForm = submitEvent.target.closest("form[data-form-action]");
    if (!inlineForm) {
      return;
    }
    submitEvent.preventDefault();
    const formAction = inlineForm.dataset.formAction;
    const tableNumber = Number.parseInt(inlineForm.dataset.table, 10);
    const cardElement = inlineForm.closest(".table-unit");

    if (formAction === "apply-sync") {
      applyInlineSyncForm(tableNumber, cardElement);
    } else if (formAction === "apply-custom") {
      applyInlineCustomForm(tableNumber, cardElement);
    }
  });

  tablesRackElement.addEventListener("keydown", (keyEvent) => {
    if (keyEvent.key !== "Escape") {
      return;
    }
    const inlineForm = keyEvent.target.closest("form[data-form-action]");
    if (!inlineForm) {
      return;
    }
    openSyncTableNumber = null;
    openCustomTableNumber = null;
    renderTablesRack();
  });

  tablesRackElement.addEventListener("click", (clickEvent) => {
    const actionButton = clickEvent.target.closest("[data-action]");
    if (!actionButton) {
      return;
    }

    const actionName = actionButton.dataset.action;
    if (actionName === "add-table-inline") {
      addNewGrowTable();
      return;
    }
    if (actionName === "apply-sync" || actionName === "apply-custom") {
      return;
    }

    const tableNumber = Number.parseInt(actionButton.dataset.table, 10);
    const tableRecord = findTableByNumber(tableNumber);
    if (!tableRecord) {
      return;
    }

    let focusRoleAfterRender = null;

    if (actionName === "harvest-table") {
      if (isConnectedToRailway) {
        executeRailwayFarmAction(
          { action: "harvest_table", tableNumber },
          `Logged harvest on Table ${tableNumber} and restarted timer on Railway.`
        );
        return;
      }
      harvestTableAndRestart(tableRecord);
      showStatusBanner(`Logged harvest on Table ${tableNumber} and restarted timer.`);
    } else if (actionName === "start-table") {
      if (isConnectedToRailway) {
        executeRailwayFarmAction({ action: "start_table", tableNumber }, `Started Table ${tableNumber} on Railway.`);
        return;
      }
      startTableTimer(tableRecord);
      showStatusBanner(`Started Table ${tableNumber}.`);
    } else if (actionName === "stop-table") {
      if (isConnectedToRailway) {
        executeRailwayFarmAction({ action: "stop_table", tableNumber }, `Stopped Table ${tableNumber} on Railway.`);
        return;
      }
      stopTableTimer(tableRecord);
      showStatusBanner(`Stopped Table ${tableNumber}.`);
    } else if (actionName === "toggle-sync-row") {
      openSyncTableNumber = openSyncTableNumber === tableNumber ? null : tableNumber;
      openCustomTableNumber = null;
      if (openSyncTableNumber === tableNumber) {
        focusRoleAfterRender = "sync-input";
      }
    } else if (actionName === "toggle-custom-row") {
      openCustomTableNumber = openCustomTableNumber === tableNumber ? null : tableNumber;
      openSyncTableNumber = null;
      if (openCustomTableNumber === tableNumber) {
        focusRoleAfterRender = "custom-input";
      }
    } else if (actionName === "cycle-fan") {
      const nextFan = tableRecord.fanCount > 0 ? 0 : 1;
      if (isConnectedToRailway) {
        executeRailwayFarmAction({ action: "set_table_boosters", tableNumber, fanCount: nextFan });
        return;
      }
      tableRecord.fanCount = nextFan;
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "cycle-pump") {
      const nextPump = tableRecord.waterPumpCount > 0 ? 0 : 1;
      if (isConnectedToRailway) {
        executeRailwayFarmAction({ action: "set_table_boosters", tableNumber, waterPumpCount: nextPump });
        return;
      }
      tableRecord.waterPumpCount = nextPump;
      tableRecord.customDurationMinutes = null;
    } else if (actionName === "cycle-uv") {
      const nextUv = tableRecord.uvLampCount > 0 ? 0 : 1;
      if (isConnectedToRailway) {
        executeRailwayFarmAction({ action: "set_table_boosters", tableNumber, uvLampCount: nextUv });
        return;
      }
      tableRecord.uvLampCount = nextUv;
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
      if (isConnectedToRailway) {
        executeRailwayFarmAction({
          action: "set_table_bushes",
          tableNumber,
          uncommonBushCount: rarityField === "uncommonBushCount" ? nextCount : tableRecord.uncommonBushCount,
          epicBushCount: rarityField === "epicBushCount" ? nextCount : tableRecord.epicBushCount,
          legendaryBushCount: rarityField === "legendaryBushCount" ? nextCount : tableRecord.legendaryBushCount,
        });
        return;
      }
      tableRecord[rarityField] = nextCount;
    } else if (actionName === "remove-table") {
      if (roomState.tables.length <= 1) {
        return;
      }
      if (openSyncTableNumber === tableNumber) {
        openSyncTableNumber = null;
      }
      if (openCustomTableNumber === tableNumber) {
        openCustomTableNumber = null;
      }
      if (isConnectedToRailway) {
        executeRailwayFarmAction({ action: "remove_table", tableNumber }, `Removed Table ${tableNumber} on Railway.`);
        return;
      }
      roomState.tables = roomState.tables.filter((table) => table.tableNumber !== tableNumber);
      showStatusBanner(`Removed Table ${tableNumber}.`);
    }

    saveRoomStateToStorage();
    renderEntirePage();

    if (focusRoleAfterRender) {
      focusInlineTableInput(tableNumber, focusRoleAfterRender);
    }
  });

  harvestReadyButton.addEventListener("click", () => {
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "harvest_all" }, "Harvested and synced all tables on Railway.");
      return;
    }
    const nowMs = Date.now();
    roomState.tables.forEach((table) => harvestTableAndRestart(table, nowMs));
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Harvested and synced all ${roomState.tables.length} table(s).`);
  });

  startAllButton.addEventListener("click", () => {
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "start_all" }, "Started tables on Railway — Discord alerts armed 24/7.");
      return;
    }
    const stoppedTables = roomState.tables.filter((table) => !table.isTimerRunning);
    const targetTables = stoppedTables.length > 0 ? stoppedTables : roomState.tables;
    targetTables.forEach((table) => startTableTimer(table));
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner(`Started ${targetTables.length} table(s).`);
  });

  stopAllButton.addEventListener("click", () => {
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "stop_all" }, "Stopped all table timers on Railway.");
      return;
    }
    roomState.tables.forEach((table) => stopTableTimer(table));
    saveRoomStateToStorage();
    renderEntirePage();
    showStatusBanner("Stopped all table timers.");
  });

  addTableButton.addEventListener("click", addNewGrowTable);

  formulaToggleButton.addEventListener("click", () => {
    const nextFormula =
      roomState.formulaMode === "speed_multiplier" ? "time_reduction" : "speed_multiplier";
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "set_room_settings", formulaMode: nextFormula });
      return;
    }
    roomState.formulaMode = nextFormula;
    saveRoomStateToStorage();
    renderEntirePage();
  });

  warningToggleButton.addEventListener("click", () => {
    const nextWarning = !roomState.warningFiveMinutesEnabled;
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "set_room_settings", warningFiveMinutesEnabled: nextWarning });
      return;
    }
    roomState.warningFiveMinutesEnabled = nextWarning;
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
    const cleanedBonus =
      Number.isFinite(parsedBonus) && parsedBonus >= 0 && parsedBonus <= MAX_NOTORIETY_BONUS_PERCENT
        ? Math.round(parsedBonus)
        : 0;
    if (isConnectedToRailway) {
      executeRailwayFarmAction({ action: "set_room_settings", notorietyBonusPercent: cleanedBonus });
      return;
    }
    roomState.notorietyBonusPercent = cleanedBonus;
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
    if (testAlarmButton.disabled) {
      return;
    }
    testAlarmButton.disabled = true;
    testAlarmButton.textContent = "Test alarm (5s...)";
    showStatusBanner(
      isConnectedToRailway
        ? "Test alarm armed. Sending real Discord bot ping + local chime in 5 seconds..."
        : "Test alarm armed. Firing in 5 seconds..."
    );
    window.setTimeout(() => {
      playAlertChime(true);
      sendBrowserNotification("ROB RUN Test Alarm", "Your browser alert chime and notification are working.");
      if (isConnectedToRailway) {
        executeRailwayFarmAction(
          { action: "test_alarm" },
          "Test alarm fired! Check Discord for the live bot ping."
        );
      } else {
        sendOptionalDiscordWebhook("🧪 **[TEST ALARM]** 🌿 ROB RUN web timer webhook ping succeeded!");
        showStatusBanner("Test alarm fired! Sound, browser alert, and webhook (if set) triggered.", "warning");
      }
      testAlarmButton.disabled = false;
      testAlarmButton.textContent = "Test alarm (5s)";
    }, 5000);
  });

  wipeResetButton.addEventListener("click", () => {
    const confirmed = window.confirm(
      "Reset season harvest counts, clear history, and stop all timers? Your tables, boosters, and bushes will stay saved."
    );
    if (!confirmed) {
      return;
    }
    if (isConnectedToRailway) {
      executeRailwayFarmAction(
        { action: "wipe_reset" },
        "Wipe reset complete on Railway & Discord. Tables, boosters, and bushes were preserved."
      );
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

  railwayConnectForm.addEventListener("submit", (submitEvent) => {
    submitEvent.preventDefault();
    railwayConfig.apiUrl = railwayUrlInput.value.trim();
    railwayConfig.passcode = railwayPasscodeInput.value.trim();
    railwayConfig.actorName = railwayActorNameInput.value.trim();
    connectToRailwayBot(false);
  });

  railwaySyncNowButton.addEventListener("click", async () => {
    await pollRailwayFarmState();
    showStatusBanner("Refreshed timers from Railway.");
  });

  railwayDisconnectButton.addEventListener("click", () => {
    isConnectedToRailway = false;
    isAuthenticatedWithRailway = false;
    availableRailwayFarms = [];
    availableDiscordTargets = { channels: [], roles: [], members: [], membersIntentEnabled: false };
    currentRailwayFarmMeta = { channelId: null, ownerUserId: null, pingRoleId: null, farmMode: null };
    railwayConfig.farmId = null;
    railwayConfig.passcode = "";
    saveRailwayConfigToStorage();
    roomState = loadRoomStateFromStorage();
    updateRailwayConnectionUi();
    renderEntirePage();
    showRailwayFeedback("Disconnected — using local browser timers.", "warning");
    showStatusBanner("Disconnected from Railway. Switched back to local browser timers.");
  });

  railwayFarmSelect.addEventListener("change", async () => {
    const selectedId = Number.parseInt(railwayFarmSelect.value, 10);
    if (Number.isNaN(selectedId)) {
      return;
    }
    railwayConfig.farmId = selectedId;
    saveRailwayConfigToStorage();
    await pollRailwayFarmState();
    showStatusBanner("Switched synced Discord farm.");
  });

  toggleAssignDiscordFarmButton.addEventListener("click", async () => {
    const willShow = railwayAssignForm.hidden;
    railwayAssignForm.hidden = !willShow;
    if (willShow) {
      railwayCreateFarmForm.hidden = true;
      await loadDiscordTargetsForForms();
    }
  });

  cancelAssignDiscordFarmButton.addEventListener("click", () => {
    railwayAssignForm.hidden = true;
  });

  assignDiscordChannelSelect.addEventListener("change", () => {
    refreshMemberAndRoleSelectsForChannel(
      assignDiscordChannelSelect,
      assignDiscordMemberSelect,
      assignDiscordRoleSelect,
      assignDiscordManualUserIdRow,
      assignDiscordManualUserIdInput
    );
  });

  assignDiscordMemberSelect.addEventListener("change", () => {
    if (assignDiscordMemberSelect.value) {
      assignDiscordRoleSelect.value = "";
      assignDiscordManualUserIdInput.value = "";
    }
  });

  assignDiscordManualUserIdInput.addEventListener("input", () => {
    if (assignDiscordManualUserIdInput.value.trim()) {
      assignDiscordRoleSelect.value = "";
      assignDiscordMemberSelect.value = "";
    }
  });

  assignDiscordRoleSelect.addEventListener("change", () => {
    if (assignDiscordRoleSelect.value) {
      assignDiscordMemberSelect.value = "";
      assignDiscordManualUserIdInput.value = "";
    }
  });

  railwayAssignForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    const channelId = assignDiscordChannelSelect.value;
    const assignedUserId = assignDiscordMemberSelect.value || assignDiscordManualUserIdInput.value.trim() || null;
    const pingRoleId = assignedUserId ? null : assignDiscordRoleSelect.value || null;

    if (!channelId) {
      showRailwayFeedback("Select a Discord text channel for alerts.", "error");
      return;
    }

    saveAssignDiscordFarmButton.disabled = true;
    try {
      await executeRailwayFarmAction(
        {
          action: "set_notification_target",
          channelId,
          assignedUserId,
          pingRoleId,
        },
        "Saved Discord person & channel assignment."
      );
      railwayAssignForm.hidden = true;
      showRailwayFeedback("Saved Discord person & channel assignment.", "success");
    } finally {
      saveAssignDiscordFarmButton.disabled = false;
    }
  });

  toggleCreateDiscordFarmButton.addEventListener("click", async () => {
    const willShow = railwayCreateFarmForm.hidden;
    railwayCreateFarmForm.hidden = !willShow;
    if (willShow) {
      railwayAssignForm.hidden = true;
      await loadDiscordTargetsForForms();
      newDiscordFarmNameInput.focus();
    }
  });

  cancelCreateDiscordFarmButton.addEventListener("click", () => {
    railwayCreateFarmForm.hidden = true;
  });

  newDiscordChannelSelect.addEventListener("change", () => {
    refreshMemberAndRoleSelectsForChannel(
      newDiscordChannelSelect,
      newDiscordMemberSelect,
      newDiscordRoleSelect,
      newDiscordManualUserIdRow,
      newDiscordManualUserIdInput
    );
  });

  newDiscordMemberSelect.addEventListener("change", () => {
    if (newDiscordMemberSelect.value) {
      newDiscordRoleSelect.value = "";
      newDiscordManualUserIdInput.value = "";
    }
  });

  newDiscordManualUserIdInput.addEventListener("input", () => {
    if (newDiscordManualUserIdInput.value.trim()) {
      newDiscordRoleSelect.value = "";
      newDiscordMemberSelect.value = "";
    }
  });

  newDiscordRoleSelect.addEventListener("change", () => {
    if (newDiscordRoleSelect.value) {
      newDiscordMemberSelect.value = "";
      newDiscordManualUserIdInput.value = "";
    }
  });

  railwayCreateFarmForm.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    const farmName = newDiscordFarmNameInput.value.trim();
    const channelId = newDiscordChannelSelect.value;
    const assignedUserId = newDiscordMemberSelect.value || newDiscordManualUserIdInput.value.trim() || null;
    const pingRoleId = assignedUserId ? null : newDiscordRoleSelect.value || null;

    if (!farmName) {
      showRailwayFeedback("Enter a short farm name (e.g. Alex Farm).", "error");
      return;
    }
    if (!channelId) {
      showRailwayFeedback("No writable Discord channel selected. Invite the bot to a text channel first.", "error");
      return;
    }

    createDiscordFarmSubmitButton.disabled = true;
    showRailwayFeedback("Creating farm and posting dashboard to Discord...", "warning");
    try {
      const createPayload = {
        farmName,
        channelId,
        assignedUserId,
        pingRoleId,
        formulaMode: roomState.formulaMode,
        warningFiveMinutesEnabled: roomState.warningFiveMinutesEnabled,
        notorietyBonusPercent: roomState.notorietyBonusPercent,
        tables: copyWebsiteTablesCheckbox.checked ? roomState.tables : [],
      };
      const createdFarmState = await callRailwayApi("/api/farms", "POST", createPayload);
      const listResponse = await callRailwayApi("/api/farms", "GET");
      availableRailwayFarms = Array.isArray(listResponse.farms) ? listResponse.farms : [];
      railwayConfig.farmId = createdFarmState.farmId;
      isConnectedToRailway = true;
      railwayCreateFarmForm.hidden = true;
      newDiscordFarmNameInput.value = "";
      newDiscordManualUserIdInput.value = "";
      saveRailwayConfigToStorage();
      updateRailwayConnectionUi();
      applyRailwayFarmPayload(createdFarmState);

      const createdMsg = `Created "${createdFarmState.farmName}" in Discord and linked 24/7!`;
      showRailwayFeedback(createdMsg, "success");
      showStatusBanner(createdMsg);
    } catch (createError) {
      showRailwayFeedback(`Could not create farm: ${createError.message}`, "error");
      showStatusBanner(`Could not create farm: ${createError.message}`, "error");
    } finally {
      createDiscordFarmSubmitButton.disabled = false;
    }
  });

  function drawSyncPreviewCanvas() {
    if (!loadedScreenshotImage) {
      syncPreviewCanvas.hidden = true;
      syncPlaceholderText.hidden = false;
      syncActionRow.hidden = true;
      return;
    }

    const maxPreviewWidth = 460;
    const scaleRatio = Math.min(1, maxPreviewWidth / loadedScreenshotImage.width);
    const canvasWidth = Math.max(1, Math.round(loadedScreenshotImage.width * scaleRatio));
    const canvasHeight = Math.max(1, Math.round(loadedScreenshotImage.height * scaleRatio));

    syncPreviewCanvas.width = canvasWidth;
    syncPreviewCanvas.height = canvasHeight;
    syncPreviewCanvas.hidden = false;
    syncPlaceholderText.hidden = true;
    syncActionRow.hidden = false;

    const context = syncPreviewCanvas.getContext("2d");
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    context.drawImage(loadedScreenshotImage, 0, 0, canvasWidth, canvasHeight);

    if (cropBoxNormalized) {
      const rectX = cropBoxNormalized.x * canvasWidth;
      const rectY = cropBoxNormalized.y * canvasHeight;
      const rectW = cropBoxNormalized.w * canvasWidth;
      const rectH = cropBoxNormalized.h * canvasHeight;

      context.fillStyle = "rgba(19, 31, 26, 0.55)";
      context.fillRect(0, 0, canvasWidth, canvasHeight);
      context.drawImage(
        loadedScreenshotImage,
        cropBoxNormalized.x * loadedScreenshotImage.width,
        cropBoxNormalized.y * loadedScreenshotImage.height,
        cropBoxNormalized.w * loadedScreenshotImage.width,
        cropBoxNormalized.h * loadedScreenshotImage.height,
        rectX,
        rectY,
        rectW,
        rectH
      );
      context.strokeStyle = "#f2b035";
      context.lineWidth = 2;
      context.strokeRect(rectX, rectY, rectW, rectH);
    }

    if (detectedBarOverlays.length > 0) {
      context.strokeStyle = "#4bd68e";
      context.lineWidth = 2;
      detectedBarOverlays.forEach((overlayBox) => {
        context.strokeRect(
          overlayBox.x * scaleRatio,
          overlayBox.y * scaleRatio,
          overlayBox.width * scaleRatio,
          overlayBox.height * scaleRatio
        );
      });
    }
  }

  function updateDetectedTimeForSelectedTable() {
    if (lastDetectedGrowthPercent === null) {
      return;
    }
    const targetTableNumber = Number.parseInt(syncTargetTableSelect.value, 10) || 1;
    const targetTable = findTableByNumber(targetTableNumber) || roomState.tables[0];
    const { cycleSeconds } = getTableCycleAndProfit(targetTable);
    const remainingSeconds = calculateRemainingSecondsFromGrowthPercent(lastDetectedGrowthPercent, cycleSeconds);

    if (remainingSeconds === 0) {
      detectedTimeInput.value = "00:01";
      syncProgressNote.hidden = false;
      syncProgressNote.textContent = `Measured ${lastDetectedGrowthPercent}% grown (ready now on Table ${targetTable.tableNumber}).`;
    } else if (remainingSeconds !== null) {
      detectedTimeInput.value = formatClockCountdown(remainingSeconds);
      syncProgressNote.hidden = false;
      syncProgressNote.textContent = `Measured ${lastDetectedGrowthPercent}% grown on ${detectedBarOverlays.length} bar(s) — ${formatClockCountdown(remainingSeconds)} left on Table ${targetTable.tableNumber} (${formatDurationShort(cycleSeconds)} cycle).`;
    }
  }

  function scanLoadedScreenshotForProgressBars() {
    if (!loadedScreenshotImage) {
      return;
    }

    const sourceX = cropBoxNormalized ? Math.round(cropBoxNormalized.x * loadedScreenshotImage.width) : 0;
    const sourceY = cropBoxNormalized ? Math.round(cropBoxNormalized.y * loadedScreenshotImage.height) : 0;
    const sourceW = cropBoxNormalized
      ? Math.max(20, Math.round(cropBoxNormalized.w * loadedScreenshotImage.width))
      : loadedScreenshotImage.width;
    const sourceH = cropBoxNormalized
      ? Math.max(8, Math.round(cropBoxNormalized.h * loadedScreenshotImage.height))
      : loadedScreenshotImage.height;

    const analysisCanvas = document.createElement("canvas");
    analysisCanvas.width = sourceW;
    analysisCanvas.height = sourceH;
    const analysisContext = analysisCanvas.getContext("2d");
    analysisContext.drawImage(
      loadedScreenshotImage,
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

    detectedBarOverlays = detection.bars.map((bar) => ({
      x: sourceX + bar.x,
      y: sourceY + bar.y,
      width: bar.width,
      height: bar.height,
    }));
    lastDetectedGrowthPercent = detection.medianGrowthPercent;
    drawSyncPreviewCanvas();
    syncApplyForm.hidden = false;

    if (detection.medianGrowthPercent !== null) {
      updateDetectedTimeForSelectedTable();
      showStatusBanner(
        `Detected ${detection.bars.length} grow bar(s) at ${detection.medianGrowthPercent}% grown. Click Sync table to apply.`
      );
    } else {
      detectedTimeInput.value = "";
      syncProgressNote.hidden = false;
      syncProgressNote.textContent = "No white-on-gray grow bar found. Drag a box around one progress bar or type remaining time below.";
      showStatusBanner(
        "Could not spot a grow progress bar. Drag a crop box around one bar above a TAKE button and try again.",
        "warning"
      );
    }
  }

  function loadScreenshotBlob(imageBlob) {
    const objectUrl = URL.createObjectURL(imageBlob);
    const previewImage = new Image();
    previewImage.onload = () => {
      URL.revokeObjectURL(objectUrl);
      loadedScreenshotImage = previewImage;
      cropBoxNormalized = null;
      detectedBarOverlays = [];
      lastDetectedGrowthPercent = null;
      syncApplyForm.hidden = true;
      syncProgressNote.hidden = true;
      drawSyncPreviewCanvas();
      scanLoadedScreenshotForProgressBars();
    };
    previewImage.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      showStatusBanner("Could not open that image file.", "error");
    };
    previewImage.src = objectUrl;
  }

  function getCanvasNormalizedPoint(pointerEvent) {
    const bounds = syncPreviewCanvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (pointerEvent.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (pointerEvent.clientY - bounds.top) / bounds.height)),
    };
  }

  function stopCropBoxDrag() {
    isDraggingCropBox = false;
    cropDragStartPoint = null;
  }

  syncPreviewCanvas.addEventListener("pointerdown", (pointerEvent) => {
    if (!loadedScreenshotImage) {
      return;
    }
    syncPreviewCanvas.setPointerCapture(pointerEvent.pointerId);
    isDraggingCropBox = true;
    cropDragStartPoint = getCanvasNormalizedPoint(pointerEvent);
    cropBoxNormalized = null;
    drawSyncPreviewCanvas();
  });

  syncPreviewCanvas.addEventListener("pointermove", (pointerEvent) => {
    if (!isDraggingCropBox || !cropDragStartPoint) {
      return;
    }
    const currentPoint = getCanvasNormalizedPoint(pointerEvent);
    const width = Math.abs(currentPoint.x - cropDragStartPoint.x);
    const height = Math.abs(currentPoint.y - cropDragStartPoint.y);
    if (width > 0.02 && height > 0.02) {
      cropBoxNormalized = {
        x: Math.min(cropDragStartPoint.x, currentPoint.x),
        y: Math.min(cropDragStartPoint.y, currentPoint.y),
        w: width,
        h: height,
      };
      drawSyncPreviewCanvas();
    }
  });

  syncPreviewCanvas.addEventListener("pointerup", stopCropBoxDrag);
  syncPreviewCanvas.addEventListener("pointercancel", stopCropBoxDrag);

  window.addEventListener("paste", (pasteEvent) => {
    const items = pasteEvent.clipboardData ? pasteEvent.clipboardData.items : [];
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        const pastedImage = item.getAsFile();
        if (pastedImage) {
          loadScreenshotBlob(pastedImage);
          return;
        }
      }
    }
  });

  pasteScreenshotButton.addEventListener("click", async () => {
    if (navigator.clipboard && navigator.clipboard.read) {
      try {
        const clipboardItems = await navigator.clipboard.read();
        for (const item of clipboardItems) {
          const imageType = item.types.find((typeName) => typeName.startsWith("image/"));
          if (imageType) {
            const imageBlob = await item.getType(imageType);
            loadScreenshotBlob(imageBlob);
            return;
          }
        }
        showStatusBanner("No image on your clipboard. Take a screenshot first, then press Ctrl+V.", "warning");
        return;
      } catch {
        // Fall back to standard Ctrl+V guidance
      }
    }
    showStatusBanner("Take a screenshot (Win+Shift+S), click this page, and press Ctrl+V.");
  });

  screenshotFileInput.addEventListener("change", () => {
    const selectedFile = screenshotFileInput.files && screenshotFileInput.files[0];
    if (selectedFile) {
      loadScreenshotBlob(selectedFile);
      screenshotFileInput.value = "";
    }
  });

  syncDropStage.addEventListener("dragenter", (dragEvent) => {
    dragEvent.preventDefault();
    dragDepthCounter += 1;
    syncDropStage.classList.add("is-dragover");
  });

  syncDropStage.addEventListener("dragover", (dragEvent) => {
    dragEvent.preventDefault();
  });

  syncDropStage.addEventListener("dragleave", () => {
    dragDepthCounter = Math.max(0, dragDepthCounter - 1);
    if (dragDepthCounter === 0) {
      syncDropStage.classList.remove("is-dragover");
    }
  });

  syncDropStage.addEventListener("drop", (dropEvent) => {
    dropEvent.preventDefault();
    dragDepthCounter = 0;
    syncDropStage.classList.remove("is-dragover");
    const droppedFile = dropEvent.dataTransfer && dropEvent.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith("image/")) {
      loadScreenshotBlob(droppedFile);
    }
  });

  resetCropButton.addEventListener("click", () => {
    cropBoxNormalized = null;
    detectedBarOverlays = [];
    drawSyncPreviewCanvas();
    scanLoadedScreenshotForProgressBars();
  });

  clearScreenshotButton.addEventListener("click", () => {
    loadedScreenshotImage = null;
    cropBoxNormalized = null;
    detectedBarOverlays = [];
    lastDetectedGrowthPercent = null;
    syncApplyForm.hidden = true;
    syncProgressNote.hidden = true;
    drawSyncPreviewCanvas();
  });

  syncTargetTableSelect.addEventListener("change", () => {
    updateDetectedTimeForSelectedTable();
  });

  readTimerButton.addEventListener("click", () => {
    scanLoadedScreenshotForProgressBars();
  });

  syncApplyForm.addEventListener("submit", (submitEvent) => {
    submitEvent.preventDefault();
    const targetTableNumber = Number.parseInt(syncTargetTableSelect.value, 10);
    const targetTable = findTableByNumber(targetTableNumber);
    if (!targetTable) {
      return;
    }

    const parsedSeconds = parseMinutesOrClockInput(detectedTimeInput.value);
    if (!parsedSeconds) {
      showStatusBanner("Enter a positive remaining time like 24:30 or 18.", "error");
      return;
    }

    if (isConnectedToRailway) {
      syncApplyForm.hidden = true;
      executeRailwayFarmAction(
        { action: "start_table", tableNumber: targetTable.tableNumber, remainingSeconds: parsedSeconds },
        `Synced Table ${targetTable.tableNumber} to ${formatClockCountdown(parsedSeconds)} remaining on Railway (Discord alerts armed 24/7).`
      );
      return;
    }
    startTableTimer(targetTable, parsedSeconds);
    saveRoomStateToStorage();
    renderEntirePage();
    syncApplyForm.hidden = true;
    showStatusBanner(`Synced Table ${targetTable.tableNumber} to ${formatClockCountdown(parsedSeconds)} remaining.`);
  });

  window.addEventListener("beforeunload", (unloadEvent) => {
    if (isSyncRequestInFlight) {
      unloadEvent.preventDefault();
      unloadEvent.returnValue = "";
    }
  });

  updateRailwayConnectionUi();
  renderEntirePage();
  if (railwayConfig.apiUrl && railwayConfig.passcode) {
    connectToRailwayBot(true);
  }
  window.setInterval(updateLiveCountdownsAndMetrics, 1000);
  window.setInterval(pollRailwayFarmState, 10000);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    calculateGrowCycleSeconds,
    calculateTableProfitEstimates,
    parseMinutesOrClockInput,
    detectGrowProgressBarsFromRgba,
    calculateRemainingSecondsFromGrowthPercent,
    normalizeRailwayApiUrl,
    isValidDiscordWebhookUrl,
    formatDurationShort,
    formatClockCountdown,
    sanitizeLoadedRoomState,
  };
}
