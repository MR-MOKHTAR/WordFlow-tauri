import { useEffect, useState, type CSSProperties } from "react";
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
import { editorExtensions } from "./editorExtensions";
import FindBar from "./find/FindBar";
import { Find } from "./find/findExtension";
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
    </main>
  );
}

function Text({ note: { id, version, content } }: { note: Note }) {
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

  const style: CSSProperties & Record<"--doc-font", string> = {
    fontSize: Math.max(12, Number(fontSize)),
    fontFamily,
    // Stands in for fonts of Word files that aren't installed.
    "--doc-font": `"${fontFamily}"`,
  };

  return (
    <div
      data-note-scroller
      className="thin-scrollbar min-h-0 flex-1 overflow-y-auto"
    >
      <div
        className={clsx(
          "mx-auto w-full px-(--page-gutter) pt-5",
          !fullWidth && "max-w-(--page-width)",
        )}
      >
        <EditorContent
          editor={editor}
          className="whitespace-pre-wrap"
          style={style}
        />
        {/* Empty space after the text. A click on it continues writing at the end. */}
        <div
          className="h-[40vh] cursor-text"
          onClick={() => editor?.commands.focus("end")}
        />
      </div>
    </div>
  );
}
