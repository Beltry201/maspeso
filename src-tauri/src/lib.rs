use tauri_plugin_sql::{Migration, MigrationKind};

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
    ];

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_biometry::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
