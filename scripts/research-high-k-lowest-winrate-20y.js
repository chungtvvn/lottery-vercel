/**
 * RESEARCH v2: HIGH-K, LOWEST-WINRATE BASE METHODS (A) -> APPLY A', B (<=50s), C (>=50s)
 * ---------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1), 20 năm (2007–2026), tỷ lệ 1 ăn 84.
 * Sử dụng ĐÚNG nguồn tín hiệu PIT thực tế (evLin.exclBayes20 + Pro V3 Head/Tail + Ordered Chains 2–6N + EMA/Gap/Burst4).
 * Kiểm định đầy đủ: Discovery (2007–2018) vs Holdout (2019–2026) + 80 hoán vị Monte Carlo.
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

const PAYOUT_84 = 84;

function pad2(v) { return String(v).padStart(2, '0'); }
function zNorm10(arr) {
    let m = 0; for (let i = 0; i < 10; i++) m += arr[i]; m /= 10;
    let v = 0; for (let i = 0; i < 10; i++) { const d = arr[i] - m; v += d * d; }
    const s = Math.sqrt(v / 10) || 1;
    const o = new Float64Array(10);
    for (let i = 0; i < 10; i++) o[i] = (arr[i] - m) / s;
    return o;
}
function rankAsc10(sc) { return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (sc[a] - sc[b]) || (a - b)); }
function rankDesc10(sc) { return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (sc[b] - sc[a]) || (a - b)); }

class OrderedCounter {
    constructor() { this.map = new Map(); }
    get(code) { return this.map.get(code) || null; }
    inc(code, nextDigit) {
        let b = this.map.get(code);
        if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; this.map.set(code, b); }
        b.tot++; b.cnt[nextDigit]++;
    }
}
function encodePrefix(arr, endIdx, pLen) {
    let code = 0;
    for (let k = endIdx - pLen + 1; k <= endIdx; k++) code = code * 10 + arr[k];
    return code;
}
class RollingQuantile {
    constructor(cap = 730) { this.cap = cap; this.buf = []; }
    push(v) { this.buf.push(v); if (this.buf.length > this.cap) this.buf.shift(); }
    quantile(q) {
        if (this.buf.length < 30) return -Infinity;
        const s = [...this.buf].sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
    }
}

function createStat() {
    return {
        all: { n: 0, kSum: 0, w: 0, expW: 0, expV: 0, st: 0, pay: 0, skip75: 0, years: new Map(), curL: 0, maxL: 0, curW: 0, maxW: 0 },
        disc: { n: 0, kSum: 0, w: 0, expW: 0, expV: 0, st: 0, pay: 0 },
        hold: { n: 0, kSum: 0, w: 0, expW: 0, expV: 0, st: 0, pay: 0 },
        y26: { n: 0, kSum: 0, w: 0, st: 0, pay: 0 },
        rawAll: { n: 0, kSum: 0, w: 0, expW: 0, expV: 0 },
        rawDisc: { n: 0, kSum: 0, w: 0, expW: 0, expV: 0 },
        rawHold: { n: 0, kSum: 0, w: 0, expW: 0, expV: 0 }
    };
}

function rec(st, y, K, isWin, maxExcl = 76) {
    const p = K / 100;
    const isDisc = y <= '2018';
    if (K > 0 && K < 100) {
        st.rawAll.n++; st.rawAll.kSum += K; if (isWin) st.rawAll.w++; st.rawAll.expW += p; st.rawAll.expV += p * (1 - p);
        const rb = isDisc ? st.rawDisc : st.rawHold;
        rb.n++; rb.kSum += K; if (isWin) rb.w++; rb.expW += p; rb.expV += p * (1 - p);
    }
    if (K <= 0) return;
    if (K >= maxExcl) { st.all.skip75++; return; }

    const pay = isWin ? PAYOUT_84 : 0;
    const a = st.all;
    a.n++; a.kSum += K; if (isWin) a.w++; a.expW += p; a.expV += p * (1 - p);
    a.st += K; a.pay += pay;
    if (isWin) { a.curW++; a.curL = 0; if (a.curW > a.maxW) a.maxW = a.curW; }
    else { a.curL++; a.curW = 0; if (a.curL > a.maxL) a.maxL = a.curL; }
    let yo = a.years.get(y); if (!yo) { yo = { st: 0, pay: 0 }; a.years.set(y, yo); }
    yo.st += K; yo.pay += pay;

    const b = isDisc ? st.disc : st.hold;
    b.n++; b.kSum += K; if (isWin) b.w++; b.expW += p; b.expV += p * (1 - p); b.st += K; b.pay += pay;
    if (y === '2026') { st.y26.n++; st.y26.kSum += K; if (isWin) st.y26.w++; st.y26.st += K; st.y26.pay += pay; }
}

function summarize(st) {
    const a = st.all, ra = st.rawAll;
    const rawK = ra.n ? ra.kSum / ra.n : 0;
    const rawWR = ra.n ? (ra.w / ra.n) * 100 : 0;
    const rawZ = ra.expV > 0 ? (ra.w - ra.expW) / Math.sqrt(ra.expV) : 0;
    const rawDiscZ = st.rawDisc.expV > 0 ? (st.rawDisc.w - st.rawDisc.expW) / Math.sqrt(st.rawDisc.expV) : 0;
    const rawHoldZ = st.rawHold.expV > 0 ? (st.rawHold.w - st.rawHold.expW) / Math.sqrt(st.rawHold.expV) : 0;
    const avgK = a.n ? a.kSum / a.n : 0;
    const wr = a.n ? (a.w / a.n) * 100 : 0;
    const z = a.expV > 0 ? (a.w - a.expW) / Math.sqrt(a.expV) : 0;
    const roi = a.st ? ((a.pay - a.st) / a.st) * 100 : 0;
    const dRoi = st.disc.st ? ((st.disc.pay - st.disc.st) / st.disc.st) * 100 : 0;
    const hRoi = st.hold.st ? ((st.hold.pay - st.hold.st) / st.hold.st) * 100 : 0;
    const r26 = st.y26.st ? ((st.y26.pay - st.y26.st) / st.y26.st) * 100 : 0;
    const posY = [...a.years.values()].filter(v => v.pay > v.st).length;
    return {
        rawN: ra.n, rawK, rawWR, rawLift: rawWR - rawK, rawZ, rawDiscZ, rawHoldZ,
        n: a.n, skip75: a.skip75, avgK, wr, lift: wr - avgK, z, roi, dRoi, hRoi, r26,
        posY, totY: a.years.size, maxW: a.maxW, maxL: a.maxL
    };
}
function fmtS(v, d = 1) { return (v >= 0 ? '+' : '') + v.toFixed(d); }

(async () => {
    await lotteryService.loadRawData();
    const rawAll = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    rawAll.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = rawAll.length;
    const dates = rawAll.map(r => String(r.date).slice(0, 10));
    const specials = new Int32Array(N), H = new Int32Array(N), T = new Int32Array(N), S = new Int32Array(N);
    const drawsLinear = new Array(N);
    for (let i = 0; i < N; i++) {
        const num = parseInt(String(rawAll[i].special).trim().slice(-2), 10);
        specials[i] = num; H[i] = Math.floor(num / 10); T[i] = num % 10; S[i] = (H[i] + T[i]) % 10;
        drawsLinear[i] = { iso: dates[i], special: pad2(num) };
    }

    const pitLin = createPitTracker();
    const mkE = () => new Float64Array(10).fill(0.1);
    const ema = {
        e5H: mkE(), e30H: mkE(), e7H: mkE(), e60H: mkE(), e10H: mkE(), e90H: mkE(),
        e5T: mkE(), e30T: mkE(), e7T: mkE(), e60T: mkE(), e10T: mkE(), e90T: mkE(),
        e5S: mkE(), e30S: mkE(), e7S: mkE(), e60S: mkE(), e10S: mkE(), e90S: mkE()
    };
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const updE = (h, t, s) => {
        for (let d = 0; d < 10; d++) {
            const ih = d === h ? 1 : 0, it = d === t ? 1 : 0, is = d === s ? 1 : 0;
            ema.e5H[d] = (1 - a5) * ema.e5H[d] + a5 * ih; ema.e30H[d] = (1 - a30) * ema.e30H[d] + a30 * ih;
            ema.e7H[d] = (1 - a7) * ema.e7H[d] + a7 * ih; ema.e60H[d] = (1 - a60) * ema.e60H[d] + a60 * ih;
            ema.e10H[d] = (1 - a10) * ema.e10H[d] + a10 * ih; ema.e90H[d] = (1 - a90) * ema.e90H[d] + a90 * ih;
            ema.e5T[d] = (1 - a5) * ema.e5T[d] + a5 * it; ema.e30T[d] = (1 - a30) * ema.e30T[d] + a30 * it;
            ema.e7T[d] = (1 - a7) * ema.e7T[d] + a7 * it; ema.e60T[d] = (1 - a60) * ema.e60T[d] + a60 * it;
            ema.e10T[d] = (1 - a10) * ema.e10T[d] + a10 * it; ema.e90T[d] = (1 - a90) * ema.e90T[d] + a90 * it;
            ema.e5S[d] = (1 - a5) * ema.e5S[d] + a5 * is; ema.e30S[d] = (1 - a30) * ema.e30S[d] + a30 * is;
            ema.e7S[d] = (1 - a7) * ema.e7S[d] + a7 * is; ema.e60S[d] = (1 - a60) * ema.e60S[d] + a60 * is;
            ema.e10S[d] = (1 - a10) * ema.e10S[d] + a10 * is; ema.e90S[d] = (1 - a90) * ema.e90S[d] + a90 * is;
        }
    };

    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), lastS = new Int32Array(10).fill(-10);
    const burst4T = new Int32Array(10);
    const cH = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const cT = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const cS = { 3: new OrderedCounter(), 4: new OrderedCounter() };
    const qHM = new RollingQuantile(730), qHTM = new RollingQuantile(730);

    const CANDIDATES = [
        // 1. PURE HEAD/TAIL ANTI-PRO V3 (100% days, 0% Tổng) — High K_A, Lowest WR_A
        { id: 'anti_ht_64_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 64s (bỏ 6Đ×6T mạnh · 100% kỳ)' },
        { id: 'anti_ht_70_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 70s (bỏ 6Đ×5T mạnh · 100% kỳ)' },
        { id: 'anti_ht_75_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 75s (bỏ 5Đ×5T mạnh · 100% kỳ)' },
        { id: 'anti_ht_80_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 80s (bỏ 5Đ×4T mạnh · 100% kỳ)' },
        { id: 'anti_ht_84_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 84s (bỏ 4Đ×4T mạnh · 100% kỳ)' },
        { id: 'anti_ht_88_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 88s (bỏ 4Đ×3T mạnh · 100% kỳ)' },
        { id: 'anti_ht_91_all',     group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3 · A đánh 91s (bỏ 3Đ×3T mạnh · 100% kỳ)' },
        { id: 'anti_ht_94b_all',    group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3+B20 · A đánh ~94.4s (bỏ lõi 7Đ+8T+B20 · 100% kỳ)' },
        { id: 'anti_ht_96b_all',    group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T V3+B20 · A đánh ~96.3s (bỏ lõi 8Đ+8T+B20 · 100% kỳ)' },
        { id: 'anti_ht_b20_80_all', group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 80s yếu nhất (100% kỳ)' },
        { id: 'anti_ht_b20_75_all', group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 75s yếu nhất (100% kỳ)' },
        { id: 'anti_ht_b20_70_all', group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 70s yếu nhất (100% kỳ)' },
        { id: 'anti_ht_b20_65_all', group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 65s yếu nhất (100% kỳ)' },
        { id: 'anti_ht_b20_60_all', group: 'HT_ALL',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 60s yếu nhất (100% kỳ)' },
        { id: 'anti_ht_var_all',    group: 'HT_VAR',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T Biến Thiên (scH+scT+B20 < 0.25 · K_A ~55–75s · 100% kỳ)' },
        { id: 'anti_ht_var0_all',   group: 'HT_VAR',  gate: 'NONE', desc: 'Nghịch Đảo Đ–T Biến Thiên (scH+scT+B20 < 0.0 · K_A ~40–65s · 100% kỳ)' },

        // 2. PURE HEAD / TAIL SINGLE-AXIS ANTI-SIGNALS (100% days)
        { id: 'anti_head_90_all',   group: 'HEAD',    gate: 'NONE', desc: 'Nghịch Đảo Chỉ Đầu V3 · A đánh 90s (bỏ 1 Đầu mạnh · 100% kỳ)' },
        { id: 'anti_head_80_all',   group: 'HEAD',    gate: 'NONE', desc: 'Nghịch Đảo Chỉ Đầu V3 · A đánh 80s (bỏ 2 Đầu mạnh · 100% kỳ)' },
        { id: 'anti_head_70_all',   group: 'HEAD',    gate: 'NONE', desc: 'Nghịch Đảo Chỉ Đầu V3 · A đánh 70s (bỏ 3 Đầu mạnh · 100% kỳ)' },
        { id: 'anti_tail_70_all',   group: 'TAIL',    gate: 'NONE', desc: 'Nghịch Đảo Chỉ Đít V3 · A đánh 70s (bỏ 3 Đít mát · 100% kỳ)' },
        { id: 'anti_tail_80_all',   group: 'TAIL',    gate: 'NONE', desc: 'Nghịch Đảo Chỉ Đít V3 · A đánh 80s (bỏ 2 Đít mát · 100% kỳ)' },
        { id: 'anti_tail_30hot',    group: 'TAIL',    gate: 'NONE', desc: 'Đánh 3 Đít Nóng nhất (A=30s) vs Đảo (A\'=70s mát · 100% kỳ)' },

        // 3. PURE CHAIN × ANTI-HT HYBRID (100% days)
        { id: 'anti_chain_union',   group: 'HYBRID',  gate: 'NONE', desc: 'Đánh 100% vùng Chuỗi Gộp 3–6N + Đầu/Đít yếu (biến thiên)' },
        { id: 'ch_all3456_base',    group: 'CHAIN',   gate: 'NONE', desc: 'Chuỗi Gộp 3–6N hiện tại (đối chiếu)' },

        // 4. ANTI-PRO V3 WITH CONVICTION GATE (Top 50% / Top 25% — Highest Edge!)
        { id: 'anti_ht_94b_t50',    group: 'HT_T50',  gate: 'HT50', desc: 'Nghịch Đảo Đ–T V3+B20 · A đánh ~94.4s (Top 50% Biên Đ–T)' },
        { id: 'anti_ht_96b_t50',    group: 'HT_T50',  gate: 'HT50', desc: 'Nghịch Đảo Đ–T V3+B20 · A đánh ~96.3s (Top 50% Biên Đ–T)' },
        { id: 'anti_ht_80_t50',     group: 'HT_T50',  gate: 'HT50', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 80s yếu nhất (Top 50% Biên Đ–T)' },
        { id: 'anti_ht_75_t50',     group: 'HT_T50',  gate: 'HT50', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 75s yếu nhất (Top 50% Biên Đ–T)' },
        { id: 'anti_ht_70_t50',     group: 'HT_T50',  gate: 'HT50', desc: 'Nghịch Đảo Đ–T+B20 · A đánh 70s yếu nhất (Top 50% Biên Đ–T)' },
        { id: 'anti_ht_98_t25',     group: 'HT_T25',  gate: 'HT25', desc: 'Nghịch Đảo 100% Đ–T V3 · A đánh 98s (bỏ 2 số 8Đ+9T · Top 25%)' },
        { id: 'anti_head_90_t25',   group: 'HD_T25',  gate: 'H25',  desc: 'Nghịch Đảo Chỉ Đầu V3 · A đánh 90s (bỏ 1 Đầu mạnh · Top 25%)' },

        // 5. 3-AXIS ANTI-SCORE (Đầu + Đít + Tổng · 100% days — for honest comparison)
        { id: 'anti_3ax_75_all',    group: '3AX_ALL', gate: 'NONE', desc: 'Nghịch Đảo 3 Trục (Đ–T–Tổng+B20) · A đánh 75s yếu nhất (100% kỳ)' },
        { id: 'anti_3ax_80_all',    group: '3AX_ALL', gate: 'NONE', desc: 'Nghịch Đảo 3 Trục (Đ–T–Tổng+B20) · A đánh 80s yếu nhất (100% kỳ)' },
        { id: 'anti_3ax_85_all',    group: '3AX_ALL', gate: 'NONE', desc: 'Nghịch Đảo 3 Trục (Đ–T–Tổng+B20) · A đánh 85s yếu nhất (100% kỳ)' },
        { id: 'anti_3ax_88_all',    group: '3AX_ALL', gate: 'NONE', desc: 'Nghịch Đảo 3 Trục (Đ–T–Tổng+B20) · A đánh 88s yếu nhất (100% kỳ)' },
        { id: 'anti_3ax_90_all',    group: '3AX_ALL', gate: 'NONE', desc: 'Nghịch Đảo 3 Trục (Đ–T–Tổng+B20) · A đánh 90s yếu nhất (100% kỳ)' },
        { id: 'anti_3ax_var_all',   group: '3AX_VAR', gate: 'NONE', desc: 'Nghịch Đảo 3 Trục Biến Thiên (sc3A < 0.35 · K_A ~55–75s · 100% kỳ)' }
    ];

    const stats = {};
    for (const c of CANDIDATES) stats[c.id] = { A: createStat(), A_INV: createStat(), B: createStat(), C: createStat() };

    const permData = {};
    const PERM_KEYS = ['anti_ht_94b_all', 'anti_ht_96b_all', 'anti_ht_b20_75_all', 'anti_ht_b20_80_all', 'anti_ht_var_all', 'anti_ht_94b_t50', 'anti_ht_96b_t50', 'anti_ht_80_t50', 'anti_ht_75_t50', 'anti_3ax_80_all', 'anti_3ax_85_all', 'anti_3ax_88_all', 'anti_3ax_var_all'];
    for (const k of PERM_KEYS) permData[k] = [];

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], y = dStr.slice(0, 4);
        const actNum = specials[i], actH = H[i], actT = T[i], actS = S[i];
        const ongoingPrev = i >= 1 ? extractOngoingLinearStreaks(drawsLinear, i - 1) : [];

        const pH = {}, pT = {}, pS = {};
        if (i >= 5) {
            for (const L of [3, 4, 5, 6]) { pH[L] = encodePrefix(H, i - 1, L - 1); pT[L] = encodePrefix(T, i - 1, L - 1); }
            for (const L of [3, 4]) pS[L] = encodePrefix(S, i - 1, L - 1);
        }

        if (i >= 5 && y >= '2007') {
            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const linH = new Float64Array(10), linT = new Float64Array(10), linS = new Float64Array(10);
            const b20 = evLin?.exclBayes20 || [];
            const b20Set = new Set();
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                if (Number.isNaN(n)) continue;
                b20Set.add(n);
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                const hh = Math.floor(n / 10), tt = n % 10;
                linH[hh] += w; linT[tt] += w; linS[(hh + tt) % 10] += w;
            }
            const zLinH = zNorm10(linH), zLinT = zNorm10(linT), zLinS = zNorm10(linS);

            const bH3 = cH[3].get(pH[3]), bT3 = cT[3].get(pT[3]), bH4 = cH[4].get(pH[4]), bT4 = cT[4].get(pT[4]);
            const bS3 = cS[3].get(pS[3]), bS4 = cS[4].get(pS[4]);
            const ch3H = new Float64Array(10), ch3T = new Float64Array(10), ch4H = new Float64Array(10), ch4T = new Float64Array(10);
            const ch3S = new Float64Array(10), ch4S = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10), gapS = new Float64Array(10);
            const lGapH = new Float64Array(10), lGapT = new Float64Array(10), lGapS = new Float64Array(10);
            const hotHM = new Float64Array(10), hotTM = new Float64Array(10), hotSM = new Float64Array(10);
            const b4T = new Float64Array(10);

            for (let d = 0; d < 10; d++) {
                ch3H[d] = ((bH3 ? bH3.cnt[d] : 0) + 3) / ((bH3 ? bH3.tot : 0) + 30);
                ch3T[d] = ((bT3 ? bT3.cnt[d] : 0) + 3) / ((bT3 ? bT3.tot : 0) + 30);
                ch4H[d] = ((bH4 ? bH4.cnt[d] : 0) + 2) / ((bH4 ? bH4.tot : 0) + 20);
                ch4T[d] = ((bT4 ? bT4.cnt[d] : 0) + 2) / ((bT4 ? bT4.tot : 0) + 20);
                ch3S[d] = ((bS3 ? bS3.cnt[d] : 0) + 3) / ((bS3 ? bS3.tot : 0) + 30);
                ch4S[d] = ((bS4 ? bS4.cnt[d] : 0) + 2) / ((bS4 ? bS4.tot : 0) + 20);
                gapH[d] = i - lastH[d]; gapT[d] = i - lastT[d]; gapS[d] = i - lastS[d];
                lGapH[d] = Math.log(1 + gapH[d]); lGapT[d] = Math.log(1 + gapT[d]); lGapS[d] = Math.log(1 + gapS[d]);
                hotHM[d] = 0.30 * (ema.e5H[d] - ema.e30H[d]) + 0.35 * (ema.e7H[d] - ema.e60H[d]) + 0.35 * (ema.e10H[d] - ema.e90H[d]);
                hotTM[d] = 0.30 * (ema.e5T[d] - ema.e30T[d]) + 0.35 * (ema.e7T[d] - ema.e60T[d]) + 0.35 * (ema.e10T[d] - ema.e90T[d]);
                hotSM[d] = 0.30 * (ema.e5S[d] - ema.e30S[d]) + 0.35 * (ema.e7S[d] - ema.e60S[d]) + 0.35 * (ema.e10S[d] - ema.e90S[d]);
                b4T[d] = burst4T[d];
            }
            const zCh3H = zNorm10(ch3H), zCh3T = zNorm10(ch3T), zCh4H = zNorm10(ch4H), zCh4T = zNorm10(ch4T);
            const zCh3S = zNorm10(ch3S), zCh4S = zNorm10(ch4S);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
            const zLGapH = zNorm10(lGapH), zLGapT = zNorm10(lGapT), zLGapS = zNorm10(lGapS);
            const zHotHM = zNorm10(hotHM), zHotTM = zNorm10(hotTM), zHotSM = zNorm10(hotSM), zB4T = zNorm10(b4T);

            const v2H = new Float64Array(10), v2T = new Float64Array(10), scH = new Float64Array(10), scT = new Float64Array(10), pureT = new Float64Array(10), scS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                v2H[d] = -0.45 * zLinH[d] + 0.25 * zCh3H[d] - 0.30 * zGapH[d];
                v2T[d] = -0.40 * zLinT[d] + 0.20 * zCh3T[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                scH[d] = -0.40 * zLinH[d] + 0.20 * zCh3H[d] + 0.10 * zCh4H[d] - 0.20 * zLGapH[d] + 0.15 * zHotHM[d];
                scT[d] = -0.35 * zLinT[d] + 0.18 * zCh3T[d] + 0.07 * zCh4T[d] - 0.25 * zHotTM[d] + 0.15 * zLGapT[d];
                pureT[d] = 0.35 * zLGapT[d] - 0.50 * zHotTM[d] - 0.15 * zB4T[d];
                scS[d] = -0.40 * zLinS[d] + 0.20 * zCh3S[d] + 0.10 * zCh4S[d] - 0.20 * zHotSM[d] + 0.10 * zLGapS[d];
            }

            const rHDesc = rankDesc10(scH), rTDesc = rankDesc10(scT), rPureTDesc = rankDesc10(pureT);
            const rHV2 = rankAsc10(v2H), rTV2 = rankAsc10(v2T);
            const hMargin = (v2H[rHV2[7]] + v2H[rHV2[8]] + v2H[rHV2[9]]) / 3 - v2H[rHV2[6]];
            const tMargin = (v2T[rTV2[7]] + v2T[rTV2[8]] + v2T[rTV2[9]]) / 3 - v2T[rTV2[6]];
            const rHotTDesc = rankAsc10(Array.from(hotTM, v => -v));
            const top3HotT = (hotTM[rHotTDesc[0]] + hotTM[rHotTDesc[1]] + hotTM[rHotTDesc[2]]) / 3;
            const htMargin = hMargin + tMargin + top3HotT * 5;
            const thr = { qHT50: qHTM.quantile(0.50), qHT75: qHTM.quantile(0.75), qH75: qHM.quantile(0.75) };

            const numScHT = new Float64Array(100), numSc3A = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const h = Math.floor(n / 10), t = n % 10, s = (h + t) % 10;
                const bPen = b20Set.has(n) ? -0.65 : 0;
                numScHT[n] = scH[h] + scT[t] + bPen;
                numSc3A[n] = scH[h] + scT[t] + 0.90 * scS[s] + bPen;
            }
            const numsAscHT = Array.from({ length: 100 }, (_, n) => n).sort((a, b) => numScHT[a] - numScHT[b]);
            const numsAsc3A = Array.from({ length: 100 }, (_, n) => n).sort((a, b) => numSc3A[a] - numSc3A[b]);

            const exH3456 = new Set(), exT3456 = new Set();
            const minN = { 3: 20, 4: 5, 5: 2, 6: 2 }, br = { 3: 96, 4: 92, 5: 91, 6: 90.5 };
            for (const L of [3, 4, 5, 6]) {
                const bh = cH[L].get(pH[L]), bt = cT[L].get(pT[L]);
                if (bh && bh.tot >= minN[L]) for (let d = 0; d < 10; d++) if ((1 - bh.cnt[d] / bh.tot) * 100 >= br[L] - 1e-9) exH3456.add(d);
                if (bt && bt.tot >= minN[L]) for (let d = 0; d < 10; d++) if ((1 - bt.cnt[d] / bt.tot) * 100 >= br[L] - 1e-9) exT3456.add(d);
            }

            const makeSet = (fn) => {
                const set = new Set();
                for (let n = 0; n < 100; n++) if (fn(n, Math.floor(n / 10), n % 10)) set.add(n);
                return set;
            };
            const makeWeakTop = (asc, K) => new Set(asc.slice(0, K));
            const makeAntiCore = (topH, topT, withB20 = false) => {
                const hC = new Set(rHDesc.slice(0, topH)), tC = new Set(rTDesc.slice(0, topT));
                return makeSet((n, h, t) => !(hC.has(h) && tC.has(t) && (!withB20 || !b20Set.has(n))));
            };

            const setA = {
                anti_ht_64_all: makeAntiCore(6, 6, false),
                anti_ht_70_all: makeAntiCore(6, 5, false),
                anti_ht_75_all: makeAntiCore(5, 5, false),
                anti_ht_80_all: makeAntiCore(5, 4, false),
                anti_ht_84_all: makeAntiCore(4, 4, false),
                anti_ht_88_all: makeAntiCore(4, 3, false),
                anti_ht_91_all: makeAntiCore(3, 3, false),
                anti_ht_94b_all: makeAntiCore(3, 2, true),
                anti_ht_96b_all: makeAntiCore(2, 2, true),
                anti_ht_b20_80_all: makeWeakTop(numsAscHT, 80),
                anti_ht_b20_75_all: makeWeakTop(numsAscHT, 75),
                anti_ht_b20_70_all: makeWeakTop(numsAscHT, 70),
                anti_ht_b20_65_all: makeWeakTop(numsAscHT, 65),
                anti_ht_b20_60_all: makeWeakTop(numsAscHT, 60),
                anti_ht_var_all: makeSet((n) => numScHT[n] < 0.25),
                anti_ht_var0_all: makeSet((n) => numScHT[n] < 0.0),

                anti_head_90_all: makeSet((n, h) => h !== rHDesc[0]),
                anti_head_80_all: makeSet((n, h) => h !== rHDesc[0] && h !== rHDesc[1]),
                anti_head_70_all: makeSet((n, h) => !rHDesc.slice(0, 3).includes(h)),
                anti_tail_70_all: makeSet((n, h, t) => !rPureTDesc.slice(0, 3).includes(t)),
                anti_tail_80_all: makeSet((n, h, t) => !rPureTDesc.slice(0, 2).includes(t)),
                anti_tail_30hot: makeSet((n, h, t) => rPureTDesc.slice(7).includes(t)),

                anti_chain_union: makeSet((n, h, t) => exH3456.has(h) || exT3456.has(t) || b20Set.has(n)),
                ch_all3456_base: makeSet((n, h, t) => !exH3456.has(h) && !exT3456.has(t)),

                anti_ht_94b_t50: makeAntiCore(3, 2, true),
                anti_ht_96b_t50: makeAntiCore(2, 2, true),
                anti_ht_80_t50: makeWeakTop(numsAscHT, 80),
                anti_ht_75_t50: makeWeakTop(numsAscHT, 75),
                anti_ht_70_t50: makeWeakTop(numsAscHT, 70),
                anti_ht_98_t25: makeAntiCore(2, 1, false),
                anti_head_90_t25: makeSet((n, h) => h !== rHDesc[0]),

                anti_3ax_75_all: makeWeakTop(numsAsc3A, 75),
                anti_3ax_80_all: makeWeakTop(numsAsc3A, 80),
                anti_3ax_85_all: makeWeakTop(numsAsc3A, 85),
                anti_3ax_88_all: makeWeakTop(numsAsc3A, 88),
                anti_3ax_90_all: makeWeakTop(numsAsc3A, 90),
                anti_3ax_var_all: makeSet((n) => numSc3A[n] < 0.35)
            };

            for (const c of CANDIDATES) {
                const passGate = c.gate === 'NONE'
                    || (c.gate === 'HT50' && htMargin >= thr.qHT50)
                    || (c.gate === 'HT25' && htMargin >= thr.qHT75)
                    || (c.gate === 'H25' && hMargin >= thr.qH75);
                if (!passGate) continue;

                const sA = setA[c.id];
                const kA = sA.size, wA = sA.has(actNum);
                const eA = 100 - kA;
                const invB = kA >= 50;
                const kB = invB ? eA : kA, wB = invB ? !wA : wA;
                const kC = 100 - kB, wC = !wB;

                rec(stats[c.id].A, y, kA, wA, 76);
                rec(stats[c.id].A_INV, y, eA, !wA, 76);
                rec(stats[c.id].B, y, kB, wB, 76);
                rec(stats[c.id].C, y, kC, wC, 76);

                if (permData[c.id]) {
                    // Save B's bet set (complement of A when kA >= 50, else A)
                    const betB = new Set();
                    for (let n = 0; n < 100; n++) {
                        const inA = sA.has(n);
                        if (invB ? !inA : inA) betB.add(n);
                    }
                    permData[c.id].push({ actNum, betB });
                }
            }
            qHM.push(hMargin); qHTM.push(htMargin);
        }

        if (i >= 1) updatePitTracker(pitLin, ongoingPrev, drawsLinear[i].special, drawsLinear[i - 1].iso);
        if (i >= 2) {
            for (const L of [3, 4, 5, 6]) if (i >= L - 1) { cH[L].inc(encodePrefix(H, i - 1, L - 1), actH); cT[L].inc(encodePrefix(T, i - 1, L - 1), actT); }
            for (const L of [3, 4]) if (i >= L - 1) cS[L].inc(encodePrefix(S, i - 1, L - 1), actS);
        }
        updE(actH, actT, actS);
        lastH[actH] = i; lastT[actT] = i; lastS[actS] = i;
        burst4T[actT]++; if (i >= 4) burst4T[T[i - 4]]--;
    }

    const rows = CANDIDATES.map(c => ({ c, A: summarize(stats[c.id].A), A_INV: summarize(stats[c.id].A_INV), B: summarize(stats[c.id].B), C: summarize(stats[c.id].C) }));
    rows.sort((x, y) => x.A.rawZ - y.A.rawZ);

    console.log('======================================================================================================================================================');
    console.log('KẾT QUẢ NGHIÊN CỨU 20 NĂM STRICT-PIT: PHƯƠNG ÁN GỐC A (K_A LỚN · TRÚNG THẤP NHẤT) -> PA B (≤50s) & A\' (ĐẢO)');
    console.log('======================================================================================================================================================');
    console.log('  ID (Nhóm)               | A Gốc (không cắt): K_A   WR_A%   Lift%   z_A (Disc / Hold) | PA B (≤50s):  K_B   WR_B%   z_B   20Y ROI (D / H / 26) | NămLãi | MaxW/L');
    for (const r of rows) {
        const A = r.A, B = r.B;
        console.log(
            `  ${(r.c.id + ' [' + r.c.group + ']').padEnd(25)} | ${A.rawK.toFixed(1).padStart(4)}s ${A.rawWR.toFixed(2).padStart(6)}% ${fmtS(A.rawLift, 2).padStart(6)}% ${fmtS(A.rawZ, 2).padStart(5)} (${fmtS(A.rawDiscZ, 1).padStart(4)}/${fmtS(A.rawHoldZ, 1).padStart(4)}) | ` +
            `${B.avgK.toFixed(1).padStart(4)}s ${B.wr.toFixed(2).padStart(6)}% ${fmtS(B.z, 2).padStart(5)} ${fmtS(B.roi, 1).padStart(6)}% (${fmtS(B.dRoi, 0).padStart(3)}/${fmtS(B.hRoi, 0).padStart(3)}/${fmtS(B.r26, 0).padStart(4)}%) | ${String(B.posY).padStart(2)}/${B.totY} | ${String(B.maxW).padStart(2)}W/${String(B.maxL).padStart(3)}L`
        );
    }

    console.log('\n=== KIỂM ĐỊNH 80 HOÁN VỊ MONTE CARLO CHO TOP ỨNG VIÊN PA B (≤50s) ===');
    let seed = 20261213;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (const k of PERM_KEYS) {
        const arr = permData[k];
        if (!arr || !arr.length) continue;
        const acts = arr.map(x => x.actNum);
        const evalRoi = (nums) => {
            let st = 0, pay = 0;
            for (let j = 0; j < arr.length; j++) {
                const s = arr[j].betB; const sz = s.size;
                if (sz <= 0 || sz > 75) continue;
                st += sz; if (s.has(nums[j])) pay += PAYOUT_84;
            }
            return st ? ((pay - st) / st) * 100 : -100;
        };
        const real = evalRoi(acts);
        let beat = 0;
        for (let p = 0; p < 80; p++) {
            const sh = acts.slice();
            for (let j = sh.length - 1; j > 0; j--) { const r = Math.floor(rand() * (j + 1)); const t = sh[j]; sh[j] = sh[r]; sh[r] = t; }
            if (real > evalRoi(sh)) beat++;
        }
        console.log(`  ${k.padEnd(20)} | N=${String(arr.length).padStart(4)} | PA B 20Y ROI = ${fmtS(real, 2).padStart(6)}% | Vượt ${String(beat).padStart(2)}/80 hoán vị (p ≈ ${((80 - beat + 1) / 81).toFixed(3)})`);
    }
})();
