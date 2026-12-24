import { Extension, type Editor } from "@tiptap/core";
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { useFindBar } from "../../../stores/find";
import { scrollCaretIntoView } from "../scrollCaretIntoView";
import { findMatches, type FindQuery, type Match } from "./findMatches";

type FindState = {
  query: FindQuery | null;
  matches: Match[];
  /** The index of the match that the user is at, or -1. */
  current: number;
};

const NOTHING: FindState = { query: null, matches: [], current: -1 };

/** How many matches are marked on each side of the current one. */
const MARKED = 500;

const key = new PluginKey<FindState>("find");

/** The first match from this position on, starting over at the end of the text. */
function matchFrom(matches: Match[], position: number): number {
  const next = matches.findIndex(({ from }) => from >= position);
  return next === -1 && matches.length ? 0 : next;
}

/** Marks what the user looks for in the text. */
export const Find = Extension.create({
  name: "find",

  addKeyboardShortcuts: () => ({
    Escape: () => {
      if (!useFindBar.getState().isOpen) return false;
      useFindBar.setState({ isOpen: false });
      return true;
    },
  }),

  addProseMirrorPlugins: () => [
    new Plugin<FindState>({
      key,
      state: {
        init: () => NOTHING,
        apply(tr, previous) {
          const change: Partial<FindState> | undefined = tr.getMeta(key);
          if (!change && !tr.docChanged) return previous;
          const { query, ...rest } = { ...previous, ...change };
          if (!query) return NOTHING;
          if (!tr.docChanged && query === previous.query) return { query, ...rest };
          const matches = findMatches(tr.doc, query);
          return { query, matches, current: matchFrom(matches, tr.selection.from) };
        },
      },
      props: {
        decorations(state) {
          const { matches, current } = key.getState(state)!;
          if (!matches.length) return null;
          const first = Math.max(0, current - MARKED);
          return DecorationSet.create(
            state.doc,
            matches.slice(first, current + MARKED).map(({ from, to }, i) =>
              Decoration.inline(from, to, {
                class: first + i === current ? "find-match find-current" : "find-match",
              }),
            ),
          );
        },
      },
    }),
  ],
});

export const getFindState = (state: EditorState): FindState =>
  key.getState(state) ?? NOTHING;

/** Selects the current match and brings it into view. */
function goToCurrent(editor: Editor, tr: Transaction, { matches, current }: FindState) {
  const match = matches[current];
  if (!match) return editor.view.dispatch(tr);
  tr.setSelection(TextSelection.create(tr.doc, match.from, match.to));
  editor.view.dispatch(tr.setMeta(key, { current }));
  // ProseMirror itself scrolls only while the user is in the text, not in the bar.
  scrollCaretIntoView(editor.view);
}

/** Starts looking for something else, or stops with `null`. */
export function setFindQuery(editor: Editor, query: FindQuery | null) {
  editor.view.dispatch(editor.state.tr.setMeta(key, { query }));
  if (query) goToCurrent(editor, editor.state.tr, getFindState(editor.state));
}

/** Goes to the next match, or with -1 to the previous one. */
export function moveToMatch(editor: Editor, step: 1 | -1) {
  const found = getFindState(editor.state);
  const { length } = found.matches;
  if (!length) return;
  const current = (found.current + step + length) % length;
  goToCurrent(editor, editor.state.tr, { ...found, current });
}

function replace(tr: Transaction, { from, to }: Match, text: string) {
  if (!text) return tr.delete(from, to);
  // The new text looks like the first letter of the old one.
  const marks = tr.doc.resolve(from).nodeAfter?.marks;
  return tr.replaceWith(from, to, tr.doc.type.schema.text(text, marks));
}

/** Replaces the current match and goes to the next one. */
export function replaceMatch(editor: Editor, text: string) {
  const { matches, current } = getFindState(editor.state);
  const match = matches[current];
  if (!match) return;
  const tr = replace(editor.state.tr, match, text);
  // Behind the new text, so that a match inside it isn't replaced again.
  const behind = tr.doc.resolve(match.from + text.length);
  editor.view.dispatch(tr.setSelection(TextSelection.near(behind)));
  goToCurrent(editor, editor.state.tr, getFindState(editor.state));
}

/** Replaces every match in one step, so that one undo brings all of them back. */
export function replaceAllMatches(editor: Editor, text: string): number {
  const { matches } = getFindState(editor.state);
  if (!matches.length) return 0;
  const { tr } = editor.state;
  // From the end, so that the places of the other matches stay right.
  for (const match of [...matches].reverse()) replace(tr, match, text);
  editor.view.dispatch(tr);
  return matches.length;
}
