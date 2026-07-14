import Gio from 'gi://Gio'
import GLib from 'gi://GLib'

export interface IPCPayload {
  state: string
  text?: string
  action?: string
  finalResponse?: string
}

export function connectToSocket(onStateUpdate: (data: IPCPayload) => void) {
  const socketAddress = Gio.UnixSocketAddress.new('/tmp/interview_hypr_ipc.sock')
  const client = new Gio.SocketClient()

  function connect() {
    try {
      const connection = client.connect(socketAddress, null)
      const inputStream = new Gio.DataInputStream({
        base_stream: connection.get_input_stream(),
      })

      function readLoop() {
        inputStream.read_line_async(0, null, (stream, result) => {
          try {
            const [line] = stream!.read_line_finish_utf8(result)
            if (line !== null) {
              const data = JSON.parse(line) as IPCPayload
              onStateUpdate(data)
              readLoop()
            }
            else {
              GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                connect()
                return GLib.SOURCE_REMOVE
              })
            }
          }
          catch {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
              connect()
              return GLib.SOURCE_REMOVE
            })
          }
        })
      }
      readLoop()
    }
    catch {
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
        connect()
        return GLib.SOURCE_REMOVE
      })
    }
  }

  connect()
}
