import type { RendererSession } from '../session/renderer-session';
import type { FrameTelemetry } from '../photometric/renderer';
import { embedViewportMetadata, snapshotViewportState } from '../photometric/export';

export function downloadBlob(data: BlobPart, filename: string, mime: string): void {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function createCapture(session: RendererSession, canvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement, viewportRoot: HTMLElement) {
  const {params, camera, obs, debug: debugCfg} = session;
  const saveViewportPng = (telemetry: FrameTelemetry): void => {
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const context = out.getContext('2d');
    if (!context) return;
    context.drawImage(canvas, 0, 0);
    const overlayVisible = !viewportRoot.classList.contains('ui-cinema-hidden');
    if (overlayVisible) context.drawImage(overlayCanvas, 0, 0);
    const filename = `galaxy-jepa-s0-v4-${params.seed}.png`;
    const metadata = JSON.stringify({
      version: 1,
      viewport: { width: out.width, height: out.height },
      ...snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params, camera, obs }, overlayVisible ? debugCfg : null),
      selectedPresetId: session.activeScenario.id,
      source: __ROSSE_BUILD_SOURCE__,
      render: {
        ...session.renderer.telemetry,
        backend: telemetry.backend,
        activeSplats: telemetry.activeSplatCount,
        cpuSubmitMs: telemetry.cpuMs,
        interactiveScrub: session.interactiveScrub,
      },
    });
    out.toBlob((png) => {
      if (!png) return;
      void embedViewportMetadata(png, metadata).then(
        result => downloadBlob(result, filename, 'image/png'),
        error => {
          console.warn('Viewport metadata could not be saved', error);
          downloadBlob(png, filename, 'image/png');
        },
      );
    }, 'image/png');
  };
  return saveViewportPng;
}
