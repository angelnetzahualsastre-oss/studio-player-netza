(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const el = {
    downloadBtn: $('downloadBtn'),
    downloadBtnLabel: $('downloadBtnLabel'),
    fileInput: $('fileInput'),
    urlForm: $('urlForm'),
    urlInput: $('urlInput'),
    clearPlaylist: $('clearPlaylist'),
    dropzone: $('dropzone'),
    playlist: $('playlist'),
    playlistCount: $('playlistCount'),
    communityPanel: $('communityPanel'),
    communityStatus: $('communityStatus'),
    communityCount: $('communityCount'),
    authBox: $('authBox'),
    guestBtn: $('guestBtn'),
    guestBox: $('guestBox'),
    guestLoginBtn: $('guestLoginBtn'),
    tabLogin: $('tabLogin'),
    tabRegister: $('tabRegister'),
    loginForm: $('loginForm'),
    loginUser: $('loginUser'),
    loginPass: $('loginPass'),
    registerForm: $('registerForm'),
    registerUser: $('registerUser'),
    registerName: $('registerName'),
    registerPass: $('registerPass'),
    userBox: $('userBox'),
    userName: $('userName'),
    logoutBtn: $('logoutBtn'),
    uploadForm: $('uploadForm'),
    uploadTitle: $('uploadTitle'),
    uploadAuthor: $('uploadAuthor'),
    uploadFile: $('uploadFile'),
    uploadFileName: $('uploadFileName'),
    uploadSubmit: $('uploadSubmit'),
    uploadProgress: $('uploadProgress'),
    communityFeed: $('communityFeed'),
    playerShell: $('playerShell'),
    video: $('video'),
    emptyState: $('emptyState'),
    bigPlay: $('bigPlay'),
    loading: $('loading'),
    errorBox: $('errorBox'),
    errorText: $('errorText'),
    dismissError: $('dismissError'),
    overlayTitle: $('overlayTitle'),
    progressWrap: $('progressWrap'),
    buffered: $('buffered'),
    played: $('played'),
    progressThumb: $('progressThumb'),
    timeTooltip: $('timeTooltip'),
    seek: $('seek'),
    playBtn: $('playBtn'),
    backBtn: $('backBtn'),
    forwardBtn: $('forwardBtn'),
    currentTime: $('currentTime'),
    duration: $('duration'),
    muteBtn: $('muteBtn'),
    volume: $('volume'),
    speed: $('speed'),
    loopBtn: $('loopBtn'),
    pipBtn: $('pipBtn'),
    fullscreenBtn: $('fullscreenBtn'),
    videoTitle: $('videoTitle'),
    videoMeta: $('videoMeta'),
    likeBox: $('likeBox'),
    likeVideoTitle: $('likeVideoTitle'),
    likeCount: $('likeCount'),
    likeBtn: $('likeBtn'),
    likeBtnLabel: $('likeBtnLabel'),
    toast: $('toast')
  };

  const publicLinks = globalThis.PUBLIC_LINKS || {};
  const i18n = globalThis.I18N;
  const tr = (key, vars) => (i18n ? i18n.t(key, vars) : key);
  const SETTINGS_KEY = 'studio-player-settings-v1';
  const COMMUNITY_TOKEN_KEY = 'studio-player-community-token-v1';
  const COMMUNITY_USER_KEY = 'studio-player-community-user-v1';
  const COMMUNITY_GUEST_KEY = 'studio-player-community-guest-v1';
  const CLIENT_ID_KEY = 'studio-player-client-id-v1';
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

  const DEMOS = [
    { title: 'Big Buck Bunny', src: 'https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4', metaKey: 'meta.demo' },
    { title: 'Elephants Dream', src: 'https://storage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4', metaKey: 'meta.demo' },
    { title: 'For Bigger Joyrides', src: 'https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4', metaKey: 'meta.demo' }
  ];

  const state = {
    playlist: [],
    currentIndex: -1,
    settings: loadSettings(),
    dragIndex: null,
    toastTimer: null,
    likeBusy: null,
    community: {
      clientId: loadClientId(),
      config: null,
      token: '',
      user: null,
      guest: false,
      videos: [],
      connected: false,
      pollTimer: null
    }
  };

  /* Utilidades */

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function uid() {
    try {
      if (globalThis.crypto && globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
    } catch (_) {
      /* sin crypto seguro */
    }
    return `v-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function loadClientId() {
    try {
      let id = localStorage.getItem(CLIENT_ID_KEY);
      if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
        id = uid().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
        if (id.length < 8) id = `g-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem(CLIENT_ID_KEY, id);
      }
      return id;
    } catch (err) {
      return `g-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  }

  function loadSettings() {
    const fallback = { volume: 0.8, muted: false, speed: 1, loop: false };
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      const volume = Number(saved.volume);
      const speed = Number(saved.speed);
      return {
        volume: Number.isFinite(volume) ? clamp(volume, 0, 1) : fallback.volume,
        muted: Boolean(saved.muted),
        speed: SPEEDS.includes(speed) ? speed : fallback.speed,
        loop: Boolean(saved.loop)
      };
    } catch (_) {
      return fallback;
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {
      /* almacenamiento no disponible */
    }
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    const units = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / Math.pow(1024, index);
    return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
  }

  function icon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${id}`);
    svg.appendChild(use);
    return svg;
  }

  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
  }

  function showError(message) {
    el.errorText.textContent = message;
    el.errorBox.hidden = false;
    el.loading.hidden = true;
  }

  function hideError() {
    el.errorBox.hidden = true;
  }

  function isPendingUrl(url) {
    if (!url || /TU-|example/i.test(url)) return true;
    try {
      return !/^(?:https?|file|oc-preview):$/i.test(new URL(url, location.href).protocol);
    } catch (err) {
      return true;
    }
  }

  function absoluteUrl(url) {
    try {
      return new URL(url, location.href).href;
    } catch (err) {
      return url;
    }
  }

  /* Lista de reproducción */

  function createDemoItem(demo) {
    return { id: uid(), title: demo.title, src: demo.src, metaKey: demo.metaKey, type: 'url' };
  }

  function playlistMeta(item) {
    if (item.metaKey) return tr(item.metaKey);
    if (item.type === 'file') return `${tr('meta.localFile')} · ${formatBytes(item.size)}`;
    if (item.type === 'community') {
      return `${item.author || tr('community.anonymous')} · ${formatBytes(item.size)} · ${formatTime(item.duration)}`;
    }
    return `${tr('meta.remoteUrl')} · ${item.host}`;
  }

  function fileToItem(file) {
    return {
      id: uid(),
      title: file.name.replace(/\.[^.]+$/, '') || tr('video.untitled'),
      src: URL.createObjectURL(file),
      size: file.size,
      type: 'file'
    };
  }

  function urlToItem(raw) {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(tr('toast.validUrl'));
    }
    const rawName = parsed.pathname.split('/').filter(Boolean).pop() || tr('video.remote');
    let name = rawName;
    try {
      name = decodeURIComponent(rawName);
    } catch (_) {
      /* nombre sin decodificar */
    }
    const title = name
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/[._-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 70) || tr('video.remote');

    return {
      id: uid(),
      title,
      src: parsed.href,
      host: parsed.hostname,
      type: 'url'
    };
  }

  function renderPlaylist() {
    el.playlist.replaceChildren();
    el.playlistCount.textContent = String(state.playlist.length);

    if (!state.playlist.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-playlist';
      empty.textContent = tr('playlist.empty');
      el.playlist.appendChild(empty);
      return;
    }

    state.playlist.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = `playlist-item${index === state.currentIndex ? ' active' : ''}`;
      li.dataset.index = String(index);
      li.draggable = true;
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.setAttribute('aria-label', tr('playlist.play', { title: item.title }));

      const indexBox = document.createElement('span');
      indexBox.className = 'item-index';
      if (index === state.currentIndex) indexBox.appendChild(icon('i-play'));
      else indexBox.textContent = String(index + 1).padStart(2, '0');

      const info = document.createElement('span');
      info.className = 'item-info';
      const title = document.createElement('span');
      title.className = 'item-title';
      title.textContent = item.title;
      title.title = item.title;
      const meta = document.createElement('span');
      meta.className = 'item-meta';
      meta.textContent = playlistMeta(item);
      info.append(title, meta);

      const remove = document.createElement('button');
      remove.className = 'item-remove';
      remove.type = 'button';
      remove.title = tr('playlist.remove');
      remove.setAttribute('aria-label', tr('playlist.removeVideo', { title: item.title }));
      remove.appendChild(icon('i-trash'));
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        removeVideo(index);
      });

      li.append(indexBox, info, remove);

      li.addEventListener('click', () => selectVideo(index, true));
      li.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          selectVideo(index, true);
        }
      });

      li.addEventListener('dragstart', (event) => {
        state.dragIndex = index;
        li.classList.add('dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(index));
      });
      li.addEventListener('dragend', () => {
        state.dragIndex = null;
        li.classList.remove('dragging');
        el.playlist.querySelectorAll('.dragover').forEach((node) => node.classList.remove('dragover'));
      });
      li.addEventListener('dragover', (event) => {
        event.preventDefault();
        li.classList.add('dragover');
      });
      li.addEventListener('dragleave', () => li.classList.remove('dragover'));
      li.addEventListener('drop', (event) => {
        event.preventDefault();
        li.classList.remove('dragover');
        const from = state.dragIndex !== null ? state.dragIndex : Number(event.dataTransfer.getData('text/plain'));
        if (!Number.isInteger(from) || from === index) return;
        const [moved] = state.playlist.splice(from, 1);
        state.playlist.splice(index, 0, moved);
        if (state.currentIndex === from) {
          state.currentIndex = index;
        } else if (from < state.currentIndex && index >= state.currentIndex) {
          state.currentIndex -= 1;
        } else if (from > state.currentIndex && index <= state.currentIndex) {
          state.currentIndex += 1;
        }
        renderPlaylist();
        toast(tr('toast.orderUpdated'));
      });

      el.playlist.appendChild(li);
    });
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []).filter((file) =>
      file.type.startsWith('video/') || /\.(mp4|m4v|webm|ogv|ogg|mov|mkv|avi)$/i.test(file.name)
    );

    if (!files.length) {
      toast(tr('playlist.invalidFiles'));
      return;
    }

    const firstNew = state.playlist.length;
    files.forEach((file) => state.playlist.push(fileToItem(file)));
    renderPlaylist();
    selectVideo(firstNew, true);
    toast(files.length === 1 ? tr('toast.addedOne') : tr('toast.addedMany', { count: files.length }));
  }

  function addUrl(raw) {
    try {
      const item = urlToItem(raw);
      const index = state.playlist.length;
      state.playlist.push(item);
      renderPlaylist();
      selectVideo(index, true);
      toast(tr('toast.urlAdded'));
    } catch (error) {
      toast(error.message || tr('toast.invalidUrl'));
    }
  }

  function removeVideo(index) {
    if (index < 0 || index >= state.playlist.length) return;
    const [removed] = state.playlist.splice(index, 1);
    if (removed && removed.type === 'file') URL.revokeObjectURL(removed.src);

    if (!state.playlist.length) {
      showEmptyState();
      toast(tr('toast.playlistEmpty'));
      return;
    }

    if (index === state.currentIndex) selectVideo(Math.min(index, state.playlist.length - 1), false);
    else if (index < state.currentIndex) state.currentIndex -= 1;
    renderPlaylist();
    toast(tr('toast.removed'));
  }

  function clearPlaylist() {
    state.playlist.forEach((item) => {
      if (item.type === 'file') URL.revokeObjectURL(item.src);
    });
    state.playlist = [];
    showEmptyState();
    toast(tr('toast.cleared'));
  }

  function resetProgress() {
    el.currentTime.textContent = '0:00';
    el.duration.textContent = '0:00';
    el.played.style.width = '0%';
    el.buffered.style.width = '0%';
    el.progressThumb.style.left = '0%';
    el.seek.value = '0';
    el.timeTooltip.hidden = true;
  }

  function selectVideo(index, autoplay = false) {
    if (index < 0 || index >= state.playlist.length) return;
    const item = state.playlist[index];
    state.currentIndex = index;

    hideError();
    el.loading.hidden = true;
    el.emptyState.hidden = true;
    el.bigPlay.hidden = false;
    resetProgress();

    el.video.src = item.src;
    el.video.load();
    el.video.playbackRate = state.settings.speed;
    el.video.loop = state.settings.loop;

    el.videoTitle.textContent = item.title;
    el.overlayTitle.textContent = item.title;
    const sourceKind = item.type === 'url' ? 'remote' : item.type;
    const sourceLabel = tr(`meta.source.${sourceKind}`);
    el.videoMeta.textContent = `${playlistMeta(item)} · ${sourceLabel}`;

    renderPlaylist();
    renderLikeBox();
    updatePlayButton();
    updateBuffered();
    if (autoplay) playVideo();
  }

  function showEmptyState() {
    state.currentIndex = -1;
    el.video.pause();
    el.video.removeAttribute('src');
    el.video.load();
    resetProgress();
    el.videoTitle.textContent = tr('player.selectVideo');
    el.videoMeta.textContent = tr('player.selectText');
    el.overlayTitle.textContent = '';
    el.emptyState.hidden = false;
    el.bigPlay.hidden = true;
    el.loading.hidden = true;
    hideError();
    el.playerShell.classList.remove('playing');
    renderPlaylist();
    renderLikeBox();
  }

  function playNext() {
    if (state.currentIndex < state.playlist.length - 1) selectVideo(state.currentIndex + 1, true);
    else toast(tr('toast.lastVideo'));
  }

  /* Reproducción */

  function playVideo() {
    if (!el.video.getAttribute('src')) {
      toast(tr('toast.needVideo'));
      return;
    }
    const promise = el.video.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch((error) => {
        if (error.name === 'NotAllowedError') toast(tr('toast.playHint'));
        else if (error.name === 'NotSupportedError') showError(tr('error.4'));
      });
    }
  }

  function togglePlay() {
    if (el.video.paused || el.video.ended) playVideo();
    else el.video.pause();
  }

  function seekBy(seconds) {
    const duration = el.video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    el.video.currentTime = clamp(el.video.currentTime + seconds, 0, duration);
  }

  function updatePlayButton() {
    const playing = !el.video.paused && !el.video.ended;
    el.playBtn.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
    const label = tr(playing ? 'controls.pause' : 'controls.play');
    el.playBtn.setAttribute('aria-label', label);
    el.bigPlay.setAttribute('aria-label', label);
    el.playerShell.classList.toggle('playing', playing);
  }

  function updateProgress() {
    const duration = el.video.duration;
    const current = el.video.currentTime;
    const percent = Number.isFinite(duration) && duration > 0 ? clamp((current / duration) * 100, 0, 100) : 0;
    el.played.style.width = `${percent}%`;
    el.progressThumb.style.left = `${percent}%`;
    el.seek.value = String(Math.round((percent / 100) * 1000));
    el.currentTime.textContent = formatTime(current);
    el.duration.textContent = formatTime(duration);
  }

  function updateBuffered() {
    const duration = el.video.duration;
    if (!el.video.buffered.length || !Number.isFinite(duration) || duration <= 0) {
      el.buffered.style.width = '0%';
      return;
    }
    const end = el.video.buffered.end(el.video.buffered.length - 1);
    el.buffered.style.width = `${clamp((end / duration) * 100, 0, 100)}%`;
  }

  /* Enlaces públicos */

  function localizedLabel(configured, key, spanishDefault) {
    if (!configured || configured === spanishDefault) return tr(key);
    return configured;
  }

  function renderPublicLinks() {
    const url = publicLinks.downloadUrl;
    if (isPendingUrl(url)) {
      el.downloadBtn.hidden = true;
      return;
    }
    el.downloadBtn.href = absoluteUrl(url);
    el.downloadBtnLabel.textContent = localizedLabel(publicLinks.downloadLabel, 'download.default', 'Descargar app');
    el.downloadBtn.hidden = false;
  }

  /* Ajustes */

  function applySettings() {
    el.video.volume = state.settings.volume;
    el.video.muted = state.settings.muted;
    el.video.playbackRate = state.settings.speed;
    el.video.loop = state.settings.loop;
    el.volume.value = String(state.settings.volume);
    el.speed.value = String(state.settings.speed);
    el.loopBtn.setAttribute('aria-pressed', String(state.settings.loop));
    updateVolumeUI();
  }

  function updateVolumeUI() {
    const silent = el.video.muted || el.video.volume === 0;
    el.muteBtn.querySelector('use').setAttribute('href', silent ? '#i-volume-off' : '#i-volume');
    el.muteBtn.setAttribute('aria-label', tr(silent ? 'controls.unmute' : 'controls.mute'));
    el.volume.value = String(el.video.volume);
  }

  function setMuted(muted) {
    el.video.muted = muted;
    state.settings.muted = muted;
    updateVolumeUI();
    saveSettings();
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (el.playerShell.requestFullscreen) await el.playerShell.requestFullscreen();
      else toast(tr('toast.fullscreenUnavailable'));
    } catch (_) {
      toast(tr('toast.fullscreenError'));
    }
  }

  async function togglePip() {
    if (!document.pictureInPictureEnabled || !el.video.requestPictureInPicture) {
      toast(tr('toast.pipUnavailable'));
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await el.video.requestPictureInPicture();
    } catch (_) {
      toast(tr('toast.pipError'));
    }
  }

  /* Comunidad */

  function apiBase() {
    const configured = (publicLinks.apiUrl || '').replace(/\/$/, '');
    if (/^https?:$/.test(location.protocol)) {
      if (configured && !/TU-|example/i.test(configured) && !/^http:\/\/localhost/i.test(configured)) {
        return configured;
      }
      return '';
    }
    if (configured && !/TU-|example/i.test(configured)) return configured;
    return 'http://localhost:8000';
  }

  function communityFetch(path, options) {
    const opts = Object.assign({}, options || {});
    opts.headers = Object.assign({}, opts.headers);
    opts.headers['X-Client-Id'] = state.community.clientId;
    if (state.community.token) opts.headers.Authorization = 'Bearer ' + state.community.token;
    return fetch(apiBase() + path, opts);
  }

  function setCommunityStatus(message, kind) {
    el.communityStatus.textContent = message;
    el.communityStatus.className = 'community-status' + (kind ? ' ' + kind : '');
  }

  function loadStoredAuth() {
    try {
      state.community.token = localStorage.getItem(COMMUNITY_TOKEN_KEY) || '';
      const raw = localStorage.getItem(COMMUNITY_USER_KEY) || '';
      state.community.user = raw ? JSON.parse(raw) : null;
      state.community.guest = localStorage.getItem(COMMUNITY_GUEST_KEY) === '1';
    } catch (err) {
      state.community.token = '';
      state.community.user = null;
      state.community.guest = false;
    }
  }

  function saveAuth(token, user) {
    state.community.token = token || '';
    state.community.user = user || null;
    state.community.guest = false;
    try {
      if (state.community.token) {
        localStorage.setItem(COMMUNITY_TOKEN_KEY, state.community.token);
        localStorage.setItem(COMMUNITY_USER_KEY, JSON.stringify(state.community.user));
      } else {
        localStorage.removeItem(COMMUNITY_TOKEN_KEY);
        localStorage.removeItem(COMMUNITY_USER_KEY);
      }
      localStorage.removeItem(COMMUNITY_GUEST_KEY);
    } catch (err) {
      /* almacenamiento no disponible */
    }
    renderAuthUI();
  }

  function setGuest(active, notify) {
    state.community.guest = Boolean(active);
    if (state.community.guest) {
      state.community.token = '';
      state.community.user = null;
    }
    try {
      if (state.community.guest) {
        localStorage.setItem(COMMUNITY_GUEST_KEY, '1');
        localStorage.removeItem(COMMUNITY_TOKEN_KEY);
        localStorage.removeItem(COMMUNITY_USER_KEY);
      } else {
        localStorage.removeItem(COMMUNITY_GUEST_KEY);
      }
    } catch (err) {
      /* almacenamiento no disponible */
    }
    renderAuthUI();
    if (state.community.guest && notify) toast(tr('auth.guestWelcome'));
  }

  function renderAuthUI() {
    const user = state.community.user;
    const guest = state.community.guest && !user;
    el.authBox.hidden = Boolean(user || guest);
    el.guestBox.hidden = !guest;
    el.userBox.hidden = !user;
    el.uploadForm.hidden = !user;
    if (user) el.userName.textContent = user.displayName || user.username;
  }

  function setAuthMode(mode) {
    const register = mode === 'register';
    el.loginForm.hidden = register;
    el.registerForm.hidden = !register;
    el.tabLogin.classList.toggle('active', !register);
    el.tabRegister.classList.toggle('active', register);
  }

  async function initCommunity() {
    loadStoredAuth();
    renderAuthUI();

    try {
      const response = await fetch(apiBase() + '/api/config');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      state.community.config = await response.json();
      state.community.connected = true;
      setCommunityStatus(tr('community.statusConnected', { seconds: state.community.config.maxSeconds, size: formatBytes(state.community.config.maxBytes) }), 'ok');
    } catch (err) {
      state.community.connected = false;
      setCommunityStatus(tr('community.statusOffline'), 'error');
    }

    if (state.community.token) {
      try {
        const response = await communityFetch('/api/me');
        if (response.ok) {
          const user = await response.json();
          saveAuth(state.community.token, user);
        } else {
          saveAuth('', null);
          toast(tr('auth.sessionInvalid'));
        }
      } catch (err) {
        /* sin conexión: conservamos la sesión guardada */
      }
    }

    await loadCommunityVideos();
    state.community.pollTimer = setInterval(loadCommunityVideos, 20000);
  }

  async function loadCommunityVideos() {
    try {
      const response = await fetch(apiBase() + '/api/videos');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      state.community.videos = Array.isArray(data.videos) ? data.videos : [];
      el.communityCount.textContent = String(state.community.videos.length);
      renderCommunityFeed();
    } catch (err) {
      /* el feed se actualizará en el próximo intento */
    }
  }

  function renderCommunityFeed() {
    el.communityFeed.replaceChildren();
    const videos = state.community.videos;

    if (!videos.length) {
      const empty = document.createElement('li');
      empty.className = 'community-empty';
      empty.textContent = tr('community.empty');
      el.communityFeed.appendChild(empty);
      renderLikeBox();
      return;
    }

    videos.forEach((video) => {
      const li = document.createElement('li');
      li.className = 'community-item';

      const info = document.createElement('span');
      info.className = 'community-item-info';
      const title = document.createElement('span');
      title.className = 'community-item-title';
      title.textContent = video.title || tr('video.untitled');
      title.title = title.textContent;
      const meta = document.createElement('span');
      meta.className = 'community-item-meta';
      const views = Number(video.views) || 0;
      meta.textContent = `${video.author || tr('community.anonymous')} · ${formatBytes(video.size)} · ${formatTime(video.duration)} · ${tr('community.views', { count: views })}`;
      info.append(title, meta);

      const like = document.createElement('button');
      like.type = 'button';
      like.className = 'community-like' + (video.liked ? ' liked' : '');
      like.setAttribute('aria-pressed', String(Boolean(video.liked)));
      like.title = tr(video.liked ? 'like.remove' : 'like.add', { title: video.title || tr('video.untitled') });
      like.setAttribute('aria-label', like.title);
      like.appendChild(icon('i-heart'));
      const likeNumber = document.createElement('span');
      likeNumber.textContent = String(Number(video.likes) || 0);
      like.appendChild(likeNumber);
      like.addEventListener('click', () => toggleLike(video));

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'community-play';
      play.textContent = tr('community.view');
      play.addEventListener('click', () => playCommunityVideo(video));

      li.append(info, like, play);

      if (video.canDelete) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'community-delete';
        remove.title = tr('community.deleteVideo');
        remove.setAttribute('aria-label', tr('playlist.removeVideo', { title: video.title }));
        remove.appendChild(icon('i-trash'));
        remove.addEventListener('click', () => deleteCommunityVideo(video));
        li.appendChild(remove);
      }

      el.communityFeed.appendChild(li);
    });

    renderLikeBox();
  }

  function currentCommunityVideo() {
    const item = state.playlist[state.currentIndex];
    if (!item || item.type !== 'community' || !item.communityId) return null;
    return state.community.videos.find((video) => video.id === item.communityId) || null;
  }

  function renderLikeBox() {
    const video = currentCommunityVideo();
    el.likeBox.hidden = !video;
    if (!video) return;

    const liked = Boolean(video.liked);
    const likes = Number(video.likes) || 0;
    el.likeVideoTitle.textContent = video.title || tr('community.fallbackTitle');
    el.likeCount.textContent = tr('like.count', { count: likes });
    el.likeBtnLabel.textContent = tr(liked ? 'like.liked' : 'like.like');
    el.likeBtn.classList.toggle('liked', liked);
    el.likeBtn.setAttribute('aria-pressed', String(liked));
    const label = tr(liked ? 'like.remove' : 'like.add', { title: video.title || tr('community.fallbackTitle') });
    el.likeBtn.title = label;
    el.likeBtn.setAttribute('aria-label', label);
  }

  async function toggleLike(video) {
    if (!video || state.likeBusy) return;
    state.likeBusy = video.id;

    const previousLiked = Boolean(video.liked);
    const previousLikes = Number(video.likes) || 0;
    video.liked = !previousLiked;
    video.likes = Math.max(0, previousLikes + (video.liked ? 1 : -1));
    renderCommunityFeed();

    try {
      const response = await communityFetch('/api/videos/' + encodeURIComponent(video.id) + '/like', { method: 'POST' });
      let data = {};
      try { data = await response.json(); } catch (err) { /* sin cuerpo */ }
      if (!response.ok) throw new Error(data.error || tr('like.failed'));
      video.liked = Boolean(data.liked);
      video.likes = Number(data.likes) || 0;
    } catch (err) {
      video.liked = previousLiked;
      video.likes = previousLikes;
      toast(err.message || tr('like.failed'));
    } finally {
      state.likeBusy = null;
      renderCommunityFeed();
    }
  }

  function playCommunityVideo(video) {
    let index = state.playlist.findIndex((item) => item.communityId === video.id);
    if (index < 0) {
      index = state.playlist.length;
      state.playlist.push({
        id: uid(),
        title: video.title || tr('community.fallbackTitle'),
        src: apiBase() + video.url,
        author: video.author || tr('community.anonymous'),
        size: video.size,
        duration: video.duration,
        type: 'community',
        communityId: video.id
      });
    }
    renderPlaylist();
    selectVideo(index, true);
    communityFetch('/api/videos/' + encodeURIComponent(video.id) + '/view', { method: 'POST' }).catch(() => {});
  }

  async function deleteCommunityVideo(video) {
    if (!globalThis.confirm(tr('community.confirmDelete', { title: video.title }))) return;
    try {
      const response = await communityFetch('/api/videos/' + encodeURIComponent(video.id), { method: 'DELETE' });
      if (!response.ok) {
        let data = {};
        try { data = await response.json(); } catch (err) { /* sin cuerpo */ }
        throw new Error(data.error || tr('community.deleteFailed'));
      }
      const index = state.playlist.findIndex((item) => item.communityId === video.id);
      if (index >= 0) removeVideo(index);
      await loadCommunityVideos();
      toast(tr('community.deleted'));
    } catch (err) {
      toast(err.message || tr('community.deleteFailed'));
    }
  }

  async function submitAuth(endpoint, fields, messageKey) {
    try {
      const response = await fetch(apiBase() + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields)
      });
      let data = {};
      try { data = await response.json(); } catch (err) { /* sin cuerpo */ }
      if (!response.ok) throw new Error(data.error || tr('community.actionFailed'));
      saveAuth(data.token, data.user);
      toast(tr(messageKey));
      await loadCommunityVideos();
    } catch (err) {
      toast(err.message || tr('community.connectionFailed'));
    }
  }

  function headerText(value) {
    try {
      return btoa(unescape(encodeURIComponent(value || '')));
    } catch (err) {
      return encodeURIComponent(value || '');
    }
  }

  function readDuration(file) {
    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const probe = document.createElement('video');
      let finished = false;
      const finish = (value) => {
        if (finished) return;
        finished = true;
        URL.revokeObjectURL(objectUrl);
        resolve(value);
      };
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) ? probe.duration : 0);
      probe.onerror = () => finish(0);
      probe.src = objectUrl;
      setTimeout(() => finish(0), 6000);
    });
  }

  function uploadFileWithProgress(file, title, author, duration) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiBase() + '/api/videos');
      xhr.setRequestHeader('Authorization', 'Bearer ' + state.community.token);
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      xhr.setRequestHeader('X-Client-Id', state.community.clientId);
      xhr.setRequestHeader('X-Title', headerText(title));
      xhr.setRequestHeader('X-Author', headerText(author));
      xhr.setRequestHeader('X-Duration', String(duration));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          el.uploadProgress.value = Math.round((event.loaded / event.total) * 100);
        }
      };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (err) { /* sin cuerpo */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || tr('community.uploadError', { status: xhr.status })));
      };
      xhr.onerror = () => reject(new Error(tr('community.networkError')));
      xhr.send(file);
    });
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (!state.community.user) {
      toast(tr('auth.required'));
      return;
    }
    const file = el.uploadFile.files && el.uploadFile.files[0];
    if (!file) {
      toast(tr('upload.chooseFile'));
      return;
    }

    const config = state.community.config || { maxSeconds: 30, maxBytes: 20 * 1024 * 1024 };
    if (!file.type.startsWith('video/') && !/\.(mp4|m4v|webm|ogv|ogg|mov)$/i.test(file.name)) {
      toast(tr('upload.invalid'));
      return;
    }
    if (file.size > config.maxBytes) {
      toast(tr('upload.tooBig', { size: formatBytes(config.maxBytes) }));
      return;
    }

    el.uploadSubmit.disabled = true;
    el.uploadProgress.hidden = false;
    el.uploadProgress.value = 0;

    try {
      const duration = await readDuration(file);
      if (duration > config.maxSeconds + 0.5) {
        throw new Error(tr('upload.tooLong', { seconds: config.maxSeconds }));
      }
      const title = el.uploadTitle.value.trim() || file.name.replace(/\.[^.]+$/, '') || tr('video.untitled');
      const author = el.uploadAuthor.value.trim() || state.community.user.displayName || state.community.user.username;
      await uploadFileWithProgress(file, title, author, duration);
      el.uploadTitle.value = '';
      el.uploadAuthor.value = '';
      el.uploadFile.value = '';
      el.uploadFileName.textContent = tr('upload.noFile');
      toast(tr('upload.published'));
      await loadCommunityVideos();
    } catch (err) {
      toast(err.message || tr('upload.failed'));
    } finally {
      el.uploadSubmit.disabled = false;
      el.uploadProgress.hidden = true;
    }
  }

  /* Eventos */

  function onKeyDown(event) {
    const target = event.target;
    const formField = target && typeof target.matches === 'function' &&
      target.matches('input, select, textarea, button');
    if (formField || (target && target.isContentEditable)) return;

    const key = event.key.toLowerCase();

    if (key === ' ' || key === 'k') {
      event.preventDefault();
      togglePlay();
    } else if (key === 'arrowright' || key === 'l') {
      event.preventDefault();
      seekBy(10);
    } else if (key === 'arrowleft' || key === 'j') {
      event.preventDefault();
      seekBy(-10);
    } else if (key === 'arrowup') {
      event.preventDefault();
      el.video.volume = clamp(el.video.volume + 0.05, 0, 1);
      state.settings.volume = el.video.volume;
      if (el.video.volume > 0) setMuted(false);
      updateVolumeUI();
      saveSettings();
    } else if (key === 'arrowdown') {
      event.preventDefault();
      el.video.volume = clamp(el.video.volume - 0.05, 0, 1);
      state.settings.volume = el.video.volume;
      updateVolumeUI();
      saveSettings();
    } else if (key === 'm') {
      setMuted(!el.video.muted);
    } else if (key === 'f') {
      toggleFullscreen();
    } else if (/^[0-9]$/.test(key) && Number.isFinite(el.video.duration)) {
      el.video.currentTime = (Number(key) / 10) * el.video.duration;
    }
  }

  function handleDrop(event) {
    const files = event.dataTransfer && event.dataTransfer.files;
    if (files && files.length) {
      addFiles(files);
      return;
    }
    const raw = event.dataTransfer
      ? (event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain'))
      : '';
    const url = raw.split('\n').map((line) => line.trim()).find(Boolean);
    if (url) addUrl(url);
  }

  function bindEvents() {
    el.fileInput.addEventListener('change', (event) => {
      addFiles(event.target.files);
      event.target.value = '';
    });

    el.urlForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = el.urlInput.value.trim();
      if (!value) {
        toast(tr('toast.enterUrl'));
        return;
      }
      addUrl(value);
      el.urlInput.value = '';
    });

    el.clearPlaylist.addEventListener('click', clearPlaylist);

    el.tabLogin.addEventListener('click', () => setAuthMode('login'));
    el.tabRegister.addEventListener('click', () => setAuthMode('register'));

    el.guestBtn.addEventListener('click', () => setGuest(true, true));
    el.guestLoginBtn.addEventListener('click', () => {
      setGuest(false, false);
      setAuthMode('login');
    });

    el.loginForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitAuth('/api/login', {
        username: el.loginUser.value.trim(),
        password: el.loginPass.value
      }, 'auth.loggedIn');
      el.loginPass.value = '';
    });

    el.registerForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitAuth('/api/register', {
        username: el.registerUser.value.trim(),
        displayName: el.registerName.value.trim(),
        password: el.registerPass.value
      }, 'auth.created');
      el.registerPass.value = '';
    });

    el.logoutBtn.addEventListener('click', () => {
      saveAuth('', null);
      toast(tr('auth.loggedOut'));
    });

    el.uploadFile.addEventListener('change', () => {
      const file = el.uploadFile.files && el.uploadFile.files[0];
      el.uploadFileName.textContent = file ? tr('upload.fileChosen', { name: file.name, size: formatBytes(file.size) }) : tr('upload.noFile');
    });
    el.uploadForm.addEventListener('submit', handleUpload);

    el.likeBtn.addEventListener('click', () => {
      const video = currentCommunityVideo();
      if (video) toggleLike(video);
    });

    el.dropzone.addEventListener('click', () => el.fileInput.click());
    el.dropzone.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        el.fileInput.click();
      }
    });

    [el.dropzone, el.playerShell].forEach((target) => {
      target.addEventListener('dragover', (event) => {
        event.preventDefault();
        target.classList.add('dragover');
      });
      target.addEventListener('dragleave', () => target.classList.remove('dragover'));
      target.addEventListener('drop', (event) => {
        event.preventDefault();
        target.classList.remove('dragover');
        handleDrop(event);
      });
    });

    document.addEventListener('dragover', (event) => event.preventDefault());
    document.addEventListener('drop', (event) => event.preventDefault());

    el.playBtn.addEventListener('click', togglePlay);
    el.bigPlay.addEventListener('click', playVideo);
    el.backBtn.addEventListener('click', () => seekBy(-10));
    el.forwardBtn.addEventListener('click', () => seekBy(10));
    el.muteBtn.addEventListener('click', () => setMuted(!el.video.muted));
    el.loopBtn.addEventListener('click', () => {
      el.video.loop = !el.video.loop;
      state.settings.loop = el.video.loop;
      el.loopBtn.setAttribute('aria-pressed', String(el.video.loop));
      toast(tr(el.video.loop ? 'player.loopOn' : 'player.loopOff'));
      saveSettings();
    });
    el.pipBtn.addEventListener('click', togglePip);
    el.fullscreenBtn.addEventListener('click', toggleFullscreen);
    el.dismissError.addEventListener('click', hideError);
    el.volume.addEventListener('input', () => {
      el.video.volume = Number(el.volume.value);
      state.settings.volume = el.video.volume;
      if (el.video.volume > 0) {
        el.video.muted = false;
        state.settings.muted = false;
      }
      updateVolumeUI();
      saveSettings();
    });

    el.speed.addEventListener('change', () => {
      const speed = Number(el.speed.value);
      el.video.playbackRate = speed;
      state.settings.speed = speed;
      saveSettings();
    });

    el.seek.addEventListener('input', () => {
      const duration = el.video.duration;
      if (!Number.isFinite(duration) || duration <= 0) return;
      el.video.currentTime = (Number(el.seek.value) / 1000) * duration;
      updateProgress();
    });

    el.progressWrap.addEventListener('pointermove', (event) => {
      const duration = el.video.duration;
      const rect = el.progressWrap.getBoundingClientRect();
      const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      el.timeTooltip.hidden = false;
      el.timeTooltip.style.left = `${ratio * 100}%`;
      el.timeTooltip.textContent = Number.isFinite(duration) ? formatTime(ratio * duration) : '—';
    });
    el.progressWrap.addEventListener('pointerleave', () => {
      el.timeTooltip.hidden = true;
    });

    el.video.addEventListener('loadedmetadata', () => {
      hideError();
      updateProgress();
      updateBuffered();
    });
    el.video.addEventListener('durationchange', updateProgress);
    el.video.addEventListener('timeupdate', updateProgress);
    el.video.addEventListener('progress', updateBuffered);
    el.video.addEventListener('play', () => {
      hideError();
      updatePlayButton();
    });
    el.video.addEventListener('pause', updatePlayButton);
    el.video.addEventListener('playing', () => {
      el.loading.hidden = true;
      updatePlayButton();
    });
    el.video.addEventListener('canplay', () => {
      el.loading.hidden = true;
    });
    el.video.addEventListener('waiting', () => {
      if (el.video.getAttribute('src')) el.loading.hidden = false;
    });
    el.video.addEventListener('volumechange', updateVolumeUI);
    el.video.addEventListener('ended', () => {
      updatePlayButton();
      if (!el.video.loop) playNext();
    });
    el.video.addEventListener('error', () => {
      if (!el.video.getAttribute('src')) return;
      const mediaError = el.video.error;
      showError(tr(`error.${mediaError && mediaError.code}`, {}) === `error.${mediaError && mediaError.code}`
        ? tr('error.unknown')
        : tr(`error.${mediaError && mediaError.code}`));
    });

    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', () => {
      state.playlist.forEach((item) => {
        if (item.type === 'file') URL.revokeObjectURL(item.src);
      });
    });
  }

  function refreshLanguage() {
    if (state.community.connected && state.community.config) {
      setCommunityStatus(tr('community.statusConnected', {
        seconds: state.community.config.maxSeconds,
        size: formatBytes(state.community.config.maxBytes)
      }), 'ok');
    } else if (el.communityStatus.classList.contains('error')) {
      setCommunityStatus(tr('community.statusOffline'), 'error');
    }
    renderPlaylist();
    renderCommunityFeed();
    renderLikeBox();
    renderPublicLinks();
    updatePlayButton();
    updateVolumeUI();

    const item = state.playlist[state.currentIndex];
    if (item) {
      const sourceKind = item.type === 'url' ? 'remote' : item.type;
      el.videoMeta.textContent = `${playlistMeta(item)} · ${tr(`meta.source.${sourceKind}`)}`;
    }

    const file = el.uploadFile.files && el.uploadFile.files[0];
    if (file) el.uploadFileName.textContent = tr('upload.fileChosen', { name: file.name, size: formatBytes(file.size) });
    if (!document.pictureInPictureEnabled || !el.video.requestPictureInPicture) {
      el.pipBtn.title = tr('toast.pipUnavailable');
    }
  }

  function init() {
    document.addEventListener('languagechange', refreshLanguage);
    applySettings();
    renderPublicLinks();
    bindEvents();
    initCommunity();
    if (!document.pictureInPictureEnabled || !el.video.requestPictureInPicture) {
      el.pipBtn.disabled = true;
      el.pipBtn.title = tr('toast.pipUnavailable');
    }
    state.playlist = DEMOS.map(createDemoItem);
    showEmptyState();
  }

  init();
})();
