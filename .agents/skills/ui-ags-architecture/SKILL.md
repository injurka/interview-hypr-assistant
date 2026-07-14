---
name: ui-ags-architecture
description: Правила разработки графического интерфейса в директории apps/ui на AGS (GTK4 + JSX без React)
---

# UI Architecture (AGS / Astal GTK4)

## Область действия
Эти правила применяются исключительно при создании или изменении файлов в директории `apps/ui/**/*`.

## Технические правила

### 1. Парадигма JSX в AGS (Критически важно)
Здесь используется синтаксис JSX, но **это не React**:
- **Запрещено** использовать хуки (`useState`, `useEffect`, `useRef`).
- JSX-теги (например, `<box>`, `<label>`, `<window>`) возвращают реальные объекты GTK (Gtk.Box, Gtk.Label и т.д.).
- **Управление состоянием:** Изменения UI выполняются путем прямой мутации свойств объектов.
  *Пример правильного обновления:*
  ```typescript
  const myLabel = <label label="Старый текст" /> as Gtk.Label;
  // Позже в коде:
  myLabel.label = "Новый текст";
  myLabel.cssClasses = ["class1", "class2"];
  ```

### 2. Импорты GJS (Gnome JavaScript)
Для работы с сокетами, таймерами и системными API используются биндинги GJS:
- Работа с сетью/файлами/сокетами: `import Gio from "gi://Gio"`
- Таймеры и системные циклы событий: `import GLib from "gi://GLib"` (например, `GLib.timeout_add` для отложенных вызовов/реконнектов).

### 3. Интеграция с Core (Unix Socket)
- Модуль `apps/ui/src/services/socket.ts` подключается к Unix-сокету `/tmp/interview_hypr_ipc.sock` с помощью `Gio.UnixSocketAddress` и `Gio.SocketClient`.
- Чтение данных из сокета происходит асинхронно через метод `read_line_async`. В случае отключения (например, при перезапуске демона) планируется автоматический реконнект через интервалы с помощью `GLib.timeout_add`.
- Полученные сообщения парсятся в JSON (`IPCPayload`) и вызывают коллбек обновления UI.

### 4. Стилизация
- Используется SCSS (`apps/ui/src/assets/style.scss`). Классы применяются через свойство `class="..."` в JSX, а динамически переключаются через присваивание массива в `widget.cssClasses`.
- Селекторы в SCSS обращаются напрямую к названиям виджетов GTK (например, `window.AssistantWindow`).

### 5. Сборка
- Сборка осуществляется бандлером AGS: `ags bundle app.ts dist/interview-hypr-ui.js`.

