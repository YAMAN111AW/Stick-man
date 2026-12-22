(function () {
  const Z_TYPES = {
    shambler: { hp: 38, spd: 118, dmg: 11, scale: 1.0,  col: '#65a30d', dark: '#365314', eye: '#fef08a', range: 48, cd: 1.25 },
    runner:   { hp: 28, spd: 258, dmg: 9,  scale: 0.94, col: '#84cc16', dark: '#2f4912', eye: '#ef4444', range: 50, cd: 0.85 },
    brute:    { hp: 98, spd: 86,  dmg: 18, scale: 1.36, col: '#4d7c0f', dark: '#1a2e05', eye: '#fb923c', range: 68, cd: 1.65 },
    spitter:  { hp: 34, spd: 132, dmg: 9,  scale: 0.98, col: '#22c55e', dark: '#14532d', eye: '#bef264', range: 330, cd: 2.4 },
    boss:     { hp: 420, spd: 136, dmg: 16, scale: 1.84, col: '#4a1d1f', dark: '#260d0e', eye: '#ff2d20', range: 96, cd: 1.35 },
    boss2:    { hp: 540, spd: 162, dmg: 17, scale: 1.9,  col: '#0e4f47', dark: '#062622', eye: '#22d3ee', range: 108, cd: 1.2 }
  };

  function isBossType(t) { return t === 'boss' || t === 'boss2'; }

  function buildWave(num) {
    if (num === 1) return { name: 'الموجة 1 — الصحوة', queue: ['shambler','shambler','shambler','shambler','shambler'] };
    if (num === 2) return { name: 'الموجة 2 — الصيّادون', queue: ['shambler','runner','shambler','runner','shambler','runner','shambler'] };
    if (num === 3) return { name: 'الموجة 3 — العمالقة', queue: ['shambler','brute','runner','shambler','brute','runner','shambler'] };
    if (num === 4) return { name: 'الموجة 4 — الوباء السام', queue: ['spitter','runner','brute','spitter','shambler','runner','brute','spitter'] };
    if (num === 5) return { name: 'الموجة 5 — آكل العظام', queue: ['boss'], isBoss: true, bossName: '☠ آكل العظام — BOSS' };
    if (num === 10) return { name: 'الموجة 10 — ملك الطاعون', queue: ['boss2'], isBoss: true, bossName: '⚡ ملك الطاعون الكهربائي — BOSS' };

    // موجات 6..9 والطور اللانهائي (11+)
    const q = [];
    const total = num < 10 ? (6 + num) : Math.min(26, 8 + Math.floor((num - 6) * 1.4));
    for (let i = 0; i < total; i++) {
      const r = Math.random();
      if (r < 0.28) q.push('shambler');
      else if (r < 0.56) q.push('runner');
      else if (r < 0.78) q.push('spitter');
      else q.push('brute');
    }
    if (num > 10 && num % 5 === 0) {
      q.push(Math.random() < 0.5 ? 'boss2' : 'boss');
      return { name: `♾ الموجة ${num} — زعيم!`, queue: q, isBoss: true, bossName: `♾ زعيم الموجة ${num}` };
    }
    return { name: num > 10 ? `♾ الموجة ${num}` : `الموجة ${num} — جحافل متصاعدة`, queue: q };
  }

  const graves = Array.from({ length: 14 }, (_, i) => ({ x: 110 + i * 96 + ((i * 37) % 24), h: 32 + ((i * 19) % 26), w: 24 + ((i * 13) % 10), tilt: ((i % 3) - 1) * 0.14 }));
  const trees = [180, 560, 980, 1330];
  let fogs = null;
  function getFogs() {
    if (!fogs) fogs = Array.from({ length: 14 }, () => ({ x: Math.random() * WORLD_W, y: GROUND_Y - 12 - Math.random() * 55, w: 160 + Math.random() * 140, spd: 14 + Math.random() * 18 }));
    return fogs;
  }

  let active = false, coop = false, isHost = true;
  let stage = 1, kills = 0, nextId = 1, endless = false, pausedChoice = false, choiceKind = 0;
  let spawnQueue = [], spawnTimer = 0, breakTimer = 0, inBreak = false;
  let zombies = [], corpses = [], acids = [], waves = [], bossGhosts = [], medkits = [];
  let syncTimer = 0, medTimer = 8.5, playerHitCd = [0, 0], currentBossLabel = '☠ آكل العظام — BOSS';

  function reportScore(w) {
    try { socket.emit('submitZombieScore', { tgId: MY_TG_ID, name: MY_NAME, wave: w, kills }); } catch (e) {}
  }

  function showChoiceModal(kind) {
    pausedChoice = true; choiceKind = kind;
    const m = document.getElementById('zChoiceModal');
    if (!m) return;
    document.getElementById('zChoiceTitle').textContent = kind === 10 ? '👑 انتصار عظيم! (الموجة 10)' : '🏆 نصر! (الموجة 5)';
    document.getElementById('zChoiceDesc').textContent = kind === 10
      ? `هزمت الزعيمين (${kills} قتيل)! هل تريد الاستمرار في الطور اللانهائي وتسجيل أعلى رقم قياسي في المتصدرين؟`
      : `هزمت آكل العظام (${kills} قتيل)! هل تريد المتابعة للموجات 6–10 وقتال الزعيم الثاني أم الخروج؟`;
    document.getElementById('btnZContinue').textContent = kind === 10 ? '♾ الاستمرار (لانهائي)' : '🔥 المتابعة (موجة 6–10)';
    m.style.display = 'flex';
    document.getElementById('btnZContinue').style.display = (!coop || isHost) ? 'block' : 'none';
    document.getElementById('btnZExit').style.display = (!coop || isHost) ? 'block' : 'none';
    if (coop && !isHost) document.getElementById('zChoiceDesc').textContent += ' (بانتظار قرار المضيف...)';
  }
  function hideChoiceModal() { const m = document.getElementById('zChoiceModal'); if (m) m.style.display = 'none'; pausedChoice = false; }

  function showZHud(show) {
    const zh = document.getElementById('zombieHud'); if (zh) zh.style.display = show ? 'flex' : 'none';
    const bh = document.getElementById('bossHud'); if (bh && !show) bh.style.display = 'none';
  }
  function updateZHud() {
    const st = document.getElementById('zStageText'), kl = document.getElementById('zKillsText');
    if (st) st.textContent = stage > 10 ? `♾ موجة ${stage}` : `موجة ${stage}/${endless ? '∞' : (stage > 5 ? 10 : 5)}`;
    if (kl) kl.textContent = `☠ ${kills}`;
    const boss = zombies.find(z => isBossType(z.type));
    const bh = document.getElementById('bossHud'), bf = document.getElementById('bossHpFill'), bt = document.getElementById('bossHpText');
    if (boss && bh) {
      bh.style.display = 'block';
      const titleEl = bh.firstElementChild;
      if (titleEl && titleEl.firstChild) titleEl.firstChild.textContent = (boss.type === 'boss2' ? '⚡ ملك الطاعون — BOSS ' : '☠ آكل العظام — BOSS ');
      bf.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
      bf.style.background = boss.type === 'boss2' ? 'linear-gradient(90deg,#0891b2,#84cc16)' : 'linear-gradient(90deg,#7e22ce,#ef4444)';
      if (bt) bt.textContent = `${Math.ceil(Math.max(0, boss.hp))} / ${boss.maxHp}`;
    } else if (bh) bh.style.display = 'none';
  }

  function startStage(num) {
    stage = num; inBreak = false; medTimer = 7.5;
    const w = buildWave(stage);
    spawnQueue = [...w.queue]; spawnTimer = 0.7;
    if (w.bossName) currentBossLabel = w.bossName;
    if (stage > 1) {
      [p0, p1].forEach((f, idx) => {
        if (!coop && idx === 1) return;
        if (f.hp <= 0) { f.hp = 120; f.state = 'idle'; spawnShockwave(f.x, f.y - 40, '#22c55e', 70); spawnText(f.x, f.y - 95, 'عودة للحياة!', '#22c55e', 20); }
        else f.hp = Math.min(MAX_HP, f.hp + 80);
      });
      activeWeapon = { id: Date.now(), type: WEAPON_LIST[Math.floor(Math.random() * 4)], x: 580 + Math.random() * 340, y: 140, vy: 0 };
      updateHUD();
    }
    showBanner(w.isBoss ? currentBossLabel : w.name, 1400, w.isBoss ? 'ko' : '');
    sfx.beep(Boolean(w.isBoss)); updateZHud();
  }

  function spawnZombie(type) {
    const spec = Z_TYPES[type];
    const fromLeft = Math.random() < 0.5;
    const x = isBossType(type) ? WORLD_W / 2 : (fromLeft ? WALL_L + 36 : WALL_R - 36);
    const y = isBossType(type) ? GROUND_Y - 120 : GROUND_Y;
    const hpMul = stage > 10 ? (1 + (stage - 10) * 0.08) : (stage > 5 ? 1.15 : 1);
    const maxHp = Math.round(spec.hp * hpMul);
    zombies.push({
      id: nextId++, type, x, y, vx: 0, vy: 0, facing: fromLeft ? 1 : -1,
      hp: maxHp, maxHp, onGround: !isBossType(type),
      state: 'walk', anim: Math.random() * 6, hitFlash: 0, hitstun: 0, atkCd: 0.7,
      aiTimer: 1.5, phase: 1, chargeDir: 1, telegraph: 0, slamArmed: false,
      atkLock: 0, atkDur: 0.38, spitT: 0, stunT: 0, castT: 0,
      scale: spec.scale, w: 34 * spec.scale, h: 80 * spec.scale, recoil: 0, ghostT: 0
    });
    if (isBossType(type)) { triggerShake(16, 0.4); spawnShockwave(x, GROUND_Y - 20, type === 'boss2' ? '#22d3ee' : '#dc2626', 195); sfx.ko(); }
    else spawnHitSparks(x, GROUND_Y - 30, '#84cc16', 10);
  }

  function spawnCorpse(z, kx) {
    corpses.push({
      type: z.type, x: z.x, y: z.y, facing: z.facing, scale: z.scale,
      vx: Math.max(-360, Math.min(360, (kx || -z.facing * 140) * 0.65)),
      vy: isBossType(z.type) ? -220 : -260 - Math.random() * 80,
      rot: 0, vrot: -z.facing * (isBossType(z.type) ? 3.0 : 5.2),
      life: isBossType(z.type) ? 5.0 : 3.6, bounced: false,
      col: z.type === 'boss2' ? '#0e4f47' : (z.type === 'boss' ? '#4a1d1f' : (Z_TYPES[z.type] ? Z_TYPES[z.type].col : '#65a30d'))
    });
  }

  function damagePlayer(f, dmg, kx, ky) {
    const idx = f.side;
    if (playerHitCd[idx] > 0 || f.hp <= 0) return;
    const blk = f.state === 'block';
    const real = blk ? Math.max(2, Math.round(dmg * 0.25)) : dmg;
    f.hp = Math.max(0, f.hp - real);
    f.vx = blk ? kx * 0.35 : kx;
    if (!blk) { f.vy = ky; f.onGround = false; f.state = 'hitstun'; f.stateTimer = 0.22; f.hitFlash = 0.14; sfx.hit(dmg >= 16); triggerShake(dmg >= 16 ? 9 : 4, 0.13); spawnText(f.x, f.y - 84, `-${real}`, '#ef4444', 22); }
    else { sfx.block(); spawnText(f.x, f.y - 84, 'صد!', '#93c5fd', 16); }
    playerHitCd[idx] = 0.62;
    spawnHitSparks(f.x, f.y - 44, blk ? '#93c5fd' : '#ef4444', 9);
    if (f.hp <= 0) { f.state = 'ko'; sfx.ko(); }
    updateHUD();
  }

  function hurtZombie(z, dmg, kx, ky) {
    if (!z || z.hp <= 0) return;
    const boss = isBossType(z.type);
    const realDmg = (boss && z.state === 'bossStun') ? Math.round(dmg * 1.4) : dmg;
    z.hp -= realDmg; z.hitFlash = 0.13; z.recoil = 0.22;
    const heavy = boss || z.type === 'brute';
    z.vx = heavy ? kx * 0.22 : kx * 0.72;
    if (!heavy) { z.vy = ky * 0.72; z.onGround = false; z.hitstun = 0.24; }
    hitstop = realDmg >= 18 ? 0.04 : 0.024;
    sfx.hit(realDmg >= 18); triggerShake(realDmg >= 18 ? 8 : 4, 0.1);
    spawnHitSparks(z.x, z.y - z.h * 0.55, z.type === 'boss2' ? '#22d3ee' : (boss ? '#ef4444' : '#a3e635'), 12);
    spawnText(z.x, z.y - z.h - 8, (boss && z.state === 'bossStun' ? `CRIT -${realDmg}!` : `-${realDmg}`), (boss && z.state === 'bossStun') ? '#fde047' : (realDmg >= 18 ? '#fb923c' : '#fde047'), realDmg >= 18 ? 25 : 20);
    if (z.hp <= 0) {
      kills++; spawnCorpse(z, kx);
      spawnShockwave(z.x, z.y - z.h * 0.45, z.type === 'boss2' ? '#22d3ee' : (boss ? '#fde047' : '#84cc16'), boss ? 195 : 62);
      spawnHitSparks(z.x, z.y - z.h * 0.45, z.type === 'boss2' ? '#a3e635' : (boss ? '#dc2626' : '#84cc16'), boss ? 40 : 18);
      if (boss) {
        sfx.ko(); reportScore(stage);
        if (stage === 5 || stage === 10) {
          showBanner('VICTORY!', 1200);
          setTimeout(() => { if (active && !gameOver) showChoiceModal(stage); }, 1100);
          if (coop) socket.emit('zombieDecision', { action: 'ask', kind: stage });
        }
      }
      updateZHud();
    }
  }
  function targetPlayer(z) {
    const alive = coop ? [p0, p1].filter(p => p.hp > 0) : (p0.hp > 0 ? [p0] : []);
    if (!alive.length) return null;
    if (alive.length === 1) return alive[0];
    return Math.hypot(alive[0].x - z.x, alive[0].y - z.y) <= Math.hypot(alive[1].x - z.x, alive[1].y - z.y) ? alive[0] : alive[1];
  }

  function updateHost(dt, now) {
    if (pausedChoice) return;
    playerHitCd[0] = Math.max(0, playerHitCd[0] - dt);
    playerHitCd[1] = Math.max(0, playerHitCd[1] - dt);
    const anyAlive = coop ? (p0.hp > 0 || p1.hp > 0) : (p0.hp > 0);
    if (!anyAlive && !gameOver) {
      gameOver = true; active = false; sfx.ko(); reportScore(stage);
      showEndScreen(`💀 سقطت في الموجة ${stage} (${kills} قتيل)`); showZHud(false); return;
    }

    if (spawnQueue.length > 0) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const nt = spawnQueue.shift(); spawnZombie(nt);
        spawnTimer = Math.max(0.65, (nt === 'runner' ? 1.05 : 1.7) - Math.max(0, stage - 5) * 0.06);
      }
    } else if (zombies.length === 0 && !inBreak && stage !== 5 && stage !== 10) {
      inBreak = true; breakTimer = 2.6; showBanner(`اكتملت الموجة ${stage}!`, 1200); sfx.parry(); reportScore(stage);
    } else if (zombies.length === 0 && !inBreak && (stage === 5 || stage === 10) && endless && stage > 10) {
      inBreak = true; breakTimer = 2.6;
    }
    if (inBreak) { breakTimer -= dt; if (breakTimer <= 0) startStage(stage + 1); }

    const hasBoss = zombies.some(z => isBossType(z.type));
    if (hasBoss || stage > 6) {
      medTimer -= dt;
      if (medTimer <= 0 && medkits.length === 0) {
        medTimer = hasBoss ? 9.5 : 12.5;
        medkits.push({ x: 300 + Math.random() * 900, y: 120, vy: 0 });
        spawnText(750, 180, '💚 إسعاف!', '#4ade80', 18);
      }
      if (!activeWeapon && Math.random() < dt * 0.08) {
        activeWeapon = { id: Date.now(), type: WEAPON_LIST[Math.floor(Math.random() * 4)], x: 360 + Math.random() * 780, y: 120, vy: 0 };
      }
    }

    for (let i = medkits.length - 1; i >= 0; i--) {
      const m = medkits[i], py = m.y; m.vy += 900 * dt; m.y += m.vy * dt;
      for (const pl of PLATFORMS) if (m.x > pl.x && m.x < pl.x + pl.w && py <= pl.y && m.y >= pl.y) { m.y = pl.y; m.vy = 0; }
      if (m.y >= GROUND_Y) { m.y = GROUND_Y; m.vy = 0; }
      let picked = false;
      for (const f of (coop ? [p0, p1] : [p0])) {
        if (f.hp > 0 && Math.hypot(f.x - m.x, (f.y - 36) - (m.y - 16)) < 48) {
          f.hp = Math.min(MAX_HP, f.hp + 65); updateHUD(); sfx.parry();
          spawnShockwave(m.x, m.y - 16, '#4ade80', 60); spawnText(f.x, f.y - 94, '+65 HP 💚', '#4ade80', 22);
          picked = true; break;
        }
      }
      if (picked) medkits.splice(i, 1);
    }

    for (let i = zombies.length - 1; i >= 0; i--) {
      const z = zombies[i];
      if (z.hp <= 0) { zombies.splice(i, 1); continue; }
      const spec = Z_TYPES[z.type];
      z.anim += dt;
      ['hitFlash','hitstun','atkCd','atkLock','telegraph','recoil','castT','spitT','stunT'].forEach(k => { if (z[k] > 0) z[k] -= dt; });

      const tgt = targetPlayer(z);
      if (tgt && z.hitstun <= 0) {
        const dx = tgt.x - z.x, dist = Math.abs(dx), dy = tgt.y - z.y;
        if (z.type === 'boss' || z.type === 'boss2') {
          const b2 = z.type === 'boss2';
          if (z.hp < z.maxHp * 0.5 && z.phase === 1) {
            z.phase = 2; spawnShockwave(z.x, z.y - 70, b2 ? '#22d3ee' : '#ff3b30', 210);
            showBanner(b2 ? '⚡ عاصفة الطاعون!' : '🩸 طور الهياج!', 950, 'ko');
            if (b2) { spawnZombie('runner'); spawnZombie('runner'); } else spawnZombie('shambler');
          }
          const mul = z.phase === 2 ? 1.2 : 1.0;
          if (z.state === 'bossStun') {
            z.vx *= 0.8; if (z.stunT <= 0) { z.state = 'walk'; z.aiTimer = 1.4; }
          } else if (z.state === 'bossCharge') {
            z.vx = z.chargeDir * (b2 ? 620 : 520) * mul;
            z.ghostT -= dt;
            if (z.ghostT <= 0) { z.ghostT = 0.045; bossGhosts.push({ x: z.x, y: z.y, f: z.facing, life: 0.22, maxLife: 0.22, col: b2 ? '#22d3ee' : '#dc2626' }); }
            if (Math.abs(tgt.x - z.x) < 76 && Math.abs(tgt.y - z.y) < 88) damagePlayer(tgt, b2 ? 19 : 18, z.chargeDir * 440, -200);
            if (z.atkLock <= 0) { z.state = 'bossStun'; z.stunT = 1.3; spawnText(z.x, z.y - 180, '⚡ اضرب الآن!', '#fde047', 20); }
          } else if (z.state === 'bossTele') {
            z.vx *= 0.65;
            if (Math.random() < 0.55) particles.push({ x: z.x - z.facing * 24, y: GROUND_Y - 6, vx: -z.facing * (60 + Math.random() * 80), vy: -40 - Math.random() * 50, life: 0.26, maxLife: 0.26, size: 4, color: b2 ? '#22d3ee' : '#fde047' });
            if (z.telegraph <= 0) {
              if (b2 && Math.random() < 0.55) {
                // انتقال كهربائي خاطف خلف اللاعب ثم ضربة!
                spawnShockwave(z.x, z.y - 50, '#22d3ee', 95);
                z.x = Math.max(WALL_L + 60, Math.min(WALL_R - 60, tgt.x - tgt.facing * 95));
                z.facing = tgt.x >= z.x ? 1 : -1;
                spawnShockwave(z.x, z.y - 50, '#a3e635', 95);
                z.state = 'bossStun'; z.stunT = 1.25; z.atkLock = 0.42; z.atkDur = 0.42; sfx.dash();
                damagePlayer(tgt, 17, z.facing * 380, -180);
                spawnText(z.x, z.y - 180, '⚡ اضرب الآن!', '#fde047', 20);
              } else {
                z.state = 'bossCharge'; z.atkLock = 0.5; sfx.dash(); spawnShockwave(z.x, z.y - 60, b2 ? '#22d3ee' : '#ff3b30', 110);
              }
            }
          } else if (z.state === 'bossSlam') {
            if (z.onGround && z.slamArmed) {
              z.slamArmed = false; z.state = 'bossStun'; z.stunT = 1.25; z.atkLock = 0.36; z.atkDur = 0.36;
              sfx.wallBounce(); triggerShake(14, 0.28); spawnShockwave(z.x, GROUND_Y - 8, b2 ? '#22d3ee' : '#dc2626', 180);
              spawnText(z.x, z.y - 180, '⚡ اضرب الآن!', '#fde047', 20);
              waves.push({ x: z.x - 24, dir: -1, life: 1.4, spd: (b2 ? 410 : 340) * mul, c: b2 ? '#22d3ee' : '#ef4444' }, { x: z.x + 24, dir: 1, life: 1.4, spd: (b2 ? 410 : 340) * mul, c: b2 ? '#22d3ee' : '#ef4444' });
            }
          } else if (z.state === 'bossCast') {
            z.vx *= 0.8; z.vy = Math.min(z.vy, -8);
            if (z.castT <= 0) {
              if (b2) {
                for (let k = 0; k < 4; k++) acids.push({ x: 260 + Math.random() * 980, y: 120, vx: (Math.random() - 0.5) * 90, vy: 80, life: 2.8, col: '#22d3ee' });
              } else {
                for (let k = -1; k <= 1; k++) acids.push({ x: z.x + z.facing * 42, y: z.y - 104, vx: z.facing * (260 + k * 75), vy: -220 - k * 45, life: 2.6, col: '#84cc16' });
              }
              sfx.whoosh(true); z.state = 'walk'; z.aiTimer = 1.9 / mul;
            }
          } else {
            z.facing = dx >= 0 ? 1 : -1;
            if (dist > 100) z.vx = z.facing * spec.spd * mul;
            else {
              z.vx *= 0.7;
              if (z.atkCd <= 0) { z.atkCd = spec.cd / mul; z.atkLock = 0.44; z.atkDur = 0.44; sfx.whoosh(true); damagePlayer(tgt, spec.dmg, z.facing * 360, -170); }
            }
            z.aiTimer -= dt;
            if (z.aiTimer <= 0) {
              const r = Math.random();
              if (r < 0.38) { z.state = 'bossTele'; z.chargeDir = z.facing; z.telegraph = 0.62; z.aiTimer = 2.1; spawnText(z.x, z.y - 185, b2 ? '⚡ وميض قاتل!' : '⚠️ اندفاع!', b2 ? '#22d3ee' : '#ff3b30', 22); }
              else if (r < 0.72) { z.state = 'bossSlam'; z.vy = -710; z.vx = dx * 0.95; z.onGround = false; z.slamArmed = true; sfx.jump(); spawnText(z.x, z.y - 185, '⚠️ سحق!', b2 ? '#a3e635' : '#f97316', 22); }
              else { z.state = 'bossCast'; z.castT = 0.52; spawnText(z.x, z.y - 185, b2 ? '☣ مطر سام!' : '☣ نفث السم!', b2 ? '#22d3ee' : '#a3e635', 22); }
            }
          }
        } else if (z.type === 'spitter') {
          z.facing = dx >= 0 ? 1 : -1;
          if (z.state === 'spitWind') {
            z.vx *= 0.7;
            if (z.spitT <= 0) {
              acids.push({ x: z.x + z.facing * 24, y: z.y - 68, vx: z.facing * 335, vy: -225, life: 2.5, col: '#a3e635' });
              spawnHitSparks(z.x + z.facing * 24, z.y - 68, '#bef264', 8);
              z.state = 'spitFire'; z.atkLock = 0.28; z.atkDur = 0.28; z.atkCd = spec.cd; sfx.whoosh(false);
            }
          } else if (z.state === 'spitFire') { z.vx *= 0.75; if (z.atkLock <= 0) z.state = 'walk'; }
          else {
            if (dist < 185) z.vx = -z.facing * spec.spd; else if (dist > 350) z.vx = z.facing * spec.spd; else z.vx *= 0.85;
            if (z.atkCd <= 0 && dist < 440) { z.state = 'spitWind'; z.spitT = 0.44; }
          }
        } else {
          z.facing = dx >= 0 ? 1 : -1;
          if (dist > spec.range - 8) z.vx = z.facing * spec.spd;
          else {
            z.vx *= 0.6;
            if (z.atkCd <= 0 && Math.abs(dy) < 62) { z.atkCd = spec.cd; z.atkLock = 0.38; z.atkDur = 0.38; sfx.whoosh(z.type === 'brute'); damagePlayer(tgt, spec.dmg, z.facing * (z.type === 'brute' ? 430 : 220), z.type === 'brute' ? -220 : -85); }
          }
          if (z.onGround && dy < -75 && dist < 240 && Math.random() < 0.03) { z.vy = -610; z.onGround = false; }
        }
      } else { z.vx *= Math.pow(0.08, dt); }

      const py = z.y; z.vy += GRAVITY * dt; z.x += z.vx * dt; z.y += z.vy * dt;
      if (z.x < WALL_L + 22) { z.x = WALL_L + 22; z.vx = 0; }
      if (z.x > WALL_R - 22) { z.x = WALL_R - 22; z.vx = 0; }
      z.onGround = false;
      if (z.vy >= 0 && z.state !== 'bossSlam') for (const pl of PLATFORMS) if (z.x > pl.x && z.x < pl.x + pl.w && py <= pl.y + 4 && z.y >= pl.y) { z.y = pl.y; z.vy = 0; z.onGround = true; }
      if (z.y >= GROUND_Y) { z.y = GROUND_Y; z.vy = 0; z.onGround = true; }
    }

    for (let i = acids.length - 1; i >= 0; i--) {
      const a = acids[i]; a.life -= dt; a.vy += 420 * dt; a.x += a.vx * dt; a.y += a.vy * dt;
      if (a.life <= 0 || a.y >= GROUND_Y || a.x < WALL_L || a.x > WALL_R) { spawnHitSparks(a.x, Math.min(a.y, GROUND_Y), a.col, 6); acids.splice(i, 1); continue; }
      for (const f of (coop ? [p0, p1] : [p0])) if (f.hp > 0 && Math.hypot(a.x - f.x, a.y - (f.y - 44)) < 30) { damagePlayer(f, 9, Math.sign(a.vx) * 180, -85); acids.splice(i, 1); break; }
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i]; w.life -= dt; w.x += w.dir * w.spd * dt;
      if (w.life <= 0 || w.x < WALL_L || w.x > WALL_R) { waves.splice(i, 1); continue; }
      for (const f of (coop ? [p0, p1] : [p0])) if (f.hp > 0 && Math.abs(f.x - w.x) < 28 && f.y > GROUND_Y - 52) damagePlayer(f, 12, w.dir * 320, -230);
    }

    checkPlayerHitsOnZombies(p0);
    if (coop && p1.hp > 0) checkPlayerHitsOnZombies(p1);
    updateZHud();

    if (coop && now - syncTimer > 55) {
      syncTimer = now;
      socket.emit('zombieSync', {
        stage, kills, endless,
        z: zombies.map(z => ({ id: z.id, t: z.type, x: Math.round(z.x), y: Math.round(z.y), f: z.facing, hp: Math.ceil(z.hp), m: z.maxHp, a: +z.anim.toFixed(1), p: z.phase, st: z.state, al: +(z.atkLock||0).toFixed(2), sp: +(z.spitT||0).toFixed(2), mv: Math.abs(z.vx||0)>12?1:0 })),
        ac: acids.map(a => ({ x: Math.round(a.x), y: Math.round(a.y), c: a.col })),
        wv: waves.map(w => ({ x: Math.round(w.x), c: w.c || '#ef4444' })),
        mk: medkits.map(m => ({ x: Math.round(m.x), y: Math.round(m.y) })),
        hp: [Math.ceil(p0.hp), Math.ceil(p1.hp)]
      });
    }
  }

  function checkPlayerHitsOnZombies(player) {
    if (!isAttacking(player) || player.attackHitApplied) return;
    const p = atkProgress(player); if (p < 0.16 || p > 0.72) return;
    const box = getAttackSpec(player); if (!box) return;
    let hitAny = false;
    for (const z of zombies) {
      if (z.hp <= 0) continue;
      if (Math.abs(box.x - z.x) < (box.w + z.w) * 0.5 && Math.abs(box.y - (z.y - z.h * 0.5)) < (box.h + z.h) * 0.5) {
        hitAny = true;
        if (coop && !isHost) socket.emit('zombieHit', { id: z.id, dmg: box.dmg, kx: box.kx, ky: box.ky });
        else hurtZombie(z, box.dmg, box.kx, box.ky);
      }
    }
    if (hitAny) { player.attackHitApplied = true; if (player.weapon) { player.weapon.uses--; if (player.weapon.uses <= 0) { player.weapon = null; spawnText(player.x, player.y - 92, 'انكسر السلاح!', '#f87171', 16); } } }
  }

  function drawBg(dt) {
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0, '#040a08'); sky.addColorStop(0.55, '#0f1f18'); sky.addColorStop(1, '#1a2e22');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    const mx = WORLD_W * 0.5 + (cam.x - WORLD_W * 0.5) * 0.2;
    const mg = ctx.createRadialGradient(mx, 165, 30, mx, 165, 220);
    mg.addColorStop(0, 'rgba(163,230,53,0.34)'); mg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, 165, 220, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dcfce7'; ctx.beginPath(); ctx.arc(mx, 165, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0c1511'; ctx.lineCap = 'round';
    for (const tx of trees) {
      ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(tx, GROUND_Y); ctx.quadraticCurveTo(tx + 12, GROUND_Y - 110, tx - 14, GROUND_Y - 210); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(tx, GROUND_Y - 125); ctx.lineTo(tx - 58, GROUND_Y - 185); ctx.moveTo(tx - 4, GROUND_Y - 165); ctx.lineTo(tx + 54, GROUND_Y - 215); ctx.stroke();
    }
    ctx.strokeStyle = '#1f2924'; ctx.lineWidth = 3;
    for (let x = WALL_L; x < WALL_R; x += 26) { ctx.beginPath(); ctx.moveTo(x, GROUND_Y); ctx.lineTo(x + (x % 78 === 0 ? 4 : 0), GROUND_Y - 68); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(WALL_L, GROUND_Y - 52); ctx.lineTo(WALL_R, GROUND_Y - 52); ctx.stroke();
    for (const g of graves) {
      ctx.save(); ctx.translate(g.x, GROUND_Y); ctx.rotate(g.tilt);
      ctx.fillStyle = '#26312d'; ctx.beginPath(); ctx.roundRect(-g.w / 2, -g.h, g.w, g.h, [10, 10, 0, 0]); ctx.fill();
      ctx.strokeStyle = '#131b17'; ctx.lineWidth = 2; ctx.strokeRect(-g.w / 2, -g.h, g.w, g.h); ctx.restore();
    }
    const flicker = Math.sin(performance.now() * 0.013) > -0.82 ? 0.28 : 0.06;
    ctx.fillStyle = '#111815'; ctx.fillRect(744, GROUND_Y - 240, 10, 240); ctx.fillRect(720, GROUND_Y - 240, 58, 8);
    const cone = ctx.createLinearGradient(749, GROUND_Y - 232, 749, GROUND_Y);
    cone.addColorStop(0, `rgba(190,242,100,${flicker})`); cone.addColorStop(1, 'rgba(190,242,100,0)');
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(732, GROUND_Y - 232); ctx.lineTo(766, GROUND_Y - 232); ctx.lineTo(885, GROUND_Y); ctx.lineTo(615, GROUND_Y); ctx.closePath(); ctx.fill();
  }

  function drawArenaExtras(dt) {
    for (const fg of getFogs()) {
      fg.x += fg.spd * dt; if (fg.x - fg.w > WORLD_W) fg.x = -fg.w;
      ctx.fillStyle = 'rgba(134,239,172,0.09)'; ctx.beginPath(); ctx.ellipse(fg.x, fg.y, fg.w * 0.5, 22, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBoss(z) {
    const b2 = z.type === 'boss2', rage = z.phase === 2;
    const flesh = z.hitFlash > 0 ? '#ffffff' : (b2 ? (rage ? '#115e59' : '#0e4f47') : (rage ? '#991b1b' : '#581c1c'));
    const fleshD = z.hitFlash > 0 ? '#e2e8f0' : (b2 ? '#042f2e' : '#2d0f10');
    const bone = z.hitFlash > 0 ? '#ffffff' : (b2 ? '#ccfbf1' : '#e7e5e4');
    const gutsCol = b2 ? '#22d3ee' : (rage ? '#f87171' : '#be123c');
    const bile = b2 ? (rage ? '#facc15' : '#a3e635') : (rage ? '#fb923c' : '#84cc16');
    const sc = z.scale, a = z.anim;
    const moving = z.state === 'bossCharge' || (z.state === 'walk' && (z.mv !== undefined ? z.mv : Math.abs(z.vx || 0) > 12));
    const stride = moving ? Math.sin(a * 6.2) : (z.state === 'bossTele' ? 0.55 : (z.state === 'bossStun' ? 0.45 : 0.25));
    const bob = moving ? Math.abs(Math.cos(a * 6.2)) * 4 : (z.state === 'bossStun' ? Math.sin(a * 5.2) * 2.2 : 0);
    const atkP = z.atkLock > 0 ? 1 - (z.atkLock / (z.atkDur || 0.44)) : 0;

    ctx.save(); ctx.translate(z.x, z.y);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.ellipse(0, 4, 52, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(z.facing * sc, sc);

    let hipY = -36 + bob, shX = 6, shY = -65 + bob, headX = 11, headY = -80 + bob, tilt = 0.08, rAng = 0;
    if (z.state === 'bossStun') { hipY = -26; shX = 12; shY = -50 + bob; headX = 18; headY = -62 + bob; tilt = 0.25; rAng = 0.9; }
    else if (z.state === 'bossTele') { hipY = -26; shX = -10; shY = -52; headX = -4; headY = -66; tilt = -0.2; rAng = -1.7; }
    else if (z.state === 'bossCharge') { hipY = -30; shX = 20; shY = -52; headX = 28; headY = -64; tilt = 0.34; rAng = 0.25; }
    else if (z.state === 'bossSlam') { hipY = -40; shX = -4; shY = -68; headX = 0; headY = -84; tilt = -0.14; rAng = -2.2; }
    else if (z.state === 'bossCast') { hipY = -42; shX = -8; shY = -70; headX = -12; headY = -86; tilt = -0.26; rAng = -1.3; }
    else if (z.atkLock > 0) { rAng = -1.6 + atkP * 2.5; shX = 14; }

    ctx.translate(0, -34); ctx.rotate(tilt); ctx.translate(0, 34);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const limb = (c, w, x1, y1, x2, y2, x3, y3) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke(); };

    limb(bone, 5.5, -2, hipY, -stride * 13 - 4, -18, -stride * 18 - 6, 0);
    limb(flesh, 11, 4, hipY, stride * 13 + 4, -18, stride * 18 + 6, 0);

    // أحشاء متدلية (أو خيوط طاقة سامة في الزعيم الثاني)
    ctx.strokeStyle = gutsCol; ctx.lineWidth = 4;
    for (let g = 0; g < 3; g++) {
      const gx = -5 + g * 6, sw = Math.sin(a * 7 + g * 1.4) * (z.state === 'bossCharge' ? 9 : 4.5);
      ctx.beginPath(); ctx.moveTo(gx, hipY - 4); ctx.quadraticCurveTo(gx - 8 + sw, hipY + 10, gx + 4 - sw, hipY + 20 + g * 3); ctx.stroke();
    }

    // عمود فقري وأضلاع مكشوفة
    ctx.strokeStyle = bone; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-2, hipY); ctx.lineTo(shX - 2, shY); ctx.stroke();
    ctx.lineWidth = 3.2;
    for (let r = 0; r < 4; r++) { const ry = hipY - 8 - r * 6; ctx.beginPath(); ctx.moveTo(-2 + r * 1.2, ry); ctx.quadraticCurveTo(13, ry - 1, 14 + r, ry + 5); ctx.stroke(); }

    if (b2) {
      // وشائج/أبراج كهربائية على ظهر الزعيم الثاني + كرات حائمة
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(-6, shY + 6); ctx.lineTo(-22, shY - 12); ctx.lineTo(-14, shY - 24); ctx.stroke();
      for (let k = 0; k < 2; k++) { const ox = Math.cos(a * 3.5 + k * Math.PI) * 28, oy = Math.sin(a * 3.5 + k * Math.PI) * 14; ctx.fillStyle = bile; ctx.beginPath(); ctx.arc(shX + ox, shY - 10 + oy, 4.5, 0, Math.PI * 2); ctx.fill(); }
      ctx.shadowBlur = 0;
    }

    const pulse = 5.5 + Math.sin(a * (rage ? 15 : 8)) * 2;
    ctx.fillStyle = bile; ctx.shadowColor = bile; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(6, (hipY + shY) * 0.5 + 2, pulse, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = fleshD; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(-4, hipY - 12); ctx.lineTo(shX - 2, shY - 2); ctx.stroke();

    const lHx = shX - 10 + 26, lHy = shY + 14;
    limb(bone, 5.2, shX - 4, shY + 2, shX - 16, shY + 16, lHx, lHy);
    const rEx = shX + 14 + Math.cos(rAng) * 10, rEy = shY + 10 + Math.sin(rAng) * 10;
    const rHx = rEx + 16 + Math.cos(rAng) * 20, rHy = rEy + Math.sin(rAng) * 22;
    limb(flesh, 12.5, shX + 4, shY, rEx, rEy, rHx, rHy);

    if (b2) {
      // منجل طاعون كهربائي عملاق للزعيم الثاني!
      ctx.save(); ctx.translate(rHx, rHy); ctx.rotate(rAng);
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-24, 0); ctx.lineTo(44, 0); ctx.stroke();
      ctx.strokeStyle = '#22d3ee'; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 14; ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(40, 0); ctx.quadraticCurveTo(58, -18, 28, -34); ctx.stroke(); ctx.restore();
    } else {
      ctx.strokeStyle = bone; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(rEx, rEy); ctx.lineTo(rEx - 8, rEy - 12); ctx.moveTo(rHx, rHy); ctx.lineTo(rHx + 18, rHy - 8); ctx.moveTo(rHx, rHy); ctx.lineTo(rHx + 21, rHy); ctx.moveTo(rHx, rHy); ctx.lineTo(rHx + 16, rHy + 9); ctx.stroke();
    }

    if (z.atkLock > 0 || z.state === 'bossCharge') {
      ctx.strokeStyle = b2 ? 'rgba(34,211,238,0.9)' : 'rgba(239,68,68,0.88)'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(18, -50, 56, -1.1, 0.75); ctx.stroke();
    }

    ctx.fillStyle = bone; ctx.beginPath(); ctx.arc(headX, headY, 13.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = flesh; ctx.beginPath(); ctx.arc(headX - 3, headY - 2, 11.5, Math.PI * 0.45, Math.PI * 1.55); ctx.fill();
    if (b2) {
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(headX - 6, headY - 12); ctx.lineTo(headX - 18, headY - 28); ctx.moveTo(headX + 6, headY - 12); ctx.lineTo(headX + 18, headY - 26); ctx.stroke();
    }
    const jawOpen = (z.state === 'bossCharge' || z.state === 'bossCast' || z.state === 'bossTele') ? 6 : 1;
    ctx.fillStyle = bone; ctx.fillRect(headX + 1, headY + 7 + jawOpen, 11, 5);
    ctx.fillStyle = '#09090b'; ctx.beginPath(); ctx.arc(headX + 7, headY - 2, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = b2 ? (rage ? '#facc15' : '#22d3ee') : (rage ? '#fde047' : '#ff2d20');
    ctx.shadowColor = b2 ? '#22d3ee' : '#ff2d20'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(headX + 8.5, headY - 2, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
  }

  function drawZombie(z) {
    if (isBossType(z.type)) { drawBoss(z); return; }
    const spec = Z_TYPES[z.type] || Z_TYPES.shambler;
    const col = z.hitFlash > 0 ? '#ffffff' : spec.col, dark = z.hitFlash > 0 ? '#e2e8f0' : spec.dark;
    const sc = z.scale || spec.scale, a = z.anim;
    const isRun = z.type === 'runner', isBrute = z.type === 'brute', isSpit = z.type === 'spitter';
    const ph = a * (isRun ? 17 : (isBrute ? 6.2 : 8.5)), s = Math.sin(ph);
    const atkP = z.atkLock > 0 ? 1 - (z.atkLock / (z.atkDur || 0.36)) : 0;
    const spitBack = (isSpit && z.state === 'spitWind') ? -0.34 * (1 - Math.max(0, z.spitT || 0) / 0.44) : 0;
    const spitFwd = (isSpit && z.state === 'spitFire') ? 0.32 * (1 - atkP) : 0;
    const recoilTilt = z.recoil > 0 ? -0.26 * (z.recoil / 0.22) : 0;

    ctx.save(); ctx.translate(z.x, z.y);
    ctx.fillStyle = 'rgba(0,0,0,0.44)'; ctx.beginPath(); ctx.ellipse(0, 3, 22 * sc, 6 * sc, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(z.facing * sc, sc);
    ctx.translate(0, -34); ctx.rotate((isRun ? 0.24 : 0) + recoilTilt + spitBack + spitFwd); ctx.translate(0, 34);
    const stride = isRun ? 24 : (isBrute ? 14 : 17), lift = isRun ? 15 : (isBrute ? 6 : 9), hipY = -34 + Math.abs(s) * (isRun ? 4.5 : 3);
    const legPos = (off) => { const sp = Math.sin(ph + off), cp = Math.cos(ph + off), fx = sp * stride, fy = cp > 0 ? -cp * lift : 0; return { kx: fx * 0.52 + (cp > 0 ? 8 : 2), ky: (hipY + fy) * 0.5 - (cp > 0 ? cp * 4 : 0), fx, fy }; };
    const lL = legPos(0), rL = legPos(Math.PI);
    ctx.lineWidth = isBrute ? 10.5 : 7.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const limb = (cc, x1, y1, x2, y2, x3, y3) => { ctx.strokeStyle = cc; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke(); };
    limb(dark, 0, hipY, lL.kx, lL.ky, lL.fx, lL.fy);
    const hunch = isRun ? 18 : (isBrute ? 12 : 10), shY = hipY - 26, sw = atkP > 0 ? (atkP < 0.35 ? -16 : 26) : s * (isRun ? 16 : 6);
    limb(dark, hunch, shY, hunch + 12, shY + 6 + sw * 0.25, hunch + 28 + sw, shY + 10);
    ctx.strokeStyle = col; ctx.lineWidth = isBrute ? 14 : 8.5; ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(hunch, shY); ctx.stroke(); ctx.lineWidth = isBrute ? 10.5 : 7.5;
    if (isSpit) { const swell = z.state === 'spitWind' ? 6 : 0; ctx.fillStyle = '#a3e635'; ctx.shadowColor = '#84cc16'; ctx.shadowBlur = 12 + swell * 2; ctx.beginPath(); ctx.arc(hunch - 10, shY + 10, 9 + swell + Math.sin(a * 11) * 2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
    else if (isBrute) { ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(hunch - 4, shY); ctx.lineTo(hunch - 16, shY - 12); ctx.moveTo(hunch - 6, shY + 10); ctx.lineTo(hunch - 18, shY + 4); ctx.stroke(); ctx.lineWidth = 10.5; }
    limb(col, 0, hipY, rL.kx, rL.ky, rL.fx, rL.fy); limb(col, hunch, shY, hunch + 14, shY + 8 - sw * 0.2, hunch + 32 + sw, shY + 12 + (isRun ? 4 : 0));
    if (atkP > 0.25 && atkP < 0.78 && !isSpit) { ctx.strokeStyle = isRun ? 'rgba(239,68,68,0.85)' : 'rgba(190,242,100,0.85)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(hunch + 22, shY + 8, 28, -0.7, 0.7); ctx.stroke(); }
    const hX = hunch + 6, hY = shY - 14 + Math.sin(ph * 0.5) * 2.5;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(hX, hY, isBrute ? 14 : 12.5, 0, Math.PI * 2); ctx.fill();
    if (isSpit && (z.state === 'spitWind' || z.state === 'spitFire')) { ctx.fillStyle = '#bef264'; ctx.shadowColor = '#84cc16'; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(hX + 12, hY + 4, z.state === 'spitWind' ? 5.5 : 4, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
    ctx.fillStyle = spec.eye; if (isRun) { ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 10; } ctx.beginPath(); ctx.arc(hX + 7, hY - 2, isRun ? 3.8 : 3.2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
    if (z.hp < z.maxHp) { const bw = 42 * sc; ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(z.x - bw / 2, z.y - z.h - 14, bw, 5); ctx.fillStyle = isBrute ? '#fb923c' : '#84cc16'; ctx.fillRect(z.x - bw / 2, z.y - z.h - 14, bw * Math.max(0, z.hp / z.maxHp), 5); }
  }

  function drawEntities(dt) {
    for (let i = corpses.length - 1; i >= 0; i--) {
      const c = corpses[i]; c.life -= dt; if (c.life <= 0) { corpses.splice(i, 1); continue; }
      c.vy += 1200 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vrot * dt;
      if (c.y >= GROUND_Y - 6) {
        c.y = GROUND_Y - 6;
        if (!c.bounced) { c.bounced = true; c.vy = -120; c.vx *= 0.4; c.vrot *= 0.35; spawnHitSparks(c.x, GROUND_Y - 4, isBossType(c.type) ? '#991b1b' : '#4d7c0f', 7); }
        else { c.vy = 0; c.vx *= 0.72; c.rot += (-c.facing * (Math.PI / 2) - c.rot) * Math.min(1, dt * 10); c.vrot = 0; }
      }
      ctx.save(); ctx.globalAlpha = Math.min(1, c.life / 1.1) * 0.85;
      if (c.bounced) { ctx.fillStyle = c.type === 'boss2' ? 'rgba(34,211,238,0.4)' : (c.type === 'boss' ? 'rgba(153,27,27,0.5)' : 'rgba(101,163,13,0.45)'); ctx.beginPath(); ctx.ellipse(c.x, GROUND_Y - 1, 28 * c.scale, 5, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.scale(c.facing * c.scale, c.scale);
      ctx.strokeStyle = c.col; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, -48); ctx.moveTo(0, -10); ctx.lineTo(-10, 14); ctx.moveTo(0, -10); ctx.lineTo(12, 16); ctx.moveTo(0, -44); ctx.lineTo(-14, -28); ctx.moveTo(0, -44); ctx.lineTo(16, -26); ctx.stroke();
      ctx.fillStyle = isBossType(c.type) ? '#e7e5e4' : c.col; ctx.beginPath(); ctx.arc(0, -60, 12, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (let i = bossGhosts.length - 1; i >= 0; i--) { const g = bossGhosts[i]; g.life -= dt; if (g.life <= 0) { bossGhosts.splice(i, 1); continue; } ctx.save(); ctx.globalAlpha = (g.life / g.maxLife) * 0.35; ctx.fillStyle = g.col; ctx.beginPath(); ctx.ellipse(g.x, g.y - 72, 34, 68, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    for (const m of medkits) { const bob = Math.sin(performance.now() * 0.006) * 5; ctx.save(); ctx.translate(m.x, m.y - 22 + bob); ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 16; ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.roundRect(-14, -14, 28, 28, 6); ctx.fill(); ctx.fillStyle = '#16a34a'; ctx.fillRect(-4, -10, 8, 20); ctx.fillRect(-10, -4, 20, 8); ctx.restore(); }
    for (const z of zombies) drawZombie(z);
    for (const a of acids) { ctx.save(); ctx.fillStyle = a.col; ctx.shadowColor = a.col; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(a.x, a.y, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    for (const w of waves) { const wc = w.c || '#ef4444'; ctx.save(); ctx.fillStyle = wc; ctx.shadowColor = wc; ctx.shadowBlur = 16; ctx.beginPath(); ctx.moveTo(w.x - 20, GROUND_Y); ctx.lineTo(w.x, GROUND_Y - 52); ctx.lineTo(w.x + 20, GROUND_Y); ctx.closePath(); ctx.fill(); ctx.restore(); }
  }

  function doContinue() {
    hideChoiceModal();
    if (choiceKind === 10) endless = true;
    startStage(stage + 1);
  }
  function doExit() {
    hideChoiceModal(); reportScore(stage); active = false; gameOver = true; showZHud(false);
    showEndScreen(`🏆 أنجزت ${stage} موجات (${kills} قتيل)`);
  }

  window.ZOMBIE = {
    isActive: () => active,
    startSolo: () => {
      active = true; coop = false; isHost = true; endless = false; pausedChoice = false; mode = 'zombieSolo'; mySide = 0; gameOver = false;
      currentArena = 'graveyard'; PLATFORMS = ARENAS.graveyard.platforms;
      p0 = createFighter(0); p0.x = 520; p1 = createFighter(1); p1.hp = 0;
      zombies = []; corpses = []; acids = []; waves = []; bossGhosts = []; medkits = []; kills = 0; activeWeapon = null;
      roundState = 'playing'; document.getElementById('name0').textContent = MY_NAME;
      document.getElementById('hp1Box') && (document.getElementById('hp1Box').style.visibility = 'hidden');
      hideChoiceModal(); showZHud(true); startUI(); startStage(1);
    },
    startCoop: (side, names) => {
      active = true; coop = true; isHost = (Number(side) === 0); endless = false; pausedChoice = false; syncTimer = 0; mode = 'zombieCoop'; mySide = Number(side); gameOver = false;
      currentArena = 'graveyard'; PLATFORMS = ARENAS.graveyard.platforms;
      p0 = createFighter(0); p0.x = 420; p1 = createFighter(1); p1.x = 1080;
      zombies = []; corpses = []; acids = []; waves = []; bossGhosts = []; medkits = []; kills = 0; activeWeapon = null;
      roundState = 'playing';
      document.getElementById('name0').textContent = (names && names[0]) || 'لاعب 1';
      document.getElementById('name1').textContent = (names && names[1]) || 'لاعب 2';
      document.getElementById('hp1Box') && (document.getElementById('hp1Box').style.visibility = 'visible');
      hideChoiceModal(); showZHud(true); startUI(); if (isHost) startStage(1); else showBanner('⏳ بانتظار الموجة...', 900);
    },
    stop: () => { active = false; hideChoiceModal(); showZHud(false); document.getElementById('hp1Box') && (document.getElementById('hp1Box').style.visibility = 'visible'); },
    chooseContinue: () => { if (coop && !isHost) return; if (coop) socket.emit('zombieDecision', { action: 'continue' }); doContinue(); },
    chooseExit: () => { if (coop && !isHost) return; if (coop) socket.emit('zombieDecision', { action: 'exit' }); doExit(); },
    onDecision: (d) => { if (!active || isHost || !d) return; if (d.action === 'ask') showChoiceModal(d.kind); else if (d.action === 'continue') { hideChoiceModal(); if (stage === 10) endless = true; } else if (d.action === 'exit') doExit(); },
    update: (dt, now) => {
      if (!active || gameOver) return;
      if (isHost) updateHost(dt, now);
      else { const sm = 1 - Math.exp(-16 * dt); zombies.forEach(z => { z.anim += dt; if (z.tx !== undefined) { z.x += (z.tx - z.x) * sm; z.y += (z.ty - z.y) * sm; } if (z.hitFlash > 0) z.hitFlash -= dt; if (z.atkLock > 0) z.atkLock -= dt; }); checkPlayerHitsOnZombies(p1); }
    },
    onSync: (d) => {
      if (isHost || !active || !d || !Array.isArray(d.z)) return;
      stage = d.stage; kills = d.kills; endless = Boolean(d.endless);
      const prevMap = new Map(zombies.map(o => [o.id, o]));
      zombies = d.z.map(r => { const pr = prevMap.get(r.id); return { id: r.id, type: r.t, x: pr ? pr.x : r.x, y: pr ? pr.y : r.y, tx: r.x, ty: r.y, facing: r.f, hp: r.hp, maxHp: r.m, anim: r.a, phase: r.p, state: r.st, atkLock: r.al || 0, atkDur: 0.4, spitT: r.sp || 0, mv: r.mv, scale: Z_TYPES[r.t].scale, w: 34 * Z_TYPES[r.t].scale, h: 80 * Z_TYPES[r.t].scale, hitFlash: pr ? pr.hitFlash : 0, recoil: 0 }; });
      acids = d.ac.map(a => ({ x: a.x, y: a.y, col: a.c }));
      waves = d.wv.map(w => ({ x: w.x, c: w.c || '#ef4444' }));
      medkits = (d.mk || []).map(m => ({ x: m.x, y: m.y }));
      if (d.hp) { p0.hp = d.hp[0]; p1.hp = d.hp[1]; updateHUD(); }
      updateZHud();
    },
    onGuestHit: (d) => { if (!isHost || !active) return; const z = zombies.find(x => x.id === d.id); if (z) hurtZombie(z, d.dmg, d.kx, d.ky); },
    drawBg, drawArenaExtras, drawEntities,
    getCamTarget: () => {
      if (!coop) return { mx: p0.x, my: p0.y - 80, tz: 0.92 };
      return { mx: (p0.x + p1.x) * 0.5, my: (p0.y + p1.y) * 0.5 - 80, tz: Math.max(VIEW_W / WORLD_W, Math.min(1.02, VIEW_W / (Math.abs(p0.x - p1.x) + 460))) };
    }
  };
})();
