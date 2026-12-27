import { expect, it } from 'vitest';
import { askBare } from '../../src/ui/bare-agent';

const session = { clock: { now: 0n }, camera: { width: 1, height: 1 }, debug: {}, obs: {}, renderer: { bare: true }, travel: null } as unknown as Parameters<typeof askBare>[0];
const ask = async (...words: string[]) => (await askBare(session, ['bodies', ...words])).value;

it('grows a body by the command and tells the media it lives in and how it moves', async () => {
  expect(await ask('grow', 'common-frog')).toMatchObject({ summary: { living: { breeds: 'water', ways: { land: { can: true }, water: { can: true } } } }, way: { parts: { land: { enabled: true }, water: { canSwim: true }, air: { enabled: false } } } });
});
it('says no to what is not known, parked or no body, and tells nothing of what is hidden', async () => {
  await expect(ask('grow', 'red-deer')).rejects.toThrow('parked');
  await expect(ask('grow', 'lith-7-0')).rejects.toThrow('unknown-base');
  expect(await ask('homes', 'rock-world')).toMatchObject({ speciesIds: [] });
  expect(JSON.stringify(await ask('bases'))).not.toMatch(/boulder|lith/i);
});
it('names no life of the clouds while imagined life is off', async () => { expect(await ask('homes', 'giants-air')).toMatchObject({ enabled: false, speciesIds: [] }); });
