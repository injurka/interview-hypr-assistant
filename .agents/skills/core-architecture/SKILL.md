---
name: core-architecture
description: Правила разработки системного демона в директории apps/core (Bun, Vosk, FFI, LLM, double IPC)
---

# Core Architecture (Bun Daemon)

## Область действия
Эти правила применяются исключительно при создании или редактировании файлов в директории `apps/core/**/*`.

## Технические правила

### 1. Захват аудиопотока и STT (Vosk + PulseAudio/PipeWire)
- Аудиопоток считывается с монитора текущего аудиовыхода (для захвата голоса собеседника/интервьюера) с помощью утилиты `parec`:
  `parec --device=$(pactl get-default-sink).monitor --format=s16le --rate=16000 --channels=1`
  Запуск производится асинхронно через `Bun.spawn`.
- Библиотека `libvosk.so` и языковая модель загружаются из `resources/` с помощью `bun:ffi` (`dlopen`). При работе с указателями (`recPtr`, `modelPtr`, `ptr(buffer)`) требуется максимальная осторожность во избежание `segfault`.

### 2. Взаимодействие с LLM
- Выполняется отправка POST-запроса на совместимый с OpenAI API / Ollama эндпоинт, настроенный в `apps/core/config.json`.
- Модель выполняет роль технического ассистента на собеседовании.
- Промпт строго запрещает модели задавать вопросы или писать лишний текст («воду»). Ответ должен быть сразу по сути, структурированный в Markdown (со списками и сниппетами кода).
- При отправке запроса к LLM подмешивается история диалога (последние 3 хода) из модуля `history.ts`.

### 3. Двойной IPC-транспорт (Unix Socket + WebSockets)
Демон поддерживает два режима трансляции состояния (`initIPC(config.uiMode)`):
- **Native (`uiMode: 'native'`)**: Демон создает Unix-сокет `/tmp/interview_hypr_ipc.sock` и отправляет туда JSON-сообщения, разделенные переводом строки (`\n`), для OSD-виджета на AGS.
- **External (`uiMode: 'external'`)**: Демон запускает WebSocket-сервер на порту `8765`, который позволяет не только транслировать состояние, но и принимать входящие команды от `apps/client`:
  - `{ action: 'new_session' }` — начать новую сессию, сбросив текущую историю.
  - `{ action: 'commit' }` — форсированно отправить накопленный распознанный текст в LLM.
  - `{ action: 'get_sessions' }` — получить список сохраненных сессий.
  - `{ action: 'load_session', sessionId: string }` — загрузить историю конкретной сессии.

### 4. Состояние (Payload)
Все изменения состояния рассылаются через метод `broadcastUiState` в виде JSON с интерфейсом `UIPayload`:
```typescript
interface UIPayload {
  state: 'sleeping' | 'listening' | 'thinking' | 'executing' | 'success' | 'error'
  text?: string // текущий распознанный текст (промежуточный или финальный)
  action?: string
  finalResponse?: string // итоговый markdown-ответ от LLM
}
```

