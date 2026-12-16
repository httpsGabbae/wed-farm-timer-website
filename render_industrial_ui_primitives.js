(function registerIndustrialUiPrimitives(globalScope) {
  "use strict";

  function escapeHtml(rawValue) {
    return String(rawValue === null || rawValue === undefined ? "" : rawValue)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function buildDataAttributesString(dataAttributes) {
    if (!dataAttributes || typeof dataAttributes !== "object") {
      return "";
    }
    const parts = [];
    Object.keys(dataAttributes).forEach((key) => {
      const value = dataAttributes[key];
      if (value !== undefined && value !== null && value !== false) {
        parts.push(`data-${escapeHtml(key)}="${escapeHtml(value)}"`);
      }
    });
    return parts.join(" ");
  }

  function renderIconSvg(iconName, sizePixels = 16) {
    const safeSize = Number(sizePixels) || 16;
    const iconPaths = {
      overview:
        '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      "grow-room":
        '<path d="M12 22v-9"/><path d="M12 13C12 8 8 5 4 5c0 4 3 8 8 8Z"/><path d="M12 13c0-5 4-8 8-8 0 4-3 8-8 8Z"/><path d="M5 22h14"/>',
      schedule:
        '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
      analytics:
        '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/>',
      "screenshot-sync":
        '<path d="M4 7V5a1 1 0 0 1 1-1h2"/><path d="M17 4h2a1 1 0 0 1 1 1v2"/><path d="M20 17v2a1 1 0 0 1-1 1h-2"/><path d="M7 20H5a1 1 0 0 1-1-1v-2"/><rect x="7" y="9" width="10" height="6" rx="1"/>',
      integrations:
        '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
      notifications:
        '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
      settings:
        '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
      menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
      close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      "chevron-left": '<polyline points="15 18 9 12 15 6"/>',
      "chevron-right": '<polyline points="9 18 15 12 9 6"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      play: '<polygon points="6 4 20 12 6 20 6 4"/>',
      stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
      refresh:
        '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
      trash:
        '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
      upload:
        '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      clipboard:
        '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
      eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z"/><circle cx="12" cy="12" r="3"/>',
      "eye-off":
        '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      alert:
        '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      shield:
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
      sliders:
        '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    };
    const pathMarkup = iconPaths[iconName] || iconPaths.overview;
    return `<svg width="${safeSize}" height="${safeSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pathMarkup}</svg>`;
  }

  function renderButton({
    label,
    variant = "secondary",
    size = "",
    type = "button",
    icon = "",
    disabled = false,
    block = false,
    id = "",
    ariaLabel = "",
    ariaExpanded = null,
    tooltip = "",
    extraClass = "",
    data = {},
  }) {
    const classes = ["rr-btn", `rr-btn--${variant}`];
    if (size === "sm") {
      classes.push("rr-btn--sm");
    } else if (size === "lg") {
      classes.push("rr-btn--lg");
    }
    if (block) {
      classes.push("rr-btn--block");
    }
    if (extraClass) {
      classes.push(extraClass);
    }

    const attributes = [
      `type="${escapeHtml(type)}"`,
      `class="${classes.join(" ")}"`,
      id ? `id="${escapeHtml(id)}"` : "",
      disabled ? "disabled" : "",
      ariaLabel ? `aria-label="${escapeHtml(ariaLabel)}"` : "",
      ariaExpanded !== null && ariaExpanded !== undefined
        ? `aria-expanded="${escapeHtml(String(Boolean(ariaExpanded)))}"`
        : "",
      tooltip ? `data-tooltip="${escapeHtml(tooltip)}"` : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    const iconHtml = icon ? renderIconSvg(icon, size === "sm" ? 14 : 15) : "";
    return `<button ${attributes}>${iconHtml}<span>${escapeHtml(label)}</span></button>`;
  }

  function renderIconButton({
    icon,
    ariaLabel,
    variant = "",
    size = "",
    type = "button",
    disabled = false,
    id = "",
    tooltip = "",
    extraClass = "",
    data = {},
  }) {
    const classes = ["rr-icon-btn"];
    if (size === "sm") {
      classes.push("rr-icon-btn--sm");
    }
    if (variant === "ghost") {
      classes.push("rr-icon-btn--ghost");
    } else if (variant === "danger") {
      classes.push("rr-icon-btn--danger");
    }
    if (extraClass) {
      classes.push(extraClass);
    }

    const attributes = [
      `type="${escapeHtml(type)}"`,
      `class="${classes.join(" ")}"`,
      `aria-label="${escapeHtml(ariaLabel)}"`,
      id ? `id="${escapeHtml(id)}"` : "",
      disabled ? "disabled" : "",
      tooltip ? `data-tooltip="${escapeHtml(tooltip)}"` : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    return `<button ${attributes}>${renderIconSvg(icon, size === "sm" ? 14 : 16)}</button>`;
  }

  function renderStatusBadge({ label, tone = "neutral", dotClass = "", extraClass = "", data = {} }) {
    const classes = ["rr-badge", `rr-badge--${tone}`];
    if (extraClass) {
      classes.push(extraClass);
    }
    const dotHtml = dotClass ? `<span class="rr-status-dot ${escapeHtml(dotClass)}" aria-hidden="true"></span>` : "";
    const dataAttrs = buildDataAttributesString(data);
    return `<span class="${classes.join(" ")}" ${dataAttrs}>${dotHtml}<span>${escapeHtml(label)}</span></span>`;
  }

  function renderCard({
    title = "",
    subtitle = "",
    headerRightHtml = "",
    bodyHtml = "",
    footerHtml = "",
    modifier = "",
    compact = false,
    borderlessHeader = false,
    extraClass = "",
    data = {},
  }) {
    const classes = ["rr-card"];
    if (modifier) {
      classes.push(`rr-card--${modifier}`);
    }
    if (compact) {
      classes.push("rr-card--compact");
    }
    if (extraClass) {
      classes.push(extraClass);
    }

    const hasHeader = Boolean(title || subtitle || headerRightHtml);
    const headerHtml = hasHeader
      ? `<div class="rr-card-header${borderlessHeader ? " rr-card-header--borderless" : ""}">
          <div class="rr-card-header-group">
            ${title ? `<h2 class="rr-card-title">${escapeHtml(title)}</h2>` : ""}
            ${subtitle ? `<p class="rr-card-subtitle">${escapeHtml(subtitle)}</p>` : ""}
          </div>
          ${headerRightHtml ? `<div class="rr-btn-group">${headerRightHtml}</div>` : ""}
        </div>`
      : "";

    const footerBlock = footerHtml ? `<div class="rr-card-footer">${footerHtml}</div>` : "";
    const dataAttrs = buildDataAttributesString(data);
    return `<section class="${classes.join(" ")}" ${dataAttrs}>${headerHtml}<div class="rr-card-body">${bodyHtml}</div>${footerBlock}</section>`;
  }

  function renderNavItem({
    viewId,
    label,
    icon,
    isActive = false,
    badgeText = "",
    badgeClass = "",
  }) {
    const badgeHtml = badgeText
      ? `<span class="rr-nav-badge ${escapeHtml(badgeClass)}" data-nav-badge="${escapeHtml(viewId)}">${escapeHtml(badgeText)}</span>`
      : `<span class="rr-nav-badge" data-nav-badge="${escapeHtml(viewId)}" hidden></span>`;

    return `
      <button
        type="button"
        class="rr-nav-item${isActive ? " is-active" : ""}"
        data-action="navigate-view"
        data-view="${escapeHtml(viewId)}"
        aria-current="${isActive ? "page" : "false"}"
        title="${escapeHtml(label)}"
      >
        <span class="rr-nav-icon">${renderIconSvg(icon, 16)}</span>
        <span class="rr-nav-label">${escapeHtml(label)}</span>
        ${badgeHtml}
      </button>
    `;
  }

  function renderTextField({
    id,
    label,
    value = "",
    type = "text",
    placeholder = "",
    hint = "",
    error = "",
    disabled = false,
    required = false,
    inputMode = "",
    min = "",
    max = "",
    step = "",
    maxLength = "",
    autocomplete = "off",
    data = {},
  }) {
    const inputAttrs = [
      `id="${escapeHtml(id)}"`,
      `name="${escapeHtml(id)}"`,
      `type="${escapeHtml(type)}"`,
      `class="rr-input${error ? " is-invalid" : ""}"`,
      `value="${escapeHtml(value)}"`,
      placeholder ? `placeholder="${escapeHtml(placeholder)}"` : "",
      inputMode ? `inputmode="${escapeHtml(inputMode)}"` : "",
      min !== "" ? `min="${escapeHtml(min)}"` : "",
      max !== "" ? `max="${escapeHtml(max)}"` : "",
      step !== "" ? `step="${escapeHtml(step)}"` : "",
      maxLength !== "" ? `maxlength="${escapeHtml(maxLength)}"` : "",
      autocomplete ? `autocomplete="${escapeHtml(autocomplete)}"` : "",
      disabled ? "disabled" : "",
      required ? "required" : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    return `
      <div class="rr-field">
        <label class="rr-field-label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>
        <input ${inputAttrs} />
        ${hint ? `<span class="rr-field-hint">${escapeHtml(hint)}</span>` : ""}
        ${error ? `<span class="rr-field-error" role="alert">${escapeHtml(error)}</span>` : ""}
      </div>
    `;
  }

  function renderSecretField({
    id,
    label,
    value = "",
    isRevealed = false,
    secretKey,
    placeholder = "",
    hint = "",
    error = "",
    disabled = false,
    data = {},
  }) {
    const inputAttrs = [
      `id="${escapeHtml(id)}"`,
      `name="${escapeHtml(id)}"`,
      `type="${isRevealed ? "text" : "password"}"`,
      `class="rr-input${error ? " is-invalid" : ""}"`,
      `value="${escapeHtml(value)}"`,
      placeholder ? `placeholder="${escapeHtml(placeholder)}"` : "",
      'autocomplete="off"',
      'spellcheck="false"',
      disabled ? "disabled" : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    const toggleButtonHtml = renderIconButton({
      icon: isRevealed ? "eye-off" : "eye",
      ariaLabel: isRevealed ? `Hide ${label}` : `Reveal ${label}`,
      size: "sm",
      variant: "ghost",
      disabled,
      data: {
        action: "toggle-secret-visibility",
        "secret-key": secretKey,
      },
    });

    return `
      <div class="rr-field">
        <label class="rr-field-label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>
        <div class="rr-secret-field">
          <input ${inputAttrs} />
          ${toggleButtonHtml}
        </div>
        ${hint ? `<span class="rr-field-hint">${escapeHtml(hint)}</span>` : ""}
        ${error ? `<span class="rr-field-error" role="alert">${escapeHtml(error)}</span>` : ""}
      </div>
    `;
  }

  function renderSelectField({
    id,
    label,
    options = [],
    selectedValue = "",
    hint = "",
    error = "",
    disabled = false,
    required = false,
    data = {},
  }) {
    const optionsHtml = options
      .map((opt) => {
        const isSelected = String(opt.value) === String(selectedValue);
        const extraData = opt.data ? buildDataAttributesString(opt.data) : "";
        return `<option value="${escapeHtml(opt.value)}"${isSelected ? " selected" : ""} ${extraData}>${escapeHtml(opt.label)}</option>`;
      })
      .join("");

    const selectAttrs = [
      `id="${escapeHtml(id)}"`,
      `name="${escapeHtml(id)}"`,
      `class="rr-select${error ? " is-invalid" : ""}"`,
      disabled ? "disabled" : "",
      required ? "required" : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    return `
      <div class="rr-field">
        ${label ? `<label class="rr-field-label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>` : ""}
        <select ${selectAttrs}>${optionsHtml}</select>
        ${hint ? `<span class="rr-field-hint">${escapeHtml(hint)}</span>` : ""}
        ${error ? `<span class="rr-field-error" role="alert">${escapeHtml(error)}</span>` : ""}
      </div>
    `;
  }

  function renderToggleSwitch({
    label,
    checked = false,
    disabled = false,
    ariaLabel = "",
    data = {},
  }) {
    const attrs = [
      'type="button"',
      `class="rr-toggle${checked ? " is-checked" : ""}"`,
      `aria-pressed="${checked ? "true" : "false"}"`,
      ariaLabel ? `aria-label="${escapeHtml(ariaLabel)}"` : "",
      disabled ? "disabled" : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    return `
      <button ${attrs}>
        <span class="rr-toggle-track" aria-hidden="true">
          <span class="rr-toggle-thumb"></span>
        </span>
        <span>${escapeHtml(label)}</span>
      </button>
    `;
  }

  function renderCheckboxField({ id, label, checked = false, disabled = false, data = {} }) {
    const attrs = [
      'type="checkbox"',
      `id="${escapeHtml(id)}"`,
      checked ? "checked" : "",
      disabled ? "disabled" : "",
      buildDataAttributesString(data),
    ]
      .filter(Boolean)
      .join(" ");

    return `
      <label class="rr-checkbox" for="${escapeHtml(id)}">
        <input ${attrs} />
        <span>${escapeHtml(label)}</span>
      </label>
    `;
  }

  function renderProgressBar({
    percent = 0,
    toneClass = "",
    size = "",
    ariaLabel = "Progress",
    data = {},
  }) {
    const clampedPercent = Math.max(0, Math.min(100, Number(percent) || 0));
    const trackClasses = ["rr-progress"];
    if (size === "sm") {
      trackClasses.push("rr-progress--sm");
    } else if (size === "lg") {
      trackClasses.push("rr-progress--lg");
    }
    const dataAttrs = buildDataAttributesString(data);
    return `
      <div
        class="${trackClasses.join(" ")}"
        role="progressbar"
        aria-label="${escapeHtml(ariaLabel)}"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow="${Math.round(clampedPercent)}"
        ${dataAttrs}
      >
        <div
          class="rr-progress-bar${toneClass ? ` ${escapeHtml(toneClass)}` : ""}"
          style="width: ${clampedPercent.toFixed(1)}%"
          data-live-bar="true"
        ></div>
      </div>
    `;
  }

  function renderStepper(steps, activeStepNumber) {
    const itemsHtml = steps
      .map((stepLabel, index) => {
        const stepNumber = index + 1;
        const stateClass =
          stepNumber < activeStepNumber
            ? "is-complete"
            : stepNumber === activeStepNumber
              ? "is-active"
              : "";
        return `
          <li class="rr-stepper-item ${stateClass}" aria-current="${stepNumber === activeStepNumber ? "step" : "false"}">
            <span class="rr-stepper-index">${stepNumber < activeStepNumber ? renderIconSvg("check", 12) : stepNumber}</span>
            <span class="rr-stepper-label">${escapeHtml(stepLabel)}</span>
          </li>
        `;
      })
      .join("");
    return `<ol class="rr-stepper" aria-label="Screenshot synchronization workflow steps">${itemsHtml}</ol>`;
  }

  function renderTimerDisplay({ text, size = "card", stateClass = "", data = {} }) {
    const classes = ["rr-timer", `rr-timer--${size}`];
    if (stateClass) {
      classes.push(stateClass);
    }
    return `<span class="${classes.join(" ")}" ${buildDataAttributesString(data)}>${escapeHtml(text)}</span>`;
  }

  function renderEmptyState({
    icon = "overview",
    title,
    description,
    actionsHtml = "",
    compact = false,
  }) {
    return `
      <div class="rr-empty-state${compact ? " rr-empty-state--compact" : ""}">
        <span class="rr-empty-icon">${renderIconSvg(icon, 18)}</span>
        <h3 class="rr-empty-title">${escapeHtml(title)}</h3>
        <p class="rr-empty-desc">${escapeHtml(description)}</p>
        ${actionsHtml ? `<div class="rr-empty-actions">${actionsHtml}</div>` : ""}
      </div>
    `;
  }

  function renderCallout({ tone = "info", message, title = "" }) {
    return `
      <div class="rr-callout rr-callout--${escapeHtml(tone)}" role="status">
        <div>
          ${title ? `<strong>${escapeHtml(title)}</strong> ` : ""}
          <span>${escapeHtml(message)}</span>
        </div>
      </div>
    `;
  }

  function renderSpinner(small = false) {
    return `<span class="rr-spinner${small ? " rr-spinner--sm" : ""}" aria-hidden="true"></span>`;
  }

  function renderLoadingSkeleton(kind = "card") {
    return `<div class="rr-skeleton rr-skeleton--${escapeHtml(kind)}" aria-hidden="true"></div>`;
  }

  function getTableStatusPresentation(tableLive, warningThresholdSeconds = 0) {
    if (tableLive.status === "error") {
      return {
        label: "Error",
        badgeTone: "error",
        dotClass: "is-error",
        timerClass: "is-error",
        progressClass: "is-error",
        cardClass: "is-error",
        isInWarningWindow: false,
      };
    }
    if (tableLive.status === "ready") {
      return {
        label: "Ready",
        badgeTone: "warning",
        dotClass: "is-ready",
        timerClass: "is-ready",
        progressClass: "is-ready",
        cardClass: "is-ready",
        isInWarningWindow: false,
      };
    }
    if (tableLive.status === "running") {
      const safeThreshold = Number(warningThresholdSeconds) || 0;
      const isInWarningWindow =
        safeThreshold > 0 &&
        tableLive.remainingSeconds > 0 &&
        tableLive.remainingSeconds <= safeThreshold;
      return {
        label: "Running",
        badgeTone: "accent",
        dotClass: "is-running",
        timerClass: "is-running",
        progressClass: isInWarningWindow ? "is-warning" : "",
        cardClass: "is-running",
        isInWarningWindow,
      };
    }
    if (tableLive.status === "empty") {
      return {
        label: "Empty",
        badgeTone: "neutral",
        dotClass: "is-offline",
        timerClass: "is-empty",
        progressClass: "is-idle",
        cardClass: "is-empty",
        isInWarningWindow: false,
      };
    }
    return {
      label: "Idle",
      badgeTone: "neutral",
      dotClass: "is-idle",
      timerClass: "is-idle",
      progressClass: "is-idle",
      cardClass: "is-idle",
      isInWarningWindow: false,
    };
  }

  function getConnectionStatusPresentation(railwaySnapshot) {
    const status = railwaySnapshot ? railwaySnapshot.status : "disconnected";
    if (status === "connected") {
      return {
        label: "Connected · 24/7",
        shortLabel: railwaySnapshot.activeFarmName
          ? `Synced: ${railwaySnapshot.activeFarmName}`
          : "Connected 24/7",
        pillClass: "is-connected",
        bannerClass: "is-connected",
        dotClass: "is-connected",
        badgeTone: "success",
      };
    }
    if (status === "connecting") {
      return {
        label: "Connecting...",
        shortLabel: "Connecting...",
        pillClass: "is-connecting",
        bannerClass: "is-connecting",
        dotClass: "is-connecting",
        badgeTone: "info",
      };
    }
    if (status === "authenticated_no_farm") {
      return {
        label: "Connected · Setup needed",
        shortLabel: "Create Discord farm",
        pillClass: "is-authenticated",
        bannerClass: "is-authenticated",
        dotClass: "is-warning",
        badgeTone: "warning",
      };
    }
    if (status === "failed") {
      return {
        label: "Connection failed",
        shortLabel: "Sync failed",
        pillClass: "is-failed",
        bannerClass: "is-failed",
        dotClass: "is-error",
        badgeTone: "error",
      };
    }
    return {
      label: "Disconnected · Local mode",
      shortLabel: "Local only",
      pillClass: "",
      bannerClass: "",
      dotClass: "is-offline",
      badgeTone: "neutral",
    };
  }

  function formatClockTimeOfDay(timestampMs) {
    if (!Number.isFinite(Number(timestampMs))) {
      return "—";
    }
    return new Date(Number(timestampMs)).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function createToastManager(regionElement) {
    const activeTimeouts = new Map();

    function dismissToast(toastElement, toastId) {
      if (activeTimeouts.has(toastId)) {
        window.clearTimeout(activeTimeouts.get(toastId));
        activeTimeouts.delete(toastId);
      }
      if (toastElement && toastElement.parentNode) {
        toastElement.parentNode.removeChild(toastElement);
      }
    }

    function showToast({ id, tone = "info", title = "", message = "" }) {
      if (!regionElement) {
        return;
      }
      const safeTone = ["success", "warning", "error", "info"].includes(tone) ? tone : "info";
      const toastId = id || Date.now();
      const toastElement = document.createElement("div");
      toastElement.className = `rr-toast rr-toast--${safeTone}`;
      toastElement.setAttribute("role", safeTone === "error" ? "alert" : "status");
      toastElement.innerHTML = `
        <div class="rr-toast-content">
          ${title ? `<span class="rr-toast-title">${escapeHtml(title)}</span>` : ""}
          ${message ? `<span class="rr-toast-message">${escapeHtml(message)}</span>` : ""}
        </div>
        <button type="button" class="rr-icon-btn rr-icon-btn--sm rr-icon-btn--ghost rr-toast-close" aria-label="Dismiss notification">
          ${renderIconSvg("close", 14)}
        </button>
      `;

      const closeButton = toastElement.querySelector(".rr-toast-close");
      if (closeButton) {
        closeButton.addEventListener("click", () => dismissToast(toastElement, toastId));
      }

      while (regionElement.children.length >= 4) {
        regionElement.removeChild(regionElement.firstElementChild);
      }
      regionElement.appendChild(toastElement);

      const timeoutId = window.setTimeout(() => {
        dismissToast(toastElement, toastId);
      }, 5200);
      activeTimeouts.set(toastId, timeoutId);
    }

    return { showToast };
  }

  function createConfirmationDialogController(backdropElement) {
    let activeConfirmCallback = null;
    let previouslyFocusedElement = null;

    function closeDialog() {
      if (!backdropElement) {
        return;
      }
      backdropElement.classList.remove("is-open");
      backdropElement.setAttribute("aria-hidden", "true");
      backdropElement.innerHTML = "";
      activeConfirmCallback = null;
      if (previouslyFocusedElement && typeof previouslyFocusedElement.focus === "function") {
        previouslyFocusedElement.focus();
      }
      previouslyFocusedElement = null;
    }

    function isOpen() {
      return Boolean(backdropElement && backdropElement.classList.contains("is-open"));
    }

    function openDialog({
      title,
      description,
      warningText = "",
      isDanger = false,
      impactItems = [],
      confirmLabel = "Confirm",
      cancelLabel = "Cancel",
      onConfirm,
    }) {
      if (!backdropElement) {
        return;
      }
      previouslyFocusedElement = document.activeElement;
      activeConfirmCallback = typeof onConfirm === "function" ? onConfirm : null;

      const impactListHtml =
        impactItems.length > 0
          ? `<ul class="rr-confirm-impact-list">
              ${impactItems
                .map((item) => {
                  const itemClass =
                    item.kind === "destructive"
                      ? "is-destructive"
                      : item.kind === "preserved"
                        ? "is-preserved"
                        : "";
                  const prefix =
                    item.kind === "destructive"
                      ? "Clears:"
                      : item.kind === "preserved"
                        ? "Keeps:"
                        : "Note:";
                  return `<li class="rr-confirm-impact-item ${itemClass}"><strong>${prefix}</strong> <span>${escapeHtml(item.text)}</span></li>`;
                })
                .join("")}
            </ul>`
          : "";

      const warningHtml = warningText
        ? `<div class="rr-confirm-warning${isDanger ? " is-danger" : ""}">${escapeHtml(warningText)}</div>`
        : "";

      backdropElement.innerHTML = `
        <div
          class="rr-dialog rr-confirm-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rrConfirmDialogTitle"
        >
          <div class="rr-dialog-header">
            <h2 class="rr-dialog-title" id="rrConfirmDialogTitle">${escapeHtml(title)}</h2>
            ${renderIconButton({
              icon: "close",
              ariaLabel: "Close dialog",
              size: "sm",
              variant: "ghost",
              data: { "dialog-action": "cancel" },
            })}
          </div>
          <div class="rr-dialog-body">
            <p>${escapeHtml(description)}</p>
            ${warningHtml}
            ${impactListHtml}
          </div>
          <div class="rr-dialog-footer">
            ${renderButton({
              label: cancelLabel,
              variant: "secondary",
              data: { "dialog-action": "cancel" },
            })}
            ${renderButton({
              label: confirmLabel,
              variant: isDanger ? "danger-solid" : "primary",
              data: { "dialog-action": "confirm" },
            })}
          </div>
        </div>
      `;

      backdropElement.classList.add("is-open");
      backdropElement.setAttribute("aria-hidden", "false");

      const cancelButton = backdropElement.querySelector('[data-dialog-action="cancel"].rr-btn');
      if (cancelButton) {
        cancelButton.focus();
      }
    }

    if (backdropElement) {
      backdropElement.addEventListener("click", (clickEvent) => {
        if (clickEvent.target === backdropElement) {
          closeDialog();
          return;
        }
        const actionButton = clickEvent.target.closest("[data-dialog-action]");
        if (!actionButton) {
          return;
        }
        const actionType = actionButton.dataset.dialogAction;
        if (actionType === "cancel") {
          closeDialog();
        } else if (actionType === "confirm") {
          const callbackToRun = activeConfirmCallback;
          closeDialog();
          if (callbackToRun) {
            callbackToRun();
          }
        }
      });
    }

    return { openDialog, closeDialog, isOpen };
  }

  const exportedPrimitives = {
    escapeHtml,
    renderIconSvg,
    renderButton,
    renderIconButton,
    renderStatusBadge,
    renderCard,
    renderNavItem,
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
    renderLoadingSkeleton,
    getTableStatusPresentation,
    getConnectionStatusPresentation,
    formatClockTimeOfDay,
    createToastManager,
    createConfirmationDialogController,
  };

  if (globalScope && typeof globalScope === "object") {
    globalScope.RobRunGrowRoom = globalScope.RobRunGrowRoom || {};
    globalScope.RobRunGrowRoom.primitives = exportedPrimitives;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exportedPrimitives;
  }
})(typeof window !== "undefined" ? window : globalThis);
