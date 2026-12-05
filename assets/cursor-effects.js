(() => {
  if (window.self !== window.top) return;

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  const effect = document.createElement("div");
  const movementLine = document.createElement("span");
  const tipLine = document.createElement("span");
  const dot = document.createElement("span");
  const ring = document.createElement("span");
  const clickRing = document.createElement("span");
  const tooltip = document.createElement("span");
  const clickableSelector =
    "a[href], button, input, select, textarea, summary, [role='button'], [tabindex]:not([tabindex='-1'])";
  const inputSelector =
    "input:not([type]), input[type='text'], input[type='search'], input[type='email'], input[type='password'], input[type='url'], input[type='tel'], textarea, [contenteditable='true']";
  const cursorTargetSelector =
    `[data-cursor-type], [data-cursor-tip], [data-cursor-disabled], ${clickableSelector}, ${inputSelector}`;

  if (finePointer) root.classList.add("cursor-effect-enabled");

  effect.className = "cursor-effect";
  effect.setAttribute("aria-hidden", "true");
  movementLine.className = "cursor-effect__movement-line";
  tipLine.className = "cursor-effect__tip-line";
  dot.className = "cursor-effect__dot";
  ring.className = "cursor-effect__ring";
  clickRing.className = "cursor-effect__click-ring";
  tooltip.className = "cursor-effect__tooltip";

  for (let index = 0; index < 3; index += 1) {
    const pulse = document.createElement("span");
    pulse.className = "cursor-effect__pulse";
    ring.append(pulse);
  }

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
  let pointerDown = false;
  let hasPointer = false;

  const setLine = (line, startX, startY, endX, endY) => {
    const deltaX = endX - startX;
    const deltaY = endY - startY;
    const distance = Math.hypot(deltaX, deltaY);

    line.style.left = `${startX}px`;
    line.style.top = `${startY}px`;
    line.style.width = `${distance}px`;
    line.style.setProperty("--line-angle", `${Math.atan2(deltaY, deltaX)}rad`);
    line.style.opacity = distance > 6 ? "1" : "0";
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
    const targetFrame = activeTarget?.ownerDocument.defaultView?.frameElement;
    const frameRect = targetFrame?.getBoundingClientRect();
    const targetOffsetX = frameRect?.left || 0;
    const targetOffsetY = frameRect?.top || 0;

    if (targetRect?.width && targetRect.height) {
      candidates.push(
        {
          left: targetRect.right + targetOffsetX + gap,
          top: targetRect.top + targetOffsetY + (targetRect.height - height) / 2,
          origin: "left center"
        },
        {
          left: targetRect.left + targetOffsetX - gap - width,
          top: targetRect.top + targetOffsetY + (targetRect.height - height) / 2,
          origin: "right center"
        },
        {
          left: targetRect.left + targetOffsetX + (targetRect.width - width) / 2,
          top: targetRect.bottom + targetOffsetY + gap,
          origin: "center top"
        },
        {
          left: targetRect.left + targetOffsetX + (targetRect.width - width) / 2,
          top: targetRect.top + targetOffsetY - gap - height,
          origin: "center bottom"
        }
      );
    }

    candidates.push(
      { left: pointerX + gap, top: pointerY - height / 2, origin: "left center" },
      { left: pointerX - gap - width, top: pointerY - height / 2, origin: "right center" },
      { left: pointerX - width / 2, top: pointerY + gap, origin: "center top" },
      { left: pointerX - width / 2, top: pointerY - gap - height, origin: "center bottom" }
    );
    const content = document.querySelectorAll(
      "h1, h2, h3, p, a, button, input, textarea, select, summary, img, [role='button']"
    );
    let bestPosition = null;

    candidates.forEach((candidate) => {
      const left = Math.min(Math.max(candidate.left, margin), maxX);
      const top = Math.min(Math.max(candidate.top, margin), maxY);
      let overlapArea = 0;

      content.forEach((element) => {
        const rect = element.getBoundingClientRect();
        const overlapWidth = Math.max(0, Math.min(left + width, rect.right) - Math.max(left, rect.left));
        const overlapHeight = Math.max(0, Math.min(top + height, rect.bottom) - Math.max(top, rect.top));
        overlapArea += overlapWidth * overlapHeight;
      });

      if (!bestPosition || overlapArea < bestPosition.overlapArea) {
        bestPosition = { left, top, origin: candidate.origin, overlapArea };
      }
    });

    tooltip.style.left = `${bestPosition.left}px`;
    tooltip.style.top = `${bestPosition.top}px`;
    tooltip.style.transformOrigin = bestPosition.origin;

    const endX = Math.max(bestPosition.left, Math.min(pointerX, bestPosition.left + width));
    const endY = Math.max(bestPosition.top, Math.min(pointerY, bestPosition.top + height));
    setLine(tipLine, pointerX, pointerY, endX, endY);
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

    const type = target?.dataset.cursorType?.toUpperCase() || "NORMAL";
    const isInput = type === "INPUT" || Boolean(target?.matches(inputSelector));
    const isDisabled = type === "DISABLED"
      || target?.matches(":disabled, [aria-disabled='true']")
      || target?.dataset.cursorDisabled === "true";
    const isTip = type === "TIP";
    const wasClicked = target && target === clickedTarget;
    const isClickable = !isDisabled && Boolean(target?.matches(clickableSelector));
    const tip = target?.dataset.cursorTip || "";

    effect.classList.toggle("is-targeted", Boolean(target) && !wasClicked);
    effect.classList.toggle("is-clickable", isClickable || (isInput && !isDisabled));
    effect.classList.toggle("is-input", isInput);
    effect.classList.toggle("is-tip", isTip);
    effect.classList.toggle("is-disabled", isDisabled);
    effect.classList.toggle("is-tooltip-visible", Boolean(tip) && !wasClicked);

    if (tip) {
      tooltip.textContent = tip;
      placeTooltip();
    } else {
      tooltip.textContent = "";
      tipLine.style.opacity = "0";
    }
  };

  const movePointer = (event, target = event.target, offsetX = 0, offsetY = 0) => {
    if (event.pointerType === "touch" && !pointerDown) return;

    pointerX = event.clientX + offsetX;
    pointerY = event.clientY + offsetY;
    effect.style.setProperty("--cursor-x", `${pointerX}px`);
    effect.style.setProperty("--cursor-y", `${pointerY}px`);
    effect.classList.add("is-visible", "is-moving");
    effect.classList.remove("is-idle");
    hasPointer = true;

    updateTargetState(findCursorTarget(target));

    if (!animationFrame) {
      if (reducedMotion) {
        ringX = pointerX;
        ringY = pointerY;
      }
      animationFrame = window.requestAnimationFrame(followPointer);
    }

    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      effect.classList.remove("is-moving");
      effect.classList.add("is-idle");
    }, 250);
  };

  function followPointer() {
    const deltaX = pointerX - ringX;
    const deltaY = pointerY - ringY;
    const distance = Math.hypot(deltaX, deltaY);
    const follow = reducedMotion ? 1 : 0.22;

    ringX += deltaX * follow;
    ringY += deltaY * follow;
    if (distance < 0.6) {
      ringX = pointerX;
      ringY = pointerY;
    }

    ring.style.left = `${ringX}px`;
    ring.style.top = `${ringY}px`;
    setLine(movementLine, pointerX, pointerY, ringX, ringY);

    if (distance >= 0.6) {
      animationFrame = window.requestAnimationFrame(followPointer);
    } else {
      animationFrame = 0;
    }
  }

  document.addEventListener("pointermove", movePointer, { passive: true });
  document.addEventListener("pointerenter", movePointer, { passive: true });

  document.addEventListener("pointerover", (event) => {
    updateTargetState(findCursorTarget(event.target));
  });

  document.addEventListener("pointerout", (event) => {
    const nextTarget = findCursorTarget(event.relatedTarget);
    if (nextTarget !== activeTarget) updateTargetState(nextTarget);
  });

  const handlePointerDown = (event, target = event.target, offsetX = 0, offsetY = 0) => {
    if (event.button !== 0 && event.pointerType !== "touch") return;
    window.clearTimeout(clickTimer);
    effect.classList.remove("is-clicked");
    pointerDown = true;
    clickedTarget = null;
    movePointer(event, target, offsetX, offsetY);
    effect.classList.add("is-pressed");
  };

  const handlePointerUp = (event, target = event.target, offsetX = 0, offsetY = 0) => {
    if (!pointerDown) return;
    movePointer(event, target, offsetX, offsetY);
    pointerDown = false;
    effect.classList.remove("is-pressed");
    effect.classList.add("is-clicked");
    clickedTarget = activeTarget;
    updateTargetState(activeTarget);

    window.clearTimeout(clickTimer);
    clickTimer = window.setTimeout(() => {
      effect.classList.remove("is-clicked");
      if (activeTarget === clickedTarget) {
        clickedTarget = null;
        updateTargetState(activeTarget);
      }
    }, 320);

    if (event.pointerType === "touch") {
      window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => {
        effect.classList.remove("is-visible", "is-clicked");
      }, 650);
    }
  };

  document.addEventListener("pointerdown", handlePointerDown);
  document.addEventListener("pointerup", handlePointerUp);

  document.addEventListener("pointercancel", () => {
    pointerDown = false;
    effect.classList.remove("is-pressed");
  });

  document.documentElement.addEventListener("pointerleave", () => {
    hasPointer = false;
    activeTarget = null;
    clickedTarget = null;
    effect.classList.remove(
      "is-visible",
      "is-pressed",
      "is-clicked",
      "is-targeted",
      "is-clickable",
      "is-input",
      "is-tip",
      "is-disabled",
      "is-tooltip-visible"
    );
  });

  window.addEventListener("blur", () => {
    hasPointer = false;
    pointerDown = false;
    effect.classList.remove("is-visible", "is-pressed");
  });

  document.querySelectorAll("iframe").forEach((frame) => {
    const connectedDocuments = new WeakSet();
    const connectFrame = () => {
      const frameDocument = frame.contentDocument;
      if (!frameDocument || connectedDocuments.has(frameDocument)) return;
      connectedDocuments.add(frameDocument);

      const forwardEvent = (handler) => (event) => {
        const bounds = frame.getBoundingClientRect();
        handler(event, event.target, bounds.left, bounds.top);
      };

      frameDocument.addEventListener("pointermove", forwardEvent(movePointer), { passive: true });
      frameDocument.addEventListener("pointerover", (event) => {
        updateTargetState(findCursorTarget(event.target));
      });
      frameDocument.addEventListener("pointerout", (event) => {
        const nextTarget = findCursorTarget(event.relatedTarget);
        if (nextTarget !== activeTarget) updateTargetState(nextTarget);
      });
      frameDocument.addEventListener("pointerdown", forwardEvent(handlePointerDown));
      frameDocument.addEventListener("pointerup", forwardEvent(handlePointerUp));
      frameDocument.addEventListener("pointercancel", () => {
        pointerDown = false;
        effect.classList.remove("is-pressed");
      });
    };

    frame.addEventListener("load", connectFrame);
    if (frame.contentDocument?.readyState === "complete") connectFrame();
  });

  window.addEventListener("resize", () => {
    if (hasPointer && activeTarget?.dataset.cursorTip) placeTooltip();
  });
})();
