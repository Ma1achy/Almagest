import type { LaidScene } from '../../../makers/built/craft/laid/scene';
import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { SEAS, seaLamps, seaScene, type SeaLife } from '../../../makers/life/alien-seas/core';
import { item, type Thing } from '../../../engine/simulate/things/laid-kind';
import type { Copy } from '../../../makers/built/craft/laid/shapes';
import { ALL_SEA, allSeaScene, type AllSeaView } from '../../../makers/life/alien-seas/all-sea';
import { allSeaLaid, seaLaid } from './index';

const lookAt = ({ life }: { life: SeaLife }) => { const a = life.azimuthDeg * Math.PI / 180, p = life.pitchDeg * Math.PI / 180; return { eye: life.eye, to: [life.eye[0] + 10 * Math.cos(a) * Math.cos(p), life.eye[1] + 10 * Math.sin(a) * Math.cos(p), life.eye[2] + 10 * Math.sin(p)] as const, fov: life.fovDeg }; };
const view = (name: string, like: string, scene: () => LaidScene & { life: SeaLife }, laid: () => ReturnType<typeof seaLaid>): KindScene<Thing, Copy> => ({
  name, heavy: true, like: [like], sun: { heightDeg: 60, azimuthDeg: 60 },
  get items() { return laid().map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l, [], n ? [] : seaLamps(scene().life))); },
  get eye() { return lookAt(scene()).eye; }, get to() { return lookAt(scene()).to; }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(lookAt(scene()).fov * Math.PI / 360) * 9 / 16); },
});
const LIKE = (v: AllSeaView) => v.startsWith('beast') ? 'study/beasts' : v.startsWith('hand') ? 'hand' : ['quarry', 'roof', 'bench', 'rains', 'dusk', 'still'].includes(v) ? `zones/${v}` : v;
const seen = (v: AllSeaView) => view(`all sea ${v}`, `ocean-world-images/${LIKE(v)}`, () => allSeaScene(v), () => allSeaLaid(v));
const light = (v: AllSeaView): KindScene<Thing, Copy> => { const s = seen(v); delete s.heavy; return s; };
export const scenes: readonly KindScene<Thing, Copy>[] = [
  ...SEAS.map(sea => view(sea, sea === 'hoops' ? 'alien-seas-images/hoops' : `alien-seas-2-images/${sea}`, () => seaScene(sea), () => seaLaid(sea))),
  ...ALL_SEA.map(v => (v === 'hand apron porter' ? light : seen)(v)),
];
