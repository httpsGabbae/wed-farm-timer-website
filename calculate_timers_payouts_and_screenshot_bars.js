(function registerGrowRoomMathModule(globalScope) {
  "use strict";

  const BASE_GROW_DURATION_SECONDS = 3600;
  const FAN_BOOST_PERCENT = 12;
  const WATER_PUMP_BOOST_PERCENT = 14;
  const UV_LAMP_BOOST_PERCENT = 24;
  const MAX_BOOSTERS_PER_TYPE = 1;
  const MAX_TABLES_PER_ROOM = 6;
  const MAX_BUSHES_PER_TABLE = 6;
  const MAX_NOTORIETY_BONUS_PERCENT = 500;
  const HARVEST_WARNING_SECONDS = 60;
  const FIVE_MINUTE_WARNING_SECONDS = HARVEST_WARNING_SECONDS;
  const MINIMUM_CYCLE_SECONDS = 60;

  const UNCOMMON_BAG_VALUE = 4000;
  const EPIC_BAG_VALUE = 6000;
  const LEGENDARY_BAG_VALUE = 8000;

  const STORAGE_KEY = "robrun_grow_room_web_state_v1";
  const RAILWAY_SYNC_STORAGE_KEY = "robrun_railway_sync_config_v1";
  const UI_PREFERENCES_STORAGE_KEY = "robrun_grow_room_ui_preferences_v1";

  const VALID_VIEW_IDS = [
    "overview",
    "grow-room",
    "schedule",
    "analytics",
    "screenshot-sync",
    "integrations",
    "notifications",
    "settings",
  ];

  function clampBoosterCount(rawCount) {
    const numericValue = Number.parseInt(rawCount, 10);
    if (Number.isNaN(numericValue)) {
      return 0;
    }
    return Math.max(0, Math.min(MAX_BOOSTERS_PER_TYPE, numericValue));
  }

  function clampTableBushCounts(rawGreen, rawPurple, rawGold) {
    const greenCount = Math.max(0, Number.parseInt(rawGreen, 10) || 0);
    const purpleCount = Math.max(0, Number.parseInt(rawPurple, 10) || 0);
    const goldCount = Math.max(0, Number.parseInt(rawGold, 10) || 0);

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

  function mapBushCountsToSixSlots(tableRecord) {
    const safeCounts = clampTableBushCounts(
      tableRecord ? tableRecord.uncommonBushCount : 0,
      tableRecord ? tableRecord.epicBushCount : 0,
      tableRecord ? tableRecord.legendaryBushCount : 0
    );
    const slots = [];
    for (let index = 0; index < safeCounts.legendaryBushCount; index += 1) {
      slots.push("legendary");
    }
    for (let index = 0; index < safeCounts.epicBushCount; index += 1) {
      slots.push("epic");
    }
    for (let index = 0; index < safeCounts.uncommonBushCount; index += 1) {
      slots.push("uncommon");
    }
    while (slots.length < MAX_BUSHES_PER_TABLE) {
      slots.push("empty");
    }
    return slots.slice(0, MAX_BUSHES_PER_TABLE);
  }

  function mapSixSlotsToBushCounts(slotsArray) {
    const safeSlots = Array.isArray(slotsArray) ? slotsArray.slice(0, MAX_BUSHES_PER_TABLE) : [];
    let greenCount = 0;
    let purpleCount = 0;
    let goldCount = 0;

    for (const slotRarity of safeSlots) {
      if (slotRarity === "legendary") {
        goldCount += 1;
      } else if (slotRarity === "epic") {
        purpleCount += 1;
      } else if (slotRarity === "uncommon") {
        greenCount += 1;
      }
    }

    return clampTableBushCounts(greenCount, purpleCount, goldCount);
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
    const safeNotoriety = Math.max(
      0,
      Math.min(MAX_NOTORIETY_BONUS_PERCENT, Number(notorietyBonusPercent) || 0)
    );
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
    const numericAmount = Number(amount);
    const safeAmount = Number.isFinite(numericAmount) ? Math.round(numericAmount) : 0;
    return `$${safeAmount.toLocaleString("en-US")}`;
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
        if (
          Number.isNaN(minutes) ||
          Number.isNaN(seconds) ||
          minutes < 0 ||
          seconds < 0 ||
          seconds >= 60
        ) {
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
        const backgroundAboveRgb = readAverageRgbAt(
          pixelBytes,
          imageWidth,
          trackStartX,
          referenceBackgroundY,
          3
        );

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
          const midBackgroundRgb = readAverageRgbAt(
            pixelBytes,
            imageWidth,
            trackMidX,
            referenceBackgroundY,
            3
          );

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
        const backgroundRgb = readAverageRgbAt(
          pixelBytes,
          imageWidth,
          band.startX + 2,
          referenceBackgroundY,
          3
        );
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
    const safeCycle = Math.max(
      MINIMUM_CYCLE_SECONDS,
      Number(targetCycleSeconds) || BASE_GROW_DURATION_SECONDS
    );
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
      formulaMode: "speed_multiplier",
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
    if (
      !rawParsed ||
      typeof rawParsed !== "object" ||
      !Array.isArray(rawParsed.tables) ||
      rawParsed.tables.length === 0
    ) {
      return defaults;
    }

    const safeFormulaMode =
      rawParsed.formulaMode === "time_reduction" ? "time_reduction" : "speed_multiplier";
    const parsedNotoriety = Number(rawParsed.notorietyBonusPercent);
    const safeNotoriety =
      Number.isFinite(parsedNotoriety) && parsedNotoriety >= 0
        ? Math.min(MAX_NOTORIETY_BONUS_PERCENT, Math.round(parsedNotoriety))
        : 0;
    const rawWebhook =
      typeof rawParsed.discordWebhookUrl === "string" ? rawParsed.discordWebhookUrl.trim() : "";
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

      const isTimerRunning = Boolean(
        rawTable.isTimerRunning && Number.isFinite(Number(rawTable.timerReadyAtMs))
      );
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
        estimatedCumulativeEarnings: Math.max(
          0,
          Math.round(Number(rawTable.estimatedCumulativeEarnings) || 0)
        ),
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
          .map((entry) => {
            const sanitizedEntry = {
              tableNumber: Math.max(
                1,
                Math.min(MAX_TABLES_PER_ROOM, Number.parseInt(entry.tableNumber, 10) || 1)
              ),
              harvestedAtMs: Number(entry.harvestedAtMs),
              estimatedPayout: Math.max(0, Math.round(Number(entry.estimatedPayout) || 0)),
            };
            if (typeof entry.harvestedByName === "string" && entry.harvestedByName.trim()) {
              sanitizedEntry.harvestedByName = entry.harvestedByName.trim().slice(0, 64);
            }
            return sanitizedEntry;
          })
      : [];

    return {
      formulaMode: safeFormulaMode,
      warningFiveMinutesEnabled:
        typeof rawParsed.warningFiveMinutesEnabled === "boolean"
          ? rawParsed.warningFiveMinutesEnabled
          : true,
      soundEnabled: typeof rawParsed.soundEnabled === "boolean" ? rawParsed.soundEnabled : true,
      notorietyBonusPercent: safeNotoriety,
      discordWebhookUrl: safeWebhook,
      tables: sanitizedTables,
      recentHarvests: safeRecentHarvests,
      totalHarvestCount: Math.max(0, Number.parseInt(rawParsed.totalHarvestCount, 10) || 0),
      estimatedCumulativeEarnings: Math.max(
        0,
        Math.round(Number(rawParsed.estimatedCumulativeEarnings) || 0)
      ),
    };
  }

  function sanitizeUiPreferences(rawParsed) {
    const defaults = {
      activeView: "overview",
      sidebarCollapsed: false,
    };
    if (!rawParsed || typeof rawParsed !== "object") {
      return defaults;
    }
    const safeView = VALID_VIEW_IDS.includes(rawParsed.activeView) ? rawParsed.activeView : "overview";
    const safeCollapsed =
      typeof rawParsed.sidebarCollapsed === "boolean" ? rawParsed.sidebarCollapsed : false;
    return {
      activeView: safeView,
      sidebarCollapsed: safeCollapsed,
    };
  }

  const exportedMathModule = {
    BASE_GROW_DURATION_SECONDS,
    FAN_BOOST_PERCENT,
    WATER_PUMP_BOOST_PERCENT,
    UV_LAMP_BOOST_PERCENT,
    MAX_BOOSTERS_PER_TYPE,
    MAX_TABLES_PER_ROOM,
    MAX_BUSHES_PER_TABLE,
    MAX_NOTORIETY_BONUS_PERCENT,
    HARVEST_WARNING_SECONDS,
    FIVE_MINUTE_WARNING_SECONDS,
    MINIMUM_CYCLE_SECONDS,
    UNCOMMON_BAG_VALUE,
    EPIC_BAG_VALUE,
    LEGENDARY_BAG_VALUE,
    STORAGE_KEY,
    RAILWAY_SYNC_STORAGE_KEY,
    UI_PREFERENCES_STORAGE_KEY,
    VALID_VIEW_IDS,
    clampBoosterCount,
    clampTableBushCounts,
    mapBushCountsToSixSlots,
    mapSixSlotsToBushCounts,
    calculateTotalBoosterPercent,
    calculateGrowCycleSeconds,
    calculateTableProfitEstimates,
    formatDurationShort,
    formatClockCountdown,
    formatDollars,
    parseMinutesOrClockInput,
    detectGrowProgressBarsFromRgba,
    calculateRemainingSecondsFromGrowthPercent,
    normalizeRailwayApiUrl,
    isValidDiscordWebhookUrl,
    createEmptyTableRecord,
    createDefaultRoomState,
    sanitizeLoadedRoomState,
    sanitizeUiPreferences,
  };

  if (globalScope && typeof globalScope === "object") {
    globalScope.RobRunGrowRoom = globalScope.RobRunGrowRoom || {};
    globalScope.RobRunGrowRoom.math = exportedMathModule;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedMathModule;
  }
})(typeof window !== "undefined" ? window : globalThis);
