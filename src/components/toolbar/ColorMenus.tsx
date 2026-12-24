import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useEditorState, type Editor } from "@tiptap/react";
import { LuBaseline, LuHighlighter } from "react-icons/lu";
import clsx from "clsx";
import {
  HIGHLIGHT_COLORS,
  TEXT_COLORS,
  type DocumentColor,
} from "../../design/documentColors";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";
import { editorElement, focusedChain } from "./editorFocus";

type ColorMenuProps = {
  editor: Editor;
  label: string;
  clearLabel: string;
  icon: ReactNode;
  colors: DocumentColor[];
  current: string | null;
  onPick: (value: string | null) => void;
};

function ColorMenu({
  editor,
  label,
  clearLabel,
  icon,
  colors,
  current,
  onPick,
}: ColorMenuProps) {
  const { t } = useTranslation();
  return (
    <Popover
      label={label}
      returnFocusTo={() => editorElement(editor)}
      trigger={<ButtonWithIcon btnSize="sm" label={label} icon={icon} />}
    >
      {(close) => (
        <>
          <div className="grid grid-cols-4 gap-1.5 p-1.5">
            {colors.map((color) => (
              <button
                key={color.id}
                type="button"
                title={t(`colors.${color.id}`)}
                aria-label={t(`colors.${color.id}`)}
                aria-pressed={current === color.value}
                onClick={() => {
                  close();
                  onPick(color.value);
                }}
                style={{ backgroundColor: color.value }}
                className={clsx(
                  "size-7 rounded-full transition-transform duration-100 hover:scale-110",
                  current === color.value &&
                    "ring-2 ring-ink ring-offset-2 ring-offset-pop",
                )}
              />
            ))}
          </div>
          <MenuRow
            onClick={() => {
              close();
              onPick(null);
            }}
          >
            {clearLabel}
          </MenuRow>
        </>
      )}
    </Popover>
  );
}

export function TextColorMenu({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const current = useEditorState({
    editor,
    selector: ({ editor }): string | null =>
      editor.isDestroyed
        ? null
        : (editor.getAttributes("textStyle").color ?? null),
  });
  return (
    <ColorMenu
      editor={editor}
      label={t("toolbar.textColor")}
      clearLabel={t("toolbar.clearColor")}
      icon={<LuBaseline size={16} />}
      colors={TEXT_COLORS}
      current={current}
      onPick={(color) =>
        focusedChain(editor).setMark("textStyle", { color }).run()
      }
    />
  );
}

export function HighlightMenu({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const current = useEditorState({
    editor,
    selector: ({ editor }): string | null =>
      editor.isDestroyed
        ? null
        : (editor.getAttributes("highlight").color ?? null),
  });
  return (
    <ColorMenu
      editor={editor}
      label={t("toolbar.highlight")}
      clearLabel={t("toolbar.clearHighlight")}
      icon={<LuHighlighter size={16} />}
      colors={HIGHLIGHT_COLORS}
      current={current}
      onPick={(color) => {
        const chain = focusedChain(editor);
        if (color) chain.setMark("highlight", { color }).run();
        else chain.unsetMark("highlight").run();
      }}
    />
  );
}
