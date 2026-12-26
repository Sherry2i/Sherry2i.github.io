/* 右下角统一「百宝箱」抽屉壳与可扩展 Tab 注册中心
 * - 唯一右下方拉手，像素级镜像对齐左下角 #player-toggle-btn
 * - 只读感知音乐播放状态（严禁重复调用 createMediaElementSource）
 */
(() => {
  if (window.SHYI_TOOLBOX) return;

  const tabs = new Map();
  const listeners = new Set();
  let activeTabId = null;
  let drawerOpen = false;
  let rootEl = null;
  let dockEl = null;
  let earBtn = null;
  let drawerEl = null;
  let tabBarEl = null;
  let panelsEl = null;

  function ensureShell() {
    if (rootEl) return;

    rootEl = document.createElement('div');
    rootEl.id = 'shyi-toolbox-root';
    rootEl.className = 'shyi-toolbox-root';
    rootEl.innerHTML = `
      <aside class="shyi-toolbox-dock" id="shyi-toolbox-dock" aria-label="百宝箱抽屉">
        <button
          type="button"
          class="shyi-toolbox-ear"
          id="shyi-toolbox-ear"
          aria-expanded="false"
          aria-controls="shyi-toolbox-drawer"
          aria-label="展开或收起百宝箱"
          data-cursor-type="TIP"
          data-cursor-tip="百宝箱"
        >
          <svg class="shyi-toolbox-ear-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3l2.2 4.6L19 9.8l-4.8 2.2L12 16.6 9.8 12 5 9.8l4.8-2.2z" opacity="0.92"></path>
            <path d="M18.5 16l.9 1.9 1.9.9-1.9.9-.9 1.9-.9-1.9-1.9-.9 1.9-.9z" opacity="0.72"></path>
            <circle cx="5.5" cy="18" r="1.1" fill="currentColor" stroke="none" opacity="0.6"></circle>
          </svg>
        </button>
        <div class="shyi-toolbox-drawer" id="shyi-toolbox-drawer" aria-hidden="true">
          <div class="shyi-toolbox-tabs" id="shyi-toolbox-tabs" role="tablist" aria-label="百宝箱模块切换"></div>
          <div class="shyi-toolbox-panels" id="shyi-toolbox-panels"></div>
        </div>
      </aside>
    `;

    document.body.appendChild(rootEl);
    dockEl = document.getElementById('shyi-toolbox-dock');
    earBtn = document.getElementById('shyi-toolbox-ear');
    drawerEl = document.getElementById('shyi-toolbox-drawer');
    tabBarEl = document.getElementById('shyi-toolbox-tabs');
    panelsEl = document.getElementById('shyi-toolbox-panels');

    earBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(!drawerOpen);
    });

    document.addEventListener('click', (e) => {
      if (!drawerOpen) return;
      if (e.target instanceof Node && !dockEl.contains(e.target)) {
        setOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawerOpen) {
        setOpen(false);
      }
    });

    syncMusicPlayerGeometry();
    window.addEventListener('resize', syncMusicPlayerGeometry, { passive: true });
    window.addEventListener('load', bindMusicObserver, { once: true });
    bindMusicObserver();
  }

  let mpObserved = false;
  function bindMusicObserver() {
    if (mpObserved) return;
    const mp = document.getElementById('music-player');
    if (!mp) return;
    mpObserved = true;
    syncMusicPlayerGeometry();
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncMusicPlayerGeometry).observe(mp, {
        attributes: true,
        attributeFilter: ['class']
      });
    }
    if (typeof ResizeObserver !== 'undefined') {
      const toggleBtn = document.getElementById('player-toggle-btn');
      if (toggleBtn) {
        new ResizeObserver(syncMusicPlayerGeometry).observe(toggleBtn);
      }
    }
  }

  // 与左下角 #player-toggle-btn 严格像素级对齐高度与避让状态
  function syncMusicPlayerGeometry() {
    if (!dockEl || !earBtn) return;
    const mp = document.getElementById('music-player');
    const playerOpen = mp && !mp.classList.contains('player-hidden');
    dockEl.classList.toggle('is-player-open', Boolean(playerOpen));

    const leftEar = document.getElementById('player-toggle-btn');
    if (leftEar) {
      const rect = leftEar.getBoundingClientRect();
      if (rect.height >= 40 && rect.height <= 120) {
        earBtn.style.height = `${Math.round(rect.height)}px`;
      }
    }
  }

  function emitState() {
    const state = { open: drawerOpen, activeTab: activeTabId };
    listeners.forEach((cb) => {
      try {
        cb(state);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  function setOpen(open) {
    ensureShell();
    drawerOpen = Boolean(open);
    dockEl.classList.toggle('is-open', drawerOpen);
    earBtn.setAttribute('aria-expanded', String(drawerOpen));
    drawerEl.setAttribute('aria-hidden', String(!drawerOpen));
    if (drawerOpen) {
      earBtn.removeAttribute('data-cursor-tip');
      earBtn.removeAttribute('data-cursor-type');
      syncMusicPlayerGeometry();
    } else {
      earBtn.setAttribute('data-cursor-type', 'TIP');
      earBtn.setAttribute('data-cursor-tip', '百宝箱');
    }
    emitState();
  }

  function setActiveTab(tabId) {
    ensureShell();
    if (!tabs.has(tabId)) return;
    activeTabId = tabId;
    tabs.forEach((entry, id) => {
      const active = id === tabId;
      entry.tabBtn.classList.toggle('is-active', active);
      entry.tabBtn.setAttribute('aria-selected', String(active));
      entry.panelEl.classList.toggle('is-active', active);
      entry.panelEl.setAttribute('aria-hidden', String(!active));
    });
    emitState();
  }

  function registerTab({ id, label, order = 100, mount }) {
    ensureShell();
    if (tabs.has(id)) return tabs.get(id).panelEl;

    const tabBtn = document.createElement('button');
    tabBtn.type = 'button';
    tabBtn.className = 'shyi-toolbox-tab';
    tabBtn.id = `shyi-toolbox-tab-${id}`;
    tabBtn.setAttribute('role', 'tab');
    tabBtn.setAttribute('aria-selected', 'false');
    tabBtn.setAttribute('aria-controls', `shyi-toolbox-panel-${id}`);
    tabBtn.textContent = label;
    tabBtn.dataset.order = String(order);

    const panelEl = document.createElement('div');
    panelEl.className = 'shyi-toolbox-panel';
    panelEl.id = `shyi-toolbox-panel-${id}`;
    panelEl.setAttribute('role', 'tabpanel');
    panelEl.setAttribute('aria-labelledby', tabBtn.id);
    panelEl.setAttribute('aria-hidden', 'true');

    tabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setActiveTab(id);
    });

    // 按 order 顺序插入 Tab 按钮，保证无论脚本加载先后顺序都稳定
    const existingBtns = Array.from(tabBarEl.children);
    const insertBeforeBtn = existingBtns.find((b) => Number(b.dataset.order || 100) > order);
    if (insertBeforeBtn) {
      tabBarEl.insertBefore(tabBtn, insertBeforeBtn);
    } else {
      tabBarEl.appendChild(tabBtn);
    }
    panelsEl.appendChild(panelEl);

    tabs.set(id, { id, label, order, tabBtn, panelEl });

    if (typeof mount === 'function') {
      mount(panelEl);
    }

    // 默认激活 order 最小的第一个 Tab
    const sorted = Array.from(tabs.values()).sort((a, b) => a.order - b.order);
    if (!activeTabId || activeTabId === sorted[0].id || order < (tabs.get(activeTabId)?.order ?? 999)) {
      setActiveTab(sorted[0].id);
    }
    return panelEl;
  }

  // 只读音乐状态与柔和节拍脉冲（绝不调用 createMediaElementSource，绝不干扰音乐播放）
  function getMusicPulse(timeSec = performance.now() / 1000) {
    const audio = document.getElementById('audio-player');
    const btn = document.getElementById('play-pause-btn');
    const playing = audio
      ? (!audio.paused && !audio.ended && audio.readyState >= 2)
      : (btn?.getAttribute('aria-pressed') === 'true');
    if (!playing) {
      return { playing: false, pulse: 0 };
    }
    const wave = 0.5 + 0.5 * Math.sin(timeSec * 3.6) * 0.65 + 0.35 * Math.sin(timeSec * 7.2 + 0.6) * 0.5;
    return { playing: true, pulse: Math.max(0, Math.min(1, wave)) };
  }

  function focusEar() {
    ensureShell();
    earBtn.focus({ preventScroll: true });
  }

  window.SHYI_TOOLBOX = {
    registerTab,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!drawerOpen),
    isOpen: () => drawerOpen,
    getActiveTab: () => activeTabId,
    setActiveTab,
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getMusicPulse,
    focusEar,
    getRoot: () => {
      ensureShell();
      return rootEl;
    }
  };
})();
