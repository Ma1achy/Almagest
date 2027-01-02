import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'strange-body',
  name: 'Strange world bodies',
  ticket: 'strange-worlds',
  reads: ['interior', 'climate', 'crust', 'waters', 'weather', 'ages', 'light'],
  causes: {
    imaginedLand: {
      name: 'Imagined lands',
      unit: 'share',
      usual: 0,
      least: 0,
      most: 1,
      step: 0.25,
    },
  },
  world: {
    under: ['systems'],
    open: async host => (await import('./world')).strangeWorld(host),
  },
  views: [
    {
      id: 'figure',
      label: 'Non-spherical figure',
      sentence: 'Trace stretched, flattened or touching world figures from spin and companion tides.',
      scale: 'Metres departure from mean radius',
      flat: true,
    },
    {
      id: 'gravity',
      label: 'Body effective gravity',
      sentence: 'Show effective gravity across non-spherical worlds from spin and companion tides.',
      scale: 'Relative to mean surface gravity',
      flat: true,
    },
    {
      id: 'chemistry',
      label: 'Body surface chemistry',
      sentence: 'Show strange surface composition, melt basins and metal-frost zones on the body.',
      scale: 'One hue per chemistry',
      flat: true,
    },
  ],
} satisfies Plug;
