// NEON VOID — the simulation. Pure logic: no DOM, no canvas, no audio, so the
// headless node tests can import it and run whole waves. Every event the game
// needs to show or play (shots, deaths, pickups, wave banners) comes back as
// an event object the main loop turns into sound and particles.
import { BOSS, COMBO, ENEMIES, FIELD, GUNNER, PLAYER, POWERUP, STEP, WAVE } from './config.js';
import { createPlayer, spawnEnemy, spawnPointAtEdge, updateEnemy, waveComposition } from './entities.js';
import { clamp, distanceSq, mulberry32 } from './random.js';

export const EVENT_SHOOT = 'shoot';
export const EVENT_ENEMY_DIE = 'enemyDie';
export const EVENT_PLAYER_HIT = 'playerHit';
export const EVENT_PICKUP = 'pickup';
export const EVENT_POWERUP = 'powerup';
export const EVENT_WAVE_CLEAR = 'waveClear';
export const EVENT_WAVE_START = 'waveStart';
export const EVENT_DASH = 'dash';
export const EVENT_GAME_OVER = 'gameOver';
export const EVENT_BOSS_WARN = 'bossWarn';
export const EVENT_BOMB = 'bomb';
export const EVENT_POPUP = 'popup';

export const POWERUP_TYPES = ['spread', 'rapid', 'shield', 'bomb'];

export function createWorld(seed = 1) {
  const world = {
    seed,
    rng: mulberry32(seed),
    time: 0,
    wave: 0,
    phase: 'breather', // 'breather' | 'fight'
    breatherT: 1.2,
    spawnQueue: [],
    spawnT: 0,
    player: createPlayer(),
    bullets: [],
    enemyBullets: [],
    enemies: [],
    powerups: [],
    score: 0,
    combo: 0,
    comboT: 0,
    bestCombo: 0,
    kills: 0,
    shotsFired: 0,
    shotsHit: 0,
    trauma: 0,
    hitStopT: 0,
    over: false,
    wavesCleared: 0,
    boss: null,
  };
  return world;
}

export function resetWorld(world, seed = 1) {
  const fresh = createWorld(seed);
  for (const key of Object.keys(fresh)) world[key] = fresh[key];
}

function multiplierFor(combo) {
  return Math.min(COMBO.maxMultiplier, 1 + Math.floor(combo / COMBO.killsPerStep));
}

export function currentMultiplier(world) {
  return multiplierFor(world.combo);
}

function addPopup(events, x, y, text, color, size = 15) {
  events.push({ type: EVENT_POPUP, x, y, text, color, size });
}

function dropPowerup(world, x, y) {
  if (world.rng() >= POWERUP.dropChance) return;
  const kind = POWERUP_TYPES[Math.floor(world.rng() * POWERUP_TYPES.length)];
  world.powerups.push({ kind, x, y, vx: 0, vy: POWERUP.fallSpeed, life: POWERUP.lifeSeconds, bob: world.rng() * Math.PI * 2 });
}

function killEnemy(world, events, enemy, awardScore) {
  const idx = world.enemies.indexOf(enemy);
  if (idx === -1) return;
  world.enemies.splice(idx, 1);
  if (enemy.kind === 'boss') world.boss = null;
  world.kills += 1;
  const danger = awardScore && world.player.alive &&
    distanceSq(enemy.x, enemy.y, world.player.x, world.player.y) < PLAYER.dangerRadius * PLAYER.dangerRadius;
  if (awardScore) {
    world.combo += 1;
    world.comboT = COMBO.windowSeconds;
    if (world.combo > world.bestCombo) world.bestCombo = world.combo;
    const mult = multiplierFor(world.combo);
    let points = enemy.score * mult;
    if (danger) points *= 2;
    world.score += points;
    addPopup(events, enemy.x, enemy.y, `+${points}`, danger ? '#fb7185' : '#fde047', danger ? 19 : 15);
    if (danger) addPopup(events, enemy.x, enemy.y + 20, 'DANGER x2', '#fb7185', 12);
    if (world.combo > 0 && world.combo % COMBO.killsPerStep === 0) {
      addPopup(events, world.player.x, world.player.y - 34, `COMBO x${mult}`, '#4ade80', 18);
    }
  }
  events.push({ type: EVENT_ENEMY_DIE, x: enemy.x, y: enemy.y, big: enemy.kind === 'splitter' || enemy.kind === 'boss', kind: enemy.kind });
  world.trauma = Math.min(1, world.trauma + (enemy.kind === 'boss' ? 0.9 : enemy.kind === 'splitter' ? 0.45 : 0.22));
  if (enemy.kind === 'boss') world.hitStopT = Math.max(world.hitStopT, 0.14);
  else if (enemy.kind === 'splitter') world.hitStopT = Math.max(world.hitStopT, 0.05);
  if (enemy.kind === 'splitter') {
    // A splitter bursts into two minis that scatter away from the kill.
    for (let i = 0; i < 2; i += 1) {
      const mini = spawnEnemy(world, 'mini', enemy.x + (i === 0 ? -14 : 14), enemy.y);
      mini.telegraphT = 0;
      mini.vx = (i === 0 ? -1 : 1) * 120;
      mini.vy = -60;
    }
  } else if (awardScore) {
    dropPowerup(world, enemy.x, enemy.y);
  }
}

function applyBomb(world, events) {
  events.push({ type: EVENT_BOMB, x: world.player.x, y: world.player.y });
  world.trauma = 1;
  world.hitStopT = Math.max(world.hitStopT, 0.12);
  world.enemyBullets.length = 0;
  // Bomb hurts everything on screen; the points still count as kills.
  const copy = world.enemies.slice();
  for (const enemy of copy) {
    enemy.hp -= POWERUP.bombDamage;
    if (enemy.hp <= 0) killEnemy(world, events, enemy, true);
  }
  addPopup(events, world.player.x, world.player.y - 30, 'VOID BOMB!', '#f472b6', 22);
}

function collectPowerup(world, events, powerup) {
  const player = world.player;
  if (powerup.kind === 'spread') player.spreadT = POWERUP.spreadSeconds;
  else if (powerup.kind === 'rapid') player.rapidT = POWERUP.rapidSeconds;
  else if (powerup.kind === 'shield') player.shieldT = POWERUP.shieldSeconds;
  else if (powerup.kind === 'bomb') {
    applyBomb(world, events);
    return;
  }
  events.push({ type: EVENT_POWERUP, kind: powerup.kind, x: powerup.x, y: powerup.y });
  const label = { spread: 'SPREAD SHOT', rapid: 'RAPID FIRE', shield: 'SHIELD' }[powerup.kind];
  addPopup(events, player.x, player.y - 30, label, '#4ade80', 16);
}

function hurtPlayer(world, events, sourceX, sourceY) {
  const player = world.player;
  if (!player.alive || player.invulnT > 0 || player.dashT > 0) return;
  if (player.shieldT > 0) {
    player.shieldT = 0;
    player.invulnT = 1.2;
    events.push({ type: EVENT_PICKUP, x: player.x, y: player.y });
    addPopup(events, player.x, player.y - 30, 'SHIELD DOWN', '#60a5fa', 15);
    return;
  }
  player.lives -= 1;
  player.invulnT = PLAYER.invulnSeconds;
  world.combo = 0;
  world.comboT = 0;
  world.trauma = 1;
  world.hitStopT = Math.max(world.hitStopT, 0.09);
  events.push({ type: EVENT_PLAYER_HIT, x: player.x, y: player.y });
  // The swarm scatters a little on a hit, so the death is never a pile-on.
  for (const enemy of world.enemies) {
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const d = Math.hypot(dx, dy) || 1;
    enemy.x += (dx / d) * 26;
    enemy.y += (dy / d) * 26;
  }
  if (player.lives <= 0) {
    player.alive = false;
    world.over = true;
    events.push({ type: EVENT_GAME_OVER, score: world.score });
  } else {
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2 + 80;
    player.vx = 0;
    player.vy = 0;
    world.enemyBullets.length = 0;
  }
}

function startWave(world, events) {
  world.wave += 1;
  world.phase = 'fight';
  world.spawnQueue = waveComposition(world.wave, world.rng);
  world.spawnT = 0.4;
  const hasBoss = world.spawnQueue.includes('boss');
  events.push({ type: EVENT_WAVE_START, wave: world.wave, boss: hasBoss });
  if (hasBoss) events.push({ type: EVENT_BOSS_WARN, wave: world.wave });
}

function firePlayer(world, events, input) {
  const player = world.player;
  const interval = PLAYER.fireInterval * (player.rapidT > 0 ? 0.5 : 1);
  if (player.fireT > 0) return;
  player.fireT = interval;
  // Gentle aim assist: a bullet snaps onto the nearest ship within ~20° of
  // the aim and 500px away, LEADING it by its velocity over the bullet's
  // flight time. The mouse still decides the target; the assist only pays
  // for the bullet's travel time, so hits feel earned, not gifted.
  let aimAngle = player.angle;
  let bestDiff = 0.35;
  for (const enemy of world.enemies) {
    if (enemy.telegraphT > 0) continue;
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 500) continue;
    // Lead: where the ship will be when the bullet gets there.
    const flight = dist / PLAYER.bulletSpeed;
    const px = enemy.x + enemy.vx * flight - player.x;
    const py = enemy.y + enemy.vy * flight - player.y;
    let diff = Math.atan2(py, px) - player.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < bestDiff) {
      bestDiff = Math.abs(diff);
      aimAngle = Math.atan2(py, px);
    }
  }
  const angles = player.spreadT > 0 ? [-0.16, 0, 0.16] : [0];
  for (const offset of angles) {
    const a = aimAngle + offset;
    world.bullets.push({
      x: player.x + Math.cos(a) * (player.radius + 6),
      y: player.y + Math.sin(a) * (player.radius + 6),
      vx: Math.cos(a) * PLAYER.bulletSpeed,
      vy: Math.sin(a) * PLAYER.bulletSpeed,
      radius: PLAYER.bulletRadius,
      damage: PLAYER.bulletDamage,
    });
  }
  world.shotsFired += angles.length;
  events.push({ type: EVENT_SHOOT, x: player.x, y: player.y, angle: player.angle });
}

// One fixed step. `input` is {mx, my, fire, dashPressed, aimX, aimY}.
// Returns the events this step produced; the caller drains them.
export function stepWorld(world, dt, input) {
  const events = [];
  if (world.over) return events;
  world.time += dt;
  if (world.hitStopT > 0) {
    world.hitStopT -= dt;
    return events; // Hit-stop freezes the simulation (not the render).
  }
  const player = world.player;

  // --- wave flow ---
  if (world.phase === 'breather') {
    world.breatherT -= dt;
    if (world.breatherT <= 0) startWave(world, events);
  } else if (world.spawnQueue.length > 0) {
    world.spawnT -= dt;
    if (world.spawnT <= 0) {
      world.spawnT = Math.max(WAVE.spawnIntervalMin, WAVE.spawnIntervalBase - world.wave * WAVE.spawnIntervalPerWave);
      // From wave 2, ships arrive in pairs: the screen holds a swarm, and
      // the player reads groups, not a drip-feed of single ships.
      const group = world.wave >= 2 ? 2 : 1;
      for (let i = 0; i < group && world.spawnQueue.length > 0; i += 1) {
        const kind = world.spawnQueue.shift();
        const point = spawnPointAtEdge(world);
        const enemy = spawnEnemy(world, kind, point.x, point.y);
        if (kind === 'boss') world.boss = enemy;
      }
    }
  } else if (world.enemies.length === 0 && !world.boss) {
    world.wavesCleared += 1;
    const bonus = WAVE.clearBonusPerWave * world.wave;
    world.score += bonus;
    addPopup(events, player.x, player.y - 44, `WAVE ${world.wave} CLEAR +${bonus}`, '#4ade80', 18);
    events.push({ type: EVENT_WAVE_CLEAR, wave: world.wave, bonus });
    // One extra life every third cleared wave, capped at 4: the reward for
    // surviving, not a life per wave (that would make death meaningless).
    if (world.wave % 3 === 0 && player.lives < PLAYER.lives + 1) {
      player.lives += 1;
      addPopup(events, player.x, player.y - 66, 'EXTRA LIFE +1', '#4ade80', 16);
    }
    world.phase = 'breather';
    world.breatherT = WAVE.breatherSeconds;
  }

  // --- combo decay ---
  if (world.comboT > 0) {
    world.comboT -= dt;
    if (world.comboT <= 0) world.combo = 0;
  }

  // --- player ---
  if (player.alive) {
    const mx = input.mx || 0;
    const my = input.my || 0;
    player.angle = Math.atan2(input.aimY - player.y, input.aimX - player.x);
    if (player.dashCd > 0) player.dashCd -= dt;
    if (player.invulnT > 0) player.invulnT -= dt;
    if (player.shieldT > 0) player.shieldT -= dt;
    if (player.spreadT > 0) player.spreadT -= dt;
    if (player.rapidT > 0) player.rapidT -= dt;
    if (player.fireT > 0) player.fireT -= dt;
    if (input.dashPressed && player.dashCd <= 0 && player.dashT <= 0) {
      player.dashT = PLAYER.dashSeconds;
      player.dashCd = PLAYER.dashCooldown;
      const dx = Math.cos(player.angle);
      const dy = Math.sin(player.angle);
      player.vx = dx * PLAYER.dashSpeed;
      player.vy = dy * PLAYER.dashSpeed;
      events.push({ type: EVENT_DASH, x: player.x, y: player.y });
    }
    if (player.dashT > 0) {
      player.dashT -= dt;
    } else {
      player.vx += mx * PLAYER.accel * dt;
      player.vy += my * PLAYER.accel * dt;
      const damp = Math.exp(-PLAYER.friction * dt);
      player.vx *= damp;
      player.vy *= damp;
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > PLAYER.speed) {
        player.vx = (player.vx / speed) * PLAYER.speed;
        player.vy = (player.vy / speed) * PLAYER.speed;
      }
    }
    player.x = clamp(player.x + player.vx * dt, player.radius, FIELD.width - player.radius);
    player.y = clamp(player.y + player.vy * dt, player.radius, FIELD.height - player.radius);
    player.thrust = Math.min(1, Math.hypot(mx, my));
    if (input.fire) firePlayer(world, events, input);
  }

  // --- enemies ---
  for (const enemy of world.enemies.slice()) {
    const action = updateEnemy(world, enemy, dt);
    if (action === 'shoot') {
      const a = Math.atan2(player.y - enemy.y, player.x - enemy.x);
      world.enemyBullets.push({
        x: enemy.x + Math.cos(a) * (enemy.radius + 4),
        y: enemy.y + Math.sin(a) * (enemy.radius + 4),
        vx: Math.cos(a) * GUNNER.bulletSpeed,
        vy: Math.sin(a) * GUNNER.bulletSpeed,
        radius: GUNNER.bulletRadius,
      });
    } else if (action === 'burst' && player.alive) {
      for (let i = 0; i < BOSS.burstCount; i += 1) {
        const a = (i / BOSS.burstCount) * Math.PI * 2 + world.time;
        world.enemyBullets.push({
          x: enemy.x + Math.cos(a) * (enemy.radius + 4),
          y: enemy.y + Math.sin(a) * (enemy.radius + 4),
          vx: Math.cos(a) * BOSS.bulletSpeed,
          vy: Math.sin(a) * BOSS.bulletSpeed,
          radius: 6,
        });
      }
    }
  }

  // --- player bullets ---
  for (const bullet of world.bullets.slice()) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (bullet.x < -20 || bullet.x > FIELD.width + 20 || bullet.y < -20 || bullet.y > FIELD.height + 20) {
      world.bullets.splice(world.bullets.indexOf(bullet), 1);
      continue;
    }
    for (const enemy of world.enemies.slice()) {
      if (enemy.telegraphT > 0) continue;
      const rr = enemy.radius + bullet.radius;
      if (distanceSq(bullet.x, bullet.y, enemy.x, enemy.y) < rr * rr) {
        world.bullets.splice(world.bullets.indexOf(bullet), 1);
        world.shotsHit += 1;
        enemy.hp -= bullet.damage;
        enemy.flashT = 0.08;
        if (enemy.hp <= 0) killEnemy(world, events, enemy, true);
        break;
      }
    }
  }

  // --- enemy bullets ---
  for (const bullet of world.enemyBullets.slice()) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (bullet.x < -20 || bullet.x > FIELD.width + 20 || bullet.y < -20 || bullet.y > FIELD.height + 20) {
      world.enemyBullets.splice(world.enemyBullets.indexOf(bullet), 1);
      continue;
    }
    if (player.alive) {
      const rr = player.radius + bullet.radius - 2;
      if (distanceSq(bullet.x, bullet.y, player.x, player.y) < rr * rr) {
        world.enemyBullets.splice(world.enemyBullets.indexOf(bullet), 1);
        hurtPlayer(world, events, bullet.x, bullet.y);
      }
    }
  }

  // --- contact damage ---
  if (player.alive && player.invulnT <= 0 && player.dashT <= 0) {
    for (const enemy of world.enemies) {
      if (enemy.telegraphT > 0) continue;
      const rr = enemy.radius + player.radius - 4;
      if (distanceSq(enemy.x, enemy.y, player.x, player.y) < rr * rr) {
        hurtPlayer(world, events, enemy.x, enemy.y);
        break;
      }
    }
  }

  // --- powerups ---
  for (const powerup of world.powerups.slice()) {
    powerup.life -= dt;
    powerup.bob += dt * 3;
    if (powerup.life <= 0) {
      world.powerups.splice(world.powerups.indexOf(powerup), 1);
      continue;
    }
    if (player.alive) {
      const d2 = distanceSq(powerup.x, powerup.y, player.x, player.y);
      if (d2 < POWERUP.magnetRadius * POWERUP.magnetRadius) {
        const d = Math.sqrt(d2) || 1;
        powerup.x += ((player.x - powerup.x) / d) * 260 * dt;
        powerup.y += ((player.y - powerup.y) / d) * 260 * dt;
      } else {
        powerup.y += powerup.vy * dt;
      }
      if (d2 < POWERUP.collectRadius * POWERUP.collectRadius) {
        world.powerups.splice(world.powerups.indexOf(powerup), 1);
        collectPowerup(world, events, powerup);
      }
    } else {
      powerup.y += powerup.vy * dt;
    }
    if (powerup.y > FIELD.height + 20) world.powerups.splice(world.powerups.indexOf(powerup), 1);
  }

  if (world.trauma > 0) world.trauma = Math.max(0, world.trauma - 1.4 * dt);
  return events;
}

export function accuracy(world) {
  return world.shotsFired === 0 ? 0 : world.shotsHit / world.shotsFired;
}

export { STEP };
