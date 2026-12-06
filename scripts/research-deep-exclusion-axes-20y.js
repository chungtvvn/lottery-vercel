#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU VÒNG 2: QUÉT TOÀN BỘ KHÔNG GIAN ĐẶC TRƯNG ĐỂ TĂNG TỶ LỆ LOẠI TRỪ ĐÚNG
 * --------------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) trên 20 năm (2007–2026 · 7.180+ kỳ)
 * Tách bạch 4 giai đoạn độc lập: Holdout 2007–2011 | 2012–2019 | 2020–2025 | 2026.
 *
 * Phần A: Kiểm định vật lý thống kê cơ bản trên 7.635 kỳ XSMB:
 *   - Tự tương quan (lag 1..15) của ĐB nguyên con, Đầu, Đít, Tổng, Hiệu có dấu, Bộ, Lộn, Bóng dương
 *   - Quan hệ ĐB ngày D với 27 giải Lô ngày D-1 (về trong 27 giải, về >=2 nháy, trùng G1/G7/G2, trùng Đầu/Đít của từng vị trí trong 27 giải)
 *   - Loại trừ cửa sổ vừa về ĐB (W = 1, 3, 5, 10, 15, 20, 30, 50 kỳ gần nhất)
 *
 * Phần B: So sánh 5 TRỤC TRỰC GIAO (Đầu, Đít, Tổng, Hiệu có dấu, Bộ 15) — từng trục riêng lẻ qua 20 năm Strict-PIT
 *
 * Phần C: So sánh loại trừ 100 số trực tiếp (loại 50s/75s/85s/91s/96s -> còn K=50/25/15/9/4s):
 *   - C1: Cải tiến Bất Đối Xứng 2 trục (Đầu + Đít) — mốc hiện tại
 *   - C2: Đa Trục 4 Trục (Đầu + Đít + Tổng + Hiệu có dấu)
 *   - C3: Đa Trục 5 Trục (+ Bộ 15)
 *   - C4: 4 AI Hiện Đại (FTRL + ALiBi Transformer + GNN 2-Hop + Hawkes) chạy Strict-PIT 15 năm (2012-2026)
 *   - C5: Siêu Hợp Nhất (Cải tiến Bất Đối Xứng + Tổng/Hiệu + 4 AI Hiện Đại)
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

const PRIZE27_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

function erf(x) {
    const s = x >= 0 ? 1 : -1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4)); }
function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }
function mirrorOf(x) { return (x % 10) * 10 + Math.floor(x / 10); }
function bongOf(x) { return ((Math.floor(x / 10) + 5) % 10) * 10 + (((x % 10) + 5) % 10); }

function getBoIndex(n) {
    const a = Math.floor(n / 10) % 5, b = (n % 10) % 5;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    // Map 15 unordered pairs (lo<=hi in 0..4) to 0..14
    return (lo * (9 - lo)) / 2 + (hi - lo);
}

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

function topKDesc(arr, k) {
    const idx = Array.from({ length: arr.length }, (_, i) => i);
    idx.sort((a, b) => (arr[b] - arr[a]) || (a - b));
    return idx.slice(0, k);
}

class FtrlProximal {
    constructor(dim, alpha = 0.04, beta = 1.0, l1 = 0.05, l2 = 5.0) {
        this.dim = dim; this.alpha = alpha; this.beta = beta; this.l1 = l1; this.l2 = l2;
        this.z = new Float64Array(dim); this.n = new Float64Array(dim); this.w = new Float64Array(dim);
    }
    computeWeights() {
        for (let i = 0; i < this.dim; i++) {
            const zi = this.z[i];
            if (Math.abs(zi) <= this.l1) this.w[i] = 0;
            else this.w[i] = -(zi - (zi < 0 ? -1 : 1) * this.l1) / ((this.beta + Math.sqrt(this.n[i])) / this.alpha + this.l2);
        }
    }
    predictProb(feats) {
        let dot = 0;
        for (let i = 0; i < this.dim; i++) dot += this.w[i] * feats[i];
        return 1 / (1 + Math.exp(-Math.max(-15, Math.min(15, dot))));
    }
    update(feats, y, w = 1.0) {
        const p = this.predictProb(feats);
        const err = (p - y) * w;
        for (let i = 0; i < this.dim; i++) {
            const g = err * feats[i];
            const nNew = this.n[i] + g * g;
            const sigma = (Math.sqrt(nNew) - Math.sqrt(this.n[i])) / this.alpha;
            this.z[i] += g - sigma * this.w[i];
            this.n[i] = nNew;
        }
    }
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = new Array(N);
    const sp = new Int32Array(N);
    const H = new Int32Array(N);
    const T = new Int32Array(N);
    const S = new Int32Array(N); // (H+T)%10
    const D = new Int32Array(N); // (H-T+10)%10 (signed diff mod 10 -> uniform 10 classes!)
    const B = new Int32Array(N); // 15 Bo
    const p27Arr = new Array(N);
    const drawsLin = new Array(N);

    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const x = parseInt(String(raw[i].special).trim().slice(-2), 10);
        sp[i] = x;
        H[i] = Math.floor(x / 10);
        T[i] = x % 10;
        S[i] = (H[i] + T[i]) % 10;
        D[i] = (H[i] - T[i] + 10) % 10;
        B[i] = getBoIndex(x);
        drawsLin[i] = { iso: dates[i], special: String(x).padStart(2, '0') };

        const arr = [];
        for (const k of PRIZE27_KEYS) {
            const v = raw[i][k];
            if (v == null) continue;
            const str = String(v).trim();
            if (/^\d+$/.test(str)) arr.push(parseInt(str.slice(-2), 10));
        }
        p27Arr[i] = arr;
    }

    // ==================== PART A: FUNDAMENTAL 21-YEAR STATISTICAL PHYSICS ====================
    console.log(`=== PHẦN A: KIỂM ĐỊNH CẤU TRÚC VẬT LÝ ĐB TRÊN TOÀN BỘ ${N} KỲ (2005–2026) ===`);
    const checkProp = (label, hits, total, p0) => {
        const rate = (hits / total) * 100;
        const exp = p0 * 100;
        const z = (hits - total * p0) / Math.sqrt(total * p0 * (1 - p0));
        console.log(`  ${label.padEnd(46)} | ${String(hits).padStart(4)}/${total} = ${rate.toFixed(2)}% (NN ${exp.toFixed(2)}%, ${fmtS(rate - exp)}%, z=${fmtS(z)}, p=${pFromZ(z)})`);
    };

    // Lag 1 repeats & transformations
    let repSp = 0, repMir = 0, repBong = 0, repH = 0, repT = 0, repS = 0, repD = 0, repB = 0;
    let inPrevP27 = 0, inPrevP27Exp = 0, inPrevMulti = 0, inPrevMultiExp = 0, inPrevG1 = 0, inPrevG7 = 0, inPrevG7Exp = 0;
    for (let i = 1; i < N; i++) {
        if (sp[i] === sp[i - 1]) repSp++;
        if (sp[i] === mirrorOf(sp[i - 1])) repMir++;
        if (sp[i] === bongOf(sp[i - 1])) repBong++;
        if (H[i] === H[i - 1]) repH++;
        if (T[i] === T[i - 1]) repT++;
        if (S[i] === S[i - 1]) repS++;
        if (D[i] === D[i - 1]) repD++;
        if (B[i] === B[i - 1]) repB++;

        const cnt = new Uint8Array(100);
        for (const x of p27Arr[i - 1]) cnt[x]++;
        let uniq = 0, multi = 0;
        for (let k = 0; k < 100; k++) { if (cnt[k] >= 1) uniq++; if (cnt[k] >= 2) multi++; }
        inPrevP27Exp += uniq / 100;
        if (cnt[sp[i]] >= 1) inPrevP27++;
        inPrevMultiExp += multi / 100;
        if (cnt[sp[i]] >= 2) inPrevMulti++;
        if (p27Arr[i - 1].length > 1 && sp[i] === p27Arr[i - 1][1]) inPrevG1++;
        const g7Set = new Set(p27Arr[i - 1].slice(23, 27));
        inPrevG7Exp += g7Set.size / 100;
        if (g7Set.has(sp[i])) inPrevG7++;
    }
    const M1 = N - 1;
    checkProp('ĐB trùng nguyên con ngày hôm qua (lag 1)', repSp, M1, 0.01);
    checkProp('ĐB trùng số lộn (mirror) ngày hôm qua', repMir, M1, 0.01);
    checkProp('ĐB trùng bóng dương (+5/+5) hôm qua', repBong, M1, 0.01);
    checkProp('ĐB trùng ĐẦU hôm qua', repH, M1, 0.10);
    checkProp('ĐB trùng ĐÍT hôm qua', repT, M1, 0.10);
    checkProp('ĐB trùng TỔNG hôm qua', repS, M1, 0.10);
    checkProp('ĐB trùng HIỆU CÓ DẤU hôm qua', repD, M1, 0.10);
    checkProp('ĐB nằm trong 27 giải Lô hôm qua', inPrevP27, M1, inPrevP27Exp / M1);
    checkProp('ĐB nằm trong số >=2 nháy Lô hôm qua', inPrevMulti, M1, inPrevMultiExp / M1);
    checkProp('ĐB trùng Giải Nhất (G1) hôm qua', inPrevG1, M1, 0.01);
    checkProp('ĐB trùng 4 số Giải 7 (G7) hôm qua', inPrevG7, M1, inPrevG7Exp / M1);

    // Refractory window exclusion: exclude exact DB numbers seen in last W days
    console.log('\n--- Loại trừ các số ĐB đã về trong W kỳ gần nhất (2007–2026) ---');
    for (const W of [5, 10, 15, 20, 30, 50, 70]) {
        let tot = 0, pass = 0, expPass = 0, expVar = 0;
        for (let i = W; i < N; i++) {
            if (dates[i] < '2007-01-01') continue;
            const seen = new Uint8Array(100);
            let uniq = 0;
            for (let k = i - W; k < i; k++) { if (!seen[sp[k]]) { seen[sp[k]] = 1; uniq++; } }
            const p = (100 - uniq) / 100;
            tot++; expPass += p; expVar += p * (1 - p);
            if (!seen[sp[i]]) pass++;
        }
        const rate = (pass / tot) * 100, exp = (expPass / tot) * 100;
        const z = (pass - expPass) / Math.sqrt(expVar);
        console.log(`  Loại ĐB trong ${String(W).padStart(2)} kỳ gần nhất (TB ${(100 - exp).toFixed(1)}s) | Loại đúng ${rate.toFixed(2)}% vs NN ${exp.toFixed(2)}% (${fmtS(rate - exp)}%, z=${fmtS(z)}, p=${pFromZ(z)})`);
    }

    // Check ALL 27 prize slots of day D-1 -> does slot j Head/Tail match DB Head/Tail on day D more/less than 10%?
    let bestSlotZ = 0, bestSlotDesc = '', worstSlotZ = 0, worstSlotDesc = '';
    for (let slot = 0; slot < 27; slot++) {
        let hh = 0, tt = 0, ht = 0, th = 0, cnt = 0;
        for (let i = 1; i < N; i++) {
            if (p27Arr[i - 1].length <= slot) continue;
            const x = p27Arr[i - 1][slot];
            const sh = Math.floor(x / 10), st = x % 10;
            cnt++;
            if (sh === H[i]) hh++;
            if (st === T[i]) tt++;
            if (sh === T[i]) ht++;
            if (st === H[i]) th++;
        }
        for (const [tag, val] of [['H->H', hh], ['T->T', tt], ['H->T', ht], ['T->H', th]]) {
            const z = (val - cnt * 0.1) / Math.sqrt(cnt * 0.09);
            if (z > bestSlotZ) { bestSlotZ = z; bestSlotDesc = `${PRIZE27_KEYS[slot]} ${tag}: ${(val/cnt*100).toFixed(2)}% (z=${fmtS(z)})`; }
            if (z < worstSlotZ) { worstSlotZ = z; worstSlotDesc = `${PRIZE27_KEYS[slot]} ${tag}: ${(val/cnt*100).toFixed(2)}% (z=${fmtS(z)})`; }
        }
    }
    console.log(`\n--- Quét toàn bộ 27×4 = 108 cặp vị trí D-1 -> Đầu/Đít ĐB (Ngưỡng Bonferroni p<0.05 => |z| >= 3.51) ---`);
    console.log(`  Cực đại dương: ${bestSlotDesc}`);
    console.log(`  Cực đại âm:    ${worstSlotDesc}`);

    // ==================== PART B & C: 4 ORTHOGONAL AXES + 100-NUM DIRECT + MODERN 4-AI (20Y STRICT PIT) ====================
    const pitLin = createPitTracker();

    // Per-axis online states for 4 orthogonal 10-class axes: [H, T, S, D]
    const axesData = [H, T, S, D];
    const axisNames = ['Đầu (H)', 'Đít (T)', 'Tổng (S)', 'Hiệu có dấu (D)'];
    const o3 = Array.from({ length: 4 }, () => new Int32Array(1000));
    const o3Tot = Array.from({ length: 4 }, () => new Int32Array(100));
    const ema7 = Array.from({ length: 4 }, () => new Float64Array(10).fill(0.1));
    const ema60 = Array.from({ length: 4 }, () => new Float64Array(10).fill(0.1));
    const lastSeen = Array.from({ length: 4 }, () => new Int32Array(10).fill(-10));

    // Modern 4-AI De state (FTRL + GNN + Hawkes + Markov) strictly PIT from 2006
    const ftrlDe = new FtrlProximal(14, 0.04, 1.0, 0.05, 5.0);
    const transDe = new Float64Array(10000);
    const transP27De = new Float64Array(10000);
    const ema14De = new Float64Array(100), ema60De = new Float64Array(100), ema180De = new Float64Array(100);
    const lastDe = new Int32Array(100).fill(-100);
    const hawkesDe = new Float64Array(100);
    const hawkesHDe = new Float64Array(10), hawkesTDe = new Float64Array(10);
    let totalDecayDe = 0;

    // Axis-level trackers (2007-2026) at -3 digits (keep 70%) and -7 digits (keep 30%)
    const axisResults = {};
    for (let a = 0; a < 4; a++) {
        for (const sig of ['lin', 'hot', 'cold', 'recent', 'gan', 'ch3', 'asym']) {
            axisResults[`${a}_${sig}`] = { n: 0, k7: 0, k3: 0, k2: 0 };
        }
    }

    // 100-number direct exclusion strategies over 20Y (2007-2026, split 07-11, 12-19, 20-25, 26)
    const mkP = () => ({ n: 0, w: 0, st: 0, p84: 0, p99: 0 });
    const mkStrat = (label, K) => ({ label, K, all20: mkP(), all15: mkP(), p0711: mkP(), p1219: mkP(), p2025: mkP(), p26: mkP() });
    const s100 = {
        C1_asym2_K9:   mkStrat('C1 · Bất Đối Xứng 2 Trục (Đầu+Đít) · Còn 9s', 9),
        C1_asym2_K4:   mkStrat('C1 · Bất Đối Xứng 2 Trục (Đầu+Đít) · Còn 4s', 4),
        C2_axis4_K15:  mkStrat('C2 · Đa Trục 4 Trục (Đầu+Đít+Tổng+Hiệu) · Còn 15s', 15),
        C2_axis4_K9:   mkStrat('C2 · Đa Trục 4 Trục (Đầu+Đít+Tổng+Hiệu) · Còn 9s', 9),
        C2_axis4_K4:   mkStrat('C2 · Đa Trục 4 Trục (Đầu+Đít+Tổng+Hiệu) · Còn 4s', 4),
        C3_lin4_K15:   mkStrat('C3 · Bayes v2 + 4 Trục (Đầu/Đít/Tổng/Hiệu) · Còn 15s', 15),
        C3_lin4_K9:    mkStrat('C3 · Bayes v2 + 4 Trục (Đầu/Đít/Tổng/Hiệu) · Còn 9s', 9),
        C3_lin4_K4:    mkStrat('C3 · Bayes v2 + 4 Trục (Đầu/Đít/Tổng/Hiệu) · Còn 4s', 4),
        C4_mod3_K15:   mkStrat('C4 · Modern AI Đề (FTRL+GNN+Hawkes) · Còn 15s', 15),
        C4_mod3_K9:    mkStrat('C4 · Modern AI Đề (FTRL+GNN+Hawkes) · Còn 9s', 9),
        C5_grand_K25:  mkStrat('C5 · Siêu Hợp Nhất (Asym+4Trục+ModernAI) · Còn 25s', 25),
        C5_grand_K15:  mkStrat('C5 · Siêu Hợp Nhất (Asym+4Trục+ModernAI) · Còn 15s', 15),
        C5_grand_K9:   mkStrat('C5 · Siêu Hợp Nhất (Asym+4Trục+ModernAI) · Còn 9s', 9),
        C5_grand_K4:   mkStrat('C5 · Siêu Hợp Nhất (Asym+4Trục+ModernAI) · Còn 4s', 4)
    };
    const recS = (st, y, win) => {
        const K = st.K;
        const add = p => { p.n++; p.st += K; if (win) { p.w++; p.p84 += 84; p.p99 += 99; } };
        add(st.all20);
        if (y <= '2011') add(st.p0711);
        else {
            add(st.all15);
            if (y <= '2019') add(st.p1219);
            else if (y <= '2025') add(st.p2025);
            else add(st.p26);
        }
    };

    for (let i = 10; i < N; i++) {
        const y = dates[i].slice(0, 4);
        const ongoingPrev = extractOngoingLinearStreaks(drawsLin, i - 1);
        const prevP27 = [...new Set(p27Arr[i - 1])];
        const prevSp = sp[i - 1];
        const prevH = H[i - 1], prevT = T[i - 1];

        // Compute Modern AI De features & predictions
        const p27DeSig = new Float64Array(100);
        if (totalDecayDe > 20) {
            for (const src of prevP27) {
                const off = src * 100;
                for (let dst = 0; dst < 100; dst++) p27DeSig[dst] += transP27De[off + dst];
            }
        }
        const zP27De = zNorm(p27DeSig);
        const prevLoSet = new Uint8Array(100);
        for (const x of prevP27) prevLoSet[x] = 1;

        const featsDe = new Array(100);
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), u = n % 10, s = (h + u) % 10;
            const gapDe = i - lastDe[n];
            featsDe[n] = [
                1.0,
                ema14De[n] * 20,
                ema60De[n] * 20 - ema180De[n] * 20,
                Math.min(3, gapDe / 100),
                ema7[0][h] - 0.1,
                ema7[1][u] - 0.1,
                ema7[2][s] - 0.1,
                Math.min(2.5, (i - lastSeen[0][h]) / 10),
                Math.min(2.5, (i - lastSeen[1][u]) / 10),
                Math.min(2.5, (i - lastSeen[2][s]) / 10),
                (h === prevH || u === prevT) ? 1.0 : 0.0,
                (n === mirrorOf(prevSp) || n === bongOf(prevSp)) ? 1.0 : 0.0,
                prevLoSet[n],
                zP27De[n]
            ];
        }
        ftrlDe.computeWeights();
        const ftrlRaw = new Float64Array(100);
        for (let n = 0; n < 100; n++) ftrlRaw[n] = ftrlDe.predictProb(featsDe[n]);

        if (y >= '2007') {
            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const linAxis = Array.from({ length: 4 }, () => new Float64Array(10));
            const lin100 = new Float64Array(100);
            const b20 = evLin.exclBayes20 || [];
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                lin100[n] += w;
                linAxis[0][Math.floor(n / 10)] += w;
                linAxis[1][n % 10] += w;
                linAxis[2][(Math.floor(n / 10) + (n % 10)) % 10] += w;
                linAxis[3][(Math.floor(n / 10) - (n % 10) + 10) % 10] += w;
            }

            const axisAsym = [];
            for (let a = 0; a < 4; a++) {
                const arr = axesData[a];
                const pCode = arr[i - 2] * 10 + arr[i - 1];
                const ch = new Float64Array(10), gap = new Float64Array(10), hot = new Float64Array(10);
                for (let d = 0; d < 10; d++) {
                    ch[d] = (o3[a][pCode * 10 + d] + 3) / (o3Tot[a][pCode] + 30);
                    gap[d] = i - lastSeen[a][d];
                    hot[d] = ema7[a][d] - ema60[a][d];
                }
                const zLin = zNorm(linAxis[a]);
                const zCh = zNorm(ch);
                const zGap = zNorm(gap);
                const zHot = zNorm(hot);

                // Axis signals (higher = keep, lower = exclude)
                const sigMap = {
                    lin: zLin.map(x => -x),
                    hot: zHot.map(x => -x),
                    cold: zHot,
                    recent: zGap,
                    gan: zGap.map(x => -x),
                    ch3: zCh,
                    asym: new Float64Array(10)
                };
                for (let d = 0; d < 10; d++) {
                    if (a === 0) sigMap.asym[d] = -0.45 * zLin[d] + 0.25 * zCh[d] - 0.30 * zGap[d];
                    else if (a === 1) sigMap.asym[d] = -0.40 * zLin[d] + 0.20 * zCh[d] - 0.20 * zHot[d] + 0.20 * zGap[d];
                    else sigMap.asym[d] = -0.45 * zLin[d] + 0.25 * zCh[d] - 0.30 * zHot[d];
                }
                axisAsym.push(zNorm(sigMap.asym));

                const act = arr[i];
                for (const [sk, sc] of Object.entries(sigMap)) {
                    const r = rankAsc(sc);
                    const obj = axisResults[`${a}_${sk}`];
                    obj.n++;
                    if (r.slice(3).includes(act)) obj.k7++;
                    if (r.slice(7).includes(act)) obj.k3++;
                    if (r.slice(8).includes(act)) obj.k2++;
                }
            }

            // Modern 3-AI De (FTRL + GNN + Hawkes)
            const zFtrl = zNorm(ftrlRaw);
            const gnnDe = new Float64Array(100);
            const offD = prevSp * 100;
            for (let dst = 0; dst < 100; dst++) gnnDe[dst] += 2.2 * transDe[offD + dst] + 0.35 * p27DeSig[dst];
            const gnnF = new Float64Array(100);
            for (let n = 0; n < 100; n++) gnnF[n] = 0.75 * gnnDe[n] + 0.15 * gnnDe[mirrorOf(n)] + 0.10 * gnnDe[bongOf(n)];
            const zGnn = zNorm(gnnF);
            const hawkSc = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const gapDe = i - lastDe[n];
                const ref = gapDe <= 3 ? -0.6 : (gapDe > 200 ? -0.3 : 0.25 * Math.exp(-0.5 * ((gapDe - 65) / 55) ** 2));
                hawkSc[n] = 0.45 * hawkesHDe[Math.floor(n / 10)] + 0.45 * hawkesTDe[n % 10] + 0.30 * hawkesDe[n] + ref;
            }
            const zHawk = zNorm(hawkSc);
            const mod3 = new Float64Array(100);
            for (let n = 0; n < 100; n++) mod3[n] = (zFtrl[n] + zGnn[n] + zHawk[n]) / 3;
            const zMod3 = zNorm(mod3);
            const zLin100 = zNorm(lin100);

            // Build 100-number keep scores (higher = keep/bet, lower = exclude!)
            const rAsymH = rankAsc(axisAsym[0]), rAsymT = rankAsc(axisAsym[1]);
            const scAxis4 = new Float64Array(100);
            const scLin4 = new Float64Array(100);
            const scGrand = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const h = Math.floor(n / 10), t = n % 10, s = (h + t) % 10, d = (h - t + 10) % 10;
                const a4 = 0.32 * axisAsym[0][h] + 0.32 * axisAsym[1][t] + 0.18 * axisAsym[2][s] + 0.18 * axisAsym[3][d];
                scAxis4[n] = a4;
                scLin4[n] = a4 - 0.35 * zLin100[n];
                scGrand[n] = 0.65 * scLin4[n] + 0.35 * zMod3[n];
            }

            const actSp = sp[i];
            recS(s100.C1_asym2_K9, y, rAsymH.slice(7).includes(H[i]) && rAsymT.slice(7).includes(T[i]));
            recS(s100.C1_asym2_K4, y, rAsymH.slice(8).includes(H[i]) && rAsymT.slice(8).includes(T[i]));
            recS(s100.C2_axis4_K15, y, topKDesc(scAxis4, 15).includes(actSp));
            recS(s100.C2_axis4_K9,  y, topKDesc(scAxis4, 9).includes(actSp));
            recS(s100.C2_axis4_K4,  y, topKDesc(scAxis4, 4).includes(actSp));
            recS(s100.C3_lin4_K15,  y, topKDesc(scLin4, 15).includes(actSp));
            recS(s100.C3_lin4_K9,   y, topKDesc(scLin4, 9).includes(actSp));
            recS(s100.C3_lin4_K4,   y, topKDesc(scLin4, 4).includes(actSp));
            recS(s100.C4_mod3_K15,  y, topKDesc(zMod3, 15).includes(actSp));
            recS(s100.C4_mod3_K9,   y, topKDesc(zMod3, 9).includes(actSp));
            recS(s100.C5_grand_K25, y, topKDesc(scGrand, 25).includes(actSp));
            recS(s100.C5_grand_K15, y, topKDesc(scGrand, 15).includes(actSp));
            recS(s100.C5_grand_K9,  y, topKDesc(scGrand, 9).includes(actSp));
            recS(s100.C5_grand_K4,  y, topKDesc(scGrand, 4).includes(actSp));
        }

        // Strict PIT updates AFTER draw i!
        for (let n = 0; n < 100; n++) {
            const yDe = n === sp[i] ? 1 : 0;
            ftrlDe.update(featsDe[n], yDe, yDe ? 25.0 : 0.25);
        }
        updatePitTracker(pitLin, ongoingPrev, drawsLin[i].special, drawsLin[i - 1].iso);
        for (let a = 0; a < 4; a++) {
            const arr = axesData[a];
            const pCode = arr[i - 2] * 10 + arr[i - 1];
            o3[a][pCode * 10 + arr[i]]++;
            o3Tot[a][pCode]++;
            for (let d = 0; d < 10; d++) {
                const hit = d === arr[i] ? 1 : 0;
                ema7[a][d] = ema7[a][d] * 0.75 + hit * 0.25;
                ema60[a][d] = ema60[a][d] * (59 / 61) + hit * (2 / 61);
            }
            lastSeen[a][arr[i]] = i;
        }
        const decDe = 0.9985;
        totalDecayDe = totalDecayDe * decDe + 1;
        for (let k = 0; k < 10000; k++) { transDe[k] *= decDe; transP27De[k] *= decDe; }
        transDe[prevSp * 100 + sp[i]] += 1;
        for (const src of prevP27) transP27De[src * 100 + sp[i]] += 1;
        for (let n = 0; n < 100; n++) {
            const isD = n === sp[i] ? 1 : 0;
            ema14De[n] = ema14De[n] * (13 / 15) + isD * (2 / 15);
            ema60De[n] = ema60De[n] * (59 / 61) + isD * (2 / 61);
            ema180De[n] = ema180De[n] * (179 / 181) + isD * (2 / 181);
            hawkesDe[n] = hawkesDe[n] * 0.90 + isD;
        }
        for (let d = 0; d < 10; d++) {
            hawkesHDe[d] = hawkesHDe[d] * 0.78 + (d === H[i] ? 1 : 0);
            hawkesTDe[d] = hawkesTDe[d] * 0.78 + (d === T[i] ? 1 : 0);
        }
        lastDe[sp[i]] = i;
    }

    console.log(`\n=== PHẦN B: SO SÁNH 4 TRỤC TRỰC GIAO (20 NĂM 2007–2026 · 7.180 KỲ STRICT-PIT) ===`);
    for (let a = 0; a < 4; a++) {
        console.log(`\n[${axisNames[a]}]`);
        for (const sig of ['lin', 'hot', 'cold', 'recent', 'gan', 'ch3', 'asym']) {
            const o = axisResults[`${a}_${sig}`];
            const p7 = (o.k7 / o.n) * 100, z7 = (o.k7 - o.n * 0.7) / Math.sqrt(o.n * 0.21);
            const p3 = (o.k3 / o.n) * 100, z3 = (o.k3 - o.n * 0.3) / Math.sqrt(o.n * 0.21);
            const p2 = (o.k2 / o.n) * 100, z2 = (o.k2 - o.n * 0.2) / Math.sqrt(o.n * 0.16);
            console.log(`  ${sig.padEnd(7)} | Loại 3 (NN 70%): ${p7.toFixed(2)}%(z=${fmtS(z7)}) | Loại 7 (NN 30%): ${p3.toFixed(2)}%(z=${fmtS(z3)}) | Loại 8 (NN 20%): ${p2.toFixed(2)}%(z=${fmtS(z2)})`);
        }
    }

    console.log(`\n=== PHẦN C: LOẠI TRỪ 100 SỐ TRỰC TIẾP & ĐA TRỤC + MODERN AI (20 NĂM 2007–2026 STRICT-PIT) ===`);
    const fmtSt = (p, K) => {
        const wr = p.n ? (p.w / p.n) * 100 : 0;
        const z = p.n ? (p.w - p.n * (K / 100)) / Math.sqrt(p.n * (K / 100) * (1 - K / 100)) : 0;
        const r84 = p.st ? ((p.p84 - p.st) / p.st) * 100 : 0;
        const r99 = p.st ? ((p.p99 - p.st) / p.st) * 100 : 0;
        return `${wr.toFixed(2)}%(z=${fmtS(z)}) r84=${fmtS(r84,1)}% r99=${fmtS(r99,1)}%`;
    };
    for (const st of Object.values(s100)) {
        console.log(`\n${st.label}`);
        console.log(`  20Y (07-26): ${fmtSt(st.all20, st.K)} | 15Y (12-26): ${fmtSt(st.all15, st.K)}`);
        console.log(`  4 Giai đoạn: 07-11 ${fmtSt(st.p0711, st.K)} | 12-19 ${fmtSt(st.p1219, st.K)} | 20-25 ${fmtSt(st.p2025, st.K)} | 2026 ${fmtSt(st.p26, st.K)}`);
    }
    console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(2)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
