<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { ref, watch } from 'vue'
import { KitBtn, KitDialog, KitSelect, KitToast } from '~/components/01.kit'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'

const props = defineProps<{
  showSessionsModal: boolean
  showHotkeysModal: boolean
  showSettingsModal: boolean
  actionFeedback: { show: boolean, icon: string, text: string }
  isPaused: boolean
}>()

const emit = defineEmits<{
  (e: 'update:showSessionsModal', val: boolean): void
  (e: 'update:showHotkeysModal', val: boolean): void
  (e: 'update:showSettingsModal', val: boolean): void
  (e: 'update:actionFeedbackShow', val: boolean): void
  (e: 'forceCommit'): void
  (e: 'togglePause'): void
  (e: 'toggleChatPanel'): void
  (e: 'settingsSaved'): void
}>()

const store = useAssistantStore()
const { sessionsList, skillsProfile, customPrompt } = storeToRefs(store)

const selectedProfile = ref(skillsProfile.value)
const customPromptText = ref(customPrompt.value)

const profileOptions = [
  { label: 'React Frontend', value: 'react' },
  { label: 'Vue Frontend', value: 'vue' },
  { label: 'Frontend Global', value: 'frontend' },
  { label: 'Node.js Backend', value: 'node' },
  { label: 'Fullstack JS', value: 'fullstack' },
  { label: 'Кастомный промпт', value: 'custom' },
]

// Keep refs in sync when store values load
watch(skillsProfile, (val) => {
  selectedProfile.value = val
})
watch(customPrompt, (val) => {
  customPromptText.value = val
})

// Also sync when modal is opened to ensure fresh data
watch(() => props.showSettingsModal, (isOpen) => {
  if (isOpen) {
    selectedProfile.value = skillsProfile.value
    customPromptText.value = customPrompt.value
  }
})

function saveSettings() {
  store.updateConfig(selectedProfile.value, customPromptText.value)
  emit('update:showSettingsModal', false)
  emit('settingsSaved')
}
</script>

<template>
  <div>
    <!-- Modal for sessions -->
    <KitDialog
      :visible="showSessionsModal"
      title="Последние сессии"
      @update:visible="emit('update:showSessionsModal', $event)"
    >
      <div class="sessions-list">
        <div v-if="sessionsList.length === 0" class="empty-sessions">
          Нет доступных сессий
        </div>
        <div
          v-for="session in sessionsList"
          :key="session.session_id"
          class="session-item"
          @click="store.loadSession(session.session_id); emit('update:showSessionsModal', false)"
        >
          <div class="session-info">
            <span class="session-date">{{ new Date(session.started_at).toLocaleString() }}</span>
            <span class="session-count">{{ session.count }} сообщений</span>
          </div>
          <div class="session-id-row">
            <div class="session-id">
              {{ session.session_id }}
            </div>
            <KitBtn
              variant="text"
              color="error"
              size="xs"
              icon="material-symbols:delete-outline"
              title="Удалить чат"
              @click.stop="store.deleteSession(session.session_id)"
            />
          </div>
        </div>
      </div>
    </KitDialog>

    <!-- Modal for hotkeys -->
    <KitDialog
      :visible="showHotkeysModal"
      title="Хоткеи"
      @update:visible="emit('update:showHotkeysModal', $event)"
    >
      <div class="sessions-list">
        <div class="session-item" @click="emit('forceCommit'); emit('update:showHotkeysModal', false)">
          <div class="session-info">
            <span class="session-date">Остановить и отправить</span>
            <span class="session-count">Shift + Z</span>
          </div>
          <div class="session-id">
            Прерывает прослушивание и отправляет на генерацию
          </div>
        </div>
        <div class="session-item" @click="emit('togglePause'); emit('update:showHotkeysModal', false)">
          <div class="session-info">
            <span class="session-date">Пауза / Возобновить</span>
            <span class="session-count">Shift + X</span>
          </div>
          <div class="session-id">
            Временно приостановить прослушивание и генерацию
          </div>
        </div>
        <div class="session-item" @click="emit('toggleChatPanel'); emit('update:showHotkeysModal', false)">
          <div class="session-info">
            <span class="session-date">Открыть/Скрыть Чат</span>
            <span class="session-count">Shift + C</span>
          </div>
          <div class="session-id">
            Включить или скрыть панель чата
          </div>
        </div>
      </div>
    </KitDialog>

    <!-- Modal for settings -->
    <KitDialog
      :visible="showSettingsModal"
      :minimizable="false"
      title="Настройки ассистента (Скилы)"
      @update:visible="emit('update:showSettingsModal', $event)"
    >
      <div class="settings-content">
        <div class="form-group">
          <KitSelect
            v-model="selectedProfile"
            :options="profileOptions"
            size="sm"
          />
        </div>

        <div v-if="selectedProfile === 'custom'" class="form-group custom-prompt-group">
          <textarea
            v-model="customPromptText"
            class="custom-textarea"
            placeholder="Введите ваши инструкции для ассистента..."
          />
        </div>

        <div class="settings-actions">
          <KitBtn
            variant="tonal"
            color="primary"
            size="sm"
            @click="saveSettings"
          >
            Сохранить
          </KitBtn>
        </div>
      </div>
    </KitDialog>

    <!-- Visual Feedback Toast -->
    <Transition name="toast-fade">
      <div v-if="actionFeedback.show" class="feedback-toast-container">
        <KitToast
          :message="{ id: '1', detail: actionFeedback.text, icon: actionFeedback.icon, type: 'info', swipeToClose: false }"
          @remove="emit('update:actionFeedbackShow', false)"
        />
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.sessions-list {
  padding: 1rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.session-item {
  padding: 1rem;
  border-radius: 8px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    border-color: var(--fg-primary-color);
    background: rgba(var(--fg-primary-color-rgb), 0.05);
  }
}

.session-info {
  display: flex;
  justify-content: space-between;
  margin-bottom: 0.5rem;
}

.session-date {
  font-weight: 600;
  color: var(--fg-primary-color);
}

.session-count {
  font-size: 0.85rem;
  color: var(--fg-muted-color);
}

.session-id {
  font-size: 0.8rem;
  color: var(--fg-muted-color);
}

.empty-sessions {
  text-align: center;
  padding: 2rem;
  color: var(--fg-muted-color);
}

.session-id-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.settings-content {
  padding: 0.5rem 0;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-width: 320px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.custom-textarea {
  width: 100%;
  min-height: 120px;
  max-height: 250px;
  padding: 0.75rem;
  border-radius: 6px;
  background-color: var(--bg-primary-color);
  color: var(--fg-primary-color);
  border: 1px solid var(--border-primary-color);
  font-family: inherit;
  font-size: 0.875rem;
  resize: vertical;
  outline: none;
  transition: border-color 0.2s;

  &:focus {
    border-color: var(--fg-accent-color);
  }
}

.settings-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.5rem;
}

.feedback-toast-container {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 2000;
  pointer-events: none;

  :deep(.kit-toast-item) {
    margin: 0;
    pointer-events: all;
  }
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, calc(-50% + 20px));
}
</style>
