const moduleGlyphs = {
  teams: "T", alarm: "A", pomodoro: "F", downloads: "↓", outlook: "O", slack: "S",
  discord: "D", spotify: "●", youtubeMusic: "▶", tidal: "≋",
};

document.querySelector("#settings").addEventListener("click", openSettings);
document.querySelector("#setup").addEventListener("click", openSettings);
document.querySelector(".hardware-controls").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-nav]");
  if (!button) return;
  button.classList.add("pressed");
  await chrome.runtime.sendMessage({ type: "navigate", action: button.dataset.nav });
  setTimeout(() => button.classList.remove("pressed"), 160);
  await refresh();
});

await refresh();
setInterval(refresh, 1_000);

async function refresh() {
  try {
    const value = await chrome.runtime.sendMessage({ type: "get-status" });
    const configured = Boolean(value?.deviceConfig?.configured);
    const connected = Boolean(value?.deviceStatus?.connected);
    document.querySelector("#device-dot").classList.toggle("on", connected);
    document.querySelector("#device-label").textContent = connected ? "BUSY Bar online" : configured ? "BUSY Bar offline" : "BUSY Bar setup";
    document.querySelector("#input-label").textContent = value?.buttonStatus?.connected ? "Controls ready" : connected ? "Display ready" : "Not connected";
    document.querySelector("#setup").hidden = configured;
    renderHero(value);
    renderModules(value?.moduleConfig || {});
    showError(configured && !connected ? value?.deviceStatus?.error : null);
  } catch (error) {
    showError(error.message || String(error));
  }
}

function renderHero(value) {
  const card = value?.activeCard;
  const hero = document.querySelector("#hero");
  const title = document.querySelector("#active-title");
  const detail = document.querySelector("#active-detail");
  const progress = document.querySelector("#hero-progress");
  const live = document.querySelector("#live-dot");
  const kind = card?.kind || "clock";
  hero.dataset.kind = card?.provider || kind;
  live.classList.toggle("on", Boolean(card));
  if (!card) {
    title.textContent = "CLOCK";
    detail.textContent = "Native display";
    progress.style.width = "0%";
    return;
  }
  if (kind === "teams") {
    const state = card.state || {};
    title.textContent = state.callState === "incoming" ? "INCOMING" : state.isSharing ? "SHARING" : state.isMuted ? "MUTED" : state.callState === "active" ? "IN CALL" : "MESSAGE";
    detail.textContent = state.callerName || state.messageSender || "Microsoft Teams";
    progress.style.width = "100%";
    return;
  }
  title.textContent = card.kind === "pomodoro" ? formatDuration(card.remainingSeconds) : card.title || "ACTIVE";
  detail.textContent = card.kind === "pomodoro" ? `${card.title} · ${card.subtitle}` : card.subtitle || card.kind;
  const fraction = card.progress ?? (card.durationSeconds ? card.currentSeconds / card.durationSeconds : card.item?.totalBytes ? card.item.bytesReceived / card.item.totalBytes : 0);
  progress.style.width = `${Math.max(0, Math.min(100, Number(fraction || 0) * 100))}%`;
}

function renderModules(config) {
  const root = document.querySelector("#module-dots");
  root.replaceChildren(...Object.entries(config).filter(([, enabled]) => enabled).map(([id]) => {
    const span = document.createElement("span");
    span.dataset.module = id;
    span.textContent = moduleGlyphs[id] || id[0].toUpperCase();
    span.title = id;
    return span;
  }));
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function showError(message) {
  const element = document.querySelector("#error");
  element.hidden = !message;
  element.textContent = message || "";
}

function openSettings() {
  window.location.href = chrome.runtime.getURL("settings.html");
}
