import { useCallback, useRef, useState, useEffect, memo, useMemo } from "react";
import { CellType, FilesContextType, FileState } from "../../Types";
import { FilesContext } from "../contexts";
import { loadCells } from "../../../services/db/notesRepo";

function FilesProvider({ children }: { children: React.ReactNode }) {
  const [files, setFiles] = useState<Record<string, FileState>>({});
  const [activeFile, setActiveFile] = useState<string | null>(null);

  const filesRef = useRef(files);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  // Lists notes in the sidebar without opening them or reading their cells.
  const registerFiles = useCallback((names: string[]) => {
    setFiles((prev) => {
      const next = { ...prev };
      for (const name of names) {
        next[name] ??= {
          name,
          cells: [],
          isDirty: false,
          isLoaded: false,
        };
      }
      return next;
    });
  }, []);

  const openFile = useCallback((name: string, cells: CellType[]) => {
    setFiles((prev) => {
      const existing = prev[name];
      return {
        ...prev,
        [name]: {
          name,
          cells: existing?.isLoaded ? existing.cells : cells,
          isDirty: existing?.isDirty ?? false,
          isLoaded: true,
        },
      };
    });

    setActiveFile(name);
  }, []);

  // The note that was asked for last. Reading takes a moment, so a note that was
  // asked for earlier can arrive later; it must not take the place of this one.
  const requestedRef = useRef<string | null>(null);

  const openFileWithFetch = useCallback(
    async (name: string) => {
      requestedRef.current = name;
      const existing = filesRef.current[name];

      if (existing?.isLoaded) {
        openFile(name, existing.cells);
        return true;
      }

      const res = await loadCells(name);
      // An unreadable note must not look like an empty one: saving that would erase it.
      if (!res.success) return false;
      if (requestedRef.current !== name) return true;

      openFile(
        name,
        res.data.length > 0
          ? res.data
          : [{ id: crypto.randomUUID(), content: "", isOpen: false }]
      );
      return true;
    },
    [openFile]
  );

  const updateCells = useCallback(
    (
      name: string,
      updater: CellType[] | ((prev: CellType[]) => CellType[])
    ) => {
      setFiles((prev) => {
        const file = prev[name];
        if (!file) return prev;
        const newCells =
          typeof updater === "function"
            ? (updater as (prev: CellType[]) => CellType[])(file.cells)
            : updater;
        return {
          ...prev,
          [name]: { ...file, cells: newCells },
        };
      });
    },
    []
  );

  const updateFileMeta: FilesContextType["updateFileMeta"] = useCallback(
    (fileName, meta) => {
      setFiles((prev) => {
        const prevFile = prev[fileName];
        if (!prevFile) return prev;
        return {
          ...prev,
          [fileName]: { ...prevFile, ...meta },
        };
      });
    },
    []
  );

  const removeFile = useCallback((name: string) => {
    setFiles((prev) => {
      const updated = { ...prev };
      delete updated[name];
      return updated;
    });
    setActiveFile((prev) => (prev === name ? null : prev));
  }, []);

  const renameFile = useCallback((oldName: string, newName: string) => {
    if (oldName === newName) return;
    setFiles((prev) => {
      const current = prev[oldName];
      if (!current) return prev;
      const { [oldName]: _omit, ...rest } = prev;
      void _omit;
      return { ...rest, [newName]: { ...current, name: newName } };
    });
    setActiveFile((prev) => (prev === oldName ? newName : prev));
  }, []);

  const contextValue = useMemo(
    () => ({
      files,
      activeFile,
      registerFiles,
      openFileWithFetch,
      updateCells,
      updateFileMeta,
      removeFile,
      renameFile,
    }),
    [
      files,
      activeFile,
      registerFiles,
      openFileWithFetch,
      updateCells,
      updateFileMeta,
      removeFile,
      renameFile,
    ]
  );

  return (
    <FilesContext.Provider value={contextValue}>
      {children}
    </FilesContext.Provider>
  );
}

export default memo(FilesProvider);
