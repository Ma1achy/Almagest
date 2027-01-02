const WORD = '[Almagest GPU]';

/** What the graphics device refused, as the page says it on its console: each a line of its own at once, and a visit that had any ends as failed. */
export function watchRefusals(page, { say = text => console.error(text), fail = () => { process.exitCode ||= 4; } } = {}) {
  const heard = [];
  page.on('console', message => {
    const text = message.text();
    if (!text.startsWith(WORD)) return;
    heard.push(text.slice(WORD.length + 1));
    say('GPU REFUSED ' + heard.at(-1).replaceAll('\n', ' | ').slice(0, 1500));
  });
  return { heard, end() {
    if (!heard.length) return;
    say(`GPU FAILED: the device refused ${heard.length} ${heard.length === 1 ? 'thing' : 'things'} in this visit, so its picture proves nothing. The first: ${heard[0].split('\n')[0]}`);
    fail();
  } };
}
