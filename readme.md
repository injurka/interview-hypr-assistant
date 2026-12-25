# Interview Hypr Assistant

Локальный ассистент для Windows и Linux. [Ядро на Bun](apps/core) раздаёт [веб-клиент на Vue](apps/client), хранит историю в SQLite и отправляет вопросы в AIHubMix. Для голосового ввода браузер захватывает звук, а локальный сервер Whisper переводит речь в текст.

## Первый запуск из Git

Нужны [Git](https://git-scm.com/downloads), [Bun](https://bun.sh/docs/installation), [Node.js](https://nodejs.org/) версии 24.12 или новее и Chrome либо Edge. Сборка проверена с Bun 1.4.5 и Node.js 24.14.1. Для веб-клиента GTK и Tauri не нужны.

В PowerShell на Windows или в терминале Linux выполните следующие команды. Если репозиторий уже клонирован, начните с установки зависимостей в его корне.

```sh
git clone https://github.com/injurka/interview-hypr-assistant.git
cd interview-hypr-assistant
bun install --frozen-lockfile --filter './apps/client' --filter './apps/core'
bun start
```

При первом запуске ядро создаст `apps/core/config.json` из [шаблона](apps/core/config.example.json). Откройте этот файл, впишите свой ключ [AIHubMix](https://aihubmix.com/) в `llm.apiKey` и проверьте доступность `llm.model` в [каталоге](https://aihubmix.com/models). Оставьте `stt.apiKey` пустым. Сохраните изменения, остановите приложение через Ctrl+C и снова выполните `bun start`.

## Обычный запуск

```sh
bun start
```

Команда собирает клиент и запускает ядро. Если сервер Whisper и модель установлены по инструкции ниже, ядро запустит и распознавание. Без них работает текстовый чат.

Откройте **[http://127.0.0.1:8765](http://127.0.0.1:8765)**. Когда появится Connected, нажмите Shift+C, введите вопрос и отправьте его через Ctrl+Enter. Ответ модели подтверждает, что ключ и модель работают. Для чата Whisper запускать не нужно.

## Десктопное окно

На Linux установите Rust и библиотеки для своей системы по [инструкции Tauri](https://v2.tauri.app/start/prerequisites/#linux).

На Windows x64 установите [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) и выберите пакет **«Разработка классических приложений на C++»** с MSVC и Windows SDK. Затем установите Rust через PowerShell:

```powershell
winget install --id Rustlang.Rustup -e
```

Для [Rust на Windows](https://v2.tauri.app/start/prerequisites/#rust) нужен набор инструментов `x86_64-pc-windows-msvc`. После установки полностью закройте и заново откройте Git Bash или PowerShell, затем проверьте `cargo --version`. Если Git Bash по-прежнему не видит `cargo`, проверьте, есть ли каталог `%USERPROFILE%\.cargo\bin` в пользовательском `Path`. Если отсутствует [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), установите его отдельно.

Теперь из корня репозитория можно открыть десктопное окно.

```sh
bun run desktop
```

Команда собирает и открывает Tauri в режиме разработки, а также запускает ядро и Vite. Если уже запущены `bun start` или `bun dev`, сначала остановите их в соответствующем терминале через Ctrl+C. При первом запуске сборка Rust может занять несколько минут.

В Tauri на Windows кнопка **Захватить звук** слушает звук всех приложений на устройстве вывода Windows по умолчанию. Выбирать экран не нужно. Если вы сменили устройство вывода, остановите и снова запустите захват.

Для захвата звука в Tauri на Linux используйте [нативный захват в ядре](#нативный-захват-в-linux). Он слушает текущий аудиовыход сразу после запуска. Для ввода текста нажмите Shift+C. Для отправки текущей распознанной фразы нажмите Shift+Z, для паузы — Shift+X.

## Голосовой ввод

Git содержит код ассистента. Для распознавания речи отдельно понадобятся [whisper.cpp](https://github.com/ggml-org/whisper.cpp), многоязычная модель и инструменты сборки. Если у вас уже работает Whisper на `http://127.0.0.1:8080/inference`, переходите к захвату звука.

Установите [CMake](https://cmake.org/download/). На Windows нужны Visual Studio Build Tools с компонентами «Разработка классических приложений на C++», на Linux — компилятор C++ и Make. Команды ниже рассчитаны на CPU.

### Сборка сервера один раз

Из корня проекта выполните на обеих системах следующие команды.

```sh
git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git apps/whisper/whisper.cpp
cmake -S apps/whisper/whisper.cpp -B apps/whisper/whisper.cpp/build -DCMAKE_BUILD_TYPE=Release
cmake --build apps/whisper/whisper.cpp/build --config Release --target whisper-server --parallel
```

### Модель

Скачайте [ggml-base.bin](https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin) один раз. Для русского языка нужна многоязычная версия без суффикса `.en`. Выберите команду для своей системы.

**Windows · PowerShell**

```powershell
New-Item -ItemType Directory -Force apps/resources/models
curl.exe -fL https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin -o apps/resources/models/ggml-base.bin
```

**Linux**

```bash
mkdir -p apps/resources/models
curl -fL https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin -o apps/resources/models/ggml-base.bin
```

### Захват звука

1. Перезапустите приложение через `bun start` и дождитесь загрузки модели. Откройте веб-клиент и нажмите **Захватить звук**.
2. Выберите вкладку с речью и включите передачу её звука. Для другого приложения выберите весь экран и включите системный звук, если браузер предлагает эту опцию. На Linux доступность системного звука зависит от окружения.
3. После паузы примерно в 1,5 секунды фраза отправится на распознавание. Непрерывная речь делится на фрагменты до 30 секунд. Кнопка **Остановить звук** завершает захват.

| Клавиши | Действие |
| --- | --- |
| Shift+C | Открыть или закрыть чат |
| Ctrl+Enter | Отправить текст из поля ввода |
| Shift+Z | Отправить текущий фрагмент речи |
| Shift+X | Приостановить или возобновить распознавание |

Сочетания с Shift работают на активной странице вне поля ввода.

### Нативный захват в Linux

Чтобы слушать выход устройства через PulseAudio или PipeWire с поддержкой PulseAudio, установите `parec` и `pactl`. Поместите содержимое [русской модели Vosk](https://alphacephei.com/vosk/models) в `apps/resources/models/vosk/` так, чтобы внутри находились каталоги `am` и `conf`. Библиотека `apps/resources/libvosk.so` уже в репозитории.

Установите `audioSource` в `"system"` и сохраните `uiMode: "external"` для веб-клиента. Для распознавания только через Vosk задайте `stt.provider` равным `"none"`. Для уточнения текста через Whisper оставьте секцию `stt` из шаблона. Перезапустите ядро. В этом режиме захват начинается автоматически.

Если Vosk и Whisper уже установлены в другом каталоге, укажите путь к модели Vosk в `voskModelPath`, путь к исполняемому файлу Whisper в `stt.binaryPath` и путь к модели Whisper в `stt.modelPath`. Эти параметры задаются в личном `apps/core/config.json`. Для уже запущенного локального Whisper достаточно указать его адрес в `stt.apiUrl`.

## Обновление

Для обновления остановите приложение и выполните из корня проекта следующие команды. Личный `config.json` повторно копировать не нужно.

```sh
git pull --ff-only
bun install --frozen-lockfile --filter './apps/client' --filter './apps/core'
bun start
```

## Диагностика

- **Disconnected** — проверьте окно ядра, адрес и порт 8765. Если страница не открывается, проверьте вывод `bun start`.
- **401/403 от AIHubMix** — проверьте `llm.apiKey` и доступ к модели. Статус Connected показывает только связь браузера с ядром.
- **Ошибка STT** — проверьте в терминале вывод [whisper-server](https://github.com/ggml-org/whisper.cpp/tree/master/examples/server) и адрес `stt.apiUrl`. Если кнопка захвата отсутствует, проверьте `audioSource: "browser"` и перезапустите ядро.
- **Нет текста** — проверьте, включена ли передача звука при выборе вкладки, есть ли речь и снята ли пауза.

## Данные

При настройках из шаблона звук распознаётся локально. Клиент отключает видеодорожку. В AIHubMix уходят текст вопроса, системная инструкция, до трёх предыдущих пар вопрос–ответ и прикреплённое к текущему запросу изображение. Запросы могут быть платными. Используйте захват с согласия участников.

Ключ хранится в `apps/core/config.json`, диалоги и вложения — в `apps/resources/data/history.sqlite`. Текст также выводится в консоль. Не публикуйте личную конфигурацию, базу или логи.

## Разработка и проверки

| Команда | Назначение |
| --- | --- |
| `bun start` | Собрать клиент и запустить приложение на порту 8765 |
| `bun run desktop` | Запустить ядро и открыть окно Tauri |
| `bun dev` | Запустить ядро и Vite с обновлением при изменениях. Откройте [порт 5173](http://127.0.0.1:5173) |
| `bun run lint` | Проверить код Core и Client |
| `bun run typecheck` | Проверить типы Core и Client |
| `bun run test` | Запустить тесты Core и Client. Сначала освободите порт 8765 |
