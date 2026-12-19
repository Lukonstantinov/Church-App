/**
 * The developer's how-to guide (Instructions screen): how to add, change and remove
 * everything in the app, and how to run the project. Written in English for the
 * developer; screen names are given as they appear in the Russian interface.
 * Keep it in step with CLAUDE.md when features change.
 */

export interface GuideItem {
  title: string;
  steps: string[];
  /** A warning or tip shown under the steps. */
  note?: string;
}

export interface GuideSection {
  key: string;
  icon: string;
  title: string;
  items: GuideItem[];
}

export const GUIDE: GuideSection[] = [
  {
    key: 'church',
    icon: '⛪',
    title: 'Church & ministries',
    items: [
      {
        title: 'Change the church name, colour, logo (main photo), language, time zone',
        steps: [
          'Main screen «Служения» → «Настройки церкви» (church admins only).',
          'Edit the name, colour, logo, default language, time zone or the label printed on posters/PDFs.',
          'The logo is also the icon of the phone shortcut and the app in a browser.',
        ],
      },
      {
        title: 'Change the main window background',
        steps: [
          '«Настройки церкви» → «Фон приложения» (at the top).',
          'Pick own look or colours, strength, pattern and movement. Saved with one button.',
        ],
      },
      {
        title: 'Add a ministry',
        steps: [
          'Main screen «Служения» → «+» (create) → name it → it opens.',
          'Then «Ещё» → «Настройки служения» to set its colour, logo, pattern, photo and chat.',
        ],
      },
      {
        title: "Change a ministry's look, default place, chat or background",
        steps: [
          'Open the ministry → «Ещё» → «Настройки служения».',
          'Sections: look/theme, logo, background, default meeting place, Telegram chat, description.',
        ],
      },
      {
        title: 'Archive (remove) a ministry',
        steps: [
          '«Ещё» → «Настройки служения» → the delete/archive button at the bottom → confirm.',
          'Archived ministries are listed in «Настройки церкви» → «Удалённые служения», where they can be restored.',
        ],
        note: 'History (meetings, money, attendance) is kept.',
      },
    ],
  },
  {
    key: 'people',
    icon: '👥',
    title: 'People, positions & labels',
    items: [
      {
        title: 'Order of positions and member lists',
        steps: [
          '«Должности»: the ↑ / ↓ arrows next to each position set its place (positions.sort, PUT /api/groups/:id/positions/order). The default position («Участник») and people without one are always listed last.',
          'Both member lists (leaders’ «Люди» and members’ «Участники», /contacts rows carry positionRank) go in that order, then by name; a «По должности / По имени» switch and position chips filter or re-sort them.',
        ],
      },
      {
        title: 'Members’ own attendance',
        steps: [
          'Hidden from plain members (no rights) by default: ministry settings → «Участники видят свою посещаемость» (groups.members_see_attendance). Rows of /me/attendance and the profile carry visible. Leaders always see it.',
        ],
      },
      {
        title: 'Invite a person',
        steps: [
          'Open the ministry → «Люди» → add person → share the invite link (or QR).',
          'The person taps the link, presses Start in the bot and is added (or waits for approval).',
          '«Ссылка-приглашение» can be renewed; the old link stops working.',
        ],
      },
      {
        title: 'Add a person without Telegram (offline)',
        steps: [
          '«Люди» → add person → «без Telegram».',
          'They appear on roll calls and in money; later they can claim the profile with a code.',
        ],
      },
      {
        title: 'Remove a person from a ministry',
        steps: ['«Люди» → tap the person → remove from the ministry → confirm.'],
        note: 'Their past attendance and payments stay in the history.',
      },
      {
        title: 'Add / change / remove a position (rights)',
        steps: [
          '«Ещё» → «Должности и права».',
          'Add: name, rights (people, attendance, meetings, money, events, posts, settings), optional look of the chip.',
          'Give it to someone: open the person → choose the position.',
          'Delete: open the position → delete. Its people become plain members.',
        ],
      },
      {
        title: 'Add / remove labels on people',
        steps: [
          '«Ещё» → «Метки» (or «Люди» → labels): create a label with a colour/look.',
          'Open a person → tick labels. Delete a label in «Метки» → delete.',
        ],
      },
      {
        title: "Add a person's photo",
        steps: [
          'Open any meeting → in the people cards tap the photo square on the left.',
          'Leaders can set anyone’s photo; members can set their own.',
        ],
      },
      {
        title: "A person's profile, statistics and birthday",
        steps: [
          'Contacts → the 📊 button next to a person (church admins and those who manage people) opens their profile with attendance.',
          'Profile → 🎂 Birthday → pick the date; untick “year is known” to keep only day and month. People can set their own.',
          'Birthdays show as 🎂 in the ministry calendar for those who manage people; tap the day to see who and their positions.',
          'Church settings → 🎂 Birthdays: the weekly bot list to admins (day, time, a week / 2 weeks / a month ahead) and a note on the day.',
          'In the bot: /birthdays — the coming week, /birthdays month — the coming month.',
        ],
      },
      {
        title: 'Which meetings count in statistics',
        steps: [
          'Ministry settings → 📊 “Which meetings count”: All, or only chosen types (e.g. “Regular” for youth meetings only).',
          'A single meeting (Edit → 📊 In statistics) or a weekly schedule can say “Count” / “Don’t count” instead of the rule.',
          'Attendance on profiles, the members list and the Statistics screen and its PDF/Excel follow this.',
        ],
      },
    ],
  },
  {
    key: 'meetings',
    icon: '📅',
    title: 'Meetings',
    items: [
      {
        title: 'Add a one-off meeting',
        steps: [
          '«Встречи» → «Встреча» (or the calendar: tap a day → add meeting).',
          'Date, time, duration, title. Optional: who it is for (chosen people), poster, speakers.',
        ],
      },
      {
        title: 'Make a meeting repeat (weekly / every 2 weeks / monthly)',
        steps: [
          'New meeting → switch on «Повторяющаяся встреча».',
          'Pick how often and how many meetings in all (2–52). All of them appear in the calendar at once.',
          'Later, editing one of them: switch on «Применить к этой и всем следующим» to change the title, topic, place, poster or speakers of the rest too.',
        ],
        note: 'To remove a series, cancel the meetings one by one (cancelled ones disappear from the calendar).',
      },
      {
        title: 'A regular schedule (every Friday at 19:00)',
        steps: [
          '«Встречи» → «Расписание» → add a schedule: day of the week, time, duration, title.',
          'Meetings are created automatically about 3 months ahead.',
          'Delete the schedule to remove its future empty meetings (history stays).',
        ],
      },
      {
        title: 'Meeting for chosen people only (e.g. leaders)',
        steps: [
          'New meeting (or «Изменить» on a meeting) → «Для кого» → pick people.',
          'Only they see it, get its messages and are on its roll call.',
        ],
      },
      {
        title: 'Turn a made-up person into a real one',
        steps: [
          'Add the person as an offline member (name, birthday, position) before they join.',
          'When they open the invite link in Telegram, their request shows under «Requests» in People.',
          'Tap «Merge with a made-up person» and pick the made-up profile instead of «Approve».',
          'The made-up profile keeps all its history and gets the Telegram account; the extra request disappears.',
        ],
      },
      {
        title: 'Change reminders and regular meetings',
        steps: [
          'Ministry → «Напоминания»: every coming event with its reminder times; «Reminders» changes times, who gets it, the words and the picture (still or moving).',
          'Regular meetings are listed below; tap one to change day, time and how often (every 1–4 weeks).',
          'Names are searched in any alphabet: «anna» finds «Анна» in roll call, people lists and statistics.',
          'Birthdays: Church settings → Birthdays → «Fetch from Telegram» fills empty ones from profiles; it also runs before each list is sent.',
        ],
      },
      {
        title: "Edit an event's own poster",
        steps: [
          'Event form → Poster → «✏️ Edit the event poster»: the editor opens with the real title, date and photo.',
          'Switch the window (Poster / Tile / Screen / Pinned / Instagram) to see how it looks there; the design fits every window by itself.',
          'To fix one window by hand (Tile, Screen, Pinned): «✂️ Edit separately», change it, or «↺ Auto-fit» to go back.',
          'Saved for this event only (not in the church-wide list in Design).',
        ],
      },
      {
        title: "Design a meeting's poster and add speakers",
        steps: [
          'Meeting → «🎨 Постер» on the top card (or when creating: switch on «Постер»).',
          'Layout: «Обычный» or «Коллаж из фото спикеров» (needs speakers with photos).',
          'Without its own speakers list, the poster shows the speakers from the people block.',
          'Look: ministry / own / template, colour, headline font, size, position.',
          'Speakers: up to 4, each with an optional photo, name and role.',
        ],
      },
      {
        title: 'Assign the leader, speakers, snacks and other services',
        steps: [
          'Open the meeting → the people block under the poster.',
          'Leader: «Изменить» to choose, «Спросить» to send the bot message with Agree / Can’t.',
          '«Добавить человека» → pick the service: 🎤 Спикер, 🍕 Снеки, a saved service, or «Новое служение» (name + icon, “speaker” switch) → pick the person.',
          'Speakers are listed right under the leader, one under another, then snacks, then the other services.',
          'New services are saved for the ministry; remove one with ✕ in that list.',
          'Marks: green ✓ confirmed, red ✗ can’t, yellow clock waiting. Bin button removes a person.',
        ],
      },
      {
        title: 'Change the look of the people cards and chips, and role icons',
        steps: [
          'Meeting → people block → «🎨 Оформление».',
          'Style: dark, see-through (ministry background shows), one colour, or different tints per person. The chips on the main page follow it.',
          'Role icons: tap a role (leader, snacks, any service) → pick an icon.',
          'Background: the ministry’s or a photo, with or without the ministry’s icon pattern («Узор служения»). Can apply to the whole series.',
          'A meeting with its own poster colour wears it everywhere: its screen, the people block and its card on the main page.',
        ],
      },
      {
        title: 'Send “who serves” (every role and person)',
        steps: [
          'Meeting → people block → «📤 Кто служит» → to everyone at the meeting or only those who serve.',
          'The meeting announcement also lists who serves automatically.',
        ],
      },
      {
        title: 'Tell everyone about a meeting / its new time / cancellation',
        steps: [
          'Meeting → «Сообщить о встрече»: edit the text, poster on/off, who gets it, ask “Will you come?”.',
          'Moving the time offers a “time changed” message; cancelling offers a “cancelled” one.',
        ],
      },
      {
        title: 'Meeting reminders and the timer',
        steps: [
          'The bot reminds everyone the meeting is for 2 hours and 1 hour before it (with who serves).',
          'Change: «Ещё» → «Настройки служения» → «Напоминание о встречах» — tap the times you want (15 min … 1 day), or «Не напоминать».',
          'In the last 2 hours a ⏳ timer shows on the meeting and its card pulses slowly; at the start it turns LIVE.',
          'Animation for all meetings: «Настройки служения» → «Анимация встреч» (off / calm / lively). One meeting: «🎨 Постер» → «Анимация встреч».',
          'Animations: off, calm, lively, stars, waves, lights, rays, aurora, silk, colour flow, embers, bubbles, snow, lines, grid, grain. Add one: a name in MEETING_MOTIONS (shared api.ts) + meetings.motions in ru/en/lt, a layer in LivingLayer (components/ui.tsx) and its CSS (.living-… in index.css).',
          'The poster preview stays pinned at the top while you scroll its settings. In the Design tab the three previews (app, tile, poster) are a pinned carousel: swipe or tap their names.',
        ],
      },
      {
        title: 'Cancel a meeting',
        steps: ['Meeting → «Изменить» → «Отменить встречу» → confirm.'],
        note: 'A meeting with a saved roll call can’t be cancelled.',
      },
      {
        title: 'Take the roll call',
        steps: [
          'Opens an hour before the start: Overview → «Начать перекличку», or the meeting.',
          'Mark people, add guests, save. Editable for a few days afterwards.',
          'Guests by name: type a name under «Гости» and tap +, or tap a guest who came before. Named guests are counted with the guests and kept in Statistics (list of guests, how often each came; also in the PDF / Excel).',
          'Past meeting: Calendar → its day → «Кто был?», or the meeting → «✅ Отметить, кто был». After saving the day shows ✓ and «👥 N + guests».',
          'Statistics: Calendar → «📊 Статистика», or the «Статистика» button on the ministry page (counts meetings with a roll call). «Всего пришло» = members who came + guests; the PDF has a bar graph of people per meeting day (members + guests, every bar dated 04.01.2026, slanted) and a total for each meeting. «По типу встреч»: for each kind, people a day on average — days nobody came are left out (StatKindRow days / people / averagePeople / best; the overall «Людей на встрече» follows the same rule) —, the best day, and every day with its full date (in the app: «▾ Все дни»; in the PDF: the kind’s own tiles, graph and table of dates, zero days greyed «не считается»).',
        ],
      },
      {
        title: 'Past meetings and deleting',
        steps: [
          'Past meetings are never removed by the app: the calendar shows the last 12 months (grey days, ✓ when the roll call is taken).',
          'Delete one for good: the meeting → «🗑 Удалить встречу навсегда» → confirm twice (meetings rights). Its attendance goes; money stays in the treasury (DELETE /api/meetings/:id).',
        ],
      },
      {
        title: 'Calendar notes',
        steps: [
          'Calendar → tap a day → add a note with a colour (leaders only). Tap it to edit or delete.',
        ],
      },
    ],
  },
  {
    key: 'events',
    icon: '🎉',
    title: 'Events',
    items: [
      {
        title: 'Add an event',
        steps: [
          '«Встречи» → events → «Новое событие» (or calendar day → create event).',
          'Title, date/time (end optional, can be days later), place, cover photo or designed cover.',
          'Optional: speakers (up to 4), countdown, burning outline, RSVP, duties, cost, gallery, chat.',
        ],
      },
      {
        title: 'Change or cancel / remove an event',
        steps: ['Open the event → edit (change anything) or cancel → confirm.'],
      },
      {
        title: 'Reminders and “LIVE now”',
        steps: [
          'Automatic reminder: «Ещё» → «Настройки служения» → «Автонапоминание о событиях»: off, 1 h, 3 h, 1–3 days before.',
          'Manual reminder: «Ещё» → «Напоминания о событиях», or the event → remind.',
          '“🔴 LIVE now” goes to everyone automatically when an event or meeting starts.',
          'That message is pinned at the top of each chat while it is on, and unpinned + deleted when it ends (checked every 5 min; worker: live_pins table, clearEndedLive in lib/outbox.ts). In group chats the bot must be an admin with “Pin messages”.',
          'In the app: on the main page the ministry card gets a LIVE badge and a pulsing red outline (nothing else is added there). In the 2 hours before, the card shows a red burning 🔥 button with a countdown that opens the meeting (GroupSummary.soon, SoonButton in screens/Hub.tsx); on the ministry page the meeting tile is tinted red (a red cell in a day tile).',
        ],
        note: 'Reminders are OFF for a new ministry until you choose a time.',
      },
      {
        title: 'Duties (who serves where)',
        steps: [
          'Event → duties: add a duty, its description, leader and people; they get a bot message.',
        ],
      },
      {
        title: 'Pin an event on the main page',
        steps: ['Event → pin. It shows at the top of the main page for the whole church.'],
      },
    ],
  },
  {
    key: 'design',
    icon: '🎨',
    title: 'Design (designer)',
    items: [
      {
        title:
          'Make a living picture (a still picture with seamless looping motion, for the stage screen)',
        steps: [
          '«Дизайн» → «🎞 Живая картина» → «＋ Новая живая картина». The screen has its own 6-step guide (📖) for designers.',
          'Picture: kept sharp — up to 3200 px and 1.4 MB as a JPEG (POST /api/living-pictures/picture; other uploads are squeezed to 600 KB). A warning shows when it must be enlarged more than 1.15× for the screen.',
          'Screen: Stage 2000×640 (the church’s LED wall), 1920×1080, 1080×1920 or an own size (even numbers, up to 3840); loop 5 / 10 / 15 / 20 / 30 s; 25 or 30 frames a second.',
          'Quick start (lib/livingRecipes.ts): ✨ Auto (reads the picture: a dark sky twinkles, a fire gets flames + firelight + haze + sparks, a clear day sky shimmers with drifting clouds, leafy parts (PictureFacts.plants, green-leading colour below the sky) get wind that moves only the leaves, clouds (PictureFacts.clouds: bright colourless soft parts of the sky) change shape, a warm sunset sky (warmSky) gets a sun glow and beams, water below the horizon (water: blue, smooth side to side) shimmers and catches a fire’s light, a snowy ground (snowy) gets falling snow, a glowing heart in the middle breathes with floating specks; people and animals are found by the DeepLab model in overlapping zoomed tiles (cutout.ts findFigures) and kept still), Night & fire, Starry sky, Sunny sky, Garden & wind, Water, Heavenly light, Gold & shine. Each adds effects placed from what the picture shows (PictureFacts: stars found as cool points on a dark sky, the fire as the strongest connected warm-bright patch, how far the clear sky reaches, the middle of the brightest glow). Cancel in the question adds the set instead of replacing. Every area goes through fitArea (moved and cut to lie inside the picture: one area sticking out past the edge used to make the whole recipe fail silently); a failing recipe says so and is reported to Telemetry. Own size: typed freely, used on ✓ / Enter / leaving the box (OwnSize). The work in progress is a phone draft (key «living»: id, doc, picture id) written after each change — reopened by itself after the app was closed, with a fresh picture link (POST /api/poster-templates/links); a draft open when the app closed itself waits on a DraftAside card.',
          'Effects (up to 12): twinkle (points of light, own rhythm each; filter cool/warm; «only the brightest»), fire, firelight (the flame in the frame’s middle wanders a little: lit relief turns with it — the picture’s softened brightness taken as height — and dark parts shift away from it, so shadows on stones sway), sparks (rise / fall / float, colour, count, size), haze, water, drift (clouds), sway (plants: the frame’s bottom stays), wind (gusts in a wave), shine (a band of light now and then), skylight (clear-sky shimmer + breathing sun), glow, rays, rain and snow (three depths, a grid sliding a whole number of cells per loop; angle = slant, count, size, colour), cloud shadows (soft shadows drifting over the land), and 🛑 keep still (faces, a book, animals — nothing inside moves or changes). More, in the picker’s groups (LIVING_GROUPS: fire, light, sky, weather, water, life, camera): reflect (firelight or sunset shimmering as a path on water or a floor), flame (a small candle / lamp flame), flicker (a lamp or window trembling, now and then dipping), embers (coals pulsing at a fire’s base), gusts (dusty streaks racing with the wind), leaves (leaves or petals tumbling along the wind, a grid sliding whole cells per loop), dust (specks floating in light), storm (a slanting blizzard with gusts and whitening air — the snow drawing), mist (bands creeping low), billow (clouds and smoke rolling in place), beams (sunbeams through clouds, breathing), meteor (a shooting star now and then), breathe (people and animals barely breathe — a slow swell from the frame’s middle; not cancelled by keep still, ✨ Auto puts it on found figures), zoom (a slow push in and back), parallax (the near ground moves more than the distance), focus (soft edges, a sharp middle that breathes; a 12-tap disc at a mipmap level), flare (a lens flare gliding from the brightest point), grain (film grain changing 24 times a second). Also: lightning (the sky flashes twice and a bolt with a fork strikes somewhere new each time), aurora (northern-light curtains hanging from a wavy band, shown mostly on dark sky), fireflies (wandering in loops, blinking in turn), ripples (rings spreading on water from new places, flattened as seen at a slant), waterfall (streaks pouring down + spray at the foot), smoke (a plume rising from the frame’s bottom, leaning with the angle), birds (a flapping flock flying along the angle, a grid sliding whole cells per loop), bokeh (soft out-of-focus discs drifting and breathing). Camera moves read the picture mirrored past its edges (MIRRORED_REPEAT), so nothing shows a rim. Each: strength 0–200 %, speed 25–300 %, area (drag the frame on the preview, pull any side or corner; rectangle/oval, soft edge; the outline shows only while touched and briefly when chosen). ⛶ or turning the phone sideways shows the preview full screen (Telegram full screen too, Bot API 8.0+); the frame still works there.',
          'Colour: grade presets (golden hour, dawn, evening, night, warm, cool, cinema, film, vivid, B&W) + brightness / contrast / saturation / warmth; «Ещё варианты» = other grades rendered as separate videos of the same loop.',
          'Make video: in Telegram «💾 Сохранить на устройство» (POST /api/me/download → Telegram’s save dialog) or «📨 Прислать файлом в чат» (/api/me/animation?as=file → sendDocument, not re-compressed); on a computer «⬇️ Скачать». ProPresenter: use it as a background with Loop on.',
        ],
        note: 'How it works (lib/livingPicture.ts): one WebGL 2 shader draws the picture at the output size with every effect (no page copy, nothing shrunk) and the recorder’s encoder (makeOutput in lib/recorder.ts: H.264, colour feed checked per phone) takes each frame. Frames are drawn at exact moments t = j / frames, not in real time, so an iPhone and a computer make the same video — the computer is only faster. Seamless: every motion repeats a whole number of times per loop (loopCycles); one-way motions (flames rising, clouds drifting) use two copies half a cycle apart, crossfaded. Speed changes the number of repeats, so it moves in small steps. The H.264 level is chosen from the size, frame rate and bit rate (LEVELS in recorder.ts, lowest that fits) and the file is never labelled lower (fixMeta): the Windows player and ProPresenter on Windows refuse a file whose level is too low («unsupported encoding settings»), though browsers play it. The encoder asked for first is defaultEncoder() in recorder.ts: the graphics chip’s on iPhones, iPads and Macs (Safari’s own «software» H.264 is the video-call one and smeared a 2000×640 background), the browser’s own elsewhere (a Windows computer’s graphics-chip encoder made files nothing could open); RecordOptions.encoder overrides it. Each living-picture video is opened in a hidden player before it is saved (recorder.ts playable); one that won’t open is recorded again with the other encoder, and if that fails too the maker says so instead of saving a broken file. Quality: ~0.28 bits per pixel in Telegram (a 30 s stage loop stays under the 45 MB upload), 0.5 on a computer; a whole picture every 5 s; a fixed fine grain stops banding. Saved church-wide in living_pictures (/api/living-pictures, design right; maker or admin changes/deletes).',
      },
      {
        title: 'Stage console (separate Windows app, works without internet)',
        steps: [
          'Install: GitHub → Actions → «Stage installer» → Run workflow → download Stage-Setup from the run and install it on the PC that drives the LED wall (Windows 10). It starts with Windows.',
          'The console opens on the main screen; the wall opens full screen on the second display (menu Stage → «Экран для фона» to choose). A frozen wall is reloaded by itself (no heartbeat for 6 s).',
          'Phones / a tablet on the church Wi-Fi: open http://<PC address>:7340/pair (the console shows the address), the operator approves the 6-digit code and picks operator / helper. Helpers run scenes and faders but cannot change devices or settings.',
          'grandMA2 onPC: send sACN universe 12 (or Art-Net 11) to this PC; channels 1–8 drive the faders, 12–16 scene / GO / blackout / freeze / panic (Setup → DMX). A USB MIDI controller: Map → move a fader or press a key to bind it.',
          'Everything is saved on that PC (atomic writes, 10 backups); no internet or Telegram is used.',
          'Wiring (README → «Stage console: connecting it in the hall»): Stage PC HDMI → USB capture card → ProPresenter PC as a live video background (scaled Fill) under the lyrics → LED processor → wall. The wall page draws a 2000×640 band (Setup → output size) in the middle of any display, so Fill crops only black. grandMA2 PC, Stage PC and the team Wi-Fi on one switch.',
        ],
        note: 'Code: apps/stage (plan and reliability notes in docs/STAGE.md). The Node core (src/core/server.ts) holds the show and the live state and applies every command with the pure reducer (src/common/reducer.ts); pages talk to it over one WebSocket. It draws with the Mini App’s shader engine, kept at full quality by stageEngine().',
      },
      {
        title: 'On a computer (Design tab)',
        steps: [
          'The Design tab uses the whole width of a computer screen (Screen wide: up to 1880 px); the list of parts stays on the left.',
          'The animated poster maker lays out side by side there: the live poster big on the left, pinned while the settings scroll on the right (MotionExport: grid at lg, LivePreview laid out as wide as its column — useDesk — and up to the screen’s height).',
          'Saving a video or picture «to the device» on a computer (Telegram Desktop / Mac / web): the app first downloads the kept file itself and checks its length and last 64 KB (keptWhole). A file cut short on the way — Windows can’t open it, error 0xC00D36C4 — is sent to the chat as a file instead, with a note, and reported to Telemetry as download_cut.',
        ],
      },
      {
        title: 'Make someone a designer',
        steps: [
          '«Люди» → «Должности» → a position (e.g. «Дизайнер») with the right «Дизайнер» → give it to the person.',
          'They get the «Дизайн» tab in the bottom bar of that ministry (church admins see it too).',
        ],
      },
      {
        title: 'Only the designer changes looks',
        steps: [
          '«Дизайн» tab → «Только дизайнеры меняют оформление» (church admins switch it).',
          'On: posters, covers, templates, colours, animation and the people block of meetings, events and posts can be changed only by designers (and admins). Others still edit text, times and people; their look controls are hidden or greyed out with 🔒.',
          'Off: organisers may change looks as before; designers may change looks even without other rights.',
          'Designer → approval → publish (lib/publishRequests.ts, table publish_requests, migration 0051): the `announce` right now means «Публиковать» — posts, meeting announcements and event reminders (besides meetings.manage / events.manage), and approving designers’ messages. `mayPublish` / `mayPrepare`; rows carry canPublish / canPrepare / publishRequest. Designers (and publishers) send a test to themselves (POST /api/meetings/:id/announce/test, /api/events/:id/remind/test: only to the caller, marked 🧪, no RSVP buttons, no in-app notification). A designer who can’t publish sends it for approval (…/announce/request, …/remind/request): a newer request replaces the older one; approvers (announce or manage rights, else church admins) get the poster + text with ✅ Send / ✗ Decline (`pq:s|d:<id>`) and an in-app notification; the same card shows on the meeting / event screen (PublishRequestCard, POST /api/publish-requests/:id/send|decline). The request is claimed before sending, so it goes out once; the designer hears the result. Designers without events.manage open the event form in look-only mode (cover, poster, effects, speakers). Position templates: Media (events + publish + design), Designer (design).',
          'Server: churchSettings.designLock, designRights / assertMayDesign / lookDiffers in worker lib/access.ts; checked in the meeting, event and post PATCH routes (only values that actually change count).',
        ],
      },
      {
        title: 'Templates with animation',
        steps: [
          '«Дизайн» → «Новый шаблон»: name, colour, pattern or photo, text colour and the meeting animation (stars, waves, …).',
          'Live previews: the meeting screen, the small home tile and the poster.',
          'Tap a template to change or delete it (its maker or an admin). Meetings and events using it change with it.',
          'A meeting’s animation: its own → its template’s → the ministry’s.',
        ],
      },
      {
        title: 'Screen studio (tap a part to style it)',
        steps: [
          '«Дизайн» → «Студия экранов»: a live copy of the ministry page (or, for church admins, the church main page). Tap any outlined part: header, quick buttons, calendar, meetings, posts, bottom bar (main page: header, ministry cards, profile and menu).',
          'Each part: surface (as in the app, glass, liquid glass, ministry colour, own gradient of 2–5 colours with direction and flowing, colour flow, dark, burning), edge (liquid, metal, gold, neon, rainbow, fire, glass), a picture inside with opacity (ministries), a font, an animation plus up to 2 animation layers, and tuning: speed, size, direction, colour; the icon animations show the logo, an emoji or an uploaded picture.',
          'Pictures inside a part: drag the preview to pick the visible spot, zoom 0.5–3×, fill or whole, opacity, and split (left/right/top/bottom) with a second picture in the other half. Text size per part (70–130 %) so long names fit. Shine: soft, glint, holographic, sparkles. Tap a chosen option again to remove it.',
          'Themes (one tap for the whole page): autumn leaves, winter snowfall, Christmas, Easter, night, summer, clean. Corner shape per part (square … round). Quick buttons: icon size, roundness and fill. Background: «Этот фон — для всего приложения» (admins) puts it on the main page and every ministry. Animations include flames (the «Горящая» surface burns too), falling leaves, snowfall and petals.',
          "Performance: animations pause when off screen and only a few animation layers run at once (6, lite 3); keyframes avoid CSS variables and moving backgrounds so the graphics chip does the work — flowing colours fade between the gradient's two ends, shines slide a strip, outline flickers use steps() (see lib/perf.ts and CLAUDE.md).",
          'Crash guard: every screen is wrapped in CrashGuard (components/CrashGuard.tsx) — a crash shows «Этот экран сломался» with Back / Reload instead of a white screen, and the error (message, stack, screen, phone) goes to POST /api/dev/client-error (table client_errors, latest 200 kept) and shows in Telemetry → «Ошибки в приложении». Errors outside React (window error / unhandledrejection) are reported too.',
          'Never an empty screen: the whole app is wrapped in a second CrashGuard («Приложение не открылось» + Reload, in the phone’s language), and index.html shows a plain note with Reload when the script hasn’t started after 12 s (cut-off download, too old a phone) with the first error. Safe start (lib/perf.ts, church.booting): a start that didn’t settle (shown 8 s, hidden or closed normally) means the app closed itself — the next start runs Still once, with a notice.',
          'Try the app as another role: /testas in the bot (developers only; listed in their own chat menu) or «Открыть как другая роль» on the main page / Ещё. Pick a ministry position, a member without one, a member waiting for approval, a newcomer or a church admin. The developer gets one test person with their own name, username and photo (users.test_of; the developer’s users.test_as points at it while testing, lib/testing.ts): a real member with exactly that place, so every screen and right check is genuine. The API swaps the user in the auth middleware (realUser stays the developer; the test person borrows the developer’s Telegram id, so «send to me» still arrives); the bot always stays the developer. An amber bar on top shows the role with «Сменить» / «Выйти»; leaving takes the test person out of its ministries. The bot’s /privacy command was removed (the notice says to write to a church admin).',
          'Poster templates («Дизайн» → «Постеры», components/PosterStudio.tsx): a background (colour, gradient, own photo with dimming, or the event’s cover) and up to 20 layers (MAX_POSTER_LAYERS), front last — pictures (PNG/WebP keep transparency: prepareCutout in lib/image.ts never fills white), texts filled from the event or meeting (title, date, time, place, topic or own words; font, colour, weight, align, capitals) and effect layers (any animation with its settings) placed anywhere in the stack. Each layer: position x/y (% of the box), size (% of the smaller side), rotation, opacity, blend mode (BLEND_MODES) and layer styles (shadow, outer glow, stroke, bevel). Preview: «Событие» / «Встреча» and the real shapes with made-up details around them (Mockup in PosterStudio.tsx) — poster 4:5, home tile 16:10, screen 4:3 (poster above the hero card) and, for events, the pinned card; one set of relative positions fits them all (container units, `.layered-poster`).',
          'Picture layers: a plain photo is added with fit «cover» (fills the poster like a background, so it lines up in every shape; x/y pick the part in view, size zooms 100–300 %), a cut-out (has see-through pixels, detected by prepareCutout) as a free sticker. `ratio` (width ÷ height) gives the picture box its exact shape. Effects on the picture itself (`effects`, up to 4, tap again to remove): drawn in that box over the picture (photo effects change copies of it), and on a cut-out masked by its own transparency (mask-image, embedded by html-to-image in the bot poster too).',
          'Living picture on a poster layer («Живая картинка» in a picture layer’s settings; `motion` on image layers, shared/posterTemplates.ts `pictureMotionSchema`; components/PictureMotion.tsx): 🕯 candle flame, ❤️ heartbeat or ✨ neon glow. One WebGL shader draws the picture itself in a box twice its size (`.picture-motion`, inset −50 %), so it can sway past its edges and light up round it; the still picture under it is hidden (`.pm-under`) only while the moving one is drawn, and shown again for the bot picture (`.capturing`) and behind sheets. The candle copies a real flame: held at the wick (the bottom of the non-transparent part, found by `solidBox`), a slow lean, a quick tip flutter, now and then taller, thinner and brighter, waves running up its sides, soft edges; a neon rim and a wide halo in the picture’s own colour at each edge (or a chosen light / halo colour) from the mipmaps of a 512 px copy with the picture in its middle half, faded before the box’s edge. Heartbeat: a strong and a softer beat (bpm 30–180), growing and flashing its glow. Every setting 0…1 (`PICTURE_MOTION_DEFAULTS` per kind; only changed ones stored). Every wave turns a whole number of times per loop (`holdGpu(node, true, seconds)` hands the recording’s length over; live it runs on a 24 s loop), so recordings come round seamlessly; stepped by the recorder like GPU effects (`claimGpuCanvas`, counts against their 6 live canvases). Pictures with fit «cover» don’t move.',
          'Living-picture effects on a poster picture layer («🎞 Живые эффекты» in a picture layer’s settings, also in the animated poster maker; `living` on image layers, up to 12 of the same 43 effects as Design → Живая картина): components/LayerLiving.tsx draws the layer’s picture with the living-picture engine (`createScene`) on a canvas over the still one (hidden while it runs, `.pm-under`); the engine’s picture is solid, so the layer is masked by the picture’s own transparency. Each effect’s area is set with four sliders (LivingEffectSettings.tsx `areaSliders`). Live it loops every 10 s; a recording hands its length over (`gpuRecordingLoop`), so every effect comes round exactly. Not drawn while the picture has its own candle / heartbeat / neon motion (that draws the picture itself); background photos («cover») can have them.',
          'Layer groups (poster editor and animated poster maker, «🗂 Сгруппировать слои»; lib/mergeLayers.ts): the ticked layers (with their sublayers) are drawn alone from the preview poster (`captureLayers`: the other parts hidden, no background, still pictures as for the bot poster, about 2400 px across, cut to what they paint, WebP/PNG under the upload limit) and become one picture layer at their place (x / y / size as picture layers use them), keeping them in `members` and where it was in `membersAt`. As a picture the group takes every picture effect. «↩ Разгруппировать» puts the layers back, moved and resized with the group since (`placeMembers`), with fresh picture links. Texts inside a group are fixed words (no longer filled from the event). The group is a still picture, so effects are carried over: a picture’s own effects and its effect sublayers become effect sublayers of the group (ids starting «gx», CARRIED) in that picture’s box, living effects are moved into the group’s picture with their areas recalculated (buildGroup). Layers that move on their own (candle / heartbeat / glow, effects in letters) and effect layers stay separate (a toast says so). Ungrouping drops the gx copies. Recorder: a living picture’s mask (data-exact-mask on LayerLiving) is cut exactly, not spread, so thin letters in a group stay thin. The two SubSpace boxes (data-sub-space) don’t count as a group of their own for blends (inSubSpace in blendReaches): the page lets a sublayer’s blend through them to its picture, so the recording does too. A still picture (recordLoop `still`) is drawn on black first, as the video is: a see-through background made a see-through PNG, shown on white by viewers, so white texts vanished. Video setup (videoSetup): every supported encoder setting (up to 6: preferred, any, the other encoder; three levels × profiles) is tried with the colour test (pickFeed) before a GIF is made; only a working way is remembered; a fallback to GIF is reported to Telemetry. A moving poster whose encoder breaks down mid-recording (recordLoop throws encoder_failed instead of saving a part-written file) or whose video won’t open (playable) is recorded again with the other encoder (otherEncoder); still broken = «the phone couldn’t make a video this size». Every failure of the export sheet is reported to Telemetry (place motion-export: video / GIF / picture, where it stopped — recording, or sending n bytes —, size, length, fps, how it was delivered, the server’s answer) and said plainly: over 45 MB, not sent (internet), or couldn’t record.',
          'Layer editor tools (PosterLayersEditor): a layer’s name (`name`, up to 40 characters, «Название слоя» in the opened row) is shown in the list instead of its kind. ↶ / ↷ undo and redo (history of the design, one step per half-second pause, 80 steps); Ctrl/⌘+Z, Ctrl+Y or Ctrl+Shift+Z — keys also work by place on Russian/Lithuanian layouts, and not while typing in a box. ⧉ Copy / 📋 Paste (Ctrl+C / Ctrl+V): the chosen layer or those picked with Ctrl/⌘/Shift+click (dashed outline) with their sublayers, kept in localStorage `poster.clipboard`; pasted with new ids, 3 % to the side, above the chosen layer. «🗂 Сгруппировать» starts with the picked layers ticked.',
          'Recorder safety net: after a band over an effect is drawn, each of its parts whose box came out empty is drawn again on its own (html-to-image of that part) and put in place; reported to Telemetry as «recorder: parts missing from a band» with counts.',
          'Tap what to keep on a see-through picture (lib/cutout.ts): `ownAlpha` reads the PNG’s own transparency; a tap on a separate piece (solid pixels joined to it, `pieceMask`) takes exactly that piece and its soft rim, unless the piece is nearly the whole picture — then the model decides. The cut is always multiplied by the own transparency (holes stay holes, never filled black), and the rest layer is the picture without the piece (no hole filling). The picker shows a checkerboard behind the picture.',
          'Version: the bottom of «Ещё» shows version · build time · commit (`__BUILD__` stamped by vite.config.ts from the root package.json, lib/version.ts). Each build writes /version.json (no-store); «Ещё» reads it and, when the server has a newer build, the reload row says «Есть новая версия … — обновить». CHANGELOG.md lists versions — raise the version with every update.',
          'Living picture «Картинка: заполнить кадр / целиком» (`fit` in the living picture doc): «cover» fills the frame and cuts what sticks out (a tall poster on the wide stage size loses its top and bottom words); «contain» shows the whole picture on the average colour of its edges (`coverCanvas(..., fit)` in lib/livingPicture.ts).',
          'Particles on a living picture (`motion.particles`, any of gold dust, embers, star glints, light orbs, a burst on every beat, little hearts; `pCount` / `pSize` / `pGlow` / `pSpeed` / `pColor`): drawn as glowing points by a second program on the same WebGL canvas (P_VERT / P_FRAG in PictureMotion.tsx) — each point placed from its number and the time alone, every motion whole per loop, the burst keeping to the heartbeat. A new candle starts with embers + gold, a heartbeat with burst + gold, a glow with glints (`PICTURE_PARTICLE_START`).',
          'Saving to a computer (Telegram Desktop’s «download file»): the worker sends kept files (`/media/d`, `/media/f`) through a FixedLengthStream with `no-transform`. A plain stream lost its Content-Length on Cloudflare, and Telegram Desktop then took its first chunk for the whole file — a 3 KB “video” Windows refused with 0xC00D36C4.',
          'Effect layers: tapping the chosen effect again takes it off (kind «off», the layer stays empty until another is picked).',
          'Poster layers, more: colour layers (`type: fill` — one colour, a gradient or one from the centre, up to 4 colours, own width/height in % of the poster; a gradient can move: flows / turns / breathes with a speed, FillMotion in LayeredPoster.tsx, `.fill-flow/.fill-spin/.fill-pulse` keyframes; the still paint stays under it for the bot picture). Pictures and colour layers have a shape (rectangle / rounded / circle / oval) and soft edges (`shape`, `soft`; edgeLook + SoftY — a soft rectangle is two single masks one inside the other, as mask-composite is lost in poster pictures; `data-edge` / `data-soft` let the recorder draw the same mask itself). Texts can wear effects of their own (`effects`, up to 8): inside the letters (LetterEffects: the lines are broken by our code and the letters drawn once as a PNG mask) or in a soft cloud around the words (`fxIn: around`). Effect layers can fade towards the poster edges (`fade`). A frame on top of everything (`frame` column, migration 0056: thickness, colour, distance from the edge, rounded corners, glow, double line). Every layer’s effects panel has the saved effect sets. Outlines of cut-outs use 8 hard shadows (smooth round curves).',
          'Background removal (lib/cutout.ts): «✂️ Фото без фона» when adding a layer, or «✂️ Вырезать людей в отдельный слой» on a picture layer. Google MediaPipe ImageSegmenter, model selfie_multiclass_256x256 (free, Apache 2.0), runs on the phone (CPU, ~2 s; the photo is not sent anywhere). Engine files (WebAssembly) are copied from @mediapipe/tasks-vision into dist/mediapipe at build (vite.config.ts); the 16 MB model is relayed by GET /media/model/selfie-multiclass (Google’s bucket sends no CORS header; cached a month at the edge and on the phone). Background confidence → alpha with a smoothstep edge; the cut-out has the photo’s size and the original layer’s placement, inserted right above it as its own layer (cutout: true), so the photo stays below as the background. Made for people.',
          'Graphics-chip effects (group «Искажения (видеочип)», GPU_MOTIONS in shared/motions.ts, components/GpuEffect.tsx): heat haze, shockwave, bloom, zoom burst, swirl, lens bulge, god rays, water reflection — PixiJS 8 + pixi-filters (MIT), lazy-loaded (≈800 KB, only when one is on screen). Each draws the photo under it (cover-fitted) on its own WebGL canvas with an animated filter; without a photo only god rays show (on black, mixed as `screen`). Own 30 fps clock, paused off screen; at most 6 run at once (phones allow few WebGL canvases); picker previews show a still sign instead. The recorder steps them like particle canvases (seekGpu / holdGpu; preserveDrawingBuffer). Knob: strength (weight); rays: density, angle, colour.',
          'Poster editing by finger (components/PosterGestures.tsx): on the editor preview (and the animated poster maker’s own layers) one finger drags the layer it touches — the chosen one first if it is under the finger, else the topmost (`data-layer-id` on each layer’s box, document.elementsFromPoint) — two fingers resize and turn it; centres snap to the middle; touch-action: none. Effect layers can be moved and sized too (`x/y/w/h`, effectBox; «На весь постер» resets). Telegram’s swipe-down-to-close is switched off at start (disableVerticalSwipes, lib/telegram.ts) and the poster editor asks before the app is closed (askBeforeClosing). Every layer stays inside the poster’s rounded edge (`.layered-poster` mask: iPhones let moving layers spill over rounded corners).',
          'Drafts (lib/drafts.ts): the poster editor (per template / new, with its name) and the animated poster maker (source, shape, effects, own layers, the photo as a data link, words and message via MotionExport `draftKey`) keep unfinished work on the phone half a second after each change; it comes back when the screen opens again («Восстановлена несохранённая работа · Начать заново») with fresh picture links (POST /api/poster-templates/links — event pictures only). Saving the template removes the draft. Design previews run in FullMotion and outside the running-layers limit (useUnlimited), so a moving gradient never stands still while being designed.',
          'Cut-out v2 (lib/cutout.ts cutOutPeople; the model is always given the same 512 × 512 square — on iPhones it stopped finding anyone after pictures of different sizes; an empty answer restarts the model once; a close-up that lost the people and tidying that removed them fall back to the model’s own outline; «no people» is reported to Telemetry with the numbers): a first look at the whole photo, then a closer second look at the people’s box (sharper outlines for small people), stray specks dropped (parts under a tenth of the biggest), the outline fitted to the photo’s own edges (guided filter), then two layers: the people (see-through) above, and the photo without them (push–pull hole fill, a soft out-of-focus fill with a little grain) in the photo layer’s place. Both keep `source` = the whole photo. Eraser (components/EraserSheet.tsx): rub out / bring back with a soft round brush, size, softness, undo; «bring back» paints from `sourceUrl` (the whole photo) when there is one; saved as a new see-through picture. The animated poster maker has «🧩 Свои слои»: the same layer editor (PosterLayersEditor) right there.',
          'Text / drawing split (lib/cutout.ts splitGraphics; «🔤 Разделить: текст/рисунок и фон» on a picture layer; «✂️ Фото без фона» uses it when no people are found): no model — the background is guessed smoothly (weighted pyramid on a ~1/24 grid, three rounds, each ignoring what stood out), pixels that differ from it by more than ~5–17 % become the front layer (soft edge, colours freed of the background showing through), tiny specks dropped, and the background is filled in under it (push–pull). Good for logos and text on gradients, plain or blurred backdrops; on busy photos use the people split. Layers carry `cut`: people / graphics / under.',
          'Effects in the letters: the mask is drawn where the page really put each line (placedLines: Range.getClientRects of the text, measured unturned, baseline from the font’s ascent/descent share of the line box, width matched to the line) — a guess from font numbers alone put the mask lower with some fonts, and the effect showed as a ghost copy under the text. The mask is eaten away along the letters’ outline (destination-out stroke, ~5 % of the font size), so the text’s own colour stays as a thin border round the effect.',
          'Colour-your-own particles (group «Цветные (свой цвет)», ParticleCanvas): rain, stardust, glowing orbs, meteors, glitter, fireworks (bursts of 12 sparks), music notes, crosses — the colour knob paints them (each has a default look without one). Poster layers: a new layer goes right above the chosen one; a cut-out of people is always solid (normal blend, full opacity — copying the photo’s see-through setting let the layer below show through the people) and small holes inside people are filled (fillInnerHoles).',
          'Slides panel and saving (FreePoster SlidesBar): a strip of still thumbnails (the background, then each slide over it); ＋ adds an empty slide, a copy of the chosen one, or one made from a saved poster template (posterAsLayers: the template’s background becomes a colour or picture layer at the bottom of the slide, then its layers, ids made new); the chosen slide’s length, transition, place (earlier / later) and delete; a slideshow is saved church-wide (table slideshows, /api/slideshows — GET/POST/PUT/DELETE, the same design right as poster templates, picture links signed fresh on reading) and opened again from «Сохранённые слайд-шоу». Own sizes are kept per device (localStorage church.ownSizes). The live preview (MotionExport LivePreview) has ⛶ full screen: put on the page through a portal (a sliding sheet would hold a fixed box inside it) and laid out as wide as the screen, so its effects are drawn that sharp. Letter masks are drawn at 4× and the recorder spreads picture masks about a recording pixel all round (eight ways), so the picture’s or letters’ own soft edge under an effect doesn’t show as a dark rim (video compression made it a dotted line). Effects in letters have no border by default (fxEdge null = «Без края»; «Тонкий край» keeps the letters’ own colour as an outline): the old default thin edge read as a dark outline on a big screen. Kinetic text motions (wordFx.ts): typewriter, springy pop, flip board, letters flying together and apart, neon sign with a faulty letter, words rushing in, word reel, light sweep — all pure functions of time, built from titleSet (each word whole and as letters with their places).',
          'Slideshows (FreePoster, own layers): «Фон» holds the background and its effects, shared by every slide; each slide has its own layers, a length (1.5–15 s) and the transition into it — glitch (14 uneven bands breaking from the old slide to the new, pushed sideways in jumps, red/cyan fringes), fade, zoom, blur, slide, flash, cut. Kept on the phone as the draft free.slides. lib/slideshow.ts is the one formula: transitionAt(kind, p, seed) gives both slides’ looks; the preview turns them into CSS (lookStyle: a clip path of the bands, transform, blur, coloured shadows) and the recorder into canvas drawing (drawLook: each band pushed on its own, tinted copies screened). LayeredPoster draws slides in boxes of their own over its layers (plain when not changing, so blends still reach the background) and bare = the slides alone. recordLoop with slides runs recordSlides: every slide alone at its first and last moment (PNG), then the background as one scene kept through every change, each change = background + outgoing last + incoming first moved by the transition, each slide’s own stretch from a fresh scene of it with the background (one slide prepared at a time); where the loop joins, the first change’s background fades from the end’s into the start’s. MotionExport gets the slideshow (length = the slides’ lengths) and puts each slide on through show().',
          'Recording memory (lib/recorder.ts): iPhones cap the memory all canvases may use together and give back blank canvases past it, without an error — a 2000×640 video lost its background gradient, texts and sublayers that way while its effects stayed. So still bands are cut to what they hold (Piece, cropped), the loop’s opening frames are kept as JPEG pictures (not full-size canvases), the page’s picture is made at most STILL_MAX_PIXELS and enlarged onto the frame, and a band that comes back blank though it has something to show is captured again at half size.',
          'Moving poster length and saving: MotionExport offers 6 / 15 / 30 / 60 s, 20 / 24 / 30 frames a second and a Full HD quality (the poster’s long side 1920 px: 1920×1080 or 1080×1920). A GIF stops at 30 s (with fewer frames a second the longer it is) since a bigger one doesn’t play in the chat; a long video keeps the quality’s detail unless the file would pass the 45 MB upload limit (Telegram takes 50), and then it is lowered only as much as needed (VIDEO_BUDGET_BYTES; files saved on a computer are never lowered). «💾 Save to device» uploads the file in 4.2 MB pieces, one request each (POST /api/me/download?size= with the first, then /api/me/download/:id/:idx; DOWNLOAD_CHUNK_BYTES, a lost piece tried again 3 times; queries/reports.ts upload) — a 30 MB video in one request took seconds of the Worker’s time (D1 hands a BLOB back as a list of numbers, one per byte) and failed at the last step. The pieces go to the key-value store FILES (KV, created on deploy by scripts/ensure-d1.mjs, forgotten after 2 days) and are streamed out untouched; without FILES (a token without KV rights: a warning in the deploy) they go to D1 as base64 text in 1.4 MB parts (textBytesColumn; older rows hold real BLOBs and still read). The row (table downloads) is deleted after a day by housekeeping. A moving poster bigger than one piece is sent to the chat the same way: uploaded in pieces, then /api/me/animation?from=<id> hands the stored file to Telegram as a stream. gets a signed /media/d/:id link served as an attachment, and hands it to Telegram’s downloadFile (Bot API 8.0+), which opens the phone’s or computer’s own save window (an older Telegram opens the link).',
          'Recording posters (lib/recorder.ts): each moving effect is drawn with the opacity of the poster layers holding it, and with a blend mode only when it has something to mix with on the page (blendReaches: inside its group — the nearest box that starts one, like the poster’s own isolate box or the letters’ masked box — something must be painted before it; the poster box holds the layers under a multiplied text, so that blend counts, while an effect alone in the letters’ box mixes with nothing and stays plain — taken onto the whole frame, it came out solid black). A blended layer that holds effects (a text set to multiply, with effects in its letters) is recorded as one group, as the page paints it: its still parts drawn once with the blend switched off, its effects added each frame, then the whole group blended onto the frame with the layer’s blend and opacity (Group, reachingBlend). A layer’s adjustments go through filtered: colours and blur by the canvas only where a pixel test shows it really filters, and never with the SVG url() link (a canvas that can’t follow it drops the whole filter list, colours too), else by our own colour matrix and blur; grain, frost and vignette are always drawn by our code from data-grain/data-frost/data-vignette on the Adjusted box. The still parts are drawn in bands in their real order — below the first effect, between effects, above the last — so a still layer between two moving ones stays there; a band is drawn with everything else hidden and the boxes holding it bare (no background/shadow/::before), not hidden (Chrome drops the mask of a hidden box). Each effect is cut to the masks of the boxes around it (cut-out outline, letters, soft edges: masksOf/drawMask/drawEdge) before going on the frame.',
          'Using a poster: shared/posterTemplates.ts (zod), table poster_templates (migration 0046), API /api/poster-templates (designers; deleting one clears it from events and meetings), `posterTemplateId` on events and meetings (EVENT_LOOK / MEETING_LOOK, so designLock applies). Pick it in the event form («Постер из шаблона») or in Design → restyle (PosterPicker); rows carry `poster` and LayeredPoster draws it on the event cover, event and meeting screens, home tiles, the pinned card and the bot poster picture (capturePoster takes a still frame). Layers render live; baking the still layers into one picture is a possible later optimisation.',
          'Default look of meetings: Design → Шаблоны → «Оформление всех встреч» sets groups.meeting_template_id (PUT /api/groups/:id/studio {meetingTemplateId}). A meeting with no template and no own design wears it (resolved when reading rows in toMeetingRows: its look, animation, tile and poster animation); meetings restyled one by one keep their own. Deleting the template clears the default.',
          'Meeting tile animation: drawn in LookTop `under` (over the look’s photo and pattern). Drawn `behind` (z-index −1) it was hidden under any meeting look with a photo — that is why meetings seemed to have no animation.',
          'Profile photos: users.photo_media_id, set on the person’s screen (📷 on the avatar; PUT /api/users/:id/photo — the person or whoever manages them; the picture must be an upload of a ministry they are in). Shown in People (MemberRow.photoUrl), person pickers, meeting cards and posters.',
          'Speakers from people: SpeakersEditor «Из участников» picks a member (speaker.userId); without an own photo the server signs their profile photo (speakersOf). Generated meeting posters use own speakers → people marked as speakers → the leader (posterSpeakers); speakers without a photo get a warning (PosterPhotoWarning) under the poster previews and in the speaker editor — the poster still goes, with initials.',
          'Speaker photos on posters: design.speakerLook {place inline/top/bottom/right, edge white/none/brand/gold/glow/shadow, shape circle/rounded/square, size s/m/l, opacity 0.2–1}, set under «Фото спикеров на постере» in the meeting poster designer and the event form; drawn by SpeakerStrip (a column on the right shrinks to fit) in MeetingPoster and PosterMedia.',
          'Speaker photos v2 (design.speakerLook, also on design templates as speaker_look; rows carry the resolved `speakerLook`: own → template): style photo (separate photos) / side (one big photo filling a side, fading into the background) / background (behind everything); place «with the text» or one of nine spots (x left/centre/right × y top/centre/bottom — for side/background x is the side, y the part of the photo in view; speakerSpot() also reads the old top/bottom/right); shapes circle/rounded/square/portrait; sizes s–xl; edge; opacity; onCards (default on): CardSpeaker draws the leading speaker’s profile photo on the meeting tile, the «Ближайшая встреча» panel and the meeting screen hero (HeroCard `under`).',
          'Animation settings per meeting: meetings.motion_tunes and design_templates.motion_tunes ({kind: MotionTune}); rows carry `motionTunes` (template’s with the meeting’s own over them) and `ownMotionTunes`. Edited with MotionTargets (components/MotionTargets.tsx: screen / tile / poster + the picked animation’s settings) in the template sheet, the Design restyle sheet and the meeting’s own poster designer («Анимации встречи»). Used by the meeting hero, home tiles, the expanded panel and the poster.',
          'Panel pictures follow the panel’s corner shape: SkinLayer puts the part’s pictures in `.part-clip` (clip-path round var(--clip-r) + border-radius inherit + the iPhone mask trick); shines are clipped the same way.',
          'Bot poster pictures (lib/poster.ts capturePoster): waits for the pictures to decode, draws once to warm up (iPhones miss pictures on the first drawing), leaves the moving effects out (`.capturing .living-clip`, blending effects came out as black patches) and refuses a blank / mostly-black result — then nothing is saved and the bot sends the cover photo instead. An event saved again gets a new picture. Photos are drawn by our own code, not the drawing library (iPhones leave big photos out of it): elements marked `data-shot="under"` (ministry photo with its tint and fade, speaker side/background photo, collage, cover photo cells) are drawn between a pass of everything below them and a see-through pass of everything above; `data-shot="top"` pictures (speaker photos, logo) are drawn last with their rounded corners. Mark any new poster photo the same way.',
          'Design tab weight: list previews (templates, posters, the poster picker) are still frames (`.motion-still` pauses their animations); the studio’s copy of the page is still until «Показать анимации». «↻ Обновить приложение» at the bottom of Design and in More reloads the app.',
          'Where speaker photos are set: Design → «🎤 Фото спикеров на встречах» (groups.speaker_look, PUT /api/groups/:id/studio {speakerLook}) for all the ministry’s meetings; a design template’s own (Шаблоны → template → «Фото спикеров на постере»); a single meeting’s (meeting → «Постер»). Resolved own → template → ministry in toMeetingRows. On the poster the spots follow its lines: top-right lines up with the logo row, bottom with the title’s last line, a side column hugs the 40px margin (SpeakerStrip `side`).',
          'Bot picture of an event (eventPictureId in lib/eventRoster.ts): with a cover photo, the photo itself; the phone-drawn poster only without a photo or with a poster template — a drawn poster could come out black on iPhones.',
          'Running cap (lib/perf.ts rebalance): of the animation layers in view, the biggest run (6, lite 3) — by on-screen size, not by arrival. By arrival, the header, quick buttons and an event’s several cover effects used up the budget and the meeting panel and tiles stood still.',
          'Design precedence (one rule): own → template → ministry default → app default. A meeting leaves the ministry’s default template only with its own look (design.custom); own fonts / sizes / speaker photos don’t. A form sending the default template back stores none (api/meetings.ts), so meetings keep following the default. Speaker looks and animation settings are merged field by field (mergeLooks / mergeTunes in lib/meetings.ts) and forms store only the changed fields (SpeakerLookControls `base`, MotionTargets diff).',
          'One place per meeting: «🎨 Оформление» (components/MeetingDesignSheet.tsx) — opened from the meeting hero, its «Изменить» form and Design’s meeting list. It shows «Откуда оформление» (look / animations / speaker photos / layered poster: as for all meetings, own, or a chosen template) with ↺ «Вернуть» per part, the layered-poster picker, look & poster, speakers, speaker photos, animations with settings, and the people cards (PeopleLookEditor). Rows carry `ownTemplateId` (the meeting’s own choice); «Как для всех встреч («…»)» in CoverLookControls follows the ministry default (`followTemplateId`).',
          'Events follow the same rule: groups.event_template_id («Оформление всех событий» in Design → Шаблоны), resolved in lib/events.ts (own look leaves it; the form’s «Как для всех событий» stores none); event speaker looks merge ministry → template → own. Edit conflicts: meetings.look_version / events.look_version go up with every look change; the 🎨 sheet and the event form send the version they opened with and get 409 «look_changed» (a notice, nothing overwritten) if someone changed the look meanwhile. «Применить к серии» copies only the fields that save really changed. A one-tap Studio theme can be undone («↺ Отменить тему»).',
          'Cover slideshow: events.cover_slides JSON {mediaIds (up to 9), seconds 2–20}; the cover photo first, then these in turn, each fading in and settling from 114% to its size (CoverPicture / useSlide in components/CoverSlideshow.tsx), the cover effects stay on top (the glitch tears whichever photo shows). Set in the event form, «Слайд-шоу обложки».',
          'Colour and processing effects (group «Цвет и обработка»): vignette, duotone (the ministry colours / animation colour), photo filter, cross processing, HDR, halftone, lens flare, grunge, lens blur (tilt-shift), motion blur (SVG sideways blur). With the cover photo they change copies of the photo (CSS filters / blend modes) and are drawn once — they cost nothing per frame.',
          'Pinned events on the church main page are a studio part of their own (`pinned` in CHURCH_MODULES; Design → Главная церкви → «Закреплённые события»): its animations + layers (with settings), edge, shine and corner radius apply to every pinned card (PinnedEventCard in Hub.tsx); with animations set there they replace each event’s own cover effects, without them each event keeps its own.',
          'Photo effects (group «Фотоэффекты», components/PhotoEffects.tsx): smoke and clouds, ice on the screen, cracks, light leaks, 35 mm film, RGB split, oil painting, gloss, inflated foil. Textures are SVG noise / lighting filters drawn once as pictures (data URIs — write # in them, encodeURIComponent turns it into %23) and then only moved or faded; with a cover photo, RGB split and oil painting change the photo itself.',
          'Burning outline styles: Огонь, Свечение, Пульс, Орбита, and new Неон (flickering tube), Искры (sparks flying off the edges), Электричество (lightning arcs flashing along the edges), Блеск (a glint running round). Gradient and rainbow colours and the new styles are drawn as a ring + glow (`.burn-ring`, burnPaint in Burn.tsx, extras in BurnFx); each style moves them its own way, in steps or by transform/opacity.',
          'Burning outline colours: any colour (colour picker), «Радуга» (rainbow, slowly turning) or «Градиент» of two colours — design.burnColor = #hex | rainbow | grad:#a,#b; drawn by burnPaint (Burn.tsx) as a ring plus glow (.burn-multi).',
          'Performance: decorative animations longer than 1.2 s run on a 30-a-second beat (24 on lite) — lib/perf.ts capAnimations sets steps() easing on each animation; the page background moves 4 times a second (glass above it re-blurs only then); glass cards with an animation inside skip the blur; lite glass has no blur; the fire and burn outlines flicker in steps. Pinned events on the main page show their cover effects.',
          'Event cover effects combine: up to 8 (MAX_EFFECTS in shared/motions.ts; the first in `events.motion` + `motion_tune`, the rest in `motion_layers` JSON [{kind, tune}], migration 0043), picked in a fold-away block (CoverEffects: one line with what is on and «Изменить»; opened, tap animations on/off, each picked one’s settings under it, «Готово — скрыть эффекты»). While it is open the cover photo preview sticks to the top. Drawn by CoverEffectLayers on the cover everywhere, the event screen’s big photo included.',
          "Event cover animation: `events.motion` + `events.motion_tune` (migration 0042), picked in the event form (section «Анимация обложки», when there is a cover photo or a designed cover) and in Design → restyle an event; drawn by EventCover everywhere (event screen, home tile, list). New animations in shared/motions.ts (the animation list lives there so events can use it): Retro and digital — glitch (strips of the cover picture tear sideways, red/cyan copies jump, scanlines; without a picture strips of light), crt (scanlines, rolling bar, dark corners), static (TV snow), matrix (digital rain); Stage and party — spotlight (sweeping beams), disco (turning mirror-ball dots), sparkle, hearts. Picker previews aren't held back by the running cap on full quality (`preview`).",
          'Animation settings: tapping an animation in the Design studio opens its own settings under it (MotionTuneControls): speed, size, strength, angle (arrows or any degree), colour, plus per-kind knobs from MOTION_KNOBS — density (amount / distance between lines / square size / flame tongues), weight (thickness / particle size / flame height), sharp (flame edges / glow clarity). Each animation of a part keeps its own settings in `ModuleLook.tunes` (layers too; `tuneFor` falls back to the old shared `tune`). Shines have strength, speed and slant (`shineTune`). Flames are pointed masked tongues in two rows, bent by noise and cut sharp by an SVG blur + alpha threshold.',
          'Separate animations for the meeting screen, the home tile and the poster: templates (`tile_motion`, `poster_motion`) and each meeting (own values; `MeetingRow.tileMotion` / `posterMotion` resolved meeting → template). In the template and restyle sheets the animation picker follows the preview carousel (В приложении / Плитка / Постер); the poster designer has its own picker. The sent poster picture keeps one still frame.',
          'Saved effect sets (components/EffectSets.tsx, table effect_templates, migration 0055, /api/effect-templates): at the top of every effects picker — event cover, post, free poster, poster picture layer — tap a set to put its effects with their settings on, or «💾 Сохранить как набор» to keep the current ones under a name. Shared church-wide; open to designers and those who manage events or meetings; the maker or a church admin deletes one (✕). Same effect twice in a set becomes a copy with its own settings.',
          'Particle animations (embers, bubbles, snow, fireflies, confetti, sparkle, hearts, leaves, snowfall, petals, icon float/rain/orbit) are drawn on a canvas (components/ParticleCanvas.tsx), not as moving elements: all the particle effects of one block share one canvas (`LivingLayers` splits a block’s animations; used by cover effects, Studio parts, pinned events and poster pictures), each particle is drawn once into a small picture and then only moved, one shared clock draws at 24 frames a second (20 on Light), nothing is drawn off screen, and Still / reduce-motion show one still frame. Paths and timings copy the CSS ones (particleData.ts). On the test page: 59 instead of 51 frames a second, style work 113 → 33 ms/s, 228 moving elements → 0.',
          'While a sheet is open (html[data-sheet], set by Sheet) the page behind it stands still and drops its animation layers; long lists of live previews (the animation picker) draw only the tiles near the screen (`useNearScreen` in lib/perf.ts); particle canvases inside a `.motion-still` copy (the studio copy until «Показать анимации») draw one frame. Before this, opening a studio part on an iPhone held ~80 animation layers and Telegram showed a blank page.',
          'Moving posters (lib/recorder.ts, components/MotionExport.tsx): «🎬 Анимированный постер» in the meeting announce sheet and the event’s «Афиша и списки» records a 6-second seamless loop and the bot sends it to the person (POST /api/me/animation: MP4 or GIF, both sent with sendAnimation so they play in the chat, with a caption: the announcement text for a meeting, title / dates / place for an event). The event’s moving poster always says what, when and where (a photo cover gets them over it; a designed cover or poster template gets a band under it). Quality picker (MotionExport `QUALITY`): Стандарт = video 720p / GIF 540 px; Высокое = 1080p / 640 px; Максимум = 1080p with more detail / GIF 720 px (GIFs over 9 MB are recorded again narrower). GIFs use ordered dithering so gradients don’t stripe; the video is sharper. The event’s moving poster uses the event screen’s own cover shape (4:3) and name block (`EventHeroText`), so both line up. Generated textures (smoke, frost, grain, static, grunge…: SVG noise pictures, which the drawing library turns black) are converted once into ordinary pictures at their own size before recording, and the cover photo that some effects draw themselves (glitch, RGB split, duotone, tilt-shift, oil…) into a small embedded JPEG — iPhones leave big photos out of the drawing (`preparePictures`); each layer is drawn once and thrown away before the real frames; every animation kind was checked to record and move. The recorder works in layers: below the effects (background, photos drawn by our own code) and above them (texts, speaker photos, logo) are drawn once; each `.living-clip` effect is paused and stepped through time (CSS animations by `currentTime`, particle canvases by `seekParticles`) and mixed in with its blend mode; the last 0.75 s fades into the start. MP4 = WebCodecs H.264 + mp4-muxer, fed frames the way that comes back right on this phone: `pickFeed` encodes a red/green/blue/white test picture as I420, NV12, RGBA or the canvas, decodes it on the phone and keeps the first with the right colours (none = a GIF instead); the file’s colour label is BT.709 unless the encoder reports a real one (an iPhone video came out blue-grey and blurred while the GIF of the same frames was right) (720 px wide, 20 fps, ~0.5–1.5 MB); a phone without H.264 gets a GIF (gifenc, 400 px, 10 fps). `FullMotion` (lib/perf.ts) draws a recorded copy’s effects in full whatever the phone’s graphics setting; motion «off» is lifted while recording.',
          'Video animation of a part (Design studio → a part → «🎬 Видео-анимация»; header, calendar, posts, bottom bar, church menu — `BAKE_PARTS`, parts with one block a screen): the part’s surface, picture, animations and shine are recorded once (lib/recorder.ts, sample block of `BAKE_SIZE`) as a 6-second MP4 loop, uploaded (POST /api/groups/:id/loops or /api/church/loops, ≤ 1.2 MB, stored like pictures) and saved as `baked` {mediaId, key, w, h} on the part’s look. `bakeKey(look)` fingerprints what the loop shows; `freshLoop` uses it only while it matches, so any change brings the live effects back until it is recorded again. SkinLayer then plays one muted inline <video> (LoopVideo: plays only on screen, pauses under sheets, first frame on Still / motion off) from the public /media/v/:id (videos only, byte ranges for iPhones). Texts, buttons, edges and corners stay live.',
          'Announcements with a moving poster: the switch «🎬 Отправить постер с анимацией» in the meeting announce sheet records the poster’s loop (quality 0.09 to stay under 1.2 MB), stores it like a picture (POST /api/groups/:id/loops) and sends it as the poster; the outbox sends any stored MP4 queued as `photo_media_id` with sendAnimation (lib/outbox.ts `resolvePhoto`, lib/media.ts `mediaUpload`), so tests, approval requests and announcements all play like a GIF. Without effects or without H.264 on the phone the still picture goes.',
          'Event reminder plan (event screen → «Напоминания», managers): `events.reminder_plan` JSON {minutes[≤5 before start], audience all/serving/going, picture none/still/moving, mediaId} (migration 0060). Overrides the ministry rule `event_reminder_hours` for that event; `sendPlannedEventReminders` (lib/eventReminderPlan.ts, every 5 min) claims each time in `job_runs` (`event_remind`, period `minutes:startsAt`), sends one message when several are due, and `skipPassedSlots` marks times already gone when a plan is saved or the event moves. A moving picture is recorded in the app on save (`recordPosterVideo`) and stored as `mediaId`. The manual reminder sheet now defaults to the animated poster when the event has effects.',
          'Video cover of an event (event → «Афиша и списки» → «🎬 Видео-обложка», for those who may design it): a single cover photo with effects (no slideshow, no poster template) is recorded as a loop (POST /api/events/:id/cover-loop, DELETE to remove; `events.cover_loop` {mediaId, key}, migration 0052). The server fingerprints the photo and effects (`coverLoopKey`); rows carry `coverLoop` only while it matches, and CoverPicture then plays the video over the photo instead of the live effects (event cards, the pinned card — unless the studio’s pinned animations replace the effects —, the event screen). Titles stay live text. Event reminders and approval requests send the moving cover (`eventMovingId` in lib/eventRoster.ts) when one is current, else the still picture.',
          'Labels and positions: the fill drifts (gradient, rainbow, metal), the chosen movement runs alongside, and patterns (stripes, dots, checks, waves, grain) slide one tile per loop on an oversized layer (transform only). All of it stops on «Спокойно», «Без анимации» and Still graphics.',
          'Effect colours: the colour setting reaches smoke, frost and cracks (their SVG textures are made in that colour), and stars, waves, bokeh, bubbles, lines, grid, lens flare, vignette, halftone and gloss (CSS `var(--p-color)` through color-mix). Photo filters (HDR, blurs…) have no colour. Event cover effects can repeat: «＋ Дым» under the effects adds a copy with its own settings, turned round 180° (smoke from the other side); copies are stored as further `motionLayers` of the same kind (up to 4 layers in all).',
          'Graphics on this phone (More and the Design tab): Auto / Full / Light / Still, saved per phone (church.quality). Light = half the particles (a third in small blocks), no flowing colours, edges, shine or flicker, pauses while scrolling; Still = designs stay, nothing moves (animation layers not drawn). Auto starts in Light on weak phones and steps down by itself when frames drop below 40 per second, with a one-time notice.',
          'Noise textures (smoke, frost, film grain, oil canvas, foil, grunge) are SVG noise filters drawn once into a PNG (lib/texture.ts, useTexture) and shared: iPhones redo SVG filters on every moving layer and could run out of memory with several on one page.',
          'Moving posters: event cover photos (CoverPicture) are marked data-shot="under", so recordings and poster pictures draw them with our own code — iPhones often left the big photo out of the drawing library’s picture, and a recorded cover came out as effects over black (seen in the uploaded video: aurora + scanlines, no photo). Every canvas a recording makes is freed at once (freeCanvas in lib/poster.ts) — iPhones keep dropped canvases and a second recording got empty ones (no photo). GIF quality: 540 / 640 / 720 px; a GIF over 9 MB is recorded again narrower, because Telegram sends bigger GIFs as a file instead of playing them (MotionExport, GIF_MAX_BYTES). The video (up to 1080p) has no such problem.',
          'Animated poster to others: the text under it is editable, and those who may publish there (canPublish) pick «Кому»: Мне / Выбранным (members of the ministry) / Всему служению / Всей церкви (church admins) / Тем, кто служит (event duties; meeting leader, speakers, snacks, helpers — lib/posterSend.ts). POST /api/me/animation?to=…&kind=event|meeting&id=…&users=…: the bot sends it to the sender first, then the same Telegram file_id to the others through the outbox (no second upload), with an in-app notification and an audit entry.',
          'Poster composer (components/PosterText.tsx, LivePreview in MotionExport.tsx): the poster is shown live, at most about a third of the screen tall and pinned at the top of its section while the settings scroll (as in every design screen: studio parts, posters, meeting design, event/post editors, speaker photos) (moving, as it will be recorded — the recording is made from that very copy, laid out at 400 px / 540 px for meetings and shrunk to fit). Text on it: the design’s own (designed posters), own words (prepared what / when / where, editable; first line big; font from FONTS, size, top / middle / bottom) or none — a clean loop. Meetings draw a bare poster (`MeetingPoster bare`) under own words or none. Used in the event’s «Афиша и списки», the meeting announcement (applies to the still picture too) and event reminders.',
          'Design tab: folding sections (components/Fold.tsx; open state per phone, church.fold.*; closed sections aren’t drawn): 🎬 Animated poster, 🖼 Screen studio, 🪧 Posters, 🎨 Templates, 🎤 Speaker photos, 📅 Upcoming items, ⚙️ Settings (design lock, graphics, reload). Animated poster without an event (components/FreePoster.tsx): ministry colours, a phone photo (kept on the phone, made ≤1600 px) or a poster template; shape 4:3 / 1:1 / 4:5 / 9:16; the cover effects picker (several, copies, settings); own words or none; recorded and sent to one’s own chat to forward. Where a poster has no animation yet, designers get «🎨 Добавить анимацию» (NoMotionPrompt).',
          'Animated posts: a post’s cover can wear moving effects like an event’s (post editor → «Анимация обложки»; stored in design.effects: motion, motionTune, motionLayers; drawn by PosterMedia over photos or colours). Publishing with the bot message: picture «Постер» or «🎬 Анимированный постер» (recorded on the phone, lib/movingPoster.ts, posterMediaId is then a video and the bot sends it as an animation). Rows carry posterMoving (the poster plays from /media/v/:id in the re-send sheet). The editor also has the animated poster (live preview, text on it or none) to send to oneself.',
          'Pictures with reminders and announcements: none / poster / 🎬 animated poster (previewed). The animated one is recorded on the phone (lib/movingPoster.ts: video ≤ LOOP_MAX_BYTES, made narrower if too big), stored via /api/groups/:id/loops (designers, settings, announce, meetings.manage, events.manage) and sent as `posterMediaId` (remindEventSchema / announceMeetingSchema) — test, approval request and send all carry it.',
          'Meetings part: the meetings’ animation (meeting screen and tiles); switch «У плитки своя анимация» to give the tiles a different one.',
          'Above the copy: «Фон экрана» (page background) and «Анимация входа» (how the ministry page appears).',
          'All animation settings live here now; ministry settings and the poster sheet point to Design. Each person can still turn motion down or off for themselves in «Ещё».',
          'Developers: data in groups.screen_look / church_settings.screen_look (ScreenLook in shared/screenLook.ts), saved by PUT /api/groups/:id/studio (designer or settings) and PUT /api/church/studio (admins). Parts read it with useModuleLook + skinClass/skinStyle/SkinLayer (components/ModuleSkin.tsx); CSS .skin-*, .edge-*, .living-*.',
          'New animation: add it to MEETING_MOTIONS and MOTION_GROUPS (shared api.ts), meetings.motions in ru/en/lt, a layer in LivingLayer (components/ui.tsx) and its .living-… CSS.',
        ],
      },
      {
        title: 'Restyle a meeting or event',
        steps: [
          '«Дизайн» → a meeting or event in the list → choose the ministry look or a template → Save.',
          '«Открыть полный редактор» opens it for the full poster designer; posts open the post editor.',
        ],
      },
    ],
  },
  {
    key: 'posts',
    icon: '📢',
    title: 'Posts & home page',
    items: [
      {
        title: 'Write / edit / delete a post',
        steps: [
          'Ministry home → «Пост». Photos, headline, blocks, type, look, who gets the notification.',
          'Post menu (⋯) → edit, pin, resend, delete.',
        ],
      },
      {
        title: 'Arrange the home tiles',
        steps: [
          'Hold a tile, then drag it to another place. Tap a tile to expand it, again to fold.',
          'Several meetings on one day share one tile; tap it to see them all.',
          'The calendar tile can be hidden (expand it → hide) and shown again from the calendar.',
        ],
      },
    ],
  },
  {
    key: 'money',
    icon: '💶',
    title: 'Money',
    items: [
      {
        title: 'Add income, expense or donation',
        steps: [
          '«Касса» → income / expense / donation → amount, category, person, receipt photo.',
          'Meeting expenses: meeting → «Добавить расход» (counts against its budget).',
        ],
      },
      {
        title: 'Set the current balance (cash count)',
        steps: [
          '«Касса» → on the balance card «✎ Указать текущий баланс» → type what is really there now.',
          'The difference is saved as one entry «Корректировка баланса» (income or expense), so the history still adds up.',
        ],
      },
      {
        title: 'Delete ALL treasury data of a ministry (church admins)',
        steps: [
          '«Касса» → bottom of the screen «🗑 Удалить все данные кассы» → type the ministry’s name → confirm.',
          'Every entry is deleted for good and the balance becomes 0. Download a report first if you need the history.',
        ],
      },
      {
        title: 'Remove (void) a transaction',
        steps: ['«Касса» → tap the transaction → void → confirm.'],
        note: 'Voided entries stay visible as crossed out, for honest accounting.',
      },
      {
        title: 'Reports (PDF / Excel)',
        steps: [
          '«Ещё» → «Отчёты» → period → treasury, attendance or «Статистика с графиками» (people.view: the Statistics screen’s PDF / Excel — people per meeting day graph, kinds of meetings, guests; fetchStatistics). The bot sends the file. Chips «Какие встречи» (MeetingSourcePicker, also on Statistics) narrow it to one repeating meeting: GroupStatistics.sources (key s<schedule> / r<series> / w<weekday>-<HH:MM>, listed with 2+ meetings), ?only=<key>.',
          'The treasury PDF has a coloured summary, a month-by-month chart and coloured bars for income, expenses and donors.',
          'Charts in the app: «Касса» → «Статистика» — balance over the year and income/expenses per month.',
        ],
      },
    ],
  },
  {
    key: 'phone',
    icon: '📱',
    title: 'Phone & notifications',
    items: [
      {
        title: 'Add the app to the phone home screen',
        steps: [
          '«Ещё» → «Иконка на экране телефона» → «Добавить на экран».',
          'Android: Telegram asks “Add to Home screen?” → «Добавить». No window: in the app ⋯ (top right) → “Add to Home Screen”.',
          'iPhone: Safari opens → Share (square with arrow) → “Add to Home Screen” → «Добавить».',
          'The card shows these steps for the person’s own phone, and a message when it worked or failed.',
          'Needs a recent Telegram.',
          'Icon: «Настройки церкви» → «Фото бота и иконка на экране телефона» → use the church logo or choose a photo. Icons already added may update later.',
        ],
      },
      {
        title: 'Notifications on the phone',
        steps: [
          'Everything (reminders, LIVE, announcements, duties) comes as bot messages = normal Telegram push notifications.',
          'Each person must press Start in the bot once and not mute it.',
          'A shortcut on the home screen can’t show a number badge (Telegram doesn’t allow it); the unread count shows on the Telegram app icon.',
        ],
      },
      {
        title: 'Animation level',
        steps: ['«Ещё» → motion: off / calm / lively.'],
      },
    ],
  },
  {
    key: 'dev',
    icon: '🛠',
    title: 'Developer: project & deploy',
    items: [
      {
        title: 'Deploy',
        steps: [
          'Staging: every push to master deploys (migrations, Worker, secrets, webhook).',
          'Production: GitHub → Actions → Deploy → Run workflow → production.',
        ],
      },
      {
        title: 'Change the database',
        steps: [
          'Edit apps/worker/src/db/schema.ts.',
          'cd apps/worker && npx drizzle-kit generate --name <what_changed> (never hand-write migrations/meta).',
          'Data fixes may be appended to the generated .sql after a “--> statement-breakpoint”.',
        ],
      },
      {
        title: 'Add a text to the interface',
        steps: [
          'packages/shared/src/i18n/ru.ts is the reference; add the same key to en.ts and lt.ts (typecheck enforces it).',
          'Use it in the app as t.section.key.',
        ],
      },
      {
        title: 'Before pushing',
        steps: ['pnpm typecheck · pnpm lint · pnpm format:check · pnpm test · pnpm build'],
      },
      {
        title: 'Developer access',
        steps: [
          'Developers are church admins whose Telegram ID is in the ADMIN_TELEGRAM_IDS secret.',
          'They see «Телеметрия» and these «Инструкции» on the main screen.',
        ],
      },
      {
        title: 'Shader engine and phone memory',
        steps: [
          'Smooth effects — silk, colour flow (mesh), liquid gradient, marble and the moving gradient fills of poster colour layers — are drawn by components/ShaderEffect.tsx: ONE shared WebGL context draws each block small (RES per kind) and copies it onto the block’s own 2D canvas; one 24 fps clock; recordings step them with seekShaders / holdShaders.',
          'Why: measured at an iPhone’s 3× pixels, the old blurred CSS layers were 2–4× their box; one poster held ~260 MB of graphics memory (now ~75), the poster picker with 24 thumbnails ~400 MB (now none).',
          'Thumbnail grids wrap posters in StillMotion (lib/perf.ts): no effect layers at all — a paused animation still keeps its layer.',
          'Inside .layered-poster one rounded-corner mask sits on the poster itself; its .living-clip layers have none.',
          'GPU (Pixi) effects keep their canvas while sliders move; settings are read on every frame.',
          'New tune options (shared motions.ts): chaos, seed (🎲), colors (up to 4), symbols (digital rain). New effects: liquid, marble.',
          'Text effects in the letters: fxEdge line (thin border, default) / none / cover (over the outline too); the letter mask reaches past the text box so tails of g/y are covered.',
        ],
      },
      {
        title: 'More shader effects, words, sun, text bend',
        steps: [
          'Shader kinds (ShaderEffect.tsx, SHADER_KINDS): flames is now a fiery glow (burning clouds; the old CSS flames are gone), topo (contour lines; glow = neon), fur (brush-stroke swirl round x/y), streaks (motion-lines wall), ribbons, plasma, kaleido, cells, holo, sun (disc + rays + lens flares, x/y, drift), sunburst, halo. Shader keywords: never name a GLSL function flat / sample / etc. — one reserved word breaks every effect.',
          'New tune fields (shared motions.ts): glow, x / y (place: 9 quick spots + sliders), drift, words (up to 10), font. MOTION_KNOBS lists which knobs each effect shows.',
          "Digital rain with `words`: whole words fall, one word a column, in their order (rainColumns in ui.tsx). Word wall (`wordwall`): rows of the words sliding both ways, every other row an outline, in the chosen font (drawn on the block's ParticleCanvas — drawWords, one cached strip per row).",
          'Text bend (`warp` on a poster text layer: arc / bulge / wave / flag / rise, amount −1…1): WarpedText in LayeredPoster.tsx draws the letters bent onto a canvas (outline in the canvas, shadow/glow/bevel as picture filters); effects in the letters use the same drawing as their mask (bendAt).',
        ],
      },
      {
        title:
          'Sublayers, drag handles, 12 more effects, sorted effect picker, Design in two parts',
        steps: [
          'Sublayers (poster editor): any poster layer can have `clip: true` — it then belongs to the nearest layer under it that isn’t a sublayer (layerGroups in shared/posterTemplates.ts) and shows only where that layer is: inside a cut-out’s outline, a text’s letters, a colour layer’s shape, an effect layer’s box. In a layer’s settings: «Добавить слой только поверх этого» (gradient, colour, effect, picture, text) and the switch «Показывать только поверх слоя под ним». LayeredPoster draws them inside the base layer’s masked box through SubSpace (the poster’s own coordinates, moved back from the layer’s centre and turned back by its turn), so a sublayer is placed on the poster, not on its layer. Layers move with their sublayers; deleting a layer leaves its sublayers as ordinary layers; a hidden layer hides them.',
          'Drag handles (PosterGestures, editor only): the chosen layer has a corner handle (resize) and side / bottom handles (stretch one way — pictures get `stretch`, colour and effect layers their width / height). Sizes go far past the poster (LAYER_REACH: size up to 2000 %, centre −300…400 %); the poster cuts off what is outside it. Handles of a layer bigger than the poster wait at the poster’s edge.',
          'New effects (shader engine): nebula, clouds, caustics (water light), ink, lightning, pulserings, honeycomb, dotwave, grainient, beams, stainedglass, crossglow. To add one: its name in MEETING_MOTIONS + a MOTION_GROUPS group + MOTION_KNOBS (shared/motions.ts), a fragment in FRAGMENTS + RES + SHADER_KINDS (ShaderEffect.tsx), its name in ru/en/lt.',
          'Special blurs (picture filters in GpuEffect.tsx PHOTO_FRAGMENTS, groups adjust and gpu; near the picture’s edges they read the picture folded back — atm() — not the edge pixel repeated): lensblur (32 samples over a disc, bright spots weighted up so they open into bokeh), spinblur (swept round the middle), dirblur (along one direction; the how-many knob turns it), tiltblur (a sharp band with ever softer edges above and below, a miniature), flutedblur (ribbed glass bending and softening each strip). They don’t move, so like the oil painting they are drawn once and again only on a new size or settings (STILL_FILTERS).',
          'Birthday times (church settings → «🎂 Дни рождения»): the weekly list has a weekday and a time with minutes (birthdayReport.hour + minute), the day-of note its own time (dayOfHour / dayOfMinute; none = the weekly time). Both use the phone’s time picker (TimeField). sendBirthdayReports moved from the hourly job (which ran at :07) to the 5-minute tick: each list is due for an hour from its time (a late or missed tick still sends it) and claimed per day in job_runs (birthday_week / birthday_day), so it comes within 5 minutes of the time and never twice; the Telegram birthday sync runs only when something is about to be sent.',
          'Table of people (People screen → «⬇️ Таблица людей», components/PeopleSheet.tsx, lib/peopleSheet.ts): for people.manage. Columns are ticked (PEOPLE_FIELDS; the choice is kept on the phone, church.peopleSheet.fields): first and last name, position, labels, birthday, age, Telegram name, on Telegram, role, status, joined, attendance (last 8 roll calls), last in the app, parents’ consent. Those waiting to join and those who left can be added (?status=all). peopleTable builds plain rows in the sheet’s own column order and writes «нет данных» for anything unknown; peopleXlsx makes the file (frozen coloured heading, a filter on every column); it comes through the bot like the other reports, or is saved on the device outside Telegram. GET /groups/:id/members carries birthday, birthYear and lastSeenAt only for people.manage (null for others).',
          'Icicles (shader engine, kind `icicles`, group nature): square-cut bars hanging from the top at four depths, lengths following a slow wave, blue above and lit white to the tip with an ice-blue cap, coloured in 14 steps like pixel art. Each bar sways from the point it hangs on, in its own time and to its own side: a shear by depth below the top (bars stay square), up to about two column widths at the tip, so each pixel checks five columns. Knobs: how many, how long (weight), sway (chaos), variation, four colours (top, body, lit tip, cap), background colour.',
          'Eight more shader effects (all transparent over a photo unless a space colour is set; each comes round exactly in a recorded loop): stagebeams (moving-head cones from the top through haze, group stage), lasers (a sweeping fan of thin beams from the bottom, going on and off in turn), equalizer (bars bouncing in lit steps, coloured bottom-up, a faint mirror), anamorphic (cinema lens streaks: bright points drawn out sideways, with ghosts), raindrops (beads on glass coming and going, big drops sliding down in jerks with trails, group nature), lanterns (sky lanterns rising at three depths — each climbs its own column a whole number of times per loop — group sacred), ocean (rows of waves rolling in, foam on the crests, sky left open) and neontubes (bent neon tubes with flicker, group retro). Registered like every shader kind: ShaderKind + SHADER_KINDS + density + FRAGMENTS + OWN_DEFAULTS in ShaderEffect.tsx, MEETING_MOTIONS / MOTION_GROUPS / MOTION_KNOBS in shared motions.ts, names in meetings.motions (ru/en/lt).',
          'Seamless recorded loops: a recording tells the shader engine its length (holdShaders(…, loop) → uniform u_loop, in the painter’s own time = seconds × speed). Helpers in COMMON: loopHz / loopW round a repeating motion to a whole number of cycles per loop, drift(v) moves a texture at v a second live but round a circle (back at its start) when recorded. The newer backgrounds use them (overflow … squares, smokeveil, lightwave, vapor, paintclouds, paintfall, wisps): their last frame runs into the first. Every recording still crossfades its end into its start — now a tenth of the loop (¾–2 s), eased — so older effects join softly too.',
          'More backgrounds (shader engine): after worship loops — overflow (thin vertical streaks rising to a jagged rolling edge, brightest down the middle), presence (soft columns of light swaying and rising), ether (glowing white smoke threads: ridges of a folded noise field), ledwall (a wall of bulbs, runs of lit ones falling down columns), diagonals (see-through bars sliding at a slant); crosses (group sacred, placed like the other crosses) — crossdraw (a light travels round the outline and leaves the cross drawn, holds, fades, again), crossgrid (rows of small crosses, waves of light and single flares), crossdust (specks gather into a cross and drift apart), crossgold (bevelled gold metal lit from above, a shine sweeping over it), crossspin (an outline turning round its upright, a fainter copy behind for depth); a new picker group «Геометрия» (geometric): trigrid (triangles lit by waves, bright seams), isocubes (tumbling-block cubes, a light circling round), lowpoly (flat facets coloured from a flowing gradient), lattice (three sets of fine lines at nearly the same angle: moiré bands), squares (squares flowing outward from the middle, turning) — plus the older geometric kinds listed there too.',
          'Abstract backgrounds after reference pictures (shader engine, group abstract): smokeveil (a soft body of rolling smoke with bright wisps through it, coloured from one end of the palette to the other across the screen — fire orange to violet by default), lightwave (two twisting ribbons of up to 48 hair-thin lines each, the warm bundle from the first colours and the cool one from the last), vapor (big blurred clouds of colour drifting through each other, each changing shape), paintclouds (soft colour clouds smeared diagonally, their ends broken into uneven steps by bands that each shift a little).',
          'Worship and motion-graphics set (shader engine, after a Fable motion-design brief): datawave (dark violet threads on a rolling swell, the crests turned to the light flaring white), wavescape (lines receding to a horizon over a rolling terrain), velvet (thick soft ribbons, a one-pass bloom from wide exponential skirts), golddust / goldburst / goldwave (GOLD: six MOTES depths, the middle sharp and twinkling, near and far as bokeh; where they gather is read at each speck’s own cell so no disc is cut; warm smoke behind), raycurtain and the crosses crossbacklit (a dark silhouette before a burning glow and a curtain of light threads), crossneon (a humming tube in red haze), crossglass (bevel from the distance field’s slope, a moving light, light leaks), crossrays (a cross woven of light threads) — CROSS holds the cross’s distance field and the thread curtain — and downpour (five depths of streaks, mist and splashes; the angle knob slants it). Smoke wisps (fire / ice colours: fine glowing threads where twice domain-warped smoke crosses evenly spaced levels, fading in and out along their length) and painted streaks (paintfall: long anisotropic smears sliding along a slant, bristle ridges lit, dry-brush gaps) after worship motion backgrounds the church uses.',
          'Premium backgrounds, space and Christmas (shader engine): threadwave, particlewave, liquidmetal, curtains, shards, fluted (ribbed glass), dust, swarm, galaxy, starfield, planet (ring = its sharp knob), garland, bethlehem, xmassnow, candles; groups cosmic and christmas. Fields of specks share the MOTES fragment (one disc per grid cell, no particle loop). Sky kinds (nebula, galaxy, starfield, planet) take tune.bg — the colour of space behind them (knob bg, uniform u_bg, overSpace()); unset = see-through.',
          'Line effects (streaks, lightfall, ribbons, risers) are drawn soft and at several depths: tune.lines (1–8, knob lines «Умножить линии») repeats the set of lines at more depths, tune.bend (−1…1, knob bend) waves them; streaks and lightfall share the STRANDS fragment (tapered, feathered strands). Defaults: linesDefault / bendDefault in ShaderEffect.tsx.',
          'Speed: shader painters and particle canvases keep their own phase (time × speed is added tick by tick), so moving the speed slider carries on from where the animation is instead of jumping; sped-up effects are drawn up to 36 times a second. Canvas particles have «Шлейф» (`tune.trail`): the last picture is partly kept, so fast particles leave a flowing tail.',
          'Effect picker (MotionPicker.tsx): a search field, and one type at a time picked in a row of chips — ⭐ favourites and 🕘 recent (kept on the phone: church.fx.fav / church.fx.recent), chosen, own effects, each MOTION_GROUPS type, or all in folding groups. The star on a preview adds it to favourites.',
          'Effect studio: «🎲 Придумать уникальный эффект» (inventEffect in EffectStudio.tsx) builds a new stack by chance — a background, often light and particles, in matching colours with their own pattern numbers; ⧉ duplicates a layer.',
          'Background removal: a second model, DeepLab v3 (3 MB, /media/model/deeplab), finds animals and everyday objects — pets are kept with their people, and a photo without people gives its animal or object. If it fails to load, people are found as before.',
          'Effect sharpness (ShaderEffect.tsx resize): measured before, every shader kind was drawn at 13–56 % of the screen’s pixels and stretched (blocky). Now density(RES): thin-line kinds at the screen’s full sharpness (density counted up to 2×), middle ¾, soft glows ~½, never under one picture pixel per page pixel (soft: ¾); one block’s picture is capped by area (900k px thin-line, 600k soft), then `adapt` still shrinks to 60 % on a slow phone. Edges in the shaders use AA()/aaStep (fwidth via OES_standard_derivatives), so lines and hard edges never show stairs; far synth-grid lines fade instead of shimmering. A recording draws shaders and particles at its own output scale (holdShaders / holdParticles with k). Particle canvases: up to 2× on full quality. Frame rate: shader and particle clocks run at 30 pictures a second and switch to 60 after a few seconds of easy drawing on full quality (slow drawing gives up 60 first, then sharpness); lite stays at 20. The effect picker only scrolls its chip row sideways (an inline scrollIntoView ref used to pull the page back up on every settings change).',
          'More effects: depth lines (vertical bars at several depths, lines × and bend like streaks), wire mesh, prism light, glass blobs, ring tunnel, oil paint (impasto strokes painting over the last painting in 9-second cycles), VHS and signal glitches (shader engine); and picture filters drawn by the graphics chip in GpuEffect.tsx PHOTO_FRAGMENTS — oil painting of the photo (Photoshop-style: anisotropic Kuwahara dabs ported from the MIT AKFUnity6 — notice in THIRD_PARTY_NOTICES.md — then the colours dragged along the strokes and bristles combed in by line integral convolution, lit from the top left; two passes over a copy of the photo at the size it is shown, so strokes look the same on any screen density and the picture sits exactly where the original does; painted once, redrawn only on resize or new settings), and after the MIT glitch-core: 8-bit (Game Boy / PICO-8 / few-levels palettes, by amount), pencil sketch, neon edges, mirror; and glitches after X-PostProcessing-Library and felixturner’s Bad TV (both MIT): block, line, analog noise, wave jitter, scan-line jitter, tile jitter, RGB split, screen jump, Bad TV. A picture filter added as a sublayer of a picture becomes that picture’s own effect (drawn from its photo in its box), datamosh, pixel sort, scan shift. Their GLSL avoids dFdx/dFdy (WebGL 1 phones).',
          'Design tab: its parts are a list (beside the work area on a computer, a row to swipe on a phone) in two groups — «Создать» (animated poster, posters, effect studio) and «Оформление приложения» (screens, templates, speakers, items, settings); one part is open at a time (church.design.section).',
        ],
      },
      {
        title: 'Effect studio (own effects), more effects, full screen, Instagram view',
        steps: [
          'Own effects = effect templates (effect_templates). Design → «Студия эффектов» (EffectStudio.tsx): up to 8 layers of built-in effects, each with all its settings plus a blend mode (`tune.blend`, MOTION_BLENDS) and a place in the frame (`tune.box` x/y/w/h %, dragged on the preview). Pickers show them under «⭐ Мои эффекты»; picking one stores kind `custom` with `tune.ref` = the template id, drawn LIVE by CustomEffect (ui.tsx) — editing the template changes it everywhere. An own effect can’t contain another (schema refine + builtIn()).',
          'GET /api/effect-templates is open to every member (their phones draw own effects); POST/PUT/DELETE need design or manage rights; PUT/DELETE only the maker or an admin (others save a copy).',
          'placeStyle(tune) puts a layer’s box and blend on its own .living-clip (LivingLayer, ShaderEffect, ParticleCanvas `place`), so the recorder sees them; particle layers with a place don’t share the block’s canvas.',
          'New shader effects: wavelines, tunnel (speed lines, placeable centre), dunes (fluid folds), lightfall (falling light), risers (rising lines), synthgrid, spiral, stripes. Word wall: one gradient across all rows (along()), wordStyle fill/outline/mix, wordFlow alt/same/still, default font Oswald.',
          'Full screen: FullscreenButton (Telegram 8.0+ requestFullscreen; phones and the desktop app), `html[data-fullscreen]` pads the page below Telegram’s buttons (--tg-safe-area-inset-top + --tg-content-safe-area-inset-top). Sheet `wide`: design editors open nearly full-window on a computer, preview left, settings right (lg:).',
          'Poster editor views «Instagram» (feed post 4:5 with the IG frame) and «Сторис» (9:16 with story bars and reply field — the design reflows into the taller shape).',
        ],
      },
      {
        title: 'Smooth editing on a computer; own sizes; saving files',
        steps: [
          'Why the full-screen editor lagged on a computer: the dim behind a sheet had a 2 px backdrop blur, and any blur on screen makes the browser redraw the whole window every frame something moves — a moving preview at 1920×1080 ran at 9 fps, without the blur at 60. `.sheet-dim` (index.css) blurs only while nothing in the sheet moves (no .living-clip / canvas / video), with a single sheet open, and not in lite.',
          'Shader engine (ShaderEffect.tsx): effect pictures are handed over without a copy (OffscreenCanvas → transferToImageBitmap → a `bitmaprenderer` canvas; a plain 2D copy where that is missing). It times its own drawing: too slow → smaller pictures first (`adapt`, 0.6–1, per session only; recordings always draw at full size), then fewer frames; easy → back up. A shader that fails to compile is never tried again (`failed`).',
          'Aurora and goo are shaders now (the CSS ones animated `filter` / used an SVG filter — redrawn every frame). The word wall is drawn on the ParticleCanvas (cached text strips, WORDS_EM_PER_SECOND = 0.18 — very slow by default; Speed still scales it).',
          'The poster maker is layers only (FreePoster.tsx): the four kinds of picture (ministry colours / photo / template / own layers) became one layer editor with starting points — «Начать с»: the ministry’s colours (ministryDoc: brand gradient, title, date and place text layers), a photo (uploaded, made the background) or a saved poster template (its background, layers and frame copied in; asks first, slides and effects stay). A draft of an old kind is turned into layers once when opened (Kept.source: a template unless a layers draft is already there; a kept photo is uploaded as the background). The words under the preview only fill the text layers, line by line (title, date, place, topic): MotionExport preview `plain` hides font, size and place (PosterTextControls plain). In the save panel quality and frames a second are folded into one line, and the message text shows only when the bot sends the poster.',
          'Colour variants (FreePoster «🎨 Цветовые варианты», lib/recolour.ts): up to 5 variants of the design, each the whole design turned some degrees round the colour wheel (HSL hue; white, black and grey stay) — background, colour layers, texts, glows, outlines, frame, effects’ own colours; effects in the ministry’s colour follow through --brand set on the poster; photos only with «Перекрашивать и фотографии» (the layer’s hue adjustment). Variants are not copies: they are drawn from the original each time (looks, memoised), so editing the original changes them all. A tile puts a variant on the live preview; its colour is set by a colour field or a shade slider. MotionExport `variants`: «Все варианты» records the original and each variant in turn (each() → variants.show(i), files numbered from 2). The poster is remounted per variant (key = degrees) because canvases read the brand colour when they start. Ready size «Экран в зале 2000×640»; an own-size poster starts with «💾 Сохранить на устройство».',
          'Own size: the free poster maker (FreePoster.tsx) has «📐 Свой размер» — width × height 200–4096 px, ready sizes, ⇄ swap. MotionExport `size` makes the video and picture exactly that size (fitSize: up to Full HD on a phone, 4K on a computer; H.264 level 5.1 above Full HD). recordLoop `height` keeps the pixel size exact; `still` returns one PNG of the effects at that moment.',
          'Saving: «🖼 Картинку мне» (a still with effects), and «How it comes»: plays in the chat, or as a file (`?as=file` on /api/me/animation → sendDocument, only to oneself; /api/me/photo takes files up to 45 MB). Outside Telegram (a computer browser) the buttons save the file straight to the device.',
        ],
      },
      {
        title: 'Background removal: tap what to keep',
        steps: [
          'lib/cutout.ts: people are found by MediaPipe selfie-multiclass as before; «👆 Tap what to keep» (TapKeepSheet.tsx) uses MediaPipe magic touch (InteractiveSegmenterLegacy, 6 MB, relayed as /media/model/magic-touch) — any object, pet or person under the taps, live preview, then the same tidy-up steps.',
          'defringe() takes the background’s tint out of the soft edge (subject colours from the solid inside).',
        ],
      },
      {
        title: 'Drafts that close the app',
        steps: [
          'lib/drafts.ts marks a draft while its screen is open (useOpeningMark); a normal close/hide removes the mark, a crash doesn’t.',
          'Next start: that draft is set aside (DraftAside card: delete / open anyway) and Design → «Черновики на телефоне» lists every draft, shown open at the top after a crash.',
          'Right after a crash (safe start) the poster editor preview stays still too.',
        ],
      },
      {
        title: 'Who marked attendance, meeting comments',
        steps: [
          'attendance.marked_by changes only for marks whose status changed on a save; RollEntry/MeetingDetail carry markedBy/markedAt, RollResponse.takenBy, MeetingDetail.rollTakenBy.',
          'meeting_comments (migration 0059): GET/POST /api/meetings/:id/comments, DELETE …/:commentId (author, managers, roll takers). Shown folded on the meeting screen (MeetingComments.tsx), MeetingDetail.commentCount on the fold.',
        ],
      },
      {
        title: 'Test people (birthdays, statistics)',
        steps: [
          'Телеметрия → 🧪 Test people: pick a ministry, paste one person a line — “Anna Petrova — 14.05.2001 — Leader” (year and position optional) → Add.',
          '“Only test people” on: birthdays (calendar, bot lists) use only them; off: only the real members.',
          '“Remove all test people” deletes them and switches back to the real members.',
        ],
      },
    ],
  },
];
