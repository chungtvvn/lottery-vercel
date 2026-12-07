#!/usr/bin/env node
'use strict';

/**
 * KIỂM TOÁN NGHIÊM NGẶT 5 CỔNG CHO CÁC CHIẾN LƯỢC LỢI NHUẬN ĐỀU 1 ĂN 84 (20 NĂM: 2007–2026)
 * -----------------------------------------------------------------------------------------
 * Cổng 1: 80 vòng Hoán Vị Thời Gian (xáo trộn thứ tự ngày thực XSMB) -> xác nhận ROI tụt về ~ -16% & vượt 80/80!
 * Cổng 2: 40 vòng Mô Phỏng Ngẫu Nhiên Thuần (i.i.d. Uniform 00..99) -> xác nhận zPay ~ 0.00 ± 1.00 (0% bias)!
 * Cổng 3: Kiểm tra CHỐNG LỆCH OUTLIER K=1:
 *   - Áp trần tiền mỗi số (cap = 3.5M/số trên ngân sách 10M -> ngày K=1 chỉ đặt tối đa 3.5M, K=2 tối đa 7M, K>=3 đặt đủ 10M!)
 *   - Cắt bỏ Top 3 ngày trúng lớn nhất trong 20 năm (Trimmed ROI) xem vẫn dương mạnh hay không!
 * Cổng 4: Quét vùng bền ngưỡng lọc q ∈ {0%, 25%, 35%, 50%, 60%, 75%} của ĐaKhung Cố Định & Lõi–Lót 70/30.
 * Cổng 5: Bóc tách 4 kỷ nguyên + 20 năm chi tiết (2007 -> 2026) + Tháng lãi / Quý lãi / Năm lãi / MaxDD / Calmar!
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

const IDS = [
    'V4_Flat_784',
    'FB50_784M_B20_Uncap',
    'FB50_784M_B20_Cap35',
    'FB65_784M_B20_Cap35',
    'FB50_784_Cap35',
    'CS50_7030_Cap35',
    'CS50_7030M_Cap35',
    'FB50_773M_Cap35',
    'TIER3_773M_Cap35',
    'TIER3_784M_Cap35'
];

function runEval(sp, dates, startIdx, detailed = false) {
    const N = sp.length;
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);

    const ema5T = new Float64Array(10).fill(0.1), ema30T = new Float64Array(10).fill(0.1);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema10T = new Float64Array(10).fill(0.1), ema90T = new Float64Array(10).fill(0.1);

    const ema5S = new Float64Array(10).fill(0.1), ema30S = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema10S = new Float64Array(10).fill(0.1), ema90S = new Float64Array(10).fill(0.1);

    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const qSpd = new RollingQuantile(730), qMSpd = new RollingQuantile(730);

    const mk = () => ({
        n: 0, w: 0, kSum: 0, st: 0, pay: 0, expPay: 0, varPay: 0,
        curL: 0, maxL: 0, eq: 0, pk: 0, dd: 0,
        topPays: detailed ? [] : null,
        byM: detailed ? new Map() : null,
        byQ: detailed ? new Map() : null,
        byY: detailed ? new Map() : null,
        eras: detailed ? { '07-11':{st:0,pay:0}, '12-19':{st:0,pay:0}, '20-25':{st:0,pay:0}, '2026':{st:0,pay:0} } : null
    });
    const M = Object.fromEntries(IDS.map(id => [id, mk()]));
    const qGrid = [0.0, 0.25, 0.35, 0.45, 0.50, 0.55, 0.65, 0.75];
    const platFB = detailed ? Object.fromEntries(qGrid.map(q => [q, mk()])) : null;
    const platCS = detailed ? Object.fromEntries(qGrid.map(q => [q, mk()])) : null;

    const recW = (m, dStr, list, actX) => {
        if (!list.length || list.length > 81) return;
        let st = 0, pay = 0, sq = 0, hit = false;
        for (let j = 0; j < list.length; j++) {
            const [num, w] = list[j];
            if (w <= 0) continue;
            st += w; sq += w * w;
            if (num === actX) { pay = 84 * w; hit = true; }
        }
        if (st <= 0) return;
        m.n++; m.kSum += list.length; m.st += st; m.pay += pay;
        const mu = 0.84 * st;
        m.expPay += mu;
        m.varPay += Math.max(0, (84 * 84 * sq) / 100 - mu * mu);
        if (hit) { m.w++; m.curL = 0; }
        else { m.curL++; if (m.curL > m.maxL) m.maxL = m.curL; }
        const net = pay - st;
        m.eq += net; if (m.eq > m.pk) m.pk = m.eq; if (m.pk - m.eq > m.dd) m.dd = m.pk - m.eq;

        if (detailed && m.byY) {
            if (pay > 0) m.topPays.push(pay);
            const ym = dStr.slice(0, 7), yr = dStr.slice(0, 4);
            const qk = `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`;
            const bump = (mp, k) => { let o = mp.get(k); if (!o) { o = { n:0, st:0, pay:0 }; mp.set(k, o); } o.n++; o.st += st; o.pay += pay; };
            bump(m.byM, ym); bump(m.byQ, qk); bump(m.byY, yr);
            const ek = yr <= '2011' ? '07-11' : yr <= '2019' ? '12-19' : yr <= '2025' ? '20-25' : '2026';
            m.eras[ek].st += st; m.eras[ek].pay += pay;
        }
    };

    const BUDGET = 10.0;
    const asFlat = (arr) => arr.map(n => [n, 1.0]);
    const asFBCap = (arr, B = BUDGET, capPerNum = 3.5) => {
        if (!arr.length) return [];
        const w = Math.min(capPerNum, B / arr.length);
        return arr.map(n => [n, w]);
    };
    const asCSCap = (coreArr, unionArr, coreShare = 0.70, B = BUDGET, capPerNum = 3.5) => {
        const coreSet = new Set(coreArr);
        const satOnly = unionArr.filter(n => !coreSet.has(n));
        if (!coreArr.length && !satOnly.length) return [];
        if (!coreArr.length) return asFBCap(satOnly, B, capPerNum);
        if (!satOnly.length) return asFBCap(coreArr, B, capPerNum);
        const cW = Math.min(capPerNum, (B * coreShare) / coreArr.length);
        const sW = Math.min(capPerNum, (B * (1 - coreShare)) / satOnly.length);
        return [...coreArr.map(n => [n, cW]), ...satOnly.map(n => [n, sW])];
    };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i];
        const x = sp[i], h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10;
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
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);

            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const hotT7 = new Float64Array(10), hotTM = new Float64Array(10);
            const hotS7 = new Float64Array(10), hotSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d]; gapT[d] = i - lastT[d];
                hotT7[d] = ema7T[d] - ema60T[d];
                hotTM[d] = 0.30 * (ema5T[d] - ema30T[d]) + 0.35 * (ema7T[d] - ema60T[d]) + 0.35 * (ema10T[d] - ema90T[d]);
                hotS7[d] = ema7S[d] - ema60S[d];
                hotSM[d] = 0.30 * (ema5S[d] - ema30S[d]) + 0.35 * (ema7S[d] - ema60S[d]) + 0.35 * (ema10S[d] - ema90S[d]);
            }
            const zChH = zNorm10(chH), zChT = zNorm10(chT);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
            const zHotT7 = zNorm10(hotT7), zHotTM = zNorm10(hotTM);
            const zHotS7 = zNorm10(hotS7), zHotSM = zNorm10(hotSM);

            const asymH = new Float64Array(10), asymT7 = new Float64Array(10), asymTM = new Float64Array(10);
            const keepS7 = new Float64Array(10), keepSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymT7[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT7[d] + 0.20 * zGapT[d];
                asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                keepS7[d] = -zHotS7[d]; keepSM[d] = -zHotSM[d];
            }
            const rAH = rankAsc10(asymH), rAT7 = rankAsc10(asymT7), rATM = rankAsc10(asymTM);
            const rS7 = rankAsc10(keepS7), rSM = rankAsc10(keepSM);

            const kmH = (asymH[rAH[7]] + asymH[rAH[8]] + asymH[rAH[9]]) / 3 - asymH[rAH[6]];
            const kmT7 = (asymT7[rAT7[7]] + asymT7[rAT7[8]] + asymT7[rAT7[9]]) / 3 - asymT7[rAT7[6]];
            const kmTM = (asymTM[rATM[7]] + asymTM[rATM[8]] + asymTM[rATM[9]]) / 3 - asymTM[rATM[6]];
            const sh3 = (hotS7[rS7[0]] + hotS7[rS7[1]] + hotS7[rS7[2]]) / 3;
            const shm3 = (hotSM[rSM[0]] + hotSM[rSM[1]] + hotSM[rSM[2]]) / 3;
            const spd7 = kmH + kmT7 + sh3 * 8;
            const spdM = kmH + kmTM + shm3 * 10;

            const thSpd50 = qSpd.q(0.50);
            const thM35 = qMSpd.q(0.35), thM50 = qMSpd.q(0.50), thM75 = qMSpd.q(0.75);

            const buildHard = (eH, eT, eS, rT, rS, pruneB20 = false) => {
                const eh = new Set(rAH.slice(0, eH)), et = new Set(rT.slice(0, eT)), es = new Set(rS.slice(0, eS));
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

            if (spd7 >= thSpd50) {
                recW(M.V4_Flat_784, dStr, asFlat(s784_7), x);
                recW(M.FB50_784_Cap35, dStr, asFBCap(s784_7, 10, 3.5), x);
                recW(M.CS50_7030_Cap35, dStr, asCSCap(s784_7, s773_7, 0.70, 10, 3.5), x);
            }
            if (spdM >= thM50) {
                recW(M.FB50_784M_B20_Uncap, dStr, asFBCap(s784_Mb, 10, 99), x);
                recW(M.FB50_784M_B20_Cap35, dStr, asFBCap(s784_Mb, 10, 3.5), x);
                recW(M.CS50_7030M_Cap35, dStr, asCSCap(s784_M, s773_M, 0.70, 10, 3.5), x);
                recW(M.FB50_773M_Cap35, dStr, asFBCap(s773_M, 10, 3.5), x);
            }
            if (spdM >= thM35) {
                recW(M.FB65_784M_B20_Cap35, dStr, asFBCap(s784_Mb, 10, 3.5), x);
                const B = spdM >= thM75 ? 13.0 : (spdM >= thM50 ? 10.0 : 7.0);
                recW(M.TIER3_773M_Cap35, dStr, asFBCap(s773_M, B, 3.5), x);
                recW(M.TIER3_784M_Cap35, dStr, asFBCap(s784_M, B, 3.5), x);
            }

            if (detailed) {
                for (const q of qGrid) {
                    const pass = q === 0 ? true : (spdM >= qMSpd.q(q));
                    if (pass) {
                        recW(platFB[q], dStr, asFBCap(s784_Mb, 10, 3.5), x);
                        recW(platCS[q], dStr, asCSCap(s784_M, s773_M, 0.70, 10, 3.5), x);
                    }
                }
            }

            qSpd.push(spd7); qMSpd.push(spdM);
        }

        updatePitTracker(pitLin, ongoing, pad2(x), i >= 1 ? dates[i - 1] : '');
        if (i >= 2) {
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            o3H[preH * 10 + h]++; o3HTot[preH]++;
            o3T[preT * 10 + t]++; o3TTot[preT]++;
        }
        lastH[h] = i; lastT[t] = i;
        for (let d = 0; d < 10; d++) {
            const it = d === t ? 1 : 0, is = d === s ? 1 : 0;
            ema5T[d] = (1 - a5) * ema5T[d] + a5 * it; ema30T[d] = (1 - a30) * ema30T[d] + a30 * it;
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * it; ema60T[d] = (1 - a60) * ema60T[d] + a60 * it;
            ema10T[d] = (1 - a10) * ema10T[d] + a10 * it; ema90T[d] = (1 - a90) * ema90T[d] + a90 * it;
            ema5S[d] = (1 - a5) * ema5S[d] + a5 * is; ema30S[d] = (1 - a30) * ema30S[d] + a30 * is;
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * is; ema60S[d] = (1 - a60) * ema60S[d] + a60 * is;
            ema10S[d] = (1 - a10) * ema10S[d] + a10 * is; ema90S[d] = (1 - a90) * ema90S[d] + a90 * is;
        }
    }

    const fin = (m) => {
        const zPay = m.varPay > 0 ? (m.pay - m.expPay) / Math.sqrt(m.varPay) : 0;
        const prof = m.pay - m.st;
        const roi = m.st > 0 ? (prof / m.st) * 100 : 0;
        let trimRoi = roi;
        if (detailed && m.topPays) {
            const sorted = [...m.topPays].sort((a, b) => b - a);
            const drop3 = (sorted[0] || 0) + (sorted[1] || 0) + (sorted[2] || 0);
            trimRoi = m.st > 0 ? ((m.pay - drop3 - m.st) / m.st) * 100 : 0;
        }
        return { ...m, zPay, pPay: pFromZ(zPay), prof, roi, trimRoi, avgK: m.n ? m.kSum / m.n : 0, calmar: m.dd > 0 ? (prof / 20) / m.dd : 0 };
    };
    const out = Object.fromEntries(IDS.map(id => [id, fin(M[id])]));
    if (detailed) {
        out._platFB = Object.fromEntries(qGrid.map(q => [q, fin(platFB[q])]));
        out._platCS = Object.fromEntries(qGrid.map(q => [q, fin(platCS[q])]));
    }
    return out;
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

    const real = runEval(sp, dates, startIdx, true);

    console.log('=== CỔNG 1 & 3: THỰC TẾ 20 NĂM (CÓ TRẦN 3.5M/SỐ & TRIMMED ROI CẮT 3 NGÀY LỚN NHẤT) ===');
    for (const id of IDS) {
        const v = real[id];
        const yVals = [...v.byY.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const mVals = [...v.byM.entries()], qVals = [...v.byQ.entries()];
        const posY = yVals.filter(([, x]) => x.pay > x.st).length;
        const pos2026 = yVals.filter(([y, x]) => y >= '2020' && x.pay > x.st).length;
        const pctM = (mVals.filter(([, x]) => x.pay > x.st).length / mVals.length) * 100;
        const pctQ = (qVals.filter(([, x]) => x.pay > x.st).length / qVals.length) * 100;
        const eras = ['07-11', '12-19', '20-25', '2026'].map(ek => {
            const e = v.eras[ek]; return `${ek}:${fmtS(e.st > 0 ? ((e.pay - e.st) / e.st) * 100 : 0, 1)}%`;
        }).join(' ');
        console.log(`  ${id.padEnd(20)} | n=${String(v.n).padStart(4)} K=${v.avgK.toFixed(1)} | ROI=${fmtS(v.roi,2)}% (Trim3=${fmtS(v.trimRoi,1)}%) | zP=${fmtS(v.zPay,2)} | Th=${pctM.toFixed(0)}% Q=${pctQ.toFixed(0)}% N=${posY}/20(${pos2026}/7) | ML=${String(v.maxL).padStart(3)} DD=${Math.round(v.dd)}M Cal=${v.calmar.toFixed(3)} | ${eras}`);
    }

    const PERMS = 80, NULLS = 40;
    const pZ = Object.fromEntries(IDS.map(id => [id, []]));
    const pR = Object.fromEntries(IDS.map(id => [id, []]));
    const nZ = Object.fromEntries(IDS.map(id => [id, []]));
    const rngP = mulberry32(2026120784);
    for (let r = 0; r < PERMS; r++) {
        const sh = shuffleInt32(sp, rngP);
        const o = runEval(sh, dates, startIdx, false);
        for (const id of IDS) { pZ[id].push(o[id].zPay); pR[id].push(o[id].roi); }
    }
    const rngN = mulberry32(77889984);
    const syn = new Int32Array(N);
    for (let r = 0; r < NULLS; r++) {
        for (let i = 0; i < N; i++) syn[i] = Math.floor(rngN() * 100);
        const o = runEval(syn, dates, startIdx, false);
        for (const id of IDS) nZ[id].push(o[id].zPay);
    }

    const stArr = (arr, rv) => {
        const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
        const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
        const ge = arr.filter(v => v >= rv).length;
        return { mean, sd, ge, p: (ge + 1) / (arr.length + 1) };
    };

    console.log(`\n=== CỔNG 2: HOÁN VỊ THỜI GIAN (${PERMS} VÒNG XSMB XÁO NGÀY) & MÔ PHỎNG i.i.d. (${NULLS} VÒNG) ===`);
    console.log('  Chiến lược           | Thực zP | Thực 1:84 | Hoán vị zP (mean±sd) | Vượt HV (p_HV) | HV 1:84 | i.i.d. zP (mean±sd)');
    for (const id of IDS) {
        const rz = real[id].zPay, rr = real[id].roi;
        const pz = stArr(pZ[id], rz), pr = stArr(pR[id], rr), nz = stArr(nZ[id], rz);
        console.log(`  ${id.padEnd(20)} | ${fmtS(rz,2).padStart(7)} | ${fmtS(rr,1).padStart(8)}% | ${fmtS(pz.mean,2).padStart(7)} ± ${pz.sd.toFixed(2).padEnd(9)} | ${String(PERMS - pz.ge).padStart(2)}/${PERMS} (${pz.p.toFixed(4)}) | ${fmtS(pr.mean,1).padStart(6)}% | ${fmtS(nz.mean,2).padStart(7)} ± ${nz.sd.toFixed(2)}`);
    }

    console.log('\n=== CỔNG 4: VÙNG BỀN NGƯỠNG LỌC (q = 0% -> 75% BỎ QUA · TRẦN 3.5M/SỐ) ===');
    console.log('  q Bỏ qua | ĐaKhung 7Đ+8T+4SM+B20 Cố Định 10M (n, zP, ROI, Cal) | ĐaKhung Lõi–Lót 70/30 Cố Định 10M (n, zP, ROI, Cal)');
    for (const q of [0.0, 0.25, 0.35, 0.45, 0.50, 0.55, 0.65, 0.75]) {
        const f = (v) => `n=${String(v.n).padStart(4)} zP=${fmtS(v.zPay,2).padStart(5)} ROI=${fmtS(v.roi,1).padStart(6)}% Cal=${v.calmar.toFixed(3)}`;
        console.log(`  ${(q * 100).toFixed(0).padStart(3)}% bỏ  | ${f(real._platFB[q]).padEnd(47)} | ${f(real._platCS[q])}`);
    }

    console.log('\n=== CỔNG 5: CHI TIẾT TỪNG NĂM 2007 -> 2026 (CHỈ TÍNH 1 ĂN 84 · NGÂN SÁCH CỐ ĐỊNH 10M/NGÀY, TRẦN 3.5M/SỐ) ===');
    const years = [...real.FB50_784M_B20_Cap35.byY.keys()].sort();
    console.log('  Năm  | FB50_784M_B20_Cap35      | FB65_784M_B20_Cap35      | CS50_7030M_Cap35 (Lõi70/Lót30) | FB50_773M_Cap35');
    for (const yr of years) {
        const fy = (id) => {
            const y = real[id].byY.get(yr);
            if (!y) return '   0k      0M     0.0%';
            const prof = y.pay - y.st, roi = (prof / y.st) * 100;
            return `${String(y.n).padStart(4)}k ${fmtS(prof, 0).padStart(6)}M ${fmtS(roi, 1).padStart(7)}%`;
        };
        console.log(`  ${yr} | ${fy('FB50_784M_B20_Cap35').padEnd(24)} | ${fy('FB65_784M_B20_Cap35').padEnd(24)} | ${fy('CS50_7030M_Cap35').padEnd(30)} | ${fy('FB50_773M_Cap35')}`);
    }

    console.log(`\nHoàn tất kiểm toán 5 cổng trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
