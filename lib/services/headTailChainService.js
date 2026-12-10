/**
 * PURE HEAD / TAIL EXCLUSION PRO V3 & ORDERED CHAIN A/A'/B/C SERVICE — 0% TỔNG · 1 ĂN 84 (v7)
 * --------------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) trên 20 năm (2007–2026 · 7.184+ kỳ).
 *
 * Quy tắc bắt buộc:
 *   - Duy nhất tỷ lệ trả thưởng 1 ăn 84.
 *   - BỎ QUA TẤT CẢ các ngày có số lượng số đánh > 75 (hoặc = 0) vì không thể có lãi!
 *
 * 21 chế độ thuần Đầu / Đít (0% Tổng):
 *   A. 5 Chế Độ Pro V3 (Thuần Đầu–Đít / Chỉ Đầu / Chỉ Đít · đã kiểm toán 80 hoán vị):
 *      - ht_v3_88b_50_fb, ht_v3_78b_50_fb, ht_v3_89_25, head_v3_9_25, tail_v3_3_all
 *   B. 4 Dạng Chuỗi Theo Thứ Tự (all_3456, l3_l4, l3_only, l4_only) × 4 Phương Án mỗi dạng = 16 chế độ:
 *      - A  (Gốc)  : Đánh dàn còn lại sau loại Đầu/Đít đạt ngưỡng chuỗi
 *      - A' (Đảo)  : Đổi toàn bộ số loại trừ của A thành số đánh (ngược lại so với A)
 *      - B  (≤50s) : Chỉ đảo những ngày A có số con đánh >= 50 thành loại (lấy phần <= 50 làm đánh), < 50 giữ nguyên
 *      - C  (≥50s) : Ngược lại của B (đổi toàn bộ số đánh của B thành loại và phần còn lại làm số đánh, >= 50s)
 *
 * Bổ sung thống kê chuỗi thắng/thua đầy đủ (đang diễn ra, dài nhất + mốc ngày, trung bình, phân phối,
 * xác suất gãy chuỗi theo độ dài L) và kiểm định 20 năm chiến thuật gỡ chuỗi thua (hòa vốn / dương tiền).
 */

'use strict';

const lotteryService = require('./lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');

const MAX_BET_NUMBERS_EXCLUSIVE = 76; // Mặc định: chỉ đánh khi số con <= 75 — bỏ qua mọi ngày có số đánh > 75
// Người dùng có thể chọn ngưỡng nghỉ: > 75 con (mặc định) hoặc >= 84 con (đánh tối đa 83 con)
const CAP_OPTIONS = Object.freeze([
    { key: '75', maxExcl: 76, label: '> 75 con' },
    { key: '83', maxExcl: 84, label: '≥ 84 con' }
]);
const DEFAULT_CAP_KEY = '75';
const MIN_EXCLUDED_NUMBERS = 25;      // Tương đương số đánh <= 75 (100 - 75 = 25)
const PAYOUT_84 = 84;
const DAILY_BUDGET_M = 10.0;
const CAP_PER_NUM_M = 3.5;

const TIER_CONFIGS = Object.freeze({
    3: { L: 3, prefixLen: 2, label: 'Chuỗi 3 ngày (2 ngày → ngày 3)', shortLabel: '3 ngày', breakevenPct: 96.0, minSamples: 20 },
    4: { L: 4, prefixLen: 3, label: 'Chuỗi 4 ngày (3 ngày → ngày 4)', shortLabel: '4 ngày', breakevenPct: 92.0, minSamples: 5 },
    5: { L: 5, prefixLen: 4, label: 'Chuỗi 5 ngày (4 ngày → ngày 5)', shortLabel: '5 ngày', breakevenPct: 91.0, minSamples: 2 },
    6: { L: 6, prefixLen: 5, label: 'Chuỗi 6 ngày (5 ngày → ngày 6)', shortLabel: '6 ngày', breakevenPct: 90.5, minSamples: 2 }
});

const CHAIN_BASE_SPECS = Object.freeze([
    {
        baseId: 'all_3456',
        baseName: 'Chuỗi Gộp 3–6N',
        baseDesc: 'Gộp toàn bộ Đầu/Đít đạt ngưỡng gãy từ chuỗi 3N (≥96%, m≥20), 4N (≥92%, m≥5), 5N (≥91%, m≥2) và 6N (≥90.5%, m≥2).',
        lens: [3, 4, 5, 6],
        minSamplesByL: { 3: 20, 4: 5, 5: 2, 6: 2 },
        breakevenByL: { 3: 96.0, 4: 92.0, 5: 91.0, 6: 90.5 }
    },
    {
        baseId: 'l3_l4',
        baseName: 'Chuỗi 3 + 4N',
        baseDesc: 'Dùng chuỗi 3 ngày (≥96%, m≥20) và 4 ngày (≥92%, m≥5).',
        lens: [3, 4],
        minSamplesByL: { 3: 20, 4: 5 },
        breakevenByL: { 3: 96.0, 4: 92.0 }
    },
    {
        baseId: 'l3_only',
        baseName: 'Chỉ 3N (≥96%)',
        baseDesc: 'Chỉ dùng 2 ngày gần nhất (a → b) dự đoán chữ số thứ 3 có tỷ lệ gãy ≥ 96% (m≥20).',
        lens: [3],
        minSamplesByL: { 3: 20 },
        breakevenByL: { 3: 96.0 }
    },
    {
        baseId: 'l4_only',
        baseName: 'Chỉ 4N (≥92%)',
        baseDesc: 'Chỉ dùng 3 ngày gần nhất (a → b → c) với ngưỡng gãy ≥ 92% (m≥5).',
        lens: [4],
        minSamplesByL: { 4: 5 },
        breakevenByL: { 4: 92.0 }
    }
]);

const VARIANT_META = Object.freeze([
    { code: 'A',     suffix: '',      badge: 'A · Gốc',   desc: 'Đánh dàn còn lại sau khi loại Đầu/Đít (bỏ qua ngày > 75 số đánh).' },
    { code: 'A_INV', suffix: '_ainv', badge: "A' · Đảo",  desc: 'Đổi toàn bộ số loại trừ của A thành số đánh và ngược lại (bỏ qua ngày > 75 số đánh).' },
    { code: 'B',     suffix: '_b',    badge: 'B · ≤50s',  desc: 'Chỉ đảo những ngày A có số đánh ≥ 50 thành loại (lấy phần ≤ 50s làm đánh); nếu < 50s vẫn giữ nguyên.' },
    { code: 'C',     suffix: '_c',    badge: 'C · ≥50s',  desc: 'Ngược lại của B: đổi toàn bộ số đánh của B thành loại trừ và phần còn lại thành số đánh (luôn ≥ 50s, bỏ ngày > 75s).' }
]);

function buildChainModes() {
    const out = [];
    for (const sp of CHAIN_BASE_SPECS) {
        for (const vm of VARIANT_META) {
            out.push({
                id: `${sp.baseId}${vm.suffix}`,
                baseId: sp.baseId,
                baseName: sp.baseName,
                variant: vm.code,
                variantBadge: vm.badge,
                kind: 'CHAIN',
                axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
                sizing: 'FLAT_1M',
                name: `${sp.baseName} · PA ${vm.badge}`,
                shortName: `${sp.baseName} [${vm.code === 'A_INV' ? "A'" : vm.code}]`,
                tagline: vm.desc,
                description: `${sp.baseDesc} Phương án ${vm.badge}: ${vm.desc}`,
                lens: sp.lens,
                minSamplesByL: sp.minSamplesByL,
                breakevenByL: sp.breakevenByL
            });
        }
    }
    return out;
}

const PRO_MODES = [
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
        tagline: 'ROI 1:84 cao nhất nhóm gộp thuần Đ–T · Dương cả 2 kỷ nguyên',
        description: 'Ghép bất đối xứng Pro V3 cắt 8 Đầu + 8 Đít + Bayes 20 (~3.7s), chia đều 10M/ngày (trần 3.5M/số) vào Top 50% ngày Biên Đ–T. Kiểm toán 20Y: ROI 1:84 = +4.6% (z=+2.86, vượt 79/80 HV, Disc +1% / Hold +10%).',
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
        tagline: 'z-score cao nhất (+3.21) · 14/20 năm lãi · MaxThua 88 kỳ',
        description: 'Phiên bản đều tay hơn của Thuần Đầu–Đít Pro V3: cắt 7 Đầu + 8 Đít + Bayes 20 (~5.6s), chia đều 10M/ngày vào Top 50% ngày Biên Đ–T. Kiểm toán 20Y: trúng 6.75% vs 5.60% (z=+3.21, vượt 79/80 HV), ROI 1:84 = +2.8%, 14/20 năm lãi.',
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
        tagline: 'Không dùng Tổng · Không cắt Bayes20 · 2026 +45%',
        description: 'Cắt thuần túy 8 Đầu + 9 Đít (còn đúng 2 số, 1M/số = 2M/ngày, KHÔNG dùng Tổng và KHÔNG cắt Bayes20), vào Top 25% ngày Biên Đ–T. Kiểm toán 20Y: ROI 1:84 = +8.5% (Disc +2% / Hold +18% / 2026 +45%).',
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
        description: 'Chế độ ĐỘC LẬP CHỈ LOẠI ĐẦU (0% Đít, 0% Tổng): loại 9 Đầu gan/lạnh/yếu nhất, giữ 1 Đầu mạnh nhất (10s) vào Top 25% ngày Biên Đầu. Kiểm toán 20Y: đạt 11.76% vs 10.00% (z=+2.48, vượt 79/80 HV), ROI 1:84 = -1.2% (Holdout +3%, 2026 +24%).',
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
        description: 'Chế độ ĐỘC LẬP CHỈ LOẠI ĐÍT (0% Đầu, 0% Tổng): loại 3 Đít nóng Đa Khung EMA + bùng nổ 4N (giữ 70s). Kiểm toán 20Y: đúng 71.15% vs 70.00% (z=+2.12, vượt 79/80 HV). Dùng ghép với Đầu để tối ưu 1:84.',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    }
];

const EXCLUSION_MODES = Object.freeze([...PRO_MODES, ...buildChainModes()]);

const BREAKEVEN_REFERENCE_TABLE = Object.freeze([
    { label: 'Chỉ Đầu -9 Đầu (giữ 1 Đầu = 10s)', eH: 9, eT: 0, excluded: 90, remaining: 10, reqWinPct: 11.90, reqDigitBreakPct: 90.21 },
    { label: 'Dàn B (≤50s) TB ~27s', eH: 0, eT: 0, excluded: 73, remaining: 27, reqWinPct: 32.14, reqDigitBreakPct: 92.00 },
    { label: 'Dàn C (≥50s) TB ~63s', eH: 0, eT: 0, excluded: 37, remaining: 63, reqWinPct: 75.00, reqDigitBreakPct: 95.00 },
    { label: 'Ngưỡng trần vào lệnh tối đa (75s)', eH: 0, eT: 0, excluded: 25, remaining: 75, reqWinPct: 89.29, reqDigitBreakPct: 97.00 },
    { label: 'Thuần Đ–T Pro V3 · 7Đ+8T+B20 (~5.6s)', eH: 7, eT: 8, excluded: 94, remaining: 6, reqWinPct: 6.67, reqDigitBreakPct: 90.30 },
    { label: 'Thuần Đ–T Pro V3 · 8Đ+8T+B20 (~3.7s)', eH: 8, eT: 8, excluded: 96, remaining: 4, reqWinPct: 4.40, reqDigitBreakPct: 90.15 }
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
    const s = x >= 0 ? 1 : -1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(5)); }
function encodePrefix(arr, endIdx, prefixLen) { let code = 0; for (let i = endIdx - prefixLen + 1; i <= endIdx; i++) code = code * 10 + arr[i]; return code; }
function prefixDigitsArr(arr, endIdx, prefixLen) { const out = []; for (let i = endIdx - prefixLen + 1; i <= endIdx; i++) out.push(arr[i]); return out; }

class OrderedCounter {
    constructor() { this.map = new Map(); }
    get(key) { return this.map.get(key) || null; }
    inc(key, digit) {
        let b = this.map.get(key);
        if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; this.map.set(key, b); }
        b.tot++; b.cnt[digit]++;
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
function rankAsc10(scores) { return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (scores[a] - scores[b]) || (a - b)); }

function expandNumbersFromHT(exclHeads, exclTails, exclExtraNums = []) {
    const hSet = new Set(exclHeads || []), tSet = new Set(exclTails || []);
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
        linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
    }
    const zLinH = zNorm10(linH), zLinT = zNorm10(linT);
    const ch3H = new Float64Array(10), ch3T = new Float64Array(10);
    const ch4H = new Float64Array(10), ch4T = new Float64Array(10);
    const gapH = new Float64Array(10), gapT = new Float64Array(10);
    const lGapH = new Float64Array(10), lGapT = new Float64Array(10);
    const hotHM = new Float64Array(10), hotTM = new Float64Array(10), b4ArrT = new Float64Array(10);

    for (let d = 0; d < 10; d++) {
        ch3H[d] = ((bH3 ? bH3.cnt[d] : 0) + 3) / ((bH3 ? bH3.tot : 0) + 30);
        ch3T[d] = ((bT3 ? bT3.cnt[d] : 0) + 3) / ((bT3 ? bT3.tot : 0) + 30);
        ch4H[d] = ((bH4 ? bH4.cnt[d] : 0) + 2) / ((bH4 ? bH4.tot : 0) + 20);
        ch4T[d] = ((bT4 ? bT4.cnt[d] : 0) + 2) / ((bT4 ? bT4.tot : 0) + 20);
        gapH[d] = dayIdx - lastH[d]; gapT[d] = dayIdx - lastT[d];
        lGapH[d] = Math.log(1 + gapH[d]); lGapT[d] = Math.log(1 + gapT[d]);
        hotHM[d] = 0.30 * (ema.ema5H[d] - ema.ema30H[d]) + 0.35 * (ema.ema7H[d] - ema.ema60H[d]) + 0.35 * (ema.ema10H[d] - ema.ema90H[d]);
        hotTM[d] = 0.30 * (ema.ema5T[d] - ema.ema30T[d]) + 0.35 * (ema.ema7T[d] - ema.ema60T[d]) + 0.35 * (ema.ema10T[d] - ema.ema90T[d]);
        b4ArrT[d] = burst4T[d];
    }
    const zCh3H = zNorm10(ch3H), zCh3T = zNorm10(ch3T), zCh4H = zNorm10(ch4H), zCh4T = zNorm10(ch4T);
    const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT), zLGapH = zNorm10(lGapH), zLGapT = zNorm10(lGapT);
    const zHotHM = zNorm10(hotHM), zHotTM = zNorm10(hotTM), zB4T = zNorm10(b4ArrT);

    const v2H = new Float64Array(10), v2T = new Float64Array(10), scH = new Float64Array(10), scT = new Float64Array(10), pureT = new Float64Array(10);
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
    return { scH, scT, pureT, gapH, gapT, hotHM, hotTM, burst4: Int32Array.from(burst4T), rankH, rankT, rankPureT, b20Set, hMargin, tMargin, top3HotT, htMargin };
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
        totalDays: 0, playedDays: 0, skippedGt75: 0, skippedZero: 0, skippedGate: 0,
        wins: 0, losses: 0, expWinsSum: 0, expVarSum: 0,
        exclSum: 0, betNumsSum: 0, stakeSumM: 0, payout84SumM: 0,
        expPay84Sum: 0, varPay84Sum: 0,
        eq84: 0, peak84: 0, maxDD84: 0,
        curType: null, curLen: 0, curStart: '', curLossRunStakeM: 0,
        maxW: 0, maxWRange: '', maxL: 0, maxLRange: '',
        winStreaks: [], lossStreaks: [],
        afterLoss: Array.from({ length: 8 }, () => ({ n: 0, w: 0, kSum: 0 })),
        recCap4: { cumLoss: 0, step: 0, cyclesWon: 0, cyclesStop: 0, st: 0, pay: 0, maxDaySt: 0 },
        recUncap: { cumLoss: 0, step: 0, maxStep: 0, maxCycleExp: 0, curExp: 0, cyclesWon: 0 },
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
    if (skipReason === 'OVER_CAP') { st.skippedGt75++; return { stakeDay: 0, payDay: 0 }; }
    if (skipReason === 'ZERO_BET' || skipReason === 'FULL_EXCL') { st.skippedZero++; return { stakeDay: 0, payDay: 0 }; }
    if (skipReason) { st.skippedGate++; return { stakeDay: 0, payDay: 0 }; }

    let stakeDay = 0, payDay = 0, sumSqW = 0;
    for (let j = 0; j < allocations.length; j++) {
        const a = allocations[j];
        stakeDay += a.rawW; sumSqW += a.rawW * a.rawW;
        if (a.num === actStr) payDay = PAYOUT_84 * a.rawW;
    }

    // Conditional win prob after current consecutive losses (BEFORE updating streak)
    const prevL = st.curType === 'L' ? Math.min(7, st.curLen) : 0;
    st.afterLoss[prevL].n++; st.afterLoss[prevL].kSum += K;
    if (isWin) st.afterLoss[prevL].w++;

    // Recovery simulation (Capped K<=70 MaxStep=4 target +2M, and Uncapped K<=75 target +5M)
    if (K <= 70) {
        const r2 = st.recCap4;
        const u = Math.min(25.0, (r2.cumLoss + 2.0) / (PAYOUT_84 - K));
        const sR = K * u, pR = isWin ? PAYOUT_84 * u : 0;
        r2.st += sR; r2.pay += pR;
        if (sR > r2.maxDaySt) r2.maxDaySt = sR;
        if (isWin) { r2.cyclesWon++; r2.cumLoss = 0; r2.step = 0; }
        else { r2.step++; if (r2.step >= 4) { r2.cyclesStop++; r2.cumLoss = 0; r2.step = 0; } else r2.cumLoss += sR; }
    }
    if (K <= 75) {
        const r1 = st.recUncap;
        const u = (r1.cumLoss + 5.0) / (PAYOUT_84 - K);
        const sR = K * u;
        r1.curExp += sR;
        if (r1.curExp > r1.maxCycleExp) r1.maxCycleExp = r1.curExp;
        if (isWin) { r1.cyclesWon++; r1.cumLoss = 0; r1.step = 0; r1.curExp = 0; }
        else { r1.cumLoss += sR; r1.step++; if (r1.step > r1.maxStep) r1.maxStep = r1.step; }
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
    const bump = (mp, key) => { let o = mp.get(key); if (!o) { o = { st: 0, p84: 0 }; mp.set(key, o); } o.st += stakeDay; o.p84 += payDay; };
    bump(st.byMonth, ym); bump(st.byQuarter, qk); bump(st.byYear, yr);

    // Detailed streak tracking
    const tp = isWin ? 'W' : 'L';
    if (st.curType === tp) {
        st.curLen++;
        if (tp === 'L') st.curLossRunStakeM += stakeDay;
    } else {
        if (st.curType === 'W') st.winStreaks.push(st.curLen);
        else if (st.curType === 'L') st.lossStreaks.push(st.curLen);
        st.curType = tp; st.curLen = 1; st.curStart = dStr;
        st.curLossRunStakeM = tp === 'L' ? stakeDay : 0;
    }
    if (tp === 'W') {
        st.wins++;
        if (st.curLen > st.maxW) { st.maxW = st.curLen; st.maxWRange = `${st.curStart}→${dStr}`; }
    } else {
        st.losses++;
        if (st.curLen > st.maxL) { st.maxL = st.curLen; st.maxLRange = `${st.curStart}→${dStr}`; }
    }

    st.eq84 += payDay - stakeDay;
    if (st.eq84 > st.peak84) st.peak84 = st.eq84;
    else if (st.peak84 - st.eq84 > st.maxDD84) st.maxDD84 = st.peak84 - st.eq84;

    return { stakeDay, payDay };
}

function buildHistogram(arr) {
    const h = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6_10': 0, '11+': 0 };
    for (const v of arr) {
        if (v <= 5) h[String(v)]++;
        else if (v <= 10) h['6_10']++;
        else h['11+']++;
    }
    return h;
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

    const allW = [...st.winStreaks, ...(st.curType === 'W' ? [st.curLen] : [])];
    const allL = [...st.lossStreaks, ...(st.curType === 'L' ? [st.curLen] : [])];
    const avgW = allW.length ? round2(allW.reduce((a, b) => a + b, 0) / allW.length) : 0;
    const avgL = allL.length ? round2(allL.reduce((a, b) => a + b, 0) / allL.length) : 0;

    const conditionalWinAfterLoss = st.afterLoss.map((o, L) => ({
        afterL: L, samples: o.n,
        winRate: o.n ? round1((o.w / o.n) * 100) : null,
        expRate: o.n ? round1(o.kSum / o.n) : null
    })).filter(x => x.samples >= 5);

    const sideStat = (days, pass, expS, varS) => {
        const rate = days ? (pass / days) * 100 : 0;
        const expR = days ? (expS / days) * 100 : 0;
        const z = varS > 0 ? (pass - expS) / Math.sqrt(varS) : 0;
        return { days, passRate: round2(rate), expectedRate: round2(expR), liftPct: round2(rate - expR), zScore: round2(z) };
    };

    const r2 = st.recCap4, r1 = st.recUncap;
    return {
        totalDays: st.totalDays,
        playedDays: played,
        skippedGt75: st.skippedGt75,
        skippedZero: st.skippedZero,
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
        streaks: {
            currentType: st.curType,
            currentLen: st.curLen,
            currentStart: st.curStart,
            currentLossRunStakeM: round1(st.curLossRunStakeM),
            maxWinStreak: st.maxW, maxWinRange: st.maxWRange, avgWinStreak: avgW, totalWinRuns: allW.length,
            maxLossStreak: st.maxL, maxLossRange: st.maxLRange, avgLossStreak: avgL, totalLossRuns: allL.length,
            winHistogram: buildHistogram(allW),
            lossHistogram: buildHistogram(allL),
            conditionalWinAfterLoss,
            recoveryAudit: {
                cap4Roi84: r2.st > 0 ? round1(((r2.pay - r2.st) / r2.st) * 100) : 0,
                cap4CyclesWon: r2.cyclesWon, cap4CyclesStop: r2.cyclesStop,
                cap4MaxDayStakeM: round1(r2.maxDaySt),
                uncapMaxCycleExpM: Math.round(r1.maxCycleExp),
                uncapMaxStep: r1.maxStep
            }
        },
        headOnly: sideStat(st.headActiveDays, st.headPassDays, st.headExpSum, st.headVarSum),
        tailOnly: sideStat(st.tailActiveDays, st.tailPassDays, st.tailExpSum, st.tailVarSum)
    };
}

function evaluateChainBase(spec, countersH, countersT, prefixCodesH, prefixCodesT) {
    const exclHSet = new Set(), exclTSet = new Set();
    for (const L of spec.lens) {
        const minN = spec.minSamplesByL[L], minBr = spec.breakevenByL[L];
        const bH = countersH[L].get(prefixCodesH[L]);
        if (bH && bH.tot >= minN) {
            for (let d = 0; d < 10; d++) if ((1 - bH.cnt[d] / bH.tot) * 100 >= minBr - 1e-9) exclHSet.add(d);
        }
        const bT = countersT[L].get(prefixCodesT[L]);
        if (bT && bT.tot >= minN) {
            for (let d = 0; d < 10; d++) if ((1 - bT.cnt[d] / bT.tot) * 100 >= minBr - 1e-9) exclTSet.add(d);
        }
    }
    const excludedHeads = [...exclHSet].sort((a, b) => a - b);
    const excludedTails = [...exclTSet].sort((a, b) => a - b);
    const { excludedNumbers, betNumbers } = expandNumbersFromHT(excludedHeads, excludedTails);
    return { excludedHeads, excludedTails, excludedNumbersA: excludedNumbers, betNumbersA: betNumbers };
}

function deriveChainVariant(modeCfg, baseEval) {
    const kA = baseEval.betNumbersA.length;
    let useInverted = false;
    if (modeCfg.variant === 'A_INV') useInverted = true;
    else if (modeCfg.variant === 'B') useInverted = kA >= 50;  // B: chỉ đảo những ngày K_A >= 50 (thành <= 50s đánh), < 50 giữ nguyên
    else if (modeCfg.variant === 'C') useInverted = kA < 50;   // C: ngược lại hoàn toàn của B (thành >= 50s đánh)

    const betNums = useInverted ? baseEval.excludedNumbersA : baseEval.betNumbersA;
    const excludedNums = useInverted ? baseEval.betNumbersA : baseEval.excludedNumbersA;
    const K = betNums.length, E = excludedNums.length;
    const skipReason = skipForCap(K, null, MAX_BET_NUMBERS_EXCLUSIVE);
    const allocations = buildAllocations(modeCfg, betNums);
    return {
        excludedHeads: baseEval.excludedHeads,
        excludedTails: baseEval.excludedTails,
        isInvertedToday: useInverted,
        excludedExtraNums: [],
        betNums, excludedNums, allocations,
        dailyStakeM: K, excludedCount: E, betCount: K,
        gateSkip: null,
        played: skipReason === null, skipReason
    };
}

// Lý do bỏ qua theo ngưỡng số con người dùng chọn (maxExcl = 76 -> nghỉ khi > 75; maxExcl = 84 -> nghỉ khi >= 84)
function skipForCap(K, gateSkip, maxExcl) {
    if (K <= 0) return 'ZERO_BET';
    if (K >= maxExcl) return 'OVER_CAP';
    return gateSkip || null;
}

function evaluateProMode(modeCfg, htState, thresholds) {
    let excludedHeads = [], excludedTails = [];
    if (modeCfg.kind === 'HEAD_ONLY_V3') excludedHeads = htState.rankH.slice(0, modeCfg.eH).sort((a, b) => a - b);
    else if (modeCfg.kind === 'TAIL_ONLY_V3') excludedTails = htState.rankPureT.slice(0, modeCfg.eT).sort((a, b) => a - b);
    else {
        excludedHeads = htState.rankH.slice(0, modeCfg.eH).sort((a, b) => a - b);
        excludedTails = htState.rankT.slice(0, modeCfg.eT).sort((a, b) => a - b);
    }
    const hSet = new Set(excludedHeads), tSet = new Set(excludedTails);
    const excludedExtraNums = [], betNums = [], excludedNums = [];
    for (let n = 0; n < 100; n++) {
        const str = pad2(n);
        if (hSet.has(Math.floor(n / 10)) || tSet.has(n % 10)) excludedNums.push(str);
        else if (modeCfg.pruneBayes20 && htState.b20Set.has(n)) { excludedExtraNums.push(str); excludedNums.push(str); }
        else betNums.push(str);
    }
    const K = betNums.length, E = excludedNums.length;
    let gateSkip = null;
    if (modeCfg.gate === 'HT50' && !(htState.htMargin >= thresholds.qHT50)) gateSkip = 'LOW_CONVICTION_50';
    else if (modeCfg.gate === 'HT25' && !(htState.htMargin >= thresholds.qHT75)) gateSkip = 'LOW_CONVICTION_25';
    else if (modeCfg.gate === 'H25' && !(htState.hMargin >= thresholds.qH75)) gateSkip = 'LOW_HEAD_MARGIN_25';
    const skipReason = skipForCap(K, gateSkip, MAX_BET_NUMBERS_EXCLUSIVE);

    const allocations = buildAllocations(modeCfg, betNums);
    const dailyStakeM = round2(allocations.reduce((acc, a) => acc + a.rawW, 0));
    return {
        excludedHeads, excludedTails, isInvertedToday: false, excludedExtraNums,
        betNums, excludedNums, allocations, dailyStakeM, excludedCount: E, betCount: K,
        gateSkip,
        played: skipReason === null, skipReason
    };
}

async function getHeadTailChainReport(options = {}) {
    await lotteryService.loadRawData();
    const rawAll = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    if (rawAll.length < 100) return { success: false, error: 'Không đủ dữ liệu lịch sử XSMB.' };
    rawAll.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = rawAll.length;
    const latestDate = String(rawAll[N - 1].date).slice(0, 10);
    const sig = `head-tail-chains-v10-cap-select:${N}:${latestDate}`;
    if (!options.force && _cached && _cachedSig === sig) return _cached;

    const dates = new Array(N), specials = new Int32Array(N), heads = new Int32Array(N), tails = new Int32Array(N), drawsLinear = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(rawAll[i].date).slice(0, 10);
        const num = parseInt(String(rawAll[i].special).trim().slice(-2), 10);
        specials[i] = num; heads[i] = Math.floor(num / 10); tails[i] = num % 10;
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

    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), burst4T = new Int32Array(10);
    const qHM = new RollingQuantile(730), qHTM = new RollingQuantile(730);
    const countersH = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const countersT = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };

    const statsByCap = {};
    for (const cap of CAP_OPTIONS) {
        const s20 = {}, s15 = {}, s3 = {}, s26 = {};
        for (const m of EXCLUSION_MODES) {
            s20[m.id] = createPeriodStats();
            s15[m.id] = createPeriodStats();
            s3[m.id] = createPeriodStats();
            s26[m.id] = createPeriodStats();
        }
        statsByCap[cap.key] = { s20, s15, s3, s26 };
    }
    const ledgerAsc = [];

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], y = dStr.slice(0, 4);
        const actNum = specials[i], actStr = pad2(actNum), actH = heads[i], actT = tails[i];
        const ongoingPrev = i >= 1 ? extractOngoingLinearStreaks(drawsLinear, i - 1) : [];

        const prefixCodesH = {}, prefixCodesT = {};
        if (i >= 5) {
            for (const L of [3, 4, 5, 6]) {
                prefixCodesH[L] = encodePrefix(heads, i - 1, L - 1);
                prefixCodesT[L] = encodePrefix(tails, i - 1, L - 1);
            }
        }

        if (i >= 5 && y >= '2007') {
            const is15Y = y >= '2012', isLed = dStr >= '2024-01-01';
            const dayModes = isLed ? {} : null;

            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const htDay = computePureHTDayState(evLin, countersH[3].get(prefixCodesH[3]), countersT[3].get(prefixCodesT[3]), countersH[4].get(prefixCodesH[4]), countersT[4].get(prefixCodesT[4]), i, lastH, lastT, burst4T, ema);
            const thresholds = { qH50: qHM.quantile(0.50), qH75: qHM.quantile(0.75), qHT50: qHTM.quantile(0.50), qHT75: qHTM.quantile(0.75) };

            // 1. Pre-evaluate the 4 chain bases once per day!
            const baseEvals = {};
            for (const sp of CHAIN_BASE_SPECS) {
                baseEvals[sp.baseId] = evaluateChainBase(sp, countersH, countersT, prefixCodesH, prefixCodesT);
            }

            // 2. Evaluate all 21 modes (5 Pro + 16 Chain Variants)
            for (const modeCfg of EXCLUSION_MODES) {
                const ev = modeCfg.kind === 'CHAIN'
                    ? deriveChainVariant(modeCfg, baseEvals[modeCfg.baseId])
                    : evaluateProMode(modeCfg, htDay, thresholds);

                const baseHeadPass = !ev.excludedHeads.includes(actH);
                const baseTailPass = !ev.excludedTails.includes(actT);
                const headPass = ev.isInvertedToday ? !baseHeadPass : baseHeadPass;
                const tailPass = ev.isInvertedToday ? !baseTailPass : baseTailPass;
                const isWin = ev.betNums.includes(actStr);

                const eHCnt = ev.isInvertedToday ? (10 - ev.excludedHeads.length) : ev.excludedHeads.length;
                const eTCnt = ev.isInvertedToday ? (10 - ev.excludedTails.length) : ev.excludedTails.length;

                let ledgerSkip = null, ledgerRes = { stakeDay: 0, payDay: 0 };
                for (const cap of CAP_OPTIONS) {
                    const sk = skipForCap(ev.betCount, ev.gateSkip, cap.maxExcl);
                    const S = statsByCap[cap.key];
                    const dayRes = recordPeriodStats(S.s20[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (is15Y) recordPeriodStats(S.s15[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (isLed) recordPeriodStats(S.s3[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (y === '2026') recordPeriodStats(S.s26[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (cap.key === '83') { ledgerSkip = sk; ledgerRes = dayRes; } // Ledger lưu theo ngưỡng rộng nhất; client tự áp ngưỡng đang chọn
                }

                // Compact ledger: store 5 Pro modes + ONLY the 4 base A chain modes (A', B, C derived deterministically client-side!)
                if (dayModes && (modeCfg.kind !== 'CHAIN' || modeCfg.variant === 'A')) {
                    const entry = {
                        played: ledgerSkip === null, skipReason: ledgerSkip,
                        h: ev.excludedHeads, t: ev.excludedTails,
                        e: ev.excludedCount, k: ev.betCount, w: isWin,
                        hw: headPass, tw: tailPass,
                        s: round2(ledgerRes.stakeDay), p84: round1(ledgerRes.payDay - ledgerRes.stakeDay)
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
                    if (bH && bH.tot >= 1) for (let d = 0; d < 10; d++) if ((1 - bH.cnt[d] / bH.tot) * 100 >= minBr - 1e-9) dayChains.push([L, 0, d, bH.cnt[d], bH.tot]);
                    const bT = countersT[L].get(prefixCodesT[L]);
                    if (bT && bT.tot >= 1) for (let d = 0; d < 10; d++) if ((1 - bT.cnt[d] / bT.tot) * 100 >= minBr - 1e-9) dayChains.push([L, 1, d, bT.cnt[d], bT.tot]);
                }
                ledgerAsc.push({
                    date: dStr, sp: actStr, ah: actH, at: actT,
                    hm: round2(htDay.hMargin), htm: round2(htDay.htMargin),
                    ht50: Number.isFinite(thresholds.qHT50) ? round2(thresholds.qHT50) : null,
                    ht25: Number.isFinite(thresholds.qHT75) ? round2(thresholds.qHT75) : null,
                    h25: Number.isFinite(thresholds.qH75) ? round2(thresholds.qH75) : null,
                    ch: dayChains, m: dayModes
                });
            }

            qHM.push(htDay.hMargin); qHTM.push(htDay.htMargin);
        }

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

    // ==================== LIVE STATE FOR targetDate ====================
    const targetDate = addOneDayIso(latestDate);
    const recentDraws = [];
    for (let k = Math.max(0, N - 7); k < N; k++) recentDraws.push({ date: dates[k], special: pad2(specials[k]), head: heads[k], tail: tails[k] });

    const liveCodesH = {}, liveCodesT = {}, liveStrsH = {}, liveStrsT = {};
    const liveChainsByLength = [], priorityChainsAboveBreakeven = [], belowBreakevenChains = [];

    for (const L of [3, 4, 5, 6]) {
        const cfg = TIER_CONFIGS[L], pLen = cfg.prefixLen;
        liveCodesH[L] = encodePrefix(heads, N - 1, pLen); liveCodesT[L] = encodePrefix(tails, N - 1, pLen);
        liveStrsH[L] = prefixDigitsArr(heads, N - 1, pLen).join(' → '); liveStrsT[L] = prefixDigitsArr(tails, N - 1, pLen).join(' → ');

        const buildSideDetails = (side, counter, code, prefixStr) => {
            const b = counter.get(code), total = b ? b.tot : 0, digits = [];
            for (let d = 0; d < 10; d++) {
                const cont = b ? b.cnt[d] : 0;
                const appearPct = total > 0 ? round2((cont / total) * 100) : null;
                const breakPct = total > 0 ? round2((1 - cont / total) * 100) : null;
                const enoughSamples = total >= cfg.minSamples;
                const meetsBreakeven = total > 0 && breakPct >= cfg.breakevenPct - 1e-9;
                const qualifiesExclusion = enoughSamples && meetsBreakeven;
                const gapToBreakeven = breakPct !== null ? round2(breakPct - cfg.breakevenPct) : null;
                const item = { L, side, sideLabel: side === 'HEAD' ? 'Đầu' : 'Đít', prefix: prefixStr, sequenceLabel: `${prefixStr} → ${d}`, digit: d, total, cont, appearPct, breakPct, breakevenPct: cfg.breakevenPct, minSamples: cfg.minSamples, enoughSamples, meetsBreakeven, qualifiesExclusion, gapToBreakeven, lowSampleWarning: total > 0 && !enoughSamples };
                digits.push(item);
                if (meetsBreakeven && total > 0) priorityChainsAboveBreakeven.push(item); else belowBreakevenChains.push(item);
            }
            return { side, sideLabel: side === 'HEAD' ? 'Đầu' : 'Đít', prefix: prefixStr, total, enoughSamples: total >= cfg.minSamples, digits };
        };
        liveChainsByLength.push({ L, label: cfg.label, shortLabel: cfg.shortLabel, breakevenPct: cfg.breakevenPct, minSamples: cfg.minSamples, head: buildSideDetails('HEAD', countersH[L], liveCodesH[L], liveStrsH[L]), tail: buildSideDetails('TAIL', countersT[L], liveCodesT[L], liveStrsT[L]) });
    }

    priorityChainsAboveBreakeven.sort((a, b) => (Number(b.qualifiesExclusion) - Number(a.qualifiesExclusion)) || (a.L - b.L) || ((b.breakPct || 0) - (a.breakPct || 0)) || (b.total - a.total) || (a.digit - b.digit));
    belowBreakevenChains.sort((a, b) => (a.L - b.L) || (a.side.localeCompare(b.side)) || ((b.breakPct ?? -1) - (a.breakPct ?? -1)) || (a.digit - b.digit));

    const ongoingToday = extractOngoingLinearStreaks(drawsLinear, N - 1);
    const evLinToday = scoreDaySignals(ongoingToday, pitLin, N / 365);
    const htToday = computePureHTDayState(evLinToday, countersH[3].get(liveCodesH[3]), countersT[3].get(liveCodesT[3]), countersH[4].get(liveCodesH[4]), countersT[4].get(liveCodesT[4]), N, lastH, lastT, burst4T, ema);
    const liveThresholds = { qH50: qHM.quantile(0.50), qH75: qHM.quantile(0.75), qHT50: qHTM.quantile(0.50), qHT75: qHTM.quantile(0.75) };

    const headRankingV3 = htToday.rankH.map((d, idx) => ({ digit: d, rankExcl: idx + 1, score: round2(htToday.scH[d]), gapDays: htToday.gapH[d], heatDiffPct: round2(htToday.hotHM[d] * 100) }));
    const tailRankingV3 = htToday.rankT.map((d, idx) => ({ digit: d, rankExcl: idx + 1, score: round2(htToday.scT[d]), pureScore: round2(htToday.pureT[d]), gapDays: htToday.gapT[d], burst4: htToday.burst4[d], heatDiffPct: round2(htToday.hotTM[d] * 100), excludedInPureTail3: htToday.rankPureT.slice(0, 3).includes(d) }));

    const liveBaseEvals = {};
    for (const sp of CHAIN_BASE_SPECS) liveBaseEvals[sp.baseId] = evaluateChainBase(sp, countersH, countersT, liveCodesH, liveCodesT);

    const liveModes = {};
    const capVariants = {};
    for (const cap of CAP_OPTIONS) capVariants[cap.key] = {};
    for (const modeCfg of EXCLUSION_MODES) {
        const ev = modeCfg.kind === 'CHAIN'
            ? deriveChainVariant(modeCfg, liveBaseEvals[modeCfg.baseId])
            : evaluateProMode(modeCfg, htToday, liveThresholds);
        const K = ev.betCount;
        for (const cap of CAP_OPTIONS) {
            const S = statsByCap[cap.key];
            const sk = skipForCap(K, ev.gateSkip, cap.maxExcl);
            capVariants[cap.key][modeCfg.id] = {
                played: sk === null, skipReason: sk,
                stats20Y: finalizePeriodStats(S.s20[modeCfg.id]),
                stats15Y: finalizePeriodStats(S.s15[modeCfg.id]),
                stats3Y: finalizePeriodStats(S.s3[modeCfg.id]),
                stats2026: finalizePeriodStats(S.s26[modeCfg.id])
            };
        }
        const defV = capVariants[DEFAULT_CAP_KEY][modeCfg.id];
        const reqWinRate184 = K > 0 ? round2((K / PAYOUT_84) * 100) : null;
        const reqDigitBreak184 = computeRequiredDigitBreakPct(ev.excludedHeads.length, ev.excludedTails.length);
        const cleanAlloc = ev.allocations.map(a => ({ num: a.num, stakeM: a.stakeM, winProfit84M: round1(PAYOUT_84 * a.rawW - ev.dailyStakeM) }));
        const maxWinProfit84M = cleanAlloc.length ? Math.max(...cleanAlloc.map(a => a.winProfit84M)) : 0;

        liveModes[modeCfg.id] = {
            ...modeCfg,
            excludedHeads: ev.excludedHeads, excludedTails: ev.excludedTails,
            isInvertedToday: !!ev.isInvertedToday,
            excludedExtraNums: ev.excludedExtraNums,
            excludedCount: ev.excludedCount, betCount: K,
            played: defV.played, skipReason: defV.skipReason, dailyStakeM: ev.dailyStakeM,
            allocations: cleanAlloc, excludedNumbers: ev.excludedNums, betNumbers: ev.betNums,
            reqWinRate184, reqDigitBreak184, randomWinRate: K,
            profitIfWin84M: round1(maxWinProfit84M),
            stats20Y: defV.stats20Y,
            stats15Y: defV.stats15Y,
            stats3Y: defV.stats3Y,
            stats2026: defV.stats2026
        };
    }

    const report = {
        success: true,
        version: 'head-tail-chains-v10-cap-select',
        defaultModeId: 'all_3456_b',
        capOptions: CAP_OPTIONS,
        defaultCapKey: DEFAULT_CAP_KEY,
        capVariants,
        generatedAt: new Date().toISOString(),
        dataRange: { from: dates[0], to: latestDate, totalDraws: N },
        latestDate, latestSpecial: pad2(specials[N - 1]), latestHead: heads[N - 1], latestTail: tails[N - 1],
        targetDate, minExcludedNumbers: MIN_EXCLUDED_NUMBERS, maxBetNumbersExclusive: MAX_BET_NUMBERS_EXCLUSIVE,
        payoutRate: PAYOUT_84, dailyBudgetM: DAILY_BUDGET_M, capPerNumM: CAP_PER_NUM_M,
        tierConfigs: TIER_CONFIGS,
        chainBaseSpecs: CHAIN_BASE_SPECS,
        breakevenTable: BREAKEVEN_REFERENCE_TABLE,
        recentDraws,
        modesOrder: EXCLUSION_MODES.map(m => ({
            id: m.id, baseId: m.baseId || null, baseName: m.baseName || null, variant: m.variant || null, variantBadge: m.variantBadge || null,
            kind: m.kind, axisGroup: m.axisGroup, sizing: m.sizing, gate: m.gate || 'NONE',
            eH: m.eH || 0, eT: m.eT || 0, pruneBayes20: !!m.pruneBayes20,
            name: m.name, shortName: m.shortName, tagline: m.tagline, description: m.description,
            lens: m.lens, minSamplesByL: m.minSamplesByL, breakevenByL: m.breakevenByL
        })),
        today: {
            targetDate, sourceDate: latestDate,
            liveChainsByLength, priorityChainsAboveBreakeven, belowBreakevenChains,
            convictionToday: {
                htMargin: round2(htToday.htMargin), thresholdHT50: round2(liveThresholds.qHT50), thresholdHT25: round2(liveThresholds.qHT75),
                passesHT50: htToday.htMargin >= liveThresholds.qHT50, passesHT25: htToday.htMargin >= liveThresholds.qHT75,
                htPercentileRank: qHTM.percentileRank(htToday.htMargin),
                hMargin: round2(htToday.hMargin), thresholdH50: round2(liveThresholds.qH50), thresholdH25: round2(liveThresholds.qH75),
                passesH25: htToday.hMargin >= liveThresholds.qH75, hPercentileRank: qHM.percentileRank(htToday.hMargin),
                top3HotT: round2(htToday.top3HotT * 100)
            },
            headRankingV3, tailRankingV3, modes: liveModes
        },
        comparisonSummary: EXCLUSION_MODES.map(m => ({
            id: m.id, baseId: m.baseId || null, baseName: m.baseName || null, variant: m.variant || null, variantBadge: m.variantBadge || null,
            kind: m.kind, axisGroup: m.axisGroup, sizing: m.sizing, gate: m.gate || 'NONE',
            name: m.name, shortName: m.shortName, tagline: m.tagline,
            stats20Y: liveModes[m.id].stats20Y,
            stats15Y: liveModes[m.id].stats15Y,
            stats3Y: liveModes[m.id].stats3Y,
            stats2026: liveModes[m.id].stats2026
        })),
        honestNote: 'Kiểm toán 20 năm Strict-PIT (2007–2026 · 7.184 kỳ · 1 ăn 84 · bỏ qua mọi ngày > 75 số đánh (có thể chọn ngưỡng ≥ 84)): (1) Trong 4 phương án A / A\' / B (đảo ≥50s → ≤50s đánh) / C (ngược lại của B → ≥50s đánh) trên chuỗi thuần 3–6N, phương án B (≤50s) có độ nâng tốt nhất (Chuỗi Gộp 3–6N B đạt 27.9% vs NN 26.8%, z=+1.94, ROI -12.5% tốt hơn A -16.6% và C -17.4%), còn C (≥50s) có chuỗi thua ngắn nhất (MaxThua chỉ 7–11 kỳ); (2) Với chiến thuật gỡ chuỗi thua x_t = (L_lỗ + π) / (84 − K_t): cần đặc biệt tránh gấp thếp nặng vào ngày K > 70 (vì hệ số 84/(84−K) > 6× làm phình vốn rất nhanh); (3) Muốn dương vốn dài hạn thực thụ nên dùng nhóm Thuần Đ–T Pro V3 (+2.8%..+8.5%) hoặc trang Đề 3 Trục (/smooth-de-184 · +6.8%..+12.6%) và Danh mục Lô–Đề (/lo-de-portfolio · 18/20 năm lãi).',
        ledger: [...ledgerAsc].reverse()
    };

    _cached = report;
    _cachedSig = sig;
    return report;
}

module.exports = {
    getHeadTailChainReport,
    EXCLUSION_MODES,
    CHAIN_BASE_SPECS,
    TIER_CONFIGS,
    MIN_EXCLUDED_NUMBERS,
    MAX_BET_NUMBERS_EXCLUSIVE
};
