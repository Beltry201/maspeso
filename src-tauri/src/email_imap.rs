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
    if parsed.subparts.is_empty() {
        return parsed.get_body().unwrap_or_default();
    }
    for part in parsed.subparts.iter() {
        let ct = part.ctype.mimetype.as_str();
        if ct == "text/plain" {
            if let Ok(body) = part.get_body() {
                if !body.trim().is_empty() {
                    return body;
                }
            }
        }
    }
    for part in parsed.subparts.iter() {
        if part.ctype.mimetype == "text/html" {
            if let Ok(html) = part.get_body() {
                return strip_html(&html);
            }
        }
    }
    parsed.get_body().unwrap_or_default()
}

fn strip_html(html: &str) -> String {
    html.replace(|c: char| c == '<' || c == '>', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}
