#!/usr/bin/env node
'use strict';

/**
 * KIỂM TOÁN HOÁN VỊ 80 VÒNG & MÔ PHỎNG NGẪU NHIÊN 40 VÒNG CHO BỘ THUẦN ĐẦU–ĐÍT PRO V3 (0% TỔNG · 1:84)
 * ----------------------------------------------------------------------------------------------------
 * Đánh giá trung thực trên 20 năm (2007–2026 · 7.181 kỳ Strict-PIT):
 *   1. CHỈ LOẠI ĐẦU (Head-Only):
 *      - H_V3_9_All   : Loại 9 Đầu (giữ 10s · 100% kỳ)
 *      - H_V3_9_Top50 : Loại 9 Đầu (giữ 10s · Lọc Biên Đầu V3 Top 50%)
 *      - H_V3_9_Top25 : Loại 9 Đầu (giữ 10s · Lọc Biên Đầu V3 Top 25%)
 *      - H_V3_3_All   : Loại 3 Đầu gan/lạnh (giữ 70s · kiểm định độ chính xác Đầu riêng)
 *   2. CHỈ LOẠI ĐÍT (Tail-Only):
 *      - T_V3_3_All   : Loại 3 Đít nóng/bùng nổ 4N (giữ 70s · kiểm định độ chính xác Đít riêng)
 *      - T_V3_9_Top50 : Loại 9 Đít (giữ 10s · Lọc Biên Đít V3 Top 50%)
 *      - T_V3_9_Top25 : Loại 9 Đít (giữ 10s · Lọc Biên Đít V3 Top 25%)
 *      - T_V3_8_Top50 : Loại 8 Đít (giữ 20s · Lọc Biên Đít V3 Top 50%)
 *   3. GỘP THUẦN ĐẦU + ĐÍT (0% TỔNG · 100% ĐẦU × ĐÍT):
 *      - HT_V3_78_50      : 7Đ+8T (6s) · Lọc Biên Đ–T V3 Top 50% (1M/số)
 *      - HT_V3_88_50      : 8Đ+8T (4s) · Lọc Biên Đ–T V3 Top 50% (1M/số)
 *      - HT_V3_89_25      : 8Đ+9T (2s) · Lọc Biên Đ–T V3 Top 25% (1M/số)
 *      - HT_V3_78B_50_FB  : 7Đ+8T+B20 (~5.6s) · Ngân sách 10M/ngày · Top 50%
 *      - HT_V3_88B_50_FB  : 8Đ+8T+B20 (~3.7s) · Ngân sách 10M/ngày · Top 50%
 *      - HT_V3_88B_35_FB  : 8Đ+8T+B20 (~3.7s) · Ngân sách 10M/ngày · Top 35%
 *      - HT_V3_CS_6_9_50  : Lõi–Lót Thuần Đ–T (70% 7Đ+8T + 30% 7Đ+7T = 9s · 10M/ngày) · Top 50%
 */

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

function zNorm10(arr) {
    let s = 0; for (let i = 0; i < 10; i++) s += arr[i];
    const m = s / 10;
    let v = 0; for (let i = 0; i < 10; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 10) || 1;
    const out = new Float64Array(10);
    for (let i = 0; i < 10; i++) out[i] = (arr[i] - m) / sd;
    return out;
}
function rankAsc10(arr) {
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (arr[a] - arr[b]) || (a - b));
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
    'H_V3_3_All',
    'H_V3_9_All',
    'H_V3_9_Top50',
    'H_V3_9_Top25',
    'T_V3_3_All',
    'T_V3_8_Top50',
    'T_V3_9_Top50',
    'T_V3_9_Top25',
    'HT_V3_78_50',
    'HT_V3_88_50',
    'HT_V3_89_25',
    'HT_V3_78B_50_FB',
    'HT_V3_88B_50_FB',
    'HT_V3_88B_35_FB',
    'HT_V3_CS_6_9_50'
];

function evalHTV3(sp, dates, startIdx, detailed = false) {
    const N = sp.length;
    const H = new Int32Array(N), T = new Int32Array(N);
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        H[i] = Math.floor(sp[i] / 10);
        T[i] = sp[i] % 10;
        drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };
    }

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const o4H = new Map(), o4T = new Map();
    const incM4 = (mp, key, d) => { let b = mp.get(key); if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; mp.set(key, b); } b.tot++; b.cnt[d]++; };

    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const burst4T = new Int32Array(10);
    const ema5H = new Float64Array(10).fill(0.1), ema30H = new Float64Array(10).fill(0.1);
    const ema7H = new Float64Array(10).fill(0.1), ema60H = new Float64Array(10).fill(0.1);
    const ema10H = new Float64Array(10).fill(0.1), ema90H = new Float64Array(10).fill(0.1);
    const ema5T = new Float64Array(10).fill(0.1), ema30T = new Float64Array(10).fill(0.1);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema10T = new Float64Array(10).fill(0.1), ema90T = new Float64Array(10).fill(0.1);
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;

    const qHM = new RollingQuantile(730), qTM = new RollingQuantile(730), qHTM = new RollingQuantile(730), qTHot = new RollingQuantile(730);

    const mk = () => ({
        n: 0, w: 0, kSum: 0, st: 0, pay: 0, expPay: 0, varPay: 0, curL: 0, maxL: 0, eq: 0, pk: 0, dd: 0,
        disc: detailed ? { st:0, pay:0 } : null,
        hold: detailed ? { st:0, pay:0 } : null,
        y26:  detailed ? { st:0, pay:0 } : null,
        byY:  detailed ? new Map() : null
    });
    const M = Object.fromEntries(IDS.map(id => [id, mk()]));

    const rec = (m, dStr, K, win, st = null, pay = null, sq = null) => {
        if (K <= 0 || K > 81) return;
        const sDay = st == null ? K : st;
        const pDay = pay == null ? (win ? 84 : 0) : pay;
        const qDay = sq == null ? K : sq;
        m.n++; m.kSum += K; m.st += sDay; m.pay += pDay;
        const mu = 0.84 * sDay;
        m.expPay += mu; m.varPay += Math.max(0, (84 * 84 * qDay) / 100 - mu * mu);
        if (win) { m.w++; m.curL = 0; } else { m.curL++; if (m.curL > m.maxL) m.maxL = m.curL; }
        m.eq += pDay - sDay; if (m.eq > m.pk) m.pk = m.eq; if (m.pk - m.eq > m.dd) m.dd = m.pk - m.eq;
        if (detailed) {
            const yr = dStr.slice(0, 4);
            const seg = yr <= '2018' ? m.disc : m.hold;
            seg.st += sDay; seg.pay += pDay;
            if (yr === '2026') { m.y26.st += sDay; m.y26.pay += pDay; }
            let yo = m.byY.get(yr); if (!yo) { yo = { st:0, pay:0 }; m.byY.set(yr, yo); }
            yo.st += sDay; yo.pay += pDay;
        }
    };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], h = H[i], t = T[i], x = sp[i];
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        const evLin = scoreDaySignals(ongoing, pitLin, i / 365);

        if (i >= startIdx) {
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
            const zLinH = zNorm10(linH), zLinT = zNorm10(linT);
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            const b4H = o4H.get(H[i - 3] * 100 + p2H), b4T = o4T.get(T[i - 3] * 100 + p2T);

            const ch3H = new Float64Array(10), ch3T = new Float64Array(10);
            const ch4H = new Float64Array(10), ch4T = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const lGapH = new Float64Array(10), lGapT = new Float64Array(10);
            const hotHM = new Float64Array(10), hotTM = new Float64Array(10);
            const b4ArrT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                ch3H[d] = (o3H[p2H * 10 + d] + 3) / (o3HTot[p2H] + 30);
                ch3T[d] = (o3T[p2T * 10 + d] + 3) / (o3TTot[p2T] + 30);
                ch4H[d] = ((b4H ? b4H.cnt[d] : 0) + 2) / ((b4H ? b4H.tot : 0) + 20);
                ch4T[d] = ((b4T ? b4T.cnt[d] : 0) + 2) / ((b4T ? b4T.tot : 0) + 20);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                lGapH[d] = Math.log(1 + gapH[d]);
                lGapT[d] = Math.log(1 + gapT[d]);
                hotHM[d] = 0.30 * (ema5H[d] - ema30H[d]) + 0.35 * (ema7H[d] - ema60H[d]) + 0.35 * (ema10H[d] - ema90H[d]);
                hotTM[d] = 0.30 * (ema5T[d] - ema30T[d]) + 0.35 * (ema7T[d] - ema60T[d]) + 0.35 * (ema10T[d] - ema90T[d]);
                b4ArrT[d] = burst4T[d];
            }
            const zCh3H = zNorm10(ch3H), zCh3T = zNorm10(ch3T);
            const zCh4H = zNorm10(ch4H), zCh4T = zNorm10(ch4T);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
            const zLGapH = zNorm10(lGapH), zLGapT = zNorm10(lGapT);
            const zHotHM = zNorm10(hotHM), zHotTM = zNorm10(hotTM), zB4T = zNorm10(b4ArrT);

            // Exact Pro V3 Head & Tail Scores + V2 Separation Margin (0% Tổng!)
            const scH = new Float64Array(10), scT = new Float64Array(10);
            const v2H = new Float64Array(10), v2T = new Float64Array(10);
            const pureH = new Float64Array(10), pureT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                v2H[d] = -0.45 * zLinH[d] + 0.25 * zCh3H[d] - 0.30 * zGapH[d];
                v2T[d] = -0.40 * zLinT[d] + 0.20 * zCh3T[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                scH[d] = -0.40 * zLinH[d] + 0.20 * zCh3H[d] + 0.10 * zCh4H[d] - 0.20 * zLGapH[d] + 0.15 * zHotHM[d];
                scT[d] = -0.35 * zLinT[d] + 0.18 * zCh3T[d] + 0.07 * zCh4T[d] - 0.25 * zHotTM[d] + 0.15 * zLGapT[d];
                pureH[d] = -0.55 * zLGapH[d] + 0.45 * zHotHM[d];
                pureT[d] = 0.35 * zLGapT[d] - 0.50 * zHotTM[d] - 0.15 * zB4T[d];
            }
            const rH = rankAsc10(scH), rT = rankAsc10(scT);
            const rHV2 = rankAsc10(v2H), rTV2 = rankAsc10(v2T);
            const rPH = rankAsc10(pureH), rPT = rankAsc10(pureT);

            // V2 separation margins (stronger top-3 separation!)
            const hMargin = (v2H[rHV2[7]] + v2H[rHV2[8]] + v2H[rHV2[9]]) / 3 - v2H[rHV2[6]];
            const tMargin = (v2T[rTV2[7]] + v2T[rTV2[8]] + v2T[rTV2[9]]) / 3 - v2T[rTV2[6]];
            const rHotTDesc = rankAsc10(Array.from(hotTM, v => -v));
            const top3HotT = (hotTM[rHotTDesc[0]] + hotTM[rHotTDesc[1]] + hotTM[rHotTDesc[2]]) / 3;
            const htMargin = hMargin + tMargin + top3HotT * 5;

            const thHM50 = qHM.q(0.50), thHM75 = qHM.q(0.75);
            const thTM50 = qTM.q(0.50), thTM75 = qTM.q(0.75);
            const thTHot50 = qTHot.q(0.50);
            const thHTM50 = qHTM.q(0.50), thHTM65 = qHTM.q(0.65), thHTM75 = qHTM.q(0.75);

            // 1. Head-only
            rec(M.H_V3_3_All, dStr, 70, !rPH.slice(0, 3).includes(h));
            rec(M.H_V3_9_All, dStr, 10, !rH.slice(0, 9).includes(h));
            if (hMargin >= thHM50) rec(M.H_V3_9_Top50, dStr, 10, !rH.slice(0, 9).includes(h));
            if (hMargin >= thHM75) rec(M.H_V3_9_Top25, dStr, 10, !rH.slice(0, 9).includes(h));

            // 2. Tail-only
            rec(M.T_V3_3_All, dStr, 70, !rPT.slice(0, 3).includes(t));
            if (top3HotT >= thTHot50) rec(M.T_V3_8_Top50, dStr, 20, !rT.slice(0, 8).includes(t));
            if (tMargin >= thTM50) rec(M.T_V3_9_Top50, dStr, 10, !rT.slice(0, 9).includes(t));
            if (tMargin >= thTM75) rec(M.T_V3_9_Top25, dStr, 10, !rT.slice(0, 9).includes(t));

            // 3. Pure 2-Axis Head + Tail (0% Tổng)
            const runHT = (m, eH, eT, pruneB20 = false, fixedB = 0) => {
                const eh = new Set(rH.slice(0, eH)), et = new Set(rT.slice(0, eT));
                const kept = [];
                for (let n = 0; n < 100; n++) {
                    if (!eh.has(Math.floor(n / 10)) && !et.has(n % 10) && (!pruneB20 || !b20Set.has(n))) kept.push(n);
                }
                const K = kept.length; if (K <= 0) return;
                const win = kept.includes(x);
                if (fixedB > 0) {
                    const w = Math.min(3.5, fixedB / K);
                    rec(m, dStr, K, win, w * K, win ? 84 * w : 0, w * w * K);
                } else rec(m, dStr, K, win);
            };
            if (htMargin >= thHTM50) {
                runHT(M.HT_V3_78_50, 7, 8, false, 0);
                runHT(M.HT_V3_88_50, 8, 8, false, 0);
                runHT(M.HT_V3_78B_50_FB, 7, 8, true, 10);
                runHT(M.HT_V3_88B_50_FB, 8, 8, true, 10);
                // Core-Sat 6s/9s pure HT
                const eh7 = new Set(rH.slice(0, 7)), et7 = new Set(rT.slice(0, 7)), et8 = new Set(rT.slice(0, 8));
                const core6 = [], sat3 = [];
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10;
                    if (eh7.has(nh) || et7.has(nt)) continue;
                    if (!et8.has(nt)) core6.push(n); else sat3.push(n);
                }
                const cW = 7.0 / 6, sW = 3.0 / 3;
                const hit = core6.includes(x) || sat3.includes(x);
                const pay = core6.includes(x) ? 84 * cW : (sat3.includes(x) ? 84 * sW : 0);
                rec(M.HT_V3_CS_6_9_50, dStr, 9, hit, 10.0, pay, 6 * cW * cW + 3 * sW * sW);
            }
            if (htMargin >= thHTM65) runHT(M.HT_V3_88B_35_FB, 8, 8, true, 10);
            if (htMargin >= thHTM75) runHT(M.HT_V3_89_25, 8, 9, false, 0);

            qHM.push(hMargin); qTM.push(tMargin); qHTM.push(htMargin); qTHot.push(top3HotT);
        }

        updatePitTracker(pitLin, ongoing, pad2(x), i >= 1 ? dates[i - 1] : '');
        if (i >= 2) {
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++;
        }
        if (i >= 3) {
            incM4(o4H, H[i - 3] * 100 + H[i - 2] * 10 + H[i - 1], h);
            incM4(o4T, T[i - 3] * 100 + T[i - 2] * 10 + T[i - 1], t);
        }
        lastH[h] = i; lastT[t] = i;
        burst4T[t]++; if (i >= 4) burst4T[T[i - 4]]--;
        for (let d = 0; d < 10; d++) {
            const ih = d === h ? 1 : 0, it = d === t ? 1 : 0;
            ema5H[d] = (1 - a5) * ema5H[d] + a5 * ih; ema30H[d] = (1 - a30) * ema30H[d] + a30 * ih;
            ema7H[d] = (1 - a7) * ema7H[d] + a7 * ih; ema60H[d] = (1 - a60) * ema60H[d] + a60 * ih;
            ema10H[d] = (1 - a10) * ema10H[d] + a10 * ih; ema90H[d] = (1 - a90) * ema90H[d] + a90 * ih;
            ema5T[d] = (1 - a5) * ema5T[d] + a5 * it; ema30T[d] = (1 - a30) * ema30T[d] + a30 * it;
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * it; ema60T[d] = (1 - a60) * ema60T[d] + a60 * it;
            ema10T[d] = (1 - a10) * ema10T[d] + a10 * it; ema90T[d] = (1 - a90) * ema90T[d] + a90 * it;
        }
    }

    const fin = (m) => {
        const z = m.varPay > 0 ? (m.pay - m.expPay) / Math.sqrt(m.varPay) : 0;
        const prof = m.pay - m.st, roi = m.st > 0 ? (prof / m.st) * 100 : 0;
        const out = { ...m, z, p: pFromZ(z), prof, roi, avgK: m.n ? m.kSum / m.n : 0, wr: m.n ? (m.w / m.n) * 100 : 0 };
        if (detailed) {
            out.dRoi = m.disc.st ? ((m.disc.pay - m.disc.st) / m.disc.st) * 100 : 0;
            out.hRoi = m.hold.st ? ((m.hold.pay - m.hold.st) / m.hold.st) * 100 : 0;
            out.y26Roi = m.y26.st ? ((m.y26.pay - m.y26.st) / m.y26.st) * 100 : 0;
            out.posY = [...m.byY.values()].filter(v => v.pay > v.st).length;
        }
        return out;
    };
    return Object.fromEntries(IDS.map(id => [id, fin(M[id])]));
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const sp = new Int32Array(raw.map(r => parseInt(String(r.special).trim().slice(-2), 10)));
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    const real = evalHTV3(sp, dates, startIdx, true);

    const PERMS = 80, NULLS = 40;
    const pZ = Object.fromEntries(IDS.map(id => [id, []]));
    const pR = Object.fromEntries(IDS.map(id => [id, []]));
    const nZ = Object.fromEntries(IDS.map(id => [id, []]));

    const rngP = mulberry32(2026120701);
    for (let r = 0; r < PERMS; r++) {
        const o = evalHTV3(shuffleInt32(sp, rngP), dates, startIdx, false);
        for (const id of IDS) { pZ[id].push(o[id].z); pR[id].push(o[id].roi); }
    }
    const rngN = mulberry32(2026120702);
    const syn = new Int32Array(N);
    for (let r = 0; r < NULLS; r++) {
        for (let i = 0; i < N; i++) syn[i] = Math.floor(rngN() * 100);
        const o = evalHTV3(syn, dates, startIdx, false);
        for (const id of IDS) nZ[id].push(o[id].z);
    }

    const stArr = (arr, rv) => {
        const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
        const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
        const ge = arr.filter(v => v >= rv).length;
        return { mean, sd, ge, p: (ge + 1) / (arr.length + 1) };
    };

    console.log('=== KIỂM TOÁN 80 HOÁN VỊ & 40 i.i.d. CHO THUẦN ĐẦU / THUẦN ĐÍT / GỘP ĐẦU–ĐÍT PRO V3 (0% TỔNG · 1:84) ===');
    console.log('  Phương pháp     | Kỳ  (K)   | Đúng% | Thực z  | 20Y 1:84 (Disc/Hold/26)     | Năm+ | ML  | HV z (mean±sd)  | Vượt HV (p_HV) | i.i.d. z');
    for (const id of IDS) {
        const v = real[id];
        const pz = stArr(pZ[id], v.z), nz = stArr(nZ[id], v.z);
        console.log(`  ${id.padEnd(16)}| ${String(v.n).padStart(4)}(${v.avgK.toFixed(1).padStart(4)}) | ${v.wr.toFixed(1).padStart(5)}% | ${fmtS(v.z,2).padStart(7)} | ${fmtS(v.roi,1).padStart(6)}% (${fmtS(v.dRoi,0).padStart(4)}/${fmtS(v.hRoi,0).padStart(4)}/${fmtS(v.y26Roi,0).padStart(4)}%) | ${String(v.posY).padStart(2)}/20| ${String(v.maxL).padStart(3)} | ${fmtS(pz.mean,2).padStart(6)} ± ${pz.sd.toFixed(2).padEnd(6)} | ${String(PERMS - pz.ge).padStart(2)}/${PERMS} (${pz.p.toFixed(4)}) | ${fmtS(nz.mean,2)}±${nz.sd.toFixed(2)}`);
    }

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
