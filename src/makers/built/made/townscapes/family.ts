import type { Placed } from '../../../life/flora/places/placed';
import type { Scene } from '../living-ground/kit.ts';

export interface Family {
  views: readonly string[];
  sea?(view: string): number | undefined;
  flows?: readonly string[];
  record(view: string): Placed & { at: [number, number, number] };
  things(view: string): Scene;
}
export const quiet = <T>(f: () => T): T => {
  const say = console.log;
  console.log = () => {};
  try { return f(); } finally { console.log = say; }
};
