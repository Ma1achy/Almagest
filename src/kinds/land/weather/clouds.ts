import type { StarHome } from '../../../engine/render/star-life/level';
import { CloudSlots } from '../../../engine/render/volume/clouds/store';
import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { GroundBody } from '../../../engine/render/level/system';
import type { Cell, WorldLevel } from '../../../engine/render/level/world';
import { ParticleFrameWriter } from '../../../engine/render/particles/frame';
import { nearby } from '../../../engine/render/particles/nearby';
import type { Contact } from '../../../engine/simulate/solid/gives';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import type { Particles } from '../../../makers/shared/particles/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, touches } from '../../../universe/address/place-key';
import { hasWorkers, work } from '../../../engine/run/jobs/index';
import { cloudsOfGiantShow } from '../planet/giants/globe/near';
import { bricksAhead } from './columns/ahead';
import { cloudLevels, type Atmosphere, type Volume } from './columns/levels';
import { skiesAhead } from './sky/ahead';
import { skyLevel } from './sky/level';

interface Pending extends PlaceAsked {
  used: boolean;
  outlines: boolean;
  stops: (() => void)[];
  clouds?: Answer<Clouds>;
  particles?: Answer<Particles>;
  contact?: Answer<Contact>;
}
interface DatedBody extends Cell {
  body: GroundBody;
  atmosphere?: Atmosphere;
  particles?: Particles;
  contact?: Answer<Contact>;
}

export function cloudWorld(host: WorldHost): OpenWorld {
  const pending = new Map<string, Pending>(), drawn = new Map<string, object>();
  const slots = new CloudSlots();
  const faults = new Set<string>(), waiting = new Set<string>();
  const tell = (message: string) => { faults.add(message); };
  let changed = false;
  const ahead = hasWorkers() ? bricksAhead(host, work(), () => { changed = true; host.wake(); }) : undefined;
  const skies = hasWorkers() ? skiesAhead(host, work(), () => { changed = true; host.wake(); }) : undefined;
  function forget(entry: Pending) {
    pending.delete(entry.address);
    for (const stop of entry.stops) stop();
  }
  async function load(entry: Pending, name: 'clouds' | 'particles' | 'contact') {
    const { address, moment } = entry;
    const opened = await attemptAsync(async () => {
      const face = await host.take(name);
      if (!face.ok) return face;
      if (pending.get(address) === entry && face.value.moved) entry.stops.push(face.value.moved(moved => {
        if (pending.get(address) === entry && touches(moved, address)) {
          ahead?.moved();
          skies?.moved();
          forget(entry);
          changed = true;
          host.wake();
        }
      }));
      return face.value.of({ address, moment });
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: name, why: String(why) }));
    if (pending.get(address) !== entry) return;
    const result = opened.ok ? opened.value : opened;
    if (!result.ok) entry[name] = result;
    else if ('brick' in result.value) entry.clouds = { ok: true, value: result.value };
    else if ('sweep' in result.value) entry.contact = { ok: true, value: result.value };
    else entry.particles = { ok: true, value: result.value };
    changed = true;
    host.wake();
  }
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
      for (const entry of pending.values()) {
        if (!visible || entry.outlines !== outlines || !entry.used || request.time !== entry.moment) forget(entry);
        entry.used = false;
      }
    },
    news: () => changed,
    get late() { return [...pending.values()].filter(e => e.used && (!e.clouds || e.outlines && (!e.particles || !e.contact))).map(e => e.address).concat([...waiting], ahead?.late ?? [], skies?.late ?? []); },
    get faults() { return [...faults]; },
    get held() { return { pending, drawn, bricks: ahead?.held, skies: skies?.held }; },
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
          if (sphere.planet?.giant && !outlines && !cloudsOfGiantShow(sphere.radiusM, body.distanceM, eye.focalPx)) return;
          const address = placeKey(place);
          let entry = pending.get(address);
          if (!entry) {
            entry = { address, outlines, moment: eye.time, used: true, stops: [] };
            pending.set(address, entry);
            heard(load(entry, 'clouds'), 'Clouds at ' + address);
            if (outlines) {
              heard(load(entry, 'contact'), 'Contact at ' + address);
              heard(load(entry, 'particles'), 'Particles at ' + address);
            }
          }
          entry.used = true;
          const { clouds, particles } = entry;
          for (const reading of [clouds, particles]) if (reading && !reading.ok && reading.error.kind !== 'nothing-there') tell(JSON.stringify(reading.error));
          const galaxy = slots.over(body.system) ?? (slots.at(place.galaxy) && place.galaxy);
          if (clouds?.ok && !galaxy) waiting.add('the galaxy round the air of ' + address);
          const atmosphere = clouds?.ok && galaxy ? { address, own, place, galaxy, radiusM: sphere.radiusM, giant: sphere.planet?.giant, clouds: clouds.value } : undefined;
          yield { address, body, atmosphere, contact: entry.contact, particles: particles?.ok ? particles.value : undefined };
        },
        size: ({ body }) => ({ distanceM: body.distanceM, radiusM: body.sphere.radiusM, errorM: 0 }),
        children: () => [],
        attached: ({ atmosphere }) => !atmosphere ? [] : [skies && !outlines && atmosphere.clouds.sky ? 'cloud-volumes/sky' : 'cloud-volumes/cells'],
        flat({ address, body, particles, contact }, eye, out) {
          if (!particles) return;
          const reading = nearby(body, particles, eye, out, writer, tell, contact);
          if (reading) drawn.set(address, reading);
        },
      };
      const cells = cloudLevels(drawn, tell, slots, outlines, ahead, request.pictureBands);
      const layer: WorldLevel<Volume, DatedBody | Volume> = {
        ...cells,
        here: (parent, eye) => 'body' in parent ? parent.atmosphere ? cells.here(parent.atmosphere, eye) : [] : cells.here(parent, eye),
      };
      if (!skies) return { 'cloud-volumes': bodies, 'cloud-volumes/cells': layer };
      const whole = skyLevel(skies, drawn, tell);
      const over: WorldLevel<Atmosphere, DatedBody> = { ...whole, here: (parent, eye) => parent.atmosphere ? whole.here(parent.atmosphere, eye) : [] };
      return { 'cloud-volumes': bodies, 'cloud-volumes/cells': layer, 'cloud-volumes/sky': over };
    },
  };
}
