import { useEffect } from "react";
import { forgetUnusedSources } from "../../services/word/cleanUp";
import {
  markWordFileOutdated,
  showWordLink,
  useWordLink,
} from "../../stores/wordLink";
import { useOpenNote } from "../../stores/notes";

/** Keeps track of the Word file of the open note. */
export default function useWordLinkSync() {
  const note = useOpenNote();
  const noteName = note?.name ?? null;
  const isDirty = !!note?.isDirty;
  const linkedNote = useWordLink((s) => s.link?.noteId);

  useEffect(() => {
    showWordLink(noteName).catch(console.error);
  }, [noteName]);

  useEffect(() => {
    if (isDirty) markWordFileOutdated();
  }, [isDirty, linkedNote]);

  useEffect(() => {
    forgetUnusedSources().catch(console.error);
  }, []);
}
