import { failed, succeeded, type Result } from '../../result';
import { cos, sin } from '../det';

type DirectionFault = { readonly kind: 'usage'; readonly say: string };

export function dirAsked(args: readonly string[]): Result<readonly [number, number, number], DirectionFault> {
  const [lat, lon] = args.map(Number), rad = Math.PI / 180;
  if (args.length !== 2 || !(Math.abs(lat!) <= 90) || !Number.isFinite(lon!)) {
    return failed({ kind: 'usage', say: 'Give latitude and longitude in degrees' });
  }
  const cosLat = cos(lat! * rad);
  return succeeded([cosLat * cos(lon! * rad), cosLat * sin(lon! * rad), sin(lat! * rad)]);
}
