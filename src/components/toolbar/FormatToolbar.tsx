import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  LuBold,
  LuItalic,
  LuList,
  LuPilcrowLeft,
  LuPilcrowRight,
  LuRedo2,
  LuStrikethrough,
  LuUnderline,
  LuUndo2,
} from "react-icons/lu";
import {
  MdOutlineFormatListNumbered,
  MdOutlineFormatListNumberedRtl,
} from "react-icons/md";
import { useActiveEditor } from "../../stores/activeEditor";
import { isRTL } from "../i18next/i18n";
import AlignMenu from "./AlignMenu";
import BlockStyleMenu from "./BlockStyleMenu";
import { HighlightMenu, TextColorMenu } from "./ColorMenus";
import FontSizeMenu from "./FontSizeMenu";
import InsertMenu from "./InsertMenu";
import TableMenu from "./TableMenu";
import ToolButton from "./ToolButton";

/** Reads what the toolbar shows from the editor; `null` while there is none. */
function readState({ editor }: { editor: Editor | null }) {
  if (!editor || editor.isDestroyed) return null;
  const { marks } = editor.schema;
  return {
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
    direction:
      editor.getAttributes("heading").dir ??
      editor.getAttributes("paragraph").dir,
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    underline: editor.isActive("underline"),
    strike: editor.isActive("strike"),
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    inTable: editor.isActive("table"),
    // A tool shows up only when the editor supports its mark.
    hasUnderline: !!marks.underline,
    hasStrike: !!marks.strike,
    hasColor: !!marks.textStyle?.spec.attrs?.color,
    hasHighlight: !!marks.highlight,
  };
}

export const Divider = () => (
  <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-line-strong" />
);

/** Formatting tools for the editor that has the cursor. */
function FormatToolbar() {
  const editor = useActiveEditor((s) => s.editor);
  // useEditorState keeps the state of the first editor it saw until something
  // changes in the next one, so each editor gets its own set of tools.
  return <Tools key={editor?.instanceId ?? "none"} editor={editor} />;
}

function Tools({ editor }: { editor: Editor | null }) {
  const { t, i18n } = useTranslation();
  const rtl = isRTL(i18n.language);
  const state = useEditorState({ editor, selector: readState });

  const off = !editor || !state;
  const run =
    (command: (chain: ReturnType<Editor["chain"]>) => typeof chain) => () => {
      if (editor && !editor.isDestroyed) command(editor.chain().focus()).run();
    };

  return (
    <div
      role="toolbar"
      aria-label={t("toolbar.label")}
      className="flex shrink-0 items-center gap-0.5"
      // Keeps the cursor and the selection in the text while a tool is clicked.
      onMouseDown={(e) => e.preventDefault()}
    >
      <ToolButton
        label={t("toolbar.undo")}
        shortcut="Ctrl+Z"
        icon={<LuUndo2 size={16} className="rtl:-scale-x-100" />}
        disabled={off || !state.canUndo}
        onClick={run((c) => c.undo())}
      />
      <ToolButton
        label={t("toolbar.redo")}
        shortcut="Ctrl+Y"
        icon={<LuRedo2 size={16} className="rtl:-scale-x-100" />}
        disabled={off || !state.canRedo}
        onClick={run((c) => c.redo())}
      />
      <Divider />

      <BlockStyleMenu editor={editor} />
      {editor && <FontSizeMenu editor={editor} />}
      <Divider />

      <ToolButton
        label={t("toolbar.bold")}
        shortcut="Ctrl+B"
        icon={<LuBold size={16} />}
        active={state?.bold}
        disabled={off}
        onClick={run((c) => c.toggleBold())}
      />
      <ToolButton
        label={t("toolbar.italic")}
        shortcut="Ctrl+I"
        icon={<LuItalic size={16} />}
        active={state?.italic}
        disabled={off}
        onClick={run((c) => c.toggleItalic())}
      />
      {state?.hasUnderline && (
        <ToolButton
          label={t("toolbar.underline")}
          shortcut="Ctrl+U"
          icon={<LuUnderline size={16} />}
          active={state.underline}
          onClick={run((c) => c.toggleMark("underline"))}
        />
      )}
      {state?.hasStrike && (
        <ToolButton
          label={t("toolbar.strike")}
          icon={<LuStrikethrough size={16} />}
          active={state.strike}
          onClick={run((c) => c.toggleMark("strike"))}
        />
      )}
      {editor && state?.hasColor && <TextColorMenu editor={editor} />}
      {editor && state?.hasHighlight && <HighlightMenu editor={editor} />}
      <Divider />

      <AlignMenu editor={editor} />
      {(["rtl", "ltr"] as const).map((dir) => (
        <ToolButton
          key={dir}
          label={t("study." + dir)}
          icon={
            dir === "rtl" ? (
              <LuPilcrowLeft size={16} />
            ) : (
              <LuPilcrowRight size={16} />
            )
          }
          disabled={off}
          active={state?.direction === dir}
          onClick={run((c) =>
            c
              .updateAttributes("paragraph", { dir })
              .updateAttributes("heading", { dir }),
          )}
        />
      ))}
      <ToolButton
        label={t("toolbar.bulletList")}
        icon={<LuList size={16} className="rtl:-scale-x-100" />}
        active={state?.bulletList}
        disabled={off}
        onClick={run((c) => c.toggleBulletList())}
      />
      <ToolButton
        label={t("toolbar.orderedList")}
        icon={
          rtl ? (
            <MdOutlineFormatListNumberedRtl size={18} />
          ) : (
            <MdOutlineFormatListNumbered size={18} />
          )
        }
        active={state?.orderedList}
        disabled={off}
        onClick={run((c) => c.toggleOrderedList())}
      />
      {editor && <InsertMenu editor={editor} />}
      {editor && state?.inTable && <TableMenu editor={editor} />}
    </div>
  );
}

export default memo(FormatToolbar);
