import type { Node } from "@tiptap/pm/model";
import { foldCharacter } from "../../../Utils/normalizeText";

export type FindQuery = {
  text: string;
  /** Only the very same characters match, also half-spaces and vowel marks. */
  exact: boolean;
};

export type Match = { from: number; to: number };

/** Stands for a picture or a line break, which no match can reach across. */
const BARRIER = "\uFFFC";

/** Every place in the document where the text of the query stands. */
export function findMatches(doc: Node, { text, exact }: FindQuery): Match[] {
  const fold = exact ? (character: string) => character : foldCharacter;
  const wanted = text.split("").map(fold).join("");
  const matches: Match[] = [];
  if (!wanted) return matches;

  doc.descendants((block, blockStart) => {
    if (!block.isTextblock) return true;

    let content = "";
    // Where each character of `content` stands, and at last where the text ends.
    const starts: number[] = [];
    block.forEach((child, offset) => {
      const start = blockStart + 1 + offset;
      const characters = child.isText ? child.text! : BARRIER;
      for (let i = 0; i < characters.length; i++) {
        const character = child.isText ? fold(characters[i]) : BARRIER;
        if (!character) continue;
        content += character;
        starts.push(start + i);
      }
    });
    starts.push(blockStart + 1 + block.content.size);

    let at = content.indexOf(wanted);
    while (at !== -1) {
      const end = at + wanted.length;
      // Up to the next character that counts, so vowel marks stay with their letter.
      matches.push({ from: starts[at], to: starts[end] });
      at = content.indexOf(wanted, end);
    }
    return false;
  });
  return matches;
}
