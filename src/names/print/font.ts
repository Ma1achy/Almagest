// Our own pixel letters, 5 across and 7 down, capitals only. One word a letter, one base-32 digit a row.
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'._";
const ROWS = `EHHVHHH UHHUHHU FGGGGGF UHHHHHU VGGUGGV VGGUGGG FGGJHHE HHHVHHH V44444V 31111HE HIKOKIH GGGGGGV HRLLHHH HPLLJHH EHHHHHE UHHUGGG EHHHLID UHHUKIH FGGE11U V444444 HHHHHHE HHHHHA4 HHHLLRH HHA4AHH HHA4444 V1248GV EHJLPHE 4C4444E EH1248V U11E11U HHHV111 VGGU11U EGGUHHE V124444 EHHEHHE EHHF11E 000E000 4400000 0000044 000000V`.split(' ');
/** Letters without a drawing lose their accents; other scripts become a small square. */
export const drawable = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/ß|ẞ/g, 'SS').replace(/Æ/g, 'AE').replace(/Ø/g, 'O').replace(/Œ/g, 'OE').replace(/’/g, "'");
/** Calls `dot` for every filled pixel; returns the width in pixels. */
export function letters(s: string, dot: (x: number, y: number) => void): number {
  let x = 0;
  for (const c of drawable(s)) {
    const g = ROWS[CHARS.indexOf(c)];
    if (c !== ' ') for (let y = 0; y < 7; y++) { const row = g && CHARS.includes(c) ? parseInt(g[y]!, 32) : y > 1 && y < 5 ? 14 : 0; for (let i = 0; i < 5; i++) if (row & (16 >> i)) dot(x + i, y); }
    x += c === ' ' ? 4 : 6;
  }
  return Math.max(0, x - 1);
}
