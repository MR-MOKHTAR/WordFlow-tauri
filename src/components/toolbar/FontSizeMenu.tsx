import { useEditorState, type Editor } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";
import { editorElement, focusedChain } from "./editorFocus";

const sizes = [
  8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 72,
];

/** A document mark in Word points, independent of screen zoom. */
export default function FontSizeMenu({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const size = useEditorState({
    editor,
    selector: ({ editor }): string | null =>
      editor.isDestroyed
        ? null
        : (editor.getAttributes("textStyle").fontSize ?? null),
  });
  return (
    <Popover
      label={t("study.size")}
      className="w-36"
      returnFocusTo={() => editorElement(editor)}
      trigger={
        <button
          type="button"
          aria-label={t("study.size")}
          title={t("study.size")}
          className="flex h-7 w-16 shrink-0 items-center justify-between gap-1 rounded-control border border-line-strong bg-surface px-1.5 text-xs text-ink"
        >
          <span dir="ltr" className="flex-1 truncate">
            {size ?? "Aa"}
          </span>
          <LuChevronDown size={12} />
        </button>
      }
    >
      {(close) => (
        <>
          <MenuRow
            selected={!size}
            onClick={() => {
              close();
              focusedChain(editor)
                .setMark("textStyle", { fontSize: null })
                .removeEmptyTextStyle()
                .run();
            }}
          >
            {t("study.inherit")}
          </MenuRow>
          <div
            className="mt-1 grid grid-cols-3 gap-1 border-t border-line pt-1"
            dir="ltr"
          >
            {sizes.map((pt) => (
              <button
                key={pt}
                type="button"
                aria-pressed={size === pt + "pt"}
                className="h-8 rounded-control hover:bg-hover aria-pressed:bg-accent-soft aria-pressed:text-accent-text"
                onClick={() => {
                  close();
                  focusedChain(editor)
                    .setMark("textStyle", { fontSize: pt + "pt" })
                    .run();
                }}
              >
                {pt}
              </button>
            ))}
          </div>
        </>
      )}
    </Popover>
  );
}
