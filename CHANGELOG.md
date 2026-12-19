# Versions

The app shows its version at the bottom of «Ещё / More» — version · build date and time · commit.
If the server has a newer one, the «Обновить приложение» row says «Есть новая версия … — обновить».
Raise `version` in the root `package.json` and add an entry here with every update.

Times are UTC. A push to `master` goes to **staging**; production gets it only after
GitHub Actions → Deploy → Run workflow → production.

## 1.5.10 — 2026-12-19

- Big videos (a 30 s stage background at 2000×640 is ~30 MB) no longer fail at the last step, on phones or computers. They go to the server in 4 MB pieces, one at a time (a lost piece is tried again), and are kept in Cloudflare's free file store (KV), from which they are streamed out for «Сохранить на устройство» or sent by the bot — the server barely touches them. Before, the whole file went in one request and the database turned every byte into a separate number: seconds of work, more than Cloudflare allows a request.
- Without the file store (if the deploy can't create it) the pieces are kept in the database as text — still several times faster than before.

## 1.5.9 — 2026-12-19 (commit 6fe44eb)

- Videos made on iPhones, iPads and Macs (moving posters, stage backgrounds in an own size such as 2000×640, living pictures) now use the phone's own video chip: the browser's built-in encoder there is the one made for video calls and kept much less detail than asked for.
- A video whose encoder breaks down while recording, or that won't open, is made again with the other encoder instead of sending a broken file; if that fails too the app says so.
- A failed export now says why — over 45 MB, couldn't send (internet), or the phone couldn't make a video that size — and is reported to Telemetry with the size, length, frames a second and how it was being sent.

## 1.5.8 — 2026-12-18 (commit 7077944)

- Statistics «Какие встречи»: under the period, chips list the ministry's repeating meetings — e.g. «Ср 19:00 · Молодёжка (12)» — found by schedule, by series, or by the same weekday and time. Pick one and every number, graph and the PDF / Excel count only that meeting; «Все встречи» counts everything again. The same chips are on «Отчёты» above «Статистика с графиками».

## 1.5.7 — 2026-12-18 (commit cdbba89)

- «Отчёты» has a third card, «Статистика с графиками» (for those who may see statistics): the same PDF / Excel as on the Statistics screen — people per meeting day as a graph with dates, a section per kind of meeting, guests — for the year, month or period chosen at the top.

## 1.5.6 — 2026-12-16 (commit e428ed4)

- Statistics «По типу встреч»: for each kind of meeting, people a day on average (members + guests; days nobody came are not counted), how many days count, the best day, and every day with its full date («▾ Все дни»). «Людей на встрече» leaves out days nobody came too.
- Clear dates: full dates (weekday, day, month, year) in the meetings list, the PDF and Excel; every bar of the PDF graph carries its date (04.01.2026, slanted).
- Statistics PDF: a section per kind of meeting — its tiles (people a day, days counted, people in all, best day), its own graph and a table of dates; days nobody came are greyed «не считается».

## 1.5.5 — 2026-12-16

- Living picture: «✨ Auto» and the other quick starts work again for pictures with a fire or light near the edge — an effect placed partly outside the picture made the whole set fail without a word. Every area is now fitted inside the picture, and a set that still fails says so.
- Living picture: own size can be typed — each digit used to be checked on its own, so «1280» snapped back to the old size. The size is used on ✓, Enter or leaving the box.
- Living picture: ✨ Auto sees more — clouds (they slowly change shape), a sunset sky (sun glow and beams), water (it shimmers and catches a fire's light), snowy ground (falling snow); dark grass and leaves are no longer taken for sky. People and animals are found in the part shown also with «whole picture» fit, and always get room among the 12 effects.
- Living picture: unfinished work is kept on the phone after every change. Closing the app or going back loses nothing: it opens again where it was left, with the picture, effects and name; saving removes the draft.

## 1.5.4 — 2026-12-16

- Guests can be named at roll call: type a name and tap +, or tap someone who came as a guest before. Names are saved with the meeting (`meetings.guest_names`) and the guest count never drops below them.
- Statistics: a «Всего пришло» tile (members who came + guests), the number of named guests, a «Гости» list with how often each came, and guests' names on each meeting. Excel gets a guest-names column and a «Гости» sheet.
- Statistics PDF redone: banner and tiles like the money report, a bar graph of how many people came on each meeting day (members and guests stacked, the total above), a bold total for each meeting, guests' names and the list of named guests.

## 1.5.3 — 2026-12-16

- Videos no longer turn into a GIF so easily: if the first video setting fails the quick colour test (a computer's graphics chip busy with the poster's effects), the next ones are tried — software, any and hardware encoder, several levels — before falling back to a GIF. A failed test is no longer remembered for the rest of the session. When a GIF is still made instead, Telemetry gets «recorder: no video, a GIF instead» with the size and the settings tried.

## 1.5.2 — 2026-12-16 (commit b4701be)

- «Download picture»: the picture is made on black, as the video is. A poster whose background is see-through came out as a see-through PNG, which viewers show on white — white texts vanished and only a title with a dark shadow was left.

## 1.5.1 — 2026-12-16 (commit f996009)

- Recordings: an effect placed «only on» a picture or a group (a sublayer) keeps its blend mode (screen, overlay, lighten…) in the saved video and picture, as on the screen. It used to be drawn as normal, so a fiery glow meant to tint the letters covered them dark.

## 1.5.0 — 2026-12-16 (commit 887ee78)

- Poster layers can be renamed (open a layer → «Название слоя»); the list shows the name.
- ↶ Undo / ↷ Redo in the layer editor; on a computer Ctrl+Z / Ctrl+Y (also Ctrl+Shift+Z, ⌘ on a Mac).
- ⧉ Copy / 📋 Paste layers (Ctrl+C / Ctrl+V on a computer): the chosen layer with its sublayers, or several picked with Ctrl+click; a pasted copy goes above the chosen layer, a little to the side, and can go into another poster.
- Groups keep their effects: a picture's own effects and its effect sublayers carry over onto the group in that picture's place, living effects keep their area. Layers that move on their own (candle / heart / glow, effects in letters) and effect layers stay outside the group. «↩ Разгруппировать» takes the carried copies away again.
- Recordings: a group's (or any picture's) living effects no longer make thin letters fat and smudged; a saved picture or video of a grouped poster matches the ungrouped one.

## 1.4.0 — 2026-12-16 (commit 0d77402)

- Layer groups in the poster editor and the animated poster maker: «🗂 Сгруппировать слои» — tick layers, and they become one picture layer (the group). Every picture effect works on the whole group (effects only on this layer, living effects, candle / heart / glow); «↩ Разгруппировать» brings the layers back where the group is now.
- Recordings: a layer that a computer's drawing leaves out over a moving effect is drawn again on its own and put back; a report goes to Telemetry.

## 1.3.0 — 2026-12-16 (commit 0a52ffe)

- «👆 Tap what to keep» on a picture with a see-through background (PNG): the picker shows a checkerboard instead of black; a tap on a separate piece takes exactly that piece; see-through parts stay see-through in the cut (a heart-shaped hole is no longer filled black), and the rest is the picture without the piece.

## 1.2.0 — 2026-12-16 (commit 3f5daa0)

- «🎞 Живые эффекты» on picture layers: the picker in group tabs (fire, light, sky, weather, water, life, camera), effects already on the picture marked ✓, a counter (up to 12 different effects on one picture, each in its own area).

## 1.1.0 — 2026-12-16 13:26 (commit 5a862f4)

- Version and build time at the bottom of «Ещё»; a notice when a newer version is out.
- Living picture: «Картинка: заполнить кадр / целиком» — a tall poster no longer loses its top and bottom words.
- Poster / animated poster picture layers: «🎞 Живые эффекты» — all 43 living-picture effects on a layer, several at once (up to 12), each in its own area; the picker in groups (tabs).

## 1.0.0 — 2026-12-16 12:46 (commit ffea493)

- Poster pictures that move on their own: candle flame, heartbeat, neon glow, glowing particles.
- Files saved to a computer arrive whole (fix for the 3 KB file / error 0xC00D36C4).
