# Versions

The app shows its version at the bottom of «Ещё / More» — version · build date and time · commit.
If the server has a newer one, the «Обновить приложение» row says «Есть новая версия … — обновить».
Raise `version` in the root `package.json` and add an entry here with every update.

Times are UTC. A push to `master` goes to **staging**; production gets it only after
GitHub Actions → Deploy → Run workflow → production.

## 1.1.0 — 2026-12-16

- Version and build time at the bottom of «Ещё»; a notice when a newer version is out.
- Living picture: «Картинка: заполнить кадр / целиком» — a tall poster no longer loses its top and bottom words.
- Poster / animated poster picture layers: «🎞 Живые эффекты» — the 45 living-picture effects on a layer.

## 1.0.0 — 2026-12-16 12:46 (commit ffea493)

- Poster pictures that move on their own: candle flame, heartbeat, neon glow, glowing particles.
- Files saved to a computer arrive whole (fix for the 3 KB file / error 0xC00D36C4).
