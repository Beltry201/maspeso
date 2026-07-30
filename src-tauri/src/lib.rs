use tauri_plugin_sql::{Migration, MigrationKind};

mod alerts_notify;
mod email_imap;

use alerts_notify::alerts_send_os_notification;
use email_imap::{
    email_delete_secret, email_fetch_uids, email_has_secret, email_store_secret, email_sync_imap,
    email_test_imap,
};

const DB_URL: &str = "sqlite:maspeso.db";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "initial_schema",
            sql: include_str!("../migrations/001_initial.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "cash_on_hand",
            sql: include_str!("../migrations/002_cash_on_hand.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "recommendation",
            sql: include_str!("../migrations/003_recommendation.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "goal_plan",
            sql: include_str!("../migrations/004_goal_plan.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "import_ledger",
            sql: include_str!("../migrations/005_import_ledger.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "bank_accounts",
            sql: include_str!("../migrations/006_bank_accounts.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "statement_files",
            sql: include_str!("../migrations/007_statement_files.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "obligation_satisfied",
            sql: include_str!("../migrations/008_obligation_satisfied.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "instrument_balance",
            sql: include_str!("../migrations/009_instrument_balance.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "debt_payments",
            sql: include_str!("../migrations/010_debt_payments.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "analytics",
            sql: include_str!("../migrations/011_analytics.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "income_kind",
            sql: include_str!("../migrations/012_income_kind.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "income_due_day",
            sql: include_str!("../migrations/013_income_due_day.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 14,
            description: "profile_persona",
            sql: include_str!("../migrations/014_profile_persona.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 15,
            description: "credit_instrument",
            sql: include_str!("../migrations/015_credit_instrument.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 16,
            description: "debt_instrument",
            sql: include_str!("../migrations/016_debt_instrument.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 17,
            description: "payment_strategy",
            sql: include_str!("../migrations/017_payment_strategy.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 18,
            description: "email_intercept",
            sql: include_str!("../migrations/018_email_intercept.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 19,
            description: "email_mailbox_instruments",
            sql: include_str!("../migrations/019_email_mailbox_instruments.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 20,
            description: "payment_plan",
            sql: include_str!("../migrations/020_payment_plan.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 21,
            description: "payment_plan_priority",
            sql: include_str!("../migrations/021_payment_plan_priority.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 22,
            description: "alerts",
            sql: include_str!("../migrations/022_alerts.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 23,
            description: "payment_plan_living_buffer",
            sql: include_str!("../migrations/023_payment_plan_living_buffer.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 24,
            description: "subscription_satisfied_at",
            sql: include_str!("../migrations/024_subscription_satisfied_at.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 25,
            description: "investments",
            sql: include_str!("../migrations/025_investments.sql"),
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_biometry::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            email_store_secret,
            email_delete_secret,
            email_has_secret,
            email_test_imap,
            email_sync_imap,
            email_fetch_uids,
            alerts_send_os_notification,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
