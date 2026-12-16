(function registerGrowRoomDashboardViews(globalScope) {
  "use strict";

  const namespace = globalScope && globalScope.RobRunGrowRoom ? globalScope.RobRunGrowRoom : {};
  const math = namespace.math;
  const ui = namespace.primitives;

  if (!math || !ui) {
    throw new Error(
      "calculate_timers_payouts_and_screenshot_bars.js and render_industrial_ui_primitives.js must load before views."
    );
  }

  const {
    MAX_TABLES_PER_ROOM,
    MAX_BUSHES_PER_TABLE,
    MAX_NOTORIETY_BONUS_PERCENT,
    formatDurationShort,
    formatClockCountdown,
    formatDollars,
    parseMinutesOrClockInput,
  } = math;

  const {
    escapeHtml,
    renderIconSvg,
    renderButton,
    renderIconButton,
    renderStatusBadge,
    renderCard,
    renderTextField,
    renderSecretField,
    renderSelectField,
    renderToggleSwitch,
    renderCheckboxField,
    renderProgressBar,
    renderStepper,
    renderTimerDisplay,
    renderEmptyState,
    renderCallout,
    renderSpinner,
    getTableStatusPresentation,
    getConnectionStatusPresentation,
    formatClockTimeOfDay,
  } = ui;

  const SLOT_RARITY_LABELS = {
    empty: "Empty",
    uncommon: "Green",
    epic: "Purple",
    legendary: "Gold",
  };

  const SCREENSHOT_WORKFLOW_STEPS = [
    "Select table",
    "Upload / Paste",
    "Crop bar",
    "Detect",
    "Review time",
    "Confirm sync",
  ];

  function buildTableCycleSummaryText(tableLive, formulaMode) {
    if (tableLive.customDurationMinutes !== null && tableLive.customDurationMinutes > 0) {
      return `Custom ${formatDurationShort(tableLive.cycleSeconds)}`;
    }
    if (tableLive.totalBoosterPercent > 0) {
      const suffix =
        formulaMode === "speed_multiplier"
          ? `+${tableLive.totalBoosterPercent}% spd`
          : `-${tableLive.totalBoosterPercent}%`;
      return `Cycle ${formatDurationShort(tableLive.cycleSeconds)} (${suffix})`;
    }
    return `Cycle ${formatDurationShort(tableLive.cycleSeconds)}`;
  }

  function getActiveWarningThresholdSeconds(snapshot) {
    if (!snapshot || !snapshot.notifications || !snapshot.notifications.warningFiveMinutesEnabled) {
      return 0;
    }
    return (
      Number(snapshot.notifications.harvestWarningSeconds) ||
      Number(math.HARVEST_WARNING_SECONDS) ||
      60
    );
  }

  function buildTableReadyLineText(tableLive, warningThresholdSeconds = 0) {
    if (tableLive.isReady) {
      return "Final harvest ready";
    }
    if (tableLive.isRunning && tableLive.expectedReadyAtMs) {
      const readyAtLabel = `Ready ${formatClockTimeOfDay(tableLive.expectedReadyAtMs)}`;
      const safeThreshold = Number(warningThresholdSeconds) || 0;
      if (
        safeThreshold > 0 &&
        tableLive.remainingSeconds > 0 &&
        tableLive.remainingSeconds <= safeThreshold
      ) {
        return `${readyAtLabel} · 1m warning`;
      }
      return readyAtLabel;
    }
    if (tableLive.status === "empty") {
      return "No bushes planted";
    }
    return "Standby";
  }

  function getTableCountdownText(tableLive) {
    if (tableLive.isReady) {
      return "READY";
    }
    if (tableLive.isRunning) {
      return formatClockCountdown(tableLive.remainingSeconds);
    }
    return formatClockCountdown(tableLive.cycleSeconds);
  }

  function buildBulkRoomActionsHtml(snapshot) {
    const { roomMetrics } = snapshot;
    const isAtMaxTables = roomMetrics.totalTableCount >= MAX_TABLES_PER_ROOM;
    const readyButtonHtml =
      roomMetrics.readyCount > 0
        ? renderButton({
            label: `Harvest ready (${roomMetrics.readyCount})`,
            variant: "ready",
            icon: "check",
            data: { action: "harvest-ready" },
          })
        : "";

    return `
      <div class="rr-page-actions">
        ${readyButtonHtml}
        ${renderButton({
          label: "Harvest all",
          variant: roomMetrics.readyCount > 0 ? "secondary" : "primary",
          data: { action: "harvest-all" },
          tooltip: "Log harvest and restart every table in sync",
        })}
        ${renderButton({
          label: "Start all",
          variant: "secondary",
          icon: "play",
          data: { action: "start-all" },
        })}
        ${renderButton({
          label: "Stop all",
          variant: "secondary",
          icon: "stop",
          data: { action: "stop-all" },
        })}
        ${renderButton({
          label: isAtMaxTables ? "Room full (6/6)" : "Add table",
          variant: "ghost",
          icon: "plus",
          disabled: isAtMaxTables,
          data: { action: "add-table" },
        })}
      </div>
    `;
  }

  /* ========================================================================
     View 1: Overview
     ======================================================================== */

  function renderOverviewView(snapshot) {
    const { roomState, tablesLive, roomMetrics } = snapshot;
    const warningThresholdSeconds = getActiveWarningThresholdSeconds(snapshot);

    let nextHarvestValue = "No active timers";
    let nextHarvestMeta = "Start a grow table to arm countdowns";
    let nextHarvestValueClass = "";
    let nextHarvestCardClass = "";

    if (roomMetrics.readyCount > 0) {
      nextHarvestValue = `${roomMetrics.readyCount} ready now`;
      nextHarvestMeta = "Harvest ready benches to restart next cycle";
      nextHarvestValueClass = "is-ready";
      nextHarvestCardClass = "is-ready";
    } else if (roomMetrics.soonestReadySeconds !== null && roomMetrics.soonestTableNumber !== null) {
      nextHarvestValue = `T${roomMetrics.soonestTableNumber} · ${formatClockCountdown(roomMetrics.soonestReadySeconds)}`;
      nextHarvestMeta = `Expected at ${formatClockTimeOfDay(roomMetrics.soonestReadyAtMs)}`;
      nextHarvestValueClass = "is-running";
      nextHarvestCardClass = "is-accent";
    }

    const activeTablesMeta = `${roomMetrics.totalBushesPlanted} of ${roomMetrics.maxBushCapacity} bush slots planted`;
    const hourlyMeta =
      roomMetrics.combinedHourlyDollars > 0
        ? `Est. ${formatDollars(roomMetrics.projectedDailyDollars)}/day (24h projection)`
        : "Plant bushes on any table to estimate output";
    const earningsMeta =
      roomMetrics.totalHarvestCount === 1
        ? "1 harvest logged this season"
        : `${roomMetrics.totalHarvestCount} harvests logged this season`;

    const kpiGridHtml = `
      <div class="rr-kpi-grid" aria-label="Grow room live summary">
        <article class="rr-kpi-card ${nextHarvestCardClass}" data-live-kpi-card="next-harvest">
          <div class="rr-kpi-label">
            <span>Next harvest</span>
            ${renderStatusBadge({
              label:
                roomMetrics.readyCount > 0
                  ? "Ready"
                  : roomMetrics.runningCount > 0
                    ? "Running"
                    : "Standby",
              tone:
                roomMetrics.readyCount > 0
                  ? "warning"
                  : roomMetrics.runningCount > 0
                    ? "accent"
                    : "neutral",
              data: { "live-kpi-badge": "next-harvest" },
            })}
          </div>
          <div class="rr-kpi-value rr-tabular ${nextHarvestValueClass}" data-live-kpi="next-harvest-value">${escapeHtml(nextHarvestValue)}</div>
          <div class="rr-kpi-meta" data-live-kpi="next-harvest-meta">${escapeHtml(nextHarvestMeta)}</div>
        </article>

        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Active tables</span>
            <span class="rr-tabular rr-muted">${roomMetrics.totalTableCount} / ${MAX_TABLES_PER_ROOM}</span>
          </div>
          <div class="rr-kpi-value rr-tabular" data-live-kpi="active-tables">${roomMetrics.activeTableCount} / ${roomMetrics.totalTableCount}</div>
          <div class="rr-kpi-meta">${escapeHtml(activeTablesMeta)}</div>
        </article>

        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Projected hourly</span>
            ${renderStatusBadge({ label: "Estimate", tone: "info" })}
          </div>
          <div class="rr-kpi-value rr-tabular">${escapeHtml(formatDollars(roomMetrics.combinedHourlyDollars))}/hr</div>
          <div class="rr-kpi-meta rr-tabular">${escapeHtml(hourlyMeta)}</div>
        </article>

        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Season earnings</span>
            ${renderStatusBadge({ label: "Logged", tone: "success" })}
          </div>
          <div class="rr-kpi-value rr-tabular">${escapeHtml(formatDollars(roomMetrics.estimatedCumulativeEarnings))}</div>
          <div class="rr-kpi-meta rr-tabular">${escapeHtml(earningsMeta)}</div>
        </article>
      </div>
    `;

    const scheduledActiveTables = roomMetrics.chronologicalSchedule.filter(
      (table) => table.isReady || table.isRunning
    );

    const upcomingPreviewBodyHtml =
      scheduledActiveTables.length === 0
        ? renderEmptyState({
            icon: "schedule",
            title: "No active timers running",
            description:
              "Start one or more grow tables to track live countdowns and harvest completion order.",
            compact: true,
            actionsHtml:
              renderButton({
                label: "Start all tables",
                variant: "primary",
                size: "sm",
                icon: "play",
                data: { action: "start-all" },
              }) +
              renderButton({
                label: "Open Grow Room",
                variant: "secondary",
                size: "sm",
                data: { action: "navigate-view", view: "grow-room" },
              }),
          })
        : `<div class="rr-overview-bench-list">
            ${scheduledActiveTables
              .slice(0, 4)
              .map((tableLive) => {
                const statusInfo = getTableStatusPresentation(tableLive, warningThresholdSeconds);
                const countdownText = getTableCountdownText(tableLive);
                return `
                  <div class="rr-overview-bench-row ${statusInfo.cardClass}" data-live-table="${tableLive.tableNumber}">
                    <span class="rr-table-code">T${tableLive.tableNumber}</span>
                    <div class="rr-overview-bench-info">
                      <div class="rr-overview-bench-top">
                        <strong>Table ${tableLive.tableNumber} · ${escapeHtml(buildTableReadyLineText(tableLive, warningThresholdSeconds))}</strong>
                        ${renderTimerDisplay({
                          text: countdownText,
                          size: "compact",
                          stateClass: statusInfo.timerClass,
                          data: { "live-role": "countdown" },
                        })}
                      </div>
                      ${renderProgressBar({
                        percent: tableLive.progressPercent,
                        toneClass: statusInfo.progressClass,
                        size: "sm",
                        ariaLabel: `Table ${tableLive.tableNumber} grow progress`,
                        data: { "live-role": "progress-track" },
                      })}
                    </div>
                    <div class="rr-btn-group">
                      ${renderButton({
                        label: tableLive.isReady ? "Harvest now" : "Harvest",
                        variant: tableLive.isReady ? "ready" : "secondary",
                        size: "sm",
                        data: { action: "harvest-table", table: tableLive.tableNumber },
                      })}
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>`;

    const benchPreviewBodyHtml = `
      <div class="rr-overview-bench-list">
        ${tablesLive
          .map((tableLive) => {
            const statusInfo = getTableStatusPresentation(tableLive, warningThresholdSeconds);
            const payoutSummary =
              tableLive.profit.totalBushCount > 0
                ? `${tableLive.profit.totalBushCount}/${MAX_BUSHES_PER_TABLE} bushes · ${formatDollars(tableLive.profit.averageHourlyDollars)}/hr`
                : "0/6 bushes planted";
            return `
              <div class="rr-overview-bench-row ${statusInfo.cardClass}" data-live-table="${tableLive.tableNumber}">
                <span class="rr-table-code">T${tableLive.tableNumber}</span>
                <div class="rr-overview-bench-info">
                  <div class="rr-overview-bench-top">
                    <span class="rr-btn-group">
                      <strong>Table ${tableLive.tableNumber}</strong>
                      ${renderStatusBadge({
                        label: statusInfo.label,
                        tone: statusInfo.badgeTone,
                        dotClass: statusInfo.dotClass,
                        data: { "live-role": "status-badge" },
                      })}
                    </span>
                    ${renderTimerDisplay({
                      text: getTableCountdownText(tableLive),
                      size: "compact",
                      stateClass: statusInfo.timerClass,
                      data: { "live-role": "countdown" },
                    })}
                  </div>
                  <span class="rr-text-xs rr-muted rr-tabular">${escapeHtml(payoutSummary)} · ${escapeHtml(buildTableCycleSummaryText(tableLive, roomState.formulaMode))}</span>
                </div>
                <div class="rr-btn-group">
                  ${
                    tableLive.isReady
                      ? renderButton({
                          label: "Harvest",
                          variant: "ready",
                          size: "sm",
                          data: { action: "harvest-table", table: tableLive.tableNumber },
                        })
                      : tableLive.isRunning
                        ? renderButton({
                            label: "Stop",
                            variant: "secondary",
                            size: "sm",
                            data: { action: "stop-table", table: tableLive.tableNumber },
                          })
                        : renderButton({
                            label: "Start",
                            variant: "primary",
                            size: "sm",
                            data: { action: "start-table", table: tableLive.tableNumber },
                          })
                  }
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;

    const quickActionsBodyHtml = `
      <div class="rr-quick-actions-grid">
        ${renderButton({
          label: "Start all",
          variant: "primary",
          icon: "play",
          block: true,
          data: { action: "start-all" },
        })}
        ${renderButton({
          label: "Stop all",
          variant: "secondary",
          icon: "stop",
          block: true,
          data: { action: "stop-all" },
        })}
        ${renderButton({
          label: roomMetrics.readyCount > 0 ? `Harvest ready (${roomMetrics.readyCount})` : "Harvest ready",
          variant: roomMetrics.readyCount > 0 ? "ready" : "secondary",
          icon: "check",
          block: true,
          disabled: roomMetrics.readyCount === 0,
          data: { action: "harvest-ready" },
        })}
        ${renderButton({
          label: "Harvest all",
          variant: "secondary",
          block: true,
          data: { action: "harvest-all" },
        })}
        ${renderButton({
          label: roomMetrics.totalTableCount >= MAX_TABLES_PER_ROOM ? "Max 6 tables" : "Add table",
          variant: "secondary",
          icon: "plus",
          block: true,
          disabled: roomMetrics.totalTableCount >= MAX_TABLES_PER_ROOM,
          data: { action: "add-table" },
        })}
        ${renderButton({
          label: "Screenshot sync",
          variant: "secondary",
          icon: "screenshot-sync",
          block: true,
          data: { action: "navigate-view", view: "screenshot-sync" },
        })}
      </div>
    `;

    const recentActivityBodyHtml =
      roomState.recentHarvests.length === 0
        ? renderEmptyState({
            icon: "analytics",
            title: "No harvests logged yet",
            description:
              "Harvest any grow table to log actual season earnings and build your activity timeline.",
            compact: true,
          })
        : `<ul class="rr-activity-list">
            ${roomState.recentHarvests
              .slice(0, 6)
              .map((entry) => {
                const actorSuffix = entry.harvestedByName ? ` · by ${entry.harvestedByName}` : "";
                const payoutLabel =
                  entry.estimatedPayout > 0 ? formatDollars(entry.estimatedPayout) : "Bushes unset";
                return `
                  <li class="rr-activity-row">
                    <div class="rr-activity-main">
                      <strong>Table ${entry.tableNumber} harvested</strong>
                      <span class="rr-activity-meta rr-tabular">${escapeHtml(formatClockTimeOfDay(entry.harvestedAtMs))}${escapeHtml(actorSuffix)}</span>
                    </div>
                    <span class="rr-activity-amount">${escapeHtml(payoutLabel)}</span>
                  </li>
                `;
              })
              .join("")}
          </ul>`;

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Grow Room Overview</h1>
          <p class="rr-page-subtitle">
            Live telemetry across all configured benches, upcoming harvest order, and logged season performance.
          </p>
        </div>
        ${buildBulkRoomActionsHtml(snapshot)}
      </header>

      ${kpiGridHtml}

      <div class="rr-overview-grid">
        <div class="rr-overview-main">
          ${renderCard({
            title: "Upcoming harvests",
            subtitle: "Sorted by next expected completion time",
            headerRightHtml: renderButton({
              label: "Full schedule",
              variant: "ghost",
              size: "sm",
              data: { action: "navigate-view", view: "schedule" },
            }),
            bodyHtml: upcomingPreviewBodyHtml,
          })}

          ${renderCard({
            title: `Grow room benches (${roomMetrics.totalTableCount} of ${MAX_TABLES_PER_ROOM})`,
            subtitle: "Live timer and payout status for each table",
            headerRightHtml: renderButton({
              label: "Manage benches",
              variant: "ghost",
              size: "sm",
              data: { action: "navigate-view", view: "grow-room" },
            }),
            bodyHtml: benchPreviewBodyHtml,
          })}
        </div>

        <div class="rr-overview-side">
          ${renderCard({
            title: "Quick actions",
            subtitle: "Bulk room controls and sync shortcuts",
            bodyHtml: quickActionsBodyHtml,
          })}

          ${renderCard({
            title: "Recent harvest activity",
            subtitle: `${roomState.totalHarvestCount} logged harvest${roomState.totalHarvestCount === 1 ? "" : "s"}`,
            headerRightHtml: renderButton({
              label: "Analytics",
              variant: "ghost",
              size: "sm",
              data: { action: "navigate-view", view: "analytics" },
            }),
            bodyHtml: recentActivityBodyHtml,
          })}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     View 2: Grow Room
     ======================================================================== */

  function renderSingleTableCard(tableLive, snapshot, uiState) {
    const { roomState } = snapshot;
    const warningThresholdSeconds = getActiveWarningThresholdSeconds(snapshot);
    const statusInfo = getTableStatusPresentation(tableLive, warningThresholdSeconds);
    const openInlinePanel =
      uiState.openInlinePanel && uiState.openInlinePanel.tableNumber === tableLive.tableNumber
        ? uiState.openInlinePanel.panelType
        : null;
    const showSyncForm = openInlinePanel === "sync";
    const showCustomForm = openInlinePanel === "custom";
    const totalBushes = tableLive.profit.totalBushCount;
    const canAddMoreBushes = totalBushes < MAX_BUSHES_PER_TABLE;
    const canRemoveTable = roomState.tables.length > 1;
    const harvestCountLabel =
      tableLive.totalHarvestCount === 1
        ? "1 harvest"
        : `${tableLive.totalHarvestCount} harvests`;

    const primaryActionHtml = tableLive.isReady
      ? renderButton({
          label: "Harvest now",
          variant: "ready",
          size: "sm",
          data: { action: "harvest-table", table: tableLive.tableNumber, "live-role": "harvest-btn" },
        })
      : tableLive.isRunning
        ? renderButton({
            label: "Stop",
            variant: "secondary",
            size: "sm",
            data: { action: "stop-table", table: tableLive.tableNumber },
          })
        : renderButton({
            label: "Start",
            variant: "primary",
            size: "sm",
            data: { action: "start-table", table: tableLive.tableNumber },
          });

    const secondaryActionHtml = tableLive.isReady
      ? renderButton({
          label: "Stop",
          variant: "secondary",
          size: "sm",
          data: { action: "stop-table", table: tableLive.tableNumber },
        })
      : renderButton({
          label: "Harvest",
          variant: "secondary",
          size: "sm",
          data: { action: "harvest-table", table: tableLive.tableNumber, "live-role": "harvest-btn" },
        });

    const slotsHtml = tableLive.slots
      .map((slotRarity, slotIndex) => {
        const label = SLOT_RARITY_LABELS[slotRarity] || "Empty";
        return `
          <button
            type="button"
            class="rr-bush-slot is-${escapeHtml(slotRarity)}"
            data-action="cycle-bush-slot"
            data-table="${tableLive.tableNumber}"
            data-slot-index="${slotIndex}"
            data-current-rarity="${escapeHtml(slotRarity)}"
            aria-label="Table ${tableLive.tableNumber} bush slot ${slotIndex + 1}: ${escapeHtml(label)}. Click to change rarity"
            title="Click to cycle: Empty → Green → Purple → Gold"
          >
            <span class="rr-bush-slot-index">S${slotIndex + 1}</span>
            <span class="rr-bush-slot-rarity">${escapeHtml(label)}</span>
          </button>
        `;
      })
      .join("");

    const errorCalloutHtml = tableLive.tableError
      ? renderCallout({ tone: "error", message: tableLive.tableError })
      : "";

    const inlineSyncFormHtml = showSyncForm
      ? `
        <form class="rr-inline-form" data-form-action="apply-inline-sync" data-table="${tableLive.tableNumber}">
          <input
            type="text"
            class="rr-input"
            data-role="sync-input"
            placeholder="Remaining time (e.g. 14:30 or 18)"
            aria-label="Remaining time for Table ${tableLive.tableNumber}"
          />
          ${renderButton({ label: "Set time", type: "submit", variant: "primary", size: "sm" })}
          ${renderButton({
            label: "Cancel",
            variant: "ghost",
            size: "sm",
            data: { action: "close-inline-panel" },
          })}
        </form>
      `
      : "";

    const inlineCustomFormHtml = showCustomForm
      ? `
        <form class="rr-inline-form" data-form-action="apply-inline-custom" data-table="${tableLive.tableNumber}">
          <input
            type="text"
            class="rr-input"
            data-role="custom-input"
            value="${escapeHtml(tableLive.customDurationMinutes !== null ? tableLive.customDurationMinutes : "")}"
            placeholder="Custom cycle minutes (blank clears)"
            aria-label="Custom cycle minutes for Table ${tableLive.tableNumber}"
          />
          ${renderButton({ label: "Save", type: "submit", variant: "primary", size: "sm" })}
          ${renderButton({
            label: "Cancel",
            variant: "ghost",
            size: "sm",
            data: { action: "close-inline-panel" },
          })}
        </form>
      `
      : "";

    return `
      <article class="rr-table-card ${statusInfo.cardClass}" data-live-table="${tableLive.tableNumber}">
        <div class="rr-table-card-top">
          <div class="rr-table-identity">
            <span class="rr-table-code">T${tableLive.tableNumber}</span>
            <h2 class="rr-table-name">Table ${tableLive.tableNumber}</h2>
            ${renderStatusBadge({
              label: statusInfo.label,
              tone: statusInfo.badgeTone,
              dotClass: statusInfo.dotClass,
              data: { "live-role": "status-badge" },
            })}
          </div>
          <div class="rr-table-top-actions">
            ${renderIconButton({
              icon: "refresh",
              ariaLabel: `Reset Table ${tableLive.tableNumber} timer to full cycle`,
              size: "sm",
              variant: "ghost",
              tooltip: "Reset timer",
              data: { action: "reset-table", table: tableLive.tableNumber },
            })}
            ${
              canRemoveTable
                ? renderIconButton({
                    icon: "trash",
                    ariaLabel: `Remove Table ${tableLive.tableNumber}`,
                    size: "sm",
                    variant: "danger",
                    tooltip: "Remove table",
                    data: { action: "remove-table", table: tableLive.tableNumber },
                  })
                : ""
            }
          </div>
        </div>

        ${errorCalloutHtml}

        <div class="rr-clock-well">
          <div class="rr-clock-well-top">
            ${renderTimerDisplay({
              text: getTableCountdownText(tableLive),
              size: "card",
              stateClass: statusInfo.timerClass,
              data: { "live-role": "countdown" },
            })}
            <div class="rr-clock-meta">
              <span class="rr-clock-meta-primary" data-live-role="ready-line">${escapeHtml(buildTableReadyLineText(tableLive, warningThresholdSeconds))}</span>
              <span data-live-role="cycle-line">${escapeHtml(buildTableCycleSummaryText(tableLive, roomState.formulaMode))}</span>
            </div>
          </div>
          ${renderProgressBar({
            percent: tableLive.progressPercent,
            toneClass: statusInfo.progressClass,
            ariaLabel: `Table ${tableLive.tableNumber} grow progress`,
            data: { "live-role": "progress-track" },
          })}
        </div>

        <div class="rr-table-controls">
          ${primaryActionHtml}
          ${secondaryActionHtml}
          ${renderButton({
            label: "Sync",
            variant: "ghost",
            size: "sm",
            ariaExpanded: showSyncForm,
            data: { action: "toggle-inline-panel", panel: "sync", table: tableLive.tableNumber },
          })}
          ${renderButton({
            label: "Custom",
            variant: "ghost",
            size: "sm",
            ariaExpanded: showCustomForm,
            data: { action: "toggle-inline-panel", panel: "custom", table: tableLive.tableNumber },
          })}
        </div>

        ${inlineSyncFormHtml}
        ${inlineCustomFormHtml}

        <div>
          <div class="rr-sub-label">
            <span>Boosters (max 1 each)</span>
            <span class="rr-tabular">${tableLive.totalBoosterPercent > 0 ? `+${tableLive.totalBoosterPercent}% total` : "None active"}</span>
          </div>
          <div class="rr-boosters-grid">
            <button
              type="button"
              class="rr-booster-btn is-fan${tableLive.fanCount > 0 ? " is-active" : ""}"
              data-action="toggle-booster"
              data-booster="fan"
              data-table="${tableLive.tableNumber}"
              aria-pressed="${tableLive.fanCount > 0 ? "true" : "false"}"
            >
              <span class="rr-booster-header">
                <span class="rr-status-dot" aria-hidden="true"></span>
                <span class="rr-booster-name">Fan</span>
              </span>
              <span class="rr-booster-state">${tableLive.fanCount > 0 ? "+12% on" : "Off"}</span>
            </button>

            <button
              type="button"
              class="rr-booster-btn is-pump${tableLive.waterPumpCount > 0 ? " is-active" : ""}"
              data-action="toggle-booster"
              data-booster="pump"
              data-table="${tableLive.tableNumber}"
              aria-pressed="${tableLive.waterPumpCount > 0 ? "true" : "false"}"
            >
              <span class="rr-booster-header">
                <span class="rr-status-dot" aria-hidden="true"></span>
                <span class="rr-booster-name">Water pump</span>
              </span>
              <span class="rr-booster-state">${tableLive.waterPumpCount > 0 ? "+14% on" : "Off"}</span>
            </button>

            <button
              type="button"
              class="rr-booster-btn is-uv${tableLive.uvLampCount > 0 ? " is-active" : ""}"
              data-action="toggle-booster"
              data-booster="uv"
              data-table="${tableLive.tableNumber}"
              aria-pressed="${tableLive.uvLampCount > 0 ? "true" : "false"}"
            >
              <span class="rr-booster-header">
                <span class="rr-status-dot" aria-hidden="true"></span>
                <span class="rr-booster-name">UV lamp</span>
              </span>
              <span class="rr-booster-state">${tableLive.uvLampCount > 0 ? "+24% on" : "Off"}</span>
            </button>
          </div>
        </div>

        <div>
          <div class="rr-sub-label">
            <span>Bush slots (${totalBushes} of ${MAX_BUSHES_PER_TABLE})</span>
            <span class="rr-muted">Click slot to cycle rarity</span>
          </div>
          <div class="rr-bush-slots-grid" role="group" aria-label="Table ${tableLive.tableNumber} bush slots">
            ${slotsHtml}
          </div>
          <div class="rr-bush-steppers-grid">
            <div class="rr-bush-stepper is-uncommon">
              <span class="rr-bush-stepper-label">Green ($4k)</span>
              <div class="rr-stepper-controls">
                <button type="button" class="rr-stepper-btn" data-action="bush-delta" data-rarity="uncommonBushCount" data-delta="-1" data-table="${tableLive.tableNumber}" aria-label="Remove one Green bush from Table ${tableLive.tableNumber}" ${tableLive.uncommonBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="rr-stepper-count">${tableLive.uncommonBushCount}</span>
                <button type="button" class="rr-stepper-btn" data-action="bush-delta" data-rarity="uncommonBushCount" data-delta="1" data-table="${tableLive.tableNumber}" aria-label="Add one Green bush to Table ${tableLive.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>

            <div class="rr-bush-stepper is-epic">
              <span class="rr-bush-stepper-label">Purple ($6k)</span>
              <div class="rr-stepper-controls">
                <button type="button" class="rr-stepper-btn" data-action="bush-delta" data-rarity="epicBushCount" data-delta="-1" data-table="${tableLive.tableNumber}" aria-label="Remove one Purple bush from Table ${tableLive.tableNumber}" ${tableLive.epicBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="rr-stepper-count">${tableLive.epicBushCount}</span>
                <button type="button" class="rr-stepper-btn" data-action="bush-delta" data-rarity="epicBushCount" data-delta="1" data-table="${tableLive.tableNumber}" aria-label="Add one Purple bush to Table ${tableLive.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>

            <div class="rr-bush-stepper is-legendary">
              <span class="rr-bush-stepper-label">Gold ($8k)</span>
              <div class="rr-stepper-controls">
                <button type="button" class="rr-stepper-btn" data-action="bush-delta" data-rarity="legendaryBushCount" data-delta="-1" data-table="${tableLive.tableNumber}" aria-label="Remove one Gold bush from Table ${tableLive.tableNumber}" ${tableLive.legendaryBushCount <= 0 ? "disabled" : ""}>−</button>
                <span class="rr-stepper-count">${tableLive.legendaryBushCount}</span>
                <button type="button" class="rr-stepper-btn" data-action="bush-delta" data-rarity="legendaryBushCount" data-delta="1" data-table="${tableLive.tableNumber}" aria-label="Add one Gold bush to Table ${tableLive.tableNumber}" ${!canAddMoreBushes ? "disabled" : ""}>+</button>
              </div>
            </div>
          </div>
        </div>

        <div class="rr-table-payout-strip">
          <span>
            ${
              totalBushes > 0
                ? `<span class="rr-table-payout-strong">${escapeHtml(formatDollars(tableLive.profit.averageHarvestDollars))}/harvest</span> (${escapeHtml(formatDollars(tableLive.profit.minimumHarvestDollars))}–${escapeHtml(formatDollars(tableLive.profit.maximumHarvestDollars))}) · ${escapeHtml(formatDollars(tableLive.profit.averageHourlyDollars))}/hr`
                : "Plant bushes above to calculate payout estimates"
            }
          </span>
          <span>${escapeHtml(harvestCountLabel)}</span>
        </div>
      </article>
    `;
  }

  function renderGrowRoomView(snapshot, uiState) {
    const { roomState, tablesLive, roomMetrics } = snapshot;
    const canAddTable = roomMetrics.totalTableCount < MAX_TABLES_PER_ROOM;
    const formulaLabel =
      roomState.formulaMode === "speed_multiplier" ? "Speed multiplier" : "Time reduction";

    const addSlotCardHtml = canAddTable
      ? `
        <button type="button" class="rr-add-table-card" data-action="add-table">
          ${renderIconSvg("plus", 22)}
          <strong>Add Grow Table (${roomMetrics.totalTableCount + 1} of ${MAX_TABLES_PER_ROOM})</strong>
          <span class="rr-text-xs rr-muted">Track independent timers, boosters, and up to ${MAX_BUSHES_PER_TABLE} bush slots</span>
        </button>
      `
      : "";

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Grow Room</h1>
          <p class="rr-page-subtitle">
            Control up to ${MAX_TABLES_PER_ROOM} grow tables, configure boosters, manage all ${MAX_BUSHES_PER_TABLE} bush slots per table, and track individual cycles.
          </p>
        </div>
        ${buildBulkRoomActionsHtml(snapshot)}
      </header>

      <div class="rr-room-toolbar">
        <div class="rr-room-toolbar-stats rr-tabular">
          <span><strong>${roomMetrics.totalTableCount} / ${MAX_TABLES_PER_ROOM}</strong> tables</span>
          <span><strong>${roomMetrics.runningCount}</strong> running</span>
          <span><strong>${roomMetrics.readyCount}</strong> ready</span>
          <span><strong>${roomMetrics.totalBushesPlanted} / ${roomMetrics.maxBushCapacity}</strong> bushes</span>
          <span>Notoriety: <strong>+${roomState.notorietyBonusPercent}%</strong></span>
        </div>
        <div class="rr-btn-group">
          ${renderButton({
            label: `Formula: ${formulaLabel}`,
            variant: "ghost",
            size: "sm",
            data: { action: "toggle-formula-mode" },
          })}
          ${renderButton({
            label: "Sync from screenshot",
            variant: "secondary",
            size: "sm",
            icon: "screenshot-sync",
            data: { action: "navigate-view", view: "screenshot-sync" },
          })}
        </div>
      </div>

      <div class="rr-tables-grid">
        ${tablesLive.map((tableLive) => renderSingleTableCard(tableLive, snapshot, uiState)).join("")}
        ${addSlotCardHtml}
      </div>
    `;
  }

  /* ========================================================================
     View 3: Harvest Schedule
     ======================================================================== */

  function renderScheduleView(snapshot) {
    const { roomState, roomMetrics } = snapshot;
    const warningThresholdSeconds = getActiveWarningThresholdSeconds(snapshot);
    const orderedTables = roomMetrics.chronologicalSchedule;
    const activeTables = orderedTables.filter((table) => table.isReady || table.isRunning);
    const nextTable = activeTables.length > 0 ? activeTables[0] : null;

    let heroSectionHtml = "";
    if (!nextTable) {
      heroSectionHtml = renderEmptyState({
        icon: "schedule",
        title: "No active harvests scheduled",
        description:
          "None of your grow tables have a running timer right now. Start all tables or sync an in-progress bench from a screenshot.",
        actionsHtml:
          renderButton({
            label: "Start all tables",
            variant: "primary",
            icon: "play",
            data: { action: "start-all" },
          }) +
          renderButton({
            label: "Sync from screenshot",
            variant: "secondary",
            icon: "screenshot-sync",
            data: { action: "navigate-view", view: "screenshot-sync" },
          }),
      });
    } else {
      const heroStatusInfo = getTableStatusPresentation(nextTable, warningThresholdSeconds);
      const heroPayoutText =
        nextTable.profit.totalBushCount > 0
          ? `Est. ${formatDollars(nextTable.profit.averageHarvestDollars)} avg payout (${nextTable.profit.totalBushCount} bushes)`
          : "No bushes configured on this table";

      heroSectionHtml = `
        <section class="rr-schedule-hero${nextTable.isReady ? " is-ready" : ""}" data-live-table="${nextTable.tableNumber}">
          <div class="rr-schedule-hero-main">
            <div class="rr-btn-group">
              ${renderStatusBadge({
                label: nextTable.isReady ? "Ready to harvest now" : "Next harvest up",
                tone: nextTable.isReady ? "warning" : "accent",
                dotClass: heroStatusInfo.dotClass,
                data: { "live-role": "status-badge" },
              })}
              <span class="rr-table-code">T${nextTable.tableNumber}</span>
              <strong>Table ${nextTable.tableNumber}</strong>
            </div>
            ${renderTimerDisplay({
              text: getTableCountdownText(nextTable),
              size: "hero",
              stateClass: heroStatusInfo.timerClass,
              data: { "live-role": "countdown" },
            })}
            <div class="rr-schedule-hero-meta rr-tabular">
              <span data-live-role="ready-line">${escapeHtml(buildTableReadyLineText(nextTable, warningThresholdSeconds))}</span>
              <span>${escapeHtml(buildTableCycleSummaryText(nextTable, roomState.formulaMode))}</span>
              <span>${escapeHtml(heroPayoutText)}</span>
            </div>
          </div>
          <div class="rr-btn-group">
            ${renderButton({
              label: nextTable.isReady ? "Harvest now" : "Harvest early",
              variant: nextTable.isReady ? "ready" : "primary",
              icon: "check",
              data: { action: "harvest-table", table: nextTable.tableNumber, "live-role": "harvest-btn" },
            })}
            ${renderButton({
              label: "Stop timer",
              variant: "secondary",
              icon: "stop",
              data: { action: "stop-table", table: nextTable.tableNumber },
            })}
          </div>
        </section>
      `;
    }

    const queueRowsHtml = orderedTables
      .map((tableLive, index) => {
        const statusInfo = getTableStatusPresentation(tableLive, warningThresholdSeconds);
        const isSpotlightNext =
          nextTable && tableLive.tableNumber === nextTable.tableNumber && !tableLive.isReady;
        const rowClass = tableLive.isReady
          ? "is-ready"
          : isSpotlightNext
            ? "is-next"
            : !tableLive.isRunning
              ? tableLive.status === "empty"
                ? "is-empty"
                : "is-idle"
              : "";

        return `
          <article class="rr-schedule-row ${rowClass}" data-live-table="${tableLive.tableNumber}">
            <div class="rr-schedule-time-col">
              ${renderTimerDisplay({
                text: getTableCountdownText(tableLive),
                size: "compact",
                stateClass: statusInfo.timerClass,
                data: { "live-role": "countdown" },
              })}
              <span class="rr-schedule-eta" data-live-role="ready-line">${escapeHtml(buildTableReadyLineText(tableLive, warningThresholdSeconds))}</span>
            </div>

            <div class="rr-schedule-info-col">
              <div class="rr-schedule-info-top">
                <span class="rr-table-code">T${tableLive.tableNumber}</span>
                <strong>Table ${tableLive.tableNumber}</strong>
                ${renderStatusBadge({
                  label: isSpotlightNext && index === 0 ? "Next up" : statusInfo.label,
                  tone: statusInfo.badgeTone,
                  dotClass: statusInfo.dotClass,
                  data: { "live-role": "status-badge" },
                })}
                <span class="rr-text-xs rr-muted rr-tabular">
                  ${tableLive.profit.totalBushCount}/${MAX_BUSHES_PER_TABLE} bushes ·
                  ${tableLive.profit.totalBushCount > 0 ? `${formatDollars(tableLive.profit.averageHarvestDollars)} avg` : "Payout unset"}
                </span>
              </div>
              ${renderProgressBar({
                percent: tableLive.progressPercent,
                toneClass: statusInfo.progressClass,
                size: "sm",
                ariaLabel: `Table ${tableLive.tableNumber} progress`,
                data: { "live-role": "progress-track" },
              })}
            </div>

            <div class="rr-schedule-actions-col">
              ${
                tableLive.isReady
                  ? renderButton({
                      label: "Harvest now",
                      variant: "ready",
                      size: "sm",
                      data: { action: "harvest-table", table: tableLive.tableNumber, "live-role": "harvest-btn" },
                    })
                  : tableLive.isRunning
                    ? renderButton({
                        label: "Stop",
                        variant: "secondary",
                        size: "sm",
                        data: { action: "stop-table", table: tableLive.tableNumber },
                      }) +
                      renderButton({
                        label: "Harvest",
                        variant: "ghost",
                        size: "sm",
                        data: { action: "harvest-table", table: tableLive.tableNumber },
                      })
                    : renderButton({
                        label: "Start",
                        variant: "primary",
                        size: "sm",
                        data: { action: "start-table", table: tableLive.tableNumber },
                      })
              }
            </div>
          </article>
        `;
      })
      .join("");

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Harvest Schedule</h1>
          <p class="rr-page-subtitle">
            Chronological harvest queue ordered by expected completion time, with live countdowns and direct actions.
          </p>
        </div>
        ${buildBulkRoomActionsHtml(snapshot)}
      </header>

      ${heroSectionHtml}

      <section class="rr-section">
        <div class="rr-section-header">
          <h2 class="rr-section-title">All tables in completion order</h2>
          <span class="rr-section-desc rr-tabular">${activeTables.length} active · ${orderedTables.length - activeTables.length} idle</span>
        </div>
        <div class="rr-schedule-list">
          ${queueRowsHtml}
        </div>
      </section>
    `;
  }

  /* ========================================================================
     View 4: Analytics (Honest Estimates vs Logged Actuals)
     ======================================================================== */

  function renderRecentHarvestSvgChart(recentHarvests) {
    if (!recentHarvests || recentHarvests.length < 2) {
      return renderEmptyState({
        icon: "analytics",
        title: "Not enough harvest history for a timeline chart",
        description:
          "Log at least 2 harvests to visualize payout trends over time. No synthetic or placeholder bars are fabricated.",
        compact: true,
      });
    }

    const chronologicalEntries = [...recentHarvests].reverse();
    const maxPayout = Math.max(1, ...chronologicalEntries.map((entry) => entry.estimatedPayout || 0));
    const chartWidth = 640;
    const chartHeight = 160;
    const paddingTop = 18;
    const paddingBottom = 28;
    const usableHeight = chartHeight - paddingTop - paddingBottom;
    const slotWidth = chartWidth / chronologicalEntries.length;
    const barWidth = Math.max(16, Math.min(48, slotWidth - 14));

    const barsSvg = chronologicalEntries
      .map((entry, index) => {
        const value = entry.estimatedPayout || 0;
        const heightRatio = value / maxPayout;
        const barHeight = Math.max(4, Math.round(heightRatio * usableHeight));
        const xPos = Math.round(index * slotWidth + (slotWidth - barWidth) / 2);
        const yPos = paddingTop + usableHeight - barHeight;
        const centerX = xPos + barWidth / 2;
        return `
          <g>
            <rect x="${xPos}" y="${yPos}" width="${barWidth}" height="${barHeight}" rx="3" fill="#F0F6FC" opacity="0.92">
              <title>Table ${entry.tableNumber}: ${escapeHtml(formatDollars(value))} at ${escapeHtml(formatClockTimeOfDay(entry.harvestedAtMs))}</title>
            </rect>
            <text x="${centerX}" y="${chartHeight - 10}" text-anchor="middle" fill="#8B949E" font-size="11">T${entry.tableNumber}</text>
            <text x="${centerX}" y="${Math.max(12, yPos - 5)}" text-anchor="middle" fill="#F0F6FC" font-size="10">${escapeHtml(formatDollars(value))}</text>
          </g>
        `;
      })
      .join("");

    return `
      <div class="rr-svg-chart-wrap">
        <svg viewBox="0 0 ${chartWidth} ${chartHeight}" width="100%" height="160" role="img" aria-label="Logged recent harvest payouts bar chart">
          <line x1="0" y1="${paddingTop + usableHeight}" x2="${chartWidth}" y2="${paddingTop + usableHeight}" stroke="#30363D" stroke-width="1" />
          ${barsSvg}
        </svg>
      </div>
    `;
  }

  function renderAnalyticsView(snapshot) {
    const { roomState, tablesLive, roomMetrics } = snapshot;
    const averageLoggedPayout =
      roomMetrics.totalHarvestCount > 0
        ? Math.round(roomMetrics.estimatedCumulativeEarnings / roomMetrics.totalHarvestCount)
        : null;

    const maxHourlyTable = Math.max(
      0,
      ...tablesLive.map((table) => table.profit.averageHourlyDollars)
    );
    const maxLoggedTable = Math.max(
      0,
      ...tablesLive.map((table) => table.estimatedCumulativeEarnings)
    );

    const projectedHourlyChartHtml =
      maxHourlyTable <= 0
        ? renderEmptyState({
            icon: "grow-room",
            title: "No bushes configured yet",
            description:
              "Add Green, Purple, or Gold bushes to your grow tables to compare projected hourly output per bench.",
            compact: true,
            actionsHtml: renderButton({
              label: "Configure bushes",
              variant: "secondary",
              size: "sm",
              data: { action: "navigate-view", view: "grow-room" },
            }),
          })
        : `<div class="rr-chart-bars">
            ${tablesLive
              .map((tableLive) => {
                const widthPercent =
                  maxHourlyTable > 0
                    ? Math.round((tableLive.profit.averageHourlyDollars / maxHourlyTable) * 100)
                    : 0;
                return `
                  <div class="rr-chart-row">
                    <span class="rr-chart-label">Table ${tableLive.tableNumber}</span>
                    <div class="rr-chart-track">
                      <div class="rr-chart-fill" style="width: ${widthPercent}%"></div>
                    </div>
                    <span class="rr-chart-value">${escapeHtml(formatDollars(tableLive.profit.averageHourlyDollars))}/hr</span>
                  </div>
                `;
              })
              .join("")}
          </div>`;

    const loggedEarningsChartHtml =
      roomMetrics.totalHarvestCount === 0 || maxLoggedTable <= 0
        ? renderEmptyState({
            icon: "analytics",
            title: "No logged season earnings yet",
            description:
              "Logged earnings only increase when you click Harvest on a table. Values stay at $0 until real harvests are recorded.",
            compact: true,
          })
        : `<div class="rr-chart-bars">
            ${tablesLive
              .map((tableLive) => {
                const widthPercent =
                  maxLoggedTable > 0
                    ? Math.round((tableLive.estimatedCumulativeEarnings / maxLoggedTable) * 100)
                    : 0;
                return `
                  <div class="rr-chart-row">
                    <span class="rr-chart-label">Table ${tableLive.tableNumber}</span>
                    <div class="rr-chart-track">
                      <div class="rr-chart-fill is-logged" style="width: ${widthPercent}%"></div>
                    </div>
                    <span class="rr-chart-value">${escapeHtml(formatDollars(tableLive.estimatedCumulativeEarnings))}</span>
                  </div>
                `;
              })
              .join("")}
          </div>`;

    const tableBreakdownRowsHtml = tablesLive
      .map(
        (tableLive) => `
          <tr>
            <td><strong>Table ${tableLive.tableNumber}</strong></td>
            <td class="is-num">${tableLive.profit.totalBushCount} / ${MAX_BUSHES_PER_TABLE}</td>
            <td class="is-num">${escapeHtml(formatDurationShort(tableLive.cycleSeconds))}</td>
            <td class="is-num">${escapeHtml(formatDollars(tableLive.profit.averageHarvestDollars))}</td>
            <td class="is-num">${escapeHtml(formatDollars(tableLive.profit.averageHourlyDollars))}/hr</td>
            <td class="is-num">${escapeHtml(formatDollars(tableLive.profit.projectedDailyDollars))}/day</td>
            <td class="is-num">${tableLive.totalHarvestCount}</td>
            <td class="is-num">${escapeHtml(formatDollars(tableLive.estimatedCumulativeEarnings))}</td>
          </tr>
        `
      )
      .join("");

    const harvestHistoryBodyHtml =
      roomState.recentHarvests.length === 0
        ? renderEmptyState({
            icon: "schedule",
            title: "Harvest history is empty",
            description:
              "Your 12 most recent harvests will appear here with table number, timestamp, and payout.",
            compact: true,
          })
        : `
          <div class="rr-data-table-wrap">
            <table class="rr-data-table">
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Logged time</th>
                  <th>Logged by</th>
                  <th class="is-num">Estimated payout</th>
                </tr>
              </thead>
              <tbody>
                ${roomState.recentHarvests
                  .map(
                    (entry) => `
                      <tr>
                        <td><strong>Table ${entry.tableNumber}</strong></td>
                        <td>${escapeHtml(new Date(entry.harvestedAtMs).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</td>
                        <td>${escapeHtml(entry.harvestedByName || "Local browser")}</td>
                        <td class="is-num">${entry.estimatedPayout > 0 ? escapeHtml(formatDollars(entry.estimatedPayout)) : "Bushes unset"}</td>
                      </tr>
                    `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `;

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Analytics</h1>
          <p class="rr-page-subtitle">
            Compare projected hourly and 24-hour continuous rates against your actual logged season harvests.
          </p>
        </div>
        <div class="rr-page-actions">
          ${renderStatusBadge({
            label: `Notoriety +${roomState.notorietyBonusPercent}%`,
            tone: "info",
          })}
          ${renderStatusBadge({
            label: roomState.formulaMode === "speed_multiplier" ? "Speed multiplier" : "Time reduction",
            tone: "neutral",
          })}
        </div>
      </header>

      ${renderCallout({
        tone: "info",
        title: "Projected vs. Logged:",
        message:
          "Hourly and 24-hour daily figures are live projections based on your current bush rarities, boosters, and notoriety bonus. Logged season earnings only count recorded harvests.",
      })}

      <div class="rr-kpi-grid">
        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Projected hourly</span>
            ${renderStatusBadge({ label: "Estimate", tone: "info" })}
          </div>
          <div class="rr-kpi-value rr-tabular">${escapeHtml(formatDollars(roomMetrics.combinedHourlyDollars))}/hr</div>
          <div class="rr-kpi-meta rr-tabular">Active benches only: ${escapeHtml(formatDollars(roomMetrics.activeHourlyDollars))}/hr</div>
        </article>

        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Projected 24h daily</span>
            ${renderStatusBadge({ label: "Estimate", tone: "info" })}
          </div>
          <div class="rr-kpi-value rr-tabular">${escapeHtml(formatDollars(roomMetrics.projectedDailyDollars))}</div>
          <div class="rr-kpi-meta">Continuous 24h theoretical output</div>
        </article>

        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Logged season earnings</span>
            ${renderStatusBadge({ label: "Actual", tone: "success" })}
          </div>
          <div class="rr-kpi-value rr-tabular">${escapeHtml(formatDollars(roomMetrics.estimatedCumulativeEarnings))}</div>
          <div class="rr-kpi-meta">Recorded from harvested cycles</div>
        </article>

        <article class="rr-kpi-card">
          <div class="rr-kpi-label">
            <span>Total logged harvests</span>
            ${renderStatusBadge({ label: "Actual", tone: "success" })}
          </div>
          <div class="rr-kpi-value rr-tabular">${roomMetrics.totalHarvestCount}</div>
          <div class="rr-kpi-meta rr-tabular">${averageLoggedPayout !== null ? `Avg ${formatDollars(averageLoggedPayout)} per harvest` : "No harvests logged yet"}</div>
        </article>
      </div>

      <div class="rr-analytics-grid">
        ${renderCard({
          title: "Projected hourly rate by table",
          subtitle: "Derived from current bushes, boosters, and notoriety bonus",
          bodyHtml: projectedHourlyChartHtml,
        })}

        ${renderCard({
          title: "Logged season earnings by table",
          subtitle: "Cumulative actuals recorded on each bench",
          bodyHtml: loggedEarningsChartHtml,
        })}
      </div>

      ${renderCard({
        title: "Recent harvest payout timeline",
        subtitle: "Up to 12 most recently logged harvests",
        bodyHtml: renderRecentHarvestSvgChart(roomState.recentHarvests),
      })}

      ${renderCard({
        title: "Per-table performance breakdown",
        subtitle: "Side-by-side projected rates and logged season totals",
        bodyHtml: `
          <div class="rr-data-table-wrap">
            <table class="rr-data-table">
              <thead>
                <tr>
                  <th>Table</th>
                  <th class="is-num">Bushes</th>
                  <th class="is-num">Cycle</th>
                  <th class="is-num">Est. / harvest</th>
                  <th class="is-num">Est. / hour</th>
                  <th class="is-num">Est. / 24h</th>
                  <th class="is-num">Logged harvests</th>
                  <th class="is-num">Logged earnings</th>
                </tr>
              </thead>
              <tbody>${tableBreakdownRowsHtml}</tbody>
            </table>
          </div>
        `,
      })}

      ${renderCard({
        title: "Harvest history log",
        subtitle: `${roomState.recentHarvests.length} recent record${roomState.recentHarvests.length === 1 ? "" : "s"} retained`,
        bodyHtml: harvestHistoryBodyHtml,
      })}
    `;
  }

  /* ========================================================================
     View 5: Screenshot Synchronization (Guided 6-Step Local Workflow)
     ======================================================================== */

  function renderScreenshotSyncView(snapshot) {
    const { tablesLive, screenshot } = snapshot;
    const targetTable =
      tablesLive.find((table) => table.tableNumber === screenshot.targetTableNumber) || tablesLive[0];

    const tableOptions = tablesLive.map((table) => ({
      value: String(table.tableNumber),
      label: `Table ${table.tableNumber} (${formatDurationShort(table.cycleSeconds)} cycle)`,
    }));

    const parsedManualSeconds = parseMinutesOrClockInput(screenshot.manualTimeText);
    const hasManualInputError =
      Boolean(screenshot.manualTimeText.trim()) && parsedManualSeconds === null;

    const currentTimerSummary = targetTable
      ? targetTable.isReady
        ? "READY (awaiting harvest)"
        : targetTable.isRunning
          ? `Running · ${formatClockCountdown(targetTable.remainingSeconds)} left`
          : "Stopped / Idle"
      : "—";

    const newTimerSummary = parsedManualSeconds
      ? formatClockCountdown(parsedManualSeconds)
      : "Not set";

    const projectedReadyAtText = parsedManualSeconds
      ? formatClockTimeOfDay(Date.now() + parsedManualSeconds * 1000)
      : "—";

    const statusCalloutHtml = screenshot.statusMessage
      ? renderCallout({
          tone:
            screenshot.statusTone === "error"
              ? "error"
              : screenshot.statusTone === "warning"
                ? "warning"
                : screenshot.statusTone === "success"
                  ? "success"
                  : "info",
          message: screenshot.statusMessage,
        })
      : renderCallout({
          tone: "info",
          message:
            "Select a target table, then paste (Ctrl+V), drop, or upload a screenshot of your in-game Grow Table.",
        });

    const leftColumnHtml = renderCard({
      title: "1–4. Capture, crop & scan progress bar",
      subtitle: "Runs 100% locally in your browser canvas — screenshots are never uploaded",
      bodyHtml: `
        <div class="rr-form-grid rr-form-grid--2">
          ${renderSelectField({
            id: "screenshotTargetTableSelect",
            label: "Step 1 · Target grow table",
            options: tableOptions,
            selectedValue: String(targetTable ? targetTable.tableNumber : 1),
            data: { action: "screenshot-target-change" },
          })}
          <div class="rr-field">
            <span class="rr-field-label">Step 2 · Load screenshot</span>
            <div class="rr-btn-group">
              ${renderButton({
                label: "Paste (Ctrl+V)",
                variant: "secondary",
                icon: "clipboard",
                data: { action: "paste-screenshot" },
              })}
              <label class="rr-btn rr-btn--secondary" for="screenshotFileInput">
                ${renderIconSvg("upload", 15)}
                <span>Upload / Photo</span>
                <input
                  type="file"
                  id="screenshotFileInput"
                  class="sr-only"
                  accept="image/*"
                  capture="environment"
                />
              </label>
            </div>
          </div>
        </div>

        <div class="rr-dropzone${screenshot.hasImage ? " has-image" : ""}" id="screenshotDropzone">
          ${
            screenshot.hasImage
              ? `
                <div class="rr-canvas-stage">
                  <canvas
                    id="screenshotPreviewCanvas"
                    class="rr-sync-canvas"
                    aria-label="Screenshot preview canvas. Drag to crop a single grow progress bar."
                  ></canvas>
                  <span class="rr-text-xs rr-muted">
                    Step 3 (Optional): Drag across the image to crop a single white grow bar if plants are staggered.
                  </span>
                </div>
              `
              : `
                <span class="rr-empty-icon">${renderIconSvg("screenshot-sync", 20)}</span>
                <strong class="rr-empty-title">Drop a Grow Table screenshot here or press Ctrl+V</strong>
                <p class="rr-empty-desc">
                  After taking a screenshot (Win+Shift+S), press Ctrl+V anywhere on this page, drag-and-drop an image, or upload a photo.
                </p>
              `
          }
        </div>

        <div class="rr-form-actions">
          ${renderButton({
            label: "Step 4 · Detect progress bar",
            variant: "primary",
            disabled: !screenshot.hasImage,
            data: { action: "scan-screenshot" },
          })}
          ${renderButton({
            label: "Reset crop",
            variant: "secondary",
            disabled: !screenshot.hasImage || !screenshot.cropBoxNormalized,
            data: { action: "reset-screenshot-crop" },
          })}
          ${renderButton({
            label: "Clear image",
            variant: "ghost",
            disabled: !screenshot.hasImage,
            data: { action: "clear-screenshot" },
          })}
        </div>
      `,
    });

    const rightColumnHtml = renderCard({
      title: "5–6. Review detection & confirm sync",
      subtitle: "Nothing overwrites a table timer until you explicitly confirm below",
      bodyHtml: `
        <div class="rr-sync-metrics-row">
          <div class="rr-sync-metric-box">
            <span class="rr-field-label">Detected growth</span>
            <strong class="rr-timer rr-timer--compact rr-tabular">${
              screenshot.medianGrowthPercent !== null ? `${screenshot.medianGrowthPercent}%` : "—"
            }</strong>
          </div>
          <div class="rr-sync-metric-box">
            <span class="rr-field-label">Progress bars found</span>
            <strong class="rr-timer rr-timer--compact rr-tabular">${screenshot.detectedBars.length}</strong>
          </div>
        </div>

        ${statusCalloutHtml}

        <form id="screenshotConfirmSyncForm" class="rr-sync-confirm-box" novalidate>
          ${renderTextField({
            id: "screenshotManualTimeInput",
            label: "Step 5 · Remaining time (detected or manual override)",
            value: screenshot.manualTimeText || "",
            placeholder: "e.g. 24:30, 1:05:00, or 18.5",
            hint: "Accepts MM:SS, HH:MM:SS, or decimal minutes (up to 1440m).",
            error: hasManualInputError ? "Enter a valid positive duration like 24:30 or 18." : "",
            data: { role: "screenshot-manual-time" },
          })}

          <div class="rr-sync-diff-list">
            <div class="rr-sync-diff-row">
              <span>Target table</span>
              <strong>Table ${targetTable ? targetTable.tableNumber : 1}</strong>
            </div>
            <div class="rr-sync-diff-row">
              <span>Current timer state</span>
              <strong>${escapeHtml(currentTimerSummary)}</strong>
            </div>
            <div class="rr-sync-diff-row">
              <span>New remaining time</span>
              <strong>${escapeHtml(newTimerSummary)}</strong>
            </div>
            <div class="rr-sync-diff-row">
              <span>New ready ETA</span>
              <strong>${escapeHtml(projectedReadyAtText)}</strong>
            </div>
          </div>

          ${renderButton({
            label: `Step 6 · Confirm & sync Table ${targetTable ? targetTable.tableNumber : 1}`,
            type: "submit",
            variant: "primary",
            block: true,
            disabled: !parsedManualSeconds,
            icon: "check",
          })}
        </form>
      `,
    });

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Screenshot Synchronization</h1>
          <p class="rr-page-subtitle">
            Measure ROB RUN grow progress bars locally in your browser to sync any table timer without guessing.
          </p>
        </div>
        <div class="rr-page-actions">
          ${renderStatusBadge({
            label: "100% local processing · zero uploads",
            tone: "success",
            dotClass: "is-connected",
          })}
        </div>
      </header>

      ${renderStepper(SCREENSHOT_WORKFLOW_STEPS, screenshot.currentStep)}

      <div class="rr-sync-layout">
        <div class="rr-sync-column">${leftColumnHtml}</div>
        <div class="rr-sync-column">${rightColumnHtml}</div>
      </div>
    `;
  }

  /* ========================================================================
     View 6: Discord Integrations (5 Distinct Sections A–E)
     ======================================================================== */

  function buildGuildTargetOptions(discordTargets, selectedChannelId) {
    const channels = discordTargets.channels || [];
    const channelOptions =
      channels.length === 0
        ? [{ value: "", label: "No writable Discord channels found" }]
        : channels.map((channel) => ({
            value: String(channel.channelId),
            label: `#${channel.channelName} (${channel.guildName})`,
            data: { "guild-id": String(channel.guildId) },
          }));

    const effectiveChannel =
      channels.find((ch) => String(ch.channelId) === String(selectedChannelId)) || channels[0] || null;
    const activeGuildId = effectiveChannel ? String(effectiveChannel.guildId) : null;

    const guildMembers = (discordTargets.members || []).filter(
      (member) => !activeGuildId || String(member.guildId) === activeGuildId
    );
    const guildRoles = (discordTargets.roles || []).filter(
      (role) => !activeGuildId || String(role.guildId) === activeGuildId
    );

    const memberOptions = [
      {
        value: "",
        label: discordTargets.membersIntentEnabled
          ? "No specific person"
          : "No specific person (enable Server Members Intent for dropdown)",
      },
      ...guildMembers.map((member) => {
        const handleSuffix =
          member.username && member.username.toLowerCase() !== member.displayName.toLowerCase()
            ? ` (@${member.username})`
            : "";
        return {
          value: String(member.userId),
          label: `${member.displayName}${handleSuffix}`,
        };
      }),
    ];

    const roleOptions = [
      { value: "", label: "None (person or channel alert only)" },
      ...guildRoles.map((role) => ({
        value: String(role.roleId),
        label: `@${role.roleName}`,
      })),
    ];

    const showManualUserIdInput = true;
    return {
      effectiveChannelId: effectiveChannel ? String(effectiveChannel.channelId) : "",
      channelOptions,
      memberOptions,
      roleOptions,
      showManualUserIdInput,
    };
  }

  function renderIntegrationsView(snapshot, uiState) {
    const { railway } = snapshot;
    const connectionUi = getConnectionStatusPresentation(railway);
    const drafts = uiState.discordDrafts;
    const isConnecting = railway.status === "connecting";

    const apiUrlValue = drafts.apiUrl !== null ? drafts.apiUrl : railway.config.apiUrl || "";
    const passcodeValue =
      drafts.passcode !== null ? drafts.passcode : railway.config.passcodeValue || "";
    const actorNameValue =
      drafts.actorName !== null ? drafts.actorName : railway.config.actorName || "";

    /* Section A: Connection Status */
    const sectionAHtml = `
      <section class="rr-integration-section" aria-label="Connection status">
        <div class="rr-connection-banner ${connectionUi.bannerClass}">
          <div class="rr-card-header-group">
            <div class="rr-btn-group">
              ${isConnecting ? renderSpinner(true) : ""}
              ${renderStatusBadge({
                label: connectionUi.label,
                tone: connectionUi.badgeTone,
                dotClass: connectionUi.dotClass,
              })}
              <span class="rr-text-xs rr-muted">Section A · Live Connection Status</span>
            </div>
            <p class="rr-card-subtitle">
              ${
                railway.isConnected
                  ? "Discord bot is syncing your grow room 24/7 even when this browser tab is closed."
                  : railway.status === "failed"
                    ? `Last error: ${escapeHtml(railway.lastError || "Unable to reach Railway server.")}`
                    : railway.status === "authenticated_no_farm"
                      ? "Authenticated with Railway. Create a Discord farm in Section E to enable 24/7 sync."
                      : "Running locally in your browser. Configure your Railway bot below for 24/7 Discord pings."
              }
            </p>
          </div>
          <div class="rr-btn-group">
            ${
              railway.isConnected
                ? renderButton({
                    label: railway.isSyncInFlight ? "Sending..." : "Test Discord notification",
                    variant: "primary",
                    size: "sm",
                    icon: "notifications",
                    disabled: railway.isSyncInFlight,
                    data: { action: "railway-test-notification" },
                  })
                : ""
            }
            ${
              railway.isConnected
                ? renderButton({
                    label: railway.isSyncInFlight ? "Syncing..." : "Refresh now",
                    variant: "secondary",
                    size: "sm",
                    icon: "refresh",
                    disabled: railway.isSyncInFlight,
                    data: { action: "railway-refresh" },
                  })
                : ""
            }
            ${
              railway.isAuthenticated
                ? renderButton({
                    label: "Disconnect",
                    variant: "danger",
                    size: "sm",
                    data: { action: "railway-disconnect" },
                  })
                : ""
            }
          </div>
        </div>
        <div class="rr-card-body">
          <div class="rr-connection-meta-grid">
            <div class="rr-sync-metric-box">
              <span class="rr-field-label">Sync mode</span>
              <strong>${railway.isConnected ? "Railway 24/7 Bot" : "Local Browser Only"}</strong>
            </div>
            <div class="rr-sync-metric-box">
              <span class="rr-field-label">Active Discord farm</span>
              <strong>${escapeHtml(railway.activeFarmName || "None linked")}</strong>
            </div>
            <div class="rr-sync-metric-box">
              <span class="rr-field-label">Saved ping target</span>
              <strong>${escapeHtml(
                !railway.isConnected
                  ? "None"
                  : (() => {
                      const savedChannel = (railway.discordTargets.channels || []).find(
                        (ch) => String(ch.channelId) === String(railway.currentFarmMeta.channelId || "")
                      );
                      const channelLabel = savedChannel ? `#${savedChannel.channelName}` : "Channel";
                      if (railway.currentFarmMeta.farmMode === "crew" && railway.currentFarmMeta.pingRoleId) {
                        const savedRole = (railway.discordTargets.roles || []).find(
                          (r) => String(r.roleId) === String(railway.currentFarmMeta.pingRoleId)
                        );
                        return `${channelLabel} · ${savedRole ? `@${savedRole.roleName}` : `Role ${railway.currentFarmMeta.pingRoleId}`}`;
                      }
                      if (railway.currentFarmMeta.ownerUserId) {
                        const savedMember = (railway.discordTargets.members || []).find(
                          (m) => String(m.userId) === String(railway.currentFarmMeta.ownerUserId)
                        );
                        return `${channelLabel} · ${savedMember ? `@${savedMember.displayName}` : `User ${railway.currentFarmMeta.ownerUserId}`}`;
                      }
                      return `${channelLabel} · No @ping (channel only)`;
                    })()
              )}</strong>
            </div>
            <div class="rr-sync-metric-box">
              <span class="rr-field-label">Last synced</span>
              <strong class="rr-tabular">${railway.lastSyncedAtMs ? escapeHtml(formatClockTimeOfDay(railway.lastSyncedAtMs)) : "Never"}</strong>
            </div>
          </div>
          ${
            railway.feedbackMessage
              ? renderCallout({
                  tone:
                    railway.feedbackTone === "error"
                      ? "error"
                      : railway.feedbackTone === "warning"
                        ? "warning"
                        : railway.feedbackTone === "success"
                          ? "success"
                          : "info",
                  message: railway.feedbackMessage,
                })
              : ""
          }
        </div>
      </section>
    `;

    /* Section B: Railway Configuration */
    const sectionBHtml = renderCard({
      title: "Section B · Railway Bot Configuration",
      subtitle: "Credentials are stored locally in your browser and masked by default",
      bodyHtml: `
        <form id="railwayConfigForm" class="rr-form-grid" novalidate>
          ${renderTextField({
            id: "railwayApiUrlInput",
            label: "Railway public URL",
            value: apiUrlValue,
            inputMode: "url",
            placeholder: "https://your-bot.up.railway.app",
            hint: "Use your public .up.railway.app domain (not .railway.internal).",
            data: { "draft-field": "apiUrl" },
          })}

          <div class="rr-form-grid rr-form-grid--2">
            ${renderSecretField({
              id: "railwayPasscodeInput",
              label: "Squad passcode (WEB_SYNC_PASSCODE)",
              value: passcodeValue,
              isRevealed: Boolean(uiState.secretVisibility.railwayPasscode),
              secretKey: "railwayPasscode",
              placeholder: "Enter WEB_SYNC_PASSCODE",
              hint: "Never logged to browser console.",
              data: { "draft-field": "passcode" },
            })}

            ${renderTextField({
              id: "railwayActorNameInput",
              label: "Your display name (for Discord logs)",
              value: actorNameValue,
              placeholder: "Web Dashboard",
              maxLength: 32,
              hint: "Shown in Discord harvest & sync activity logs.",
              data: { "draft-field": "actorName" },
            })}
          </div>

          <div class="rr-form-actions">
            ${renderButton({
              label: isConnecting
                ? "Connecting..."
                : railway.isAuthenticated
                  ? "Reconnect to Railway"
                  : "Connect to Railway",
              type: "submit",
              variant: "primary",
              disabled: isConnecting,
            })}
          </div>
        </form>
      `,
    });

    /* Section C: Farm Sync */
    const farmOptions = railway.availableFarms.map((farm) => ({
      value: String(farm.farmId),
      label: `${farm.farmName} (${farm.tableCount} table${farm.tableCount === 1 ? "" : "s"})`,
    }));

    const sectionCHtml = renderCard({
      title: "Section C · Farm Sync Selection",
      subtitle: "Choose which Discord farm this browser dashboard controls",
      bodyHtml: !railway.isAuthenticated
        ? renderEmptyState({
            icon: "integrations",
            title: "Connect to Railway to select a farm",
            description:
              "Once connected in Section B, your synced Discord farms appear here for instant switching.",
            compact: true,
          })
        : railway.availableFarms.length === 0
          ? renderCallout({
              tone: "warning",
              message:
                "No Discord farms exist on this Railway instance yet. Create your first farm in Section E below.",
            })
          : `
            <div class="rr-form-grid rr-form-grid--2">
              ${renderSelectField({
                id: "railwayFarmSelect",
                label: "Active synced Discord farm",
                options: farmOptions,
                selectedValue:
                  railway.config.farmId !== null ? String(railway.config.farmId) : "",
                data: { action: "select-railway-farm" },
              })}
              <div class="rr-field">
                <span class="rr-field-label">Manual state sync</span>
                <div class="rr-btn-group">
                  ${renderButton({
                    label: "Refresh farm state",
                    variant: "secondary",
                    icon: "refresh",
                    disabled: railway.isSyncInFlight,
                    data: { action: "railway-refresh" },
                  })}
                  ${renderButton({
                    label: "Reload Discord channels",
                    variant: "ghost",
                    data: { action: "load-discord-targets" },
                  })}
                </div>
              </div>
            </div>
          `,
    });

    /* Section D: Person, Channel & Role Assignment */
    const assignChannelSelection =
      drafts.assignChannelId !== null
        ? drafts.assignChannelId
        : railway.currentFarmMeta.channelId || "";
    const assignTargets = buildGuildTargetOptions(railway.discordTargets, assignChannelSelection);

    const existingOwnerId = railway.currentFarmMeta.ownerUserId || "";
    const ownerInMemberList = assignTargets.memberOptions.some(
      (opt) => opt.value && opt.value === String(existingOwnerId)
    );
    const assignMemberSelection =
      drafts.assignMemberId !== null
        ? drafts.assignMemberId
        : ownerInMemberList
          ? String(existingOwnerId)
          : "";
    const assignManualUserIdValue =
      drafts.assignManualUserId !== null
        ? drafts.assignManualUserId
        : !ownerInMemberList && existingOwnerId
          ? String(existingOwnerId)
          : "";
    const assignRoleSelection =
      drafts.assignRoleId !== null
        ? drafts.assignRoleId
        : !existingOwnerId && railway.currentFarmMeta.pingRoleId
          ? String(railway.currentFarmMeta.pingRoleId)
          : "";

    const sectionDHtml = renderCard({
      title: "Section D · Person, Channel & Role Assignment",
      subtitle: "Configure which Discord text channel and @member or @role receives alerts for the active farm",
      bodyHtml: !railway.isConnected
        ? renderEmptyState({
            icon: "notifications",
            title: "No active synced farm selected",
            description:
              "Connect to Railway and link a farm first to assign its Discord alert channel, person, or crew role.",
            compact: true,
          })
        : `
          <form id="railwayAssignTargetForm" class="rr-form-grid" novalidate>
            ${renderSelectField({
              id: "assignDiscordChannelSelect",
              label: "Discord text channel for alerts",
              options: assignTargets.channelOptions,
              selectedValue: assignTargets.effectiveChannelId,
              required: true,
              data: { "draft-field": "assignChannelId" },
            })}

            ${renderSelectField({
              id: "assignDiscordMemberSelect",
              label: "Assigned person to ping (@member)",
              options: assignTargets.memberOptions,
              selectedValue: assignMemberSelection,
              data: { "draft-field": "assignMemberId" },
            })}

            ${
              assignTargets.showManualUserIdInput
                ? renderTextField({
                    id: "assignDiscordManualUserIdInput",
                    label: "Or paste Discord User ID",
                    value: assignManualUserIdValue,
                    inputMode: "numeric",
                    placeholder: "e.g. 123456789012345678",
                    hint: "Paste a Discord User ID if the person is not listed in the dropdown above.",
                    data: { "draft-field": "assignManualUserId" },
                  })
                : ""
            }

            ${renderSelectField({
              id: "assignDiscordRoleSelect",
              label: "Or ping a @role instead (Crew mode)",
              options: assignTargets.roleOptions,
              selectedValue: assignRoleSelection,
              hint: "Assigning a specific person clears role selection automatically.",
              data: { "draft-field": "assignRoleId" },
            })}

            <div class="rr-form-actions">
              ${renderButton({
                label: "Save assignment",
                type: "submit",
                variant: "primary",
                disabled: railway.isSyncInFlight,
              })}
              ${renderButton({
                label: railway.isSyncInFlight ? "Sending..." : "Test Discord notification",
                type: "button",
                variant: "secondary",
                icon: "notifications",
                disabled: railway.isSyncInFlight,
                data: { action: "railway-test-notification" },
              })}
            </div>
          </form>
        `,
    });

    /* Section E: Farm Creation */
    const createChannelSelection = drafts.createChannelId !== null ? drafts.createChannelId : "";
    const createTargets = buildGuildTargetOptions(railway.discordTargets, createChannelSelection);

    const sectionEHtml = renderCard({
      title: "Section E · Create New Farm in Discord",
      subtitle: "Create a new 24/7 Discord-linked farm and optionally carry over your local website tables",
      bodyHtml: !railway.isAuthenticated
        ? renderEmptyState({
            icon: "plus",
            title: "Authenticate with Railway to create a farm",
            description:
              "Connect in Section B to list writable Discord channels and spin up a new synced farm.",
            compact: true,
          })
        : `
          <form id="railwayCreateFarmForm" class="rr-form-grid" novalidate>
            ${renderTextField({
              id: "createDiscordFarmNameInput",
              label: "Farm name",
              value: drafts.createFarmName || "",
              placeholder: "e.g. Alex Farm",
              maxLength: 40,
              required: true,
              data: { "draft-field": "createFarmName" },
            })}

            ${renderSelectField({
              id: "createDiscordChannelSelect",
              label: "Discord channel for alerts & dashboard",
              options: createTargets.channelOptions,
              selectedValue: createTargets.effectiveChannelId,
              required: true,
              data: { "draft-field": "createChannelId" },
            })}

            ${renderSelectField({
              id: "createDiscordMemberSelect",
              label: "Assigned person to ping (@member)",
              options: createTargets.memberOptions,
              selectedValue: drafts.createMemberId || "",
              data: { "draft-field": "createMemberId" },
            })}

            ${
              createTargets.showManualUserIdInput
                ? renderTextField({
                    id: "createDiscordManualUserIdInput",
                    label: "Or paste Discord User ID",
                    value: drafts.createManualUserId || "",
                    inputMode: "numeric",
                    placeholder: "e.g. 123456789012345678",
                    data: { "draft-field": "createManualUserId" },
                  })
                : ""
            }

            ${renderSelectField({
              id: "createDiscordRoleSelect",
              label: "Or ping a @role instead (Crew mode)",
              options: createTargets.roleOptions,
              selectedValue: drafts.createRoleId || "",
              data: { "draft-field": "createRoleId" },
            })}

            ${renderCheckboxField({
              id: "createCarryOverTablesCheckbox",
              label: "Carry over my current website tables & timers",
              checked: drafts.carryOverLocalTables !== false,
              data: { "draft-field": "carryOverLocalTables" },
            })}

            <div class="rr-form-actions">
              ${renderButton({
                label: "Create & link to Discord",
                type: "submit",
                variant: "primary",
                disabled: railway.isSyncInFlight,
              })}
            </div>
          </form>
        `,
    });

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Discord Integrations</h1>
          <p class="rr-page-subtitle">
            Connect to your Railway Discord bot for 24/7 harvest pings, synced farm switching, and channel or role assignments.
          </p>
        </div>
      </header>

      <div class="rr-integrations-stack">
        ${sectionAHtml}
        ${sectionBHtml}
        ${sectionCHtml}
        <div class="rr-integration-grid-2">
          ${sectionDHtml}
          ${sectionEHtml}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     View 7: Notifications
     ======================================================================== */

  function renderNotificationsView(snapshot, uiState) {
    const { notifications } = snapshot;

    let permissionBadge = renderStatusBadge({ label: "Not enabled", tone: "neutral" });
    let permissionExplanation =
      "Browser notifications alert you on your desktop for the 1-minute harvest warning and the final harvest notification. Permission is only requested when you click the button.";
    let permissionControlHtml = renderButton({
      label: "Enable browser notifications",
      variant: "primary",
      size: "sm",
      icon: "notifications",
      data: { action: "request-browser-notifications" },
    });

    if (notifications.browserPermission === "granted") {
      permissionBadge = renderStatusBadge({
        label: "Granted",
        tone: "success",
        dotClass: "is-connected",
      });
      permissionExplanation =
        "Desktop alerts are active for this browser tab. Keep the tab open (or connect Railway 24/7 sync for closed-tab Discord pings).";
      permissionControlHtml = renderButton({
        label: "Notifications enabled",
        variant: "secondary",
        size: "sm",
        disabled: true,
      });
    } else if (notifications.browserPermission === "denied") {
      permissionBadge = renderStatusBadge({
        label: "Blocked in browser",
        tone: "error",
        dotClass: "is-error",
      });
      permissionExplanation =
        "Your browser blocked notifications for this site. Click the site lock/info icon in your browser address bar to allow Notifications, then reload.";
      permissionControlHtml = renderButton({
        label: "Blocked by browser",
        variant: "secondary",
        size: "sm",
        disabled: true,
      });
    } else if (notifications.browserPermission === "unsupported") {
      permissionBadge = renderStatusBadge({ label: "Unsupported", tone: "warning" });
      permissionExplanation =
        "This browser does not support the Desktop Notification API. Sound chimes and Discord integrations still work.";
      permissionControlHtml = renderButton({
        label: "Unsupported",
        variant: "secondary",
        size: "sm",
        disabled: true,
      });
    }

    const webhookDraftValue =
      uiState.webhookDraft !== null ? uiState.webhookDraft : notifications.webhookUrlValue || "";

    const testAlarmLabel = notifications.isTestAlarmArmed
      ? `Firing test alarm in ${notifications.testAlarmSecondsLeft}s...`
      : "Test alarm (5s)";

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Notifications</h1>
          <p class="rr-page-subtitle">
            Control the 1-minute harvest warning, final harvest notification, sound chimes, desktop browser permissions, optional webhooks, and alarm testing.
          </p>
        </div>
      </header>

      <div class="rr-settings-stack">
        ${renderCard({
          title: "Local alert preferences",
          subtitle: "Two-stage flow: 1-minute warning to harvest followed by the final harvest notification",
          bodyHtml: `
            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">1-minute harvest warning</span>
                <span class="rr-setting-desc">
                  Send a 1-minute warning to harvest when the last running table has 1 minute or less remaining, followed by the final harvest notification at 00:00.
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderToggleSwitch({
                  label: notifications.warningFiveMinutesEnabled ? "On" : "Off",
                  checked: notifications.warningFiveMinutesEnabled,
                  ariaLabel: "Toggle 1-minute harvest warning",
                  data: { action: "toggle-harvest-warning" },
                })}
              </div>
            </div>

            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Sound chime</span>
                <span class="rr-setting-desc">
                  Play distinct synthesized Web Audio chimes for the 1-minute harvest warning and the final harvest notification.
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderToggleSwitch({
                  label: notifications.soundEnabled ? "On" : "Off",
                  checked: notifications.soundEnabled,
                  ariaLabel: "Toggle sound chime",
                  data: { action: "toggle-sound" },
                })}
              </div>
            </div>

            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <div class="rr-btn-group">
                  <span class="rr-setting-title">Browser desktop notifications</span>
                  ${permissionBadge}
                </div>
                <span class="rr-setting-desc">${escapeHtml(permissionExplanation)}</span>
              </div>
              <div class="rr-setting-control">
                ${permissionControlHtml}
              </div>
            </div>
          `,
        })}

        ${renderCard({
          title: "Optional Discord webhook (Local mode)",
          subtitle: "Tab must stay open for webhook pings — use Discord Integrations for 24/7 closed-tab bot alerts",
          bodyHtml: `
            ${
              notifications.webhookBypassedByRailway
                ? renderCallout({
                    tone: "info",
                    title: "Paused while Railway 24/7 sync is active:",
                    message:
                      "Your connected Railway bot already sends Discord alerts automatically, so duplicate local webhook pings are skipped.",
                  })
                : ""
            }
            <form id="discordWebhookForm" class="rr-form-grid" novalidate>
              ${renderSecretField({
                id: "discordWebhookUrlInput",
                label: "Discord webhook URL",
                value: webhookDraftValue,
                isRevealed: Boolean(uiState.secretVisibility.discordWebhook),
                secretKey: "discordWebhook",
                placeholder: "https://discord.com/api/webhooks/...",
                hint: "Masked by default. Stored locally in your browser and never logged.",
                data: { role: "webhook-input" },
              })}
              <div class="rr-form-actions">
                ${renderButton({
                  label: "Save webhook",
                  type: "submit",
                  variant: "primary",
                  size: "sm",
                })}
                ${renderButton({
                  label: "Clear webhook",
                  variant: "ghost",
                  size: "sm",
                  disabled: !notifications.hasWebhook && !webhookDraftValue,
                  data: { action: "clear-webhook" },
                })}
              </div>
            </form>
          `,
        })}

        ${renderCard({
          title: "Verify alert pipeline",
          subtitle: "Arms a 5-second countdown so you can switch tabs and confirm audio, desktop, and Discord delivery",
          bodyHtml: `
            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Test alarm (5-second delay)</span>
                <span class="rr-setting-desc">
                  Triggers the ready chime (if sound is on), a desktop notification (if granted), and either a live Railway bot ping or your configured local Discord webhook.
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderButton({
                  label: testAlarmLabel,
                  variant: notifications.isTestAlarmArmed ? "ready" : "secondary",
                  icon: "notifications",
                  disabled: notifications.isTestAlarmArmed,
                  data: { action: "trigger-test-alarm" },
                })}
              </div>
            </div>
          `,
        })}
      </div>
    `;
  }

  /* ========================================================================
     View 8: Settings
     ======================================================================== */

  function renderSettingsView(snapshot) {
    const { roomState, roomMetrics, railway, notifications, uiPreferences } = snapshot;
    const connectionUi = getConnectionStatusPresentation(railway);
    const multiplierText = (1 + (roomState.notorietyBonusPercent || 0) / 100).toFixed(2);

    return `
      <header class="rr-page-header">
        <div class="rr-page-header-main">
          <h1 class="rr-page-title">Settings</h1>
          <p class="rr-page-subtitle">
            Manage room layout preferences, booster & notoriety payout formulas, alert defaults, and safe data resets.
          </p>
        </div>
      </header>

      <div class="rr-settings-stack">
        ${renderCard({
          title: "Room configuration & workspace",
          subtitle: "Active benches and desktop shell preferences",
          bodyHtml: `
            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Configured grow benches</span>
                <span class="rr-setting-desc rr-tabular">
                  Currently tracking ${roomMetrics.totalTableCount} of ${MAX_TABLES_PER_ROOM} tables (${roomMetrics.totalBushesPlanted} of ${roomMetrics.maxBushCapacity} bush slots filled).
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderButton({
                  label: roomMetrics.totalTableCount >= MAX_TABLES_PER_ROOM ? "Max 6 tables" : "Add table",
                  variant: "secondary",
                  size: "sm",
                  icon: "plus",
                  disabled: roomMetrics.totalTableCount >= MAX_TABLES_PER_ROOM,
                  data: { action: "add-table" },
                })}
                ${renderButton({
                  label: "Open Grow Room",
                  variant: "ghost",
                  size: "sm",
                  data: { action: "navigate-view", view: "grow-room" },
                })}
              </div>
            </div>

            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Compact desktop sidebar</span>
                <span class="rr-setting-desc">
                  Collapse the left navigation sidebar to icon-only width on desktop screens for extra room width.
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderToggleSwitch({
                  label: uiPreferences.sidebarCollapsed ? "Collapsed" : "Expanded",
                  checked: uiPreferences.sidebarCollapsed,
                  ariaLabel: "Toggle compact desktop sidebar",
                  data: { action: "toggle-sidebar-collapse" },
                })}
              </div>
            </div>
          `,
        })}

        ${renderCard({
          title: "Calculation preferences",
          subtitle: "Shared across Grow Room, Schedule, and Analytics calculations",
          bodyHtml: `
            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Booster formula mode</span>
                <span class="rr-setting-desc">
                  Speed multiplier (ROB RUN default): 60m ÷ (1 + boost%) → 40m at max +50%. Time reduction: 60m × (1 − boost%) → 30m at max +50%.
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderSelectField({
                  id: "settingsFormulaSelect",
                  label: "",
                  options: [
                    { value: "speed_multiplier", label: "Speed multiplier (default · 40m max)" },
                    { value: "time_reduction", label: "Time reduction (30m max)" },
                  ],
                  selectedValue: roomState.formulaMode,
                  data: { action: "select-formula-mode" },
                })}
              </div>
            </div>

            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Notoriety payout bonus (%)</span>
                <span class="rr-setting-desc rr-tabular">
                  Applies a ${multiplierText}× sell multiplier to Green ($4k), Purple ($6k), and Gold ($8k) bag estimates (0–${MAX_NOTORIETY_BONUS_PERCENT}%).
                </span>
              </div>
              <div class="rr-setting-control">
                <form id="settingsNotorietyForm" class="rr-input-group" novalidate>
                  <input
                    type="number"
                    id="settingsNotorietyInput"
                    class="rr-input rr-tabular"
                    min="0"
                    max="${MAX_NOTORIETY_BONUS_PERCENT}"
                    step="1"
                    value="${escapeHtml(roomState.notorietyBonusPercent)}"
                    aria-label="Notoriety payout bonus percentage"
                    style="width: 110px"
                  />
                  ${renderButton({
                    label: "Apply",
                    type: "submit",
                    variant: "primary",
                    size: "sm",
                  })}
                </form>
              </div>
            </div>
          `,
        })}

        ${renderCard({
          title: "Notification & integration shortcuts",
          subtitle: "Quick status overview linked to dedicated management pages",
          bodyHtml: `
            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Alerts & sound</span>
                <span class="rr-setting-desc">
                  1-min harvest warning: ${notifications.warningFiveMinutesEnabled ? "On" : "Off"} · Final harvest alert: On · Sound chime: ${notifications.soundEnabled ? "On" : "Off"} · Desktop alerts: ${escapeHtml(notifications.browserPermission)}
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderButton({
                  label: "Configure notifications",
                  variant: "secondary",
                  size: "sm",
                  data: { action: "navigate-view", view: "notifications" },
                })}
              </div>
            </div>

            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">24/7 Discord bot sync</span>
                <span class="rr-setting-desc">
                  Status: ${escapeHtml(connectionUi.label)}${railway.activeFarmName ? ` · Active farm: ${escapeHtml(railway.activeFarmName)}` : ""}
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderButton({
                  label: "Manage integrations",
                  variant: "secondary",
                  size: "sm",
                  data: { action: "navigate-view", view: "integrations" },
                })}
              </div>
            </div>
          `,
        })}

        ${renderCard({
          title: "Data management & season wipe reset",
          subtitle: "Local browser storage keys are preserved across upgrades and reloads",
          extraClass: "rr-danger-zone",
          bodyHtml: `
            <div class="rr-setting-row">
              <div class="rr-setting-info">
                <span class="rr-setting-title">Season wipe reset</span>
                <span class="rr-setting-desc">
                  Clears logged harvest counts, season earnings, and recent harvest history, and stops all running timers. Your tables, boosters, and bush layouts stay intact.
                </span>
              </div>
              <div class="rr-setting-control">
                ${renderButton({
                  label: "Wipe reset...",
                  variant: "danger",
                  size: "sm",
                  icon: "alert",
                  data: { action: "request-wipe-reset" },
                })}
              </div>
            </div>
          `,
        })}
      </div>
    `;
  }

  function renderViewHtml(viewId, snapshot, uiState) {
    switch (viewId) {
      case "grow-room":
        return renderGrowRoomView(snapshot, uiState);
      case "schedule":
        return renderScheduleView(snapshot, uiState);
      case "analytics":
        return renderAnalyticsView(snapshot, uiState);
      case "screenshot-sync":
        return renderScreenshotSyncView(snapshot, uiState);
      case "integrations":
        return renderIntegrationsView(snapshot, uiState);
      case "notifications":
        return renderNotificationsView(snapshot, uiState);
      case "settings":
        return renderSettingsView(snapshot, uiState);
      case "overview":
      default:
        return renderOverviewView(snapshot, uiState);
    }
  }

  const exportedViews = {
    renderViewHtml,
    buildTableReadyLineText,
    buildTableCycleSummaryText,
    getTableCountdownText,
  };

  if (globalScope && typeof globalScope === "object") {
    globalScope.RobRunGrowRoom = globalScope.RobRunGrowRoom || {};
    globalScope.RobRunGrowRoom.views = exportedViews;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedViews;
  }
})(typeof window !== "undefined" ? window : globalThis);
