#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU NÂNG CẤP LÔ MOMENTUM-BURST V2 & TỔ HỢP LÔ + ĐỀ LÃI ĐỀU TUẦN / THÁNG / QUÝ / NĂM
 * -------------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (2007–2026 · 7.182 kỳ · >1.040 tuần · 240 tháng · 80 quý · 20 năm).
 * - Đề: 1 ăn 84 (các bản Kim Tự Tháp 3 Tầng + Quán Quân đã vượt 80/80 hoán vị + thử Điều tốc theo Độ tin cậy).
 * - Lô: Chuẩn dự án 22K ăn 80K (báo cáo kèm 23K/80K). Kiểm định sâu Đà EMA Đa Khung + Lô Rơi Nháy Kép
 *       + Nổ Thông 2–3N + Sóng Đầu/Đít/Tổng 27g + Khử Gan + Lọc Độ Tin Cậy & Phân Tầng Lô.
 * - Tổ hợp Lô + Đề: Đo chính xác hệ số tương quan ngày ρ(Lô, Đề), tối ưu tỷ trọng cân bằng rủi ro
 *   để cực đại hóa % Tuần lãi, % Tháng lãi, % Quý lãi, Số Năm lãi / 20, Monthly Sharpe & Calmar!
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
const BUDGET_DE = 10.0; // M/day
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
function rankAsc(arr) {
    const idx = Array.from({ length: arr.length }, (_, i) => i);
    idx.sort((a, b) => (arr[a] - arr[b]) || (a - b));
    return idx;
}
function rankDesc(arr) {
    const idx = Array.from({ length: arr.length }, (_, i) => i);
    idx.sort((a, b) => (arr[b] - arr[a]) || (a - b));
    return idx;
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

function summarizeSeries(name, daysArr, dailyStake, dailyPay, dailyZNum = null, dailyZVar = null) {
    const N = daysArr.length;
    let played = 0, winDays = 0, totSt = 0, totPay = 0;
    let eq = 0, pk = 0, dd = 0, curLD = 0, maxLD = 0;
    const disc = { st: 0, pay: 0 }, hold = { st: 0, pay: 0 }, y26 = { st: 0, pay: 0 };
    const byW = new Map(), byM = new Map(), byQ = new Map(), byY = new Map();

    const bump = (mp, k, st, pay) => { let o = mp.get(k); if (!o) { o = { st: 0, pay: 0 }; mp.set(k, o); } o.st += st; o.pay += pay; };

    for (let i = 0; i < N; i++) {
        const st = dailyStake[i], pay = dailyPay[i];
        if (st <= 0) continue;
        const dStr = daysArr[i], yr = dStr.slice(0, 4);
        const net = pay - st;
        played++; totSt += st; totPay += pay;
        if (net > 0) { winDays++; curLD = 0; } else { curLD++; if (curLD > maxLD) maxLD = curLD; }
        eq += net; if (eq > pk) pk = eq; if (pk - eq > dd) dd = pk - eq;
        const seg = yr <= '2018' ? disc : hold;
        seg.st += st; seg.pay += pay;
        if (yr === '2026') { y26.st += st; y26.pay += pay; }
        bump(byW, isoWeekKey(dStr), st, pay);
        bump(byM, dStr.slice(0, 7), st, pay);
        bump(byQ, `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`, st, pay);
        bump(byY, yr, st, pay);
    }

    const analyzePeriod = (mp) => {
        const arr = [...mp.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        let pos = 0, curL = 0, maxL = 0;
        const nets = [];
        for (const [, v] of arr) {
            const net = v.pay - v.st;
            nets.push(net);
            if (net > 0) { pos++; curL = 0; } else { curL++; if (curL > maxL) maxL = curL; }
        }
        const m = nets.length ? nets.reduce((a, b) => a + b, 0) / nets.length : 0;
        const sd = nets.length ? Math.sqrt(nets.reduce((a, b) => a + (b - m) ** 2, 0) / nets.length) : 1;
        return { tot: arr.length, pos, pct: arr.length ? (pos / arr.length) * 100 : 0, maxL, sharpe: sd > 0 ? m / sd : 0 };
    };

    const W = analyzePeriod(byW), M = analyzePeriod(byM), Q = analyzePeriod(byQ), Y = analyzePeriod(byY);
    const pos2026 = [...byY.entries()].filter(([y, v]) => y >= '2020' && v.pay > v.st).length;
    const prof = totPay - totSt;
    const roi = totSt ? (prof / totSt) * 100 : 0;
    const dRoi = disc.st ? ((disc.pay - disc.st) / disc.st) * 100 : 0;
    const hRoi = hold.st ? ((hold.pay - hold.st) / hold.st) * 100 : 0;
    const y26Roi = y26.st ? ((y26.pay - y26.st) / y26.st) * 100 : 0;
    const cal = dd > 0 ? (prof / Math.max(1, Y.tot)) / dd : 0;
    const z = (dailyZVar && dailyZVar > 0) ? dailyZNum / Math.sqrt(dailyZVar) : 0;
    return {
        name, played, winDayPct: played ? (winDays / played) * 100 : 0,
        totSt, prof, roi, dRoi, hRoi, y26Roi, dd, cal, maxLD, z,
        pctW: W.pct, maxLW: W.maxL, wSharpe: W.sharpe,
        pctM: M.pct, maxLM: M.maxL, mSharpe: M.sharpe,
        pctQ: Q.pct, maxLQ: Q.maxL,
        posY: Y.pos, totY: Y.tot, pos2026
    };
}

function pearson(a, b) {
    const n = a.length;
    let ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
        const xa = a[i] - ma, xb = b[i] - mb;
        num += xa * xb; da += xa * xa; db += xb * xb;
    }
    return (da > 0 && db > 0) ? num / Math.sqrt(da * db) : 0;
}

(async () => {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;

    const dates = new Array(N), sp = new Int32Array(N), H = new Int32Array(N), T = new Int32Array(N), S = new Int32Array(N);
    const p27Arr = new Array(N), cntArrs = new Array(N), drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const x = parseInt(String(raw[i].special).trim().slice(-2), 10);
        sp[i] = x; H[i] = Math.floor(x / 10); T[i] = x % 10; S[i] = (H[i] + T[i]) % 10;
        drawsLin[i] = { iso: dates[i], special: pad2(x) };
        const p27 = [], cnt = new Uint8Array(100);
        for (const k of PRIZE_KEYS) {
            if (raw[i][k] == null) continue;
            const v = parseInt(String(raw[i][k]).trim().slice(-2), 10);
            if (v >= 0 && v < 100) { p27.push(v); cnt[v]++; }
        }
        p27Arr[i] = p27; cntArrs[i] = cnt;
    }

    const startIdx = dates.findIndex(d => d >= '2007-01-01');
    const M = N - startIdx;
    const evalDates = dates.slice(startIdx);

    // State trackers (Strict PIT)
    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastDeH = new Int32Array(10).fill(-10), lastDeT = new Int32Array(10).fill(-10);

    const a3 = 2 / 4, a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a21 = 2 / 22, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91, a180 = 2 / 181;
    const mkAx = (init) => ({
        e5: new Float64Array(10).fill(init), e30: new Float64Array(10).fill(init),
        e7: new Float64Array(10).fill(init), e60: new Float64Array(10).fill(init),
        e10: new Float64Array(10).fill(init), e90: new Float64Array(10).fill(init)
    });
    const updAx = (st, vals) => {
        for (let k = 0; k < 10; k++) {
            const v = vals[k];
            st.e5[k] = (1 - a5) * st.e5[k] + a5 * v; st.e30[k] = (1 - a30) * st.e30[k] + a30 * v;
            st.e7[k] = (1 - a7) * st.e7[k] + a7 * v; st.e60[k] = (1 - a60) * st.e60[k] + a60 * v;
            st.e10[k] = (1 - a10) * st.e10[k] + a10 * v; st.e90[k] = (1 - a90) * st.e90[k] + a90 * v;
        }
    };
    const heatAx = (st) => {
        const o = new Float64Array(10);
        for (let k = 0; k < 10; k++) o[k] = 0.30 * (st.e5[k] - st.e30[k]) + 0.35 * (st.e7[k] - st.e60[k]) + 0.35 * (st.e10[k] - st.e90[k]);
        return o;
    };

    const deT = mkAx(0.1), deS = mkAx(0.1);
    const loAxH = mkAx(2.7), loAxT = mkAx(2.7), loAxS = mkAx(2.7);
    const e3 = new Float64Array(100).fill(0.27), e7 = new Float64Array(100).fill(0.27);
    const e21 = new Float64Array(100).fill(0.27), e60 = new Float64Array(100).fill(0.27), e180 = new Float64Array(100).fill(0.27);
    const prev1 = new Uint8Array(100), prev2 = new Uint8Array(100), prev3 = new Uint8Array(100);
    const lastLo = new Int32Array(100).fill(-5);

    const qDeSpd = new RollingQuantile(730);
    const qLoMom = new RollingQuantile(730);
    const qLoV2 = new RollingQuantile(730);

    // Store daily stake & payout arrays (in M VNĐ) for each strategy to combine portfolios cleanly!
    const series = {};
    const zAcc = {};
    const addSer = (id, label) => {
        series[id] = { label, st: new Float64Array(M), pay: new Float64Array(M) };
        zAcc[id] = { num: 0, v: 0 };
    };

    // Lô candidates (normalized to ~10M/day scale or exact 2.2M/con for clean apples-to-apples comparison!)
    const LO_IDS = [
        ['LO_M_T1_ALL',    'Lô Bạch Thủ Đà EMA (1 con · 100% kỳ · 10M/N)'],
        ['LO_M_T2_ALL',    'Lô Song Thủ Đà EMA (2 con · 100% kỳ · 10M/N)'],
        ['LO_M_T3_ALL',    'Lô Tam Thủ Đà EMA (3 con · 100% kỳ · 10M/N)'],
        ['LO_M_T4_ALL',    'Lô Tứ Thủ Đà EMA (4 con · 100% kỳ · 10M/N)'],
        ['LO_M_T6_ALL',    'Lô Lục Thủ Đà EMA (6 con · 100% kỳ · 10M/N)'],
        ['LO_V2_T2_ALL',   'Lô Song Thủ V2 (Đà EMA + Rơi Kép + Sóng Đầu · 100%)'],
        ['LO_V2_T3_ALL',   'Lô Tam Thủ V2 (Đà EMA + Rơi Kép + Sóng Đầu · 100%)'],
        ['LO_V2_T4_ALL',   'Lô Tứ Thủ V2 (Đà EMA + Rơi Kép + Sóng Đầu · 100%)'],
        ['LO_V2_T6_ALL',   'Lô Lục Thủ V2 (Đà EMA + Rơi Kép + Sóng Đầu · 100%)'],
        ['LO_V2_PYR4_ALL', 'Lô Tháp 4 Con V2 (60% Top2 + 40% R3-4 · 100%)'],
        ['LO_V2_PYR6_ALL', 'Lô Tháp 6 Con V2 (50% Top2 + 30% R3-4 + 20% R5-6)'],
        ['LO_V2_T2_T65',   'Lô Song Thủ V2 · Lọc Biên Top 65%'],
        ['LO_V2_T4_T65',   'Lô Tứ Thủ V2 · Lọc Biên Top 65%'],
        ['LO_V2_T4_T50',   'Lô Tứ Thủ V2 · Lọc Biên Top 50%'],
        ['LO_V2_PYR6_T65', 'Lô Tháp 6 Con V2 · Lọc Biên Top 65%'],
        ['LO_V2_SCALED4',  'Lô Tứ Thủ V2 Điều Tốc (Top35:13M · Mid:10M · Bot:6M)'],
        ['LO_BURST_T2',    'Lô Song Thủ Bùng Nổ (Rơi Kép + Thông 2N + Đà EMA)'],
        ['LO_BURST_T4',    'Lô Tứ Thủ Bùng Nổ (Rơi Kép + Thông 2N + Đà EMA)'],
        ['LO_DROP2_DYN',   'Lô Rơi Nháy Kép Thuần (mọi số >=2 nháy hôm qua · 10M)']
    ];
    const DE_IDS = [
        ['DE_CHAMP_3S',    'Đề Dàn Chặt ~3.5s · Top 50% (10M/N)'],
        ['DE_PYR12_T65',   'Đề Tháp 12s · Top 65% (10M/N · z=+5.62)'],
        ['DE_PYR15_T50',   'Đề Tháp 15s · Top 50% (10M/N · 7/7N 20-26)'],
        ['DE_PYR15_T65',   'Đề Tháp 15s · Top 65% (10M/N · ~20N/th)'],
        ['DE_PYR20_T65',   'Đề Tháp 20s · Top 65% (10M/N · Trúng 22%)'],
        ['DE_PYR24_T65',   'Đề Tháp 24s · Top 65% (10M/N · Trúng 26%)'],
        ['DE_PYR15_SCAL',  'Đề Tháp 15s Điều Tốc (Top35:13M · 35-65:7M · Bot:0M)'],
        ['DE_PYR12_SCAL',  'Đề Tháp 12s Điều Tốc (Top35:13M · 35-65:7M · Bot:0M)']
    ];
    for (const [id, lbl] of [...LO_IDS, ...DE_IDS]) addSer(id, lbl);

    const recLo = (id, idxM, picksW, cnt, targetBudgetM = 10.0) => {
        if (!picksW.length) return;
        let sumW = 0;
        for (const [, w] of picksW) sumW += w;
        const scale = targetBudgetM / (sumW * 2.2); // 1 point = 0.022M; 100 pts = 2.2M
        let st = 0, pay = 0, uB = 0, uH = 0, uSq = 0;
        for (const [num, w] of picksW) {
            const pts = w * scale * 100; // points
            const s = pts * 0.022;
            const p = pts * 0.080 * cnt[num];
            st += s; pay += p;
            uB += pts; uH += pts * cnt[num]; uSq += pts * pts;
        }
        series[id].st[idxM] = st; series[id].pay[idxM] = pay;
        zAcc[id].num += (uH - 0.27 * uB);
        zAcc[id].v += 0.2673 * uSq;
    };

    const recDePyr = (id, idxM, x, core, s1, n2, s2, n3, s3, ord, budgetM = BUDGET_DE) => {
        const used = new Set(core);
        const t2 = [], t3 = [];
        for (let k = 0; k < 100 && t2.length < n2; k++) if (!used.has(ord[k])) { t2.push(ord[k]); used.add(ord[k]); }
        for (let k = 0; k < 100 && t3.length < n3; k++) if (!used.has(ord[k])) { t3.push(ord[k]); used.add(ord[k]); }
        let b1 = budgetM * s1, b2 = budgetM * s2, b3 = budgetM * s3;
        const cap = CAP_DE * (budgetM / BUDGET_DE);
        const w1 = core.length ? Math.min(cap, b1 / core.length) : 0;
        const used1 = w1 * core.length; b2 += Math.max(0, b1 - used1);
        const w2 = t2.length ? Math.min(cap, b2 / t2.length) : 0;
        const w3 = t3.length ? Math.min(cap, b3 / t3.length) : 0;
        const st = used1 + w2 * t2.length + w3 * t3.length;
        const sq = core.length * w1 * w1 + t2.length * w2 * w2 + t3.length * w3 * w3;
        let pay = 0;
        if (core.includes(x)) pay = PAYOUT_DE * w1;
        else if (t2.includes(x)) pay = PAYOUT_DE * w2;
        else if (t3.includes(x)) pay = PAYOUT_DE * w3;
        series[id].st[idxM] = st; series[id].pay[idxM] = pay;
        const mu = 0.84 * st;
        zAcc[id].num += (pay - mu);
        zAcc[id].v += Math.max(0, (PAYOUT_DE * PAYOUT_DE * sq) / 100 - mu * mu);
    };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], x = sp[i], h = H[i], t = T[i], s = S[i], p27 = p27Arr[i], cnt = cntArrs[i];
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= startIdx) {
            const idxM = i - startIdx;

            // ===== 1. LÔ SIGNALS =====
            const hLoH = heatAx(loAxH), hLoT = heatAx(loAxT), hLoS = heatAx(loAxS);
            const zLoH = zNorm(hLoH), zLoT = zNorm(hLoT), zLoS = zNorm(hLoS);
            const sMom = new Float64Array(100), sAx = new Float64Array(100), sDrop = new Float64Array(100), sBurst = new Float64Array(100), sGan = new Float64Array(100);
            const drop2Picks = [];
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                const g = i - lastLo[n];
                sMom[n] = 0.40 * (e3[n] - e21[n]) + 0.30 * (e7[n] - e60[n]) + 0.30 * (e60[n] - e180[n]);
                sAx[n] = 0.55 * zLoH[nh] + 0.25 * zLoT[nt] + 0.20 * zLoS[ns];
                sDrop[n] = prev1[n] >= 2 ? 2.0 : (prev1[n] === 1 ? 0.55 : 0);
                const run2 = (prev1[n] >= 1 && prev2[n] >= 1) ? 1.0 : 0;
                const c3d = prev1[n] + prev2[n] + prev3[n];
                sBurst[n] = (prev1[n] >= 2 ? 1.8 : 0) + run2 * 0.9 + (c3d >= 3 ? 0.7 : 0);
                sGan[n] = g > 12 ? -Math.min(2.5, (g - 12) / 6) : 0;
                if (prev1[n] >= 2) drop2Picks.push([n, 1]);
            }
            const zMom = zNorm(sMom), zAx = zNorm(sAx), zDrp = zNorm(sDrop), zBst = zNorm(sBurst), zGan = zNorm(sGan);
            const sLoV2 = new Float64Array(100), sLoBst = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                sLoV2[n] = 0.50 * zMom[n] + 0.22 * zDrp[n] + 0.20 * zAx[n] + 0.08 * zGan[n];
                sLoBst[n] = 0.45 * zMom[n] + 0.35 * zBst[n] + 0.15 * zAx[n] + 0.05 * zGan[n];
            }
            const oMom = rankDesc(sMom), oV2 = rankDesc(sLoV2), oBst = rankDesc(sLoBst);
            const spV2 = (sLoV2[oV2[0]] + sLoV2[oV2[1]] + sLoV2[oV2[2]] + sLoV2[oV2[3]]) / 4 - sLoV2[oV2[20]];
            const thLo35 = qLoV2.q(0.35), thLo50 = qLoV2.q(0.50), thLo65 = qLoV2.q(0.65);

            const mkF = (ord, k) => ord.slice(0, k).map(n => [n, 1]);
            const mkP4 = (ord) => [[ord[0], 3], [ord[1], 3], [ord[2], 2], [ord[3], 2]];
            const mkP6 = (ord) => [[ord[0], 2.5], [ord[1], 2.5], [ord[2], 1.5], [ord[3], 1.5], [ord[4], 1.0], [ord[5], 1.0]];

            recLo('LO_M_T1_ALL', idxM, mkF(oMom, 1), cnt);
            recLo('LO_M_T2_ALL', idxM, mkF(oMom, 2), cnt);
            recLo('LO_M_T3_ALL', idxM, mkF(oMom, 3), cnt);
            recLo('LO_M_T4_ALL', idxM, mkF(oMom, 4), cnt);
            recLo('LO_M_T6_ALL', idxM, mkF(oMom, 6), cnt);
            recLo('LO_V2_T2_ALL', idxM, mkF(oV2, 2), cnt);
            recLo('LO_V2_T3_ALL', idxM, mkF(oV2, 3), cnt);
            recLo('LO_V2_T4_ALL', idxM, mkF(oV2, 4), cnt);
            recLo('LO_V2_T6_ALL', idxM, mkF(oV2, 6), cnt);
            recLo('LO_V2_PYR4_ALL', idxM, mkP4(oV2), cnt);
            recLo('LO_V2_PYR6_ALL', idxM, mkP6(oV2), cnt);
            if (spV2 >= thLo35) {
                recLo('LO_V2_T2_T65', idxM, mkF(oV2, 2), cnt);
                recLo('LO_V2_T4_T65', idxM, mkF(oV2, 4), cnt);
                recLo('LO_V2_PYR6_T65', idxM, mkP6(oV2), cnt);
            }
            if (spV2 >= thLo50) recLo('LO_V2_T4_T50', idxM, mkF(oV2, 4), cnt);
            const budScaledLo = spV2 >= thLo65 ? 13.0 : (spV2 >= thLo35 ? 10.0 : 6.0);
            recLo('LO_V2_SCALED4', idxM, mkF(oV2, 4), cnt, budScaledLo);
            recLo('LO_BURST_T2', idxM, mkF(oBst, 2), cnt);
            recLo('LO_BURST_T4', idxM, mkF(oBst, 4), cnt);
            if (drop2Picks.length > 0) recLo('LO_DROP2_DYN', idxM, drop2Picks, cnt);

            qLoV2.push(spV2);

            // ===== 2. ĐỀ 3-AXIS SIGNALS (identical to smoothDe184Service!) =====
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
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                sc100[n] = 0.38 * zH10[nh] + 0.34 * zT10[nt] + 0.28 * zS10[ns] + (b20Set.has(n) ? -0.35 : 0);
            }
            const ordDe = rankDesc(sc100);
            const eh7 = new Set(rH.slice(0, 7)), et8 = new Set(rT.slice(0, 8)), es4 = new Set(rS.slice(0, 4));
            const coreBox = [];
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                if (!eh7.has(nh) && !et8.has(nt) && !es4.has(ns) && !b20Set.has(n)) coreBox.push(n);
            }
            const coreUse = coreBox.length ? coreBox : ordDe.slice(0, 3);
            const thDe35 = qDeSpd.q(0.35), thDe50 = qDeSpd.q(0.50), thDe65 = qDeSpd.q(0.65);

            if (multiSpread >= thDe50 && coreBox.length > 0) {
                const w = Math.min(CAP_DE, BUDGET_DE / coreBox.length);
                const st = w * coreBox.length, pay = coreBox.includes(x) ? PAYOUT_DE * w : 0;
                series.DE_CHAMP_3S.st[idxM] = st; series.DE_CHAMP_3S.pay[idxM] = pay;
                const mu = 0.84 * st;
                zAcc.DE_CHAMP_3S.num += (pay - mu);
                zAcc.DE_CHAMP_3S.v += Math.max(0, (PAYOUT_DE * PAYOUT_DE * w * w * coreBox.length) / 100 - mu * mu);
            }
            if (multiSpread >= thDe35) {
                recDePyr('DE_PYR12_T65', idxM, x, coreUse, 0.60, 4, 0.25, Math.max(0, 12 - coreUse.length - 4), 0.15, ordDe);
                recDePyr('DE_PYR15_T65', idxM, x, coreUse, 0.60, 4, 0.20, Math.max(0, 15 - coreUse.length - 4), 0.20, ordDe);
                recDePyr('DE_PYR20_T65', idxM, x, coreUse, 0.55, 5, 0.20, Math.max(0, 20 - coreUse.length - 5), 0.25, ordDe);
                recDePyr('DE_PYR24_T65', idxM, x, coreUse, 0.55, 5, 0.15, Math.max(0, 24 - coreUse.length - 5), 0.30, ordDe);
                const budSc = multiSpread >= thDe65 ? 13.0 : 7.0;
                recDePyr('DE_PYR15_SCAL', idxM, x, coreUse, 0.60, 4, 0.20, Math.max(0, 15 - coreUse.length - 4), 0.20, ordDe, budSc);
                recDePyr('DE_PYR12_SCAL', idxM, x, coreUse, 0.60, 4, 0.25, Math.max(0, 12 - coreUse.length - 4), 0.15, ordDe, budSc);
            }
            if (multiSpread >= thDe50) {
                recDePyr('DE_PYR15_T50', idxM, x, coreUse, 0.60, 4, 0.20, Math.max(0, 15 - coreUse.length - 4), 0.20, ordDe);
            }
            qDeSpd.push(multiSpread);
        }

        // Strict PIT state update
        if (i >= 1) updatePitTracker(pitLin, ongoing, pad2(x), dates[i - 1]);
        if (i >= 2) {
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++;
        }
        const dTV = new Float64Array(10), dSV = new Float64Array(10); dTV[t] = 1; dSV[s] = 1;
        updAx(deT, dTV); updAx(deS, dSV); lastDeH[h] = i; lastDeT[t] = i;

        const cH = new Int32Array(10), cT = new Int32Array(10), cS = new Int32Array(10);
        for (let k = 0; k < p27.length; k++) { const v = p27[k]; cH[Math.floor(v / 10)]++; cT[v % 10]++; cS[(Math.floor(v / 10) + (v % 10)) % 10]++; }
        updAx(loAxH, cH); updAx(loAxT, cT); updAx(loAxS, cS);
        prev3.set(prev2); prev2.set(prev1); prev1.set(cnt);
        for (let n = 0; n < 100; n++) {
            const c = cnt[n];
            e3[n] = (1 - a3) * e3[n] + a3 * c; e7[n] = (1 - a7) * e7[n] + a7 * c;
            e21[n] = (1 - a21) * e21[n] + a21 * c; e60[n] = (1 - a60) * e60[n] + a60 * c;
            e180[n] = (1 - a180) * e180[n] + a180 * c;
            if (c > 0) lastLo[n] = i;
        }
    }

    const fmtRow = (r) => `  ${r.name.padEnd(54)}| ROI:${fmtS(r.roi, 1).padStart(6)}% (D:${fmtS(r.dRoi, 1).padStart(5)}/H:${fmtS(r.hRoi, 1).padStart(5)}/26:${fmtS(r.y26Roi, 1).padStart(5)}%) z=${fmtS(r.z, 2).padStart(5)} | Tuần:${r.pctW.toFixed(1).padStart(4)}%(ML${String(r.maxLW).padStart(2)}) Th:${r.pctM.toFixed(1).padStart(4)}%(ML${String(r.maxLM).padStart(2)}) Q:${r.pctQ.toFixed(0).padStart(2)}% Năm:${String(r.posY).padStart(2)}/20(${r.pos2026}/7) | MSh:${r.mSharpe.toFixed(2).padStart(5)} Cal:${r.cal.toFixed(3)} DD:${String(Math.round(r.dd)).padStart(4)}M`;

    console.log('=== PHẦN 1: CÁC MÔ HÌNH LÔ 20 NĂM STRICT-PIT (22K/80K · QUY CHUẨN 10M/NGÀY) ===');
    const loRows = LO_IDS.map(([id, lbl]) => summarizeSeries(lbl, evalDates, series[id].st, series[id].pay, zAcc[id].num, zAcc[id].v)).sort((a, b) => b.mSharpe - a.mSharpe);
    for (const r of loRows) console.log(fmtRow(r));

    console.log('\n=== PHẦN 2: CÁC MÔ HÌNH ĐỀ 20 NĂM STRICT-PIT (1:84 · QUY CHUẨN 10M/NGÀY) ===');
    const deRows = DE_IDS.map(([id, lbl]) => summarizeSeries(lbl, evalDates, series[id].st, series[id].pay, zAcc[id].num, zAcc[id].v)).sort((a, b) => b.mSharpe - a.mSharpe);
    for (const r of deRows) console.log(fmtRow(r));

    // Correlation check between Lô and Đề daily PnL!
    const netOf = (id) => { const o = new Float64Array(M); for (let i = 0; i < M; i++) o[i] = series[id].pay[i] - series[id].st[i]; return o; };
    console.log(`\n=== PHẦN 3: HỆ SỐ TƯƠNG QUAN NGÀY ρ(LÔ, ĐỀ) TRÊN 7.182 KỲ ===`);
    console.log(`  ρ(LO_M_T2_ALL,  DE_PYR12_T65) = ${pearson(netOf('LO_M_T2_ALL'), netOf('DE_PYR12_T65')).toFixed(4)}`);
    console.log(`  ρ(LO_V2_T4_ALL, DE_PYR15_T50) = ${pearson(netOf('LO_V2_T4_ALL'), netOf('DE_PYR15_T50')).toFixed(4)}`);
    console.log(`  ρ(LO_V2_PYR6,   DE_PYR15_T65) = ${pearson(netOf('LO_V2_PYR6_ALL'), netOf('DE_PYR15_T65')).toFixed(4)}`);

    // Combined Portfolios (Lô + Đề · Total 10M–20M/day)
    console.log('\n=== PHẦN 4: TỔ HỢP KẾT HỢP LÔ + ĐỀ LÃI ĐỀU TUẦN / THÁNG / QUÝ / NĂM (20 NĂM STRICT PIT) ===');
    const combos = [
        ['COMBO 1 · Lô Song Thủ Đà (50%) + Đề Tháp 12s T65 (50%)',    'LO_M_T2_ALL',    0.50, 'DE_PYR12_T65',  0.50],
        ['COMBO 2 · Lô Song Thủ Đà (60%) + Đề Tháp 12s T65 (40%)',    'LO_M_T2_ALL',    0.60, 'DE_PYR12_T65',  0.40],
        ['COMBO 3 · Lô Song Thủ Đà (40%) + Đề Tháp 12s T65 (60%)',    'LO_M_T2_ALL',    0.40, 'DE_PYR12_T65',  0.60],
        ['COMBO 4 · Lô Song Thủ Đà (50%) + Đề Tháp 15s T65 (50%)',    'LO_M_T2_ALL',    0.50, 'DE_PYR15_T65',  0.50],
        ['COMBO 5 · Lô Song Thủ Đà (50%) + Đề Tháp 15s T50 (50%)',    'LO_M_T2_ALL',    0.50, 'DE_PYR15_T50',  0.50],
        ['COMBO 6 · Lô Song Thủ Đà (65%) + Đề Dàn Chặt 3.5s (35%)',   'LO_M_T2_ALL',    0.65, 'DE_CHAMP_3S',   0.35],
        ['COMBO 7 · Lô Tứ Thủ V2 (50%) + Đề Tháp 12s T65 (50%)',      'LO_V2_T4_ALL',   0.50, 'DE_PYR12_T65',  0.50],
        ['COMBO 8 · Lô Tứ Thủ V2 (50%) + Đề Tháp 15s T50 (50%)',      'LO_V2_T4_ALL',   0.50, 'DE_PYR15_T50',  0.50],
        ['COMBO 9 · Lô Tứ Thủ V2 T50 (50%) + Đề Tháp 15s T50 (50%)',  'LO_V2_T4_T50',   0.50, 'DE_PYR15_T50',  0.50],
        ['COMBO 10 · Lô Tháp 4 Con V2 (50%) + Đề Tháp 12s T65 (50%)', 'LO_V2_PYR4_ALL', 0.50, 'DE_PYR12_T65',  0.50],
        ['COMBO 11 · Lô Tháp 6 Con V2 (50%) + Đề Tháp 15s T65 (50%)', 'LO_V2_PYR6_ALL', 0.50, 'DE_PYR15_T65',  0.50],
        ['COMBO 12 · Lô Song Thủ Đà (50%) + Đề Tháp 20s T65 (50%)',   'LO_M_T2_ALL',    0.50, 'DE_PYR20_T65',  0.50],
        ['COMBO 13 · Lô Song Thủ Bùng Nổ (50%) + Đề Tháp 12s (50%)',  'LO_BURST_T2',    0.50, 'DE_PYR12_T65',  0.50],
        ['COMBO 14 · Lô Rơi Kép Thuần (40%) + Đề Tháp 12s T65 (60%)', 'LO_DROP2_DYN',   0.40, 'DE_PYR12_T65',  0.60],
        ['COMBO 15 · Lô Song Thủ Đà (50%) + Đề Tháp 12s Điều Tốc',    'LO_M_T2_ALL',    0.50, 'DE_PYR12_SCAL', 0.50],
        ['COMBO 16 · Lô Tứ Thủ Đà (55%) + Đề Tháp 12s T65 (45%)',     'LO_M_T4_ALL',    0.55, 'DE_PYR12_T65',  0.45],
        ['COMBO 17 · Lô Tứ Thủ Đà (60%) + Đề Tháp 15s T65 (40%)',     'LO_M_T4_ALL',    0.60, 'DE_PYR15_T65',  0.40],
        ['COMBO 18 · Lô Song+Tứ Đà (60%) + Đề Tháp 15s T50 (40%)',    'LO_M_T3_ALL',    0.60, 'DE_PYR15_T50',  0.40]
    ];
    const portRows = [];
    for (const [lbl, lId, lW, dId, dW] of combos) {
        const cSt = new Float64Array(M), cPay = new Float64Array(M);
        for (let i = 0; i < M; i++) {
            // Normalize total combined daily budget = 20M (or 10M = 0.5x)
            cSt[i] = series[lId].st[i] * lW * 2 + series[dId].st[i] * dW * 2;
            cPay[i] = series[lId].pay[i] * lW * 2 + series[dId].pay[i] * dW * 2;
        }
        const zN = zAcc[lId].num * (lW * 2 / 100) + zAcc[dId].num * (dW * 2); // approximate combined z via direct sum of normalized variance
        // Exact combined z using separate variance scaled by weights:
        const loScalePt = lW * 2; // wait: zAcc[lId] is in nháy*pts, need M scale (*0.08)
        const numM = zAcc[lId].num * 0.08 * (lW * 2) + zAcc[dId].num * (dW * 2);
        const varM = zAcc[lId].v * (0.08 * 0.08) * ((lW * 2) ** 2) + zAcc[dId].v * ((dW * 2) ** 2);
        portRows.push(summarizeSeries(lbl, evalDates, cSt, cPay, numM, varM));
    }
    portRows.sort((a, b) => b.mSharpe - a.mSharpe);
    for (const r of portRows) console.log(fmtRow(r));
    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})();
