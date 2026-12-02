(() => {
  if (window.__AETHER_ONLINE_JS_V2__) return;
  window.__AETHER_ONLINE_JS_V2__ = true;

  const SUPABASE_URL = 'https://ndtjuagmwugczhzumwro.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdGp1YWdtd3VnY3poenVtd3JvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNDkwNjUsImV4cCI6MjExMTcyNTA2NX0.sccB_oYJWwRApuCdipQGnuwnozTz1Rq0wZWVU9VKXro';
  const TABLE = 'online_players';

  const state = {
    roomCode: '',
    playerName: '',
    matchStarted: false,
    isAlive: true,
    score: 0,
    wave: 1,
    xRatio: 0.5,
    yRatio: 0.85,
    players: [],
    opponent: null
  };

  let lobbyTimer = null;
  let syncTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function normalizeCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  function setStatus(msg, isError = false) {
    const statusEl = byId('online-status');
    if (!statusEl) return;
    statusEl.style.color = isError ? '#ff6b6b' : '#7dd3fc';
    statusEl.innerHTML = `${msg} — الغرفة الحالية: <strong id="online-active-code">${state.roomCode || '-'}</strong>`;
  }

  async function sbRequest(path, method = 'GET', body = null) {
    const headers = {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json'
    };
    if (method === 'POST') {
      headers['Prefer'] = 'resolution=merge-duplicates,return=representation';
    }

    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || `HTTP ${res.status}`);
    }
    if (res.status === 204) return [];
    return res.json();
  }

  function ensureStartButton() {
    const listEl = byId('online-players-list');
    if (!listEl || byId('btn-start-match')) return;

    const btn = document.createElement('button');
    btn.id = 'btn-start-match';
    btn.type = 'button';
    btn.className = 'btn primary';
    btn.style.cssText = 'width:100%;margin-top:8px;';
    btn.textContent = 'ابدأ المواجهة داخل الغرفة';
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.matchStarted = true;
      state.isAlive = true;
      state.score = 0;
      state.wave = 1;
      try {
        await pushMyState();
      } catch (_) {}
      launchMatchUI();
    });

    const closeBtn = byId('btn-close-online');
    if (closeBtn && closeBtn.parentNode) {
      closeBtn.parentNode.insertBefore(btn, closeBtn);
    }
  }

  function ensureBattleHud() {
    if (byId('vs-battle-hud')) return;
    const bar = document.createElement('div');
    bar.id = 'vs-battle-hud';
    bar.style.cssText = [
      'position:fixed',
      'top:56px',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:35',
      'display:none',
      'gap:14px',
      'align-items:center',
      'padding:6px 14px',
      'border-radius:999px',
      'background:rgba(9,15,30,0.85)',
      'border:1px solid rgba(125,211,252,0.35)',
      'color:#fff',
      'font-size:12px',
      'pointer-events:none'
    ].join(';');
    bar.innerHTML = `
      <span id="vs-me">أنت: 0</span>
      <span style="opacity:.5;">VS</span>
      <span id="vs-opp" style="color:#fda4af;">في انتظار منافس...</span>
    `;
    document.body.appendChild(bar);
  }

  function updateBattleHud() {
    const bar = byId('vs-battle-hud');
    if (!bar) return;
    if (!state.roomCode || !state.matchStarted) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    const meEl = byId('vs-me');
    const oppEl = byId('vs-opp');
    if (meEl) meEl.textContent = `${state.playerName}: ${state.score} (موجة ${state.wave})`;
    if (oppEl) {
      if (state.opponent) {
        const statusTag = state.opponent.is_alive ? '' : ' [خرج/تحطم]';
        oppEl.textContent = `${state.opponent.player_name}: ${state.opponent.score ?? 0}${statusTag}`;
      } else {
        oppEl.textContent = 'في انتظار منافس بنفس الكود...';
      }
    }
  }

  function launchMatchUI() {
    const onlineScreen = byId('screen-online');
    if (onlineScreen) {
      onlineScreen.classList.add('hidden');
      onlineScreen.style.setProperty('display', 'none', 'important');
    }
    const homeScreen = byId('screen-home');
    if (homeScreen) {
      homeScreen.classList.add('hidden');
      homeScreen.style.setProperty('display', 'none', 'important');
    }
    const startBtn = byId('btn-start');
    if (startBtn) {
      startBtn.click();
    }
    updateBattleHud();
  }

  async function pushMyState() {
    if (!state.roomCode || !state.playerName) return;
    await sbRequest(`${TABLE}?on_conflict=room_code,player_name`, 'POST', {
      room_code: state.roomCode,
      player_name: state.playerName,
      score: Number(state.score || 0),
      wave: Number(state.wave || 1),
      x: Number(state.xRatio.toFixed(3)),
      y: Number(state.yRatio.toFixed(3)),
      is_alive: Boolean(state.isAlive),
      match_started: Boolean(state.matchStarted),
      updated_at: new Date().toISOString()
    });
  }

  async function refreshRoom() {
    if (!state.roomCode) return;
    const listEl = byId('online-players-list');
    try {
      const rows = await sbRequest(
        `${TABLE}?room_code=eq.${encodeURIComponent(state.roomCode)}&order=score.desc,id.asc`
      );
      state.players = Array.isArray(rows) ? rows : [];
      state.opponent = state.players.find(r => r.player_name !== state.playerName) || null;

      if (!state.matchStarted && state.players.some(r => r.match_started)) {
        state.matchStarted = true;
        launchMatchUI();
      }

      if (listEl) {
        listEl.innerHTML = state.players.map(r => {
          const isMe = r.player_name === state.playerName;
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;margin-bottom:6px;border-radius:8px;background:${isMe ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.06)'};font-size:13px;">
              <span>${r.player_name}${isMe ? ' (أنت)' : ' (منافس)'}</span>
              <strong>نقاط: ${r.score ?? 0}</strong>
            </div>
          `;
        }).join('');
      }

      updateBattleHud();
    } catch (err) {
      setStatus(`تعذر تحديث الغرفة: ${err.message}`, true);
    }
  }

  function startLoops() {
    if (lobbyTimer) clearInterval(lobbyTimer);
    if (syncTimer) clearInterval(syncTimer);

    lobbyTimer = setInterval(refreshRoom, 1200);
    syncTimer = setInterval(async () => {
      const scoreEl = byId('ui-score');
      const waveEl = byId('ui-wave');
      const overScreen = byId('screen-over');

      if (scoreEl) state.score = Number(scoreEl.textContent.replace(/[^\d]/g, '') || 0);
      if (waveEl) state.wave = Number(waveEl.textContent.replace(/[^\d]/g, '') || 1);
      if (overScreen && !overScreen.classList.contains('hidden')) {
        state.isAlive = false;
      }

      try {
        await pushMyState();
      } catch (_) {}
    }, 250);
  }

  async function enterRoom(isCreate) {
    ensureStartButton();
    ensureBattleHud();

    const nameInput = byId('online-name');
    const codeInput = byId('online-code');

    const name = ((nameInput && nameInput.value) || localStorage.getItem('aw_pilot_name') || 'طيار').trim() || 'طيار';
    localStorage.setItem('aw_pilot_name', name);
    if (nameInput && !nameInput.value.trim()) nameInput.value = name;

    let code = normalizeCode(codeInput && codeInput.value);
    if (!code) {
      if (!isCreate) {
        setStatus('اكتب كود الغرفة الأول للدخول', true);
        return;
      }
      code = genCode();
    }
    if (codeInput) codeInput.value = code;

    state.roomCode = code;
    state.playerName = name;
    state.matchStarted = false;
    state.isAlive = true;
    state.score = 0;
    state.wave = 1;

    setStatus('جاري الدخول إلى الغرفة...');

    try {
      await pushMyState();
      await refreshRoom();
      setStatus(`أنت داخل الغرفة ${code} — شارك الكود مع منافسك`);
      startLoops();
    } catch (err) {
      setStatus(`خطأ الاتصال: ${err.message}`, true);
    }
  }

  function updatePointerRatio(clientX, clientY) {
    if (!state.roomCode) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    state.xRatio = Math.max(0.05, Math.min(0.95, clientX / w));
    state.yRatio = Math.max(0.1, Math.min(0.95, clientY / h));
  }

  window.addEventListener('pointermove', (e) => updatePointerRatio(e.clientX, e.clientY), { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches[0]) {
      updatePointerRatio(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;

    if (t.id === 'btn-create-room' || (t.closest && t.closest('#btn-create-room'))) {
      e.preventDefault();
      e.stopPropagation();
      enterRoom(true);
    } else if (t.id === 'btn-join-room' || (t.closest && t.closest('#btn-join-room'))) {
      e.preventDefault();
      e.stopPropagation();
      enterRoom(false);
    } else if (t.id === 'btn-close-online' || (t.closest && t.closest('#btn-close-online'))) {
      if (lobbyTimer) clearInterval(lobbyTimer);
      if (syncTimer) clearInterval(syncTimer);
    }
  }, true);

  window.AetherOnline = state;
})();
