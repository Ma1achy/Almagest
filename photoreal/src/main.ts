import './style.css';
import { boot } from './app/boot';
import { installBuildStamp, installErrorReporting, graphicsStatus } from './status-banner';
export type { GalaxyViewerApi } from './app/viewer-api';

installErrorReporting();
installBuildStamp();
boot().catch((error: unknown) => {
  graphicsStatus(`Renderer failed to start: ${error instanceof Error ? error.message : String(error)}`, () => location.reload());
});
