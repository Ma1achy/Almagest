import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { defaultCosmology, today } from '../../../../../src/core/physics/cosmology';
import { T_CMB } from '../../../../../src/core/physics/light/spectrum-domain';
import { LAYER } from '../../../../../src/kinds/cosmos/early-universe/background/sky';

const law = defaultCosmology();
const tool = 'tools/studies/objects/universe/history.mjs';
const request = (flag: string, values: object) => JSON.parse(execFileSync(process.execPath, [tool, flag], {
  input: JSON.stringify(values), encoding: 'utf8',
}));

it('hands the same clock, distances and densities to Python as the catalogue uses', () => {
  const redshifts = [0.01, 0.1, 1, 3, 10, 1100], cluster = 0.3;
  const history = request('--history', { redshifts, cluster });
  expect(history.firstLightKelvin).toBe(T_CMB);
  expect(history.samples).toEqual(redshifts.map(z => [
    law.conformalHubblePerMpc(z), law.conformalSlope(z), law.etaMpc(z), law.ageGyr(z), law.comovingMpc(z),
  ]));
  const massSolar = 1.4e15;
  const planes = request('--lens', { lens: cluster, sources: redshifts, massSolar });
  expect(planes.sourcesMpc).toEqual(redshifts.map(law.comovingMpc));
  expect(planes.lensMpc).toBe(law.comovingMpc(cluster));
  expect(planes.r200Kpc).toBe(law.r200Kpc(massSolar, cluster));
});

it('passes the expansion history to the Rust projection on the solver grid', () => {
  const data = readFileSync('src/kinds/cosmos/early-universe/tables.bin');
  const rows = new Map<string, number[]>();
  let at = 4;
  for (let i = 0; i < data.readUInt32LE(0); i++) {
    const name = data.toString('latin1', at, at + 8).replace(/\0+$/, '');
    const width = data.readUInt32LE(at + 8), rank = data.readUInt32LE(at + 12);
    at += 16;
    let count = 1;
    for (let j = 0; j < rank; j++, at += 4) count *= data.readUInt32LE(at);
    if (width === 8) rows.set(name, Array.from({ length: count }, (_, j) => data.readDoubleLE(at + width * j)));
    at += width * count;
  }
  const x = rows.get('x')!, rate = rows.get('hubble')!, chi = rows.get('chi')!;
  expect(rate.length).toBe(x.length);
  const cluster = .3;
  expect(rows.get('cluster')).toEqual([
    law.angularDiameterMpc(cluster), law.criticalDensitySolarPerMpc3(cluster), law.expansion(cluster), today.hubbleOver100,
  ]);
  for (let i = 0; i < x.length; i++) {
    const z = Math.expm1(-x[i]!);
    expect(rate[i]! / law.conformalHubblePerMpc(z)).toBeCloseTo(1, 6);
    expect(chi[i]!).toBeCloseTo(law.comovingMpc(z), 3);
  }
  expect(rows.get('layer')!.slice(0, 3)).toEqual([LAYER.near, LAYER.far, LAYER.middle]);
});
