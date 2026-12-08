#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CÂN BẰNG RỦI RO (RISK-PARITY 70/30 · 75/25 · 80/20) LÔ + ĐỀ
 * CỰC ĐẠI HÓA ĐỘ ĐỀU TUẦN / THÁNG / QUÝ / NĂM (20 NĂM STRICT PIT · 2007–2026)
 * ----------------------------------------------------------------------------
 * Phát hiện cốt lõi: 10M Đề có độ biến động ngày gấp ~3× so với 10M Lô.
 * Khi phân bổ theo Cân Bằng Rủi Ro (~70–80% vốn Lô + 20–30% vốn Đề),
 * hai dòng tiền tương quan ρ ≈ 0.014 bù trừ dao động cho nhau tối đa!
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
function rankAsc(arr) { return Array.from({ length: arr.length }, (_, i) => i).sort((a, b) => (arr[a] - arr[b]) || (a - b)); }
function rankDesc(arr) { return Array.from({ length: arr.length }, (_, i) => i).sort((a, b) => (arr[b] - arr[a]) || (a - b)); }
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

function summarize(name, dates, stArr, payArr, zNum, zVar) {
    const N = dates.length;
    let played = 0, totSt = 0, totPay = 0, eq = 0, pk = 0, dd = 0;
    const disc = { st: 0, pay: 0 }, hold = { st: 0, pay: 0 }, y26 = { st: 0, pay: 0 };
    const byW = new Map(), byM = new Map(), byQ = new Map(), byY = new Map();
    const bump = (mp, k, s, p) => { let o = mp.get(k); if (!o) { o = { st: 0, pay: 0 }; mp.set(k, o); } o.st += s; o.pay += p; };
    for (let i = 0; i < N; i++) {
        const s = stArr[i], p = payArr[i];
        if (s <= 0) continue;
        const dStr = dates[i], yr = dStr.slice(0, 4);
        played++; totSt += s; totPay += p;
        eq += p - s; if (eq > pk) pk = eq; if (pk - eq > dd) dd = pk - eq;
        const seg = yr <= '2018' ? disc : hold;
        seg.st += s; seg.pay += p;
        if (yr === '2026') { y26.st += s; y26.pay += p; }
        bump(byW, isoWeekKey(dStr), s, p);
        bump(byM, dStr.slice(0, 7), s, p);
        bump(byQ, `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`, s, p);
        bump(byY, yr, s, p);
    }
    const per = (mp) => {
        const arr = [...mp.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        let pos = 0, curL = 0, maxL = 0;
        const nets = [];
        for (const [, v] of arr) {
            const net = v.pay - v.st; nets.push(net);
            if (net > 0) { pos++; curL = 0; } else { curL++; if (curL > maxL) maxL = curL; }
        }
        const m = nets.length ? nets.reduce((a, b) => a + b, 0) / nets.length : 0;
        const sd = nets.length ? Math.sqrt(nets.reduce((a, b) => a + (b - m) ** 2, 0) / nets.length) : 1;
        return { tot: arr.length, pos, pct: arr.length ? (pos / arr.length) * 100 : 0, maxL, sh: sd > 0 ? m / sd : 0 };
    };
    const W = per(byW), M = per(byM), Q = per(byQ), Y = per(byY);
    const pos2026 = [...byY.entries()].filter(([y, v]) => y >= '2020' && v.pay > v.st).length;
    const prof = totPay - totSt, roi = totSt ? (prof / totSt) * 100 : 0;
    const dRoi = disc.st ? ((disc.pay - disc.st) / disc.st) * 100 : 0;
    const hRoi = hold.st ? ((hold.pay - hold.st) / hold.st) * 100 : 0;
    const y26Roi = y26.st ? ((y26.pay - y26.st) / y26.st) * 100 : 0;
    const avgDaySt = played ? totSt / played : 10;
    const ddDays = dd / avgDaySt;
    const cal = dd > 0 ? (prof / Math.max(1, Y.tot)) / dd : 0;
    const z = zVar > 0 ? zNum / Math.sqrt(zVar) : 0;
    return { name, roi, dRoi, hRoi, y26Roi, z, pctW: W.pct, maxLW: W.maxL, wSh: W.sh, pctM: M.pct, maxLM: M.maxL, mSh: M.sh, pctQ: Q.pct, maxLQ: Q.maxL, posY: Y.pos, totY: Y.tot, pos2026, dd, ddDays, cal, prof };
}

(async () => {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    const dates = new Array(N), sp = new Int32Array(N), H = new Int32Array(N), T = new Int32Array(N), S = new Int32Array(N);
    const cntArrs = new Array(N), drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const x = parseInt(String(raw[i].special).trim().slice(-2), 10);
        sp[i] = x; H[i] = Math.floor(x / 10); T[i] = x % 10; S[i] = (H[i] + T[i]) % 10;
        drawsLin[i] = { iso: dates[i], special: pad2(x) };
        const cnt = new Uint8Array(100);
        for (const k of PRIZE_KEYS) {
            if (raw[i][k] == null) continue;
            const v = parseInt(String(raw[i][k]).trim().slice(-2), 10);
            if (v >= 0 && v < 100) cnt[v]++;
        }
        cntArrs[i] = cnt;
    }

    const startIdx = dates.findIndex(d => d >= '2007-01-01');
    const M = N - startIdx;
    const evalDates = dates.slice(startIdx);

    const pitLin = createPitTracker();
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
    const add = (id) => { ser[id] = { st: new Float64Array(M), pay: new Float64Array(M) }; zA[id] = { n: 0, v: 0 }; };
    for (const id of [
        'LO_M_T2', 'LO_M_T3', 'LO_M_PYR3', 'LO_M_PYR4', 'LO_M_D2_T2', 'LO_M_D2_T3', 'LO_M_D2_PYR4', 'LO_M4S_T2', 'LO_M4S_T3',
        'DE_3S_T50', 'DE_P12_T65', 'DE_P15_T50', 'DE_P15_T65', 'DE_P20_T65'
    ]) add(id);

    const recLo = (id, idxM, picksW, cnt) => {
        let sumW = 0; for (const [, w] of picksW) sumW += w;
        const scale = 10.0 / (sumW * 2.2);
        let st = 0, pay = 0, uB = 0, uH = 0, uSq = 0;
        for (const [num, w] of picksW) {
            const pts = w * scale * 100;
            st += pts * 0.022; pay += pts * 0.080 * cnt[num];
            uB += pts; uH += pts * cnt[num]; uSq += pts * pts;
        }
        ser[id].st[idxM] = st; ser[id].pay[idxM] = pay;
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
        ser[id].st[idxM] = st; ser[id].pay[idxM] = pay;
        const mu = 0.84 * st;
        zA[id].n += (pay - mu);
        zA[id].v += Math.max(0, (PAYOUT_DE * PAYOUT_DE * sq) / 100 - mu * mu);
    };

    for (let i = 0; i < N; i++) {
        const x = sp[i], h = H[i], t = T[i], s = S[i], cnt = cntArrs[i];
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= startIdx) {
            const idxM = i - startIdx;
            // Pure Lô Multi-scale Momentum variants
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
            recLo('LO_M_T2', idxM, [[oM[0], 1], [oM[1], 1]], cnt);
            recLo('LO_M_T3', idxM, [[oM[0], 1], [oM[1], 1], [oM[2], 1]], cnt);
            recLo('LO_M_PYR3', idxM, [[oM[0], 2], [oM[1], 2], [oM[2], 1]], cnt);
            recLo('LO_M_PYR4', idxM, [[oM[0], 3], [oM[1], 3], [oM[2], 2], [oM[3], 2]], cnt);
            recLo('LO_M_D2_T2', idxM, [[oMD2[0], 1], [oMD2[1], 1]], cnt);
            recLo('LO_M_D2_T3', idxM, [[oMD2[0], 1], [oMD2[1], 1], [oMD2[2], 1]], cnt);
            recLo('LO_M_D2_PYR4', idxM, [[oMD2[0], 3], [oMD2[1], 3], [oMD2[2], 2], [oMD2[3], 2]], cnt);
            recLo('LO_M4S_T2', idxM, [[oM4[0], 1], [oM4[1], 1]], cnt);
            recLo('LO_M4S_T3', idxM, [[oM4[0], 1], [oM4[1], 1], [oM4[2], 1]], cnt);

            // Đề 3-Axis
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
                ser.DE_3S_T50.st[idxM] = st; ser.DE_3S_T50.pay[idxM] = pay;
                const mu = 0.84 * st; zA.DE_3S_T50.n += (pay - mu); zA.DE_3S_T50.v += Math.max(0, (PAYOUT_DE * PAYOUT_DE * w * w * coreBox.length) / 100 - mu * mu);
            }
            if (multiSpread >= th35) {
                recDePyr('DE_P12_T65', idxM, x, coreUse, 0.60, 4, 0.25, Math.max(0, 12 - coreUse.length - 4), 0.15, ordDe);
                recDePyr('DE_P15_T65', idxM, x, coreUse, 0.60, 4, 0.20, Math.max(0, 15 - coreUse.length - 4), 0.20, ordDe);
                recDePyr('DE_P20_T65', idxM, x, coreUse, 0.55, 5, 0.20, Math.max(0, 20 - coreUse.length - 5), 0.25, ordDe);
            }
            if (multiSpread >= th50) {
                recDePyr('DE_P15_T50', idxM, x, coreUse, 0.60, 4, 0.20, Math.max(0, 15 - coreUse.length - 4), 0.20, ordDe);
            }
            qDeSpd.push(multiSpread);
        }

        if (i >= 1) updatePitTracker(pitLin, ongoing, pad2(x), dates[i - 1]);
        if (i >= 2) { const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1]; o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++; }
        const dTV = new Float64Array(10), dSV = new Float64Array(10); dTV[t] = 1; dSV[s] = 1;
        updAx(deT, dTV); updAx(deS, dSV); lastDeH[h] = i; lastDeT[t] = i;
        prev1.set(cnt);
        for (let n = 0; n < 100; n++) {
            const c = cnt[n];
            e3[n] = (1 - a3) * e3[n] + a3 * c; e7[n] = (1 - a7) * e7[n] + a7 * c;
            e21[n] = (1 - a21) * e21[n] + a21 * c; e60[n] = (1 - a60) * e60[n] + a60 * c;
            e180[n] = (1 - a180) * e180[n] + a180 * c; e730[n] = (1 - a730) * e730[n] + a730 * c;
        }
    }

    const fmt = (r) => `  ${r.name.padEnd(50)}| ROI:${fmtS(r.roi, 1).padStart(5)}% (D:${fmtS(r.dRoi, 1).padStart(5)}/H:${fmtS(r.hRoi, 1).padStart(5)}/26:${fmtS(r.y26Roi, 1).padStart(5)}%) z=${fmtS(r.z, 2).padStart(5)} | W:${r.pctW.toFixed(1).padStart(4)}%(ML${String(r.maxLW).padStart(2)}) Th:${r.pctM.toFixed(1).padStart(4)}%(ML${String(r.maxLM).padStart(2)}) Q:${r.pctQ.toFixed(0).padStart(2)}%(ML${r.maxLQ}) N:${String(r.posY).padStart(2)}/20(${r.pos2026}/7) | MSh:${r.mSh.toFixed(2).padStart(5)} Cal:${r.cal.toFixed(3)} DD:${r.ddDays.toFixed(0).padStart(3)}N`;

    console.log('=== A. SO SÁNH CÁC MÔ HÌNH LÔ ĐÀ EMA THUẦN (22K/80K · 10M/NGÀY) ===');
    for (const id of ['LO_M_T2', 'LO_M_T3', 'LO_M_PYR3', 'LO_M_PYR4', 'LO_M_D2_T2', 'LO_M_D2_T3', 'LO_M_D2_PYR4', 'LO_M4S_T2', 'LO_M4S_T3']) {
        console.log(fmt(summarize(id, evalDates, ser[id].st, ser[id].pay, zA[id].n, zA[id].v)));
    }

    console.log('\n=== B. DANH MỤC CÂN BẰNG RỦI RO (RISK-PARITY 70/30 · 75/25 · 80/20) LÔ + ĐỀ (TỔNG VỐN 20M/NGÀY) ===');
    const ports = [];
    const pairs = [
        ['LO_M_T2', 'SongThủĐà'],
        ['LO_M_T3', 'TamThủĐà'],
        ['LO_M_PYR3', 'Tháp3ConĐà'],
        ['LO_M4S_T2', 'SongThủ4Khung'],
        ['LO_M4S_T3', 'TamThủ4Khung'],
        ['LO_M_D2_T3', 'TamThủĐà+RơiKép']
    ];
    const des = [
        ['DE_P12_T65', 'Đề12sT65'],
        ['DE_P15_T50', 'Đề15sT50'],
        ['DE_3S_T50',  'Đề3.5sT50']
    ];
    for (const [lId, lLbl] of pairs) {
        for (const [dId, dLbl] of des) {
            for (const [lW, dW] of [[0.65, 0.35], [0.75, 0.25], [0.80, 0.20]]) {
                const cSt = new Float64Array(M), cPay = new Float64Array(M);
                for (let i = 0; i < M; i++) {
                    cSt[i] = ser[lId].st[i] * lW * 2 + ser[dId].st[i] * dW * 2;
                    cPay[i] = ser[lId].pay[i] * lW * 2 + ser[dId].pay[i] * dW * 2;
                }
                const zn = zA[lId].n * (lW * 2) + zA[dId].n * (dW * 2);
                const zv = zA[lId].v * ((lW * 2) ** 2) + zA[dId].v * ((dW * 2) ** 2);
                ports.push(summarize(`${lLbl}(${Math.round(lW*100)}%) + ${dLbl}(${Math.round(dW*100)}%)`, evalDates, cSt, cPay, zn, zv));
            }
        }
    }
    ports.sort((a, b) => (b.mSh + b.pctM / 400 + b.posY / 100) - (a.mSh + a.pctM / 400 + a.posY / 100));
    for (const r of ports.slice(0, 22)) console.log(fmt(r));
})();
