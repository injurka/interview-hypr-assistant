import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { ref } from 'vue'

export function useBrowserAudio(send: (data: ArrayBuffer) => void) {
  const captureError = ref('')
  const capturing = ref(false)
  const pending = ref(false)
  const windowsDesktop = isTauri() && /Windows/.test(navigator.userAgent)
  let stream: MediaStream | undefined
  let context: AudioContext | undefined
  let processor: AudioWorkletNode | undefined
  let stopWindowsAudio: (() => void) | undefined
  let generation = 0

  function stop() {
    generation++
    stopWindowsAudio?.()
    stopWindowsAudio = undefined
    if (processor)
      processor.port.onmessage = null
    processor?.disconnect()
    processor = undefined
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
    void context?.close()
    context = undefined
    capturing.value = false
  }

  async function startWindowsAudio(node: AudioWorkletNode, token: number) {
    const channel = new Channel<ArrayBuffer | { error: string }>((message) => {
      if (token !== generation)
        return
      if (message instanceof ArrayBuffer) {
        node.port.postMessage(message, [message])
      }
      else {
        captureError.value = message.error
        stop()
      }
    })
    const started = invoke('start_windows_audio', { channel })
    stopWindowsAudio = () => {
      channel.onmessage = () => {}
      void started.then(
        () => invoke('stop_windows_audio', { captureId: channel.id }).catch(console.error),
        () => {},
      )
    }
    await started
  }

  async function toggleCapture() {
    if (capturing.value)
      return stop()
    if (pending.value)
      return
    captureError.value = ''
    pending.value = true
    const token = generation
    try {
      if (!windowsDesktop) {
        const selected = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
        if (token !== generation) {
          selected.getTracks().forEach(track => track.stop())
          return
        }
        stream = selected
        if (!selected.getAudioTracks().length)
          throw new Error('Выберите весь экран или вкладку и включите передачу звука.')
        for (const track of selected.getTracks()) {
          track.onended = stop
          if (track.kind === 'video')
            track.enabled = false
        }
      }
      const ctx = new AudioContext({ sampleRate: 16000 })
      context = ctx
      await ctx.resume()
      await ctx.audioWorklet.addModule('/speech-processor.js')
      if (token !== generation)
        return
      processor = new AudioWorkletNode(ctx, 'speech', {
        numberOfInputs: windowsDesktop ? 0 : 1,
        channelCount: 1,
        channelCountMode: 'explicit',
      })
      processor.port.onmessage = event => send(event.data)
      processor.connect(ctx.destination)
      if (stream)
        ctx.createMediaStreamSource(stream).connect(processor)
      if (windowsDesktop)
        await startWindowsAudio(processor, token)
      if (token === generation)
        capturing.value = true
    }
    catch (error) {
      if (token === generation) {
        stop()
        if (!(error instanceof DOMException && error.name === 'NotAllowedError'))
          captureError.value = String(error)
      }
    }
    finally {
      pending.value = false
    }
  }

  return { captureError, capturing, pending, toggleCapture, stop, reset: () => processor?.port.postMessage('reset'), commit: () => processor?.port.postMessage('commit') }
}
