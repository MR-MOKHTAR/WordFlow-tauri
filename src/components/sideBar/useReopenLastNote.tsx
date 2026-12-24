import { useEffect, useRef } from "react";
import useFileName from "../contexts/fileName/useFileName";
import useFilesContext from "../contexts/FilesContext/useFilesContext";

const LAST_NOTE_KEY = "wordflow.lastNote";

/** Opens the note that was open when the app was closed. */
export default function useReopenLastNote() {
  const { fileName } = useFileName();
  const { files, openFileWithFetch } = useFilesContext();
  const isListed = Object.keys(files).length > 0;
  const triedRef = useRef(false);

  useEffect(() => {
    if (!isListed || triedRef.current) return;
    triedRef.current = true;

    const last = localStorage.getItem(LAST_NOTE_KEY);
    if (last && files[last]) openFileWithFetch(last);
  }, [isListed, files, openFileWithFetch]);

  useEffect(() => {
    if (fileName) localStorage.setItem(LAST_NOTE_KEY, fileName);
  }, [fileName]);
}
