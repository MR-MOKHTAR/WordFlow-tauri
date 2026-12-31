import { useEffect, useRef, useState } from "react";
import debounce from "lodash.debounce";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/react";
import { LuListTree, LuMessageSquareText } from "react-icons/lu";
import { wordAnnotations } from "../../services/word/wordFiles";
import { useWordLink } from "../../stores/wordLink";
import { useReading } from "../../stores/reading";

type Entry = {
  pos: number;
  level: number;
  text: string;
  kind: string;
  source?: string;
};

function entries(editor: Editor, references: boolean) {
  const items: Entry[] = [];
  editor.state.doc.descendants((node, pos) => {
    const { level, label, kind, source } = node.attrs;
    if (
      !references &&
      node.type.name === "heading" &&
      node.textContent.trim()
    ) {
      items.push({
        pos,
        level,
        text: [label, node.textContent].filter(Boolean).join(" "),
        kind: "heading",
      });
    }
    if (
      references &&
      node.type.name === "wordInline" &&
      ["footnote", "endnote", "comment"].includes(kind)
    ) {
      items.push({ pos, level: 1, text: label, kind, source });
    }
    return references || !node.isTextblock;
  });
  return items;
}

export default function DocumentMap({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const { section, reference } = useReading();
  const references = section === "references";
  const key = useWordLink((s) => s.link?.key);
  const [texts, setTexts] = useState<Record<string, string> | null>(null);
  const [items, setItems] = useState(() => entries(editor, references));
  const hasItems = items.length > 0;
  const active = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const refresh = debounce(() => setItems(entries(editor, references)), 200, {
      maxWait: 1000,
    });
    editor.on("update", refresh);
    return () => {
      refresh.cancel();
      editor.off("update", refresh);
    };
  }, [editor, references]);

  useEffect(() => {
    if (!references || !key || !hasItems) return;
    let cancelled = false;
    setTexts(null);
    wordAnnotations(key)
      .then((result) => {
        if (!cancelled) setTexts(result);
      })
      .catch(() => {
        if (!cancelled) setTexts({});
      });
    return () => {
      cancelled = true;
    };
  }, [key, references, hasItems]);

  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest" });
  }, [reference, texts, section]);

  function jump(index: number) {
    if (editor.isDestroyed) return;
    // Edits can shift the positions before a debounced refresh runs.
    const current = entries(editor, references)[index];
    if (!current) return;
    const { pos, source } = current;
    const element = editor.view.nodeDOM(pos);
    if (!(element instanceof HTMLElement)) return;
    if (references) useReading.setState({ reference: source });
    if (editor.isEditable) {
      if (references) editor.commands.setNodeSelection(pos);
      else editor.commands.setTextSelection(pos + 1);
    }
    element.scrollIntoView({ block: "center" });
    element.animate(
      [{ background: "var(--accent-soft)" }, { background: "transparent" }],
      1000,
    );
  }

  if (!items.length) {
    const Icon = references ? LuMessageSquareText : LuListTree;
    return (
      <div className="px-4 py-8 text-center text-sm leading-7 text-ink-muted">
        <Icon size={24} className="mx-auto mb-2 text-ink-faint" />
        {t(references ? "study.noReferences" : "study.noHeadings")}
      </div>
    );
  }
  return (
    <nav
      aria-label={t("study." + section)}
      className="thin-scrollbar min-h-0 flex-1 overflow-y-auto p-2"
    >
      {items.map((item, index) => {
        const selected = !!reference && item.source === reference;
        return (
          <button
            key={item.pos}
            ref={selected ? active : undefined}
            type="button"
            onClick={() => jump(index)}
            aria-current={selected || undefined}
            className="mb-1 block w-full rounded-control px-2.5 py-2 text-start text-sm leading-6 [overflow-wrap:anywhere] hover:bg-hover aria-current:bg-accent-soft"
            style={{
              paddingInlineStart: 10 + Math.min(item.level - 1, 4) * 12,
            }}
          >
            {references ? (
              <>
                <span className="mb-1 block text-xs font-medium text-accent-text">
                  {t("study." + item.kind)} <bdi>{item.text}</bdi>
                </span>
                <bdi className="whitespace-pre-wrap">
                  {key && !texts
                    ? "…"
                    : item.source && texts && Object.hasOwn(texts, item.source)
                      ? texts[item.source]
                      : t("study.unavailable")}
                </bdi>
              </>
            ) : (
              <bdi
                className={item.level === 1 ? "font-bold" : "text-ink-muted"}
              >
                {item.text}
              </bdi>
            )}
          </button>
        );
      })}
    </nav>
  );
}
