#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU VÒNG 2: TỐI ƯU ĐỘ ĐỀU LỢI NHUẬN ĐỀ 1 ĂN 84 (20 NĂM STRICT-PIT)
 * --------------------------------------------------------------------------------------
 * Đột phá kiến trúc so với vòng 1:
 *   1. Bỏ nhiễu raw riskBayes[0..99] (đã chứng minh z = -1.66 ở Phần A); chỉ dùng các trục dương thật sự.
 *   2. Kiểm định CỐ ĐỊNH NGÂN SÁCH NGÀY (Fixed Daily Budget = 10M/ngày, chia đều 10/K cho mỗi số)
 *      vs Đánh cố định 1M/số: giải quyết nghịch lý đánh ít tiền ngày dàn siêu chặt (K=2..4, ROI cao)
 *      và đánh nhiều tiền ngày dàn rộng (K=8, ROI thấp)!
 *   3. Kiểm định PHÂN TẦNG LÕI–VỆ TINH VỚI NGÂN SÁCH CỐ ĐỊNH (Fixed-Budget Core-Satellite):
 *      - Chia ngân sách 10M/ngày thành Lõi 7Đ+8T+4SM (50–70%) + Lót 7Đ+7T+3SM (30–50%)
 *      - Phá chuỗi thua sớm bằng Lót, giữ đỉnh ROI bằng Lõi, kiểm soát tuyệt đối lỗ mỗi ngày <= 10M!
 *   4. Kiểm định Đa Khung Thời Gian (EMA 5/30 + 7/60 + 10/90) cho CẢ Đít lẫn Tổng + thử thêm Tổng mod 3 & Hiệu |H-T| + Bùng nổ ngắn hạn (về >=2 lần trong 3–4 ngày).
 *   5. Đánh giá chuẩn Quỹ Đầu Tư trên 20 năm (2007–2026 · 240 tháng · 80 quý · 20 năm):
 *      - ROI 1:84 (20Y / Disc 07-18 / Holdout 19-26 / 2026)
 *      - % Tháng lãi, Max chuỗi tháng thua liên tiếp, % Quý lãi, % Năm lãi, MaxLoss, MaxDD, Calmar, Sharpe Năm!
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
    return Array.from({ length: arr.length }, (_, i) => i).sort((a, b) => (arr[a] - arr[b]) || (a - b));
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

class SmoothAcc {
    constructor(label, group) {
        this.label = label; this.group = group;
        this.n = 0; this.w = 0; this.exp = 0; this.vari = 0;
        // Exact weighted z-score for uneven stakes: E[pay_i] = 0.84*stake_i (at fair 1:100, E[pay/84] = stake/100!)
        // Wait: for exact fair-null z-score of profit under uniform 00..99:
        // E[net_i] = (0.84 - 1)*stake_i; under uniform null (1:100 fair = 0), E[pay_i] = 0.84 * stake_i;
        // Var(pay_i) = sum_n (84 * w_n)^2 * (1/100) - (0.84 * stake_i)^2 !
        this.netSum = 0; this.fairExpPay = 0; this.fairVarPay = 0; this.actualPay = 0;
        this.st = 0; this.kSum = 0;
        this.curL = 0; this.maxL = 0;
        this.eq = 0; this.pk = 0; this.dd = 0;
        this.byMonth = new Map();
        this.byQuarter = new Map();
        this.byYear = new Map();
        this.disc = { n:0, st:0, p84:0 };
        this.hold = { n:0, st:0, p84:0 };
        this.y26  = { n:0, st:0, p84:0 };
        this.eras = { '07-11': { st:0,p84:0 }, '12-19': { st:0,p84:0 }, '20-25': { st:0,p84:0 }, '2026': { st:0,p84:0 } };
    }
    // weightsMap: array of [num, stakeOnNum]
    recWeights(dateStr, weightsList, actualX) {
        if (!weightsList.length || weightsList.length > 81) return;
        const K = weightsList.length;
        let stakeDay = 0, payDay = 0, sumSqW = 0, hit = false;
        for (let j = 0; j < K; j++) {
            const [num, w] = weightsList[j];
            if (w <= 0) continue;
            stakeDay += w;
            sumSqW += w * w;
            if (num === actualX) { payDay = 84 * w; hit = true; }
        }
        if (stakeDay <= 0) return;

        const p = K / 100;
        this.n++; this.kSum += K; this.exp += p; this.vari += p * (1 - p);
        this.st += stakeDay; this.actualPay += payDay;
        // Exact analytical mean & variance of payout under uniform random draw (00..99):
        const muP = 0.84 * stakeDay;
        const varP = (84 * 84 * sumSqW) / 100 - muP * muP;
        this.fairExpPay += muP;
        this.fairVarPay += Math.max(0, varP);

        if (hit) { this.w++; this.curL = 0; }
        else { this.curL++; if (this.curL > this.maxL) this.maxL = this.curL; }
        const net = payDay - stakeDay;
        this.netSum += net;
        this.eq += net;
        if (this.eq > this.pk) this.pk = this.eq;
        if (this.pk - this.eq > this.dd) this.dd = this.pk - this.eq;

        const ym = dateStr.slice(0, 7), yr = dateStr.slice(0, 4);
        const q = `${yr}-Q${Math.floor((parseInt(dateStr.slice(5, 7), 10) - 1) / 3) + 1}`;
        const bump = (map, key) => {
            let o = map.get(key);
            if (!o) { o = { n: 0, st: 0, p84: 0 }; map.set(key, o); }
            o.n++; o.st += stakeDay; o.p84 += payDay;
        };
        bump(this.byMonth, ym); bump(this.byQuarter, q); bump(this.byYear, yr);

        const seg = yr <= '2018' ? this.disc : this.hold;
        seg.n++; seg.st += stakeDay; seg.p84 += payDay;
        if (yr === '2026') { this.y26.n++; this.y26.st += stakeDay; this.y26.p84 += payDay; }
        const ek = yr <= '2011' ? '07-11' : yr <= '2019' ? '12-19' : yr <= '2025' ? '20-25' : '2026';
        this.eras[ek].st += stakeDay; this.eras[ek].p84 += payDay;
    }
    summary() {
        const zHit = this.vari > 0 ? (this.w - this.exp) / Math.sqrt(this.vari) : 0;
        const zPay = this.fairVarPay > 0 ? (this.actualPay - this.fairExpPay) / Math.sqrt(this.fairVarPay) : 0;
        const prof = this.actualPay - this.st;
        const roi = this.st > 0 ? (prof / this.st) * 100 : 0;
        const dRoi = this.disc.st > 0 ? ((this.disc.p84 - this.disc.st) / this.disc.st) * 100 : 0;
        const hRoi = this.hold.st > 0 ? ((this.hold.p84 - this.hold.st) / this.hold.st) * 100 : 0;
        const y26Roi = this.y26.st > 0 ? ((this.y26.p84 - this.y26.st) / this.y26.st) * 100 : 0;
        const eraRois = Object.fromEntries(Object.entries(this.eras).map(([k, v]) => [k, v.st > 0 ? ((v.p84 - v.st) / v.st) * 100 : 0]));
        const erasPos = Object.values(eraRois).filter(v => v > 0).length;

        const mVals = [...this.byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const qVals = [...this.byQuarter.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const yVals = [...this.byYear.entries()].sort((a, b) => a[0].localeCompare(b[0]));

        const posM = mVals.filter(([, v]) => v.p84 > v.st).length;
        const posQ = qVals.filter(([, v]) => v.p84 > v.st).length;
        const posY = yVals.filter(([, v]) => v.p84 > v.st).length;

        let curLM = 0, maxLM = 0;
        for (const [, v] of mVals) { if (v.p84 <= v.st) { curLM++; if (curLM > maxLM) maxLM = curLM; } else curLM = 0; }
        let curLQ = 0, maxLQ = 0;
        for (const [, v] of qVals) { if (v.p84 <= v.st) { curLQ++; if (curLQ > maxLQ) maxLQ = curLQ; } else curLQ = 0; }

        const annRois = yVals.map(([, v]) => v.st > 0 ? ((v.p84 - v.st) / v.st) * 100 : 0);
        const mAnn = annRois.length ? annRois.reduce((a, b) => a + b, 0) / annRois.length : 0;
        const sdAnn = annRois.length ? Math.sqrt(annRois.reduce((a, b) => a + (b - mAnn) ** 2, 0) / annRois.length) : 1;
        const sharpeY = sdAnn > 0 ? mAnn / sdAnn : 0;
        const avgAnnProf = yVals.length ? prof / yVals.length : 0;
        const calmar = this.dd > 0 ? avgAnnProf / this.dd : 0;

        // Also compute last-7-years (2020-2026) positive count
        const y2026Pos = yVals.filter(([yr, v]) => yr >= '2020' && v.p84 > v.st).length;

        return {
            label: this.label, group: this.group, n: this.n, avgK: this.n ? this.kSum / this.n : 0,
            avgStake: this.n ? this.st / this.n : 0,
            zHit, zPay, pPay: pFromZ(zPay), prof, roi, dRoi, hRoi, y26Roi, eraRois, erasPos,
            dd: this.dd, maxL: this.maxL,
            posM, totM: mVals.length, pctM: mVals.length ? (posM / mVals.length) * 100 : 0, maxLM,
            posQ, totQ: qVals.length, pctQ: qVals.length ? (posQ / qVals.length) * 100 : 0, maxLQ,
            posY, totY: yVals.length, y2026Pos, sharpeY, calmar
        };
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

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), lastS = new Int32Array(10).fill(-10);

    const ema5T = new Float64Array(10).fill(0.1), ema30T = new Float64Array(10).fill(0.1);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema10T = new Float64Array(10).fill(0.1), ema90T = new Float64Array(10).fill(0.1);

    const ema5S = new Float64Array(10).fill(0.1), ema30S = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema10S = new Float64Array(10).fill(0.1), ema90S = new Float64Array(10).fill(0.1);

    const ema7Diff = new Float64Array(10).fill(0.1), ema60Diff = new Float64Array(10).fill(0.1);
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;

    const strats = new Map();
    const getS = (id, label, group) => {
        if (!strats.has(id)) strats.set(id, new SmoothAcc(label, group));
        return strats.get(id);
    };

    const qSpd = new RollingQuantile(730);
    const qMSpd = new RollingQuantile(730);

    const BUDGET = 10.0; // Fixed 10M daily risk budget (1/10x = 1M/day!)

    for (let i = 0; i < N; i++) {
        const dStr = dates[i];
        const x = sp[i], h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10;
        const adiff = Math.abs(h - t);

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
            const zLinH = zNorm(linH), zLinT = zNorm(linT);
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);

            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const hotT7 = new Float64Array(10), hotTM = new Float64Array(10);
            const hotS7 = new Float64Array(10), hotSM = new Float64Array(10);
            const hotDiff = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                hotT7[d] = ema7T[d] - ema60T[d];
                hotTM[d] = 0.30 * (ema5T[d] - ema30T[d]) + 0.35 * (ema7T[d] - ema60T[d]) + 0.35 * (ema10T[d] - ema90T[d]);
                hotS7[d] = ema7S[d] - ema60S[d];
                hotSM[d] = 0.30 * (ema5S[d] - ema30S[d]) + 0.35 * (ema7S[d] - ema60S[d]) + 0.35 * (ema10S[d] - ema90S[d]);
                hotDiff[d] = ema7Diff[d] - ema60Diff[d];
            }
            const zChH = zNorm(chH), zChT = zNorm(chT);
            const zGapH = zNorm(gapH), zGapT = zNorm(gapT);
            const zHotT7 = zNorm(hotT7), zHotTM = zNorm(hotTM);
            const zHotS7 = zNorm(hotS7), zHotSM = zNorm(hotSM), zHotDiff = zNorm(hotDiff);

            // Standard v4 scores vs Multi-Scale scores (smoothed across EMA 5/30 + 7/60 + 10/90)
            const asymH = new Float64Array(10), asymT7 = new Float64Array(10), asymTM = new Float64Array(10);
            const keepS7 = new Float64Array(10), keepSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymT7[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT7[d] + 0.20 * zGapT[d];
                asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                keepS7[d] = -zHotS7[d];
                keepSM[d] = -zHotSM[d];
            }
            const rAH = rankAsc(asymH), rAT7 = rankAsc(asymT7), rATM = rankAsc(asymTM);
            const rS7 = rankAsc(keepS7), rSM = rankAsc(keepSM);

            const keepMarginH = (asymH[rAH[7]] + asymH[rAH[8]] + asymH[rAH[9]]) / 3 - asymH[rAH[6]];
            const keepMarginT7 = (asymT7[rAT7[7]] + asymT7[rAT7[8]] + asymT7[rAT7[9]]) / 3 - asymT7[rAT7[6]];
            const keepMarginTM = (asymTM[rATM[7]] + asymTM[rATM[8]] + asymTM[rATM[9]]) / 3 - asymTM[rATM[6]];
            const sumHeat3 = (hotS7[rS7[0]] + hotS7[rS7[1]] + hotS7[rS7[2]]) / 3;
            const sumHeatM3 = (hotSM[rSM[0]] + hotSM[rSM[1]] + hotSM[rSM[2]]) / 3;

            const spd7 = keepMarginH + keepMarginT7 + sumHeat3 * 8;
            const spdM = keepMarginH + keepMarginTM + sumHeatM3 * 10;

            const thSpd35 = qSpd.q(0.35), thSpd50 = qSpd.q(0.50), thSpd75 = qSpd.q(0.75);
            const thMSpd35 = qMSpd.q(0.35), thMSpd50 = qMSpd.q(0.50), thMSpd75 = qMSpd.q(0.75);

            const buildHard = (eH, eT, eS, rTUse, rSUse, pruneB20 = false) => {
                const eh = new Set(rAH.slice(0, eH)), et = new Set(rTUse.slice(0, eT)), es = new Set(rSUse.slice(0, eS));
                const kept = [];
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10;
                    if (!eh.has(nh) && !et.has(nt) && !es.has((nh + nt) % 10) && (!pruneB20 || !b20Set.has(n))) kept.push(n);
                }
                return kept;
            };

            const s784_7 = buildHard(7, 8, 4, rAT7, rS7, false);
            const s773_7 = buildHard(7, 7, 3, rAT7, rS7, false);
            const s784_M = buildHard(7, 8, 4, rATM, rSM, false);
            const s784_Mb = buildHard(7, 8, 4, rATM, rSM, true);
            const s773_M = buildHard(7, 7, 3, rATM, rSM, false);
            const s774_M = buildHard(7, 7, 4, rATM, rSM, false);
            const s684_M = buildHard(6, 8, 4, rATM, rSM, false);
            const s673_M = buildHard(6, 7, 3, rATM, rSM, false);

            // Helpers to convert number list -> flat 1M/num vs Fixed Daily Budget (10M/day)
            const asFlat = (arr) => arr.map(n => [n, 1.0]);
            const asFixedBudget = (arr, B = BUDGET) => arr.length ? arr.map(n => [n, B / arr.length]) : [];
            const asCoreSatBudget = (coreArr, satUnionArr, coreShare, B = BUDGET) => {
                const coreSet = new Set(coreArr);
                const satOnly = satUnionArr.filter(n => !coreSet.has(n));
                if (!coreArr.length && !satOnly.length) return [];
                if (!coreArr.length) return asFixedBudget(satOnly, B);
                if (!satOnly.length) return asFixedBudget(coreArr, B);
                const cW = (B * coreShare) / coreArr.length;
                const sW = (B * (1 - coreShare)) / satOnly.length;
                return [...coreArr.map(n => [n, cW]), ...satOnly.map(n => [n, sW])];
            };

            // ==================== 1. BASELINE v4 (FLAT 1M/NUM) vs FIXED DAILY BUDGET (10M/DAY) ====================
            if (spd7 >= thSpd50) {
                getS('V4_flat_784', 'Mốc v4 · Spd50 7Đ+8T+4S (1M/số)', 'Baseline').recWeights(dStr, asFlat(s784_7), x);
                getS('V4_flat_773', 'Mốc v4 · Spd50 7Đ+7T+3S (1M/số)', 'Baseline').recWeights(dStr, asFlat(s773_7), x);
                // EXACT SAME PICKS, ONLY SWITCHING TO FIXED DAILY BUDGET 10M/DAY!
                getS('FB_Spd50_784', '🔥 Ngân Sách Cố Định 10M · Spd50 7Đ+8T+4S', 'FixedBudget').recWeights(dStr, asFixedBudget(s784_7), x);
                getS('FB_Spd50_773', '🔥 Ngân Sách Cố Định 10M · Spd50 7Đ+7T+3S', 'FixedBudget').recWeights(dStr, asFixedBudget(s773_7), x);
                // Core-Satellite Fixed Budget 10M/day on v4 picks!
                getS('CS_Spd50_60_40', '💎 Lõi–Lót Cố Định 10M (60/40) · v4 Top50%', 'CoreSat').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.60), x);
                getS('CS_Spd50_50_50', '💎 Lõi–Lót Cố Định 10M (50/50) · v4 Top50%', 'CoreSat').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.50), x);
                getS('CS_Spd50_70_30', '💎 Lõi–Lót Cố Định 10M (70/30) · v4 Top50%', 'CoreSat').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.70), x);
            }
            if (spd7 >= thSpd35) {
                getS('FB_Spd65_784', '🔥 Ngân Sách Cố Định 10M · v4 Top65% 7Đ+8T+4S', 'FixedBudget').recWeights(dStr, asFixedBudget(s784_7), x);
                getS('CS_Spd65_60_40', '💎 Lõi–Lót Cố Định 10M (60/40) · v4 Top65%', 'CoreSat').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.60), x);
                getS('CS_Spd65_50_50', '💎 Lõi–Lót Cố Định 10M (50/50) · v4 Top65%', 'CoreSat').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.50), x);
            }
            // 100% of days with Fixed Daily Budget 10M/day!
            getS('FB_All_784', '🔄 100% Ngày Ngân Sách Cố Định 10M · 7Đ+8T+4S', 'FixedBudget').recWeights(dStr, asFixedBudget(s784_7), x);
            getS('FB_All_773', '🔄 100% Ngày Ngân Sách Cố Định 10M · 7Đ+7T+3S', 'FixedBudget').recWeights(dStr, asFixedBudget(s773_7), x);
            getS('CS_All_60_40', '🔄 100% Ngày Lõi–Lót Cố Định 10M (60/40)', 'CoreSat').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.60), x);

            // ==================== 2. MULTI-SCALE (EMA 5/30 + 7/60 + 10/90) FIXED BUDGET & CORE-SAT ====================
            for (const [gId, pass, gLbl] of [
                ['All', true, '100%'],
                ['Top65', spdM >= thMSpd35, 'Top65%'],
                ['Top50', spdM >= thMSpd50, 'Top50%']
            ]) {
                if (!pass) continue;
                getS(`FBM_${gId}_784`, `ĐaKhung Cố Định 10M · ${gLbl} 7Đ+8T+4SM`, 'MultiFB').recWeights(dStr, asFixedBudget(s784_M), x);
                getS(`FBM_${gId}_784b`, `ĐaKhung Cố Định 10M · ${gLbl} 7Đ+8T+4SM+B20`, 'MultiFB').recWeights(dStr, asFixedBudget(s784_Mb), x);
                getS(`FBM_${gId}_773`, `ĐaKhung Cố Định 10M · ${gLbl} 7Đ+7T+3SM`, 'MultiFB').recWeights(dStr, asFixedBudget(s773_M), x);
                getS(`FBM_${gId}_774`, `ĐaKhung Cố Định 10M · ${gLbl} 7Đ+7T+4SM`, 'MultiFB').recWeights(dStr, asFixedBudget(s774_M), x);
                getS(`CSM_${gId}_60_40`, `ĐaKhung Lõi–Lót 10M (60/40) · ${gLbl}`, 'MultiCS').recWeights(dStr, asCoreSatBudget(s784_M, s773_M, 0.60), x);
                getS(`CSM_${gId}_50_50`, `ĐaKhung Lõi–Lót 10M (50/50) · ${gLbl}`, 'MultiCS').recWeights(dStr, asCoreSatBudget(s784_M, s773_M, 0.50), x);
                getS(`CSM_${gId}_70_30`, `ĐaKhung Lõi–Lót 10M (70/30) · ${gLbl}`, 'MultiCS').recWeights(dStr, asCoreSatBudget(s784_M, s773_M, 0.70), x);
                getS(`CSM_${gId}_3L`, `ĐaKhung 3 Tầng 10M (50/30/20) · ${gLbl} [673]`, 'MultiCS').recWeights(dStr, (() => {
                    // Tier 1: s784_M (50%), Tier 2: s773_M\T1 (30%), Tier 3: s673_M\(T1∪T2) (20%) -> ~8.4s smooth!
                    const t1 = new Set(s784_M);
                    const t2 = s773_M.filter(n => !t1.has(n));
                    const t12 = new Set([...s784_M, ...t2]);
                    const t3 = s673_M.filter(n => !t12.has(n));
                    const mapW = new Map();
                    const addG = (arr, share) => { if (!arr.length) return; for (const n of arr) mapW.set(n, (mapW.get(n) || 0) + (BUDGET * share) / arr.length); };
                    const s1 = s784_M.length ? 0.50 : 0, s2 = t2.length ? 0.30 : 0, s3 = t3.length ? 0.20 : 0;
                    const tot = s1 + s2 + s3;
                    if (tot <= 0) return [];
                    addG(s784_M, s1 / tot); addG(t2, s2 / tot); addG(t3, s3 / tot);
                    return [...mapW.entries()];
                })(), x);
            }

            // ==================== 3. CLEAN 3-AXIS SOFT SCORING (NO NOISY RAW riskBayes!) ====================
            const zAH = zNorm(asymH), zATM = zNorm(asymTM), zSM = zNorm(keepSM);
            const scClean = new Float64Array(100);
            const scCleanDiff = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10, nd = Math.abs(nh - nt);
                scClean[n] = 0.85 * zAH[nh] + 1.15 * zATM[nt] + 1.15 * zSM[ns];
                scCleanDiff[n] = scClean[n] - 0.25 * zHotDiff[nd];
            }
            const ordClean = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (scClean[b] - scClean[a]) || (a - b));
            const ordCDiff = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (scCleanDiff[b] - scCleanDiff[a]) || (a - b));

            for (const K of [4, 6, 8, 10, 12, 15]) {
                if (spdM >= thMSpd50) {
                    getS(`CLEAN_Top50_K${K}`, `Clean 3-Trục Soft K=${K}s (Không RB) · Top50%`, 'CleanSoft').recWeights(dStr, asFixedBudget(ordClean.slice(0, K)), x);
                    getS(`CDIFF_Top50_K${K}`, `Clean 3-Trục+Hiệu|H-T| K=${K}s · Top50%`, 'CleanSoft').recWeights(dStr, asFixedBudget(ordCDiff.slice(0, K)), x);
                }
                if (spdM >= thMSpd35) {
                    getS(`CLEAN_Top65_K${K}`, `Clean 3-Trục Soft K=${K}s (Không RB) · Top65%`, 'CleanSoft').recWeights(dStr, asFixedBudget(ordClean.slice(0, K)), x);
                }
            }
            // Soft Weighted Pyramid 10M/day (weight proportional to rank: top 4 get 60%, next 6 get 40%!)
            if (spdM >= thMSpd50) {
                getS('PYR_Top50_4_10', 'Kim Tự Tháp 10M (Top4:60% + Top5-10:40%) · Top50%', 'Pyramid').recWeights(dStr, asCoreSatBudget(ordClean.slice(0, 4), ordClean.slice(0, 10), 0.60), x);
                getS('PYR_Top50_4_12', 'Kim Tự Tháp 10M (Top4:60% + Top5-12:40%) · Top50%', 'Pyramid').recWeights(dStr, asCoreSatBudget(ordClean.slice(0, 4), ordClean.slice(0, 12), 0.60), x);
            }
            if (spdM >= thMSpd35) {
                getS('PYR_Top65_4_10', 'Kim Tự Tháp 10M (Top4:60% + Top5-10:40%) · Top65%', 'Pyramid').recWeights(dStr, asCoreSatBudget(ordClean.slice(0, 4), ordClean.slice(0, 10), 0.60), x);
            }

            // ==================== 4. TIERED FIXED BUDGET (0M yếu · 7M khá 35-50% · 10M mạnh 50-75% · 13M siêu mạnh Top25%) ====================
            {
                let B = 0;
                if (spdM >= thMSpd75) B = 13.0;
                else if (spdM >= thMSpd50) B = 10.0;
                else if (spdM >= thMSpd35) B = 7.0;
                if (B > 0) {
                    getS('TIER3_CS_60_40', '⭐ 3 Mức Vốn (7M/10M/13M) Lõi–Lót 60/40 (Top65%)', 'TierBudget').recWeights(dStr, asCoreSatBudget(s784_M, s773_M, 0.60, B), x);
                    getS('TIER3_FB_784', '⭐ 3 Mức Vốn (7M/10M/13M) · 7Đ+8T+4SM (Top65%)', 'TierBudget').recWeights(dStr, asFixedBudget(s784_M, B), x);
                    getS('TIER3_FB_773', '⭐ 3 Mức Vốn (7M/10M/13M) · 7Đ+7T+3SM (Top65%)', 'TierBudget').recWeights(dStr, asFixedBudget(s773_M, B), x);
                }
            }

            // ==================== 5. ULTRA-SMOOTH HYBRID: 100% DAYS CONTINUOUS BUDGET (5M ngày thường · 12M ngày Top50% · +3M khi K<=5) ====================
            {
                const baseB = spd7 >= thSpd50 ? 12.0 : 4.0;
                const bonusB = s773_7.length <= 5 ? 4.0 : 0;
                getS('HYB_100_CS', '🛡️ Chơi Đều 100% Ngày (4M thường / 12M Top50%) Lõi–Lót', 'Hybrid').recWeights(dStr, asCoreSatBudget(s784_7, s773_7, 0.60, baseB + bonusB), x);
                getS('HYB_100_CS_M', '🛡️ Chơi Đều 100% ĐaKhung (4M / 12M Top50%) Lõi–Lót', 'Hybrid').recWeights(dStr, asCoreSatBudget(s784_M, s773_M, 0.60, (spdM >= thMSpd50 ? 12.0 : 4.0) + (s773_M.length <= 5 ? 4.0 : 0)), x);
            }

            // Update PIT quantiles AFTER decisions
            qSpd.push(spd7);
            qMSpd.push(spdM);
        }

        // Strict PIT state updates AFTER observing day i
        updatePitTracker(pitLin, ongoing, pad2(x), i >= 1 ? dates[i - 1] : '');
        if (i >= 2) {
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            o3H[preH * 10 + h]++; o3HTot[preH]++;
            o3T[preT * 10 + t]++; o3TTot[preT]++;
        }
        lastH[h] = i; lastT[t] = i; lastS[s] = i;
        for (let d = 0; d < 10; d++) {
            const it = d === t ? 1 : 0, is = d === s ? 1 : 0, idf = d === adiff ? 1 : 0;
            ema5T[d] = (1 - a5) * ema5T[d] + a5 * it; ema30T[d] = (1 - a30) * ema30T[d] + a30 * it;
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * it; ema60T[d] = (1 - a60) * ema60T[d] + a60 * it;
            ema10T[d] = (1 - a10) * ema10T[d] + a10 * it; ema90T[d] = (1 - a90) * ema90T[d] + a90 * it;
            ema5S[d] = (1 - a5) * ema5S[d] + a5 * is; ema30S[d] = (1 - a30) * ema30S[d] + a30 * is;
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * is; ema60S[d] = (1 - a60) * ema60S[d] + a60 * is;
            ema10S[d] = (1 - a10) * ema10S[d] + a10 * is; ema90S[d] = (1 - a90) * ema90S[d] + a90 * is;
            ema7Diff[d] = (1 - a7) * ema7Diff[d] + a7 * idf; ema60Diff[d] = (1 - a60) * ema60Diff[d] + a60 * idf;
        }
    }

    const all = [...strats.values()].map(s => s.summary());
    const winners = all.filter(s => s.dRoi > 0 && s.hRoi > 0 && s.n >= 1500);

    const printRow = (s) => {
        const star = s.erasPos === 4 ? '★' : ' ';
        console.log(`${star} ${s.label.padEnd(54)}| ${String(s.n).padStart(4)} (${s.avgK.toFixed(1).padStart(4)}s) | ${fmtS(s.roi,1).padStart(6)}% (${fmtS(s.dRoi,0).padStart(4)}/${fmtS(s.hRoi,0).padStart(4)}/${fmtS(s.y26Roi,0).padStart(4)}%) | zP=${fmtS(s.zPay,2).padStart(5)} | Th:${s.pctM.toFixed(0).padStart(2)}%(${String(s.maxLM).padStart(2)}) | Q:${s.pctQ.toFixed(0).padStart(2)}%(${String(s.maxLQ).padStart(1)}) | N:${String(s.posY).padStart(2)}/20(${s.y2026Pos}/7) | ML=${String(s.maxL).padStart(3)} | Cal=${s.calmar.toFixed(3)} | Sh=${s.sharpeY.toFixed(2)}`);
    };

    console.log(`=== 1. TOP 25 CHIẾN LƯỢC LỢI NHUẬN ĐỀU 1:84 THEO CALMAR RATIO (DƯƠNG CẢ 2007–2018 LẪN 2019–2026) [${winners.length} ứng viên] ===`);
    console.log('  Chiến lược (★ = dương cả 4/4 kỷ nguyên!)              | Kỳ  (TB K)  | ROI 1:84 (Disc/Hold/26)     | zPay  | Th+(Max)  | Q+(Max)| Năm+(20-26)| MaxL | Calmar| ShY');
    for (const s of [...winners].sort((a, b) => b.calmar - a.calmar).slice(0, 25)) printRow(s);

    console.log('\n=== 2. TOP 15 CHIẾN LƯỢC CÓ % QUÝ LÃI + % NĂM LÃI + SHARPE NĂM CAO NHẤT (LỢI NHUẬN ĐỀU NHẤT!) ===');
    for (const s of [...winners].sort((a, b) => (b.sharpeY + b.calmar * 3) - (a.sharpeY + a.calmar * 3)).slice(0, 15)) printRow(s);

    console.log('\n=== 3. SO SÁNH TRỰC TIẾP: ĐÁNH PHẲNG 1M/SỐ (v4) vs NGÂN SÁCH CỐ ĐỊNH 10M vs LÕI–LÓT CỐ ĐỊNH ===');
    for (const id of ['V4_flat_784', 'FB_Spd50_784', 'V4_flat_773', 'FB_Spd50_773', 'CS_Spd50_60_40', 'CS_Spd50_50_50', 'CS_Spd65_60_40', 'CSM_Top50_60_40', 'CSM_Top65_60_40', 'TIER3_CS_60_40', 'HYB_100_CS', 'HYB_100_CS_M']) {
        if (strats.has(id)) printRow(strats.get(id).summary());
    }

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
