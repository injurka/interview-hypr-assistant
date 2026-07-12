import { Gtk } from 'ags/gtk4'
import app from 'ags/gtk4/app'
import Gio from 'gi://Gio'
import GLib from 'gi://GLib'
import { connectToSocket } from '../services/socket'

function getConfigPath() {
  const cwd = GLib.get_current_dir()
  return GLib.build_filenamev([cwd, '../core/config.json'])
}

function loadConfig() {
  const path = getConfigPath()
  const file = Gio.File.new_for_path(path)

  if (!file.query_exists(null)) {
    return {
      llm: { provider: 'openai', apiKey: '', apiUrl: '', model: '' },
    }
  }

  const [, contents] = file.load_contents(null)
  const decoder = new TextDecoder('utf-8')
  try {
    return JSON.parse(decoder.decode(contents))
  }
  catch (e) {
    console.error('Error parsing config', e)
    return { llm: { provider: 'openai', apiKey: '', apiUrl: '', model: '' } }
  }
}

function saveConfig(config: Record<string, unknown>) {
  const path = getConfigPath()
  const file = Gio.File.new_for_path(path)
  const encoder = new TextEncoder()
  const data = encoder.encode(JSON.stringify(config, null, 2))
  file.replace_contents(data, null, false, Gio.FileCreateFlags.NONE, null)
}

export default function Dashboard() {
  const config = loadConfig()

  // --- SETTINGS UI ---
  const providerEntry = <entry text={config.llm?.provider || 'openai'} /> as Gtk.Entry
  const apiKeyEntry = <entry text={config.llm?.apiKey || ''} visibility={false} /> as Gtk.Entry
  const apiUrlEntry = <entry text={config.llm?.apiUrl || ''} /> as Gtk.Entry
  const modelEntry = <entry text={config.llm?.model || ''} /> as Gtk.Entry

  const saveButton = (
    <button
      label="Сохранить настройки"
      cssClasses={['suggested-action']}
      onClicked={() => {
        config.llm = {
          provider: providerEntry.text,
          apiKey: apiKeyEntry.text,
          apiUrl: apiUrlEntry.text,
          model: modelEntry.text,
        }
        saveConfig(config)
        saveButton.label = 'Сохранено!'
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
          saveButton.label = 'Сохранить настройки'
          return GLib.SOURCE_REMOVE
        })
      }}
    />
  ) as Gtk.Button

  const settingsBox = (
    <box orientation={Gtk.Orientation.VERTICAL} spacing={10} marginEnd={20}>
      <label label="Настройки LLM" cssClasses={['title-label']} halign={Gtk.Align.START} />

      <label label="Provider (openai/ollama):" halign={Gtk.Align.START} />
      {providerEntry}

      <label label="API Key:" halign={Gtk.Align.START} />
      {apiKeyEntry}

      <label label="API URL:" halign={Gtk.Align.START} />
      {apiUrlEntry}

      <label label="Model:" halign={Gtk.Align.START} />
      {modelEntry}

      <box marginTop={20}>
        {saveButton}
      </box>
    </box>
  ) as Gtk.Box

  // --- LOGS UI ---
  const logsBox = <box orientation={Gtk.Orientation.VERTICAL} spacing={10} /> as Gtk.Box

  const logsScroll = (
    <scrolledwindow
      hscrollbarPolicy={Gtk.PolicyType.NEVER}
      vscrollbarPolicy={Gtk.PolicyType.AUTOMATIC}
      vexpand={true}
      cssClasses={['logs-scroll']}
    >
      {logsBox}
    </scrolledwindow>
  ) as Gtk.ScrolledWindow

  const addLog = (role: string, text: string) => {
    if (!text)
      return
    const logLabel = (
      <label
        label={`${role}: ${text}`}
        wrap={true}
        halign={Gtk.Align.START}
        cssClasses={['log-entry', `log-${role}`]}
      />
    ) as Gtk.Label
    logsBox.append(logLabel)

    // Auto-scroll to bottom
    GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
      const vadj = logsScroll.get_vadjustment()
      vadj.set_value(vadj.get_upper() - vadj.get_page_size())
      return GLib.SOURCE_REMOVE
    })
  }

  // Hook into the same socket
  connectToSocket((data) => {
    const state = data.state
    if (state === 'thinking' && data.text) {
      addLog('Interviewer', data.text)
    }
    if ((state === 'success' || state === 'error') && data.finalResponse) {
      addLog('Assistant', data.finalResponse)
    }
  })

  const logsSection = (
    <box orientation={Gtk.Orientation.VERTICAL} spacing={10} hexpand={true}>
      <label label="История диалога" cssClasses={['title-label']} halign={Gtk.Align.START} />
      {logsScroll}
    </box>
  ) as Gtk.Box

  // --- MAIN WINDOW ---
  const content = (
    <box orientation={Gtk.Orientation.HORIZONTAL} spacing={20} marginTop={20} marginBottom={20} marginStart={20} marginEnd={20}>
      {settingsBox}
      <box cssClasses={['vertical-separator']} widthRequest={1} vexpand={true} />
      {logsSection}
    </box>
  ) as Gtk.Box

  const window = (
    <window
      name="ok-linux-dashboard"
      title="Interview Assistant Dashboard"
      cssClasses={['DashboardWindow']}
      defaultWidth={800}
      defaultHeight={500}
      application={app}
    >
      {content}
    </window>
  ) as Gtk.Window

  return window
}
