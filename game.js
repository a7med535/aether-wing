(() => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');

  const STORAGE_KEY = 'aether_wing_save_v3';
  const WAVES_PER_LEVEL = 3;

  const SKINS = [
    { id: 'cyan', name: 'السماوي', body: '#38bdf8', wing: '#0284c7', cost: 0 },
    { id: 'crimson', name: 'الناري', body: '#fb7185', wing: '#e11d48', cost: 120 },
    { id: 'emerald', name: 'الزمردي', body: '#34d399', wing: '#059669', cost: 220 },
    { id: 'royal', name: 'الملكي', body: '#fbbf24', wing: '#d97706', cost: 350 }
  ];

  const BOSS_NAMES = [
    'مدمرة الفجر',
    'حارس العاصفة',
    'قائد الكسوف',
    'تنين النجوم',
    'إمبراطور الفراغ'
  ];

  const LIMITS = { fire: 15, power: 15, drones: 4, hull: 8, nova: 10 };

  const defaultSave = {
    bestScore: 0,
    coins: 0,
    highestLevel: 1,
    selectedSkin: 'cyan',
    unlockedSkins: ['cyan'],
    upgrades: { fire: 1, power: 1, drones: 0, hull: 1, nova: 1 }
  };

  let saveData = loadSave();

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultSave);
      const p = JSON.parse(raw);
      return {
        bestScore: Number(p.bestScore) || 0,
        coins: Number(p.coins) || 0,
        highestLevel: Math.max(1, Number(p.highestLevel) || 1),
        selectedSkin: SKINS.some(s => s.id === p.selectedSkin) ? p.selectedSkin : 'cyan',
        unlockedSkins: Array.isArray(p.unlockedSkins) ? p.unlockedSkins : ['cyan'],
        upgrades: {
          fire: Math.min(LIMITS.fire, Math.max(1, Number(p.upgrades?.fire) || 1)),
          power: Math.min(LIMITS.power, Math.max(1, Number(p.upgrades?.power) || 1)),
          drones: Math.min(LIMITS.drones, Math.max(0, Number(p.upgrades?.drones) || 0)),
          hull: Math.min(LIMITS.hull, Math.max(1, Number(p.upgrades?.hull) || 1)),
          nova: Math.min(LIMITS.nova, Math.max(1, Number(p.upgrades?.nova) || 1))
        }
      };
    } catch {
      return structuredClone(defaultSave);
    }
  }

  function persistSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
    } catch {}
  }

  const dom = {
    hud: document.getElementById('hud'),
    bossWrap: document.getElementById('boss-hud-wrap'),
    bossName: document.getElementById('ui-boss-name'),
    bossHpText: document.getElementById('ui-boss-hp-text'),
    bossHpFill: document.getElementById('boss-hp-fill'),
    novaWrap: document.getElementById('nova-bar-wrap'),
    novaFill: document.getElementById('nova-fill'),
    toast: document.getElementById('banner-toast'),
    rank: document.getElementById('ui-rank'),
    score: document.getElementById('ui-score'),
    level: document.getElementById('ui-level'),
    wave: document.getElementById('ui-wave'),
    coins: document.getElementById('ui-coins'),
    lives: document.getElementById('ui-lives'),
    combo: document.getElementById('ui-combo'),
    home: document.getElementById('screen-home'),
    hangar: document.getElementById('screen-hangar'),
    guide: document.getElementById('screen-guide'),
    levelClear: document.getElementById('screen-level-clear'),
    clearTitle: document.getElementById('clear-title'),
    clearNextLevel: document.getElementById('clear-next-level'),
    clearScore: document.getElementById('clear-score'),
    clearBonus: document.getElementById('clear-bonus'),
    over: document.getElementById('screen-over'),
    homeBest: document.getElementById('home-best'),
    homeLevel: document.getElementById('home-level'),
    homeCoins: document.getElementById('home-coins'),
    hangarCoins: document.getElementById('hangar-coins'),
    skinsBox: document.getElementById('skins-container'),
    overScore: document.getElementById('over-score'),
    overEarned: document.getElementById('over-earned'),
    touchPad: document.getElementById('touch-pad'),
    padNova: document.getElementById('pad-nova'),
    btnMute: document.getElementById('btn-mute'),
    btnPause: document.getElementById('btn-pause')
  };

  let width = 0;
  let height = 0;

  const state = {
    active: false,
    paused: false,
    levelClearOpen: false,
    score: 0,
    runCoins: 0,
    level: 1,
    wave: 1,
    waveKills: 0,
    waveTarget: 7,
    bossSpawnedForLevel: false,
    lives: 3,
    maxLives: 3,
    combo: 0,
    comboTimer: 0,
    novaCharge: 0,
    novaWaveRadius: 0,
    shake: 0,
    toastTimer: 0
  };

  const ship = {
    x: 0,
    y: 0,
    radius: 25,
    speed: 480,
    fireCooldown: 0,
    droneCooldown: 0,
    tripleTimer: 0,
    shieldTimer: 0
  };

  function fitScreen() {
    width = canvas.width = window.innerWidth || 800;
    height = canvas.height = window.innerHeight || 600;
    ship.y = height * 0.82;
    if (ship.x <= 0 || ship.x > width) {
      ship.x = width * 0.5;
    }
  }

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.bgmTimer = null;
      this.step = 0;
    }

    ensureCtx() {
      if (!this.ctx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        this.ctx = new AudioContext();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }

    tone(f1, f2, duration, gainVal, type = 'sine') {
      if (this.muted) return;
      try {
        this.ensureCtx();
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const now = this.ctx.currentTime;

        osc.type = type;
        osc.frequency.setValueAtTime(f1, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + duration);

        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch {}
    }

    startMusic() {
      if (this.bgmTimer) return;
      const notes = [110, 110, 146.83, 130.81, 110, 164.81, 146.83, 98];
      this.bgmTimer = setInterval(() => {
        if (!state.active || state.paused || state.levelClearOpen || this.muted) return;
        const freq = notes[this.step % notes.length];
        this.tone(freq, freq * 0.98, 0.22, 0.035, 'triangle');
        this.step++;
      }, 280);
    }

    shoot() { this.tone(880, 210, 0.06, 0.07, 'triangle'); }
    hit() { this.tone(320, 160, 0.05, 0.09, 'square'); }
    boom() { this.tone(155, 32, 0.24, 0.24, 'sawtooth'); }
    pickup() { this.tone(440, 1120, 0.2, 0.15, 'sine'); }
    coin() { this.tone(980, 1340, 0.08, 0.09, 'sine'); }
    nova() { this.tone(220, 45, 0.75, 0.32, 'sawtooth'); }
    levelUp() { this.tone(523.25, 1046.5, 0.35, 0.18, 'triangle'); }
  }

  const sfx = new SoundEngine();

  const input = {
    keys: new Set(),
    pointerDown: false
  };

  let stars = [];
  let nebulae = [];
  let bullets = [];
  let enemyShots = [];
  let enemies = [];
  let asteroids = [];
  let drops = [];
  let sparks = [];
  let floaters = [];
  let boss = null;

  function getOverallWaveNumber() {
    return (state.level - 1) * WAVES_PER_LEVEL + state.wave;
  }

  function getDifficultyFactor() {
    const u = saveData.upgrades;
    const gearScore = (u.power - 1) * 0.35 + (u.fire - 1) * 0.24 + u.drones * 0.45;
    const levelScore = (state.level - 1) * 0.75 + Math.pow(state.level - 1, 1.3) * 0.25;
    const waveScore = (state.wave - 1) * 0.25;
    return 1 + levelScore + waveScore + gearScore;
  }

  function getDroneOffsets(count) {
    if (count === 1) return [{ x: -38, y: 0 }];
    if (count === 2) return [{ x: -38, y: 0 }, { x: 38, y: 0 }];
    if (count === 3) return [{ x: -38, y: 0 }, { x: 38, y: 0 }, { x: -64, y: 12 }];
    if (count >= 4) return [{ x: -38, y: 0 }, { x: 38, y: 0 }, { x: -64, y: 12 }, { x: 64, y: 12 }];
    return [];
  }

  function initBackdrop() {
    stars = Array.from({ length: 75 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      z: 0.4 + Math.random() * 1.7
    }));
    nebulae = [
      { x: width * 0.25, y: height * 0.3, r: 220, color: 'rgba(56, 189, 248, 0.06)' },
      { x: width * 0.75, y: height * 0.65, r: 260, color: 'rgba(168, 85, 247, 0.06)' }
    ];
  }

  function showToast(text) {
    if (!dom.toast) return;
    dom.toast.textContent = text;
    dom.toast.classList.remove('hidden');
    state.toastTimer = 2.1;
  }

  function addFloater(x, y, text, color = '#ffffff') {
    floaters.push({ x, y, text, color, life: 1.0 });
  }

  function createEnemy() {
    const r = Math.random();
    let kind = 'scout';
    if (r > 0.78 && (state.level >= 2 || state.wave >= 2)) kind = 'dreadnought';
    else if (r > 0.60 && (state.level >= 1 && state.wave >= 2)) kind = 'bomber';
    else if (r > 0.40) kind = 'sniper';
    else if (r > 0.20) kind = 'interceptor';

    const scale = getDifficultyFactor();
    const overallWave = getOverallWaveNumber();
    const speedBonus = Math.min(190, (state.level - 1) * 18 + (state.wave - 1) * 8);

    const table = {
      scout: { rad: 19, hp: Math.ceil(3.5 * scale), spd: 155 + speedBonus, pts: 15, color: '#f43f5e' },
      interceptor: { rad: 17, hp: Math.ceil(3 * scale), spd: 225 + speedBonus, pts: 25, color: '#fbbf24' },
      sniper: { rad: 22, hp: Math.ceil(6 * scale), spd: 115 + speedBonus * 0.6, pts: 40, color: '#a855f7' },
      bomber: { rad: 20, hp: Math.ceil(5 * scale), spd: 145 + speedBonus * 0.5, pts: 45, color: '#fb923c' },
      dreadnought: { rad: 28, hp: Math.ceil(12 * scale), spd: 95 + speedBonus * 0.4, pts: 80, color: '#ec4899' }
    }[kind];

    return {
      kind,
      x: 45 + Math.random() * Math.max(40, width - 90),
      y: -15 - Math.random() * 110,
      r: table.rad,
      hp: table.hp,
      maxHp: table.hp,
      speed: table.spd,
      pts: table.pts,
      color: table.color,
      flash: 0,
      phase: Math.random() * Math.PI * 2,
      timer: Math.max(0.7, 1.8 - overallWave * 0.05),
      locking: false
    };
  }

  function createAsteroid() {
    const rad = 24 + Math.random() * 14;
    const hp = Math.ceil(6 * getDifficultyFactor());
    const verts = Array.from({ length: 8 }, (_, i) => {
      const ang = (i / 8) * Math.PI * 2;
      const dist = rad * (0.78 + Math.random() * 0.32);
      return { x: Math.cos(ang) * dist, y: Math.sin(ang) * dist };
    });
    return {
      x: 35 + Math.random() * Math.max(40, width - 70),
      y: -30 - Math.random() * 140,
      r: rad,
      hp,
      maxHp: hp,
      vy: 105 + Math.random() * 75 + state.level * 8,
      rot: 0,
      vrot: (Math.random() - 0.5) * 2.2,
      flash: 0,
      verts
    };
  }

  function spawnBoss() {
    state.bossSpawnedForLevel = true;
    const scale = getDifficultyFactor();
    const hp = Math.ceil((175 + (state.level - 1) * 85) * Math.max(1, scale * 0.72));
    const name = BOSS_NAMES[(state.level - 1) % BOSS_NAMES.length];

    boss = {
      name,
      x: width * 0.5,
      y: 120,
      w: 168,
      h: 74,
      hp,
      maxHp: hp,
      vx: Math.min(360, 175 + state.level * 18),
      shotTimer: 0.9,
      laserState: 'idle',
      laserTimer: 2.8,
      laserX: width * 0.5,
      pattern: 0
    };

    showToast(`⚠️ زعيم الليفل ${state.level}: ${name}!`);
    syncHud();
  }

  function burst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 230;
      sparks.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 1,
        color
      });
    }
  }

  function dropLoot(x, y, guaranteedCoin = false) {
    if (guaranteedCoin || Math.random() < 0.54) {
      drops.push({ x, y, vy: 150, type: 'coin', r: 11, color: '#fbbf24' });
    }
    if (Math.random() < 0.16) {
      const pool = ['triple', 'shield', 'repair'];
      const type = pool[Math.floor(Math.random() * pool.length)];
      const colors = { triple: '#c084fc', shield: '#38bdf8', repair: '#4ade80' };
      drops.push({ x: x + 12, y, vy: 135, type, r: 14, color: colors[type] });
    }
  }

  function triggerNova() {
    if (!state.active || state.paused || state.levelClearOpen || state.novaCharge < 100) return;
    state.novaCharge = 0;
    state.novaWaveRadius = 20;
    state.shake = 22;
    sfx.nova();
    syncHud();

    enemyShots = [];
    const novaDmg = Math.ceil((24 + saveData.upgrades.power * 8) * (1 + (state.level - 1) * 0.25));

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      e.hp -= novaDmg;
      e.flash = 0.15;
      if (e.hp <= 0) {
        burst(e.x, e.y, e.color, 18);
        state.score += e.pts;
        state.runCoins += 4;
        enemies[i] = createEnemy();
      }
    }
    for (let i = asteroids.length - 1; i >= 0; i--) {
      const a = asteroids[i];
      burst(a.x, a.y, '#94a3b8', 14);
      asteroids.splice(i, 1);
    }
    if (boss) {
      boss.hp -= novaDmg * 1.6;
      burst(boss.x, boss.y, '#c084fc', 30);
    }
    addFloater(ship.x, ship.y - 50, 'NOVA BLAST!', '#c084fc');
    syncHud();
  }

  function getRankTitle(best) {
    if (best >= 8000) return 'الرتبة: مارشال المجرة ★';
    if (best >= 4000) return 'الرتبة: قائد أسطول';
    if (best >= 1500) return 'الرتبة: نقيب فضائي';
    if (best >= 500) return 'الرتبة: ملازم مقاتل';
    return 'الرتبة: طيار مبتدئ';
  }

  function renderSkins() {
    dom.skinsBox.innerHTML = '';
    for (const skin of SKINS) {
      const unlocked = saveData.unlockedSkins.includes(skin.id);
      const selected = saveData.selectedSkin === skin.id;
      const el = document.createElement('div');
      el.className = `skin-item ${selected ? 'selected' : ''}`;
      el.innerHTML = `
        <div class="skin-swatch" style="background:${skin.body}; box-shadow: 0 0 10px ${skin.body};"></div>
        <div><strong>${skin.name}</strong></div>
        <small style="color:${unlocked ? '#4ade80' : '#fbbf24'}">${selected ? 'مُفعّل' : unlocked ? 'متاح' : skin.cost + ' 🪙'}</small>
      `;
      el.addEventListener('click', () => {
        if (unlocked) {
          saveData.selectedSkin = skin.id;
          persistSave();
          renderSkins();
        } else if (saveData.coins >= skin.cost) {
          saveData.coins -= skin.cost;
          saveData.unlockedSkins.push(skin.id);
          saveData.selectedSkin = skin.id;
          sfx.pickup();
          persistSave();
          refreshMenus();
        }
      });
      dom.skinsBox.appendChild(el);
    }
  }

  function refreshMenus() {
    dom.rank.textContent = getRankTitle(saveData.bestScore);
    dom.homeBest.textContent = saveData.bestScore;
    if (dom.homeLevel) dom.homeLevel.textContent = saveData.highestLevel || 1;
    dom.homeCoins.textContent = saveData.coins;
    dom.hangarCoins.textContent = saveData.coins;
    renderSkins();

    const u = saveData.upgrades;
    document.getElementById('lvl-fire').textContent = u.fire;
    document.getElementById('lvl-power').textContent = u.power;
    document.getElementById('lvl-drones').textContent = u.drones;
    document.getElementById('lvl-hull').textContent = u.hull;
    document.getElementById('lvl-nova').textContent = u.nova;

    const specs = [
      { id: 'buy-fire', cur: u.fire, max: LIMITS.fire, cost: u.fire * 50, label: 'ترقية' },
      { id: 'buy-power', cur: u.power, max: LIMITS.power, cost: u.power * 75, label: 'ترقية' },
      { id: 'buy-drones', cur: u.drones, max: LIMITS.drones, cost: (u.drones + 1) * 150, label: 'شراء' },
      { id: 'buy-hull', cur: u.hull, max: LIMITS.hull, cost: u.hull * 100, label: 'ترقية' },
      { id: 'buy-nova', cur: u.nova, max: LIMITS.nova, cost: u.nova * 80, label: 'ترقية' }
    ];

    for (const s of specs) {
      const btn = document.getElementById(s.id);
      btn.textContent = s.cur >= s.max ? 'الحد الأقصى' : `${s.label} (${s.cost})`;
      btn.disabled = s.cur >= s.max || saveData.coins < s.cost;
    }
  }

  function syncHud() {
    dom.score.textContent = state.score;
    if (dom.level) dom.level.textContent = state.level;
    dom.wave.textContent = `${state.wave}/${WAVES_PER_LEVEL}`;
    dom.coins.textContent = saveData.coins + state.runCoins;
    dom.lives.textContent = state.lives > 5 ? `♥×${state.lives}` : '♥'.repeat(Math.max(0, state.lives));

    const pct = Math.min(100, Math.floor(state.novaCharge));
    dom.novaFill.style.width = `${pct}%`;
    dom.padNova.disabled = pct < 100;

    if (state.combo >= 2) {
      dom.combo.textContent = `x${Math.min(5, state.combo)}`;
      dom.combo.classList.remove('hidden');
    } else {
      dom.combo.classList.add('hidden');
    }

    if (dom.bossWrap) {
      if (boss && state.active && !state.levelClearOpen) {
        const hpRatio = Math.max(0, boss.hp / boss.maxHp);
        dom.bossWrap.classList.remove('hidden');
        if (dom.bossName) dom.bossName.textContent = boss.name;
        if (dom.bossHpText) dom.bossHpText.textContent = `${Math.ceil(hpRatio * 100)}%`;
        if (dom.bossHpFill) dom.bossHpFill.style.width = `${hpRatio * 100}%`;
      } else {
        dom.bossWrap.classList.add('hidden');
      }
    }
  }

  function setupLevel(levelNum, announceText = '') {
    state.level = Math.max(1, Number(levelNum) || 1);
    if (state.level > (saveData.highestLevel || 1)) {
      saveData.highestLevel = state.level;
      persistSave();
      refreshMenus();
    }

    state.wave = 1;
    state.waveKills = 0;
    state.waveTarget = 6 + state.level * 2;
    state.bossSpawnedForLevel = false;
    boss = null;
    enemyShots = [];

    const initialFleet = Math.min(9, 5 + Math.floor(state.level / 2));
    enemies = Array.from({ length: initialFleet }, () => createEnemy());

    if (announceText) {
      showToast(announceText);
    } else {
      showToast(`الليفل ${state.level} — الموجة 1`);
    }
    syncHud();
  }

  function startRun() {
    fitScreen();
    sfx.startMusic();
    state.active = true;
    state.paused = false;
    state.levelClearOpen = false;
    state.score = 0;
    state.runCoins = 0;
    state.maxLives = 2 + saveData.upgrades.hull;
    state.lives = state.maxLives;
    state.combo = 0;
    state.comboTimer = 0;
    state.novaCharge = 25;
    state.novaWaveRadius = 0;
    state.shake = 0;

    ship.x = width * 0.5;
    ship.y = height * 0.82;
    ship.fireCooldown = 0;
    ship.droneCooldown = 0;
    ship.tripleTimer = 0;
    ship.shieldTimer = 2.0;

    bullets = [];
    enemyShots = [];
    asteroids = [];
    drops = [];
    sparks = [];
    floaters = [];

    dom.home.classList.add('hidden');
    dom.hangar.classList.add('hidden');
    dom.guide.classList.add('hidden');
    if (dom.levelClear) dom.levelClear.classList.add('hidden');
    dom.over.classList.add('hidden');
    dom.hud.classList.remove('hidden');
    dom.novaWrap.classList.remove('hidden');
    dom.touchPad.classList.remove('hidden');
    dom.btnPause.textContent = '⏸';

    const isOnlineBattle = Boolean(window.AetherOnline && window.AetherOnline.roomCode && window.AetherOnline.matchStarted);
    const startLevel = isOnlineBattle ? 1 : Math.max(1, Number(saveData.highestLevel) || 1);
    setupLevel(startLevel, startLevel > 1 ? `استئناف من الليفل ${startLevel}!` : 'الليفل 1 — انطلاق المهمة!');
  }

  function openLevelClearScreen() {
    const clearedLevel = state.level;
    const nextLevel = clearedLevel + 1;
    const bonusCoins = 35 + clearedLevel * 20;
    const bonusScore = 250 * clearedLevel;

    state.levelClearOpen = true;
    state.score += bonusScore;
    state.runCoins += bonusCoins;

    saveData.highestLevel = Math.max(saveData.highestLevel || 1, nextLevel);
    if (state.score > saveData.bestScore) {
      saveData.bestScore = state.score;
    }
    persistSave();
    refreshMenus();
    syncHud();

    sfx.levelUp();

    if (dom.levelClear) {
      if (dom.clearTitle) dom.clearTitle.textContent = `كسبت الليفل ${clearedLevel}!`;
      if (dom.clearNextLevel) dom.clearNextLevel.textContent = `الليفل ${nextLevel}`;
      if (dom.clearScore) dom.clearScore.textContent = state.score;
      if (dom.clearBonus) dom.clearBonus.textContent = `+${bonusCoins} 🪙`;
      dom.levelClear.classList.remove('hidden');
    } else {
      setupLevel(nextLevel, `كسبت الليفل ${clearedLevel}! صعدت إلى الليفل ${nextLevel}`);
      state.levelClearOpen = false;
    }
  }

  function advanceToNextLevel() {
    const nextLevel = state.level + 1;
    if (dom.levelClear) dom.levelClear.classList.add('hidden');
    state.levelClearOpen = false;
    state.paused = false;
    ship.shieldTimer = 2.0;
    setupLevel(nextLevel, `الليفل ${nextLevel} — استعد للقتال!`);
  }

  function finishRun() {
    state.active = false;
    state.levelClearOpen = false;
    dom.hud.classList.add('hidden');
    if (dom.bossWrap) dom.bossWrap.classList.add('hidden');
    dom.novaWrap.classList.add('hidden');
    dom.touchPad.classList.add('hidden');
    dom.toast.classList.add('hidden');
    if (dom.levelClear) dom.levelClear.classList.add('hidden');

    saveData.coins += state.runCoins;
    if (state.score > saveData.bestScore) {
      saveData.bestScore = state.score;
    }
    persistSave();
    refreshMenus();

    dom.overScore.textContent = state.score;
    dom.overEarned.textContent = `+${state.runCoins}`;
    dom.over.classList.remove('hidden');
  }

  function hurtShip() {
    if (ship.shieldTimer > 0) return;
    state.lives -= 1;
    state.combo = 0;
    state.shake = 15;
    ship.shieldTimer = 1.4;
    sfx.boom();
    burst(ship.x, ship.y, '#38bdf8', 24);
    syncHud();
    if (state.lives <= 0) finishRun();
  }

  function progressWave() {
    if (boss || state.bossSpawnedForLevel || state.levelClearOpen) return;

    state.waveKills += 1;
    if (state.waveKills >= state.waveTarget) {
      state.waveKills = 0;

      if (state.wave < WAVES_PER_LEVEL) {
        state.wave += 1;
        state.waveTarget = 6 + state.level * 2 + (state.wave - 1) * 2;
        if (enemies.length < 11) enemies.push(createEnemy());
        showToast(`الليفل ${state.level} — الموجة ${state.wave}`);
      } else {
        spawnBoss();
      }
    }
    syncHud();
  }

  function update(dt) {
    for (const s of stars) {
      s.y += (60 + getOverallWaveNumber() * 5) * s.z * dt;
      if (s.y > height) {
        s.y = 0;
        s.x = Math.random() * width;
      }
    }

    if (!state.active || state.paused || state.levelClearOpen) return;

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0 && dom.toast) dom.toast.classList.add('hidden');
    }

    if (state.novaWaveRadius > 0) {
      state.novaWaveRadius += 1400 * dt;
      if (state.novaWaveRadius > Math.max(width, height)) {
        state.novaWaveRadius = 0;
      }
    }

    ship.y = height * 0.82;
    if (ship.tripleTimer > 0) ship.tripleTimer -= dt;
    if (ship.shieldTimer > 0) ship.shieldTimer -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - 48 * dt);

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        syncHud();
      }
    }

    if (input.keys.has('arrowleft') || input.keys.has('a')) ship.x -= ship.speed * dt;
    if (input.keys.has('arrowright') || input.keys.has('d')) ship.x += ship.speed * dt;
    ship.x = Math.max(ship.radius + 14, Math.min(width - ship.radius - 14, ship.x));

    const fireInterval = Math.max(0.055, 0.24 - saveData.upgrades.fire * 0.012);
    const dmg = saveData.upgrades.power;
    ship.fireCooldown -= dt;

    if (ship.fireCooldown <= 0) {
      sfx.shoot();
      if (ship.tripleTimer > 0) {
        bullets.push({ x: ship.x, y: ship.y - 26, vx: 0, vy: -780, dmg, color: '#4ade80' });
        bullets.push({ x: ship.x - 14, y: ship.y - 18, vx: -135, vy: -760, dmg, color: '#4ade80' });
        bullets.push({ x: ship.x + 14, y: ship.y - 18, vx: 135, vy: -760, dmg, color: '#4ade80' });
      } else {
        bullets.push({ x: ship.x, y: ship.y - 26, vx: 0, vy: -780, dmg, color: '#4ade80' });
      }
      ship.fireCooldown = fireInterval;
    }

    if (saveData.upgrades.drones > 0) {
      ship.droneCooldown -= dt;
      if (ship.droneCooldown <= 0) {
        const dDmg = Math.max(1, Math.ceil(dmg * 0.6));
        const offsets = getDroneOffsets(saveData.upgrades.drones);
        for (const off of offsets) {
          bullets.push({ x: ship.x + off.x, y: ship.y + off.y - 10, vx: 0, vy: -740, dmg: dDmg, color: '#38bdf8' });
        }
        ship.droneCooldown = 0.32;
      }
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -20 || b.x < -20 || b.x > width + 20) bullets.splice(i, 1);
    }

    if (asteroids.length < 3 && Math.random() < 0.014) {
      asteroids.push(createAsteroid());
    }

    for (let i = asteroids.length - 1; i >= 0; i--) {
      const a = asteroids[i];
      a.y += a.vy * dt;
      a.rot += a.vrot * dt;
      if (a.flash > 0) a.flash -= dt;

      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + 8) {
          bullets.splice(j, 1);
          a.hp -= b.dmg;
          a.flash = 0.08;
          sfx.hit();
          burst(b.x, b.y, '#94a3b8', 4);
          if (a.hp <= 0) {
            sfx.boom();
            burst(a.x, a.y, '#cbd5e1', 18);
            dropLoot(a.x, a.y, true);
            state.score += 30;
            addFloater(a.x, a.y, '+30', '#cbd5e1');
            asteroids.splice(i, 1);
          }
          break;
        }
      }

      if (asteroids[i]) {
        if (Math.hypot(ship.x - a.x, ship.y - a.y) < a.r + ship.radius - 6) {
          asteroids.splice(i, 1);
          hurtShip();
        } else if (a.y > height + 50) {
          asteroids.splice(i, 1);
        }
      }
    }

    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const es = enemyShots[i];
      es.x += es.vx * dt;
      es.y += es.vy * dt;
      if (Math.hypot(es.x - ship.x, es.y - ship.y) < ship.radius + es.r - 4) {
        enemyShots.splice(i, 1);
        hurtShip();
      } else if (es.y > height + 30) {
        enemyShots.splice(i, 1);
      }
    }

    if (boss) {
      boss.x += boss.vx * dt;
      if (boss.x - boss.w * 0.5 < 16 || boss.x + boss.w * 0.5 > width - 16) boss.vx *= -1;

      boss.laserTimer -= dt;
      if (boss.laserState === 'idle' && boss.laserTimer <= 0) {
        boss.laserState = 'warn';
        boss.laserTimer = 0.9;
        boss.laserX = ship.x;
      } else if (boss.laserState === 'warn' && boss.laserTimer <= 0) {
        boss.laserState = 'fire';
        boss.laserTimer = 0.7;
        sfx.nova();
      } else if (boss.laserState === 'fire') {
        if (Math.abs(ship.x - boss.laserX) < 28) hurtShip();
        if (boss.laserTimer <= 0) {
          boss.laserState = 'idle';
          boss.laserTimer = Math.max(1.8, 3.4 - state.level * 0.15);
        }
      }

      boss.shotTimer -= dt;
      if (boss.shotTimer <= 0) {
        boss.pattern = (boss.pattern + 1) % 3;
        const shotSpd = Math.min(490, 310 + state.level * 16);
        if (boss.pattern === 0) {
          for (const dx of [-60, -25, 0, 25, 60]) {
            enemyShots.push({ x: boss.x + dx, y: boss.y + 30, vx: dx * 1.4, vy: shotSpd, r: 7 });
          }
        } else if (boss.pattern === 1) {
          const ang = Math.atan2(ship.y - boss.y, ship.x - boss.x);
          enemyShots.push({ x: boss.x, y: boss.y + 30, vx: Math.cos(ang) * (shotSpd + 40), vy: Math.sin(ang) * (shotSpd + 40), r: 8 });
        } else {
          enemyShots.push({ x: boss.x - 45, y: boss.y + 30, vx: 0, vy: shotSpd + 20, r: 8 });
          enemyShots.push({ x: boss.x + 45, y: boss.y + 30, vx: 0, vy: shotSpd + 20, r: 8 });
        }
        boss.shotTimer = Math.max(0.42, 1.1 - state.level * 0.06);
      }

      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        if (Math.abs(b.x - boss.x) < boss.w * 0.5 && Math.abs(b.y - boss.y) < boss.h * 0.5) {
          bullets.splice(i, 1);
          boss.hp -= b.dmg;
          sfx.hit();
          burst(b.x, b.y, '#fb923c', 4);
          syncHud();

          if (boss.hp <= 0) {
            sfx.boom();
            state.shake = 22;
            burst(boss.x, boss.y, '#f43f5e', 48);
            const bossPts = 500 * state.level;
            const bossCoins = 45 + state.level * 15;
            state.score += bossPts;
            state.runCoins += bossCoins;
            addFloater(boss.x, boss.y, `+${bossPts} LEVEL CLEAR!`, '#fbbf24');
            boss = null;
            enemyShots = [];
            openLevelClearScreen();
            break;
          }
        }
      }
    }

    const novaGain = 5 + saveData.upgrades.nova * 2.2;
    const enemyShotSpd = Math.min(450, 285 + state.level * 14);

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.flash > 0) e.flash -= dt;

      if (e.kind === 'interceptor') {
        e.y += e.speed * dt;
        e.phase += 4.5 * dt;
        e.x += Math.sin(e.phase) * 145 * dt;
      } else if (e.kind === 'sniper') {
        if (e.y < height * 0.28) e.y += e.speed * dt;
        e.timer -= dt;
        if (e.timer <= 0) {
          const ang = Math.atan2(ship.y - e.y, ship.x - e.x);
          enemyShots.push({ x: e.x, y: e.y + 15, vx: Math.cos(ang) * enemyShotSpd, vy: Math.sin(ang) * enemyShotSpd, r: 6 });
          e.timer = Math.max(0.95, 1.85 - state.level * 0.08);
        }
      } else if (e.kind === 'dreadnought') {
        e.y += e.speed * dt;
        e.timer -= dt;
        if (e.timer <= 0) {
          enemyShots.push({ x: e.x - 14, y: e.y + 18, vx: -40, vy: enemyShotSpd * 0.9, r: 6 });
          enemyShots.push({ x: e.x + 14, y: e.y + 18, vx: 40, vy: enemyShotSpd * 0.9, r: 6 });
          e.timer = Math.max(1.1, 2.15 - state.level * 0.08);
        }
      } else if (e.kind === 'bomber') {
        if (!e.locking && e.y > height * 0.25) {
          e.locking = true;
          e.timer = 0.55;
        }
        if (e.locking && e.timer > 0) {
          e.timer -= dt;
        } else if (e.locking) {
          e.y += 560 * dt;
        } else {
          e.y += e.speed * dt;
        }
      } else {
        e.y += e.speed * dt;
      }

      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 10) {
          bullets.splice(j, 1);
          e.hp -= b.dmg;
          e.flash = 0.08;
          if (e.hp <= 0) {
            sfx.boom();
            burst(e.x, e.y, e.color, 16);
            dropLoot(e.x, e.y, e.kind === 'sniper' || e.kind === 'dreadnought');
            state.combo += 1;
            state.comboTimer = 2.6;
            state.novaCharge = Math.min(100, state.novaCharge + novaGain);
            const mult = Math.min(5, Math.max(1, state.combo));
            const gained = e.pts * mult;
            state.score += gained;
            addFloater(e.x, e.y, `+${gained}`, e.color);
            progressWave();
            enemies[i] = createEnemy();
          } else {
            sfx.hit();
            burst(b.x, b.y, '#ffffff', 4);
            addFloater(e.x, e.y - 12, `-${b.dmg}`, '#94a3b8');
          }
          break;
        }
      }

      if (Math.hypot(ship.x - e.x, ship.y - e.y) < e.r + ship.radius - 6) {
        enemies[i] = createEnemy();
        hurtShip();
      } else if (e.y > height + 35) {
        state.combo = 0;
        enemies[i] = createEnemy();
        syncHud();
      }
    }

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += d.vy * dt;
      if (Math.hypot(ship.x - d.x, ship.y - d.y) < ship.radius + d.r + 6) {
        if (d.type === 'coin') {
          sfx.coin();
          state.runCoins += 7;
          addFloater(d.x, d.y, '+7 🪙', '#fbbf24');
        } else {
          sfx.pickup();
          if (d.type === 'triple') {
            ship.tripleTimer = 8.5;
            addFloater(d.x, d.y, 'ليزر ثلاثي!', '#c084fc');
          } else if (d.type === 'shield') {
            ship.shieldTimer = 8.5;
            addFloater(d.x, d.y, 'درع حماية!', '#38bdf8');
          } else if (d.type === 'repair') {
            state.lives = Math.min(state.maxLives, state.lives + 1);
            addFloater(d.x, d.y, '+1 قلب', '#4ade80');
          }
        }
        syncHud();
        drops.splice(i, 1);
      } else if (d.y > height + 30) {
        drops.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= 2.3 * dt;
      if (sp.life <= 0) sparks.splice(i, 1);
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i];
      fl.y -= 42 * dt;
      fl.life -= 1.2 * dt;
      if (fl.life <= 0) floaters.splice(i, 1);
    }
  }

  function renderOpponentIfOnline() {
    const online = window.AetherOnline;
    if (!online || !online.roomCode || !online.matchStarted || !online.opponent || !online.opponent.is_alive) {
      return;
    }

    const ox = (online.opponent.x ?? 0.5) * width;
    const oy = (online.opponent.y ?? 0.82) * height;

    ctx.save();
    ctx.translate(ox, oy);

    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(18, 16);
    ctx.lineTo(0, 9);
    ctx.lineTo(-18, 16);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe4e6';
    ctx.fillText(online.opponent.player_name || 'منافس', 0, -30);

    ctx.restore();
  }

  function render() {
    ctx.save();
    if (state.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }

    ctx.fillStyle = '#04060d';
    ctx.fillRect(0, 0, width, height);

    for (const n of nebulae) {
      const grad = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
      grad.addColorStop(0, n.color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.fillStyle = '#cbd5e1';
    for (const s of stars) {
      ctx.globalAlpha = 0.25 + s.z * 0.35;
      ctx.fillRect(s.x, s.y, s.z * 1.6, s.z * 1.6);
    }
    ctx.globalAlpha = 1;

    if (!state.active) {
      ctx.restore();
      return;
    }

    if (state.novaWaveRadius > 0) {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.8)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, state.novaWaveRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (ship.shieldTimer > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 40, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (saveData.upgrades.drones > 0) {
      const offsets = getDroneOffsets(saveData.upgrades.drones);
      for (const off of offsets) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(ship.x + off.x, ship.y + off.y - 12);
        ctx.lineTo(ship.x + off.x + 8, ship.y + off.y + 8);
        ctx.lineTo(ship.x + off.x - 8, ship.y + off.y + 8);
        ctx.closePath();
        ctx.fill();
      }
    }

    const skin = SKINS.find(s => s.id === saveData.selectedSkin) || SKINS[0];

    ctx.save();
    ctx.translate(ship.x, ship.y);

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-7, 20);
    ctx.lineTo(7, 20);
    ctx.lineTo(0, 32 + Math.random() * 11);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = skin.wing;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(27, 21);
    ctx.lineTo(0, 12);
    ctx.lineTo(-27, 21);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = skin.body;
    ctx.beginPath();
    ctx.moveTo(0, -29);
    ctx.lineTo(14, 18);
    ctx.lineTo(0, 11);
    ctx.lineTo(-14, 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(0, -3, 4.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    renderOpponentIfOnline();

    for (const b of bullets) {
      ctx.fillStyle = b.color || '#4ade80';
      ctx.fillRect(b.x - 2.5, b.y - 14, 5, 16);
    }

    ctx.fillStyle = '#f43f5e';
    for (const es of enemyShots) {
      ctx.beginPath();
      ctx.arc(es.x, es.y, es.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const a of asteroids) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.fillStyle = a.flash > 0 ? '#ffffff' : '#475569';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      a.verts.forEach((v, idx) => idx === 0 ? ctx.moveTo(v.x, v.y) : ctx.lineTo(v.x, v.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const d of drops) {
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (boss) {
      if (boss.laserState === 'warn') {
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(boss.laserX, boss.y + 30);
        ctx.lineTo(boss.laserX, height);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (boss.laserState === 'fire') {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
        ctx.fillRect(boss.laserX - 24, boss.y + 30, 48, height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(boss.laserX - 8, boss.y + 30, 16, height);
      }

      ctx.fillStyle = '#e11d48';
      ctx.fillRect(boss.x - boss.w * 0.5, boss.y - boss.h * 0.5, boss.w, boss.h);
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(boss.x - boss.w * 0.5, boss.y - boss.h * 0.5 - 14, boss.w, 8);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(boss.x - boss.w * 0.5, boss.y - boss.h * 0.5 - 14, boss.w * ratio, 8);
    }

    for (const e of enemies) {
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : e.color;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y + e.r);
      ctx.lineTo(e.x + e.r, e.y - e.r * 0.75);
      ctx.lineTo(e.x, e.y - e.r * 0.35);
      ctx.lineTo(e.x - e.r, e.y - e.r * 0.75);
      ctx.closePath();
      ctx.fill();

      if (e.hp < e.maxHp) {
        const bw = e.r * 1.8;
        const pct = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.fillRect(e.x - bw * 0.5, e.y - e.r - 10, bw, 4);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(e.x - bw * 0.5, e.y - e.r - 10, bw * pct, 4);
      }

      if (e.kind === 'bomber' && e.locking) {
        ctx.fillStyle = '#f43f5e';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', e.x, e.y - e.r - 14);
      }
    }

    for (const sp of sparks) {
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x, sp.y, 4, 4);
    }
    ctx.globalAlpha = 1;

    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const fl of floaters) {
      ctx.globalAlpha = Math.max(0, fl.life);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  let prev = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  document.getElementById('btn-start').addEventListener('click', startRun);
  document.getElementById('btn-retry').addEventListener('click', startRun);

  const btnNextLevel = document.getElementById('btn-next-level');
  if (btnNextLevel) btnNextLevel.addEventListener('click', advanceToNextLevel);

  const openHangar = () => {
    refreshMenus();
    dom.home.classList.add('hidden');
    if (dom.levelClear) dom.levelClear.classList.add('hidden');
    dom.over.classList.add('hidden');
    dom.hangar.classList.remove('hidden');
  };

  document.getElementById('btn-hangar').addEventListener('click', openHangar);
  document.getElementById('btn-over-hangar').addEventListener('click', openHangar);
  const btnClearHangar = document.getElementById('btn-clear-hangar');
  if (btnClearHangar) btnClearHangar.addEventListener('click', openHangar);

  document.getElementById('btn-hangar-back').addEventListener('click', () => {
    dom.hangar.classList.add('hidden');
    if (state.active && state.levelClearOpen && dom.levelClear) {
      dom.levelClear.classList.remove('hidden');
    } else {
      dom.home.classList.remove('hidden');
    }
  });

  document.getElementById('btn-guide').addEventListener('click', () => {
    dom.home.classList.add('hidden');
    dom.guide.classList.remove('hidden');
  });
  document.getElementById('btn-guide-back').addEventListener('click', () => {
    dom.guide.classList.add('hidden');
    dom.home.classList.remove('hidden');
  });

  document.getElementById('btn-over-home').addEventListener('click', () => {
    dom.over.classList.add('hidden');
    dom.home.classList.remove('hidden');
  });

  function buyUpgrade(key, baseCost, maxLvl, isZeroBased = false) {
    const cur = saveData.upgrades[key];
    const cost = (isZeroBased ? cur + 1 : cur) * baseCost;
    if (cur < maxLvl && saveData.coins >= cost) {
      saveData.coins -= cost;
      saveData.upgrades[key] = cur + 1;
      sfx.pickup();
      persistSave();
      refreshMenus();
    }
  }

  document.getElementById('buy-fire').addEventListener('click', () => buyUpgrade('fire', 50, LIMITS.fire));
  document.getElementById('buy-power').addEventListener('click', () => buyUpgrade('power', 75, LIMITS.power));
  document.getElementById('buy-drones').addEventListener('click', () => buyUpgrade('drones', 150, LIMITS.drones, true));
  document.getElementById('buy-hull').addEventListener('click', () => buyUpgrade('hull', 100, LIMITS.hull));
  document.getElementById('buy-nova').addEventListener('click', () => buyUpgrade('nova', 80, LIMITS.nova));

  dom.btnMute.addEventListener('click', () => {
    sfx.muted = !sfx.muted;
    dom.btnMute.textContent = sfx.muted ? '🔇' : '🔊';
  });

  dom.btnPause.addEventListener('click', () => {
    if (!state.active || state.levelClearOpen) return;
    state.paused = !state.paused;
    dom.btnPause.textContent = state.paused ? '▶' : '⏸';
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    input.keys.add(k);
    if (k === ' ') triggerNova();
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));

  const padLeft = document.getElementById('pad-left');
  const padRight = document.getElementById('pad-right');
  padLeft.addEventListener('pointerdown', () => input.keys.add('arrowleft'));
  padLeft.addEventListener('pointerup', () => input.keys.delete('arrowleft'));
  padLeft.addEventListener('pointerleave', () => input.keys.delete('arrowleft'));
  padRight.addEventListener('pointerdown', () => input.keys.add('arrowright'));
  padRight.addEventListener('pointerup', () => input.keys.delete('arrowright'));
  padRight.addEventListener('pointerleave', () => input.keys.delete('arrowright'));
  dom.padNova.addEventListener('click', triggerNova);

  canvas.addEventListener('pointerdown', (e) => {
    if (!state.active || state.paused || state.levelClearOpen) return;
    input.pointerDown = true;
    ship.x = e.clientX;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.active || state.paused || state.levelClearOpen) return;
    if (input.pointerDown || e.pointerType === 'mouse') {
      ship.x = e.clientX;
    }
  });
  window.addEventListener('pointerup', () => {
    input.pointerDown = false;
  });

  window.addEventListener('resize', fitScreen);
  fitScreen();
  initBackdrop();
  refreshMenus();
  requestAnimationFrame(frame);
})();