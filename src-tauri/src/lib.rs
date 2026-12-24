// src/lib.rs
mod commands;
mod migrations;
pub mod pdf;
pub mod word;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:wordflow.db", migrations::all())
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(commands::PdfFonts::default())
        .register_asynchronous_uri_scheme_protocol("wordmedia", |context, request, responder| {
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                responder.respond(commands::serve_media(&app, &request));
            });
        })
        .invoke_handler(tauri::generate_handler![
            commands::open_word,
            commands::save_word,
            commands::export_pdf,
            commands::system_fonts,
            commands::word_fonts,
            commands::file_modified,
            commands::store_media,
            commands::word_sources,
            commands::forget_word_source
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
