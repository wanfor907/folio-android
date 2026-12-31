#requires -Version 7.0
param([string]$FolioRoot, [string]$Build)
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$copies = @{}

# 按唯一的代码片段修改打包副本。若上游改变实现，明确停止构建，避免部分适配悄悄丢失。
function Add-FolioModuleCopy([string]$name, [System.Collections.IDictionary]$changes, [string]$prefix = '') {
    $source = Join-Path $FolioRoot "js/$name"
    $text = $utf8.GetString([IO.File]::ReadAllBytes($source))
    $eol = if ($text.Contains([char]13)) { [string][char]13 + [char]10 } else { [string][char]10 }
    foreach ($change in $changes.GetEnumerator()) {
        $before = $change.Key.Replace("`r`n", "`n").Replace("`n", $eol).Replace('\n', $eol)
        if ([regex]::Matches($text, [regex]::Escape($before)).Count -ne 1) {
            throw "请复核 $name 上游实现，以下安卓适配片段无法唯一定位。$before"
        }
        $text = $text.Replace($before, $change.Value.Replace('\n', $eol))
    }
    if ($prefix) { $text = $prefix + $eol + $text }
    $target = Join-Path $Build $name
    [IO.File]::WriteAllText($target, $text, $utf8)
    $copies["js/$name"] = $target
}

# WebView 133 使用 PDF.js 原有的 Canvas 路径，避免嵌套 Worker 卡在打开文档的步骤。
Add-FolioModuleCopy 'pdfdoc.js' ([ordered]@{
    'export const PAINTS_ITSELF = /(Chrome|Firefox)\//.test(navigator.userAgent);' = 'export const PAINTS_ITSELF = false;'
})

# 原来的物理动画和光照更新保留，按需申请下一帧。词典重绘无需刷新主书的缓存。
Add-FolioModuleCopy 'main.js' ([ordered]@{
    'this.theme = WALLS.some((w) => w.key === pref(''theme'', ''light'')) ? pref(''theme'', ''light'') : ''light'';' = 'this.theme = window.folioPreferences.wall;'
    'setPref(''theme'', theme);' = 'setPref(window.folioPreferences.wallKey, theme);'
    'title || ''Backup'', 60000' = 'title || window.folioLocale.translate(''Backup''), 60000'
    'this.lexicon.alone && this.ui.chromeHidden && e.clientY < 70' = 'this.lexicon.alone && this.ui.chromeHidden && (e.clientY < 70 || e.clientY > this.height - 70)'
    'this.lexicon.alone && e.pointerType === ''mouse'' && !e.buttons && e.clientY < 80' = 'this.lexicon.alone && e.pointerType === ''mouse'' && !e.buttons && (e.clientY < 80 || e.clientY > this.height - 80)'
    'const dH = bookH / (0.64 * 2 * tanH);' = 'const dH = bookH / (clamp(1 - 136 / h, .38, .64) * 2 * tanH);'
    'const centerPx = h * 0.515;' = 'const centerPx = h * 0.5 - Math.min(14, h * .025);'
    '    this.sayPlace(entry);' = '    this.sayPlace(entry);\n    if (/^#[0-9a-f]{6}$/i.test(entry.look?.cloth)) document.body.style.setProperty(''--binding'', entry.look.cloth);'
    'requestAnimationFrame((t) => this.frame(t));\n    setTimeout(() => this.reader.warm()' = 'this.display = new AndroidDisplay(this);\n    setTimeout(() => this.reader.warm()'
    'requestAnimationFrame((t) => this.frame(t));\n    if (document.hidden) return;' = 'if (document.hidden) return;'
    'r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));' = 'r.setPixelRatio(readingRatio(this.width, this.height));'
    # 旋转或弹出键盘时保留运动中的绘制比例，画布尺寸和比例一次更新。放大镜使用静态精度。
    'const ratio = Math.min(window.devicePixelRatio || 1, 2);' = 'const ratio = readingRatio(w, h, this.display?.moving);'
    'if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);\n    this.renderer.setSize(w, h, false);' = 'this.renderer.setDrawingBufferSize(w, h, ratio);'
    'this.magnifier.setSize(w, h, this.renderer.getPixelRatio(),' = 'this.magnifier.setSize(w, h, readingRatio(w, h),'
    '  invalidate() {\n    this.dirty = Math.max(this.dirty, 2);\n    this.stirred = true;' = '  invalidate(stirred = true) {\n    this.dirty = Math.max(this.dirty, 2);\n    if (stirred) this.stirred = true;\n    this.display?.wake();'
    '    if (this.bookcase.update(dt)) busy = true;' = '    const caseMoving = this.bookcase.update(dt);\n    if (caseMoving) busy = true;'
    '    if (this.dirty > 0) {' = '    this.display.prepare(tms, busy, caseMoving);\n    if (this.dirty > 0) {'
    '          if (toned) continue;' = '          if (toned) {\n            if (this.reader.isOpen && this.reader.meta?.id === cur.id) this.invalidate();\n            continue;\n          }'
    '    if (this.reader.isOpen) this.reader.carrier.step(busy);' = '    if (this.reader.isOpen) this.reader.carrier.step(busy);\n    return busy || beside || lightFps;'
}) "import { AndroidDisplay, readingRatio } from '../display.js';"

Add-FolioModuleCopy 'shelf.js' ([ordered]@{
    'const tone = [0xdcd9d1, 0xd5d1c8, 0xe0ddd5, 0xd2cec4][i % 4];' = 'const tone = window.folioPreferences.ghostTone(i);'
})

# 书名和书柜的长期纹理不能沿用滑动中临时缩小的画布比例。
Add-FolioModuleCopy 'titles.js' ([ordered]@{
    'this.app.renderer.getPixelRatio()' = 'readingRatio(this.app.width, this.app.height)'
    'const top = shelf.headroom();' = 'const cabinet = this.app.bookcase;\n    const top = cabinet?.on && !cabinet.near ? cabinet.head * .74 : shelf.headroom();'
    'const em = Math.round(clamp(Math.min(W * 0.1, (top - bar) * 0.6), 34, 132));' = 'const { em, line } = shelfTitleLayout(W, H, top, bar, UP);'
    'this.shared.line.value = Math.round(top - 18 - em * 0.24 - Math.max(0, top - 190) * 0.12);' = 'this.shared.line.value = line;'
}) "import { readingRatio, shelfTitleLayout } from '../display.js';"
Add-FolioModuleCopy 'bookcase.js' ([ordered]@{
    'app.renderer.getPixelRatio()' = 'readingRatio(app.width, app.height)'
    'this.head = (H < 520 ? 104 : tall ? (W < 640 ? 146 : 176) : 168) + safe;' = 'this.head = Math.min(128, H * .18) + safe;\n    const dock = W <= 640 && H > 560 ? 112 : 72;'
    'see * (1 - this.head / H)' = 'see * (1 - (this.head + dock) / H)'
    'const room = (H - this.head) * wpp;' = 'const room = (H - this.head - dock) * wpp;'
    'this.near = near;' = 'this.near = near;\n    this.app.titles.layout();'
    'app.titles.set(shelf.entries.map((e) => e.meta));' = 'app.titles.layout();\n      app.titles.set(shelf.entries.map((e) => e.meta));'
    'return n.up ? bare(n.name) || ''Shelf'' : ''Library'';' = 'return n.up ? bare(n.name) || window.folioLocale.translate(''Shelf'') : window.folioLocale.translate(''Library'');'
}) "import { readingRatio } from '../display.js';"

# 只翻译程序生成的标签，用户的书架、作者和分区名称不经词表。
Add-FolioModuleCopy 'arrange.js' ([ordered]@{
    'label: shelves.length ? ''Not on a shelf'' : ''All books''' = 'label: window.folioLocale.translate(shelves.length ? ''Not on a shelf'' : ''All books'')'
    'add(s, STATUS_LABEL[s],' = 'add(s, window.folioLocale.translate(STATUS_LABEL[s]),'
    'add(''?'', ''No author'',' = 'add(''?'', window.folioLocale.translate(''No author''),'
})

Add-FolioModuleCopy 'ui-panel.js' ([ordered]@{
    '    this.tabs(body, tab);' = '    const onSettingsTab = window.folioPreferences.mount(body, ICON);\n    this.tabs(body, tab, onSettingsTab);'
})

# 书架、独立词典和阅读模式共有一条底栏，后两种工具盘的显隐不同。
$oldPop = @'
    const el = $(this.popped.id);
    const b = $(this.popped.by).getBoundingClientRect();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const w = el.offsetWidth;
    const top = b.top < H / 2;
    const x = !top ? b.left + b.width / 2 - w / 2 : b.left < W / 2 ? b.left - 4 : b.right - w + 4;
    el.style.left = `${Math.round(clamp(x, 10, Math.max(10, W - w - 10)))}px`;
    el.style.top = top ? `${Math.round(b.bottom + 9)}px` : 'auto';
    el.style.bottom = top ? 'auto' : `${Math.round(H - $('tray').getBoundingClientRect().top + (this.popped.id === 'ink-pop' ? 26 : 10))}px`;
    el.style.setProperty('--from', top ? '-8px' : '8px');
'@
Add-FolioModuleCopy 'ui.js' ([ordered]@{
    $oldPop = '    placeDockPop($(this.popped.id), $(this.popped.by));'
}) "import { placeDockPop } from '../display.js';"

Add-FolioModuleCopy 'ui-book.js' ([ordered]@{
    'placeholder="${esc(chapter(x.page) || ''Bookmark'')}"' = '${chapter(x.page) ? '''' : ''data-default-flag''} placeholder="${esc(chapter(x.page) || ''Bookmark'')}"'
    'Math.round(y + h - el.offsetHeight - 10)' = 'Math.round(Math.max(8, Math.min(y + h, dockTop()) - el.offsetHeight - 10))'
    'const H = window.innerHeight;' = 'const H = dockTop();'
    'over > 8 ? over : under + h < H - 8 ? under : clamp(over, 8, H - h - 8)' = 'clamp(over > 8 ? over : under, 8, Math.max(8, H - h - 8))'
}) "import { dockTop } from '../display.js';"

Add-FolioModuleCopy 'ui-dicts.js' ([ordered]@{
    '    const w = el.offsetWidth;\n    const h = el.offsetHeight;' = '    el.style.maxHeight = Math.max(48, dockTop() - 20) + ''px'';\n    const w = el.offsetWidth;\n    const h = el.offsetHeight;'
    'over > 10 ? over : Math.min(by.bottom + 8, window.innerHeight - h - 10)' = 'clamp(over > 10 ? over : by.bottom + 8, 10, Math.max(10, dockTop() - h - 10))'
}) "import { dockTop } from '../display.js';"

# 原灯光开关继续控制当前外观下的纸张。翻页着色器读取同一份有效值。
Add-FolioModuleCopy 'lighting.js' ([ordered]@{
    'd.dark = !!saved.dark;' = 'd.dark = !!saved.dark;\n        if (typeof saved.nightPaper === ''boolean'') d.nightPaper = saved.nightPaper;'
    'return this.store.dark;' = 'return window.folioPreferences.night ? this.store.nightPaper ?? true : this.store.dark;'
    'this.store.dark = !!on;' = 'this.store[window.folioPreferences.night ? ''nightPaper'' : ''dark''] = !!on;'
    'const dusk = this.store.dark ?' = 'const dusk = this.dark ?'
})

Add-FolioModuleCopy 'lexicon.js' ([ordered]@{
    'invalidate: () => (app.dirty = Math.max(app.dirty, 2)),' = 'invalidate: () => app.invalidate(false),'
})

Add-FolioModuleCopy 'reader-view.js' ([ordered]@{
    'if (!this.alone || !flags.length) return;' = 'if (!this.alone || !flags.length || document.getElementById(''finder'').hidden) return;'
    'document.querySelectorAll(''#bar > :not([hidden])'')' = 'document.querySelectorAll(''#finder:not([hidden])'')'
    '    if (!moves && !this.riding) this.panSoft = SOFT.usual;' = '    if (!moves && !this.riding) {\n      this.panSoft = SOFT.usual;\n      if (!hand) settleView(this);\n    }'
}) "import { settleView } from '../display.js';"

# 从书的中间恢复进度时，开书动画不会经过封面内侧，按需要加载这些页。
Add-FolioModuleCopy 'reader.js' ([ordered]@{
    '        this.requestPage(d.from + 1, 1);\n        this.requestPage(d.from, 1);\n        this.requestPage(d.from - 1, 1);' = '        if (Math.min(this.s, this.sTarget) <= 1) {\n          this.requestPage(d.from + 1, 1);\n          this.requestPage(d.from, 1);\n          this.requestPage(d.from - 1, 1);\n        }'
})

# 只降低翻动时的软阴影贴图开销，避免改变正文抗锯齿、纸张弯曲和阴影权重。
Add-FolioModuleCopy 'airleaf.js' ([ordered]@{
    'new THREE.WebGLRenderTarget(384, 272, { samples: 4, depthBuffer: true,' = 'new THREE.WebGLRenderTarget(320, 226, { samples: 2, depthBuffer: true,'
})

# 保留当前跨页、前后一跨和动画中仍在用的书页。大扫描件不再为远页复制整本 PDF。
Add-FolioModuleCopy 'pages.js' ([ordered]@{
    'app.height * app.renderer.getPixelRatio();' = 'app.height * readingRatio(app.width, app.height);'
    # showPage 可能同步淘汰刚读入的远页，只有仍在缓存中的同一条记录才需要继续补高清图。
    '        this.requestPage(n, priority, height, behind);' = '        if (this.pages.get(n) === rec) this.requestPage(n, priority, height, behind);'
    'this.meta.size > 150e6 || (navigator.hardwareConcurrency || 4) < 4' = 'this.meta.size > 32e6 || (navigator.deviceMemory || 0) < 6 || (navigator.hardwareConcurrency || 4) < 6'
    'const AHEAD = 4;' = 'const AHEAD = 2;'
    '    want.push(l - 4, l - 3);' = '    if ((navigator.deviceMemory || 0) < 4 || this.flights.length || this.fan || this.lifted) return;'
    'if (this.visit === visit && rec && rec.pending) return;' = 'if (this.visit !== visit || rec?.pending) return;'
    '    // page images kept: this spread and two either side (each ≈ 18 MB on the GPU at an iPad''s resolution)\n    const two = this.texH < 2700; // (one of the larger ones: that many more bytes)\n    if (this.pages.size <= (two ? 10 : 7)) return;' = '    // 动画期间先留住下一跨，落页时再回收到相邻六页。\n    const turning = this.phase === ''opening'' || this.flights.length || this.fan;\n    if (this.pages.size <= (turning ? 10 : 6)) return;'
    'const lo = l - (two ? 4 : 2);' = 'const lo = l - 2;'
    'const hi = l + (two ? 5 : 3);' = 'const hi = l + 3;'
}) "import { readingRatio } from '../display.js';"

return $copies
