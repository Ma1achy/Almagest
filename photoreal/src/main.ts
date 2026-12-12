import './style.css';
import { boot } from './app/boot';
import { installBuildStamp, installErrorReporting, showStatus } from './status-banner';
import { setGpuFaultReporter } from './photometric/renderer';
export type { GalaxyViewerApi } from './app/viewer-api';

installErrorReporting();
setGpuFaultReporter((message) => showStatus(message));
installBuildStamp();
boot().catch((error: unknown) => {
  console.error(error);
  showStatus(`Renderer failed to start: ${error instanceof Error ? error.message : String(error)}`);
});
