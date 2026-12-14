import type { Board } from '../history';
import { selectionBox } from '../engine/picking';
import { bounds } from '../engine/geometry';
import { arrowWings } from '../engine/gesture';
import { identity } from '../engine/affine';
import { defaultInk, type Shape } from '../engine/scene';
import { branches } from '../useBoard';

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
function mark(s: Shape) {
  const { start: a, end: b, kind } = s,
    { left, top, width, height } = bounds(a, b),
    cx = left + width / 2,
    cy = top + height / 2;
  const style = s.style ?? { ...defaultInk, fill: kind === 'ellipse' ? '#93d5be88' : '#b5a2ed88' };
  const stroke = kind === 'eraser' ? 'black' : style.stroke,
    w = style.width * (kind === 'eraser' ? 6 : 1);
  let body: string;
  switch (s.kind) {
    case 'rectangle':
      body = `<rect x="${left}" y="${top}" width="${width}" height="${height}"/>`;
      break;
    case 'ellipse':
      body = `<ellipse cx="${cx}" cy="${cy}" rx="${width / 2}" ry="${height / 2}"/>`;
      break;
    case 'diamond':
      body = `<polygon points="${cx},${top} ${left + width},${cy} ${cx},${top + height} ${left},${cy}"/>`;
      break;
    case 'text':
      body = `<text stroke="none" fill="${stroke}" x="${b.x}" y="${b.y}" dominant-baseline="text-before-edge" font-size="${16 + w * 2}">${escape(s.text)}</text>`;
      break;
    case 'pencil':
    case 'eraser':
      body =
        s.points.length === 1
          ? `<circle stroke="none" fill="${stroke}" cx="${a.x}" cy="${a.y}" r="${w / 2}"/>`
          : `<polyline fill="none" points="${s.points.map((p) => p.x + ',' + p.y).join(' ')}"/>`;
      break;
    default: {
      const route = s.kind === 'arrow' ? (s.route ?? []) : [];
      const wings = kind === 'arrow' ? arrowWings(route.at(-1) ?? a, b, w) : [];
      body = `<path fill="none" d="M${a.x} ${a.y} ${route.map((p) => 'L' + p.x + ' ' + p.y).join(' ')} L${b.x} ${b.y} ${wings.map((p) => 'M' + b.x + ' ' + b.y + ' L' + p.x + ' ' + p.y).join(' ')}"/>`;
    }
  }
  return `<g transform="matrix(${(s.matrix ?? identity).join(' ')})" opacity="${style.opacity}" fill="${style.fill}" stroke="${stroke}" stroke-width="${w}">${body}</g>`;
}
function starter(title: string) {
  return `<g fill="#252733"><text x="-245" y="-129" font-size="29">Launch blueprint</text><rect x="-245" y="-28" width="190" height="56" rx="10" fill="#604ba2"/><text x="-233" y="6" fill="white">${escape(title)}</text>${branches
    .map((b, i) => {
      const y = (i - 1) * 79;
      return `<path d="M-55 0 H0 V${y} H35" fill="none" stroke="#888"/><rect x="35" y="${y - 30}" width="210" height="60" rx="10" fill="${['#daeee1', '#fbe7d6', '#deebfb'][i]}"/><text x="49" y="${y - 2}">${escape(b.name)}</text><text x="49" y="${y + 16}" font-size="12">${escape(b.detail)}</text>`;
    })
    .join('')}</g>`;
}
/** Export in world coordinates, independent of selection and camera. SVG masks erase only preceding
 * marks; the paper, starter map and later strokes remain intact, matching canvas compositing. */
export function svgImage(board: Board) {
  const boxes = board.scene.elements.map((s) => {
    const b = selectionBox([s])!,
      m = s.matrix ?? identity;
    const pad =
      (s.style?.width ?? 2) * Math.hypot(m[0], m[1], m[2], m[3]) * (s.kind === 'eraser' ? 3 : 1);
    return { left: b.left - pad, right: b.right + pad, top: b.top - pad, bottom: b.bottom + pad };
  });
  if (board.example || !boxes.length)
    boxes.push({ left: -250, right: 250, top: -165, bottom: 125 });
  const box = boxes.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom),
  }));
  const x = box.left - 16,
    y = box.top - 16,
    w = box.right - x + 16,
    h = box.bottom - y + 16;
  const rect = `x="${x}" y="${y}" width="${w}" height="${h}"`;
  let defs = '',
    ink = '';
  board.scene.elements.forEach((s, i) => {
    if (s.kind !== 'eraser') {
      ink += mark(s);
      return;
    }
    defs += `<mask id="erase${i}" maskUnits="userSpaceOnUse" ${rect}><rect ${rect} fill="white"/>${mark(s)}</mask>`;
    ink = `<g mask="url(#erase${i})">${ink}</g>`;
  });
  const scale = Math.min(1, 4096 / Math.max(w, h));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, Math.ceil(w * scale))}" height="${Math.max(1, Math.ceil(h * scale))}" viewBox="${x} ${y} ${w} ${h}" font-family="system-ui,sans-serif" stroke-linecap="round" stroke-linejoin="round"><defs>${defs}<pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#c6c9d3"/></pattern></defs><rect ${rect} fill="${board.paper === 'sage' ? '#edf4ee' : board.paper === 'sand' ? '#f7f3e9' : '#f7f8fa'}"/>${board.grid ? `<rect ${rect} fill="url(#grid)"/>` : ''}${board.example ? starter(board.title) : ''}${ink}</svg>`;
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function pngImage(svg: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('PNG encoder unavailable.');
    ctx.drawImage(image, 0, 0);
    return await new Promise<Blob>((ok, fail) =>
      canvas.toBlob((b) => (b ? ok(b) : fail(Error('PNG encoding failed.'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
