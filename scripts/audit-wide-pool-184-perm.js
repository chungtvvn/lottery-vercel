#!/usr/bin/env node
'use strict';

/**
 * KIỂM TOÁN 80 HOÁN VỊ THỜI GIAN & 40 MÔ PHỎNG NGẪU NHIÊN i.i.d.
 * CHO CÁC PHƯƠNG PHÁP MỞ RỘNG DÀN ĐÁNH 10s → 30s (1 ĂN 84 · 20 NĂM STRICT PIT)
 * ----------------------------------------------------------------------------
 * Kiểm định độ thật (p_HV), chống ảo giác (i.i.d. z ≈ 0, ROI ≈ -16%),
 * cắt 3 ngày trúng lớn nhất (Trim3), và độ đều (MaxThua, MaxDD, Calmar, Disc/Hold/2026)
 * trên cả 2 dòng:
 *   A. 3 Trục (Đầu × Đít × Tổng Nóng Đa Khung EMA) — Mở rộng lên 6s Phẳng, 10s, 12s, 15s, 20s, 24s, 30s
 *   B. Thuần Đầu–Đít (0% Tổng) — Mở rộng lên 12s, 15s, 20s Kim Tự Tháp
 */

const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

const PAYOUT = 84;
const BUDGET = 10.0;
const CAP = 3.5;

function pad2(n) { return String(n).padStart(2, '0'); }
function fmtS(v, d = 1) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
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
function rankAsc10(arr) { return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (arr[a] - arr[b]) || (a - b)); }
function rankDesc100(arr) {
    const idx = Array.from({ length: 100 }, (_, i) => i);
    idx.sort((a, b) => (arr[b] - arr[a]) || (a - b));
    return idx;
}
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
class RollingQuantile {
    constructor(cap = 730) { this.cap = cap; this.ring = []; this.sorted = []; }
    push(val) {
        if (this.ring.length >= this.cap) {
            const old = this.ring.shift();
            let lo = 0, hi = this.sorted.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (this.sorted[mid] < old) lo = mid + 1; else hi = mid; }
            this.sorted.splice(lo, 1);
        }
        this.ring.push(val);
        let lo = 0, hi = this.sorted.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (this.sorted[mid] < val) lo = mid + 1; else hi = mid; }
        this.sorted.splice(lo, 0, val);
    }
    q(p) {
        const n = this.sorted.length;
        if (n < 100) return Infinity;
        return this.sorted[Math.min(n - 1, Math.floor(p * n))];
    }
}

const IDS = [
    'BENCH_CHAMP_3S',
    'FLAT_6S_TOP25',
    'PYR3A_12S_T65',
    'PYR3A_12S_T50',
    'PYR3A_15S_T65',
    'PYR3A_15S_T50',
    'PYR3A_20S_T65',
    'PYR3A_20S_T50',
    'PYR3A_24S_T65',
    'PYR3A_24S_T50',
    'PYR3A_30S_T65',
    'PYR3A_30S_T50',
    'PYR_HT_12S_T50',
    'PYR_HT_16S_T50',
    'PYR_HT_20S_T50'
];

function evalWide(sp, dates, startIdx, detailed = false) {
    const N = sp.length;
    const H = new Int32Array(N), T = new Int32Array(N), S = new Int32Array(N);
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        H[i] = Math.floor(sp[i] / 10);
        T[i] = sp[i] % 10;
        S[i] = (H[i] + T[i]) % 10;
        drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };
    }

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const o4H = new Map(), o4T = new Map();
    const incM4 = (mp, key, d) => { let b = mp.get(key); if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; mp.set(key, b); } b.tot++; b.cnt[d]++; };

    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const ema5H = new Float64Array(10).fill(0.1), ema30H = new Float64Array(10).fill(0.1);
    const ema7H = new Float64Array(10).fill(0.1), ema60H = new Float64Array(10).fill(0.1);
    const ema10H = new Float64Array(10).fill(0.1), ema90H = new Float64Array(10).fill(0.1);
    const ema5T = new Float64Array(10).fill(0.1), ema30T = new Float64Array(10).fill(0.1);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema10T = new Float64Array(10).fill(0.1), ema90T = new Float64Array(10).fill(0.1);
    const ema5S = new Float64Array(10).fill(0.1), ema30S = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema10S = new Float64Array(10).fill(0.1), ema90S = new Float64Array(10).fill(0.1);
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;

    const qMSpd = new RollingQuantile(730);
    const qHTSpd = new RollingQuantile(730);

    const mk = () => ({
        n: 0, w: 0, profW: 0, kSum: 0, st: 0, pay: 0, expPay: 0, varPay: 0,
        curL: 0, maxL: 0, eq: 0, pk: 0, dd: 0, top3: [],
        disc: detailed ? { st: 0, pay: 0 } : null,
        hold: detailed ? { st: 0, pay: 0 } : null,
        y26:  detailed ? { st: 0, pay: 0 } : null,
        byQ:  detailed ? new Map() : null,
        byY:  detailed ? new Map() : null
    });
    const M = Object.fromEntries(IDS.map(id => [id, mk()]));

    const rec = (m, dStr, K, hit, st, pay, sq) => {
        if (K <= 0 || st <= 0) return;
        m.n++; m.kSum += K; m.st += st; m.pay += pay;
        const mu = 0.84 * st;
        m.expPay += mu; m.varPay += Math.max(0, (PAYOUT * PAYOUT * sq) / 100 - mu * mu);
        if (hit) {
            m.w++;
            if (pay >= st - 1e-6) m.profW++;
            m.curL = 0;
            if (detailed && pay > 0) {
                m.top3.push(pay);
                if (m.top3.length > 3) { m.top3.sort((a, b) => b - a); m.top3.length = 3; }
            }
        } else {
            m.curL++; if (m.curL > m.maxL) m.maxL = m.curL;
        }
        m.eq += pay - st;
        if (m.eq > m.pk) m.pk = m.eq;
        if (m.pk - m.eq > m.dd) m.dd = m.pk - m.eq;
        if (detailed) {
            const yr = dStr.slice(0, 4);
            const seg = yr <= '2018' ? m.disc : m.hold;
            seg.st += st; seg.pay += pay;
            if (yr === '2026') { m.y26.st += st; m.y26.pay += pay; }
            const qk = `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`;
            let qo = m.byQ.get(qk); if (!qo) { qo = { st: 0, pay: 0 }; m.byQ.set(qk, qo); } qo.st += st; qo.pay += pay;
            let yo = m.byY.get(yr); if (!yo) { yo = { st: 0, pay: 0 }; m.byY.set(yr, yo); } yo.st += st; yo.pay += pay;
        }
    };

    const runPyr = (m, dStr, x, t1, s1, n2, s2, n3, s3, ord) => {
        const used = new Set(t1);
        const t2 = [], t3 = [];
        for (let k = 0; k < 100 && t2.length < n2; k++) if (!used.has(ord[k])) { t2.push(ord[k]); used.add(ord[k]); }
        for (let k = 0; k < 100 && t3.length < n3; k++) if (!used.has(ord[k])) { t3.push(ord[k]); used.add(ord[k]); }
        const K = t1.length + t2.length + t3.length;
        if (K <= 0) return;
        let b1 = BUDGET * s1, b2 = BUDGET * s2, b3 = BUDGET * s3;
        const w1 = t1.length ? Math.min(CAP, b1 / t1.length) : 0;
        const used1 = w1 * t1.length;
        b2 += Math.max(0, b1 - used1);
        const w2 = t2.length ? Math.min(CAP, b2 / t2.length) : 0;
        const w3 = t3.length ? Math.min(CAP, b3 / t3.length) : 0;
        const st = used1 + w2 * t2.length + w3 * t3.length;
        const sq = t1.length * w1 * w1 + t2.length * w2 * w2 + t3.length * w3 * w3;
        let hit = false, pay = 0;
        if (t1.includes(x)) { hit = true; pay = PAYOUT * w1; }
        else if (t2.includes(x)) { hit = true; pay = PAYOUT * w2; }
        else if (t3.includes(x)) { hit = true; pay = PAYOUT * w3; }
        rec(m, dStr, K, hit, st, pay, sq);
    };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], h = H[i], t = T[i], s = S[i], x = sp[i];
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= startIdx) {
            const evLin = scoreDaySignals(ongoing, pitLin, i / 365);
            const linH = new Float64Array(10), linT = new Float64Array(10);
            const b20 = evLin?.exclBayes20 || [];
            const b20Set = new Set();
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                if (Number.isNaN(n)) continue;
                b20Set.add(n);
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
            }
            const zLinH = zNorm(linH), zLinT = zNorm(linT);
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            const b4H = o4H.get(H[i - 3] * 100 + p2H), b4T = o4T.get(T[i - 3] * 100 + p2T);

            const ch3H = new Float64Array(10), ch3T = new Float64Array(10);
            const ch4H = new Float64Array(10), ch4T = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const lGapH = new Float64Array(10), lGapT = new Float64Array(10);
            const hotHM = new Float64Array(10), hotTM = new Float64Array(10), hotSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                ch3H[d] = (o3H[p2H * 10 + d] + 3) / (o3HTot[p2H] + 30);
                ch3T[d] = (o3T[p2T * 10 + d] + 3) / (o3TTot[p2T] + 30);
                ch4H[d] = ((b4H ? b4H.cnt[d] : 0) + 2) / ((b4H ? b4H.tot : 0) + 20);
                ch4T[d] = ((b4T ? b4T.cnt[d] : 0) + 2) / ((b4T ? b4T.tot : 0) + 20);
                gapH[d] = i - lastH[d]; gapT[d] = i - lastT[d];
                lGapH[d] = Math.log(1 + gapH[d]); lGapT[d] = Math.log(1 + gapT[d]);
                hotHM[d] = 0.30 * (ema5H[d] - ema30H[d]) + 0.35 * (ema7H[d] - ema60H[d]) + 0.35 * (ema10H[d] - ema90H[d]);
                hotTM[d] = 0.30 * (ema5T[d] - ema30T[d]) + 0.35 * (ema7T[d] - ema60T[d]) + 0.35 * (ema10T[d] - ema90T[d]);
                hotSM[d] = 0.30 * (ema5S[d] - ema30S[d]) + 0.35 * (ema7S[d] - ema60S[d]) + 0.35 * (ema10S[d] - ema90S[d]);
            }
            const zCh3H = zNorm(ch3H), zCh3T = zNorm(ch3T), zCh4H = zNorm(ch4H), zCh4T = zNorm(ch4T);
            const zGapH = zNorm(gapH), zGapT = zNorm(gapT), zLGapH = zNorm(lGapH), zLGapT = zNorm(lGapT);
            const zHotHM = zNorm(hotHM), zHotTM = zNorm(hotTM), zHotSM = zNorm(hotSM);

            // 3-Axis scores (identical to smoothDe184Service!)
            const asymH = new Float64Array(10), asymTM = new Float64Array(10), keepSM = new Float64Array(10);
            // Pure HT V3 scores (identical to headTailChainService!)
            const scHV3 = new Float64Array(10), scTV3 = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zCh3H[d] - 0.30 * zGapH[d];
                asymTM[d] = -0.40 * zLinT[d] + 0.20 * zCh3T[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                keepSM[d] = -zHotSM[d];
                scHV3[d] = -0.40 * zLinH[d] + 0.20 * zCh3H[d] + 0.10 * zCh4H[d] - 0.20 * zLGapH[d] + 0.15 * zHotHM[d];
                scTV3[d] = -0.35 * zLinT[d] + 0.18 * zCh3T[d] + 0.07 * zCh4T[d] - 0.25 * zHotTM[d] + 0.15 * zLGapT[d];
            }
            const rH = rankAsc10(asymH), rT = rankAsc10(asymTM), rS = rankAsc10(keepSM);
            const rHV3 = rankAsc10(scHV3), rTV3 = rankAsc10(scTV3);

            const kmH = (asymH[rH[7]] + asymH[rH[8]] + asymH[rH[9]]) / 3 - asymH[rH[6]];
            const kmT = (asymTM[rT[7]] + asymTM[rT[8]] + asymTM[rT[9]]) / 3 - asymTM[rT[6]];
            const shM = (hotSM[rS[0]] + hotSM[rS[1]] + hotSM[rS[2]]) / 3;
            const multiSpread = kmH + kmT + shM * 10;

            const rHotTDesc = rankAsc10(Array.from(hotTM, v => -v));
            const top3HotT = (hotTM[rHotTDesc[0]] + hotTM[rHotTDesc[1]] + hotTM[rHotTDesc[2]]) / 3;
            const htMargin = kmH + kmT + top3HotT * 5;

            // Clean continuous 100-number ranking (Pure 3-Axis - B20 penalty — ZERO noisy tie-sort!)
            const zH10 = zNorm(asymH), zT10 = zNorm(asymTM), zS10 = zNorm(keepSM);
            const zHV3_10 = zNorm(scHV3), zTV3_10 = zNorm(scTV3);
            const sc100_3A = new Float64Array(100), sc100_HT = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                const bPen = b20Set.has(n) ? -0.35 : 0;
                sc100_3A[n] = 0.38 * zH10[nh] + 0.34 * zT10[nt] + 0.28 * zS10[ns] + bPen;
                sc100_HT[n] = 0.54 * zHV3_10[nh] + 0.46 * zTV3_10[nt] + bPen;
            }
            const ord3A = rankDesc100(sc100_3A);
            const ordHT = rankDesc100(sc100_HT);

            // Core boxes
            const eh7 = new Set(rH.slice(0, 7)), et8 = new Set(rT.slice(0, 8)), es4 = new Set(rS.slice(0, 4));
            const core3A = [];
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                if (!eh7.has(nh) && !et8.has(nt) && !es4.has(ns) && !b20Set.has(n)) core3A.push(n);
            }
            const core3AUse = core3A.length > 0 ? core3A : ord3A.slice(0, 3);

            const eh8v3 = new Set(rHV3.slice(0, 8)), et8v3 = new Set(rTV3.slice(0, 8));
            const coreHT = [];
            for (let n = 0; n < 100; n++) {
                if (!eh8v3.has(Math.floor(n / 10)) && !et8v3.has(n % 10) && !b20Set.has(n)) coreHT.push(n);
            }
            const coreHTUse = coreHT.length > 0 ? coreHT : ordHT.slice(0, 3);

            const th35 = qMSpd.q(0.35), th50 = qMSpd.q(0.50), th75 = qMSpd.q(0.75);
            const thHT50 = qHTSpd.q(0.50);

            // Benchmark Champ ~3.5s
            if (multiSpread >= th50 && core3A.length > 0) {
                const w = Math.min(CAP, BUDGET / core3A.length);
                const hit = core3A.includes(x);
                rec(M.BENCH_CHAMP_3S, dStr, core3A.length, hit, w * core3A.length, hit ? PAYOUT * w : 0, w * w * core3A.length);
            }
            // Flat Top-6s Top25%
            if (multiSpread >= th75) {
                const top6 = ord3A.slice(0, 6);
                const hit = top6.includes(x);
                rec(M.FLAT_6S_TOP25, dStr, 6, hit, 6, hit ? PAYOUT : 0, 6);
            }
            // 3-Axis Profitable-On-Hit Pyramids (Top 65% & Top 50%)
            if (multiSpread >= th35) {
                runPyr(M.PYR3A_12S_T65, dStr, x, core3AUse, 0.60, 4, 0.25, Math.max(0, 12 - core3AUse.length - 4), 0.15, ord3A);
                runPyr(M.PYR3A_15S_T65, dStr, x, core3AUse, 0.60, 4, 0.20, Math.max(0, 15 - core3AUse.length - 4), 0.20, ord3A);
                runPyr(M.PYR3A_20S_T65, dStr, x, core3AUse, 0.55, 5, 0.20, Math.max(0, 20 - core3AUse.length - 5), 0.25, ord3A);
                runPyr(M.PYR3A_24S_T65, dStr, x, core3AUse, 0.55, 5, 0.15, Math.max(0, 24 - core3AUse.length - 5), 0.30, ord3A);
                runPyr(M.PYR3A_30S_T65, dStr, x, core3AUse, 0.50, 6, 0.15, Math.max(0, 30 - core3AUse.length - 6), 0.35, ord3A);
            }
            if (multiSpread >= th50) {
                runPyr(M.PYR3A_12S_T50, dStr, x, core3AUse, 0.60, 4, 0.25, Math.max(0, 12 - core3AUse.length - 4), 0.15, ord3A);
                runPyr(M.PYR3A_15S_T50, dStr, x, core3AUse, 0.60, 4, 0.20, Math.max(0, 15 - core3AUse.length - 4), 0.20, ord3A);
                runPyr(M.PYR3A_20S_T50, dStr, x, core3AUse, 0.55, 5, 0.20, Math.max(0, 20 - core3AUse.length - 5), 0.25, ord3A);
                runPyr(M.PYR3A_24S_T50, dStr, x, core3AUse, 0.55, 5, 0.15, Math.max(0, 24 - core3AUse.length - 5), 0.30, ord3A);
                runPyr(M.PYR3A_30S_T50, dStr, x, core3AUse, 0.50, 6, 0.15, Math.max(0, 30 - core3AUse.length - 6), 0.35, ord3A);
            }
            // Pure Head-Tail (0% Tổng) Pyramids (Top 50%)
            if (htMargin >= thHT50) {
                runPyr(M.PYR_HT_12S_T50, dStr, x, coreHTUse, 0.60, 4, 0.25, Math.max(0, 12 - coreHTUse.length - 4), 0.15, ordHT);
                runPyr(M.PYR_HT_16S_T50, dStr, x, coreHTUse, 0.60, 4, 0.20, Math.max(0, 16 - coreHTUse.length - 4), 0.20, ordHT);
                runPyr(M.PYR_HT_20S_T50, dStr, x, coreHTUse, 0.55, 5, 0.20, Math.max(0, 20 - coreHTUse.length - 5), 0.25, ordHT);
            }

            qMSpd.push(multiSpread);
            qHTSpd.push(htMargin);
        }

        if (i >= 1) updatePitTracker(pitLin, ongoing, pad2(x), dates[i - 1]);
        if (i >= 2) {
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++;
        }
        if (i >= 3) {
            incM4(o4H, H[i - 3] * 100 + H[i - 2] * 10 + H[i - 1], h);
            incM4(o4T, T[i - 3] * 100 + T[i - 2] * 10 + T[i - 1], t);
        }
        lastH[h] = i; lastT[t] = i;
        for (let d = 0; d < 10; d++) {
            const ih = d === h ? 1 : 0, it = d === t ? 1 : 0, is = d === s ? 1 : 0;
            ema5H[d] = (1 - a5) * ema5H[d] + a5 * ih; ema30H[d] = (1 - a30) * ema30H[d] + a30 * ih;
            ema7H[d] = (1 - a7) * ema7H[d] + a7 * ih; ema60H[d] = (1 - a60) * ema60H[d] + a60 * ih;
            ema10H[d] = (1 - a10) * ema10H[d] + a10 * ih; ema90H[d] = (1 - a90) * ema90H[d] + a90 * ih;
            ema5T[d] = (1 - a5) * ema5T[d] + a5 * it; ema30T[d] = (1 - a30) * ema30T[d] + a30 * it;
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * it; ema60T[d] = (1 - a60) * ema60T[d] + a60 * it;
            ema10T[d] = (1 - a10) * ema10T[d] + a10 * it; ema90T[d] = (1 - a90) * ema90T[d] + a90 * it;
            ema5S[d] = (1 - a5) * ema5S[d] + a5 * is; ema30S[d] = (1 - a30) * ema30S[d] + a30 * is;
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * is; ema60S[d] = (1 - a60) * ema60S[d] + a60 * is;
            ema10S[d] = (1 - a10) * ema10S[d] + a10 * is; ema90S[d] = (1 - a90) * ema90S[d] + a90 * is;
        }
    }

    const fin = (m) => {
        const z = m.varPay > 0 ? (m.pay - m.expPay) / Math.sqrt(m.varPay) : 0;
        const prof = m.pay - m.st, roi = m.st > 0 ? (prof / m.st) * 100 : 0;
        const out = {
            n: m.n, avgK: m.n ? m.kSum / m.n : 0, wr: m.n ? (m.w / m.n) * 100 : 0,
            profHitPct: m.w ? (m.profW / m.w) * 100 : 0,
            z, prof, roi, maxL: m.maxL, dd: m.dd
        };
        if (detailed) {
            const trimPay = m.pay - m.top3.reduce((a, b) => a + b, 0);
            out.trim3 = m.st ? ((trimPay - m.st) / m.st) * 100 : 0;
            out.dRoi = m.disc.st ? ((m.disc.pay - m.disc.st) / m.disc.st) * 100 : 0;
            out.hRoi = m.hold.st ? ((m.hold.pay - m.hold.st) / m.hold.st) * 100 : 0;
            out.y26Roi = m.y26.st ? ((m.y26.pay - m.y26.st) / m.y26.st) * 100 : 0;
            const qArr = [...m.byQ.values()];
            out.pctQ = qArr.length ? (qArr.filter(v => v.pay > v.st).length / qArr.length) * 100 : 0;
            const yEntries = [...m.byY.entries()];
            out.posY = yEntries.filter(([, v]) => v.pay > v.st).length;
            out.pos2026 = yEntries.filter(([y, v]) => y >= '2020' && v.pay > v.st).length;
            out.cal = m.dd > 0 ? (prof / Math.max(1, yEntries.length)) / m.dd : 0;
        }
        return out;
    };
    return Object.fromEntries(IDS.map(id => [id, fin(M[id])]));
}

(async () => {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const sp = Int32Array.from(raw.map(r => parseInt(String(r.special).trim().slice(-2), 10)));
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    const real = evalWide(sp, dates, startIdx, true);

    const N_PERM = 80, N_IID = 40;
    const rngP = mulberry32(202612071), rngI = mulberry32(202612072);
    const permZs = Object.fromEntries(IDS.map(id => [id, []]));
    const permRois = Object.fromEntries(IDS.map(id => [id, []]));
    const iidZs = Object.fromEntries(IDS.map(id => [id, []]));
    const iidRois = Object.fromEntries(IDS.map(id => [id, []]));

    for (let k = 0; k < N_PERM; k++) {
        const res = evalWide(shuffleInt32(sp, rngP), dates, startIdx, false);
        for (const id of IDS) { permZs[id].push(res[id].z); permRois[id].push(res[id].roi); }
    }
    for (let k = 0; k < N_IID; k++) {
        const syn = new Int32Array(N);
        for (let i = 0; i < N; i++) syn[i] = Math.floor(rngI() * 100);
        const res = evalWide(syn, dates, startIdx, false);
        for (const id of IDS) { iidZs[id].push(res[id].z); iidRois[id].push(res[id].roi); }
    }

    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    const sd = a => { const m = avg(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };

    console.log('=== KIỂM TOÁN 80 HOÁN VỊ & 40 i.i.d. — DÀN MỞ RỘNG 10s→30s (MỌI SỐ TRÚNG ĐỀU LÃI · 1:84) ===');
    console.log('  Chế độ          | Kỳ  (K)   | Trúng% | LãiHit | Thực z | 20Y 1:84 (T3)   | Disc/Hold/26  | Q%  Năm+(20-26) | ML  Cal  | Vượt HV (p_HV)  | HV ROI  | i.i.d. z / ROI');
    for (const id of IDS) {
        const r = real[id];
        const beat = permZs[id].filter(z => r.z > z).length;
        const pHV = (N_PERM - beat + 1) / (N_PERM + 1);
        console.log(
            `  ${id.padEnd(15)} | ${String(r.n).padStart(4)}(${r.avgK.toFixed(1).padStart(4)}) | ${r.wr.toFixed(1).padStart(5)}% | ${r.profHitPct.toFixed(0).padStart(5)}% | ${fmtS(r.z, 2).padStart(6)} | ${fmtS(r.roi, 1).padStart(6)}% (${fmtS(r.trim3, 1).padStart(5)}) | ${fmtS(r.dRoi, 0).padStart(4)}/${fmtS(r.hRoi, 0).padStart(4)}/${fmtS(r.y26Roi, 0).padStart(4)}% | ${r.pctQ.toFixed(0).padStart(2)}% ${String(r.posY).padStart(2)}/20(${r.pos2026}/7) | ${String(r.maxL).padStart(3)} ${r.cal.toFixed(3)}| ${String(beat).padStart(2)}/${N_PERM} (${pHV.toFixed(4)}) | ${fmtS(avg(permRois[id]), 1).padStart(6)}% | ${fmtS(avg(iidZs[id]), 2)}±${sd(iidZs[id]).toFixed(2)} (${fmtS(avg(iidRois[id]), 1)}%)`
        );
    }
    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})();
