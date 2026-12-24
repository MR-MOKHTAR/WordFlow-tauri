import { useTranslation } from "react-i18next";
import { useEditorState, type Editor } from "@tiptap/react";
import { LuChevronDown } from "react-icons/lu";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";
import { editorElement, focusedChain } from "./editorFocus";

const LEVELS = [0, 1, 2, 3, 4] as const;
type Level = (typeof LEVELS)[number];

const labelKeys: Record<Level, string> = {
  0: "heading.normal",
  1: "heading.h1",
  2: "heading.h2",
  3: "heading.h3",
  4: "heading.h4",
};

const previews: Record<Level, string> = {
  0: "",
  1: "text-xl font-bold",
  2: "text-lg font-bold",
  3: "text-base font-bold",
  4: "font-bold",
};

/** Normal text or a heading. Shows the style of the current paragraph. */
export default function BlockStyleMenu({ editor }: { editor: Editor | null }) {
  const { t } = useTranslation();
  const level =
    useEditorState({
      editor,
      selector: ({ editor }): Level =>
        editor && !editor.isDestroyed
          ? (LEVELS.find((l) => l && editor.isActive("heading", { level: l })) ??
            0)
          : 0,
    }) ?? 0;

  const apply = (next: Level) => {
    if (!editor) return;
    const chain = focusedChain(editor);
    if (next === 0) chain.setParagraph().run();
    else chain.setHeading({ level: next }).run();
  };

  return (
    <Popover
      label={t("heading.tooltip")}
      className="min-w-44"
      returnFocusTo={() => editorElement(editor)}
      trigger={
        <button
          type="button"
          disabled={!editor}
          aria-label={t("heading.tooltip")}
          className="flex h-(--control-size) w-28 shrink-0 max-lg:w-20 max-lg:px-1 items-center justify-between gap-1 rounded-control px-2 text-[13px] text-(--control-ink) transition-colors duration-100 hover:bg-(--control-hover) disabled:pointer-events-none disabled:opacity-40"
        >
          <span className="truncate">{t(labelKeys[level])}</span>
          <LuChevronDown size={14} className="shrink-0 max-lg:hidden" />
        </button>
      }
    >
      {(close) =>
        LEVELS.map((item) => (
          <MenuRow
            key={item}
            selected={item === level}
            onClick={() => {
              close();
              apply(item);
            }}
          >
            <span className={previews[item]}>{t(labelKeys[item])}</span>
          </MenuRow>
        ))
      }
    </Popover>
  );
}
