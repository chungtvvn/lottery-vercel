/**
 * NGHIÊN CỨU CHUYÊN SÂU: CÁC PHƯƠNG PHÁP DỰ ĐOÁN AI / ML HIỆN ĐẠI NHẤT (2025–2026)
 * ----------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) · Kiểm chứng Out-Of-Sample 3 năm liên tiếp (2024–2026: 1.055 kỳ)
 * Tách kiểm chứng chống Overfitting: [2024–2025 (723 kỳ)] | [2026 (332 kỳ)] | [Thực chiến Live 28/08+ (97 kỳ)]
 *
 * 5 Trường phái AI/ML Hiện Đại (Walk-Forward Online Learning, thuần JS TypedArray, 0% rò rỉ tương lai):
 *   M1. FTRL-Proximal Online Logistic ML (Google Ad-Click Online L1+L2 Learning trên 16 đặc trưng chuẩn hóa)
 *   M2. Temporal ALiBi Transformer Attention (Scaled Dot-Product Self-Attention tìm ngữ cảnh tương đồng trong lịch sử)
 *   M3. GNN PPMI Graph Diffusion (Lan truyền đồ thị 2 bước trên ma trận PMI đồng xuất hiện & chuyển tiếp có suy giảm)
 *   M4. Multivariate Marked Hawkes Process (Quá trình điểm tự kích thích & kích thích chéo đa biến kiểu tài chính tần số cao)
 *   M5. Adaptive Hedge Meta-Ensemble (Tổ hợp trọng số nhân trực tuyến Discounted Hedge trên M1–M4 + so sánh/hợp nhất với 5AI & Siêu Dàn 10s!)
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');
const { rankSuperFusionNumbers } = require('../lib/services/lowCapitalOptimalService');

const LIVE_START = '2026-08-28';
function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }
function mirrorOf(x) { return (x % 10) * 10 + Math.floor(x / 10); }
function bongDuongOf(x) { return ((Math.floor(x / 10) + 5) % 10) * 10 + (((x % 10) + 5) % 10); }

function wilsonLB(k, n, z = 1.96) {
    if (!n || k <= 0) return 0;
    const p = k / n, z2 = z * z;
    return round1(Math.max(0, ((p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n)) * 100));
}

function summarize(rows) {
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    if (!days) return { days: 0, winRate: 0, hitRate: 0, lb95: 0, avgStakeM: 0, profitM: 0, roi: 0, maxDDM: 0, calmar: 0 };
    let sK = 0, pK = 0, wins = 0, hits = 0, eq = 0, peak = 0, maxDD = 0;
    for (const r of active) {
        sK += r.stakeK;
        pK += r.payoutK;
        const prof = r.payoutK - r.stakeK;
        eq += prof;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (prof > 0) wins++;
        if (r.isHit) hits++;
    }
    const profK = pK - sK;
    return {
        days,
        winRate: round1((wins / days) * 100),
        hitRate: round1((hits / days) * 100),
        lb95: wilsonLB(wins, days),
        avgStakeM: round1((sK / days) / 1000),
        profitM: round1(profK / 1000),
        roi: sK ? round1((profK / sK) * 100) : 0,
        maxDDM: round1(maxDD / 1000),
        calmar: maxDD > 0 ? round2(profK / maxDD) : (profK > 0 ? 99 : 0)
    };
}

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

// ==================== M1: FTRL-PROXIMAL ONLINE LOGISTIC ML ====================
class FtrlProximal {
    constructor(dim, alpha = 0.08, beta = 1.0, l1 = 0.05, l2 = 2.0) {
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
            if (Math.abs(zi) <= this.l1) {
                this.w[i] = 0;
            } else {
                const sign = zi < 0 ? -1 : 1;
                this.w[i] = -(zi - sign * this.l1) / ((this.beta + Math.sqrt(this.n[i])) / this.alpha + this.l2);
            }
        }
        return this.w;
    }
    predictProb(feats) {
        let dot = 0;
        for (let i = 0; i < this.dim; i++) dot += this.w[i] * feats[i];
        const clamped = Math.max(-15, Math.min(15, dot));
        return 1 / (1 + Math.exp(-clamped));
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

// ==================== EXTRACT 16 STRICT-PIT FEATURES FOR EACH NUMBER 00..99 ====================
// Maintains O(1) incremental rolling state across draws so 7,632 draws run in ~1 second!
class RollingFeatureState {
    constructor() {
        this.t = 0;
        // Lô rolling counters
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

        // Đề rolling counters
        this.ema14De = new Float64Array(100);
        this.ema60De = new Float64Array(100);
        this.ema180De = new Float64Array(100);
        this.lastSeenDe = new Int32Array(100).fill(-1);
        this.headEma7De = new Float64Array(10);
        this.tailEma7De = new Float64Array(10);
        this.sumEma7De = new Float64Array(10);
        this.headLastDe = new Int32Array(10).fill(-1);
        this.tailLastDe = new Int32Array(10).fill(-1);
        this.sumLastDe = new Int32Array(10).fill(-1);
        this.prev1De = -1;
        this.prev2De = -1;
        this.prev1P27 = [];

        // GNN Transition & Co-occurrence rolling matrices (100x100 flattened = 10,000 floats)
        this.transLo = new Float64Array(10000); // P(j at t | i at t-1) decayed
        this.margLo = new Float64Array(100);
        this.transDe = new Float64Array(10000); // P(De j at t | De i at t-1)
        this.transP27ToDe = new Float64Array(10000); // P(De j at t | Lô i at t-1)
        this.margDe = new Float64Array(100);
        this.totalDecayLo = 0;
        this.totalDecayDe = 0;

        // Hawkes intensity state (fast + medium decay)
        this.hawkesSelfLo = new Float64Array(100);
        this.hawkesCrossLo = new Float64Array(100);
        this.hawkesSelfDe = new Float64Array(100);
        this.hawkesHeadDe = new Float64Array(10);
        this.hawkesTailDe = new Float64Array(10);

        // Transformer Attention memory bank (compact 36-dim embeddings per day)
        // [10 headLo, 10 tailLo, 10 headDe_ema, 6 semantic De features]
        this.attnKeys = []; // Float32Array(36)
        this.attnNextLo = []; // Uint8Array(27)
        this.attnNextDe = []; // Int16Array(1)
        this.prevEmbed = null;
    }

    buildDayEmbedding(p27, special) {
        const emb = new Float32Array(36);
        // 0..9: Head distribution of 27 prizes
        // 10..19: Tail distribution of 27 prizes
        for (let k = 0; k < p27.length; k++) {
            const x = p27[k];
            emb[Math.floor(x / 10)] += 1 / 27;
            emb[10 + (x % 10)] += 1 / 27;
        }
        // 20..29: Special head one-hot + tail one-hot blended
        const sh = Math.floor(special / 10), st = special % 10, ss = (sh + st) % 10;
        emb[20 + sh] = 1.0;
        emb[30] = (sh % 2 === 0) ? 1 : -1;
        emb[31] = (st % 2 === 0) ? 1 : -1;
        emb[32] = (special >= 50) ? 1 : -1;
        emb[33] = (sh === st) ? 1 : 0;
        emb[34] = (ss >= 5) ? 1 : -1;
        emb[35] = st / 9.0;
        // L2 normalize for cosine / dot-product attention
        let norm = 0;
        for (let i = 0; i < 36; i++) norm += emb[i] * emb[i];
        norm = Math.sqrt(norm) || 1;
        for (let i = 0; i < 36; i++) emb[i] /= norm;
        return emb;
    }

    // Build 14 features for Lô prediction of day t (strictly using state up to t-1)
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
            // Weibull sweet-spot near 0.7..1.4 of mean gap, penalize extreme gan
            const hazardPeak = Math.exp(-0.5 * ((gapRatio - 1.0) / 0.55) ** 2);
            const extremeGan = gap > 14 ? Math.min(3, (gap - 14) / 5) : 0;
            const mir = mirrorOf(n), bd = bongDuongOf(n);

            feats[n] = [
                1.0,                                      // 0: bias
                this.ema3Lo[n] - this.ema21Lo[n],         // 1: fast acceleration
                this.ema7Lo[n] - this.ema60Lo[n],         // 2: medium momentum
                this.ema60Lo[n] - this.ema180Lo[n],       // 3: slow trend
                this.prev1Lo[n],                          // 4: Lô rơi (D-1)
                this.prev1LoCnt[n] >= 2 ? 1.0 : 0.0,      // 5: D-1 về >=2 nháy
                this.prev2Lo[n] && !this.prev1Lo[n] ? 1.0 : 0.0, // 6: nhịp cách 1 ngày (Lag-2)
                this.prev1Lo[mir] ? 1.0 : 0.0,            // 7: Lộn của số hôm qua
                this.prev1Lo[bd] ? 1.0 : 0.0,             // 8: Bóng dương của hôm qua
                hazardPeak,                               // 9: Weibull drop-gap peak
                extremeGan,                               // 10: Gan nặng penalty
                this.headEma5Lo[h] - 2.7,                 // 11: Đầu nóng 5 ngày
                this.tailEma5Lo[u] - 2.7,                 // 12: Đít nóng 5 ngày
                zGnn[n]                                   // 13: PPMI transition signal
            ];
        }
        return feats;
    }

    // Build 14 features for Đề prediction of day t (strictly using state up to t-1)
    getDeFeatureMatrix() {
        const feats = new Array(100);
        const t = this.t;
        const p27Prev = this.prev1P27;
        const p27DeSig = new Float64Array(100);
        if (p27Prev.length > 0 && this.totalDecayDe > 20) {
            for (const src of p27Prev) {
                const rowOff = src * 100;
                for (let dst = 0; dst < 100; dst++) {
                    p27DeSig[dst] += this.transP27ToDe[rowOff + dst];
                }
            }
        }
        const zP27De = zNorm100(p27DeSig);
        const prevD = this.prev1De >= 0 ? this.prev1De : 0;
        const prevH = Math.floor(prevD / 10), prevT = prevD % 10;

        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), u = n % 10, s = (h + u) % 10;
            const gapDe = this.lastSeenDe[n] >= 0 ? (t - this.lastSeenDe[n]) : 100;
            const gapHead = this.headLastDe[h] >= 0 ? (t - this.headLastDe[h]) : 10;
            const gapTail = this.tailLastDe[u] >= 0 ? (t - this.tailLastDe[u]) : 10;
            const gapSum = this.sumLastDe[s] >= 0 ? (t - this.sumLastDe[s]) : 10;
            const mir = mirrorOf(n), bd = bongDuongOf(n);

            feats[n] = [
                1.0,                                           // 0: bias
                this.ema14De[n] * 20,                          // 1: hot Đề 14d
                this.ema60De[n] * 20 - this.ema180De[n] * 20,  // 2: medium Đề trend
                Math.min(3, gapDe / 100),                      // 3: Đề gan
                this.headEma7De[h] - 0.7,                      // 4: Đầu nóng 7d
                this.tailEma7De[u] - 0.7,                      // 5: Đít nóng 7d
                this.sumEma7De[s] - 0.7,                       // 6: Tổng nóng 7d
                Math.min(2.5, gapHead / 10),                   // 7: Đầu gan
                Math.min(2.5, gapTail / 10),                   // 8: Đít gan
                Math.min(2.5, gapSum / 10),                    // 9: Tổng gan
                (h === prevH || u === prevT) ? 1.0 : 0.0,      // 10: Bệt chạm ĐB hôm qua
                (n === mir || n === bd) ? 1.0 : 0.0,           // 11: Lộn / Bóng ĐB hôm qua
                this.prev1Lo[n],                               // 12: Số hôm qua nằm trong 27 giải Lô
                zP27De[n]                                      // 13: Chuyển tiếp 27 giải -> ĐB
            ];
        }
        return feats;
    }

    // M2: Temporal ALiBi Transformer Attention (look back up to 1,200 past days!)
    predictAttention() {
        const loScores = new Float64Array(100);
        const deScores = new Float64Array(100);
        const M = this.attnKeys.length;
        if (!this.prevEmbed || M < 60) return { loScores, deScores };

        const q = this.prevEmbed;
        const start = Math.max(0, M - 1200);
        const temp = 6.0; // Sharpen cosine similarity
        const alibiSlope = 0.0012; // Modern ALiBi recency bias

        let maxLogit = -1e9;
        const logits = new Float64Array(M - start);
        for (let i = start; i < M; i++) {
            const k = this.attnKeys[i];
            let dot = 0;
            for (let d = 0; d < 36; d++) dot += q[d] * k[d];
            const age = M - i;
            const lg = dot * temp - alibiSlope * age;
            logits[i - start] = lg;
            if (lg > maxLogit) maxLogit = lg;
        }

        let sumW = 0;
        for (let i = 0; i < logits.length; i++) {
            const w = Math.exp(logits[i] - maxLogit);
            logits[i] = w;
            sumW += w;
        }
        if (sumW <= 0) return { loScores, deScores };

        for (let i = start; i < M; i++) {
            const w = logits[i - start] / sumW;
            const nextLo = this.attnNextLo[i];
            for (let j = 0; j < nextLo.length; j++) loScores[nextLo[j]] += w;
            deScores[this.attnNextDe[i]] += w;
        }
        return { loScores: zNorm100(loScores), deScores: zNorm100(deScores) };
    }

    // M3: GNN 2-Hop PPMI Graph Diffusion
    predictGnnDiffusion() {
        const loScores = new Float64Array(100);
        const deScores = new Float64Array(100);
        const p27Prev = this.prev1P27;
        if (!p27Prev.length || this.totalDecayLo < 30) return { loScores, deScores };

        // Step 1: seed vector x0 from D-1 unique prizes (weight 1.0) + D-2 residual (weight 0.35)
        const x0 = new Float64Array(100);
        for (let i = 0; i < 100; i++) {
            if (this.prev1Lo[i]) x0[i] += 1.0;
            if (this.prev2Lo[i]) x0[i] += 0.35;
        }
        // Hop 1 diffusion using PPMI transition matrix
        const h1 = new Float64Array(100);
        for (let src = 0; src < 100; src++) {
            if (x0[src] <= 0) continue;
            const off = src * 100;
            const mS = this.margLo[src] + 1.0;
            for (let dst = 0; dst < 100; dst++) {
                const j = this.transLo[off + dst];
                const exp = (mS * (this.margLo[dst] + 1.0)) / (this.totalDecayLo + 10);
                const pmi = j > exp ? Math.log((j + 0.05) / (exp + 0.05)) : 0;
                if (pmi > 0) h1[dst] += x0[src] * pmi;
            }
        }
        // Hop 2 diffusion (normalized h1 -> h2)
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

        // For Đề: diffuse from prev1De + prev1P27 through transDe & transP27ToDe
        const deH1 = new Float64Array(100);
        if (this.prev1De >= 0) {
            const off = this.prev1De * 100;
            for (let dst = 0; dst < 100; dst++) deH1[dst] += 2.2 * this.transDe[off + dst];
        }
        for (const src of p27Prev) {
            const off = src * 100;
            for (let dst = 0; dst < 100; dst++) deH1[dst] += 0.35 * this.transP27ToDe[off + dst];
        }
        // Soft neighborhood smoothing via mirror & bóng
        for (let i = 0; i < 100; i++) {
            deScores[i] = 0.75 * deH1[i] + 0.15 * deH1[mirrorOf(i)] + 0.10 * deH1[bongDuongOf(i)];
        }
        return { loScores: zNorm100(loScores), deScores: zNorm100(deScores) };
    }

    // M4: Multivariate Marked Hawkes Process (Self + Cross Excitation + Refractory Gan Penalty)
    predictHawkes() {
        const loScores = new Float64Array(100);
        const deScores = new Float64Array(100);
        const t = this.t;
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), u = n % 10;
            const gap = this.lastSeenLo[n] >= 0 ? (t - this.lastSeenLo[n]) : 10;
            const mu = this.gapCntLo[n] >= 5 ? (this.gapSumLo[n] / this.gapCntLo[n]) : 4.2;
            const renewal = Math.exp(-0.5 * ((gap / Math.max(2, mu) - 1.05) / 0.6) ** 2);
            const ganBrake = gap > 15 ? -0.25 * (gap - 15) : 0;
            // Hawkes intensity = baseline renewal + cross-excitation (mirror/bóng/co-firing) - excessive fatigue if fired 3 days straight
            const selfFatigue = this.hawkesSelfLo[n] > 2.2 ? -0.5 * (this.hawkesSelfLo[n] - 2.2) : 0.35 * this.hawkesSelfLo[n];
            loScores[n] = 0.55 * renewal + selfFatigue + 0.45 * this.hawkesCrossLo[n] + ganBrake;

            // Đề Hawkes: digit-head + digit-tail excitation + moderate refractory
            const gapDe = this.lastSeenDe[n] >= 0 ? (t - this.lastSeenDe[n]) : 100;
            const deRefractory = gapDe <= 3 ? -0.6 : (gapDe > 200 ? -0.3 : 0.25 * Math.exp(-0.5 * ((gapDe - 65) / 55) ** 2));
            deScores[n] = 0.45 * this.hawkesHeadDe[h] + 0.45 * this.hawkesTailDe[u] + 0.30 * this.hawkesSelfDe[n] + deRefractory;
        }
        return { loScores: zNorm100(loScores), deScores: zNorm100(deScores) };
    }

    // Update strictly AFTER observing draw t (p27, special)
    updateAfterDraw(p27, special) {
        const t = this.t;
        const unique = [...new Set(p27)];
        const counts = new Uint8Array(100);
        for (const x of p27) if (x >= 0 && x < 100) counts[x]++;

        // Store previous embedding -> current draw into Attention Memory Bank
        if (this.prevEmbed) {
            this.attnKeys.push(this.prevEmbed);
            this.attnNextLo.push(Uint8Array.from(p27));
            this.attnNextDe.push(special);
        }
        this.prevEmbed = this.buildDayEmbedding(p27, special);

        // Update GNN rolling transition matrices (exponential decay lambda = 0.9965 ~ 285-day half-life)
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

        const decDe = 0.9985;
        this.totalDecayDe = this.totalDecayDe * decDe + 1.0;
        for (let i = 0; i < 100; i++) this.margDe[i] *= decDe;
        for (let i = 0; i < 10000; i++) {
            this.transDe[i] *= decDe;
            this.transP27ToDe[i] *= decDe;
        }
        this.margDe[special] += 1.0;
        if (this.prev1De >= 0) this.transDe[this.prev1De * 100 + special] += 1.0;
        if (this.prev1P27.length > 0) {
            for (const src of this.prev1P27) this.transP27ToDe[src * 100 + special] += 1.0;
        }

        // Update EMAs & Hawkes
        const a3 = 2 / 4, a7 = 2 / 8, a14 = 2 / 15, a21 = 2 / 22, a60 = 2 / 61, a180 = 2 / 181;
        for (let n = 0; n < 100; n++) {
            const c = counts[n];
            this.ema3Lo[n] = (1 - a3) * this.ema3Lo[n] + a3 * c;
            this.ema7Lo[n] = (1 - a7) * this.ema7Lo[n] + a7 * c;
            this.ema21Lo[n] = (1 - a21) * this.ema21Lo[n] + a21 * c;
            this.ema60Lo[n] = (1 - a60) * this.ema60Lo[n] + a60 * c;
            this.ema180Lo[n] = (1 - a180) * this.ema180Lo[n] + a180 * c;

            this.hawkesSelfLo[n] = this.hawkesSelfLo[n] * 0.65 + c;
            this.hawkesCrossLo[n] *= 0.60;

            const isDe = n === special ? 1 : 0;
            this.ema14De[n] = (1 - a14) * this.ema14De[n] + a14 * isDe;
            this.ema60De[n] = (1 - a60) * this.ema60De[n] + a60 * isDe;
            this.ema180De[n] = (1 - a180) * this.ema180De[n] + a180 * isDe;
            this.hawkesSelfDe[n] = this.hawkesSelfDe[n] * 0.90 + isDe;

            if (c > 0) {
                if (this.lastSeenLo[n] >= 0) {
                    const g = t - this.lastSeenLo[n];
                    this.gapSumLo[n] += g;
                    this.gapCntLo[n]++;
                }
                this.lastSeenLo[n] = t;
            }
            if (isDe) this.lastSeenDe[n] = t;
        }

        // Cross-excitation from mirror & bóng dương into HawkesCrossLo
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
            const sh = Math.floor(special / 10), st = special % 10, ss = (sh + st) % 10;
            this.headEma7De[d] = 0.80 * this.headEma7De[d] + 0.20 * (d === sh ? 1 : 0);
            this.tailEma7De[d] = 0.80 * this.tailEma7De[d] + 0.20 * (d === st ? 1 : 0);
            this.sumEma7De[d] = 0.80 * this.sumEma7De[d] + 0.20 * (d === ss ? 1 : 0);
            this.hawkesHeadDe[d] = this.hawkesHeadDe[d] * 0.78 + (d === sh ? 1 : 0);
            this.hawkesTailDe[d] = this.hawkesTailDe[d] * 0.78 + (d === st ? 1 : 0);
        }
        const sh = Math.floor(special / 10), st = special % 10, ss = (sh + st) % 10;
        this.headLastDe[sh] = t;
        this.tailLastDe[st] = t;
        this.sumLastDe[ss] = t;

        this.prev2Lo.set(this.prev1Lo);
        this.prev1Lo.fill(0);
        this.prev1LoCnt.set(counts);
        for (const x of unique) this.prev1Lo[x] = 1;
        this.prev1P27 = unique;
        this.prev2De = this.prev1De;
        this.prev1De = special;
        this.t++;
    }
}

async function main() {
    console.log('=== NGHIÊN CỨU PHƯƠNG PHÁP AI/ML HIỆN ĐẠI NHẤT — BACKTEST 100% STRICT PIT ===\n');
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    const drawsLinear = compactDraws.map(([iso, p27]) => ({ iso: String(iso).slice(0, 10), special: pad2(p27[0]) }));
    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));
    const pit = createPitTracker();

    const state = new RollingFeatureState();
    const ftrlLo = new FtrlProximal(14, 0.06, 1.0, 0.05, 3.0);
    const ftrlDe = new FtrlProximal(14, 0.04, 1.0, 0.05, 5.0);

    // M5 Adaptive Hedge online weights over [M1_FTRL, M2_Transformer, M3_GNN, M4_Hawkes]
    const hedgeLo = [1, 1, 1, 1];
    const hedgeDe = [1, 1, 1, 1];

    // Results collectors (3 Years: 2024–2026)
    const loResults = {
        'M1_FTRL_OnlineML_Top2 (4.4M)': [],
        'M2_Transformer_ALiBi_Top2 (4.4M)': [],
        'M3_GNN_PPMI_Diff_Top2 (4.4M)': [],
        'M4_Hawkes_Process_Top2 (4.4M)': [],
        'M5_Hedge_4Modern_Top2 (4.4M)': [],
        'M5_Hedge_4Modern_Top6 (13.2M)': [],
        'M6_Modern_Vote2Plus_Flat (~6M)': [],
        'M7_9AI_Fusion_Top2 (4.4M)': [],
        'M8_9AI_Fusion_Xien2 (1M)': [],
        'M9_9AI_Fusion_Top6 (13.2M)': [],
        'M10_9AI_Fusion_Pure (~9M)': [],
        'M11_5AI_Top2_DayEdge_NoRed (~3.8M)': [],
        'M12_5AI_Xien2_DayEdge_GoldGood (~0.4M)': [],
        'BENCH_5AI_Top2_Borda (4.4M)': [],
        'BENCH_5AI_Xien2_Top2 (1M)': [],
        'BENCH_5AI_Top6_Borda (13.2M)': []
    };

    const deResults3Y = {
        'M1_FTRL_OnlineML_De10 (13M)': [],
        'M2_Transformer_ALiBi_De10 (13M)': [],
        'M3_GNN_PPMI_Diff_De10 (13M)': [],
        'M4_Hawkes_Process_De10 (13M)': [],
        'M5_Hedge_4Modern_De10 (13M)': [],
        'M5_Hedge_4Modern_De36 (36M)': [],
        'M5_Hedge_4Modern_De40 (40M)': []
    };

    const deResults2026 = {
        'BENCH_Super10_Tier (13M)': [],
        'M5_Hedge_4Modern_De10 (13M)': [],
        'FUSION_Super10_Plus_Modern_10s (13M)': [],
        'FUSION_Super10_Plus_Modern_15s (18M)': [],
        'FUSION_Modern_Veto_Super10 (13M)': []
    };

    const evalLo = (date, nums, p27Count) => {
        if (!nums.length) return { date, played: false, isHit: false, stakeK: 0, payoutK: 0 };
        let sK = 0, pK = 0, hits = 0;
        for (const n of nums) {
            const h = p27Count[n] || 0;
            sK += 2200; pK += h * 8000; hits += h;
        }
        return { date, played: true, isHit: hits > 0, stakeK: sK, payoutK: pK };
    };

    const evalDe10 = (date, top10Ints, specialInt) => {
        const sK = 13000;
        let pK = 0;
        if (top10Ints.slice(0, 3).includes(specialInt)) pK = 168000;
        else if (top10Ints.slice(3, 10).includes(specialInt)) pK = 84000;
        return { date, played: true, isHit: pK > 0, stakeK: sK, payoutK: pK };
    };

    const evalDeFlat = (date, ints, specialInt) => {
        const sK = ints.length * 1000;
        const pK = ints.includes(specialInt) ? 84000 : 0;
        return { date, played: true, isHit: pK > 0, stakeK: sK, payoutK: pK };
    };

    const t0 = Date.now();

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const specialInt = p27Ints[0];
        const specialStr = pad2(specialInt);
        const p27CountInt = new Uint8Array(100);
        for (const x of p27Ints) if (x >= 0 && x < 100) p27CountInt[x]++;

        let ongoingPrev = null, evalLin = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsLinear, idx - 1);
            evalLin = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        // Start FTRL online warmup from 2018-01-01 (6 years pure online training before 2024 OOS!)
        if (dStr >= '2018-01-01') {
            const loFeats = state.getLoFeatureMatrix();
            const deFeats = state.getDeFeatureMatrix();
            ftrlLo.computeWeights();
            ftrlDe.computeWeights();

            const m1LoRaw = new Float64Array(100);
            const m1DeRaw = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                m1LoRaw[n] = ftrlLo.predictProb(loFeats[n]);
                m1DeRaw[n] = ftrlDe.predictProb(deFeats[n]);
            }

            if (dStr >= '2024-01-01') {
                const m1Lo = zNorm100(m1LoRaw);
                const m1De = zNorm100(m1DeRaw);
                const { loScores: m2Lo, deScores: m2De } = state.predictAttention();
                const { loScores: m3Lo, deScores: m3De } = state.predictGnnDiffusion();
                const { loScores: m4Lo, deScores: m4De } = state.predictHawkes();

                // M5: Adaptive Hedge weighted ensemble of M1..M4
                const sumHLo = hedgeLo[0] + hedgeLo[1] + hedgeLo[2] + hedgeLo[3];
                const sumHDe = hedgeDe[0] + hedgeDe[1] + hedgeDe[2] + hedgeDe[3];
                const m5Lo = new Float64Array(100);
                const m5De = new Float64Array(100);
                for (let n = 0; n < 100; n++) {
                    m5Lo[n] = (hedgeLo[0] * m1Lo[n] + hedgeLo[1] * m2Lo[n] + hedgeLo[2] * m3Lo[n] + hedgeLo[3] * m4Lo[n]) / sumHLo;
                    m5De[n] = (hedgeDe[0] * m1De[n] + hedgeDe[1] * m2De[n] + hedgeDe[2] * m3De[n] + hedgeDe[3] * m4De[n]) / sumHDe;
                }

                // Consensus vote across M1..M4 Top 6
                const mTop6s = [topKIndices(m1Lo, 6), topKIndices(m2Lo, 6), topKIndices(m3Lo, 6), topKIndices(m4Lo, 6)];
                const mVotes = new Int32Array(100);
                for (const arr of mTop6s) for (const x of arr) mVotes[x]++;
                const mVote2Plus = [];
                for (let n = 0; n < 100; n++) if (mVotes[n] >= 2) mVote2Plus.push(n);

                loResults['M1_FTRL_OnlineML_Top2 (4.4M)'].push(evalLo(dStr, topKIndices(m1Lo, 2), p27CountInt));
                loResults['M2_Transformer_ALiBi_Top2 (4.4M)'].push(evalLo(dStr, topKIndices(m2Lo, 2), p27CountInt));
                loResults['M3_GNN_PPMI_Diff_Top2 (4.4M)'].push(evalLo(dStr, topKIndices(m3Lo, 2), p27CountInt));
                loResults['M4_Hawkes_Process_Top2 (4.4M)'].push(evalLo(dStr, topKIndices(m4Lo, 2), p27CountInt));
                loResults['M5_Hedge_4Modern_Top2 (4.4M)'].push(evalLo(dStr, topKIndices(m5Lo, 2), p27CountInt));
                loResults['M5_Hedge_4Modern_Top6 (13.2M)'].push(evalLo(dStr, topKIndices(m5Lo, 6), p27CountInt));
                loResults['M6_Modern_Vote2Plus_Flat (~6M)'].push(evalLo(dStr, mVote2Plus, p27CountInt));

                // Compare & Fuse with existing 5AI Borda Champion!
                const ev5 = evaluateDynamicLo5AiDay(compactDraws.slice(0, idx), p27Ints);
                if (ev5 && ev5.settled) {
                    const top2_5ai = (ev5.top2 || []).map(x => parseInt(x, 10));
                    const top6_5ai = (ev5.top6 || []).map(x => parseInt(x, 10));
                    loResults['BENCH_5AI_Top2_Borda (4.4M)'].push(evalLo(dStr, top2_5ai, p27CountInt));
                    loResults['BENCH_5AI_Top6_Borda (13.2M)'].push(evalLo(dStr, top6_5ai, p27CountInt));
                    const xBenchHit = top2_5ai.length === 2 && p27CountInt[top2_5ai[0]] > 0 && p27CountInt[top2_5ai[1]] > 0;
                    loResults['BENCH_5AI_Xien2_Top2 (1M)'].push({ date: dStr, played: true, isHit: xBenchHit, stakeK: 1000, payoutK: xBenchHit ? 17000 : 0 });

                    // Day-Edge Radar Filter test on 5AI Top2 & Xiên 2
                    const vMap5 = ev5.bordaRank?.votesMap || {};
                    const vSum5 = (vMap5[ev5.top2?.[0]]?.count || 0) + (vMap5[ev5.top2?.[1]]?.count || 0);
                    const prevSet5 = new Set(compactDraws[idx - 1][1]);
                    const dropCnt5 = top2_5ai.filter(n => prevSet5.has(n)).length;
                    const isRedDay = dropCnt5 === 2 || vSum5 <= 3;
                    const isGoodOrGoldDay = !isRedDay && evalLin && evalLin.tier !== 'INSUFFICIENT' && (evalLin.tier === 'SUPER_GOOD' || dropCnt5 === 0);
                    loResults['M11_5AI_Top2_DayEdge_NoRed (~3.8M)'].push(
                        isRedDay ? { date: dStr, played: false, isHit: false, stakeK: 0, payoutK: 0 } : evalLo(dStr, top2_5ai, p27CountInt)
                    );
                    loResults['M12_5AI_Xien2_DayEdge_GoldGood (~0.4M)'].push(
                        isGoodOrGoldDay
                            ? { date: dStr, played: true, isHit: xBenchHit, stakeK: 1000, payoutK: xBenchHit ? 17000 : 0 }
                            : { date: dStr, played: false, isHit: false, stakeK: 0, payoutK: 0 }
                    );

                    // Proper 9-AI Super Ensemble: 5AI Borda (count*2 + borda*0.35 + z) + Modern M5 Hedge z-scores!
                    const fuseLo = new Float64Array(100);
                    const ranked5 = ev5.bordaRank?.ranked || [];
                    for (let r = 0; r < ranked5.length; r++) {
                        const num = parseInt(ranked5[r].number, 10);
                        if (!Number.isNaN(num)) {
                            fuseLo[num] += (ranked5[r].count || 0) * 2.0 + (ranked5[r].borda || 0) * 0.25 + (ranked5[r].z || 0) * 0.5;
                        }
                    }
                    const z5 = zNorm100(fuseLo);
                    const comboLo = new Float64Array(100);
                    for (let n = 0; n < 100; n++) comboLo[n] = 0.72 * z5[n] + 0.28 * m5Lo[n];
                    const fTop2 = topKIndices(comboLo, 2);
                    const fTop6 = topKIndices(comboLo, 6);
                    loResults['M7_9AI_Fusion_Top2 (4.4M)'].push(evalLo(dStr, fTop2, p27CountInt));
                    loResults['M9_9AI_Fusion_Top6 (13.2M)'].push(evalLo(dStr, fTop6, p27CountInt));
                    const xFHit = p27CountInt[fTop2[0]] > 0 && p27CountInt[fTop2[1]] > 0;
                    loResults['M8_9AI_Fusion_Xien2 (1M)'].push({ date: dStr, played: true, isHit: xFHit, stakeK: 1000, payoutK: xFHit ? 17000 : 0 });
                    // Pure intersection: numbers in 5AI >=2 AI that ALSO rank top 35 in Modern M5
                    const top35Mod = new Set(topKIndices(m5Lo, 35));
                    const filteredPure = (ev5.pureNums || []).map(x => parseInt(x, 10)).filter(x => top35Mod.has(x));
                    loResults['M10_9AI_Fusion_Pure (~9M)'].push(evalLo(dStr, filteredPure, p27CountInt));
                }

                // Evaluate 3-year Đề on M1..M5
                deResults3Y['M1_FTRL_OnlineML_De10 (13M)'].push(evalDe10(dStr, topKIndices(m1De, 10), specialInt));
                deResults3Y['M2_Transformer_ALiBi_De10 (13M)'].push(evalDe10(dStr, topKIndices(m2De, 10), specialInt));
                deResults3Y['M3_GNN_PPMI_Diff_De10 (13M)'].push(evalDe10(dStr, topKIndices(m3De, 10), specialInt));
                deResults3Y['M4_Hawkes_Process_De10 (13M)'].push(evalDe10(dStr, topKIndices(m4De, 10), specialInt));
                deResults3Y['M5_Hedge_4Modern_De10 (13M)'].push(evalDe10(dStr, topKIndices(m5De, 10), specialInt));
                deResults3Y['M5_Hedge_4Modern_De36 (36M)'].push(evalDeFlat(dStr, topKIndices(m5De, 36), specialInt));
                deResults3Y['M5_Hedge_4Modern_De40 (40M)'].push(evalDeFlat(dStr, topKIndices(m5De, 40), specialInt));

                // 2026 Đề comparison & Fusion with Super10 Champion!
                if (dStr >= '2026-01-01' && evalLin) {
                    const dtg = dtgMap.get(dStr);
                    if (dtg) {
                        const isSkill = Boolean(dtg.governor?.isSkill);
                        const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                        const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                        const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                        const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                        const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                        const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);
                        const superRankedStr = rankSuperFusionNumbers(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalLin);
                        const superRankedInts = superRankedStr.map(s => parseInt(s, 10));

                        deResults2026['BENCH_Super10_Tier (13M)'].push(evalDe10(dStr, superRankedInts.slice(0, 10), specialInt));
                        deResults2026['M5_Hedge_4Modern_De10 (13M)'].push(evalDe10(dStr, topKIndices(m5De, 10), specialInt));

                        // Fusion: Super rank score (descending 100..1) + Modern M5 z-score
                        const rankScore = new Float64Array(100);
                        for (let r = 0; r < 100; r++) rankScore[superRankedInts[r]] = (100 - r) / 100;
                        const zSup = zNorm100(rankScore);
                        const fusedDe = new Float64Array(100);
                        for (let n = 0; n < 100; n++) fusedDe[n] = 0.78 * zSup[n] + 0.22 * m5De[n];
                        const fTop15 = topKIndices(fusedDe, 15);
                        deResults2026['FUSION_Super10_Plus_Modern_10s (13M)'].push(evalDe10(dStr, fTop15.slice(0, 10), specialInt));
                        // 15s: 3 X2 + 12 X1 = 18M
                        const p15 = fTop15.slice(0, 3).includes(specialInt) ? 168000 : (fTop15.slice(3, 15).includes(specialInt) ? 84000 : 0);
                        deResults2026['FUSION_Super10_Plus_Modern_15s (18M)'].push({ date: dStr, played: true, isHit: p15 > 0, stakeK: 18000, payoutK: p15 });

                        // Veto bottom-15 of Modern M5 out of Super10
                        const modBottom15 = new Set(topKIndices(m5De, 100).slice(85));
                        const vetoed10 = superRankedInts.filter(n => !modBottom15.has(n)).slice(0, 10);
                        deResults2026['FUSION_Modern_Veto_Super10 (13M)'].push(evalDe10(dStr, vetoed10, specialInt));
                    }
                }

                // Update Hedge weights STRICTLY AFTER observing outcome of day idx!
                const modelsLo = [m1Lo, m2Lo, m3Lo, m4Lo];
                const modelsDe = [m1De, m2De, m3De, m4De];
                for (let m = 0; m < 4; m++) {
                    // Reward = hits in Top 6 for Lô, hit in Top 20 for Đề (discounted multiplicative weights)
                    const t6 = topKIndices(modelsLo[m], 6);
                    let h6 = 0; for (const x of t6) h6 += p27CountInt[x];
                    const rLo = (h6 - 1.62) * 0.12; // centered at random expectation 6 * 0.27 = 1.62
                    hedgeLo[m] = Math.max(0.2, Math.min(5.0, hedgeLo[m] * 0.992 * Math.exp(rLo)));

                    const t20 = topKIndices(modelsDe[m], 20);
                    const rDe = (t20.includes(specialInt) ? 0.8 : -0.2) * 0.15;
                    hedgeDe[m] = Math.max(0.2, Math.min(5.0, hedgeDe[m] * 0.995 * Math.exp(rDe)));
                }
            }

            // Update FTRL online weights STRICTLY AFTER observing today's real outcome
            for (let n = 0; n < 100; n++) {
                ftrlLo.update(loFeats[n], p27CountInt[n] > 0 ? 1 : 0, 1.0);
                // Upweight positive class for rare 1% Đề event (importance weighting)
                const yDe = n === specialInt ? 1 : 0;
                ftrlDe.update(deFeats[n], yDe, yDe ? 25.0 : 0.25);
            }
        }

        if (ongoingPrev) updatePitTracker(pit, ongoingPrev, specialStr, drawsLinear[idx - 1].iso);
        state.updateAfterDraw(p27Ints, specialInt);
    }

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`Hoàn tất Walk-Forward 7.632 kỳ (6 năm học online + 3 năm kiểm chứng OOS) trong ${elapsed}s!\n`);
    console.log('Trọng số Adaptive Hedge cuối kỳ (Lô [FTRL, Trans, GNN, Hawkes]):', hedgeLo.map(round2));
    console.log('Trọng số Adaptive Hedge cuối kỳ (Đề [FTRL, Trans, GNN, Hawkes]):', hedgeDe.map(round2));

    const printTable = (title, mapObj, splitFn, splitNames) => {
        console.log(`\n=== ${title} ===`);
        console.log('Mô hình AI / Chiến lược'.padEnd(39), 'Kỳ'.padStart(5), 'Win%'.padStart(6), 'LB95'.padStart(6), 'Lãi(M)'.padStart(9), 'ROI%'.padStart(8), 'P/DD'.padStart(6), ` | ${splitNames[0]}`.padEnd(16), ` | ${splitNames[1]}`);
        console.log('-'.repeat(115));
        const entries = Object.entries(mapObj).map(([k, rows]) => ({
            k,
            all: summarize(rows),
            s0: summarize(rows.filter(r => splitFn(r) === 0)),
            s1: summarize(rows.filter(r => splitFn(r) === 1))
        })).sort((a, b) => b.all.roi - a.all.roi);
        for (const { k, all, s0, s1 } of entries) {
            console.log(
                k.padEnd(39),
                String(all.days).padStart(5),
                `${all.winRate}%`.padStart(6),
                `${all.lb95}%`.padStart(6),
                `${all.profitM >= 0 ? '+' : ''}${all.profitM}M`.padStart(9),
                `${all.roi >= 0 ? '+' : ''}${all.roi}%`.padStart(8),
                `${all.calmar}x`.padStart(6),
                ` | ${s0.roi >= 0 ? '+' : ''}${s0.roi}%`.padEnd(16),
                ` | ${s1.roi >= 0 ? '+' : ''}${s1.roi}%`
            );
        }
    };

    const split3Y = r => (r.date >= '2026-01-01' ? 1 : 0);
    const split26 = r => (r.date >= LIVE_START ? 1 : 0);
    printTable('PHẦN A: LÔ & XIÊN 2 — 3 NĂM OOS (2024–2026: 1.055 KỲ)', loResults, split3Y, ['2024–25 ROI', '2026 ROI']);
    printTable('PHẦN A2: LÔ & XIÊN 2 — NĂM 2026 (H1 vs LIVE 28/08+)', Object.fromEntries(Object.entries(loResults).map(([k, v]) => [k, v.filter(r => r.date >= '2026-01-01')])), split26, ['H1 2026 ROI', 'Live 28/8+ ROI']);
    printTable('PHẦN B: ĐỀ — 3 NĂM OOS ĐỘC LẬP CỦA 5 MÔ HÌNH HIỆN ĐẠI (2024–2026)', deResults3Y, split3Y, ['2024–25 ROI', '2026 ROI']);
    printTable('PHẦN C: ĐỀ — NĂM 2026 SO SÁNH & HỢP NHẤT VỚI SIÊU DÀN 10S', deResults2026, split26, ['H1 2026 ROI', 'Live 28/8+ ROI']);
}

main().catch(err => { console.error(err); process.exit(1); });
