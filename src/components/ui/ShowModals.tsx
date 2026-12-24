import DeleteModal from "./DeleteModal";
import useDeleteFile from "../contexts/DeleteFileModal/useDeleteFile";
import useRemoveCell from "../contexts/cell/useRemoveCell";
import { useCellsContext } from "../contexts/cell/useCellsContext";
import useSaveFile from "../SaveFile/useSaveFile";
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import PdfModal from "../word/PdfModal";
import NewFileModal from "./NewFileModal";
import QuestionModal from "./QuestionModal";
import useNewFile from "../contexts/newfile/useNewFile";
import useFilesContext from "../contexts/FilesContext/useFilesContext";

function ShowModals() {
  const { t } = useTranslation();
  const {
    openDeleteFileModal,
    closeFileModal,
    selectedFile,
    removeFileHandler,
  } = useDeleteFile();
  const { openRemoveCellModal, setOpenRemoveCellModal, CellID } =
    useRemoveCell();
  const { cells, setCells } = useCellsContext();
  const { activeFile } = useFilesContext();

  const saveFile = useSaveFile({
    mode: "instant",
    debounceDelay: 1000,
  });

  const { openNewFileModal } = useNewFile();

  const removeCellHandler = useCallback(
    (cellId: string) => {
      const remaining = cells.filter((cell) => cell.id !== cellId);
      setCells(remaining);

      if (activeFile) saveFile(activeFile, remaining);

      localStorage.removeItem(cellId);
    },
    [activeFile, cells, saveFile, setCells],
  );

  return (
    <div>
      {openDeleteFileModal && (
        <DeleteModal
          title={t("delete.file")}
          onClose={closeFileModal}
          onConfirm={() => {
            if (selectedFile) removeFileHandler(selectedFile);
          }}
        />
      )}
      {openRemoveCellModal && (
        <DeleteModal
          title={t("delete.note")}
          onClose={() => setOpenRemoveCellModal(false)}
          onConfirm={() => {
            if (CellID) removeCellHandler(CellID);
            setOpenRemoveCellModal(false);
          }}
        />
      )}
      {openNewFileModal && <NewFileModal />}
      <PdfModal />
      <QuestionModal />
    </div>
  );
}

export default React.memo(ShowModals);
