import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis, LuFileText } from "react-icons/lu";
import clsx from "clsx";
import ContextMenu, { type MenuItem } from "../ui/ContextMenu";

type FileItemProps = {
  file: string;
  isActive: boolean;
  isDirty: boolean;
  isRenaming: boolean;
  handleFileClick: (file: string) => void;
  handleMenuToggle: (
    e: React.MouseEvent<HTMLButtonElement>,
    file: string,
  ) => void;
  handleContextMenu: (e: React.MouseEvent<HTMLLIElement>, file: string) => void;
  onCommitRename: (oldName: string, newName: string) => void;
  onCancelRename: () => void;
  getMenuItems: (file: string) => MenuItem[];
  anchorEl: HTMLElement | null;
  menuPos: { x: number; y: number } | null;
  menuOpen: string | null;
  setMenuOpen: React.Dispatch<React.SetStateAction<string | null>>;
};

const FileItem = React.memo(
  ({
    file,
    isActive,
    isDirty,
    isRenaming,
    handleFileClick,
    handleMenuToggle,
    handleContextMenu,
    onCommitRename,
    onCancelRename,
    getMenuItems,
    anchorEl,
    menuPos,
    menuOpen,
    setMenuOpen,
  }: FileItemProps) => {
    const { t } = useTranslation();
    const isMenuOpen = menuOpen === file;
    const onCloseMenu = useCallback(() => setMenuOpen(null), [setMenuOpen]);

    const onContextMenu = useCallback(
      (e: React.MouseEvent<HTMLLIElement>) => {
        if (!isRenaming) handleContextMenu(e, file);
      },
      [file, handleContextMenu, isRenaming],
    );

    const onRenameKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLInputElement>) => {
        e.stopPropagation();
        if (e.key === "Enter") onCommitRename(file, e.currentTarget.value);
        else if (e.key === "Escape") onCancelRename();
      },
      [file, onCommitRename, onCancelRename],
    );

    if (isRenaming) {
      return (
        <li>
          <input
            autoFocus
            dir="auto"
            defaultValue={file}
            aria-label={t("contextMenu.rename")}
            onKeyDown={onRenameKeyDown}
            onBlur={(e) => onCommitRename(file, e.currentTarget.value)}
            onFocus={(e) => e.currentTarget.select()}
            className="h-8 w-full rounded-control border border-accent-text bg-surface px-2 text-sm outline-none"
          />
        </li>
      );
    }

    return (
      <li
        onContextMenu={onContextMenu}
        className={clsx(
          "group flex h-9 items-center rounded-control transition-colors duration-100",
          isActive
            ? "bg-accent-soft font-medium text-accent-text"
            : "text-ink hover:bg-hover",
        )}
      >
        <button
          type="button"
          title={file}
          aria-current={isActive || undefined}
          onClick={() => handleFileClick(file)}
          className="h-full min-w-0 flex-1 truncate rounded-control px-2 text-start text-sm"
        >
          <LuFileText size={15} className="me-2 inline-block opacity-75" />
          <bdi>{file}</bdi>
        </button>

        <span className="relative flex size-7 shrink-0 items-center justify-center">
          {isDirty && (
            <span
              title={t("save.unsaved")}
              className="size-2 rounded-full bg-accent group-hover:hidden"
            />
          )}
          <button
            type="button"
            aria-label={t("sidebar.noteMenu", { name: file })}
            aria-expanded={isMenuOpen}
            onClick={(e) => handleMenuToggle(e, file)}
            className={clsx(
              "absolute inset-0.5 flex items-center justify-center rounded-[5px] hover:bg-hover focus-visible:opacity-100",
              isMenuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100",
            )}
          >
            <LuEllipsis size={16} />
          </button>
        </span>

        <ContextMenu
          anchorEl={anchorEl}
          anchorPosition={menuPos}
          open={isMenuOpen}
          onClose={onCloseMenu}
          items={getMenuItems(file)}
        />
      </li>
    );
  },
);

FileItem.displayName = "FileItem";

export default FileItem;
