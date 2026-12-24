import { useEffect, useRef } from "react";
import { useActiveEditor } from "../../stores/activeEditor";
import { useAppearance } from "../../stores/appearance";
import { openFindBar } from "../../stores/find";
import { useOpenNoteName } from "../../stores/notes";
import { usePanels } from "../../stores/panels";
import { stepSize } from "../editor/textLook";
import useMakePdf from "../word/useMakePdf";
import useOpenWord from "../word/useOpenWord";
import useSaveNote from "../word/useSaveNote";
import useWriteWord from "../word/useWriteWord";
import { NOTE_SEARCH_ID } from "../sideBar/noteSearchId";

/** Opens the note list if needed and puts the cursor in its search box. */
export function focusNoteSearch() {
  useAppearance.getState().setSidebarOpen(true);
  requestAnimationFrame(() => document.getElementById(NOTE_SEARCH_ID)?.focus());
}

/** Makes the selected text larger or smaller by a point. */
function changeSize(step: 1 | -1) {
  const { editor } = useActiveEditor.getState();
  if (editor?.isFocused) stepSize(editor, step);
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
    BracketRight: () => changeSize(1),
    BracketLeft: () => changeSize(-1),
    Comma: () => usePanels.getState().setSettingsOpen(true),
    // Without a note there is no text to search, but there are notes to find.
    KeyF: () => (noteName ? openFindBar(false) : focusNoteSearch()),
    KeyH: () => noteName && openFindBar(true),
    "Shift+KeyF": focusNoteSearch,
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const action = actionsRef.current[(e.shiftKey ? "Shift+" : "") + e.code];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
