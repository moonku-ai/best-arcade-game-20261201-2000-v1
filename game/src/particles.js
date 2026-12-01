// Pooled particles and floating score popups. Nothing allocates during play:
// the pools are pre-allocated and recycled with an active flag, so a big
// explosion never causes a GC pause mid-fight.
import { JUICE } from './config.js';

export function createParticles() {
  const pool = [];
  for (let i = 0; i < JUICE.particleCap; i += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff', drag: 0.9, ring: false });
  }
  const popups = [];
  for (let i = 0; i < JUICE.popupCap; i += 1) {
    popups.push({ active: false, x: 0, y: 0, life: 0, maxLife: 1, text: '', color: '#ffffff', size: 14 });
  }
  return { pool, popups, cursor: 0, popupCursor: 0 };
}

export function spawnBurst(fx, x, y, color, count, speed, size = 3) {
  for (let i = 0; i < count; i += 1) {
    const p = fx.pool[fx.cursor];
    fx.cursor = (fx.cursor + 1) % fx.pool.length;
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.65);
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(angle) * v;
    p.vy = Math.sin(angle) * v;
    p.life = p.maxLife = 0.4 + Math.random() * 0.5;
    p.size = size * (0.6 + Math.random() * 0.8);
    p.color = color;
    p.drag = 0.88;
    p.ring = false;
  }
}

export function spawnRing(fx, x, y, color) {
  const p = fx.pool[fx.cursor];
  fx.cursor = (fx.cursor + 1) % fx.pool.length;
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  p.life = p.maxLife = 0.45;
  p.size = 6;
  p.color = color;
  p.drag = 1;
  p.ring = true;
}

export function spawnTrail(fx, x, y, color) {
  const p = fx.pool[fx.cursor];
  fx.cursor = (fx.cursor + 1) % fx.pool.length;
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = (Math.random() - 0.5) * 20;
  p.vy = (Math.random() - 0.5) * 20;
  p.life = p.maxLife = 0.28;
  p.size = 5;
  p.color = color;
  p.drag = 0.9;
  p.ring = false;
}

export function spawnPopup(fx, x, y, text, color, size = 15) {
  const p = fx.popups[fx.popupCursor];
  fx.popupCursor = (fx.popupCursor + 1) % fx.popups.length;
  p.active = true;
  p.x = x + (Math.random() - 0.5) * 14;
  p.y = y;
  p.life = p.maxLife = 0.9;
  p.text = text;
  p.color = color;
  p.size = size;
}

export function stepParticles(fx, dt) {
  for (const p of fx.pool) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= p.drag;
    p.vy *= p.drag;
    if (p.ring) p.size += 260 * dt;
  }
  for (const p of fx.popups) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.y -= 42 * dt;
  }
}
