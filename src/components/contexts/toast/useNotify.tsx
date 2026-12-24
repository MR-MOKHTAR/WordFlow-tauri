import { useCallback } from "react";
import type { ToastData } from "../../Types";
import useToast from "./useToast";

/** Shows a short message in the corner. */
export default function useNotify() {
  const { setToast, setIsShowToast } = useToast();
  return useCallback(
    (type: ToastData["type"], message: string, duration = 4000) => {
      setToast({ type, message, duration });
      setIsShowToast(true);
    },
    [setToast, setIsShowToast],
  );
}
