#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU VÒNG 2:
 * 1) Kiểm định hiện tượng Lô rơi (D-1 -> D) theo từng năm 2006–2026 (giải mã vì sao 2012–2019 khác 2020–2026).
 * 2) Kiểm định các tổ hợp Liên Quân Đa AI (5AI + 4 Modern AI + Positional Bridge) + Veto Đáy Modern AI
 *    + Bộ lọc Non-Drop Thích Ứng Strict-PIT (tự nhận diện chế độ Lô rơi trong 180 kỳ <= D-1).
 * 3) Xuất báo cáo xác nhận chuẩn vào data/lo_monthly_champion_validation.json.
 */

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');

const LIVE_START = '2026-08-28';

function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }
function mirrorOf(x) { return (x % 10) * 10 + Math.floor(x / 10); }
function bongDuongOf(x) { return ((Math.floor(x / 10) + 5) % 10) * 10 + (((x % 10) + 5) % 10); }

function zNorm100(arr) {
    let sum = 0;
    for (let i = 0; i < 100; i++) sum += arr[i];
    const mean = sum / 100;
    let v = 0;
    for (let i = 0; i < 100; i++) v += (arr[i] - mean) ** 2;
    const sd = Math.sqrt(v / 100) || 1;
    const out = new Float64Array(100);
    for (let i = 0; i < 100; i++) out[i] = (arr[i] - mean) / sd;
    return out;
}

function topKIndices(scores, k) {
    const idx = Array.from({ length: 100 }, (_, i) => i);
    idx.sort((a, b) => (scores[b] - scores[a]) || (a - b));
    return idx.slice(0, k);
}

class FtrlProximal {
    constructor(dim, alpha = 0.06, beta = 1.0, l1 = 0.05, l2 = 3.0) {
        this.dim = dim; this.alpha = alpha; this.beta = beta; this.l1 = l1; this.l2 = l2;
        this.z = new Float64Array(dim); this.n = new Float64Array(dim); this.w = new Float64Array(dim);
    }
    computeWeights() {
        for (let i = 0; i < this.dim; i++) {
            const zi = this.z[i];
            if (Math.abs(zi) <= this.l1) this.w[i] = 0;
            else this.w[i] = -(zi - (zi < 0 ? -1 : 1) * this.l1) / ((this.beta + Math.sqrt(this.n[i])) / this.alpha + this.l2);
        }
        return this.w;
    }
    predictProb(feats) {
        let dot = 0;
        for (let i = 0; i < this.dim; i++) dot += this.w[i] * feats[i];
        return 1 / (1 + Math.exp(-Math.max(-15, Math.min(15, dot))));
    }
    update(feats, y, sampleWeight = 1.0) {
        const p = this.predictProb(feats);
        const err = (p - y) * sampleWeight;
        for (let i = 0; i < this.dim; i++) {
            const g = err * feats[i];
            const nNew = this.n[i] + g * g;
            const sigma = (Math.sqrt(nNew) - Math.sqrt(this.n[i])) / this.alpha;
            this.z[i] += g - sigma * this.w[i];
            this.n[i] = nNew;
        }
    }
}

class RollingLoModernState {
    constructor() {
        this.t = 0;
        this.ema3Lo = new Float64Array(100); this.ema7Lo = new Float64Array(100);
        this.ema21Lo = new Float64Array(100); this.ema60Lo = new Float64Array(100); this.ema180Lo = new Float64Array(100);
        this.lastSeenLo = new Int32Array(100).fill(-1);
        this.gapSumLo = new Float64Array(100); this.gapCntLo = new Int32Array(100);
        this.prev1Lo = new Uint8Array(100); this.prev2Lo = new Uint8Array(100); this.prev1LoCnt = new Uint8Array(100);
        this.headEma5Lo = new Float64Array(10); this.tailEma5Lo = new Float64Array(10);
        this.prev1P27 = [];
        this.transLo = new Float64Array(10000); this.margLo = new Float64Array(100); this.totalDecayLo = 0;
        this.hawkesSelfLo = new Float64Array(100); this.hawkesCrossLo = new Float64Array(100);
        this.attnKeys = []; this.attnNextLo = []; this.prevEmbed = null;
    }
    buildDayEmbedding(p27, special) {
        const emb = new Float32Array(36);
        for (let k = 0; k < p27.length; k++) { const x = p27[k]; emb[Math.floor(x / 10)] += 1 / 27; emb[10 + (x % 10)] += 1 / 27; }
        const sh = Math.floor(special / 10), st = special % 10, ss = (sh + st) % 10;
        emb[20 + sh] = 1.0; emb[30] = (sh % 2 === 0) ? 1 : -1; emb[31] = (st % 2 === 0) ? 1 : -1;
        emb[32] = (special >= 50) ? 1 : -1; emb[33] = (sh === st) ? 1 : 0; emb[34] = (ss >= 5) ? 1 : -1; emb[35] = st / 9.0;
        let norm = 0; for (let i = 0; i < 36; i++) norm += emb[i] * emb[i]; norm = Math.sqrt(norm) || 1;
        for (let i = 0; i < 36; i++) emb[i] /= norm;
        return emb;
    }
    getLoFeatureMatrix() {
        const feats = new Array(100); const t = this.t; const p27Prev = this.prev1P27;
        const gnn1 = new Float64Array(100);
        if (p27Prev.length > 0 && this.totalDecayLo > 10) {
            for (const src of p27Prev) {
                const rowOff = src * 100; const mSrc = this.margLo[src] + 1.0;
                for (let dst = 0; dst < 100; dst++) {
                    const joint = this.transLo[rowOff + dst];
                    const exp = (mSrc * (this.margLo[dst] + 1.0)) / (this.totalDecayLo + 10);
                    if (joint > exp) gnn1[dst] += Math.log((joint + 0.1) / (exp + 0.1));
                }
            }
        }
        const zGnn = zNorm100(gnn1);
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), u = n % 10;
            const gap = this.lastSeenLo[n] >= 0 ? (t - this.lastSeenLo[n]) : 15;
            const mu = this.gapCntLo[n] >= 5 ? (this.gapSumLo[n] / this.gapCntLo[n]) : 4.2;
            const hazardPeak = Math.exp(-0.5 * ((gap / Math.max(2.0, mu) - 1.0) / 0.55) ** 2);
            const extremeGan = gap > 14 ? Math.min(3, (gap - 14) / 5) : 0;
            feats[n] = [
                1.0, this.ema3Lo[n] - this.ema21Lo[n], this.ema7Lo[n] - this.ema60Lo[n], this.ema60Lo[n] - this.ema180Lo[n],
                this.prev1Lo[n], this.prev1LoCnt[n] >= 2 ? 1.0 : 0.0, this.prev2Lo[n] && !this.prev1Lo[n] ? 1.0 : 0.0,
                this.prev1Lo[mirrorOf(n)] ? 1.0 : 0.0, this.prev1Lo[bongDuongOf(n)] ? 1.0 : 0.0,
                hazardPeak, extremeGan, this.headEma5Lo[h] - 2.7, this.tailEma5Lo[u] - 2.7, zGnn[n]
            ];
        }
        return feats;
    }
    predictAttention() {
        const loScores = new Float64Array(100); const M = this.attnKeys.length;
        if (!this.prevEmbed || M < 60) return loScores;
        const q = this.prevEmbed; const start = Math.max(0, M - 1200);
        let maxLogit = -1e9; const logits = new Float64Array(M - start);
        for (let i = start; i < M; i++) {
            const k = this.attnKeys[i]; let dot = 0;
            for (let d = 0; d < 36; d++) dot += q[d] * k[d];
            const lg = dot * 6.0 - 0.0012 * (M - i);
            logits[i - start] = lg; if (lg > maxLogit) maxLogit = lg;
        }
        let sumW = 0;
        for (let i = 0; i < logits.length; i++) { const w = Math.exp(logits[i] - maxLogit); logits[i] = w; sumW += w; }
        if (sumW <= 0) return loScores;
        for (let i = start; i < M; i++) {
            const w = logits[i - start] / sumW; const nextLo = this.attnNextLo[i];
            for (let j = 0; j < nextLo.length; j++) loScores[nextLo[j]] += w;
        }
        return zNorm100(loScores);
    }
    predictGnnDiffusion() {
        const loScores = new Float64Array(100); const p27Prev = this.prev1P27;
        if (!p27Prev.length || this.totalDecayLo < 30) return loScores;
        const x0 = new Float64Array(100);
        for (let i = 0; i < 100; i++) { if (this.prev1Lo[i]) x0[i] += 1.0; if (this.prev2Lo[i]) x0[i] += 0.35; }
        const h1 = new Float64Array(100);
        for (let src = 0; src < 100; src++) {
            if (x0[src] <= 0) continue; const off = src * 100; const mS = this.margLo[src] + 1.0;
            for (let dst = 0; dst < 100; dst++) {
                const j = this.transLo[off + dst]; const exp = (mS * (this.margLo[dst] + 1.0)) / (this.totalDecayLo + 10);
                if (j > exp) h1[dst] += x0[src] * Math.log((j + 0.05) / (exp + 0.05));
            }
        }
        let maxH1 = 1e-9; for (let i = 0; i < 100; i++) if (h1[i] > maxH1) maxH1 = h1[i];
        const h2 = new Float64Array(100);
        for (let src = 0; src < 100; src++) {
            const w = h1[src] / maxH1; if (w < 0.2) continue; const off = src * 100; const mS = this.margLo[src] + 1.0;
            for (let dst = 0; dst < 100; dst++) {
                const j = this.transLo[off + dst]; const exp = (mS * (this.margLo[dst] + 1.0)) / (this.totalDecayLo + 10);
                if (j > exp) h2[dst] += w * Math.log((j + 0.05) / (exp + 0.05));
            }
        }
        for (let i = 0; i < 100; i++) loScores[i] = 0.72 * h1[i] + 0.28 * h2[i];
        return zNorm100(loScores);
    }
    predictHawkes() {
        const loScores = new Float64Array(100); const t = this.t;
        for (let n = 0; n < 100; n++) {
            const gap = this.lastSeenLo[n] >= 0 ? (t - this.lastSeenLo[n]) : 10;
            const mu = this.gapCntLo[n] >= 5 ? (this.gapSumLo[n] / this.gapCntLo[n]) : 4.2;
            const renewal = Math.exp(-0.5 * ((gap / Math.max(2, mu) - 1.05) / 0.6) ** 2);
            const ganBrake = gap > 15 ? -0.25 * (gap - 15) : 0;
            const selfFatigue = this.hawkesSelfLo[n] > 2.2 ? -0.5 * (this.hawkesSelfLo[n] - 2.2) : 0.35 * this.hawkesSelfLo[n];
            loScores[n] = 0.55 * renewal + selfFatigue + 0.45 * this.hawkesCrossLo[n] + ganBrake;
        }
        return zNorm100(loScores);
    }
    updateAfterDraw(p27, special) {
        const t = this.t; const unique = [...new Set(p27)]; const counts = new Uint8Array(100);
        for (const x of p27) if (x >= 0 && x < 100) counts[x]++;
        if (this.prevEmbed) { this.attnKeys.push(this.prevEmbed); this.attnNextLo.push(Uint8Array.from(p27)); }
        this.prevEmbed = this.buildDayEmbedding(p27, special);
        const decLo = 0.9965; this.totalDecayLo = this.totalDecayLo * decLo + 1.0;
        for (let i = 0; i < 100; i++) this.margLo[i] *= decLo;
        for (let i = 0; i < 10000; i++) this.transLo[i] *= decLo;
        for (const x of unique) this.margLo[x] += 1.0;
        if (this.prev1P27.length > 0) {
            for (const src of this.prev1P27) { const off = src * 100; for (const dst of unique) this.transLo[off + dst] += 1.0; }
        }
        const a3 = 2 / 4, a7 = 2 / 8, a21 = 2 / 22, a60 = 2 / 61, a180 = 2 / 181;
        for (let n = 0; n < 100; n++) {
            const c = counts[n];
            this.ema3Lo[n] = (1 - a3) * this.ema3Lo[n] + a3 * c; this.ema7Lo[n] = (1 - a7) * this.ema7Lo[n] + a7 * c;
            this.ema21Lo[n] = (1 - a21) * this.ema21Lo[n] + a21 * c; this.ema60Lo[n] = (1 - a60) * this.ema60Lo[n] + a60 * c;
            this.ema180Lo[n] = (1 - a180) * this.ema180Lo[n] + a180 * c;
            this.hawkesSelfLo[n] = this.hawkesSelfLo[n] * 0.65 + c; this.hawkesCrossLo[n] *= 0.60;
            if (c > 0) { if (this.lastSeenLo[n] >= 0) { this.gapSumLo[n] += (t - this.lastSeenLo[n]); this.gapCntLo[n]++; } this.lastSeenLo[n] = t; }
        }
        for (const x of unique) {
            this.hawkesCrossLo[mirrorOf(x)] += 0.6; this.hawkesCrossLo[bongDuongOf(x)] += 0.45;
            if (x > 0) this.hawkesCrossLo[x - 1] += 0.15; if (x < 99) this.hawkesCrossLo[x + 1] += 0.15;
        }
        const headCnt = new Int32Array(10), tailCnt = new Int32Array(10);
        for (const x of p27) { headCnt[Math.floor(x / 10)]++; tailCnt[x % 10]++; }
        for (let d = 0; d < 10; d++) {
            this.headEma5Lo[d] = 0.72 * this.headEma5Lo[d] + 0.28 * headCnt[d];
            this.tailEma5Lo[d] = 0.72 * this.tailEma5Lo[d] + 0.28 * tailCnt[d];
        }
        this.prev2Lo.set(this.prev1Lo); this.prev1Lo.fill(0); this.prev1LoCnt.set(counts);
        for (const x of unique) this.prev1Lo[x] = 1;
        this.prev1P27 = unique; this.t++;
    }
}

function computeBridgeScores(compactDraws, idx) {
    const K = 12;
    if (idx < K) return new Float64Array(100);
    const digits = new Array(K), prizeMasks = new Array(K);
    for (let t = 0; t < K; t++) {
        const p27 = compactDraws[idx - K + t][1];
        const d54 = new Uint8Array(54), mask = new Uint8Array(100);
        for (let j = 0; j < 27 && j < p27.length; j++) {
            const x = p27[j]; d54[j * 2] = Math.floor(x / 10); d54[j * 2 + 1] = x % 10; mask[x] = 1;
        }
        digits[t] = d54; prizeMasks[t] = mask;
    }
    const votes = new Float64Array(100); const lastD = digits[K - 1];
    for (let pA = 0; pA < 54; pA += 2) {
        for (let pB = 1; pB < 54; pB += 2) {
            let hits = 0, streak = 0;
            for (let t = 0; t < K - 1; t++) {
                const a = digits[t][pA], b = digits[t][pB], nm = prizeMasks[t + 1];
                if (nm[a * 10 + b] || nm[b * 10 + a]) { hits++; streak++; } else streak = 0;
            }
            if (hits >= 4) {
                const a = lastD[pA], b = lastD[pB], w = hits + streak * 1.5;
                votes[a * 10 + b] += w; votes[b * 10 + a] += w * 0.8;
            }
        }
    }
    return zNorm100(votes);
}

function evalWeightedLo(date, picksWithMult, p27CountInt) {
    if (!picksWithMult.length) return { date, month: date.slice(0, 7), played: false, stakeK: 0, payoutK: 0, profitK: 0, hits: 0, unitBets: 0, unitHits: 0, numCount: 0 };
    let stakeK = 0, payoutK = 0, hits = 0, unitBets = 0, unitHits = 0;
    for (const [n, m] of picksWithMult) {
        const h = p27CountInt[n] || 0;
        stakeK += Math.round(2200 * m);
        payoutK += Math.round(h * 8000 * m);
        hits += h; unitBets += m; unitHits += h * m;
    }
    return { date, month: date.slice(0, 7), played: true, stakeK, payoutK, profitK: payoutK - stakeK, hits, unitBets, unitHits, numCount: picksWithMult.length };
}

function summarize(rows) {
    const active = rows.filter(r => r.played);
    if (!active.length) return null;
    let stakeK = 0, payoutK = 0, eq = 0, peak = 0, maxDD = 0;
    let curLD = 0, maxLD = 0, winDays = 0, unitBets = 0, unitHits = 0, totalNums = 0;
    const monthMap = new Map();
    for (const r of rows) {
        if (!monthMap.has(r.month)) monthMap.set(r.month, { month: r.month, stakeK: 0, profitK: 0, days: 0, hits: 0 });
        if (!r.played) continue;
        const m = monthMap.get(r.month);
        m.stakeK += r.stakeK; m.profitK += r.profitK; m.days++; m.hits += r.hits;
        stakeK += r.stakeK; payoutK += r.payoutK; unitBets += r.unitBets; unitHits += r.unitHits; totalNums += r.numCount;
        eq += r.profitK;
        if (eq > peak) peak = eq; else if (peak - eq > maxDD) maxDD = peak - eq;
        if (r.profitK > 0) { winDays++; curLD = 0; } else { curLD++; if (curLD > maxLD) maxLD = curLD; }
    }
    const months = [...monthMap.values()].filter(m => m.days > 0).sort((a, b) => a.month.localeCompare(b.month));
    let posM = 0, curLM = 0, maxLM = 0, worstMK = 0, bestMK = -1e12;
    const mRois = [];
    for (const m of months) {
        mRois.push(m.stakeK > 0 ? (m.profitK / m.stakeK) * 100 : 0);
        if (m.profitK > 0) { posM++; curLM = 0; } else { curLM++; if (curLM > maxLM) maxLM = curLM; }
        if (m.profitK < worstMK) worstMK = m.profitK;
        if (m.profitK > bestMK) bestMK = m.profitK;
    }
    const meanMR = mRois.reduce((a, b) => a + b, 0) / mRois.length;
    const sdMR = Math.sqrt(mRois.reduce((a, b) => a + (b - meanMR) ** 2, 0) / mRois.length) || 1;
    const profitK = payoutK - stakeK;
    const zScore = unitBets > 0 ? (unitHits - unitBets * 0.27) / Math.sqrt(unitBets * 0.2673) : 0;
    return {
        days: active.length,
        avgNums: round1(totalNums / active.length),
        avgStakeM: round1((stakeK / active.length) / 1000),
        profitM: round1(profitK / 1000),
        roi: round2(stakeK > 0 ? (profitK / stakeK) * 100 : 0),
        zScore: round2(zScore),
        winDayPct: round1((winDays / active.length) * 100),
        maxDDM: round1(maxDD / 1000),
        calmar: maxDD > 0 ? round2(profitK / maxDD) : (profitK > 0 ? 99 : 0),
        maxLossDays: maxLD,
        totalMonths: months.length,
        posMonths: posM,
        posMonthPct: round1((posM / months.length) * 100),
        maxLossMonths: maxLM,
        worstMonthM: round1(worstMK / 1000),
        bestMonthM: round1(bestMK / 1000),
        monthlySharpe: round2(meanMR / sdMR)
    };
}

async function main() {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();

    // 1. Check raw Lô rơi (prevP27) hit rate by year 2006-2026
    const dropByYear = {};
    for (let i = 1; i < compactDraws.length; i++) {
        const y = String(compactDraws[i][0]).slice(0, 4);
        if (!dropByYear[y]) dropByYear[y] = { bets: 0, hits: 0 };
        const prevSet = [...new Set(compactDraws[i - 1][1])];
        const curCnt = new Uint8Array(100);
        for (const x of compactDraws[i][1]) curCnt[x]++;
        for (const x of prevSet) { dropByYear[y].bets++; dropByYear[y].hits += curCnt[x]; }
    }
    console.log('=== RAW LÔ RƠI (D-1 -> D) HIT RATE BY YEAR (Random = 0.2700) ===');
    let preB = 0, preH = 0, postB = 0, postH = 0;
    for (const y of Object.keys(dropByYear).sort()) {
        const d = dropByYear[y];
        const rate = d.hits / d.bets;
        if (y >= '2012' && y <= '2019') { preB += d.bets; preH += d.hits; }
        if (y >= '2020' && y <= '2026') { postB += d.bets; postH += d.hits; }
        if (y >= '2012') console.log(`  ${y}: ${(rate).toFixed(4)} (ROI ${((rate * 8000 - 2200) / 2200 * 100).toFixed(2)}%)`);
    }
    console.log(`  Summary 2012-2019: ${(preH / preB).toFixed(4)} | 2020-2026: ${(postH / postB).toFixed(4)}\n`);

    const mState = new RollingLoModernState();
    const ftrlLo = new FtrlProximal(14, 0.06, 1.0, 0.05, 3.0);
    const hedgeLo = [1, 1, 1, 1];

    // Track rolling 180-day PIT performance of Pure-Drop vs Pure-NonDrop!
    const dropHist = []; // { dropBets, dropHits, nonDropBets, nonDropHits }

    const CANDIDATES = [
        { id: 'c01_pure_nodrop', name: '5AI Pure >=2AI KHÔNG Rơi (~6.6M)' },
        { id: 'c02_pure_nodrop_veto20', name: '9-AI Pure KHÔNG Rơi + Veto 20 Đáy Mod (~5.9M)' },
        { id: 'c03_pure_nodrop_veto30', name: '9-AI Pure KHÔNG Rơi + Veto 30 Đáy Mod (~5.4M)' },
        { id: 'c04_pure_nodrop_veto25_10ai', name: '10-AI Pure KHÔNG Rơi + Veto 25 Đáy (Mod+Bridge)' },
        { id: 'c05_pure_nodrop_plus_top2_9ai', name: 'Liên Quân: 5AI Pure KHÔNG Rơi + Top 2 9-AI (~9.5M)' },
        { id: 'c06_pure_nodrop_plus_top4_9ai', name: 'Liên Quân: 5AI Pure KHÔNG Rơi + Top 4 9-AI (~12.5M)' },
        { id: 'c07_pure_nodrop_plus_top4_10ai', name: 'Liên Quân: 5AI Pure KHÔNG Rơi + Top 4 10-AI (+Bridge)' },
        { id: 'c08_pure_nodrop_plus_top6_10ai', name: 'Liên Quân: 5AI Pure KHÔNG Rơi + Top 6 10-AI (+Bridge)' },
        { id: 'c09_pure_nodrop_plus_top4_9ai_nodrop', name: 'Liên Quân Sạch: Pure KHÔNG Rơi + Top 4 9-AI KHÔNG Rơi' },
        { id: 'c10_pure_nodrop_cap6_9ai', name: '9-AI Sạch Top 6 (Ưu tiên Pure KHÔNG Rơi + Bù 9-AI)' },
        { id: 'c11_pure_nodrop_cap5_9ai', name: '9-AI Sạch Top 5 (Ưu tiên Pure KHÔNG Rơi + Bù 9-AI)' },
        { id: 'c12_pure_nodrop_cap4_9ai', name: '9-AI Sạch Top 4 (Ưu tiên Pure KHÔNG Rơi + Bù 9-AI)' },
        { id: 'c13_pure_nodrop_cap6_10ai', name: '10-AI Sạch Top 6 (Ưu tiên Pure KHÔNG Rơi + Bù 10-AI)' },
        { id: 'c14_pure_nodrop_cap5_10ai', name: '10-AI Sạch Top 5 (Ưu tiên Pure KHÔNG Rơi + Bù 10-AI)' },
        { id: 'c15_pure_adaptive_drop', name: '5AI Pure >=2AI Lọc Rơi Thích Ứng PIT 180k' },
        { id: 'c16_cap6_10ai_adaptive', name: '10-AI Top 6 (Pure + Bù 10-AI) Thích Ứng PIT 180k' },
        { id: 'c17_10ai_top6_base', name: '10-AI (+Bridge) Top 6 Phẳng (13.2M)' },
        { id: 'c18_9ai_top6_base', name: '9-AI Super Fusion Top 6 Phẳng (13.2M)' },
        { id: 'c19_5ai_top6_base', name: '5AI Top 6 Borda Phẳng (13.2M)' },
        { id: 'c20_5ai_pure_base', name: '5AI Pure >=2AI Phẳng (~8.5M)' }
    ];

    const series = {};
    for (const c of CANDIDATES) series[c.id] = [];

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const specialInt = p27Ints[0];
        const p27CountInt = new Uint8Array(100);
        for (const x of p27Ints) if (x >= 0 && x < 100) p27CountInt[x]++;

        if (dStr >= '2010-01-01') {
            const loFeats = mState.getLoFeatureMatrix();
            ftrlLo.computeWeights();
            const m1LoRaw = new Float64Array(100);
            for (let n = 0; n < 100; n++) m1LoRaw[n] = ftrlLo.predictProb(loFeats[n]);

            if (dStr >= '2012-01-01') {
                const m1Lo = zNorm100(m1LoRaw);
                const m2Lo = mState.predictAttention();
                const m3Lo = mState.predictGnnDiffusion();
                const m4Lo = mState.predictHawkes();
                const sumHLo = hedgeLo[0] + hedgeLo[1] + hedgeLo[2] + hedgeLo[3];
                const m5Lo = new Float64Array(100);
                for (let n = 0; n < 100; n++) {
                    m5Lo[n] = (hedgeLo[0] * m1Lo[n] + hedgeLo[1] * m2Lo[n] + hedgeLo[2] * m3Lo[n] + hedgeLo[3] * m4Lo[n]) / sumHLo;
                }
                const m6Bridge = computeBridgeScores(compactDraws, idx);

                const ev5 = evaluateDynamicLo5AiDay(compactDraws.slice(0, idx), p27Ints);
                if (ev5 && ev5.settled) {
                    const prevP27Set = new Set(compactDraws[idx - 1][1]);
                    const top6Ints = (ev5.top6 || []).map(x => parseInt(x, 10));
                    const pureInts = (ev5.pureNums || []).map(x => parseInt(x, 10));
                    const pureNoDrop = pureInts.filter(n => !prevP27Set.has(n));
                    const pureDrop = pureInts.filter(n => prevP27Set.has(n));

                    const fuse5 = new Float64Array(100);
                    for (const item of (ev5.bordaRank?.ranked || [])) {
                        const num = parseInt(item.number, 10);
                        if (!Number.isNaN(num)) fuse5[num] += (item.count || 0) * 2.0 + (item.borda || 0) * 0.25 + (item.z || 0) * 0.5;
                    }
                    const z5 = zNorm100(fuse5);

                    const combo9 = new Float64Array(100);
                    const combo10 = new Float64Array(100);
                    const modBridge = new Float64Array(100);
                    for (let n = 0; n < 100; n++) {
                        combo9[n] = 0.72 * z5[n] + 0.28 * m5Lo[n];
                        combo10[n] = 0.64 * z5[n] + 0.24 * m5Lo[n] + 0.12 * m6Bridge[n];
                        modBridge[n] = 0.70 * m5Lo[n] + 0.30 * m6Bridge[n];
                    }

                    const rank9 = topKIndices(combo9, 100);
                    const rank10 = topKIndices(combo10, 100);
                    const modTop80 = new Set(topKIndices(m5Lo, 80));
                    const modTop70 = new Set(topKIndices(m5Lo, 70));
                    const modBrTop75 = new Set(topKIndices(modBridge, 75));

                    // Adaptive Strict-PIT drop filter check over last 180 draws (<= D-1)
                    let dB = 0, dH = 0, ndB = 0, ndH = 0;
                    const lookStart = Math.max(0, dropHist.length - 180);
                    for (let k = lookStart; k < dropHist.length; k++) {
                        dB += dropHist[k].dB; dH += dropHist[k].dH;
                        ndB += dropHist[k].ndB; ndH += dropHist[k].ndH;
                    }
                    const dropRate180 = dB >= 30 ? (dH / dB) : 0.27;
                    const nonDropRate180 = ndB >= 60 ? (ndH / ndB) : 0.27;
                    const filterDropAdaptive = dropRate180 < nonDropRate180; // only drop if drop has been underperforming non-drop!

                    const flat = arr => arr.map(n => [n, 1.0]);
                    const unionFlat = (a, b) => [...new Set([...a, ...b])].map(n => [n, 1.0]);
                    const padToK = (core, rankList, K, excludeDrop = false) => {
                        const out = [];
                        const seen = new Set();
                        for (const n of core) {
                            if (out.length >= K) break;
                            if (!seen.has(n)) { seen.add(n); out.push(n); }
                        }
                        for (const n of rankList) {
                            if (out.length >= K) break;
                            if (seen.has(n)) continue;
                            if (excludeDrop && prevP27Set.has(n)) continue;
                            seen.add(n); out.push(n);
                        }
                        return out;
                    };

                    const push = (id, picks) => series[id].push(evalWeightedLo(dStr, picks, p27CountInt));

                    const rank9NoDrop = rank9.filter(n => !prevP27Set.has(n));
                    const pureAdaptive = filterDropAdaptive ? pureNoDrop : pureInts;

                    push('c01_pure_nodrop', flat(pureNoDrop));
                    push('c02_pure_nodrop_veto20', flat(pureNoDrop.filter(n => modTop80.has(n))));
                    push('c03_pure_nodrop_veto30', flat(pureNoDrop.filter(n => modTop70.has(n))));
                    push('c04_pure_nodrop_veto25_10ai', flat(pureNoDrop.filter(n => modBrTop75.has(n))));
                    push('c05_pure_nodrop_plus_top2_9ai', unionFlat(pureNoDrop, rank9.slice(0, 2)));
                    push('c06_pure_nodrop_plus_top4_9ai', unionFlat(pureNoDrop, rank9.slice(0, 4)));
                    push('c07_pure_nodrop_plus_top4_10ai', unionFlat(pureNoDrop, rank10.slice(0, 4)));
                    push('c08_pure_nodrop_plus_top6_10ai', unionFlat(pureNoDrop, rank10.slice(0, 6)));
                    push('c09_pure_nodrop_plus_top4_9ai_nodrop', unionFlat(pureNoDrop, rank9NoDrop.slice(0, 4)));
                    push('c10_pure_nodrop_cap6_9ai', flat(padToK(pureNoDrop, rank9, 6, true)));
                    push('c11_pure_nodrop_cap5_9ai', flat(padToK(pureNoDrop, rank9, 5, true)));
                    push('c12_pure_nodrop_cap4_9ai', flat(padToK(pureNoDrop, rank9, 4, true)));
                    push('c13_pure_nodrop_cap6_10ai', flat(padToK(pureNoDrop, rank10, 6, true)));
                    push('c14_pure_nodrop_cap5_10ai', flat(padToK(pureNoDrop, rank10, 5, true)));
                    push('c15_pure_adaptive_drop', flat(pureAdaptive));
                    push('c16_cap6_10ai_adaptive', flat(padToK(pureAdaptive, rank10, 6, filterDropAdaptive)));
                    push('c17_10ai_top6_base', flat(rank10.slice(0, 6)));
                    push('c18_9ai_top6_base', flat(rank9.slice(0, 6)));
                    push('c19_5ai_top6_base', flat(top6Ints));
                    push('c20_5ai_pure_base', flat(pureInts));

                    // Record today's drop vs non-drop outcome STRICTLY AFTER prediction
                    let dH_today = 0, ndH_today = 0;
                    for (const n of pureDrop) dH_today += p27CountInt[n];
                    for (const n of pureNoDrop) ndH_today += p27CountInt[n];
                    dropHist.push({ dB: pureDrop.length, dH: dH_today, ndB: pureNoDrop.length, ndH: ndH_today });
                }

                const modelsLo = [m1Lo, m2Lo, m3Lo, m4Lo];
                for (let m = 0; m < 4; m++) {
                    const t6 = topKIndices(modelsLo[m], 6);
                    let h6 = 0; for (const x of t6) h6 += p27CountInt[x];
                    hedgeLo[m] = Math.max(0.2, Math.min(5.0, hedgeLo[m] * 0.992 * Math.exp((h6 - 1.62) * 0.12)));
                }
            }
            for (let n = 0; n < 100; n++) ftrlLo.update(loFeats[n], p27CountInt[n] > 0 ? 1 : 0, 1.0);
        }
        mState.updateAfterDraw(p27Ints, specialInt);
    }

    const summaryRows = CANDIDATES.map(c => {
        const arr = series[c.id];
        const s15Y = summarize(arr);
        const sPre = summarize(arr.filter(r => r.date < '2020-01-01'));
        const s7Y = summarize(arr.filter(r => r.date >= '2020-01-01'));
        const s3Y = summarize(arr.filter(r => r.date >= '2024-01-01'));
        const s26 = summarize(arr.filter(r => r.date >= '2026-01-01'));
        const sLv = summarize(arr.filter(r => r.date >= LIVE_START));
        const score = round2(
            s7Y.posMonthPct * 0.40 + s3Y.posMonthPct * 0.30 +
            s7Y.monthlySharpe * 22 + s3Y.monthlySharpe * 14 +
            s7Y.zScore * 3.0 - s7Y.maxLossMonths * 2.5 - s3Y.maxLossMonths * 2.0
        );
        return { ...c, score, s15Y, sPre, s7Y, s3Y, s26, sLv };
    }).sort((a, b) => b.score - a.score);

    console.log('=== ROUND 2: HYBRID MULTI-AI & ADAPTIVE MONTHLY CONSISTENCY ===');
    console.log('Rank | Strategy'.padEnd(56) + '| AvgN | 7Y(84m) +M%  ROI   z  LM | 3Y(36m) +M%  ROI  P/DD LM LD WorstM | 2026 +M%  ROI  | Live | 15Y +M%  ROI');
    console.log('-'.repeat(175));
    summaryRows.forEach((r, i) => {
        console.log(
            `${String(i + 1).padStart(2)}   | ${r.name.padEnd(48)} ` +
            `| ${String(r.s3Y.avgNums).padStart(4)} ` +
            `| ${String(r.s7Y.posMonths).padStart(2)}/${r.s7Y.totalMonths}(${String(r.s7Y.posMonthPct).padStart(4)}%) ${String(r.s7Y.roi).padStart(5)}% ${String(r.s7Y.zScore).padStart(4)} ${String(r.s7Y.maxLossMonths).padStart(2)}m ` +
            `| ${String(r.s3Y.posMonths).padStart(2)}/${r.s3Y.totalMonths}(${String(r.s3Y.posMonthPct).padStart(4)}%) ${String(r.s3Y.roi).padStart(5)}% ${String(r.s3Y.calmar).padStart(4)}x ${String(r.s3Y.maxLossMonths).padStart(2)}m ${String(r.s3Y.maxLossDays).padStart(2)}d ${String(r.s3Y.worstMonthM).padStart(6)}M ` +
            `| ${String(r.s26.posMonths).padStart(2)}/${r.s26.totalMonths} ${String(r.s26.roi).padStart(5)}% ` +
            `| ${String(r.sLv.roi).padStart(5)}% ` +
            `| ${String(r.s15Y.posMonthPct).padStart(4)}% ${String(r.s15Y.roi).padStart(5)}%`
        );
    });

    // Save validation JSON for top finalists & champion
    const out = {
        generatedAt: new Date().toISOString(),
        latestDataDate: String(compactDraws[compactDraws.length - 1][0]).slice(0, 10),
        randomLoRoi: -1.82,
        dropRegimeAnalysis: {
            pre2020_2012_2019: round2(((preH / preB) * 8000 - 2200) / 2200 * 100),
            modern_2020_2026: round2(((postH / postB) * 8000 - 2200) / 2200 * 100),
            pre2020HitRate: Number((preH / preB).toFixed(4)),
            modernHitRate: Number((postH / postB).toFixed(4))
        },
        ranking: summaryRows
    };
    const outPath = path.join(__dirname, '..', 'data', 'lo_monthly_champion_validation.json');
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
    console.log(`\nSaved Round 2 validation to ${outPath}`);
}

main().catch(err => { console.error(err); process.exit(1); });
