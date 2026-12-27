import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PRESETS } from '../../src/makers/galaxy/presets/galaxies';
import { galaxyInput } from '../../src/makers/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../src/makers/galaxy/physics/potential';
import { params } from '../../src/makers/galaxy/physics/data/params';

const source = join(__dirname, 'hll.cpp');
const maker = readFileSync(join(__dirname, 'roberts-table.ts'), 'utf8').replace(/^import .*\n/gm, '');
const sha256 = createHash('sha256').update(maker)
  .update(readFileSync(source)).digest('hex');
const exe = join(mkdtempSync(join(tmpdir(), 'roberts-')), 'hll');
execFileSync('c++', ['-std=c++17', '-O3', '-ffp-contract=fast', '-mcpu=native', source, '-o', exe]);
const log = (a: number, b: number, n: number) =>
  Array.from({ length: n }, (_, i) => a * (b / a) ** (i / (n - 1)));
const span = [];
for (const p of [PRESETS.spiral, PRESETS.edge_on, PRESETS.barred]) {
  const m = new GalaxyPotential(galaxyInput(p, true));
  for (const r of log(.02 * m.rd, 3 * m.profiles!.rHI, 96))
    for (const pitch of [p.pitchDeg * Math.PI / 180, m.pitchRad])
      span.push(2 * Math.PI * Math.sin(pitch) * m.circularSpeed(r) / (p.arms * params.cEff));
}
const axes = [log(.25, 8, 24), log(.02, .4, 12), [.5, 1, 1.5], [.15, .3, .5],
  log(Math.min(...span), Math.max(...span), 6)];
const jobs = [];
// omega = Omega L/c, so v_c/c = omega m / (2 pi sin i).
// Reference m=2. At runtime rescale Qs by m/2 at fixed omega.
for (const mach of axes[0]!) for (const q of axes[1]!) for (const gamma of axes[2]!)
  for (const sin of axes[3]!) for (const omega of axes[4]!)
    jobs.push([mach, q * 2 * (omega / (2 * Math.PI * sin)) ** 2, gamma, omega]);
console.log(axes, jobs.length);
const raw = execFileSync(exe, { input: jobs.map(j => j.join(' ')).join('\n'), maxBuffer: 32 << 20 });
if (process.argv[3]) writeFileSync(process.argv[3], raw);
const data = new Float64Array(raw.buffer, raw.byteOffset, raw.byteLength / 8);
let massError = 0, unconverged = 0, limited = 0;
const rows = jobs.map((_, i) => {
  const row = Array.from(data.subarray(i * 69, (i + 1) * 69));
  if (!row.every(Number.isFinite) || row.length !== 69) throw Error('Unstable row ' + i);
  massError = Math.max(massError, Math.abs(row[1]! - 1));
  if (row[4]! < 1) limited++;
  if (row[0]! >= 1e-6) unconverged++;
  return JSON.stringify(row.map(x => Number(x.toPrecision(8))));
});
console.log({ massError, unconverged, limited });
writeFileSync(process.argv[2] ?? join(__dirname, 'roberts-table.json'),
  JSON.stringify({ sha256, axes, massError, unconverged, limited }).slice(0, -1) + ',"rows":[\n' + rows.join(',\n') + ']}\n');
