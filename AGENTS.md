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
