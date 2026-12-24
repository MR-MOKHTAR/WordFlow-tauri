import { create } from "zustand";

export type Toast = {
  type: "success" | "info" | "error";
  message: string;
  duration: number;
};

export const useToast = create<{ toast: Toast | null }>(() => ({
  toast: null,
}));

/** Shows a short message in the corner. */
export function notify(type: Toast["type"], message: string, duration = 4000) {
  useToast.setState({ toast: { type, message, duration } });
}
