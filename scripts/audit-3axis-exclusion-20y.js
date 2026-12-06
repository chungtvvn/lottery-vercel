#!/usr/bin/env node
'use strict';

/**
 * KIỂM TOÁN KHOA HỌC NGHIÊM NGẶT: PHƯƠNG PHÁP LOẠI TRỪ 3 TRỤC (ĐẦU + ĐÍT + TỔNG) TRÊN 20 NĂM (2007–2026)
 * -------------------------------------------------------------------------------------------------------
 * Mục tiêu: Trả lời khách quan xem tín hiệu 3 trục (Đầu Gan + Đít Nóng/Vừa về + Tổng Nóng, z = +3.58)
 * có thực sự là quy luật thời gian bền vững hay chỉ là nhiễu / lỗi lập trình / chọn tham số quá khớp.
 *
 * 5 Cổng Kiểm Định Bắt Buộc:
 *   1. Kiểm tra rò rỉ (Strict PIT T <= D-1) & kiểm tra tính chính xác bộ đánh giá trên 200 chuỗi Ngẫu Nhiên Thuần (i.i.d. Uniform 00-99).
 *   2. Kiểm định Hoán Vị Thời Gian (Time-Order Permutation Test · 200 lần xáo trộn ngẫu nhiên thứ tự ngày của đúng 7.635 kỳ XSMB):
 *      - Tách bạch rõ: Lợi thế do THỨ TỰ THỜI GIAN (mean-reversion/đà nóng lạnh) vs Lệch biên tĩnh chữ số vs Ngẫu nhiên.
 *   3. Quét Vùng Bền Tham Số (Parameter Plateau Sweep):
 *      - Quét toàn bộ lưới EMA_fast ∈ {3,5,7,10,14,21} × EMA_slow ∈ {30,45,60,90,120} + tần suất cửa sổ W ∈ {7,10,14,20,30}.
 *   4. So sánh Giao Cứng 3 Trục (Loại Đầu ∪ Loại Đít ∪ Loại Tổng) vs Điểm Cộng Mềm 3 Trục (giữ cố định K) + thử mở rộng thêm Bộ 15 / Chạm / Parity.
 *   5. Bóc tách chi tiết từng năm trong suốt 20 năm (2007 -> 2026): tỷ lệ thắng, lift, ROI 1:84, ROI 1:99, MaxDD, chuỗi thua dài nhất.
 */

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

function erf(x) {
    const s = x >= 0 ? 1 : -1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(5)); }
function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
function pad2(n) { return String(n).padStart(2, '0'); }

function zNorm(arr) {
    const n = arr.length;
    let s = 0; for (let i = 0; i < n; i++) s += arr[i];
    const m = s / n;
    let v = 0; for (let i = 0; i < n; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / n) || 1;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = (arr[i] - m) / sd;
    return out;
}

function rankAsc(arr) {
    const idx = Array.from({ length: arr.length }, (_, i) => i);
    idx.sort((a, b) => (arr[a] - arr[b]) || (a - b));
    return idx;
}

function getBoIndex(n) {
    const a = Math.floor(n / 10) % 5, b = (n % 10) % 5;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return (lo * (9 - lo)) / 2 + (hi - lo);
}

// Deterministic Mulberry32 PRNG for reproducible permutation & Monte Carlo null tests
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffleInt32(src, rng) {
    const arr = new Int32Array(src);
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
}

/**
 * Fast pure 3-axis evaluator (no external Bayes v2 tracker, so we can run 200 permutations in <2 seconds!)
 * Evaluates pure temporal signals:
 *   - Head: exclude top eH with highest gap (gan)
 *   - Tail: exclude top eT with highest (zHotT - zGapT) (nóng/vừa về)
 *   - Sum : exclude top eS with highest (emaFastS - emaSlowS) (tổng nóng)
 *   - Soft3Axis: score(n) = -zGapH[h] + (zGapT[t] - zHotT[t]) - zHotS[s] (higher = KEEP)
 */
function evalPure3AxisFast(sp, startIdx, emaFast = 7, emaSlow = 60) {
    const N = sp.length;
    const aF = 2 / (emaFast + 1), aS = 2 / (emaSlow + 1);
    const lastH = new Int32Array(10).fill(-10);
    const lastT = new Int32Array(10).fill(-10);
    const lastS = new Int32Array(10).fill(-10);
    const emaFT = new Float64Array(10).fill(0.1), emaST = new Float64Array(10).fill(0.1);
    const emaFS = new Float64Array(10).fill(0.1), emaSS = new Float64Array(10).fill(0.1);

    const mk = () => ({ n: 0, skip0: 0, w: 0, exp: 0, vari: 0, st: 0, p84: 0, p99: 0 });
    const res = {
        H3_gan: mk(),
        T3_hotRec: mk(),
        S3_hot: mk(),
        S4_hot: mk(),
        S3_hotRec: mk(),
        Pure333: mk(),
        Pure773: mk(),
        Pure883: mk(),
        Soft3_K35: mk(),
        Soft3_K15: mk(),
        Soft3_K9: mk(),
        Soft3_K6: mk(),
        Soft3_K4: mk(),
        Soft3_K3: mk()
    };

    const rec = (m, K, win) => {
        if (K <= 0 || K > 81) { m.skip0++; return; }
        const p = K / 100;
        m.n++; m.exp += p; m.vari += p * (1 - p); m.st += K;
        if (win) { m.w++; m.p84 += 84; m.p99 += 99; }
    };

    const sc100 = new Float64Array(100);

    for (let i = 0; i < N; i++) {
        const x = sp[i];
        const h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10;

        if (i >= startIdx) {
            const gapH = new Float64Array(10), gapT = new Float64Array(10), gapS = new Float64Array(10);
            const hotT = new Float64Array(10), hotS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                gapS[d] = i - lastS[d];
                hotT[d] = emaFT[d] - emaST[d];
                hotS[d] = emaFS[d] - emaSS[d];
            }
            const zGapH = zNorm(gapH);
            const zGapT = zNorm(gapT);
            const zHotT = zNorm(hotT);
            const zGapS = zNorm(gapS);
            const zHotS = zNorm(hotS);

            // Higher keepScore = KEEP; lowest = EXCLUDE
            const keepH = new Float64Array(10);
            const keepT = new Float64Array(10);
            const keepS = new Float64Array(10);
            const keepSRec = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                keepH[d] = -zGapH[d];                  // exclude gan (high gap)
                keepT[d] = zGapT[d] - zHotT[d];        // exclude recent + hot
                keepS[d] = -zHotS[d];                  // exclude hot sum
                keepSRec[d] = 0.5 * zGapS[d] - zHotS[d];
            }

            const rH = rankAsc(keepH);
            const rT = rankAsc(keepT);
            const rS = rankAsc(keepS);
            const rSR = rankAsc(keepSRec);

            // Single axes
            rec(res.H3_gan, 70, !rH.slice(0, 3).includes(h));
            rec(res.T3_hotRec, 70, !rT.slice(0, 3).includes(t));
            rec(res.S3_hot, 70, !rS.slice(0, 3).includes(s));
            rec(res.S4_hot, 60, !rS.slice(0, 4).includes(s));
            rec(res.S3_hotRec, 70, !rSR.slice(0, 3).includes(s));

            // Hard 3-axis intersections
            const evalHard = (m, eH, eT, eS) => {
                const eh = new Set(rH.slice(0, eH));
                const et = new Set(rT.slice(0, eT));
                const es = new Set(rS.slice(0, eS));
                let K = 0;
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                    if (!eh.has(nh) && !et.has(nt) && !es.has(ns)) K++;
                }
                const win = !eh.has(h) && !et.has(t) && !es.has(s);
                rec(m, K, win);
            };
            evalHard(res.Pure333, 3, 3, 3);
            evalHard(res.Pure773, 7, 7, 3);
            evalHard(res.Pure883, 8, 8, 3);

            // Soft additive 3-axis score across all 100 numbers (higher = KEEP)
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                sc100[n] = keepH[nh] + keepT[nt] + keepS[ns];
            }
            const ord100 = Array.from({ length: 100 }, (_, k) => k);
            ord100.sort((a, b) => (sc100[b] - sc100[a]) || (a - b));
            const rankPos = new Int32Array(100);
            for (let p = 0; p < 100; p++) rankPos[ord100[p]] = p;
            const px = rankPos[x];
            rec(res.Soft3_K35, 35, px < 35);
            rec(res.Soft3_K15, 15, px < 15);
            rec(res.Soft3_K9, 9, px < 9);
            rec(res.Soft3_K6, 6, px < 6);
            rec(res.Soft3_K4, 4, px < 4);
            rec(res.Soft3_K3, 3, px < 3);
        }

        // Strict PIT state update AFTER scoring day i
        lastH[h] = i; lastT[t] = i; lastS[s] = i;
        for (let d = 0; d < 10; d++) {
            const it = d === t ? 1 : 0;
            const is = d === s ? 1 : 0;
            emaFT[d] = (1 - aF) * emaFT[d] + aF * it;
            emaST[d] = (1 - aS) * emaST[d] + aS * it;
            emaFS[d] = (1 - aF) * emaFS[d] + aF * is;
            emaSS[d] = (1 - aS) * emaSS[d] + aS * is;
        }
    }

    const out = {};
    for (const [k, m] of Object.entries(res)) {
        const z = m.vari > 0 ? (m.w - m.exp) / Math.sqrt(m.vari) : 0;
        const rate = m.n ? (m.w / m.n) * 100 : 0;
        const expRate = m.n ? (m.exp / m.n) * 100 : 0;
        const roi84 = m.st ? ((m.p84 - m.st) / m.st) * 100 : 0;
        const roi99 = m.st ? ((m.p99 - m.st) / m.st) * 100 : 0;
        out[k] = { ...m, z, p: pFromZ(z), rate, expRate, lift: rate - expRate, avgK: m.n ? m.st / m.n : 0, roi84, roi99 };
    }
    return out;
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = new Array(N);
    const sp = new Int32Array(N);
    let startIdx2007 = -1;
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        sp[i] = parseInt(String(raw[i].special).trim().slice(-2), 10);
        if (startIdx2007 < 0 && dates[i] >= '2007-01-01') startIdx2007 = i;
    }

    console.log(`=== CỔNG 1: KIỂM TRA DỮ LIỆU & CHẠY THỰC TẾ 20 NĂM (${dates[startIdx2007]} -> ${dates[N - 1]}, ${N - startIdx2007} kỳ) ===`);
    // Also check marginal distribution of H, T, S across the full 21 years (chi-square goodness of fit!)
    const cntH = new Int32Array(10), cntT = new Int32Array(10), cntS = new Int32Array(10);
    for (let i = startIdx2007; i < N; i++) {
        const h = Math.floor(sp[i] / 10), t = sp[i] % 10;
        cntH[h]++; cntT[t]++; cntS[(h + t) % 10]++;
    }
    const M = N - startIdx2007;
    const chi2 = (cnt) => {
        let c = 0;
        for (let d = 0; d < 10; d++) c += ((cnt[d] - M / 10) ** 2) / (M / 10);
        return c;
    };
    console.log(`  Phân phối biên 20 năm (df=9, ngưỡng p=0.05 là χ²=16.92):`);
    console.log(`    Đầu  χ²=${chi2(cntH).toFixed(2)} | [${Array.from(cntH).join(', ')}]`);
    console.log(`    Đít  χ²=${chi2(cntT).toFixed(2)} | [${Array.from(cntT).join(', ')}]`);
    console.log(`    Tổng χ²=${chi2(cntS).toFixed(2)} | [${Array.from(cntS).join(', ')}]`);

    const realFast = evalPure3AxisFast(sp, startIdx2007, 7, 60);
    console.log('\n  [Kết quả Thực Tế 20 năm — Thuần Thời Gian 3 Trục (không cần Bayes v2)]');
    for (const [k, v] of Object.entries(realFast)) {
        console.log(`  ${k.padEnd(12)} | Chơi=${v.n} (skip0=${v.skip0}) | K=${v.avgK.toFixed(2)} | Đúng=${v.rate.toFixed(2)}% vs NN=${v.expRate.toFixed(2)}% (${fmtS(v.lift)}%) | z=${fmtS(v.z)} (p=${v.p}) | 1:84=${fmtS(v.roi84,1)}% | 1:99=${fmtS(v.roi99,1)}%`);
    }

    // ==================== GATE 2: TIME-ORDER PERMUTATION TEST (200 SHUFFLES) + SYNTHETIC NULL (200 RUNS) ====================
    const PERMS = 200;
    console.log(`\n=== CỔNG 2: KIỂM ĐỊNH HOÁN VỊ THỜI GIAN (${PERMS} lần xáo trộn ngày thực XSMB) & MÔ PHỎNG NGẪU NHIÊN (${PERMS} lần i.i.d.) ===`);
    const keysCheck = ['H3_gan', 'T3_hotRec', 'S3_hot', 'Pure333', 'Pure773', 'Pure883', 'Soft3_K35', 'Soft3_K9', 'Soft3_K6', 'Soft3_K4'];
    const permZ = Object.fromEntries(keysCheck.map(k => [k, []]));
    const nullZ = Object.fromEntries(keysCheck.map(k => [k, []]));

    const rngPerm = mulberry32(20261206);
    for (let r = 0; r < PERMS; r++) {
        const shuf = shuffleInt32(sp, rngPerm);
        const out = evalPure3AxisFast(shuf, startIdx2007, 7, 60);
        for (const k of keysCheck) permZ[k].push(out[k].z);
    }

    const rngNull = mulberry32(987654321);
    const syn = new Int32Array(N);
    for (let r = 0; r < PERMS; r++) {
        for (let i = 0; i < N; i++) syn[i] = Math.floor(rngNull() * 100);
        const out = evalPure3AxisFast(syn, startIdx2007, 7, 60);
        for (const k of keysCheck) nullZ[k].push(out[k].z);
    }

    const statArr = (arr, realVal) => {
        const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
        const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
        const ge = arr.filter(v => v >= realVal).length;
        const empP = (ge + 1) / (arr.length + 1);
        return { mean, sd, empP, ge };
    };

    console.log('  Chiến lược   | Thực tế z | Hoán vị ngày (mean±sd) | p_hoán_vị | i.i.d. Null (mean±sd) | p_null');
    for (const k of keysCheck) {
        const rz = realFast[k].z;
        const ps = statArr(permZ[k], rz);
        const ns = statArr(nullZ[k], rz);
        console.log(`  ${k.padEnd(12)} | ${fmtS(rz).padStart(9)} | ${fmtS(ps.mean).padStart(7)} ± ${ps.sd.toFixed(2).padEnd(12)} | ${ps.empP.toFixed(4).padStart(9)} | ${fmtS(ns.mean).padStart(7)} ± ${ns.sd.toFixed(2).padEnd(11)} | ${ns.empP.toFixed(4)}`);
    }

    // ==================== GATE 3: PARAMETER PLATEAU SWEEP (EMA_FAST x EMA_SLOW) ====================
    console.log('\n=== CỔNG 3: QUÉT VÙNG BỀN THAM SỐ EMA_fast × EMA_slow (20 NĂM 2007–2026) ===');
    console.log('  (Nếu là quy luật thật: cả vùng rộng đều dương z; nếu overfit: chỉ đúng 1 điểm 7/60 dương)');
    const fasts = [3, 5, 7, 10, 14, 21];
    const slows = [30, 45, 60, 90, 120];
    console.log('  [S3_hot z-score]:   ' + slows.map(s => `Slow=${s}`.padStart(9)).join(' '));
    for (const f of fasts) {
        let line = `    Fast=${String(f).padStart(2)}          `;
        for (const s of slows) {
            const o = evalPure3AxisFast(sp, startIdx2007, f, s);
            line += `${fmtS(o.S3_hot.z).padStart(9)} `;
        }
        console.log(line);
    }
    console.log('\n  [Pure333 z-score]:  ' + slows.map(s => `Slow=${s}`.padStart(9)).join(' '));
    for (const f of fasts) {
        let line = `    Fast=${String(f).padStart(2)}          `;
        for (const s of slows) {
            const o = evalPure3AxisFast(sp, startIdx2007, f, s);
            line += `${fmtS(o.Pure333.z).padStart(9)} `;
        }
        console.log(line);
    }
    console.log('\n  [Soft3_K6 z-score]: ' + slows.map(s => `Slow=${s}`.padStart(9)).join(' '));
    for (const f of fasts) {
        let line = `    Fast=${String(f).padStart(2)}          `;
        for (const s of slows) {
            const o = evalPure3AxisFast(sp, startIdx2007, f, s);
            line += `${fmtS(o.Soft3_K6.z).padStart(9)} `;
        }
        console.log(line);
    }

    // Also test SIMPLE WINDOW FREQUENCY (no EMA at all!) for Tổng nóng: freq in last W days > 0.1
    console.log('\n  [Kiểm chứng Tổng Nóng không cần EMA — Chỉ đếm tần suất trong W ngày gần nhất]:');
    for (const W of [5, 7, 10, 14, 20, 30, 45]) {
        const cntW = new Int32Array(10);
        let n = 0, w = 0, exp = 0, vari = 0;
        for (let i = 0; i < N; i++) {
            const s = (Math.floor(sp[i] / 10) + (sp[i] % 10)) % 10;
            if (i >= startIdx2007) {
                const idx = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (cntW[b] - cntW[a]) || (a - b));
                const excl = new Set(idx.slice(0, 3));
                n++; exp += 0.7; vari += 0.21;
                if (!excl.has(s)) w++;
            }
            cntW[s]++;
            if (i >= W) {
                const oldS = (Math.floor(sp[i - W] / 10) + (sp[i - W] % 10)) % 10;
                cntW[oldS]--;
            }
        }
        const z = (w - exp) / Math.sqrt(vari);
        console.log(`    Cửa sổ đếm thẳng W=${String(W).padStart(2)} ngày -> Loại 3 Tổng nóng nhất: ${(w/n*100).toFixed(2)}% vs 70.00% (z=${fmtS(z)}, p=${pFromZ(z)})`);
    }

    // ==================== GATE 4 & 5: FULL ENGINE (WITH BAYES v2 + L3 + 3-AXIS + 15 BO) & 20-YEAR ANNUAL BREAKDOWN ====================
    console.log('\n=== CỔNG 4 & 5: TOÀN BỘ ĐỘNG CƠ ĐẦY ĐỦ (ASYM + 3 TRỤC + THỬ THÊM BỘ 15) & BÓC TÁCH TỪNG NĂM 2007–2026 ===');
    const drawsLin = raw.map((r, i) => ({ iso: dates[i], special: pad2(sp[i]) }));
    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), lastS = new Int32Array(10).fill(-10);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema7Bo = new Float64Array(15).fill(1 / 15), ema60Bo = new Float64Array(15).fill(1 / 15);
    const lastBo = new Int32Array(15).fill(-15);

    const a7 = 2 / 8, a60 = 2 / 61;

    const mkFull = (name) => ({
        name, n: 0, skip0: 0, w: 0, exp: 0, vari: 0, st: 0, p84: 0, p99: 0,
        byYear: {}, curLoss: 0, maxLoss: 0,
        cum84: 0, peak84: 0, dd84: 0,
        cum99: 0, peak99: 0, dd99: 0,
        // Split axis accuracy
        hN: 0, hPass: 0, hExp: 0, hVar: 0,
        tN: 0, tPass: 0, tExp: 0, tVar: 0,
        sN: 0, sPass: 0, sExp: 0, sVar: 0
    });

    const fullModes = {
        asym2_ht7:     mkFull('Mốc cũ · Asym 2 Trục 7Đ+7T (9s)'),
        asym2_ht8:     mkFull('Mốc cũ · Asym 2 Trục 8Đ+8T (4s)'),
        tri_pure333:   mkFull('3 Trục Thuần · -3Đ Gan -3T Nóng -3Tổng Nóng (~34.8s)'),
        tri_asym77_s3: mkFull('3 Trục Cải Tiến · Asym 7Đ+7T + -3 Tổng Nóng (~6.3s)'),
        tri_asym77_s4: mkFull('3 Trục Cải Tiến · Asym 7Đ+7T + -4 Tổng Nóng (~5.4s)'),
        tri_asym88_s3: mkFull('3 Trục Tinh Gọn · Asym 8Đ+8T + -3 Tổng Nóng (~2.8s)'),
        tri_soft_k9:   mkFull('3 Trục Điểm Mềm · Asym+Tổng Giữ Cố Định 9s'),
        tri_soft_k6:   mkFull('3 Trục Điểm Mềm · Asym+Tổng Giữ Cố Định 6s'),
        tri_soft_k4:   mkFull('3 Trục Điểm Mềm · Asym+Tổng Giữ Cố Định 4s'),
        quad_asym77_s3_bo3: mkFull('Thử 4 Trục · Asym 7Đ+7T + -3 Tổng + -3 Bộ Nóng')
    };

    const recFull = (m, yr, K, win, hInfo, tInfo, sInfo) => {
        if (K <= 0 || K > 81) { m.skip0++; return; }
        const p = K / 100;
        m.n++; m.exp += p; m.vari += p * (1 - p); m.st += K;
        if (win) { m.w++; m.p84 += 84; m.p99 += 99; m.curLoss = 0; }
        else { m.curLoss++; if (m.curLoss > m.maxLoss) m.maxLoss = m.curLoss; }
        m.cum84 += (win ? 84 : 0) - K;
        if (m.cum84 > m.peak84) m.peak84 = m.cum84;
        if (m.peak84 - m.cum84 > m.dd84) m.dd84 = m.peak84 - m.cum84;
        m.cum99 += (win ? 99 : 0) - K;
        if (m.cum99 > m.peak99) m.peak99 = m.cum99;
        if (m.peak99 - m.cum99 > m.dd99) m.dd99 = m.peak99 - m.cum99;

        if (!m.byYear[yr]) m.byYear[yr] = { n: 0, w: 0, exp: 0, vari: 0, st: 0, p84: 0, p99: 0 };
        const y = m.byYear[yr];
        y.n++; y.exp += p; y.vari += p * (1 - p); y.st += K;
        if (win) { y.w++; y.p84 += 84; y.p99 += 99; }

        if (hInfo) { m.hN++; m.hExp += hInfo.p; m.hVar += hInfo.p * (1 - hInfo.p); if (hInfo.pass) m.hPass++; }
        if (tInfo) { m.tN++; m.tExp += tInfo.p; m.tVar += tInfo.p * (1 - tInfo.p); if (tInfo.pass) m.tPass++; }
        if (sInfo) { m.sN++; m.sExp += sInfo.p; m.sVar += sInfo.p * (1 - sInfo.p); if (sInfo.pass) m.sPass++; }
    };

    for (let i = 0; i < N; i++) {
        const x = sp[i];
        const h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10, bo = getBoIndex(x);
        const yr = dates[i].slice(0, 4);

        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        const evLin = scoreDaySignals(ongoing, pitLin);

        if (i >= startIdx2007) {
            // Bayes v2 head/tail weights
            const linH = new Float64Array(10), linT = new Float64Array(10);
            const b20 = evLin?.exclBayes20 || [];
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                if (Number.isNaN(n)) continue;
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
            }
            const zLinH = zNorm(linH), zLinT = zNorm(linT);

            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const hotT = new Float64Array(10), hotS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                hotT[d] = ema7T[d] - ema60T[d];
                hotS[d] = ema7S[d] - ema60S[d];
            }
            const zChH = zNorm(chH), zChT = zNorm(chT);
            const zGapH = zNorm(gapH), zGapT = zNorm(gapT);
            const zHotT = zNorm(hotT), zHotS = zNorm(hotS);

            // Asym head & tail scores (exact same formula as production headTailChainService.js)
            const keepAsymH = new Float64Array(10), keepAsymT = new Float64Array(10);
            const keepPureH = new Float64Array(10), keepPureT = new Float64Array(10), keepPureS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                keepAsymH[d] = -0.75 * zLinH[d] + 0.55 * zChH[d] - 0.35 * zGapH[d];
                keepAsymT[d] = -0.80 * zLinT[d] + 0.50 * zChT[d] + 0.35 * zGapT[d] - 0.30 * zHotT[d];
                keepPureH[d] = -zGapH[d];
                keepPureT[d] = zGapT[d] - zHotT[d];
                keepPureS[d] = -zHotS[d];
            }

            const rAsymH = rankAsc(keepAsymH), rAsymT = rankAsc(keepAsymT);
            const rPureH = rankAsc(keepPureH), rPureT = rankAsc(keepPureT), rPureS = rankAsc(keepPureS);

            // 15 Bo hot exclusion test
            const hotBo = new Float64Array(15);
            for (let b = 0; b < 15; b++) hotBo[b] = ema7Bo[b] - ema60Bo[b];
            const rBo = rankAsc(Array.from(hotBo, v => -v)); // lowest (-hotBo) = hottest Bo to exclude

            const runHard = (m, eHArr, eTArr, eSArr, eBoArr = null) => {
                const eh = new Set(eHArr), et = new Set(eTArr), es = new Set(eSArr), eb = eBoArr ? new Set(eBoArr) : null;
                let K = 0;
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                    if (!eh.has(nh) && !et.has(nt) && !es.has(ns) && (!eb || !eb.has(getBoIndex(n)))) K++;
                }
                const win = !eh.has(h) && !et.has(t) && !es.has(s) && (!eb || !eb.has(bo));
                recFull(
                    m, yr, K, win,
                    eHArr.length ? { p: (10 - eHArr.length) / 10, pass: !eh.has(h) } : null,
                    eTArr.length ? { p: (10 - eTArr.length) / 10, pass: !et.has(t) } : null,
                    eSArr.length ? { p: (10 - eSArr.length) / 10, pass: !es.has(s) } : null
                );
            };

            runHard(fullModes.asym2_ht7, rAsymH.slice(0, 7), rAsymT.slice(0, 7), []);
            runHard(fullModes.asym2_ht8, rAsymH.slice(0, 8), rAsymT.slice(0, 8), []);
            runHard(fullModes.tri_pure333, rPureH.slice(0, 3), rPureT.slice(0, 3), rPureS.slice(0, 3));
            runHard(fullModes.tri_asym77_s3, rAsymH.slice(0, 7), rAsymT.slice(0, 7), rPureS.slice(0, 3));
            runHard(fullModes.tri_asym77_s4, rAsymH.slice(0, 7), rAsymT.slice(0, 7), rPureS.slice(0, 4));
            runHard(fullModes.tri_asym88_s3, rAsymH.slice(0, 8), rAsymT.slice(0, 8), rPureS.slice(0, 3));
            runHard(fullModes.quad_asym77_s3_bo3, rAsymH.slice(0, 7), rAsymT.slice(0, 7), rPureS.slice(0, 3), rBo.slice(0, 3));

            // Soft additive Asym + Tổng score (exact fixed K, zero skipped days!)
            const zKeepH = zNorm(keepAsymH), zKeepT = zNorm(keepAsymT), zKeepS = zNorm(keepPureS);
            const sc100 = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                sc100[n] = zKeepH[nh] + zKeepT[nt] + 0.85 * zKeepS[ns];
            }
            const ord = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (sc100[b] - sc100[a]) || (a - b));
            const pos = ord.indexOf(x);
            recFull(fullModes.tri_soft_k9, yr, 9, pos < 9);
            recFull(fullModes.tri_soft_k6, yr, 6, pos < 6);
            recFull(fullModes.tri_soft_k4, yr, 4, pos < 4);
        }

        // Strict PIT updates AFTER scoring day i
        updatePitTracker(pitLin, ongoing, pad2(x));
        if (i >= 2) {
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            o3H[preH * 10 + h]++; o3HTot[preH]++;
            o3T[preT * 10 + t]++; o3TTot[preT]++;
        }
        lastH[h] = i; lastT[t] = i; lastS[s] = i; lastBo[bo] = i;
        for (let d = 0; d < 10; d++) {
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * (d === t ? 1 : 0);
            ema60T[d] = (1 - a60) * ema60T[d] + a60 * (d === t ? 1 : 0);
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * (d === s ? 1 : 0);
            ema60S[d] = (1 - a60) * ema60S[d] + a60 * (d === s ? 1 : 0);
        }
        for (let b = 0; b < 15; b++) {
            ema7Bo[b] = (1 - a7) * ema7Bo[b] + a7 * (b === bo ? 1 : 0);
            ema60Bo[b] = (1 - a60) * ema60Bo[b] + a60 * (b === bo ? 1 : 0);
        }
    }

    console.log('\n  [Bảng Tổng Hợp Toàn Diện 20 Năm (2007–2026)]');
    for (const [key, m] of Object.entries(fullModes)) {
        const z = (m.w - m.exp) / Math.sqrt(m.vari);
        const rate = (m.w / m.n) * 100, expR = (m.exp / m.n) * 100;
        const r84 = ((m.p84 - m.st) / m.st) * 100;
        const r99 = ((m.p99 - m.st) / m.st) * 100;
        const yrs = Object.keys(m.byYear).sort();
        const yrsBeat = yrs.filter(y => m.byYear[y].w > m.byYear[y].exp).length;
        const yrsP99 = yrs.filter(y => m.byYear[y].p99 > m.byYear[y].st).length;
        const yrsP84 = yrs.filter(y => m.byYear[y].p84 > m.byYear[y].st).length;
        console.log(`  ${m.name.padEnd(54)} | n=${m.n}(skip=${m.skip0}) | K=${(m.st/m.n).toFixed(2)} | ${rate.toFixed(2)}% vs ${expR.toFixed(2)}% (z=${fmtS(z)}, p=${pFromZ(z)}) | 1:84=${fmtS(r84,1)}% (${yrsP84}/20 năm lãi) | 1:99=${fmtS(r99,1)}% (${yrsP99}/20 năm lãi) | Vượt NN=${yrsBeat}/20 năm | MaxThua=${m.maxLoss}`);
    }

    // Print year-by-year table for the top 3 modes
    const topKeys = ['tri_pure333', 'tri_asym77_s3', 'tri_asym88_s3', 'tri_soft_k6'];
    console.log('\n=== CHI TIẾT TỪNG NĂM 2007 -> 2026 CỦA 4 ỨNG VIÊN MẠNH NHẤT ===');
    const years = Object.keys(fullModes.tri_pure333.byYear).sort();
    console.log('  Năm  | Pure333 (lift, z)  | Asym77+S3 (lift, 1:99, 1:84)   | Asym88+S3 (lift, 1:99, 1:84)   | SoftK6 (lift, 1:99, 1:84)');
    for (const yr of years) {
        const fmtY = (key, show84 = true) => {
            const y = fullModes[key].byYear[yr];
            const rate = (y.w / y.n) * 100, exp = (y.exp / y.n) * 100;
            const z = (y.w - y.exp) / Math.sqrt(y.vari);
            const r99 = ((y.p99 - y.st) / y.st) * 100;
            const r84 = ((y.p84 - y.st) / y.st) * 100;
            if (!show84) return `${fmtS(rate - exp, 2).padStart(6)}% (z=${fmtS(z, 2).padStart(5)})`;
            return `${fmtS(rate - exp, 2).padStart(6)}% | ${fmtS(r99, 1).padStart(6)}% | ${fmtS(r84, 1).padStart(6)}%`;
        };
        console.log(`  ${yr} | ${fmtY('tri_pure333', false).padEnd(18)} | ${fmtY('tri_asym77_s3').padEnd(30)} | ${fmtY('tri_asym88_s3').padEnd(30)} | ${fmtY('tri_soft_k6')}`);
    }

    // Also inspect split-axis accuracy on tri_pure333 and tri_asym77_s3
    console.log('\n=== KIỂM ĐỊNH ĐỘ CHÍNH XÁC TÁCH RIÊNG TỪNG TRỤC (ĐẦU / ĐÍT / TỔNG) TRÊN 20 NĂM ===');
    for (const key of ['tri_pure333', 'tri_asym77_s3', 'tri_asym88_s3']) {
        const m = fullModes[key];
        const fmtAxis = (tag, n, pass, exp, vari) => {
            if (!n) return `${tag}: N/A`;
            const z = (pass - exp) / Math.sqrt(vari);
            return `${tag}: ${(pass/n*100).toFixed(2)}% vs ${(exp/n*100).toFixed(2)}% (${fmtS((pass-exp)/n*100)}%, z=${fmtS(z)}, p=${pFromZ(z)})`;
        };
        console.log(`  [${m.name}]`);
        console.log(`    ${fmtAxis('ĐẦU riêng ', m.hN, m.hPass, m.hExp, m.hVar)}`);
        console.log(`    ${fmtAxis('ĐÍT riêng ', m.tN, m.tPass, m.tExp, m.tVar)}`);
        console.log(`    ${fmtAxis('TỔNG riêng', m.sN, m.sPass, m.sExp, m.sVar)}`);
    }

    console.log(`\nHoàn tất kiểm toán khoa học trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
