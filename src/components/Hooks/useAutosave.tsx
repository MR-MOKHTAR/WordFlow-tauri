import { useEffect, useRef } from "react";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useSaveFile from "../SaveFile/useSaveFile";

const DELAY = 800;

/**
 * Saves the open note shortly after a change. Typing reaches `cells` only after
 * a pause (see CellWrapper), so this doesn't write on every key press.
 */
export default function useAutosave() {
  const { files, activeFile } = useFilesContext();
  const saveFile = useSaveFile({ mode: "instant" });
  const file = activeFile ? files[activeFile] : undefined;
  const isDirtyRef = useRef(false);
  isDirtyRef.current = !!file?.isDirty;

  useEffect(() => {
    if (!activeFile || !isDirtyRef.current) return;
    const timer = setTimeout(() => saveFile(activeFile), DELAY);
    return () => clearTimeout(timer);
  }, [activeFile, file?.cells, saveFile]);
}
