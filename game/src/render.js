// Canvas rendering: the world, the screens, the shake. DOM HUD lives in hud.js;
// everything drawn here is the game itself. Shake is a visual-only camera
// offset (trauma^2, summed sines) — it never moves a body or stalls logic.
import { FIELD, JUICE, PALETTE, PLAYER } from './config.js';
import { buildBackground, buildSprites, drawShip } from './art.js';
import { mulberry32 } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_OVER = 'over';

const ENEMY_COLORS = {
  drifter: PALETTE.drifter,
  weaver: PALETTE.weaver,
  splitter: PALETTE.splitter,
  mini: PALETTE.mini,
  gunner: PALETTE.gunner,
  boss: PALETTE.boss,
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = FIELD.width * dpr;
  canvas.height = FIELD.height * dpr;
  ctx.scale(dpr, dpr);
  const background = buildBackground(mulberry32(1337));
  const glow = buildSprites({
    player: PALETTE.player,
    bullet: PALETTE.bullet,
    enemyBullet: PALETTE.enemyBullet,
    drifter: PALETTE.drifter,
    weaver: PALETTE.weaver,
    splitter: PALETTE.splitter,
    mini: PALETTE.mini,
    gunner: PALETTE.gunner,
    boss: PALETTE.boss,
    power: '#4ade80',
  });
  return { ctx, background, glow, shakeT: 0 };
}

function drawGlow(renderer, sprite, x, y, size) {
  renderer.ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
}

function drawGrid(ctx) {
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 80; x < FIELD.width; x += 80) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FIELD.height);
  }
  for (let y = 80; y < FIELD.height; y += 80) {
    ctx.moveTo(0, y);
    ctx.lineTo(FIELD.width, y);
  }
  ctx.stroke();
  // Arena border: a neon frame so the playfield reads at a glance.
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, FIELD.width - 2, FIELD.height - 2);
}

function enemyShape(ctx, enemy, color) {
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.rotate(enemy.angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  if (enemy.kind === 'drifter') {
    ctx.moveTo(16, 0);
    ctx.lineTo(-12, -12);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 12);
  } else if (enemy.kind === 'weaver') {
    ctx.moveTo(14, 0);
    ctx.lineTo(0, -13);
    ctx.lineTo(-14, 0);
    ctx.lineTo(0, 13);
  } else if (enemy.kind === 'splitter' || enemy.kind === 'mini') {
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const r = enemy.radius;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else if (enemy.kind === 'gunner') {
    ctx.moveTo(15, 0);
    ctx.lineTo(-4, -13);
    ctx.lineTo(-13, -6);
    ctx.lineTo(-13, 6);
    ctx.lineTo(-4, 13);
  } else if (enemy.kind === 'boss') {
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? enemy.radius : enemy.radius * 0.72;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // A white core so the eye finds the hitbox, not just the glow.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2.5, enemy.radius * 0.2), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPowerup(renderer, powerup, time) {
  const ctx = renderer.ctx;
  const colors = { spread: PALETTE.powerSpread, rapid: PALETTE.powerRapid, shield: PALETTE.powerShield, bomb: PALETTE.powerBomb };
  const color = colors[powerup.kind];
  const bob = Math.sin(powerup.bob) * 3;
  const y = powerup.y + bob;
  drawGlow(renderer, renderer.glow.power, powerup.x, y, 64);
  ctx.save();
  ctx.translate(powerup.x, y);
  ctx.fillStyle = 'rgba(7, 11, 24, 0.85)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText({ spread: 'S', rapid: 'R', shield: 'O', bomb: 'B' }[powerup.kind], 0, 0.5);
  // Blink when about to expire so the pickup window reads.
  if (powerup.life < 3 && Math.floor(time * 6) % 2 === 0) {
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function renderWorld(renderer, world, fx, screen, time) {
  const ctx = renderer.ctx;
  ctx.save();
  // Trauma shake, real-time decayed by the caller: offset only, never logic.
  const shake = world.trauma * world.trauma;
  if (shake > 0.001) {
    renderer.shakeT += 0.016 * 30;
    const ox = JUICE.maxShake * shake * Math.sin(renderer.shakeT * 1.7);
    const oy = JUICE.maxShake * shake * 0.8 * Math.sin(renderer.shakeT * 2.3);
    ctx.translate(ox, oy);
  }
  ctx.drawImage(renderer.background, 0, 0);
  drawGrid(ctx);

  // Telegraphs first, under everything: a pulsing ring where a ship will spawn.
  for (const enemy of world.enemies) {
    if (enemy.telegraphT <= 0) continue;
    const pulse = 0.5 + 0.5 * Math.sin(time * 14);
    ctx.strokeStyle = `rgba(251, 113, 133, ${0.4 + 0.4 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, enemy.radius + 8 + pulse * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(251, 113, 133, 0.9)';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('!', enemy.x, enemy.y - enemy.radius - 10);
  }

  for (const powerup of world.powerups) drawPowerup(renderer, powerup, time);

  for (const enemy of world.enemies) {
    if (enemy.telegraphT > 0) continue;
    const color = ENEMY_COLORS[enemy.kind];
    drawGlow(renderer, renderer.glow[enemy.kind] || renderer.glow.drifter, enemy.x, enemy.y, enemy.radius * 4.4);
    if (enemy.chargeWarnT > 0) {
      // Telegraph the boss charge: a line from the boss toward the player.
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.8)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(enemy.x, enemy.y);
      ctx.lineTo(world.player.x, world.player.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    enemyShape(ctx, enemy, enemy.flashT > 0 ? '#ffffff' : color);
    if (enemy.kind === 'boss') {
      // Boss HP bar above the boss, so its health is always legible.
      const w = 90;
      const ratio = Math.max(0, enemy.hp / enemy.maxHp);
      ctx.fillStyle = 'rgba(7, 11, 24, 0.8)';
      ctx.fillRect(enemy.x - w / 2, enemy.y - enemy.radius - 18, w, 7);
      ctx.fillStyle = PALETTE.boss;
      ctx.fillRect(enemy.x - w / 2, enemy.y - enemy.radius - 18, w * ratio, 7);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(enemy.x - w / 2, enemy.y - enemy.radius - 18, w, 7);
    }
  }

  // Player bullets: glowing cores with short trails.
  for (const bullet of world.bullets) {
    drawGlow(renderer, renderer.glow.bullet, bullet.x, bullet.y, 26);
    ctx.fillStyle = '#fefce8';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const bullet of world.enemyBullets) {
    drawGlow(renderer, renderer.glow.enemyBullet, bullet.x, bullet.y, 30);
    ctx.fillStyle = '#fff1f2';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player ship: blink while invulnerable, glow ring while shielded.
  const player = world.player;
  if (player.alive && (screen === 'play' || screen === 'pause')) {
    if (player.invulnT <= 0 || Math.floor(time * 12) % 2 === 0) {
      drawGlow(renderer, renderer.glow.player, player.x, player.y, 84);
      drawShip(ctx, player.x, player.y, player.angle, 1, PALETTE.player, PALETTE.playerCore, player.thrust);
    }
    if (player.shieldT > 0) {
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (player.dashT > 0) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 16, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Particles and popups ride on top of the world.
  for (const p of fx.pool) {
    if (!p.active) continue;
    const a = Math.max(0, p.life / p.maxLife);
    if (p.ring) {
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of fx.popups) {
    if (!p.active) continue;
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.font = `bold ${p.size}px monospace`;
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
