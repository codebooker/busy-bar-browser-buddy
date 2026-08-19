# BUSY Bar Browser Buddy

Your browser, at a glance. BUSY Bar Browser Buddy turns a [BUSY Bar](https://busy.app/) into a friendly local-first companion for calls, alarms, focus sessions, meetings, messages, downloads, and music—without a desktop helper, terminal, or company administrator access.

> **Development status: alpha.** Teams calling and messaging have received the most real-world testing. Browser Buddy is under active hardware testing and is not yet a Chrome Web Store release.

The extension talks directly from Chrome or Edge to the BUSY Bar's local HTTP API. When nothing needs attention, it removes its overlay and the bar returns to its native clock.

## What works

| Module | What appears on the bar | Hardware action |
| --- | --- | --- |
| Microsoft Teams | Incoming caller, call timer, mute, sharing, and visible message alerts | Start/Stop mutes or unmutes an active call |
| Alarm clock | Daily alarm with a red blinking top LED and two-tone speaker alarm | Start/Stop snoozes 9 minutes; Back dismisses |
| Focus timer | Focus/break countdown and progress | Start/Stop starts or pauses |
| Outlook Calendar | Next visible event and a countdown inside 10 minutes | Start/Stop joins when a visible Join control exists |
| Browser downloads | Active progress, completion, and failure | Start/Stop opens a completed download |
| Slack and Discord | New-message sender and preview when exposed by a visible web notification | Start/Stop opens the web app |
| Spotify, YouTube Music, and TIDAL | Track, artist, progress, and playback state | Start/Stop plays/pauses; encoder controls volume in control mode |

Turn the rotary encoder to browse enabled cards. Press it to enter a card's control mode. Back leaves control mode or restores the clock.

## Requirements

- A BUSY Bar reachable over USB or the same local network.
- Google Chrome 120+, Microsoft Edge 120+, or a compatible Chromium browser.
- The web or browser-PWA version of any service you enable.

No Microsoft Graph login, Entra application, tenant-administrator approval, BUSY Cloud token, localhost server, or native helper is required.

## Install from GitHub

Until the extension is published in a browser store:

1. Download and extract the release ZIP, or choose **Code → Download ZIP** and extract it.
2. Open `chrome://extensions` or `edge://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the folder containing `manifest.json`.
5. Open **BUSY Bar Browser Buddy → Settings** and connect the bar.
6. Enable only the browser modules you want, then open or reload their web apps.

Developer mode must remain enabled for an unpacked extension. A browser-store build is planned so normal users can install and update it without these steps.

## Connect the BUSY Bar

- **USB:** keep `http://10.0.4.20/api`.
- **Wi-Fi:** enter the bar's LAN address ending in `/api`, such as `http://192.168.1.25/api`.

The browser asks for one-time access to the exact device origin you enter. A company policy can still block unpacked extensions or local-network requests.

## Hardware controls

- **Turn encoder:** browse enabled cards.
- **Press encoder:** enter/leave contextual control mode.
- **Back:** leave a card, restore the clock, or dismiss a ringing alarm.
- **Start/Stop:** perform the visible card's primary action.

Teams calls and ringing alarms have priority over manually browsed cards. Urgent calendar events, fresh messages, and download completion appear temporarily. A running focus timer or playing web player remains visible. Idle state always yields to the native clock.

## Alarm clock

The alarm is scheduled with Chrome's local alarm API. When it rings, the extension:

- renders the amber wake scene;
- asks the BUSY Bar to blink its top status LEDs red; and
- plays a locally generated two-tone alarm through the bar's speaker.

The sound is generated in the extension and uploaded directly to the bar's isolated asset folder; there is no downloaded audio file. Chrome/Edge and the extension must be running for the alarm to fire. Speaker loudness follows the BUSY Bar's own audio-volume setting.

## How browser modules work

This project deliberately avoids privileged company APIs. Each optional integration reads only the currently rendered interface of its own web app:

- **Teams:** supported in Teams Web and its browser-installed PWA, not the separate native desktop client.
- **Outlook:** keep Outlook Calendar open; only events represented in the visible web calendar can be detected.
- **Slack/Discord:** message details are shown only when the site exposes a visible notification. An unread-count increase can still produce a generic alert.
- **Media:** keep the supported web player open. Playback controls target its page audio/video element or visible player controls.
- **Downloads:** uses Chrome's optional downloads permission after you enable the module.

Web-app markup changes over time, so selectors may occasionally require maintenance.

## Browser permissions

| Permission | Why it is needed |
| --- | --- |
| `storage` | Saves device configuration, module choices, timers, and normalized current state locally. |
| `alarms` | Schedules the alarm clock and a low-frequency service heartbeat. |
| `scripting` | Registers the adapters for optional web modules after approval. |
| Teams host access | Supports the always-available Teams integration. |
| Optional provider host access | Added only when the corresponding module is enabled. |
| Optional `downloads` | Reads progress and opens a completed item when Downloads is enabled. |
| Optional HTTP/HTTPS device access | Connects only after the user enters and approves a BUSY Bar origin. |

The device host declaration must allow a runtime-selected USB/LAN address because its IP is not known in advance. The extension requests and uses only the origin entered in Settings.

## Privacy

BUSY Bar Browser Buddy has no analytics, advertising, telemetry, developer-operated backend, or external account system. It does not read browser cookies, login tokens, passwords, raw page HTML, message history, files, transcripts, recordings, or participant lists.

Normalized transient state stays in `chrome.storage.local`. Display, LED, audio, and input commands travel directly between the browser and the configured BUSY Bar. See [PRIVACY.md](PRIVACY.md) for the complete disclosure.

## Development

The extension is dependency-free at runtime. Node.js 20 or newer is recommended for tests:

```sh
npm test
npm run package
```

`npm run package` creates a store-shaped ZIP from an explicit runtime-file allowlist; tests and QA harnesses are excluded.

For UI work, `npm run qa:ui` serves the production popup and Settings markup with a deterministic mock extension state. With a development bar attached, `node qa/live-scene.mjs <scene>` sends one production scene at a time for visual inspection in the BUSY device page.

After changing source files, select **Reload** for the unpacked extension and reload any provider tabs. Device API behavior in this release was validated against BUSY Bar API `25.0.0`.

## Known limitations

- Native Teams, Slack, Discord, Outlook, and music desktop applications are outside a browser extension's visibility.
- Chrome must be running for alarms and live web integrations.
- Existing unread messages establish a startup baseline and do not alert retroactively.
- Sender, preview, calendar, and Join details appear only when the web app exposes them in visible UI.
- Corporate browser policy may prohibit extension installation or local device access.

## Security and license

Read [SECURITY.md](SECURITY.md) before reporting a sensitive issue. This project is licensed under the [GNU Affero General Public License v3.0](LICENSE).

Microsoft Teams, Outlook, Slack, Discord, Spotify, YouTube Music, TIDAL, and BUSY Bar are trademarks of their respective owners. This independent project is not affiliated with or endorsed by those companies.
