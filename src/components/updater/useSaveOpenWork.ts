import { useCallback, useRef } from "react";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useSaveFile from "../SaveFile/useSaveFile";

/**
 * Stores every open note before the app is closed for an update, and rejects
 * when one of them can't be stored.
 */
export default function useSaveOpenWork() {
  const { files, activeFile } = useFilesContext();
  const saveFile = useSaveFile({ mode: "instant" });
  const latest = useRef({ files, activeFile });
  latest.current = { files, activeFile };

  return useCallback(async () => {
    const { files, activeFile } = latest.current;
    for (const [name, file] of Object.entries(files)) {
      // The active note may hold typing that is not marked dirty yet.
      if (!file.isDirty && name !== activeFile) continue;
      if (!(await saveFile(name))) throw new Error(`"${name}" was not saved`);
    }
  }, [saveFile]);
}
