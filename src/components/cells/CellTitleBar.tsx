import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import debounce from "lodash.debounce";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/react";
import { LuCheck, LuChevronDown, LuCopy, LuTrash2 } from "react-icons/lu";
import clsx from "clsx";
import useRemoveCell from "../contexts/cell/useRemoveCell";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import { setCellFlush, clearCellFlush } from "./editorRegistry";

type CellTitleBarProps = {
  index: number;
  cellId: string;
  editor: Editor | null;
  initialTitle: string;
  onTitleUpdate: (title: string) => void;
  isOpen: boolean;
  onToggle: () => void;
};

/** Title row of a section. Its buttons appear while the pointer is on the section. */
function CellTitleBar({
  index,
  cellId,
  editor,
  initialTitle,
  onTitleUpdate,
  isOpen,
  onToggle,
}: CellTitleBarProps) {
  const { t, i18n } = useTranslation();
  const { setCellID, setOpenRemoveCellModal } = useRemoveCell();
  const [copied, setCopied] = useState(false);
  const [title, setTitle] = useState(initialTitle);

  // Keep local state in sync when the underlying cell changes (e.g. file switch).
  useEffect(() => {
    setTitle(initialTitle);
  }, [initialTitle]);

  // آخرین مقدار title را در ref نگه می‌داریم تا flush هنگام ذخیره بخواندش.
  const titleRef = useRef(title);
  titleRef.current = title;

  const onTitleUpdateRef = useRef(onTitleUpdate);
  useEffect(() => {
    onTitleUpdateRef.current = onTitleUpdate;
  }, [onTitleUpdate]);

  const debouncedUpdate = useMemo(
    () =>
      debounce((newTitle: string) => {
        onTitleUpdateRef.current(newTitle);
      }, 1000),
    [],
  );

  // ثبت عنوانِ زنده در رجیستری تا ذخیره همیشه آخرین عنوان را بگیرد.
  useEffect(() => {
    setCellFlush(cellId, {
      getTitle: () => titleRef.current,
      cancelTitle: () => debouncedUpdate.cancel(),
    });
    return () => clearCellFlush(cellId, ["getTitle", "cancelTitle"]);
  }, [cellId, debouncedUpdate]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newTitle = e.target.value;
      setTitle(newTitle);
      debouncedUpdate(newTitle);
    },
    [debouncedUpdate],
  );

  const copyText = useCallback(async () => {
    if (!editor || editor.isDestroyed) return;
    await navigator.clipboard.writeText(editor.getText({ blockSeparator: "\n" }));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [editor]);

  const askToDelete = useCallback(() => {
    setCellID(cellId);
    setOpenRemoveCellModal(true);
  }, [cellId, setCellID, setOpenRemoveCellModal]);

  const number = (index + 1).toLocaleString(i18n.language);

  return (
    <div className="flex h-10 items-center gap-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-label={t(isOpen ? "cell.collapse" : "cell.expand")}
        className="-ms-6 flex size-5 shrink-0 items-center justify-center rounded text-ink-faint hover:bg-hover hover:text-ink"
      >
        <LuChevronDown
          size={16}
          className={clsx(
            "transition-transform duration-100",
            !isOpen && "ltr:-rotate-90 rtl:rotate-90",
          )}
        />
      </button>
      <input
        type="text"
        value={title}
        onChange={handleChange}
        placeholder={t("cell.titlePlaceholder", { number })}
        aria-label={t("cell.titlePlaceholder", { number })}
        dir={title ? "auto" : undefined}
        className="min-w-0 flex-1 bg-transparent text-[15px] font-bold text-accent-text outline-none placeholder:font-normal placeholder:text-ink-faint rtl:text-right"
      />
      <div
        className={clsx(
          "flex shrink-0 items-center transition-opacity duration-100 group-hover:opacity-100 focus-within:opacity-100",
          copied ? "opacity-100" : "opacity-0",
        )}
      >
        <ButtonWithIcon
          btnSize="sm"
          label={t("cell.copy")}
          onClick={copyText}
          icon={copied ? <LuCheck size={15} /> : <LuCopy size={15} />}
        />
        <ButtonWithIcon
          btnSize="sm"
          variant="delete"
          label={t("cell.delete")}
          onClick={askToDelete}
          icon={<LuTrash2 size={15} />}
        />
      </div>
    </div>
  );
}

export default memo(CellTitleBar);
