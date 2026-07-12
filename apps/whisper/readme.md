# Клонируем репозиторий
git clone https://github.com/ggerganov/whisper.cpp.git
cd whisper.cpp

# Собираем сервер
cmake -B build -DGGML_VULKAN=1 -DCMAKE_BUILD_TYPE=Release
cmake --build build --target whisper-server -j$(nproc)

# Запускаем его в фоне с вашей скачанной моделью (например, turbo)
./build/bin/whisper-server -m /home/injurka/my/interview-hypr-assistant/apps/resources/models/ggml-large-v3-turbo-q5_0.bin -l ru --port 8080

```json
  "stt": {
    "provider": "openai",
    "apiKey": "sk-local",
    "apiUrl": "http://127.0.0.1:8080/inference",
    "model": "ggml-large-v3-turbo-q5_0"
  }
```
