import {
  useEffect,
  useLayoutEffect,
  useState,
  type CSSProperties,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import clsx from "clsx";
import debounce from "lodash.debounce";
import { useActiveEditor } from "../../stores/activeEditor";
import { useAppearance } from "../../stores/appearance";
import {
  markChanged,
  saveNote,
  useNotes,
  useOpenNote,
  type Note,
} from "../../stores/notes";
import { useTextFont } from "../../stores/textFont";
import { useTranslation } from "react-i18next";
import { useReading, showSection } from "../../stores/reading";
import CleanupDialog from "./CleanupDialog";
import StatusBar from "./StatusBar";
import { editorExtensions } from "./editorExtensions";
import FindBar from "./find/FindBar";
import { Find } from "./find/findExtension";
import { useReadingPosition } from "./useReadingPosition";
import { scrollCaretIntoView } from "./scrollCaretIntoView";

/** A pause in typing after which the note is saved, and the longest wait for one. */
const AUTOSAVE_PAUSE = 1000;
const AUTOSAVE_MAX_WAIT = 10_000;

const extensions = [...editorExtensions, Find];

const preventDefault = (_view: unknown, event: Event) => {
  event.preventDefault();
  return true;
};

/** Text can't be dragged: it is too easy to do by accident. */
const editorProps = {
  attributes: { class: "tiptap-editor" },
  handleScrollToSelection: scrollCaretIntoView,
  handleDOMEvents: {
    dragstart: preventDefault,
    drag: preventDefault,
    drop: preventDefault,
  },
};

/** Saves the note that has this version of its text; does nothing once it is gone. */
function saveVersion(version: string) {
  const note = useNotes.getState().notes.find((n) => n.version === version);
  if (note) void saveNote(note.name);
}

/** The open note, as one continuous text. */
export default function NoteEditor() {
  const note = useOpenNote();
  if (!note) return null;
  return (
    <main className="flex min-w-0 flex-1 flex-col bg-surface">
      <FindBar />
      <Text key={note.version} note={note} />
      <StatusBar />
    </main>
  );
}

function Text({ note: { id, version, content } }: { note: Note }) {
  const { t } = useTranslation();
  const { scroller, progress } = useReadingPosition(id);
  const { zoom, reading, cleanup } = useReading();
  const fullWidth = useAppearance((s) => s.pageWidth === "full");
  const { fontFamily, fontSize } = useTextFont();

  // Later contents come from this very editor.
  const [initialContent] = useState(content);
  // Turning a long text into HTML takes a while, so it waits for a pause.
  const [autosave] = useState(() =>
    debounce(() => saveVersion(version), AUTOSAVE_PAUSE, {
      maxWait: AUTOSAVE_MAX_WAIT,
    }),
  );

  const editor = useEditor({
    extensions,
    content: initialContent,
    // Keeps tabs and repeated spaces of Word files.
    parseOptions: { preserveWhitespace: "full" },
    editorProps,
    onUpdate: () => {
      markChanged(id);
      autosave();
    },
    onBlur: () => saveVersion(version),
  });

  useEffect(() => {
    useActiveEditor.setState({ editor, version });
    return () => {
      // The editor is still alive here, so this reads what was typed last.
      autosave.cancel();
      saveVersion(version);
      if (useActiveEditor.getState().editor === editor) {
        useActiveEditor.setState({ editor: null, version: null });
      }
    };
  }, [editor, version, autosave]);

  useLayoutEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!reading, false);
  }, [editor, reading]);

  const style: CSSProperties & Record<"--doc-font", string> = {
    fontSize: Math.max(12, Number(fontSize)),
    fontFamily,
    // Stands in for fonts of Word files that aren't installed.
    "--doc-font": `"${fontFamily}"`,
  };

  return (
    <>
      <div
        ref={scroller}
        data-note-scroller
        tabIndex={reading ? 0 : undefined}
        className="document-desk thin-scrollbar min-h-0 flex-1 overflow-auto"
        onClick={(event) => {
          const marker = (event.target as Element).closest<HTMLElement>(
            "[data-kind=footnote], [data-kind=endnote], [data-kind=comment]",
          );
          if (marker) showSection("references", marker.dataset.source ?? null);
        }}
      >
        <div
          className={clsx(
            "document-sheet",
            !fullWidth && "max-w-(--page-width)",
          )}
          onClick={(event) => {
            if (!reading && event.target === event.currentTarget)
              editor?.commands.focus("end");
          }}
        >
          <EditorContent
            editor={editor}
            className="document-content whitespace-pre-wrap"
            style={{ ...style, zoom: zoom / 100 }}
            data-hint={reading ? "" : t("study.placeholder")}
          />
        </div>
      </div>
      <div aria-hidden className="relative">
        <div
          ref={progress}
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent rtl:origin-right"
        />
      </div>
      {editor && cleanup && !reading && <CleanupDialog editor={editor} />}
    </>
  );
}
