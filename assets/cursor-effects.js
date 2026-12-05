(() => {
  if (window.self !== window.top) return;

  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const effect = document.createElement('div');
  const movementLine = document.createElement('span');
  const tipLine = document.createElement('span');
  const dot = document.createElement('span');
  const ring = document.createElement('span');
  const ringBorder = document.createElement('span');
  const clickRing = document.createElement('span');
  const clickRingInner = document.createElement('span');
  const tooltip = document.createElement('span');

  const clickableSelector =
    "a[href], button, input, select, textarea, summary, [role='button'], [tabindex]:not([tabindex='-1'])";
  const inputSelector =
    "input:not([type]), input[type='text'], input[type='search'], input[type='email'], input[type='password'], input[type='url'], input[type='tel'], textarea, [contenteditable='true']";
  const cursorTargetSelector = `[data-cursor-type], [data-cursor-tip], [data-cursor-disabled], ${clickableSelector}, ${inputSelector}`;

  if (finePointer) root.classList.add('cursor-effect-enabled');

  effect.className = 'cursor-effect';
  effect.setAttribute('aria-hidden', 'true');
  movementLine.className = 'cursor-effect__movement-line';
  tipLine.className = 'cursor-effect__tip-line';
  dot.className = 'cursor-effect__dot';
  ring.className = 'cursor-effect__ring';
  ringBorder.className = 'cursor-effect__ring-border';
  clickRing.className = 'cursor-effect__click-ring';
  clickRingInner.className = 'cursor-effect__click-ring-inner';
  tooltip.className = 'cursor-effect__tooltip';

  ring.append(ringBorder);
  for (let index = 0; index < 3; index += 1) {
    const pulse = document.createElement('span');
    pulse.className = 'cursor-effect__pulse';
    ring.append(pulse);
  }
  clickRing.append(clickRingInner);
  effect.append(movementLine, tipLine, dot, ring, clickRing, tooltip);
  document.body.append(effect);

  let pointerX = window.innerWidth / 2;
  let pointerY = window.innerHeight / 2;
  let ringX = pointerX;
  let ringY = pointerY;
  let animationFrame = 0;
  let idleTimer = 0;
  let clickTimer = 0;
  let touchTimer = 0;
  let activeTarget = null;
  let clickedTarget = null;
  let latestRawTarget = null;
  let lastRawTarget = null;
  let tooltipBox = null;
  let pointerDown = false;
  let hasPointer = false;
  let isMoving = false;
  let pointerDirty = false;

  const setLine = (line, startX, startY, endX, endY) => {
    const deltaX = endX - startX;
    const deltaY = endY - startY;
    const distance = Math.hypot(deltaX, deltaY);

    if (distance <= 6) {
      line.style.opacity = '0';
      return;
    }

    const angle = Math.atan2(deltaY, deltaX);
    line.style.transform = `translate3d(${startX}px, ${startY}px, 0) rotate(${angle}rad) scaleX(${distance})`;
    line.style.opacity = '1';
  };

  const updateTipLine = () => {
    if (!tooltipBox) {
      tipLine.style.opacity = '0';
      return;
    }
    const endX = Math.max(tooltipBox.left, Math.min(pointerX, tooltipBox.left + tooltipBox.width));
    const endY = Math.max(tooltipBox.top, Math.min(pointerY, tooltipBox.top + tooltipBox.height));
    setLine(tipLine, pointerX, pointerY, endX, endY);
  };

  const placeTooltip = () => {
    const margin = 10;
    const gap = 24;
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const maxX = Math.max(margin, window.innerWidth - width - margin);
    const maxY = Math.max(margin, window.innerHeight - height - margin);
    const candidates = [];
    const targetRect = activeTarget?.getBoundingClientRect();

    if (targetRect?.width && targetRect.height) {
      candidates.push(
        {
          left: targetRect.right + gap,
          top: targetRect.top + (targetRect.height - height) / 2,
          origin: 'left center'
        },
        {
          left: targetRect.left - gap - width,
          top: targetRect.top + (targetRect.height - height) / 2,
          origin: 'right center'
        },
        {
          left: targetRect.left + (targetRect.width - width) / 2,
          top: targetRect.bottom + gap,
          origin: 'center top'
        },
        {
          left: targetRect.left + (targetRect.width - width) / 2,
          top: targetRect.top - gap - height,
          origin: 'center bottom'
        }
      );
    }

    candidates.push(
      { left: pointerX + gap, top: pointerY - height / 2, origin: 'left center' },
      { left: pointerX - gap - width, top: pointerY - height / 2, origin: 'right center' },
      { left: pointerX - width / 2, top: pointerY + gap, origin: 'center top' },
      { left: pointerX - width / 2, top: pointerY - gap - height, origin: 'center bottom' }
    );

    const obstacles = document.querySelectorAll('main, #music-player .player-body, #playlist-modal.show .modal-content');
    const obstacleRects = [];
    obstacles.forEach((el) => {
      if (activeTarget && el.contains(activeTarget)) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) obstacleRects.push(rect);
    });

    let bestPosition = null;
    candidates.forEach((candidate) => {
      const left = Math.min(Math.max(candidate.left, margin), maxX);
      const top = Math.min(Math.max(candidate.top, margin), maxY);
      let overlapArea = 0;

      for (let i = 0; i < obstacleRects.length; i += 1) {
        const rect = obstacleRects[i];
        const overlapWidth = Math.max(0, Math.min(left + width, rect.right) - Math.max(left, rect.left));
        const overlapHeight = Math.max(0, Math.min(top + height, rect.bottom) - Math.max(top, rect.top));
        overlapArea += overlapWidth * overlapHeight;
      }

      if (!bestPosition || overlapArea < bestPosition.overlapArea) {
        bestPosition = { left, top, origin: candidate.origin, overlapArea };
      }
    });

    tooltip.style.left = `${bestPosition.left}px`;
    tooltip.style.top = `${bestPosition.top}px`;
    tooltip.style.transformOrigin = bestPosition.origin;
    tooltipBox = { left: bestPosition.left, top: bestPosition.top, width, height };
    updateTipLine();
  };

  const findCursorTarget = (node) => {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return null;
    return node.closest(cursorTargetSelector);
  };

  const updateTargetState = (target) => {
    if (target !== activeTarget) {
      activeTarget = target;
      clickedTarget = null;
    }

    const type = target?.dataset.cursorType?.toUpperCase() || 'NORMAL';
    const isInput = type === 'INPUT' || Boolean(target?.matches(inputSelector));
    const isDisabled =
      type === 'DISABLED' ||
      target?.matches(":disabled, [aria-disabled='true']") ||
      target?.dataset.cursorDisabled === 'true';
    const isTip = type === 'TIP';
    const wasClicked = Boolean(target && target === clickedTarget);
    const isClickable = !isDisabled && Boolean(target?.matches(clickableSelector));
    const tip = target?.dataset.cursorTip || '';
    const showTip = Boolean(tip) && !wasClicked;

    effect.classList.toggle('is-targeted', Boolean(target) && !wasClicked);
    effect.classList.toggle('is-clickable', isClickable || (isInput && !isDisabled));
    effect.classList.toggle('is-input', isInput);
    effect.classList.toggle('is-tip', isTip);
    effect.classList.toggle('is-disabled', isDisabled);
    effect.classList.toggle('is-tooltip-visible', showTip);

    if (showTip) {
      if (tooltip.textContent !== tip) tooltip.textContent = tip;
      placeTooltip();
    } else {
      tooltipBox = null;
      if (tooltip.textContent) tooltip.textContent = '';
      tipLine.style.opacity = '0';
    }
  };

  const markIdle = () => {
    isMoving = false;
    effect.classList.remove('is-moving');
    effect.classList.add('is-idle');
  };

  const scheduleFrame = () => {
    if (!animationFrame) {
      animationFrame = window.requestAnimationFrame(tick);
    }
  };

  function tick() {
    animationFrame = 0;

    if (pointerDirty) {
      pointerDirty = false;
      dot.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`;

      if (latestRawTarget !== lastRawTarget) {
        lastRawTarget = latestRawTarget;
        const nextTarget = findCursorTarget(latestRawTarget);
        if (nextTarget !== activeTarget) {
          updateTargetState(nextTarget);
        }
      }

      if (tooltipBox) {
        updateTipLine();
      }
    }

    const deltaX = pointerX - ringX;
    const deltaY = pointerY - ringY;
    const distance = Math.hypot(deltaX, deltaY);
    const follow = reducedMotion ? 1 : 0.22;

    if (distance >= 0.6) {
      ringX += deltaX * follow;
      ringY += deltaY * follow;
    } else {
      ringX = pointerX;
      ringY = pointerY;
    }

    ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
    setLine(movementLine, pointerX, pointerY, ringX, ringY);

    if (distance >= 0.6 || pointerDirty) {
      scheduleFrame();
    }
  }

  const movePointer = (event) => {
    if (event.pointerType === 'touch' && !pointerDown) return;

    pointerX = event.clientX;
    pointerY = event.clientY;
    latestRawTarget = event.target;
    pointerDirty = true;

    if (!hasPointer) {
      hasPointer = true;
      ringX = pointerX;
      ringY = pointerY;
      effect.classList.add('is-visible');
    }

    if (!isMoving) {
      isMoving = true;
      effect.classList.add('is-moving');
      effect.classList.remove('is-idle');
    }

    scheduleFrame();

    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(markIdle, 250);
  };

  document.addEventListener('pointermove', movePointer, { passive: true });
  document.addEventListener('pointerenter', movePointer, { passive: true });

  document.addEventListener(
    'pointerover',
    (event) => {
      if (event.target === lastRawTarget) return;
      lastRawTarget = event.target;
      latestRawTarget = event.target;
      const nextTarget = findCursorTarget(event.target);
      if (nextTarget !== activeTarget) updateTargetState(nextTarget);
    },
    { passive: true }
  );

  document.addEventListener(
    'pointerout',
    (event) => {
      const nextTarget = findCursorTarget(event.relatedTarget);
      if (nextTarget !== activeTarget) {
        lastRawTarget = event.relatedTarget;
        latestRawTarget = event.relatedTarget;
        updateTargetState(nextTarget);
      }
    },
    { passive: true }
  );

  const handlePointerDown = (event) => {
    if (event.button !== 0 && event.pointerType !== 'touch') return;
    window.clearTimeout(clickTimer);
    effect.classList.remove('is-clicked');
    pointerDown = true;
    clickedTarget = null;
    movePointer(event);
    effect.classList.add('is-pressed');
  };

  const handlePointerUp = (event) => {
    if (!pointerDown) return;
    movePointer(event);
    pointerDown = false;
    effect.classList.remove('is-pressed');
    clickRing.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`;
    effect.classList.add('is-clicked');
    clickedTarget = activeTarget;
    updateTargetState(activeTarget);

    window.clearTimeout(clickTimer);
    clickTimer = window.setTimeout(() => {
      effect.classList.remove('is-clicked');
      if (activeTarget === clickedTarget) {
        clickedTarget = null;
        updateTargetState(activeTarget);
      }
    }, 320);

    if (event.pointerType === 'touch') {
      window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => {
        effect.classList.remove('is-visible', 'is-clicked');
      }, 650);
    }
  };

  document.addEventListener('pointerdown', handlePointerDown);
  document.addEventListener('pointerup', handlePointerUp);

  document.addEventListener('pointercancel', () => {
    pointerDown = false;
    effect.classList.remove('is-pressed');
  });

  document.documentElement.addEventListener('pointerleave', () => {
    hasPointer = false;
    activeTarget = null;
    clickedTarget = null;
    lastRawTarget = null;
    latestRawTarget = null;
    tooltipBox = null;
    effect.classList.remove(
      'is-visible',
      'is-pressed',
      'is-clicked',
      'is-targeted',
      'is-clickable',
      'is-input',
      'is-tip',
      'is-disabled',
      'is-tooltip-visible'
    );
  });

  window.addEventListener('blur', () => {
    hasPointer = false;
    pointerDown = false;
    tooltipBox = null;
    effect.classList.remove('is-visible', 'is-pressed', 'is-tooltip-visible');
  });

  window.addEventListener(
    'resize',
    () => {
      if (hasPointer && activeTarget?.dataset.cursorTip) placeTooltip();
    },
    { passive: true }
  );
})();
