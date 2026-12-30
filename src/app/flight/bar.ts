export function visitBar() {
  const bar = document.querySelector('nav')!, message = document.createElement('span');
  const button = (label: string, press: () => void) => {
    const made = document.createElement('button');
    made.textContent = label;
    made.onclick = press;
    bar.append(made);
    return made;
  };
  bar.append(message);
  return { bar, message, button };
}
