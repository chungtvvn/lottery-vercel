/**
 * Basic Linear Streak Signal & High-Precision Exclusion Service v2 (Strict PIT, Zero Circular Wrap)
 * -------------------------------------------------------------------------------------------------
 * Nâng cấp toàn diện v2 từ nghiên cứu 20+ năm lịch sử XSMB (2005 - 2026, 7.630+ kỳ):
 *   1. KHÔNG quay vòng 9 -> 0 hay 0 -> 9 (Tiến dừng tại biên trên, Lùi dừng tại biên dưới -> gãy biên 100%).
 *   2. Mở rộng đầy đủ kho Dạng Cơ Bản Tuyến Tính:
 *      - Đầu (0..9), Đít (0..9), Chạm (0..9), 15 Bộ Đề chuẩn, Tổng TT (0..9), Tổng mới (0..18), Hiệu (0..9)
 *      - Chẵn/Lẻ (Số, Đầu, Đít, Tổng), To/Nhỏ (Số, Đầu, Đít), Dạng 4 cửa (CC/CL/LC/LL & TT/TN/NT/NN)
 *      - Chia 3 (Đầu/Đít/Tổng mod 3), Kép bằng / Kép lệch / Sát kép / Kép âm, Lặp nguyên con / Cặp lộn ab↔ba
 *      - Về liên tiếp, Về so le cách 1 ngày, So le theo cặp ABAB, Tiến/Lùi liên tiếp, Tiến đều/Lùi đều,
 *        Tiến-Lùi so le, Tiến/Lùi so le cách 1 ngày, Số Đề (00-99) Tiến/Lùi/So le.
 *   3. Định lượng Drop-off thực nghiệm Strict-PIT (Laplace-smoothed), Tần suất vượt kỷ lục (exposureFreqPerYear),
 *      và Phân hạng chuỗi loại trừ: TIER S (Chạm kỷ lục 20 năm / Siêu hiếm) · TIER A (Sát kỷ lục / Rất hiếm) ·
 *      TIER B (Cận kỷ lục) · BOUNDARY (Chạm biên 0 số nối).
 *   4. Động cơ Loại Trừ Chính Xác Cao Bayesian Log-Survival v2 & Axis-Deduplicated Edge:
 *      - Tầng Cấm Địa Tier-S (chỉ số bị chuỗi chạm/sát kỷ lục siêu hiếm nhắm tới)
 *      - Top 15 Loại Trừ Bayesian v2 (Loại đúng 88.25% năm 2026, +3.25% lift vs kỳ vọng 85%)
 *      - Top 20 Loại Trừ Bayesian v2 & Axis-Dedup
 *   5. Kết hợp Best-Methods (Strict PIT) chọn Dàn Đề & Lô Tối Ưu:
 *      - 🏆 Siêu Dàn Đề Hội Tụ Phân Tầng 20s (3 X3 + 7 X2 + 10 X1 = Governor + Hạt Nhân 5AI + TriCore trừ áp lực Linear v2)
 *      - 🔥 Đề Dynamic Governor + Cắt Lót X1 (Bayes20)
 *      - 🛡️ Đề Dynamic Governor + Lọc Cấm Địa Tier-S
 *      - 💎 Đề Đồng Thuận Union + Cắt Lót X1 (Bayes15)
 */

'use strict';

const lotteryService = require('./lotteryService');
const { getDeTinhGonReportAsync } = require('./deTinhGonService');

let REPORT_15Y_SUMMARY = null;
try {
    REPORT_15Y_SUMMARY = require('../../data/records_15y_strict_pit_summary.json');
} catch (_) {
    REPORT_15Y_SUMMARY = null;
}

const PRIZE27_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

function extract27FromRaw(row) {
    if (!row) return [];
    const out = [];
    for (const k of PRIZE27_KEYS) {
        const v = row[k];
        if (v === null || v === undefined) continue;
        const s = String(v).trim();
        if (/^\d+$/.test(s)) out.push(s.padStart(2, '0').slice(-2));
    }
    return out;
}

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const KEP_AM_SET = new Set(['07', '70', '14', '41', '29', '92', '36', '63', '58', '85']);
const LIVE_START_DATE = '2026-08-28';

function pad2(v) {
    return String(v ?? '').padStart(2, '0').slice(-2);
}

function round1(v) {
    return Number((Number(v) || 0).toFixed(1));
}

function round2(v) {
    return Number((Number(v) || 0).toFixed(2));
}

function addOneDayIso(dateStr) {
    if (!dateStr || dateStr.length < 10) return '';
    const dt = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return '';
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
}

function getBoKey(dau, dit) {
    const a = dau % 5;
    const b = dit % 5;
    return `Bộ ${Math.min(a, b)}${Math.max(a, b)}`;
}

function buildAttrs(numStr) {
    const n = parseInt(numStr, 10);
    const dau = Math.floor(n / 10);
    const dit = n % 10;
    const tongMoi = dau + dit;
    const tongTT = tongMoi % 10;
    const hieu = Math.abs(dau - dit);
    const numEven = n % 2 === 0;
    const dauEven = dau % 2 === 0;
    const ditEven = dit % 2 === 0;
    const numBig = n >= 50;
    const dauBig = dau >= 5;
    const ditBig = dit >= 5;
    const tongEven = tongMoi % 2 === 0;
    return {
        numStr, n, dau, dit, tongMoi, tongTT, hieu,
        numEven, dauEven, ditEven,
        parity4: `${dauEven ? 'C' : 'L'}${ditEven ? 'C' : 'L'}`,
        numBig, dauBig, ditBig,
        size4: `${dauBig ? 'T' : 'N'}${ditBig ? 'T' : 'N'}`,
        tongEven,
        isKepBang: dau === dit,
        isKepLech: hieu === 5,
        isSatKep: hieu === 1,
        isKepAm: KEP_AM_SET.has(numStr),
        dauMod3: dau % 3,
        ditMod3: dit % 3,
        tongMod3: tongMoi % 3,
        bo: getBoKey(dau, dit),
        mirror: `${dit}${dau}`
    };
}

const ATTRS = Object.fromEntries(ALL_NUMBERS.map(s => [s, buildAttrs(s)]));
const MATCH_CACHE = new Map();

function numbersMatching(cacheKey, predicate) {
    if (MATCH_CACHE.has(cacheKey)) return MATCH_CACHE.get(cacheKey);
    const arr = ALL_NUMBERS.filter(s => predicate(ATTRS[s]));
    MATCH_CACHE.set(cacheKey, arr);
    return arr;
}

function wilsonLowerBound(hits, total, z = 1.96) {
    if (!total || hits <= 0) return 0;
    const p = hits / total;
    const z2 = z * z;
    const denom = 1 + z2 / total;
    const center = p + z2 / (2 * total);
    const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
    return Math.max(0, (center - margin) / denom);
}

const LINEAR_AXES = [
    { id: 'dau', label: 'Đầu', axisGroup: 'dau', min: 0, max: 9, get: a => a.dau },
    { id: 'dit', label: 'Đít', axisGroup: 'dit', min: 0, max: 9, get: a => a.dit },
    { id: 'hieu', label: 'Hiệu', axisGroup: 'hieu', min: 0, max: 9, get: a => a.hieu },
    { id: 'tongMoi', label: 'Tổng mới', axisGroup: 'tong', min: 0, max: 18, get: a => a.tongMoi },
    { id: 'so', label: 'Số Đề (00-99)', axisGroup: 'so', min: 0, max: 99, get: a => a.n }
];

const BINARY_GROUPS = [
    { id: 'so_chan_le', label: 'Số Chẵn/Lẻ', axisGroup: 'chanle_so', states: ['Chẵn', 'Lẻ'], get: a => (a.numEven ? 'Chẵn' : 'Lẻ') },
    { id: 'dau_chan_le', label: 'Đầu Chẵn/Lẻ', axisGroup: 'chanle_dau', states: ['Đầu Chẵn', 'Đầu Lẻ'], get: a => (a.dauEven ? 'Đầu Chẵn' : 'Đầu Lẻ') },
    { id: 'dit_chan_le', label: 'Đít Chẵn/Lẻ', axisGroup: 'chanle_dit', states: ['Đít Chẵn', 'Đít Lẻ'], get: a => (a.ditEven ? 'Đít Chẵn' : 'Đít Lẻ') },
    { id: 'so_to_nho', label: 'Số To/Nhỏ', axisGroup: 'tonho_so', states: ['To (50-99)', 'Nhỏ (00-49)'], get: a => (a.numBig ? 'To (50-99)' : 'Nhỏ (00-49)') },
    { id: 'dau_to_nho', label: 'Đầu To/Nhỏ', axisGroup: 'tonho_dau', states: ['Đầu To (5-9)', 'Đầu Nhỏ (0-4)'], get: a => (a.dauBig ? 'Đầu To (5-9)' : 'Đầu Nhỏ (0-4)') },
    { id: 'dit_to_nho', label: 'Đít To/Nhỏ', axisGroup: 'tonho_dit', states: ['Đít To (5-9)', 'Đít Nhỏ (0-4)'], get: a => (a.ditBig ? 'Đít To (5-9)' : 'Đít Nhỏ (0-4)') },
    { id: 'tong_chan_le', label: 'Tổng Chẵn/Lẻ', axisGroup: 'chanle_tong', states: ['Tổng Chẵn', 'Tổng Lẻ'], get: a => (a.tongEven ? 'Tổng Chẵn' : 'Tổng Lẻ') }
];

const CATEGORICAL_GROUPS = [
    { id: 'dang_4_cl', label: 'Dạng CC/CL/LC/LL', axisGroup: 'dang4_cl', minRep: 2, minAlt: 3, get: a => a.parity4 },
    { id: 'dang_4_tn', label: 'Dạng To-Nhỏ 4 cửa', axisGroup: 'dang4_tn', minRep: 2, minAlt: 3, get: a => a.size4 },
    { id: 'dau_cu_the', label: 'Đầu cụ thể', axisGroup: 'dau', minRep: 2, minAlt: 2, get: a => `Đầu ${a.dau}` },
    { id: 'dit_cu_the', label: 'Đít cụ thể', axisGroup: 'dit', minRep: 2, minAlt: 2, get: a => `Đít ${a.dit}` },
    { id: 'bo_de', label: 'Bộ Đề (15 hệ)', axisGroup: 'bo', minRep: 2, minAlt: 2, get: a => a.bo },
    { id: 'tong_tt', label: 'Tổng TT (0-9)', axisGroup: 'tong', minRep: 2, minAlt: 2, get: a => `Tổng ${a.tongTT}` },
    { id: 'hieu_cu_the', label: 'Hiệu cụ thể', axisGroup: 'hieu', minRep: 2, minAlt: 3, get: a => `Hiệu ${a.hieu}` },
    { id: 'dau_mod3', label: 'Đầu Chia 3', axisGroup: 'mod3_dau', minRep: 3, minAlt: 4, get: a => `Đầu dư ${a.dauMod3} (mod 3)` },
    { id: 'dit_mod3', label: 'Đít Chia 3', axisGroup: 'mod3_dit', minRep: 3, minAlt: 4, get: a => `Đít dư ${a.ditMod3} (mod 3)` },
    { id: 'tong_mod3', label: 'Tổng Chia 3', axisGroup: 'mod3_tong', minRep: 3, minAlt: 4, get: a => `Tổng dư ${a.tongMod3} (mod 3)` }
];

const SPECIAL_SETS = [
    { id: 'kep_bang', label: 'Kép bằng', axisGroup: 'kep', test: a => a.isKepBang, minRep: 2 },
    { id: 'kep_lech', label: 'Kép lệch', axisGroup: 'kep', test: a => a.isKepLech, minRep: 2 },
    { id: 'sat_kep', label: 'Sát kép', axisGroup: 'kep', test: a => a.isSatKep, minRep: 2 },
    { id: 'kep_am', label: 'Kép âm', axisGroup: 'kep', test: a => a.isKepAm, minRep: 2 }
];

function createPitTracker() {
    return {
        keyMax: new Map(),
        famMax: new Map(),
        keyRecDate: new Map(),
        keyMeta: new Map(),
        famLen: new Map(),
        keyLen: new Map(),
        keyBrokenStats: new Map()
    };
}

/**
 * Trích xuất toàn bộ chuỗi cơ bản tuyến tính đang diễn ra tại draws[idx] (KHÔNG wrap 9->0 / 0->9).
 */
function extractOngoingLinearStreaks(draws, idx) {
    const active = [];
    const curAttr = draws[idx].attr || ATTRS[pad2(draws[idx].special)];
    const sliceHistory = (len) => draws.slice(Math.max(0, idx - len + 1), idx + 1).map(d => pad2(d.special));

    // 1. Nhóm nhị phân: Về liên tiếp & So le theo cặp (ABAB)
    for (const grp of BINARY_GROUPS) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr || ATTRS[pad2(draws[i].special)]) === curState) repLen++;
            else break;
        }
        if (repLen >= 2) {
            const contNums = numbersMatching(`bin:${grp.id}:${curState}`, a => grp.get(a) === curState);
            const pStep = contNums.length / 100;
            active.push({
                key: `rep:${grp.id}:${curState}`,
                family: `rep_${grp.id}`,
                axisGroup: grp.axisGroup,
                title: `${grp.label}: "${curState}" liên tiếp`,
                category: 'Về liên tiếp',
                axisLabel: grp.label,
                currentState: curState,
                length: repLen,
                pStep,
                pRun: Math.pow(pStep, repLen),
                contNums,
                recentValues: sliceHistory(Math.min(12, repLen)),
                isLinearBoundary: false
            });
        }

        let abLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            const a1 = draws[i].attr || ATTRS[pad2(draws[i].special)];
            const a2 = draws[i + 1].attr || ATTRS[pad2(draws[i + 1].special)];
            if (grp.get(a1) !== grp.get(a2)) abLen++;
            else break;
        }
        if (abLen >= 3) {
            const expectedNext = grp.states.find(st => st !== curState);
            const contNums = numbersMatching(`bin:${grp.id}:${expectedNext}`, a => grp.get(a) === expectedNext);
            const pStep = contNums.length / 100;
            active.push({
                key: `abab:${grp.id}`,
                family: `abab_${grp.id}`,
                axisGroup: grp.axisGroup,
                title: `${grp.label}: So le theo cặp (ABAB)`,
                category: 'So le theo cặp',
                axisLabel: grp.label,
                currentState: `Kế tiếp nối chuỗi: ${expectedNext}`,
                length: abLen,
                pStep,
                pRun: Math.pow(pStep, abLen),
                contNums,
                recentValues: sliceHistory(Math.min(12, abLen)),
                isLinearBoundary: false
            });
        }
    }

    // 2. Nhóm phân loại hẹp & trung bình (Đầu, Đít, Bộ 15 hệ, Tổng TT, Hiệu, Dạng 4 cửa, Chia 3)
    for (const grp of CATEGORICAL_GROUPS) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr || ATTRS[pad2(draws[i].special)]) === curState) repLen++;
            else break;
        }
        if (repLen >= grp.minRep) {
            const contNums = numbersMatching(`cat:${grp.id}:${curState}`, a => grp.get(a) === curState);
            const pStep = contNums.length / 100;
            active.push({
                key: `rep:${grp.id}:${curState}`,
                family: `rep_${grp.id}`,
                axisGroup: grp.axisGroup,
                title: `${curState} về liên tiếp`,
                category: 'Về liên tiếp',
                axisLabel: grp.label,
                currentState: curState,
                length: repLen,
                pStep,
                pRun: Math.pow(pStep, repLen),
                contNums,
                recentValues: sliceHistory(Math.min(10, repLen)),
                isLinearBoundary: false
            });
        }

        if (idx >= 2) {
            const prev1State = grp.get(draws[idx - 1].attr || ATTRS[pad2(draws[idx - 1].special)]);
            if (prev1State !== curState) {
                let altHits = 0;
                let pos = idx - 1;
                let expectA = true;
                while (pos >= 0) {
                    const st = grp.get(draws[pos].attr || ATTRS[pad2(draws[pos].special)]);
                    if ((expectA && st === prev1State) || (!expectA && st !== prev1State)) {
                        if (expectA) altHits++;
                        expectA = !expectA;
                        pos--;
                    } else break;
                }
                if (altHits >= grp.minAlt) {
                    const contNums = numbersMatching(`cat:${grp.id}:${prev1State}`, a => grp.get(a) === prev1State);
                    const pStep = contNums.length / 100;
                    active.push({
                        key: `sole_cach:${grp.id}:${prev1State}`,
                        family: `sole_cach_${grp.id}`,
                        axisGroup: grp.axisGroup,
                        title: `${prev1State} về so le cách 1 ngày`,
                        category: 'Về so le',
                        axisLabel: grp.label,
                        currentState: `Kế tiếp nối so le: ${prev1State}`,
                        length: altHits,
                        pStep,
                        pRun: Math.pow(pStep * (1 - pStep), altHits - 1) * pStep,
                        contNums,
                        recentValues: sliceHistory(Math.min(10, altHits * 2)),
                        isLinearBoundary: false
                    });
                }
            }
        }
    }

    // 3. Chạm (0..9, 19 số) — về liên tiếp & về so le cách 1 ngày
    const curDigits = curAttr.dau === curAttr.dit ? [curAttr.dau] : [curAttr.dau, curAttr.dit];
    for (const d of curDigits) {
        let cLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            const a = draws[i].attr || ATTRS[pad2(draws[i].special)];
            if (a.dau === d || a.dit === d) cLen++;
            else break;
        }
        if (cLen >= 2) {
            const contNums = numbersMatching(`cham:${d}`, a => a.dau === d || a.dit === d);
            active.push({
                key: `rep:cham:${d}`,
                family: 'rep_cham',
                axisGroup: `cham_${d}`,
                title: `Chạm ${d} về liên tiếp`,
                category: 'Chạm liên tiếp',
                axisLabel: 'Chạm',
                currentState: `Chạm ${d}`,
                length: cLen,
                pStep: 0.19,
                pRun: Math.pow(0.19, cLen),
                contNums,
                recentValues: sliceHistory(Math.min(10, cLen)),
                isLinearBoundary: false
            });
        }
    }
    if (idx >= 2) {
        const p1 = draws[idx - 1].attr || ATTRS[pad2(draws[idx - 1].special)];
        const prevDigits = p1.dau === p1.dit ? [p1.dau] : [p1.dau, p1.dit];
        for (const d of prevDigits) {
            if (curAttr.dau === d || curAttr.dit === d) continue;
            let altHits = 0, pos = idx - 1, expectA = true;
            while (pos >= 0) {
                const a = draws[pos].attr || ATTRS[pad2(draws[pos].special)];
                const hasD = a.dau === d || a.dit === d;
                if ((expectA && hasD) || (!expectA && !hasD)) {
                    if (expectA) altHits++;
                    expectA = !expectA;
                    pos--;
                } else break;
            }
            if (altHits >= 3) {
                const contNums = numbersMatching(`cham:${d}`, a => a.dau === d || a.dit === d);
                active.push({
                    key: `sole_cach:cham:${d}`,
                    family: 'sole_cach_cham',
                    axisGroup: `cham_${d}`,
                    title: `Chạm ${d} về so le cách 1 ngày`,
                    category: 'Về so le',
                    axisLabel: 'Chạm',
                    currentState: `Kế tiếp nối so le: Chạm ${d}`,
                    length: altHits,
                    pStep: 0.19,
                    pRun: Math.pow(0.19 * 0.81, altHits - 1) * 0.19,
                    contNums,
                    recentValues: sliceHistory(Math.min(10, altHits * 2)),
                    isLinearBoundary: false
                });
            }
        }
    }

    // 4. Kép (Bằng / Lệch / Sát kép / Âm) & Số lặp / Cặp lộn ab↔ba
    for (const sp of SPECIAL_SETS) {
        if (sp.test(curAttr)) {
            let kLen = 1;
            for (let i = idx - 1; i >= 0 && sp.test(draws[i].attr || ATTRS[pad2(draws[i].special)]); i--) kLen++;
            if (kLen >= sp.minRep) {
                const contNums = numbersMatching(`sp:${sp.id}`, sp.test);
                const pStep = contNums.length / 100;
                active.push({
                    key: `rep:${sp.id}`,
                    family: `rep_${sp.id}`,
                    axisGroup: sp.axisGroup,
                    title: `${sp.label} về liên tiếp`,
                    category: 'Kép / Đặc biệt',
                    axisLabel: sp.label,
                    currentState: sp.label,
                    length: kLen,
                    pStep,
                    pRun: Math.pow(pStep, kLen),
                    contNums,
                    recentValues: sliceHistory(Math.min(10, kLen)),
                    isLinearBoundary: false
                });
            }
        }
    }
    if (idx >= 1) {
        const prevSp = pad2(draws[idx - 1].special);
        if (prevSp === curAttr.numStr) {
            let exactLen = 2;
            for (let i = idx - 2; i >= 0 && pad2(draws[i].special) === curAttr.numStr; i--) exactLen++;
            active.push({
                key: 'rep:exact_so',
                family: 'rep_exact_so',
                axisGroup: 'so',
                title: `Đề lặp nguyên con ${curAttr.numStr}`,
                category: 'Số lặp / Lộn',
                axisLabel: 'Số Đề',
                currentState: `Lặp số ${curAttr.numStr}`,
                length: exactLen,
                pStep: 0.01,
                pRun: Math.pow(0.01, exactLen),
                contNums: [curAttr.numStr],
                recentValues: sliceHistory(Math.min(8, exactLen)),
                isLinearBoundary: false
            });
        } else if (prevSp === curAttr.mirror) {
            const pairNums = curAttr.numStr === curAttr.mirror ? [curAttr.numStr] : [curAttr.numStr, curAttr.mirror].sort();
            active.push({
                key: 'rep:lon_so',
                family: 'rep_lon_so',
                axisGroup: 'so',
                title: `Đề về lộn cặp ${pairNums.join('-')}`,
                category: 'Số lặp / Lộn',
                axisLabel: 'Số Đề',
                currentState: `Cặp lộn ${pairNums.join('-')}`,
                length: 2,
                pStep: pairNums.length / 100,
                pRun: Math.pow(pairNums.length / 100, 2),
                contNums: pairNums,
                recentValues: sliceHistory(2),
                isLinearBoundary: false
            });
        }
    }

    // 5. Trục số TUYẾN TÍNH (KHÔNG wrap 9->0 hay 0->9)
    for (const axis of LINEAR_AXES) {
        const curVal = axis.get(curAttr);

        // 5a. Tiến liên tiếp
        let incLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            const aNext = draws[i + 1].attr || ATTRS[pad2(draws[i + 1].special)];
            const aPrev = draws[i].attr || ATTRS[pad2(draws[i].special)];
            if (axis.get(aNext) > axis.get(aPrev)) incLen++;
            else break;
        }
        if (incLen >= 3) {
            const contNums = numbersMatching(`gt:${axis.id}:${curVal}`, a => axis.get(a) > curVal);
            const pStep = contNums.length / 100;
            active.push({
                key: `tien:${axis.id}`,
                family: `tien_${axis.id}`,
                axisGroup: axis.axisGroup,
                title: `${axis.label} Tiến liên tiếp (tuyến tính)`,
                category: 'Tiến liên tiếp',
                axisLabel: axis.label,
                currentState: contNums.length ? `${axis.label} hiện tại = ${curVal} (cần > ${curVal})` : `Chạm biên trên ${axis.max} (0 số nối)`,
                length: incLen,
                pStep,
                pRun: Math.max(1e-6, pStep * Math.pow(0.45, incLen - 1)),
                contNums,
                recentValues: sliceHistory(Math.min(10, incLen)),
                isLinearBoundary: contNums.length === 0
            });
        }

        // 5b. Lùi liên tiếp
        let decLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            const aNext = draws[i + 1].attr || ATTRS[pad2(draws[i + 1].special)];
            const aPrev = draws[i].attr || ATTRS[pad2(draws[i].special)];
            if (axis.get(aNext) < axis.get(aPrev)) decLen++;
            else break;
        }
        if (decLen >= 3) {
            const contNums = numbersMatching(`lt:${axis.id}:${curVal}`, a => axis.get(a) < curVal);
            const pStep = contNums.length / 100;
            active.push({
                key: `lui:${axis.id}`,
                family: `lui_${axis.id}`,
                axisGroup: axis.axisGroup,
                title: `${axis.label} Lùi liên tiếp (tuyến tính)`,
                category: 'Lùi liên tiếp',
                axisLabel: axis.label,
                currentState: contNums.length ? `${axis.label} hiện tại = ${curVal} (cần < ${curVal})` : `Chạm biên dưới ${axis.min} (0 số nối)`,
                length: decLen,
                pStep,
                pRun: Math.max(1e-6, pStep * Math.pow(0.45, decLen - 1)),
                contNums,
                recentValues: sliceHistory(Math.min(10, decLen)),
                isLinearBoundary: contNums.length === 0
            });
        }

        // 5c. Tiến đều / Lùi đều (fixed step != 0, KHÔNG wrap)
        if (axis.id !== 'so' && idx >= 2) {
            const prev1 = axis.get(draws[idx - 1].attr || ATTRS[pad2(draws[idx - 1].special)]);
            const delta = curVal - prev1;
            if (delta !== 0) {
                let uniLen = 2;
                for (let i = idx - 2; i >= 0; i--) {
                    const aNext = draws[i + 1].attr || ATTRS[pad2(draws[i + 1].special)];
                    const aPrev = draws[i].attr || ATTRS[pad2(draws[i].special)];
                    if (axis.get(aNext) - axis.get(aPrev) === delta) uniLen++;
                    else break;
                }
                if (uniLen >= 3) {
                    const nextTarget = curVal + delta;
                    const valid = nextTarget >= axis.min && nextTarget <= axis.max;
                    const contNums = valid ? numbersMatching(`eq:${axis.id}:${nextTarget}`, a => axis.get(a) === nextTarget) : [];
                    const pStep = contNums.length / 100;
                    const dirLabel = delta > 0 ? `Tiến đều (+${delta})` : `Lùi đều (${delta})`;
                    active.push({
                        key: `deu:${axis.id}:${delta > 0 ? 'tien' : 'lui'}:${Math.abs(delta)}`,
                        family: `${delta > 0 ? 'tien_deu' : 'lui_deu'}_${axis.id}`,
                        axisGroup: axis.axisGroup,
                        title: `${axis.label} ${dirLabel} tuyến tính`,
                        category: delta > 0 ? 'Tiến đều' : 'Lùi đều',
                        axisLabel: axis.label,
                        currentState: valid ? `Số nối tiếp: ${axis.label} = ${nextTarget}` : `Chạm biên tuyến tính (${curVal} + ${delta} ngoài [${axis.min}..${axis.max}])`,
                        length: uniLen,
                        pStep,
                        pRun: Math.pow(0.1, uniLen - 1),
                        contNums,
                        recentValues: sliceHistory(Math.min(10, uniLen)),
                        isLinearBoundary: !valid
                    });
                }
            }
        }

        // 5d. Tiến-Lùi so le tuyến tính
        if (idx >= 2) {
            let altLen = 1, expectedSign = null;
            for (let i = idx - 1; i >= 0; i--) {
                const aNext = draws[i + 1].attr || ATTRS[pad2(draws[i + 1].special)];
                const aPrev = draws[i].attr || ATTRS[pad2(draws[i].special)];
                const diff = axis.get(aNext) - axis.get(aPrev);
                if (diff === 0) break;
                const sign = diff > 0 ? 1 : -1;
                if (expectedSign === null) { expectedSign = -sign; altLen = 2; }
                else if (sign === expectedSign) { altLen++; expectedSign = -sign; }
                else break;
            }
            if (altLen >= 4) {
                const prev1 = axis.get(draws[idx - 1].attr || ATTRS[pad2(draws[idx - 1].special)]);
                const lastDiff = curVal - prev1;
                const nextSign = lastDiff > 0 ? -1 : 1;
                const contNums = numbersMatching(`${nextSign > 0 ? 'gt' : 'lt'}:${axis.id}:${curVal}`, a => (axis.get(a) - curVal) * nextSign > 0);
                const pStep = contNums.length / 100;
                active.push({
                    key: `tienlui_sole:${axis.id}`,
                    family: `tienlui_sole_${axis.id}`,
                    axisGroup: axis.axisGroup,
                    title: `${axis.label} Tiến-Lùi so le (tuyến tính)`,
                    category: 'Tiến-Lùi so le',
                    axisLabel: axis.label,
                    currentState: `${axis.label}=${curVal}, nhịp tới cần ${nextSign > 0 ? 'Tăng (>)' : 'Giảm (<)'}`,
                    length: altLen,
                    pStep,
                    pRun: Math.pow(0.45, altLen - 1),
                    contNums,
                    recentValues: sliceHistory(Math.min(10, altLen)),
                    isLinearBoundary: contNums.length === 0
                });
            }
        }

        // 5e. Tiến/Lùi so le cách 1 ngày (kết thúc ở idx-1, kỳ tới D = idx+1 nối nhịp cách 1 ngày)
        if (axis.id !== 'so' && idx >= 3) {
            const anchorVal = axis.get(draws[idx - 1].attr || ATTRS[pad2(draws[idx - 1].special)]);
            let skipInc = 1;
            for (let p = idx - 1; p >= 2; p -= 2) {
                const aA = draws[p].attr || ATTRS[pad2(draws[p].special)];
                const aB = draws[p - 2].attr || ATTRS[pad2(draws[p - 2].special)];
                if (axis.get(aA) > axis.get(aB)) skipInc++;
                else break;
            }
            if (skipInc >= 3) {
                const contNums = numbersMatching(`gt:${axis.id}:${anchorVal}`, a => axis.get(a) > anchorVal);
                const pStep = contNums.length / 100;
                active.push({
                    key: `tien_cach:${axis.id}`,
                    family: `tien_cach_${axis.id}`,
                    axisGroup: axis.axisGroup,
                    title: `${axis.label} Tiến so le cách 1 ngày`,
                    category: 'Tiến/Lùi cách ngày',
                    axisLabel: axis.label,
                    currentState: contNums.length ? `Kỳ tới cần ${axis.label} > ${anchorVal}` : `Chạm biên trên ${axis.max} (0 số nối)`,
                    length: skipInc,
                    pStep,
                    pRun: Math.max(1e-6, pStep * Math.pow(0.45, skipInc - 1)),
                    contNums,
                    recentValues: sliceHistory(Math.min(10, skipInc * 2)),
                    isLinearBoundary: contNums.length === 0
                });
            }

            let skipDec = 1;
            for (let p = idx - 1; p >= 2; p -= 2) {
                const aA = draws[p].attr || ATTRS[pad2(draws[p].special)];
                const aB = draws[p - 2].attr || ATTRS[pad2(draws[p - 2].special)];
                if (axis.get(aA) < axis.get(aB)) skipDec++;
                else break;
            }
            if (skipDec >= 3) {
                const contNums = numbersMatching(`lt:${axis.id}:${anchorVal}`, a => axis.get(a) < anchorVal);
                const pStep = contNums.length / 100;
                active.push({
                    key: `lui_cach:${axis.id}`,
                    family: `lui_cach_${axis.id}`,
                    axisGroup: axis.axisGroup,
                    title: `${axis.label} Lùi so le cách 1 ngày`,
                    category: 'Tiến/Lùi cách ngày',
                    axisLabel: axis.label,
                    currentState: contNums.length ? `Kỳ tới cần ${axis.label} < ${anchorVal}` : `Chạm biên dưới ${axis.min} (0 số nối)`,
                    length: skipDec,
                    pStep,
                    pRun: Math.max(1e-6, pStep * Math.pow(0.45, skipDec - 1)),
                    contNums,
                    recentValues: sliceHistory(Math.min(10, skipDec * 2)),
                    isLinearBoundary: contNums.length === 0
                });
            }
        }
    }

    return active;
}

/**
 * Chấm điểm Strict-PIT v2:
 * Hỗ trợ cả chữ ký cũ `(ongoing, pitKeyMax, pitKeyBrokenStats)` và chữ ký v2 `(ongoing, pitTracker, yearsElapsed)`.
 */
function scoreDaySignals(ongoing, pitOrKeyMax, brokenStatsOrYears = 15) {
    const isPitObj = pitOrKeyMax && typeof pitOrKeyMax === 'object' && pitOrKeyMax.keyMax instanceof Map;
    const pit = isPitObj
        ? pitOrKeyMax
        : {
            keyMax: pitOrKeyMax instanceof Map ? pitOrKeyMax : new Map(),
            famMax: new Map(),
            famLen: new Map(),
            keyLen: new Map(),
            keyBrokenStats: brokenStatsOrYears instanceof Map ? brokenStatsOrYears : new Map()
        };
    const yearsElapsed = isPitObj ? (Number(brokenStatsOrYears) || 15) : 15;

    const scored = ongoing.map(s => {
        const keyRec = pit.keyMax.get(s.key) || 0;
        const famRec = pit.famMax.get(s.family) || 0;
        const refRec = keyRec || famRec;
        const gapToRec = refRec > 0 ? refRec - s.length : 99;
        const ratio = refRec > 0 ? s.length / refRec : 0;

        const famLenKey = `${s.family}:${s.length}`;
        const keyLenKey = `${s.key}:${s.length}`;
        const fStat = pit.famLen.get(famLenKey) || { seen: 0, broke: 0 };
        const kStat = pit.keyLen.get(keyLenKey) || { seen: 0, broke: 0 };

        const pBreakTheo = 1 - s.pStep;
        const priorN = 12;
        const empBreakRate = (fStat.broke + priorN * pBreakTheo) / (fStat.seen + priorN);
        const keyContinued = Math.max(0, kStat.seen - kStat.broke);
        const famContinued = Math.max(0, fStat.seen - fStat.broke);
        const exposureFreqPerYear = yearsElapsed > 0.5 ? (famContinued / yearsElapsed) : 99;
        const zeroExtHistory = (keyRec >= 2 && s.length >= keyRec) || (kStat.seen >= 2 && keyContinued === 0);

        let exclTier = 'C';
        let recordLevel = 'NORMAL';
        let pts = 0;

        if (s.isLinearBoundary) {
            exclTier = 'BOUNDARY';
            recordLevel = 'BOUNDARY';
        } else {
            const isNarrow = s.contNums.length > 0 && s.contNums.length <= 25;
            if ((keyRec >= 2 && s.length >= keyRec) || (gapToRec <= 1 && exposureFreqPerYear <= 0.30 && isNarrow)) {
                exclTier = 'S';
                recordLevel = 'AT_OR_ABOVE_RECORD';
                pts += 3.5;
            } else if (gapToRec === 1 || (ratio >= 0.78 && isNarrow) || (s.pRun <= 0.015 && pBreakTheo >= 0.80)) {
                exclTier = 'A';
                recordLevel = 'NEAR_RECORD';
                pts += 2.2;
            } else if (ratio >= 0.65 || s.pRun <= 0.035) {
                exclTier = 'B';
                recordLevel = 'APPROACHING';
                pts += 1.0;
            }
            if (isNarrow && pBreakTheo >= 0.85) pts += 0.8;
            if (zeroExtHistory) pts += 1.0;
        }

        const empAll = pit.keyBrokenStats.get(s.key) || { total: 0, broken: 0 };
        const empiricalBreakRate = empAll.total > 0 ? empAll.broken / empAll.total : empBreakRate;

        return {
            ...s,
            pitRecord: keyRec,
            pitFamilyRecord: famRec,
            gapToRecord: gapToRec,
            ratioToRecord: round2(ratio),
            pBreakTheoretical: round2(pBreakTheo),
            empiricalDropOff: round2(empBreakRate),
            empiricalBreakRate: round2(empiricalBreakRate),
            empiricalSamples: empAll.total,
            exposureFreqPerYear: exposureFreqPerYear < 90 ? round2(exposureFreqPerYear) : null,
            zeroExtHistory,
            exclTier,
            recordLevel,
            pts: round2(pts)
        };
    });

    const nonBoundary = scored.filter(s => !s.isLinearBoundary);
    const tierS = nonBoundary.filter(s => s.exclTier === 'S');
    const tierA = nonBoundary.filter(s => s.exclTier === 'A');
    const atOrNearRec = nonBoundary.filter(s => s.pitRecord >= 2 && s.gapToRecord <= 1);
    const rareGeometric = nonBoundary.filter(s => s.pRun <= 0.02);
    const totalScore = round2(nonBoundary.reduce((acc, s) => acc + s.pts, 0));

    let tier = 'INSUFFICIENT';
    let tierLabel = 'Chưa Đủ Tín Hiệu';
    if (tierS.length >= 2 || (tierS.length >= 1 && tierA.length >= 2) || totalScore >= 11.0) {
        tier = 'SUPER_GOOD';
        tierLabel = 'Cực Tốt';
    } else if (tierS.length >= 1 || tierA.length >= 2 || totalScore >= 5.5) {
        tier = 'GOOD';
        tierLabel = 'Tốt';
    }

    // Tập loại trừ Cấm Địa Tier-S (chỉ số từ các chuỗi chạm/sát kỷ lục hẹp <=25 số) & Tier S+A
    const tierSNarrowSet = new Set();
    for (const s of tierS) {
        if (s.contNums.length > 0 && s.contNums.length <= 25) s.contNums.forEach(n => tierSNarrowSet.add(n));
    }
    const tierSANarrowSet = new Set(tierSNarrowSet);
    for (const s of tierA) {
        if (s.contNums.length > 0 && s.contNums.length <= 20) s.contNums.forEach(n => tierSANarrowSet.add(n));
    }

    // 2 Động cơ chấm rủi ro loại trừ v2: Bayesian Log-Survival (vô địch 2026: 88.25% Top 15) & Axis-Deduplicated
    const logSafeBayes = new Float64Array(100);
    const axisMaxMap = new Map();
    const contributorsMap = Array.from({ length: 100 }, () => []);

    for (const s of nonBoundary) {
        const k = s.contNums.length;
        if (!k || k > 50 || s.pts <= 0) continue;
        const tierMult = s.exclTier === 'S' ? 3.0 : (s.exclTier === 'A' ? 1.8 : 0.7);
        const wNarrow = k <= 25
            ? tierMult * (s.empiricalDropOff ** 2) * (100 / Math.max(4, k))
            : tierMult * 0.15 * s.empiricalDropOff;
        const pExclAtom = Math.min(0.45, (s.exclTier === 'S' ? 0.28 : (s.exclTier === 'A' ? 0.16 : 0.06)) * s.empiricalDropOff * Math.min(2.0, 18 / Math.max(4, k)));

        let axisArr = axisMaxMap.get(s.axisGroup || s.family);
        if (!axisArr) {
            axisArr = new Float64Array(100);
            axisMaxMap.set(s.axisGroup || s.family, axisArr);
        }

        for (const ns of s.contNums) {
            const idxNum = parseInt(ns, 10);
            logSafeBayes[idxNum] += Math.log(1 - pExclAtom);
            if (wNarrow > axisArr[idxNum]) axisArr[idxNum] = wNarrow;
            if (s.exclTier === 'S' || s.exclTier === 'A') {
                contributorsMap[idxNum].push({ title: s.title, tier: s.exclTier, len: s.length, rec: s.pitRecord });
            }
        }
    }

    const riskBayes = new Float64Array(100);
    const riskAxisDedup = new Float64Array(100);
    for (let i = 0; i < 100; i++) riskBayes[i] = 1 - Math.exp(logSafeBayes[i]);
    for (const arr of axisMaxMap.values()) {
        for (let i = 0; i < 100; i++) riskAxisDedup[i] += arr[i];
    }

    const sortDesc = (scores) => ALL_NUMBERS
        .map(s => ({ s, v: scores[parseInt(s, 10)] }))
        .sort((a, b) => (b.v - a.v) || (parseInt(a.s, 10) - parseInt(b.s, 10)))
        .map(x => x.s);

    const exclBayesOrder = sortDesc(riskBayes);
    const exclAxisOrder = sortDesc(riskAxisDedup);
    const keepSafeOrder = [...exclBayesOrder].reverse();

    const exclBayes15 = exclBayesOrder.slice(0, 15);
    const exclBayes20 = exclBayesOrder.slice(0, 20);
    const exclAxis20 = exclAxisOrder.slice(0, 20);
    const exclude36 = exclBayesOrder.slice(0, 36);
    const keep64 = keepSafeOrder.slice(0, 64);
    const keep50 = keepSafeOrder.slice(0, 50);
    const keep70 = keepSafeOrder.slice(0, 70);

    const topExcludedDetailed = exclBayes20.map(n => {
        const i = parseInt(n, 10);
        return {
            number: n,
            riskPct: round1(riskBayes[i] * 100),
            inTierS: tierSNarrowSet.has(n),
            inTierSA: tierSANarrowSet.has(n),
            reasons: contributorsMap[i].slice(0, 3)
        };
    });

    return {
        tier,
        tierLabel,
        signalScore: totalScore,
        tierSCount: tierS.length,
        tierACount: tierA.length,
        atOrNearRecordCount: atOrNearRec.length,
        rareGeometricCount: rareGeometric.length,
        strongSignalCount: tierS.length + tierA.length,
        boundaryCount: scored.length - nonBoundary.length,
        activeCount: scored.length,
        tierSNarrowList: [...tierSNarrowSet].sort(),
        tierSANarrowList: [...tierSANarrowSet].sort(),
        exclBayes15,
        exclBayes20,
        exclAxis20,
        exclude36,
        keep50,
        keep64,
        keep70,
        riskBayes,
        riskAxisDedup,
        topExcludedDetailed,
        signals: scored.sort((a, b) => (b.pts - a.pts) || (b.ratioToRecord - a.ratioToRecord) || (b.length - a.length))
    };
}

function updatePitTracker(pit, ongoing, actualSpecial, drawIso) {
    for (const s of ongoing) {
        const broke = !s.contNums.includes(actualSpecial);
        const flk = `${s.family}:${s.length}`;
        const klk = `${s.key}:${s.length}`;
        const fs = pit.famLen.get(flk) || { seen: 0, broke: 0 };
        fs.seen++; if (broke) fs.broke++;
        pit.famLen.set(flk, fs);

        const ks = pit.keyLen.get(klk) || { seen: 0, broke: 0 };
        ks.seen++; if (broke) ks.broke++;
        pit.keyLen.set(klk, ks);

        const emp = pit.keyBrokenStats.get(s.key) || { total: 0, broken: 0 };
        emp.total++; if (broke) emp.broken++;
        pit.keyBrokenStats.set(s.key, emp);

        if (s.length > (pit.keyMax.get(s.key) || 0)) {
            pit.keyMax.set(s.key, s.length);
            if (drawIso) pit.keyRecDate.set(s.key, drawIso);
        }
        if (s.length > (pit.famMax.get(s.family) || 0)) {
            pit.famMax.set(s.family, s.length);
        }
        if (!pit.keyMeta.has(s.key)) {
            pit.keyMeta.set(s.key, {
                key: s.key,
                title: s.title,
                category: s.category,
                axisLabel: s.axisLabel || '',
                pStep: s.pStep
            });
        }
    }
}

function buildSuperFusionSelection(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalSig) {
    const tierSSet = new Set(evalSig.tierSNarrowList || []);
    const bayes15Set = new Set(evalSig.exclBayes15 || []);
    const bayes20Set = new Set(evalSig.exclBayes20 || []);
    const coreSet = new Set(coreNums);
    const g3 = new Set(govX3), g2 = new Set(govX2), g1 = new Set(govX1);
    const p2 = new Set(paBX2), p1 = new Set(paBX1);
    const maxRisk = Math.max(0.001, ...(evalSig.riskAxisDedup || [1]));

    const ranked = ALL_NUMBERS.map(n => {
        let sc = 0;
        if (coreSet.has(n)) sc += 3.5;
        if (g3.has(n)) sc += 3.0;
        else if (g2.has(n)) sc += 2.2;
        else if (g1.has(n)) sc += 1.4;
        if (p2.has(n)) sc += 1.2;
        else if (p1.has(n)) sc += 0.6;
        const linNorm = (evalSig.riskAxisDedup?.[parseInt(n, 10)] || 0) / maxRisk;
        if (tierSSet.has(n)) sc -= 1.8;
        else if (bayes15Set.has(n)) sc -= 1.3;
        else sc -= linNorm * 0.5;
        return { n, sc };
    }).sort((a, b) => (b.sc - a.sc) || (parseInt(a.n, 10) - parseInt(b.n, 10)));

    const superX3 = ranked.slice(0, 3).map(x => x.n);
    const superX2 = ranked.slice(3, 10).map(x => x.n);
    const superX1 = ranked.slice(10, 20).map(x => x.n);

    // Đề Dynamic Governor + Cắt Lót X1 (Bayes20): giữ nguyên X3/X2, cắt X1 lọt Top 20 loại trừ Bayesian v2
    const govPrunedX1 = govX1.filter(n => !bayes20Set.has(n));
    const govRemovedX1 = govX1.filter(n => bayes20Set.has(n));

    return {
        superFusion: { x3: superX3, x2: superX2, x1: superX1, all: [...superX3, ...superX2, ...superX1] },
        govPruneBayes20: { x3: govX3, x2: govX2, x1: govPrunedX1, removed: govRemovedX1, all: [...new Set([...govX3, ...govX2, ...govPrunedX1])] }
    };
}

function evalTieredDe(x3, x2, x1, actualSpecial) {
    const s3 = new Set(x3);
    const s2 = new Set(x2.filter(n => !s3.has(n)));
    const s1 = new Set(x1.filter(n => !s3.has(n) && !s2.has(n)));
    const stakeK = s3.size * 3000 + s2.size * 2000 + s1.size * 1000;
    let payoutK = 0;
    let hitTier = null;
    if (s3.has(actualSpecial)) { payoutK = 3 * 84000; hitTier = 'X3'; }
    else if (s2.has(actualSpecial)) { payoutK = 2 * 84000; hitTier = 'X2'; }
    else if (s1.has(actualSpecial)) { payoutK = 1 * 84000; hitTier = 'X1'; }
    const profitK = payoutK - stakeK;
    return {
        played: stakeK > 0,
        isHit: payoutK > 0,
        hitTier,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        payoutM: round1(payoutK / 1000),
        profitM: round1(profitK / 1000)
    };
}

function evalLoBayes15(nums15 = [], prizes27 = []) {
    const list = (nums15 || []).map(pad2);
    const p27Count = {};
    for (const p of (prizes27 || [])) {
        p27Count[p] = (p27Count[p] || 0) + 1;
    }
    let hits = 0;
    const hitNumbers = [];
    const hitCounts = {};
    for (const n of list) {
        const c = p27Count[n] || 0;
        if (c > 0) {
            hits += c;
            hitNumbers.push(n);
            hitCounts[n] = c;
        }
    }
    const stakeK = list.length * 2200; // 15 số × 2.2M = 33M
    const payoutK = hits * 8000;       // 8M / 1 nháy
    const profitK = payoutK - stakeK;
    return {
        played: list.length > 0,
        numbers: list,
        hits,
        hitNumbers,
        hitCounts,
        isHit: hits > 0,
        isWin: profitK > 0,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        payoutM: round1(payoutK / 1000),
        profitM: round1(profitK / 1000)
    };
}

function summarizeDeRows(rows = []) {
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    let wins = 0, hitDays = 0, totalHits = 0, stakeK = 0, payoutK = 0, eq = 0, peak = 0, maxDD = 0;
    let curLossStreak = 0, maxLossStreak = 0;
    for (const r of active) {
        stakeK += r.stakeK;
        payoutK += r.payoutK;
        const p = r.payoutK - r.stakeK;
        eq += p;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (p > 0) {
            wins++;
            curLossStreak = 0;
        } else {
            curLossStreak++;
            if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
        }
        if (r.isHit) hitDays++;
        totalHits += Number(r.hits ?? (r.isHit ? 1 : 0));
    }
    const profitK = payoutK - stakeK;
    return {
        days,
        wins,
        hitDays,
        totalHits,
        avgHits: days ? round2(totalHits / days) : 0,
        winRate: days ? round1((wins / days) * 100) : 0,
        hitRate: days ? round1((hitDays / days) * 100) : 0,
        lb95: round1(wilsonLowerBound(wins, days) * 100),
        avgStakeM: days ? round1((stakeK / days) / 1000) : 0,
        stakeM: round1(stakeK / 1000),
        payoutM: round1(payoutK / 1000),
        profitM: round1(profitK / 1000),
        roi: stakeK ? round1((profitK / stakeK) * 100) : 0,
        maxDDM: round1(maxDD / 1000),
        maxLossStreak,
        curLossStreak
    };
}

let _cachedReport = null;
let _cachedRawLen = 0;

/**
 * Báo cáo toàn diện v2: Chuỗi cơ bản tuyến tính + Tầng Loại Trừ Chính Xác Cao + Kết hợp Best Methods.
 */
async function getBasicLinearStreakSignalsReport(options = {}) {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    if (_cachedReport && _cachedRawLen === raw.length && !options.force) {
        return _cachedReport;
    }

    const draws = raw
        .map(row => {
            const iso = row.isoDate || (row.date ? row.date.split('/').reverse().join('-') : null);
            const sp = pad2(row.special ?? row.giaiDacBiet ?? '');
            if (!iso || !/^\d{2}$/.test(sp)) return null;
            return {
                iso: String(iso).slice(0, 10),
                date: row.date || iso,
                special: sp,
                prizes27: extract27FromRaw(row),
                attr: ATTRS[sp]
            };
        })
        .filter(Boolean)
        .sort((a, b) => a.iso.localeCompare(b.iso));

    if (draws.length < 100) {
        return { success: false, error: 'Insufficient historical draws' };
    }

    let dtgReport = null;
    try {
        dtgReport = await getDeTinhGonReportAsync({ forceRefresh: Boolean(options.force) });
    } catch (_) {}
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const pit = createPitTracker();
    const WARMUP = 600;

    const bucketStats = {
        S: { label: 'Hạng S · Chạm kỷ lục 20 năm / Siêu hiếm (≤0.3/năm)', total: 0, broken: 0, pTheoSum: 0 },
        A: { label: 'Hạng A · Sát kỷ lục / Rất hiếm (≥78% KL)', total: 0, broken: 0, pTheoSum: 0 },
        B: { label: 'Hạng B · Cận kỷ lục (65% – 77% KL)', total: 0, broken: 0, pTheoSum: 0 },
        BOUNDARY: { label: 'Chạm biên tuyến tính (0 số nối · Không wrap 9→0)', total: 0, broken: 0, pTheoSum: 0 }
    };

    const initExclAcc = () => ({
        tierS_dyn: { label: 'Cấm Địa Tier-S (Động)', days: 0, safe: 0, sumK: 0 },
        tierSA_dyn: { label: 'Loại Chuỗi Hẹp Tier S+A (Động)', days: 0, safe: 0, sumK: 0 },
        bayes_15: { label: 'Top 15 Loại Bayesian v2', days: 0, safe: 0, sumK: 0 },
        bayes_20: { label: 'Top 20 Loại Bayesian v2', days: 0, safe: 0, sumK: 0 },
        axis_20: { label: 'Top 20 Loại Khử Trùng Trục', days: 0, safe: 0, sumK: 0 },
        bayes_36: { label: 'Top 36 Loại (Giữ 64s)', days: 0, safe: 0, sumK: 0 }
    });
    const exclOOS = initExclAcc();
    const excl2026 = initExclAcc();
    const addExcl = (acc, k, list, actual) => {
        if (!list.length) return;
        acc[k].days++;
        acc[k].sumK += list.length;
        if (!list.includes(actual)) acc[k].safe++;
    };

    const tierStatsOOS = {
        SUPER_GOOD: { days: 0, hit50: 0, hit64: 0, hit70: 0 },
        GOOD: { days: 0, hit50: 0, hit64: 0, hit70: 0 },
        INSUFFICIENT: { days: 0, hit50: 0, hit64: 0, hit70: 0 }
    };
    const tierStats2026 = {
        SUPER_GOOD: { days: 0, hit50: 0, hit64: 0, hit70: 0 },
        GOOD: { days: 0, hit50: 0, hit64: 0, hit70: 0 },
        INSUFFICIENT: { days: 0, hit50: 0, hit64: 0, hit70: 0 }
    };

    const fusion2026 = {
        de_gov_base: [],
        de_super_fusion_tiered: [],
        de_gov_prune_x1_bayes20: [],
        de_gov_prune_tierS: [],
        de_union_base: [],
        de_union_prune_x1_bayes15: [],
        lo_bayes_15: []
    };

    const settledLedger = [];

    for (let idx = 0; idx < draws.length - 1; idx++) {
        const nextDraw = draws[idx + 1];
        const yearsElapsed = (idx + 1) / 365;
        const ongoing = extractOngoingLinearStreaks(draws, idx);
        const evalDay = scoreDaySignals(ongoing, pit, yearsElapsed);

        if (idx >= WARMUP) {
            const h50 = evalDay.keep50.includes(nextDraw.special);
            const h64 = evalDay.keep64.includes(nextDraw.special);
            const h70 = evalDay.keep70.includes(nextDraw.special);

            const tOos = tierStatsOOS[evalDay.tier];
            tOos.days++;
            if (h50) tOos.hit50++;
            if (h64) tOos.hit64++;
            if (h70) tOos.hit70++;

            addExcl(exclOOS, 'tierS_dyn', evalDay.tierSNarrowList, nextDraw.special);
            addExcl(exclOOS, 'tierSA_dyn', evalDay.tierSANarrowList, nextDraw.special);
            addExcl(exclOOS, 'bayes_15', evalDay.exclBayes15, nextDraw.special);
            addExcl(exclOOS, 'bayes_20', evalDay.exclBayes20, nextDraw.special);
            addExcl(exclOOS, 'axis_20', evalDay.exclAxis20, nextDraw.special);
            addExcl(exclOOS, 'bayes_36', evalDay.exclude36, nextDraw.special);

            for (const s of evalDay.signals) {
                const b = bucketStats[s.exclTier];
                if (b) {
                    b.total++;
                    if (!s.contNums.includes(nextDraw.special)) b.broken++;
                    b.pTheoSum += (1 - s.pStep);
                }
            }

            let superRow = null;
            let govPrunedRow = null;
            const loBayes15Row = evalLoBayes15(evalDay.exclBayes15 || [], nextDraw.prizes27 || []);
            if (nextDraw.iso >= '2026-01-01') {
                fusion2026.lo_bayes_15.push({ date: nextDraw.iso, ...loBayes15Row });
                const t26 = tierStats2026[evalDay.tier];
                t26.days++;
                if (h50) t26.hit50++;
                if (h64) t26.hit64++;
                if (h70) t26.hit70++;

                addExcl(excl2026, 'tierS_dyn', evalDay.tierSNarrowList, nextDraw.special);
                addExcl(excl2026, 'tierSA_dyn', evalDay.tierSANarrowList, nextDraw.special);
                addExcl(excl2026, 'bayes_15', evalDay.exclBayes15, nextDraw.special);
                addExcl(excl2026, 'bayes_20', evalDay.exclBayes20, nextDraw.special);
                addExcl(excl2026, 'axis_20', evalDay.exclAxis20, nextDraw.special);
                addExcl(excl2026, 'bayes_36', evalDay.exclude36, nextDraw.special);

                const dtg = dtgMap.get(nextDraw.iso);
                if (dtg) {
                    const isSkill = Boolean(dtg.governor?.isSkill);
                    const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                    const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                    const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                    const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                    const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                    const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);

                    const sel = buildSuperFusionSelection(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalDay);
                    const baseGovEval = evalTieredDe(govX3, govX2, govX1, nextDraw.special);
                    const superEval = evalTieredDe(sel.superFusion.x3, sel.superFusion.x2, sel.superFusion.x1, nextDraw.special);
                    const govPrune20Eval = evalTieredDe(sel.govPruneBayes20.x3, sel.govPruneBayes20.x2, sel.govPruneBayes20.x1, nextDraw.special);

                    const tierSSet = new Set(evalDay.tierSNarrowList);
                    const g3S = govX3.filter(n => !tierSSet.has(n));
                    const g2S = [...govX2.filter(n => !tierSSet.has(n)), ...govX3.filter(n => tierSSet.has(n))];
                    const g1S = [...govX1.filter(n => !tierSSet.has(n)), ...govX2.filter(n => tierSSet.has(n))];
                    const govTierSEval = evalTieredDe(g3S, g2S, g1S, nextDraw.special);

                    const uX2 = (dtg.consensus?.intersect || []).map(pad2);
                    const uX1 = (dtg.consensus?.nonIntersect || []).map(pad2);
                    const b15Set = new Set(evalDay.exclBayes15);
                    const uBaseEval = evalTieredDe([], uX2, uX1, nextDraw.special);
                    const uPruneEval = evalTieredDe([], uX2, uX1.filter(n => !b15Set.has(n)), nextDraw.special);

                    fusion2026.de_gov_base.push({ date: nextDraw.iso, ...baseGovEval });
                    fusion2026.de_super_fusion_tiered.push({ date: nextDraw.iso, ...superEval });
                    fusion2026.de_gov_prune_x1_bayes20.push({ date: nextDraw.iso, ...govPrune20Eval });
                    fusion2026.de_gov_prune_tierS.push({ date: nextDraw.iso, ...govTierSEval });
                    fusion2026.de_union_base.push({ date: nextDraw.iso, ...uBaseEval });
                    fusion2026.de_union_prune_x1_bayes15.push({ date: nextDraw.iso, ...uPruneEval });

                    superRow = { ...superEval, ...sel.superFusion };
                    govPrunedRow = { ...govPrune20Eval, ...sel.govPruneBayes20 };
                }
            }

            if (nextDraw.iso >= '2025-01-01') {
                const excl15Safe = !evalDay.exclBayes15.includes(nextDraw.special);
                const exclTierSSafe = evalDay.tierSNarrowList.length ? !evalDay.tierSNarrowList.includes(nextDraw.special) : null;
                settledLedger.push({
                    date: nextDraw.iso,
                    actualSpecial: nextDraw.special,
                    tier: evalDay.tier,
                    tierLabel: evalDay.tierLabel,
                    signalScore: evalDay.signalScore,
                    tierSCount: evalDay.tierSCount,
                    tierACount: evalDay.tierACount,
                    atOrNearRecordCount: evalDay.atOrNearRecordCount,
                    strongSignalCount: evalDay.strongSignalCount,
                    topSignalTitle: evalDay.signals[0]?.title || '--',
                    topSignalLength: evalDay.signals[0]?.length || 0,
                    topSignalRecord: evalDay.signals[0]?.pitRecord || 0,
                    hit50: h50,
                    hit64: h64,
                    hit70: h70,
                    excl15Safe,
                    exclTierSSafe,
                    profit50M: h50 ? (84 - 50) : -50,
                    profit64M: h64 ? (84 - 64) : -64,
                    keep50: evalDay.keep50,
                    keep64: evalDay.keep64,
                    exclude15: evalDay.exclBayes15,
                    excludeTierS: evalDay.tierSNarrowList,
                    exclude36: evalDay.exclude36,
                    superFusion: superRow,
                    govPruneBayes20: govPrunedRow,
                    loBayes15: loBayes15Row,
                    prizes27: nextDraw.prizes27 || []
                });
            }
        }

        // Strict PIT update AFTER evaluating nextDraw
        updatePitTracker(pit, ongoing, nextDraw.special, draws[idx].iso);
    }

    // Forecast for NEXT draw (strictly using all draws up to latestIdx)
    const latestIdx = draws.length - 1;
    const todayOngoing = extractOngoingLinearStreaks(draws, latestIdx);
    const todaySignal = scoreDaySignals(todayOngoing, pit, draws.length / 365);

    // Best-Methods Fusion forecast for NEXT draw
    const dtgToday = dtgReport?.today || {};
    const isSkillToday = Boolean(dtgToday.governor?.isSkill);
    const govCfgToday = dtgToday.governor?.activeConfig || {};
    const govX3Today = isSkillToday ? (govCfgToday.x3 || []).map(pad2) : [];
    const govX2Today = isSkillToday ? (govCfgToday.x2 || []).map(pad2) : [];
    const govX1Today = isSkillToday
        ? (govCfgToday.x1 || []).map(pad2)
        : (govCfgToday.x1 || dtgToday.sweetSpot?.pool15 || []).map(pad2);
    const coreToday = (dtgToday.consensus?.core_intersect?.numbers || dtgToday.consensus?.intersect || []).map(pad2);
    const paBX2Today = (dtgToday.triCore?.paB?.x2 || []).map(pad2);
    const paBX1Today = (dtgToday.triCore?.paB?.x1 || []).map(pad2);
    const todayFusionSel = buildSuperFusionSelection(govX3Today, govX2Today, govX1Today, coreToday, paBX2Today, paBX1Today, todaySignal);

    const recordCatalog = [...pit.keyMax.entries()]
        .map(([key, maxLength]) => {
            const meta = pit.keyMeta.get(key) || {};
            const activeMatch = todaySignal.signals.find(s => s.key === key);
            const emp = pit.keyBrokenStats.get(key) || { total: 0, broken: 0 };
            return {
                key,
                title: meta.title || key,
                category: meta.category || 'Khác',
                axisLabel: meta.axisLabel || '',
                maxLength,
                maxDate: pit.keyRecDate.get(key) || '',
                currentLength: activeMatch ? activeMatch.length : 0,
                ratioToRecord: activeMatch ? activeMatch.ratioToRecord : 0,
                exclTier: activeMatch ? activeMatch.exclTier : null,
                empiricalBreakRate: emp.total > 0 ? round2(emp.broken / emp.total) : null,
                empiricalSamples: emp.total
            };
        })
        .sort((a, b) => b.maxLength - a.maxLength || b.ratioToRecord - a.ratioToRecord);

    const formatTierSummary = (stats) => {
        const res = {};
        for (const [k, v] of Object.entries(stats)) {
            res[k] = {
                days: v.days,
                hit50Rate: v.days ? round2((v.hit50 / v.days) * 100) : 0,
                hit64Rate: v.days ? round2((v.hit64 / v.days) * 100) : 0,
                hit64LB95: v.days ? round2(wilsonLowerBound(v.hit64, v.days) * 100) : 0,
                hit70Rate: v.days ? round2((v.hit70 / v.days) * 100) : 0
            };
        }
        return res;
    };

    const formatExclSummary = (acc) => Object.entries(acc).map(([key, v]) => {
        const avgExcl = v.days ? v.sumK / v.days : 0;
        const accPct = v.days ? (v.safe / v.days) * 100 : 0;
        const expPct = 100 - avgExcl;
        return {
            key,
            label: v.label,
            days: v.days,
            avgExcluded: round1(avgExcl),
            accuracyPct: round2(accPct),
            expectedPct: round2(expPct),
            liftPct: round2(accPct - expPct),
            wilson95LowerPct: v.days ? round2(wilsonLowerBound(v.safe, v.days) * 100) : 0
        };
    });

    const calibrationSummary = Object.entries(bucketStats).map(([key, b]) => ({
        key,
        label: b.label,
        samples: b.total,
        observedBreakPct: b.total ? round2((b.broken / b.total) * 100) : 0,
        theoreticalBreakPct: b.total ? round2((b.pTheoSum / b.total) * 100) : 0,
        wilson95LowerPct: b.total ? round2(wilsonLowerBound(b.broken, b.total) * 100) : 0
    }));

    const buildFusionWindow = (filterFn) => ({
        deGovBase: summarizeDeRows(fusion2026.de_gov_base.filter(filterFn)),
        deSuperFusionTiered: summarizeDeRows(fusion2026.de_super_fusion_tiered.filter(filterFn)),
        deGovPruneX1Bayes20: summarizeDeRows(fusion2026.de_gov_prune_x1_bayes20.filter(filterFn)),
        deGovPruneTierS: summarizeDeRows(fusion2026.de_gov_prune_tierS.filter(filterFn)),
        deUnionBase: summarizeDeRows(fusion2026.de_union_base.filter(filterFn)),
        deUnionPruneX1Bayes15: summarizeDeRows(fusion2026.de_union_prune_x1_bayes15.filter(filterFn)),
        loBayes15: summarizeDeRows(fusion2026.lo_bayes_15.filter(filterFn))
    });

    _cachedRawLen = raw.length;
    _cachedReport = {
        success: true,
        version: 'v3-linear-bayesian-fusion-lo15',
        generatedAt: new Date().toISOString(),
        latestDataDate: draws[latestIdx].iso,
        latestSpecial: draws[latestIdx].special,
        targetDate: addOneDayIso(draws[latestIdx].iso),
        totalDrawsAnalyzed: draws.length,
        linearRuleNote: 'v2 Tuyến tính thuần (KHÔNG vòng tròn 9→0 hay 0→9) · Bổ sung Chạm, 15 Bộ Đề, Tổng TT, Kép Bằng/Lệch/Âm/Sát, Chia 3, Lặp/Lộn & Tiến-Lùi cách 1 ngày · Loại trừ Bayesian Log-Survival.',
        todaySignal: {
            targetDate: addOneDayIso(draws[latestIdx].iso),
            sourceDataDate: draws[latestIdx].iso,
            tier: todaySignal.tier,
            tierLabel: todaySignal.tierLabel,
            signalScore: todaySignal.signalScore,
            tierSCount: todaySignal.tierSCount,
            tierACount: todaySignal.tierACount,
            atOrNearRecordCount: todaySignal.atOrNearRecordCount,
            rareGeometricCount: todaySignal.rareGeometricCount,
            strongSignalCount: todaySignal.strongSignalCount,
            boundaryCount: todaySignal.boundaryCount,
            activeCount: todaySignal.activeCount,
            tierSNarrowList: todaySignal.tierSNarrowList,
            tierSANarrowList: todaySignal.tierSANarrowList,
            exclBayes15: todaySignal.exclBayes15,
            exclBayes20: todaySignal.exclBayes20,
            exclAxis20: todaySignal.exclAxis20,
            keep50: todaySignal.keep50,
            keep64: todaySignal.keep64,
            exclude36: todaySignal.exclude36,
            topExcludedDetailed: todaySignal.topExcludedDetailed,
            ongoingStreaks: todaySignal.signals.slice(0, 50),
            bestMethodsFusion: {
                superFusionTiered: {
                    label: '🏆 Siêu Dàn Đề Hội Tụ Phân Tầng 20s (X3/X2/X1)',
                    stakeM: 33,
                    ...todayFusionSel.superFusion
                },
                govPruneX1Bayes20: {
                    label: '🔥 Đề Dynamic Governor + Cắt Lót X1 (Bayes20)',
                    mode: isSkillToday ? 'SKILL' : 'NORMAL',
                    stakeM: todayFusionSel.govPruneBayes20.x3.length * 3 + todayFusionSel.govPruneBayes20.x2.length * 2 + todayFusionSel.govPruneBayes20.x1.length,
                    ...todayFusionSel.govPruneBayes20
                },
                coreIntersect5Ai: coreToday,
                loBayes15: {
                    label: '🎲 Lô Phẳng 15s Top 15 Loại Bayesian v2 (2.2M/con)',
                    numbers: todaySignal.exclBayes15 || [],
                    unitM: 2.2,
                    payoutPerHitM: 8,
                    stakeM: round1((todaySignal.exclBayes15 || []).length * 2.2)
                }
            }
        },
        historicalResearch: {
            oosDays: draws.length - WARMUP - 1,
            calibrationByRecordLevel: calibrationSummary,
            exclusionAccuracyOOS: formatExclSummary(exclOOS),
            exclusionAccuracy2026: formatExclSummary(excl2026),
            tierSummaryOOS: formatTierSummary(tierStatsOOS),
            tierSummary2026: formatTierSummary(tierStats2026),
            bestMethodsFusion2026: buildFusionWindow(() => true),
            bestMethodsFusionLive: buildFusionWindow(r => r.date >= LIVE_START_DATE),
            report15Years: REPORT_15Y_SUMMARY
        },
        recordCatalog,
        settledLedger
    };

    return _cachedReport;
}

module.exports = {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals,
    buildSuperFusionSelection,
    getBasicLinearStreakSignalsReport
};
