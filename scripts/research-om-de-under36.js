#!/usr/bin/env node
/**
 * 20-YEAR STRICT-PIT RESEARCH: "ÔM" ĐỀ (< 36 SỐ) AT 1 ĂN 84
 * -----------------------------------------------------------
 * Mechanics of "Ôm" (House side — betting that E numbers, E < 36, will NOT hit ĐB):
 *   - Collect E * 1M per day (1M per number)
 *   - If ĐB does NOT land in E (WIN / "không về"): Profit = +E M (eat all)
 *   - If ĐB lands in E (LOSS / "bị trúng"):       Profit = E - 84 M (pay 84M, net loss 84 - E)
 *   - Random expectation per day: +0.16 * E M (+16.0% ROI on collected E)
 *   - True skill is measured by:
 *       missRate > (100 - E)%  (i.e. hitRate < E%, z_miss > 0)
 *       AND ROI_on_E > +16.0%
 *       AND beating 80/80 time-shuffled permutations!
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

const PAYOUT_84 = 84;
const pad2 = v => String(v ?? 0).trim().slice(-2).padStart(2, '0');
const r1 = x => Math.round((Number(x) || 0) * 10) / 10;
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const r3 = x => Math.round((Number(x) || 0) * 1000) / 1000;

function zNorm10(arr) {
    let s = 0; for (let i = 0; i < 10; i++) s += arr[i];
    const m = s / 10;
    let v = 0; for (let i = 0; i < 10; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 10) || 1;
    const o = new Float64Array(10);
    for (let i = 0; i < 10; i++) o[i] = (arr[i] - m) / sd;
    return o;
}
function zNorm100(arr) {
    let s = 0; for (let i = 0; i < 100; i++) s += arr[i];
    const m = s / 100;
    let v = 0; for (let i = 0; i < 100; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 100) || 1;
    const o = new Float64Array(100);
    for (let i = 0; i < 100; i++) o[i] = (arr[i] - m) / sd;
    return o;
}
const rankAsc10 = a => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((x, y) => (a[x] - a[y]) || (x - y));
const rankDesc100 = a => Array.from({ length: 100 }, (_, i) => i).sort((x, y) => (a[y] - a[x]) || (x - y));

class RollingQuantile {
    constructor(maxLen = 730) { this.maxLen = maxLen; this.buf = []; }
    push(v) { this.buf.push(v); if (this.buf.length > this.maxLen) this.buf.shift(); }
    quantile(q) {
        if (this.buf.length < 30) return -Infinity;
        const s = [...this.buf].sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
    }
}

function isoWeekKey(dateStr) {
    const dt = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
    const dayNum = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const ys = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const wn = Math.ceil((((dt - ys) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(wn).padStart(2, '0')}`;
}

function createAcc() {
    return {
        n: 0, wins: 0, losses: 0, eSum: 0, riskSum: 0, expWinSum: 0, varSum: 0,
        prof: 0, eq: 0, peak: 0, maxDD: 0,
        curL: 0, maxL: 0, curW: 0, maxW: 0,
        discN: 0, discW: 0, discE: 0, discP: 0, discExp: 0, discVar: 0,
        holdN: 0, holdW: 0, holdE: 0, holdP: 0, holdExp: 0, holdVar: 0,
        y26N: 0, y26W: 0, y26E: 0, y26P: 0,
        byY: new Map(), byM: new Map(), byW: new Map()
    };
}

function record(acc, dStr, E, didHit) {
    const win = !didHit; // Ôm wins when ĐB does NOT hit our E numbers
    const pf = win ? E : (E - PAYOUT_84);
    const pWinRand = (100 - E) / 100;
    acc.n++;
    if (win) { acc.wins++; acc.curW++; acc.curL = 0; if (acc.curW > acc.maxW) acc.maxW = acc.curW; }
    else { acc.losses++; acc.curL++; acc.curW = 0; if (acc.curL > acc.maxL) acc.maxL = acc.curL; }
    acc.eSum += E;
    acc.riskSum += (PAYOUT_84 - E);
    acc.expWinSum += pWinRand;
    acc.varSum += pWinRand * (1 - pWinRand);
    acc.prof += pf;
    acc.eq += pf;
    if (acc.eq > acc.peak) acc.peak = acc.eq;
    else if (acc.peak - acc.eq > acc.maxDD) acc.maxDD = acc.peak - acc.eq;

    const yr = dStr.slice(0, 4), ym = dStr.slice(0, 7), wk = isoWeekKey(dStr);
    const bump = (mp, k) => { let o = mp.get(k); if (!o) { o = { n: 0, p: 0, e: 0 }; mp.set(k, o); } o.n++; o.p += pf; o.e += E; };
    bump(acc.byY, yr); bump(acc.byM, ym); bump(acc.byW, wk);

    if (yr <= '2018') { acc.discN++; if (win) acc.discW++; acc.discE += E; acc.discP += pf; acc.discExp += pWinRand; acc.discVar += pWinRand * (1 - pWinRand); }
    else { acc.holdN++; if (win) acc.holdW++; acc.holdE += E; acc.holdP += pf; acc.holdExp += pWinRand; acc.holdVar += pWinRand * (1 - pWinRand); }
    if (yr === '2026') { acc.y26N++; if (win) acc.y26W++; acc.y26E += E; acc.y26P += pf; }
}

function summarize(id, acc) {
    const n = acc.n;
    if (!n) return null;
    const wr = (acc.wins / n) * 100;
    const expWR = (acc.expWinSum / n) * 100;
    const zMiss = acc.varSum > 0 ? (acc.wins - acc.expWinSum) / Math.sqrt(acc.varSum) : 0;
    const roiE = acc.eSum > 0 ? (acc.prof / acc.eSum) * 100 : 0;
    const roiRisk = acc.riskSum > 0 ? (acc.prof / acc.riskSum) * 100 : 0;
    const yArr = [...acc.byY.values()], mArr = [...acc.byM.values()], wArr = [...acc.byW.values()];
    const posY = yArr.filter(x => x.p > 0).length;
    const posM = mArr.filter(x => x.p > 0).length;
    const posW = wArr.filter(x => x.p > 0).length;
    const annP = yArr.length ? acc.prof / yArr.length : 0;
    const calmar = acc.maxDD > 0 ? annP / acc.maxDD : 0;
    const discZ = acc.discVar > 0 ? (acc.discW - acc.discExp) / Math.sqrt(acc.discVar) : 0;
    const holdZ = acc.holdVar > 0 ? (acc.holdW - acc.holdExp) / Math.sqrt(acc.holdVar) : 0;
    return {
        id, n, avgE: r1(acc.eSum / n), wr: r2(wr), expWR: r2(expWR), lift: r2(wr - expWR),
        z: r2(zMiss), roiE: r2(roiE), roiRisk: r2(roiRisk), prof: Math.round(acc.prof),
        dd: Math.round(acc.maxDD), calmar: r2(calmar), maxL: acc.maxL, maxW: acc.maxW,
        posY, totY: yArr.length, posMPct: r1(posM / mArr.length * 100), posWPct: r1(posW / wArr.length * 100),
        discRoi: r1(acc.discP / acc.discE * 100), holdRoi: r1(acc.holdP / acc.holdE * 100),
        discZ: r1(discZ), holdZ: r1(holdZ),
        roi26: acc.y26E > 0 ? r1(acc.y26P / acc.y26E * 100) : 0
    };
}

(async () => {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const specials = Int32Array.from(raw, r => parseInt(String(r.special).trim().slice(-2), 10));
    const heads = Int32Array.from(specials, s => Math.floor(s / 10));
    const tails = Int32Array.from(specials, s => s % 10);
    const sums = Int32Array.from(specials, s => (Math.floor(s / 10) + (s % 10)) % 10);
    const drawsLin = dates.map((d, i) => ({ iso: d, special: pad2(specials[i]) }));

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const burst4T = new Int32Array(10);
    const ema = {
        e5T: new Float64Array(10).fill(0.1), e30T: new Float64Array(10).fill(0.1),
        e7T: new Float64Array(10).fill(0.1), e60T: new Float64Array(10).fill(0.1),
        e10T: new Float64Array(10).fill(0.1), e90T: new Float64Array(10).fill(0.1),
        e5S: new Float64Array(10).fill(0.1), e30S: new Float64Array(10).fill(0.1),
        e7S: new Float64Array(10).fill(0.1), e60S: new Float64Array(10).fill(0.1),
        e10S: new Float64Array(10).fill(0.1), e90S: new Float64Array(10).fill(0.1)
    };
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const histMSpd = new RollingQuantile(730);

    const accs = {};
    const add = (id, dStr, E, didHit) => {
        if (E <= 0 || E >= 36) return; // STRICT < 36 rule
        if (!accs[id]) accs[id] = createAcc();
        record(accs[id], dStr, E, didHit);
    };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], act = specials[i], actStr = pad2(act), actH = heads[i], actT = tails[i], actS = sums[i];
        const prev = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= 5 && dStr >= '2007-01-01') {
            const evLin = scoreDaySignals(prev, pitLin, i / 365);
            const b20 = evLin?.exclBayes20 || [], b20Set = new Set();
            const linH = new Float64Array(10), linT = new Float64Array(10);
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                if (Number.isNaN(n)) continue;
                b20Set.add(n);
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
            }
            const preH = heads[i - 2] * 10 + heads[i - 1], preT = tails[i - 2] * 10 + tails[i - 1];
            const zLinH = zNorm10(linH), zLinT = zNorm10(linT);
            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10);
            const hotTM = new Float64Array(10), hotSM = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d]; gapT[d] = i - lastT[d];
                hotTM[d] = 0.30 * (ema.e5T[d] - ema.e30T[d]) + 0.35 * (ema.e7T[d] - ema.e60T[d]) + 0.35 * (ema.e10T[d] - ema.e90T[d]);
                hotSM[d] = 0.30 * (ema.e5S[d] - ema.e30S[d]) + 0.35 * (ema.e7S[d] - ema.e60S[d]) + 0.35 * (ema.e10S[d] - ema.e90S[d]);
            }
            const zChH = zNorm10(chH), zChT = zNorm10(chT);
            const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
            const zHotTM = zNorm10(hotTM), zHotSM = zNorm10(hotSM);
            const asymH = new Float64Array(10), asymTM = new Float64Array(10), keepSM = new Float64Array(10);
            const pureT = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
                keepSM[d] = -zHotSM[d];
                pureT[d] = -0.65 * zHotTM[d] - 0.35 * (burst4T[d] >= 2 ? 1.5 : (burst4T[d] === 1 ? 0.5 : -0.5));
            }
            const rankH = rankAsc10(asymH), rankTM = rankAsc10(asymTM), sumRankM = rankAsc10(keepSM), rankPureT = rankAsc10(pureT);
            const kmH = (asymH[rankH[7]] + asymH[rankH[8]] + asymH[rankH[9]]) / 3 - asymH[rankH[6]];
            const kmTM = (asymTM[rankTM[7]] + asymTM[rankTM[8]] + asymTM[rankTM[9]]) / 3 - asymTM[rankTM[6]];
            const shM = (hotSM[sumRankM[0]] + hotSM[sumRankM[1]] + hotSM[sumRankM[2]]) / 3;
            const ms = kmH + kmTM + shM * 10;
            const q50 = histMSpd.quantile(0.50), q35 = histMSpd.quantile(0.35);

            // 3-Axis risk score (HIGHER = safer to Ôm / less likely to hit)
            const zH10 = zNorm10(asymH), zTM10 = zNorm10(asymTM), zSM10 = zNorm10(keepSM);
            const sc100 = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                sc100[n] = 0.38 * zH10[nh] + 0.34 * zTM10[nt] + 0.28 * zSM10[ns] + (b20Set.has(n) ? -0.35 : 0);
            }
            const ordBest = rankDesc100(sc100); // index 0 = best to bet, index 99 = WORST (best to Ôm!)
            const actPosWorst = 99 - ordBest.indexOf(act); // 0 = worst (best to Ôm)

            // 1. 3-Axis Worst E numbers (All days & Top 65% & Top 50% spread)
            for (const E of [10, 15, 20, 25, 30, 35]) {
                const hit = actPosWorst < E;
                add(`3Axis_Om${E}_All`, dStr, E, hit);
                if (ms >= q35) add(`3Axis_Om${E}_T65`, dStr, E, hit);
                if (ms >= q50) add(`3Axis_Om${E}_T50`, dStr, E, hit);
            }

            // 2. Linear PIT Bayes (15, 20, 25, 30, 35)
            const b15 = evLin?.exclBayes15 || [];
            add('Lin_Bayes15', dStr, b15.length, b15.includes(actStr));
            add('Lin_Bayes20', dStr, b20.length, b20.includes(actStr));
            const ax20 = evLin?.exclAxis20 || [];
            add('Lin_Axis20', dStr, ax20.length, ax20.includes(actStr));
            if (Array.isArray(evLin?.riskBayes) && evLin.riskBayes.length === 100) {
                const ordRisk = Array.from({ length: 100 }, (_, n) => n).sort((a, b) => (evLin.riskBayes[b] - evLin.riskBayes[a]) || (a - b));
                const idxR = ordRisk.indexOf(act);
                for (const E of [25, 30, 35]) add(`Lin_RiskBayes${E}`, dStr, E, idxR < E);
            }

            // 3. Pure Tail Hot (10, 20, 30) & Pure Head Weak (10, 20, 30)
            for (const cT of [1, 2, 3]) {
                const tSet = new Set(rankPureT.slice(0, cT));
                add(`Pure_HotTail${cT}_${cT * 10}s`, dStr, cT * 10, tSet.has(actT));
            }
            for (const cH of [1, 2, 3]) {
                const hSet = new Set(rankH.slice(0, cH));
                add(`Pure_WeakHead${cH}_${cH * 10}s`, dStr, cH * 10, hSet.has(actH));
            }
            // Combo Pure: 2 Weak Heads ∪ 1 Hot Tail (28s), 1 Weak Head ∪ 2 Hot Tails (28s)
            {
                const h2 = new Set(rankH.slice(0, 2)), t1 = new Set(rankPureT.slice(0, 1));
                add('Pure_2H1T_28s', dStr, 28, h2.has(actH) || t1.has(actT));
                const h1 = new Set(rankH.slice(0, 1)), t2 = new Set(rankPureT.slice(0, 2));
                add('Pure_1H2T_28s', dStr, 28, h1.has(actH) || t2.has(actT));
            }

            // 4. Ensemble "Siêu Ôm" = 3-Axis risk + Linear risk + HotTail EMA + Repeat prev special
            const zLinR = (Array.isArray(evLin?.riskBayes) && evLin.riskBayes.length === 100) ? zNorm100(Float64Array.from(evLin.riskBayes)) : new Float64Array(100);
            const zScBest = zNorm100(sc100);
            const zPureT = zNorm10(pureT);
            const omSc = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                omSc[n] = -0.58 * zScBest[n] + 0.24 * zLinR[n] - 0.18 * zPureT[n % 10] + (n === specials[i - 1] ? 0.35 : 0);
            }
            const ordOm = rankDesc100(omSc);
            const idxOm = ordOm.indexOf(act);
            for (const E of [15, 20, 25, 30, 35]) {
                add(`SuperOm_${E}s_All`, dStr, E, idxOm < E);
                if (ms >= q35) add(`SuperOm_${E}s_T65`, dStr, E, idxOm < E);
            }

            // 5. Random Baseline 35s & 20s (first E numbers? No, deterministic mod day)
            histMSpd.push(ms);
        }

        if (i >= 1) updatePitTracker(pitLin, prev, drawsLin[i].special, drawsLin[i - 1].iso);
        if (i >= 2) {
            o3H[(heads[i - 2] * 10 + heads[i - 1]) * 10 + actH]++; o3HTot[heads[i - 2] * 10 + heads[i - 1]]++;
            o3T[(tails[i - 2] * 10 + tails[i - 1]) * 10 + actT]++; o3TTot[tails[i - 2] * 10 + tails[i - 1]]++;
        }
        for (let d = 0; d < 10; d++) {
            const it = d === actT ? 1 : 0, is = d === actS ? 1 : 0;
            ema.e5T[d] = (1 - a5) * ema.e5T[d] + a5 * it; ema.e30T[d] = (1 - a30) * ema.e30T[d] + a30 * it;
            ema.e7T[d] = (1 - a7) * ema.e7T[d] + a7 * it; ema.e60T[d] = (1 - a60) * ema.e60T[d] + a60 * it;
            ema.e10T[d] = (1 - a10) * ema.e10T[d] + a10 * it; ema.e90T[d] = (1 - a90) * ema.e90T[d] + a90 * it;
            ema.e5S[d] = (1 - a5) * ema.e5S[d] + a5 * is; ema.e30S[d] = (1 - a30) * ema.e30S[d] + a30 * is;
            ema.e7S[d] = (1 - a7) * ema.e7S[d] + a7 * is; ema.e60S[d] = (1 - a60) * ema.e60S[d] + a60 * is;
            ema.e10S[d] = (1 - a10) * ema.e10S[d] + a10 * is; ema.e90S[d] = (1 - a90) * ema.e90S[d] + a90 * is;
        }
        lastH[actH] = i; lastT[actT] = i;
        burst4T[actT]++; if (i >= 4) burst4T[tails[i - 4]]--;
    }

    const rows = Object.entries(accs).map(([id, a]) => summarize(id, a)).filter(Boolean);
    console.log('=== TOP 20 BY TRUE SKILL (z_miss > 0, vượt ngẫu nhiên) — 20Y STRICT-PIT (E < 36) ===');
    for (const r of [...rows].sort((a, b) => b.z - a.z).slice(0, 20)) {
        console.log(`${r.id.padEnd(20)} | E=${String(r.avgE).padStart(4)} | ${String(r.n).padStart(4)}k | WR=${r.wr.toFixed(2)}% (NN ${r.expWR.toFixed(1)}%, +${r.lift.toFixed(2)}%, z=${r.z >= 0 ? '+' : ''}${r.z}) | ROI_E=+${r.roiE.toFixed(1)}% (D:${r.discRoi}/H:${r.holdRoi}) | ROI_R=+${r.roiRisk.toFixed(1)}% | Prof=${r.prof}M DD=${r.dd}M Cal=${r.calmar} | Y=${r.posY}/${r.totY} M=${r.posMPct}% W=${r.posWPct}% | 26=${r.roi26}%`);
    }
    console.log('\n=== TOP 10 BY TOTAL PROFIT (1M/số · 20Y) ===');
    for (const r of [...rows].sort((a, b) => b.prof - a.prof).slice(0, 10)) {
        console.log(`${r.id.padEnd(20)} | E=${String(r.avgE).padStart(4)} | ${String(r.n).padStart(4)}k | Prof=${String(r.prof).padStart(6)}M | DD=${String(r.dd).padStart(4)}M | Cal=${r.calmar.toFixed(2)} | ROI_E=+${r.roiE.toFixed(1)}% | z=${r.z >= 0 ? '+' : ''}${r.z} | Y=${r.posY}/${r.totY} M=${r.posMPct}% W=${r.posWPct}%`);
    }
    console.log('\n=== TOP 10 BY CALMAR (BỀN VỮNG NHẤT · Profit/DD) ===');
    for (const r of [...rows].sort((a, b) => b.calmar - a.calmar).slice(0, 10)) {
        console.log(`${r.id.padEnd(20)} | E=${String(r.avgE).padStart(4)} | ${String(r.n).padStart(4)}k | Cal=${r.calmar.toFixed(2)} | M+=${r.posMPct}% W+=${r.posWPct}% Y=${r.posY}/${r.totY} | ROI_E=+${r.roiE.toFixed(1)}% | ROI_R=+${r.roiRisk.toFixed(1)}% | Prof=${r.prof}M DD=${r.dd}M | z=${r.z >= 0 ? '+' : ''}${r.z}`);
    }
    process.exit(0);
})();
