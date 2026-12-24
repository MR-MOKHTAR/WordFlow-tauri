import { MouseEvent, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPencil, LuTrash2 } from "react-icons/lu";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useFileName from "../contexts/fileName/useFileName";
import useDeleteFile from "../contexts/DeleteFileModal/useDeleteFile";
import useToast from "../contexts/toast/useToast";
import useSaveFile from "../SaveFile/useSaveFile";
import { renameNote } from "../../services/db/notesRepo";
import { normalizeText } from "../../Utils/normalizeText";
import FileItem from "./FileItem";

type ListFilesProps = {
  /** Shows only the notes whose name contains this text. */
  query: string;
};

export default function ListFiles({ query }: ListFilesProps) {
  const { t } = useTranslation();
  const saveFile = useSaveFile({ mode: "instant" });
  const { fileName, setFileName } = useFileName();
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);

  const { files, activeFile, closeFile, openFileWithFetch, renameFile } =
    useFilesContext();
  const { setSelectedFile, setOpenDeleteFileModal } = useDeleteFile();
  const { setToast, setIsShowToast } = useToast();

  const showToast = useCallback(
    (message: string, type: "success" | "error") => {
      setToast({ message, type });
      setIsShowToast(true);
      setTimeout(() => setIsShowToast(false), 3000);
    },
    [setToast, setIsShowToast],
  );

  const handleFileClick = useCallback(
    async (file: string) => {
      const prevFile = activeFile;

      // فایل قبلی را (در صورت تغییر) ببند تا ذخیره و حافظه‌اش آزاد شود.
      // ذخیره باید پیش از عوض شدن صفحه شروع شود تا متن زندهٔ ادیتورها را بخواند.
      if (prevFile && prevFile !== file && files[prevFile]?.isDirty) {
        void closeFile(prevFile, saveFile);
      }

      if (await openFileWithFetch(file)) setFileName(file);
      else showToast(t("toast.loadFailed", { name: file }), "error");
    },
    [
      activeFile,
      files,
      openFileWithFetch,
      setFileName,
      closeFile,
      saveFile,
      showToast,
      t,
    ],
  );

  // کلیک روی سه‌نقطه‌ی گوشه
  const handleMenuToggle = useCallback(
    (e: MouseEvent<HTMLButtonElement>, file: string) => {
      e.stopPropagation();
      setAnchorEl(e.currentTarget);
      setMenuPos(null);
      setMenuOpen((prev) => (prev === file ? null : file));
    },
    [],
  );

  // راست‌کلیک روی خود آیتم → منو در محل نشانگر
  const handleContextMenu = useCallback(
    (e: MouseEvent<HTMLLIElement>, file: string) => {
      e.preventDefault();
      e.stopPropagation();
      setMenuPos({ x: e.clientX, y: e.clientY });
      setAnchorEl(null);
      setMenuOpen(file);
    },
    [],
  );

  const commitRename = useCallback(
    async (oldName: string, rawName: string) => {
      setRenamingFile(null);
      const newName = rawName.trim().replace(/\.json$/i, "");
      if (!newName || newName === oldName) return;
      if (files[newName]) {
        showToast(t("toast.fileExists"), "error");
        return;
      }

      const res = await renameNote(oldName, newName);
      if (!res.success) {
        showToast(res.error || t("toast.fileCreateError"), "error");
        return;
      }
      renameFile(oldName, newName);
      if (fileName === oldName) setFileName(newName);
      showToast(t("toast.fileRenamed", { name: newName }), "success");
    },
    [files, fileName, renameFile, setFileName, showToast, t],
  );

  const cancelRename = useCallback(() => setRenamingFile(null), []);

  const getMenuItems = useCallback(
    (file: string) => [
      {
        label: t("contextMenu.rename"),
        icon: <LuPencil />,
        action: () => setRenamingFile(file),
      },
      {
        label: t("contextMenu.delete"),
        icon: <LuTrash2 />,
        danger: true,
        action: () => {
          setSelectedFile(file);
          setOpenDeleteFileModal(true);
        },
      },
    ],
    [t, setSelectedFile, setOpenDeleteFileModal],
  );

  const names = Object.keys(files);
  const needle = normalizeText(query);
  const visible = needle
    ? names.filter((name) => normalizeText(name).includes(needle))
    : names;

  if (names.length > 0 && visible.length === 0) {
    return (
      <p className="px-3 py-2 text-xs leading-6 text-ink-muted">
        {t("sidebar.noMatch")}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-px px-2 pb-2">
      {visible.map((file) => (
        <FileItem
          key={file}
          file={file}
          isActive={file === fileName}
          isDirty={files[file].isDirty}
          isRenaming={renamingFile === file}
          handleFileClick={handleFileClick}
          handleMenuToggle={handleMenuToggle}
          handleContextMenu={handleContextMenu}
          onCommitRename={commitRename}
          onCancelRename={cancelRename}
          getMenuItems={getMenuItems}
          anchorEl={anchorEl}
          menuPos={menuPos}
          menuOpen={menuOpen}
          setMenuOpen={setMenuOpen}
        />
      ))}
    </ul>
  );
}
