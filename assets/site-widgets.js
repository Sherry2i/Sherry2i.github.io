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

  function relativeTime(iso) {
    if (!iso) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return '刚刚';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
    return `${Math.floor(diffSec / 86400)} 天前`;
  }

  function buildSparklineSvg(history) {
    if (!Array.isArray(history) || history.length < 2) return '';
    const values = history.map((h) => Number(h.stars) || 0);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const width = 120;
    const height = 28;
    const points = values
      .map((v, i) => {
        const x = (i / (values.length - 1)) * width;
        const y = height - 4 - ((v - min) / span) * (height - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return `
      <svg class="gh-sparkline" viewBox="0 0 ${width} ${height}" aria-hidden="true">
        <polyline fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${points}" />
      </svg>
    `;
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
          <span>项目动态墙</span>
          <i class="fas fa-chevron-down site-gh-chevron" aria-hidden="true"></i>
        </button>
      </div>
      <div id="site-gh-panel" class="site-gh-panel" hidden>
        <div id="site-gh-content" class="site-gh-content">正在拉取 GitHub 项目快照…</div>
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
    async function loadGitHubWall() {
      if (ghLoaded) return;
      ghLoaded = true;
      try {
        const data = await api.getGitHub();
        const repos = data.repos || [];
        const reposHtml = repos
          .map(
            (r) => `
            <a class="gh-repo-item" href="${r.url}" target="_blank" rel="noopener noreferrer" draggable="false">
              <div class="gh-repo-top">
                <span class="gh-repo-name"></span>
                <span class="gh-repo-meta">
                  ${r.language ? `<span class="gh-lang">${r.language}</span>` : ''}
                  <span class="gh-stars">★ ${r.stars}</span>
                </span>
              </div>
              ${r.description ? '<div class="gh-repo-desc"></div>' : ''}
              <div class="gh-repo-time">更新于 ${relativeTime(r.pushedAt)}</div>
            </a>
          `
          )
          .join('');

        ghContent.innerHTML = `
          <div class="gh-summary">
            <div><strong>${data.profile?.publicRepos ?? 0}</strong><span>仓库</span></div>
            <div><strong>${data.totalStars ?? 0}</strong><span>Stars</span></div>
            <div><strong>${data.profile?.followers ?? 0}</strong><span>Followers</span></div>
            ${buildSparklineSvg(data.starHistory)}
          </div>
          <div class="gh-repo-list">${reposHtml || '<div class="gh-empty">暂无公开仓库</div>'}</div>
        `;

        const repoEls = ghContent.querySelectorAll('.gh-repo-item');
        repos.forEach((r, idx) => {
          const el = repoEls[idx];
          if (!el) return;
          el.querySelector('.gh-repo-name').textContent = r.name;
          const desc = el.querySelector('.gh-repo-desc');
          if (desc) desc.textContent = r.description;
        });
      } catch {
        ghLoaded = false;
        ghContent.innerHTML = '<div class="gh-empty">暂时无法拉取 GitHub 动态，请稍后再试。</div>';
      }
    }

    ghToggle.addEventListener('click', () => {
      const opening = ghPanel.hidden;
      ghPanel.hidden = !opening;
      ghToggle.setAttribute('aria-expanded', String(opening));
      ghToggle.classList.toggle('is-open', opening);
      if (opening) loadGitHubWall();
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
