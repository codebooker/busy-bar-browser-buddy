const ELEMENT_TIMEOUT_SECONDS = 12;

const COLORS = {
  black: "#000000FF",
  white: "#FFFFFFFF",
  green: "#8DD84BFF",
  blue: "#5277FFFF",
  amber: "#FFB000FF",
  red: "#FF344FFF",
  dim: "#1B2028FF",
  teamsNavy: "#101128FF",
  incomingGreen: "#8DD84BFF",
  incomingGreenLight: "#B9EE7CFF",
  incomingGreenDark: "#315E1BFF",
  mutedText: "#747887FF",
};

export function shouldUseTeamsScene(state) {
  const teams = state.teams;
  if (!teams?.isFresh) return false;
  return teams.callState === "incoming" || teams.callState === "active" || teams.isSharing || teams.hasFreshMessage;
}

export function buildTeamsScene(state, now = Date.now()) {
  const teams = state.teams;
  if (teams.callState === "incoming") return incomingScene(teams);
  if (teams.isSharing) return callScene(teams, "sharing", now);
  if (teams.callState === "active" && teams.isMuted) return callScene(teams, "muted", now);
  if (teams.callState === "active") return callScene(teams, "live", now);
  return messageScene(teams);
}

function incomingScene(teams) {
  const caller = teams.callerName || "Teams caller";
  const elements = [
    rectangle("front-bg", "front", 0, 0, 72, 16, COLORS.teamsNavy),
    gradientRectangle("front-accent", "front", 0, 0, 4, 16, [COLORS.incomingGreenLight, COLORS.incomingGreenDark]),
    scrollingLabel("front-caller", "front", caller, 9, 2, COLORS.white, "tiny", "top_left", 61),
    label("front-status", "front", "INCOMING CALL", 9, 9, COLORS.incomingGreen, "tiny", "top_left"),
    rectangle("back-bg", "back", 0, 0, 160, 80, COLORS.black),
    rectangle("back-top-bg", "back", 0, 0, 160, 12, COLORS.white),
    label("back-top", "back", "INCOMING", 4, 6, COLORS.black, "small", "mid_left"),
    scrollingLabel("back-caller", "back", caller, 80, 37, COLORS.white, "extra_large", "center", 148),
    label("back-detail", "back", "TEAMS CALL", 80, 57, COLORS.mutedText, "small", "center"),
    rectangle("back-rail", "back", 20, 68, 120, 2, COLORS.white),
  ];
  const result = scene("teams-incoming", "INCOMING", COLORS.incomingGreen, 96, elements);
  result.request.led_notification_color = COLORS.incomingGreen;
  return result;
}

function callScene(teams, kind, now) {
  const elapsed = teams.durationSeconds || (teams.callStartedAt ? Math.max(0, Math.floor((now - teams.callStartedAt) / 1_000)) : 0);
  const clock = formatDuration(elapsed);
  if (kind === "sharing") {
    const result = scene("teams-sharing", "SHARING", COLORS.red, 96, baseElements({
      frontBackground: COLORS.red,
      frontLabel: "SHARING",
      frontColor: COLORS.black,
      backTop: "IN CALL",
      backClock: clock,
      backMainBackground: COLORS.white,
      backMain: "SHARING",
      backMainColor: COLORS.black,
      backDetail: teams.isMuted ? "MIC MUTED" : "MIC LIVE",
    }));
    if (!teams.isMuted) result.request.led_notification_color = COLORS.red;
    return result;
  }
  if (kind === "muted") {
    return scene("teams-muted", "MUTED", COLORS.amber, 96, baseElements({
      frontBackground: COLORS.amber,
      frontLabel: "MUTED",
      frontColor: COLORS.black,
      backTop: "IN CALL",
      backClock: clock,
      backMainBackground: COLORS.white,
      backMain: "MUTED",
      backMainColor: COLORS.black,
      backDetail: teams.isSharing ? "SHARING" : cameraText(teams),
    }));
  }
  const caller = teams.callerName || "Teams call";
  const elements = [
    rectangle("front-bg", "front", 0, 0, 72, 16, COLORS.teamsNavy),
    gradientRectangle("front-accent", "front", 0, 0, 4, 16, ["#F04A68FF", "#8B2038FF"]),
    scrollingLabel("front-caller", "front", caller, 9, 2, COLORS.mutedText, "tiny", "top_left", 61),
    label("front-timer", "front", clock, 9, 8, COLORS.white, "small", "top_left"),
    ...baseElements({
      backTop: "IN CALL",
      backClock: clock,
      backMain: "MIC LIVE",
      backDetail: cameraText(teams),
    }).filter((element) => element.display === "back"),
  ];
  const result = scene("teams-live", `${caller}: ${clock}`, COLORS.red, 96, elements);
  result.request.led_notification_color = COLORS.red;
  return result;
}

function messageScene(teams) {
  const count = badgeCount(teams.unreadCount);
  const sender = teams.messageSender || "Teams";
  const preview = teams.messagePreview || "New message";
  const badgeWidth = count.length === 1 ? 12 : 16;
  const badgeX = 70 - badgeWidth;
  const elements = [
    rectangle("front-bg", "front", 0, 0, 72, 16, COLORS.teamsNavy),
    gradientRectangle("front-accent", "front", 0, 0, 4, 16, ["#7B83EBFF", "#2E3180FF"]),
    gradientRectangle("front-badge", "front", badgeX, 3, badgeWidth, 10, ["#5B5FC7FF", "#7B83EBFF"], 3),
    label("front-count", "front", count, badgeX + badgeWidth / 2, 8, COLORS.white, "small"),
    scrollingLabel("front-who", "front", sender, 9, 2, "#E8EBFAFF", "tiny", "top_left", badgeX - 12),
    scrollingLabel("front-preview", "front", preview, 9, 9, "#AEB4F2FF", "tiny", "top_left", badgeX - 12),
    rectangle("back-bg", "back", 0, 0, 160, 80, COLORS.black),
    gradientRectangle("back-accent", "back", 0, 0, 7, 80, [COLORS.white, "#555555FF"]),
    label("back-top", "back", "TEAMS MESSAGE", 13, 8, COLORS.white, "small", "mid_left"),
    label("back-count", "back", `${count} UNREAD`, 154, 8, COLORS.white, "small", "mid_right"),
    scrollingLabel("back-who", "back", sender, 14, 30, COLORS.white, "extra_large", "mid_left", 140),
    scrollingLabel("back-preview", "back", preview, 14, 58, COLORS.white, "small", "mid_left", 140),
    rectangle("back-rail", "back", 14, 70, 140, 2, COLORS.white),
  ];
  return scene("teams-message", `${sender}: ${preview}`, COLORS.blue, 88, elements);
}

function baseElements(options) {
  const frontBackground = options.frontBackground || COLORS.black;
  const backMainBackground = options.backMainBackground || COLORS.black;
  return [
    rectangle("front-bg", "front", 0, 0, 72, 16, frontBackground),
    rectangle("front-top", "front", 0, 0, 72, 1, options.frontTop || frontBackground),
    rectangle("front-bottom", "front", 0, 15, 72, 1, options.frontBottom || frontBackground),
    rectangle("front-left", "front", 0, 0, options.frontLeft === COLORS.green ? 14 : 2, 16, options.frontLeft || frontBackground),
    rectangle("front-right", "front", 70, 0, 2, 16, options.frontRight || frontBackground),
    ...messageIcon(options.frontIconColor || frontBackground, options.frontIconDots || frontBackground, frontBackground),
    label("front-label", "front", options.frontLabel || "TEAMS", options.frontLabelX || 36, 8, options.frontColor || COLORS.white, options.frontLabel?.length > 11 ? "condensed" : "normal"),
    rectangle("back-bg", "back", 0, 0, 160, 80, COLORS.black),
    rectangle("back-top-bg", "back", 0, 0, 160, 12, options.backTop === "INCOMING CALL" ? COLORS.white : COLORS.black),
    label("back-top", "back", options.backTop || "TEAMS", 4, 6, options.backTop === "INCOMING CALL" ? COLORS.black : COLORS.white, "small", "mid_left"),
    label("back-clock", "back", options.backClock || " ", 156, 6, COLORS.white, "small", "mid_right"),
    rectangle("back-main-bg", "back", 20, 23, 120, 36, backMainBackground),
    label("back-main", "back", options.backMain || "TEAMS", 80, 41, options.backMainColor || COLORS.white, "extra_large", "center", options.backMainWidth),
    label("back-detail", "back", options.backDetail || " ", 80, 64, COLORS.white, "small", "center"),
    label("back-bottom-left", "back", options.backBottomLeft || "CAM OFF", 4, 75, COLORS.white, "tiny", "bottom_left"),
    label("back-bottom-right", "back", options.backBottomRight || "BUSY BAR", 156, 75, COLORS.white, "tiny", "bottom_right"),
    rectangle("back-rail", "back", 20, 70, 120, 2, options.backRail || COLORS.dim),
  ];
}

function messageIcon(color, dotColor, background) {
  return [
    rectangle("front-icon-body", "front", 5, 4, 11, 7, color),
    rectangle("front-icon-inner", "front", 7, 6, 7, 3, color === background ? background : COLORS.black),
    rectangle("front-icon-tail", "front", 7, 11, 3, 2, color),
    rectangle("front-icon-dot-1", "front", 8, 7, 1, 1, dotColor),
    rectangle("front-icon-dot-2", "front", 10, 7, 1, 1, dotColor),
    rectangle("front-icon-dot-3", "front", 12, 7, 1, 1, dotColor),
  ];
}

function scene(kind, displayLabel, accent, priority, elements) {
  return {
    kind,
    label: displayLabel,
    accent,
    request: { application_name: "browser_buddy", priority, elements },
  };
}

function label(id, display, text, x, y, color, font, align = "center", width) {
  const element = {
    id,
    timeout: ELEMENT_TIMEOUT_SECONDS,
    type: "text",
    text: printable(text),
    x,
    y,
    font,
    color,
    align,
    display,
  };
  if (width) {
    element.width = width;
    element.scroll_rate = 45;
    element.scroll_start_delay = 1_200;
    element.scroll_repeat_delay = 2_000;
  }
  return element;
}

function rectangle(id, display, x, y, width, height, color) {
  return {
    id,
    timeout: ELEMENT_TIMEOUT_SECONDS,
    type: "rectangle",
    x,
    y,
    align: "top_left",
    width,
    height,
    fill: "solid",
    fill_colors: [color],
    border_width: 0,
    display,
  };
}

function gradientRectangle(id, display, x, y, width, height, colors, radius = 0) {
  return {
    id,
    timeout: ELEMENT_TIMEOUT_SECONDS,
    type: "rectangle",
    x,
    y,
    align: "top_left",
    width,
    height,
    radius,
    fill: "gradient_v",
    fill_colors: colors,
    border_width: 0,
    display,
  };
}

function scrollingLabel(id, display, text, x, y, color, font, align, width) {
  return {
    ...label(id, display, text, x, y, color, font, align),
    width,
    scroll_rate: 900,
    scroll_start_delay: 1_200,
    scroll_repeat_delay: 2_500,
  };
}

function badgeCount(value) {
  const count = Math.max(1, Math.floor(Number(value) || 1));
  return count > 9 ? "9+" : String(count);
}

function cameraText(teams) {
  if (teams.cameraOn === true) return "CAM LIVE";
  if (teams.cameraOn === false) return "CAM OFF";
  return "TEAMS CALL";
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const rest = total % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}`;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function printable(value) {
  return String(value || " ").replace(/[^\x20-\x7E]/g, "?").replace(/\s+/g, " ").slice(0, 80) || " ";
}
