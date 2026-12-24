import { useEffect, useRef } from "react";
import { showNote, useNotes, useOpenNoteName } from "../../stores/notes";

const LAST_NOTE_KEY = "wordflow.lastNote";

/** Opens the note that was open when the app was closed. */
export default function useReopenLastNote() {
  const noteName = useOpenNoteName();
  const isListed = useNotes((s) => s.notes.length > 0);
  const triedRef = useRef(false);

  useEffect(() => {
    if (!isListed || triedRef.current) return;
    triedRef.current = true;
    const last = localStorage.getItem(LAST_NOTE_KEY);
    if (last && !noteName) void showNote(last);
  }, [isListed, noteName]);

  useEffect(() => {
    if (noteName) localStorage.setItem(LAST_NOTE_KEY, noteName);
  }, [noteName]);
}
