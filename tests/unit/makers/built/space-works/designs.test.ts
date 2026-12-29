import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { listAllSpaceBases } from '../../../../../src/makers/built/space-works/design/bases';

it('keeps every design id in the same source group and order', () => {
  const ids = listAllSpaceBases().map(base => [base.sourceGroup, base.id]);
  expect(ids).toHaveLength(186);
  expect(createHash('sha256').update(JSON.stringify(ids)).digest('hex')).toBe('d779ccb77cfb5b5b9bcb87d6ddfebb610c162f40f27690056ecba11bff1ad6a1');
});

import { chooseDriveForBase } from '../../../../../src/makers/built/space-works/design/propulsion/preference';
import { findDriveSpec } from '../../../../../src/makers/built/space-works/design/propulsion/drives';

it('selects a support from the fittings and a drive from the brief even after a change of name', () => {
  const bases = listAllSpaceBases();
  expect(bases.find(base => base.id === 'thrower')?.provisions.support).toBe('rail');
  expect(bases.find(base => base.id === 'cloud-raft')?.provisions.support).toBe('envelope');
  const renamed = { ...bases[0]!, id: 'other', family: 'instrument' as const, body: {} };
  const drives = [findDriveSpec('solar-electric'), findDriveSpec('methane-lox')];
  const provisions = { ...renamed.provisions, preferredDrives: [drives[1]!.id] };
  expect(chooseDriveForBase({ ...renamed, provisions }, drives, 400, undefined)).toBe(drives[1]);
  expect(chooseDriveForBase(renamed, [], 400, undefined)).toBeUndefined();
});

import { compatibleBodies, chooseDesign } from '../../../../../src/makers/built/space-works/design/choose';
import { listKnownBasePeoples } from '../../../../../src/makers/built/space-works/design/people-face';

it('matches the breathing medium, locomotion, symmetry and temperature of the builders without asking their name', () => {
  const builders = { ...listKnownBasePeoples().find(people => !people.imagined)!, techLevel: 1 };
  const renamed = { ...builders, name: 'New builders', id: 'unlisted' };
  expect(compatibleBodies(builders, renamed)).toBe(true);
  expect(compatibleBodies(builders, { ...builders, medium: builders.medium === 'air' ? 'water' : 'air' })).toBe(false);
  expect(compatibleBodies(builders, { ...builders, fliesInAir: !builders.fliesInAir })).toBe(false);
  expect(compatibleBodies(builders, { ...builders, comfortTempRangeK: [1, 2] })).toBe(false);
  for (const family of ['ship', 'station'] as const) {
    const chosen = chooseDesign(family, 'carry', 4, builders, 101, false);
    expect(chosen).toMatchObject({ ok: true, value: { imagined: false } });
    expect(chooseDesign(family, 'carry', 4, renamed, 101, false)).toEqual(chosen);
  }
});
