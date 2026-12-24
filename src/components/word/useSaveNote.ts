import { useCallback } from "react";
import useFileName from "../contexts/fileName/useFileName";
import useSaveFile from "../SaveFile/useSaveFile";
import { useWordLink } from "../../stores/wordLink";
import useWriteWord from "./useWriteWord";

/** What Ctrl+S does: saves the note, and the Word file that it belongs to. */
export default function useSaveNote() {
  const { fileName } = useFileName();
  const saveFile = useSaveFile({ mode: "instant" });
  const writeWord = useWriteWord();

  return useCallback(async () => {
    if (!fileName || !(await saveFile(fileName))) return;
    const { note, link } = useWordLink.getState();
    if (note === fileName && link && (link.pending || !link.path)) {
      await writeWord(fileName);
    }
  }, [fileName, saveFile, writeWord]);
}
