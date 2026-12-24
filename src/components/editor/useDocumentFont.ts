import type { CSSProperties } from "react";
import { fontStack } from "../../design/documentFonts";
import { useTextFont } from "../../stores/textFont";
import { useWordLink } from "../../stores/wordLink";

type DocumentStyle = CSSProperties & Record<`--${string}`, string>;

/**
 * The font of text that has none of its own: the one of the Word file that the
 * note was opened from, or else the one of the settings.
 */
export default function useDocumentFont(): DocumentStyle {
  const { fontFamily, fontSize } = useTextFont();
  const fonts = useWordLink((s) => s.fonts);

  const style: DocumentStyle = {
    fontSize: Math.max(12, Number(fontSize)),
    fontFamily,
    // Stands in for fonts of Word files that aren't installed.
    "--doc-font": `"${fontFamily}"`,
  };
  fonts?.forEach((base, level) => {
    if (!base) return;
    const family = base.font ? fontStack(base.font) : "var(--doc-font)";
    if (level === 0) {
      style.fontSize = `${base.size}pt`;
      style.fontFamily = family;
    } else {
      style[`--h${level}-size`] = `${base.size}pt`;
      style[`--h${level}-font`] = family;
    }
  });
  return style;
}
