import './style.css';
import { boot } from './app/boot';
import { installErrorReporting, graphicsStatus } from './status-banner';
import { startInterface } from './app/interface';
export type { GalaxyViewerApi } from './app/viewer-api';

installErrorReporting();
// The interface comes first: it says how the engine is doing, and stays when the engine does not.
const ui = startInterface();
boot(ui).catch((error: unknown) => {
  graphicsStatus(`Renderer failed to start: ${error instanceof Error ? error.message : String(error)}`, () => location.reload());
});
