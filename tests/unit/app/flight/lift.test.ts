import { expect, it } from 'vitest';
import { BareCourse } from '../../../../src/app/flight/course';
import type { BareTravel } from '../../../../src/session/flight/travel';
import type { Vector3 } from '../../../../src/core/math/vec';

it('comes to a height that is told on the way without a step, and ends exactly there', () => {
  const rows = [1, 0, 0, 0, 1, 0, 0, 0, 1], seen: Vector3[] = [];
  const travel = { camera: { mode: 'fly' }, place: () => ({ at: [0, 0, 100], rows }), flightFrames: () => ({ known: [] }),
    put: ({ at }: { at: Vector3 }) => { seen.push([...at]); } } as unknown as BareTravel;
  const fly = (lift: boolean) => {
    seen.length = 0;
    const course = new BareCourse(travel, { at: [50, 0, 100], rows: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, [0, 0, 0], 10);
    for (let i = 0, done = false; !done; i++) {
      if (lift && i === 40) course.lift([0, 0, 3]);
      done = course.advance(course.seconds / 100);
      if (!done) course.show();
    }
    return seen.map(([, , z]) => z);
  };
  const plain = fly(false), lifted = fly(true), more = lifted.map((z, i) => z - plain[i]!);
  expect(more.slice(0, 40).every(m => m === 0)).toBe(true);
  expect(more.at(-1)).toBeCloseTo(3, 9);
  for (let i = 1; i < more.length; i++) expect(Math.abs(more[i]! - more[i - 1]!)).toBeLessThan(0.1);
});
