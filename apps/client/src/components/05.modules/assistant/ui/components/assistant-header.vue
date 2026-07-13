<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { KitBtn } from '~/components/01.kit'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'

const emit = defineEmits<{
  (e: 'openHotkeys'): void
  (e: 'openSessions'): void
}>()

const store = useAssistantStore()
const { isConnected, isPaused } = storeToRefs(store)
</script>

<template>
  <header class="header">
    <h1>Assistant Logs</h1>
    <div class="header-actions">
      <KitBtn
        variant="outlined"
        color="secondary"
        size="sm"
        prepend-icon="material-symbols:keyboard"
        @click="emit('openHotkeys')"
      >
        Хоткеи
      </KitBtn>
      <KitBtn
        variant="outlined"
        color="secondary"
        size="sm"
        prepend-icon="material-symbols:history"
        @click="emit('openSessions')"
      >
        Сессии
      </KitBtn>
      <KitBtn
        variant="outlined"
        color="secondary"
        size="sm"
        prepend-icon="material-symbols:add"
        @click="store.startNewSession"
      >
        Новая сессия
      </KitBtn>
      <div class="status" :class="{ connected: isConnected && !isPaused, paused: isPaused }">
        <span class="indicator" />
        {{ isPaused ? 'Paused' : (isConnected ? 'Connected' : 'Disconnected') }}
      </div>
    </div>
  </header>
</template>

<style scoped lang="scss">
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem;
  background: rgba(var(--fg-primary-color-rgb), 0.02);
  border-bottom: 1px solid var(--border-secondary-color);

  h1 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 600;
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}

.status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--fg-muted-color);

  .indicator {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--fg-error-color);
    box-shadow: 0 0 8px rgba(var(--fg-error-color-rgb), 0.4);
  }

  &.connected {
    color: var(--fg-success-color);
    .indicator {
      background: var(--fg-success-color);
      box-shadow: 0 0 8px rgba(var(--fg-success-color-rgb), 0.4);
    }
  }

  &.paused {
    color: var(--fg-warning-color);
    .indicator {
      background: var(--fg-warning-color);
      box-shadow: 0 0 8px rgba(var(--fg-warning-color-rgb), 0.4);
    }
  }
}
</style>
