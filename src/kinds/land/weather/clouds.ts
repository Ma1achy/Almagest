import { toBall } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import type { StarHome } from '../../../engine/render/star-life/level';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import { CloudTrees } from '../../../engine/render/volume/clouds/store';
import type { Result } from '../../../core/result';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { GroundBody } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { ParticleFrameWriter } from '../../../engine/render/particles/frame';
import { fallSeen, nearby } from '../../../engine/render/particles/nearby';
import type { Contact } from '../../../engine/simulate/solid/gives';
import type { Particles } from '../../../makers/shared/particles/gives';
import type { Answer, Face, FaceFault, Faces } from '../../../universe/address/faces';
import { placeKey, touches } from '../../../universe/address/place-key';
import { DAYLIGHT_LASTS, Readings } from '../../../universe/address/readings';
import { hasWorkers, work } from '../../../engine/run/jobs/index';
import { bricksAhead } from './columns/ahead';
import { cloudLevels, type Atmosphere, type Volume } from './columns/levels';
import { skiesAhead } from './sky/ahead';
import { skyLevel } from './sky/level';

type Read<K extends keyof Faces> = Faces[K] extends Face<infer T> ? T : never;
interface DatedBody extends Cell {
  body: GroundBody;
  atmosphere?: Atmosphere;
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
  const ahead = hasWorkers() ? bricksAhead(host, work(), wake) : undefined;
  const skies = hasWorkers() ? skiesAhead(host, work(), wake) : undefined;
  const shown = new Set<string>(), watched = new WeakSet<object>();
  const readings = <K extends 'clouds' | 'particles' | 'contact'>(name: K) => new Readings<Read<K>>({ face: name, lasts: DAYLIGHT_LASTS, wake,
    async read(asked, watch) {
      const face = await host.take(name) as Result<Face<Read<K>>, FaceFault>;
      if (!face.ok) return face;
      watch(face.value);
      if (!watched.has(face.value)) face.value.moved?.(moved => {
        if (![...shown].some(address => touches(moved, address))) return;
        ahead?.moved();
        skies?.moved();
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
      skies?.begin();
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
    get late() { return [...new Set(all.flatMap(held => held.late))].concat([...waiting], ahead?.late ?? [], skies?.late ?? []); },
    get faults() { return [...faults]; },
    get held() { return { shown, drawn, bricks: ahead?.held, skies: skies?.held }; },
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
          const contact = outlines ? touched.at(asked) : undefined, particles = outlines || request.picture && fallSeen(body, eye.focalPx) ? grains.at(asked) : undefined;
          for (const reading of [clouds, particles]) if (reading && !reading.ok && reading.error.kind !== 'nothing-there') tell(JSON.stringify(reading.error));
          const galaxy = slots.over(body.system) ?? (slots.at(place.galaxy) && place.galaxy);
          if (clouds?.ok && !galaxy) waiting.add('the galaxy round the air of ' + address);
          const atmosphere = clouds?.ok && galaxy ? { address, own, place, galaxy, radiusM: sphere.radiusM, toBall: toBall(sphere), giant: sphere.planet?.giant, clouds: clouds.value } : undefined;
          yield { address, body, clouds: clouds?.ok ? clouds.value : undefined, contact, atmosphere, particles: particles?.ok ? particles.value : undefined };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        attached: ({ atmosphere }) => !atmosphere ? [] : outlines || atmosphere.clouds.volume ? ['cloud-volumes/cells'] : skies && atmosphere.clouds.sky ? ['cloud-volumes/sky'] : [],
        flat({ address, body, particles, contact, clouds }, eye, out) {
          if (!particles) return;
          const { pictureBands: bands } = request;
          if (!outlines && !(clouds && bands)) return;
          const reading = nearby(body, particles, eye, out, writer, tell, contact, outlines ? undefined : { clouds: clouds!, bands: bands! });
          if (reading) drawn.set(address, reading);
        },
      };
      const cells = cloudLevels(drawn, tell, slots, outlines, ahead, request.pictureBands);
      const layer: WorldLevel<Volume, DatedBody | Volume> = {
        ...cells,
        here: (parent, eye) => 'body' in parent ? parent.atmosphere ? cells.here(parent.atmosphere, eye) : [] : cells.here(parent, eye),
      };
      if (!skies) return { 'cloud-volumes': bodies, 'cloud-volumes/cells': layer };
      const whole = skyLevel(skies, drawn, tell, request.volumeBytes);
      const over: WorldLevel<Atmosphere, DatedBody> = { ...whole, here: (parent, eye) => parent.atmosphere ? whole.here(parent.atmosphere, eye) : [] };
      return { 'cloud-volumes': bodies, 'cloud-volumes/cells': layer, 'cloud-volumes/sky': over };
    },
  };
}
