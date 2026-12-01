// The screenshot scenes behind ?shot=title|play|wave|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by
// a simple autopilot, so the frame is what a short game really looks like and
// the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { moveVector } from './input.js';
import { resetWorld, stepWorld } from './world.js';

const TITLE_SECONDS = 4;
const PLAY_SECONDS = 40;
const WAVE_SECONDS = 62;
const END_LIMIT_SECONDS = 600;
const SAMPLE = 1 / 30;

/**
 * Autopilot: aim at the nearest live enemy, keep ~200px from the nearest
 * threat, chase the nearest power-up when it is safe, dash out when boxed in.
 * `skill` 1.0 plays well; 0.25 barely dodges, so the end scene dies like a
 * hurried player does.
 */
export function autopilotInput(world, skill) {
  const player = world.player;
  const input = { mx: 0, my: 0, fire: true, dashPressed: false, aimX: player.x, aimY: player.y - 100 };
  if (!player.alive) return input;
  let nearest = null;
  let nearestD2 = Infinity;
  for (const enemy of world.enemies) {
    if (enemy.telegraphT > 0) continue;
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < nearestD2) {
      nearestD2 = d2;
      nearest = enemy;
    }
  }
  if (nearest) {
    // Lead the target: aim where it will be when the bullet arrives.
    const dist = Math.hypot(nearest.x - player.x, nearest.y - player.y) || 1;
    const flight = dist / 780;
    input.aimX = nearest.x + nearest.vx * flight;
    input.aimY = nearest.y + nearest.vy * flight;
  }
  // Flee vector: away from every close enemy, weighted by closeness.
  let fx = 0;
  let fy = 0;
  for (const enemy of world.enemies) {
    if (enemy.telegraphT > 0) continue;
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < 220) {
      const w = (220 - d) / 220;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }
  // Chase a power-up when nothing is close.
  let target = null;
  if (world.powerups.length > 0 && Math.hypot(fx, fy) < 0.3) {
    let best = Infinity;
    for (const p of world.powerups) {
      const d = Math.hypot(p.x - player.x, p.y - player.y);
      if (d < best) {
        best = d;
        target = p;
      }
    }
  }
  if (target) {
    fx = (target.x - player.x) / 100;
    fy = (target.y - player.y) / 100;
  } else if (Math.hypot(fx, fy) < 0.05) {
    // No threat, no loot: drift toward the centre and keep shooting.
    fx = (FIELD.width / 2 - player.x) / 200;
    fy = (FIELD.height / 2 - player.y) / 200;
  }
  const len = Math.hypot(fx, fy) || 1;
  const mag = Math.min(1, len);
  input.mx = (fx / len) * mag * skill;
  input.my = (fy / len) * mag * skill;
  // Panic dash when something is very close and the dash is ready.
  if (nearestD2 < 90 * 90 && player.dashCd <= 0 && skill > 0.5) input.dashPressed = true;
  return input;
}

function runFor(world, seconds, skill) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.over) break;
    stepWorld(world, STEP, autopilotInput(world, skill));
  }
}

// Run up to `seconds`, but keep the frame where the fight is densest (most
// ships, bullets and pickups on screen at once): re-run deterministically to
// that step so the capture shows the game at its busiest, which is a frame
// the real game genuinely produces. `minWave` keeps early, sparse waves out.
function runToDensest(world, seed, seconds, skill, minWave) {
  let bestStep = 0;
  let bestScore = -1;
  const total = Math.floor(seconds / STEP);
  const chunk = Math.floor(0.5 / STEP);
  let step = 0;
  while (step < total && !world.over) {
    for (let i = 0; i < chunk && step < total; i += 1, step += 1) {
      stepWorld(world, STEP, autopilotInput(world, skill));
      if (world.over) break;
    }
    if (!world.over && world.wave >= minWave) {
      const density = world.enemies.length * 10 + world.bullets.length + world.powerups.length * 5;
      if (density > bestScore) {
        bestScore = density;
        bestStep = step;
      }
    }
  }
  resetWorld(world, seed);
  for (let i = 0; i < bestStep; i += 1) {
    stepWorld(world, STEP, autopilotInput(world, skill));
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * title: a few seconds of attract-mode drift (the title screen draws over it).
 * play: wave 2-3 mid-fight, combo running, a power-up on screen.
 * wave: a late wave (8) in full chaos with a boss bar possible.
 * end: a weak pilot plays until it dies, so the frame is a real game over.
 */
export function stageShot(name, world, seed) {
  resetWorld(world, seed);
  if (name === 'title') {
    runFor(world, TITLE_SECONDS, 0.6);
    return { screen: 'title', over: false };
  }
  if (name === 'wave') {
    runToDensest(world, seed, WAVE_SECONDS, 1.0, 4);
    return { screen: world.over ? 'over' : 'play', over: world.over };
  }
  if (name === 'end') {
    const limit = Math.floor(END_LIMIT_SECONDS / STEP);
    for (let i = 0; i < limit; i += 1) {
      if (world.over) break;
      stepWorld(world, STEP, autopilotInput(world, 0.25));
    }
    return { screen: world.over ? 'over' : 'play', over: world.over };
  }
  // Default: play.
  runToDensest(world, seed, PLAY_SECONDS, 1.0, 2);
  return { screen: world.over ? 'over' : 'play', over: world.over };
}

export { moveVector, SAMPLE };
