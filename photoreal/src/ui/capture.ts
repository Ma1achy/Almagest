import type { RendererSession } from '../session/renderer-session';
import type { FrameTelemetry } from '../photometric/renderer';
import { embedViewportMetadata, snapshotViewportState } from '../photometric/export';
import type { SavedView } from './engine';

export function downloadBlob(data: BlobPart, filename: string, mime: string): void {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** The picture as it stands on the canvas now, as a PNG that says where, when and how it was taken. Call it in the turn that drew it. */
export function capture(session: RendererSession, canvas: HTMLCanvasElement, telemetry: FrameTelemetry, place: SavedView): () => Promise<Blob> {
  const {params, camera, obs} = session, out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  out.getContext('2d')!.drawImage(canvas, 0, 0);
  const metadata = JSON.stringify({
    version: 1,
    viewport: { width: out.width, height: out.height },
    ...snapshotViewportState({ version: 'galaxy-jepa-s0-v4', params, camera, obs }, null),
    selectedPresetId: session.activeScenario.id,
    source: __ROSSE_BUILD_SOURCE__,
    place,
    render: { ...session.renderer.telemetry, backend: telemetry.backend, activeSplats: telemetry.activeSplatCount, cpuSubmitMs: telemetry.cpuMs, interactiveScrub: session.interactiveScrub },
  });
  return () => new Promise<Blob>((done, fail) => out.toBlob(png => {
    if (!png) return fail(new Error('No picture'));
    embedViewportMetadata(png, metadata).then(done, error => { console.warn('The place could not be written into the picture', error); done(png); });
  }, 'image/png'));
}
