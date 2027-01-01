import { cameraEye, type CameraState } from '../../engine/render/camera/flight/state';
import type { Frame, Vec3 } from '../../core/physics/frames/coordinates';
import { smoothstep01 } from '../../core/math/smooth';
import { cameraIn } from '../../engine/render/camera/flight/view-axes';
import type { BareRequest } from '../../engine/render/frame/choice';
import { systemReachM } from '../../engine/simulate/worlds/system/reach';
import { faded } from '../../engine/render/debug-picture/cells';
import { Shape, type FlatScene } from '../../engine/render/debug-picture/scene';
import { heatColour, planetColour, systemMarkPx, type ChartedBodies } from '../../engine/render/level/system';
import type { Cell, Eye, WorldLevel } from '../../engine/render/level/world';
import type { Seconds } from '../../core/units';
import type { Moment } from '../../universe/time/clock';
import type { StarSystem } from '../../universe/systems/record';
import { systemMap } from '../map/system';
import { moonColour, shipColour } from '../map/ink';
import { SystemNames } from '../map/names';
import { SystemPaths } from '../map/paths';
import { SystemRows } from '../map/rows';
import { systemView } from '../worlds/system-view';

interface Chart extends ChartedBodies {
  record: StarSystem;
  radiusM: number;
  paths?: SystemPaths;
  names: SystemNames;
  signs: SystemRows;
}
interface ChartCell extends Cell {
  chart: Chart; frame: Frame; camera: CameraState; distanceM: number;
}

// source: flat-stars.ts catalogue point
const POINT_PX = 2;
const origin: Vec3 = [0, 0, 0];

export class SystemCharts implements WorldLevel<ChartCell> {
  readonly view = systemView;
  readonly byFrame = new Map<string, Chart>();
  private readonly earlier: SystemNames[] = [];
  private layout = 0;
  private time?: Moment;
  private nowS?: Seconds;
  private eases = false;

  constructor(private readonly make = systemMap, private readonly wake = () => {}) {}

  private update(records: ReadonlyMap<string, StarSystem>) {
    for (const id of this.byFrame.keys()) if (!records.has(id)) this.byFrame.delete(id);
    for (const [id, record] of records) {
      if (this.byFrame.get(id)?.record === record) continue;
      this.byFrame.set(id, { record, radiusM: systemReachM(record), spheres: new Map(), resolved: new Set(),
        names: new SystemNames(), signs: new SystemRows('marks', 'letters') });
    }
  }

  begin(data: BareRequest) {
    if (data.systemRecords) this.update(data.systemRecords);
    if (data.systemRecords || data.viewChanged || data.bodies !== undefined || this.time !== data.time || this.eases) this.layout++;
    this.eases = false;
    this.nowS = data.nowS;
    this.time = data.time;
    this.earlier.length = 0;
    for (const chart of this.byFrame.values()) {
      chart.spheres.clear();
      chart.resolved.clear();
    }
  }

  *here(_: Cell, eye: Eye) {
    for (const frame of eye.frames.known) {
      const chart = this.byFrame.get(frame.id);
      if (!chart) continue;
      const camera = cameraIn(eye.camera, eye.frames, frame);
      yield { address: eye.address + '/' + frame.id, chart, frame, camera, distanceM: Math.hypot(...cameraEye(camera)) };
    }
  }

  size({ chart, distanceM }: ChartCell) { return { radiusM: chart.radiusM, distanceM, errorM: 0 }; }
  children() { return []; }

  flat({ chart, frame, camera }: ChartCell, { time, focalPx }: Eye, out: FlatScene, radiusPx: number) {
    const lines = out.marksLayer('lines'), marks = out.marksLayer('marks'), letters = out.marksLayer('letters');
    if (!lines && !marks && !letters) return;
    const space = out.space(frame), { record, spheres, resolved, signs, names } = chart;
    // source: from the catalogue point's radius to room for five mark widths beside a mark
    const share = smoothstep01(POINT_PX / 2, 6 * systemMarkPx, radiusPx);
    const visible = Math.round(share * 255);
    if (visible) {
      if (chart.paths?.time !== time) chart.paths = new SystemPaths(time, this.make(record, time));
      if (lines) chart.paths.draw(out, space, share);
    }
    if (signs.keep(out, space, 4 * this.layout + Number(marks) + 2 * Number(letters))) {
      if (visible) this.earlier.push(names);
      return;
    }
    if (marks && visible < 255) {
      const sun = record.bodies.find(b => b.kind === 'star' && b.temperature > 0);
      if (sun && !resolved.has(sun.id)) {
        if (out.owners) out.by = sun.id + ' ' + sun.name;
        out.mark(space, ...origin, faded(heatColour(sun.temperature), 1 - share), POINT_PX, POINT_PX);
        out.by = '';
      }
    }
    if (!visible || !marks && !letters) { signs.finish(); return; }
    const { bodies, ships } = chart.paths!.map;
    names.begin();
    for (const [i, body] of bodies.entries()) {
      const source = record.bodies[i]!, sphere = spheres.get(body.id);
      const star = body.kind === 'star', moon = body.kind === 'moon';
      if (star && !source.temperature && !sphere) continue;
      const radiusM = sphere?.radiusM ?? body.radius;
      const colour = star ? heatColour(sphere?.temperatureK ?? source.temperature) : moon ? moonColour : planetColour;
      const shape = star ? Shape.cross : moon ? Shape.diamond : Shape.disc;
      if (out.owners) out.by = body.id + ' ' + body.name;
      if (!resolved.has(body.id)) out.mark(space, ...body.at, faded(colour, share), 0, systemMarkPx, shape, 2 * radiusM);
      if (letters) names.add(camera, focalPx, body.id, body.at, radiusM, body.name, colour, share, moon ? source.orbit?.a : undefined);
    }
    for (const ship of ships) {
      if (out.owners) out.by = ship.id + ' ' + ship.label;
      out.mark(space, ...ship.at, faded(shipColour, share), 0, systemMarkPx, Shape.square);
      if (letters) names.add(camera, focalPx, ship.id, ship.at, 0, ship.label, shipColour, share);
    }
    out.by = '';
    if (letters) {
      names.draw(out, space, camera, this.earlier, this.nowS);
      this.earlier.push(names);
      if (names.eases && !this.eases) { this.eases = true; this.wake(); }
    }
    signs.finish();
  }
}
