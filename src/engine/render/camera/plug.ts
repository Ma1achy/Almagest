import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'lens-and-shutter', name: 'Camera', ticket: '212',
  views: [
    { id: 'focus-coc', label: 'Focus circle of confusion', sentence: 'Signed thin-lens defocus radius in pixels across depth.', scale: 'px',
      onBare: { waits: 'thin-lens depth-of-field circle-of-confusion output from the camera chain' } },
    { id: 'camera-optics', label: 'Camera optics', sentence: 'Wave diffraction starburst, ray-traced lens ghosts and bokeh from linear radiance.', scale: 'W/(m²·sr)',
      onBare: { waits: 'isolated lens diffraction and ghost pass output from the camera chain' } },
    { id: 'eye-opening', label: 'Opening of the eye', sentence: 'What the pupil, lids and lashes let through, and the wave error across it.', scale: 'mm',
      onBare: { waits: 'pupil aperture and wavefront output from the eye optics pass' } },
  ],
  doctor: () => ({
    of: 'Camera chain',
    state: 'late',
    says: 'Choose a camera for the page with camera NAME. Its lens, film and light are read once it is open.',
    next: 'camera presets',
  }),
  verbs: [{
    name: 'camera', words: 'read|lens|film|exposure|focus|flare|flash|eye|presets|capture|why|doctor|NAME', inputs: 'action choice? size? extra? depth?',
    actions: {
      read: [0, 0], lens: [2, 2], film: [0, 1], exposure: [2, 2],
      focus: [0, 4], flare: [0, 2], flash: [0, 3], eye: [0, 5], presets: [0, 0],
      capture: [0, 3], why: [0, 1], doctor: [0, 0], '*': [0, 0],
    },
    example: 'camera lens 50 24',
    help: 'Choose what the page is seen through (camera automatic, camera signature, camera plain, camera eye, camera portra400, camera hubble; camera presets lists all), read framing, set focal length and sensor short edge (mm), inspect film stocks, exposure limits, thin-lens focus/DoF, ray-traced lens flare ghosts, flash illumination, eye optics (squint, blink, gaze, age, lashes, pupil, pigment, getting used to light), instrument presets, capture, causes (why) and doctor.',
    answer: async ask => (await import('./verb')).cameraVerb(ask),
  }],
} satisfies Plug;
