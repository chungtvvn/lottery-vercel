#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU: TỐI ƯU PHƯƠNG PHÁP LOẠI TRỪ ĐỂ CÓ LỢI NHUẬN ĐỀU CHO ĐỀ (1 ĂN 84)
 * --------------------------------------------------------------------------------------
 * Dữ liệu: 20 năm Strict Point-In-Time (2007-01-01 -> 2026-12-06 · 7.181 kỳ)
 * Tách bạch: Khám phá 12 năm (2007–2018) vs Holdout độc lập 8 năm (2019–2026) + 2026 YTD.
 *
 * PHẦN A — Quét toàn bộ trục loại trừ mới (chưa kiểm định trước đây) trên 20 năm:
 *   1. Full continuous riskBayes[0..99] & riskAxisDedup[0..99] từ basicLinearStreakSignalService
 *   2. Đa khung thời gian Tổng nóng (EMA5/30 + EMA7/60 + EMA10/90)
 *   3. Chạm nóng (10 Chạm · EMA7-EMA60), 4 cửa Chẵn/Lẻ (CC/CL/LC/LL), 4 cửa To/Nhỏ (TT/TN/NT/NN)
 *   4. Chia 3 (H%3, T%3, S%3), Hiệu tuyệt đối |H-T|, Kép bằng/lệch/sát/âm, Lô 27 giải quá nóng/gan
 *
 * PHẦN B — Tối ưu hóa ĐỘ ĐỀU LỢI NHUẬN 1 ĂN 84 (Tháng lãi / Quý lãi / Năm lãi / Calmar / MaxLoss):
 *   1. Dàn Trung & Tinh Gọn (Soft Fusion 3-Trục + Full riskBayes[0..99]) tại K = 4, 6, 8, 10, 12, 15, 18, 20, 25s × Lọc ngày (100%, 65%, 50%, 35%, 25%)
 *   2. Giao Cứng 3-Trục mở rộng dàn trung (6Đ+7T+3S, 6Đ+7T+4S, 5Đ+7T+4S, 6Đ+6T+3S) × Lọc ngày
 *   3. Phân Tầng Vốn Lõi–Vệ Tinh (Core 2x + Satellite 1x) để phá chuỗi thua sớm & tăng % tháng/quý lãi
 *   4. Chia tỷ trọng theo độ mạnh tín hiệu (Tiered Sizing: 0x ngày yếu · 1x ngày Khá · 1.5x/2x ngày Top 25%)
 *   5. Dàn Động theo ngưỡng điểm (Threshold-Adaptive K: chỉ giữ số vượt ngưỡng z-score)
 */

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

/**
 * Rich smooth-profit accumulator (supports weighted stakes per number!)
 * stakeDay = sum of bet units across played numbers (e.g. K*1M or Core*2M + Sat*1M)
 * payoutDay = 84 * stakeOnWinningNumber (0 if missed)
 * expWin = countOfPlayedNumbers / 100 (for unweighted hit rate & z-score; or weighted EV check)
 */
class SmoothAcc {
    constructor(label, group) {
        this.label = label; this.group = group;
        this.n = 0; this.w = 0; this.exp = 0; this.vari = 0;
        this.st = 0; this.p84 = 0; this.kSum = 0;
        this.curL = 0; this.maxL = 0;
        this.eq = 0; this.pk = 0; this.dd = 0;
        this.byMonth = new Map();
        this.byQuarter = new Map();
        this.byYear = new Map();
        // Discovery (2007-2018) & Holdout (2019-2026) & 2026
        this.disc = { n:0, w:0, exp:0, vari:0, st:0, p84:0 };
        this.hold = { n:0, w:0, exp:0, vari:0, st:0, p84:0 };
        this.y26  = { n:0, w:0, exp:0, vari:0, st:0, p84:0 };
    }
    rec(dateStr, K, stakeDay, payDay, hit) {
        if (K <= 0 || K > 81 || stakeDay <= 0) return;
        const p = K / 100;
        this.n++; this.kSum += K; this.exp += p; this.vari += p * (1 - p);
        this.st += stakeDay; this.p84 += payDay;
        if (hit) { this.w++; this.curL = 0; }
        else { this.curL++; if (this.curL > this.maxL) this.maxL = this.curL; }
        const net = payDay - stakeDay;
        this.eq += net;
        if (this.eq > this.pk) this.pk = this.eq;
        if (this.pk - this.eq > this.dd) this.dd = this.pk - this.eq;

        const ym = dateStr.slice(0, 7);
        const yr = dateStr.slice(0, 4);
        const q = `${yr}-Q${Math.floor((parseInt(dateStr.slice(5, 7), 10) - 1) / 3) + 1}`;
        const bump = (map, key) => {
            let o = map.get(key);
            if (!o) { o = { n: 0, st: 0, p84: 0 }; map.set(key, o); }
            o.n++; o.st += stakeDay; o.p84 += payDay;
        };
        bump(this.byMonth, ym);
        bump(this.byQuarter, q);
        bump(this.byYear, yr);

        const seg = yr <= '2018' ? this.disc : this.hold;
        seg.n++; seg.exp += p; seg.vari += p * (1 - p); seg.st += stakeDay; seg.p84 += payDay; if (hit) seg.w++;
        if (yr === '2026') {
            this.y26.n++; this.y26.exp += p; this.y26.vari += p * (1 - p); this.y26.st += stakeDay; this.y26.p84 += payDay; if (hit) this.y26.w++;
        }
    }
    summary() {
        const z = this.vari > 0 ? (this.w - this.exp) / Math.sqrt(this.vari) : 0;
        const prof = this.p84 - this.st;
        const roi = this.st > 0 ? (prof / this.st) * 100 : 0;
        const dRoi = this.disc.st > 0 ? ((this.disc.p84 - this.disc.st) / this.disc.st) * 100 : 0;
        const hRoi = this.hold.st > 0 ? ((this.hold.p84 - this.hold.st) / this.hold.st) * 100 : 0;
        const y26Roi = this.y26.st > 0 ? ((this.y26.p84 - this.y26.st) / this.y26.st) * 100 : 0;

        const mVals = [...this.byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const qVals = [...this.byQuarter.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const yVals = [...this.byYear.entries()].sort((a, b) => a[0].localeCompare(b[0]));

        const posM = mVals.filter(([, v]) => v.p84 > v.st).length;
        const posQ = qVals.filter(([, v]) => v.p84 > v.st).length;
        const posY = yVals.filter(([, v]) => v.p84 > v.st).length;

        let curLM = 0, maxLM = 0;
        for (const [, v] of mVals) {
            if (v.p84 <= v.st) { curLM++; if (curLM > maxLM) maxLM = curLM; }
            else curLM = 0;
        }
        const annualRois = yVals.map(([, v]) => v.st > 0 ? ((v.p84 - v.st) / v.st) * 100 : 0);
        const meanAnnRoi = annualRois.length ? annualRois.reduce((a, b) => a + b, 0) / annualRois.length : 0;
        const sdAnnRoi = annualRois.length ? Math.sqrt(annualRois.reduce((a, b) => a + (b - meanAnnRoi) ** 2, 0) / annualRois.length) : 1;
        const sharpeY = sdAnnRoi > 0 ? meanAnnRoi / sdAnnRoi : 0;
        const avgAnnProf = yVals.length ? prof / yVals.length : 0;
        const calmar = this.dd > 0 ? avgAnnProf / this.dd : 0;

        return {
            label: this.label, group: this.group, n: this.n, avgK: this.n ? this.kSum / this.n : 0,
            wr: this.n ? (this.w / this.n) * 100 : 0, er: this.n ? (this.exp / this.n) * 100 : 0,
            z, p: pFromZ(z), prof, roi, dRoi, hRoi, y26Roi, dd: this.dd, maxL: this.maxL,
            posM, totM: mVals.length, pctM: mVals.length ? (posM / mVals.length) * 100 : 0, maxLM,
            posQ, totQ: qVals.length, pctQ: qVals.length ? (posQ / qVals.length) * 100 : 0,
            posY, totY: yVals.length, sharpeY, calmar
        };
    }
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = new Array(N);
    const sp = new Int32Array(N);
    const p27 = new Array(N);
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const x = parseInt(String(raw[i].special).trim().slice(-2), 10);
        sp[i] = x;
        drawsLin[i] = { iso: dates[i], special: pad2(x) };
        const arr = [];
        for (const k of PRIZE27_KEYS) {
            const v = raw[i][k];
            if (v == null) continue;
            const s = String(v).trim();
            if (/^\d+$/.test(s)) arr.push(parseInt(s.slice(-2), 10));
        }
        p27[i] = arr;
    }
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    // ==================== PART A: SCAN NEW ORTHOGONAL AXES (20Y STRICT PIT) ====================
    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), lastS = new Int32Array(10).fill(-10);

    // Multi-horizon EMAs for T, S, Cham(10), Par4(4), Size4(4), Mod3(3 for H/T/S), AbsDiff(10), Lo27(100)
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema5S = new Float64Array(10).fill(0.1), ema30S = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema10S = new Float64Array(10).fill(0.1), ema90S = new Float64Array(10).fill(0.1);
    const ema7Cham = new Float64Array(10).fill(0.19), ema60Cham = new Float64Array(10).fill(0.19);
    const ema7Par4 = new Float64Array(4).fill(0.25), ema60Par4 = new Float64Array(4).fill(0.25);
    const ema7Siz4 = new Float64Array(4).fill(0.25), ema60Siz4 = new Float64Array(4).fill(0.25);
    const ema7M3S = new Float64Array(3).fill(1 / 3), ema60M3S = new Float64Array(3).fill(1 / 3);
    const ema7Diff = new Float64Array(10).fill(0.1), ema60Diff = new Float64Array(10).fill(0.1);
    const ema7Lo = new Float64Array(100).fill(0.27), ema60Lo = new Float64Array(100).fill(0.27);

    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;

    // Single-axis diagnostic trackers (Part A)
    const partA = new Map();
    const recA = (id, label, yr, K, win) => {
        if (!partA.has(id)) partA.set(id, { label, n:0, w:0, exp:0, vari:0, dn:0, dw:0, dexp:0, dvar:0, hn:0, hw:0, hexp:0, hvar:0 });
        const o = partA.get(id);
        const p = K / 100;
        o.n++; o.exp += p; o.vari += p * (1 - p); if (win) o.w++;
        if (yr <= '2018') { o.dn++; o.dexp += p; o.dvar += p * (1 - p); if (win) o.dw++; }
        else { o.hn++; o.hexp += p; o.hvar += p * (1 - p); if (win) o.hw++; }
    };

    // Smooth-profit strategy trackers (Part B)
    const strats = new Map();
    const getS = (id, label, group) => {
        if (!strats.has(id)) strats.set(id, new SmoothAcc(label, group));
        return strats.get(id);
    };

    const qSpd = new RollingQuantile(730);
    const qSoftSpd = new RollingQuantile(730);
    const qMultiSpd = new RollingQuantile(730);

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], yr = dStr.slice(0, 4);
        const x = sp[i], h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10;
        const par4 = (h % 2) * 2 + (t % 2);
        const siz4 = (h >= 5 ? 2 : 0) + (t >= 5 ? 1 : 0);
        const m3s = s % 3;
        const adiff = Math.abs(h - t);

        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        const evLin = scoreDaySignals(ongoing, pitLin, i / 365);

        if (i >= startIdx) {
            // --- Part A: New candidate orthogonal axes ---
            // A1: Full continuous riskBayes[0..99] alone (exclude top 20, 40, 60, 80, 90)
            const rb = evLin.riskBayes || new Float64Array(100);
            const ra = evLin.riskAxisDedup || new Float64Array(100);
            const ordRB = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (rb[a] - rb[b]) || (a - b)); // asc risk = KEEP first
            const posRB = ordRB.indexOf(x);
            recA('A1_RB_K80', 'RiskBayes thuần · Loại 20s (Còn 80s)', yr, 80, posRB < 80);
            recA('A1_RB_K50', 'RiskBayes thuần · Loại 50s (Còn 50s)', yr, 50, posRB < 50);
            recA('A1_RB_K20', 'RiskBayes thuần · Loại 80s (Còn 20s)', yr, 20, posRB < 20);
            recA('A1_RB_K10', 'RiskBayes thuần · Loại 90s (Còn 10s)', yr, 10, posRB < 10);

            const ordRA = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (ra[a] - ra[b]) || (a - b));
            const posRA = ordRA.indexOf(x);
            recA('A1_RA_K80', 'RiskAxisDedup thuần · Loại 20s (Còn 80s)', yr, 80, posRA < 80);
            recA('A1_RA_K20', 'RiskAxisDedup thuần · Loại 80s (Còn 20s)', yr, 20, posRA < 20);

            // A2: Multi-scale Sum hot (EMA5/30 + EMA7/60 + EMA10/90)
            const hotS7 = new Float64Array(10), hotSMulti = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                hotS7[d] = ema7S[d] - ema60S[d];
                hotSMulti[d] = 0.30 * (ema5S[d] - ema30S[d]) + 0.35 * (ema7S[d] - ema60S[d]) + 0.35 * (ema10S[d] - ema90S[d]);
            }
            const rS7 = rankAsc(Array.from(hotS7, v => -v));
            const rSM = rankAsc(Array.from(hotSMulti, v => -v));
            recA('A2_S7_3', 'Tổng nóng EMA7-60 · Loại 3 Tổng (70s)', yr, 70, !rS7.slice(0, 3).includes(s));
            recA('A2_SM_3', 'Tổng nóng Đa Khung (5/7/10) · Loại 3 Tổng (70s)', yr, 70, !rSM.slice(0, 3).includes(s));
            recA('A2_SM_4', 'Tổng nóng Đa Khung (5/7/10) · Loại 4 Tổng (60s)', yr, 60, !rSM.slice(0, 4).includes(s));

            // A3: Cham hot (exclude top 2 hottest Chams)
            const hotCham = Array.from({ length: 10 }, (_, d) => ema7Cham[d] - ema60Cham[d]);
            const rCham = rankAsc(hotCham.map(v => -v));
            const exCham2 = new Set(rCham.slice(0, 2));
            recA('A3_Cham2', 'Chạm nóng EMA7-60 · Loại 2 Chạm (64s)', yr, 64, !exCham2.has(h) && !exCham2.has(t));

            // A4: Parity 4-way hot (exclude 1 hottest of CC/CL/LC/LL)
            const hotPar4 = Array.from({ length: 4 }, (_, d) => ema7Par4[d] - ema60Par4[d]);
            const exPar = rankAsc(hotPar4.map(v => -v))[0];
            recA('A4_Par4', 'Chẵn/Lẻ 4 cửa · Loại 1 cửa nóng (75s)', yr, 75, par4 !== exPar);

            // A5: Size 4-way hot (exclude 1 hottest of TT/TN/NT/NN)
            const hotSiz4 = Array.from({ length: 4 }, (_, d) => ema7Siz4[d] - ema60Siz4[d]);
            const exSiz = rankAsc(hotSiz4.map(v => -v))[0];
            recA('A5_Siz4', 'To/Nhỏ 4 cửa · Loại 1 cửa nóng (75s)', yr, 75, siz4 !== exSiz);

            // A6: Sum mod 3 hot (exclude hottest class)
            const hotM3S = Array.from({ length: 3 }, (_, d) => ema7M3S[d] - ema60M3S[d]);
            const exM3 = rankAsc(hotM3S.map(v => -v))[0];
            const kM3 = exM3 === 0 ? 60 : 70; // sum 0,3,6,9 = 40 nums; sum 1,4,7 = 30 nums; sum 2,5,8 = 30 nums
            recA('A6_Mod3S', 'Tổng chia 3 · Loại 1 lớp nóng (~67s)', yr, kM3, m3s !== exM3);

            // A7: Abs Diff |H-T| hot (exclude top 2 hottest diffs)
            const hotDiff = Array.from({ length: 10 }, (_, d) => ema7Diff[d] - ema60Diff[d]);
            const exDiff2 = new Set(rankAsc(hotDiff.map(v => -v)).slice(0, 2));
            let kDiff = 0; for (let n = 0; n < 100; n++) if (!exDiff2.has(Math.abs(Math.floor(n / 10) - (n % 10)))) kDiff++;
            recA('A7_AbsDiff', 'Hiệu tuyệt đối |H-T| · Loại 2 nhóm nóng', yr, kDiff, !exDiff2.has(adiff));

            // A8: Lo 27-prize hot exclusion (exclude top 20 hottest Lo numbers)
            const hotLo = Array.from({ length: 100 }, (_, n) => ema7Lo[n] - ema60Lo[n]);
            const exLo20 = new Set(rankAsc(hotLo.map(v => -v)).slice(0, 20));
            recA('A8_LoHot20', 'Lô 27 giải nóng (EMA7-60) · Loại 20s (80s)', yr, 80, !exLo20.has(x));
            const exLoCold20 = new Set(rankAsc(hotLo).slice(0, 20));
            recA('A8_LoCold20', 'Lô 27 giải lạnh/gan · Loại 20s (80s)', yr, 80, !exLoCold20.has(x));

            // --- Part B: Core 3-Axis + Full RiskBayes + Multi-Scale Sum Smooth Profit Architectures ---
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
            const hotT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                hotT[d] = ema7T[d] - ema60T[d];
            }
            const zChH = zNorm(chH), zChT = zNorm(chT);
            const zGapH = zNorm(gapH), zGapT = zNorm(gapT), zHotT = zNorm(hotT);
            const zHotS7 = zNorm(hotS7), zHotSM = zNorm(hotSMulti);

            const asymH = new Float64Array(10), asymT = new Float64Array(10);
            const keepS7 = new Float64Array(10), keepSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymT[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT[d] + 0.20 * zGapT[d];
                keepS7[d] = -zHotS7[d];
                keepSM[d] = -zHotSM[d];
            }
            const rAH = rankAsc(asymH), rAT = rankAsc(asymT);
            const zAH = zNorm(asymH), zAT = zNorm(asymT), zRB = zNorm(rb);

            // Conviction scores (strictly PIT via RollingQuantile!)
            const keepMarginH = (asymH[rAH[7]] + asymH[rAH[8]] + asymH[rAH[9]]) / 3 - asymH[rAH[6]];
            const keepMarginT = (asymT[rAT[7]] + asymT[rAT[8]] + asymT[rAT[9]]) / 3 - asymT[rAT[6]];
            const sumHeat3 = (hotS7[rS7[0]] + hotS7[rS7[1]] + hotS7[rS7[2]]) / 3;
            const sumHeatM3 = (hotSMulti[rSM[0]] + hotSMulti[rSM[1]] + hotSMulti[rSM[2]]) / 3;
            const spd = keepMarginH + keepMarginT + sumHeat3 * 8;
            const multiSpd = keepMarginH + keepMarginT + sumHeatM3 * 10;

            // Soft 100-number continuous score combining ALL 3 axes (asymmetric weight: Tail & Sum > Head) + continuous riskBayes[0..99]!
            const scSoft = new Float64Array(100);
            const scSoftM = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                scSoft[n] = 0.90 * zAH[nh] + 1.15 * zAT[nt] + 1.00 * keepS7[ns] - 0.35 * zRB[n];
                scSoftM[n] = 0.85 * zAH[nh] + 1.15 * zAT[nt] + 1.15 * keepSM[ns] - 0.35 * zRB[n];
            }
            const ordSoft = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (scSoft[b] - scSoft[a]) || (a - b));
            const ordSoftM = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (scSoftM[b] - scSoftM[a]) || (a - b));
            const posSoft = ordSoft.indexOf(x);
            const posSoftM = ordSoftM.indexOf(x);
            // Soft separation margin: mean of top 10 minus 15th
            let top10Sum = 0; for (let k = 0; k < 10; k++) top10Sum += scSoftM[ordSoftM[k]];
            const softSpd = (top10Sum / 10) - scSoftM[ordSoftM[14]];

            const thSpd35 = qSpd.q(0.35), thSpd50 = qSpd.q(0.50), thSpd65 = qSpd.q(0.65), thSpd75 = qSpd.q(0.75);
            const thMSpd35 = qMultiSpd.q(0.35), thMSpd50 = qMultiSpd.q(0.50), thMSpd65 = qMultiSpd.q(0.65), thMSpd75 = qMultiSpd.q(0.75);
            const thSoft50 = qSoftSpd.q(0.50), thSoft65 = qSoftSpd.q(0.65);

            // Helper for Hard 3-Axis set
            const buildHard = (eH, eT, eS, rSUse, pruneB20 = false) => {
                const eh = new Set(rAH.slice(0, eH)), et = new Set(rAT.slice(0, eT)), es = new Set(rSUse.slice(0, eS));
                const kept = [];
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10;
                    if (!eh.has(nh) && !et.has(nt) && !es.has((nh + nt) % 10) && (!pruneB20 || !b20Set.has(n))) kept.push(n);
                }
                return kept;
            };

            const set784 = buildHard(7, 8, 4, rS7, false);
            const set784M = buildHard(7, 8, 4, rSM, false);
            const set773 = buildHard(7, 7, 3, rS7, false);
            const set773M = buildHard(7, 7, 3, rSM, false);
            const set673M = buildHard(6, 7, 3, rSM, false);
            const set674M = buildHard(6, 7, 4, rSM, false);
            const set663M = buildHard(6, 6, 3, rSM, false);

            // Baselines from v4
            if (spd >= thSpd50) {
                getS('BASE_spd50_784', 'Mốc v4 · Spd50 7Đ+8T+4S (~3.6s)', 'Baseline').rec(dStr, set784.length, set784.length, set784.includes(x) ? 84 : 0, set784.includes(x));
                getS('BASE_spd50_773', 'Mốc v4 · Spd50 7Đ+7T+3S (~6.3s)', 'Baseline').rec(dStr, set773.length, set773.length, set773.includes(x) ? 84 : 0, set773.includes(x));
            }
            if (set773.length <= 5) {
                getS('BASE_k5_773', 'Mốc v4 · K<=5 7Đ+7T+3S (~4.8s)', 'Baseline').rec(dStr, set773.length, set773.length, set773.includes(x) ? 84 : 0, set773.includes(x));
            }

            // Multi-scale Sum upgrade on Hard 3-Axis (medium + tight sets)
            for (const [gId, pass, gLbl] of [
                ['All', true, '100%'],
                ['M35', multiSpd >= thMSpd35, 'Top65%'],
                ['M50', multiSpd >= thMSpd50, 'Top50%'],
                ['M65', multiSpd >= thMSpd65, 'Top35%']
            ]) {
                if (!pass) continue;
                getS(`HM_${gId}_784`, `ĐaKhung 7Đ+8T+4SM · ${gLbl} (~3.6s)`, 'HardMulti').rec(dStr, set784M.length, set784M.length, set784M.includes(x) ? 84 : 0, set784M.includes(x));
                getS(`HM_${gId}_773`, `ĐaKhung 7Đ+7T+3SM · ${gLbl} (~6.3s)`, 'HardMulti').rec(dStr, set773M.length, set773M.length, set773M.includes(x) ? 84 : 0, set773M.includes(x));
                getS(`HM_${gId}_674`, `ĐaKhung 6Đ+7T+4SM · ${gLbl} (~7.2s)`, 'HardMulti').rec(dStr, set674M.length, set674M.length, set674M.includes(x) ? 84 : 0, set674M.includes(x));
                getS(`HM_${gId}_673`, `ĐaKhung 6Đ+7T+3SM · ${gLbl} (~8.4s)`, 'HardMulti').rec(dStr, set673M.length, set673M.length, set673M.includes(x) ? 84 : 0, set673M.includes(x));
                getS(`HM_${gId}_663`, `ĐaKhung 6Đ+6T+3SM · ${gLbl} (~11.2s)`, 'HardMulti').rec(dStr, set663M.length, set663M.length, set663M.includes(x) ? 84 : 0, set663M.includes(x));
            }

            // ARCHITECTURE 1: Soft Continuous 3-Axis + Full RiskBayes across K = 4, 6, 8, 10, 12, 15, 18, 20, 25s
            for (const K of [4, 6, 8, 10, 12, 15, 18, 20, 25]) {
                const hit = posSoftM < K;
                getS(`SF_All_K${K}`, `Soft3+RB ĐaKhung K=${K}s · 100%`, 'SoftFusion').rec(dStr, K, K, hit ? 84 : 0, hit);
                if (multiSpd >= thMSpd35) getS(`SF_M35_K${K}`, `Soft3+RB ĐaKhung K=${K}s · Top65%`, 'SoftFusion').rec(dStr, K, K, hit ? 84 : 0, hit);
                if (multiSpd >= thMSpd50) getS(`SF_M50_K${K}`, `Soft3+RB ĐaKhung K=${K}s · Top50%`, 'SoftFusion').rec(dStr, K, K, hit ? 84 : 0, hit);
                if (multiSpd >= thMSpd65) getS(`SF_M65_K${K}`, `Soft3+RB ĐaKhung K=${K}s · Top35%`, 'SoftFusion').rec(dStr, K, K, hit ? 84 : 0, hit);
                if (softSpd >= thSoft50) getS(`SF_SS50_K${K}`, `Soft3+RB K=${K}s · SoftMargin Top50%`, 'SoftFusion').rec(dStr, K, K, hit ? 84 : 0, hit);
                if (softSpd >= thSoft65) getS(`SF_SS65_K${K}`, `Soft3+RB K=${K}s · SoftMargin Top35%`, 'SoftFusion').rec(dStr, K, K, hit ? 84 : 0, hit);
            }

            // ARCHITECTURE 2: Core-Satellite Layered Bet Sizing (Phân Tầng Lõi 2x + Vệ Tinh 1x!)
            // Idea: Core = top C numbers (2x stake), Satellite = next S numbers (1x stake) -> breaks losing streaks while keeping high ROI!
            for (const [gId, pass, gLbl] of [
                ['All', true, '100%'],
                ['M35', multiSpd >= thMSpd35, 'Top65%'],
                ['M50', multiSpd >= thMSpd50, 'Top50%']
            ]) {
                if (!pass) continue;
                const runLayer = (id, lbl, coreK, totK, coreW) => {
                    const stakeDay = coreK * coreW + (totK - coreK) * 1;
                    const hit = posSoftM < totK;
                    const payDay = posSoftM < coreK ? 84 * coreW : (hit ? 84 : 0);
                    getS(id, lbl, 'Layered').rec(dStr, totK, stakeDay, payDay, hit);
                };
                runLayer(`LY_${gId}_4_10_2x`, `Phân tầng ${gLbl}: Lõi 4s(2x) + Lót 6s(1x) [10s]`, 4, 10, 2);
                runLayer(`LY_${gId}_4_12_2x`, `Phân tầng ${gLbl}: Lõi 4s(2x) + Lót 8s(1x) [12s]`, 4, 12, 2);
                runLayer(`LY_${gId}_5_15_2x`, `Phân tầng ${gLbl}: Lõi 5s(2x) + Lót 10s(1x) [15s]`, 5, 15, 2);
                runLayer(`LY_${gId}_6_15_2x`, `Phân tầng ${gLbl}: Lõi 6s(2x) + Lót 9s(1x) [15s]`, 6, 15, 2);
                runLayer(`LY_${gId}_4_12_3x`, `Phân tầng ${gLbl}: Lõi 4s(3x) + Lót 8s(1x) [12s]`, 4, 12, 3);
                // Hard Core (7Đ+8T+4SM) 2x + Hard Satellite (7Đ+7T+3SM \ Core) 1x!
                const coreSet = new Set(set784M);
                const unionSet = new Set([...set784M, ...set773M]);
                let stH = 0, payH = 0;
                for (const n of unionSet) {
                    const w = coreSet.has(n) ? 2 : 1;
                    stH += w;
                    if (n === x) payH = 84 * w;
                }
                getS(`LYH_${gId}_784_773`, `Phân tầng Cứng ${gLbl}: Lõi 784(2x) + Lót 773(1x)`, 'Layered').rec(dStr, unionSet.size, stH, payH, unionSet.has(x));
            }

            // ARCHITECTURE 3: Tiered Conviction Sizing (0x ngày yếu · 1x ngày Khá 50-75% · 1.5x/2x ngày Siêu Hội Tụ Top 25%)
            if (multiSpd >= thMSpd50) {
                const mult = multiSpd >= thMSpd75 ? 1.75 : 1.0;
                getS('TIER_784M', 'Cỡ tiền theo tín hiệu (1x/1.75x) · 7Đ+8T+4SM', 'Tiered').rec(dStr, set784M.length, set784M.length * mult, set784M.includes(x) ? 84 * mult : 0, set784M.includes(x));
                getS('TIER_773M', 'Cỡ tiền theo tín hiệu (1x/1.75x) · 7Đ+7T+3SM', 'Tiered').rec(dStr, set773M.length, set773M.length * mult, set773M.includes(x) ? 84 * mult : 0, set773M.includes(x));
                getS('TIER_Soft10', 'Cỡ tiền theo tín hiệu (1x/1.75x) · Soft K=10s', 'Tiered').rec(dStr, 10, 10 * mult, posSoftM < 10 ? 84 * mult : 0, posSoftM < 10);
                getS('TIER_Soft12', 'Cỡ tiền theo tín hiệu (1x/1.75x) · Soft K=12s', 'Tiered').rec(dStr, 12, 12 * mult, posSoftM < 12 ? 84 * mult : 0, posSoftM < 12);
                getS('TIER_Soft15', 'Cỡ tiền theo tín hiệu (1x/1.75x) · Soft K=15s', 'Tiered').rec(dStr, 15, 15 * mult, posSoftM < 15 ? 84 * mult : 0, posSoftM < 15);
            }

            // ARCHITECTURE 4: Threshold-Adaptive K (keep ONLY numbers whose composite score >= theta!)
            const zScM = zNorm(scSoftM);
            for (const th of [1.2, 1.4, 1.6, 1.8]) {
                const kept = [];
                for (let n = 0; n < 100; n++) if (zScM[n] >= th) kept.push(n);
                if (kept.length >= 1 && kept.length <= 25) {
                    const hit = kept.includes(x);
                    getS(`ADAPT_th${th}`, `Dàn động z>=${th} · 100% ngày`, 'Adaptive').rec(dStr, kept.length, kept.length, hit ? 84 : 0, hit);
                    if (multiSpd >= thMSpd50) {
                        getS(`ADAPT_M50_th${th}`, `Dàn động z>=${th} · Top50%`, 'Adaptive').rec(dStr, kept.length, kept.length, hit ? 84 : 0, hit);
                    }
                }
            }

            // ARCHITECTURE 5: Diversified Portfolio (combine Soft12 Top50% + Hard 784M Top50% + K<=5 773M!)
            // Equal-risk blend per day (normalized so average daily stake ~ 10M!)
            {
                let stP = 0, payP = 0, hitP = false;
                const playedNums = new Set();
                if (multiSpd >= thMSpd50) {
                    // Leg 1: Hard 7Đ+8T+4SM (1.0x/num)
                    for (const n of set784M) { playedNums.add(n); stP += 1.0; if (n === x) { payP += 84 * 1.0; hitP = true; } }
                    // Leg 2: Soft Top 12s (0.5x/num)
                    for (let k = 0; k < 12; k++) { const n = ordSoftM[k]; playedNums.add(n); stP += 0.5; if (n === x) { payP += 84 * 0.5; hitP = true; } }
                }
                if (set773M.length <= 5) {
                    // Leg 3: K<=5 Squeeze (1.0x/num)
                    for (const n of set773M) { playedNums.add(n); stP += 1.0; if (n === x) { payP += 84 * 1.0; hitP = true; } }
                }
                if (stP > 0) {
                    getS('PORT_3Leg_Smooth', 'Danh mục 3 Chân (784M + Soft12×0.5 + K<=5)', 'Portfolio').rec(dStr, playedNums.size, stP, payP, hitP);
                }
            }

            // Update PIT quantiles AFTER decisions
            qSpd.push(spd);
            qMultiSpd.push(multiSpd);
            qSoftSpd.push(softSpd);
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
            const it = d === t ? 1 : 0, is = d === s ? 1 : 0, ic = (d === h || d === t) ? 1 : 0, idf = d === adiff ? 1 : 0;
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * it;
            ema60T[d] = (1 - a60) * ema60T[d] + a60 * it;
            ema5S[d] = (1 - a5) * ema5S[d] + a5 * is;
            ema30S[d] = (1 - a30) * ema30S[d] + a30 * is;
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * is;
            ema60S[d] = (1 - a60) * ema60S[d] + a60 * is;
            ema10S[d] = (1 - a10) * ema10S[d] + a10 * is;
            ema90S[d] = (1 - a90) * ema90S[d] + a90 * is;
            ema7Cham[d] = (1 - a7) * ema7Cham[d] + a7 * ic;
            ema60Cham[d] = (1 - a60) * ema60Cham[d] + a60 * ic;
            ema7Diff[d] = (1 - a7) * ema7Diff[d] + a7 * idf;
            ema60Diff[d] = (1 - a60) * ema60Diff[d] + a60 * idf;
        }
        for (let c = 0; c < 4; c++) {
            ema7Par4[c] = (1 - a7) * ema7Par4[c] + a7 * (c === par4 ? 1 : 0);
            ema60Par4[c] = (1 - a60) * ema60Par4[c] + a60 * (c === par4 ? 1 : 0);
            ema7Siz4[c] = (1 - a7) * ema7Siz4[c] + a7 * (c === siz4 ? 1 : 0);
            ema60Siz4[c] = (1 - a60) * ema60Siz4[c] + a60 * (c === siz4 ? 1 : 0);
        }
        for (let c = 0; c < 3; c++) {
            ema7M3S[c] = (1 - a7) * ema7M3S[c] + a7 * (c === m3s ? 1 : 0);
            ema60M3S[c] = (1 - a60) * ema60M3S[c] + a60 * (c === m3s ? 1 : 0);
        }
        const loCnt = new Uint8Array(100);
        for (const num of p27[i]) loCnt[num] = 1;
        for (let n = 0; n < 100; n++) {
            ema7Lo[n] = (1 - a7) * ema7Lo[n] + a7 * loCnt[n];
            ema60Lo[n] = (1 - a60) * ema60Lo[n] + a60 * loCnt[n];
        }
    }

    console.log('=== PHẦN A: QUÉT CÁC TRỤC LOẠI TRỪ MỚI TRÊN 20 NĂM STRICT-PIT (2007–2026) ===');
    for (const [, o] of partA.entries()) {
        const z = (o.w - o.exp) / Math.sqrt(o.vari);
        const dz = (o.dw - o.dexp) / Math.sqrt(o.dvar);
        const hz = (o.hw - o.hexp) / Math.sqrt(o.hvar);
        console.log(`  ${o.label.padEnd(48)} | Đúng=${(o.w/o.n*100).toFixed(2)}% vs NN=${(o.exp/o.n*100).toFixed(2)}% (${fmtS((o.w-o.exp)/o.n*100)}%) | z=${fmtS(z)} (p=${pFromZ(z)}) | Disc z=${fmtS(dz)} | Hold z=${fmtS(hz)}`);
    }

    const allS = [...strats.values()].map(s => s.summary());
    const dualPos = allS.filter(s => s.dRoi > 0 && s.hRoi > 0 && s.n >= 1000);

    console.log(`\n=== PHẦN B1: TOP 25 CHIẾN LƯỢC LỢI NHUẬN ĐỀU 1:84 THEO CALMAR RATIO (DƯƠNG CẢ 2007–2018 LẪN HOLDOUT 2019–2026) [${dualPos.length} ứng viên] ===`);
    console.log('  Chiến lược                                     | Kỳ(TB K)    | ROI 1:84 (Disc/Hold/26)     | z     | Tháng+ (MaxLT) | Quý+    | Năm+  | MaxL | MaxDD  | Calmar | SharpeY');
    for (const s of [...dualPos].sort((a, b) => b.calmar - a.calmar).slice(0, 25)) {
        console.log(`  ${s.label.padEnd(47)}| ${String(s.n).padStart(4)} (${s.avgK.toFixed(1).padStart(4)}s) | ${fmtS(s.roi,1).padStart(6)}% (${fmtS(s.dRoi,0).padStart(4)}/${fmtS(s.hRoi,0).padStart(4)}/${fmtS(s.y26Roi,0).padStart(4)}%) | ${fmtS(s.z,2).padStart(5)} | ${s.pctM.toFixed(0).padStart(2)}% (${String(s.maxLM).padStart(2)}th)    | ${s.pctQ.toFixed(0).padStart(2)}% (${String(s.posQ).padStart(2)}) | ${String(s.posY).padStart(2)}/20 | ${String(s.maxL).padStart(4)} | ${String(Math.round(s.dd)).padStart(5)}M | ${s.calmar.toFixed(3).padStart(6)} | ${s.sharpeY.toFixed(2).padStart(6)}`);
    }

    console.log('\n=== PHẦN B2: TOP 15 CHIẾN LƯỢC MƯỢT NHẤT (ƯU TIÊN % THÁNG LÃI + % QUÝ LÃI + CHUỖI THUA NGẮN <= 45 KỲ, DƯƠNG 2 KỶ NGUYÊN) ===');
    for (const s of [...dualPos].filter(x => x.maxL <= 55).sort((a, b) => (b.pctQ + b.pctM) - (a.pctQ + a.pctM)).slice(0, 15)) {
        console.log(`  ${s.label.padEnd(47)}| ${String(s.n).padStart(4)} (${s.avgK.toFixed(1).padStart(4)}s) | ${fmtS(s.roi,1).padStart(6)}% (${fmtS(s.dRoi,0).padStart(4)}/${fmtS(s.hRoi,0).padStart(4)}/${fmtS(s.y26Roi,0).padStart(4)}%) | ${fmtS(s.z,2).padStart(5)} | ${s.pctM.toFixed(1).padStart(4)}% (${String(s.maxLM).padStart(2)}th)  | ${s.pctQ.toFixed(1).padStart(4)}%   | ${String(s.posY).padStart(2)}/20 | ${String(s.maxL).padStart(4)} | ${String(Math.round(s.dd)).padStart(5)}M | ${s.calmar.toFixed(3).padStart(6)} | ${s.sharpeY.toFixed(2).padStart(6)}`);
    }

    console.log('\n=== PHẦN B3: SO SÁNH MỐC v4 HIỆN TẠI (ĐỂ ĐỐI CHIẾU ĐỘ ĐỀU) ===');
    for (const s of allS.filter(x => x.group === 'Baseline' || x.group === 'Portfolio')) {
        console.log(`  ${s.label.padEnd(47)}| ${String(s.n).padStart(4)} (${s.avgK.toFixed(1).padStart(4)}s) | ${fmtS(s.roi,1).padStart(6)}% (${fmtS(s.dRoi,0).padStart(4)}/${fmtS(s.hRoi,0).padStart(4)}/${fmtS(s.y26Roi,0).padStart(4)}%) | ${fmtS(s.z,2).padStart(5)} | ${s.pctM.toFixed(1).padStart(4)}% (${String(s.maxLM).padStart(2)}th)  | ${s.pctQ.toFixed(1).padStart(4)}%   | ${String(s.posY).padStart(2)}/20 | ${String(s.maxL).padStart(4)} | ${String(Math.round(s.dd)).padStart(5)}M | ${s.calmar.toFixed(3).padStart(6)} | ${s.sharpeY.toFixed(2).padStart(6)}`);
    }

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
