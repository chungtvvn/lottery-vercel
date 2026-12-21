/**
 * PURE HEAD / TAIL EXCLUSION PRO V3, HIGH-K ANTI-ALPHA & ORDERED CHAIN A/A'/B/C SERVICE (v11)
 * --------------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) trên 20 năm (2007–2026 · 7.185+ kỳ) · Duy nhất 1 ăn 84.
 *
 * Người dùng chọn ngưỡng nghỉ: > 75 con (mặc định) hoặc ≥ 84 con (đánh tối đa 83 con).
 *
 * 14 PHƯƠNG ÁN GỐC × 4 BIẾN THỂ (A · A' · B ≤50s · C ≥50s) = 56 CHẾ ĐỘ ĐẦY ĐỦ:
 *   1. 5 Phương Án Nghiên Cứu Mới "K-Lớn · Tỷ Lệ Trúng Thấp Nhất" (ANTI_HIGH_K):
 *      - anti_ht_94b_t50     : Nghịch Đảo Đ–T 94s (7Đ+8T+B20 · Top 50%) — z_A = -3.00 → A'/B = 5.6s (+1.2% ROI, 80/80 HV)
 *      - anti_ht_96b_t50     : Nghịch Đảo Đ–T 96s (8Đ+8T+B20 · Top 50%) — z_A = -2.60 → A'/B = 3.7s (+2.4% ROI, 79/80 HV)
 *      - anti_head_80_t25    : Nghịch Đảo Chỉ Đầu 80s (8Đ yếu · Top 25%) — Lift -2.01% sâu nhất, z_A = -2.16 → A'/B = 20s
 *      - anti_ht_75_t50      : Nghịch Đảo Đ–T 75s (5Đ+5T · Top 50%) — K_A = 75s chơi được cả A dưới trần ≤75, z_A = -1.83
 *      - anti_hotT_coldH_var : Đuổi Đít Nóng 4N ∪ Đầu Gan ≥7N (100% kỳ · K biến thiên ~69s) — cả 4 PA A/A'/B/C khác biệt
 *   2. 4 Dạng Chuỗi Theo Thứ Tự (CHAIN 3–6N): all_3456, l3_l4, l3_only, l4_only
 *   3. 5 Chế Độ Thuần Đầu–Đít Pro V3 (PRO_V3): ht_v3_88b_50_fb, ht_v3_78b_50_fb, ht_v3_89_25, head_v3_9_25, tail_v3_3_all
 *
 * Quy tắc 4 biến thể cho MỌI phương án gốc:
 *   - A  (Gốc)  : Đánh Bet_A, loại Excl_A
 *   - A' (Đảo)  : Đổi toàn bộ số loại trừ của A thành số đánh và ngược lại
 *   - B  (≤50s) : Chỉ đảo những ngày A có K_A >= 50 sang loại (thành ≤50s đánh); nếu K_A < 50 vẫn giữ nguyên
 *   - C  (≥50s) : Ngược lại hoàn toàn của B (đổi số đánh của B thành loại và ngược lại → luôn ≥50s đánh)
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
const CAP_OPTIONS = Object.freeze([
    { key: '75', maxExcl: 76, label: '> 75 con' },
    { key: '83', maxExcl: 84, label: '≥ 84 con' }
]);
const DEFAULT_CAP_KEY = '75';
const MIN_EXCLUDED_NUMBERS = 25;
const PAYOUT_84 = 84;
const DAILY_BUDGET_M = 10.0;
const CAP_PER_NUM_M = 3.5;

const TIER_CONFIGS = Object.freeze({
    3: { L: 3, prefixLen: 2, label: 'Chuỗi 3 ngày (2 ngày → ngày 3)', shortLabel: '3 ngày', breakevenPct: 96.0, minSamples: 20 },
    4: { L: 4, prefixLen: 3, label: 'Chuỗi 4 ngày (3 ngày → ngày 4)', shortLabel: '4 ngày', breakevenPct: 92.0, minSamples: 5 },
    5: { L: 5, prefixLen: 4, label: 'Chuỗi 5 ngày (4 ngày → ngày 5)', shortLabel: '5 ngày', breakevenPct: 91.0, minSamples: 2 },
    6: { L: 6, prefixLen: 5, label: 'Chuỗi 6 ngày (5 ngày → ngày 6)', shortLabel: '6 ngày', breakevenPct: 90.5, minSamples: 2 }
});

const VARIANT_META = Object.freeze([
    { code: 'A',     suffix: '',      badge: 'A · Gốc',   desc: 'Đánh dàn gốc A (nghỉ khi vượt ngưỡng số con).' },
    { code: 'A_INV', suffix: '_ainv', badge: "A' · Đảo",  desc: 'Đổi toàn bộ số loại trừ của A thành số đánh và ngược lại.' },
    { code: 'B',     suffix: '_b',    badge: 'B · ≤50s',  desc: 'Chỉ đảo những ngày A có ≥ 50 số đánh sang loại (lấy ≤ 50s đánh); nếu < 50s giữ nguyên.' },
    { code: 'C',     suffix: '_c',    badge: 'C · ≥50s',  desc: 'Ngược lại của B: đổi toàn bộ số đánh của B thành loại và phần còn lại thành số đánh (≥ 50s).' }
]);

// 1. NHÓM NGHIÊN CỨU MỚI: K-LỚN · TỶ LỆ TRÚNG THẤP NHẤT (ANTI_HIGH_K)
const ANTI_BASE_SPECS = Object.freeze([
    {
        baseId: 'anti_ht_94b_t50',
        group: 'ANTI_HIGH_K',
        axisGroup: 'K-LỚN · TRÚNG THẤP NHẤT',
        baseName: '🥇 Nghịch Đảo Đ–T 94s (7Đ+8T+B20 · T50)',
        shortBase: '🥇 Đ–T 94s (T50)',
        baseDesc: 'A đánh ~94.4s yếu nhất (7Đ yếu ∪ 8T nóng ∪ B20, Top 50% Biên Đ–T) — 20Y trúng chỉ 93.25% (-1.15%, z=-3.00, 80/80 HV) → A\'/B đảo về 5.6s đạt ROI 1:84 = +1.2% (13/20 năm lãi).',
        antiType: 'HT_UNION', eH: 7, eT: 8, pruneBayes20: true, gate: 'HT50',
        baseInverted: true, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        baseId: 'anti_ht_96b_t50',
        group: 'ANTI_HIGH_K',
        axisGroup: 'K-LỚN · TRÚNG THẤP NHẤT',
        baseName: '🥈 Nghịch Đảo Đ–T 96s (8Đ+8T+B20 · T50)',
        shortBase: '🥈 Đ–T 96s (T50)',
        baseDesc: 'A đánh ~96.3s yếu nhất (8Đ yếu ∪ 8T nóng ∪ B20, Top 50% Biên Đ–T) — 20Y trúng chỉ 95.43% (-0.82%, z=-2.60, 79/80 HV) → A\'/B đảo về 3.7s đạt ROI 1:84 = +2.4% phẳng.',
        antiType: 'HT_UNION', eH: 8, eT: 8, pruneBayes20: true, gate: 'HT50',
        baseInverted: true, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        baseId: 'anti_head_80_t25',
        group: 'ANTI_HIGH_K',
        axisGroup: 'K-LỚN · TRÚNG THẤP NHẤT',
        baseName: '🥉 Nghịch Đảo Chỉ Đầu 80s (8Đ yếu · T25)',
        shortBase: '🥉 Đầu 80s (T25)',
        baseDesc: 'A đánh 80s thuộc 8 Đầu yếu nhất (Top 25% Biên Đầu) — độ lệch trúng âm sâu nhất (-2.01%: chỉ 77.99% vs 80%, z=-2.16, Disc -1.7 / Hold -1.3) → A\'/B đảo về 20s đạt 22.01%.',
        antiType: 'HEAD_UNION', eH: 8, eT: 0, pruneBayes20: false, gate: 'H25',
        baseInverted: true, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        baseId: 'anti_ht_75_t50',
        group: 'ANTI_HIGH_K',
        axisGroup: 'K-LỚN · TRÚNG THẤP NHẤT',
        baseName: '⚡ Nghịch Đảo Đ–T 75s (5Đ+5T · T50)',
        shortBase: '⚡ Đ–T 75s (T50)',
        baseDesc: 'A đánh đúng 75s (5Đ yếu ∪ 5T nóng, Top 50%) — CHƠI ĐƯỢC CẢ A dưới ngưỡng ≤75s, 20Y trúng chỉ 73.68% (-1.32%, z=-1.83, Disc -1.4 / Hold -1.2) → A\'/B đảo về 25s đạt 26.32%.',
        antiType: 'HT_UNION', eH: 5, eT: 5, pruneBayes20: false, gate: 'HT50',
        baseInverted: true, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        baseId: 'anti_hotT_coldH_var',
        group: 'ANTI_HIGH_K',
        axisGroup: 'K-LỚN · TRÚNG THẤP NHẤT',
        baseName: '🌊 Đuổi Đít Nóng 4N ∪ Đầu Gan ≥7N (100% Kỳ)',
        shortBase: '🌊 Nóng4N∪Gan7N',
        baseDesc: 'Chạy 100% kỳ quay không lọc ngày: A đuổi các Đít vừa nổ trong 4 ngày ∪ Đầu gan ≥7 ngày (K biến thiên ~69s, 36–88s nên cả 4 PA A/A\'/B/C đều khác biệt; trúng 68.61% vs 69.4%, z=-1.45).',
        antiType: 'HOT_T_COLD_H', eH: 0, eT: 0, pruneBayes20: false, gate: 'NONE',
        baseInverted: true, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    }
]);

// 2. NHÓM CHUỖI THEO THỨ TỰ (3–6N)
const CHAIN_BASE_SPECS = Object.freeze([
    {
        baseId: 'all_3456',
        group: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        baseName: 'Chuỗi Gộp 3–6N',
        shortBase: 'Chuỗi Gộp 3–6N',
        baseDesc: 'Gộp toàn bộ Đầu/Đít đạt ngưỡng gãy từ chuỗi 3N (≥96%, m≥20), 4N (≥92%, m≥5), 5N (≥91%, m≥2) và 6N (≥90.5%, m≥2).',
        baseInverted: false, baseSizing: 'FLAT_1M', gate: 'NONE',
        lens: [3, 4, 5, 6],
        minSamplesByL: { 3: 20, 4: 5, 5: 2, 6: 2 },
        breakevenByL: { 3: 96.0, 4: 92.0, 5: 91.0, 6: 90.5 }
    },
    {
        baseId: 'l3_l4',
        group: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        baseName: 'Chuỗi 3 + 4N',
        shortBase: 'Chuỗi 3 + 4N',
        baseDesc: 'Dùng chuỗi 3 ngày (≥96%, m≥20) và 4 ngày (≥92%, m≥5).',
        baseInverted: false, baseSizing: 'FLAT_1M', gate: 'NONE',
        lens: [3, 4],
        minSamplesByL: { 3: 20, 4: 5 },
        breakevenByL: { 3: 96.0, 4: 92.0 }
    },
    {
        baseId: 'l3_only',
        group: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        baseName: 'Chỉ 3N (≥96%)',
        shortBase: 'Chỉ 3N (≥96%)',
        baseDesc: 'Chỉ dùng 2 ngày gần nhất (a → b) dự đoán chữ số thứ 3 có tỷ lệ gãy ≥ 96% (m≥20).',
        baseInverted: false, baseSizing: 'FLAT_1M', gate: 'NONE',
        lens: [3],
        minSamplesByL: { 3: 20 },
        breakevenByL: { 3: 96.0 }
    },
    {
        baseId: 'l4_only',
        group: 'CHAIN',
        axisGroup: 'CHUỖI THEO THỨ TỰ (3–6N)',
        baseName: 'Chỉ 4N (≥92%)',
        shortBase: 'Chỉ 4N (≥92%)',
        baseDesc: 'Chỉ dùng 3 ngày gần nhất (a → b → c) với ngưỡng gãy ≥ 92% (m≥5).',
        baseInverted: false, baseSizing: 'FLAT_1M', gate: 'NONE',
        lens: [4],
        minSamplesByL: { 4: 5 },
        breakevenByL: { 4: 92.0 }
    }
]);

// 3. NHÓM THUẦN ĐẦU–ĐÍT PRO V3 (5 CHẾ ĐỘ GỐC + ĐỦ A' / B / C)
const PRO_BASE_SPECS = Object.freeze([
    {
        baseId: 'ht_v3_88b_50_fb',
        group: 'PRO_V3',
        proKind: 'PURE_HT_V3',
        axisGroup: 'GỘP THUẦN ĐẦU–ĐÍT',
        baseName: '👑 Thuần Đ–T 8Đ+8T+B20 (10M)',
        shortBase: '👑 Đ–T 8Đ+8T (10M)',
        baseDesc: 'Ghép bất đối xứng Pro V3 cắt 8 Đầu + 8 Đít + Bayes 20 (~3.7s), chia 10M/ngày (trần 3.5M/số) vào Top 50% Biên Đ–T. 20Y: ROI +4.6%, z=+2.86, 79/80 HV.',
        eH: 8, eT: 8, pruneBayes20: true, gate: 'HT50',
        baseInverted: false, baseSizing: 'FIXED_BUDGET', budgetM: DAILY_BUDGET_M, capPerNumM: CAP_PER_NUM_M,
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        baseId: 'ht_v3_78b_50_fb',
        group: 'PRO_V3',
        proKind: 'PURE_HT_V3',
        axisGroup: 'GỘP THUẦN ĐẦU–ĐÍT',
        baseName: '🏆 Thuần Đ–T Đều 7Đ+8T+B20 (10M)',
        shortBase: '🏆 Đ–T Đều 7Đ+8T',
        baseDesc: 'Cắt 7 Đầu + 8 Đít + Bayes 20 (~5.6s), chia 10M/ngày vào Top 50% Biên Đ–T. 20Y: trúng 6.75% vs 5.60% (z=+3.21, 79/80 HV), ROI +2.8%, 14/20 năm lãi.',
        eH: 7, eT: 8, pruneBayes20: true, gate: 'HT50',
        baseInverted: false, baseSizing: 'FIXED_BUDGET', budgetM: DAILY_BUDGET_M, capPerNumM: CAP_PER_NUM_M,
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        baseId: 'ht_v3_89_25',
        group: 'PRO_V3',
        proKind: 'PURE_HT_V3',
        axisGroup: 'GỘP THUẦN ĐẦU–ĐÍT',
        baseName: '⚡ Thuần 2 Số 8Đ+9T (Top 25%)',
        shortBase: '⚡ Thuần 2 Số (T25)',
        baseDesc: 'Cắt thuần 8 Đầu + 9 Đít (còn đúng 2 số, 0% Tổng, 0% Bayes20) vào Top 25% Biên Đ–T. 20Y: ROI +8.5% (Holdout +18% / 2026 +45%).',
        eH: 8, eT: 9, pruneBayes20: false, gate: 'HT25',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.2, 4: 90.2 }
    },
    {
        baseId: 'head_v3_9_25',
        group: 'PRO_V3',
        proKind: 'HEAD_ONLY_V3',
        axisGroup: 'CHỈ RIÊNG ĐẦU',
        baseName: '🔵 Chỉ Đầu -9Đ (10s · Top 25%)',
        shortBase: '🔵 Chỉ Đầu 10s (T25)',
        baseDesc: 'Độc lập chỉ loại 9 Đầu yếu nhất, giữ 1 Đầu mạnh (10s) vào Top 25% Biên Đầu. 20Y: 11.7% vs 10.0% (z=+2.41), Holdout +2%, 2026 +24%.',
        eH: 9, eT: 0, pruneBayes20: false, gate: 'H25',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        baseId: 'tail_v3_3_all',
        group: 'PRO_V3',
        proKind: 'TAIL_ONLY_V3',
        axisGroup: 'CHỈ RIÊNG ĐÍT',
        baseName: '🟣 Chỉ Đít -3T Nóng (70s · 100%)',
        shortBase: '🟣 Chỉ Đít 70s',
        baseDesc: 'Độc lập chỉ loại 3 Đít nóng EMA + bùng nổ 4N (giữ 70s, 100% kỳ). 20Y: 71.15% vs 70.0% (z=+2.12). PA B/A\' đảo sang 30s Đít nóng để đối chứng.',
        eH: 0, eT: 3, pruneBayes20: false, gate: 'NONE',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        baseId: 'head_v3_3_all',
        group: 'PRO_V3',
        proKind: 'HEAD_ONLY_V3',
        axisGroup: 'CHỈ RIÊNG ĐẦU',
        baseName: '🔵 Chỉ Đầu -3Đ (70s · 100% kỳ)',
        shortBase: '🔵 Chỉ Đầu 70s',
        baseDesc: 'Độc lập chỉ loại 3 Đầu yếu nhất theo xếp hạng Pro V3 (30 số loại trừ, giữ 70s, chơi 100% kỳ). Điểm hòa vốn 1:84 = 70/84 = 83,33% (dàn loại 30s phải gãy ≥ 83,33%, ngẫu nhiên 70%). PA A\'/B đảo sang 30s Đầu yếu để đối chứng.',
        eH: 3, eT: 0, pruneBayes20: false, gate: 'NONE',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    }
]);

// 4. NHÓM LINEAR KEEP TỪ MA TRẬN ĐỀ A / A' / B / C (64s, 70s & GỘP 67s)
const LINEAR_BASE_SPECS = Object.freeze([
    {
        baseId: 'lin_keep64',
        group: 'LINEAR_KEEP',
        linearKind: 'KEEP64',
        axisGroup: 'LINEAR PIT · KEEP 64/70',
        baseName: '📐 Linear Keep 64s (A\'/B=36s)',
        shortBase: '📐 Linear Keep 64s',
        baseDesc: 'Lấy từ Ma Trận Đề A/A\'/B/C: Giữ 64 số an toàn nhất theo Linear Bayesian Log-Survival v2 (PA A/C đánh 64s, PA A\'/B đảo đánh 36s loại trừ).',
        eH: 0, eT: 0, pruneBayes20: false, gate: 'NONE',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        baseId: 'lin_keep70',
        group: 'LINEAR_KEEP',
        linearKind: 'KEEP70',
        axisGroup: 'LINEAR PIT · KEEP 64/70',
        baseName: '📐 Linear Keep 70s (A\'/B=30s)',
        shortBase: '📐 Linear Keep 70s',
        baseDesc: 'Lấy từ Ma Trận Đề A/A\'/B/C: Giữ 70 số an toàn nhất theo Linear Bayesian Log-Survival v2 (PA A/C đánh 70s, PA A\'/B đảo đánh 30s loại trừ).',
        eH: 0, eT: 0, pruneBayes20: false, gate: 'NONE',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    },
    {
        baseId: 'lin_keep64_70_merge',
        group: 'LINEAR_KEEP',
        linearKind: 'KEEP67_MERGE',
        axisGroup: 'LINEAR PIT · KEEP 64/70',
        baseName: '🔀 Gộp Keep 64s + 70s → 67s (A\'/B=33s)',
        shortBase: '🔀 Gộp Keep 64+70 (67s)',
        baseDesc: 'Phương án gộp giữa Linear Keep 64s và Linear Keep 70s (vì Keep 64s ⊂ Keep 70s trên cùng bảng xếp hạng Linear Bayesian, hợp = 70s và giao = 64s, nên gộp cân bằng lấy ngưỡng trung bình 67 số: PA A/C đánh 67s, PA A\'/B đảo đánh 33s loại trừ).',
        eH: 0, eT: 0, pruneBayes20: false, gate: 'NONE',
        baseInverted: false, baseSizing: 'FLAT_1M',
        lens: [3, 4], minSamplesByL: { 3: 1, 4: 1 }, breakevenByL: { 3: 90.5, 4: 90.5 }
    }
]);

const ALL_BASE_SPECS = Object.freeze([...ANTI_BASE_SPECS, ...CHAIN_BASE_SPECS, ...PRO_BASE_SPECS, ...LINEAR_BASE_SPECS]);

function buildAllModes() {
    const out = [];
    for (const sp of ALL_BASE_SPECS) {
        for (const vm of VARIANT_META) {
            const vShort = vm.code === 'A_INV' ? "A'" : vm.code;
            const sizing = (sp.baseSizing === 'FIXED_BUDGET' && (vm.code === 'A' || vm.code === 'B'))
                ? 'FIXED_BUDGET' : 'FLAT_1M';
            out.push({
                id: `${sp.baseId}${vm.suffix}`,
                baseId: sp.baseId,
                baseName: sp.baseName,
                shortBase: sp.shortBase,
                group: sp.group,
                kind: sp.group === 'PRO_V3' ? sp.proKind : sp.group,
                axisGroup: sp.axisGroup,
                variant: vm.code,
                variantBadge: vm.badge,
                baseInverted: !!sp.baseInverted,
                baseSizing: sp.baseSizing,
                sizing,
                budgetM: sp.budgetM || DAILY_BUDGET_M,
                capPerNumM: sp.capPerNumM || CAP_PER_NUM_M,
                gate: sp.gate || 'NONE',
                eH: sp.eH || 0,
                eT: sp.eT || 0,
                pruneBayes20: !!sp.pruneBayes20,
                name: `${sp.baseName} · PA ${vm.badge}`,
                shortName: `${sp.shortBase} [${vShort}]`,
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

const EXCLUSION_MODES = Object.freeze(buildAllModes());

const BREAKEVEN_REFERENCE_TABLE = Object.freeze([
    { label: 'Nghịch Đảo Đ–T 94s → PA B/A\' (~5.6s)', eH: 7, eT: 8, excluded: 94, remaining: 6, reqWinPct: 6.67, reqDigitBreakPct: 90.30 },
    { label: 'Nghịch Đảo Chỉ Đầu 80s → PA B/A\' (20s)', eH: 8, eT: 0, excluded: 80, remaining: 20, reqWinPct: 23.81, reqDigitBreakPct: 91.50 },
    { label: 'Dàn B (≤50s) Chuỗi Gộp TB ~27s', eH: 0, eT: 0, excluded: 73, remaining: 27, reqWinPct: 32.14, reqDigitBreakPct: 92.00 },
    { label: 'Dàn C (≥50s) Chuỗi Gộp TB ~63s', eH: 0, eT: 0, excluded: 37, remaining: 63, reqWinPct: 75.00, reqDigitBreakPct: 95.00 },
    { label: 'Ngưỡng trần vào lệnh tối đa (75s)', eH: 0, eT: 0, excluded: 25, remaining: 75, reqWinPct: 89.29, reqDigitBreakPct: 97.00 },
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
    const keep64 = Array.isArray(evLin?.keep64) ? evLin.keep64.map(pad2) : [];
    const keep70 = Array.isArray(evLin?.keep70) ? evLin.keep70.map(pad2) : [];
    const k64Set = new Set(keep64);
    const keep67 = [...keep64, ...keep70.filter(x => !k64Set.has(x)).slice(0, 3)];
    return { scH, scT, pureT, gapH, gapT, hotHM, hotTM, burst4: Int32Array.from(burst4T), rankH, rankT, rankPureT, b20Set, hMargin, tMargin, top3HotT, htMargin, keep64, keep70, keep67 };
}

function buildAllocations(useFixedBudget, budgetM, capPerNumM, keptNums) {
    if (!keptNums.length) return [];
    if (useFixedBudget) {
        const w = Math.min(capPerNumM || CAP_PER_NUM_M, (budgetM || DAILY_BUDGET_M) / keptNums.length);
        return keptNums.map(num => ({ num, stakeM: round2(w), rawW: w }));
    }
    return keptNums.map(num => ({ num, stakeM: 1.0, rawW: 1.0 }));
}

function skipForCap(K, gateSkip, maxExcl) {
    if (K <= 0) return 'ZERO_BET';
    if (K >= maxExcl) return 'OVER_CAP';
    return gateSkip || null;
}

function createPeriodStats() {
    return {
        totalDays: 0, playedDays: 0, skippedGt75: 0, skippedZero: 0, skippedGate: 0,
        wins: 0, losses: 0, expWinsSum: 0, expVarSum: 0,
        // Unskipped raw stats (non-gated days, 0 < K < 100) so high-K base A shows exact WR & z even when skipped by cap!
        rawDays: 0, rawWins: 0, rawKSum: 0, rawExpSum: 0, rawVarSum: 0,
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

function recordPeriodStats(st, dStr, K, E, isWin, skipReason, gateSkip, allocations, actStr, eHCount, eTCount, headPass, tailPass) {
    st.totalDays++;
    if (!gateSkip && K > 0 && K < 100) {
        const rp = K / 100;
        st.rawDays++; st.rawKSum += K; if (isWin) st.rawWins++;
        st.rawExpSum += rp; st.rawVarSum += rp * (1 - rp);
    }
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

    const prevL = st.curType === 'L' ? Math.min(7, st.curLen) : 0;
    st.afterLoss[prevL].n++; st.afterLoss[prevL].kSum += K;
    if (isWin) st.afterLoss[prevL].w++;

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

function finalizePeriodStats(st, includeDetailedStreaks = true) {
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

    const rawK = st.rawDays ? st.rawKSum / st.rawDays : 0;
    const rawWR = st.rawDays ? (st.rawWins / st.rawDays) * 100 : 0;
    const rawZ = st.rawVarSum > 0 ? (st.rawWins - st.rawExpSum) / Math.sqrt(st.rawVarSum) : 0;

    const baseOut = {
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
        avgExcl: played ? round1(st.exclSum / played) : 0,
        avgPlayNums: played ? round1(st.betNumsSum / played) : 0,
        avgDailyStakeM: played ? round2(st.stakeSumM / played) : 0,
        totalStakeM: Math.round(st.stakeSumM),
        profit84M: Math.round(profit84M),
        roi84: round2(roi84),
        maxDD84M: Math.round(st.maxDD84),
        maxWinStreak: st.maxW, maxLossStreak: st.maxL
    };

    if (!includeDetailedStreaks) return baseOut;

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
        ...baseOut,
        raw20Y: {
            days: st.rawDays, wins: st.rawWins, losses: st.rawDays - st.rawWins,
            avgK: round1(rawK), winRate: round2(rawWR), liftPct: round2(rawWR - rawK), zScore: round2(rawZ)
        },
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

function evaluateBaseSpec(spec, countersH, countersT, prefixCodesH, prefixCodesT, htState, thresholds) {
    let htHeads = [], htTails = [], htExtraNums = [], gateSkip = null;

    if (spec.group === 'LINEAR_KEEP') {
        const keepList = spec.linearKind === 'KEEP64' ? htState.keep64 : (spec.linearKind === 'KEEP70' ? htState.keep70 : htState.keep67);
        const keepSet = new Set(keepList);
        const unionNums = [], compNums = [];
        for (let n = 0; n < 100; n++) {
            const str = pad2(n);
            if (keepSet.has(str)) compNums.push(str);
            else { htExtraNums.push(str); unionNums.push(str); }
        }
        return {
            htHeads: [], htTails: [], htExtraNums,
            betNumbersA: compNums, excludedNumbersA: unionNums,
            gateSkip: null,
            baseInverted: false,
            baseSizing: spec.baseSizing,
            budgetM: spec.budgetM || DAILY_BUDGET_M,
            capPerNumM: spec.capPerNumM || CAP_PER_NUM_M
        };
    } else if (spec.group === 'CHAIN') {
        const exclHSet = new Set(), exclTSet = new Set();
        for (const L of spec.lens) {
            const minN = spec.minSamplesByL[L], minBr = spec.breakevenByL[L];
            const bH = countersH[L].get(prefixCodesH[L]);
            if (bH && bH.tot >= minN) for (let d = 0; d < 10; d++) if ((1 - bH.cnt[d] / bH.tot) * 100 >= minBr - 1e-9) exclHSet.add(d);
            const bT = countersT[L].get(prefixCodesT[L]);
            if (bT && bT.tot >= minN) for (let d = 0; d < 10; d++) if ((1 - bT.cnt[d] / bT.tot) * 100 >= minBr - 1e-9) exclTSet.add(d);
        }
        htHeads = [...exclHSet].sort((a, b) => a - b);
        htTails = [...exclTSet].sort((a, b) => a - b);
    } else if (spec.group === 'ANTI_HIGH_K') {
        if (spec.antiType === 'HOT_T_COLD_H') {
            for (let d = 0; d < 10; d++) {
                if (htState.gapH[d] >= 7) htHeads.push(d);
                if (htState.burst4[d] >= 1) htTails.push(d);
            }
        } else if (spec.antiType === 'HEAD_UNION') {
            htHeads = htState.rankH.slice(0, spec.eH).sort((a, b) => a - b);
        } else {
            htHeads = htState.rankH.slice(0, spec.eH).sort((a, b) => a - b);
            htTails = htState.rankT.slice(0, spec.eT).sort((a, b) => a - b);
        }
    } else {
        // PRO_V3
        if (spec.proKind === 'HEAD_ONLY_V3') htHeads = htState.rankH.slice(0, spec.eH).sort((a, b) => a - b);
        else if (spec.proKind === 'TAIL_ONLY_V3') htTails = htState.rankPureT.slice(0, spec.eT).sort((a, b) => a - b);
        else {
            htHeads = htState.rankH.slice(0, spec.eH).sort((a, b) => a - b);
            htTails = htState.rankT.slice(0, spec.eT).sort((a, b) => a - b);
        }
    }

    if (spec.gate === 'HT50' && !(htState.htMargin >= thresholds.qHT50)) gateSkip = 'LOW_CONVICTION_50';
    else if (spec.gate === 'HT25' && !(htState.htMargin >= thresholds.qHT75)) gateSkip = 'LOW_CONVICTION_25';
    else if (spec.gate === 'H25' && !(htState.hMargin >= thresholds.qH75)) gateSkip = 'LOW_HEAD_MARGIN_25';

    const hSet = new Set(htHeads), tSet = new Set(htTails);
    const unionNums = [], compNums = [];
    for (let n = 0; n < 100; n++) {
        const str = pad2(n);
        if (hSet.has(Math.floor(n / 10)) || tSet.has(n % 10)) unionNums.push(str);
        else if (spec.pruneBayes20 && htState.b20Set.has(n)) { htExtraNums.push(str); unionNums.push(str); }
        else compNums.push(str);
    }

    // baseInverted = true (ANTI_HIGH_K): Base A bets unionNums (high K_A), excludes compNums.
    // baseInverted = false (CHAIN / PRO_V3): Base A bets compNums, excludes unionNums.
    const betNumbersA = spec.baseInverted ? unionNums : compNums;
    const excludedNumbersA = spec.baseInverted ? compNums : unionNums;
    return {
        htHeads, htTails, htExtraNums,
        betNumbersA, excludedNumbersA,
        gateSkip,
        baseInverted: !!spec.baseInverted,
        baseSizing: spec.baseSizing,
        budgetM: spec.budgetM || DAILY_BUDGET_M,
        capPerNumM: spec.capPerNumM || CAP_PER_NUM_M
    };
}

function deriveVariantFromBase(modeCfg, baseEval) {
    const kA = baseEval.betNumbersA.length;
    let flipA = false;
    if (modeCfg.variant === 'A_INV') flipA = true;
    else if (modeCfg.variant === 'B') flipA = kA >= 50; // B: chỉ đảo khi K_A >= 50 -> luôn <= 50s đánh
    else if (modeCfg.variant === 'C') flipA = kA < 50;  // C: ngược lại của B -> luôn >= 50s đánh

    const betNums = flipA ? baseEval.excludedNumbersA : baseEval.betNumbersA;
    const excludedNums = flipA ? baseEval.betNumbersA : baseEval.excludedNumbersA;
    const isUnionBet = baseEval.baseInverted ? !flipA : flipA;
    const useFixedBudget = baseEval.baseSizing === 'FIXED_BUDGET' && !flipA;
    const K = betNums.length, E = excludedNums.length;
    const skipReason = skipForCap(K, baseEval.gateSkip, MAX_BET_NUMBERS_EXCLUSIVE);
    const allocations = buildAllocations(useFixedBudget, baseEval.budgetM, baseEval.capPerNumM, betNums);
    const dailyStakeM = round2(allocations.reduce((acc, a) => acc + a.rawW, 0));

    return {
        excludedHeads: baseEval.htHeads,
        excludedTails: baseEval.htTails,
        excludedExtraNums: baseEval.htExtraNums,
        isInvertedToday: isUnionBet, // true means betNums = union(htHeads, htTails, htExtraNums)
        flippedFromA: flipA,
        betNums, excludedNums, allocations,
        dailyStakeM, excludedCount: E, betCount: K,
        gateSkip: baseEval.gateSkip,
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
    const sig = `head-tail-chains-v12-linear-keep:${N}:${latestDate}`;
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
        const s20 = {}, s3 = {}, s26 = {};
        for (const m of EXCLUSION_MODES) {
            s20[m.id] = createPeriodStats();
            s3[m.id] = createPeriodStats();
            s26[m.id] = createPeriodStats();
        }
        statsByCap[cap.key] = { s20, s3, s26 };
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
            const isLed = dStr >= '2024-01-01';
            const dayModes = isLed ? {} : null;

            const evLin = scoreDaySignals(ongoingPrev, pitLin, i / 365);
            const htDay = computePureHTDayState(evLin, countersH[3].get(prefixCodesH[3]), countersT[3].get(prefixCodesT[3]), countersH[4].get(prefixCodesH[4]), countersT[4].get(prefixCodesT[4]), i, lastH, lastT, burst4T, ema);
            const thresholds = { qH50: qHM.quantile(0.50), qH75: qHM.quantile(0.75), qHT50: qHTM.quantile(0.50), qHT75: qHTM.quantile(0.75) };

            const baseEvals = {};
            for (const sp of ALL_BASE_SPECS) {
                baseEvals[sp.baseId] = evaluateBaseSpec(sp, countersH, countersT, prefixCodesH, prefixCodesT, htDay, thresholds);
            }

            for (const modeCfg of EXCLUSION_MODES) {
                const ev = deriveVariantFromBase(modeCfg, baseEvals[modeCfg.baseId]);
                const compHeadPass = !ev.excludedHeads.includes(actH);
                const compTailPass = !ev.excludedTails.includes(actT);
                const headPass = ev.isInvertedToday ? !compHeadPass : compHeadPass;
                const tailPass = ev.isInvertedToday ? !compTailPass : compTailPass;
                const isWin = ev.betNums.includes(actStr);
                const eHCnt = ev.isInvertedToday ? (10 - ev.excludedHeads.length) : ev.excludedHeads.length;
                const eTCnt = ev.isInvertedToday ? (10 - ev.excludedTails.length) : ev.excludedTails.length;

                let ledgerSkip = null, ledgerRes = { stakeDay: 0, payDay: 0 };
                for (const cap of CAP_OPTIONS) {
                    const sk = skipForCap(ev.betCount, ev.gateSkip, cap.maxExcl);
                    const S = statsByCap[cap.key];
                    const dayRes = recordPeriodStats(S.s20[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.gateSkip, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (isLed) recordPeriodStats(S.s3[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.gateSkip, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (y === '2026') recordPeriodStats(S.s26[modeCfg.id], dStr, ev.betCount, ev.excludedCount, isWin, sk, ev.gateSkip, ev.allocations, actStr, eHCnt, eTCnt, headPass, tailPass);
                    if (cap.key === '83') { ledgerSkip = sk; ledgerRes = dayRes; }
                }

                // Compact ledger: store ONLY the 14 base A entries (minimal keys); client deterministically derives A, A', B, C for ALL 14 bases!
                if (dayModes && modeCfg.variant === 'A') {
                    const entry = {
                        h: ev.excludedHeads, t: ev.excludedTails,
                        k: ev.betCount, w: isWin ? 1 : 0,
                        hw: headPass ? 1 : 0, tw: tailPass ? 1 : 0
                    };
                    if (modeCfg.baseSizing === 'FIXED_BUDGET') {
                        entry.s = round2(ledgerRes.stakeDay);
                        entry.p84 = round1(ledgerRes.payDay - ledgerRes.stakeDay);
                    }
                    if (ev.gateSkip) entry.gs = ev.gateSkip;
                    if (ev.excludedExtraNums.length) entry.b = ev.excludedExtraNums;
                    dayModes[modeCfg.baseId] = entry;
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
    for (const sp of ALL_BASE_SPECS) liveBaseEvals[sp.baseId] = evaluateBaseSpec(sp, countersH, countersT, liveCodesH, liveCodesT, htToday, liveThresholds);

    const liveModes = {};
    const capVariants = {};
    for (const cap of CAP_OPTIONS) capVariants[cap.key] = {};
    for (const modeCfg of EXCLUSION_MODES) {
        const ev = deriveVariantFromBase(modeCfg, liveBaseEvals[modeCfg.baseId]);
        const K = ev.betCount;
        for (const cap of CAP_OPTIONS) {
            const S = statsByCap[cap.key];
            const sk = skipForCap(K, ev.gateSkip, cap.maxExcl);
            capVariants[cap.key][modeCfg.id] = {
                played: sk === null, skipReason: sk,
                stats20Y: finalizePeriodStats(S.s20[modeCfg.id], true),
                stats3Y: finalizePeriodStats(S.s3[modeCfg.id], false),
                stats2026: finalizePeriodStats(S.s26[modeCfg.id], false)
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
            flippedFromA: !!ev.flippedFromA,
            excludedExtraNums: ev.excludedExtraNums,
            excludedCount: ev.excludedCount, betCount: K,
            played: defV.played, skipReason: defV.skipReason, dailyStakeM: ev.dailyStakeM,
            allocations: cleanAlloc, excludedNumbers: ev.excludedNums, betNumbers: ev.betNums,
            reqWinRate184, reqDigitBreak184, randomWinRate: K,
            profitIfWin84M: round1(maxWinProfit84M),
            stats20Y: defV.stats20Y,
            stats3Y: defV.stats3Y,
            stats2026: defV.stats2026
        };
    }

    const mapBaseSpecOut = (sp) => ({
        baseId: sp.baseId, group: sp.group, axisGroup: sp.axisGroup,
        baseName: sp.baseName, shortBase: sp.shortBase, baseDesc: sp.baseDesc,
        baseInverted: !!sp.baseInverted, baseSizing: sp.baseSizing, gate: sp.gate || 'NONE'
    });

    const report = {
        success: true,
        version: 'head-tail-chains-v12-linear-keep',
        defaultModeId: 'anti_ht_94b_t50_b',
        capOptions: CAP_OPTIONS,
        defaultCapKey: DEFAULT_CAP_KEY,
        capVariants,
        generatedAt: new Date().toISOString(),
        dataRange: { from: dates[0], to: latestDate, totalDraws: N },
        latestDate, latestSpecial: pad2(specials[N - 1]), latestHead: heads[N - 1], latestTail: tails[N - 1],
        targetDate, minExcludedNumbers: MIN_EXCLUDED_NUMBERS, maxBetNumbersExclusive: MAX_BET_NUMBERS_EXCLUSIVE,
        payoutRate: PAYOUT_84, dailyBudgetM: DAILY_BUDGET_M, capPerNumM: CAP_PER_NUM_M,
        tierConfigs: TIER_CONFIGS,
        antiBaseSpecs: ANTI_BASE_SPECS.map(mapBaseSpecOut),
        chainBaseSpecs: CHAIN_BASE_SPECS.map(mapBaseSpecOut),
        proBaseSpecs: PRO_BASE_SPECS.map(mapBaseSpecOut),
        linearBaseSpecs: LINEAR_BASE_SPECS.map(mapBaseSpecOut),
        allBaseSpecs: ALL_BASE_SPECS.map(mapBaseSpecOut),
        breakevenTable: BREAKEVEN_REFERENCE_TABLE,
        recentDraws,
        modesOrder: EXCLUSION_MODES.map(m => ({
            id: m.id, baseId: m.baseId, baseName: m.baseName, shortBase: m.shortBase,
            group: m.group, kind: m.kind, axisGroup: m.axisGroup,
            variant: m.variant, variantBadge: m.variantBadge,
            baseInverted: m.baseInverted, baseSizing: m.baseSizing, sizing: m.sizing, gate: m.gate,
            eH: m.eH, eT: m.eT, pruneBayes20: m.pruneBayes20,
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
            id: m.id, baseId: m.baseId, baseName: m.baseName, shortBase: m.shortBase,
            group: m.group, kind: m.kind, axisGroup: m.axisGroup,
            variant: m.variant, variantBadge: m.variantBadge, sizing: m.sizing, gate: m.gate,
            name: m.name, shortName: m.shortName, tagline: m.tagline,
            stats20Y: liveModes[m.id].stats20Y,
            stats3Y: liveModes[m.id].stats3Y,
            stats2026: liveModes[m.id].stats2026
        })),
        honestNote: 'Kiểm toán 20 năm Strict-PIT (2007–2026 · 7.187+ kỳ · 1 ăn 84 · tùy chọn nghỉ >75 hoặc ≥84 con): (1) Trong nghiên cứu tìm phương án gốc A có số con đánh nhiều nhưng tỷ lệ trúng THẤP NHẤT, hai ứng viên mạnh nhất và vượt kiểm định hoán vị 80 lần là Nghịch Đảo Đ–T 94s (7Đ+8T+B20 · Top 50%: A đánh 94.4s nhưng chỉ trúng 93.25%, z=-3.00 → PA A\'/B đảo về 5.6s đạt +1.2% ROI phẳng / +2.8% 10M/N, 80/80 HV) và Nghịch Đảo Đ–T 96s (A đánh 96.3s trúng 95.43%, z=-2.60 → PA A\'/B đảo về 3.7s đạt +2.4% phẳng / +4.6% 10M/N, 79/80 HV); (2) Với mục tiêu chơi được cả A dưới trần ≤75s: Nghịch Đảo Đ–T 75s (5Đ+5T · T50, z=-1.83) và Đuổi Đít Nóng 4N ∪ Đầu Gan ≥7N (100% kỳ, K biến thiên ~69s, z=-1.45) tạo 4 biến thể A/A\'/B/C hoàn toàn tách biệt; (3) Toàn bộ 14 phương án gốc đều đã áp dụng đủ A / A\' / B (≤50s) / C (≥50s) để theo dõi minh bạch.',
        ledger: [...ledgerAsc].reverse()
    };

    _cached = report;
    _cachedSig = sig;
    return report;
}

module.exports = {
    getHeadTailChainReport,
    EXCLUSION_MODES,
    ANTI_BASE_SPECS,
    CHAIN_BASE_SPECS,
    PRO_BASE_SPECS,
    LINEAR_BASE_SPECS,
    ALL_BASE_SPECS,
    TIER_CONFIGS,
    MIN_EXCLUDED_NUMBERS,
    MAX_BET_NUMBERS_EXCLUSIVE
};
