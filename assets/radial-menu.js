/* Radial Emoji Reaction Menu — Vanilla JS (Dark Purple Frosted Glass, Muted, High-FPS)
 * Interaction inspired by Naresh-Khatri/3d-portfolio (MIT License, Copyright (c) 2026 Naresh Khatri).
 */
(() => {
  const MENU_ITEMS = [
    { id: 'love', emoji: '❤️', label: '心动' },
    { id: 'laugh', emoji: '😂', label: '哈哈' },
    { id: 'wow', emoji: '😮', label: '哇哦' },
    { id: 'sad', emoji: '😢', label: '难过' },
    { id: 'angry', emoji: '😡', label: '生气' },
    { id: 'fire', emoji: '🔥', label: '火热' }
  ];

  const RADIUS = 96;
  const EDGE_MARGIN = RADIUS + 44;
  const DEAD_ZONE = 20;
  const MAX_INTENSITY_DIST = 420;
  const COOLDOWN_MS = 1800;
  const COOLDOWN_THRESHOLD = 0.7;
  const HINT_STORAGE_KEY = 'shyi_rm_hint_seen';
  const SPRITE_SIZE = 72;
  const INTERACTIVE_SELECTOR = [
    'a',
    'button',
    'input',
    'textarea',
    'select',
    '[contenteditable="true"]',
    'img',
    'video',
    'audio',
    '#music-player',
    '#music-player *',
    '.music-toggle',
    '.music-toggle *',
    '#playlist-panel',
    '#playlist-panel *',
    '.site-gh-content',
    '.site-gh-content *',
    '.holo-deck-root',
    '.holo-deck-root *',
    '.holo-dice-root',
    '.holo-dice-root *',
    '.shyi-toolbox-root',
    '.shyi-toolbox-root *'
  ].join(', ');

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  // Pre-render emoji glyphs once to offscreen canvases so particles blit via drawImage
  const emojiSprites = new Map();
  function getEmojiSprite(emoji) {
    let sprite = emojiSprites.get(emoji);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = SPRITE_SIZE;
    sprite.height = SPRITE_SIZE;
    const sctx = sprite.getContext('2d');
    if (sctx) {
      sctx.font = '52px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.fillText(emoji, SPRITE_SIZE / 2, SPRITE_SIZE / 2 + 2);
    }
    emojiSprites.set(emoji, sprite);
    return sprite;
  }

  function intensityColor(t) {
    const stops = [
      [95, 80, 201],   // #5f50c9
      [139, 123, 255], // #8b7bff
      [194, 180, 255], // #c2b4ff
      [240, 236, 255]  // #f0ecff
    ];
    const scaled = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(scaled));
    const local = scaled - idx;
    const a = stops[idx];
    const b = stops[idx + 1];
    const r = Math.round(a[0] + (b[0] - a[0]) * local);
    const g = Math.round(a[1] + (b[1] - a[1]) * local);
    const bl = Math.round(a[2] + (b[2] - a[2]) * local);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  function intensityLabel(t) {
    if (t < 0.15) return '';
    if (t >= 0.95) return 'MAX!';
    return `${(Math.round(t * 10) / 10).toFixed(1)}x`;
  }

  function clampOrigin(x, y) {
    const minX = Math.min(EDGE_MARGIN, window.innerWidth / 2);
    const maxX = Math.max(minX, window.innerWidth - EDGE_MARGIN);
    const minY = Math.min(EDGE_MARGIN, window.innerHeight / 2);
    const maxY = Math.max(minY, window.innerHeight - EDGE_MARGIN);
    return {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y))
    };
  }

  function init() {
    if (document.getElementById('rm-layer')) return;

    const layer = document.createElement('div');
    layer.id = 'rm-layer';
    layer.className = 'rm-layer';
    layer.setAttribute('aria-hidden', 'true');

    const menu = document.createElement('div');
    menu.className = 'rm-menu';
    menu.hidden = true;

    const chargeAura = document.createElement('div');
    chargeAura.className = 'rm-charge-aura';

    const center = document.createElement('div');
    center.className = 'rm-center';

    const centerDot = document.createElement('div');
    centerDot.className = 'rm-center-dot';

    const bannedIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    bannedIcon.setAttribute('width', '20');
    bannedIcon.setAttribute('height', '20');
    bannedIcon.setAttribute('viewBox', '0 0 24 24');
    bannedIcon.setAttribute('fill', 'none');
    bannedIcon.setAttribute('stroke', 'currentColor');
    bannedIcon.setAttribute('stroke-width', '2');
    bannedIcon.setAttribute('stroke-linecap', 'round');
    bannedIcon.classList.add('rm-banned-icon');
    bannedIcon.innerHTML = '<circle cx="12" cy="12" r="10"></circle><path d="M4.93 4.93l14.14 14.14"></path>';
    bannedIcon.style.display = 'none';

    center.append(centerDot, bannedIcon);

    const intensityEl = document.createElement('div');
    intensityEl.className = 'rm-intensity-label';

    const itemNodes = MENU_ITEMS.map((item, idx) => {
      const node = document.createElement('div');
      node.className = 'rm-item';
      const face = document.createElement('div');
      face.className = 'rm-item-face';
      const emoji = document.createElement('span');
      emoji.className = 'rm-emoji';
      emoji.textContent = item.emoji;
      const label = document.createElement('span');
      label.className = 'rm-item-label';
      label.textContent = item.label;
      face.append(emoji, label);
      node.append(face);

      const angleDeg = (idx * 360) / MENU_ITEMS.length - 90;
      const angleRad = (angleDeg * Math.PI) / 180;
      node.dataset.tx = String(Math.cos(angleRad) * RADIUS);
      node.dataset.ty = String(Math.sin(angleRad) * RADIUS);
      return node;
    });

    menu.append(chargeAura, center, intensityEl, ...itemNodes);

    const cooldownWrap = document.createElement('div');
    cooldownWrap.className = 'rm-cooldown';
    cooldownWrap.innerHTML =
      '<svg width="54" height="54" viewBox="0 0 54 54"><circle cx="27" cy="27" r="24" fill="none" stroke="rgb(185 170 255 / 72%)" stroke-width="2" stroke-linecap="round" transform="rotate(-90 27 27)"></circle></svg>';
    const cooldownCircle = cooldownWrap.querySelector('circle');
    const circumference = 2 * Math.PI * 24;
    cooldownCircle.style.strokeDasharray = `${circumference}`;
    cooldownCircle.style.strokeDashoffset = `${circumference}`;

    const hint = document.createElement('div');
    hint.className = 'rm-hint';
    hint.innerHTML = '<span>右键空白处发送表情</span><span aria-hidden="true">✨</span>';

    layer.append(menu, cooldownWrap, hint);
    document.body.append(layer);

    // Lazy confetti canvas
    let canvas = null;
    let ctx = null;
    let particles = [];
    let confettiRaf = 0;
    let lastTick = 0;

    function ensureCanvas() {
      if (canvas) return canvas;
      canvas = document.createElement('canvas');
      canvas.className = 'rm-confetti-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.append(canvas);
      ctx = canvas.getContext('2d', { alpha: true });
      resizeCanvas();
      window.addEventListener('resize', resizeCanvas, { passive: true });
      return canvas;
    }

    let canvasDpr = 1;
    function resizeCanvas() {
      if (!canvas || !ctx) return;
      canvasDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(window.innerWidth * canvasDpr);
      canvas.height = Math.floor(window.innerHeight * canvasDpr);
      ctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    }

    function spawnConfetti(x, y, emoji, intensity) {
      if (reducedMotionQuery.matches) return;
      ensureCanvas();
      const sprite = getEmojiSprite(emoji);
      const count = Math.min(54, Math.round(10 + intensity * 40));
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 130 + Math.random() * (200 + intensity * 350);
        const upwardBias = -120 - intensity * 130;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed * (0.55 + Math.random() * 0.55),
          vy: Math.sin(angle) * speed * 0.72 + upwardBias,
          gravity: 520 + Math.random() * 240,
          drag: 0.985 - Math.random() * 0.01,
          size: 18 + Math.random() * (14 + intensity * 18),
          rotation: (Math.random() - 0.5) * 0.6,
          vr: (Math.random() - 0.5) * 5.5,
          sprite,
          life: 0,
          maxLife: 0.95 + Math.random() * (0.55 + intensity * 0.45)
        });
      }
      if (!confettiRaf) {
        lastTick = performance.now();
        confettiRaf = requestAnimationFrame(stepConfetti);
      }
    }

    function stepConfetti(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
      lastTick = now;

      ctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const alive = [];
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) continue;

        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vr * dt;

        const progress = p.life / p.maxLife;
        const alpha = progress < 0.6 ? 1 : Math.max(0, 1 - (progress - 0.6) / 0.4);
        const half = p.size / 2;
        const cos = Math.cos(p.rotation) * canvasDpr;
        const sin = Math.sin(p.rotation) * canvasDpr;

        ctx.globalAlpha = alpha;
        ctx.setTransform(cos, sin, -sin, cos, p.x * canvasDpr, p.y * canvasDpr);
        ctx.drawImage(p.sprite, -half, -half, p.size, p.size);

        alive.push(p);
      }
      ctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
      ctx.globalAlpha = 1;

      particles = alive;
      if (particles.length > 0) {
        confettiRaf = requestAnimationFrame(stepConfetti);
      } else {
        confettiRaf = 0;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    }

    function shakeCard(intensity) {
      if (reducedMotionQuery.matches) return;
      const card = document.querySelector('main');
      if (!card) return;
      const m = 0.8 + intensity * 2.4;
      card.animate(
        [
          { transform: 'translate3d(0, 0, 0)' },
          { transform: `translate3d(${(1.2 * m).toFixed(2)}px, ${(-0.7 * m).toFixed(2)}px, 0)` },
          { transform: `translate3d(${(-0.9 * m).toFixed(2)}px, ${(0.5 * m).toFixed(2)}px, 0)` },
          { transform: `translate3d(${(0.35 * m).toFixed(2)}px, ${(-0.2 * m).toFixed(2)}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' }
        ],
        { duration: 240, easing: 'ease-out' }
      );
    }

    function spawnShockwave(x, y, emoji, intensity) {
      if (reducedMotionQuery.matches) return;
      const scale = 0.5 + intensity * 0.78;
      const wrap = document.createElement('div');
      wrap.className = 'rm-shockwave';
      wrap.style.left = `${x}px`;
      wrap.style.top = `${y}px`;
      wrap.style.setProperty('--rm-emoji-end-scale', (1.85 + intensity * 1.75).toFixed(2));

      const outer = document.createElement('div');
      outer.className = 'rm-ring rm-ring--outer';
      outer.style.width = `${260 * scale}px`;
      outer.style.height = `${260 * scale}px`;

      const mid = document.createElement('div');
      mid.className = 'rm-ring rm-ring--mid';
      mid.style.width = `${178 * scale}px`;
      mid.style.height = `${178 * scale}px`;

      const inner = document.createElement('div');
      inner.className = 'rm-ring rm-ring--inner';
      inner.style.width = `${106 * scale}px`;
      inner.style.height = `${106 * scale}px`;

      const glow = document.createElement('div');
      glow.className = 'rm-flash-glow';
      glow.style.width = `${112 * scale}px`;
      glow.style.height = `${112 * scale}px`;

      const flash = document.createElement('div');
      flash.className = 'rm-flash-emoji';
      flash.textContent = emoji;

      wrap.append(outer, mid, inner, glow, flash);
      layer.append(wrap);

      setTimeout(() => {
        wrap.remove();
      }, 1250);
    }

    // Menu state + rAF-batched pointer updates
    let isOpen = false;
    let isDisabled = false;
    let suppressContextMenu = false;
    let origin = { x: 0, y: 0 };
    let pointerX = 0;
    let pointerY = 0;
    let moveRaf = 0;
    let activeIndex = -1;
    let intensity = 0;
    let lastLabel = '';
    let cooldownStart = 0;
    let cooldownEnd = 0;
    let cooldownRaf = 0;
    let closeTimer = 0;

    function applyItemPositions(open) {
      itemNodes.forEach((node, idx) => {
        const isActive = open && !isDisabled && idx === activeIndex;
        node.classList.toggle('is-active', isActive);
        if (!open) {
          node.style.opacity = '0';
          node.style.transform = 'translate3d(0, 0, 0) scale(0.35)';
          return;
        }
        const tx = Number(node.dataset.tx);
        const ty = Number(node.dataset.ty);
        const s = isActive ? 1.2 : 1;
        node.style.opacity = isDisabled ? '0.62' : '1';
        node.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s})`;
      });
    }

    function updateIntensityVisuals(t) {
      if (isDisabled || reducedMotionQuery.matches) {
        chargeAura.style.opacity = '0';
        intensityEl.style.opacity = '0';
        return;
      }

      const auraScale = 0.29 + t * 0.71;
      chargeAura.style.transform = `scale(${auraScale.toFixed(3)})`;
      chargeAura.style.opacity = (0.14 + t * 0.44).toFixed(3);

      const dotScale = 0.44 + t * 0.56;
      centerDot.style.transform = `scale(${dotScale.toFixed(3)})`;
      centerDot.style.backgroundColor = intensityColor(t);

      const label = intensityLabel(t);
      if (label !== lastLabel) {
        lastLabel = label;
        intensityEl.textContent = label;
        intensityEl.style.opacity = label ? '1' : '0';
      }
      if (label) {
        intensityEl.style.color = intensityColor(t);
      }
    }

    function flushPointerMove() {
      moveRaf = 0;
      if (!isOpen || isDisabled) return;
      const dx = pointerX - origin.x;
      const dy = pointerY - origin.y;
      const dist = Math.hypot(dx, dy);

      if (dist < DEAD_ZONE) {
        intensity = 0;
        if (activeIndex !== -1) {
          activeIndex = -1;
          applyItemPositions(true);
        }
        updateIntensityVisuals(0);
        return;
      }

      intensity = Math.min(1, (dist - DEAD_ZONE) / (MAX_INTENSITY_DIST - DEAD_ZONE));
      updateIntensityVisuals(intensity);

      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const normalized = ((angleDeg + 90) % 360 + 360) % 360;
      const nextIndex = Math.floor(normalized / (360 / MENU_ITEMS.length));
      if (nextIndex !== activeIndex) {
        activeIndex = nextIndex;
        applyItemPositions(true);
      }
    }

    function tickCooldown() {
      const now = Date.now();
      if (cooldownEnd <= now) {
        cooldownWrap.style.opacity = '0';
        cooldownRaf = 0;
        return;
      }
      const total = Math.max(1, cooldownEnd - cooldownStart);
      const progress = Math.min(1, Math.max(0, 1 - (cooldownEnd - now) / total));
      cooldownWrap.style.left = `${origin.x}px`;
      cooldownWrap.style.top = `${origin.y}px`;
      cooldownWrap.style.opacity = '1';
      cooldownCircle.style.strokeDashoffset = `${circumference * (1 - progress)}`;
      cooldownRaf = requestAnimationFrame(tickCooldown);
    }

    function dismissHintPermanently() {
      hint.classList.remove('is-visible');
      try {
        localStorage.setItem(HINT_STORAGE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
    }

    function openMenu(clientX, clientY) {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      }
      dismissHintPermanently();
      origin = clampOrigin(clientX, clientY);
      pointerX = clientX;
      pointerY = clientY;
      isOpen = true;
      isDisabled = Date.now() < cooldownEnd;
      activeIndex = -1;
      intensity = 0;
      lastLabel = '';

      menu.hidden = false;
      menu.style.left = `${origin.x}px`;
      menu.style.top = `${origin.y}px`;
      menu.classList.toggle('is-disabled', isDisabled);
      centerDot.style.display = isDisabled ? 'none' : 'block';
      bannedIcon.style.display = isDisabled ? 'block' : 'none';
      intensityEl.textContent = '';

      requestAnimationFrame(() => {
        if (!isOpen) return;
        menu.classList.add('is-open');
        applyItemPositions(true);
        updateIntensityVisuals(0);
      });
    }

    function closeMenu() {
      if (moveRaf) {
        cancelAnimationFrame(moveRaf);
        moveRaf = 0;
      }
      if (!isOpen) return;
      isOpen = false;
      isDisabled = false;
      activeIndex = -1;
      intensity = 0;
      lastLabel = '';
      menu.classList.remove('is-open', 'is-disabled');
      chargeAura.style.opacity = '0';
      intensityEl.style.opacity = '0';
      applyItemPositions(false);
      closeTimer = setTimeout(() => {
        if (!isOpen) menu.hidden = true;
        closeTimer = 0;
      }, 210);
    }

    function fireReaction(item, x, y, int) {
      spawnConfetti(x, y, item.emoji, int);
      spawnShockwave(x, y, item.emoji, int);
      shakeCard(int);

      if (int >= COOLDOWN_THRESHOLD) {
        cooldownStart = Date.now();
        cooldownEnd = cooldownStart + Math.round(COOLDOWN_MS * int);
        if (!cooldownRaf) cooldownRaf = requestAnimationFrame(tickCooldown);
      }
    }

    document.addEventListener('mousedown', (e) => {
      if (e.button !== 2) return;
      const target = e.target;
      if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) return;

      suppressContextMenu = true;
      openMenu(e.clientX, e.clientY);
    });

    document.addEventListener(
      'mousemove',
      (e) => {
        if (!isOpen || isDisabled) return;
        pointerX = e.clientX;
        pointerY = e.clientY;
        if (!moveRaf) moveRaf = requestAnimationFrame(flushPointerMove);
      },
      { passive: true }
    );

    document.addEventListener('mouseup', (e) => {
      if (!isOpen) return;
      if (moveRaf) {
        cancelAnimationFrame(moveRaf);
        flushPointerMove();
      }
      if (e.button === 2 && !isDisabled && activeIndex >= 0) {
        const item = MENU_ITEMS[activeIndex];
        fireReaction(item, e.clientX, e.clientY, intensity);
      }
      closeMenu();
    });

    document.addEventListener('contextmenu', (e) => {
      if (suppressContextMenu) {
        e.preventDefault();
        suppressContextMenu = false;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        closeMenu();
        suppressContextMenu = false;
      }
    });

    window.addEventListener('blur', () => {
      if (isOpen) {
        closeMenu();
        suppressContextMenu = false;
      }
    });

    let seen = false;
    try {
      seen = Boolean(localStorage.getItem(HINT_STORAGE_KEY));
    } catch {
      seen = false;
    }
    if (!seen && finePointerQuery.matches) {
      setTimeout(() => {
        if (isOpen) return;
        try {
          if (localStorage.getItem(HINT_STORAGE_KEY)) return;
        } catch {
          // ignore
        }
        hint.classList.add('is-visible');
        setTimeout(dismissHintPermanently, 6000);
      }, 8000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
