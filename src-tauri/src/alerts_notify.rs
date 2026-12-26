//! Notificaciones OS con error real (el plugin traga el Result de show).
//!
//! En macOS `tauri dev` (binario sin .app) notify-rust usa `com.apple.Terminal`,
//! que a menudo **no aparece** en Ajustes → Notificaciones. Fallback: `osascript`.
//! En Windows: toast vía notify-rust sin sonido macOS.

use notify_rust::Notification;

/// Fuera del hilo principal: `show()` espera hasta 2 s la confirmación del sistema.
#[tauri::command]
pub async fn alerts_send_os_notification(title: String, body: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || send_os_notification(title, body))
        .await
        .map_err(|e| e.to_string())?
}

fn send_os_notification(title: String, body: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        if cfg!(debug_assertions) {
            // Dev: sin bundle firmado. osascript sí pinta banner.
            return send_via_osascript(&title, &body);
        }
        let _ = notify_rust::set_application("app.maspeso.desktop");
    }

    let mut n = Notification::new();
    n.summary(&title).body(&body);

    #[cfg(target_os = "macos")]
    {
        n.sound_name("Glass");
    }

    n.show().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
fn send_via_osascript(title: &str, body: &str) -> Result<(), String> {
    let title = escape_applescript(title);
    let body = escape_applescript(body);
    let script =
        format!(r#"display notification "{body}" with title "{title}" sound name "Glass""#);
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(&script)
        .output()
        .map_err(|e| format!("osascript: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let err = String::from_utf8_lossy(&output.stderr);
        Err(if err.trim().is_empty() {
            format!("osascript falló ({})", output.status)
        } else {
            err.trim().to_string()
        })
    }
}

#[cfg(target_os = "macos")]
fn escape_applescript(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}
