import type { ToolPlug as Plug } from '../../../../session/plug/cards';

export default {
  id: 'galaxy-volumes',
  name: 'Galaxies and nebulae',
  ticket: '134',
  reads: ['galaxy', 'light', 'ages'],
  verbs: [{
    name: 'galaxy-volume',
    calculates: true,
    words: 'ADDRESS X Y Z',
    inputs: 'address:string x:number:kpc y:number:kpc z:number:kpc',
    example: 'galaxy-volume 10/273/448/247/0 8.2 0 0.02',
    help: 'Read galaxy dust column, extinction per kpc, optics, dark matter speed and nebula count at a position in kpc.',
    answer: async ask => (await import('./verbs')).galaxyVolumeAsk(ask),
  }] as const,
  doctor: async (ask, take) => (await import('./verbs')).checkGalaxyVolume(ask, take),
  views: [
    { id: 'steps', label: 'Galaxy steps', sentence: 'Count the long and short steps a ray takes through galaxies.', flat: true },
    { id: 'skipped', label: 'Galaxy gas skipped', sentence: 'Count the steps that read no gas because the tree holds none there.', flat: true },
    { id: 'level', label: 'Galaxy tree level', sentence: 'Show the finest level of the tree a ray has passed.', flat: true },
    { id: 'dark-matter', label: 'Dark matter halo', sentence: 'Show the dark matter halo density beside the visible galaxy.', flat: true },
  ],
} satisfies Plug;
