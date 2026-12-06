#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU: NÂNG CAO TỶ LỆ LOẠI TRỪ ĐẦU RIÊNG, ĐÍT RIÊNG & GỘP ĐẦU + ĐÍT
 * ------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (Strict PIT: tại ngày D chỉ sử dụng dữ liệu <= D - 1).
 * Kiểm định trên 15 năm (2012–2026 · 5.371 kỳ), tách bạch 3 giai đoạn độc lập:
 *   - 2012–2019 (8 năm · 2.890 kỳ)
 *   - 2020–2025 (6 năm · 2.146 kỳ)
 *   - 2026      (335 kỳ)
 *
 * 10 Nhóm tín hiệu độc lập cho ĐẦU (0..9) và ĐÍT (0..9):
 *   M01: Chuỗi thứ tự L=3 + L=4 (Bayesian shrinkage) — mốc gốc
 *   M02: Phản hồi nhiệt độ ĐB (EMA ngắn/trung/dài: loại nóng / loại lạnh)
 *   M03: Nhịp Gap & Điểm rơi (loại số vừa về / số gan sâu)
 *   M04: Ma trận chuyển tiếp chéo (Đầu<->Đít, Tổng/Hiệu D-1 -> Đầu/Đít D, Bước nhảy mod 10)
 *   M05: Tín hiệu từ toàn bộ 27 giải Lô D-1 (tần suất Đầu/Đít 27 giải + giải Nhất G1)
 *   M06: Chu kỳ lịch Thứ trong tuần (T2..CN) + Lag 7/14/30 ngày (Strict PIT)
 *   M07: Chuỗi tuyến tính kỷ lục 20 năm (Basic Linear Streaks v2 — exclBayes15/20 gom về Đầu & Đít)
 *   M08: Mô hình ML trực tuyến FTRL-Proximal chuyên biệt 22 đặc trưng cho Đầu & 22 đặc trưng cho Đít
 *   M09: Siêu Hợp Nhất Adaptive Hedge (kết hợp trực tuyến M01..M08)
 *   M10: Lọc chọn lọc ngày tin cậy cao (chỉ vào lệnh top 20% / top 10% ngày có độ tự tin loại cao nhất)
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
    const s = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }
function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }

function zNorm10(arr) {
    let s = 0;
    for (let i = 0; i < 10; i++) s += arr[i];
    const m = s / 10;
    let v = 0;
    for (let i = 0; i < 10; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 10) || 1;
    const out = new Float64Array(10);
    for (let i = 0; i < 10; i++) out[i] = (arr[i] - m) / sd;
    return out;
}

function rankAsc10(scores) {
    // Lower score = higher exclusion priority (predicted LESS likely to appear)
    const idx = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    idx.sort((a, b) => (scores[a] - scores[b]) || (a - b));
    return idx;
}

class FtrlProximal {
    constructor(dim, alpha = 0.05, beta = 1.0, l1 = 0.05, l2 = 4.0) {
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
        return 1 / (1 + Math.exp(-Math.max(-12, Math.min(12, dot))));
    }
    update(feats, y, weight = 1.0) {
        const p = this.predictProb(feats);
        const err = (p - y) * weight;
        for (let i = 0; i < this.dim; i++) {
            const g = err * feats[i];
            const nNew = this.n[i] + g * g;
            const sigma = (Math.sqrt(nNew) - Math.sqrt(this.n[i])) / this.alpha;
            this.z[i] += g - sigma * this.w[i];
            this.n[i] = nNew;
        }
    }
}

function mkStats() {
    const mkP = () => ({ days: 0, wins: 0, expWins: 0, expVar: 0, stake: 0, pay84: 0, pay99: 0 });
    return { all: mkP(), p1: mkP(), p2: mkP(), p26: mkP() };
}
function recP(p, K, win) {
    p.days++; p.stake += K; p.expWins += K / 100; p.expVar += (K / 100) * (1 - K / 100);
    if (win) { p.wins++; p.pay84 += 84; p.pay99 += 99; }
}
function sumP(p) {
    const wr = p.days ? (p.wins / p.days) * 100 : 0;
    const exp = p.days ? (p.expWins / p.days) * 100 : 0;
    const z = p.expVar > 0 ? (p.wins - p.expWins) / Math.sqrt(p.expVar) : 0;
    const r84 = p.stake > 0 ? ((p.pay84 - p.stake) / p.stake) * 100 : 0;
    const r99 = p.stake > 0 ? ((p.pay99 - p.stake) / p.stake) * 100 : 0;
    return { days: p.days, wr: round2(wr), exp: round2(exp), lift: round2(wr - exp), z: round2(z), p: pFromZ(z), r84: round2(r84), r99: round2(r99), p84: Math.round(p.pay84 - p.stake) };
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = new Array(N);
    const dow = new Int32Array(N);
    const specials = new Int32Array(N);
    const heads = new Int32Array(N);
    const tails = new Int32Array(N);
    const g1Heads = new Int32Array(N);
    const g1Tails = new Int32Array(N);
    const p27HeadCnts = new Array(N);
    const p27TailCnts = new Array(N);
    const drawsLinear = new Array(N);

    for (let i = 0; i < N; i++) {
        const dStr = String(raw[i].date).slice(0, 10);
        dates[i] = dStr;
        dow[i] = new Date(`${dStr}T12:00:00Z`).getUTCDay();
        const sp = parseInt(String(raw[i].special).trim().slice(-2), 10);
        specials[i] = sp;
        heads[i] = Math.floor(sp / 10);
        tails[i] = sp % 10;
        drawsLinear[i] = { iso: dStr, special: String(sp).padStart(2, '0') };

        const g1Raw = raw[i].prize1 != null ? parseInt(String(raw[i].prize1).trim().slice(-2), 10) : sp;
        const g1 = Number.isFinite(g1Raw) ? g1Raw : sp;
        g1Heads[i] = Math.floor(g1 / 10);
        g1Tails[i] = g1 % 10;

        const hc = new Uint8Array(10), tc = new Uint8Array(10);
        for (const k of PRIZE27_KEYS) {
            const v = raw[i][k];
            if (v == null) continue;
            const s = String(v).trim();
            if (!/^\d+$/.test(s)) continue;
            const x = parseInt(s.slice(-2), 10);
            hc[Math.floor(x / 10)]++;
            tc[x % 10]++;
        }
        p27HeadCnts[i] = hc;
        p27TailCnts[i] = tc;
    }

    // Online Strict-PIT States
    const pitLin = createPitTracker();
    const oH2 = new Int32Array(100), oH2Tot = new Int32Array(10);
    const oT2 = new Int32Array(100), oT2Tot = new Int32Array(10);
    const oH3 = new Int32Array(1000), oH3Tot = new Int32Array(100);
    const oT3 = new Int32Array(1000), oT3Tot = new Int32Array(100);
    const oH4Map = new Map(), oT4Map = new Map();

    // Cross transitions: Tail_{t-1}->Head_t, Head_{t-1}->Tail_t, Sum_{t-1}->Head/Tail, Diff_{t-1}->Head/Tail, G1_H->H, G1_T->T, Step (d_t - d_{t-1}) mod 10
    const crossTtoH = new Int32Array(100), crossHtoT = new Int32Array(100);
    const crossSumH = new Int32Array(100), crossSumT = new Int32Array(100), crossSumTot = new Int32Array(10);
    const crossDiffH = new Int32Array(100), crossDiffT = new Int32Array(100), crossDiffTot = new Int32Array(10);
    const crossG1H = new Int32Array(100), crossG1HTot = new Int32Array(10);
    const crossG1T = new Int32Array(100), crossG1TTot = new Int32Array(10);
    const stepH = new Int32Array(10), stepT = new Int32Array(10);
    let stepTot = 0;

    // Calendar DOW decaying frequencies
    const dowH = Array.from({ length: 7 }, () => new Float64Array(10));
    const dowT = Array.from({ length: 7 }, () => new Float64Array(10));
    const dowTot = new Float64Array(7);

    // Multi-scale EMAs & Gaps for Head and Tail
    const ema7H = new Float64Array(10).fill(0.1), ema21H = new Float64Array(10).fill(0.1), ema60H = new Float64Array(10).fill(0.1), ema180H = new Float64Array(10).fill(0.1);
    const ema7T = new Float64Array(10).fill(0.1), ema21T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1), ema180T = new Float64Array(10).fill(0.1);
    const lastSeenH = new Int32Array(10).fill(-10), lastSeenT = new Int32Array(10).fill(-10);
    const p27Ema5H = new Float64Array(10).fill(2.7), p27Ema5T = new Float64Array(10).fill(2.7);
    const p27ToDbH = new Float64Array(100), p27ToDbT = new Float64Array(100); // weighted correlation of yesterday P27 counts -> today DB

    // FTRL-Proximal online ML specialized for Head (20 features) and Tail (20 features)
    const ftrlH = new FtrlProximal(20, 0.04, 1.0, 0.08, 6.0);
    const ftrlT = new FtrlProximal(20, 0.04, 1.0, 0.08, 6.0);

    // Models list (each outputs a 10-element "appear likelihood" score; LOWER score = EXCLUDE first!)
    const MODELS = [
        { id: 'M01_chain34',     name: 'M01 · Chuỗi thứ tự L=3 + L=4 (Bayesian)' },
        { id: 'M02_ema_cold',    name: 'M02 · Loại Đầu/Đít Đang Lạnh (EMA7-60 thấp)' },
        { id: 'M03_ema_hot',     name: 'M03 · Loại Đầu/Đít Đang Nóng (Hồi quy trung bình)' },
        { id: 'M04_gap_recent',  name: 'M04 · Loại Đầu/Đít Vừa Về (Chống lặp ngắn)' },
        { id: 'M05_gap_gan',     name: 'M05 · Loại Đầu/Đít Gan Lâu Nhất' },
        { id: 'M06_cross_axis',  name: 'M06 · Chuyển tiếp chéo (Đầu↔Đít, Tổng, Hiệu, G1)' },
        { id: 'M07_p27_loto',    name: 'M07 · Sóng Đầu/Đít 27 Giải Lô D-1 (Loại nóng/lạnh)' },
        { id: 'M08_calendar',    name: 'M08 · Chu kỳ Thứ trong tuần (T2–CN) + Lag 7/14' },
        { id: 'M09_linear_v2',   name: 'M09 · Kỷ Lục Chuỗi Tuyến Tính 20 Năm (Bayes v2)' },
        { id: 'M10_ftrl_ml',     name: 'M10 · Online ML FTRL-Proximal (20 đặc trưng)' },
        { id: 'M11_hedge_all',   name: 'M11 · Siêu Hợp Nhất Adaptive Hedge (Tất cả mô hình)' }
    ];

    // Hedge weights (10 base models: M01..M10)
    const hedgeH = new Float64Array(10).fill(1.0);
    const hedgeT = new Float64Array(10).fill(1.0);

    // Trackers for:
    // - Head-only exclusion: eH = 2 (K=80), eH = 3 (K=70), eH = 5 (K=50)
    // - Tail-only exclusion: eT = 2 (K=80), eT = 3 (K=70), eT = 5 (K=50)
    // - Combined Head+Tail:  eH=1+eT=1 (K=81), eH=3+eT=3 (K=49), eH=5+eT=5 (K=25), eH=7+eT=7 (K=9)
    // - Selective High-Confidence Gate on M11 (only bet when top-excluded z-score gap is in extreme tail)
    const evalKeys = [
        { k: 'H2',  eH: 2, eT: 0, label: 'Đầu riêng -2 (K=80s)' },
        { k: 'H3',  eH: 3, eT: 0, label: 'Đầu riêng -3 (K=70s)' },
        { k: 'H5',  eH: 5, eT: 0, label: 'Đầu riêng -5 (K=50s)' },
        { k: 'T2',  eH: 0, eT: 2, label: 'Đít riêng -2 (K=80s)' },
        { k: 'T3',  eH: 0, eT: 3, label: 'Đít riêng -3 (K=70s)' },
        { k: 'T5',  eH: 0, eT: 5, label: 'Đít riêng -5 (K=50s)' },
        { k: 'HT1', eH: 1, eT: 1, label: 'Đầu+Đít -1/-1 (K=81s)' },
        { k: 'HT3', eH: 3, eT: 3, label: 'Đầu+Đít -3/-3 (K=49s)' },
        { k: 'HT5', eH: 5, eT: 5, label: 'Đầu+Đít -5/-5 (K=25s)' },
        { k: 'HT7', eH: 7, eT: 7, label: 'Đầu+Đít -7/-7 (K=9s)' }
    ];

    const results = {};
    for (const m of MODELS) {
        results[m.id] = {};
        for (const ek of evalKeys) results[m.id][ek.k] = mkStats();
    }

    // Selective confidence-gated tests on M10 (FTRL) & M11 (Hedge) & M09 (Linear v2)
    const gatedAcc = {
        M09_top15pct_HT3: mkStats(),
        M09_top15pct_HT5: mkStats(),
        M10_top15pct_HT3: mkStats(),
        M10_top15pct_HT5: mkStats(),
        M11_top15pct_HT3: mkStats(),
        M11_top15pct_HT5: mkStats(),
        M11_top10pct_HT7: mkStats()
    };

    const getMapCnt = (map, key) => map.get(key) || null;
    const incMapCnt = (map, key, d) => {
        let b = map.get(key);
        if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; map.set(key, b); }
        b.tot++; b.cnt[d]++;
    };

    for (let i = 30; i < N; i++) {
        const dStr = dates[i];
        const y = dStr.slice(0, 4);
        const actH = heads[i], actT = tails[i];
        const prevH = heads[i - 1], prevT = tails[i - 1];
        const prevSum = (prevH + prevT) % 10;
        const prevDiff = Math.abs(prevH - prevT);
        const prevG1H = g1Heads[i - 1], prevG1T = g1Tails[i - 1];
        const pH3 = heads[i - 2] * 10 + prevH;
        const pT3 = tails[i - 2] * 10 + prevT;
        const pH4 = heads[i - 3] * 100 + pH3;
        const pT4 = tails[i - 3] * 100 + pT3;
        const curDow = dow[i];

        const ongoingPrev = extractOngoingLinearStreaks(drawsLinear, i - 1);

        if (y >= '2009') {
            // Compute all 9 analytical signal vectors (higher = more likely to APPEAR; lower = EXCLUDE)
            const sH = Array.from({ length: 10 }, () => new Float64Array(10));
            const sT = Array.from({ length: 10 }, () => new Float64Array(10));

            const bH4 = getMapCnt(oH4Map, pH4);
            const bT4 = getMapCnt(oT4Map, pT4);

            // Linear v2 signal (only compute when y >= 2009)
            const evalLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const linRiskH = new Float64Array(10), linRiskT = new Float64Array(10);
            const b15 = evalLin.exclBayes15 || [];
            const b20 = evalLin.exclBayes20 || [];
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                linRiskH[Math.floor(n / 10)] += w;
                linRiskT[n % 10] += w;
            }
            // Also include any direct tierS/tierA Head/Tail streaks from evalLin if present
            for (const item of (evalLin.topSignals || [])) {
                const risk = Number(item.risk || 0);
                for (const numStr of (item.nums || [])) {
                    const n = parseInt(numStr, 10);
                    linRiskH[Math.floor(n / 10)] += risk * 0.05;
                    linRiskT[n % 10] += risk * 0.05;
                }
            }

            const prevP27H = p27HeadCnts[i - 1], prevP27T = p27TailCnts[i - 1];
            const lag7H = heads[i - 7], lag7T = tails[i - 7];
            const lag14H = heads[i - 14], lag14T = tails[i - 14];

            for (let d = 0; d < 10; d++) {
                // M01: Ordered chains L=3 + L=4 (Bayesian shrinkage)
                const ch3H = (oH3[pH3 * 10 + d] + 3) / (oH3Tot[pH3] + 30);
                const ch4H = ((bH4 ? bH4.cnt[d] : 0) + 3) / ((bH4 ? bH4.tot : 0) + 30);
                sH[0][d] = 0.6 * ch3H + 0.4 * ch4H;
                const ch3T = (oT3[pT3 * 10 + d] + 3) / (oT3Tot[pT3] + 30);
                const ch4T = ((bT4 ? bT4.cnt[d] : 0) + 3) / ((bT4 ? bT4.tot : 0) + 30);
                sT[0][d] = 0.6 * ch3T + 0.4 * ch4T;

                // M02: Cold exclusion (lower EMA = exclude) vs M03: Hot exclusion (mean reversion)
                const momH = (ema7H[d] - ema60H[d]) + 0.5 * (ema21H[d] - ema180H[d]);
                const momT = (ema7T[d] - ema60T[d]) + 0.5 * (ema21T[d] - ema180T[d]);
                sH[1][d] = momH;
                sT[1][d] = momT;
                sH[2][d] = -momH;
                sT[2][d] = -momT;

                // M04: Recent exclusion (small gap = lower score = exclude) vs M05: Gan exclusion (large gap = exclude)
                const gapH = i - lastSeenH[d];
                const gapT = i - lastSeenT[d];
                sH[3][d] = gapH;
                sT[3][d] = gapT;
                sH[4][d] = -gapH;
                sT[4][d] = -gapT;

                // M06: Cross-axis (T_{t-1}->H, Sum->H, Diff->H, G1->H, Step mod 10)
                const stH = (d - prevH + 10) % 10;
                const stT = (d - prevT + 10) % 10;
                sH[5][d] =
                    ((crossTtoH[prevT * 10 + d] + 5) / (oT2Tot[prevT] + 50)) +
                    ((crossSumH[prevSum * 10 + d] + 5) / (crossSumTot[prevSum] + 50)) +
                    ((crossDiffH[prevDiff * 10 + d] + 5) / (crossDiffTot[prevDiff] + 50)) +
                    ((crossG1H[prevG1H * 10 + d] + 5) / (crossG1HTot[prevG1H] + 50)) +
                    ((stepH[stH] + 10) / (stepTot + 100));
                sT[5][d] =
                    ((crossHtoT[prevH * 10 + d] + 5) / (oH2Tot[prevH] + 50)) +
                    ((crossSumT[prevSum * 10 + d] + 5) / (crossSumTot[prevSum] + 50)) +
                    ((crossDiffT[prevDiff * 10 + d] + 5) / (crossDiffTot[prevDiff] + 50)) +
                    ((crossG1T[prevG1T * 10 + d] + 5) / (crossG1TTot[prevG1T] + 50)) +
                    ((stepT[stT] + 10) / (stepTot + 100));

                // M07: 27-Prize Loto D-1 Head/Tail wave (mean-reversion + EMA5)
                sH[6][d] = -(prevP27H[d] - 2.7) * 0.4 - (p27Ema5H[d] - 2.7) * 0.6;
                sT[6][d] = -(prevP27T[d] - 2.7) * 0.4 - (p27Ema5T[d] - 2.7) * 0.6;

                // M08: Calendar DOW + Lag 7/14
                sH[7][d] = ((dowH[curDow][d] + 3) / (dowTot[curDow] + 30)) + (d === lag7H ? -0.01 : 0) + (d === lag14H ? -0.005 : 0);
                sT[7][d] = ((dowT[curDow][d] + 3) / (dowTot[curDow] + 30)) + (d === lag7T ? -0.01 : 0) + (d === lag14T ? -0.005 : 0);

                // M09: Basic Linear Streaks v2 (higher risk -> lower appear score -> exclude)
                sH[8][d] = -linRiskH[d];
                sT[8][d] = -linRiskT[d];
            }

            // Build 20-feature matrix for FTRL-Proximal Head & Tail
            const featsH = new Array(10), featsT = new Array(10);
            const zLinH = zNorm10(linRiskH), zLinT = zNorm10(linRiskT);
            for (let d = 0; d < 10; d++) {
                const gapH = i - lastSeenH[d], gapT = i - lastSeenT[d];
                const stH = (d - prevH + 10) % 10, stT = (d - prevT + 10) % 10;
                featsH[d] = [
                    1.0,
                    (oH2[prevH * 10 + d] + 5) / (oH2Tot[prevH] + 50) - 0.1,
                    sH[0][d] - 0.1,
                    (ema7H[d] - 0.1) * 5,
                    (ema21H[d] - 0.1) * 5,
                    (ema60H[d] - ema180H[d]) * 8,
                    d === prevH ? 1 : 0,
                    d === heads[i - 2] ? 1 : 0,
                    gapH <= 2 ? 1 : 0,
                    Math.min(3, gapH / 10),
                    gapH > 20 ? 1 : 0,
                    (crossTtoH[prevT * 10 + d] + 5) / (oT2Tot[prevT] + 50) - 0.1,
                    (crossSumH[prevSum * 10 + d] + 5) / (crossSumTot[prevSum] + 50) - 0.1,
                    (crossDiffH[prevDiff * 10 + d] + 5) / (crossDiffTot[prevDiff] + 50) - 0.1,
                    (crossG1H[prevG1H * 10 + d] + 5) / (crossG1HTot[prevG1H] + 50) - 0.1,
                    (stepH[stH] + 10) / (stepTot + 100) - 0.1,
                    (prevP27H[d] - 2.7) * 0.3,
                    (p27Ema5H[d] - 2.7) * 0.5,
                    (dowH[curDow][d] + 3) / (dowTot[curDow] + 30) - 0.1,
                    zLinH[d]
                ];
                featsT[d] = [
                    1.0,
                    (oT2[prevT * 10 + d] + 5) / (oT2Tot[prevT] + 50) - 0.1,
                    sT[0][d] - 0.1,
                    (ema7T[d] - 0.1) * 5,
                    (ema21T[d] - 0.1) * 5,
                    (ema60T[d] - ema180T[d]) * 8,
                    d === prevT ? 1 : 0,
                    d === tails[i - 2] ? 1 : 0,
                    gapT <= 2 ? 1 : 0,
                    Math.min(3, gapT / 10),
                    gapT > 20 ? 1 : 0,
                    (crossHtoT[prevH * 10 + d] + 5) / (oH2Tot[prevH] + 50) - 0.1,
                    (crossSumT[prevSum * 10 + d] + 5) / (crossSumTot[prevSum] + 50) - 0.1,
                    (crossDiffT[prevDiff * 10 + d] + 5) / (crossDiffTot[prevDiff] + 50) - 0.1,
                    (crossG1T[prevG1T * 10 + d] + 5) / (crossG1TTot[prevG1T] + 50) - 0.1,
                    (stepT[stT] + 10) / (stepTot + 100) - 0.1,
                    (prevP27T[d] - 2.7) * 0.3,
                    (p27Ema5T[d] - 2.7) * 0.5,
                    (dowT[curDow][d] + 3) / (dowTot[curDow] + 30) - 0.1,
                    zLinT[d]
                ];
            }

            ftrlH.computeWeights();
            ftrlT.computeWeights();
            for (let d = 0; d < 10; d++) {
                sH[9][d] = ftrlH.predictProb(featsH[d]);
                sT[9][d] = ftrlT.predictProb(featsT[d]);
            }

            // Normalize all 10 base models & compute M11 Hedge Ensemble
            const zH = sH.map(zNorm10);
            const zT = sT.map(zNorm10);
            let sumHH = 0, sumHT = 0;
            for (let m = 0; m < 10; m++) { sumHH += hedgeH[m]; sumHT += hedgeT[m]; }
            const ensH = new Float64Array(10), ensT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                let sh = 0, st = 0;
                for (let m = 0; m < 10; m++) {
                    sh += hedgeH[m] * zH[m][d];
                    st += hedgeT[m] * zT[m][d];
                }
                ensH[d] = sh / sumHH;
                ensT[d] = st / sumHT;
            }
            const allH = [...zH, zNorm10(ensH)];
            const allT = [...zT, zNorm10(ensT)];

            if (y >= '2012') {
                const pKey = y <= '2019' ? 'p1' : (y <= '2025' ? 'p2' : 'p26');
                for (let mIdx = 0; mIdx < MODELS.length; mIdx++) {
                    const mId = MODELS[mIdx].id;
                    const rH = rankAsc10(allH[mIdx]);
                    const rT = rankAsc10(allT[mIdx]);
                    for (const ek of evalKeys) {
                        const K = (10 - ek.eH) * (10 - ek.eT);
                        const hExcl = rH.slice(0, ek.eH).includes(actH);
                        const tExcl = rT.slice(0, ek.eT).includes(actT);
                        const win = !hExcl && !tExcl;
                        recP(results[mId][ek.k].all, K, win);
                        recP(results[mId][ek.k][pKey], K, win);
                    }
                }

                // Selective confidence-gated checks: only bet when the excluded digits have unusually strong negative z-score separation
                const checkGate = (key, scoresH, scoresT, eH, eT, thrSumZ) => {
                    const rH = rankAsc10(scoresH), rT = rankAsc10(scoresT);
                    const avgNegZ = (
                        rH.slice(0, eH).reduce((a, d) => a - scoresH[d], 0) / eH +
                        rT.slice(0, eT).reduce((a, d) => a - scoresT[d], 0) / eT
                    ) / 2;
                    if (avgNegZ >= thrSumZ) {
                        const K = (10 - eH) * (10 - eT);
                        const win = !rH.slice(0, eH).includes(actH) && !rT.slice(0, eT).includes(actT);
                        recP(gatedAcc[key].all, K, win);
                        recP(gatedAcc[key][pKey], K, win);
                    }
                };
                checkGate('M09_top15pct_HT3', allH[8], allT[8], 3, 3, 1.05);
                checkGate('M09_top15pct_HT5', allH[8], allT[8], 5, 5, 0.78);
                checkGate('M10_top15pct_HT3', allH[9], allT[9], 3, 3, 1.15);
                checkGate('M10_top15pct_HT5', allH[9], allT[9], 5, 5, 0.85);
                checkGate('M11_top15pct_HT3', allH[10], allT[10], 3, 3, 1.18);
                checkGate('M11_top15pct_HT5', allH[10], allT[10], 5, 5, 0.88);
                checkGate('M11_top10pct_HT7', allH[10], allT[10], 7, 7, 0.56);
            }

            // Online Hedge & FTRL updates STRICTLY AFTER observing draw i!
            for (let m = 0; m < 10; m++) {
                const rH = rankAsc10(zH[m]), rT = rankAsc10(zT[m]);
                const hPass = !rH.slice(0, 3).includes(actH);
                const tPass = !rT.slice(0, 3).includes(actT);
                hedgeH[m] = Math.max(0.2, Math.min(5.0, hedgeH[m] * 0.996 * Math.exp((hPass ? 0.3 : -0.7) * 0.08)));
                hedgeT[m] = Math.max(0.2, Math.min(5.0, hedgeT[m] * 0.996 * Math.exp((tPass ? 0.3 : -0.7) * 0.08)));
            }
            for (let d = 0; d < 10; d++) {
                const yH = d === actH ? 1 : 0, yT = d === actT ? 1 : 0;
                ftrlH.update(featsH[d], yH, yH ? 9.0 : 1.0);
                ftrlT.update(featsT[d], yT, yT ? 9.0 : 1.0);
            }
        }

        // Update ALL historical states STRICTLY AFTER observing draw i!
        updatePitTracker(pitLin, ongoingPrev, drawsLinear[i].special, drawsLinear[i - 1].iso);
        oH2[prevH * 10 + actH]++; oH2Tot[prevH]++;
        oT2[prevT * 10 + actT]++; oT2Tot[prevT]++;
        oH3[pH3 * 10 + actH]++; oH3Tot[pH3]++;
        oT3[pT3 * 10 + actT]++; oT3Tot[pT3]++;
        incMapCnt(oH4Map, pH4, actH);
        incMapCnt(oT4Map, pT4, actT);

        crossTtoH[prevT * 10 + actH]++;
        crossHtoT[prevH * 10 + actT]++;
        crossSumH[prevSum * 10 + actH]++;
        crossSumT[prevSum * 10 + actT]++;
        crossSumTot[prevSum]++;
        crossDiffH[prevDiff * 10 + actH]++;
        crossDiffT[prevDiff * 10 + actT]++;
        crossDiffTot[prevDiff]++;
        crossG1H[prevG1H * 10 + actH]++; crossG1HTot[prevG1H]++;
        crossG1T[prevG1T * 10 + actT]++; crossG1TTot[prevG1T]++;
        stepH[(actH - prevH + 10) % 10]++;
        stepT[(actT - prevT + 10) % 10]++;
        stepTot++;

        dowTot[curDow] = dowTot[curDow] * 0.998 + 1;
        for (let d = 0; d < 10; d++) {
            dowH[curDow][d] = dowH[curDow][d] * 0.998 + (d === actH ? 1 : 0);
            dowT[curDow][d] = dowT[curDow][d] * 0.998 + (d === actT ? 1 : 0);

            const ih = d === actH ? 1 : 0, it = d === actT ? 1 : 0;
            ema7H[d] = ema7H[d] * (6 / 8) + ih * (2 / 8);
            ema21H[d] = ema21H[d] * (20 / 22) + ih * (2 / 22);
            ema60H[d] = ema60H[d] * (59 / 61) + ih * (2 / 61);
            ema180H[d] = ema180H[d] * (179 / 181) + ih * (2 / 181);
            ema7T[d] = ema7T[d] * (6 / 8) + it * (2 / 8);
            ema21T[d] = ema21T[d] * (20 / 22) + it * (2 / 22);
            ema60T[d] = ema60T[d] * (59 / 61) + it * (2 / 61);
            ema180T[d] = ema180T[d] * (179 / 181) + it * (2 / 181);
            p27Ema5H[d] = p27Ema5H[d] * 0.72 + p27HeadCnts[i][d] * 0.28;
            p27Ema5T[d] = p27Ema5T[d] * 0.72 + p27TailCnts[i][d] * 0.28;
        }
        lastSeenH[actH] = i;
        lastSeenT[actT] = i;
    }

    console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(2)}s.\n`);

    // 1. Head-only vs Tail-only comparison across all 11 models (at -3 digits, K=70s, random=70%)
    console.log('=== 1. SO SÁNH ĐẦU RIÊNG (-3 ĐẦU, K=70s) VS ĐÍT RIÊNG (-3 ĐÍT, K=70s) QUA 15 NĂM (2012-2026) ===');
    console.log('Mô hình'.padEnd(50) + '| ĐẦU RIÊNG -3 (NN 70%)         | ĐÍT RIÊNG -3 (NN 70%)         | GỘP -3/-3 (K=49s, NN 49%)       | GỘP -5/-5 (K=25s, NN 25%)');
    console.log('-'.repeat(168));
    for (const m of MODELS) {
        const h3 = sumP(results[m.id].H3.all);
        const t3 = sumP(results[m.id].T3.all);
        const ht3 = sumP(results[m.id].HT3.all);
        const ht5 = sumP(results[m.id].HT5.all);
        console.log(
            m.name.padEnd(50) +
            `| ${h3.wr.toFixed(2)}% (${fmtS(h3.lift,2)}%, z=${fmtS(h3.z,2).padStart(5)}) r84=${fmtS(h3.r84,1).padStart(5)}% ` +
            `| ${t3.wr.toFixed(2)}% (${fmtS(t3.lift,2)}%, z=${fmtS(t3.z,2).padStart(5)}) r84=${fmtS(t3.r84,1).padStart(5)}% ` +
            `| ${ht3.wr.toFixed(2)}% (${fmtS(ht3.lift,2)}%, z=${fmtS(ht3.z,2).padStart(5)}) r84=${fmtS(ht3.r84,1).padStart(5)}% ` +
            `| ${ht5.wr.toFixed(2)}% (${fmtS(ht5.lift,2)}%, z=${fmtS(ht5.z,2).padStart(5)}) r84=${fmtS(ht5.r84,1).padStart(5)}%`
        );
    }

    // 2. Flatten ALL 11 models x 10 evalKeys (110 combos) and show top 15 by z-score & ROI 1:84
    const flat = [];
    for (const m of MODELS) {
        for (const ek of evalKeys) {
            const all = sumP(results[m.id][ek.k].all);
            const p1 = sumP(results[m.id][ek.k].p1);
            const p2 = sumP(results[m.id][ek.k].p2);
            const p26 = sumP(results[m.id][ek.k].p26);
            flat.push({ id: `${m.id}_${ek.k}`, label: `${m.name} | ${ek.label}`, all, p1, p2, p26 });
        }
    }
    flat.sort((a, b) => b.all.z - a.all.z);
    console.log('\n=== 2. TOP 15 KẾT QUẢ CAO NHẤT TRONG 110 TỔ HỢP (15 NĂM 2012-2026) ===');
    flat.slice(0, 15).forEach((x, idx) => {
        console.log(
            `${String(idx + 1).padStart(2)}. ${x.label.padEnd(72)} | 15Y: ${x.all.wr}% vs ${x.all.exp}% (${fmtS(x.all.lift)}%, z=${fmtS(x.all.z)}, p=${x.all.p}) ROI84=${fmtS(x.all.r84,1)}% ROI99=${fmtS(x.all.r99,1)}% | 12-19:${fmtS(x.p1.z)} 20-25:${fmtS(x.p2.z)} 2026:${fmtS(x.p26.z)}(r84=${fmtS(x.p26.r84,1)}%)`
        );
    });

    console.log('\n=== 3. KIỂM ĐỊNH CỔNG CHỌN LỌC NGÀY TỰ TIN CAO (TOP 10–15% NGÀY MẠNH NHẤT) ===');
    for (const [k, st] of Object.entries(gatedAcc)) {
        const a = sumP(st.all), p1 = sumP(st.p1), p2 = sumP(st.p2), p26 = sumP(st.p26);
        console.log(`  ${k.padEnd(20)} | ${a.days}k | 15Y: ${a.wr}% vs ${a.exp}% (${fmtS(a.lift)}%, z=${fmtS(a.z)}, p=${a.p}) ROI84=${fmtS(a.r84,1)}% ROI99=${fmtS(a.r99,1)}% | 12-19 r84=${fmtS(p1.r84,1)}% | 20-25 r84=${fmtS(p2.r84,1)}% | 2026 r84=${fmtS(p26.r84,1)}%`);
    }

    // Export full research CSV
    const reportsDir = path.join(__dirname, '..', 'reports');
    fs.mkdirSync(reportsDir, { recursive: true });
    const csvLines = [
        'rank,model_eval,days_15y,win_pct_15y,exp_pct_15y,lift_pct_15y,z_15y,p_15y,roi84_15y,roi99_15y,z_2012_2019,roi84_2012_2019,z_2020_2025,roi84_2020_2025,z_2026,roi84_2026'
    ];
    flat.forEach((x, idx) => {
        csvLines.push([
            idx + 1, `"${x.label}"`, x.all.days, x.all.wr, x.all.exp, x.all.lift, x.all.z, x.all.p,
            x.all.r84, x.all.r99, x.p1.z, x.p1.r84, x.p2.z, x.p2.r84, x.p26.z, x.p26.r84
        ].join(','));
    });
    const outCsv = path.join(reportsDir, 'nghien_cuu_cai_tien_loai_dau_dit_10_nhom_AI_15_nam.csv');
    fs.writeFileSync(outCsv, '\uFEFF' + csvLines.join('\n') + '\n', 'utf8');
    console.log(`\nSaved full 110-combo research CSV to: ${outCsv}`);
}

main().catch(err => { console.error(err); process.exit(1); });
