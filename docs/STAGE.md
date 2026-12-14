# Stage — background console for the LED wall

A desktop app for the church's light operator: live moving backgrounds on the stage LED wall
(2000×640, fed by the ProPresenter PC), controlled by scenes and faders, linked with the
grandMA2 lights, working **without the internet**. Lives in this repository as `apps/stage`.

## 1. What it must do

- Play backgrounds live: the app's shader effects and uploaded video loops, up to 4 layers
  with opacity and blend, at the wall's size.
- Scenes (looks) with a fade time, GO to the next one, Blackout, Freeze, a Panic scene.
- Faders that change the picture while it plays — colour turn, colour strength, contrast,
  brightness, blur, glow, speed, a layer's level, scene crossfade — in groups (A, B) that
  move together, group masters and a grand master.
- Be driven by grandMA2 (onPC, Windows 10), a USB MIDI fader box and a Stream Deck.
- Only the operator and a helper can use it; the operator can do everything, the helper
  only plays scenes (GO, a scene, Blackout, Freeze, Panic).
- Russian, Lithuanian and English (the console design "A · Broadcast desk").
- Keep running through anything a Sunday can throw at it: no internet, a Wi-Fi drop, a
  reboot, a frozen graphics driver, a wrong tap.

## 2. Decisions

| Question                                | Decision                                                                                                                                                                                            | Why                                                                                                                                                                                                               |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New GitHub repository?                  | **No — `apps/stage` in this repo**, with its own release workflow                                                                                                                                   | It reuses the effect engine (`ShaderEffect.tsx`) and shared code; a separate repo would need a copy that drifts, or a published package. A tag `stage-v*` builds only the Stage installer.                        |
| Desktop or web?                         | **Electron desktop app** (+ the same pages on the local network)                                                                                                                                    | Needs to listen to the network (sACN / Art-Net are UDP — a web page can't), start with Windows, own a full-screen output window and run without internet. Electron = the Chrome engine the effects are built for. |
| Where does it run?                      | The grandMA2 PC if it has a graphics card and a spare output; else a second PC                                                                                                                      | Same PC: MIDI from grandMA2 through loopMIDI needs no network at all.                                                                                                                                             |
| Into ProPresenter how?                  | **Phase 1:** the output window on a screen output / capture, or OBS (Browser Source `http://127.0.0.1:7340/output`) + the NDI plugin → ProPresenter NDI input. **Later:** NDI straight from the app | Both work today without native code; built-in NDI needs the NDI SDK (native module) — added once the rest is proven.                                                                                              |
| Move the Design tab's background maker? | **Not in phase 1.** The stage app imports the engine from `apps/webapp` source; moving files into a shared package comes once Stage is in use                                                       | Moving 4 000-line files changes the church app that works; importing them gives the same result with no risk to it.                                                                                               |
| Internet sync                           | Later phase: fetch designs / loops from the church app, back up scenes, a "Stage operator" right there                                                                                              | Nothing on stage may depend on it.                                                                                                                                                                                |

## 3. How it is built

```
apps/stage
  src/common/   schema (zod) of the show, the live state and the commands; reducer (pure);
                i18n ru / en / lt; shared by the server and the pages
  src/core/     Node: show store (atomic JSON + backups), auth (pairing, tokens), DMX input
                (sACN + Art-Net), media (uploads, byte ranges), HTTP + WebSocket server
  src/ui/       React pages: /console (operator / helper), /output (the picture), /pair
  src/electron/ main process: starts the core, opens the windows, watchdog, power, autostart
  serve.ts      the same core without Electron (`node` + Chrome kiosk): the fallback
```

- **One source of truth:** the core (main process) holds the show and the live state. Pages
  send commands over a WebSocket; the core checks them (zod + role), applies them with the
  pure reducer, saves, and sends the new state to everyone.
- **Fades are timed by the clock, not by messages:** a GO sends "from scene X to Y, started
  at T, lasting D"; the output works out every frame itself, so a slow Wi-Fi can't make a
  fade stutter.
- **The output never waits for the network:** it keeps drawing the last state it had; it
  reconnects by itself (backoff 0.5 → 5 s).
- **Faders map to picture settings** applied on the whole program (CSS filter on the output:
  GPU) and to engine settings (speed, a layer's level).

## 4. Access

- **Roles:** operator (everything), helper (play only), output (the picture, read-only).
- **The PC itself** opens the console as operator (Electron passes a per-launch secret);
  `/output` is open only to the PC itself (`127.0.0.1`, for OBS) or a paired output device.
- **Other devices pair once:** the tablet opens `http://<pc>:7340`, gets a 6-digit code; the
  operator sees "Tablet wants to connect · code 482 913" and approves it as operator or
  helper. The tablet gets a random 32-byte key; the core keeps only its SHA-256. Pending
  requests expire in 2 minutes, at most 5 at a time; any device can be removed at once.
- Every command is checked on the core by role (`helper` → only `go`, `scene`, `blackout`,
  `freeze`, `panic`); the pages only hide buttons.
- Stream Deck (Companion) and other tools call `POST /api/command` with a paired key.

## 5. Hardware

- **grandMA2:** the background is patched as a fixture of 16 channels on universe U
  (default 12, start 1): faders 1–11, scene number, GO (a value over 50 % = go, once per
  push), Blackout, Freeze, Panic. Received as sACN (multicast `239.255.0.U` / unicast) or
  Art-Net (port 6454). **Latch on change:** a DMX value moves a fader only when it changes,
  so the console's own faders still work. **Lost signal:** values are held (nothing jumps).
  Two senders: the higher sACN priority wins.
- **MIDI** (Web MIDI in the console window on the PC): Learn = the next control moved is
  linked (CC → fader, note → button). Works with loopMIDI from grandMA2 onPC (MIDI notes /
  faders) and any USB fader box.
- **Stream Deck:** Bitfocus Companion, "Generic HTTP" → `POST /api/command`.

## 6. Reliability — the plan critiqued

| Risk                                           | What would happen                                                   | Answer in the plan                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows "Show animations" off / reduced motion | The engine stands still (it honours reduced motion) — a frozen wall | Stage mode in the engine ignores it; also ignores the phone quality settings                                                                                |
| Engine drawing smaller on a busy PC            | Soft picture on a 2000-px wall                                      | Stage mode: a pixel budget for the wall's full size, high-performance GPU                                                                                   |
| Graphics driver hang / renderer crash          | Black or frozen wall                                                | Output sends a heartbeat (frames drawn) every second; no frames for 5 s or a crash → the window reloads (~1 s); the last state comes back at once           |
| Power saving / screen saver                    | Wall goes black mid-service                                         | Power blocker (display sleep), background throttling off for the output window                                                                              |
| Reboot / power cut                             | Nothing on the wall                                                 | Starts with Windows, opens the output, restores the last scene                                                                                              |
| Corrupt save (power cut while writing)         | Show lost                                                           | Write to a temp file then rename (atomic); 10 rotating backups; checked by zod on load; a bad file → the newest good backup                                 |
| Wrong tap during the service                   | A wrong scene goes live                                             | Preview before GO; helpers can't edit; Panic scene is one button away; undo of the last 20 edits (later)                                                    |
| Network down                                   | Remote stops                                                        | PC console and output keep working; remotes reconnect by themselves                                                                                         |
| Two operators at once                          | Fight over a fader                                                  | Last move wins, every client sees it within a frame; the console shows who is connected                                                                     |
| grandMA sends garbage / two consoles           | Faders jump                                                         | Latch on change, priority, sACN preview packets ignored, Art-Net only from the chosen universe                                                              |
| A second copy started                          | Two apps fight for the port                                         | Single-instance lock: the second just focuses the first                                                                                                     |
| The app itself won't start (update broke it)   | No backgrounds                                                      | `serve` fallback (the same core in Node + Chrome kiosk); ProPresenter keeps recorded loops as the last backup; updates only by hand, never during a service |
| Fonts / scripts from the internet              | Blank console offline                                               | Everything bundled: fonts, engine, pages                                                                                                                    |
| Upload of a huge or bad file                   | Disk full / crash                                                   | Operator only, 500 MB limit, only video/image types, streamed to disk                                                                                       |
| Unknown device on the Wi-Fi                    | Takes over the wall                                                 | Pairing approved on the PC; keys hashed; command checks on the core                                                                                         |

## 7. Phases

1. **Now:** core (show, state, reducer, store, auth + pairing, DMX in, media, server), the
   console (design A, ru/lt/en, faders, groups, masters, scenes, layers, media bin, map
   mode with MIDI learn and DMX channels, devices), the output page (layers, fades,
   adjustments, heartbeat), the Electron shell, a Windows installer from GitHub Actions.
2. NDI output from the app (no OBS); output to several screens.
3. The effect studio and Living pictures inside Stage (engine moved to a shared package).
4. Sync with the church app (designs, loops, backups; the "Stage operator" right).
5. Show control extras: timecode / ProPresenter triggers, undo, scene thumbnails.

## 8. Testing before the first service

- On the PC: install, reboot, check it comes back by itself on the wall.
- Pull the network cable mid-scene: the wall must not change; the tablet reconnects.
- grandMA2: patch the fixture, move each channel, GO, Blackout; stop grandMA2 — nothing jumps.
- Kill the output from Task Manager: it must return within ~5 s.
- Run a whole rehearsal (2 h) watching the frame rate in the console's status bar.
