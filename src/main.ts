import './style.css';
import type { EngineNews } from './engine/gpu/context';
import { installErrorReporting } from './core/messages';
import { startInterface } from './app/interface';
export type { GalaxyViewerApi } from './app/viewer-api';

installErrorReporting();
// The interface comes first: it says how the engine is doing, and stays when the engine does not.
if (new URLSearchParams(location.search).get('flight') === '1') {
  import('./core/spawn').then(({ heard }) => heard(import('./headless'), 'The flight did not start'), (error: unknown) => console.error('The flight did not start', error));
} else {
  const ui = startInterface(import.meta.url);
  ui.files.first().then(() => import('./app/boot')).then(({ boot }) => boot(ui)).catch((error: unknown) => {
    console.error('The engine did not start', error);
    const detail: EngineNews = { state: 'stopped', text: error instanceof Error ? error.message : String(error), act: () => location.reload(), label: 'Reload' };
    dispatchEvent(new CustomEvent('almagest:engine', { detail }));
  });
}
