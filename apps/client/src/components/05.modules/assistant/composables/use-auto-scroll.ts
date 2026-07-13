import type { Ref } from 'vue'
import { useEventListener, useMutationObserver } from '@vueuse/core'

export function useAutoScroll(scrollContainer: Ref<HTMLElement | null>) {
  let isAtBottom = true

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

  function forceScrollDown() {
    const el = scrollContainer.value
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }

  function lockScrollToBottom(duration = 350) {
    const startTime = performance.now()
    function step(currentTime: number) {
      forceScrollDown()
      if (currentTime - startTime < duration) {
        requestAnimationFrame(step)
      }
    }
    requestAnimationFrame(step)
  }

  return {
    forceScrollDown,
    lockScrollToBottom,
  }
}
