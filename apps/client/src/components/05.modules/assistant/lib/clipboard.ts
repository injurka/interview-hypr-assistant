export function extractImageFromClipboard(e: ClipboardEvent): File | null {
  // Check files first, as it's more direct for files copied from file explorer
  const files = e.clipboardData?.files
  if (files && files.length > 0) {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]!
      const type = file.type.toLowerCase()
      const name = file.name.toLowerCase()

      if (
        type.startsWith('image/')
        || name.endsWith('.png')
        || name.endsWith('.jpg')
        || name.endsWith('.jpeg')
        || name.endsWith('.gif')
        || name.endsWith('.webp')
        || name.endsWith('.svg')
      ) {
        return file
      }
    }
  }

  // Check items (for screenshot/image data pasted from web/clipboard directly)
  const items = e.clipboardData?.items
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!
      const type = item.type.toLowerCase()
      if (type.startsWith('image/')) {
        return item.getAsFile()
      }
    }
  }

  return null
}
