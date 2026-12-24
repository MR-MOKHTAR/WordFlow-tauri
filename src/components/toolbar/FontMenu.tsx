import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/react";
import { LuChevronDown, LuMinus, LuPlus } from "react-icons/lu";
import { FONTS, fontLabel, ownFontName } from "../../design/documentFonts";
import { systemFonts } from "../../services/systemFonts";
import { useTextFont } from "../../stores/textFont";
import { useWordLink } from "../../stores/wordLink";
import { normalizeText } from "../../Utils/normalizeText";
import {
  clearFont,
  readLook,
  setFont,
  setSize,
  stepSize,
} from "../editor/textLook";
import ButtonWithIcon from "../ui/Buttons/ButtonWithIcon";
import MenuRow from "../ui/MenuRow";
import Popover from "../ui/Popover";
import { editorElement } from "./editorFocus";

/** Font and size of the selected text, kept up to date. */
function useLook(editor: Editor) {
  const [look, setLook] = useState<ReturnType<typeof readLook> | null>(null);
  // Text without a font of its own follows the settings or the Word file.
  const settings = useTextFont();
  const wordFonts = useWordLink((s) => s.fonts);

  useEffect(() => {
    const update = () => {
      if (editor.isDestroyed) return;
      const next = readLook(editor);
      setLook((old) =>
        old?.font === next.font && old.size === next.size ? old : next,
      );
    };
    update();
    editor.on("transaction", update);
    return () => void editor.off("transaction", update);
  }, [editor, settings, wordFonts]);

  return look;
}

/** Font and size for a part of the text. */
export default function FontMenu({ editor }: { editor: Editor }) {
  const { t, i18n } = useTranslation();
  const look = useLook(editor);
  const font = look?.font ? fontLabel(look.font) : "";
  const size = look?.size?.toLocaleString(i18n.language) ?? "";

  return (
    <Popover
      label={t("font.label")}
      className="flex w-60 flex-col"
      returnFocusTo={() => editorElement(editor)}
      trigger={
        <button
          type="button"
          aria-label={[t("font.label"), font, size].filter(Boolean).join(" ")}
          className="flex h-(--control-size) w-10 shrink-0 items-center justify-center gap-1.5 rounded-control px-2 text-[13px] text-(--control-ink) transition-colors duration-100 hover:bg-(--control-hover) xl:w-36 xl:justify-between"
        >
          <span dir="auto" className="truncate max-xl:hidden">
            {font}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {size || "–"}
            <LuChevronDown size={14} className="max-xl:hidden" />
          </span>
        </button>
      }
    >
      {(close) => (
        <Panel
          editor={editor}
          font={look?.font ?? null}
          size={look?.size ?? null}
          close={close}
        />
      )}
    </Popover>
  );
}

type PanelProps = {
  editor: Editor;
  font: string | null;
  size: number | null;
  close: () => void;
};

function Panel({ editor, font, size, close }: PanelProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [installed, setInstalled] = useState<string[]>([]);

  useEffect(() => {
    let gone = false;
    void systemFonts().then((names) => {
      if (!gone) setInstalled([...names].sort((a, b) => a.localeCompare(b)));
    });
    return () => {
      gone = true;
    };
  }, []);

  const wanted = normalizeText(query);
  const fonts = [
    ...FONTS,
    ...installed.map((name) => ({ label: name, value: name })),
  ].filter(({ label, value }) =>
    [label, value].some((name) => normalizeText(name).includes(wanted)),
  );
  const current = font && ownFontName(font);

  return (
    <>
      <div className="flex items-center gap-1 pb-1.5">
        <span className="flex-1 px-1 text-ink-muted">{t("font.size")}</span>
        <ButtonWithIcon
          btnSize="sm"
          label={t("font.smaller")}
          icon={<LuMinus size={14} />}
          onClick={() => stepSize(editor, -1)}
        />
        <SizeField
          key={size}
          size={size}
          onPick={(next) => setSize(editor, next)}
          onDone={close}
        />
        <ButtonWithIcon
          btnSize="sm"
          label={t("font.larger")}
          icon={<LuPlus size={14} />}
          onClick={() => stepSize(editor, 1)}
        />
      </div>
      <input
        type="text"
        autoComplete="off"
        dir={query ? "auto" : undefined}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("font.search")}
        aria-label={t("font.search")}
        className="h-7 w-full rounded-control border border-line-strong bg-surface px-2 outline-none placeholder:text-ink-faint focus:border-accent-text rtl:text-right"
      />
      <div className="thin-scrollbar my-1.5 max-h-72 min-h-0 overflow-y-auto">
        {fonts.map(({ label, value }) => (
          <MenuRow
            key={value}
            selected={value === current}
            onClick={() => {
              close();
              setFont(editor, value);
            }}
          >
            {label}
          </MenuRow>
        ))}
      </div>
      <MenuRow
        onClick={() => {
          close();
          clearFont(editor);
        }}
      >
        {t("font.clear")}
      </MenuRow>
    </>
  );
}

/** Reads a size that may be typed with Persian or Arabic digits. */
function parseSize(text: string): number {
  const digits = text.replace(/[۰-۹٠-٩]/g, (digit) =>
    String(digit.charCodeAt(0) % 16),
  );
  return Number(digits.replace(/[٫,/]/, "."));
}

type SizeFieldProps = {
  size: number | null;
  onPick: (size: number) => void;
  onDone: () => void;
};

function SizeField({ size, onPick, onDone }: SizeFieldProps) {
  const { t, i18n } = useTranslation();
  const shown = size?.toLocaleString(i18n.language) ?? "";
  const [text, setText] = useState(shown);

  const apply = () => {
    const next = parseSize(text);
    if (text !== shown && next > 0) onPick(next);
    else setText(shown);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      aria-label={t("font.size")}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={apply}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        apply();
        onDone();
      }}
      className="h-7 w-12 rounded-control border border-line-strong bg-surface text-center outline-none focus:border-accent-text"
    />
  );
}
