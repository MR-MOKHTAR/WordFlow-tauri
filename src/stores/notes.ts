import { create } from "zustand";
import i18n from "../components/i18next/i18n";
import * as repo from "../services/db/notesRepo";
import { readLiveText } from "./activeEditor";
import { notify } from "./toast";

export type Note = {
  id: number;
  name: string;
  /** The text as HTML. What is being typed arrives here when it is saved. */
  content: string;
  /** Changes when the text is replaced from outside the editor, which then starts anew. */
  version: string;
  isDirty: boolean;
  /** False until the text has been read; such a note must never be saved. */
  isLoaded: boolean;
};

type NotesState = {
  /** All notes, in the order of the list. */
  notes: Note[];
  openId: number | null;
};

export const useNotes = create<NotesState>(() => ({ notes: [], openId: null }));

const findOpen = ({ notes, openId }: NotesState) =>
  notes.find((note) => note.id === openId);

export const findNote = (name: string) =>
  useNotes.getState().notes.find((note) => note.name === name);

export const useOpenNote = () => useNotes(findOpen);
export const useOpenNoteName = () =>
  useNotes((state) => findOpen(state)?.name ?? null);

const listed = (id: number, name: string): Note => ({
  id,
  name,
  content: "",
  version: "",
  isDirty: false,
  isLoaded: false,
});

function change(id: number, part: Partial<Note>) {
  useNotes.setState(({ notes }) => ({
    notes: notes.map((note) => (note.id === id ? { ...note, ...part } : note)),
  }));
}

const loaded = (content: string) => ({
  content,
  version: crypto.randomUUID(),
  isDirty: false,
  isLoaded: true,
});

/** Lists the notes without reading their text. */
export async function fetchNotes() {
  const rows = await repo.listNotes();
  useNotes.setState(({ notes }) => ({
    notes: rows.map(
      ({ id, name }) => notes.find((note) => note.id === id) ?? listed(id, name),
    ),
  }));
}

// The note that was asked for last. Reading takes a moment, so one that was
// asked for earlier can arrive later; it must not take the place of this one.
let requested: string | null = null;

/** Opens a note. If it can't be read, the open one stays, with a message. */
export async function showNote(name: string): Promise<void> {
  requested = name;
  const note = findNote(name);
  if (!note) return;
  if (!note.isLoaded) {
    const result = await repo.loadContent(note.id);
    // An unreadable note must not look like an empty one: saving that would erase it.
    if (!result.success) {
      console.error(result.error);
      notify("error", i18n.t("toast.loadFailed", { name }));
      return;
    }
    if (!findNote(name)?.isLoaded) change(note.id, loaded(result.content));
  }
  // The editor of the previous note saves what is left to save when it goes.
  if (requested === name) useNotes.setState({ openId: note.id });
}

/**
 * Saves a note with the text that is on the screen. Resolves to true once the
 * text is in the database, also if there was nothing to save.
 */
export async function saveNote(name: string): Promise<boolean> {
  const note = findNote(name);
  if (!note?.isLoaded || !note.isDirty) return true;
  const content = readLiveText(note.version) ?? note.content;
  // Before the write: what is typed while it runs marks the note as changed again.
  change(note.id, { content, isDirty: false });

  const result = await repo.saveContent(note.id, content);
  if (result.success) return true;
  console.error(result.error);
  change(note.id, { isDirty: true });
  notify("error", i18n.t("toast.saveFailed"), 6000);
  return false;
}

/** Saves every note that has changes. Resolves to false if one could not be saved. */
export async function saveAllNotes(): Promise<boolean> {
  let allSaved = true;
  for (const { name, isDirty } of useNotes.getState().notes) {
    if (isDirty && !(await saveNote(name))) allSaved = false;
  }
  return allSaved;
}

/** Called on every change in the editor, so it does nothing if it can. */
export function markChanged(id: number) {
  if (!useNotes.getState().notes.find((note) => note.id === id)?.isDirty) {
    change(id, { isDirty: true });
  }
}

/** Creates a note and puts it at the top of the list. */
export async function createNote(name: string, content = "") {
  const result = await repo.createNote(name, content);
  if (result.success) {
    const note = { ...listed(result.id, name), ...loaded(content) };
    useNotes.setState(({ notes }) => ({ notes: [note, ...notes] }));
  }
  return result;
}

/** Gives a note a new text in place of the one it has. */
export async function replaceContent(name: string, content: string) {
  await saveNote(name);
  const note = findNote(name);
  if (!note) throw new Error(`There is no note "${name}"`);
  // First here, so that the editor can't save the old text over the new one.
  change(note.id, loaded(content));
  const result = await repo.saveContent(note.id, content);
  if (!result.success) {
    change(note.id, note);
    throw new Error(result.error);
  }
}

export async function renameNote(name: string, newName: string) {
  const note = findNote(name);
  if (!note) return;
  const result = await repo.renameNote(note.id, newName);
  if (result.success) {
    change(note.id, { name: newName });
    notify("success", i18n.t("toast.fileRenamed", { name: newName }));
  } else {
    notify("error", result.error);
  }
}

export async function deleteNote(name: string) {
  const note = findNote(name);
  if (!note) return;
  const result = await repo.deleteNote(note.id);
  if (!result.success) {
    console.error(result.error);
    notify("error", i18n.t("toast.fileDeleteError"));
    return;
  }
  useNotes.setState(({ notes, openId }) => ({
    notes: notes.filter(({ id }) => id !== note.id),
    openId: openId === note.id ? null : openId,
  }));
  localStorage.removeItem("wordflow.position." + note.id);
  notify("success", i18n.t("toast.fileDeleted", { name }));
}
