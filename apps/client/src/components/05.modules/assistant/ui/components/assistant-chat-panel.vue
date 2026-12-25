<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { nextTick, ref, watch } from 'vue'
import { KitBtn } from '~/components/01.kit'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'

import { useChatPanel } from '../../composables/use-chat-panel'
import { extractImageFromClipboard } from '../../lib/clipboard'

const props = defineProps<{
  isOpen: boolean
}>()

const emit = defineEmits<{
  (e: 'update:isOpen', value: boolean): void
}>()

const store = useAssistantStore()

const {
  isChatPanelOpen,
  chatMessage,
  chatImage,
  toggleChatPanel,
  handleFileUpload,
  sendChat,
} = useChatPanel(store.sendUserMessage)

watch(() => props.isOpen, (val) => {
  isChatPanelOpen.value = val
})

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const chatToggle = ref<HTMLElement | null>(null)

const MAX_TEXTAREA_HEIGHT = 200

function autoResize() {
  const el = textareaRef.value
  if (!el)
    return
  el.style.height = 'auto'
  const newHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)
  el.style.height = `${newHeight}px`
  el.style.overflowY = el.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden'
}

watch(chatMessage, autoResize, { flush: 'post' })

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.isComposing) {
    e.preventDefault()
    void closeChatPanel()
    return
  }
  if (e.key === 'Enter') {
    if (e.ctrlKey && store.isConnected) {
      // Ctrl+Enter → отправить
      e.preventDefault()
      sendChat()
    }
    // Enter / Shift+Enter → перенос строки (дефолтное поведение textarea)
  }
}

async function closeChatPanel() {
  isChatPanelOpen.value = false
  await nextTick()
  chatToggle.value?.querySelector('button')?.focus()
}

watch(isChatPanelOpen, async (val) => {
  if (val !== props.isOpen) {
    emit('update:isOpen', val)
  }
  if (val) {
    await nextTick()
    textareaRef.value?.focus()
  }
})

const fileInput = ref<HTMLInputElement | null>(null)

// Global paste handler to attach images even when chat panel or textarea is not in focus
useEventListener(window, 'paste', (e: ClipboardEvent) => {
  const file = extractImageFromClipboard(e)
  if (file) {
    // If the user is typing in another input/textarea, ignore to avoid hijacking
    const activeEl = document.activeElement
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
      if (activeEl !== textareaRef.value) {
        return
      }
    }

    e.preventDefault()

    // Automatically open the chat panel if it was closed
    if (!isChatPanelOpen.value) {
      isChatPanelOpen.value = true
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      chatImage.value = event.target?.result as string
    }
    reader.readAsDataURL(file)
  }
})
</script>

<template>
  <div class="chat-composer">
    <transition name="composer">
      <div v-if="isChatPanelOpen" class="central-chat-container">
        <div class="chat-hub-panel">
          <div class="chat-actions-left">
            <input ref="fileInput" type="file" style="display: none" accept="image/*" @change="handleFileUpload">
            <KitBtn class="chat-icon-btn" variant="text" color="secondary" icon="mdi:paperclip" title="Прикрепить" @click="() => fileInput?.click()" />
          </div>

          <div class="chat-input-core">
            <div v-if="chatImage" class="chat-image-preview">
              <img :src="chatImage" alt="preview">
              <KitBtn variant="text" color="error" size="xs" icon="mdi:close" class="remove-image" @click="chatImage = null" />
            </div>
            <textarea
              ref="textareaRef"
              v-model="chatMessage"
              placeholder="Спросите о чем угодно..."
              aria-label="Вопрос"
              rows="1"
              class="chat-textarea"
              @keydown="handleKeydown"
            />
          </div>

          <div class="chat-actions-right">
            <KitBtn
              class="chat-icon-btn"
              color="primary"
              variant="text"
              icon="mdi:send"
              aria-label="Отправить"
              title="Отправить (Ctrl+Enter)"
              :disabled="!store.isConnected || (!chatMessage.trim() && !chatImage)"
              @click="sendChat"
            />
            <KitBtn
              class="chat-icon-btn"
              color="secondary"
              variant="text"
              icon="mdi:chevron-down"
              aria-label="Свернуть поле ввода"
              title="Свернуть (Esc)"
              @click="closeChatPanel"
            />
          </div>
        </div>
      </div>
    </transition>

    <div v-if="!isChatPanelOpen" ref="chatToggle" class="chat-fab-container">
      <KitBtn
        color="secondary"
        size="lg"
        icon="mdi:chat"
        class="chat-fab"
        aria-label="Открыть поле ввода"
        title="Открыть поле ввода (Shift+C)"
        @click="toggleChatPanel"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.chat-composer {
  flex-shrink: 0;
}

.chat-fab-container {
  position: fixed;
  bottom: 2rem;
  right: 2rem;
  z-index: 1000;
}

.chat-fab {
  border-radius: 50%;
  width: 56px;
  height: 56px;
}

.central-chat-container {
  width: min(800px, 100% - 1rem);
  margin: 0 auto;
  padding: 0.5rem 0 max(0.5rem, env(safe-area-inset-bottom));
}

.chat-hub-panel {
  display: flex;
  align-items: flex-end;
  gap: 0.75rem;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: 24px;
  padding: 0.65rem 0.75rem;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.chat-actions-left,
.chat-actions-right {
  display: flex;
  align-items: center;
  justify-content: center;
}

:deep(.chat-icon-btn) {
  width: 36px;
  height: 36px;
  border-radius: 50% !important;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 !important;
}

.chat-input-core {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.25rem 0;
}

.chat-textarea {
  width: 100%;
  background: transparent;
  border: none;
  outline: none;
  color: var(--fg-primary-color);
  font-family: inherit;
  font-size: 1rem;
  resize: none;
  min-height: 24px;
  max-height: 200px;
  height: 24px;
  line-height: 1.5;
  padding: 0;
  overflow: hidden;

  &::placeholder {
    color: var(--fg-muted-color);
  }
}

.chat-image-preview {
  position: relative;
  width: 80px;
  height: 80px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .remove-image {
    position: absolute;
    top: 4px;
    right: 4px;
    background: rgba(0, 0, 0, 0.6);
    color: white;
    border-radius: 50%;
  }
}

.composer-enter-active {
  transition: opacity 0.2s ease-out;
}

.composer-enter-from {
  opacity: 0;
}
</style>
