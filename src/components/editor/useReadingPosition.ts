import { useLayoutEffect, useRef } from "react";

/** A relative position survives font size, window size and zoom changes. */
export function useReadingPosition(id: number) {
  const scroller = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const pane = scroller.current!;
    const bar = progress.current!;
    const key = "wordflow.position." + id;
    let fraction = Number(localStorage.getItem(key)) || 0;
    let timer: number | undefined;
    const save = () => {
      if (fraction) localStorage.setItem(key, String(fraction));
      else localStorage.removeItem(key);
    };
    const update = () => {
      const distance = pane.scrollHeight - pane.clientHeight;
      if (distance > 0)
        fraction = Math.min(1, Math.max(0, pane.scrollTop / distance));
      bar.style.transform = "scaleX(" + (distance > 0 ? fraction : 0) + ")";
    };
    const scroll = () => {
      update();
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 350);
    };
    const restore = () => {
      pane.scrollTop = fraction * (pane.scrollHeight - pane.clientHeight);
      update();
    };
    // While typing, the editor itself scrolls the caret into view. Avoid
    // counteracting it whenever a new line changes the height of the sheet.
    const observer = new ResizeObserver(() => {
      if (
        pane.contains(document.activeElement) &&
        document.activeElement?.hasAttribute("contenteditable")
      ) {
        update();
      } else {
        restore();
      }
    });
    observer.observe(pane);
    observer.observe(pane.firstElementChild!);
    pane.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      pane.removeEventListener("scroll", scroll);
      window.removeEventListener("pagehide", save);
      if (pane.isConnected) save();
    };
  }, [id]);

  return { scroller, progress };
}
