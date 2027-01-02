import { childFrame, PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import { succeeded } from '../../core/result';
import { flatPanel } from '../../engine/render/debug-picture/cells';
import { magneticPicture } from '../../engine/render/deep-field/magnetic-picture';
import type { OpenWorld, WorldAsk, WorldHost } from '../../engine/render/level/open-world';
import { bodyKeyOf, placeKey, placeParts } from '../../universe/address/place-key';
import { readFace, Readings } from '../../universe/address/readings';
import { outward } from '../../universe/systems/orbits/outward';
import { sayFault } from '../plug/register';
import { orbitAxesInScene } from '../star-systems/placement';

const LINK = 'deep-field/magnetic-field';
type FramedPicture = ReturnType<typeof magneticPicture> & { readonly rotation: number[] };

function drawingFrame({ request, systems }: WorldAsk, system: string, body: string, rotation: number[]): Frame | undefined {
  const id = `${system}/${body}`;
  const own = request.frames.known.find(frame => frame.id === id && frame.kind === 'body');
  const scene = systems?.get(system)?.scene;
  const sphere = scene?.spheres.find(sphere => sphere.id === body);
  const parent = own ?? (sphere && scene?.frame);
  if (!parent) return undefined;
  return childFrame(parent, { id: `${id}/magnetic-field`, kind: 'body', unitPc: PC_PER_KM / 1000,
    offset: own ? [0, 0, 0] : sphere?.position, rotation });
}

export function magneticView(host: Pick<WorldHost, 'take' | 'wake'>): OpenWorld {
  const readings = new Readings<FramedPicture>({
    face: 'magnetism',
    wake: () => host.wake(),
    async read(asked, watch) {
      const environment = await readFace(host.take('magnetism'), asked, watch);
      if (!environment.ok) return environment;
      const birth = await readFace(host.take('births'), asked, watch);
      if (!birth.ok) return birth;
      return succeeded({ ...magneticPicture(environment.value), rotation: orbitAxesInScene(outward(birth.value.system)).flat() });
    },
  });
  let visible: WorldAsk | undefined;
  return {
    roots: [],
    levels(ask) {
      const { request } = ask;
      const active = request.debug.system === LINK;
      visible = active ? ask : undefined;
      readings.begin(active);
      const address = active && bodyKeyOf(request.address);
      if (address) readings.at({ address, moment: request.time });
      return {};
    },
    get late() { return readings.late; },
    get faults() { return readings.faults.map(([address, fault]) => `${address}: ${sayFault(fault)}`); },
    drawView(out, view, request) {
      if (view !== 'magnetic-field' || !visible) return;
      const parts = placeParts(request.address);
      const address = bodyKeyOf(request.address);
      const picture = address ? readings.peek(address) : undefined;
      const frame = picture?.ok && parts.ok && parts.value.body
        ? drawingFrame(visible, placeKey({ galaxy: parts.value.galaxy, star: parts.value.star }), parts.value.body, picture.value.rotation)
        : undefined;
      if (frame && picture?.ok) {
        const { lines, triangles, marks } = picture.value.geometry;
        if (lines.length || triangles.length || marks.length) {
          const space = out.space(frame);
          for (const line of lines) out.line(space, ...line);
          for (const triangle of triangles) out.triangle(space, ...triangle);
          for (const mark of marks) out.mark(space, ...mark);
          return;
        }
      }
      const text = !address ? 'Visit a body to see its magnetic field' : !picture ? 'Reading the magnetic field'
        : !picture.ok ? sayFault(picture.error) : !frame ? 'Waiting for the body in the picture' : 'No field lines or auroral oval at this date';
      flatPanel(out, request.camera.width, request.camera.height, [{ text }]);
    },
  };
}
