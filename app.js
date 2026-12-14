/**
 * VisualEngine Lab — Episode A2: CPU vs GPU & Warp Divergence Controller + 60fps Renderer
 * Exposes window.WarpLabDirector for deterministic Playwright broadcast capture (16:9 + 9:16).
 */
(() => {
  'use strict';

  const Engine = window.WarpLabEngine;
  const Sfx = window.WarpLabSfx;

  const state = {
    mode: 'matrix',
    lanePaths: Engine.buildLanePaths('matrix'),
    activePass: 0,
    passTimer: 0,
    passInterval: 0.92, // smooth clear alternation between Pass 1 (IF) and Pass 2 (ELSE)
    cpuDone: 0,
    gpuDone: 0,
    raceActive: true,
    raceWait: 0,
    preset: 1,
    focusMode: 'none', // none | race | warp | panel
    verticalMode: false,
    cleanMode: false,
    paused: false,
    t: 0,
  };

  const STORY_META = {
    1: {
      kicker: 'CHAPTER 01 · SERIAL LATENCY VS PARALLEL THROUGHPUT',
      headline: '3× Slower Cores — Yet 10× Faster Chip',
      sub: 'Watch 1 blazing 5.5 GHz CPU core race 32 lockstep 1.8 GHz GPU cores across 512 AI math ops.',
      v1: 'ONE "if" STATEMENT',
      v2: 'FREEZES HALF YOUR GPU',
    },
    2: {
      kicker: 'CHAPTER 02 · SIMT ARCHITECTURE (32 CORES · 1 CONDUCTOR)',
      headline: 'All 32 CUDA Cores Share One Instruction Decoder',
      sub: 'No heavy branch predictors — as long as all 32 lanes run the same math, efficiency hits 100%.',
      v1: '32 CORES · 1 CONDUCTOR',
      v2: '100% LOCKSTEP SPEED',
    },
    3: {
      kicker: 'CHAPTER 03 · WARP DIVERGENCE (HARDWARE MASKING)',
      headline: 'One if / else Freezes Half Your GPU on Every Clock',
      sub: 'Pass 1 masks 16 ELSE cores idle; Pass 2 flips the mask. 2 clock cycles for 1 step = 50% speed.',
      v1: 'ONE if / else HIT',
      v2: '50% CORES FROZEN',
    },
    4: {
      kicker: 'CHAPTER 04 · THE 4-WAY BRANCHING CLIFF',
      headline: '4 Branches Freeze 75% of Cores — Now the CPU Wins',
      sub: 'Only 8 of 32 GPU cores work per pass while the 5.5 GHz CPU branch predictor overtakes it.',
      v1: '4-WAY BRANCH HIT',
      v2: '75% GPU DEAD IDLE',
    },
    5: {
      kicker: 'CHAPTER 05 · BRANCHLESS MATH & WARP COHERENCE FIX',
      headline: 'Remove the Branch — All 32 Cores Snap Back to 100%',
      sub: 'Replace if/else with branchless ReLU = max(0, x) or sort inputs to eliminate masks completely.',
      v1: 'BRANCHLESS FIX',
      v2: 'SNAPS BACK TO 100%',
    },
  };

  const el = {
    storyKicker: document.getElementById('storyKicker'),
    storyHeadline: document.getElementById('storyHeadline'),
    storySub: document.getElementById('storySub'),
    warpPill: document.getElementById('warpPill'),
    passBadge: document.getElementById('passBadge'),
    raceVerdict: document.getElementById('raceVerdict'),
    cpuBox: document.getElementById('cpuBox'),
    gpuBox: document.getElementById('gpuBox'),
    cpuStat: document.getElementById('cpuStat'),
    gpuStat: document.getElementById('gpuStat'),
    panelTag: document.getElementById('panelTag'),
    effBox: document.getElementById('effBox'),
    effSub: document.getElementById('effSub'),
    effNum: document.getElementById('effNum'),
    utilSummary: document.getElementById('utilSummary'),
    uActive: document.getElementById('uActive'),
    uFrozen: document.getElementById('uFrozen'),
    codePassTag: document.getElementById('codePassTag'),
    codeBody: document.getElementById('codeBody'),
    mPasses: document.getElementById('mPasses'),
    warpCanvas: document.getElementById('warpCanvas'),
    cpuRaceCanvas: document.getElementById('cpuRaceCanvas'),
    gpuRaceCanvas: document.getElementById('gpuRaceCanvas'),
    warpCanvasVert: document.getElementById('warpCanvasVertical'),
    presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
    modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
    btnRace: document.getElementById('btnRace'),
    btnFocus: document.getElementById('btnFocus'),
    btnVertical: document.getElementById('btnVertical'),
    btnClean: document.getElementById('btnClean'),
    // Vertical
    vTitle1: document.getElementById('vTitle1'),
    vTitle2: document.getElementById('vTitle2'),
    vHeroCard: document.getElementById('vHeroCard'),
    vModeBadge: document.getElementById('vModeBadge'),
    vPassBadge: document.getElementById('vPassBadge'),
    vActive: document.getElementById('vActive'),
    vFrozen: document.getElementById('vFrozen'),
    vCodeVal: document.getElementById('vCodeVal'),
    vEffCard: document.getElementById('vEffCard'),
    vEffPct: document.getElementById('vEffPct'),
  };

  function resizeCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: rect.width, h: rect.height };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function setMode(modeId, resetRace = true) {
    state.mode = modeId;
    state.lanePaths = Engine.buildLanePaths(modeId);
    state.activePass = 0;
    state.passTimer = 0;
    if (resetRace) {
      state.cpuDone = 0;
      state.gpuDone = 0;
      state.raceActive = true;
      state.raceWait = 0;
    }
    el.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === modeId));
    if (modeId === 'ifelse' || modeId === 'branch4') Sfx.playFreeze();
    else Sfx.playLockstep();
  }

  function applyStoryMeta(presetNum) {
    state.preset = presetNum;
    const m = STORY_META[presetNum] || STORY_META[1];
    el.storyKicker.textContent = m.kicker;
    el.storyHeadline.textContent = m.headline;
    el.storySub.textContent = m.sub;
    el.vTitle1.textContent = m.v1;
    el.vTitle2.textContent = m.v2;
    el.presetBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.preset) === presetNum));
  }

  function runPreset(num) {
    applyStoryMeta(num);
    if (num === 1) { setFocus('race'); setMode('matrix', true); }
    else if (num === 2) { setFocus('warp'); setMode('matrix', true); }
    else if (num === 3) { setFocus('warp'); setMode('ifelse', true); }
    else if (num === 4) { setFocus('none'); setMode('branch4', true); }
    else if (num === 5) { setFocus('none'); setMode('branchless', true); }
  }

  const FOCUS_ORDER = ['none', 'race', 'warp', 'panel'];
  const FOCUS_LABELS = { none: 'F1 Overview', race: 'F2 Race', warp: 'F3 Warp', panel: 'F4 Telemetry' };

  function setFocus(mode) {
    state.focusMode = mode;
    document.body.classList.remove('focus-race', 'focus-warp', 'focus-panel');
    if (mode !== 'none') document.body.classList.add(`focus-${mode}`);
    el.btnFocus.textContent = FOCUS_LABELS[mode] || 'F1 Overview';
  }

  function setVertical(on) {
    state.verticalMode = Boolean(on);
    document.body.classList.toggle('vertical-mode', state.verticalMode);
    el.btnVertical.classList.toggle('active', state.verticalMode);
  }

  function setClean(on) {
    state.cleanMode = Boolean(on);
    document.body.classList.toggle('clean-mode', state.cleanMode);
    el.btnClean.classList.toggle('active', state.cleanMode);
  }

  function renderKernelCode(w) {
    const p = w.currentBranch;
    if (w.modeId === 'matrix') {
      el.codeBody.innerHTML =
        `<div class="code-line">// Uniform AI Matrix FMA</div>` +
        `<div class="code-line hl-ok">y[i] = a[i] * x[i] + b[i];</div>` +
        `<div class="code-line" style="color:#64748b;">// All 32 cores active!</div>`;
      el.codePassTag.textContent = 'PASS 1 / 1';
      el.codePassTag.style.color = '#34d399';
    } else if (w.modeId === 'ifelse') {
      el.codeBody.innerHTML =
        `<div class="code-line ${p === 0 ? 'hl-warn' : ''}">if (x[i] &gt; 0)  pathA();  ${p === 0 ? '◀ 16 RUN' : ''}</div>` +
        `<div class="code-line ${p === 1 ? 'hl-warn' : ''}">else           pathB();  ${p === 1 ? '◀ 16 RUN' : ''}</div>` +
        `<div class="code-line" style="color:#f87171;">// Other 16 cores MASKED IDLE!</div>`;
      el.codePassTag.textContent = `PASS ${w.currentPass} / 2`;
      el.codePassTag.style.color = '#fbbf24';
    } else if (w.modeId === 'branch4') {
      el.codeBody.innerHTML =
        `<div class="code-line ${p === 0 ? 'hl-fail' : ''}">case 0: heavyA(); ${p === 0 ? '◀ 8 RUN (24 FROZEN)' : ''}</div>` +
        `<div class="code-line ${p === 1 ? 'hl-fail' : ''}">case 1: heavyB(); ${p === 1 ? '◀ 8 RUN (24 FROZEN)' : ''}</div>` +
        `<div class="code-line ${p === 2 ? 'hl-fail' : ''}">case 2: heavyC(); ${p === 2 ? '◀ 8 RUN (24 FROZEN)' : ''}</div>` +
        `<div class="code-line ${p === 3 ? 'hl-fail' : ''}">case 3: heavyD(); ${p === 3 ? '◀ 8 RUN (24 FROZEN)' : ''}</div>`;
      el.codePassTag.textContent = `PASS ${w.currentPass} / 4`;
      el.codePassTag.style.color = '#f87171';
    } else {
      el.codeBody.innerHTML =
        `<div class="code-line">// Branchless ReLU · Zero Masks</div>` +
        `<div class="code-line hl-ok">y[i] = max(0.0f, x[i]);</div>` +
        `<div class="code-line" style="color:#34d399;">// 32/32 Lockstep Reclaimed!</div>`;
      el.codePassTag.textContent = 'PASS 1 / 1';
      el.codePassTag.style.color = '#34d399';
    }
  }

  function updateDOM(w) {
    el.warpPill.textContent = `WARP: ${w.activeCount} / 32 ACTIVE`;
    el.warpPill.className = `warp-pill ${w.status}`;

    el.passBadge.textContent = w.passLabel;
    el.passBadge.className = `pass-badge ${w.status}`;

    el.raceVerdict.textContent = w.cfg.speedupText;
    el.raceVerdict.className = `pass-badge ${w.status}`;

    el.cpuBox.className = `racer-box ${w.cfg.winner === 'cpu' ? 'cpu-winner' : ''}`;
    el.gpuBox.className = `racer-box ${w.cfg.winner === 'gpu' ? 'winner' : ''}`;
    el.cpuStat.textContent = `${Math.floor(state.cpuDone)} / 512`;
    el.gpuStat.textContent = `${Math.floor(state.gpuDone)} / 512`;

    el.panelTag.textContent = w.status === 'ok' ? 'LOCKSTEP' : (w.status === 'warn' ? 'DIVERGED' : 'STALLED');
    el.panelTag.className = `pass-badge ${w.status}`;

    el.effBox.className = `eff-box ${w.status}`;
    el.effNum.textContent = `${w.efficiencyPct}%`;
    el.effSub.textContent = `${w.numPasses} pass${w.numPasses > 1 ? 'es' : ''} per step · ${w.frozenCount} cores frozen`;

    const actPct = (w.activeCount / 32) * 100;
    const frzPct = 100 - actPct;
    el.utilSummary.textContent = `${w.activeCount} Active · ${w.frozenCount} Frozen`;
    el.uActive.style.width = `${actPct}%`;
    el.uActive.textContent = actPct >= 25 ? `${w.activeCount} RUN (${Math.round(actPct)}%)` : '';
    el.uFrozen.style.width = `${frzPct}%`;
    el.uFrozen.textContent = frzPct >= 25 ? `${w.frozenCount} FROZEN (${Math.round(frzPct)}%)` : '';

    el.mPasses.textContent = w.numPasses === 1 ? '1× (Optimal)' : `${w.numPasses}× Serialized`;
    renderKernelCode(w);

    // Vertical sync
    el.vHeroCard.className = `v-hero-card ${w.status}`;
    el.vTitle2.className = `v-title-2 ${w.status}`;
    el.vModeBadge.textContent = '32 CUDA CORES · 1 CONDUCTOR';
    el.vPassBadge.textContent = `PASS ${w.currentPass} / ${w.numPasses}`;

    el.vActive.style.width = `${actPct}%`;
    el.vActive.textContent = actPct >= 24 ? `${w.activeCount} RUN` : '';
    el.vFrozen.style.width = `${frzPct}%`;
    el.vFrozen.textContent = frzPct >= 24 ? `${w.frozenCount} FROZEN` : '';

    if (w.modeId === 'matrix') {
      el.vCodeVal.textContent = 'FMA: 32/32 RUN';
      el.vCodeVal.className = 'v-code-val';
    } else if (w.modeId === 'ifelse') {
      el.vCodeVal.textContent = w.currentBranch === 0 ? 'IF: 16 RUN · 16 FROZEN' : 'ELSE: 16 RUN · 16 FROZEN';
      el.vCodeVal.className = 'v-code-val warn';
    } else if (w.modeId === 'branch4') {
      el.vCodeVal.textContent = `CASE ${w.currentBranch}: 8 RUN · 24 FROZEN`;
      el.vCodeVal.className = 'v-code-val fail';
    } else {
      el.vCodeVal.textContent = 'max(0, x): 32/32 RUN';
      el.vCodeVal.className = 'v-code-val';
    }
    el.vEffCard.className = `v-eff-card ${w.status}`;
    el.vEffPct.textContent = `${w.efficiencyPct}%`;
  }

  /**
   * Draw the 32-Core SIMT Warp Microscope:
   *   1 Shared Conductor (PC) at top broadcasting beams down to 32 CUDA Core tiles.
   *   16:9 uses 2 rows x 16 cores; 9:16 uses 4 rows x 8 giant crisp cores!
   */
  function drawWarpMicroscope(canvas, w, isVertical) {
    const info = resizeCanvas(canvas);
    if (!info) return;
    const { ctx, w: cw, h: ch } = info;
    ctx.clearRect(0, 0, cw, ch);

    const cols = isVertical ? 8 : 16;
    const rows = isVertical ? 4 : 2;
    const padX = isVertical ? (cw > 700 ? 28 : 14) : 26;
    const topCondY = isVertical ? (cw > 700 ? 48 : 24) : 34;
    const condW = isVertical ? (cw > 700 ? 520 : 260) : 360;
    const condH = isVertical ? (cw > 700 ? 52 : 26) : 34;

    const gridTop = isVertical ? (cw > 700 ? 155 : 80) : 112;
    const gridBot = ch - (isVertical ? (cw > 700 ? 28 : 14) : 22);
    const gapX = isVertical ? (cw > 700 ? 14 : 7) : 9;
    const gapY = isVertical ? (cw > 700 ? 16 : 8) : 14;

    const tileW = (cw - padX * 2 - gapX * (cols - 1)) / cols;
    const tileH = (gridBot - gridTop - gapY * (rows - 1)) / rows;

    const condCenterX = cw / 2;
    const condBottomY = topCondY + condH / 2;

    // 1) Draw instruction broadcast beams from 1 Conductor -> all 32 cores
    for (let i = 0; i < 32; i++) {
      const lane = w.lanes[i];
      const r = Math.floor(i / cols);
      const c = i % cols;
      const tx = padX + c * (tileW + gapX) + tileW / 2;
      const ty = gridTop + r * (tileH + gapY);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(condCenterX, condBottomY);
      const midY = condBottomY + (ty - condBottomY) * 0.48;
      ctx.bezierCurveTo(condCenterX, midY, tx, midY, tx, ty);

      if (lane.active) {
        ctx.strokeStyle = 'rgba(4, 120, 87, 0.72)';
        ctx.lineWidth = isVertical ? (cw > 700 ? 3.5 : 2) : 2.2;
      } else {
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.25)';
        ctx.lineWidth = isVertical ? (cw > 700 ? 2 : 1) : 1.2;
      }
      ctx.stroke();
      ctx.restore();

      // Animated pulse dot sliding down active instruction beams
      if (lane.active && r === 0) {
        const u = (state.t * 1.35 + c * 0.04) % 1;
        const inv = 1 - u;
        const px = inv * inv * inv * condCenterX + 3 * inv * inv * u * condCenterX + 3 * inv * u * u * tx + u * u * u * tx;
        const py = inv * inv * inv * condBottomY + 3 * inv * inv * u * midY + 3 * inv * u * u * midY + u * u * u * ty;
        ctx.beginPath();
        ctx.arc(px, py, isVertical ? (cw > 700 ? 5.5 : 3) : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#047857';
        ctx.fill();
      }
    }

    // 2) Draw 1 Shared Instruction Decoder (Conductor) Pill
    roundRect(ctx, condCenterX - condW / 2, topCondY - condH / 2, condW, condH, 999);
    ctx.fillStyle = '#111315';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${isVertical ? (cw > 700 ? 22 : 11) : 12.5}px "JetBrains Mono", Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1 SHARED DECODER · WARP PC', condCenterX, topCondY + 1);

    // 3) Draw all 32 CUDA Core Tiles
    const pulse = 0.5 + 0.5 * Math.sin(state.t * 8);
    for (let i = 0; i < 32; i++) {
      const lane = w.lanes[i];
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = padX + c * (tileW + gapX);
      const y = gridTop + r * (tileH + gapY);

      roundRect(ctx, x, y, tileW, tileH, isVertical ? (cw > 700 ? 14 : 7) : 9);
      if (lane.active) {
        ctx.fillStyle = `rgba(4, 120, 87, ${(0.88 + 0.12 * pulse).toFixed(2)})`;
        ctx.fill();
        ctx.strokeStyle = '#065f46';
        ctx.lineWidth = isVertical ? (cw > 700 ? 3 : 1.5) : 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#f3f1ec';
        ctx.fill();
        // Diagonal crimson freeze hatch inside frozen core!
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.28)';
        ctx.lineWidth = isVertical ? (cw > 700 ? 5 : 2.5) : 3;
        for (let d = -tileH; d < tileW + tileH; d += (isVertical && cw > 700 ? 18 : 10)) {
          ctx.beginPath();
          ctx.moveTo(x + d, y);
          ctx.lineTo(x + d - tileH, y + tileH);
          ctx.stroke();
        }
        ctx.restore();
        roundRect(ctx, x, y, tileW, tileH, isVertical ? (cw > 700 ? 14 : 7) : 9);
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = isVertical ? (cw > 700 ? 3 : 1.5) : 1.8;
        ctx.stroke();
      }

      // Core label + status text
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const idFont = isVertical ? (cw > 700 ? 20 : 10) : 11;
      const stFont = isVertical ? (cw > 700 ? 16 : 8) : 9.5;
      ctx.fillStyle = lane.active ? '#ffffff' : '#991b1b';
      ctx.font = `900 ${idFont}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillText(`C${i}`, x + tileW / 2, y + tileH * 0.36);

      ctx.font = `800 ${stFont}px "JetBrains Mono", Consolas, monospace`;
      ctx.fillStyle = lane.active ? '#d1fae5' : '#b91c1c';
      ctx.fillText(lane.active ? 'RUN' : 'IDLE', x + tileW / 2, y + tileH * 0.70);
    }
  }

  /**
   * Draw miniature 512-cell (16x32) live race grids for CPU vs GPU
   */
  function drawRaceGrid(canvas, doneCount, accentColor, isGpu, w) {
    const info = resizeCanvas(canvas);
    if (!info) return;
    const { ctx, w: cw, h: ch } = info;
    ctx.clearRect(0, 0, cw, ch);

    const cols = 32;
    const rows = 16;
    const gap = 2;
    const cellW = (cw - gap * (cols - 1)) / cols;
    const cellH = (ch - gap * (rows - 1)) / rows;
    const doneInt = Math.min(512, Math.floor(doneCount));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = c * (cellW + gap);
        const y = r * (cellH + gap);

        if (idx < doneInt) {
          ctx.fillStyle = accentColor;
        } else if (isGpu && idx < doneInt + 32 && doneInt < 512) {
          // Highlight the active 32-wide frontier wave (active green vs masked red!)
          const lane = w.lanes[c];
          ctx.fillStyle = lane.active ? '#10b981' : '#fca5a5';
        } else if (!isGpu && idx === doneInt && doneInt < 512) {
          ctx.fillStyle = '#ef4444';
        } else {
          ctx.fillStyle = '#e7e4dc';
        }
        ctx.fillRect(x, y, cellW, cellH);
      }
    }
  }

  // Click any CUDA core on canvas to toggle its branch path live!
  el.warpCanvas.addEventListener('click', (e) => {
    const rect = el.warpCanvas.getBoundingClientRect();
    const padX = 26;
    const gridTop = 112;
    const gridBot = rect.height - 22;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    if (mx < padX || mx > rect.width - padX || my < gridTop || my > gridBot) return;
    const col = Math.min(15, Math.max(0, Math.floor(((mx - padX) / (rect.width - padX * 2)) * 16)));
    const row = my > (gridTop + gridBot) / 2 ? 1 : 0;
    const idx = row * 16 + col;
    state.lanePaths[idx] = state.lanePaths[idx] === 0 ? 1 : 0;
    if (state.mode === 'matrix' || state.mode === 'branchless') state.mode = 'ifelse';
    Sfx.playClick(640);
  });

  // UI Event bindings
  el.presetBtns.forEach((b) => b.addEventListener('click', () => runPreset(Number(b.dataset.preset))));
  el.modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode, true)));
  el.btnRace.addEventListener('click', () => { state.cpuDone = 0; state.gpuDone = 0; state.raceActive = true; Sfx.playClick(720); });
  el.btnFocus.addEventListener('click', () => {
    const idx = (FOCUS_ORDER.indexOf(state.focusMode) + 1) % FOCUS_ORDER.length;
    setFocus(FOCUS_ORDER[idx]);
  });
  el.btnVertical.addEventListener('click', () => setVertical(!state.verticalMode));
  el.btnClean.addEventListener('click', () => setClean(!state.cleanMode));

  window.addEventListener('keydown', (e) => {
    if (e.key >= '1' && e.key <= '5') runPreset(Number(e.key));
    else if (e.key === 'r' || e.key === 'R') setClean(!state.cleanMode);
    else if (e.key === 'v' || e.key === 'V') setVertical(!state.verticalMode);
    else if (e.key === ' ') { e.preventDefault(); state.paused = !state.paused; }
    else if (e.key === 'F1') { e.preventDefault(); setFocus('none'); }
    else if (e.key === 'F2') { e.preventDefault(); setFocus('race'); }
    else if (e.key === 'F3') { e.preventDefault(); setFocus('warp'); }
    else if (e.key === 'F4') { e.preventDefault(); setFocus('panel'); }
  });

  const qs = new URLSearchParams(window.location.search);
  if (qs.get('vertical') === '1') setVertical(true);
  if (qs.get('clean') === '1') setClean(true);

  window.WarpLabDirector = {
    setState(patch) {
      if (typeof patch.preset === 'number') applyStoryMeta(patch.preset);
      if (typeof patch.mode === 'string') setMode(patch.mode, patch.resetRace !== false);
      if (typeof patch.focus === 'string') setFocus(patch.focus);
      if (typeof patch.vertical === 'boolean') setVertical(patch.vertical);
      if (typeof patch.clean === 'boolean') setClean(patch.clean);
      if (typeof patch.activePass === 'number') state.activePass = patch.activePass;
      if (typeof patch.vTitle1 === 'string') el.vTitle1.textContent = patch.vTitle1;
      if (typeof patch.vTitle2 === 'string') el.vTitle2.textContent = patch.vTitle2;
    },
    runPreset,
    setMode,
    setFocus,
  };

  let lastTs = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    if (!state.paused) {
      state.t += dt;
      const cfg = Engine.MODES[state.mode] || Engine.MODES.matrix;

      // Cycle SIMT pass masks cleanly so viewer sees Pass 1 <-> Pass 2 hardware flipping!
      state.passTimer += dt;
      if (state.passTimer >= state.passInterval) {
        state.passTimer = 0;
        state.activePass = (state.activePass + 1) % 4;
      }

      // Advance live 512-op head-to-head race & auto-loop after short finish hold
      if (state.raceActive) {
        state.cpuDone = Math.min(512, state.cpuDone + cfg.cpuRate * dt);
        state.gpuDone = Math.min(512, state.gpuDone + cfg.gpuRate * dt);
        if (state.cpuDone >= 512 && state.gpuDone >= 512) {
          state.raceActive = false;
          state.raceWait = 1.6;
        }
      } else {
        state.raceWait -= dt;
        if (state.raceWait <= 0) {
          state.cpuDone = 0;
          state.gpuDone = 0;
          state.raceActive = true;
        }
      }
    }

    const w = Engine.evaluateWarp(state.mode, state.lanePaths, state.activePass);
    updateDOM(w);

    if (!state.verticalMode) {
      drawWarpMicroscope(el.warpCanvas, w, false);
      drawRaceGrid(el.cpuRaceCanvas, state.cpuDone, '#2563eb', false, w);
      const gpuCol = w.status === 'ok' ? '#047857' : (w.status === 'warn' ? '#d97706' : '#dc2626');
      drawRaceGrid(el.gpuRaceCanvas, state.gpuDone, gpuCol, true, w);
    } else {
      drawWarpMicroscope(el.warpCanvasVert, w, true);
    }

    requestAnimationFrame(frame);
  }

  applyStoryMeta(1);
  requestAnimationFrame(frame);
})();
