use std::{
    slice,
    sync::{mpsc, Mutex},
    thread,
    time::Duration,
};

use tauri::{
    ipc::{Channel, InvokeResponseBody},
    State, WebviewWindow,
};
use windows::Win32::{
    Media::Audio::{
        eMultimedia, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, AUDCLNT_STREAMFLAGS_LOOPBACK,
        AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, WAVEFORMATEX, WAVE_FORMAT_PCM,
    },
    System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    },
};

const SAMPLE_RATE: u32 = 16_000;
const BYTES_PER_FRAME: u16 = 2;
const POLL_INTERVAL: Duration = Duration::from_millis(20);

struct Capture {
    id: u32,
    // Dropping the sender wakes the capture thread and stops the stream.
    _stop: mpsc::Sender<()>,
}

#[derive(Default)]
pub(crate) struct CaptureState(Mutex<Option<Capture>>);

impl CaptureState {
    pub(crate) fn stop(&self) {
        self.0.lock().unwrap().take();
    }
}

#[tauri::command]
pub(crate) fn start_windows_audio(
    webview: WebviewWindow,
    state: State<'_, CaptureState>,
    channel: Channel,
) -> Result<(), String> {
    if webview.label() != "main" {
        return Err("Захват звука доступен в главном окне.".into());
    }
    let id = channel.id();
    let mut capture = state.0.lock().unwrap();
    let (stop, receiver) = mpsc::channel();
    thread::Builder::new()
        .name("wasapi-loopback".into())
        .spawn(move || {
            if let Err(error) = record(&receiver, &channel) {
                let message = format!("Не удалось захватить системный звук Windows: {error}");
                let _ = channel.send(InvokeResponseBody::Json(
                    serde_json::json!({ "error": message }).to_string(),
                ));
            }
        })
        .map_err(|error| error.to_string())?;
    *capture = Some(Capture { id, _stop: stop });
    Ok(())
}

#[tauri::command]
pub(crate) fn stop_windows_audio(state: State<'_, CaptureState>, capture_id: u32) {
    let mut capture = state.0.lock().unwrap();
    if capture
        .as_ref()
        .is_some_and(|active| active.id == capture_id)
    {
        capture.take();
    }
}

struct ComApartment;

impl Drop for ComApartment {
    fn drop(&mut self) {
        // The apartment is released on the same thread, after the WASAPI interfaces.
        unsafe { CoUninitialize() };
    }
}

fn record(stop: &mpsc::Receiver<()>, channel: &Channel) -> windows::core::Result<()> {
    // All COM objects and packet buffers stay on this worker thread.
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        let _apartment = ComApartment;
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let output = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        let audio: IAudioClient = output.Activate(CLSCTX_ALL, None)?;

        let format = WAVEFORMATEX {
            wFormatTag: WAVE_FORMAT_PCM as u16,
            nChannels: 1,
            nSamplesPerSec: SAMPLE_RATE,
            nAvgBytesPerSec: SAMPLE_RATE * u32::from(BYTES_PER_FRAME),
            nBlockAlign: BYTES_PER_FRAME,
            wBitsPerSample: 16,
            cbSize: 0,
        };
        audio.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK
                | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
            1_000_000, // 100 ms in 100 ns units.
            0,
            &format,
            None,
        )?;
        let input: IAudioCaptureClient = audio.GetService()?;
        audio.Start()?;
        let result = forward_packets(&input, stop, channel);
        let _ = audio.Stop();
        result
    }
}

fn forward_packets(
    input: &IAudioCaptureClient,
    stop: &mpsc::Receiver<()>,
    channel: &Channel,
) -> windows::core::Result<()> {
    while stop.recv_timeout(POLL_INTERVAL) == Err(mpsc::RecvTimeoutError::Timeout) {
        let mut pcm = Vec::new();
        // WASAPI owns each packet until ReleaseBuffer, so copy it before sending.
        unsafe {
            while input.GetNextPacketSize()? > 0 {
                let mut data = std::ptr::null_mut();
                let mut frames = 0;
                let mut flags = 0;
                input.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let bytes = frames as usize * usize::from(BYTES_PER_FRAME);
                if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null() {
                    pcm.resize(pcm.len() + bytes, 0);
                } else {
                    pcm.extend_from_slice(slice::from_raw_parts(data, bytes));
                }
                input.ReleaseBuffer(frames)?;
            }
        }
        if !pcm.is_empty() && channel.send(InvokeResponseBody::Raw(pcm)).is_err() {
            break;
        }
    }
    Ok(())
}
