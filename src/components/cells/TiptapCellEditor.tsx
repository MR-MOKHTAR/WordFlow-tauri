import { EditorContent, type Editor } from "@tiptap/react";
import { memo, useMemo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import useFont from "../contexts/FontModal/useFont";
import { isRTL } from "../i18next/i18n";

type TiptapCellEditorProps = {
  editor: Editor | null;
};

function TiptapCellEditor({ editor }: TiptapCellEditorProps) {
  const { fontSize, fontFamily } = useFont();
  const { i18n } = useTranslation();
  const dir = isRTL(i18n.language) ? "rtl" : "ltr";

  // محاسبه استایل فقط وقتی فونت تغییر کند
  const editorStyle = useMemo(
    (): CSSProperties & Record<"--doc-font", string> => ({
      fontSize: Math.max(12, +fontSize) + "px",
      fontFamily,
      // Stands in for fonts of Word files that aren't installed.
      "--doc-font": `"${fontFamily}"`,
    }),
    [fontSize, fontFamily]
  );

  return (
    <EditorContent
      editor={editor}
      dir={dir}
      className="pt-1 pb-4 whitespace-pre-wrap"
      style={editorStyle}
    />
  );
}

export default memo(TiptapCellEditor);
