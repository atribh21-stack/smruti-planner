/* Smruti Planner — Main Application Controller */
(() => {
  'use strict';

  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // ---------- App State (lives in memory only while unlocked) ----------
  const state = {
    username: '',
    userEmail: '',
    vaultRecord: null,
    cryptoKey: null,
    saltB64: null,
    iterations: SmrutiCrypto.ITERATIONS,
    data: {
      entries: [],
      settings: {
        autoLockMinutes: 5,
      },
    },
    currentView: 'today',
    viewHistory: [],
    activeCategory: 'smruti', // 'smruti' (default) | 'prasang' | 'all'
    mahimaBulkPreview: [],
    searchQuery: '',
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    calSelectedISO: toTodayISO(),
    domDay: new Date().getDate(),
    modalPhotos: [],
    importPreview: [],
    extractedPhotos: [],
    lastPdfFile: null,
    lastPdfPhotosByPage: [],
    ocrStopFlag: false,
    bulkMode: false,
    bulkSelected: new Set(),
    batchLocPreview: [],
    batchLocTarget: '',
    viewerEntry: null,
    lightboxPhotos: [],
    lightboxIdx: 0,
    idleTimer: null,
    todayFilter: 'all',
    heroList: [],
    heroIdx: 0,
    storyList: [],
    storyIdx: 0,
    recognition: null,
    mediaRecorder: null,
    audioChunks: [],
    audioTimer: null,
    audioSeconds: 0,
    isListening: false,
    voiceBaseText: '',
    driveToken: null,
    driveTokenExpiresAt: 0,
    driveHasReadonly: false,
    driveFileId: null,
    driveFolderId: null,
    driveSyncTimer: null,
  };

  // ---------- Helpers ----------
  function $(id) { return document.getElementById(id); }

  function toTodayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseISO(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m, d };
  }

  function formatDisplayDate(iso) {
    const p = parseISO(iso);
    if (!p) return 'No Date (તારીખ નથી)';
    return `${String(p.d).padStart(2, '0')} ${MONTHS_SHORT[p.m - 1]} ${p.y}`;
  }

  function yearsAgoLabel(iso, refISO = toTodayISO()) {
    const p = parseISO(iso);
    const r = parseISO(refISO);
    if (!p || !r) return '';
    const diff = r.y - p.y;
    if (diff === 0) return 'This year';
    if (diff === 1) return '1 year before';
    if (diff > 1) return `${diff} years before`;
    return `In ${Math.abs(diff)} yr`;
  }

  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function generateId() {
    return 'sm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  let toastTimer;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function normalizeForSearch(str) {
    return SmrutiDateParser.normalizeDigits(String(str || '').toLowerCase());
  }

  function matchesSearch(entry, query) {
    if (!query) return true;
    const folderObj = (state.data.folders || []).find((f) => f.id === entry.folderId);
    const haystack = [
      entry.title,
      entry.body,
      entry.quote,
      entry.location,
      entry.date,
      formatDisplayDate(entry.date),
      folderObj ? folderObj.name : '',
      (entry.tags || []).join(' '),
    ].join(' ');
    if (typeof SmrutiSearch !== 'undefined') {
      return SmrutiSearch.matches(haystack, query);
    }
    const q = normalizeForSearch(query.trim());
    return normalizeForSearch(haystack).includes(q);
  }

  const STARTER_MAHIMA_VACHANO = [
    {
      id: 'mahima-starter-1',
      text: 'જેને ભગવાન ને સંતનો મહિમા સમજાય છે તેને કોઈ વાતનું દુઃખ રહેતું નથી.',
      source: 'Satsang Mahima',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'mahima-starter-2',
      text: 'Remembering even one small smruti of Guru with mahima fills the whole day with peace and strength.',
      source: 'Smruti Planner',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  function getEntryCategory(entry) {
    return entry && entry.category === 'prasang' ? 'prasang' : 'smruti';
  }

  function getCategoryEntries() {
    const all = state.data.entries || [];
    if (state.activeCategory === 'all') return all;
    return all.filter((e) => getEntryCategory(e) === state.activeCategory);
  }

  function ensureCollections() {
    if (!Array.isArray(state.data.folders)) state.data.folders = [];
    if (!Array.isArray(state.data.pinned)) state.data.pinned = [];
    if (!Array.isArray(state.data.trash)) state.data.trash = [];
    if (!Array.isArray(state.data.mahimaVachano)) state.data.mahimaVachano = [];
    if (!Array.isArray(state.data.darshanBanners)) state.data.darshanBanners = [];
    if (!state.data.settings) state.data.settings = { autoLockMinutes: 5 };
    if (state.data.settings.showDarshanBanner === undefined) {
      state.data.settings.showDarshanBanner = true;
    }
    if (!state.data.settings.mahimaSeeded) {
      if (!state.data.mahimaVachano.length) {
        state.data.mahimaVachano = STARTER_MAHIMA_VACHANO.map((v) => ({ ...v }));
      }
      state.data.settings.mahimaSeeded = true;
    }
    if (state.data.settings.showMahimaOnOpen === undefined) {
      state.data.settings.showMahimaOnOpen = true;
    }
    // Auto-purge Trash entries older than 30 days
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    state.data.trash = state.data.trash.filter((item) => {
      const t = item.deletedAt ? new Date(item.deletedAt).getTime() : Date.now();
      return t >= cutoff;
    });
  }

  const SMRUTI_QUICK_TAGS = ['#લાભ', '#દર્શન', '#પ્રસંગ', '#ઉપદેશ', '#કૃપા', '#ઉત્સવ'];
  const PRASANG_QUICK_TAGS = ['#વિચરણ', '#પ્રસંગ', '#સેવા', '#શિબિર', '#પધરામણી', '#સભા'];

  function renderQuickTagsForCategory(cat) {
    const wrap = $('entry-quick-tags');
    if (!wrap) return;
    const list = cat === 'prasang' ? PRASANG_QUICK_TAGS : SMRUTI_QUICK_TAGS;
    wrap.innerHTML = list.map((t) => `<button type="button" class="chip" data-tag="${t}">${t}</button>`).join('');
    wrap.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.dataset.tag;
        const inp = $('entry-tags');
        const cur = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
        if (!cur.includes(tag)) cur.push(tag);
        inp.value = cur.join(', ');
      });
    });
  }

  function setEntryCategoryUI(cat) {
    const safeCat = cat === 'prasang' ? 'prasang' : 'smruti';
    if ($('entry-category')) $('entry-category').value = safeCat;
    document.querySelectorAll('#entry-cat-toggle .cat-toggle-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cat === safeCat);
    });
    renderQuickTagsForCategory(safeCat);
  }

  function pickRandomMahima(excludeId = '') {
    const list = state.data.mahimaVachano || [];
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    let lastId = excludeId;
    if (!lastId) {
      try { lastId = localStorage.getItem('smruti_last_mahima_id') || ''; } catch {}
    }
    const pool = list.filter((v) => v.id !== lastId);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || list[0];
    try { localStorage.setItem('smruti_last_mahima_id', chosen.id); } catch {}
    return chosen;
  }

  function showMahimaPopup(vachan) {
    if (!vachan) return;
    $('mahima-modal-text').textContent = `“${vachan.text}”`;
    const srcEl = $('mahima-modal-source');
    srcEl.textContent = vachan.source ? `— ${vachan.source}` : '';
    srcEl.classList.toggle('hidden', !vachan.source);
    $('mahima-modal').dataset.currentId = vachan.id;
    $('mahima-modal').classList.remove('hidden');
  }

  function openRandomMahimaPopup({ force = false } = {}) {
    if (!force && state.data.settings?.showMahimaOnOpen === false) return false;
    const v = pickRandomMahima();
    if (!v) return false;
    showMahimaPopup(v);
    return true;
  }

  function renderMahimaView() {
    ensureCollections();
    const chk = $('setting-show-mahima');
    if (chk) chk.checked = state.data.settings?.showMahimaOnOpen !== false;
    const listEl = $('mahima-list');
    if (!listEl) return;
    const list = state.data.mahimaVachano || [];
    const pill = $('mahima-count-pill');
    if (pill) pill.textContent = `${list.length} total`;
    listEl.innerHTML = '';
    if (!list.length) {
      renderEmpty(listEl, 'No Mahima Vachano yet. Add your first one above!');
      return;
    }
    list.forEach((v) => {
      const card = document.createElement('article');
      card.className = 'mahima-card';
      card.innerHTML = `
        <div>
          <div class="mahima-card-text">“${escapeHTML(v.text)}”</div>
          ${v.source ? `<div class="mahima-card-source" style="margin-top:0.5rem;">— ${escapeHTML(v.source)}</div>` : ''}
        </div>
        <div class="mahima-card-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-act="preview">✨ Preview</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="edit">✏️ Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="delete">Delete</button>
        </div>
      `;
      card.querySelector('[data-act="preview"]').addEventListener('click', () => showMahimaPopup(v));
      card.querySelector('[data-act="edit"]').addEventListener('click', () => {
        $('mahima-edit-id').value = v.id;
        $('mahima-text-input').value = v.text;
        $('mahima-source-input').value = v.source || '';
        $('mahima-form-title').textContent = '✏️ Edit Mahima Vachan';
        $('btn-mahima-save').textContent = 'Update Vachan';
        $('btn-mahima-cancel').classList.remove('hidden');
        $('mahima-text-input').focus();
      });
      card.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        if (!confirm('Delete this Mahima Vachan?')) return;
        state.data.mahimaVachano = state.data.mahimaVachano.filter((x) => x.id !== v.id);
        await persistVault();
        renderAll();
        showToast('Mahima Vachan deleted.');
      });
      listEl.appendChild(card);
    });
  }

  function updateProfileMenuUI() {
    const lbl = $('sidebar-active-label');
    const mobLbl = document.querySelector('#btn-mobile-profile strong');
    if (state.currentView === 'mahima') {
      if (lbl) lbl.textContent = '🙏 Mahima Vachano';
      if (mobLbl) mobLbl.textContent = 'Mahima ▾';
    } else if (state.activeCategory === 'prasang') {
      if (lbl) lbl.textContent = '🚩 MSM Prasangs';
      if (mobLbl) mobLbl.textContent = 'Prasang ▾';
    } else if (state.activeCategory === 'all') {
      if (lbl) lbl.textContent = '✨ All Combined';
      if (mobLbl) mobLbl.textContent = 'All ▾';
    } else {
      if (lbl) lbl.textContent = '🪔 Smruti (Default)';
      if (mobLbl) mobLbl.textContent = 'Smruti ▾';
    }
    const cta = $('btn-new-smruti');
    if (cta) {
      cta.textContent = state.activeCategory === 'prasang' ? '+ New Prasang' : '+ New Smruti';
    }
    document.querySelectorAll('#cat-switcher .cat-pill').forEach((b) => {
      const on = b.dataset.cat === state.activeCategory;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('#profile-menu .profile-menu-item').forEach((item) => {
      const t = item.dataset.profileTarget;
      const isActive = (t === 'mahima' && state.currentView === 'mahima')
        || (t !== 'mahima' && state.currentView !== 'mahima' && state.activeCategory === t);
      item.classList.toggle('active', isActive);
    });
  }

  function parseMahimaBullets(rawText) {
    if (!rawText) return [];
    const lines = rawText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');
    const items = [];
    let current = '';
    const bulletRe = /^\s*(?:[•●○▪▫▸▹‣⁃◦■□◆◇★☆➢➤✓✔\-–—*]+|\d+[.)]|[૦-૯]+[.)])\s+/;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (current) { items.push(current.trim()); current = ''; }
        continue;
      }
      if (bulletRe.test(rawLine)) {
        if (current) items.push(current.trim());
        current = trimmed.replace(bulletRe, '').trim();
      } else {
        // Treat each standalone line in a Word doc bullet list as its own vachan
        if (current) items.push(current.trim());
        current = trimmed;
      }
    }
    if (current) items.push(current.trim());
    return items.filter((s) => s.length >= 2);
  }

  function renderMahimaBulkPreview() {
    const wrap = $('mahima-bulk-preview');
    const saveBtn = $('btn-mahima-bulk-save');
    const clearBtn = $('btn-mahima-bulk-clear');
    const list = state.mahimaBulkPreview || [];
    if (!wrap) return;
    if (!list.length) {
      wrap.classList.add('hidden');
      saveBtn?.classList.add('hidden');
      clearBtn?.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }
    wrap.classList.remove('hidden');
    saveBtn?.classList.remove('hidden');
    clearBtn?.classList.remove('hidden');
    saveBtn.textContent = `✅ Save Selected (${list.filter((x) => x.selected).length})`;
    wrap.innerHTML = list.map((item, i) => `
      <label class="mahima-bulk-row">
        <input type="checkbox" data-bulk-idx="${i}" ${item.selected ? 'checked' : ''} />
        <span><strong>${i + 1}.</strong> ${escapeHTML(item.text)}</span>
      </label>
    `).join('');
    wrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.bulkIdx);
        if (state.mahimaBulkPreview[idx]) {
          state.mahimaBulkPreview[idx].selected = cb.checked;
          const cnt = state.mahimaBulkPreview.filter((x) => x.selected).length;
          saveBtn.textContent = `✅ Save Selected (${cnt})`;
        }
      });
    });
  }

  function getFolderById(folderId) {
    if (!folderId) return null;
    return (state.data.folders || []).find((f) => f.id === folderId) || null;
  }

  function moveEntriesToTrash(entriesToRemove) {
    ensureCollections();
    const nowIso = new Date().toISOString();
    entriesToRemove.forEach((e) => {
      state.data.trash.unshift({ ...e, deletedAt: nowIso });
    });
    const ids = new Set(entriesToRemove.map((e) => e.id));
    state.data.entries = state.data.entries.filter((e) => !ids.has(e.id));
  }

  function findDuplicateEntry(candidate) {
    const normBody = (candidate.body || '').trim().slice(0, 120).toLowerCase();
    if (!normBody) return null;
    return state.data.entries.find(
      (e) => (e.date || '') === (candidate.date || '') && (e.body || '').trim().slice(0, 120).toLowerCase() === normBody
    ) || null;
  }

  function isDuplicateEntry(candidate) {
    return Boolean(findDuplicateEntry(candidate));
  }

  function openCompareDuplicateModal(idx) {
    const item = state.importPreview?.[idx];
    if (!item) return;
    const existing = (item.dupEntryId && state.data.entries.find((e) => e.id === item.dupEntryId)) || findDuplicateEntry(item);
    if (!existing) {
      showToast('Original entry not found — may have been removed.');
      return;
    }
    state.compareDupIdx = idx;

    const exCat = getEntryCategory(existing) === 'prasang' ? '🚩 MSM Prasang' : '🪔 Smruti';
    $('compare-existing-meta').textContent = [
      formatDisplayDate(existing.date),
      exCat,
      existing.location ? `📍 ${existing.location}` : '',
      existing.photos?.length ? `📷 ${existing.photos.length}` : '',
    ].filter(Boolean).join(' • ');
    $('compare-existing-title').textContent = existing.title || '';
    $('compare-existing-text').innerHTML = existing.bodyHtml || formatAutoStyledPlainText(existing.body || '');

    $('compare-new-meta').textContent = [
      formatDisplayDate(item.date),
      item.location ? `📍 ${item.location}` : '',
      item.photos?.length ? `📷 ${item.photos.length}` : '',
    ].filter(Boolean).join(' • ');
    $('compare-new-title').textContent = item.title || '';
    $('compare-new-text').innerHTML = formatAutoStyledPlainText(item.body || '');

    $('compare-dup-modal')?.classList.remove('hidden');
  }

  function setPendingSync(flag) {
    try {
      if (flag) localStorage.setItem('smruti_pending_sync', '1');
      else localStorage.removeItem('smruti_pending_sync');
    } catch {}
  }

  function hasPendingSync() {
    try { return localStorage.getItem('smruti_pending_sync') === '1'; } catch { return false; }
  }

  // ---------- Persistence ----------
  async function persistVault() {
    if (!state.cryptoKey || !state.saltB64) return;
    const record = await SmrutiCrypto.encryptVault(
      state.data,
      state.cryptoKey,
      state.saltB64,
      state.vaultRecord?.hint || '',
      state.iterations
    );
    await SmrutiStorage.saveVaultRecord(record, state.username);
    state.vaultRecord = record;

    if (!navigator.onLine) {
      setPendingSync(true);
      updateDriveUI('offline', 'Offline — saved locally (will sync when online)');
      return;
    }

    if (state.data.settings?.driveAutoSync && isDriveTokenValid()) {
      drivePushVault({ silent: true });
    } else if (state.data.settings?.driveAutoSync) {
      setPendingSync(true);
    }
  }

  // ---------- Auto-lock ----------
  function resetIdleTimer() {
    clearTimeout(state.idleTimer);
    if (!state.cryptoKey) return;
    const mins = Number(state.data.settings?.autoLockMinutes ?? 5);
    if (mins <= 0) return;
    state.idleTimer = setTimeout(() => {
      lockVault('Locked automatically after inactivity');
    }, mins * 60 * 1000);
  }

  function clearSessionUnlock() {
    try {
      sessionStorage.removeItem('smruti_session_pw');
      sessionStorage.removeItem('smruti_session_user');
    } catch {}
  }

  function clearDeviceRemember() {
    try {
      localStorage.removeItem('smruti_device_pw');
      localStorage.removeItem('smruti_device_user');
    } catch {}
  }

  function saveSessionUnlock(pw) {
    try {
      if (state.data.settings?.stayUnlockedOnRefresh !== false) {
        sessionStorage.setItem('smruti_session_pw', pw);
        sessionStorage.setItem('smruti_session_user', state.username || '');
      } else {
        sessionStorage.removeItem('smruti_session_pw');
        sessionStorage.removeItem('smruti_session_user');
      }
      if ($('unlock-remember-device')?.checked) {
        localStorage.setItem('smruti_device_pw', btoa(unescape(encodeURIComponent(pw))));
        localStorage.setItem('smruti_device_user', state.username || '');
      }
    } catch {}
  }

  function markSyncedNow() {
    const iso = new Date().toISOString();
    try { localStorage.setItem('smruti_last_sync_at', iso); } catch {}
    if (state.data?.settings) state.data.settings.lastBackupOrSyncAt = iso;
    updateVersionAndSyncStatus();
  }

  function startDriveSyncInterval() {
    clearInterval(state.driveSyncTimer);
    state.driveSyncTimer = setInterval(() => {
      if (state.cryptoKey && state.driveToken && state.vaultRecord && state.data.settings?.driveAutoSync) {
        drivePushVault({ silent: true });
      }
    }, 5 * 60 * 1000);
  }

  function lockVault(reason) {
    clearTimeout(state.idleTimer);
    clearInterval(state.driveSyncTimer);
    state.driveSyncTimer = null;
    clearSessionUnlock();
    state.cryptoKey = null;
    state.data = { entries: [], settings: { autoLockMinutes: 5 } };
    state.importPreview = [];
    $('app-shell').classList.add('hidden');
    $('auth-screen').classList.remove('hidden');
    $('unlock-password').value = '';
    $('unlock-error').classList.add('hidden');
    showAuthForm();
    if (reason) showToast(reason);
  }

  // ---------- Auth Screen (Sign In / Create Account) ----------
  function populateKnownUsers() {
    const dl = $('known-users-list');
    if (!dl) return;
    const users = SmrutiStorage.getDirectory();
    dl.innerHTML = users.map((u) => `<option value="${escapeHTML(u.username)}"></option>`).join('');
  }

  function showAuthMode(mode) {
    const isSignup = mode === 'signup';
    $('tab-signin').classList.toggle('active', !isSignup);
    $('tab-signup').classList.toggle('active', isSignup);
    $('unlock-form').classList.toggle('hidden', isSignup);
    $('setup-form').classList.toggle('hidden', !isSignup);
    $('unlock-error').classList.add('hidden');
    $('setup-error').classList.add('hidden');
    if (isSignup) {
      setTimeout(() => $('setup-username').focus(), 40);
    } else {
      const users = SmrutiStorage.getDirectory();
      if (!$('unlock-username').value && users.length) {
        $('unlock-username').value = users[0].username;
      }
      setTimeout(() => ($('unlock-username').value ? $('unlock-password') : $('unlock-username')).focus(), 40);
    }
  }

  function showAuthForm() {
    populateKnownUsers();
    const users = SmrutiStorage.getDirectory();
    const hasLocal = Boolean(state.vaultRecord) || users.length > 0;
    if (hasLocal) {
      showAuthMode('signin');
      if (state.vaultRecord?.hint) {
        $('unlock-hint').textContent = `Hint: ${state.vaultRecord.hint}`;
        $('unlock-hint').classList.remove('hidden');
      } else {
        $('unlock-hint').classList.add('hidden');
      }
    } else {
      showAuthMode('signup');
    }
  }

  const MANUAL_NOTE_ID = 'smruti-user-manual-v1';

  function buildUserManualEntry() {
    const bodyHtml = [
      '<h1>📖 Smruti Planner — Complete User Manual</h1>',
      '<div class="smruti-callout">💡<div><strong>Welcome!</strong> This built-in guide stays inside your vault so you can search, read, edit, or re-open it anytime from <strong>📖 User Guide</strong> in the sidebar.</div></div>',
      '<h2>🧭 Where to Find What</h2>',
      '<table class="smruti-table"><thead><tr><th>Section</th><th>What it does</th></tr></thead><tbody>',
      '<tr><td><strong>+ New Smruti</strong></td><td>Create a note, voice-type (Gujarati/Hindi/English), or attach photos.</td></tr>',
      '<tr><td><strong>Today &amp; Memories</strong></td><td>Daily Darshan spotlight, On This Day, Monthly reminders &amp; year chart.</td></tr>',
      '<tr><td><strong>Calendar / 1–31</strong></td><td>Browse by month, or see every memory from the same day across all months.</td></tr>',
      '<tr><td><strong>Folders / Pinned / Tags</strong></td><td>Organize with colored folders, pin favorites with <strong>+</strong>, and filter by global tags.</td></tr>',
      '<tr><td><strong>PDF / Text Import</strong></td><td>Import PDF, Word <code>.docx</code>, or Google Drive links with AI OCR &amp; photo matching.</td></tr>',
      '<tr><td><strong>Trash (30 days)</strong></td><td>Safely restore deleted smrutis anytime within 30 days.</td></tr>',
      '</tbody></table>',
      '<h2>✍️ Writing with <code>/</code> Slash Blocks &amp; Toolbar</h2>',
      '<ul>',
      '<li>Type <strong><code>/</code></strong> (or tap <strong>/ Blocks</strong>) to insert <strong>H1, H2, H3</strong>, <strong>Toggle Headings</strong>, <strong>Bullet / Numbered Lists</strong>, <strong>Quote</strong>, <strong>Callout</strong>, <strong>Code</strong>, <strong>2×3 Table</strong>, <strong>Timestamp</strong>, and <strong>Divider</strong>.</li>',
      '<li>Use the 2-row toolbar for <strong>Undo/Redo</strong>, <strong>Bold/Italic/Underline/Strikethrough</strong>, <strong>Align</strong>, <strong>Font Size</strong>, <strong>6 Text Colors</strong>, and <strong>5 Highlight Backgrounds (H)</strong>.</li>',
      '<li>Tap <strong>🎤 Speak</strong> for hands-free voice typing. Photo-only smrutis are allowed!</li>',
      '</ul>',
      '<h2>🔍 Smart Cross-Language Search</h2>',
      '<ul>',
      '<li>Search in English, Gujarati, or Gujlish — typing <strong>seva</strong> also finds <strong>સેવા</strong>, and <strong>updesh</strong> finds <strong>#ઉપદેશ</strong>.</li>',
      '<li>Small typos are automatically forgiven (e.g., <strong>darsahn</strong> finds <em>Darshan</em>).</li>',
      '</ul>',
      '<h2>📄 PDF / Drive Import &amp; AI OCR</h2>',
      '<ul>',
      '<li>Best accuracy: use the original <strong>Google Doc / Word .docx</strong> (no OCR needed).</li>',
      '<li>For Gujarati PDFs: load the PDF, click <strong>✨ Smart AI OCR (Gemini)</strong>, and paste your free Google AI Studio key once (saved encrypted). Uses <code>gemini-3.5-flash-lite</code> with auto-fallback.</li>',
      '<li>Use <strong>Photo mode</strong>, <strong>↑ / ↓ / ✕</strong> photo move buttons, <strong>👁 View</strong> preview, and <strong>Batch Location</strong> before saving.</li>',
      '</ul>',
      '<h2>🔒 Privacy, Offline &amp; Google Drive Sync</h2>',
      '<ul>',
      '<li>Everything is encrypted locally with <strong>AES-256-GCM</strong>. Zero user data is stored on GitHub or Netlify.</li>',
      '<li>Connect <strong>Google Drive</strong> under <strong>Settings &amp; Backup</strong> for automatic encrypted backup every 5 minutes and automatic sync when you return online.</li>',
      '<li>Export year-wise printable <strong>PDF Book</strong>, <strong>Markdown</strong>, <strong>CSV</strong>, or encrypted <strong>.json backup</strong> anytime.</li>',
      '</ul>',
      '<blockquote>“Every small smruti saved today becomes a lifelong treasure of satsang.”</blockquote>',
    ].join('\n');

    const plainBody = [
      'Smruti Planner — Complete User Manual (સંપૂર્ણ માર્ગદર્શિકા)',
      '',
      'Where to Find What:',
      '- + New Smruti: Create a note, voice-type (Gujarati/Hindi/English), or attach photos.',
      '- Today & Memories: Daily Darshan spotlight, On This Day, Monthly reminders & year chart.',
      '- Calendar / 1–31: Browse by month, or see every memory from the same day across all months.',
      '- Folders / Pinned / Tags: Color-coded folders, pinned shortcuts, and global cross-folder tags.',
      '- PDF / Text Import: Import PDF, Word .docx, or Google Drive links with Smart AI OCR (Gemini).',
      '- Trash: Recover deleted smrutis for 30 days.',
      '',
      'Writing & Formatting:',
      '- Type / (or tap / Blocks) for H1, H2, H3, Toggle Headings, Lists, Quote, Callout, Code, Table, Timestamp, Divider.',
      '- Use the toolbar for Undo/Redo, Bold/Italic/Underline/Strikethrough, Align, Font Size, 6 Text Colors & 5 Highlights.',
      '',
      'Smart Search:',
      '- Type seva to find સેવા, updesh to find #ઉપદેશ; small typos are OK.',
      '',
      'Privacy & Sync:',
      '- AES-256-GCM encrypted locally. Auto-syncs to your own Google Drive (My Drive / Smruti Planner /).',
    ].join('\n');

    const now = new Date().toISOString();
    return {
      id: MANUAL_NOTE_ID,
      date: '',
      title: '📖 Smruti Planner — Complete User Manual (માર્ગદર્શિકા)',
      body: plainBody,
      bodyHtml,
      quote: 'Open 📖 User Guide in the sidebar anytime to replay the tour or read this manual.',
      location: '',
      tags: ['#guide', '#help', '#માર્ગદર્શિકા'],
      folderId: '',
      starred: false,
      photos: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  async function ensureUserManualNote() {
    if (!state.data?.settings) return false;
    if (state.data.settings.manualNoteSeeded) return false;
    const exists = (state.data.entries || []).some((e) => e.id === MANUAL_NOTE_ID);
    if (!exists) {
      state.data.entries.push(buildUserManualEntry());
    }
    state.data.settings.manualNoteSeeded = true;
    await persistVault();
    return true;
  }

  async function openManualNote() {
    let entry = (state.data.entries || []).find((e) => e.id === MANUAL_NOTE_ID);
    if (!entry) {
      entry = buildUserManualEntry();
      state.data.entries.push(entry);
      state.data.settings.manualNoteSeeded = true;
      await persistVault();
      renderAll();
    }
    openViewModal(entry);
  }

  const TOUR_STEPS = [
    {
      icon: '🪔',
      title: 'Welcome to Smruti Planner',
      desc: 'Your private, encrypted satsang diary — works offline and syncs only to your own Google Drive.',
      tips: [
        ['🔒', 'All notes, photos & API keys are encrypted locally with <strong>AES-256-GCM</strong>.'],
        ['☁️', 'Zero user data is stored on GitHub or Netlify.'],
        ['📖', 'You can reopen <strong>User Guide</strong> from the sidebar anytime.'],
      ],
    },
    {
      icon: '🧭',
      title: 'Where to Find Everything',
      desc: 'The left sidebar holds your views and quick organization tools.',
      tips: [
        ['✨', '<strong>Today &amp; Memories</strong> — daily spotlight, On This Day &amp; year chart.'],
        ['📅', '<strong>Calendar &amp; Same Date (1–31)</strong> — browse by month or day number.'],
        ['📌', '<strong>PINNED &amp; FOLDERS</strong> — tap <strong>+</strong> to make colored folders &amp; pin favorites.'],
        ['🗑️', '<strong>Trash</strong> — deleted notes stay recoverable for 30 days.'],
      ],
    },
    {
      icon: '✍️',
      title: 'Write Rich Smrutis with /',
      desc: 'Tap + New Smruti to open the rich editor with blocks, colors & voice typing.',
      tips: [
        ['⚡', 'Type <strong><code>/</code></strong> (or tap <strong>/ Blocks</strong>) for H1–H3, Toggle, Callout, Table &amp; Timestamp.'],
        ['🎨', 'Use the 2-row toolbar for Bold/Italic/Underline, Align, Font Size, Colors &amp; Highlights.'],
        ['🎤', 'Tap <strong>Speak</strong> to dictate in Gujarati, Hindi, or English hands-free.'],
      ],
    },
    {
      icon: '🔍',
      title: 'Search Any Language + Memories',
      desc: 'Find old smrutis fast even across scripts or with small typos.',
      tips: [
        ['🌐', 'Type <code>seva</code> to find <strong>સેવા</strong>, or <code>updesh</code> to find <strong>#ઉપદેશ</strong>.'],
        ['✨', 'Typos like <code>darsahn</code> still match <em>Darshan</em>.'],
        ['▶', 'Top bar has <strong>Stories</strong> slideshow, <strong>🎲 Random</strong> &amp; <strong>🌙 Dark Mode</strong>.'],
      ],
    },
    {
      icon: '📄',
      title: 'PDF, Word & Drive Import',
      desc: 'Bring in existing diaries with smart date detection and compressed photos.',
      tips: [
        ['📝', 'Best accuracy: use the original <strong>Google Doc / Word .docx</strong> (no OCR needed).'],
        ['✨', 'For Gujarati PDFs: load the PDF → tap <strong>Smart AI OCR (Gemini)</strong> (free key once).'],
        ['🖼️', 'Move photos with <strong>↑ / ↓ / ✕</strong> and double-check with <strong>👁 View</strong> before saving.'],
      ],
    },
    {
      icon: '☁️',
      title: 'Google Drive Sync & Manual Note',
      desc: 'Back up automatically so you never lose a single memory across devices.',
      tips: [
        ['🔄', 'Connect Google Drive in <strong>Settings &amp; Backup</strong> (auto-syncs every 5 mins).'],
        ['📶', 'Works offline — edits sync automatically when internet returns.'],
        ['📖', 'A complete <strong>User Manual Note</strong> is ready inside your vault anytime!'],
      ],
    },
  ];

  let tourStepIndex = 0;

  function renderTourStep() {
    const step = TOUR_STEPS[tourStepIndex];
    if (!step) return;
    $('tour-step-badge').textContent = `Step ${tourStepIndex + 1} of ${TOUR_STEPS.length}`;
    $('tour-step-icon').textContent = step.icon;
    $('tour-step-title').textContent = step.title;
    $('tour-step-desc').textContent = step.desc;
    $('tour-step-tips').innerHTML = step.tips
      .map(([ic, html]) => `<div class="tour-tip-row"><span>${ic}</span><span>${html}</span></div>`)
      .join('');
    $('tour-dots').innerHTML = TOUR_STEPS.map(
      (_, i) => `<span class="tour-dot${i === tourStepIndex ? ' active' : ''}"></span>`
    ).join('');
    $('btn-tour-prev').disabled = tourStepIndex === 0;
    $('btn-tour-next').textContent = tourStepIndex === TOUR_STEPS.length - 1 ? 'Finish & Explore ✓' : 'Next →';
  }

  function startGuideTour() {
    tourStepIndex = 0;
    renderTourStep();
    $('tour-modal').classList.remove('hidden');
  }

  async function closeGuideTour() {
    $('tour-modal').classList.add('hidden');
    if (state.data?.settings && !state.data.settings.tourCompleted) {
      state.data.settings.tourCompleted = true;
      await persistVault();
    }
  }

  async function onVaultUnlocked() {
    ensureCollections();
    $('auth-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    $('setting-autolock').value = String(state.data.settings?.autoLockMinutes ?? 5);
    $('setting-stay-unlocked').checked = state.data.settings?.stayUnlockedOnRefresh !== false;
    $('import-default-year').value = String(new Date().getFullYear());
    $('drive-client-id').value = state.data.settings?.driveClientId || DEFAULT_DRIVE_CLIENT_ID;
    $('drive-autosync').checked = Boolean(state.data.settings?.driveAutoSync);
    if ($('gemini-api-key')) $('gemini-api-key').value = state.data.settings?.geminiApiKey || '';
    await ensureUserManualNote();
    populateLocationHelpers();
    updateBatchLocationSubtitle();
    updateDriveUI();
    populateExportYears();
    renderAll();
    resetIdleTimer();
    startDriveSyncInterval();
    if (!state.data.settings?.tourCompleted) {
      startGuideTour();
    } else {
      openRandomMahimaPopup();
    }
  }

  // ---------- Rendering ----------
  function isStarredEntry(entry) {
    return Boolean(entry.starred) || (entry.title || '').includes('★') || (entry.tags || []).includes('#ખાસ');
  }

  function matchesTodayFilter(entry) {
    const f = state.todayFilter;
    if (!f || f === 'all') return true;
    if (f === 'star') return isStarredEntry(entry);
    return (entry.tags || []).includes(f);
  }

  function renderCard(entry, extraBadgeText = '') {
    const card = document.createElement('article');
    card.className = 'smruti-card';
    if (isStarredEntry(entry)) card.classList.add('is-starred');
    if (state.bulkMode && state.bulkSelected.has(entry.id)) card.classList.add('bulk-selected');
    card.addEventListener('click', (e) => {
      if (e.target.tagName === 'IMG' || e.target.classList.contains('bulk-check') || e.target.closest('.card-star-btn')) return;
      if (state.bulkMode) {
        if (state.bulkSelected.has(entry.id)) state.bulkSelected.delete(entry.id);
        else state.bulkSelected.add(entry.id);
        card.classList.toggle('bulk-selected', state.bulkSelected.has(entry.id));
        const cb = card.querySelector('.bulk-check');
        if (cb) cb.checked = state.bulkSelected.has(entry.id);
        updateBulkLabel();
        return;
      }
      openViewModal(entry);
    });

    const thumbsHTML = (entry.photos && entry.photos.length)
      ? `<div class="card-thumbs">${entry.photos.map((p, i) => `<img src="${p}" alt="Photo ${i + 1}" loading="lazy" />`).join('')}</div>`
      : '';

    const quoteHTML = entry.quote
      ? `<blockquote class="card-quote">“${escapeHTML(entry.quote)}”</blockquote>`
      : '';

    const folderObj = getFolderById(entry.folderId);
    const folderBadgeHTML = folderObj
      ? `<span class="folder-badge"><span class="folder-dot" style="background:${escapeHTML(folderObj.color)};"></span>${escapeHTML(folderObj.name)}</span>`
      : '';
    const tags = [...(entry.tags || [])];
    if (entry.location) tags.unshift(`📍 ${entry.location}`);
    if (entry.videos && entry.videos.length) tags.unshift(`🎬 ${entry.videos.length} video${entry.videos.length > 1 ? 's' : ''}`);
    const tagsHTML = (tags.length || folderBadgeHTML)
      ? `<div class="card-tags">${folderBadgeHTML}${tags.map((t) => `<span class="tag-pill">${escapeHTML(t)}</span>`).join('')}</div>`
      : '';

    const titleHTML = entry.title
      ? `<h4 class="card-title">${escapeHTML(entry.title)}</h4>`
      : '';

    const catBadgeHTML = (state.activeCategory === 'all')
      ? (getEntryCategory(entry) === 'prasang'
          ? '<span class="cat-badge cat-badge-prasang">🚩 Prasang</span>'
          : '<span class="cat-badge cat-badge-smruti">🪔 Smruti</span>')
      : '';

    const extraBadge = extraBadgeText
      ? `<span class="ago-chip">${escapeHTML(extraBadgeText)}</span>`
      : '';

    const starredOn = Boolean(entry.starred);
    const bulkCheckHTML = state.bulkMode
      ? `<input type="checkbox" class="bulk-check" ${state.bulkSelected.has(entry.id) ? 'checked' : ''} aria-label="Select smruti" />`
      : '';

    card.innerHTML = `
      ${bulkCheckHTML}
      <div class="card-meta">
        <div style="display:flex;align-items:center;gap:0.3rem;flex-wrap:wrap;">
          <span class="date-chip">${escapeHTML(formatDisplayDate(entry.date))}</span>
          ${catBadgeHTML}
        </div>
        <div style="display:flex;align-items:center;gap:0.25rem;">
          ${extraBadge}
          <button type="button" class="card-star-btn ${starredOn ? 'active' : ''}" title="${starredOn ? 'Unstar' : 'Star this smruti'}">${starredOn ? '★' : '☆'}</button>
        </div>
      </div>
      ${titleHTML}
      <p class="card-body">${escapeHTML(entry.body)}</p>
      ${quoteHTML}
      ${thumbsHTML}
      ${tagsHTML}
    `;

    const starBtn = card.querySelector('.card-star-btn');
    if (starBtn) {
      starBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        entry.starred = !entry.starred;
        await persistVault();
        renderAll();
        showToast(entry.starred ? 'Added to Starred!' : 'Removed from Starred.');
      });
    }

    const cbEl = card.querySelector('.bulk-check');
    if (cbEl) {
      cbEl.addEventListener('change', (e) => {
        if (e.target.checked) state.bulkSelected.add(entry.id);
        else state.bulkSelected.delete(entry.id);
        card.classList.toggle('bulk-selected', e.target.checked);
        updateBulkLabel();
      });
    }

    card.querySelectorAll('.card-thumbs img').forEach((img, idx) => {
      img.addEventListener('click', (e) => {
        e.stopPropagation();
        openLightbox(entry.photos || [img.src], idx);
      });
    });

    return card;
  }

  function renderEmpty(container, msg) {
    container.innerHTML = `<div class="empty-state">${escapeHTML(msg)}</div>`;
  }

  function updateBadges() {
    const entries = getCategoryEntries();
    const today = parseISO(toTodayISO());
    const yearlyCount = entries.filter((e) => {
      const p = parseISO(e.date);
      return p && p.m === today.m && p.d === today.d && p.y < today.y;
    }).length;
    const monthlyCount = entries.filter((e) => {
      const p = parseISO(e.date);
      return p && p.d === today.d;
    }).length;
    const nodateCount = entries.filter((e) => !e.date).length;

    $('badge-all').textContent = String(entries.length);
    const bt = $('badge-today');
    const totalToday = yearlyCount + monthlyCount;
    bt.textContent = String(totalToday);
    bt.classList.toggle('hidden', totalToday === 0);

    const bn = $('badge-nodate');
    bn.textContent = String(nodateCount);
    bn.classList.toggle('hidden', nodateCount === 0);
  }

  function renderMonthBars() {
    const wrap = $('month-bars');
    if (!wrap) return;
    const counts = new Array(12).fill(0);
    getCategoryEntries().forEach((e) => {
      const p = parseISO(e.date);
      if (p) counts[p.m - 1]++;
    });
    const max = Math.max(1, ...counts);
    const curMonth = new Date().getMonth();

    wrap.innerHTML = '';
    counts.forEach((cnt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mbar-btn';
      if (cnt > 0) btn.classList.add('has-data');
      if (idx === curMonth) btn.classList.add('is-current');
      const pct = cnt > 0 ? Math.max(18, Math.round((cnt / max) * 100)) : 8;
      btn.title = `${MONTHS_FULL[idx]}: ${cnt} smruti(s) — Click to view in Calendar`;
      btn.innerHTML = `
        <span class="mbar-count">${cnt}</span>
        <span class="mbar-fill" style="height:${pct}%;"></span>
        <span class="mbar-label">${MONTHS_SHORT[idx]}</span>
      `;
      btn.addEventListener('click', () => {
        // Jump to the most recent year that has entries in this month, else current year
        const years = state.data.entries
          .map((e) => parseISO(e.date))
          .filter((p) => p && p.m === idx + 1)
          .map((p) => p.y)
          .sort((a, b) => b - a);
        state.calMonth = idx;
        state.calYear = years[0] || new Date().getFullYear();
        state.calSelectedISO = `${state.calYear}-${String(idx + 1).padStart(2, '0')}-01`;
        switchView('calendar');
      });
      wrap.appendChild(btn);
    });
  }

  function renderHeroSpotlight() {
    const hero = $('hero-spotlight');
    if (!hero) return;
    if (!state.heroList.length) {
      hero.classList.add('hidden');
      return;
    }
    hero.classList.remove('hidden');
    if (state.heroIdx >= state.heroList.length) state.heroIdx = 0;
    if (state.heroIdx < 0) state.heroIdx = state.heroList.length - 1;
    const item = state.heroList[state.heroIdx];
    const e = item.entry;
    $('hero-pill').textContent = item.label;
    $('hero-counter').textContent = `${state.heroIdx + 1} / ${state.heroList.length}`;
    $('hero-title').textContent = e.title || formatDisplayDate(e.date);
    $('hero-body').textContent = e.body;
    const qEl = $('hero-quote');
    if (e.quote) {
      qEl.textContent = `“${e.quote}”`;
      qEl.classList.remove('hidden');
    } else {
      qEl.classList.add('hidden');
    }
  }

  function openStoryMode(list = null) {
    const items = list && list.length
      ? list
      : state.heroList.length
        ? state.heroList
        : state.data.entries.slice(0, 12).map((entry) => ({
            entry,
            label: formatDisplayDate(entry.date),
            ago: yearsAgoLabel(entry.date),
          }));
    if (!items.length) return showToast('Add a smruti first to play Stories!');
    state.storyList = items;
    state.storyIdx = 0;
    renderStorySlide();
    $('story-modal').classList.remove('hidden');
  }

  function renderStorySlide() {
    const items = state.storyList;
    if (!items.length) return;
    if (state.storyIdx < 0) state.storyIdx = items.length - 1;
    if (state.storyIdx >= items.length) state.storyIdx = 0;

    const prog = $('story-progress');
    prog.innerHTML = '';
    items.forEach((_, i) => {
      const seg = document.createElement('div');
      seg.className = 'story-seg';
      if (i <= state.storyIdx) seg.classList.add('active');
      seg.addEventListener('click', () => { state.storyIdx = i; renderStorySlide(); });
      prog.appendChild(seg);
    });

    const cardEl = $('story-card');
    cardEl.classList.remove('flip-anim');
    void cardEl.offsetWidth; // restart flip animation
    cardEl.classList.add('flip-anim');

    const { entry, ago } = items[state.storyIdx];
    $('story-date').textContent = formatDisplayDate(entry.date);
    $('story-ago').textContent = ago || yearsAgoLabel(entry.date) || 'Memory';
    const starsEl = $('story-stars');
    if (isStarredEntry(entry)) {
      starsEl.textContent = '★ Special Labh Memory';
      starsEl.classList.remove('hidden');
    } else {
      starsEl.classList.add('hidden');
    }
    $('story-title').textContent = entry.title || '';
    $('story-text').textContent = entry.body || '';
    const qEl = $('story-quote');
    if (entry.quote) {
      qEl.textContent = `“${entry.quote}”`;
      qEl.classList.remove('hidden');
    } else {
      qEl.classList.add('hidden');
    }

    const photosEl = $('story-photos');
    photosEl.innerHTML = '';
    (entry.photos || []).forEach((src, idx) => {
      const img = document.createElement('img');
      img.src = src;
      img.addEventListener('click', () => openLightbox(entry.photos, idx));
      photosEl.appendChild(img);
    });

    const tagsEl = $('story-tags');
    tagsEl.innerHTML = (entry.tags || []).map((t) => `<span class="tag-pill">${escapeHTML(t)}</span>`).join('');
  }

  function maybeShowDailyDarshanPopup() {
    if (!state.heroList || !state.heroList.length) return;
    const item = state.heroList[0];
    const e = item.entry;
    $('darshan-eyebrow').textContent = item.label || "🪔 Today's Smruti Darshan";
    $('darshan-date').textContent = formatDisplayDate(e.date);
    $('darshan-title').textContent = e.title || 'Special Remembrance';
    $('darshan-body').textContent = e.body || '';
    const qEl = $('darshan-quote');
    if (e.quote) {
      qEl.textContent = `“${e.quote}”`;
      qEl.classList.remove('hidden');
    } else {
      qEl.classList.add('hidden');
    }
    $('darshan-modal').classList.remove('hidden');
  }

  function applyTheme(dark) {
    document.body.classList.toggle('theme-dark', dark);
    const btn = $('btn-theme');
    if (btn) btn.textContent = dark ? '☀️' : '🌙';
    try { localStorage.setItem('smruti_theme', dark ? 'dark' : 'light'); } catch {}
  }

  function renderTodayView() {
    const todayISO = toTodayISO();
    const today = parseISO(todayISO);
    const q = state.searchQuery;
    const entries = getCategoryEntries().filter((e) => matchesSearch(e, q) && matchesTodayFilter(e));

    $('today-date-label').textContent = `Today is ${today.d} ${MONTHS_FULL[today.m - 1]} ${today.y}`;
    $('today-day-num').textContent = ordinal(today.d);
    $('btn-load-demo').classList.toggle('hidden', state.data.entries.length > 0);

    const catEntries = getCategoryEntries();
    const withPhotos = catEntries.filter((e) => e.photos?.length).length;
    const starredCount = catEntries.filter(isStarredEntry).length;
    const yearsSet = new Set(catEntries.map((e) => parseISO(e.date)?.y).filter(Boolean));
    const mahimaCount = (state.data.mahimaVachano || []).length;
    $('stats-row').innerHTML = `
      <button type="button" class="stat-card stat-card-btn" data-stat="all" title="View all entries">
        <div class="stat-num">${catEntries.length}</div><div class="stat-label">${state.activeCategory === 'prasang' ? 'Total Prasangs' : 'Total Smrutis'} →</div>
      </button>
      <button type="button" class="stat-card stat-card-btn" data-stat="star" title="View starred &amp; Special Labh smrutis">
        <div class="stat-num">${starredCount}</div><div class="stat-label">★ Special Labh →</div>
      </button>
      <button type="button" class="stat-card stat-card-btn" data-stat="years" title="Browse smrutis by year">
        <div class="stat-num">${yearsSet.size}</div><div class="stat-label">Years Covered →</div>
      </button>
      <button type="button" class="stat-card stat-card-btn" data-stat="photos" title="View smrutis with photos">
        <div class="stat-num">${withPhotos}</div><div class="stat-label">With Photos →</div>
      </button>
      <button type="button" class="stat-card stat-card-btn" data-stat="mahima" title="Open Mahima Vachano">
        <div class="stat-num">${mahimaCount}</div><div class="stat-label">🙏 Mahima Vachano →</div>
      </button>
    `;
    $('stats-row').querySelectorAll('.stat-card-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.stat;
        state.photosOnly = false;
        if (kind === 'mahima') {
          switchView('mahima');
          return;
        }
        if (kind === 'star') {
          switchView('starred');
          return;
        }
        if ($('filter-folder')) $('filter-folder').value = '';
        if ($('filter-year')) $('filter-year').value = '';
        if ($('filter-tag')) $('filter-tag').value = '';
        if ($('filter-location')) $('filter-location').value = '';
        if (kind === 'photos') {
          state.photosOnly = true;
          switchView('all');
          showToast(withPhotos ? `Showing ${withPhotos} smruti(s) with photos.` : 'No smrutis with photos yet.');
          return;
        }
        if (kind === 'years') {
          if ($('sort-order')) $('sort-order').value = 'date-desc';
          switchView('all');
          $('filter-year')?.focus();
          return;
        }
        switchView('all');
      });
    });

    renderMonthBars();

    // Yearly On This Day (same month & day, previous years)
    const yearly = entries
      .filter((e) => {
        const p = parseISO(e.date);
        return p && p.m === today.m && p.d === today.d && p.y !== today.y;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    $('yearly-count').textContent = String(yearly.length);
    const yc = $('yearly-memories');
    yc.innerHTML = '';
    if (!yearly.length) {
      renderEmpty(yc, `No smrutis from ${today.d} ${MONTHS_SHORT[today.m - 1]} in previous years yet.`);
    } else {
      yearly.forEach((e) => yc.appendChild(renderCard(e, yearsAgoLabel(e.date, todayISO))));
    }

    // Monthly same day-of-month (any month, any year)
    const monthly = entries
      .filter((e) => {
        const p = parseISO(e.date);
        return p && p.d === today.d;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    $('monthly-count').textContent = String(monthly.length);
    const mc = $('monthly-memories');
    mc.innerHTML = '';
    if (!monthly.length) {
      renderEmpty(mc, `No smrutis on the ${ordinal(today.d)} of any month yet.`);
    } else {
      monthly.forEach((e) => {
        const p = parseISO(e.date);
        const tag = `${MONTHS_SHORT[p.m - 1]} ${p.y}`;
        mc.appendChild(renderCard(e, tag));
      });
    }

    // Build Hero Spotlight list (Yearly -> Monthly -> Starred -> Recent)
    const heroItems = [];
    const seenIds = new Set();
    yearly.forEach((e) => {
      if (seenIds.has(e.id)) return;
      seenIds.add(e.id);
      heroItems.push({ entry: e, label: `🎉 On This Day • ${yearsAgoLabel(e.date, todayISO)}`, ago: yearsAgoLabel(e.date, todayISO) });
    });
    monthly.forEach((e) => {
      if (seenIds.has(e.id)) return;
      seenIds.add(e.id);
      const p = parseISO(e.date);
      heroItems.push({ entry: e, label: `🔁 Every ${ordinal(today.d)} • ${MONTHS_SHORT[p.m - 1]} ${p.y}`, ago: `${MONTHS_SHORT[p.m - 1]} ${p.y}` });
    });
    if (!heroItems.length) {
      entries.filter(isStarredEntry).slice(0, 5).forEach((e) => {
        if (seenIds.has(e.id)) return;
        seenIds.add(e.id);
        heroItems.push({ entry: e, label: '★ Special Labh Spotlight', ago: yearsAgoLabel(e.date, todayISO) });
      });
    }
    if (!heroItems.length) {
      entries.slice(0, 5).forEach((e) => {
        heroItems.push({ entry: e, label: '🪔 Smruti Spotlight', ago: yearsAgoLabel(e.date, todayISO) });
      });
    }
    state.heroList = heroItems;
    renderHeroSpotlight();

    // Recently added
    const recent = [...entries]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 6);
    const rc = $('recent-memories');
    rc.innerHTML = '';
    if (!recent.length) {
      renderEmpty(rc, 'No smrutis match this filter. Click "+ New Smruti", import a PDF, or switch filter to All.');
    } else {
      recent.forEach((e) => rc.appendChild(renderCard(e)));
    }
  }

  function renderCalendarView() {
    const year = state.calYear;
    const month = state.calMonth;
    $('cal-month-label').textContent = `${MONTHS_FULL[month]} ${year}`;

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrev = new Date(year, month, 0).getDate();
    const todayISO = toTodayISO();

    const exactCounts = {};
    const pastYearMD = new Set();
    state.data.entries.forEach((e) => {
      const p = parseISO(e.date);
      if (!p) return;
      exactCounts[e.date] = (exactCounts[e.date] || 0) + 1;
      pastYearMD.add(`${p.m}-${p.d}`);
    });

    const grid = $('calendar-grid');
    grid.innerHTML = '';

    const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;
    for (let i = 0; i < totalCells; i++) {
      let dNum, mIdx = month, yNum = year, other = false;
      if (i < firstDay) {
        dNum = daysInPrev - firstDay + 1 + i;
        mIdx = month - 1;
        other = true;
      } else if (i >= firstDay + daysInMonth) {
        dNum = i - firstDay - daysInMonth + 1;
        mIdx = month + 1;
        other = true;
      } else {
        dNum = i - firstDay + 1;
      }
      if (mIdx < 0) { mIdx = 11; yNum--; }
      if (mIdx > 11) { mIdx = 0; yNum++; }

      const iso = `${yNum}-${String(mIdx + 1).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-cell';
      if (other) cell.classList.add('other-month');
      if (iso === todayISO) cell.classList.add('today');
      if (iso === state.calSelectedISO) cell.classList.add('selected');

      const exact = exactCounts[iso] || 0;
      const hasAnyYear = pastYearMD.has(`${mIdx + 1}-${dNum}`);
      let dots = '';
      for (let k = 0; k < Math.min(exact, 3); k++) dots += '<span class="cal-dot"></span>';
      if (!exact && hasAnyYear) dots = '<span class="cal-dot past" title="Memory from another year"></span>';

      cell.innerHTML = `<span class="cal-day-num">${dNum}</span><div class="cal-dots">${dots}</div>`;
      cell.addEventListener('click', () => {
        state.calSelectedISO = iso;
        if (other) { state.calYear = yNum; state.calMonth = mIdx; }
        renderCalendarView();
      });
      grid.appendChild(cell);
    }

    // Selected day detail
    const sel = parseISO(state.calSelectedISO);
    const detail = $('calendar-day-detail');
    if (!sel) { detail.innerHTML = ''; return; }

    const exactList = state.data.entries.filter((e) => e.date === state.calSelectedISO);
    const pastYearsList = state.data.entries
      .filter((e) => {
        const p = parseISO(e.date);
        return p && p.m === sel.m && p.d === sel.d && p.y !== sel.y;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    detail.innerHTML = `
      <div class="section-head">
        <h3>${formatDisplayDate(state.calSelectedISO)}</h3>
        <button class="btn btn-primary btn-sm" id="cal-add-here">+ Write Smruti for This Day</button>
      </div>
      <div class="cards-grid" id="cal-exact-cards"></div>
      <div class="section-head" style="margin-top:1.4rem;">
        <h3>Same Day in Other Years (${sel.d} ${MONTHS_SHORT[sel.m - 1]})</h3>
        <span class="pill">${pastYearsList.length}</span>
      </div>
      <div class="cards-grid" id="cal-past-cards"></div>
    `;

    $('cal-add-here').addEventListener('click', () => openNewModal(state.calSelectedISO));

    const ec = $('cal-exact-cards');
    if (!exactList.length) renderEmpty(ec, 'No smruti written for this exact date yet.');
    else exactList.forEach((e) => ec.appendChild(renderCard(e)));

    const pc = $('cal-past-cards');
    if (!pastYearsList.length) renderEmpty(pc, 'No smrutis from this day in other years.');
    else pastYearsList.forEach((e) => pc.appendChild(renderCard(e, yearsAgoLabel(e.date, state.calSelectedISO))));
  }

  function renderDayOfMonthView() {
    const picker = $('day-picker');
    const daysWithData = new Set(
      state.data.entries.map((e) => parseISO(e.date)?.d).filter(Boolean)
    );

    picker.innerHTML = '';
    for (let d = 1; d <= 31; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-btn';
      if (d === state.domDay) btn.classList.add('active');
      if (daysWithData.has(d)) btn.classList.add('has-data');
      btn.textContent = String(d);
      btn.addEventListener('click', () => {
        state.domDay = d;
        renderDayOfMonthView();
      });
      picker.appendChild(btn);
    }

    const q = state.searchQuery;
    const matches = state.data.entries
      .filter((e) => {
        const p = parseISO(e.date);
        return p && p.d === state.domDay && matchesSearch(e, q);
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    $('dom-results-title').textContent = `All smrutis on the ${ordinal(state.domDay)} (any month)`;
    $('dom-count').textContent = String(matches.length);
    const out = $('dom-results');
    out.innerHTML = '';
    if (!matches.length) {
      renderEmpty(out, `No smrutis found on the ${ordinal(state.domDay)} of any month.`);
    } else {
      matches.forEach((e) => {
        const p = parseISO(e.date);
        out.appendChild(renderCard(e, `${MONTHS_SHORT[p.m - 1]} ${p.y}`));
      });
    }
  }

  function renderAllListView() {
    const yearSel = $('filter-year');
    const tagSel = $('filter-tag');
    const prevYear = yearSel.value;
    const prevTag = tagSel.value;

    const folderSel = $('filter-folder');
    const prevFolder = folderSel ? folderSel.value : '';
    const folders = state.data.folders || [];
    if (folderSel) {
      folderSel.innerHTML = '<option value="">All Folders</option>' +
        folders.map((f) => `<option value="${escapeHTML(f.id)}">${escapeHTML(f.name)}</option>`).join('');
      folderSel.value = folders.some((f) => f.id === prevFolder) ? prevFolder : '';
    }

    const years = [...new Set(state.data.entries.map((e) => parseISO(e.date)?.y).filter(Boolean))].sort((a, b) => b - a);
    yearSel.innerHTML = '<option value="">All Years</option>' + years.map((y) => `<option value="${y}">${y}</option>`).join('');
    yearSel.value = years.includes(Number(prevYear)) ? prevYear : '';

    const tags = [...new Set(state.data.entries.flatMap((e) => e.tags || []))].sort();
    tagSel.innerHTML = '<option value="">All Tags</option>' + tags.map((t) => `<option value="${escapeHTML(t)}">${escapeHTML(t)}</option>`).join('');
    tagSel.value = tags.includes(prevTag) ? prevTag : '';

    const locSel = $('filter-location');
    const prevLoc = locSel ? locSel.value : '';
    const locs = [...new Set(state.data.entries.map((e) => (e.location || '').trim()).filter(Boolean))].sort();
    if (locSel) {
      locSel.innerHTML = '<option value="">All Locations</option>' + locs.map((l) => `<option value="${escapeHTML(l)}">${escapeHTML(l)}</option>`).join('');
      locSel.value = locs.includes(prevLoc) ? prevLoc : '';
    }

    const ff = folderSel ? folderSel.value : '';
    const fy = yearSel.value;
    const ft = tagSel.value;
    const fl = locSel ? locSel.value : '';
    const order = $('sort-order').value;
    const q = state.searchQuery;

    // Update dynamic heading when viewing a specific folder or tag
    const headEl = $('all-view-heading');
    if (headEl) {
      if (ff) {
        const fo = getFolderById(ff);
        headEl.innerHTML = fo
          ? `<span class="folder-dot" style="background:${escapeHTML(fo.color)};display:inline-block;margin-right:0.4rem;"></span>${escapeHTML(fo.name)}`
          : 'All Smrutis <span class="gu-sub">બધી સ્મૃતિઓ</span>';
      } else if (state.photosOnly) {
        headEl.innerHTML = '📷 Smrutis With Photos <span class="gu-sub">ફોટા સાથેની સ્મૃતિઓ</span>';
      } else if (ft) {
        headEl.innerHTML = `${escapeHTML(ft)} <span class="gu-sub">across all folders</span>`;
      } else {
        headEl.innerHTML = 'All Smrutis <span class="gu-sub">બધી સ્મૃતિઓ</span>';
      }
    }

    let list = getCategoryEntries().filter((e) => {
      if (!matchesSearch(e, q)) return false;
      if (state.photosOnly && !(e.photos && e.photos.length)) return false;
      if (ff && e.folderId !== ff) return false;
      if (fy && String(parseISO(e.date)?.y || '') !== fy) return false;
      if (ft && !(e.tags || []).includes(ft)) return false;
      if (fl && (e.location || '').trim() !== fl) return false;
      return true;
    });

    if (order === 'date-desc') list.sort((a, b) => (b.date || '0000').localeCompare(a.date || '0000'));
    else if (order === 'date-asc') list.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    else if (order === 'modified-desc') list.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
    else if (order === 'title-asc') list.sort((a, b) => (a.title || a.body || '').localeCompare(b.title || b.body || ''));
    else if (order === 'day-of-year') {
      list.sort((a, b) => (a.date || '9999-99-99').slice(5).localeCompare((b.date || '9999-99-99').slice(5)));
    }

    const container = $('all-list');
    container.innerHTML = '';
    if (!list.length) renderEmpty(container, 'No matching smrutis found.');
    else list.forEach((e) => container.appendChild(renderCard(e)));
    updateBulkLabel();
  }

  function updateBulkLabel() {
    const lbl = $('bulk-selected-label');
    if (lbl) lbl.innerHTML = `<strong>${state.bulkSelected.size}</strong> selected`;
  }

  function renderNoDateView() {
    const q = state.searchQuery;
    const list = getCategoryEntries().filter((e) => !e.date && matchesSearch(e, q));
    const container = $('nodate-list');
    container.innerHTML = '';
    if (!list.length) renderEmpty(container, 'All your entries have dates! 🎉');
    else list.forEach((e) => container.appendChild(renderCard(e, 'Needs date')));
  }

  function renderStarredView() {
    const q = state.searchQuery;
    const list = getCategoryEntries()
      .filter((e) => isStarredEntry(e) && matchesSearch(e, q))
      .sort((a, b) => (b.date || '0000').localeCompare(a.date || '0000'));
    const container = $('starred-list');
    if (!container) return;
    container.innerHTML = '';
    if (!list.length) renderEmpty(container, 'No starred smrutis yet. Tap ☆ on any smruti to star it!');
    else list.forEach((e) => container.appendChild(renderCard(e)));
  }

  function renderTrashView() {
    ensureCollections();
    const container = $('trash-list');
    if (!container) return;
    container.innerHTML = '';
    const list = state.data.trash;
    if (!list.length) {
      renderEmpty(container, 'Trash is empty! Deleted smrutis stay here for 30 days.');
      return;
    }
    list.forEach((entry) => {
      const card = document.createElement('article');
      card.className = 'smruti-card';
      const delDate = entry.deletedAt ? new Date(entry.deletedAt).toLocaleDateString() : '';
      card.innerHTML = `
        <div class="card-meta">
          <span class="date-chip">${escapeHTML(formatDisplayDate(entry.date))}</span>
          <span class="ago-chip">Deleted ${escapeHTML(delDate)}</span>
        </div>
        ${entry.title ? `<h4 class="card-title">${escapeHTML(entry.title)}</h4>` : ''}
        <p class="card-body">${escapeHTML(entry.body || '')}</p>
        <div class="trash-card-actions">
          <button type="button" class="btn btn-primary btn-sm" data-restore="${escapeHTML(entry.id)}">↩ Restore</button>
          <button type="button" class="btn btn-danger btn-sm" data-purge="${escapeHTML(entry.id)}">Delete Forever</button>
        </div>
      `;
      card.querySelector('[data-restore]').addEventListener('click', async () => {
        const idx = state.data.trash.findIndex((t) => t.id === entry.id);
        if (idx >= 0) {
          const [restored] = state.data.trash.splice(idx, 1);
          delete restored.deletedAt;
          state.data.entries.push(restored);
          await persistVault();
          renderAll();
          showToast('Smruti restored!');
        }
      });
      card.querySelector('[data-purge]').addEventListener('click', async () => {
        if (!confirm('Permanently delete this smruti? This cannot be undone.')) return;
        state.data.trash = state.data.trash.filter((t) => t.id !== entry.id);
        await persistVault();
        renderAll();
        showToast('Permanently deleted.');
      });
      container.appendChild(card);
    });
  }

  function renderSidebarCollections() {
    ensureCollections();
    const pinnedEl = $('sidebar-pinned-list');
    const foldersEl = $('sidebar-folders-list');
    const tagsEl = $('sidebar-tags-list');
    if (!pinnedEl || !foldersEl || !tagsEl) return;

    // 1. Pinned section
    pinnedEl.innerHTML = '';
    if (!state.data.pinned.length) {
      pinnedEl.innerHTML = '<div class="sidebar-empty">Tap + to pin folders or tags</div>';
    } else {
      state.data.pinned.forEach((pin) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidebar-subitem';
        if (pin.type === 'folder') {
          const fo = getFolderById(pin.value);
          if (!fo) return;
          const cnt = state.data.entries.filter((e) => e.folderId === fo.id).length;
          btn.innerHTML = `<span class="folder-dot" style="background:${escapeHTML(fo.color)};"></span><span>${escapeHTML(fo.name)}</span><span class="sidebar-subcount">${cnt}</span>`;
          btn.addEventListener('click', () => {
            if ($('filter-folder')) $('filter-folder').value = fo.id;
            if ($('filter-tag')) $('filter-tag').value = '';
            switchView('all');
          });
        } else {
          const cnt = state.data.entries.filter((e) => (e.tags || []).includes(pin.value)).length;
          btn.innerHTML = `<span>🏷</span><span>${escapeHTML(pin.value)}</span><span class="sidebar-subcount">${cnt}</span>`;
          btn.addEventListener('click', () => {
            if ($('filter-folder')) $('filter-folder').value = '';
            if ($('filter-tag')) $('filter-tag').value = pin.value;
            switchView('all');
          });
        }
        pinnedEl.appendChild(btn);
      });
    }

    // 2. Colored folders section
    foldersEl.innerHTML = '';
    if (!state.data.folders.length) {
      foldersEl.innerHTML = '<div class="sidebar-empty">Tap + to create a folder</div>';
    } else {
      state.data.folders.forEach((fo) => {
        const cnt = state.data.entries.filter((e) => e.folderId === fo.id).length;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidebar-subitem';
        btn.innerHTML = `<span class="folder-dot" style="background:${escapeHTML(fo.color)};"></span><span>${escapeHTML(fo.name)}</span><span class="sidebar-subcount">${cnt}</span>`;
        btn.addEventListener('click', () => {
          if ($('filter-folder')) $('filter-folder').value = fo.id;
          if ($('filter-tag')) $('filter-tag').value = '';
          switchView('all');
        });
        foldersEl.appendChild(btn);
      });
    }

    // 3. Global cross-folder tags cloud
    const allTags = [...new Set(state.data.entries.flatMap((e) => e.tags || []))].sort();
    tagsEl.innerHTML = '';
    if (!allTags.length) {
      tagsEl.innerHTML = '<div class="sidebar-empty">No tags yet</div>';
    } else {
      allTags.slice(0, 18).forEach((tag) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'sidebar-tag-chip';
        chip.textContent = tag;
        chip.addEventListener('click', () => {
          if ($('filter-folder')) $('filter-folder').value = '';
          if ($('filter-tag')) $('filter-tag').value = tag;
          switchView('all');
        });
        tagsEl.appendChild(chip);
      });
    }

    // Update Starred, Trash & Mahima sidebar badges
    const starCnt = getCategoryEntries().filter((e) => isStarredEntry(e)).length;
    const bs = $('badge-starred');
    if (bs) { bs.textContent = String(starCnt); bs.classList.toggle('hidden', starCnt === 0); }
    const trashCnt = state.data.trash.length;
    const bt = $('badge-trash');
    if (bt) { bt.textContent = String(trashCnt); bt.classList.toggle('hidden', trashCnt === 0); }
    const mahimaCnt = (state.data.mahimaVachano || []).length;
    const bm = $('badge-mahima');
    if (bm) { bm.textContent = String(mahimaCnt); bm.classList.toggle('hidden', mahimaCnt === 0); }
  }

  const APP_VERSION = 'v56';
  let bannerSlideIdx = 0;
  let bannerAutoTimer = null;

  function renderDarshanBanner() {
    const wrap = $('darshan-banner-carousel');
    const imgEl = $('darshan-banner-img');
    const dotsEl = $('darshan-banner-dots');
    const prevBtn = $('darshan-banner-prev');
    const nextBtn = $('darshan-banner-next');
    if (!wrap || !imgEl) return;
    const list = state.data?.darshanBanners || [];
    const enabled = state.data?.settings?.showDarshanBanner !== false;
    if (!enabled || !list.length) {
      wrap.classList.add('hidden');
      if (bannerAutoTimer) { clearInterval(bannerAutoTimer); bannerAutoTimer = null; }
      return;
    }
    if (bannerSlideIdx >= list.length) bannerSlideIdx = 0;
    if (bannerSlideIdx < 0) bannerSlideIdx = list.length - 1;
    wrap.classList.remove('hidden');
    imgEl.src = list[bannerSlideIdx];
    const multi = list.length > 1;
    prevBtn?.classList.toggle('hidden', !multi);
    nextBtn?.classList.toggle('hidden', !multi);
    if (dotsEl) {
      dotsEl.classList.toggle('hidden', !multi);
      dotsEl.innerHTML = list
        .map((_, i) => `<button type="button" class="banner-dot${i === bannerSlideIdx ? ' active' : ''}" data-bdot="${i}" aria-label="Photo ${i + 1}"></button>`)
        .join('');
      dotsEl.querySelectorAll('.banner-dot').forEach((d) => {
        d.addEventListener('click', () => {
          bannerSlideIdx = Number(d.dataset.bdot);
          renderDarshanBanner();
        });
      });
    }
    if (multi && !bannerAutoTimer) {
      bannerAutoTimer = setInterval(() => {
        const cur = state.data?.darshanBanners || [];
        if (cur.length > 1 && state.currentView === 'today' && state.data?.settings?.showDarshanBanner !== false) {
          bannerSlideIdx = (bannerSlideIdx + 1) % cur.length;
          renderDarshanBanner();
        }
      }, 6000);
    }
  }

  function renderBannerSettings() {
    ensureCollections();
    const list = state.data.darshanBanners || [];
    const chk = $('setting-show-banner');
    if (chk) chk.checked = state.data.settings?.showDarshanBanner !== false;
    const lbl = $('banner-count-label');
    if (lbl) lbl.textContent = `${list.length} photo${list.length === 1 ? '' : 's'}`;
    const grid = $('banner-photos-preview');
    if (!grid) return;
    grid.innerHTML = '';
    list.forEach((src, i) => {
      const div = document.createElement('div');
      div.className = 'photo-edit-item';
      div.innerHTML = `<img src="${src}" alt="Banner ${i + 1}" /><button type="button" class="photo-remove-btn" title="Remove photo">✕</button>`;
      div.querySelector('img').addEventListener('click', () => openLightbox(list, i));
      div.querySelector('.photo-remove-btn').addEventListener('click', async () => {
        state.data.darshanBanners.splice(i, 1);
        bannerSlideIdx = 0;
        await persistVault();
        renderBannerSettings();
        renderDarshanBanner();
        showToast('Banner photo removed.');
      });
      grid.appendChild(div);
    });
  }
  const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function generateRecoveryKey() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
    return `SMRUTI-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
  }

  async function saveRecoveryBoxForPassword(password) {
    if (!state.vaultRecord || !password) return null;
    const recoveryKey = generateRecoveryKey();
    const normKey = recoveryKey.trim().toUpperCase().replace(/\s+/g, '');
    const wrap = await SmrutiCrypto.createVault({ pw: password, user: state.username || 'main' }, normKey, 'recovery');
    state.vaultRecord.recoveryBox = wrap.record;
    await SmrutiStorage.saveVaultRecord(state.vaultRecord, state.username);
    return recoveryKey;
  }

  function openRecoverySaveModal(recoveryKey) {
    const el = $('recovery-key-display');
    if (el) el.textContent = recoveryKey;
    $('recovery-save-modal')?.classList.remove('hidden');
  }

  function formatAutoStyledPlainText(rawText) {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const emojiHeadRe = /^(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?\s*)/u;
    let html = '';
    for (const rawLine of lines) {
      const t = rawLine.trim();
      if (!t) {
        html += '<div style="height:0.55rem;"></div>';
        continue;
      }
      if (/^-{3,}$/.test(t)) {
        html += '<hr class="viewer-auto-hr" />';
        continue;
      }
      if (t.startsWith('>')) {
        html += `<blockquote class="viewer-auto-quote">${escapeHTML(t.replace(/^>\s*/, ''))}</blockquote>`;
        continue;
      }
      if (emojiHeadRe.test(t) && t.length <= 72) {
        html += `<div class="viewer-auto-heading">${escapeHTML(t)}</div>`;
        continue;
      }
      html += `<div>${escapeHTML(rawLine)}</div>`;
    }
    return html;
  }

  function updateVersionAndSyncStatus() {
    let lastISO = state.data?.settings?.lastBackupOrSyncAt || '';
    if (!lastISO) {
      try { lastISO = localStorage.getItem('smruti_last_sync_at') || ''; } catch {}
    }
    const lastTxt = lastISO
      ? `Synced ${new Date(lastISO).toLocaleDateString()} ${new Date(lastISO).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'Not synced yet';
    const sv = $('sidebar-version-label');
    if (sv) sv.textContent = `${APP_VERSION} • ${lastISO ? new Date(lastISO).toLocaleDateString() : 'Local'}`;
    const setEl = $('settings-version-sync');
    if (setEl) setEl.innerHTML = `App <strong>${APP_VERSION}</strong> • ${escapeHTML(lastTxt)}`;
    const topSyncTime = $('top-sync-time');
    if (topSyncTime) {
      topSyncTime.textContent = lastISO
        ? new Date(lastISO).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        : 'Not synced';
    }

    // 7-day backup reminder banner
    const banner = $('backup-reminder-banner');
    if (!banner) return;
    const count = (state.data?.entries || []).length;
    const dismissed = sessionStorage.getItem('smruti_backup_reminder_dismissed') === '1';
    if (dismissed || count < 5) {
      banner.classList.add('hidden');
      return;
    }
    const ageMs = lastISO ? (Date.now() - new Date(lastISO).getTime()) : Infinity;
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    if (ageMs >= sevenDays) {
      const txtEl = $('backup-reminder-text');
      if (txtEl) {
        txtEl.textContent = lastISO
          ? `Last backup/sync was ${Math.floor(ageMs / (24 * 60 * 60 * 1000))} days ago — sync to Drive or download a backup to stay safe.`
          : 'You have smrutis saved locally — sync to Google Drive or download a backup so you never lose them.';
      }
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function renderAll() {
    updateBadges();
    updateProfileMenuUI();
    updateVersionAndSyncStatus();
    renderSidebarCollections();
    renderDarshanBanner();
    renderTodayView();
    if (state.currentView === 'settings') { populateExportYears(); renderBannerSettings(); }
    if (state.currentView === 'calendar') renderCalendarView();
    if (state.currentView === 'day-of-month') renderDayOfMonthView();
    if (state.currentView === 'all') renderAllListView();
    if (state.currentView === 'starred') renderStarredView();
    if (state.currentView === 'trash') renderTrashView();
    if (state.currentView === 'nodate') renderNoDateView();
    if (state.currentView === 'mahima') renderMahimaView();
    if (state.currentView === 'import') { populateLocationHelpers(); updateBatchLocationSubtitle(); }
    if (state.currentView === 'settings') populateExportYears();
  }

  function updateBackButtonUI() {
    const btn = $('btn-nav-back');
    if (!btn) return;
    btn.classList.toggle('hidden', !state.viewHistory || state.viewHistory.length === 0);
  }

  function goBack() {
    // 1. If any modal is open, close the topmost one first
    const openModals = Array.from(document.querySelectorAll('.modal:not(.hidden)'));
    if (openModals.length) {
      openModals[openModals.length - 1].classList.add('hidden');
      return;
    }
    // 2. Otherwise pop the previous view from viewHistory
    if (state.viewHistory && state.viewHistory.length > 0) {
      const prev = state.viewHistory.pop();
      state.photosOnly = Boolean(prev.photosOnly);
      if (prev.category) state.activeCategory = prev.category;
      switchView(prev.view || 'today', { fromBack: true });
      return;
    }
    updateBackButtonUI();
  }

  function switchView(viewName, { fromBack = false } = {}) {
    if (state.currentView === viewName && viewName !== 'all' && !fromBack) return;
    if (!fromBack && state.currentView && state.currentView !== viewName) {
      if (!Array.isArray(state.viewHistory)) state.viewHistory = [];
      state.viewHistory.push({
        view: state.currentView,
        category: state.activeCategory,
        photosOnly: Boolean(state.photosOnly),
      });
      if (state.viewHistory.length > 25) state.viewHistory.shift();
      try {
        history.pushState({ smrutiView: viewName }, '');
      } catch {}
    }
    if (viewName !== 'all') state.photosOnly = false;
    state.currentView = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = $(`view-${viewName}`);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === viewName);
    });
    updateBackButtonUI();
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Add / Edit Modal & Photos ----------
  function renderModalPhotos() {
    const wrap = $('entry-photos-preview');
    wrap.innerHTML = '';
    state.modalPhotos.forEach((dataUrl, idx) => {
      const div = document.createElement('div');
      div.className = 'photo-edit-item';
      div.innerHTML = `<img src="${dataUrl}" alt="Photo ${idx + 1}" /><button type="button" class="photo-remove-btn" title="Remove">✕</button>`;
      div.querySelector('.photo-remove-btn').addEventListener('click', () => {
        state.modalPhotos.splice(idx, 1);
        renderModalPhotos();
      });
      wrap.appendChild(div);
    });
  }

  const PRESET_LOCATIONS = ['Robbinsville', 'Ahmedabad', 'Sarangpur', 'Mumbai', 'London', 'Toronto', 'Mandir', 'Shibir'];

  function updateBatchLocationSubtitle() {
    const sub = $('batch-loc-subtitle');
    if (!sub) return;
    const batchIds = state.data.settings?.lastImportBatch || [];
    const batchCount = state.data.entries.filter((e) => batchIds.includes(e.id)).length;
    const emptyCount = state.data.entries.filter((e) => !(e.location || '').trim()).length;
    if (batchCount > 0) {
      sub.textContent = `Last uploaded batch: ${batchCount} smruti(s) • Missing location: ${emptyCount} total.`;
    } else {
      sub.textContent = `Missing location: ${emptyCount} smruti(s) (use "Apply to Empty Locations" for earlier imports).`;
    }
  }

  function populateLocationHelpers() {
    const used = [...new Set(state.data.entries.map((e) => (e.location || '').trim()).filter(Boolean))];
    const allLocs = [...new Set([...used, ...PRESET_LOCATIONS])];

    const dl = $('location-suggestions');
    if (dl) {
      dl.innerHTML = allLocs.map((l) => `<option value="${escapeHTML(l)}"></option>`).join('');
    }

    const ql = $('quick-locations');
    if (ql) {
      ql.innerHTML = '';
      allLocs.slice(0, 7).forEach((loc) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.textContent = `📍 ${loc}`;
        chip.addEventListener('click', () => {
          $('entry-location').value = loc;
        });
        ql.appendChild(chip);
      });
    }
  }

  function detectCurrentLocation() {
    const btn = $('btn-detect-location');
    if (!navigator.geolocation) {
      showToast('GPS location is not supported in this browser.');
      return;
    }
    btn.textContent = '⏳ Finding...';
    btn.disabled = true;

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        let label = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=12`
          );
          if (res.ok) {
            const data = await res.json();
            const a = data.address || {};
            const place = a.city || a.town || a.village || a.suburb || a.county;
            const region = a.state || a.country;
            if (place && region) label = `${place}, ${region}`;
            else if (place) label = place;
            else if (data.display_name) label = data.display_name.split(',').slice(0, 2).join(',').trim();
          }
        } catch {
          // Offline fallback keeps lat, lng
        }
        $('entry-location').value = label;
        btn.textContent = '📍 Use GPS';
        btn.disabled = false;
        showToast(`Location set to ${label}`);
      },
      (err) => {
        btn.textContent = '📍 Use GPS';
        btn.disabled = false;
        if (err.code === 1) showToast('Location permission denied — tap a quick chip or type it.');
        else showToast('Could not detect GPS location.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  // ---------- Clean Read-Only Viewer & Enhanced Lightbox ----------
  function openLightbox(photos, idx = 0) {
    const list = Array.isArray(photos) ? photos.filter(Boolean) : [];
    if (!list.length) return;
    state.lightboxPhotos = list;
    state.lightboxIdx = Math.max(0, Math.min(idx, list.length - 1));
    renderLightbox();
    $('lightbox').classList.remove('hidden');
  }

  function renderLightbox() {
    const list = state.lightboxPhotos;
    if (!list.length) return;
    if (state.lightboxIdx < 0) state.lightboxIdx = list.length - 1;
    if (state.lightboxIdx >= list.length) state.lightboxIdx = 0;
    $('lightbox-img').src = list[state.lightboxIdx];
    const multi = list.length > 1;
    $('lightbox-prev').classList.toggle('hidden', !multi);
    $('lightbox-next').classList.toggle('hidden', !multi);
    const cnt = $('lightbox-counter');
    cnt.classList.toggle('hidden', !multi);
    cnt.textContent = `${state.lightboxIdx + 1} / ${list.length}`;
  }

  function openViewModal(entry, { readOnly = false } = {}) {
    if (!entry) return;
    state.viewerEntry = entry;
    $('viewer-date').textContent = formatDisplayDate(entry.date);

    const agoEl = $('viewer-ago');
    const agoTxt = yearsAgoLabel(entry.date);
    if (agoTxt) { agoEl.textContent = agoTxt; agoEl.classList.remove('hidden'); }
    else { agoEl.classList.add('hidden'); }

    const starsEl = $('viewer-stars');
    if (isStarredEntry(entry)) { starsEl.textContent = '★ Special Labh'; starsEl.classList.remove('hidden'); }
    else { starsEl.classList.add('hidden'); }

    const vStarBtn = $('viewer-star-btn');
    if (vStarBtn) {
      vStarBtn.classList.toggle('active', Boolean(entry.starred));
      vStarBtn.textContent = entry.starred ? '★' : '☆';
      vStarBtn.classList.toggle('hidden', readOnly || !entry.id);
    }

    const showTitle = entry.title && entry.title.trim() !== (entry.body || '').trim();
    $('viewer-title').textContent = showTitle ? entry.title : '';
    $('viewer-title').classList.toggle('hidden', !showTitle);
    const vText = $('viewer-text');
    if (entry.bodyHtml) {
      vText.innerHTML = entry.bodyHtml;
    } else {
      vText.innerHTML = formatAutoStyledPlainText(entry.body || '');
    }

    const qEl = $('viewer-quote');
    if (entry.quote) { qEl.textContent = `“${entry.quote}”`; qEl.classList.remove('hidden'); }
    else { qEl.classList.add('hidden'); }

    const photosWrap = $('viewer-photos');
    photosWrap.innerHTML = '';
    const photos = entry.photos || [];
    photosWrap.classList.toggle('hidden', photos.length === 0);
    photos.forEach((src, idx) => {
      const img = document.createElement('img');
      img.src = src;
      img.alt = `Photo ${idx + 1}`;
      img.addEventListener('click', () => openLightbox(photos, idx));
      photosWrap.appendChild(img);
    });

    const videosWrap = $('viewer-videos');
    if (videosWrap) {
      videosWrap.innerHTML = '';
      const videos = entry.videos || [];
      videosWrap.classList.toggle('hidden', videos.length === 0);
      videos.forEach((v) => {
        const src = typeof v === 'string' ? v : v.dataUrl;
        if (!src) return;
        const vid = document.createElement('video');
        vid.src = src;
        vid.controls = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        videosWrap.appendChild(vid);
      });
    }

    const bottom = $('viewer-bottom-meta');
    bottom.innerHTML = '';
    const vFolder = getFolderById(entry.folderId);
    if (vFolder) {
      bottom.innerHTML += `<span class="folder-badge"><span class="folder-dot" style="background:${escapeHTML(vFolder.color)};"></span>${escapeHTML(vFolder.name)}</span>`;
    }
    if (entry.location) {
      bottom.innerHTML += `<span class="viewer-loc-pill">📍 ${escapeHTML(entry.location)}</span>`;
    }
    (entry.tags || entry.autoTags || []).forEach((t) => {
      bottom.innerHTML += `<span class="tag-pill">${escapeHTML(t)}</span>`;
    });
    bottom.classList.toggle('hidden', !vFolder && !entry.location && !(entry.tags?.length || entry.autoTags?.length));

    $('viewer-edit-btn').classList.toggle('hidden', readOnly || !entry.id);
    $('view-smruti-modal').classList.remove('hidden');
  }

  function populateModalFolderSelect(selectedId = '') {
    const sel = $('entry-folder');
    if (!sel) return;
    ensureCollections();
    sel.innerHTML = '<option value="">No Folder</option>' +
      state.data.folders.map((f) => `<option value="${escapeHTML(f.id)}">${escapeHTML(f.name)}</option>`).join('');
    sel.value = state.data.folders.some((f) => f.id === selectedId) ? selectedId : '';
  }

  function syncEditorPlainTextAndStats() {
    const editor = $('entry-editor');
    const hidden = $('entry-body');
    if (!editor || !hidden) return;
    const text = (editor.innerText || '').replace(/\u00A0/g, ' ').trim();
    hidden.value = text;
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const mins = Math.max(1, Math.ceil(words / 180));
    const wc = $('editor-word-count');
    if (wc) wc.textContent = `${words} word${words === 1 ? '' : 's'} • ~${mins} min read`;
  }

  function setModalStarUI(on) {
    $('entry-starred').value = on ? '1' : '0';
    const b = $('btn-modal-star');
    if (b) {
      b.classList.toggle('active', on);
      b.textContent = on ? '★' : '☆';
    }
  }

  function openNewModal(defaultDate = toTodayISO()) {
    const defaultCat = state.activeCategory === 'prasang' ? 'prasang' : 'smruti';
    $('modal-title').textContent = defaultCat === 'prasang' ? 'New MSM Prasang (નવો પ્રસંગ)' : 'New Smruti (નવી સ્મૃતિ)';
    $('entry-id').value = '';
    setEntryCategoryUI(defaultCat);
    $('entry-date').value = defaultDate;
    $('entry-location').value = '';
    $('entry-title').value = '';
    $('entry-body').value = '';
    $('entry-editor').innerHTML = '';
    $('entry-quote').value = '';
    $('entry-tags').value = '#લાભ';
    setModalStarUI(false);
    populateModalFolderSelect('');
    $('editor-autosave-status').classList.add('hidden');
    $('slash-menu').classList.add('hidden');
    state.modalPhotos = [];
    state.modalVideos = [];
    renderModalPhotos();
    renderModalVideos();
    const vStat = $('video-compress-status');
    if (vStat) vStat.textContent = 'Compressed to save Drive space';
    populateLocationHelpers();
    syncEditorPlainTextAndStats();
    $('btn-delete-entry').classList.add('hidden');
    $('smruti-modal').classList.remove('hidden');
  }

  function openEditModal(id) {
    const entry = state.data.entries.find((e) => e.id === id);
    if (!entry) return;
    const cat = getEntryCategory(entry);
    $('modal-title').textContent = cat === 'prasang' ? 'Edit MSM Prasang (પ્રસંગ સુધારો)' : 'Edit Smruti (સ્મૃતિ સુધારો)';
    $('entry-id').value = entry.id;
    setEntryCategoryUI(cat);
    $('entry-date').value = entry.date || '';
    $('entry-location').value = entry.location || '';
    $('entry-title').value = entry.title || '';
    $('entry-body').value = entry.body || '';
    const ed = $('entry-editor');
    if (entry.bodyHtml) ed.innerHTML = entry.bodyHtml;
    else ed.innerHTML = escapeHTML(entry.body || '').replace(/\n/g, '<br/>');
    $('entry-quote').value = entry.quote || '';
    $('entry-tags').value = (entry.tags || []).join(', ');
    setModalStarUI(Boolean(entry.starred));
    populateModalFolderSelect(entry.folderId || '');
    $('editor-autosave-status').classList.add('hidden');
    $('slash-menu').classList.add('hidden');
    state.modalPhotos = [...(entry.photos || [])];
    state.modalVideos = [...(entry.videos || [])];
    renderModalPhotos();
    renderModalVideos();
    const vStat = $('video-compress-status');
    if (vStat) vStat.textContent = 'Compressed to save Drive space';
    populateLocationHelpers();
    syncEditorPlainTextAndStats();
    const tsEl = $('editor-timestamps');
    if (tsEl) {
      const cStr = entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : '';
      const uStr = entry.updatedAt ? new Date(entry.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      tsEl.textContent = [cStr ? `Created ${cStr}` : '', uStr ? `Edited ${uStr}` : ''].filter(Boolean).join(' • ');
    }
    $('btn-delete-entry').classList.remove('hidden');
    $('smruti-modal').classList.remove('hidden');
  }

  function renderModalVideos() {
    const wrap = $('entry-videos-preview');
    if (!wrap) return;
    wrap.innerHTML = '';
    (state.modalVideos || []).forEach((v, idx) => {
      const src = typeof v === 'string' ? v : v.dataUrl;
      const sizeKB = typeof v === 'object' && v.sizeKB ? v.sizeKB : 0;
      const sizeTxt = sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : sizeKB ? `${sizeKB} KB` : 'Video';
      const div = document.createElement('div');
      div.className = 'video-edit-item';
      div.innerHTML = `
        <video src="${src}" controls playsinline preload="metadata"></video>
        <span class="video-size-pill">🎬 ${sizeTxt}</span>
        <button type="button" class="photo-remove-btn" title="Remove video">✕</button>
      `;
      div.querySelector('.photo-remove-btn').addEventListener('click', () => {
        state.modalVideos.splice(idx, 1);
        renderModalVideos();
      });
      wrap.appendChild(div);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  // Compress video client-side (~480p max 640px, ~450 kbps video + 48 kbps audio) for phone & iPad
  async function compressVideo(file, onProgress) {
    // Already very compact (< 1.8 MB) — keep crisp original directly!
    if (file.size <= 1.8 * 1024 * 1024) {
      const dataUrl = await blobToDataUrl(file);
      return { dataUrl, mime: file.type || 'video/mp4', name: file.name, sizeKB: Math.round(file.size / 1024) };
    }

    const canRecord = typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
    if (!canRecord) {
      const dataUrl = await blobToDataUrl(file);
      return { dataUrl, mime: file.type || 'video/mp4', name: file.name, sizeKB: Math.round(file.size / 1024) };
    }

    const objUrl = URL.createObjectURL(file);
    try {
      const vid = document.createElement('video');
      vid.src = objUrl;
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      await new Promise((resolve, reject) => {
        vid.onloadedmetadata = resolve;
        vid.onerror = () => reject(new Error('Could not read video file.'));
      });

      const maxDim = 640;
      let w = vid.videoWidth || 640;
      let h = vid.videoHeight || 360;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      // Keep even dimensions for hardware encoders
      w = Math.max(2, w - (w % 2));
      h = Math.max(2, h - (h % 2));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(24);

      // Try carrying original audio track when browser supports video.captureStream()
      try {
        const vStream = vid.captureStream ? vid.captureStream() : (vid.mozCaptureStream ? vid.mozCaptureStream() : null);
        if (vStream) {
          vStream.getAudioTracks().forEach((t) => stream.addTrack(t));
        }
      } catch {}

      const preferredTypes = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recOpts = { videoBitsPerSecond: 450000, audioBitsPerSecond: 48000 };
      if (mimeType) recOpts.mimeType = mimeType;

      const recorder = new MediaRecorder(stream, recOpts);
      const chunks = [];
      recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };

      const donePromise = new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      });

      const duration = Math.max(0.5, vid.duration || 1);
      recorder.start(250);
      await vid.play();

      let stopped = false;
      const drawLoop = () => {
        if (stopped || vid.ended || vid.paused) {
          if (!stopped) { stopped = true; recorder.stop(); }
          return;
        }
        ctx.drawImage(vid, 0, 0, w, h);
        if (onProgress) onProgress(Math.min(99, Math.round((vid.currentTime / duration) * 100)));
        requestAnimationFrame(drawLoop);
      };
      drawLoop();

      vid.onended = () => {
        if (!stopped) { stopped = true; recorder.stop(); }
      };

      const outBlob = await donePromise;
      const finalBlob = outBlob.size > 0 && outBlob.size < file.size ? outBlob : file;
      const dataUrl = await blobToDataUrl(finalBlob);
      return {
        dataUrl,
        mime: finalBlob.type || mimeType || 'video/mp4',
        name: file.name,
        sizeKB: Math.round(finalBlob.size / 1024),
      };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  // Compact JPEG compression (~800px, quality 0.62) so photos stay tiny in Google Drive
  function compressImage(file, maxDim = 800, quality = 0.62) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) { height = Math.round((height * maxDim) / width); width = maxDim; }
            else { width = Math.round((width * maxDim) / height); height = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function compressImageFromBlob(blob, maxDim = 800, quality = 0.62) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) { height = Math.round((height * maxDim) / width); width = maxDim; }
          else { width = Math.round((width * maxDim) / height); height = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
      img.src = url;
    });
  }

  // ---------- PDF / Text Extraction (+ Embedded Photo Extraction) ----------
  async function extractFromPDF(file) {
    if (!window.pdfjsLib) {
      throw new Error('PDF.js failed to load (you may be offline). You can paste the text directly below instead.');
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const pages = [];
    const photos = [];
    const photosByPage = {};
    const OPS = window.pdfjsLib.OPS || {};

    // Multiply two 2D PDF transform matrices [a, b, c, d, e, f]
    function mulMat(m1, m2) {
      return [
        m1[0] * m2[0] + m1[2] * m2[1],
        m1[1] * m2[0] + m1[3] * m2[1],
        m1[0] * m2[2] + m1[2] * m2[3],
        m1[1] * m2[2] + m1[3] * m2[3],
        m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
        m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
      ];
    }

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      let lastY = null;
      let lastEndX = null;
      let line = '';
      const positionedItems = []; // { y, text } sorted top-to-bottom later

      for (const item of content.items) {
        const x = item.transform[4];
        const y = Math.round(item.transform[5]);
        const fontSize = Math.max(8, Math.abs(item.transform[0] || item.height || 10));
        const width = item.width || 0;

        if (lastY !== null && Math.abs(y - lastY) > 2) {
          if (line.trim()) positionedItems.push({ y: lastY, text: line.trim() });
          line = '';
          lastEndX = null;
        } else if (lastEndX !== null && item.str && !item.str.startsWith(' ') && !line.endsWith(' ')) {
          if (x - lastEndX > fontSize * 0.22) {
            line += ' ';
          }
        }

        line += item.str;
        if (item.hasEOL) {
          if (line.trim()) positionedItems.push({ y, text: line.trim() });
          line = '';
          lastY = null;
          lastEndX = null;
        } else {
          lastY = y;
          lastEndX = x + width;
        }
      }
      if (line.trim()) positionedItems.push({ y: lastY ?? 0, text: line.trim() });

      // Track PDF graphics state stack (CTM) to place every photo at its EXACT vertical Y position
      try {
        const opList = await page.getOperatorList();
        const seenNames = new Set();
        const stack = [];
        let ctm = [1, 0, 0, 1, 0, 0];

        for (let k = 0; k < opList.fnArray.length; k++) {
          const fn = opList.fnArray[k];
          const args = opList.argsArray[k];
          if (fn === OPS.save) {
            stack.push(ctm.slice());
          } else if (fn === OPS.restore) {
            ctm = stack.length ? stack.pop() : [1, 0, 0, 1, 0, 0];
          } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
            ctm = mulMat(ctm, args);
          } else if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject) {
            const imgName = args[0];
            if (!imgName || seenNames.has(imgName)) continue;
            seenNames.add(imgName);
            const imgTopY = Math.round(ctm[5] + Math.max(0, ctm[3]));
            const imgObj = await new Promise((res) => {
              try {
                page.objs.get(imgName, (o) => res(o || null));
              } catch { res(null); }
            });
            if (!imgObj || !imgObj.width || !imgObj.height || imgObj.width < 60 || imgObj.height < 60) continue;
            const canvas = document.createElement('canvas');
            let { width, height } = imgObj;
            const maxDim = 800;
            if (width > maxDim || height > maxDim) {
              if (width >= height) { height = Math.round((height * maxDim) / width); width = maxDim; }
              else { width = Math.round((width * maxDim) / height); height = maxDim; }
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (imgObj.bitmap) {
              ctx.drawImage(imgObj.bitmap, 0, 0, width, height);
            } else if (imgObj.data) {
              const tmp = document.createElement('canvas');
              tmp.width = imgObj.width;
              tmp.height = imgObj.height;
              const tctx = tmp.getContext('2d');
              const idata = tctx.createImageData(imgObj.width, imgObj.height);
              const src = imgObj.data;
              if (src.length === imgObj.width * imgObj.height * 4) {
                idata.data.set(src);
              } else if (src.length === imgObj.width * imgObj.height * 3) {
                for (let p = 0, q = 0; p < src.length; p += 3, q += 4) {
                  idata.data[q] = src[p];
                  idata.data[q + 1] = src[p + 1];
                  idata.data[q + 2] = src[p + 2];
                  idata.data[q + 3] = 255;
                }
              } else { continue; }
              tctx.putImageData(idata, 0, 0);
              ctx.drawImage(tmp, 0, 0, width, height);
            } else { continue; }
            const idx = photos.length;
            photos.push(canvas.toDataURL('image/jpeg', 0.62));
            if (!photosByPage[i]) photosByPage[i] = [];
            photosByPage[i].push(idx);
            positionedItems.push({ y: imgTopY, text: `[[SMRUTI_IMG:${idx}]]` });
          }
        }
      } catch {
        // Ignore image extraction errors on tricky PDF encodings
      }

      // Sort ALL text lines & photos together strictly top-to-bottom (highest PDF Y first)
      positionedItems.sort((a, b) => b.y - a.y);
      const pageLines = positionedItems.map((it) => it.text);

      // Strip repeated running PDF headers/footers like "Satpurush in Robbinsville 82"
      const filteredPageLines = pageLines.filter((ln, li) => {
        if (li <= 1 || li >= pageLines.length - 2) {
          if (/^[A-Za-z\s\-–—]{4,45}\s+\d{1,4}$/.test(ln)) return false;
        }
        return true;
      });
      pages.push(filteredPageLines.join('\n'));
    }
    state.lastPdfPhotosByPage = photosByPage;
    return { text: pages.join('\n\n'), photos };
  }

  function runPreviewParser(text, photos = []) {
    state.extractedPhotos = photos || [];
    const defaultYear = Number($('import-default-year').value) || new Date().getFullYear();
    const manualPhotoMode = ($('import-photo-mode')?.value || 'exact') === 'manual';
    const parsed = SmrutiDateParser.parseText(text, defaultYear);
    state.importPreview = parsed.map((item) => {
      const dup = findDuplicateEntry(item);
      return {
        ...item,
        photos: manualPhotoMode
          ? []
          : (item.photoIndices || []).map((idx) => state.extractedPhotos[idx]).filter(Boolean),
        selected: !dup,
        duplicate: Boolean(dup),
        dupEntryId: dup?.id || '',
      };
    });
    renderImportPreview();
  }

  function renderImportPreview() {
    const wrap = $('import-preview-wrap');
    const tbody = $('import-preview-body');
    const items = state.importPreview;

    if (!items.length) {
      wrap.classList.add('hidden');
      showStatus('No text entries detected. Try adding dates like /21/02/23, 21/2, or 21 feb.');
      return;
    }

    $('preview-count').textContent = String(items.length);
    wrap.classList.remove('hidden');
    tbody.innerHTML = '';

    const datedCnt = items.filter((i) => i.confidence === 'full').length;
    const missingCount = items.filter((i) => i.confidence === 'assumed').length;
    const undatedCnt = items.filter((i) => i.confidence === 'none').length;
    const totalPhotos = items.reduce((s, i) => s + (i.photos?.length || 0), 0);
    const statsSub = $('preview-stats-sub');
    if (statsSub) {
      statsSub.textContent = `${datedCnt} dated • ${missingCount} missing year • ${undatedCnt} undated • ${totalPhotos} photo(s) attached`;
    }

    const banner = $('missing-year-banner');
    if (missingCount > 0) {
      $('missing-year-count').textContent = String(missingCount);
      $('apply-missing-year-input').value = $('import-default-year').value || String(new Date().getFullYear());
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }

    items.forEach((item, idx) => {
      const tr = document.createElement('tr');
      if (item.confidence === 'assumed') tr.className = 'row-missing-year';
      const matchBadge =
        item.confidence === 'full' ? '<span class="badge badge-full">Full date</span>' :
        item.confidence === 'assumed' ? '<span class="badge badge-assumed">Needs year</span>' :
        '<span class="badge badge-none">No date</span>';

      const statusBadge = item.duplicate
        ? `<span class="badge badge-dup">Duplicate?</span><div><button type="button" class="btn btn-secondary row-view-btn" data-cmp-idx="${idx}">⚖ Compare</button></div>`
        : '<span class="badge badge-full">New</span>';

      const showDistinctTitle = item.title && item.title.trim() !== item.body.trim() && !item.body.trim().startsWith(item.title.trim());
      const photoBadge = item.photos?.length ? `<span class="tag-pill">📷 ${item.photos.length} photo${item.photos.length > 1 ? 's' : ''}</span>` : '';
      const photoChipsHTML = (item.photos && item.photos.length)
        ? `<div class="preview-photos-row">${item.photos.map((src, pi) => `
            <div class="preview-photo-chip">
              <img src="${src}" alt="Photo ${pi + 1}" data-pp-row="${idx}" data-pp-idx="${pi}" />
              <div class="preview-photo-btns">
                ${idx > 0 ? `<button type="button" class="mini-move-btn" data-mv="up" data-mv-row="${idx}" data-mv-idx="${pi}" title="Move photo to previous date">↑</button>` : ''}
                ${idx < items.length - 1 ? `<button type="button" class="mini-move-btn" data-mv="down" data-mv-row="${idx}" data-mv-idx="${pi}" title="Move photo to next date">↓</button>` : ''}
                <button type="button" class="mini-move-btn del" data-mv="del" data-mv-row="${idx}" data-mv-idx="${pi}" title="Remove photo from this date">✕</button>
              </div>
            </div>`).join('')}</div>`
        : '';
      tr.innerHTML = `
        <td><input type="checkbox" ${item.selected && !item.duplicate ? 'checked' : ''} data-idx="${idx}" /></td>
        <td><input type="date" value="${item.date || ''}" data-date-idx="${idx}" /></td>
        <td>${matchBadge}${item.rawHeader ? `<div class="muted small">${escapeHTML(item.rawHeader)}</div>` : ''}${item.stars ? `<div class="small" style="color:#b85d19;">${'★'.repeat(item.stars)}</div>` : ''}</td>
        <td>${showDistinctTitle ? `<strong>${escapeHTML(item.title)}</strong><br/>` : ''}${escapeHTML(item.body.slice(0, 180))}${item.body.length > 180 ? '…' : ''}${photoChipsHTML}${((item.autoTags && item.autoTags.length) || photoBadge) ? `<div class="card-tags" style="margin-top:4px;">${photoBadge}${(item.autoTags || []).map((t) => `<span class="tag-pill">${escapeHTML(t)}</span>`).join('')}</div>` : ''}</td>
        <td>${statusBadge}<div><button type="button" class="btn btn-ghost row-view-btn" data-view-idx="${idx}">👁 View</button></div></td>
      `;
      tr.querySelectorAll('.preview-photo-chip img').forEach((img) => {
        img.addEventListener('click', () => openLightbox(item.photos, Number(img.dataset.ppIdx)));
      });
      tr.querySelectorAll('[data-cmp-idx]').forEach((btn) => {
        btn.addEventListener('click', () => openCompareDuplicateModal(Number(btn.dataset.cmpIdx)));
      });
      tr.querySelectorAll('[data-mv]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = Number(btn.dataset.mvRow);
          const pi = Number(btn.dataset.mvIdx);
          const dir = btn.dataset.mv;
          const [moved] = state.importPreview[r].photos.splice(pi, 1);
          if (dir === 'up' && r > 0) state.importPreview[r - 1].photos.push(moved);
          else if (dir === 'down' && r < state.importPreview.length - 1) state.importPreview[r + 1].photos.unshift(moved);
          renderImportPreview();
        });
      });
      tr.querySelector('input[type="checkbox"]').addEventListener('change', (e) => {
        state.importPreview[idx].selected = e.target.checked;
      });
      tr.querySelector('input[type="date"]').addEventListener('change', (e) => {
        state.importPreview[idx].date = e.target.value;
        state.importPreview[idx].confidence = e.target.value ? 'full' : 'none';
        state.importPreview[idx].duplicate = isDuplicateEntry(state.importPreview[idx]);
        renderImportPreview();
      });
      tr.querySelector('[data-view-idx]').addEventListener('click', () => {
        openViewModal(state.importPreview[idx], { readOnly: true });
      });
      if (item.duplicate) item.selected = false;
      tbody.appendChild(tr);
    });
  }

  function showStatus(msg) {
    const el = $('import-status');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  async function extractFromDOCX(file) {
    if (!window.JSZip) {
      throw new Error('DOCX reader (JSZip) failed to load. Check your internet connection or save the Word file as .txt.');
    }
    const buf = await file.arrayBuffer();
    const zip = await window.JSZip.loadAsync(buf);
    const docFile = zip.file('word/document.xml');
    if (!docFile) {
      throw new Error('This file is not a valid Word (.docx) document.');
    }

    // Build rId -> media path map from word/_rels/document.xml.rels
    const relMap = {};
    const relsFile = zip.file('word/_rels/document.xml.rels');
    if (relsFile) {
      const relsXml = new DOMParser().parseFromString(await relsFile.async('string'), 'application/xml');
      const rels = relsXml.getElementsByTagName('Relationship');
      for (let r = 0; r < rels.length; r++) {
        const id = rels[r].getAttribute('Id');
        const target = rels[r].getAttribute('Target') || '';
        if (id && /media\//i.test(target)) {
          relMap[id] = target.startsWith('word/') ? target : `word/${target.replace(/^\/+/, '')}`;
        }
      }
    }

    const xmlStr = await docFile.async('string');
    const xmlDoc = new DOMParser().parseFromString(xmlStr, 'application/xml');
    const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    let paragraphs = xmlDoc.getElementsByTagNameNS(W_NS, 'p');
    if (!paragraphs || paragraphs.length === 0) {
      paragraphs = xmlDoc.getElementsByTagName('w:p');
    }

    const lines = [];
    const photos = [];
    const mediaCache = {};

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      let line = '';
      const walker = xmlDoc.createTreeWalker(p, NodeFilter.SHOW_ELEMENT);
      let node;
      while ((node = walker.nextNode())) {
        const local = node.localName;
        if (local === 't') {
          line += node.textContent || '';
        } else if (local === 'tab') {
          line += ' ';
        } else if (local === 'br' || local === 'cr') {
          lines.push(line.trim());
          line = '';
        } else if (local === 'blip') {
          const rId = node.getAttribute('r:embed') || node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
          const mediaPath = rId ? relMap[rId] : null;
          if (mediaPath && zip.file(mediaPath)) {
            try {
              if (mediaCache[mediaPath] === undefined) {
                const imgBlob = await zip.file(mediaPath).async('blob');
                const compressed = await compressImageFromBlob(imgBlob, 800, 0.62);
                const idx = photos.length;
                photos.push(compressed);
                mediaCache[mediaPath] = idx;
              }
              if (line.trim()) { lines.push(line.trim()); line = ''; }
              lines.push(`[[SMRUTI_IMG:${mediaCache[mediaPath]}]]`);
            } catch {
              // Skip unreadable image formats
            }
          }
        }
      }
      lines.push(line.trim());
    }
    return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), photos };
  }

  async function handleImportFile(file) {
    if (!file) return;
    try {
      showStatus(`Reading "${file.name}" locally...`);
      const lower = file.name.toLowerCase();
      let text = '';
      let photos = [];

      // Detect .docx by extension OR ZIP ("PK") magic bytes so renamed files never show garbage
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      const isZip = head[0] === 0x50 && head[1] === 0x4b;

      if (lower.endsWith('.pdf')) {
        state.lastPdfFile = file;
        $('btn-run-ocr').classList.remove('hidden');
        $('btn-run-gemini-ocr').classList.remove('hidden');
        $('gemini-ocr-config').classList.remove('hidden');
        const res = await extractFromPDF(file);
        text = res.text;
        photos = res.photos;
      } else if (lower.endsWith('.docx') || isZip) {
        state.lastPdfFile = null;
        $('btn-run-ocr').classList.add('hidden');
        $('btn-run-gemini-ocr').classList.add('hidden');
        $('gemini-ocr-config').classList.add('hidden');
        const res = await extractFromDOCX(file);
        text = res.text;
        photos = res.photos;
      } else if (lower.endsWith('.doc')) {
        throw new Error('Old .doc format is binary. Open it in Word/Google Docs and save as .docx or .txt, then upload.');
      } else {
        state.lastPdfFile = null;
        $('btn-run-ocr').classList.add('hidden');
        $('btn-run-gemini-ocr').classList.add('hidden');
        $('gemini-ocr-config').classList.add('hidden');
        text = await file.text();
      }
      if (!text.trim() && !photos.length) {
        showStatus('No selectable text found. If this is a scanned PDF, please OCR it first or paste the text below.');
        return;
      }
      $('import-textarea').value = text.replace(/\[\[SMRUTI_IMG:\d+\]\]/g, '[📷 photo]');
      const photoNote = photos.length ? ` + ${photos.length} compressed photo(s)` : '';
      showStatus(`Extracted ${text.length.toLocaleString()} characters${photoNote} from "${file.name}". Review below.`);
      runPreviewParser(text, photos);
      if (state.importPreview.length === 1 && text.length > 600) {
        showStatus(`Extracted ${text.length.toLocaleString()} chars, but only 1 date header matched. Check the pasted text box above (or if this is a scanned/image PDF, OCR it or paste from Google Docs).`);
      }
    } catch (err) {
      showStatus(err.message || 'Could not read file.');
    }
  }

  // ---------- Smart AI OCR (Gemini Vision — near-100% Gujarati + English + Gujlish) ----------
  let cachedGeminiModel = null;
  const DEFAULT_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

  async function discoverGeminiFlashModels(apiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (!res.ok) return [];
      const data = await res.json();
      const models = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((n) => n.includes('gemini') && n.includes('flash') && !/tts|image|embedding|live|audio|thinking/i.test(n));
      // Prefer flash-lite / newest version first
      return models.sort((a, b) => {
        const score = (n) => (n.includes('flash-lite') ? 2 : 1);
        if (b.localeCompare(a) !== 0) return b.localeCompare(a);
        return score(b) - score(a);
      });
    } catch {
      return [];
    }
  }

  async function callGeminiApi(apiKey, payload) {
    const candidates = cachedGeminiModel
      ? [cachedGeminiModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== cachedGeminiModel)]
      : [...DEFAULT_GEMINI_MODELS];
    let lastRes = null;

    const tryModels = async (list) => {
      for (const model of list) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
        if (res.status === 404 || res.status === 503 || res.status === 429) {
          lastRes = res;
          continue;
        }
        if (res.ok) cachedGeminiModel = model;
        return res;
      }
      return null;
    };

    let res = await tryModels(candidates);
    if (res) return res;

    // Auto-discover active Flash models if defaults returned 404
    const discovered = (await discoverGeminiFlashModels(apiKey)).filter((m) => !candidates.includes(m));
    if (discovered.length) {
      res = await tryModels(discovered.slice(0, 4));
      if (res) return res;
    }
    return lastRes;
  }

  async function runPdfGeminiOCR() {
    const file = state.lastPdfFile;
    if (!file) return showStatus('First load a PDF file (upload or Fetch from Drive).');
    if (!window.pdfjsLib) return showStatus('PDF.js not loaded yet.');

    const apiKey = $('gemini-api-key').value.trim();
    if (!apiKey) {
      $('gemini-ocr-config').classList.remove('hidden');
      $('gemini-api-key').focus();
      return showStatus('Paste your free Gemini API key first (click "Get Free Key ↗" right below).');
    }

    // Save API key encrypted inside user's vault
    if (state.data.settings.geminiApiKey !== apiKey) {
      state.data.settings.geminiApiKey = apiKey;
      await persistVault();
    }

    state.ocrStopFlag = false;
    const progWrap = $('ocr-progress-wrap');
    const progFill = $('ocr-progress-fill');
    const progLabel = $('ocr-progress-label');
    progWrap.classList.remove('hidden');
    $('btn-run-gemini-ocr').classList.add('hidden');
    $('btn-run-ocr').classList.add('hidden');
    $('btn-stop-ocr').classList.remove('hidden');

    const OCR_PROMPT = [
      'Transcribe ALL text from this diary page image accurately and verbatim.',
      '- Keep Gujarati script (ગુજરાતી) in exact Unicode Gujarati — DO NOT translate.',
      '- Keep English and Gujlish words exactly as written.',
      '- Keep every date header (e.g., /21/02/2023, Saturday, July 8, 2023, 21/2, 21 feb), stars (*, **, ***), and headings on their own lines.',
      '- Omit running page numbers/footers like "Page 1 of 55".',
      '- Output ONLY the transcribed text, with no extra commentary or markdown fences.',
    ].join('\n');

    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      const total = pdf.numPages;
      const ocrPages = [];
      const preservedPhotos = state.extractedPhotos || [];

      for (let p = 1; p <= total; p++) {
        if (state.ocrStopFlag) break;
        progLabel.textContent = `✨ Gemini AI OCR — Page ${p} / ${total}...`;
        progFill.style.width = `${Math.round(((p - 1) / total) * 100)}%`;

        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const base64Img = canvas.toDataURL('image/jpeg', 0.80).split(',')[1];

        let pageText = '';
        let attempts = 0;
        while (attempts < 3) {
          attempts++;
          const res = await callGeminiApi(apiKey, {
            contents: [{
              parts: [
                { text: OCR_PROMPT },
                { inline_data: { mime_type: 'image/jpeg', data: base64Img } },
              ],
            }],
          });
          if (!res) {
            throw new Error('No available Gemini Flash model found for this API key.');
          }
          if (res.status === 429 && attempts < 3) {
            progLabel.textContent = `Rate limit pause — retrying page ${p} / ${total}...`;
            await new Promise((r) => setTimeout(r, 4000));
            continue;
          }
          if (!res.ok) {
            const errTxt = await res.text().catch(() => '');
            throw new Error(`Gemini API error (${res.status}). Check your API key. ${errTxt.slice(0, 120)}`);
          }
          const json = await res.json();
          pageText = (json.candidates?.[0]?.content?.parts || [])
            .map((part) => part.text || '')
            .join('')
            .trim();
          break;
        }

        const pageLines = [];
        if (pageText) pageLines.push(pageText);
        const pagePhotoIdxs = (state.lastPdfPhotosByPage && state.lastPdfPhotosByPage[p]) || [];
        pagePhotoIdxs.forEach((idx) => pageLines.push(`[[SMRUTI_IMG:${idx}]]`));
        if (pageLines.length) ocrPages.push(pageLines.join('\n'));
        progFill.style.width = `${Math.round((p / total) * 100)}%`;
      }

      const combined = ocrPages.join('\n\n');
      $('import-textarea').value = combined.replace(/\[\[SMRUTI_IMG:\d+\]\]/g, '[📷 photo]');
      const photoNote = preservedPhotos.length ? ` + ${preservedPhotos.length} photo(s)` : '';
      showStatus(
        `${state.ocrStopFlag ? 'Stopped early — ' : ''}✨ Gemini AI OCR read ${ocrPages.length}/${total} page(s)${photoNote}! Review below.`
      );
      runPreviewParser(combined, preservedPhotos);
    } catch (err) {
      showStatus(err.message || 'Smart AI OCR failed.');
    } finally {
      $('btn-stop-ocr').classList.add('hidden');
      $('btn-run-gemini-ocr').classList.remove('hidden');
      $('btn-run-ocr').classList.remove('hidden');
      progWrap.classList.add('hidden');
    }
  }

  // ---------- Built-in Gujarati + English OCR (Tesseract.js, 100% local in browser) ----------
  function loadTesseractScript() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error('Could not load OCR engine (check internet connection).'));
      document.head.appendChild(s);
    });
  }

  async function runPdfGujaratiOCR() {
    const file = state.lastPdfFile;
    if (!file) return showStatus('First load a PDF file (upload or Fetch from Drive).');
    if (!window.pdfjsLib) return showStatus('PDF.js not loaded yet.');

    state.ocrStopFlag = false;
    const progWrap = $('ocr-progress-wrap');
    const progFill = $('ocr-progress-fill');
    const progLabel = $('ocr-progress-label');
    progWrap.classList.remove('hidden');
    $('btn-run-ocr').classList.add('hidden');
    $('btn-stop-ocr').classList.remove('hidden');

    try {
      progLabel.textContent = 'Loading Gujarati + English OCR engine (one-time download)...';
      const Tesseract = await loadTesseractScript();

      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      const total = pdf.numPages;

      const worker = await Tesseract.createWorker('guj+eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            progLabel.textContent = `${progLabel.dataset.pagePrefix || ''} ${Math.round(m.progress * 100)}%`;
          }
        },
      });

      const ocrPages = [];
      const preservedPhotos = state.extractedPhotos || [];

      for (let p = 1; p <= total; p++) {
        if (state.ocrStopFlag) break;
        progLabel.dataset.pagePrefix = `OCR Page ${p} / ${total} —`;
        progLabel.textContent = `Rendering Page ${p} / ${total}...`;
        progFill.style.width = `${Math.round(((p - 1) / total) * 100)}%`;

        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

        const { data } = await worker.recognize(canvas);
        const pageLines = [];
        const pageText = (data.text || '').trim();
        if (pageText) pageLines.push(pageText);
        // Re-attach every extracted photo from this exact PDF page so dates & photos stay matched
        const pagePhotoIdxs = (state.lastPdfPhotosByPage && state.lastPdfPhotosByPage[p]) || [];
        pagePhotoIdxs.forEach((idx) => pageLines.push(`[[SMRUTI_IMG:${idx}]]`));
        if (pageLines.length) ocrPages.push(pageLines.join('\n'));
        progFill.style.width = `${Math.round((p / total) * 100)}%`;
      }

      await worker.terminate();
      const combined = ocrPages.join('\n\n');
      $('import-textarea').value = combined.replace(/\[\[SMRUTI_IMG:\d+\]\]/g, '[📷 photo]');
      const photoNote = preservedPhotos.length ? ` + ${preservedPhotos.length} photo(s)` : '';
      showStatus(
        `${state.ocrStopFlag ? 'Stopped early — ' : ''}OCR read ${ocrPages.length}/${total} page(s) in Gujarati + English${photoNote}! Review below.`
      );
      runPreviewParser(combined, preservedPhotos);
    } catch (err) {
      showStatus(err.message || 'OCR failed.');
    } finally {
      $('btn-stop-ocr').classList.add('hidden');
      $('btn-run-ocr').classList.remove('hidden');
      progWrap.classList.add('hidden');
    }
  }

  // ---------- Import Directly from Google Drive / Docs Link ----------
  function extractDriveFileId(url) {
    const s = String(url || '').trim();
    const patterns = [
      /\/document\/d\/([a-zA-Z0-9_-]+)/,
      /\/file\/d\/([a-zA-Z0-9_-]+)/,
      /[?&]id=([a-zA-Z0-9_-]+)/,
    ];
    for (const re of patterns) {
      const m = s.match(re);
      if (m) return { id: m[1], isGoogleDoc: s.includes('/document/d/') };
    }
    return null;
  }

  function isDriveTokenValid() {
    return Boolean(state.driveToken && (!state.driveTokenExpiresAt || Date.now() < state.driveTokenExpiresAt - 60000));
  }

  function markDriveToken(resp, hasReadonly = true) {
    state.driveToken = resp.access_token;
    state.driveTokenExpiresAt = Date.now() + ((Number(resp.expires_in) || 3500) * 1000);
    if (hasReadonly) state.driveHasReadonly = true;
  }

  function handleDriveAuthExpired() {
    state.driveToken = null;
    state.driveTokenExpiresAt = 0;
    updateDriveUI('error', 'Drive session expired — tap 🔄 Sync');
  }

  function ensureDriveToken(needReadonly = false) {
    return new Promise((resolve, reject) => {
      if (isDriveTokenValid() && (!needReadonly || state.driveHasReadonly)) {
        return resolve(state.driveToken);
      }
      if (!window.google?.accounts?.oauth2) {
        return reject(new Error('Google Sign-In script not loaded. Check your internet connection.'));
      }
      const clientId = $('drive-client-id')?.value.trim() || state.data.settings?.driveClientId || DEFAULT_DRIVE_CLIENT_ID;
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file',
        login_hint: state.userEmail || undefined,
        callback: (resp) => {
          if (resp.error) return reject(new Error(`Google auth failed: ${resp.error}`));
          markDriveToken(resp, true);
          updateDriveUI('synced', 'Connected to Google Drive');
          resolve(resp.access_token);
        },
      });
      client.requestAccessToken({ prompt: needReadonly && state.driveToken ? 'consent' : '' });
    });
  }

  async function importFromDriveLink() {
    const url = $('import-drive-link').value.trim();
    const parsed = extractDriveFileId(url);
    if (!parsed) {
      return showStatus('Paste a valid Google Drive file or Google Doc sharing link.');
    }
    try {
      showStatus('Connecting to Google Drive (read access)...');
      const token = await ensureDriveToken(true);
      let blob;
      let filename;
      const exportGoogleDoc = async (docId, baseName = 'google-doc') => {
        // 1. Try .docx first (preserves formatting + embedded photos)
        let res = await fetch(
          `https://www.googleapis.com/drive/v3/files/${docId}/export?mimeType=application/vnd.openxmlformats-officedocument.wordprocessingml.document&supportsAllDrives=true`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          return { blob: await res.blob(), filename: `${baseName}.docx` };
        }
        const firstErrTxt = await res.text().catch(() => '');
        // 2. Fallback to text/plain if .docx hit Google's 10MB export size limit
        if (res.status === 403 && /exportSizeLimitExceeded|too large|size limit/i.test(firstErrTxt)) {
          showStatus('Google Doc is large (>10MB for .docx export) — exporting clean Unicode text instead...');
          res = await fetch(
            `https://www.googleapis.com/drive/v3/files/${docId}/export?mimeType=text/plain&supportsAllDrives=true`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (res.ok) {
            return { blob: await res.blob(), filename: `${baseName}.txt` };
          }
        }
        let reason = '';
        try { reason = JSON.parse(firstErrTxt)?.error?.message || ''; } catch { reason = firstErrTxt.slice(0, 120); }
        throw new Error(`Could not fetch Google Doc (${res.status})${reason ? `: ${reason}` : '. Make sure you have access or reconnect Drive.'}`);
      };

      if (parsed.isGoogleDoc) {
        showStatus('Exporting Google Doc as .docx (preserving Gujarati text & photos)...');
        const out = await exportGoogleDoc(parsed.id, 'google-doc');
        blob = out.blob;
        filename = out.filename;
      } else {
        const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${parsed.id}?fields=name,mimeType&supportsAllDrives=true`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const meta = metaRes.ok ? await metaRes.json() : { name: 'drive-file.pdf', mimeType: '' };
        if (meta.mimeType === 'application/vnd.google-apps.document') {
          showStatus('Exporting Google Doc as .docx (preserving Gujarati text & photos)...');
          const out = await exportGoogleDoc(parsed.id, meta.name || 'google-doc');
          blob = out.blob;
          filename = out.filename;
        } else {
          const res = await fetch(`https://www.googleapis.com/drive/v3/files/${parsed.id}?alt=media&supportsAllDrives=true`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) {
            const errTxt = await res.text().catch(() => '');
            let reason = '';
            try { reason = JSON.parse(errTxt)?.error?.message || ''; } catch { reason = errTxt.slice(0, 120); }
            throw new Error(`Could not download Drive file (${res.status})${reason ? `: ${reason}` : '. Make sure the link is shared with your Google account.'}`);
          }
          blob = await res.blob();
          filename = meta.name || 'drive-file';
        }
      }
      const file = new File([blob], filename, { type: blob.type });
      await handleImportFile(file);
    } catch (err) {
      showStatus(err.message || 'Could not import from Google Drive link.');
    }
  }

  async function addPhotoFromDriveLink() {
    const url = prompt('Paste a Google Drive photo link:');
    if (!url) return;
    const parsed = extractDriveFileId(url);
    if (!parsed) return showToast('Invalid Google Drive photo link.');
    try {
      const token = await ensureDriveToken(true);
      showToast('Fetching & compressing photo from Drive...');
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${parsed.id}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Drive photo download failed (${res.status})`);
      const blob = await res.blob();
      const compressed = await compressImageFromBlob(blob, 800, 0.62);
      state.modalPhotos.push(compressed);
      renderModalPhotos();
      showToast('Photo added (compressed for Drive storage)!');
    } catch (err) {
      showToast(err.message || 'Could not load photo from Drive.');
    }
  }

  // ---------- Sample Data ----------
  async function loadSampleSmrutis() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const prevM = now.getMonth() === 0 ? 12 : now.getMonth();
    const prevMY = now.getMonth() === 0 ? y - 1 : y;

    const samples = [
      {
        id: generateId(),
        date: `${y - 1}-${m}-${d}`,
        title: '1 Year Ago — Morning Darshan Labh',
        body: 'Had peaceful darshan and received heartfelt blessings during morning aarti. Everything felt calm and bright.',
        quote: 'Keep faith steady and serve with a smiling heart.',
        location: 'Mandir',
        tags: ['#લાભ', '#દર્શન'],
        photos: [],
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: generateId(),
        date: `${y - 2}-${m}-${d}`,
        title: '2 Years Ago — Evening Katha',
        body: 'Special labh during evening satsang. Remembered how everyone felt energized after the katha.',
        quote: '',
        location: 'Satsang Hall',
        tags: ['#ઉપદેશ', '#કૃપા'],
        photos: [],
        createdAt: new Date(Date.now() - 172800000).toISOString(),
      },
      {
        id: generateId(),
        date: `${prevMY}-${String(prevM).padStart(2, '0')}-${d}`,
        title: `Last Month on the ${ordinal(now.getDate())}`,
        body: 'Brief blessing and prasad received. Writing it down so I can revisit every month on this same date.',
        quote: '',
        location: 'Ahmedabad',
        tags: ['#પ્રસંગ', '#લાભ'],
        photos: [],
        createdAt: new Date().toISOString(),
      },
      {
        id: generateId(),
        date: '2023-02-21',
        title: '21 Feb 2023 — Special Shibir Smruti',
        body: 'Imported example from /21/02/23 note. Memorable guidance given during the question-answer session.',
        quote: 'Simplicity and gratitude bring lasting peace.',
        location: 'Shibir',
        tags: ['#ઉપદેશ', '#ઉત્સવ'],
        photos: [],
        createdAt: new Date().toISOString(),
      },
    ];

    state.data.entries.push(...samples);
    await persistVault();
    renderAll();
    showToast('Loaded 4 sample smrutis! Check Yearly & Monthly memories.');
  }

  // ---------- Backup Export / Restore ----------
  async function exportEncryptedBackup() {
    if (!state.vaultRecord) return;
    const blob = new Blob([JSON.stringify(state.vaultRecord, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `smruti-vault-backup-${toTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    if (state.data?.settings) {
      state.data.settings.lastBackupOrSyncAt = new Date().toISOString();
      await persistVault();
      updateVersionAndSyncStatus();
    }
    showToast('Encrypted backup downloaded.');
  }

  async function restoreBackupFile(file) {
    try {
      const text = await file.text();
      const rec = JSON.parse(text);
      if (!rec.salt || !rec.iv || !rec.ciphertext) {
        throw new Error('Invalid backup file format.');
      }
      await SmrutiStorage.saveVaultRecord(rec, state.username);
      state.vaultRecord = rec;
      lockVault('Backup restored! Enter its password to unlock.');
    } catch (err) {
      showToast(err.message || 'Could not restore backup.');
    }
  }

  // ---------- Event Wiring ----------
  function bindEvents() {
    // Activity listeners for auto-lock
    ['click', 'keydown', 'mousemove', 'touchstart'].forEach((evt) => {
      document.addEventListener(evt, resetIdleTimer, { passive: true });
    });

    // Offline / Online auto-sync listeners
    window.addEventListener('offline', () => {
      if (state.cryptoKey) {
        updateDriveUI('offline', 'Offline — saves locally');
        showToast('You are offline. Changes are saved safely on this device.');
      }
    });
    window.addEventListener('online', async () => {
      if (!state.cryptoKey) return;
      if (hasPendingSync() && state.data.settings?.driveAutoSync) {
        if (isDriveTokenValid()) {
          showToast('Back online — syncing saved changes to Google Drive…');
          await drivePushVault({ silent: false });
        } else {
          updateDriveUI('error', 'Back online — tap 🔄 Sync to upload');
          showToast('Back online! Tap 🔄 Sync to upload your offline changes.');
        }
      } else if (isDriveTokenValid()) {
        updateDriveUI('synced', 'Connected to Google Drive');
      }
    });

    // Auth mode switch tabs
    $('tab-signin').addEventListener('click', () => showAuthMode('signin'));
    $('tab-signup').addEventListener('click', () => showAuthMode('signup'));

    // Toggle Google Email requirement & button label based on "Connect my Google Drive automatically"
    const syncEmailRequirement = () => {
      const needEmail = $('setup-auto-drive').checked;
      $('setup-email').required = needEmail;
      $('setup-email-opt').classList.toggle('hidden', needEmail);
      const submitBtn = $('setup-form').querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.textContent = needEmail ? 'Create Account & Connect Drive' : 'Create Account';
      }
    };
    $('setup-auto-drive').addEventListener('change', syncEmailRequirement);
    syncEmailRequirement();

    // Create New User Account (username + email + password + auto-connect Drive)
    $('setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = SmrutiStorage.normUser($('setup-username').value);
      const email = $('setup-email').value.trim();
      const pw = $('setup-password').value;
      const cf = $('setup-confirm').value;
      const hint = $('setup-hint').value.trim();
      const autoDrive = $('setup-auto-drive').checked;
      const errEl = $('setup-error');

      if (!username || username.length < 2) {
        errEl.textContent = 'Username must be at least 2 letters or numbers.';
        errEl.classList.remove('hidden');
        return;
      }
      if (autoDrive && (!email || !email.includes('@'))) {
        errEl.textContent = 'Enter a valid Google email address (or uncheck Google Drive auto-connect).';
        errEl.classList.remove('hidden');
        return;
      }
      if (pw.length < 4) {
        errEl.textContent = 'Password must be at least 4 characters.';
        errEl.classList.remove('hidden');
        return;
      }
      if (pw !== cf) {
        errEl.textContent = 'Passwords do not match.';
        errEl.classList.remove('hidden');
        return;
      }
      errEl.classList.add('hidden');
      const initialData = {
        entries: [],
        settings: {
          autoLockMinutes: 5,
          stayUnlockedOnRefresh: true,
          username,
          userEmail: email,
          driveClientId: DEFAULT_DRIVE_CLIENT_ID,
          driveAutoSync: autoDrive,
        },
      };
      const { key, saltB64, record } = await SmrutiCrypto.createVault(initialData, pw, hint);
      state.username = username;
      state.userEmail = email;
      await SmrutiStorage.saveVaultRecord(record, username);
      SmrutiStorage.saveDirectoryEntry({ username, email, hint });
      state.cryptoKey = key;
      state.saltB64 = saltB64;
      state.vaultRecord = record;
      state.data = initialData;
      saveSessionUnlock(pw);
      const newRecoveryKey = await saveRecoveryBoxForPassword(pw);
      await onVaultUnlocked();
      showToast(`Welcome, ${username}! Account created.`);
      if (newRecoveryKey) openRecoverySaveModal(newRecoveryKey);

      // Automatically connect their Google Drive using their email hint
      if (autoDrive && window.google?.accounts?.oauth2) {
        driveAutoConnect(email, { pushAfter: true });
      }
    });

    // Sign In Existing User (username + password + auto-connect Drive if email matches)
    $('unlock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = SmrutiStorage.normUser($('unlock-username').value);
      const pw = $('unlock-password').value;
      const errEl = $('unlock-error');
      errEl.classList.add('hidden');

      try {
        const rec = await SmrutiStorage.getVaultRecord(username);
        if (!rec) {
          errEl.textContent = username
            ? `No local vault found for "${username}". Click "Create Account" or "☁️ Restore from Google Drive".`
            : 'No local vault found. Click "Create Account" or "☁️ Restore from Google Drive".';
          errEl.classList.remove('hidden');
          return;
        }
        const res = await SmrutiCrypto.unlockVault(rec, pw);
        state.vaultRecord = rec;
        state.cryptoKey = res.key;
        state.saltB64 = res.saltB64;
        state.iterations = res.iterations;
        state.data = res.data;
        if (!state.data.entries) state.data.entries = [];
        if (!state.data.settings) state.data.settings = { autoLockMinutes: 5 };

        state.username = username || state.data.settings.username || '';
        const dirEntry = state.username ? SmrutiStorage.findDirectoryEntry(state.username) : null;
        state.userEmail = state.data.settings.userEmail || dirEntry?.email || '';
        if (state.username) {
          state.data.settings.username = state.username;
          SmrutiStorage.saveDirectoryEntry({ username: state.username, email: state.userEmail, hint: rec.hint || '' });
        }
        state.data.settings.stayUnlockedOnRefresh = $('unlock-remember').checked;
        saveSessionUnlock(pw);
        onVaultUnlocked();

        // Automatically connect Google Drive when username matches a known Google email
        if (state.userEmail && !state.driveToken && window.google?.accounts?.oauth2) {
          driveAutoConnect(state.userEmail, { pushAfter: false });
        }
      } catch {
        errEl.textContent = 'Incorrect password. Please try again.';
        errEl.classList.remove('hidden');
      }
    });

    // Reset Vault
    $('reset-vault-btn').addEventListener('click', async () => {
      const targetUser = SmrutiStorage.normUser($('unlock-username').value) || state.username;
      if (!confirm('Reset vault? This permanently deletes local encrypted data for this user. Make sure you have a backup!')) return;
      await SmrutiStorage.clearVault(targetUser);
      state.vaultRecord = null;
      state.username = '';
      showAuthForm();
      showToast('Vault cleared.');
    });

    // Restore backup buttons
    const triggerRestore = () => $('restore-file-input').click();
    $('setup-restore-btn').addEventListener('click', triggerRestore);
    $('unlock-restore-btn').addEventListener('click', triggerRestore);
    $('btn-import-backup').addEventListener('click', triggerRestore);
    $('setup-drive-restore-btn').addEventListener('click', driveConnectAndPullFromSetup);
    $('unlock-drive-restore-btn').addEventListener('click', driveConnectAndPullFromSetup);
    $('restore-file-input').addEventListener('change', (e) => {
      if (e.target.files[0]) restoreBackupFile(e.target.files[0]);
      e.target.value = '';
    });

    // Darshan Banner Carousel controls (Today & Settings)
    $('darshan-banner-prev')?.addEventListener('click', () => { bannerSlideIdx--; renderDarshanBanner(); });
    $('darshan-banner-next')?.addEventListener('click', () => { bannerSlideIdx++; renderDarshanBanner(); });
    $('setting-show-banner')?.addEventListener('change', async (e) => {
      ensureCollections();
      state.data.settings.showDarshanBanner = e.target.checked;
      await persistVault();
      renderDarshanBanner();
    });
    $('btn-add-banner-photos')?.addEventListener('click', () => $('banner-photos-input')?.click());
    $('banner-photos-input')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      ensureCollections();
      let added = 0;
      for (const f of files) {
        try {
          const dataUrl = await compressImage(f, 1280, 0.72);
          state.data.darshanBanners.push(dataUrl);
          added++;
        } catch {}
      }
      e.target.value = '';
      if (added) {
        await persistVault();
        renderBannerSettings();
        renderDarshanBanner();
        showToast(`Added ${added} Darshan Banner photo(s)!`);
      }
    });

    // Back button & browser/phone Back gesture support
    $('btn-nav-back')?.addEventListener('click', goBack);
    window.addEventListener('popstate', () => {
      if (!$('auth-screen')?.classList.contains('hidden')) return;
      goBack();
    });

    // Navigation
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.photosOnly = false;
        switchView(btn.dataset.view);
      });
    });

    // 3-Way Section Switcher: All / Smruti / MSM Prasang
    document.querySelectorAll('#cat-switcher .cat-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.dataset.cat || 'smruti';
        renderAll();
      });
    });

    // Profile Picture Dropdown Switcher (Desktop sidebar + Mobile topbar)
    const profileMenu = $('profile-menu');
    const toggleProfileMenu = (e) => {
      e.stopPropagation();
      if (!profileMenu) return;
      const isHidden = profileMenu.classList.contains('hidden');
      if (isHidden) {
        const rect = e.currentTarget.getBoundingClientRect();
        profileMenu.style.top = `${Math.round(rect.bottom + 6)}px`;
        profileMenu.style.left = `${Math.max(10, Math.min(Math.round(rect.left), window.innerWidth - 270))}px`;
      }
      profileMenu.classList.toggle('hidden', !isHidden);
      $('btn-sidebar-profile')?.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
      $('btn-mobile-profile')?.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    };
    $('btn-sidebar-profile')?.addEventListener('click', toggleProfileMenu);
    $('btn-mobile-profile')?.addEventListener('click', toggleProfileMenu);
    document.addEventListener('click', (e) => {
      if (profileMenu && !profileMenu.classList.contains('hidden') && !e.target.closest('#profile-menu') && !e.target.closest('#btn-sidebar-profile') && !e.target.closest('#btn-mobile-profile')) {
        profileMenu.classList.add('hidden');
        $('btn-sidebar-profile')?.setAttribute('aria-expanded', 'false');
        $('btn-mobile-profile')?.setAttribute('aria-expanded', 'false');
      }
    });
    document.querySelectorAll('#profile-menu .profile-menu-item').forEach((item) => {
      item.addEventListener('click', () => {
        const target = item.dataset.profileTarget;
        profileMenu?.classList.add('hidden');
        $('btn-sidebar-profile')?.setAttribute('aria-expanded', 'false');
        $('btn-mobile-profile')?.setAttribute('aria-expanded', 'false');
        if (target === 'mahima') {
          switchView('mahima');
          return;
        }
        state.activeCategory = target || 'smruti';
        state.photosOnly = false;
        if (state.currentView === 'today') {
          renderAll();
        } else {
          switchView('today');
        }
      });
    });

    // 7-Day Backup Reminder & Recovery Key Controls
    $('btn-reminder-dismiss')?.addEventListener('click', () => {
      try { sessionStorage.setItem('smruti_backup_reminder_dismissed', '1'); } catch {}
      $('backup-reminder-banner')?.classList.add('hidden');
    });
    $('btn-reminder-sync')?.addEventListener('click', () => {
      if (state.driveToken) driveSmartSync();
      else switchView('settings');
    });
    $('btn-generate-recovery')?.addEventListener('click', async () => {
      let pw = null;
      try { pw = sessionStorage.getItem('smruti_session_pw'); } catch {}
      if (!pw) pw = prompt('Confirm your current vault password to generate a Recovery Key:');
      if (!pw) return;
      try {
        await SmrutiCrypto.unlockVault(state.vaultRecord, pw);
        const key = await saveRecoveryBoxForPassword(pw);
        if (key) {
          openRecoverySaveModal(key);
          const msg = $('recovery-status-msg');
          if (msg) {
            msg.textContent = '✅ Recovery Key generated & saved encrypted inside your vault!';
            msg.classList.remove('hidden');
          }
        }
      } catch {
        showToast('Incorrect password — could not generate Recovery Key.');
      }
    });
    $('btn-copy-recovery')?.addEventListener('click', async () => {
      const k = $('recovery-key-display')?.textContent?.trim() || '';
      if (!k) return;
      try {
        await navigator.clipboard.writeText(k);
        showToast('Recovery Key copied! Store it safely.');
      } catch {
        showToast('Select and copy the key manually.');
      }
    });
    $('btn-download-recovery')?.addEventListener('click', () => {
      const k = $('recovery-key-display')?.textContent?.trim() || '';
      if (!k) return;
      const blob = new Blob(
        [`Smruti Planner — Password Recovery Key\n\nAccount: ${state.username || 'main'}\nKey: ${k}\n\nKeep this file private. Use it under "Forgot Password?" on Sign In to reset your password without losing any smrutis.\n`],
        { type: 'text/plain' }
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `smruti-recovery-key-${state.username || 'vault'}.txt`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('Recovery Key downloaded (.txt).');
    });
    $('btn-forgot-password')?.addEventListener('click', () => {
      $('forgot-pw-error')?.classList.add('hidden');
      $('forgot-pw-modal')?.classList.remove('hidden');
    });
    $('forgot-pw-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('forgot-pw-error');
      const rawKey = ($('forgot-recovery-key')?.value || '').trim().toUpperCase().replace(/\s+/g, '');
      const newPw = $('forgot-new-pw')?.value || '';
      const cfPw = $('forgot-confirm-pw')?.value || '';
      if (newPw.length < 4) {
        errEl.textContent = 'New password must be at least 4 characters.';
        errEl.classList.remove('hidden');
        return;
      }
      if (newPw !== cfPw) {
        errEl.textContent = 'New passwords do not match.';
        errEl.classList.remove('hidden');
        return;
      }
      try {
        const username = SmrutiStorage.normUser($('unlock-username')?.value || '');
        const rec = await SmrutiStorage.getVaultRecord(username);
        if (!rec || !rec.recoveryBox) {
          errEl.textContent = 'No Recovery Key found on this vault yet. Sign in and generate one under Settings → Recovery Key.';
          errEl.classList.remove('hidden');
          return;
        }
        const wrap = await SmrutiCrypto.unlockVault(rec.recoveryBox, rawKey);
        const oldPw = wrap.data?.pw;
        if (!oldPw) throw new Error('Invalid recovery box');
        const dec = await SmrutiCrypto.unlockVault(rec, oldPw);
        const { key, saltB64, record: freshRec } = await SmrutiCrypto.createVault(dec.data, newPw, rec.hint || '');
        state.username = username;
        state.cryptoKey = key;
        state.saltB64 = saltB64;
        state.vaultRecord = freshRec;
        state.data = dec.data;
        await SmrutiStorage.saveVaultRecord(freshRec, username);
        const rotatedKey = await saveRecoveryBoxForPassword(newPw);
        saveSessionUnlock(newPw);
        $('forgot-pw-modal')?.classList.add('hidden');
        await onVaultUnlocked();
        showToast('Password reset successfully! Your smrutis are intact.');
        if (rotatedKey) openRecoverySaveModal(rotatedKey);
      } catch {
        errEl.textContent = 'Invalid Recovery Key for this account. Please double-check and try again.';
        errEl.classList.remove('hidden');
      }
    });

    // Compare duplicate modal buttons
    $('btn-compare-skip')?.addEventListener('click', () => {
      const idx = state.compareDupIdx;
      if (idx !== undefined && state.importPreview?.[idx]) {
        state.importPreview[idx].selected = false;
        renderImportPreview();
      }
      $('compare-dup-modal')?.classList.add('hidden');
      showToast('Marked to skip duplicate.');
    });
    $('btn-compare-keep')?.addEventListener('click', () => {
      const idx = state.compareDupIdx;
      if (idx !== undefined && state.importPreview?.[idx]) {
        state.importPreview[idx].selected = true;
        renderImportPreview();
      }
      $('compare-dup-modal')?.classList.add('hidden');
      showToast('Marked to keep both entries.');
    });

    // Redirect cleanly to Mahima bulk importer when user chooses Mahima in PDF Import dropdown
    $('import-category')?.addEventListener('change', (e) => {
      if (e.target.value === 'mahima') {
        e.target.value = 'smruti';
        switchView('mahima');
        $('mahima-bulk-file')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showToast('Upload your .docx / .txt or paste bulleted Mahima Vachano here!');
      }
    });

    // Bulk Upload / Paste Mahima Vachano (.docx / .txt / bullet points)
    $('btn-mahima-bulk-file')?.addEventListener('click', () => $('mahima-bulk-file')?.click());
    $('mahima-bulk-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        let extracted = '';
        if (file.name.toLowerCase().endsWith('.docx')) {
          if (!window.JSZip) {
            showToast('Word reader not loaded yet — try pasting text.');
            return;
          }
          const buf = await file.arrayBuffer();
          const zip = await window.JSZip.loadAsync(buf);
          const xmlFile = zip.file('word/document.xml');
          if (!xmlFile) throw new Error('Invalid .docx file.');
          const xmlText = await xmlFile.async('string');
          const parser = new DOMParser();
          const doc = parser.parseFromString(xmlText, 'application/xml');
          const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
          extracted = paragraphs
            .map((p) => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('').trim())
            .filter(Boolean)
            .join('\n');
        } else {
          extracted = await file.text();
        }
        $('mahima-bulk-text').value = extracted;
        const parsed = parseMahimaBullets(extracted);
        state.mahimaBulkPreview = parsed.map((text) => ({ text, selected: true }));
        renderMahimaBulkPreview();
        showToast(`Found ${parsed.length} Mahima Vachan(s)! Review and click Save Selected.`);
      } catch (err) {
        showToast(`Could not read file: ${err.message || err}`);
      }
      e.target.value = '';
    });
    $('btn-mahima-bulk-parse')?.addEventListener('click', () => {
      const raw = $('mahima-bulk-text')?.value || '';
      const parsed = parseMahimaBullets(raw);
      if (!parsed.length) return showToast('Paste bulleted Mahima Vachano or upload a .docx / .txt file first.');
      state.mahimaBulkPreview = parsed.map((text) => ({ text, selected: true }));
      renderMahimaBulkPreview();
      showToast(`Found ${parsed.length} Mahima Vachan(s)!`);
    });
    $('btn-mahima-bulk-clear')?.addEventListener('click', () => {
      state.mahimaBulkPreview = [];
      renderMahimaBulkPreview();
    });
    $('btn-mahima-bulk-save')?.addEventListener('click', async () => {
      ensureCollections();
      const chosen = (state.mahimaBulkPreview || []).filter((x) => x.selected);
      if (!chosen.length) return showToast('Select at least one vachan to save.');
      const defaultSource = ($('mahima-bulk-source')?.value || '').trim();
      const now = new Date().toISOString();
      chosen.reverse().forEach((item) => {
        state.data.mahimaVachano.unshift({
          id: generateId(),
          text: item.text,
          source: defaultSource,
          createdAt: now,
        });
      });
      await persistVault();
      state.mahimaBulkPreview = [];
      $('mahima-bulk-text').value = '';
      renderMahimaBulkPreview();
      renderAll();
      showToast(`Saved ${chosen.length} Mahima Vachan(s) individually!`);
    });

    // Section toggle inside Add/Edit modal
    document.querySelectorAll('#entry-cat-toggle .cat-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setEntryCategoryUI(btn.dataset.cat);
        const isEdit = Boolean($('entry-id')?.value);
        const cat = btn.dataset.cat === 'prasang' ? 'prasang' : 'smruti';
        $('modal-title').textContent = isEdit
          ? (cat === 'prasang' ? 'Edit MSM Prasang (પ્રસંગ સુધારો)' : 'Edit Smruti (સ્મૃતિ સુધારો)')
          : (cat === 'prasang' ? 'New MSM Prasang (નવો પ્રસંગ)' : 'New Smruti (નવી સ્મૃતિ)');
      });
    });

    // Mahima Vachano controls
    $('setting-show-mahima')?.addEventListener('change', async (e) => {
      state.data.settings.showMahimaOnOpen = e.target.checked;
      await persistVault();
      showToast(e.target.checked ? 'Mahima Vachan will appear on every open.' : 'Startup Mahima Vachan popup paused.');
    });
    $('btn-mahima-preview')?.addEventListener('click', () => {
      if (!openRandomMahimaPopup({ force: true })) showToast('Add a Mahima Vachan first!');
    });
    $('btn-mahima-next')?.addEventListener('click', () => {
      const curId = $('mahima-modal')?.dataset.currentId || '';
      const next = pickRandomMahima(curId);
      if (next) showMahimaPopup(next);
    });
    $('btn-mahima-manage')?.addEventListener('click', () => {
      $('mahima-modal').classList.add('hidden');
      switchView('mahima');
    });
    $('btn-mahima-cancel')?.addEventListener('click', () => {
      $('mahima-edit-id').value = '';
      $('mahima-text-input').value = '';
      $('mahima-source-input').value = '';
      $('mahima-form-title').textContent = '➕ Add New Mahima Vachan';
      $('btn-mahima-save').textContent = 'Save Vachan';
      $('btn-mahima-cancel').classList.add('hidden');
    });
    $('mahima-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      ensureCollections();
      const text = $('mahima-text-input').value.trim();
      const source = $('mahima-source-input').value.trim();
      const editId = $('mahima-edit-id').value;
      if (!text) return;
      if (editId) {
        const idx = state.data.mahimaVachano.findIndex((x) => x.id === editId);
        if (idx >= 0) {
          state.data.mahimaVachano[idx] = { ...state.data.mahimaVachano[idx], text, source, updatedAt: new Date().toISOString() };
        }
      } else {
        state.data.mahimaVachano.unshift({ id: generateId(), text, source, createdAt: new Date().toISOString() });
      }
      await persistVault();
      $('mahima-edit-id').value = '';
      $('mahima-text-input').value = '';
      $('mahima-source-input').value = '';
      $('mahima-form-title').textContent = '➕ Add New Mahima Vachan';
      $('btn-mahima-save').textContent = 'Save Vachan';
      $('btn-mahima-cancel').classList.add('hidden');
      renderAll();
      showToast(editId ? 'Mahima Vachan updated!' : 'Mahima Vachan saved!');
    });

    // Topbar & Lock
    $('btn-lock').addEventListener('click', () => { clearDeviceRemember(); lockVault('Vault locked.'); });
    $('btn-mobile-lock').addEventListener('click', () => { clearDeviceRemember(); lockVault('Vault locked.'); });
    $('btn-new-smruti').addEventListener('click', () => openNewModal());
    $('btn-mobile-new').addEventListener('click', () => openNewModal());
    $('btn-load-demo').addEventListener('click', loadSampleSmrutis);

    $('btn-random').addEventListener('click', () => {
      if (!state.data.entries.length) return showToast('Add a smruti first!');
      const pick = state.data.entries[Math.floor(Math.random() * state.data.entries.length)];
      openViewModal(pick);
    });

    // Reader Viewer Modal & Lightbox controls
    $('viewer-edit-btn').addEventListener('click', () => {
      const entry = state.viewerEntry;
      $('view-smruti-modal').classList.add('hidden');
      if (entry?.id) openEditModal(entry.id);
    });
    $('viewer-copy-btn').addEventListener('click', async () => {
      const e = state.viewerEntry;
      if (!e) return;
      const txt = [
        formatDisplayDate(e.date),
        e.title || '',
        e.body || '',
        e.quote ? `“${e.quote}”` : '',
        e.location ? `📍 ${e.location}` : '',
        (e.tags || e.autoTags || []).join(' '),
      ].filter(Boolean).join('\n');
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Smruti copied!');
      } catch {
        showToast('Could not copy to clipboard.');
      }
    });
    $('lightbox-prev').addEventListener('click', () => { state.lightboxIdx--; renderLightbox(); });
    $('lightbox-next').addEventListener('click', () => { state.lightboxIdx++; renderLightbox(); });
    document.addEventListener('keydown', (e) => {
      if ($('lightbox').classList.contains('hidden')) return;
      if (e.key === 'ArrowRight') { state.lightboxIdx++; renderLightbox(); }
      else if (e.key === 'ArrowLeft') { state.lightboxIdx--; renderLightbox(); }
      else if (e.key === 'Escape') { $('lightbox').classList.add('hidden'); }
    });

    // Theme toggle (Day / Evening Darshan)
    $('btn-theme').addEventListener('click', () => {
      applyTheme(!document.body.classList.contains('theme-dark'));
    });

    // Hero spotlight controls
    $('hero-prev').addEventListener('click', () => { state.heroIdx--; renderHeroSpotlight(); });
    $('hero-next').addEventListener('click', () => { state.heroIdx++; renderHeroSpotlight(); });
    $('hero-open-btn').addEventListener('click', () => {
      const item = state.heroList[state.heroIdx];
      if (item) openViewModal(item.entry);
    });
    $('hero-story-btn').addEventListener('click', () => openStoryMode(state.heroList));

    // Story mode controls
    $('btn-story-mode').addEventListener('click', () => openStoryMode());
    $('story-prev').addEventListener('click', () => { state.storyIdx--; renderStorySlide(); });
    $('story-next').addEventListener('click', () => { state.storyIdx++; renderStorySlide(); });
    $('story-edit-btn').addEventListener('click', () => {
      const item = state.storyList[state.storyIdx];
      $('story-modal').classList.add('hidden');
      if (item) openEditModal(item.entry.id);
    });

    // Keyboard navigation for Story mode
    document.addEventListener('keydown', (e) => {
      if ($('story-modal').classList.contains('hidden')) return;
      if (e.key === 'ArrowRight') { state.storyIdx++; renderStorySlide(); }
      else if (e.key === 'ArrowLeft') { state.storyIdx--; renderStorySlide(); }
      else if (e.key === 'Escape') { $('story-modal').classList.add('hidden'); }
    });

    // Swipe gestures for mobile in Story Mode
    let touchStartX = 0;
    const storyCard = $('story-card');
    storyCard.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    storyCard.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].screenX - touchStartX;
      if (Math.abs(dx) > 45) {
        if (dx < 0) state.storyIdx++;
        else state.storyIdx--;
        renderStorySlide();
      }
    }, { passive: true });

    // Daily Darshan modal buttons
    $('darshan-story-btn').addEventListener('click', () => {
      $('darshan-modal').classList.add('hidden');
      openStoryMode(state.heroList);
    });
    $('darshan-open-btn').addEventListener('click', () => {
      const item = state.heroList[0];
      $('darshan-modal').classList.add('hidden');
      if (item) openViewModal(item.entry);
    });

    // Today quick filter chips
    document.querySelectorAll('#today-filter-chips .filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.todayFilter = chip.dataset.filter;
        document.querySelectorAll('#today-filter-chips .filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        renderTodayView();
      });
    });

    // Search
    $('global-search').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      if (state.currentView === 'calendar' || state.currentView === 'import' || state.currentView === 'settings') {
        switchView('all');
      } else {
        renderAll();
      }
    });

    // Calendar controls
    $('cal-prev').addEventListener('click', () => {
      state.calMonth--;
      if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
      renderCalendarView();
    });
    $('cal-next').addEventListener('click', () => {
      state.calMonth++;
      if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
      renderCalendarView();
    });
    $('cal-today').addEventListener('click', () => {
      const now = new Date();
      state.calYear = now.getFullYear();
      state.calMonth = now.getMonth();
      state.calSelectedISO = toTodayISO();
      renderCalendarView();
    });

    // All list filters
    ['filter-folder', 'filter-year', 'filter-tag', 'filter-location', 'sort-order'].forEach((id) => {
      $(id)?.addEventListener('change', renderAllListView);
    });

    // Global ⌘K / Ctrl+K quick search shortcut
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        $('global-search')?.focus();
        $('global-search')?.select();
      }
    });

    // Colored Folders Modal
    let pickedFolderColor = '#c26d1f';
    $('btn-new-folder').addEventListener('click', () => {
      $('folder-name-input').value = '';
      $('folder-modal').classList.remove('hidden');
      setTimeout(() => $('folder-name-input').focus(), 40);
    });
    document.querySelectorAll('.folder-swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        pickedFolderColor = sw.dataset.fcolor;
        document.querySelectorAll('.folder-swatch').forEach((x) => x.classList.remove('active'));
        sw.classList.add('active');
      });
    });
    $('folder-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('folder-name-input').value.trim();
      if (!name) return;
      ensureCollections();
      const newFolder = { id: 'fld_' + Date.now().toString(36), name, color: pickedFolderColor };
      state.data.folders.push(newFolder);
      await persistVault();
      $('folder-modal').classList.add('hidden');
      populateModalFolderSelect(newFolder.id);
      renderAll();
      showToast(`Folder "${name}" created!`);
    });

    // Pin Picker Modal (Folders & Global Tags)
    $('btn-add-pin').addEventListener('click', () => {
      ensureCollections();
      const wrap = $('pin-picker-list');
      wrap.innerHTML = '';
      const allTags = [...new Set(state.data.entries.flatMap((e) => e.tags || []))].sort();
      const candidates = [
        ...state.data.folders.map((f) => ({ type: 'folder', value: f.id, label: f.name, color: f.color })),
        ...allTags.map((t) => ({ type: 'tag', value: t, label: t, color: '' })),
      ];
      if (!candidates.length) {
        wrap.innerHTML = '<div class="empty-state">Create a folder or add tags first, then pin them here!</div>';
      } else {
        candidates.forEach((c) => {
          const isPinned = state.data.pinned.some((p) => p.type === c.type && p.value === c.value);
          const row = document.createElement('div');
          row.className = 'pin-option-row';
          row.innerHTML = `
            <span style="display:flex;align-items:center;gap:0.45rem;">
              ${c.type === 'folder' ? `<span class="folder-dot" style="background:${escapeHTML(c.color)};"></span>` : '<span>🏷</span>'}
              <strong>${escapeHTML(c.label)}</strong>
            </span>
            <button type="button" class="btn ${isPinned ? 'btn-secondary' : 'btn-ghost'} btn-sm">${isPinned ? '📌 Pinned' : 'Pin'}</button>
          `;
          row.querySelector('button').addEventListener('click', async () => {
            const idx = state.data.pinned.findIndex((p) => p.type === c.type && p.value === c.value);
            if (idx >= 0) state.data.pinned.splice(idx, 1);
            else state.data.pinned.push({ type: c.type, value: c.value });
            await persistVault();
            renderSidebarCollections();
            const nowPinned = idx < 0;
            const b = row.querySelector('button');
            b.className = `btn ${nowPinned ? 'btn-secondary' : 'btn-ghost'} btn-sm`;
            b.textContent = nowPinned ? '📌 Pinned' : 'Pin';
          });
          wrap.appendChild(row);
        });
      }
      $('pin-modal').classList.remove('hidden');
    });

    // Trash Bin empty button
    $('btn-empty-trash').addEventListener('click', async () => {
      ensureCollections();
      if (!state.data.trash.length) return showToast('Trash is already empty.');
      if (!confirm(`Permanently delete all ${state.data.trash.length} item(s) in Trash?`)) return;
      state.data.trash = [];
      await persistVault();
      renderAll();
      showToast('Trash emptied.');
    });

    // Modal & Viewer star toggles
    $('btn-modal-star').addEventListener('click', () => {
      setModalStarUI($('entry-starred').value !== '1');
    });
    $('viewer-star-btn').addEventListener('click', async () => {
      const e = state.viewerEntry;
      if (!e?.id) return;
      e.starred = !e.starred;
      $('viewer-star-btn').classList.toggle('active', e.starred);
      $('viewer-star-btn').textContent = e.starred ? '★' : '☆';
      await persistVault();
      renderAll();
      showToast(e.starred ? 'Added to Starred!' : 'Removed from Starred.');
    });

    // Rich Editor: / Slash Command Menu, Formatting Toolbar, Text Color Dots, Word Count & Auto-Save
    const editor = $('entry-editor');
    const slashMenu = $('slash-menu');
    let autoSaveTimer = null;

    function applySlashCommand(cmd) {
      editor.focus();
      // Remove trailing "/" if user opened menu by typing slash
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        const node = range.startContainer;
        if (node.nodeType === 3 && node.textContent.endsWith('/') && range.startOffset === node.textContent.length) {
          node.textContent = node.textContent.slice(0, -1);
          range.setStart(node, node.textContent.length);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      if (cmd === 'h1') document.execCommand('formatBlock', false, 'H1');
      else if (cmd === 'h2') document.execCommand('formatBlock', false, 'H2');
      else if (cmd === 'h3') document.execCommand('formatBlock', false, 'H3');
      else if (cmd === 'p') document.execCommand('formatBlock', false, 'P');
      else if (cmd === 'undo') document.execCommand('undo');
      else if (cmd === 'redo') document.execCommand('redo');
      else if (cmd === 'bold') document.execCommand('bold');
      else if (cmd === 'italic') document.execCommand('italic');
      else if (cmd === 'underline') document.execCommand('underline');
      else if (cmd === 'strike') document.execCommand('strikeThrough');
      else if (cmd === 'alignLeft') document.execCommand('justifyLeft');
      else if (cmd === 'alignCenter') document.execCommand('justifyCenter');
      else if (cmd === 'alignRight') document.execCommand('justifyRight');
      else if (cmd === 'ul') document.execCommand('insertUnorderedList');
      else if (cmd === 'ol') document.execCommand('insertOrderedList');
      else if (cmd === 'quote') document.execCommand('formatBlock', false, 'BLOCKQUOTE');
      else if (cmd === 'hr') document.execCommand('insertHorizontalRule');
      else if (cmd === 'todo') document.execCommand('insertHTML', false, '<div>☐ </div>');
      else if (cmd === 'toggle') {
        document.execCommand('insertHTML', false, '<details open><summary>Section Title</summary><div>Write details here...</div></details><p><br></p>');
      } else if (cmd === 'toggleH1') {
        document.execCommand('insertHTML', false, '<details open><summary style="font-size:1.25rem;font-weight:700;">Heading 1</summary><div>Content inside heading...</div></details><p><br></p>');
      } else if (cmd === 'toggleH2') {
        document.execCommand('insertHTML', false, '<details open><summary style="font-size:1.08rem;font-weight:700;">Heading 2</summary><div>Content inside heading...</div></details><p><br></p>');
      } else if (cmd === 'callout') {
        document.execCommand('insertHTML', false, '<div class="smruti-callout"><span>💡</span><div>Highlight text here...</div></div><p><br></p>');
      } else if (cmd === 'code') {
        document.execCommand('insertHTML', false, '<pre class="smruti-code">code snippet...</pre><p><br></p>');
      } else if (cmd === 'table') {
        document.execCommand('insertHTML', false, '<table class="smruti-table"><tr><th>Heading 1</th><th>Heading 2</th></tr><tr><td>Item</td><td>Details</td></tr><tr><td>Item</td><td>Details</td></tr></table><p><br></p>');
      } else if (cmd === 'date') {
        document.execCommand('insertText', false, formatDisplayDate(toTodayISO()) + ' ');
      } else if (cmd === 'timestamp') {
        const nowStr = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        document.execCommand('insertText', false, `${formatDisplayDate(toTodayISO())} · ${nowStr} `);
      } else if (cmd === 'bgPurple') {
        document.execCommand('hiliteColor', false, '#e9d5ff');
      } else if (cmd === 'bgPink') {
        document.execCommand('hiliteColor', false, '#fbcfe8');
      } else if (cmd === 'bgRed') {
        document.execCommand('hiliteColor', false, '#fecaca');
      }
      slashMenu.classList.add('hidden');
      syncEditorPlainTextAndStats();
    }

    editor.addEventListener('input', () => {
      syncEditorPlainTextAndStats();
      // Detect "/" typed at end of current text node
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const node = sel.getRangeAt(0).startContainer;
        const txt = node.nodeType === 3 ? node.textContent.slice(0, sel.getRangeAt(0).startOffset) : '';
        if (txt === '/' || /\s\/$/.test(txt)) {
          slashMenu.classList.remove('hidden');
        } else {
          slashMenu.classList.add('hidden');
        }
      }
      // Auto-save for existing entries after 1.5s of idle typing
      const activeId = $('entry-id').value;
      if (activeId) {
        clearTimeout(autoSaveTimer);
        $('editor-autosave-status').textContent = 'Saving…';
        $('editor-autosave-status').classList.remove('hidden');
        autoSaveTimer = setTimeout(async () => {
          const entry = state.data.entries.find((x) => x.id === activeId);
          if (!entry) return;
          syncEditorPlainTextAndStats();
          entry.body = $('entry-body').value.trim() || entry.body;
          entry.bodyHtml = editor.innerHTML;
          entry.title = $('entry-title').value.trim();
          entry.folderId = $('entry-folder').value || '';
          entry.starred = $('entry-starred').value === '1';
          entry.updatedAt = new Date().toISOString();
          await persistVault();
          $('editor-autosave-status').textContent = 'Saved ✓';
        }, 1500);
      }
    });

    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !slashMenu.classList.contains('hidden')) {
        e.preventDefault();
        slashMenu.classList.add('hidden');
      }
    });

    $('btn-open-slash').addEventListener('click', () => {
      slashMenu.classList.toggle('hidden');
      editor.focus();
    });
    document.querySelectorAll('#slash-menu .slash-item').forEach((btn) => {
      btn.addEventListener('click', () => applySlashCommand(btn.dataset.slash));
    });
    document.querySelectorAll('.editor-toolbar [data-fmt]').forEach((btn) => {
      btn.addEventListener('click', () => applySlashCommand(btn.dataset.fmt));
    });
    document.querySelectorAll('.editor-toolbar [data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editor.focus();
        const col = btn.dataset.color;
        if (col === 'clear') document.execCommand('removeFormat');
        else document.execCommand('foreColor', false, col);
        syncEditorPlainTextAndStats();
      });
    });
    document.querySelectorAll('.editor-toolbar [data-bg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editor.focus();
        document.execCommand('hiliteColor', false, btn.dataset.bg);
        syncEditorPlainTextAndStats();
      });
    });
    $('editor-font-size')?.addEventListener('change', (e) => {
      editor.focus();
      document.execCommand('fontSize', false, e.target.value);
      syncEditorPlainTextAndStats();
    });

    // Bulk select & delete in All Smrutis
    $('btn-bulk-toggle').addEventListener('click', () => {
      state.bulkMode = !state.bulkMode;
      state.bulkSelected.clear();
      $('bulk-action-bar').classList.toggle('hidden', !state.bulkMode);
      $('btn-bulk-toggle').textContent = state.bulkMode ? 'Cancel Select' : '☑️ Select';
      renderAllListView();
    });
    $('btn-bulk-cancel').addEventListener('click', () => {
      state.bulkMode = false;
      state.bulkSelected.clear();
      $('bulk-action-bar').classList.add('hidden');
      $('btn-bulk-toggle').textContent = '☑️ Select';
      renderAllListView();
    });
    $('btn-bulk-select-all').addEventListener('click', () => {
      const shownIds = [...document.querySelectorAll('#all-list .smruti-card')].length;
      const fy = $('filter-year').value;
      const ft = $('filter-tag').value;
      const fl = $('filter-location').value;
      const q = state.searchQuery;
      const list = getCategoryEntries().filter((e) => {
        if (!matchesSearch(e, q)) return false;
        if (fy && String(parseISO(e.date)?.y || '') !== fy) return false;
        if (ft && !(e.tags || []).includes(ft)) return false;
        if (fl && (e.location || '').trim() !== fl) return false;
        return true;
      });
      const allSelected = list.length > 0 && list.every((e) => state.bulkSelected.has(e.id));
      if (allSelected) state.bulkSelected.clear();
      else list.forEach((e) => state.bulkSelected.add(e.id));
      renderAllListView();
    });
    const bulkMoveCategory = async (targetCat) => {
      const count = state.bulkSelected.size;
      if (!count) return showToast('Select at least one entry first.');
      const now = new Date().toISOString();
      let moved = 0;
      state.data.entries.forEach((e) => {
        if (state.bulkSelected.has(e.id)) {
          e.category = targetCat;
          e.updatedAt = now;
          moved++;
        }
      });
      state.bulkSelected.clear();
      await persistVault();
      renderAll();
      showToast(`Moved ${moved} entry(s) to ${targetCat === 'prasang' ? '🚩 MSM Prasang' : '🪔 Smruti'}!`);
    };
    $('btn-bulk-move-smruti')?.addEventListener('click', () => bulkMoveCategory('smruti'));
    $('btn-bulk-move-prasang')?.addEventListener('click', () => bulkMoveCategory('prasang'));
    $('btn-bulk-delete').addEventListener('click', async () => {
      const count = state.bulkSelected.size;
      if (!count) return showToast('Select at least one smruti to delete.');
      if (!confirm(`Move ${count} selected smruti(s) to Trash? (Recoverable for 30 days!)`)) return;
      const toTrash = state.data.entries.filter((e) => state.bulkSelected.has(e.id));
      moveEntriesToTrash(toTrash);
      state.bulkSelected.clear();
      await persistVault();
      renderAll();
      showToast(`Moved ${count} smruti(s) to Trash.`);
    });

    // Gujarati + English OCR buttons
    $('btn-run-gemini-ocr').addEventListener('click', runPdfGeminiOCR);
    $('btn-run-ocr').addEventListener('click', runPdfGujaratiOCR);
    $('btn-stop-ocr').addEventListener('click', () => { state.ocrStopFlag = true; });
    $('gemini-api-key')?.addEventListener('change', async (e) => {
      state.data.settings.geminiApiKey = e.target.value.trim();
      await persistVault();
      showToast('Gemini API key saved (encrypted in your vault).');
    });
    $('gemini-api-key')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runPdfGeminiOCR();
      }
    });

    // GPS location button
    $('btn-detect-location').addEventListener('click', detectCurrentLocation);

    // User Guide & First-Time Tour buttons
    $('btn-replay-tour')?.addEventListener('click', startGuideTour);
    $('btn-open-manual-note')?.addEventListener('click', openManualNote);
    $('btn-tour-skip')?.addEventListener('click', closeGuideTour);
    $('btn-tour-prev')?.addEventListener('click', () => {
      if (tourStepIndex > 0) { tourStepIndex--; renderTourStep(); }
    });
    $('btn-tour-next')?.addEventListener('click', () => {
      if (tourStepIndex < TOUR_STEPS.length - 1) {
        tourStepIndex++;
        renderTourStep();
      } else {
        closeGuideTour();
      }
    });

    // Modal close buttons
    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => $(el.dataset.close).classList.add('hidden'));
    });

    // Quick tag chips
    document.querySelectorAll('.quick-tags .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const input = $('entry-tags');
        const list = input.value.split(',').map((s) => s.trim()).filter(Boolean);
        if (!list.includes(chip.dataset.tag)) list.push(chip.dataset.tag);
        input.value = list.join(', ');
      });
    });

    // Photos
    $('btn-add-photos').addEventListener('click', () => $('entry-photos-input').click());
    $('btn-add-photo-drive').addEventListener('click', addPhotoFromDriveLink);
    $('btn-import-drive-link').addEventListener('click', importFromDriveLink);
    $('entry-photos-input').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      for (const f of files) {
        try {
          const dataUrl = await compressImage(f);
          state.modalPhotos.push(dataUrl);
        } catch {
          showToast(`Could not process ${f.name}`);
        }
      }
      renderModalPhotos();
      e.target.value = '';
    });

    // Add / Compress Videos
    $('btn-add-videos')?.addEventListener('click', () => $('entry-videos-input')?.click());
    $('entry-videos-input')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      const statusEl = $('video-compress-status');
      const btn = $('btn-add-videos');
      if (btn) btn.disabled = true;
      for (const f of files) {
        try {
          if (statusEl) statusEl.textContent = `Compressing video… 0%`;
          const compressed = await compressVideo(f, (pct) => {
            if (statusEl) statusEl.textContent = `Compressing video… ${pct}%`;
          });
          if (compressed.sizeKB > 6500) {
            const mb = (compressed.sizeKB / 1024).toFixed(1);
            if (!confirm(`This compressed video is ${mb} MB. Large videos can slow down Google Drive sync.\n\nAttach it anyway? (Tip: shorter clips under ~1 min stay super fast!)`)) {
              continue;
            }
          }
          if (!Array.isArray(state.modalVideos)) state.modalVideos = [];
          state.modalVideos.push(compressed);
          renderModalVideos();
          const savedPct = Math.max(0, Math.round((1 - (compressed.sizeKB * 1024) / Math.max(1, f.size)) * 100));
          showToast(savedPct > 5 ? `Video compressed (${savedPct}% smaller) & attached!` : 'Video attached!');
        } catch (err) {
          showToast(`Could not process video: ${err.message || err}`);
        }
      }
      if (btn) btn.disabled = false;
      if (statusEl) statusEl.textContent = 'Compressed to save Drive space';
      e.target.value = '';
    });

    // Save entry
    $('smruti-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('entry-id').value;
      const tags = $('entry-tags').value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));

      syncEditorPlainTextAndStats();
      const rawBody = $('entry-body').value.trim();
      const bodyHtml = $('entry-editor').innerHTML.trim();
      if (!rawBody && !state.modalPhotos.length && !(state.modalVideos && state.modalVideos.length)) {
        return showToast('Write a smruti note or add at least one photo/video.');
      }

      const payload = {
        id: id || generateId(),
        date: $('entry-date').value || '',
        folderId: $('entry-folder').value || '',
        category: $('entry-category')?.value === 'prasang' ? 'prasang' : 'smruti',
        starred: $('entry-starred').value === '1',
        location: $('entry-location').value.trim(),
        title: $('entry-title').value.trim(),
        body: rawBody || '📷 Photo memory',
        bodyHtml: rawBody ? bodyHtml : '',
        quote: $('entry-quote').value.trim(),
        tags,
        photos: [...state.modalPhotos],
        videos: [...(state.modalVideos || [])],
        updatedAt: new Date().toISOString(),
      };

      if (id) {
        const idx = state.data.entries.findIndex((x) => x.id === id);
        if (idx >= 0) {
          payload.createdAt = state.data.entries[idx].createdAt || payload.updatedAt;
          state.data.entries[idx] = payload;
        }
      } else {
        payload.createdAt = payload.updatedAt;
        state.data.entries.push(payload);
      }

      await persistVault();
      $('smruti-modal').classList.add('hidden');
      renderAll();
      showToast(id ? 'Smruti updated!' : 'Smruti saved securely!');
    });

    // Delete entry (moves to 30-day Trash Bin)
    $('btn-delete-entry').addEventListener('click', async () => {
      const id = $('entry-id').value;
      const target = state.data.entries.find((e) => e.id === id);
      if (!id || !target || !confirm('Move this smruti to Trash? (You can restore it within 30 days.)')) return;
      moveEntriesToTrash([target]);
      await persistVault();
      $('smruti-modal').classList.add('hidden');
      renderAll();
      showToast('Moved to Trash (recoverable for 30 days).');
    });

    // PDF / Text Importer
    const dz = $('import-drop-zone');
    $('btn-choose-file').addEventListener('click', () => $('import-file-input').click());
    $('import-file-input').addEventListener('change', (e) => {
      if (e.target.files[0]) handleImportFile(e.target.files[0]);
      e.target.value = '';
    });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer.files[0]) handleImportFile(e.dataTransfer.files[0]);
    });

    $('btn-parse-text').addEventListener('click', () => {
      const text = $('import-textarea').value;
      if (!text.trim()) return showStatus('Paste some notes or choose a PDF file first.');
      runPreviewParser(text);
    });

    $('btn-sample-import').addEventListener('click', () => {
      $('import-textarea').value = [
        '/21/02/23',
        'Had wonderful morning darshan and labh of Guru. Felt deep peace.',
        '',
        '21/2',
        'Evening satsang remembrance — short note without year.',
        '',
        '21 feb - Special blessing received at mandir.',
        'Will remember this prasang every year and every month on the 21st.',
        '',
        '૨૧/૦૩/૨૦૨૪',
        'ગુજરાતી તારીખ સાથે સ્મૃતિ નોંધ — દર્શનનો ખૂબ લાભ મળ્યો.',
      ].join('\n');
      runPreviewParser($('import-textarea').value);
    });

    $('btn-select-all-preview').addEventListener('click', () => {
      const allSelected = state.importPreview.every((x) => x.selected);
      state.importPreview.forEach((x) => { x.selected = !allSelected; });
      renderImportPreview();
    });

    $('btn-apply-missing-year').addEventListener('click', () => {
      const yr = Number($('apply-missing-year-input').value);
      if (!yr || yr < 1900 || yr > 2100) return showToast('Enter a valid year (1900–2100).');
      let updated = 0;
      state.importPreview.forEach((item) => {
        if (item.confidence === 'assumed' && item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
          item.date = `${String(yr).padStart(4, '0')}${item.date.slice(4)}`;
          item.confidence = 'full';
          item.duplicate = isDuplicateEntry(item);
          updated++;
        }
      });
      renderImportPreview();
      showToast(`Applied year ${yr} to ${updated} smruti(s)!`);
    });

    $('btn-save-imported').addEventListener('click', async () => {
      const tagRaw = $('import-default-tag').value.trim();
      const defaultLoc = $('import-default-location').value.trim();
      const defaultTags = tagRaw ? tagRaw.split(',').map((t) => t.trim()).filter(Boolean).map((t) => (t.startsWith('#') ? t : `#${t}`)) : [];
      const selected = state.importPreview.filter((x) => x.selected);
      if (!selected.length) return showToast('Select at least one entry to save.');

      const batchIds = [];
      selected.forEach((item) => {
        const mergedTags = [...new Set([...defaultTags, ...(item.autoTags || [])])];
        const newId = generateId();
        batchIds.push(newId);
        state.data.entries.push({
          id: newId,
          date: item.date || '',
          category: $('import-category')?.value === 'prasang' ? 'prasang' : 'smruti',
          title: item.title || '',
          body: item.body,
          quote: '',
          location: item.location || defaultLoc,
          tags: mergedTags,
          photos: item.photos ? [...item.photos] : [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      });

      state.data.settings.lastImportBatch = batchIds;
      await persistVault();
      state.importPreview = [];
      $('import-preview-wrap').classList.add('hidden');
      showStatus(`Saved ${selected.length} smruti(s) into your encrypted vault!`);
      updateBatchLocationSubtitle();
      renderAll();
      showToast(`Imported ${selected.length} smruti(s)!`);
    });

    function openBatchLocationPreview(mode) {
      const loc = $('batch-location-input').value.trim();
      if (!loc) return showToast('Enter a location first (e.g., Robbinsville).');

      let candidates = [];
      if (mode === 'batch') {
        const batchIds = new Set(state.data.settings?.lastImportBatch || []);
        candidates = state.data.entries.filter((e) => batchIds.has(e.id));
        if (!candidates.length) return showToast('No tracked last batch yet — try "Preview Empty Locations".');
      } else {
        candidates = state.data.entries.filter((e) => !(e.location || '').trim());
        if (!candidates.length) return showToast('All smrutis already have a location!');
      }

      state.batchLocTarget = loc;
      state.batchLocPreview = candidates
        .sort((a, b) => (b.date || '0000').localeCompare(a.date || '0000'))
        .map((e) => ({ id: e.id, date: e.date, title: e.title, body: e.body, oldLoc: e.location || '', selected: true }));

      renderBatchLocationPreview();
      $('batch-loc-modal').classList.remove('hidden');
    }

    function renderBatchLocationPreview() {
      const loc = state.batchLocTarget;
      const list = state.batchLocPreview;
      const selectedCount = list.filter((x) => x.selected).length;
      $('batch-loc-modal-title').textContent = `Preview: Set Location to “${loc}”`;
      $('batch-loc-summary').textContent = `Uncheck any smruti you want to skip before finalizing.`;
      $('batch-loc-selected-count').textContent = `${selectedCount} of ${list.length} selected`;

      const tbody = $('batch-loc-preview-body');
      tbody.innerHTML = '';
      list.forEach((item, idx) => {
        const tr = document.createElement('tr');
        const snippet = item.title || (item.body || '').slice(0, 75);
        tr.innerHTML = `
          <td><input type="checkbox" ${item.selected ? 'checked' : ''} data-bl-idx="${idx}" /></td>
          <td class="small">${escapeHTML(formatDisplayDate(item.date))}</td>
          <td class="small">${escapeHTML(snippet)}${!item.title && (item.body || '').length > 75 ? '…' : ''}<div><button type="button" class="btn btn-ghost row-view-btn" data-bl-view="${idx}">👁 View</button></div></td>
          <td class="small">${item.oldLoc ? escapeHTML(item.oldLoc) : '<span class="muted">empty</span>'} → <strong>${escapeHTML(loc)}</strong></td>
        `;
        tr.querySelector('input[type="checkbox"]').addEventListener('change', (e) => {
          state.batchLocPreview[idx].selected = e.target.checked;
          const cnt = state.batchLocPreview.filter((x) => x.selected).length;
          $('batch-loc-selected-count').textContent = `${cnt} of ${state.batchLocPreview.length} selected`;
        });
        tr.querySelector('[data-bl-view]').addEventListener('click', () => {
          const full = state.data.entries.find((e) => e.id === item.id);
          if (full) openViewModal(full, { readOnly: true });
        });
        tbody.appendChild(tr);
      });
    }

    $('btn-apply-batch-loc').addEventListener('click', () => openBatchLocationPreview('batch'));
    $('btn-apply-empty-loc').addEventListener('click', () => openBatchLocationPreview('empty'));
    $('btn-auto-detect-locs')?.addEventListener('click', async () => {
      if (!window.SmrutiDateParser?.detectLocationInText) {
        showToast('Location detector not loaded yet.');
        return;
      }
      const matches = [];
      state.data.entries.forEach((e) => {
        if ((e.location || '').trim()) return;
        const found = SmrutiDateParser.detectLocationInText(e.title || '', e.body || '');
        if (found) matches.push({ entry: e, loc: found });
      });
      if (!matches.length) {
        showToast('No new locations detected in entries with blank location.');
        return;
      }
      const sample = matches
        .slice(0, 8)
        .map((m) => `• ${formatDisplayDate(m.entry.date)} → ${m.loc}`)
        .join('\n');
      const more = matches.length > 8 ? `\n…and ${matches.length - 8} more.` : '';
      if (!confirm(`Found locations for ${matches.length} entry(s):\n\n${sample}${more}\n\nApply these locations now? (Existing locations will NOT be changed.)`)) {
        return;
      }
      const now = new Date().toISOString();
      matches.forEach(({ entry, loc }) => {
        entry.location = loc;
        entry.updatedAt = now;
      });
      await persistVault();
      populateLocationHelpers();
      updateBatchLocationSubtitle();
      renderAll();
      showToast(`Updated location for ${matches.length} entry(s)!`);
    });

    $('btn-delete-last-batch').addEventListener('click', async () => {
      const batchIds = new Set(state.data.settings?.lastImportBatch || []);
      const count = state.data.entries.filter((e) => batchIds.has(e.id)).length;
      if (!count) return showToast('No tracked last batch to delete.');
      if (!confirm(`Delete all ${count} smruti(s) from your last uploaded batch? (Tip: Download Encrypted Backup in Settings first if unsure.)`)) return;
      state.data.entries = state.data.entries.filter((e) => !batchIds.has(e.id));
      state.data.settings.lastImportBatch = [];
      await persistVault();
      populateLocationHelpers();
      updateBatchLocationSubtitle();
      renderAll();
      showToast(`Deleted ${count} smruti(s) from last batch.`);
    });

    $('btn-batch-loc-toggle-all').addEventListener('click', () => {
      const allOn = state.batchLocPreview.every((x) => x.selected);
      state.batchLocPreview.forEach((x) => { x.selected = !allOn; });
      renderBatchLocationPreview();
    });

    $('btn-confirm-batch-loc').addEventListener('click', async () => {
      const ids = new Set(state.batchLocPreview.filter((x) => x.selected).map((x) => x.id));
      if (!ids.size) return showToast('Select at least one smruti to update.');
      const loc = state.batchLocTarget;
      let count = 0;
      state.data.entries.forEach((e) => {
        if (ids.has(e.id)) {
          e.location = loc;
          count++;
        }
      });
      await persistVault();
      $('batch-loc-modal').classList.add('hidden');
      populateLocationHelpers();
      updateBatchLocationSubtitle();
      renderAll();
      showToast(`Updated location to "${loc}" on ${count} smruti(s)!`);
    });

    // Settings
    $('setting-autolock').addEventListener('change', async (e) => {
      state.data.settings.autoLockMinutes = Number(e.target.value);
      await persistVault();
      resetIdleTimer();
      showToast('Auto-lock timer updated.');
    });

    $('setting-stay-unlocked').addEventListener('change', async (e) => {
      state.data.settings.stayUnlockedOnRefresh = e.target.checked;
      if (!e.target.checked) clearSessionUnlock();
      await persistVault();
      showToast(e.target.checked ? 'Will stay unlocked on refresh in this tab.' : 'Will ask for password on every refresh.');
    });

    $('btn-export-backup').addEventListener('click', exportEncryptedBackup);

    // Quick Voice button in topbar opens New Smruti modal and starts listening synchronously
    $('btn-quick-voice').addEventListener('click', () => {
      openNewModal();
      startVoiceTyping();
    });

    // Voice typing toggle inside modal
    $('btn-voice-toggle').addEventListener('click', () => {
      if (state.isListening) stopVoiceTyping();
      else startVoiceTyping();
    });
    $('voice-lang').addEventListener('change', () => {
      if (state.isListening) {
        stopVoiceTyping();
        startVoiceTyping();
      }
    });

    // Stop voice automatically when modal closes
    document.querySelectorAll('[data-close="smruti-modal"]').forEach((el) => {
      el.addEventListener('click', () => stopVoiceTyping());
    });

    // Year-wise export buttons
    $('btn-export-pdf').addEventListener('click', exportPrintablePDF);
    $('btn-export-md').addEventListener('click', exportMarkdown);
    $('btn-export-csv').addEventListener('click', exportCSV);

    // Google Drive sync controls
    $('drive-client-id').addEventListener('change', async (e) => {
      state.data.settings.driveClientId = e.target.value.trim();
      await persistVault();
    });
    $('drive-autosync').addEventListener('change', async (e) => {
      state.data.settings.driveAutoSync = e.target.checked;
      await persistVault();
      showToast(e.target.checked ? 'Auto-sync enabled for Drive.' : 'Auto-sync turned off.');
    });
    $('btn-drive-connect').addEventListener('click', driveConnect);
    $('btn-drive-push').addEventListener('click', () => driveSmartSync({ quietIfUpToDate: false }));
    $('btn-drive-pull').addEventListener('click', drivePullVault);
    $('btn-top-sync').addEventListener('click', driveSmartSync);
    $('btn-drive-disconnect').addEventListener('click', () => {
      state.driveToken = null;
      state.driveFileId = null;
      updateDriveUI('offline', 'Disconnected');
      showToast('Disconnected from Google Drive.');
    });

    $('change-pw-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldPw = $('cpw-old').value;
      const newPw = $('cpw-new').value;
      const cfPw = $('cpw-confirm').value;
      const hint = $('cpw-hint').value.trim();
      const msgEl = $('cpw-msg');

      const showMsg = (txt, ok) => {
        msgEl.textContent = txt;
        msgEl.className = `form-msg ${ok ? 'ok' : 'err'}`;
      };

      if (newPw !== cfPw) return showMsg('New passwords do not match.', false);
      try {
        await SmrutiCrypto.unlockVault(state.vaultRecord, oldPw);
      } catch {
        return showMsg('Current password is incorrect.', false);
      }

      const { key, saltB64, record } = await SmrutiCrypto.createVault(state.data, newPw, hint);
      await SmrutiStorage.saveVaultRecord(record);
      state.cryptoKey = key;
      state.saltB64 = saltB64;
      state.vaultRecord = record;
      saveSessionUnlock(newPw);
      $('change-pw-form').reset();
      showMsg('Password updated and vault re-encrypted!', true);
    });
  }

  // ---------- Live Voice Typing + iPhone/iPad Gemini Audio Fallback ----------
  function showVoiceNotice(msg, isError = false) {
    const bar = $('voice-live-bar');
    const txt = $('voice-status-text');
    bar.classList.remove('hidden');
    bar.classList.toggle('voice-error', isError);
    txt.textContent = msg;
  }

  function isIOSDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function transcribeAudioWithGemini(blob, lang) {
    const apiKey = (state.data.settings?.geminiApiKey || $('gemini-api-key')?.value || '').trim();
    if (!apiKey) {
      throw new Error('Add your free Gemini API key once in PDF / Text Import → ✨ Smart AI OCR (Gemini) to use voice on iPhone/iPad.');
    }
    const base64Audio = await blobToBase64(blob);
    const mimeType = (blob.type || 'audio/mp4').split(';')[0];
    const langHint =
      lang === 'gu-IN' ? 'Gujarati (ગુજરાતી script). Keep any English words as English.' :
      lang === 'hi-IN' ? 'Hindi (Devanagari script). Keep any English words as English.' :
      'English (keep any Gujarati words in Gujarati script if spoken).';

    const res = await callGeminiApi(apiKey, {
      contents: [{
        parts: [
          { text: `Transcribe this voice diary note verbatim in ${langHint} Output ONLY the transcribed text, no quotes or extra comments.` },
          { inline_data: { mime_type: mimeType, data: base64Audio } },
        ],
      }],
    });
    if (!res || !res.ok) {
      throw new Error(`Gemini voice transcription error (${res?.status || 'no model'}). Check your API key.`);
    }
    const json = await res.json();
    return (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  }

  async function startGeminiAudioRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showVoiceNotice('Microphone recording is not supported in this browser.', true);
      return;
    }
    const apiKey = (state.data.settings?.geminiApiKey || $('gemini-api-key')?.value || '').trim();
    if (!apiKey) {
      showVoiceNotice(
        'On iPhone/iPad, paste your free Gemini API key once in PDF / Text Import → ✨ Smart AI OCR (Gemini), then tap 🎤 Speak for Gujarati + English voice!',
        true
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
      const chosenType = preferredTypes.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
      const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);

      state.audioChunks = [];
      state.audioSeconds = 0;
      state.mediaRecorder = recorder;
      state.isListening = true;

      const textarea = $('entry-body');
      const lang = $('voice-lang').value || 'gu-IN';

      $('btn-voice-toggle').classList.add('listening');
      $('btn-voice-toggle').textContent = '⏹ Stop';
      showVoiceNotice(`Recording (${lang}) 0:00 — speak, then tap ⏹ Stop`, false);

      clearInterval(state.audioTimer);
      state.audioTimer = setInterval(() => {
        state.audioSeconds++;
        const m = Math.floor(state.audioSeconds / 60);
        const s = String(state.audioSeconds % 60).padStart(2, '0');
        showVoiceNotice(`Recording (${lang}) ${m}:${s} — speak, then tap ⏹ Stop`, false);
      }, 1000);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) state.audioChunks.push(e.data);
      };

      recorder.onstop = async () => {
        clearInterval(state.audioTimer);
        state.audioTimer = null;
        stream.getTracks().forEach((tr) => tr.stop());
        state.isListening = false;
        state.mediaRecorder = null;
        $('btn-voice-toggle').classList.remove('listening');
        $('btn-voice-toggle').textContent = '🎤 Speak';

        if (!state.audioChunks.length) {
          $('voice-live-bar').classList.add('hidden');
          return;
        }
        const blob = new Blob(state.audioChunks, { type: recorder.mimeType || 'audio/mp4' });
        state.audioChunks = [];
        try {
          showVoiceNotice(`✨ Transcribing ${lang === 'gu-IN' ? 'Gujarati' : lang} voice with Gemini…`, false);
          const transcript = await transcribeAudioWithGemini(blob, lang);
          if (transcript) {
            const ed = $('entry-editor');
            if (ed) {
              const cur = ed.innerText.trim();
              const sep = cur ? ' ' : '';
              ed.innerHTML = (ed.innerHTML ? ed.innerHTML + sep : '') + escapeHTML(transcript);
              syncEditorPlainTextAndStats();
            } else {
              const sep = textarea.value && !textarea.value.endsWith(' ') && !textarea.value.endsWith('\n') ? ' ' : '';
              textarea.value += sep + transcript;
            }
            showToast('Voice transcribed cleanly!');
            $('voice-live-bar').classList.add('hidden');
          } else {
            showVoiceNotice('No speech detected — please try again.', true);
          }
        } catch (err) {
          showVoiceNotice(err.message || 'Voice transcription failed.', true);
        }
      };

      recorder.start();
    } catch (err) {
      clearInterval(state.audioTimer);
      state.isListening = false;
      state.mediaRecorder = null;
      $('btn-voice-toggle').classList.remove('listening');
      $('btn-voice-toggle').textContent = '🎤 Speak';
      showVoiceNotice(
        err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Allow mic access in iPhone/iPad Settings → Safari → Microphone.'
          : `Could not start recording: ${err.message || err}`,
        true
      );
    }
  }

  function startVoiceTyping() {
    if (state.isListening) return;

    const hasGeminiKey = Boolean((state.data.settings?.geminiApiKey || $('gemini-api-key')?.value || '').trim());
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

    // On iPhone/iPad OR when SpeechRecognition isn't available, use Gemini Audio Recorder (reliable Gujarati!)
    if (isIOSDevice() || !SR || (hasGeminiKey && isIOSDevice())) {
      startGeminiAudioRecording();
      return;
    }

    const textarea = $('entry-body');
    const lang = $('voice-lang').value || 'gu-IN';
    state.voiceBaseText = textarea.value ? textarea.value.replace(/\s+$/, '') + ' ' : '';

    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let gotError = false;

    rec.onstart = () => {
      state.isListening = true;
      $('btn-voice-toggle').classList.add('listening');
      $('btn-voice-toggle').textContent = '⏹ Stop';
      showVoiceNotice(`Listening live (${lang})... speak now`, false);
    };

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) finalChunk += piece + ' ';
        else interimChunk += piece;
      }
      const combined = (finalChunk + interimChunk).replace(/\s{2,}/g, ' ').trimStart();
      textarea.value = state.voiceBaseText + combined;
      const ed = $('entry-editor');
      if (ed) {
        ed.innerText = textarea.value;
        ed.scrollTop = ed.scrollHeight;
        syncEditorPlainTextAndStats();
      }
      textarea.scrollTop = textarea.scrollHeight;
      if (interimChunk.trim()) {
        showVoiceNotice(`Hearing: "${interimChunk.trim()}"`, false);
      } else {
        showVoiceNotice(`Listening live (${lang})...`, false);
      }
    };

    rec.onerror = (event) => {
      gotError = true;
      if (hasGeminiKey && (event.error === 'service-not-allowed' || event.error === 'network')) {
        stopVoiceTyping();
        startGeminiAudioRecording();
        return;
      }
      const errMap = {
        'not-allowed': 'Microphone blocked. Allow mic permission in browser settings.',
        'service-not-allowed': 'Speech service blocked in this browser. Add a free Gemini key in PDF / Text Import to use voice anywhere.',
        'audio-capture': 'No microphone found. Check your mic connection and system privacy settings.',
        'network': 'Speech recognition needs internet.',
        'no-speech': 'No speech detected — tap 🎤 Speak and talk closer to the mic.',
      };
      const friendly = errMap[event.error] || `Voice error: ${event.error}`;
      showVoiceNotice(friendly, true);
      showToast(friendly);
    };

    rec.onend = () => {
      state.isListening = false;
      state.recognition = null;
      $('btn-voice-toggle').classList.remove('listening');
      $('btn-voice-toggle').textContent = '🎤 Speak';
      if (!gotError) {
        $('voice-live-bar').classList.add('hidden');
      }
    };

    state.recognition = rec;
    try {
      rec.start();
    } catch (err) {
      if (hasGeminiKey) {
        startGeminiAudioRecording();
        return;
      }
      gotError = true;
      showVoiceNotice(`Could not start microphone: ${err.message || err}.`, true);
      state.isListening = false;
      state.recognition = null;
      $('btn-voice-toggle').classList.remove('listening');
      $('btn-voice-toggle').textContent = '🎤 Speak';
    }
  }

  function stopVoiceTyping() {
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      try { state.mediaRecorder.stop(); } catch {}
      return;
    }
    if (state.recognition) {
      try { state.recognition.stop(); } catch {}
    }
    clearInterval(state.audioTimer);
    state.audioTimer = null;
    state.isListening = false;
    state.recognition = null;
    $('btn-voice-toggle').classList.remove('listening');
    $('btn-voice-toggle').textContent = '🎤 Speak';
    $('voice-live-bar').classList.add('hidden');
    $('voice-live-bar').classList.remove('voice-error');
  }

  // ---------- Year-Wise Export (PDF Yearbook, Markdown, CSV) ----------
  function populateExportYears() {
    const sel = $('export-scope');
    if (!sel) return;
    const prev = sel.value;
    const years = [...new Set(state.data.entries.map((e) => parseISO(e.date)?.y).filter(Boolean))].sort((a, b) => b - a);
    sel.innerHTML =
      '<option value="all">All Years</option>' +
      years.map((y) => `<option value="${y}">Year ${y}</option>`).join('') +
      '<option value="nodate">No Date (તારીખ નથી)</option>';
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  function getFilteredExportEntries() {
    const scope = $('export-scope').value || 'all';
    const catScope = $('export-category')?.value || 'all';
    if (catScope === 'mahima') {
      ensureCollections();
      return (state.data.mahimaVachano || []).map((v, i) => ({
        id: v.id,
        date: '',
        title: `🙏 Mahima Vachan ${i + 1}`,
        body: v.text || '',
        quote: v.source || '',
        location: '',
        tags: ['#mahima'],
        photos: [],
        createdAt: v.createdAt || '',
      }));
    }
    const list = state.data.entries.filter((e) => {
      if (catScope !== 'all' && getEntryCategory(e) !== catScope) return false;
      if (scope === 'all') return true;
      if (scope === 'nodate') return !e.date;
      return String(parseISO(e.date)?.y || '') === scope;
    });
    return {
      scope,
      entries: [...list].sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99')),
    };
  }

  function showExportMsg(txt, ok = true) {
    const el = $('export-msg');
    el.textContent = txt;
    el.className = `form-msg ${ok ? 'ok' : 'err'}`;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function exportMarkdown() {
    const { scope, entries } = getFilteredExportEntries();
    if (!entries.length) return showExportMsg('No smrutis found for this selection.', false);
    const lines = [`# Smruti Planner Export (${scope === 'all' ? 'All Years' : scope})`, ''];
    entries.forEach((e) => {
      const p = parseISO(e.date);
      const headerDate = p ? `/${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}` : 'No Date';
      lines.push(`## ${headerDate}${e.title ? ' — ' + e.title : ''}`);
      if (e.location) lines.push(`Location: ${e.location}`);
      if (e.tags?.length) lines.push(`Tags: ${e.tags.join(', ')}`);
      lines.push('');
      lines.push(e.body || '');
      if (e.quote) lines.push(`\n> “${e.quote}”`);
      lines.push('\n---\n');
    });
    downloadFile(`smruti-${scope}-${toTodayISO()}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    showExportMsg(`Exported ${entries.length} smruti(s) to Markdown!`);
  }

  function exportCSV() {
    const { scope, entries } = getFilteredExportEntries();
    if (!entries.length) return showExportMsg('No smrutis found for this selection.', false);
    const q = (v) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = [['Date', 'Title', 'Body', 'Quote', 'Location', 'Tags'].map(q).join(',')];
    entries.forEach((e) => {
      rows.push([e.date, e.title, e.body, e.quote, e.location, (e.tags || []).join(' ')].map(q).join(','));
    });
    downloadFile(`smruti-${scope}-${toTodayISO()}.csv`, '\uFEFF' + rows.join('\n'), 'text/csv;charset=utf-8');
    showExportMsg(`Exported ${entries.length} smruti(s) to CSV (Gujarati UTF-8)!`);
  }

  function exportPrintablePDF() {
    const { scope, entries } = getFilteredExportEntries();
    if (!entries.length) return showExportMsg('No smrutis found for this selection.', false);
    const label = scope === 'all' ? 'All Years' : scope === 'nodate' ? 'Undated Smrutis' : `Year ${scope}`;
    const baseUrl = window.location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
    const logoUrl = `${baseUrl}logo.jpg`;
    let lastYear = '';
    const entriesHTML = entries.map((e) => {
      const yr = e.date ? e.date.slice(0, 4) : 'No Date';
      const yrDivider = (scope === 'all' && yr !== lastYear)
        ? `<div class="year-break">${yr === 'No Date' ? 'Undated Smrutis' : `Year ${escapeHTML(yr)}`}</div>`
        : '';
      lastYear = yr;
      return `${yrDivider}
  <div class="entry">
    <div class="entry-head">
      <div class="date">${escapeHTML(formatDisplayDate(e.date))}</div>
      ${e.location ? `<div class="loc-badge">📍 ${escapeHTML(e.location)}</div>` : ''}
    </div>
    ${e.title ? `<h2>${escapeHTML(e.title)}</h2>` : ''}
    <p class="body">${escapeHTML(e.body)}</p>
    ${e.quote ? `<blockquote>“${escapeHTML(e.quote)}”</blockquote>` : ''}
    ${(e.photos && e.photos.length) ? `<div class="photos">${e.photos.map((src) => `<img src="${src}">`).join('')}</div>` : ''}
    ${(e.tags && e.tags.length) ? `<div class="meta">${escapeHTML(e.tags.join(' • '))}</div>` : ''}
  </div>`;
    }).join('');
    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Smruti Book — ${escapeHTML(label)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Noto+Sans+Gujarati:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  body { font-family: 'Inter','Noto Sans Gujarati',sans-serif; max-width: 780px; margin: 24px auto; color: #2b2218; line-height: 1.58; padding: 0 20px 40px; background: #fff; }
  .book-header { display: flex; align-items: center; justify-content: center; gap: 14px; margin-bottom: 6px; }
  .book-logo { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; border: 2.5px solid #b85d19; }
  h1 { color: #b85d19; margin: 0; font-size: 1.75rem; }
  .sub { text-align: center; color: #706253; margin: 0 0 24px; font-size: 0.95rem; }
  .year-break { margin: 26px 0 6px; padding: 6px 14px; background: #fae9d5; color: #8c410d; font-weight: 700; font-size: 1.05rem; border-radius: 8px; page-break-before: always; }
  .year-break:first-of-type { page-break-before: auto; }
  .entry { border-top: 1px solid #e6ddd0; padding: 16px 0; page-break-inside: avoid; }
  .entry-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .date { font-weight: 700; color: #b85d19; font-size: 1.06rem; }
  .loc-badge { font-size: 0.85rem; font-weight: 600; color: #5c4936; background: #f6ecde; border: 1px solid #e6d5bf; padding: 2px 10px; border-radius: 999px; }
  h2 { margin: 6px 0 8px; font-size: 1.26rem; color: #1f1710; }
  .body { white-space: pre-wrap; margin: 0; font-size: 0.97rem; }
  blockquote { margin: 8px 0 0; padding: 6px 12px; border-left: 3px solid #b85d19; background: #faf7f2; font-style: italic; }
  .meta { font-size: 0.82rem; color: #706253; margin-top: 8px; }
  .photos { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .photos img { height: 120px; border-radius: 6px; object-fit: cover; }
  .toolbar { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
  .tbtn { padding: 8px 16px; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 0.9rem; border: 1px solid #b85d19; }
  .tbtn-primary { background: #b85d19; color: #fff; }
  .tbtn-sec { background: #fff; color: #b85d19; }
  @media print { .noprint { display: none !important; } body { margin: 0; padding: 0 12px; } }
</style></head><body>
<div class="noprint toolbar">
  <button class="tbtn tbtn-sec" onclick="const b=new Blob([document.documentElement.outerHTML],{type:'text/html'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='smruti-book.html';a.click();">⬇ Save HTML File</button>
  <button class="tbtn tbtn-primary" onclick="window.print()">🖨 Print / Save as PDF</button>
</div>
<div class="book-header"><img src="${logoUrl}" alt="Smruti" class="book-logo" /><h1>Smruti Book</h1></div>
<p class="sub">${escapeHTML(label)} • ${entries.length} Entry(s)</p>
${entriesHTML}
</body></html>`;
    const w = window.open('', '_blank');
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
      showExportMsg(`Opened printable book (${entries.length} entries)! On iPad, tap "⬇ Save HTML File" or Share → Print → Save to Files.`);
    } else {
      // Fallback download directly when popup is blocked (e.g., iPad standalone PWA)
      const blob = new Blob([html], { type: 'text/html' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `smruti-book-${scope}.html`;
      a.click();
      URL.revokeObjectURL(a.href);
      showExportMsg(`Downloaded smruti-book-${scope}.html (${entries.length} entries) — open it in Safari & tap Share → Print to save PDF!`);
    }
  }

  // ---------- Google Drive Encrypted Live Sync ----------
  const DRIVE_FILENAME = 'smruti-planner-vault.enc.json';
  const DRIVE_FOLDER_NAME = 'Smruti Planner';
  const DEFAULT_DRIVE_CLIENT_ID = '510904562825-9po38r432fd327846hb8s4p8bqhlmsgj.apps.googleusercontent.com';

  function updateDriveUI(status = null, text = null) {
    const connected = Boolean(state.driveToken);
    $('btn-drive-connect').classList.toggle('hidden', connected);
    $('btn-drive-push').classList.toggle('hidden', !connected);
    $('btn-drive-pull').classList.toggle('hidden', !connected);
    $('btn-drive-disconnect').classList.toggle('hidden', !connected);

    const dot = $('drive-status-dot');
    const lbl = $('drive-status-label');
    const sDot = $('sidebar-sync-dot');
    const sTxt = $('sidebar-sync-text');

    if (status && text) {
      dot.className = `status-dot ${status}`;
      lbl.textContent = text;
      sDot.className = `status-dot ${status}`;
      sTxt.textContent = status === 'synced' ? 'Synced to Drive' : status === 'syncing' ? 'Syncing…' : 'Vault Encrypted';
    } else if (connected) {
      dot.className = 'status-dot synced';
      lbl.textContent = 'Connected to Google Drive';
      sDot.className = 'status-dot synced';
      sTxt.textContent = 'Drive Connected';
    } else {
      dot.className = 'status-dot offline';
      lbl.textContent = 'Not connected';
      sDot.className = 'status-dot';
      sTxt.textContent = 'Vault Encrypted';
    }
  }

  function showDriveMsg(txt, ok = true) {
    const el = $('drive-msg');
    el.textContent = txt;
    el.className = `form-msg ${ok ? 'ok' : 'err'}`;
  }

  function driveAutoConnect(emailHint, { pushAfter = false } = {}) {
    if (!window.google?.accounts?.oauth2) return;
    const clientId = state.data.settings?.driveClientId || DEFAULT_DRIVE_CLIENT_ID;
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
      login_hint: emailHint || undefined,
      callback: async (resp) => {
        if (resp.error) return;
        markDriveToken(resp, true);
        updateDriveUI('synced', `Connected (${emailHint || 'Drive'})`);
        if (pushAfter) {
          await drivePushVault({ silent: false });
        } else {
          // Check if Drive has a newer vault (e.g., edits made on Mac) and pull automatically
          await driveSmartSync({ quietIfUpToDate: true });
        }
      },
    });
    client.requestAccessToken({ hint: emailHint || undefined });
  }

  function driveConnectAndPullFromSetup() {
    const errEl = $('setup-error');
    const errUnlock = $('unlock-error');
    errEl.classList.add('hidden');
    errUnlock.classList.add('hidden');
    const emailHint = $('setup-email')?.value.trim() || SmrutiStorage.findDirectoryEntry($('unlock-username')?.value)?.email || undefined;
    if (!window.google?.accounts?.oauth2) {
      const msg = 'Google Sign-In not loaded yet. Check your internet connection and refresh.';
      errEl.textContent = msg; errEl.classList.remove('hidden');
      errUnlock.textContent = msg; errUnlock.classList.remove('hidden');
      return;
    }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: DEFAULT_DRIVE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.file',
      login_hint: emailHint,
      callback: async (resp) => {
        if (resp.error) {
          const msg = `Google sign-in failed: ${resp.error}`;
          errEl.textContent = msg; errEl.classList.remove('hidden');
          errUnlock.textContent = msg; errUnlock.classList.remove('hidden');
          return;
        }
        state.driveToken = resp.access_token;
        try {
          await drivePullVault();
        } catch (e) {
          const msg = e.message || 'Could not restore from Google Drive.';
          errEl.textContent = msg; errEl.classList.remove('hidden');
          errUnlock.textContent = msg; errUnlock.classList.remove('hidden');
        }
      },
    });
    client.requestAccessToken();
  }

  function driveConnect() {
    const clientId = $('drive-client-id').value.trim();
    if (!clientId) {
      return showDriveMsg('Paste your Google OAuth Client ID first (ends in .apps.googleusercontent.com).', false);
    }
    if (clientId.includes('@') || !clientId.endsWith('.apps.googleusercontent.com')) {
      return showDriveMsg('That does not look like a Google OAuth Client ID. It should end in .apps.googleusercontent.com (not your email).', false);
    }
    if (!window.google?.accounts?.oauth2) {
      return showDriveMsg('Google Sign-In script not loaded (check your internet connection).', false);
    }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly',
      callback: async (resp) => {
        if (resp.error) {
          return showDriveMsg(`Google auth failed: ${resp.error}`, false);
        }
        markDriveToken(resp, true);
        state.data.settings.driveClientId = clientId;
        await persistVault();
        updateDriveUI('synced', 'Connected to Google Drive');
        showDriveMsg('Connected! You can now sync or enable Auto-Sync.', true);
      },
    });
    client.requestAccessToken();
  }

  async function driveEnsureFolder() {
    if (state.driveFolderId) return state.driveFolderId;
    const q = encodeURIComponent(
      `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
      headers: { Authorization: `Bearer ${state.driveToken}` },
    });
    if (searchRes.ok) {
      const json = await searchRes.json();
      if (json.files?.length) {
        state.driveFolderId = json.files[0].id;
        return state.driveFolderId;
      }
    }
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.driveToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    if (!createRes.ok) throw new Error('Could not create "Smruti Planner" folder in Google Drive');
    const created = await createRes.json();
    state.driveFolderId = created.id;
    return state.driveFolderId;
  }

  async function driveFindFile() {
    const q = encodeURIComponent(`name = '${DRIVE_FILENAME}' and trashed = false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&fields=files(id,name,parents,modifiedTime)`, {
      headers: { Authorization: `Bearer ${state.driveToken}` },
    });
    if (res.status === 401) {
      handleDriveAuthExpired();
      throw new Error('Google Drive session expired — tap 🔄 Sync to reconnect.');
    }
    if (!res.ok) throw new Error('Drive lookup failed');
    const json = await res.json();
    const files = json.files || [];
    if (!files.length) return null;
    if (state.driveFolderId) {
      const inFolder = files.filter((f) => (f.parents || []).includes(state.driveFolderId));
      if (inFolder.length) return inFolder[0];
    }
    return files[0];
  }

  async function drivePushVault({ silent = false } = {}) {
    if (!state.driveToken || !state.vaultRecord) return;
    try {
      updateDriveUI('syncing', 'Syncing encrypted vault…');
      const folderId = await driveEnsureFolder();
      const existing = state.driveFileId ? { id: state.driveFileId } : await driveFindFile();
      const fileId = existing?.id || null;

      // Move an existing root-level vault file into "Smruti Planner" folder automatically
      if (fileId && existing?.parents && !existing.parents.includes(folderId)) {
        const removeParents = existing.parents.join(',');
        await fetch(
          `https://www.googleapis.com/drive/v3/files/${fileId}?addParents=${folderId}&removeParents=${encodeURIComponent(removeParents)}`,
          { method: 'PATCH', headers: { Authorization: `Bearer ${state.driveToken}` } }
        ).catch(() => {});
      }

      const metadata = fileId
        ? { name: DRIVE_FILENAME, mimeType: 'application/json' }
        : { name: DRIVE_FILENAME, mimeType: 'application/json', parents: [folderId] };
      const boundary = '-------smrutiBoundary314159';
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        `${JSON.stringify(state.vaultRecord)}\r\n` +
        `--${boundary}--`;

      const url = fileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;
      const method = fileId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${state.driveToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      });
      if (res.status === 401) {
        handleDriveAuthExpired();
        throw new Error('Google Drive session expired — tap 🔄 Sync to reconnect.');
      }
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      const json = await res.json();
      state.driveFileId = json.id;
      setPendingSync(false);
      if (state.data?.settings) {
        state.data.settings.lastBackupOrSyncAt = new Date().toISOString();
        updateVersionAndSyncStatus();
      }
      const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updateDriveUI('synced', `Synced at ${t}`);
      if (!silent) showDriveMsg(`Synced to My Drive / Smruti Planner at ${t}!`, true);
    } catch (err) {
      setPendingSync(true);
      updateDriveUI('error', navigator.onLine ? 'Sync error' : 'Offline — pending sync');
      if (!silent) showDriveMsg(err.message || 'Could not sync to Drive.', false);
    }
  }

  function entryTimestamp(item) {
    if (!item) return 0;
    const raw = item.deletedAt || item.updatedAt || item.createdAt || 0;
    const ts = new Date(raw).getTime();
    return Number.isFinite(ts) ? ts : 0;
  }

  function mergeVaultData(localData, remoteData) {
    const safeLocal = localData || {};
    const safeRemote = remoteData || {};

    // Merge active entries + trash by entry id (newest timestamp wins; never loses an entry added on either device)
    const recordsById = new Map();
    const recordCandidate = (item, isTrash) => {
      if (!item || !item.id) return;
      const ts = entryTimestamp(item);
      const prev = recordsById.get(item.id);
      if (!prev || ts > prev.ts) {
        recordsById.set(item.id, { item, isTrash, ts });
      }
    };

    (safeLocal.entries || []).forEach((e) => recordCandidate(e, false));
    (safeRemote.entries || []).forEach((e) => recordCandidate(e, false));
    (safeLocal.trash || []).forEach((e) => recordCandidate(e, true));
    (safeRemote.trash || []).forEach((e) => recordCandidate(e, true));

    const mergedEntries = [];
    const mergedTrash = [];
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const { item, isTrash, ts } of recordsById.values()) {
      if (isTrash) {
        if (!ts || ts >= cutoff) mergedTrash.push(item);
      } else {
        mergedEntries.push(item);
      }
    }

    // Merge folders by id
    const folderMap = new Map();
    (safeRemote.folders || []).forEach((f) => { if (f && f.id) folderMap.set(f.id, f); });
    (safeLocal.folders || []).forEach((f) => { if (f && f.id) folderMap.set(f.id, f); });
    const mergedFolders = Array.from(folderMap.values());

    // Merge pinned shortcuts by type:value
    const pinMap = new Map();
    const addPin = (p) => { if (p && p.type && p.value) pinMap.set(`${p.type}:${p.value}`, p); };
    (safeRemote.pinned || []).forEach(addPin);
    (safeLocal.pinned || []).forEach(addPin);
    const mergedPinned = Array.from(pinMap.values());

    // Merge Mahima Vachano by id
    const mahimaMap = new Map();
    (safeRemote.mahimaVachano || []).forEach((v) => { if (v && v.id) mahimaMap.set(v.id, v); });
    (safeLocal.mahimaVachano || []).forEach((v) => { if (v && v.id) mahimaMap.set(v.id, v); });
    const mergedMahima = Array.from(mahimaMap.values());

    // Merge Darshan Banner photos uniquely
    const bannerSet = new Set([...(safeRemote.darshanBanners || []), ...(safeLocal.darshanBanners || [])]);
    const mergedBanners = Array.from(bannerSet);

    // Merge settings gently (preserve non-empty API key / Client ID & completed flags)
    const ls = safeLocal.settings || {};
    const rs = safeRemote.settings || {};
    const mergedSettings = {
      ...rs,
      ...ls,
      geminiApiKey: ls.geminiApiKey || rs.geminiApiKey || '',
      driveClientId: ls.driveClientId || rs.driveClientId || DEFAULT_DRIVE_CLIENT_ID,
      manualNoteSeeded: Boolean(ls.manualNoteSeeded || rs.manualNoteSeeded),
      tourCompleted: Boolean(ls.tourCompleted || rs.tourCompleted),
      mahimaSeeded: Boolean(ls.mahimaSeeded || rs.mahimaSeeded),
      showDarshanBanner: ls.showDarshanBanner !== false,
    };

    const localCount = (safeLocal.entries || []).length;
    const remoteCount = (safeRemote.entries || []).length;
    const localMahimaCount = (safeLocal.mahimaVachano || []).length;
    const remoteMahimaCount = (safeRemote.mahimaVachano || []).length;
    const changedLocal =
      mergedEntries.length !== localCount ||
      mergedTrash.length !== (safeLocal.trash || []).length ||
      mergedFolders.length !== (safeLocal.folders || []).length ||
      mergedPinned.length !== (safeLocal.pinned || []).length ||
      mergedMahima.length !== localMahimaCount ||
      mergedBanners.length !== (safeLocal.darshanBanners || []).length ||
      JSON.stringify(mergedEntries.map((e) => `${e.id}:${e.updatedAt || ''}`)) !==
        JSON.stringify((safeLocal.entries || []).map((e) => `${e.id}:${e.updatedAt || ''}`));
    const changedRemote =
      mergedEntries.length !== remoteCount ||
      mergedTrash.length !== (safeRemote.trash || []).length ||
      mergedFolders.length !== (safeRemote.folders || []).length ||
      mergedPinned.length !== (safeRemote.pinned || []).length ||
      mergedMahima.length !== remoteMahimaCount ||
      mergedBanners.length !== (safeRemote.darshanBanners || []).length ||
      JSON.stringify(mergedEntries.map((e) => `${e.id}:${e.updatedAt || ''}`)) !==
        JSON.stringify((safeRemote.entries || []).map((e) => `${e.id}:${e.updatedAt || ''}`));

    return {
      merged: {
        ...safeLocal,
        entries: mergedEntries,
        trash: mergedTrash,
        folders: mergedFolders,
        pinned: mergedPinned,
        mahimaVachano: mergedMahima,
        darshanBanners: mergedBanners,
        settings: mergedSettings,
      },
      addedFromRemote: Math.max(0, mergedEntries.length - localCount),
      addedMahima: Math.max(0, mergedMahima.length - localMahimaCount),
      changedLocal,
      changedRemote,
    };
  }

  async function driveSmartSync({ quietIfUpToDate = false } = {}) {
    try {
      if (!state.driveToken) {
        await ensureDriveToken(true);
      }
      updateDriveUI('syncing', 'Checking Google Drive…');
      const existing = await driveFindFile();
      const localUpdated = state.vaultRecord?.updatedAt ? new Date(state.vaultRecord.updatedAt).getTime() : 0;
      const driveUpdated = existing?.modifiedTime ? new Date(existing.modifiedTime).getTime() : 0;

      if (!existing) {
        await drivePushVault({ silent: quietIfUpToDate });
        if (!quietIfUpToDate) showToast('Synced latest changes to Google Drive!');
        return;
      }

      // Download Drive vault so we can safely 2-way merge instead of blindly overwriting!
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`, {
        headers: { Authorization: `Bearer ${state.driveToken}` },
      });
      if (res.status === 401) {
        handleDriveAuthExpired();
        throw new Error('Google Drive session expired — tap 🔄 Sync to reconnect.');
      }
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const rec = await res.json();
      if (!rec.salt || !rec.iv || !rec.ciphertext) throw new Error('Invalid vault on Drive.');
      state.driveFileId = existing.id;

      let savedPw = null;
      try { savedPw = sessionStorage.getItem('smruti_session_pw'); } catch {}

      if (savedPw && state.data) {
        try {
          const dec = await SmrutiCrypto.unlockVault(rec, savedPw);
          const { merged, addedFromRemote, addedMahima, changedLocal, changedRemote } = mergeVaultData(state.data, dec.data);

          if (changedLocal) {
            state.data = merged;
            ensureCollections();
            // Save merged vault locally right away
            const nextRec = await SmrutiCrypto.encryptVault(
              state.data,
              state.cryptoKey,
              state.saltB64,
              state.vaultRecord?.hint || '',
              state.iterations
            );
            await SmrutiStorage.saveVaultRecord(nextRec, state.username);
            state.vaultRecord = nextRec;
            renderAll();
          }

          if (changedRemote || localUpdated > driveUpdated + 2000) {
            await drivePushVault({ silent: quietIfUpToDate });
            if (!quietIfUpToDate) {
              const parts = [];
              if (addedFromRemote > 0) parts.push(`+${addedFromRemote} smruti(s)`);
              if (addedMahima > 0) parts.push(`+${addedMahima} Mahima Vachan(s)`);
              const msg = parts.length
                ? `Merged ${parts.join(', ')} from Drive & synced both ways!`
                : 'Synced latest changes to Google Drive!';
              showToast(msg);
            }
            return;
          }

          if (changedLocal) {
            markSyncedNow();
            const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            updateDriveUI('synced', `Merged at ${t}`);
            if (!quietIfUpToDate) {
              showToast(`Merged from Drive (${state.data.entries.length} smrutis, ${(state.data.mahimaVachano || []).length} Mahima Vachano)!`);
            }
            return;
          }

          markSyncedNow();
          const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          updateDriveUI('synced', `Up to date (${t})`);
          if (!quietIfUpToDate) showToast('Already up to date with Google Drive!');
          return;
        } catch (decErr) {
          // If remote vault uses a different password, fall back to timestamp behavior safely
          console.warn('Could not decrypt remote vault for merge:', decErr);
        }
      }

      // Fallback when session password isn't cached (e.g. Stay unlocked disabled)
      if (driveUpdated > localUpdated + 2000) {
        await SmrutiStorage.saveVaultRecord(rec, state.username);
        state.vaultRecord = rec;
        lockVault('Newer smrutis pulled from Drive! Enter your password to unlock.');
        return;
      }
      if (localUpdated > driveUpdated + 2000) {
        await drivePushVault({ silent: quietIfUpToDate });
        if (!quietIfUpToDate) showToast('Synced latest changes to Google Drive!');
        return;
      }

      markSyncedNow();
      const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updateDriveUI('synced', `Up to date (${t})`);
      if (!quietIfUpToDate) showToast('Already up to date with Google Drive!');
    } catch (err) {
      updateDriveUI('error', 'Sync error');
      if (!quietIfUpToDate) showToast(err.message || 'Could not sync with Drive.');
    }
  }

  async function drivePullVault() {
    if (!state.driveToken) return;
    try {
      updateDriveUI('syncing', 'Checking Google Drive…');
      const existing = await driveFindFile();
      const fileId = existing?.id || null;
      if (!fileId) {
        updateDriveUI('synced', 'No backup on Drive yet');
        return showDriveMsg('No encrypted vault found on Google Drive yet. Click Sync Now first.', false);
      }
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { Authorization: `Bearer ${state.driveToken}` },
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const rec = await res.json();
      if (!rec.salt || !rec.iv || !rec.ciphertext) throw new Error('Drive file is not a valid encrypted vault.');
      await SmrutiStorage.saveVaultRecord(rec, state.username);
      state.vaultRecord = rec;
      state.driveFileId = fileId;
      lockVault('Restored encrypted vault from Google Drive! Enter your password to unlock.');
    } catch (err) {
      updateDriveUI('error', 'Restore failed');
      showDriveMsg(err.message || 'Could not restore from Drive.', false);
    }
  }

  // ---------- Init ----------
  async function init() {
    try { applyTheme(localStorage.getItem('smruti_theme') === 'dark'); } catch {}
    bindEvents();
    let savedUser = '';
    let savedPw = null;
    try {
      savedUser = sessionStorage.getItem('smruti_session_user') || '';
      savedPw = sessionStorage.getItem('smruti_session_pw');
      if (!savedPw) {
        const devPw = localStorage.getItem('smruti_device_pw');
        const devUser = localStorage.getItem('smruti_device_user') || '';
        if (devPw) {
          savedPw = decodeURIComponent(escape(atob(devPw)));
          savedUser = devUser;
          sessionStorage.setItem('smruti_session_pw', savedPw);
          sessionStorage.setItem('smruti_session_user', savedUser);
        }
      }
    } catch {}
    state.username = savedUser;
    state.vaultRecord = await SmrutiStorage.getVaultRecord(savedUser);

    // Auto-unlock on refresh if user kept "Stay unlocked on refresh (this tab only)" checked
    if (state.vaultRecord && savedPw) {
      try {
        const res = await SmrutiCrypto.unlockVault(state.vaultRecord, savedPw);
        state.cryptoKey = res.key;
        state.saltB64 = res.saltB64;
        state.iterations = res.iterations;
        state.data = res.data;
        if (!state.data.entries) state.data.entries = [];
        if (!state.data.settings) state.data.settings = { autoLockMinutes: 5 };
        state.username = savedUser || state.data.settings.username || '';
        state.userEmail = state.data.settings.userEmail || '';
        await onVaultUnlocked();
        return;
      } catch {
        clearSessionUnlock();
      }
    }

    showAuthForm();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Register Service Worker for offline mobile PWA support
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
