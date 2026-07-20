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
    ];

    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
