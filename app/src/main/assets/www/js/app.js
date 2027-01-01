(() => {
  const KEY = 'nafea_android_state_v1';
  const DEFAULT_SETTINGS = { lang: 'ar', liveFormat: 'm3u8', vodFormat: 'auto' };

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    playlists: [],
    activePlaylistId: null,
    favorites: [],
    section: 'live',
    selectedCategory: 'all',
    searchQuery: '',
    data: { live: [], movies: [], series: [], categories: { live: [], movies: [], series: [] } },
    modalTab: 'xtream',
    loading: false,
    playingItem: null,
    currentList: [],
    currentIndex: -1,
    nativeTime: 0,
    nativeDuration: 0
  };

  const $ = (id) => document.getElementById(id);
  const t = (k) => (window.NAFEA_I18N[state.settings.lang] || window.NAFEA_I18N.ar)[k] || k;
  const hasNative = () => typeof window.AndroidPlayer !== 'undefined';

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '00:00';
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify({
      settings: state.settings,
      playlists: state.playlists,
      activePlaylistId: state.activePlaylistId,
      favorites: state.favorites
    }));
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      state.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
      state.playlists = Array.isArray(d.playlists) ? d.playlists : [];
      state.activePlaylistId = d.activePlaylistId || null;
      state.favorites = Array.isArray(d.favorites) ? d.favorites : [];
    } catch (_) {}
  }

  function activePl() { return state.playlists.find(p => p.id === state.activePlaylistId) || null; }

  function syncSettingsUI() {
    const mark = (grpId, val) => {
      document.querySelectorAll(`#${grpId} .opt-btn`).forEach(b => b.classList.toggle('btn-primary', b.dataset.val === val));
    };
    mark('grpLang', state.settings.lang);
    mark('grpLiveFormat', state.settings.liveFormat);
    mark('grpVodFormat', state.settings.vodFormat);
  }

  function applyLang() {
    const lang = state.settings.lang || 'ar';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(el => el.textContent = t(el.dataset.i18n));
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => el.placeholder = t(el.dataset.i18nPlaceholder));
    $('btnLang').textContent = t('langToggle');
    $('btnPrevCh').textContent = lang === 'ar' ? '⏮ القناة السابقة' : '⏮ Prev Channel';
    $('btnNextCh').textContent = lang === 'ar' ? 'القناة التالية ⏭' : 'Next Channel ⏭';
    render();
  }

  function updateBadges() {
    $('badgeLive').textContent = state.data.live.length;
    $('badgeMovies').textContent = state.data.movies.length;
    $('badgeSeries').textContent = state.data.series.length;
    $('badgeFav').textContent = state.favorites.length;
  }

  function switchSection(sec) {
    state.section = sec;
    state.selectedCategory = 'all';
    $('seriesDetail').classList.add('hidden');
    $('mediaGrid').classList.remove('hidden');
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.section === sec));
    $('browserView').classList.toggle('hidden', sec === 'playlists' || sec === 'settings');
    $('playlistsView').classList.toggle('hidden', sec !== 'playlists');
    $('settingsView').classList.toggle('hidden', sec !== 'settings');
    if (sec === 'settings') syncSettingsUI();
    render();
  }

  function render() {
    updateBadges();
    if (state.section === 'playlists') return renderPlaylists();
    if (state.section === 'settings') return;
    const map = { live: t('navLive'), movies: t('navMovies'), series: t('navSeries'), favorites: t('navFavorites') };
    $('sectionTitle').textContent = map[state.section] || '';
    renderCategories();
    renderGrid();
  }

  function selectCategory(catId, clickedBtn) {
    state.selectedCategory = catId;
    $('seriesDetail').classList.add('hidden');
    $('mediaGrid').classList.remove('hidden');
    document.querySelectorAll('#categoryList .cat-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.catId === String(catId)));
    renderGrid();
    if (clickedBtn) { clickedBtn.focus(); clickedBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }

  function renderCategories() {
    const el = $('categoryList');
    const wasInCat = document.activeElement && el.contains(document.activeElement);
    el.innerHTML = '';
    if (state.section === 'favorites') {
      const b = document.createElement('button');
      b.className = 'cat-btn active focusable';
      b.dataset.catId = 'all';
      b.innerHTML = `<span>${t('navFavorites')}</span><span class="cat-count">${state.favorites.length}</span>`;
      el.appendChild(b);
      if (wasInCat) b.focus();
      return;
    }
    const items = state.data[state.section] || [];
    const counts = {};
    items.forEach(it => { counts[String(it.categoryId)] = (counts[String(it.categoryId)] || 0) + 1; });

    const allBtn = document.createElement('button');
    allBtn.className = `cat-btn focusable ${state.selectedCategory === 'all' ? 'active' : ''}`;
    allBtn.dataset.catId = 'all';
    allBtn.innerHTML = `<span>${t('allCategories')}</span><span class="cat-count">${items.length}</span>`;
    allBtn.onclick = () => selectCategory('all', allBtn);
    el.appendChild(allBtn);

    let cats = state.data.categories[state.section] || [];
    if (!cats.length && items.length) {
      const seen = new Set();
      cats = items.map(it => ({ category_id: String(it.categoryId), category_name: it.categoryName }))
                  .filter(c => !seen.has(c.category_id) && seen.add(c.category_id));
    }
    cats.forEach(c => {
      const id = String(c.category_id);
      const b = document.createElement('button');
      b.className = `cat-btn focusable ${state.selectedCategory === id ? 'active' : ''}`;
      b.dataset.catId = id;
      b.innerHTML = `<span>${c.category_name}</span><span class="cat-count">${counts[id] || 0}</span>`;
      b.onclick = () => selectCategory(id, b);
      el.appendChild(b);
    });
    if (wasInCat) {
      const activeBtn = el.querySelector('.cat-btn.active') || el.querySelector('.cat-btn');
      if (activeBtn) activeBtn.focus();
    }
  }

  function renderGrid() {
    const grid = $('mediaGrid'), empty = $('emptyBox');
    grid.innerHTML = '';
    if (state.loading) { empty.classList.remove('hidden'); $('emptyTitle').textContent = t('loading'); $('emptyDesc').textContent = ''; return; }
    if (!activePl() && state.section !== 'favorites') {
      empty.classList.remove('hidden'); $('emptyTitle').textContent = t('noPlaylistLoaded'); $('emptyDesc').textContent = t('noPlaylistHint'); return;
    }
    let items = state.section === 'favorites' ? state.favorites : (state.data[state.section] || []);
    if (state.section !== 'favorites' && state.selectedCategory !== 'all') items = items.filter(it => String(it.categoryId) === String(state.selectedCategory));
    const q = state.searchQuery.trim().toLowerCase();
    if (q) items = items.filter(it => (it.name || '').toLowerCase().includes(q));
    if (!items.length) { empty.classList.remove('hidden'); $('emptyTitle').textContent = t('empty'); $('emptyDesc').textContent = ''; return; }

    empty.classList.add('hidden');
    const visibleItems = items.slice(0, 180);
    const frag = document.createDocumentFragment();
    visibleItems.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'media-card focusable';
      card.tabIndex = 0;
      const isPoster = item.type === 'movies' || item.type === 'series';
      card.innerHTML = `
        <div class="media-thumb ${isPoster ? 'poster' : ''}">
          ${item.logo ? `<img src="${item.logo}" loading="lazy" alt="" onerror="this.style.display='none'">` : ''}
        </div>
        <div class="media-body">
          <div class="media-title">${item.name}</div>
          <div class="media-meta">${item.categoryName || ''}</div>
        </div>
      `;
      card.onclick = () => onItemSelect(item, visibleItems, idx);
      card.onkeydown = (e) => { if (e.key === 'Enter') onItemSelect(item, visibleItems, idx); };
      frag.appendChild(card);
    });
    grid.appendChild(frag);
  }

  async function onItemSelect(item, list, idx) {
    if (item.type === 'series' && item.sourceType === 'xtream') return openSeries(item);
    state.currentList = Array.isArray(list) ? list : [item];
    state.currentIndex = typeof idx === 'number' ? idx : 0;
    playItem(item);
  }

  async function openSeries(s) {
    const pl = activePl();
    if (!pl) return;
    const box = $('seriesDetail');
    $('mediaGrid').classList.add('hidden');
    box.classList.remove('hidden');
    box.innerHTML = `<p>${t('loading')}</p>`;
    try {
      const info = await window.NafeaAPI.getSeriesInfo(pl, s.seriesId);
      const epsMap = info.episodes || {};
      const seasons = Object.keys(epsMap).sort((a, b) => Number(a) - Number(b));
      let cur = seasons[0] || '';
      const draw = () => {
        const eps = epsMap[cur] || [];
        box.innerHTML = `
          <div class="card-box">
            <div><button class="btn focusable" id="btnBackSer">← ${t('backToSeries')}</button></div>
            <h2>${s.name}</h2>
            <p style="color:var(--text-secondary);font-size:0.85rem;">${s.plot || ''}</p>
            <div style="display:flex;flex-wrap:wrap;gap:10px;" id="serTabs"></div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;" id="serEps"></div>
          </div>
        `;
        box.querySelector('#btnBackSer').onclick = () => { box.classList.add('hidden'); $('mediaGrid').classList.remove('hidden'); };
        const tabs = box.querySelector('#serTabs');
        seasons.forEach(sk => {
          const b = document.createElement('button');
          b.className = `btn focusable ${sk === cur ? 'btn-primary' : ''}`;
          b.textContent = `${t('season')} ${sk}`;
          b.onclick = () => { cur = sk; draw(); };
          tabs.appendChild(b);
        });
        const epEl = box.querySelector('#serEps');
        const epItems = eps.map(ep => ({
          id: `ep_${ep.id}`, streamId: ep.id, type: 'episode',
          name: `${s.name} S${cur}E${ep.episode_num}`,
          containerExt: ep.container_extension || 'mp4', sourceType: 'xtream'
        }));
        eps.forEach((ep, idx) => {
          const b = document.createElement('button');
          b.className = 'btn focusable';
          b.style.textAlign = 'start';
          b.textContent = `${t('episode')} ${ep.episode_num}: ${ep.title || ''}`;
          b.onclick = () => { state.currentList = epItems; state.currentIndex = idx; playItem(epItems[idx]); };
          epEl.appendChild(b);
        });
        const firstEp = epEl.querySelector('button') || box.querySelector('#btnBackSer');
        if (firstEp) firstEp.focus();
      };
      draw();
    } catch (err) { box.innerHTML = `<p style="color:var(--danger);">${err.message}</p>`; }
  }

  let hudTimer = null;
  function showHud() {
    $('tvHud').classList.remove('faded');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => $('tvHud').classList.add('faded'), 5000);
  }

  function updateTimeUI(cur, dur, isPlaying) {
    const isLive = state.playingItem && state.playingItem.type === 'live';
    if (typeof isPlaying === 'boolean') $('btnPlayPause').textContent = isPlaying ? '⏸' : '▶';
    if (isLive || !isFinite(dur) || dur <= 0) {
      $('tvTimeDisplay').textContent = isLive ? 'LIVE' : fmtTime(cur);
      $('tvProgressFill').style.width = isLive ? '100%' : '0%';
      return;
    }
    $('tvTimeDisplay').textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    $('tvProgressFill').style.width = Math.min(100, Math.max(0, (cur / dur) * 100)) + '%';
  }

  window.onNativeTimeUpdate = (cur, dur, isPlaying) => { state.nativeTime = cur; state.nativeDuration = dur; updateTimeUI(cur, dur, isPlaying); };
  window.onNativePlayerError = () => toast(t('playbackError'));

  function seekBy(delta) {
    if (hasNative()) {
      if (state.nativeDuration <= 0) return;
      const target = Math.min(state.nativeDuration, Math.max(0, state.nativeTime + delta));
      window.AndroidPlayer.seekTo(target);
      state.nativeTime = target;
      updateTimeUI(target, state.nativeDuration);
      showHud();
      return;
    }
    const v = $('tvVideo');
    if (!v || !isFinite(v.duration) || v.duration <= 0) return;
    v.currentTime = Math.min(v.duration, Math.max(0, v.currentTime + delta));
    updateTimeUI(v.currentTime, v.duration, !v.paused);
    showHud();
  }

  function togglePlayPause() {
    if (hasNative()) { window.AndroidPlayer.togglePlayPause(); showHud(); return; }
    const v = $('tvVideo');
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); $('btnPlayPause').textContent = '⏸'; }
    else { v.pause(); $('btnPlayPause').textContent = '▶'; }
    showHud();
  }

  function zapChannel(step) {
    if (!state.playingItem || !state.currentList.length || state.currentList.length < 2) return;
    const len = state.currentList.length;
    state.currentIndex = (state.currentIndex + step + len) % len;
    playItem(state.currentList[state.currentIndex]);
  }
  window.zapChannel = zapChannel;

  function playItem(item) {
    const url = window.NafeaAPI.buildUrl(item, activePl() || {}, state.settings);
    if (!url) return;
    state.playingItem = item;
    state.nativeTime = 0;
    state.nativeDuration = 0;
    const isLive = item.type === 'live';
    $('tvPlayerOverlay').classList.remove('hidden');
    $('tvPlayerTitle').textContent = item.name;
    $('tvProgressTrack').classList.toggle('hidden', isLive);
    $('tvTransport').classList.toggle('hidden', isLive);
    $('tvLiveNav').classList.toggle('hidden', !isLive || state.currentList.length < 2);
    $('btnPlayPause').textContent = '⏸';
    $('tvTimeDisplay').textContent = isLive ? 'LIVE' : '00:00 / 00:00';
    $('tvProgressFill').style.width = '0%';
    showHud();

    if (hasNative()) {
      document.body.classList.add('native-playing');
      window.AndroidPlayer.play(url);
    } else {
      const video = $('tvVideo');
      video.pause(); video.src = url;
      video.onerror = () => toast(t('playbackError'));
      video.ontimeupdate = () => updateTimeUI(video.currentTime, video.duration, !video.paused);
      video.play().catch(() => {});
    }

    setTimeout(() => {
      const target = isLive ? ($('tvLiveNav').classList.contains('hidden') ? $('btnStopPlayer') : $('btnNextCh')) : $('btnPlayPause');
      if (target) target.focus();
    }, 100);
  }

  function stopPlayer() {
    if (hasNative()) { window.AndroidPlayer.stop(); document.body.classList.remove('native-playing'); }
    else { const v = $('tvVideo'); v.pause(); v.removeAttribute('src'); v.load(); }
    $('tvPlayerOverlay').classList.add('hidden');
    state.playingItem = null;
  }

  function toggleFavCurrent() {
    const item = state.playingItem;
    if (!item) return;
    const exists = state.favorites.some(f => f.id === item.id);
    if (exists) state.favorites = state.favorites.filter(f => f.id !== item.id);
    else state.favorites.unshift(item);
    save(); updateBadges(); toast(t('favToggle'));
  }

  async function loadPlaylist(id) {
    const pl = state.playlists.find(p => p.id === id);
    if (!pl) return;
    state.activePlaylistId = pl.id; state.loading = true; render();
    try {
      state.data = pl.type === 'xtream' ? await window.NafeaAPI.loadXtream(pl) : await window.NafeaAPI.loadM3U(pl);
      state.loading = false; save(); render();
    } catch (e) { state.loading = false; toast(e.message || 'Load error'); render(); }
  }

  function renderPlaylists() {
    const el = $('playlistList');
    el.innerHTML = '';
    if (!state.playlists.length) { el.innerHTML = `<div class="empty-box"><h3>${t('noPlaylistLoaded')}</h3><p>${t('noPlaylistHint')}</p></div>`; return; }
    state.playlists.forEach(pl => {
      const box = document.createElement('div');
      box.className = 'card-box';
      box.innerHTML = `
        <h3>${pl.name}</h3>
        <p style="font-size:0.8rem;color:var(--text-muted);">${pl.type === 'xtream' ? pl.host : pl.url}</p>
        <div style="display:flex;gap:10px;">
          <button class="btn btn-primary focusable" data-act="load">${t('openPlaylist')}</button>
          <button class="btn btn-danger focusable" data-act="del">${t('deletePlaylist')}</button>
        </div>
      `;
      box.querySelector('[data-act="load"]').onclick = () => { switchSection('live'); loadPlaylist(pl.id); };
      box.querySelector('[data-act="del"]').onclick = () => {
        state.playlists = state.playlists.filter(x => x.id !== pl.id);
        if (state.activePlaylistId === pl.id) {
          state.activePlaylistId = null;
          state.data = { live: [], movies: [], series: [], categories: { live: [], movies: [], series: [] } };
        }
        save(); render();
      };
      el.appendChild(box);
    });
  }

  window.handleAndroidBack = () => {
    if (!$('tvPlayerOverlay').classList.contains('hidden')) { stopPlayer(); return true; }
    if (!$('addModal').classList.contains('hidden')) { $('addModal').classList.add('hidden'); return true; }
    if (!$('seriesDetail').classList.contains('hidden')) { $('seriesDetail').classList.add('hidden'); $('mediaGrid').classList.remove('hidden'); return true; }
    return false;
  };

  function bind() {
    document.querySelectorAll('.nav-item').forEach(b => b.onclick = () => switchSection(b.dataset.section));
    $('searchInput').oninput = (e) => { state.searchQuery = e.target.value; renderGrid(); };
    $('btnLang').onclick = () => { state.settings.lang = state.settings.lang === 'ar' ? 'en' : 'ar'; save(); applyLang(); };
    $('btnAddModal').onclick = () => $('addModal').classList.remove('hidden');
    $('btnEmptyAdd').onclick = () => $('addModal').classList.remove('hidden');
    $('btnCancelModal').onclick = () => $('addModal').classList.add('hidden');
    $('btnStopPlayer').onclick = stopPlayer;
    $('btnFavPlayer').onclick = toggleFavCurrent;
    $('btnPlayPause').onclick = togglePlayPause;
    $('btnPrevCh').onclick = (e) => { e.stopPropagation(); zapChannel(-1); };
    $('btnNextCh').onclick = (e) => { e.stopPropagation(); zapChannel(1); };
    $('btnRw30').onclick = () => seekBy(-30);
    $('btnRw10').onclick = () => seekBy(-10);
    $('btnFw10').onclick = () => seekBy(10);
    $('btnFw30').onclick = () => seekBy(30);
    $('tvPlayerOverlay').onclick = showHud;
    $('tvProgressTrack').onclick = (e) => {
      e.stopPropagation();
      const dur = hasNative() ? state.nativeDuration : $('tvVideo').duration;
      if (!isFinite(dur) || dur <= 0) return;
      const rect = $('tvProgressTrack').getBoundingClientRect();
      const target = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * dur;
      if (hasNative()) { window.AndroidPlayer.seekTo(target); state.nativeTime = target; }
      else { $('tvVideo').currentTime = target; }
      updateTimeUI(target, dur); showHud();
    };
    document.querySelectorAll('#grpLang .opt-btn').forEach(b => b.onclick = () => { state.settings.lang = b.dataset.val; syncSettingsUI(); });
    document.querySelectorAll('#grpLiveFormat .opt-btn').forEach(b => b.onclick = () => { state.settings.liveFormat = b.dataset.val; syncSettingsUI(); });
    document.querySelectorAll('#grpVodFormat .opt-btn').forEach(b => b.onclick = () => { state.settings.vodFormat = b.dataset.val; syncSettingsUI(); });
    $('btnSaveSettings').onclick = () => { save(); applyLang(); toast(t('settingsSaved')); };
    document.querySelectorAll('.tab-btn').forEach(b => b.onclick = () => {
      state.modalTab = b.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(x => x.classList.toggle('btn-primary', x === b));
      $('tabXtream').classList.toggle('hidden', state.modalTab !== 'xtream');
      $('tabM3u').classList.toggle('hidden', state.modalTab !== 'm3u');
    });
    $('btnSubmitPl').onclick = () => {
      const name = $('plName').value.trim() || `Playlist ${state.playlists.length + 1}`;
      const id = 'pl_' + Date.now();
      let pl = null;
      if (state.modalTab === 'xtream') {
        const host = $('plHost').value.trim(), username = $('plUser').value.trim(), password = $('plPass').value.trim();
        if (!host || !username || !password) return toast('Fill all Xtream fields');
        pl = { id, name, type: 'xtream', host, username, password };
      } else {
        const url = $('plM3uUrl').value.trim();
        if (!url) return toast('Enter M3U URL');
        pl = { id, name, type: 'm3u', url };
      }
      state.playlists.unshift(pl); save(); $('addModal').classList.add('hidden'); switchSection('live'); loadPlaylist(id);
    };
    window.addEventListener('keydown', (e) => {
      if (!$('tvPlayerOverlay').classList.contains('hidden')) {
        showHud();
        if (e.keyCode === 461 || e.keyCode === 413 || e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); stopPlayer(); }
        else if (e.key === 'PageUp' || e.key === 'MediaTrackNext') { e.preventDefault(); zapChannel(1); }
        else if (e.key === 'PageDown' || e.key === 'MediaTrackPrevious') { e.preventDefault(); zapChannel(-1); }
        else if (e.keyCode === 412 || e.key === 'MediaRewind') { e.preventDefault(); seekBy(-30); }
        else if (e.keyCode === 417 || e.key === 'MediaFastForward') { e.preventDefault(); seekBy(30); }
        else if (e.keyCode === 415 || e.keyCode === 19 || e.key === 'MediaPlayPause') { e.preventDefault(); togglePlayPause(); }
        return;
      }
      if (e.keyCode === 461 || e.key === 'Escape') window.handleAndroidBack();
    });
  }
  load(); bind(); applyLang();
  if (state.activePlaylistId) loadPlaylist(state.activePlaylistId);
})();

/* === Zone-Aware Remote D-Pad Navigation === */
(() => {
  function isVisible(el) { if (!el || el.disabled || el.offsetParent === null) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function getScope() {
    const p = document.getElementById('tvPlayerOverlay'); if (p && !p.classList.contains('hidden')) return p;
    const m = document.getElementById('addModal'); if (m && !m.classList.contains('hidden')) return m;
    return document;
  }
  function focusEl(el) { if (!el) return false; el.focus(); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return true; }
  function getZone(el) {
    if (!el) return 'other';
    if (el.closest('.sidebar')) return 'sidebar';
    if (el.closest('#categoryList')) return 'categories';
    if (el.closest('.content-panel')) return 'content';
    if (el.closest('.topbar')) return 'topbar';
    return 'other';
  }
  function spatialMove(dir, candidates, current) {
    const cr = current.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of candidates) {
      if (el === current || !isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      const dx = (r.left + r.width / 2) - cx, dy = (r.top + r.height / 2) - cy;
      if (dir === 'up' && dy >= -5) continue;
      if (dir === 'down' && dy <= 5) continue;
      if (dir === 'left' && dx >= -5) continue;
      if (dir === 'right' && dx <= 5) continue;
      const primary = (dir === 'up' || dir === 'down') ? Math.abs(dy) : Math.abs(dx);
      const secondary = (dir === 'up' || dir === 'down') ? Math.abs(dx) : Math.abs(dy);
      const score = primary + secondary * 3.0;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    return best;
  }
  function moveFocus(dir) {
    const scope = getScope();
    const all = Array.from(scope.querySelectorAll('.focusable')).filter(isVisible);
    if (!all.length) return;
    const current = document.activeElement;
    if (!current || !all.includes(current)) return focusEl(all[0]);
    if (scope !== document) { const next = spatialMove(dir, all, current); if (next) focusEl(next); return; }
    const isRTL = document.documentElement.dir === 'rtl';
    const towardContent = isRTL ? 'left' : 'right', towardSidebar = isRTL ? 'right' : 'left';
    const zone = getZone(current);
    const browserVisible = !document.getElementById('browserView').classList.contains('hidden');
    if (browserVisible && (dir === 'left' || dir === 'right')) {
      if (zone === 'sidebar' && dir === towardContent) { const t = document.querySelector('#categoryList .cat-btn.active') || document.querySelector('#categoryList .cat-btn'); if (t && isVisible(t)) return focusEl(t); }
      if (zone === 'categories') {
        if (dir === towardSidebar) { const t = document.querySelector('.sidebar .nav-item.active') || document.querySelector('.sidebar .nav-item'); if (t && isVisible(t)) return focusEl(t); }
        if (dir === towardContent) { const c = Array.from(document.querySelectorAll('.content-panel .focusable')).filter(isVisible); if (c.length) return focusEl(c[0]); }
        return;
      }
      if (zone === 'content') {
        const c = Array.from(document.querySelectorAll('.content-panel .focusable')).filter(isVisible);
        const inside = spatialMove(dir, c, current); if (inside) return focusEl(inside);
        if (dir === towardSidebar) { const t = document.querySelector('#categoryList .cat-btn.active') || document.querySelector('#categoryList .cat-btn'); if (t && isVisible(t)) return focusEl(t); }
        return;
      }
      if (zone === 'topbar') { const inside = spatialMove(dir, Array.from(document.querySelectorAll('.topbar .focusable')).filter(isVisible), current); if (inside) return focusEl(inside); return; }
    }
    if (dir === 'up' || dir === 'down') {
      if (zone === 'sidebar') { const n = spatialMove(dir, Array.from(document.querySelectorAll('.sidebar .focusable')).filter(isVisible), current); if (n) return focusEl(n); return; }
      if (zone === 'categories') { const n = spatialMove(dir, Array.from(document.querySelectorAll('#categoryList .focusable')).filter(isVisible), current); if (n) return focusEl(n); if (dir === 'up') { const s = document.getElementById('searchInput'); if (isVisible(s)) return focusEl(s); } return; }
      if (zone === 'content') { const n = spatialMove(dir, Array.from(document.querySelectorAll('.content-panel .focusable')).filter(isVisible), current); if (n) return focusEl(n); if (dir === 'up') { const s = document.getElementById('searchInput'); if (isVisible(s)) return focusEl(s); } return; }
    }
    const nonTopbar = (dir === 'left' || dir === 'right') ? all.filter(el => getZone(el) !== 'topbar') : all;
    const next = spatialMove(dir, nonTopbar, current); if (next) focusEl(next);
  }
  window.addEventListener('keydown', (e) => {
    const k = e.key, c = e.keyCode, tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' && (k === 'ArrowLeft' || k === 'ArrowRight' || c === 37 || c === 39)) return;
    if (k === 'ArrowUp' || c === 38) { e.preventDefault(); moveFocus('up'); }
    else if (k === 'ArrowDown' || c === 40) { e.preventDefault(); moveFocus('down'); }
    else if (k === 'ArrowLeft' || c === 37) { e.preventDefault(); moveFocus('left'); }
    else if (k === 'ArrowRight' || c === 39) { e.preventDefault(); moveFocus('right'); }
    else if ((k === 'Enter' || c === 13) && document.activeElement) { if (tag !== 'BUTTON' && tag !== 'INPUT') { e.preventDefault(); document.activeElement.click(); } }
  }, true);
  window.addEventListener('load', () => { const f = document.querySelector('.sidebar .nav-item.active') || document.querySelector('.focusable'); if (f) f.focus(); });
})();
