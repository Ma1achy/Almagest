import { expect, it } from 'vitest';
import { Stage, type Shot } from '../../../../../../src/makers/built/made/settlements/stage';
import { village, VIEWS } from '../../../../../../src/makers/built/made/settlements/views';
import { grown } from '../../../../../../src/makers/built/made/townscapes/towns';

it('grows ground cover and corn only for a positive carpet distance', () => {
  const town = grown('air1300');
  const [x, y] = village(town, 1).at;
  const shot: Shot = {
    eye: [x, y, 30], to: [0, -30], fov: 60, round: true, far: 20, trees: 20,
    fine: 8, spokes: 8, herbs: ['daisy'],
  };
  for (const carpet of [undefined, 0, 20]) {
    const stage = new Stage(town, VIEWS.air1300!.year);
    stage.build({ ...shot, carpet });
    expect('plants' in stage.counts).toBe(carpet === 20);
    expect('corn' in stage.counts).toBe(carpet === 20);
  }
});
