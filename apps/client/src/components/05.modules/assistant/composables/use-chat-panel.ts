import { ref } from 'vue'
import { extractImageFromClipboard } from '../lib/clipboard'

export function useChatPanel(sendCallback: (text: string, image?: string) => boolean) {
  const isChatPanelOpen = ref(false)
  const chatMessage = ref('')
  const chatImage = ref<string | null>(null)

  function toggleChatPanel() {
    isChatPanelOpen.value = !isChatPanelOpen.value
  }

  function handlePaste(e: ClipboardEvent) {
    const file = extractImageFromClipboard(e)
    if (file) {
      e.preventDefault()
      const reader = new FileReader()
      reader.onload = (event) => {
        chatImage.value = event.target?.result as string
      }
      reader.readAsDataURL(file)
    }
  }

  function handleFileUpload(e: Event) {
    const target = e.target as HTMLInputElement
    if (target.files && target.files.length > 0) {
      const file = target.files[0]!
      const reader = new FileReader()

      reader.onload = (event) => {
        chatImage.value = event.target?.result as string
      }

      reader.readAsDataURL(file)
      target.value = ''
    }
  }

  function sendChat() {
    if (!chatMessage.value.trim() && !chatImage.value)
      return
    if (sendCallback(chatMessage.value, chatImage.value || undefined)) {
      chatMessage.value = ''
      chatImage.value = null
    }
  }

  return {
    isChatPanelOpen,
    chatMessage,
    chatImage,
    toggleChatPanel,
    handlePaste,
    handleFileUpload,
    sendChat,
  }
}
