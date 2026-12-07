#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU MỞ RỘNG DÀN SỐ ĐÁNH & TĂNG TỶ LỆ TRÚNG (1 ĂN 84 · 20 NĂM STRICT PIT)
 * -------------------------------------------------------------------------------
 * Mục tiêu: Tìm cách mở rộng dàn từ ~3.5–6s lên 10s, 12s, 15s, 20s, 25s, 30s, 36s
 * để TRÚNG NHIỀU HƠN (rút ngắn chuỗi thua mạnh) MÀ VẪN DƯƠNG BỀN VỮNG ở tỷ lệ 1 ăn 84!
 *
 * 3 Phần kiểm tra 100% Strict Point-In-Time (2007–2026 · 7.181 kỳ):
 *   Phần 1: Quét 12 đặc trưng độc lập 00–99 (Đầu, Đít, Tổng, Hiệu, Bộ 15 hệ, Chạm,
 *           riskBayes 100s, riskAxisDedup 100s, Gan số 00–99, Lô 27 giải & Giải Nhất)
 *           trên dàn mở rộng Top 10 / 20 / 30 / 40 để tìm trục bổ sung CÓ THẬT.
 *   Phần 2: Đánh phẳng (1M/số) theo Bảng Xếp Hạng 100 số liên tục (Top-K trực tiếp
 *           thay vì cắt hộp cứng) từ K=6 đến K=40 dưới các cổng lọc Top 100%/65%/50%/35%/25%.
 *   Phần 3: Kiến Trúc Kim Tự Tháp Phân Tầng Có Lãi Mọi Số Trúng (Ngân sách cố định 10M/ngày,
 *           mọi số trong dàn đều đặt >= 0.125M => trúng số nào cũng thu >= 10.5M, LÃI RÒNG!)
 *           cho K = 10s, 12s, 15s, 20s, 25s, 30s, 36s (cả 3 Trục lẫn Thuần Đầu–Đít).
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

const PRIZE_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

// 15 Bộ Bóng Dương (00..99 -> 0..14)
const BO_MAP = new Int32Array(100);
{
    const keyToId = new Map();
    for (let n = 0; n < 100; n++) {
        const a = Math.floor(n / 10) % 5;
        const b = (n % 10) % 5;
        const k = a <= b ? `${a}${b}` : `${b}${a}`;
        if (!keyToId.has(k)) keyToId.set(k, keyToId.size);
        BO_MAP[n] = keyToId.get(k);
    }
}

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

class Stat {
    constructor(id, label, group) {
        this.id = id; this.label = label; this.group = group;
        this.n = 0; this.w = 0; this.profHits = 0;
        this.kSum = 0; this.st = 0; this.pay = 0; this.expPay = 0; this.varPay = 0;
        this.eq = 0; this.pk = 0; this.dd = 0;
        this.curL = 0; this.maxL = 0;
        this.topWins = []; // track top 3 net wins for Trim3
        this.disc = { n: 0, w: 0, kSum: 0, st: 0, pay: 0 };
        this.hold = { n: 0, w: 0, kSum: 0, st: 0, pay: 0 };
        this.y26  = { n: 0, w: 0, kSum: 0, st: 0, pay: 0 };
        this.byM = new Map(); this.byQ = new Map(); this.byY = new Map();
    }
    rec(dStr, K, win, stake, pay, sumSqW) {
        if (K <= 0 || stake <= 0) return;
        this.n++; this.kSum += K; this.st += stake; this.pay += pay;
        const mu = 0.84 * stake;
        this.expPay += mu;
        this.varPay += Math.max(0, (PAYOUT * PAYOUT * sumSqW) / 100 - mu * mu);
        const net = pay - stake;
        if (win) {
            this.w++;
            if (net >= -1e-6) this.profHits++;
            this.curL = 0;
            if (pay > 0) {
                this.topWins.push(pay);
                if (this.topWins.length > 3) {
                    this.topWins.sort((a, b) => b - a);
                    this.topWins.length = 3;
                }
            }
        } else {
            this.curL++;
            if (this.curL > this.maxL) this.maxL = this.curL;
        }
        this.eq += net;
        if (this.eq > this.pk) this.pk = this.eq;
        if (this.pk - this.eq > this.dd) this.dd = this.pk - this.eq;

        const yr = dStr.slice(0, 4), ym = dStr.slice(0, 7);
        const qk = `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`;
        const seg = yr <= '2018' ? this.disc : this.hold;
        seg.n++; seg.kSum += K; seg.st += stake; seg.pay += pay; if (win) seg.w++;
        if (yr === '2026') { this.y26.n++; this.y26.kSum += K; this.y26.st += stake; this.y26.pay += pay; if (win) this.y26.w++; }
        const bump = (mp, k) => { let o = mp.get(k); if (!o) { o = { st: 0, pay: 0 }; mp.set(k, o); } o.st += stake; o.pay += pay; };
        bump(this.byM, ym); bump(this.byQ, qk); bump(this.byY, yr);
    }
    recFlat(dStr, K, win) { this.rec(dStr, K, win, K, win ? PAYOUT : 0, K); }
    summary() {
        const wr = this.n ? (this.w / this.n) * 100 : 0;
        const avgK = this.n ? this.kSum / this.n : 0;
        const z = this.varPay > 0 ? (this.pay - this.expPay) / Math.sqrt(this.varPay) : 0;
        const prof = this.pay - this.st;
        const roi = this.st > 0 ? (prof / this.st) * 100 : 0;
        const trimPay = this.pay - this.topWins.reduce((a, b) => a + b, 0);
        const trim3 = this.st > 0 ? ((trimPay - this.st) / this.st) * 100 : 0;
        const dRoi = this.disc.st ? ((this.disc.pay - this.disc.st) / this.disc.st) * 100 : 0;
        const hRoi = this.hold.st ? ((this.hold.pay - this.hold.st) / this.hold.st) * 100 : 0;
        const y26Roi = this.y26.st ? ((this.y26.pay - this.y26.st) / this.y26.st) * 100 : 0;
        const mArr = [...this.byM.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const qArr = [...this.byQ.values()];
        const yArr = [...this.byY.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const pctM = mArr.length ? (mArr.filter(([, v]) => v.pay > v.st).length / mArr.length) * 100 : 0;
        const pctQ = qArr.length ? (qArr.filter(v => v.pay > v.st).length / qArr.length) * 100 : 0;
        const posY = yArr.filter(([, v]) => v.pay > v.st).length;
        const pos2026 = yArr.filter(([y, v]) => y >= '2020' && v.pay > v.st).length;
        let curLM = 0, maxLM = 0;
        for (const [, v] of mArr) { if (v.pay <= v.st) { curLM++; if (curLM > maxLM) maxLM = curLM; } else curLM = 0; }
        const cal = this.dd > 0 ? (prof / Math.max(1, yArr.length)) / this.dd : 0;
        return {
            id: this.id, label: this.label, group: this.group, n: this.n, avgK, wr, z,
            prof, roi, trim3, dRoi, hRoi, y26Roi, pctM, pctQ, posY, pos2026, maxL: this.maxL, maxLM, dd: this.dd, cal,
            profHitPct: this.w ? (this.profHits / this.w) * 100 : 0
        };
    }
}

(async () => {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;

    const dates = new Array(N);
    const sp = new Int32Array(N), g1 = new Int32Array(N);
    const H = new Int32Array(N), T = new Int32Array(N), S = new Int32Array(N), D = new Int32Array(N), BO = new Int32Array(N);
    const drawsLin = new Array(N);
    const lotoSets = new Array(N); // count[100] per day across 27 prizes

    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const x = parseInt(String(raw[i].special).trim().slice(-2), 10);
        sp[i] = x;
        const p1 = raw[i].prize1 != null ? parseInt(String(raw[i].prize1).trim().slice(-2), 10) : -1;
        g1[i] = Number.isNaN(p1) ? -1 : p1;
        H[i] = Math.floor(x / 10);
        T[i] = x % 10;
        S[i] = (H[i] + T[i]) % 10;
        D[i] = (H[i] - T[i] + 10) % 10;
        BO[i] = BO_MAP[x];
        drawsLin[i] = { iso: dates[i], special: pad2(x) };
        const cnt = new Uint8Array(100);
        for (const k of PRIZE_KEYS) {
            if (raw[i][k] == null) continue;
            const v = parseInt(String(raw[i][k]).trim().slice(-2), 10);
            if (v >= 0 && v < 100) cnt[v]++;
        }
        lotoSets[i] = cnt;
    }

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const lastS = new Int32Array(10).fill(-10), lastNum = new Int32Array(100).fill(-100);

    // Multi-scale EMAs
    const mkE = (len, init) => ({
        e5: new Float64Array(len).fill(init), e30: new Float64Array(len).fill(init),
        e7: new Float64Array(len).fill(init), e60: new Float64Array(len).fill(init),
        e10: new Float64Array(len).fill(init), e90: new Float64Array(len).fill(init)
    });
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const updE = (st, actIdx) => {
        for (let k = 0; k < st.e5.length; k++) {
            const v = k === actIdx ? 1 : 0;
            st.e5[k] = (1 - a5) * st.e5[k] + a5 * v; st.e30[k] = (1 - a30) * st.e30[k] + a30 * v;
            st.e7[k] = (1 - a7) * st.e7[k] + a7 * v; st.e60[k] = (1 - a60) * st.e60[k] + a60 * v;
            st.e10[k] = (1 - a10) * st.e10[k] + a10 * v; st.e90[k] = (1 - a90) * st.e90[k] + a90 * v;
        }
    };
    const updETouch = (st, h, t) => {
        for (let k = 0; k < 10; k++) {
            const v = (k === h || k === t) ? 1 : 0;
            st.e5[k] = (1 - a5) * st.e5[k] + a5 * v; st.e30[k] = (1 - a30) * st.e30[k] + a30 * v;
            st.e7[k] = (1 - a7) * st.e7[k] + a7 * v; st.e60[k] = (1 - a60) * st.e60[k] + a60 * v;
            st.e10[k] = (1 - a10) * st.e10[k] + a10 * v; st.e90[k] = (1 - a90) * st.e90[k] + a90 * v;
        }
    };
    const heatOf = (st) => {
        const out = new Float64Array(st.e5.length);
        for (let k = 0; k < out.length; k++) {
            out[k] = 0.30 * (st.e5[k] - st.e30[k]) + 0.35 * (st.e7[k] - st.e60[k]) + 0.35 * (st.e10[k] - st.e90[k]);
        }
        return out;
    };

    const emaT = mkE(10, 0.1), emaS = mkE(10, 0.1), emaD = mkE(10, 0.1), emaBo = mkE(15, 1 / 15), emaTouch = mkE(10, 0.19);
    const loto7 = new Int32Array(100);
    const qMSpd = new RollingQuantile(730);
    const qScoreSpread = new RollingQuantile(730);

    const mapS = new Map();
    const getS = (id, lbl, grp) => { let s = mapS.get(id); if (!s) { s = new Stat(id, lbl, grp); mapS.set(id, s); } return s; };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], yr = dStr.slice(0, 4);
        const x = sp[i], h = H[i], t = T[i], s = S[i], df = D[i], bo = BO[i];
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= 10 && yr >= '2007') {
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
            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[p2H * 10 + d] + 3) / (o3HTot[p2H] + 30);
                chT[d] = (o3T[p2T * 10 + d] + 3) / (o3TTot[p2T] + 30);
                gapH[d] = i - lastH[d]; gapT[d] = i - lastT[d];
            }
            const zChH = zNorm(chH), zChT = zNorm(chT), zGapH = zNorm(gapH), zGapT = zNorm(gapT);
            const hotTM = heatOf(emaT), hotSM = heatOf(emaS), hotDM = heatOf(emaD), hotBoM = heatOf(emaBo), hotTouch = heatOf(emaTouch);
            const zHotTM = zNorm(hotTM), zHotSM = zNorm(hotSM), zHotDM = zNorm(hotDM), zHotBoM = zNorm(hotBoM), zHotTouch = zNorm(hotTouch);

            const asymH = new Float64Array(10), asymTM = new Float64Array(10), keepSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                keepSM[d] = -zHotSM[d];
            }
            const rH = rankAsc10(asymH), rT = rankAsc10(asymTM), rS = rankAsc10(keepSM);
            const kmH = (asymH[rH[7]] + asymH[rH[8]] + asymH[rH[9]]) / 3 - asymH[rH[6]];
            const kmT = (asymTM[rT[7]] + asymTM[rT[8]] + asymTM[rT[9]]) / 3 - asymTM[rT[6]];
            const shM = (hotSM[rS[0]] + hotSM[rS[1]] + hotSM[rS[2]]) / 3;
            const multiSpread = kmH + kmT + shM * 10;

            // Continuous 100-number features (higher = MORE DESIRABLE to BET)
            const zRiskB = zNorm(evLin.riskBayes);
            const zRiskA = zNorm(evLin.riskAxisDedup);
            const lotoPrev = lotoSets[i - 1];
            const zLoto7 = zNorm(loto7);

            const f_H = new Float64Array(100), f_T = new Float64Array(100), f_S = new Float64Array(100);
            const f_Diff = new Float64Array(100), f_Bo = new Float64Array(100), f_Touch = new Float64Array(100);
            const f_RiskB = new Float64Array(100), f_RiskA = new Float64Array(100), f_GapN = new Float64Array(100);
            const f_Loto1 = new Float64Array(100), f_Loto7Cool = new Float64Array(100);

            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10, nd = (nh - nt + 10) % 10;
                f_H[n] = asymH[nh];
                f_T[n] = asymTM[nt];
                f_S[n] = keepSM[ns];
                f_Diff[n] = -zHotDM[nd];
                f_Bo[n] = -zHotBoM[BO_MAP[n]];
                f_Touch[n] = -(zHotTouch[nh] + zHotTouch[nt]) * 0.5;
                f_RiskB[n] = -zRiskB[n];
                f_RiskA[n] = -zRiskA[n];
                f_GapN[n] = Math.log(1 + (i - lastNum[n]));
                f_Loto1[n] = lotoPrev[n]; // positive = fell in yesterday's 27 prizes
                f_Loto7Cool[n] = -zLoto7[n];
            }

            // ==================== PART 1: SINGLE-FEATURE AUDIT ON TOP 20 & TOP 35 ====================
            const singleFeats = [
                ['F1_Head', f_H], ['F2_Tail', f_T], ['F3_SumCool', f_S],
                ['F4_DiffCool', f_Diff], ['F5_BoCool', f_Bo], ['F6_TouchCool', f_Touch],
                ['F7_NegRiskBayes100', f_RiskB], ['F8_NegRiskAxis100', f_RiskA],
                ['F9_NumGap', f_GapN], ['F10_LotoYesterdayHot', f_Loto1], ['F11_Loto7Cool', f_Loto7Cool]
            ];
            for (const [fName, arr] of singleFeats) {
                const ord = rankDesc100(arr);
                getS(`P1_${fName}_K20`, `${fName} · Top 20s`, 'PART1_K20').recFlat(dStr, 20, ord.slice(0, 20).includes(x));
                getS(`P1_${fName}_K35`, `${fName} · Top 35s`, 'PART1_K35').recFlat(dStr, 35, ord.slice(0, 35).includes(x));
            }

            // ==================== PART 2: CONTINUOUS 100-NUMBER RANKING SCORES ====================
            const zFH = zNorm(f_H), zFT = zNorm(f_T), zFS = zNorm(f_S), zFR = zNorm(f_RiskB), zFD = zNorm(f_Diff), zFB = zNorm(f_Bo);
            // Model M3: Pure 3-Axis + Full RiskBayes100 (zero new untuned axes!)
            const scoreM3 = new Float64Array(100);
            // Model M5: 3-Axis + Full RiskBayes100 + Diff + Bo
            const scoreM5 = new Float64Array(100);
            // Model M3_NoB: Pure 3-Axis continuous (H + T + S)
            const score3Axis = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const bPen = b20Set.has(n) ? -0.6 : 0;
                score3Axis[n] = 0.38 * zFH[n] + 0.34 * zFT[n] + 0.28 * zFS[n];
                scoreM3[n] = 0.34 * zFH[n] + 0.30 * zFT[n] + 0.24 * zFS[n] + 0.12 * zFR[n] + bPen * 0.25;
                scoreM5[n] = 0.31 * zFH[n] + 0.27 * zFT[n] + 0.22 * zFS[n] + 0.10 * zFR[n] + 0.05 * zFD[n] + 0.05 * zFB[n] + bPen * 0.25;
            }
            const ordM3 = rankDesc100(scoreM3);
            const ordM5 = rankDesc100(scoreM5);
            const ord3A = rankDesc100(score3Axis);

            // Top-10 vs Rank 20 score separation
            const scSpread = (scoreM3[ordM3[0]] + scoreM3[ordM3[1]] + scoreM3[ordM3[2]] + scoreM3[ordM3[3]] + scoreM3[ordM3[4]]) / 5 - scoreM3[ordM3[20]];

            const th50 = qMSpd.q(0.50), th35 = qMSpd.q(0.35), th65 = qMSpd.q(0.65), th75 = qMSpd.q(0.75);
            const thSc50 = qScoreSpread.q(0.50);

            // Benchmark: Current Champion fb50_784m_b20 (K~3.5s) & cs50_7030m (K~6.3s)
            const eh7 = new Set(rH.slice(0, 7)), et8 = new Set(rT.slice(0, 8)), es4 = new Set(rS.slice(0, 4));
            const et7 = new Set(rT.slice(0, 7)), es3 = new Set(rS.slice(0, 3));
            const champNums = [], sat773Nums = [];
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                if (!eh7.has(nh) && !et8.has(nt) && !es4.has(ns) && !b20Set.has(n)) champNums.push(n);
                if (!eh7.has(nh) && !et7.has(nt) && !es3.has(ns)) sat773Nums.push(n);
            }
            if (multiSpread >= th50 && champNums.length > 0) {
                const w = Math.min(CAP, BUDGET / champNums.length);
                const hit = champNums.includes(x);
                getS('BENCH_CHAMP', 'MỐC GỐC · Quán Quân 7Đ+8T+4S+B20 (~3.5s · 10M · Top50%)', 'BENCH')
                    .rec(dStr, champNums.length, hit, w * champNums.length, hit ? PAYOUT * w : 0, w * w * champNums.length);
            }

            // Test Flat Top-K (Direct 100-Number Ranking) across K = 8, 10, 12, 15, 20, 25, 30, 36
            const gates = [
                ['All', true, '100%'],
                ['Top65', multiSpread >= th35, 'Top65%'],
                ['Top50', multiSpread >= th50, 'Top50%'],
                ['Top35', multiSpread >= th65, 'Top35%'],
                ['Top25', multiSpread >= th75, 'Top25%']
            ];
            for (const [gId, pass, gLbl] of gates) {
                if (!pass) continue;
                for (const K of [6, 8, 10, 12, 15, 20, 25, 30, 36]) {
                    const topM3 = ordM3.slice(0, K);
                    getS(`FLAT_M3_${gId}_K${K}`, `Phẳng Top-${K}s (M3 100s) · ${gLbl}`, 'FLAT_WIDE').recFlat(dStr, K, topM3.includes(x));
                    if (gId === 'Top50') {
                        getS(`FLAT_M5_${gId}_K${K}`, `Phẳng Top-${K}s (M5+Hiệu+Bộ) · ${gLbl}`, 'FLAT_M5').recFlat(dStr, K, ordM5.slice(0, K).includes(x));
                        getS(`FLAT_3A_${gId}_K${K}`, `Phẳng Top-${K}s (3 Trục thuần) · ${gLbl}`, 'FLAT_3A').recFlat(dStr, K, ord3A.slice(0, K).includes(x));
                    }
                }
            }

            // ==================== PART 3: PROFITABLE-ON-HIT PYRAMIDS (10M/NGÀY · MỌI SỐ ĐỀU CÓ LÃI KHI TRÚNG!) ====================
            // Helper: evaluate a 3-tier pyramid where:
            //   Tier 1 = coreArr (either champNums or top C of ordM3), budget = share1 * 10M (capped at CAP)
            //   Tier 2 = next N2 numbers of ordM3 (not in Tier 1), budget = share2 * 10M
            //   Tier 3 = next N3 numbers of ordM3 (not in T1/T2), budget = share3 * 10M
            //   Check: if share3 * 10M / N3 >= 0.12M -> EVERY SINGLE NUMBER IN THE PYRAMID YIELDS >= 10.08M (>10M) ON HIT!
            const evalPyramid = (id, lbl, grp, t1Nums, w1Share, n2, w2Share, n3, w3Share, ordRef) => {
                const used = new Set(t1Nums);
                const t2Nums = [], t3Nums = [];
                for (let idx = 0; idx < 100 && t2Nums.length < n2; idx++) {
                    if (!used.has(ordRef[idx])) { t2Nums.push(ordRef[idx]); used.add(ordRef[idx]); }
                }
                for (let idx = 0; idx < 100 && t3Nums.length < n3; idx++) {
                    if (!used.has(ordRef[idx])) { t3Nums.push(ordRef[idx]); used.add(ordRef[idx]); }
                }
                const K = t1Nums.length + t2Nums.length + t3Nums.length;
                if (K <= 0) return;

                // Allocate 10M with cap 3.5M/num; redistribute any overflow cleanly to Tier 2
                let b1 = BUDGET * w1Share, b2 = BUDGET * w2Share, b3 = BUDGET * w3Share;
                let w1 = t1Nums.length ? Math.min(CAP, b1 / t1Nums.length) : 0;
                const used1 = w1 * t1Nums.length;
                const rem1 = Math.max(0, b1 - used1);
                b2 += rem1;
                let w2 = t2Nums.length ? Math.min(CAP, b2 / t2Nums.length) : 0;
                let w3 = t3Nums.length ? Math.min(CAP, b3 / t3Nums.length) : 0;

                const stake = used1 + w2 * t2Nums.length + w3 * t3Nums.length;
                const sumSq = t1Nums.length * w1 * w1 + t2Nums.length * w2 * w2 + t3Nums.length * w3 * w3;
                let pay = 0, hit = false;
                if (t1Nums.includes(x)) { hit = true; pay = PAYOUT * w1; }
                else if (t2Nums.includes(x)) { hit = true; pay = PAYOUT * w2; }
                else if (t3Nums.includes(x)) { hit = true; pay = PAYOUT * w3; }
                getS(id, lbl, grp).rec(dStr, K, hit, stake, pay, sumSq);
            };

            // Continuous exponential-decay allocation over Top-K with guaranteed floor >= 0.125M (profitable on every hit!)
            const evalExpDecay = (id, lbl, grp, K, lambda, ordRef) => {
                const floor = 0.125; // 84 * 0.125 = 10.5M > 10.0M (Lãi >= +0.5M mọi số trúng!)
                const remBudget = BUDGET - floor * K;
                if (remBudget < 0) return;
                const rawW = new Float64Array(K);
                let sW = 0;
                for (let j = 0; j < K; j++) { rawW[j] = Math.exp(-lambda * j); sW += rawW[j]; }
                // Apply cap 3.5M iteratively (1 pass)
                const w = new Float64Array(K);
                for (let j = 0; j < K; j++) w[j] = Math.min(CAP, floor + remBudget * (rawW[j] / sW));
                let stake = 0, sumSq = 0, pay = 0, hit = false;
                for (let j = 0; j < K; j++) {
                    stake += w[j]; sumSq += w[j] * w[j];
                    if (ordRef[j] === x) { hit = true; pay = PAYOUT * w[j]; }
                }
                getS(id, lbl, grp).rec(dStr, K, hit, stake, pay, sumSq);
            };

            for (const [gId, pass, gLbl] of [['Top65', multiSpread >= th35, 'Top65%'], ['Top50', multiSpread >= th50, 'Top50%'], ['Top35', multiSpread >= th65, 'Top35%']]) {
                if (!pass) continue;
                const coreBox = champNums.length > 0 ? champNums : ordM3.slice(0, 3);
                // Anchor = Champ 3-Axis Box (~3.5s) + Ranked Satellites from ordM3 (every single number >= 0.125M -> 100% PROFITABLE ON HIT!)
                evalPyramid(`PYR_BOX_10_${gId}`, `Tháp 10s (65% Lõi3.5 + 35% Lót6.5 · Mọi số lãi) · ${gLbl}`, 'PYRAMID', coreBox, 0.65, 10 - coreBox.length, 0.35, 0, 0, ordM3);
                evalPyramid(`PYR_BOX_12_${gId}`, `Tháp 12s (60% Lõi3.5 + 25% VT4 + 15% Đệm4.5) · ${gLbl}`, 'PYRAMID', coreBox, 0.60, 4, 0.25, Math.max(0, 12 - coreBox.length - 4), 0.15, ordM3);
                evalPyramid(`PYR_BOX_15_${gId}`, `Tháp 15s (60% Lõi3.5 + 20% VT4 + 20% Đệm7.5) · ${gLbl}`, 'PYRAMID', coreBox, 0.60, 4, 0.20, Math.max(0, 15 - coreBox.length - 4), 0.20, ordM3);
                evalPyramid(`PYR_BOX_20_${gId}`, `Tháp 20s (55% Lõi3.5 + 20% VT5 + 25% Đệm11.5) · ${gLbl}`, 'PYRAMID', coreBox, 0.55, 5, 0.20, Math.max(0, 20 - coreBox.length - 5), 0.25, ordM3);
                evalPyramid(`PYR_BOX_24_${gId}`, `Tháp 24s (55% Lõi3.5 + 15% VT5 + 30% Đệm15.5) · ${gLbl}`, 'PYRAMID', coreBox, 0.55, 5, 0.15, Math.max(0, 24 - coreBox.length - 5), 0.30, ordM3);
                evalPyramid(`PYR_BOX_30_${gId}`, `Tháp 30s (50% Lõi3.5 + 15% VT6 + 35% Đệm20.5) · ${gLbl}`, 'PYRAMID', coreBox, 0.50, 6, 0.15, Math.max(0, 30 - coreBox.length - 6), 0.35, ordM3);
                evalPyramid(`PYR_BOX_36_${gId}`, `Tháp 36s (48% Lõi3.5 + 12% VT6 + 40% Đệm26.5) · ${gLbl}`, 'PYRAMID', coreBox, 0.48, 6, 0.12, Math.max(0, 36 - coreBox.length - 6), 0.40, ordM3);

                // Also test Pure Ranked Core (Top 3 of ordM3) + Satellites!
                evalPyramid(`PYR_RNK_12_${gId}`, `Tháp XH 12s (60% Top3 + 25% R4-7 + 15% R8-12) · ${gLbl}`, 'PYR_RANK', ordM3.slice(0, 3), 0.60, 4, 0.25, 5, 0.15, ordM3);
                evalPyramid(`PYR_RNK_18_${gId}`, `Tháp XH 18s (55% Top3 + 20% R4-8 + 25% R9-18) · ${gLbl}`, 'PYR_RANK', ordM3.slice(0, 3), 0.55, 5, 0.20, 10, 0.25, ordM3);
                evalPyramid(`PYR_RNK_24_${gId}`, `Tháp XH 24s (55% Top3 + 15% R4-8 + 30% R9-24) · ${gLbl}`, 'PYR_RANK', ordM3.slice(0, 3), 0.55, 5, 0.15, 16, 0.30, ordM3);
                evalPyramid(`PYR_RNK_30_${gId}`, `Tháp XH 30s (50% Top3 + 15% R4-9 + 35% R10-30) · ${gLbl}`, 'PYR_RANK', ordM3.slice(0, 3), 0.50, 6, 0.15, 21, 0.35, ordM3);

                // Exponential-decay smooth curve over Top-K (every number >= 0.125M!)
                if (gId === 'Top50' || gId === 'Top65') {
                    evalExpDecay(`EXP_12_${gId}`, `Đường Cong Mũ 12s (λ=0.45 · Sàn 0.125M) · ${gLbl}`, 'EXP_CURVE', 12, 0.45, ordM3);
                    evalExpDecay(`EXP_18_${gId}`, `Đường Cong Mũ 18s (λ=0.40 · Sàn 0.125M) · ${gLbl}`, 'EXP_CURVE', 18, 0.40, ordM3);
                    evalExpDecay(`EXP_24_${gId}`, `Đường Cong Mũ 24s (λ=0.40 · Sàn 0.125M) · ${gLbl}`, 'EXP_CURVE', 24, 0.40, ordM3);
                    evalExpDecay(`EXP_30_${gId}`, `Đường Cong Mũ 30s (λ=0.45 · Sàn 0.125M) · ${gLbl}`, 'EXP_CURVE', 30, 0.45, ordM3);
                    evalExpDecay(`EXP_36_${gId}`, `Đường Cong Mũ 36s (λ=0.50 · Sàn 0.125M) · ${gLbl}`, 'EXP_CURVE', 36, 0.50, ordM3);
                }
            }

            qMSpd.push(multiSpread);
            qScoreSpread.push(scSpread);
        }

        // Strict PIT state update AFTER observing day i
        if (i >= 1) updatePitTracker(pitLin, ongoing, pad2(x), dates[i - 1]);
        if (i >= 2) {
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++;
        }
        updE(emaT, t); updE(emaS, s); updE(emaD, df); updE(emaBo, bo); updETouch(emaTouch, h, t);
        lastH[h] = i; lastT[t] = i; lastS[s] = i; lastNum[x] = i;
        const curLoto = lotoSets[i];
        for (let n = 0; n < 100; n++) loto7[n] += curLoto[n];
        if (i >= 7) {
            const oldLoto = lotoSets[i - 7];
            for (let n = 0; n < 100; n++) loto7[n] -= oldLoto[n];
        }
    }

    const all = [...mapS.values()].map(s => s.summary());
    const fmt = (s) => `  ${s.label.padEnd(56)}| n=${String(s.n).padStart(4)} K=${s.avgK.toFixed(1).padStart(4)} | Trúng:${s.wr.toFixed(1).padStart(4)}% (z=${fmtS(s.z,2).padStart(5)}) | 1:84=${fmtS(s.roi,1).padStart(6)}% T3=${fmtS(s.trim3,1).padStart(5)}% (D:${fmtS(s.dRoi,0).padStart(4)}/H:${fmtS(s.hRoi,0).padStart(4)}/26:${fmtS(s.y26Roi,0).padStart(4)}%) | Th:${s.pctM.toFixed(0).padStart(2)}% Q:${s.pctQ.toFixed(0).padStart(2)}% N:${String(s.posY).padStart(2)}/20(${s.pos2026}/7) ML=${String(s.maxL).padStart(3)} DD=${String(Math.round(s.dd)).padStart(4)} Cal=${s.cal.toFixed(3)}`;

    console.log('=== PHẦN 1: QUÉT 11 ĐẶC TRƯNG ĐỘC LẬP TRÊN TOP 20 & TOP 35 (20 NĂM STRICT PIT) ===');
    for (const grp of ['PART1_K20', 'PART1_K35']) {
        console.log(`--- ${grp} ---`);
        for (const s of all.filter(x => x.group === grp).sort((a, b) => b.z - a.z)) console.log(fmt(s));
    }

    console.log('\n=== PHẦN 2: ĐÁNH PHẲNG 1M/SỐ THEO BẢNG XẾP HẠNG 100 SỐ LIÊN TỤC (K=6 → 36) ===');
    for (const s of all.filter(x => x.group === 'BENCH' || (x.group === 'FLAT_WIDE' && (x.id.includes('_Top50_') || x.id.includes('_Top35_') || x.id.includes('_Top25_')))).sort((a, b) => b.roi - a.roi).slice(0, 22)) {
        console.log(fmt(s));
    }

    console.log('\n=== PHẦN 3A: KIM TỰ THÁP PHÂN TẦNG (LÕI 3 TRỤC + VỆ TINH + ĐỆM LÃI · 10M/NGÀY · MỌI SỐ TRÚNG ĐỀU LÃI!) ===');
    for (const s of all.filter(x => x.group === 'BENCH' || x.group === 'PYRAMID').sort((a, b) => (a.avgK - b.avgK) || (b.roi - a.roi))) {
        console.log(fmt(s));
    }

    console.log('\n=== PHẦN 3B: THÁP XẾP HẠNG 100 SỐ & ĐƯỜNG CONG MŨ (MỌI SỐ >= 0.125M => TRÚNG LÀ LÃI!) ===');
    for (const s of all.filter(x => x.group === 'PYR_RANK' || x.group === 'EXP_CURVE').sort((a, b) => b.cal - a.cal)) {
        console.log(fmt(s));
    }

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})();
