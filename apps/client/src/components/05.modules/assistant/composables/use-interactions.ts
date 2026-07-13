import type { Interaction } from '~/components/04.features/assistant/store/assistant.store'
import { ref } from 'vue'

export function useInteractionsList(store: any, showFeedback: (i: string, t: string) => void) {
  const collapsedItems = ref(new Set<string>())
  const showDeletePrompt = ref(false)
  const itemToDelete = ref<string | null>(null)

  function toggleCollapse(id: string) {
    if (collapsedItems.value.has(id)) {
      collapsedItems.value.delete(id)
    }
    else {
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
      showDeletePrompt.value = false
    }
  }

  function handleDotClick(item: Interaction) {
    if (item.state === 'listening') {
      item.state = 'thinking'
      store.forceCommit()
      showFeedback('mdi:check-circle', 'Отправлено на генерацию')
    }
  }

  return {
    collapsedItems,
    showDeletePrompt,
    itemToDelete,
    toggleCollapse,
    confirmDelete,
    handleConfirmDelete,
    handleDotClick,
  }
}
