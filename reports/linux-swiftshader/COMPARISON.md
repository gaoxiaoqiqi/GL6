# GL6 0.1.0 on Linux with software rendering, compared with the Apple M4 report

Measured 2026-12-15. Raw JSON for every group is in `raw/`; `performance.md` and `summary.json` are the repo's own report generator (`bench/report.mjs --draft`) run over this data, so every table there has the same layout as `docs/performance.md`.

## Environment

| | Apple M4 report (`docs/performance.md`) | This run |
| --- | --- | --- |
| Machine | Apple M4, 16 GiB, macOS | 4 vCPU Intel Xeon @ 2.30 GHz, 15 GiB, Linux 6.18 (cloud container, no GPU) |
| Browser | Chrome 158.0.8127.109, headless | Chrome for Testing 158.0.8127.88, headless |
| WebGL backend | ANGLE Metal on the M4 GPU, max texture 16384 | ANGLE Vulkan on **SwiftShader** (CPU rasteriser), max texture 8192 |
| Library build | `dist/gl6.min.js` SHA-256 `822cc052…3b072d` | identical hash |
| Viewport / data | 1920 × 1080, DPR 1, seed 732451 | identical |

SwiftShader is the worst case a real user can hit: it is what Chrome falls back to in VMs, remote desktops, CI and on blocklisted GPU drivers. It is not a stand-in for a mid-range Intel/AMD/NVIDIA GPU; that still needs a separate run.

## What was run

- Functional tests, all passing: `test:unit` 76/76, `test:browser` 39/39 at DPR 1 and 39/39 at DPR 2, `test:examples` 12/12, `test:compat` (99 methods, 107 names, the same 1 known difference), `test:docs` (17 snippets, 5 samples). Logs are in this folder.
- Benchmarks: 19 of the 24 suite groups (`GL GL-D small-BC small-D A phases viewport feedback layouts lifecycle presentation adaptive adaptive-D capacity chrome-2 BC D warm-BC warm-D`).
- Not run: `B-webgl`, `C-webgl`, `D-webgl` (G6 WebGL on large graphs took up to 4.7 hours each on the M4), and `firefox-1`, `webkit-2` (those browsers cannot be downloaded in this environment).
- Two groups were flagged by the suite: `presentation` (its own sample-count assertion failed, see below) and `warm-D` (the G6 Canvas half hit the sample timeout; the GL6 half completed).

## Verdict

**Holds everywhere:** correctness, CPU-side cost, memory, upload sizes, layout quality and resource cleanup. These numbers do not depend on the GPU and came out the same or within the CPU speed difference.

**Does not hold without a GPU:** every frame-rate claim. On the M4 GL6 sits at the 16.7 ms vsync cap, which hides how much GPU work it actually does. Under software rendering the frame interval is 4 to 55 times longer, and against G6 Canvas (which rasterises on the CPU anyway) GL6 is only ahead in the node-move and update cases, not in pan/zoom.

## Side by side

Frame interval P95 (ms), DPR 1. D rows are commit-to-next-frame P95. M4 values from `docs/performance.md`.

| Case | GL6 M4 | GL6 Linux | G6 Canvas M4 | G6 Canvas Linux | G6 WebGL M4 | G6 WebGL Linux |
| --- | --- | --- | --- | --- | --- | --- |
| A (1k nodes, pan/zoom) | 16.7 | 166.7 | 33.4 | 116.6 | 116.7 | 350.0 |
| B1 (1k, pan/zoom) | 16.7 | 116.7 | 33.4 | 100.0 | 100.1 | 400.0 |
| C1 (1k, move hub) | 16.7 | 66.7 | 50.0 | 116.8 | 2,066.5 | 4,549.7 |
| D1 (1k, updates) | 18.2 | 66.5 | 45.6 | 136.5 | 158.7 | 6,600.6 |
| B (10k, pan/zoom, 5 pages) | 16.7 | 916.6 | 266.6 | 683.3 | not run | not run |
| C (20k, move hub, 5 pages) | 16.7 | 816.6 | 999.9 | 2,100.0 | not run | not run |
| D (10k, updates, 5 pages) | 17.5 | 364.0 | 313.6 | 761.6 | not run | not run |
| E (100k, pan/zoom) | 150.0 | 4,566.5 | — | — | — | — |

D batches completed per 60 s window (target 600): GL6 600 → 177, G6 Canvas 212 → 96. D1 (1k) GL6 still completes 600/600.

First paint (ms): GL6 A 45 → 264, B 115 → 688, C 192 → 1,126, E 1,034 → 3,832. G6 Canvas B 3,153 → 5,742. G6 WebGL A 18,463 → 42,333. GL6 stays 3 to 9 times faster to first paint than G6 Canvas (about 9 to 28 times on the M4).

JS heap (MiB): GL6 A 8 → 7, B 24 → 34, C 42 → 42, E 199 → 254; G6 Canvas B 549 → 494, C 1,378 → 1,661. Same order of magnitude, GL6 still 12 to 40 times smaller.

## What holds

- **Rendering correctness.** The first-frame pixel check finds the same counts as on the M4 (A 1,000/1,000 nodes, 200/200 labels, 100/100 icons; B 9,980 vs 9,979 node centres, the difference being label overlap; C 20,000/20,000). All 78 library browser scenes pass at DPR 1 and 2 on SwiftShader.
- **CPU cost per draw** (`phases`): total main-thread draw P95 0.2 ms for A, B and E, 0.7 ms for D, 7.7 ms for C (M4 0.1–0.4 ms; C's scene step is CPU-bound and the Xeon is slower). Draw calls (3–4) and bytes uploaded per change (0, 96, 6,400) are identical. Batch API time for D stays around 1–2 ms P95. GL6's own work is not the bottleneck on either machine.
- **Hit testing and input.** Hover first RAF 17.2 ms (M4 19.8), last-draw CPU P95 4.3 ms (M4 3.8), 0 errors in 500 hovers. The real-mouse drag in C leaves 0 wrong edge endpoints.
- **Memory and GPU buffers.** Buffer and texture totals for the capacity series are byte-identical (12.01 / 20.03 / 28.04 / 36.06 MiB).
- **Layouts.** All 19 layouts give the same displacement and 0 overlaps as on the M4; times are 1.4 to 4 times longer (radial 131 → 228 ms, combo-combined 23 → 92 ms, everything else under 130 ms). 0 main-thread long tasks.
- **Lifecycle.** 0 leaked WebGL objects, workers, observers or listeners over 20 rounds, the same heap delta (0.50 MiB) as the M4.
- **Camera API.** `setViewport` gives the same pixels as `zoomTo + translateTo` (10/10 identical PNG pairs), and halves frame time here (B 716.6 → 366.7 ms, E 4,683 → 2,300 ms) because it is one draw instead of two. On the M4 this was invisible for B because both hit the vsync cap.

## What differs

1. **Frame rate is GPU-bound, not library-bound.** Frame time grows with pixels (A 167 → 567 ms, B 700 → 2,167 ms at DPR 2) and with element count (capacity series 25k → 100k: 1,367 → 2,333 → 3,550 → 4,567 ms, roughly linear). With CPU work under 1 ms per draw, this is rasterisation time in SwiftShader.
2. **GL6 loses the pan/zoom comparison to G6 Canvas without a GPU.** A 166.7 vs 116.6 ms, B1 116.7 vs 100.0, B 916.6 vs 683.3. Canvas 2D uses Skia's CPU rasteriser, which is better at this than emulated WebGL. GL6 still wins where scene data changes: C 816.6 vs 2,100.0 (2.6×), C1 66.7 vs 116.8, D 364 vs 762 (2.1×) with 177 vs 96 batches done, D1 66.5 vs 136.5.
3. **The headline "93.7% / 98.4% lower than G6" does not carry over.** On this host GL6's B frame P95 is 8% (same page) to 34% (five pages) higher than G6 Canvas, and its C frame P95 is 56–61% lower.
4. **Navigation preview matters much more.** With `optimize-viewport-transform` + `auto-adapt-label`, B drops from 916.6 to 50.1 ms and A from 166.7 to 33.4 ms. E only drops to 2,466.6 ms because 100k nodes are still drawn. On a weak or software GPU this mode is the difference between usable and not.
5. **Feedback latency budgets fail.** Hover-to-colour screenshot P95 466 ms (budget 50), 29% of hovers had no matched frame. 5 of 16 design budgets pass here (16 of 16 on the M4); the 5 are B first hit, C endpoint errors, D extra layouts, F leaks, and the D latency check discussed below.

## Problems found in the benchmark itself

- **D latency budget passes on 6% of the data.** In `presentation`, the continuous-update trace only matched 37 of 600 inputs, because a new batch is submitted every 100 ms but a frame takes ~360 ms. The budget check "D batch write to colour change P95" still reports **pass at 6.57 ms**, computed from those 37 samples, while the separate unmatched-ratio check fails at 93.8%. The latency check should refuse to pass when the match ratio is below its threshold. The isolated-batch trace (one batch at a time) gives the real figure: 401 ms P95, 60/60 matched.
- **The suite ignores `BROWSER`.** `bench/suite.mjs` sets `BROWSER: 'chrome'` before applying each group's config, and `bench/viewport.mjs` launches `'chrome'` directly, so the suite needs Google Chrome installed at the system path and cannot be pointed at Playwright's Chromium. I worked around it by linking Chrome for Testing 158 to `/opt/google/chrome/chrome`.
- **Fixed timeouts assume a fast GPU.** `warm-D` for G6 Canvas (5 × 60 s windows plus traces on one page) exceeded `TIMEOUT` + windows, and the first suite run reached a 2-hour process limit at `capacity`. Neither is a library bug, but slow hosts need a longer `TIMEOUT`.
- **16.7 ms on the M4 is the vsync cap.** Most M4 rows report exactly 16.7 ms, so they show "keeps up with 60 Hz", not how much headroom there is. An unthrottled run (for example `--disable-gpu-vsync --disable-frame-rate-limit`) would make the M4 numbers comparable across machines.

## Not covered yet

- A real non-Apple GPU (Intel/AMD integrated or NVIDIA) on Linux or Windows. That is the middle ground between these two runs and what most users will have.
- Firefox and WebKit on Linux.
- G6 WebGL on the 10k/20k graphs.

## Reproduce

```sh
npm ci && npm run build
# Chrome for Testing 158 at /opt/google/chrome/chrome (the suite always launches channel "chrome")
OUT=.temp/linux npm run bench:suite -- GL GL-D small-BC small-D A phases viewport feedback layouts lifecycle presentation adaptive adaptive-D capacity chrome-2 BC D warm-BC warm-D
REPORT_INPUT=.temp/linux REPORT_OUTPUT=.temp/linux-report node bench/report.mjs --draft
```

Total wall time on this host was about 3 hours, run serially.
