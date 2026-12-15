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

---

# Итерация 2 — визуал Shadow Hunter, детализация спрайтов, экипировка

Дата: 2026-12-15. Задание: `docs/REWORK.md`, референс — `docs/reference/shadow-hunter-premium.jpg`.
Все числа ниже — из свежих прогонов на этой машине (Node v22.23.1, Blender 5.3.1, Chrome headless через Playwright).
Структура забега (биомы → ячейки → костры → мини-босс → босс → мета), сейвы забега и PWA не менялись.

## 1. Что сделано

- **Арт-дирекшн по референсу.** Палитра переведена в тёмный серо-бирюзовый графит (`#0f1518… #1e2c30`),
  розовый/фиолетовый/лайм убраны из фонов, VFX, карточек, CSS и Blender-материалов. На кадр — два световых акцента:
  холодная вспышка клинка/удара (`#bfe9f2`) и тёплые точечные лампы/костёр/фляга (`#ffb347`).
  Фон — процедурный готико-индустриальный (стрельчатые окна с бледным светом, колонны с капителями и арками,
  цепи, туман, 3 тёплых фонаря на слой; варианты для цеха/плавильни/храма), пол — каменные плиты с аркадным фризом,
  ворота — железные порткулисы. Неоновые полосы/сетка/ореолы удалены.
- **Камера и кадр.** Letterbox 2.2:1 внутри `env(safe-area-inset-*)` (чёрные полосы + тонкая рамка снаружи),
  герой `drawH = 112 px` (было 92), камера держит его на `0.46·W`, босс `288 px` (2.57× героя).
  Над живыми врагами — маленькие красные полоски HP (`30×3`, мини-босс `54×4`, без рамок и неона).
- **UI компактный.** HP 176×10 + стамина 156×3 в левом верхнем углу, подписи 9.5 px, счётчики 11.5 px, пауза 28 px;
  гекс-кнопки 44–58 px в блоке 144×106 (27% высоты 390 px, α 0.42 → 0.9), джойстик — тонкое кольцо 74 px (α 0.22–0.4);
  экраны — тёмный графит без глоу; в HUD добавлена строка надетой брони/реликвии.
- **Blender-спрайты.** Детализированные модели (только bpy, `tools/blender/characters.py`): герой — капюшон с пиком,
  маска, шарф, кираса, горжет, наплечники с ламелями, наручи, тассеты, поножи, наколенники с шипами, сапоги, пояс
  с подсумком и флягой, плащ из трёх полотнищ с рваным краем, клинок с обмоткой/навершием/перекрестьем/долом/насечками
  и холодной эмиссивной кромкой; husk — горб, ключица, рёбра, когти, лохмотья; sentinel — шлем с гребнем и визором,
  щит с рёбрами/боссом/вставкой, булава с фланцами; spitter — раздутое брюхо, горло, бак с обручем и шлангом,
  респиратор, пушка; hound — скелетные рёбра, шипы, череп с зубами и пастью, лапы с когтями; warden — рогатый шлем,
  шипастые наплечники, ламели, ядро в клетке, табард, молот; boss — многослойная роба с рваным подолом, кираса,
  мантия, корона-митра, ореол из бусин, посох с фонарём-ядром. Материалы: `mat_rim` (приглушённый дуотон),
  `mat_plate` (средний металл), `mat_cloth`, эмиссия 2.2–4.5. Кадры рендера 288–512 px (герой 320, враги 288,
  warden 384, boss 512), `cam_x` для широкого оружия, атлас пересобран (`4084×1636`, 146 кадров, 4.3 МБ).
- **Экипировка и Кузница.** 3 слота × 3 предмета (оружие/броня/реликвия), уровни 3–5, растущие цены в пепле,
  понятные бонусы через существующие модификаторы (`dmgMul`, `armor`, `rollCost`, `regen`, `soulMul`, `execute`).
  Экран «Кузница» из мета-экрана: карточки со слотами, уровнями, бонусами, ценами, кнопками КУПИТЬ/УЛУЧШИТЬ/НАДЕТЬ;
  надетое видно в HUD. `META_VERSION = 2`, миграция v1→v2 в `sanitizeMeta` (unlocked/selected weapon → предмет 1 ур.,
  стартовые предметы всегда доступны, неизвестное клампится/отбрасывается), ключ хранения сохранён (`darksss-meta-v1`).
  Боевое ядро не менялось — `buildMods` складывает улучшения и эффекты надетых предметов.
- **Бот и баланс.** `autoSpend` тратит пепел на улучшения, покупку/улучшение экипировки и надевает лучший предмет
  в слоте; стартовые предметы ослаблены после первого замера (винрейт 3/4 → 1/4). Детерминизм: стартовый cooldown
  врага зависит от `x`, а не от глобального счётчика id.

## 2. Доказательства

### 2.1 Тесты

```
$ node --test tools/test_*.js
# tests 84
# suites 0
# pass 84
# fail 0
# duration_ms 3603.62
```

Новое: `tools/test_equipment.js` — 9 тестов (каталог 3×3 слотов и уровней 3–5, формула цен и максимум,
покупка/улучшение с списанием пепла, правила надевания, формулы бонусов оружия/брони/реликвий, применение
в бою — урон, `mitigate`, стоимость рывка, множитель душ, миграция v1→v2 и санитайз, roundtrip сохранения,
legacy-хелперы `unlockWeapon/selectWeapon`). Обновлены `test_meta` (версия 2, форма меты) и `test_run`
(урон шипов с учётом брони стартового плаща), в `test_bot` добавлен тест покупки/надевания `iron_plate` в кампании.

### 2.2 Бот: баланс (4 забега + кампания)

```
$ node tools/bot_run.js --runs 4 --seed 1001
DARKSSS bot sim — runs=4 seedBase=1001
seed       time   res    biome arena kills deaths  dmgDealt dmgTaken souls  cards
1001       805.4s WIN   b2    a 7     73    0     6644     1399   1936  blood_rite,sharp,sharp,vigor,vigor,vigor,blood_rite,sharp,heavy_hand,adrenaline,sharp,flask,flask,blood_rite,iron_skin,adrenaline,heavy_hand
1102       502.5s DEAD  b1    a 2     24    2     2088      968    730  sharp,flask,vigor,iron_skin,vigor,flask
1203       91.5s DEAD  b0    a 2      5    2      393      348    164  flask,vigor
1304       193.4s DEAD  b0    a 2      7    2      537      463    100  vigor,iron_skin

Summary:
  win rate:          1/4 (25%)
  time avg/median:   398s / 503s
  damage dealt/taken: 2416 / 795 per run
  kills / deaths:    27.3 / 1.5 per run
  arenas cleared:    8.8 per run
  souls / ashes:     733 / 344 per run
  biome reached [0,1,2]: 2, 1, 1
  boss phase-2 seen: 4
  card picks:        {"vigor":7,"sharp":5,"flask":5,"blood_rite":3,"iron_skin":3,"heavy_hand":2,"adrenaline":2}
  damage taken by source: hazard:saw=176(22%) melee:sentinel=159(20%) melee:boss=146(18%) hazard:spikes=138(17%) melee:husk=67(8%) projectile:bolt=30(4%) hazard:press=29(4%) melee:warden=28(3%) projectile:shockwave=22(3%)

$ node tools/bot_run.js --campaign --runs 8 --seed 3001
  ...
  win rate: 1/8 ... (meta after campaign: ashes=25 upgrades={"hp":0,"stamina":0,"flask":2,"ember":1,"edge":0} weapons=ember_blade,ash_repeater wins=1 runs=8)
  equipment: {"weapon":"ember_blade","armor":"iron_plate","relic":"ember_charm"} levels={"ember_blade":3,"grave_cleaver":0,"ash_repeater":1,"ash_cloak":1,"iron_plate":3,"bulwark":0,"ember_charm":1,"soul_locket":0,"ashen_sigil":0}
```

Кампания подтверждает, что пепел тратится на кузницу: куплен и повышен `iron_plate` (3 ур.) и надет,
`ember_blade` — 3 ур., куплен `ash_repeater`. Стартовый набор (плащ armor 4 / rollCost −2, оберег regen 0.3/с)
даёт 1/4 побед — урон по источникам размазан (ловушки ~43%, ближний бой ~50%, снаряды ~7%),
а первый вариант стартовых бонусов (armor 6%, rollCost −4, regen 1/с) был отклонён по метрикам (3/4 побед).

### 2.3 Blender: рендер и атлас

```
$ blender -b -P tools/blender/render_sprites.py
[render] hero: 44 frames in 30.9s (320 px, 12 spp)
[render] husk: 14 frames in 6.8s (288 px, 12 spp)
[render] sentinel: 14 frames in 11.2s (288 px, 12 spp)
[render] spitter: 14 frames in 10.4s (288 px, 12 spp)
[render] hound: 14 frames in 8.8s (288 px, 12 spp)
[render] warden: 20 frames in 24.7s (384 px, 12 spp)
[render] boss: 26 frames in 55.9s (512 px, 12 spp)
[render] done: hero,husk,sentinel,spitter,hound,warden,boss in 149.9s -> assets/sprites/manifest.json

$ python3 tools/blender/pack_atlas.py
atlas: 4084x1636px, 146 frames, 4277 KB
  boss      frame 512px  scale 0.8594  drawH 288  anchor [0.4609, 0.9591]  anims 6  frames 26
  hero      frame 320px  scale 0.6857  drawH 112  anchor [0.5, 0.8854]  anims 10  frames 44
  hound     frame 288px  scale 0.6357  drawH 68   anchor [0.4429, 0.9]  anims 4  frames 14
  husk      frame 288px  scale 0.6569  drawH 86   anchor [0.4545, 0.8636]  anims 4  frames 14
  sentinel  frame 288px  scale 0.549   drawH 96   anchor [0.4643, 0.8571]  anims 4  frames 14
  spitter   frame 288px  scale 0.4786  drawH 84   anchor [0.4531, 0.8125]  anims 4  frames 14
  warden    frame 384px  scale 0.579   drawH 140  anchor [0.4352, 0.8704]  anims 5  frames 20
contact sheet: 872x4522px
```

Clipcheck по альфа-границам всех 146 кадров: 130 кадров имеют запас со всех сторон; 16 кадров смерти/рывка
касаются нижней грани (лежат на линии пола, якорь совпадает с землёй). Все анимации сохранены (44 кадра героя,
по 14 у врагов, 20 у warden, 26 у босса). Contact-sheet и кадры приложены в `assets/sprites/`.

### 2.4 Браузер: сквозная проверка и кузница (`tools/web_check.mjs`)

```
$ node tools/web_check.mjs
[shot] 02-meta
[check] meta migrated to v2: {"version":2,"ashes":400,"weapon":"ember_blade","armor":"ash_cloak","relic":"ember_charm","unlocked":["ember_blade","grave_cleaver"]}
[shot] 02b-forge
[check] forge buy+equip: {"before":{"ashes":400,"armorLvl":0},"after":{"ashes":310,"armorLvl":1,"armor":"iron_plate","saved":{"weapon":"ember_blade","armor":"iron_plate","relic":"ember_charm"}}}
[shot] 02c-forge-bought
[state] run start {"screen":"(empty)","area":"1-1 · ХОЛОДНЫЙ ЦЕХ · ЯЧЕЙКА","hp":"115 / 115","souls":"0","embers":"2","flask":"2",...}
[check] continue button present after abandon: true
[check] continue after reload: true
=== console errors (0) ===
```

Скрипт с сидированной v1-метой (`localStorage darksss-meta-v1`, 400 пепла, открыт `grave_cleaver`) доказывает:
миграция v1→v2 в браузере, экран кузницы, покупку `iron_plate` (400→310), надевание, запись в localStorage,
старт забега с мигрированной метой (hp 115 из-за купленного в v1 улучшения «плоть»), continue после reload.
Реальный тач-сценарий боя/паузы/снапшотов пройден без ошибок консоли.

### 2.5 PWA и офлайн (`tmp/offline_check.mjs`, Chromium)

```
$ node tmp/offline_check.mjs
[sw] {"active":true,"scope":"http://127.0.0.1:8000/"}
[cache] {"keys":["darksss-v2"],"count":27,"sample":["/","/index.html","/styles.css","/manifest.webmanifest"]}
[manifest] {"status":200,"name":"DARKSSS — Пепел и угли","display":"fullscreen","orientation":"landscape","icons":3,"start":"./index.html"}
[offline reload] {"online":false,"menu":true,"atlas":true,"canvasW":1688}
[offline run] {"state":"game","screen":null,"biome":0,"arena":0,"kind":"combat","count":4,"phase":"explore","hp":100,...,"enemies":0,...}
=== errors (0) ===
```

Кэш обновлён до `darksss-v2` (27 файлов, включая обновлённый атлас), офлайн-перезагрузка и старт забега работают.

### 2.6 Скриншоты (`docs/screens/`, Chrome 844×390 DPR 3 → 1266×585)

```
$ node tools/shoot_docs.mjs          # сид 1001, сидированная v1-мета (480 пепла)
[shot] 01-menu … 02-meta, 02-forge, 03-run-start, 04-combat, 05-cards, 07-warden, 08-boss-phase1, 09-boss-phase2, 06-foundry, 10-core-biome, 12-victory
[done] steps 48318 wall 79s shots 12
[final] {"s":{"state":"victory","screen":"victory","biome":2,"arena":7,"kind":"boss","count":6,"phase":"victory","hp":91,
 "time":805.4,"enemies":0,...,"souls":1936,"cards":["blood_rite","sharp","sharp","vigor","vigor","vigor","blood_rite","sharp",
 "heavy_hand","adrenaline","sharp","flask","flask","blood_rite","iron_skin","adrenaline","heavy_hand"],
 "boss":{"hp":0,"max":460,"phase":2,"state":"dead","isBoss":true,"awake":true}},
 "meta":1458,"stats":{"runs":1,"wins":1,"bestBiome":2,"kills":73,"deaths":0,"totalSouls":1936,"totalAshes":978,"bestTime":805}}
=== errors (0) ===
```

Числа браузерного забега совпали с headless (`node tools/bot_run.js --runs 4 --seed 1001`: сид 1001 — `805.4s WIN, 73 kills, 0 deaths, 1936 souls`, пепел за забег 978; `meta 1458 = 480 сид + 978`).
`tools/shoot_docs.mjs` ускорен: во время QA-быстрого прогона (`qaHold`) rAF-цикл не перерисовывает canvas каждый кадр
(`__darksss.renderNow()` рисует кадр по требованию перед скриншотом) — 79 с вместо 776 с в итерации 1; на симуляцию
это не влияет (числа совпадают с headless).

`01-menu`, `02-meta`, `02-forge` (новый), `03-run-start`, `04-combat`, `05-cards`, `06-foundry`, `07-warden`,
`08-boss-phase1`, `09-boss-phase2`, `10-core-biome`, `11-pause`, `12-victory`. Все сняты из реальной игры
(меню/мета/пауза — `web_check`, боевые — забег бота в браузере `shoot_docs` с сидом 1001; перед прогоном
в localStorage заложена v1-мета с 480 пепла для наглядной кузницы — улучшения 0, экипировка стартовая, на забег не влияет).

## 3. Чек-лист приёмки итерации 2 (REWORK §7)

| # | Критерий | Статус | Доказательство |
|---|---|---|---|
| 1 | Герой 110–120 px, фон серо-бирюзовый без неона, ≤2 световых акцента | ✅ | `drawH=112` (`atlas.json`/`FRAMING`), палитры `BIOMES`/`fx.js`/`styles.css`, скриншоты 01/03/04 |
| 2 | Letterbox 2.2:1; UI компактный в углах; бары врагов над головами | ✅ | `render.js` (`ASPECT=2.2`, `safeInsets()`), `styles.css` (гекс-кнопки 144×106, джойстик α≤0.4), `drawEnemy` HP-полоски, скриншоты 03/04 |
| 3 | Blender-спрайты детализированы, кадр ≥288, атлас пересобран, contact-sheet и скриншоты | ✅ | §2.3, `assets/sprites/*`, `tools/blender/*.py`; контакт-лист 872×4522; скриншоты 04–10 |
| 4 | Экипировка: 3 слота, уровни, кузница, сохранение и миграция, тесты, бот-метрики | ✅ | §2.1–2.2, §2.4, `src/core/data_core.js`/`meta_core.js`, `src/ui.js` (tplForge), `docs/screens/02-forge.png` |
| 5 | `web_check.mjs` — 0 ошибок; скриншоты обновлены; live-URL отдаёт новый бандл | ✅ | §2.4, §2.6, §2.7 |

### 2.7 Live-URL (GitHub Pages)

Коммит `553bc89` запушен в `origin main` (Pages: `build_type: legacy`, `source: main /`, `status: built`).
Проверка live-бандла (после сборки Pages, 4-й опрос):

```
$ curl -s https://woody07102003-spec.github.io/darksss/src/main.js | grep -c "showForge"          # → 2
$ curl -s https://woody07102003-spec.github.io/darksss/src/render.js | grep -c "safeInsets"       # → 2
$ curl -s https://woody07102003-spec.github.io/darksss/src/core/meta_core.js | grep -c "META_VERSION = 2"  # → 1
$ curl -s https://woody07102003-spec.github.io/darksss/sw.js | grep -c "darksss-v2"               # → 1
$ curl -s -o /dev/null -w "%{http_code}" https://woody07102003-spec.github.io/darksss/            # → 200
$ curl -sI .../assets/sprites/atlas.png | grep -i content-length                                  # → 4379901 (новый атлас 4084×1636)
```

Живая проверка в Chromium (`tmp/live_check.mjs`, `?nosw=1`):

```
[live] menu {"screen":"screen-menu","atlasW":4084,"version":2,"build":"function"}
[live] forge {"screen":"screen-forge","items":9,"buy":9,"title":"КУЗНИЦА"}
=== live errors (0) ===
```

То есть live-URL отдаёт новый бандл (кузница, safe-area letterbox, мета v2, атлас 4084 px), игра грузится без ошибок.

## 4. Скиллы, применённые в итерации 2

- `superpowers/using-superpowers` — порядок работы: сначала план/решения, потом код, TDD, верификация.
- `superpowers/writing-plans` / `executing-plans` — раздел итерации 2 в `docs/PLAN.md`, поэтапные коммиты.
- `superpowers/test-driven-development` — `test_equipment.js` написан до реализации (RED: `ERR_MODULE_NOT_FOUND`/
  отсутствующие экспорты → GREEN: 9/9), затем регрессии по всему набору (84).
- `superpowers/verification-before-completion` — каждый пункт отчёта закрыт свежим выводом команд.
- `blender-core`, `blender-rendering`, `blender-pipeline-automation` — headless `blender -b -P`, пакетный рендер
  146 кадров, воспроизводимый shelf-packing в атлас.
- `blender/dark-gritty-mood`, `blender/genre-soulslike` — мрачная графитовая палитра, монументальные нефы,
  читаемые силуэты, тёплый/холодный свет.
- `blender/blender-lighting-lookdev` — дуотон-rim, средние металлические пластины, холодный ключ + тёплый фил.
- `gamedev/game-ui-ux` — компактные HUD/панели в углах, safe-area, крупные тач-цели, вёрстка кузницы под 390 px.
- `gamedev/game-feel` — яркость только в активной фазе удара, приглушённые хитстоп/тряска/вспышки.
- `gamedev/save-systems` — версия схемы v2, миграция v1→v2, защитный санитайз, memory-fallback.
- `gamedev/camera-systems` — letterbox 2.2:1, камера ближе к герою, safe-area-инсет сцены.
- `playwright` — `tools/web_check.mjs`, `tools/shoot_docs.mjs` (Chromium, touch-эмуляция 844×390, перехват консоли).

## 5. Известные ограничения итерации 2

- **Weapon sprites per archetype:** все три архетипа имеют разные мувсеты и VFX (клинок/тесак/реплитер),
  но отдельные спрайты оружия героя не рендерились (иначе +88 кадров в атлас); выбранное оружие видно
  в HUD, влияет на урон/мувсет, но силуэт в руках — общий «тлеющий клинок».
- **WebKit/iPhone:** попытка запустить `pw.webkit.launch()` в этом контейнере падает из-за отсутствующих
  системных библиотек (`libavif16` и др. — нужен root/apt). Проверка выполнена в Chromium с touch-эмуляцией
  844×390; `env(safe-area-inset-*)` в сцене и UI реализованы через CSS-пробу, но на настоящем iPhone не проверялись.
  Оверлей фатальной ошибки (`#fatal`) сохранён для диагностики на устройстве.
- **Смерть/рывок** 16 кадров касаются нижней грани кадра рендера (лежат на уровне земли); в игре это скрыто полом.
- **Тени/шум Cycles:** 12 сэмплов без денойзера дают лёгкий шум на градиентах; побайтовый детерминизм рендера
  не гарантируется (как и в итерации 1).
- **Баланс:** стартовая экипировка даёт 1/4 побед бота на 4 сидах (25%); кампания с кузницей — 1/8 на 8 сидах,
  но с реально купленной/улучшенной бронёй. Тонкая настройка цен/бонусов возможна по метрикам `bot_run --campaign`.

# Итерация 2.1 — прыжок и починка анимации (по отзыву после игры)

Дата: 2026-12-15. Отзыв пользователя: «добавим прыжок; проблема не в скорости бега, а в кривой дрожащей анимации».

## 1. Что сделано

- **Причина «дрожащей» анимации найдена в коде:** `render.js::playerAnim` для `move` возвращал
  `{ name: 'run', t: time * 2.4 }`, а в `atlas.json` у `run` fps 14 → 14·2.4 = 33.6 кадров/с
  при 6 кадрах в цикле = **5.6 циклов в секунду** (ноги вибрировали). Плюс в `hero_pose('run')`
  колени имели излом `max(0, c)` (рывок фазы на кадре) и было только 3 уникальных позы на 6 кадров.
  `idle` (4 кадра @ 8 fps) тоже крутился 2 раза в секунду.
- **Анимация переделана:** `run` — 12 кадров @ 18 fps (0.67 с на пару шагов), плавные синусоидальные
  позы (без `max(0,c)`), фаза прохода/контакт читается; `idle` — 6 кадров @ 5 fps (1.2 с);
  в `playerAnim` множитель ×2.4 убран (1× wall time).
- **Прыжок (хоп через наземные ловушки).** `PLAYER.jump = { height: 78, dur: 0.62, airSpeedMul: 1.2 }`:
  - `player_core.js`: новое состояние `jump` (параболическая траектория `4H·u(1−u)`), воздушный контроль
    по `move`, facing по вводу, буфер нажатия (`buf.jump`, как у остальных действий), нельзя стартовать
    из атаки/рывка (буфер дожидается конца), нельзя двойной прыжок, стамину не тратит, `hurt()` сбрасывает `y=0`.
  - `run_core.js`: `HAZARD_CLEAR = { spikes: 26, sawRadiusMul: 1.5 }` — шипы и пила не бьют, пока `p.y`
    выше порога; пресс (падает сверху) по-прежнему бьёт. `enterArena` сбрасывает `p.y`.
  - `input.js` / `index.html` / `styles.css`: 5-я гекс-кнопка `btn-jump` (стрелка вверх, слева от тяжёлой,
    right:110px, α как у остальных), клавиши `W` / `↑`.
  - `render.js`: `drawPlayer` поднимает спрайт на `p.y`, тень остаётся на полу и сжимается с высотой;
    `playerAnim` получил `case 'jump'` (progress по `p.st / dur`).
  - `tools/blender/characters.py`: новая анимация `jump` (7 кадров: присед → взлёт → апекс → падение → посадка),
    `ANIMS.hero` обновлён, `pack_atlas.py` — порядок контакт-листа и `ATLAS_MAX_W = 4000` (чтобы не упираться в 4096).

## 2. Доказательства (свежие прогоны)

```
$ node --test tools/test_*.js
# tests 88   # pass 88   # fail 0        (было 84; +4 теста прыжка: хоп/приземление/без даблджампа,
                                         #   воздушный контроль, запрет из атаки + буфер, снятие урона шипов в полёте)

$ blender -b -P tools/blender/render_sprites.py -- --only hero
[render] hero: 59 frames in 44.1s (320 px, 12 spp)      (было 44 кадра: idle 4→6, run 6→12, jump +7)

$ python3 tools/blender/pack_atlas.py
atlas: 3956x1804px, 161 frames, 4563 KB                 (было 4084x1636, 146 кадров; ≤4096 по обеим осям)

$ node tools/web_check.mjs --out /tmp/dk-webcheck2
=== console errors (0) ===

$ node /tmp/jump_check.mjs   (Playwright, касание #btn-jump)
idle → jump y=57 (150 мс) → idle y=0 (850 мс); на ходу: x 224→348, в воздухе y=57; console errors: []

$ node tools/shoot_docs.mjs
[done] steps 48318 wall 84s shots 12    === errors (0) ===  (бот снова прошёл забег до победы, 805.4 с)
```

- Скриншоты `docs/screens/` пересняты в новом стиле (с кнопкой прыжка); добавлен `13-jump.png`
  (герой в прыжке над пилой; `jump_check.mjs`).
- `sw.js`: VERSION → `darksss-v3`.

## 3. Известные ограничения 2.1

- Прыжок не даёт уклонения от атак врагов: у врагов и игрока нет вертикального хитбокса (только x-боксы),
  поэтому в воздухе можно увернуться от ловушек, но не от удара «сверху». Это осознанный объём.
- Перепрыгнуть пресс нельзя (он бьёт сверху) — пресс по-прежнему проходится по таймингу/рывком.
- **Босс и враги не прыгают; баланс не менялся (метрики бота те же 1/4).**

# Итерация 2.2 — переделка моделей персонажей (читаемые архетипы)

Дата: 2026-12-15. Отзыв после игры: «модельки героя и врагов ни на что не похожи, как будто на скелет
наложили рандомные детали».

## 1. Причина и что сделано

- **Диагноз:** бипеды строились из тонких цилиндров (0.15–0.17 u) с шаровыми суставами и множеством мелких
  «гаджетов» (pouch, strap, rib_h0–2, spine, knee_spike, cheek_l/r, tank, hose, mask_ridge…). На 112 px кадре
  мелкие детали сливались в шум, а тонкие конечности с шарами читались как манекен/скелет.
- **Общие правки `build_biped`:** конечности толще (бедро 2→2.3 lr, голень 1.65→1.95, руки 2→2.2, плечо 3.3→3.6 ar),
  крупнее колени/ступни/кисти, убраны knee_spike; шаровые суставы остались скрыты объёмом.
- **Герой:** крупный остроконечный капюшон + поля, маска; выпуклая кираса-«грудь» + горжет; широкие наплечники
  (scale 1.3); туника-подол (конус от талии); длинный рваный плащ; клинок больше (blade_len 1.06, blade_h 0.072).
  Убраны pouch, strap, горжет-микро, flask_belt, scarf, mask_ridge, knee spikes.
- **Husk → горбатый гуль:** горб на спине + масса плеч, длинные руки с крупными когтями (0.48), раскрытая пасть
  (нижняя/верхняя челюсть + тлеющая «устье»), 3 широких лохмотья; убраны rib_h0–2, spine, spine2, clavicle, hood_shred.
- **Sentinel → стражник со щитом:** башенный щит крупнее (0.64×1.26) с рёбрами, боссом и светящейся прорезью,
  вёдро-шлем с гребнем и светящейся щелью визора, булава крупнее; убраны cheek_l/r (крошечные щёки).
- **Spitter → толстяк-пушкарь:** огромное брюхо (0.90×0.82×0.86), горб-плащ сзади, светящееся горло, пасть-шар,
  голова утоплена в плечи; убран бак с шлангом (tank, tank_band, tank_glow, hose, respirator).
- **Hound:** тело/грудь/рёбра толще (0.42/0.50/0.60), крупнее череп (0.42) и морда (0.46), ноги толще.
- **Warden/Boss:** пропорции массивнее (torso_w 0.50/0.54, руки 0.098/0.085, ноги 0.11/0.10), наплечники
  scale 1.25/1.3 — силуэты громилы и епископа читаются.
- **Позы/анимации не менялись** (имена суставов сохранены) — перерендерены все 161 кадр (178.7 с, 12 spp).
  Атлас: **3952×1816, 161 кадр, 4908 KB**.

## 2. Доказательства

```
$ blender -b -P tools/blender/render_sprites.py
[render] done: hero,husk,sentinel,spitter,hound,warden,boss in 178.7s
$ python3 tools/blender/pack_atlas.py
atlas: 3952x1816px, 161 frames, 4908 KB
$ node --test tools/test_*.js        → 88/88 pass
$ node tools/web_check.mjs            → === console errors (0) ===
$ node tools/shoot_docs.mjs           → victory, wall 84s, === errors (0) ===
```
- Clipcheck: 17 кадров смерти/рывка касаются нижней грани (как и раньше — лежат на полу, скрыто полом).
- Скриншоты `docs/screens/` пересняты; в бою (05-fight) герой-рыцарь, стражник со щитом и гуль читаются на 844×390.

## 3. Ограничения

- Это всё ещё процедурные примитивы (bpy), не скульпты: при сильном приближении видна «конструкторская» природа.
- Спрайт оружия один на все три архетипа (из итерации 2).


# Итерация 2.3 — починка чёрного мира на iPhone (найдено по скрину с устройства)

Дата: 2026-12-15. Скрин с iPhone 12 Pro Max (iOS 27.2.1): красная плашка
`TypeError: undefined is not an object (evaluating '[c0, c1, c2]')` в `render.js:100:11`,
стек `resize@render.js:67` ← обработчик `window.resize` (`main.js:551`).

## Причина

- `Renderer.getBg(def)` записывал в `this.lastBiome` **ключ** биома (строку, `def.key`).
- `Renderer.resize()` вызывал `this.buildBackground(this.lastBiome)` — то есть передавал
  строку туда, где ждут объект `def` → `const [c0, c1, c2] = def.bg` падал (`def.bg === undefined`).
- `resize()` уже успевал сделать `this.bg.clear()` и обнулить канвас, а `getBg()` проверял только
  `this.lastBiome !== def.key` (они равны) и не пересоздавал фон → `bg.get()` = `undefined` →
  `draw()` каждый кадр падал на `bg.far` → канвас навсегда чёрный, HUD оставался статичным.
- В Chromium (844×390, фиксированный вьюпорт) `resize` после первого кадра не приходит — поэтому
  все прежние проверки были зелёными. На iOS Safari/standalone `resize` приходит после старта
  (скрытие адресной строки, оурентация, safe-area) — отсюда «чёрный мир только на айфоне».

## Исправление

- `render.js::resize()`: `this.lastBiome = null` вместо вызова `buildBackground(...)`; фон
  пересобирается на следующем `draw()` через `getBg(def)` с настоящим `def`.
- `render.js::getBg()`: условие `this.lastBiome !== def.key || !this.bg.has(def.key)` —
  отсутствующий кэш теперь всегда пересоздаётся.
- `tools/web_check.mjs`: регрессия — после старта забега шлёт `window.dispatchEvent(new Event('resize'))`,
  проверяет `bg.size >= 1` и непустой пиксель канваса (`03b-after-resize.png`).
- `sw.js`: VERSION → `darksss-v5` (обновление PWA-кэша).

## Доказательства

```
# мини-репро (Chromium, resize после старта забега):
OLD: {"biome":"workshop","bgs":0} errors 39  → BROKEN
     pageerror: undefined is not iterable / Cannot read properties of undefined (reading 'far')
NEW: {"biome":"workshop","bgs":1} errors 0   → ok (world redrawn)
$ node --test tools/test_*.js        → 88/88 pass
$ node tools/web_check.mjs           → [check] resize after first draw: {"biome":"workshop","bgs":1,"maxSum":79}
                                       === console errors (0) ===
```
