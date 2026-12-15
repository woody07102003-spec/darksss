# darksss — инструкции для агента

Этот файл читается автоматически, когда сессия Hermes запущена внутри этой папки.
Держи его коротким и актуальным: сюда пишем то, что нельзя забывать.

## Контекст

- Назначение: мобильная (iPhone, PWA) side-scrolling action roguelike — Dark Souls III × Undestroyed
- Задание целиком: `docs/PROMPT.md` (читать первым, следовать ему)
- Итерация 2 (визуал + экипировка): `docs/REWORK.md`, референс — `docs/reference/shadow-hunter-premium.jpg`
- Исследование: `docs/research.md` · инструменты/скиллы: `docs/TOOLS.md` · оценка: `docs/rubric.md`
- Стек: Canvas 2D + ES-модули, без фреймворков; `*_core.js` без DOM, node-тесты
- Спрайты персонажей/врагов/босса — только Blender → атлас (`tools/blender/*.py`), не рисовать кодом
- Команда запуска: `python3 -m http.server 8000 --bind 127.0.0.1`
- Команда тестов: `node --test` / `node tools/test_*.js`, бот: `node tools/bot_run.js`

## Правила

- Не коммитить секреты (`.env`, ключи, токены) — они в `.gitignore`.
- Не переписывать чужие файлы без необходимости; правки — минимальные и по делу.
- Перед крупной переделкой — сначала прочитать код, потом менять.
- Коммиты: `type(scope): короткое описание` (feat/fix/docs/chore/refactor/test/art).
- Только касания, ландшафт, PWA для iPhone Safari; localStorage-ключи с префиксом `darksss-`.
- Логика в `*_core.js` (без DOM) — чтобы держать node-тесты и бота для баланса.
- Скиллы: superpowers — обязательный набор (начинать с `using-superpowers`); gamedev/blender/playwright —
  по `docs/PROMPT.md` и `docs/TOOLS.md`. В отчёте указывать, какие скиллы и где применялись.

## Журнал решений

- 2026-12-14 — проект создан из шаблона.
- 2026-12-14 — концепт выбран: side-view action roguelike в духе DS3 × Undestroyed.
- 2026-12-14 — в `docs/` собраны research, PROMPT, TOOLS, rubric, скриншоты-референс.
- 2026-12-14 — реализована игра целиком: ядро (`src/core/*_core.js`, 74 теста), бот баланса (`tools/bot_run.js`),
  Blender-пайплайн спрайтов (`tools/blender/*.py` → `assets/sprites/atlas.png` + `atlas.json`, 146 кадров),
  Canvas-клиент + UI/HUD/тач/звук, PWA (манифест, `sw.js`, иконки, офлайн). Проверка: `tools/web_check.mjs` (0 ошибок консоли),
  `tools/shoot_docs.mjs` (бот прошёл забег в браузере, 925.4 с, победа), скриншоты в `docs/screens/`, отчёт `docs/REPORT.md`.
- 2026-12-14 — решения и допущения — в `docs/DECISIONS.md`; план — `docs/PLAN.md`.
- 2026-12-15 — итерация 2 (REWORK.md): визуал переведён на тёмный серо-бирюзовый графит без неона
  (палитра BIOMES/VFX/CSS, letterbox 2.2:1 в safe-area, камера ближе, герой 112 px, компактный HUD/гекс-кнопки/джойстик,
  мелкие красные HP-бары врагов, готико-индустриальный процедурный фон); Blender-спрайты переделаны детальнее
  (броня/плащ/оружие/суставы, без неона), кадры 288–512 px, 146 кадров → атлас 4084×1636 (4.3 МБ), contact-sheet
  обновлён; добавлена экипировка: 3 слота × 3 предмета, уровни 3–5, «Кузница» из мета-экрана, `buildMods` учитывает
  надетое, `META_VERSION=2` + миграция v1→v2, тесты `test_equipment.js` (9) + `test_bot` (84 теста всего);
  бот-метрики и скриншоты в `docs/REPORT.md` §«Итерация 2». Скиллы: superpowers (using-superpowers, writing-plans,
  verification-before-completion, TDD/red-green), blender (core/render pipeline, dark-gritty-mood, genre-soulslike),
  gamedev (game-ui-ux, game-feel, save-systems, camera-systems), playwright (web_check/shoot_docs).
- 2026-12-15 — итерации 2.1–2.2 (по отзывам после игры): починен «дрожащий» бег (множитель ×2.4 в
  `playerAnim`, run 12 кадров @18 fps, idle 6 @5 fps), добавлен прыжок-хоп через шипы/пилы (5-я гекс-кнопка,
  W/↑, анимация jump 7 кадров, 88 тестов), модели героя/врагов переделаны в Blender в читаемые архетипы
  (толстые конечности, убраны мелкие гаджеты; атлас 3952×1816, 161 кадр).
- 2026-12-15 — итерация 2.3 (iOS): найден и починен краш фона при `resize` (`buildBackground` получал строковый
  ключ биома вместо `def` → TypeError → чёрный мир на iPhone); регрессия в `tools/web_check.mjs` (искусственный
  resize после старта забега), `sw.js` → `darksss-v5`. Подробности и доказательства — `docs/REPORT.md`.
