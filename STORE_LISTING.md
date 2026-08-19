# Browser store listing draft

## Name

BUSY Bar Browser Buddy

## Short description

Your browser, at a glance: calls, meetings, messages, downloads, music, focus, and alarms on BUSY Bar.

## Detailed description

Make the BUSY Bar the small dashboard your browser has been missing.

BUSY Bar Browser Buddy shows the things that deserve a glance without leaving a browser tab open on your main screen: Microsoft Teams calls and message alerts, a real speaker alarm with hardware snooze, focus sessions, Outlook meeting countdowns, browser downloads, Slack and Discord notifications, and web-player status for Spotify, YouTube Music, and TIDAL.

Use the bar itself to act: turn the encoder to browse, press it for contextual controls, use Back to return to the clock, and press the large Start/Stop button to mute a Teams call, snooze an alarm, pause a focus session, join a visible meeting, open a message/download, or play/pause music.

Local-first by design:

- no cloud relay or developer account;
- no Microsoft Graph or company-admin approval;
- no native helper or localhost server;
- no analytics or advertising; and
- optional services stay disabled until you enable and approve them.

When there is nothing useful to show, the extension releases its overlay and the BUSY Bar's native clock returns.

Requires a BUSY Bar reachable over USB or the local network. Web integrations require their browser/web-PWA versions to remain open. Chrome must remain running for the alarm clock.

## Category

Productivity

## Single purpose

Display and control time-sensitive browser activity on a user-owned BUSY Bar.

## Permission justifications

- `storage`: local device address, settings, timers, and normalized current state.
- `alarms`: user-configured alarm clock and service heartbeat.
- `scripting`: injects an adapter only for a provider the user enables.
- Teams hosts: core Teams Web call and notification integration.
- Optional hosts: exact provider origins enabled by the user and the user-entered BUSY Bar origin.
- Optional downloads: progress/completion and the user-triggered Open action.

## Privacy disclosure summary

The extension processes visible provider metadata locally and sends rendered instructions directly to the configured BUSY Bar. It has no analytics, ads, telemetry, remote code, or developer-operated server. Full policy: `PRIVACY.md` in the public repository.

## Screenshot plan

1. Popup on the native-clock state with hardware navigation.
2. Settings with alarm and focus controls.
3. BUSY Bar incoming Teams call.
4. BUSY Bar alarm with speaker/LED callouts.
5. Calendar, download, message, and media scene montage.
