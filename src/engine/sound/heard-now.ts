import { impedance } from '../../makers/shared/sound/wave/medium';
import type { OutputMode, SoundScene } from './room/faces';
import { evaluateHeadDirection } from './mix/head.hot';
import { rmsToDb } from './mix/limiter.hot';
import { applyPackedScene, makeMixer } from './mix/mixer.hot';
import { packSoundScene, Rows, type MixControls } from './mix/protocol';

export interface HeardWay { readonly from: string; readonly law: string; readonly way: string; readonly order: number; readonly delayS: number; readonly farM: number | null; readonly leftDb: number; readonly rightDb: number; readonly rightLaterUs: number; readonly toRightDeg: number; readonly upDeg: number; readonly why: string }
const DEGREES = 180 / Math.PI, RATE_HZ = 48000;

export function heardNow(scene: SoundScene, controls: MixControls = {}, output: OutputMode = 'headphones'): { readonly heard: readonly HeardWay[]; readonly silent: readonly { readonly from: string; readonly why: string }[] } {
  const { medium, ears, sources } = scene;
  if (!medium) return { heard: [], silent: sources.map(s => ({ from: s.address, why: 'no medium about the ears' })) };
  const mixer = makeMixer(RATE_HZ, output), { scene: packed, paths } = packSoundScene(scene, new Rows(), controls), { head } = mixer;
  applyPackedScene(mixer, packed, 0);
  const silent = sources.filter(s => !paths.some(p => p.from === s.address)).map(s => ({ from: s.address, why: 'no way to the ears' }));
  const heard = paths.map((path, i): HeardWay => {
    const source = sources.find(s => s.address === path.from)!, farM = path.distanceM ?? path.delay * medium.soundMps;
    evaluateHeadDirection(path.direction, [farM], 0, ears.body, medium, RATE_HZ, output, head);
    const loud = (bands: Float64Array) => rmsToDb(Math.sqrt(path.gain.reduce((sum, g, b) => sum + impedance(medium) * source.power[b]! * g * bands[b]! ** 2, 0)));
    const right = head.localCoords[0]!, up = head.localCoords[1]!, ahead = head.localCoords[2]!, { muted, solo } = controls;
    const why = muted?.has(path.from) ? 'muted' : solo !== undefined && solo !== path.from ? `only ${solo} is let through` : mixer.candChosen[i] ? 'heard' : 'too quiet beside the others';
    return { from: path.from, law: source.make.law, way: path.way ?? 'straight', order: path.order, delayS: path.delay, farM, leftDb: loud(head.bandLeft), rightDb: loud(head.bandRight), rightLaterUs: (head.delayS[1]! - head.delayS[0]!) * 1e6, toRightDeg: Math.atan2(right, ahead) * DEGREES, upDeg: Math.asin(Math.max(-1, Math.min(1, up))) * DEGREES, why };
  });
  return { heard: heard.sort((a, b) => Math.max(b.leftDb, b.rightDb) - Math.max(a.leftDb, a.rightDb)), silent };
}
