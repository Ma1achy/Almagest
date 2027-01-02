import { scale } from '../../core/math/vec';
import { BoundedMap } from '../../core/memory/cache';
import { convert, PC_PER_AU } from '../../core/physics/frames/coordinates';
import { attemptAsync } from '../../core/result';
import type { BareRequest } from '../../engine/render/frame/choice';
import type { Eye } from '../../engine/render/level/world';
import type { StarHome } from '../../engine/render/star-life/level';
import type { StarTree } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { withLife, type Common } from '../../universe/common';
import type { StarSystem } from '../../universe/systems/record';
import { SystemCharts } from '../map/charts';
import { sayFault } from '../plug/register';
import { systemAddress } from '../star-systems/births/address';
import { datedReachM, systemDateWithPieces, SystemScenes, type SystemDate } from '../star-systems/births/dated';
import { SYSTEM_ANCHOR_AU } from '../star-systems/placement';
import { atPlace } from '../../engine/run/fields/addressed';
import { DatedLands } from '../star-systems/lands';
import { DatedOvals, magnetismAt } from '../star-systems/ovals';
import { DatedReading } from '../../universe/address/readings';
import { SECOND } from '../../universe/time/clock';
import { systemView } from './system-view';

interface Local {
  readonly reading: DatedReading<SystemDate>;
  readonly charts: SystemCharts;
  made?: { date: SystemDate; record: StarSystem; radiusM: number };
}

// source: ESTIMATE, a star at 20 km/s moves a hundredth of an astronomical unit in a day
const STARS_LAST = 86400n * SECOND;

export class NearbySystems {
  private readonly trees = new BoundedMap<string, DatedReading<StarTree>>(64);
  private readonly locals = new BoundedMap<string, Local>(256);
  private readonly scenes = new SystemScenes();
  private readonly lands = new DatedLands(asked => atPlace(this.take, 'world-land', asked), () => this.wake());
  private readonly ovals = new DatedOvals(asked => magnetismAt(this.take, asked), () => this.wake());
  private readonly refused = new Set<string>();
  private waiting = 0;
  private layingOut = 0;
  private request!: BareRequest;

  constructor(private readonly take: Take, private readonly how: Common, private readonly wake: () => void) {}

  begin(request: BareRequest) {
    this.request = request;
    this.refused.clear();
    this.waiting = this.layingOut = 0;
  }

  get late() { return [...this.waiting ? [`Star systems waiting: ${this.waiting}`] : [], ...this.layingOut ? [`Belts with orbits still to be laid out: ${this.layingOut}`] : []]; }
  get faults() { return [...this.refused]; }

  private async tree(asked: PlaceAsked): Promise<Answer<StarTree>> {
    const trees = await this.take('star-tree');
    if (!trees.ok) return trees;
    const reply = await attemptAsync(() => trees.value.of(asked), why => ({ kind: 'not-loaded', face: 'star-tree', why: String(why) } as const));
    return reply.ok ? reply.value : reply;
  }

  private report(answer: Answer<unknown> | undefined) {
    if (!answer) this.waiting++;
    else if (!answer.ok && answer.error.kind !== 'nothing-there') this.refused.add(sayFault(answer.error));
  }

  private counted(view: ReturnType<typeof systemView>) {
    if (view.scene.piecesOwed) { this.layingOut++; this.wake(); }
    return view;
  }

  *in({ galaxy }: StarHome, eye: Eye, known: ReadonlyMap<string, unknown> | undefined) {
    if (!galaxy.stars) return;
    const parent = galaxy.frame, { unitPc } = parent;
    const middlePc = scale(convert(eye.at, parent).offset, unitPc);
    const radiusPc = SYSTEM_ANCHOR_AU * PC_PER_AU * eye.focalPx;
    if (Math.hypot(...middlePc) > parent.radius * unitPc + radiusPc) return;
    const trees = this.trees.getOrMake(galaxy.address, () => new DatedReading<StarTree>(STARS_LAST));
    const tree = trees.at(eye.time, () => this.tree({ address: galaxy.address, moment: eye.time }), this.wake);
    if (!tree?.ok) { this.report(tree); return; }
    for (const star of tree.value.near(middlePc, radiusPc, Infinity)) {
      const address = systemAddress(galaxy.address, star.place);
      if (!address || known?.has(address)) continue;
      const local = this.locals.getOrMake(address, () => ({ reading: new DatedReading(), charts: new SystemCharts() }));
      const dated = local.reading.at(eye.time, () => systemDateWithPieces(this.take, { address, moment: eye.time }), this.wake);
      if (!dated?.ok) { this.report(dated); continue; }
      const date = dated.value;
      if (date.rings) this.report(date.rings);
      if (date.debris) this.report(date.debris);
      if (local.made?.date !== date) {
        const record = withLife(date.system, this.how);
        local.made = { date, record, radiusM: datedReachM(date, record) };
      }
      const { record, radiusM } = local.made, { charts } = local;
      const frame = this.scenes.frame(record, parent, scale(star.atPc, 1 / unitPc), address, radiusM);
      if (radiusM * eye.focalPx <= Math.hypot(...convert(eye.at, frame).offset)) continue;
      charts.begin({ ...this.request, systemRecords: new Map([[frame.id, record]]) });
      const oval = this.ovals.in(address, date.moment, answer => this.report(answer));
      const lands = this.lands.in(address, date.moment, answer => this.report(answer));
      const place = () => {
        const view = this.counted(systemView(record, frame, eye, date, oval, lands));
        view.scene.of = star.place;
        return view;
      };
      yield { charts, radiusM, eye: { ...eye, frames: { scene: eye.frames.scene, known: [frame] } }, place };
    }
  }

}
