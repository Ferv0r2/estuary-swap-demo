// Screenshots and a walkthrough video of the built app.
// Usage: pnpm build && node scripts/capture.mjs [shots|video|all]
import { chromium } from '@playwright/test';
import { caption, titleCard } from './overlay.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/shots');
const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const mode = process.argv[2] ?? 'all';

mkdirSync(outDir, { recursive: true });

const server = await preview({ root, preview: { port: 4391, strictPort: true }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();

async function open(viewport, extra = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  const title = await page.title();
  if (!title.startsWith('Estuary')) throw new Error(`Wrong app on ${url}: "${title}"`);
  return { page, context, errors };
}

/** Waits until no provider is still loading. */
async function quotesSettled(page) {
  await page.getByTestId('quote-summary').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.quote-row-loading').length === 0 && document.querySelectorAll('[data-testid^="quote-"]').length > 0, null, {
    timeout: 15_000,
  });
  await page.waitForTimeout(400);
}

async function setControls(page, fn) {
  await page.getByTestId('open-controls').click();
  await fn(page.getByTestId('demo-controls'));
  await page.getByRole('button', { name: 'Close demo controls' }).click();
}

async function shot(page, name, opts = {}) {
  const path = join(outDir, name);
  await page.screenshot({ path, ...opts });
  console.log('saved', path);
}

async function shots() {
  const desktop = { width: 1600, height: 1200 };

  // 1. Quote list with badges.
  {
    const { page, context, errors } = await open(desktop);
    await quotesSettled(page);
    await page.mouse.move(0, 0);
    await shot(page, '01-quotes.png');

    // 5. Adapter inspector, after a stale answer was dropped.
    await setControls(page, async (c) => c.getByTestId('slow-provider').selectOption('orrery'));
    await page.getByTestId('countdown').waitFor();
    await page.getByRole('button', { name: 'Refresh quotes' }).click();
    await page.waitForTimeout(1200);
    await page.locator('#amount').fill('3000');
    await page.waitForFunction(() => document.querySelector('[data-testid="log"]')?.textContent?.includes('Dropped stale'), null, { timeout: 15_000 });
    await quotesSettled(page);
    await page.getByRole('tab', { name: /Halcyon/ }).click();
    await page.getByTestId('inspector').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 88));
    await page.waitForTimeout(300);
    await shot(page, '05-inspector.png');
    report('quotes + inspector', errors);
    await context.close();
  }

  // 2. Confirm with a changed network fee (router provider, so Approve is inserted too).
  {
    const { page, context, errors } = await open(desktop);
    await quotesSettled(page);
    await setControls(page, async (c) => c.getByTestId('arm-fee').check());
    await page.getByTestId('quote-tessel').click();
    await page.getByTestId('review').click();
    await page.getByTestId('changes').waitFor();
    await page.waitForTimeout(300);
    await shot(page, '02-confirm-fee-changed.png');
    report('confirm diff', errors);
    await context.close();
  }

  // 3. Blocked spec violation.
  {
    const { page, context, errors } = await open(desktop);
    await setControls(page, async (c) => c.getByTestId('lanternfish-violation').selectOption('wrong-network'));
    await quotesSettled(page);
    await page.getByTestId('quote-lanternfish').click();
    await page.getByTestId('review').click();
    await page.getByTestId('confirm').click();
    await page.getByTestId('blocked').waitFor();
    await page.waitForTimeout(300);
    await shot(page, '03-blocked-wrong-network.png');
    report('blocked', errors);
    await context.close();
  }

  // 4. Fee account too low (USDT swap, ETH pays the fee).
  {
    const { page, context, errors } = await open(desktop);
    await setControls(page, async (c) => c.getByTestId('preset-low-eth').click());
    await quotesSettled(page);
    await page.getByTestId('funds-fee-account').waitFor();
    await page.mouse.move(0, 0);
    await shot(page, '04-fee-account-low.png');
    report('fee account', errors);
    await context.close();
  }

  // 6. Mobile, 375 px.
  {
    const { page, context, errors } = await open({ width: 375, height: 812 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await quotesSettled(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '06-mobile-375.png');
    await page.locator('.quotes').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 72));
    await page.waitForTimeout(300);
    await shot(page, '06b-mobile-375-quotes.png');
    await shot(page, '06c-mobile-375-full.png', { fullPage: true });
    await page.getByTestId('quote-tessel').click();
    await page.getByTestId('review').click();
    await page.getByTestId('approve').waitFor();
    await page.waitForTimeout(300);
    await shot(page, '06d-mobile-375-confirm.png');
    report('mobile', errors);
    await context.close();
  }

  // 7. Two-hop route for a pair with no direct market.
  {
    const { page, context, errors } = await open(desktop);
    await quotesSettled(page);
    await page.locator('.asset-btn').first().click();
    await page.getByRole('option', { name: /XRP/ }).click();
    await page.locator('.asset-btn').nth(1).click();
    await page.getByRole('option', { name: /SOL/ }).click();
    await page.locator('#amount').fill('1500');
    await page.waitForTimeout(600);
    await quotesSettled(page);
    await page.mouse.move(0, 0);
    await shot(page, '07-two-hop-route.png');
    report('two-hop', errors);
    await context.close();
  }
}

function report(label, errors) {
  if (errors.length) {
    console.error(`Console errors in "${label}":`, errors);
    process.exitCode = 1;
  }
}

// ---------- video ----------

const CURSOR_SCRIPT = `
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.id = '__cursor';
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2.5 19 12l-6.6 1.6L9 20.5 4 2.5Z" fill="#fff" stroke="#0b0d11" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 99999, pointerEvents: 'none', transform: 'translate(-100px,-100px)', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,.5))' });
    document.body.appendChild(c);
    const ring = document.createElement('div');
    Object.assign(ring.style, { position: 'fixed', zIndex: 99998, pointerEvents: 'none', width: '36px', height: '36px', borderRadius: '50%', border: '2px solid rgba(114,232,192,.9)', opacity: 0, transition: 'opacity .35s, transform .35s', transform: 'scale(.4)' });
    document.body.appendChild(ring);
    addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)'; }, true);
    addEventListener('mousedown', (e) => {
      ring.style.transition = 'none'; ring.style.left = (e.clientX - 18) + 'px'; ring.style.top = (e.clientY - 18) + 'px';
      ring.style.opacity = 1; ring.style.transform = 'scale(.4)';
      requestAnimationFrame(() => { ring.style.transition = 'opacity .45s, transform .45s'; ring.style.opacity = 0; ring.style.transform = 'scale(1.2)'; });
    }, true);
  });
`;

async function video() {
  const viewport = { width: 1600, height: 1000 };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await context.addInitScript(CURSOR_SCRIPT);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const framesDir = join(outDir, '.frames');
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
  const frames = [];
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const file = join(framesDir, `f${String(frames.length).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, t: metadata.timestamp });
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });

  const pause = (ms) => page.waitForTimeout(ms);
  let mouse = { x: 800, y: 500 };
  async function moveTo(locator, { dx = 0, dy = 0 } = {}) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    const x = box.x + box.width / 2 + dx;
    const y = box.y + box.height / 2 + dy;
    const steps = Math.max(12, Math.round(Math.hypot(x - mouse.x, y - mouse.y) / 18));
    await page.mouse.move(x, y, { steps });
    mouse = { x, y };
  }
  async function click(locator, opts) {
    await moveTo(locator, opts);
    await pause(180);
    await page.mouse.down();
    await page.mouse.up();
  }
  async function smoothScroll(y) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'smooth' }), y);
    await pause(900);
  }

  await page.goto(url);
  const cap = (html) => caption(page, html);
  const hideCard = await titleCard(page, {
    kicker: 'Demo walkthrough',
    title: 'One swap screen, nine providers',
    sub: 'Quotes from nine providers in one shape, ranked by what the user actually receives, with the failure cases handled.',
    note: 'Fictional providers and mock data',
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: viewport.width * 2, maxHeight: viewport.height * 2 });
  const t0 = Date.now();
  await page.mouse.move(mouse.x, mouse.y);

  // Quotes stream in; one provider times out.
  await pause(2200);
  await hideCard();
  await cap('Quotes stream in from <b>9 providers</b>. One times out and is marked unavailable; the rest stay usable.');
  await pause(3200);
  await moveTo(page.getByTestId('quote-tessel'), { dx: 200 });
  await pause(500);

  // Arm a gas spike for the next confirm.
  await cap('Demo controls: make the network fee <b>spike</b> right before the next confirm.');
  await click(page.getByTestId('open-controls'));
  await pause(500);
  await click(page.getByTestId('arm-fee'));
  await pause(700);
  await click(page.getByRole('button', { name: 'Close demo controls' }));
  await pause(400);

  // Best rate: Lanternfish. Confirm re-reads and shows the fee change.
  await click(page.getByTestId('quote-lanternfish'), { dx: 200 });
  await pause(500);
  await cap('Pick the best rate and review it.');
  await click(page.getByTestId('review'));
  await page.getByTestId('changes').waitFor();
  await cap('Confirm re-reads balance, allowance and fee. The change is shown <b>old vs new</b> before anything is signed.');
  await pause(2100);
  await click(page.getByTestId('accept-changes'));
  await pause(800);
  await click(page.getByTestId('confirm'));
  await page.getByTestId('blocked').waitFor();
  await cap('The provider sent a deposit address on the <b>wrong network</b>. The trade is blocked before sending; nothing moves.');
  await pause(2700);

  // Pick another provider. Pellucid is a router, so Approve comes first.
  const alt = page.locator('[data-testid^="alt-"]').first();
  await cap('Switch to another provider. It is an on-chain router, so a token <b>approval</b> step is added first.');
  await click(alt);
  await page.getByTestId('approve').or(page.getByTestId('confirm')).waitFor();
  await pause(1000);
  if (await page.getByTestId('approve').isVisible()) {
    await click(page.getByTestId('approve'));
    await page.getByTestId('confirm').waitFor({ timeout: 10_000 });
    await pause(900);
  }
  await click(page.getByTestId('confirm'));
  await page.getByTestId('tracker').waitFor();
  await cap('The swap is tracked step by step until it completes.');
  await page.getByText('Swap complete').waitFor({ timeout: 20_000 });
  await pause(1300);
  await click(page.getByRole('button', { name: 'Done' }));
  await pause(600);

  // Stale guard: slow one provider, then change the amount while it is in flight.
  await cap('Slow one provider down, then change the amount while its quote is still in flight.');
  await click(page.getByTestId('open-controls'));
  await pause(500);
  await page.getByTestId('slow-provider').selectOption('orrery');
  await moveTo(page.getByTestId('slow-provider'));
  await pause(500);
  await click(page.getByRole('button', { name: 'Close demo controls' }));
  await click(page.locator('#amount'));
  await page.keyboard.type('1200', { delay: 110 });
  await pause(1500);
  await page.locator('#amount').fill('');
  await page.keyboard.type('1800', { delay: 110 });
  await pause(700);
  await smoothScroll(1100);
  await page.waitForFunction(() => document.querySelector('[data-testid="log"]')?.textContent?.includes('Dropped stale'), null, { timeout: 15_000 });
  await cap('Its late answer belongs to the old amount, so it is <b>dropped</b>, never shown as a price.');
  await moveTo(page.locator('.log-warn').first());
  await pause(2200);

  // Adapter inspector: raw shapes next to the one normalized Quote.
  await cap('Adapter inspector: each provider’s <b>raw response</b> next to the one Quote shape the UI uses.');
  await click(page.getByRole('tab', { name: /Halcyon/ }));
  await pause(1300);
  await click(page.getByRole('tab', { name: /Mosswell/ }));
  await pause(1300);
  await smoothScroll(0);
  await cap(null);
  await pause(500);

  await cdp.send('Page.stopScreencast');
  const seconds = (Date.now() - t0) / 1000;
  report('video', errors);
  await context.close();

  // Frames arrive only when the page changes; hold each one until the next.
  const lines = [];
  frames.forEach((f, i) => {
    const next = frames[i + 1]?.t ?? f.t + 0.5;
    lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.t).toFixed(4)}`);
  });
  lines.push(`file '${frames.at(-1).file}'`);
  const list = join(framesDir, 'list.txt');
  writeFileSync(list, lines.join('\n'));
  const out = join(outDir, 'walkthrough.mp4');
  execFileSync(FFMPEG, [
    '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', 'fps=30,scale=1920:1200:flags=lanczos:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-movflags', '+faststart', out,
  ]);
  rmSync(framesDir, { recursive: true, force: true });
  console.log(`saved ${out} (${frames.length} frames, ~${seconds.toFixed(1)} s recorded)`);
}

try {
  if (mode === 'shots' || mode === 'all') await shots();
  if (mode === 'video' || mode === 'all') await video();
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
