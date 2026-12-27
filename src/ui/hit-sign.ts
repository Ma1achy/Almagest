import type { Form, Sign } from './rows';

export function hitSign(kind: string, star: boolean, forms: Record<string, Form>, ringed?: boolean): Sign {
  return star ? /dwarf|star/.test(kind) ? { kind: 'star', heat: kind } : { kind: /moon/.test(kind) ? 'moon' : /gas|hot giant/.test(kind) ? 'giant' : /ice giant/.test(kind) ? 'neptune' : /ocean/.test(kind) ? 'sea' : /ice/.test(kind) ? 'ice' : /lava/.test(kind) ? 'lava' : /comet/.test(kind) ? 'comet' : 'rock', ...ringed ? { ring: true } : {} } : { kind: 'galaxy', form: forms[kind.replace(/ galaxy$/, '')] ?? forms.spiral! };
}
