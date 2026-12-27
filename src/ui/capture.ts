import type { PageSession as RendererSession } from '../session/page-session';
import type { FrameTelemetry } from '../engine/frame-telemetry';
import { embedViewportMetadata, snapshotViewportState } from '../engine/export';
import type { SavedWorldView as SavedView } from '../session/world-face';

/** What of a place goes into a file. Its name and the date on this device stay in the album. */
export function travels({ name: _name, when: _when, ...place }: SavedView): Omit<SavedView, 'name' | 'when'> { void _name; void _when; return place; }
/** The picture as it stands on the canvas now, as a PNG that says from where, at which moment of the scene and how it was taken. Call it in the turn that drew it. */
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
    source: __ALMAGEST_BUILD_SOURCE__,
    place: travels(place),
    render: { ...session.renderer.telemetry, backend: telemetry.backend, activeSplats: telemetry.activeSplatCount, cpuSubmitMs: telemetry.cpuMs, interactiveScrub: session.interactiveScrub },
  });
  return () => new Promise<Blob>((done, fail) => out.toBlob(png => {
    if (!png) return fail(new Error('No picture'));
    embedViewportMetadata(png, metadata).then(done, error => { console.warn('The place could not be written into the picture', error); done(png); });
  }, 'image/png'));
}
