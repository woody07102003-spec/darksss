# DARKSSS — отчёт о выполнении

Дата: 2026-12-14. Задание: `docs/PROMPT.md`. Всё ниже — из реальных прогонов команд; сырые числа получены на этой машине
(Node v22.23.1, Blender 5.3.1, Chrome 143 headless через Playwright).

## 1. Что сделано

**Игра целиком**: меню → мета-прогресс → новый забег/продолжение → 3 биома по 6–8 ячеек (бой, ловушки, сундук с картой,
костёр-чекпоинт, алтарь, мини-босс, босс) → победа/смерть → начисление пепла → мета-прогресс. Забег 10–15 минут
(победный забег бота — 15:25).

| Слой | Файлы | Коммит |
|---|---|---|
| Ядро RNG + генерация | `src/core/rng_core.js`, `data_core.js`, `gen_core.js`, `tools/test_rng.js`, `test_gen.js` | `8e0f156` |
| Игрок | `src/core/combat_core.js`, `player_core.js`, `tools/test_player.js` | `47886c7` |
| Враги, мини-босс, 2-фазный босс | `src/core/enemy_core.js`, `tools/test_enemy.js` | `25dcf6f` |
| Забег, оружие, мета, сохранения | `src/core/run_core.js`, `meta_core.js`, `save_core.js`, `tools/test_run.js`, `test_weapons.js`, `test_meta.js` | `2d81340` |
| Бот баланса | `src/core/bot_core.js`, `tools/bot_run.js`, `tools/test_bot.js` | `f3e20a7`, `979ecd4` |
| Спрайты (Blender) | `tools/blender/characters.py`, `render_sprites.py`, `pack_atlas.py`, `assets/sprites/*` (146 кадров, `atlas.png` + `atlas.json` + `atlas.png` 4088×1248) | `e30eac9`, уточнение масштаба в `7bd99f3` |
| Клиент, UI, PWA | `index.html`, `styles.css`, `src/{main,render,sprites,fx,audio,input,ui,storage}.js`, `manifest.webmanifest`, `sw.js`, `assets/icons/*`, `tools/{make_icons.py,web_check.mjs,shoot_docs.mjs,resize_shots.py}` | `7bd99f3` |
| Документация | `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/REPORT.md`, `README.md`, `assets/sprites/README.md`, `docs/screens/*.png` | этот коммит |

## 2. Как проверить

```bash
cd "~/Рабочий стол/Projects/darksss"
node --test tools/test_*.js                                   # 74 теста
node tools/bot_run.js --runs 12 --seed 1001                   # баланс
node tools/bot_run.js --runs 1 --seed 2111                    # полный победный забег
node tools/bot_run.js --campaign --runs 16 --seed 3001        # кампания с мета-прогрессом
blender -b -P tools/blender/render_sprites.py && python3 tools/blender/pack_atlas.py   # ~94 с, 146 кадров
python3 -m http.server 8000 --bind 127.0.0.1                  # затем http://127.0.0.1:8000/index.html
node tools/web_check.mjs                                      # Playwright: сквозная сессия тачами
node tools/shoot_docs.mjs                                     # Playwright: бот играет забег в браузере, скриншоты
```

## 3. Доказательства

### 3.1 Тесты

```
$ node --test tools/test_*.js
# tests 74
# suites 0
# pass 74
# fail 0
# duration_ms 1434.977892
```

Раскладка: `test_rng` + `test_gen` — 13, `test_player` — 13, `test_enemy` — 12, `test_run` + `test_weapons` + `test_meta` — 30,
`test_bot` — 5. Тесты проверяют поведение и числа, а не «assert true»: committed-атаки (нельзя отменить), урон только в active-фазе,
windup ≥ 0.35 с у всех врагов (в т.ч. в фазе 2 босса), парирование лёгких в лоб стражником и слом стойки тяжёлым,
i-frames рывка (урон 0), масштабирование тяжёлой от зарядки, детерминизм «один сид + одни входы → идентичные забеги»,
валидация арен, потеря/возврат душ на месте гибели, угли/возрождение, запрет снапшота мёртвого игрока, версии снапшота,
польза мета-улучшений, воспроизводимость метрик бота.

### 3.2 Бот: баланс

```
$ node tools/bot_run.js --runs 12 --seed 1001
Summary:
  win rate:          1/12 (8%)
  time avg/median:   392s / 250s
  damage dealt/taken: 1988 / 789 per run
  kills / deaths:    21.6 / 1.92 per run
  arenas cleared:    6.8 per run
  souls / ashes:     549 / 238 per run
  biome reached [0,1,2]: 7, 3, 2
  boss phase-2 seen: 10
  card picks:        {"sharp":19,"vigor":12,"flask":8,"iron_skin":7,"heavy_hand":7,"adrenaline":4,"blood_rite":3,"quick_roll":3,"executioner":1}
  damage taken by source: hazard:spikes=166(21%) melee:sentinel=164(21%) melee:boss=123(16%) melee:husk=114(14%) hazard:saw=108(14%) projectile:bolt=41(5%) hazard:press=26(3%) melee:warden=25(3%) projectile:shockwave=17(2%) melee:hound=6(1%)
```

Победный забег (`--runs 1 --seed 2111`): `win rate 1/1`, `time 925s`, `kills/deaths 79/1`, `arenas cleared 23`,
`souls/ashes 2038/1013`, `boss phase-2 seen 3`, `damage dealt/taken 7448/2000`.
Кампания с мета-прогрессом (`--campaign --runs 16 --seed 3001`): `wins 2/16`, `meta after campaign: ashes=95,
upgrades={"hp":5,"stamina":5,"flask":2,"ember":1,"edge":1}, weapons=ember_blade,ash_repeater` — пепел тратится и улучшения
реально работают (в 12-прогонном режиме без кампании 1 победа из 12; в кампании — 2 из 16, но с 2 «STUCK»-забегами бота).
Урон по источникам показывает, что убивают разные вещи (ловушки ~38%, ближний бой ~50%, снаряды ~7%), а не один «HP-мешок».

### 3.3 Забег, сыгранный ботом **в браузере** (тот же сид 2111, `tools/shoot_docs.mjs`)

```
[shot] 01-menu … 04-combat, 05-cards, 07-warden, 08-boss-phase1, 09-boss-phase2, 06-foundry, 10-core-biome, 12-victory
[final] {"s":{"state":"victory","biome":2,"arena":7,"phase":"victory","hp":107,"time":925.4,"souls":2038,
 "cards":["sharp","vigor",…],"boss":{"hp":0,"max":460,"phase":2,"state":"dead","isBoss":true}},
 "meta":1013,"stats":{"runs":1,"wins":1,"bestBiome":2,"kills":79,"deaths":1,"totalSouls":2038,"totalAshes":1013,"bestTime":925}}
=== errors (0) ===
```

Числа совпали с headless-прогоном (`925s, 79/1, 2038 душ, 1013 пепла`): клиент и ядро детерминированы и идентичны.
Заодно это доказывает прохождение всего цикла в реальном браузере: 3 биома, 23 ячейки, 3 боя с боссами, 17 карт, экран победы.

### 3.4 Браузерная проверка тач-управлением (`tools/web_check.mjs`, сид 424242)

```
[state] menu   {"screen":"screen-menu", … "hudHidden":true}
[state] run start {"screen":"","area":"1-1 · ХОЛОДНЫЙ ЦЕХ · ЯЧЕЙКА","hp":"100 / 100","embers":"2","flask":"2","hudHidden":false}
[state] after walking {"hp":"86 / 100"}                     ← шипы нанесли урон, HUD обновился
[state] after fight   {"hp":"100 / 100","embers":"1"}        ← смерть, возрождение у костра, уголь списан
[state] pause  {"screen":"screen-pause"}
[state] menu after abandon {"screen":"screen-menu","hudHidden":true}
[check] continue button present after abandon: true
[check] continue after reload: true                          ← снапшот в localStorage пережил reload
[state] continued run {"hp":"100 / 100","embers":"1","flask":"2","hudHidden":false}
=== console errors (0) ===
```

### 3.5 PWA и офлайн (Chromium, `tmp/offline_check.mjs`)

```
[sw] {"active":true,"scope":"http://127.0.0.1:8000/"}
[cache] {"keys":["darksss-v1"],"count":27,"sample":["/","/index.html","/styles.css","/manifest.webmanifest"]}
[manifest] {"status":200,"name":"DARKSSS — Пепел и угли","display":"fullscreen","orientation":"landscape","icons":3,"start":"./index.html"}
[offline reload] {"online":false,"menu":true,"atlas":true,"canvasW":1688}
[offline run] {"state":"game","biome":0,"arena":0,"phase":"explore","hp":100,"enemies":0}
=== errors (0) ===
```

Офлайн: после первого визита SW кэширует 27 файлов; при отключённой сети страница перезагружается, меню и атлас на месте,
новый забег стартует без ошибок.

### 3.6 Спрайты (Blender)

```
$ blender -b -P tools/blender/render_sprites.py
[render] hero: 44 frames in 8.2s (192 px, 12 spp)
[render] husk: 14 frames in 3.0s (256 px, 12 spp)
[render] sentinel: 14 frames in 4.2s (256 px, 12 spp)
[render] spitter: 14 frames in 3.5s (256 px, 12 spp)
[render] hound: 14 frames in 4.6s (256 px, 12 spp)
[render] warden: 20 frames in 15.8s (448 px, 12 spp)
[render] boss: 26 frames in 53.8s (640 px, 12 spp)
[render] done: hero,husk,sentinel,spitter,hound,warden,boss in 93.9s
$ python3 tools/blender/pack_atlas.py
atlas: 4088x1248px, 146 frames, 3015 KB
  boss      frame 640px  scale 0.8523  drawH 226  anchor [0.5, 0.9571]  anims 6  frames 26
  hero      frame 192px  scale 0.8997  drawH 92   anchor [0.5, 0.9565]  anims 10  frames 44
  hound     frame 256px  scale 0.61    drawH 58   anchor [0.5, 0.9371]  anims 4  frames 14
  husk      frame 256px  scale 0.9828  drawH 74   anchor [0.5, 0.9632]  anims 4  frames 14
  sentinel  frame 256px  scale 0.6691  drawH 84   anchor [0.5, 0.9519]  anims 4  frames 14
  spitter   frame 256px  scale 0.8526  drawH 76   anchor [0.5, 0.9554]  anims 4  frames 14
  warden    frame 448px  scale 0.6686  drawH 134  anchor [0.5, 0.9671]  anims 5  frames 20
contact sheet: 798x4004px
```

Анимации: герой — idle 4, run 6, attack1 4, attack2 4, attack3 5, heavy 5, roll 5, hurt 2, death 5, heal 4;
враги — move 4, attack 4, hurt 2, death 4; warden — +attack1 5, attack2 4; босс — move 4, attack1 5, attack2 5, phase2 4, hurt 2, death 6.
Повторный рендер: позы/seed/сэмплы фиксированы, 1 поток; побайтового совпадения PNG нет — замер на 44 кадрах героя: 8 пикселей
из 1.62 млн отличаются на ≤2/255 (стохастика сэмплера Cycles), визуально кадры идентичны. Кадры проверены на обрезку по альфа-границам:
касаются низа только кадры смерти/рывка (тело на линии пола, якорь = ступни).

### 3.7 Скриншоты (`docs/screens/`, 1266×585, сняты в Chrome 844×390 DPR 3 из реальной игры)

`01-menu`, `02-meta`, `03-run-start`, `04-combat`, `05-cards`, `06-foundry`, `07-warden`, `08-boss-phase1`,
`09-boss-phase2`, `10-core-biome`, `11-pause`, `12-victory`. Меню/мета/пауза — настоящими касаниями (`web_check`),
боевые — забег бота в браузере (`shoot_docs`), кадры босса — через штатный путь «Продолжить» из снапшота с чекпоинтом на арене босса.

## 4. Чек-лист приёмки (PROMPT, критерии 1–8)

| # | Критерий | Статус | Доказательство |
|---|---|---|---|
| 1 | Полный цикл без ошибок в консоли | ✅ | `web_check` и `shoot_docs`: `console errors (0)`; забег бота в браузере дошёл до победы; `offline_check`: 0 ошибок |
| 2 | Бой по ТЗ: стамина, committed-атаки, лёгкая/комбо и тяжёлая-заряжаемая, рывок с i-frames, фляги, хитстоп/вспышки, урон только в активной фазе | ✅ | `player_core.js`, `fx.js` (hitstop/trauma/flash), тесты: 13 в `test_player`, 12 в `test_enemy` |
| 3 | Генерация по сиду детерминирована, ловушки/арены разные | ✅ | `gen_core.js` + `validateArena`, тесты `test_gen`, `test_bot` («same seed twice identical») |
| 4 | Босс 2 фазы с телеграфами | ✅ | `enemy_core.js` (`Boss`, `phase2At: 0.5`, `rain`), `test_enemy` (телеграфы ≥0.35 с, фаза 2), скриншоты 08/09 |
| 5 | Спрайты из Blender (`tools/blender/*.py`, рендер-команда, `assets/sprites/` с атласом и `atlas.json`), в игре именно они | ✅ | §3.6, `assets/sprites/README.md`, `src/sprites.js` рисует только кадры атласа; персонажи кодом не рисуются |
| 6 | `node tools/bot_run.js` и `node --test` зелёные с метриками | ✅ | §3.1–3.2 |
| 7 | PWA (манифест, иконки, safe-area, ландшафт, тач, офлайн) | ✅ | §3.4–3.5, `manifest.webmanifest`, `sw.js`, `styles.css` (`env(safe-area-inset-*)`, `@media (orientation: portrait)` rotate-hint) |
| 8 | Всё в git, дерево чистое, README обновлён | ✅ | `git log` (10 коммитов по этапам), `git status` чист, `README.md` переписан |

## 5. Рубрика (кратко по 11 пунктам `docs/rubric.md`)

- **Бой**: фазовые атаки с честными окнами, стамина/рывок/эстус/стойка/poise; урон по источникам у бота — размазан (ловушки 38%, ближний бой 50%, снаряды 7%).
- **Blender-пайплайн**: полностью воспроизводим одной командой, параметрические модели и позы, детерминизм оговорён честно.
- **Визуал**: чёрные силуэты с неоновым rim, параллакс-фоны 3 биомов, костёр/ловушки/телеграфы, хитстоп, тряска, вспышки; босс 2.45× героя на весь экран.
- **Модульность/тесты**: ядро без DOM, 74 поведенческих теста, бот использует тот же `Run`.
- **Доказательства**: выводы команд, скриншоты из реального браузера, забег бота в браузере с числами, совпавшими с headless.
- **Мобайл/PWA**: 844×390, safe-area, ландшафт, тач-стик и гекс-кнопки, офлайн, установка на домашний экран.
- **Процесс**: `docs/PLAN.md`, `docs/DECISIONS.md`, этот отчёт, коммиты `type(scope): …`.
- **Superpowers (2)**: см. §6.
- **Честность**: известные ограничения перечислены в §7.

## 6. Какие скиллы применялись

- `using-superpowers` — методология: сначала план/решения, потом код; TDD; верификация до отчёта.
- `superpowers/test-driven-development` — тесты писались раньше/вместе с ядром (сначала RED на `ERR_MODULE_NOT_FOUND`/ассертах, затем GREEN), 74 теста.
- `superpowers/systematic-debugging` — отладка коллизии поля `type` в событиях врага (`enemyType`), осцилляций бота (`turnLock`, `tol`, клампы), таймингов (перезарядка фляги 0.9 с в скриптах), обрезка кадров (знак `cam_z = scale/2 − margin`), «плавающего» центра камеры.
- `superpowers/verification-before-completion` — каждый этап закрыт реальным выводом: `node --test`, `bot_run.js`, рендер Blender, `web_check`, `shoot_docs`, `offline_check`.
- `superpowers/writing-plans` / `executing-plans` — `docs/PLAN.md` с этапами и статусами, поэтапные коммиты.
- `blender-core`, `blender-rendering` — headless bpy (`blender -b -P`), bmesh-примитивы, иерархия пустышек, Cycles CPU, ортокамера, прозрачный фон, детерминизм.
- `blender/dark-gritty-mood`, `blender/genre-soulslike`, `blender/neon-retrofuturism` — тёмные силуэты + неоновый rim-свет по палитрам биомов, «машинные ячейки», свечение оружия/ядер.
- `gamedev/game-feel` — хитстоп, trauma-shake, вспышки, дуги удара, цифры урона, телеграфы, пульс кнопки при зарядке.
- `gamedev/input-systems` — плавающий стик, pointer events, edge-флаги с latch до `endFrame()`, клавиатура.
- `gamedev/game-ui-ux` — HUD (HP/стамина/босс-бар/ресурсы), гекс-кнопки, карты 3-в-ряд, компактная вёрстка под 390 px, safe-area.
- `gamedev/game-ai` — FSM врагов, guard/poise, паттерны босса, фаза 2, телеграфы ≥0.35 с.
- `gamedev/save-systems` — снапшоты забега с версией/валидацией, мета с санитайзом, memory-фолбэк storage.
- `gamedev/roguelike`, `gamedev/level-design`, `gamedev/procedural-gen` — сид-генерация арен/ловушек/спавнов, карты и билды, структура «ячейка → зачистка → награда».
- `gamedev/performance-optimization` — потолок DPR (≤2.6 Мп), кэш фоновых слоёв в offscreen-canvas, кап частиц (260), отсутствие аллокаций в горячем цикле рендера.
- `playwright` — `tools/web_check.mjs`, `tools/shoot_docs.mjs` (Chrome, touch-эмуляция 844×390, скриншоты, перехват консоли).
- `gamedev/game-docs` — README, PLAN, DECISIONS, REPORT, README пайплайна спрайтов.

## 7. Что не доделано и известные ограничения

- **Проверка на настоящем iPhone/Safari не проводилась** — только Chromium с эмуляцией тача и размера 844×390; safe-area/`100dvh`/rotate-hint прописаны, но на устройстве не проверены. Звук проверен только на отсутствие ошибок (headless без прослушивания).
- **Баланс**: винрейт бота 8% (12 забегов, сид 1001), в кампании 13%, и на 2 из 16 сидов бот «застревает» (STUCK, 1200 с) в первом биоме — это ограничение политики бота, а не игры, но честный человек-игрок тоже может застрять на связке шипы+стражник. Арена 1-1 иногда ставит шипы сразу за порогом боя (≥360 px) — проходимо рывком, но жёстко для первого знакомства.
- **Босс**: силуэт абстрактный (корона+ореол+посох+роба), на 226 px в кадре 390 читается как «огромный культовая фигура», но не как анатомический персонаж; телеграф «дождя» — колонны на земле, в одном из кадров перекрыт баннером фазы.
- **Спрайты**: нарисованы из примитивов (без скульптинга/скиннинга); 12 сэмплов Cycles дают лёгкий шум на градиентах; побайтовый детерминизм рендера не достигнут (≤2/255 на единичных пикселях).
- **Карты/билды**: 14 карт, эффекты суммируются, но нет редкости/синергий сверх весов; баланс карт подобран только по боту.
- **Локализация**: только русский язык; портретной раскладки нет — в портрете показывается rotate-hint.
- **Нет музыки как файлов** — только WebAudio-синтез; на некоторых iOS-версиях возможны отличия громкости.
- **Скриншоты в `docs/screens` весят ~5 МБ** (12 PNG 1266×585) — осознанный компромисс ради читаемости в отчёте.
