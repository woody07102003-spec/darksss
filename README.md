# darksss

Создан: 2026-12-14

## Что это

Мобильная (iPhone, PWA) side-scrolling action roguelike: боевая грамматика **Dark Souls III**
(стамина, i-frame рывок, committed-атаки, эстус, костры, души на месте гибели, боссы с фазами) +
структура и «shadow»-визуал **Undestroyed: Roguelike ARPG** (машинные ячейки, чёрные силуэты с неоновым
rim-light, крупные боссы). Тёмный индустриально-готический мир, герой-силуэт с тлеющим клинком.
Забег 10–15 минут, мета-прогресс между забегами.

- Задание для агента-исполнителя — [`docs/PROMPT.md`](docs/PROMPT.md) (передаётся целиком в новое окно)
- Сбор материала по играм — [`docs/research.md`](docs/research.md)
- Окружение, инструменты и скиллы — [`docs/TOOLS.md`](docs/TOOLS.md)
- Критерии оценки результата — [`docs/rubric.md`](docs/rubric.md)

## Стек и запуск

- Язык/стек: Canvas 2D + ES-модули, без фреймворков; логика в `*_core.js` без DOM → node-тесты.
- Графика персонажей: Blender 5.3.1 → спрайт-атлас (`tools/blender/*.py`), «сначала Blender, потом код».
- Установка: не требуется (статические файлы).
- Запуск: `python3 -m http.server 8000 --bind 127.0.0.1`.
- Тесты: `node --test` / `node tools/test_*.js`, бот `node tools/bot_run.js` (появятся с кодом).

## Структура

```
.
├── README.md
├── AGENTS.md
└── docs/
    ├── PROMPT.md            # задание для агента-исполнителя
    ├── research.md          # разбор Dark Souls III и Undestroyed, синтез
    ├── TOOLS.md             # установленные инструменты и скиллы
    ├── rubric.md            # рубрика оценки результата
    └── reference/
        └── undestroyed-screens.png
```

## Статус

- [x] проект создан
- [x] концепт выбран: side-view action roguelike (soulslike × Undestroyed)
- [x] research, промт, инструменты, рубрика — в `docs/`
- [ ] запуск агента-исполнителя в новом окне
- [ ] играбельный прототип
- [ ] контент и баланс
- [ ] PWA на iPhone
