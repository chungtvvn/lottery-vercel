/**
 * DAY-EDGE RADAR & MODERN AI FORECASTING LAB SERVICE
 * ---------------------------------------------------
 * Theo dõi độc lập 2 trụ cột (100% Strict Point-In-Time: T <= D - 1):
 *
 * 1) RADAR ĐÈN TÍN HIỆU CHẤT LƯỢNG NGÀY (Day-Edge Radar):
 *    - Mảng Lô & Xiên 2 (kiểm chứng 3 năm OOS 2024–2026: 1.055+ kỳ):
 *        🌟 GOLD (Ngày Vàng Đỉnh): Linear SUPER_GOOD + Top 2 KHÔNG Lô rơi + >=4 phiếu AI
 *        🟢 GOOD (Ngày Tín Hiệu Tốt): Linear >= GOOD + không dính 2 Lô rơi + >=4 phiếu AI (không thuộc GOLD)
 *        🔴 RED  (Cảnh Báo Đỏ): Dính cả 2 Lô rơi HOẶC <=3 phiếu AI (nên hạ vốn / tạm nghỉ Lô)
 *        ⚪ NEUTRAL (Trung Tính): Các ngày còn lại
 *    - Mảng Đề 10s (tham khảo định hướng 2026, tách bạch rõ giới hạn p-value):
 *        🟡 POSITIVE_REF / ⚪ NEUTRAL / 🔴 NOISE_WARN
 *
 * 2) PHÒNG LAB 4 MÔ HÌNH AI/ML HIỆN ĐẠI & HỢP NHẤT 9-AI:
 *    - M1: FTRL-Proximal Online Logistic ML (học tăng dần trực tuyến từ 2018)
 *    - M2: Temporal ALiBi Transformer Attention (chú ý ngữ cảnh lịch sử 1.200 kỳ)
 *    - M3: GNN 2-Hop PPMI Graph Diffusion (lan truyền đồ thị đồng xuất hiện)
 *    - M4: Multivariate Marked Hawkes Process (quá trình điểm tự/chéo kích thích)
 *    - M5: Adaptive Hedge Meta-Ensemble (trọng số nhân thích ứng trực tuyến)
 *    - Hợp nhất nổi bật qua kiểm chứng OOS:
 *        * Lô Top 2 Lọc Bỏ Ngày Đỏ (3Y +367.2M, ROI +9.3%, P/DD 3.56x)
 *        * Xiên 2 Chỉ Đánh Vàng/Tốt (3Y +141M, ROI +38.2%, P/DD 3.52x)
 *        * Lô 9-AI Super Fusion Top 6 (3Y +594M, ROI +4.3%, P/DD 2.65x — thắng 5AI Top 6 gốc)
 *        * Lô 9-AI Fusion Pure (3Y +359.8M, ROI +6.4%, P/DD 3.48x)
 *        * Đề Siêu Dàn 15s + Modern AI (2026 +1,752M, ROI +29.3%, Live +63.6%)
 *        * Đề Siêu Dàn 10s + Modern Veto (2026 +1,396M, ROI +32.3%, Live +79.9%)
 */

'use strict';

const lotteryService = require('./lotteryService');
const { getDeTinhGonReportAsync } = require('./deTinhGonService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('./ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('./ai5DynamicLoEngine');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');
const { rankSuperFusionNumbers } = require('./lowCapitalOptimalService');

const LIVE_START = '2026-08-28';
let _cached = null;
let _cachedSig = '';

// Kiểm định dài hạn 2008–2026 (tạo bởi scripts/build-long-horizon-validation.js)
let LONG_HORIZON = null;
try {
    LONG_HORIZON = require('../../data/long_horizon_validation.json');
} catch (_) {
    LONG_HORIZON = null;
}
// Dựng lại Siêu Dàn Đề 2008–2026 (tạo bởi scripts/research-super-de-rebuild.js)
let SUPER_REBUILD = null;
try {
    SUPER_REBUILD = require('../../data/super_de_rebuild_validation.json');
} catch (_) {
    SUPER_REBUILD = null;
}
// Kiểm định 15 năm (2012–2026) Lô Đa AI Lãi Đều Theo Tháng (tạo bởi scripts/research-lo-monthly-round2.js)
let LO_MONTHLY_VALIDATION = null;
try {
    LO_MONTHLY_VALIDATION = require('../../data/lo_monthly_champion_validation.json');
} catch (_) {
    LO_MONTHLY_VALIDATION = null;
}

function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }
function mirrorOf(x) { return (x % 10) * 10 + Math.floor(x / 10); }
function bongDuongOf(x) { return ((Math.floor(x / 10) + 5) % 10) * 10 + (((x % 10) + 5) % 10); }

function addOneDayIso(iso) {
    const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return String(iso);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
}

function erf(x) {
    const s = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
}

function twoPropZ(k1, n1, k2, n2) {
    if (!n1 || !n2) return { z: 0, p: 1 };
    const p1 = k1 / n1;
    const p2 = k2 / n2;
    const pp = (k1 + k2) / (n1 + n2);
    const se = Math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2));
    if (se <= 0) return { z: 0, p: 1 };
    const z = (p1 - p2) / se;
    return { z: round2(z), p: Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4)) };
}

function wilsonLB(k, n, z = 1.96) {
    if (!n || k <= 0) return 0;
    const p = k / n;
    const z2 = z * z;
    return round1(Math.max(0, ((p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n)) * 100));
}

function summarize(rows = []) {
    const total = rows.length;
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    if (!days) {
        return { total, days: 0, wins: 0, hits: 0, winRate: 0, hitRate: 0, lb95: 0, avgStakeDayM: 0, avgStakePlayM: 0, stakeM: 0, profitM: 0, roi: 0, maxDDM: 0, calmar: 0, maxLossDays: 0 };
    }
    let sK = 0, pK = 0, wins = 0, hits = 0, eq = 0, peak = 0, maxDD = 0, curLossDays = 0, maxLossDays = 0;
    for (const r of active) {
        const s = Number(r.stakeK || 0);
        const p = Number(r.payoutK || 0);
        const prof = p - s;
        sK += s;
        pK += p;
        eq += prof;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (prof > 0) {
            wins++;
            curLossDays = 0;
        } else {
            curLossDays++;
            if (curLossDays > maxLossDays) maxLossDays = curLossDays;
        }
        if (r.isHit) hits++;
    }
    const profK = pK - sK;
    return {
        total,
        days,
        wins,
        hits,
        winRate: round1((wins / days) * 100),
        hitRate: round1((hits / days) * 100),
        lb95: wilsonLB(wins, days),
        avgStakeDayM: total ? round1((sK / total) / 1000) : 0,
        avgStakePlayM: round1((sK / days) / 1000),
        stakeM: round1(sK / 1000),
        profitM: round1(profK / 1000),
        roi: sK ? round1((profK / sK) * 100) : 0,
        maxDDM: round1(maxDD / 1000),
        calmar: maxDD > 0 ? round2(profK / maxDD) : (profK > 0 ? 99 : 0),
        maxLossDays
    };
}

function summarizeMonthlyLo(rows = []) {
    const base = summarize(rows);
    const monthMap = new Map();
    let totalNums = 0;
    for (const r of rows) {
        const mKey = String(r.date || '').slice(0, 7);
        if (!monthMap.has(mKey)) {
            monthMap.set(mKey, { month: mKey, days: 0, hits: 0, stakeK: 0, profitK: 0, curLD: 0, maxLossDays: 0 });
        }
        if (!r.played) continue;
        const m = monthMap.get(mKey);
        m.days++;
        m.hits += Number(r.hits || 0);
        m.stakeK += Number(r.stakeK || 0);
        m.profitK += Number(r.profitK || 0);
        totalNums += Array.isArray(r.numbers) ? r.numbers.length : 0;
        if (r.profitK > 0) m.curLD = 0;
        else {
            m.curLD++;
            if (m.curLD > m.maxLossDays) m.maxLossDays = m.curLD;
        }
    }
    const months = [];
    let cumK = 0, posMonths = 0, curLM = 0, maxLossMonths = 0, worstMonthK = 0, bestMonthK = -1e12;
    const mRois = [];
    for (const m of [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month))) {
        if (m.days <= 0) continue;
        cumK += m.profitK;
        const mRoi = m.stakeK > 0 ? (m.profitK / m.stakeK) * 100 : 0;
        mRois.push(mRoi);
        if (m.profitK > 0) {
            posMonths++;
            curLM = 0;
        } else {
            curLM++;
            if (curLM > maxLossMonths) maxLossMonths = curLM;
        }
        if (m.profitK < worstMonthK) worstMonthK = m.profitK;
        if (m.profitK > bestMonthK) bestMonthK = m.profitK;
        months.push({
            month: m.month,
            days: m.days,
            hits: m.hits,
            stakeM: round1(m.stakeK / 1000),
            profitM: round1(m.profitK / 1000),
            cumM: round1(cumK / 1000),
            roi: round1(mRoi),
            maxLossDays: m.maxLossDays
        });
    }
    const totalMonths = months.length;
    const meanMR = totalMonths ? mRois.reduce((a, b) => a + b, 0) / totalMonths : 0;
    const sdMR = totalMonths ? (Math.sqrt(mRois.reduce((a, b) => a + (b - meanMR) ** 2, 0) / totalMonths) || 1) : 1;
    return {
        ...base,
        avgNums: base.days ? round1(totalNums / base.days) : 0,
        totalMonths,
        posMonths,
        posMonthPct: totalMonths ? round1((posMonths / totalMonths) * 100) : 0,
        maxLossMonths,
        worstMonthM: round1(worstMonthK / 1000),
        bestMonthM: bestMonthK > -1e11 ? round1(bestMonthK / 1000) : 0,
        monthlySharpe: round2(meanMR / sdMR),
        months
    };
}

// ==================== M6: POSITIONAL BRIDGE 54-DIGIT (Strict PIT) ====================
function computeBridgeScores(compactDraws, idx) {
    const K = 12;
    if (!compactDraws || idx < K) return new Float64Array(100);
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

// ==================== ROLLING STRICT-PIT MODERN FEATURE ENGINE ====================
class RollingModernState {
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

        this.transLo = new Float64Array(10000);
        this.margLo = new Float64Array(100);
        this.transDe = new Float64Array(10000);
        this.transP27ToDe = new Float64Array(10000);
        this.margDe = new Float64Array(100);
        this.totalDecayLo = 0;
        this.totalDecayDe = 0;

        this.hawkesSelfLo = new Float64Array(100);
        this.hawkesCrossLo = new Float64Array(100);
        this.hawkesSelfDe = new Float64Array(100);
        this.hawkesHeadDe = new Float64Array(10);
        this.hawkesTailDe = new Float64Array(10);

        this.attnKeys = [];
        this.attnNextLo = [];
        this.attnNextDe = [];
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

    getDeFeatureMatrix() {
        const feats = new Array(100);
        const t = this.t;
        const p27Prev = this.prev1P27;
        const p27DeSig = new Float64Array(100);
        if (p27Prev.length > 0 && this.totalDecayDe > 20) {
            for (const src of p27Prev) {
                const rowOff = src * 100;
                for (let dst = 0; dst < 100; dst++) p27DeSig[dst] += this.transP27ToDe[rowOff + dst];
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
            feats[n] = [
                1.0,
                this.ema14De[n] * 20,
                this.ema60De[n] * 20 - this.ema180De[n] * 20,
                Math.min(3, gapDe / 100),
                this.headEma7De[h] - 0.7,
                this.tailEma7De[u] - 0.7,
                this.sumEma7De[s] - 0.7,
                Math.min(2.5, gapHead / 10),
                Math.min(2.5, gapTail / 10),
                Math.min(2.5, gapSum / 10),
                (h === prevH || u === prevT) ? 1.0 : 0.0,
                (n === mirrorOf(prevD) || n === bongDuongOf(prevD)) ? 1.0 : 0.0,
                this.prev1Lo[n],
                zP27De[n]
            ];
        }
        return feats;
    }

    predictAttention() {
        const loScores = new Float64Array(100);
        const deScores = new Float64Array(100);
        const M = this.attnKeys.length;
        if (!this.prevEmbed || M < 60) return { loScores, deScores };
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
        if (sumW <= 0) return { loScores, deScores };
        for (let i = start; i < M; i++) {
            const w = logits[i - start] / sumW;
            const nextLo = this.attnNextLo[i];
            for (let j = 0; j < nextLo.length; j++) loScores[nextLo[j]] += w;
            deScores[this.attnNextDe[i]] += w;
        }
        return { loScores: zNorm100(loScores), deScores: zNorm100(deScores) };
    }

    predictGnnDiffusion() {
        const loScores = new Float64Array(100);
        const deScores = new Float64Array(100);
        const p27Prev = this.prev1P27;
        if (!p27Prev.length || this.totalDecayLo < 30) return { loScores, deScores };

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

        const deH1 = new Float64Array(100);
        if (this.prev1De >= 0) {
            const off = this.prev1De * 100;
            for (let dst = 0; dst < 100; dst++) deH1[dst] += 2.2 * this.transDe[off + dst];
        }
        for (const src of p27Prev) {
            const off = src * 100;
            for (let dst = 0; dst < 100; dst++) deH1[dst] += 0.35 * this.transP27ToDe[off + dst];
        }
        for (let i = 0; i < 100; i++) {
            deScores[i] = 0.75 * deH1[i] + 0.15 * deH1[mirrorOf(i)] + 0.10 * deH1[bongDuongOf(i)];
        }
        return { loScores: zNorm100(loScores), deScores: zNorm100(deScores) };
    }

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
            const selfFatigue = this.hawkesSelfLo[n] > 2.2 ? -0.5 * (this.hawkesSelfLo[n] - 2.2) : 0.35 * this.hawkesSelfLo[n];
            loScores[n] = 0.55 * renewal + selfFatigue + 0.45 * this.hawkesCrossLo[n] + ganBrake;

            const gapDe = this.lastSeenDe[n] >= 0 ? (t - this.lastSeenDe[n]) : 100;
            const deRefractory = gapDe <= 3 ? -0.6 : (gapDe > 200 ? -0.3 : 0.25 * Math.exp(-0.5 * ((gapDe - 65) / 55) ** 2));
            deScores[n] = 0.45 * this.hawkesHeadDe[h] + 0.45 * this.hawkesTailDe[u] + 0.30 * this.hawkesSelfDe[n] + deRefractory;
        }
        return { loScores: zNorm100(loScores), deScores: zNorm100(deScores) };
    }

    updateAfterDraw(p27, special) {
        const t = this.t;
        const unique = [...new Set(p27)];
        const counts = new Uint8Array(100);
        for (const x of p27) if (x >= 0 && x < 100) counts[x]++;

        if (this.prevEmbed) {
            this.attnKeys.push(this.prevEmbed);
            this.attnNextLo.push(Uint8Array.from(p27));
            this.attnNextDe.push(special);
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
                    this.gapSumLo[n] += (t - this.lastSeenLo[n]);
                    this.gapCntLo[n]++;
                }
                this.lastSeenLo[n] = t;
            }
            if (isDe) this.lastSeenDe[n] = t;
        }

        for (const x of unique) {
            this.hawkesCrossLo[mirrorOf(x)] += 0.6;
            this.hawkesCrossLo[bongDuongOf(x)] += 0.45;
            if (x > 0) this.hawkesCrossLo[x - 1] += 0.15;
            if (x < 99) this.hawkesCrossLo[x + 1] += 0.15;
        }

        const headCnt = new Int32Array(10), tailCnt = new Int32Array(10);
        for (const x of p27) { headCnt[Math.floor(x / 10)]++; tailCnt[x % 10]++; }
        const sh = Math.floor(special / 10), st = special % 10, ss = (sh + st) % 10;
        for (let d = 0; d < 10; d++) {
            this.headEma5Lo[d] = 0.72 * this.headEma5Lo[d] + 0.28 * headCnt[d];
            this.tailEma5Lo[d] = 0.72 * this.tailEma5Lo[d] + 0.28 * tailCnt[d];
            this.headEma7De[d] = 0.80 * this.headEma7De[d] + 0.20 * (d === sh ? 1 : 0);
            this.tailEma7De[d] = 0.80 * this.tailEma7De[d] + 0.20 * (d === st ? 1 : 0);
            this.sumEma7De[d] = 0.80 * this.sumEma7De[d] + 0.20 * (d === ss ? 1 : 0);
            this.hawkesHeadDe[d] = this.hawkesHeadDe[d] * 0.78 + (d === sh ? 1 : 0);
            this.hawkesTailDe[d] = this.hawkesTailDe[d] * 0.78 + (d === st ? 1 : 0);
        }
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

function classifyLoDayEdge(linearTier, dropCount, top2VotesSum) {
    const reasons = [];
    if (linearTier === 'SUPER_GOOD') reasons.push('Chuỗi tuyến tính v2: Cực Tốt');
    else if (linearTier === 'GOOD') reasons.push('Chuỗi tuyến tính v2: Tốt');
    else reasons.push('Chuỗi tuyến tính v2: Chưa đủ tín hiệu');

    if (dropCount === 0) reasons.push('Cặp Top 2 sạch (0 Lô rơi từ hôm qua)');
    else if (dropCount === 1) reasons.push('Cặp Top 2 có 1 Lô rơi từ hôm qua');
    else reasons.push('CẢ 2 số Top 2 đều là Lô rơi hôm qua (nhiễu cao)');

    if (top2VotesSum <= 3) reasons.push(`Đồng thuận AI yếu (${top2VotesSum} phiếu trên Top 2)`);
    else reasons.push(`Đồng thuận AI chuẩn (${top2VotesSum} phiếu trên Top 2)`);

    if (dropCount === 2 || top2VotesSum <= 3) {
        return {
            level: 'RED',
            label: 'Cảnh Báo Đỏ',
            icon: '🔴',
            action: 'Chỉ mang tính theo dõi: 2008–2019 ngày Đỏ còn tốt hơn ngày Tốt → không nên nghỉ/tăng vốn dựa vào đèn. Giữ vốn cố định.',
            reasons
        };
    }
    if (linearTier === 'SUPER_GOOD' && dropCount === 0 && top2VotesSum >= 4) {
        return {
            level: 'GOLD',
            label: 'Ngày Vàng Đỉnh',
            icon: '🌟',
            action: 'Chỉ mang tính theo dõi: hiệu ứng mạnh ở 2026 nhưng 2020–2025 âm (Xiên 2 −6.6%) → không tăng vốn. Giữ vốn cố định.',
            reasons
        };
    }
    if (linearTier !== 'INSUFFICIENT' && (linearTier === 'SUPER_GOOD' || dropCount === 0) && top2VotesSum >= 4) {
        return {
            level: 'GOOD',
            label: 'Tín Hiệu Tốt',
            icon: '🟢',
            action: 'Chỉ mang tính theo dõi: 19 năm chưa xác nhận đèn Tốt hơn ngày thường. Giữ vốn cố định.',
            reasons
        };
    }
    return {
        level: 'NEUTRAL',
        label: 'Trung Tính',
        icon: '⚪',
        action: 'Giữ vốn cố định như mọi ngày.',
        reasons
    };
}

function classifyDeDayRef(deLossStreak, deLoCrossNums, tierSCount, overlapBayes15Count) {
    const reasons = [];
    if (deLossStreak <= 3) reasons.push(`Đề 10s đang giữ nhịp tốt (mới nổ cách đây ${deLossStreak} kỳ)`);
    else if (deLossStreak >= 8) reasons.push(`Đề 10s đang chuỗi nghỉ dài (${deLossStreak} kỳ)`);
    else reasons.push(`Đề 10s cách lần nổ gần nhất ${deLossStreak} kỳ`);

    if (deLoCrossNums.length > 0) reasons.push(`Có ${deLoCrossNums.length} số Đề 10s giao thoa Lô Top 6 5AI (${deLoCrossNums.join(', ')})`);
    else reasons.push('Không có số Đề 10s trùng Lô Top 6 5AI');

    if (tierSCount >= 2 || overlapBayes15Count >= 4) {
        reasons.push(`Cảnh báo nhiễu: ${tierSCount} chuỗi Tier S, ${overlapBayes15Count} số đụng vùng loại Bayes15`);
        return {
            level: 'NOISE_WARN',
            label: 'Cảnh Báo Nhiễu (Đề)',
            icon: '🔴',
            action: 'Giữ vốn nhẹ Đề 10s/15s, không tăng đòn bẩy X3',
            reasons
        };
    }
    if (deLossStreak <= 3 && deLoCrossNums.length >= 1) {
        return {
            level: 'POSITIVE_REF',
            label: 'Tham Khảo Tích Cực',
            icon: '🟡',
            action: 'Đủ điều kiện tham khảo tích cực nhẹ (lưu ý: Đề chưa đạt chuẩn p < 0.05, vẫn giữ kỷ luật vốn cố định)',
            reasons
        };
    }
    return {
        level: 'NEUTRAL',
        label: 'Trung Tính (Đề)',
        icon: '⚪',
        action: 'Chơi đúng kỷ luật vốn đều hàng ngày (13M/18M hoặc tỷ lệ 1/10x)',
        reasons
    };
}

function evalLoRow(date, nums, p27CountInt) {
    if (!nums.length) return { date, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, stakeM: 0, profitM: 0, hits: 0, numbers: [], hitNumbers: [] };
    let sK = 0, pK = 0, hits = 0;
    const hitNumbers = [];
    for (const n of nums) {
        const h = p27CountInt[n] || 0;
        sK += 2200;
        pK += h * 8000;
        hits += h;
        if (h > 0) hitNumbers.push(pad2(n));
    }
    const profK = pK - sK;
    return {
        date,
        played: true,
        isHit: hits > 0,
        isWin: profK > 0,
        stakeK: sK,
        payoutK: pK,
        profitK: profK,
        stakeM: round1(sK / 1000),
        profitM: round1(profK / 1000),
        hits,
        numbers: nums.map(pad2),
        hitNumbers
    };
}

function evalDeTieredRow(date, x2Ints, x1Ints, specialInt) {
    const sK = x2Ints.length * 2000 + x1Ints.length * 1000;
    let pK = 0;
    let hitTier = null;
    if (x2Ints.includes(specialInt)) { pK = 168000; hitTier = 'X2'; }
    else if (x1Ints.includes(specialInt)) { pK = 84000; hitTier = 'X1'; }
    const profK = pK - sK;
    return {
        date,
        played: sK > 0,
        isHit: pK > 0,
        isWin: profK > 0,
        hitTier,
        stakeK: sK,
        payoutK: pK,
        profitK: profK,
        stakeM: round1(sK / 1000),
        profitM: round1(profK / 1000),
        x2: x2Ints.map(pad2),
        x1: x1Ints.map(pad2)
    };
}

async function getDayEdgeModernAiReport(options = {}) {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    if (!compactDraws || compactDraws.length < 100) {
        return { success: false, error: 'Không đủ dữ liệu lịch sử để tính Day-Edge Radar & Modern AI.' };
    }

    const latestDataDate = String(compactDraws[compactDraws.length - 1][0] || '').slice(0, 10);
    const sig = `day-edge-modern-v4:${compactDraws.length}:${latestDataDate}`;
    if (!options.force && _cached && _cachedSig === sig) {
        return _cached;
    }

    const drawsLinear = compactDraws.map(([iso, p27]) => ({ iso: String(iso).slice(0, 10), special: pad2(p27[0]) }));
    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: Boolean(options.force) });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const pit = createPitTracker();
    const mState = new RollingModernState();
    const ftrlLo = new FtrlProximal(14, 0.06, 1.0, 0.05, 3.0);
    const ftrlDe = new FtrlProximal(14, 0.04, 1.0, 0.05, 5.0);
    const hedgeLo = [1, 1, 1, 1];
    const hedgeDe = [1, 1, 1, 1];

    // 3-Year (2024-2026) series
    const loSeries = {
        lo_10ai_clean_veto: [],
        lo_5ai_pure_nodrop: [],
        lo_10ai_top6: [],
        lo_top2_nored: [],
        lo_top2_base: [],
        xien2_gold_good: [],
        xien2_base: [],
        lo_5ai_flat: [],
        lo_9ai_top6: [],
        lo_5ai_top6_base: [],
        lo_9ai_pure: [],
        lo_modern_top6: [],
        lo_m1_ftrl_top2: [],
        lo_m2_trans_top2: [],
        lo_m3_gnn_top2: [],
        lo_m4_hawkes_top2: []
    };

    // 2026 De series
    const deSeries = {
        de_super15_modern: [],
        de_super10_veto: [],
        de_super10_base: [],
        de_super15_base: [],
        de_modern_m5_10s: []
    };

    // Day-Edge level bucket arrays (3 years)
    const byEdgeLevel = {
        GOLD: { loTop2: [], loFlat: [], xien2: [], lo9AiTop6: [] },
        GOOD: { loTop2: [], loFlat: [], xien2: [], lo9AiTop6: [] },
        NEUTRAL: { loTop2: [], loFlat: [], xien2: [], lo9AiTop6: [] },
        RED: { loTop2: [], loFlat: [], xien2: [], lo9AiTop6: [] }
    };

    const ledgerAsc = [];
    let deLossStreak = 0;

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(pad2);
        const specialInt = p27Ints[0];
        const specialStr = p27Strs[0];
        const p27CountInt = new Uint8Array(100);
        for (const x of p27Ints) if (x >= 0 && x < 100) p27CountInt[x]++;

        let ongoingPrev = null, evalLin = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsLinear, idx - 1);
            evalLin = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        if (dStr >= '2018-01-01') {
            const loFeats = mState.getLoFeatureMatrix();
            const deFeats = mState.getDeFeatureMatrix();
            ftrlLo.computeWeights();
            ftrlDe.computeWeights();

            const m1LoRaw = new Float64Array(100);
            const m1DeRaw = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                m1LoRaw[n] = ftrlLo.predictProb(loFeats[n]);
                m1DeRaw[n] = ftrlDe.predictProb(deFeats[n]);
            }

            if (dStr >= '2024-01-01' && evalLin) {
                const m1Lo = zNorm100(m1LoRaw);
                const m1De = zNorm100(m1DeRaw);
                const { loScores: m2Lo, deScores: m2De } = mState.predictAttention();
                const { loScores: m3Lo, deScores: m3De } = mState.predictGnnDiffusion();
                const { loScores: m4Lo, deScores: m4De } = mState.predictHawkes();

                const sumHLo = hedgeLo[0] + hedgeLo[1] + hedgeLo[2] + hedgeLo[3];
                const sumHDe = hedgeDe[0] + hedgeDe[1] + hedgeDe[2] + hedgeDe[3];
                const m5Lo = new Float64Array(100);
                const m5De = new Float64Array(100);
                for (let n = 0; n < 100; n++) {
                    m5Lo[n] = (hedgeLo[0] * m1Lo[n] + hedgeLo[1] * m2Lo[n] + hedgeLo[2] * m3Lo[n] + hedgeLo[3] * m4Lo[n]) / sumHLo;
                    m5De[n] = (hedgeDe[0] * m1De[n] + hedgeDe[1] * m2De[n] + hedgeDe[2] * m3De[n] + hedgeDe[3] * m4De[n]) / sumHDe;
                }

                const ev5 = evaluateDynamicLo5AiDay(compactDraws.slice(0, idx), p27Ints);
                if (ev5 && ev5.settled) {
                    const top2Ints = (ev5.top2 || []).map(x => parseInt(x, 10));
                    const top6Ints = (ev5.top6 || []).map(x => parseInt(x, 10));
                    const pureInts = (ev5.pureNums || []).map(x => parseInt(x, 10));
                    const vMap5 = ev5.bordaRank?.votesMap || {};
                    const v0 = vMap5[ev5.top2?.[0]]?.count || 0;
                    const v1 = vMap5[ev5.top2?.[1]]?.count || 0;
                    const top2VotesSum = v0 + v1;

                    const prevP27Set = new Set(compactDraws[idx - 1][1]);
                    const dropNums = top2Ints.filter(n => prevP27Set.has(n)).map(pad2);
                    const dropCount = dropNums.length;

                    const loEdge = classifyLoDayEdge(evalLin.tier, dropCount, top2VotesSum);

                    // 9-AI & 10-AI Super Fusion + Monthly Consistency Champions (100% Strict PIT)
                    const m6Bridge = computeBridgeScores(compactDraws, idx);
                    const fuse5 = new Float64Array(100);
                    for (const item of (ev5.bordaRank?.ranked || [])) {
                        const num = parseInt(item.number, 10);
                        if (!Number.isNaN(num)) {
                            fuse5[num] += (item.count || 0) * 2.0 + (item.borda || 0) * 0.25 + (item.z || 0) * 0.5;
                        }
                    }
                    const z5 = zNorm100(fuse5);
                    const combo9Lo = new Float64Array(100);
                    const combo10Lo = new Float64Array(100);
                    const modBridge = new Float64Array(100);
                    for (let n = 0; n < 100; n++) {
                        combo9Lo[n] = 0.72 * z5[n] + 0.28 * m5Lo[n];
                        combo10Lo[n] = 0.64 * z5[n] + 0.24 * m5Lo[n] + 0.12 * m6Bridge[n];
                        modBridge[n] = 0.70 * m5Lo[n] + 0.30 * m6Bridge[n];
                    }
                    const top6_9ai = topKIndices(combo9Lo, 6);
                    const top6_10ai = topKIndices(combo10Lo, 6);
                    const top35Mod = new Set(topKIndices(m5Lo, 35));
                    const modBrTop75 = new Set(topKIndices(modBridge, 75));
                    const pure_9ai = pureInts.filter(x => top35Mod.has(x));
                    const pureNoDrop = pureInts.filter(x => !prevP27Set.has(x));
                    const clean10Veto = pureNoDrop.filter(x => modBrTop75.has(x));

                    const r10CleanVeto = evalLoRow(dStr, clean10Veto, p27CountInt);
                    const r5PureNoDrop = evalLoRow(dStr, pureNoDrop, p27CountInt);
                    const r10Top6 = evalLoRow(dStr, top6_10ai, p27CountInt);
                    const rTop2Base = evalLoRow(dStr, top2Ints, p27CountInt);
                    const rTop2NoRed = loEdge.level === 'RED'
                        ? { date: dStr, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, stakeM: 0, profitM: 0, hits: 0, numbers: [], hitNumbers: [] }
                        : rTop2Base;
                    const rFlat = evalLoRow(dStr, pureInts, p27CountInt);
                    const r9Top6 = evalLoRow(dStr, top6_9ai, p27CountInt);
                    const r5Top6 = evalLoRow(dStr, top6Ints, p27CountInt);
                    const r9Pure = evalLoRow(dStr, pure_9ai, p27CountInt);
                    const rModTop6 = evalLoRow(dStr, topKIndices(m5Lo, 6), p27CountInt);

                    const xHit = top2Ints.length === 2 && p27CountInt[top2Ints[0]] > 0 && p27CountInt[top2Ints[1]] > 0;
                    const rXienBase = {
                        date: dStr, played: true, isHit: xHit, isWin: xHit,
                        stakeK: 1000, payoutK: xHit ? 17000 : 0, profitK: xHit ? 16000 : -1000,
                        stakeM: 1.0, profitM: xHit ? 16.0 : -1.0, pair: top2Ints.map(pad2)
                    };
                    const rXienGG = (loEdge.level === 'GOLD' || loEdge.level === 'GOOD')
                        ? rXienBase
                        : { date: dStr, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, stakeM: 0, profitM: 0, pair: [] };

                    loSeries.lo_10ai_clean_veto.push(r10CleanVeto);
                    loSeries.lo_5ai_pure_nodrop.push(r5PureNoDrop);
                    loSeries.lo_10ai_top6.push(r10Top6);
                    loSeries.lo_top2_base.push(rTop2Base);
                    loSeries.lo_top2_nored.push(rTop2NoRed);
                    loSeries.xien2_base.push(rXienBase);
                    loSeries.xien2_gold_good.push(rXienGG);
                    loSeries.lo_5ai_flat.push(rFlat);
                    loSeries.lo_9ai_top6.push(r9Top6);
                    loSeries.lo_5ai_top6_base.push(r5Top6);
                    loSeries.lo_9ai_pure.push(r9Pure);
                    loSeries.lo_modern_top6.push(rModTop6);
                    loSeries.lo_m1_ftrl_top2.push(evalLoRow(dStr, topKIndices(m1Lo, 2), p27CountInt));
                    loSeries.lo_m2_trans_top2.push(evalLoRow(dStr, topKIndices(m2Lo, 2), p27CountInt));
                    loSeries.lo_m3_gnn_top2.push(evalLoRow(dStr, topKIndices(m3Lo, 2), p27CountInt));
                    loSeries.lo_m4_hawkes_top2.push(evalLoRow(dStr, topKIndices(m4Lo, 2), p27CountInt));

                    byEdgeLevel[loEdge.level].loTop2.push(rTop2Base);
                    byEdgeLevel[loEdge.level].loFlat.push(rFlat);
                    byEdgeLevel[loEdge.level].xien2.push(rXienBase);
                    byEdgeLevel[loEdge.level].lo9AiTop6.push(r9Top6);

                    // 2026 Đề + Modern Fusion
                    let deRef = null;
                    let rDe15Mod = null;
                    let rDe10Veto = null;
                    let rDe10Base = null;
                    if (dStr >= '2026-01-01') {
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

                            const loTop6Set = new Set(ev5.top6 || []);
                            const deLoCrossNums = superRankedStr.slice(0, 10).filter(n => loTop6Set.has(n));
                            const b15Set = new Set(evalLin.exclBayes15 || []);
                            const overlapB15 = superRankedStr.slice(0, 10).filter(n => b15Set.has(n)).length;
                            deRef = classifyDeDayRef(deLossStreak, deLoCrossNums, evalLin.tierSCount || 0, overlapB15);

                            const rankScore = new Float64Array(100);
                            for (let r = 0; r < 100; r++) rankScore[superRankedInts[r]] = (100 - r) / 100;
                            const zSup = zNorm100(rankScore);
                            const fusedDe = new Float64Array(100);
                            for (let n = 0; n < 100; n++) fusedDe[n] = 0.78 * zSup[n] + 0.22 * m5De[n];
                            const fTop15 = topKIndices(fusedDe, 15);
                            const modBottom15 = new Set(topKIndices(m5De, 100).slice(85));
                            const veto10 = superRankedInts.filter(n => !modBottom15.has(n)).slice(0, 10);

                            rDe15Mod = evalDeTieredRow(dStr, fTop15.slice(0, 3), fTop15.slice(3, 15), specialInt);
                            rDe10Veto = evalDeTieredRow(dStr, veto10.slice(0, 3), veto10.slice(3, 10), specialInt);
                            rDe10Base = evalDeTieredRow(dStr, superRankedInts.slice(0, 3), superRankedInts.slice(3, 10), specialInt);
                            const rDe15Base = evalDeTieredRow(dStr, superRankedInts.slice(0, 3), superRankedInts.slice(3, 15), specialInt);
                            const m5Top10 = topKIndices(m5De, 10);
                            const rDeM5 = evalDeTieredRow(dStr, m5Top10.slice(0, 3), m5Top10.slice(3, 10), specialInt);

                            deSeries.de_super15_modern.push(rDe15Mod);
                            deSeries.de_super10_veto.push(rDe10Veto);
                            deSeries.de_super10_base.push(rDe10Base);
                            deSeries.de_super15_base.push(rDe15Base);
                            deSeries.de_modern_m5_10s.push(rDeM5);

                            deLossStreak = rDe10Base.isHit ? 0 : deLossStreak + 1;
                        }
                    }

                    // Push ledger row (full 2025-2026 to keep payload snappy & comprehensive; 700+ days)
                    if (dStr >= '2025-01-01') {
                        ledgerAsc.push({
                            date: dStr,
                            isLive: dStr >= LIVE_START,
                            actualSpecial: specialStr,
                            prizes27: p27Strs,
                            loEdge: {
                                level: loEdge.level,
                                label: loEdge.label,
                                icon: loEdge.icon,
                                dropCount,
                                dropNums,
                                top2VotesSum,
                                linearTier: evalLin.tier,
                                linearScore: evalLin.signalScore
                            },
                            deRef: deRef ? { level: deRef.level, label: deRef.label, icon: deRef.icon } : null,
                            strategies: {
                                lo_10ai_clean_veto: r10CleanVeto,
                                lo_5ai_pure_nodrop: r5PureNoDrop,
                                lo_10ai_top6: r10Top6,
                                lo_top2_nored: rTop2NoRed,
                                lo_top2_base: rTop2Base,
                                xien2_gold_good: rXienGG,
                                lo_9ai_top6: r9Top6,
                                lo_9ai_pure: r9Pure,
                                lo_5ai_flat: rFlat,
                                de_super15_modern: rDe15Mod,
                                de_super10_veto: rDe10Veto
                            }
                        });
                    }
                }

                // Update Hedge weights STRICTLY AFTER outcome
                const modelsLo = [m1Lo, m2Lo, m3Lo, m4Lo];
                const modelsDe = [m1De, m2De, m3De, m4De];
                for (let m = 0; m < 4; m++) {
                    const t6 = topKIndices(modelsLo[m], 6);
                    let h6 = 0;
                    for (const x of t6) h6 += p27CountInt[x];
                    hedgeLo[m] = Math.max(0.2, Math.min(5.0, hedgeLo[m] * 0.992 * Math.exp((h6 - 1.62) * 0.12)));

                    const t20 = topKIndices(modelsDe[m], 20);
                    const rDe = (t20.includes(specialInt) ? 0.8 : -0.2) * 0.15;
                    hedgeDe[m] = Math.max(0.2, Math.min(5.0, hedgeDe[m] * 0.995 * Math.exp(rDe)));
                }
            }

            // Online FTRL update STRICTLY AFTER observing outcome
            for (let n = 0; n < 100; n++) {
                ftrlLo.update(loFeats[n], p27CountInt[n] > 0 ? 1 : 0, 1.0);
                const yDe = n === specialInt ? 1 : 0;
                ftrlDe.update(deFeats[n], yDe, yDe ? 25.0 : 0.25);
            }
        }

        if (ongoingPrev) updatePitTracker(pit, ongoingPrev, specialStr, drawsLinear[idx - 1].iso);
        mState.updateAfterDraw(p27Ints, specialInt);
    }

    // ==================== DỰ ĐOÁN SỐNG KỲ KẾ TIẾP (STRICT PIT 100%) ====================
    const targetDate = addOneDayIso(latestDataDate);
    const todayLinOngoing = extractOngoingLinearStreaks(drawsLinear, drawsLinear.length - 1);
    const todayLin = scoreDaySignals(todayLinOngoing, pit, drawsLinear.length / 365);
    const today5Ai = evaluateDynamicLo5AiDay(compactDraws, null);

    const loFeatsToday = mState.getLoFeatureMatrix();
    const deFeatsToday = mState.getDeFeatureMatrix();
    ftrlLo.computeWeights();
    ftrlDe.computeWeights();
    const m1LoRawT = new Float64Array(100), m1DeRawT = new Float64Array(100);
    for (let n = 0; n < 100; n++) {
        m1LoRawT[n] = ftrlLo.predictProb(loFeatsToday[n]);
        m1DeRawT[n] = ftrlDe.predictProb(deFeatsToday[n]);
    }
    const m1LoT = zNorm100(m1LoRawT), m1DeT = zNorm100(m1DeRawT);
    const { loScores: m2LoT, deScores: m2DeT } = mState.predictAttention();
    const { loScores: m3LoT, deScores: m3DeT } = mState.predictGnnDiffusion();
    const { loScores: m4LoT, deScores: m4DeT } = mState.predictHawkes();

    const sumHLoT = hedgeLo[0] + hedgeLo[1] + hedgeLo[2] + hedgeLo[3];
    const sumHDeT = hedgeDe[0] + hedgeDe[1] + hedgeDe[2] + hedgeDe[3];
    const m5LoT = new Float64Array(100), m5DeT = new Float64Array(100);
    for (let n = 0; n < 100; n++) {
        m5LoT[n] = (hedgeLo[0] * m1LoT[n] + hedgeLo[1] * m2LoT[n] + hedgeLo[2] * m3LoT[n] + hedgeLo[3] * m4LoT[n]) / sumHLoT;
        m5DeT[n] = (hedgeDe[0] * m1DeT[n] + hedgeDe[1] * m2DeT[n] + hedgeDe[2] * m3DeT[n] + hedgeDe[3] * m4DeT[n]) / sumHDeT;
    }

    const top2TodayStr = (today5Ai?.top2 || []).map(pad2);
    const top2TodayInts = top2TodayStr.map(s => parseInt(s, 10));
    const vMapT = today5Ai?.bordaRank?.votesMap || {};
    const top2VotesSumT = (vMapT[top2TodayStr[0]]?.count || 0) + (vMapT[top2TodayStr[1]]?.count || 0);
    const lastP27Set = new Set(compactDraws[compactDraws.length - 1][1]);
    const dropNumsT = top2TodayInts.filter(n => lastP27Set.has(n)).map(pad2);
    const todayLoEdge = classifyLoDayEdge(todayLin.tier, dropNumsT.length, top2VotesSumT);

    // 9-AI & 10-AI Super Fusion Today + Monthly Consistency Champions
    const m6BridgeT = computeBridgeScores(compactDraws, compactDraws.length);
    const fuse5T = new Float64Array(100);
    for (const item of (today5Ai?.bordaRank?.ranked || [])) {
        const num = parseInt(item.number, 10);
        if (!Number.isNaN(num)) {
            fuse5T[num] += (item.count || 0) * 2.0 + (item.borda || 0) * 0.25 + (item.z || 0) * 0.5;
        }
    }
    const z5T = zNorm100(fuse5T);
    const combo9LoT = new Float64Array(100);
    const combo10LoT = new Float64Array(100);
    const modBridgeT = new Float64Array(100);
    for (let n = 0; n < 100; n++) {
        combo9LoT[n] = 0.72 * z5T[n] + 0.28 * m5LoT[n];
        combo10LoT[n] = 0.64 * z5T[n] + 0.24 * m5LoT[n] + 0.12 * m6BridgeT[n];
        modBridgeT[n] = 0.70 * m5LoT[n] + 0.30 * m6BridgeT[n];
    }
    const today9AiTop6 = topKIndices(combo9LoT, 6).map(pad2);
    const today10AiTop6 = topKIndices(combo10LoT, 6).map(pad2);
    const top35ModT = new Set(topKIndices(m5LoT, 35));
    const modBrTop75T = new Set(topKIndices(modBridgeT, 75));
    const pureTodayAll = (today5Ai?.pureNums || []).map(pad2);
    const today9AiPure = pureTodayAll.filter(s => top35ModT.has(parseInt(s, 10)));
    const todayPureRemovedDrops = pureTodayAll.filter(s => lastP27Set.has(parseInt(s, 10)));
    const today5AiPureNoDrop = pureTodayAll.filter(s => !lastP27Set.has(parseInt(s, 10)));
    const today10AiCleanVeto = today5AiPureNoDrop.filter(s => modBrTop75T.has(parseInt(s, 10)));
    const todayVetoedByModBridge = today5AiPureNoDrop.filter(s => !modBrTop75T.has(parseInt(s, 10)));

    // Đề Today + Modern AI Fusion
    const dtgToday = dtgReport?.today || {};
    const isSkillT = Boolean(dtgToday.governor?.isSkill);
    const govCfgT = dtgToday.governor?.activeConfig || {};
    const govX3T = isSkillT ? (govCfgT.x3 || []).map(pad2) : [];
    const govX2T = isSkillT ? (govCfgT.x2 || []).map(pad2) : [];
    const govX1T = isSkillT ? (govCfgT.x1 || []).map(pad2) : (govCfgT.x1 || dtgToday.sweetSpot?.pool15 || []).map(pad2);
    const coreT = (dtgToday.consensus?.core_intersect?.numbers || dtgToday.consensus?.intersect || []).map(pad2);
    const paBX2T = (dtgToday.triCore?.paB?.x2 || []).map(pad2);
    const paBX1T = (dtgToday.triCore?.paB?.x1 || []).map(pad2);
    const superRankedTodayStr = rankSuperFusionNumbers(govX3T, govX2T, govX1T, coreT, paBX2T, paBX1T, todayLin);
    const superRankedTodayInts = superRankedTodayStr.map(s => parseInt(s, 10));

    const loTop6SetT = new Set((today5Ai?.top6 || []).map(pad2));
    const deLoCrossToday = superRankedTodayStr.slice(0, 10).filter(n => loTop6SetT.has(n));
    const b15SetT = new Set(todayLin.exclBayes15 || []);
    const overlapB15T = superRankedTodayStr.slice(0, 10).filter(n => b15SetT.has(n)).length;
    const todayDeRef = classifyDeDayRef(deLossStreak, deLoCrossToday, todayLin.tierSCount || 0, overlapB15T);

    const rankScoreT = new Float64Array(100);
    for (let r = 0; r < 100; r++) rankScoreT[superRankedTodayInts[r]] = (100 - r) / 100;
    const zSupT = zNorm100(rankScoreT);
    const fusedDeT = new Float64Array(100);
    for (let n = 0; n < 100; n++) fusedDeT[n] = 0.78 * zSupT[n] + 0.22 * m5DeT[n];
    const fTop15Today = topKIndices(fusedDeT, 15).map(pad2);
    const modBottom15T = new Set(topKIndices(m5DeT, 100).slice(85));
    const veto10Today = superRankedTodayInts.filter(n => !modBottom15T.has(n)).slice(0, 10).map(pad2);

    // ==================== TỔNG HỢP THỐNG KÊ 4 CẤP ĐÈN (3 NĂM + P-VALUE) ====================
    const allTop2 = loSeries.lo_top2_base;
    const allFlat = loSeries.lo_5ai_flat;
    const allXien = loSeries.xien2_base;

    const buildEdgeTierRow = (level, meta) => {
        const g = byEdgeLevel[level];
        const sT2 = summarize(g.loTop2);
        const sFl = summarize(g.loFlat);
        const sX2 = summarize(g.xien2);
        const s9 = summarize(g.lo9AiTop6);
        const sT2_24 = summarize(g.loTop2.filter(r => r.date < '2026-01-01'));
        const sT2_26 = summarize(g.loTop2.filter(r => r.date >= '2026-01-01'));
        const sX2_24 = summarize(g.xien2.filter(r => r.date < '2026-01-01'));
        const sX2_26 = summarize(g.xien2.filter(r => r.date >= '2026-01-01'));

        const restT2 = summarize(allTop2.filter(r => !g.loTop2.includes(r)));
        const restFl = summarize(allFlat.filter(r => !g.loFlat.includes(r)));
        const restX2 = summarize(allXien.filter(r => !g.xien2.includes(r)));

        return {
            level,
            ...meta,
            days: sT2.days,
            sharePct: allTop2.length ? round1((sT2.days / allTop2.length) * 100) : 0,
            loTop2: { ...sT2, roi24_25: sT2_24.roi, roi2026: sT2_26.roi, pVal: twoPropZ(sT2.wins, sT2.days, restT2.wins, restT2.days).p },
            loFlat: { ...sFl, pVal: twoPropZ(sFl.wins, sFl.days, restFl.wins, restFl.days).p },
            xien2: { ...sX2, roi24_25: sX2_24.roi, roi2026: sX2_26.roi, pVal: twoPropZ(sX2.wins, sX2.days, restX2.wins, restX2.days).p },
            lo9AiTop6: s9
        };
    };

    const edgeTiersTable = [
        buildEdgeTierRow('GOLD', { icon: '🌟', label: 'Ngày Vàng Đỉnh', rule: 'Linear Cực Tốt + 0 Lô rơi + ≥4 AI' }),
        buildEdgeTierRow('GOOD', { icon: '🟢', label: 'Tín Hiệu Tốt', rule: 'Linear ≥ Tốt + Không 2 Lô rơi + ≥4 AI' }),
        buildEdgeTierRow('NEUTRAL', { icon: '⚪', label: 'Trung Tính', rule: 'Đạt 1 điều kiện hỗ trợ' }),
        buildEdgeTierRow('RED', { icon: '🔴', label: 'Cảnh Báo Đỏ', rule: 'Dính cả 2 Lô rơi HOẶC ≤3 phiếu AI' })
    ];

    const f24 = r => r.date < '2026-01-01';
    const f26 = r => r.date >= '2026-01-01';
    const fH1 = r => r.date >= '2026-01-01' && r.date < LIVE_START;
    const fLv = r => r.date >= LIVE_START;

    const buildLoBenchRow = (id, name, category, arr) => ({
        id,
        name,
        category,
        stats3Y: summarize(arr),
        stats24_25: summarize(arr.filter(f24)),
        stats2026: summarize(arr.filter(f26)),
        statsLive: summarize(arr.filter(fLv))
    });

    const buildDeBenchRow = (id, name, category, arr) => ({
        id,
        name,
        category,
        stats2026: summarize(arr),
        statsH1: summarize(arr.filter(fH1)),
        statsLive: summarize(arr.filter(fLv))
    });

    const todayEdgeHistoricalMatch = edgeTiersTable.find(x => x.level === todayLoEdge.level) || edgeTiersTable[2];

    // Tổng hợp Quán Quân Lô Lãi Đều Nhất Theo Tháng (3Y trực tuyến + 7Y/15Y kiểm định Strict-PIT)
    const valRanking = Array.isArray(LO_MONTHLY_VALIDATION?.ranking) ? LO_MONTHLY_VALIDATION.ranking : [];
    const findVal = id => valRanking.find(x => x.id === id) || null;
    const valClean10 = findVal('c04_pure_nodrop_veto25_10ai');
    const valPureNoDrop = findVal('c01_pure_nodrop');
    const val10Top6 = findVal('c17_10ai_top6_base');

    const m10Clean3Y = summarizeMonthlyLo(loSeries.lo_10ai_clean_veto);
    const m10Clean26 = summarizeMonthlyLo(loSeries.lo_10ai_clean_veto.filter(f26));
    const m10CleanLv = summarizeMonthlyLo(loSeries.lo_10ai_clean_veto.filter(fLv));

    const m5PureND3Y = summarizeMonthlyLo(loSeries.lo_5ai_pure_nodrop);
    const m5PureND26 = summarizeMonthlyLo(loSeries.lo_5ai_pure_nodrop.filter(f26));
    const m5PureNDLv = summarizeMonthlyLo(loSeries.lo_5ai_pure_nodrop.filter(fLv));

    const m10Top63Y = summarizeMonthlyLo(loSeries.lo_10ai_top6);
    const m10Top626 = summarizeMonthlyLo(loSeries.lo_10ai_top6.filter(f26));
    const m10Top6Lv = summarizeMonthlyLo(loSeries.lo_10ai_top6.filter(fLv));

    const loMonthlyChampion = {
        targetDate,
        sourceDataDate: latestDataDate,
        randomLoRoi: -1.82,
        primary: {
            id: 'lo_10ai_clean_veto',
            badge: '🏆 ĐỀ XUẤT #1 · LÔ ĐA AI LÃI ĐỀU NHẤT',
            name: '10-AI Pure Không Lô Rơi + Veto 25 Đáy (Modern + Bridge)',
            formula: 'Lấy các số Đồng Thuận ≥2/5 AI Động → Loại số vừa rơi kỳ D-1 → Gạch bỏ các số rơi vào 25% Đáy của tổ hợp 4 AI Hiện Đại (70%) + Cầu Vị Trí 54 chữ số (30%). Đánh phẳng 100đ/con (2.2M/con).',
            today: {
                played: today10AiCleanVeto.length > 0,
                numbers: today10AiCleanVeto,
                votes: today10AiCleanVeto.map(n => ({ number: n, count: vMapT[n]?.count || 2, models: vMapT[n]?.models || [] })),
                removedDrops: todayPureRemovedDrops,
                vetoedByModBridge: todayVetoedByModBridge,
                stakeM: round1(today10AiCleanVeto.length * 2.2),
                scale10StakeM: round2(today10AiCleanVeto.length * 0.22)
            },
            stats3Y: m10Clean3Y,
            stats2026: m10Clean26,
            statsLive: m10CleanLv,
            validation7Y: valClean10?.s7Y || null,
            validation15Y: valClean10?.s15Y || null,
            validationPre20: valClean10?.sPre || null
        },
        runnerUp: {
            id: 'lo_5ai_pure_nodrop',
            badge: '🥈 PHƯƠNG ÁN #2 · ĐỀU THÁNG NHẤT 2024–2026',
            name: '5AI Pure ≥2 AI Không Lô Rơi (Chuỗi thua ngắn nhất)',
            formula: 'Lấy toàn bộ số Đồng Thuận ≥2/5 AI Động và loại bỏ số vừa rơi kỳ D-1 (không cắt Veto Modern). Giữ nhịp đều nhất 2024–2026 (27/36 tháng có lãi · 11/12 tháng 2026 · chuỗi ngày thua max chỉ 8 ngày).',
            today: {
                played: today5AiPureNoDrop.length > 0,
                numbers: today5AiPureNoDrop,
                removedDrops: todayPureRemovedDrops,
                stakeM: round1(today5AiPureNoDrop.length * 2.2),
                scale10StakeM: round2(today5AiPureNoDrop.length * 0.22)
            },
            stats3Y: m5PureND3Y,
            stats2026: m5PureND26,
            statsLive: m5PureNDLv,
            validation7Y: valPureNoDrop?.s7Y || null,
            validation15Y: valPureNoDrop?.s15Y || null,
            validationPre20: valPureNoDrop?.sPre || null
        },
        fixedBackup: {
            id: 'lo_10ai_top6',
            badge: '🛡️ PHƯƠNG ÁN #3 · CỐ ĐỊNH 6 SỐ (BỀN NHẤT 15 NĂM)',
            name: '10-AI Super Fusion (+Cầu Vị Trí 54 Số) Top 6 Phẳng',
            formula: 'Hợp nhất Z-score: 64% 5AI Động + 24% 4 AI Hiện Đại Hedge + 12% Cầu Vị Trí 54 chữ số → chọn cố định 6 số cao nhất mỗi ngày (13.2M/ngày). Đạt tỷ lệ tháng dương cao nhất toàn bảng 15 năm (94/180 tháng = 52.2%).',
            today: {
                played: true,
                numbers: today10AiTop6,
                stakeM: 13.2,
                scale10StakeM: 1.32
            },
            stats3Y: m10Top63Y,
            stats2026: m10Top626,
            statsLive: m10Top6Lv,
            validation7Y: val10Top6?.s7Y || null,
            validation15Y: val10Top6?.s15Y || null,
            validationPre20: val10Top6?.sPre || null
        },
        comparison7Y15Y: valRanking.slice(0, 10).map(r => ({
            id: r.id,
            name: r.name,
            avgNums: r.s3Y?.avgNums || 0,
            s7Y: r.s7Y,
            s3Y: r.s3Y,
            s26: r.s26,
            sLv: r.sLv,
            sPre: r.sPre,
            s15Y: r.s15Y
        })),
        honestCaveat: 'Trung thực kiểm định 15 năm Strict-PIT: Không có phương pháp Lô nào lãi 100% mọi tháng (kỳ vọng ngẫu nhiên của Lô là -1.82%/kỳ). Trong 7 năm hiện đại (2020–2026 · 84 tháng), 10-AI Pure Không Rơi + Veto 25 Đáy đạt 55/84 tháng có lãi (65.5%, ROI +7.20%, z = +3.85) và 3 năm (2024–2026) đạt 26/36 tháng (72.2%, chuỗi tháng lỗ tối đa chỉ 2 tháng); tuy nhiên ở giai đoạn lịch sử xa 2012–2019 (96 tháng), tất cả các mô hình Lô đều âm quanh mức ngẫu nhiên (-1.8% đến -6.1%). Hãy giữ kỷ luật vốn phẳng cố định (hoặc quy đổi 1/10x), tuyệt đối không gấp thếp.'
    };

    const report = {
        success: true,
        version: 'day-edge-modern-ai-v4',
        generatedAt: new Date().toISOString(),
        latestDataDate,
        latestSpecial: drawsLinear[drawsLinear.length - 1].special,
        targetDate,
        liveStartDate: LIVE_START,
        total3YDraws: allTop2.length,
        loMonthlyChampion,
        longHorizon: LONG_HORIZON,
        superRebuild: SUPER_REBUILD,
        todayRadar: {
            targetDate,
            sourceDataDate: latestDataDate,
            loEdge: {
                ...todayLoEdge,
                dropCount: dropNumsT.length,
                dropNums: dropNumsT,
                top2: top2TodayStr,
                top2VotesSum: top2VotesSumT,
                linearTier: todayLin.tier,
                linearLabel: todayLin.tierLabel,
                linearScore: todayLin.signalScore,
                historicalMatch: todayEdgeHistoricalMatch
            },
            deRef: {
                ...todayDeRef,
                deLossStreak,
                deLoCrossNums: deLoCrossToday,
                tierSCount: todayLin.tierSCount || 0,
                overlapBayes15: overlapB15T
            }
        },
        edgeTiersTable,
        modernAiToday: {
            hedgeWeightsLo: { ftrl: round2(hedgeLo[0]), transformer: round2(hedgeLo[1]), gnn: round2(hedgeLo[2]), hawkes: round2(hedgeLo[3]) },
            hedgeWeightsDe: { ftrl: round2(hedgeDe[0]), transformer: round2(hedgeDe[1]), gnn: round2(hedgeDe[2]), hawkes: round2(hedgeDe[3]) },
            individualEngines: [
                { id: 'm1_ftrl', name: 'M1 · FTRL-Proximal Online ML', role: 'Học tăng dần L1+L2 trực tuyến (14 đặc trưng)', loTop6: topKIndices(m1LoT, 6).map(pad2), deTop10: topKIndices(m1DeT, 10).map(pad2) },
                { id: 'm2_trans', name: 'M2 · ALiBi Transformer Attention', role: 'Self-Attention ngữ cảnh 1.200 kỳ gần nhất', loTop6: topKIndices(m2LoT, 6).map(pad2), deTop10: topKIndices(m2DeT, 10).map(pad2) },
                { id: 'm3_gnn', name: 'M3 · GNN 2-Hop PPMI Diffusion', role: 'Lan truyền đồ thị đồng xuất hiện 2 bước', loTop6: topKIndices(m3LoT, 6).map(pad2), deTop10: topKIndices(m3DeT, 10).map(pad2) },
                { id: 'm4_hawkes', name: 'M4 · Multivariate Hawkes Process', role: 'Cường độ tự kích thích & kích thích chéo', loTop6: topKIndices(m4LoT, 6).map(pad2), deTop10: topKIndices(m4DeT, 10).map(pad2) },
                { id: 'm6_bridge', name: 'M6 · Positional Bridge 54-Digit', role: 'Đồ thị cầu 54 vị trí trượt 12 kỳ (hợp nhất 10-AI)', loTop6: topKIndices(m6BridgeT, 6).map(pad2), deTop10: [] }
            ],
            actionablePicks: {
                lo10AiCleanVeto: {
                    played: today10AiCleanVeto.length > 0,
                    numbers: today10AiCleanVeto,
                    stakeM: round1(today10AiCleanVeto.length * 2.2)
                },
                lo5AiPureNoDrop: {
                    played: today5AiPureNoDrop.length > 0,
                    numbers: today5AiPureNoDrop,
                    stakeM: round1(today5AiPureNoDrop.length * 2.2)
                },
                lo10AiTop6: {
                    numbers: today10AiTop6,
                    stakeM: 13.2
                },
                loTop2NoRed: {
                    played: todayLoEdge.level !== 'RED',
                    reason: todayLoEdge.level === 'RED' ? '🔴 Chiến lược thử nghiệm "Bỏ Ngày Đỏ" tạm nghỉ hôm nay (lưu ý: 2008–2019 bộ lọc này làm kết quả kém đi).' : `Chiến lược thử nghiệm: vào Song Thủ Top 2 (100đ/con) — đèn ${todayLoEdge.label}.`,
                    numbers: todayLoEdge.level === 'RED' ? [] : top2TodayStr,
                    rawTop2: top2TodayStr,
                    stakeM: todayLoEdge.level === 'RED' ? 0 : 4.4
                },
                xien2GoldGood: {
                    played: todayLoEdge.level === 'GOLD' || todayLoEdge.level === 'GOOD',
                    reason: (todayLoEdge.level === 'GOLD' || todayLoEdge.level === 'GOOD') ? `${todayLoEdge.icon} Chiến lược thử nghiệm: 1 cặp Xiên 2 (1M ăn 17M). Lưu ý: Xiên 2 không có lợi thế qua 19 năm (−4.5% ≈ ngẫu nhiên −3.9%).` : `${todayLoEdge.icon} Chiến lược thử nghiệm tạm nghỉ Xiên 2 hôm nay (đèn ${todayLoEdge.label}). Xiên 2 không có lợi thế qua 19 năm.`,
                    pair: (todayLoEdge.level === 'GOLD' || todayLoEdge.level === 'GOOD') ? top2TodayStr : [],
                    rawPair: top2TodayStr,
                    stakeM: (todayLoEdge.level === 'GOLD' || todayLoEdge.level === 'GOOD') ? 1.0 : 0
                },
                lo9AiTop6: {
                    numbers: today9AiTop6,
                    stakeM: 13.2
                },
                lo9AiPure: {
                    numbers: today9AiPure,
                    stakeM: round1(today9AiPure.length * 2.2)
                },
                deSuper15Modern: {
                    x2: fTop15Today.slice(0, 3),
                    x1: fTop15Today.slice(3, 15),
                    stakeM: 18.0
                },
                deSuper10Veto: {
                    x2: veto10Today.slice(0, 3),
                    x1: veto10Today.slice(3, 10),
                    stakeM: 13.0
                }
            }
        },
        benchmarks: {
            lo3Years: [
                buildLoBenchRow('lo_10ai_clean_veto', '🏆 [Đề Xuất #1] Lô 10-AI Pure Không Rơi + Veto 25 Đáy (~6.1M)', 'MODERN_FUSION', loSeries.lo_10ai_clean_veto),
                buildLoBenchRow('lo_5ai_pure_nodrop', '🥈 [Đề Xuất #2] Lô 5AI Pure ≥2 AI Không Lô Rơi (~7.2M)', 'MODERN_FUSION', loSeries.lo_5ai_pure_nodrop),
                buildLoBenchRow('lo_10ai_top6', '🛡️ [Cố Định 6s] Lô 10-AI (+Cầu Vị Trí) Top 6 (13.2M)', 'MODERN_FUSION', loSeries.lo_10ai_top6),
                buildLoBenchRow('xien2_gold_good', '🌟 Xiên 2 Lọc Day-Edge (Chỉ Vàng & Tốt · ~0.4M)', 'DAY_EDGE', loSeries.xien2_gold_good),
                buildLoBenchRow('lo_top2_nored', '🛡️ Lô Song Thủ Top 2 Bỏ Ngày Đỏ (~3.8M)', 'DAY_EDGE', loSeries.lo_top2_nored),
                buildLoBenchRow('lo_9ai_pure', '🤖 Lô 9-AI Fusion Pure (5AI ∩ Top35 Modern · ~9M)', 'MODERN_FUSION', loSeries.lo_9ai_pure),
                buildLoBenchRow('lo_9ai_top6', '🔥 Lô 9-AI Super Fusion Top 6 (5AI + 4 Modern · 13.2M)', 'MODERN_FUSION', loSeries.lo_9ai_top6),
                buildLoBenchRow('lo_modern_top6', '🧪 [Độc lập] 4 AI Hiện Đại Hedge Top 6 (13.2M)', 'MODERN_SOLO', loSeries.lo_modern_top6),
                buildLoBenchRow('lo_top2_base', '📌 [Mốc gốc] Lô Song Thủ Top 2 Borda (4.4M)', 'BENCH', loSeries.lo_top2_base),
                buildLoBenchRow('lo_5ai_top6_base', '📌 [Mốc gốc] Lô 5AI Top 6 Borda (13.2M)', 'BENCH', loSeries.lo_5ai_top6_base),
                buildLoBenchRow('xien2_base', '📌 [Mốc gốc] Xiên 2 Đánh Mọi Ngày (1.0M)', 'BENCH', loSeries.xien2_base),
                buildLoBenchRow('lo_m4_hawkes_top2', '⚠️ [Độc lập] M4 Hawkes Top 2 (4.4M)', 'MODERN_SOLO', loSeries.lo_m4_hawkes_top2),
                buildLoBenchRow('lo_m3_gnn_top2', '⚠️ [Độc lập] M3 GNN PPMI Top 2 (4.4M)', 'MODERN_SOLO', loSeries.lo_m3_gnn_top2),
                buildLoBenchRow('lo_m1_ftrl_top2', '⚠️ [Độc lập] M1 FTRL Online ML Top 2 (4.4M)', 'MODERN_SOLO', loSeries.lo_m1_ftrl_top2),
                buildLoBenchRow('lo_m2_trans_top2', '⚠️ [Độc lập] M2 ALiBi Transformer Top 2 (4.4M)', 'MODERN_SOLO', loSeries.lo_m2_trans_top2)
            ],
            de2026: [
                buildDeBenchRow('de_super10_veto', '👑 Đề 10s Siêu Dàn + Veto Đáy Modern AI (13M)', 'MODERN_FUSION', deSeries.de_super10_veto),
                buildDeBenchRow('de_super15_modern', '🚀 Đề 15s Hợp Nhất Siêu Dàn + 4 AI Hiện Đại (18M)', 'MODERN_FUSION', deSeries.de_super15_modern),
                buildDeBenchRow('de_super10_base', '📌 [Mốc gốc] Siêu Dàn Đề 10s (13M)', 'BENCH', deSeries.de_super10_base),
                buildDeBenchRow('de_super15_base', '📌 [Mốc gốc] Siêu Dàn Đề 15s (18M)', 'BENCH', deSeries.de_super15_base),
                buildDeBenchRow('de_modern_m5_10s', '🧪 [Độc lập] 4 AI Hiện Đại Hedge Đề 10s (13M)', 'MODERN_SOLO', deSeries.de_modern_m5_10s)
            ]
        },
        ledger: [...ledgerAsc].reverse()
    };

    _cached = report;
    _cachedSig = sig;
    return report;
}

module.exports = {
    getDayEdgeModernAiReport
};
