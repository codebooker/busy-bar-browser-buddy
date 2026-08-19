(() => {
  if (globalThis.__busyBrowserHubAdapter) return;
  globalThis.__busyBrowserHubAdapter = true;

  const provider = providerForHost(location.hostname);
  if (!provider) return;

  const HEARTBEAT_MS = 5_000;
  const SCAN_MS = 1_000;
  const BASELINE_MS = 8_000;
  const baselineUntil = Date.now() + BASELINE_MS;
  let lastFingerprint = "";
  let lastSentAt = 0;
  let lastUnreadCount = null;
  let lastAlertFingerprint = null;
  let messageReceivedAt = null;
  let messageSender = null;
  let messagePreview = null;
  let initialized = false;
  let scanTimer = null;

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-label", "aria-pressed", "datetime", "title", "data-start", "data-start-time"],
  });

  window.addEventListener("pagehide", () => void send({ connected: false }));
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "hub-action") return;
    sendResponse(performAction(message.action, message.value));
  });

  setInterval(scan, SCAN_MS);
  for (const event of ["play", "pause", "timeupdate", "volumechange", "loadedmetadata"]) {
    document.addEventListener(event, scheduleScan, true);
  }
  scan();

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 160);
  }

  function scan() {
    const state = provider === "outlook"
      ? scanOutlook()
      : provider === "slack" || provider === "discord"
        ? scanMessages()
        : scanMedia();
    const fingerprint = JSON.stringify(state);
    if (fingerprint !== lastFingerprint || Date.now() - lastSentAt >= HEARTBEAT_MS) {
      lastFingerprint = fingerprint;
      lastSentAt = Date.now();
      void send(state);
    }
  }

  function scanOutlook() {
    const candidates = [];
    const now = Date.now();
    const nodes = document.querySelectorAll([
      "time[datetime]",
      "[data-start]",
      "[data-start-time]",
      "[data-event-start]",
      "[data-cal-start]",
      '[role="button"][aria-label*=" AM" i]',
      '[role="button"][aria-label*=" PM" i]',
    ].join(","));
    for (const node of nodes) {
      if (!isVisible(node)) continue;
      const rawTime = node.getAttribute("datetime")
        || node.getAttribute("data-start")
        || node.getAttribute("data-start-time")
        || node.getAttribute("data-event-start")
        || node.getAttribute("data-cal-start");
      const root = node.closest('[data-calitemid], [data-event-id], [data-itemid], [role="button"], li') || node;
      const label = clean(root.getAttribute("aria-label") || root.innerText || root.textContent);
      const startAt = parseTimestamp(rawTime) || parseClockFromLabel(label, now);
      if (!startAt || startAt < now - 60 * 60_000 || startAt > now + 7 * 24 * 60 * 60_000) continue;
      const titleNode = root.querySelector('[data-testid*="subject" i], [data-tid*="subject" i], [title], [role="heading"]');
      const title = clean(titleNode?.getAttribute("title") || titleNode?.textContent || eventTitleFromLabel(label));
      if (!title || /calendar|week|month|previous|next|today/i.test(title)) continue;
      const locationNode = root.querySelector('[data-testid*="location" i], [data-tid*="location" i]');
      const locationText = clean(locationNode?.textContent || "");
      const joinable = /\bjoin\b|teams meeting|online meeting/i.test(label)
        || Boolean(root.querySelector('a[href*="teams.microsoft.com"], button[aria-label*="join" i]'));
      candidates.push({ title, startAt, endAt: null, location: locationText || (joinable ? "Teams" : null), joinable });
    }
    candidates.sort((a, b) => a.startAt - b.startAt);
    return { connected: true, event: candidates[0] || null };
  }

  function scanMessages() {
    const unreadCount = detectUnreadCount();
    const alert = detectVisibleAlert();
    const alertFingerprint = alert ? `${alert.sender}\n${alert.preview}` : null;
    const establishingBaseline = Date.now() < baselineUntil;
    const countIncreased = lastUnreadCount !== null && unreadCount > lastUnreadCount;
    const newAlert = initialized && alertFingerprint && alertFingerprint !== lastAlertFingerprint;
    if (!establishingBaseline && (countIncreased || newAlert)) {
      messageReceivedAt = Date.now();
      messageSender = alert?.sender || providerLabel(provider);
      messagePreview = alert?.preview || "New message";
    }
    lastUnreadCount = unreadCount;
    if (alertFingerprint) lastAlertFingerprint = alertFingerprint;
    initialized = true;
    return {
      connected: true,
      unreadCount,
      messageReceivedAt,
      sender: messageSender,
      preview: messagePreview,
    };
  }

  function scanMedia() {
    const media = visibleMedia();
    const metadata = mediaMetadata();
    const pauseButton = findVisibleButton(/pause|stop playback/i);
    return {
      connected: true,
      title: metadata.title,
      artist: metadata.artist,
      playing: media ? !media.paused && !media.ended : Boolean(pauseButton),
      currentSeconds: finite(media?.currentTime),
      durationSeconds: finite(media?.duration),
      volume: media ? finite(media.volume) : 0,
    };
  }

  function performAction(action, value) {
    if (action === "volume") {
      const media = visibleMedia();
      if (!media) return { ok: false, error: "Player audio is not available" };
      media.volume = clamp(Number(value) || 0, 0, 1);
      scheduleScan();
      return { ok: true, action: "volume" };
    }
    if (action !== "primary") return { ok: false, error: "Unknown action" };
    if (provider === "outlook") {
      const join = findVisibleButton(/join(?: online| teams)?(?: meeting)?/i)
        || [...document.querySelectorAll('a[href*="teams.microsoft.com"]')].find(isVisible);
      if (join) join.click();
      return { ok: true, action: join ? "join" : "open-calendar" };
    }
    if (provider === "slack" || provider === "discord") {
      return { ok: true, action: "open-messages" };
    }
    const media = visibleMedia();
    if (media) {
      const wasPaused = media.paused;
      if (wasPaused) void media.play();
      else media.pause();
      scheduleScan();
      return { ok: true, action: wasPaused ? "play" : "pause" };
    }
    const control = findVisibleButton(/play|pause|stop playback/i);
    if (!control) return { ok: false, error: "Player control is not visible" };
    control.click();
    scheduleScan();
    return { ok: true, action: "play-pause" };
  }

  function detectUnreadCount() {
    const counts = [];
    const titleMatch = document.title.match(/^\((\d+)\)/);
    if (titleMatch) counts.push(Number(titleMatch[1]));
    for (const node of document.querySelectorAll('[aria-label*="unread" i], [data-testid*="unread" i], [class*="unread" i]')) {
      if (!isVisible(node)) continue;
      const text = clean(`${node.getAttribute("aria-label") || ""} ${node.textContent || ""}`);
      const match = text.match(/\b(\d+)\b/);
      if (match) counts.push(Number(match[1]));
      else if (/unread/i.test(text)) counts.push(1);
    }
    return counts.length ? Math.max(...counts) : 0;
  }

  function detectVisibleAlert() {
    const selectors = provider === "slack"
      ? '[role="alert"], [data-qa*="toast"], [data-qa*="notification"]'
      : '[role="alert"], [class*="toast" i], [class*="notification" i]';
    const roots = [...document.querySelectorAll(selectors)].filter(isVisible).reverse();
    for (const root of roots) {
      const lines = String(root.innerText || root.textContent || "").split(/\n+/).map(clean).filter(Boolean);
      if (!lines.length) continue;
      const senderNode = root.querySelector('strong, b, [data-qa*="sender"], [class*="username" i], [class*="sender" i]');
      const sender = clean(senderNode?.textContent || lines[0]).slice(0, 48);
      const preview = clean(lines.find((line) => line !== sender && !/notification|new message/i.test(line)) || "New message").slice(0, 120);
      if (sender && preview) return { sender, preview };
    }
    return null;
  }

  function mediaMetadata() {
    const selectors = {
      spotify: ['[data-testid="context-item-info-title"]', '[data-testid="context-item-info-subtitles"]'],
      youtubeMusic: ["ytmusic-player-bar .title", "ytmusic-player-bar .byline"],
      tidal: ['[data-test="footer-track-title"]', '[data-test="footer-track-artists"]'],
    }[provider] || [];
    const title = clean(document.querySelector(selectors[0])?.textContent || fallbackMediaTitle());
    const artist = clean(document.querySelector(selectors[1])?.textContent || "");
    return { title: title || providerLabel(provider), artist: artist || "Web player" };
  }

  function fallbackMediaTitle() {
    return clean(document.title)
      .replace(/\s*[|•-]\s*(Spotify|YouTube Music|TIDAL).*$/i, "")
      .replace(/^\(\d+\)\s*/, "");
  }

  function visibleMedia() {
    return [...document.querySelectorAll("audio, video")]
      .filter((element) => Number.isFinite(element.duration) || element.readyState > 0)
      .sort((a, b) => Number(!b.paused) - Number(!a.paused))[0] || null;
  }

  function findVisibleButton(pattern) {
    return [...document.querySelectorAll('button, [role="button"]')].find((node) => {
      if (!isVisible(node)) return false;
      return pattern.test(clean(`${node.getAttribute("aria-label") || ""} ${node.title || ""} ${node.textContent || ""}`));
    }) || null;
  }

  function eventTitleFromLabel(label) {
    return clean(label.split(/,|\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*(?:AM|PM)\b/i)[0]);
  }

  function parseTimestamp(value) {
    if (!value) return null;
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) return numeric < 10_000_000_000 ? numeric * 1_000 : numeric;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseClockFromLabel(label, now) {
    const match = label.match(/\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\b/i);
    if (!match) return null;
    let hours = Number(match[1]) % 12;
    if (match[3].toUpperCase() === "PM") hours += 12;
    const date = new Date(now);
    date.setHours(hours, Number(match[2] || 0), 0, 0);
    if (date.getTime() < now - 60 * 60_000) date.setDate(date.getDate() + 1);
    return date.getTime();
  }

  function providerForHost(host) {
    if (/outlook\.office(?:365)?\.com$/i.test(host)) return "outlook";
    if (/app\.slack\.com$/i.test(host)) return "slack";
    if (/discord\.com$/i.test(host)) return "discord";
    if (/open\.spotify\.com$/i.test(host)) return "spotify";
    if (/music\.youtube\.com$/i.test(host)) return "youtubeMusic";
    if (/listen\.tidal\.com$/i.test(host)) return "tidal";
    return null;
  }

  function providerLabel(value) {
    return ({ outlook: "Outlook", slack: "Slack", discord: "Discord", spotify: "Spotify", youtubeMusic: "YouTube Music", tidal: "TIDAL" })[value] || "Browser";
  }

  function isVisible(node) {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  }

  function finite(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : 0;
  }

  function clean(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  async function send(state) {
    try {
      await chrome.runtime.sendMessage({ type: "hub-provider-state", provider, state });
    } catch {
      // The extension may reload while a provider tab remains open.
    }
  }
})();
