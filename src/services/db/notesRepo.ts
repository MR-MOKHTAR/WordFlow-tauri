import { getDb } from "./database";
import i18n from "../../components/i18next/i18n";

type Result<T = object> =
  | ({ success: true } & T)
  | { success: false; error: string };

const failed = (error: unknown): { success: false; error: string } => ({
  success: false,
  error: error instanceof Error ? error.message : String(error),
});

// Writes run one at a time and in order, so that an older text can't be stored
// after a newer one. Each is a single statement: it happens fully or not at all.
let lastWrite: Promise<unknown> = Promise.resolve();

function write<T extends object>(work: () => Promise<T>): Promise<Result<T>> {
  const result = lastWrite
    .then(work)
    .then((value): Result<T> => ({ success: true, ...value }), failed);
  lastWrite = result;
  return result;
}

async function isTaken(name: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db.select<unknown[]>("SELECT 1 FROM notes WHERE name = ?", [
    name,
  ]);
  return rows.length > 0;
}

/** All notes without their text, most-recently-updated first. */
export async function listNotes(): Promise<{ id: number; name: string }[]> {
  const db = await getDb();
  return db.select(
    "SELECT id, name FROM notes ORDER BY updated_at DESC, name ASC",
  );
}

/** Creates a note. Fails if the name already exists. */
export function createNote(name: string, content = "") {
  return write(async () => {
    if (await isTaken(name)) throw new Error(i18n.t("toast.fileExists"));
    const db = await getDb();
    const now = Date.now();
    const { lastInsertId } = await db.execute(
      "INSERT INTO notes (name, content, created_at, updated_at) VALUES (?, ?, ?, ?)",
      [name, content, now, now],
    );
    return { id: lastInsertId as number };
  });
}

export function deleteNote(id: number) {
  return write(async () => {
    const db = await getDb();
    await db.execute("DELETE FROM notes WHERE id = ?", [id]);
    return {};
  });
}

/** Renames a note. Fails if the new name already exists. */
export function renameNote(id: number, name: string) {
  return write(async () => {
    if (await isTaken(name)) throw new Error(i18n.t("toast.fileExists"));
    const db = await getDb();
    await db.execute("UPDATE notes SET name = ?, updated_at = ? WHERE id = ?", [
      name,
      Date.now(),
      id,
    ]);
    return {};
  });
}

/** Reads the text of a note, as HTML. */
export async function loadContent(
  id: number,
): Promise<Result<{ content: string }>> {
  try {
    const db = await getDb();
    const [row] = await db.select<{ content: string }[]>(
      "SELECT content FROM notes WHERE id = ?",
      [id],
    );
    if (!row) throw new Error(`There is no note ${id}`);
    return { success: true, content: row.content };
  } catch (error) {
    return failed(error);
  }
}

export function saveContent(id: number, content: string) {
  return write(async () => {
    const db = await getDb();
    const { rowsAffected } = await db.execute(
      "UPDATE notes SET content = ?, updated_at = ? WHERE id = ?",
      [content, Date.now(), id],
    );
    if (!rowsAffected) throw new Error(`There is no note ${id}`);
    return {};
  });
}
