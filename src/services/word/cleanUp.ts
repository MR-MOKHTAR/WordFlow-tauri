import { isSourceUsed } from "../db/wordLinks";
import { forgetWordSource, wordSources } from "./wordFiles";

/** Deletes the app's copies of Word files whose notes are gone. */
export async function forgetUnusedSources() {
  for (const key of await wordSources()) {
    if (!(await isSourceUsed(key))) await forgetWordSource(key);
  }
}
