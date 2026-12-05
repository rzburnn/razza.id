(() => {
  'use strict';

  // ==========================================
  // 1. AMBIL ELEMEN DOM
  // ==========================================
  const gameShell = document.querySelector('#game-shell');
  const canvas = document.querySelector('#game');
  const ctx = canvas ? canvas.getContext('2d') : null;

  const overlay = document.querySelector('#overlay');
  const startButton = document.querySelector('#start-button');
  const announcement = document.querySelector('#announcement');
  const hitFlash = document.querySelector('#hit-flash');
  const endingLayer = document.querySelector('#ending-layer');
  const endingTitle = document.querySelector('#ending-title');
  const scoreEl = document.querySelector('#score');
  const moneyEl = document.querySelector('#money');
  const comboEl = document.querySelector('#combo');
  const phaseLabel = document.querySelector('#phase-label');
  const pauseBtn = document.querySelector('#pause-btn');
  const fullscreenBtn = document.querySelector('#fullscreen-btn');

  const dialogueBox = document.querySelector('#dialogue-box');
  const dialogueText = document.querySelector('#dialogue-text');
  const dialogueSpeaker = document.querySelector('#dialogue-speaker');

  if (!canvas || !ctx) return;

  const W = 800;
  const H = 400;
  canvas.width = W;
  canvas.height = H;
  const GROUND_Y = H - 55;

  // Offscreen canvas khusus untuk mengubah sprite karakter & rintangan menjadi siluet hitam pekat
  const silhouetteCanvas = document.createElement('canvas');
  const silCtx = silhouetteCanvas.getContext('2d');

  // ==========================================
  // 2. SOUND SYNTH & AMBIENCE GELAP ALA LIMBO
  // ==========================================
  let audioCtx = null;
  let masterGain = null;
  let pauseMusicTimer = null;
  let pauseStep = 0;

  // Nada minor lambat & melankolis saat pause
  const pauseMelody = [
    220.00, 0, 261.63, 0,
    246.94, 0, 196.00, 0,
    174.61, 0, 164.81, 0,
    146.83, 0, 130.81, 0
  ];
  const pauseBass = [
    55.00, 55.00, 65.41, 65.41,
    49.00, 49.00, 43.65, 43.65,
    41.20, 41.20, 36.71, 36.71,
    32.70, 32.70, 27.50, 27.50
  ];

  function ensureAudioCtx() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const compressor = audioCtx.createDynamicsCompressor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 1.6;
      masterGain.connect(compressor);
      compressor.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playSfx(freq, duration, type = 'sine', vol = 0.25, slideTo = null) {
    try {
      const ctxAudio = ensureAudioCtx();
      const osc = ctxAudio.createOscillator();
      const gain = ctxAudio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctxAudio.currentTime);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, ctxAudio.currentTime + duration);
      }
      gain.gain.setValueAtTime(vol, ctxAudio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + duration);
      osc.connect(gain);
      gain.connect(masterGain || ctxAudio.destination);
      osc.start();
      osc.stop(ctxAudio.currentTime + duration);
    } catch (_) {}
  }

  function playPauseBeat() {
    try {
      const ctxAudio = ensureAudioCtx();
      const now = ctxAudio.currentTime;
      const idx = pauseStep % pauseMelody.length;

      if (pauseMelody[idx] > 0) {
        const leadOsc = ctxAudio.createOscillator();
        const leadGain = ctxAudio.createGain();
        leadOsc.type = 'sine';
        leadOsc.frequency.setValueAtTime(pauseMelody[idx], now);
        leadGain.gain.setValueAtTime(0.08, now);
        leadGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        leadOsc.connect(leadGain);
        leadGain.connect(masterGain || ctxAudio.destination);
        leadOsc.start(now);
        leadOsc.stop(now + 0.6);
      }

      if (idx % 4 === 0) {
        const bassOsc = ctxAudio.createOscillator();
        const bassGain = ctxAudio.createGain();
        bassOsc.type = 'triangle';
        bassOsc.frequency.setValueAtTime(pauseBass[idx], now);
        bassGain.gain.setValueAtTime(0.18, now);
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
        bassOsc.connect(bassGain);
        bassGain.connect(masterGain || ctxAudio.destination);
        bassOsc.start(now);
        bassOsc.stop(now + 1.15);
      }

      pauseStep++;
    } catch (_) {}
  }

  function startPauseMusic() {
    stopPauseMusic();
    pauseStep = 0;
    playPauseBeat();
    pauseMusicTimer = setInterval(playPauseBeat, 360);
  }

  function stopPauseMusic() {
    if (pauseMusicTimer !== null) {
      clearInterval(pauseMusicTimer);
      pauseMusicTimer = null;
    }
  }

  // ==========================================
  // 3. MUAT ASET GAMBAR (JALAN 10, LARI 5, LOMPAT 5)
  // ==========================================
  function loadImage(src, fallbackSrc = null) {
    const img = new Image();
    img.src = src;
    if (fallbackSrc) {
      img.onerror = () => {
        if (!img.dataset.triedFallback) {
          img.dataset.triedFallback = '1';
          img.src = fallbackSrc;
        }
      };
    }
    return img;
  }

  const backgrounds = [
    loadImage('myasset/myframe/bgkalcer.jpg', 'myasset/myframe/bgkalcer.png'),
    loadImage('myasset/myframe/bgchaos.png', 'myasset/myframe/bgchaos.jpg')
  ];

  const walkFrames = [];
  for (let i = 1; i <= 10; i++) {
    walkFrames.push(loadImage(`myasset/Runn/walk${i}.png`, `myasset/Runn/walk${i}.PNG`));
  }

  const playerFrames = [];
  for (let i = 11; i <= 15; i++) {
    playerFrames.push(loadImage(`myasset/Runn/Run${i}.png`, `myasset/Runn/Run${i}.PNG`));
  }

  const jumpFrames = [];
  for (let i = 16; i <= 20; i++) {
    const runFallback = playerFrames[0]?.src || null;
    jumpFrames.push(loadImage(`myasset/Runn/Jump${i}.png`, runFallback));
  }

  const coinImg = loadImage('myasset/cointengkorak.png', 'asset/cointengkorak.png');

  const obstacleTypes = [
    { name: 'Dunlop Ban', img: loadImage('myasset/ban.png'), width: 96, height: 96 },
    { name: 'Bhappp', img: loadImage('myasset/bhap.png'), width: 104, height: 98 },
    { name: 'Listrik', img: loadImage('myasset/listrik.png'), width: 94, height: 108 }
  ];

  // ==========================================
  // 4. STATE GAME (DELTA TIME & SMOOTH JUMP)
  // ==========================================
  const state = {
    mode: 'ready',
    score: 0,
    money: 0,
    combo: 1,
    comboTimer: 0,
    speed: 380, // Sedikit lebih lambat & berat ala Limbo
    elapsed: 0,
    lastFrame: 0,
    lastScoreTick: 0,
    nextObstacleTime: 0.9,
    nextCoinTime: 0.6,
    bgBlend: 0,
    bgScrollX: 0,
    fogScrollX: 0,
    shakeTimer: 0,
    firstCoinCollected: false,
    phase2Announced: false,
    walkAnimTime: 0,
    runAnimTime: 0,
    jumpAnimTime: 0,
    // --- sistem babak baru ---
    stageIndex: 0,
    flash: 0,
    flash2: 0,
    nextLightning: 4,
    blackStage: 0,
    blackT: 0,
    blackA: 0,
    nextBlackout: 6,
    chase: 0,
    nextBatTime: 3,
    nextPitTime: 3,
    beat: 0,
    nextBeat: 0
  };

  const player = {
    x: 88,
    y: GROUND_Y - 82,
    width: 68,
    height: 82,
    jumpStartAt: null,
    jumpDuration: 0.58,
    jumpPeak: 124,
    baseOffsetY: 0,
    jumpsUsed: 0,
    maxJumps: 2,
    grounded: true,
    walkIndex: 0,
    animIndex: 0,
    jumpIndex: 0,
    ghostTrail: []
  };

  let obstacles = [];
  let coins = [];
  let particles = [];
  let floatingTexts = [];
  let embers = []; // Berfungsi sebagai spora / debu melayang ala Limbo

  // Inisialisasi debu melayang awal agar atmosfer langsung terasa saat layar ready
  for (let i = 0; i < 28; i++) {
    embers.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: -15 - Math.random() * 30,
      vy: -8 - Math.random() * 18,
      size: 1.2 + Math.random() * 2,
      alpha: 0.15 + Math.random() * 0.35
    });
  }

  // ==========================================
  // 5. EFEK PARTIKEL, DEBU SPORA & POP-UP MONOKROM
  // ==========================================
  // ==========================================
  // 4B. SISTEM BABAK BARU YANG MENEGANGKAN
  // ==========================================
  // Babak I & II = bawaan. Babak III - VI = baru.
  const STAGES = [
    { min: 0,    label: 'BABAK I: KABUT SUNYI' },
    { min: 400,  label: 'BABAK II: ERA KELAM' },
    { min: 900,  label: 'BABAK III: BADAI KEDIP', hint: 'Kilat menyambar. Saat gelap, ikuti cahaya jiwa dan mata makhluk!', storm: true },
    { min: 1500, label: 'BABAK IV: LORONG KEJARAN', hint: 'Bayangan memburumu. Ambil jiwa agar ia mundur. Jangan melompat saat kelelawar lewat!', chaser: true, bats: true },
    { min: 2200, label: 'BABAK V: JURANG SUNYI', hint: 'Tanah runtuh. Lompati jurang, jangan menengok ke bawah.', pits: true },
    { min: 3000, label: 'BABAK VI: GERBANG TERAKHIR', hint: 'Semua bahaya bangkit. Tak ada jalan kembali.', storm: true, chaser: true, bats: true, pits: true, heartbeat: true }
  ];
  const NEW_STAGE_SPEED_CAP = 700; // batas kecepatan mulai Babak IV agar tetap adil

  let bats = [];
  let pits = [];

  function getStageIndexByScore(score) {
    let idx = 0;
    for (let i = 0; i < STAGES.length; i++) {
      if (score >= STAGES[i].min) idx = i;
    }
    return idx;
  }

  function currentStage() {
    return STAGES[state.stageIndex] || STAGES[0];
  }

  function resetStageState() {
    state.stageIndex = 0;
    state.flash = 0;
    state.flash2 = 0;
    state.nextLightning = 4;
    state.blackStage = 0;
    state.blackT = 0;
    state.blackA = 0;
    state.nextBlackout = 6;
    state.chase = 0;
    state.nextBatTime = 3;
    state.nextPitTime = 3;
    state.beat = 0;
    state.nextBeat = 0;
    bats = [];
    pits = [];
  }

  function heartbeatThump() {
    state.beat = 1;
    playSfx(60, 0.16, 'sine', 0.35, 38);
    setTimeout(() => playSfx(52, 0.16, 'sine', 0.28, 34), 170);
  }

  // Pergantian babak, kilat, blackout, detak jantung
  function updateStages(dt) {
    const idx = getStageIndexByScore(state.score);
    if (idx > state.stageIndex) {
      state.stageIndex = idx;
      const stg = STAGES[idx];
      if (idx >= 2) {
        showAnnouncement(stg.label);
        state.shakeTimer = 0.35;
        playSfx(110, 0.8, 'sawtooth', 0.3, 50);
        if (stg.hint) {
          ctx.save();
          ctx.font = '700 14px system-ui, sans-serif';
          const tw = ctx.measureText(stg.hint).width;
          ctx.restore();
          spawnFloatingText(stg.hint, Math.max(8, (W - tw) / 2), 84, '#d4d4d4', 3.4, -5, 14);
        }
        if (stg.chaser) state.chase = Math.max(state.chase, 0.25);
        state.nextLightning = state.elapsed + 1.5;
        state.nextBlackout = state.elapsed + 5;
        state.nextBatTime = state.elapsed + 2.5;
        state.nextPitTime = state.elapsed + 2.5;
        state.nextBeat = state.elapsed + 1;
      }
    }

    const st = currentStage();

    // Kilat
    if (st.storm) {
      if (state.elapsed >= state.nextLightning) {
        state.flash = 1;
        state.flash2 = 0.2;
        state.nextLightning = state.elapsed + 4 + Math.random() * 5;
        playSfx(60, 0.7, 'sawtooth', 0.22, 28);
      }
      if (state.flash2 > 0) {
        state.flash2 -= dt;
        if (state.flash2 <= 0) state.flash = Math.max(state.flash, 0.8);
      }
    }
    state.flash = Math.max(0, state.flash - dt * 3.4);

    // Blackout: peringatan -> gelap total (hanya mata & jiwa terlihat) -> terang lagi
    if (st.storm) {
      if (state.blackStage === 0) {
        if (state.elapsed >= state.nextBlackout) {
          state.blackStage = 1;
          state.blackT = 0.9;
          playSfx(70, 0.9, 'sawtooth', 0.2, 40);
        }
      } else if (state.blackStage === 1) {
        state.blackT -= dt;
        state.blackA = Math.sin(state.elapsed * 40) > 0 ? 0.35 : 0.05;
        if (state.blackT <= 0) { state.blackStage = 2; state.blackT = 1.5; }
      } else if (state.blackStage === 2) {
        state.blackT -= dt;
        state.blackA = Math.min(1, state.blackA + dt * 6);
        if (state.blackT <= 0) state.blackStage = 3;
      } else {
        state.blackA -= dt * 2.5;
        if (state.blackA <= 0) {
          state.blackA = 0;
          state.blackStage = 0;
          state.nextBlackout = state.elapsed + 5.5 + Math.random() * 4;
        }
      }
    } else {
      state.blackStage = 0;
      state.blackA = Math.max(0, state.blackA - dt * 3);
    }

    // Detak jantung
    state.beat = Math.max(0, state.beat - dt * 3.5);
    if ((st.heartbeat || state.chase > 0.55) && state.elapsed >= state.nextBeat) {
      heartbeatThump();
      state.nextBeat = state.elapsed + (st.heartbeat ? 0.85 : 0.75);
    }
  }

  function hazardZoneBlocked() {
    return obstacles.some((o) => o.x > W - 560) ||
      bats.some((b) => b.x > W - 560) ||
      pits.some((p) => p.x + p.width > W - 560);
  }

  // Kelelawar, jurang, bayangan pengejar. Mengembalikan true jika pemain mati.
  function updateHazards(dt, now) {
    const st = currentStage();

    // Kelelawar: JANGAN melompat saat melintas
    if (st.bats && state.elapsed >= state.nextBatTime) {
      if (hazardZoneBlocked()) {
        state.nextBatTime = state.elapsed + 0.2;
      } else {
        bats.push({ x: W + 30, y: GROUND_Y - 128, width: 64, height: 44, ph: Math.random() * 6 });
        state.nextObstacleTime = Math.max(state.nextObstacleTime, state.elapsed + 1.05);
        state.nextBatTime = state.elapsed + 3.2 + Math.random() * 2.2;
        playSfx(1200, 0.25, 'sine', 0.12, 700);
      }
    }

    // Jurang: harus dilompati
    if (st.pits && state.elapsed >= state.nextPitTime) {
      if (hazardZoneBlocked()) {
        state.nextPitTime = state.elapsed + 0.2;
      } else {
        const w = Math.round(90 + state.speed * 0.12 + Math.random() * 40);
        pits.push({ x: W + 30, width: w });
        state.nextObstacleTime = Math.max(state.nextObstacleTime, state.elapsed + (w + 340) / state.speed);
        state.nextPitTime = state.elapsed + 3.4 + Math.random() * 2.4;
      }
    }

    for (let i = bats.length - 1; i >= 0; i--) {
      const b = bats[i];
      b.x -= state.speed * dt;
      const by = b.y + Math.sin(now / 180 + b.ph) * 6;
      if (isColliding(player, { x: b.x, y: by, width: b.width, height: b.height })) {
        endGame('bat');
        return true;
      }
      if (b.x + b.width < 0) bats.splice(i, 1);
    }

    const px = player.x + player.width / 2;
    const onGround = player.y >= GROUND_Y - player.height - 4;
    for (let i = pits.length - 1; i >= 0; i--) {
      const p = pits[i];
      p.x -= state.speed * dt;
      if (onGround && px > p.x + 14 && px < p.x + p.width - 14) {
        endGame('pit');
        return true;
      }
      if (p.x + p.width < 0) pits.splice(i, 1);
    }

    // Bayangan pengejar: naik pelan, turun saat mengambil jiwa
    if (st.chaser) {
      state.chase = Math.min(1.05, state.chase + dt * 0.06);
    } else {
      state.chase = Math.max(0, state.chase - dt * 0.3);
    }
    if (state.chase >= 1) {
      endGame('shadow');
      return true;
    }
    if (state.chase > 0.8) state.shakeTimer = Math.max(state.shakeTimer, 0.04);
    return false;
  }

  function drawBat(b, now, color, withEyes) {
    const by = b.y + Math.sin(now / 180 + b.ph) * 6;
    const mx = b.x + b.width / 2;
    const my = by + b.height / 2;
    const flap = Math.sin(now / 70 + b.ph);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(mx, my, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(mx + s * 6, my - 4);
      ctx.quadraticCurveTo(mx + s * 30, my - 22 - flap * 14, mx + s * (b.width / 2), my - 2 + flap * 8);
      ctx.quadraticCurveTo(mx + s * 22, my + 2, mx + s * 14, my + 10);
      ctx.quadraticCurveTo(mx + s * 10, my + 4, mx + s * 6, my + 6);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(mx + s * 3, my - 12);
      ctx.lineTo(mx + s * 8, my - 22);
      ctx.lineTo(mx + s * 9, my - 9);
      ctx.fill();
    }
    if (withEyes) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(mx - 4, my - 5, 2, 0, Math.PI * 2);
      ctx.arc(mx + 4, my - 5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPits() {
    for (const p of pits) {
      const g = ctx.createLinearGradient(0, GROUND_Y + 6, 0, H);
      g.addColorStop(0, '#000000');
      g.addColorStop(0.55, 'rgba(40, 40, 40, 1)');
      g.addColorStop(1, 'rgba(190, 190, 190, 0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x, GROUND_Y + 4, p.width, H - GROUND_Y);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(p.x - 2, GROUND_Y + 6, 2, H - GROUND_Y);
      ctx.fillRect(p.x + p.width, GROUND_Y + 6, 2, H - GROUND_Y);
    }
  }

  function drawChaseShadow(now) {
    if (state.chase <= 0.01) return;
    const wdt = 10 + Math.min(1, state.chase) * 150;
    const g = ctx.createLinearGradient(0, 0, wdt + 50, 0);
    g.addColorStop(0, 'rgba(0, 0, 0, 1)');
    g.addColorStop(Math.max(0.01, wdt / (wdt + 50)), 'rgba(0, 0, 0, 0.96)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, wdt + 50, H);

    ctx.fillStyle = '#000000';
    for (let i = 0; i < 9; i++) {
      const ty = i * (H / 8);
      const len = wdt + 12 + Math.sin(now / 260 + i * 1.7) * 14 + (i % 2) * 10;
      ctx.beginPath();
      ctx.moveTo(0, ty - 22);
      ctx.quadraticCurveTo(len * 0.6, ty - 6, len, ty);
      ctx.quadraticCurveTo(len * 0.6, ty + 6, 0, ty + 22);
      ctx.fill();
    }

    if (state.chase > 0.15) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 10;
      const rx = 2 + Math.min(1, state.chase) * 3;
      const ry = rx * 1.5;
      const eyeYs = [GROUND_Y - 120, GROUND_Y - 70, GROUND_Y - 170];
      for (let k = 0; k < eyeYs.length; k++) {
        const ex = wdt - 6 + Math.sin(now / 300 + k) * 3;
        ctx.beginPath();
        ctx.ellipse(ex, eyeYs[k], rx, ry, 0, 0, Math.PI * 2);
        ctx.ellipse(ex + rx * 4, eyeYs[k], rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawStormRain(now) {
    ctx.save();
    ctx.strokeStyle = 'rgba(220, 220, 220, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const rx = (((i * 113 - now * 0.25) % (W + 40)) + (W + 40)) % (W + 40) - 20;
      const ry = ((i * 57 + now * 0.9) % (H + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 16);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawStageOverlays() {
    if (state.flash > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${state.flash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.beat > 0.01) {
      ctx.fillStyle = `rgba(0, 0, 0, ${state.beat * 0.3})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.chase > 0.5) {
      const a = Math.min(0.5, (state.chase - 0.5) * 0.8);
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.6);
      vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vg.addColorStop(1, `rgba(0, 0, 0, ${a})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 280,
        vy: (Math.random() - 1) * 240,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7
      });
    }
  }

  function spawnFloatingText(text, x, y, color = '#e5e5e5', life = 0.8, vy = -60, size = 13) {
    floatingTexts.push({
      text,
      x,
      y,
      vy,
      color,
      life,
      maxLife: life,
      size
    });
  }

  function spawnEmber() {
    embers.push({
      x: W + 10,
      y: Math.random() * H,
      vx: -25 - Math.random() * 55,
      vy: -10 + (Math.random() - 0.5) * 25,
      size: 1.5 + Math.random() * 2.2,
      alpha: 0.2 + Math.random() * 0.4
    });
  }

  // ==========================================
  // 6. UI, DIALOG, PAUSE & FULLSCREEN
  // ==========================================
  function updateHUD() {
    if (scoreEl) scoreEl.textContent = String(Math.floor(state.score));
    if (moneyEl) moneyEl.textContent = String(state.money);
    if (comboEl) comboEl.textContent = `x${state.combo}`;
    if (phaseLabel) {
      phaseLabel.textContent = (STAGES[state.stageIndex] || STAGES[0]).label;
    }
  }

  function showAnnouncement(text) {
    if (!announcement) return;
    announcement.textContent = text;
    announcement.classList.add('show');
    setTimeout(() => {
      announcement.classList.remove('show');
    }, 2400);
  }

  function startFirstCoinDialogue() {
    if (!dialogueBox) return;
    state.mode = 'dialogue';
    dialogueBox.style.display = 'block';
    dialogueBox.setAttribute('aria-hidden', 'false');
    if (dialogueSpeaker) dialogueSpeaker.textContent = 'BISIKAN BAYANGAN';
    if (dialogueText) {
      dialogueText.textContent = 'Jiwa terkumpul... Ambil beruntun untuk lipat gandakan cahaya, dan tekan SPASI 2x untuk melompat lebih tinggi di kegelapan.';
    }
  }

  function closeDialogue() {
    if (!dialogueBox) return;
    dialogueBox.style.display = 'none';
    dialogueBox.setAttribute('aria-hidden', 'true');
    state.mode = 'running';
    state.lastFrame = performance.now();
    state.lastScoreTick = performance.now();
  }

  function togglePause() {
    if (state.mode === 'running') {
      state.mode = 'paused';
      if (pauseBtn) pauseBtn.textContent = 'RESUME';
      startPauseMusic();
    } else if (state.mode === 'paused') {
      stopPauseMusic();
      state.mode = 'running';
      state.lastFrame = performance.now();
      state.lastScoreTick = performance.now();
      if (pauseBtn) pauseBtn.textContent = 'PAUSE';
    }
  }

  let pseudoFullscreen = false;

  function isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement || pseudoFullscreen);
  }

  async function toggleFullscreen() {
    try {
      const target = gameShell || document.documentElement;
      const nativeFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);

      if (!nativeFs && !pseudoFullscreen) {
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        } else if (target.webkitRequestFullscreen) {
          target.webkitRequestFullscreen();
        } else {
          pseudoFullscreen = true;
          if (gameShell) gameShell.classList.add('is-fullscreen');
        }
      } else if (nativeFs) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
        pseudoFullscreen = false;
        if (gameShell) gameShell.classList.remove('is-fullscreen');
      } else {
        pseudoFullscreen = false;
        if (gameShell) gameShell.classList.remove('is-fullscreen');
      }
    } catch (_) {
      pseudoFullscreen = !pseudoFullscreen;
      if (gameShell) {
        gameShell.classList.toggle('is-fullscreen', pseudoFullscreen);
      }
    } finally {
      syncFullscreenLabel();
    }
  }

  function syncFullscreenLabel() {
    const nativeFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!nativeFs && gameShell && !gameShell.classList.contains('is-fullscreen')) {
      pseudoFullscreen = false;
    }
    if (fullscreenBtn) {
      fullscreenBtn.textContent = isFullscreenActive() ? 'EXIT FS' : 'FULLSCREEN';
    }
  }

  // ==========================================
  // 7. KONTROL ALUR GAME & LOMPAT SMOOTH
  // ==========================================
  function getCurrentJumpHeight(now) {
    if (player.jumpStartAt === null) return player.baseOffsetY;

    const elapsedJump = (now - player.jumpStartAt) / 1000;
    if (elapsedJump >= player.jumpDuration) {
      player.jumpStartAt = null;
      player.baseOffsetY = 0;
      return 0;
    }

    const t = elapsedJump / player.jumpDuration;
    const arc = Math.sin(Math.PI * t) * player.jumpPeak;
    const carried = player.baseOffsetY * (1 - t);
    return arc + carried;
  }

  function startGame() {
    stopPauseMusic();
    const now = performance.now();
    state.mode = 'running';
    state.score = 0;
    state.money = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.speed = 380;
    state.elapsed = 0;
    state.lastFrame = now;
    state.lastScoreTick = now;
    state.nextObstacleTime = 0.9;
    state.nextCoinTime = 0.6;
    state.bgBlend = 0;
    state.bgScrollX = 0;
    state.shakeTimer = 0;
    state.phase2Announced = false;
    state.walkAnimTime = 0;
    state.runAnimTime = 0;
    state.jumpAnimTime = 0;
    resetStageState();

    player.y = GROUND_Y - player.height;
    player.jumpStartAt = null;
    player.baseOffsetY = 0;
    player.jumpsUsed = 0;
    player.grounded = true;
    player.walkIndex = 0;
    player.animIndex = 0;
    player.jumpIndex = 0;
    player.ghostTrail = [];

    obstacles = [];
    coins = [];
    particles = [];
    floatingTexts = [];

    document.body.classList.remove('phase-chaos');
    if (pauseBtn) pauseBtn.textContent = 'PAUSE';
    if (dialogueBox) dialogueBox.style.display = 'none';
    if (endingLayer) endingLayer.style.display = 'none';

    if (overlay) {
      overlay.classList.remove('is-gameover');
      overlay.style.display = 'none';
    }

    updateHUD();
    playSfx(140, 0.25, 'sine', 0.25, 90);
  }

  function endGame(cause = 'hit') {
    const now = performance.now();
    const jumpOffset = getCurrentJumpHeight(now);
    player.y = (GROUND_Y - player.height) - jumpOffset;
    player.jumpStartAt = null;
    player.baseOffsetY = 0;

    stopPauseMusic();
    state.blackA = 0;
    state.blackStage = 0;
    state.flash = 0;
    state.mode = 'over';
    state.shakeTimer = 0.25;
    // Partikel bayangan pecah hitam & putih
    spawnParticles(player.x + player.width / 2, player.y + player.height / 2, '#0a0a0a', 26);
    spawnParticles(player.x + player.width / 2, player.y + player.height / 2, '#d4d4d4', 10);
    playSfx(95, 0.45, 'sawtooth', 0.35, 38);

    if (hitFlash) {
      hitFlash.classList.remove('active');
      void hitFlash.offsetWidth;
      hitFlash.classList.add('active');
    }

    if (endingLayer && endingTitle) {
      endingTitle.textContent = `JARAK: ${Math.floor(state.score)} · JIWA: ${state.money}`;
      endingLayer.style.display = 'block';
    }

    if (overlay) {
      overlay.classList.add('is-gameover');
      overlay.style.display = 'flex';
      const title = overlay.querySelector('.title-mark');
      const copy = overlay.querySelector('.intro-copy');
      const btn = overlay.querySelector('#start-button');
      if (title) title.innerHTML = 'TERTELAN <span>GELAP</span>';
      const deathCopy = {
        hit: 'Bayangan menangkapmu. Bangkit kembali dan terus melangkah...',
        bat: 'Sayap kelam menyambarmu. Jangan melompat saat mereka lewat...',
        pit: 'Jurang menelanmu tanpa suara...',
        shadow: 'Bayangan di belakangmu akhirnya menelanmu...'
      };
      if (copy) copy.textContent = deathCopy[cause] || deathCopy.hit;
      if (btn) btn.textContent = 'BANGKIT LAGI (SPASI / KLIK)';
    }
  }

  function handleAction() {
    if (state.mode === 'paused') {
      togglePause();
      return;
    }
    if (state.mode === 'dialogue') {
      closeDialogue();
      return;
    }
    if (state.mode === 'ready' || state.mode === 'over') {
      startGame();
      return;
    }

    if (state.mode === 'running' && player.jumpsUsed < player.maxJumps) {
      const now = performance.now();
      const isDouble = player.jumpsUsed === 1;

      if (isDouble) {
        player.baseOffsetY = Math.max(0, (GROUND_Y - player.height) - player.y);
        player.jumpPeak = 94;
        player.jumpDuration = 0.48;
        playSfx(320, 0.16, 'sine', 0.22, 460);
      } else {
        player.baseOffsetY = 0;
        player.jumpPeak = 124;
        player.jumpDuration = 0.58;
        playSfx(190, 0.14, 'triangle', 0.22, 280);
      }

      player.jumpStartAt = now;
      player.jumpsUsed++;
      player.grounded = false;
      player.jumpIndex = 0;
      state.jumpAnimTime = 0;

      spawnParticles(
        player.x + player.width / 2,
        player.y + player.height,
        isDouble ? '#e5e5e5' : '#404040',
        isDouble ? 10 : 6
      );
      if (isDouble) {
        spawnFloatingText('DOUBLE JUMP', player.x, player.y - 8, '#d4d4d4');
      }
    }
  }

  function isColliding(a, b) {
    const padX = 12;
    const padY = 10;
    return (
      a.x + padX < b.x + b.width - padX &&
      a.x + a.width - padX > b.x + padX &&
      a.y + padY < b.y + b.height - padY &&
      a.y + a.height - padY > b.y + padY
    );
  }

  // ==========================================
  // 8. SPAWN HALANGAN & KOIN
  // ==========================================
  function spawnObstaclePattern() {
    const baseType = obstacleTypes[Math.floor(Math.random() * obstacleTypes.length)];
    const roll = Math.random();

    if (state.score > 140 && roll < (state.stageIndex >= 5 ? 0.5 : 0.3)) {
      const secondType = obstacleTypes[Math.floor(Math.random() * obstacleTypes.length)];
      obstacles.push({
        x: W + 20,
        y: GROUND_Y - baseType.height,
        width: baseType.width,
        height: baseType.height,
        img: baseType.img,
        typeIndex: obstacleTypes.indexOf(baseType)
      });
      obstacles.push({
        x: W + 20 + baseType.width + 16,
        y: GROUND_Y - secondType.height,
        width: secondType.width,
        height: secondType.height,
        img: secondType.img,
        typeIndex: obstacleTypes.indexOf(secondType)
      });
      state.nextObstacleTime = state.elapsed + 1.4 + Math.random() * 0.35;
      return;
    }

    obstacles.push({
      x: W + 20,
      y: GROUND_Y - baseType.height,
      width: baseType.width,
      height: baseType.height,
      img: baseType.img,
      typeIndex: obstacleTypes.indexOf(baseType)
    });

    const minGapSec = Math.max(0.82, 1.22 - Math.floor(state.score / 100) * 0.06);
    state.nextObstacleTime = state.elapsed + minGapSec + Math.random() * 0.32;
  }

  function spawnCoinFormation() {
    const pattern = Math.floor(Math.random() * 3);
    const startX = W + 30;

    if (pattern === 0) {
      coins.push({ x: startX, y: GROUND_Y - 95, width: 30, height: 30, bobOffset: 0 });
    } else if (pattern === 1) {
      const offsets = [0, -35, 0];
      for (let i = 0; i < 3; i++) {
        coins.push({
          x: startX + i * 38,
          y: GROUND_Y - 105 + offsets[i],
          width: 30,
          height: 30,
          bobOffset: i * 0.8
        });
      }
    } else {
      for (let i = 0; i < 3; i++) {
        coins.push({
          x: startX + i * 36,
          y: GROUND_Y - 172,
          width: 30,
          height: 30,
          bobOffset: i * 0.6
        });
      }
    }

    state.nextCoinTime = state.elapsed + 1.05 + Math.random() * 0.4;
  }

  // ==========================================
  // 9. UPDATE LOGIKA (TIAP FRAME)
  // ==========================================
  function isWalkingPace() {
    return player.grounded && state.score < 50 && state.speed < 410;
  }

  function update(now, dt) {
    // Debu melayang tetap bergerak halus meski di menu
    for (let i = embers.length - 1; i >= 0; i--) {
      const em = embers[i];
      em.x += em.vx * dt;
      em.y += em.vy * dt;
      if (em.x < -10) {
        em.x = W + 10;
        em.y = Math.random() * H;
      }
    }

    if (state.mode !== 'running') return;

    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    }

    state.elapsed += dt;
    state.speed = 380 + Math.min(420, Math.floor(state.score / 180) * 60);
    if (state.stageIndex >= 3) state.speed = Math.min(state.speed, NEW_STAGE_SPEED_CAP);

    const scoreTicks = Math.floor((now - state.lastScoreTick) / 100);
    if (scoreTicks > 0) {
      state.score += scoreTicks * 3;
      state.lastScoreTick += scoreTicks * 100;
    }

    if (state.combo > 1) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    if (state.score >= 400 && state.bgBlend < 1) {
      state.bgBlend = Math.min(1, state.bgBlend + dt * 0.85);
      if (!state.phase2Announced) {
        state.phase2Announced = true;
        state.shakeTimer = 0.25;
        document.body.classList.add('phase-chaos');
        showAnnouncement('BABAK II: HUTAN KELAM');
        playSfx(130, 0.55, 'sawtooth', 0.28, 65);
      }
    }

    updateStages(dt);

    if (embers.length < 45 && Math.random() < dt * 8) {
      spawnEmber();
    }

    state.bgScrollX -= state.speed * 0.45 * dt;
    if (state.bgScrollX <= -W) {
      state.bgScrollX += W;
    }

    state.fogScrollX -= state.speed * 0.75 * dt;
    if (state.fogScrollX <= -W) {
      state.fogScrollX += W;
    }

    const jumpOffset = getCurrentJumpHeight(now);
    const prevGrounded = player.grounded;

    if (player.jumpStartAt !== null || jumpOffset > 0) {
      player.grounded = false;
      player.y = (GROUND_Y - player.height) - jumpOffset;
      state.jumpAnimTime += dt * 1000;
      const stepJumpMs = Math.max(45, (player.jumpDuration * 1000) / jumpFrames.length);
      player.jumpIndex = Math.min(
        jumpFrames.length - 1,
        Math.floor(state.jumpAnimTime / stepJumpMs)
      );

      if (player.jumpsUsed === 2) {
        player.ghostTrail.push({ x: player.x, y: player.y, alpha: 0.32 });
        if (player.ghostTrail.length > 6) player.ghostTrail.shift();
      }
    } else {
      player.y = GROUND_Y - player.height;
      player.grounded = true;
      player.jumpsUsed = 0;
      player.jumpIndex = 0;
      state.jumpAnimTime = 0;
      if (!prevGrounded) {
        player.walkIndex = 0;
        player.animIndex = 0;
        spawnParticles(player.x + player.width / 2, GROUND_Y, '#525252', 6);
        playSfx(90, 0.08, 'sine', 0.18, 55); // Suara langkah mendarat berat
      }
    }

    for (const g of player.ghostTrail) g.alpha *= 0.84;
    player.ghostTrail = player.ghostTrail.filter((g) => g.alpha > 0.04);

    if (player.grounded) {
      if (isWalkingPace()) {
        state.walkAnimTime += dt * 1000;
        player.walkIndex = Math.floor(state.walkAnimTime / 65) % walkFrames.length;
      } else {
        state.runAnimTime += dt * 1000;
        const stepMs = state.speed > 540 ? 52 : 70;
        player.animIndex = Math.floor(state.runAnimTime / stepMs) % playerFrames.length;
      }
    }

    if (state.elapsed >= state.nextObstacleTime) {
      const zoneBusy = bats.some((b) => b.x > W - 320) || pits.some((p) => p.x + p.width > W - 320);
      if (zoneBusy) state.nextObstacleTime = state.elapsed + 0.15;
      else spawnObstaclePattern();
    }
    if (state.elapsed >= state.nextCoinTime) spawnCoinFormation();

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      obs.x -= state.speed * dt;
      if (isColliding(player, obs)) {
        endGame();
        return;
      }
      if (obs.x + obs.width < 0) obstacles.splice(i, 1);
    }

    if (updateHazards(dt, now)) return;

    for (let i = coins.length - 1; i >= 0; i--) {
      const coin = coins[i];
      coin.x -= state.speed * dt;

      if (isColliding(player, coin)) {
        const gain = 10 * state.combo;
        state.money += gain;
        state.score += 25 * state.combo;
        state.combo = Math.min(5, state.combo + 1);
        state.comboTimer = 3.8;
        state.chase = Math.max(0, state.chase - 0.1);

        spawnParticles(coin.x + 15, coin.y + 15, '#ffffff', 12);
        spawnFloatingText(`+${gain} (x${state.combo})`, coin.x, coin.y - 6, '#f5f5f5');
        playSfx(440 + state.combo * 55, 0.22, 'sine', 0.25, 660 + state.combo * 55);
        coins.splice(i, 1);

        if (!state.firstCoinCollected) {
          state.firstCoinCollected = true;
          startFirstCoinDialogue();
        }
        continue;
      }

      if (coin.x + coin.width < 0) coins.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 620 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    updateHUD();
  }

  // ==========================================
  // 10. RENDER VISUAL GAYA LIMBO
  // ==========================================
  function getActivePlayerSprite() {
    if (!player.grounded) {
      const jImg = jumpFrames[player.jumpIndex];
      if (jImg && jImg.complete && jImg.naturalWidth > 0) return jImg;
    }

    if (isWalkingPace() || state.mode === 'ready') {
      const wImg = walkFrames[player.walkIndex];
      if (wImg && wImg.complete && wImg.naturalWidth > 0) return wImg;
    }

    const rImg = playerFrames[player.animIndex];
    if (rImg && rImg.complete && rImg.naturalWidth > 0) return rImg;
    return null;
  }

  // Fungsi kunci Limbo: Menggambar sprite menjadi siluet hitam pekat (#080808)
  function drawSilhouette(img, x, y, w, h, color = '#080808') {
    if (!silCtx) {
      ctx.drawImage(img, x, y, w, h);
      return;
    }
    const cw = Math.max(1, Math.ceil(w));
    const ch = Math.max(1, Math.ceil(h));
    if (silhouetteCanvas.width !== cw || silhouetteCanvas.height !== ch) {
      silhouetteCanvas.width = cw;
      silhouetteCanvas.height = ch;
    }
    silCtx.clearRect(0, 0, cw, ch);
    silCtx.globalCompositeOperation = 'source-over';
    silCtx.drawImage(img, 0, 0, cw, ch);
    silCtx.globalCompositeOperation = 'source-in';
    silCtx.fillStyle = color;
    silCtx.fillRect(0, 0, cw, ch);

    ctx.drawImage(silhouetteCanvas, x, y, w, h);
  }

  // Mata putih menyala: posisi dideteksi otomatis dari piksel sprite agar pas di area muka
  const eyeCache = new Map();
  const eyeProbe = document.createElement('canvas');
  const eyeProbeCtx = eyeProbe.getContext('2d', { willReadFrequently: true });

  function getFaceBox(img, w, h) {
    const cw = Math.max(1, Math.ceil(w));
    const ch = Math.max(1, Math.ceil(h));
    let perImg = eyeCache.get(img);
    if (!perImg) { perImg = {}; eyeCache.set(img, perImg); }
    const key = cw + 'x' + ch;
    if (perImg[key]) return perImg[key];

    // Cadangan 
    let face = { cx: 0.62, cy: 0.20, hw: 0.40 };
    try {
      eyeProbe.width = cw;
      eyeProbe.height = ch;
      eyeProbeCtx.clearRect(0, 0, cw, ch);
      eyeProbeCtx.drawImage(img, 0, 0, cw, ch);
      const data = eyeProbeCtx.getImageData(0, 0, cw, ch).data;

      let top = -1, bottom = -1;
      for (let yy = 0; yy < ch && top < 0; yy++) {
        for (let xx = 0; xx < cw; xx++) {
          if (data[(yy * cw + xx) * 4 + 3] > 40) { top = yy; break; }
        }
      }
      for (let yy = ch - 1; yy >= 0 && bottom < 0; yy--) {
        for (let xx = 0; xx < cw; xx++) {
          if (data[(yy * cw + xx) * 4 + 3] > 40) { bottom = yy; break; }
        }
      }
      if (top >= 0 && bottom > top) {
        const bodyH = bottom - top;
        const headBottom = top + bodyH * 0.26;
        let minX = cw, maxX = 0, sumX = 0, cnt = 0;
        for (let yy = top; yy <= headBottom; yy++) {
          for (let xx = 0; xx < cw; xx++) {
            if (data[(yy * cw + xx) * 4 + 3] > 40) {
              if (xx < minX) minX = xx;
              if (xx > maxX) maxX = xx;
              sumX += xx; cnt++;
            }
          }
        }
        if (cnt > 10) {
          face = {
            cx: (sumX / cnt) / cw,
            cy: (top + bodyH * 0.15) / ch,
            hw: Math.max(8, maxX - minX) / cw
          };
        }
      }
    } catch (_) {}

    perImg[key] = face;
    return face;
  }

  function drawLimboEyes(x, y, w, h, img) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 7;

    const face = img ? getFaceBox(img, w, h) : { cx: 0.62, cy: 0.20, hw: 0.40 };
    const headPx = face.hw * w;
    // Wajah menghadap kanan: mata digeser sedikit ke sisi depan kepala
    const eyeY = y + face.cy * h;
    const eyeX1 = x + face.cx * w + headPx * 0.08;
    const eyeX2 = x + face.cx * w + headPx * 0.28;
    const rx = Math.max(1.5, headPx * 0.055);
    const ry = rx * 1.3;

    ctx.beginPath();
    ctx.ellipse(eyeX1, eyeY, rx, ry, 0, 0, Math.PI * 2);
    ctx.moveTo(eyeX2 + rx, eyeY);
    ctx.ellipse(eyeX2, eyeY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBgTile(img, x) {
    const srcW = img.naturalWidth;
    const srcH = Math.floor(img.naturalHeight * 0.84);
    ctx.drawImage(img, 0, 0, srcW, srcH, x, 0, W + 2, H);
  }

  // Efek Vignette gelap di pinggir layar & film grain halus
  function drawLimboAtmosphere(now) {
    // 1. Lapisan kabut tipis bergerak di dekat tanah
    const fogGrad = ctx.createLinearGradient(0, GROUND_Y - 110, 0, H);
    fogGrad.addColorStop(0, 'rgba(210, 210, 210, 0)');
    fogGrad.addColorStop(0.65, 'rgba(200, 200, 200, 0.14)');
    fogGrad.addColorStop(1, 'rgba(10, 10, 10, 0.85)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, GROUND_Y - 110, W, H - (GROUND_Y - 110));

    // 2. Tanah siluet hitam pekat di bagian bawah agar kontras tajam
    ctx.fillStyle = '#070707';
    ctx.fillRect(0, GROUND_Y + 6, W, H - GROUND_Y);
    drawPits();

    // 3. Vignette sudut layar (cahaya fokus di tengah)
    const vignette = ctx.createRadialGradient(
      W * 0.48, H * 0.48, 95,
      W * 0.5, H * 0.5, W * 0.68
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.6, 'rgba(0, 0, 0, 0.42)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.92)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    // 4. Film grain / bintik analog tipis
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    for (let i = 0; i < 45; i++) {
      const gx = ((Math.sin(now * 0.013 + i * 73) + 1) * 0.5) * W;
      const gy = ((Math.cos(now * 0.017 + i * 41) + 1) * 0.5) * H;
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  function draw(now) {
    ctx.save();

    if (state.mode === 'running' && state.shakeTimer > 0) {
      ctx.translate((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    }

    // Latar belakang diubah menjadi hitam-putih berkabut & kontras tinggi
    const bgKalcer = backgrounds[0];
    const bgChaos = backgrounds[1];
    const scrollX = Math.floor(state.bgScrollX);

    ctx.save();
    ctx.filter = 'grayscale(100%) contrast(135%) brightness(62%) blur(1.5px)';
    if (bgKalcer && bgKalcer.complete && bgKalcer.naturalWidth > 0) {
      drawBgTile(bgKalcer, scrollX - 1);
      drawBgTile(bgKalcer, scrollX + W - 1);
    } else {
      ctx.fillStyle = '#262626';
      ctx.fillRect(0, 0, W, H);
    }

    if (state.bgBlend > 0 && bgChaos && bgChaos.complete && bgChaos.naturalWidth > 0) {
      ctx.globalAlpha = state.bgBlend;
      drawBgTile(bgChaos, scrollX - 1);
      drawBgTile(bgChaos, scrollX + W - 1);
    }
    ctx.restore();

    if (currentStage().storm) drawStormRain(now);
    if (state.blackA > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.9 * state.blackA})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Debu / spora melayang di udara
    for (const em of embers) {
      ctx.globalAlpha = Math.max(0, em.alpha);
      ctx.fillStyle = '#e5e5e5';
      ctx.beginPath();
      ctx.arc(em.x, em.y, em.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Bayangan pijakan karakter
    const shadowScale = Math.max(0.35, 1 - (GROUND_Y - (player.y + player.height)) / 180);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.beginPath();
    ctx.ellipse(
      player.x + player.width / 2,
      GROUND_Y + 6,
      (player.width * 0.45) * shadowScale,
      6 * shadowScale,
      0, 0, Math.PI * 2
    );
    ctx.fill();

    // Gambar Karakter sebagai Siluet Hitam + Mata Putih Menyala
    const activeSprite = getActivePlayerSprite();
    if (activeSprite) {
      for (const g of player.ghostTrail) {
        ctx.save();
        ctx.globalAlpha = g.alpha;
        drawSilhouette(activeSprite, g.x, g.y, player.width, player.height, '#171717');
        ctx.restore();
      }
      drawSilhouette(activeSprite, player.x, player.y, player.width, player.height, '#080808');
      drawLimboEyes(player.x, player.y, player.width, player.height, activeSprite);
    } else {
      ctx.fillStyle = '#080808';
      ctx.fillRect(player.x, player.y, player.width, player.height);
      drawLimboEyes(player.x, player.y, player.width, player.height);
    }

    // Gambar Rintangan sebagai Siluet Hitam Pekat
    const obstacleDropY = 22;
    for (const obs of obstacles) {
      if (obs.img && obs.img.complete && obs.img.naturalWidth > 0 && obs.img.naturalHeight > 0) {
        const ratio = obs.img.naturalWidth / obs.img.naturalHeight;
        let drawW = obs.width;
        let drawH = obs.height;
        if (ratio < 1) {
          drawW = obs.height * ratio;
        } else {
          drawH = obs.width / ratio;
        }
        const drawX = obs.x + (obs.width - drawW) / 2;
        const drawY = (GROUND_Y + obstacleDropY) - drawH;

        drawSilhouette(obs.img, drawX, drawY, drawW, drawH, '#080808');
        if (state.blackA > 0.3) {
          ctx.save();
          ctx.globalAlpha = 0.13 * state.blackA;
          drawSilhouette(obs.img, drawX, drawY, drawW, drawH, '#ffffff');
          ctx.restore();
        }

        obs.y = drawY;
        obs.height = drawH;
      } else {
        ctx.fillStyle = '#080808';
        ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      }
    }

    // Kelelawar bayangan
    for (const b of bats) {
      drawBat(b, now, '#050505', true);
      if (state.blackA > 0.3) {
        ctx.save();
        ctx.globalAlpha = 0.13 * state.blackA;
        drawBat(b, now, '#ffffff', false);
        ctx.restore();
      }
    }

    // Gambar Koin Tengkorak sebagai Cahaya Jiwa Putih Bersinar
    for (const coin of coins) {
      const bobY = Math.sin(now / 240 + coin.bobOffset) * 4;
      ctx.save();
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 14;
      if (coinImg && coinImg.complete && coinImg.naturalWidth > 0) {
        ctx.filter = 'grayscale(100%) brightness(190%) contrast(150%)';
        ctx.drawImage(coinImg, coin.x, coin.y + bobY, coin.width, coin.height);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(coin.x + 15, coin.y + 15 + bobY, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Partikel monokrom
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Teks pop-up putih pucat
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = `700 ${ft.size || 13}px system-ui, sans-serif`;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Terapkan Kabut, Tanah Siluet, Vignette, dan Grain
    drawChaseShadow(now);
    drawLimboAtmosphere(now);
    drawStageOverlays();

    ctx.restore();

    if (state.mode === 'paused') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#f5f5f5';
      ctx.font = '800 30px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TERHENTI DALAM BAYANGAN', W / 2, H / 2 - 8);
      ctx.fillStyle = '#a3a3a3';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText('Tekan P / ESC / SPASI atau klik untuk melanjutkan', W / 2, H / 2 + 22);
      ctx.textAlign = 'start';
    }
  }

  function loop(now) {
    if (!state.lastFrame) state.lastFrame = now;
    const dt = Math.min((now - state.lastFrame) / 1000, 0.05);
    state.lastFrame = now;

    update(now, dt);
    draw(now);
    requestAnimationFrame(loop);
  }

  // ==========================================
  // 11. EVENT LISTENER
  // ==========================================
  if (startButton) {
    startButton.addEventListener('click', (e) => {
      e.stopPropagation();
      startGame();
    });
  }

  if (overlay) {
    overlay.addEventListener('click', () => {
      if (state.mode === 'ready' || state.mode === 'over') startGame();
    });
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleAction();
    });
  }

  if (dialogueBox) {
    dialogueBox.addEventListener('click', () => {
      if (state.mode === 'dialogue') closeDialogue();
    });
  }

  if (pauseBtn) {
    pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePause();
    });
  }

  if (fullscreenBtn) {
    fullscreenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFullscreen();
    });
  }

  document.addEventListener('fullscreenchange', syncFullscreenLabel);
  document.addEventListener('webkitfullscreenchange', syncFullscreenLabel);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF') {
      e.preventDefault();
      toggleFullscreen();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      e.preventDefault();
      togglePause();
      return;
    }
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (!e.repeat) handleAction();
    }
  });

  updateHUD();
  draw(performance.now());
  requestAnimationFrame(loop);
})();