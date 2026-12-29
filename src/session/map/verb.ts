import { failed, type Result } from '../../core/result';
import { defaultCamera } from '../../engine/render/camera/flight/state';
import { placeParts } from '../../universe/address/place-key';
import type { VerbAsk, VerbFault } from '../plug/contract';

const use = (say: string): Result<never, Extract<VerbFault, { kind: 'usage' }>> => failed({ kind: 'usage', say });

export async function mapVerb({ args, flags, address: visited, moment, take, visit }: VerbAsk) {
  const [action, address = visited, x, y] = args;
  if (action !== 'view' && action !== 'pick' && action !== 'course') return use('Use map view, pick or course');
  if (!address) return use('Choose a place key for the map');
  const parts = placeParts(address);
  if (!parts.ok) return use('Choose a valid map place key');
  if (action === 'course' && !x) return use('Give a departure and destination place key');
  if (action === 'pick' && (x === undefined || y === undefined || !Number.isFinite(+x) || !Number.isFinite(+y))) return use('Give the pixel X and Y of the mark');
  const face = await take('map');
  if (!face.ok) return face;
  const opened = await face.value.of({ address, moment });
  if (!opened.ok) return opened;
  const map = opened.value, most = Number(flags.most ?? 160);
  if (action === 'course') return map.course(address, { to: x!, mode: 'coast', land: flags.land !== undefined }, most);
  const camera = visit?.camera() ?? defaultCamera();
  const viewport = { widthPx: Number(flags.width ?? camera.width), heightPx: Number(flags.height ?? camera.height), most };
  return action === 'pick' ? map.pick(viewport, Number(x), Number(y)) : map.view(viewport);
}
