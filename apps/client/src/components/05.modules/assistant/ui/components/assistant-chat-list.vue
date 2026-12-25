<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { KitBtn, KitPrompt } from '~/components/01.kit'
import { MarkdownContent } from '~/components/02.shared/markdown-content'
import { useAssistantStore } from '~/components/04.features/assistant/store/assistant.store'
import { useInteractionsList } from '../../composables/use-interactions'

const props = defineProps<{
  showFeedback: (icon: string, text: string) => void
}>()

const store = useAssistantStore()
const { interactions } = storeToRefs(store)

const {
  collapsedItems,
  showDeletePrompt,
  toggleCollapse,
  confirmDelete,
  handleConfirmDelete,
  handleDotClick,
} = useInteractionsList(store, props.showFeedback)
</script>

<template>
  <div class="logs-container">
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
            :title="item.action || (item.state === 'listening' ? 'Распознавание речи' : 'Генерация ответа')"
            @click="handleDotClick(item)"
          />
          <span v-else-if="item.state === 'success'" class="status-icon success">✓</span>
          <span v-else-if="item.state === 'error'" class="status-icon error">✗</span>
        </div>

        <div class="query-main">
          <div class="query-content-block">
            <span
              v-if="!item.image || (item.image && item.request && item.request !== 'Изображение')"
              class="query-text"
              :style="item.state === 'listening' ? 'cursor: pointer' : ''"
              @click="handleDotClick(item)"
            >
              {{ item.request || '...' }}
            </span>
            <div v-if="item.image" class="query-image-container">
              <img :src="item.image" alt="Изображение" class="query-image">
            </div>
          </div>

          <div class="query-meta-actions">
            <div v-if="item.llm_model" class="interaction-meta">
              <span class="meta-badge" title="LLM Model">{{ item.llm_model }}</span>
              <span v-if="item.tokens_in" class="meta-badge" title="Tokens In/Out">{{ item.tokens_in }} / {{ item.tokens_out }}</span>
            </div>
            <div class="interaction-actions">
              <KitBtn
                variant="text"
                color="secondary"
                size="xs"
                :icon="collapsedItems.has(item.id) ? 'mdi:chevron-down' : 'mdi:chevron-up'"
                :title="collapsedItems.has(item.id) ? 'Развернуть' : 'Свернуть'"
                @click="toggleCollapse(item.id)"
              />
              <KitBtn
                variant="text"
                color="error"
                size="xs"
                icon="mdi:delete-outline"
                title="Удалить"
                @click="confirmDelete(item.id)"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Response Line -->
      <div v-show="!collapsedItems.has(item.id)" v-if="item.response || item.state === 'error'" class="response-line">
        <div v-if="item.state === 'error'" class="error-text">
          ❌ {{ item.response }}
          <KitBtn
            v-if="item.interrupted"
            color="secondary"
            variant="outlined"
            size="sm"
            :disabled="!store.isConnected"
            @click="store.retryInteraction(item)"
          >
            Повторить
          </KitBtn>
        </div>
        <div v-else class="reply-content">
          <MarkdownContent :content="item.response || ''" />
        </div>
      </div>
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
  </div>
</template>

<style scoped lang="scss">
.logs-container {
  display: flex;
  flex-direction: column;
  gap: 2rem;
  padding: 2rem 0;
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
  align-items: flex-start;
  gap: 0.5rem;
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--fg-primary-color);
  line-height: 1.5;
  flex-shrink: 0;
  min-height: 32px;
}

.prompt-col {
  margin-top: 8px;
  height: 20px;
  width: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  user-select: none;
}

.query-main {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  flex: 1;
  min-width: 0;
}

.query-content-block {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: flex-start;
}

.query-text {
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  padding: 6px;
  border-radius: 6px;
  display: inline-block;
  word-wrap: break-word;
  max-width: 100%;
  width: 100%;
}

.query-meta-actions {
  display: flex;
  align-items: center;
  gap: 1rem;
  align-self: flex-end;
}

.interaction-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  opacity: 0.2;
  transition: opacity 0.2s;
}

.interaction-row:hover .interaction-actions {
  opacity: 1;
}

.status-icon {
  height: 20px;
  width: 20px;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  user-select: none;
  border-radius: 6px;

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

  .kit-btn {
    margin-inline-start: 0.5rem;
  }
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

.interaction-meta {
  display: flex;
  gap: 0.5rem;
}

.meta-badge {
  font-size: 0.7rem;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-muted-color);
}

.query-image-container {
  max-width: 320px;
  max-height: 240px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
  margin-top: 0.25rem;

  .query-image {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
}
</style>
