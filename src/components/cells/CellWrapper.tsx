import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditor, type Editor } from "@tiptap/react";
import CellTitleBar from "./CellTitleBar";
import TiptapCellEditor from "./TiptapCellEditor";
import clsx from "clsx";
import debounce from "lodash.debounce";
import { useActiveEditor } from "../../stores/activeEditor";
import { scrollCaretIntoView } from "./scrollCaretIntoView";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useSaveFile from "../SaveFile/useSaveFile";
import { setCellFlush, clearCellFlush } from "./editorRegistry";
import { editorExtensions } from "./editorExtensions";

type CellWrapperProps = {
  initialContent: string;
  initialTitle: string;
  cellId: string;
  index: number;
  /** The note has no other section, so an empty title row would only take space. */
  isOnly: boolean;
  onContentUpdate: (content: string) => void;
  onTitleUpdate: (title: string) => void;
  initialIsOpen: boolean;
};

const AUTOSAVE_MAX_WAIT = 10_000;

export default function CellWrapper({
  initialContent,
  initialTitle,
  cellId,
  index,
  isOnly,
  onContentUpdate,
  onTitleUpdate,
  initialIsOpen,
}: CellWrapperProps) {
  const [isOpen, setIsOpen] = useState(initialIsOpen);
  const hasHeader = !isOnly || initialTitle !== "";
  const showText = isOpen || !hasHeader;
  const { updateFileMeta, activeFile, files } = useFilesContext();
  const saveFile = useSaveFile({ mode: "instant" });

  const initialContentRef = useRef(initialContent);
  initialContentRef.current = initialContent;
  const onContentUpdateRef = useRef(onContentUpdate);

  useEffect(() => {
    onContentUpdateRef.current = onContentUpdate;
  }, [onContentUpdate]);

  // Turning a long document into HTML takes a while, so it waits for a pause
  // instead of happening on every key press.
  const debouncedUpdate = useMemo(
    () =>
      debounce(
        (editor: Editor) => {
          if (!editor.isDestroyed) onContentUpdateRef.current(editor.getHTML());
        },
        1000,
        { maxWait: AUTOSAVE_MAX_WAIT },
      ),
    [],
  );

  const filesRef = useRef(files);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const updateFileMetaRef = useRef(updateFileMeta);

  useEffect(() => {
    updateFileMetaRef.current = updateFileMeta;
  }, [updateFileMeta]);

  const handleUpdate = useCallback(
    (editor: Editor) => {
      debouncedUpdate(editor);

      if (activeFile) {
        const file = filesRef.current[activeFile];
        if (file && !file.isDirty) {
          updateFileMetaRef.current(activeFile, { isDirty: true });
        }
      }
    },
    [activeFile, debouncedUpdate],
  );

  const editorProps = useMemo(
    () => ({
      attributes: { class: "tiptap-editor" },
      handleScrollToSelection: scrollCaretIntoView,
      handleDOMEvents: {
        dragstart: (_view: unknown, event: Event) => {
          event.preventDefault();
          return true;
        },
        drop: (_view: unknown, event: Event) => {
          event.preventDefault();
          return true;
        },
        drag: (_view: unknown, event: Event) => {
          event.preventDefault();
          return true;
        },
      },
    }),
    [],
  );

  const editor = useEditor({
    extensions: editorExtensions,
    content: initialContent,
    // Keeps tabs and repeated spaces of Word files.
    parseOptions: { preserveWhitespace: "full" },
    onUpdate: ({ editor }) => handleUpdate(editor),
    onFocus: ({ editor }) => useActiveEditor.getState().setEditor(editor),
    onBlur: () => {
      if (activeFile && filesRef.current[activeFile]?.isDirty) {
        saveFile(activeFile);
      }
    },
    editorProps: editorProps,
  });

  // The editor is still alive here, and gone when the pause would be over.
  useEffect(
    () => () => {
      debouncedUpdate.flush();
    },
    [debouncedUpdate],
  );

  // The toolbar in the top bar works on the section that has the cursor.
  useEffect(() => {
    if (!editor) return;
    const { offerEditor, releaseEditor } = useActiveEditor.getState();
    offerEditor(editor);
    return () => releaseEditor(editor);
  }, [editor]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      localStorage.setItem(cellId, JSON.stringify(isOpen));
    }, 200); // debounce کوتاه برای کاهش فشار روی دیسک

    return () => clearTimeout(timeout);
  }, [cellId, isOpen]);

  // ثبت دسترسی به محتوای زنده‌ی ادیتور تا ذخیره (Ctrl+S/blur/بستن) همیشه
  // آخرین متن را بگیرد، نه نسخه‌ی debounce-شده‌ی state.
  useEffect(() => {
    if (!editor) return;
    setCellFlush(cellId, {
      getContent: () =>
        editor.isDestroyed ? initialContentRef.current : editor.getHTML(),
      cancelContent: () => debouncedUpdate.cancel(),
    });
    return () => clearCellFlush(cellId, ["getContent", "cancelContent"]);
  }, [editor, cellId, debouncedUpdate]);

  return (
    <section
      className={clsx("group", index > 0 && "border-t border-line")}
      aria-label={initialTitle || undefined}
    >
      {hasHeader && (
        <CellTitleBar
          index={index}
          cellId={cellId}
          editor={editor}
          initialTitle={initialTitle}
          onTitleUpdate={onTitleUpdate}
          isOpen={isOpen}
          onToggle={() => setIsOpen((open) => !open)}
        />
      )}
      {showText && (
        <TiptapCellEditor key={cellId} editor={editor} />
      )}
    </section>
  );
}
