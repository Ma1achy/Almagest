import type { FlightFrames } from '../../core/physics/frames/flight';
import type { Reframed } from '../../core/physics/frames/reframe';
import { recordSystem } from '../../engine/run/worlds/records';
import { systemFrames } from '../../engine/simulate/worlds/scene';
import { StarSystemHost, type SavedSystem, type Visit } from '../star-systems/system';

export class FlightSystems {
  private readonly hosts = new Map<number, StarSystemHost>();
  private target?: number;
  private readonly search: StarSystemHost;

  constructor(private readonly visit: Visit) {
    this.search = new StarSystemHost(visit);
  }

  open(saved: SavedSystem) {
    const host = new StarSystemHost(this.visit);
    this.target = saved.seed;
    this.hosts.set(saved.seed, host);
    host.open(saved);
  }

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
    const all = [...this.hosts.keys()].sort((a, b) => a - b).flatMap(seed => {
      const { scene } = this.hosts.get(seed)!;
      return scene ? [systemFrames(scene)] : [];
    });
    return { scene: outside.scene, known: [...outside.known, ...all.flatMap(local => local.known)],
      solid: all.flatMap(local => local.solid), near: all.flatMap(local => local.near ?? []) };
  }

  follow(moved: Reframed) {
    for (const host of this.hosts.values()) {
      if (host.frame && host.system) host.frame = recordSystem(moved.frame(host.frame), host.system);
      if (host.scene) host.scene = { ...host.scene, frame: moved.frame(host.scene.frame) };
    }
  }

  update() { this.focus.update(); }
  advance() { for (const host of this.hosts.values()) host.update(); }
  refresh() { for (const host of this.hosts.values()) host.refresh(); }

  close() {
    const focus = this.focus;
    this.hosts.clear();
    this.target = undefined;
    focus.close();
  }
}
