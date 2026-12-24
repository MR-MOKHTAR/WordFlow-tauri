import { create } from "zustand";
import {
  loadWordLink,
  saveWordLink,
  type WordLink,
} from "../services/db/wordLinks";

type WordLinkState = {
  /** The open note, and the Word file it is saved to. */
  note: string | null;
  link: WordLink | null;
};

export const useWordLink = create<WordLinkState>(() => ({
  note: null,
  link: null,
}));

/** Notes of this session that got changes their Word file doesn't have. */
const changedNotes = new Set<number>();
export const changedNoteIds = () => [...changedNotes];

export async function showWordLink(note: string | null) {
  useWordLink.setState({ note, link: null });
  if (!note) return;
  const link = await loadWordLink(note);
  // Another note may have been opened in the meantime.
  if (useWordLink.getState().note === note) useWordLink.setState({ link });
}

/** Stores the link of a note, and shows it if that note is open. */
export async function setWordLink(
  note: string,
  link: Omit<WordLink, "noteId">,
) {
  const saved = await saveWordLink(note, link);
  if (link.pending) changedNotes.add(saved.noteId);
  if (useWordLink.getState().note === note) {
    useWordLink.setState({ link: saved });
  }
}

/** Called when the text of the open note changes. */
export function markWordFileOutdated() {
  const { note, link } = useWordLink.getState();
  if (!note || !link || link.pending) return;
  // At once, so that a save that is running doesn't hide the change.
  useWordLink.setState({ link: { ...link, pending: true } });
  setWordLink(note, { ...link, pending: true }).catch(console.error);
}
