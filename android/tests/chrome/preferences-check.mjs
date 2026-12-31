import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const choice = (page, name, value) =>
  page.locator('#android-preferences input[name="' + name + '"][value="' + value + '"]').tap();

async function shot(page, dir, name) {
  if (!dir) return;
  await page.evaluate(async () => {
    const pending = document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(pending.map(a => a.finished));
  });
  await page.screenshot({ path: resolve(dir, name + '.png'), scale: 'css' });
}

async function appearance(page, mode, scheme) {
  await page.waitForFunction(([mode, scheme]) => {
    const root = document.documentElement;
    return root.dataset.appearance === mode && root.dataset.scheme === scheme &&
      document.body.dataset.theme === scheme && window.folio.lighting.dark === (scheme === 'dark') &&
      window.folio.display.raf === null;
  }, [mode, scheme], { timeout: 20000 });
  const bar = await page.locator('meta[name="theme-color"]').getAttribute('content');
  assert.equal(bar, scheme === 'dark' ? '#000000' : '#e6e3db');
}

async function openAbout(page, language) {
  const name = language === 'zh-CN' ? '关于' : 'About';
  const tab = page.locator('[data-tab="about"]').and(page.getByRole('tab', { name, exact: true }));
  await tab.tap();
  assert.equal(await tab.getAttribute('aria-selected'), 'true');
  const about = page.locator('#android-about[data-pane="about"]');
  await about.waitFor({ state: 'visible' });
  return about;
}

async function checkAbout(about, language, version, changelog) {
  const chinese = language === 'zh-CN';
  const versionText = (await about.locator('.app-version').innerText()).replace(/\s+/g, ' ');
  assert.ok(versionText.includes(`${chinese ? '当前版本' : 'Version'} ${version}`), versionText);
  assert.equal(await about.locator('h3').innerText(), chinese ? '更新日志' : 'Release notes');
  const groups = await about.locator('details').evaluateAll(elements => elements.map(detail => {
    const summary = detail.querySelector('summary');
    return {
      open: detail.open,
      summary: summary?.innerText.replace(/\s+/g, ' '),
      date: summary?.querySelector('time')?.dateTime,
      notes: [...detail.querySelectorAll('li')].map(note => note.textContent),
    };
  }));
  assert.equal(groups.length, changelog.length);
  for (const [index, release] of changelog.entries()) {
    const group = groups[index];
    const releaseVersion = release.version.replace(/-local\.(\d+)$/, chinese ? ' · 构建 $1' : ' · Build $1');
    assert.ok(group.summary?.includes(releaseVersion), `${language} ${release.version}`);
    assert.equal(group.date, release.date);
    assert.equal(group.open, index < 2);
    assert.deepEqual(group.notes, release[language]);
  }
}

async function checkAboutHistory(page, about) {
  const oldest = about.locator('details').last();
  const summary = oldest.locator('summary');
  const panel = page.locator('#panel-body');
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), '关于页出现横向溢出');
  const note = oldest.locator('li').last();
  assert.ok(await note.isHidden());
  await summary.tap();
  await note.scrollIntoViewIfNeeded();
  assert.ok(await note.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const viewport = el.closest('#panel-body').getBoundingClientRect();
    return rect.top >= viewport.top - 1 && rect.bottom <= viewport.bottom + 1;
  }), '滚动后无法完整查看最早版本的末条说明');
  await summary.tap();
  assert.ok(await note.isHidden());
}

export async function checkPreferences(page, start, dir) {
  const [manifest, changelogText] = await Promise.all([
    readFile(new URL('../../AndroidManifest.xml', import.meta.url), 'utf8'),
    readFile(new URL('../../changelog.json', import.meta.url), 'utf8'),
  ]);
  const version = manifest.match(/\bandroid:versionName="([^"]+)"/)?.[1];
  assert.ok(version, 'AndroidManifest.xml 缺少 versionName');
  const changelog = JSON.parse(changelogText);
  assert.equal(changelog[0]?.version, version);
  const tap = id => page.locator('#' + id).tap();
  const tapApp = () => page.locator('[data-tab="app"]').tap();
  const label = id => page.locator('#' + id).getAttribute('aria-label');
  const text = selector => page.locator(selector).innerText();
  assert.equal(await label('settings-btn'), 'Settings');
  assert.ok(await page.locator('#empty-desktop').isHidden());
  await tap('settings-btn');
  assert.equal(await page.locator('#android-preferences input:checked').count(), 2);
  await shot(page, dir, 'settings-en');
  const englishAbout = await openAbout(page, 'en');
  await checkAbout(englishAbout, 'en', version, changelog);
  await shot(page, dir, 'about-en');
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 690 });
  await checkAboutHistory(page, englishAbout);
  await page.setViewportSize(viewport);
  await tapApp();
  await choice(page, 'language', 'zh-CN');
  assert.equal(await text('#panel-name'), '设置');
  assert.equal(await text('#empty-folder'), '添加文件夹');
  assert.equal(await label('st-back'), '从备份恢复');
  assert.equal(await label('find-btn'), '搜索书库');
  await page.locator('[data-tab="help"]').tap();
  assert.match(await text('.how'), /轻点页面中央/);
  await tapApp();
  await appearance(page, 'system', 'light');
  await shot(page, dir, 'settings-zh');
  const chineseAbout = await openAbout(page, 'zh-CN');
  await checkAbout(chineseAbout, 'zh-CN', version, changelog);
  await shot(page, dir, 'about-zh');
  await page.setViewportSize({ width: 740, height: 326 });
  await checkAboutHistory(page, chineseAbout);
  await page.setViewportSize(viewport);
  await tapApp();
  await page.emulateMedia({ colorScheme: 'dark' });
  await appearance(page, 'system', 'dark');
  await choice(page, 'appearance', 'light');
  await appearance(page, 'light', 'light');
  await choice(page, 'appearance', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await appearance(page, 'dark', 'dark');
  await shot(page, dir, 'settings-night');
  const nightAbout = await openAbout(page, 'zh-CN');
  await checkAbout(nightAbout, 'zh-CN', version, changelog);
  await shot(page, dir, 'about-night');
  await tap('panel-close');
  await shot(page, dir, 'empty-night');
  const spine = () => page.evaluate(() => window.folio.shelf.ghosts[0].mat.color.getHex());
  assert.equal(await spine(), 0x343c49);
  await start(page);
  await appearance(page, 'dark', 'dark');
  assert.equal(await label('settings-btn'), '设置');
  await tap('settings-btn');
  assert.deepEqual(await page.locator('#android-preferences input:checked').evaluateAll(nodes => nodes.map(n => n.value)),
    ['zh-CN', 'dark']);
  await choice(page, 'language', 'en');
  assert.equal(await text('#panel-name'), 'Settings');
  assert.equal(await label('st-back'), 'Bring a backup back');
  assert.equal(await text('#empty-folder'), 'Add a folder');
  await choice(page, 'language', 'zh-CN');
  await choice(page, 'appearance', 'system');
  await appearance(page, 'system', 'light');
  await tap('panel-close');
  await shot(page, dir, 'empty-day');
  assert.equal(await spine(), 0xdcd9d1);
  await tap('add-btn');
  assert.equal(await text('#add-files'), '选择文件');
  await tap('add-btn');
  console.log('中英文、帮助与备份文案、关于页和完整更新日志、系统实时切换、手动优先和重新加载后选中状态通过');
}

export async function checkBookcase(page, dir) {
  const tap = id => page.locator('#' + id).tap();
  const wait = () => page.waitForFunction(() => {
    const { bookcase, display } = window.folio;
    return bookcase.open && bookcase.t === 1 && !bookcase.building && display.raf === null;
  });
  const selected = () => page.evaluate(() => {
    const s = window.folio.shelf;
    return s.entries[s.selected].meta.id;
  });
  const heading = () => page.evaluate(() => {
    const { titles, bookcase } = window.folio;
    const line = titles.shared.line.value;
    return { name: titles.list[0].text, visible: titles.group.visible &&
      line - titles.em * 1.08 >= 0 && line + titles.em * .36 < bookcase.head * .8 };
  });
  const before = await selected();
  await tap('case-btn');
  await wait();
  assert.deepEqual(await heading(), { name: '书库', visible: true });
  await shot(page, dir, 'bookcase-day');
  await tap('settings-btn');
  await choice(page, 'language', 'en');
  await choice(page, 'appearance', 'dark');
  await tap('panel-close');
  await wait();
  assert.deepEqual(await heading(), { name: 'Library', visible: true });
  await shot(page, dir, 'bookcase-night');
  assert.equal(await page.locator('#case-btn').getAttribute('aria-label'), 'Bookcase');
  await tap('settings-btn');
  await choice(page, 'language', 'zh-CN');
  await choice(page, 'appearance', 'system');
  await tap('panel-close');
  await wait();
  await tap('case-btn');
  await page.waitForFunction(() => !window.folio.bookcase.on && window.folio.display.raf === null);
  assert.equal(await selected(), before);
  console.log('进入书柜、切换语言和外观、返回后选中的书保持一致');
}

// 一般弹窗由按钮触发。计算无动画时的实际边界，旋转后重新检查两种底栏排布。
export async function checkDockPopovers(page, reading) {
  const boxes = await page.evaluate(reading => {
    const { ui } = window.folio;
    const bar = document.getElementById('bar');
    const tray = document.getElementById('tray');
    const top = tray.hidden ? bar.offsetTop : Math.min(bar.offsetTop, tray.offsetTop);
    const actions = reading ? [() => ui.toggleGoto(true), () => ui.toggleInkPop(true, 'pen')] :
      [() => ui.toggleAddMenu(true), () => ui.toggleArrangePop(true)];
    actions.push(() => ui.toggleLightPop(true));
    return actions.map(open => {
      open();
      const el = document.getElementById(ui.popped.id);
      const x = el.offsetLeft;
      const y = el.offsetTop;
      const result = { id: el.id, x, y, right: innerWidth - x - el.offsetWidth, gap: top - y - el.offsetHeight };
      ui.closePopovers();
      return result;
    });
  }, reading);
  for (const box of boxes) {
    assert.ok(box.y >= 8 && box.x >= 8 && box.right >= 8 && box.gap >= 8,
      '弹窗越界或遮挡底栏 ' + JSON.stringify({ ...page.viewportSize(), ...box }));
  }
}

export async function checkReadingAppearance(page, waitForPaper, dir) {
  const reveal = () => page.evaluate(() => window.folio.ui.pokeChrome(60000));
  const tap = id => page.locator('#' + id).tap();
  await reveal();
  await tap('rb-pages');
  await page.locator('#goto-num').fill('5');
  await page.locator('#goto-num').press('Enter');
  await page.waitForFunction(() => document.getElementById('rb-pages').innerText.trim() === '5');
  await waitForPaper(page);
  await reveal();
  await appearance(page, 'system', 'light');
  await shot(page, dir, 'reading-day');
  const position = () => page.evaluate(() => {
    const r = window.folio.reader;
    return [r.meta.id, r.s, r.pageHere(), r.meta.title, r.meta.bookmarks];
  });
  const before = await position();
  await tap('settings-btn');
  await choice(page, 'language', 'en');
  await choice(page, 'appearance', 'dark');
  await appearance(page, 'dark', 'dark');
  await tap('panel-close');
  await reveal();
  await shot(page, dir, 'reading-night');
  assert.equal(await page.locator('#now-btn').getAttribute('aria-label'), 'Contents and notes');
  assert.deepEqual(await position(), before);
  await page.touchscreen.tap(220, 480);
  await page.waitForFunction(() => window.folio.ui.chromeHidden && getComputedStyle(document.getElementById('bar')).opacity === '0');
  await shot(page, dir, 'reading-focus');
  assert.equal(await page.locator('#bar').evaluate(el => getComputedStyle(el).opacity), '0');
  await page.touchscreen.tap(220, 480);
  await page.waitForFunction(() => !window.folio.ui.chromeHidden);
  await reveal();
  await page.setViewportSize({ width: 842, height: 377 });
  await waitForPaper(page);
  await reveal();
  await shot(page, dir, 'reading-wide-night');
  await page.setViewportSize({ width: 440, height: 960 });
  await waitForPaper(page);
  await reveal();
  await tap('settings-btn');
  await choice(page, 'language', 'zh-CN');
  await choice(page, 'appearance', 'system');
  await appearance(page, 'system', 'light');
  await tap('panel-close');
  assert.equal(await page.locator('#now-btn').getAttribute('aria-label'), '目录与笔记');
  await waitForPaper(page);
  console.log('阅读时切换语言和外观，无须重新开书，书名、页码和书签保持一致', JSON.stringify(before.slice(1)));
}
