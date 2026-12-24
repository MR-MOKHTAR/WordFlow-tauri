import { useCallback } from "react";
import { loadWordLink } from "../../services/db/wordLinks";
import { chooseTarget } from "../../services/word/choosePath";
import { exportPdf, failureOf } from "../../services/word/wordFiles";
import { usePdfExport } from "../../stores/pdfExport";
import useConfirmReplace from "./useConfirmReplace";
import useNoteDocument from "./useNoteDocument";

/** Makes a PDF of a note. `retryPath` skips the question where to save it. */
export default function useMakePdf() {
  const confirmReplace = useConfirmReplace();
  const readNote = useNoteDocument();

  return useCallback(
    async (note: string, retryPath?: string) => {
      const path =
        retryPath ?? (await chooseTarget(note, "pdf", confirmReplace));
      if (!path) return;
      usePdfExport.setState({ status: "working", note, path });
      try {
        const document = await readNote(note);
        if (!document) throw new Error("The note could not be read");
        const key = (await loadWordLink(note))?.key ?? null;
        const request = { path, title: note, ...document };
        await exportPdf({ ...request, key }).catch((error) => {
          // Without the opened file, the text still makes a plain PDF.
          if (failureOf(error) !== "sourceMissing") throw error;
          return exportPdf({ ...request, key: null });
        });
        usePdfExport.setState({ status: "done" });
      } catch (error) {
        console.error(error);
        usePdfExport.setState({ status: "failed" });
      }
    },
    [confirmReplace, readNote],
  );
}
