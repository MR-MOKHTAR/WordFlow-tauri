import { useCallback } from "react";
import { saveNote, useOpenNoteName } from "../../stores/notes";
import { useWordLink } from "../../stores/wordLink";
import useWriteWord from "./useWriteWord";

/** What Ctrl+S does: saves the note, and the Word file that it belongs to. */
export default function useSaveNote() {
  const noteName = useOpenNoteName();
  const writeWord = useWriteWord();

  return useCallback(async () => {
    if (!noteName || !(await saveNote(noteName))) return;
    const { note, link } = useWordLink.getState();
    if (note === noteName && link && (link.pending || !link.path)) {
      await writeWord(noteName);
    }
  }, [noteName, writeWord]);
}
