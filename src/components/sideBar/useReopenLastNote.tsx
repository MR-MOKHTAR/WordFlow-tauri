import { useEffect, useRef } from "react";
import useFileName from "../contexts/fileName/useFileName";
import useFilesContext from "../contexts/FilesContext/useFilesContext";

const LAST_NOTE_KEY = "wordflow.lastNote";

/** Opens the note that was open when the app was closed. */
export default function useReopenLastNote() {
  const { fileName, setFileName } = useFileName();
  const { files, openFileWithFetch } = useFilesContext();
  const isListed = Object.keys(files).length > 0;
  const triedRef = useRef(false);
  const fileNameRef = useRef(fileName);
  fileNameRef.current = fileName;

  useEffect(() => {
    if (!isListed || triedRef.current) return;
    triedRef.current = true;

    const last = localStorage.getItem(LAST_NOTE_KEY);
    if (!last || !files[last]) return;
    openFileWithFetch(last).then((opened) => {
      if (!opened) return;
      // A note that was picked by hand in the meantime wins.
      const picked = fileNameRef.current;
      if (picked) openFileWithFetch(picked);
      else setFileName(last);
    });
  }, [isListed, files, openFileWithFetch, setFileName]);

  useEffect(() => {
    if (fileName) localStorage.setItem(LAST_NOTE_KEY, fileName);
  }, [fileName]);
}
