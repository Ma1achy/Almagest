import type { Host, HostName } from './hosts';

export interface Later<F> {
  readonly name: HostName;
  readonly needs: Host<F>['needs'];
  readonly writes?: Host<F>['writes'];
  readonly laysHits?: true;
  readonly marksHits?: true;
  // source: OURS, the light of a part can be asked for before the part itself is open
  readonly volumeShaderParts?: Host<F>['volumeShaderParts'];
  readonly expects?: Host<F>['expects'];
  // source: OURS, a part that only the view of the bare engine draws
  readonly bareOnly?: true;
  asks(frame: F): boolean;
  open(): Promise<Host<F>>;
}

// source: OURS, a part whose programs take their time stands in its place without them: it opens once the scene holds something for it, or once the first picture is out, and holds up no picture that has nothing of it
export function laterHost<F>({ name, needs, writes, laysHits, marksHits, volumeShaderParts, expects, bareOnly, asks, open }: Later<F>): Host<F> {
  let lacking = false;
  return {
    name, needs, writes, bytes: 0, chipMs: null, reusable: true,
    get waiting() { return lacking; },
    comes(frame, shown, lit) {
      lacking = !(lit && bareOnly) && asks(frame);
      return lacking || shown ? open : undefined;
    },
    prepare: () => false, draw: () => false, destroy() {},
    holdsHits: asks,
    ...marksHits && { marksHits },
    ...volumeShaderParts && { volumeShaderParts }, ...expects && { expects },
    ...laysHits && { encodeSurfaceHits: () => ({ ok: true as const, value: undefined }) },
  };
}
