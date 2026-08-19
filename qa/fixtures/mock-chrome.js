(() => {
  const moduleConfig = {
    teams: true,
    alarm: true,
    pomodoro: true,
    downloads: false,
    outlook: false,
    slack: false,
    discord: false,
    spotify: false,
    youtubeMusic: false,
    tidal: false,
  };
  const state = {
    deviceConfig: { configured: true, url: "http://10.0.4.20/api" },
    deviceStatus: { connected: true, firmware: "25.0.0", error: null },
    buttonStatus: { connected: true },
    moduleConfig,
    alarmClock: { enabled: false, active: false, time: "07:00" },
    pomodoro: { focusMinutes: 25, breakMinutes: 5, running: false, paused: false },
    providers: {},
    teamsConnected: true,
    activeCard: null,
  };
  const scene = new URLSearchParams(location.search).get("scene");
  if (scene === "focus") state.activeCard = { id: "pomodoro", kind: "pomodoro", title: "FOCUS", subtitle: "RUNNING", remainingSeconds: 1476, progress: 0.016 };
  if (scene === "teams") state.activeCard = { id: "teams", kind: "teams", state: { callState: "active", callerName: "Sarah Chen", isMuted: false } };
  if (scene === "media") state.activeCard = { id: "spotify", kind: "media", provider: "spotify", title: "MIDNIGHT CITY", subtitle: "M83", currentSeconds: 104, durationSeconds: 244 };
  if (scene === "alarm") state.activeCard = { id: "alarm", kind: "alarm", title: "WAKE UP", subtitle: "START TO SNOOZE", active: true };
  const permissionCalls = [];

  const runtime = {
    getManifest: () => ({ version: "0.5.0" }),
    getURL: (path) => new URL(`../../${path}`, location.href).href,
    sendMessage: async (message) => {
      if (message.type === "get-status") return structuredClone(state);
      if (message.type === "set-module") {
        moduleConfig[message.moduleId] = Boolean(message.enabled);
        return { ok: true, moduleConfig: { ...moduleConfig } };
      }
      if (message.type === "configure-device") return { ok: true, deviceStatus: state.deviceStatus };
      if (message.type === "navigate") return { ok: true };
      if (message.type === "pomodoro-action") {
        if (message.action === "start") state.pomodoro.running = true;
        if (message.action === "pause") { state.pomodoro.running = false; state.pomodoro.paused = true; }
        return { ok: true, pomodoro: state.pomodoro };
      }
      if (message.type === "alarm-action" && message.action === "configure") {
        Object.assign(state.alarmClock, message.value);
        return { ok: true, alarmClock: state.alarmClock };
      }
      return { ok: true };
    },
  };
  const permissions = {
    contains: async (request) => permissionCalls.some((call) => call.type === "request" && JSON.stringify(call.request) === JSON.stringify(request)),
    request: async (request) => {
      permissionCalls.push({ type: "request", request });
      return document.body.dataset.denyPermission !== "true";
    },
    remove: async (request) => {
      permissionCalls.push({ type: "remove", request });
      return true;
    },
  };

  Object.assign(globalThis.chrome, { runtime, permissions });
  globalThis.__busyMock = { state, permissionCalls };
})();
