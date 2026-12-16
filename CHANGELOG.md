# Versions

The app shows its version at the bottom of «Ещё / More» — version · build date and time · commit.
If the server has a newer one, the «Обновить приложение» row says «Есть новая версия … — обновить».
Raise `version` in the root `package.json` and add an entry here with every update.

Times are UTC. A push to `master` goes to **staging**; production gets it only after
GitHub Actions → Deploy → Run workflow → production.

## 1.3.0 — 2026-12-16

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
