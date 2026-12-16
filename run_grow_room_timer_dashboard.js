(function bootstrapGrowRoomDashboardController(globalScope) {
  "use strict";

  if (typeof document !== "undefined") {
    const namespace = globalScope.RobRunGrowRoom || {};
    const math = namespace.math;
    const engine = namespace.engine;
    const ui = namespace.primitives;
    const views = namespace.views;

    if (!math || !engine || !ui || !views) {
      throw new Error("Required ROB RUN Grow Room modules failed to load before dashboard controller.");
    }

    const NAVIGATION_GROUPS = [
      {
        groupLabel: "Operations",
        items: [
          { viewId: "overview", label: "Overview", icon: "overview" },
          { viewId: "grow-room", label: "Grow Room", icon: "grow-room" },
          { viewId: "schedule", label: "Harvest Schedule", icon: "schedule" },
          { viewId: "analytics", label: "Analytics", icon: "analytics" },
        ],
      },
      {
        groupLabel: "Tools & System",
        items: [
          { viewId: "screenshot-sync", label: "Screenshot Sync", icon: "screenshot-sync" },
          { viewId: "integrations", label: "Discord Integrations", icon: "integrations" },
          { viewId: "notifications", label: "Notifications", icon: "notifications" },
          { viewId: "settings", label: "Settings", icon: "settings" },
        ],
      },
    ];

    const VIEW_TITLES = {
      overview: "Overview",
      "grow-room": "Grow Room",
      schedule: "Harvest Schedule",
      analytics: "Analytics",
      "screenshot-sync": "Screenshot Sync",
      integrations: "Discord Integrations",
      notifications: "Notifications",
      settings: "Settings",
    };

    const BUSH_SLOT_CYCLE_ORDER = ["empty", "uncommon", "epic", "legendary"];

    const appSidebarElement = document.getElementById("appSidebar");
    const sidebarNavElement = document.getElementById("sidebarNav");
    const sidebarBackdropElement = document.getElementById("sidebarBackdrop");
    const sidebarCollapseButton = document.getElementById("sidebarCollapseButton");
    const mobileMenuButton = document.getElementById("mobileMenuButton");
    const mobileSidebarCloseButton = document.getElementById("mobileSidebarCloseButton");
    const sidebarStatusDot = document.getElementById("sidebarStatusDot");
    const sidebarStatusText = document.getElementById("sidebarStatusText");

    const topbarViewNameElement = document.getElementById("topbarViewName");
    const topbarLiveValueElement = document.getElementById("topbarLiveValue");
    const topbarConnectionPill = document.getElementById("topbarConnectionPill");
    const topbarConnectionDot = document.getElementById("topbarConnectionDot");
    const topbarConnectionLabel = document.getElementById("topbarConnectionLabel");

    const viewContainerElement = document.getElementById("viewContainer");
    const dialogBackdropElement = document.getElementById("dialogBackdrop");
    const toastRegionElement = document.getElementById("toastRegion");

    const toastManager = ui.createToastManager(toastRegionElement);
    const confirmationDialog = ui.createConfirmationDialogController(dialogBackdropElement);

    const uiState = {
      isMobileSidebarOpen: false,
      openInlinePanel: null,
      secretVisibility: {
        railwayPasscode: false,
        discordWebhook: false,
      },
      webhookDraft: null,
      discordDrafts: createEmptyDiscordDrafts(),
      dragDepthCounter: 0,
      isDraggingCropBox: false,
      cropDragStartPoint: null,
      liveCropPreviewBox: null,
    };

    function createEmptyDiscordDrafts() {
      return {
        apiUrl: null,
        passcode: null,
        actorName: null,
        assignChannelId: null,
        assignMemberId: null,
        assignManualUserId: null,
        assignRoleId: null,
        createFarmName: "",
        createChannelId: null,
        createMemberId: "",
        createManualUserId: "",
        createRoleId: "",
        carryOverLocalTables: true,
      };
    }

    function resetDiscordAssignmentDrafts() {
      uiState.discordDrafts.assignChannelId = null;
      uiState.discordDrafts.assignMemberId = null;
      uiState.discordDrafts.assignManualUserId = null;
      uiState.discordDrafts.assignRoleId = null;
    }

    function resetDiscordCreateDrafts() {
      uiState.discordDrafts.createFarmName = "";
      uiState.discordDrafts.createChannelId = null;
      uiState.discordDrafts.createMemberId = "";
      uiState.discordDrafts.createManualUserId = "";
      uiState.discordDrafts.createRoleId = "";
      uiState.discordDrafts.carryOverLocalTables = true;
    }

    function setMobileSidebarOpen(shouldOpen) {
      uiState.isMobileSidebarOpen = Boolean(shouldOpen);
      appSidebarElement.classList.toggle("is-mobile-open", uiState.isMobileSidebarOpen);
      sidebarBackdropElement.classList.toggle("is-open", uiState.isMobileSidebarOpen);
      sidebarBackdropElement.setAttribute("aria-hidden", String(!uiState.isMobileSidebarOpen));
      mobileMenuButton.setAttribute("aria-expanded", String(uiState.isMobileSidebarOpen));
    }

    function updateShellChrome(snapshot) {
      const activeView = snapshot.uiPreferences.activeView;
      const isCollapsed = Boolean(snapshot.uiPreferences.sidebarCollapsed);

      appSidebarElement.classList.toggle("is-collapsed", isCollapsed);
      sidebarCollapseButton.innerHTML = ui.renderIconSvg(
        isCollapsed ? "chevron-right" : "chevron-left",
        15
      );
      sidebarCollapseButton.setAttribute(
        "aria-label",
        isCollapsed ? "Expand sidebar" : "Collapse sidebar"
      );
      sidebarCollapseButton.setAttribute("aria-expanded", String(!isCollapsed));
      mobileMenuButton.innerHTML = ui.renderIconSvg("menu", 16);
      mobileSidebarCloseButton.innerHTML = ui.renderIconSvg("close", 16);

      topbarViewNameElement.textContent = VIEW_TITLES[activeView] || "Overview";

      const { roomMetrics, railway } = snapshot;
      const readyCount = roomMetrics.readyCount;
      const runningCount = roomMetrics.runningCount;

      sidebarNavElement.innerHTML = NAVIGATION_GROUPS.map((group) => {
        const groupItemsHtml = group.items
          .map((item) => {
            let badgeText = "";
            let badgeClass = "";
            if (item.viewId === "grow-room") {
              badgeText = `${roomMetrics.totalTableCount}/${math.MAX_TABLES_PER_ROOM}`;
            } else if (item.viewId === "schedule") {
              if (readyCount > 0) {
                badgeText = `${readyCount} ready`;
                badgeClass = "is-ready";
              } else if (runningCount > 0) {
                badgeText = `${runningCount} live`;
                badgeClass = "is-live";
              }
            }
            return ui.renderNavItem({
              viewId: item.viewId,
              label: item.label,
              icon: item.icon,
              isActive: activeView === item.viewId,
              badgeText,
              badgeClass,
            });
          })
          .join("");

        return `
          <div class="rr-nav-group">
            <div class="rr-nav-group-label">${ui.escapeHtml(group.groupLabel)}</div>
            ${groupItemsHtml}
          </div>
        `;
      }).join("");

      updateLiveTopbarMetrics(roomMetrics);
      updateConnectionIndicators(railway);
    }

    function updateLiveTopbarMetrics(roomMetrics) {
      if (roomMetrics.readyCount > 0) {
        topbarLiveValueElement.textContent = `${roomMetrics.readyCount} ready now`;
        topbarLiveValueElement.className = "rr-topbar-live-value is-ready";
      } else if (roomMetrics.soonestReadySeconds !== null && roomMetrics.soonestTableNumber !== null) {
        topbarLiveValueElement.textContent = `T${roomMetrics.soonestTableNumber} in ${math.formatClockCountdown(roomMetrics.soonestReadySeconds)}`;
        topbarLiveValueElement.className = "rr-topbar-live-value is-running";
      } else {
        topbarLiveValueElement.textContent = "No active timers";
        topbarLiveValueElement.className = "rr-topbar-live-value";
      }

      const scheduleBadge = sidebarNavElement.querySelector('[data-nav-badge="schedule"]');
      if (scheduleBadge) {
        if (roomMetrics.readyCount > 0) {
          scheduleBadge.textContent = `${roomMetrics.readyCount} ready`;
          scheduleBadge.className = "rr-nav-badge is-ready";
          scheduleBadge.hidden = false;
        } else if (roomMetrics.runningCount > 0) {
          scheduleBadge.textContent = `${roomMetrics.runningCount} live`;
          scheduleBadge.className = "rr-nav-badge is-live";
          scheduleBadge.hidden = false;
        } else {
          scheduleBadge.textContent = "";
          scheduleBadge.hidden = true;
        }
      }
    }

    function updateConnectionIndicators(railwaySnapshot) {
      const statusInfo = ui.getConnectionStatusPresentation(railwaySnapshot);
      topbarConnectionPill.className = `rr-connection-pill ${statusInfo.pillClass}`.trim();
      topbarConnectionDot.className = `rr-status-dot ${statusInfo.dotClass}`;
      topbarConnectionLabel.textContent = statusInfo.shortLabel;

      sidebarStatusDot.className = `rr-status-dot ${statusInfo.dotClass}`;
      sidebarStatusText.textContent = statusInfo.shortLabel;
    }

    function isUserEditingTextControlInsideMain() {
      const focusedElement = document.activeElement;
      if (!focusedElement || !viewContainerElement.contains(focusedElement)) {
        return false;
      }
      return focusedElement.matches(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea'
      );
    }

    function drawScreenshotPreviewCanvas(snapshot) {
      const canvasElement = document.getElementById("screenshotPreviewCanvas");
      if (!canvasElement || !snapshot.screenshot.hasImage || !snapshot.screenshot.imageElement) {
        return;
      }

      const imageElement = snapshot.screenshot.imageElement;
      const maxPreviewWidth = 640;
      const scaleRatio = Math.min(1, maxPreviewWidth / imageElement.width);
      const canvasWidth = Math.max(1, Math.round(imageElement.width * scaleRatio));
      const canvasHeight = Math.max(1, Math.round(imageElement.height * scaleRatio));

      canvasElement.width = canvasWidth;
      canvasElement.height = canvasHeight;

      const context = canvasElement.getContext("2d");
      context.clearRect(0, 0, canvasWidth, canvasHeight);
      context.drawImage(imageElement, 0, 0, canvasWidth, canvasHeight);

      const activeCropBox = uiState.isDraggingCropBox
        ? uiState.liveCropPreviewBox
        : snapshot.screenshot.cropBoxNormalized;

      if (activeCropBox) {
        const rectX = activeCropBox.x * canvasWidth;
        const rectY = activeCropBox.y * canvasHeight;
        const rectW = activeCropBox.w * canvasWidth;
        const rectH = activeCropBox.h * canvasHeight;

        context.fillStyle = "rgba(1, 4, 9, 0.62)";
        context.fillRect(0, 0, canvasWidth, canvasHeight);
        context.drawImage(
          imageElement,
          activeCropBox.x * imageElement.width,
          activeCropBox.y * imageElement.height,
          activeCropBox.w * imageElement.width,
          activeCropBox.h * imageElement.height,
          rectX,
          rectY,
          rectW,
          rectH
        );
        context.strokeStyle = "#FFFFFF";
        context.lineWidth = 2;
        context.strokeRect(rectX, rectY, rectW, rectH);
      }

      if (!uiState.isDraggingCropBox && snapshot.screenshot.detectedBars.length > 0) {
        context.strokeStyle = "#58A6FF";
        context.lineWidth = 2;
        snapshot.screenshot.detectedBars.forEach((bar) => {
          context.strokeRect(
            bar.x * scaleRatio,
            bar.y * scaleRatio,
            bar.width * scaleRatio,
            bar.height * scaleRatio
          );
        });
      }
    }

    function bindScreenshotCanvasAndDropzone() {
      const dropzoneElement = document.getElementById("screenshotDropzone");
      const canvasElement = document.getElementById("screenshotPreviewCanvas");

      if (dropzoneElement) {
        dropzoneElement.addEventListener("dragenter", (dragEvent) => {
          dragEvent.preventDefault();
          uiState.dragDepthCounter += 1;
          dropzoneElement.classList.add("is-dragover");
        });
        dropzoneElement.addEventListener("dragover", (dragEvent) => {
          dragEvent.preventDefault();
        });
        dropzoneElement.addEventListener("dragleave", () => {
          uiState.dragDepthCounter = Math.max(0, uiState.dragDepthCounter - 1);
          if (uiState.dragDepthCounter === 0) {
            dropzoneElement.classList.remove("is-dragover");
          }
        });
        dropzoneElement.addEventListener("drop", (dropEvent) => {
          dropEvent.preventDefault();
          uiState.dragDepthCounter = 0;
          dropzoneElement.classList.remove("is-dragover");
          const droppedFile = dropEvent.dataTransfer && dropEvent.dataTransfer.files[0];
          if (droppedFile) {
            engine.loadScreenshotBlob(droppedFile);
          }
        });
      }

      if (canvasElement) {
        function getNormalizedPointerPoint(pointerEvent) {
          const bounds = canvasElement.getBoundingClientRect();
          if (bounds.width <= 0 || bounds.height <= 0) {
            return { x: 0, y: 0 };
          }
          return {
            x: Math.max(0, Math.min(1, (pointerEvent.clientX - bounds.left) / bounds.width)),
            y: Math.max(0, Math.min(1, (pointerEvent.clientY - bounds.top) / bounds.height)),
          };
        }

        function finishCropDrag() {
          if (!uiState.isDraggingCropBox) {
            return;
          }
          const finalCropBox = uiState.liveCropPreviewBox;
          uiState.isDraggingCropBox = false;
          uiState.cropDragStartPoint = null;
          uiState.liveCropPreviewBox = null;
          engine.setScreenshotCropBox(finalCropBox);
        }

        canvasElement.addEventListener("pointerdown", (pointerEvent) => {
          const snapshot = engine.getSnapshot();
          if (!snapshot.screenshot.hasImage) {
            return;
          }
          canvasElement.setPointerCapture(pointerEvent.pointerId);
          uiState.isDraggingCropBox = true;
          uiState.cropDragStartPoint = getNormalizedPointerPoint(pointerEvent);
          uiState.liveCropPreviewBox = null;
          drawScreenshotPreviewCanvas(snapshot);
        });

        canvasElement.addEventListener("pointermove", (pointerEvent) => {
          if (!uiState.isDraggingCropBox || !uiState.cropDragStartPoint) {
            return;
          }
          const currentPoint = getNormalizedPointerPoint(pointerEvent);
          const width = Math.abs(currentPoint.x - uiState.cropDragStartPoint.x);
          const height = Math.abs(currentPoint.y - uiState.cropDragStartPoint.y);
          if (width > 0.02 && height > 0.02) {
            uiState.liveCropPreviewBox = {
              x: Math.min(uiState.cropDragStartPoint.x, currentPoint.x),
              y: Math.min(uiState.cropDragStartPoint.y, currentPoint.y),
              w: width,
              h: height,
            };
          } else {
            uiState.liveCropPreviewBox = null;
          }
          drawScreenshotPreviewCanvas(engine.getSnapshot());
        });

        canvasElement.addEventListener("pointerup", finishCropDrag);
        canvasElement.addEventListener("pointercancel", finishCropDrag);
      }
    }

    function renderActiveView(snapshot, options = {}) {
      const activeView = snapshot.uiPreferences.activeView;
      updateShellChrome(snapshot);

      if (options.skipIfTyping && isUserEditingTextControlInsideMain()) {
        return;
      }

      viewContainerElement.innerHTML = views.renderViewHtml(activeView, snapshot, uiState);

      if (activeView === "screenshot-sync") {
        drawScreenshotPreviewCanvas(snapshot);
        bindScreenshotCanvasAndDropzone();
      }
    }

    function applyLiveTickToMountedView(tickPayload) {
      const { tablesLiveByNumber, roomMetrics } = tickPayload;
      updateLiveTopbarMetrics(roomMetrics);

      const snapshot = engine.getSnapshot(tickPayload.nowMs);
      const activeView = snapshot.uiPreferences.activeView;

      if (activeView === "overview") {
        const nextValueEl = viewContainerElement.querySelector('[data-live-kpi="next-harvest-value"]');
        const nextMetaEl = viewContainerElement.querySelector('[data-live-kpi="next-harvest-meta"]');
        const nextCardEl = viewContainerElement.querySelector('[data-live-kpi-card="next-harvest"]');
        const nextBadgeEl = viewContainerElement.querySelector('[data-live-kpi-badge="next-harvest"]');
        const activeTablesEl = viewContainerElement.querySelector('[data-live-kpi="active-tables"]');

        if (nextValueEl && nextMetaEl && nextCardEl) {
          if (roomMetrics.readyCount > 0) {
            nextValueEl.textContent = `${roomMetrics.readyCount} ready now`;
            nextValueEl.className = "rr-kpi-value rr-tabular is-ready";
            nextMetaEl.textContent = "Harvest ready benches to restart next cycle";
            nextCardEl.className = "rr-kpi-card is-ready";
            if (nextBadgeEl) {
              nextBadgeEl.className = "rr-badge rr-badge--warning";
              nextBadgeEl.textContent = "Ready";
            }
          } else if (roomMetrics.soonestReadySeconds !== null && roomMetrics.soonestTableNumber !== null) {
            nextValueEl.textContent = `T${roomMetrics.soonestTableNumber} · ${math.formatClockCountdown(roomMetrics.soonestReadySeconds)}`;
            nextValueEl.className = "rr-kpi-value rr-tabular is-running";
            nextMetaEl.textContent = `Expected at ${ui.formatClockTimeOfDay(roomMetrics.soonestReadyAtMs)}`;
            nextCardEl.className = "rr-kpi-card is-accent";
            if (nextBadgeEl) {
              nextBadgeEl.className = "rr-badge rr-badge--accent";
              nextBadgeEl.textContent = "Running";
            }
          } else {
            nextValueEl.textContent = "No active timers";
            nextValueEl.className = "rr-kpi-value rr-tabular";
            nextMetaEl.textContent = "Start a grow table to arm countdowns";
            nextCardEl.className = "rr-kpi-card";
            if (nextBadgeEl) {
              nextBadgeEl.className = "rr-badge rr-badge--neutral";
              nextBadgeEl.textContent = "Standby";
            }
          }
        }
        if (activeTablesEl) {
          activeTablesEl.textContent = `${roomMetrics.activeTableCount} / ${roomMetrics.totalTableCount}`;
        }
      }

      const warningThresholdSeconds = snapshot.notifications.warningFiveMinutesEnabled
        ? Number(snapshot.notifications.harvestWarningSeconds) ||
          Number(math.HARVEST_WARNING_SECONDS) ||
          60
        : 0;

      const liveTableContainers = viewContainerElement.querySelectorAll("[data-live-table]");
      liveTableContainers.forEach((containerElement) => {
        const tableNumber = Number.parseInt(containerElement.dataset.liveTable, 10);
        const tableLive = tablesLiveByNumber[tableNumber];
        if (!tableLive) {
          return;
        }
        const statusInfo = ui.getTableStatusPresentation(tableLive, warningThresholdSeconds);

        containerElement.classList.remove("is-running", "is-ready", "is-idle", "is-empty", "is-error");
        containerElement.classList.add(statusInfo.cardClass);

        const countdownElement = containerElement.querySelector('[data-live-role="countdown"]');
        if (countdownElement) {
          countdownElement.textContent = views.getTableCountdownText(tableLive);
          countdownElement.classList.remove("is-running", "is-ready", "is-idle", "is-empty", "is-error");
          countdownElement.classList.add(statusInfo.timerClass);
        }

        const readyLineElement = containerElement.querySelector('[data-live-role="ready-line"]');
        if (readyLineElement) {
          readyLineElement.textContent = views.buildTableReadyLineText(
            tableLive,
            warningThresholdSeconds
          );
        }

        const progressTrackElement = containerElement.querySelector('[data-live-role="progress-track"]');
        if (progressTrackElement) {
          progressTrackElement.setAttribute("aria-valuenow", String(Math.round(tableLive.progressPercent)));
          const progressBarElement = progressTrackElement.querySelector('[data-live-bar="true"]');
          if (progressBarElement) {
            progressBarElement.style.width = `${tableLive.progressPercent.toFixed(1)}%`;
            progressBarElement.className = `rr-progress-bar ${statusInfo.progressClass}`.trim();
          }
        }

        const statusBadgeElement = containerElement.querySelector('[data-live-role="status-badge"]');
        if (statusBadgeElement && !statusBadgeElement.textContent.includes("Next up")) {
          statusBadgeElement.className = `rr-badge rr-badge--${statusInfo.badgeTone}`;
          statusBadgeElement.innerHTML = `<span class="rr-status-dot ${statusInfo.dotClass}" aria-hidden="true"></span><span>${ui.escapeHtml(statusInfo.label)}</span>`;
        }

        const harvestButtonElement = containerElement.querySelector('[data-live-role="harvest-btn"]');
        if (harvestButtonElement && tableLive.isReady && !harvestButtonElement.classList.contains("rr-btn--ready")) {
          harvestButtonElement.className = "rr-btn rr-btn--ready rr-btn--sm";
          const labelSpan = harvestButtonElement.querySelector("span");
          if (labelSpan) {
            labelSpan.textContent = "Harvest now";
          }
        }
      });
    }

    function navigateToView(viewId) {
      uiState.openInlinePanel = null;
      setMobileSidebarOpen(false);
      engine.setUiPreferences({ activeView: viewId });
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    function openWipeResetConfirmation(snapshot) {
      const isSynced = snapshot.railway.isConnected;
      confirmationDialog.openDialog({
        title: "Confirm season wipe reset",
        description: isSynced
          ? `This will reset season harvest logs and stop all running timers on synced Discord farm "${snapshot.railway.activeFarmName || "active farm"}".`
          : "This will reset your local season harvest statistics and stop all running timers in this browser.",
        warningText: "Logged season earnings and harvest history cannot be undone after reset.",
        isDanger: true,
        impactItems: [
          {
            kind: "destructive",
            text: `Season harvest count (${snapshot.roomMetrics.totalHarvestCount}) and logged earnings (${math.formatDollars(snapshot.roomMetrics.estimatedCumulativeEarnings)})`,
          },
          {
            kind: "destructive",
            text: `Recent harvest history (${snapshot.roomState.recentHarvests.length} logged record${snapshot.roomState.recentHarvests.length === 1 ? "" : "s"})`,
          },
          {
            kind: "destructive",
            text: "All currently running or ready grow table timers",
          },
          {
            kind: "preserved",
            text: `All ${snapshot.roomMetrics.totalTableCount} grow table(s), boosters, bush layouts, notoriety bonus, and notification settings`,
          },
        ],
        confirmLabel: "Reset season data",
        cancelLabel: "Cancel",
        onConfirm: () => {
          engine.executeWipeReset();
        },
      });
    }

    function handleScreenshotSyncSubmit(formElement) {
      const snapshot = engine.getSnapshot();
      const manualInput = formElement.querySelector("#screenshotManualTimeInput");
      const rawTimeText = manualInput ? manualInput.value : snapshot.screenshot.manualTimeText;
      const parsedSeconds = math.parseMinutesOrClockInput(rawTimeText);

      if (!parsedSeconds) {
        engine.confirmApplyScreenshotSync(rawTimeText);
        return;
      }

      const targetTable = snapshot.tablesLive.find(
        (table) => table.tableNumber === snapshot.screenshot.targetTableNumber
      );

      if (targetTable && targetTable.isRunning) {
        const currentRemainingLabel = targetTable.isReady
          ? "READY (00:00)"
          : `${math.formatClockCountdown(targetTable.remainingSeconds)} remaining`;
        const newRemainingLabel = math.formatClockCountdown(parsedSeconds);
        confirmationDialog.openDialog({
          title: `Overwrite Table ${targetTable.tableNumber} timer?`,
          description: `Table ${targetTable.tableNumber} currently has an active timer. Confirm to replace it with the screenshot-synced remaining time.`,
          warningText: "Syncing starts a fresh countdown using the new remaining time.",
          isDanger: false,
          impactItems: [
            { kind: "note", text: `Current timer: ${currentRemainingLabel}` },
            { kind: "preserved", text: `New timer: ${newRemainingLabel} remaining` },
          ],
          confirmLabel: `Sync Table ${targetTable.tableNumber}`,
          cancelLabel: "Keep current timer",
          onConfirm: () => {
            engine.confirmApplyScreenshotSync(rawTimeText);
          },
        });
        return;
      }

      engine.confirmApplyScreenshotSync(rawTimeText);
    }

    function updateScreenshotConfirmControlsInPlace(rawText) {
      const parsedSeconds = math.parseMinutesOrClockInput(rawText);
      const confirmForm = document.getElementById("screenshotConfirmSyncForm");
      if (!confirmForm) {
        return;
      }
      const submitButton = confirmForm.querySelector('button[type="submit"]');
      const manualInput = confirmForm.querySelector("#screenshotManualTimeInput");
      const diffRows = confirmForm.querySelectorAll(".rr-sync-diff-row strong");

      if (submitButton) {
        submitButton.disabled = !parsedSeconds;
      }
      if (manualInput) {
        const hasError = Boolean(rawText.trim()) && !parsedSeconds;
        manualInput.classList.toggle("is-invalid", hasError);
      }
      if (diffRows.length >= 4) {
        diffRows[2].textContent = parsedSeconds ? math.formatClockCountdown(parsedSeconds) : "Not set";
        diffRows[3].textContent = parsedSeconds
          ? ui.formatClockTimeOfDay(Date.now() + parsedSeconds * 1000)
          : "—";
      }
    }

    function focusInlinePanelInput(tableNumber, panelType) {
      const cardElement = viewContainerElement.querySelector(`[data-live-table="${tableNumber}"]`);
      if (!cardElement) {
        return;
      }
      const role = panelType === "sync" ? "sync-input" : "custom-input";
      const targetInput = cardElement.querySelector(`[data-role="${role}"]`);
      if (targetInput) {
        targetInput.focus();
        targetInput.select();
      }
    }

    /* ========================================================================
       Global Shell Event Wiring
       ======================================================================== */

    sidebarCollapseButton.addEventListener("click", () => {
      const current = engine.getSnapshot().uiPreferences.sidebarCollapsed;
      engine.setUiPreferences({ sidebarCollapsed: !current });
    });

    mobileMenuButton.addEventListener("click", () => {
      setMobileSidebarOpen(!uiState.isMobileSidebarOpen);
    });

    mobileSidebarCloseButton.addEventListener("click", () => {
      setMobileSidebarOpen(false);
    });

    sidebarBackdropElement.addEventListener("click", () => {
      setMobileSidebarOpen(false);
    });

    document.addEventListener("click", (clickEvent) => {
      const actionElement = clickEvent.target.closest("[data-action]");
      if (!actionElement) {
        return;
      }

      const actionName = actionElement.dataset.action;

      if (actionName === "navigate-view") {
        const targetView = actionElement.dataset.view;
        if (targetView) {
          navigateToView(targetView);
        }
        return;
      }

      if (actionName === "toggle-sidebar-collapse") {
        const current = engine.getSnapshot().uiPreferences.sidebarCollapsed;
        engine.setUiPreferences({ sidebarCollapsed: !current });
        return;
      }

      if (actionName === "toggle-secret-visibility") {
        const secretKey = actionElement.dataset.secretKey;
        if (secretKey && Object.prototype.hasOwnProperty.call(uiState.secretVisibility, secretKey)) {
          uiState.secretVisibility[secretKey] = !uiState.secretVisibility[secretKey];
          renderActiveView(engine.getSnapshot());
        }
        return;
      }

      if (actionName === "add-table") {
        engine.addTable();
        return;
      }
      if (actionName === "start-all") {
        engine.startAllTables();
        return;
      }
      if (actionName === "stop-all") {
        engine.stopAllTables();
        return;
      }
      if (actionName === "harvest-all") {
        engine.harvestAllTables();
        return;
      }
      if (actionName === "harvest-ready") {
        engine.harvestReadyTables();
        return;
      }
      if (actionName === "toggle-formula-mode") {
        const currentMode = engine.getSnapshot().roomState.formulaMode;
        engine.setFormulaMode(currentMode === "speed_multiplier" ? "time_reduction" : "speed_multiplier");
        return;
      }

      const tableNumber = Number.parseInt(actionElement.dataset.table, 10);

      if (actionName === "start-table") {
        engine.startTable(tableNumber);
        return;
      }
      if (actionName === "stop-table") {
        engine.stopTable(tableNumber);
        return;
      }
      if (actionName === "reset-table") {
        engine.resetTableTimer(tableNumber);
        return;
      }
      if (actionName === "harvest-table") {
        engine.harvestTable(tableNumber);
        return;
      }
      if (actionName === "remove-table") {
        if (uiState.openInlinePanel && uiState.openInlinePanel.tableNumber === tableNumber) {
          uiState.openInlinePanel = null;
        }
        engine.removeTable(tableNumber);
        return;
      }
      if (actionName === "toggle-inline-panel") {
        const panelType = actionElement.dataset.panel;
        const alreadyOpen =
          uiState.openInlinePanel &&
          uiState.openInlinePanel.tableNumber === tableNumber &&
          uiState.openInlinePanel.panelType === panelType;
        uiState.openInlinePanel = alreadyOpen ? null : { tableNumber, panelType };
        renderActiveView(engine.getSnapshot());
        if (!alreadyOpen) {
          focusInlinePanelInput(tableNumber, panelType);
        }
        return;
      }
      if (actionName === "close-inline-panel") {
        uiState.openInlinePanel = null;
        renderActiveView(engine.getSnapshot());
        return;
      }
      if (actionName === "toggle-booster") {
        engine.toggleTableBooster(tableNumber, actionElement.dataset.booster);
        return;
      }
      if (actionName === "bush-delta") {
        engine.adjustTableBushCount(
          tableNumber,
          actionElement.dataset.rarity,
          Number.parseInt(actionElement.dataset.delta, 10)
        );
        return;
      }
      if (actionName === "cycle-bush-slot") {
        const slotIndex = Number.parseInt(actionElement.dataset.slotIndex, 10);
        const currentRarity = actionElement.dataset.currentRarity || "empty";
        const currentIndex = BUSH_SLOT_CYCLE_ORDER.indexOf(currentRarity);
        const nextRarity = BUSH_SLOT_CYCLE_ORDER[(currentIndex + 1) % BUSH_SLOT_CYCLE_ORDER.length];
        engine.setTableBushSlot(tableNumber, slotIndex, nextRarity);
        return;
      }

      /* Screenshot sync controls */
      if (actionName === "paste-screenshot") {
        engine.pasteScreenshotFromClipboardApi();
        return;
      }
      if (actionName === "scan-screenshot") {
        engine.scanScreenshotProgressBars();
        return;
      }
      if (actionName === "reset-screenshot-crop") {
        engine.resetScreenshotCrop();
        return;
      }
      if (actionName === "clear-screenshot") {
        engine.clearScreenshotSession();
        return;
      }

      /* Railway & Discord controls */
      if (actionName === "railway-test-notification") {
        engine.sendInstantDiscordTestPing();
        return;
      }
      if (actionName === "railway-refresh") {
        engine.refreshRailwayState();
        return;
      }
      if (actionName === "railway-disconnect") {
        uiState.discordDrafts = createEmptyDiscordDrafts();
        uiState.discordDrafts.apiUrl = engine.getSnapshot().railway.config.apiUrl || "";
        uiState.discordDrafts.passcode = "";
        uiState.discordDrafts.actorName = engine.getSnapshot().railway.config.actorName || "";
        engine.disconnectRailway();
        return;
      }
      if (actionName === "load-discord-targets") {
        engine.loadDiscordTargets();
        return;
      }

      /* Notification & Settings controls */
      if (actionName === "toggle-harvest-warning") {
        const current = engine.getSnapshot().notifications.warningFiveMinutesEnabled;
        engine.setFiveMinuteWarningEnabled(!current);
        return;
      }
      if (actionName === "toggle-sound") {
        const current = engine.getSnapshot().notifications.soundEnabled;
        engine.setSoundEnabled(!current);
        return;
      }
      if (actionName === "request-browser-notifications") {
        engine.requestBrowserNotificationPermission();
        return;
      }
      if (actionName === "clear-webhook") {
        uiState.webhookDraft = "";
        engine.setDiscordWebhookUrl("");
        return;
      }
      if (actionName === "trigger-test-alarm") {
        engine.triggerTestAlarm();
        return;
      }
      if (actionName === "request-wipe-reset") {
        openWipeResetConfirmation(engine.getSnapshot());
        return;
      }
    });

    viewContainerElement.addEventListener("change", (changeEvent) => {
      const targetElement = changeEvent.target;
      if (!targetElement) {
        return;
      }

      if (targetElement.id === "screenshotFileInput") {
        const selectedFile = targetElement.files && targetElement.files[0];
        if (selectedFile) {
          engine.loadScreenshotBlob(selectedFile);
          targetElement.value = "";
        }
        return;
      }

      const actionName = targetElement.dataset.action;
      if (actionName === "screenshot-target-change") {
        engine.setScreenshotTargetTable(Number.parseInt(targetElement.value, 10));
        return;
      }
      if (actionName === "select-railway-farm") {
        resetDiscordAssignmentDrafts();
        engine.selectRailwayFarm(Number.parseInt(targetElement.value, 10));
        return;
      }
      if (actionName === "select-formula-mode") {
        engine.setFormulaMode(targetElement.value);
        return;
      }

      const draftField = targetElement.dataset.draftField;
      if (draftField) {
        if (targetElement.type === "checkbox") {
          uiState.discordDrafts[draftField] = targetElement.checked;
        } else {
          uiState.discordDrafts[draftField] = targetElement.value;
        }

        if (draftField === "assignChannelId") {
          const previousOption = targetElement.querySelector(
            `option[value="${CSS.escape(String(engine.getSnapshot().railway.currentFarmMeta.channelId || ""))}"]`
          );
          const selectedOption = targetElement.selectedOptions ? targetElement.selectedOptions[0] : null;
          const previousGuildId = previousOption ? previousOption.dataset.guildId : "";
          const nextGuildId = selectedOption ? selectedOption.dataset.guildId : "";
          if (previousGuildId && nextGuildId && previousGuildId !== nextGuildId) {
            uiState.discordDrafts.assignMemberId = "";
            uiState.discordDrafts.assignManualUserId = "";
            uiState.discordDrafts.assignRoleId = "";
          }
          renderActiveView(engine.getSnapshot());
          return;
        }
        if (draftField === "createChannelId") {
          uiState.discordDrafts.createMemberId = "";
          uiState.discordDrafts.createManualUserId = "";
          uiState.discordDrafts.createRoleId = "";
          renderActiveView(engine.getSnapshot());
          return;
        }
        if (draftField === "assignMemberId" && targetElement.value) {
          uiState.discordDrafts.assignRoleId = "";
          uiState.discordDrafts.assignManualUserId = "";
          renderActiveView(engine.getSnapshot());
          return;
        }
        if (draftField === "assignRoleId" && targetElement.value) {
          uiState.discordDrafts.assignMemberId = "";
          uiState.discordDrafts.assignManualUserId = "";
          renderActiveView(engine.getSnapshot());
          return;
        }
        if (draftField === "createMemberId" && targetElement.value) {
          uiState.discordDrafts.createRoleId = "";
          uiState.discordDrafts.createManualUserId = "";
          renderActiveView(engine.getSnapshot());
          return;
        }
        if (draftField === "createRoleId" && targetElement.value) {
          uiState.discordDrafts.createMemberId = "";
          uiState.discordDrafts.createManualUserId = "";
          renderActiveView(engine.getSnapshot());
          return;
        }
      }
    });

    viewContainerElement.addEventListener("input", (inputEvent) => {
      const targetElement = inputEvent.target;
      if (!targetElement) {
        return;
      }

      if (targetElement.dataset.role === "screenshot-manual-time") {
        engine.setScreenshotManualTimeText(targetElement.value);
        updateScreenshotConfirmControlsInPlace(targetElement.value);
        return;
      }

      if (targetElement.dataset.role === "webhook-input") {
        uiState.webhookDraft = targetElement.value;
        return;
      }

      const draftField = targetElement.dataset.draftField;
      if (draftField) {
        uiState.discordDrafts[draftField] = targetElement.value;
        if (draftField === "assignManualUserId" && targetElement.value.trim()) {
          uiState.discordDrafts.assignMemberId = "";
          uiState.discordDrafts.assignRoleId = "";
          const memberSelect = document.getElementById("assignDiscordMemberSelect");
          const roleSelect = document.getElementById("assignDiscordRoleSelect");
          if (memberSelect) {
            memberSelect.value = "";
          }
          if (roleSelect) {
            roleSelect.value = "";
          }
        }
        if (draftField === "createManualUserId" && targetElement.value.trim()) {
          uiState.discordDrafts.createMemberId = "";
          uiState.discordDrafts.createRoleId = "";
          const memberSelect = document.getElementById("createDiscordMemberSelect");
          const roleSelect = document.getElementById("createDiscordRoleSelect");
          if (memberSelect) {
            memberSelect.value = "";
          }
          if (roleSelect) {
            roleSelect.value = "";
          }
        }
      }
    });

    viewContainerElement.addEventListener("submit", async (submitEvent) => {
      const formElement = submitEvent.target.closest("form");
      if (!formElement) {
        return;
      }
      submitEvent.preventDefault();

      const inlineAction = formElement.dataset.formAction;
      if (inlineAction === "apply-inline-sync") {
        const tableNumber = Number.parseInt(formElement.dataset.table, 10);
        const inputEl = formElement.querySelector('[data-role="sync-input"]');
        const typedValue = inputEl ? inputEl.value : "";
        const result = await engine.syncTableRemainingTime(tableNumber, typedValue);
        if (result && result.ok) {
          uiState.openInlinePanel = null;
          renderActiveView(engine.getSnapshot());
        } else {
          renderActiveView(engine.getSnapshot());
          const refreshedCard = viewContainerElement.querySelector(`[data-live-table="${tableNumber}"]`);
          const refreshedInput = refreshedCard ? refreshedCard.querySelector('[data-role="sync-input"]') : null;
          if (refreshedInput) {
            refreshedInput.value = typedValue;
            refreshedInput.focus();
          }
        }
        return;
      }

      if (inlineAction === "apply-inline-custom") {
        const tableNumber = Number.parseInt(formElement.dataset.table, 10);
        const inputEl = formElement.querySelector('[data-role="custom-input"]');
        const typedValue = inputEl ? inputEl.value : "";
        const result = await engine.setTableCustomMinutes(tableNumber, typedValue);
        if (result && result.ok) {
          uiState.openInlinePanel = null;
          renderActiveView(engine.getSnapshot());
        } else {
          renderActiveView(engine.getSnapshot());
          const refreshedCard = viewContainerElement.querySelector(`[data-live-table="${tableNumber}"]`);
          const refreshedInput = refreshedCard ? refreshedCard.querySelector('[data-role="custom-input"]') : null;
          if (refreshedInput) {
            refreshedInput.value = typedValue;
            refreshedInput.focus();
          }
        }
        return;
      }

      if (formElement.id === "screenshotConfirmSyncForm") {
        handleScreenshotSyncSubmit(formElement);
        return;
      }

      if (formElement.id === "railwayConfigForm") {
        const apiUrlInput = formElement.querySelector("#railwayApiUrlInput");
        const passcodeInput = formElement.querySelector("#railwayPasscodeInput");
        const actorNameInput = formElement.querySelector("#railwayActorNameInput");
        const apiUrl = apiUrlInput ? apiUrlInput.value.trim() : "";
        const passcode = passcodeInput ? passcodeInput.value.trim() : "";
        const actorName = actorNameInput ? actorNameInput.value.trim() : "";
        uiState.discordDrafts.apiUrl = apiUrl;
        uiState.discordDrafts.passcode = passcode;
        uiState.discordDrafts.actorName = actorName;
        const result = await engine.connectRailway({ apiUrl, passcode, actorName });
        if (result && result.ok) {
          resetDiscordAssignmentDrafts();
        }
        renderActiveView(engine.getSnapshot());
        return;
      }

      if (formElement.id === "railwayAssignTargetForm") {
        const channelSelect = formElement.querySelector("#assignDiscordChannelSelect");
        const memberSelect = formElement.querySelector("#assignDiscordMemberSelect");
        const manualUserInput = formElement.querySelector("#assignDiscordManualUserIdInput");
        const roleSelect = formElement.querySelector("#assignDiscordRoleSelect");
        const channelId = channelSelect ? channelSelect.value : "";
        const assignedUserId =
          (memberSelect && memberSelect.value) ||
          (manualUserInput && manualUserInput.value.trim()) ||
          null;
        const pingRoleId = assignedUserId ? null : (roleSelect && roleSelect.value) || null;
        const result = await engine.saveDiscordAssignment({ channelId, assignedUserId, pingRoleId });
        if (result && result.ok) {
          resetDiscordAssignmentDrafts();
        }
        renderActiveView(engine.getSnapshot());
        return;
      }

      if (formElement.id === "railwayCreateFarmForm") {
        const farmNameInput = formElement.querySelector("#createDiscordFarmNameInput");
        const channelSelect = formElement.querySelector("#createDiscordChannelSelect");
        const memberSelect = formElement.querySelector("#createDiscordMemberSelect");
        const manualUserInput = formElement.querySelector("#createDiscordManualUserIdInput");
        const roleSelect = formElement.querySelector("#createDiscordRoleSelect");
        const carryOverCheckbox = formElement.querySelector("#createCarryOverTablesCheckbox");

        const farmName = farmNameInput ? farmNameInput.value.trim() : "";
        const channelId = channelSelect ? channelSelect.value : "";
        const assignedUserId =
          (memberSelect && memberSelect.value) ||
          (manualUserInput && manualUserInput.value.trim()) ||
          null;
        const pingRoleId = assignedUserId ? null : (roleSelect && roleSelect.value) || null;
        const carryOverLocalTables = carryOverCheckbox ? carryOverCheckbox.checked : true;

        const result = await engine.createDiscordFarm({
          farmName,
          channelId,
          assignedUserId,
          pingRoleId,
          carryOverLocalTables,
        });
        if (result && result.ok) {
          resetDiscordCreateDrafts();
          resetDiscordAssignmentDrafts();
        }
        renderActiveView(engine.getSnapshot());
        return;
      }

      if (formElement.id === "discordWebhookForm") {
        const webhookInput = formElement.querySelector("#discordWebhookUrlInput");
        const rawUrl = webhookInput ? webhookInput.value.trim() : "";
        const result = engine.setDiscordWebhookUrl(rawUrl);
        if (result && result.ok) {
          uiState.webhookDraft = null;
          renderActiveView(engine.getSnapshot());
        }
        return;
      }

      if (formElement.id === "settingsNotorietyForm") {
        const notorietyInput = formElement.querySelector("#settingsNotorietyInput");
        const rawBonus = notorietyInput ? notorietyInput.value : "0";
        const result = await engine.setNotorietyBonusPercent(rawBonus);
        if (result && result.ok) {
          toastManager.showToast({
            tone: "success",
            title: "Notoriety updated",
            message: `Payout bonus set to +${result.value !== undefined ? result.value : rawBonus}%.`,
          });
          renderActiveView(engine.getSnapshot());
        }
        return;
      }
    });

    window.addEventListener("keydown", (keyEvent) => {
      if (keyEvent.key !== "Escape") {
        return;
      }
      if (confirmationDialog.isOpen()) {
        confirmationDialog.closeDialog();
        return;
      }
      if (uiState.isMobileSidebarOpen) {
        setMobileSidebarOpen(false);
        return;
      }
      if (uiState.openInlinePanel) {
        uiState.openInlinePanel = null;
        renderActiveView(engine.getSnapshot());
      }
    });

    window.addEventListener("paste", (pasteEvent) => {
      const items = pasteEvent.clipboardData ? pasteEvent.clipboardData.items : [];
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const pastedImage = item.getAsFile();
          if (pastedImage) {
            const currentView = engine.getSnapshot().uiPreferences.activeView;
            if (currentView !== "screenshot-sync") {
              engine.setUiPreferences({ activeView: "screenshot-sync" });
            }
            engine.loadScreenshotBlob(pastedImage);
            return;
          }
        }
      }
    });

    /* ========================================================================
       Engine Subscriptions & Initialization
       ======================================================================== */

    engine.subscribe("stateChange", (snapshot) => {
      renderActiveView(snapshot, { skipIfTyping: true });
    });

    engine.subscribe("tick", (tickPayload) => {
      applyLiveTickToMountedView(tickPayload);
    });

    engine.subscribe("connectionChange", (railwaySnapshot) => {
      updateConnectionIndicators(railwaySnapshot);
      const snapshot = engine.getSnapshot();
      if (snapshot.uiPreferences.activeView === "integrations") {
        renderActiveView(snapshot, { skipIfTyping: true });
      }
    });

    engine.subscribe("screenshotChange", () => {
      const snapshot = engine.getSnapshot();
      if (snapshot.uiPreferences.activeView === "screenshot-sync") {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.id === "screenshotManualTimeInput") {
          drawScreenshotPreviewCanvas(snapshot);
          updateScreenshotConfirmControlsInPlace(activeEl.value);
          return;
        }
        renderActiveView(snapshot);
      }
    });

    engine.subscribe("toast", (toastPayload) => {
      toastManager.showToast(toastPayload);
    });

    const initialSnapshot = engine.initializeEngine();
    renderActiveView(initialSnapshot);
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = require("./calculate_timers_payouts_and_screenshot_bars.js");
  }
})(typeof window !== "undefined" ? window : globalThis);
