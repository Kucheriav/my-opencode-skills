# Дополнительные инструменты (опционально)

Синхронизация навыков (`sync-skills.mjs`) ничего из этого не ставит — только раскладывает
`SKILL.md` и их скрипты. Ниже — что нужно, чтобы полноценно работали интересующие сценарии:
интерактивные HTML-документы/симуляторы, визуальная проверка вёрстки, презентации.

## Что нужно и зачем

| Инструмент | Для чего |
|---|---|
| **Node.js LTS** (20+) | `archify`, `archify-pr`, `hallmark` (`sloplint`, `capture`), скрипты `ui-ux-pro-max`, `web-artifacts-builder`, `pptxgenjs` |
| **Python 3** (уже может быть) | `anthropic` docx/pdf/pptx/xlsx, `webapp-testing`, `graphify` |
| `playwright` (npm, глобально) + Chromium | скриншоты, клики, сценарии проверки вёрстки; Node-версия |
| `puppeteer-core` (npm, глобально) | `hallmark/scripts/capture.mjs` (использует установленный Chrome) |
| `pptxgenjs` (npm, глобально) | создание презентаций `.pptx` (`anthropic/pptx`) |
| Python-пакеты | `python-docx`, `python-pptx`, `openpyxl`, `pypdf`, `pdfplumber`, `reportlab`, `Pillow`, `imageio`, `imageio-ffmpeg`, `playwright`, `graphifyy` |
| LibreOffice | конвертация PPTX → PDF для визуального контроля слайдов (опционально) |
| Git Bash (Windows) | скрипт `web-artifacts-builder` (`bundle-artifact.sh`) |

Глобальные npm-пакеты обычно лежат в `$(npm root -g)`. Чтобы `require('playwright')` /
`require('pptxgenjs')` / `require('puppeteer-core')` работали из скриптов в любой папке, задайте
переменную окружения `NODE_PATH` = результат `npm root -g` (или ставьте пакеты локально в проект).

## Windows (проверено на исходной машине)

```powershell
# Node.js LTS (если ещё не установлен)
winget install --id OpenJS.NodeJS.LTS --exact --silent --accept-package-agreements --accept-source-agreements

# PowerShell: разрешить npm.ps1 (npm.cmd работает и так)
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned

# Глобальные npm-инструменты
npm install -g playwright puppeteer-core pptxgenjs
playwright install chromium

# Python-библиотеки (в пользовательский site-packages)
python -m pip install --user python-docx python-pptx openpyxl pypdf pdfplumber reportlab Pillow imageio imageio-ffmpeg playwright graphifyy

# NODE_PATH (один раз; новые процессы подхватят после перезапуска OpenCode)
[Environment]::SetEnvironmentVariable('NODE_PATH', (npm root -g), 'User')
```

Примечания:
- После установки Node в уже запущенном OpenCode текущий shell не видит `node`/`npm` до перезапуска
  приложения; до перезапуска вызывайте полный путь `C:\Program Files\nodejs\node.exe` (и `npm.cmd`).
- `graphify` (`pip install --user graphifyy`): исполняемые файлы появятся в
  `%APPDATA%\Python\Python313\Scripts` — добавьте эту папку в пользовательский PATH.
- `setx`/переменные окружения подхватываются новыми процессами; перезапустите OpenCode.
- LibreOffice: `winget install --id TheDocumentFoundation.LibreOffice` (если нужна конвертация PPTX→PDF),
  на исходной машине уже установлен в `C:\Program Files\LibreOffice\program\soffice.exe`.

## macOS

```bash
# Node.js LTS
brew install node            # или официальный pkg с nodejs.org

npm install -g playwright puppeteer-core pptxgenjs
playwright install chromium   # при необходимости: playwright install --with-deps chromium

python3 -m pip install --user python-docx python-pptx openpyxl pypdf pdfplumber reportlab Pillow imageio imageio-ffmpeg playwright graphifyy

# при желании: brew install --cask libreoffice
```

`NODE_PATH` при необходимости: добавьте в `~/.zshrc`:
`export NODE_PATH="$(npm root -g)"`.

## Linux

```bash
# Node.js 20+ из пакетного менеджера или NodeSource
npm install -g playwright puppeteer-core pptxgenjs
playwright install chromium   # при необходимости: playwright install --with-deps chromium

python3 -m pip install --user python-docx python-pptx openpyxl pypdf pdfplumber reportlab Pillow imageio imageio-ffmpeg playwright graphifyy

# LibreOffice (опционально), например Debian/Ubuntu:
# sudo apt install libreoffice-impress
```

`NODE_PATH` при необходимости: `export NODE_PATH="$(npm root -g)"` в `~/.bashrc`/`~/.zshrc`.

## Быстрая проверка после установки

```bash
node -e "console.log(require('playwright/package.json').version)"   # или просто require('playwright')
node -e "const P=require('pptxgenjs'); new P(); console.log('pptxgenjs ok')"
python -c "import docx, pptx, openpyxl, pypdf, pdfplumber, reportlab, PIL, imageio, imageio_ffmpeg, playwright; print('python ok')"
```
