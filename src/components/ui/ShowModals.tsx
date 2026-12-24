import { memo } from "react";
import { useTranslation } from "react-i18next";
import { deleteNote } from "../../stores/notes";
import { usePanels } from "../../stores/panels";
import PdfModal from "../word/PdfModal";
import DeleteModal from "./DeleteModal";
import NewFileModal from "./NewFileModal";
import QuestionModal from "./QuestionModal";

function ShowModals() {
  const { t } = useTranslation();
  const { newNoteOpen, noteToDelete, setNoteToDelete } = usePanels();

  return (
    <div>
      {noteToDelete !== null && (
        <DeleteModal
          title={t("delete.file")}
          onClose={() => setNoteToDelete(null)}
          onConfirm={() => {
            setNoteToDelete(null);
            void deleteNote(noteToDelete);
          }}
        />
      )}
      {newNoteOpen && <NewFileModal />}
      <PdfModal />
      <QuestionModal />
    </div>
  );
}

export default memo(ShowModals);
