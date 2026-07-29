use imap::types::Fetch;
use imap::Session;
use mailparse::*;
use native_tls::TlsConnector;
use native_tls::TlsStream;
use serde::Serialize;
use std::net::TcpStream;

type ImapSession = Session<TlsStream<TcpStream>>;

#[derive(Serialize, Clone)]
pub struct FetchedEmail {
    pub uid: u32,
    pub message_id: String,
    pub from: String,
    pub subject: String,
    pub received_at: String,
    pub body_text: String,
}

#[derive(Serialize)]
pub struct ImapSyncResult {
    pub messages: Vec<FetchedEmail>,
    pub max_uid: Option<u32>,
}

fn keyring_entry(mailbox_id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("maspeso-email", mailbox_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn email_store_secret(mailbox_id: String, password: String) -> Result<(), String> {
    keyring_entry(&mailbox_id)?
        .set_password(&password)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn email_delete_secret(mailbox_id: String) -> Result<(), String> {
    match keyring_entry(&mailbox_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn email_has_secret(mailbox_id: String) -> Result<bool, String> {
    match keyring_entry(&mailbox_id)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn email_test_imap(
    imap_host: String,
    imap_port: u16,
    imap_user: String,
    password: String,
    folder: String,
) -> Result<(), String> {
    let mut session = imap_session(&imap_host, imap_port, &imap_user, &password)?;
    session.select(&folder).map_err(|e| e.to_string())?;
    session.logout().ok();
    Ok(())
}

#[tauri::command]
pub fn email_sync_imap(
    imap_host: String,
    imap_port: u16,
    imap_user: String,
    mailbox_id: String,
    folder: String,
    last_uid: Option<u32>,
) -> Result<ImapSyncResult, String> {
    let password = keyring_entry(&mailbox_id)?
        .get_password()
        .map_err(|e| e.to_string())?;

    let mut session = imap_session(&imap_host, imap_port, &imap_user, &password)?;
    session.select(&folder).map_err(|e| e.to_string())?;

    let query = if let Some(uid) = last_uid {
        format!("UID {}:*", uid.saturating_add(1))
    } else {
        let since = chrono::Utc::now() - chrono::Duration::days(14);
        format!("SINCE {}", since.format("%d-%b-%Y"))
    };

    let uids = session.uid_search(&query).map_err(|e| e.to_string())?;
    if uids.is_empty() {
        session.logout().ok();
        return Ok(ImapSyncResult {
            messages: vec![],
            max_uid: last_uid,
        });
    }

    let uid_set: String = uids
        .iter()
        .map(|u| u.to_string())
        .collect::<Vec<_>>()
        .join(",");
    let fetches = session
        .uid_fetch(&uid_set, "RFC822")
        .map_err(|e| e.to_string())?;

    let mut messages = Vec::new();
    let mut max_uid = last_uid;

    for fetch in fetches.iter() {
        let uid = fetch.uid.ok_or_else(|| "UID faltante".to_string())?;
        if Some(uid) == last_uid {
            continue;
        }
        max_uid = Some(max_uid.map_or(uid, |m| m.max(uid)));
        if let Some(parsed) = parse_fetch(fetch) {
            messages.push(parsed);
        }
    }

    session.logout().ok();

    Ok(ImapSyncResult { messages, max_uid })
}

fn imap_session(host: &str, port: u16, user: &str, password: &str) -> Result<ImapSession, String> {
    let tls = TlsConnector::builder().build().map_err(|e| e.to_string())?;
    let client = imap::connect((host, port), host, &tls).map_err(|e| e.to_string())?;
    client.login(user, password).map_err(|(e, _)| e.to_string())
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

fn find_ci(hay: &str, needle: &str) -> Option<usize> {
    hay.to_ascii_lowercase().find(&needle.to_ascii_lowercase())
}

fn strip_blocks_ci(html: &str, open: &str, close: &str) -> String {
    let mut s = html.to_string();
    while let Some(start) = find_ci(&s, open) {
        let Some(rel_end) = find_ci(&s[start..], close) else {
            break;
        };
        let end = start + rel_end + close.len();
        s.replace_range(start..end, " ");
    }
    s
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
                if matches!(c, '\u{200b}' | '\u{200c}' | '\u{200d}' | '\u{feff}' | '\u{00ad}') {
                    continue;
                }
                out.push(c);
            }
            _ => {}
        }
    }

    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Re-descarga UIDs concretos (p. ej. correos ignored con cuerpo HTML basura).
#[tauri::command]
pub fn email_fetch_uids(
    imap_host: String,
    imap_port: u16,
    imap_user: String,
    mailbox_id: String,
    folder: String,
    uids: Vec<u32>,
) -> Result<ImapSyncResult, String> {
    if uids.is_empty() {
        return Ok(ImapSyncResult {
            messages: vec![],
            max_uid: None,
        });
    }

    let password = keyring_entry(&mailbox_id)?
        .get_password()
        .map_err(|e| e.to_string())?;

    let mut session = imap_session(&imap_host, imap_port, &imap_user, &password)?;
    session.select(&folder).map_err(|e| e.to_string())?;

    let uid_set: String = uids
        .iter()
        .map(|u| u.to_string())
        .collect::<Vec<_>>()
        .join(",");
    let fetches = session
        .uid_fetch(&uid_set, "RFC822")
        .map_err(|e| e.to_string())?;

    let mut messages = Vec::new();
    let mut max_uid: Option<u32> = None;
    for fetch in fetches.iter() {
        let uid = fetch.uid.ok_or_else(|| "UID faltante".to_string())?;
        max_uid = Some(max_uid.map_or(uid, |m| m.max(uid)));
        if let Some(parsed) = parse_fetch(fetch) {
            messages.push(parsed);
        }
    }

    session.logout().ok();
    Ok(ImapSyncResult { messages, max_uid })
}
