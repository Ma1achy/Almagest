import { toBall } from '../../../makers/cosmos/strange/radius';
import type { StarHome } from '../../../engine/render/star-life/level';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import { CloudTrees } from '../../../engine/render/volume/clouds/store';
import { succeeded, type Result } from '../../../core/result';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { GroundBody } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { ParticleFrameWriter } from '../../../engine/render/particles/frame';
import { fallPlace, fallSeen, fallsRound, showFalls } from '../../../engine/render/particles/nearby';
import type { Contact } from '../../../engine/simulate/solid/gives';
import type { Particles } from '../../../makers/shared/particles/gives';
import { AS_MADE, sayFault, type Answer, type Face, type FaceFault, type Faces } from '../../../universe/address/faces';
import { heard, noteFailure } from '../../../core/workers/spawn';
import { placeKey, touches } from '../../../universe/address/place-key';
import { DAYLIGHT_LASTS, Readings } from '../../../universe/address/readings';
import { hasWorkers, work } from '../../../engine/run/jobs/index';
import { bricksAhead } from './columns/ahead';
import { cloudLevels, type Atmosphere, type Volume } from './columns/levels';
import { fallsAhead } from './falls/ahead';
import { skiesAhead } from './sky/ahead';
import { skyTurns } from './sky/turns';
import { skyLevel, type SkyBody } from './sky/level';

type Read<K extends keyof Faces> = Faces[K] extends Face<infer T> ? T : never;
interface DatedBody extends Cell {
  body: GroundBody;
  round?: boolean;
  atmosphere?: Atmosphere;
  sky?: SkyBody;
  clouds?: Clouds;
  particles?: Particles;
  contact?: Answer<Contact>;
}

export function cloudWorld(host: WorldHost): OpenWorld {
  const drawn = new Map<string, object>();
  const slots = new CloudTrees();
  const faults = new Set<string>(), waiting = new Set<string>();
  const tell = (message: string) => { faults.add(message); };
  let changed = false;
  const wake = () => { changed = true; host.wake(); };
  async function editsOf(address: string): Promise<Answer<string>> {
    const changes = await host.take('changes');
    if (!changes.ok) return changes.error.kind === 'off' || changes.error.kind === 'not-in-yet' ? succeeded(AS_MADE) : changes;
    const made = await changes.value.of({ address, moment: 0n });
    return made.ok ? succeeded(made.value.stateHere ?? made.value.state) : made;
  }
  const ahead = hasWorkers() ? bricksAhead(host, work(), wake) : undefined;
  const skies = hasWorkers() ? skiesAhead(host, work(), wake, editsOf) : undefined;
  const turns = skyTurns();
  const falls = hasWorkers() ? fallsAhead(host, work(), wake) : undefined;
  const shown = new Set<string>(), watched = new WeakSet<object>();
  if (skies) heard(host.take('changes').then(changes => {
    if (!changes.ok) {
      if (changes.error.kind !== 'off' && changes.error.kind !== 'not-in-yet') noteFailure('Watching edits to cloud worlds', sayFault(changes.error));
      return;
    }
    changes.value.moved?.(moved => {
      if (skies.moved(moved)) wake();
    });
  }), 'Watching edits to cloud worlds');
  const readings = <K extends 'clouds' | 'particles' | 'contact'>(name: K) => new Readings<Read<K>>({ face: name, lasts: DAYLIGHT_LASTS, wake,
    async read(asked, watch) {
      const face = await host.take(name) as Result<Face<Read<K>>, FaceFault>;
      if (!face.ok) return face;
      watch(face.value);
      if (!watched.has(face.value)) face.value.moved?.(moved => {
        if (![...shown].some(address => touches(moved, address))) return;
        ahead?.moved();
        falls?.moved();
      });
      watched.add(face.value);
      return face.value.of(asked);
    } });
  const opened = readings('clouds'), grains = readings('particles'), touched = readings('contact');
  const all = [opened, grains, touched];
  return {
    roots: ['cloud-volumes'],
    begin(request) {
      changed = false;
      ahead?.begin();
      skies?.begin(turns.begin(), request.nowS);
      falls?.begin();
      drawn.clear();
      slots.clear();
      faults.clear();
      waiting.clear();
      const outlines = request.debug.system === 'cloud-volumes/cells';
      const visible = outlines || request.picture || request.debug.system === 'cloud-volumes/light';
      for (const held of all) held.begin(visible);
      shown.clear();
    },
    news: () => changed,
    get late() { return [...new Set(all.flatMap(held => held.late))].concat([...waiting], ahead?.late ?? [], skies?.late ?? [], falls?.late ?? []); },
    get faults() { return [...faults]; },
    get held() { return { shown, drawn, bricks: ahead?.held, skies: skies?.held, falls: falls?.held }; },
    about: key => drawn.get(key),
    levels({ request }): Record<string, WorldLevel<Cell>> {
      const outlines = request.debug.system === 'cloud-volumes/cells';
      if (!outlines && !request.picture && request.debug.system !== 'cloud-volumes/light') return {};
      const writer = new ParticleFrameWriter();
      const bodies: WorldLevel<DatedBody, GroundBody | StarHome> = {
        *here(body, eye) {
          if ('galaxy' in body) {
            const { galaxy } = body;
            if (galaxy.stars && slots.join(galaxy.address, galaxy.stars.tree)) {
              changed = true;
              host.wake();
            }
            return;
          }
          const { own, place, sphere } = body;
          if (!own || !place || body.ring || sphere.albedo === undefined) return;
          if (sphere.planet?.giant && !outlines) return;
          const address = placeKey(place);
          shown.add(address);
          const asked = { address, moment: eye.time }, clouds = opened.at(asked);
          const contact = outlines ? touched.at(asked) : undefined, round = (outlines || request.picture) && fallSeen(body, eye), particles = round && (outlines || !falls) ? grains.at(asked) : undefined;
          for (const reading of [clouds, particles]) if (reading && !reading.ok && reading.error.kind !== 'nothing-there') tell(JSON.stringify(reading.error));
          let atmosphere: Atmosphere | undefined, sky: SkyBody | undefined;
          // source: an arrival at Earth on a processor (1 January 2027), the globe stood at 13 s and the sky was asked for at 16 s, once the page had opened its weather, waters and light; the hand that lays a sky opens them for itself
          const isExpected = !clouds && !!sphere.land && !sphere.airless;
          if (clouds?.ok || isExpected) {
            const air = { address, own, place, radiusM: sphere.radiusM, toBall: toBall(sphere) };
            if (!outlines && skies && (isExpected || clouds?.ok && !clouds.value.volume && clouds.value.sky)) sky = air;
            else if (clouds?.ok) {
              const galaxy = slots.over(body.system) ?? (slots.at(place.galaxy) && place.galaxy);
              if (galaxy) atmosphere = { ...air, galaxy, giant: sphere.planet?.giant, clouds: clouds.value };
              else waiting.add('the galaxy round the air of ' + address);
            }
          }
          yield { address, body, round, clouds: clouds?.ok ? clouds.value : undefined, contact, atmosphere, sky, particles: particles?.ok ? particles.value : undefined };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        attached: ({ atmosphere, sky }) => sky ? ['cloud-volumes/sky'] : atmosphere && (outlines || atmosphere.clouds.volume) ? ['cloud-volumes/cells'] : [],
        flat({ address, body, round: near, particles, contact, clouds }, eye, out) {
          const { pictureBands: bands } = request, round = near ? fallPlace(body, eye) : undefined;
          if (!round || !outlines && !(clouds && bands)) return;
          const found = particles ? fallsRound(particles, round, contact, outlines ? undefined : { clouds: clouds!, bands: bands! }) : bands && falls?.need(address, eye.time, round, bands);
          if (!found) return;
          if (!found.ok) { if (found.error.kind !== 'nothing-there') tell(JSON.stringify(found.error)); return; }
          const reading = showFalls(body, found.value, eye, out, writer, tell);
          if (reading) drawn.set(address, reading);
        },
      };
      const cells = cloudLevels(drawn, tell, slots, outlines, ahead, request.pictureBands);
      const layer: WorldLevel<Volume, DatedBody | Volume> = {
        ...cells,
        here: (parent, eye) => 'body' in parent ? parent.atmosphere ? cells.here(parent.atmosphere, eye) : [] : cells.here(parent, eye),
      };
      if (!skies) return { 'cloud-volumes': bodies, 'cloud-volumes/cells': layer };
      const whole = skyLevel(skies, drawn, tell, turns, request.volumeBytes, request.passing?.ofLight);
      const over: WorldLevel<SkyBody, DatedBody> = { ...whole, here: (parent, eye) => parent.sky ? whole.here(parent.sky, eye) : [] };
      return { 'cloud-volumes': bodies, 'cloud-volumes/cells': layer, 'cloud-volumes/sky': over };
    },
  };
}
