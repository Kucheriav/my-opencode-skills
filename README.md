# my-opencode-skills

Личный набор глобальных навыков [OpenCode](https://opencode.ai) в виде «requirements.txt»:
в репозитории лежат только лок-файл, скрипт синхронизации и инструкции, а сами навыки
скачиваются из публичных upstream-репозиториев по закреплённым коммитам.

- **383 навыка** в 10 паках, **77 автоматически подхватываются** моделью, **306 скрыты**
  из авто-списка (вызываются явно по `@id`, чтобы не раздувать контекст; 304 скрыты нашим
  правилом в ECC и 2 уже скрыты в upstream caveman — `megacave`, `ultracave`).
- **Ноль зависимостей от npm**: для установки нужны только Node.js 20+ и git.
- Никаких секретов: репозиторий можно делать публичным.

## Быстрый старт на новой машине

```bash
git clone https://github.com/<ваш-логин>/my-opencode-skills.git
```

Затем откройте OpenCode в папке `my-opencode-skills` и напишите:

> установи навыки отсюда

Агент прочитает `AGENTS.md`, при необходимости поставит Node.js, запустит синк и попросит
сделать `/reload`. После `/reload` или открытия новой сессии навыки доступны.

Вручную:

```bash
node sync-skills.mjs
```

Требования: Node.js 20+, git в PATH, доступ к github.com. Установка идёт в
`~/.config/opencode/skills` (`%USERPROFILE%\.config\opencode\skills` на Windows), либо в
`$XDG_CONFIG_HOME/opencode/skills`, если переменная задана.

## Что устанавливается

| Пак | Навыков | Upstream | Репозиторий |
|---|---:|---|---|
| `anthropic` | 19 | `skills` | anthropics/skills |
| `ecc` | 329 | `skills` (25 advertised, 304 hidden, `design-system` → `ecc-design-system`) | affaan-m/ECC |
| `ui-ux-pro-max` | 7 | `.claude/skills` | nextlevelbuilder/ui-ux-pro-max-skill |
| `caveman` | 22 | `skills` (без `generated`, `native`) | JuliusBrussee/caveman |
| `hallmark` | 1 | `skills/hallmark` | Nutlope/hallmark |
| `graphify` | 1 | `skills/graphify` | Graphify-Labs/graphify |
| `archify` | 1 | `archify` | tt-a1i/archify |
| `archify-pr` | 1 | `archify-pr` | tt-a1i/archify |
| `planning-with-files` | 1 | `.opencode/skills/planning-with-files` | OthmanAdi/planning-with-files |
| `logo-design` | 1 | `skills/logo-design` (SVG-аудит, превью, варианты, библиотека логотипов-референсов) | kaankiziltug/logo-design-skill |

Итого: **383** навыка, **77** advertised, **306** hidden: 304 в `ecc` по нашему правилу
и 2 в `caveman` (`megacave`, `ultracave`) уже скрыты в upstream.

### Дополнительные инструменты

Для сценариев «интерактивные HTML-документы и симуляторы», «визуальная проверка вёрстки» и
«презентации» понадобится окружение — см. [TOOLS.md](TOOLS.md): Playwright, puppeteer-core,
pptxgenjs, Python-библиотеки, graphify, LibreOffice (опционально). Синк их не ставит; на Windows
это всё уже было установлено при первой настройке, на других машинах команды повторяются из `TOOLS.md`.

## Как это работает

```
my-opencode-skills/
├─ AGENTS.md          # playbook для OpenCode-агента (подхватывается автоматически)
├─ TOOLS.md           # опциональные зависимости для сценариев пользователя
├─ README.md
├─ skills.lock.json   # паки, полные SHA, source-пути, autoinvoke, renames
├─ sync-skills.mjs    # скрипт синхронизации (Node 20+, без npm-зависимостей)
└─ local-skills/      # ваши собственные навыки (local-skills/<id>/SKILL.md)
```

1. `sync-skills.mjs` читает `skills.lock.json`.
2. Для каждого репозитория анонимно забирает точный коммит в кэш (`--cache`, по умолчанию
   `%LOCALAPPDATA%\opencode-skills\cache` на Windows, `~/.cache/opencode-skills` на Linux,
   `~/Library/Caches/opencode-skills` на macOS). Клоны — с `core.autocrlf=false`.
3. Копирует навыки в соседнюю временную папку `.skills-staging-*`: группы и одиночные навыки,
   применяет исключения, переименования и патч `disable-model-invocation: true` для скрытых ECC-навыков.
4. Проверяет: 383 навыка, 77 advertised, 306 hidden, все ID уникальны и kebab-case, у всех есть
   `description` и frontmatter.
5. Сохраняет неуправляемые папки из старой целевой директории.
6. Атомарно подменяет `~/.config/opencode/skills` (старая папка — в `*.backup-*`, затем удаляется).
7. Пишет итог; перезагрузите OpenCode (`/reload`) или откройте новую сессию.

## Флаги

```bash
node sync-skills.mjs                 # установить/обновить
node sync-skills.mjs --dry-run       # скачать, собрать и проверить, но не трогать ~/.config
node sync-skills.mjs --dest <dir>    # альтернативная целевая папка
node sync-skills.mjs --cache <dir>   # альтернативный кэш upstream-клонов
node sync-skills.mjs --help
```

## Обновление версий

Версии фиксируются полями `commit` (полный SHA) в `skills.lock.json`. Чтобы обновить пак:
поднимите SHA (осознанно), при изменении состава/скрытых навыков поправьте `expected` и/или
`autoinvoke`, закоммитьте и отправьте в репозиторий. На устройствах:

```bash
git pull --ff-only
node sync-skills.mjs
```

## Свои навыки

Создайте `local-skills/<skill-id>/SKILL.md` — скрипт скопирует папку в целевую директорию
под группу `local/<skill-id>` (ID навыка — `<skill-id>`). Такие навыки коммитятся в этот
репозиторий и доступны на всех устройствах. ID должны быть уникальными относительно установленных
паков (проверяется при синхронизации). Если удалить локальный навык из `local-skills`, он исчезнет
из целевой папки при следующей синхронизации.

## Заметки

- `AGENTS.md` и `TOOLS.md` — на русском; это не влияет на работу OpenCode.
- Не редактируйте `~/.config/opencode/skills` вручную: при следующем синке управляемые папки
  перезаписываются. Неуправляемые папки сохраняются.
- Все навыки сохраняют лицензии upstream (они лежат внутри папок навыков).
- В `logo-design` тексты, скрипты и каталог библиотеки — MIT, а SVG-логотипы в
  `assets/library/` — товарные знаки их владельцев и даны только для изучения (не для копирования
  и не распространяются через этот репозиторий: синк тянет их из upstream). Для рендера PNG
  скриптам нужен Python 3.8+ (только stdlib) и один из рендереров: Chrome/Chromium/Edge,
  Inkscape, cairosvg или rsvg-convert.
- Если запущенный OpenCode перезагрузился и оборвал shell во время синка, проверьте, что папка
  `~/.config/opencode/skills` на месте, и при необходимости перезапустите синк — он идемпотентен.
