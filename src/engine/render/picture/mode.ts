export type LightMode = 'light' | 'samples';

export function pictureMode(view?: string): LightMode | undefined {
  if (view === 'interstellar/light') return 'light';
  if (view === 'interstellar/samples') return 'samples';
}
