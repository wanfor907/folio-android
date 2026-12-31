import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { mkdir, stat, readFile, writeFile } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { extname, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { checkPreferences, checkReadingAppearance, checkDockPopovers, checkBookcase } from './preferences-check.mjs';

const [webArgument, workArgument, screenshotsArgument] = process.argv.slice(2);
if (!webArgument || !workArgument) {
  throw new Error('用法：node mobile-check.mjs <Web 根目录> <临时工作目录> [截图目录]');
}

const webRoot = resolve(webArgument);
const workDir = resolve(workArgument);
const screenshots = screenshotsArgument && resolve(screenshotsArgument);
const fixtures = resolve(workDir, 'fixtures');
const backupPath = resolve(workDir, 'folio-backup.zip');
const names = ['山林读记.txt', 'folio-qa-multipage.pdf', 'folio-qa-river.epub'];
const content = ['青石桥上落着晨雾', 'Folio PDF page 01', 'River notebook, chapter 1'];
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FOLIO_PLAYWRIGHT_PATH || 'playwright');

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
};
const missing = new Set();

function handleRequest(request, response) {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const file = resolve(webRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!file.startsWith(`${webRoot}${sep}`)) return response.writeHead(403).end();
    const info = statSync(file);
    if (!info.isFile()) {
      missing.add(`404 ${request.url}`);
      return response.writeHead(404).end();
    }
    response.writeHead(200, {
      'Content-Type': mime[extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
    });
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch (error) {
    const status = error.code === 'ENOENT' ? 404 : 400;
    missing.add(`${status} ${request.url}`);
    response.writeHead(status).end();
  }
}

await Promise.all([stat(chrome), stat(resolve(webRoot, 'index.html')), ...names.map((name) => stat(resolve(fixtures, name)))]);
const browserTemp = resolve(workDir, 'browser-temp');
await mkdir(browserTemp, { recursive: true });
if (screenshots) await mkdir(screenshots, { recursive: true });
process.env.TMP = process.env.TEMP = process.env.TMPDIR = browserTemp;
const tls = process.env.FOLIO_QA_TLS === '1';
// 可选的本地 TLS 避免本机的下载集成程序修改二进制 HTTP 响应。
let server = httpServer(handleRequest);
if (tls) {
  const keyPath = resolve(workDir, 'loopback.key');
  const certPath = resolve(workDir, 'loopback.crt');
  const configPath = resolve(workDir, 'openssl.cnf');
  await writeFile(configPath, '[req]\ndistinguished_name = dn\n[dn]\n', 'utf8');
  execFileSync('openssl', [
    'req', '-config', configPath, '-new', '-newkey', 'rsa:2048', '-nodes', '-x509', '-days', '1',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
    '-keyout', keyPath, '-out', certPath,
  ], { stdio: 'pipe' });
  server = httpsServer({ key: await readFile(keyPath), cert: await readFile(certPath) }, handleRequest);
}
await new Promise((listen, reject) => server.once('error', reject).listen(0, '127.0.0.1', listen));
const origin = `${tls ? 'https' : 'http'}://127.0.0.1:${server.address().port}`;
const blocked = new Set();
const errors = new Set();
const consoleErrors = new Set();
let browser;

async function newPage(scale = Number(process.env.FOLIO_QA_DPR || 1), viewport = { width: 440, height: 960 }, locale = 'en-US') {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: scale, isMobile: true, hasTouch: true, locale,
    userAgent: `Mozilla/5.0 (Linux; Android 15; Mobile; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${browser.version()} Mobile Safari/537.36`,
    acceptDownloads: true, serviceWorkers: 'block', ignoreHTTPSErrors: tls,
  });
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) blocked.add(url.href);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (error) => errors.add(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.add(message.text());
    if (process.env.FOLIO_QA_DEBUG) console.log(message.type(), message.text());
  });
  return page;
}

async function waitForShelf(page, count) {
  await page.waitForFunction((count) => {
    const app = window.folio;
    if (!app?.renderer?.info?.render?.calls || !app.lastRenderT || app.reader?.isOpen || app.importing) return false;
    return app.metas?.length === count && app.shelf?.entries?.length === count;
  }, count, { timeout: 65000 });
}

async function start(page, count = 0) {
  await page.goto(`${origin}/?dev=1`);
  await waitForShelf(page, count);
  const stage = await page.evaluate(() => {
    const app = window.folio;
    const gl = app.renderer.getContext();
    const size = app.canvas.getBoundingClientRect();
    const rendererInfo = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      cssWidth: size.width, cssHeight: size.height, pixels: [app.canvas.width, app.canvas.height],
      version: gl.getParameter(gl.VERSION), active: !gl.isContextLost(), touch: navigator.maxTouchPoints,
      renderer: rendererInfo && gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL),
    };
  });
  assert.deepEqual({ width: stage.cssWidth, height: stage.cssHeight }, page.viewportSize());
  assert.ok(stage.active && stage.touch > 0 && stage.version.startsWith('WebGL 2.0'));
  return stage;
}

async function importBooks(page) {
  await page.locator('#add-btn').tap();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#add-files').tap()]);
  await chooser.setFiles(names.map((name) => resolve(fixtures, name)));
  await waitForShelf(page, names.length);
}

async function openBook(page, name) {
  const id = await page.evaluate((name) => window.folio.metas.find((meta) => meta.fileName === name)?.id, name);
  assert.ok(id, `书架缺少 ${name}`);
  await page.locator('#now-btn').tap();
  await page.locator(`#panel button[data-id="${id}"]`).tap();
  // 读取投影位置，再用触摸事件点击画布中的实体书封面。
  const cover = await page.waitForFunction((id) => {
    const app = window.folio;
    const shelf = app.shelf;
    const entry = shelf.entries[shelf.selected];
    if (entry?.meta.id !== id || Math.abs(shelf.p - shelf.selected) > 0.02 || Math.abs(entry.yaw) > 0.04) return false;
    const box = shelf.coverRect(entry);
    if (!box) return false;
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    const element = document.elementFromPoint(x, y);
    if (element !== app.canvas || shelf.pick(app.ndc(x, y))?.entry !== entry) return false;
    return { x, y };
  }, id);
  const { x, y } = await cover.jsonValue();
  await cover.dispose();
  await page.touchscreen.tap(Math.round(x), Math.round(y));
  const entered = await page.evaluate(() => !!window.folio.reader.isOpen || !!window.folio.pending?.id);
  if (!entered) await page.touchscreen.tap(Math.round(x), Math.round(y));
  await page.waitForFunction((id) => {
    const reader = window.folio.reader;
    return reader?.meta?.id === id && reader.phase === 'reading' && !!reader.doc && !reader.flights.length;
  }, id, { timeout: 60000 }).catch(async (error) => {
    console.error('打开书籍时的状态', JSON.stringify(await page.evaluate(() => {
      const { reader, shelf, pending, clock } = window.folio;
      return { phase: reader.phase, doc: !!reader.doc, s: reader.s, target: reader.sTarget, flights: reader.flights.length, pending, clock, selected: shelf.entries[shelf.selected]?.meta.fileName };
    })));
    throw error;
  });
  assert.ok(await page.locator('#tray').isVisible());
  await waitForPaper(page);
}

// 读取 PDF 文本只证明文档已解析。等待实际书页纹理和静态画布，避免把占位图判为成功。
async function waitForPaper(page) {
  await page.waitForFunction(() => {
    const { reader, display } = window.folio;
    if (!reader.doc || reader.phase !== 'reading' || reader.flights.length || display?.moving) return false;
    const pages = Object.values(reader.spreadPages()).filter(n => n >= 1 && n <= reader.d.pages);
    return pages.length > 0 && pages.every(n => {
      const record = reader.pages.get(n);
      return record?.tex && record.h >= reader.texH * .92;
    });
  }, undefined, { timeout: 60000 });
}

// 开书时封面附近的缓存页可能比用户上次读到的正文更晚到达。
// 用固定顺序模拟一次迟到的读取，确认淘汰记录后不再递归读取同一页。
async function checkLatePage(page) {
  if (!await page.evaluate(() => Boolean(window.folio.display))) return;
  const result = await page.evaluate(async () => {
    const { Pages } = await import('/js/pages.js');
    let reads = 0;
    const cache = Object.assign(new Pages(), {
      d: { from: 1, pages: 24 }, s: 5, phase: 'reading', flights: [], texH: 1600,
      kept: new Map([[1, 1600]]), leafOf: new Map(), leafWith: n => Math.floor((n - 1) / 2),
      pages: new Map([8, 9, 10, 11, 12, 13].map(n => [n, { tex: {}, h: 1600 }])),
      keptPage: async () => ++reads === 1 ? { typed: false } : null,
      showPage(n) {
        this.pages.get(n).tex = { dispose() {} };
        this.evictPages();
      },
    });
    cache.requestPage(1);
    await new Promise(resolve => setTimeout(resolve, 0));
    return { reads, remaining: [...cache.pages.keys()] };
  });
  assert.deepEqual(result, { reads: 1, remaining: [8, 9, 10, 11, 12, 13] });
  console.log('远页淘汰后停止读取', JSON.stringify(result));
}

// 在 APK 资源上核验真实排版、昼夜主题、空闲停帧和再次唤醒。
async function checkGlass(page, reading = false) {
  if (!await page.evaluate(() => Boolean(window.folio.display))) return;
  const sizes = [[320, 690], [360, 780], [394, 785], [400, 782], [400, 819], [400, 890], [400, 340], [640, 320],
    [641, 312], [680, 340], [759, 343], [760, 343], [805, 353], [820, 368], [842, 377], [844, 390],
    [960, 440], [1024, 600], [440, 960]];
  if (reading) await page.evaluate(() => window.folio.ui.pokeChrome(60000));
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(([w, h]) => window.folio.width === w && window.folio.height === h, [width, height]);
    const bad = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('#bar .cap button, #tray button:not(#rb-back)')]
        .map(b => ({ id: b.id, r: b.getBoundingClientRect() })).filter(b => b.r.width);
      return controls.filter(({ r }, i) => r.left < -0.5 || r.right > innerWidth + .5 || r.width < 24 ||
        r.top < innerHeight / 2 || r.bottom > innerHeight ||
        controls.slice(i + 1).some(({ r: s }) => Math.min(r.right, s.right) - Math.max(r.left, s.left) > .5 &&
          Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > .5)).map(b => b.id);
    });
    assert.deepEqual(bad, [], `${width} 像素宽时工具栏越界或重叠`);
    if (reading) await checkCompactControls(page);
    else await checkShelfTitle(page);
    await checkDockPopovers(page, reading);
  }
  if (reading) await page.evaluate(() => window.folio.ui.pokeChrome());
  if (reading) await waitForPaper(page);
  await page.waitForFunction(() => window.folio.display.raf === null, null, { timeout: 35000 });
  const check = await page.evaluate(() => {
    const a = window.folio;
    return { idle: !a.dirty && !a.display.moving, blur: getComputedStyle(document.querySelector('#bar .cap')).backdropFilter,
      pixels: [a.canvas.width, a.canvas.height], ratio: a.renderer.getPixelRatio() };
  });
  assert.ok(check.idle && check.blur.includes('blur'));
  assert.equal(check.ratio, await page.evaluate(() => Math.min(devicePixelRatio,
    Math.sqrt(((navigator.deviceMemory || 4) <= 2 ? 2400000 : 4600000) / (innerWidth * innerHeight)))));
  if (!reading) {
    await page.locator('#light-btn').tap();
    await page.locator('#lp-wall [data-wall="dark"]').tap();
    await page.waitForFunction(() => document.body.dataset.theme === 'dark' && window.folio.display.raf === null);
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'chrome-glass-dark.png'), scale: 'css' });
    await page.locator('#lp-wall [data-wall="light"]').tap();
    await page.locator('#light-btn').tap();
    await page.waitForFunction(() => document.body.dataset.theme === 'light' && window.folio.display.raf === null);
  }
  console.log('工具栏、玻璃样式和静止画布', JSON.stringify({ reading, sizes, ...check }));
}

// 书名由 WebGL 绘制。把字形纹理的上下边缘与工具栏、封面的屏幕坐标一起比较。
async function checkShelfTitle(page) {
  await page.waitForFunction(() => {
    const { shelf, titles } = window.folio;
    return shelf.coverRect(shelf.entries[shelf.selected]) && Math.abs(shelf.p - shelf.selected) < .02 && titles.fresh < .02;
  });
  const box = await page.evaluate(() => {
    const { shelf, titles, ui } = window.folio;
    const original = ui.shelfName;
    try {
      ui.setShelfName(['Folio-Samples']);
      const { top, bottom } = shelf.coverRect(shelf.entries[shelf.selected]);
      const line = titles.shared.line.value;
      const bar = document.getElementById('bar').getBoundingClientRect().top;
      const missed = [...document.querySelectorAll('#bar button')].filter(b => {
        const r = b.getBoundingClientRect();
        return r.width && (r.width < 24 || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)));
      }).map(b => b.id);
      return { top, bottom, bar, start: line - titles.em * 1.08, end: line + titles.em * .36, height: innerHeight, missed };
    } finally {
      ui.setShelfName(original);
    }
  });
  assert.deepEqual(box.missed, [], '有书架名时工具栏应可点击');
  assert.ok(box.start >= 0 && box.end <= box.top && box.bottom <= box.bar && box.bar > box.height / 2,
    '书名、封面或底栏重叠 ' + JSON.stringify(box));
}

// 简短的样书无法自然出现四位数的双页页码。在真实控件上临时加长文字，检查完立即还原。
async function checkCompactControls(page) {
  const failures = await page.evaluate(() => {
    const get = id => document.getElementById(id);
    const { ui } = window.folio;
    const title = get('bar-name');
    const pages = get('rb-pages');
    const finder = get('finder');
    const original = { title: title.hidden, width: pages.style.minWidth };
    const issues = [];
    try {
      get('rb-left').textContent = '1024';
      get('rb-right').textContent = '1025';
      pages.querySelector('i').hidden = false;
      pages.style.minWidth = '11.4ch';
      ui.setFinger('1022–1023');
      finder.hidden = false;
      title.hidden = true;
      get('find-what').innerHTML = '<span>青石桥上落着晨雾，夜里还能听到远处的风声</span><small>1024 / 1809</small>';
      for (const button of document.querySelectorAll('#bar .cap button, #tray button, #finder button')) {
        const r = button.getBoundingClientRect();
        if (!r.width) continue;
        const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (r.left < -.5 || r.top < -.5 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5 ||
            r.width < 24 || !button.contains(target)) issues.push(button.id);
      }
      const f = finder.getBoundingClientRect();
      for (const cap of document.querySelectorAll('#bar .cap')) {
        const b = cap.getBoundingClientRect();
        if (b.right > f.left && b.left < f.right && b.bottom > f.top && b.top < f.bottom) issues.push('finder');
      }
    } finally {
      finder.hidden = true;
      title.hidden = original.title;
      get('find-what').replaceChildren();
      ui.setFinger(null);
      ui.updateReaderBar(ui.barState);
      pages.style.minWidth = original.width;
    }
    return issues;
  });
  assert.deepEqual(failures, [], '长页码或搜索词遮挡了按钮，宽度 ' + page.viewportSize().width);
  await page.evaluate(() => window.folio.ui.toggleInkPop(true, 'pen'));
  await page.locator('#ink-pop').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const ink = await page.locator('#ink-pop').boundingBox();
  assert.ok(ink && ink.y >= 0 && ink.y + ink.height <= page.viewportSize().height, '调色盘超出视口');
  await page.evaluate(() => window.folio.ui.closePopovers());
}

async function checkDenseScreen() {
  const page = await newPage(3);
  try {
    const stage = await start(page);
    const result = await page.evaluate(() => ({
      ratio: window.folio.renderer.getPixelRatio(), memory: navigator.deviceMemory, dpr: devicePixelRatio,
    }));
    assert.equal(result.dpr, 3);
    assert.ok(result.ratio > 2 && result.ratio <= 3);
    assert.deepEqual(stage.pixels, [Math.floor(440 * result.ratio), Math.floor(960 * result.ratio)]);
    await importBooks(page);
    await page.waitForFunction(() => window.folio.display.raf === null, null, { timeout: 35000 });
    await page.evaluate(() => {
      const app = window.folio;
      const observer = new MutationObserver(() => {
        if (!app.display.moving || !app.reader.isOpen) return;
        window.folioMovingPixels = [app.canvas.width, app.canvas.height];
        observer.disconnect();
      });
      observer.observe(document.body, { attributes: true, attributeFilter: ['data-book-motion'] });
    });
    await openBook(page, names[1]);
    await page.waitForFunction(() => window.folio.display.raf === null, null, { timeout: 35000 });
    const paper = await page.evaluate(() => {
      const { canvas, reader } = window.folio;
      return { motion: window.folioMovingPixels, still: [canvas.width, canvas.height], texH: reader.texH };
    });
    assert.ok(paper.motion?.[0] < paper.still[0] && paper.motion?.[1] < paper.still[1]);
    assert.deepEqual(paper.still, stage.pixels);
    assert.ok(paper.texH >= 1600 && paper.texH <= 3072);
    await checkBookText(page, content[1]);
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'chrome-paper-3x.png'), scale: 'device' });
    // 确认停帧后缩放、回正及从翻动过渡到单页平移均可唤醒，字迹会恢复到静态精度。
    const initialZoom = await page.evaluate(() => window.folio.reader.zoom);
    await page.keyboard.press('=');
    await page.waitForFunction(z => window.folio.reader.zoom > z && window.folio.display.raf === null, initialZoom);
    await page.keyboard.press('0');
    await page.waitForFunction(z => Math.abs(window.folio.reader.zoom - z) < 0.0001 && window.folio.display.raf === null, initialZoom);
    const pages = [];
    for (const direction of [1, 1, 1, 1, -1, -1, -1, -1]) {
      const { label } = await turnPage(page, direction);
      await page.waitForFunction(() => window.folio.display.raf === null, null, { timeout: 35000 });
      const state = await page.evaluate(() => {
        const { reader, canvas } = window.folio;
        return { pixels: [canvas.width, canvas.height], count: [...reader.pages.values()].filter(p => p.tex).length };
      });
      assert.deepEqual(state.pixels, stage.pixels);
      assert.ok(state.count <= 6, `落页后仍缓存了 ${state.count} 张书页纹理`);
      pages.push([label, state.count]);
    }
    assert.deepEqual(pages.map(p => p[0]), ['2', '3', '4', '5', '4', '3', '2', '1']);
    console.log('三倍屏缩放回正、双向翻页和缓存纹理数', JSON.stringify(pages));
    await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' });
    // 等当前画面的样式过渡完成，再检查最终的实色背景。
    await page.waitForFunction(() => matchMedia('(prefers-contrast: more)').matches &&
      getComputedStyle(document.querySelector('#bar .cap')).backdropFilter === 'none', null, { timeout: 3000 });
    const blur = await page.locator('#bar .cap').first().evaluate(el => getComputedStyle(el).backdropFilter);
    assert.equal(blur, 'none');
    console.log('三倍屏画布和高对比度', JSON.stringify({ ...result, ...paper, blur }));
  } finally {
    await page.context().close();
  }
}

async function checkCompactPhone() {
  const page = await newPage(3, { width: 400, height: 890 });
  const settle = async (w, h) => {
    await page.waitForFunction(([w, h]) => {
      const a = window.folio;
      return a.width === w && a.height === h && a.display.raf === null && !a.display.moving;
    }, [w, h], { timeout: 35000 });
    await waitForPaper(page);
    const pixels = await page.evaluate(() => [window.folio.canvas.width, window.folio.canvas.height]);
    assert.deepEqual(pixels, [w * 3, h * 3]);
    return pixels;
  };
  try {
    const stage = await start(page);
    assert.deepEqual(stage.pixels, [1200, 2670]);
    await importBooks(page);
    await openBook(page, names[0]);
    await page.evaluate(() => window.folio.ui.pokeChrome(60000));
    await page.locator('#rb-pages').tap();
    await page.locator('#goto-num').fill('5');
    await page.locator('#goto-num').press('Enter');
    await page.waitForFunction(() => document.getElementById('rb-pages').innerText.trim() === '5');
    const portrait = await settle(400, 890);
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'chrome-mi14-portrait.png'), scale: 'device' });

    // 在真实翻页途中转屏，记录应用处理 resize 后、动画尚未结束时的绘图缓冲。
    await page.evaluate(() => window.addEventListener('resize', () => {
      const { canvas, display } = window.folio;
      window.turnResize = { moving: display.moving, pixels: [canvas.width, canvas.height] };
    }, { once: true }));
    await page.touchscreen.tap(381, 445);
    await page.waitForFunction(() => window.folio.display.moving);
    await page.setViewportSize({ width: 830, height: 368 });
    const landscape = await settle(830, 368);
    const turning = await page.evaluate(() => window.turnResize);
    assert.equal(turning.moving, true);
    const scale = Math.sqrt(1950000 / (830 * 368));
    assert.deepEqual(turning.pixels, [Math.floor(830 * scale), Math.floor(368 * scale)]);
    if (screenshots) await page.screenshot({ path: resolve(screenshots, 'chrome-mi14-landscape.png'), scale: 'device' });
    await page.setViewportSize({ width: 400, height: 819 });
    const inset = await settle(400, 819);
    console.log('三倍屏中文跳页、翻页中转屏和系统栏留白', JSON.stringify({ portrait, turning, landscape, inset }));
  } finally {
    await page.context().close();
  }
}

async function readingPosition(page) {
  return await page.evaluate(() => {
    const app = window.folio;
    const reader = app.reader;
    const label = document.getElementById('rb-pages');
    return { spread: reader.s, label: label.innerText.trim(), phase: reader.phase, pages: reader.meta.pages };
  });
}

async function checkBookText(page, needle) {
  const match = await page.evaluate(async (needle) => {
    const doc = window.folio.reader.doc;
    for (let number = 1; number <= doc.numPages; number++) {
      const sheet = await doc.getPage(number);
      const text = await sheet.getTextContent();
      const extracted = text.items.map((item) => item.str || '').join(' ');
      if (extracted.replace(/\s+/g, '').includes(needle.replace(/\s+/g, ''))) return { number, count: doc.numPages };
    }
    return null;
  }, needle);
  assert.ok(match, `生成的阅读页缺少预期文本 ${needle}`);
  return match;
}

async function tapReaderControl(page, id, acted) {
  // 控件会在闲置后收起。命中检查和实际触摸紧接进行，避免等待稳定期间再次隐藏。
  for (let attempt = 0; attempt < 4; attempt++) {
    const target = await page.evaluate((id) => {
      const button = document.getElementById(id);
      const box = button.getBoundingClientRect();
      const x = Math.round((box.left + box.right) / 2);
      const y = Math.round((box.top + box.bottom) / 2);
      return { x, y, hit: button.contains(document.elementFromPoint(x, y)) };
    }, id);
    if (!target.hit) {
      await page.touchscreen.tap(220, 10);
      continue;
    }
    await page.touchscreen.tap(target.x, target.y);
    if (await acted()) return;
  }
  assert.fail(`未能触发阅读按钮 ${id}`);
}

async function turnPage(page, direction) {
  const before = await readingPosition(page);
  // 手机样式隐藏左右按钮，触摸左右页边与实际手机操作一致。
  const directionOnScreen = await page.evaluate((direction) => window.folio.reader.meta.rtl ? -direction : direction, direction);
  const { width, height } = page.viewportSize();
  await page.touchscreen.tap(directionOnScreen > 0 ? width - 19 : 19, Math.round(height / 2));
  await page.waitForFunction((before) => {
    const reader = window.folio.reader;
    return !reader.flights.length && document.getElementById('rb-pages').innerText.trim() !== before.label;
  }, before, { timeout: 45000 });
  await waitForPaper(page);
  const after = await readingPosition(page);
  assert.notEqual(before.label, after.label, '翻页后页码应更新');
  return after;
}

async function closeBook(page) {
  await tapReaderControl(page, 'rb-close', () => page.evaluate(() => window.folio.reader.phase !== 'reading'));
  await waitForShelf(page, names.length);
}

async function verifyStoredBookmark(page, spread) {
  const pdf = names[1];
  const id = await page.evaluate((name) => window.folio.metas.find((meta) => meta.fileName === name)?.id, pdf);
  assert.ok(id, '恢复结果缺少 PDF');
  await page.waitForFunction(async ({ id, spread }) => {
    const { listBooks } = await import('/js/store.js');
    const meta = (await listBooks()).find((book) => book.id === id);
    return meta?.spread === spread && meta.bookmarks.includes(spread);
  }, { id, spread });
}

async function saveBackup(page, spread) {
  // 保留 Folio 的备份生成和交付路径，在无头浏览器中接收共享或下载的文件字节。
  await page.evaluate(() => {
    const capture = (file, method) => { window.folioTestBackup = { file, method }; };
    if (typeof navigator.share === 'function') {
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async ({ files }) => capture(files[0], 'Web Share'),
      });
    }
    document.addEventListener('click', async (event) => {
      const link = event.target.closest('a[download]');
      if (!link?.href.startsWith('blob:') || !link.download.endsWith('.zip')) return;
      event.preventDefault();
      const blob = await (await fetch(link.href)).blob();
      capture(new File([blob], link.download, { type: blob.type }), 'Blob URL');
    }, { capture: true });
  });
  await page.locator('#settings-btn').tap();
  await page.locator('#st-save').tap();
  await page.waitForFunction(() => window.folioTestBackup?.file && !window.folio.backing, null, { timeout: 65000 }).catch(async (error) => {
    console.error('备份导出状态', JSON.stringify(await page.evaluate(() => ({
      backing: window.folio.backing, isTouch: window.folio.isTouch,
      canShare: typeof navigator.canShare, toast: document.getElementById('toast').innerText,
    }))));
    throw error;
  });
  const { name, method, dataUrl, entries, books } = await page.evaluate(async () => {
    const { file, method } = window.folioTestBackup;
    const { unzip } = await import('/js/zip.js');
    const parts = await unzip(file);
    const { books } = JSON.parse(await parts.get('library.json').text());
    const checked = await Promise.all(books.map(async ({ fileName, file, spread, bookmarks, made }) => ({
      fileName, file, spread, bookmarks, made, pdfHeader: await parts.get(file)?.slice(0, 5).text(),
    })));
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return { name: file.name, method, dataUrl, entries: [...parts.keys()], books: checked };
  });
  const zip = Buffer.from(dataUrl.split(',')[1], 'base64');
  assert.equal(zip.subarray(0, 4).toString('hex'), '504b0304');
  assert.deepEqual(books.map((book) => book.fileName).sort(), [...names].sort());
  for (const book of books) {
    assert.equal(book.pdfHeader, '%PDF-', book.file);
    if (!book.fileName.endsWith('.pdf')) {
      assert.ok(entries.includes(book.made?.src) && entries.includes(book.made?.map), book.fileName);
    }
  }
  const pdf = books.find((book) => book.fileName === names[1]);
  assert.equal(pdf.spread, spread);
  assert.ok(pdf.bookmarks.includes(spread));
  await writeFile(backupPath, zip);
  console.log('ZIP 备份与条目验证', JSON.stringify({ name, method, bytes: zip.length, entries }));
}

try {
  browser = await chromium.launch({
    executablePath: chrome, headless: true, downloadsPath: resolve(workDir, 'downloads'),
    // 用本地无服务端口隔离外部请求，保留 Chrome 对本地回环地址的访问。
    args: [
      ...(process.env.FOLIO_QA_GPU === '1' ? ['--enable-gpu', '--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
      '--disable-background-networking', '--proxy-server=http://127.0.0.1:9',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      ...(process.env.FOLIO_QA_DEBUG ? [`--log-net-log=${resolve(workDir, 'netlog.json')}`] : []),
    ],
  });
  const page = await newPage();
  console.log('启动和 WebGL 渲染', JSON.stringify(await start(page)));
  await checkPreferences(page, start, screenshots);
  await checkLatePage(page);
  await importBooks(page);
  const all = await page.evaluate(() => window.folio.metas.map(({ fileName, title, pages }) => ({ fileName, title, pages })));
  assert.deepEqual(all.map((book) => book.fileName).sort(), [...names].sort());
  console.log('离线导入', JSON.stringify(all));
  await checkGlass(page);
  if (screenshots) await page.screenshot({ path: resolve(screenshots, 'chrome-shelf.png'), scale: 'css' });
  await checkBookcase(page, screenshots);
  let bookmarked;
  for (const [index, name] of names.entries()) {
    await openBook(page, name);
    if (index === 0) {
      await checkGlass(page, true);
      await checkReadingAppearance(page, waitForPaper, screenshots);
    }
    const opened = await readingPosition(page);
    const text = await checkBookText(page, content[index]);
    if (index === 1) assert.equal(text.count, 8);
    const next = await turnPage(page, 1);
    const previous = await turnPage(page, -1);
    assert.deepEqual(previous, opened);
    console.log('打开、检查正文、前后翻页', JSON.stringify({ name, opened, text, next, previous }));
    if (index === 1) {
      bookmarked = (await turnPage(page, 1)).spread;
      if (bookmarked === opened.spread) bookmarked = (await turnPage(page, 1)).spread;
      assert.notEqual(bookmarked, opened.spread);
      await tapReaderControl(page, 'rb-bookmark', async () => await page.locator('#rb-bookmark').getAttribute('aria-pressed') === 'true');
      await verifyStoredBookmark(page, bookmarked);
      if (screenshots) {
        await page.evaluate(() => window.folio.ui.pokeChrome(10000));
        await page.locator('#bar').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
        await page.screenshot({ path: resolve(screenshots, 'chrome-reader.png'), scale: 'css' });
      }
    }
    await closeBook(page);
  }

  await start(page, names.length);
  await openBook(page, names[1]);
  assert.equal((await readingPosition(page)).spread, bookmarked);
  assert.equal(await page.locator('#rb-bookmark').getAttribute('aria-pressed'), 'true');
  console.log('重新加载后阅读位置和书签恢复', bookmarked);
  await closeBook(page);

  await saveBackup(page, bookmarked);
  await page.context().close();

  const restored = await newPage(1, { width: 440, height: 960 }, 'zh-CN');
  await start(restored);
  assert.equal(await restored.locator('#settings-btn').getAttribute('aria-label'), '设置');
  await restored.locator('#settings-btn').tap();
  const [chooser] = await Promise.all([restored.waitForEvent('filechooser'), restored.locator('#st-back').tap()]);
  // 空白书库恢复设置后会重新加载页面。
  await Promise.all([
    restored.waitForEvent('framenavigated', { predicate: (frame) => frame === restored.mainFrame(), timeout: 65000 }),
    chooser.setFiles(backupPath),
  ]);
  await waitForShelf(restored, names.length);
  const restoredNames = await restored.evaluate(() => window.folio.metas.map((book) => book.fileName));
  assert.deepEqual(restoredNames.sort(), [...names].sort());
  await verifyStoredBookmark(restored, bookmarked);
  await openBook(restored, names[1]);
  assert.equal((await readingPosition(restored)).spread, bookmarked);
  assert.equal(await restored.locator('#rb-bookmark').getAttribute('aria-pressed'), 'true');
  await checkBookText(restored, content[1]);
  console.log('空白浏览器会话恢复三本书，PDF 正文、页码和书签通过');
  await restored.context().close();
  if (process.env.FOLIO_QA_HIDPI === '1') {
    await checkDenseScreen();
    await checkCompactPhone();
  }

  assert.equal(errors.size, 0, '存在未捕获 JavaScript 异常');
  assert.equal([...missing].filter((item) => !item.endsWith(' /favicon.ico')).length, 0, '存在加载失败的本地资源');
  assert.equal(blocked.size, 0, '主流程尝试了非本地请求');
  assert.equal(consoleErrors.size, 0, '存在浏览器控制台错误');
  console.log('通过');
} finally {
  console.log('诊断', JSON.stringify({ blocked: [...blocked], missing: [...missing], errors: [...errors], consoleErrors: [...consoleErrors] }));
  await browser?.close();
  await new Promise((close) => server.close(close));
}
