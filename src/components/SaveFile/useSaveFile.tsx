import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CellType } from "../Types";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useToast from "../contexts/toast/useToast";
import { saveCells } from "../../services/db/notesRepo";
import { flushCells } from "../cells/editorRegistry";

/** Returns a function that writes a note, including text still being typed, to the database. */
export default function useSaveFile() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { files, updateFileMeta, updateCells } = useFilesContext();

  // همیشه آخرین نسخه‌ها را در ref نگه می‌داریم تا تابع ذخیره از stale closure رنج نبرد
  const filesRef = useRef(files);
  const updateFileMetaRef = useRef(updateFileMeta);
  const updateCellsRef = useRef(updateCells);
  filesRef.current = files;
  updateFileMetaRef.current = updateFileMeta;
  updateCellsRef.current = updateCells;

  const reportFailureRef = useRef(() => {});
  reportFailureRef.current = () => {
    showToast({ type: "error", message: t("toast.saveFailed"), duration: 6000 });
  };

  // Resolves to true once the text is in the database (or there was nothing to save).
  return useCallback(
    async (fileName: string, cellsToSave?: CellType[]): Promise<boolean> => {
      const file = filesRef.current[fileName];
      if (!file?.isLoaded) return true;

      // محتوای زنده‌ی هر سلولِ روی صفحه را قبل از ذخیره flush می‌کنیم
      // (رفع باگ «بار اول ذخیره نمی‌کند» چون state با debounce به‌روز می‌شد).
      const cells = flushCells(cellsToSave ?? file.cells);
      const flushed = new Map(cells.map((cell) => [cell.id, cell]));

      // Before the write, so that edits made while it runs mark the file dirty again.
      updateCellsRef.current(fileName, (prev) =>
        prev.map((cell) => flushed.get(cell.id) ?? cell),
      );
      updateFileMetaRef.current(fileName, { isDirty: false });

      const res = await saveCells(fileName, cells);
      if (res.success) return true;

      console.error("خطا در ذخیره فایل:", res.error);
      updateFileMetaRef.current(fileName, { isDirty: true });
      reportFailureRef.current();
      return false;
    },
    [],
  );
}
