import type { Plug } from '../plug/contract';

export default {
  id: 'saving',
  name: 'Saves and changes',
  ticket: 'saves',
  verbs: [
    { name: 'change', words: 'field value', inputs: 'field value', help: 'Change a field at the visited place. Registered fields use @system.field', example: 'change A.name Home', needs: 'a place to change',
      answer: ask => ask.args[0]?.startsWith('@') ? import('./edit').then(({ changeHere }) => changeHere(ask)) : ask.page!('change') },
    { name: 'changes', words: '[undo|fly|keep|drop] [number]', inputs: 'action? number?', help: 'List what was changed; take one back, go to it, or keep or drop what a link brings', example: 'changes', answer: ({ page }) => page!('changes') },
    { name: 'undo', help: 'Take back the last change', example: 'undo', needs: 'a change', answer: ({ page }) => page!('undo') },
    { name: 'redo', help: 'Make the change that was taken back again', example: 'redo', needs: 'an undone change', answer: ({ page }) => page!('redo') },
    { name: 'universes', words: '[new|open|keep|copy|rename|delete|file|take] [number] [words]', inputs: 'action? number? words?', help: 'The saved universes: list, make, open, keep where one is, copy, rename, delete, write to a file and read one', example: 'universes', needs: 'the title screen loaded', answer: ({ page }) => page!('universes') },
  ],
} satisfies Plug;
