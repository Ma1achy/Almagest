const HOME = 'src/core/physics/frames/apart.wgsl';
export const APART_SAYS = {
  'split-difference': `A chip's compiler may reorder a sum written out by hand and lose the low parts of two places. Take their difference with apart() of ${HOME}`,
};
const NAME = String.raw`[A-Za-z_][\w.]*(?:\[[^\]]*\])?(?:\.\w+)*`, GAP = String.raw`\s*`;
const HIGH = /(?:high|hi|origin|atM?)$/i, LOW = /(?:low|lo|residual|rest)$/i;
const last = name => name.replace(/\.[xyz]+$/, '').split('.').at(-1);
const pair = new RegExp(`\\(${GAP}(${NAME})${GAP}-${GAP}(${NAME})${GAP}\\)${GAP}([-+])${GAP}(?:\\(${GAP}(${NAME})${GAP}-${GAP}(${NAME})${GAP}\\)|(${NAME}))`, 'g');

/** Differences of split places that a shader writes out by hand. */
export function apartPlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || !/\.(wgsl|ts)$/.test(file) || file === HOME) continue;
    for (const m of text.matchAll(pair)) {
      const [what, a, b, , c, d, alone] = m, isSplit = c
        ? HIGH.test(last(a)) && HIGH.test(last(b)) && LOW.test(last(c)) && LOW.test(last(d))
        : HIGH.test(last(b)) && /residual$/i.test(last(alone));
      if (!isSplit) continue;
      out.push({ rule: 'split-difference', file, line: text.slice(0, m.index).split('\n').length, what: what.replace(/\s+/g, ' '), key: `${file}: ${what.replace(/\s+/g, ' ')}` });
    }
  }
  return out;
}
