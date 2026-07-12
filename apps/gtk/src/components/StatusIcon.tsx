import type { Gtk } from 'ags/gtk4'

export function StatusIcon() {
  return (
    <image
      class="status-icon"
      iconName="audio-input-microphone-symbolic"
      pixelSize={24}
    />
  ) as Gtk.Image
}
