#!/usr/bin/env node
'use strict';

/**
 * KIỂM TOÁN NGHIÊM NGẶT CÁC ỨNG VIÊN VƯỢT MỐC 1 ĂN 84 (20 NĂM: 2007–2026)
 * -----------------------------------------------------------------------
 * Mục tiêu: Kiểm tra xem 8 ứng viên mạnh nhất dương 1:84 ở CẢ Discovery (2007–2018)
 * lẫn Holdout (2019–2026) có thực sự vượt qua:
 *   1. 80 vòng Hoán Vị Thời Gian (xáo trộn ngẫu nhiên thứ tự ngày thực của 7.635 kỳ XSMB)
 *   2. 40 vòng Mô Phỏng Ngẫu Nhiên Thuần (i.i.d. Uniform 00..99) — kiểm tra 0% lỗi code / bias
 *   3. Quét vùng bền ngưỡng chọn ngày q ∈ {0.0, 0.25, 0.35, 0.50, 0.60, 0.65, 0.75, 0.80}
 *   4. Bóc tách chi tiết 4 kỷ nguyên (07-11, 12-19, 20-25, 2026) & từng năm 2007 -> 2026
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
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function shuffleInt32(src, rng) {
    const arr = new Int32Array(src);
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
}

const CANDIDATE_IDS = [
    'All_784',
    'All_784_B20',
    'Spd50_773',
    'Spd50_774',
    'Spd50_784',
    'Spd50_883',
    'Spd75_773',
    'K5_773',
    'K4_774',
    'Tri50_773'
];

function evalAllCandidates(sp, dates, startIdx, detailed = false) {
    const N = sp.length;
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const a7 = 2 / 8, a60 = 2 / 61;

    // Fast exact O(W) rolling sorted window for PIT quantiles (bit-for-bit identical to sorting last 730 items!)
    class RollingQuantile {
        constructor(cap = 730) { this.cap = cap; this.ring = []; this.sorted = []; }
        push(val) {
            if (this.ring.length >= this.cap) {
                const old = this.ring.shift();
                // binary search remove old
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
    const histSpd = new RollingQuantile(730);
    const histTri = new RollingQuantile(730);

    const mk = () => ({
        n: 0, w: 0, exp: 0, vari: 0, st: 0, p84: 0, curL: 0, maxL: 0, eq: 0, pk: 0, dd: 0,
        byYear: detailed ? {} : null,
        byEra: detailed ? { '07-11': { n:0,w:0,exp:0,vari:0,st:0,p84:0 }, '12-19': { n:0,w:0,exp:0,vari:0,st:0,p84:0 }, '20-25': { n:0,w:0,exp:0,vari:0,st:0,p84:0 }, '2026': { n:0,w:0,exp:0,vari:0,st:0,p84:0 } } : null
    });
    const M = Object.fromEntries(CANDIDATE_IDS.map(id => [id, mk()]));

    // Plateau sweep on Spd q ∈ [0, 0.25, 0.35, 0.45, 0.50, 0.55, 0.65, 0.75, 0.80] (only when detailed)
    const qGrid = [0.0, 0.25, 0.35, 0.45, 0.50, 0.55, 0.65, 0.75, 0.80];
    const plateau773 = detailed ? Object.fromEntries(qGrid.map(q => [q, mk()])) : null;
    const plateau784 = detailed ? Object.fromEntries(qGrid.map(q => [q, mk()])) : null;

    const rec = (m, yr, K, win) => {
        if (K <= 0 || K > 81) return;
        const p = K / 100;
        m.n++; m.exp += p; m.vari += p * (1 - p); m.st += K;
        if (win) { m.w++; m.p84 += 84; m.curL = 0; }
        else { m.curL++; if (m.curL > m.maxL) m.maxL = m.curL; }
        m.eq += (win ? 84 : 0) - K;
        if (m.eq > m.pk) m.pk = m.eq;
        if (m.pk - m.eq > m.dd) m.dd = m.pk - m.eq;
        if (detailed && m.byYear) {
            if (!m.byYear[yr]) m.byYear[yr] = { n:0,w:0,exp:0,vari:0,st:0,p84:0 };
            const y = m.byYear[yr]; y.n++; y.exp += p; y.vari += p*(1-p); y.st += K; if (win) { y.w++; y.p84 += 84; }
            const ek = yr <= '2011' ? '07-11' : yr <= '2019' ? '12-19' : yr <= '2025' ? '20-25' : '2026';
            const e = m.byEra[ek]; e.n++; e.exp += p; e.vari += p*(1-p); e.st += K; if (win) { e.w++; e.p84 += 84; }
        }
    };

    const evalSet = (eH, eT, eS, eB, x, h, t, s) => {
        let K = 0;
        for (let n = 0; n < 100; n++) {
            const nh = Math.floor(n / 10), nt = n % 10;
            if (!eH.has(nh) && !eT.has(nt) && !eS.has((nh + nt) % 10) && (!eB || !eB.has(n))) K++;
        }
        return { K, win: !eH.has(h) && !eT.has(t) && !eS.has(s) && (!eB || !eB.has(x)) };
    };

    for (let i = 0; i < N; i++) {
        const x = sp[i], h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10;
        const yr = dates[i].slice(0, 4);
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        const evLin = scoreDaySignals(ongoing, pitLin);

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
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const hotT = new Float64Array(10), hotS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                hotT[d] = ema7T[d] - ema60T[d];
                hotS[d] = ema7S[d] - ema60S[d];
            }
            const zChH = zNorm10(chH), zChT = zNorm10(chT);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
            const zHotT = zNorm10(hotT), zHotS = zNorm10(hotS);

            const asymH = new Float64Array(10), asymT = new Float64Array(10);
            const pureH = new Float64Array(10), pureT = new Float64Array(10), keepS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymT[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT[d] + 0.20 * zGapT[d];
                pureH[d] = -zGapH[d];
                pureT[d] = zGapT[d] - zHotT[d];
                keepS[d] = -zHotS[d];
            }
            const rAH = rankAsc10(asymH), rAT = rankAsc10(asymT);
            const rPH = rankAsc10(pureH), rPT = rankAsc10(pureT), rS = rankAsc10(keepS);

            const sumHeat3 = (hotS[rS[0]] + hotS[rS[1]] + hotS[rS[2]]) / 3;
            const top3HeadGap = (gapH[rPH[0]] + gapH[rPH[1]] + gapH[rPH[2]]) / 3;
            const top3TailHeat = (hotT[rPT[0]] + hotT[rPT[1]] + hotT[rPT[2]]) / 3;
            const triConv = sumHeat3 * 10 + top3TailHeat * 10 + (top3HeadGap / 30);
            const keepMarginH = (asymH[rAH[7]] + asymH[rAH[8]] + asymH[rAH[9]]) / 3 - asymH[rAH[6]];
            const keepMarginT = (asymT[rAT[7]] + asymT[rAT[8]] + asymT[rAT[9]]) / 3 - asymT[rAT[6]];
            const bayesSpread = keepMarginH + keepMarginT + sumHeat3 * 8;

            const qSpd50 = histSpd.q(0.50);
            const qSpd75 = histSpd.q(0.75);
            const qTri50 = histTri.q(0.50);

            const eH7 = new Set(rAH.slice(0, 7)), eH8 = new Set(rAH.slice(0, 8));
            const eT7 = new Set(rAT.slice(0, 7)), eT8 = new Set(rAT.slice(0, 8));
            const eS3 = new Set(rS.slice(0, 3)), eS4 = new Set(rS.slice(0, 4));

            const r773 = evalSet(eH7, eT7, eS3, null, x, h, t, s);
            const r774 = evalSet(eH7, eT7, eS4, null, x, h, t, s);
            const r784 = evalSet(eH7, eT8, eS4, null, x, h, t, s);
            const r784b = evalSet(eH7, eT8, eS4, b20Set, x, h, t, s);
            const r883 = evalSet(eH8, eT8, eS3, null, x, h, t, s);

            rec(M.All_784, yr, r784.K, r784.win);
            rec(M.All_784_B20, yr, r784b.K, r784b.win);
            if (bayesSpread >= qSpd50) {
                rec(M.Spd50_773, yr, r773.K, r773.win);
                rec(M.Spd50_774, yr, r774.K, r774.win);
                rec(M.Spd50_784, yr, r784.K, r784.win);
                rec(M.Spd50_883, yr, r883.K, r883.win);
            }
            if (bayesSpread >= qSpd75) rec(M.Spd75_773, yr, r773.K, r773.win);
            if (triConv >= qTri50) rec(M.Tri50_773, yr, r773.K, r773.win);
            if (r773.K <= 5) rec(M.K5_773, yr, r773.K, r773.win);
            if (r774.K <= 4) rec(M.K4_774, yr, r774.K, r774.win);

            if (detailed) {
                for (const q of qGrid) {
                    const pass = q === 0 ? true : (bayesSpread >= histSpd.q(q));
                    if (pass) {
                        rec(plateau773[q], yr, r773.K, r773.win);
                        rec(plateau784[q], yr, r784.K, r784.win);
                    }
                }
            }

            histSpd.push(bayesSpread);
            histTri.push(triConv);
        }

        // Strict PIT update AFTER observing day i
        updatePitTracker(pitLin, ongoing, pad2(x));
        if (i >= 2) {
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            o3H[preH * 10 + h]++; o3HTot[preH]++;
            o3T[preT * 10 + t]++; o3TTot[preT]++;
        }
        lastH[h] = i; lastT[t] = i;
        for (let d = 0; d < 10; d++) {
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * (d === t ? 1 : 0);
            ema60T[d] = (1 - a60) * ema60T[d] + a60 * (d === t ? 1 : 0);
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * (d === s ? 1 : 0);
            ema60S[d] = (1 - a60) * ema60S[d] + a60 * (d === s ? 1 : 0);
        }
    }

    const fin = (m) => {
        const z = m.vari > 0 ? (m.w - m.exp) / Math.sqrt(m.vari) : 0;
        const prof = m.p84 - m.st;
        return { ...m, z, p: pFromZ(z), roi84: m.st > 0 ? (prof / m.st) * 100 : 0, prof, avgK: m.n ? m.st / m.n : 0, wr: m.n ? (m.w / m.n) * 100 : 0, er: m.n ? (m.exp / m.n) * 100 : 0 };
    };
    const res = Object.fromEntries(CANDIDATE_IDS.map(id => [id, fin(M[id])]));
    if (detailed) {
        res._plateau773 = Object.fromEntries(qGrid.map(q => [q, fin(plateau773[q])]));
        res._plateau784 = Object.fromEntries(qGrid.map(q => [q, fin(plateau784[q])]));
    }
    return res;
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const sp = new Int32Array(raw.map(r => parseInt(String(r.special).trim().slice(-2), 10)));
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    const real = evalAllCandidates(sp, dates, startIdx, true);

    console.log('=== CỔNG A: KẾT QUẢ THỰC TẾ 20 NĂM & 4 GIAI ĐOẠN (CHỈ TÍNH TỶ LỆ 1 ĂN 84) ===');
    for (const id of CANDIDATE_IDS) {
        const v = real[id];
        const yrs = Object.keys(v.byYear).sort();
        const yPos = yrs.filter(y => v.byYear[y].p84 > v.byYear[y].st).length;
        const eras = ['07-11', '12-19', '20-25', '2026'].map(ek => {
            const e = v.byEra[ek];
            const roi = e.st > 0 ? ((e.p84 - e.st) / e.st) * 100 : 0;
            return `${ek}:${fmtS(roi, 1)}%`;
        }).join(' | ');
        console.log(`  ${id.padEnd(12)} | n=${String(v.n).padStart(4)} (${(v.n/7180*100).toFixed(0).padStart(3)}%) | K=${v.avgK.toFixed(2)} | ${v.wr.toFixed(2)}% vs ${v.er.toFixed(2)}% | z=${fmtS(v.z,2)} (p=${String(v.p).padEnd(7)}) | 1:84=${fmtS(v.roi84,2)}% (${fmtS(v.prof,0)}M, ${yPos}/20 năm lãi, DD=${v.dd.toFixed(0)}M, MaxL=${v.maxL}) | ${eras}`);
    }

    // GATE B: 80 Time-Order Permutations + 40 i.i.d. Uniform Synthetic Runs
    const PERMS = 80, NULLS = 40;
    const permZ = Object.fromEntries(CANDIDATE_IDS.map(id => [id, []]));
    const permR = Object.fromEntries(CANDIDATE_IDS.map(id => [id, []]));
    const nullZ = Object.fromEntries(CANDIDATE_IDS.map(id => [id, []]));
    const rngP = mulberry32(2026120684);
    for (let r = 0; r < PERMS; r++) {
        const sh = shuffleInt32(sp, rngP);
        const o = evalAllCandidates(sh, dates, startIdx, false);
        for (const id of CANDIDATE_IDS) { permZ[id].push(o[id].z); permR[id].push(o[id].roi84); }
    }
    const rngN = mulberry32(84848484);
    const syn = new Int32Array(N);
    for (let r = 0; r < NULLS; r++) {
        for (let i = 0; i < N; i++) syn[i] = Math.floor(rngN() * 100);
        const o = evalAllCandidates(syn, dates, startIdx, false);
        for (const id of CANDIDATE_IDS) nullZ[id].push(o[id].z);
    }

    const stArr = (arr, realV) => {
        const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
        const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
        const ge = arr.filter(v => v >= realV).length;
        return { mean, sd, ge, p: (ge + 1) / (arr.length + 1) };
    };

    console.log(`\n=== CỔNG B: KIỂM ĐỊNH HOÁN VỊ THỜI GIAN (${PERMS} vòng XSMB xáo ngày) & MÔ PHỎNG i.i.d. (${NULLS} vòng) ===`);
    console.log('  Ứng viên     | Thực z | Thực 1:84 | Hoán vị z (mean±sd) | Vượt HV (p_HV) | Hoán vị 1:84 (mean) | i.i.d. z (mean±sd)');
    for (const id of CANDIDATE_IDS) {
        const rz = real[id].z, rr = real[id].roi84;
        const pz = stArr(permZ[id], rz);
        const pr = stArr(permR[id], rr);
        const nz = stArr(nullZ[id], rz);
        console.log(`  ${id.padEnd(12)} | ${fmtS(rz,2).padStart(6)} | ${fmtS(rr,1).padStart(8)}% | ${fmtS(pz.mean,2).padStart(7)} ± ${pz.sd.toFixed(2).padEnd(9)} | ${String(PERMS - pz.ge).padStart(2)}/${PERMS} (${pz.p.toFixed(4)}) | ${fmtS(pr.mean,1).padStart(18)}% | ${fmtS(nz.mean,2).padStart(7)} ± ${nz.sd.toFixed(2)}`);
    }

    console.log('\n=== CỔNG C: VÙNG BỀN NGƯỠNG CHỌN NGÀY (BIÊN TÁCH 3 TRỤC q = 0% -> 80% BỎ QUA) ===');
    console.log('  q (Bỏ qua) | 7Đ+7T+3S (n, z, ROI 1:84, 07-11/12-19/20-25/26)             | 7Đ+8T+4S (n, z, ROI 1:84, 07-11/12-19/20-25/26)');
    for (const q of [0.0, 0.25, 0.35, 0.45, 0.50, 0.55, 0.65, 0.75, 0.80]) {
        const f = (v) => {
            const eras = ['07-11', '12-19', '20-25', '2026'].map(ek => {
                const e = v.byEra[ek]; return fmtS(e.st > 0 ? ((e.p84 - e.st) / e.st) * 100 : 0, 0) + '%';
            }).join('/');
            return `n=${String(v.n).padStart(4)} z=${fmtS(v.z,2).padStart(5)} 1:84=${fmtS(v.roi84,1).padStart(6)}% [${eras}]`;
        };
        console.log(`  ${(q * 100).toFixed(0).padStart(3)}% bỏ    | ${f(real._plateau773[q]).padEnd(58)} | ${f(real._plateau784[q])}`);
    }

    console.log('\n=== CỔNG D: BÓC TÁCH TỪNG NĂM 2007 -> 2026 (CHỈ TÍNH TỶ LỆ 1 ĂN 84) ===');
    const years = Object.keys(real.Spd50_784.byYear).sort();
    console.log('  Năm  | Spd50_784 (n, LãiM, ROI84) | Spd50_773 (n, LãiM, ROI84) | K5_773 (n, LãiM, ROI84)    | All_784_B20 (n, LãiM, ROI84)');
    for (const yr of years) {
        const fy = (id) => {
            const y = real[id].byYear[yr];
            if (!y || !y.n) return '   0k      0M     0.0%';
            const prof = y.p84 - y.st;
            const roi = (prof / y.st) * 100;
            return `${String(y.n).padStart(4)}k ${fmtS(prof, 0).padStart(6)}M ${fmtS(roi, 1).padStart(7)}%`;
        };
        console.log(`  ${yr} | ${fy('Spd50_784').padEnd(26)} | ${fy('Spd50_773').padEnd(26)} | ${fy('K5_773').padEnd(26)} | ${fy('All_784_B20')}`);
    }

    console.log(`\nHoàn tất kiểm toán 1:84 trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
