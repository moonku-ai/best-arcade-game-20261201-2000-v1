// Entity factories and behaviours. World owns the lists; this file owns what
// each thing is and how it moves. Nothing here touches the DOM or the canvas.
import { BOSS, ENEMIES, FIELD, GUNNER, PLAYER, WAVE } from './config.js';
import { clamp, weightedPick } from './random.js';

export function createPlayer() {
  return {
    x: FIELD.width / 2,
    y: FIELD.height / 2 + 80,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    radius: PLAYER.radius,
    fireT: 0,
    dashT: 0,
    dashCd: 0,
    invulnT: 0,
    shieldT: 0,
    spreadT: 0,
    rapidT: 0,
    lives: PLAYER.lives,
    alive: true,
    thrust: 0,
  };
}

export function spawnEnemy(world, kind, x, y) {
  const def = ENEMIES[kind];
  const enemy = {
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    hp: def.hp,
    maxHp: def.hp,
    radius: def.radius,
    score: def.score,
    speed: def.speed * Math.min(WAVE.speedCap, 1 + (world.wave - 1) * WAVE.speedGrowth),
    angle: 0,
    // Telegraph: the ship warns for 0.6s before it materialises, so nothing
    // dangerous ever appears without notice.
    telegraphT: WAVE.telegraphSeconds,
    wobbleSeed: world.rng() * Math.PI * 2,
    fireT: 1.2 + world.rng() * 1.2,
    strafeDir: world.rng() < 0.5 ? -1 : 1,
    burstT: BOSS.burstInterval,
    chargeT: BOSS.chargeInterval,
    charging: 0,
    chargeWarnT: 0,
    chargeDx: 0,
    chargeDy: 0,
    flashT: 0,
    age: 0,
  };
  enemy.baseSpeed = enemy.speed;
  if (kind === 'boss') {
    enemy.hp = ENEMIES.boss.hp + (world.wave - 5) * BOSS.hpPerWave;
    enemy.maxHp = enemy.hp;
    enemy.speed = ENEMIES.boss.speed;
  }
  world.enemies.push(enemy);
  return enemy;
}

// Wave n's spawn queue: 6 + 3n ships from the types unlocked by that wave,
// weighted so drifters stay the backbone and the newer types stay special.
export function waveComposition(wave, rng) {
  const count = WAVE.baseCount + WAVE.perWave * wave;
  const table = [];
  for (const [kind, def] of Object.entries(ENEMIES)) {
    if (def.wave <= wave && def.weight > 0) table.push({ key: kind, weight: def.weight });
  }
  const queue = [];
  for (let i = 0; i < count; i += 1) queue.push(weightedPick(rng, table));
  if (wave % 5 === 0) queue.unshift('boss');
  return queue;
}

export function spawnPointAtEdge(world) {
  const side = Math.floor(world.rng() * 4);
  const m = 30;
  if (side === 0) return { x: m + world.rng() * (FIELD.width - 2 * m), y: m };
  if (side === 1) return { x: m + world.rng() * (FIELD.width - 2 * m), y: FIELD.height - m };
  if (side === 2) return { x: m, y: m + world.rng() * (FIELD.height - 2 * m) };
  return { x: FIELD.width - m, y: m + world.rng() * (FIELD.height - 2 * m) };
}

function steerToward(enemy, tx, ty, dt, turn) {
  const dx = tx - enemy.x;
  const dy = ty - enemy.y;
  const dist = Math.hypot(dx, dy) || 1;
  const want = Math.atan2(dy, dx);
  let diff = want - enemy.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  enemy.angle += clamp(diff, -turn * dt, turn * dt);
  enemy.vx = Math.cos(enemy.angle) * enemy.speed;
  enemy.vy = Math.sin(enemy.angle) * enemy.speed;
}

// One enemy's behaviour for a step. Returns 'shoot' when a gunner fires, or
// 'burst' / 'charge' for the boss, so the world can spawn the bullets.
export function updateEnemy(world, enemy, dt) {
  const player = world.player;
  if (enemy.telegraphT > 0) {
    enemy.telegraphT -= dt;
    return null;
  }
  if (enemy.flashT > 0) enemy.flashT -= dt;
  // Hunt pressure: a ship that lives long gets faster (up to +60%), so
  // camping one spot against the swarm stops working — the swarm catches up.
  if (enemy.baseSpeed === undefined) enemy.baseSpeed = enemy.speed;
  enemy.age = (enemy.age || 0) + dt;
  enemy.speed = enemy.baseSpeed * Math.min(1.6, 1 + enemy.age * 0.02);
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const dist = Math.hypot(dx, dy) || 1;
  switch (enemy.kind) {
    case 'drifter': {
      const wobble = Math.sin(world.time * 2.2 + enemy.wobbleSeed) * 0.5;
      steerToward(enemy, player.x + Math.cos(enemy.angle + Math.PI / 2) * wobble * 40, player.y + Math.sin(enemy.angle + Math.PI / 2) * wobble * 40, dt, 3.2);
      break;
    }
    case 'weaver': {
      const side = Math.sin(world.time * 3.1 + enemy.wobbleSeed);
      const px = -dy / dist;
      const py = dx / dist;
      steerToward(enemy, player.x + px * side * 130 * enemy.strafeDir, player.y + py * side * 130 * enemy.strafeDir, dt, 4.5);
      break;
    }
    case 'splitter':
    case 'mini': {
      steerToward(enemy, player.x, player.y, dt, 2.6);
      break;
    }
    case 'gunner': {
      // Holds its preferred range: closes in when far, backs off when close,
      // and strafes so its shots never come from a standing target.
      let tx = player.x;
      let ty = player.y;
      if (dist > GUNNER.preferredRange + 50) {
        tx = player.x;
        ty = player.y;
      } else if (dist < GUNNER.preferredRange - 50) {
        tx = enemy.x + (enemy.x - player.x);
        ty = enemy.y + (enemy.y - player.y);
      } else {
        const px = -dy / dist;
        const py = dx / dist;
        tx = enemy.x + px * 120 * enemy.strafeDir;
        ty = enemy.y + py * 120 * enemy.strafeDir;
      }
      steerToward(enemy, tx, ty, dt, 3.8);
      enemy.fireT -= dt;
      if (enemy.fireT <= 0 && player.alive) {
        enemy.fireT = GUNNER.fireInterval * (0.9 + world.rng() * 0.25);
        return 'shoot';
      }
      break;
    }
    case 'boss': {
      if (enemy.charging > 0) {
        enemy.charging -= dt;
        enemy.vx = enemy.chargeDx * BOSS.chargeSpeed;
        enemy.vy = enemy.chargeDy * BOSS.chargeSpeed;
        if (enemy.charging <= 0) {
          enemy.vx = 0;
          enemy.vy = 0;
        }
        break;
      }
      if (enemy.chargeWarnT > 0) {
        enemy.chargeWarnT -= dt;
        enemy.vx = 0;
        enemy.vy = 0;
        if (enemy.chargeWarnT <= 0) {
          enemy.charging = 0.55;
          enemy.chargeDx = dx / dist;
          enemy.chargeDy = dy / dist;
        }
        break;
      }
      steerToward(enemy, player.x, player.y, dt, 1.6);
      enemy.burstT -= dt;
      if (enemy.burstT <= 0) {
        enemy.burstT = BOSS.burstInterval;
        return 'burst';
      }
      enemy.chargeT -= dt;
      if (enemy.chargeT <= 0) {
        enemy.chargeT = BOSS.chargeInterval;
        enemy.chargeWarnT = 0.7;
        return 'warn';
      }
      break;
    }
    default:
      break;
  }
  enemy.x += enemy.vx * dt;
  enemy.y += enemy.vy * dt;
  // Enemies stay inside the arena (they slide along the wall, never leave).
  enemy.x = clamp(enemy.x, enemy.radius, FIELD.width - enemy.radius);
  enemy.y = clamp(enemy.y, enemy.radius, FIELD.height - enemy.radius);
  return null;
}
