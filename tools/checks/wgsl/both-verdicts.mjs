// Sets what the two checks of programs say beside each other, and judges nothing: node tools/checks/wgsl/both-verdicts.mjs CHROME.txt NUMBERS.json
// The first is what chrome.mjs printed, the second what laid-out.mjs kept by --numbers. Old: made within ten seconds. New: made within five minutes, and no larger than the list says, which holds every instruction and not only large growths.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bothVerdicts } from './both-verdicts-table.mjs';

const [chrome, numbers] = process.argv.slice(2).map(file => readFileSync(file, 'utf8')), list = JSON.parse(readFileSync(join(import.meta.dirname, 'laid-out.json'), 'utf8'));
const rows = bothVerdicts(chrome, JSON.parse(numbers), list), say = passes => passes ? 'passes' : 'FAILS';
console.log('| program | seconds | instructions | loops | old | new | why |\n|---|---|---|---|---|---|---|');
for (const { label, ms, kind, instructions, loops, old, now, why } of rows) console.log(`| ${label} | ${(ms / 1000).toFixed(1)}${kind === 'built' ? '' : ' ' + kind} | ${instructions} | ${loops} | ${say(old)} | ${say(now)} | ${why.join('; ')} |`);
const counted = (old, now) => rows.filter(row => row.old === old && row.now === now).length, by = test => rows.filter(({ why }) => why.some(one => test.test(one))).length;
console.log(`\n${rows.length} programs. Both pass ${counted(true, true)}, only the old fails ${counted(false, true)}, only the new fails ${counted(true, false)}, both fail ${counted(false, false)}.`);
console.log(`Slow or refused ${by(/^(?:slow|refused)$/)}, larger than their list ${by(/larger than its list/)}, new and larger than all of their kind ${by(/larger than all/)}, not on the list yet ${by(/not on the list/)}.`);
