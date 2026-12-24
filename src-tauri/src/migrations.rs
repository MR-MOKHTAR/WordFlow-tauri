use tauri_plugin_sql::{Migration, MigrationKind};

// The database refuses to open when the text of a migration that already ran
// has changed, even by a space. Never edit one; add a new version instead.

const CREATE_NOTES_AND_CELLS: &str = "
            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cells (
                id TEXT PRIMARY KEY,
                note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
                position INTEGER NOT NULL,
                title TEXT,
                content TEXT,
                is_open INTEGER NOT NULL DEFAULT 1
            );
            CREATE INDEX IF NOT EXISTS idx_cells_note ON cells(note_id, position);
        ";

const ONE_TEXT_PER_NOTE: &str = "
-- Each note becomes one continuous text, kept in the note itself.
ALTER TABLE notes ADD COLUMN content TEXT NOT NULL DEFAULT '';

-- The title of a cell becomes a heading above its text, unless the text already
-- opens with that same heading. Cells without any text leave nothing behind.
UPDATE notes SET content = coalesce((
    SELECT group_concat(
        CASE
            WHEN title = '' THEN html
            WHEN html LIKE '<h_>%' AND substr(html, 5, length(title) + 3) = title || '</h' THEN html
            ELSE '<h1>' || title || '</h1>' || html
        END,
        '' ORDER BY position, id
    )
    FROM (
        SELECT
            note_id,
            position,
            id,
            replace(replace(replace(trim(coalesce(title, '')), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') AS title,
            CASE WHEN content IS NULL OR content = '<p></p>' THEN '' ELSE content END AS html
        FROM cells
    )
    WHERE note_id = notes.id
), '');

-- The cells stay as they were, so that nothing is lost if a note comes out wrong.
ALTER TABLE cells RENAME TO cells_backup;
";

pub fn all() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create notes and cells tables",
            sql: CREATE_NOTES_AND_CELLS,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "keep each note as one text",
            sql: ONE_TEXT_PER_NOTE,
            kind: MigrationKind::Up,
        },
    ]
}
