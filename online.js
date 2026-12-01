(() => {
  const SUPABASE_URL = "https://ndtjuagmwugczhzumwro.supabase.co";
  const SUPABASE_KEY = "Sb_publishable_Nbuzu0Y4o6pNl2I8pS1wpg_n3cxPvV0";
  const TABLE = "online_matches";

  const state = {
    rowId: null,
    roomCode: "",
    playerName: localStorage.getItem("aw_pilot_name") || "",
    active: false,
    pollTimer: null,
    lastPush: 0
  };

  function el(id) {
    return document.getElementById(id);
  }

  function makeRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function setStatus(msg, isErr = false) {
    const box = el("online-status");
    if (!box) return;
    box.textContent = msg;
    box.style.color = isErr ? "#ff7b7b" : "#7ee787";
  }

  async function apiRequest(path, method = "GET", body = null) {
    if (!navigator.onLine) throw new Error("لا يوجد اتصال بالإنترنت");
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": method === "POST" ? "return=representation" : "return=minimal"
      },
      body: body ? JSON.stringify(body) : null
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || `HTTP ${res.status}`);
    }
    if (method === "GET" || method === "POST") {
      return await res.json();
    }
    return null;
  }

  function readGameStats() {
    const score = Number(el("ui-score")?.textContent?.replace(/[^\d]/g, "") || 0);
    const wave = Number(el("ui-wave")?.textContent?.replace(/[^\d]/g, "") || 1);
    const overVisible = !el("screen-over")?.classList.contains("hidden");
    const status = overVisible ? "finished" : "playing";
    return { score, wave, status };
  }

  async function pushProgress(force = false) {
    if (!state.active || !state.rowId || !navigator.onLine) return;
    const now = Date.now();
    if (!force && now - state.lastPush < 1200) return;
    state.lastPush = now;

    const { score, wave, status } = readGameStats();
    try {
      await apiRequest(
        `${TABLE}?id=eq.${encodeURIComponent(state.rowId)}`,
        "PATCH",
        {
          score,
          wave,
          status,
          updated_at: new Date().toISOString()
        }
      );
    } catch (_) {}
  }

  async function refreshRoom() {
    if (!state.active || !state.roomCode || !navigator.onLine) return;
    try {
      const rows = await apiRequest(
        `${TABLE}?room_code=eq.${encodeURIComponent(state.roomCode)}&order=score.desc`
      );
      const list = el("online-players-list");
      if (!list) return;

      if (!rows || !rows.length) {
        list.innerHTML = `<div style="opacity:.75;font-size:13px;">بانتظار انضمام منافسين...</div>`;
        return;
      }

      list.innerHTML = rows.map((r, idx) => {
        const isMe = r.id === state.rowId;
        const badge = r.status === "finished" ? "انتهى" : "يلعب";
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.05);margin-bottom:6px;font-size:13px;">
            <div>
              <strong>#${idx + 1} ${escapeHtml(r.player_name)}</strong>
              ${isMe ? '<span style="color:#4dd2ff;font-size:11px;"> (أنت)</span>' : ""}
              <div style="opacity:.7;font-size:11px;">الموجة ${r.wave} • ${badge}</div>
            </div>
            <strong style="color:#ffd166;font-size:15px;">${Number(r.score || 0).toLocaleString()}</strong>
          </div>
        `;
      }).join("");
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  function startLoop() {
    stopLoop();
    state.pollTimer = setInterval(() => {
      pushProgress(false);
      refreshRoom();
    }, 1500);
  }

  function stopLoop() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  async function joinOrCreateRoom(mode) {
    const nameInput = el("online-name");
    const codeInput = el("online-code");
    const playerName = (nameInput?.value || "").trim() || `طيار_${Math.floor(100 + Math.random() * 900)}`;
    state.playerName = playerName;
    localStorage.setItem("aw_pilot_name", playerName);

    let roomCode = (codeInput?.value || "").trim().toUpperCase();
    if (mode === "create" || !roomCode) {
      roomCode = makeRoomCode();
      if (codeInput) codeInput.value = roomCode;
    }

    setStatus("جاري الاتصال بالغرفة...");
    try {
      const { score, wave } = readGameStats();
      const created = await apiRequest(TABLE, "POST", {
        room_code: roomCode,
        player_name: playerName,
        score,
        wave,
        status: "playing",
        updated_at: new Date().toISOString()
      });

      state.rowId = created?.[0]?.id || null;
      state.roomCode = roomCode;
      state.active = true;

      if (el("online-active-code")) {
        el("online-active-code").textContent = roomCode;
      }
      setStatus(`تم الدخول للغرفة: ${roomCode} — شارك الكود مع منافسك!`);
      startLoop();
      await refreshRoom();
    } catch (err) {
      setStatus("تعذر الاتصال بالسيرفر الآن. تأكد من الإنترنت.", true);
    }
  }

  function openModal() {
    if (!navigator.onLine) {
      alert("المواجهة الأونلاين تحتاج اتصالاً بالإنترنت. اللعبة تعمل حالياً في وضع الأوفلاين.");
      return;
    }
    const modal = el("screen-online");
    if (!modal) return;
    if (el("online-name") && state.playerName) {
      el("online-name").value = state.playerName;
    }
    modal.classList.remove("hidden");
    refreshRoom();
  }

  function closeModal() {
    el("screen-online")?.classList.add("hidden");
  }

  function syncOnlineButton() {
    const btn = el("btn-online");
    if (!btn) return;
    btn.style.opacity = navigator.onLine ? "1" : "0.55";
  }

  function injectUI() {
    const homeActions = document.querySelector("#screen-home .actions");
    if (homeActions && !el("btn-online")) {
      const btn = document.createElement("button");
      btn.id = "btn-online";
      btn.type = "button";
      btn.className = "btn secondary";
      btn.textContent = "مواجهة أونلاين";
      btn.addEventListener("click", openModal);
      homeActions.insertBefore(btn, el("btn-hangar") || null);
    }

    if (!el("screen-online")) {
      const modal = document.createElement("section");
      modal.id = "screen-online";
      modal.className = "overlay hidden";
      modal.innerHTML = `
        <div class="card" style="max-width:440px;width:92%;text-align:right;">
          <h2>مواجهة أونلاين</h2>
          <p class="sub">أنشئ غرفة أو ادخل بكود الغرفة لتنافس لاعباً آخر لحظة بلحظة.</p>

          <div style="margin-bottom:10px;">
            <label style="display:block;font-size:13px;margin-bottom:4px;">اسم الطيار</label>
            <input id="online-name" type="text" maxlength="18" placeholder="مثال: أحمد"
              style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(10,16,32,0.85);color:#fff;box-sizing:border-box;" />
          </div>

          <div style="margin-bottom:12px;">
            <label style="display:block;font-size:13px;margin-bottom:4px;">كود الغرفة</label>
            <input id="online-code" type="text" maxlength="8" placeholder="اتركه فارغاً لإنشاء كود جديد"
              style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);background:rgba(10,16,32,0.85);color:#fff;text-transform:uppercase;box-sizing:border-box;" />
          </div>

          <div style="display:flex;gap:8px;margin-bottom:10px;">
            <button id="btn-create-room" type="button" class="btn primary" style="flex:1;">إنشاء غرفة</button>
            <button id="btn-join-room" type="button" class="btn secondary" style="flex:1;">دخول غرفة</button>
          </div>

          <div id="online-status" style="font-size:12px;min-height:18px;margin-bottom:8px;">
            الغرفة الحالية: <strong id="online-active-code">-</strong>
          </div>

          <div id="online-players-list" style="max-height:170px;overflow-y:auto;margin-bottom:12px;"></div>

          <button id="btn-close-online" type="button" class="btn ghost" style="width:100%;">إغلاق</button>
        </div>
      `;
      document.body.appendChild(modal);

      el("btn-create-room").addEventListener("click", () => joinOrCreateRoom("create"));
      el("btn-join-room").addEventListener("click", () => joinOrCreateRoom("join"));
      el("btn-close-online").addEventListener("click", closeModal);
    }

    window.addEventListener("online", syncOnlineButton);
    window.addEventListener("offline", syncOnlineButton);
    syncOnlineButton();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectUI);
  } else {
    injectUI();
  }
})();