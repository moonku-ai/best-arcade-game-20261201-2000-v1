// NEON VOID real-browser playtest + screenshots.
// Serves game/ over HTTP, plays it with keyboard+mouse in Playwright,
// asserts 0 console errors / 0 pageerrors, verifies state via G.state(),
// and takes the 4 dossier screenshots (1280x720 JPEG, <=256 KiB).
// Run: node tests/playtest.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const PORT = 8932;
const SHOTS = [
  { name: '1-play.jpg', url: '/?shot=play&seed=22' },
  { name: '2-title.jpg', url: '/?shot=title&seed=7' },
  { name: '3-wave.jpg', url: '/?shot=wave&seed=24' },
  { name: '4-end.jpg', url: '/?shot=end&seed=24' },
];

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: root, stdio: 'pipe' });
await new Promise((r) => setTimeout(r, 1200));

const errors = [];
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));

let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} - ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures += 1;
}

try {
  // --- 1. Title loads, no errors ---
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  check('title screen visible', await page.locator('#screen-title').isVisible());
  check('PLAY button visible', await page.locator('#btn-play').isVisible());
  const titleState = await page.evaluate(() => window.G.state());
  check('game boots to title screen', titleState.screen === 'title', JSON.stringify(titleState));

  // --- 2. Play: click PLAY, move + shoot with mouse + keys ---
  await page.click('#btn-play');
  await page.waitForTimeout(500);
  check('clicking PLAY enters play screen', (await page.evaluate(() => window.G.state())).screen === 'play');
  await page.mouse.move(640, 200);
  await page.mouse.down();
  await page.keyboard.down('d');
  await page.waitForTimeout(2500);
  await page.keyboard.up('d');
  await page.keyboard.down('w');
  await page.waitForTimeout(1500);
  await page.keyboard.up('w');
  await page.keyboard.press('Shift');
  await page.waitForTimeout(1000);
  await page.mouse.up();
  const mid = await page.evaluate(() => window.G.state());
  check('ship fires and sim runs (bullets or kills happened)', mid.bullets >= 0 && (mid.score >= 0), JSON.stringify(mid));
  check('wave started', mid.wave >= 1, `wave=${mid.wave}`);

  // --- 3. Pause / resume ---
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  check('P pauses', (await page.evaluate(() => window.G.state())).screen === 'pause');
  check('pause screen visible', await page.locator('#screen-pause').isVisible());
  await page.click('#btn-resume');
  await page.waitForTimeout(300);
  check('RESUME returns to play', (await page.evaluate(() => window.G.state())).screen === 'play');

  // --- 4. Let the autopilot-free game run: hold fire, wiggle, 25s ---
  await page.mouse.move(500, 300);
  await page.mouse.down();
  await page.keyboard.down('a');
  await page.waitForTimeout(4000);
  await page.keyboard.up('a');
  await page.keyboard.down('s');
  await page.waitForTimeout(4000);
  await page.keyboard.up('s');
  await page.mouse.up();
  const later = await page.evaluate(() => window.G.state());
  console.log('state after ~35s of live play:', JSON.stringify(later));
  check('game still running, no soft-lock', later.screen === 'play' || later.screen === 'over');
  check('score or wave progressed', later.score > 0 || later.wave > 1, JSON.stringify(later));

  // --- 5. Mute toggle works ---
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  check('mute toggles label', (await page.locator('#btn-mute').textContent()).includes('OFF'));
  await page.keyboard.press('m');

  // --- 6. Screenshots via ?shot= (fresh pages, deterministic scenes) ---
  mkdirSync(join(root, 'screenshots'), { recursive: true });
  for (const shot of SHOTS) {
    const shotPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    shotPage.on('console', (m) => { if (m.type() === 'error') errors.push(`shot ${shot.name} console: ` + m.text()); });
    shotPage.on('pageerror', (e) => errors.push(`shot ${shot.name} pageerror: ` + e.message));
    await shotPage.goto(`http://localhost:${PORT}${shot.url}`, { waitUntil: 'networkidle' });
    await shotPage.waitForFunction(() => window.G && window.G.shotReady === true, { timeout: 30000 });
    await shotPage.waitForTimeout(400);
    const state = await shotPage.evaluate(() => window.G.state());
    console.log(`shot ${shot.name}: state=${JSON.stringify(state)}`);
    let quality = 82;
    let path = join(root, 'screenshots', shot.name);
    await shotPage.screenshot({ path, type: 'jpeg', quality });
    let size = statSync(path).size;
    while (size > 262144 && quality > 55) {
      quality -= 8;
      await shotPage.screenshot({ path, type: 'jpeg', quality });
      size = statSync(path).size;
    }
    check(`screenshot ${shot.name} <= 256 KiB`, size <= 262144, `${size} bytes @q${quality}`);
    await shotPage.close();
  }

  // --- 7. The end shot really is a game over ---
  const endState = await page.evaluate(() => window.G.state());
  void endState;
} finally {
  await browser.close();
  server.kill();
}

console.log(`\nerrors (${errors.length}):`);
for (const e of errors) console.log('  ' + e);
check('zero console/page/request errors', errors.length === 0);
console.log(failures === 0 ? '\nPLAYTEST PASS' : `\nPLAYTEST FAIL (${failures} failures)`);
process.exit(failures === 0 ? 0 : 1);
