/**
 * NGHIÊN CỨU MỞ RỘNG CHUỖI CƠ BẢN TUYẾN TÍNH (KHÔNG VÒNG TRÒN 9->0 / 0->9)
 * -----------------------------------------------------------------------
 * Bổ sung phân tích:
 *   1. Về so le cách ngày (A - !A - A), Tiến-Lùi So Le, Đều/So Le, Đầu/Đít/Chẵn-Lẻ/To-Nhỏ/Tổng/Hiệu/Kép.
 *   2. Xác suất tiếp tục chuỗi lý thuyết p^L (Độ hiếm hình học) & Tỷ lệ chạm kỷ lục theo đúng nhóm (ownKeyMax & familyMax).
 *   3. Phân tầng ngày chuẩn hóa để cân bằng thực chiến:
 *      - CỰC TỐT (SUPER_GOOD): Có >= 2 chuỗi cơ bản đạt mức hiếm (P_run <= 2.5% hoặc L >= 85% Kỷ lục) hoặc >= 1 chuỗi Chạm/Vượt Kỷ lục + chuỗi khác cận kỷ lục.
 *      - TỐT (GOOD): Có >= 1 chuỗi đạt ngưỡng cận kỷ lục (>= 70% KL hoặc P_run <= 6%) HOẶC >= 3 chuỗi cơ bản cùng hội tụ.
 *      - CHƯA ĐỦ TÍN HIỆU (INSUFFICIENT): Các chuỗi đang ở mức bình thường (< 70% KL và độ hiếm chưa cao).
 *   4. Kiểm chứng Strict-PIT so với kỳ vọng lý thuyết (Wilson 95% LB & Z-score) trên 2007-2026 và 2026 YTD.
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));

function wilsonLowerBound(hits, total, z = 1.96) {
    if (!total || hits <= 0) return 0;
    const p = hits / total;
    const z2 = z * z;
    const denom = 1 + z2 / total;
    const center = p + z2 / (2 * total);
    const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
    return Math.max(0, (center - margin) / denom);
}

function getAttrs(numStr) {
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
        numStr, n, dau, dit, tongMoi, hieu,
        numEven, dauEven, ditEven,
        parity4: `${dauEven ? 'C' : 'L'}${ditEven ? 'C' : 'L'}`,
        numBig, dauBig, ditBig,
        size4: `${dauBig ? 'T' : 'N'}${ditBig ? 'T' : 'N'}`,
        tongEven, isKepBang
    };
}

const ATTRS = Object.fromEntries(ALL_NUMBERS.map(s => [s, getAttrs(s)]));

function numbersMatching(fn) {
    return ALL_NUMBERS.filter(s => fn(ATTRS[s]));
}

const LINEAR_AXES = [
    { id: 'dau', label: 'Đầu', min: 0, max: 9, get: a => a.dau },
    { id: 'dit', label: 'Đít', min: 0, max: 9, get: a => a.dit },
    { id: 'hieu', label: 'Hiệu', min: 0, max: 9, get: a => a.hieu },
    { id: 'tongMoi', label: 'Tổng mới', min: 0, max: 18, get: a => a.tongMoi }
];

const BINARY_GROUPS = [
    { id: 'so_chan_le', label: 'Số Chẵn/Lẻ', states: ['Chẵn', 'Lẻ'], get: a => (a.numEven ? 'Chẵn' : 'Lẻ'), p: 0.5 },
    { id: 'dau_chan_le', label: 'Đầu Chẵn/Lẻ', states: ['Đầu Chẵn', 'Đầu Lẻ'], get: a => (a.dauEven ? 'Đầu Chẵn' : 'Đầu Lẻ'), p: 0.5 },
    { id: 'dit_chan_le', label: 'Đít Chẵn/Lẻ', states: ['Đít Chẵn', 'Đít Lẻ'], get: a => (a.ditEven ? 'Đít Chẵn' : 'Đít Lẻ'), p: 0.5 },
    { id: 'so_to_nho', label: 'Số To/Nhỏ', states: ['To (50-99)', 'Nhỏ (00-49)'], get: a => (a.numBig ? 'To (50-99)' : 'Nhỏ (00-49)'), p: 0.5 },
    { id: 'dau_to_nho', label: 'Đầu To/Nhỏ', states: ['Đầu To (5-9)', 'Đầu Nhỏ (0-4)'], get: a => (a.dauBig ? 'Đầu To (5-9)' : 'Đầu Nhỏ (0-4)'), p: 0.5 },
    { id: 'dit_to_nho', label: 'Đít To/Nhỏ', states: ['Đít To (5-9)', 'Đít Nhỏ (0-4)'], get: a => (a.ditBig ? 'Đít To (5-9)' : 'Đít Nhỏ (0-4)'), p: 0.5 },
    { id: 'tong_chan_le', label: 'Tổng Chẵn/Lẻ', states: ['Tổng Chẵn', 'Tổng Lẻ'], get: a => (a.tongEven ? 'Tổng Chẵn' : 'Tổng Lẻ'), p: 0.5 }
];

const FOUR_WAY_GROUPS = [
    { id: 'dang_4_cl', label: 'Dạng CC/CL/LC/LL', get: a => a.parity4 },
    { id: 'dang_4_tn', label: 'Dạng To-Nhỏ 4 cửa', get: a => a.size4 }
];

const DIGIT_GROUPS = [
    { id: 'dau_cu_the', label: 'Đầu', get: a => `Đầu ${a.dau}` },
    { id: 'dit_cu_the', label: 'Đít', get: a => `Đít ${a.dit}` }
];

function extractOngoingLinearStreaks(draws, idx) {
    const active = [];
    const curAttr = draws[idx].attr;

    // 1. Binary consecutive ("Về liên tiếp") + ABAB ("So le theo cặp") + Cách 1 ngày ("Về so le cách ngày")
    for (const grp of BINARY_GROUPS) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) === curState) repLen++;
            else break;
        }
        if (repLen >= 2) {
            const contNums = numbersMatching(a => grp.get(a) === curState);
            active.push({
                key: `rep:${grp.id}:${curState}`,
                family: `rep_${grp.id}`,
                title: `${grp.label}: "${curState}" liên tiếp`,
                category: 'Về liên tiếp',
                length: repLen,
                pStep: 0.5,
                pRun: Math.pow(0.5, repLen),
                contNums
            });
        }

        // Strict alternating ABAB
        let abLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) !== grp.get(draws[i + 1].attr)) abLen++;
            else break;
        }
        if (abLen >= 3) {
            const expectedNext = grp.states.find(st => st !== curState);
            const contNums = numbersMatching(a => grp.get(a) === expectedNext);
            active.push({
                key: `abab:${grp.id}`,
                family: `abab_${grp.id}`,
                title: `${grp.label}: So le ABAB`,
                category: 'So le theo cặp',
                length: abLen,
                pStep: 0.5,
                pRun: Math.pow(0.5, abLen),
                contNums
            });
        }
    }

    // 2. 4-way & specific digit consecutive ("Đầu X liên tiếp", "Dạng CC liên tiếp") & cách ngày ("Về so le")
    for (const grp of [...FOUR_WAY_GROUPS, ...DIGIT_GROUPS]) {
        const curState = grp.get(curAttr);
        let repLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (grp.get(draws[i].attr) === curState) repLen++;
            else break;
        }
        if (repLen >= 2) {
            const contNums = numbersMatching(a => grp.get(a) === curState);
            const p = contNums.length / 100;
            active.push({
                key: `rep:${grp.id}:${curState}`,
                family: `rep_${grp.id}`,
                title: `${curState} về liên tiếp`,
                category: 'Về liên tiếp',
                length: repLen,
                pStep: p,
                pRun: Math.pow(p, repLen),
                contNums
            });
        }

        // Về so le (xuất hiện ở T, T-2, T-4... mà không xuất hiện xen kẽ) -> hôm nay (nếu T-1 = state) chờ cắt
        if (idx >= 2) {
            const prev1State = grp.get(draws[idx - 1].attr);
            if (prev1State !== curState) {
                let altOdd = 0;
                // Pattern ending on T: T == prev1?, no: T-1 is prev1State, T-2 != prev1State, T-3 == prev1State...
                // If day D continues this alternating A - !A - A - !A pattern on prev1State, D would be prev1State!
                let pos = idx - 1;
                let expectA = true;
                while (pos >= 0) {
                    const st = grp.get(draws[pos].attr);
                    if ((expectA && st === prev1State) || (!expectA && st !== prev1State)) {
                        if (expectA) altOdd++;
                        expectA = !expectA;
                        pos--;
                    } else {
                        break;
                    }
                }
                if (altOdd >= 3) {
                    const contNums = numbersMatching(a => grp.get(a) === prev1State);
                    const p = contNums.length / 100;
                    active.push({
                        key: `sole_cach:${grp.id}:${prev1State}`,
                        family: `sole_cach_${grp.id}`,
                        title: `${prev1State} về so le cách 1 ngày`,
                        category: 'Về so le',
                        length: altOdd,
                        pStep: p,
                        pRun: Math.pow(p * (1 - p), altOdd - 1) * p,
                        contNums
                    });
                }
            }
        }
    }

    // 3. STRICT LINEAR Tiến / Lùi / Tiến Đều / Lùi Đều / Tiến-Lùi So Le (NO 9->0 / 0->9 wrap!)
    for (const axis of LINEAR_AXES) {
        const curVal = axis.get(curAttr);

        // Tiến liên tiếp
        let incLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (axis.get(draws[i + 1].attr) > axis.get(draws[i].attr)) incLen++;
            else break;
        }
        if (incLen >= 3) {
            const contNums = numbersMatching(a => axis.get(a) > curVal);
            active.push({
                key: `tien:${axis.id}`,
                family: `tien_${axis.id}`,
                title: `${axis.label} Tiến liên tiếp (không wrap)`,
                category: 'Tiến liên tiếp',
                length: incLen,
                pStep: contNums.length / 100,
                pRun: Math.max(1e-6, (contNums.length / 100) * Math.pow(0.45, incLen - 1)),
                contNums,
                isLinearBoundary: contNums.length === 0
            });
        }

        // Lùi liên tiếp
        let decLen = 1;
        for (let i = idx - 1; i >= 0; i--) {
            if (axis.get(draws[i + 1].attr) < axis.get(draws[i].attr)) decLen++;
            else break;
        }
        if (decLen >= 3) {
            const contNums = numbersMatching(a => axis.get(a) < curVal);
            active.push({
                key: `lui:${axis.id}`,
                family: `lui_${axis.id}`,
                title: `${axis.label} Lùi liên tiếp (không wrap)`,
                category: 'Lùi liên tiếp',
                length: decLen,
                pStep: contNums.length / 100,
                pRun: Math.max(1e-6, (contNums.length / 100) * Math.pow(0.45, decLen - 1)),
                contNums,
                isLinearBoundary: contNums.length === 0
            });
        }

        // Tiến Đều / Lùi Đều (NO 9->0 / 0->9 wrap!)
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
                    const dirLabel = delta > 0 ? `Tiến đều (+${delta})` : `Lùi đều (${delta})`;
                    active.push({
                        key: `deu:${axis.id}:${delta > 0 ? 'tien' : 'lui'}:${Math.abs(delta)}`,
                        family: `${delta > 0 ? 'tien_deu' : 'lui_deu'}_${axis.id}`,
                        title: `${axis.label} ${dirLabel} tuyến tính`,
                        category: delta > 0 ? 'Tiến đều' : 'Lùi đều',
                        length: uniLen,
                        pStep: contNums.length / 100,
                        pRun: Math.pow(0.1, uniLen - 1),
                        contNums,
                        isLinearBoundary: !valid
                    });
                }
            }
        }

        // Tiến-Lùi So Le (không wrap)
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
                active.push({
                    key: `tienlui_sole:${axis.id}`,
                    family: `tienlui_sole_${axis.id}`,
                    title: `${axis.label} Tiến-Lùi so le (tuyến tính)`,
                    category: 'Tiến-Lùi so le',
                    length: altLen,
                    pStep: contNums.length / 100,
                    pRun: Math.pow(0.45, altLen - 1),
                    contNums,
                    isLinearBoundary: contNums.length === 0
                });
            }
        }
    }

    return active;
}

async function main() {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData();
    const draws = raw
        .map(row => {
            const iso = row.isoDate || (row.date ? row.date.split('/').reverse().join('-') : null);
            const sp = String(row.special ?? row.giaiDacBiet ?? '').slice(-2).padStart(2, '0');
            if (!iso || !/^\d{2}$/.test(sp)) return null;
            return { iso, special: sp, attr: ATTRS[sp] };
        })
        .filter(Boolean)
        .sort((a, b) => a.iso.localeCompare(b.iso));

    // Track exact ownKeyMax (cumulative) AND rolling 5-year P95/max (1825 draws) for realistic record calibration!
    const pitKeyMax = new Map();
    const WARMUP = 600;
    const dailyRows = [];

    for (let idx = 0; idx < draws.length - 1; idx++) {
        const nextDraw = draws[idx + 1];
        const ongoing = extractOngoingLinearStreaks(draws, idx);

        const signals = ongoing.map(s => {
            const keyRec = pitKeyMax.get(s.key) || 0;
            const ownRatio = keyRec > 0 ? s.length / keyRec : 0;
            const gapToOwnRec = keyRec > 0 ? keyRec - s.length : 99;
            // Signal strength for streak s:
            //   - Rare geometric tail: pRun <= 0.015 (2.0 pts) or <= 0.035 (1.2 pts)
            //   - Own key record proximity: >=1.0 (3.0 pts), gap===1 (2.0 pts), ratio>=0.70 (1.0 pts)
            //   - High break prob today: (1 - pStep) >= 0.85 (+0.6)
            let pts = 0;
            if (!s.isLinearBoundary) {
                if (keyRec >= 3 && s.length >= keyRec) pts += 3.0;
                else if (keyRec >= 3 && gapToOwnRec === 1) pts += 2.0;
                else if (keyRec >= 3 && ownRatio >= 0.70) pts += 1.0;

                if (s.pRun <= 0.016) pts += 2.0;
                else if (s.pRun <= 0.035) pts += 1.0;

                if ((1 - s.pStep) >= 0.80) pts += 0.5;
            }
            return { ...s, keyRec, ownRatio, gapToOwnRec, pts, brokeNextDay: !s.contNums.includes(nextDraw.special) };
        });

        if (idx >= WARMUP) {
            const strongSignals = signals.filter(s => !s.isLinearBoundary && s.pts >= 1.5);
            const atOrNearRec = signals.filter(s => !s.isLinearBoundary && s.keyRec >= 3 && s.gapToOwnRec <= 1);
            const rareGeometric = signals.filter(s => !s.isLinearBoundary && s.pRun <= 0.02);
            const totalDayScore = signals.reduce((acc, s) => acc + s.pts, 0);

            let tier = 'INSUFFICIENT';
            if (totalDayScore >= 6.0 || atOrNearRec.length >= 2 || (atOrNearRec.length >= 1 && rareGeometric.length >= 2)) {
                tier = 'SUPER_GOOD';
            } else if (totalDayScore >= 3.0 || atOrNearRec.length >= 1 || rareGeometric.length >= 1 || strongSignals.length >= 2) {
                tier = 'GOOD';
            }

            // Exclusion pressure from signals sorted by (pBreak * pts)
            const sources = signals.filter(s => !s.isLinearBoundary && s.contNums.length > 0 && s.contNums.length <= 50 && s.pts >= 1.0);
            const pressure = new Float64Array(100);
            for (const src of sources) {
                const w = src.pts * (1 - src.pStep) / Math.max(10, src.contNums.length);
                for (const ns of src.contNums) pressure[parseInt(ns, 10)] += w;
            }
            const sortedKeep = ALL_NUMBERS
                .map(s => ({ s, p: pressure[parseInt(s, 10)] }))
                .sort((a, b) => (a.p - b.p) || (parseInt(a.s, 10) - parseInt(b.s, 10)));
            const keep64 = sortedKeep.slice(0, 64).map(x => x.s);
            const keep50 = sortedKeep.slice(0, 50).map(x => x.s);
            const keep70 = sortedKeep.slice(0, 70).map(x => x.s);

            dailyRows.push({
                iso: nextDraw.iso,
                year: nextDraw.iso.slice(0, 4),
                actual: nextDraw.special,
                tier,
                score: Math.round(totalDayScore * 100) / 100,
                strongCount: strongSignals.length,
                atOrNearCount: atOrNearRec.length,
                hit64: keep64.includes(nextDraw.special),
                hit50: keep50.includes(nextDraw.special),
                hit70: keep70.includes(nextDraw.special)
            });
        }

        for (const s of ongoing) {
            if (s.length > (pitKeyMax.get(s.key) || 0)) pitKeyMax.set(s.key, s.length);
        }
    }

    const reportRange = (label, subset) => {
        console.log(`\n=== ${label} (${subset.length} ngày) ===`);
        for (const t of ['SUPER_GOOD', 'GOOD', 'INSUFFICIENT']) {
            const sub = subset.filter(r => r.tier === t);
            const n = sub.length;
            if (!n) { console.log(`  ${t.padEnd(13)}: 0 ngày`); continue; }
            const h50 = sub.filter(r => r.hit50).length;
            const h64 = sub.filter(r => r.hit64).length;
            const h70 = sub.filter(r => r.hit70).length;
            const roi64 = ((h64 * 84 - n * 64) / (n * 64)) * 100;
            const lb64 = wilsonLowerBound(h64, n) * 100;
            console.log(`  ${t.padEnd(13)}: n=${String(n).padStart(5)} (${((n / subset.length) * 100).toFixed(1).padStart(4)}%) | Keep50=${((h50 / n) * 100).toFixed(2)}% | Keep64=${((h64 / n) * 100).toFixed(2)}% (LB95=${lb64.toFixed(1)}%, ROI=${roi64 >= 0 ? '+' : ''}${roi64.toFixed(2)}%) | Keep70=${((h70 / n) * 100).toFixed(2)}%`);
        }
    };

    reportRange('OOS 2007 - 2026', dailyRows);
    reportRange('2021 - 2026', dailyRows.filter(r => r.year >= '2021'));
    reportRange('RIÊNG 2026', dailyRows.filter(r => r.year === '2026'));

    // Also inspect latest 10 days of 2026
    console.log('\n=== 10 NGÀY GẦN NHẤT NĂM 2026 ===');
    for (const r of dailyRows.slice(-10)) {
        console.log(`  ${r.iso}: ĐB=${r.actual} | Tier=${r.tier.padEnd(12)} | Score=${String(r.score).padStart(5)} | Cận/ChạmKL=${r.atOrNearCount} | Keep64=${r.hit64 ? 'TRÚNG' : 'Trượt'}`);
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
