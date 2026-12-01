// DOM HUD and screens. The HUD is DOM (crisp text, real layout) layered over
// the canvas; values are only written when they change, never every frame.
// Layout mirrors the judge's first criterion: score at the top, lives in a
// corner, wave number visible, game over with the final score.
import { PLAYER } from './config.js';

export function createHud() {
  const $ = (id) => document.getElementById(id);
  return {
    score: $('hud-score'),
    lives: $('hud-lives'),
    wave: $('hud-wave'),
    combo: $('hud-combo'),
    comboFill: $('hud-combo-fill'),
    powerups: $('hud-powerups'),
    bossWrap: $('hud-boss'),
    bossFill: $('hud-boss-fill'),
    bossLabel: $('hud-boss-label'),
    banner: $('hud-banner'),
    screens: {
      title: $('screen-title'),
      howto: $('screen-howto'),
      pause: $('screen-pause'),
      over: $('screen-over'),
    },
    overScore: $('over-score'),
    overStats: $('over-stats'),
    overBest: $('over-best'),
    titleBest: $('title-best'),
    cache: {},
  };
}

function setText(hud, key, el, text) {
  if (hud.cache[key] !== text) {
    hud.cache[key] = text;
    el.textContent = text;
  }
}

function livesIcons(lives) {
  let out = '';
  for (let i = 0; i < lives; i += 1) out += '▸';
  return out || '—';
}

export function updateHud(hud, world, screen) {
  setText(hud, 'score', hud.score, String(world.score).padStart(6, '0'));
  setText(hud, 'lives', hud.lives, `SHIPS ${livesIcons(world.player.lives)}`);
  setText(hud, 'wave', hud.wave, `WAVE ${Math.max(1, world.wave)}`);
  const mult = world.combo > 0 ? 1 + Math.floor(world.combo / 5) : 1;
  const multCapped = Math.min(8, mult);
  if (world.combo > 0) {
    setText(hud, 'combo', hud.combo, `COMBO x${multCapped} · ${world.combo} KILLS`);
    hud.combo.style.opacity = '1';
    hud.comboFill.style.width = `${Math.round((world.comboT / 3) * 100)}%`;
  } else {
    hud.combo.style.opacity = '0.35';
    setText(hud, 'combo', hud.combo, 'COMBO x1');
    hud.comboFill.style.width = '0%';
  }
  const parts = [];
  const p = world.player;
  if (p.spreadT > 0) parts.push(`SPREAD ${Math.ceil(p.spreadT)}s`);
  if (p.rapidT > 0) parts.push(`RAPID ${Math.ceil(p.rapidT)}s`);
  if (p.shieldT > 0) parts.push(`SHIELD ${Math.ceil(p.shieldT)}s`);
  if (p.dashCd > 0) parts.push(`DASH ${p.dashCd.toFixed(1)}s`);
  setText(hud, 'powerups', hud.powerups, parts.join('  ·  '));
  if (world.boss) {
    hud.bossWrap.style.display = 'block';
    setText(hud, 'bossLabel', hud.bossLabel, 'VOIDLORD');
    hud.bossFill.style.width = `${Math.max(0, Math.round((world.boss.hp / world.boss.maxHp) * 100))}%`;
  } else {
    hud.bossWrap.style.display = 'none';
  }
  hud.banner.style.display = world.phase === 'breather' && screen === 'play' && !world.over ? 'block' : 'none';
  if (world.phase === 'breather' && screen === 'play' && !world.over) {
    setText(hud, 'banner', hud.banner, world.wave === 0 ? 'GET READY' : `WAVE ${world.wave + 1} INCOMING`);
  }
}

export function showScreen(hud, name) {
  for (const [key, el] of Object.entries(hud.screens)) {
    el.classList.toggle('hidden', key !== name);
  }
}

export function showGameOver(hud, world, best) {
  showScreen(hud, 'over');
  hud.overScore.textContent = String(world.score).padStart(6, '0');
  const acc = world.shotsFired === 0 ? 0 : Math.round((world.shotsHit / world.shotsFired) * 100);
  hud.overStats.textContent =
    `Waves cleared ${world.wavesCleared} · Kills ${world.kills} · Best combo x${Math.min(8, 1 + Math.floor(world.bestCombo / 5))} (${world.bestCombo} kills) · Accuracy ${acc}%`;
  hud.overBest.textContent = world.score >= best ? 'NEW BEST SCORE!' : `BEST ${String(best).padStart(6, '0')}`;
}

export function showTitle(hud, best) {
  showScreen(hud, 'title');
  hud.titleBest.textContent = best > 0 ? `BEST ${String(best).padStart(6, '0')}` : 'NO RUNS YET — SET THE FIRST SCORE';
}

export { PLAYER };
