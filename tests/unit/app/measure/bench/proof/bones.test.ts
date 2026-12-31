import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bones, links } from '../../../../../../src/app/measure/bench/proof/bones/index.dev';
import { held } from '../../../../../../src/app/measure/bench/proof/bones/holds.dev';
import { plugs } from '../../../../../../src/session/plug/cards';
import shots from '../../../../../../src/session/flight/shots.json';
import { parse, wordsOf } from '../../../../../../src/ui/verbs.mjs';

const hole = { holes: [{ massKg: 8.5e36, gravityRadiusM: 6.312e9 }], home: { address: 'a' }, back: { address: 'a' } };

it('holds a product of readings to its law and says what it found', () => {
  const law = { law: 'G M / c²', of: { 'holes.0.gravityRadiusM': 1, 'holes.0.massKg': -1 }, is: 7.42616e-28, within: 0.001 };
  expect(held(hole, law).holds).toBe(true);
  expect(held({ holes: [{ ...hole.holes[0], massKg: 9e36 }] }, law).holds).toBe(false);
  expect(held({}, law)).toMatchObject({ holds: false, found: expect.stringContaining('holes') });
});

it('compares two answers, a number with its share, and whole records', () => {
  const says = (that: string) => held(hole, { law: 'test', that }).holds;
  expect(says('home = back')).toBe(true);
  expect(says("home.address != 'a'")).toBe(false);
  expect(says('holes.0.massKg ~ 8.6e36 within 0.02')).toBe(true);
  expect(says('holes.0.massKg ~ 8.6e36 within 0.001')).toBe(false);
  expect(says('holes.0.massKg < holes.0.gravityRadiusM')).toBe(false);
  expect(says('home.missing = 1')).toBe(false);
});

it('takes a face that nobody asked for no link, and one still working for waiting', () => {
  const row = { asker: 'waters', face: 'crust', asked: 2, answered: 0, refused: {} };
  expect(links(['waters asks crust', 'planet asks crust'], [row])).toMatchObject([{ holds: false, waits: true }, { holds: false, found: 'never asked' }]);
  expect(links(['anyone asks crust'], [{ ...row, answered: 1 }])[0]!.holds).toBe(true);
  expect(links(['waters asks crust'], [{ ...row, refused: { 'not-in-yet': 1 } }])[0]).not.toHaveProperty('waits');
});

it.each(Object.entries(bones))('%s names commands, faces, views and tests that exist', (_, bone) => {
  for (const line of [...bone.go, ...Object.values(bone.ask)]) expect(() => parse(wordsOf(line)), line).not.toThrow();
  const faces = plugs.flatMap(plug => Object.keys(plug.gives ?? {}));
  for (const want of bone.linked) expect(faces).toContain(want.split(' asks ')[1]);
  for (const name of bone.seen) expect(Object.keys(shots)).toContain(name);
  if (!bone.held) return;
  expect(existsSync(bone.held.test)).toBe(true);
  expect(readFileSync(bone.held.cut.file, 'utf8').split(bone.held.cut.text)).toHaveLength(2);
});
