#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU: TỐI ƯU LOẠI TRỪ THUẦN ĐẦU, THUẦN ĐÍT VÀ GỘP ĐẦU+ĐÍT (0% TỔNG · 1 ĂN 84)
 * -----------------------------------------------------------------------------------------------
 * Dữ liệu: 20 năm Strict Point-In-Time (2007-01-01 -> 2026-12-06 · 7.181 kỳ)
 * Tách bạch: Khám phá 12 năm (2007–2018) vs Holdout độc lập 8 năm (2019–2026) + 2026 YTD.
 *
 * Phần 1: Quét toàn bộ đặc trưng riêng cho CHỈ ĐẦU (Head-only) và CHỈ ĐÍT (Tail-only)
 *         ở mọi độ sâu loại (-3, -5, -7, -8, -9 chữ số -> đánh 70s, 50s, 30s, 20s, 10s)
 *         + kiểm định Lọc Ngày Tự Tin Cao (Top 50%, 35%, 25%, 15% ngày) cho CHỈ ĐẦU và CHỈ ĐÍT!
 * Phần 2: Tối ưu GỘP 2 TRỤC THUẦN ĐẦU + ĐÍT (HOÀN TOÀN KHÔNG DÙNG TỔNG):
 *         - Các độ sâu bất đối xứng eH × eT (6×8=8s, 7×8=6s, 8×7=6s, 8×8=4s, 6×9=4s, 7×9=3s, 8×9=2s)
 *         - Động cơ Đa Khung EMA cho Đít + Đa Chuỗi Markov (L=2, L=3, L=4) + Gan Đầu + Bayes v2
 *         - Lọc Biên Tách 2 Trục Đầu–Đít (htSpread, 0% Tổng!) tại Top 100%/65%/50%/35%/25%
 *         - Phân Tầng Lõi–Lót Thuần Đầu–Đít (Lõi 7Đ+8T + Lót 7Đ+7T) & Ngân Sách Cố Định 10M/ngày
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

class Acc84 {
    constructor(label, group) {
        this.label = label; this.group = group;
        this.n = 0; this.w = 0; this.exp = 0; this.vari = 0;
        this.st = 0; this.pay = 0; this.expPay = 0; this.varPay = 0;
        this.kSum = 0; this.curL = 0; this.maxL = 0; this.eq = 0; this.pk = 0; this.dd = 0;
        this.disc = { n:0, w:0, exp:0, vari:0, st:0, pay:0 };
        this.hold = { n:0, w:0, exp:0, vari:0, st:0, pay:0 };
        this.y26  = { n:0, w:0, exp:0, vari:0, st:0, pay:0 };
        this.byQ = new Map();
        this.byY = new Map();
    }
    rec(dStr, K, win, stakeDay = null, payDay = null, sumSqW = null) {
        if (K <= 0 || K > 81) return;
        const st = stakeDay == null ? K : stakeDay;
        const pay = payDay == null ? (win ? 84 : 0) : payDay;
        const sq = sumSqW == null ? K : sumSqW;
        const p = K / 100;
        this.n++; this.kSum += K; this.exp += p; this.vari += p * (1 - p);
        this.st += st; this.pay += pay;
        const mu = 0.84 * st;
        this.expPay += mu; this.varPay += Math.max(0, (84 * 84 * sq) / 100 - mu * mu);
        if (win) { this.w++; this.curL = 0; }
        else { this.curL++; if (this.curL > this.maxL) this.maxL = this.curL; }
        this.eq += pay - st;
        if (this.eq > this.pk) this.pk = this.eq;
        if (this.pk - this.eq > this.dd) this.dd = this.pk - this.eq;

        const yr = dStr.slice(0, 4);
        const qk = `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`;
        const bump = (m, k) => { let o = m.get(k); if (!o) { o = { st:0, pay:0 }; m.set(k, o); } o.st += st; o.pay += pay; };
        bump(this.byQ, qk); bump(this.byY, yr);
        const seg = yr <= '2018' ? this.disc : this.hold;
        seg.n++; seg.exp += p; seg.vari += p * (1 - p); seg.st += st; seg.pay += pay; if (win) seg.w++;
        if (yr === '2026') { this.y26.n++; this.y26.exp += p; this.y26.vari += p * (1 - p); this.y26.st += st; this.y26.pay += pay; if (win) this.y26.w++; }
    }
    stat() {
        const z = this.varPay > 0 ? (this.pay - this.expPay) / Math.sqrt(this.varPay) : 0;
        const wr = this.n ? (this.w / this.n) * 100 : 0;
        const er = this.n ? (this.exp / this.n) * 100 : 0;
        const prof = this.pay - this.st;
        const roi = this.st > 0 ? (prof / this.st) * 100 : 0;
        const dRoi = this.disc.st > 0 ? ((this.disc.pay - this.disc.st) / this.disc.st) * 100 : 0;
        const hRoi = this.hold.st > 0 ? ((this.hold.pay - this.hold.st) / this.hold.st) * 100 : 0;
        const y26Roi = this.y26.st > 0 ? ((this.y26.pay - this.y26.st) / this.y26.st) * 100 : 0;
        const dZ = this.disc.vari > 0 ? (this.disc.w - this.disc.exp) / Math.sqrt(this.disc.vari) : 0;
        const hZ = this.hold.vari > 0 ? (this.hold.w - this.hold.exp) / Math.sqrt(this.hold.vari) : 0;
        const yVals = [...this.byY.entries()], qVals = [...this.byQ.entries()];
        const posY = yVals.filter(([, x]) => x.pay > x.st).length;
        const pos2026 = yVals.filter(([y, x]) => y >= '2020' && x.pay > x.st).length;
        const pctQ = qVals.length ? (qVals.filter(([, x]) => x.pay > x.st).length / qVals.length) * 100 : 0;
        const cal = this.dd > 0 ? (prof / 20) / this.dd : 0;
        return { label: this.label, group: this.group, n: this.n, avgK: this.n ? this.kSum / this.n : 0, wr, er, lift: wr - er, z, p: pFromZ(z), dZ, hZ, prof, roi, dRoi, hRoi, y26Roi, dd: this.dd, maxL: this.maxL, posY, totY: yVals.length, pos2026, pctQ, cal };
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
    const H = new Int32Array(N), T = new Int32Array(N);
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        H[i] = Math.floor(sp[i] / 10);
        T[i] = sp[i] % 10;
        drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };
    }
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    const pitLin = createPitTracker();
    // Order 1 (L=2), Order 2 (L=3), Order 3 (L=4) Markov counters for Head & Tail separately!
    const o2H = new Int32Array(100), o2HTot = new Int32Array(10);
    const o2T = new Int32Array(100), o2TTot = new Int32Array(10);
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const o4H = new Map(), o4T = new Map();
    const incM4 = (mp, key, d) => { let b = mp.get(key); if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; mp.set(key, b); } b.tot++; b.cnt[d]++; };

    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const ema5H = new Float64Array(10).fill(0.1), ema30H = new Float64Array(10).fill(0.1);
    const ema7H = new Float64Array(10).fill(0.1), ema60H = new Float64Array(10).fill(0.1);
    const ema10H = new Float64Array(10).fill(0.1), ema90H = new Float64Array(10).fill(0.1);

    const ema5T = new Float64Array(10).fill(0.1), ema30T = new Float64Array(10).fill(0.1);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema10T = new Float64Array(10).fill(0.1), ema90T = new Float64Array(10).fill(0.1);

    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;

    // Track burst count in last 4 days for Head & Tail
    const burst4H = new Int32Array(10), burst4T = new Int32Array(10);

    const strats = new Map();
    const getS = (id, label, group) => {
        if (!strats.has(id)) strats.set(id, new Acc84(label, group));
        return strats.get(id);
    };

    const qHM = new RollingQuantile(730), qTM = new RollingQuantile(730), qHTM = new RollingQuantile(730);
    const qHMaxGap = new RollingQuantile(730), qTMaxHot = new RollingQuantile(730);

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], h = H[i], t = T[i], x = sp[i];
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
            const zLinH = zNorm10(linH), zLinT = zNorm10(linT);

            const p1H = H[i - 1], p1T = T[i - 1];
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            const p3H = H[i - 3] * 100 + p2H, p3T = T[i - 3] * 100 + p2T;
            const b4H = o4H.get(p3H), b4T = o4T.get(p3T);

            const ch2H = new Float64Array(10), ch2T = new Float64Array(10);
            const ch3H = new Float64Array(10), ch3T = new Float64Array(10);
            const ch4H = new Float64Array(10), ch4T = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const logGapH = new Float64Array(10), logGapT = new Float64Array(10);
            const hotHM = new Float64Array(10), hotTM = new Float64Array(10);
            const b4ArrH = new Float64Array(10), b4ArrT = new Float64Array(10);

            for (let d = 0; d < 10; d++) {
                ch2H[d] = (o2H[p1H * 10 + d] + 5) / (o2HTot[p1H] + 50);
                ch2T[d] = (o2T[p1T * 10 + d] + 5) / (o2TTot[p1T] + 50);
                ch3H[d] = (o3H[p2H * 10 + d] + 3) / (o3HTot[p2H] + 30);
                ch3T[d] = (o3T[p2T * 10 + d] + 3) / (o3TTot[p2T] + 30);
                ch4H[d] = ((b4H ? b4H.cnt[d] : 0) + 2) / ((b4H ? b4H.tot : 0) + 20);
                ch4T[d] = ((b4T ? b4T.cnt[d] : 0) + 2) / ((b4T ? b4T.tot : 0) + 20);
                gapH[d] = i - lastH[d]; gapT[d] = i - lastT[d];
                logGapH[d] = Math.log(1 + gapH[d]); logGapT[d] = Math.log(1 + gapT[d]);
                hotHM[d] = 0.30 * (ema5H[d] - ema30H[d]) + 0.35 * (ema7H[d] - ema60H[d]) + 0.35 * (ema10H[d] - ema90H[d]);
                hotTM[d] = 0.30 * (ema5T[d] - ema30T[d]) + 0.35 * (ema7T[d] - ema60T[d]) + 0.35 * (ema10T[d] - ema90T[d]);
                b4ArrH[d] = burst4H[d]; b4ArrT[d] = burst4T[d];
            }
            const zCh2H = zNorm10(ch2H), zCh2T = zNorm10(ch2T);
            const zCh3H = zNorm10(ch3H), zCh3T = zNorm10(ch3T);
            const zCh4H = zNorm10(ch4H), zCh4T = zNorm10(ch4T);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
            const zLGapH = zNorm10(logGapH), zLGapT = zNorm10(logGapT);
            const zHotHM = zNorm10(hotHM), zHotTM = zNorm10(hotTM);
            const zB4H = zNorm10(b4ArrH), zB4T = zNorm10(b4ArrT);

            // Candidate Head scoring formulas (lower = EXCLUDE first, higher = KEEP)
            const headModels = {
                H_gan:      Array.from({ length: 10 }, (_, d) => -zGapH[d]),
                H_coldEMA:  Array.from({ length: 10 }, (_, d) => zHotHM[d]), // exclude cold/gan EMA!
                H_hotEMA:   Array.from({ length: 10 }, (_, d) => -zHotHM[d]), // exclude hot EMA!
                H_linOnly:  Array.from({ length: 10 }, (_, d) => -zLinH[d]),
                H_ch234:    Array.from({ length: 10 }, (_, d) => 0.25 * zCh2H[d] + 0.50 * zCh3H[d] + 0.25 * zCh4H[d]),
                H_asymV2:   Array.from({ length: 10 }, (_, d) => -0.45 * zLinH[d] + 0.25 * zCh3H[d] - 0.30 * zGapH[d]),
                H_proV3:    Array.from({ length: 10 }, (_, d) => -0.40 * zLinH[d] + 0.20 * zCh3H[d] + 0.10 * zCh4H[d] - 0.20 * zLGapH[d] + 0.15 * zHotHM[d]),
                H_pureTemp: Array.from({ length: 10 }, (_, d) => -0.55 * zLGapH[d] + 0.45 * zHotHM[d]) // pure temporal momentum/anti-gan Head!
            };

            // Candidate Tail scoring formulas (lower = EXCLUDE first, higher = KEEP)
            const tailModels = {
                T_hotRec:   Array.from({ length: 10 }, (_, d) => 0.50 * zGapT[d] - 0.50 * zHotTM[d]),
                T_hotEMA:   Array.from({ length: 10 }, (_, d) => -zHotTM[d]),
                T_burst4:   Array.from({ length: 10 }, (_, d) => 0.40 * zGapT[d] - 0.40 * zHotTM[d] - 0.20 * zB4T[d]),
                T_linOnly:  Array.from({ length: 10 }, (_, d) => -zLinT[d]),
                T_ch234:    Array.from({ length: 10 }, (_, d) => 0.25 * zCh2T[d] + 0.50 * zCh3T[d] + 0.25 * zCh4T[d]),
                T_asymV2:   Array.from({ length: 10 }, (_, d) => -0.40 * zLinT[d] + 0.20 * zCh3T[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d]),
                T_proV3:    Array.from({ length: 10 }, (_, d) => -0.35 * zLinT[d] + 0.18 * zCh3T[d] + 0.07 * zCh4T[d] - 0.25 * zHotTM[d] + 0.15 * zLGapT[d]),
                T_pureTemp: Array.from({ length: 10 }, (_, d) => 0.35 * zLGapT[d] - 0.50 * zHotTM[d] - 0.15 * zB4T[d])
            };

            // ==================== PART 1: HEAD-ONLY & TAIL-ONLY DEEP EVALUATION ====================
            for (const [mId, sc] of Object.entries(headModels)) {
                const r = rankAsc10(sc);
                for (const eH of [3, 5, 7, 8, 9]) {
                    const ex = new Set(r.slice(0, eH));
                    getS(`HO_${mId}_e${eH}`, `CHỈ ĐẦU · ${mId} loại ${eH}Đ (còn ${(10-eH)*10}s)`, 'HEAD_ONLY').rec(dStr, (10 - eH) * 10, !ex.has(h));
                }
            }
            for (const [mId, sc] of Object.entries(tailModels)) {
                const r = rankAsc10(sc);
                for (const eT of [3, 5, 7, 8, 9]) {
                    const ex = new Set(r.slice(0, eT));
                    getS(`TO_${mId}_e${eT}`, `CHỈ ĐÍT · ${mId} loại ${eT}T (còn ${(10-eT)*10}s)`, 'TAIL_ONLY').rec(dStr, (10 - eT) * 10, !ex.has(t));
                }
            }

            // Gated HEAD-ONLY & TAIL-ONLY (only play high-conviction days!)
            const rHV2 = rankAsc10(headModels.H_asymV2), rHV3 = rankAsc10(headModels.H_proV3);
            const rTV2 = rankAsc10(tailModels.T_asymV2), rTV3 = rankAsc10(tailModels.T_proV3);

            const hMargin = (headModels.H_asymV2[rHV2[7]] + headModels.H_asymV2[rHV2[8]] + headModels.H_asymV2[rHV2[9]]) / 3 - headModels.H_asymV2[rHV2[6]];
            const tMargin = (tailModels.T_asymV2[rTV2[7]] + tailModels.T_asymV2[rTV2[8]] + tailModels.T_asymV2[rTV2[9]]) / 3 - tailModels.T_asymV2[rTV2[6]];
            const top3HotT = (hotTM[rankAsc10(tailModels.T_hotEMA)[0]] + hotTM[rankAsc10(tailModels.T_hotEMA)[1]] + hotTM[rankAsc10(tailModels.T_hotEMA)[2]]) / 3;
            const maxGapH = Math.max(...gapH);
            const htSpread = hMargin + tMargin + top3HotT * 5;

            const thHM50 = qHM.q(0.50), thHM75 = qHM.q(0.75);
            const thTM50 = qTM.q(0.50), thTM75 = qTM.q(0.75);
            const thHTM35 = qHTM.q(0.35), thHTM50 = qHTM.q(0.50), thHTM65 = qHTM.q(0.65), thHTM75 = qHTM.q(0.75);
            const thTMaxHot50 = qTMaxHot.q(0.50), thTMaxHot75 = qTMaxHot.q(0.75);
            const thHMaxGap50 = qHMaxGap.q(0.50), thHMaxGap75 = qHMaxGap.q(0.75);

            // Head-only gated tests (Top50%, Top25%)
            for (const [gId, pass, gLbl] of [
                ['HM50', hMargin >= thHM50, 'BiênĐầu Top50%'],
                ['HM75', hMargin >= thHM75, 'BiênĐầu Top25%'],
                ['HG50', maxGapH >= thHMaxGap50, 'GanĐầu Top50%'],
                ['HG75', maxGapH >= thHMaxGap75, 'GanĐầu Top25%']
            ]) {
                if (!pass) continue;
                for (const eH of [7, 8, 9]) {
                    getS(`HOG_${gId}_V2_e${eH}`, `CHỈ ĐẦU V2 -${eH}Đ (${(10-eH)*10}s) · ${gLbl}`, 'HEAD_GATED').rec(dStr, (10 - eH) * 10, !rHV2.slice(0, eH).includes(h));
                    getS(`HOG_${gId}_V3_e${eH}`, `CHỈ ĐẦU V3 -${eH}Đ (${(10-eH)*10}s) · ${gLbl}`, 'HEAD_GATED').rec(dStr, (10 - eH) * 10, !rHV3.slice(0, eH).includes(h));
                }
            }

            // Tail-only gated tests (Top50%, Top25%)
            for (const [gId, pass, gLbl] of [
                ['TM50', tMargin >= thTM50, 'BiênĐít Top50%'],
                ['TM75', tMargin >= thTM75, 'BiênĐít Top25%'],
                ['TH50', top3HotT >= thTMaxHot50, 'ĐítNóng Top50%'],
                ['TH75', top3HotT >= thTMaxHot75, 'ĐítNóng Top25%']
            ]) {
                if (!pass) continue;
                for (const eT of [7, 8, 9]) {
                    getS(`TOG_${gId}_V2_e${eT}`, `CHỈ ĐÍT V2 -${eT}T (${(10-eT)*10}s) · ${gLbl}`, 'TAIL_GATED').rec(dStr, (10 - eT) * 10, !rTV2.slice(0, eT).includes(t));
                    getS(`TOG_${gId}_V3_e${eT}`, `CHỈ ĐÍT V3 -${eT}T (${(10-eT)*10}s) · ${gLbl}`, 'TAIL_GATED').rec(dStr, (10 - eT) * 10, !rTV3.slice(0, eT).includes(t));
                }
            }

            // ==================== PART 2: PURE 2-AXIS HEAD + TAIL ONLY (ZERO TỔNG!) ====================
            const evalHT = (id, lbl, grp, rHUse, rTUse, eH, eT, pruneB20 = false, fixedBudget = 0) => {
                const eh = new Set(rHUse.slice(0, eH)), et = new Set(rTUse.slice(0, eT));
                const kept = [];
                for (let n = 0; n < 100; n++) {
                    if (!eh.has(Math.floor(n / 10)) && !et.has(n % 10) && (!pruneB20 || !b20Set.has(n))) kept.push(n);
                }
                const K = kept.length;
                if (K <= 0 || K > 81) return;
                const win = kept.includes(x);
                if (fixedBudget > 0) {
                    const w = Math.min(3.5, fixedBudget / K);
                    getS(id, lbl, grp).rec(dStr, K, win, w * K, win ? 84 * w : 0, w * w * K);
                } else {
                    getS(id, lbl, grp).rec(dStr, K, win);
                }
            };

            const htGates = [
                ['All', true, '100%'],
                ['Top65', htSpread >= thHTM35, 'Top65%'],
                ['Top50', htSpread >= thHTM50, 'Top50%'],
                ['Top35', htSpread >= thHTM65, 'Top35%'],
                ['Top25', htSpread >= thHTM75, 'Top25%']
            ];

            for (const [gId, pass, gLbl] of htGates) {
                if (!pass) continue;
                for (const [ver, rHUse, rTUse] of [['V2', rHV2, rTV2], ['V3', rHV3, rTV3]]) {
                    for (const [eH, eT] of [[6, 8], [7, 7], [7, 8], [8, 7], [8, 8], [7, 9], [8, 9], [6, 9]]) {
                        const K = (10 - eH) * (10 - eT);
                        evalHT(`HT_${ver}_${gId}_${eH}${eT}`, `Thuần Đ–T ${ver} · ${eH}Đ+${eT}T (${K}s) · ${gLbl}`, 'PURE_HT', rHUse, rTUse, eH, eT, false, 0);
                        if (eH >= 7 && eT >= 7) {
                            evalHT(`HTB_${ver}_${gId}_${eH}${eT}`, `Thuần Đ–T ${ver} · ${eH}Đ+${eT}T+B20 · ${gLbl}`, 'PURE_HT_B20', rHUse, rTUse, eH, eT, true, 0);
                            evalHT(`HTFB_${ver}_${gId}_${eH}${eT}`, `Thuần Đ–T ${ver} · ${eH}Đ+${eT}T+B20 (10M/N) · ${gLbl}`, 'PURE_HT_FB', rHUse, rTUse, eH, eT, true, 10.0);
                        }
                    }
                }
                // Pure Temporal Head+Tail (ZERO Bayes v2, ZERO Tổng!)
                evalHT(`HTPure_${gId}_33`, `Thuần Thời Gian Đ–T · -3Đ Gan -3T Nóng (49s) · ${gLbl}`, 'PURE_TEMP_HT', rankAsc10(headModels.H_pureTemp), rankAsc10(tailModels.T_pureTemp), 3, 3, false, 0);
                evalHT(`HTPure_${gId}_55`, `Thuần Thời Gian Đ–T · -5Đ Gan -5T Nóng (25s) · ${gLbl}`, 'PURE_TEMP_HT', rankAsc10(headModels.H_pureTemp), rankAsc10(tailModels.T_pureTemp), 5, 5, false, 0);
                evalHT(`HTPure_${gId}_78`, `Thuần Thời Gian Đ–T · -7Đ Gan -8T Nóng (6s) · ${gLbl}`, 'PURE_TEMP_HT', rankAsc10(headModels.H_pureTemp), rankAsc10(tailModels.T_pureTemp), 7, 8, false, 0);

                // Core-Satellite Pure Head+Tail (70% Lõi 7Đ+8T [6s] + 30% Lót 7Đ+7T\Lõi [3s] = 9s, 10M/ngày!)
                const eh7 = new Set(rHV2.slice(0, 7)), et7 = new Set(rTV2.slice(0, 7)), et8 = new Set(rTV2.slice(0, 8));
                const core6 = [], sat3 = [];
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10;
                    if (eh7.has(nh) || et7.has(nt)) continue;
                    if (!et8.has(nt)) core6.push(n); else sat3.push(n);
                }
                const cW = 7.0 / 6, sW = 3.0 / 3;
                const hit = core6.includes(x) || sat3.includes(x);
                const pay = core6.includes(x) ? 84 * cW : (sat3.includes(x) ? 84 * sW : 0);
                getS(`HTCS_${gId}_6_9`, `Lõi–Lót Thuần Đ–T (70% 6s + 30% 3s = 9s · 10M) · ${gLbl}`, 'PURE_HT_CS')
                    .rec(dStr, 9, hit, 10.0, pay, 6 * cW * cW + 3 * sW * sW);

                // Core-Satellite Tight Pure Head+Tail (70% Lõi 8Đ+8T [4s] + 30% Lót 7Đ+8T\Lõi [2s] = 6s, 10M/ngày!)
                const eh8 = new Set(rHV2.slice(0, 8));
                const core4 = [], sat2 = [];
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10;
                    if (eh7.has(nh) || et8.has(nt)) continue;
                    if (!eh8.has(nh)) core4.push(n); else sat2.push(n);
                }
                const cW4 = 7.0 / 4, sW2 = 3.0 / 2;
                const hit6 = core4.includes(x) || sat2.includes(x);
                const pay6 = core4.includes(x) ? 84 * cW4 : (sat2.includes(x) ? 84 * sW2 : 0);
                getS(`HTCS_${gId}_4_6`, `Lõi–Lót Thuần Đ–T (70% 4s + 30% 2s = 6s · 10M) · ${gLbl}`, 'PURE_HT_CS')
                    .rec(dStr, 6, hit6, 10.0, pay6, 4 * cW4 * cW4 + 2 * sW2 * sW2);
            }

            qHM.push(hMargin); qTM.push(tMargin); qHTM.push(htSpread);
            qHMaxGap.push(maxGapH); qTMaxHot.push(top3HotT);
        }

        // Strict PIT state update AFTER observing day i
        updatePitTracker(pitLin, ongoing, pad2(x), i >= 1 ? dates[i - 1] : '');
        if (i >= 1) { o2H[H[i - 1] * 10 + h]++; o2HTot[H[i - 1]]++; o2T[T[i - 1] * 10 + t]++; o2TTot[T[i - 1]]++; }
        if (i >= 2) {
            const p2H = H[i - 2] * 10 + H[i - 1], p2T = T[i - 2] * 10 + T[i - 1];
            o3H[p2H * 10 + h]++; o3HTot[p2H]++; o3T[p2T * 10 + t]++; o3TTot[p2T]++;
        }
        if (i >= 3) {
            incM4(o4H, H[i - 3] * 100 + H[i - 2] * 10 + H[i - 1], h);
            incM4(o4T, T[i - 3] * 100 + T[i - 2] * 10 + T[i - 1], t);
        }
        lastH[h] = i; lastT[t] = i;
        burst4H[h]++; burst4T[t]++;
        if (i >= 4) { burst4H[H[i - 4]]--; burst4T[T[i - 4]]--; }
        for (let d = 0; d < 10; d++) {
            const ih = d === h ? 1 : 0, it = d === t ? 1 : 0;
            ema5H[d] = (1 - a5) * ema5H[d] + a5 * ih; ema30H[d] = (1 - a30) * ema30H[d] + a30 * ih;
            ema7H[d] = (1 - a7) * ema7H[d] + a7 * ih; ema60H[d] = (1 - a60) * ema60H[d] + a60 * ih;
            ema10H[d] = (1 - a10) * ema10H[d] + a10 * ih; ema90H[d] = (1 - a90) * ema90H[d] + a90 * ih;
            ema5T[d] = (1 - a5) * ema5T[d] + a5 * it; ema30T[d] = (1 - a30) * ema30T[d] + a30 * it;
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * it; ema60T[d] = (1 - a60) * ema60T[d] + a60 * it;
            ema10T[d] = (1 - a10) * ema10T[d] + a10 * it; ema90T[d] = (1 - a90) * ema90T[d] + a90 * it;
        }
    }

    const all = [...strats.values()].map(s => s.stat());
    const fmt = (s) => `  ${s.label.padEnd(56)}| n=${String(s.n).padStart(4)} K=${s.avgK.toFixed(1).padStart(4)} | ${s.wr.toFixed(2).padStart(5)}% vs ${s.er.toFixed(2).padStart(5)}% (z=${fmtS(s.z,2).padStart(5)}) | 1:84=${fmtS(s.roi,1).padStart(6)}% (D:${fmtS(s.dRoi,0).padStart(4)}/H:${fmtS(s.hRoi,0).padStart(4)}/26:${fmtS(s.y26Roi,0).padStart(4)}%) | Q:${s.pctQ.toFixed(0).padStart(2)}% N:${String(s.posY).padStart(2)}/20(${s.pos2026}/7) ML=${String(s.maxL).padStart(3)} Cal=${s.cal.toFixed(3)}`;

    console.log('=== PHẦN 1A: TOP 15 PHƯƠNG PHÁP CHỈ LOẠI ĐẦU (HEAD-ONLY · 20 NĂM STRICT-PIT · 1:84) ===');
    for (const s of all.filter(x => x.group === 'HEAD_ONLY' || x.group === 'HEAD_GATED').sort((a, b) => b.z - a.z).slice(0, 15)) console.log(fmt(s));

    console.log('\n=== PHẦN 1B: TOP 15 PHƯƠNG PHÁP CHỈ LOẠI ĐÍT (TAIL-ONLY · 20 NĂM STRICT-PIT · 1:84) ===');
    for (const s of all.filter(x => x.group === 'TAIL_ONLY' || x.group === 'TAIL_GATED').sort((a, b) => b.z - a.z).slice(0, 15)) console.log(fmt(s));

    console.log('\n=== PHẦN 2A: TOP 20 PHƯƠNG PHÁP THUẦN GỘP 2 TRỤC ĐẦU + ĐÍT (0% TỔNG · DƯƠNG CẢ 2007–2018 LẪN 2019–2026) ===');
    const htDual = all.filter(x => x.group.startsWith('PURE_HT') && x.dRoi > 0 && x.hRoi > 0 && x.n >= 1000);
    console.log(`  [Tìm thấy ${htDual.length} phương pháp thuần Đầu–Đít DƯƠNG 1:84 ở cả 2 kỷ nguyên!]`);
    for (const s of [...htDual].sort((a, b) => b.z - a.z).slice(0, 20)) console.log(fmt(s));

    console.log('\n=== PHẦN 2B: TOP 15 PHƯƠNG PHÁP THUẦN ĐẦU–ĐÍT KHÔNG CẦN LỌC BAYES20 (100% THUẦN ĐẦU × ĐÍT!) ===');
    for (const s of all.filter(x => (x.group === 'PURE_HT' || x.group === 'PURE_HT_CS' || x.group === 'PURE_TEMP_HT')).sort((a, b) => b.roi - a.roi).slice(0, 15)) console.log(fmt(s));

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
