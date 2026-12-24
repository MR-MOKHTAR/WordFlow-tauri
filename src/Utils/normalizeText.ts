/**
 * Makes two spellings of the same Persian or Arabic text compare as equal:
 * Arabic ي/ك against Persian ی/ک, half-spaces, vowel marks and letter case.
 */
export function normalizeText(text: string): string {
  return text
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\s\u200c]+/g, " ")
    .trim()
    .toLocaleLowerCase();
}
