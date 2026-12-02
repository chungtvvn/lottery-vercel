/**
 * Basic Linear Streak Signal Service (Strict PIT, Zero Circular Wrap)
 * -------------------------------------------------------------------
 * Nghiên cứu & tính toán chuỗi ĐANG DIỄN RA cơ bản theo phương án TUYẾN TÍNH:
 *   - KHÔNG quay vòng 9 -> 0 hay 0 -> 9 (Tiến dừng ở biên trên, Lùi dừng ở biên dưới).
 *   - Bao phủ các dạng cơ bản dễ quan sát & kiểm chứng lịch sử 20+ năm:
 *     1. Về liên tiếp (Đầu/Đít Chẵn-Lẻ, Số Chẵn-Lẻ, To/Nhỏ, Tổng Chẵn/Lẻ, 4 Dạng CC/CL/LC/LL, 4 Cửa To/Nhỏ, Đầu/Đít cụ thể, Kép bằng)
 *     2. Về so le cách ngày (A - !A - A trên Đầu/Đít/4 Dạng)
 *     3. So le theo cặp (ABAB Chẵn/Lẻ, To/Nhỏ, Tổng)
 *     4. Tiến liên tiếp / Lùi liên tiếp (tuyến tính không wrap)
 *     5. Tiến đều / Lùi đều (+d / -d cố định, tuyến tính không wrap)
 *     6. Tiến-Lùi so le (tuyến tính không wrap)
 *
 * Tất cả kỷ lục (pitRecord) và xác suất gãy thực nghiệm đều tính 100% Strict Point-In-Time (T <= D - 1).
 * Phân loại ngày theo sức mạnh hội tụ kỷ lục:
 *   - SUPER_GOOD ("Cực Tốt"): Tín hiệu kỷ lục hội tụ mạnh (điểm >= 7.5 hoặc >= 2 chuỗi cận/chạm kỷ lục).
 *   - GOOD ("Tốt"): Có tín hiệu áp sát kỷ lục hoặc chuỗi hiếm đáng chú ý (điểm >= 4.0 hoặc >= 1 chuỗi cận/chạm kỷ lục).
 *   - INSUFFICIENT ("Chưa Đủ Tín Hiệu"): Các chuỗi cơ bản đang ở vùng bình thường.
 */

'use strict';

const lotteryService = require('./lotteryService');

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));

function buildAttrs(numStr) {
    const n = parseInt(numStr, 10);
    const dau = Math.floor(n / 10);
    const dit = n % 10;
    const tongMoi = dau + dit;
    const hieu = Math.abs(dau - dit);
    const numEven = n % 2 === 0;
    const dauEven = dau % 2 === 0;
    const ditEven = dit % 2 === 0;
    const numBig = n >= 50;
    const dauBig = dau >= 5;
    const ditBig = dit >= 5;
    const tongEven = tongMoi % 2 === 0;
    const isKepBang = dau === dit;
    return {
        numStr,
        n,
        dau,
        dit,
        tongMoi,
        hieu,
        numEven,
        dauEven,
        ditEven,
        parity4: `${dauEven ? 'C' : 'L'}${ditEven ? 'C' : 'L'}`,
        numBig,
        dauBig,
        ditBig,
        size4: `${dauBig ? 'T' : 'N'}${ditBig ? 'T' : 'N'}`,
        tongEven,
        isKepBang
    };
}

const ATTRS = Object.fromEntries(ALL_NUMBERS.map(s => [s, buildAttrs(s)]));

function numbersMatching(predicate) {
    return ALL_NUMBERS.filter(s => predicate(ATTRS[s]));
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
    { id: 'dau', label: 'Đầu', min: 0, max: 9, get: a => a.dau },
    { id: 'dit', label: 'Đít', min: 0, max: 9, get: a => a.dit },
    { id: 'hieu', label: 'Hiệu', min: 0, max: 9, get: a => a.hieu },
    { id: 'tongMoi', label: 'Tổng mới', min: 0, max: 18, get: a => a.tongMoi }
];

const BINARY_GROUPS = [
    { id: 'so_chan_le', label: 'Số Chẵn/Lẻ', states: ['Chẵn', 'Lẻ'], get: a => (a.numEven ? 'Chẵn' : 'Lẻ') },
    { id: 'dau_chan_le', label: 'Đầu Chẵn/Lẻ', states: ['Đầu Chẵn', 'Đầu Lẻ'], get: a => (a.dauEven ? 'Đầu Chẵn' : 'Đầu Lẻ') },
    { id: 'dit_chan_le', label: 'Đít Chẵn/Lẻ', states: ['Đít Chẵn', 'Đít Lẻ'], get: a => (a.ditEven ? 'Đít Chẵn' : 'Đít Lẻ') },
    { id: 'so_to_nho', label: 'Số To/Nhỏ', states: ['To (50-99)', 'Nhỏ (00-49)'], get: a => (a.numBig ? 'To (50-99)' : 'Nhỏ (00-49)') },
    { id: 'dau_to_nho', label: 'Đầu To/Nhỏ', states: ['Đầu To (5-9)', 'Đầu Nhỏ (0-4)'], get: a => (a.dauBig ? 'Đầu To (5-9)' : 'Đầu Nhỏ (0-4)') },
    { id: 'dit_to_nho', label: 'Đít To/Nhỏ', states: ['Đít To (5-9)', 'Đít Nhỏ (0-4)'], get: a => (a.ditBig ? 'Đít To (5-9)' : 'Đít Nhỏ (0-4)') },
    { id: 'tong_chan_le', label: 'Tổng Chẵn/Lẻ', states: ['Tổng Chẵn', 'Tổng Lẻ'], get: a => (a.tongEven ? 'Tổng Chẵn' : 'Tổng Lẻ') }
];

const FOUR_WAY_GROUPS = [
    { id: 'dang_4_cl', label: 'Dạng Chẵn-Lẻ 4 cửa', get: a => a.parity4 },
    { id: 'dang_4_tn', label: 'Dạng To-Nhỏ 4 cửa', get: a => a.size4 }
];

const DIGIT_GROUPS = [
    { id: 'dau_cu_the', label: 'Đầu', get: a => `Đầu ${a.dau}` },
    { id: 'dit_cu_the', label: 'Đít', get: a => `Đít ${a.dit}` }
];

/**
 * Trích xuất toàn bộ các chuỗi cơ bản đang diễn ra đến ngày draws[idx] (không wrap 9->0 / 0->9).
 */
function extractOngoingLinearStreaks(draws, idx) {
    const active = [];
    const curAttr = draws[idx].attr;

    const sliceHistory = (len) => draws.slice(Math.max(0, idx - len + 1), idx + 1).map(d => d.special);

    // 1. Nhóm nhị phân: Về liên tiếp & So le theo cặp (ABAB)
    for (const grp of BINARY_GROUPS) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) === curState) repLen++;
            else break;
        }
        if (repLen >= 2) {
            const contNums = numbersMatching(a => grp.get(a) === curState);
            const pStep = contNums.length / 100;
            active.push({
                key: `rep:${grp.id}:${curState}`,
                family: `rep_${grp.id}`,
                title: `${grp.label}: "${curState}" về liên tiếp`,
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
            if (grp.get(draws[i].attr) !== grp.get(draws[i + 1].attr)) abLen++;
            else break;
        }
        if (abLen >= 3) {
            const expectedNext = grp.states.find(st => st !== curState);
            const contNums = numbersMatching(a => grp.get(a) === expectedNext);
            const pStep = contNums.length / 100;
            active.push({
                key: `abab:${grp.id}`,
                family: `abab_${grp.id}`,
                title: `${grp.label}: So le theo cặp (ABAB)`,
                category: 'So le theo cặp',
                axisLabel: grp.label,
                currentState: `Kế tiếp: ${expectedNext}`,
                length: abLen,
                pStep,
                pRun: Math.pow(pStep, abLen),
                contNums,
                recentValues: sliceHistory(Math.min(12, abLen)),
                isLinearBoundary: false
            });
        }
    }

    // 2. Nhóm 4 cửa & Đầu/Đít cụ thể: Về liên tiếp & Về so le cách 1 ngày
    for (const grp of [...FOUR_WAY_GROUPS, ...DIGIT_GROUPS]) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) === curState) repLen++;
            else break;
        }
        if (repLen >= 2) {
            const contNums = numbersMatching(a => grp.get(a) === curState);
            const pStep = contNums.length / 100;
            active.push({
                key: `rep:${grp.id}:${curState}`,
                family: `rep_${grp.id}`,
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
                if (altHits >= 3) {
                    const contNums = numbersMatching(a => grp.get(a) === prev1State);
                    const pStep = contNums.length / 100;
                    active.push({
                        key: `sole_cach:${grp.id}:${prev1State}`,
                        family: `sole_cach_${grp.id}`,
                        title: `${prev1State} về so le cách 1 ngày`,
                        category: 'Về so le',
                        axisLabel: grp.label,
                        currentState: `Kế tiếp: ${prev1State}`,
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

    // 3. Kép bằng liên tiếp
    if (curAttr.isKepBang) {
        let kLen = 1;
        for (let i = idx - 1; i >= 0 && draws[i].attr.isKepBang; i--) kLen++;
        if (kLen >= 2) {
            const contNums = numbersMatching(a => a.isKepBang);
            active.push({
                key: 'rep:kep_bang',
                family: 'rep_kep_bang',
                title: 'Kép bằng về liên tiếp',
                category: 'Về liên tiếp',
                axisLabel: 'Kép',
                currentState: 'Kép bằng',
                length: kLen,
                pStep: 0.1,
                pRun: Math.pow(0.1, kLen),
                contNums,
                recentValues: sliceHistory(Math.min(10, kLen)),
                isLinearBoundary: false
            });
        }
    }

    // 4. Trục số TUYẾN TÍNH (KHÔNG wrap 9->0 hoặc 0->9)
    for (const axis of LINEAR_AXES) {
        const curVal = axis.get(curAttr);

        // 4a. Tiến liên tiếp (v[i] > v[i-1], không wrap)
        let incLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (axis.get(draws[i + 1].attr) > axis.get(draws[i].attr)) incLen++;
            else break;
        }
        if (incLen >= 3) {
            const contNums = numbersMatching(a => axis.get(a) > curVal);
            const pStep = contNums.length / 100;
            active.push({
                key: `tien:${axis.id}`,
                family: `tien_${axis.id}`,
                title: `${axis.label} Tiến liên tiếp (tuyến tính)`,
                category: 'Tiến liên tiếp',
                axisLabel: axis.label,
                currentState: `${axis.label} hiện tại = ${curVal} (cần > ${curVal})`,
                length: incLen,
                pStep,
                pRun: Math.max(1e-6, pStep * Math.pow(0.45, incLen - 1)),
                contNums,
                recentValues: sliceHistory(Math.min(10, incLen)),
                isLinearBoundary: contNums.length === 0
            });
        }

        // 4b. Lùi liên tiếp (v[i] < v[i-1], không wrap)
        let decLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (axis.get(draws[i + 1].attr) < axis.get(draws[i].attr)) decLen++;
            else break;
        }
        if (decLen >= 3) {
            const contNums = numbersMatching(a => axis.get(a) < curVal);
            const pStep = contNums.length / 100;
            active.push({
                key: `lui:${axis.id}`,
                family: `lui_${axis.id}`,
                title: `${axis.label} Lùi liên tiếp (tuyến tính)`,
                category: 'Lùi liên tiếp',
                axisLabel: axis.label,
                currentState: `${axis.label} hiện tại = ${curVal} (cần < ${curVal})`,
                length: decLen,
                pStep,
                pRun: Math.max(1e-6, pStep * Math.pow(0.45, decLen - 1)),
                contNums,
                recentValues: sliceHistory(Math.min(10, decLen)),
                isLinearBoundary: contNums.length === 0
            });
        }

        // 4c. Tiến đều / Lùi đều (bước cố định, KHÔNG wrap 9->0 hay 0->9)
        if (idx >= 2) {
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
                    const contNums = valid ? numbersMatching(a => axis.get(a) === nextTarget) : [];
                    const pStep = contNums.length / 100;
                    const dirLabel = delta > 0 ? `Tiến đều (+${delta})` : `Lùi đều (${delta})`;
                    active.push({
                        key: `deu:${axis.id}:${delta > 0 ? 'tien' : 'lui'}:${Math.abs(delta)}`,
                        family: `${delta > 0 ? 'tien_deu' : 'lui_deu'}_${axis.id}`,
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

        // 4d. Tiến-Lùi So Le (không wrap)
        if (idx >= 2) {
            let altLen = 1;
            let expectedSign = null;
            for (let i = idx - 1; i >= 0; i--) {
                const diff = axis.get(draws[i + 1].attr) - axis.get(draws[i].attr);
                if (diff === 0) break;
                const sign = diff > 0 ? 1 : -1;
                if (expectedSign === null) {
                    expectedSign = -sign;
                    altLen = 2;
                } else if (sign === expectedSign) {
                    altLen++;
                    expectedSign = -sign;
                } else break;
            }
            if (altLen >= 4) {
                const lastDiff = curVal - axis.get(draws[idx - 1].attr);
                const nextSign = lastDiff > 0 ? -1 : 1;
                const contNums = numbersMatching(a => (axis.get(a) - curVal) * nextSign > 0);
                const pStep = contNums.length / 100;
                active.push({
                    key: `tienlui_sole:${axis.id}`,
                    family: `tienlui_sole_${axis.id}`,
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
    }

    return active;
}

/**
 * Score all active streaks using strictly pre-D PIT historical records,
 * and classify the day into SUPER_GOOD / GOOD / INSUFFICIENT.
 */
function scoreDaySignals(ongoing, pitKeyMax, pitKeyBrokenStats) {
    const scored = ongoing.map(s => {
        const keyRec = pitKeyMax.get(s.key) || 0;
        const gapToRec = keyRec > 0 ? keyRec - s.length : 99;
        const ratio = keyRec > 0 ? s.length / keyRec : 0;

        let pts = 0;
        let recordLevel = 'NORMAL';
        if (s.isLinearBoundary) {
            recordLevel = 'BOUNDARY';
        } else {
            if (keyRec >= 3 && s.length >= keyRec) {
                pts += 3.0;
                recordLevel = 'AT_OR_ABOVE_RECORD';
            } else if (keyRec >= 3 && gapToRec === 1) {
                pts += 2.0;
                recordLevel = 'NEAR_RECORD';
            } else if (keyRec >= 3 && ratio >= 0.70) {
                pts += 1.0;
                recordLevel = 'APPROACHING';
            }

            if (s.pRun <= 0.016) pts += 2.0;
            else if (s.pRun <= 0.035) pts += 1.0;

            if ((1 - s.pStep) >= 0.80) pts += 0.5;
        }

        const emp = pitKeyBrokenStats.get(s.key) || { total: 0, broken: 0 };
        const empiricalBreakRate = emp.total > 0 ? emp.broken / emp.total : null;

        return {
            ...s,
            pitRecord: keyRec,
            gapToRecord: gapToRec,
            ratioToRecord: Math.round(ratio * 1000) / 1000,
            pBreakTheoretical: Math.round((1 - s.pStep) * 1000) / 1000,
            empiricalBreakRate: empiricalBreakRate !== null ? Math.round(empiricalBreakRate * 1000) / 1000 : null,
            empiricalSamples: emp.total,
            pts: Math.round(pts * 100) / 100,
            recordLevel
        };
    });

    const nonBoundary = scored.filter(s => !s.isLinearBoundary);
    const atOrNearRec = nonBoundary.filter(s => s.pitRecord >= 3 && s.gapToRecord <= 1);
    const rareGeometric = nonBoundary.filter(s => s.pRun <= 0.02);
    const strongSignals = nonBoundary.filter(s => s.pts >= 1.5);
    const totalScore = Math.round(nonBoundary.reduce((acc, s) => acc + s.pts, 0) * 100) / 100;

    // 3 mức tín hiệu rõ ràng cho người chơi:
    //   SUPER_GOOD (~35% ngày mạnh nhất hoặc cực hiếm): hội tụ >= 7.5 pts HOẶC >= 2 chuỗi chạm/sát kỷ lục
    //   GOOD (~35-45% ngày khá): >= 3.0 pts HOẶC >= 1 chuỗi chạm/sát kỷ lục HOẶC >= 1 chuỗi rất hiếm (pRun<=2%)
    //   INSUFFICIENT (~20-25% ngày nền): chưa có chuỗi cơ bản nào lên vùng áp lực kỷ lục
    let tier = 'INSUFFICIENT';
    let tierLabel = 'Chưa Đủ Tín Hiệu';
    if (totalScore >= 7.5 || atOrNearRec.length >= 2 || (atOrNearRec.length >= 1 && rareGeometric.length >= 2)) {
        tier = 'SUPER_GOOD';
        tierLabel = 'Cực Tốt';
    } else if (totalScore >= 3.0 || atOrNearRec.length >= 1 || rareGeometric.length >= 1 || strongSignals.length >= 2) {
        tier = 'GOOD';
        tierLabel = 'Tốt';
    }

    // Ranking giữ số theo xác suất gãy chuỗi cơ bản (Strict PIT, không chạm kết quả ngày D)
    const sources = nonBoundary.filter(s => s.contNums.length > 0 && s.contNums.length <= 50 && s.pts >= 1.0);
    const pressure = new Float64Array(100);
    for (const src of sources) {
        const w = src.pts * (1 - src.pStep) / Math.max(10, src.contNums.length);
        for (const ns of src.contNums) {
            pressure[parseInt(ns, 10)] += w;
        }
    }
    const rankedKeep = ALL_NUMBERS
        .map(s => ({ s, p: pressure[parseInt(s, 10)] }))
        .sort((a, b) => (a.p - b.p) || (parseInt(a.s, 10) - parseInt(b.s, 10)))
        .map(x => x.s);

    const keep50 = rankedKeep.slice(0, 50);
    const keep64 = rankedKeep.slice(0, 64);
    const keep70 = rankedKeep.slice(0, 70);
    const exclude36 = rankedKeep.slice(64);

    return {
        tier,
        tierLabel,
        signalScore: totalScore,
        atOrNearRecordCount: atOrNearRec.length,
        rareGeometricCount: rareGeometric.length,
        strongSignalCount: strongSignals.length,
        boundaryCount: scored.length - nonBoundary.length,
        activeCount: scored.length,
        keep50,
        keep64,
        keep70,
        exclude36,
        signals: scored.sort((a, b) => (b.pts - a.pts) || (b.ratioToRecord - a.ratioToRecord) || (b.length - a.length))
    };
}

let _cachedReport = null;
let _cachedRawLen = 0;

/**
 * Tính toán đầy đủ nghiên cứu + tín hiệu hôm nay + sổ cái đối soát 2026 & OOS lịch sử.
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
            const sp = String(row.special ?? row.giaiDacBiet ?? '').slice(-2).padStart(2, '0');
            if (!iso || !/^\d{2}$/.test(sp)) return null;
            return { iso, date: row.date || iso, special: sp, attr: ATTRS[sp] };
        })
        .filter(Boolean)
        .sort((a, b) => a.iso.localeCompare(b.iso));

    if (draws.length < 100) {
        return { success: false, error: 'Insufficient historical draws' };
    }

    const pitKeyMax = new Map();
    const pitKeyRecDate = new Map();
    const pitKeyMeta = new Map();
    const pitKeyBrokenStats = new Map();
    const WARMUP = 600;

    const bucketStats = {
        AT_OR_ABOVE_RECORD: { label: 'Chạm / Vượt kỷ lục (>=100%)', total: 0, broken: 0, pTheoSum: 0 },
        NEAR_RECORD: { label: 'Sát kỷ lục (Kém KL 1 ngày)', total: 0, broken: 0, pTheoSum: 0 },
        APPROACHING: { label: 'Cận kỷ lục (70% - 99%)', total: 0, broken: 0, pTheoSum: 0 },
        BOUNDARY: { label: 'Chạm biên tuyến tính (0 số nối)', total: 0, broken: 0, pTheoSum: 0 }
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

    const settledLedger = [];

    for (let idx = 0; idx < draws.length - 1; idx++) {
        const nextDraw = draws[idx + 1];
        const ongoing = extractOngoingLinearStreaks(draws, idx);
        const evalDay = scoreDaySignals(ongoing, pitKeyMax, pitKeyBrokenStats);

        if (idx >= WARMUP) {
            const h50 = evalDay.keep50.includes(nextDraw.special);
            const h64 = evalDay.keep64.includes(nextDraw.special);
            const h70 = evalDay.keep70.includes(nextDraw.special);

            const tOos = tierStatsOOS[evalDay.tier];
            tOos.days++;
            if (h50) tOos.hit50++;
            if (h64) tOos.hit64++;
            if (h70) tOos.hit70++;

            if (nextDraw.iso >= '2026-01-01') {
                const t26 = tierStats2026[evalDay.tier];
                t26.days++;
                if (h50) t26.hit50++;
                if (h64) t26.hit64++;
                if (h70) t26.hit70++;
            }

            if (nextDraw.iso >= '2025-01-01') {
                // Keep 36s profit? Wait: simulate Keep 50s @ 1:84 or Keep 64s @ 1:84 AND Exclude36 hold-style hit tracking
                const stakeK = 50000;
                const payoutK = h50 ? 84000 : 0;
                const profitK = Math.round((payoutK - stakeK) / 1000); // Unit K -> or M = /1000
                settledLedger.push({
                    date: nextDraw.iso,
                    actualSpecial: nextDraw.special,
                    tier: evalDay.tier,
                    tierLabel: evalDay.tierLabel,
                    signalScore: evalDay.signalScore,
                    atOrNearRecordCount: evalDay.atOrNearRecordCount,
                    strongSignalCount: evalDay.strongSignalCount,
                    topSignalTitle: evalDay.signals[0]?.title || '--',
                    topSignalLength: evalDay.signals[0]?.length || 0,
                    topSignalRecord: evalDay.signals[0]?.pitRecord || 0,
                    hit50: h50,
                    hit64: h64,
                    hit70: h70,
                    profit50M: profitK, // M (triệu đồng theo quy ước 1000K/số -> 1tr/số)
                    profit64M: h64 ? (84 - 64) : -64,
                    keep50: evalDay.keep50,
                    keep64: evalDay.keep64,
                    exclude36: evalDay.exclude36
                });
            }

            for (const s of evalDay.signals) {
                const broke = !s.contNums.includes(nextDraw.special);
                const emp = pitKeyBrokenStats.get(s.key) || { total: 0, broken: 0 };
                emp.total++;
                if (broke) emp.broken++;
                pitKeyBrokenStats.set(s.key, emp);

                if (s.recordLevel && bucketStats[s.recordLevel]) {
                    bucketStats[s.recordLevel].total++;
                    if (broke) bucketStats[s.recordLevel].broken++;
                    bucketStats[s.recordLevel].pTheoSum += (1 - s.pStep);
                }
            }
        }

        // Update strict PIT max strictly up to idx (before nextDraw is used for day idx+2)
        for (const s of ongoing) {
            const prevMax = pitKeyMax.get(s.key) || 0;
            if (s.length > prevMax) {
                pitKeyMax.set(s.key, s.length);
                pitKeyRecDate.set(s.key, draws[idx].iso);
            }
            if (!pitKeyMeta.has(s.key)) {
                pitKeyMeta.set(s.key, {
                    key: s.key,
                    title: s.title,
                    category: s.category,
                    axisLabel: s.axisLabel,
                    pStep: s.pStep
                });
            }
        }
    }

    // Forecast for NEXT draw after latest available date
    const latestIdx = draws.length - 1;
    const todayOngoing = extractOngoingLinearStreaks(draws, latestIdx);
    const todaySignal = scoreDaySignals(todayOngoing, pitKeyMax, pitKeyBrokenStats);

    const recordCatalog = [...pitKeyMax.entries()]
        .map(([key, maxLength]) => {
            const meta = pitKeyMeta.get(key) || {};
            const activeMatch = todaySignal.signals.find(s => s.key === key);
            const emp = pitKeyBrokenStats.get(key) || { total: 0, broken: 0 };
            return {
                key,
                title: meta.title || key,
                category: meta.category || 'Khác',
                axisLabel: meta.axisLabel || '',
                maxLength,
                maxDate: pitKeyRecDate.get(key) || '',
                currentLength: activeMatch ? activeMatch.length : 0,
                ratioToRecord: activeMatch ? activeMatch.ratioToRecord : 0,
                empiricalBreakRate: emp.total > 0 ? Math.round((emp.broken / emp.total) * 1000) / 1000 : null,
                empiricalSamples: emp.total
            };
        })
        .sort((a, b) => b.maxLength - a.maxLength || b.ratioToRecord - a.ratioToRecord);

    const formatTierSummary = (stats) => {
        const res = {};
        for (const [k, v] of Object.entries(stats)) {
            res[k] = {
                days: v.days,
                hit50Rate: v.days ? Math.round((v.hit50 / v.days) * 10000) / 100 : 0,
                hit64Rate: v.days ? Math.round((v.hit64 / v.days) * 10000) / 100 : 0,
                hit64LB95: v.days ? Math.round(wilsonLowerBound(v.hit64, v.days) * 10000) / 100 : 0,
                hit70Rate: v.days ? Math.round((v.hit70 / v.days) * 10000) / 100 : 0
            };
        }
        return res;
    };

    const calibrationSummary = Object.entries(bucketStats).map(([key, b]) => ({
        key,
        label: b.label,
        samples: b.total,
        observedBreakPct: b.total ? Math.round((b.broken / b.total) * 10000) / 100 : 0,
        theoreticalBreakPct: b.total ? Math.round((b.pTheoSum / b.total) * 10000) / 100 : 0,
        wilson95LowerPct: b.total ? Math.round(wilsonLowerBound(b.broken, b.total) * 10000) / 100 : 0
    }));

    _cachedRawLen = raw.length;
    _cachedReport = {
        success: true,
        generatedAt: new Date().toISOString(),
        latestDataDate: draws[latestIdx].iso,
        latestSpecial: draws[latestIdx].special,
        totalDrawsAnalyzed: draws.length,
        linearRuleNote: 'Không sử dụng vòng tròn 9->0 hay 0->9; chuỗi Tiến dừng tại biên trên, Lùi dừng tại biên dưới.',
        todaySignal: {
            sourceDataDate: draws[latestIdx].iso,
            tier: todaySignal.tier,
            tierLabel: todaySignal.tierLabel,
            signalScore: todaySignal.signalScore,
            atOrNearRecordCount: todaySignal.atOrNearRecordCount,
            rareGeometricCount: todaySignal.rareGeometricCount,
            strongSignalCount: todaySignal.strongSignalCount,
            boundaryCount: todaySignal.boundaryCount,
            activeCount: todaySignal.activeCount,
            keep50: todaySignal.keep50,
            keep64: todaySignal.keep64,
            exclude36: todaySignal.exclude36,
            ongoingStreaks: todaySignal.signals.slice(0, 40)
        },
        historicalResearch: {
            oosDays: draws.length - WARMUP - 1,
            calibrationByRecordLevel: calibrationSummary,
            tierSummaryOOS: formatTierSummary(tierStatsOOS),
            tierSummary2026: formatTierSummary(tierStats2026)
        },
        recordCatalog,
        settledLedger
    };

    return _cachedReport;
}

module.exports = {
    extractOngoingLinearStreaks,
    scoreDaySignals,
    getBasicLinearStreakSignalsReport
};
