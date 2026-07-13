import type { FeedbackState } from '../types'
import { ref } from 'vue'

export function useFeedback() {
  const actionFeedback = ref<FeedbackState>({ show: false, icon: '', text: '' })
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null

  function showFeedback(icon: string, text: string) {
    if (feedbackTimer)
      clearTimeout(feedbackTimer)
    actionFeedback.value = { show: true, icon, text }
    feedbackTimer = setTimeout(() => {
      actionFeedback.value.show = false
    }, 1200)
  }

  return { actionFeedback, showFeedback }
}
