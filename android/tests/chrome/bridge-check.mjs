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
const browser = await chromium.launch({
  executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true,
  args: [...(process.env.FOLIO_QA_GPU === '1' ? ['--enable-gpu', '--use-angle=d3d11'] :
    ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:9'],
});
try {
  const context = await browser.newContext({ viewport:{width:408,height:848}, deviceScaleFactor:1,
    hasTouch:true, isMobile:true, locale:'en-US', colorScheme:'light', serviceWorkers:'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(65000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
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
  const result = await page.evaluate(async () => {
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

    const update = (state, detail = {}) => port1.postMessage('update:' + JSON.stringify({ state, ...detail }));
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
    const release = { version: '1.0.12', size: 41548698, 'zh-CN': ['改进阅读体验'],
      en: ['Improved reading', '<img src="/unexpected-update-image" alt="unsafe">'] };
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
    await showUpdate('available', { ...release, version: '1.0.13' });
    await clickUpdate('download', 'Download and install');
    await showUpdate('verifying', release);
    const verifying = updateStatus();
    await showUpdate('error', { ...release, reason: 'verify' });
    const verificationFailed = updateStatus();
    await clickUpdate('check', 'Check again');
    await showUpdate('ready', release);
    await clickUpdate('install', 'Install update');
    await showUpdate('permission', release);
    const permission = updateStatus();
    await clickUpdate('install', 'Allow installation');
    await showUpdate('installing', release);
    const installing = updateStatus();
    await showUpdate('cancelled', { ...release, ready: true });
    const cancelledInstall = updateStatus();
    await clickUpdate('install', 'Retry installation');
    await showUpdate('error', { ...release, reason: 'install', ready: true });
    const installFailed = updateStatus();
    await clickUpdate('install', 'Retry installation');
    await showUpdate('installed', release);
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
      updater: { previewDisabled, checkLabel, checking, current, network, chineseNotes, english, reopened, progress,
        cancelledDownload, downloadFailed, verifying, verificationFailed, permission, installing, cancelledInstall,
        installFailed, installed } };
  });
  const {captures, ...checks} = result;
  console.log('消息和归架', JSON.stringify(checks));
  assert(checks.back && checks.atRoot && checks.saved && checks.cancelled && checks.failed);
  assert(checks.manual);
  assert.deepEqual(checks.preferences, ['preferences:en:system', 'preferences:zh-CN:system',
    'preferences:zh-CN:light', 'preferences:zh-CN:system', 'preferences:en:system', 'preferences:zh-CN:system']);
  assert.deepEqual(checks.updates, ['check', 'check', 'check', 'download', 'cancel', 'check', 'download', 'download',
    'check', 'download', 'check', 'install', 'install', 'install', 'install'].map(command => 'update:' + command));
  assert.deepEqual(checks.updater, {
    previewDisabled: true, checkLabel: '检查更新', checking: '正在检查更新…', current: '已是最新版本。',
    network: '无法连接更新服务，请检查网络后重试。', chineseNotes: ['改进阅读体验'],
    english: { status: 'Update available', notes: ['Improved reading', '<img src="/unexpected-update-image" alt="unsafe">'],
      version: '1.0.12', size: '41.5 MB', unsafeElement: false },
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
  assert.deepEqual(errors,[]);
  console.log('通过，备份、PDF、三段传输的字节数',buffers.map(b => b.length));
} finally {
  if (errors.length) console.error('加载异常',errors.slice(0,5));
  await browser.close();
}
