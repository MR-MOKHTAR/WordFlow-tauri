import { useEffect, useRef } from "react";
import { useAppearance } from "../../stores/appearance";
import { usePanels } from "../../stores/panels";
import useFileName from "../contexts/fileName/useFileName";
import useNewFile from "../contexts/newfile/useNewFile";
import useSaveFile from "../SaveFile/useSaveFile";
import { NOTE_SEARCH_ID } from "../sideBar/noteSearchId";

/** Opens the note list if needed and puts the cursor in its search box. */
export function focusNoteSearch() {
  useAppearance.getState().setSidebarOpen(true);
  requestAnimationFrame(() => document.getElementById(NOTE_SEARCH_ID)?.focus());
}

/**
 * Shortcuts of the whole app. They compare `event.code`, the position of the
 * key, so they work the same with a Persian, Arabic or English keyboard.
 */
export default function useShortcuts() {
  const { fileName } = useFileName();
  const { setOpenNewFileModal } = useNewFile();
  const saveFile = useSaveFile({ mode: "instant" });

  const actions: Record<string, () => void> = {
    KeyS: () => fileName && saveFile(fileName),
    KeyN: () => setOpenNewFileModal(true),
    Backslash: () => useAppearance.getState().toggleSidebar(),
    Comma: () => usePanels.getState().setSettingsOpen(true),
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
