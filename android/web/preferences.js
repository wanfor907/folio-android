// 在主场景创建前确定界面语言和外观。偏好随 Folio 既有的备份机制一起保存。
(() => {
  'use strict';
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const languages = ['zh-CN', 'en'];
  const appearances = ['system', 'light', 'dark'];
  const updateMessages = {
    idle: ['', ''],
    checking: ['正在检查更新…', 'Checking for updates…'],
    current: ['已是最新版本。', 'Folio is up to date.'],
    available: ['发现新版本', 'Update available'],
    starting: ['正在开始下载…', 'Starting download…'],
    downloading: ['正在下载更新…', 'Downloading update…'],
    cancelling: ['正在取消下载…', 'Cancelling download…'],
    verifying: ['正在校验安装包…', 'Verifying the update…'],
    ready: ['安装包已校验，可以安装。', 'The update is verified and ready to install.'],
    permission: ['请在 Android 设置中允许 Folio 安装应用。', 'Allow Folio to install apps in Android settings.'],
    opening: ['正在打开安装程序…', 'Opening the installer…'],
    installing: ['请在 Android 安装界面确认更新。', 'Confirm the update in the Android installer.'],
    installed: ['更新已安装。', 'The update is installed.'],
    cancelled: ['下载已取消。', 'Download cancelled.'],
    installCancelled: ['安装已取消。', 'Installation cancelled.'],
    unsupported: ['请在 Folio 安卓版中检查更新。', 'Check for updates in the Android app.'],
    error: ['更新失败，请重试。', 'The update failed. Try again.'],
  };
  const updateErrors = {
    network: ['无法连接更新服务，请检查网络后重试。', 'Could not reach the update service. Check your connection and try again.'],
    invalid: ['无法读取更新信息，请重新检查。', 'Could not read the update information. Check again.'],
    download: ['下载失败，请重试。', 'The download failed. Try again.'],
    verify: ['安装包校验失败，请重新检查更新。', 'The update could not be verified. Check for updates again.'],
    install: ['安装失败，请重试。', 'Installation failed. Try again.'],
    storage: ['设备存储空间不足。请释放空间后重试。', 'There is not enough storage. Free up space and try again.'],
    busy: ['已有更新操作在进行，请稍后重试。', 'An update is in progress. Try again shortly.'],
  };
  const updateButtons = {
    check: ['检查更新', 'Check for updates'],
    recheck: ['重新检查', 'Check again'],
    download: ['下载并安装', 'Download and install'],
    retryDownload: ['重试下载', 'Retry download'],
    cancel: ['取消下载', 'Cancel download'],
    install: ['安装更新', 'Install update'],
    retryInstall: ['重试安装', 'Retry installation'],
    permission: ['允许安装', 'Allow installation'],
  };
  const updateActions = {
    idle: 'check', current: 'recheck', available: 'download', downloading: 'cancel',
    ready: 'install', permission: 'permission',
  };
  const updateCommands = {
    check: 'check', recheck: 'check', download: 'download', retryDownload: 'download',
    cancel: 'cancel', install: 'install', retryInstall: 'install', permission: 'install',
  };
  const pendingUpdates = { check: 'checking', download: 'starting', cancel: 'cancelling', install: 'opening' };
  const nativeUpdateStates = new Set(['checking', 'current', 'available', 'downloading', 'verifying',
    'ready', 'permission', 'installing', 'cancelled', 'error', 'installed']);
  let update = { state: 'idle' };
  let sendUpdate;
  let startup;
  const read = (key, choices, fallback) => {
    try {
      const value = localStorage.getItem('folio.' + key);
      if (choices.includes(value)) return value;
    } catch { /* 存储不可用时仍可使用默认外观。 */ }
    return fallback;
  };
  const save = (key, value) => {
    try { localStorage.setItem('folio.' + key, value); }
    catch { window.folio?.ui?.toast(root.lang === 'zh-CN' ? '此设置仅在本次使用时生效' : 'This setting will only last for this session'); }
  };

  root.lang = read('language', languages, /^zh\b/i.test(navigator.language) ? 'zh-CN' : 'en');
  root.dataset.appearance = read('appearance', appearances, 'system');
  let autoUpdate = read('autoUpdate', ['true', 'false'], 'true') === 'true';

  // 保留已有的日间墙面和深色书页偏好，夜间可在「灯光与环境」中单独调整。
  function applyAppearance() {
    const mode = root.dataset.appearance;
    const night = mode === 'system' ? window.folioSystemDark ?? system.matches : mode === 'dark';
    const scheme = night ? 'dark' : 'light';
    if (root.dataset.scheme === scheme) return;
    root.dataset.scheme = scheme;
    const app = window.folio;
    if (!app) return;
    app.theme = preferences.wall;
    if (!app.lighting) return;
    app.ownWall = false;
    app.shelf?.ghosts.forEach(({ mat }, i) => mat.color.setHex(preferences.ghostTone(i)));
    app.setTable();
    app.reTheme();
    app.ui.syncLight(app.lighting);
  }

  function applyLanguage(lang) {
    root.lang = lang;
    window.folioLocale.setLanguage(lang);
    const app = window.folio;
    // 用户创建的书架、书名和章节名保持原文。只更新应用生成的分组与书柜标题。
    if (['shelves', 'author', 'status'].includes(app.group)) {
      if (app.reader.isOpen) app.libraryDirty = true;
      else app.arrange();
    } else app.bookcase.stale();
    app.invalidate();
  }

  function updateAction() {
    if (update.state === 'error') {
      if (update.ready) return 'retryInstall';
      return update.reason === 'download' ? 'retryDownload' : 'recheck';
    }
    if (update.state === 'cancelled') return update.ready ? 'retryInstall' : 'recheck';
    return updateActions[update.state];
  }

  function renderNotes(notes) {
    const items = Array.isArray(update[root.lang]) ? update[root.lang].filter(item => typeof item === 'string') : [];
    notes.hidden = !items.length;
    if (notes.children.length === items.length && items.every((item, i) => notes.children[i].textContent === item)) return;
    notes.replaceChildren(...items.map(item => {
      const row = document.createElement('li');
      row.textContent = item;
      return row;
    }));
  }

  function renderUpdate() {
    const card = document.getElementById('android-update');
    if (!card) return;
    const lang = root.lang === 'zh-CN' ? 0 : 1;
    const { state, version, size, received } = update;
    const status = card.querySelector('[role="status"]');
    const message = !sendUpdate ? updateMessages.unsupported : state === 'error'
      ? (Object.hasOwn(updateErrors, update.reason) ? updateErrors[update.reason] : updateMessages.error)
      : updateMessages[state === 'cancelled' && update.ready ? 'installCancelled' : state];
    if (status.textContent !== message[lang]) status.textContent = message[lang];
    card.dataset.updateState = state;

    const release = card.querySelector('.update-release');
    release.hidden = typeof version !== 'string' || !version;
    if (!release.hidden) {
      const title = release.querySelector('b');
      if (title.textContent !== version) title.textContent = version;
      const fileSize = release.querySelector('.update-size');
      const sizeText = Number.isFinite(size) && size > 0 ? updateSize(size) : '';
      if (fileSize.textContent !== sizeText) fileSize.textContent = sizeText;
      renderNotes(release.querySelector('ul'));
    }

    const meter = card.querySelector('.update-meter');
    meter.hidden = !['downloading', 'cancelling'].includes(state) || !Number.isFinite(size) || size <= 0;
    if (!meter.hidden) {
      const progress = meter.querySelector('progress');
      const bytes = Number.isFinite(received) ? Math.min(size, Math.max(0, received)) : 0;
      progress.max = size;
      progress.value = bytes;
      meter.querySelector('span').textContent = `${updateSize(bytes)} / ${updateSize(size)}`;
    }

    let button = card.querySelector('button');
    const action = updateAction();
    // 检查期间按下的触控或空格键，不能在松开时触发新出现的下载操作。
    if (button.dataset.action === 'check' && action === 'download') {
      const fresh = button.cloneNode(false);
      button.replaceWith(fresh);
      button = fresh;
    }
    button.onclick = () => requestUpdate();
    const buttonFocused = document.activeElement === button;
    button.dataset.action = action || '';
    button.hidden = !action;
    button.disabled = !sendUpdate;
    if (action && button.textContent !== updateButtons[action][lang]) button.textContent = updateButtons[action][lang];
    // 已发现的发布可能被撤下，重试原操作时也应能重新查询最新版本。
    const recheck = card.querySelector('.update-recheck');
    recheck.hidden = !['download', 'retryDownload', 'install', 'retryInstall', 'permission'].includes(action);
    recheck.disabled = recheck.hidden || !sendUpdate;
    if (button.hidden && buttonFocused) status.focus({ preventScroll: true });
    if (!button.hidden && !button.disabled && document.activeElement === status) button.focus({ preventScroll: true });
  }

  function updateSize(bytes) {
    return (bytes / 1e6).toLocaleString(root.lang, { maximumFractionDigits: 1 }) + ' MB';
  }

  function skippedVersion() {
    // 旧版的跳过记录会随覆盖安装和书库备份保留，只显示比本机更新的有效版本。
    try {
      const version = localStorage.getItem('folio.skippedVersion');
      if (/^\d{1,9}(?:\.\d{1,9}){2}$/.test(version) &&
          version.localeCompare(window.folioReleases[0].version, 'en', { numeric: true }) > 0) return version;
    } catch { /* 无法读取偏好时，正常提醒可用的更新。 */ }
    return null;
  }

  function checkOnStartup(transferring) {
    if (!autoUpdate || !sendUpdate || startup || update.state !== 'idle') return;
    startup = { state: 'checking', transferring };
    sendUpdate('check');
  }

  function showStartupUpdate() {
    if (startup?.state !== 'available') return;
    const { ui, importing, backing } = window.folio;
    // 用户已在查看更新详情时，直接在原位置显示结果。
    if (ui.panelMode === 'settings' && document.querySelector('#android-about:not([hidden])')) {
      startup = null;
      return;
    }
    // 安卓冷启动时可见的 WebView 也可能尚无输入焦点，不能等第一次触摸才提示。
    if (document.hidden) {
      document.addEventListener('visibilitychange', showStartupUpdate, { once: true });
      return;
    }
    // 等用户收起面板或结束笔记，避免弹窗抢走输入焦点。
    const panel = ui.panelMode ? ui.panel : ui.popped ? document.getElementById(ui.popped.id)
      : document.getElementById('note-in');
    if (panel && !panel.hidden) {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        showStartupUpdate();
      });
      observer.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
      return;
    }
    if (importing || backing || startup.transferring()) {
      setTimeout(showStartupUpdate, 500);
      return;
    }
    startup = null;
    const zh = root.lang === 'zh-CN';
    const { version, size } = update;
    const prompt = document.createElement('dialog');
    prompt.id = 'android-update-prompt';
    prompt.setAttribute('aria-labelledby', 'update-title');
    prompt.setAttribute('aria-describedby', 'update-version');
    prompt.innerHTML = `
      <header><img src="icons/icon-192.png" alt="" width="48" height="48">
        <div><h2 id="update-title">${updateMessages.available[zh ? 0 : 1]}</h2>
          <div id="update-version"></div></div>
      </header>
      <ul></ul>
      <div class="update-actions">
        <button type="button" data-action="later" autofocus>${zh ? '稍后' : 'Later'}</button>
        <button type="button" data-action="view">${zh ? '查看更新' : 'View update'}</button>
        <button type="button" data-action="skip">${zh ? '跳过此版本' : 'Skip this version'}</button>
      </div>`;
    prompt.querySelector('#update-version').textContent = `Folio ${version} · ${updateSize(size)}`;
    renderNotes(prompt.querySelector('ul'));
    // 模态框内的快捷键不应翻页或关闭正在阅读的书。
    prompt.addEventListener('keydown', event => event.stopPropagation());
    prompt.addEventListener('close', () => prompt.remove(), { once: true });
    prompt.querySelector('[data-action="later"]').onclick = () => prompt.close();
    prompt.querySelector('[data-action="view"]').onclick = () => {
      prompt.close();
      ui.openSettings('about');
    };
    prompt.querySelector('[data-action="skip"]').onclick = () => {
      prompt.close();
      save('skippedVersion', version);
      update = { state: 'idle' };
      renderUpdate();
    };
    document.body.append(prompt);
    prompt.showModal();
  }

  function requestUpdate(action = updateAction()) {
    const command = updateCommands[action];
    if (!command || !sendUpdate) return;
    update = { ...(command === 'check' ? {} : update), state: pendingUpdates[command] };
    renderUpdate();
    // 手动检查可接管同一笔请求，不向原生端重复发送。
    if (startup?.state === 'checking' && command === 'check') {
      startup = null;
      return;
    }
    sendUpdate(command);
  }

  function receiveUpdate(info) {
    if (!nativeUpdateStates.has(info?.state)) return;
    if (startup) {
      if (info.state === 'checking') return;
      // 只过滤自动检查的同一版本。手动检查（含接管启动请求）仍显示完整结果。
      if (startup.state !== 'checking' || info.state !== 'available' || !info.version ||
          skippedVersion() === info.version) {
        startup = null;
        return;
      }
      startup.state = 'available';
      update = info;
      renderUpdate();
      showStartupUpdate();
      return;
    }
    // 取消请求发出后，忽略已经排队的下载进度，等原生返回结果。
    if (update.state === 'cancelling' && info.state === 'downloading') return;
    update = info;
    renderUpdate();
  }

  // 日志由构建脚本核对清单后写入安装包，切换语言时直接复用本地数据。
  function renderAbout(pane, icons) {
    const releases = window.folioReleases;
    const zh = root.lang === 'zh-CN';
    pane.lang = root.lang;
    pane.innerHTML = `
      <header><img src="icons/icon-192.png" alt="" width="60" height="60">
        <div><strong>Folio</strong><div class="app-version"></div></div>
      </header>
      <div id="android-update">
        <p class="update-status" role="status" tabindex="-1"></p>
        <div class="update-release" hidden>
          <div><b class="update-version"></b><span class="update-size"></span></div>
          <ul aria-label="${zh ? '新版本更新说明' : 'What’s new in the update'}"></ul>
        </div>
        <div class="update-meter" hidden>
          <progress aria-label="${zh ? '下载进度' : 'Download progress'}"></progress>
          <span aria-hidden="true"></span>
        </div>
        <div class="update-actions">
          <button type="button" aria-describedby="${pane.id}-update-status"></button>
          <button type="button" class="update-recheck" hidden>${updateButtons.recheck[zh ? 0 : 1]}</button>
        </div>
      </div>
      <div class="line auto-update">
        <label for="android-auto-update">${zh ? '启动时自动检查更新' : 'Check for updates at launch'}</label>
        <button type="button" class="switch" id="android-auto-update" role="switch" aria-checked="${autoUpdate}"></button>
      </div>
      <div class="line" id="android-skipped-update" hidden>
        <div id="android-skipped-label">${zh ? '已跳过的版本' : 'Skipped version'}<b class="skipped-version"></b></div>
        <button type="button" id="android-unskip" aria-describedby="android-skipped-label">${zh ? '取消跳过' : 'Undo skip'}</button>
      </div>
      <h3>${zh ? '更新日志' : 'Release notes'}</h3>
      <div class="release-list"></div>`;
    pane.querySelector('.app-version').textContent = (zh ? '当前版本 ' : 'Version ') + releases[0].version;
    const updateCard = pane.querySelector('#android-update');
    updateCard.querySelector('.update-status').id = `${pane.id}-update-status`;
    updateCard.querySelector('.update-recheck').addEventListener('click', () => requestUpdate('recheck'));
    const toggle = pane.querySelector('#android-auto-update');
    pane.querySelector('#android-unskip').addEventListener('click', () => {
      try { localStorage.removeItem('folio.skippedVersion'); }
      catch {
        window.folio.ui.toast(zh ? '取消跳过失败，请重试' : 'Could not undo the skip. Try again.');
        return;
      }
      pane.querySelector('#android-skipped-update').hidden = true;
      toggle.focus({ preventScroll: true });
      window.folio.ui.toast(autoUpdate
        ? (zh ? '已恢复更新提醒' : 'Reminders restored.')
        : (zh ? '已取消跳过，自动检查仍关闭' : 'Skip removed. Auto-check is off.'));
    });
    toggle.addEventListener('click', () => {
      autoUpdate = !autoUpdate;
      toggle.setAttribute('aria-checked', String(autoUpdate));
      save('autoUpdate', String(autoUpdate));
      if (!autoUpdate && startup?.state === 'checking') {
        startup.state = 'cancelling';
        sendUpdate('cancel');
      }
    });
    renderUpdate();
    const list = pane.querySelector('.release-list');
    releases.forEach((release, index) => {
      const entry = document.createElement('details');
      entry.open = index < 2;
      entry.innerHTML = `<summary><b></b><time></time>${icons.right}</summary><ul></ul>`;
      // 旧版共用同一三段式版本号，用构建序号区分四个历史安装包。
      entry.querySelector('b').textContent = release.version.replace(/-local\.(\d+)$/, zh ? ' · 构建 $1' : ' · Build $1');
      const date = entry.querySelector('time');
      date.dateTime = date.textContent = release.date;
      const notes = entry.querySelector('ul');
      for (const text of release[pane.lang]) {
        const item = document.createElement('li');
        item.textContent = text;
        notes.append(item);
      }
      list.append(entry);
    });
  }

  function mount(body, icons) {
    const tabs = body.querySelector('[role="tablist"]');
    tabs.classList.add('settings-tabs');
    tabs.insertAdjacentHTML('beforeend', `<button type="button" role="tab" data-tab="about">${icons.info}</button>`);
    const about = document.createElement('div');
    about.id = 'android-about';
    about.dataset.pane = 'about';
    body.append(about);
    const captions = [...tabs.querySelectorAll('[role="tab"]')].map(button => {
      const pane = body.querySelector(`[data-pane="${button.dataset.tab}"]`);
      button.id = 'tab-' + button.dataset.tab;
      pane.id ||= 'pane-' + button.dataset.tab;
      button.setAttribute('aria-controls', pane.id);
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', button.id);
      button.removeAttribute('aria-label');
      const caption = document.createElement('span');
      button.append(caption);
      return caption;
    });

    // 使用原生单选框，让键盘、朗读服务以及触屏共享同一组状态。
    const section = document.createElement('section');
    section.id = 'android-preferences';
    section.innerHTML = `
      <fieldset><legend></legend><div class="language-options">
        <label><input type="radio" name="language" value="zh-CN"><span lang="zh-CN">简体中文</span></label>
        <label><input type="radio" name="language" value="en"><span lang="en">English</span></label>
      </div></fieldset>
      <fieldset><legend></legend><div class="appearance-options">
        ${appearances.map(mode => `<label><input type="radio" name="appearance" value="${mode}">
          <i aria-hidden="true"><b></b></i><span></span></label>`).join('')}
      </div></fieldset>`;
    body.querySelector('[data-pane="app"]').prepend(section);
    const [languageTitle, appearanceTitle] = section.querySelectorAll('legend');
    const options = section.querySelectorAll('.appearance-options span');
    function labels() {
      const zh = root.lang === 'zh-CN';
      const tabNames = zh ? ['通用', '帮助', '关于'] : ['General', 'Help', 'About'];
      captions.forEach((span, index) => { span.textContent = tabNames[index]; });
      languageTitle.textContent = zh ? '界面语言' : 'Language';
      appearanceTitle.textContent = zh ? '外观' : 'Appearance';
      const names = zh ? ['跟随系统', '白天', '夜间'] : ['System', 'Light', 'Dark'];
      options.forEach((span, index) => { span.textContent = names[index]; });
    }
    labels();
    for (const radio of section.querySelectorAll('input')) {
      radio.checked = radio.value === (radio.name === 'language' ? root.lang : root.dataset.appearance);
    }
    section.addEventListener('change', ({ target }) => {
      const { name, value } = target;
      if (name === 'language' && languages.includes(value)) {
        save(name, value);
        applyLanguage(value);
        labels();
      } else if (name === 'appearance' && appearances.includes(value)) {
        save(name, value);
        root.dataset.appearance = value;
        applyAppearance();
      }
    });
    return tab => {
      body.scrollTop = 0;
      if (tab === 'about') {
        if (startup?.state === 'available') startup = null;
        if (about.lang !== root.lang) renderAbout(about, icons);
        const version = skippedVersion();
        about.querySelector('.skipped-version').textContent = version || '';
        about.querySelector('#android-skipped-update').hidden = !version;
      }
    };
  }

  const preferences = window.folioPreferences = {
    get night() { return root.dataset.scheme === 'dark'; },
    get wallKey() { return this.night ? 'nightTheme' : 'theme'; },
    get wall() { return read(this.wallKey, ['light', 'dark', 'color'], root.dataset.scheme); },
    // 仅调整空书架上的示意书，已有书籍仍保留各自的装帧。
    ghostTone(i) {
      const colors = this.night ? [0x343c49, 0x2a3442, 0x414956, 0x303846] :
        [0xdcd9d1, 0xd5d1c8, 0xe0ddd5, 0xd2cec4];
      return colors[i % colors.length];
    },
    mount,
    connectUpdater(send) {
      sendUpdate = send;
      renderUpdate();
    },
    checkOnStartup,
    receiveUpdate,
  };
  applyAppearance();
  system.addEventListener('change', applyAppearance);
  window.addEventListener('folio-system-appearance', applyAppearance);
})();
