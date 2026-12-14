# DARKSSS — план (архитектура, боевые числа, этапы)

Статус: план составлен до реализации клиента и по ходу работы сверялся с кодом (столбец «Статус»).
Коротко: **логика боя, генерация, мета, бот и тесты** — `src/core/*_core.js` (без DOM, запускаются в node);
**визуал** — Canvas 2D + спрайты из Blender-атласа; **оболочка** — PWA (манифест, SW, safe-area, ландшафт).

## 1. Архитектура

```
index.html            разметка: canvas, HUD, тач-слой (стик + 4 гекс-кнопки), контейнер экранов, rotate-hint
styles.css            неоновая тёмная тема, safe-area, компактный ландшафт 844×390, hex-кнопки, карты, панели
manifest.webmanifest  PWA: fullscreen, landscape, иконки (192/512/maskable), start_url ./index.html
sw.js                 service worker: network-first + кэш (офлайн-фолбэк), precache списка ассетов
src/main.js           состояние приложения (menu/game/card/pause/meta/runEnd/victory), rAF-цикл, события ядра → fx/audio/ui,
                      сохранения (снапшот забега, мета), роутинг кнопок, QA-хук window.__darksss
src/sprites.js        загрузка atlas.json/atlas.png, выбор кадра по fps/loop/progress, отрисовка с якорем и флипом
src/render.js         фон (процедурный, по биому, 2 слоя параллакса + туман), земля/платформы, ворота, костёр, алтарь,
                      сундук, слизь душ, ловушки (шипы/пилы/прессы), телеграфы, враги/босс/игрок (Blender-спрайты), снаряды, передний план
src/fx.js             хитстоп, тряска (trauma), вспышки, искры, дуги удара, цифры урона, кольца, дым, угли
src/audio.js          синтезатор WebAudio (без файлов): SFX-таблица + музыкальные режимы (menu/explore/boss/biome)
src/input.js          плавающий стик (левая зона), 4 кнопки (pointer events), клавиатура; edge-флаги живут до endFrame()
src/ui.js             HUD (HP/стамина/босс-бар/души/угли/фляги), экраны: меню, мета, карты, пауза, финал, загрузка, ошибка
src/core/rng_core.js  hashSeed + mulberry32 Rng (next/range/int/pick/chance/fork)
src/core/data_core.js числа: PLAYER, WEAPONS, ENEMIES (husk/sentinel/spitter/hound/warden/boss), CARDS, BIOMES, UPGRADES
src/core/gen_core.js  генерация биомов/арен по сиду + validateArena
src/core/combat_core.js  прямоугольники, bodyBox/meleeBox, mitigate
src/core/player_core.js  FSM игрока: стамина, committed-атаки (3 шага комбо), тяжёлая с зарядкой, рывок с i-frames, эстус, карты
src/core/enemy_core.js   FSM врагов 4 типов, минибосс warden, босс с 2 фазами и телеграфами
src/core/run_core.js     Run: арены (explore→combat→cleared/card), костры, слизь душ, алтарь, сундук, угли, биомы, награда, снапшоты
src/core/meta_core.js    пепел, постоянные улучшения, открытие/выбор оружия, статистика, санитайз меты
src/core/save_core.js    сериализация/валидация снапшотов и меты, адаптер storage
src/core/bot_core.js     детерминированный бот (приоритет карт, уклонения от ловушек, резерв стамины)
tools/blender/*.py       Blender-пайплайн спрайтов (characters.py, render_sprites.py, pack_atlas.py)
tools/test_*.js          node-тесты ядра (74 теста)
tools/bot_run.js         headless-симуляция баланса (метрики, урон по источникам)
tools/web_check.mjs      Playwright: реальная сессия тачами (меню → мета → забег → бой → пауза → чекпоинт → continue)
tools/shoot_docs.mjs     Playwright: скриншоты для доков (бот играет забег в браузере через QA-хук)
tools/make_icons.py      иконки PWA (PIL)
```

Поток данных: `input.get()` → `run.step(dt, input)` → массив событий → `fx.handle`, `audio.sfx`, `main.handleEvents`
(тосты, карты, сохранение, финал). Рендер читает только состояние `run` и `fx` (никакой логики).

## 2. Боевые числа (из `src/core/data_core.js`)

- Игрок: HP 100, стамина 100 (реген 42/с, вне боя 78/с, задержка 0.55 с), скорость 165 px/с, тело 30×66,
  фляги 2 (лечение 48, замах 0.45 с, восстановление 0.35 с), угли 2 (возрождения), i-frames после удара 0.35 с.
- Рывок: стоимость 20, длительность 0.36 с, i-frames 0.03–0.23 с, дистанция 132 px, восстановление 0.08 с.
- Лёгкие атаки (`ember_blade`): 3 шага, урон 12, стамина 12, выпад 16 px, poise 10, отбрасывание 70, окно комбо 0.42 с.
- Тяжёлая: заряд до 0.9 с (мин. 0.08), урон растёт с зарядом (`chargeBonus`), ломает стойку (guard) и poise.
- Враги: husk 46 HP (12 урона, замах 0.42), sentinel 78 HP (16, guard, замах 0.58), spitter 34 HP (снаряд 11, дистанция 240–330),
  hound 30 HP (150 px/с, рывок 420 px/с), warden 240 HP (удар 18 / таран 22, dash 520), босс 300/380/460 HP по биомам
  (sweep 24, slam 30 + shockwave 20, sweep2 22 в фазе 2, rain 20 × 3 колонны), фаза 2 на 50% HP: тайминги ×0.82, скорость ×1.25.
- Все атаки врагов: windup ≥ 0.35 с (тест), урон только в active-фазе; урон игрока — только в active (тест).
- Карты (14): +HP, +стамина, +фляга, +урон лёгких/тяжёлых, i-frames рывка, лечение за убийство, реген стамины, шипы,
  добивание (<30% HP), броня, +души, инерция после рывка, реген вне боя. Берётся 1 из 3 после зачистки ячейки с сундуком.
- Мета: пепел = 0.35 × собранные души + 50 × пройденные биомы + 150 за победу; улучшения (5): плоть/дыхание/фляга/уголь/кромка;
  оружие: Могильный тесак (150 пепла), Пепельный репитер (180).

## 3. Этапы

| # | Этап | Результат / доказательство | Статус |
|---|---|---|---|
| 0 | Исследование, концепт | docs/research.md, docs/PROMPT.md, docs/rubric.md, docs/TOOLS.md | готово (до плана) |
| 1 | План и решения | docs/PLAN.md, docs/DECISIONS.md | готово |
| 2 | Ядро: RNG, данные, генерация | rng_core, data_core, gen_core + test_rng/test_gen (13 тестов) | готово, 8e0f156 |
| 3 | Игрок и бой | combat_core, player_core + test_player (13 тестов) | готово |
| 4 | Враги, минибосс, босс | enemy_core + test_enemy (~13 тестов) | готово |
| 5 | Забег, оружие, мета, сохранения | run_core, meta_core, save_core + test_run/test_weapons/test_meta (30 тестов) | готово, 2d81340 |
| 6 | Бот баланса | bot_core, tools/bot_run.js, test_bot (5 тестов); подстройка HP боссов | готово, f3e20a7, 979ecd4 |
| 7 | Blender-пайплайн и спрайты | characters.py, render_sprites.py, pack_atlas.py; 146 кадров → atlas.png (4088×1248) + atlas.json + contact-sheet | готово |
| 8 | Рендерер, UI, HUD, тач, звук | sprites/render/fx/audio/input/ui/main + index.html + styles.css | готово |
| 9 | PWA | manifest.webmanifest, sw.js, иконки (192/512/maskable/180), safe-area, ландшафт, rotate-hint | готово |
| 10 | Проверка в браузере | tools/web_check.mjs: сквозная сессия тачами, 0 ошибок консоли; tools/shoot_docs.mjs: скриншоты | готово |
| 11 | Отчёт и README | docs/REPORT.md, README.md, docs/screens/*.png | готово |

## 4. Риски и как закрывались

- **Читаемость силуэтов на 844×390**: сначала спрайты были мелкие (72 px герой) и тонули в фоне —
  увеличены (`drawH`: герой 92, враги 74–84, warden 134, босс 226), добавлены ореолы свечения и затемнение сцены под действие.
- **Обрезка кадров**: якорь и границы кадра считаются из `ortho_scale/cam_z`; проверка `clipcheck` по альфа-границам всех 146 кадров.
- **Хитстоп/края ввода**: edge-флаги ввода не сбрасываются во время хитстопа (сбрасываются после шага ядра).
- **Карты на тач: клик мог не срабатывать при скролле панели** — мета-панель ужата под 390 px высоты, футер sticky.
- **Сохранение**: снапшот пишется в ключ `darksss-run-v1` на чекпоинтах; `continue` восстановлен и проверен после reload.
- **Service worker и устаревшие файлы**: стратегия network-first с фолбэком в кэш — обновления подхватываются, офлайн работает.
