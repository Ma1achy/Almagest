// What the sea about the floating islands is told of them is what their own maker says (src/makers/alien-seas/core/planet-ocean/src/isle/{plan,views}.rs).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ISLES } from '../../../../src/makers/alien-seas/isles';
import { RIMS, isleRims } from '../../../../src/makers/alien-seas/rims';

const text = (f: string) => readFileSync(new URL(`../../../../src/makers/alien-seas/core/planet-ocean/src/isle/${f}.rs`, import.meta.url), 'utf8');
it('sizes of each island', () => {
  const plan = text('plan'), base = /pub fn base\(\).*/.exec(plan)![0], of = (row: string, k: string) => Number((new RegExp(`\\b${k}: ([\\d.]+)`).exec(row) ?? new RegExp(`\\b${k}: ([\\d.]+)`).exec(base))![1]);
  for (const [name, v] of Object.entries(RIMS)) { const row = name === 'quillborne' ? base : plan.split('\n').find(l => l.trimStart().startsWith(`"${name}" =>`))!; expect(['a', 'b', 'shelf', 'lip'].map(k => of(row, k)), name).toEqual([...v]); }
});
it('which islands each view has, and where', () => {
  const lines = text('views').split('\n'), list = (l: string) => [...(/isles: vec!\[(.*?)\], (?:cell|eye|water)/.exec(l)?.[1] ?? '').matchAll(/\("([\w-]+)", \[([-\d.]+), ([-\d.]+)\], ([-\d.]+)\)/g)].map(m => [m[1]!, Number(m[2]), Number(m[3]), Number(m[4])]), usual = list(lines.find(l => l.includes('let d = View'))!);
  for (const v of ISLES) { const own = list(lines.find(l => l.trimStart().startsWith(`"${v}" =>`))!); expect(isleRims(v).map(r => [r.name, ...r.at, r.yaw]), v).toEqual(own.length ? own : usual); }
});
