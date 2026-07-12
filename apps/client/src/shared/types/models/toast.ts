export interface ToastMessage {
  id: string
  detail: string
  type: 'info' | 'success' | 'warn' | 'error'
  swipeToClose?: boolean
  icon?: string
  action?: {
    label: string
    onClick: () => void
  }
}
