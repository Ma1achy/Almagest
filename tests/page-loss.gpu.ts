import type { EngineNews } from '../src/engine/render/gpu/recovery/state';

export async function loseDevice(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgpu')!;
  const device = context.getConfiguration()!.device;
  const states: string[] = [];
  const outcome = new Promise<EngineNews>(resolve => {
    function hear(event: Event) {
      const news = (event as CustomEvent<EngineNews>).detail;
      states.push(news.state);
      if (news.state === 'running' || news.state === 'stopped') {
        window.removeEventListener('almagest:engine', hear);
        resolve(news);
      }
    }
    window.addEventListener('almagest:engine', hear);
  });
  device.destroy();
  const lost = await device.lost;
  const { text } = await outcome;
  const next = context.getConfiguration()?.device;
  return { reason: lost.reason, states, text, replaced: !!next && next !== device };
}
