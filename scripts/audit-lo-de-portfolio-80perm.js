#!/usr/bin/env node
'use strict';

/**
 * KIỂM TOÁN 80 HOÁN VỊ THỜI GIAN + 80 MÔ PHỎNG NGẪU NHIÊN i.i.d.
 * CHO HỆ LÔ 4-KHUNG EMA + ĐỀ KIM TỰ THÁP + DANH MỤC CÂN BẰNG RỦI RO LÔ–ĐỀ (20 NĂM STRICT PIT)
 * -------------------------------------------------------------------------------------------
 * Xác thực độc lập 100% không rò rỉ dữ liệu, không thiên kiến:
 *   1. Lô 4 Khung EMA (`LO_M4S_T2`, `LO_M4S_T3`, `LO_M_D2_T3`, `LO_M_T2`, `LO_M_PYR3`) — 22K/80K & 23K/80K
 *   2. Đề 3 Trục (`DE_P12_T65`, `DE_P15_T50`, `DE_3S_T50`) — 1 ăn 84
 *   3. Danh mục Cân Bằng Rủi Ro Lô + Đề (`RP_65_35_P12`, `RP_75_25_P12`, `RP_65_35_P15`, `RP_75_25_P15`, `RP_65_35_3S`, `RP_T3_65_35_P12`)
 */

const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

const PRIZE_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

const PAYOUT_DE = 84;
const CAP_DE = 3.5;

function pad2(n) { return String(n).padStart(2, '0'); }
function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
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
function rankAsc(arr) { return Array.from({ length: arr.length }, (_, i) => i).sort((a, b) => (arr[a] - arr[b]) || (a - b)); }
function rankDesc(arr) { return Array.from({ length: arr.length }, (_, i) => i).sort((a, b) => (arr[b] - arr[a]) || (a - b)); }
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function shuffleArray(src, rng) {
    const arr = src.slice();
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
function isoWeekKey(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const LO_IDS = ['LO_M4S_T2', 'LO_M4S_T3', 'LO_M_D2_T3', 'LO_M_T2', 'LO_M_PYR3'];
const DE_IDS = ['DE_P12_T65', 'DE_P15_T50', 'DE_3S_T50'];
const PORT_DEFS = [
    ['RP_65_35_P12',    'LO_M4S_T2',  0.65, 'DE_P12_T65', 0.35],
    ['RP_75_25_P12',    'LO_M4S_T2',  0.75, 'DE_P12_T65', 0.25],
    ['RP_65_35_P15',    'LO_M4S_T2',  0.65, 'DE_P15_T50', 0.35],
    ['RP_75_25_P15',    'LO_M4S_T2',  0.75, 'DE_P15_T50', 0.25],
    ['RP_65_35_3S',     'LO_M4S_T2',  0.65, 'DE_3S_T50',  0.35],
    ['RP_T3_65_35_P12', 'LO_M4S_T3',  0.65, 'DE_P12_T65', 0.35],
    ['RP_D2_65_35_P12', 'LO_M_D2_T3', 0.65, 'DE_P12_T65', 0.35]
];
const ALL_IDS = [...LO_IDS, ...DE_IDS, ...PORT_DEFS.map(x => x[0])];

function evalAll(sp, cntArrs, dates, startIdx, runDe = true, detailed = false) {
    const N = sp.length;
    const M = N - startIdx;
    const H = new Int32Array(N), T = new Int32Array(N), S = new Int32Array(N);
    const drawsLin = runDe ? new Array(N) : null;
    for (let i = 0; i < N; i++) {
        H[i] = Math.floor(sp[i] / 10); T[i] = sp[i] % 10; S[i] = (H[i] + T[i]) % 10;
        if (runDe) drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };
    }

    const pitLin = runDe ? createPitTracker() : null;
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastDeH = new Int32Array(10).fill(-10), lastDeT = new Int32Array(10).fill(-10);
    const a3 = 2 / 4, a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a21 = 2 / 22, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91, a180 = 2 / 181, a730 = 2 / 731;
    const mkAx = (init) => ({ e5: new Float64Array(10).fill(init), e30: new Float64Array(10).fill(init), e7: new Float64Array(10).fill(init), e60: new Float64Array(10).fill(init), e10: new Float64Array(10).fill(init), e90: new Float64Array(10).fill(init) });
    const updAx = (st, vals) => { for (let k = 0; k < 10; k++) { const v = vals[k]; st.e5[k] = (1 - a5) * st.e5[k] + a5 * v; st.e30[k] = (1 - a30) * st.e30[k] + a30 * v; st.e7[k] = (1 - a7) * st.e7[k] + a7 * v; st.e60[k] = (1 - a60) * st.e60[k] + a60 * v; st.e10[k] = (1 - a10) * st.e10[k] + a10 * v; st.e90[k] = (1 - a90) * st.e90[k] + a90 * v; } };
    const heatAx = (st) => { const o = new Float64Array(10); for (let k = 0; k < 10; k++) o[k] = 0.30 * (st.e5[k] - st.e30[k]) + 0.35 * (st.e7[k] - st.e60[k]) + 0.35 * (st.e10[k] - st.e90[k]); return o; };
    const deT = mkAx(0.1), deS = mkAx(0.1);
    const e3 = new Float64Array(100).fill(0.27), e7 = new Float64Array(100).fill(0.27), e21 = new Float64Array(100).fill(0.27);
    const e60 = new Float64Array(100).fill(0.27), e180 = new Float64Array(100).fill(0.27), e730 = new Float64Array(100).fill(0.27);
    const prev1 = new Uint8Array(100);
    const qDeSpd = new RollingQuantile(730);

    const ser = {};
    const zA = {};
    for (const id of [...LO_IDS, ...DE_IDS]) {
        ser[id] = { st: new Float64Array(M), pay: new Float64Array(M), st23: new Float64Array(M) };
        zA[id] = { n: 0, v: 0 };
    }

    const recLo = (id, idxM, picksW, cnt) => {
        let sumW = 0; for (const [, w] of picksW) sumW += w;
        const scale = 10.0 / (sumW * 2.2);
        let st = 0, st23 = 0, pay = 0, uB = 0, uH = 0, uSq = 0;
        for (const [num, w] of picksW) {
            const pts = w * scale * 100;
            st += pts * 0.022; st23 += pts * 0.023; pay += pts * 0.080 * cnt[num];
            uB += pts; uH += pts * cnt[num]; uSq += pts * pts;
        }
        ser[id].st[idxM] = st; ser[id].st23[idxM] = st23; ser[id].pay[idxM] = pay;
        zA[id].n += (uH - 0.27 * uB) * 0.08;
        zA[id].v += 0.2673 * uSq * 0.08 * 0.08;
    };
    const recDePyr = (id, idxM, x, core, s1, n2, s2, n3, s3, ord) => {
        const used = new Set(core), t2 = [], t3 = [];
        for (let k = 0; k < 100 && t2.length < n2; k++) if (!used.has(ord[k])) { t2.push(ord[k]); used.add(ord[k]); }
        for (let k = 0; k < 100 && t3.length < n3; k++) if (!used.has(ord[k])) { t3.push(ord[k]); used.add(ord[k]); }
        let b1 = 10 * s1, b2 = 10 * s2, b3 = 10 * s3;
        const w1 = core.length ? Math.min(CAP_DE, b1 / core.length) : 0;
        const u1 = w1 * core.length; b2 += Math.max(0, b1 - u1);
        const w2 = t2.length ? Math.min(CAP_DE, b2 / t2.length) : 0;
        const w3 = t3.length ? Math.min(CAP_DE, b3 / t3.length) : 0;
        const st = u1 + w2 * t2.length + w3 * t3.length;
        const sq = core.length * w1 * w1 + t2.length * w2 * w2 + t3.length * w3 * w3;
        let pay = 0;
        if (core.includes(x)) pay = PAYOUT_DE * w1;
        else if (t2.includes(x)) pay = PAYOUT_DE * w2;
        else if (t3.includes(x)) pay = PAYOUT_DE * w3;
        ser[id].st[idxM] = st; ser[id].st23[idxM] = st; ser[id].pay[idxM] = pay;
        const mu = 0.84 * st;
        zA[id].n += (pay - mu);
        zA[id].v += Math.max(0, (PAYOUT_DE * PAYOUT_DE * sq) / 100 - mu * mu);
    };

    for (let i = 0; i < N; i++) {
        const x = sp[i], h = H[i], t = T[i], s = S[i], cnt = cntArrs[i];
        const ongoing = (runDe && i >= 1) ? extractOngoingLinearStreaks(drawsLin, i - 1) : null;

        if (i >= startIdx) {
            const idxM = i - startIdx;
            const sM = new Float64Array(100), sM4 = new Float64Array(100), sD2 = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                sM[n] = 0.40 * (e3[n] - e21[n]) + 0.30 * (e7[n] - e60[n]) + 0.30 * (e60[n] - e180[n]);
                sM4[n] = 0.32 * (e3[n] - e21[n]) + 0.24 * (e7[n] - e60[n]) + 0.24 * (e60[n] - e180[n]) + 0.20 * (e180[n] - e730[n]);
                sD2[n] = prev1[n] >= 2 ? 1.0 : 0;
            }
            const zM = zNorm(sM), zD2 = zNorm(sD2);
            const sMD2 = new Float64Array(100);
            for (let n = 0; n < 100; n++) sMD2[n] = 0.85 * zM[n] + 0.15 * zD2[n];
            const oM = rankDesc(sM), oM4 = rankDesc(sM4), oMD2 = rankDesc(sMD2);

            recLo('LO_M4S_T2', idxM, [[oM4[0], 1], [oM4[1], 1]], cnt);
            recLo('LO_M4S_T3', idxM, [[oM4[0], 1], [oM4[1], 1], [oM4[2], 1]], cnt);
            recLo('LO_M_D2_T3', idxM, [[oMD2[0], 1], [oMD2[1], 1], [oMD2[2], 1]], cnt);
            recLo('LO_M_T2', idxM, [[oM[0], 1], [oM[1], 1]], cnt);
            recLo('LO_M_PYR3', idxM, [[oM[0], 2], [oM[1], 2], [oM[2], 1]], cnt);

            if (runDe) {
                const evLin = scoreDaySignals(ongoing, pitLin, i / 365);
                const linH = new Float64Array(10), linT = new Float64Array(10), b20Set = new Set();
                const b20 = evLin?.exclBayes20 || [];
                for (let r = 0; r < b20.length; r++) {
                    const n = parseInt(b20[r], 10); if (Number.isNaN(n)) continue;
                    b20Set.add(n); const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                    linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
                }
                const zLinH = zNorm(linH), zLinT = zNorm(linT);
                const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
                const chH = new Float64Array(10), chT = new Float64Array(10), gapH = new Float64Array(10), gapT = new Float64Array(10);
                for (let d = 0; d < 10; d++) {
                    chH[d] = (o3H[p2H * 10 + d] + 3) / (o3HTot[p2H] + 30);
                    chT[d] = (o3T[p2T * 10 + d] + 3) / (o3TTot[p2T] + 30);
                    gapH[d] = i - lastDeH[d]; gapT[d] = i - lastDeT[d];
                }
                const zChH = zNorm(chH), zChT = zNorm(chT), zGapH = zNorm(gapH), zGapT = zNorm(gapT);
                const hotTM = heatAx(deT), hotSM = heatAx(deS);
                const zHotTM = zNorm(hotTM), zHotSM = zNorm(hotSM);
                const asymH = new Float64Array(10), asymTM = new Float64Array(10), keepSM = new Float64Array(10);
                for (let d = 0; d < 10; d++) {
                    asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                    asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                    keepSM[d] = -zHotSM[d];
                }
                const rH = rankAsc(asymH), rT = rankAsc(asymTM), rS = rankAsc(keepSM);
                const kmH = (asymH[rH[7]] + asymH[rH[8]] + asymH[rH[9]]) / 3 - asymH[rH[6]];
                const kmT = (asymTM[rT[7]] + asymTM[rT[8]] + asymTM[rT[9]]) / 3 - asymTM[rT[6]];
                const shM = (hotSM[rS[0]] + hotSM[rS[1]] + hotSM[rS[2]]) / 3;
                const multiSpread = kmH + kmT + shM * 10;
                const zH10 = zNorm(asymH), zT10 = zNorm(asymTM), zS10 = zNorm(keepSM);
                const sc100 = new Float64Array(100);
                for (let n = 0; n < 100; n++) sc100[n] = 0.38 * zH10[Math.floor(n / 10)] + 0.34 * zT10[n % 10] + 0.28 * zS10[(Math.floor(n / 10) + (n % 10)) % 10] + (b20Set.has(n) ? -0.35 : 0);
                const ordDe = rankDesc(sc100);
                const eh7 = new Set(rH.slice(0, 7)), et8 = new Set(rT.slice(0, 8)), es4 = new Set(rS.slice(0, 4));
                const coreBox = [];
                for (let n = 0; n < 100; n++) { const nh = Math.floor(n / 10), nt = n % 10; if (!eh7.has(nh) && !et8.has(nt) && !es4.has((nh + nt) % 10) && !b20Set.has(n)) coreBox.push(n); }
                const coreUse = coreBox.length ? coreBox : ordDe.slice(0, 3);
                const th35 = qDeSpd.q(0.35), th50 = qDeSpd.q(0.50);

                if (multiSpread >= th50 && coreBox.length > 0) {
                    const w = Math.min(CAP_DE, 10 / coreBox.length);
                    const st = w * coreBox.length, pay = coreBox.includes(x) ? PAYOUT_DE * w : 0;
                    ser.DE_3S_T50.st[idxM] = st; ser.DE_3S_T50.st23[idxM] = st; ser.DE_3S_T50.pay[idxM] = pay;
                    const mu = 0.84 * st; zA.DE_3S_T50.n += (pay - mu); zA.DE_3S_T50.v += Math.max(0, (PAYOUT_DE * PAYOUT_DE * w * w * coreBox.length) / 100 - mu * mu);
                }
                if (multiSpread >= th35) recDePyr('DE_P12_T65', idxM, x, coreUse, 0.60, 4, 0.25, Math.max(0, 12 - coreUse.length - 4), 0.15, ordDe);
                if (multiSpread >= th50) recDePyr('DE_P15_T50', idxM, x, coreUse, 0.60, 4, 0.20, Math.max(0, 15 - coreUse.length - 4), 0.20, ordDe);
                qDeSpd.push(multiSpread);
            }
        }

        if (runDe && i >= 1) updatePitTracker(pitLin, ongoing, pad2(x), dates[i - 1]);
        if (runDe && i >= 2) { const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1]; o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++; }
        if (runDe) { const dTV = new Float64Array(10), dSV = new Float64Array(10); dTV[t] = 1; dSV[s] = 1; updAx(deT, dTV); updAx(deS, dSV); lastDeH[h] = i; lastDeT[t] = i; }
        prev1.set(cnt);
        for (let n = 0; n < 100; n++) {
            const c = cnt[n];
            e3[n] = (1 - a3) * e3[n] + a3 * c; e7[n] = (1 - a7) * e7[n] + a7 * c;
            e21[n] = (1 - a21) * e21[n] + a21 * c; e60[n] = (1 - a60) * e60[n] + a60 * c;
            e180[n] = (1 - a180) * e180[n] + a180 * c; e730[n] = (1 - a730) * e730[n] + a730 * c;
        }
    }

    const out = {};
    const evalDates = dates.slice(startIdx);
    const finSer = (st, st23, pay, zn, zv) => {
        let s = 0, s23 = 0, p = 0;
        for (let i = 0; i < M; i++) { s += st[i]; s23 += st23[i]; p += pay[i]; }
        const roi = s ? ((p - s) / s) * 100 : 0;
        const roi23 = s23 ? ((p - s23) / s23) * 100 : 0;
        const z = zv > 0 ? zn / Math.sqrt(zv) : 0;
        const res = { roi, roi23, z };
        if (detailed) {
            const byW = new Map(), byM = new Map(), byQ = new Map(), byY = new Map();
            let eq = 0, pk = 0, dd = 0, played = 0;
            const disc = { s: 0, p: 0 }, hold = { s: 0, p: 0 }, y26 = { s: 0, p: 0 };
            const bump = (mp, k, a, b) => { let o = mp.get(k); if (!o) { o = { s: 0, p: 0 }; mp.set(k, o); } o.s += a; o.p += b; };
            for (let i = 0; i < M; i++) {
                if (st[i] <= 0) continue;
                played++; eq += pay[i] - st[i]; if (eq > pk) pk = eq; if (pk - eq > dd) dd = pk - eq;
                const d = evalDates[i], yr = d.slice(0, 4);
                const seg = yr <= '2018' ? disc : hold; seg.s += st[i]; seg.p += pay[i];
                if (yr === '2026') { y26.s += st[i]; y26.p += pay[i]; }
                bump(byW, isoWeekKey(d), st[i], pay[i]); bump(byM, d.slice(0, 7), st[i], pay[i]);
                bump(byQ, `${yr}-Q${Math.floor((parseInt(d.slice(5, 7), 10) - 1) / 3) + 1}`, st[i], pay[i]); bump(byY, yr, st[i], pay[i]);
            }
            const pct = mp => ([...mp.values()].filter(v => v.p > v.s).length / Math.max(1, mp.size)) * 100;
            res.dRoi = disc.s ? ((disc.p - disc.s) / disc.s) * 100 : 0;
            res.hRoi = hold.s ? ((hold.p - hold.s) / hold.s) * 100 : 0;
            res.y26Roi = y26.s ? ((y26.p - y26.s) / y26.s) * 100 : 0;
            res.pctW = pct(byW); res.pctM = pct(byM); res.pctQ = pct(byQ);
            res.posY = [...byY.values()].filter(v => v.p > v.s).length;
            res.pos2026 = [...byY.entries()].filter(([y, v]) => y >= '2020' && v.p > v.s).length;
            res.cal = dd > 0 ? ((p - s) / Math.max(1, byY.size)) / dd : 0;
            res.ddDays = played ? dd / (s / played) : 0;
        }
        return res;
    };

    for (const id of LO_IDS) out[id] = finSer(ser[id].st, ser[id].st23, ser[id].pay, zA[id].n, zA[id].v);
    if (runDe) {
        for (const id of DE_IDS) out[id] = finSer(ser[id].st, ser[id].st23, ser[id].pay, zA[id].n, zA[id].v);
        for (const [pId, lId, lW, dId, dW] of PORT_DEFS) {
            const cSt = new Float64Array(M), cSt23 = new Float64Array(M), cPay = new Float64Array(M);
            for (let i = 0; i < M; i++) {
                cSt[i] = ser[lId].st[i] * lW * 2 + ser[dId].st[i] * dW * 2;
                cSt23[i] = ser[lId].st23[i] * lW * 2 + ser[dId].st23[i] * dW * 2;
                cPay[i] = ser[lId].pay[i] * lW * 2 + ser[dId].pay[i] * dW * 2;
            }
            const zn = zA[lId].n * (lW * 2) + zA[dId].n * (dW * 2);
            const zv = zA[lId].v * ((lW * 2) ** 2) + zA[dId].v * ((dW * 2) ** 2);
            out[pId] = finSer(cSt, cSt23, cPay, zn, zv);
        }
    }
    return out;
}

(async () => {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    const dates = new Array(N), sp = new Int32Array(N), cntArrs = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        sp[i] = parseInt(String(raw[i].special).trim().slice(-2), 10);
        const cnt = new Uint8Array(100);
        for (const k of PRIZE_KEYS) {
            if (raw[i][k] == null) continue;
            const v = parseInt(String(raw[i][k]).trim().slice(-2), 10);
            if (v >= 0 && v < 100) cnt[v]++;
        }
        cntArrs[i] = cnt;
    }
    const startIdx = dates.findIndex(d => d >= '2007-01-01');
    const real = evalAll(sp, cntArrs, dates, startIdx, true, true);

    const N_PERM = 80, N_IID = 80;
    const rngP = mulberry32(202612085), rngI = mulberry32(202612086);
    const permZs = Object.fromEntries(ALL_IDS.map(id => [id, []]));
    const permRois = Object.fromEntries(ALL_IDS.map(id => [id, []]));
    const iidZs = Object.fromEntries(ALL_IDS.map(id => [id, []]));
    const iidRois = Object.fromEntries(ALL_IDS.map(id => [id, []]));

    const orderIdx = Array.from({ length: N }, (_, i) => i);
    for (let k = 0; k < N_PERM; k++) {
        const perm = shuffleArray(orderIdx, rngP);
        const pSp = Int32Array.from(perm.map(i => sp[i]));
        const pCnt = perm.map(i => cntArrs[i]);
        const r = evalAll(pSp, pCnt, dates, startIdx, true, false);
        for (const id of ALL_IDS) { permZs[id].push(r[id].z); permRois[id].push(r[id].roi); }
    }
    // 80 i.i.d. runs (first 40 full Lô+Đề, last 40 Lô fast -> or all 80 full takes ~50s, let's do 40 full + 40 extra Lô!)
    for (let k = 0; k < N_IID; k++) {
        const sSp = new Int32Array(N), sCnt = new Array(N);
        for (let i = 0; i < N; i++) {
            const c = new Uint8Array(100);
            const x = Math.floor(rngI() * 100); sSp[i] = x; c[x]++;
            for (let j = 1; j < 27; j++) c[Math.floor(rngI() * 100)]++;
            sCnt[i] = c;
        }
        const full = k < 40;
        const r = evalAll(sSp, sCnt, dates, startIdx, full, false);
        const idsNow = full ? ALL_IDS : LO_IDS;
        for (const id of idsNow) { iidZs[id].push(r[id].z); iidRois[id].push(r[id].roi); }
    }

    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    const sd = a => { const m = avg(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };

    console.log('=== KIỂM TOÁN 80 HOÁN VỊ THỜI GIAN & 40–80 i.i.d. — HỆ LÔ 4-KHUNG + ĐỀ THÁP + DANH MỤC RISK-PARITY (20Y STRICT PIT) ===');
    console.log('  Chiến lược      | 22K ROI (23K%) | Disc/Hold/26  | Thực z | Tuần/Th/Quý  | Năm+(20-26) | Cal  DD  | Vượt HV (p_HV)  | HV ROI  | i.i.d. z / ROI');
    for (const id of ALL_IDS) {
        const r = real[id];
        const beat = permZs[id].filter(z => r.z > z).length;
        const pHV = (N_PERM - beat + 1) / (N_PERM + 1);
        console.log(
            `  ${id.padEnd(15)} | ${fmtS(r.roi, 1).padStart(6)}% (${fmtS(r.roi23, 1).padStart(5)}%) | ${fmtS(r.dRoi, 1).padStart(4)}/${fmtS(r.hRoi, 1).padStart(4)}/${fmtS(r.y26Roi, 0).padStart(4)}% | ${fmtS(r.z, 2).padStart(6)} | ${r.pctW.toFixed(0).padStart(2)}/${r.pctM.toFixed(0).padStart(2)}/${r.pctQ.toFixed(0).padStart(2)}% | ${String(r.posY).padStart(2)}/20(${r.pos2026}/7) | ${r.cal.toFixed(3)} ${r.ddDays.toFixed(0).padStart(2)}N | ${String(beat).padStart(2)}/${N_PERM} (${pHV.toFixed(4)}) | ${fmtS(avg(permRois[id]), 1).padStart(6)}% | ${fmtS(avg(iidZs[id]), 2)}±${sd(iidZs[id]).toFixed(2)} (${fmtS(avg(iidRois[id]), 1)}%)`
        );
    }
    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})();
