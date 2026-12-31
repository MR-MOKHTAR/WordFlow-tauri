import { useEffect, useRef } from "react";
import { showSection, toggleReading, useReading } from "../../stores/reading";
import { useAppearance } from "../../stores/appearance";
import { openFindBar } from "../../stores/find";
import { useOpenNoteName } from "../../stores/notes";
import { usePanels } from "../../stores/panels";
import useMakePdf from "../word/useMakePdf";
import useOpenWord from "../word/useOpenWord";
import useSaveNote from "../word/useSaveNote";
import useWriteWord from "../word/useWriteWord";
import { NOTE_SEARCH_ID } from "../sideBar/noteSearchId";

/** Opens the note list if needed and puts the cursor in its search box. */
export function focusNoteSearch() {
  showSection("notes");
  requestAnimationFrame(() => document.getElementById(NOTE_SEARCH_ID)?.focus());
}

/**
 * Shortcuts of the whole app. They compare `event.code`, the position of the
 * key, so they work the same with a Persian, Arabic or English keyboard.
 */
export default function useShortcuts() {
  const noteName = useOpenNoteName();
  const saveNote = useSaveNote();
  const writeWord = useWriteWord();
  const openWord = useOpenWord();
  const makePdf = useMakePdf();

  const actions: Record<string, () => void> = {
    KeyS: saveNote,
    "Shift+KeyS": () => noteName && writeWord(noteName, { choose: true }),
    KeyO: openWord,
    KeyP: () => noteName && makePdf(noteName),
    KeyN: () => usePanels.getState().setNewNoteOpen(true),
    Backslash: () => useAppearance.getState().toggleSidebar(),
    Comma: () => usePanels.getState().setSettingsOpen(true),
    // Without a note there is no text to search, but there are notes to find.
    KeyF: () => (noteName ? openFindBar(false) : focusNoteSearch()),
    KeyH: () => noteName && !useReading.getState().reading && openFindBar(true),
    "Shift+KeyO": () => noteName && showSection("outline"),
    "Shift+KeyF": focusNoteSearch,
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === "F8" && noteName) {
        e.preventDefault();
        if (!e.repeat) toggleReading();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const action = actionsRef.current[(e.shiftKey ? "Shift+" : "") + e.code];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [noteName]);
}
