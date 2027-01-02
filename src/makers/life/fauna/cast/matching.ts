const CAST_NAMES: Readonly<Record<string, string>> = {
  'steppe-horse': 'horse',
  'pack-wolf': 'wolf',
  'sun-lizard': 'lizard',
  'marsh-frog': 'common-frog',
};

export function animalBaseId(originalName: string): string {
  const id = originalName.toLowerCase().replaceAll(' ', '-');
  return CAST_NAMES[id] ?? id;
}
