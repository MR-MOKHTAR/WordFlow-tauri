import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CellType } from "../Types";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useToast from "../contexts/toast/useToast";
import { saveCells } from "../../services/db/notesRepo";
import { flushCells } from "../cells/editorRegistry";

type Mode = "instant" | "debounce" | "throttle";

interface SaveFileOptions {
  mode?: Mode;
  debounceDelay?: number;
  throttleDelay?: number;
}

export default function useSaveFile({
  mode = "instant",
  debounceDelay = 1000,
  throttleDelay = 5000,
}: SaveFileOptions = {}) {
  const { t } = useTranslation();
  const { setToast, setIsShowToast } = useToast();
  const { files, updateFileMeta, updateCells } = useFilesContext();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRunRef = useRef<number>(0);

  // همیشه آخرین نسخه‌ها را در ref نگه می‌داریم تا saveAction از stale closure رنج نبرد
  const filesRef = useRef(files);
  const updateFileMetaRef = useRef(updateFileMeta);
  const updateCellsRef = useRef(updateCells);
  filesRef.current = files;
  updateFileMetaRef.current = updateFileMeta;
  updateCellsRef.current = updateCells;

  const reportFailureRef = useRef(() => {});
  reportFailureRef.current = () => {
    setToast({ type: "error", message: t("toast.saveFailed"), duration: 6000 });
    setIsShowToast(true);
  };

  // Resolves to true once the text is in the database (or there was nothing to save).
  const saveAction = useCallback(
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

  // تابعی برمی‌گردانیم که روی هر فایل قابل صدا زدن است و promise را برمی‌گرداند
  return useCallback(
    (fileName: string, cells?: CellType[]): Promise<boolean> => {
      const now = Date.now();

      if (mode === "instant") {
        return saveAction(fileName, cells);
      } else if (mode === "debounce") {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          saveAction(fileName, cells);
        }, debounceDelay);
        return Promise.resolve(true);
      } else {
        // throttle
        if (now - lastRunRef.current >= throttleDelay) {
          lastRunRef.current = now;
          return saveAction(fileName, cells);
        }
        return Promise.resolve(true);
      }
    },
    [mode, debounceDelay, throttleDelay, saveAction],
  );
}
