// Sets what the two checks of programs say beside each other, and judges nothing: node tools/checks/wgsl/both-verdicts.mjs CHROME.txt LAID-OUT.txt
// The first is what chrome.mjs printed, the second what laid-out.mjs printed. Old: made within ten seconds. New: made within five minutes, and no larger than the list says.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bothVerdicts } from './both-verdicts-table.mjs';

const [chrome, laid] = process.argv.slice(2).map(file => readFileSync(file, 'utf8')), list = JSON.parse(readFileSync(join(import.meta.dirname, 'laid-out.json'), 'utf8'));
const rows = bothVerdicts(chrome, laid, list), say = passes => passes ? 'passes' : 'FAILS';
console.log('| program | seconds | instructions | loops | old | new |\n|---|---|---|---|---|---|');
for (const { label, ms, kind, instructions, loops, old, now } of rows) console.log(`| ${label} | ${(ms / 1000).toFixed(1)}${kind === 'built' ? '' : ' ' + kind} | ${instructions} | ${loops} | ${say(old)} | ${say(now)} |`);
const counted = (old, now) => rows.filter(row => row.old === old && row.now === now).length;
console.log(`\n${rows.length} programs. Both pass ${counted(true, true)}, only the old fails ${counted(false, true)}, only the new fails ${counted(true, false)}, both fail ${counted(false, false)}.`);
