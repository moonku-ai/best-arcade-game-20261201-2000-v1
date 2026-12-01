// NEON VOID — entrypoint (Node 22, standard library only).
// The game lives in game/: plain static files a desktop browser loads offline
// (game/index.html plus its ES modules, no library, no network request).
// This program hands the entry in: it copies game/ and screenshots/ from beside
// this file to /output and writes /output/dossier.json, the summary the judge
// reads, with the vendored make.fun library (vendor/makefun-game.ts, the kit's
// copy, unchanged).
// The game itself is a neon arena shooter: the player ship holds the void
// against escalating waves of five enemy kinds plus a VOIDLORD boss every
// fifth wave, chaining kills into a combo multiplier up to x8 and earning a
// DANGER BONUS for kills scored up close, with spread/rapid/shield/bomb
// power-ups, dash invulnerability, three ships and a persistent best score.
// Screenshots (4 JPEGs, the first by name is the cover) are real renders of
// the game's own code, staged by game/src/shots.js and taken by
// tests/playtest.mjs in a real browser.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// others refuse an entry the scorer would refuse (more than 4 screenshots or
// one over 256 KiB; more than 993 files in game/ or 48 MiB of game files in
// all, or a path under game/ over 1000 bytes: game/ counts beside /output's
// own 1000-entry cap, its screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; list every one, each with the
  // path and the cap it is over, and exit 1. The grader keeps a run's output
  // from you, so a local run (above) is where you read this before you submit.
  console.error(localRefusals(out));
  process.exitCode = 1;
}

// ---- local refusal report (diagnostics only; the gate is buildDossier) ----

// Walk a directory tree and return every file path relative to it.
function walkTree(dir: string, rel = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) found.push(...walkTree(dir, path));
    else if (entry.isFile()) found.push(path);
    else found.push(`SYMLINK:${path}`);
  }
  return found;
}

function localRefusals(outDir: string): string {
  const lines: string[] = [];
  const gameFiles = walkTree(join(outDir, 'game'));
  let gameBytes = 0;
  for (const path of gameFiles) {
    if (path.startsWith('SYMLINK:')) {
      lines.push(`dossier: game/${path.slice(8)} is a symbolic link or special file`);
      continue;
    }
    gameBytes += statSync(join(outDir, 'game', path)).size;
    if (Buffer.byteLength(path) > 1000) lines.push(`dossier cap: game/${path} is a path over 1000 bytes`);
  }
  if (gameFiles.length > 993) lines.push(`dossier cap: game/ has ${gameFiles.length} files and directories (max 993)`);
  if (gameBytes > 50331648) lines.push(`dossier cap: game/ is ${gameBytes} bytes (max 50331648)`);
  const indexPath = join(outDir, 'game', 'index.html');
  if (!existsSync(indexPath)) lines.push('dossier: game/index.html is missing');
  else if (statSync(indexPath).size > 1048576) lines.push('dossier cap: game/index.html is over 1 MiB');
  const shots = existsSync(join(outDir, 'screenshots'))
    ? readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.'))
    : [];
  if (shots.length < 3 || shots.length > 4) lines.push(`dossier cap: screenshots/ holds ${shots.length} images (need 3-4)`);
  for (const name of shots) {
    const bytes = statSync(join(outDir, 'screenshots', name)).size;
    if (bytes > 262144) lines.push(`dossier cap: screenshots/${name} is ${bytes} bytes (max 262144)`);
    const head = readFileSync(join(outDir, 'screenshots', name)).subarray(0, 8);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8;
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    if (!isJpeg && !isPng) lines.push(`dossier: screenshots/${name} is not a JPEG or PNG`);
  }
  return lines.length > 0 ? lines.join('\n') : 'dossier: no local refusal found (buildDossier disagreed — see its error)';
}
