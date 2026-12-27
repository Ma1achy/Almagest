import type { V3 } from '../../core/sunlight';
import type { BodyFrame } from '../../engine/body/body-frame';
import type { PartLayer } from '../../engine/body/trace-part.gpu';
import { LAYER_TEXELS } from '../../engine/body/tables';
import { segment, type LevelMark, type Stroke } from '../../engine/level';
import { cross, unit } from '../../makers/land/noise';
import { ACROSS, ROOM, WINDOW, RingLayer, RingRows, RingsRows, TiltRows } from './ring';
import { TILT_TEXELS } from './tilted';

const texelBytes = 4 * Float32Array.BYTES_PER_ELEMENT;
const vector = (data: Float32Array, at: number): V3 => [data[at]!, data[at+1]!, data[at+2]!];

export function ringMarks(f: BodyFrame, layers: readonly PartLayer[]) {
  const marks: LevelMark[] = [];
  for (const layer of layers) {
    if (!(layer instanceof RingLayer) || !layer.picture) continue;
    const { picture: data, tiltData } = layer, words = new Uint32Array(data.buffer, data.byteOffset, data.length);
    function sheet(at: number, tilted: boolean, start: number, width: number, samples: number, bytes: number, window = false) {
      const table = tilted ? TiltRows.at : RingRows.at;
      const ball = tilted ? TiltRows.float('pole', 'ball') : RingRows.float('pole', 'ball');
      const row = words[at + ball]!, body = f.order[row]!, eye = f.eyeKm[row]!;
      const pole = vector(data, at + 4 * table.pole), east = vector(data, at + 4 * table.east);
      const side = cross(east, pole), radiusKm = body.radiusM / 1000;
      const lines: Stroke[] = [];
      for (const outer of [0, 1]) {
        const radius = start + outer * width;
        const offset = tilted ? 4 * (words[at + TiltRows.float('size', 'first')]! - WINDOW.end * LAYER_TEXELS
          + outer * (samples - 1) * TILT_TEXELS) : 0;
        const tilt = tilted ? tiltData : undefined;
        // source: ring-tilted.wgsl, tilt_axes, tilt_turn and tilt_orbit
        const normal: V3 = tilt ? unit(vector(tilt, offset)) : [0,0,1];
        const first: V3 = Math.abs(normal[2]) <= .9999 ? unit([-normal[1], normal[0], 0]) : [1,0,0];
        const second = cross(normal, first);
        const point = (angle: number) => {
          const a = Math.cos(angle), b = Math.sin(angle);
          const r = radius * radiusKm * (tilt ? 1 - tilt[offset+9]! * a - tilt[offset+10]! * b : 1);
          const turn = first.map((x,i) => r * (x*a + second[i]!*b));
          return eye.map((x,i) => x + east[i]!*turn[0]! + side[i]!*turn[1]! + pole[i]!*turn[2]!);
        };
        let last = point(0);
        for (let i = 1; i <= 192; i++) {
          const next = point(i * Math.PI / 96);
          lines.push(...segment(f, last, next));
          last = next;
        }
      }
      if (!lines.length) return;
      const depthM = Math.hypot(...eye) * 1000, level = tilted ? 0 : window ? 2 : Number(samples === ACROSS[0]);
      const form = tilted ? 'tilted' : window ? 'window' : 'sheet';
      const errorPx = f.focal * width * body.radiusM / depthM / (samples - Number(tilted));
      marks.push({ ...lines[0]![0], lines, depthM, radiusPx: 0, label: body.id, solid: false, answer: {
        what: body.id, form, level, levels: tilted ? 1 : 3, why: !window && !tilted && layer.waits ? 'not ready'
          : tilted || !level ? 'budget' : 'size', errorPx, samples, bytes } });
    }
    for (let i = 0; i < words[RingsRows.float('head','count')]!; i++) {
      const at = 4 * (RingsRows.at.list + i * RingRows.rows), room = ROOM[i]!;
      sheet(at, false, data[at + RingRows.float('size','r0')]!, data[at + RingRows.float('size','wide')]!,
        words[at + RingRows.float('size','across')]!, (room.end - room.own) * LAYER_TEXELS * texelBytes);
      const near = words[at + RingRows.float('nearAt','across')]!;
      if (near) sheet(at, false, data[at + RingRows.float('near','r0')]!, data[at + RingRows.float('near','wide')]!,
        near, (WINDOW.end - WINDOW.common) * LAYER_TEXELS * texelBytes, true);
    }
    for (let i = 0; i < words[RingsRows.float('head','tilted')]!; i++) {
      const at = 4 * (RingsRows.at.tilts + i * TiltRows.rows), rows = words[at + TiltRows.float('size','rows')]!;
      sheet(at, true, data[at + TiltRows.float('size','a0')]!, data[at + TiltRows.float('size','da')]! * (rows-1),
        rows, rows * TILT_TEXELS * texelBytes);
    }
  }
  return marks;
}
