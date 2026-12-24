const folded = new Map<string, string>();

function fold(character: string): string {
  if (character === "ي") return "ی";
  if (character === "ك") return "ک";
  if (/[\u064B-\u065F\u0670\u0640]/.test(character)) return "";
  if (/[\s\u200c]/.test(character)) return " ";
  const lower = character.toLowerCase();
  return lower.length === character.length ? lower : character;
}

/**
 * Gives a character the form in which texts are compared, so that two spellings
 * of the same Persian or Arabic text are equal: Arabic ي/ك against Persian ی/ک,
 * half-spaces, letter case, and vowel marks, which become "".
 */
export function foldCharacter(character: string): string {
  let result = folded.get(character);
  if (result === undefined) folded.set(character, (result = fold(character)));
  return result;
}

/** The form of a whole name in which it is compared with another. */
export function normalizeText(text: string): string {
  return Array.from(text, foldCharacter).join("").replace(/ +/g, " ").trim();
}
