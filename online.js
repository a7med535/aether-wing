(() => {
  const SUPABASE_URL = 'https://ndtjuagmwugczhzumwro.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdGp1YWdtd3VnY3poenVtd3JvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQyNTc4NjEsImV4cCI6MjA3OTgzMzg2MX0.rU9gI2M_0kL1w8gF3vP4mQ6xR9tY2nB5cV8zA1sD4fE';

  let activeRoomCode = '';
  let activePlayerName = '';
  let pollTimer = null;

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

  function setStatus(msg, isError = false) {
    const statusEl = byId('online-status');
    if (!statusEl) return;
    statusEl.style.color = isError ? '#ff6b6b' : '#7dd3fc';
    const roomText = activeRoomCode || '-';
    statusEl.innerHTML = `${msg} — الغرفة الحالية: <strong id="online-active-code">${roomText}</strong>`;
  }

  async function sbRequest(path, method = 'GET', body = null) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': method === 'POST' ? 'resolution=merge-duplicates,return=representation' : ''
      },
      body: body ? JSON.stringify(body) : null
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || `HTTP ${res.status}`);
    }

    if (res.status === 204) return [];
    return res.json();
  }

  async function renderRoomPlayers() {
    const listEl = byId('online-players-list');
    if (!activeRoomCode || !listEl) return;

    try {
      const rows = await sbRequest(
        `online_players?room_code=eq.${encodeURIComponent(activeRoomCode)}&order=score.desc,id.asc`
      );

      if (!rows.length) {
        listEl.innerHTML = '<div style="font-size:12px;opacity:.75;">لا يوجد لاعبون في الغرفة بعد</div>';
        return;
      }

      listEl.innerHTML = rows.map(r => {
        const isMe = r.player_name === activePlayerName;
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;margin-bottom:6px;border-radius:8px;background:${isMe ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.06)'};font-size:13px;">
            <span>${r.player_name || 'لاعب'}${isMe ? ' (أنت)' : ''}</span>
            <strong>نقاط: ${r.score ?? 0}</strong>
          </div>
        `;
      }).join('');
    } catch (err) {
      setStatus(`تعذر جلب اللاعبين: ${err.message}`, true);
    }
  }

  async function enterRoom(isCreate) {
    const nameInput = byId('online-name');
    const codeInput = byId('online-code');

    const name = ((nameInput && nameInput.value) || localStorage.getItem('aw_pilot_name') || 'طيار').trim() || 'طيار';
    localStorage.setItem('aw_pilot_name', name);
    activePlayerName = name;

    let code = ((codeInput && codeInput.value) || '').trim().toUpperCase();
    if (isCreate || !code) {
      code = genCode();
      if (codeInput) codeInput.value = code;
    }

    activeRoomCode = code;
    setStatus('جاري الاتصال بقاعدة البيانات...');

    try {
      const bestScore = Number(localStorage.getItem('aw_best') || 0);
      await sbRequest('online_players?on_conflict=room_code,player_name', 'POST', {
        room_code: code,
        player_name: name,
        score: bestScore,
        updated_at: new Date().toISOString()
      });

      setStatus(`متصل بالغرفة ${code}`);
      await renderRoomPlayers();

      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(async () => {
        const currentBest = Number(localStorage.getItem('aw_best') || 0);
        try {
          await sbRequest('online_players?on_conflict=room_code,player_name', 'POST', {
            room_code: activeRoomCode,
            player_name: activePlayerName,
            score: currentBest,
            updated_at: new Date().toISOString()
          });
        } catch (_) {}
        await renderRoomPlayers();
      }, 2500);
    } catch (err) {
      setStatus(`خطأ الاتصال: ${err.message}`, true);
    }
  }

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
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }
  }, true);
})();