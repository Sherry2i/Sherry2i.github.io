(() => {
  const api = window.SITE_API;
  if (!api) return;

  function formatNumber(n) {
    return (Number(n) || 0).toLocaleString('en-US');
  }

  function formatLocation(city, country) {
    if (city && country) return `${city}, ${country}`;
    return city || country || '某处';
  }

  function formatActivity(item) {
    if (!item) return '';
    const loc = formatLocation(item.city, item.country);
    if (item.type === 'play') return `最近有人从 ${loc} 听了《${item.label}》`;
    if (item.type === 'like') return `最近有人从 ${loc} 赞了《${item.label}》`;
    if (item.type === 'request') return `最近有人从 ${loc} 点歌《${item.label}》`;
    if (item.type === 'poke') return `最近有人从 ${loc} 打了个招呼`;
    return '';
  }

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function formatContributionTip(day) {
    if (!day) return '';
    const count = Number(day.count) || 0;
    if (count === 0) return `No contributions on ${day.date}`;
    return `${count} ${count === 1 ? 'contribution' : 'contributions'} on ${day.date}`;
  }

  function buildHeatmapModel(days) {
    if (!Array.isArray(days) || days.length === 0) return null;

    const firstDate = new Date(`${days[0].date}T00:00:00Z`);
    const startOffset = Number.isNaN(firstDate.getTime()) ? 0 : firstDate.getUTCDay();
    const padded = Array.from({ length: startOffset }, () => null).concat(days);

    const weeks = [];
    for (let i = 0; i < padded.length; i += 7) {
      const col = padded.slice(i, i + 7);
      while (col.length < 7) col.push(null);
      weeks.push(col);
    }

    const months = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks.length; w += 1) {
      const anchor = weeks[w].find(Boolean);
      if (!anchor) continue;
      const monthIdx = Number(anchor.date.slice(5, 7)) - 1;
      if (monthIdx !== lastMonth && monthIdx >= 0 && monthIdx < 12) {
        months.push({ week: w, label: MONTH_NAMES[monthIdx] });
        lastMonth = monthIdx;
      }
    }

    // Avoid colliding labels when the first week is a partial month right before the next month
    if (months.length >= 2 && months[1].week - months[0].week < 3) {
      months.shift();
    }

    return { weeks, months };
  }

  function renderHeatmap(container, data) {
    const model = buildHeatmapModel(data?.days);
    if (!model) {
      container.innerHTML = '<div class="gh-empty">暂时无法获取贡献热力图，请稍后再试。</div>';
      return;
    }

    const { weeks, months } = model;
    const total = Number(data.total) || 0;
    const weekCount = weeks.length;

    const monthsHtml = months
      .map((m) => `<span class="gh-hm-month" style="grid-column:${m.week + 1}">${m.label}</span>`)
      .join('');

    // Grid uses grid-auto-flow: column so each 7-cell week renders vertically
    let cellsHtml = '';
    for (let w = 0; w < weekCount; w += 1) {
      for (let r = 0; r < 7; r += 1) {
        const day = weeks[w][r];
        if (!day) {
          cellsHtml += '<span class="gh-hm-cell is-pad" aria-hidden="true"></span>';
          continue;
        }
        const level = Math.max(0, Math.min(4, Number(day.level) || 0));
        const tip = formatContributionTip(day);
        cellsHtml += `<span class="gh-hm-cell" data-level="${level}" data-tip="${tip}" title="${tip}" role="gridcell" aria-label="${tip}"></span>`;
      }
    }

    const legendCells = [0, 1, 2, 3, 4]
      .map((lvl) => `<span class="gh-hm-cell gh-hm-legend-cell" data-level="${lvl}" aria-hidden="true"></span>`)
      .join('');

    container.innerHTML = `
      <div class="gh-hm-head">
        <span class="gh-hm-total"><strong>${formatNumber(total)}</strong> ${total === 1 ? 'contribution' : 'contributions'} in the last year</span>
      </div>
      <div class="gh-hm-scroll">
        <div class="gh-hm-canvas" style="--gh-weeks:${weekCount}">
          <div class="gh-hm-months">${monthsHtml}</div>
          <div class="gh-hm-weekdays" aria-hidden="true">
            <span style="grid-row:2">Mon</span>
            <span style="grid-row:4">Wed</span>
            <span style="grid-row:6">Fri</span>
          </div>
          <div class="gh-hm-grid" role="grid" aria-label="GitHub contribution heatmap">${cellsHtml}</div>
        </div>
      </div>
      <div class="gh-hm-foot">
        <span class="gh-hm-hover" aria-live="polite"></span>
        <div class="gh-hm-legend" aria-hidden="true">
          <span>Less</span>
          <div class="gh-hm-legend-scale">${legendCells}</div>
          <span>More</span>
        </div>
      </div>
    `;

    const grid = container.querySelector('.gh-hm-grid');
    const hoverText = container.querySelector('.gh-hm-hover');
    if (grid && hoverText) {
      grid.addEventListener('pointerover', (e) => {
        const cell = e.target.closest('.gh-hm-cell[data-tip]');
        if (cell) hoverText.textContent = cell.dataset.tip || '';
      });
      grid.addEventListener('pointerleave', () => {
        hoverText.textContent = '';
      });
    }

    const scroller = container.querySelector('.gh-hm-scroll');
    if (scroller && scroller.scrollWidth > scroller.clientWidth) {
      scroller.scrollLeft = scroller.scrollWidth;
    }
  }

  function mountWidgets() {
    const main = document.querySelector('main');
    if (!main || document.getElementById('site-widgets')) return;

    const container = document.createElement('section');
    container.id = 'site-widgets';
    container.className = 'site-widgets';
    container.innerHTML = `
      <div class="site-stats-row">
        <span class="site-stat-text" id="site-visitor-text">访客统计加载中…</span>
        <button id="site-poke-btn" class="site-poke-btn" type="button" data-cursor-type="TIP" data-cursor-tip="打个招呼">
          <span aria-hidden="true">👋</span>
          <span id="site-poke-count">0</span>
        </button>
      </div>
      <div class="site-activity-line" id="site-activity-line" aria-live="polite"></div>
      <div class="site-gh-toggle-wrap">
        <button id="site-gh-toggle" class="site-gh-toggle" type="button" aria-expanded="false" aria-controls="site-gh-panel">
          <i class="fab fa-github" aria-hidden="true"></i>
          <span>贡献热力图</span>
          <i class="fas fa-chevron-down site-gh-chevron" aria-hidden="true"></i>
        </button>
      </div>
      <div id="site-gh-panel" class="site-gh-panel" hidden>
        <div id="site-gh-content" class="site-gh-content">正在拉取 GitHub 贡献热力图…</div>
      </div>
    `;
    main.appendChild(container);

    const visitorText = document.getElementById('site-visitor-text');
    const pokeBtn = document.getElementById('site-poke-btn');
    const pokeCount = document.getElementById('site-poke-count');
    const activityLine = document.getElementById('site-activity-line');
    const ghToggle = document.getElementById('site-gh-toggle');
    const ghPanel = document.getElementById('site-gh-panel');
    const ghContent = document.getElementById('site-gh-content');

    function renderStats(stats) {
      if (!stats) return;
      if (visitorText) {
        visitorText.textContent = `第 ${formatNumber(stats.uv || 0)} 位访客 · ${formatNumber(stats.pv || 0)} 次浏览`;
      }
      if (pokeCount) {
        pokeCount.textContent = formatNumber(stats.pokes || 0);
      }
      if (activityLine) {
        const latest = stats.recent?.[0];
        activityLine.textContent = latest ? formatActivity(latest) : '欢迎来到我的个人主页';
      }
    }

    api.onStats(renderStats);

    pokeBtn.addEventListener('click', async () => {
      pokeBtn.disabled = true;
      pokeBtn.classList.remove('is-popped');
      void pokeBtn.offsetWidth;
      pokeBtn.classList.add('is-popped');
      try {
        const data = await api.sendPoke();
        if (pokeCount) pokeCount.textContent = formatNumber(data.pokes);
      } catch {
        // Silently ignore rate limits / transient network issues
      } finally {
        setTimeout(() => {
          pokeBtn.disabled = false;
        }, 600);
      }
    });

    let ghLoaded = false;
    async function loadGitHubHeatmap() {
      if (ghLoaded) return;
      ghLoaded = true;
      try {
        const data = await api.getGitHub();
        renderHeatmap(ghContent, data);
      } catch {
        ghLoaded = false;
        ghContent.innerHTML = '<div class="gh-empty">暂时无法拉取贡献热力图，请稍后再试。</div>';
      }
    }

    ghToggle.addEventListener('click', () => {
      const opening = ghPanel.hidden;
      ghPanel.hidden = !opening;
      ghToggle.setAttribute('aria-expanded', String(opening));
      ghToggle.classList.toggle('is-open', opening);
      if (opening) loadGitHubHeatmap();
    });

    // Initial stats fetch + cookie-less visit tracking (once per session)
    api
      .getStats()
      .then(() => {
        if (!sessionStorage.getItem('shyi_visit_recorded')) {
          sessionStorage.setItem('shyi_visit_recorded', '1');
          api.recordVisit().catch(() => {});
        }
      })
      .catch(() => {
        if (visitorText) visitorText.textContent = '访客统计暂不可用';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountWidgets);
  } else {
    mountWidgets();
  }
})();
