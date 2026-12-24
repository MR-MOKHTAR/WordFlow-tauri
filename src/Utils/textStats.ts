/** Counts the words and characters in the HTML of a note's sections. */
export function countText(sections: string[]) {
  let words = 0;
  let characters = 0;
  for (const html of sections) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    // Each block ends a word, even though its text has no space at the end.
    for (const block of doc.querySelectorAll("p, h1, h2, h3, h4, h5, h6")) {
      const text = block.textContent ?? "";
      words += text.split(/\s+/).filter(Boolean).length;
      characters += [...new Intl.Segmenter().segment(text)].length;
    }
  }
  return { words, characters };
}
