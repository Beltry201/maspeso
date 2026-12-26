//! Correo IMAP + llavero.
//!
//! Regla: aquí nada corre en el hilo principal. Un `#[tauri::command] fn` síncrono
//! se ejecuta en el hilo de la ventana, y red/llavero ahí congelan la app entera.
//! Por eso los comandos son `async` y el trabajo bloqueante va en `run_blocking`.

use imap::types::Fetch;
use imap::{Client, Session};
use mailparse::*;
use native_tls::{TlsConnector, TlsStream};
use serde::Serialize;
use std::collections::BTreeSet;
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;
use tauri::ipc::Channel;

type ImapSession = Session<TlsStream<TcpStream>>;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// Por lectura/escritura del socket, no por sync completo.
const IO_TIMEOUT: Duration = Duration::from_secs(30);
/// UIDs revisados por lote. Cada lote guarda su avance en el front.
const SCAN_BATCH: usize = 200;
/// Cuerpos por FETCH.
const BODY_BATCH: usize = 20;
/// Tope por correo: el texto va antes que los adjuntos, no hace falta bajarlos.
const MAX_BODY_BYTES: usize = 512 * 1024;

#[derive(Serialize, Clone, Debug)]
pub struct FetchedEmail {
    pub uid: u32,
    pub message_id: String,
    pub from: String,
    pub subject: String,
    pub received_at: String,
    pub body_text: String,
}

/// Un tramo del buzón ya revisado. `max_uid` se puede guardar como avance.
#[derive(Serialize, Clone, Debug)]
pub struct ImapBatch {
    pub messages: Vec<FetchedEmail>,
    pub max_uid: u32,
    pub scanned: usize,
}

#[derive(Serialize)]
pub struct ImapSyncSummary {
    pub scanned: usize,
}

#[derive(Serialize)]
pub struct ImapFetchResult {
    pub messages: Vec<FetchedEmail>,
}

async fn run_blocking<T, F>(work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

fn keyring_entry(mailbox_id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("maspeso-email", mailbox_id).map_err(|e| e.to_string())
}

fn mailbox_password(mailbox_id: &str) -> Result<String, String> {
    keyring_entry(mailbox_id)?
        .get_password()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn email_store_secret(mailbox_id: String, password: String) -> Result<(), String> {
    run_blocking(move || {
        keyring_entry(&mailbox_id)?
            .set_password(&password)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn email_delete_secret(mailbox_id: String) -> Result<(), String> {
    run_blocking(
        move || match keyring_entry(&mailbox_id)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        },
    )
    .await
}

#[tauri::command]
pub async fn email_has_secret(mailbox_id: String) -> Result<bool, String> {
    run_blocking(move || match keyring_entry(&mailbox_id)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(e.to_string()),
    })
    .await
}

#[tauri::command]
pub async fn email_test_imap(
    imap_host: String,
    imap_port: u16,
    imap_user: String,
    password: String,
    folder: String,
) -> Result<(), String> {
    run_blocking(move || {
        let mut session = imap_session(&imap_host, imap_port, &imap_user, &password)?;
        session.examine(&folder).map_err(|e| e.to_string())?;
        session.logout().ok();
        Ok(())
    })
    .await
}

/// Revisa los correos nuevos por lotes y manda cada lote por `on_batch`.
/// Solo baja el cuerpo de los que mencionan alguno de `keywords` (bancos).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn email_sync_imap(
    imap_host: String,
    imap_port: u16,
    imap_user: String,
    mailbox_id: String,
    folder: String,
    last_uid: Option<u32>,
    keywords: Vec<String>,
    on_batch: Channel<ImapBatch>,
) -> Result<ImapSyncSummary, String> {
    run_blocking(move || {
        let password = mailbox_password(&mailbox_id)?;
        let mut session = imap_session(&imap_host, imap_port, &imap_user, &password)?;
        let scanned = scan_mailbox(&mut session, &folder, last_uid, &keywords, |batch| {
            on_batch.send(batch).map_err(|e| e.to_string())
        })?;
        session.logout().ok();
        Ok(ImapSyncSummary { scanned })
    })
    .await
}

/// Re-descarga UIDs concretos (p. ej. correos ignored con cuerpo HTML basura).
#[tauri::command]
pub async fn email_fetch_uids(
    imap_host: String,
    imap_port: u16,
    imap_user: String,
    mailbox_id: String,
    folder: String,
    uids: Vec<u32>,
) -> Result<ImapFetchResult, String> {
    if uids.is_empty() {
        return Ok(ImapFetchResult { messages: vec![] });
    }
    run_blocking(move || {
        let password = mailbox_password(&mailbox_id)?;
        let mut session = imap_session(&imap_host, imap_port, &imap_user, &password)?;
        session.examine(&folder).map_err(|e| e.to_string())?;
        let messages = fetch_bodies(&mut session, &uids)?;
        session.logout().ok();
        Ok(ImapFetchResult { messages })
    })
    .await
}

fn imap_session(host: &str, port: u16, user: &str, password: &str) -> Result<ImapSession, String> {
    let tcp = connect_tcp(host, port)?;
    let tls = TlsConnector::builder().build().map_err(|e| e.to_string())?;
    let stream = tls.connect(host, tcp).map_err(|e| e.to_string())?;
    let mut client = Client::new(stream);
    client.read_greeting().map_err(|e| e.to_string())?;
    client.login(user, password).map_err(|(e, _)| e.to_string())
}

/// TCP con timeouts: sin ellos una red caída deja el sync colgado para siempre.
fn connect_tcp(host: &str, port: u16) -> Result<TcpStream, String> {
    let addrs = (host, port).to_socket_addrs().map_err(|e| e.to_string())?;
    let mut last_err = format!("dns: sin direcciones para {host}");
    for addr in addrs {
        match TcpStream::connect_timeout(&addr, CONNECT_TIMEOUT) {
            Ok(stream) => {
                stream
                    .set_read_timeout(Some(IO_TIMEOUT))
                    .and_then(|_| stream.set_write_timeout(Some(IO_TIMEOUT)))
                    .map_err(|e| e.to_string())?;
                return Ok(stream);
            }
            Err(e) => last_err = e.to_string(),
        }
    }
    Err(last_err)
}

fn uid_set(uids: &[u32]) -> String {
    uids.iter()
        .map(|u| u.to_string())
        .collect::<Vec<_>>()
        .join(",")
}

fn scan_mailbox<T: Read + Write>(
    session: &mut Session<T>,
    folder: &str,
    last_uid: Option<u32>,
    keywords: &[String],
    mut on_batch: impl FnMut(ImapBatch) -> Result<(), String>,
) -> Result<usize, String> {
    // EXAMINE = solo lectura: revisar el buzón no debe tocar los correos.
    session.examine(folder).map_err(|e| e.to_string())?;

    let query = match last_uid {
        Some(uid) => format!("UID {}:*", uid.saturating_add(1)),
        None => {
            let since = chrono::Utc::now() - chrono::Duration::days(14);
            format!("SINCE {}", since.format("%d-%b-%Y"))
        }
    };
    let mut uids: Vec<u32> = session
        .uid_search(&query)
        .map_err(|e| e.to_string())?
        .into_iter()
        // `n:*` devuelve el último correo aunque su UID sea menor que n.
        .filter(|uid| last_uid.is_none_or(|last| *uid > last))
        .collect();
    uids.sort_unstable();

    let keywords: Vec<String> = keywords
        .iter()
        .map(|k| k.trim().to_ascii_lowercase())
        .filter(|k| !k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric()))
        .collect();

    for chunk in uids.chunks(SCAN_BATCH) {
        let candidates = find_candidates(session, chunk, &keywords)?;
        let messages = fetch_bodies(session, &candidates)?;
        on_batch(ImapBatch {
            messages,
            max_uid: chunk[chunk.len() - 1],
            scanned: chunk.len(),
        })?;
    }

    Ok(uids.len())
}

/// UIDs que mencionan un banco: en remitente/asunto (determinista) o en el
/// cuerpo (búsqueda del servidor, sin descargarlo).
fn find_candidates<T: Read + Write>(
    session: &mut Session<T>,
    chunk: &[u32],
    keywords: &[String],
) -> Result<Vec<u32>, String> {
    if keywords.is_empty() {
        return Ok(chunk.to_vec());
    }
    let set = uid_set(chunk);
    let mut found = BTreeSet::new();

    let headers = session
        .uid_fetch(&set, "(UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT)])")
        .map_err(|e| e.to_string())?;
    for fetch in headers.iter() {
        let (Some(uid), Some(raw)) = (fetch.uid, fetch.header()) else {
            continue;
        };
        let text = parse_headers(raw)
            .map(|(hs, _)| {
                hs.iter()
                    .map(|h| h.get_value())
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .unwrap_or_else(|_| String::from_utf8_lossy(raw).into_owned())
            .to_lowercase();
        if keywords.iter().any(|k| text.contains(k.as_str())) {
            found.insert(uid);
        }
    }

    for keyword in keywords {
        match session.uid_search(format!("UID {set} TEXT \"{keyword}\"")) {
            Ok(hits) => found.extend(hits.into_iter().filter(|u| chunk.contains(u))),
            // Servidor sin búsqueda de texto: quedan los encabezados.
            Err(imap::Error::No(_) | imap::Error::Bad(_)) => break,
            Err(e) => return Err(e.to_string()),
        }
    }

    Ok(found.into_iter().collect())
}

fn fetch_bodies<T: Read + Write>(
    session: &mut Session<T>,
    uids: &[u32],
) -> Result<Vec<FetchedEmail>, String> {
    // PEEK: `RFC822` marcaría los correos del usuario como leídos.
    let query = format!("(UID BODY.PEEK[]<0.{MAX_BODY_BYTES}>)");
    let mut messages = Vec::with_capacity(uids.len());
    for chunk in uids.chunks(BODY_BATCH) {
        let fetches = session
            .uid_fetch(uid_set(chunk), &query)
            .map_err(|e| e.to_string())?;
        messages.extend(fetches.iter().filter_map(parse_fetch));
    }
    messages.sort_by_key(|m: &FetchedEmail| m.uid);
    Ok(messages)
}

fn parse_fetch(fetch: &Fetch) -> Option<FetchedEmail> {
    let uid = fetch.uid?;
    let bytes = fetch.body()?;
    let parsed = parse_mail(bytes).ok()?;

    let message_id = parsed
        .headers
        .get_first_value("Message-ID")
        .unwrap_or_else(|| format!("uid-{uid}@maspeso.local"))
        .replace(['<', '>'], "")
        .trim()
        .to_string();

    let from = parsed.headers.get_first_value("From").unwrap_or_default();
    let subject = parsed
        .headers
        .get_first_value("Subject")
        .unwrap_or_default();
    let received_at = parsed
        .headers
        .get_first_value("Date")
        .and_then(|d| mailparse::dateparse(&d).ok())
        .map(|ts| {
            chrono::DateTime::<chrono::Utc>::from_timestamp(ts, 0)
                .map(|dt| dt.to_rfc3339_opts(chrono::SecondsFormat::Secs, true))
                .unwrap_or_else(|| {
                    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
                })
        })
        .unwrap_or_else(|| chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true));

    let body_text = extract_text_body(&parsed);

    Some(FetchedEmail {
        uid,
        message_id,
        from,
        subject,
        received_at,
        body_text,
    })
}

fn extract_text_body(parsed: &ParsedMail) -> String {
    if let Some(text) = find_mime_body(parsed, "text/plain") {
        if !text.trim().is_empty() {
            return text;
        }
    }
    if let Some(html) = find_mime_body(parsed, "text/html") {
        let stripped = strip_html(&html);
        if !stripped.trim().is_empty() {
            return stripped;
        }
    }
    let body = parsed.get_body().unwrap_or_default();
    if looks_like_html(&body) {
        return strip_html(&body);
    }
    body
}

fn find_mime_body(parsed: &ParsedMail, mime: &str) -> Option<String> {
    if parsed.ctype.mimetype.eq_ignore_ascii_case(mime) {
        if let Ok(body) = parsed.get_body() {
            if !body.trim().is_empty() {
                return Some(body);
            }
        }
    }
    for part in parsed.subparts.iter() {
        if let Some(body) = find_mime_body(part, mime) {
            return Some(body);
        }
    }
    None
}

fn looks_like_html(s: &str) -> bool {
    let lower = s.to_ascii_lowercase();
    lower.contains("<html") || lower.contains("<!doctype") || lower.contains("<body")
}

/// Quita bloques `open…close` sin distinguir mayúsculas, en una sola pasada.
fn strip_blocks_ci(html: &str, open: &str, close: &str) -> String {
    // ASCII lowercase conserva los offsets de bytes.
    let lower = html.to_ascii_lowercase();
    let mut out = String::with_capacity(html.len());
    let mut pos = 0;
    while let Some(start) = lower[pos..].find(open).map(|i| pos + i) {
        let Some(end) = lower[start..].find(close).map(|i| start + i + close.len()) else {
            break;
        };
        out.push_str(&html[pos..start]);
        out.push(' ');
        pos = end;
    }
    out.push_str(&html[pos..]);
    out
}

fn strip_html(html: &str) -> String {
    // Quitar style/script: el CSS de Ontop ocupa miles de chars antes del monto.
    let without_blocks = strip_blocks_ci(
        &strip_blocks_ci(html, "<style", "</style>"),
        "<script",
        "</script>",
    );

    let mut out = String::with_capacity(without_blocks.len());
    let mut in_tag = false;
    for c in without_blocks.chars() {
        match c {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => {
                // Zero-width / BOM que Ontop usa de padding
                if matches!(
                    c,
                    '\u{200b}' | '\u{200c}' | '\u{200d}' | '\u{feff}' | '\u{00ad}'
                ) {
                    continue;
                }
                out.push(c);
            }
            _ => {}
        }
    }

    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    struct FakeMail {
        uid: u32,
        from: &'static str,
        subject: &'static str,
        body: String,
    }

    fn mail(uid: u32, from: &'static str, subject: &'static str, body: &str) -> FakeMail {
        FakeMail {
            uid,
            from,
            subject,
            body: body.to_string(),
        }
    }

    /// Servidor IMAP mínimo; devuelve la sesión ya logueada y los comandos vistos.
    fn fake_server(
        mails: Vec<FakeMail>,
        text_search: bool,
    ) -> (Session<TcpStream>, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let log = Arc::new(Mutex::new(Vec::new()));
        let seen = log.clone();
        std::thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(sock.try_clone().unwrap());
            sock.write_all(b"* OK listo\r\n").unwrap();
            let mut line = String::new();
            while reader.read_line(&mut line).unwrap_or(0) > 0 {
                let cmd = line.trim_end().to_string();
                line.clear();
                let (tag, rest) = cmd.split_once(' ').unwrap();
                seen.lock().unwrap().push(rest.to_string());
                let mut out: Vec<u8> = Vec::new();
                let mut status = "OK hecho";
                let in_set = |set: &str, uid: u32| {
                    set.split(',').any(|p| match p.split_once(':') {
                        Some((a, _)) => uid >= a.parse::<u32>().unwrap(),
                        None => p.parse::<u32>().ok() == Some(uid),
                    })
                };
                if rest.starts_with("EXAMINE") {
                    out.extend(format!("* {} EXISTS\r\n", mails.len()).bytes());
                } else if let Some(q) = rest.strip_prefix("UID SEARCH UID ") {
                    let (set, text) = match q.split_once(" TEXT ") {
                        Some((s, t)) => (s, Some(t.trim_matches('"').to_string())),
                        None => (q, None),
                    };
                    if text.is_some() && !text_search {
                        status = "NO sin busqueda";
                    } else {
                        let mut hits: Vec<u32> = mails
                            .iter()
                            .filter(|m| in_set(set, m.uid))
                            .filter(|m| {
                                text.as_ref().is_none_or(|t| {
                                    format!("{} {} {}", m.from, m.subject, m.body)
                                        .to_lowercase()
                                        .contains(t)
                                })
                            })
                            .map(|m| m.uid)
                            .collect();
                        // Rareza real de IMAP: `n:*` nunca viene vacío.
                        if hits.is_empty() && text.is_none() {
                            hits.extend(mails.last().map(|m| m.uid));
                        }
                        let ids = uid_set(&hits).replace(',', " ");
                        out.extend(format!("* SEARCH {ids}").trim_end().bytes());
                        out.extend(b"\r\n");
                    }
                } else if let Some(q) = rest.strip_prefix("UID FETCH ") {
                    let (set, what) = q.split_once(' ').unwrap();
                    for (i, m) in mails.iter().enumerate().filter(|(_, m)| in_set(set, m.uid)) {
                        let head = format!("From: {}\r\nSubject: {}\r\n", m.from, m.subject);
                        let (label, data) = if what.contains("HEADER.FIELDS") {
                            ("BODY[HEADER.FIELDS (FROM SUBJECT)]", format!("{head}\r\n"))
                        } else {
                            let mut full = format!(
                                "{head}Message-ID: <{}@x>\r\nContent-Type: text/plain\r\n\r\n{}",
                                m.uid, m.body
                            );
                            full.truncate(MAX_BODY_BYTES);
                            ("BODY[]<0>", full)
                        };
                        out.extend(
                            format!(
                                "* {} FETCH (UID {} {label} {{{}}}\r\n{data})\r\n",
                                i + 1,
                                m.uid,
                                data.len()
                            )
                            .bytes(),
                        );
                    }
                }
                out.extend(format!("{tag} {status}\r\n").bytes());
                if sock.write_all(&out).is_err() {
                    break;
                }
            }
        });
        let mut client = Client::new(TcpStream::connect(addr).unwrap());
        client.read_greeting().unwrap();
        let session = client.login("u", "p").map_err(|(e, _)| e).unwrap();
        (session, log)
    }

    fn banks() -> Vec<String> {
        vec!["bancolombia".into(), "nequi".into(), "ontop".into()]
    }

    fn scan(session: &mut Session<TcpStream>, last_uid: Option<u32>) -> (usize, Vec<ImapBatch>) {
        let mut batches = Vec::new();
        let n = scan_mailbox(session, "INBOX", last_uid, &banks(), |b| {
            batches.push(b);
            Ok(())
        })
        .unwrap();
        (n, batches)
    }

    #[test]
    fn baja_solo_correos_de_banco_y_sin_marcarlos_leidos() {
        let (mut s, log) = fake_server(
            vec![
                mail(11, "promo@tienda.com", "Oferta", "50% hoy"),
                mail(
                    12,
                    "a@notificacionesbancolombia.com",
                    "Alerta",
                    "Compraste $1",
                ),
                mail(13, "yo@gmail.com", "Fwd", "Tu pago con Nequi fue exitoso"),
            ],
            true,
        );
        let (n, batches) = scan(&mut s, Some(10));
        assert_eq!(n, 3);
        assert_eq!(batches.len(), 1);
        assert_eq!(batches[0].max_uid, 13);
        let uids: Vec<u32> = batches[0].messages.iter().map(|m| m.uid).collect();
        assert_eq!(uids, vec![12, 13]);
        assert_eq!(batches[0].messages[0].message_id, "12@x");
        assert!(batches[0].messages[0].body_text.contains("Compraste $1"));

        let log = log.lock().unwrap();
        assert!(log.iter().any(|c| c.starts_with("EXAMINE")));
        assert!(!log
            .iter()
            .any(|c| c.starts_with("SELECT") || c.contains("RFC822")));
        assert!(log
            .iter()
            .filter(|c| c.contains("FETCH"))
            .all(|c| c.contains("PEEK")));
    }

    #[test]
    fn avanza_por_lotes_para_no_perder_progreso() {
        let mails = (1..=450)
            .map(|u| mail(u, "x@y.com", "hola", "nada"))
            .collect();
        let (mut s, _) = fake_server(mails, true);
        let (n, batches) = scan(&mut s, Some(0));
        assert_eq!(n, 450);
        let max: Vec<u32> = batches.iter().map(|b| b.max_uid).collect();
        assert_eq!(max, vec![200, 400, 450]);
    }

    #[test]
    fn sin_correos_nuevos_no_repite_el_ultimo() {
        let (mut s, _) = fake_server(vec![mail(5, "a@nequi.com", "x", "y")], true);
        let (n, batches) = scan(&mut s, Some(5));
        assert_eq!(n, 0);
        assert!(batches.is_empty());
    }

    #[test]
    fn sin_busqueda_de_texto_usa_encabezados() {
        let (mut s, _) = fake_server(
            vec![
                mail(1, "a@nequi.com", "x", "y"),
                mail(2, "b@c.com", "x", "y"),
            ],
            false,
        );
        let (_, batches) = scan(&mut s, Some(0));
        let uids: Vec<u32> = batches[0].messages.iter().map(|m| m.uid).collect();
        assert_eq!(uids, vec![1]);
    }

    #[test]
    fn un_correo_gigante_se_recorta() {
        let big = "x".repeat(3 * MAX_BODY_BYTES);
        let (mut s, _) = fake_server(vec![mail(1, "a@nequi.com", "x", &big)], true);
        let (_, batches) = scan(&mut s, Some(0));
        assert!(batches[0].messages[0].body_text.len() <= MAX_BODY_BYTES);
    }

    #[test]
    fn strip_html_quita_estilos_y_scripts() {
        let html = "<html><STYLE>.a{}</Style><p>Pago ñ <b>$10</b></p><script>x()</script>fin";
        assert_eq!(strip_html(html), "Pago ñ $10 fin");
        assert_eq!(strip_html("hola <style>sin cierre"), "hola sin cierre");
    }

    #[test]
    fn strip_html_es_lineal() {
        let html = "<style>a{color:red}</style><p>x</p>".repeat(20_000);
        let t = std::time::Instant::now();
        strip_html(&html);
        assert!(t.elapsed() < Duration::from_secs(3), "{:?}", t.elapsed());
    }
}
