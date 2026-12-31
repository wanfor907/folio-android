// 仅随安卓 APK 加载。deviceMemory 是设备档位，不是剩余可用内存。
const small = (navigator.deviceMemory || 4) <= 2;
const stillPixels = small ? 2_400_000 : 4_600_000;

export function readingRatio(width, height, moving = false) {
  const area = Math.max(1, width * height);
  const quality = Math.min(window.devicePixelRatio || 1, Math.sqrt(stillPixels / area));
  if (!moving) return quality;
  const budget = small ? 520_000 : 1_950_000;
  return Math.min(quality, Math.max(quality * .72, Math.sqrt(budget / area)));
}

// 主栏移到下方后，书名只使用封面上方的空间，短横屏也不与底栏争位置。
export function shelfTitleLayout(width, height, top, bar, ascent) {
  const gap = Math.min(22, top * .14) + Math.max(0, top - 190) * .12;
  const safe = Math.max(5, bar - 10);
  const available = top - safe - gap;
  const em = Math.max(1, Math.floor(Math.min(132, width * .1, height * .09, available / (ascent + .38))));
  return { em, line: Math.round(top - gap - em * .37) };
}

// 以布局位置为准，避开显隐动画中的临时位移。系统栏与键盘已由原生层扣除。
export function dockTop() {
  const body = document.body;
  if (body.dataset.chrome === 'hidden') {
    return body.hasAttribute('data-tool') ? document.getElementById('tray-mini').offsetTop : innerHeight;
  }
  const bar = document.getElementById('bar');
  const tray = document.getElementById('tray');
  return tray.hidden ? bar.offsetTop : Math.min(bar.offsetTop, tray.offsetTop);
}

export function placeDockPop(el, button) {
  const bounds = button.getBoundingClientRect();
  const bottom = innerHeight - dockTop() + (el.id === 'ink-pop' ? 25 : 10);
  el.style.maxHeight = Math.max(48, innerHeight - bottom - 10) + 'px';
  const width = el.offsetWidth;
  const x = bounds.left + (bounds.width - width) / 2;
  el.style.left = Math.max(10, Math.min(Math.round(x), innerWidth - width - 10)) + 'px';
  el.style.bottom = bottom + 'px';
  el.style.setProperty('--from', '8px');
}

// 上游相机精确比较浮点数。平移和缩放已经肉眼静止时，让它们直接到达终点，
// 避免仅为逐帧缩小远小于一个像素的余差而反复渲染整本书。
export function settleView(view) {
  const { pan, panTarget, zoom, zoomTarget, app } = view;
  if (zoom === zoomTarget && pan.equals(panTarget)) return;
  const pixels = .08 / (window.devicePixelRatio || 1);
  const distance = pixels * view.worldPerPx();
  if (pan.distanceToSquared(panTarget) < distance ** 2 && Math.hypot(view.panVX.v, view.panVY.v) * .04 < distance) {
    pan.copy(panTarget);
    view.panVX.v = view.panVY.v = 0;
  }
  const scale = pixels * zoom / Math.max(1, app.width, app.height);
  if (Math.abs(zoom - zoomTarget) < scale && Math.abs(view.zoomV.v) * .04 < scale) {
    view.zoom = zoomTarget;
    view.zoomV.v = 0;
  }
}

export class AndroidDisplay {
  constructor(app) {
    this.app = app;
    this.raf = null;
    this.sunTimer = null;
    this.busy = false;
    this.moving = false;
    this.until = 0;
    this.motionUntil = 0;
    this.tick = this.tick.bind(this);
    this.wake = this.wake.bind(this);
    // 只在按下时采样一次触点，松手后由 CSS 消退，不给书页动画添加常驻帧。
    document.addEventListener('pointerdown', event => {
      const glass = event.target.closest('#bar .cap, #tray, #bar-name, #empty button, .language-options');
      if (!glass) return;
      const bounds = glass.getBoundingClientRect();
      glass.style.setProperty('--glint-x', (event.clientX - bounds.left) + 'px');
    }, { passive: true, capture: true });
    // 先于上游手势回调唤醒。没有手势、光效和待绘制内容时不轮询。
    for (const event of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'keyup', 'click', 'input', 'change', 'resize']) {
      window.addEventListener(event, this.wake, { passive: true, capture: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return this.wake();
      if (this.raf !== null) cancelAnimationFrame(this.raf);
      this.raf = null;
      clearTimeout(this.sunTimer);
      this.sunTimer = null;
    });
    this.wake();
  }

  wake() {
    if (document.hidden || this.busy || this.raf !== null) return;
    if (this.sunTimer !== null) {
      clearTimeout(this.sunTimer);
      this.sunTimer = null;
    }
    const now = performance.now();
    this.app.lastT = now / 1000;
    this.until = now + 520;
    this.raf = requestAnimationFrame(this.tick);
  }

  tick(time) {
    this.raf = null;
    if (document.hidden) return;
    const app = this.app;
    const { reader, bookcase, lexicon, lighting, palette } = app;
    this.busy = true;
    try {
      const active = app.frame(time);
      // 留出颜色过渡、缩放后高清重绘和纹理上传的收尾时间。
      if (active || app.dirty || settling(reader) || (lexicon.on && settling(lexicon.reader))) this.until = time + 520;
      const preparing = !bookcase.on && !bookcase.fresh && bookcase.used && !reader.isOpen &&
        !lexicon.on && app.metas.length && !app.shelf.dragging;
      // 慢设备上，相邻两帧可能取整为相同的颜色。等墙面真正到达终点再休眠。
      const painting = app.timeScale > 0 && !palette.paint.equals(palette.toPaint);
      if (time < this.until || painting || preparing || lighting.candleLit || this.moving) {
        this.raf = requestAnimationFrame(this.tick);
      } else if (lighting.room === 'sun' && lighting.settings('sun').clock) {
        // 无风时日照按分钟变化，无须为了等下一分钟持续绘图。
        this.sunTimer = setTimeout(() => app.invalidate(), 60010 - Date.now() % 60000);
      }
    } finally {
      this.busy = false;
    }
  }

  prepare(time, busy, caseMoving) {
    const { reader, shelf, renderer, stage, lexicon, magnifier, width, height } = this.app;
    // 手机单页模式下，同一跨页的左右两面只会平移，不会触发纸张翻动。
    const sliding = reader.solo && !reader.zoomed && Math.abs(reader.pan.x - reader.panTarget.x) > 4 * reader.worldPerPx();
    const turning = sliding || reader.flights.length || reader.fan || reader.phase === 'opening' || reader.phase === 'closing';
    const browsing = busy && !reader.isOpen && shelf.entries.length &&
      (caseMoving || shelf.dragging || shelf.rowDragging || Math.abs(shelf.p - shelf.selected) > .025 || Math.abs(shelf.rowPos - shelf.r) > .025);
    const eligible = !lexicon.on && !magnifier.enabled && !reader.tool;
    if (eligible && (turning || browsing)) this.motionUntil = time + 120;
    const moving = eligible && time < this.motionUntil;
    if (this.moving === moving) return;
    this.moving = moving;
    document.body.toggleAttribute('data-book-motion', moving);
    // 落页回调早于书叶同步，收尾时再释放刚刚不再使用的远页。
    if (!moving && !turning && reader.phase === 'reading' && reader.pages.size > 6) reader.evictPages();
    // 只在运动起止切换绘图缓冲。书页纹理独立按静态分辨率生成，不触发布局及 PDF 重排。
    const scale = readingRatio(width, height, moving);
    if (renderer.getPixelRatio() === scale) return;
    renderer.setDrawingBufferSize(width, height, scale);
    stage.stale = true;
    if (lexicon.still) lexicon.still.fresh = false;
    this.app.invalidate();
  }
}

function settling(reader) {
  return reader?.isOpen && (reader.zoomSettleAt || reader.carrier?.jobs.length);
}
