const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { Server } = require('socket.io');
const { Telegraf, Markup } = require('telegraf');

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const WEBAPP_URL = process.env.WEBAPP_URL || '';
function getUrl(){ try{ const u=fs.readFileSync(path.join(__dirname,'webapp_url.txt'),'utf8').trim(); if(u) return u; }catch(e){} return WEBAPP_URL; }
const MAX_HP = 200;
const VALID_ARENAS = ['city', 'rain', 'dojo', 'factory'];
const LB_FILE = path.join(__dirname, 'leaderboard.json');

let leaderboard = {};
try { if (fs.existsSync(LB_FILE)) leaderboard = JSON.parse(fs.readFileSync(LB_FILE, 'utf8')); } catch (e) {}
function addWin(tgId, name) {
  const key = String(tgId || name || '').trim();
  if (!key || key === 'الخصم' || key === 'أنت') return;
  if (!leaderboard[key]) leaderboard[key] = { id: key, name: (name || 'مقاتل').slice(0, 20), wins: 0 };
  leaderboard[key].name = (name || leaderboard[key].name).slice(0, 20);
  leaderboard[key].wins++;
  try { fs.writeFileSync(LB_FILE, JSON.stringify(leaderboard, null, 2)); } catch (e) {}
}

function saveZombieScore(tgId, name, wave, kills) {
  const key = String(tgId || name || "").trim();
  if (!key || key === "لاعب 1" || key === "لاعب 2") return;
  if (!leaderboard[key]) leaderboard[key] = { id: key, name: (name || "مقاتل").slice(0, 20), wins: 0, bestWave: 0, bestKills: 0 };
  leaderboard[key].name = (name || leaderboard[key].name).slice(0, 20);
  const w = Math.max(0, Math.min(999, Number(wave) || 0));
  const k = Math.max(0, Math.min(99999, Number(kills) || 0));
  const prevW = leaderboard[key].bestWave || 0, prevK = leaderboard[key].bestKills || 0;
  if (w > prevW || (w === prevW && k > prevK)) {
    leaderboard[key].bestWave = w; leaderboard[key].bestKills = k;
    try { fs.writeFileSync(LB_FILE, JSON.stringify(leaderboard, null, 2)); } catch (e) {}
  }
}
let botUsername = '';
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, perMessageDeflate: false, pingInterval: 10000, pingTimeout: 8000 });
app.use((req, res, next) => {
  const t0 = Date.now();
  res.on("finish", () => {
    if (!req.path.startsWith("/api/perf")) {
      const len = res.getHeader("content-length") || "?";
      console.log("[REQ]", req.method, req.path, res.statusCode, (Date.now()-t0)+"ms", len+"B");
    }
  });
  next();
});
app.get("/api/perf", (req, res) => {
  console.log("⏱ [WEBVIEW PERF]", req.query);
  res.sendStatus(204);
});

app.get("/favicon.ico", (req, res) => res.sendStatus(204));
const _gzCache = new Map();
function sendGzipped(filePath, contentType, maxAgeSec = 120) {
  return (req, res) => {
    const stat = fs.statSync(filePath);
    const etag = '"' + stat.mtimeMs.toString(36) + '-' + stat.size.toString(36) + '"';
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", maxAgeSec > 86400 ? ("public, max-age=" + maxAgeSec + ", immutable") : ("public, max-age=" + maxAgeSec));
    if (req.headers["if-none-match"] === etag) return res.sendStatus(304);
    let cached = _gzCache.get(filePath);
    if (!cached || cached.etag !== etag) {
      const raw = fs.readFileSync(filePath);
      cached = { etag, raw, gz: zlib.gzipSync(raw, { level: 9 }) };
      _gzCache.set(filePath, cached);
    }
    res.setHeader("Content-Type", contentType);
    res.setHeader("Vary", "Accept-Encoding");
    if ((req.headers["accept-encoding"] || "").includes("gzip")) {
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Content-Length", cached.gz.length);
      return res.end(cached.gz);
    }
    res.setHeader("Content-Length", cached.raw.length);
    return res.end(cached.raw);
  };
}
app.get("/", sendGzipped(path.join(__dirname, "public/index.html"), "text/html; charset=utf-8"));
app.get("/index.html", sendGzipped(path.join(__dirname, "public/index.html"), "text/html; charset=utf-8"));
app.get("/zombie.js", sendGzipped(path.join(__dirname, "public/zombie.js"), "application/javascript; charset=utf-8"));
app.get("/race.js", sendGzipped(path.join(__dirname, "public/race.js"), "application/javascript; charset=utf-8"));
app.get("/socket.io.min.js", sendGzipped(path.join(__dirname, "public/socket.io.min.js"), "application/javascript; charset=utf-8", 604800));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d', etag: true }));

app.get('/api/botinfo', (req, res) => res.json({ username: botUsername }));
app.get("/api/leaderboard", (req, res) => {
  const list = Object.values(leaderboard);
  if (req.query.mode === "zombie") {
    return res.json(list.filter(p => (p.bestWave || 0) > 0).sort((a, b) => (b.bestWave - a.bestWave) || ((b.bestKills || 0) - (a.bestKills || 0))).slice(0, 10));
  }
  res.json(list.filter(p => (p.wins || 0) > 0).sort((a, b) => b.wins - a.wins).slice(0, 10));
});

let waitingSocket = null, raceWaiting = null;
const racePrivate = new Map();
const privateRooms = new Map();
const zombieWaiting = new Map(); // code -> socket
const rooms = new Map();

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = ''; for (let i = 0; i < 4; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

function scheduleWeapon(roomId) {
  const room = rooms.get(roomId);
  if (!room || room.ended) return;
  if (room.weaponTimer) clearTimeout(room.weaponTimer);
  room.weaponTimer = setTimeout(() => {
    const r = rooms.get(roomId);
    if (!r || r.ended || r.roundEnded) return;
    const w = { id: Date.now(), type: ['sword','staff','hammer','spear'][Math.floor(Math.random() * 4)], x: 320 + Math.floor(Math.random() * 860), y: 120 };
    r.weapon = w;
    io.to(roomId).emit('weaponSpawn', w);
  }, 11000 + Math.floor(Math.random() * 4500));
}

function createRoom(s1, s2, codeTag) {
  const roomId = `room_${Date.now()}_${codeTag || Math.random().toString(36).slice(2, 6)}`;
  const arena = VALID_ARENAS[Math.floor(Math.random() * VALID_ARENAS.length)];
  s1.join(roomId); s2.join(roomId);
  s1.data.roomId = roomId; s1.data.side = 0;
  s2.data.roomId = roomId; s2.data.side = 1;

  const p0 = { id: s1.id, side: 0, hp: MAX_HP, wins: 0, name: s1.data.name || 'لاعب 1', tgId: s1.data.tgId || '', rematch: false };
  const p1 = { id: s2.id, side: 1, hp: MAX_HP, wins: 0, name: s2.data.name || 'لاعب 2', tgId: s2.data.tgId || '', rematch: false };
  rooms.set(roomId, { arena, round: 1, ended: false, roundEnded: false, timer: null, weaponTimer: null, weapon: null, players: [p0, p1] });

  const names = [p0.name, p1.name];
  s1.emit('matchFound', { roomId, side: 0, arena, round: 1, wins: [0, 0], names });
  s2.emit('matchFound', { roomId, side: 1, arena, round: 1, wins: [0, 0], names });
  scheduleWeapon(roomId);
}

io.on('connection', (socket) => {
  try { socket.conn.transport && socket.conn.transport.socket && socket.conn.transport.socket.setNoDelay && socket.conn.transport.socket.setNoDelay(true); } catch(e){}
  socket.on('pingCheck', (ts, cb) => { if (typeof cb === 'function') cb(ts); });
  const setMeta = (o) => {
    if (!o) return;
    socket.data.arena = VALID_ARENAS.includes(o.arena) ? o.arena : 'city';
    socket.data.name = String(o.name || 'مقاتل').slice(0, 18);
    socket.data.tgId = o.tgId ? String(o.tgId) : '';
  };
  const leavePrivate = () => {
    if (socket.data.privCode && privateRooms.get(socket.data.privCode) === socket) privateRooms.delete(socket.data.privCode);
    socket.data.privCode = null;
  };

  socket.on('findMatch', (opts) => {
    setMeta(opts); leavePrivate();
    if (socket.data.roomId) { socket.leave(socket.data.roomId); socket.data.roomId = null; }
    if (waitingSocket && waitingSocket.connected && waitingSocket.id !== socket.id) {
      const opp = waitingSocket; waitingSocket = null;
      createRoom(opp, socket);
    } else { waitingSocket = socket; socket.emit('waiting'); }
  });

  socket.on('createPrivate', (opts) => {
    setMeta(opts); leavePrivate();
    if (waitingSocket === socket) waitingSocket = null;
    let code = genCode(); while (privateRooms.has(code)) code = genCode();
    privateRooms.set(code, socket); socket.data.privCode = code;
    socket.emit('privateCreated', { code });
  });

  socket.on('joinPrivate', (opts) => {
    setMeta(opts); leavePrivate();
    const code = String((opts && opts.code) || '').trim().toUpperCase();
    const host = privateRooms.get(code);
    if (!host || !host.connected || host.id === socket.id) { socket.emit('privateError', { msg: 'الكود غير موجود أو منتهي!' }); return; }
    privateRooms.delete(code); host.data.privCode = null;
    if (waitingSocket === socket) waitingSocket = null;
    createRoom(host, socket, code);
  });

  socket.on("createZombieRoom", (o) => {
    setMeta(o); leavePrivate();
    if (socket.data.zCode && zombieWaiting.get(socket.data.zCode)===socket) zombieWaiting.delete(socket.data.zCode);
    let code = genCode(); while (zombieWaiting.has(code)) code = genCode();
    zombieWaiting.set(code, socket); socket.data.zCode = code;
    socket.emit("zombieCreated", { code });
  });
  socket.on("joinZombieRoom", (o) => {
    setMeta(o); leavePrivate();
    const code = String((o && o.code) || "").trim().toUpperCase();
    const host = zombieWaiting.get(code);
    if (!host || !host.connected || host.id === socket.id) { socket.emit("zombieError", { msg: "كود الزومبي غير موجود!" }); return; }
    zombieWaiting.delete(code); host.data.zCode = null;
    const rid = "zroom_" + Date.now() + "_" + code;
    host.join(rid); socket.join(rid);
    host.data.roomId = rid; host.data.side = 0; host.data.isZombie = true;
    socket.data.roomId = rid; socket.data.side = 1; socket.data.isZombie = true;
    const names = [host.data.name || "لاعب 1", socket.data.name || "لاعب 2"];
    host.emit("zombieMatchFound", { side: 0, names, code });
    socket.emit("zombieMatchFound", { side: 1, names, code });
  });
  socket.on("zombieSync", (d) => { if (socket.data.roomId) socket.to(socket.data.roomId).emit("zombieSync", d); });
  socket.on("submitZombieScore", (d) => { if (d) saveZombieScore(d.tgId || socket.data.tgId, d.name || socket.data.name, d.wave, d.kills); });
  socket.on("zombieDecision", (d) => { if (socket.data.roomId) socket.to(socket.data.roomId).emit("zombieDecision", d); });
  socket.on("zombieHit", (d) => { if (socket.data.roomId) socket.to(socket.data.roomId).emit("zombieHit", d); });
  const leaveRacePriv = () => {
    if (socket.data.rPriv && racePrivate.get(socket.data.rPriv) === socket) racePrivate.delete(socket.data.rPriv);
    socket.data.rPriv = null;
  };
  const startRaceRoom = (s0, s1, map, tag) => {
    const rid = "race_" + Date.now() + "_" + (tag || Math.random().toString(36).slice(2, 5));
    const chosen = (map === "forest" || map === "snow") ? map : (Math.random() < 0.5 ? "snow" : "forest");
    const seed = Math.floor(Math.random() * 99999);
    if (s0.data.roomId) s0.leave(s0.data.roomId);
    if (s1.data.roomId) s1.leave(s1.data.roomId);
    s0.join(rid); s1.join(rid);
    s0.data.roomId = rid; s0.data.side = 0; s0.data.isRace = true;
    s1.data.roomId = rid; s1.data.side = 1; s1.data.isRace = true;
    const names = [s0.data.name || "لاعب 1", s1.data.name || "لاعب 2"];
    s0.emit("raceFound", { side: 0, map: chosen, seed, names });
    s1.emit("raceFound", { side: 1, map: chosen, seed, names });
  };
  socket.on("findRace", (opts) => {
    setMeta(opts); leaveRacePriv(); leavePrivate();
    if (waitingSocket === socket) waitingSocket = null;
    if (raceWaiting && raceWaiting.connected && raceWaiting.id !== socket.id) {
      const opp = raceWaiting; raceWaiting = null;
      startRaceRoom(opp, socket, null);
    } else {
      raceWaiting = socket;
      socket.emit("raceWaiting");
    }
  });
  socket.on("createRacePrivate", (opts) => {
    setMeta(opts); leaveRacePriv(); leavePrivate();
    if (raceWaiting === socket) raceWaiting = null;
    if (waitingSocket === socket) waitingSocket = null;
    let code = genCode(); while (racePrivate.has(code)) code = genCode();
    const map = (opts && (opts.map === "forest" || opts.map === "snow")) ? opts.map : "snow";
    socket.data.raceMap = map; socket.data.rPriv = code;
    racePrivate.set(code, socket);
    socket.emit("racePrivateCreated", { code, map });
  });
  socket.on("joinRacePrivate", (opts) => {
    setMeta(opts); leaveRacePriv(); leavePrivate();
    const code = String((opts && opts.code) || "").trim().toUpperCase();
    const host = racePrivate.get(code);
    if (!host || !host.connected || host.id === socket.id) {
      socket.emit("racePrivateError", { msg: "كود السباق غير موجود أو منتهي!" }); return;
    }
    racePrivate.delete(code); host.data.rPriv = null;
    if (raceWaiting === socket) raceWaiting = null;
    startRaceRoom(host, socket, host.data.raceMap || "snow", code);
  });
  socket.on("cancelRace", () => { if (raceWaiting === socket) raceWaiting = null; leaveRacePriv(); });
  socket.on("raceState", (st) => { if (socket.data.roomId) socket.to(socket.data.roomId).emit("raceState", st); });
  socket.on("raceFinish", () => {
    if (socket.data.roomId && socket.data.isRace) {
      io.to(socket.data.roomId).emit("raceOver", { winnerSide: Number(socket.data.side) || 0 });
    }
  });
  socket.on("cancelMatch", () => {
    if (raceWaiting === socket) raceWaiting = null; leaveRacePriv();
    if (socket.data.zCode && zombieWaiting.get(socket.data.zCode)===socket) { zombieWaiting.delete(socket.data.zCode); socket.data.zCode=null; }
    if (waitingSocket === socket) waitingSocket = null;
    leavePrivate();
  });

  socket.on('playerState', (st) => { if (socket.data.roomId) socket.volatile.to(socket.data.roomId).emit('opponentState', st); });

  socket.on('weaponPickup', ({ weaponId }) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !room.weapon || room.weapon.id !== weaponId) return;
    const picked = room.weapon; room.weapon = null;
    io.to(socket.data.roomId).emit('weaponPicked', { side: socket.data.side, type: picked.type, weaponId });
    scheduleWeapon(socket.data.roomId);
  });

  socket.on('hitEvent', (data) => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    if (!room || room.ended || room.roundEnded) return;
    const targetSide = socket.data.side === 0 ? 1 : 0;
    const att = room.players.find(p => p.side === socket.data.side);
    const tgt = room.players.find(p => p.side === targetSide);
    if (!att || !tgt) return;

    const parried = Boolean(data.parried);
    const dmg = parried ? 0 : Math.max(1, Math.min(45, Number(data.damage) || 8));
    tgt.hp = Math.max(0, tgt.hp - dmg);

    io.to(roomId).emit('applyHit', {
      targetSide, damage: dmg, knockX: Number(data.knockX) || 0, knockY: Number(data.knockY) || 0,
      blocked: Boolean(data.blocked), parried, guardBreak: Boolean(data.guardBreak), isSuper: Boolean(data.isSuper),
      hitX: Number(data.hitX) || 750, hitY: Number(data.hitY) || 500, hp: [room.players[0].hp, room.players[1].hp]
    });

    if (tgt.hp <= 0) {
      room.roundEnded = true; att.wins++;
      if (room.weaponTimer) clearTimeout(room.weaponTimer);
      room.weapon = null;
      const wins = [room.players[0].wins, room.players[1].wins];
      const matchEnded = att.wins >= 2;
      io.to(roomId).emit('roundOver', { winnerSide: att.side, wins, round: room.round, matchEnded });
      if (matchEnded) {
        room.ended = true;
        addWin(att.tgId, att.name);
        room.timer = setTimeout(() => io.to(roomId).emit('matchOver', { winnerSide: att.side, wins }), 1600);
      } else {
        room.timer = setTimeout(() => {
          if (!rooms.has(roomId) || !room.roundEnded) return;
          room.round++; room.roundEnded = false;
          room.players[0].hp = MAX_HP; room.players[1].hp = MAX_HP;
          io.to(roomId).emit('nextRound', { round: room.round, wins });
          scheduleWeapon(roomId);
        }, 1800);
      }
    }
  });

  socket.on('requestRematch', () => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    if (!room || !room.ended) return;
    const me = room.players.find(p => p.id === socket.id);
    if (!me) return;
    me.rematch = true;
    socket.to(roomId).emit('opponentRematch');
    if (room.players[0].rematch && room.players[1].rematch) {
      room.ended = false; room.roundEnded = false; room.round = 1; room.weapon = null;
      room.players.forEach(p => { p.hp = MAX_HP; p.wins = 0; p.rematch = false; });
      io.to(roomId).emit('rematchStart', { round: 1, wins: [0, 0] });
      scheduleWeapon(roomId);
    }
  });

  socket.on('disconnect', () => {
    if (waitingSocket === socket) waitingSocket = null;
    leavePrivate();
    if (socket.data.zCode && zombieWaiting.get(socket.data.zCode)===socket) zombieWaiting.delete(socket.data.zCode);
    if (socket.data.isZombie && socket.data.roomId) { socket.to(socket.data.roomId).emit('zombiePartnerLeft'); }
    if (socket.data.rPriv && racePrivate.get(socket.data.rPriv) === socket) racePrivate.delete(socket.data.rPriv);
    if (raceWaiting === socket) raceWaiting = null;
    if (socket.data.isRace && socket.data.roomId) socket.to(socket.data.roomId).emit("raceOpponentLeft");
    const roomId = socket.data.roomId;
    if (roomId && rooms.has(roomId)) {
      const room = rooms.get(roomId);
      if (room.timer) clearTimeout(room.timer);
      if (room.weaponTimer) clearTimeout(room.weaponTimer);
      if (!room.ended) { room.ended = true; socket.to(roomId).emit('opponentLeft'); }
      rooms.delete(roomId);
    }
  });
});

if (BOT_TOKEN) {
  const bot = new Telegraf(BOT_TOKEN);
  const sendLaunch = (ctx) => {
    const isGroup = ctx.chat && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup');
    const uname = (ctx.botInfo && ctx.botInfo.username) || botUsername;
    if (uname) botUsername = uname;
    const payload = (ctx.startPayload || '').trim();
    if (!getUrl()) return ctx.reply('⏳ جاري تجهيز الرابط، حاول بعد ثوانٍ...');
    const isRoom = payload.startsWith('room_') ? payload.slice(5).toUpperCase() : '';
    const isRace = payload.startsWith('race_') ? payload.slice(5).toUpperCase() : '';
    const appUrl = isRace ? `${getUrl()}?race=${encodeURIComponent(isRace)}` : (isRoom ? `${getUrl()}?room=${encodeURIComponent(isRoom)}` : getUrl());

    if (isGroup && uname) {
      const deep = `https://t.me/${uname}?start=${encodeURIComponent(payload || 'play')}`;
      return ctx.reply(
        '⚔️ **ساحة Stickman PvP جاهزة للتحدي!**\nاضغط الزر بالأسفل لفتح اللعبة والقتال 1 ضد 1:',
        { parse_mode: 'Markdown', ...Markup.inlineKeyboard([[Markup.button.url('🔥 ادخل الساحة الآن', deep)]]) }
      );
    }
    const msg = isRace ? `🏁 وصلتك دعوة سباق خاص! كود الغرفة: \`${isRace}\`\nاضغط الزر للدخول مباشرة:` : isRoom
      ? `⚔️ وصلتك دعوة نزال خاص! كود الغرفة: \`${isRoom}\`\nاضغط الزر للدخول مباشرة:`
      : '⚔️ أهلاً بك في ساحة **Stickman PvP**!\n\n4 ساحات • جولات Best of 3 • ضربة قاضية • أسلحة • تحدّي أصدقاء.';
    if (!isGroup && getUrl()) ctx.setChatMenuButton({ type: "web_app", text: "Stickman", web_app: { url: getUrl() } }).catch(() => {});
    return ctx.reply(msg, { parse_mode: 'Markdown', ...Markup.inlineKeyboard([[Markup.button.webApp('🔥 ادخل الساحة الآن', appUrl)]]) });
  };

  bot.catch((err) => console.error("Bot handler err:", err.message));
  bot.start(sendLaunch);
  bot.command('pvp', sendLaunch);
  let botRunning = false;
  function launchBot() {
    bot.launch().then(() => {
      botRunning = true;
      botUsername = (bot.botInfo && bot.botInfo.username) || "";
      if (getUrl()) bot.telegram.setChatMenuButton({ menuButton: { type: "web_app", text: "Stickman", web_app: { url: getUrl() } } }).catch(() => {});
      console.log("🤖 Telegram Bot @" + botUsername + " is running!");
    }).catch(err => {
      console.error("Bot Error:", err.message, "-> إعادة المحاولة بعد 3 ثوانٍ...");
      setTimeout(launchBot, 3000);
    });
  }
  launchBot();
  const safeStop = (sig) => { try { if (botRunning) bot.stop(sig); } catch(e) {} process.exit(0); };
  process.once("SIGINT", () => safeStop("SIGINT"));
  process.once("SIGTERM", () => safeStop("SIGTERM"));
}
server.listen(PORT, '0.0.0.0', () => console.log(`🚀 Server running on http://localhost:${PORT}`));
