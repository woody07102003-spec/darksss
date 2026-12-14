# DARKSSS — что уже готово на машине для агента

Дата: 2026-12-14. Всё проверено руками (вывод команд — ниже).

## Инструменты

| Инструмент | Где | Проверка |
|---|---|---|
| Blender 5.3.1 | `~/.local/bin/blender` → `~/.local/opt/blender-5.3.1-linux-x64/blender` | `blender --version` |
| Blender MCP-плагин Hermes (30 тулов `mcp__blender__*`) | плагин `blender`, аддон-мост `mcp` v1.0.3 включён в userpref | `hermes mcp list` |
| GitHub MCP-плагин Hermes (47 тулов `mcp__github__*`) | MCP-сервер `github` (локальный `github-mcp-server` v2.3.0), токен в `~/.hermes/.env` | `hermes mcp list` |
| Node.js 22 / npm 10 | `~/.local/bin/node` | `node -v` |
| python3 | системный | `python3 --version` |
| Google Chrome | `/usr/bin/google-chrome` — headless-скриншоты: `google-chrome --headless=new --no-sandbox --window-size=844,390 --screenshot=out.png URL` | есть |
| **playwright-cli** (`@playwright/cli`) | `~/.local/bin/playwright-cli` (глобально через npm) | `playwright-cli --help`; `open/goto/snapshot/click/drag/eval/screenshot/console/resize` |
| uv | `~/.hermes/bin/uv` | `uv --version` |
| gh CLI (авторизован) | `~/.local/bin/gh` | `gh auth status` |

Прочее: прокси `127.0.0.1:8118` (для сети/GitHub — экспортируй `HTTPS_PROXY`/`HTTP_PROXY`),
headless-тесты входа: `SSH github.com` через 443 + proxy работает.
Проверка браузера: `playwright-cli open URL` → `snapshot`/`screenshot`/`console` → `close`
(артефакты кладёт в `.playwright-cli/` в cwd — добавляй в `.gitignore`).

## Скиллы Hermes (установлены, доступны через `skill_view(name)`)

### superpowers — ОБЯЗАТЕЛЬНЫЙ набор (из `obra/superpowers`, 337k★; 15 скиллов, категория `superpowers`)
| Скилл | Когда грузить |
|---|---|
| `using-superpowers` | **в самом начале**, до любых действий — как искать и применять скиллы |
| `brainstorming` | перед проектированием новой механики/фичи |
| `writing-plans` | план в файл до кода |
| `executing-plans` | выполнение плана по шагам |
| `test-driven-development` | RED-GREEN-REFACTOR, тест раньше кода |
| `systematic-debugging` | 4-фазный разбор бага (установлен с `--force`: сканер ругнулся на пример `printenv` в тексте) |
| `verification-before-completion` | перед «готово/работает» — свежий прогон |
| `requesting-code-review` / `receiving-code-review` | ревью и работа с замечаниями |
| `subagent-driven-development` / `dispatching-parallel-agents` | параллельные субагенты |
| `using-git-worktrees` / `finishing-a-development-branch` | ветки/ворктри, аккуратная сдача |
| `diagnosing-superpowers` / `writing-skills` | разбор сбоев методологии / свои навыки |

### gamedev (дисциплины и жанры) — из `gamedev-skills/awesome-gamedev-agent-skills`
| Скилл | Когда грузить |
|---|---|
| `game-feel` | хитстоп, тряска, knockback, squash/stretch — «вес» удара |
| `game-ai` | FSM/стеринг/перцепция врагов, паттерны босса |
| `input-systems` | тач-управление, буферизация ввода, accessibility |
| `game-ui-ux` | HUD, меню, компоновка под большой палец |
| `camera-systems` | следящая камера, рамка, look-ahead |
| `procedural-gen` | генерация «ячеек» по сиду, шум, dungeon-gen |
| `level-design` | пейсинг, компоновка арен и коридоров |
| `performance-optimization` | 60 fps, бюджеты, профилирование |
| `save-systems` | localStorage, версии схемы, миграции |
| `audio-design` | WebAudio-звук, адаптивная музыка |
| `create-game-assets` | арт-дирекшн, пайплайн спрайтов (есть `build_preview_sheet.py`) |
| `roguelike` | сиды, забеги, FOV, лут-таблицы |
| `platformer` | платформерная физика, coyote time (если прыжки) |
| `prototype-fast` | быстрый прототип до полировки |
| `game-docs` | GDD, планы, документация |

### blender (Blender 5.3) — из `el4cteo/blender-skills`
| Скилл | Когда грузить |
|---|---|
| `blender-core` | точка входа: headless-скрипты, `run_in_blender.py` |
| `blender-animation` | анимации и циклы (idle/run/attack), `loop_check.py` |
| `blender-rendering` | пакетный рендер кадров (спрайт-серии) |
| `blender-lighting-lookdev` | rim-light, контраст, «силуэт» |
| `blender-export-pipelines` | экспорт ассетов |
| `blender-pipeline-automation` | batch, автоматизация сцен |
| `blender-stylized-npr` | toon/NPR-стилизация |
| `genre-soulslike` | арт-дирекшн соулслайка: монументальность, костры, силуэты |
| `dark-gritty-mood` | мрачная палитра/материалы |
| `neon-retrofuturism` | неон-ретрофутуризм (акценты Undestroyed) |

### testing
| Скилл | Когда грузить |
|---|---|
| `playwright` | браузерная автоматизация из терминала (`playwright-cli`) |

## Что НЕ ставили
- `game-quality-gates` (ClawHub) — скан Hermes заблокировал (dangerous verdict: `destructive_home_rm`, `git_clone`). Если нужен чек-лист качества — берём правила из промта/рубрики, не этот скилл.
- Фреймворки (Phaser/Pixi) — по ТЗ игра без фреймворков, скиллы под них не нужны.

## Быстрый чек перед стартом работы агента
```bash
blender --version && node -v && playwright-cli --help >/dev/null && echo OK
hermes mcp list        # github, blender → enabled
```
