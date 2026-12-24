import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Extension } from "@tiptap/core";
import { CharacterCount } from "@tiptap/extensions";
import { Plugin } from "prosemirror-state";
import History from "@tiptap/extension-history";
import TextAlignExtension from "@tiptap/extension-text-align";
import CellTitleBar from "./CellTitleBar";
import TiptapCellEditor from "./TiptapCellEditor";
import clsx from "clsx";
import debounce from "lodash.debounce";
import { useActiveEditor } from "../../stores/activeEditor";
import { scrollCaretIntoView } from "./scrollCaretIntoView";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import useSaveFile from "../SaveFile/useSaveFile";
import { setCellFlush, clearCellFlush } from "./editorRegistry";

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

const RemoveOutline = Extension.create({
  name: "removeOutline",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations() {
            return null;
          },
        },
      }),
    ];
  },
});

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
  const [content, setContent] = useState(initialContent);
  const [isOpen, setIsOpen] = useState(initialIsOpen);
  const hasHeader = !isOnly || initialTitle !== "";
  const showText = isOpen || !hasHeader;
  const { updateFileMeta, activeFile, files } = useFilesContext();
  const saveFile = useSaveFile({ mode: "instant" });

  const onContentUpdateRef = useRef(onContentUpdate);

  useEffect(() => {
    onContentUpdateRef.current = onContentUpdate;
  }, [onContentUpdate]);

  const debouncedUpdate = useMemo(
    () =>
      debounce(
        (html: string) => {
          onContentUpdateRef.current(html);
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
    (newContent: string) => {
      setContent(newContent);
      debouncedUpdate(newContent);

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

  const extensions = useMemo(() => {
    return [
      StarterKit.configure({
        undoRedo: false,
        orderedList: {
          HTMLAttributes: {
            class: "order-list",
          },
          keepAttributes: true,
          keepMarks: true,
        },
        bulletList: {
          HTMLAttributes: {
            class: "bullet-list",
          },
          keepAttributes: true,
          keepMarks: true,
        },
        heading: {
          levels: [1, 2, 3, 4, 5, 6],
        },
        code: false,
        codeBlock: false,
        link: false,
        strike: false,
        blockquote: false,
        underline: false,
        dropcursor: false,
        gapcursor: false,
      }),
      History.configure({ depth: 100, newGroupDelay: 500 }),
      RemoveOutline,
      CharacterCount.configure({
        textCounter: (text) => [...new Intl.Segmenter().segment(text)].length,
        wordCounter: (text) =>
          text.split(/\s+/).filter((word) => word !== "").length,
      }),
      TextAlignExtension.configure({
        types: ["heading", "paragraph", "listItem"],
      }),
    ];
  }, []);

  const editor = useEditor({
    extensions,
    content,
    onUpdate: ({ editor }) => handleUpdate(editor.getHTML()),
    onFocus: ({ editor }) => useActiveEditor.getState().setEditor(editor),
    onBlur: () => {
      if (activeFile && filesRef.current[activeFile]?.isDirty) {
        saveFile(activeFile);
      }
    },
    editorProps: editorProps,
  });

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
      getContent: () => (editor.isDestroyed ? content : editor.getHTML()),
      cancelContent: () => debouncedUpdate.cancel(),
    });
    return () => clearCellFlush(cellId, ["getContent", "cancelContent"]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <TiptapCellEditor key={cellId} content={content} editor={editor} />
      )}
    </section>
  );
}
