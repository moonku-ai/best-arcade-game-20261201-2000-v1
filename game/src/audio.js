// All sound is synthesised at runtime with the Web Audio API: no audio files,
// no network, nothing to download. The context is created lazily on the first
// user gesture (browsers block autoplay) and every voice is enveloped so no
// oscillator ever clicks on start or stop.
export function createAudio() {
  return {
    ctx: null,
    master: null,
    sfxBus: null,
    musicBus: null,
    muted: false,
    musicOn: false,
    musicTimer: 0,
    musicStep: 0,
    intensity: 0, // 0 calm .. 1 frantic; set from the wave number
    noiseBuffer: null,
  };
}

export function ensureAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') void audio.ctx.resume();
    return;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio.ctx = new Ctx();
  audio.master = audio.ctx.createGain();
  audio.master.gain.value = 0.5;
  audio.master.connect(audio.ctx.destination);
  audio.sfxBus = audio.ctx.createGain();
  audio.sfxBus.gain.value = 0.9;
  audio.sfxBus.connect(audio.master);
  audio.musicBus = audio.ctx.createGain();
  audio.musicBus.gain.value = 0.32;
  audio.musicBus.connect(audio.master);
  const len = audio.ctx.sampleRate;
  audio.noiseBuffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const data = audio.noiseBuffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}

function tone(audio, { type = 'square', from = 440, to = null, seconds = 0.12, volume = 0.2, when = 0, bus = null }) {
  if (!audio.ctx || audio.muted) return;
  const t0 = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + seconds);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(gain);
  gain.connect(bus || audio.sfxBus);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

function noise(audio, { seconds = 0.2, volume = 0.25, filterFrom = 4000, filterTo = 300, when = 0 }) {
  if (!audio.ctx || audio.muted) return;
  const t0 = audio.ctx.currentTime + when;
  const src = audio.ctx.createBufferSource();
  src.buffer = audio.noiseBuffer;
  src.loop = true;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFrom, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterTo), t0 + seconds);
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.sfxBus);
  src.start(t0);
  src.stop(t0 + seconds + 0.02);
}

// One named sound per meaningful action; repeated sounds vary ±5% in pitch so
// rapid fire never turns into a machine-gun drone.
export const SFX = {
  shoot(audio) {
    const jitter = 1 + (Math.random() - 0.5) * 0.1;
    tone(audio, { type: 'square', from: 880 * jitter, to: 220, seconds: 0.09, volume: 0.10 });
  },
  enemyDie(audio, big) {
    noise(audio, { seconds: big ? 0.45 : 0.22, volume: big ? 0.4 : 0.22, filterFrom: 3200, filterTo: 180 });
    tone(audio, { type: 'sawtooth', from: big ? 220 : 320, to: 40, seconds: big ? 0.35 : 0.18, volume: 0.16 });
  },
  playerHit(audio) {
    noise(audio, { seconds: 0.35, volume: 0.4, filterFrom: 5000, filterTo: 120 });
    tone(audio, { type: 'sawtooth', from: 160, to: 30, seconds: 0.4, volume: 0.3 });
  },
  pickup(audio) {
    tone(audio, { type: 'sine', from: 660, seconds: 0.09, volume: 0.2 });
    tone(audio, { type: 'sine', from: 990, seconds: 0.12, volume: 0.2, when: 0.07 });
  },
  powerup(audio) {
    [523, 659, 784, 1047].forEach((f, i) => tone(audio, { type: 'triangle', from: f, seconds: 0.14, volume: 0.2, when: i * 0.06 }));
  },
  waveClear(audio) {
    [392, 523, 659, 784].forEach((f, i) => tone(audio, { type: 'triangle', from: f, seconds: 0.16, volume: 0.2, when: i * 0.09 }));
  },
  waveStart(audio) {
    tone(audio, { type: 'sawtooth', from: 110, to: 440, seconds: 0.3, volume: 0.14 });
  },
  dash(audio) {
    noise(audio, { seconds: 0.14, volume: 0.14, filterFrom: 2400, filterTo: 900 });
  },
  gameOver(audio) {
    [392, 330, 262, 196].forEach((f, i) => tone(audio, { type: 'triangle', from: f, seconds: 0.3, volume: 0.22, when: i * 0.16 }));
  },
  bossWarn(audio) {
    tone(audio, { type: 'sawtooth', from: 55, to: 55, seconds: 0.5, volume: 0.25 });
    tone(audio, { type: 'sawtooth', from: 82, to: 82, seconds: 0.5, volume: 0.2, when: 0.12 });
  },
  click(audio) {
    tone(audio, { type: 'sine', from: 1200, to: 900, seconds: 0.05, volume: 0.14 });
  },
};

// Adaptive music: a 16-step bass + arpeggio sequencer in A minor, scheduled
// ahead from ctx.currentTime (never setInterval). Higher intensity adds the
// off-beat hats and a faster arp; the mix stays below the SFX bus.
const BASS = [55, 0, 55, 0, 65.41, 0, 55, 0, 49, 0, 49, 0, 58.27, 0, 73.42, 0];
const ARP = [220, 261.63, 329.63, 440, 329.63, 261.63, 220, 261.63, 196, 246.94, 293.66, 392, 293.66, 246.94, 196, 246.94];

export function startMusic(audio) {
  if (!audio.ctx || audio.musicOn) return;
  audio.musicOn = true;
  audio.musicStep = 0;
  audio.musicTimer = audio.ctx.currentTime + 0.05;
}

export function stopMusic(audio) {
  audio.musicOn = false;
}

export function pumpMusic(audio) {
  if (!audio.ctx || !audio.musicOn || audio.muted) return;
  const stepDur = 60 / 132 / 2; // 132 BPM eighth notes
  while (audio.musicTimer < audio.ctx.currentTime + 0.25) {
    const step = audio.musicStep % 16;
    const when = audio.musicTimer - audio.ctx.currentTime;
    const bass = BASS[step];
    if (bass) tone(audio, { type: 'triangle', from: bass, seconds: stepDur * 0.9, volume: 0.5, when, bus: audio.musicBus });
    if (audio.intensity > 0.35 || step % 4 === 0) {
      const note = ARP[step] * (audio.intensity > 0.7 ? 2 : 1);
      tone(audio, { type: 'square', from: note, seconds: stepDur * 0.5, volume: 0.07, when, bus: audio.musicBus });
    }
    if (audio.intensity > 0.6 && step % 2 === 1) {
      noise(audio, { seconds: 0.03, volume: 0.05, filterFrom: 8000, filterTo: 6000, when });
    }
    audio.musicStep += 1;
    audio.musicTimer += stepDur;
  }
}
