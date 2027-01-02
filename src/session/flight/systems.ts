import type { FlightFrames } from '../../core/physics/frames/flight';
import type { Reframed } from '../../core/physics/frames/reframe';
import { recordSystem } from '../../engine/run/worlds/records';
import { systemFrames } from '../../engine/simulate/worlds/scene';
import type { Design } from '../worlds/design/scene';
import { systemAddress } from '../star-systems/births/address';
import { StarSystemHost, type SavedSystem, type Visit } from '../star-systems/system';

export class FlightSystems {
  private readonly hosts = new Map<string | number, StarSystemHost>();
  private target?: string | number;
  private readonly search: StarSystemHost;

  constructor(private readonly visit: Visit) {
    this.search = new StarSystemHost(visit);
  }

  open(saved: SavedSystem) {
    const place = saved.star ? this.search.addressOf(saved).star.in : undefined;
    const key = systemAddress(this.visit.activeScenario.id, place) ?? saved.seed;
    const host = this.hosts.get(key) ?? new StarSystemHost(this.visit);
    this.target = key;
    this.hosts.set(key, host);
    host.open(saved);
    return host;
  }

  openDesign(design: Design) {
    const key = design.scene.frame.id;
    const host = this.hosts.get(key) ?? new StarSystemHost(this.visit);
    this.target = key;
    this.hosts.set(key, host);
    host.openDesign(design);
    return host;
  }

  unselect() { this.target = undefined; this.visit.setBodies(null); }

  get size() { return this.hosts.size; }
  get focus() { return this.target === undefined ? this.search : this.hosts.get(this.target)!; }

  get frame() { return this.focus.frame; }
  get system() { return this.focus.system; }
  set system(record: StarSystemHost['system']) { this.focus.system = record; }
  get scene() { return this.focus.scene; }
  get saved() { return this.focus.saved; }
  get inPicture() { return this.focus.inPicture; }
  get address() { return this.focus.address; }
  get star() { return this.focus.star; }
  get ready() { return this.focus.ready; }
  get late() { return this.focus.late; }

  asSeeded(...args: Parameters<StarSystemHost['asSeeded']>) { return this.focus.asSeeded(...args); }
  edit(...args: Parameters<StarSystemHost['edit']>) { return this.focus.edit(...args); }
  keep(...args: Parameters<StarSystemHost['keep']>) { return this.focus.keep(...args); }
  balls(...args: Parameters<StarSystemHost['balls']>) { return this.focus.balls(...args); }
  ball(...args: Parameters<StarSystemHost['ball']>) { return this.focus.ball(...args); }
  starAt(...args: Parameters<StarSystemHost['starAt']>) { return this.focus.starAt(...args); }
  nearestFirst(...args: Parameters<StarSystemHost['nearestFirst']>) { return this.focus.nearestFirst(...args); }
  ofStar(...args: Parameters<StarSystemHost['ofStar']>) { return this.focus.ofStar(...args); }
  withElements(...args: Parameters<StarSystemHost['withElements']>) { return this.focus.withElements(...args); }

  frames(outside: FlightFrames): FlightFrames {
    const all = [...this.hosts.values()].filter(host => host.frame)
      .sort((a, b) => a.frame!.id < b.frame!.id ? -1 : a.frame!.id > b.frame!.id ? 1 : 0)
      .map(({ scene, frame, design }) => {
        const local = scene ? systemFrames(scene) : { known: [frame!], solid: [], near: [] };
        return design ? { ...local, known: [frame!.parent!, ...local.known] } : local;
      });
    return { scene: outside.scene, known: [...new Map([...outside.known, ...all.flatMap(local => local.known)].map(frame => [frame.id, frame])).values()],
      solid: all.flatMap(local => local.solid), near: all.flatMap(local => local.near ?? []) };
  }

  follow(moved: Reframed) {
    for (const host of this.hosts.values()) {
      if (host.frame) {
        host.frame = moved.frame(host.frame);
        if (host.system) recordSystem(host.frame, host.system);
      }
      if (host.scene) host.scene = { ...host.scene, frame: moved.frame(host.scene.frame) };
    }
  }

  get piecesOwed(): boolean { return [...this.hosts.values()].some(({ scene }) => !!scene?.piecesOwed); }
  update() { this.focus.update(); }
  advance() { for (const host of this.hosts.values()) host.update(); }
  refresh() { for (const host of this.hosts.values()) host.refresh(); }

  close() {
    const hosts = [...this.hosts.values()];
    this.hosts.clear();
    this.target = undefined;
    for (const host of hosts) host.close();
  }
}
