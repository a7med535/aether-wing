(() => {
  if (window.__AETHER_ONLINE_DUEL_V5__) return;
  window.__AETHER_ONLINE_DUEL_V5__ = true;

  const SUPABASE_URL = 'https://ndtjuagmwugczhzumwro.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdGp1YWdtd3VnY3poenVtd3JvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNDkwNjUsImV4cCI6MjExMTcyNTA2NX0.sccB_oYJWwRApuCdipQGnuwnozTz1Rq0wZWVU9VKXro';
  const TABLE = 'online_players';

  const state = {
    roomCode: '',
    playerName: '',
    matchStarted: false,
    isAlive: true,
    score: 0,
    level: 1,
    wave: 1,
    xRatio: 0.5,
    yRatio: 0.85,
    players: [],
    opponent: null,
    myDeathReported: false,
    resultShown: false
  };

  let lobbyTimer = null;
  let syncTimer = null;

  const byId = id => document.getElementById(id);

  function hasInternet() {
    return typeof navigator === 'undefined' ? true : Boolean(navigator.onLine);
  }

  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function normalizeCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  function parseWaveNumber(text) {
    const raw = String(text || '').trim();
    const firstPart = raw.split('/')[0];
    const num = Number(firstPart.replace(/[^\d]/g, ''));
    return num > 0 ? num : 1;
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

  function clearShake() {
    document.body.style.transform = '';
    const stage = byId('stage');
    if (stage) stage.style.transform = '';
  }

  function disableOnlineBecauseOffline(reasonText = 'وضع الأونلاين متاح فقط عند وجود اتصال بالإنترنت. اللعب الفردي يعمل عادي أوفلاين.') {
    state.matchStarted = false;
    state.roomCode = '';
    clearTimers();
    const hudBar = byId('vs-battle-hud');
    if (hudBar) hudBar.style.display = 'none';
    setStatus(reasonText, true);
  }

  function openOnlineModal() {
    ensureUI();
    const m = byId('screen-online');
    if (!m) return;
    m.classList.remove('hidden');
    m.style.display = 'flex';

    const nameInput = byId('online-name');
    const saved = localStorage.getItem('aw_pilot_name');
    if (nameInput && !nameInput.value.trim() && saved) nameInput.value = saved;

    if (!hasInternet()) {
      disableOnlineBecauseOffline('لا يوجد إنترنت حالياً — المواجهة الأونلاين تعمل بالنت فقط، ويمكنك لعب الفردي عادي.');
    } else {
      setStatus('متصل بالإنترنت — أنشئ غرفة أو ادخل بكود الغرفة');
    }
  }

  function closeOnlineModal() {
    const m = byId('screen-online');
    if (!m) return;
    m.classList.add('hidden');
    m.style.display = 'none';
    if (!state.matchStarted) {
      clearTimers();
    }
  }

  function hideResultModal() {
    const m = byId('vs-result-modal');
    if (m) m.style.display = 'none';
  }

  async function sbRequest(path, method = 'GET', body = null) {
    if (!hasInternet()) {
      throw new Error('لا يوجد اتصال بالإنترنت');
    }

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

  function ensureUI() {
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

        if (!hasInternet()) {
          disableOnlineBecauseOffline('لا يمكن بدء المواجهة الأونلاين بدون إنترنت.');
          return;
        }

        if (!state.roomCode) {
          setStatus('أنشئ غرفة أو ادخل بكود الغرفة أولاً', true);
          return;
        }
        state.matchStarted = true;
        state.isAlive = true;
        state.score = 0;
        state.level = 1;
        state.wave = 1;
        state.myDeathReported = false;
        state.resultShown = false;
        hideResultModal();
        clearShake();
        try {
          await pushState();
          await refreshRoom();
        } catch (_) {}
        startMatchForMe();
      });
      closeBtn.parentNode.insertBefore(btn, closeBtn);
    }

    if (!byId('vs-battle-hud')) {
      const bar = document.createElement('div');
      bar.id = 'vs-battle-hud';
      bar.style.cssText = 'position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:45;display:none;gap:12px;align-items:center;padding:6px 14px;border-radius:999px;background:rgba(9,15,30,0.92);border:1px solid rgba(125,211,252,0.45);color:#fff;font-size:12px;pointer-events:none;';
      bar.innerHTML = '<span id="vs-me">أنت: 0</span><span style="opacity:.6;">VS</span><span id="vs-opp" style="color:#fda4af;">في انتظار منافس...</span><span id="vs-status-tag" style="color:#fde047;font-weight:700;"></span>';
      document.body.appendChild(bar);
    }

    if (!byId('vs-result-modal')) {
      const modal = document.createElement('div');
      modal.id = 'vs-result-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;background:rgba(2,6,23,0.85);padding:16px;';
      modal.innerHTML = `<div style="width:100%;max-width:410px;background:#0b1426;border:1px solid rgba(56,189,248,0.5);border-radius:16px;padding:20px;color:#f8fafc;text-align:center;">
        <h3 id="vs-res-heading" style="margin:0 0 8px;font-size:1.35rem;">النتيجة</h3>
        <p id="vs-res-detail" style="margin:0 0 14px;color:#cbd5e1;font-size:0.95rem;"></p>
        <div id="vs-res-board" style="background:#0f172a;border-radius:10px;padding:10px;margin-bottom:14px;font-size:0.9rem;line-height:1.75;"></div>
        <div style="display:flex;gap:8px;">
          <button id="vs-rematch-btn" type="button" class="btn primary" style="flex:1;">مواجهة جديدة</button>
          <button id="vs-home-btn" type="button" class="btn secondary" style="flex:1;">القائمة الرئيسية</button>
        </div>
      </div>`;
      document.body.appendChild(modal);

      byId('vs-rematch-btn')?.addEventListener('click', async () => {
        if (!hasInternet()) {
          disableOnlineBecauseOffline('انقطع الإنترنت — الأونلاين متاح بالنت فقط.');
          hideResultModal();
          return;
        }
        state.score = 0;
        state.level = 1;
        state.wave = 1;
        state.isAlive = true;
        state.matchStarted = true;
        state.myDeathReported = false;
        state.resultShown = false;
        hideResultModal();
        clearShake();
        try { await pushState(); } catch (_) {}
        startMatchForMe();
      });

      byId('vs-home-btn')?.addEventListener('click', () => {
        state.matchStarted = false;
        state.myDeathReported = false;
        state.resultShown = false;
        clearTimers();
        hideResultModal();
        clearShake();
        const hudBar = byId('vs-battle-hud');
        if (hudBar) hudBar.style.display = 'none';
        byId('screen-over')?.classList.add('hidden');
        const home = byId('screen-home');
        if (home) { home.classList.remove('hidden'); home.style.display = ''; }
      });
    }
  }

  function startMatchForMe() {
    closeOnlineModal();
    const home = byId('screen-home');
    if (home) { home.classList.add('hidden'); home.style.display = 'none'; }
    byId('screen-over')?.classList.add('hidden');
    byId('btn-start')?.click();
    updateHud();
  }

  function judgeMatch() {
    const me = {
      name: state.playerName || 'أنت',
      score: Number(state.score || 0),
      level: Number(state.level || 1),
      wave: Number(state.wave || 1),
      alive: Boolean(state.isAlive)
    };
    const opp = state.opponent
      ? {
          name: state.opponent.player_name || 'المنافس',
          score: Number(state.opponent.score || 0),
          wave: Number(state.opponent.wave || 1),
          alive: state.opponent.is_alive !== false
        }
      : null;

    if (!opp) {
      if (!me.alive) {
        return { iWon: false, heading: '❌ خسرت', detail: 'تحطمت طائرتك وانتهت محاولتك.', me, opp: null };
      }
      return { iWon: true, heading: '⚡ على قيد الحياة', detail: `نقاطك الحالية: ${me.score}`, me, opp: null };
    }

    if (!me.alive && opp.alive) {
      return {
        iWon: false,
        heading: `❌ خسرت — ${opp.name} هو اللي كسب`,
        detail: `تحطمت طائرتك أولاً بينما ${opp.name} ما زال حياً (${opp.score} نقطة مقابل ${me.score}).`,
        me,
        opp
      };
    }

    if (me.alive && !opp.alive) {
      return {
        iWon: true,
        heading: `🏆 أنت كسبت — ${opp.name} خسر`,
        detail: `${opp.name} تحطم وأنت ما زلت على قيد الحياة (${me.score} نقطة مقابل ${opp.score}).`,
        me,
        opp
      };
    }

    if (!me.alive && !opp.alive) {
      if (me.score > opp.score) {
        return {
          iWon: true,
          heading: '🏆 أنت كسبت بالنقاط',
          detail: `النتيجة النهائية: ${me.score} نقطة لك مقابل ${opp.score} للمنافس.`,
          me,
          opp
        };
      }
      if (opp.score > me.score) {
        return {
          iWon: false,
          heading: `❌ خسرت — ${opp.name} كسب بالنقاط`,
          detail: `النتيجة النهائية: ${opp.name} جاب ${opp.score} نقطة وأنت ${me.score} نقطة.`,
          me,
          opp
        };
      }
      return {
        iWon: null,
        heading: '🤝 تعادل',
        detail: `الاتنين بنفس النقاط (${me.score}) والاتنين انتهوا.`,
        me,
        opp
      };
    }

    if (me.score > opp.score) {
      return { iWon: true, heading: 'متقدم بالنقاط', detail: `${me.score} مقابل ${opp.score}`, me, opp };
    }
    if (opp.score > me.score) {
      return { iWon: false, heading: 'المنافس متقدم بالنقاط', detail: `${opp.score} مقابل ${me.score}`, me, opp };
    }
    return { iWon: null, heading: 'متعادلين', detail: `${me.score} مقابل ${opp.score}`, me, opp };
  }

  function updateHud() {
    const bar = byId('vs-battle-hud');
    if (!bar) return;
    if (!state.roomCode || !state.matchStarted || !hasInternet()) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    const j = judgeMatch();
    if (byId('vs-me')) byId('vs-me').textContent = `${j.me.name}: ${j.me.score} (${j.me.alive ? 'حي' : 'مات'})`;
    if (byId('vs-opp')) {
      byId('vs-opp').textContent = j.opp
        ? `${j.opp.name}: ${j.opp.score} (${j.opp.alive ? 'حي' : 'مات'})`
        : 'في انتظار منافس...';
    }
    if (byId('vs-status-tag')) {
      byId('vs-status-tag').textContent = j.iWon === true ? '• متقدم' : j.iWon === false ? '• متأخر' : '• تعادل';
    }
  }

  function presentEndResultIfNeeded() {
    if (!state.matchStarted || state.resultShown) return;
    const oppDied = state.opponent && state.opponent.is_alive === false;
    if (state.isAlive && !oppDied) return;

    const j = judgeMatch();
    state.resultShown = true;
    clearShake();

    byId('screen-over')?.classList.add('hidden');

    const headingEl = byId('vs-res-heading');
    const detailEl = byId('vs-res-detail');
    const boardEl = byId('vs-res-board');
    const modal = byId('vs-result-modal');

    if (headingEl) {
      headingEl.textContent = j.heading;
      headingEl.style.color = j.iWon === true ? '#4ade80' : j.iWon === false ? '#f87171' : '#facc15';
    }
    if (detailEl) detailEl.textContent = j.detail;
    if (boardEl) {
      boardEl.innerHTML =
        `<div><b>${j.me.name} (أنت):</b> ${j.me.score} نقطة • ليفل ${j.me.level} • موجة ${j.me.wave} • ${j.me.alive ? 'حي' : 'خسر/مات'}</div>` +
        (j.opp
          ? `<div><b>${j.opp.name} (المنافس):</b> ${j.opp.score} نقطة • موجة ${j.opp.wave} • ${j.opp.alive ? 'حي' : 'خسر/مات'}</div>`
          : '<div>لا يوجد منافس في الغرفة</div>');
    }
    if (modal) modal.style.display = 'flex';
  }

  async function pushState() {
    if (!hasInternet()) {
      disableOnlineBecauseOffline();
      return;
    }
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
    if (!hasInternet()) {
      disableOnlineBecauseOffline();
      return;
    }
    if (!state.roomCode) return;
    try {
      const rows = await sbRequest(`${TABLE}?room_code=eq.${encodeURIComponent(state.roomCode)}&order=score.desc,id.asc`);
      state.players = Array.isArray(rows) ? rows : [];
      state.opponent = state.players.find(r => r.player_name !== state.playerName) || null;

      const onlineModalVisible = Boolean(byId('screen-online') && !byId('screen-online').classList.contains('hidden'));
      if (!state.matchStarted && onlineModalVisible && state.players.some(r => r.match_started)) {
        state.matchStarted = true;
        state.isAlive = true;
        state.score = 0;
        state.level = 1;
        state.wave = 1;
        state.myDeathReported = false;
        state.resultShown = false;
        hideResultModal();
        startMatchForMe();
      }

      const listEl = byId('online-players-list');
      if (listEl) {
        listEl.innerHTML = state.players.map(r => {
          const isMe = r.player_name === state.playerName;
          const aliveText = r.is_alive === false ? 'مات' : 'جاهز/حي';
          return `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;margin-bottom:6px;border-radius:8px;background:${isMe ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.06)'};font-size:13px;"><span>${r.player_name}${isMe ? ' (أنت)' : ' (منافس)'} • <small>${aliveText}</small></span><strong>نقاط: ${r.score ?? 0}</strong></div>`;
        }).join('');
      }

      updateHud();
      presentEndResultIfNeeded();
    } catch (err) {
      if (!hasInternet()) disableOnlineBecauseOffline();
      else setStatus(`تعذر تحديث الغرفة: ${err.message}`, true);
    }
  }

  function startLoops() {
    clearTimers();
    if (!hasInternet()) {
      disableOnlineBecauseOffline();
      return;
    }

    lobbyTimer = setInterval(refreshRoom, 900);
    syncTimer = setInterval(async () => {
      if (!hasInternet()) {
        disableOnlineBecauseOffline();
        return;
      }

      const scoreEl = byId('ui-score');
      const levelEl = byId('ui-level');
      const waveEl = byId('ui-wave');
      const overEl = byId('screen-over');
      const livesEl = byId('ui-lives');

      if (scoreEl) state.score = Number(scoreEl.textContent.replace(/[^\d]/g, '') || 0);
      if (levelEl) state.level = Number(levelEl.textContent.replace(/[^\d]/g, '') || 1);
      if (waveEl) state.wave = parseWaveNumber(waveEl.textContent);

      const overVisible = Boolean(overEl && !overEl.classList.contains('hidden'));
      const noLives = Boolean(livesEl && livesEl.textContent.trim().length === 0);
      if (overVisible || noLives) {
        state.isAlive = false;
      }

      updateHud();
      presentEndResultIfNeeded();

      try {
        await pushState();
        if (!state.isAlive) state.myDeathReported = true;
      } catch (_) {}
    }, 300);
  }

  async function enterRoom(isCreate) {
    ensureUI();
    clearShake();

    if (!hasInternet()) {
      disableOnlineBecauseOffline('الأونلاين يعمل بالإنترنت فقط — شغّل النت أو العب اللعب الفردي عادي.');
      return;
    }

    const nameInput = byId('online-name');
    const codeInput = byId('online-code');

    const name = ((nameInput && nameInput.value) || localStorage.getItem('aw_pilot_name') || `طيار_${Math.floor(100 + Math.random() * 900)}`).trim();
    localStorage.setItem('aw_pilot_name', name);
    if (nameInput && !nameInput.value.trim()) nameInput.value = name;

    let code = normalizeCode(codeInput && codeInput.value);
    if (!code) {
      if (!isCreate) {
        setStatus('اكتب كود الغرفة الأول عشان تدخل مع صاحبك', true);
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
    state.level = 1;
    state.wave = 1;
    state.myDeathReported = false;
    state.resultShown = false;
    hideResultModal();

    setStatus('جاري الدخول إلى الغرفة...');
    try {
      await pushState();
      await refreshRoom();
      setStatus(
        state.opponent
          ? `أنت والمنافس (${state.opponent.player_name}) في الغرفة ${code} — اضغط ابدأ المواجهة`
          : `أنت داخل الغرفة ${code} — خلي صاحبك يكتب الكود ويعمل دخول غرفة`
      );
      startLoops();
    } catch (err) {
      if (!hasInternet()) disableOnlineBecauseOffline();
      else setStatus(`خطأ الاتصال: ${err.message}`, true);
    }
  }

  window.addEventListener('offline', () => {
    disableOnlineBecauseOffline('انقطع الإنترنت — تم إيقاف الأونلاين مؤقتاً واللعب الفردي مستمر عادي.');
  });

  window.addEventListener('online', () => {
    const m = byId('screen-online');
    if (m && !m.classList.contains('hidden')) {
      setStatus('عاد الاتصال بالإنترنت — يمكنك إنشاء غرفة أو الانضمام الآن');
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!state.roomCode || !hasInternet()) return;
    state.xRatio = Math.max(0.05, Math.min(0.95, e.clientX / (window.innerWidth || 1)));
    state.yRatio = Math.max(0.1, Math.min(0.95, e.clientY / (window.innerHeight || 1)));
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'btn-online' || t.closest?.('#btn-online')) {
      e.preventDefault();
      openOnlineModal();
    } else if (t.id === 'btn-close-online' || t.closest?.('#btn-close-online')) {
      e.preventDefault();
      closeOnlineModal();
    } else if (t.id === 'btn-create-room' || t.closest?.('#btn-create-room')) {
      e.preventDefault();
      e.stopPropagation();
      enterRoom(true);
    } else if (t.id === 'btn-join-room' || t.closest?.('#btn-join-room')) {
      e.preventDefault();
      e.stopPropagation();
      enterRoom(false);
    }
  }, true);

  window.AetherOnline = state;
})();