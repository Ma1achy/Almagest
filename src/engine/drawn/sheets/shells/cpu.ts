/**
 * A shell galaxy's simulated shells on the CPU engine (ADR 0011): the twin of
 * src/render/shells.ts. The satellite's stars and their shells (./kernels/shells.ts, the model
 * tier), then, for a view, the stars as dots and the arcs as stroke ribbons through a face-on camera
 * (`shellArcs` ignore the camera, v21 parity).
 */
import { ribUniform } from '../marks/ribbons';
import { limbWrites, shellRibbonsLimb, type ShellLimb, type ShellScene } from './scene';
import { CURVE_WORDS } from '../marks/ribbons';
import type { InkLayer } from '../layers';
import { UNIT_SCALE, rotInv, rotationOf, viewDesc, type Camera } from '../../lines/camera';
import { CpuShells } from './kernel';
import { ribbonModel, runRibbons, type RibbonModel } from '../marks/ribbons-kernel';
import { lineLayers } from '../marks/cpu-stipple';
import { instanceList } from '../lists';

export class CpuShellScene {
  readonly sim: CpuShells;
  private readonly lines: RibbonModel | null;
  /** `dynAuto`: the limb windows the view's camera sets (ADR 0127) */
  private readonly limb: ShellLimb | null;

  constructor(readonly scene: ShellScene) {
    this.sim = new CpuShells(scene.p, scene.key);
    this.sim.run();
    this.limb = shellRibbonsLimb(scene, this.arcs);
    this.lines = this.limb ? ribbonModel(this.limb.R, scene.pool, scene.dotBase) : null;
  }

  get arcs() {
    return this.scene.opts.arcs ?? this.sim.arcs;
  }

  /** The arcs' ribbons, then the dots, for a zoom. */
  view(zoom: number, galaxyCam?: Camera): { layers: InkLayer[]; dots: number } {
    const { scene, sim } = this;
    // ADR 0095: in the scene, through the galaxy's camera; v21's flat image otherwise
    const three = scene.P.shellAuto > 0 ? galaxyCam : undefined;
    const out: InkLayer[] = [];
    if (this.lines) {
      const cam: Camera = three ?? { incl: 0, az: 0, pa: 0, winding: 1, zoom };
      const R = this.lines.R;
      if (three && this.limb) {
        // the line of sight in the galaxy frame; each meridian's limb window takes its alpha from it
        const los = rotInv([0, 0, 1], rotationOf(three));
        for (const [c, a] of limbWrites(this.limb, los))
          this.lines.cf[c * CURVE_WORDS + 5] = Math.fround(a);
      }
      const rv = runRibbons(
        this.lines,
        viewDesc(cam, 0, 0, 0),
        ribUniform(R, cam, scene.P, scene.variation.dotPool.length),
      );
      out.push(...lineLayers(rv, this.lines));
    }
    const f = sim.dots(scene.pool, scene.dotBase, UNIT_SCALE * zoom, three);
    out.push({
      kind: 'sprites',
      atlas: 'dots',
      gain: 1,
      instances: instanceList(f, new Uint32Array(f.buffer), sim.n),
    });
    return { layers: out, dots: sim.n };
  }
}
