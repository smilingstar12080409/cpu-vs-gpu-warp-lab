# CPU vs GPU & Warp Divergence Lab — Interactive SIMT Simulator

An interactive browser laboratory showing **why 32 slower GPU cores destroy a 5.5 GHz CPU on AI matrix math — and how a single `if / else` statement freezes half your GPU**.

Built for **VisualEngine Lab** (Episode A2: *CPU vs GPU: Why 1,000 Slow Cores Destroy 1 Fast Core — Until One "if" Statement*).

- **Live Interactive Demo**: https://smilingstar12080409.github.io/cpu-vs-gpu-warp-lab/

## What You Can Test Live
1. **512-Op Head-to-Head Race**: Watch 1 fast `5.5 GHz` CPU core race a 32-core `1.8 GHz` GPU Warp in lockstep (`10.5×` speedup).
2. **32-Core SIMT Microscope**: Inspect 32 CUDA cores sharing ONE Instruction Decoder (`PC`). Click any individual core tile to toggle its branch lane.
3. **Warp Divergence (`if / else` & 4-Way Branch)**: Trigger a 50/50 split (`50%` frozen, `2×` serialized passes) and a 4-way branch (`75%` frozen, `4×` passes — where the fast CPU branch predictor overtakes the GPU!).
4. **Branchless Fix (`ReLU = max(0, x)`)**: Eliminate divergence masks and snap all 32 cores straight back to `100%` emerald lockstep.

## Controls
- `1`–`5`: Story presets · `F1`–`F4`: Camera spotlights · `V`: Native 9:16 Shorts mode · `R`: Clean record mode · `Space`: Pause/resume.
