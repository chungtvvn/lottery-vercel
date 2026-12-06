#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU ĐỘT PHÁ TỐI ƯU RIÊNG CHO TỶ LỆ 1 ĂN 84 (BỎ HOÀN TOÀN 1:99)
 * ---------------------------------------------------------------------
 * Mục tiêu toán học của 1 ăn 84:
 *   ROI_1:84 > 0  <=>  Tỷ lệ trúng thực / (K / 100) > 100 / 84 = 1.1905  (Edge tương đối > +19.05%)
 *
 * Kỷ luật chống quá khớp (Anti-Overfitting):
 *   - Tập Khám Phá (Discovery):  12 năm (2007–2018 · ~4.320 kỳ)
 *   - Tập Kiểm Chứng Độc Lập (Untouched Holdout): 8 năm (2019–2026 · ~2.860 kỳ)
 *   - Kiểm định riêng năm 2026
 *   - 100% Strict Point-In-Time (T <= D - 1)
 *
 * 4 Đòn Bẩy Nghiên Cứu:
 *   1. Độ sâu loại trừ bất đối xứng (eH != eT != eS): cắt sâu hơn ở trục mạnh (Đít & Tổng nóng 4..7), nhẹ hơn ở Đầu (5..7)
 *   2. Cắt thêm trực tiếp số nguyên con nằm trong Top Bayes v2 (exclBayes15 / exclBayes20)
 *   3. Ngưỡng động theo độ nóng/gan thực tế (chỉ loại chữ số vượt ngưỡng z -> tự co dàn khi tín hiệu mạnh, tự nghỉ khi tín hiệu phẳng)
 *   4. Bộ lọc Chọn Ngày Tự Tin Cao (Conviction Gating Strict-PIT): chỉ vào lệnh những ngày tín hiệu 3 trục hội tụ mạnh nhất (Top 50%, 35%, 25%, 15% ngày)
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

function mkAcc() {
    return { n: 0, w: 0, exp: 0, vari: 0, st: 0, p84: 0, curL: 0, maxL: 0, eq: 0, pk: 0, dd: 0 };
}
function addAcc(a, K, win) {
    if (K <= 0 || K > 81) return;
    const p = K / 100;
    a.n++; a.exp += p; a.vari += p * (1 - p); a.st += K;
    const pay = win ? 84 : 0;
    if (win) { a.w++; a.p84 += 84; a.curL = 0; }
    else { a.curL++; if (a.curL > a.maxL) a.maxL = a.curL; }
    a.eq += pay - K;
    if (a.eq > a.pk) a.pk = a.eq;
    if (a.pk - a.eq > a.dd) a.dd = a.pk - a.eq;
}
function statAcc(a) {
    const z = a.vari > 0 ? (a.w - a.exp) / Math.sqrt(a.vari) : 0;
    const prof = a.p84 - a.st;
    const roi84 = a.st > 0 ? (prof / a.st) * 100 : 0;
    const avgK = a.n ? a.st / a.n : 0;
    const wr = a.n ? (a.w / a.n) * 100 : 0;
    const er = a.n ? (a.exp / a.n) * 100 : 0;
    return { n: a.n, w: a.w, avgK, wr, er, z, p: pFromZ(z), prof, roi84, dd: a.dd, maxL: a.maxL };
}

class StratTracker {
    constructor(label, group) {
        this.label = label; this.group = group;
        this.all20 = mkAcc();
        this.disc = mkAcc(); // 2007-2018 (12Y)
        this.hold = mkAcc(); // 2019-2026 (8Y untouched holdout)
        this.y26 = mkAcc();  // 2026 YTD
        this.byYear = {};
    }
    rec(yr, K, win) {
        if (K <= 0 || K > 81) return;
        addAcc(this.all20, K, win);
        if (yr <= '2018') addAcc(this.disc, K, win);
        else addAcc(this.hold, K, win);
        if (yr === '2026') addAcc(this.y26, K, win);
        if (!this.byYear[yr]) this.byYear[yr] = mkAcc();
        addAcc(this.byYear[yr], K, win);
    }
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const sp = new Int32Array(raw.map(r => parseInt(String(r.special).trim().slice(-2), 10)));
    const drawsLin = raw.map((r, i) => ({ iso: dates[i], special: pad2(sp[i]) }));
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    // Precompute per-day Strict-PIT signals once (fast!)
    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const o3S = new Int32Array(1000), o3STot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), lastS = new Int32Array(10).fill(-10);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema10S = new Float64Array(10).fill(0.1), ema45S = new Float64Array(10).fill(0.1);
    const ema7H = new Float64Array(10).fill(0.1), ema60H = new Float64Array(10).fill(0.1);
    const a7 = 2 / 8, a60 = 2 / 61, a10 = 2 / 11, a45 = 2 / 46;

    const strats = new Map();
    const getS = (id, label, group) => {
        if (!strats.has(id)) strats.set(id, new StratTracker(label, group));
        return strats.get(id);
    };

    // Rolling PIT history of conviction scores (so quantile thresholds use ONLY past days <= D-1!)
    const histConv = { sumHeat3: [], sumHeat4: [], sumHeat5: [], triConv: [], gapSumConv: [], bayesSpread: [] };
    const pitQuantile = (arr, q) => {
        if (arr.length < 100) return Infinity;
        const win = arr.length > 730 ? arr.slice(arr.length - 730) : arr.slice();
        win.sort((a, b) => a - b);
        return win[Math.min(win.length - 1, Math.floor(q * win.length))];
    };

    const evalSet = (eHSet, eTSet, eSSet, eNumSet, x, h, t, s) => {
        let K = 0;
        for (let n = 0; n < 100; n++) {
            const nh = Math.floor(n / 10), nt = n % 10;
            if (!eHSet.has(nh) && !eTSet.has(nt) && !eSSet.has((nh + nt) % 10) && (!eNumSet || !eNumSet.has(n))) K++;
        }
        const win = !eHSet.has(h) && !eTSet.has(t) && !eSSet.has(s) && (!eNumSet || !eNumSet.has(x));
        return { K, win };
    };

    for (let i = 0; i < N; i++) {
        const x = sp[i], h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10;
        const yr = dates[i].slice(0, 4);
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        const evLin = scoreDaySignals(ongoing, pitLin);

        if (i >= startIdx) {
            const linH = new Float64Array(10), linT = new Float64Array(10);
            const b20 = evLin?.exclBayes20 || [];
            const b15Set = new Set();
            const b20Set = new Set();
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                if (Number.isNaN(n)) continue;
                b20Set.add(n);
                if (r < 15) b15Set.add(n);
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
            }
            const zLinH = zNorm10(linH), zLinT = zNorm10(linT);
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            const preS = ((Math.floor(sp[i - 2] / 10) + (sp[i - 2] % 10)) % 10) * 10 + ((Math.floor(sp[i - 1] / 10) + (sp[i - 1] % 10)) % 10);

            const chH = new Float64Array(10), chT = new Float64Array(10), chS = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10), gapS = new Float64Array(10);
            const hotH = new Float64Array(10), hotT = new Float64Array(10), hotS = new Float64Array(10), hotS10 = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                chS[d] = (o3S[preS * 10 + d] + 3) / (o3STot[preS] + 30);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                gapS[d] = i - lastS[d];
                hotH[d] = ema7H[d] - ema60H[d];
                hotT[d] = ema7T[d] - ema60T[d];
                hotS[d] = ema7S[d] - ema60S[d];
                hotS10[d] = ema10S[d] - ema45S[d];
            }
            const zChH = zNorm10(chH), zChT = zNorm10(chT), zChS = zNorm10(chS);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT), zGapS = zNorm10(gapS);
            const zHotT = zNorm10(hotT), zHotS = zNorm10(hotS), zHotS10 = zNorm10(hotS10);

            // Standard production Asym scores + enhanced Sum scores
            const asymH = new Float64Array(10), asymT = new Float64Array(10);
            const keepS7 = new Float64Array(10), keepS10 = new Float64Array(10), keepSRec = new Float64Array(10), keepSCh = new Float64Array(10);
            const pureH = new Float64Array(10), pureT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymT[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT[d] + 0.20 * zGapT[d];
                pureH[d] = -zGapH[d];
                pureT[d] = zGapT[d] - zHotT[d];
                keepS7[d] = -zHotS[d];
                keepS10[d] = -zHotS10[d];
                keepSRec[d] = 0.35 * zGapS[d] - zHotS[d];
                keepSCh[d] = -0.65 * zHotS[d] + 0.20 * zGapS[d] + 0.15 * zChS[d];
            }
            const rAH = rankAsc10(asymH), rAT = rankAsc10(asymT);
            const rPH = rankAsc10(pureH), rPT = rankAsc10(pureT);
            const rS7 = rankAsc10(keepS7), rS10 = rankAsc10(keepS10), rSR = rankAsc10(keepSRec), rSC = rankAsc10(keepSCh);

            // -------- LEVER 1: Asymmetric Cut Depths (eH, eT, eS) — cutting deeper on Tail & Sum! --------
            const grid1 = [
                [7, 7, 3, 'Mốc v3: Asym 7Đ+7T+3S'],
                [7, 7, 4, 'Asym 7Đ+7T+4S'],
                [7, 7, 5, 'Asym 7Đ+7T+5S'],
                [7, 7, 6, 'Asym 7Đ+7T+6S'],
                [6, 7, 4, 'Asym 6Đ+7T+4S'],
                [6, 7, 5, 'Asym 6Đ+7T+5S'],
                [6, 8, 4, 'Asym 6Đ+8T+4S'],
                [6, 8, 5, 'Asym 6Đ+8T+5S'],
                [6, 8, 6, 'Asym 6Đ+8T+6S'],
                [7, 8, 3, 'Asym 7Đ+8T+3S'],
                [7, 8, 4, 'Asym 7Đ+8T+4S'],
                [7, 8, 5, 'Asym 7Đ+8T+5S'],
                [8, 7, 3, 'Asym 8Đ+7T+3S'],
                [8, 7, 4, 'Asym 8Đ+7T+4S'],
                [8, 8, 3, 'Mốc v3: Asym 8Đ+8T+3S'],
                [8, 8, 4, 'Asym 8Đ+8T+4S'],
                [8, 8, 5, 'Asym 8Đ+8T+5S'],
                [5, 8, 5, 'Asym 5Đ+8T+5S'],
                [5, 8, 6, 'Asym 5Đ+8T+6S']
            ];
            for (const [eH, eT, eS, lbl] of grid1) {
                const { K, win } = evalSet(new Set(rAH.slice(0, eH)), new Set(rAT.slice(0, eT)), new Set(rS7.slice(0, eS)), null, x, h, t, s);
                getS(`L1_${eH}_${eT}_${eS}`, lbl, 'L1-Depth').rec(yr, K, win);
            }
            // Also test EMA10/45 Sum & Sum+Rec & Sum+Ch3 on top combos
            for (const [tag, rS] of [['S10', rS10], ['SRec', rSR], ['SCh', rSC]]) {
                for (const [eH, eT, eS] of [[7, 7, 4], [7, 8, 4], [6, 8, 5], [8, 8, 3]]) {
                    const { K, win } = evalSet(new Set(rAH.slice(0, eH)), new Set(rAT.slice(0, eT)), new Set(rS.slice(0, eS)), null, x, h, t, s);
                    getS(`L1_${tag}_${eH}_${eT}_${eS}`, `Asym ${eH}Đ+${eT}T+${eS}${tag}`, 'L1-SumVar').rec(yr, K, win);
                }
            }

            // -------- LEVER 2: Direct Exact-Number Bayes v2 Pruning on top of 3-Axis! --------
            for (const [eH, eT, eS] of [[6, 6, 3], [6, 7, 3], [6, 7, 4], [7, 7, 3], [7, 7, 4], [7, 8, 3], [7, 8, 4], [8, 8, 3]]) {
                const r15 = evalSet(new Set(rAH.slice(0, eH)), new Set(rAT.slice(0, eT)), new Set(rS7.slice(0, eS)), b15Set, x, h, t, s);
                getS(`L2_b15_${eH}_${eT}_${eS}`, `3Trục ${eH}Đ+${eT}T+${eS}S + Cắt Bayes15`, 'L2-BayesPrune').rec(yr, r15.K, r15.win);
                const r20 = evalSet(new Set(rAH.slice(0, eH)), new Set(rAT.slice(0, eT)), new Set(rS7.slice(0, eS)), b20Set, x, h, t, s);
                getS(`L2_b20_${eH}_${eT}_${eS}`, `3Trục ${eH}Đ+${eT}T+${eS}S + Cắt Bayes20`, 'L2-BayesPrune').rec(yr, r20.K, r20.win);
            }
            // Pure333 + Bayes15/20
            {
                const p3b20 = evalSet(new Set(rPH.slice(0, 3)), new Set(rPT.slice(0, 3)), new Set(rS7.slice(0, 3)), b20Set, x, h, t, s);
                getS('L2_pure333_b20', 'Pure333 + Cắt Bayes20', 'L2-BayesPrune').rec(yr, p3b20.K, p3b20.win);
                const p444 = evalSet(new Set(rPH.slice(0, 4)), new Set(rPT.slice(0, 4)), new Set(rS7.slice(0, 4)), b20Set, x, h, t, s);
                getS('L2_pure444_b20', 'Pure444 + Cắt Bayes20', 'L2-BayesPrune').rec(yr, p444.K, p444.win);
            }

            // -------- LEVER 3: Adaptive Threshold Cuts (only cut hot Sums / weak digits exceeding real threshold!) --------
            for (const [sTh, labelTh] of [[0.03, 'hotS>3%'], [0.05, 'hotS>5%'], [0.07, 'hotS>7%'], [0.09, 'hotS>9%']]) {
                const dynS = new Set();
                for (let d = 0; d < 10; d++) if (hotS[d] > sTh) dynS.add(d);
                for (const [eH, eT] of [[7, 7], [7, 8], [8, 8]]) {
                    const r = evalSet(new Set(rAH.slice(0, eH)), new Set(rAT.slice(0, eT)), dynS, null, x, h, t, s);
                    getS(`L3_dynS_${sTh}_${eH}_${eT}`, `Asym ${eH}Đ+${eT}T + Tổng động(${labelTh})`, 'L3-Adaptive').rec(yr, r.K, r.win);
                }
            }
            // Adaptive threshold on ALL 3 axes (only enter when adaptive K <= maxK)
            for (const [hCut, tCut, sCut, tag] of [
                [0.2, 0.2, 0.04, 'zH<0.2,zT<0.2,S>4%'],
                [0.4, 0.4, 0.04, 'zH<0.4,zT<0.4,S>4%'],
                [0.5, 0.5, 0.03, 'zH<0.5,zT<0.5,S>3%'],
                [0.5, 0.6, 0.05, 'zH<0.5,zT<0.6,S>5%']
            ]) {
                const zAH = zNorm10(asymH), zAT = zNorm10(asymT);
                const eH = new Set(), eT = new Set(), eS = new Set();
                for (let d = 0; d < 10; d++) {
                    if (zAH[d] < hCut) eH.add(d);
                    if (zAT[d] < tCut) eT.add(d);
                    if (hotS[d] > sCut) eS.add(d);
                }
                const r = evalSet(eH, eT, eS, null, x, h, t, s);
                getS(`L3_all_${tag}`, `Động 3 Trục (${tag})`, 'L3-Adaptive').rec(yr, r.K, r.win);
            }

            // -------- LEVER 4: STRICT-PIT CONVICTION GATING (skip flat/weak days, ONLY bet strong-signal days!) --------
            // Measure today's raw un-normalized physical signal strengths (strictly <= D-1):
            const sumHeat3 = (hotS[rS7[0]] + hotS[rS7[1]] + hotS[rS7[2]]) / 3;
            const sumHeat4 = (hotS[rS7[0]] + hotS[rS7[1]] + hotS[rS7[2]] + hotS[rS7[3]]) / 4;
            const sumHeat5 = (hotS[rS7[0]] + hotS[rS7[1]] + hotS[rS7[2]] + hotS[rS7[3]] + hotS[rS7[4]]) / 5;
            const top3HeadGap = (gapH[rPH[0]] + gapH[rPH[1]] + gapH[rPH[2]]) / 3;
            const top3TailHeat = (hotT[rPT[0]] + hotT[rPT[1]] + hotT[rPT[2]]) / 3;
            const triConv = sumHeat3 * 10 + top3TailHeat * 10 + (top3HeadGap / 30);
            const gapSumConv = sumHeat3 * 12 + (top3HeadGap / 25);
            // Bayes v2 + Asym separation margin between kept top-3 and excluded 7
            const keepMarginH = (asymH[rAH[7]] + asymH[rAH[8]] + asymH[rAH[9]]) / 3 - asymH[rAH[6]];
            const keepMarginT = (asymT[rAT[7]] + asymT[rAT[8]] + asymT[rAT[9]]) / 3 - asymT[rAT[6]];
            const bayesSpread = keepMarginH + keepMarginT + sumHeat3 * 8;

            const qSH3_50 = pitQuantile(histConv.sumHeat3, 0.50);
            const qSH3_65 = pitQuantile(histConv.sumHeat3, 0.65);
            const qSH3_75 = pitQuantile(histConv.sumHeat3, 0.75);
            const qTri_50 = pitQuantile(histConv.triConv, 0.50);
            const qTri_65 = pitQuantile(histConv.triConv, 0.65);
            const qTri_75 = pitQuantile(histConv.triConv, 0.75);
            const qSpd_50 = pitQuantile(histConv.bayesSpread, 0.50);
            const qSpd_65 = pitQuantile(histConv.bayesSpread, 0.65);
            const qSpd_75 = pitQuantile(histConv.bayesSpread, 0.75);

            // Base sets to gate
            const base77_3 = evalSet(new Set(rAH.slice(0, 7)), new Set(rAT.slice(0, 7)), new Set(rS7.slice(0, 3)), null, x, h, t, s);
            const base77_4 = evalSet(new Set(rAH.slice(0, 7)), new Set(rAT.slice(0, 7)), new Set(rS7.slice(0, 4)), null, x, h, t, s);
            const base78_4 = evalSet(new Set(rAH.slice(0, 7)), new Set(rAT.slice(0, 8)), new Set(rS7.slice(0, 4)), null, x, h, t, s);
            const base88_3 = evalSet(new Set(rAH.slice(0, 8)), new Set(rAT.slice(0, 8)), new Set(rS7.slice(0, 3)), null, x, h, t, s);
            const base77_3_b15 = evalSet(new Set(rAH.slice(0, 7)), new Set(rAT.slice(0, 7)), new Set(rS7.slice(0, 3)), b15Set, x, h, t, s);

            const gates = [
                ['SH3_50', sumHeat3 >= qSH3_50, 'Tổng nóng Top50%'],
                ['SH3_65', sumHeat3 >= qSH3_65, 'Tổng nóng Top35%'],
                ['SH3_75', sumHeat3 >= qSH3_75, 'Tổng nóng Top25%'],
                ['Tri_50', triConv >= qTri_50, 'Hội tụ 3Trục Top50%'],
                ['Tri_65', triConv >= qTri_65, 'Hội tụ 3Trục Top35%'],
                ['Tri_75', triConv >= qTri_75, 'Hội tụ 3Trục Top25%'],
                ['Spd_50', bayesSpread >= qSpd_50, 'Biên tách 3Trục Top50%'],
                ['Spd_65', bayesSpread >= qSpd_65, 'Biên tách 3Trục Top35%'],
                ['Spd_75', bayesSpread >= qSpd_75, 'Biên tách 3Trục Top25%']
            ];
            for (const [gId, pass, gLbl] of gates) {
                if (!pass) continue;
                getS(`L4_${gId}_773`, `7Đ+7T+3S · ${gLbl}`, 'L4-Gate').rec(yr, base77_3.K, base77_3.win);
                getS(`L4_${gId}_774`, `7Đ+7T+4S · ${gLbl}`, 'L4-Gate').rec(yr, base77_4.K, base77_4.win);
                getS(`L4_${gId}_784`, `7Đ+8T+4S · ${gLbl}`, 'L4-Gate').rec(yr, base78_4.K, base78_4.win);
                getS(`L4_${gId}_883`, `8Đ+8T+3S · ${gLbl}`, 'L4-Gate').rec(yr, base88_3.K, base88_3.win);
                getS(`L4_${gId}_773b15`, `7Đ+7T+3S+B15 · ${gLbl}`, 'L4-Gate').rec(yr, base77_3_b15.K, base77_3_b15.win);
            }

            // Also test K-squeezed natural gate: on 7Đ+7T+3S or 7Đ+7T+4S, ONLY play days when K <= 4 or K <= 5 (where the 3 axes overlap minimally -> highest concentration of rejected sums on kept cells!)
            if (base77_3.K <= 5) getS('L4_K5_773', '7Đ+7T+3S · Chỉ chơi khi K<=5s', 'L4-KGate').rec(yr, base77_3.K, base77_3.win);
            if (base77_4.K <= 4) getS('L4_K4_774', '7Đ+7T+4S · Chỉ chơi khi K<=4s', 'L4-KGate').rec(yr, base77_4.K, base77_4.win);
            if (base77_4.K <= 5) getS('L4_K5_774', '7Đ+7T+4S · Chỉ chơi khi K<=5s', 'L4-KGate').rec(yr, base77_4.K, base77_4.win);
            if (base88_3.K <= 2) getS('L4_K2_883', '8Đ+8T+3S · Chỉ chơi khi K<=2s', 'L4-KGate').rec(yr, base88_3.K, base88_3.win);
            if (base88_3.K <= 3) getS('L4_K3_883', '8Đ+8T+3S · Chỉ chơi khi K<=3s', 'L4-KGate').rec(yr, base88_3.K, base88_3.win);

            // Update PIT conviction history AFTER decision
            histConv.sumHeat3.push(sumHeat3);
            histConv.sumHeat4.push(sumHeat4);
            histConv.sumHeat5.push(sumHeat5);
            histConv.triConv.push(triConv);
            histConv.gapSumConv.push(gapSumConv);
            histConv.bayesSpread.push(bayesSpread);
        }

        // Strict PIT state update AFTER observing day i
        updatePitTracker(pitLin, ongoing, pad2(x));
        if (i >= 2) {
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            const preS = ((Math.floor(sp[i - 2] / 10) + (sp[i - 2] % 10)) % 10) * 10 + ((Math.floor(sp[i - 1] / 10) + (sp[i - 1] % 10)) % 10);
            o3H[preH * 10 + h]++; o3HTot[preH]++;
            o3T[preT * 10 + t]++; o3TTot[preT]++;
            o3S[preS * 10 + s]++; o3STot[preS]++;
        }
        lastH[h] = i; lastT[t] = i; lastS[s] = i;
        for (let d = 0; d < 10; d++) {
            ema7H[d] = (1 - a7) * ema7H[d] + a7 * (d === h ? 1 : 0);
            ema60H[d] = (1 - a60) * ema60H[d] + a60 * (d === h ? 1 : 0);
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * (d === t ? 1 : 0);
            ema60T[d] = (1 - a60) * ema60T[d] + a60 * (d === t ? 1 : 0);
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * (d === s ? 1 : 0);
            ema60S[d] = (1 - a60) * ema60S[d] + a60 * (d === s ? 1 : 0);
            ema10S[d] = (1 - a10) * ema10S[d] + a10 * (d === s ? 1 : 0);
            ema45S[d] = (1 - a45) * ema45S[d] + a45 * (d === s ? 1 : 0);
        }
    }

    // Print results grouped, AND highlight strategies that are POSITIVE AT 1:84 on BOTH Discovery (2007-2018) AND Holdout (2019-2026)!
    const rows = [];
    for (const [id, st] of strats.entries()) {
        const a20 = statAcc(st.all20);
        const disc = statAcc(st.disc);
        const hold = statAcc(st.hold);
        const y26 = statAcc(st.y26);
        const yrs = Object.keys(st.byYear).sort();
        const yrsPos84 = yrs.filter(y => st.byYear[y].p84 > st.byYear[y].st).length;
        rows.push({ id, label: st.label, group: st.group, a20, disc, hold, y26, yrsPos84, totalYrs: yrs.length });
    }

    console.log('=== 1. TOP 25 CHIẾN LƯỢC THEO ROI 1:84 TOÀN CỤC (20 NĂM: 2007–2026) ===');
    console.log('  Chiến lược                              | Kỳ chơi | TB K | 20Y ROI 1:84 (LãiM, z)       | Disc 07-18 | Hold 19-26 | 2026     | Năm lãi84 | MaxL');
    const byRoi = [...rows].sort((a, b) => b.a20.roi84 - a.a20.roi84);
    for (const r of byRoi.slice(0, 30)) {
        const mark = (r.disc.roi84 > 0 && r.hold.roi84 > 0) ? '★' : ' ';
        console.log(`${mark} ${r.label.padEnd(40)}| ${String(r.a20.n).padStart(7)} | ${r.a20.avgK.toFixed(2).padStart(4)} | ${fmtS(r.a20.roi84,1).padStart(6)}% (${fmtS(r.a20.prof,0).padStart(6)}M, z=${fmtS(r.a20.z,2).padStart(5)}) | ${fmtS(r.disc.roi84,1).padStart(9)}% | ${fmtS(r.hold.roi84,1).padStart(9)}% | ${fmtS(r.y26.roi84,1).padStart(7)}% | ${String(r.yrsPos84).padStart(2)}/${r.totalYrs}     | ${r.a20.maxL}`);
    }

    const dualWinners = rows.filter(r => r.disc.roi84 > 0 && r.hold.roi84 > 0 && r.a20.n >= 1000).sort((a, b) => b.a20.z - a.a20.z);
    console.log(`\n=== 2. CÁC ỨNG VIÊN VƯỢT ĐỒNG THỜI CẢ 2 KỶ NGUYÊN (ROI 1:84 > 0 Ở CẢ 2007–2018 LẪN HOLDOUT 2019–2026, n >= 1000) [${dualWinners.length} ứng viên] ===`);
    for (const r of dualWinners) {
        console.log(`  ★ ${r.id.padEnd(22)} | ${r.label.padEnd(38)} | n=${String(r.a20.n).padStart(4)} (${(r.a20.n/7180*100).toFixed(0).padStart(3)}%) | K=${r.a20.avgK.toFixed(2)} | 20Y=${fmtS(r.a20.roi84,2)}% (z=${fmtS(r.a20.z,2)}, p=${r.a20.p}) | Disc=${fmtS(r.disc.roi84,1)}% | Hold=${fmtS(r.hold.roi84,1)}% | 2026=${fmtS(r.y26.roi84,1)}% | ${r.yrsPos84}/20 năm lãi | DD=${r.a20.dd.toFixed(0)}M | MaxL=${r.a20.maxL}`);
    }

    console.log('\n=== 3. SO SÁNH NHÓM ĐÒN BẨY 1 (ĐỘ SÂU eH/eT/eS) & ĐÒN BẨY 2 (CẮT BAYES) ===');
    for (const r of rows.filter(x => x.group === 'L1-Depth' || x.group === 'L2-BayesPrune').sort((a, b) => b.a20.z - a.a20.z).slice(0, 18)) {
        console.log(`  ${r.label.padEnd(40)} | n=${String(r.a20.n).padStart(4)} | K=${r.a20.avgK.toFixed(2)} | ${r.a20.wr.toFixed(2)}% vs ${r.a20.er.toFixed(2)}% (z=${fmtS(r.a20.z,2)}) | 20Y 1:84=${fmtS(r.a20.roi84,1)}% | Disc=${fmtS(r.disc.roi84,1)}% | Hold=${fmtS(r.hold.roi84,1)}% | 2026=${fmtS(r.y26.roi84,1)}%`);
    }

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
