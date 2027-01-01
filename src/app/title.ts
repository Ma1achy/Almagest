import '../style.css';
import { Digicam } from '../ui/camera/digicam';
import { downloadBlob } from '../ui/picture/download';
import { Glass } from '../ui/drawing/glass';
import { MenuPage } from '../ui/page/menu';
import { UniversePage } from '../ui/universe/page';
import { heard } from '../core/workers/spawn';
import type { PictureVisit } from '../names/picture/gives';
import { PictureAlbum } from '../ui/picture/album';
import { PicturesPage } from '../ui/picture/page';
import { pictureFiles } from '../ui/picture/files';
import type { BareSession } from '../session';
import { PageSound, type Ear } from '../engine/sound/page';
import { convertVector } from '../core/physics/frames/coordinates';
import { cameraRotationMatrix } from '../engine/render/camera/flight/state';
import { seedOf } from '../core/random/universe';
import { placeKey } from '../universe/address/place-key';
import { galaxyKey } from '../names/place/where';
import { parsecM } from '../core/physics/constants';
import { cross, dot, len, scale, unit } from '../core/math/vec';
import type { Plug } from '../session/plug/contract';
import { findOnPage } from './find';
import type { BareWorld } from './world';
import { saysOfSave } from '../names/saving/fault';

const hearing: Plug = { id: 'sound-page', name: 'Sound of the place', ticket: 'sound', reads: ['sound'] };
const EARS_WITHIN_M = 100;

function earOf(session: BareSession): Ear | undefined {
  const travel = session.travel, here = travel?.stars.address, stage = travel?.stars.frame;
  if (!travel?.stars.system || !here?.star.in || !stage) return undefined;
  for (const { id } of travel.grounded) {
    const ground = travel.ground(id), sphere = travel.sphere(id);
    if (!ground || !sphere?.land) continue;
    const metres = ground.unitPc * parsecM, atM = scale(travel.place(ground).at, metres), up = unit(atM);
    const low = travel.heightM(id, up);
    if (low === undefined || len(atM) - sphere.radiusM - low > EARS_WITHIN_M) continue;
    const rows = cameraRotationMatrix(session.camera);
    const forward = convertVector([-rows[6]!, -rows[7]!, -rows[8]!], stage, ground);
    const level = unit(cross(cross(up, forward), up));
    return { address: placeKey({ galaxy: galaxyKey(here.galaxy), star: here.star.in, body: id }), atM, forward: Math.abs(dot(forward, up)) > 0.999 ? level : unit(forward), up };
  }
  return undefined;
}

export function bareTitle(canvas: HTMLCanvasElement, store: Storage | undefined, world: BareWorld, pictures?: PictureVisit, session?: BareSession) {
  const root = document.getElementById('viewport-root')!, pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'application/json,.json'; pick.hidden = true; pick.ariaLabel = 'Open a file';
  root.append(pick);
  const sounds = session && new URLSearchParams(location.search).get('sound') !== 'off' ? new PageSound({
    ear: () => earOf(session),
    sound: async (address, moment) => {
      const { take } = await session.faces(), face = await take(hearing)('sound');
      return face.ok ? face.value.of({ address, moment }) : face;
    },
  }, seedOf(session.obs), () => session.clock.now) : undefined;
  if (sounds) {
    const press = () => { heard(sounds.press(), 'The sound did not start'); };
    addEventListener('pointerdown', press);
    addEventListener('keydown', press);
    document.addEventListener('visibilitychange', () => { heard(sounds.hide(document.hidden), 'The sound did not rest or wake with the page'); });
    addEventListener('pagehide', () => { heard(sounds.close(), 'The sound did not close'); });
  }
  const digicam = new Digicam(world, {
    store,
    sound: id => { sounds?.cue(id); },
    copyText: async text => { try { await navigator.clipboard.writeText(text); return true; } catch (error) { digicam.console.error(String(error)); return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
  });
  world.shelf.hear = fault => { digicam.tell(saysOfSave(fault), 'amber', 8000); };
  digicam.consoleTyped = text => { session?.expectTyped(text); };
  digicam.menu = new MenuPage(digicam);
  digicam.universe = new UniversePage(digicam);
  if (pictures && pictures.album instanceof PictureAlbum) {
    pick.accept += ',image/png,.png';
    digicam.pictures = new PicturesPage({
      album: pictures.album,
      baseUrl: location.href.split(/[?#]/)[0],
      nowMs: pictures.nowMs,
      capture: pictures.capture,
      openFile: () => pick.click(),
      async openDoor(save) {
        const opened = await pictures.open(save);
        if (opened.ok) digicam.menu!.leave();
        return opened;
      },
      copyText: digicam.out.copyText,
      download: digicam.out.download,
      tell: (...args) => digicam.tell(...args),
      sound: id => digicam.sound(id),
      touch: () => digicam.touch(),
      openSlot: id => digicam.open('pictures', { slot: String(id) }, true),
      back: () => { digicam.esc(); },
    });
    pictureFiles(pick, digicam, pictures);
  } else {
    pick.onchange = () => {
      const file = pick.files?.[0];
      if (file) heard(file.text().then(text => { digicam.universe!.take(text); }), 'The file did not open');
      pick.value = '';
    };
  }
  const marks = session && findOnPage(session, canvas, digicam);
  const glass = new Glass(root, canvas, digicam);
  const shows = () => {
    root.style.visibility = digicam.outside ? 'visible' : 'hidden';
    for (const under of document.querySelectorAll<HTMLElement>('body > nav, body > output')) under.style.visibility = digicam.outside ? 'hidden' : 'visible';
  };
  const touched = digicam.onTouch;
  digicam.onTouch = () => { shows(); touched?.(); };
  addEventListener('pagehide', () => digicam.universe!.stamp());
  shows();
  let last = 0;
  return {
    digicam, glass, world,
    open: () => { digicam.menu!.begin(); shows(); glass.ask(); },
    enter: () => { digicam.menu!.out(); shows(); glass.ask(); },
    frame(now: number) {
      world.step(last ? Math.min(.1, (now - last) / 1000) : 0);
      last = now;
      glass.read(now);
      marks?.frame(digicam.outside, now);
      sounds?.frame(now);
    },
  };
}
