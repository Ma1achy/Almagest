import { parse as parseVerb, usage, verbs as verbCards } from '../../src/ui/verbs.mjs';

export const verbs = verbCards.map(verb => verb.name === 'doctor' ? {
  ...verb,
  options: { ...verb.options, chain: 'body address' },
  help: verb.help + ' Use --chain ADDRESS to time the readings for one world.',
} : verb);

export function parse(words) {
  const at = words.findIndex(word => word === '--chain' || word.startsWith('--chain='));
  if (at < 0) return parseVerb(words);
  const separate = words[at] === '--chain';
  const address = separate ? words[at + 1] : words[at].slice('--chain='.length);
  if (!address || address.startsWith('--')) usage('Give a body address with doctor --chain');
  const ask = parseVerb([...words.slice(0, at), ...words.slice(at + (separate ? 2 : 1))]);
  if (ask.name !== 'doctor') usage('Use --chain with doctor');
  if (ask.args.length) usage('Give one body address with doctor --chain');
  ask.flags.chain = address;
  return ask;
}
