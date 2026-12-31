import { test } from "node:test";
import assert from "node:assert/strict";
import { Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { history, undo } from "@tiptap/pm/history";
import {
  cleanPersian,
  corrections,
  applyCorrections,
} from "../src/components/editor/cleanup.ts";

const options = { letters: true, spacing: true, halfSpace: false };

test("Persian transcript cleanup is repeatable and half-spaces are opt-in", () => {
  const clean = cleanPersian("يك  متن ،براي من ! مي خواهم؛نمي دانم", options);
  assert.equal(clean, "یک متن، برای من! می خواهم؛ نمی دانم");
  assert.equal(cleanPersian(clean, options), clean);
  assert.equal(
    cleanPersian(clean, { ...options, halfSpace: true }),
    "یک متن، برای من! می‌خواهم؛ نمی‌دانم",
  );
});

test("indentation, numbers, Latin text and existing half-spaces survive", () => {
  for (const text of [
    "  متن\t۱۲٫۳\nمی‌روم",
    "https://example.com/a?b=1",
    "3.14  15:09",
    "سطر\u00a0دوم",
  ]) {
    assert.equal(cleanPersian(text, options), text);
  }
  assert.equal(
    cleanPersian("كيف  حالك ؟", { ...options, letters: false }),
    "كيف حالك؟",
  );
});

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "inline*" },
    wordInline: { inline: true, group: "inline", attrs: { source: {} } },
    text: { group: "inline" },
  },
  marks: { wordRun: { attrs: { source: {} } }, bold: {}, link: {} },
});

function fixture() {
  const doc = schema.node("doc", null, [
    schema.node("paragraph", null, [
      schema.text("يك  متن", [
        schema.mark("bold"),
        schema.mark("wordRun", { source: "key:4" }),
      ]),
      schema.node("wordInline", { source: "key:8" }),
      schema.text("لينك", [schema.mark("link")]),
      schema.text("مي خواهم"),
    ]),
  ]);
  return EditorState.create({ doc, plugins: [history()] });
}

test("edits preserve source marks, links and references and undo in one step", () => {
  const state = fixture();
  const changes = corrections(state, options);
  assert.equal(changes.length, 2);
  const updated = state.apply(applyCorrections(state, changes));
  const para = updated.doc.firstChild;
  assert.equal(para.firstChild.text, "یک متن");
  assert.deepEqual(
    para.firstChild.marks,
    state.doc.firstChild.firstChild.marks,
  );
  assert.equal(para.child(1).attrs.source, "key:8");
  assert.equal(para.child(2).text, "لينك");
  assert.equal(para.lastChild.text, "می خواهم");
  let restored;
  assert.ok(
    undo(updated, (tr) => {
      restored = updated.apply(tr);
    }),
  );
  assert.ok(restored.doc.eq(state.doc));
});

test("only the chosen range or accepted suggestion is changed", () => {
  let state = fixture();
  const one = state.apply(
    applyCorrections(state, corrections(state, options).slice(1)),
  );
  assert.equal(one.doc.firstChild.firstChild.text, "يك  متن");
  state = state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, 1, 3)),
  );
  const selected = state.apply(
    applyCorrections(state, corrections(state, options)),
  );
  assert.equal(selected.doc.firstChild.firstChild.text, "یک  متن");
  assert.equal(selected.doc.firstChild.lastChild.text, "مي خواهم");
});
