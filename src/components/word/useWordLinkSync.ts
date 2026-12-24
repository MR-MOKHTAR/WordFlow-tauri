import { useEffect } from "react";
import { forgetUnusedSources } from "../../services/word/cleanUp";
import {
  markWordFileOutdated,
  showWordLink,
  useWordLink,
} from "../../stores/wordLink";
import useFileName from "../contexts/fileName/useFileName";
import useFilesContext from "../contexts/FilesContext/useFilesContext";

/** Keeps track of the Word file of the open note. */
export default function useWordLinkSync() {
  const { fileName } = useFileName();
  const { files } = useFilesContext();
  const isDirty = !!fileName && !!files[fileName]?.isDirty;
  const linkedNote = useWordLink((s) => s.link?.noteId);

  useEffect(() => {
    showWordLink(fileName || null).catch(console.error);
  }, [fileName]);

  useEffect(() => {
    if (isDirty) markWordFileOutdated();
  }, [isDirty, linkedNote]);

  useEffect(() => {
    forgetUnusedSources().catch(console.error);
  }, []);
}
