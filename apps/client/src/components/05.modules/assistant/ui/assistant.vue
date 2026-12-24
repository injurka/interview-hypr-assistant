<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'
import { useAutoScroll } from '../composables/use-auto-scroll'
import { useFeedback } from '../composables/use-feedback'

import AssistantChatList from './components/assistant-chat-list.vue'
import AssistantChatPanel from './components/assistant-chat-panel.vue'
import AssistantHeader from './components/assistant-header.vue'
import AssistantModals from './components/assistant-modals.vue'

const store = useAssistantStore()
const { isPaused, interactions } = storeToRefs(store)

onMounted(() => store.connect())
onUnmounted(() => store.disconnect())

const showSessionsModal = ref(false)
const showHotkeysModal = ref(false)
const showSettingsModal = ref(false)
const isChatPanelOpen = ref(false)

const { actionFeedback, showFeedback } = useFeedback()
const scrollContainer = ref<HTMLElement | null>(null)
const { lockScrollToBottom } = useAutoScroll(scrollContainer)

watch(isChatPanelOpen, async (isOpen) => {
  if (isOpen) {
    await nextTick()
    lockScrollToBottom(350)
  }
})

function handleSendChat(text: string, image?: string) {
  store.sendUserMessage(text, image)
}

useEventListener('keydown', (e: KeyboardEvent) => {
  // Блокируем хоткеи, если пользователь печатает в поле ввода
  const activeEl = document.activeElement as HTMLElement | null
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)) {
    return
  }

  // Защита от спама и краша при долгом удержании клавиш
  if (e.repeat)
    return

  const key = e.key.toLowerCase()
  const code = e.code

  if (e.shiftKey && (key === 'z' || key === 'я' || code === 'KeyZ')) {
    const active = interactions.value.find(i => i.state === 'listening')
    if (active || (store.capturing && !isPaused.value)) {
      if (active)
        active.state = 'thinking'
      store.forceCommit()
      showFeedback('mdi:check-circle', 'Отправлено на генерацию')
      e.preventDefault()
    }
  }

  if (e.shiftKey && (key === 'x' || key === 'ч' || code === 'KeyX')) {
    const nextPaused = !isPaused.value
    store.togglePause()
    showFeedback(nextPaused ? 'mdi:pause-circle' : 'mdi:play-circle', nextPaused ? 'Приостановлено' : 'Возобновлено')
    e.preventDefault()
  }

  if (e.shiftKey && (key === 'c' || key === 'с' || code === 'KeyC')) {
    isChatPanelOpen.value = !isChatPanelOpen.value
    e.preventDefault()
  }
})
</script>

<template>
  <div class="assistant-logs">
    <AssistantHeader
      @open-hotkeys="showHotkeysModal = true"
      @open-sessions="showSessionsModal = true; store.fetchSessions()"
      @open-settings="showSettingsModal = true"
    />

    <AssistantModals
      v-model:show-sessions-modal="showSessionsModal"
      v-model:show-hotkeys-modal="showHotkeysModal"
      v-model:show-settings-modal="showSettingsModal"
      :action-feedback="actionFeedback"
      :is-paused="isPaused"
      @update:action-feedback-show="actionFeedback.show = $event"
      @force-commit="store.forceCommit(); showFeedback('mdi:check-circle', 'Отправлено на генерацию')"
      @toggle-pause="store.togglePause(); showFeedback(!isPaused ? 'mdi:pause-circle' : 'mdi:play-circle', !isPaused ? 'Приостановлено' : 'Возобновлено')"
      @toggle-chat-panel="isChatPanelOpen = !isChatPanelOpen"
      @settings-saved="showFeedback('mdi:check-circle', 'Настройки скилов сохранены')"
    />

    <div ref="scrollContainer" class="logs-container-wrapper">
      <AssistantChatList
        :show-feedback="showFeedback"
        :is-chat-panel-open="isChatPanelOpen"
      />
    </div>

    <AssistantChatPanel
      v-model:is-open="isChatPanelOpen"
      @send="handleSendChat"
    />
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

.logs-container-wrapper {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(var(--fg-primary-color-rgb), 0.1);
    border-radius: 3px;
  }
}
</style>
