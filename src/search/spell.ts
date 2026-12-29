/** Words that were nearly typed right. A word that is known stays as it is; a short one has to be right. */
/** Steps from one word to the other: a letter more, less, other, or two that changed places. Stops counting past `most`. */
export function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [], row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]; let v = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2]! + 1);
      next.push(v);
    }
    if (Math.min(...next) > most) return most + 1;
    before = row; row = next;
  }
  return row[b.length]!;
}
/** Mistakes that are forgiven in a word of this length. */
export const forgiven = (n: number) => n < 4 ? 0 : n < 8 ? 1 : 2;
/** The known word that was meant, or the word itself. Of several as near, none: that would be a guess. */
export function meant(word: string, known: ReadonlySet<string>): string {
  if (known.has(word)) return word;
  let best = word, least = forgiven(word.length) + 1, twice = false;
  for (const k of known) { if (k.length < 4) continue; const d = apart(word, k, least); if (d < least) { best = k; least = d; twice = false; } else if (d === least && d <= forgiven(word.length)) twice = true; }
  return twice ? word : best;
}
