import type { Digicam } from './digicam';

export function trackScene(scene: HTMLCanvasElement, m: Digicam, point: (x: number, y: number) => [number, number], ask: () => void) {
  scene.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && !e.button) m.catchPointer();
    if (document.activeElement instanceof HTMLElement && document.activeElement !== scene) document.activeElement.blur();
  });
  scene.addEventListener('pointermove', e => {
    if (e.buttons) return;
    if (m.measure) {
      m.measure.at = point(e.clientX, e.clientY);
      m.touch();
      ask();
    } else if (m.engine?.mapped && e.pointerType !== 'touch') {
      m.engine.mapInput.hover(m, point(e.clientX, e.clientY));
      ask();
    }
  });
  scene.addEventListener('pointerleave', e => {
    if (m.engine?.mapped && e.pointerType !== 'touch') {
      m.engine.mapInput.hover(m, null);
      ask();
    }
  });
}
