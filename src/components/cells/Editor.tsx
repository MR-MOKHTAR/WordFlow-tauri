import { Virtuoso } from "react-virtuoso";
import CellWrapper from "./CellWrapper";
import CellTitleBar from "./CellTitleBar";
import { useCellsContext } from "../contexts/cell/useCellsContext";
import useFileName from "../contexts/fileName/useFileName";
import Scroller from "./ScrollBar";
import { useViewportHeight } from "../Hooks/useViewportHeight";
import React, { useCallback, CSSProperties, useMemo } from "react";

// ---------------------------
// Memoized CellWrapper
// ---------------------------
const MemoizedCellWrapper = React.memo(CellWrapper, (prevProps, nextProps) => {
  return (
    prevProps.initialContent === nextProps.initialContent &&
    prevProps.initialIsOpen === nextProps.initialIsOpen
  );
});

export default function TipTap() {
  const { cells, setCells, setIsDirty } = useCellsContext();
  const { fileName } = useFileName();
  const viewportHeight = useViewportHeight();

  const handleContentUpdate = useCallback(
    (cellId: string, newContent: string) => {
      setCells((prev) =>
        prev.map((c) => (c.id === cellId ? { ...c, content: newContent } : c)),
      );
      setIsDirty(true);
    },
    [setCells, setIsDirty],
  );

  const handleTitleUpdate = useCallback(
    (cellId: string, newTitle: string) => {
      setCells((prev) =>
        prev.map((c) => (c.id === cellId ? { ...c, title: newTitle } : c)),
      );
      setIsDirty(true);
    },
    [setCells, setIsDirty],
  );

  const renderItem = useCallback(
    (index: number) => {
      const cell = cells[index];
      if (!cell) return null;

      const initialIsOpen = (() => {
        const saved = localStorage.getItem(cell.id);
        return saved !== null ? JSON.parse(saved) : true;
      })();

      const onUpdate = (newContent: string) =>
        handleContentUpdate(cell.id, newContent);
      const onTitleUpdate = (newTitle: string) =>
        handleTitleUpdate(cell.id, newTitle);

      return (
        <div
          key={cell.id}
          className="mt-3 px-3 sm:px-4 md:px-8 animate-fade-in relative w-full max-w-3xl xl:max-w-4xl mx-auto"
        >
          <CellTitleBar
            index={index}
            cellId={cell.id}
            initialTitle={cell.title || ""}
            onTitleUpdate={onTitleUpdate}
          />
          <MemoizedCellWrapper
            initialContent={cell.content}
            cellId={cell.id}
            initialIsOpen={initialIsOpen}
            onContentUpdate={onUpdate}
          />
        </div>
      );
    },
    [cells, handleContentUpdate, handleTitleUpdate],
  );

  // Footer Styel
  const footerStyle: CSSProperties = useMemo(
    () => ({
      minHeight: Math.max(viewportHeight - 110, 0),
    }),
    [viewportHeight],
  );

  // * Footer

  const Footer = useCallback(
    () => <div style={footerStyle} className="w-full shrink-0" />,
    [footerStyle],
  );

  // ---------------------------
  // Render
  // ---------------------------

  return (
    <Virtuoso
      key={fileName}
      style={{
        height: Math.max(viewportHeight - 40, 0),
        width: "100%",
      }}
      totalCount={cells.length}
      className="bg-canvas-light dark:bg-canvas-dark"
      defaultItemHeight={100}
      overscan={150}
      data-testid="cells-virtuoso"
      components={{
        Scroller,
        Footer,
      }}
      itemContent={renderItem}
    />
  );
}
