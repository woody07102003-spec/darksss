# DARKSSS — Implementation Plan

**Goal:** играбельная PWA (iPhone, ландшафт, только касания): side-scrolling action roguelike с боевой
грамматикой Dark Souls III и «shadow»-визуалом Undestroyed; весь персонажный арт — из Blender-скриптов.

**Architecture:** чистая логика в `src/core/*_core.js` (ES-модули без DOM) → node-тесты и бот;
тонкий клиент `src/*.js` (Canvas 2D + DOM-оверлей HUD/меню) читает события ядра. Спрайты — атлас
`assets/sprites/atlas.png` + `atlas.json`, собранный из кадров Cycles-рендера (headless, CPU).

**Tech Stack:** статические файлы, ES-модули, Canvas 2D, WebAudio, Service Worker; Blender 5.3.1 (bpy,
Cycles CPU), Python 3 (PIL для упаковки атласа/иконок), Node 22 (`node --test`).

**Spec:** `docs/PROMPT.md` (не изменяется), исследование `docs/research.md`.

---

## Brainstorming (автономный режим: вопросы запрещены, допущения — в DECISIONS.md)

Рассмотренные варианты:

- **A. Один большой `game.js` + canvas.** Быстро стартовать, но логику не протестировать в node,
  бот невозможен, баланс не измерить. Отклонён (противоречит ТЗ: `*_core.js` без DOM, тесты, бот).
- **B. Ядро-симуляция (без DOM) + тонкий рендер/UI (выбран).** `Run` владеет состоянием арены, игрока,
  врагов, снарядов, ловушек, костра и выдаёт события (`hit`, `enemyKilled`, `cardOffer`, …). Рендер и
  звук только слушают события. Одинаковый `Run` крутят и браузер, и бот. Тестируется всё, включая
  тайминги i-frames и телеграфы.
- **C. DOM-игра (кнопки/дивы вместо canvas).** Отклонён: 60 fps на iPhone, параллакс/частицы/свет —
  только canvas.

Модель смерти (гибрид DS3 × рогалик, см. DECISIONS.md): смерть роняет души на месте гибели и тратит
«уголь» (возрождение у последнего костра — можно вернуться и подобрать души один раз); когда угли
кончились — забег окончен, начисляется мета-прогресс. Так работают и «души на месте гибели», и
«забег закончен → мета-прогресс», и костры-чекпоинты (отдых = фляги полны, враги заново).

## Global Constraints (из PROMPT.md)

- Статика без фреймворков/сборки; запуск `python3 -m http.server 8000`.
- Только касания; ландшафт; PWA: manifest, иконки, safe-area, `100dvh`, офлайн (SW), запрет зума.
- Спрайты героя/врагов/босса/оружия — только `tools/blender/*.py` → PNG-кадры/атлас + `atlas.json`.
- localStorage-ключи `darksss-`; логика в `*_core.js`; тесты `tools/test_*.js`; бот `tools/bot_run.js`.
- Забег 10–15 минут; 3 биома (4–6 арен в каждом) + босс биома с 2 фазами.
- Не менять `docs/PROMPT.md`, не трогать другие проекты, не коммитить секреты.

## Review Focus (что проверить тестами в первую очередь)

1. Атака **не отменяется** вводом (рывок/лечение/атака во время замаха и recovery) — только hurt/death.
2. Урон игроку в **i-frames** не проходит, а после окна — проходит (граница окна).
3. Урон врагу идёт **только в активной фазе** удара (не в замахе и не в recovery).
4. Стамина реально блокирует действие (0 стамины → ни атаки, ни рывка), реген с задержкой.
5. Телеграф каждой атаки врага/босса ≥ 0.35 с до активной фазы; фаза 2 босса включается на 50% HP.
6. Генерация детерминирована (один seed → одинаковый JSON), ловушки в границах арены, 300 сидов — 0 отказов.
7. Смерть: слэш душ на месте гибели, подбор ровно один раз, вторая смерть перезаписывает слэш; забег
   заканчивается при 0 углей и начисляет пепел; сохранение забега не воскрешает удалённый забег.
8. Битый/чужой save не роняет игру (валидация + fallback на дефолт).
9. Ranged-оружие: снаряд летит, попадает, исчезает; guard-враг блокирует лобовой лёгкий удар, тяжёлый ломает guard.
10. Босс: переход в фазу 2 ровно один раз, паттерны фазы 2 отличаются, смерть босса → следующий биом/победа.

---

## Файлы

```
index.html, styles.css, manifest.webmanifest, sw.js, package.json
src/main.js            bootstrap, RAF-цикл, hitstop, экраны, связь Run ↔ UI/рендер/звук
src/render.js          canvas: параллакс-фон по биомам, земля/платформы, спрайты, ловушки, снаряды, костёр, свет
src/sprites.js         загрузка atlas.png/atlas.json, выбор кадра анимации по состоянию
src/fx.js              частицы, вспышки, damage numbers, тряска (trauma), slash-арки
src/ui.js              DOM: HUD, тач-стик/кнопки, меню, карты, смерть/победа, мета-прогресс, пауза
src/input.js           touch (стик + кнопки) + клавиатура; отдаёт input-снапшот
src/audio.js           WebAudio: SFX и эмбиент, громкости из настроек
src/storage.js         localStorage-обёртка (префикс darksss-), безопасная
src/core/rng_core.js   Rng (mulberry32 + fork), hashSeed
src/core/data_core.js  WEAPONS, CARDS, ENEMIES, BOSS, BIOMES, UPGRADES, константы боя
src/core/combat_core.js хитбоксы, overlap, resolveHit (i-frames/guard/poise)
src/core/player_core.js Player: состояния, стамина, комбо, тяжёлая зарядка, рывок, фляга
src/core/enemy_core.js Enemy FSM (4 типа), Warden (мини-босс), Boss (2 фазы)
src/core/gen_core.js   generateBiome(seed, biomeIndex), hazards/spawns/platforms
src/core/run_core.js   Run: арена, волны, костёр, врата, карты, алтарь, души/слэш, биомы
src/core/meta_core.js  мета-прогресс: пепел, апгрейды, оружие, схема сохранения
src/core/save_core.js  сериализация run/meta, версии, валидация
src/core/bot_core.js   политика бота (использует Run + input)
tools/test_*.js        node --test
tools/bot_run.js       CLI бот-симуляции
tools/blender/png_tool.py      PNG pack/unpack (PIL)
tools/blender/characters.py    параметрические модели/позы/анимации (bpy)
tools/blender/render_sprites.py  рендер всех кадров в assets/sprites/frames/
tools/blender/pack_atlas.py    упаковка атласа + atlas.json + contact sheet
tools/make_icons.py    PWA-иконки
docs/PLAN.md, docs/DECISIONS.md, docs/REPORT.md, docs/screens/
```

## Боевые числа (стартовые; подстройка по боту — в DECISIONS.md/REPORT.md)

**Игрок:** HP 100, стамина 100, реген 42/с в бою и 78/с вне боя (задержка 0.55 с после траты),
фляг 2 (лечат 48, зарядка 0.45 с + recovery 0.35 с), углей 2 на забег, скорость 165 px/с.
Рывок: 20 стамины, 0.36 с, i-frames [0.03; 0.23], дистанция 132 px, направление фиксируется на старте.

| Оружие | Тип | Light (dmg / windup / active / rec / cost) | Heavy | Reach |
|---|---|---|---|---|
| ember_blade «Тлеющий клинок» | быстрый | 12 (.10/.09/.20/12) · 12 (.10/.09/.20/12) · 18 (.13/.10/.32/15) | 24+22 за заряд, cost 24 | 74 (heavy 88) |
| grave_cleaver «Могильный тесак» | тяжёлый | 20 (.17/.11/.30/18) · 22 (.17/.11/.30/18) · 32 (.22/.12/.45/24) | 40+32, cost 36 | 94 (heavy 108) |
| ash_repeater «Пепельный репитер» | дальний | выстрел 9, снаряд 620 px/с, (.12/.05/.18/10) | 22+18, снаряд 760 px/с, cost 20 | снаряд 520 px |

**Враги** (телеграф = windup, все ≥ 0.35 с):

| Тип | HP | Скорость | Телеграф | Урон | Особенность | Души |
|---|---|---|---|---|---|---|
| husk «Пепельник» | 46 | 72 | 0.42 | 12 | base melee, reach 58 | 12 |
| sentinel «Стражник» | 78 | 46 | 0.58 | 16 | guard: лобовой light −80%, heavy ломает (стан 1.1 с) | 20 |
| spitter «Шлакомёт» | 34 | 55 | 0.55 | 11 | держит дистанцию 240–330, снаряд 300 px/с | 16 |
| hound «Гончая» | 30 | 150 | 0.38 | 12 | рывок-выпад 420 px/с × 0.22 с | 14 |
| warden «Надсмотрщик» (мини-босс) | 240×biome | 60 | 0.55 / 0.60 | 18 / 22 | слэш + таран | 70 |
| boss «Пепельный Звонарь» | 520 / 640 / 780 | 70 | 0.55 / 0.72 / 0.65 | 24 / 30 / 20 | фаза 2 ≤50%: быстрее ×0.82, +дождь углей, двойной слэш | 200 |

**Ловушки:** шипы 14 (тик 0.7 с), пила r=26 скорость 110–160 px/с урон 16 (тик 0.8 с),
пресс 22 (период 2.6 с, телеграф 0.6 с, зона 96 px).

**Мета:** пепел = 35% собранных за забег душ (+50 за пройденный биом, +150 за победу).
Апгрейды: HP +15 (цена 80→…), стамина +12 (80), +1 фляга (120), +1 угль (150), урон +8% (100, 2 ур.).
Оружие: grave_cleaver 150 пепла, ash_repeater 180.

## Шаги (TDD: тест → красный → код → зелёный → коммит)

1. **docs** — PLAN.md, DECISIONS.md. Коммит `docs(plan)`.
2. **core/rng + gen** — тесты `test_rng.js`, `test_gen.js` → `rng_core.js`, `data_core.js`, `gen_core.js`.
3. **core/player + combat** — `test_player.js` → `combat_core.js`, `player_core.js`.
4. **core/enemy + boss** — `test_enemy.js` → `enemy_core.js`.
5. **core/run** — `test_run.js`, `test_weapons.js` → `run_core.js` (арены, костёр, карты, слэш душ, биомы).
6. **core/meta + save** — `test_meta.js` → `meta_core.js`, `save_core.js`.
7. **bot** — `bot_core.js`, `tools/bot_run.js`, `test_bot.js`; прогон 20 сидов, тюнинг чисел.
8. **Blender** — `tools/blender/characters.py` + `render_sprites.py` + `pack_atlas.py`;
   рендер, визуальная проверка (vision), `assets/sprites/README.md` + contact sheet, перегенерация
   с проверкой совпадения контрольных сумм.
9. **Клиент** — `index.html`, `styles.css`, `render.js`, `sprites.js`, `fx.js`, `ui.js`, `input.js`,
   `audio.js`, `main.js`, `storage.js`. PWA: manifest, sw, иконки.
10. **Проверка** — headless Chrome/playwright скриншоты 844×390: меню, бой, босс, карты, смерть,
    мета-прогресс, консоль без ошибок; баланс по боту.
11. **Отчёт** — `docs/REPORT.md`, README, чек-лист, чистый git.

## Interfaces (ядро)

```js
// rng_core.js
export function hashSeed(v: string|number): number
export class Rng { constructor(seed); next(): number; range(a,b): number; int(a,b): number;
                   pick(arr): any; chance(p): boolean; fork(label: string): Rng }
// gen_core.js
export function generateBiome(seed: string|number, biomeIndex: number): Biome
// Biome = { seed, index, key, name, arenaCount, arenas: Arena[], boss: {name, key} }
// Arena = { index, kind: 'combat'|'miniboss'|'boss', width, spawnX,
//           platforms: [{x,y,w}], hazards: Hazard[], spawns: [{type,x}], hasAltar: boolean }
// player_core.js
export class Player { constructor(weaponId, stats); update(dt, input, ctx); hurt(amount, opts); ... }
// enemy_core.js
export class Enemy { constructor(type, x, opts); update(dt, ctx) }
export class Boss { ... }   // ctx = { player, arena, rng, emit, projectiles, hazardsFx }
// run_core.js
export class Run { constructor({seed, meta}); step(dt, input): Event[]; chooseCard(i); respawn(); ... }
// meta_core.js
export function defaultMeta(); export function buyUpgrade(meta, id); export function unlockWeapon(meta, id);
export function applyMetaToStats(meta): {maxHp,...,weaponId}
// save_core.js
export function serializeRun(run); export function restoreRun(snapshot, meta); ...
```
