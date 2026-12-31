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
