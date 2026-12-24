import type Database from "@tauri-apps/plugin-sql";
import { getDb } from "./database";

/** The Word file that a note is saved to. */
export type WordLink = {
  noteId: number;
  /** The app's copy of the opened file; null if the note was written here. */
  key: string | null;
  /** Null until a place is chosen for a file that was converted. */
  path: string | null;
  /** When the app last read or wrote the file, to notice other programs. */
  modified: number | null;
  /** The note has changes that are not in the Word file yet. */
  pending: boolean;
};

type LinkRow = {
  note_id: number;
  source_key: string | null;
  path: string | null;
  modified: number | null;
  pending: number;
};

let ready: Promise<Database> | null = null;

/**
 * The table is created here and not in a migration, because it only adds to
 * the notes: nothing else has to know about it.
 */
function getLinksDb(): Promise<Database> {
  ready ??= getDb().then(async (db) => {
    await db.execute(
      `CREATE TABLE IF NOT EXISTS word_links (
        note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
        source_key TEXT,
        path TEXT,
        modified INTEGER,
        pending INTEGER NOT NULL DEFAULT 0
      )`,
    );
    return db;
  });
  ready.catch(() => (ready = null));
  return ready;
}

export async function loadWordLink(note: string): Promise<WordLink | null> {
  const db = await getLinksDb();
  const [row] = await db.select<LinkRow[]>(
    `SELECT note_id, source_key, path, modified, pending FROM word_links
     JOIN notes ON notes.id = note_id WHERE name = ?`,
    [note],
  );
  if (!row) return null;
  const { note_id: noteId, source_key: key, path, modified } = row;
  return { noteId, key, path, modified, pending: !!row.pending };
}

export async function saveWordLink(
  note: string,
  link: Omit<WordLink, "noteId">,
): Promise<WordLink> {
  const db = await getLinksDb();
  await db.execute(
    `INSERT INTO word_links (note_id, source_key, path, modified, pending)
     SELECT id, ?, ?, ?, ? FROM notes WHERE name = ?
     ON CONFLICT(note_id) DO UPDATE SET
       source_key = excluded.source_key,
       path = excluded.path,
       modified = excluded.modified,
       pending = excluded.pending`,
    [link.key, link.path, link.modified, link.pending ? 1 : 0, note],
  );
  const saved = await loadWordLink(note);
  if (!saved) throw new Error(`There is no note "${note}"`);
  return saved;
}

/** The note that is saved to this Word file, if there is one. */
export async function noteOfWordFile(path: string): Promise<string | null> {
  const db = await getLinksDb();
  const [row] = await db.select<{ name: string }[]>(
    `SELECT name FROM word_links JOIN notes ON notes.id = note_id
     WHERE path = ?`,
    [path],
  );
  return row?.name ?? null;
}

/** Which of these notes have changes that are not in their Word file yet. */
export async function notesToWrite(ids: number[]): Promise<string[]> {
  if (!ids.length) return [];
  const db = await getLinksDb();
  const rows = await db.select<{ name: string }[]>(
    `SELECT name FROM word_links JOIN notes ON notes.id = note_id
     WHERE pending = 1 AND note_id IN (${ids.map(() => "?").join(", ")})`,
    ids,
  );
  return rows.map((row) => row.name);
}

/** Whether a note still needs the app's copy of a Word file. */
export async function isSourceUsed(key: string): Promise<boolean> {
  const db = await getLinksDb();
  const rows = await db.select<unknown[]>(
    // A picture that was copied to another note is read from this copy too.
    `SELECT 1 FROM word_links JOIN notes ON notes.id = note_id
     WHERE source_key = ?
     UNION SELECT 1 FROM notes WHERE instr(content, ?) > 0 LIMIT 1`,
    [key, `${key}/`],
  );
  return rows.length > 0;
}
