<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { KitBtn, KitDropdown } from '~/components/01.kit'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'

const emit = defineEmits<{
  (e: 'openHotkeys'): void
  (e: 'openSessions'): void
  (e: 'openSettings'): void
}>()

const store = useAssistantStore()
const { isConnected, isPaused, skillsProfile } = storeToRefs(store)

const profileLabels: Record<string, string> = {
  react: 'React Frontend',
  vue: 'Vue Frontend',
  frontend: 'Frontend Global',
  node: 'Node.js Backend',
  fullstack: 'Fullstack JS',
  custom: 'Кастомный',
}

const activeProfileLabel = computed(() => {
  return profileLabels[skillsProfile.value] || skillsProfile.value || 'Frontend Global'
})
</script>

<template>
  <header class="header">
    <div class="header-left">
      <h1>Assistant Logs</h1>
      <div v-if="isConnected" class="active-profile">
        <span class="profile-dot" />
        <span class="profile-value">{{ activeProfileLabel }}</span>
      </div>
    </div>
    <div class="header-actions">
      <span v-if="store.captureError" role="alert">{{ store.captureError }}</span>
      <KitBtn v-if="isConnected && store.browserAudio" size="sm" :disabled="store.capturePending" @click="store.toggleCapture">
        {{ store.capturing ? "Остановить звук" : "Захватить звук" }}
      </KitBtn>
      <div class="status" :class="{ connected: isConnected && !isPaused, paused: isPaused }">
        <span class="indicator" />
        {{ isPaused ? 'Paused' : (isConnected ? 'Connected' : 'Disconnected') }}
      </div>

      <KitDropdown placement="bottom-end" width="180px">
        <template #activator>
          <KitBtn
            variant="outlined"
            color="secondary"
            size="sm"
            icon="mdi:dots-vertical"
            title="Меню"
          />
        </template>

        <button class="dropdown-item" @click="emit('openSettings')">
          <Icon icon="mdi:cog-outline" class="item-icon" />
          <span>Настройки</span>
        </button>
        <button class="dropdown-item" @click="emit('openHotkeys')">
          <Icon icon="mdi:keyboard-outline" class="item-icon" />
          <span>Хоткеи</span>
        </button>
        <button class="dropdown-item" @click="emit('openSessions')">
          <Icon icon="mdi:history" class="item-icon" />
          <span>Сессии</span>
        </button>
        <button class="dropdown-item" @click="store.startNewSession">
          <Icon icon="mdi:plus" class="item-icon" />
          <span>Новая сессия</span>
        </button>
      </KitDropdown>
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

.header-left {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}

.active-profile {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
  background: rgba(var(--fg-accent-color-rgb, 201, 117, 222), 0.08);
  border: 1px solid rgba(var(--fg-accent-color-rgb, 201, 117, 222), 0.2);
  padding: 0.25rem 0.6rem;
  border-radius: 6px;

  .profile-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background-color: var(--fg-accent-color);
  }

  .profile-value {
    color: var(--fg-primary-color);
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

.dropdown-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: none;
  background: transparent;
  color: var(--fg-primary-color);
  font-family: inherit;
  font-size: 0.875rem;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition:
    background-color 0.2s,
    color 0.2s;

  &:hover {
    background-color: var(--bg-hover-color);
  }

  .item-icon {
    font-size: 1.2rem;
    color: var(--fg-muted-color);
  }
}
</style>
