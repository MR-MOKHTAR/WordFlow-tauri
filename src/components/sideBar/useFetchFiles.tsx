import { useCallback } from "react";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import { listNotes } from "../../services/db/notesRepo";

export default function useFetchFiles() {
  const { registerFiles } = useFilesContext();

  const fetchFiles = useCallback(async () => {
    try {
      registerFiles(await listNotes());
    } catch (err) {
      console.error(err);
    }
  }, [registerFiles]);

  return fetchFiles;
}
