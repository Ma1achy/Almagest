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
import { findOnPage } from './find';
import type { BareWorld } from './world';
import { saysOfSave } from '../names/saving/fault';

export function bareTitle(canvas: HTMLCanvasElement, store: Storage | undefined, world: BareWorld, pictures?: PictureVisit, session?: BareSession) {
  const root = document.getElementById('viewport-root')!, pick = document.createElement('input');
  pick.type = 'file'; pick.accept = 'application/json,.json'; pick.hidden = true; pick.ariaLabel = 'Open a file';
  root.append(pick);
  const digicam = new Digicam(world, {
    store,
    sound: () => {},
    copyText: async text => { try { await navigator.clipboard.writeText(text); return true; } catch (error) { digicam.console.error(String(error)); return false; } },
    download: (blob, name) => downloadBlob(blob, name, blob.type),
    openFile: () => pick.click(),
  });
  world.shelf.hear = fault => { digicam.tell(saysOfSave(fault), 'amber', 8000); };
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
      marks?.frame(digicam.outside);
    },
  };
}
