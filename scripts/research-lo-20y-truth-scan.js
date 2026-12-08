#!/usr/bin/env node
'use strict';

/**
 * QUÉT CHÂN LÝ 20 NĂM STRICT-PIT CHO LÔ (2007–2026 · 7.182 KỲ)
 * ------------------------------------------------------------
 * Kiểm định KHÔNG THIÊN KIẾN > 25 đặc trưng Lô độc lập trên CẢ 2 KỶ NGUYÊN:
 *   - Discovery (2007–2018 · ~4.280 kỳ)
 *   - Holdout   (2019–2026 · ~2.902 kỳ)
 *   - Và năm 2026 riêng biệt
 * Đánh giá cả 2 chiều (+ Theo tín hiệu & - Đánh ngược tín hiệu) trên Top 2 / Top 4 / Top 6 / Top 10
 * với chuẩn dự án 22K ăn 80K (random ROI = -1.82%) và chuẩn bảo thủ 23K ăn 80K (random ROI = -6.09%).
 *
 * Mục tiêu: Tìm ra những tín hiệu Lô CÓ THẬT CẢ 2 KỶ NGUYÊN (không chỉ ăn may 2020–2026)!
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

const BO_MAP = new Int32Array(100);
{
    const m = new Map();
    for (let n = 0; n < 100; n++) {
        const a = Math.floor(n / 10) % 5, b = (n % 10) % 5;
        const k = a <= b ? `${a}${b}` : `${b}${a}`;
        if (!m.has(k)) m.set(k, m.size);
        BO_MAP[n] = m.get(k);
    }
}

function pad2(n) { return String(n).padStart(2, '0'); }
function mirrorOf(x) { return (x % 10) * 10 + Math.floor(x / 10); }
function bongOf(x) { return ((Math.floor(x / 10) + 5) % 10) * 10 + (((x % 10) + 5) % 10); }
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

function topBottomK(scores, K) {
    const idx = Array.from({ length: 100 }, (_, i) => i);
    idx.sort((a, b) => (scores[b] - scores[a]) || (a - b));
    return { top: idx.slice(0, K), bot: idx.slice(100 - K).reverse() };
}

class LoStat {
    constructor(id, label) {
        this.id = id; this.label = label;
        this.n = 0; this.bets = 0; this.hits = 0;
        this.disc = { bets: 0, hits: 0 };
        this.hold = { bets: 0, hits: 0 };
        this.y26 = { bets: 0, hits: 0 };
    }
    rec(yr, picks, cntArr) {
        this.n++;
        let h = 0;
        for (let i = 0; i < picks.length; i++) h += cntArr[picks[i]];
        const b = picks.length;
        this.bets += b; this.hits += h;
        const seg = yr <= '2018' ? this.disc : this.hold;
        seg.bets += b; seg.hits += h;
        if (yr === '2026') { this.y26.bets += b; this.y26.hits += h; }
    }
    summary() {
        // Under uniform 27 independent draws: mean nháy per pick = 0.27, var ≈ 0.27 * 0.99 ≈ 0.2673
        const rate = this.bets ? this.hits / this.bets : 0;
        const z = this.bets ? (this.hits - 0.27 * this.bets) / Math.sqrt(0.2673 * this.bets) : 0;
        const roi22 = this.bets ? ((this.hits * 80 - this.bets * 22) / (this.bets * 22)) * 100 : 0;
        const roi23 = this.bets ? ((this.hits * 80 - this.bets * 23) / (this.bets * 23)) * 100 : 0;
        const dZ = this.disc.bets ? (this.disc.hits - 0.27 * this.disc.bets) / Math.sqrt(0.2673 * this.disc.bets) : 0;
        const hZ = this.hold.bets ? (this.hold.hits - 0.27 * this.hold.bets) / Math.sqrt(0.2673 * this.hold.bets) : 0;
        const dR22 = this.disc.bets ? ((this.disc.hits * 80 - this.disc.bets * 22) / (this.disc.bets * 22)) * 100 : 0;
        const hR22 = this.hold.bets ? ((this.hold.hits * 80 - this.hold.bets * 22) / (this.hold.bets * 22)) * 100 : 0;
        const y26R22 = this.y26.bets ? ((this.y26.hits * 80 - this.y26.bets * 22) / (this.y26.bets * 22)) * 100 : 0;
        return { id: this.id, label: this.label, rate, z, roi22, roi23, dZ, hZ, dR22, hR22, y26R22 };
    }
}

(async () => {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;

    const dates = new Array(N);
    const sp = new Int32Array(N);
    const p27Arr = new Array(N);
    const cntArrs = new Array(N);
    const drawsLin = new Array(N);

    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        sp[i] = parseInt(String(raw[i].special).trim().slice(-2), 10);
        drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };
        const p27 = [];
        const cnt = new Uint8Array(100);
        for (const k of PRIZE_KEYS) {
            if (raw[i][k] == null) continue;
            const v = parseInt(String(raw[i][k]).trim().slice(-2), 10);
            if (v >= 0 && v < 100) { p27.push(v); cnt[v]++; }
        }
        p27Arr[i] = p27;
        cntArrs[i] = cnt;
    }

    // Incremental PIT states (O(1) per day!)
    const pitLin = createPitTracker();
    const lastSeen = new Int32Array(100).fill(-5);
    const gapSum = new Float64Array(100), gapCnt = new Int32Array(100);
    const prev1 = new Uint8Array(100), prev2 = new Uint8Array(100), prev3 = new Uint8Array(100);
    const prev1H = new Int32Array(10), prev1T = new Int32Array(10);

    // Multi-scale EMAs on 100 numbers & 10-digit/15-bo axes (27 prizes)
    const e3 = new Float64Array(100).fill(0.27), e7 = new Float64Array(100).fill(0.27);
    const e21 = new Float64Array(100).fill(0.27), e60 = new Float64Array(100).fill(0.27);
    const e180 = new Float64Array(100).fill(0.27), e730 = new Float64Array(100).fill(0.27);
    const allHits = new Int32Array(100);

    const mkAxisE = (len, init) => ({
        e5: new Float64Array(len).fill(init), e30: new Float64Array(len).fill(init),
        e7: new Float64Array(len).fill(init), e60: new Float64Array(len).fill(init),
        e10: new Float64Array(len).fill(init), e90: new Float64Array(len).fill(init)
    });
    const axH = mkAxisE(10, 2.7), axT = mkAxisE(10, 2.7), axS = mkAxisE(10, 2.7), axD = mkAxisE(10, 2.7), axBo = mkAxisE(15, 27 / 15);
    // Đề 3-axis state to test cross-spillover onto Lô
    const deT = mkAxisE(10, 0.1), deS = mkAxisE(10, 0.1);
    const lastDeH = new Int32Array(10).fill(-10), lastDeT = new Int32Array(10).fill(-10);

    // Exponential-decay Markov 100x100 transition matrix (D-1 -> D)
    const trans = new Float32Array(10000);
    const marg = new Float64Array(100);
    let totDec = 0;

    // Positional bridge rolling counters (GĐB/G1/G2/G7 = 8 slots -> 16 digits -> 256 ordered pairs)
    const keySlots = [0, 1, 2, 3, 23, 24, 25, 26];
    const brHit = new Float64Array(256);
    let brTot = 0;

    const a3 = 2 / 4, a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a21 = 2 / 22, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91, a180 = 2 / 181, a730 = 2 / 731;
    const updAx = (st, vals) => {
        for (let k = 0; k < st.e5.length; k++) {
            const v = vals[k];
            st.e5[k] = (1 - a5) * st.e5[k] + a5 * v; st.e30[k] = (1 - a30) * st.e30[k] + a30 * v;
            st.e7[k] = (1 - a7) * st.e7[k] + a7 * v; st.e60[k] = (1 - a60) * st.e60[k] + a60 * v;
            st.e10[k] = (1 - a10) * st.e10[k] + a10 * v; st.e90[k] = (1 - a90) * st.e90[k] + a90 * v;
        }
    };
    const heatAx = (st) => {
        const out = new Float64Array(st.e5.length);
        for (let k = 0; k < out.length; k++) out[k] = 0.30 * (st.e5[k] - st.e30[k]) + 0.35 * (st.e7[k] - st.e60[k]) + 0.35 * (st.e10[k] - st.e90[k]);
        return out;
    };

    const stats = new Map();
    const getS = (id, lbl) => { let s = stats.get(id); if (!s) { s = new LoStat(id, lbl); stats.set(id, s); } return s; };

    for (let i = 0; i < N; i++) {
        const yr = dates[i].slice(0, 4);
        const p27 = p27Arr[i];
        const cnt = cntArrs[i];
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= 60 && yr >= '2007') {
            const prevP27 = p27Arr[i - 1];
            const prevUnique = [...new Set(prevP27)];

            // Feature vectors (length 100)
            const fDrop1 = new Float64Array(100), fDrop2Nhay = new Float64Array(100);
            const fLag2 = new Float64Array(100), fLag3 = new Float64Array(100);
            const fMirror1 = new Float64Array(100), fBong1 = new Float64Array(100), fAdj1 = new Float64Array(100);
            const fEma3_21 = new Float64Array(100), fEma7_60 = new Float64Array(100), fEma60_180 = new Float64Array(100);
            const fEma180_730 = new Float64Array(100), fLongFreq = new Float64Array(100), fEma730 = new Float64Array(100);
            const fGap = new Float64Array(100), fHazard = new Float64Array(100);
            const fCamH = new Float64Array(100), fCamT = new Float64Array(100);
            const fAxH = new Float64Array(100), fAxT = new Float64Array(100), fAxS = new Float64Array(100), fAxD = new Float64Array(100), fAxBo = new Float64Array(100);
            const fMarkov = new Float64Array(100), fBridge = new Float64Array(100);
            const fGdbG1 = new Float64Array(100), fG7Echo = new Float64Array(100);
            const fDeSpill = new Float64Array(100);

            const hH = heatAx(axH), hT = heatAx(axT), hS = heatAx(axS), hD = heatAx(axD), hBo = heatAx(axBo);
            const dT = heatAx(deT), dS = heatAx(deS);

            // Markov PMI from yesterday's 27 prizes
            if (totDec > 30) {
                for (const src of prevUnique) {
                    const off = src * 100, mS = marg[src] + 1;
                    for (let dst = 0; dst < 100; dst++) {
                        const j = trans[off + dst];
                        const exp = (mS * (marg[dst] + 1)) / (totDec + 10);
                        fMarkov[dst] += Math.log((j + 0.5) / (exp + 0.5));
                    }
                }
            }

            // Positional bridge from yesterday's 8 key slots
            if (prevP27.length >= 27 && brTot > 20) {
                const d16 = new Uint8Array(16);
                for (let k = 0; k < 8; k++) {
                    const v = prevP27[keySlots[k]];
                    d16[k * 2] = Math.floor(v / 10);
                    d16[k * 2 + 1] = v % 10;
                }
                for (let a = 0; a < 16; a++) {
                    for (let b = 0; b < 16; b++) {
                        const rate = brHit[a * 16 + b] / brTot;
                        if (rate > 0.27) {
                            const n1 = d16[a] * 10 + d16[b];
                            fBridge[n1] += (rate - 0.27);
                        }
                    }
                }
            }

            // GĐB + G1 + G7 echo
            const spPrev = prevP27[0] ?? 0, g1Prev = prevP27[1] ?? 0;
            fGdbG1[spPrev] += 2; fGdbG1[mirrorOf(spPrev)] += 1.5; fGdbG1[bongOf(spPrev)] += 1;
            fGdbG1[g1Prev] += 1.5; fGdbG1[mirrorOf(g1Prev)] += 1.2;
            const shP = Math.floor(spPrev / 10), stP = spPrev % 10, g1h = Math.floor(g1Prev / 10), g1t = g1Prev % 10;
            fGdbG1[shP * 10 + g1t] += 1; fGdbG1[g1h * 10 + stP] += 1;
            for (let k = 23; k < 27 && k < prevP27.length; k++) {
                const v = prevP27[k];
                fG7Echo[v] += 1.5; fG7Echo[mirrorOf(v)] += 1.0;
            }

            const evLin = scoreDaySignals(ongoing, pitLin, i / 365);

            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10, nd = (nh - nt + 10) % 10;
                const g = i - lastSeen[n];
                const mu = gapCnt[n] >= 5 ? gapSum[n] / gapCnt[n] : 3.7;
                fDrop1[n] = prev1[n];
                fDrop2Nhay[n] = prev1[n] >= 2 ? 1 : 0;
                fLag2[n] = (prev2[n] > 0 && prev1[n] === 0) ? 1 : 0;
                fLag3[n] = (prev3[n] > 0 && prev2[n] === 0 && prev1[n] === 0) ? 1 : 0;
                fMirror1[n] = prev1[mirrorOf(n)];
                fBong1[n] = prev1[bongOf(n)];
                fAdj1[n] = (n > 0 ? prev1[n - 1] : 0) + (n < 99 ? prev1[n + 1] : 0);
                fEma3_21[n] = e3[n] - e21[n];
                fEma7_60[n] = e7[n] - e60[n];
                fEma60_180[n] = e60[n] - e180[n];
                fEma180_730[n] = e180[n] - e730[n];
                fEma730[n] = e730[n];
                fLongFreq[n] = allHits[n] / i;
                fGap[n] = g;
                fHazard[n] = Math.exp(-0.5 * ((g / Math.max(2, mu) - 1.0) / 0.55) ** 2);
                fCamH[n] = prev1H[nh] === 0 ? 1 : -prev1H[nh] * 0.1;
                fCamT[n] = prev1T[nt] === 0 ? 1 : -prev1T[nt] * 0.1;
                fAxH[n] = hH[nh]; fAxT[n] = hT[nt]; fAxS[n] = hS[ns]; fAxD[n] = hD[nd]; fAxBo[n] = hBo[BO_MAP[n]];
                fDeSpill[n] = -dS[ns] - dT[nt] - 0.1 * (i - lastDeH[nh]) - 0.5 * evLin.riskBayes[n];
            }

            const features = [
                ['01_Drop1_Roi', fDrop1],
                ['02_Drop2Nhay', fDrop2Nhay],
                ['03_Lag2_Cach1N', fLag2],
                ['04_Lag3_Cach2N', fLag3],
                ['05_Mirror1_Lon', fMirror1],
                ['06_BongDuong1', fBong1],
                ['07_Adj_Ke1', fAdj1],
                ['08_EMA3_21', fEma3_21],
                ['09_EMA7_60', fEma7_60],
                ['10_EMA60_180', fEma60_180],
                ['11_EMA180_730', fEma180_730],
                ['12_EMA730_Level', fEma730],
                ['13_LongFreq_All', fLongFreq],
                ['14_Gap_LoGan', fGap],
                ['15_WeibullHazard', fHazard],
                ['16_DauCam_Prev', fCamH],
                ['17_DitCam_Prev', fCamT],
                ['18_AxisHead_EMA', fAxH],
                ['19_AxisTail_EMA', fAxT],
                ['20_AxisSum_EMA', fAxS],
                ['21_AxisDiff_EMA', fAxD],
                ['22_AxisBo_EMA', fAxBo],
                ['23_Markov_PMI', fMarkov],
                ['24_PosBridge_8S', fBridge],
                ['25_GDB_G1_Echo', fGdbG1],
                ['26_G7_Echo', fG7Echo],
                ['27_De3Axis_Spill', fDeSpill],
                ['28_NegRiskBayes', Float64Array.from(evLin.riskBayes, v => -v)]
            ];

            for (const [fName, arr] of features) {
                const { top, bot } = topBottomK(arr, 6);
                getS(`${fName}_TOP6`, `${fName} [+] Top6`).rec(yr, top, cnt);
                getS(`${fName}_BOT6`, `${fName} [-] Bot6`).rec(yr, bot, cnt);
            }
        }

        // Strict PIT state updates AFTER observing draw i
        if (i >= 1) updatePitTracker(pitLin, ongoing, pad2(sp[i]), dates[i - 1]);
        const unique = [...new Set(p27)];
        if (i >= 1) {
            const prevU = [...new Set(p27Arr[i - 1])];
            const dec = 0.996;
            totDec = totDec * dec + 1;
            for (let k = 0; k < 100; k++) marg[k] *= dec;
            for (let k = 0; k < 10000; k++) trans[k] *= dec;
            for (const x of unique) marg[x] += 1;
            for (const src of prevU) {
                const off = src * 100;
                for (const dst of unique) trans[off + dst] += 1;
            }
            // Bridge update
            if (p27Arr[i - 1].length >= 27) {
                const decB = 0.992;
                brTot = brTot * decB + 1;
                const d16 = new Uint8Array(16);
                for (let k = 0; k < 8; k++) {
                    const v = p27Arr[i - 1][keySlots[k]];
                    d16[k * 2] = Math.floor(v / 10); d16[k * 2 + 1] = v % 10;
                }
                for (let a = 0; a < 16; a++) {
                    for (let b = 0; b < 16; b++) {
                        brHit[a * 16 + b] = brHit[a * 16 + b] * decB + (cnt[d16[a] * 10 + d16[b]] > 0 ? 1 : 0);
                    }
                }
            }
        }

        const cH = new Int32Array(10), cT = new Int32Array(10), cS = new Int32Array(10), cD = new Int32Array(10), cBo = new Int32Array(15);
        for (const x of p27) {
            const nh = Math.floor(x / 10), nt = x % 10;
            cH[nh]++; cT[nt]++; cS[(nh + nt) % 10]++; cD[(nh - nt + 10) % 10]++; cBo[BO_MAP[x]]++;
        }
        updAx(axH, cH); updAx(axT, cT); updAx(axS, cS); updAx(axD, cD); updAx(axBo, cBo);
        const spH = Math.floor(sp[i] / 10), spT = sp[i] % 10, spS = (spH + spT) % 10;
        const dTV = new Float64Array(10), dSV = new Float64Array(10); dTV[spT] = 1; dSV[spS] = 1;
        updAx(deT, dTV); updAx(deS, dSV);
        lastDeH[spH] = i; lastDeT[spT] = i;

        prev3.set(prev2); prev2.set(prev1); prev1.set(cnt);
        prev1H.set(cH); prev1T.set(cT);
        for (let n = 0; n < 100; n++) {
            const c = cnt[n];
            allHits[n] += c;
            e3[n] = (1 - a3) * e3[n] + a3 * c; e7[n] = (1 - a7) * e7[n] + a7 * c;
            e21[n] = (1 - a21) * e21[n] + a21 * c; e60[n] = (1 - a60) * e60[n] + a60 * c;
            e180[n] = (1 - a180) * e180[n] + a180 * c; e730[n] = (1 - a730) * e730[n] + a730 * c;
            if (c > 0) {
                if (lastSeen[n] >= 0) { gapSum[n] += (i - lastSeen[n]); gapCnt[n]++; }
                lastSeen[n] = i;
            }
        }
    }

    const res = [...stats.values()].map(s => s.summary()).sort((a, b) => b.z - a.z);
    console.log('=== TOP 25 TÍN HIỆU LÔ 20 NĂM STRICT-PIT (2007–2026 · TOP 6 · MỐC NGẪU NHIÊN 0.2700 / 22K=-1.82% / 23K=-6.09%) ===');
    console.log('  Tín hiệu (Top 6)                | Nháy/s | Thực z | 22K ROI | 23K ROI | Disc z (22K%)   | Hold z (22K%)   | 2026 22K%');
    for (const r of res.slice(0, 25)) {
        console.log(`  ${r.label.padEnd(31)} | ${r.rate.toFixed(4)} | ${fmtS(r.z, 2).padStart(6)} | ${fmtS(r.roi22, 2).padStart(6)}% | ${fmtS(r.roi23, 2).padStart(6)}% | ${fmtS(r.dZ, 2).padStart(6)} (${fmtS(r.dR22, 1).padStart(5)}%) | ${fmtS(r.hZ, 2).padStart(6)} (${fmtS(r.hR22, 1).padStart(5)}%) | ${fmtS(r.y26R22, 1).padStart(6)}%`);
    }
    console.log('\n=== BOTTOM 10 TÍN HIỆU YẾU NHẤT (ĐỂ ĐỐI CHIẾU) ===');
    for (const r of res.slice(-10)) {
        console.log(`  ${r.label.padEnd(31)} | ${r.rate.toFixed(4)} | ${fmtS(r.z, 2).padStart(6)} | ${fmtS(r.roi22, 2).padStart(6)}% | ${fmtS(r.roi23, 2).padStart(6)}% | ${fmtS(r.dZ, 2).padStart(6)} (${fmtS(r.dR22, 1).padStart(5)}%) | ${fmtS(r.hZ, 2).padStart(6)} (${fmtS(r.hR22, 1).padStart(5)}%) | ${fmtS(r.y26R22, 1).padStart(6)}%`);
    }
    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})();
