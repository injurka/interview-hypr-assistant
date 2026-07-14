#!/bin/bash
# Сборка проекта и запуск всех сервисов локально в режиме Production (Core + Whisper + Web UI)

# Функция для вывода ошибки и ожидания нажатия клавиши перед выходом
fail() {
    echo -e "\n❌ Произошла ошибка. Нажмите Enter для выхода..."
    read -r
    exit 1
}

# Если bun не найден в PATH, попробуем загрузить окружение пользователя
if ! command -v bun &> /dev/null; then
    echo "⚠️ 'bun' не найден в PATH. Попытка загрузить окружение..."
    for file in "$HOME/.bashrc" "$HOME/.zshrc" "$HOME/.profile" "$HOME/.bash_profile"; do
        if [ -f "$file" ]; then
            source "$file" 2>/dev/null || true
        fi
    done
fi

# Дополнительно ищем bun в типичных путях установки (включая nvm, fnm, .bun и .local)
if ! command -v bun &> /dev/null; then
    for path_pattern in "$HOME/.config/nvm/versions/node/*/bin" "$HOME/.bun/bin" "$HOME/.local/bin" "$HOME/.nvm/versions/node/*/bin"; do
        # Раскрываем wildcards
        for dir in $path_pattern; do
            if [ -d "$dir" ] && [ -x "$dir/bun" ]; then
                export PATH="$dir:$PATH"
                echo "✅ Bun найден и добавлен в PATH: $dir"
                break 2
            fi
        done
    done
fi

# Финальная проверка наличия bun перед стартом сборки
if ! command -v bun &> /dev/null; then
    echo "❌ Ошибка: Утилита 'bun' не найдена. Убедитесь, что bun установлен и путь к нему настроен."
    echo "Текущий PATH: $PATH"
    fail
fi

echo "📦 Сборка всех компонентов монорепозитория..."
bun run build || fail

echo "🚀 Запуск сервисов (Backend, STT и Web-превью)..."
bun run --parallel start:core start:stt start:web || fail

