// Procedural art: every sprite is drawn once into an offscreen canvas and then
// blitted. Glow is a pre-rendered radial gradient, never shadowBlur in the hot
// loop (it is far too expensive per entity per frame).
import { FIELD } from './config.js';

function glowSprite(color, radius) {
  const size = radius * 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, color);
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function buildSprites(colors) {
  const sprites = {};
  for (const [name, color] of Object.entries(colors)) {
    sprites[name] = glowSprite(color, 32);
  }
  return sprites;
}

// Starfield + nebula background, rendered once and blitted every frame.
export function buildBackground(rng) {
  const canvas = document.createElement('canvas');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  grad.addColorStop(0, '#0a0f24');
  grad.addColorStop(0.55, '#070b18');
  grad.addColorStop(1, '#0d0716');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Nebula blobs: big soft radial gradients in deep violet / teal / magenta.
  const blobs = [
    { x: 180, y: 130, r: 260, c: 'rgba(88, 28, 135, 0.20)' },
    { x: 780, y: 480, r: 300, c: 'rgba(8, 145, 178, 0.16)' },
    { x: 820, y: 110, r: 200, c: 'rgba(190, 24, 93, 0.13)' },
    { x: 120, y: 540, r: 220, c: 'rgba(30, 64, 175, 0.14)' },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
    g.addColorStop(0, b.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
  }
  // Stars: three depths, the brightest with a cross sparkle.
  for (let i = 0; i < 170; i += 1) {
    const x = rng() * FIELD.width;
    const y = rng() * FIELD.height;
    const r = rng();
    const a = 0.25 + r * 0.65;
    ctx.fillStyle = `rgba(226, 232, 240, ${a.toFixed(2)})`;
    if (r > 0.92) {
      ctx.fillRect(x - 4, y - 0.5, 8, 1);
      ctx.fillRect(x - 0.5, y - 4, 1, 8);
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (r > 0.6) {
      ctx.beginPath();
      ctx.arc(x, y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

// Draw one vector ship: a dart with a cockpit dot and twin engine flames that
// flicker with `flame` (0..1). The ship points along `angle`.
export function drawShip(ctx, x, y, angle, scale, body, core, flame) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  if (flame > 0) {
    ctx.fillStyle = `rgba(251, 146, 60, ${0.55 * flame})`;
    ctx.beginPath();
    ctx.moveTo(-12, -4);
    ctx.lineTo(-12 - 10 * flame, 0);
    ctx.lineTo(-12, 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = body;
  ctx.strokeStyle = core;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-11, -11);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-11, 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(4, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
