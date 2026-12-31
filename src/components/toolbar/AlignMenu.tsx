import { useTranslation } from "react-i18next";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  LuAlignCenter,
  LuAlignRight,
  LuAlignJustify,
  LuAlignLeft,
} from "react-icons/lu";
import { isRTL } from "../i18next/i18n";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import Popover from "../ui/Popover";
import { editorElement, focusedChain } from "./editorFocus";

const ALIGNMENTS = [
  { value: "right", Icon: LuAlignRight },
  { value: "center", Icon: LuAlignCenter },
  { value: "left", Icon: LuAlignLeft },
  { value: "justify", Icon: LuAlignJustify },
] as const;
type Alignment = (typeof ALIGNMENTS)[number]["value"];

export default function AlignMenu({ editor }: { editor: Editor | null }) {
  const { t, i18n } = useTranslation();
  const fallback: Alignment = isRTL(i18n.language) ? "right" : "left";
  const current =
    useEditorState({
      editor,
      selector: ({ editor }): Alignment =>
        (editor &&
          !editor.isDestroyed &&
          ALIGNMENTS.find((a) => editor.isActive({ textAlign: a.value }))
            ?.value) ||
        (editor?.isActive({ dir: "ltr" })
          ? "left"
          : editor?.isActive({ dir: "rtl" })
            ? "right"
            : fallback),
    }) ?? fallback;
  const CurrentIcon = ALIGNMENTS.find((a) => a.value === current)!.Icon;

  return (
    <Popover
      label={t("align.tooltip")}
      className="flex gap-0.5"
      returnFocusTo={() => editorElement(editor)}
      trigger={
        <ButtonWithIcon
          btnSize="sm"
          disabled={!editor}
          label={t("align.tooltip")}
          icon={<CurrentIcon size={16} />}
        />
      }
    >
      {(close) =>
        ALIGNMENTS.map(({ value, Icon }) => (
          <ButtonWithIcon
            key={value}
            btnSize="md"
            label={t(`align.${value}`)}
            active={value === current}
            icon={<Icon size={17} />}
            onClick={() => {
              close();
              if (editor) focusedChain(editor).setTextAlign(value).run();
            }}
          />
        ))
      }
    </Popover>
  );
}
