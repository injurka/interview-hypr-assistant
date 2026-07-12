<script setup lang="ts">
import type { Interaction } from '~/components/04.features/assistant/store/assistant.store'
import { useEventListener, useMutationObserver } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { onMounted, onUnmounted, ref } from 'vue'
import { KitBtn, KitDialog, KitToast, KitPrompt } from '~/components/01.kit'
import { MarkdownContent } from '~/components/02.shared/markdown-content'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'

const store = useAssistantStore()
const { isConnected, isPaused, interactions, sessionsList } = storeToRefs(store)

onMounted(() => store.connect())
onUnmounted(() => store.disconnect())

const scrollContainer = ref<HTMLElement | null>(null)
const showSessionsModal = ref(false)
const showHotkeysModal = ref(false)
const showDeletePrompt = ref(false)
const itemToDelete = ref<string | null>(null)
let isAtBottom = true

const actionFeedback = ref({ show: false, icon: '', text: '' })
let feedbackTimer: ReturnType<typeof setTimeout> | null = null

const collapsedItems = ref(new Set<string>())

function toggleCollapse(id: string) {
  if (collapsedItems.value.has(id)) {
    collapsedItems.value.delete(id)
  } else {
    collapsedItems.value.add(id)
  }
}

function confirmDelete(id: string) {
  itemToDelete.value = id
  showDeletePrompt.value = true
}

function handleConfirmDelete() {
  if (itemToDelete.value) {
    store.removeInteraction(itemToDelete.value)
    itemToDelete.value = null
  }
}

function showFeedback(icon: string, text: string) {
  if (feedbackTimer) clearTimeout(feedbackTimer)
  actionFeedback.value = { show: true, icon, text }
  feedbackTimer = setTimeout(() => {
    actionFeedback.value.show = false
  }, 1200)
}

function handleDotClick(item: Interaction) {
  if (item.state === 'listening') {
    item.state = 'thinking'
    store.forceCommit()
    showFeedback('mdi:check-circle', 'Отправлено на генерацию')
  }
}

useEventListener('keydown', (e: KeyboardEvent) => {
  if (e.shiftKey && e.key.toLowerCase() === 'z') {
    const active = interactions.value.find(i => i.state === 'listening')
    if (active) {
      active.state = 'thinking'
      store.forceCommit()
      showFeedback('mdi:check-circle', 'Отправлено на генерацию')
      e.preventDefault()
    }
  }
  
  if (e.shiftKey && e.key.toLowerCase() === 'x') {
    const nextPaused = !isPaused.value
    store.togglePause()
    showFeedback(nextPaused ? 'mdi:pause-circle' : 'mdi:play-circle', nextPaused ? 'Приостановлено' : 'Возобновлено')
    e.preventDefault()
  }
})

useEventListener(scrollContainer, 'scroll', () => {
  const el = scrollContainer.value
  if (!el)
    return
  isAtBottom = Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 100
})

useMutationObserver(scrollContainer, () => {
  const el = scrollContainer.value
  if (isAtBottom && el) {
    el.scrollTop = el.scrollHeight
  }
}, { childList: true, subtree: true, characterData: true })
</script>

<template>
  <div class="assistant-logs">
    <header class="header">
      <h1>Assistant Logs</h1>
      <div class="header-actions">
        <KitBtn
          variant="outlined"
          color="secondary"
          size="sm"
          prepend-icon="material-symbols:keyboard"
          @click="showHotkeysModal = true"
        >
          Хоткеи
        </KitBtn>
        <KitBtn
          variant="outlined"
          color="secondary"
          size="sm"
          prepend-icon="material-symbols:history"
          @click="showSessionsModal = true; store.fetchSessions()"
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

    <!-- Modal for sessions -->
    <!-- Modal for sessions -->
    <KitDialog v-model:visible="showSessionsModal" title="Последние сессии">
      <div class="sessions-list">
        <div v-if="sessionsList.length === 0" class="empty-sessions">
          Нет доступных сессий
        </div>
        <div
          v-for="session in sessionsList"
          :key="session.session_id"
          class="session-item"
          @click="store.loadSession(session.session_id); showSessionsModal = false"
        >
          <div class="session-info">
            <span class="session-date">{{ new Date(session.started_at).toLocaleString() }}</span>
            <span class="session-count">{{ session.count }} сообщений</span>
          </div>
          <div class="session-id">
            {{ session.session_id }}
          </div>
        </div>
      </div>
    </KitDialog>

    <!-- Modal for hotkeys -->
    <KitDialog v-model:visible="showHotkeysModal" title="Хоткеи">
      <div class="sessions-list">
        <div class="session-item" @click="store.forceCommit(); showFeedback('mdi:check-circle', 'Отправлено на генерацию'); showHotkeysModal = false">
          <div class="session-info">
            <span class="session-date">Остановить и отправить</span>
            <span class="session-count">Shift + Z</span>
          </div>
          <div class="session-id">
            Прерывает прослушивание и отправляет на генерацию
          </div>
        </div>
        <div class="session-item" @click="store.togglePause(); showFeedback(!isPaused ? 'mdi:pause-circle' : 'mdi:play-circle', !isPaused ? 'Приостановлено' : 'Возобновлено'); showHotkeysModal = false">
          <div class="session-info">
            <span class="session-date">Пауза / Возобновить</span>
            <span class="session-count">Shift + X</span>
          </div>
          <div class="session-id">
            Временно приостановить прослушивание и генерацию
          </div>
        </div>
      </div>
    </KitDialog>

    <!-- Visual Feedback Toast -->
    <div v-if="actionFeedback.show" class="feedback-toast-container">
      <KitToast
        :message="{ id: '1', detail: actionFeedback.text, icon: actionFeedback.icon, type: 'info', swipeToClose: false }"
        @remove="actionFeedback.show = false"
      />
    </div>

    <!-- Delete Confirmation Prompt -->
    <KitPrompt
      v-model:visible="showDeletePrompt"
      title="Удаление сообщения"
      description="Вы уверены, что хотите удалить это сообщение?"
      hide-input
      confirm-text="Удалить"
      cancel-text="Отмена"
      @submit="handleConfirmDelete"
    />

    <div ref="scrollContainer" class="logs-container">
      <div v-if="interactions.length === 0" class="empty-state">
        <div class="empty-icon">
          🎧
        </div>
        <p>Waiting for voice commands...</p>
      </div>

      <div v-for="item in interactions" :key="item.id" class="interaction-row">
        <!-- Query Line -->
        <div class="query-line">
          <div class="prompt-col">
            <span
              v-if="item.state === 'listening' || item.state === 'thinking'"
              class="status-dot"
              :class="item.state"
              @click="handleDotClick(item)"
            />
            <span
              v-else-if="item.state === 'success'"
              class="status-icon success"
            >✓</span>
            <span
              v-else-if="item.state === 'error'"
              class="status-icon error"
            >✗</span>
          </div>
          <span
            class="query-text"
            :style="item.state === 'listening' ? 'cursor: pointer' : ''"
            @click="handleDotClick(item)"
          >
            {{ item.request || '...' }}
          </span>
          <div class="interaction-actions">
            <KitBtn
              variant="text"
              color="secondary"
              size="xs"
              :icon="collapsedItems.has(item.id) ? 'material-symbols:expand-more' : 'material-symbols:expand-less'"
              @click="toggleCollapse(item.id)"
              :title="collapsedItems.has(item.id) ? 'Развернуть' : 'Свернуть'"
            />
            <KitBtn
              variant="text"
              color="error"
              size="xs"
              icon="material-symbols:delete-outline"
              @click="confirmDelete(item.id)"
              title="Удалить"
            />
          </div>
        </div>

        <!-- Response Line -->
        <div v-show="!collapsedItems.has(item.id)" v-if="item.response || item.state === 'error'" class="response-line">
          <div v-if="item.state === 'error'" class="error-text">
            ❌ {{ item.response }}
          </div>
          <div v-else class="reply-content">
            <MarkdownContent :content="item.response || ''" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.assistant-logs {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg-primary-color);
  color: var(--fg-primary-color);
}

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

.logs-container {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2rem;
  padding: 2rem 0;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(var(--fg-primary-color-rgb), 0.1);
    border-radius: 3px;
  }
}

.empty-state {
  margin: auto;
  text-align: center;
  color: var(--fg-muted-color);

  .empty-icon {
    font-size: 3rem;
    margin-bottom: 1rem;
    opacity: 0.5;
  }
}

.interaction-row {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 1rem;

  &:not(:first-child) {
    padding-top: 1.5rem;
    border-top: 5px solid var(--border-secondary-color);
  }
}

.query-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--fg-primary-color);
  line-height: 1.5;
  flex-shrink: 0;
  min-height: 32px;
}

.interaction-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  margin-left: auto;
  opacity: 0.2;
  transition: opacity 0.2s;
}

.interaction-row:hover .interaction-actions {
  opacity: 1;
}

.prompt-col {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  flex-shrink: 0;
  user-select: none;
}

.query-text {
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  padding: 6px;
  border-radius: 6px;
  display: inline-block;
}

.status-icon {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  user-select: none;
  height: 8px;

  &.success {
    color: var(--fg-success-color);
  }

  &.error {
    color: var(--fg-error-color);
  }
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  cursor: pointer;
  animation: status-dot-blink 1.2s infinite alternate;

  &.listening {
    background-color: var(--fg-success-color);
    box-shadow: 0 0 6px rgba(var(--fg-success-color-rgb), 0.6);
  }

  &.thinking {
    background-color: var(--fg-warning-color);
    box-shadow: 0 0 6px rgba(var(--fg-warning-color-rgb), 0.6);
  }
}

.response-line {
  padding-left: 1rem;
}

.reply-content {
  font-size: 1rem;
  line-height: 1.6;
  color: var(--fg-secondary-color);
}

.error-text {
  color: var(--fg-error-color);
  font-size: 0.95rem;
  font-weight: 500;
}

@keyframes status-dot-blink {
  from {
    opacity: 0.4;
    transform: scale(0.9);
  }
  to {
    opacity: 1;
    transform: scale(1.1);
  }
}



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
</style>
