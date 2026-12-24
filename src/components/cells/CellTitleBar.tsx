import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import debounce from "lodash.debounce";
import { useTranslation } from "react-i18next";
import { formatNumber } from "../../Utils/numberUtils";
import { setCellFlush, clearCellFlush } from "./editorRegistry";

type CellTitleBarProps = {
  index: number;
  cellId: string;
  initialTitle: string;
  onTitleUpdate: (title: string) => void;
};

/**
 * Editable title shown ABOVE the cell card (not on top of the toolbar).
 * Carries the cell number badge.
 */
function CellTitleBar({
  index,
  cellId,
  initialTitle,
  onTitleUpdate,
}: CellTitleBarProps) {
  const { t } = useTranslation();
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

  return (
    <div className="flex items-center gap-2 mb-1.5 ps-0.5">
      <span
        className="flex items-center justify-center w-6 h-6 shrink-0 rounded-full
          bg-primary-light/10 dark:bg-primary-dark/15 text-primary-light dark:text-primary-dark
          text-xs font-bold select-none"
        title={t("cell.number", { index: index + 1 })}
      >
        {formatNumber(index + 1)}
      </span>
      <input
        type="text"
        value={title}
        onChange={handleChange}
        placeholder={t("cell.titlePlaceholder")}
        dir="auto"
        className="flex-1 min-w-0 bg-transparent text-sm font-medium outline-none border-none
          text-gray-600 dark:text-gray-300 placeholder:text-gray-400 dark:placeholder:text-gray-500
          focus:text-primary-light dark:focus:text-primary-dark transition-colors"
      />
    </div>
  );
}

export default memo(CellTitleBar);
