// Real things the engine shows, by the scene that shows them. They keep their names and get none of ours.
export interface Real { names: string[]; kind: string; scene: string }
export const REAL: readonly Real[] = [
  { names: ['Milky Way', 'the Galaxy'], kind: 'barred spiral galaxy', scene: 'milky_way' },
  { names: ['Andromeda Galaxy', 'M31', 'NGC 224'], kind: 'spiral galaxy', scene: 'real_m31' },
  { names: ['Triangulum Galaxy', 'M33', 'NGC 598'], kind: 'spiral galaxy', scene: 'real_m33' },
  { names: ['Large Magellanic Cloud', 'LMC'], kind: 'irregular galaxy', scene: 'real_lmc' },
  { names: ['Whirlpool Galaxy', 'M51', 'NGC 5194'], kind: 'spiral galaxy', scene: 'real_m51' },
  { names: ['Needle Galaxy', 'NGC 4565'], kind: 'spiral galaxy', scene: 'real_ngc4565' },
  { names: ['M106', 'NGC 4258'], kind: 'barred spiral galaxy', scene: 'real_m106' },
];
export const realOf = (scene: string): string | null => REAL.find(r => r.scene === scene)?.names[0] ?? null;
