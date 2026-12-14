# DARKSSS — спрайты персонажей (Blender → атлас)

Весь арт персонажей, врагов, босса и оружия построен скриптами bpy и отрендерен в Blender 5.3.1
(headless, Cycles CPU, 12 сэмплов, фиксированный seed=7, 1 поток, прозрачный фон, orthographic side camera).
Ни одна картинка не взята из интернета и не нарисована кодом: в игре используются только кадры из этого атласа
(фон, платформы, ловушки, костёр и частицы — процедурные, разрешено ТЗ).

Стиль: почти чёрный силуэт + неоновый Fresnel-rim (циан/маджента/оранж/лайм/фиолет — по персонажу),
светящееся оружие, глаза, ядра. Материал `mat_rim` в `tools/blender/characters.py`: Principled (почти чёрный)
+ Emission, сила которого = `pow(Facing, 2.7) * strength`, цвет — смесь двух неонов по нормали (слева/справа).

## Файлы

| Файл | Что это |
|---|---|
| `tools/blender/characters.py` | параметрические модели (примитивы + иерархия пустышек), материалы, таблицы поз/анимаций, кадрирование |
| `tools/blender/render_sprites.py` | драйвер рендера: сцена, камера, свет, покадровые позы → `assets/sprites/frames/<char>/<anim>_<i>.png` + `manifest.json` |
| `tools/blender/pack_atlas.py` | упаковка кадров (обрезка прозрачных полей, shelf-packing) → `atlas.png`, `atlas.json`, `contact-sheet.png` |
| `assets/sprites/frames/` | 146 PNG-кадров (RGBA) — по персонажу/анимации |
| `assets/sprites/atlas.png` | атлас 4088×1144 px (RGBA, ~2.7 МБ) |
| `assets/sprites/atlas.json` | прямоугольники кадров, якорь, масштаб, fps/loop анимаций |
| `assets/sprites/manifest.json` | манифест рендера (размеры кадра, ortho scale, world height, drawH) |
| `assets/sprites/contact-sheet.png` | превью-сетка всех анимаций (контакт-лист) |

## Перегенерация

```bash
# всё: рендер (~85 с на 4 CPU) + упаковка атласа
blender -b -P tools/blender/render_sprites.py
python3 tools/blender/pack_atlas.py

# только часть (быстрая итерация); частичный манифест сливается с прежним
blender -b -P tools/blender/render_sprites.py -- --only hero --anims idle,attack1 --out-dir tmp/test
blender -b -P tools/blender/render_sprites.py -- --only boss --samples 8
```

Параметры `render_sprites.py` (после `--`): `--only hero,boss`, `--anims idle,attack1`, `--samples 12`,
`--threads 1`, `--out-dir assets/sprites`.

Повторный запуск: сцена, позы, seed и сэмплы фиксированы, солнца с нулевым углом (жёсткие тени), 1 поток.
Побайтово PNG совпадают не всегда: стохастический сэмплер Cycles даёт расхождение в единицах пикселей
(замер: 44 кадра героя — 8 пикселей из 1.62 млн отличаются на ≤2/255, остальное совпадает; при
многопоточном рендере — до 6/255). Визуально и по композиции кадры идентичны, bbox/якоря/размеры совпадают.

## Персонажи и размеры

`drawH` — высота персонажа на экране 844×390 (логические px), `scale` — во сколько экранных px рисуется
1 px атласа, `anchor` — точка «земли» (доля ширины/высоты исходного кадра: x=0.5, y — уровень ступней).
Кадр рисуется в размере `w*scale × h*scale` в точке
`(feetX − anchor[0]*frameW*scale + ox*scale, feetY − anchor[1]*frameH*scale + oy*scale)`,
где `[x,y,w,h,ox,oy]` — запись кадра в `atlas.json` (`ox,oy` — смещение обрезанного кадра внутри исходного).

| Персонаж | Кадр рендера | Анимации (кадров) | drawH, px | scale | Доля экрана (390 px) |
|---|---|---|---|---|---|
| `hero` | 192 | idle 4 · run 6 · attack1 4 · attack2 4 · attack3 5 · heavy 5 · roll 5 · hurt 2 · death 5 · heal 4 = 44 | 72 | 0.704 | 18.5 % |
| `husk` | 192 | move 4 · attack 4 · hurt 2 · death 4 = 14 | 60 | 1.063 | 15 % |
| `sentinel` | 208 | move 4 · attack 4 · hurt 2 · death 4 = 14 | 68 | 0.667 | 17 % |
| `spitter` | 208 | move 4 · attack 4 · hurt 2 · death 4 = 14 | 62 | 0.856 | 16 % |
| `hound` | 224 | move 4 · attack 4 · hurt 2 · death 4 = 14 | 46 | 0.553 | 12 % |
| `warden` (мини-босс) | 384 | move 4 · attack1 5 · attack2 4 · hurt 2 · death 5 = 20 | 108 | 0.629 | 28 % |
| `boss` (Пепельный Звонарь) | 640 | move 4 · attack1 5 · attack2 5 · phase2 4 · hurt 2 · death 6 = 26 | 228 | 0.860 | 58 % (в 3.2 раза выше героя) |

Все персонажи смотрят вправо (+X); влево — отражением по X в рендерере.

## Соответствие анимаций состояниям ядра

- герой: `idle` ↔ idle; `run` ↔ move; `attack1/2/3` ↔ шаги комбо (`attack.step`); `heavy` ↔ тяжёлая атака
  (зарядка — `attack1_0`/`heavy_0` + свечение в рендере); `roll` ↔ рывок; `hurt` ↔ стан; `death` ↔ смерть;
  `heal` ↔ питьё фляги;
- враги: `move` ↔ chase/idle movement; `attack` ↔ windup+active+recovery (позиция в анимации = фаза атаки);
  `hurt` ↔ короткий флинч при попадании; `death` ↔ death;
- `warden`: `attack1` — удар молотом (slash), `attack2` — таран (charge);
- `boss`: `attack1` — широкий взмах посохом (sweep/sweep2), `attack2` — удар посохом о землю (slam),
  `phase2` — переход во вторую фазу (в игре дополнительно включается багровое свечение и частицы),
  `death` — оседание.

## Как устроены модели

`characters.py`:
- `build_biped(spec, mats)` — торс, голова, две руки (upper/fore/hand), две ноги (thigh/shin/foot) на пустышках;
  `build_hound(spec, mats)` — четвероногий (тело, голова с челюстью, 4 лапы, хвост, шипы);
- `add_mesh(name, kind, dims, ...)` — примитивы bmesh (`sphere/ico/cube/cone/cyl`), размеры в мировых единицах;
- `mat_rim(...)`, `mat_emission(...)`, `mat_dark(...)` — материалы;
- `add_weapon_blade / add_weapon_hammer / add_weapon_cannon / add_flask / add_cape / add_eyes` — оружие и детали;
- позы — словари углов в градусах (поворот вокруг Y, плоскость side-view), `_kf(keys, t)` — плавная
  интерполяция ключевых кадров; `ANIMS` — список анимаций (имя, кадры, fps, loop), `FRAMING` — кадрирование.

Проверка кадров на обрезку (`clipcheck`): только кадры смерти/рывка касаются нижней грани кадра (тело лежит
на уровне земли, якорь совпадает с линией пола) — в игре это скрыто линией пола.
