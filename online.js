(() => {
  const SUPABASE_URL = 'https://ndtjuagmwugczhzumwro.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdGp1YWdtd3VnY3poenVtd3JvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQyNTc4NjEsImV4cCI6MjA3OTgzMzg2MX0.rU9gI2M_0kL1w8gF3vP4mQ6xR9tY2nB5cV8zA1sD4fE';

  const btnOnline = document.getElementById('btn-online');
  const screenOnline = document.getElementById('screen-online');
  const btnCloseOnline = document.getElementById('btn-close-online');
  const btnCreateRoom = document.getElementById('btn-create-room');
  const btnJoinRoom = document.getElementById('btn-join-room');
  const inputName = document.getElementById('online-name');
  const inputCode = document.getElementById('online-code');
  const activeCodeEl = document.getElementById('online-active-code');
  const playersListEl = document.getElementById('online-players-list');
  const statusEl = document.getElementById('online-status');

  let activeRoomCode = '';
  let pollTimer = null;

  function setStatus(msg, isError = false) {
    if (!statusEl) return;
    statusEl.style.color = isError ? '#ff6b6b' : '#9ee7ff';
    statusEl.textContent = msg;
  }

  function randomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function openOnlineScreen() {
    if (screenOnline) {
      screenOnline.classList.remove('hidden');
    }
    if (inputName && !inputName.value.trim()) {
      inputName.value = localStorage.getItem('aw_pilot_name') || 'طيار';
    }
  }

  function closeOnlineScreen() {
    if (screenOnline) {
      screenOnline.classList.add('hidden');
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function sbRequest(path, method = 'GET', body = null) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': method === 'POST' ? 'return=representation' : ''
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

  async function refreshPlayers() {
    if (!activeRoomCode || !playersListEl) return;
    try {
      const rows = await sbRequest(
        `online_players?room_code=eq.${encodeURIComponent(activeRoomCode)}&order=id.asc`
      );
      if (!rows.length) {
        playersListEl.innerHTML = '<div style="font-size:12px;opacity:.75;">لا يوجد لاعبون بعد</div>';
        return;
      }
      playersListEl.innerHTML = rows.map(r => `
        <div style="display:flex;justify-content:space-between;padding:6px 10px;margin-bottom:6px;border-radius:8px;background:rgba(255,255,255,0.06);font-size:13px;">
          <span>${r.player_name || 'لاعب'}</span>
          <strong>نقاط: ${r.score ?? 0}</strong>
        </div>
      `).join('');
    } catch (e) {
      setStatus('تعذر تحديث قائمة اللاعبين', true);
    }
  }

  async function joinOrCreateRoom(isCreate) {
    const name = (inputName?.value || 'طيار').trim() || 'طيار';
    localStorage.setItem('aw_pilot_name', name);

    let code = (inputCode?.value || '').trim().toUpperCase();
    if (isCreate || !code) {
      code = randomCode();
      if (inputCode) inputCode.value = code;
    }

    activeRoomCode = code;
    if (activeCodeEl) activeCodeEl.textContent = code;
    setStatus('جاري الاتصال بالغرفة...');

    try {
      const bestScore = Number(localStorage.getItem('aw_best') || 0);
      await sbRequest('online_players', 'POST', {
        room_code: code,
        player_name: name,
        score: bestScore
      });
      setStatus(`تم الدخول للغرفة ${code} بنجاح`);
      await refreshPlayers();

      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(refreshPlayers, 3000);
    } catch (e) {
      setStatus(`خطأ في الاتصال بـ Supabase: ${e.message}`, true);
    }
  }

  if (btnOnline) {
    btnOnline.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openOnlineScreen();
    });
  }

  if (btnCloseOnline) {
    btnCloseOnline.addEventListener('click', closeOnlineScreen);
  }

  if (btnCreateRoom) {
    btnCreateRoom.addEventListener('click', () => joinOrCreateRoom(true));
  }

  if (btnJoinRoom) {
    btnJoinRoom.addEventListener('click', () => joinOrCreateRoom(false));
  }
})();