import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { createNote, showNote } from "../../stores/notes";
import { usePanels } from "../../stores/panels";
import { notify } from "../../stores/toast";
import MyModal from "./MyModal";
import UnifiedButton from "./Buttons/UnifiedButton";

function NewFileModal() {
  const { t } = useTranslation();
  const [fileName, setFileName] = useState("");
  const onClose = () => usePanels.getState().setNewNoteOpen(false);
  const name = fileName.trim();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name) return;
    const result = await createNote(name);
    // The window stays open, so that another name can be given.
    if (!result.success) return notify("error", result.error);
    onClose();
    await showNote(name);
  };

  return (
    <MyModal onClose={onClose} contentSize="sm" hasXbtn={false}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label htmlFor="new-note-name" className="font-bold">
          {t("newFile.title")}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="new-note-name"
            type="text"
            autoFocus
            dir={fileName ? "auto" : undefined}
            autoComplete="off"
            value={fileName}
            placeholder={t("newFile.placeholder")}
            onChange={(e) => setFileName(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-sm outline-none placeholder:text-ink-faint focus:border-accent-text"
          />
          <UnifiedButton type="submit" variant="contained" disabled={!name}>
            {t("newFile.create")}
          </UnifiedButton>
        </div>
      </form>
    </MyModal>
  );
}

export default NewFileModal;
