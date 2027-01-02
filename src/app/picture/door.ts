import { drawsNothing } from '../../engine/render/gpu/processor';
import { failed, succeeded, type Result } from '../../core/result';
import { seedOf } from '../../core/random/universe';
import { doorLink } from '../../names/picture/doors/codec';
import { encodePng } from '../../names/picture/png';
import type { CapturedPicture, PictureVisit } from '../../names/picture/gives';
import { galaxyKey } from '../../names/place/where';
import type { UniverseSave } from '../../names/saving/write';
import type { BareSession } from '../../session';
import { eyeOf } from '../flight/eye';
import { commonIn, sameLaws } from '../../universe/common';
import { addressOfVisit } from '../../session/inquiry/visit-address';
import { sightFromRecords } from '../../session/saving/sight';
import { eyeState, sightInView } from '../../session/saving/view';
import type { Destination } from '../../session/workers/address';
import { PictureAlbum } from '../../ui/picture/album';
import { picturePort } from '../../ui/picture/port';

type DoorOpenFault = { kind: 'unplaced changes' | 'saved place'; message: string };
type CaptureFault = { kind: 'no picture' | 'held picture' | 'no place' | 'picture device' | 'picture read' | 'PNG'; message: string };

export async function restorePicture(session: BareSession, save: UniverseSave): Promise<Result<void, DoorOpenFault>> {
  const kept = await session.keeping();
  await kept.shelf.read(kept.store);
  const opened = await kept.open(save);
  if (opened.ok) {
    const { refused, unplaced } = opened.value;
    return !refused.length && !unplaced.length ? succeeded(undefined) :
      failed({ kind: 'unplaced changes', message: `Opened with ${refused.length + unplaced.length} unreadable changes` });
  }
  return failed({ kind: 'saved place', message: 'message' in opened.error ? opened.error.message : 'The saved universe could not be opened' });
}

export function pictureDestination(save: UniverseSave): Destination {
  const scene = save.view?.scene;
  const at = scene && 'galaxy' in scene ? galaxyKey(scene.galaxy) : null;
  const fromRecords = sightFromRecords(save.changes);
  const fromView = sightInView(save.view);
  const sight = fromRecords.ok && fromRecords.value.mode !== 'everywhere'
    ? fromRecords.value
    : fromView.ok && fromView.value
      ? fromView.value
      : undefined;
  return {
    seed: save.seed,
    at,
    start: save.start,
    how: commonIn(save),
    ...(sight && sight.mode !== 'everywhere' ? { mode: sight.mode } : {}),
    ...(sight?.mode === 'light-stopped' ? { stoppedAt: sight.stoppedAt } : {}),
  };
}

async function capturePicture(session: BareSession): Promise<Result<CapturedPicture, CaptureFault>> {
  if (drawsNothing(session.gpu.adapter?.info)) return failed({ kind: 'no picture', message: 'The processor twin draws no pixels' });
  if (session.held) return failed({ kind: 'held picture', message: 'Run the universe before taking a picture' });
  const [kept, { replayFrame, colourOf }] = await Promise.all([session.keeping(), import('../../ui/picture/replay.gpu')]);
  await kept.shelf.read(kept.store);
  const frame = session.flat?.answer;
  if (!frame || frame.reading.eye.time !== session.clock.now) return failed({ kind: 'no picture', message: 'Wait for the picture to show this date' });
  const view = kept.save(), address = addressOfVisit(session);
  if (!view.view || !address) return failed({ kind: 'no place', message: 'Wait for the picture to show this place' });
  const eye = eyeOf(session);
  const save = { ...view, ...kept.store.visible(), view: { ...view.view, state: eyeState(eye, view.view.system !== undefined, address) } };
  const opened = replayFrame(session);
  if (!opened.ok) return opened;
  try {
    const colour = await colourOf(opened.value);
    if (!colour.ok) return colour;
    const { picture } = colour.value, png = await encodePng(picture, [], false);
    return png.ok ? succeeded({ png: png.value, save, widthPx: picture.width, heightPx: picture.height }) :
      failed({ kind: 'PNG', message: png.error.message });
  } finally { opened.value.drop(); }
}

export function connectPictures(session: BareSession, go: (query: string) => void, storage?: Storage): PictureVisit {
  const port: PictureVisit = {
    album: new PictureAlbum(storage),
    capture: () => capturePicture(session),
    nowMs: () => Date.now(),
    async open(save) {
      const here = commonIn(session.obs), there = commonIn(save);
      if (save.seed === seedOf(session.obs) && here.imagined === there.imagined && here.peoples === there.peoples &&
          sameLaws(here, there) && (save.start ?? 'spiral') === session.start)
        return restorePicture(session, save);
      const door = doorLink(save);
      if (!door.ok) return door;
      go(new URLSearchParams({ seed: String(save.seed), menu: '0' }).toString() + door.value);
      return succeeded(undefined);
    },
  };
  picturePort.set(session, port);
  return port;
}
