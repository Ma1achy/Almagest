import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { PageSound } from '../../../../src/engine/sound/page';
import type { Doors } from '../../../../src/engine/sound/stage';
import type { WorkletCommand } from '../../../../src/engine/sound/mix/protocol';

function doors(sent: WorkletCommand[]): Doors {
  return {
    open: async () => succeeded({ rateHz: 48000, send: command => { sent.push(command); }, wake: async () => succeeded(undefined), rest: async () => {}, close: async () => {} }),
    maker: () => ({ ask: () => {}, stop: () => {} }),
  };
}

it('stays shut until a press and then plays the camera where the page stands', async () => {
  const sent: WorkletCommand[] = [];
  const page = new PageSound({ ear: () => undefined, sound: async () => { throw new Error('no world is about'); } }, 5, () => 0n, doors(sent));
  page.cue('ok');
  page.frame(16);
  expect(sent).toEqual([]);
  await page.press();
  page.frame(32);
  page.cue('ok');
  page.frame(48);
  const scenes = sent.flatMap(c => c.type === 'scene' ? [c.scene] : []);
  expect(scenes.length).toBeGreaterThan(1);
  expect(scenes.at(-1)!.pathCount).toBe(1);
  expect(scenes[0]!.pathCount).toBe(0);
  await page.close();
});
