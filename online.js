(() => {
  function hookOnlineButton() {
    const btn = document.getElementById('btn-online');
    const screen = document.getElementById('screen-online');
    const closeBtn = document.getElementById('btn-close-online');
    const nameInput = document.getElementById('online-name');
    const codeInput = document.getElementById('online-code');
    const activeCode = document.getElementById('online-active-code');
    const createBtn = document.getElementById('btn-create-room');
    const joinBtn = document.getElementById('btn-join-room');
    const statusEl = document.getElementById('online-status');

    if (!btn || !screen) return;

    btn.onclick = (e) => {
      e.preventDefault();
      screen.classList.remove('hidden');
      screen.style.display = 'flex';
      if (nameInput && !nameInput.value.trim()) {
        nameInput.value = 'طيار';
      }
    };

    if (closeBtn) {
      closeBtn.onclick = () => {
        screen.classList.add('hidden');
        screen.style.display = 'none';
      };
    }

    if (createBtn) {
      createBtn.onclick = () => {
        const code = Math.random().toString(36).substring(2, 8).toUpperCase();
        if (codeInput) codeInput.value = code;
        if (activeCode) activeCode.textContent = code;
        if (statusEl) statusEl.textContent = 'تم إنشاء الغرفة: ' + code;
      };
    }

    if (joinBtn) {
      joinBtn.onclick = () => {
        const code = ((codeInput && codeInput.value) || '').trim().toUpperCase();
        if (!code) {
          if (statusEl) statusEl.textContent = 'اكتب كود الغرفة الأول أو اضغط إنشاء غرفة';
          return;
        }
        if (activeCode) activeCode.textContent = code;
        if (statusEl) statusEl.textContent = 'تم الانضمام للغرفة: ' + code;
      };
    }
  }

  hookOnlineButton();
  setInterval(hookOnlineButton, 500);
})();