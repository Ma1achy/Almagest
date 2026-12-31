import { readFileSync, writeFileSync } from 'node:fs';
import { petrovaEyes } from '../../../../src/engine/render/star-life/eyes';
import { arcAskForRecord } from '../../../../src/engine/render/star-life/record';
import { makeArc } from '../../../../src/makers/life/star-life/flight/arc';
import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { recordOfLived } from '../../../../src/engine/render/star-life/record';
import { designedPetrova, petrovaDesignNames } from '../../../../src/session/worlds/design/petrova';

it('puts a star in bloom before the eye of each Petrova view, as data that a worker can take', () => {
  for (const name of petrovaDesignNames) {
    const { scene } = designedPetrova(name)!, sent = structuredClone(scene.spheres), star = sent.find(({ life }) => life)!;
    const record = recordOfLived(name, star.life!);
    expect(record?.face.stage, name).toBe('bloom');
    expect(record?.face.arc.petrovaPowerOutW).toBeGreaterThan(1e24);
    expect(Math.hypot(...scene.look!.eye.map((x, i) => x - star.position[i]!)) / star.radiusM).toBeGreaterThan(2);
  }
});

it('keeps the eyes of the views as the arc of the bloom gives them', () => {
  const file = new URL('../../../../src/session/worlds/design/petrova-eyes.json', import.meta.url);
  const star = designedPetrova(petrovaDesignNames[0]!)!.scene.spheres.find(({ life }) => life)!;
  const eyes = petrovaEyes(makeArc(valueOf(arcAskForRecord(recordOfLived('petrova', star.life!)!))));
  const written = `{\n${Object.entries(eyes).map(([name, eye]) => `  ${JSON.stringify(name)}: ${JSON.stringify(eye)}`).join(',\n')}\n}\n`;
  if (process.env.DESIGN_PLACES) writeFileSync(file, written);
  expect(readFileSync(file, 'utf8')).toBe(written);
});
