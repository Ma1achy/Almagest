import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'reef',
  name: 'Living reefs',
  ticket: '169',
  reads: ['life', 'waters', 'climate', 'ground', 'light', 'substances', 'ages', 'star-tree'],
  jobs: async () => [(await import('./standing')).reefJobs],
  world: { under: ['ground'], open: async host => (await import('../../../session/things/reef')).reefWorld(host) },
  finders: [
    { names: ['reef', 'reefs'], read: async ask => (await import('./find')).findReef(ask) },
  ],
  fields: {
    science: 'life',
    open: async () => (await import('./tools')).reefFields,
  },
  views: [
    {
      id: 'cover',
      label: 'Coral & weed cover',
      sentence: 'Share of the sea floor covered by stony corals, kelp, seagrass, and soft benthic life.',
      scale: 'ground',
    },
    {
      id: 'bleaching',
      label: 'Coral bleaching',
      sentence: 'Thermal stress bleaching (DHW), mortality, and recovery state across reef colonies.',
      scale: 'ground',
    },
    {
      id: 'zones',
      label: 'Sea floor zones',
      sentence: 'Emergent marine zones from light, wave flow, slope, sand, warmth, and vents.',
      scale: 'ground',
    },
    {
      id: 'fluorescence',
      label: 'Reef glow',
      sentence: 'Stokes-shifted coral fluorescence under blue light, drifter bioluminescence, and vent thermal glow.',
      scale: 'ground',
    },
  ],
  verbs: [
    {
      name: 'reef',
      words: 'at|why|kinds|proof|picture [ADDRESS]',
      inputs: 'action address?',
      actions: {
        at: [0, 1],
        why: [0, 1],
        kinds: [0, 0],
        proof: [0, 0],
        picture: [0, 1],
      },
      options: ['lat', 'lon', 'cell', 'night', 'dhw', 'imagined', 'star', 'gravity', 'seed', 'world', 'scenario', 'far', 'render', 'width', 'height'],
      flags: {
        lat: 'Latitude in degrees (-90..90)',
        lon: 'Longitude in degrees (-180..180)',
        cell: 'Sample footprint size in metres',
        night: 'Inspect under night blue dive light (1 or true)',
        dhw: 'Override thermal stress in degree heating weeks (DHW)',
        imagined: 'Include imagined relatives (off by default)',
        star: 'Host star temperature in kelvin for catalog inspection',
        gravity: 'Surface gravity in m/s² for catalog inspection',
        seed: 'Seed for deterministic catalog or habitat inspection',
        world: 'Proof world index (0, 1, 2) or all',
        scenario: 'Optional single proof scenario (e.g. mid-day-healthy, kelp-wood, hydrothermal-vent)',
        far: 'Settlement horizon distance in metres',
        render: 'Run CPU 16-band spectral renderer for image metrics',
        width: 'CPU render width in pixels',
        height: 'CPU render height in pixels',
      },
      example: 'reef kinds',
      help: 'Inspect living reefs, kelp, seagrass, vents, and pelagic drifters at any generated sea address, list design records, build light-picture packets, or run the three-world proof.',
      answer: async ask => (await import('./tools')).reefAsked(ask),
    },
  ],
  doctor: async (ask, take) => (await import('./doctor')).checkReef(ask, take),
} satisfies Plug;
