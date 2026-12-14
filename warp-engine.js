/**
 * VisualEngine Lab — Episode A2: CPU vs GPU & SIMT Warp Divergence Engine
 * -----------------------------------------------------------------------
 * Models:
 *   - 1 Fast Serial CPU Core (5.5 GHz, large branch predictor, 1 task/step)
 *   - 1 NVIDIA GPU Warp (32 CUDA Cores @ 1.8 GHz, 1 shared Instruction Decoder / PC)
 *   - 512-task grid (16 rows x 32 lanes) live head-to-head race
 *   - Exact SIMT pass-by-pass hardware execution masking:
 *       * matrix     : 1 pass  -> 32/32 active (100% Warp Efficiency, GPU 10.5x faster)
 *       * ifelse     : 2 passes -> 16/32 active (50% frozen on every clock)
 *       * branch4    : 4 passes -> 8/32 active  (75% frozen! CPU branch predictor wins!)
 *       * branchless : 1 pass  -> 32/32 active (ReLU max(0,x) / Warp-coherent fix -> 100%)
 *
 * Exposes window.WarpLabEngine (classic IIFE, zero CORS issues on file:// or HTTP).
 */
(() => {
  'use strict';

  const WARP_SIZE = 32;
  const TOTAL_TASKS = 512; // 16 rows x 32 lanes

  const MODES = {
    matrix: {
      id: 'matrix',
      label: 'Uniform AI Matrix (FMA)',
      code: 'y[i] = a[i] * x[i] + b[i];  // 0 branches',
      passes: 1,
      passLabels: ['ALL 32 LANES: FMA(a, x, b)'],
      cpuClockGHz: 5.5,
      gpuClockGHz: 1.8,
      // Effective tasks per simulated second for crystal-clear visual race
      cpuRate: 52,
      gpuRate: 546, // ~10.5x faster!
      speedupText: 'GPU 10.5× FASTER',
      winner: 'gpu',
      status: 'ok',
    },
    ifelse: {
      id: 'ifelse',
      label: '50/50 if / else Branch',
      code: 'if (x[i] > 0) pathA(); else pathB();',
      passes: 2,
      passLabels: ['PASS 1/2: IF (16 ACTIVE · 16 FROZEN)', 'PASS 2/2: ELSE (16 ACTIVE · 16 FROZEN)'],
      cpuClockGHz: 5.5,
      gpuClockGHz: 1.8,
      cpuRate: 50,
      gpuRate: 273, // cut exactly in half!
      speedupText: '50% CORES FROZEN',
      winner: 'warn',
      status: 'warn',
    },
    branch4: {
      id: 'branch4',
      label: '4-Way Nested Branch',
      code: 'switch (type[i] % 4) { case 0..3: ... }',
      passes: 4,
      passLabels: [
        'PASS 1/4: CASE 0 (8 ACTIVE · 24 FROZEN)',
        'PASS 2/4: CASE 1 (8 ACTIVE · 24 FROZEN)',
        'PASS 3/4: CASE 2 (8 ACTIVE · 24 FROZEN)',
        'PASS 4/4: CASE 3 (8 ACTIVE · 24 FROZEN)',
      ],
      cpuClockGHz: 5.5,
      gpuClockGHz: 1.8,
      // On messy divergent pointer/branch code, CPU OoO + branch predictor actually edges out a stalled warp!
      cpuRate: 118,
      gpuRate: 88,
      speedupText: '75% FROZEN · CPU WINS!',
      winner: 'cpu',
      status: 'fail',
    },
    branchless: {
      id: 'branchless',
      label: 'Branchless Fix (ReLU / Coherent)',
      code: 'y[i] = max(0.0f, x[i]);  // zero masks!',
      passes: 1,
      passLabels: ['ALL 32 LANES: BRANCHLESS LOCKSTEP'],
      cpuClockGHz: 5.5,
      gpuClockGHz: 1.8,
      cpuRate: 52,
      gpuRate: 546,
      speedupText: '100% RECLAIMED (4× RECOVERY)',
      winner: 'gpu',
      status: 'ok',
    },
  };

  /**
   * Generate branch lane assignments (0..passes-1) for all 32 CUDA cores.
   */
  function buildLanePaths(modeId) {
    const arr = new Array(WARP_SIZE).fill(0);
    if (modeId === 'ifelse') {
      // Interleaved visually striking pattern (alternating pairs so viewers immediately see half frozen!)
      for (let i = 0; i < WARP_SIZE; i++) {
        arr[i] = (Math.floor(i / 2) % 2 === 0) ? 0 : 1;
      }
    } else if (modeId === 'branch4') {
      for (let i = 0; i < WARP_SIZE; i++) {
        arr[i] = i % 4;
      }
    }
    return arr;
  }

  /**
   * Evaluate live Warp stats given lanePaths and activePassIndex.
   */
  function evaluateWarp(modeId, lanePaths, activePass) {
    const cfg = MODES[modeId] || MODES.matrix;
    const distinctPasses = Array.from(new Set(lanePaths)).sort((a, b) => a - b);
    const numPasses = Math.max(1, distinctPasses.length);
    const currentBranch = distinctPasses[activePass % numPasses];

    let activeCount = 0;
    const lanes = lanePaths.map((branch, idx) => {
      const isActive = (branch === currentBranch);
      if (isActive) activeCount++;
      return {
        index: idx,
        branch,
        active: isActive,
      };
    });

    const frozenCount = WARP_SIZE - activeCount;
    const efficiencyPct = Math.round((100 / numPasses));
    const currentPassActivePct = Math.round((activeCount / WARP_SIZE) * 100);

    let status = 'ok';
    if (numPasses >= 4 || efficiencyPct <= 30) status = 'fail';
    else if (numPasses >= 2 || efficiencyPct < 90) status = 'warn';

    const passLabel = cfg.passLabels[activePass % cfg.passLabels.length] ||
      `PASS ${(activePass % numPasses) + 1}/${numPasses} (${activeCount} ACTIVE · ${frozenCount} FROZEN)`;

    return {
      modeId,
      cfg,
      lanes,
      numPasses,
      currentPass: (activePass % numPasses) + 1,
      currentBranch,
      activeCount,
      frozenCount,
      efficiencyPct,
      currentPassActivePct,
      status,
      passLabel,
    };
  }

  window.WarpLabEngine = {
    WARP_SIZE,
    TOTAL_TASKS,
    MODES,
    buildLanePaths,
    evaluateWarp,
  };
})();
