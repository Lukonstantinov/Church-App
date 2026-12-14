# Church Youth App

A Telegram bot and Mini App for church youth groups: members, roll-call attendance, group treasury and donations, and inactivity check-ins. It runs free on Cloudflare (Workers + D1).

See [docs/PLAN.md](docs/PLAN.md) for the full design and roadmap.

## Structure

```
apps/worker    Cloudflare Worker: REST API (/api), Telegram bot webhook (/bot), cron jobs
apps/webapp    React Mini App (served by the Worker as static assets)
apps/stage     Stage console: offline Windows app for the LED wall backgrounds (docs/STAGE.md)
packages/shared  Types, Russian UI strings, shared helpers
scripts/       Deploy and development helpers
```

## Setup (once)

### 1. Telegram

1. In **@BotFather**, send `/newbot` twice: a **test bot** for staging and the **real bot** for production. Save both tokens.
2. Get your numeric Telegram ID from **@userinfobot**, plus the ID of a second admin you trust.
3. _Optional, needed later for `?startapp=` deep links:_ after the first deploy, in @BotFather → `/mybots` → your bot → **Bot Settings → Configure Mini App → Enable Mini App**, and paste that bot's own Worker URL (staging URL for the test bot, production URL for the real bot). The menu button and "Open app" button already work without this.

### 2. Cloudflare (free plan)

1. Create an account at <https://dash.cloudflare.com>.
2. Open **Workers & Pages** once and choose a `workers.dev` subdomain. This is required before the first deploy.
3. **My Profile → API Tokens → Create Token**: use the **Edit Cloudflare Workers** template and add the permission **Account → D1 → Edit**.
4. Copy the token and your **Account ID** (shown on the Workers & Pages overview).

### 3. GitHub secrets

Add these under **Settings → Secrets and variables → Actions → New repository secret**:

| Secret                   | Value                                                                   |
| ------------------------ | ----------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`   | token from step 2                                                       |
| `CLOUDFLARE_ACCOUNT_ID`  | account ID from step 2                                                  |
| `BOT_TOKEN_STAGING`      | test bot token                                                          |
| `BOT_TOKEN_PROD`         | real bot token                                                          |
| `WEBHOOK_SECRET_STAGING` | any random string of 32+ characters                                     |
| `WEBHOOK_SECRET_PROD`    | a different random string of 32+ characters                             |
| `ADMIN_TELEGRAM_IDS`     | comma-separated Telegram IDs of church admins, e.g. `12345678,87654321` |

Optional **variables** (same page, _Variables_ tab): `APP_URL_STAGING` / `APP_URL_PROD`, only if you use a custom domain.

Never commit tokens or paste them into chats.

### 4. Deploy

- **Staging:** every push to `master` deploys automatically. The workflow creates the D1 database, runs migrations, deploys the Worker, uploads secrets and registers the bot webhook.
- **Production:** **Actions → Deploy → Run workflow → production**.

Check the result: open your bot in Telegram, send `/start` and tap **Открыть приложение** (Open app).

## Development

Requirements: Node 22+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
pnpm typecheck && pnpm lint && pnpm test

# Local API + bot (http://localhost:8787), serving the built Mini App
cp apps/worker/.dev.vars.example apps/worker/.dev.vars   # fill in a test bot token
pnpm --filter worker db:migrate:local
pnpm build && pnpm dev:worker
```

To open the Mini App in a normal browser, generate signed test login data:

```sh
BOT_TOKEN=<same as .dev.vars> pnpm tsx scripts/dev-init-data.ts 12345678 Имя
# then open http://localhost:8787/#tgWebAppData=<url-encoded output>&tgWebAppVersion=8.0
```

Stage console without Electron (any computer, for trying it out):

```sh
pnpm --filter stage build && pnpm --filter stage serve
# prints the console link (with its key), /output for the wall and /pair links for phones
```

The Windows installer is built by GitHub Actions → «Stage installer» → Run workflow; download
`Stage-Setup` from the run.

Database schema changes: edit `apps/worker/src/db/schema.ts`, then `pnpm --filter worker db:generate` and commit the new file in `apps/worker/migrations/`.

## Stage console: connecting it in the hall

The Stage app (`apps/stage`) plays moving backgrounds for the 2000×640 LED wall. It needs no
internet: everything runs on the church's own cables and Wi-Fi. Plan and reliability notes:
[docs/STAGE.md](docs/STAGE.md).

### The scheme

ProPresenter stays the only thing that feeds the wall. Stage's picture goes **into**
ProPresenter as a live video, so lyrics and slides lie on top of the moving background, and
if the Stage PC ever stops, ProPresenter carries on with its own backgrounds.

```
PICTURE (video cables)

  Stage PC (ASUS)                 ProPresenter PC                LED processor        LED wall
  backgrounds  ──HDMI──▶ [USB capture] ──USB 3──▶  background +  ──HDMI/DVI──▶  (as now)  ══LED cable══▶  2000×640
                          card                      lyrics on top                   (as now)

CONTROL (ordinary network, one switch)

                     ┌───────────────── network switch ─────────────────┐
                     │                │                 │                │
                Stage PC        grandMA2 PC       ProPresenter PC    Wi-Fi router
                (port 7340)     sends sACN/Art-Net  (optional)        team only: phones /
                                                                      tablet for the console
```

The cable between the LED processor and the wall is **not** a network cable, even though it
looks like one. Never plug it into the switch, and never plug the switch into the processor's
LED outputs.

### What to buy

- A USB 3 HDMI capture card that takes 1920×1080 at 60 Hz (a known brand such as Elgato
  Cam Link 4K or HD60 X is safest; cheap unbranded ones can drop frames).
- A gigabit network switch (5–8 ports) and network cables to each PC.
- If you don't have one yet, a Wi-Fi router for the team only, plugged into the switch (its
  own name and password, no guests).

### Step by step

1. **Stage PC → capture card.** Connect the ASUS's HDMI output to the capture card, and the card
   to a USB 3 (blue) port on the ProPresenter PC.
2. **Stage PC display.** Windows → Settings → Display: the HDMI screen is display 2, set to
   1920×1080, 60 Hz, scale 100 %, "Extend these displays". In Stage: menu **Stage → «Экран для
   фона»** → pick that display. The wall picture opens there full screen.
3. **Wall size in Stage.** Console → «Настройка» → output size **2000 × 640**. Stage draws a
   2000×640 band in the middle of the 1920×1080 picture with black above and below; that band
   is exactly what the console previews.
4. **ProPresenter.** First look at the resolution of the wall's screen in ProPresenter
   (Screens). If it is 2000×640 (or another long strip), keep Stage at 2000×640. If it is
   1920×1080 and the processor stretches it onto the wall, set Stage's output size to
   1920×1080 too — Stage must match what ProPresenter sends. Then add the capture card as a
   live video input (it shows up by the card's name) and use it as the background, scaled with
   **Fill**: Fill crops away the black bands, so nothing is squashed. Lyrics and slides stay on
   top.
5. **Network (it works with no internet at all).** Connect the Stage PC, the grandMA2 PC and
   the router's **LAN** port (not WAN/Internet) to the switch.
   - Router: its own address `192.168.10.1`, handing out addresses `.100`–`.200`; «AP / client
     isolation» off, so phones can reach the PCs.
   - PCs: fixed addresses, e.g. Stage PC `192.168.10.20`, grandMA2 PC `192.168.10.30`, mask
     `255.255.255.0` (Windows → network adapter → IPv4). Fixed addresses keep working even if
     the router is off.
   - With no internet Windows calls the network «Unidentified» and treats it as **public**,
     where its firewall blocks Stage. On each PC: Settings → Network → Ethernet → network
     profile **Private**. When Windows asks about Stage, allow it on private networks.
6. **grandMA2 → Stage.** In grandMA2 onPC: Setup → Network Protocols → turn on **sACN**,
   output universe **12** (sACN is simpler than Art-Net, whose universe numbers count from 0),
   and pick the network card that is on the switch. Patch 16 plain dimmers at 12.001–12.016. Channels 1–8
   move Stage's faders; 12–16 pick a scene / GO / blackout / freeze / panic (all changeable in
   Stage → «Настройка» → DMX). The console's «grandMA2» chip turns green when data arrives.
   (grandMA2 onPC sends network data only when its MA hardware — a wing or a node — is
   connected; if your lights already work over the network, it is.)
7. **Phones / tablet.** On the team Wi-Fi open `http://192.168.10.20:7340/pair`. The console
   shows a 6-digit code; the operator approves it as **operator** or **helper**. The phone will
   say the Wi-Fi has no internet: choose to stay connected (Android asks; on an iPhone it just
   works).
8. **USB MIDI controller (optional).** Plug it into the Stage PC; console → «Привязка» → move a
   fader or press a key to bind it.

### Before each service (2 minutes)

- The console's chips are green: wall working (about 60 frames a second), grandMA2, devices.
- In ProPresenter the live input moves, and the wall shows the background behind the lyrics.
- Press GO once on a quiet scene and watch the wall fade.
- Keep a looped video background in ProPresenter as the spare: if anything goes wrong with
  Stage, switch ProPresenter's background to it — the service never depends on the Stage PC.

### If something goes wrong

| What you see                                | What to do                                                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Wall freezes on the Stage PC                | Stage reloads it by itself within 6 s; if not, menu Stage → «Перезапустить экран».                                                  |
| ProPresenter shows no picture from the card | Re-plug the card (USB 3 port), check the Stage display is 1920×1080 60 Hz.                                                          |
| Picture squashed or cut wrong on the wall   | Stage output size must be 2000×640 and ProPresenter scaling **Fill**.                                                               |
| grandMA2 chip stays grey                    | Same address range on both PCs, sACN on, universe 12, firewall allows Stage.                                                        |
| An update of Stage                          | Download the installer on any computer with internet, bring it on a USB stick, install over the old one — scenes and settings stay. |
| A phone can't open the console              | It must be on the team Wi-Fi; use the address listed in Stage → «Настройка» → devices.                                              |

### Changing and building Stage on the ASUS itself

The installer can also be built on the Stage PC, without GitHub Actions. Everything except the
first set-up and Claude Code works offline.

Once, with internet:

1. Install **Git for Windows** (git-scm.com) and **Node.js 22 LTS** (nodejs.org).
2. Open PowerShell: `corepack enable` (turns on pnpm), then
   `git clone https://github.com/lukonstantinov/church-app.git C:\church-app`,
   `cd C:\church-app`, `pnpm install`.
3. Optional — **Claude Code** on the PC, to change Stage by asking in plain words: in
   PowerShell `irm https://claude.ai/install.ps1 | iex`, then `cd C:\church-app` and `claude`.
   It reads this repository's CLAUDE.md, so it knows the project. It needs internet while you
   talk to it; the Stage app itself never does.

Then, any time:

| Command (in `C:\church-app`) | What it does                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pnpm stage:app`             | Builds Stage and opens it straight away, to try a change (close the installed Stage first: only one can run).                |
| `pnpm stage:installer`       | Builds the installer: `apps\stage\release\Stage-Setup-<version>.exe`. Install it over the old one; scenes and settings stay. |
| `pnpm --filter stage test`   | Runs Stage's checks before you install a change.                                                                             |
| `git pull`                   | Takes the latest changes from GitHub (when online).                                                                          |

The first installer build downloads Electron once (about 100 MB) and keeps it, so later builds
work offline. Changes made on the PC can be sent back to GitHub with `git push` (or ask Claude
Code to do it), so the next build in Actions has them too.
