import type { Reading } from '../engine/inspect-view';

export function showInspection(canvas: HTMLCanvasElement, reading: Reading) {
  const { width, height, data, scale, view } = reading.image;
  const buffer = document.createElement('canvas');
  buffer.width = width;
  buffer.height = height;
  buffer.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  const ctx = canvas.getContext('2d')!;
  return () => {
    ctx.save();
    ctx.fillStyle = '#171a20';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    const line = Math.max(16, Math.round(canvas.height / 48)), top = canvas.height - line * (scale.length + 3);
    ctx.font = Math.round(.75 * line) + 'px monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.84)';
    ctx.fillRect(0, top, canvas.width, canvas.height - top);
    ctx.fillStyle = 'white';
    ctx.fillText('Snapshot · ' + view.label + ' · ' + view.sentence, line, top + line, canvas.width - 2 * line);
    ctx.fillText(reading.note, line, top + 2 * line, canvas.width - 2 * line);
    scale.forEach(({ colour, value, label }, i) => {
      ctx.fillStyle = colour;
      ctx.fillRect(line, top + (i + 2.4) * line, line, .7 * line);
      ctx.fillStyle = 'white';
      ctx.fillText(Number(value.toPrecision(5)) + ' ' + label, 2.4 * line, top + (3 + i) * line);
    });
    ctx.restore();
  };
}
