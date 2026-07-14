# interview-hypr-assistant

Голосовой ассистент для Linux (оптимизирован для Hyprland), предназначенный для помощи на собеседованиях. Проект построен по принципу монорепозитория на базе **Bun Workspaces** и состоит из нескольких ключевых компонентов.

---

## 🛠 Архитектура проекта

Проект разделен на три основных приложения в директории `apps/`:

1. **[apps/core](file:///home/injurka/my/interview-hypr-assistant/apps/core)** — системный демон (Backend).
   - **Стек:** Bun, TypeScript, Vosk (через `bun:ffi`), OpenAI / Ollama API.
   - **Функционал:** Захват системного аудиопотока, локальное распознавание речи (Vosk), детекция тишины, обращение к внешнему/локальному STT (Whisper) и отправка промптов в LLM.
   - **IPC Транспорт:** 
     - Unix-сокет `/tmp/interview_hypr_ipc.sock` для отправки состояния в GUI.
     - WebSocket-сервер `ws://localhost:8765` для общения с Web/Tauri-интерфейсом.

2. **[apps/gtk](file:///home/injurka/my/interview-hypr-assistant/apps/gtk)** — оверлей/виджет на рабочем столе (OSD).
   - **Стек:** AGS (Aylur's Gtk Shell), Astal, GTK4, TypeScript, SCSS.
   - **Функционал:** Легковесный виджет, отображающий текущий статус прослушивания и распознанный текст прямо на экране.
   - **Интеграция:** Подключается к Unix-сокету демона.

3. **[apps/client](file:///home/injurka/my/interview-hypr-assistant/apps/client)** — панель управления (Web UI & Desktop App).
   - **Стек:** Vue 3 (Vapor Mode), Vite, TypeScript, Pinia, Sass, Tauri v2.
   - **Функционал:** Интерфейс для просмотра логов в реальном времени, истории диалогов и тонкой настройки ассистента.

4. **[apps/whisper](file:///home/injurka/my/interview-hypr-assistant/apps/whisper)** — локальный сервер распознавания речи на базе `whisper.cpp`.
   - **Назначение:** Высокоточный STT.
   - **Инструкции по сборке:** см. [apps/whisper/readme.md](file:///home/injurka/my/interview-hypr-assistant/apps/whisper/readme.md).

---

## 📋 Системные требования

Для запуска и работы проекта вам понадобятся:
- **Операционная система:** Linux (проект использует Unix-сокеты и системные утилиты Linux).
- **Среда выполнения:** [Bun](https://bun.sh/) версии `1.1.30` или выше.
- **Аудио-утилиты:** `parec` и `pactl` (из пакета `pulseaudio-utils` или совместимые с `pipewire-pulse`) для захвата аудио.
- **Для GUI (AGS):** В системе должен быть установлен [Aylur's Gtk Shell (AGS)](https://github.com/Aylur/ags).
- **Для сборки Whisper:** `cmake` и компилятор C/C++.

---

## 🚀 Быстрый старт

### 1. Установка зависимостей монорепозитория
Установите пакеты для всех рабочих пространств из корня проекта:
```bash
bun install
```

### 2. Сборка локального сервера Whisper
Скомпилируйте `whisper-server` (подробности в [readme.md](file:///home/injurka/my/interview-hypr-assistant/apps/whisper/readme.md)):
```bash
cd apps/whisper/whisper.cpp
cmake -B build -DGGML_VULKAN=1 -DCMAKE_BUILD_TYPE=Release
cmake --build build --target whisper-server -j$(nproc)
cd ../../..
```
*Убедитесь, что модель распознавания речи лежит по пути `apps/resources/models/ggml-large-v3-turbo-q5_0.bin`.*

### 3. Конфигурация
Создайте файл конфигурации для демона:
```bash
cp apps/core/config.example.json apps/core/config.json
```
Отредактируйте [apps/core/config.json](file:///home/injurka/my/interview-hypr-assistant/apps/core/config.json), указав ваши API-ключи для LLM (например, OpenAI, Ollama или AIHubMix).

### 4. Запуск

Все основные команды запускаются из корня проекта через [package.json](file:///home/injurka/my/interview-hypr-assistant/package.json):

* **Быстрая сборка и локальный запуск всего стека в Web (Production):**
  Скрипт соберет все приложения и запустит Core, Whisper-сервер и превью Web UI параллельно:
  ```bash
  ./deploy.sh
  # или
  bun run prod
  ```
* **Демон + Whisper-сервер (без Web UI):**
  ```bash
  bun run start
  ```
* **Режим разработки (Core + Web UI):**
  ```bash
  bun run dev:web
  ```
* **Запуск графического оверлея (AGS):**
  ```bash
  cd apps/gtk
  bun run dev
  ```
* **Разработка десктопного Tauri-клиента:**
  ```bash
  bun run dev:tauri
  ```

---

## 🖥 Интеграция в Hyprland / Linux Desktop

Для удобного запуска вы можете использовать приложение напрямую из вашего лаунчера (Rofi / Wofi / Kickoff и др.) или настроить горячую клавишу.

### 1. Запуск через Лаунчер приложений (.desktop)
Файл ярлыка автоматически создан в вашей системе по пути `~/.local/share/applications/interview-hypr-assistant.desktop`.
Теперь приложение **Interview Hypr Assistant** доступно в списке установленных программ. При запуске оно автоматически откроет окно терминала с логами и поднимет все веб-сервисы.

### 2. Настройка горячей клавиши в Hyprland
Добавьте следующую строчку в ваш файл конфигурации `~/.config/hypr/hyprland.conf` для быстрого запуска (например, через эмулятор терминала `kitty`):
```ini
bind = $mainMod SHIFT, I, exec, kitty --title "Interview Hypr Assistant" -e bash -c "cd /home/injurka/my/interview-hypr-assistant && ./deploy.sh"
```
*(Замените `kitty` на ваш любимый эмулятор терминала, если используете другой).*

---

## 🧹 Линтинг и проверка типов
Перед отправкой коммитов обязательно проверяйте проект:
* Запуск линтера с авто-исправлением: `bun run lint`
* Проверка типов: `bun run typecheck`
