export const REPEAT_SAYS = {
  rock: 'The law of solid rock stands once, in src/makers/land/terrain/rock-look/solid.wgsl and the files it imports. A marched cliff and a placed wall both ask it over the outline they give as rock_field_outline, and the processor asks its twin. Change it there.',
};

const ROCK = 'src/makers/land/terrain/rock-look/';
// source: ESTIMATE, as many lines as no two rock functions share by chance
const RUN = 8;

const plain = text => text.replace(/\/\*[\s\S]*?\*\//g, t => t.replace(/[^\n]/g, ' ')).split('\n')
  .map((line, i) => [line.replace(/\/\/.*$/, '').replace(/\b\d[\w.]*\b/g, '#').replace(/\s+/g, ''), i + 1])
  .filter(([line]) => /\w/.test(line) && !/^(?:\}|\w+:[\w<>,#]+,$|(?:\w+,)+$|(?:break|continue);)/.test(line));

/** Runs of lines that the rock law has twice, or that another shader has too: with other numbers they are still a second copy. */
export function rockRepeats(files) {
  const runs = new Map(), faults = [];
  const shaders = [...files].filter(([file]) => file.endsWith('.wgsl')).sort(([a], [b]) => Number(b.startsWith(ROCK)) - Number(a.startsWith(ROCK)) || a.localeCompare(b));
  for (const [file, source] of shaders) {
    const lines = plain(source);
    let told = -1;
    for (let i = 0; i + RUN <= lines.length; i++) {
      const run = lines.slice(i, i + RUN).map(([line]) => line).join('\n');
      const first = runs.get(run);
      if (!first) { if (file.startsWith(ROCK)) runs.set(run, { file, i, line: lines[i][1] }); continue; }
      if (i <= told || (first.file === file && i < first.i + RUN)) continue;
      told = i + RUN;
      const what = `the lines of ${first.file}:${first.line} again`;
      faults.push({ rule: 'rock', file, line: lines[i][1], what, key: `${file}: ${what}` });
    }
  }
  return faults;
}
