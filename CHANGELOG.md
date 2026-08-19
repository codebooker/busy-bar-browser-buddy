# Changelog

## 0.5.0-alpha.1 - 2026-08-18

- Renamed the product to BUSY Bar Browser Buddy and added a new BB icon system.
- Rebuilt Settings as a responsive consumer control center with Home, Apps, and Scenes pages.
- Kept the native clock as the idle state and made the priority behavior understandable in-product.
- Verified every production scene and stress-state variant in the BUSY Bar Emulator at the real 72×16 and 160×80 resolutions.
- Rebuilt the front timer lanes to prevent clipped glyphs and separated Teams and media OLED footers from rails, progress bars, and time labels.
- Added vertical display-bound and lane-overlap regression tests plus long-content, empty, failed, paused, armed, and closed-app QA fixtures.
- Added a compatibility cleanup for overlays left by older Browser Hub and Teams Bridge builds.
- Made the top LEDs red only when a Teams microphone is live, including while sharing.
- Preserved transactional module toggles and optional-permission rollback.

## 0.4.1-alpha.1 - 2026-08-17

- Rebuilt Settings as compact Device, Modules, and Studio views.
- Made every displayed module switch functional, including Teams, Alarm, and Focus.
- Added transactional optional-permission handling with rollback on failure or denial.
- Made disabling Teams release its scenes, disabling Alarm cancel pending alarms, and disabling Focus pause a running timer.
- Added module health labels, disabled-feature guidance, browser UI fixtures, and a repeatable live-device scene audit.
- Added an allowlisted release packager so development tests and fixtures are excluded from extension ZIPs.

## 0.4.0 - 2026-08-17

- Expanded Teams for BUSY Bar into the modular BUSY Browser Hub.
- Added alarm clock with red blinking top LEDs, generated speaker audio, nine-minute hardware snooze, and Back-button dismiss.
- Added focus/break timer and contextual rotary encoder navigation.
- Added optional Outlook Calendar, Slack, Discord, Spotify, YouTube Music, TIDAL, and browser-download adapters.
- Added a priority router that releases the display to the native clock while idle.
- Rebuilt the popup and Settings interface with an isolated live scene studio.
- Added full encoder protobuf decoding, physical display-bound tests, extension icons, CI, privacy disclosures, and browser-store listing copy.

## 0.3.0 - 2026-08-12

- Added direct BUSY Bar button support for Teams mute/unmute.
- Added Teams incoming-call, active-call, mute, sharing, and visible-message scenes.
- Added local device setup and display previews.
