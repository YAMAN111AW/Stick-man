(function () {
  const VW = 1000, VH = 560, GROUND_Y = 472, RACE_LEN = 26000, GRAVITY = 1620;
  let isSnow = true, active = false, online = false, mySide = 0, ended = false, raceMap = 'snow', aiDiff = 'medium';
  let startTimer = 0, lastBeep = 4, lastSend = 0, rNetSeq = 0, camX = 0, stormX = -420, worldT = 0;
  let obstacles = [], boosts = [], springs = [], platforms = [], particles = [], ghosts = [], confetti = [], snow = [], snowballs = [];
  let courseSeed = 2026, lastSnowBucket = -1;
  let r0 = null, r1 = null, raceHud = null, raceBgm = null;
  const rIn = { left: false, right: false, jump: false, slide: false, dash: false };
  const rPrev = { jump: false, dash: false, slide: false };
  const rNet = { x: 140, y: GROUND_Y, vx: 0, vy: 0, state: 'run', facing: 1, has: false };

    const FOREST_IMG = {};
  ['bg','grassMid','grassCenter','grassHalf_left','grassHalf_mid','grassHalf_right','boxCrate_single','bush','bridgeA','grass_sprout','slimeGreen'].forEach(k => {
    const im = new Image(); im.src = '/assets/forest/' + k + '.png'; FOREST_IMG[k] = im;
  });
  const SNOW_IMG = {};
  ['snowMid','snowCenter','snowHalf_left','snowHalf_mid','snowHalf_right','saw','spikes','snow_pile','bg','slimeBlue','slimeBlue_move','snowCenter_rounded','snowCliffAlt_left'].forEach(k => {
    const im = new Image(); im.src = '/assets/snow/' + k + '.png'; SNOW_IMG[k] = im;
  });
  function okImg(im) { return im && im.complete && im.naturalWidth > 0; }
  function drawTiled(im, x, y, w, h, tileSz) {
    for (let tx = x; tx < x + w; tx += tileSz) {
      const dw = Math.min(tileSz, x + w - tx);
      ctx.drawImage(im, 0, 0, im.naturalWidth * (dw / tileSz), im.naturalHeight, tx, y, dw, h);
    }
  }

  function mulberry32(a) {
    return function () { let t = a += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  function makeCourse(seed) {
    courseSeed = seed || 2026; lastSnowBucket = -1; snowballs = [];
    const rnd = mulberry32(courseSeed);
    obstacles = []; boosts = []; springs = []; platforms = [];
    let x = 660;
    while (x < RACE_LEN - 560) {
      const r = rnd();
      if (r < 0.16) {
        obstacles.push({ kind: 'low', x, w: 50 + Math.floor(rnd() * 18), h: 48 + Math.floor(rnd() * 20) });
        if (rnd() < 0.35) boosts.push({ x: x + 135, w: 88 });
        x += 285 + Math.floor(rnd() * 105);
      } else if (r < 0.32) {
        obstacles.push({ kind: 'high', x, w: 135 + Math.floor(rnd() * 55), yBot: GROUND_Y - 50, h: 190, ph: rnd() * 6.28 });
        x += 315 + Math.floor(rnd() * 110);
      } else if (r < 0.45) {
        const wh = 128 + Math.floor(rnd() * 34);
        obstacles.push({ kind: 'wall', x, w: 62, h: wh });
        if (rnd() < 0.45) boosts.push({ x: x + 125, w: 88 });
        x += 335 + Math.floor(rnd() * 110);
      } else if (r < 0.58) {
        const tr = 125 + Math.floor(rnd() * 90);
        obstacles.push({ kind: 'saw', x, travel: tr, spd: 2.2 + rnd() * 1.1, ph: rnd() * 6.28, r: 26 });
        x += tr + 265 + Math.floor(rnd() * 95);
      } else if (r < 0.70) {
        obstacles.push({ kind: 'pend', x: x + 70, pivY: GROUND_Y - 220, len: 148, spd: 2.3 + rnd() * 0.9, ph: rnd() * 6.28, r: 24 });
        x += 315 + Math.floor(rnd() * 95);
      } else if (r < 0.81) {
        // عائق جديد: المكبس الهابط (Piston Crusher)
        obstacles.push({ kind: 'crush', x: x + 40, w: 68, ph: rnd() * 6.28, spd: 1.85 + rnd() * 0.7 });
        x += 300 + Math.floor(rnd() * 95);
      } else if (r < 0.91) {
        // عائق جديد: شعاع ليزر متقطّع (Pulsing Laser Barrier)
        obstacles.push({ kind: 'laser', x: x + 36, w: 22, h: 155, period: 2.6 + rnd() * 0.8, ph: rnd() * 3.0 });
        x += 290 + Math.floor(rnd() * 95);
      } else {
        // مقطع اختصار علوي: نابض قفز + منصات + تسريع + عائق بالأسفل!
        springs.push({ x, w: 54, bounce: 0 });
        platforms.push({ x: x + 120, y: GROUND_Y - 135, w: 220 });
        boosts.push({ x: x + 185, w: 88, y: GROUND_Y - 135 });
        platforms.push({ x: x + 400, y: GROUND_Y - 175, w: 210 });
        obstacles.push({ kind: 'saw', x: x + 210, travel: 180, spd: 2.4, ph: rnd() * 6.28, r: 25 });
        x += 740 + Math.floor(rnd() * 120);
      }
    }
    snow = Array.from({ length: 78 }, () => ({ x: Math.random() * VW, y: Math.random() * VH, s: 1.5 + Math.random() * 2.8, sp: 68 + Math.random() * 80, ph: Math.random() * 6.28 }));
  }

  function defaultRacePose() {
    return { hipX:0, hipY:-36, shX:2, shY:-63, headX:4, headY:-77, lKneeX:-12, lKneeY:-18, lFootX:-18, lFootY:0, rKneeX:12, rKneeY:-18, rFootX:16, rFootY:0, lElbowX:-10, lElbowY:-50, lHandX:6, lHandY:-48, rElbowX:12, rElbowY:-48, rHandX:22, rHandY:-52 };
  }

  function makeRacer(side) {
    const x = 140;
    return {
      side, x, y: GROUND_Y, vx: 0, vy: 0, w: 32, h: 82, facing: 1,
      onGround: true, wasOnGround: true, jumpsLeft: 2, wallDir: 0,
      state: 'idle', stun: 0, dashT: 0, dashCd: 0, boostT: 0, hitCd: 0, hitFlash: 0,
      anim: Math.random() * 4, dustT: 0, ghostT: 0, slideT: 0, squashX: 1, squashY: 1, tilt: 0,
      color: side === 0 ? '#38bdf8' : '#fb923c',
      glow: side === 0 ? 'rgba(56,189,248,0.58)' : 'rgba(251,146,60,0.58)',
      bandColor: side === 0 ? '#00f5ff' : '#ff3b30',
      eyeColor: side === 0 ? '#e0f2fe' : '#fef08a',
      pose: defaultRacePose(),
      scarf: Array.from({ length: 6 }, (_, i) => ({ x: x - i * 8, y: GROUND_Y - 78 }))
    };
  }

  let raceMusicMuted = false;
  function playRaceMusic() {
    try {
      if (!raceBgm) {
        raceBgm = new Audio('/music/3.mp3');
        raceBgm.loop = true;
        raceBgm.preload = 'auto';
        raceBgm.volume = 0.38;
        raceBgm.onerror = () => showRBanner('⚠️ 3.mp3 غير موجود', 1500);
      }
      if (raceBgm.readyState > 0) { try { raceBgm.currentTime = 0; } catch (e) {} }
      if (!raceMusicMuted && (typeof musicMuted === 'undefined' || !musicMuted)) {
        const pr = raceBgm.play();
        if (pr && pr.catch) pr.catch(() => {
          // إعادة المحاولة عند أول لمسة للشاشة لو منع WebView التشغيل التلقائي
          const retry = () => { if (active && !raceMusicMuted && raceBgm.paused) raceBgm.play().catch(() => {}); window.removeEventListener('touchstart', retry); window.removeEventListener('mousedown', retry); };
          window.addEventListener('touchstart', retry, { once: true });
          window.addEventListener('mousedown', retry, { once: true });
        });
      }
    } catch (e) {}
  }
  function stopRaceMusic() { try { if (raceBgm) raceBgm.pause(); } catch (e) {} }

  function burst(x, y, col, n = 10, spd = 220) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * spd;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 45, life: 0.25 + Math.random() * 0.22, maxLife: 0.47, col, r: 2.5 + Math.random() * 3.2 });
    }
  }

  function buildUI() {
    if (raceHud) return;
    raceHud = document.createElement('div');
    raceHud.id = 'raceHud';
    raceHud.style.cssText = 'display:none;position:fixed;inset:0;pointer-events:none;z-index:26;font-family:system-ui,sans-serif;';
    raceHud.innerHTML = `
      <div style="position:absolute;top:max(10px,env(safe-area-inset-top));left:14px;right:14px;display:flex;align-items:center;gap:10px;pointer-events:none;">
        <button id="rExit" style="pointer-events:auto;width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,0.3);background:rgba(15,23,42,0.84);color:#fff;font-size:14px;font-weight:900;">✖</button>
        <div style="flex:1;position:relative;height:14px;background:rgba(10,16,30,0.8);border:2px solid rgba(255,255,255,0.28);border-radius:999px;">
          <div id="rDot1" style="position:absolute;top:-4px;left:0%;width:18px;height:18px;border-radius:50%;background:#fb923c;border:2px solid #fff;transform:translateX(-50%);transition:left 0.08s;"></div>
          <div id="rDot0" style="position:absolute;top:-4px;left:0%;width:18px;height:18px;border-radius:50%;background:#38bdf8;border:2px solid #fff;transform:translateX(-50%);transition:left 0.08s;z-index:2;"></div>
          <span style="position:absolute;right:-6px;top:-7px;font-size:18px;">🏁</span>
        </div>
        <button id="rMute" style="pointer-events:auto;width:32px;height:32px;border-radius:50%;border:1px solid rgba(255,255,255,0.3);background:rgba(15,23,42,0.84);color:#fff;font-size:14px;">🎵</button>
        <div id="rPct" style="background:rgba(10,16,30,0.84);border:1px solid rgba(255,255,255,0.22);border-radius:999px;padding:4px 10px;font-size:11px;font-weight:900;color:#fde047;">0%</div>
      </div>
      <div id="rBanner" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:64px;font-weight:900;font-style:italic;color:#fde047;text-shadow:0 0 24px rgba(0,0,0,0.85);opacity:0;pointer-events:none;transition:opacity 0.15s;"></div>
      <div style="position:absolute;bottom:max(14px,env(safe-area-inset-bottom));left:16px;right:16px;display:flex;justify-content:space-between;align-items:flex-end;pointer-events:none;" dir="ltr">
        <div style="display:flex;gap:10px;pointer-events:auto;">
          <div class="rBtn" data-rk="left" style="width:62px;height:62px;border-radius:50%;border:2px solid rgba(255,255,255,0.3);background:rgba(15,23,42,0.58);color:#fff;font-size:20px;font-weight:900;display:flex;align-items:center;justify-content:center;">◀</div>
          <div class="rBtn" data-rk="right" style="width:62px;height:62px;border-radius:50%;border:2px solid rgba(255,255,255,0.3);background:rgba(15,23,42,0.58);color:#fff;font-size:20px;font-weight:900;display:flex;align-items:center;justify-content:center;">▶</div>
        </div>
        <div style="display:flex;gap:10px;align-items:flex-end;pointer-events:auto;">
          <div class="rBtn" data-rk="slide" style="width:62px;height:62px;border-radius:50%;border:2px solid #eab308;background:rgba(161,98,7,0.58);color:#fff;font-size:16px;font-weight:900;display:flex;flex-direction:column;align-items:center;justify-content:center;">⬇<small style="font-size:9px;">انزلاق</small></div>
          <div class="rBtn" data-rk="dash"  style="width:62px;height:62px;border-radius:50%;border:2px solid #a855f7;background:rgba(107,33,168,0.58);color:#fff;font-size:16px;font-weight:900;display:flex;flex-direction:column;align-items:center;justify-content:center;">⚡<small style="font-size:9px;">اندفاع</small></div>
          <div class="rBtn" data-rk="jump"  style="width:68px;height:68px;border-radius:50%;border:2px solid #22c55e;background:rgba(21,128,61,0.62);color:#fff;font-size:18px;font-weight:900;display:flex;flex-direction:column;align-items:center;justify-content:center;">▲<small style="font-size:9px;">قفز</small></div>
        </div>
      </div>`;
    document.body.appendChild(raceHud);
    document.getElementById('rMute').onclick = () => { raceMusicMuted = !raceMusicMuted; document.getElementById('rMute').textContent = raceMusicMuted ? '🔕' : '🎵'; if (raceBgm) { if (raceMusicMuted) raceBgm.pause(); else raceBgm.play().catch(()=>{}); } };
    document.getElementById('rExit').onclick = () => { unlockAudio(); stop(); mode = 'menu'; document.getElementById('overlay').style.display = 'flex'; showScreen('menuMain'); };
    raceHud.querySelectorAll('.rBtn').forEach(el => {
      const k = el.dataset.rk;
      const dn = (e) => { e.preventDefault(); unlockAudio(); rIn[k] = true; el.style.transform = 'scale(0.9)'; };
      const up = (e) => { e.preventDefault(); rIn[k] = false; el.style.transform = 'scale(1)'; };
      el.addEventListener('touchstart', dn, { passive: false }); el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up, { passive: false });
      el.addEventListener('mousedown', dn); el.addEventListener('mouseup', up); el.addEventListener('mouseleave', up);
    });
    const km = { ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right', ArrowUp:'jump', KeyW:'jump', Space:'jump', ArrowDown:'slide', KeyS:'slide', ShiftLeft:'dash', KeyL:'dash' };
    window.addEventListener('keydown', (e) => { if (active && km[e.code]) { rIn[km[e.code]] = true; e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (active && km[e.code]) rIn[km[e.code]] = false; });
  }

  function showRBanner(txt, ms = 600) {
    const b = document.getElementById('rBanner'); if (!b) return;
    b.textContent = txt; b.style.opacity = '1';
    if (ms > 0) setTimeout(() => { b.style.opacity = '0'; }, ms);
  }
  function hurtRacer(r, pushX = -220, popY = -210, col = '#fb923c') {
    if (r.hitCd > 0) return;
    r.hitCd = 0.72; r.stun = 0.34; r.hitFlash = 0.18;
    r.vx = pushX; r.vy = popY; r.onGround = false; r.squashX = 1.25; r.squashY = 0.78;
    if (typeof sfx !== 'undefined') sfx.hit(false);
    burst(r.x, r.y - 38, col, 12, 240);
  }

  function updateRacer(r, inp, prev, dt) {
    r.anim += dt; r.wasOnGround = r.onGround;
    if (r.stun > 0) r.stun -= dt;
    if (r.dashT > 0) r.dashT -= dt;
    if (r.dashCd > 0) r.dashCd -= dt;
    if (r.boostT > 0) r.boostT -= dt;
    if (r.hitCd > 0) r.hitCd -= dt;
    if (r.hitFlash > 0) r.hitFlash -= dt;
    r.squashX += (1 - r.squashX) * Math.min(1, dt * 14);
    r.squashY += (1 - r.squashY) * Math.min(1, dt * 14);

    const justJump = inp.jump && !prev.jump, justDash = inp.dash && !prev.dash, justSlide = inp.slide && !prev.slide;
    const sliding = r.onGround && inp.slide && r.stun <= 0 && r.dashT <= 0;
    r.h = sliding ? 36 : 82;

    if (sliding && justSlide) {
      // دفعة سرعة خاطفة عند بداية الانزلاق!
      r.vx = Math.max(r.vx + 125, 470); r.facing = 1; r.slideT = 0.4;
      r.squashX = 1.22; r.squashY = 0.78;
      if (typeof sfx !== 'undefined') sfx.whoosh(false);
      burst(r.x - 16, r.y - 4, raceMap === 'snow' ? '#e0f2fe' : '#bbf7d0', 9, 170);
    }

    if (r.stun <= 0 && r.dashT <= 0 && justDash && r.dashCd <= 0) {
      r.dashT = 0.22; r.dashCd = 1.9; r.vx = 720; r.vy = 0; r.facing = 1; r.state = 'dash';
      r.squashX = 1.3; r.squashY = 0.76;
      if (typeof sfx !== 'undefined') sfx.dash();
      burst(r.x, r.y - 40, '#a855f7', 12, 230);
    }

    if (r.stun > 0) { r.vx *= Math.pow(0.18, dt); r.state = 'hitstun'; }
    else if (r.dashT > 0) { r.vy = 0; r.state = 'dash'; }
    else if (sliding) {
      r.vx = Math.max(255, r.vx * Math.pow(0.55, dt));
      r.state = 'slide';
      r.dustT -= dt;
      if (r.dustT <= 0) {
        r.dustT = 0.04;
        particles.push({ x: r.x - 22, y: r.y - 4, vx: -120 - Math.random() * 90, vy: -35 - Math.random() * 55, life: 0.28, maxLife: 0.28, col: raceMap === 'snow' ? '#f0f9ff' : '#a3e635', r: 3.8 });
      }
    } else {
      const topSpd = r.boostT > 0 ? 580 : 395;
      if (inp.right && !inp.left) { r.vx += (topSpd - r.vx) * Math.min(1, dt * 11); r.facing = 1; }
      else if (inp.left && !inp.right) { r.vx += (-260 - r.vx) * Math.min(1, dt * 10); r.facing = -1; }
      else r.vx *= Math.pow(r.onGround ? 0.008 : 0.4, dt);
      r.state = r.onGround ? (Math.abs(r.vx) > 25 ? 'run' : 'idle') : (r.vy < 0 ? 'jump' : 'fall');
      if (r.state === 'run') {
        r.dustT -= dt;
        if (r.dustT <= 0) { r.dustT = 0.12; particles.push({ x: r.x - r.facing * 12, y: r.y - 3, vx: -r.facing * (45 + Math.random() * 55), vy: -22 - Math.random() * 25, life: 0.26, maxLife: 0.26, col: raceMap === 'snow' ? 'rgba(224,242,254,0.8)' : 'rgba(190,242,100,0.65)', r: 3.2 }); }
      }
    }

    if (r.stun <= 0 && justJump) {
      if (r.wallDir !== 0 && !r.onGround) {
        r.vy = -635; r.vx = -r.wallDir * 390; r.jumpsLeft = 1; r.squashX = 0.82; r.squashY = 1.24;
        if (typeof sfx !== 'undefined') sfx.jump(); burst(r.x + r.wallDir * 14, r.y - 36, '#fff', 8);
      } else if (r.jumpsLeft > 0) {
        r.vy = r.jumpsLeft === 2 ? -655 : -600; r.onGround = false; r.jumpsLeft--; r.squashX = 0.82; r.squashY = 1.24;
        if (typeof sfx !== 'undefined') sfx.jump(); if (r.jumpsLeft === 0) burst(r.x, r.y, r.color, 7);
      }
    }

    const prevY = r.y, prevX = r.x;
    if (r.dashT <= 0) r.vy += GRAVITY * ((!r.onGround && Math.abs(r.vy) < 160) ? 0.78 : 1) * dt;
    r.x = Math.max(40, r.x + r.vx * dt); r.y += r.vy * dt;
    r.wallDir = 0; r.onGround = false;

    // منصات الاختصار العلوية
    for (const pl of platforms) {
      if (r.vy >= 0 && r.x + 12 > pl.x && r.x - 12 < pl.x + pl.w && prevY <= pl.y + 12 && r.y >= pl.y) {
        r.y = pl.y; r.vy = 0; r.onGround = true; r.jumpsLeft = 2;
      }
    }
    // نوابض القفز
    for (const sp of springs) {
      if (sp.bounce > 0) sp.bounce -= dt;
      if (r.x > sp.x && r.x < sp.x + sp.w && Math.abs(r.y - GROUND_Y) < 22 && r.vy >= -50) {
        r.vy = -830; r.vx = Math.max(r.vx, 420); r.onGround = false; r.jumpsLeft = 2; sp.bounce = 0.3; r.squashX = 0.78; r.squashY = 1.3;
        if (typeof sfx !== 'undefined') sfx.jump(); burst(sp.x + sp.w / 2, GROUND_Y - 12, '#4ade80', 12);
      }
    }
    // منصات التسريع
    for (const b of boosts) {
      const by = b.y || GROUND_Y;
      if (Math.abs(r.y - by) < 20 && r.x > b.x && r.x < b.x + b.w && r.boostT < 0.7) {
        r.boostT = 1.25; r.vx = 590;
        if (typeof sfx !== 'undefined') sfx.parry(); burst(r.x, by - 6, '#fde047', 12);
      }
    }

    // تصادم العوائق الحيّة
    for (const o of obstacles) {
      if (o.kind === 'low') {
        const top = GROUND_Y - o.h;
        if (r.x + 13 > o.x && r.x - 13 < o.x + o.w && r.y > top + 6) {
          if (r.dashT > 0) continue;
          if (prevY <= top + 12 && r.vy >= 0) { r.y = top; r.vy = 0; r.onGround = true; r.jumpsLeft = 2; }
          else hurtRacer(r, -210, -220, '#fb923c');
        }
      } else if (o.kind === 'high' && !isSnow && okImg(FOREST_IMG.bridgeA)) {
        const sw = Math.sin(worldT * 2.4 + o.ph) * 3;
        ctx.fillStyle = '#451a03'; ctx.fillRect(o.x + 8, o.yBot - o.h, 12, o.h - 24); ctx.fillRect(o.x + o.w - 20, o.yBot - o.h, 12, o.h - 24);
        drawTiled(FOREST_IMG.bridgeA, o.x, o.yBot - 32 + sw, o.w, 36, 48);
        ctx.fillStyle = '#fde047'; ctx.font = '900 15px system-ui'; ctx.textAlign = 'center'; ctx.fillText('⬇', o.x + o.w / 2, o.yBot + 28 + Math.sin(worldT * 7) * 3); ctx.textAlign = 'start';
      } else if (o.kind === 'high') {
        if (r.x + 12 > o.x && r.x - 12 < o.x + o.w && (r.y - r.h) < o.yBot && r.y > o.yBot - o.h) hurtRacer(r, -190, -80, '#e2e8f0');
      } else if (o.kind === 'wall') {
        const top = GROUND_Y - o.h;
        if (r.x + 14 > o.x && r.x - 14 < o.x + o.w && r.y > top + 4) {
          if (prevY <= top + 14 && r.vy >= 0) { r.y = top; r.vy = 0; r.onGround = true; r.jumpsLeft = 2; }
          else if (prevX < o.x) { r.x = o.x - 14; if (r.vx > 0) r.vx = 0; if (!r.onGround) { r.wallDir = 1; r.vy = Math.min(r.vy, 110); } }
          else { r.x = o.x + o.w + 14; if (r.vx < 0) r.vx = 0; if (!r.onGround) { r.wallDir = -1; r.vy = Math.min(r.vy, 110); } }
        }
      } else if (o.kind === 'saw') {
        const sx = o.x + (Math.sin(worldT * o.spd + o.ph) * 0.5 + 0.5) * o.travel, sy = GROUND_Y - o.r;
        if (r.dashT <= 0 && Math.hypot(r.x - sx, (r.y - r.h * 0.45) - sy) < o.r + 14) hurtRacer(r, -250, -260, '#ef4444');
      } else if (o.kind === 'crush') {
        // 0..1: يرتفع ثم يهبط بسرعة على الأرض
        const cy = Math.max(0, Math.sin(worldT * o.spd + o.ph));
        const drop = Math.pow(cy, 3);
        const botY = (GROUND_Y - 190) + drop * 190;
        if (r.x + 14 > o.x && r.x - 14 < o.x + o.w && (r.y - r.h) < botY && r.y > botY - 180) {
          hurtRacer(r, -240, -180, '#fb923c');
        }
      } else if (o.kind === 'laser') {
        const mod = (worldT + o.ph) % o.period;
        const activeBeam = mod > o.period * 0.56;
        if (activeBeam && r.dashT <= 0 && r.x + 12 > o.x && r.x - 12 < o.x + o.w && r.y > GROUND_Y - o.h) {
          hurtRacer(r, -260, -210, '#22d3ee');
        }
      } else if (o.kind === 'pend') {
        const ang = Math.sin(worldT * o.spd + o.ph) * 0.85;
        const bx = o.x + Math.sin(ang) * o.len, by = o.pivY + Math.cos(ang) * o.len;
        if (r.dashT <= 0 && Math.hypot(r.x - bx, (r.y - r.h * 0.5) - by) < o.r + 14) hurtRacer(r, -240, -220, '#f43f5e');
      }
    }

    if (r.y >= GROUND_Y) { r.y = GROUND_Y; r.vy = 0; r.onGround = true; r.jumpsLeft = 2; }
    if (r.onGround && !r.wasOnGround) { r.squashX = 1.24; r.squashY = 0.78; burst(r.x, r.y, raceMap === 'snow' ? '#e0f2fe' : '#bbf7d0', 5, 110); }

    if (r.x < stormX + 18) {
      r.x = stormX + 26; r.vx = 320; r.vy = -270; r.onGround = false; r.stun = 0.25;
      if (typeof sfx !== 'undefined') sfx.wallBounce();
      burst(stormX + 22, r.y - 40, raceMap === 'snow' ? '#bae6fd' : '#a855f7', 12);
    }
  }

  // نفس أنيميشن المقاتل في 1 ضد 1 حرفياً (ركض رياضي قوي + انزلاق حقيقي + وشاح فيزيائي!)
  function updateRacerVisuals(r, dt) {
    const t = r.anim;
    let tgt = defaultRacePose(), tilt = 0;
    if (r.state === 'run') {
      const freq = r.boostT > 0 ? 24 : 20;
      const ph = t * freq, s = Math.sin(ph), c = Math.cos(ph);
      const bob = Math.abs(s) * 6;
      const leg = (o) => {
        const sp = Math.sin(ph + o), cp = Math.cos(ph + o);
        const fx = sp * 35, fy = cp > 0 ? -Math.pow(cp, 0.8) * 23 : 0;
        return { kx: fx * 0.52 + (cp > 0 ? 16 : 2), ky: (-34 + fy) * 0.5 - (cp > 0 ? cp * 12 : 0), fx, fy };
      };
      const lL = leg(0), rL = leg(Math.PI);
      tgt = { hipX:0, hipY:-35+bob*0.5, shX:16, shY:-60+bob*0.5, headX:22, headY:-73+bob*0.5, lKneeX:lL.kx, lKneeY:lL.ky, lFootX:lL.fx, lFootY:lL.fy, rKneeX:rL.kx, rKneeY:rL.ky, rFootX:rL.fx, rFootY:rL.fy, lElbowX:-s*20+8, lElbowY:-46, lHandX:-s*28+22, lHandY:-42, rElbowX:s*22+10, rElbowY:-46, rHandX:s*30+24, rHandY:-42 };
      tilt = r.boostT > 0 ? 0.28 : 0.2;
    } else if (r.state === 'slide') {
      // انزلاق Baseball Slide احترافي ومنخفض جداً تحت العوارض!
      tgt = { hipX:-6, hipY:-12, shX:-24, shY:-22, headX:-32, headY:-32, lKneeX:18, lKneeY:-10, lFootX:42, lFootY:-2, rKneeX:6, rKneeY:-18, rFootX:-8, rFootY:-2, lElbowX:-34, lElbowY:-12, lHandX:-44, lHandY:-4, rElbowX:-12, rElbowY:-28, rHandX:8, rHandY:-28 };
      tilt = -0.14;
    } else if (r.state === 'dash') {
      tgt = { ...tgt, hipY:-30, shX:24, shY:-54, headX:30, headY:-68, lKneeX:-18, lFootX:-42, lFootY:-12, rKneeX:-2, rFootX:-16, rFootY:-6, lElbowX:-6, lHandX:-24, lHandY:-44, rElbowX:4, rHandX:-16, rHandY:-40 };
      tilt = 0.26;
    } else if (r.state === 'jump' || r.state === 'fall') {
      const vn = Math.max(-1, Math.min(1, r.vy / 460));
      const lerpP = (a, b, f) => { const o = {}; for (const k in a) o[k] = a[k] + (b[k] - a[k]) * f; return o; };
      const riseP = { hipX:0,hipY:-38,shX:10,shY:-63,headX:14,headY:-76,lKneeX:-10,lKneeY:-18,lFootX:-24,lFootY:4,rKneeX:22,rKneeY:-34,rFootX:8,rFootY:-14,lElbowX:-8,lElbowY:-54,lHandX:-24,lHandY:-45,rElbowX:22,rElbowY:-55,rHandX:34,rHandY:-50 };
      const apexP = { hipX:0,hipY:-36,shX:4,shY:-62,headX:7,headY:-75,lKneeX:-12,lKneeY:-22,lFootX:-20,lFootY:-6,rKneeX:16,rKneeY:-26,rFootX:10,rFootY:-8,lElbowX:-16,lElbowY:-54,lHandX:-30,lHandY:-45,rElbowX:18,rElbowY:-54,rHandX:32,rHandY:-45 };
      const fallP = { hipX:0,hipY:-35,shX:0,shY:-62,headX:2,headY:-75,lKneeX:-8,lKneeY:-20,lFootX:-18,lFootY:0,rKneeX:12,rKneeY:-22,rFootX:18,rFootY:-2,lElbowX:-15,lElbowY:-54,lHandX:-28,lHandY:-41,rElbowX:15,rElbowY:-54,rHandX:26,rHandY:-39 };
      tgt = vn < 0 ? lerpP(apexP, riseP, -vn) : lerpP(apexP, fallP, vn);
      tilt = vn < 0 ? 0.16 * (-vn) : 0.04 * vn;
    } else if (r.state === 'hitstun') {
      tgt = { ...tgt, shX:-14, headX:-20, lElbowX:-20, lElbowY:-50, lHandX:-30, lHandY:-42, rElbowX:12, rElbowY:-48, rHandX:22, rHandY:-40 }; tilt = -0.22;
    }
    r.tilt += (tilt - r.tilt) * Math.min(1, dt * 16);
    const bl = Math.min(1, dt * (r.state === 'slide' || r.state === 'dash' ? 30 : 20));
    for (const k in r.pose) r.pose[k] += (tgt[k] - r.pose[k]) * bl;

    // فيزياء الوشاح المتطاير خلف الرأس (نفس 1 ضد 1!)
    r.scarf[0].x = r.x + r.facing * (r.pose.headX - 8);
    r.scarf[0].y = r.y + r.pose.headY - 2;
    for (let i = 1; i < r.scarf.length; i++) {
      const pr = r.scarf[i - 1], cu = r.scarf[i];
      cu.x += (-r.facing * 42 - r.vx * 0.16) * dt;
      cu.y += (Math.sin(t * 16 + i * 0.9 + r.side) * 42 + 12) * dt;
      const dx = cu.x - pr.x, dy = cu.y - pr.y, d = Math.hypot(dx, dy) || 1;
      if (d > 8.5) { cu.x = pr.x + dx / d * 8.5; cu.y = pr.y + dy / d * 8.5; }
    }

    if (r.state === 'dash' || r.state === 'slide' || r.boostT > 0) {
      r.ghostT -= dt;
      if (r.ghostT <= 0) { r.ghostT = 0.036; ghosts.push({ x: r.x, y: r.y, facing: r.facing, col: r.color, pose: { ...r.pose }, life: 0.2, maxLife: 0.2 }); }
    }
  }

  function aiRaceInput(r) {
    const out = { left: false, right: true, jump: false, slide: false, dash: false };
    const react = aiDiff === 'hard' ? 0.9 : (aiDiff === 'easy' ? 0.56 : 0.74);
    for (const o of obstacles) {
      const dist = o.x - r.x;
      if (o.kind === 'low' && dist > 10 && dist < 130 && r.onGround && Math.random() < react) out.jump = true;
      if (o.kind === 'high' && dist > -20 && dist < 120 && r.onGround && Math.random() < react) out.slide = true;
      if (o.kind === 'wall' && dist > 8 && dist < 115 && (r.onGround || r.wallDir !== 0)) out.jump = true;
      if (o.kind === 'saw' && dist > -10 && dist < 170 && r.onGround && Math.random() < react) out.jump = true;
      if (o.kind === 'pend' && Math.abs(dist) < 115 && r.onGround && Math.random() < react) out.slide = true;
      if (o.kind === 'crush' && dist > -10 && dist < 110 && r.dashCd <= 0 && Math.random() < react * 0.4) out.dash = true;
      if (o.kind === 'laser' && dist > 10 && dist < 95) { const mod = (worldT + o.ph) % o.period; if (mod > o.period * 0.56) out.left = true; }
    }
    return out;
  }

  function updateSnowballs(dt) {
    if (!isSnow) return;
    const bucket = Math.floor(worldT / 3.2);
    if (bucket > lastSnowBucket && worldT > 1.2) {
      lastSnowBucket = bucket;
      const rnd = mulberry32(courseSeed + bucket * 7919);
      const lead = Math.max(r0.x, r1.x);
      if (lead < RACE_LEN - 450) snowballs.push({ x: lead + 260 + rnd() * 440, y: -36, vy: 110 + rnd() * 80, r: 22 + rnd() * 8, rot: 0 });
    }
    for (let i = snowballs.length - 1; i >= 0; i--) {
      const b = snowballs[i];
      b.vy += 680 * dt; b.y += b.vy * dt; b.rot += 4 * dt;
      for (const rc of (online ? [mySide === 0 ? r0 : r1] : [r0, r1])) {
        if (rc.dashT <= 0 && Math.hypot(rc.x - b.x, (rc.y - rc.h * 0.5) - b.y) < b.r + 14) {
          hurtRacer(rc, -210, -200, '#e0f2fe');
          burst(b.x, b.y, '#f8fafc', 14, 240);
          snowballs.splice(i, 1); b.dead = true; break;
        }
      }
      if (b.dead) continue;
      if (b.y >= GROUND_Y - b.r * 0.4) {
        burst(b.x, GROUND_Y - 6, '#f8fafc', 12, 200);
        if (typeof sfx !== 'undefined' && Math.abs(b.x - r0.x) < 620) sfx.wallBounce();
        snowballs.splice(i, 1);
      }
    }
  }

  function tick(dt, now) {
    if (!active || ended) return;
    worldT += dt;
    if (startTimer > 0) {
      startTimer -= dt;
      const n = Math.ceil(startTimer / 0.6);
      if (n !== lastBeep && n >= 1 && n <= 3) { lastBeep = n; if (typeof sfx !== 'undefined') sfx.beep(false); showRBanner(String(n), 480); }
      if (startTimer <= 0) { if (typeof sfx !== 'undefined') sfx.beep(true); showRBanner('انطلق! GO!', 650); }
      updateSnowballs(dt);
    updateRacerVisuals(r0, dt); updateRacerVisuals(r1, dt); return;
    }

    const me = mySide === 0 ? r0 : r1, opp = mySide === 0 ? r1 : r0;
    updateRacer(me, rIn, { jump: rPrev.jump, dash: rPrev.dash, slide: rPrev.slide }, dt);
    rPrev.jump = rIn.jump; rPrev.dash = rIn.dash; rPrev.slide = rIn.slide;

    if (!online) {
      const ai = aiRaceInput(opp);
      updateRacer(opp, ai, { jump: false, dash: false, slide: false }, dt);
      if (aiDiff === 'easy') opp.vx = Math.min(opp.vx, 325);
      else if (aiDiff === 'medium') opp.vx = Math.min(opp.vx, 365);
    } else {
      opp.anim += dt;
      if (rNet.has) {
        rNet.age = (rNet.age || 0) + dt;
        if (rNet.age < 0.16) { rNet.x += rNet.vx * dt; rNet.y += rNet.vy * dt; }
        if (Math.hypot(rNet.x - opp.x, rNet.y - opp.y) > 220) { opp.x = rNet.x; opp.y = rNet.y; }
        else { const sm = 1 - Math.exp(-18 * dt); opp.x += (rNet.x - opp.x) * sm; opp.y += (rNet.y - opp.y) * sm; }
        opp.state = rNet.state; opp.facing = rNet.facing; opp.vx = rNet.vx; opp.vy = rNet.vy;
      }
      if (now - lastSend > 33) { lastSend = now; socket.volatile.emit('raceState', { seq: ++rNetSeq, x: Math.round(me.x), y: Math.round(me.y), vx: Math.round(me.vx), vy: Math.round(me.vy), state: me.state, facing: me.facing }); }
    }

    updateRacerVisuals(r0, dt); updateRacerVisuals(r1, dt);

    const leaderX = Math.max(r0.x, r1.x);
    stormX = Math.max(stormX + 255 * dt, leaderX - 580);
    camX += (Math.max(0, Math.min(RACE_LEN - VW + 280, me.x - VW * 0.28)) - camX) * Math.min(1, dt * 9);

    const p0P = Math.min(100, Math.max(0, (r0.x / RACE_LEN) * 100));
    const p1P = Math.min(100, Math.max(0, (r1.x / RACE_LEN) * 100));
    document.getElementById('rDot0').style.left = `${p0P}%`;
    document.getElementById('rDot1').style.left = `${p1P}%`;
    document.getElementById('rPct').textContent = `${Math.floor(mySide === 0 ? p0P : p1P)}%`;

    for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.life -= dt; if (p.life <= 0) particles.splice(i, 1); else { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; } }
    for (let i = ghosts.length - 1; i >= 0; i--) { ghosts[i].life -= dt; if (ghosts[i].life <= 0) ghosts.splice(i, 1); }
    for (let i = confetti.length - 1; i >= 0; i--) { const c = confetti[i]; c.life -= dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 260 * dt; if (c.life <= 0) confetti.splice(i, 1); }

    if (me.x >= RACE_LEN && !ended) { if (online) socket.emit('raceFinish'); else finishRace(mySide); }
    else if (!online && opp.x >= RACE_LEN && !ended) finishRace(1);
  }

  function finishRace(winnerSide) {
    if (ended) return; ended = true;
    if (typeof sfx !== 'undefined') sfx.ko();
    for (let i = 0; i < 40; i++) confetti.push({ x: RACE_LEN + 20, y: GROUND_Y - 120, vx: -180 + Math.random() * 360, vy: -320 - Math.random() * 180, life: 1.8, col: ['#fde047','#38bdf8','#fb923c','#22c55e','#ec4899'][i % 5] });
    showRBanner(winnerSide === mySide ? '🏆 فزت!' : '💀 خسرت!', 1400);
    setTimeout(() => { stop(); mode = 'menu'; showEndScreen(winnerSide === mySide ? '🏆 وصلت خط النهاية أولاً!' : '🏁 سبقك الخصم! حاول مجدداً'); }, 1500);
  }

  // استدعاء نفس دالة رسم مقاتل 1 ضد 1 حرفياً!
  function drawRacer(r) {
    ctx.save(); ctx.strokeStyle = r.bandColor; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = r.bandColor; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(r.scarf[0].x, r.scarf[0].y); for (let i = 1; i < r.scarf.length; i++) ctx.lineTo(r.scarf[i].x, r.scarf[i].y); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.translate(r.x, r.y);
    const dg = Math.max(0, GROUND_Y - r.y), ss = Math.max(0.25, 1 - dg / 460);
    ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.beginPath(); ctx.ellipse(0, dg + 3, (r.state === 'slide' ? 32 : 22) * ss, 5.5 * ss, 0, 0, Math.PI * 2); ctx.fill();
    ctx.scale(r.facing * r.squashX, r.squashY);
    if (r.tilt) { ctx.translate(0, -34); ctx.rotate(r.tilt); ctx.translate(0, 34); }
    if (typeof drawPoseBody === 'function') drawPoseBody(r.pose, r.color, r.glow, r.eyeColor, r.bandColor, false, r);
    ctx.restore();
  }

  function draw() {
    isSnow = (raceMap === 'snow');
    const sky = ctx.createLinearGradient(0, 0, 0, VH);
    if (isSnow) { sky.addColorStop(0, '#0b1930'); sky.addColorStop(0.55, '#2563eb'); sky.addColorStop(1, '#dbeafe'); }
    else { sky.addColorStop(0, '#052e22'); sky.addColorStop(0.55, '#15803d'); sky.addColorStop(1, '#bef264'); }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, VH);

    if (isSnow && okImg(SNOW_IMG.bg)) {
      const bw = Math.max(VW, Math.round((SNOW_IMG.bg.naturalWidth / SNOW_IMG.bg.naturalHeight) * VH));
      const ox = -((camX * 0.16) % bw);
      for (let bx = ox - bw; bx < VW + bw; bx += bw) ctx.drawImage(SNOW_IMG.bg, bx, 0, bw, VH);
    } else if (!isSnow && okImg(FOREST_IMG.bg)) {
      const bw = Math.max(VW, Math.round((FOREST_IMG.bg.naturalWidth / FOREST_IMG.bg.naturalHeight) * VH));
      const ox = -((camX * 0.16) % bw);
      for (let bx = ox - bw; bx < VW + bw; bx += bw) ctx.drawImage(FOREST_IMG.bg, bx, 0, bw, VH);
    } else {
      ctx.save(); ctx.translate(-(camX * 0.24) % 440, 0);
      for (let x = -220; x < VW + 660; x += 220) {
        if (isSnow) {
          ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.moveTo(x, GROUND_Y); ctx.lineTo(x + 110, 155); ctx.lineTo(x + 220, GROUND_Y); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.moveTo(x + 110, 155); ctx.lineTo(x + 70, 260); ctx.lineTo(x + 150, 260); ctx.closePath(); ctx.fill();
        } else {
          ctx.fillStyle = '#14532d'; ctx.fillRect(x + 86, 110, 36, GROUND_Y - 110);
          ctx.fillStyle = '#166534'; ctx.beginPath(); ctx.arc(x + 104, 132, 86, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    ctx.save(); ctx.translate(-camX, 0);
    // خيالات الحركة (Afterimages)
    for (const g of ghosts) { ctx.save(); ctx.globalAlpha = (g.life / g.maxLife) * 0.36; ctx.translate(g.x, g.y); ctx.scale(g.facing, 1); if (typeof drawPoseBody === 'function') drawPoseBody(g.pose, g.col, g.col, g.col, g.col, true, null); ctx.restore(); }

    // الأرضية
    if (isSnow && okImg(SNOW_IMG.snowMid)) {
      const ts = 64, startX = Math.floor((camX - 40) / ts) * ts;
      for (let gx = startX; gx < camX + VW + 80; gx += ts) {
        ctx.drawImage(SNOW_IMG.snowMid, gx, GROUND_Y, ts, ts);
        if (okImg(SNOW_IMG.snowCenter)) ctx.drawImage(SNOW_IMG.snowCenter, gx, GROUND_Y + ts, ts, VH - GROUND_Y);
      }
      if (okImg(SNOW_IMG.snow_pile)) {
        const ps = 420, spStart = Math.floor((camX - 60) / ps) * ps;
        for (let px = spStart; px < camX + VW + 120; px += ps) ctx.drawImage(SNOW_IMG.snow_pile, px + 160, GROUND_Y - 36, 56, 40);
      }
    } else if (!isSnow && okImg(FOREST_IMG.grassMid)) {
      const ts = 64, startX = Math.floor((camX - 40) / ts) * ts;
      for (let gx = startX; gx < camX + VW + 80; gx += ts) {
        ctx.drawImage(FOREST_IMG.grassMid, gx, GROUND_Y, ts, ts);
        if (okImg(FOREST_IMG.grassCenter)) ctx.drawImage(FOREST_IMG.grassCenter, gx, GROUND_Y + ts, ts, VH - GROUND_Y);
      }
      if (okImg(FOREST_IMG.bush)) {
        const ps = 380, spStart = Math.floor((camX - 60) / ps) * ps;
        for (let px = spStart; px < camX + VW + 120; px += ps) {
          ctx.drawImage(FOREST_IMG.bush, px + 140, GROUND_Y - 44, 62, 48);
          if (okImg(FOREST_IMG.grass_sprout)) ctx.drawImage(FOREST_IMG.grass_sprout, px + 260, GROUND_Y - 30, 36, 32);
        }
      }
    } else {
      ctx.fillStyle = isSnow ? '#e2e8f0' : '#3f6212'; ctx.fillRect(camX - 40, GROUND_Y, VW + 80, VH - GROUND_Y);
      ctx.fillStyle = isSnow ? '#38bdf8' : '#84cc16'; ctx.fillRect(camX - 40, GROUND_Y, VW + 80, 7);
    }

    // منصات الاختصار العلوية
    for (const pl of platforms) {
      if (pl.x + pl.w < camX - 40 || pl.x > camX + VW + 40) continue;
      if (isSnow && okImg(SNOW_IMG.snowHalf_mid) && okImg(SNOW_IMG.snowHalf_left) && okImg(SNOW_IMG.snowHalf_right)) {
        const ph = 42, cap = 36;
        ctx.drawImage(SNOW_IMG.snowHalf_left, pl.x, pl.y, cap, ph);
        drawTiled(SNOW_IMG.snowHalf_mid, pl.x + cap, pl.y, Math.max(0, pl.w - cap * 2), ph, 42);
        ctx.drawImage(SNOW_IMG.snowHalf_right, pl.x + pl.w - cap, pl.y, cap, ph);
      } else if (!isSnow && okImg(FOREST_IMG.grassHalf_mid) && okImg(FOREST_IMG.grassHalf_left) && okImg(FOREST_IMG.grassHalf_right)) {
        const ph = 42, cap = 36;
        ctx.drawImage(FOREST_IMG.grassHalf_left, pl.x, pl.y, cap, ph);
        drawTiled(FOREST_IMG.grassHalf_mid, pl.x + cap, pl.y, Math.max(0, pl.w - cap * 2), ph, 42);
        ctx.drawImage(FOREST_IMG.grassHalf_right, pl.x + pl.w - cap, pl.y, cap, ph);
      } else {
        ctx.fillStyle = isSnow ? '#334155' : '#451a03'; ctx.fillRect(pl.x, pl.y, pl.w, 16);
        ctx.fillStyle = isSnow ? '#7dd3fc' : '#22c55e'; ctx.fillRect(pl.x, pl.y, pl.w, 4);
      }
    }
    // نوابض القفز (فطر أخضر / نابض جليدي)
    for (const sp of springs) {
      if (sp.x + sp.w < camX - 40 || sp.x > camX + VW + 40) continue;
      const sq = sp.bounce > 0 ? 1.35 : 1 + Math.sin(worldT * 5) * 0.06;
      ctx.save(); ctx.translate(sp.x + sp.w / 2, GROUND_Y); ctx.scale(1, sq);
      ctx.fillStyle = isSnow ? '#38bdf8' : '#22c55e'; ctx.shadowColor = isSnow ? '#7dd3fc' : '#4ade80'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.ellipse(0, -10, 26, 12, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fef08a'; ctx.fillRect(-10, -10, 20, 10); ctx.restore();
    }
    // منصات التسريع المتحركة
    for (const b of boosts) {
      const by = b.y || GROUND_Y;
      if (b.x + b.w < camX - 40 || b.x > camX + VW + 40) continue;
      ctx.fillStyle = '#facc15'; ctx.shadowColor = '#fde047'; ctx.shadowBlur = 12;
      ctx.fillRect(b.x, by - 7, b.w, 8); ctx.shadowBlur = 0;
      const sh = (worldT * 60) % 24;
      ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
      for (let bx = b.x + sh; bx < b.x + b.w - 10; bx += 24) { ctx.beginPath(); ctx.moveTo(bx, by - 6); ctx.lineTo(bx + 7, by - 3); ctx.lineTo(bx, by); ctx.stroke(); }
    }

// العوائق حسب ثيم الخريطة (شتوي للثلج، غابي للغابات، بدون أي أجسام طائرة!)
    for (const o of obstacles) {
      if (o.x + 260 < camX || o.x - 200 > camX + VW) continue;
      if (o.kind === 'low') {
        if (isSnow && okImg(SNOW_IMG.spikes)) {
          ctx.drawImage(SNOW_IMG.spikes, o.x - 4, GROUND_Y - o.h - 4, o.w + 8, o.h + 4);
        } else if (!isSnow) {
          // جذع خشبي شائك متناسق مع الغابة
          ctx.fillStyle = '#451a03'; ctx.beginPath(); ctx.roundRect(o.x, GROUND_Y - o.h + 10, o.w, o.h - 10, 8); ctx.fill();
          ctx.fillStyle = '#166534'; ctx.fillRect(o.x + 4, GROUND_Y - o.h + 10, o.w - 8, 7);
          ctx.fillStyle = '#dc2626';
          for (let sx = o.x + 6; sx < o.x + o.w - 6; sx += 14) {
            ctx.beginPath(); ctx.moveTo(sx - 5, GROUND_Y - o.h + 12); ctx.lineTo(sx, GROUND_Y - o.h - 4); ctx.lineTo(sx + 5, GROUND_Y - o.h + 12); ctx.closePath(); ctx.fill();
          }
        } else {
          ctx.fillStyle = '#bae6fd'; ctx.beginPath(); ctx.moveTo(o.x, GROUND_Y); ctx.lineTo(o.x + o.w*0.5, GROUND_Y - o.h); ctx.lineTo(o.x + o.w, GROUND_Y); ctx.closePath(); ctx.fill();
        }
      } else if (o.kind === 'high') {
        const sw = Math.sin(worldT * 2.4 + o.ph) * 2.5;
        // أعمدة تثبيت تصل إلى أعلى الشاشة دائماً
        ctx.fillStyle = isSnow ? '#334155' : '#451a03';
        ctx.fillRect(o.x + 10, 0, 12, o.yBot - 24 + sw);
        ctx.fillRect(o.x + o.w - 22, 0, 12, o.yBot - 24 + sw);
        if (isSnow && okImg(SNOW_IMG.snowHalf_mid) && okImg(SNOW_IMG.snowHalf_left) && okImg(SNOW_IMG.snowHalf_right)) {
          const cap = 32;
          ctx.drawImage(SNOW_IMG.snowHalf_left, o.x, o.yBot - 36 + sw, cap, 36);
          drawTiled(SNOW_IMG.snowHalf_mid, o.x + cap, o.yBot - 36 + sw, Math.max(0, o.w - cap * 2), 36, 36);
          ctx.drawImage(SNOW_IMG.snowHalf_right, o.x + o.w - cap, o.yBot - 36 + sw, cap, 36);
          ctx.fillStyle = '#bae6fd';
          for (let tx = o.x + 12; tx < o.x + o.w - 10; tx += 22) { ctx.beginPath(); ctx.moveTo(tx - 6, o.yBot - 4 + sw); ctx.lineTo(tx, o.yBot + 14 + sw); ctx.lineTo(tx + 6, o.yBot - 4 + sw); ctx.closePath(); ctx.fill(); }
        } else if (!isSnow && okImg(FOREST_IMG.bridgeA)) {
          drawTiled(FOREST_IMG.bridgeA, o.x, o.yBot - 32 + sw, o.w, 36, 48);
          ctx.fillStyle = '#15803d';
          for (let vx = o.x + 14; vx < o.x + o.w - 10; vx += 26) { ctx.beginPath(); ctx.arc(vx, o.yBot + 2 + sw, 7, 0, Math.PI); ctx.fill(); }
        } else {
          ctx.fillStyle = isSnow ? '#38bdf8' : '#451a03'; ctx.fillRect(o.x, 0, o.w, o.yBot);
        }
        ctx.fillStyle = '#fde047'; ctx.font = '900 15px system-ui'; ctx.textAlign = 'center'; ctx.fillText('⬇', o.x + o.w / 2, o.yBot + 30 + Math.sin(worldT * 7) * 3); ctx.textAlign = 'start';
      } else if (o.kind === 'wall') {
        if (isSnow && okImg(SNOW_IMG.snowMid) && okImg(SNOW_IMG.snowCenter)) {
          ctx.drawImage(SNOW_IMG.snowMid, o.x, GROUND_Y - o.h, o.w, 54);
          for (let wy = GROUND_Y - o.h + 54; wy < GROUND_Y; wy += 54) {
            const dh = Math.min(54, GROUND_Y - wy);
            ctx.drawImage(SNOW_IMG.snowCenter, 0, 0, SNOW_IMG.snowCenter.naturalWidth, SNOW_IMG.snowCenter.naturalHeight * (dh / 54), o.x, wy, o.w, dh);
          }
        } else if (!isSnow && okImg(FOREST_IMG.boxCrate_single)) {
          const sz = Math.min(o.w, 58);
          for (let wy = GROUND_Y - sz; wy >= GROUND_Y - o.h; wy -= sz) ctx.drawImage(FOREST_IMG.boxCrate_single, o.x, wy, o.w, sz);
        } else {
          ctx.fillStyle = isSnow ? '#475569' : '#365314'; ctx.fillRect(o.x, GROUND_Y - o.h, o.w, o.h);
        }
      } else if (o.kind === 'saw') {
        const sProg = Math.sin(worldT * o.spd + o.ph) * 0.5 + 0.5, dirV = Math.cos(worldT * o.spd + o.ph);
        const sx = o.x + sProg * o.travel, sy = GROUND_Y - o.r;
        if (isSnow && okImg(SNOW_IMG.slimeBlue)) {
          const frame = Math.sin(worldT * 9 + o.ph) > 0 && okImg(SNOW_IMG.slimeBlue_move) ? SNOW_IMG.slimeBlue_move : SNOW_IMG.slimeBlue;
          ctx.save(); ctx.translate(sx, GROUND_Y); ctx.scale(dirV >= 0 ? -1 : 1, 1);
          ctx.drawImage(frame, -o.r - 8, -(o.r * 2 + 4), (o.r + 8) * 2, o.r * 2 + 6); ctx.restore();
        } else if (!isSnow && okImg(FOREST_IMG.slimeGreen)) {
          const frame = Math.sin(worldT * 9 + o.ph) > 0 && okImg(FOREST_IMG.slimeGreen_move) ? FOREST_IMG.slimeGreen_move : FOREST_IMG.slimeGreen;
          ctx.save(); ctx.translate(sx, GROUND_Y); ctx.scale(dirV >= 0 ? -1 : 1, 1);
          ctx.drawImage(frame, -o.r - 8, -(o.r * 2 + 4), (o.r + 8) * 2, o.r * 2 + 6); ctx.restore();
        } else {
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(worldT * 10);
          ctx.fillStyle = '#78350f'; ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
        }
      } else if (o.kind === 'crush') {
        const cy = Math.max(0, Math.sin(worldT * o.spd + o.ph)), drop = Math.pow(cy, 3);
        const botY = (GROUND_Y - 190) + drop * 190;
        if (isSnow) {
          // عمود جليدي مثبت من السقف حتى الكتلة
          ctx.fillStyle = 'rgba(186,230,253,0.5)'; ctx.fillRect(o.x + 16, 0, o.w - 32, Math.max(0, botY - o.w - 4));
          if (okImg(SNOW_IMG.snowCenter_rounded)) ctx.drawImage(SNOW_IMG.snowCenter_rounded, o.x - 4, botY - o.w - 8, o.w + 8, o.w + 8);
          else { ctx.fillStyle = '#bae6fd'; ctx.fillRect(o.x, botY - 160, o.w, 160); }
          ctx.fillStyle = '#e0f2fe';
          for (let ix = o.x + 6; ix < o.x + o.w - 6; ix += 18) { ctx.beginPath(); ctx.moveTo(ix - 5, botY); ctx.lineTo(ix, botY + 11); ctx.lineTo(ix + 5, botY); ctx.closePath(); ctx.fill(); }
        } else {
          // جذع شجرة ثقيل يهبط من السقف
          ctx.fillStyle = '#291509'; ctx.fillRect(o.x + 18, 0, o.w - 36, Math.max(0, botY - 56));
          ctx.fillStyle = '#5c2d16'; ctx.beginPath(); ctx.roundRect(o.x, botY - 72, o.w, 72, 10); ctx.fill();
          ctx.fillStyle = '#166534'; ctx.fillRect(o.x + 2, botY - 14, o.w - 4, 14);
        }
        ctx.fillStyle = 'rgba(0,0,0,' + (0.16 + drop * 0.32) + ')'; ctx.fillRect(o.x + 2, GROUND_Y - 4, o.w - 4, 6);
      } else if (o.kind === 'laser') {
        const mod = (worldT + o.ph) % o.period, warn = mod > o.period * 0.36 && mod <= o.period * 0.56, on = mod > o.period * 0.56;
        if (isSnow) {
          ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.ellipse(o.x + o.w/2, GROUND_Y - 4, o.w*0.8, 8, 0, 0, Math.PI*2); ctx.fill();
          if (warn) {
            ctx.strokeStyle = 'rgba(186,230,253,' + (0.4 + 0.5*Math.abs(Math.sin(worldT*22))) + ')';
            ctx.lineWidth = 3; ctx.setLineDash([7, 7]); ctx.beginPath(); ctx.moveTo(o.x + o.w/2, GROUND_Y - 8); ctx.lineTo(o.x + o.w/2, GROUND_Y - o.h); ctx.stroke(); ctx.setLineDash([]);
          } else if (on) {
            ctx.save(); ctx.strokeStyle = '#7dd3fc'; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 18; ctx.lineWidth = 14;
            ctx.beginPath(); ctx.moveTo(o.x + o.w/2, GROUND_Y - 8); ctx.lineTo(o.x + o.w/2, GROUND_Y - o.h); ctx.stroke();
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke(); ctx.restore();
          }
        } else {
          // نبع أشواك وأبواغ خضراء من تلّة عشبية
          ctx.fillStyle = '#14532d'; ctx.beginPath(); ctx.ellipse(o.x + o.w/2, GROUND_Y - 4, o.w*0.9, 9, 0, 0, Math.PI*2); ctx.fill();
          if (warn) {
            ctx.strokeStyle = 'rgba(163,230,53,' + (0.4 + 0.5*Math.abs(Math.sin(worldT*22))) + ')';
            ctx.lineWidth = 3; ctx.setLineDash([7, 7]); ctx.beginPath(); ctx.moveTo(o.x + o.w/2, GROUND_Y - 8); ctx.lineTo(o.x + o.w/2, GROUND_Y - o.h); ctx.stroke(); ctx.setLineDash([]);
          } else if (on) {
            ctx.save(); ctx.strokeStyle = '#22c55e'; ctx.shadowColor = '#a3e635'; ctx.shadowBlur = 18; ctx.lineWidth = 12;
            ctx.beginPath(); ctx.moveTo(o.x + o.w/2, GROUND_Y - 8); ctx.lineTo(o.x + o.w/2, GROUND_Y - o.h); ctx.stroke();
            ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
          }
        }
      } else if (o.kind === 'pend') {
        // تثبيت البندول بعمود ومربع علوي متصل بالسقف — لا يطير في الهواء!
        const ang = Math.sin(worldT * o.spd + o.ph) * 0.85, bx = o.x + Math.sin(ang) * o.len, by = o.pivY + Math.cos(ang) * o.len;
        ctx.fillStyle = isSnow ? '#475569' : '#451a03';
        ctx.fillRect(o.x - 5, 0, 10, o.pivY);
        if (isSnow && okImg(SNOW_IMG.snowCenter)) ctx.drawImage(SNOW_IMG.snowCenter, o.x - 16, o.pivY - 16, 32, 32);
        else if (!isSnow && okImg(FOREST_IMG.boxCrate_single)) ctx.drawImage(FOREST_IMG.boxCrate_single, o.x - 16, o.pivY - 16, 32, 32);
        else { ctx.fillStyle = '#334155'; ctx.fillRect(o.x - 14, o.pivY - 14, 28, 28); }
        // سلسلة متصلة بالكرة
        ctx.strokeStyle = isSnow ? '#bae6fd' : '#78350f'; ctx.lineWidth = 4; ctx.setLineDash([7, 4]);
        ctx.beginPath(); ctx.moveTo(o.x, o.pivY); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
        if (isSnow && okImg(SNOW_IMG.snowCenter_rounded)) {
          ctx.drawImage(SNOW_IMG.snowCenter_rounded, bx - o.r, by - o.r, o.r * 2, o.r * 2);
        } else {
          ctx.fillStyle = '#57534e'; ctx.beginPath(); ctx.arc(bx, by, o.r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 4; ctx.stroke();
        }
      }
    }

    // كرات الثلج الساقطة عشوائياً من السماء في الخريطة الثلجية!
    for (const b of snowballs) {
      const distG = Math.max(0, GROUND_Y - b.y), prox = Math.max(0.25, 1 - distG / 450);
      ctx.fillStyle = 'rgba(15,23,42,' + (0.2 + prox * 0.35) + ')';
      ctx.beginPath(); ctx.ellipse(b.x, GROUND_Y - 2, b.r * prox * 1.15, 6 * prox, 0, 0, Math.PI * 2); ctx.fill();
      if (distG > 140) { ctx.fillStyle = '#fde047'; ctx.font = '900 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText('❄️', b.x, GROUND_Y - 14); ctx.textAlign = 'start'; }
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot);
      ctx.fillStyle = '#f8fafc'; ctx.shadowColor = '#bae6fd'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    }

    // قوس خط النهاية
    for (let ry = 0; ry < 240; ry += 20) for (let rx = 0; rx < 40; rx += 20) { ctx.fillStyle = ((rx + ry) / 20) % 2 === 0 ? '#fff' : '#0f172a'; ctx.fillRect(RACE_LEN + rx, GROUND_Y - 240 + ry, 20, 20); }
    ctx.fillStyle = '#facc15'; ctx.font = '900 24px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🏁 النهاية', RACE_LEN + 20, GROUND_Y - 252); ctx.textAlign = 'start';

    drawRacer(r0); drawRacer(r1);
    for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life / (p.maxLife || 0.45)); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    for (const c of confetti) { ctx.globalAlpha = Math.max(0, c.life / 1.8); ctx.fillStyle = c.col; ctx.fillRect(c.x, c.y, 7, 7); }
    ctx.globalAlpha = 1;

    // جدار المطاردة خلف اللاعب
    const sg = ctx.createLinearGradient(stormX - 180, 0, stormX + 42, 0);
    sg.addColorStop(0, isSnow ? 'rgba(224,242,254,0.96)' : 'rgba(15,23,42,0.96)');
    sg.addColorStop(1, isSnow ? 'rgba(56,189,248,0)' : 'rgba(88,28,135,0)');
    ctx.fillStyle = sg; ctx.fillRect(stormX - 180, 0, 222, VH);
    ctx.restore();

    ctx.fillStyle = isSnow ? 'rgba(255,255,255,0.8)' : 'rgba(134,239,172,0.6)';
    for (const f of snow) { f.y += f.sp * 0.016; f.x -= 30 * 0.016; if (f.y > VH) { f.y = -10; f.x = Math.random() * VW; } if (f.x < 0) f.x = VW; ctx.beginPath(); ctx.arc(f.x, f.y, f.s, 0, Math.PI * 2); ctx.fill(); }
  }

  function stop() { active = false; stopRaceMusic(); if (raceHud) raceHud.style.display = 'none'; Object.keys(rIn).forEach(k => rIn[k] = false); }

  window.RACE = {
    isActive: () => active,
    startAI: (map, diff) => {
      buildUI(); active = true; online = false; ended = false; mySide = 0; raceMap = map || 'snow'; isSnow = (raceMap === 'snow'); aiDiff = diff || 'medium'; mode = 'race';
      makeCourse(Date.now() & 0xffff); r0 = makeRacer(0); r1 = makeRacer(1);
      camX = 0; stormX = -420; worldT = 0; startTimer = 1.9; lastBeep = 4; particles = []; ghosts = []; confetti = []; snowballs = []; lastSnowBucket = -1;
      document.getElementById('overlay').style.display = 'none'; document.getElementById('hud').style.display = 'none'; document.getElementById('controls').style.display = 'none';
      raceHud.style.display = 'block'; playRaceMusic();
    },
    startOnline: (side, map, seed) => {
      buildUI(); active = true; online = true; ended = false; mySide = Number(side); raceMap = map || 'snow'; isSnow = (raceMap === 'snow'); mode = 'race';
      makeCourse(seed || 2026); r0 = makeRacer(0); r1 = makeRacer(1); rNet.has = false;
      camX = 0; stormX = -420; worldT = 0; startTimer = 1.9; lastBeep = 4; particles = []; ghosts = []; confetti = [];
      document.getElementById('overlay').style.display = 'none'; document.getElementById('hud').style.display = 'none'; document.getElementById('controls').style.display = 'none';
      raceHud.style.display = 'block'; playRaceMusic();
    },
    onNetState: (s) => { if (s.seq && rNet.seq && s.seq <= rNet.seq) return; Object.assign(rNet, s, { has: true, age: 0 }); },
    onNetOver: (winnerSide) => finishRace(winnerSide),
    stop, tick, draw
  };
})();
