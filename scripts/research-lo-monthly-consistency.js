#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU: PHƯƠNG PHÁP ĐÁNH LÔ KẾT HỢP ĐA AI LÃI ĐỀU NHẤT THEO THÁNG
 * ---------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (Strict PIT: chỉ dùng dữ liệu <= D - 1).
 *
 * Kiểm định toàn diện 15 năm (2012–2026 · 180 tháng), tách bạch rõ 4 giai đoạn:
 *   1. Pre-2020 (2012–2019 · 96 tháng) — kiểm chứng dài hạn lịch sử xa
 *   2. 7 Năm (2020–2026 · 84 tháng)    — kiểm chứng trung-dài hạn hiện đại
 *   3. 3 Năm OOS (2024–2026 · 36 tháng) — giai đoạn chuẩn Day-Edge
 *   4. Năm 2026 (12 tháng) & Live (28/08/2026+)
 *
 * Động cơ AI/ML độc lập (11 mô hình):
 *   - 5 AI Động Trường Phái (ai5DynamicLoEngine.js): ChatGPT, Claude, Gemini, Grok, Muse
 *   - 4 AI Hiện Đại (dayEdgeModernAiService.js): M1 FTRL-Proximal, M2 ALiBi Transformer,
 *     M3 GNN 2-Hop PPMI Diffusion, M4 Multivariate Hawkes (+ M5 Adaptive Hedge)
 *   - M6 Positional Bridge Flow (Cầu Vị Trí 54 chữ số trượt 12 kỳ)
 *   - M7 Online Meta-Stacker (Hedge trực tuyến 10 mô hình con: 5 AI Động + 4 AI Hiện Đại + Bridge)
 */

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');

const LIVE_START = '2026-08-28';
const RANDOM_LO_ROI = ((27 / 100) * 8000 - 2200) / 2200 * 100; // -1.818%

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

function rankMapFromScores(scores) {
    const idx = Array.from({ length: 100 }, (_, i) => i);
    idx.sort((a, b) => (scores[b] - scores[a]) || (a - b));
    const rank = new Int32Array(100);
    for (let r = 0; r < 100; r++) rank[idx[r]] = r + 1;
    return rank;
}

// ==================== M1: FTRL-PROXIMAL (y hệt dayEdgeModernAiService.js) ====================
class FtrlProximal {
    constructor(dim, alpha = 0.06, beta = 1.0, l1 = 0.05, l2 = 3.0) {
        this.dim = dim;
        this.alpha = alpha;
        this.beta = beta;
        this.l1 = l1;
        this.l2 = l2;
        this.z = new Float64Array(dim);
        this.n = new Float64Array(dim);
        this.w = new Float64Array(dim);
    }
    computeWeights() {
        for (let i = 0; i < this.dim; i++) {
            const zi = this.z[i];
            if (Math.abs(zi) <= this.l1) this.w[i] = 0;
            else {
                const sign = zi < 0 ? -1 : 1;
                this.w[i] = -(zi - sign * this.l1) / ((this.beta + Math.sqrt(this.n[i])) / this.alpha + this.l2);
            }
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

// ==================== ROLLING STRICT-PIT MODERN FEATURE ENGINE (Lo slice) ====================
class RollingLoModernState {
    constructor() {
        this.t = 0;
        this.ema3Lo = new Float64Array(100);
        this.ema7Lo = new Float64Array(100);
        this.ema21Lo = new Float64Array(100);
        this.ema60Lo = new Float64Array(100);
        this.ema180Lo = new Float64Array(100);
        this.lastSeenLo = new Int32Array(100).fill(-1);
        this.gapSumLo = new Float64Array(100);
        this.gapCntLo = new Int32Array(100);
        this.prev1Lo = new Uint8Array(100);
        this.prev2Lo = new Uint8Array(100);
        this.prev1LoCnt = new Uint8Array(100);
        this.headEma5Lo = new Float64Array(10);
        this.tailEma5Lo = new Float64Array(10);
        this.prev1P27 = [];

        this.transLo = new Float64Array(10000);
        this.margLo = new Float64Array(100);
        this.totalDecayLo = 0;

        this.hawkesSelfLo = new Float64Array(100);
        this.hawkesCrossLo = new Float64Array(100);

        this.attnKeys = [];
        this.attnNextLo = [];
        this.prevEmbed = null;
    }

    buildDayEmbedding(p27, special) {
        const emb = new Float32Array(36);
        for (let k = 0; k < p27.length; k++) {
            const x = p27[k];
            emb[Math.floor(x / 10)] += 1 / 27;
            emb[10 + (x % 10)] += 1 / 27;
        }
        const sh = Math.floor(special / 10), st = special % 10, ss = (sh + st) % 10;
        emb[20 + sh] = 1.0;
        emb[30] = (sh % 2 === 0) ? 1 : -1;
        emb[31] = (st % 2 === 0) ? 1 : -1;
        emb[32] = (special >= 50) ? 1 : -1;
        emb[33] = (sh === st) ? 1 : 0;
        emb[34] = (ss >= 5) ? 1 : -1;
        emb[35] = st / 9.0;
        let norm = 0;
        for (let i = 0; i < 36; i++) norm += emb[i] * emb[i];
        norm = Math.sqrt(norm) || 1;
        for (let i = 0; i < 36; i++) emb[i] /= norm;
        return emb;
    }

    getLoFeatureMatrix() {
        const feats = new Array(100);
        const t = this.t;
        const p27Prev = this.prev1P27;
        const gnn1 = new Float64Array(100);
        if (p27Prev.length > 0 && this.totalDecayLo > 10) {
            for (const src of p27Prev) {
                const rowOff = src * 100;
                const mSrc = this.margLo[src] + 1.0;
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
            const gapRatio = gap / Math.max(2.0, mu);
            const hazardPeak = Math.exp(-0.5 * ((gapRatio - 1.0) / 0.55) ** 2);
            const extremeGan = gap > 14 ? Math.min(3, (gap - 14) / 5) : 0;
            feats[n] = [
                1.0,
                this.ema3Lo[n] - this.ema21Lo[n],
                this.ema7Lo[n] - this.ema60Lo[n],
                this.ema60Lo[n] - this.ema180Lo[n],
                this.prev1Lo[n],
                this.prev1LoCnt[n] >= 2 ? 1.0 : 0.0,
                this.prev2Lo[n] && !this.prev1Lo[n] ? 1.0 : 0.0,
                this.prev1Lo[mirrorOf(n)] ? 1.0 : 0.0,
                this.prev1Lo[bongDuongOf(n)] ? 1.0 : 0.0,
                hazardPeak,
                extremeGan,
                this.headEma5Lo[h] - 2.7,
                this.tailEma5Lo[u] - 2.7,
                zGnn[n]
            ];
        }
        return feats;
    }

    predictAttention() {
        const loScores = new Float64Array(100);
        const M = this.attnKeys.length;
        if (!this.prevEmbed || M < 60) return loScores;
        const q = this.prevEmbed;
        const start = Math.max(0, M - 1200);
        let maxLogit = -1e9;
        const logits = new Float64Array(M - start);
        for (let i = start; i < M; i++) {
            const k = this.attnKeys[i];
            let dot = 0;
            for (let d = 0; d < 36; d++) dot += q[d] * k[d];
            const lg = dot * 6.0 - 0.0012 * (M - i);
            logits[i - start] = lg;
            if (lg > maxLogit) maxLogit = lg;
        }
        let sumW = 0;
        for (let i = 0; i < logits.length; i++) {
            const w = Math.exp(logits[i] - maxLogit);
            logits[i] = w;
            sumW += w;
        }
        if (sumW <= 0) return loScores;
        for (let i = start; i < M; i++) {
            const w = logits[i - start] / sumW;
            const nextLo = this.attnNextLo[i];
            for (let j = 0; j < nextLo.length; j++) loScores[nextLo[j]] += w;
        }
        return zNorm100(loScores);
    }

    predictGnnDiffusion() {
        const loScores = new Float64Array(100);
        const p27Prev = this.prev1P27;
        if (!p27Prev.length || this.totalDecayLo < 30) return loScores;

        const x0 = new Float64Array(100);
        for (let i = 0; i < 100; i++) {
            if (this.prev1Lo[i]) x0[i] += 1.0;
            if (this.prev2Lo[i]) x0[i] += 0.35;
        }
        const h1 = new Float64Array(100);
        for (let src = 0; src < 100; src++) {
            if (x0[src] <= 0) continue;
            const off = src * 100;
            const mS = this.margLo[src] + 1.0;
            for (let dst = 0; dst < 100; dst++) {
                const j = this.transLo[off + dst];
                const exp = (mS * (this.margLo[dst] + 1.0)) / (this.totalDecayLo + 10);
                if (j > exp) h1[dst] += x0[src] * Math.log((j + 0.05) / (exp + 0.05));
            }
        }
        let maxH1 = 1e-9;
        for (let i = 0; i < 100; i++) if (h1[i] > maxH1) maxH1 = h1[i];
        const h2 = new Float64Array(100);
        for (let src = 0; src < 100; src++) {
            const w = h1[src] / maxH1;
            if (w < 0.2) continue;
            const off = src * 100;
            const mS = this.margLo[src] + 1.0;
            for (let dst = 0; dst < 100; dst++) {
                const j = this.transLo[off + dst];
                const exp = (mS * (this.margLo[dst] + 1.0)) / (this.totalDecayLo + 10);
                if (j > exp) h2[dst] += w * Math.log((j + 0.05) / (exp + 0.05));
            }
        }
        for (let i = 0; i < 100; i++) loScores[i] = 0.72 * h1[i] + 0.28 * h2[i];
        return zNorm100(loScores);
    }

    predictHawkes() {
        const loScores = new Float64Array(100);
        const t = this.t;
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
        const t = this.t;
        const unique = [...new Set(p27)];
        const counts = new Uint8Array(100);
        for (const x of p27) if (x >= 0 && x < 100) counts[x]++;

        if (this.prevEmbed) {
            this.attnKeys.push(this.prevEmbed);
            this.attnNextLo.push(Uint8Array.from(p27));
        }
        this.prevEmbed = this.buildDayEmbedding(p27, special);

        const decLo = 0.9965;
        this.totalDecayLo = this.totalDecayLo * decLo + 1.0;
        for (let i = 0; i < 100; i++) this.margLo[i] *= decLo;
        for (let i = 0; i < 10000; i++) this.transLo[i] *= decLo;
        for (const x of unique) this.margLo[x] += 1.0;
        if (this.prev1P27.length > 0) {
            for (const src of this.prev1P27) {
                const off = src * 100;
                for (const dst of unique) this.transLo[off + dst] += 1.0;
            }
        }

        const a3 = 2 / 4, a7 = 2 / 8, a21 = 2 / 22, a60 = 2 / 61, a180 = 2 / 181;
        for (let n = 0; n < 100; n++) {
            const c = counts[n];
            this.ema3Lo[n] = (1 - a3) * this.ema3Lo[n] + a3 * c;
            this.ema7Lo[n] = (1 - a7) * this.ema7Lo[n] + a7 * c;
            this.ema21Lo[n] = (1 - a21) * this.ema21Lo[n] + a21 * c;
            this.ema60Lo[n] = (1 - a60) * this.ema60Lo[n] + a60 * c;
            this.ema180Lo[n] = (1 - a180) * this.ema180Lo[n] + a180 * c;
            this.hawkesSelfLo[n] = this.hawkesSelfLo[n] * 0.65 + c;
            this.hawkesCrossLo[n] *= 0.60;

            if (c > 0) {
                if (this.lastSeenLo[n] >= 0) {
                    this.gapSumLo[n] += (t - this.lastSeenLo[n]);
                    this.gapCntLo[n]++;
                }
                this.lastSeenLo[n] = t;
            }
        }

        for (const x of unique) {
            this.hawkesCrossLo[mirrorOf(x)] += 0.6;
            this.hawkesCrossLo[bongDuongOf(x)] += 0.45;
            if (x > 0) this.hawkesCrossLo[x - 1] += 0.15;
            if (x < 99) this.hawkesCrossLo[x + 1] += 0.15;
        }

        const headCnt = new Int32Array(10), tailCnt = new Int32Array(10);
        for (const x of p27) { headCnt[Math.floor(x / 10)]++; tailCnt[x % 10]++; }
        for (let d = 0; d < 10; d++) {
            this.headEma5Lo[d] = 0.72 * this.headEma5Lo[d] + 0.28 * headCnt[d];
            this.tailEma5Lo[d] = 0.72 * this.tailEma5Lo[d] + 0.28 * tailCnt[d];
        }

        this.prev2Lo.set(this.prev1Lo);
        this.prev1Lo.fill(0);
        this.prev1LoCnt.set(counts);
        for (const x of unique) this.prev1Lo[x] = 1;
        this.prev1P27 = unique;
        this.t++;
    }
}

// ==================== M6: POSITIONAL BRIDGE 54-DIGIT (Strict PIT) ====================
function computeBridgeScores(compactDraws, idx) {
    const K = 12;
    if (idx < K) return new Float64Array(100);
    const digits = new Array(K);
    const prizeMasks = new Array(K);
    for (let t = 0; t < K; t++) {
        const p27 = compactDraws[idx - K + t][1];
        const d54 = new Uint8Array(54);
        const mask = new Uint8Array(100);
        for (let j = 0; j < 27 && j < p27.length; j++) {
            const x = p27[j];
            d54[j * 2] = Math.floor(x / 10);
            d54[j * 2 + 1] = x % 10;
            mask[x] = 1;
        }
        digits[t] = d54;
        prizeMasks[t] = mask;
    }
    const votes = new Float64Array(100);
    const lastD = digits[K - 1];
    for (let pA = 0; pA < 54; pA += 2) {
        for (let pB = 1; pB < 54; pB += 2) {
            let hits = 0, streak = 0;
            for (let t = 0; t < K - 1; t++) {
                const a = digits[t][pA], b = digits[t][pB];
                const nm = prizeMasks[t + 1];
                if (nm[a * 10 + b] || nm[b * 10 + a]) {
                    hits++;
                    streak++;
                } else {
                    streak = 0;
                }
            }
            if (hits >= 4) {
                const a = lastD[pA], b = lastD[pB];
                const w = hits + streak * 1.5;
                votes[a * 10 + b] += w;
                votes[b * 10 + a] += w * 0.8;
            }
        }
    }
    return zNorm100(votes);
}

// ==================== STRATEGY EVALUATOR & MONTHLY METRICS ====================
function evalWeightedLo(date, picksWithMult, p27CountInt) {
    // picksWithMult: Array<[numInt, mult]> where mult=1 => 2,200K stake, 8,000K/hit
    if (!picksWithMult.length) {
        return { date, month: date.slice(0, 7), played: false, stakeK: 0, payoutK: 0, profitK: 0, hits: 0, unitBets: 0, unitHits: 0 };
    }
    let stakeK = 0, payoutK = 0, hits = 0, unitBets = 0, unitHits = 0;
    for (const [n, m] of picksWithMult) {
        const h = p27CountInt[n] || 0;
        stakeK += Math.round(2200 * m);
        payoutK += Math.round(h * 8000 * m);
        hits += h;
        unitBets += m;
        unitHits += h * m;
    }
    return {
        date,
        month: date.slice(0, 7),
        played: true,
        stakeK,
        payoutK,
        profitK: payoutK - stakeK,
        hits,
        unitBets,
        unitHits
    };
}

function summarizeMonthlyMetrics(rows) {
    const active = rows.filter(r => r.played);
    if (!active.length) return null;

    let stakeK = 0, payoutK = 0, eq = 0, peak = 0, maxDD = 0;
    let curLossDays = 0, maxLossDays = 0, winDays = 0;
    let unitBets = 0, unitHits = 0;

    const monthMap = new Map();
    for (const r of rows) {
        if (!monthMap.has(r.month)) monthMap.set(r.month, { month: r.month, stakeK: 0, profitK: 0, days: 0, hits: 0 });
        if (!r.played) continue;
        const m = monthMap.get(r.month);
        m.stakeK += r.stakeK;
        m.profitK += r.profitK;
        m.days++;
        m.hits += r.hits;

        stakeK += r.stakeK;
        payoutK += r.payoutK;
        unitBets += r.unitBets;
        unitHits += r.unitHits;
        eq += r.profitK;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;

        if (r.profitK > 0) {
            winDays++;
            curLossDays = 0;
        } else {
            curLossDays++;
            if (curLossDays > maxLossDays) maxLossDays = curLossDays;
        }
    }

    const months = [...monthMap.values()].filter(m => m.days > 0).sort((a, b) => a.month.localeCompare(b.month));
    let posMonths = 0, curLossMonths = 0, maxLossMonths = 0, worstMonthK = 0, bestMonthK = -1e12;
    const monthlyRois = [];
    for (const m of months) {
        const mRoi = m.stakeK > 0 ? (m.profitK / m.stakeK) * 100 : 0;
        monthlyRois.push(mRoi);
        if (m.profitK > 0) {
            posMonths++;
            curLossMonths = 0;
        } else {
            curLossMonths++;
            if (curLossMonths > maxLossMonths) maxLossMonths = curLossMonths;
        }
        if (m.profitK < worstMonthK) worstMonthK = m.profitK;
        if (m.profitK > bestMonthK) bestMonthK = m.profitK;
    }

    const meanMRoi = monthlyRois.reduce((a, b) => a + b, 0) / monthlyRois.length;
    const varMRoi = monthlyRois.reduce((a, b) => a + (b - meanMRoi) ** 2, 0) / monthlyRois.length;
    const sdMRoi = Math.sqrt(varMRoi) || 1;
    const monthlySharpe = meanMRoi / sdMRoi; // >0 = steady positive months

    const profitK = payoutK - stakeK;
    const roi = stakeK > 0 ? (profitK / stakeK) * 100 : 0;
    // Z-score of hits vs random 0.27 hits/unit-bet (Poisson/Binomial variance per unit bet ≈ 0.27 * (1 + 26/99 - 0.27) ≈ 0.27)
    // Exact variance of hits for a single number in 27 independent-like draws ~ 27*0.01*0.99 = 0.2673
    const expectedHits = unitBets * 0.27;
    const zScore = unitBets > 0 ? (unitHits - expectedHits) / Math.sqrt(unitBets * 0.2673) : 0;

    return {
        days: active.length,
        avgStakeM: round1((stakeK / active.length) / 1000),
        profitM: round1(profitK / 1000),
        roi: round2(roi),
        zScore: round2(zScore),
        winDayPct: round1((winDays / active.length) * 100),
        maxDDM: round1(maxDD / 1000),
        calmar: maxDD > 0 ? round2(profitK / maxDD) : (profitK > 0 ? 99 : 0),
        maxLossDays,
        totalMonths: months.length,
        posMonths,
        posMonthPct: round1((posMonths / months.length) * 100),
        maxLossMonths,
        worstMonthM: round1(worstMonthK / 1000),
        bestMonthM: round1(bestMonthK / 1000),
        meanMRoi: round2(meanMRoi),
        sdMRoi: round2(sdMRoi),
        monthlySharpe: round2(monthlySharpe)
    };
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    console.log(`Loaded ${compactDraws.length} compact draws (${compactDraws[0][0]} -> ${compactDraws[compactDraws.length - 1][0]})`);

    const mState = new RollingLoModernState();
    const ftrlLo = new FtrlProximal(14, 0.06, 1.0, 0.05, 3.0);
    const hedgeLo = [1, 1, 1, 1];
    // 10-expert online Hedge: [chatgpt, claude, gemini, grok, muse, m1, m2, m3, m4, m6_bridge]
    const hedge10 = new Float64Array(10).fill(1.0);

    const STRATEGIES = [
        // --- Baselines ---
        { id: 's01_5ai_top2', name: '5AI Top 2 Borda (4.4M)' },
        { id: 's02_5ai_top6', name: '5AI Top 6 Borda (13.2M)' },
        { id: 's03_5ai_top8', name: '5AI Top 8 Borda (17.6M)' },
        { id: 's04_5ai_pure_flat', name: '5AI Pure >=2AI Phẳng (~8.5M)' },
        { id: 's05_5ai_pure_tiered', name: '5AI Pure Đa Tầng (2/3/4AI)' },

        // --- 9-AI Super Fusion (5AI 0.72 + 4 Modern Hedge 0.28) across K ---
        { id: 's06_9ai_top4', name: '9-AI Fusion Top 4 (8.8M)' },
        { id: 's07_9ai_top6', name: '9-AI Fusion Top 6 (13.2M)' },
        { id: 's08_9ai_top8', name: '9-AI Fusion Top 8 (17.6M)' },
        { id: 's09_9ai_top10', name: '9-AI Fusion Top 10 (22.0M)' },
        { id: 's10_9ai_top12', name: '9-AI Fusion Top 12 (26.4M)' },
        { id: 's11_9ai_pure_t35', name: '9-AI Pure (5AI>=2 ∩ Top35 Mod ~9M)' },
        { id: 's12_9ai_pure_t50', name: '9-AI Pure (5AI>=2 ∩ Top50 Mod ~11M)' },

        // --- Weight Sweep 5AI vs Modern (at Top 6 & Top 8) ---
        { id: 's13_9ai_55_45_top6', name: '9-AI (55% 5AI + 45% Mod) Top 6' },
        { id: 's14_9ai_55_45_top8', name: '9-AI (55% 5AI + 45% Mod) Top 8' },
        { id: 's15_9ai_80_20_top8', name: '9-AI (80% 5AI + 20% Mod) Top 8' },

        // --- 10-AI Super Fusion (+ Positional Bridge M6) ---
        { id: 's16_10ai_top6', name: '10-AI (+Bridge 0.12) Top 6' },
        { id: 's17_10ai_top8', name: '10-AI (+Bridge 0.12) Top 8' },
        { id: 's18_10ai_top10', name: '10-AI (+Bridge 0.12) Top 10' },

        // --- Reciprocal Rank Fusion (RRF across 10 engines) ---
        { id: 's19_rrf9_top6', name: '9-AI RRF Rank Fusion Top 6' },
        { id: 's20_rrf9_top8', name: '9-AI RRF Rank Fusion Top 8' },
        { id: 's21_rrf10_top8', name: '10-AI RRF (+Bridge) Top 8' },
        { id: 's22_rrf10_top10', name: '10-AI RRF (+Bridge) Top 10' },

        // --- Online 10-Expert Hedge Meta-Ensemble ---
        { id: 's23_hedge10_top6', name: '10-AI Online Hedge Top 6' },
        { id: 's24_hedge10_top8', name: '10-AI Online Hedge Top 8' },
        { id: 's25_hedge10_top10', name: '10-AI Online Hedge Top 10' },

        // --- Non-Drop / Soft Anti-Drop Variants ---
        { id: 's26_9ai_top6_nodrop', name: '9-AI Top 6 KHÔNG Lô Rơi (13.2M)' },
        { id: 's27_9ai_top8_nodrop', name: '9-AI Top 8 KHÔNG Lô Rơi (17.6M)' },
        { id: 's28_9ai_top6_softdrop', name: '9-AI Top 6 Trừ Nhẹ Rơi -0.35σ' },
        { id: 's29_9ai_top8_softdrop', name: '9-AI Top 8 Trừ Nhẹ Rơi -0.35σ' },
        { id: 's30_pure_nodrop', name: '5AI Pure >=2AI KHÔNG Lô Rơi' },
        { id: 's31_9ai_pure_nodrop', name: '9-AI Pure (Top40 Mod) KHÔNG Rơi' },

        // --- Tiered & Multi-Pillar Monthly Smoothers ---
        { id: 's32_9ai_top8_tiered', name: '9-AI Top 8 Phân Tầng (T3 1.5x + T5 1x)' },
        { id: 's33_blend_9ai6_pure', name: 'Liên Quân: 9-AI Top 6 + 5AI Pure (Gộp)' },
        { id: 's34_9ai_top8_softdrop_tiered', name: '9-AI Top 8 Trừ Rơi Phân Tầng' },
        { id: 's35_consensus_top8_votecap', name: '9-AI Top 8 Tăng 1.5x Số >=2AI' }
    ];

    const series = {};
    for (const s of STRATEGIES) series[s.id] = [];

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
                    const top2Ints = (ev5.top2 || []).map(x => parseInt(x, 10));
                    const top6Ints = (ev5.top6 || []).map(x => parseInt(x, 10));
                    const pureInts = (ev5.pureNums || []).map(x => parseInt(x, 10));
                    const votesByNum = new Uint8Array(100);
                    const fuse5 = new Float64Array(100);
                    for (const item of (ev5.bordaRank?.ranked || [])) {
                        const num = parseInt(item.number, 10);
                        if (!Number.isNaN(num)) {
                            votesByNum[num] = item.count || 0;
                            fuse5[num] += (item.count || 0) * 2.0 + (item.borda || 0) * 0.25 + (item.z || 0) * 0.5;
                        }
                    }
                    const z5 = zNorm100(fuse5);

                    // Extract per-school rank signals from ev5.schools for 10-expert RRF & Hedge
                    const schoolKeys = ['chatgpt', 'claude', 'gemini', 'grok', 'muse'];
                    const schoolScores = schoolKeys.map(sk => {
                        const arr = new Float64Array(100);
                        const picks = ev5.schools?.[sk]?.top6 || [];
                        for (let r = 0; r < picks.length; r++) {
                            const num = parseInt(picks[r], 10);
                            if (!Number.isNaN(num)) arr[num] = (7 - r) / 7;
                        }
                        return zNorm100(arr);
                    });

                    // Combo 9-AI variants
                    const combo9_72 = new Float64Array(100);
                    const combo9_55 = new Float64Array(100);
                    const combo9_80 = new Float64Array(100);
                    const combo10 = new Float64Array(100);
                    const combo9_softDrop = new Float64Array(100);
                    const combo9_noDrop = new Float64Array(100);

                    for (let n = 0; n < 100; n++) {
                        combo9_72[n] = 0.72 * z5[n] + 0.28 * m5Lo[n];
                        combo9_55[n] = 0.55 * z5[n] + 0.45 * m5Lo[n];
                        combo9_80[n] = 0.80 * z5[n] + 0.20 * m5Lo[n];
                        combo10[n] = 0.64 * z5[n] + 0.24 * m5Lo[n] + 0.12 * m6Bridge[n];
                        const isDrop = prevP27Set.has(n);
                        combo9_softDrop[n] = combo9_72[n] - (isDrop ? 0.35 : 0);
                        combo9_noDrop[n] = isDrop ? -999 : combo9_72[n];
                    }

                    // RRF across 5AI (aggregate + schools) & 4 Modern (+ Bridge)
                    const r5 = rankMapFromScores(z5);
                    const rm1 = rankMapFromScores(m1Lo);
                    const rm2 = rankMapFromScores(m2Lo);
                    const rm3 = rankMapFromScores(m3Lo);
                    const rm4 = rankMapFromScores(m4Lo);
                    const rm6 = rankMapFromScores(m6Bridge);
                    const rrf9 = new Float64Array(100);
                    const rrf10 = new Float64Array(100);
                    const K_RRF = 18;
                    for (let n = 0; n < 100; n++) {
                        const base9 = (2.6 / (K_RRF + r5[n])) + (0.35 / (K_RRF + rm1[n])) + (0.35 / (K_RRF + rm2[n])) + (0.35 / (K_RRF + rm3[n])) + (0.35 / (K_RRF + rm4[n]));
                        rrf9[n] = base9;
                        rrf10[n] = base9 + (0.45 / (K_RRF + rm6[n]));
                    }

                    // 10-Expert Online Hedge
                    const experts10 = [...schoolScores, m1Lo, m2Lo, m3Lo, m4Lo, m6Bridge];
                    let sumH10 = 0;
                    for (let e = 0; e < 10; e++) sumH10 += hedge10[e];
                    const h10Scores = new Float64Array(100);
                    for (let n = 0; n < 100; n++) {
                        let s = 0;
                        for (let e = 0; e < 10; e++) s += hedge10[e] * experts10[e][n];
                        h10Scores[n] = s / sumH10;
                    }

                    // Helper to wrap flat 1.0x
                    const flat = arr => arr.map(n => [n, 1.0]);

                    const top8_5ai = topKIndices(z5, 8);
                    const top4_9 = topKIndices(combo9_72, 4);
                    const top6_9 = topKIndices(combo9_72, 6);
                    const top8_9 = topKIndices(combo9_72, 8);
                    const top10_9 = topKIndices(combo9_72, 10);
                    const top12_9 = topKIndices(combo9_72, 12);

                    const top35Mod = new Set(topKIndices(m5Lo, 35));
                    const top40Mod = new Set(topKIndices(m5Lo, 40));
                    const top50Mod = new Set(topKIndices(m5Lo, 50));

                    const pureTiered = pureInts.map(n => {
                        const v = votesByNum[n] || 2;
                        return [n, v >= 4 ? 3.0 : (v === 3 ? 2.0 : 1.0)];
                    });

                    // Blend 9-AI Top 6 + 5AI Pure (union: in both => 1.5x, in one => 0.75x)
                    const blendMap = new Map();
                    for (const n of top6_9) blendMap.set(n, (blendMap.get(n) || 0) + 0.75);
                    for (const n of pureInts) blendMap.set(n, (blendMap.get(n) || 0) + 0.75);
                    const blendPicks = [...blendMap.entries()];

                    const top8_soft = topKIndices(combo9_softDrop, 8);

                    const push = (id, picks) => series[id].push(evalWeightedLo(dStr, picks, p27CountInt));

                    push('s01_5ai_top2', flat(top2Ints));
                    push('s02_5ai_top6', flat(top6Ints));
                    push('s03_5ai_top8', flat(top8_5ai));
                    push('s04_5ai_pure_flat', flat(pureInts));
                    push('s05_5ai_pure_tiered', pureTiered);

                    push('s06_9ai_top4', flat(top4_9));
                    push('s07_9ai_top6', flat(top6_9));
                    push('s08_9ai_top8', flat(top8_9));
                    push('s09_9ai_top10', flat(top10_9));
                    push('s10_9ai_top12', flat(top12_9));
                    push('s11_9ai_pure_t35', flat(pureInts.filter(n => top35Mod.has(n))));
                    push('s12_9ai_pure_t50', flat(pureInts.filter(n => top50Mod.has(n))));

                    push('s13_9ai_55_45_top6', flat(topKIndices(combo9_55, 6)));
                    push('s14_9ai_55_45_top8', flat(topKIndices(combo9_55, 8)));
                    push('s15_9ai_80_20_top8', flat(topKIndices(combo9_80, 8)));

                    push('s16_10ai_top6', flat(topKIndices(combo10, 6)));
                    push('s17_10ai_top8', flat(topKIndices(combo10, 8)));
                    push('s18_10ai_top10', flat(topKIndices(combo10, 10)));

                    push('s19_rrf9_top6', flat(topKIndices(rrf9, 6)));
                    push('s20_rrf9_top8', flat(topKIndices(rrf9, 8)));
                    push('s21_rrf10_top8', flat(topKIndices(rrf10, 8)));
                    push('s22_rrf10_top10', flat(topKIndices(rrf10, 10)));

                    push('s23_hedge10_top6', flat(topKIndices(h10Scores, 6)));
                    push('s24_hedge10_top8', flat(topKIndices(h10Scores, 8)));
                    push('s25_hedge10_top10', flat(topKIndices(h10Scores, 10)));

                    push('s26_9ai_top6_nodrop', flat(topKIndices(combo9_noDrop, 6)));
                    push('s27_9ai_top8_nodrop', flat(topKIndices(combo9_noDrop, 8)));
                    push('s28_9ai_top6_softdrop', flat(topKIndices(combo9_softDrop, 6)));
                    push('s29_9ai_top8_softdrop', flat(top8_soft));
                    push('s30_pure_nodrop', flat(pureInts.filter(n => !prevP27Set.has(n))));
                    push('s31_9ai_pure_nodrop', flat(pureInts.filter(n => !prevP27Set.has(n) && top40Mod.has(n))));

                    push('s32_9ai_top8_tiered', top8_9.map((n, i) => [n, i < 3 ? 1.5 : 1.0]));
                    push('s33_blend_9ai6_pure', blendPicks);
                    push('s34_9ai_top8_softdrop_tiered', top8_soft.map((n, i) => [n, i < 3 ? 1.5 : 1.0]));
                    push('s35_consensus_top8_votecap', top8_9.map(n => [n, votesByNum[n] >= 2 ? 1.5 : 1.0]));

                    // Update 10-expert Hedge STRICTLY AFTER outcome
                    for (let e = 0; e < 10; e++) {
                        const t6 = topKIndices(experts10[e], 6);
                        let h6 = 0;
                        for (const x of t6) h6 += p27CountInt[x];
                        hedge10[e] = Math.max(0.2, Math.min(5.0, hedge10[e] * 0.992 * Math.exp((h6 - 1.62) * 0.10)));
                    }
                }

                // Update 4-Modern Hedge STRICTLY AFTER outcome
                const modelsLo = [m1Lo, m2Lo, m3Lo, m4Lo];
                for (let m = 0; m < 4; m++) {
                    const t6 = topKIndices(modelsLo[m], 6);
                    let h6 = 0;
                    for (const x of t6) h6 += p27CountInt[x];
                    hedgeLo[m] = Math.max(0.2, Math.min(5.0, hedgeLo[m] * 0.992 * Math.exp((h6 - 1.62) * 0.12)));
                }
            }

            // Online FTRL update STRICTLY AFTER observing outcome
            for (let n = 0; n < 100; n++) {
                ftrlLo.update(loFeats[n], p27CountInt[n] > 0 ? 1 : 0, 1.0);
            }
        }

        mState.updateAfterDraw(p27Ints, specialInt);
    }

    // ==================== SUMMARIZE ACROSS ALL 4 HORIZONS ====================
    const results = STRATEGIES.map(st => {
        const arr = series[st.id];
        const s15Y = summarizeMonthlyMetrics(arr); // 2012-2026 (180m)
        const sPre = summarizeMonthlyMetrics(arr.filter(r => r.date < '2020-01-01')); // 2012-2019 (96m)
        const s7Y = summarizeMonthlyMetrics(arr.filter(r => r.date >= '2020-01-01')); // 2020-2026 (84m)
        const s3Y = summarizeMonthlyMetrics(arr.filter(r => r.date >= '2024-01-01')); // 2024-2026 (36m)
        const s26 = summarizeMonthlyMetrics(arr.filter(r => r.date >= '2026-01-01')); // 2026 (12m)
        const sLv = summarizeMonthlyMetrics(arr.filter(r => r.date >= LIVE_START));

        // Composite Monthly Consistency Score (weighted towards 7Y + 3Y + low losing month streaks, NOT overfit to 2026!)
        const consistencyScore = round2(
            (s7Y.posMonthPct * 0.40) +
            (s3Y.posMonthPct * 0.30) +
            (s7Y.monthlySharpe * 22) +
            (s3Y.monthlySharpe * 14) +
            (s7Y.zScore * 3.0) -
            (s7Y.maxLossMonths * 2.5) -
            (s3Y.maxLossMonths * 2.0)
        );
        return { ...st, consistencyScore, s15Y, sPre, s7Y, s3Y, s26, sLv };
    });

    results.sort((a, b) => b.consistencyScore - a.consistencyScore);

    console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s. Random Lo ROI baseline = ${RANDOM_LO_ROI.toFixed(2)}%`);
    console.log('\n==================== TOP 20 BY MONTHLY CONSISTENCY (7Y 2020-2026 + 3Y 2024-2026) ====================');
    console.log(
        'Rank | Strategy'.padEnd(46) +
        '| Score | 7Y(84m) +M%  ROI   z  MaxLM | 3Y(36m) +M%  ROI  P/DD MaxLM WorstM | 2026 +M%  ROI  | Pre20(96m) +M%  ROI'
    );
    console.log('-'.repeat(158));
    results.slice(0, 22).forEach((r, i) => {
        const line =
            `${String(i + 1).padStart(2)}   | ${r.name.padEnd(38)} ` +
            `| ${String(r.consistencyScore).padStart(5)} ` +
            `| ${String(r.s7Y.posMonths).padStart(2)}/${r.s7Y.totalMonths}(${String(r.s7Y.posMonthPct).padStart(4)}%) ${String(r.s7Y.roi).padStart(5)}% ${String(r.s7Y.zScore).padStart(4)}  ${String(r.s7Y.maxLossMonths).padStart(2)}m ` +
            `| ${String(r.s3Y.posMonths).padStart(2)}/${r.s3Y.totalMonths}(${String(r.s3Y.posMonthPct).padStart(4)}%) ${String(r.s3Y.roi).padStart(5)}% ${String(r.s3Y.calmar).padStart(4)}x  ${String(r.s3Y.maxLossMonths).padStart(2)}m ${String(r.s3Y.worstMonthM).padStart(6)}M ` +
            `| ${String(r.s26.posMonths).padStart(2)}/${r.s26.totalMonths} ${String(r.s26.roi).padStart(5)}% ` +
            `| ${String(r.sPre.posMonths).padStart(2)}/${r.sPre.totalMonths}(${String(r.sPre.posMonthPct).padStart(4)}%) ${String(r.sPre.roi).padStart(5)}%`;
        console.log(line);
    });

    console.log('\n==================== SORTED BY 15-YEAR FULL HORIZON (2012-2026 · 180 MONTHS) ====================');
    const by15Y = [...results].sort((a, b) => (b.s15Y.monthlySharpe - a.s15Y.monthlySharpe));
    by15Y.slice(0, 12).forEach((r, i) => {
        console.log(
            `${String(i + 1).padStart(2)}. ${r.name.padEnd(38)} | 15Y: ${r.s15Y.posMonths}/${r.s15Y.totalMonths} (${r.s15Y.posMonthPct}%) ROI ${r.s15Y.roi}% z=${r.s15Y.zScore} Sharpe=${r.s15Y.monthlySharpe} MaxLM=${r.s15Y.maxLossMonths}m | 7Y: ${r.s7Y.posMonths}/${r.s7Y.totalMonths} (${r.s7Y.posMonthPct}%) ROI ${r.s7Y.roi}%`
        );
    });

    console.log('\n==================== SORTED BY 3-YEAR (2024-2026 · 36 MONTHS) MONTHLY WIN% & SHARPE ====================');
    const by3Y = [...results].sort((a, b) => (b.s3Y.monthlySharpe - a.s3Y.monthlySharpe));
    by3Y.slice(0, 12).forEach((r, i) => {
        console.log(
            `${String(i + 1).padStart(2)}. ${r.name.padEnd(38)} | 3Y: ${r.s3Y.posMonths}/${r.s3Y.totalMonths} (${r.s3Y.posMonthPct}%) ROI ${r.s3Y.roi}% Profit ${r.s3Y.profitM}M DD ${r.s3Y.maxDDM}M P/DD ${r.s3Y.calmar}x MaxLM=${r.s3Y.maxLossMonths}m MaxLD=${r.s3Y.maxLossDays}d | 7Y: ${r.s7Y.posMonthPct}% ROI ${r.s7Y.roi}% | Live: ${r.sLv.roi}%`
        );
    });

    // Save raw research output to scratch for deep inspection
    const outPath = path.join(__dirname, '..', 'data', 'lo_monthly_research_raw.json');
    fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
    console.log(`\nSaved full results to ${outPath}`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
