import { groundOf } from '../../engine/surface/frame';
import { landSeed } from '../../kinds/planet/living/of-body';
import { numberOf } from '../../names/number';
import { seedOf } from '../../names/universe';
import { specOf } from '../../search/find';
import { galaxyScene } from '../../session/galaxy-scene';
import type { RendererSession } from '../../session/renderer-session';
import { drawnSeed, galaxySeed } from '../../universe/address';
import { keyOf } from '../../universe/catalogue';
import type { Galaxy } from '../../universe/census/galaxy';
import { KEPT } from '../../universe/systems/kept';
import { keptAs, makeSystem } from '../../universe/systems/make';
import { worldSeed } from '../../universe/systems/record';
import type { LoadedPlace } from '../bench/load-place';
import { Unverified } from './proof';

export class ProofSources {
  private readonly key;
  private readonly params;
  private readonly record;
  private readonly bodies;
  private indexVersion = -1;
  constructor(private readonly sources: Set<string>, private readonly loaded: LoadedPlace, session: RendererSession) {
    const { place, record } = loaded, { seed, where } = place;
    this.key = keyOf(record.address);
    this.record = JSON.stringify(record);
    if (this.key !== keyOf(where.galaxy)) throw new Unverified('Wrong catalogue record for ' + this.key);
    const drawingSeed = drawnSeed(seed, record.address);
    if (drawingSeed >>> 0 !== galaxySeed(seed, record.address))
      throw new Unverified('Galaxy ' + this.key + ' has a drawing seed that does not match its address.');
    const params = galaxyScene(record.galaxy as Galaxy, drawingSeed, session.qualityTier, record.eta);
    this.params = JSON.stringify(params);
    if (where.star) {
      if (loaded.star?.seed !== where.star.seed || numberOf({ ...where, star: loaded.star }) !== place.number)
        throw new Unverified('The star does not match its catalogue address.');
      const spec = specOf(loaded.star);
      if (KEPT[keptAs(spec)]) throw new Unverified('System ' + spec.seed + ' comes from kept.json.');
      this.bodies = JSON.stringify(makeSystem(spec).bodies);
    }
  }

  check(s: RendererSession, drawn: boolean) {
    const { obs, renderer, universe } = s, { seed } = this.loaded.place;
    if (!obs.enableDeepField || !universe?.ready || renderer.universe !== universe)
      throw new Unverified('No catalogue sky.');
    if (obs.enableLensing || obs.enableLensedSource) throw new Unverified('A lens or source was added by hand.');
    if (obs.enableForegroundStars || obs.cirrusStrength)
      throw new Unverified('The sky shader adds foreground stars or cirrus by chance.');
    if (obs.firstLight !== false) throw new Unverified('First light uses the seed of an earlier picture.');
    if (obs.artefactMode !== 'none' || obs.darkMatter) throw new Unverified('An observation overlay was added by hand.');
    const { stage } = universe;
    if (stage.own || stage.key !== this.key || JSON.stringify(stage.record) !== this.record ||
        universe.catalogueAddress(stage.seen) !== this.key ||
        seedOf(obs) !== seed || universe.seed !== seed || obs.universeAt !== this.key ||
        JSON.stringify(s.params) !== this.params || JSON.stringify(stage.params) !== this.params)
      throw new Unverified('Private or edited galaxy at ' + stage.key + '.');
    this.sources.add('Universe ' + universe.seed + ', catalogue ' + stage.key + ' (stars, gas and dust)');
    this.sources.add('Distant galaxies and unresolved light from the catalogue of universe ' + universe.seed);
    this.system(s, drawn);
    if (!drawn) return;
    if (!universe.empty && renderer.structure?.params.seed !== stage.params.seed)
      throw new Unverified('The drawn galaxy does not match ' + stage.key + '.');
    const sky = universe.pictured;
    if (!sky) throw new Unverified('No source records for the drawn sky.');
    sky.list.forEach((row, i) => {
      const profile = sky.profiles.has(row.key);
      if (!profile && !(sky.points[i]! > 0)) return;
      if (universe.catalogueAddress(row) !== row.key) throw new Unverified('Private galaxy in the sky at ' + row.key + '.');
      this.sources.add(profile ? 'Sky galaxy ' + row.key : 'Sky galaxies drawn as points, each found in the catalogue');
    });
  }

  private system(s: RendererSession, drawn: boolean) {
    const host = s.starSystem, { saved, system } = host, { bodies, things } = s.renderer;
    const { galaxy, star } = this.loaded.place.where;
    if (things.override && Object.keys(things.override).length) throw new Unverified('Ground objects chosen by hand.');
    if (bodies !== (host.inPicture ? host.scene : null)) throw new Unverified('A body scene was supplied by hand.');
    if (star) {
      const live = host.star, number = live && numberOf({ galaxy, star: live });
      if (!number || !saved?.star || !system || live?.seed !== star.seed || system.spec.seed !== star.seed ||
          number !== numberOf({ galaxy, star }) || saved.bent || Object.keys(saved.edits ?? {}).length ||
          JSON.stringify(system.bodies) !== this.bodies)
        throw new Unverified('The system is missing, edited or outside the catalogue star field.');
      this.sources.add('System ' + system.spec.seed + ' at ' + number);
    } else if (system || saved || bodies) throw new Unverified('A system was added without a catalogue star.');
    if (bodies && system) {
      if (bodies.laid?.length || bodies.small?.length || bodies.dust?.length || bodies.bent)
        throw new Unverified('Extra scenery on the system record, ' + (bodies.laid?.[0]?.kind ?? 'small objects, dust or a lens') + '.');
      for (const sphere of bodies.spheres) {
        const body = system.bodies.find(b => b.id === sphere.id);
        if (!body || body.staged || body.land !== undefined || sphere.lamps || sphere.thrown || sphere.tilted)
          throw new Unverified('Staged or unrecorded body ' + sphere.id + '.');
        const features = (['land', 'air', 'planet', 'ring', 'aurora'] as const).filter(k => sphere[k]);
        const seed = landSeed(system, body);
        if (sphere.land && sphere.land.seed !== seed || sphere.planet && sphere.planet.seed !== seed)
          throw new Unverified('Private ground or planet on ' + body.id + '.');
        const origin = body.kind === 'star' ? 'Star' : 'World ' + worldSeed(system, body);
        this.sources.add(origin + ' from system ' + system.spec.seed + ', ' + [body.id, ...features].join(', '));
      }
    }
    if (drawn && bodies && things.index.version !== this.indexVersion) {
      for (const entry of things.index.all()) {
        const sphere = bodies.spheres.find(b => groundOf(bodies, b.id) === entry.cell.frame);
        if (entry.groundSeed === undefined || sphere?.land?.seed !== entry.groundSeed)
          throw new Unverified('No world record for ' + entry.kind.id + ' at ' + entry.key + '.');
        this.sources.add(entry.kind.id + ' from ' + sphere.id + ', ground ' + entry.groundSeed);
      }
      this.indexVersion = things.index.version;
    }
  }
}
