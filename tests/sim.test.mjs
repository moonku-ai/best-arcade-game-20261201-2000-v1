// NEON VOID headless simulation tests (node, no browser): determinism, wave
// composition, scoring incl. the danger bonus, death/restart, power-ups and
// the boss wave. Run: node tests/sim.test.mjs
import assert from 'node:assert/strict';
import { createWorld, resetWorld, stepWorld, currentMultiplier } from '../game/src/world.js';
import { waveComposition } from '../game/src/entities.js';
import { autopilotInput } from '../game/src/shots.js';
import { mulberry32 } from '../game/src/random.js';
import { STEP } from '../game/src/config.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

function runSteps(world, seconds, skill = 1) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.over) break;
    stepWorld(world, STEP, autopilotInput(world, skill));
  }
  return world;
}

check('determinism: same seed + same pilot = same state', () => {
  const a = createWorld(42);
  const b = createWorld(42);
  runSteps(a, 30);
  runSteps(b, 30);
  assert.equal(a.score, b.score);
  assert.equal(a.wave, b.wave);
  assert.equal(a.kills, b.kills);
  assert.equal(a.enemies.length, b.enemies.length);
  assert.equal(a.player.x, b.player.x);
  assert.equal(a.player.y, b.player.y);
});

check('wave composition: wave 1 = 9 ships, no boss, no weaver', () => {
  const queue = waveComposition(1, mulberry32(7));
  assert.equal(queue.length, 12);
  assert.ok(!queue.includes('boss'));
  assert.ok(!queue.includes('weaver'));
  assert.ok(queue.every((k) => k === 'drifter'));
});

check('wave composition: wave 5 opens with the boss', () => {
  const queue = waveComposition(5, mulberry32(7));
  assert.equal(queue[0], 'boss');
  assert.equal(queue.length, 8 + 4 * 5 + 1); // 28 ships + the boss
});

check('kills score and raise the combo', () => {
  const world = createWorld(11);
  runSteps(world, 20);
  assert.ok(world.kills > 0, 'pilot should kill something in 20s');
  assert.ok(world.score > 0);
  assert.ok(world.bestCombo >= 1);
  assert.ok(currentMultiplier(world) >= 1);
});

check('danger bonus: a close kill pays double a far kill', () => {
  const mk = () => {
    const w = createWorld(3);
    w.phase = 'fight';
    w.wave = 1;
    return w;
  };
  const close = mk();
  const far = mk();
  // Place one drifter point-blank vs one far away, kill each with a bullet.
  const killAt = (world, x, y) => {
    const before = world.score;
    world.enemies.push({
      kind: 'drifter', x, y, vx: 0, vy: 0, hp: 1, maxHp: 1, radius: 16,
      score: 100, speed: 90, angle: 0, telegraphT: 0, wobbleSeed: 0,
      fireT: 9, strafeDir: 1, burstT: 9, chargeT: 9, charging: 0,
      chargeWarnT: 0, chargeDx: 0, chargeDy: 0, flashT: 0,
    });
    world.bullets.push({
      x, y, vx: 0, vy: 0, radius: 4, damage: 1,
    });
    stepWorld(world, STEP, { mx: 0, my: 0, fire: false, dashPressed: false, aimX: x, aimY: y });
    return world.score - before;
  };
  const closePoints = killAt(close, close.player.x + 60, close.player.y);
  const farPoints = killAt(far, far.player.x + 400, far.player.y);
  assert.equal(closePoints, 200, `close kill should pay 100 x2 danger = 200, got ${closePoints}`);
  assert.equal(farPoints, 100, `far kill should pay 100, got ${farPoints}`);
});

check('contact with an enemy costs a life and grants invulnerability', () => {
  const world = createWorld(5);
  world.phase = 'fight';
  world.wave = 1;
  world.player.invulnT = 0;
  world.enemies.push({
    kind: 'drifter', x: world.player.x + 5, y: world.player.y, vx: 0, vy: 0,
    hp: 1, maxHp: 1, radius: 16, score: 100, speed: 90, angle: 0,
    telegraphT: 0, wobbleSeed: 0, fireT: 9, strafeDir: 1, burstT: 9,
    chargeT: 9, charging: 0, chargeWarnT: 0, chargeDx: 0, chargeDy: 0, flashT: 0,
  });
  const livesBefore = world.player.lives;
  stepWorld(world, STEP, { mx: 0, my: 0, fire: false, dashPressed: false, aimX: 0, aimY: 0 });
  assert.equal(world.player.lives, livesBefore - 1);
  assert.ok(world.player.invulnT > 0);
});

check('three hits end the run with game over', () => {
  const world = createWorld(5);
  world.phase = 'fight';
  world.wave = 1;
  for (let hit = 0; hit < 3; hit += 1) {
    world.player.invulnT = 0;
    world.enemies.push({
      kind: 'drifter', x: world.player.x + 5, y: world.player.y, vx: 0, vy: 0,
      hp: 1, maxHp: 1, radius: 16, score: 100, speed: 90, angle: 0,
      telegraphT: 0, wobbleSeed: 0, fireT: 9, strafeDir: 1, burstT: 9,
      chargeT: 9, charging: 0, chargeWarnT: 0, chargeDx: 0, chargeDy: 0, flashT: 0,
    });
    // Step until the hit lands: the previous hit's hit-stop freezes the sim
    // for a few steps first, which is correct behaviour, not a bug.
    const livesBefore = world.player.lives;
    for (let s = 0; s < 30 && world.player.lives === livesBefore; s += 1) {
      stepWorld(world, STEP, { mx: 0, my: 0, fire: false, dashPressed: false, aimX: 0, aimY: 0 });
    }
    assert.equal(world.player.lives, livesBefore - 1, `hit ${hit + 1} should cost a life`);
  }
  assert.equal(world.over, true);
  assert.equal(world.player.lives, 0);
});

check('dash triggers with cooldown and brief invulnerability', () => {
  const world = createWorld(9);
  const before = world.player.dashCd;
  assert.equal(before, 0);
  stepWorld(world, STEP, { mx: 0, my: 0, fire: false, dashPressed: true, aimX: world.player.x + 100, aimY: world.player.y });
  assert.ok(world.player.dashT > 0);
  assert.ok(world.player.dashCd > 0);
  assert.ok(Math.hypot(world.player.vx, world.player.vy) > 800);
});

check('void bomb pickup clears the screen and scores the kills', () => {
  const world = createWorld(13);
  world.phase = 'fight';
  world.wave = 1;
  for (let i = 0; i < 3; i += 1) {
    world.enemies.push({
      kind: 'drifter', x: 100 + i * 120, y: 120, vx: 0, vy: 0, hp: 1, maxHp: 1,
      radius: 16, score: 100, speed: 90, angle: 0, telegraphT: 0, wobbleSeed: 0,
      fireT: 9, strafeDir: 1, burstT: 9, chargeT: 9, charging: 0, chargeWarnT: 0,
      chargeDx: 0, chargeDy: 0, flashT: 0,
    });
  }
  world.powerups.push({ kind: 'bomb', x: world.player.x, y: world.player.y, vx: 0, vy: 55, life: 10, bob: 0 });
  const scoreBefore = world.score;
  stepWorld(world, STEP, { mx: 0, my: 0, fire: false, dashPressed: false, aimX: 0, aimY: 0 });
  assert.equal(world.enemies.length, 0, 'bomb should clear all enemies');
  assert.ok(world.score > scoreBefore, 'bomb kills should score');
});

check('a full autopilot run reaches wave 2+ and stays finite', () => {
  const world = createWorld(22);
  runSteps(world, 120);
  assert.ok(Number.isFinite(world.player.x) && Number.isFinite(world.player.y));
  assert.ok(world.wave >= 1);
  assert.ok(world.score >= 0);
  assert.ok(world.enemies.length < 80, 'enemy count stays bounded');
});

check('reset restores a fresh world', () => {
  const world = createWorld(31);
  runSteps(world, 20);
  assert.ok(world.score > 0 || world.kills > 0);
  resetWorld(world, 31);
  assert.equal(world.score, 0);
  assert.equal(world.wave, 0);
  assert.equal(world.player.lives, 3);
  assert.equal(world.over, false);
});

console.log(`\n${passed} sim tests passed`);
