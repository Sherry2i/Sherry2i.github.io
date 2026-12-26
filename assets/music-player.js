/* Based on modern-html5-music-player (MIT License, Copyright (c) 2026 Pekly) */
(() => {
  const mountMusicPlayer = () => {
    const root = document.getElementById('music-player-root') || document.body;
    if (document.getElementById('music-player')) return;

    const ua = navigator.userAgent || '';
    // QQ/WeChat/TBS/MiBrowser/UC/Quark customized media pipelines often wedge at 0:00
    // on track switch when <audio> uses crossorigin + createMediaElementSource.
    const isRestrictedAudioEnv = /MQQBrowser|QQ\/|MicroMessenger|MiuiBrowser|TBS\/|UCBrowser|Quark/i.test(ua);

    root.innerHTML = `
      <div id="music-player" class="player-hidden">
        <div class="player-body">
          <audio id="audio-player" ${isRestrictedAudioEnv ? '' : 'crossorigin="anonymous" '}preload="auto"></audio>
          <div class="player-bg-wrapper">
            <div id="player-album-bg"></div>
          </div>
          <div class="album-art-container">
            <img id="album-art" src="" alt="Album Art" draggable="false">
            <button id="playlist-btn" type="button" title="Playlist" aria-label="Open Playlist" data-cursor-type="TIP" data-cursor-tip="播放列表">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 6h11M9 12h11M9 18h11" />
                <path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="3" />
              </svg>
            </button>
          </div>
          <div class="player-info-and-controls">
            <div class="song-info">
              <span id="song-title">暂无歌曲</span>
              <span id="song-artist">Sherry2i</span>
            </div>
            <div class="timeline-container">
              <span id="current-time" class="time-display">0:00</span>
              <input type="range" id="timeline-slider" min="0" max="100" value="0" aria-label="Song progress">
              <span id="total-duration" class="time-display">0:00</span>
            </div>
            <div class="player-controls">
              <div class="volume-controls">
                <button id="volume-btn" type="button" title="Volume" aria-label="Mute/Unmute Volume"><i class="fas fa-volume-down"></i></button>
                <input type="range" id="volume-slider-input" min="0" max="1" step="0.01" value="0.2" aria-label="Volume control">
              </div>
              <div style="display:flex; align-items:center; gap: 8px;">
                <button id="like-btn" type="button" title="Like Song" aria-label="Like this song"><i class="far fa-heart"></i></button>
                <button id="prev-btn" type="button" title="Previous" aria-label="Previous Song"><i class="fas fa-backward"></i></button>
                <button id="play-pause-btn" type="button" title="Play/Pause" aria-label="Play or Pause" aria-pressed="false"><i class="fas fa-play"></i></button>
                <button id="next-btn" type="button" title="Next" aria-label="Next Song"><i class="fas fa-forward"></i></button>
                <button id="sleep-timer-btn" type="button" title="Sleep Timer" aria-label="Set sleep timer"><i class="fas fa-moon"></i></button>
              </div>
            </div>
          </div>
        </div>
        <button id="player-toggle-btn" type="button" title="Toggle Player" aria-label="Show or hide music player" data-cursor-type="TIP" data-cursor-tip="音乐播放器">
          <i class="fas fa-music"></i>
        </button>
        <div id="song-notification-toast" role="alert" aria-live="polite">
          <img id="toast-album-art" src="" alt="" draggable="false">
          <div style="min-width: 0; flex: 1; overflow: hidden;">
            <div style="font-size: 0.8rem; color: var(--secondary-text);">Now Playing:</div>
            <div id="toast-song-title"></div>
          </div>
        </div>
        <div id="playlist-modal">
          <div class="modal-content" role="dialog" aria-labelledby="playlist-modal-title">
            <div class="modal-header">
              <div class="modal-header-top">
                <h3 id="playlist-modal-title">Playlist</h3>
                <div style="display:flex; align-items:center; margin-left:auto; margin-right:12px; gap:8px;">
                  <button id="request-song-btn" type="button" title="访客点歌" aria-label="Request a song"><i class="fas fa-plus"></i></button>
                  <button id="settings-btn" type="button" title="Settings" aria-label="Settings"><i class="fas fa-cog"></i></button>
                </div>
                <button class="modal-close-btn" type="button" aria-label="Close Playlist">&times;</button>
              </div>
              <div class="search-row">
                <input type="text" id="playlist-search" placeholder="Search..." aria-label="Search playlist">
                <button id="filter-fav-btn" type="button" title="Show Favorites Only"><i class="fas fa-heart"></i></button>
              </div>
              <div class="modal-controls-row">
                <button id="shuffle-btn" type="button" class="modal-control-btn" title="Shuffle" aria-label="Shuffle"><i class="fas fa-random"></i> <span>Shuffle</span></button>
                <button id="repeat-btn" type="button" class="modal-control-btn" title="Repeat" aria-label="Repeat"><i class="fas fa-redo"></i> <span>Repeat</span></button>
                <button id="speed-btn" type="button" class="modal-control-btn" title="Speed: 1x" aria-label="Change Speed"><i class="fas fa-tachometer-alt"></i> <span>1x</span></button>
                <button id="reverb-btn" type="button" class="modal-control-btn" title="Reverb" aria-label="Toggle Reverb"><i class="fas fa-magic"></i> <span>Reverb</span></button>
              </div>
            </div>
            <div id="request-panel" class="request-panel" hidden>
              <form id="request-form" class="request-form">
                <div class="request-form-row">
                  <input type="text" id="request-title" maxlength="60" placeholder="歌名（必填）" required>
                  <input type="text" id="request-artist" maxlength="60" placeholder="歌手">
                </div>
                <div class="request-form-row">
                  <input type="text" id="request-note" maxlength="120" placeholder="推荐理由 / 留言（可选）">
                  <button type="submit" class="request-submit-btn">点歌</button>
                </div>
              </form>
              <div id="request-status" class="request-status" aria-live="polite"></div>
              <div id="request-recent-list" class="request-recent-list"></div>
            </div>
            <div id="playlist-container"></div>
          </div>
        </div>
        <div id="settings-modal">
          <div class="modal-content" role="dialog" aria-labelledby="settings-modal-title">
            <div class="modal-header">
              <div class="modal-header-top">
                <h3 id="settings-modal-title">Settings</h3>
                <button class="settings-close-btn modal-close-btn" type="button" aria-label="Close Settings">&times;</button>
              </div>
            </div>
            <div class="settings-body">
              <h4 style="margin-top: 0; margin-bottom: 15px; color: var(--primary-text); font-size: 1rem;">Themes</h4>
              <div id="theme-switcher-list"></div>

              <h4 style="margin-top: 25px; margin-bottom: 15px; color: var(--primary-text); font-size: 1rem;">Video Settings</h4>
              <div style="display:flex; justify-content:space-between; color:var(--primary-text); align-items:center;">
                <span>Dock Video on Player</span>
                <label class="toggle-switch">
                  <input type="checkbox" id="video-floating-toggle">
                  <span class="toggle-slider"></span>
                </label>
              </div>

              <h4 style="margin-top: 25px; margin-bottom: 15px; color: var(--primary-text); font-size: 1rem;">Keyboard Shortcuts</h4>
              <div style="display:flex; flex-direction:column; gap:10px;">
                <div style="display:flex; justify-content:space-between; color:var(--primary-text); align-items:center;"><span>Play / Pause</span><kbd style="background:var(--border-color); padding:4px 8px; border-radius:4px; font-size:0.8rem; font-family:var(--font-stack);">Space</kbd></div>
                <div style="display:flex; justify-content:space-between; color:var(--primary-text); align-items:center;"><span>Next Song</span><kbd style="background:var(--border-color); padding:4px 8px; border-radius:4px; font-size:0.8rem; font-family:var(--font-stack);">&rarr;</kbd></div>
                <div style="display:flex; justify-content:space-between; color:var(--primary-text); align-items:center;"><span>Previous Song</span><kbd style="background:var(--border-color); padding:4px 8px; border-radius:4px; font-size:0.8rem; font-family:var(--font-stack);">&larr;</kbd></div>
                <div style="display:flex; justify-content:space-between; color:var(--primary-text); align-items:center;"><span>Mute / Unmute</span><kbd style="background:var(--border-color); padding:4px 8px; border-radius:4px; font-size:0.8rem; font-family:var(--font-stack);">M</kbd></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const playerConfig = {
      enableVisualizer: true,
      enableSpeedControl: true,
      enableSleepTimer: true,
      enableThemeSwitcher: true,
      enableLikeSystem: true,
      enableReverb: true,
      defaultTheme: 'midnight',
      themes: {
        midnight: {
          name: 'Midnight Indigo',
          '--background-color': '#0b1020',
          '--primary-text': '#f4f6fb',
          '--secondary-text': '#a7b0c5',
          '--highlight-color': '#8b7bff',
          '--border-color': 'rgba(255,255,255,0.12)',
          '--panel-bg': 'rgba(18,25,45,0.94)',
          '--scrollbar-track-color': 'rgba(255,255,255,0.08)',
          '--scrollbar-thumb-color': '#535b73',
          '--font-stack': 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        },
        light: {
          name: 'Arctic Light',
          '--background-color': '#f0f2f5',
          '--primary-text': '#1c1e21',
          '--secondary-text': '#606770',
          '--highlight-color': '#0866ff',
          '--border-color': '#ced0d4',
          '--panel-bg': 'rgba(255, 255, 255, 0.94)',
          '--scrollbar-track-color': 'rgba(0,0,0,0.08)',
          '--scrollbar-thumb-color': '#b0b3b8',
          '--font-stack': "'Poppins', sans-serif"
        },
        cyberpunk: {
          name: 'Cyberpunk 2077',
          '--background-color': '#0b0b0b',
          '--primary-text': '#fcee0a',
          '--secondary-text': '#00f0ff',
          '--highlight-color': '#fcee0a',
          '--border-color': '#00f0ff',
          '--panel-bg': 'rgba(10, 10, 15, 0.96)',
          '--scrollbar-track-color': 'rgba(0,240,255,0.1)',
          '--scrollbar-thumb-color': '#fcee0a',
          '--font-stack': "'Space Mono', monospace"
        },
        sunset: {
          name: 'Sunset Blvd',
          '--background-color': '#2b102f',
          '--primary-text': '#ff9a9e',
          '--secondary-text': '#fad0c4',
          '--highlight-color': '#ff6b6b',
          '--border-color': '#5c3a63',
          '--panel-bg': 'rgba(43, 16, 47, 0.94)',
          '--scrollbar-track-color': 'rgba(255,154,158,0.1)',
          '--scrollbar-thumb-color': '#ff6b6b',
          '--font-stack': "'Poppins', sans-serif"
        },
        hacker: {
          name: 'Hacker Terminal',
          '--background-color': '#000000',
          '--primary-text': '#00ff00',
          '--secondary-text': '#008f11',
          '--highlight-color': '#00ff00',
          '--border-color': '#003300',
          '--panel-bg': 'rgba(0, 0, 0, 0.96)',
          '--scrollbar-track-color': '#001100',
          '--scrollbar-thumb-color': '#008f11',
          '--font-stack': "'Space Mono', monospace"
        },
        vaporwave: {
          name: 'Vaporwave',
          '--background-color': '#1a0533',
          '--primary-text': '#ff71ce',
          '--secondary-text': '#b967ff',
          '--highlight-color': '#01cdfe',
          '--border-color': '#05ffa1',
          '--panel-bg': 'rgba(26, 5, 51, 0.94)',
          '--scrollbar-track-color': 'rgba(1, 205, 254, 0.1)',
          '--scrollbar-thumb-color': '#b967ff',
          '--font-stack': "'Space Mono', monospace"
        }
      }
    };

    const playlistData = Array.isArray(window.MUSIC_PLAYLIST) ? window.MUSIC_PLAYLIST : [];

    let toastTimeout;
    let isPlaylistToggling = false;
    let cachedHighlight = '#8b7bff';
    let cachedPrimary = '#f4f6fb';
    let sleepCountdownInterval;

    const player = {
      audio: document.getElementById('audio-player'),
      playlist: [...playlistData],
      originalPlaylist: [...playlistData],
      favorites: JSON.parse(localStorage.getItem('oss_music_player_favorites') || '[]'),
      queuedTracks: [],
      currentTrack: 0,
      isPlaying: false,
      isShuffle: false,
      repeatMode: 'none',
      isReverbEnabled: false,
      sleepTimer: null,
      sleepTimerDuration: 0,
      audioContext: null,
      sourceNode: null,
      analyserNode: null,
      dataArray: null,
      convolverNode: null,
      reverbGainNode: null,
      dom: {
        player: document.getElementById('music-player'),
        toggleBtn: document.getElementById('player-toggle-btn'),
        playPauseBtn: document.getElementById('play-pause-btn'),
        nextBtn: document.getElementById('next-btn'),
        prevBtn: document.getElementById('prev-btn'),
        shuffleBtn: document.getElementById('shuffle-btn'),
        repeatBtn: document.getElementById('repeat-btn'),
        likeBtn: document.getElementById('like-btn'),
        speedBtn: document.getElementById('speed-btn'),
        reverbBtn: document.getElementById('reverb-btn'),
        sleepTimerBtn: document.getElementById('sleep-timer-btn'),
        timelineSlider: document.getElementById('timeline-slider'),
        songTitleEl: document.getElementById('song-title'),
        songArtistEl: document.getElementById('song-artist'),
        albumArt: document.getElementById('album-art'),
        albumBg: document.getElementById('player-album-bg'),
        toast: document.getElementById('song-notification-toast'),
        toastArt: document.getElementById('toast-album-art'),
        toastTitle: document.getElementById('toast-song-title'),
        volumeBtn: document.getElementById('volume-btn'),
        volumeSlider: document.getElementById('volume-slider-input'),
        playlistBtn: document.getElementById('playlist-btn'),
        playlistModal: document.getElementById('playlist-modal'),
        playlistContainer: document.getElementById('playlist-container'),
        playlistSearch: document.getElementById('playlist-search'),
        filterFavBtn: document.getElementById('filter-fav-btn'),
        currentTimeEl: document.getElementById('current-time'),
        totalDurationEl: document.getElementById('total-duration'),
        themeSwitcher: document.getElementById('theme-switcher-list'),
        playerBody: document.querySelector('#music-player .player-body'),
        settingsBtn: document.getElementById('settings-btn'),
        settingsModal: document.getElementById('settings-modal'),
        settingsCloseBtn: document.querySelector('#music-player .settings-close-btn')
      }
    };

    let visualizerCanvas = null;
    if (playerConfig.enableVisualizer) {
      visualizerCanvas = document.createElement('canvas');
      visualizerCanvas.id = 'visualizer';
      player.dom.visualizerCanvas = visualizerCanvas;
    }

    if (!playerConfig.enableSpeedControl && player.dom.speedBtn) player.dom.speedBtn.style.display = 'none';
    if (!playerConfig.enableSleepTimer && player.dom.sleepTimerBtn) player.dom.sleepTimerBtn.style.display = 'none';
    if (!playerConfig.enableThemeSwitcher && player.dom.themeSwitcher) player.dom.themeSwitcher.style.display = 'none';
    if (!playerConfig.enableLikeSystem) {
      if (player.dom.likeBtn) player.dom.likeBtn.style.display = 'none';
      if (player.dom.filterFavBtn) player.dom.filterFavBtn.style.display = 'none';
    }

    let lastBarHeights = [];
    let animationFrameId = null;
    let cachedGradient = null;
    let cachedGradKey = '';
    let loadRequestToken = 0;
    let lastAudioProgressAt = 0;
    let lastSeenAudioTime = -1;
    let activeBlobUrl = '';
    let activeBlobTrackUrl = '';
    let blobFallbackAbort = null;
    let blobFallbackAttemptedForToken = -1;
    let wantPlay = false;

    function getMimeForUrl(url) {
      if (/\.mp3(?:[?#]|$)/i.test(url)) return 'audio/mpeg';
      if (/\.flac(?:[?#]|$)/i.test(url)) return 'audio/flac';
      if (/\.ogg(?:[?#]|$)/i.test(url)) return 'audio/ogg';
      if (/\.m4a(?:[?#]|$)/i.test(url)) return 'audio/mp4';
      if (/\.wav(?:[?#]|$)/i.test(url)) return 'audio/wav';
      return '';
    }

    function clearActiveBlobFallback() {
      if (blobFallbackAbort) {
        try { blobFallbackAbort.abort(); } catch {}
        blobFallbackAbort = null;
      }
      if (activeBlobUrl) {
        try { URL.revokeObjectURL(activeBlobUrl); } catch {}
        activeBlobUrl = '';
        activeBlobTrackUrl = '';
      }
    }

    async function tryBlobFallback(track, token, ext, initialErrMsg) {
      if (!track || !track.url || token !== loadRequestToken) return;
      blobFallbackAttemptedForToken = token;
      clearActiveBlobFallback();

      const mime = getMimeForUrl(track.url);
      const canPlay = mime ? (player.audio.canPlayType(mime) || 'no') : '?';
      const ctrl = new AbortController();
      blobFallbackAbort = ctrl;
      player.dom.player?.classList.add('buffering');
      showToast(`兼容重试 (${ext})`, `下载播放中… can:${canPlay}`);

      try {
        const res = await fetch(track.url, { signal: ctrl.signal });
        if (token !== loadRequestToken) return;
        const ct = (res.headers.get('content-type') || '').split(';')[0].trim();
        if (!res.ok) {
          player.dom.player?.classList.remove('buffering');
          showToast(`失败 (HTTP ${res.status} · ${ext})`, ct || initialErrMsg || '请求被拒绝');
          return;
        }
        if (ct.includes('text/html') || ct.includes('application/json')) {
          player.dom.player?.classList.remove('buffering');
          showToast(`失败 (非音频 · ${ext})`, ct);
          return;
        }
        const rawBlob = await res.blob();
        if (token !== loadRequestToken) return;
        const typedBlob = mime && !rawBlob.type ? new Blob([rawBlob], { type: mime }) : rawBlob;
        const blobUrl = URL.createObjectURL(typedBlob);
        activeBlobUrl = blobUrl;
        activeBlobTrackUrl = track.url;
        lastAudioProgressAt = 0;
        lastSeenAudioTime = -1;
        if (isRestrictedAudioEnv) {
          replaceAudioElement(blobUrl);
        } else {
          player.audio.pause();
          player.audio.src = blobUrl;
        }
        await player.audio.play().catch((e) => {
          if (token !== loadRequestToken) return;
          if (e && e.name === 'AbortError') return;
          player.dom.player?.classList.remove('buffering');
          showToast(`blob播放失败 (${ext} · can:${canPlay})`, e?.message || '请再点一次播放');
        });
      } catch (e) {
        if (token !== loadRequestToken || (e && e.name === 'AbortError')) return;
        player.dom.player?.classList.remove('buffering');
        showToast(`兼容下载失败 (${ext})`, e?.message || initialErrMsg || '网络异常');
      } finally {
        if (blobFallbackAbort === ctrl) blobFallbackAbort = null;
      }
    }

    function applyTheme(themeName) {
      const resolvedName = playerConfig.themes[themeName] ? themeName : playerConfig.defaultTheme;
      const theme = playerConfig.themes[resolvedName];
      if (!theme) return;

      for (const [key, value] of Object.entries(theme)) {
        if (key !== 'name') player.dom.player.style.setProperty(key, value);
      }

      cachedHighlight = theme['--highlight-color'];
      cachedPrimary = theme['--primary-text'];
      cachedGradKey = '';

      localStorage.setItem('oss_music_player_theme', resolvedName);
      if (player.dom.themeSwitcher) {
        const currentActive = player.dom.themeSwitcher.querySelector('.active');
        if (currentActive) currentActive.classList.remove('active');
        const newActive = player.dom.themeSwitcher.querySelector(`[data-theme="${resolvedName}"] .theme-button`);
        if (newActive) newActive.classList.add('active');
      }

      if (player.isPlaying && playerConfig.enableVisualizer) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
        drawVisualizer();
      }
    }

    function setupThemeSwitcher() {
      if (!player.dom.themeSwitcher || !playerConfig.enableThemeSwitcher) return;
      player.dom.themeSwitcher.innerHTML = '';

      for (const [key, theme] of Object.entries(playerConfig.themes)) {
        const item = document.createElement('div');
        item.className = 'theme-list-item';
        item.dataset.theme = key;
        item.setAttribute('role', 'button');
        item.tabIndex = 0;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'theme-button';
        button.title = theme.name;
        button.style.backgroundColor = theme['--highlight-color'];
        button.tabIndex = -1;

        const label = document.createElement('span');
        label.textContent = theme.name;

        item.append(button, label);
        item.addEventListener('click', () => applyTheme(key));
        item.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            applyTheme(key);
          }
        });
        player.dom.themeSwitcher.appendChild(item);
      }
    }

    function createReverbBuffer(audioCtx) {
      const sampleRate = audioCtx.sampleRate;
      const length = sampleRate * 2.5;
      const impulse = audioCtx.createBuffer(2, length, sampleRate);
      const decay = 2.0;
      for (let i = 0; i < 2; i++) {
        const channel = impulse.getChannelData(i);
        for (let j = 0; j < length; j++) {
          channel[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / length, decay);
        }
      }
      return impulse;
    }

    function initAudioContext() {
      if (!playerConfig.enableVisualizer || player.audioContext || isRestrictedAudioEnv) return;
      try {
        player.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        player.sourceNode = player.audioContext.createMediaElementSource(player.audio);
        player.analyserNode = player.audioContext.createAnalyser();
        player.analyserNode.fftSize = 256;

        if (playerConfig.enableReverb) {
          player.convolverNode = player.audioContext.createConvolver();
          player.convolverNode.buffer = createReverbBuffer(player.audioContext);
          player.reverbGainNode = player.audioContext.createGain();
          player.reverbGainNode.gain.value = player.isReverbEnabled ? 0.6 : 0;

          player.analyserNode.connect(player.convolverNode);
          player.convolverNode.connect(player.reverbGainNode);
          player.reverbGainNode.connect(player.audioContext.destination);
        }

        player.sourceNode.connect(player.analyserNode);
        player.analyserNode.connect(player.audioContext.destination);
        player.dataArray = new Uint8Array(player.analyserNode.frequencyBinCount);
      } catch (e) {
        console.error('Web Audio API is not supported.', e);
      }
    }

    player.dom.player.addEventListener('click', initAudioContext, { once: true });

    function drawVisualizer() {
      if (!playerConfig.enableVisualizer || !player.isPlaying || document.hidden) {
        animationFrameId = null;
        return;
      }

      animationFrameId = requestAnimationFrame(drawVisualizer);
      const hasRealAnalyser = Boolean(player.analyserNode && player.dataArray);
      if (!hasRealAnalyser && !isRestrictedAudioEnv) return;

      const canvas = player.dom.visualizerCanvas;
      if (!canvas || !canvas.parentElement) return;

      const parentWidth = canvas.parentElement.offsetWidth;
      const parentHeight = canvas.parentElement.offsetHeight;
      if (!parentWidth || !parentHeight) return;

      if (canvas.width !== parentWidth || canvas.height !== parentHeight) {
        canvas.width = parentWidth;
        canvas.height = parentHeight;
        cachedGradKey = '';
      }

      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let bufferLength = 0;
      if (hasRealAnalyser) {
        player.analyserNode.getByteFrequencyData(player.dataArray);
        bufferLength = player.dataArray.length;
      }
      const nowSec = performance.now() / 1000;
      const isSmall = player.dom.toggleBtn && canvas.parentElement === player.dom.toggleBtn;
      const numBars = isSmall ? 14 : 48;
      const barsPerSide = numBars / 2;

      if (lastBarHeights.length !== barsPerSide) {
        lastBarHeights = new Array(barsPerSide).fill(0);
      }

      const gap = isSmall ? 1 : 2;
      const barWidth = Math.max(1, canvas.width / numBars - gap);
      const centerY = canvas.height - barWidth / 2;
      const centerX = canvas.width / 2;

      const gradKey = `${canvas.height}:${cachedPrimary}:${cachedHighlight}`;
      if (!cachedGradient || cachedGradKey !== gradKey) {
        cachedGradient = ctx.createLinearGradient(0, centerY, 0, 0);
        cachedGradient.addColorStop(0, cachedPrimary);
        cachedGradient.addColorStop(1, cachedHighlight);
        cachedGradKey = gradKey;
      }

      ctx.lineCap = 'round';
      ctx.lineWidth = barWidth;
      ctx.strokeStyle = cachedGradient;
      ctx.beginPath();

      for (let i = 0; i < barsPerSide; i++) {
        let targetHeight = 2;
        if (hasRealAnalyser) {
          const startFreq = Math.floor((i / barsPerSide) * (bufferLength * 0.6));
          const endFreq = Math.max(startFreq + 1, Math.floor(((i + 1) / barsPerSide) * (bufferLength * 0.6)));
          let total = 0;
          for (let f = startFreq; f < endFreq; f++) {
            total += player.dataArray[f];
          }
          const avg = total / (endFreq - startFreq);
          targetHeight = (avg / 255) * (canvas.height * 0.7);
        } else if (
          !player.audio.paused &&
          lastAudioProgressAt > 0 &&
          Date.now() - lastAudioProgressAt < 1000
        ) {
          // Gentle procedural visualizer fallback only while playback time is genuinely advancing.
          const phase = i * 0.42;
          const wave =
            0.48 +
            0.28 * Math.sin(nowSec * 3.8 + phase) +
            0.18 * Math.sin(nowSec * 6.3 - phase * 1.4) +
            0.06 * Math.sin(nowSec * 11.1 + i);
          const falloff = 1 - (i / barsPerSide) * 0.45;
          targetHeight = Math.max(0.08, wave * falloff) * (canvas.height * 0.56);
        }
        let currentHeight = lastBarHeights[i] || 0;

        if (currentHeight < targetHeight) {
          currentHeight += (targetHeight - currentHeight) * 0.25;
        } else {
          currentHeight *= 0.85;
        }

        if (currentHeight < 2) currentHeight = 2;
        lastBarHeights[i] = currentHeight;

        const offsetX = (i + 0.5) * (barWidth + gap);
        ctx.moveTo(centerX + offsetX, centerY);
        ctx.lineTo(centerX + offsetX, centerY - currentHeight);
        ctx.moveTo(centerX - offsetX, centerY);
        ctx.lineTo(centerX - offsetX, centerY - currentHeight);
      }

      ctx.stroke();
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && player.isPlaying && !animationFrameId && playerConfig.enableVisualizer) {
        drawVisualizer();
      }
    });

    const embeddedArtCache = new Map();
    const embeddedArtPromises = new Map();
    let coverQueueChain = Promise.resolve();

    function getTrackArt(track) {
      if (!track) return '';
      return track.albumArtUrl || embeddedArtCache.get(track.url) || '';
    }

    function parseFlacPictureBlock(data) {
      if (!data || data.length < 32) return null;
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      let offset = 4; // skip picture type
      const mimeLen = view.getUint32(offset);
      offset += 4;
      if (offset + mimeLen + 20 > data.length) return null;
      const mime = new TextDecoder().decode(data.subarray(offset, offset + mimeLen));
      offset += mimeLen;
      const descLen = view.getUint32(offset);
      offset += 4 + descLen + 16;
      if (offset + 4 > data.length) return null;
      const picLen = view.getUint32(offset);
      offset += 4;
      if (offset + picLen > data.length) return null;
      return { mime: mime || 'image/jpeg', bytes: data.subarray(offset, offset + picLen) };
    }

    function extractFlacPicture(bytes) {
      let offset = 4;
      while (offset + 4 <= bytes.length) {
        const hdr = bytes[offset];
        const isLast = (hdr & 0x80) !== 0;
        const type = hdr & 0x7f;
        const len = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
        offset += 4;
        if (type === 6 && offset + len <= bytes.length) {
          return parseFlacPictureBlock(bytes.subarray(offset, offset + len));
        }
        offset += len;
        if (isLast) break;
      }
      return null;
    }

    function findSubarray(haystack, needle) {
      outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
        for (let j = 0; j < needle.length; j += 1) {
          if (haystack[i + j] !== needle[j]) continue outer;
        }
        return i;
      }
      return -1;
    }

    function extractOggPicture(bytes) {
      let offset = 0;
      const chunks = [];
      let totalLen = 0;
      while (offset + 27 <= bytes.length) {
        if (bytes[offset] !== 0x4f || bytes[offset + 1] !== 0x67 || bytes[offset + 2] !== 0x67 || bytes[offset + 3] !== 0x53) {
          break;
        }
        const segs = bytes[offset + 26];
        if (offset + 27 + segs > bytes.length) break;
        let payloadLen = 0;
        for (let i = 0; i < segs; i += 1) payloadLen += bytes[offset + 27 + i];
        const start = offset + 27 + segs;
        const slice = bytes.subarray(start, Math.min(bytes.length, start + payloadLen));
        chunks.push(slice);
        totalLen += slice.length;
        if (start + payloadLen > bytes.length) break;
        offset = start + payloadLen;
      }
      const stream = new Uint8Array(totalLen);
      let pos = 0;
      chunks.forEach((c) => {
        stream.set(c, pos);
        pos += c.length;
      });
      const tag = new TextEncoder().encode('METADATA_BLOCK_PICTURE=');
      const idx = findSubarray(stream, tag);
      if (idx < 4) return null;
      const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
      const fieldLen = view.getUint32(idx - 4, true);
      if (idx + fieldLen > stream.length) return null;
      const b64 = new TextDecoder('ascii').decode(stream.subarray(idx + tag.length, idx + fieldLen));
      const binary = atob(b64);
      const raw = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) raw[i] = binary.charCodeAt(i);
      return parseFlacPictureBlock(raw);
    }

    function extractId3Picture(bytes) {
      if (bytes.length < 10) return null;
      const version = bytes[3];
      const tagSize =
        ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
      const limit = Math.min(bytes.length, 10 + tagSize);
      let offset = 10;
      if ((bytes[5] & 0x40) !== 0 && offset + 4 <= limit) {
        const extSize = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0);
        offset += extSize;
      }
      while (offset + 10 <= limit) {
        const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
        if (id === '\0\0\0\0') break;
        const sizeOffset = offset + 4;
        const frameSize =
          version === 4
            ? ((bytes[sizeOffset] & 0x7f) << 21) |
              ((bytes[sizeOffset + 1] & 0x7f) << 14) |
              ((bytes[sizeOffset + 2] & 0x7f) << 7) |
              (bytes[sizeOffset + 3] & 0x7f)
            : new DataView(bytes.buffer, bytes.byteOffset + sizeOffset, 4).getUint32(0);
        offset += 10;
        if (frameSize <= 0 || offset + frameSize > limit) break;
        if (id === 'APIC') {
          const frame = bytes.subarray(offset, offset + frameSize);
          const encoding = frame[0];
          let p = 1;
          while (p < frame.length && frame[p] !== 0) p += 1;
          const mime = new TextDecoder('ascii').decode(frame.subarray(1, p)) || 'image/jpeg';
          p += 2; // skip null + picture type
          if (encoding === 1 || encoding === 2) {
            while (p + 1 < frame.length && !(frame[p] === 0 && frame[p + 1] === 0)) p += 2;
            p += 2;
          } else {
            while (p < frame.length && frame[p] !== 0) p += 1;
            p += 1;
          }
          if (p < frame.length) return { mime, bytes: frame.subarray(p) };
        }
        offset += frameSize;
      }
      return null;
    }

    function extractEmbeddedCoverFromBytes(bytes) {
      if (bytes.length < 4) return null;
      if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
        return extractFlacPicture(bytes);
      }
      if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
        return extractOggPicture(bytes);
      }
      if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
        return extractId3Picture(bytes);
      }
      return null;
    }

    function applyResolvedArt(track, artUrl) {
      if (!artUrl) return;
      if (player.playlist[player.currentTrack]?.url === track.url) {
        if (player.dom.albumArt) {
          player.dom.albumArt.style.display = '';
          player.dom.albumArt.src = artUrl;
        }
        if (player.dom.albumBg) {
          player.dom.albumBg.style.backgroundImage = `url(${artUrl})`;
        }
        updateMediaSession(track);
      }
      if (player.dom.playlistContainer) {
        const songRows = player.dom.playlistContainer.querySelectorAll('.playlist-song');
        songRows.forEach((row) => {
          if (row.dataset.trackUrl !== track.url) return;
          const wrapper = row.querySelector('.playlist-album-wrapper');
          if (!wrapper) return;
          let img = wrapper.querySelector('img');
          if (!img) {
            img = document.createElement('img');
            img.alt = `${track.title} album art`;
            img.draggable = false;
            wrapper.prepend(img);
          }
          img.src = artUrl;
          if (row.classList.contains('playing') && player.isPlaying) {
            img.classList.add('spinning');
          }
        });
      }
    }

    function fetchEmbeddedCoverBytes(url, rangeEnd) {
      // Avoid CORS/no-CORS Range cache collisions with <audio> in mobile WebViews.
      return fetch(url, { headers: { Range: `bytes=0-${rangeEnd}` }, cache: 'no-store' }).then((res) =>
        res.ok ? res.arrayBuffer() : null
      );
    }

    function getRequiredCoverRangeEnd(bytes) {
      if (bytes.length < 10) return 0;
      const maxRange = 4 * 1024 * 1024;
      if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
        let offset = 4;
        while (offset + 4 <= bytes.length) {
          const hdr = bytes[offset];
          const isLast = (hdr & 0x80) !== 0;
          const type = hdr & 0x7f;
          const len = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
          offset += 4;
          if (type === 6) {
            const end = offset + len;
            return end > bytes.length && end <= maxRange ? end - 1 : 0;
          }
          offset += len;
          if (isLast) break;
        }
        return 0;
      }
      if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
        const tagSize =
          ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
        const end = 10 + tagSize;
        return end > bytes.length && end <= maxRange ? end - 1 : 0;
      }
      if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
        const tag = new TextEncoder().encode('METADATA_BLOCK_PICTURE=');
        const idx = findSubarray(bytes, tag);
        if (idx >= 4) {
          const fieldLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(idx - 4, true);
          const estimatedEnd = idx + Math.ceil(fieldLen * 1.1) + 4096;
          return estimatedEnd > bytes.length && estimatedEnd <= maxRange ? estimatedEnd - 1 : 0;
        }
      }
      return 0;
    }

    function resolveEmbeddedCover(track, priority = false) {
      if (!track || track.albumArtUrl || embeddedArtCache.has(track.url)) {
        return Promise.resolve(getTrackArt(track));
      }
      if (embeddedArtPromises.has(track.url)) {
        return embeddedArtPromises.get(track.url);
      }

      const run = () =>
        fetchEmbeddedCoverBytes(track.url, 131071)
          .then((buffer) => {
            if (!buffer) return null;
            const bytes = new Uint8Array(buffer);
            const pic = extractEmbeddedCoverFromBytes(bytes);
            if (pic && pic.bytes.length) return pic;
            const neededEnd = getRequiredCoverRangeEnd(bytes);
            if (!neededEnd) return null;
            return fetchEmbeddedCoverBytes(track.url, neededEnd).then((fullBuf) =>
              fullBuf ? extractEmbeddedCoverFromBytes(new Uint8Array(fullBuf)) : null
            );
          })
          .then((pic) => {
            if (!pic || !pic.bytes.length) return '';
            const objectUrl = URL.createObjectURL(new Blob([pic.bytes], { type: pic.mime }));
            embeddedArtCache.set(track.url, objectUrl);
            applyResolvedArt(track, objectUrl);
            return objectUrl;
          })
          .catch(() => '')
          .finally(() => {
            embeddedArtPromises.delete(track.url);
          });

      const promise = priority
        ? run()
        : (coverQueueChain = coverQueueChain.then(run, run));

      embeddedArtPromises.set(track.url, promise);
      return promise;
    }

    const sharedPlayCounts = Object.create(null);
    const sharedLikeCounts = Object.create(null);
    let lastCountsSyncAt = 0;
    let countedCurrentPlay = false;
    let listenedSeconds = 0;
    let lastTimeUpdateAt = 0;

    function getPlayCountKey(track) {
      if (!track) return '';
      if (track.countKey) return track.countKey;
      const identity = `${(track.title || '').trim().toLowerCase()}::${(track.artist || '').trim().toLowerCase()}`;
      const input = identity !== '::' ? identity : track.url;
      let h1 = 0x811c9dc5;
      let h2 = 0x811c9dc5;
      for (let i = 0; i < input.length; i += 1) {
        const c = input.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = Math.imul(h2 ^ (c + i), 0x01000193);
      }
      return `t_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
    }

    function getLocalPlayCounts() {
      try {
        return JSON.parse(localStorage.getItem('oss_play_counts') || '{}');
      } catch {
        return {};
      }
    }

    function getEffectivePlayCount(track) {
      if (!track) return 0;
      if (Object.prototype.hasOwnProperty.call(sharedPlayCounts, track.url)) {
        return sharedPlayCounts[track.url];
      }
      const local = getLocalPlayCounts();
      const key = getPlayCountKey(track);
      return Number(local[key] ?? local[track.url]) || 0;
    }

    function getTopRankedTracks() {
      const ranked = player.originalPlaylist
        .map((song, index) => ({
          url: song.url,
          count: getEffectivePlayCount(song),
          index
        }))
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count || a.index - b.index)
        .slice(0, 3);

      const rankMap = new Map();
      ranked.forEach((item, idx) => {
        rankMap.set(item.url, { rank: idx + 1, count: item.count });
      });
      return rankMap;
    }

    function buildPlayBadgeHtml(rankInfo) {
      if (!rankInfo) return '';
      const unit = rankInfo.count === 1 ? 'time' : 'times';
      return `<span class="play-badge play-badge--rank${rankInfo.rank}" title="Top ${rankInfo.rank} · Played ${rankInfo.count} ${unit}">🔥</span>`;
    }

    function updatePlaylistBadges() {
      if (!player.dom.playlistContainer) return;
      const topRanks = getTopRankedTracks();
      player.dom.playlistContainer.querySelectorAll('.playlist-song').forEach((row) => {
        const url = row.dataset.trackUrl;
        const badgesEl = row.querySelector('.playlist-song-badges');
        if (badgesEl) {
          badgesEl.innerHTML = buildPlayBadgeHtml(topRanks.get(url));
        }
        const favCountEl = row.querySelector('.fav-count');
        if (favCountEl) {
          const likes = sharedLikeCounts[url] || 0;
          favCountEl.textContent = likes > 0 ? String(likes) : '';
        }
      });
    }

    function applySiteStatsToPlayer(stats) {
      if (!stats || !stats.songs) return;
      player.originalPlaylist.forEach((track) => {
        const key = getPlayCountKey(track);
        const s = stats.songs[key];
        if (s) {
          sharedPlayCounts[track.url] = Number(s.plays) || 0;
          sharedLikeCounts[track.url] = Number(s.likes) || 0;
        }
      });
      updatePlaylistBadges();
      renderRecentRequests(stats.requests || []);
    }

    function renderRecentRequests(requests) {
      const listEl = document.getElementById('request-recent-list');
      if (!listEl) return;
      if (!requests.length) {
        listEl.textContent = '暂无点歌记录，来推荐第一首吧～';
        return;
      }
      listEl.innerHTML = '';
      requests.slice(0, 6).forEach((r) => {
        const row = document.createElement('div');
        row.className = 'request-recent-item';
        const left = document.createElement('span');
        left.textContent = r.artist ? `${r.title} - ${r.artist}` : r.title;
        const right = document.createElement('span');
        right.textContent = r.city || r.country || '';
        row.append(left, right);
        listEl.appendChild(row);
      });
    }

    async function syncAllPlayCounts(force = false) {
      const now = Date.now();
      if (!force && now - lastCountsSyncAt < 20000) return;
      lastCountsSyncAt = now;
      if (!window.SITE_API) return;
      try {
        const stats = await window.SITE_API.getStats();
        applySiteStatsToPlayer(stats);
      } catch {
        // Keep local fallback if offline
      }
    }

    async function incrementPlayCount(track) {
      if (!track) return;
      const key = getPlayCountKey(track);
      const local = getLocalPlayCounts();
      const storageKey = key || track.url;
      local[storageKey] = (Number(local[storageKey] ?? local[track.url]) || 0) + 1;
      localStorage.setItem('oss_play_counts', JSON.stringify(local));

      if (!key || !window.SITE_API) return;
      try {
        const data = await window.SITE_API.recordPlay({
          countKey: key,
          title: track.title,
          artist: track.artist
        });
        if (typeof data.plays === 'number') sharedPlayCounts[track.url] = data.plays;
        if (typeof data.likes === 'number') sharedLikeCounts[track.url] = data.likes;
      } catch {
        // Keep local fallback if offline
      }
      updatePlaylistBadges();
    }

    function showToast(title, message) {
      if (!player.dom.toast) return;
      clearTimeout(toastTimeout);
      if (player.dom.toastArt) {
        const art = getTrackArt(player.playlist[player.currentTrack]);
        player.dom.toastArt.src = art;
        player.dom.toastArt.style.display = message || !art ? 'none' : 'block';
      }
      const toastDiv = player.dom.toast.querySelector('div');
      if (toastDiv && toastDiv.firstElementChild) toastDiv.firstElementChild.textContent = title;
      if (player.dom.toastTitle) player.dom.toastTitle.textContent = message || '';

      player.dom.toast.classList.add('show');
      toastTimeout = setTimeout(() => {
        player.dom.toast.classList.remove('show');
        setTimeout(() => {
          if (player.dom.toastArt) player.dom.toastArt.style.display = 'block';
        }, 300);
      }, 3000);
    }

    function showSongToast(track) {
      if (!player.dom.toast || !track) return;
      clearTimeout(toastTimeout);
      const art = getTrackArt(track);
      if (player.dom.toastArt) {
        if (art) {
          player.dom.toastArt.style.display = 'block';
          player.dom.toastArt.src = art;
        } else {
          player.dom.toastArt.style.display = 'none';
          player.dom.toastArt.removeAttribute('src');
        }
      }
      const toastDiv = player.dom.toast.querySelector('div');
      if (toastDiv && toastDiv.firstElementChild) toastDiv.firstElementChild.textContent = 'Now Playing:';
      if (player.dom.toastTitle) player.dom.toastTitle.textContent = track.title;
      player.dom.toast.classList.add('show');
      toastTimeout = setTimeout(() => player.dom.toast.classList.remove('show'), 4000);
    }

    function updateMediaSession(track) {
      if ('mediaSession' in navigator && track) {
        const art = getTrackArt(track);
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist,
          album: "Sherry2i's Music Player",
          artwork: art ? [{ src: art, sizes: '512x512', type: 'image/jpeg' }] : []
        });
      }
    }

    function isFavorite(url) {
      return player.favorites.includes(url);
    }

    function toggleFavorite(url) {
      if (!playerConfig.enableLikeSystem || !url) return;
      const removing = isFavorite(url);
      if (removing) {
        player.favorites = player.favorites.filter((u) => u !== url);
      } else {
        player.favorites.push(url);
      }
      localStorage.setItem('oss_music_player_favorites', JSON.stringify(player.favorites));
      updateLikeBtn();
      filterPlaylist();

      const track = player.originalPlaylist.find((s) => s.url === url);
      if (track && window.SITE_API) {
        const key = getPlayCountKey(track);
        window.SITE_API.toggleLike({
          countKey: key,
          title: track.title,
          artist: track.artist,
          action: removing ? 'unlike' : 'like'
        })
          .then((data) => {
            if (typeof data.likes === 'number') sharedLikeCounts[track.url] = data.likes;
            if (typeof data.plays === 'number') sharedPlayCounts[track.url] = data.plays;
            updatePlaylistBadges();
          })
          .catch(() => {});
      }
    }

    function updateLikeBtn() {
      if (!playerConfig.enableLikeSystem || !player.dom.likeBtn) return;
      const currentSong = player.playlist[player.currentTrack];
      const isFav = currentSong ? isFavorite(currentSong.url) : false;
      player.dom.likeBtn.classList.toggle('liked', isFav);
      player.dom.likeBtn.innerHTML = isFav ? '<i class="fas fa-heart"></i>' : '<i class="far fa-heart"></i>';
    }

    function loadTrack(trackIndex, shouldPlay = false) {
      if (!player.playlist.length) {
        if (player.dom.songTitleEl) player.dom.songTitleEl.textContent = '暂无歌曲';
        if (player.dom.songArtistEl) player.dom.songArtistEl.textContent = '在 playlist.js 中添加';
        if (player.dom.albumArt) player.dom.albumArt.style.display = 'none';
        if (player.dom.albumBg) player.dom.albumBg.style.backgroundImage = '';
        updateLikeBtn();
        return;
      }

      const safeIndex = Math.max(0, Math.min(trackIndex, player.playlist.length - 1));
      const trackToLoad = player.playlist[safeIndex];

      if (player.queuedTracks.length) {
        const qIndex = player.queuedTracks.indexOf(trackToLoad.url);
        if (qIndex !== -1) {
          player.queuedTracks.splice(qIndex, 1);
          setTimeout(() => populatePlaylistModal(), 0);
        }
      }

      player.currentTrack = safeIndex;
      countedCurrentPlay = false;
      listenedSeconds = 0;
      lastTimeUpdateAt = 0;
      localStorage.setItem('oss_music_player_currentTrack', safeIndex);

      if (player.dom.songTitleEl) {
        player.dom.songTitleEl.classList.remove('overflowing');
        player.dom.songTitleEl.style.removeProperty('--overflow-width');
        player.dom.songTitleEl.textContent = trackToLoad.title;
        requestAnimationFrame(() => {
          const parentWidth = player.dom.songTitleEl.parentElement?.offsetWidth || 0;
          if (parentWidth && player.dom.songTitleEl.scrollWidth > parentWidth) {
            player.dom.songTitleEl.classList.add('overflowing');
            const diff = player.dom.songTitleEl.scrollWidth - parentWidth + 10;
            player.dom.songTitleEl.style.setProperty('--overflow-width', `-${diff}px`);
          }
        });
      }

      if (player.dom.songArtistEl) player.dom.songArtistEl.textContent = trackToLoad.artist;

      const initialArt = getTrackArt(trackToLoad);
      if (player.dom.albumArt) {
        if (initialArt) {
          player.dom.albumArt.style.display = '';
          player.dom.albumArt.onerror = () => {
            player.dom.albumArt.style.display = 'none';
          };
          player.dom.albumArt.src = initialArt;
        } else {
          player.dom.albumArt.style.display = 'none';
        }
      }

      if (player.dom.albumBg) {
        player.dom.albumBg.style.backgroundImage = initialArt ? `url(${initialArt})` : '';
      }

      if (player.dom.timelineSlider) player.dom.timelineSlider.value = 0;
      if (player.dom.currentTimeEl) player.dom.currentTimeEl.textContent = '0:00';
      if (player.dom.totalDurationEl) player.dom.totalDurationEl.textContent = '0:00';

      const requestToken = ++loadRequestToken;
      const isUsingBlobForTrack = Boolean(activeBlobUrl && activeBlobTrackUrl === trackToLoad.url);
      const targetSrc = isUsingBlobForTrack ? activeBlobUrl : trackToLoad.url;
      const srcChanged = player.audio.getAttribute('src') !== targetSrc;
      if (srcChanged) {
        clearActiveBlobFallback();
        lastAudioProgressAt = 0;
        lastSeenAudioTime = -1;
        if (isRestrictedAudioEnv && player.audio.getAttribute('src')) {
          replaceAudioElement(trackToLoad.url);
        } else {
          player.audio.pause();
          player.audio.src = trackToLoad.url;
        }
      } else if (shouldPlay && player.audio.ended) {
        player.audio.currentTime = 0;
        lastSeenAudioTime = -1;
      }

      player.dom.playerBody?.classList.toggle('is-video', trackToLoad.url.toLowerCase().endsWith('.mp4'));

      if (player.dom.player.classList.contains('player-hidden') && shouldPlay) {
        showSongToast(trackToLoad);
      }

      if (playerConfig.enableSpeedControl && player.dom.speedBtn) {
        const speedVal = parseFloat(player.dom.speedBtn.textContent);
        if (speedVal) {
          player.audio.playbackRate = speedVal;
          player.audio.preservesPitch = false;
        }
      }

      updateLikeBtn();

      if (shouldPlay) {
        wantPlay = true;
        if (srcChanged || player.audio.readyState < 3) {
          player.dom.player?.classList.add('buffering');
        }
        if (player.audioContext && player.audioContext.state === 'suspended') {
          player.audioContext.resume().catch(() => {});
        }
        player.audio.play().catch((e) => {
          if (requestToken !== loadRequestToken) return;
          if (e && e.name === 'AbortError') return;
          player.dom.player?.classList.remove('buffering');
          console.log('Playback was prevented:', e.message);
          if (e && e.name === 'NotSupportedError') {
            showToast('播放失败', `浏览器不支持当前音频格式: ${trackToLoad.title}`);
          }
        });
      } else {
        wantPlay = false;
        player.dom.player?.classList.remove('buffering');
      }

      if (!initialArt) {
        // Let audio stream start first on slow/mobile networks before fetching embedded cover bytes.
        setTimeout(() => {
          if (requestToken === loadRequestToken) resolveEmbeddedCover(trackToLoad, true);
        }, shouldPlay ? 300 : 0);
      }

      updateMediaSession(trackToLoad);

      if (player.dom.playlistContainer) {
        const items = player.dom.playlistContainer.querySelectorAll('.playlist-song');
        items.forEach((el, i) => {
          const isNow = i === player.currentTrack;
          el.classList.toggle('playing', isNow);
          const img = el.querySelector('img');
          if (img) img.classList.toggle('spinning', isNow && player.isPlaying);
        });
      }
    }

    function formatTime(seconds) {
      if (isNaN(seconds) || seconds < 0) return '0:00';
      const minutes = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
    }

    const playNext = () => {
      if (!player.playlist.length) return;
      if (player.queuedTracks.length > 0) {
        const nextUrl = player.queuedTracks.shift();
        const nextIndex = player.playlist.findIndex((t) => t.url === nextUrl);
        if (nextIndex !== -1) {
          loadTrack(nextIndex, true);
          populatePlaylistModal();
          return;
        }
      }
      if (player.isShuffle && player.playlist.length > 1) {
        let next;
        do {
          next = Math.floor(Math.random() * player.playlist.length);
        } while (next === player.currentTrack);
        loadTrack(next, true);
      } else {
        loadTrack((player.currentTrack + 1) % player.playlist.length, true);
      }
    };

    const playPrevious = () => {
      if (!player.playlist.length) return;
      loadTrack((player.currentTrack - 1 + player.playlist.length) % player.playlist.length, true);
    };

    const togglePlay = () => {
      if (!player.playlist.length) return;
      if (player.audioContext && player.audioContext.state === 'suspended') {
        player.audioContext.resume();
      }
      if (player.audio.paused) {
        wantPlay = true;
        player.audio.play().catch((e) => console.error('Playback failed:', e));
      } else {
        wantPlay = false;
        player.audio.pause();
      }
    };

    if (player.dom.toggleBtn) {
      player.dom.toggleBtn.addEventListener('click', () => {
        const isHidden = player.dom.player.classList.toggle('player-hidden');
        if (isHidden) {
          player.dom.playlistModal?.classList.remove('show');
          player.dom.settingsModal?.classList.remove('show');
        }
        if (playerConfig.enableVisualizer && player.dom.visualizerCanvas) {
          if (isHidden) {
            player.dom.toggleBtn.appendChild(player.dom.visualizerCanvas);
          } else {
            player.dom.playerBody.insertBefore(player.dom.visualizerCanvas, player.dom.playerBody.firstChild);
          }
        }
      });
    }

    player.dom.playPauseBtn?.addEventListener('click', togglePlay);
    if (playerConfig.enableLikeSystem && player.dom.likeBtn) {
      player.dom.likeBtn.addEventListener('click', () => {
        const current = player.playlist[player.currentTrack];
        if (current) toggleFavorite(current.url);
      });
    }

    if (playerConfig.enableSpeedControl && player.dom.speedBtn) {
      let currentSpeedIndex = 0;
      const speeds = [1, 1.25, 1.5, 0.85];
      player.dom.speedBtn.addEventListener('click', () => {
        currentSpeedIndex = (currentSpeedIndex + 1) % speeds.length;
        const speed = speeds[currentSpeedIndex];
        player.audio.playbackRate = speed;
        player.audio.preservesPitch = false;
        player.dom.speedBtn.innerHTML = `<i class="fas fa-tachometer-alt"></i> <span>${speed}x</span>`;
        player.dom.speedBtn.title = `Speed: ${speed}x`;
        player.dom.speedBtn.classList.toggle('toggled-glow', speed !== 1);
      });
    }

    if (playerConfig.enableSleepTimer && player.dom.sleepTimerBtn) {
      player.dom.sleepTimerBtn.addEventListener('click', () => {
        if (player.sleepTimer) {
          clearTimeout(player.sleepTimer);
          player.sleepTimer = null;
        }
        if (sleepCountdownInterval) {
          clearInterval(sleepCountdownInterval);
          sleepCountdownInterval = null;
        }

        if (player.sleepTimerDuration === 0) player.sleepTimerDuration = 15;
        else if (player.sleepTimerDuration === 15) player.sleepTimerDuration = 30;
        else if (player.sleepTimerDuration === 30) player.sleepTimerDuration = 60;
        else player.sleepTimerDuration = 0;

        if (player.sleepTimerDuration > 0) {
          player.dom.sleepTimerBtn.classList.add('active');
          let remainingSeconds = player.sleepTimerDuration * 60;
          player.dom.sleepTimerBtn.title = `Sleep in ${Math.ceil(remainingSeconds / 60)}m`;

          player.sleepTimer = setTimeout(() => {
            if (!player.audio.paused) togglePlay();
            player.sleepTimerDuration = 0;
            player.dom.sleepTimerBtn.classList.remove('active');
            player.dom.sleepTimerBtn.title = 'Sleep Timer';
            clearInterval(sleepCountdownInterval);
            showToast('Sleep Timer', 'Music stopped by timer.');
          }, remainingSeconds * 1000);

          sleepCountdownInterval = setInterval(() => {
            remainingSeconds -= 1;
            if (remainingSeconds > 0) {
              player.dom.sleepTimerBtn.title = `Sleep in ${Math.ceil(remainingSeconds / 60)}m`;
            }
          }, 1000);

          showToast('Sleep Timer', `Set for ${player.sleepTimerDuration} minutes`);
        } else {
          player.dom.sleepTimerBtn.classList.remove('active');
          player.dom.sleepTimerBtn.title = 'Sleep Timer';
          showToast('Sleep Timer', 'Timer turned off');
        }
      });
    }

    let isDraggingSlider = false;
    function bindAudioEvents(audioEl) {
      const isCurrent = () => audioEl === player.audio;

      audioEl.addEventListener('play', () => {
        if (!isCurrent()) return;
        player.isPlaying = true;
        if (!animationFrameId && playerConfig.enableVisualizer) drawVisualizer();
        if (player.dom.playPauseBtn) {
          player.dom.playPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
          player.dom.playPauseBtn.setAttribute('aria-pressed', 'true');
        }
        player.dom.toggleBtn?.classList.add('is-playing');
        const playingImg = player.dom.playlistContainer?.children[player.currentTrack]?.querySelector('img');
        if (playingImg) playingImg.classList.add('spinning');
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      });

      audioEl.addEventListener('pause', () => {
        if (!isCurrent()) return;
        player.isPlaying = false;
        player.dom.player?.classList.remove('buffering');
        if (animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }
        if (player.dom.playPauseBtn) {
          player.dom.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
          player.dom.playPauseBtn.setAttribute('aria-pressed', 'false');
        }
        player.dom.toggleBtn?.classList.remove('is-playing');
        const playingImg = player.dom.playlistContainer?.children[player.currentTrack]?.querySelector('img');
        if (playingImg) playingImg.classList.remove('spinning');
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      });

      audioEl.addEventListener('waiting', () => {
        if (isCurrent()) player.dom.player?.classList.add('buffering');
      });
      audioEl.addEventListener('playing', () => {
        if (isCurrent()) player.dom.player?.classList.remove('buffering');
      });
      audioEl.addEventListener('canplay', () => {
        if (isCurrent()) player.dom.player?.classList.remove('buffering');
      });
      audioEl.addEventListener('error', () => {
        if (!isCurrent()) return;
        player.dom.player?.classList.remove('buffering');
        player.isPlaying = false;
        lastAudioProgressAt = 0;
        if (animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }
        if (player.dom.playPauseBtn) {
          player.dom.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
          player.dom.playPauseBtn.setAttribute('aria-pressed', 'false');
        }
        player.dom.toggleBtn?.classList.remove('is-playing');
        const errCode = audioEl.error?.code;
        const errMsg = (audioEl.error?.message || '').trim();
        const errLabels = {
          1: '加载中止',
          2: '网络错误',
          3: '解码失败',
          4: '源不支持'
        };
        const track = player.playlist[player.currentTrack];
        const extMatch = track?.url?.match(/\.(ogg|flac|mp3|m4a|wav|mp4)(?:[?#]|$)/i);
        const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '?';
        const mode = isRestrictedAudioEnv ? 'compat' : 'std';
        const isBlobAttempt = audioEl.getAttribute('src')?.startsWith('blob:');
        const mime = track ? getMimeForUrl(track.url) : '';
        const canPlay = mime ? (audioEl.canPlayType(mime) || 'no') : '?';
        const reason = errLabels[errCode] || '未知错误';
        console.error('Audio playback error:', errCode, errMsg, mode, isBlobAttempt ? 'blob' : 'direct', 'can:' + canPlay, track?.url);

        if (errCode === 4 && wantPlay && !isBlobAttempt && track && blobFallbackAttemptedForToken !== loadRequestToken) {
          tryBlobFallback(track, loadRequestToken, ext, errMsg);
          return;
        }

        showToast(
          `${isBlobAttempt ? 'blob' : ''}失败 (${errCode ?? '?'} · ${ext} · can:${canPlay})`,
          errMsg ? errMsg.slice(0, 80) : `${reason} (${mode})`
        );
      });

      audioEl.addEventListener('ended', () => {
        if (!isCurrent()) return;
        const current = player.playlist[player.currentTrack];
        if (!current) return;

        if (!countedCurrentPlay) {
          countedCurrentPlay = true;
          incrementPlayCount(current);
        }

        if (player.repeatMode === 'one') {
          countedCurrentPlay = false;
          listenedSeconds = 0;
          lastTimeUpdateAt = 0;
          lastSeenAudioTime = -1;
          audioEl.currentTime = 0;
          audioEl.play().catch(() => {});
        } else if (player.currentTrack === player.playlist.length - 1 && player.repeatMode !== 'all') {
          // Stop at the end when repeat is off
        } else {
          playNext();
        }
      });

      const syncDurationDisplay = () => {
        if (isCurrent() && player.dom.totalDurationEl && Number.isFinite(audioEl.duration)) {
          player.dom.totalDurationEl.textContent = formatTime(audioEl.duration);
        }
      };
      audioEl.addEventListener('loadedmetadata', syncDurationDisplay);
      audioEl.addEventListener('durationchange', syncDurationDisplay);

      audioEl.addEventListener('timeupdate', () => {
        if (!isCurrent()) return;
        const nowTime = audioEl.currentTime || 0;
        if (nowTime > lastSeenAudioTime + 0.01) {
          lastSeenAudioTime = nowTime;
          lastAudioProgressAt = Date.now();
        }
        if (player.isPlaying && !countedCurrentPlay) {
          const delta = nowTime - lastTimeUpdateAt;
          if (delta > 0 && delta < 2) {
            listenedSeconds += delta;
            if (listenedSeconds >= 15) {
              countedCurrentPlay = true;
              incrementPlayCount(player.playlist[player.currentTrack]);
            }
          }
        }
        lastTimeUpdateAt = nowTime;

        if (audioEl.duration) {
          if (player.dom.timelineSlider && !isDraggingSlider) {
            player.dom.timelineSlider.value = (nowTime / audioEl.duration) * 100;
          }
          if (player.dom.currentTimeEl) {
            player.dom.currentTimeEl.textContent = formatTime(nowTime);
          }
        }
      });

      audioEl.addEventListener('volumechange', () => {
        if (!isCurrent()) return;
        const icon = player.dom.volumeBtn?.querySelector('i');
        if (!icon) return;
        if (audioEl.muted || audioEl.volume === 0) icon.className = 'fas fa-volume-mute';
        else if (audioEl.volume > 0.5) icon.className = 'fas fa-volume-up';
        else icon.className = 'fas fa-volume-down';
      });
    }

    function replaceAudioElement(nextUrl) {
      const oldAudio = player.audio;
      const savedVolume = Number.isFinite(oldAudio?.volume) ? oldAudio.volume : 0.2;
      const savedMuted = Boolean(oldAudio?.muted);
      const freshAudio = document.createElement('audio');
      freshAudio.id = 'audio-player';
      freshAudio.preload = 'auto';
      if (!isRestrictedAudioEnv) freshAudio.setAttribute('crossorigin', 'anonymous');
      freshAudio.volume = savedVolume;
      freshAudio.muted = savedMuted;

      if (oldAudio && oldAudio.parentNode) {
        try {
          oldAudio.pause();
          oldAudio.removeAttribute('src');
        } catch {}
        oldAudio.parentNode.replaceChild(freshAudio, oldAudio);
      } else if (player.dom.playerBody) {
        player.dom.playerBody.prepend(freshAudio);
      }

      player.audio = freshAudio;
      bindAudioEvents(freshAudio);
      freshAudio.src = nextUrl;
    }

    bindAudioEvents(player.audio);

    player.dom.nextBtn?.addEventListener('click', playNext);
    player.dom.prevBtn?.addEventListener('click', playPrevious);

    if (player.dom.timelineSlider) {
      player.dom.timelineSlider.addEventListener('input', (e) => {
        if (player.audio.duration) {
          player.audio.currentTime = (e.target.value / 100) * player.audio.duration;
        }
      });
      player.dom.timelineSlider.addEventListener('mousedown', () => {
        isDraggingSlider = true;
        player.dom.timelineSlider.classList.add('grabbing');
      });
      window.addEventListener('mouseup', () => {
        isDraggingSlider = false;
        player.dom.timelineSlider?.classList.remove('grabbing');
      });
      player.dom.timelineSlider.addEventListener(
        'touchstart',
        () => {
          isDraggingSlider = true;
        },
        { passive: true }
      );
      window.addEventListener('touchend', () => {
        isDraggingSlider = false;
      });
    }

    if (player.dom.reverbBtn && playerConfig.enableReverb) {
      const savedReverb = !isRestrictedAudioEnv && localStorage.getItem('oss_music_player_reverb') === 'true';
      player.isReverbEnabled = savedReverb;
      player.dom.reverbBtn.classList.toggle('toggled-glow', savedReverb);

      player.dom.reverbBtn.addEventListener('click', () => {
        if (isRestrictedAudioEnv) {
          showToast('Reverb', '当前浏览器使用兼容播放模式，暂不支持混响');
          return;
        }
        player.isReverbEnabled = !player.isReverbEnabled;
        localStorage.setItem('oss_music_player_reverb', player.isReverbEnabled);
        player.dom.reverbBtn.classList.toggle('toggled-glow', player.isReverbEnabled);

        if (!player.audioContext) initAudioContext();
        if (player.audioContext && player.reverbGainNode) {
          player.reverbGainNode.gain.setTargetAtTime(
            player.isReverbEnabled ? 0.6 : 0,
            player.audioContext.currentTime,
            0.1
          );
        }
        showToast('Reverb', player.isReverbEnabled ? 'On' : 'Off');
      });
    } else if (player.dom.reverbBtn) {
      player.dom.reverbBtn.style.display = 'none';
    }

    if (player.dom.shuffleBtn) {
      player.dom.shuffleBtn.addEventListener('click', () => {
        player.isShuffle = !player.isShuffle;
        player.dom.shuffleBtn.setAttribute('aria-pressed', player.isShuffle);
        localStorage.setItem('oss_music_player_isShuffle', player.isShuffle);
        player.dom.shuffleBtn.classList.toggle('toggled-glow', player.isShuffle);

        const currentSongUrl = player.playlist[player.currentTrack]?.url;
        if (player.isShuffle) {
          const shuffled = [...player.originalPlaylist];
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          player.playlist = shuffled;
        } else {
          player.playlist = [...player.originalPlaylist];
        }

        player.currentTrack = Math.max(
          0,
          player.playlist.findIndex((track) => track.url === currentSongUrl)
        );
        populatePlaylistModal();
      });
    }

    if (player.dom.repeatBtn) {
      player.dom.repeatBtn.addEventListener('click', () => {
        if (player.repeatMode === 'none') {
          player.repeatMode = 'one';
          player.dom.repeatBtn.classList.add('toggled-glow', 'repeat-one-active');
          player.dom.repeatBtn.setAttribute('aria-pressed', 'true');
        } else if (player.repeatMode === 'one') {
          player.repeatMode = 'all';
          player.dom.repeatBtn.classList.remove('repeat-one-active');
        } else {
          player.repeatMode = 'none';
          player.dom.repeatBtn.classList.remove('toggled-glow', 'repeat-one-active');
          player.dom.repeatBtn.setAttribute('aria-pressed', 'false');
        }
        localStorage.setItem('oss_music_player_repeatMode', player.repeatMode);
      });
    }

    if (player.dom.volumeSlider) {
      player.dom.volumeSlider.addEventListener('input', (e) => {
        player.audio.muted = false;
        player.audio.volume = e.target.value;
        localStorage.setItem('oss_music_player_volume', e.target.value);
      });
    }

    if (player.dom.volumeBtn) {
      let volumeBeforeMute = 0.2;
      player.dom.volumeBtn.addEventListener('click', () => {
        if (player.audio.muted || player.audio.volume === 0) {
          player.audio.muted = false;
          const restored = volumeBeforeMute > 0 ? volumeBeforeMute : 0.2;
          player.audio.volume = restored;
          if (player.dom.volumeSlider) player.dom.volumeSlider.value = restored;
          localStorage.setItem('oss_music_player_volume', restored);
        } else {
          volumeBeforeMute = player.audio.volume;
          player.audio.muted = true;
        }
      });
    }



    function togglePlaylistModal() {
      if (isPlaylistToggling || !player.dom.playlistModal) return;
      isPlaylistToggling = true;
      const isOpening = !player.dom.playlistModal.classList.contains('show');
      player.dom.playlistModal.classList.toggle('show');
      player.dom.settingsModal?.classList.remove('show');
      if (isOpening) {
        syncAllPlayCounts();
        player.playlist.forEach((song) => {
          if (!getTrackArt(song)) resolveEmbeddedCover(song);
        });
      }
      setTimeout(() => {
        isPlaylistToggling = false;
      }, 260);
    }

    function toggleSettingsModal() {
      if (!player.dom.settingsModal) return;
      const isOpening = !player.dom.settingsModal.classList.contains('show');
      player.dom.settingsModal.classList.toggle('show');
      if (isOpening) {
        player.dom.playlistModal?.classList.remove('show');
      } else {
        player.dom.playlistModal?.classList.add('show');
      }
    }

    player.dom.settingsBtn?.addEventListener('click', toggleSettingsModal);
    player.dom.settingsCloseBtn?.addEventListener('click', toggleSettingsModal);

    function populatePlaylistModal(songsToDisplay = player.playlist) {
      if (!player.dom.playlistContainer) return;
      document.querySelector('.mp-drag-ghost')?.remove();
      player.dom.playlistContainer.innerHTML = '';

      if (songsToDisplay.length === 0) {
        player.dom.playlistContainer.innerHTML =
          '<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--secondary-text); padding:20px; font-style:italic;">No songs found.</div>';
        return;
      }

      const topRanks = getTopRankedTracks();
      const isFiltered =
        (player.dom.playlistSearch && player.dom.playlistSearch.value.trim() !== '') ||
        (player.dom.filterFavBtn && player.dom.filterFavBtn.classList.contains('active'));

      songsToDisplay.forEach((song) => {
        const originalIndex = player.playlist.findIndex((pSong) => pSong.url === song.url);
        const songEl = document.createElement('div');
        songEl.className = 'playlist-song';
        songEl.dataset.trackUrl = song.url;
        songEl.setAttribute('role', 'button');
        songEl.tabIndex = 0;
        if (originalIndex === player.currentTrack) songEl.classList.add('playing');

        const isFav = isFavorite(song.url);
        const favClass = isFav ? 'active' : '';
        const favIcon = isFav ? 'fas fa-heart' : 'far fa-heart';
        const likeCount = sharedLikeCounts[song.url] || 0;
        const likeIconHtml = playerConfig.enableLikeSystem
          ? `<span class="fav-wrap" title="全站红心数: ${likeCount}"><span class="fav-count">${likeCount > 0 ? likeCount : ''}</span><i class="${favIcon} fav-icon ${favClass}"></i></span>`
          : '';

        const isVideo = song.url.toLowerCase().endsWith('.mp4');
        const videoTagHtml = isVideo ? '<span class="video-tag" title="Video File"><i class="fas fa-video"></i></span>' : '';

        const playCountHtml = buildPlayBadgeHtml(topRanks.get(song.url));

        const qIndex = player.queuedTracks.indexOf(song.url);
        let queueIconHtml = '';
        if (qIndex !== -1) {
          queueIconHtml = `<div class="queue-icon queued-badge" title="Remove from Queue" style="background:var(--highlight-color); color:var(--background-color); border-radius:50%; width:18px; height:18px; display:flex; align-items:center; justify-content:center; font-size:0.7rem; font-weight:bold; cursor:pointer; opacity:1;">${qIndex + 1}</div>`;
        } else if (originalIndex !== player.currentTrack) {
          queueIconHtml = '<i class="fas fa-level-down-alt queue-icon" title="Play Next"></i>';
        }

        const dragHandleHtml =
          isFiltered || player.playlist.length <= 1
            ? ''
            : '<i class="fas fa-grip-vertical drag-handle" title="Drag to reorder"></i>';

        const resolvedArt = getTrackArt(song);
        songEl.innerHTML = `
          ${dragHandleHtml}
          <div class="playlist-album-wrapper">
            <img src="${resolvedArt}" alt="${song.title} album art" draggable="false">
            ${videoTagHtml}
          </div>
          <div class="playlist-song-info">
            <div class="playlist-song-title-row">
              <div class="playlist-song-title-wrapper"><span class="playlist-song-title"></span></div>
              <div class="playlist-song-badges">${playCountHtml}</div>
            </div>
            <div class="playlist-song-artist"></div>
          </div>
          ${queueIconHtml}
          ${likeIconHtml}
        `;

        songEl.querySelector('.playlist-song-title').textContent = song.title;
        songEl.querySelector('.playlist-song-artist').textContent = song.artist;

        const albumImg = songEl.querySelector('.playlist-album-wrapper img');
        if (!resolvedArt) {
          albumImg.remove();
          resolveEmbeddedCover(song);
        } else {
          albumImg.addEventListener(
            'error',
            (event) => {
              event.currentTarget.remove();
            },
            { once: true }
          );
        }

        const activateSong = () => {
          if (songsToDisplay.length < player.playlist.length) {
            const clickedLocalIndex = songsToDisplay.findIndex((s) => s.url === song.url);
            if (clickedLocalIndex !== -1) {
              player.queuedTracks = [];
              for (let i = clickedLocalIndex + 1; i < songsToDisplay.length; i++) {
                player.queuedTracks.push(songsToDisplay[i].url);
              }
              showToast('Queue', 'Queued the rest of the list');
            }
          }
          loadTrack(originalIndex, true);
          if (player.dom.playlistModal?.classList.contains('show')) togglePlaylistModal();
        };

        songEl.addEventListener('click', (e) => {
          if (e.target.classList.contains('drag-handle')) return;
          if (e.target.closest('.fav-wrap')) {
            e.stopPropagation();
            toggleFavorite(song.url);
          } else if (e.target.closest('.queue-icon')) {
            e.stopPropagation();
            const existingIndex = player.queuedTracks.indexOf(song.url);
            if (existingIndex !== -1) {
              player.queuedTracks.splice(existingIndex, 1);
              showToast('Queue', `Removed "${song.title}" from queue`);
            } else {
              player.queuedTracks.push(song.url);
              showToast('Queue', `"${song.title}" added to queue`);
            }
            populatePlaylistModal();
          } else {
            activateSong();
          }
        });

        songEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activateSong();
          }
        });

        player.dom.playlistContainer.appendChild(songEl);

        requestAnimationFrame(() => {
          const titleEl = songEl.querySelector('.playlist-song-title');
          const wrapperEl = songEl.querySelector('.playlist-song-title-wrapper');
          if (titleEl && wrapperEl && wrapperEl.offsetWidth && titleEl.scrollWidth > wrapperEl.offsetWidth) {
            titleEl.classList.add('overflowing');
            const diff = titleEl.scrollWidth - wrapperEl.offsetWidth + 10;
            titleEl.style.setProperty('--overflow-width', `-${diff}px`);
          }
        });
      });

      if (player.isPlaying) {
        player.dom.playlistContainer.querySelector('.playlist-song.playing img')?.classList.add('spinning');
      }
      if (!isFiltered && player.playlist.length > 1) setupDragReorder();
    }

    function setupDragReorder() {
      let dragState = null;

      function clearIndicators() {
        player.dom.playlistContainer.querySelectorAll('.drag-over-top, .drag-over-bottom').forEach((el) => {
          el.classList.remove('drag-over-top', 'drag-over-bottom');
        });
      }

      function onDragStart(e, songEl, idx) {
        if (dragState) return;
        e.preventDefault();
        e.stopPropagation();

        const touch = e.touches ? e.touches[0] : e;
        const rect = songEl.getBoundingClientRect();

        const ghost = songEl.cloneNode(true);
        ghost.className = 'mp-drag-ghost';
        ghost.style.width = `${rect.width}px`;
        ghost.style.left = `${rect.left}px`;
        ghost.style.top = `${rect.top}px`;

        const activeTheme = playerConfig.themes[localStorage.getItem('oss_music_player_theme') || playerConfig.defaultTheme];
        if (activeTheme) {
          for (const [k, v] of Object.entries(activeTheme)) {
            if (k !== 'name') ghost.style.setProperty(k, v);
          }
        }
        document.body.appendChild(ghost);
        songEl.classList.add('dragging');

        dragState = { index: idx, songEl, ghost, offsetY: touch.clientY - rect.top };

        document.addEventListener('mousemove', onDragMove);
        document.addEventListener('mouseup', onDragEnd);
        document.addEventListener('touchmove', onDragMove, { passive: false });
        document.addEventListener('touchend', onDragEnd);
      }

      function onDragMove(e) {
        if (!dragState) return;
        e.preventDefault();

        const touch = e.touches ? e.touches[0] : e;
        dragState.ghost.style.top = `${touch.clientY - dragState.offsetY}px`;
        clearIndicators();

        const songs = player.dom.playlistContainer.querySelectorAll('.playlist-song:not(.dragging)');
        for (const el of songs) {
          const r = el.getBoundingClientRect();
          if (touch.clientY >= r.top && touch.clientY <= r.bottom) {
            el.classList.add(touch.clientY < r.top + r.height / 2 ? 'drag-over-top' : 'drag-over-bottom');
            break;
          }
        }

        const cr = player.dom.playlistContainer.getBoundingClientRect();
        const edge = 40;
        if (touch.clientY < cr.top + edge && touch.clientY > cr.top) {
          player.dom.playlistContainer.scrollTop -= 8;
        } else if (touch.clientY > cr.bottom - edge && touch.clientY < cr.bottom) {
          player.dom.playlistContainer.scrollTop += 8;
        }
      }

      function onDragEnd() {
        if (!dragState) return;
        document.removeEventListener('mousemove', onDragMove);
        document.removeEventListener('mouseup', onDragEnd);
        document.removeEventListener('touchmove', onDragMove);
        document.removeEventListener('touchend', onDragEnd);

        const overEl = player.dom.playlistContainer.querySelector('.drag-over-top, .drag-over-bottom');
        if (overEl) {
          const allSongs = [...player.dom.playlistContainer.querySelectorAll('.playlist-song')];
          let dropIdx = allSongs.indexOf(overEl);
          if (overEl.classList.contains('drag-over-bottom')) dropIdx += 1;
          if (dragState.index < dropIdx) dropIdx -= 1;

          if (dragState.index !== dropIdx) {
            const currentUrl = player.playlist[player.currentTrack]?.url;
            const [moved] = player.playlist.splice(dragState.index, 1);
            player.playlist.splice(dropIdx, 0, moved);

            if (!player.isShuffle) player.originalPlaylist = [...player.playlist];
            if (currentUrl) player.currentTrack = player.playlist.findIndex((t) => t.url === currentUrl);

            localStorage.setItem('oss_music_player_order', JSON.stringify(player.playlist.map((t) => t.url)));

            dragState.songEl.classList.remove('dragging');
            clearIndicators();
            dragState.ghost.remove();
            dragState = null;
            populatePlaylistModal();
            return;
          }
        }

        dragState.songEl.classList.remove('dragging');
        clearIndicators();
        dragState.ghost.remove();
        dragState = null;
      }

      player.dom.playlistContainer.querySelectorAll('.playlist-song').forEach((songEl, idx) => {
        const handle = songEl.querySelector('.drag-handle');
        if (!handle) return;
        handle.addEventListener('mousedown', (e) => onDragStart(e, songEl, idx));
        handle.addEventListener('touchstart', (e) => onDragStart(e, songEl, idx), { passive: false });
      });
    }

    player.dom.playlistBtn?.addEventListener('click', togglePlaylistModal);
    player.dom.playlistModal?.querySelector('.modal-close-btn')?.addEventListener('click', togglePlaylistModal);

    const filterPlaylist = () => {
      if (!player.dom.playlistSearch) return;
      const searchTerm = player.dom.playlistSearch.value.toLowerCase();
      const showFavsOnly = player.dom.filterFavBtn && player.dom.filterFavBtn.classList.contains('active');

      const filteredSongs = player.playlist.filter((song) => {
        const matchesSearch =
          song.title.toLowerCase().includes(searchTerm) || song.artist.toLowerCase().includes(searchTerm);
        const matchesFav = showFavsOnly ? isFavorite(song.url) : true;
        return matchesSearch && matchesFav;
      });
      populatePlaylistModal(filteredSongs);
    };

    player.dom.playlistSearch?.addEventListener('input', filterPlaylist);
    if (playerConfig.enableLikeSystem && player.dom.filterFavBtn) {
      player.dom.filterFavBtn.addEventListener('click', () => {
        player.dom.filterFavBtn.classList.toggle('active');
        filterPlaylist();
      });
    }

    document.addEventListener('click', (e) => {
      if (player.dom.playlistModal?.classList.contains('show')) {
        const modalContent = player.dom.playlistModal.querySelector('.modal-content');
        if (
          modalContent &&
          !e.composedPath().includes(modalContent) &&
          !e.target.closest('.album-art-container') &&
          !e.target.closest('.queue-icon') &&
          !e.target.closest('#settings-btn')
        ) {
          togglePlaylistModal();
        }
      }
      if (player.dom.settingsModal?.classList.contains('show')) {
        const modalContent = player.dom.settingsModal.querySelector('.modal-content');
        if (modalContent && !e.composedPath().includes(modalContent) && !e.target.closest('#settings-btn')) {
          toggleSettingsModal();
        }
      }
    });

    function setupKeyboardShortcuts() {
      document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;

        switch (e.code) {
          case 'Space':
            if (e.target.closest('a, button, [role="button"]')) return;
            e.preventDefault();
            togglePlay();
            break;
          case 'ArrowRight':
            playNext();
            break;
          case 'ArrowLeft':
            playPrevious();
            break;
          case 'KeyM':
            player.audio.muted = !player.audio.muted;
            break;
          default:
            break;
        }
      });
    }

    function setupMediaSession() {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler('play', togglePlay);
        navigator.mediaSession.setActionHandler('pause', togglePlay);
        navigator.mediaSession.setActionHandler('nexttrack', playNext);
        navigator.mediaSession.setActionHandler('previoustrack', playPrevious);
      }
    }

    function setupPlaylistButtonProximity() {
      const btn = player.dom.playlistBtn;
      if (!btn || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

      const minOpacity = 0.12;
      const maxOpacity = 0.58;
      const maxRadius = 180;
      let btnCenter = null;
      let lastOpacity = -1;
      let pointerX = -9999;
      let pointerY = -9999;
      let rafId = 0;

      const invalidateCenter = () => {
        btnCenter = null;
      };

      const readCenter = () => {
        if (player.dom.player.classList.contains('player-hidden')) return null;
        if (!btnCenter) {
          const rect = btn.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            btnCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          }
        }
        return btnCenter;
      };

      const applyOpacity = (value) => {
        if (Math.abs(value - lastOpacity) < 0.005) return;
        lastOpacity = value;
        btn.style.opacity = value.toFixed(3);
      };

      const update = () => {
        rafId = 0;
        const center = readCenter();
        if (!center) {
          applyOpacity(minOpacity);
          return;
        }
        const dist = Math.hypot(pointerX - center.x, pointerY - center.y);
        const ratio = Math.max(0, 1 - dist / maxRadius);
        const opacity = minOpacity + (maxOpacity - minOpacity) * (ratio * ratio);
        applyOpacity(opacity);
      };

      const scheduleUpdate = () => {
        if (!rafId) rafId = requestAnimationFrame(update);
      };

      document.addEventListener(
        'pointermove',
        (e) => {
          if (e.pointerType === 'touch') return;
          pointerX = e.clientX;
          pointerY = e.clientY;
          scheduleUpdate();
        },
        { passive: true }
      );

      document.documentElement.addEventListener('pointerleave', () => {
        pointerX = -9999;
        pointerY = -9999;
        applyOpacity(minOpacity);
      });

      window.addEventListener('blur', () => {
        pointerX = -9999;
        pointerY = -9999;
        applyOpacity(minOpacity);
      });

      window.addEventListener('resize', invalidateCenter, { passive: true });
      player.dom.player.addEventListener('transitionend', (e) => {
        if (e.target === player.dom.player && e.propertyName === 'transform') {
          invalidateCenter();
          scheduleUpdate();
        }
      });
      player.dom.toggleBtn?.addEventListener('click', () => {
        invalidateCenter();
        setTimeout(() => {
          invalidateCenter();
          scheduleUpdate();
        }, 460);
      });

      applyOpacity(minOpacity);
    }

    function initializePlayer() {
      if (playerConfig.enableVisualizer && player.dom.toggleBtn && player.dom.visualizerCanvas) {
        player.dom.toggleBtn.appendChild(player.dom.visualizerCanvas);
      }

      setupThemeSwitcher();
      applyTheme(localStorage.getItem('oss_music_player_theme') || playerConfig.defaultTheme);

      const savedOrder = JSON.parse(localStorage.getItem('oss_music_player_order') || 'null');
      if (savedOrder) {
        const reordered = [];
        for (const url of savedOrder) {
          const song = player.originalPlaylist.find((s) => s.url === url);
          if (song) reordered.push(song);
        }
        for (const song of player.originalPlaylist) {
          if (!reordered.some((s) => s.url === song.url)) reordered.push(song);
        }
        player.playlist = reordered;
        player.originalPlaylist = [...reordered];
      }

      populatePlaylistModal();

      const videoFloatingToggle = document.getElementById('video-floating-toggle');
      if (videoFloatingToggle) {
        const isFloating = localStorage.getItem('oss_music_player_video_floating') === 'true';
        videoFloatingToggle.checked = isFloating;
        player.dom.player.classList.toggle('video-floating', isFloating);

        videoFloatingToggle.addEventListener('change', (e) => {
          const floating = e.target.checked;
          localStorage.setItem('oss_music_player_video_floating', floating);
          player.dom.player.classList.toggle('video-floating', floating);
        });
      }

      const savedShuffle = localStorage.getItem('oss_music_player_isShuffle') === 'true';
      const savedVolume = parseFloat(localStorage.getItem('oss_music_player_volume'));
      const initialVolume = Number.isFinite(savedVolume) ? savedVolume : 0.2;
      const savedRepeatMode = localStorage.getItem('oss_music_player_repeatMode') || 'none';

      player.audio.volume = initialVolume;
      if (player.dom.volumeSlider) player.dom.volumeSlider.value = initialVolume;

      player.repeatMode = savedRepeatMode;
      if (player.dom.repeatBtn) {
        if (player.repeatMode === 'all') {
          player.dom.repeatBtn.classList.add('toggled-glow');
          player.dom.repeatBtn.setAttribute('aria-pressed', 'true');
        } else if (player.repeatMode === 'one') {
          player.dom.repeatBtn.classList.add('toggled-glow', 'repeat-one-active');
          player.dom.repeatBtn.setAttribute('aria-pressed', 'true');
        }
      }

      if (savedShuffle && player.dom.shuffleBtn) player.dom.shuffleBtn.click();

      const savedTrack = parseInt(localStorage.getItem('oss_music_player_currentTrack'), 10) || 0;
      loadTrack(savedTrack > 0 && savedTrack < player.playlist.length ? savedTrack : 0);

      setupKeyboardShortcuts();
      setupMediaSession();
      setupPlaylistButtonProximity();

      const requestBtn = document.getElementById('request-song-btn');
      const requestPanel = document.getElementById('request-panel');
      const requestForm = document.getElementById('request-form');
      const requestStatus = document.getElementById('request-status');
      requestBtn?.addEventListener('click', () => {
        if (!requestPanel) return;
        const opening = requestPanel.hidden;
        requestPanel.hidden = !opening;
        requestBtn.classList.toggle('active', opening);
      });
      requestForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const titleInput = document.getElementById('request-title');
        const artistInput = document.getElementById('request-artist');
        const noteInput = document.getElementById('request-note');
        const title = titleInput?.value.trim() || '';
        const artist = artistInput?.value.trim() || '';
        const note = noteInput?.value.trim() || '';
        if (!title || !window.SITE_API) return;
        if (requestStatus) requestStatus.textContent = '提交中…';
        try {
          await window.SITE_API.requestSong({ title, artist, note });
          if (requestStatus) requestStatus.textContent = `已收到点歌：《${title}》`;
          requestForm.reset();
        } catch (err) {
          if (requestStatus) requestStatus.textContent = err.message || '提交失败，请稍后重试';
        }
      });

      if (window.SITE_API) {
        window.SITE_API.onStats(applySiteStatsToPlayer);
      } else {
        syncAllPlayCounts(true);
      }
    }

    initializePlayer();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountMusicPlayer);
  } else {
    mountMusicPlayer();
  }
})();
