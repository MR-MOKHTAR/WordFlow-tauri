import { ReactNode, useCallback, useMemo } from "react";
import { CellContext } from "../contexts";
import useFilesContext from "../FilesContext/useFilesContext";
import { CellContextType, CellType } from "../../Types";

/** The cells of the open note. */
function CellsProvider({ children }: { children: ReactNode }) {
  const { files, activeFile, updateCells, updateFileMeta } = useFilesContext();
  const cells = activeFile ? files[activeFile]?.cells : undefined;

  const setCells = useCallback(
    (updater: React.SetStateAction<CellType[]>) => {
      if (activeFile) updateCells(activeFile, updater);
    },
    [activeFile, updateCells]
  );

  const setIsDirty = useCallback(
    (isDirty: boolean) => {
      if (activeFile) updateFileMeta(activeFile, { isDirty });
    },
    [activeFile, updateFileMeta]
  );

  const contextValue: CellContextType = useMemo(
    () => ({ cells: cells ?? [], setCells, setIsDirty }),
    [cells, setCells, setIsDirty]
  );

  return (
    <CellContext.Provider value={contextValue}>{children}</CellContext.Provider>
  );
}

export default CellsProvider;
