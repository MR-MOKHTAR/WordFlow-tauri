import { useCallback } from "react";
import { useCellsContext } from "../contexts/cell/useCellsContext";

/** Returns a function that adds an empty cell to the end of the open note. */
export default function useCreatedNewCell() {
  const { setCells } = useCellsContext();

  return useCallback(() => {
    setCells((prev) => [
      ...prev,
      { id: crypto.randomUUID(), content: "", isOpen: true, title: "" },
    ]);
  }, [setCells]);
}
