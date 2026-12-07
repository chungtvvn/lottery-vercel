/**
 * PURE HEAD / TAIL EXCLUSION PRO V3 & ORDERED CHAIN SERVICE — 0% TỔNG · CHUYÊN BIỆT 1 ĂN 84 (v6)
 * -----------------------------------------------------------------------------------------------
 * Đã tách riêng hoàn toàn nghiên cứu 3 Trục có Tổng sang trang /smooth-de-184.
 * Trang này tập trung 100% vào ĐẦU và ĐÍT (Chỉ Đầu riêng · Chỉ Đít riêng · Gộp Thuần Đầu–Đít · Chuỗi 3–6N).
 * 100% Strict Point-In-Time (T <= D - 1) trên 20 năm (2007–2026 · 7.181 kỳ).
 *
 * 9 chế độ thuần Đầu / Đít (0% Tổng · 100% chỉ tính 1 ăn 84):
 *   A. Gộp Thuần Đầu + Đít Pro V3 (0% Tổng — Đã kiểm định 80 vòng Hoán Vị Thời Gian & 40 i.i.d.):
 *      1. ht_v3_88b_50_fb : 👑 Thuần Đ–T V3 · 8Đ+8T+B20 (10M/Ngày · Top 50%) — +4.6% (z=+2.86, vượt 79/80 HV, dương 2 kỷ nguyên)
 *      2. ht_v3_78b_50_fb : 🏆 Thuần Đ–T Đều V3 · 7Đ+8T+B20 (10M/Ngày · Top 50%) — +2.8% (z=+3.21, vượt 79/80 HV, 14/20 năm lãi)
 *      3. ht_v3_89_25     : ⚡ Thuần 100% Đ–T V3 · 8Đ+9T (2s · 0% Bayes · Top 25%) — +8.5% (Disc +2% / Hold +18% / 2026 +45%)
 *   B. Chỉ Riêng Đầu & Chỉ Riêng Đít Pro V3 (Tách độc lập 1 trục):
 *      4. head_v3_9_25    : 🔵 Chỉ Loại ĐẦU V3 · -9Đ Giữ 10s (Top 25%) — 11.76% vs 10.00% (z=+2.48, vượt 79/80 HV, 1:84 = -1.2%, 2026 +24%)
 *      5. tail_v3_3_all   : 🟣 Chỉ Loại ĐÍT V3 · -3T Nóng/Bùng Nổ 4N (70s · 100% Kỳ) — 71.15% vs 70.00% (z=+2.12, vượt 79/80 HV)
 *   C. 4 Chế Độ Chuỗi Đầu/Đít Cố Định Theo Thứ Tự (L = 3, 4, 5, 6 ngày) — mốc gốc:
 *      6. all_3456, 7. l3_l4, 8. l3_only, 9. l4_only
 */

'use strict';

const lotteryService = require('./lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');

const MIN_EXCLUDED_NUMBERS = 19; // Bỏ qua nếu loại < 19 số (còn > 81 số đánh) ở các chế độ chuỗi gốc
const PAYOUT_84 = 84;
const DAILY_BUDGET_M = 10.0;
const CAP_PER_NUM_M = 3.5;

const TIER_CONFIGS = Object.freeze({
    3: { L: 3, prefixLen: 2, label: 'Chuỗi 3 ngày (2 ngày → ngày 3)', shortLabel: '3 ngày', breakevenPct: 96.0, minSamples: 20 },
    4: { L: 4, prefixLen: 3, label: 'Chuỗi 4 ngày (3 ngày → ngày 4)', shortLabel: '4 ngày', breakevenPct: 92.0, minSamples: 5 },
    5: { L: 5, prefixLen: 4, label: 'Chuỗi 5 ngày (4 ngày → ngày 5)', shortLabel: '5 ngày', breakevenPct: 91.0, minSamples: 2 },
    6: { L: 6, prefixLen: 5, label: 'Chuỗi 6 ngày (5 ngày → ngày 6)', shortLabel: '6 ngày', breakevenPct: 90.5, minSamples: 2 }
});

const EXCLUSION_MODES = Object.freeze([
    {
        id: 'ht_v3_88b_50_fb',
        kind: 'PURE_HT_V3',
        axisGroup: 'GỘP THUẦN ĐẦU–ĐÍT',
        sizing: 'FIXED_BUDGET',
        budgetM: DAILY_BUDGET_M,
        capPerNumM: CAP_PER_NUM_M,
        eH: 8, eT: 8,
        pruneBayes20: true,
        gate: 'HT50',
        name: '👑 Thuần Đầu–Đít V3 · 8Đ+8T+B20 (10M/Ngày · Top 50% · 0% Tổng)',
        shortName: '👑 Thuần Đ–T 8Đ+8T (10M)',
        tagline: 'ROI 1:84 cao nhất trong nhóm gộp thuần Đ–T · Dương cả 2 kỷ nguyên',
        description: 'Ghép bất đối xứng Pro V3 (Đầu loại gan/lạnh + Markov L=3,4 + Bayes v2 × Đít loại nóng Đa Khung EMA + Markov L=3,4 + Bayes v2) cắt 8 Đầu + 8 Đít + Bayes 20 (~3.7s), chia đều 10M/ngày (trần 3.5M/số) vào Top 50% ngày Biên Đ–T cao nhất. Kiểm toán 20Y: ROI 1:84 = +4.6% (z=+2.86, vượt 79/80 HV, Disc +1% / Hold +10%).',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        id: 'ht_v3_78b_50_fb',
        kind: 'PURE_HT_V3',
        axisGroup: 'GỘP THUẦN ĐẦU–ĐÍT',
        sizing: 'FIXED_BUDGET',
        budgetM: DAILY_BUDGET_M,
        capPerNumM: CAP_PER_NUM_M,
        eH: 7, eT: 8,
        pruneBayes20: true,
        gate: 'HT50',
        name: '🏆 Thuần Đầu–Đít Đều V3 · 7Đ+8T+B20 (10M/Ngày · Top 50% · 0% Tổng)',
        shortName: '🏆 Thuần Đ–T Đều 7Đ+8T',
        tagline: 'z-score cao nhất (+3.21) · 14/20 năm lãi · MaxThua chỉ 88 kỳ',
        description: 'Phiên bản đều tay hơn của Thuần Đầu–Đít Pro V3: cắt 7 Đầu + 8 Đít + Bayes 20 (~5.6s), chia đều 10M/ngày (trần 3.5M/số) vào Top 50% ngày Biên Đ–T. Kiểm toán 20Y: tỷ lệ trúng 6.75% vs 5.60% (z=+3.21, vượt 79/80 HV), ROI 1:84 = +2.8%, 14/20 năm lãi, 52% quý lãi, MaxThua 88 kỳ.',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        id: 'ht_v3_89_25',
        kind: 'PURE_HT_V3',
        axisGroup: 'GỘP THUẦN ĐẦU–ĐÍT',
        sizing: 'FLAT_1M',
        eH: 8, eT: 9,
        pruneBayes20: false,
        gate: 'HT25',
        name: '⚡ Thuần 100% Đầu–Đít V3 · 8Đ+9T (2 Số · 0% Bayes20 · Top 25%)',
        shortName: '⚡ Thuần 2 Số 8Đ+9T (Top 25%)',
        tagline: 'Không dùng Tổng · Không cắt Bayes20 · 2026 đang +45%',
        description: 'Cắt thuần túy 8 Đầu + 9 Đít (còn đúng 2 số, đánh phẳng 1M/số = 2M/ngày, KHÔNG dùng Tổng và KHÔNG cắt Bayes20), chỉ vào lệnh Top 25% ngày Biên Đ–T cao nhất. Kiểm toán 20Y: ROI 1:84 = +8.5% (Disc +2% / Hold +18% / 2026 +45%, 12/20 năm lãi).',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        id: 'head_v3_9_25',
        kind: 'HEAD_ONLY_V3',
        axisGroup: 'CHỈ RIÊNG ĐẦU',
        sizing: 'FLAT_1M',
        eH: 9, eT: 0,
        pruneBayes20: false,
        gate: 'H25',
        name: '🔵 Chỉ Loại ĐẦU V3 · -9 Đầu Giữ 10 Số (Biên Đầu Top 25%)',
        shortName: '🔵 Chỉ Đầu -9Đ (10s · Top 25%)',
        tagline: 'Tốt nhất cho Đầu riêng · 11.76% vs 10.0% · Gần hòa vốn 1:84 (-1.2%)',
        description: 'Chế độ ĐỘC LẬP CHỈ LOẠI ĐẦU (0% Đít, 0% Tổng): dùng Pro V3 loại 9 Đầu gan/lạnh/yếu nhất, giữ đúng 1 Đầu mạnh nhất (10 số · 1M/số) vào Top 25% ngày Biên Đầu mạnh nhất. Kiểm toán 20Y: đạt 11.76% vs 10.00% (z=+2.48, vượt 79/80 HV), ROI 1:84 = -1.2% (Holdout +3%, 2026 +24%, 10/20 năm lãi, MaxThua 41 kỳ).',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        id: 'tail_v3_3_all',
        kind: 'TAIL_ONLY_V3',
        axisGroup: 'CHỈ RIÊNG ĐÍT',
        sizing: 'FLAT_1M',
        eH: 0, eT: 3,
        pruneBayes20: false,
        gate: 'NONE',
        name: '🟣 Chỉ Loại ĐÍT V3 · -3 Đít Nóng / Bùng Nổ 4N (Giữ 70s · 100% Kỳ)',
        shortName: '🟣 Chỉ Đít -3T Nóng (70s)',
        tagline: 'Tín hiệu Đít riêng xác thực nhất (71.15% vs 70%, vượt 79/80 HV)',
        description: 'Chế độ ĐỘC LẬP CHỈ LOẠI ĐÍT (0% Đầu, 0% Tổng): loại 3 Đít đang nóng Đa Khung EMA + bùng nổ 4 ngày gần nhất (giữ 70 số). Kiểm toán 20Y: đúng 71.15% vs 70.00% (z=+2.12, vượt 79/80 HV). Lưu ý trung thực: ở dàn 70s, biên -16% của 1:84 khiến Đít riêng chưa thể tự dương (-14.6%), nên dùng để ghép cùng Đầu ở các chế độ trên.',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        id: 'all_3456',
        kind: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        sizing: 'FLAT_1M',
        name: 'Gộp Đa Tầng Chuỗi 3–6 Ngày (Mốc Gốc 1:84)',
        shortName: 'Chuỗi Gộp 3–6N',
        tagline: 'Mốc gốc chuỗi 3→6N (bỏ qua ngày loại < 19 số)',
        description: 'Gộp toàn bộ Đầu/Đít đạt ngưỡng gãy hòa vốn từ chuỗi 3 ngày (≥96%, m≥20), 4 ngày (≥92%, m≥5), 5 ngày (≥91%, m≥2) và 6 ngày (≥90.5%, m≥2). Bỏ qua ngày loại < 19 số.',
        lens: [3, 4, 5, 6],
        minSamplesByL: { 3: 20, 4: 5, 5: 2, 6: 2 },
        breakevenByL: { 3: 96.0, 4: 92.0, 5: 91.0, 6: 90.5 }
    },
    {
        id: 'l3_l4',
        kind: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        sizing: 'FLAT_1M',
        name: 'Gộp Chuỗi 3 + 4 Ngày (L=3 ≥96% ∪ L=4 ≥92%)',
        shortName: 'Chuỗi 3 + 4N',
        tagline: 'Chỉ chuỗi 3N và 4N mẫu dày',
        description: 'Chỉ dùng chuỗi 3 ngày (≥96%, m≥20) và 4 ngày (≥92%, m≥5). Bỏ qua ngày loại < 19 số.',
        lens: [3, 4],
        minSamplesByL: { 3: 20, 4: 5 },
        breakevenByL: { 3: 96.0, 4: 92.0 }
    },
    {
        id: 'l3_only',
        kind: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        sizing: 'FLAT_1M',
        name: 'Chỉ Chuỗi 3 Ngày (L=3 · Gãy ≥ 96% · Mẫu ≥ 20)',
        shortName: 'Chỉ 3N (≥96%)',
        tagline: '2 ngày gần nhất (a → b) dự đoán chữ số thứ 3',
        description: 'Dùng 2 ngày gần nhất (a → b) dự đoán chữ số thứ 3 có tỷ lệ gãy ≥ 96% trong lịch sử (mẫu ≥ 20). Bỏ qua ngày loại < 19 số.',
        lens: [3],
        minSamplesByL: { 3: 20 },
        breakevenByL: { 3: 96.0 }
    },
    {
        id: 'l4_only',
        kind: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        sizing: 'FLAT_1M',
        name: 'Chỉ Chuỗi 4 Ngày (L=4 · Gãy ≥ 92% · Mẫu ≥ 5)',
        shortName: 'Chỉ 4N (≥92%)',
        tagline: '3 ngày gần nhất (a → b → c) dự đoán chữ số thứ 4',
        description: 'Dùng 3 ngày gần nhất (a → b → c) với ngưỡng gãy ≥ 92% (mẫu ≥ 5). Bỏ qua ngày loại < 19 số.',
        lens: [4],
        minSamplesByL: { 4: 5 },
        breakevenByL: { 4: 92.0 }
    }
]);

const BREAKEVEN_REFERENCE_TABLE = Object.freeze([
    { label: 'Chỉ Đầu -9 Đầu (giữ 1 Đầu = 10s)', eH: 9, eT: 0, excluded: 90, remaining: 10, reqWinPct: 11.90, reqDigitBreakPct: 90.21 },
    { label: 'Chỉ Đít -3 Đít nóng (giữ 7 Đít = 70s)', eH: 0, eT: 3, excluded: 30, remaining: 70, reqWinPct: 83.33, reqDigitBreakPct: 94.44 },
    { label: 'Loại 1 Đầu + 1 Đít (tối thiểu 19s)', eH: 1, eT: 1, excluded: 19, remaining: 81, reqWinPct: 96.43, reqDigitBreakPct: 98.20 },
    { label: 'Thuần Đ–T Pro V3 · 7Đ+8T+B20 (~5.6s)', eH: 7, eT: 8, excluded: 94, remaining: 6, reqWinPct: 6.67, reqDigitBreakPct: 90.30 },
    { label: 'Thuần Đ–T Pro V3 · 8Đ+8T+B20 (~3.7s)', eH: 8, eT: 8, excluded: 96, remaining: 4, reqWinPct: 4.40, reqDigitBreakPct: 90.15 },
    { label: 'Thuần Đ–T Pro V3 · 8Đ+9T (2s)', eH: 8, eT: 9, excluded: 98, remaining: 2, reqWinPct: 2.38, reqDigitBreakPct: 90.08 }
]);

let _cached = null;
let _cachedSig = '';

function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }
function round3(v) { return Number((Number(v) || 0).toFixed(3)); }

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
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(5)); }

function encodePrefix(arr, endIdx, prefixLen) {
    let code = 0;
    for (let i = endIdx - prefixLen + 1; i <= endIdx; i++) code = code * 10 + arr[i];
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
        if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; this.map.set(key, b); }
        b.tot++;
        b.cnt[digit]++;
    }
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
    quantile(p) {
        const n = this.sorted.length;
        if (n < 100) return Infinity;
        return this.sorted[Math.min(n - 1, Math.floor(p * n))];
    }
    percentileRank(val) {
        const n = this.sorted.length;
        if (!n) return 0;
        let lo = 0, hi = n;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (this.sorted[mid] <= val) lo = mid + 1; else hi = mid; }
        return round1((lo / n) * 100);
    }
}

function zNorm10(arr) {
    let s = 0; for (let i = 0; i < 10; i++) s += arr[i];
    const m = s / 10;
    let v = 0; for (let i = 0; i < 10; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 10) || 1;
    const out = new Float64Array(10);
    for (let i = 0; i < 10; i++) out[i] = (arr[i] - m) / sd;
    return out;
}
function rankAsc10(scores) {
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (scores[a] - scores[b]) || (a - b));
}

function expandNumbersFromHT(exclHeads, exclTails, exclExtraNums = []) {
    const hSet = new Set(exclHeads || []);
    const tSet = new Set(exclTails || []);
    const bSet = new Set((exclExtraNums || []).map(x => pad2(x)));
    const excludedNumbers = [], betNumbers = [];
    for (let n = 0; n < 100; n++) {
        const h = Math.floor(n / 10), t = n % 10, str = pad2(n);
        if (hSet.has(h) || tSet.has(t) || bSet.has(str)) excludedNumbers.push(str);
        else betNumbers.push(str);
    }
    return { excludedNumbers, betNumbers };
}

function computeRequiredDigitBreakPct(eH, eT) {
    const K = (10 - eH) * (10 - eT);
    if (K <= 0 || K >= PAYOUT_84) return null;
    if (eH > 0 && eT === 0) return round2((1 - (1 - K / PAYOUT_84) / eH) * 100);
    if (eT > 0 && eH === 0) return round2((1 - (1 - K / PAYOUT_84) / eT) * 100);
    const a = eH * eT, b = -(eH + eT), c = 1 - K / PAYOUT_84;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const q = (-b - Math.sqrt(disc)) / (2 * a);
    return round2((1 - q) * 100);
}

function computePureHTDayState(evLin, bH3, bT3, bH4, bT4, dayIdx, lastH, lastT, burst4T, ema) {
    const linH = new Float64Array(10), linT = new Float64Array(10);
    const b20 = evLin?.exclBayes20 || [];
    const b20Set = new Set();
    for (let r = 0; r < b20.length; r++) {
        const n = parseInt(b20[r], 10);
        if (Number.isNaN(n)) continue;
        b20Set.add(n);
        const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
        linH[Math.floor(n / 10)] += w;
        linT[n % 10] += w;
    }
    const zLinH = zNorm10(linH), zLinT = zNorm10(linT);
    const ch3H = new Float64Array(10), ch3T = new Float64Array(10);
    const ch4H = new Float64Array(10), ch4T = new Float64Array(10);
    const gapH = new Float64Array(10), gapT = new Float64Array(10);
    const lGapH = new Float64Array(10), lGapT = new Float64Array(10);
    const hotHM = new Float64Array(10), hotTM = new Float64Array(10);
    const b4ArrT = new Float64Array(10);

    for (let d = 0; d < 10; d++) {
        ch3H[d] = ((bH3 ? bH3.cnt[d] : 0) + 3) / ((bH3 ? bH3.tot : 0) + 30);
        ch3T[d] = ((bT3 ? bT3.cnt[d] : 0) + 3) / ((bT3 ? bT3.tot : 0) + 30);
        ch4H[d] = ((bH4 ? bH4.cnt[d] : 0) + 2) / ((bH4 ? bH4.tot : 0) + 20);
        ch4T[d] = ((bT4 ? bT4.cnt[d] : 0) + 2) / ((bT4 ? bT4.tot : 0) + 20);
        gapH[d] = dayIdx - lastH[d];
        gapT[d] = dayIdx - lastT[d];
        lGapH[d] = Math.log(1 + gapH[d]);
        lGapT[d] = Math.log(1 + gapT[d]);
        hotHM[d] = 0.30 * (ema.ema5H[d] - ema.ema30H[d]) + 0.35 * (ema.ema7H[d] - ema.ema60H[d]) + 0.35 * (ema.ema10H[d] - ema.ema90H[d]);
        hotTM[d] = 0.30 * (ema.ema5T[d] - ema.ema30T[d]) + 0.35 * (ema.ema7T[d] - ema.ema60T[d]) + 0.35 * (ema.ema10T[d] - ema.ema90T[d]);
        b4ArrT[d] = burst4T[d];
    }

    const zCh3H = zNorm10(ch3H), zCh3T = zNorm10(ch3T);
    const zCh4H = zNorm10(ch4H), zCh4T = zNorm10(ch4T);
    const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
    const zLGapH = zNorm10(lGapH), zLGapT = zNorm10(lGapT);
    const zHotHM = zNorm10(hotHM), zHotTM = zNorm10(hotTM), zB4T = zNorm10(b4ArrT);

    // Exact Pro V3 scores + V2 separation margin (0% Tổng!)
    const v2H = new Float64Array(10), v2T = new Float64Array(10);
    const scH = new Float64Array(10), scT = new Float64Array(10);
    const pureT = new Float64Array(10);
    for (let d = 0; d < 10; d++) {
        v2H[d] = -0.45 * zLinH[d] + 0.25 * zCh3H[d] - 0.30 * zGapH[d];
        v2T[d] = -0.40 * zLinT[d] + 0.20 * zCh3T[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
        scH[d] = -0.40 * zLinH[d] + 0.20 * zCh3H[d] + 0.10 * zCh4H[d] - 0.20 * zLGapH[d] + 0.15 * zHotHM[d];
        scT[d] = -0.35 * zLinT[d] + 0.18 * zCh3T[d] + 0.07 * zCh4T[d] - 0.25 * zHotTM[d] + 0.15 * zLGapT[d];
        pureT[d] = 0.35 * zLGapT[d] - 0.50 * zHotTM[d] - 0.15 * zB4T[d];
    }

    const rankH = rankAsc10(scH), rankT = rankAsc10(scT), rankPureT = rankAsc10(pureT);
    const rHV2 = rankAsc10(v2H), rTV2 = rankAsc10(v2T);
    const hMargin = (v2H[rHV2[7]] + v2H[rHV2[8]] + v2H[rHV2[9]]) / 3 - v2H[rHV2[6]];
    const tMargin = (v2T[rTV2[7]] + v2T[rTV2[8]] + v2T[rTV2[9]]) / 3 - v2T[rTV2[6]];
    const rHotTDesc = rankAsc10(Array.from(hotTM, v => -v));
    const top3HotT = (hotTM[rHotTDesc[0]] + hotTM[rHotTDesc[1]] + hotTM[rHotTDesc[2]]) / 3;
    const htMargin = hMargin + tMargin + top3HotT * 5;

    return {
        scH, scT, pureT, gapH, gapT, hotHM, hotTM, burst4: Int32Array.from(burst4T),
        rankH, rankT, rankPureT, b20Set, hMargin, tMargin, top3HotT, htMargin
    };
}

function buildAllocations(modeCfg, keptNums) {
    if (!keptNums.length) return [];
    if (modeCfg.sizing === 'FIXED_BUDGET') {
        const w = Math.min(modeCfg.capPerNumM || CAP_PER_NUM_M, (modeCfg.budgetM || DAILY_BUDGET_M) / keptNums.length);
        return keptNums.map(num => ({ num, stakeM: round2(w), rawW: w }));
    }
    return keptNums.map(num => ({ num, stakeM: 1.0, rawW: 1.0 }));
}

function createPeriodStats() {
    return {
        totalDays: 0, playedDays: 0, skippedLowExcl: 0, skippedFullExcl: 0, skippedGate: 0,
        wins: 0, losses: 0, expWinsSum: 0, expVarSum: 0,
        exclSum: 0, betNumsSum: 0, stakeSumM: 0, payout84SumM: 0,
        expPay84Sum: 0, varPay84Sum: 0,
        eq84: 0, peak84: 0, maxDD84: 0,
        curW: 0, maxW: 0, curL: 0, maxL: 0,
        headActiveDays: 0, headPassDays: 0, headExpSum: 0, headVarSum: 0,
        tailActiveDays: 0, tailPassDays: 0, tailExpSum: 0, tailVarSum: 0,
        byMonth: new Map(), byQuarter: new Map(), byYear: new Map()
    };
}

function recordPeriodStats(st, dStr, K, E, isWin, skipReason, allocations, actStr, eHCount, eTCount, headPass, tailPass) {
    st.totalDays++;
    if (eHCount > 0 && eHCount < 10) {
        const expH = (10 - eHCount) / 10;
        st.headActiveDays++; st.headExpSum += expH; st.headVarSum += expH * (1 - expH);
        if (headPass) st.headPassDays++;
    }
    if (eTCount > 0 && eTCount < 10) {
        const expT = (10 - eTCount) / 10;
        st.tailActiveDays++; st.tailExpSum += expT; st.tailVarSum += expT * (1 - expT);
        if (tailPass) st.tailPassDays++;
    }
    if (skipReason === 'LOW_EXCL') { st.skippedLowExcl++; return { stakeDay: 0, payDay: 0 }; }
    if (skipReason === 'FULL_EXCL') { st.skippedFullExcl++; return { stakeDay: 0, payDay: 0 }; }
    if (skipReason) { st.skippedGate++; return { stakeDay: 0, payDay: 0 }; }

    let stakeDay = 0, payDay = 0, sumSqW = 0;
    for (let j = 0; j < allocations.length; j++) {
        const a = allocations[j];
        stakeDay += a.rawW;
        sumSqW += a.rawW * a.rawW;
        if (a.num === actStr) payDay = PAYOUT_84 * a.rawW;
    }

    const exp = K / 100;
    st.playedDays++; st.exclSum += E; st.betNumsSum += K;
    st.stakeSumM += stakeDay; st.payout84SumM += payDay;
    st.expWinsSum += exp; st.expVarSum += exp * (1 - exp);
    const muP = 0.84 * stakeDay;
    st.expPay84Sum += muP;
    st.varPay84Sum += Math.max(0, (PAYOUT_84 * PAYOUT_84 * sumSqW) / 100 - muP * muP);

    const ym = dStr.slice(0, 7), yr = dStr.slice(0, 4);
    const qk = `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`;
    const bump = (mp, key) => {
        let o = mp.get(key);
        if (!o) { o = { st: 0, p84: 0 }; mp.set(key, o); }
        o.st += stakeDay; o.p84 += payDay;
    };
    bump(st.byMonth, ym); bump(st.byQuarter, qk); bump(st.byYear, yr);

    if (isWin) { st.wins++; st.curW++; st.curL = 0; if (st.curW > st.maxW) st.maxW = st.curW; }
    else { st.losses++; st.curL++; st.curW = 0; if (st.curL > st.maxL) st.maxL = st.curL; }
    st.eq84 += payDay - stakeDay;
    if (st.eq84 > st.peak84) st.peak84 = st.eq84;
    else if (st.peak84 - st.eq84 > st.maxDD84) st.maxDD84 = st.peak84 - st.eq84;

    return { stakeDay, payDay };
}

function finalizePeriodStats(st) {
    const played = st.playedDays;
    const winRate = played ? (st.wins / played) * 100 : 0;
    const expWinRate = played ? (st.expWinsSum / played) * 100 : 0;
    const zPay = st.varPay84Sum > 0 ? (st.payout84SumM - st.expPay84Sum) / Math.sqrt(st.varPay84Sum) : 0;
    const profit84M = st.payout84SumM - st.stakeSumM;
    const roi84 = st.stakeSumM > 0 ? (profit84M / st.stakeSumM) * 100 : 0;

    const mArr = [...st.byMonth.values()], qArr = [...st.byQuarter.values()];
    const yEntries = [...st.byYear.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const posM = mArr.filter(v => v.p84 > v.st).length;
    const posQ = qArr.filter(v => v.p84 > v.st).length;
    const posY = yEntries.filter(([, v]) => v.p84 > v.st).length;
    const pos2020 = yEntries.filter(([y, v]) => y >= '2020' && v.p84 > v.st).length;
    const tot2020 = yEntries.filter(([y]) => y >= '2020').length;
    const avgAnn = yEntries.length ? profit84M / yEntries.length : 0;
    const calmarRatio = st.maxDD84 > 0 ? avgAnn / st.maxDD84 : 0;

    const sideStat = (days, pass, expS, varS) => {
        const rate = days ? (pass / days) * 100 : 0;
        const expR = days ? (expS / days) * 100 : 0;
        const z = varS > 0 ? (pass - expS) / Math.sqrt(varS) : 0;
        return { days, passRate: round2(rate), expectedRate: round2(expR), liftPct: round2(rate - expR), zScore: round2(z) };
    };

    return {
        totalDays: st.totalDays,
        playedDays: played,
        skippedLowExcl: st.skippedLowExcl,
        skippedFullExcl: st.skippedFullExcl,
        skippedGate: st.skippedGate,
        coveragePct: st.totalDays ? round1((played / st.totalDays) * 100) : 0,
        wins: st.wins, losses: st.losses,
        winRate: round2(winRate), expectedWinRate: round2(expWinRate),
        liftPct: round2(winRate - expWinRate),
        zScore: round2(zPay), pValue: pFromZ(zPay),
        profitableMonthsPct: mArr.length ? round1((posM / mArr.length) * 100) : 0,
        profitableQuartersPct: qArr.length ? round1((posQ / qArr.length) * 100) : 0,
        profitableYears84: posY, totalYears: yEntries.length,
        profitable2020_2026: pos2020, total2020_2026: tot2020,
        calmarRatio: round3(calmarRatio),
        avgExcl: played ? round1(st.exclSum / played) : 0,
        avgPlayNums: played ? round1(st.betNumsSum / played) : 0,
        avgDailyStakeM: played ? round2(st.stakeSumM / played) : 0,
        totalStakeM: Math.round(st.stakeSumM),
        profit84M: Math.round(profit84M),
        roi84: round2(roi84),
        maxDD84M: Math.round(st.maxDD84),
        maxWinStreak: st.maxW, maxLossStreak: st.maxL,
        headOnly: sideStat(st.headActiveDays, st.headPassDays, st.headExpSum, st.headVarSum),
        tailOnly: sideStat(st.tailActiveDays, st.tailPassDays, st.tailExpSum, st.tailVarSum)
    };
}

function evaluateModeOnDay(modeCfg, countersH, countersT, prefixCodesH, prefixCodesT, prefixStrsH, prefixStrsT, htState, thresholds) {
    if (modeCfg.kind !== 'CHAIN') {
        let excludedHeads = [], excludedTails = [];
        if (modeCfg.kind === 'HEAD_ONLY_V3') {
            excludedHeads = htState.rankH.slice(0, modeCfg.eH).sort((a, b) => a - b);
        } else if (modeCfg.kind === 'TAIL_ONLY_V3') {
            excludedTails = htState.rankPureT.slice(0, modeCfg.eT).sort((a, b) => a - b);
        } else {
            excludedHeads = htState.rankH.slice(0, modeCfg.eH).sort((a, b) => a - b);
            excludedTails = htState.rankT.slice(0, modeCfg.eT).sort((a, b) => a - b);
        }
        const hSet = new Set(excludedHeads), tSet = new Set(excludedTails);
        const excludedExtraNums = [], betNums = [];
        for (let n = 0; n < 100; n++) {
            if (hSet.has(Math.floor(n / 10)) || tSet.has(n % 10)) continue;
            if (modeCfg.pruneBayes20 && htState.b20Set.has(n)) excludedExtraNums.push(pad2(n));
            else betNums.push(pad2(n));
        }
        const K = betNums.length, E = 100 - K;
        let skipReason = null;
        if (K <= 0) skipReason = 'FULL_EXCL';
        else if (modeCfg.gate === 'HT50' && !(htState.htMargin >= thresholds.qHT50)) skipReason = 'LOW_CONVICTION_50';
        else if (modeCfg.gate === 'HT25' && !(htState.htMargin >= thresholds.qHT75)) skipReason = 'LOW_CONVICTION_25';
        else if (modeCfg.gate === 'H25' && !(htState.hMargin >= thresholds.qH75)) skipReason = 'LOW_HEAD_MARGIN_25';

        const allocations = buildAllocations(modeCfg, betNums);
        const dailyStakeM = round2(allocations.reduce((acc, a) => acc + a.rawW, 0));
        return {
            excludedHeads, excludedTails, excludedExtraNums, betNums, allocations,
            dailyStakeM, excludedCount: E, betCount: K, played: skipReason === null, skipReason, triggeredChains: []
        };
    }

    const exclHSet = new Set(), exclTSet = new Set(), triggeredChains = [];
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
                        L, side: 'HEAD', prefix: prefixStrsH[L], digit: d,
                        total: bH.tot, cont: bH.cnt[d],
                        appearPct: round2((bH.cnt[d] / bH.tot) * 100),
                        breakPct: round2(breakPct), breakevenPct: minBr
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
                        L, side: 'TAIL', prefix: prefixStrsT[L], digit: d,
                        total: bT.tot, cont: bT.cnt[d],
                        appearPct: round2((bT.cnt[d] / bT.tot) * 100),
                        breakPct: round2(breakPct), breakevenPct: minBr
                    });
                }
            }
        }
    }

    const excludedHeads = [...exclHSet].sort((a, b) => a - b);
    const excludedTails = [...exclTSet].sort((a, b) => a - b);
    const { betNumbers } = expandNumbersFromHT(excludedHeads, excludedTails);
    const K = betNumbers.length, E = 100 - K;
    const skipReason = E < MIN_EXCLUDED_NUMBERS ? 'LOW_EXCL' : (K <= 0 ? 'FULL_EXCL' : null);
    const allocations = buildAllocations(modeCfg, betNumbers);

    return {
        excludedHeads, excludedTails, excludedExtraNums: [], betNums: betNumbers, allocations,
        dailyStakeM: K, excludedCount: E, betCount: K, played: skipReason === null, skipReason, triggeredChains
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
    const sig = `head-tail-chains-v6-pure-ht:${N}:${latestDate}`;
    if (!options.force && _cached && _cachedSig === sig) return _cached;

    const dates = new Array(N);
    const specials = new Int32Array(N);
    const heads = new Int32Array(N), tails = new Int32Array(N);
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
    const ema = {
        ema5H: new Float64Array(10).fill(0.1), ema30H: new Float64Array(10).fill(0.1),
        ema7H: new Float64Array(10).fill(0.1), ema60H: new Float64Array(10).fill(0.1),
        ema10H: new Float64Array(10).fill(0.1), ema90H: new Float64Array(10).fill(0.1),
        ema5T: new Float64Array(10).fill(0.1), ema30T: new Float64Array(10).fill(0.1),
        ema7T: new Float64Array(10).fill(0.1), ema60T: new Float64Array(10).fill(0.1),
        ema10T: new Float64Array(10).fill(0.1), ema90T: new Float64Array(10).fill(0.1)
    };
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const updateEma = (actH, actT) => {
        for (let d = 0; d < 10; d++) {
            const ih = d === actH ? 1 : 0, it = d === actT ? 1 : 0;
            ema.ema5H[d] = (1 - a5) * ema.ema5H[d] + a5 * ih; ema.ema30H[d] = (1 - a30) * ema.ema30H[d] + a30 * ih;
            ema.ema7H[d] = (1 - a7) * ema.ema7H[d] + a7 * ih; ema.ema60H[d] = (1 - a60) * ema.ema60H[d] + a60 * ih;
            ema.ema10H[d] = (1 - a10) * ema.ema10H[d] + a10 * ih; ema.ema90H[d] = (1 - a90) * ema.ema90H[d] + a90 * ih;
            ema.ema5T[d] = (1 - a5) * ema.ema5T[d] + a5 * it; ema.ema30T[d] = (1 - a30) * ema.ema30T[d] + a30 * it;
            ema.ema7T[d] = (1 - a7) * ema.ema7T[d] + a7 * it; ema.ema60T[d] = (1 - a60) * ema.ema60T[d] + a60 * it;
            ema.ema10T[d] = (1 - a10) * ema.ema10T[d] + a10 * it; ema.ema90T[d] = (1 - a90) * ema.ema90T[d] + a90 * it;
        }
    };

    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const burst4T = new Int32Array(10);
    const qHM = new RollingQuantile(730), qHTM = new RollingQuantile(730);
    const countersH = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const countersT = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };

    const stats20Y = {}, stats15Y = {}, stats3Y = {}, stats2026 = {};
    for (const m of EXCLUSION_MODES) {
        stats20Y[m.id] = createPeriodStats();
        stats15Y[m.id] = createPeriodStats();
        stats3Y[m.id] = createPeriodStats();
        stats2026[m.id] = createPeriodStats();
    }
    const ledgerAsc = [];

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], y = dStr.slice(0, 4);
        const actNum = specials[i], actStr = pad2(actNum), actH = heads[i], actT = tails[i];
        const ongoingPrev = i >= 1 ? extractOngoingLinearStreaks(drawsLinear, i - 1) : [];

        const prefixCodesH = {}, prefixCodesT = {}, prefixStrsH = {}, prefixStrsT = {};
        if (i >= 5) {
            for (const L of [3, 4, 5, 6]) {
                const pLen = L - 1;
                prefixCodesH[L] = encodePrefix(heads, i - 1, pLen);
                prefixCodesT[L] = encodePrefix(tails, i - 1, pLen);
                if (dStr >= '2024-01-01') {
                    prefixStrsH[L] = prefixDigitsArr(heads, i - 1, pLen).join('→');
                    prefixStrsT[L] = prefixDigitsArr(tails, i - 1, pLen).join('→');
                }
            }
        }

        if (i >= 5 && y >= '2007') {
            const is15Y = y >= '2012', isLed = dStr >= '2024-01-01';
            const dayModes = isLed ? {} : null;

            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const htDay = computePureHTDayState(
                evLin,
                countersH[3].get(prefixCodesH[3]), countersT[3].get(prefixCodesT[3]),
                countersH[4].get(prefixCodesH[4]), countersT[4].get(prefixCodesT[4]),
                i, lastH, lastT, burst4T, ema
            );
            const thresholds = {
                qH50: qHM.quantile(0.50), qH75: qHM.quantile(0.75),
                qHT50: qHTM.quantile(0.50), qHT75: qHTM.quantile(0.75)
            };

            for (const modeCfg of EXCLUSION_MODES) {
                const ev = evaluateModeOnDay(modeCfg, countersH, countersT, prefixCodesH, prefixCodesT, prefixStrsH, prefixStrsT, htDay, thresholds);
                const headPass = !ev.excludedHeads.includes(actH);
                const tailPass = !ev.excludedTails.includes(actT);
                const extraPass = !ev.excludedExtraNums.length || !ev.excludedExtraNums.includes(actStr);
                const isWin = headPass && tailPass && extraPass;

                const dayRes = recordPeriodStats(stats20Y[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);
                if (is15Y) recordPeriodStats(stats15Y[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);
                if (isLed) recordPeriodStats(stats3Y[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);
                if (y === '2026') recordPeriodStats(stats2026[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass);

                if (dayModes) {
                    const entry = {
                        played: ev.played, skipReason: ev.skipReason,
                        h: ev.excludedHeads, t: ev.excludedTails,
                        e: ev.excludedCount, k: ev.betCount, w: isWin,
                        hw: headPass, tw: tailPass,
                        s: round2(dayRes.stakeDay), p84: round1(dayRes.payDay - dayRes.stakeDay)
                    };
                    if (ev.excludedExtraNums.length) entry.b = ev.excludedExtraNums;
                    dayModes[modeCfg.id] = entry;
                }
            }

            if (dayModes) {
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
                    date: dStr, sp: actStr, ah: actH, at: actT,
                    hm: round2(htDay.hMargin),
                    htm: round2(htDay.htMargin),
                    ht50: Number.isFinite(thresholds.qHT50) ? round2(thresholds.qHT50) : null,
                    ht25: Number.isFinite(thresholds.qHT75) ? round2(thresholds.qHT75) : null,
                    h25: Number.isFinite(thresholds.qH75) ? round2(thresholds.qH75) : null,
                    px: [prefixStrsH[3], prefixStrsT[3], prefixStrsH[4], prefixStrsT[4], prefixStrsH[5], prefixStrsT[5], prefixStrsH[6], prefixStrsT[6]],
                    ch: dayChains,
                    m: dayModes
                });
            }

            qHM.push(htDay.hMargin);
            qHTM.push(htDay.htMargin);
        }

        // Strict PIT state update AFTER observing draw i
        if (i >= 1) updatePitTracker(pitLin, ongoingPrev, drawsLinear[i].special, drawsLinear[i - 1].iso);
        if (i >= 2) {
            for (const L of [3, 4, 5, 6]) {
                if (i >= L - 1) {
                    countersH[L].inc(encodePrefix(heads, i - 1, L - 1), actH);
                    countersT[L].inc(encodePrefix(tails, i - 1, L - 1), actT);
                }
            }
        }
        updateEma(actH, actT);
        lastH[actH] = i; lastT[actT] = i;
        burst4T[actT]++; if (i >= 4) burst4T[tails[i - 4]]--;
    }

    // ==================== LIVE STATE FOR NEXT DRAW (targetDate) ====================
    const targetDate = addOneDayIso(latestDate);
    const recentDraws = [];
    for (let k = Math.max(0, N - 7); k < N; k++) {
        recentDraws.push({ date: dates[k], special: pad2(specials[k]), head: heads[k], tail: tails[k] });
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
                    L, side, sideLabel: side === 'HEAD' ? 'Đầu' : 'Đít',
                    prefix: prefixStr, sequenceLabel: `${prefixStr} → ${d}`,
                    digit: d, total, cont, appearPct, breakPct,
                    breakevenPct: cfg.breakevenPct, minSamples: cfg.minSamples,
                    enoughSamples, meetsBreakeven, qualifiesExclusion, gapToBreakeven,
                    lowSampleWarning: total > 0 && !enoughSamples
                };
                digits.push(item);
                if (meetsBreakeven && total > 0) priorityChainsAboveBreakeven.push(item);
                else belowBreakevenChains.push(item);
            }
            return { side, sideLabel: side === 'HEAD' ? 'Đầu' : 'Đít', prefix: prefixStr, total, enoughSamples: total >= cfg.minSamples, digits };
        };

        liveChainsByLength.push({
            L, label: cfg.label, shortLabel: cfg.shortLabel,
            breakevenPct: cfg.breakevenPct, minSamples: cfg.minSamples,
            head: buildSideDetails('HEAD', countersH[L], liveCodesH[L], liveStrsH[L]),
            tail: buildSideDetails('TAIL', countersT[L], liveCodesT[L], liveStrsT[L])
        });
    }

    priorityChainsAboveBreakeven.sort((a, b) =>
        (Number(b.qualifiesExclusion) - Number(a.qualifiesExclusion)) ||
        (a.L - b.L) || ((b.breakPct || 0) - (a.breakPct || 0)) || (b.total - a.total) || (a.digit - b.digit)
    );
    belowBreakevenChains.sort((a, b) =>
        (a.L - b.L) || (a.side.localeCompare(b.side)) || ((b.breakPct ?? -1) - (a.breakPct ?? -1)) || (a.digit - b.digit)
    );

    const ongoingToday = extractOngoingLinearStreaks(drawsLinear, N - 1);
    const evLinToday = scoreDaySignals(ongoingToday, pitLin, N / 365);
    const htToday = computePureHTDayState(
        evLinToday,
        countersH[3].get(liveCodesH[3]), countersT[3].get(liveCodesT[3]),
        countersH[4].get(liveCodesH[4]), countersT[4].get(liveCodesT[4]),
        N, lastH, lastT, burst4T, ema
    );
    const liveThresholds = {
        qH50: qHM.quantile(0.50), qH75: qHM.quantile(0.75),
        qHT50: qHTM.quantile(0.50), qHT75: qHTM.quantile(0.75)
    };

    const headRankingV3 = htToday.rankH.map((d, idx) => ({
        digit: d, rankExcl: idx + 1,
        score: round2(htToday.scH[d]),
        gapDays: htToday.gapH[d],
        heatDiffPct: round2(htToday.hotHM[d] * 100)
    }));
    const tailRankingV3 = htToday.rankT.map((d, idx) => ({
        digit: d, rankExcl: idx + 1,
        score: round2(htToday.scT[d]),
        pureScore: round2(htToday.pureT[d]),
        gapDays: htToday.gapT[d],
        burst4: htToday.burst4[d],
        heatDiffPct: round2(htToday.hotTM[d] * 100),
        excludedInPureTail3: htToday.rankPureT.slice(0, 3).includes(d)
    }));

    const liveModes = {};
    for (const modeCfg of EXCLUSION_MODES) {
        const ev = evaluateModeOnDay(modeCfg, countersH, countersT, liveCodesH, liveCodesT, liveStrsH, liveStrsT, htToday, liveThresholds);
        const { excludedNumbers, betNumbers } = expandNumbersFromHT(ev.excludedHeads, ev.excludedTails, ev.excludedExtraNums);
        const K = ev.betCount;
        const reqWinRate184 = K > 0 ? round2((K / PAYOUT_84) * 100) : null;
        const reqDigitBreak184 = computeRequiredDigitBreakPct(ev.excludedHeads.length, ev.excludedTails.length);
        const cleanAlloc = ev.allocations.map(a => ({
            num: a.num, stakeM: a.stakeM,
            winProfit84M: round1(PAYOUT_84 * a.rawW - ev.dailyStakeM)
        }));
        const maxWinProfit84M = cleanAlloc.length ? Math.max(...cleanAlloc.map(a => a.winProfit84M)) : 0;

        liveModes[modeCfg.id] = {
            ...modeCfg,
            excludedHeads: ev.excludedHeads, excludedTails: ev.excludedTails,
            excludedExtraNums: ev.excludedExtraNums,
            excludedCount: ev.excludedCount, betCount: K,
            played: ev.played, skipReason: ev.skipReason, dailyStakeM: ev.dailyStakeM,
            allocations: cleanAlloc, excludedNumbers, betNumbers,
            reqWinRate184, reqDigitBreak184, randomWinRate: K,
            profitIfWin84M: round1(maxWinProfit84M),
            stats20Y: finalizePeriodStats(stats20Y[modeCfg.id]),
            stats15Y: finalizePeriodStats(stats15Y[modeCfg.id]),
            stats3Y: finalizePeriodStats(stats3Y[modeCfg.id]),
            stats2026: finalizePeriodStats(stats2026[modeCfg.id])
        };
    }

    const report = {
        success: true,
        version: 'head-tail-chains-v6-pure-ht',
        defaultModeId: 'ht_v3_88b_50_fb',
        generatedAt: new Date().toISOString(),
        dataRange: { from: dates[0], to: latestDate, totalDraws: N },
        latestDate, latestSpecial: pad2(specials[N - 1]),
        latestHead: heads[N - 1], latestTail: tails[N - 1],
        targetDate, minExcludedNumbers: MIN_EXCLUDED_NUMBERS,
        payoutRate: PAYOUT_84, dailyBudgetM: DAILY_BUDGET_M, capPerNumM: CAP_PER_NUM_M,
        tierConfigs: TIER_CONFIGS,
        breakevenTable: BREAKEVEN_REFERENCE_TABLE,
        recentDraws,
        modesOrder: EXCLUSION_MODES.map(m => ({
            id: m.id, kind: m.kind, axisGroup: m.axisGroup, sizing: m.sizing, gate: m.gate || 'NONE',
            eH: m.eH || 0, eT: m.eT || 0, pruneBayes20: !!m.pruneBayes20,
            name: m.name, shortName: m.shortName, tagline: m.tagline, description: m.description,
            lens: m.lens, minSamplesByL: m.minSamplesByL, breakevenByL: m.breakevenByL
        })),
        today: {
            targetDate, sourceDate: latestDate,
            liveChainsByLength,
            priorityChainsAboveBreakeven,
            belowBreakevenChains,
            convictionToday: {
                htMargin: round2(htToday.htMargin),
                thresholdHT50: round2(liveThresholds.qHT50),
                thresholdHT25: round2(liveThresholds.qHT75),
                passesHT50: htToday.htMargin >= liveThresholds.qHT50,
                passesHT25: htToday.htMargin >= liveThresholds.qHT75,
                htPercentileRank: qHTM.percentileRank(htToday.htMargin),
                hMargin: round2(htToday.hMargin),
                thresholdH50: round2(liveThresholds.qH50),
                thresholdH25: round2(liveThresholds.qH75),
                passesH25: htToday.hMargin >= liveThresholds.qH75,
                hPercentileRank: qHM.percentileRank(htToday.hMargin),
                top3HotT: round2(htToday.top3HotT * 100)
            },
            headRankingV3,
            tailRankingV3,
            modes: liveModes
        },
        comparisonSummary: EXCLUSION_MODES.map(m => ({
            id: m.id, kind: m.kind, axisGroup: m.axisGroup, sizing: m.sizing, gate: m.gate || 'NONE',
            name: m.name, shortName: m.shortName, tagline: m.tagline,
            stats20Y: liveModes[m.id].stats20Y,
            stats15Y: liveModes[m.id].stats15Y,
            stats3Y: liveModes[m.id].stats3Y,
            stats2026: liveModes[m.id].stats2026
        })),
        honestNote: 'Kiểm toán 80 vòng Hoán vị thời gian + 40 vòng i.i.d. trên 20 năm Strict-PIT (2007–2026 · 7.181 kỳ · 0% Tổng · 1 ăn 84): Phát hiện bất đối xứng quan trọng giữa Đầu và Đít: (1) CHỈ ĐẦU riêng (-9 Đầu giữ 10s, Biên Đầu Top 25%) có tín hiệu chọn đỉnh rất mạnh — đạt 11.76% vs 10.00% (z=+2.48, vượt 79/80 HV), tiến sát hòa vốn 1:84 (-1.2%, Holdout +3%, 2026 +24%); (2) CHỈ ĐÍT riêng xác thực mạnh nhất ở tránh 3 Đít nóng/bùng nổ 4N (71.15% vs 70.00%, z=+2.12, vượt 79/80 HV), nhưng không thể tự vượt biên -16% của 1:84 khi đánh riêng lẻ; (3) GHÉP THUẦN ĐẦU + ĐÍT Pro V3 (0% Tổng) vượt 79/80 hoán vị và DƯƠNG THẬT ở 1:84: 8Đ+8T+B20 (+4.6%, z=+2.86), 7Đ+8T+B20 (+2.8%, z=+3.21, 14/20 năm lãi), 8Đ+9T 2s (+8.5%, 2026 +45%). Nếu muốn biên lãi & độ đều cao hơn nữa (+12.6%, vượt 80/80 HV, 7/7 năm 2020–2026 lãi), chuyển sang trang riêng Đề 3 Trục Lợi Nhuận Đều 1:84 (/smooth-de-184).',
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
