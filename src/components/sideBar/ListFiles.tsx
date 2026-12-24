import { MouseEvent, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPencil, LuTrash2 } from "react-icons/lu";
import { renameNote, showNote, useNotes } from "../../stores/notes";
import { usePanels } from "../../stores/panels";
import { normalizeText } from "../../Utils/normalizeText";
import FileItem from "./FileItem";

type ListFilesProps = {
  /** Shows only the notes whose name contains this text. */
  query: string;
};

export default function ListFiles({ query }: ListFilesProps) {
  const { t } = useTranslation();
  const { notes, openId } = useNotes();
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);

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

  const commitRename = useCallback((oldName: string, rawName: string) => {
    setRenamingFile(null);
    const newName = rawName.trim();
    if (newName && newName !== oldName) void renameNote(oldName, newName);
  }, []);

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
        action: () => usePanels.getState().setNoteToDelete(file),
      },
    ],
    [t],
  );

  const needle = normalizeText(query);
  const visible = needle
    ? notes.filter(({ name }) => normalizeText(name).includes(needle))
    : notes;

  if (notes.length > 0 && visible.length === 0) {
    return (
      <p className="px-3 py-2 text-xs leading-6 text-ink-muted">
        {t("sidebar.noMatch")}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-px px-2 pb-2">
      {visible.map(({ id, name, isDirty }) => (
        <FileItem
          key={id}
          file={name}
          isActive={id === openId}
          isDirty={isDirty}
          isRenaming={renamingFile === name}
          handleFileClick={showNote}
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
