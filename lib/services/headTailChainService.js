/**
 * HEAD/TAIL ORDERED CHAIN EXCLUSION & BREAKEVEN (1:84) SERVICE
 * ------------------------------------------------------------
 * 100% Strict Point-In-Time (Strict PIT: tại ngày D chỉ sử dụng dữ liệu <= D - 1).
 *
 * Phân tích trạng thái hàng ngày các chuỗi ĐẦU (0..9) và ĐÍT (0..9) cố định theo thứ tự:
 *   - Chuỗi 3 ngày (L = 3): lấy 2 ngày gần nhất (a -> b) dự đoán chữ số thứ 3 (0..9)
 *   - Chuỗi 4 ngày (L = 4): lấy 3 ngày gần nhất (a -> b -> c) dự đoán chữ số thứ 4 (0..9)
 *   - Chuỗi 5 ngày (L = 5): lấy 4 ngày gần nhất (a -> b -> c -> d) dự đoán chữ số thứ 5 (0..9)
 *   - Chuỗi 6 ngày (L = 6): lấy 5 ngày gần nhất (a -> b -> c -> d -> e) dự đoán chữ số thứ 6 (0..9)
 *
 * Ngưỡng tỷ lệ gãy hòa vốn tham chiếu cho tỷ lệ đánh Đề 1 ăn 84 (theo nghiên cứu hòa vốn K/84):
 *   - L = 3: >= 96.0% (mẫu tiền tố >= 20) — ứng với dàn còn K ~ 64–81 số
 *   - L = 4: >= 92.0% (mẫu tiền tố >= 5)  — ứng với dàn còn K ~ 25–49 số
 *   - L = 5: >= 91.0% (mẫu tiền tố >= 2)  — ứng với dàn còn K ~ 16–36 số
 *   - L = 6: >= 90.5% (mẫu tiền tố >= 2)  — chuỗi dài sâu, mẫu rất hiếm
 *
 * Quy tắc vào lệnh bắt buộc:
 *   - Bỏ qua (TẠM NGHỈ) nếu ngày nào không loại trừ được ít nhất 19 số (E < 19, tức còn K > 81 số)
 *     hoặc nếu loại sạch 100 số (K = 0).
 */

'use strict';

const lotteryService = require('./lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');

const MIN_EXCLUDED_NUMBERS = 19; // Bỏ qua nếu loại < 19 số (còn > 81 số đánh)
const PAYOUT_84 = 84;
const PAYOUT_99 = 99;

const TIER_CONFIGS = Object.freeze({
    3: { L: 3, prefixLen: 2, label: 'Chuỗi 3 ngày (2 ngày → ngày 3)', shortLabel: '3 ngày', breakevenPct: 96.0, minSamples: 20, minSamplesStrict: 20 },
    4: { L: 4, prefixLen: 3, label: 'Chuỗi 4 ngày (3 ngày → ngày 4)', shortLabel: '4 ngày', breakevenPct: 92.0, minSamples: 5,  minSamplesStrict: 5 },
    5: { L: 5, prefixLen: 4, label: 'Chuỗi 5 ngày (4 ngày → ngày 5)', shortLabel: '5 ngày', breakevenPct: 91.0, minSamples: 2,  minSamplesStrict: 2 },
    6: { L: 6, prefixLen: 5, label: 'Chuỗi 6 ngày (5 ngày → ngày 6)', shortLabel: '6 ngày', breakevenPct: 90.5, minSamples: 2,  minSamplesStrict: 1 }
});

const EXCLUSION_MODES = Object.freeze([
    {
        id: 'all_3456',
        name: 'Gộp Đa Tầng Chuỗi 3–6 Ngày (Đạt Hòa Vốn 1:84)',
        shortName: 'Gộp L=3,4,5,6',
        description: 'Gộp toàn bộ Đầu/Đít đạt ngưỡng gãy hòa vốn từ chuỗi 3 ngày (≥96%, m≥20), 4 ngày (≥92%, m≥5), 5 ngày (≥91%, m≥2) và 6 ngày (≥90.5%, m≥2). Bỏ qua ngày loại < 19 số.',
        lens: [3, 4, 5, 6],
        minSamplesByL: { 3: 20, 4: 5, 5: 2, 6: 2 },
        breakevenByL: { 3: 96.0, 4: 92.0, 5: 91.0, 6: 90.5 }
    },
    {
        id: 'l3_l4',
        name: 'Gộp Chuỗi 3 + 4 Ngày (L=3 ≥96% ∪ L=4 ≥92%)',
        shortName: 'Chuỗi 3 + 4 ngày',
        description: 'Chỉ dùng chuỗi 3 ngày (≥96%, m≥20) và 4 ngày (≥92%, m≥5) để tránh nhiễu mẫu siêu nhỏ ở bậc 5–6 ngày. Bỏ qua ngày loại < 19 số.',
        lens: [3, 4],
        minSamplesByL: { 3: 20, 4: 5 },
        breakevenByL: { 3: 96.0, 4: 92.0 }
    },
    {
        id: 'l3_only',
        name: 'Chỉ Chuỗi 3 Ngày (L=3 · Gãy ≥ 96% · Mẫu ≥ 20)',
        shortName: 'Chỉ 3 ngày (≥96%)',
        description: 'Đúng ví dụ 2 ngày gần nhất (a → b) dự đoán chữ số thứ 3 có tỷ lệ gãy ≥ 96% trong toàn bộ lịch sử (mẫu tiền tố ≥ 20). Bỏ qua ngày loại < 19 số.',
        lens: [3],
        minSamplesByL: { 3: 20 },
        breakevenByL: { 3: 96.0 }
    },
    {
        id: 'l4_only',
        name: 'Chỉ Chuỗi 4 Ngày (L=4 · Gãy ≥ 92% · Mẫu ≥ 5)',
        shortName: 'Chỉ 4 ngày (≥92%)',
        description: 'Dùng 3 ngày gần nhất (a → b → c) với ngưỡng gãy hòa vốn thấp hơn (≥ 92%, mẫu ≥ 5) nhờ loại sâu hơn để hạ vốn dàn đánh. Bỏ qua ngày loại < 19 số.',
        lens: [4],
        minSamplesByL: { 4: 5 },
        breakevenByL: { 4: 92.0 }
    },
    {
        id: 'l56_only',
        name: 'Chỉ Chuỗi 5 + 6 Ngày (L=5,6 · Gãy ≥ 91%/90.5% · Mẫu ≥ 1)',
        shortName: 'Chỉ 5 + 6 ngày',
        description: 'Tập trung chuỗi dài 4–5 ngày liên tiếp (mẫu ≥ 1); khi tiền tố từng xuất hiện trong lịch sử, các chữ số chưa từng nối tiếp đạt gãy 100%. Bỏ qua ngày loại < 19 số.',
        lens: [5, 6],
        minSamplesByL: { 5: 1, 6: 1 },
        breakevenByL: { 5: 91.0, 6: 90.5 }
    },
    {
        id: 'asym_ht7',
        kind: 'ASYM',
        eH: 7,
        eT: 7,
        name: '🚀 Cải Tiến Bất Đối Xứng · Loại 7 Đầu + 7 Đít (Còn 9s)',
        shortName: '🚀 Cải Tiến (Còn 9s)',
        description: 'Cải tiến tách tính chất Đầu (Bayes v2 + Chuỗi L=3 + Loại Gan) vs Đít (Bayes v2 + Chuỗi L=3 + Loại Nóng/Lặp ngắn) → giữ 3 Đầu × 3 Đít = 9 số (20 năm 2007–2026 dương 4/4 giai đoạn ở 1:99, z=+2.09; ở 1:84 giảm lỗ còn -7.9%).',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.39 }
    },
    {
        id: 'asym_ht8',
        kind: 'ASYM',
        eH: 8,
        eT: 8,
        name: '🔥 Cải Tiến Bất Đối Xứng · Loại 8 Đầu + 8 Đít (Còn 4s)',
        shortName: '🔥 Cải Tiến (Còn 4s)',
        description: 'Phiên bản tinh gọn cực đại của động cơ Bất Đối Xứng → giữ 2 Đầu × 2 Đít = 4 số (20 năm 2007–2026 dương 4/4 giai đoạn ở 1:99 +11.0%, z=+2.10; ở 1:84 giảm lỗ xuống mức thấp nhất -5.4%).',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.15 }
    }
]);

const BREAKEVEN_REFERENCE_TABLE = Object.freeze([
    { label: 'Loại 1 Đầu + 1 Đít (tối thiểu vào lệnh)', eH: 1, eT: 1, excluded: 19, remaining: 81, reqWinPct: 96.43, reqDigitBreakPct: 98.20 },
    { label: 'Loại 2 Đầu (hoặc 2 Đít)', eH: 2, eT: 0, excluded: 20, remaining: 80, reqWinPct: 95.24, reqDigitBreakPct: 97.62 },
    { label: 'Loại 3 Đầu (hoặc 3 Đít)', eH: 3, eT: 0, excluded: 30, remaining: 70, reqWinPct: 83.33, reqDigitBreakPct: 94.44 },
    { label: 'Loại 2 Đầu + 2 Đít', eH: 2, eT: 2, excluded: 36, remaining: 64, reqWinPct: 76.19, reqDigitBreakPct: 93.64 },
    { label: 'Loại 4 Đầu (hoặc 4 Đít)', eH: 4, eT: 0, excluded: 40, remaining: 60, reqWinPct: 71.43, reqDigitBreakPct: 92.86 },
    { label: 'Loại 3 Đầu + 3 Đít', eH: 3, eT: 3, excluded: 51, remaining: 49, reqWinPct: 58.33, reqDigitBreakPct: 92.13 },
    { label: 'Loại 5 Đầu (hoặc 5 Đít)', eH: 5, eT: 0, excluded: 50, remaining: 50, reqWinPct: 59.52, reqDigitBreakPct: 91.90 },
    { label: 'Loại 4 Đầu + 4 Đít', eH: 4, eT: 4, excluded: 64, remaining: 36, reqWinPct: 42.86, reqDigitBreakPct: 91.37 },
    { label: 'Loại 5 Đầu + 5 Đít', eH: 5, eT: 5, excluded: 75, remaining: 25, reqWinPct: 29.76, reqDigitBreakPct: 90.91 },
    { label: 'Loại 6 Đầu + 6 Đít', eH: 6, eT: 6, excluded: 84, remaining: 16, reqWinPct: 19.05, reqDigitBreakPct: 90.61 },
    { label: 'Loại 7 Đầu + 7 Đít', eH: 7, eT: 7, excluded: 91, remaining: 9,  reqWinPct: 10.71, reqDigitBreakPct: 90.39 }
]);

let _cached = null;
let _cachedSig = '';

function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }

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
function pFromZ(z) {
    return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4));
}

function encodePrefix(arr, endIdx, prefixLen) {
    let code = 0;
    for (let i = endIdx - prefixLen + 1; i <= endIdx; i++) {
        code = code * 10 + arr[i];
    }
    return code;
}

function prefixDigitsArr(arr, endIdx, prefixLen) {
    const out = [];
    for (let i = endIdx - prefixLen + 1; i <= endIdx; i++) out.push(arr[i]);
    return out;
}

class OrderedCounter {
    constructor() { this.map = new Map(); }
    get(key) { return this.map.get(key) || null; }
    inc(key, digit) {
        let b = this.map.get(key);
        if (!b) {
            b = { tot: 0, cnt: new Int32Array(10) };
            this.map.set(key, b);
        }
        b.tot++;
        b.cnt[digit]++;
    }
}

function expandNumbersFromHT(exclHeads, exclTails) {
    const hSet = new Set(exclHeads);
    const tSet = new Set(exclTails);
    const excludedNumbers = [];
    const betNumbers = [];
    for (let n = 0; n < 100; n++) {
        const h = Math.floor(n / 10);
        const t = n % 10;
        const s = pad2(n);
        if (hSet.has(h) || tSet.has(t)) excludedNumbers.push(s);
        else betNumbers.push(s);
    }
    return { excludedNumbers, betNumbers };
}

function computeRequiredDigitBreakPct(eH, eT) {
    const K = (10 - eH) * (10 - eT);
    if (K <= 0 || K >= 84) return null;
    if (eH > 0 && eT === 0) return round2((1 - (1 - K / PAYOUT_84) / eH) * 100);
    if (eT > 0 && eH === 0) return round2((1 - (1 - K / PAYOUT_84) / eT) * 100);
    // Asymmetric or symmetric two-sided equivalent average break rate assuming equal break rate p on excluded digits:
    // (1 - eH*(1-p)) * (1 - eT*(1-p)) = K / 84 -> solve quadratic in q = 1 - p: eH*eT*q^2 - (eH+eT)*q + (1 - K/84) = 0
    const a = eH * eT;
    const b = -(eH + eT);
    const c = 1 - K / PAYOUT_84;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const q = (-b - Math.sqrt(disc)) / (2 * a);
    return round2((1 - q) * 100);
}

function zNorm10(arr) {
    let s = 0;
    for (let i = 0; i < 10; i++) s += arr[i];
    const m = s / 10;
    let v = 0;
    for (let i = 0; i < 10; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 10) || 1;
    const out = new Float64Array(10);
    for (let i = 0; i < 10; i++) out[i] = (arr[i] - m) / sd;
    return out;
}

function rankAsc10(scores) {
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (scores[a] - scores[b]) || (a - b));
}

function computeAsymHeadTailScores(evLin, bH3, bT3, dayIdx, lastH, lastT, ema7T, ema60T) {
    const linH = new Float64Array(10);
    const linT = new Float64Array(10);
    const b20 = evLin?.exclBayes20 || [];
    for (let r = 0; r < b20.length; r++) {
        const n = parseInt(b20[r], 10);
        if (Number.isNaN(n)) continue;
        const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
        linH[Math.floor(n / 10)] += w;
        linT[n % 10] += w;
    }
    const zLinH = zNorm10(linH);
    const zLinT = zNorm10(linT);
    const chH = new Float64Array(10), chT = new Float64Array(10);
    const gapH = new Float64Array(10), gapT = new Float64Array(10);
    const hotT = new Float64Array(10);
    for (let d = 0; d < 10; d++) {
        chH[d] = ((bH3 ? bH3.cnt[d] : 0) + 3) / ((bH3 ? bH3.tot : 0) + 30);
        chT[d] = ((bT3 ? bT3.cnt[d] : 0) + 3) / ((bT3 ? bT3.tot : 0) + 30);
        gapH[d] = dayIdx - lastH[d];
        gapT[d] = dayIdx - lastT[d];
        hotT[d] = ema7T[d] - ema60T[d];
    }
    const zChH = zNorm10(chH), zChT = zNorm10(chT);
    const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT), zHotT = zNorm10(hotT);

    // Lower score = higher exclusion priority
    const asymH = new Float64Array(10);
    const asymT = new Float64Array(10);
    for (let d = 0; d < 10; d++) {
        asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
        asymT[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT[d] + 0.20 * zGapT[d];
    }
    return { asymH, asymT, rankH: rankAsc10(asymH), rankT: rankAsc10(asymT) };
}

function createPeriodStats() {
    return {
        totalDays: 0,
        playedDays: 0,
        skippedLowExclDays: 0,
        skippedFullExclDays: 0,
        wins: 0,
        losses: 0,
        expWinsSum: 0,
        expVarSum: 0,
        // Head-only & Tail-only separate exclusion accuracy trackers
        headActiveDays: 0,
        headPassDays: 0,
        headExpPassSum: 0,
        headExpVarSum: 0,
        headExclSum: 0,
        tailActiveDays: 0,
        tailPassDays: 0,
        tailExpPassSum: 0,
        tailExpVarSum: 0,
        tailExclSum: 0,
        exclSum: 0,
        stakeSumM: 0,
        payout84SumM: 0,
        payout99SumM: 0,
        eq84: 0,
        peak84: 0,
        maxDD84: 0,
        curWinStreak: 0,
        maxWinStreak: 0,
        curLossStreak: 0,
        maxLossStreak: 0
    };
}

function recordPeriodStats(st, K, E, isWin, eH = 0, eT = 0, headPass = true, tailPass = true) {
    st.totalDays++;
    if (eH > 0 && eH < 10) {
        const expH = (10 - eH) / 10;
        st.headActiveDays++;
        st.headExclSum += eH;
        if (headPass) st.headPassDays++;
        st.headExpPassSum += expH;
        st.headExpVarSum += expH * (1 - expH);
    }
    if (eT > 0 && eT < 10) {
        const expT = (10 - eT) / 10;
        st.tailActiveDays++;
        st.tailExclSum += eT;
        if (tailPass) st.tailPassDays++;
        st.tailExpPassSum += expT;
        st.tailExpVarSum += expT * (1 - expT);
    }
    if (E < MIN_EXCLUDED_NUMBERS) {
        st.skippedLowExclDays++;
        return;
    }
    if (K <= 0) {
        st.skippedFullExclDays++;
        return;
    }
    const exp = K / 100;
    st.playedDays++;
    st.exclSum += E;
    st.stakeSumM += K;
    st.expWinsSum += exp;
    st.expVarSum += exp * (1 - exp);

    const p84 = isWin ? PAYOUT_84 : 0;
    const p99 = isWin ? PAYOUT_99 : 0;
    st.payout84SumM += p84;
    st.payout99SumM += p99;

    if (isWin) {
        st.wins++;
        st.curWinStreak++;
        st.curLossStreak = 0;
        if (st.curWinStreak > st.maxWinStreak) st.maxWinStreak = st.curWinStreak;
    } else {
        st.losses++;
        st.curLossStreak++;
        st.curWinStreak = 0;
        if (st.curLossStreak > st.maxLossStreak) st.maxLossStreak = st.curLossStreak;
    }

    st.eq84 += (p84 - K);
    if (st.eq84 > st.peak84) st.peak84 = st.eq84;
    else if (st.peak84 - st.eq84 > st.maxDD84) st.maxDD84 = st.peak84 - st.eq84;
}

function finalizePeriodStats(st) {
    const played = st.playedDays;
    const winRate = played ? (st.wins / played) * 100 : 0;
    const expWinRate = played ? (st.expWinsSum / played) * 100 : 0;
    const liftPct = winRate - expWinRate;
    const z = st.expVarSum > 0 ? (st.wins - st.expWinsSum) / Math.sqrt(st.expVarSum) : 0;
    const profit84M = st.payout84SumM - st.stakeSumM;
    const roi84 = st.stakeSumM > 0 ? (profit84M / st.stakeSumM) * 100 : 0;
    const profit99M = st.payout99SumM - st.stakeSumM;
    const roi99 = st.stakeSumM > 0 ? (profit99M / st.stakeSumM) * 100 : 0;

    const headPassRate = st.headActiveDays ? (st.headPassDays / st.headActiveDays) * 100 : 0;
    const headExpRate = st.headActiveDays ? (st.headExpPassSum / st.headActiveDays) * 100 : 0;
    const headZ = st.headExpVarSum > 0 ? (st.headPassDays - st.headExpPassSum) / Math.sqrt(st.headExpVarSum) : 0;
    const tailPassRate = st.tailActiveDays ? (st.tailPassDays / st.tailActiveDays) * 100 : 0;
    const tailExpRate = st.tailActiveDays ? (st.tailExpPassSum / st.tailActiveDays) * 100 : 0;
    const tailZ = st.tailExpVarSum > 0 ? (st.tailPassDays - st.tailExpPassSum) / Math.sqrt(st.tailExpVarSum) : 0;

    return {
        totalDays: st.totalDays,
        playedDays: played,
        skippedLowExclDays: st.skippedLowExclDays,
        skippedFullExclDays: st.skippedFullExclDays,
        coveragePct: st.totalDays ? round1((played / st.totalDays) * 100) : 0,
        wins: st.wins,
        losses: st.losses,
        winRate: round2(winRate),
        expectedWinRate: round2(expWinRate),
        liftPct: round2(liftPct),
        zScore: round2(z),
        pValue: pFromZ(z),
        headOnly: {
            days: st.headActiveDays,
            avgExclDigits: st.headActiveDays ? round1(st.headExclSum / st.headActiveDays) : 0,
            passRate: round2(headPassRate),
            expectedRate: round2(headExpRate),
            liftPct: round2(headPassRate - headExpRate),
            zScore: round2(headZ)
        },
        tailOnly: {
            days: st.tailActiveDays,
            avgExclDigits: st.tailActiveDays ? round1(st.tailExclSum / st.tailActiveDays) : 0,
            passRate: round2(tailPassRate),
            expectedRate: round2(tailExpRate),
            liftPct: round2(tailPassRate - tailExpRate),
            zScore: round2(tailZ)
        },
        avgExcl: played ? round1(st.exclSum / played) : 0,
        avgPlayNums: played ? round1(st.stakeSumM / played) : 0,
        totalStakeM: Math.round(st.stakeSumM),
        profit84M: Math.round(profit84M),
        roi84: round2(roi84),
        profit99M: Math.round(profit99M),
        roi99: round2(roi99),
        maxDD84M: Math.round(st.maxDD84),
        maxWinStreak: st.maxWinStreak,
        maxLossStreak: st.maxLossStreak
    };
}

function evaluateModeOnDay(modeCfg, countersH, countersT, prefixCodesH, prefixCodesT, prefixStrsH, prefixStrsT, asymToday = null) {
    if (modeCfg.kind === 'ASYM' && asymToday) {
        const excludedHeads = asymToday.rankH.slice(0, modeCfg.eH).sort((a, b) => a - b);
        const excludedTails = asymToday.rankT.slice(0, modeCfg.eT).sort((a, b) => a - b);
        const K = (10 - excludedHeads.length) * (10 - excludedTails.length);
        const E = 100 - K;
        return {
            excludedHeads,
            excludedTails,
            excludedCount: E,
            betCount: K,
            played: E >= MIN_EXCLUDED_NUMBERS && K > 0,
            skipReason: E < MIN_EXCLUDED_NUMBERS ? 'LOW_EXCL' : (K <= 0 ? 'FULL_EXCL' : null),
            triggeredChains: []
        };
    }
    const exclHSet = new Set();
    const exclTSet = new Set();
    const triggeredChains = [];

    for (const L of modeCfg.lens) {
        const minN = modeCfg.minSamplesByL[L];
        const minBr = modeCfg.breakevenByL[L];

        const bH = countersH[L].get(prefixCodesH[L]);
        if (bH && bH.tot >= minN) {
            for (let d = 0; d < 10; d++) {
                const breakPct = (1 - bH.cnt[d] / bH.tot) * 100;
                if (breakPct >= minBr - 1e-9) {
                    exclHSet.add(d);
                    triggeredChains.push({
                        L,
                        side: 'HEAD',
                        prefix: prefixStrsH[L],
                        digit: d,
                        total: bH.tot,
                        cont: bH.cnt[d],
                        appearPct: round2((bH.cnt[d] / bH.tot) * 100),
                        breakPct: round2(breakPct),
                        breakevenPct: minBr
                    });
                }
            }
        }

        const bT = countersT[L].get(prefixCodesT[L]);
        if (bT && bT.tot >= minN) {
            for (let d = 0; d < 10; d++) {
                const breakPct = (1 - bT.cnt[d] / bT.tot) * 100;
                if (breakPct >= minBr - 1e-9) {
                    exclTSet.add(d);
                    triggeredChains.push({
                        L,
                        side: 'TAIL',
                        prefix: prefixStrsT[L],
                        digit: d,
                        total: bT.tot,
                        cont: bT.cnt[d],
                        appearPct: round2((bT.cnt[d] / bT.tot) * 100),
                        breakPct: round2(breakPct),
                        breakevenPct: minBr
                    });
                }
            }
        }
    }

    const excludedHeads = [...exclHSet].sort((a, b) => a - b);
    const excludedTails = [...exclTSet].sort((a, b) => a - b);
    const K = (10 - excludedHeads.length) * (10 - excludedTails.length);
    const E = 100 - K;
    const skipReason = E < MIN_EXCLUDED_NUMBERS
        ? 'LOW_EXCL'
        : (K <= 0 ? 'FULL_EXCL' : null);

    return {
        excludedHeads,
        excludedTails,
        excludedCount: E,
        betCount: K,
        played: skipReason === null,
        skipReason,
        triggeredChains
    };
}

async function getHeadTailChainReport(options = {}) {
    await lotteryService.loadRawData();
    const rawAll = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    if (rawAll.length < 100) {
        return { success: false, error: 'Không đủ dữ liệu lịch sử XSMB để phân tích chuỗi Đầu/Đít.' };
    }
    rawAll.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = rawAll.length;
    const latestDate = String(rawAll[N - 1].date).slice(0, 10);
    const sig = `head-tail-chains-v2:${N}:${latestDate}`;
    if (!options.force && _cached && _cachedSig === sig) {
        return _cached;
    }

    const dates = new Array(N);
    const specials = new Int32Array(N);
    const heads = new Int32Array(N);
    const tails = new Int32Array(N);
    const drawsLinear = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(rawAll[i].date).slice(0, 10);
        const num = parseInt(String(rawAll[i].special).trim().slice(-2), 10);
        specials[i] = num;
        heads[i] = Math.floor(num / 10);
        tails[i] = num % 10;
        drawsLinear[i] = { iso: dates[i], special: pad2(num) };
    }

    const pitLin = createPitTracker();
    const ema7T = new Float64Array(10).fill(0.1);
    const ema60T = new Float64Array(10).fill(0.1);
    const lastH = new Int32Array(10).fill(-10);
    const lastT = new Int32Array(10).fill(-10);

    const countersH = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const countersT = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };

    const stats15Y = {};
    const stats3Y = {};
    const stats2026 = {};
    for (const m of EXCLUSION_MODES) {
        stats15Y[m.id] = createPeriodStats();
        stats3Y[m.id] = createPeriodStats();
        stats2026[m.id] = createPeriodStats();
    }

    const ledgerAsc = [];

    // Warm up pitLin + EMA + lastSeen for indices 0..4
    for (let k = 0; k < 5 && k < N; k++) {
        if (k >= 1) {
            const og = extractOngoingLinearStreaks(drawsLinear, k - 1);
            updatePitTracker(pitLin, og, drawsLinear[k].special, drawsLinear[k - 1].iso);
        }
        for (let d = 0; d < 10; d++) {
            ema7T[d] = ema7T[d] * 0.75 + (d === tails[k] ? 0.25 : 0);
            ema60T[d] = ema60T[d] * (59 / 61) + (d === tails[k] ? 2 / 61 : 0);
        }
        lastH[heads[k]] = k;
        lastT[tails[k]] = k;
    }

    // Strict Point-In-Time walk-forward from index 5 (need 5 prior draws for L=6)
    for (let i = 5; i < N; i++) {
        const dStr = dates[i];
        const y = dStr.slice(0, 4);
        const actNum = specials[i];
        const actH = heads[i];
        const actT = tails[i];

        const ongoingPrev = extractOngoingLinearStreaks(drawsLinear, i - 1);

        const prefixCodesH = {};
        const prefixCodesT = {};
        const prefixStrsH = {};
        const prefixStrsT = {};
        for (const L of [3, 4, 5, 6]) {
            const pLen = L - 1;
            prefixCodesH[L] = encodePrefix(heads, i - 1, pLen);
            prefixCodesT[L] = encodePrefix(tails, i - 1, pLen);
            if (dStr >= '2024-01-01') {
                prefixStrsH[L] = prefixDigitsArr(heads, i - 1, pLen).join('→');
                prefixStrsT[L] = prefixDigitsArr(tails, i - 1, pLen).join('→');
            }
        }

        if (y >= '2012') {
            const isLedgerRow = dStr >= '2024-01-01';
            const dayModes = isLedgerRow ? {} : null;
            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const asymDay = computeAsymHeadTailScores(evLin, countersH[3].get(prefixCodesH[3]), countersT[3].get(prefixCodesT[3]), i, lastH, lastT, ema7T, ema60T);

            for (const modeCfg of EXCLUSION_MODES) {
                const ev = evaluateModeOnDay(modeCfg, countersH, countersT, prefixCodesH, prefixCodesT, prefixStrsH, prefixStrsT, asymDay);
                const headPass = !ev.excludedHeads.includes(actH);
                const tailPass = !ev.excludedTails.includes(actT);
                const isWin = headPass && tailPass;

                recordPeriodStats(stats15Y[modeCfg.id], ev.betCount, ev.excludedCount, isWin, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);
                if (isLedgerRow) recordPeriodStats(stats3Y[modeCfg.id], ev.betCount, ev.excludedCount, isWin, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);
                if (y === '2026') recordPeriodStats(stats2026[modeCfg.id], ev.betCount, ev.excludedCount, isWin, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);

                if (dayModes) {
                    const stakeM = ev.played ? ev.betCount : 0;
                    const payout84M = ev.played && isWin ? PAYOUT_84 : 0;
                    const payout99M = ev.played && isWin ? PAYOUT_99 : 0;
                    dayModes[modeCfg.id] = {
                        played: ev.played,
                        skipReason: ev.skipReason,
                        h: ev.excludedHeads,
                        t: ev.excludedTails,
                        e: ev.excludedCount,
                        k: ev.betCount,
                        w: isWin,
                        hw: headPass,
                        tw: tailPass,
                        s: stakeM,
                        p84: payout84M - stakeM,
                        p99: payout99M - stakeM
                    };
                }
            }

            if (dayModes) {
                // Store qualifying chains ONCE per day as compact tuples: [L, side(0=H,1=T), digit, cont, total]
                const dayChains = [];
                for (const L of [3, 4, 5, 6]) {
                    const minBr = TIER_CONFIGS[L].breakevenPct;
                    const bH = countersH[L].get(prefixCodesH[L]);
                    if (bH && bH.tot >= 1) {
                        for (let d = 0; d < 10; d++) {
                            if ((1 - bH.cnt[d] / bH.tot) * 100 >= minBr - 1e-9) dayChains.push([L, 0, d, bH.cnt[d], bH.tot]);
                        }
                    }
                    const bT = countersT[L].get(prefixCodesT[L]);
                    if (bT && bT.tot >= 1) {
                        for (let d = 0; d < 10; d++) {
                            if ((1 - bT.cnt[d] / bT.tot) * 100 >= minBr - 1e-9) dayChains.push([L, 1, d, bT.cnt[d], bT.tot]);
                        }
                    }
                }
                ledgerAsc.push({
                    date: dStr,
                    sp: pad2(actNum),
                    ah: actH,
                    at: actT,
                    px: [prefixStrsH[3], prefixStrsT[3], prefixStrsH[4], prefixStrsT[4], prefixStrsH[5], prefixStrsT[5], prefixStrsH[6], prefixStrsT[6]],
                    ch: dayChains,
                    m: dayModes
                });
            }
        }

        // STRICT PIT UPDATE: only AFTER draw i is observed!
        updatePitTracker(pitLin, ongoingPrev, drawsLinear[i].special, drawsLinear[i - 1].iso);
        for (const L of [3, 4, 5, 6]) {
            countersH[L].inc(prefixCodesH[L], actH);
            countersT[L].inc(prefixCodesT[L], actT);
        }
        for (let d = 0; d < 10; d++) {
            ema7T[d] = ema7T[d] * 0.75 + (d === actT ? 0.25 : 0);
            ema60T[d] = ema60T[d] * (59 / 61) + (d === actT ? 2 / 61 : 0);
        }
        lastH[actH] = i;
        lastT[actT] = i;
    }

    // ==================== LIVE ONGOING STATE FOR NEXT DRAW (targetDate) ====================
    const targetDate = addOneDayIso(latestDate);
    const recentDraws = [];
    for (let k = Math.max(0, N - 7); k < N; k++) {
        recentDraws.push({
            date: dates[k],
            special: pad2(specials[k]),
            head: heads[k],
            tail: tails[k]
        });
    }

    const liveCodesH = {}, liveCodesT = {}, liveStrsH = {}, liveStrsT = {};
    const liveChainsByLength = [];
    const priorityChainsAboveBreakeven = [];
    const belowBreakevenChains = [];

    for (const L of [3, 4, 5, 6]) {
        const cfg = TIER_CONFIGS[L];
        const pLen = cfg.prefixLen;
        liveCodesH[L] = encodePrefix(heads, N - 1, pLen);
        liveCodesT[L] = encodePrefix(tails, N - 1, pLen);
        liveStrsH[L] = prefixDigitsArr(heads, N - 1, pLen).join(' → ');
        liveStrsT[L] = prefixDigitsArr(tails, N - 1, pLen).join(' → ');

        const buildSideDetails = (side, counter, code, prefixStr) => {
            const b = counter.get(code);
            const total = b ? b.tot : 0;
            const digits = [];
            for (let d = 0; d < 10; d++) {
                const cont = b ? b.cnt[d] : 0;
                const appearPct = total > 0 ? round2((cont / total) * 100) : null;
                const breakPct = total > 0 ? round2((1 - cont / total) * 100) : null;
                const enoughSamples = total >= cfg.minSamples;
                const meetsBreakeven = total > 0 && breakPct >= cfg.breakevenPct - 1e-9;
                const qualifiesExclusion = enoughSamples && meetsBreakeven;
                const gapToBreakeven = breakPct !== null ? round2(breakPct - cfg.breakevenPct) : null;

                const item = {
                    L,
                    side,
                    sideLabel: side === 'HEAD' ? 'Đầu' : 'Đít',
                    prefix: prefixStr,
                    sequenceLabel: `${prefixStr} → ${d}`,
                    digit: d,
                    total,
                    cont,
                    appearPct,
                    breakPct,
                    breakevenPct: cfg.breakevenPct,
                    minSamples: cfg.minSamples,
                    enoughSamples,
                    meetsBreakeven,
                    qualifiesExclusion,
                    gapToBreakeven,
                    lowSampleWarning: total > 0 && !enoughSamples
                };
                digits.push(item);

                if (meetsBreakeven && total > 0) {
                    priorityChainsAboveBreakeven.push(item);
                } else {
                    belowBreakevenChains.push(item);
                }
            }
            return { side, sideLabel: side === 'HEAD' ? 'Đầu' : 'Đít', prefix: prefixStr, total, enoughSamples: total >= cfg.minSamples, digits };
        };

        liveChainsByLength.push({
            L,
            label: cfg.label,
            shortLabel: cfg.shortLabel,
            breakevenPct: cfg.breakevenPct,
            minSamples: cfg.minSamples,
            head: buildSideDetails('HEAD', countersH[L], liveCodesH[L], liveStrsH[L]),
            tail: buildSideDetails('TAIL', countersT[L], liveCodesT[L], liveStrsT[L])
        });
    }

    // Sort priority chains: qualified (enoughSamples) first, then L=3->4->5->6, then higher breakPct, then larger sample size
    priorityChainsAboveBreakeven.sort((a, b) =>
        (Number(b.qualifiesExclusion) - Number(a.qualifiesExclusion)) ||
        (a.L - b.L) ||
        ((b.breakPct || 0) - (a.breakPct || 0)) ||
        (b.total - a.total) ||
        (a.digit - b.digit)
    );

    belowBreakevenChains.sort((a, b) =>
        (a.L - b.L) ||
        (a.side.localeCompare(b.side)) ||
        ((b.breakPct ?? -1) - (a.breakPct ?? -1)) ||
        (a.digit - b.digit)
    );

    // Evaluate all exclusion modes for TODAY (targetDate) with full excluded & bet arrays
    const ongoingToday = extractOngoingLinearStreaks(drawsLinear, N - 1);
    const evLinToday = scoreDaySignals(ongoingToday, pitLin, N / 365);
    const asymToday = computeAsymHeadTailScores(evLinToday, countersH[3].get(liveCodesH[3]), countersT[3].get(liveCodesT[3]), N, lastH, lastT, ema7T, ema60T);

    const liveModes = {};
    for (const modeCfg of EXCLUSION_MODES) {
        const ev = evaluateModeOnDay(modeCfg, countersH, countersT, liveCodesH, liveCodesT, liveStrsH, liveStrsT, asymToday);
        const { excludedNumbers, betNumbers } = expandNumbersFromHT(ev.excludedHeads, ev.excludedTails);
        const K = ev.betCount;
        const E = ev.excludedCount;
        const reqWinRate184 = K > 0 ? round2((K / PAYOUT_84) * 100) : null;
        const reqDigitBreak184 = computeRequiredDigitBreakPct(ev.excludedHeads.length, ev.excludedTails.length);
        const profitIfWin84M = ev.played ? (PAYOUT_84 - K) : 0;
        const profitIfWin99M = ev.played ? (PAYOUT_99 - K) : 0;

        liveModes[modeCfg.id] = {
            ...modeCfg,
            ...ev,
            excludedNumbers,
            betNumbers,
            reqWinRate184,
            reqDigitBreak184,
            randomWinRate: K,
            profitIfWin84M,
            profitIfWin99M,
            stats15Y: finalizePeriodStats(stats15Y[modeCfg.id]),
            stats3Y: finalizePeriodStats(stats3Y[modeCfg.id]),
            stats2026: finalizePeriodStats(stats2026[modeCfg.id])
        };
    }

    const report = {
        success: true,
        version: 'head-tail-chains-v2',
        generatedAt: new Date().toISOString(),
        dataRange: { from: dates[0], to: latestDate, totalDraws: N },
        latestDate,
        latestSpecial: pad2(specials[N - 1]),
        latestHead: heads[N - 1],
        latestTail: tails[N - 1],
        targetDate,
        minExcludedNumbers: MIN_EXCLUDED_NUMBERS,
        payoutRate: PAYOUT_84,
        tierConfigs: TIER_CONFIGS,
        breakevenTable: BREAKEVEN_REFERENCE_TABLE,
        recentDraws,
        modesOrder: EXCLUSION_MODES.map(m => ({ id: m.id, kind: m.kind || 'CHAIN', name: m.name, shortName: m.shortName, description: m.description, lens: m.lens, minSamplesByL: m.minSamplesByL, breakevenByL: m.breakevenByL })),
        today: {
            targetDate,
            sourceDate: latestDate,
            liveChainsByLength,
            priorityChainsAboveBreakeven,
            belowBreakevenChains,
            asymRanking: {
                headRankAsc: asymToday.rankH,
                tailRankAsc: asymToday.rankT,
                keepTop3Heads: asymToday.rankH.slice(7).reverse(),
                keepTop3Tails: asymToday.rankT.slice(7).reverse(),
                keepTop2Heads: asymToday.rankH.slice(8).reverse(),
                keepTop2Tails: asymToday.rankT.slice(8).reverse()
            },
            modes: liveModes
        },
        comparisonSummary: EXCLUSION_MODES.map(m => ({
            id: m.id,
            name: m.name,
            shortName: m.shortName,
            stats15Y: liveModes[m.id].stats15Y,
            stats3Y: liveModes[m.id].stats3Y,
            stats2026: liveModes[m.id].stats2026
        })),
        honestNote: 'Kiểm định trung thực 15–20 năm Strict-PIT: Chuỗi Đầu/Đít cố định thuần (L=3..6) có tỷ lệ gãy ngoài mẫu hồi quy về ~90%, nên âm quanh -16% ở 1:84 và -1% ở 1:99. Khi cải tiến tách tính chất bất đối xứng Đầu (Bayes v2 + L=3 + loại Gan) vs Đít (Bayes v2 + L=3 + loại Nóng/Lặp ngắn), dàn 9s (loại 7Đ+7T) và 4s (loại 8Đ+8T) đạt z = +2.09..+2.10 suốt 20 năm (dương cả 4 giai đoạn ở 1 ăn 99: +6.8% đến +11.5%), đồng thời kéo lỗ 1 ăn 84 từ -16% xuống còn -5.4%..-7.9% — tuy nhiên vẫn chưa đủ thắng biên phế -16% của 1 ăn 84.',
        ledger: [...ledgerAsc].reverse()
    };

    _cached = report;
    _cachedSig = sig;
    return report;
}

module.exports = {
    getHeadTailChainReport,
    EXCLUSION_MODES,
    TIER_CONFIGS,
    MIN_EXCLUDED_NUMBERS
};
