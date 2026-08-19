(() => {
  const HEARTBEAT_MS = 5_000;
  const SCAN_MS = 1_000;
  const DEBOUNCE_MS = 180;
  const MESSAGE_ALERT_MS = 10_000;
  const BASELINE_MS = 8_000;
  const baselineUntil = Date.now() + BASELINE_MS;
  let lastFingerprint = "";
  let lastSentAt = 0;
  let callStartedAt = null;
  let lastUnreadCount = null;
  let messageReceivedAt = null;
  let messageSender = null;
  let messagePreview = null;
  let lastToastFingerprint = null;
  let initialized = false;
  let timer = null;

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label", "aria-pressed", "title"] });
  window.addEventListener("pagehide", () => void send({ type: "disconnected", connected: false }));
  setInterval(scan, SCAN_MS);
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "toggle-teams-mute") return;
    sendResponse(toggleTeamsMute());
  });
  scan();

  function toggleTeamsMute() {
    const controls = visibleControls();
    const unmute = findControl(controls, /\bunmute\b|turn microphone on|mic(?:rophone)? off/);
    const mute = findControl(controls, /\bmute\b|turn microphone off|mic(?:rophone)? on/);
    const target = unmute || mute;
    if (!target) return { ok: false, error: "Teams microphone control is not visible" };
    target.click();
    scheduleScan();
    return { ok: true, action: unmute ? "unmute" : "mute" };
  }

  function scheduleScan() {
    clearTimeout(timer);
    timer = setTimeout(scan, DEBOUNCE_MS);
  }

  function scan() {
    const controls = visibleControls();
    const incoming = detectIncomingCall(controls);
    const unmute = findControl(controls, /\bunmute\b|turn microphone on|mic(?:rophone)? off/);
    const mute = findControl(controls, /\bmute\b|turn microphone off|mic(?:rophone)? on/);
    const leave = findControl(controls, /\b(?:leave|disconnect|end call)\b|hang[\s-]?up/);
    const callSurface = document.querySelector([
      '[data-tid*="calling-screen"]',
      '[data-tid*="call-screen"]',
      '[data-tid*="call-control"]',
      '[data-tid*="meeting-call"]',
      '[data-tid*="call-roster"]',
      '[aria-label*="calling screen" i]',
      '[aria-label*="call controls" i]',
      '[role="region"][aria-label*="call" i]',
    ].join(", "));
    const parsedDuration = detectDuration();
    const microphoneControl = mute || unmute;
    const isInCall = Boolean(
      (microphoneControl && leave)
      || (microphoneControl && callSurface)
      || (leave && callSurface)
      || (parsedDuration !== null && callSurface)
    );
    const isMuted = Boolean(unmute);
    const isSharing = Boolean(findControl(controls, /stop sharing|stop presenting|end presentation/));
    const cameraOffControl = findControl(controls, /turn camera on|start video|camera off/);
    const cameraOnControl = findControl(controls, /turn camera off|stop video|camera on/);
    const cameraOn = cameraOnControl ? true : cameraOffControl ? false : null;

    if (isInCall && !callStartedAt) callStartedAt = Date.now();
    if (!isInCall && !incoming) callStartedAt = null;
    const durationSeconds = parsedDuration ?? (callStartedAt ? Math.floor((Date.now() - callStartedAt) / 1_000) : 0);
    const presence = detectPresence();
    const unreadCount = detectUnreadCount();
    const toast = detectMessageToast();
    const toastFingerprint = toast ? `${toast.sender}\n${toast.preview}` : null;
    const establishingBaseline = Date.now() < baselineUntil;
    const newToast = !establishingBaseline && initialized && toastFingerprint && toastFingerprint !== lastToastFingerprint;
    if (lastUnreadCount === null || establishingBaseline) {
      lastUnreadCount = unreadCount;
    } else if (unreadCount > lastUnreadCount || newToast) {
      messageReceivedAt = Date.now();
      messageSender = toast?.sender || "Teams";
      messagePreview = toast?.preview || "New message";
      lastUnreadCount = unreadCount;
    } else {
      lastUnreadCount = unreadCount;
    }
    if (toastFingerprint) lastToastFingerprint = toastFingerprint;
    initialized = true;
    if (messageReceivedAt && Date.now() - messageReceivedAt >= MESSAGE_ALERT_MS) {
      messageReceivedAt = null;
      messageSender = null;
      messagePreview = null;
    }

    const state = {
      type: "state",
      connected: true,
      presence,
      callState: incoming ? "incoming" : isInCall ? "active" : "idle",
      isMuted: isInCall && isMuted,
      isSharing: isInCall && isSharing,
      cameraOn: isInCall ? cameraOn : null,
      callerName: incoming?.callerName || null,
      callStartedAt,
      durationSeconds,
      unreadCount,
      messageReceivedAt,
      messageSender,
      messagePreview,
      source: "teams-web",
    };
    const fingerprint = JSON.stringify(state);
    if (fingerprint !== lastFingerprint || Date.now() - lastSentAt >= HEARTBEAT_MS) {
      lastFingerprint = fingerprint;
      lastSentAt = Date.now();
      void send(state);
    }
  }

  function visibleControls() {
    return [...document.querySelectorAll('button, [role="button"]')]
      .filter(isVisible)
      .map((element) => ({ element, label: controlLabel(element) }))
      .filter((item) => item.label);
  }

  function findControl(controls, pattern) {
    return controls.find((item) => pattern.test(item.label))?.element || null;
  }

  function detectIncomingCall(controls) {
    const accept = findControl(controls, /accept(?: video| audio)? call|answer(?: call)?/);
    const decline = findControl(controls, /decline(?: call)?|reject(?: call)?/);
    if (!accept || !decline) return null;
    const dialog = accept.closest('[role="dialog"], [data-tid*="incoming"], [data-tid*="calling"]') || decline.parentElement;
    return { callerName: extractCallerName(dialog) };
  }

  function extractCallerName(root) {
    if (!root) return null;
    const candidates = [
      ...root.querySelectorAll('[data-tid*="caller"], [data-tid*="display-name"], h1, h2, h3, [role="heading"]'),
    ];
    for (const element of candidates) {
      const text = cleanText(element.textContent);
      if (!text || text.length > 48) continue;
      if (/incoming|teams|call|video|audio|accept|decline/i.test(text)) continue;
      return text;
    }
    return null;
  }

  function detectPresence() {
    const candidates = [
      document.querySelector('[data-tid="me-control-avatar-trigger"]'),
      document.querySelector('[data-tid="app-bar-profile-button"]'),
      document.querySelector('#personButton'),
      document.querySelector('[aria-label*="status" i][aria-label*="profile" i]'),
    ].filter(Boolean);
    const value = candidates.map(controlLabel).join(" ");
    if (/do not disturb|\bdnd\b/i.test(value)) return "dnd";
    if (/available/i.test(value)) return "available";
    if (/be right back|away/i.test(value)) return "away";
    if (/\bbusy\b/i.test(value)) return "busy";
    if (/offline|appear offline/i.test(value)) return "offline";
    return "unknown";
  }

  function detectDuration() {
    const candidates = document.querySelectorAll('[data-tid*="duration"], [data-tid*="timer"], time[datetime]');
    for (const element of candidates) {
      if (!isVisible(element)) continue;
      const match = cleanText(element.textContent)?.match(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/);
      if (!match) continue;
      return (Number(match[1] || 0) * 3_600) + (Number(match[2]) * 60) + Number(match[3]);
    }
    return null;
  }

  function detectUnreadCount() {
    const counts = [];
    const titleMatch = document.title.match(/^\((\d+)\)/);
    if (titleMatch) counts.push(Number(titleMatch[1]));
    const candidates = document.querySelectorAll('[aria-label], [title], [data-tid*="badge"]');
    for (const element of candidates) {
      const value = cleanText([
        element.getAttribute("aria-label"),
        element.getAttribute("title"),
        element.getAttribute("data-tid")?.includes("badge") ? element.textContent : "",
      ].filter(Boolean).join(" "));
      const match = value.match(/\b(\d+)\s+(?:chats?\s+with\s+new\s+messages?|new\s+(?:chats?|messages?)|unread\s+(?:chats?|messages?))\b/i);
      if (match) counts.push(Number(match[1]));
    }
    return counts.length ? Math.max(...counts) : 0;
  }

  function detectMessageToast() {
    const roots = [...document.querySelectorAll([
      '[data-tid*="notification-toast"]',
      '[data-tid*="message-toast"]',
      '[data-tid*="toast"]',
      '[role="alert"]',
    ].join(", "))].filter(isVisible);
    for (const root of roots.reverse()) {
      const raw = cleanText(root.innerText || root.textContent);
      if (!raw || raw.length > 300 || !/message|chat|sent|replied/i.test(raw)) continue;
      const senderElement = root.querySelector('[data-tid*="sender"], [data-tid*="display-name"], [data-tid*="title"], strong, b');
      const previewElement = root.querySelector('[data-tid*="message"], [data-tid*="content"], [data-tid*="body"], p');
      const lines = String(root.innerText || "").split(/\n+/).map(cleanText).filter(Boolean);
      const sender = cleanText(senderElement?.textContent || lines[0] || "Teams").slice(0, 48);
      const preview = cleanText(previewElement?.textContent || lines.find((line) => line !== sender && !/new message|notification/i.test(line)) || "New message").slice(0, 120);
      if (sender && preview) return { sender, preview };
    }
    return null;
  }

  function controlLabel(element) {
    return cleanText([
      element.getAttribute("aria-label"),
      element.getAttribute("title"),
      element.getAttribute("data-tid"),
      element.textContent,
    ].filter(Boolean).join(" ")).toLowerCase();
  }

  function isVisible(element) {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  }

  function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  async function send(state) {
    try {
      await chrome.runtime.sendMessage({ type: "teams-state", state });
    } catch {
      // The extension can reload while this Teams tab stays open.
    }
  }
})();
