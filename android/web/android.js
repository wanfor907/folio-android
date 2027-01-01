// 为 APK 内的 Folio 页面接入安卓文档选择器、应用更新、设备外观和系统栏。
(() => {
  'use strict';
  if (location.origin !== 'https://appassets.androidplatform.net' || window !== window.top) return;

  window.folioAndroidBack = () => {
    const prompt = document.getElementById('android-update-prompt');
    if (prompt?.open) {
      prompt.close();
      return true;
    }
    const app = window.folio;
    if (!app?.reader) return false;
    const field = document.activeElement;
    if (field?.matches('input, textarea, select')) field.blur();
    if (app.ui.popped || app.ui.panelMode || app.peek || app.reader.isOpen ||
        app.lexicon.on || app.bookcase.on) {
      // 复用原有 Esc 逻辑，依次收起面板、工具、放大镜或书本。
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      return true;
    }
    app.saveNow();
    return false;
  };

  // 安卓先给当前来源传递一个专用消息端口，导出和目录读取都须经过系统选择器。
  window.addEventListener('message', function receive(event) {
    if (event.data !== 'folio-android' || event.ports.length !== 1) return;
    window.removeEventListener('message', receive);
    const port = event.ports[0];
    const root = document.documentElement;
    const text = (chinese, english) => root.lang === 'zh-CN' ? chinese : english;
    let lastPreferences;
    const syncPreferences = () => {
      const { lang, dataset: { appearance } } = root;
      if (!['zh-CN', 'en'].includes(lang) || !['system', 'light', 'dark'].includes(appearance)) return;
      const preferences = 'preferences:' + lang + ':' + appearance;
      if (preferences !== lastPreferences) {
        port.postMessage(preferences);
        lastPreferences = preferences;
      }
    };
    new MutationObserver(syncPreferences).observe(root, {
      attributes: true,
      attributeFilter: ['lang', 'data-appearance'],
    });
    syncPreferences();

    const ready = new Promise((resolve) => {
      const wait = () => {
        if (window.folio?.lastRenderT) resolve(window.folio);
        else setTimeout(wait, 80);
      };
      wait();
    });

    let transfer;
    let readingFiles = 0;
    function save(file) {
      if (transfer) return Promise.reject(new Error(text('已有导出任务正在进行', 'Another export is in progress')));
      return new Promise((resolve, reject) => {
        transfer = { file, resolve, reject, offset: 0 };
        port.postMessage('save:' + JSON.stringify({ name: file.name, size: file.size }));
      });
    }

    // 原版 giveFile 处理 PDF 和整库 ZIP。按回执分块发送，写完并关闭系统文件才报成功。
    async function nextChunk() {
      const item = transfer;
      if (!item) return;
      try {
        const chunk = item.file.slice(item.offset, item.offset + 192 * 1024);
        const data = new Uint8Array(await chunk.arrayBuffer());
        if (item !== transfer) return;
        let binary = '';
        for (let i = 0; i < data.length; i += 8192) {
          binary += String.fromCharCode(...data.subarray(i, i + 8192));
        }
        item.offset += data.length;
        port.postMessage('+' + btoa(binary));
      } catch {
        port.postMessage('abort');
      }
    }

    async function take(entries, folder) {
      const app = await ready;
      const files = [];
      const paths = new Map();
      let failed = 0;
      for (const [index, { path, url }] of entries.entries()) {
        if (folder) {
          const progress = (index + 1) + ' / ' + entries.length;
          app.ui.toast(text('正在读取文件夹 ', 'Reading folder ') + progress, 60000, index / entries.length);
        }
        try {
          const response = await fetch(url, { cache: 'no-store' });
          if (!response.ok) throw new Error('Unavailable document');
          const file = new File([await response.blob()], path.split('/').pop());
          paths.set(file, path);
          files.push(file);
        } catch {
          failed++;
        }
      }
      if (folder) {
        app.ui.hideToast();
        if (files.length || !failed) await app.addFolder(files, (file) => paths.get(file));
      } else if (files.length) {
        // 与桌面端的“打开方式”一致，已在书库中的单本书直接打开。
        let result;
        await app.queueImport(1, async () => {
          const shelf = app.shelf.mode === 'case' ? app.shelf.row.shelfId : null;
          result = await app.takeFiles(files, shelf);
        });
        const book = result?.added[0] || result?.known[0]?.meta;
        if (book) app.openBookById(book.id);
      }
      if (failed) {
        const filesFailed = failed + (failed === 1 ? ' file' : ' files');
        app.ui.toast(text('无法读取 ' + failed + ' 个文件', 'Could not read ' + filesFailed), 4000);
      }
    }

    ready.then((app) => {
      app.pickFolder = () => port.postMessage('folder');
      app.giveFile = save;

      // 等页面画出第一帧，再用网页的真实颜色接管原生启动底色。
      const theme = document.querySelector('meta[name="theme-color"]');
      let lastColor;
      let timer;
      const paintBars = () => {
        timer = 0;
        if (theme.content !== lastColor) {
          lastColor = theme.content;
          port.postMessage(lastColor);
        }
      };
      new MutationObserver(() => {
        if (!timer) timer = setTimeout(paintBars, 100);
      }).observe(theme, { attributes: true, attributeFilter: ['content'] });
      paintBars();

      // 等首帧完成再查询。恢复备份引发的页面重载、切回前台都不算再次启动。
      if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
        window.folioPreferences.checkOnStartup(() => readingFiles > 0 || !!transfer);
      }
    });
    port.onmessage = async ({ data }) => {
      if (typeof data !== 'string') return;
      if (data.startsWith('update:')) {
        let status;
        try { status = JSON.parse(data.slice(7)); }
        catch { return; }
        window.folioPreferences.receiveUpdate(status);
        return;
      }
      if (data === 'system-appearance:dark' || data === 'system-appearance:light') {
        const dark = data === 'system-appearance:dark';
        if (window.folioSystemDark !== dark) {
          window.folioSystemDark = dark;
          window.dispatchEvent(new CustomEvent('folio-system-appearance'));
        }
        return;
      }
      if (data === 'next') return nextChunk();
      if (transfer && ['cancelled', 'saved', 'failed'].includes(data)) {
        const item = transfer;
        transfer = null;
        if (data === 'failed') {
          item.reject(new Error(text('文件不完整，请检查空间和保存位置后重新导出',
            'The file is incomplete. Check the available space and save location, then export again.')));
        } else item.resolve(data === 'saved');
        return;
      }
      if (data === 'read-start') {
        readingFiles++;
        return;
      }
      if (data !== 'read-error' && !data.startsWith('folder:') && !data.startsWith('book:')) return;
      try {
        if (data === 'read-error') throw new Error('Unavailable document');
        await take(JSON.parse(data.slice(data.indexOf(':') + 1)), data.startsWith('folder:'));
      } catch {
        (await ready).ui.toast(text('文件读取失败，请重新选择', 'Could not read the file. Please select it again.'), 4000);
      } finally {
        readingFiles = Math.max(0, readingFiles - 1);
      }
    };
    window.folioPreferences.connectUpdater((action) => {
      if (!['check', 'download', 'cancel', 'install'].includes(action)) return;
      if (action === 'download' || action === 'install') {
        try { window.folio?.saveNow(); }
        catch { /* 更新操作仍可继续，应用退到后台时还会尝试保存。 */ }
      }
      port.postMessage('update:' + action);
    });
  });
})();
