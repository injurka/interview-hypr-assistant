import { Gtk } from 'ags/gtk4'

export function createLabels() {
  const userTextLabel = (
    <label
      class="user-text-label"
      wrap={true}
      maxWidthChars={50}
      xalign={0}
    />
  ) as Gtk.Label

  const actionLabel = (
    <label
      class="action-label dim-text"
      wrap={true}
      maxWidthChars={50}
      xalign={0}
      visible={false}
    />
  ) as Gtk.Label

  const finalResponseLabel = (
    <label
      class="final-response-label"
      wrap={true}
      maxWidthChars={60}
      xalign={0}
      valign={Gtk.Align.START}
      useMarkup={true}
      visible={false}
    />
  ) as Gtk.Label

  return { userTextLabel, actionLabel, finalResponseLabel }
}
