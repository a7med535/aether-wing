(() => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');

  const STORAGE_KEY = 'aether_wing_save_v1';
  const defaultSave = {
    bestScore: 0,
    coins: 0,
    upgrades: { fire: 1, power: 1, hull: 1 }
  };

  let saveData = loadSave();

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultSave);
      const parsed = JSON.parse(raw);
      return {
        bestScore: Number(parsed.bestScore) || 0,
        coins: Number(parsed.coins) || 0,
        upgrades: {
          fire: Math.min(5, Math.max(1, Number(parsed.upgrades?.fire) || 1)),
          power: Math.min(5, Math.max(1, Number(parsed.upgrades?.power) || 1)),
          hull: Math.min(3, Math.max(1, Number(parsed.upgrades?.hull) || 1))
        }
      };
    } catch {
      return structuredClone(defaultSave);
    }
  }

  function persistSave() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
  }

  const dom = {
    hud: document.getElementById('hud'),
    score: document.getElementById('ui-score'),
    level: document.getElementById('ui-level'),
    coins: document.getElementById('ui-coins'),
    lives: document.getElementById('ui-lives'),
    combo: document.getElementById('ui-combo'),
    home: document.getElementById('screen-home'),
    hangar: document.getElementById('screen-hangar'),
    guide: document.getElementById('screen-guide'),
    over: document.getElementById('screen-over'),
    homeBest: document.getElementById('home-best'),
    homeCoins: document.getElementById('home-coins'),
    hangarCoins: document.getElementById('hangar-coins'),
    overScore: document.getElementById('over-score'),
    overEarned: document.getElementById('over-earned'),
    touchPad: document.getElementById('touch-pad'),
    btnMute: document.getElementById('btn-mute'),
    btnPause: document.getElementById('btn-pause')
  };

  let width = 0;
  let height = 0;

  function fitScreen() {
    width = canvas.width = window.innerWidth || 800;
    height = canvas.height = window.innerHeight || 600;
    if (ship.x === 0 || ship.x > width) ship.x = width * 0.5;
  }

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    tone(f1, f2, duration, gainVal, type = 'sine') {
      if (this.muted) return;
      try {
        if (!this.ctx) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          this.ctx = new AudioContext();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();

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

    shoot() { this.tone(860, 220, 0.07, 0.09, 'triangle'); }
    boom() { this.tone(150, 35, 0.22, 0.24, 'sawtooth'); }
    pickup() { this.tone(440, 1080, 0.2, 0.16, 'sine'); }
    coin() { this.tone(980, 1320, 0.09, 0.1, 'sine'); }
  }

  const sfx = new SoundFX();

  const state = {
    active: false,
    paused: false,
    score: 0,
    runCoins: 0,
    level: 1,
    lives: 3,
    combo: 0,
    comboTimer: 0,
    shake: 0,
    bossSpawnedAtLevel: 0
  };

  const ship = {
    x: 0,
    y: 0,
    radius: 26,
    speed: 460,
    fireCooldown: 0,
    tripleTimer: 0,
    shieldTimer: 0
  };

  const input = {
    keys: new Set(),
    pointerDown: false
  };

  let stars = [];
  let bullets = [];
  let enemyShots = [];
  let enemies = [];
  let drops = [];
  let sparks = [];
  let boss = null;

  function initStars() {
    stars = Array.from({ length: 65 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      z: 0.4 + Math.random() * 1.6
    }));
  }

  function createEnemy() {
    const roll = Math.random();
    let kind = 'scout';
    if (roll > 0.78) kind = 'interceptor';
    else if (roll > 0.58 && state.level >= 2) kind = 'cruiser';

    const specs = {
      scout: { r: 18, hp: 1, speed: 170 + state.level * 14, pts: 10, color: '#f43f5e' },
      interceptor: { r: 16, hp: 1, speed: 255 + state.level * 18, pts: 20, color: '#fbbf24' },
      cruiser: { r: 24, hp: 2 + Math.floor(state.level / 4), speed: 130 + state.level * 10, pts: 30, color: '#a855f7' }
    }[kind];

    return {
      kind,
      x: 40 + Math.random() * Math.max(40, width - 80),
      y: -30 - Math.random() * 260,
      r: specs.r,
      hp: specs.hp,
      maxHp: specs.hp,
      speed: specs.speed,
      pts: specs.pts,
      color: specs.color,
      wobble: Math.random() * Math.PI * 2
    };
  }

  function spawnBoss() {
    const hp = 35 + state.level * 10;
    boss = {
      x: width * 0.5,
      y: 125,
      w: 134,
      h: 64,
      hp,
      maxHp: hp,
      vx: 160 + state.level * 8,
      shotTimer: 1.2
    };
  }

  function burst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 220;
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
    if (guaranteedCoin || Math.random() < 0.45) {
      drops.push({ x, y, vy: 145, type: 'coin', r: 11, color: '#fbbf24' });
    }
    if (Math.random() < 0.14) {
      const pool = ['triple', 'shield', 'repair'];
      const type = pool[Math.floor(Math.random() * pool.length)];
      const colors = { triple: '#c084fc', shield: '#38bdf8', repair: '#4ade80' };
      drops.push({ x: x + 14, y, vy: 130, type, r: 14, color: colors[type] });
    }
  }

  function refreshMenus() {
    dom.homeBest.textContent = saveData.bestScore;
    dom.homeCoins.textContent = saveData.coins;
    dom.hangarCoins.textContent = saveData.coins;

    const u = saveData.upgrades;
    document.getElementById('lvl-fire').textContent = u.fire;
    document.getElementById('lvl-power').textContent = u.power;
    document.getElementById('lvl-hull').textContent = u.hull;

    const costs = {
      fire: u.fire * 50,
      power: u.power * 75,
      hull: u.hull * 100
    };

    const btnFire = document.getElementById('buy-fire');
    const btnPower = document.getElementById('buy-power');
    const btnHull = document.getElementById('buy-hull');

    btnFire.textContent = u.fire >= 5 ? 'الحد الأقصى' : `ترقية (${costs.fire})`;
    btnFire.disabled = u.fire >= 5 || saveData.coins < costs.fire;

    btnPower.textContent = u.power >= 5 ? 'الحد الأقصى' : `ترقية (${costs.power})`;
    btnPower.disabled = u.power >= 5 || saveData.coins < costs.power;

    btnHull.textContent = u.hull >= 3 ? 'الحد الأقصى' : `ترقية (${costs.hull})`;
    btnHull.disabled = u.hull >= 3 || saveData.coins < costs.hull;
  }

  function syncHud() {
    dom.score.textContent = state.score;
    dom.level.textContent = state.level;
    dom.coins.textContent = saveData.coins + state.runCoins;
    dom.lives.textContent = '♥'.repeat(Math.max(0, state.lives));

    if (state.combo >= 2) {
      dom.combo.textContent = `x${Math.min(5, state.combo)}`;
      dom.combo.classList.remove('hidden');
    } else {
      dom.combo.classList.add('hidden');
    }
  }

  function startRun() {
    fitScreen();
    state.active = true;
    state.paused = false;
    state.score = 0;
    state.runCoins = 0;
    state.level = 1;
    state.lives = 2 + saveData.upgrades.hull;
    state.combo = 0;
    state.comboTimer = 0;
    state.shake = 0;
    state.bossSpawnedAtLevel = 0;

    ship.x = width * 0.5;
    ship.y = height - 92;
    ship.fireCooldown = 0;
    ship.tripleTimer = 0;
    ship.shieldTimer = 2.0;

    bullets = [];
    enemyShots = [];
    drops = [];
    sparks = [];
    boss = null;
    enemies = Array.from({ length: 5 }, () => createEnemy());

    dom.home.classList.add('hidden');
    dom.hangar.classList.add('hidden');
    dom.guide.classList.add('hidden');
    dom.over.classList.add('hidden');
    dom.hud.classList.remove('hidden');
    dom.touchPad.classList.remove('hidden');
    dom.btnPause.textContent = '⏸';
    syncHud();
  }

  function finishRun() {
    state.active = false;
    dom.hud.classList.add('hidden');
    dom.touchPad.classList.add('hidden');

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
    state.shake = 14;
    ship.shieldTimer = 1.4;
    sfx.boom();
    burst(ship.x, ship.y, '#38bdf8', 22);
    syncHud();
    if (state.lives <= 0) finishRun();
  }

  function update(dt) {
    for (const s of stars) {
      s.y += (55 + state.level * 6) * s.z * dt;
      if (s.y > height) {
        s.y = 0;
        s.x = Math.random() * width;
      }
    }

    if (!state.active || state.paused) return;

    ship.y = height - 92;
    if (ship.tripleTimer > 0) ship.tripleTimer -= dt;
    if (ship.shieldTimer > 0) ship.shieldTimer -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - 45 * dt);

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        syncHud();
      }
    }

    if (input.keys.has('arrowleft') || input.keys.has('a')) {
      ship.x -= ship.speed * dt;
    }
    if (input.keys.has('arrowright') || input.keys.has('d')) {
      ship.x += ship.speed * dt;
    }
    ship.x = Math.max(ship.radius + 8, Math.min(width - ship.radius - 8, ship.x));

    const fireInterval = Math.max(0.08, 0.22 - saveData.upgrades.fire * 0.025);
    const dmg = saveData.upgrades.power;
    ship.fireCooldown -= dt;

    if (ship.fireCooldown <= 0) {
      sfx.shoot();
      if (ship.tripleTimer > 0) {
        bullets.push({ x: ship.x, y: ship.y - 26, vx: 0, vy: -760, dmg });
        bullets.push({ x: ship.x - 14, y: ship.y - 18, vx: -130, vy: -740, dmg });
        bullets.push({ x: ship.x + 14, y: ship.y - 18, vx: 130, vy: -740, dmg });
      } else {
        bullets.push({ x: ship.x, y: ship.y - 26, vx: 0, vy: -760, dmg });
      }
      ship.fireCooldown = fireInterval;
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -20 || b.x < -20 || b.x > width + 20) {
        bullets.splice(i, 1);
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

    if (state.level % 5 === 0 && !boss && state.bossSpawnedAtLevel !== state.level) {
      spawnBoss();
      state.bossSpawnedAtLevel = state.level;
    }

    if (boss) {
      boss.x += boss.vx * dt;
      if (boss.x - boss.w * 0.5 < 16 || boss.x + boss.w * 0.5 > width - 16) {
        boss.vx *= -1;
      }

      boss.shotTimer -= dt;
      if (boss.shotTimer <= 0) {
        enemyShots.push({ x: boss.x - 35, y: boss.y + 30, vx: -40, vy: 280, r: 7 });
        enemyShots.push({ x: boss.x + 35, y: boss.y + 30, vx: 40, vy: 280, r: 7 });
        boss.shotTimer = Math.max(0.65, 1.35 - state.level * 0.04);
      }

      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        if (Math.abs(b.x - boss.x) < boss.w * 0.5 && Math.abs(b.y - boss.y) < boss.h * 0.5) {
          bullets.splice(i, 1);
          boss.hp -= b.dmg;
          burst(b.x, b.y, '#fb923c', 4);
          if (boss.hp <= 0) {
            sfx.boom();
            state.shake = 18;
            burst(boss.x, boss.y, '#f43f5e', 40);
            state.score += 250;
            state.runCoins += 25;
            boss = null;
            advanceLevel();
            break;
          }
        }
      }
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      e.y += e.speed * dt;
      if (e.kind === 'interceptor') {
        e.wobble += 4 * dt;
        e.x += Math.sin(e.wobble) * 110 * dt;
      }

      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 10) {
          bullets.splice(j, 1);
          e.hp -= b.dmg;
          if (e.hp <= 0) {
            sfx.boom();
            burst(e.x, e.y, e.color, 16);
            dropLoot(e.x, e.y, e.kind === 'cruiser');
            state.combo += 1;
            state.comboTimer = 2.6;
            const mult = Math.min(5, Math.max(1, state.combo));
            state.score += e.pts * mult;
            advanceLevel();
            enemies[i] = createEnemy();
          } else {
            burst(b.x, b.y, '#ffffff', 4);
          }
          break;
        }
      }

      if (Math.hypot(ship.x - e.x, ship.y - e.y) < e.r + ship.radius - 6) {
        enemies[i] = createEnemy();
        hurtShip();
      } else if (e.y > height + 30) {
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
          state.runCoins += 5;
        } else {
          sfx.pickup();
          if (d.type === 'triple') ship.tripleTimer = 8.0;
          else if (d.type === 'shield') ship.shieldTimer = 8.0;
          else if (d.type === 'repair') state.lives = Math.min(5, state.lives + 1);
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
      sp.life -= 2.2 * dt;
      if (sp.life <= 0) sparks.splice(i, 1);
    }
  }

  function advanceLevel() {
    const next = Math.floor(state.score / 180) + 1;
    if (next > state.level) {
      state.level = next;
      if (enemies.length < 8) enemies.push(createEnemy());
    }
    syncHud();
  }

  function render() {
    ctx.save();
    if (state.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }

    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, width, height);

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

    if (ship.shieldTimer > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 40, 0, Math.PI * 2);
      ctx.stroke();
    }

    // رسم المركبة بتفاصيل هندسية
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-7, 20);
    ctx.lineTo(7, 20);
    ctx.lineTo(0, 32 + Math.random() * 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(24, 20);
    ctx.lineTo(0, 11);
    ctx.lineTo(-24, 20);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(0, -2, 5, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#4ade80';
    for (const b of bullets) {
      ctx.fillRect(b.x - 2.5, b.y - 14, 5, 16);
    }

    ctx.fillStyle = '#f43f5e';
    for (const es of enemyShots) {
      ctx.beginPath();
      ctx.arc(es.x, es.y, es.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const d of drops) {
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (boss) {
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(boss.x - boss.w * 0.5, boss.y - boss.h * 0.5, boss.w, boss.h);
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(boss.x - boss.w * 0.5, boss.y - boss.h * 0.5 - 14, boss.w, 8);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(boss.x - boss.w * 0.5, boss.y - boss.h * 0.5 - 14, boss.w * ratio, 8);
    }

    for (const e of enemies) {
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y + e.r);
      ctx.lineTo(e.x + e.r, e.y - e.r * 0.75);
      ctx.lineTo(e.x, e.y - e.r * 0.35);
      ctx.lineTo(e.x - e.r, e.y - e.r * 0.75);
      ctx.closePath();
      ctx.fill();
    }

    for (const sp of sparks) {
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x, sp.y, 4, 4);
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

  // ربط أزرار الواجهة
  document.getElementById('btn-start').addEventListener('click', startRun);
  document.getElementById('btn-retry').addEventListener('click', startRun);

  document.getElementById('btn-hangar').addEventListener('click', () => {
    refreshMenus();
    dom.home.classList.add('hidden');
    dom.hangar.classList.remove('hidden');
  });
  document.getElementById('btn-hangar-back').addEventListener('click', () => {
    dom.hangar.classList.add('hidden');
    dom.home.classList.remove('hidden');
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

  function buyUpgrade(key, baseCost, maxLvl) {
    const cur = saveData.upgrades[key];
    const cost = cur * baseCost;
    if (cur < maxLvl && saveData.coins >= cost) {
      saveData.coins -= cost;
      saveData.upgrades[key] = cur + 1;
      sfx.pickup();
      persistSave();
      refreshMenus();
    }
  }

  document.getElementById('buy-fire').addEventListener('click', () => buyUpgrade('fire', 50, 5));
  document.getElementById('buy-power').addEventListener('click', () => buyUpgrade('power', 75, 5));
  document.getElementById('buy-hull').addEventListener('click', () => buyUpgrade('hull', 100, 3));

  dom.btnMute.addEventListener('click', () => {
    sfx.muted = !sfx.muted;
    dom.btnMute.textContent = sfx.muted ? '🔇' : '🔊';
  });

  dom.btnPause.addEventListener('click', () => {
    if (!state.active) return;
    state.paused = !state.paused;
    dom.btnPause.textContent = state.paused ? '▶' : '⏸';
  });

  window.addEventListener('keydown', (e) => input.keys.add(e.key.toLowerCase()));
  window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));

  const padLeft = document.getElementById('pad-left');
  const padRight = document.getElementById('pad-right');
  padLeft.addEventListener('pointerdown', () => input.keys.add('arrowleft'));
  padLeft.addEventListener('pointerup', () => input.keys.delete('arrowleft'));
  padLeft.addEventListener('pointerleave', () => input.keys.delete('arrowleft'));
  padRight.addEventListener('pointerdown', () => input.keys.add('arrowright'));
  padRight.addEventListener('pointerup', () => input.keys.delete('arrowright'));
  padRight.addEventListener('pointerleave', () => input.keys.delete('arrowright'));

  canvas.addEventListener('pointerdown', (e) => {
    if (!state.active || state.paused) return;
    input.pointerDown = true;
    ship.x = e.clientX;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.active || state.paused) return;
    if (input.pointerDown || e.pointerType === 'mouse') {
      ship.x = e.clientX;
    }
  });
  window.addEventListener('pointerup', () => {
    input.pointerDown = false;
  });

  window.addEventListener('resize', fitScreen);
  fitScreen();
  initStars();
  refreshMenus();
  requestAnimationFrame(frame);
})();