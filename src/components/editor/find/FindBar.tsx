import { useEffect, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useEditorState, type Editor } from "@tiptap/react";
import { LuChevronDown, LuChevronUp, LuEqual, LuX } from "react-icons/lu";
import { useReading } from "../../../stores/reading";
import { useActiveEditor } from "../../../stores/activeEditor";
import { FIND_INPUT_ID, focusFindInput, useFindBar } from "../../../stores/find";
import { notify } from "../../../stores/toast";
import ToolButton from "../../toolbar/ToolButton";
import UnifiedButton from "../../ui/Buttons/UnifiedButton";
import {
  getFindState,
  moveToMatch,
  replaceAllMatches,
  replaceMatch,
  setFindQuery,
} from "./findExtension";

const fieldClass =
  "h-7 w-full rounded-control border border-line-strong bg-surface px-2 text-sm outline-none placeholder:text-ink-faint focus:border-accent-text rtl:text-right";

/** Finds and replaces in the open note. A row over the text, only while in use. */
export default function FindBar() {
  const isOpen = useFindBar((s) => s.isOpen);
  const editor = useActiveEditor((s) => s.editor);
  return isOpen && editor ? (
    <Bar key={editor.instanceId} editor={editor} />
  ) : null;
}

function Bar({ editor }: { editor: Editor }) {
  const { t, i18n } = useTranslation();
  const reading = useReading((s) => s.reading);
  const { withReplace, text, replacement, exact } = useFindBar();
  const { total, current } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { matches, current } = getFindState(editor.state);
      return { total: matches.length, current: current + 1 };
    },
  });

  useEffect(() => {
    if (!editor.isDestroyed) setFindQuery(editor, { text, exact });
  }, [editor, text, exact]);

  useEffect(
    () => () => {
      if (!editor.isDestroyed) setFindQuery(editor, null);
    },
    [editor],
  );

  const close = () => {
    useFindBar.setState({ isOpen: false });
    editor.view.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    close();
  };

  const onEnter = (action: (back: boolean) => void) => (e: KeyboardEvent) => {
    // Enter also ends a word that an input method is still composing.
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    action(e.shiftKey);
  };

  // A button that was used from the keyboard loses the focus when it gets
  // disabled, and with it the way to close the bar.
  const keepFocus = () => {
    if (!getFindState(editor.state).matches.length) focusFindInput();
  };

  const replaceOne = () => {
    replaceMatch(editor, replacement);
    keepFocus();
  };

  const replaceAll = () => {
    const count = replaceAllMatches(editor, replacement);
    notify("success", t("find.replaced", { value: number(count) }));
    keepFocus();
  };

  const number = (value: number) => value.toLocaleString(i18n.language);
  const count = total
    ? t("find.count", { current: number(current), total: number(total) })
    : text && t("find.none");

  return (
    <div
      role="search"
      aria-label={t("find.label")}
      onKeyDown={onKeyDown}
      className="flex shrink-0 items-start gap-1 border-b border-line bg-chrome px-3 py-1.5"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
        <Group>
          <input
            id={FIND_INPUT_ID}
            type="text"
            autoComplete="off"
            dir={text ? "auto" : undefined}
            value={text}
            onChange={(e) => useFindBar.setState({ text: e.target.value })}
            onKeyDown={onEnter((back) => moveToMatch(editor, back ? -1 : 1))}
            placeholder={t("find.text")}
            aria-label={t("find.text")}
            className={fieldClass}
          />
          <span
            aria-live="polite"
            className="w-20 shrink-0 px-1 text-xs whitespace-nowrap text-ink-muted"
          >
            {count}
          </span>
          <ToolButton
            label={t("find.previous")}
            shortcut="Shift+Enter"
            icon={<LuChevronUp size={16} />}
            disabled={!total}
            onClick={() => moveToMatch(editor, -1)}
          />
          <ToolButton
            label={t("find.next")}
            shortcut="Enter"
            icon={<LuChevronDown size={16} />}
            disabled={!total}
            onClick={() => moveToMatch(editor, 1)}
          />
          <ToolButton
            label={t("find.exact")}
            icon={<LuEqual size={16} />}
            active={exact}
            onClick={() => useFindBar.setState({ exact: !exact })}
          />
        </Group>
        {withReplace && !reading && (
          <Group>
            <input
              type="text"
              autoComplete="off"
              dir={replacement ? "auto" : undefined}
              value={replacement}
              onChange={(e) =>
                useFindBar.setState({ replacement: e.target.value })
              }
              onKeyDown={onEnter(() => replaceMatch(editor, replacement))}
              placeholder={t("find.replacement")}
              aria-label={t("find.replacement")}
              className={fieldClass}
            />
            <UnifiedButton
              size="small"
              variant="outlined"
              disabled={!total}
              onClick={replaceOne}
            >
              {t("find.replace")}
            </UnifiedButton>
            <UnifiedButton
              size="small"
              variant="outlined"
              disabled={!total}
              onClick={replaceAll}
            >
              {t("find.replaceAll")}
            </UnifiedButton>
          </Group>
        )}
      </div>
      <ToolButton
        label={t("common.close")}
        shortcut="Esc"
        icon={<LuX size={16} />}
        onClick={close}
      />
    </div>
  );
}

const Group = ({ children }: { children: ReactNode }) => (
  <div className="flex w-96 max-w-full items-center gap-1">{children}</div>
);
