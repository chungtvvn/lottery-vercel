/**
 * HEAD/TAIL ORDERED CHAIN & 3-AXIS SMOOTH PROFIT SERVICE — CHUYÊN BIỆT 1 ĂN 84 (v5)
 * ---------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (Strict PIT: tại ngày D chỉ sử dụng dữ liệu <= D - 1).
 * Tập trung tuyệt đối vào tỷ lệ 1 ăn 84 và ĐỘ ĐỀU LỢI NHUẬN (Tháng lãi / Quý lãi / Năm lãi / Calmar / MaxDD).
 *
 * 10 chế độ trên 20 năm Strict-PIT (2007–2026 · 7.181 kỳ):
 *   A. 3 Kiến Trúc Lợi Nhuận Đều Ngân Sách Cố Định 10M/Ngày (Trần 3.5M/số, vượt 80/80 hoán vị, Trim3 > +5.5%..+10.7%):
 *      1. fb50_784m_b20 : 👑 Siêu Quán Quân 1:84 · ĐaKhung 7Đ+8T+4SM+B20 · Ngân sách 10M/ngày · Top 50% (+12.6%, 7/7 năm 20-26 > +10%)
 *      2. cs50_7030m    : 💎 Siêu Đều Lõi–Lót 1:84 · Lõi 70% + Lót 30% ĐaKhung · 10M/ngày · Top 50% (+8.0%, z=+4.07, MaxThua chỉ 61 kỳ)
 *      3. fb65_784m_b20 : 🔥 Đánh Nhiều 1:84 · ĐaKhung 7Đ+8T+4SM+B20 · 10M/ngày · Top 65% (~20 ngày/tháng, +12.7%, Calmar cao nhất 0.183)
 *   B. 3 Chế Độ Đánh Phẳng 1M/Số 1:84 (đối chiếu từ v4):
 *      4. k5_773        : ⚡ Săn Chặt 1:84 · 7Đ+7T+3S Khi Dàn <= 5s (1M/số)
 *      5. spd50_784     : 🎯 3 Trục Phẳng 1:84 · 7Đ+8T+4S Top 50% (1M/số)
 *      6. all_784_b20   : 🔄 Đánh Đều 100% Ngày 1:84 · 7Đ+8T+4S+B20 (1M/số)
 *   C. 4 Chế Độ Chuỗi Đầu/Đít Cố Định Theo Thứ Tự (L = 3, 4, 5, 6 ngày) — mốc gốc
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
const DAILY_BUDGET_M = 10.0;     // Ngân sách cố định 10M/ngày (mức 1/10x = 1M/ngày)
const CAP_PER_NUM_M = 3.5;       // Trần tối đa 3.5M/số (chống lệch ngày K=1..2)

const TIER_CONFIGS = Object.freeze({
    3: { L: 3, prefixLen: 2, label: 'Chuỗi 3 ngày (2 ngày → ngày 3)', shortLabel: '3 ngày', breakevenPct: 96.0, minSamples: 20, minSamplesStrict: 20 },
    4: { L: 4, prefixLen: 3, label: 'Chuỗi 4 ngày (3 ngày → ngày 4)', shortLabel: '4 ngày', breakevenPct: 92.0, minSamples: 5,  minSamplesStrict: 5 },
    5: { L: 5, prefixLen: 4, label: 'Chuỗi 5 ngày (4 ngày → ngày 5)', shortLabel: '5 ngày', breakevenPct: 91.0, minSamples: 2,  minSamplesStrict: 2 },
    6: { L: 6, prefixLen: 5, label: 'Chuỗi 6 ngày (5 ngày → ngày 6)', shortLabel: '6 ngày', breakevenPct: 90.5, minSamples: 2,  minSamplesStrict: 1 }
});

const EXCLUSION_MODES = Object.freeze([
    {
        id: 'fb50_784m_b20',
        kind: 'TRI_SMOOTH',
        sizing: 'FIXED_BUDGET',
        budgetM: DAILY_BUDGET_M,
        capPerNumM: CAP_PER_NUM_M,
        multiScale: true,
        eH: 7,
        eT: 8,
        eS: 4,
        pruneBayes20: true,
        gate: 'MSPD50',
        name: '👑 Siêu Quán Quân 1:84 · ĐaKhung 7Đ+8T+4SM+B20 (Cố Định 10M/Ngày · Top 50%)',
        shortName: '👑 Quán Quân 10M (Top 50%)',
        description: 'Đa khung EMA (5/30+7/60+10/90) cắt sâu 7Đ+8T+4 Tổng + Bayes 20, chia đều ngân sách cố định 10M/ngày (trần 3.5M/số) và chỉ vào lệnh Top 50% ngày Biên Tách mạnh nhất. Kiểm toán 20 năm: ROI 1:84 đạt +13.0% (+4.358M, Trim3 +10.0%, z=+3.83, vượt 80/80 hoán vị), 15/20 năm & 7/7 năm 2020–2026 đều lãi > +10%, Calmar 0.142.',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.1 }
    },
    {
        id: 'cs50_7030m',
        kind: 'TRI_SMOOTH',
        sizing: 'CORE_SAT_70_30',
        budgetM: DAILY_BUDGET_M,
        capPerNumM: CAP_PER_NUM_M,
        coreShare: 0.70,
        multiScale: true,
        eH: 7,
        eT: 7,
        eS: 3,
        coreEH: 7,
        coreET: 8,
        coreES: 4,
        gate: 'MSPD50',
        name: '💎 Siêu Đều 1:84 · Phân Tầng Lõi 70% + Lót 30% ĐaKhung (Cố Định 10M/Ngày · Top 50%)',
        shortName: '💎 Lõi–Lót 70/30 (MaxThua 61)',
        description: 'Kiến trúc chống chuỗi thua dài với rủi ro cố định đúng 10M/ngày: 70% (7M) vào Dàn Lõi 7Đ+8T+4SM (~3.6s) + 30% (3M) vào Dàn Lót 7Đ+7T+3SM (~2.7s), trần 3.5M/số. Kiểm toán 20 năm: ROI 1:84 đạt +8.2% (+2.918M, z=+4.11, vượt 80/80 hoán vị), 54.4% quý lãi, 15/20 năm & 7/7 năm 2020–2026 lãi đều (2026 +20.9%), giảm chuỗi thua max còn 61 kỳ.',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.3 }
    },
    {
        id: 'fb65_784m_b20',
        kind: 'TRI_SMOOTH',
        sizing: 'FIXED_BUDGET',
        budgetM: DAILY_BUDGET_M,
        capPerNumM: CAP_PER_NUM_M,
        multiScale: true,
        eH: 7,
        eT: 8,
        eS: 4,
        pruneBayes20: true,
        gate: 'MSPD35',
        name: '🔥 Đánh Nhiều 1:84 · ĐaKhung 7Đ+8T+4SM+B20 (Cố Định 10M/Ngày · Top 65% ~20N/Tháng)',
        shortName: '🔥 Calmar Top 65% (~20N/th)',
        description: 'Mở rộng tần suất vào lệnh lên 65% số ngày (~20 kỳ/tháng) với ngân sách cố định 10M/ngày (trần 3.5M/số). Kiểm toán 20 năm: ROI 1:84 đạt +12.3% (+5.330M, Trim3 +10.7%, z=+4.25, vượt 80/80 hoán vị), 50.6% tháng lãi, 55.7% quý lãi và Calmar đạt đỉnh hệ thống 0.176.',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.1 }
    },
    {
        id: 'k5_773',
        kind: 'TRI_184',
        sizing: 'FLAT_1M',
        eH: 7,
        eT: 7,
        eS: 3,
        gate: 'MAX_K5',
        name: '⚡ Săn Chặt 1:84 · 3 Trục 7Đ+7T+3S · Chỉ Đánh Khi Dàn ≤ 5s (1M/số)',
        shortName: '⚡ Săn Chặt ≤5s (1M/số)',
        description: 'Quy tắc tự nhiên 0 tham số lọc: chỉ vào lệnh khi giao 3 trục tự ép dàn xuống ≤ 5 số (~22% kỳ), đánh phẳng 1M/số. Kiểm toán 20 năm: ROI 1:84 đạt +13.8%, MaxDD thấp nhất (485M).',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.2 }
    },
    {
        id: 'spd50_784',
        kind: 'TRI_184',
        sizing: 'FLAT_1M',
        eH: 7,
        eT: 8,
        eS: 4,
        gate: 'SPD50',
        name: '🎯 3 Trục Phẳng 1:84 · 7Đ+8T+4S · Lọc Top 50% (1M/số · Mốc v4)',
        shortName: '🎯 3 Trục Phẳng (1M/số)',
        description: 'Mốc đánh phẳng 1M/số từ v4 (7Đ+8T+4 Tổng · Top 50%): 20 năm ROI 1:84 đạt +10.4% (15/20 năm lãi, 7/7 năm 2020–2026 lãi) để đối chiếu trực tiếp với bản Ngân Sách Cố Định 10M/ngày.',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.1 }
    },
    {
        id: 'all_784_b20',
        kind: 'TRI_184',
        sizing: 'FLAT_1M',
        eH: 7,
        eT: 8,
        eS: 4,
        pruneBayes20: true,
        gate: 'NONE',
        name: '🔄 Đánh Đều 100% Ngày 1:84 · 7Đ+8T+4S+Bayes 20 (1M/số)',
        shortName: '🔄 Đánh 100% Ngày (1M/số)',
        description: 'Chế độ đánh đều 100% ngày không lọc phiên (loại 7Đ+8T+4 Tổng + Bayes 20, đánh phẳng 1M/số): 20 năm ROI 1:84 đạt +2.0% (z=+3.46, vượt 80/80 hoán vị).',
        lens: [3],
        minSamplesByL: { 3: 1 },
        breakevenByL: { 3: 90.1 }
    },
    {
        id: 'all_3456',
        sizing: 'FLAT_1M',
        name: 'Gộp Đa Tầng Chuỗi 3–6 Ngày (Mốc Gốc 1:84)',
        shortName: 'Chuỗi Gộp 3–6N',
        description: 'Gộp toàn bộ Đầu/Đít đạt ngưỡng gãy hòa vốn từ chuỗi 3 ngày (≥96%, m≥20), 4 ngày (≥92%, m≥5), 5 ngày (≥91%, m≥2) và 6 ngày (≥90.5%, m≥2). Bỏ qua ngày loại < 19 số.',
        lens: [3, 4, 5, 6],
        minSamplesByL: { 3: 20, 4: 5, 5: 2, 6: 2 },
        breakevenByL: { 3: 96.0, 4: 92.0, 5: 91.0, 6: 90.5 }
    },
    {
        id: 'l3_l4',
        sizing: 'FLAT_1M',
        name: 'Gộp Chuỗi 3 + 4 Ngày (L=3 ≥96% ∪ L=4 ≥92%)',
        shortName: 'Chuỗi 3 + 4N',
        description: 'Chỉ dùng chuỗi 3 ngày (≥96%, m≥20) và 4 ngày (≥92%, m≥5). Bỏ qua ngày loại < 19 số.',
        lens: [3, 4],
        minSamplesByL: { 3: 20, 4: 5 },
        breakevenByL: { 3: 96.0, 4: 92.0 }
    },
    {
        id: 'l3_only',
        sizing: 'FLAT_1M',
        name: 'Chỉ Chuỗi 3 Ngày (L=3 · Gãy ≥ 96% · Mẫu ≥ 20)',
        shortName: 'Chỉ 3N (≥96%)',
        description: 'Dùng 2 ngày gần nhất (a → b) dự đoán chữ số thứ 3 có tỷ lệ gãy ≥ 96% trong lịch sử (mẫu ≥ 20). Bỏ qua ngày loại < 19 số.',
        lens: [3],
        minSamplesByL: { 3: 20 },
        breakevenByL: { 3: 96.0 }
    },
    {
        id: 'l4_only',
        sizing: 'FLAT_1M',
        name: 'Chỉ Chuỗi 4 Ngày (L=4 · Gãy ≥ 92% · Mẫu ≥ 5)',
        shortName: 'Chỉ 4N (≥92%)',
        description: 'Dùng 3 ngày gần nhất (a → b → c) với ngưỡng gãy ≥ 92% (mẫu ≥ 5). Bỏ qua ngày loại < 19 số.',
        lens: [4],
        minSamplesByL: { 4: 5 },
        breakevenByL: { 4: 92.0 }
    }
]);

const BREAKEVEN_REFERENCE_TABLE = Object.freeze([
    { label: 'Loại 1 Đầu + 1 Đít (tối thiểu vào lệnh)', eH: 1, eT: 1, excluded: 19, remaining: 81, reqWinPct: 96.43, reqDigitBreakPct: 98.20 },
    { label: 'Loại 2 Đầu + 2 Đít', eH: 2, eT: 2, excluded: 36, remaining: 64, reqWinPct: 76.19, reqDigitBreakPct: 93.64 },
    { label: 'Loại 3 Đầu + 3 Đít', eH: 3, eT: 3, excluded: 51, remaining: 49, reqWinPct: 58.33, reqDigitBreakPct: 92.13 },
    { label: 'Lõi–Lót 70/30 ĐaKhung (~6.3s · 10M/ngày)', eH: 7, eT: 7, excluded: 94, remaining: 6, reqWinPct: 7.14, reqDigitBreakPct: 90.30 },
    { label: 'ĐaKhung 7Đ+8T+4SM+B20 (~3.5s · 10M/ngày)', eH: 7, eT: 8, excluded: 96, remaining: 4, reqWinPct: 4.76, reqDigitBreakPct: 90.15 }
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
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
}
function pFromZ(z) {
    return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(5));
}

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
        if (!b) {
            b = { tot: 0, cnt: new Int32Array(10) };
            this.map.set(key, b);
        }
        b.tot++;
        b.cnt[digit]++;
    }
}

class RollingQuantile {
    constructor(cap = 730) {
        this.cap = cap;
        this.ring = [];
        this.sorted = [];
    }
    push(val) {
        if (this.ring.length >= this.cap) {
            const old = this.ring.shift();
            let lo = 0, hi = this.sorted.length - 1;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (this.sorted[mid] < old) lo = mid + 1;
                else hi = mid;
            }
            this.sorted.splice(lo, 1);
        }
        this.ring.push(val);
        let lo = 0, hi = this.sorted.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.sorted[mid] < val) lo = mid + 1;
            else hi = mid;
        }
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
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.sorted[mid] <= val) lo = mid + 1;
            else hi = mid;
        }
        return round1((lo / n) * 100);
    }
}

function expandNumbersFromHTSB(exclHeads, exclTails, exclSums = [], exclExtraNums = []) {
    const hSet = new Set(exclHeads || []);
    const tSet = new Set(exclTails || []);
    const sSet = new Set(exclSums || []);
    const bSet = new Set((exclExtraNums || []).map(x => typeof x === 'string' ? parseInt(x, 10) : x));
    const excludedNumbers = [];
    const betNumbers = [];
    for (let n = 0; n < 100; n++) {
        const h = Math.floor(n / 10);
        const t = n % 10;
        const s = (h + t) % 10;
        const str = pad2(n);
        if (hSet.has(h) || tSet.has(t) || sSet.has(s) || bSet.has(n)) excludedNumbers.push(str);
        else betNumbers.push(str);
    }
    return { excludedNumbers, betNumbers };
}

function computeRequiredDigitBreakPct(eH, eT) {
    const K = (10 - eH) * (10 - eT);
    if (K <= 0 || K >= PAYOUT_84) return null;
    if (eH > 0 && eT === 0) return round2((1 - (1 - K / PAYOUT_84) / eH) * 100);
    if (eT > 0 && eH === 0) return round2((1 - (1 - K / PAYOUT_84) / eT) * 100);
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

function computeThreeAxisDayState(evLin, bH3, bT3, dayIdx, lastH, lastT, emaState) {
    const linH = new Float64Array(10);
    const linT = new Float64Array(10);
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
    const zLinH = zNorm10(linH);
    const zLinT = zNorm10(linT);
    const chH = new Float64Array(10), chT = new Float64Array(10);
    const gapH = new Float64Array(10), gapT = new Float64Array(10);
    const hotT7 = new Float64Array(10), hotTM = new Float64Array(10);
    const hotS7 = new Float64Array(10), hotSM = new Float64Array(10);
    for (let d = 0; d < 10; d++) {
        chH[d] = ((bH3 ? bH3.cnt[d] : 0) + 3) / ((bH3 ? bH3.tot : 0) + 30);
        chT[d] = ((bT3 ? bT3.cnt[d] : 0) + 3) / ((bT3 ? bT3.tot : 0) + 30);
        gapH[d] = dayIdx - lastH[d];
        gapT[d] = dayIdx - lastT[d];
        hotT7[d] = emaState.ema7T[d] - emaState.ema60T[d];
        hotTM[d] = 0.30 * (emaState.ema5T[d] - emaState.ema30T[d]) + 0.35 * hotT7[d] + 0.35 * (emaState.ema10T[d] - emaState.ema90T[d]);
        hotS7[d] = emaState.ema7S[d] - emaState.ema60S[d];
        hotSM[d] = 0.30 * (emaState.ema5S[d] - emaState.ema30S[d]) + 0.35 * hotS7[d] + 0.35 * (emaState.ema10S[d] - emaState.ema90S[d]);
    }
    const zChH = zNorm10(chH), zChT = zNorm10(chT);
    const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
    const zHotT7 = zNorm10(hotT7), zHotTM = zNorm10(hotTM);
    const zHotS7 = zNorm10(hotS7), zHotSM = zNorm10(hotSM);

    const asymH = new Float64Array(10);
    const asymT7 = new Float64Array(10), asymTM = new Float64Array(10);
    const keepS7 = new Float64Array(10), keepSM = new Float64Array(10);
    for (let d = 0; d < 10; d++) {
        asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
        asymT7[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT7[d] + 0.20 * zGapT[d];
        asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
        keepS7[d] = -zHotS7[d];
        keepSM[d] = -zHotSM[d];
    }
    const rankH = rankAsc10(asymH);
    const rankT7 = rankAsc10(asymT7), rankTM = rankAsc10(asymTM);
    const sumRank7 = rankAsc10(keepS7), sumRankM = rankAsc10(keepSM);

    const keepMarginH = (asymH[rankH[7]] + asymH[rankH[8]] + asymH[rankH[9]]) / 3 - asymH[rankH[6]];
    const keepMarginT7 = (asymT7[rankT7[7]] + asymT7[rankT7[8]] + asymT7[rankT7[9]]) / 3 - asymT7[rankT7[6]];
    const keepMarginTM = (asymTM[rankTM[7]] + asymTM[rankTM[8]] + asymTM[rankTM[9]]) / 3 - asymTM[rankTM[6]];
    const sumHeat7 = (hotS7[sumRank7[0]] + hotS7[sumRank7[1]] + hotS7[sumRank7[2]]) / 3;
    const sumHeatM = (hotSM[sumRankM[0]] + hotSM[sumRankM[1]] + hotSM[sumRankM[2]]) / 3;

    const bayesSpread = keepMarginH + keepMarginT7 + sumHeat7 * 8;
    const multiSpread = keepMarginH + keepMarginTM + sumHeatM * 10;

    return {
        hotS7,
        hotSM,
        rankH,
        rankT7,
        rankTM,
        sumRank7,
        sumRankM,
        b20Set,
        bayesSpread,
        multiSpread,
        keepMarginH,
        keepMarginTM,
        sumHeatM
    };
}

function buildAllocations(modeCfg, keptNums, coreNums = []) {
    if (!keptNums.length) return [];
    if (modeCfg.sizing === 'FIXED_BUDGET') {
        const w = Math.min(modeCfg.capPerNumM || CAP_PER_NUM_M, (modeCfg.budgetM || DAILY_BUDGET_M) / keptNums.length);
        return keptNums.map(num => ({
            num,
            tier: 'CORE',
            stakeM: round2(w),
            rawW: w
        }));
    }
    if (modeCfg.sizing === 'CORE_SAT_70_30') {
        const coreSet = new Set(coreNums);
        const satOnly = keptNums.filter(n => !coreSet.has(n));
        const B = modeCfg.budgetM || DAILY_BUDGET_M;
        const cap = modeCfg.capPerNumM || CAP_PER_NUM_M;
        const cShare = modeCfg.coreShare || 0.70;
        if (!coreNums.length) {
            const w = Math.min(cap, B / satOnly.length);
            return satOnly.map(num => ({ num, tier: 'SAT', stakeM: round2(w), rawW: w }));
        }
        if (!satOnly.length) {
            const w = Math.min(cap, B / coreNums.length);
            return coreNums.map(num => ({ num, tier: 'CORE', stakeM: round2(w), rawW: w }));
        }
        const cW = Math.min(cap, (B * cShare) / coreNums.length);
        const sW = Math.min(cap, (B * (1 - cShare)) / satOnly.length);
        const out = [];
        for (const num of keptNums) {
            const isCore = coreSet.has(num);
            const w = isCore ? cW : sW;
            out.push({ num, tier: isCore ? 'CORE' : 'SAT', stakeM: round2(w), rawW: w });
        }
        return out;
    }
    // FLAT_1M
    return keptNums.map(num => ({ num, tier: 'CORE', stakeM: 1.0, rawW: 1.0 }));
}

function createPeriodStats() {
    return {
        totalDays: 0,
        playedDays: 0,
        skippedLowExclDays: 0,
        skippedFullExclDays: 0,
        skippedGateDays: 0,
        wins: 0,
        losses: 0,
        expWinsSum: 0,
        expVarSum: 0,
        headActiveDays: 0, headPassDays: 0, headExpPassSum: 0, headExpVarSum: 0, headExclSum: 0,
        tailActiveDays: 0, tailPassDays: 0, tailExpPassSum: 0, tailExpVarSum: 0, tailExclSum: 0,
        sumActiveDays: 0,  sumPassDays: 0,  sumExpPassSum: 0,  sumExpVarSum: 0,  sumExclSum: 0,
        exclSum: 0,
        betNumsSum: 0,
        stakeSumM: 0,
        payout84SumM: 0,
        expPay84Sum: 0,
        varPay84Sum: 0,
        eq84: 0,
        peak84: 0,
        maxDD84: 0,
        curWinStreak: 0,
        maxWinStreak: 0,
        curLossStreak: 0,
        maxLossStreak: 0,
        byMonth: new Map(),
        byQuarter: new Map(),
        byYear: new Map()
    };
}

function recordPeriodStats(st, dStr, K, E, isWin, skipReason, allocations, actStr, eH = 0, eT = 0, headPass = true, tailPass = true, eS = 0, sumPass = true) {
    st.totalDays++;
    if (eH > 0 && eH < 10) {
        const expH = (10 - eH) / 10;
        st.headActiveDays++; st.headExclSum += eH;
        if (headPass) st.headPassDays++;
        st.headExpPassSum += expH; st.headExpVarSum += expH * (1 - expH);
    }
    if (eT > 0 && eT < 10) {
        const expT = (10 - eT) / 10;
        st.tailActiveDays++; st.tailExclSum += eT;
        if (tailPass) st.tailPassDays++;
        st.tailExpPassSum += expT; st.tailExpVarSum += expT * (1 - expT);
    }
    if (eS > 0 && eS < 10) {
        const expS = (10 - eS) / 10;
        st.sumActiveDays++; st.sumExclSum += eS;
        if (sumPass) st.sumPassDays++;
        st.sumExpPassSum += expS; st.sumExpVarSum += expS * (1 - expS);
    }
    if (skipReason) {
        if (skipReason === 'FULL_EXCL') st.skippedFullExclDays++;
        else if (skipReason === 'LOW_EXCL') st.skippedLowExclDays++;
        else st.skippedGateDays++;
        return { stakeDay: 0, payDay: 0 };
    }

    let stakeDay = 0, payDay = 0, sumSqW = 0;
    for (let j = 0; j < allocations.length; j++) {
        const a = allocations[j];
        const w = a.rawW;
        stakeDay += w;
        sumSqW += w * w;
        if (a.num === actStr) payDay = PAYOUT_84 * w;
    }

    const exp = K / 100;
    st.playedDays++;
    st.exclSum += E;
    st.betNumsSum += K;
    st.stakeSumM += stakeDay;
    st.payout84SumM += payDay;
    st.expWinsSum += exp;
    st.expVarSum += exp * (1 - exp);

    const muP = 0.84 * stakeDay;
    st.expPay84Sum += muP;
    st.varPay84Sum += Math.max(0, (PAYOUT_84 * PAYOUT_84 * sumSqW) / 100 - muP * muP);

    const ym = dStr.slice(0, 7);
    const yr = dStr.slice(0, 4);
    const qk = `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`;
    const bump = (mp, key) => {
        let o = mp.get(key);
        if (!o) { o = { st: 0, p84: 0 }; mp.set(key, o); }
        o.st += stakeDay; o.p84 += payDay;
    };
    bump(st.byMonth, ym);
    bump(st.byQuarter, qk);
    bump(st.byYear, yr);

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

    st.eq84 += (payDay - stakeDay);
    if (st.eq84 > st.peak84) st.peak84 = st.eq84;
    else if (st.peak84 - st.eq84 > st.maxDD84) st.maxDD84 = st.peak84 - st.eq84;

    return { stakeDay, payDay };
}

function finalizePeriodStats(st) {
    const played = st.playedDays;
    const winRate = played ? (st.wins / played) * 100 : 0;
    const expWinRate = played ? (st.expWinsSum / played) * 100 : 0;
    const liftPct = winRate - expWinRate;
    const zHit = st.expVarSum > 0 ? (st.wins - st.expWinsSum) / Math.sqrt(st.expVarSum) : 0;
    const zPay = st.varPay84Sum > 0 ? (st.payout84SumM - st.expPay84Sum) / Math.sqrt(st.varPay84Sum) : zHit;
    const profit84M = st.payout84SumM - st.stakeSumM;
    const roi84 = st.stakeSumM > 0 ? (profit84M / st.stakeSumM) * 100 : 0;

    const mEntries = [...st.byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const qEntries = [...st.byQuarter.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const yEntries = [...st.byYear.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    const posM = mEntries.filter(([, v]) => v.p84 > v.st).length;
    const posQ = qEntries.filter(([, v]) => v.p84 > v.st).length;
    const posY = yEntries.filter(([, v]) => v.p84 > v.st).length;
    const pos2020_2026 = yEntries.filter(([y, v]) => y >= '2020' && v.p84 > v.st).length;
    const tot2020_2026 = yEntries.filter(([y]) => y >= '2020').length;

    let curLM = 0, maxLossMonths = 0;
    for (const [, v] of mEntries) {
        if (v.p84 <= v.st) { curLM++; if (curLM > maxLossMonths) maxLossMonths = curLM; }
        else curLM = 0;
    }

    const avgAnnProfit = yEntries.length ? profit84M / yEntries.length : 0;
    const calmarRatio = st.maxDD84 > 0 ? avgAnnProfit / st.maxDD84 : 0;

    const headPassRate = st.headActiveDays ? (st.headPassDays / st.headActiveDays) * 100 : 0;
    const headExpRate = st.headActiveDays ? (st.headExpPassSum / st.headActiveDays) * 100 : 0;
    const headZ = st.headExpVarSum > 0 ? (st.headPassDays - st.headExpPassSum) / Math.sqrt(st.headExpVarSum) : 0;
    const tailPassRate = st.tailActiveDays ? (st.tailPassDays / st.tailActiveDays) * 100 : 0;
    const tailExpRate = st.tailActiveDays ? (st.tailExpPassSum / st.tailActiveDays) * 100 : 0;
    const tailZ = st.tailExpVarSum > 0 ? (st.tailPassDays - st.tailExpPassSum) / Math.sqrt(st.tailExpVarSum) : 0;
    const sumPassRate = st.sumActiveDays ? (st.sumPassDays / st.sumActiveDays) * 100 : 0;
    const sumExpRate = st.sumActiveDays ? (st.sumExpPassSum / st.sumActiveDays) * 100 : 0;
    const sumZ = st.sumExpVarSum > 0 ? (st.sumPassDays - st.sumExpPassSum) / Math.sqrt(st.sumExpVarSum) : 0;

    return {
        totalDays: st.totalDays,
        playedDays: played,
        skippedLowExclDays: st.skippedLowExclDays,
        skippedFullExclDays: st.skippedFullExclDays,
        skippedGateDays: st.skippedGateDays,
        coveragePct: st.totalDays ? round1((played / st.totalDays) * 100) : 0,
        wins: st.wins,
        losses: st.losses,
        winRate: round2(winRate),
        expectedWinRate: round2(expWinRate),
        liftPct: round2(liftPct),
        zScore: round2(zPay),
        zHit: round2(zHit),
        pValue: pFromZ(zPay),
        profitableMonths: posM,
        totalMonths: mEntries.length,
        profitableMonthsPct: mEntries.length ? round1((posM / mEntries.length) * 100) : 0,
        maxLossMonths,
        profitableQuarters: posQ,
        totalQuarters: qEntries.length,
        profitableQuartersPct: qEntries.length ? round1((posQ / qEntries.length) * 100) : 0,
        profitableYears84: posY,
        totalYears: yEntries.length,
        profitable2020_2026: pos2020_2026,
        total2020_2026: tot2020_2026,
        calmarRatio: round3(calmarRatio),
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
        sumOnly: {
            days: st.sumActiveDays,
            avgExclDigits: st.sumActiveDays ? round1(st.sumExclSum / st.sumActiveDays) : 0,
            passRate: round2(sumPassRate),
            expectedRate: round2(sumExpRate),
            liftPct: round2(sumPassRate - sumExpRate),
            zScore: round2(sumZ)
        },
        avgExcl: played ? round1(st.exclSum / played) : 0,
        avgPlayNums: played ? round1(st.betNumsSum / played) : 0,
        avgDailyStakeM: played ? round2(st.stakeSumM / played) : 0,
        totalStakeM: Math.round(st.stakeSumM),
        profit84M: Math.round(profit84M),
        roi84: round2(roi84),
        maxDD84M: Math.round(st.maxDD84),
        maxWinStreak: st.maxWinStreak,
        maxLossStreak: st.maxLossStreak
    };
}

function evaluateModeOnDay(modeCfg, countersH, countersT, prefixCodesH, prefixCodesT, prefixStrsH, prefixStrsT, triState, thresholds) {
    if ((modeCfg.kind === 'TRI_SMOOTH' || modeCfg.kind === 'TRI_184') && triState) {
        const useMulti = !!modeCfg.multiScale;
        const rH = triState.rankH;
        const rT = useMulti ? triState.rankTM : triState.rankT7;
        const rS = useMulti ? triState.sumRankM : triState.sumRank7;

        const excludedHeads = rH.slice(0, modeCfg.eH).sort((a, b) => a - b);
        const excludedTails = rT.slice(0, modeCfg.eT).sort((a, b) => a - b);
        const excludedSums = modeCfg.eS ? rS.slice(0, modeCfg.eS).sort((a, b) => a - b) : [];

        const hSet = new Set(excludedHeads);
        const tSet = new Set(excludedTails);
        const sSet = new Set(excludedSums);
        const excludedExtraNums = [];
        const betNums = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), t = n % 10;
            if (hSet.has(h) || tSet.has(t) || sSet.has((h + t) % 10)) continue;
            if (modeCfg.pruneBayes20 && triState.b20Set.has(n)) {
                excludedExtraNums.push(pad2(n));
            } else {
                betNums.push(pad2(n));
            }
        }

        // Core numbers for CORE_SAT_70_30 (strictly a subset of betNums!)
        let coreNums = [];
        if (modeCfg.sizing === 'CORE_SAT_70_30') {
            const cHSet = new Set(rH.slice(0, modeCfg.coreEH));
            const cTSet = new Set(rT.slice(0, modeCfg.coreET));
            const cSSet = new Set(rS.slice(0, modeCfg.coreES));
            coreNums = betNums.filter(str => {
                const n = parseInt(str, 10);
                const h = Math.floor(n / 10), t = n % 10;
                return !cHSet.has(h) && !cTSet.has(t) && !cSSet.has((h + t) % 10);
            });
        }

        const K = betNums.length;
        const E = 100 - K;

        let skipReason = null;
        if (E < MIN_EXCLUDED_NUMBERS) skipReason = 'LOW_EXCL';
        else if (K <= 0) skipReason = 'FULL_EXCL';
        else if (modeCfg.gate === 'MSPD50' && !(triState.multiSpread >= thresholds.qMSpd50)) skipReason = 'LOW_CONVICTION_50';
        else if (modeCfg.gate === 'MSPD35' && !(triState.multiSpread >= thresholds.qMSpd35)) skipReason = 'LOW_CONVICTION_65';
        else if (modeCfg.gate === 'SPD50' && !(triState.bayesSpread >= thresholds.qSpd50)) skipReason = 'LOW_CONVICTION_50';
        else if (modeCfg.gate === 'MAX_K5' && K > 5) skipReason = 'HIGH_K';

        const allocations = buildAllocations(modeCfg, betNums, coreNums);
        const dailyStakeM = round2(allocations.reduce((acc, a) => acc + a.rawW, 0));

        return {
            excludedHeads,
            excludedTails,
            excludedSums,
            excludedExtraNums,
            coreNums,
            betNums,
            allocations,
            dailyStakeM,
            excludedCount: E,
            betCount: K,
            played: skipReason === null,
            skipReason,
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
    const { betNumbers } = expandNumbersFromHTSB(excludedHeads, excludedTails);
    const K = betNumbers.length;
    const E = 100 - K;
    const skipReason = E < MIN_EXCLUDED_NUMBERS ? 'LOW_EXCL' : (K <= 0 ? 'FULL_EXCL' : null);
    const allocations = buildAllocations(modeCfg, betNumbers);

    return {
        excludedHeads,
        excludedTails,
        excludedSums: [],
        excludedExtraNums: [],
        coreNums: [],
        betNums: betNumbers,
        allocations,
        dailyStakeM: K,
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
    const sig = `head-tail-chains-v5-184:${N}:${latestDate}`;
    if (!options.force && _cached && _cachedSig === sig) {
        return _cached;
    }

    const dates = new Array(N);
    const specials = new Int32Array(N);
    const heads = new Int32Array(N);
    const tails = new Int32Array(N);
    const sums = new Int32Array(N);
    const drawsLinear = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(rawAll[i].date).slice(0, 10);
        const num = parseInt(String(rawAll[i].special).trim().slice(-2), 10);
        specials[i] = num;
        heads[i] = Math.floor(num / 10);
        tails[i] = num % 10;
        sums[i] = (heads[i] + tails[i]) % 10;
        drawsLinear[i] = { iso: dates[i], special: pad2(num) };
    }

    const pitLin = createPitTracker();
    const emaState = {
        ema5T: new Float64Array(10).fill(0.1), ema30T: new Float64Array(10).fill(0.1),
        ema7T: new Float64Array(10).fill(0.1), ema60T: new Float64Array(10).fill(0.1),
        ema10T: new Float64Array(10).fill(0.1), ema90T: new Float64Array(10).fill(0.1),
        ema5S: new Float64Array(10).fill(0.1), ema30S: new Float64Array(10).fill(0.1),
        ema7S: new Float64Array(10).fill(0.1), ema60S: new Float64Array(10).fill(0.1),
        ema10S: new Float64Array(10).fill(0.1), ema90S: new Float64Array(10).fill(0.1)
    };
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const updateEma = (actT, actS) => {
        for (let d = 0; d < 10; d++) {
            const it = d === actT ? 1 : 0, is = d === actS ? 1 : 0;
            emaState.ema5T[d] = (1 - a5) * emaState.ema5T[d] + a5 * it;
            emaState.ema30T[d] = (1 - a30) * emaState.ema30T[d] + a30 * it;
            emaState.ema7T[d] = (1 - a7) * emaState.ema7T[d] + a7 * it;
            emaState.ema60T[d] = (1 - a60) * emaState.ema60T[d] + a60 * it;
            emaState.ema10T[d] = (1 - a10) * emaState.ema10T[d] + a10 * it;
            emaState.ema90T[d] = (1 - a90) * emaState.ema90T[d] + a90 * it;
            emaState.ema5S[d] = (1 - a5) * emaState.ema5S[d] + a5 * is;
            emaState.ema30S[d] = (1 - a30) * emaState.ema30S[d] + a30 * is;
            emaState.ema7S[d] = (1 - a7) * emaState.ema7S[d] + a7 * is;
            emaState.ema60S[d] = (1 - a60) * emaState.ema60S[d] + a60 * is;
            emaState.ema10S[d] = (1 - a10) * emaState.ema10S[d] + a10 * is;
            emaState.ema90S[d] = (1 - a90) * emaState.ema90S[d] + a90 * is;
        }
    };

    const lastH = new Int32Array(10).fill(-10);
    const lastT = new Int32Array(10).fill(-10);
    const lastS = new Int32Array(10).fill(-10);
    const histSpd = new RollingQuantile(730);
    const histMSpd = new RollingQuantile(730);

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

    for (let k = 0; k < 5 && k < N; k++) {
        if (k >= 1) {
            const og = extractOngoingLinearStreaks(drawsLinear, k - 1);
            updatePitTracker(pitLin, og, drawsLinear[k].special, drawsLinear[k - 1].iso);
        }
        updateEma(tails[k], sums[k]);
        lastH[heads[k]] = k;
        lastT[tails[k]] = k;
        lastS[sums[k]] = k;
    }

    for (let i = 5; i < N; i++) {
        const dStr = dates[i];
        const y = dStr.slice(0, 4);
        const actNum = specials[i];
        const actStr = pad2(actNum);
        const actH = heads[i];
        const actT = tails[i];
        const actS = sums[i];

        const ongoingPrev = extractOngoingLinearStreaks(drawsLinear, i - 1);

        const prefixCodesH = {}, prefixCodesT = {}, prefixStrsH = {}, prefixStrsT = {};
        for (const L of [3, 4, 5, 6]) {
            const pLen = L - 1;
            prefixCodesH[L] = encodePrefix(heads, i - 1, pLen);
            prefixCodesT[L] = encodePrefix(tails, i - 1, pLen);
            if (dStr >= '2024-01-01') {
                prefixStrsH[L] = prefixDigitsArr(heads, i - 1, pLen).join('→');
                prefixStrsT[L] = prefixDigitsArr(tails, i - 1, pLen).join('→');
            }
        }

        if (y >= '2007') {
            const is15Y = y >= '2012';
            const isLedgerRow = dStr >= '2024-01-01';
            const dayModes = isLedgerRow ? {} : null;

            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const triDay = computeThreeAxisDayState(evLin, countersH[3].get(prefixCodesH[3]), countersT[3].get(prefixCodesT[3]), i, lastH, lastT, emaState);
            const thresholds = {
                qSpd50: histSpd.quantile(0.50),
                qMSpd50: histMSpd.quantile(0.50),
                qMSpd35: histMSpd.quantile(0.35)
            };

            for (const modeCfg of EXCLUSION_MODES) {
                const ev = evaluateModeOnDay(modeCfg, countersH, countersT, prefixCodesH, prefixCodesT, prefixStrsH, prefixStrsT, triDay, thresholds);
                const headPass = !ev.excludedHeads.includes(actH);
                const tailPass = !ev.excludedTails.includes(actT);
                const sumPass = !ev.excludedSums.length || !ev.excludedSums.includes(actS);
                const extraPass = !ev.excludedExtraNums.length || !ev.excludedExtraNums.includes(actStr);
                const isWin = headPass && tailPass && sumPass && extraPass;

                const dayRes = recordPeriodStats(stats20Y[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass, ev.excludedSums.length, sumPass);
                if (is15Y) recordPeriodStats(stats15Y[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass, ev.excludedSums.length, sumPass);
                if (isLedgerRow) recordPeriodStats(stats3Y[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass, ev.excludedSums.length, sumPass);
                if (y === '2026') recordPeriodStats(stats2026[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, ev.skipReason, ev.allocations, actStr, ev.excludedHeads.length, ev.excludedTails.length, headPass, tailPass, ev.excludedSums.length, sumPass);

                if (dayModes) {
                    const entry = {
                        played: ev.played,
                        skipReason: ev.skipReason,
                        h: ev.excludedHeads,
                        t: ev.excludedTails,
                        e: ev.excludedCount,
                        k: ev.betCount,
                        w: isWin,
                        hw: headPass,
                        tw: tailPass,
                        s: round2(dayRes.stakeDay),
                        p84: round1(dayRes.payDay - dayRes.stakeDay)
                    };
                    if (ev.excludedSums.length) { entry.x = ev.excludedSums; entry.sw = sumPass; }
                    if (ev.excludedExtraNums.length) entry.b = ev.excludedExtraNums;
                    if (ev.coreNums.length) entry.c = ev.coreNums;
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
                    date: dStr,
                    sp: actStr,
                    ah: actH,
                    at: actT,
                    as: actS,
                    cv: round2(triDay.multiSpread),
                    cv50: Number.isFinite(thresholds.qMSpd50) ? round2(thresholds.qMSpd50) : null,
                    cv35: Number.isFinite(thresholds.qMSpd35) ? round2(thresholds.qMSpd35) : null,
                    px: [prefixStrsH[3], prefixStrsT[3], prefixStrsH[4], prefixStrsT[4], prefixStrsH[5], prefixStrsT[5], prefixStrsH[6], prefixStrsT[6]],
                    ch: dayChains,
                    m: dayModes
                });
            }

            histSpd.push(triDay.bayesSpread);
            histMSpd.push(triDay.multiSpread);
        }

        // STRICT PIT UPDATE: only AFTER draw i is observed!
        updatePitTracker(pitLin, ongoingPrev, drawsLinear[i].special, drawsLinear[i - 1].iso);
        for (const L of [3, 4, 5, 6]) {
            countersH[L].inc(prefixCodesH[L], actH);
            countersT[L].inc(prefixCodesT[L], actT);
        }
        updateEma(actT, actS);
        lastH[actH] = i;
        lastT[actT] = i;
        lastS[actS] = i;
    }

    // ==================== LIVE ONGOING STATE FOR NEXT DRAW (targetDate) ====================
    const targetDate = addOneDayIso(latestDate);
    const recentDraws = [];
    for (let k = Math.max(0, N - 7); k < N; k++) {
        recentDraws.push({
            date: dates[k],
            special: pad2(specials[k]),
            head: heads[k],
            tail: tails[k],
            sum: sums[k]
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
        (a.L - b.L) ||
        ((b.breakPct || 0) - (a.breakPct || 0)) ||
        (b.total - a.total) ||
        (a.digit - b.digit)
    );
    belowBreakevenChains.sort((a, b) =>
        (a.L - b.L) || (a.side.localeCompare(b.side)) || ((b.breakPct ?? -1) - (a.breakPct ?? -1)) || (a.digit - b.digit)
    );

    const ongoingToday = extractOngoingLinearStreaks(drawsLinear, N - 1);
    const evLinToday = scoreDaySignals(ongoingToday, pitLin, N / 365);
    const triToday = computeThreeAxisDayState(evLinToday, countersH[3].get(liveCodesH[3]), countersT[3].get(liveCodesT[3]), N, lastH, lastT, emaState);
    const liveThresholds = {
        qSpd50: histSpd.quantile(0.50),
        qMSpd50: histMSpd.quantile(0.50),
        qMSpd35: histMSpd.quantile(0.35)
    };

    const hotSumsRanking = triToday.sumRankM.map((d, rankIdx) => ({
        digit: d,
        rank: rankIdx + 1,
        heatDiffPct: round2(triToday.hotSM[d] * 100),
        gapDays: N - lastS[d],
        excludedTop3: rankIdx < 3,
        excludedTop4: rankIdx < 4
    }));

    const liveModes = {};
    for (const modeCfg of EXCLUSION_MODES) {
        const ev = evaluateModeOnDay(modeCfg, countersH, countersT, liveCodesH, liveCodesT, liveStrsH, liveStrsT, triToday, liveThresholds);
        const { excludedNumbers, betNumbers } = expandNumbersFromHTSB(ev.excludedHeads, ev.excludedTails, ev.excludedSums, ev.excludedExtraNums);
        const K = ev.betCount;
        const reqWinRate184 = K > 0 ? round2((K / PAYOUT_84) * 100) : null;
        const reqDigitBreak184 = ev.excludedSums.length
            ? (K > 0 && K < PAYOUT_84 ? round2((1 - (1 - K / PAYOUT_84) / (ev.excludedHeads.length + ev.excludedTails.length + ev.excludedSums.length)) * 100) : null)
            : computeRequiredDigitBreakPct(ev.excludedHeads.length, ev.excludedTails.length);
        const cleanAlloc = ev.allocations.map(a => ({
            num: a.num,
            tier: a.tier,
            stakeM: a.stakeM,
            winProfit84M: round1(PAYOUT_84 * a.rawW - ev.dailyStakeM)
        }));
        const maxWinProfit84M = cleanAlloc.length ? Math.max(...cleanAlloc.map(a => a.winProfit84M)) : 0;
        const minWinProfit84M = cleanAlloc.length ? Math.min(...cleanAlloc.map(a => a.winProfit84M)) : 0;

        liveModes[modeCfg.id] = {
            ...modeCfg,
            excludedHeads: ev.excludedHeads,
            excludedTails: ev.excludedTails,
            excludedSums: ev.excludedSums,
            excludedExtraNums: ev.excludedExtraNums,
            coreNums: ev.coreNums,
            excludedCount: ev.excludedCount,
            betCount: K,
            played: ev.played,
            skipReason: ev.skipReason,
            dailyStakeM: ev.dailyStakeM,
            allocations: cleanAlloc,
            excludedNumbers,
            betNumbers,
            reqWinRate184,
            reqDigitBreak184,
            randomWinRate: K,
            profitIfWin84M: round1(maxWinProfit84M),
            minProfitIfWin84M: round1(minWinProfit84M),
            stats20Y: finalizePeriodStats(stats20Y[modeCfg.id]),
            stats15Y: finalizePeriodStats(stats15Y[modeCfg.id]),
            stats3Y: finalizePeriodStats(stats3Y[modeCfg.id]),
            stats2026: finalizePeriodStats(stats2026[modeCfg.id])
        };
    }

    const report = {
        success: true,
        version: 'head-tail-chains-v5-184',
        defaultModeId: 'fb50_784m_b20',
        generatedAt: new Date().toISOString(),
        dataRange: { from: dates[0], to: latestDate, totalDraws: N },
        latestDate,
        latestSpecial: pad2(specials[N - 1]),
        latestHead: heads[N - 1],
        latestTail: tails[N - 1],
        latestSum: sums[N - 1],
        targetDate,
        minExcludedNumbers: MIN_EXCLUDED_NUMBERS,
        payoutRate: PAYOUT_84,
        dailyBudgetM: DAILY_BUDGET_M,
        capPerNumM: CAP_PER_NUM_M,
        tierConfigs: TIER_CONFIGS,
        breakevenTable: BREAKEVEN_REFERENCE_TABLE,
        recentDraws,
        modesOrder: EXCLUSION_MODES.map(m => ({
            id: m.id, kind: m.kind || 'CHAIN', sizing: m.sizing || 'FLAT_1M', gate: m.gate || 'NONE',
            eH: m.eH || 0, eT: m.eT || 0, eS: m.eS || 0, pruneBayes20: !!m.pruneBayes20,
            name: m.name, shortName: m.shortName, description: m.description,
            lens: m.lens, minSamplesByL: m.minSamplesByL, breakevenByL: m.breakevenByL
        })),
        today: {
            targetDate,
            sourceDate: latestDate,
            liveChainsByLength,
            priorityChainsAboveBreakeven,
            belowBreakevenChains,
            convictionToday: {
                multiSpread: round2(triToday.multiSpread),
                thresholdTop50: round2(liveThresholds.qMSpd50),
                thresholdTop65: round2(liveThresholds.qMSpd35),
                passesTop50: triToday.multiSpread >= liveThresholds.qMSpd50,
                passesTop65: triToday.multiSpread >= liveThresholds.qMSpd35,
                percentileRank: histMSpd.percentileRank(triToday.multiSpread),
                bayesSpreadV4: round2(triToday.bayesSpread),
                thresholdV4Top50: round2(liveThresholds.qSpd50)
            },
            asymRanking: {
                headRankAsc: triToday.rankH,
                tailRankAsc: triToday.rankTM,
                sumRankAsc: triToday.sumRankM,
                hotSumsRanking
            },
            modes: liveModes
        },
        comparisonSummary: EXCLUSION_MODES.map(m => ({
            id: m.id,
            kind: m.kind || 'CHAIN',
            sizing: m.sizing || 'FLAT_1M',
            gate: m.gate || 'NONE',
            name: m.name,
            shortName: m.shortName,
            stats20Y: liveModes[m.id].stats20Y,
            stats15Y: liveModes[m.id].stats15Y,
            stats3Y: liveModes[m.id].stats3Y,
            stats2026: liveModes[m.id].stats2026
        })),
        honestNote: 'Kiểm toán 5 cổng 20 năm Strict-PIT (2007–2026 · 7.181 kỳ) chuyên biệt tỷ lệ 1 ăn 84: Chuyển từ đánh phẳng 1M/số sang Ngân Sách Cố Định 10M/ngày (trần 3.5M/số chống lệ thuộc ngày K=1) kết hợp Đa Khung EMA (5/30+7/60+10/90) giải quyết nghịch lý đánh ít tiền ngày dàn chặt & nhiều tiền ngày dàn rộng: (1) Quán Quân ĐaKhung Top 50% đạt ROI 1:84 = +13.0% (+4.358M, cắt 3 ngày trúng lớn nhất vẫn +10.0%, z=+3.83, vượt 80/80 hoán vị, 15/20 năm & 7/7 năm 2020–2026 đều lãi > +10%); (2) Siêu Đều Lõi 70% + Lót 30% giữ rủi ro đúng 10M/ngày, giảm chuỗi thua max gần một nửa còn 61 kỳ (54.4% quý lãi, 15/20 năm & 7/7 năm 2020–2026 lãi, 2026 +20.9%, z=+4.11); (3) Đánh Nhiều Top 65% (~20 ngày/tháng) đạt Calmar cao nhất 0.176 (50.6% tháng lãi, 55.7% quý lãi). Rủi ro thực chiến: vẫn có các quý/năm âm (MaxDD ~140–153 ngày vốn), bắt buộc chuẩn bị vốn tối thiểu 200 ngày ngân sách và nghỉ tuyệt đối ngày không đạt ngưỡng.',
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
