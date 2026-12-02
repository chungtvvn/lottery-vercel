/**
 * NGHIÊN CỨU NÂNG CẤP v2: CHUỖI CƠ BẢN TUYẾN TÍNH (KHÔNG WRAP 9->0)
 *   - Mở rộng đầy đủ dạng cơ bản tuyến tính: Đầu, Đít, Chạm, Bộ 15 hệ, Tổng TT/Mới, Hiệu,
 *     Chẵn/Lẻ, To/Nhỏ, Chia 3, Kép Bằng/Lệch/Âm/Sát Kép, Số 2 chữ số Tiến/Lùi/Lộn, Tiến-Lùi Cách 1 Ngày.
 *   - Tính toán Drop-off thực nghiệm, tần suất vượt kỷ lục (exposureFreqPerYear) & phân hạng Tier S / A / B.
 *   - So sánh 4 cơ chế loại trừ Strict-PIT (v1 vs Narrow-First vs Bayesian Log-Survival vs Axis-Dedup)
 *     trên OOS 20 năm (2007-2026: 7,031 kỳ), Toàn niên 2026 (332 kỳ) và Thực chiến Live (28/08/2026+).
 *   - Kiểm chứng kết hợp loại trừ v2 + hạ bậc mềm (Soft Downgrade) + Siêu Dàn Hội Tụ với các phương pháp
 *     tốt nhất (Đề Dynamic Governor, TriCore, Đề Hạt Nhân, Semantic Resonance 36s/40s, Lô 5AI & Top 7).
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');
const { buildSemanticResonanceSuiteAdvisor } = require('../lib/services/semanticResonanceSuiteAdvisorService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { backtestDynamicLo5AiYear } = require('../lib/services/ai5DynamicLoEngine');

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const KEP_AM_SET = new Set(['07', '70', '14', '41', '29', '92', '36', '63', '58', '85']);

function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }

function wilsonLowerBound(hits, total, z = 1.96) {
    if (!total || hits <= 0) return 0;
    const p = hits / total;
    const z2 = z * z;
    const denom = 1 + z2 / total;
    const center = p + z2 / (2 * total);
    const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
    return Math.max(0, (center - margin) / denom);
}

// 15 Bộ Đề Chuẩn (bóng dương: d <-> (d+5)%10)
function getBoKey(dau, dit) {
    const a = dau % 5;
    const b = dit % 5;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return `Bộ ${lo}${hi}`;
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
    const isKepBang = dau === dit;
    const isKepLech = hieu === 5;
    const isSatKep = hieu === 1;
    const isKepAm = KEP_AM_SET.has(numStr);
    const bo = getBoKey(dau, dit);
    const mirror = `${dit}${dau}`;
    return {
        numStr, n, dau, dit, tongMoi, tongTT, hieu,
        numEven, dauEven, ditEven,
        parity4: `${dauEven ? 'C' : 'L'}${ditEven ? 'C' : 'L'}`,
        numBig, dauBig, ditBig,
        size4: `${dauBig ? 'T' : 'N'}${ditBig ? 'T' : 'N'}`,
        tongEven, isKepBang, isKepLech, isSatKep, isKepAm,
        dauMod3: dau % 3, ditMod3: dit % 3, tongMod3: tongMoi % 3,
        bo, mirror
    };
}

const ATTRS = Object.fromEntries(ALL_NUMBERS.map(s => [s, buildAttrs(s)]));

// Precompute number sets for fast O(1) lookup
const MATCH_CACHE = new Map();
function numbersMatching(cacheKey, fn) {
    if (MATCH_CACHE.has(cacheKey)) return MATCH_CACHE.get(cacheKey);
    const arr = ALL_NUMBERS.filter(s => fn(ATTRS[s]));
    MATCH_CACHE.set(cacheKey, arr);
    return arr;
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
    { id: 'kep_bang', label: 'Kép bằng', axisGroup: 'kep', test: a => a.isKepBang, minRep: 2, minAlt: 2 },
    { id: 'kep_lech', label: 'Kép lệch', axisGroup: 'kep', test: a => a.isKepLech, minRep: 2, minAlt: 2 },
    { id: 'sat_kep', label: 'Sát kép', axisGroup: 'kep', test: a => a.isSatKep, minRep: 2, minAlt: 3 },
    { id: 'kep_am', label: 'Kép âm', axisGroup: 'kep', test: a => a.isKepAm, minRep: 2, minAlt: 2 }
];

function extractOngoingLinearStreaksV2(draws, idx) {
    const active = [];
    const curAttr = draws[idx].attr;

    // 1. Binary consecutive & ABAB
    for (const grp of BINARY_GROUPS) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) === curState) repLen++;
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
                length: repLen,
                pStep,
                pRun: Math.pow(pStep, repLen),
                contNums,
                isLinearBoundary: false
            });
        }

        let abLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) !== grp.get(draws[i + 1].attr)) abLen++;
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
                length: abLen,
                pStep,
                pRun: Math.pow(pStep, abLen),
                contNums,
                isLinearBoundary: false
            });
        }
    }

    // 2. Categorical narrow/medium forms (Đầu, Đít, Bộ 15 hệ, Tổng TT, Hiệu, Dạng 4 cửa, Chia 3)
    for (const grp of CATEGORICAL_GROUPS) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) === curState) repLen++;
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
                length: repLen,
                pStep,
                pRun: Math.pow(pStep, repLen),
                contNums,
                isLinearBoundary: false
            });
        }

        // Về so le cách 1 ngày (A - !A - A - !A -> kỳ tới chờ A)
        if (idx >= 2) {
            const prev1State = grp.get(draws[idx - 1].attr);
            if (prev1State !== curState) {
                let altHits = 0;
                let pos = idx - 1;
                let expectA = true;
                while (pos >= 0) {
                    const st = grp.get(draws[pos].attr);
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
                        length: altHits,
                        pStep,
                        pRun: Math.pow(pStep * (1 - pStep), altHits - 1) * pStep,
                        contNums,
                        isLinearBoundary: false
                    });
                }
            }
        }
    }

    // 3. Chạm (0..9, 19 số) — check the 1 or 2 digits present in curAttr & prev1Attr
    const curDigits = curAttr.dau === curAttr.dit ? [curAttr.dau] : [curAttr.dau, curAttr.dit];
    for (const d of curDigits) {
        let cLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            const a = draws[i].attr;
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
                length: cLen,
                pStep: 0.19,
                pRun: Math.pow(0.19, cLen),
                contNums,
                isLinearBoundary: false
            });
        }
    }
    if (idx >= 2) {
        const p1 = draws[idx - 1].attr;
        const prevDigits = p1.dau === p1.dit ? [p1.dau] : [p1.dau, p1.dit];
        for (const d of prevDigits) {
            if (curAttr.dau === d || curAttr.dit === d) continue;
            let altHits = 0, pos = idx - 1, expectA = true;
            while (pos >= 0) {
                const a = draws[pos].attr;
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
                    length: altHits,
                    pStep: 0.19,
                    pRun: Math.pow(0.19 * 0.81, altHits - 1) * 0.19,
                    contNums,
                    isLinearBoundary: false
                });
            }
        }
    }

    // 4. Special sets (Kép bằng, Kép lệch, Sát kép, Kép âm) & Exact repeat / Mirror repeat
    for (const sp of SPECIAL_SETS) {
        if (sp.test(curAttr)) {
            let kLen = 1;
            for (let i = idx - 1; i >= 0 && sp.test(draws[i].attr); i--) kLen++;
            if (kLen >= sp.minRep) {
                const contNums = numbersMatching(`sp:${sp.id}`, sp.test);
                const pStep = contNums.length / 100;
                active.push({
                    key: `rep:${sp.id}`,
                    family: `rep_${sp.id}`,
                    axisGroup: sp.axisGroup,
                    title: `${sp.label} về liên tiếp`,
                    category: 'Kép / Đặc biệt',
                    length: kLen,
                    pStep,
                    pRun: Math.pow(pStep, kLen),
                    contNums,
                    isLinearBoundary: false
                });
            }
        }
    }
    // Lặp nguyên con / Lặp cặp lộn ab↔ba (siêu hẹp 1-2 số, pBreak 98%-99%!)
    if (idx >= 1) {
        const prevSp = draws[idx - 1].special;
        if (prevSp === curAttr.numStr) {
            let exactLen = 2;
            for (let i = idx - 2; i >= 0 && draws[i].special === curAttr.numStr; i--) exactLen++;
            active.push({
                key: 'rep:exact_so',
                family: 'rep_exact_so',
                axisGroup: 'so',
                title: `Đề lặp nguyên con ${curAttr.numStr}`,
                category: 'Số lặp / Lộn',
                length: exactLen,
                pStep: 0.01,
                pRun: Math.pow(0.01, exactLen),
                contNums: [curAttr.numStr],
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
                length: 2,
                pStep: pairNums.length / 100,
                pRun: Math.pow(pairNums.length / 100, 2),
                contNums: pairNums,
                isLinearBoundary: false
            });
        }
    }

    // 5. Linear numeric axes (STRICTLY LINEAR — NO 9->0 or 0->9 wrap!)
    for (const axis of LINEAR_AXES) {
        const curVal = axis.get(curAttr);

        // 5a. Tiến liên tiếp
        let incLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (axis.get(draws[i + 1].attr) > axis.get(draws[i].attr)) incLen++;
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
                length: incLen,
                pStep,
                pRun: Math.max(1e-6, pStep * Math.pow(0.45, incLen - 1)),
                contNums,
                isLinearBoundary: contNums.length === 0
            });
        }

        // 5b. Lùi liên tiếp
        let decLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (axis.get(draws[i + 1].attr) < axis.get(draws[i].attr)) decLen++;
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
                length: decLen,
                pStep,
                pRun: Math.max(1e-6, pStep * Math.pow(0.45, decLen - 1)),
                contNums,
                isLinearBoundary: contNums.length === 0
            });
        }

        // 5c. Tiến đều / Lùi đều (fixed step != 0, NO wrap) — cho các trục nhỏ (đầu, đít, hiệu, tổng)
        if (axis.id !== 'so' && idx >= 2) {
            const prev1 = axis.get(draws[idx - 1].attr);
            const delta = curVal - prev1;
            if (delta !== 0) {
                let uniLen = 2;
                for (let i = idx - 2; i >= 0; i--) {
                    if (axis.get(draws[i + 1].attr) - axis.get(draws[i].attr) === delta) uniLen++;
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
                        length: uniLen,
                        pStep,
                        pRun: Math.pow(0.1, uniLen - 1),
                        contNums,
                        isLinearBoundary: !valid
                    });
                }
            }
        }

        // 5d. Tiến-Lùi So Le tuyến tính
        if (idx >= 2) {
            let altLen = 1, expectedSign = null;
            for (let i = idx - 1; i >= 0; i--) {
                const diff = axis.get(draws[i + 1].attr) - axis.get(draws[i].attr);
                if (diff === 0) break;
                const sign = diff > 0 ? 1 : -1;
                if (expectedSign === null) { expectedSign = -sign; altLen = 2; }
                else if (sign === expectedSign) { altLen++; expectedSign = -sign; }
                else break;
            }
            if (altLen >= 4) {
                const lastDiff = curVal - axis.get(draws[idx - 1].attr);
                const nextSign = lastDiff > 0 ? -1 : 1;
                const contNums = numbersMatching(`${nextSign > 0 ? 'gt' : 'lt'}:${axis.id}:${curVal}`, a => (axis.get(a) - curVal) * nextSign > 0);
                const pStep = contNums.length / 100;
                active.push({
                    key: `tienlui_sole:${axis.id}`,
                    family: `tienlui_sole_${axis.id}`,
                    axisGroup: axis.axisGroup,
                    title: `${axis.label} Tiến-Lùi so le (tuyến tính)`,
                    category: 'Tiến-Lùi so le',
                    length: altLen,
                    pStep,
                    pRun: Math.pow(0.45, altLen - 1),
                    contNums,
                    isLinearBoundary: contNums.length === 0
                });
            }
        }

        // 5e. NEW v2: Tiến/Lùi CÁCH 1 NGÀY (So Le Tiến / Lùi — kết thúc ở idx-1, kỳ tới D = idx+1 nối nhịp cách 1 ngày!)
        if (axis.id !== 'so' && idx >= 3) {
            const anchorVal = axis.get(draws[idx - 1].attr);
            let skipInc = 1;
            for (let p = idx - 1; p >= 2; p -= 2) {
                if (axis.get(draws[p].attr) > axis.get(draws[p - 2].attr)) skipInc++;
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
                    length: skipInc,
                    pStep,
                    pRun: Math.max(1e-6, pStep * Math.pow(0.45, skipInc - 1)),
                    contNums,
                    isLinearBoundary: contNums.length === 0
                });
            }

            let skipDec = 1;
            for (let p = idx - 1; p >= 2; p -= 2) {
                if (axis.get(draws[p].attr) < axis.get(draws[p - 2].attr)) skipDec++;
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
                    length: skipDec,
                    pStep,
                    pRun: Math.max(1e-6, pStep * Math.pow(0.45, skipDec - 1)),
                    contNums,
                    isLinearBoundary: contNums.length === 0
                });
            }
        }
    }

    return active;
}

/**
 * Evaluate Strict-PIT hazard, record tier & 4 exclusion rankers for day D using ONLY pre-D trackers.
 */
function evaluateDayV2(ongoing, pit, yearsElapsed) {
    const scored = ongoing.map(s => {
        const keyRec = pit.keyMax.get(s.key) || 0;
        const famRec = pit.famMax.get(s.family) || 0;
        const refRec = keyRec || famRec;
        const gapToRec = refRec > 0 ? refRec - s.length : 99;
        const ratio = refRec > 0 ? s.length / refRec : 0;

        // Exact PIT conditional survival stats at length L for family and key
        const famLenKey = `${s.family}:${s.length}`;
        const keyLenKey = `${s.key}:${s.length}`;
        const fStat = pit.famLen.get(famLenKey) || { seen: 0, broke: 0 };
        const kStat = pit.keyLen.get(keyLenKey) || { seen: 0, broke: 0 };

        const pBreakTheo = 1 - s.pStep;
        // Beta-Binomial / Laplace smoothed empirical break rate (prior strength 12)
        const priorN = 12;
        const empBreakRate = (fStat.broke + priorN * pBreakTheo) / (fStat.seen + priorN);
        const keyContinued = Math.max(0, kStat.seen - kStat.broke);
        const famContinued = Math.max(0, fStat.seen - fStat.broke);
        const exposureFreqPerYear = yearsElapsed > 0.5 ? (famContinued / yearsElapsed) : 99;
        const zeroExtHistory = (keyRec >= 2 && s.length >= keyRec) || (kStat.seen >= 2 && keyContinued === 0);

        // Exclusion Tiering (Tier S / A / B / C)
        let exclTier = 'C';
        let pts = 0;
        if (s.isLinearBoundary) {
            exclTier = 'BOUNDARY';
        } else {
            const isNarrow = s.contNums.length > 0 && s.contNums.length <= 25;
            if ((keyRec >= 2 && s.length >= keyRec) || (gapToRec <= 1 && exposureFreqPerYear <= 0.30 && isNarrow)) {
                exclTier = 'S';
                pts += 3.5;
            } else if (gapToRec === 1 || (ratio >= 0.78 && isNarrow) || (s.pRun <= 0.015 && pBreakTheo >= 0.80)) {
                exclTier = 'A';
                pts += 2.2;
            } else if (ratio >= 0.65 || s.pRun <= 0.035) {
                exclTier = 'B';
                pts += 1.0;
            }
            if (isNarrow && pBreakTheo >= 0.85) pts += 0.8;
            if (zeroExtHistory) pts += 1.0;
        }

        // Empirical edge over theoretical break
        const empEdge = empBreakRate - pBreakTheo;

        return {
            ...s,
            pitRecord: keyRec,
            pitFamilyRecord: famRec,
            gapToRec,
            ratio,
            pBreakTheo,
            empBreakRate,
            empEdge,
            exposureFreqPerYear,
            zeroExtHistory,
            exclTier,
            pts
        };
    });

    const nonBoundary = scored.filter(s => !s.isLinearBoundary);
    const tierS = nonBoundary.filter(s => s.exclTier === 'S');
    const tierA = nonBoundary.filter(s => s.exclTier === 'A');
    const totalScore = round2(nonBoundary.reduce((acc, s) => acc + s.pts, 0));

    // Day Quality Classification v2 (calibrated across 20-year history)
    let dayTier = 'INSUFFICIENT';
    if (tierS.length >= 2 || (tierS.length >= 1 && tierA.length >= 2) || totalScore >= 11.0) {
        dayTier = 'SUPER_GOOD';
    } else if (tierS.length >= 1 || tierA.length >= 2 || totalScore >= 5.5) {
        dayTier = 'GOOD';
    }

    // Dynamic Exclusion Sets:
    //   1) Tier-S Pure Narrow (|contNums| <= 25 & exclTier === 'S')
    const tierSNarrowSet = new Set();
    for (const s of tierS) {
        if (s.contNums.length <= 25) s.contNums.forEach(n => tierSNarrowSet.add(n));
    }
    //   2) Tier-S + Tier-A Narrow (|contNums| <= 20 & (S or A))
    const tierSANarrowSet = new Set(tierSNarrowSet);
    for (const s of tierA) {
        if (s.contNums.length <= 20) s.contNums.forEach(n => tierSANarrowSet.add(n));
    }

    // 4 Continuous Exclusion Risk Rankers (higher score = MORE likely to EXCLUDE):
    const riskV1 = new Float64Array(100);
    const riskNarrowFirst = new Float64Array(100);
    const logSafeBayes = new Float64Array(100); // sum log(1 - risk_s)
    const axisMaxMap = new Map(); // axisGroup -> Float64Array(100)

    for (const s of nonBoundary) {
        const k = s.contNums.length;
        if (!k || k > 50 || s.pts <= 0) continue;

        // M1: v1-like linear pressure
        const wV1 = s.pts * s.pBreakTheo / Math.max(10, k);
        // M2: Narrow-First Record-Dropoff (strongly prioritizes small sets <= 20 & high break & Tier S/A)
        const tierMult = s.exclTier === 'S' ? 3.0 : (s.exclTier === 'A' ? 1.8 : 0.7);
        const wNarrow = k <= 25
            ? tierMult * (s.empBreakRate ** 2) * (100 / Math.max(4, k))
            : tierMult * 0.15 * s.empBreakRate;
        // M3: Bayesian log-survival
        const pExclAtom = Math.min(0.45, (s.exclTier === 'S' ? 0.28 : (s.exclTier === 'A' ? 0.16 : 0.06)) * s.empBreakRate * Math.min(2.0, 18 / Math.max(4, k)));

        let axisArr = axisMaxMap.get(s.axisGroup);
        if (!axisArr) {
            axisArr = new Float64Array(100);
            axisMaxMap.set(s.axisGroup, axisArr);
        }

        for (const ns of s.contNums) {
            const idxNum = parseInt(ns, 10);
            riskV1[idxNum] += wV1;
            riskNarrowFirst[idxNum] += wNarrow;
            logSafeBayes[idxNum] += Math.log(1 - pExclAtom);
            if (wNarrow > axisArr[idxNum]) axisArr[idxNum] = wNarrow;
        }
    }

    const riskBayes = new Float64Array(100);
    const riskAxisDedup = new Float64Array(100);
    for (let i = 0; i < 100; i++) {
        riskBayes[i] = 1 - Math.exp(logSafeBayes[i]);
    }
    for (const arr of axisMaxMap.values()) {
        for (let i = 0; i < 100; i++) riskAxisDedup[i] += arr[i];
    }

    const rankExcl = (scores) => ALL_NUMBERS
        .map(s => ({ s, v: scores[parseInt(s, 10)] }))
        .sort((a, b) => (b.v - a.v) || (parseInt(a.s, 10) - parseInt(b.s, 10)))
        .map(x => x.s);

    return {
        dayTier,
        totalScore,
        tierSCount: tierS.length,
        tierACount: tierA.length,
        tierSNarrowList: [...tierSNarrowSet],
        tierSANarrowList: [...tierSANarrowSet],
        exclV1: rankExcl(riskV1),
        exclNarrow: rankExcl(riskNarrowFirst),
        exclBayes: rankExcl(riskBayes),
        exclAxisDedup: rankExcl(riskAxisDedup),
        riskAxisDedup,
        scored
    };
}

function summarizeSeries(rows) {
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    let stakeK = 0, payoutK = 0, wins = 0, hits = 0, eq = 0, peak = 0, maxDD = 0;
    for (const r of active) {
        stakeK += r.stakeK;
        payoutK += r.payoutK;
        const p = r.payoutK - r.stakeK;
        eq += p;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (p > 0) wins++;
        if (r.isHit) hits++;
    }
    const profitK = payoutK - stakeK;
    return {
        days,
        wins,
        winRate: days ? round1((wins / days) * 100) : 0,
        hitRate: days ? round1((hits / days) * 100) : 0,
        lb95: round1(wilsonLowerBound(wins, days) * 100),
        avgStakeM: days ? round1((stakeK / days) / 1000) : 0,
        profitM: round1(profitK / 1000),
        roi: stakeK ? round1((profitK / stakeK) * 100) : 0,
        maxDDM: round1(maxDD / 1000)
    };
}

async function main() {
    console.log('=== NGHIÊN CỨU v2: CHUỖI CƠ BẢN TUYẾN TÍNH + TĂNG XÁC SUẤT LOẠI TRỪ + KẾT HỢP BEST METHODS ===\n');
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();

    const draws = compactDraws.map(([iso, p27]) => {
        const sp = pad2(p27[0]);
        return { iso: String(iso).slice(0, 10), special: sp, attr: ATTRS[sp], p27: p27.map(pad2) };
    });

    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    // Also load Semantic Resonance 2026 ledger
    let srMap = new Map();
    try {
        const srReport = buildSemanticResonanceSuiteAdvisor(raw);
        for (const r of (srReport?.ledger || [])) {
            if (r?.date) srMap.set(String(r.date).slice(0, 10), r);
        }
    } catch (e) {
        console.warn('[SR skip]', e.message);
    }

    const lo5Ai2026 = backtestDynamicLo5AiYear(compactDraws, '2026');
    const lo5AiPureMap = new Map((lo5Ai2026.pureRows || []).map(r => [r.date, r]));
    const lo5AiTop2Map = new Map((lo5Ai2026.top2Rows || []).map(r => [r.date, r]));

    const pit = {
        keyMax: new Map(),
        famMax: new Map(),
        famLen: new Map(),
        keyLen: new Map()
    };

    const WARMUP = 600;
    // Exclusion metrics over 20Y OOS and 2026
    const initExclTracker = () => ({
        tierS_dyn: { days: 0, safe: 0, exclCountSum: 0 },
        tierSA_dyn: { days: 0, safe: 0, exclCountSum: 0 },
        v1_15: { days: 0, safe: 0, exclCountSum: 0 },
        narrow_15: { days: 0, safe: 0, exclCountSum: 0 },
        bayes_15: { days: 0, safe: 0, exclCountSum: 0 },
        axis_15: { days: 0, safe: 0, exclCountSum: 0 },
        axis_20: { days: 0, safe: 0, exclCountSum: 0 },
        axis_30: { days: 0, safe: 0, exclCountSum: 0 },
        axis_36: { days: 0, safe: 0, exclCountSum: 0 },
        narrow_36: { days: 0, safe: 0, exclCountSum: 0 }
    });
    const exclOOS = initExclTracker();
    const excl2026 = initExclTracker();

    const tierCalib = {
        S: { n: 0, broke: 0, theoSum: 0 },
        A: { n: 0, broke: 0, theoSum: 0 },
        B: { n: 0, broke: 0, theoSum: 0 },
        BOUNDARY: { n: 0, broke: 0, theoSum: 0 }
    };

    // Best-Methods Fusion strategies (2026 & Live >= 2026-08-28)
    const fusionSeries = {
        de_gov_base: [],
        de_gov_prune_tierS: [],          // Hạ bậc/cắt số rơi Tier-S Cấm địa
        de_gov_prune_x1_bayes15: [],     // Chỉ cắt các số X1 rơi Top 15 loại Bayesian v2, giữ nguyên X2/X3
        de_gov_prune_x1_bayes20: [],     // Chỉ cắt các số X1 rơi Top 20 loại Bayesian v2, giữ nguyên X2/X3
        de_gov_downgrade_bayes15: [],    // Hạ 1 bậc cược (X3->X2, X2->X1, X1->bỏ) cho Top 15 loại Bayesian v2
        de_gov_downgrade_axis20: [],     // Hạ 1 bậc cược cho Top 20 loại Axis-Dedup
        de_gov_prune_x1_axis20: [],      // Chỉ cắt các số X1 nằm trong Top 20 Axis-Dedup
        de_gov_gated_boost: [],          // 1.25x Cực Tốt, 1.0x Tốt, 0.75x Chưa Đủ
        de_gov_combo_x1b15_boost: [],    // KẾT HỢP KÉP: Cắt X1 Top 15 Bayes + Điều Tốc Tín Hiệu Ngày v2
        de_union_base: [],
        de_union_prune_x1_bayes15: [],   // Đề Đồng Thuận Union cắt phần Lót X1 rơi Top 15 Bayes v2
        de_union_prune_x1_axis20: [],    // Đề Đồng Thuận Union cắt phần Lót X1 rơi Top 20 Axis-Dedup
        de_super_fusion_tiered: [],      // Siêu Dàn Hội Tụ Phân Tầng (Governor + Core + TriCore lọc Linear v2)
        lo_5ai_base: [],
        lo_5ai_v2_boost: [],             // Lô 5AI Điều Tốc theo v2 Day Signal (1.5x / 1.0x / 0.5x)
        lo_5ai_v2_gated: []              // Lô 5AI Lọc Ngưỡng theo v2 Day Signal
    };

    const recExcl = (trk, key, list, actual) => {
        if (!list.length) return;
        trk[key].days++;
        trk[key].exclCountSum += list.length;
        if (!list.includes(actual)) trk[key].safe++;
    };

    for (let idx = 1; idx < draws.length; idx++) {
        const d = draws[idx];
        const yearsElapsed = idx / 365;
        const ongoing = extractOngoingLinearStreaksV2(draws, idx - 1);
        const ev = evaluateDayV2(ongoing, pit, yearsElapsed);

        if (idx >= WARMUP) {
            for (const s of ev.scored) {
                const c = tierCalib[s.exclTier];
                if (c) {
                    c.n++;
                    if (!s.contNums.includes(d.special)) c.broke++;
                    c.theoSum += s.pBreakTheo;
                }
            }

            const recordExclSet = (trk) => {
                recExcl(trk, 'tierS_dyn', ev.tierSNarrowList, d.special);
                recExcl(trk, 'tierSA_dyn', ev.tierSANarrowList, d.special);
                recExcl(trk, 'v1_15', ev.exclV1.slice(0, 15), d.special);
                recExcl(trk, 'narrow_15', ev.exclNarrow.slice(0, 15), d.special);
                recExcl(trk, 'bayes_15', ev.exclBayes.slice(0, 15), d.special);
                recExcl(trk, 'axis_15', ev.exclAxisDedup.slice(0, 15), d.special);
                recExcl(trk, 'axis_20', ev.exclAxisDedup.slice(0, 20), d.special);
                recExcl(trk, 'axis_30', ev.exclAxisDedup.slice(0, 30), d.special);
                recExcl(trk, 'axis_36', ev.exclAxisDedup.slice(0, 36), d.special);
                recExcl(trk, 'narrow_36', ev.exclNarrow.slice(0, 36), d.special);
            };
            recordExclSet(exclOOS);
            if (d.iso >= '2026-01-01') recordExclSet(excl2026);
        }

        // Best-Methods Fusion evaluation on 2026
        if (d.iso >= '2026-01-01') {
            const dtg = dtgMap.get(d.iso);
            const tierSSet = new Set(ev.tierSNarrowList);
            const bayes15Set = new Set(ev.exclBayes.slice(0, 15));
            const bayes20Set = new Set(ev.exclBayes.slice(0, 20));
            const axis20Set = new Set(ev.exclAxisDedup.slice(0, 20));

            if (dtg) {
                const evalTieredDe = (x3, x2, x1, mult = 1) => {
                    const s3 = new Set(x3), s2 = new Set(x2.filter(n => !s3.has(n))), s1 = new Set(x1.filter(n => !s3.has(n) && !s2.has(n)));
                    const stakeK = Math.round((s3.size * 3000 + s2.size * 2000 + s1.size * 1000) * mult);
                    let pay = 0;
                    if (s3.has(d.special)) pay = Math.round(3 * 84000 * mult);
                    else if (s2.has(d.special)) pay = Math.round(2 * 84000 * mult);
                    else if (s1.has(d.special)) pay = Math.round(1 * 84000 * mult);
                    return { date: d.iso, played: stakeK > 0, isHit: pay > 0, stakeK, payoutK: pay };
                };

                // Extract EXACT Governor tiers from dtg (SKILL -> consensus.tri_tier, NORMAL -> sweetSpot.pool15)
                const isSkill = Boolean(dtg.governor?.isSkill);
                const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const govX1 = isSkill
                    ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2)
                    : (dtg.sweetSpot?.pool15 || []).map(pad2);

                fusionSeries.de_gov_base.push(evalTieredDe(govX3, govX2, govX1, 1));

                const applyDowngrade = (exclSet, pruneX1Only = false, mult = 1) => {
                    const nx3 = [], nx2 = [], nx1 = [];
                    for (const n of govX3) {
                        if (!pruneX1Only && exclSet.has(n)) nx2.push(n); else nx3.push(n);
                    }
                    for (const n of govX2) {
                        if (!pruneX1Only && exclSet.has(n)) nx1.push(n); else nx2.push(n);
                    }
                    for (const n of govX1) {
                        if (!exclSet.has(n)) nx1.push(n);
                    }
                    return evalTieredDe(nx3, nx2, nx1, mult);
                };

                const govMult = ev.dayTier === 'SUPER_GOOD' ? 1.25 : (ev.dayTier === 'GOOD' ? 1.0 : 0.75);
                fusionSeries.de_gov_prune_tierS.push(applyDowngrade(tierSSet, false, 1));
                fusionSeries.de_gov_prune_x1_bayes15.push(applyDowngrade(bayes15Set, true, 1));
                fusionSeries.de_gov_prune_x1_bayes20.push(applyDowngrade(bayes20Set, true, 1));
                fusionSeries.de_gov_downgrade_bayes15.push(applyDowngrade(bayes15Set, false, 1));
                fusionSeries.de_gov_downgrade_axis20.push(applyDowngrade(axis20Set, false, 1));
                fusionSeries.de_gov_prune_x1_axis20.push(applyDowngrade(axis20Set, true, 1));
                fusionSeries.de_gov_gated_boost.push(evalTieredDe(govX3, govX2, govX1, govMult));
                fusionSeries.de_gov_combo_x1b15_boost.push(applyDowngrade(bayes15Set, true, govMult));

                // Union Tiered
                const uX2 = (dtg.consensus?.intersect || []).map(pad2);
                const uX1 = (dtg.consensus?.nonIntersect || []).map(pad2);
                fusionSeries.de_union_base.push(evalTieredDe([], uX2, uX1, 1));
                fusionSeries.de_union_prune_x1_bayes15.push(evalTieredDe([], uX2, uX1.filter(n => !bayes15Set.has(n)), 1));
                fusionSeries.de_union_prune_x1_axis20.push(evalTieredDe([], uX2, uX1.filter(n => !axis20Set.has(n)), 1));

                // SUPER FUSION Tiered: Governor + Core + TriCore PA B minus Bayes15
                const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);
                const coreSet = new Set((dtg.consensus?.core_intersect?.numbers || []).map(pad2));
                const gov3Set = new Set(govX3), gov2Set = new Set(govX2), gov1Set = new Set(govX1);
                const paB2Set = new Set(paBX2), paB1Set = new Set(paBX1);

                const maxRisk = Math.max(0.001, ...ev.riskAxisDedup);
                const rankedSuper = ALL_NUMBERS.map(n => {
                    let sc = 0;
                    if (coreSet.has(n)) sc += 3.5;
                    if (gov3Set.has(n)) sc += 3.0;
                    else if (gov2Set.has(n)) sc += 2.2;
                    else if (gov1Set.has(n)) sc += 1.4;
                    if (paB2Set.has(n)) sc += 1.2;
                    else if (paB1Set.has(n)) sc += 0.6;
                    const linRiskNorm = ev.riskAxisDedup[parseInt(n, 10)] / maxRisk;
                    if (tierSSet.has(n)) sc -= 1.8;
                    else if (bayes15Set.has(n)) sc -= 1.3;
                    else sc -= linRiskNorm * 0.5;
                    return { n, sc };
                }).sort((a, b) => b.sc - a.sc);

                fusionSeries.de_super_fusion_tiered.push(evalTieredDe(
                    rankedSuper.slice(0, 3).map(x => x.n),
                    rankedSuper.slice(3, 10).map(x => x.n),
                    rankedSuper.slice(10, 20).map(x => x.n),
                    1
                ));
            }

            // Lô 5AI + Linear v2 Day Signal
            const rPure = lo5AiPureMap.get(d.iso);
            if (rPure) {
                fusionSeries.lo_5ai_base.push(rPure);
                const m = ev.dayTier === 'SUPER_GOOD' ? 1.5 : (ev.dayTier === 'GOOD' ? 1.0 : 0.5);
                fusionSeries.lo_5ai_v2_boost.push({
                    ...rPure,
                    stakeK: Math.round((rPure.stakeK || 0) * m),
                    payoutK: Math.round((rPure.payoutK || 0) * m)
                });
                fusionSeries.lo_5ai_v2_gated.push(
                    ev.dayTier === 'INSUFFICIENT'
                        ? { date: d.iso, played: false, isHit: false, stakeK: 0, payoutK: 0 }
                        : rPure
                );
            }
        }

        // Update PIT trackers STRICTLY AFTER observing d.special
        for (const s of ongoing) {
            const broke = !s.contNums.includes(d.special);
            const flk = `${s.family}:${s.length}`;
            const klk = `${s.key}:${s.length}`;
            const fs = pit.famLen.get(flk) || { seen: 0, broke: 0 };
            fs.seen++; if (broke) fs.broke++;
            pit.famLen.set(flk, fs);
            const ks = pit.keyLen.get(klk) || { seen: 0, broke: 0 };
            ks.seen++; if (broke) ks.broke++;
            pit.keyLen.set(klk, ks);

            if (s.length > (pit.keyMax.get(s.key) || 0)) pit.keyMax.set(s.key, s.length);
            if (s.length > (pit.famMax.get(s.family) || 0)) pit.famMax.set(s.family, s.length);
        }
    }

    console.log('1) KIỂM ĐỊNH XÁC SUẤT GÃY CHUỖI THEO HẠNG TÍN HIỆU v2 (OOS 2007-2026):');
    for (const [tier, c] of Object.entries(tierCalib)) {
        if (!c.n) continue;
        const obs = (c.broke / c.n) * 100;
        const theo = (c.theoSum / c.n) * 100;
        const lb = wilsonLowerBound(c.broke, c.n) * 100;
        console.log(`   - Tier ${tier.padEnd(9)}: n=${String(c.n).padStart(6)} | Gãy TT=${obs.toFixed(2)}% (LB95=${lb.toFixed(2)}%) vs LT=${theo.toFixed(2)}% | Edge=${obs - theo >= 0 ? '+' : ''}${(obs - theo).toFixed(2)}%`);
    }

    const printExclTable = (title, trk) => {
        console.log(`\n2) HIỆU QUẢ LOẠI TRỪ ĐÚNG [${title}]:`);
        console.log('   Phương án loại trừ'.padEnd(22), 'Số ngày'.padStart(8), 'TB số loại'.padStart(11), 'Loại Đúng%'.padStart(11), 'Kỳ vọng LT%'.padStart(12), 'Lift%'.padStart(8), 'Wilson95 LB'.padStart(12));
        for (const [k, v] of Object.entries(trk)) {
            if (!v.days) continue;
            const avgK = v.exclCountSum / v.days;
            const acc = (v.safe / v.days) * 100;
            const exp = 100 - avgK;
            const lb = wilsonLowerBound(v.safe, v.days) * 100;
            console.log(
                `   ${k.padEnd(19)}`,
                String(v.days).padStart(8),
                `${avgK.toFixed(1)}s`.padStart(11),
                `${acc.toFixed(2)}%`.padStart(11),
                `${exp.toFixed(2)}%`.padStart(12),
                `${acc - exp >= 0 ? '+' : ''}${(acc - exp).toFixed(2)}%`.padStart(8),
                `${lb.toFixed(2)}%`.padStart(12)
            );
        }
    };

    printExclTable('20 NĂM OOS 2007-2026', exclOOS);
    printExclTable('RIÊNG NĂM 2026', excl2026);

    const printFusion = (title, fn) => {
        console.log(`\n3) KẾT HỢP LINEAR v2 VỚI CÁC PHƯƠNG PHÁP TỐT NHẤT [${title}]:`);
        console.log('   Chiến lược'.padEnd(28), 'Kỳ'.padStart(5), 'Win%'.padStart(7), 'LB95%'.padStart(7), 'TB Vốn'.padStart(8), 'Lãi(M)'.padStart(9), 'ROI%'.padStart(8), 'MaxDD'.padStart(8));
        console.log('   ' + '-'.repeat(82));
        for (const [name, rows] of Object.entries(fusionSeries)) {
            const s = summarizeSeries(rows.filter(fn));
            console.log(
                `   ${name.padEnd(25)}`,
                String(s.days).padStart(5),
                `${s.winRate}%`.padStart(7),
                `${s.lb95}%`.padStart(7),
                `${s.avgStakeM}M`.padStart(8),
                `${s.profitM >= 0 ? '+' : ''}${s.profitM}M`.padStart(9),
                `${s.roi >= 0 ? '+' : ''}${s.roi}%`.padStart(8),
                `${s.maxDDM}M`.padStart(8)
            );
        }
    };

    printFusion('TOÀN NIÊN 2026 (STRICT PIT)', () => true);
    printFusion('THỰC CHIẾN LIVE (TỪ 2026-08-28)', r => r.date >= '2026-08-28');
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
