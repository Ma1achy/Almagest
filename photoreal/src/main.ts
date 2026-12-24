import './style.css';
import { boot } from './app/boot';
import { ENGINE_EVENT, type EngineNews } from './photometric/gpu/context';
import { installErrorReporting } from './status-banner';
import { startInterface } from './app/interface';
export type { GalaxyViewerApi } from './app/viewer-api';

installErrorReporting();
// The interface comes first: it says how the engine is doing, and stays when the engine does not.
const ui = startInterface();
boot(ui).catch((error: unknown) => {
  console.error('The engine did not start', error);
  const detail: EngineNews = { state: 'stopped', text: error instanceof Error ? error.message : String(error), act: () => location.reload(), label: 'Reload' };
  dispatchEvent(new CustomEvent(ENGINE_EVENT, { detail }));
});
