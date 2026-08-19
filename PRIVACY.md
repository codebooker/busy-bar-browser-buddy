# Privacy policy

Last updated: August 18, 2026

BUSY Bar Browser Buddy is a local-first browser extension that displays selected browser activity on a BUSY Bar connected to the user's computer or local network.

## Data the extension accesses

Core features may process:

- the configured BUSY Bar address and responses from its local API;
- alarm time, alarm state, focus durations, and enabled-module choices;
- BUSY Bar button and encoder events; and
- the metadata required to display a current scene.

When a user explicitly enables or opens a supported browser module, the extension may process the following visible web-app state:

- **Microsoft Teams:** incoming/active call state, mute, camera and sharing state, duration, a visible caller name, unread-count changes, and visible notification sender/preview text;
- **Outlook Calendar:** visible event title, start time, location, and whether a visible Join action exists;
- **Slack and Discord:** unread-count changes and sender/preview text from visible notifications;
- **Spotify, YouTube Music, and TIDAL:** visible track/artist text plus media playback position, duration, volume, and play/pause state; and
- **Chrome downloads:** filename, byte progress, completion/failure state, and the browser's numeric download ID.

## How data is used

Data is used only to choose a display scene and perform a user-requested hardware action. The extension sends display instructions, a locally generated alarm sound, and audio/LED commands directly to the configured BUSY Bar.

Contextual hardware actions may click a visible web control, focus the relevant tab, adjust a web player's volume, or ask Chrome to open a completed download.

## Storage and retention

The device address, connection state, module choices, alarm/focus settings, recent normalized provider state, and a small recent-download snapshot are stored in `chrome.storage.local`. They remain until the user changes them, clears extension storage, or removes the extension.

Transient alerts expire automatically. No state is sent to a developer-operated server.

## Data the extension does not collect

The extension has no developer-operated backend, analytics, advertising, or telemetry. The developer does not receive, sell, or share user data. The extension does not read or store:

- authentication tokens, browser cookies, account passwords, or payment information;
- raw page HTML or browsing history;
- complete chat history, email, calendar databases, or downloaded file contents;
- meeting transcripts or recordings; or
- participant or contact lists.

## Permissions and user control

Teams Web access is part of the core extension. Every other provider integration and Chrome downloads access is optional and requested only when the user enables that module. Disabling an optional module removes its associated permission.

Device access is also user initiated: after the user enters a BUSY Bar address, the extension requests permission for that exact HTTP or HTTPS origin.

USB-connected BUSY Bars normally use `http://10.0.4.20/api`. A Wi-Fi device may use unencrypted HTTP on the local network. Users should connect only to a device address they trust.

## Changes and questions

Material policy changes will be documented in this file with a new “Last updated” date. For non-sensitive privacy questions, open an issue in this GitHub repository. Follow [SECURITY.md](SECURITY.md) for sensitive reports, and never post personal notification content or credentials in a public issue.
