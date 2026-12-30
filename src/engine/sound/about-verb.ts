import { failed, succeeded, type Result } from '../../core/result';
import { cross, scale, unit, type Vector3 } from '../../core/math/vec';
import type { AnswerFault, Take } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import { atPlace } from '../run/fields/addressed';
import type { Around } from './around/here';
import { Listener } from './around/scene';
import { heardNow } from './heard-now';

interface AboutRequest { readonly flags?: Readonly<Record<string, string>>; readonly args: readonly string[]; readonly address: string | null; readonly take: Take; readonly moment: Moment }
type AboutFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

const EARS_M = 1.7;

interface Walk { readonly here: Around; readonly latitudeDeg: number; readonly longitudeDeg: number; readonly heightM: number }

export async function atWalker({ args, address, take, moment }: AboutRequest): Promise<Result<Walk, AboutFault>> {
  const [, ...words] = args;
  const [latitudeDeg, longitudeDeg, speedMps = 0, ...more] = words.map(Number);
  if (words.length < 2 || more.length || words.some(word => !word.trim() || !Number.isFinite(Number(word))) || !(Math.abs(latitudeDeg!) <= 90) || !(speedMps >= 0)) {
    return failed({ kind: 'usage', say: 'Give a latitude and a longitude in degrees, and a walking speed in m/s if you walk, at the address of a world.' });
  }
  if (!address) return failed({ kind: 'usage', say: 'Name the world with --address, or visit it first.' });
  const sound = await atPlace(take, 'sound', { address: address as Parameters<typeof atPlace>[2]['address'], moment });
  if (!sound.ok) return sound;
  const lat = latitudeDeg! * Math.PI / 180, lon = longitudeDeg! * Math.PI / 180;
  const up: Vector3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const north = unit(cross(up, unit(cross([0, 0, 1], up))));
  const probe = await sound.value.around({ atM: up, forward: north, up, speedMps });
  if (!probe.ok) return probe;
  const groundM = probe.value.groundM(up);
  if (!groundM.ok) return groundM;
  const atM = scale(up, probe.value.radiusM + groundM.value + EARS_M);
  const here = await sound.value.around({ atM, forward: north, up, speedMps });
  if (!here.ok) return here;
  return succeeded({ here: here.value, latitudeDeg: latitudeDeg!, longitudeDeg: longitudeDeg!, heightM: groundM.value + EARS_M });
}

export async function aboutVerb({ args, address, take, moment, flags }: AboutRequest): Promise<Result<object, AboutFault>> {
  const seconds = flags?.seconds === undefined ? undefined : Number(flags.seconds);
  if (seconds !== undefined && !(seconds >= 0.2 && seconds <= 20)) {
    return failed({ kind: 'usage', say: 'Give --seconds from 0.2 to 20 to measure the sound at this position.' });
  }
  const walk = await atWalker({ args, address, take, moment });
  if (!walk.ok) return walk;
  const { here, latitudeDeg, longitudeDeg, heightM } = walk.value;
  const scape = new Listener().hear(here), told = heardNow(scape.scene);
  let measured;
  if (seconds !== undefined && scape.scene.medium) {
    const { measureScene } = await import('./inspect.dev');
    const played = measureScene(scape.scene, moment, seconds);
    if (!played.ok) return failed({ kind: 'outside-law', law: 'measuring sound', says: JSON.stringify(played.error) });
    measured = played.value.measured;
  }
  return succeeded({
    measured, latitudeDeg, longitudeDeg, heightM, enclosed: scape.enclosed,
    heard: told.heard.map(way => ({ from: way.from, levelDb: Math.max(way.leftDb, way.rightDb), way: way.way, delayS: way.delayS, why: scape.sounding.find(s => s.address === way.from)?.why ?? way.why })),
    silent: scape.silent, untold: scape.untold,
  });
}
