import { scale } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { childFrame, convert, PC_PER_KPC, positionAt, universeFrame, type Frame } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import { aimCamera, cameraFocalPx } from '../../../engine/render/camera/flight/state';
import { atPlace } from '../../../engine/run/fields/addressed';
import type { HoleVerbAsk, HoleVerbFault } from './inspect';
import { placeParts } from '../../../universe/address/place-key';
import { axesOf } from '../../../universe/sky';
import { SCENE_RADIUS } from '../../../universe/time/scene-frames';
import type { HoleRecord } from './gives';
import { reachRg, SHADOW_RG } from './index';

export async function visitHole(ask: HoleVerbAsk, hole: HoleRecord): Promise<Result<void, HoleVerbFault>> {
  const { visit, moment, take } = ask;
  if (!visit) return failed({ kind: 'usage', say: 'Open a visit before going to a black hole.' });
  if (hole.kind === 'stellar') return visit.go(hole.address);
  const parts = placeParts(hole.address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address: hole.address, what: 'a galaxy' });
  const address = parts.value.galaxy;
  const host = await atPlace(take, 'galaxy', { address, moment });
  if (!host.ok) return host;
  const unitPc = host.value.structure.units.kpcPerUnit * PC_PER_KPC;
  let local: Frame | undefined;
  if (hole.kind === 'primordial') {
    if (!hole.atPc) return failed({ kind: 'part-not-in-yet', what: 'the position of the primordial hole' });
    const age = await atPlace(take, 'ages', { address, moment });
    if (!age.ok) return age;
    const record = age.value.galaxy?.record;
    if (!record) return failed({ kind: 'nothing-there', address, what: 'a galaxy at this date' });
    const parent = childFrame(universeFrame(), { ...record.place, id: address, kind: 'galaxy', unitPc,
      radius: SCENE_RADIUS, rotation: axesOf(record.axis, record.turn).flat() });
    local = childFrame(parent, { id: hole.address, kind: 'body', offset: scale(hole.atPc, 1 / unitPc), unitPc: 1 / parsecM });
  }
  const there = await visit.go(address);
  if (!there.ok) return there;
  const camera = visit.camera();
  camera.mode = 'fly';
  const radiusM = (hole.disc ? reachRg(hole.disc) : SHADOW_RG) * hole.gravityRadiusM;
  const halfPx = Math.min(camera.width, camera.height) / 2;
  const distanceM = radiusM * Math.hypot(1, cameraFocalPx(camera) / halfPx);
  const distance = local ? distanceM : distanceM / (unitPc * parsecM);
  // source: compact/sheets.py disc seen ten degrees above its plane.
  const elevation = Math.PI / 18;
  camera.flyPos = [0, -distance * Math.cos(elevation), distance * Math.sin(elevation)];
  camera.place = undefined;
  camera.flyVel = [0, 0, 0];
  camera.goToFlight = null;
  camera.flyBankRad = 0;
  aimCamera(camera, [0, 0, 0]);
  if (local) {
    const at = positionAt(local, camera.flyPos);
    camera.flyPos = convert(at, local.parent!).offset;
    camera.place = { at, flyPos: [...camera.flyPos] };
    camera.aim = undefined;
  }
  visit.look(camera);
  return succeeded(undefined);
}
