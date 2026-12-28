import type { Vec3 } from '../../core/physics/frames/coordinates';
import { faded } from '../../engine/render/debug-picture/cells';
import type { FlatScene } from '../../engine/render/debug-picture/scene';
import type { Moment } from '../../universe/time/clock';
import type { SystemMap } from './system';
import { beltColour, orbitColour } from './ink';
import { SystemRows } from './rows';

// source: engine/render/drawing/screen.ts FAINT
const LINE_SHARE = .55;

export class SystemPaths {
  private readonly rows = new SystemRows('lines');
  constructor(readonly time: Moment, readonly map: SystemMap) {}

  draw(out: FlatScene, space: number, share: number) {
    const ink = faded(orbitColour, LINE_SHARE * share);
    if (!(ink >>> 24) || this.rows.keep(out, space, ink)) return;
    const line = (points: Vec3[], colour: number) => {
      for (let i = 1; i < points.length; i++) out.line(space, points[i - 1]!, points[i]!, colour);
    };
    for (const orbit of this.map.orbits) {
      if (out.owners) out.by = orbit.id + ' ' + orbit.name;
      line(orbit.points, ink);
    }
    const edgeInk = faded(beltColour, LINE_SHARE * share);
    for (const belt of this.map.belts) {
      if (out.owners) out.by = belt.id + ' ' + belt.name;
      for (const edge of belt.edges) line(edge, edgeInk);
    }
    out.by = '';
    this.rows.finish();
  }
}
