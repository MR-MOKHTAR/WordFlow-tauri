import { FC, memo, ReactNode, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DeleteFileContext } from "../contexts";
import useFilesContext from "../FilesContext/useFilesContext";
import useToast from "../toast/useToast";
import { deleteNote } from "../../../services/db/notesRepo";

type PropsType = {
  children: ReactNode;
};

const DeletedFileContext: FC<PropsType> = ({ children }) => {
  const [openDeleteFileModal, setOpenDeleteFileModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const { t } = useTranslation();
  const { removeFile, files } = useFilesContext();
  const { showToast } = useToast();

  const closeFileModal = useCallback(() => setOpenDeleteFileModal(false), []);

  const removeFileHandler = useCallback(
    async (file: string) => {
      closeFileModal();

      const res = await deleteNote(file);
      if (!res.success) {
        showToast({ type: "error", message: t("toast.fileDeleteError") });
        return;
      }

      // حذف وضعیت باز/بستهٔ سلول‌ها از localStorage
      for (const cell of files[file]?.cells ?? []) {
        localStorage.removeItem(cell.id);
      }
      removeFile(file);
      showToast({
        type: "success",
        message: t("toast.fileDeleted", { name: file }),
      });
    },
    [closeFileModal, files, removeFile, showToast, t]
  );

  const value = useMemo(
    () => ({
      openDeleteFileModal,
      setOpenDeleteFileModal,
      closeFileModal,
      removeFileHandler,
      selectedFile,
      setSelectedFile,
    }),
    [openDeleteFileModal, closeFileModal, removeFileHandler, selectedFile]
  );

  return (
    <DeleteFileContext.Provider value={value}>
      {children}
    </DeleteFileContext.Provider>
  );
};

export default memo(DeletedFileContext);
