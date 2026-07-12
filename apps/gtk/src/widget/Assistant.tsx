import type { Gdk } from 'ags/gtk4'
import { Astal, Gtk } from 'ags/gtk4'
import app from 'ags/gtk4/app'
import { createLabels } from '../components/Labels'
import { StatusIcon } from '../components/StatusIcon'
import { connectToSocket } from '../services/socket'

function parseMarkdownToPango(text: string): string {
  if (!text)
    return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/`(.*?)`/g, '<tt>$1</tt>')
}

export default function Assistant(gdkmonitor: Gdk.Monitor) {
  const { BOTTOM } = Astal.WindowAnchor

  const statusIcon = StatusIcon()
  const { userTextLabel, actionLabel, finalResponseLabel } = createLabels()

  const textBox = (
    <box
      orientation={Gtk.Orientation.VERTICAL}
      valign={Gtk.Align.CENTER}
      spacing={6}
    >
      {userTextLabel}
      {actionLabel}
      {finalResponseLabel}
    </box>
  ) as Gtk.Box

  const assistantBox = (
    <box
      class="assistant-box sleeping"
      halign={Gtk.Align.CENTER}
      valign={Gtk.Align.CENTER}
      spacing={16}
    >
      {statusIcon}
      {textBox}
    </box>
  ) as Gtk.Box

  const clickToCloseButton = (
    <button
      class="click-to-close-btn"
      onClicked={() => {
        // eslint-disable-next-line ts/no-use-before-define
        osdWindow.visible = false
      }}
    >
      {assistantBox}
    </button>
  ) as Gtk.Button

  const osdWindow = (
    <window
      name="ok-linux-osd"
      class="AssistantWindow"
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.OVERLAY}
      anchor={BOTTOM}
      marginBottom={40}
      application={app}
      visible={false}
    >
      {clickToCloseButton}
    </window>
  ) as Gtk.Window

  connectToSocket((data) => {
    const state = data.state
    const text = data.text !== undefined ? data.text : userTextLabel.label
    const action = data.action || ''
    const finalResponse = data.finalResponse || ''

    osdWindow.visible = (state !== 'sleeping')
    assistantBox.cssClasses = ['assistant-box', state]
    userTextLabel.label = text

    if (state === 'executing' || state === 'thinking') {
      if (action) {
        actionLabel.label = action
        actionLabel.visible = true
      }
    }
    else {
      actionLabel.visible = false
    }

    if (finalResponse && (state === 'success' || state === 'error')) {
      finalResponseLabel.label = parseMarkdownToPango(finalResponse)
      finalResponseLabel.visible = true
    }
    else {
      finalResponseLabel.visible = false
    }

    let iconName = 'audio-input-microphone-symbolic'
    if (state === 'thinking')
      iconName = 'process-working-symbolic'
    else if (state === 'executing')
      iconName = 'utilities-terminal-symbolic'
    else if (state === 'success')
      iconName = 'emblem-ok-symbolic'
    else if (state === 'error')
      iconName = 'dialog-error-symbolic'

    statusIcon.iconName = iconName
  })

  return osdWindow
}
