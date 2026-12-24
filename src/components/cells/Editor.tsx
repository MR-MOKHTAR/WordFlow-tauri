import React, { useCallback, useEffect, useRef } from "react";
import { Virtuoso, type Components } from "react-virtuoso";
import clsx from "clsx";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { useAppearance } from "../../stores/appearance";
import { useCellsContext } from "../contexts/cell/useCellsContext";
import useFileName from "../contexts/fileName/useFileName";
import useFilesContext from "../contexts/FilesContext/useFilesContext";
import CellWrapper from "./CellWrapper";

// ---------------------------
// Memoized CellWrapper
// ---------------------------
const MemoizedCellWrapper = React.memo(CellWrapper, (prevProps, nextProps) => {
  return (
    prevProps.initialContent === nextProps.initialContent &&
    prevProps.initialTitle === nextProps.initialTitle &&
    prevProps.initialIsOpen === nextProps.initialIsOpen &&
    prevProps.index === nextProps.index &&
    prevProps.isOnly === nextProps.isOnly
  );
});

const Page = ({ children }: { children: React.ReactNode }) => {
  const full = useAppearance((s) => s.pageWidth === "full");
  return (
    <div
      className={clsx(
        "mx-auto w-full px-(--page-gutter)",
        !full && "max-w-(--page-width)",
      )}
    >
      {children}
    </div>
  );
};

const Scroller: Components["Scroller"] = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<"div">
>((props, ref) => (
  <div
    {...props}
    ref={ref}
    data-note-scroller
    className="thin-scrollbar outline-none"
  />
));
Scroller.displayName = "Scroller";

const Header = () => <div className="h-4" />;

/** Empty space after the text. A click on it continues writing at the end. */
const Footer = () => {
  const continueWriting = (e: React.MouseEvent<HTMLElement>) => {
    const editors = e.currentTarget
      .closest("[data-note-scroller]")
      ?.querySelectorAll<HTMLElement & { editor?: TiptapEditor }>(
        ".tiptap-editor",
      );
    editors?.[editors.length - 1]?.editor?.commands.focus("end");
  };

  return <div className="h-[40vh] cursor-text" onClick={continueWriting} />;
};

const components: Components = { Scroller, Header, Footer };

export default function Editor() {
  const { cells, setCells, setIsDirty, hasLoadedOnce, setHasLoadedOnce } =
    useCellsContext();
  const { fileName } = useFileName();
  const { activeFile } = useFilesContext();

  const hasLoadedOnceRef = useRef(hasLoadedOnce);
  useEffect(() => {
    hasLoadedOnceRef.current = hasLoadedOnce;
  }, [hasLoadedOnce]);

  const markChanged = useCallback(() => {
    if (hasLoadedOnceRef.current) setIsDirty(true);
    else setHasLoadedOnce(true);
  }, [setIsDirty, setHasLoadedOnce]);

  const handleContentUpdate = useCallback(
    (cellId: string, newContent: string) => {
      setCells((prev) =>
        prev.map((c) => (c.id === cellId ? { ...c, content: newContent } : c)),
      );
      markChanged();
    },
    [setCells, markChanged],
  );

  const handleTitleUpdate = useCallback(
    (cellId: string, newTitle: string) => {
      setCells((prev) =>
        prev.map((c) => (c.id === cellId ? { ...c, title: newTitle } : c)),
      );
      markChanged();
    },
    [setCells, markChanged],
  );

  const renderItem = useCallback(
    (index: number) => {
      const cell = cells[index];
      if (!cell) return null;

      const saved = localStorage.getItem(cell.id);
      const initialIsOpen = saved !== null ? JSON.parse(saved) : true;

      return (
        <Page key={cell.id}>
          <MemoizedCellWrapper
            index={index}
            isOnly={cells.length === 1}
            cellId={cell.id}
            initialContent={cell.content}
            initialTitle={cell.title || ""}
            initialIsOpen={initialIsOpen}
            onContentUpdate={(content) => handleContentUpdate(cell.id, content)}
            onTitleUpdate={(title) => handleTitleUpdate(cell.id, title)}
          />
        </Page>
      );
    },
    [cells, handleContentUpdate, handleTitleUpdate],
  );

  if (fileName !== activeFile) {
    return null; // Prevents Virtuoso glitch during file switch
  }

  return (
    <main className="min-w-0 flex-1 bg-surface">
      <Virtuoso
        key={fileName}
        totalCount={cells.length}
        computeItemKey={(index) => cells[index]?.id ?? index}
        defaultItemHeight={100}
        overscan={150}
        components={components}
        itemContent={renderItem}
      />
    </main>
  );
}
