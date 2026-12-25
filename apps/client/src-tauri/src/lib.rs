#[cfg(target_os = "linux")]
mod linux_rendering;
#[cfg(target_os = "windows")]
mod windows_audio;
#[cfg(any(target_os = "linux", target_os = "windows"))]
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  #[cfg(target_os = "windows")]
  let builder = builder
    .manage(windows_audio::CaptureState::default())
    .invoke_handler(tauri::generate_handler![
      windows_audio::start_windows_audio,
      windows_audio::stop_windows_audio
    ])
    .on_page_load(|webview, payload| {
      if webview.label() == "main" && payload.event() == tauri::webview::PageLoadEvent::Started {
        webview.state::<windows_audio::CaptureState>().stop();
      }
    })
    .on_window_event(|window, event| {
      if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
        window.state::<windows_audio::CaptureState>().stop();
      }
    });

  builder
    .setup(|app| {
      #[cfg(target_os = "linux")]
      if let Some(window) = app.get_webview_window("main") {
        window.with_webview(|webview| linux_rendering::configure(&webview.inner()))?;
      }

      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
