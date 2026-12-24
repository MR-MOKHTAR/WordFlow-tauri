import { create } from "zustand";
import {
  loadWordLink,
  saveWordLink,
  type WordLink,
} from "../services/db/wordLinks";
import { wordFonts, type BaseFont } from "../services/word/wordFiles";

type WordLinkState = {
  /** The open note, and the Word file it is saved to. */
  note: string | null;
  link: WordLink | null;
  /** Fonts that the opened file gives to body text and heading levels 1 to 6. */
  fonts: (BaseFont | null)[] | null;
};

export const useWordLink = create<WordLinkState>(() => ({
  note: null,
  link: null,
  fonts: null,
}));

/** The fonts of the opened files, by the key of the app's copy. */
const knownFonts = new Map<string, Promise<(BaseFont | null)[]>>();

async function showFonts(key: string | null) {
  if (!key) return useWordLink.setState({ fonts: null });
  if (!knownFonts.has(key)) knownFonts.set(key, wordFonts(key));
  try {
    const fonts = await knownFonts.get(key)!;
    if (useWordLink.getState().link?.key === key) {
      useWordLink.setState({ fonts });
    }
  } catch (error) {
    // The note then shows the font of the settings.
    knownFonts.delete(key);
    console.error(error);
  }
}

/** Notes of this session that got changes their Word file doesn't have. */
const changedNotes = new Set<number>();
export const changedNoteIds = () => [...changedNotes];

export async function showWordLink(note: string | null) {
  useWordLink.setState({ note, link: null, fonts: null });
  if (!note) return;
  const link = await loadWordLink(note);
  // Another note may have been opened in the meantime.
  if (useWordLink.getState().note !== note) return;
  useWordLink.setState({ link });
  await showFonts(link?.key ?? null);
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
    void showFonts(saved.key);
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
