(() => {
  if (window.__AETHER_ONLINE_CLEAN__) return;
  window.__AETHER_ONLINE_CLEAN__ = true;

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
    opponent: null,
    finishedAnnounced: false
  };

  let lobbyTimer = null;
  let syncTimer = null;

  const byId = id => document.getElementById(id);

  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function normalizeCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  function setStatus(msg, isError = false) {
    const el = byId('online-status');
    if (!el) return;
    el.style.color = isError ? '#ff6b6b' : '#7dd3fc';
    el.innerHTML = `${msg} — الغرفة الحالية: <strong id="online-active-code">${state.roomCode || '-'}</strong>`;
  }

  function clearTimers() {
    if (lobbyTimer) { clearInterval(lobbyTimer); lobbyTimer = null; }
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
  }

  function openModal() {
    const m = byId('screen-online');
    if (!m) return;
    m.classList.remove('hidden');
    m.style.display = 'flex';
    const nameInput = byId('online-name');
    const saved = localStorage.getItem('aw_pilot_name');
    if (nameInput && !nameInput.value.trim() && saved) nameInput.value = saved;
  }

  function closeModal() {
    clearTimers();
    const m = byId('screen-online');
    if (!m) return;
    m.classList.add('hidden');
    m.style.display = 'none';
  }

  async function sbRequest(path, method = 'GET', body = null) {
    const headers = {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json'
    };
    if (method === 'POST') headers.Prefer = 'resolution=merge-duplicates,return=representation';

    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null
    });
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
    return res.status === 204 ? [] : res.json();
  }

  function ensureControls() {
    const listEl = byId('online-players-list');
    const closeBtn = byId('btn-close-online');
    if (listEl && closeBtn && closeBtn.parentNode && !byId('btn-start-match')) {
      const btn = document.createElement('button');
      btn.id = 'btn-start-match';
      btn.type = 'button';
      btn.className = 'btn primary';
      btn.style.cssText = 'width:100%;margin-top:8px;';
      btn.textContent = 'ابدأ المواجهة داخل الغرفة';
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!state.roomCode) {
          setStatus('ادخل أو أنشئ غرفة أولاً', true);
          return;
        }
        state.matchStarted = true;
        state.isAlive = true;
        state.score = 0;
        state.wave = 1;
        state.finishedAnnounced = false;
        hideResultModal();
        try { await pushState(); await refreshRoom(); } catch (_) {}
        closeModal();
        const home = byId('screen-home');
        if (home) { home.classList.add('hidden'); home.style.display = 'none'; }
        byId('btn-start')?.click();
        updateHud();
      });
      closeBtn.parentNode.insertBefore(btn, closeBtn);
    }

    if (!byId('vs-battle-hud')) {
      const bar = document.createElement('div');
      bar.id = 'vs-battle-hud';
      bar.style.cssText = 'position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:40;display:none;gap:12px;align-items:center;padding:6px 14px;border-radius:999px;background:rgba(9,15,30,0.9);border:1px solid rgba(125,211,252,0.4);color:#fff;font-size:12px;pointer-events:none;';
      bar.innerHTML = '<span id="vs-me">أنت: 0</span><span style="opacity:.6;">VS</span><span id="vs-opp" style="color:#fda4af;">في انتظار منافس...</span><span id="vs-leader" style="color:#fde047;font-weight:700;"></span>';
      document.body.appendChild(bar);
    }

    if (!byId('vs-result-modal')) {
      const modal = document.createElement('div');
      modal.id = 'vs-result-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(2,6,23,0.82);padding:16px;';
      modal.innerHTML = `<div style="width:100%;max-width:400px;background:#0b1426;border:1px solid rgba(56,189,248,0.45);border-radius:16px;padding:20px;color:#f8fafc;text-align:center;">
        <h3 id="vs-result-title" style="margin:0 0 8px;color:#38bdf8;font-size:1.3rem;">نتيجة المواجهة</h3>
        <p id="vs-result-reason" style="margin:0 0 14px;color:#cbd5e1;font-size:0.92rem;"></p>
        <div id="vs-result-scores" style="background:#0f172a;border-radius:10px;padding:10px;margin-bottom:14px;font-size:0.9rem;line-height:1.7;"></div>
        <div style="display:flex;gap:8px;">
          <button id="vs-btn-rematch" type="button" class="btn primary" style="flex:1;">مواجهة جديدة</button>
          <button id="vs-btn-home" type="button" class="btn secondary" style="flex:1;">الرئيسية</button>
        </div>
      </div>`;
      document.body.appendChild(modal);

      byId('vs-btn-rematch')?.addEventListener('click', async () => {
        state.score = 0; state.wave = 1; state.isAlive = true; state.matchStarted = true; state.finishedAnnounced = false;
        hideResultModal();
        try { await pushState(); } catch (_) {}
        byId('screen-over')?.classList.add('hidden');
        byId('btn-start')?.click();
        updateHud();
      });

      byId('vs-btn-home')?.addEventListener('click', () => {
        state.matchStarted = false; state.finishedAnnounced = false;
        clearTimers();
        hideResultModal();
        const hudBar = byId('vs-battle-hud');
        if (hudBar) hudBar.style.display = 'none';
        byId('screen-over')?.classList.add('hidden');
        const home = byId('screen-home');
        if (home) { home.classList.remove('hidden'); home.style.display = ''; }
      });
    }
  }

  function hideResultModal() {
    const m = byId('vs-result-modal');
    if (m) m.style.display = 'none';
  }

  function getLeaderInfo() {
    const me = { name: state.playerName || 'أنت', score: Number(state.score || 0), wave: Number(state.wave || 1), alive: Boolean(state.isAlive) };
    const opp = state.opponent;
    if (!opp) return { isMeWinner: me.alive, winnerName: me.name, reason: me.alive ? 'أنت على قيد الحياة' : 'انتهت محاولتك', me, opp: null };
    const oppAlive = opp.is_alive !== false;
    const oppScore = Number(opp.score || 0);
    if (me.alive && !oppAlive) return { isMeWinner: true, winnerName: me.name, reason: 'بقيت على قيد الحياة بينما تحطم المنافس', me, opp };
    if (!me.alive && oppAlive) return { isMeWinner: false, winnerName: opp.player_name || 'المنافس', reason: 'المنافس ما زال على قيد الحياة', me, opp };
    if (me.score > oppScore) return { isMeWinner: true, winnerName: me.name, reason: `نقاط أعلى (${me.score} مقابل ${oppScore})`, me, opp };
    if (oppScore > me.score) return { isMeWinner: false, winnerName: opp.player_name || 'المنافس', reason: `نقاط المنافس أعلى (${oppScore} مقابل ${me.score})`, me, opp };
    return { isMeWinner: null, winnerName: 'تعادل', reason: `تعادل في النقاط (${me.score})`, me, opp };
  }

  function updateHud() {
    const bar = byId('vs-battle-hud');
    if (!bar) return;
    if (!state.roomCode || !state.matchStarted) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    const info = getLeaderInfo();
    if (byId('vs-me')) byId('vs-me').textContent = `${info.me.name}: ${info.me.score} (موجة ${info.me.wave})`;
    if (byId('vs-opp')) byId('vs-opp').textContent = info.opp ? `${info.opp.player_name}: ${info.opp.score ?? 0}${info.opp.is_alive === false ? ' [متحطم]' : ''}` : 'في انتظار منافس...';
    if (byId('vs-leader')) byId('vs-leader').textContent = info.isMeWinner === true ? '• متقدم' : info.isMeWinner === false ? '• المنافس متقدم' : '• متعادل';
  }

  function checkEndResult() {
    if (!state.matchStarted || state.finishedAnnounced) return;
    const oppDead = state.opponent && state.opponent.is_alive === false;
    if (!state.isAlive && !oppDead) return;
    state.finishedAnnounced = true;
    const info = getLeaderInfo();
    if (byId('vs-result-title')) byId('vs-result-title').textContent = info.isMeWinner === true ? `🏆 فزت أنت (${info.me.name})!` : info.isMeWinner === false ? `🥇 الفائز: ${info.winnerName}` : '🤝 تعادل';
    if (byId('vs-result-reason')) byId('vs-result-reason').textContent = info.reason;
    if (byId('vs-result-scores')) {
      byId('vs-result-scores').innerHTML = `<div>${info.me.name} (أنت): <b>${info.me.score}</b> نقطة — موجة ${info.me.wave}</div>` +
        (info.opp ? `<div>${info.opp.player_name}: <b>${info.opp.score ?? 0}</b> نقطة — موجة ${info.opp.wave ?? 1}</div>` : '<div>لا يوجد منافس مسجل</div>');
    }
    const m = byId('vs-result-modal');
    if (m) m.style.display = 'flex';
  }

  async function pushState() {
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
    try {
      const rows = await sbRequest(`${TABLE}?room_code=eq.${encodeURIComponent(state.roomCode)}&order=score.desc,id.asc`);
      state.players = Array.isArray(rows) ? rows : [];
      state.opponent = state.players.find(r => r.player_name !== state.playerName) || null;

      if (!state.matchStarted && state.players.some(r => r.match_started)) {
        state.matchStarted = true;
        state.finishedAnnounced = false;
        closeModal();
        const home = byId('screen-home');
        if (home) { home.classList.add('hidden'); home.style.display = 'none'; }
        byId('btn-start')?.click();
      }

      const listEl = byId('online-players-list');
      if (listEl) {
        listEl.innerHTML = state.players.map(r => {
          const isMe = r.player_name === state.playerName;
          return `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;margin-bottom:6px;border-radius:8px;background:${isMe ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.06)'};font-size:13px;"><span>${r.player_name}${isMe ? ' (أنت)' : ' (منافس)'}</span><strong>نقاط: ${r.score ?? 0}</strong></div>`;
        }).join('');
      }

      updateHud();
      checkEndResult();
    } catch (err) {
      setStatus(`تعذر تحديث الغرفة: ${err.message}`, true);
    }
  }

  function startLoops() {
    clearTimers();
    lobbyTimer = setInterval(refreshRoom, 1100);
    syncTimer = setInterval(async () => {
      const scoreEl = byId('ui-score');
      const waveEl = byId('ui-wave');
      const overEl = byId('screen-over');
      if (scoreEl) state.score = Number(scoreEl.textContent.replace(/[^\d]/g, '') || 0);
      if (waveEl) state.wave = Number(waveEl.textContent.replace(/[^\d]/g, '') || 1);
      if (overEl && !overEl.classList.contains('hidden')) state.isAlive = false;
      updateHud();
      checkEndResult();
      try { await pushState(); } catch (_) {}
    }, 350);
  }

  async function enterRoom(isCreate) {
    ensureControls();
    const nameInput = byId('online-name');
    const codeInput = byId('online-code');
    const name = ((nameInput && nameInput.value) || localStorage.getItem('aw_pilot_name') || `طيار_${Math.floor(100 + Math.random() * 900)}`).trim();
    localStorage.setItem('aw_pilot_name', name);
    if (nameInput && !nameInput.value.trim()) nameInput.value = name;

    let code = normalizeCode(codeInput && codeInput.value);
    if (!code) {
      if (!isCreate) { setStatus('اكتب كود الغرفة الأول للدخول', true); return; }
      code = genCode();
    }
    if (codeInput) codeInput.value = code;

    state.roomCode = code;
    state.playerName = name;
    state.matchStarted = false;
    state.isAlive = true;
    state.score = 0;
    state.wave = 1;
    state.finishedAnnounced = false;
    hideResultModal();

    setStatus('جاري الدخول إلى الغرفة...');
    try {
      await pushState();
      await refreshRoom();
      setStatus(state.opponent ? `أنت والمنافس (${state.opponent.player_name}) في الغرفة ${code}` : `أنت في الغرفة ${code} — خلي صاحبك يدخل بنفس الكود`);
      startLoops();
    } catch (err) {
      setStatus(`خطأ الاتصال: ${err.message}`, true);
    }
  }

  window.addEventListener('pointermove', (e) => {
    if (!state.roomCode) return;
    state.xRatio = Math.max(0.05, Math.min(0.95, e.clientX / (window.innerWidth || 1)));
    state.yRatio = Math.max(0.1, Math.min(0.95, e.clientY / (window.innerHeight || 1)));
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'btn-online' || t.closest?.('#btn-online')) { e.preventDefault(); ensureControls(); openModal(); }
    else if (t.id === 'btn-close-online' || t.closest?.('#btn-close-online')) { e.preventDefault(); closeModal(); }
    else if (t.id === 'btn-create-room' || t.closest?.('#btn-create-room')) { e.preventDefault(); e.stopPropagation(); enterRoom(true); }
    else if (t.id === 'btn-join-room' || t.closest?.('#btn-join-room')) { e.preventDefault(); e.stopPropagation(); enterRoom(false); }
  }, true);

  window.AetherOnline = state;
})();
