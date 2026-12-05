(() => {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    return;
  }

  const effect = document.createElement("div");
  effect.className = "cursor-effect";
  effect.setAttribute("aria-hidden", "true");
  effect.innerHTML = `
    <span class="cursor-effect__dot"></span>
    <span class="cursor-effect__ring">
      <span class="cursor-effect__pulse"></span>
      <span class="cursor-effect__pulse"></span>
      <span class="cursor-effect__pulse"></span>
    </span>
  `;
  document.body.append(effect);

  let animationFrame = 0;
  let idleTimer = 0;

  document.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;

    cancelAnimationFrame(animationFrame);
    animationFrame = requestAnimationFrame(() => {
      effect.style.setProperty("--cursor-x", `${event.clientX}px`);
      effect.style.setProperty("--cursor-y", `${event.clientY}px`);
      effect.classList.add("is-visible", "is-moving");
      effect.classList.remove("is-idle");
    });

    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      effect.classList.remove("is-moving");
      effect.classList.add("is-idle");
    }, 250);
  }, { passive: true });

  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" && event.button === 0) {
      effect.classList.add("is-pressed");
    }
  });

  for (const eventName of ["pointerup", "pointercancel"]) {
    document.addEventListener(eventName, () => {
      effect.classList.remove("is-pressed");
    });
  }

  document.addEventListener("pointerover", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    effect.classList.toggle(
      "is-interactive",
      Boolean(target?.closest("a, button, input, textarea, select, summary, [role='button']"))
    );
  });

  document.documentElement.addEventListener("pointerleave", () => {
    effect.classList.remove("is-visible", "is-pressed", "is-interactive");
  });

  window.addEventListener("blur", () => {
    effect.classList.remove("is-visible", "is-pressed", "is-interactive");
  });

  document.querySelectorAll("iframe").forEach((frame) => {
    frame.addEventListener("pointerenter", () => {
      effect.classList.remove("is-visible", "is-pressed", "is-interactive");
    });
  });
})();
