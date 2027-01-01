import type { UnitInterval } from '../../core/units';
import { convert } from '../../core/physics/frames/coordinates';
import type { BareRequest } from '../../engine/render/frame/choice';
import type { Cell, Eye, WorldLevel } from '../../engine/render/level/world';
import { systems, type SystemStar, type SystemView } from '../../engine/render/level/system';
import { stars, type StarHome, type StarSelection } from '../../engine/render/star-life/level';
import type { BodyScene } from '../../engine/simulate/worlds/scene';
import { placeParts } from '../../universe/address/place-key';
import type { SystemCharts } from '../map/charts';
import type { FormationScene } from '../star-systems/births/dated';
import type { StandingDesigns } from './design/standing';
import type { NearbySystems } from './nearby';

type Orbit = ReturnType<SystemCharts['here']> extends Generator<infer T> ? T : never;
type Field = ReturnType<typeof stars> extends WorldLevel<infer T, StarHome> ? T : never;
interface ChartStar extends SystemStar { orbit: Orbit; charts: SystemCharts; catalogued: boolean; radiusM?: number }
type Star = ChartStar | SystemStar & { scene: BodyScene };

export interface DesignBranch extends Cell {
  readonly designedSystem: BodyScene;
  readonly distanceM: number;
}

export function isDesignBranch(cell: Cell & { readonly designedSystem?: BodyScene }): cell is DesignBranch {
  return !!cell.designedSystem;
}

export function starBranches(request: BareRequest, selection: StarSelection, delivered: ReadonlyMap<string, BodyScene>,
  scenes: Map<string, SystemView>, charts: SystemCharts | undefined, nearby: NearbySystems | undefined, designs: StandingDesigns | undefined, shot: boolean, ground?: { shownOf(body: string): UnitInterval }) {
  const field = stars(request, selection, shot);
  const known = charts?.byFrame;
  function* chartStars(source: SystemCharts, eye: Eye, placeNearby?: () => SystemView, radiusM?: number): Generator<ChartStar> {
    for (const orbit of source.here(eye, eye)) {
      const { frame, chart } = orbit;
      const place = placeParts(frame.id);
      const address = place.ok && place.value.star ? frame.id : [frame.parent!.id, frame.id].join('/');
      const supplied: FormationScene | undefined = delivered.get(frame.id);
      const reachM = supplied?.formation?.stage === 'cloud' ? supplied.frame.radius : radiusM;
      yield { address, orbit: { ...orbit, address }, chart, charts: source, catalogued: !!placeNearby, radiusM: reachM,
        materialize: () => {
          const made = supplied ? { scene: supplied, frames: eye.frames } : placeNearby ? placeNearby() : source.view(chart.record, frame, eye);
          scenes.set(frame.id, made);
          return made;
        } };
    }
  }
  function suppliedStar(bodies: BodyScene, eye: Eye, designed = false): Star {
    const address = [bodies.frame.parent?.id ?? eye.address, bodies.frame.id].join('/');
    return { scene: bodies, address, materialize: () => {
      const frames = designs && designed && !eye.frames.known.some(frame => frame.id === bodies.frame.id)
        ? { ...eye.frames, known: [...eye.frames.known, ...designs.frames(bodies).known] } : eye.frames;
      const made = { scene: bodies, frames };
      scenes.set(bodies.frame.id, made);
      return made;
    } };
  }
  const layer: WorldLevel<Field | Star, Cell> = {
    steady: true,
    *here(parent, eye) {
      if (isDesignBranch(parent)) { const scene = parent.designedSystem; yield suppliedStar(delivered.get(scene.frame.id) ?? scene, eye, true); return; }
      if ('galaxy' in parent) {
        const home = parent as StarHome;
        yield* field.here(home, eye);
        if (nearby) for (const star of nearby.in(home, eye, known)) yield* chartStars(star.charts, star.eye, star.place, star.radiusM);
        if (designs) for (const scene of designs.in(home, eye, delivered)) yield suppliedStar(scene, eye, true);
        return;
      }
      if (charts) yield* chartStars(charts, eye);
      for (const bodies of delivered.values()) {
        if (known?.has(bodies.frame.id)) continue;
        if (designs?.has(bodies.frame.id)) continue;
        yield suppliedStar(bodies, eye);
      }
    },
    size(item, eye) {
      if ('part' in item) return field.size(item, eye);
      if ('orbit' in item) {
        const size = item.charts.size(item.orbit), { distanceM } = size, radiusM = item.radiusM ?? size.radiusM;
        return { distanceM, radiusM, errorM: radiusM };
      }
      const frame = item.scene.frame;
      return { distanceM: Math.hypot(...convert(eye.at, frame).offset), radiusM: frame.radius, errorM: frame.radius };
    },
    children: (item, eye) => 'part' in item ? field.children(item, eye) : 'orbit' in item ? ['systems', 'orbits'] : ['systems'],
    flat(item, eye, out, radiusPx, errorPx) {
      if ('part' in item) return field.flat(item, eye, out, radiusPx, errorPx);
      if ('orbit' in item && !item.catalogued) item.charts.flat(item.orbit, eye, out, radiusPx);
    },
  };
  const orbits: WorldLevel<ChartStar, ChartStar> = {
    here: parent => [parent],
    size: item => item.charts.size(item.orbit),
    children: () => [],
    flat: (item, eye, out, radiusPx) => item.charts.flat(item.orbit, eye, out, radiusPx),
  };
  return { stars: layer, systems: systems(shot ? sun => sun ? 9 : 6 : undefined, !!ground, ground && (body => ground.shownOf(body))), ...((known?.size || nearby) && { orbits }) };
}
