import { failed, type Result } from '../../core/result';
import { defaultCamera } from '../../engine/render/camera/flight/state';
import { placeParts } from '../../universe/address/place-key';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { shipPushMps2, stopOf } from '../../journey/trip/order';
import { turned, zoomed, type MapCamera } from './camera';

const use = (say: string): Result<never, Extract<VerbFault, { kind: 'usage' }>> => failed({ kind: 'usage', say });
const ACTIONS = ['view', 'pick', 'course', 'why'] as const;

export async function mapVerb(ask: VerbAsk) {
  const { args, flags, address: visited, moment, take, visit } = ask;
  const [action, asked = visited ?? 'web', x, y] = args, address = asked === 'web' ? '' : asked;
  if (!ACTIONS.some(known => known === action)) {
    if (!action || x !== undefined || y !== undefined) return use('Use map NAME [ADDRESS] or map view [ADDRESS]');
    return (await import('./body-verb')).bodyMapVerb(ask, false);
  }
  if (address && !placeParts(address).ok) return use('Choose a valid map place key, or web for the web of galaxies');
  if (action === 'course' && !x) return use('Give a departure and destination place key');
  if (action === 'pick' && (x === undefined || y === undefined || !Number.isFinite(+x) || !Number.isFinite(+y))) return use('Give the pixel X and Y of the mark');
  if (action === 'why' && !x) return use('Give the place key of the mark to ask about');
  const face = await take('map');
  if (!face.ok) return face;
  const opened = await face.value.of({ address, moment });
  if (!opened.ok) return opened;
  const map = opened.value, most = Number(flags.most ?? 160);
  if (action === 'course') {
    const from = stopOf(address), to = stopOf(x!);
    if (!from.ok || !to.ok) return use('Choose two place keys');
    const starOf = (key: string) => key.split('>').slice(0, 2).join('>');
    if (!from.value.spot && !to.value.spot && starOf(address) === starOf(x!)) return map.course(address, { to: x!, mode: 'coast', land: flags.land !== undefined }, most);
    return map.route({ from: from.value, to: to.value, pushMps2: Number(flags.push ?? shipPushMps2()), departMoment: moment }, most);
  }
  const camera = visit?.camera() ?? defaultCamera();
  const viewport = { widthPx: Number(flags.width ?? camera.width), heightPx: Number(flags.height ?? camera.height), most };
  const first = await map.settle(viewport);
  if (!first.ok) return first;
  const turnRad = Number(flags.turn ?? 0) * Math.PI / 180, tiltRad = Number(flags.tilt ?? 0) * Math.PI / 180;
  const stood: MapCamera = turned(zoomed({ ...first.value.camera, ...flags.span !== undefined && { spanM: Number(flags.span) } }, Number(flags.zoom ?? 1)), turnRad, tiltRad);
  const picture = await map.settle(viewport, stood);
  if (!picture.ok) return picture;
  if (action === 'pick') return map.pick(viewport, Number(x), Number(y), stood);
  if (action === 'view') return picture;
  const mark = picture.value.marks.find(mark => mark.address === x);
  return {
    ok: true as const,
    value: mark
      ? { shown: true, mark, rule: `A mark is as wide as the thing on the picture, and at least five pixels; what is inside the place looked at comes first, then the widest, up to ${most}` }
      : { shown: false, why: 'It is off the picture, inside a place too small on it to be opened, or narrower than the last of the marks in the budget' },
  };
}
