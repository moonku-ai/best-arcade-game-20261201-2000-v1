// NEON VOID — every tunable number lives here. Balance changes happen in this
// file only, so a playtest finding is a one-line fix, never a hunt through systems.
export const FIELD = { width: 960, height: 640 };

export const STEP = 1 / 60;

export const PLAYER = {
  radius: 14,
  speed: 320,
  accel: 2600,
  friction: 6.0,
  fireInterval: 0.125,
  bulletSpeed: 780,
  bulletRadius: 4,
  bulletDamage: 1,
  lives: 3,
  invulnSeconds: 2.0,
  dashCooldown: 2.4,
  dashSeconds: 0.16,
  dashSpeed: 920,
  // A kill closer than this pays the DANGER BONUS (double points): the scoring
  // system pays for risk, so hugging the swarm is the way to a big score.
  dangerRadius: 150,
};

export const COMBO = {
  // One combo step every 5 chained kills, capped at x8; the chain dies if no
  // kill lands inside the window.
  killsPerStep: 5,
  maxMultiplier: 8,
  windowSeconds: 3.0,
};

export const POWERUP = {
  dropChance: 0.14,
  fallSpeed: 55,
  magnetRadius: 110,
  collectRadius: 26,
  lifeSeconds: 10,
  spreadSeconds: 12,
  rapidSeconds: 10,
  shieldSeconds: 15,
  bombDamage: 5,
};

// Enemy table: name, hit points, base speed, score, radius, first wave, weight.
export const ENEMIES = {
  drifter: { hp: 1, speed: 128, score: 100, radius: 16, wave: 1, weight: 10 },
  weaver: { hp: 2, speed: 178, score: 150, radius: 14, wave: 2, weight: 7 },
  splitter: { hp: 3, speed: 88, score: 200, radius: 22, wave: 3, weight: 5 },
  gunner: { hp: 2, speed: 140, score: 250, radius: 15, wave: 4, weight: 6 },
  mini: { hp: 1, speed: 228, score: 50, radius: 9, wave: 3, weight: 0 },
  boss: { hp: 60, speed: 55, score: 2000, radius: 46, wave: 5, weight: 0 },
};

export const WAVE = {
  // Wave n fields 8 + 4n ships; a boss wave (every 5th) adds the VOIDLORD on top.
  // Spawn intervals are tight on purpose: several ships are on screen at once,
  // so the fight always reads as a swarm, never as one ship at a time.
  baseCount: 8,
  perWave: 4,
  spawnIntervalBase: 0.9,
  spawnIntervalPerWave: 0.05,
  spawnIntervalMin: 0.3,
  telegraphSeconds: 0.6,
  clearBonusPerWave: 500,
  breatherSeconds: 3.0,
  // Enemy speed grows 4% a wave, capped so late waves stay dodgeable.
  speedGrowth: 0.05,
  speedCap: 2.0,
};

export const GUNNER = {
  preferredRange: 260,
  fireInterval: 1.9,
  bulletSpeed: 225,
  bulletRadius: 5,
};

export const BOSS = {
  hpPerWave: 5,
  burstInterval: 2.6,
  burstCount: 10,
  bulletSpeed: 190,
  chargeInterval: 7.0,
  chargeSpeed: 420,
};

export const JUICE = {
  particleCap: 420,
  popupCap: 24,
  traumaDecay: 1.4,
  maxShake: 13,
};

export const PALETTE = {
  void: '#070b18',
  grid: 'rgba(56, 120, 255, 0.10)',
  player: '#22d3ee',
  playerCore: '#ecfeff',
  bullet: '#fde047',
  enemyBullet: '#fb7185',
  drifter: '#f43f5e',
  weaver: '#38bdf8',
  splitter: '#fb923c',
  mini: '#fdba74',
  gunner: '#a78bfa',
  boss: '#e879f9',
  powerSpread: '#4ade80',
  powerRapid: '#facc15',
  powerShield: '#60a5fa',
  powerBomb: '#f472b6',
  text: '#e2e8f0',
  dim: '#94a3b8',
  danger: '#fb7185',
  gold: '#fbbf24',
};
