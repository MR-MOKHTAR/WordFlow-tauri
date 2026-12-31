import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import {
  LuFileText,
  LuListTree,
  LuMessageSquareText,
  LuSearch,
} from "react-icons/lu";
import clsx from "clsx";
import { useAppearance } from "../../stores/appearance";
import { fetchNotes } from "../../stores/notes";
import { isRTL } from "../i18next/i18n";
import { useReading, showSection } from "../../stores/reading";
import { useActiveEditor } from "../../stores/activeEditor";
import DocumentMap from "./DocumentMap";
import ListFiles from "./ListFiles";
import { NOTE_SEARCH_ID } from "./noteSearchId";
import useReopenLastNote from "./useReopenLastNote";

const MIN_WIDTH = 192;
const MAX_WIDTH = 480;
const DEFAULT_WIDTH = 236;

function SideBar() {
  const { t, i18n } = useTranslation();
  const rtl = isRTL(i18n.language);

  const editor = useActiveEditor((s) => s.editor);
  const section = useReading((s) => s.section);
  const isOpen = useAppearance((s) => s.sidebarOpen);
  const [query, setQuery] = useState("");
  const [width, setWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem("sidebarWidth"));
    return saved >= MIN_WIDTH && saved <= MAX_WIDTH ? saved : DEFAULT_WIDTH;
  });
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    fetchNotes().catch(console.error);
  }, []);
  useReopenLastNote();

  // مقدار شروع درگ
  const startXRef = useRef(0);
  const startWRef = useRef(0);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      startXRef.current = e.clientX;
      startWRef.current = width;
      setIsResizing(true);
    },
    [width],
  );

  useEffect(() => {
    if (!isResizing) return;

    const onMove = (e: PointerEvent) => {
      const delta = e.clientX - startXRef.current;
      // در RTL سایدبار سمت راست است؛ کشیدن به چپ عرض را زیاد می‌کند
      const next = rtl ? startWRef.current - delta : startWRef.current + delta;
      setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next)));
    };
    const onUp = () => setIsResizing(false);

    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [isResizing, rtl]);

  useEffect(() => {
    localStorage.setItem("sidebarWidth", String(width));
  }, [width]);

  // Closed means gone: no icon strip stays behind to take space from the text.
  if (!isOpen) return null;

  return (
    <aside
      className="relative flex shrink-0 flex-col border-e border-line bg-chrome"
      style={{ width }}
    >
      {editor && (
        <div className="mx-2 mt-3 flex shrink-0 rounded-lg border border-line bg-surface p-0.5">
          {(
            [
              ["notes", LuFileText],
              ["outline", LuListTree],
              ["references", LuMessageSquareText],
            ] as const
          ).map(([id, Icon]) => (
            <button
              type="button"
              key={id}
              onClick={() => showSection(id)}
              title={t("study." + id)}
              aria-label={t("study." + id)}
              aria-pressed={section === id}
              className="flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-control text-xs text-ink-muted hover:bg-hover aria-pressed:flex-[2] aria-pressed:bg-accent-soft aria-pressed:font-medium aria-pressed:text-accent-text"
            >
              <Icon size={15} className="shrink-0" />
              {section === id && (
                <span className="truncate">{t("study." + id)}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {editor && section !== "notes" ? (
        <DocumentMap editor={editor} key={editor.instanceId + section} />
      ) : (
        <>
          <label className="relative m-2 flex shrink-0 items-center">
            <LuSearch
              size={14}
              className="pointer-events-none absolute start-2.5 text-ink-faint"
            />
            <input
              id={NOTE_SEARCH_ID}
              type="search"
              // An empty "auto" field counts as left-to-right and moves the hint.
              dir={query ? "auto" : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              placeholder={t("sidebar.search")}
              aria-label={t("sidebar.search")}
              className="h-8 w-full rounded-control border border-transparent bg-hover ps-8 pe-2 text-sm outline-none placeholder:text-ink-faint focus:border-accent-text focus:bg-surface rtl:text-right"
            />
          </label>

          <nav
            aria-label={t("sidebar.label")}
            className="thin-scrollbar min-h-0 flex-1 overflow-y-auto"
          >
            <ListFiles query={query} />
          </nav>
        </>
      )}

      {/* دستگیره‌ی تغییر عرض روی لبه‌ی رو به محتوا */}
      <div
        onPointerDown={onPointerDown}
        role="separator"
        aria-orientation="vertical"
        className={clsx(
          "absolute inset-y-0 -end-1 z-10 w-2 cursor-col-resize transition-colors",
          isResizing ? "bg-accent/50" : "hover:bg-accent/30",
        )}
      />
    </aside>
  );
}

export default memo(SideBar);
