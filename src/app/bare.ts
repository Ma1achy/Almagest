import { bareControls } from './bare-controls';
import { orbitDragScreenDelta, zoomOrbitAtScreenPoint } from '../core/camera';
import { heard } from '../core/spawn';
import { USUAL_UNIVERSE } from '../names/universe';
import { BareSession } from '../session/bare/session';
import { runFrameLoop } from '../session/frame-loop';
import { read } from '../universe/clock';
import { barePanel, pictureMode } from './bare-picture';

const canvas = document.querySelector('canvas')!, status = document.querySelector('output')!;
const query = new URLSearchParams(location.search);
const { font, uncapped } = pictureMode(query);
const seed = query.has('seed') ? Number(query.get('seed')) : USUAL_UNIVERSE;
const session = new BareSession(canvas, { at: query.get('at'), seed }, font, text => { status.value = text; });
const panel = barePanel(session);
session.uncapped = uncapped;
bareControls(session, canvas, query);

canvas.onpointerdown = event => canvas.setPointerCapture(event.pointerId);
canvas.onpointermove = event => {
  if (!canvas.hasPointerCapture(event.pointerId)) return;
  orbitDragScreenDelta(session.camera, event.movementX, event.movementY);
  session.travel?.place();
  session.markDirty();
};
canvas.onwheel = event => {
  event.preventDefault();
  const factor = Math.exp(-event.deltaY / canvas.clientHeight);
  if (session.travel) session.travel.zoom(factor);
  else zoomOrbitAtScreenPoint(session.camera, factor, event.offsetX * devicePixelRatio, event.offsetY * devicePixelRatio,
    session.flat?.structure?.anchors);
  session.markDirty();
};
async function open() {
  if (!navigator.gpu) throw Error('WebGPU is unavailable');
  if (query.has('time')) session.clock.now = read(query.get('time')!);
  runFrameLoop(session, canvas, () => {
    const frame = session.frame(Math.round(canvas.clientWidth * devicePixelRatio), Math.round(canvas.clientHeight * devicePixelRatio));
    const flat = session.flat;
    if (flat?.numbers.error) status.value = 'Not in yet. ' + flat.numbers.error;
    else if (frame) status.value = frame.held ? 'Making the galaxy' : flat?.answer?.reading.eye.address ?? '';
    if (frame && query.get('numbers') !== '0') panel();
  });
  await session.gpu.connect();
}
heard(open().catch((error: unknown) => { status.value = String(error); throw error; }), 'The universe could not open');
