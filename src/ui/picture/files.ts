import { heard } from '../../core/workers/spawn';
import type { Digicam } from '../camera/digicam';
import type { PictureVisit } from '../../names/picture/gives';
import { openDroppedFile } from './door-drop';

export function pictureFiles(pick: HTMLInputElement, camera: Digicam, pictures: PictureVisit) {
  async function open(file: File) {
    const entry = await openDroppedFile({ name: file.name, bytes: async () => new Uint8Array(await file.arrayBuffer()), text: () => file.text() });
    if (!entry.ok) { camera.sound('no'); camera.tell(entry.error.message, 'amber'); return; }
    if (entry.value.kind === 'save') {
      camera.universe!.take(entry.value.text);
      return;
    }
    const opened = await pictures.open(entry.value.save);
    if (!opened.ok) { camera.sound('no'); camera.tell(opened.error.message, 'amber'); return; }
    camera.menu!.leave();
    camera.sound('ok');
    if (entry.value.missing.length) camera.tell('Opened with missing parts: ' + entry.value.missing.join(', '), 'amber');
  }
  const answer = (file?: File) => { if (file) heard(open(file), 'The file did not open'); };
  pick.onchange = () => {
    answer(pick.files?.[0]);
    pick.value = '';
  };
  addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
  addEventListener('drop', event => {
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    answer(file);
  });
}
