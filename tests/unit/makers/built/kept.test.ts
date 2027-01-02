import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { listAllSpaceBases } from '../../../../src/makers/built/space-works/design/bases';
import { auditSpaceBase } from '../../../../src/makers/built/space-works/design/synthesize';
import { evaluateWorkLifecycleAt } from '../../../../src/makers/built/space-works/lifecycle';
import { momentAfterYears } from '../../../../src/makers/built/space-works/units';
import { BOATS } from '../../../../src/makers/built/towns/buildings/boat/boats';
import { things, weigh } from '../../../../src/makers/life/alien/machines/thing';
import { STUFF, aged } from '../../../../src/makers/life/alien/machines/stuff';
import { vehicleBases } from '../../../../src/makers/built/vehicles/bases';

function digest(value: unknown) {
  const text = JSON.stringify(value, (_, field) => typeof field === 'bigint' ? String(field) : field);
  return createHash('sha256').update(text).digest('hex');
}

it('keeps the authored space records, fitted budgets, refusals and abandoned stages', () => {
  const measured: unknown[] = [], works = listAllSpaceBases().map(base => {
    const { result } = auditSpaceBase(base, true);
    const ages = result.ok ? [1, 10, 30, 1000].map(years =>
      evaluateWorkLifecycleAt({ ...result.value, abandonedAfterYears: 10 }, momentAfterYears(0n, years))) : [];
    const { measured: real, ...body } = base.body as Record<string, unknown>;
    if (real) measured.push(body.id);
    return [body, result, ages];
  });
  // source: the craft that were drawn anew after the real ones on 31 December 2026 bear their measured lines beside the record, which changes no budget, refusal or age
  expect(measured).toEqual(['comes-back', 'first-round', 'moon-lander', 'tall-fins', 'three-to-the-moon', 'whole-ship', 'winged-carrier']);
  expect(digest(works)).toBe('c7257724ab8e0969e4b9fb11180695c5e6739e89e5a98806bad4defc007280ee');
});

// source: counted again on 1 January 2027, when powers, angles and lengths in the lines and the floating of a hull went over to core/math/det, for those of a processor end in another digit on another machine
const AFLOAT: Record<string, string> = {
  'raft name': 'df30ceaccac1', 'raft lines': 'ca5e9bc0c705', 'raft body': 'aad821ce04ab', 'raft mass': 'b16a3a20e97c', 'raft canvas': '5feceb66ffc8',
  'raft ce': '5feceb66ffc8', 'raft cruise': '1e9d7c27c8bb', 'raft why': '22fb39b0ac41', 'raft side': '8f412798c752', 'raft pose': 'c49ecacef104',
  'raft draught': 'a4ffad81462d', 'raft freeboard': '9e362330e1e4', 'rowing name': '5f74c55e9162', 'rowing lines': 'ef4d496c0ecc',
  'rowing mass': 'b3a875532e82', 'rowing canvas': '5feceb66ffc8', 'rowing ce': '5feceb66ffc8', 'rowing cruise': 'ec6c168f4411',
  'rowing why': '87bee267031b', 'rowing body': 'b524ff1ee9fc', 'rowing pose': '3216ccb86e0b', 'rowing draught': '683e45d30c67',
  'rowing freeboard': '166c3136a23d', 'rowing side': 'd7f62fb1ed7e', 'fishing name': '0baab5049c74', 'fishing lines': '82ba3fcfb25d',
  'fishing mass': '406353a06cfe', 'fishing canvas': 'ef2d127de37b', 'fishing ce': '72d73db944cf', 'fishing cruise': '94d362738276',
  'fishing why': '78748d8225fd', 'fishing side': '8846a2a352b4', 'fishing body': '3592d7c897a7', 'fishing pose': '29bce900d440',
  'fishing draught': '0581bf858b1c', 'fishing freeboard': 'ff634133e3a3', 'sailing name': '78b2c7250238', 'sailing lines': '9fe93c75a14b',
  'sailing mass': '4f69a6b750d8', 'sailing canvas': '670671cd9740', 'sailing ce': '94d362738276', 'sailing cruise': 'f491e65f8d4b',
  'sailing why': '832049c37112', 'sailing side': 'bffaac70dbd4', 'sailing body': '6fd5ff57668e', 'sailing pose': 'a2894101407c',
  'sailing draught': '9769d999367c', 'sailing freeboard': 'f136b6fb2819', 'barge name': '0aa94630d731', 'barge lines': '224f558a75eb',
  'barge mass': '6998c5b125f3', 'barge canvas': '5feceb66ffc8', 'barge ce': '5feceb66ffc8', 'barge cruise': '0814305f8cfb', 'barge why': '52ae9184da4e',
  'barge side': '776f372c7387', 'barge body': '94a978773ea3', 'barge pose': '9560a0f43524', 'barge draught': '8845a126e3c4',
  'barge freeboard': '0bf2b79ae265', 'ferry name': '76146df9b43f', 'ferry lines': 'e36f77940a04', 'ferry mass': 'c94ad63e8499',
  'ferry canvas': '5feceb66ffc8', 'ferry ce': '5feceb66ffc8', 'ferry cruise': 'e7f6c011776e', 'ferry why': 'e867fd1194d9', 'ferry side': 'b62abd1586f3',
  'ferry body': 'f57a71fbf1fe', 'ferry pose': 'b90221e626ed', 'ferry draught': 'e85d4766fb32', 'ferry freeboard': '84f49c2607cf',
  'freighter name': '5770c523303c', 'freighter lines': 'f0af82700912', 'freighter mass': '52cae5fa003b', 'freighter canvas': '5feceb66ffc8',
  'freighter ce': '5feceb66ffc8', 'freighter cruise': 'a22eea496bce', 'freighter why': 'b9452a1fdad6', 'freighter side': '1f0398fb6300',
  'freighter body': 'fb213b4e97f7', 'freighter pose': 'd815516bfd58', 'freighter draught': '696b010f9661', 'freighter freeboard': 'd5f13ab7f537',
};
it('keeps every boat’s lines, loads, equilibrium and fittings at seed 101', () => {
  for (const [name, make] of Object.entries(BOATS)) for (const [part, value] of Object.entries(make(101))) {
    if (typeof value === 'function' || value === undefined) continue;
    expect(digest(value).slice(0, 12), `${name} ${part}: ${JSON.stringify(value).slice(0, 2000)}`).toBe(AFLOAT[`${name} ${part}`]);
  }
});

it('keeps machine dimensions, masses and material changes', () => {
  const masses = things().map(machine => [machine.id, weigh(machine)]);
  const surfaces = Object.keys(STUFF).map(id => [id, [0, 1, 60, 350, 100001].map(years => aged(id, years))]);
  expect(digest([masses, surfaces])).toBe('83067922f2c38d9698b12f1f50aac1076215ec8aace87c3b7953b0086f13a807');
});

it('keeps every dated carrier and part range', () => {
  expect(digest(vehicleBases)).toBe('0d638f0b92e9003faf3a8a4b57920c64e8ff6012f37428ab48e98cbf1e8c4eb0');
});
