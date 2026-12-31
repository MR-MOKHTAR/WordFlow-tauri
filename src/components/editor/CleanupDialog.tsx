import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuWandSparkles } from "react-icons/lu";
import type { Editor } from "@tiptap/react";
import { useReading } from "../../stores/reading";
import UnifiedButton from "../ui/Buttons/UnifiedButton";
import { applyCorrections, corrections, type Options } from "./cleanup";

export default function CleanupDialog({ editor }: { editor: Editor }) {
  const { t, i18n } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [snapshot] = useState(() => editor.state);
  const [options, setOptions] = useState<Options>({
    letters: true,
    spacing: true,
    halfSpace: false,
  });
  const changes = useMemo(
    () => corrections(snapshot, options),
    [snapshot, options],
  );
  const [excluded, setExcluded] = useState(new Set<number>());
  const chosen = changes.filter((change) => !excluded.has(change.from));

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function close() {
    dialog.current?.close();
    useReading.setState({ cleanup: false });
    requestAnimationFrame(() => {
      if (!editor.isDestroyed) editor.view.focus();
    });
  }

  function apply() {
    if (
      !editor.isDestroyed &&
      editor.isEditable &&
      editor.state.doc === snapshot.doc &&
      chosen.length
    ) {
      editor.view.dispatch(applyCorrections(editor.state, chosen));
    }
    close();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="cleanup-title"
      onCancel={close}
      onKeyDown={(event) => event.stopPropagation()}
      className="m-auto w-[580px] rounded-panel bg-pop p-5 text-sm text-ink shadow-panel backdrop:bg-scrim"
    >
      <div className="flex max-h-[75vh] flex-col gap-4">
        <h2
          id="cleanup-title"
          className="flex items-center gap-2 text-base font-bold"
        >
          <LuWandSparkles className="text-accent-text" />
          {t("cleanup.title")} ·{" "}
          {t(snapshot.selection.empty ? "cleanup.all" : "cleanup.selection")}
        </h2>
        <div className="flex flex-wrap gap-3">
          {(["letters", "spacing", "halfSpace"] as const).map((key) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-1.5"
            >
              <input
                type="checkbox"
                className="accent-accent"
                checked={options[key]}
                onChange={() => {
                  setOptions({ ...options, [key]: !options[key] });
                  setExcluded(new Set());
                }}
              />
              {t("cleanup." + key)}
            </label>
          ))}
        </div>
        <div className="thin-scrollbar min-h-0 divide-y divide-line overflow-auto rounded-control border border-line">
          {!changes.length && (
            <p className="p-5 text-center text-ink-muted">
              {t("cleanup.none")}
            </p>
          )}
          {changes.map(({ from, before, after }) => (
            <label
              key={from}
              className="flex cursor-pointer items-start gap-3 p-3 hover:bg-hover"
            >
              <input
                type="checkbox"
                className="mt-1 accent-accent"
                checked={!excluded.has(from)}
                onChange={() => {
                  const next = new Set(excluded);
                  if (!next.delete(from)) next.add(from);
                  setExcluded(next);
                }}
              />
              <span
                dir="auto"
                className="min-w-0 flex-1 leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]"
              >
                <span className="block text-ink-muted">{before}</span>
                <span className="block font-medium text-success">{after}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="me-auto text-xs text-ink-muted">
            {t("cleanup.undo")}
          </span>
          <UnifiedButton color="secondary" onClick={close}>
            {t("common.cancel")}
          </UnifiedButton>
          <UnifiedButton
            variant="contained"
            disabled={!chosen.length}
            onClick={apply}
          >
            {t("cleanup.apply", {
              value: chosen.length.toLocaleString(i18n.language),
            })}
          </UnifiedButton>
        </div>
      </div>
    </dialog>
  );
}
