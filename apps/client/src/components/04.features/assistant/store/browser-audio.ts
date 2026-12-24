import { ref } from 'vue'

export function useBrowserAudio(send: (data: ArrayBuffer) => void) {
  const captureError = ref('')
  const capturing = ref(false)
  const pending = ref(false)
  let stream: MediaStream | undefined
  let context: AudioContext | undefined
  let processor: AudioWorkletNode | undefined
  let generation = 0

  function stop() {
    generation++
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

  async function toggleCapture() {
    if (capturing.value)
      return stop()
    if (pending.value)
      return
    captureError.value = ''
    pending.value = true
    const token = generation
    try {
      const selected = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
      if (token !== generation) {
        selected.getTracks().forEach(track => track.stop())
        return
      }
      stream = selected
      if (!stream.getAudioTracks().length)
        throw new Error('Выберите весь экран или вкладку и включите передачу звука.')
      for (const track of stream.getTracks()) {
        track.onended = stop
        if (track.kind === 'video')
          track.enabled = false
      }
      const ctx = new AudioContext({ sampleRate: 16000 })
      context = ctx
      await ctx.resume()
      await ctx.audioWorklet.addModule('/speech-processor.js')
      if (token !== generation)
        return
      processor = new AudioWorkletNode(ctx, 'speech', { channelCount: 1, channelCountMode: 'explicit' })
      processor.port.onmessage = event => send(event.data)
      ctx.createMediaStreamSource(stream).connect(processor).connect(ctx.destination)
      capturing.value = true
    }
    catch (error) {
      stop()
      if (!(error instanceof DOMException && error.name === 'NotAllowedError'))
        captureError.value = String(error)
    }
    finally {
      pending.value = false
    }
  }

  return { captureError, capturing, pending, toggleCapture, stop, reset: () => processor?.port.postMessage('reset'), commit: () => processor?.port.postMessage('commit') }
}
