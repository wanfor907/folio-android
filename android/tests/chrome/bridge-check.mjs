// 在真实 Chrome 中加载拆包资源，模拟 Android 的消息端口，检查文件桥和应用更新的网页端。
// Android 系统选择器、Java 文件流和物理设备仍须单独验证。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';

const [webDirectory, qaDirectory] = process.argv.slice(2);
if (!webDirectory || !qaDirectory) throw new Error('需要 APK 解出的 assets/web 目录和测试工作目录');
const root = resolve(webDirectory);
const qa = resolve(qaDirectory);
const temp = resolve(qa, 'bridge-temp');
await mkdir(temp, { recursive: true });
process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp;
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FOLIO_PLAYWRIGHT_PATH || 'playwright');
const source = await readFile(new URL('../../src/io/github/proclus381/folio/local/LibraryClient.java', import.meta.url), 'utf8');
const policy = source.split('String POLICY =')[1].split('";')[0] + '"';
const csp = [...policy.matchAll(/"([^"]+)"/g)].map(m => m[1]).join('');
assert(csp.includes('sha256-') && csp.includes('frame-ancestors'));
const types = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.html':'text/html',
  '.woff2':'font/woff2', '.ttf':'font/ttf', '.png':'image/png', '.webp':'image/webp', '.txt':'text/plain',
  '.webmanifest':'application/manifest+json', '.json':'application/json' };
const origin = 'https://appassets.androidplatform.net';
const errors = [];
const nextRelease = { version: '1.0.15', size: 41548698, 'zh-CN': ['改进阅读体验'],
  en: ['Improved reading', '<img src="/unexpected-update-image" alt="unsafe">'] };
const newerRelease = { ...nextRelease, version: '1.0.16' };
const updateMessages = page => page.evaluate(() =>
  window.testUpdateBridge.messages.filter(data => data.startsWith('update:')));
const sendUpdate = (page, state, detail = {}) => page.evaluate(status =>
  window.testUpdateBridge.port.postMessage('update:' + JSON.stringify(status)), { state, ...detail });

async function flushUpdateBridge(page) {
  // 外观切换的主题色回执来自同一端口，用它确认前面的状态已处理且命令已送达。
  const marker = await page.evaluate(() => {
    const { port, messages } = window.testUpdateBridge;
    const dark = window.folioSystemDark !== true;
    port.postMessage('system-appearance:' + (dark ? 'dark' : 'light'));
    return { start: messages.length, color: dark ? '#000000' : '#e6e3db' };
  });
  await page.waitForFunction(({ start, color }) =>
    window.testUpdateBridge.messages.slice(start).includes(color), marker);
}

const browser = await chromium.launch({
  executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true,
  args: [...(process.env.FOLIO_QA_GPU === '1' ? ['--enable-gpu', '--use-angle=d3d11'] :
    ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:9'],
});
try {
  const context = await browser.newContext({ viewport:{width:408,height:848}, deviceScaleFactor:1,
    hasTouch:true, isMobile:true, locale:'en-US', colorScheme:'light', serviceWorkers:'block' });
  const newPage = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(65000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    return page;
  };
  const page = await newPage();
  const fixture = resolve(qa,'fixtures','folio-qa-multipage.pdf');
  const loans = new Map([['/.open/selected', fixture]]);
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    const file = loans.get(u.pathname) || resolve(root, '.' + u.pathname);
    const loan = loans.delete(u.pathname);
    if (u.origin !== origin || (!loan && !file.startsWith(root + sep))) {
      errors.push('非预期请求 ' + u.href);
      return route.abort();
    }
    try {
      await route.fulfill({status:200, body:await readFile(file), headers:{
        'content-security-policy': csp, 'cache-control':'no-store', 'x-content-type-options':'nosniff',
        'content-type': (loan ? null : types[extname(file)]) || 'application/octet-stream' }});
    } catch (error) {
      errors.push(error.message);
      await route.abort().catch(() => {});
    }
  });
  await page.goto(origin + '/index.html?dev');
  await page.waitForFunction(() => window.folio?.lastRenderT && window.folioAndroidBack);
  const result = await page.evaluate(async ({ release, newerRelease }) => {
    const app = window.folio;
    const { port1, port2 } = new MessageChannel();
    const captures = [];
    const preferences = [];
    const updates = [];
    const updateCard = () => document.getElementById('android-update');
    const updateButton = () => updateCard().querySelector('button');
    const updateStatus = () => updateCard().querySelector('[role="status"]').textContent;
    app.ui.openSettings('about');
    const previewDisabled = updateButton().disabled && updateButton().textContent === 'Check for updates' &&
      updateStatus() === 'Check for updates in the Android app.';
    app.ui.closePanel();
    let action = 'save';
    let transfer;
    let theme = '';
    port1.onmessage = ({data}) => {
      if (data.startsWith('#')) theme = data;
      if (data.startsWith('preferences:')) preferences.push(data);
      if (data.startsWith('update:')) updates.push(data);
      if (data === 'folder') {
        port1.postMessage('read-start');
        port1.postMessage('folder:' + JSON.stringify([{path:'安卓书架/读书/folio-qa-multipage.pdf',url:'/.open/selected'}]));
      } else if (data.startsWith('save:')) {
        transfer = { ...JSON.parse(data.slice(5)), chunks:[], written:0 };
        port1.postMessage(action === 'save' ? 'next' : action);
      } else if (data.startsWith('+')) {
        const chunk = data.slice(1);
        transfer.chunks.push(chunk);
        transfer.written += atob(chunk).length;
        if (transfer.written === transfer.size) {
          captures.push(transfer);
          port1.postMessage('saved');
        } else port1.postMessage('next');
      }
    };
    window.postMessage('folio-android', location.origin, [port2]);
    const wait = async check => {
      const until = Date.now() + 70000;
      while (!check()) {
        if (Date.now() > until) throw new Error('等待消息或书架更新超时 ' + JSON.stringify({
          condition: String(check), theme, preferences, updates, scheme: document.documentElement.dataset.scheme,
          nativeDark: window.folioSystemDark, wall: app.theme, dark: app.lighting.dark, frame: app.display.raf,
          background: document.querySelector('meta[name="theme-color"]').content, books: app.metas.length,
        }));
        await new Promise(r => setTimeout(r, 100));
      }
    };
    await wait(() => theme && Object.hasOwn(app, 'giveFile'));
    // 启动检查收到「已是最新版本」后，仍从关于页的初始状态开始手动检查。
    await wait(() => updates.length > 0);
    const update = (state, detail = {}) => port1.postMessage('update:' + JSON.stringify({ state, ...detail }));
    update('checking');
    update('current');
    port1.postMessage('system-appearance:light');
    await wait(() => window.folioSystemDark === false);
    const startupPrompt = !!document.querySelector('#android-update-prompt[open]');
    app.ui.openSettings('about');
    const startupCurrent = { state: updateCard().dataset.updateState, prompt: startupPrompt };
    app.ui.closePanel();

    // 让安卓上报与浏览器媒体查询不同的深色状态，确认系统通知和手动选择的优先级。
    port1.postMessage('system-appearance:dark');
    await wait(() => window.folioSystemDark && theme === '#000000' && app.lighting.dark);
    app.ui.openSettings();
    const choose = value => document.querySelector('#android-preferences input[value="' + value + '"]').click();
    choose('zh-CN');
    await wait(() => preferences.at(-1) === 'preferences:zh-CN:system');
    choose('light');
    await wait(() => preferences.at(-1) === 'preferences:zh-CN:light' && theme === '#e6e3db');
    port1.postMessage('system-appearance:light');
    await wait(() => window.folioSystemDark === false);
    port1.postMessage('system-appearance:dark');
    await wait(() => window.folioSystemDark);
    const manual = !app.lighting.dark && document.body.dataset.theme === 'light';
    choose('system');
    await wait(() => theme === '#000000' && app.lighting.dark);
    port1.postMessage('system-appearance:light');
    await wait(() => theme === '#e6e3db' && !app.lighting.dark);
    const back = window.folioAndroidBack() && !app.ui.panelMode;
    const atRoot = !window.folioAndroidBack();

    const showUpdate = async (state, detail) => {
      update(state, detail);
      await wait(() => updateCard().dataset.updateState === state);
    };
    async function clickUpdate(command, label, twice = false) {
      const button = updateButton();
      if (button.disabled || button.hidden || button.textContent !== label) {
        throw new Error('更新按钮文案或状态错误 ' + JSON.stringify({ label, actual: button.textContent, hidden: button.hidden }));
      }
      const index = updates.length;
      button.click();
      if (twice) button.click();
      await wait(() => updates.length > index);
      if (updates[index] !== 'update:' + command) throw new Error('收到非预期更新命令 ' + updates[index]);
    }
    const gotoTab = tab => document.querySelector(`[data-tab="${tab}"]`).click();
    app.ui.openSettings('about');
    const checkLabel = updateButton().textContent;
    await clickUpdate('check', '检查更新', true);
    const checking = updateStatus();
    await showUpdate('current');
    const current = updateStatus();
    await clickUpdate('check', '重新检查');
    await showUpdate('error', { reason: 'network' });
    const network = updateStatus();
    await clickUpdate('check', '重新检查');
    await showUpdate('available', release);
    const remoteNotes = () => [...updateCard().querySelectorAll('.update-release li')].map(li => li.textContent);
    const chineseNotes = remoteNotes();
    gotoTab('app');
    choose('en');
    await wait(() => preferences.at(-1) === 'preferences:en:system');
    gotoTab('about');
    const english = { status: updateStatus(), notes: remoteNotes(),
      version: updateCard().querySelector('.update-version').textContent,
      size: updateCard().querySelector('.update-size').textContent,
      unsafeElement: updateCard().querySelector('.update-release img') !== null };
    app.ui.closePanel();
    app.ui.openSettings('about');
    const reopened = updateStatus();
    await clickUpdate('download', 'Download and install');
    await showUpdate('downloading', { ...release, received: 20774349 });
    const bar = updateCard().querySelector('progress');
    const progress = { max: bar.max, value: bar.value, hidden: bar.closest('[hidden]') !== null };
    await clickUpdate('cancel', 'Cancel download', true);
    update('downloading', { ...release, received: 26000000 });
    await showUpdate('cancelled', release);
    const cancelledDownload = updateStatus();
    await clickUpdate('check', 'Check again');
    await showUpdate('available', release);
    await clickUpdate('download', 'Download and install');
    await showUpdate('error', { ...release, reason: 'download' });
    const downloadFailed = updateStatus();
    await clickUpdate('download', 'Retry download');
    await showUpdate('error', { ...release, reason: 'download' });
    const recheck = updateCard().querySelector('.update-recheck');
    if (recheck.hidden || recheck.disabled || recheck.textContent !== 'Check again') throw new Error('缺少重新检查入口');
    const beforeRecheck = updates.length;
    recheck.click();
    await wait(() => updates.length > beforeRecheck);
    await showUpdate('available', newerRelease);
    await clickUpdate('download', 'Download and install');
    await showUpdate('verifying', newerRelease);
    const verifying = updateStatus();
    await showUpdate('error', { ...newerRelease, reason: 'verify' });
    const verificationFailed = updateStatus();
    await clickUpdate('check', 'Check again');
    await showUpdate('ready', newerRelease);
    await clickUpdate('install', 'Install update');
    await showUpdate('permission', newerRelease);
    const permission = updateStatus();
    await clickUpdate('install', 'Allow installation');
    await showUpdate('installing', newerRelease);
    const installing = updateStatus();
    await showUpdate('cancelled', { ...newerRelease, ready: true });
    const cancelledInstall = updateStatus();
    await clickUpdate('install', 'Retry installation');
    await showUpdate('error', { ...newerRelease, reason: 'install', ready: true });
    const installFailed = updateStatus();
    await clickUpdate('install', 'Retry installation');
    await showUpdate('installed', newerRelease);
    const installed = updateStatus();
    gotoTab('app');
    choose('zh-CN');
    await wait(() => preferences.at(-1) === 'preferences:zh-CN:system');
    app.ui.closePanel();

    app.pickFolder();
    await wait(() => app.metas.length === 1 && !app.importing);
    const book = app.metas[0];
    await app.backUp();
    await app.exportBook(book);
    const data = new Uint8Array(500007);
    for (let i = 0; i < data.length; i++) data[i] = i % 251;
    const sample = new File([data], '分块测试.zip');
    const saved = await app.giveFile(sample);
    action = 'cancelled';
    const cancelled = !await app.giveFile(sample);
    action = 'failed';
    const failed = await app.giveFile(sample).then(() => false, e => e.message.includes('文件不完整'));
    return {back, atRoot, theme, preferences, manual, pages:book.pages, shelf:app.shelves.find(s => s.id===book.shelf)?.name,
      section:book.section, saved, cancelled, failed, captures, updates,
      updater: { previewDisabled, startupCurrent, checkLabel, checking, current, network, chineseNotes, english, reopened, progress,
        cancelledDownload, downloadFailed, verifying, verificationFailed, permission, installing, cancelledInstall,
        installFailed, installed } };
  }, { release: nextRelease, newerRelease });
  const {captures, ...checks} = result;
  console.log('消息和归架', JSON.stringify(checks));
  assert(checks.back && checks.atRoot && checks.saved && checks.cancelled && checks.failed);
  assert(checks.manual);
  assert.deepEqual(checks.preferences, ['preferences:en:system', 'preferences:zh-CN:system',
    'preferences:zh-CN:light', 'preferences:zh-CN:system', 'preferences:en:system', 'preferences:zh-CN:system']);
  assert.deepEqual(checks.updates, ['check', 'check', 'check', 'check', 'download', 'cancel', 'check', 'download', 'download',
    'check', 'download', 'check', 'install', 'install', 'install', 'install'].map(command => 'update:' + command));
  assert.deepEqual(checks.updater, {
    previewDisabled: true, startupCurrent: { state: 'idle', prompt: false },
    checkLabel: '检查更新', checking: '正在检查更新…', current: '已是最新版本。',
    network: '无法连接更新服务，请检查网络后重试。', chineseNotes: ['改进阅读体验'],
    english: { status: 'Update available', notes: ['Improved reading', '<img src="/unexpected-update-image" alt="unsafe">'],
      version: nextRelease.version, size: '41.5 MB', unsafeElement: false },
    reopened: 'Update available', progress: { max: 41548698, value: 20774349, hidden: false },
    cancelledDownload: 'Download cancelled.', downloadFailed: 'The download failed. Try again.',
    verifying: 'Verifying the update…', verificationFailed: 'The update could not be verified. Check for updates again.',
    permission: 'Allow Folio to install apps in Android settings.', installing: 'Confirm the update in the Android installer.',
    cancelledInstall: 'Installation cancelled.', installFailed: 'Installation failed. Try again.', installed: 'The update is installed.',
  });
  assert.equal(checks.pages,8);
  assert.equal(checks.shelf,'安卓书架');
  assert.equal(checks.section,'读书');
  assert.equal(captures.length,3);
  const buffers = captures.map(x => Buffer.concat(x.chunks.map(s => Buffer.from(s,'base64'))));
  for (let i=0; i<3; i++) assert.equal(buffers[i].length,captures[i].size);
  assert.equal(buffers[0].subarray(0,4).toString('hex'),'504b0304');
  assert.equal(buffers[1].subarray(0,5).toString(),'%PDF-');
  assert.equal(captures[2].chunks.length,3);
  assert(buffers[2].every((b,i) => b === i % 251));
  await writeFile(resolve(qa,'bridge-backup.zip'),buffers[0]);
  await writeFile(resolve(qa,'bridge-export.pdf'),buffers[1]);
  assert.equal(loans.size,0);
  await page.close();

  // 每次用独立页面启动，沿用同一个浏览器上下文中的语言和更新偏好。
  async function startUpdateSession(holdFirstFrame = false, skippedVersion) {
    const session = await newPage();
    await session.bringToFront();
    if (skippedVersion !== undefined) {
      await session.addInitScript(version => localStorage.setItem('folio.skippedVersion', version), skippedVersion);
    }
    const mainScript = Promise.withResolvers();
    if (holdFirstFrame) {
      await session.route('**/js/main.js', async route => {
        await mainScript.promise;
        await route.fallback();
      });
    }
    try {
      await session.goto(origin + '/index.html?dev', { waitUntil: 'commit' });
      await session.waitForFunction(() => !!window.folioAndroidBack);
      await session.evaluate(() => {
        const { port1, port2 } = new MessageChannel();
        const messages = [];
        port1.onmessage = ({ data }) => messages.push(data);
        window.testUpdateBridge = { port: port1, messages };
        window.postMessage('folio-android', location.origin, [port2]);
      });
      if (holdFirstFrame) {
        await session.waitForFunction(() => window.testUpdateBridge.messages.includes('preferences:zh-CN:system'));
        assert.equal(await session.evaluate(() => !!window.folio?.lastRenderT), false);
        assert.deepEqual(await updateMessages(session), [], '首帧前发送了更新检查');
      }
    } finally {
      mainScript.resolve();
    }
    await session.waitForFunction(() => window.folio?.lastRenderT &&
      window.testUpdateBridge.messages.some(data => data.startsWith('#')));
    return session;
  }

  async function expectStartupCheck(session) {
    await session.waitForFunction(() => window.testUpdateBridge.messages.includes('update:check'));
    assert.deepEqual(await updateMessages(session), ['update:check']);
    await sendUpdate(session, 'checking');
  }

  const openAbout = session => session.evaluate(() => { window.folio.ui.openSettings('about'); });
  const dialog = session => session.locator('dialog#android-update-prompt[open]');
  const updateCard = session => session.locator('#android-update');
  const checkButton = session => updateCard(session).locator('.update-actions button').first();
  const switchSelector = 'button#android-auto-update[role="switch"]';
  const skippedRow = session => session.locator('#android-skipped-update');

  async function expectSkippedRow(session, label) {
    const row = skippedRow(session);
    assert.ok(await row.isVisible());
    assert.equal(await row.locator('.skipped-version').innerText(), nextRelease.version);
    const undo = row.locator('button#android-unskip');
    assert.equal(await undo.innerText(), label);
    assert.ok(await undo.isEnabled());
    return undo;
  }

  async function undoSkippedRelease(session, label, autoUpdate) {
    const commands = await updateMessages(session);
    const toggle = session.locator(switchSelector);
    assert.equal(await toggle.getAttribute('aria-checked'), autoUpdate);
    const undo = await expectSkippedRow(session, label);
    await undo.tap();
    await flushUpdateBridge(session);
    assert.equal(await skippedRow(session).isVisible(), false);
    assert.equal(await dialog(session).count(), 0);
    assert.deepEqual(await updateMessages(session), commands);
    assert.equal(await toggle.getAttribute('aria-checked'), autoUpdate);
    assert.deepEqual(await session.evaluate(() => [localStorage.getItem('folio.skippedVersion'),
      localStorage.getItem('folio.autoUpdate')]), [null, autoUpdate]);
  }

  const networkError = await startUpdateSession(true);
  await expectStartupCheck(networkError);
  await sendUpdate(networkError, 'error', { reason: 'network' });
  await flushUpdateBridge(networkError);
  assert.equal(await dialog(networkError).count(), 0);
  await openAbout(networkError);
  assert.equal(await updateCard(networkError).getAttribute('data-update-state'), 'idle');
  assert.equal(await skippedRow(networkError).isVisible(), false);
  assert.deepEqual(await updateMessages(networkError), ['update:check']);
  await networkError.close();

  async function showStartupPrompt(session, language, release = nextRelease) {
    await expectStartupCheck(session);
    await sendUpdate(session, 'available', release);
    const prompt = dialog(session);
    await prompt.waitFor();
    assert.ok(await prompt.evaluate(el => el.matches(':modal') &&
      !window.folio.reader.isOpen && !window.folio.ui.panelMode));
    assert.ok((await prompt.locator('#update-version').innerText()).includes('Folio ' + release.version + ' ·'));
    assert.equal(await prompt.locator('li img').count(), 0);
    const later = prompt.locator('button[data-action="later"]');
    const view = prompt.locator('button[data-action="view"]');
    const skip = prompt.locator('button[data-action="skip"]');
    assert.deepEqual([await later.innerText(), await view.innerText(), await skip.innerText()],
      language === 'zh-CN' ? ['稍后', '查看更新', '跳过此版本'] : ['Later', 'View update', 'Skip this version']);
    return { later, view, skip };
  }

  const dismissed = await startUpdateSession();
  const { later } = await showStartupPrompt(dismissed, 'zh-CN');
  await later.tap();
  await flushUpdateBridge(dismissed);
  assert.equal(await dialog(dismissed).count(), 0);
  assert.equal(await dismissed.evaluate(() => !!window.folio.ui.panelMode), false);
  assert.deepEqual(await updateMessages(dismissed), ['update:check']);
  await dismissed.close();

  const backedOut = await startUpdateSession();
  await showStartupPrompt(backedOut, 'zh-CN');
  assert.equal(await backedOut.evaluate(() => window.folioAndroidBack()), true);
  await flushUpdateBridge(backedOut);
  assert.equal(await dialog(backedOut).count(), 0);
  assert.equal(await backedOut.evaluate(() => !!window.folio.ui.panelMode), false);
  assert.deepEqual(await updateMessages(backedOut), ['update:check']);
  await backedOut.evaluate(() => { window.folio.ui.openSettings(); });
  await backedOut.locator('#android-preferences input[value="en"]').tap();
  assert.equal(await backedOut.locator('html').getAttribute('lang'), 'en');
  await backedOut.close();

  const viewed = await startUpdateSession();
  const { view } = await showStartupPrompt(viewed, 'en');
  await view.tap();
  await flushUpdateBridge(viewed);
  assert.equal(await dialog(viewed).count(), 0);
  assert.equal(await viewed.locator('[data-tab="about"]').getAttribute('aria-selected'), 'true');
  await updateCard(viewed).waitFor();
  assert.equal(await updateCard(viewed).getAttribute('data-update-state'), 'available');
  assert.equal(await updateCard(viewed).locator('.update-version').innerText(), nextRelease.version);
  assert.equal(await checkButton(viewed).innerText(), 'Download and install');
  assert.deepEqual(await updateMessages(viewed), ['update:check']);
  const toggle = viewed.locator(switchSelector);
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.tap();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  assert.equal(await viewed.evaluate(() => localStorage.getItem('folio.autoUpdate')), 'false');
  await viewed.close();

  const optedOut = await startUpdateSession();
  await flushUpdateBridge(optedOut);
  assert.deepEqual(await updateMessages(optedOut), []);
  await openAbout(optedOut);
  const persistedToggle = optedOut.locator(switchSelector);
  assert.equal(await persistedToggle.getAttribute('aria-checked'), 'false');
  await checkButton(optedOut).tap();
  await optedOut.waitForFunction(() => window.testUpdateBridge.messages.includes('update:check'));
  await sendUpdate(optedOut, 'checking');
  await sendUpdate(optedOut, 'available', nextRelease);
  await flushUpdateBridge(optedOut);
  assert.equal(await updateCard(optedOut).getAttribute('data-update-state'), 'available');
  assert.equal(await dialog(optedOut).count(), 0);
  assert.equal(await checkButton(optedOut).innerText(), 'Download and install');
  assert.deepEqual(await updateMessages(optedOut), ['update:check']);
  await persistedToggle.tap();
  assert.equal(await persistedToggle.getAttribute('aria-checked'), 'true');
  assert.equal(await optedOut.evaluate(() => localStorage.getItem('folio.autoUpdate')), 'true');
  await optedOut.close();

  // 检查未结束时主动点击，只接管已有请求。关闭开关则丢弃已排队的旧结果。
  const manual = await startUpdateSession();
  await expectStartupCheck(manual);
  await openAbout(manual);
  await checkButton(manual).tap();
  await sendUpdate(manual, 'error', { reason: 'network' });
  await flushUpdateBridge(manual);
  assert.equal(await updateCard(manual).getAttribute('data-update-state'), 'error');
  assert.deepEqual(await updateMessages(manual), ['update:check']);
  await manual.close();

  const cancelled = await startUpdateSession();
  await expectStartupCheck(cancelled);
  await openAbout(cancelled);
  await cancelled.locator(switchSelector).tap();
  await checkButton(cancelled).tap();
  await sendUpdate(cancelled, 'available', nextRelease);
  await sendUpdate(cancelled, 'checking');
  await sendUpdate(cancelled, 'current');
  await flushUpdateBridge(cancelled);
  assert.equal(await updateCard(cancelled).getAttribute('data-update-state'), 'current');
  assert.equal(await dialog(cancelled).count(), 0);
  assert.deepEqual(await updateMessages(cancelled), ['update:check', 'update:cancel', 'update:check']);
  await cancelled.locator(switchSelector).tap();
  await cancelled.close();

  // 启动结果到达时按键仍在按下状态，松手不得自动下载。
  const held = await startUpdateSession();
  await expectStartupCheck(held);
  await openAbout(held);
  await checkButton(held).focus();
  await held.keyboard.down('Space');
  await sendUpdate(held, 'available', nextRelease);
  await held.locator('#android-update[data-update-state="available"]').waitFor();
  await held.keyboard.up('Space');
  await flushUpdateBridge(held);
  assert.equal(await dialog(held).count(), 0);
  assert.deepEqual(await updateMessages(held), ['update:check']);
  await held.close();

  // 原生扫描文件时延后提示，扫描结束后也不能抢走笔记输入焦点。
  const busy = await startUpdateSession();
  await expectStartupCheck(busy);
  await busy.evaluate(() => window.testUpdateBridge.port.postMessage('read-start'));
  await sendUpdate(busy, 'available', nextRelease);
  await flushUpdateBridge(busy);
  assert.equal(await dialog(busy).count(), 0);
  await busy.evaluate(() => {
    const field = document.getElementById('note-in');
    field.hidden = false;
    field.focus();
    window.testUpdateBridge.port.postMessage('read-error');
  });
  await flushUpdateBridge(busy);
  assert.equal(await busy.evaluate(() => document.activeElement.id), 'note-in');
  await busy.evaluate(() => { document.getElementById('note-in').hidden = true; });
  await dialog(busy).waitFor();
  await busy.keyboard.press('Escape');
  await dialog(busy).waitFor({ state: 'hidden' });
  assert.deepEqual(await updateMessages(busy), ['update:check']);
  await busy.close();

  async function expectManualRelease(session, commands) {
    await sendUpdate(session, 'available', nextRelease);
    await flushUpdateBridge(session);
    assert.equal(await dialog(session).count(), 0);
    assert.equal(await updateCard(session).getAttribute('data-update-state'), 'available');
    const version = updateCard(session).locator('.update-version');
    assert.ok(await version.isVisible());
    assert.equal(await version.innerText(), nextRelease.version);
    assert.ok(await checkButton(session).isVisible());
    assert.ok(await checkButton(session).isEnabled());
    assert.equal(await checkButton(session).innerText(), 'Download and install');
    assert.equal(await session.locator(switchSelector).getAttribute('aria-checked'), 'true');
    assert.deepEqual(await updateMessages(session), commands);
  }

  async function checkSkippedRelease(session) {
    await openAbout(session);
    await expectSkippedRow(session, 'Undo skip');
    await updateCard(session).getByRole('button', { name: /^(Check for updates|Check again)$/ }).tap();
    await session.waitForFunction(() => window.testUpdateBridge.messages.filter(data => data === 'update:check').length >= 2);
    await sendUpdate(session, 'checking');
    await expectManualRelease(session, ['update:check', 'update:check']);
    await expectSkippedRow(session, 'Undo skip');
  }

  // 从真实触控跳过，随后手动检查也能看到同一版本并使用下载入口。
  const skipped = await startUpdateSession();
  const { skip } = await showStartupPrompt(skipped, 'en');
  await skip.tap();
  await flushUpdateBridge(skipped);
  assert.equal(await dialog(skipped).count(), 0);
  assert.equal(await skipped.evaluate(() => !!window.folio.ui.panelMode), false);
  assert.deepEqual(await updateMessages(skipped), ['update:check']);
  await checkSkippedRelease(skipped);
  await skipped.close();

  // 同一浏览器上下文中的新页面模拟重启。手动检查后仍应静默处理同一版本。
  const restarted = await startUpdateSession();
  await expectStartupCheck(restarted);
  await sendUpdate(restarted, 'available', nextRelease);
  await flushUpdateBridge(restarted);
  assert.equal(await dialog(restarted).count(), 0);
  assert.deepEqual(await updateMessages(restarted), ['update:check']);
  await checkSkippedRelease(restarted);
  await restarted.close();

  const skippedTakeover = await startUpdateSession();
  await expectStartupCheck(skippedTakeover);
  await openAbout(skippedTakeover);
  await checkButton(skippedTakeover).tap();
  await expectManualRelease(skippedTakeover, ['update:check']);
  await checkButton(skippedTakeover).tap();
  await flushUpdateBridge(skippedTakeover);
  assert.deepEqual(await updateMessages(skippedTakeover), ['update:check', 'update:download']);
  await skippedTakeover.close();

  const newer = await startUpdateSession();
  const { later: dismissNewer } = await showStartupPrompt(newer, 'en', newerRelease);
  await flushUpdateBridge(newer);
  assert.deepEqual(await updateMessages(newer), ['update:check']);
  await dismissNewer.tap();
  await openAbout(newer);
  await undoSkippedRelease(newer, 'Undo skip', 'true');
  await newer.close();

  // 取消跳过后的首次启动仍会提示同一版本。再次跳过后，关闭自动检查并切换语言。
  const restored = await startUpdateSession();
  const { skip: skipAgain } = await showStartupPrompt(restored, 'en');
  await skipAgain.tap();
  await openAbout(restored);
  await restored.locator(switchSelector).tap();
  await restored.locator('[data-tab="app"]').tap();
  await restored.locator('#android-preferences input[value="zh-CN"]').tap();
  await restored.close();

  const disabledWithSkip = await startUpdateSession();
  await flushUpdateBridge(disabledWithSkip);
  assert.deepEqual(await updateMessages(disabledWithSkip), []);
  await openAbout(disabledWithSkip);
  await undoSkippedRelease(disabledWithSkip, '取消跳过', 'false');
  const installedVersion = await disabledWithSkip.evaluate(() => window.folioReleases[0].version);
  await disabledWithSkip.close();

  // 模拟覆盖升级后留在本机的记录，已安装的版本和更早的版本都不显示。
  for (const version of [installedVersion, '1.0.13']) {
    const stale = await startUpdateSession(false, version);
    await openAbout(stale);
    assert.equal(await skippedRow(stale).isVisible(), false, `关于页显示了失效的跳过版本 ${version}`);
    await stale.close();
  }

  assert.deepEqual(errors,[]);
  console.log('跳过版本跨启动生效、同版本可手动查看和下载、较新版本再次提示通过');
  console.log('关于页中英文取消跳过、关闭自动检查时取消跳过、下次启动恢复提示、已安装和旧版本隐藏通过');
  console.log('手动接管、关闭后重查、按住检查键、扫描和笔记输入期间延后提醒通过');
  console.log('启动检查、静默结果、中英文提示、查看更新和开关跨启动验证通过');
  console.log('通过，备份、PDF、三段传输的字节数',buffers.map(b => b.length));
} finally {
  if (errors.length) console.error('加载异常',errors.slice(0,5));
  await browser.close();
}
