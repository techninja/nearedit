/**
 * Icon — a Lucide icon scaled and centred in the frame, with fill and stroke.
 * Icon name is the kebab-case Lucide name. The 24×24 viewBox is scaled to
 * `size` output pixels and centred at `position`.
 * @module utils/compose/generators/icon
 */
import ICON_NODES from '#icon-nodes' with { type: 'json' };

/** Lucide viewBox side length. */
const VB = 24;

/** @param {any} ctx @param {string} tag @param {Record<string, string>} attrs @param {number} s */
function drawNode(ctx, tag, attrs, s) {
  if (tag === 'path') {
    const p = new Path2D(attrs.d);
    ctx.save();
    ctx.scale(s, s);
    ctx.translate(-VB / 2, -VB / 2);
    ctx.fill(p);
    ctx.stroke(p);
    ctx.restore();
  } else if (tag === 'circle') {
    const cx = (Number(attrs.cx) - VB / 2) * s;
    const cy = (Number(attrs.cy) - VB / 2) * s;
    ctx.beginPath();
    ctx.arc(cx, cy, Number(attrs.r) * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (tag === 'ellipse') {
    const cx = (Number(attrs.cx) - VB / 2) * s;
    const cy = (Number(attrs.cy) - VB / 2) * s;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Number(attrs.rx) * s, Number(attrs.ry) * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (tag === 'line') {
    ctx.beginPath();
    ctx.moveTo((Number(attrs.x1) - VB / 2) * s, (Number(attrs.y1) - VB / 2) * s);
    ctx.lineTo((Number(attrs.x2) - VB / 2) * s, (Number(attrs.y2) - VB / 2) * s);
    ctx.stroke();
  } else if (tag === 'rect') {
    const x = (Number(attrs.x || 0) - VB / 2) * s;
    const y = (Number(attrs.y || 0) - VB / 2) * s;
    ctx.beginPath();
    ctx.rect(x, y, Number(attrs.width) * s, Number(attrs.height) * s);
    ctx.fill();
    ctx.stroke();
  }
}

/** @type {import('#utils/compose/catalog.js').GeneratorModule} */
export default {
  type: 'icon',
  label: 'Icon',
  category: 'shape',
  description: 'A Lucide icon — fill, stroke and size are all animatable',
  direct: true,
  params: {
    icon: {
      type: 'text',
      default: 'star',
      label: 'Icon name',
    },
    position: { type: 'point', default: { x: 0.5, y: 0.5 }, label: 'Centre', animatable: true },
    size: {
      type: 'number',
      default: 0.25,
      min: 0.01,
      max: 2,
      step: 0.005,
      label: 'Size (fraction of frame width)',
      animatable: true,
    },
    fill: { type: 'color', default: '#ffffff', label: 'Fill', animatable: true },
    filled: { type: 'boolean', default: true, label: 'Fill' },
    stroke: { type: 'color', default: '#ffffff', label: 'Stroke colour', animatable: true },
    strokeWidth: {
      type: 'number',
      default: 1.5,
      min: 0,
      max: 10,
      step: 0.5,
      unit: 'vb',
      label: 'Stroke width (viewBox units)',
      animatable: true,
    },
    rotation: {
      type: 'number',
      default: 0,
      min: -3600,
      max: 3600,
      unit: '°',
      label: 'Rotation',
      animatable: true,
    },
  },
  presets: [
    {
      id: 'drum',
      name: 'Drum',
      params: { icon: 'drum', filled: false, stroke: '#ffffff', strokeWidth: 1.5 },
    },
    {
      id: 'star',
      name: 'Star',
      params: { icon: 'star', fill: '#f59e0b', filled: true, strokeWidth: 0 },
    },
    {
      id: 'heart',
      name: 'Heart',
      params: { icon: 'heart', fill: '#e63946', filled: true, strokeWidth: 0 },
    },
    {
      id: 'music',
      name: 'Music note',
      params: { icon: 'music', filled: false, stroke: '#ffffff', strokeWidth: 1.5 },
    },
    {
      id: 'play',
      name: 'Play',
      params: { icon: 'play', fill: '#ffffff', filled: true, strokeWidth: 0 },
    },
    {
      id: 'zap',
      name: 'Zap',
      params: { icon: 'zap', fill: '#facc15', filled: true, strokeWidth: 0 },
    },
  ],
  draw(ctx, p, _time, frame) {
    const nodes = ICON_NODES[p.icon];
    if (!nodes) return;

    const sizeInPx = p.size * frame.width;
    const s = sizeInPx / VB; // canvas pixels per viewBox unit

    ctx.save();
    ctx.translate(p.position.x * frame.width, p.position.y * frame.height);
    if (p.rotation) ctx.rotate((p.rotation * Math.PI) / 180);

    ctx.fillStyle = p.filled ? p.fill : 'transparent';
    ctx.strokeStyle = p.stroke;
    ctx.lineWidth = p.strokeWidth * s;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (const [tag, attrs] of nodes) drawNode(ctx, tag, attrs, s);

    ctx.restore();
  },
};
