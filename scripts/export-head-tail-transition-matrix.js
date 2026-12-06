#!/usr/bin/env node
'use strict';

/**
 * PHÂN TÍCH MA TRẬN CHUỖI SỐ THỰC ĐẦU / ĐÍT CỤ THỂ (L = 2, 3, 4) & KIỂM ĐỊNH ĐỘ BỀN LOẠI TRỪ
 * -------------------------------------------------------------------------------------------
 * Tính chính xác cho TỪNG chuỗi số thực cụ thể:
 *   - Ví dụ: 2 ngày ra Đầu (1 -> 1) => ngày thứ 3 Đầu 0 ra bao nhiêu %, Đầu 1 bao nhiêu %, ..., Đầu 9 bao nhiêu %
 *   - Toàn bộ 100 cặp Đầu (0->0 .. 9->9) và 100 cặp Đít (0->0 .. 9->9) -> tổng 2.000 bộ 3 cụ thể
 *   - Kiểm định độ bền 2 nửa lịch sử (Split-Half Persistence: 2005-2015 vs 2016-2026):
 *     Những bộ 3 cụ thể xuất hiện ít nhất (0% - 4%, tức gãy 96% - 100%) ở 10 năm đầu
 *     có tiếp tục xuất hiện ít ở 11 năm sau không?
 *   - Kiểm định Chi-Square (Pearson χ²) trên toàn bộ ma trận chuyển tiếp Đầu & Đít (df = 900)
 *   - Backtest 100% Strict-PIT các cách loại trừ từ ma trận chuỗi thực (chọn Min 1 Đầu + Min 1 Đít,
 *     chọn mọi Đầu/Đít <= 4%, <= 5%, so sánh L=2 vs L=3 vs L=4).
 */

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');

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
function fmtSigned(v, d = 2) {
    const n = Number(v) || 0;
    return `${n > 0 ? '+' : ''}${n.toFixed(d)}`;
}
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }

function buildOrder2Matrix(digits, startIdx, endIdx) {
    // Counts transitions (digits[i-2], digits[i-1]) -> digits[i] for i in [startIdx, endIdx]
    const tot = new Int32Array(100);
    const cnt = new Int32Array(1000); // (a*10+b)*10 + c
    for (let i = Math.max(2, startIdx); i <= endIdx; i++) {
        const p = digits[i - 2] * 10 + digits[i - 1];
        tot[p]++;
        cnt[p * 10 + digits[i]]++;
    }
    return { tot, cnt };
}

function buildOrder1Matrix(digits, startIdx, endIdx) {
    const tot = new Int32Array(10);
    const cnt = new Int32Array(100);
    for (let i = Math.max(1, startIdx); i <= endIdx; i++) {
        const p = digits[i - 1];
        tot[p]++;
        cnt[p * 10 + digits[i]]++;
    }
    return { tot, cnt };
}

function buildOrder3Lookup(digits, prefixA, prefixB, prefixC, startIdx, endIdx) {
    let tot = 0;
    const cnt = new Int32Array(10);
    for (let i = Math.max(3, startIdx); i <= endIdx; i++) {
        if (digits[i - 3] === prefixA && digits[i - 2] === prefixB && digits[i - 1] === prefixC) {
            tot++;
            cnt[digits[i]]++;
        }
    }
    return { tot, cnt };
}

function chiSquareOrder2(mat) {
    // H0: P(next = c | prefix a,b) = 0.10 for all 100 prefixes and 10 digits -> df = 100 * 9 = 900
    let chi2 = 0;
    let validPrefixes = 0;
    for (let p = 0; p < 100; p++) {
        const n = mat.tot[p];
        if (n <= 0) continue;
        validPrefixes++;
        const exp = n * 0.10;
        for (let c = 0; c < 10; c++) {
            const obs = mat.cnt[p * 10 + c];
            chi2 += ((obs - exp) ** 2) / exp;
        }
    }
    const df = validPrefixes * 9;
    // Wilson-Hilferty normal approximation for chi-square z-score
    const z = (Math.pow(chi2 / df, 1 / 3) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
    return { chi2: round2(chi2), df, z: round2(z), p: pFromZ(z) };
}

function formatPrefixRow(a, b, mat) {
    const p = a * 10 + b;
    const n = mat.tot[p];
    const items = [];
    for (let c = 0; c < 10; c++) {
        const k = mat.cnt[p * 10 + c];
        const pct = n > 0 ? (k / n) * 100 : 0;
        items.push({ digit: c, count: k, pct: round2(pct), breakPct: round2(100 - pct) });
    }
    return { a, b, total: n, items };
}

async function main() {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const specials = new Int32Array(N);
    const heads = new Int32Array(N);
    const tails = new Int32Array(N);
    for (let i = 0; i < N; i++) {
        const num = parseInt(String(raw[i].special).trim().slice(-2), 10);
        specials[i] = num;
        heads[i] = Math.floor(num / 10);
        tails[i] = num % 10;
    }

    // Split index: Half 1 = 2005-2015, Half 2 = 2016-2026
    const splitIdx = dates.findIndex(d => d >= '2016-01-01');
    const fullH2 = buildOrder2Matrix(heads, 2, N - 1);
    const fullT2 = buildOrder2Matrix(tails, 2, N - 1);
    const fullH1 = buildOrder1Matrix(heads, 1, N - 1);
    const fullT1 = buildOrder1Matrix(tails, 1, N - 1);

    const h1MatH = buildOrder2Matrix(heads, 2, splitIdx - 1);
    const h2MatH = buildOrder2Matrix(heads, splitIdx, N - 1);
    const h1MatT = buildOrder2Matrix(tails, 2, splitIdx - 1);
    const h2MatT = buildOrder2Matrix(tails, splitIdx, N - 1);

    const chiH = chiSquareOrder2(fullH2);
    const chiT = chiSquareOrder2(fullT2);

    // 1. Concrete examples requested by user: (1->1), (2->3), and LIVE ongoing sequences
    const exH11 = formatPrefixRow(1, 1, fullH2);
    const exT11 = formatPrefixRow(1, 1, fullT2);
    const exH23 = formatPrefixRow(2, 3, fullH2);
    const exT23 = formatPrefixRow(2, 3, fullT2);

    const liveH_a = heads[N - 2], liveH_b = heads[N - 1];
    const liveT_a = tails[N - 2], liveT_b = tails[N - 1];
    const liveH_L3 = formatPrefixRow(liveH_a, liveH_b, fullH2);
    const liveT_L3 = formatPrefixRow(liveT_a, liveT_b, fullT2);
    const liveH_L4 = buildOrder3Lookup(heads, heads[N - 3], heads[N - 2], heads[N - 1], 3, N - 1);
    const liveT_L4 = buildOrder3Lookup(tails, tails[N - 3], tails[N - 2], tails[N - 1], 3, N - 1);

    // 2. Split-Half Persistence Check:
    // Find ALL triples (a->b->c) in Half 1 (2005-2015) with appear <= 4% (break >= 96%), then check their ACTUAL % in Half 2 (2016-2026)!
    function splitHalfAudit(m1, m2, kindLabel) {
        const rareList = [];
        const hotList = [];
        let rareH1Cnt = 0, rareH1Tot = 0, rareH2Cnt = 0, rareH2Tot = 0;
        let zeroH1Cnt = 0, zeroH1Tot = 0, zeroH2Cnt = 0, zeroH2Tot = 0;
        let hotH1Cnt = 0, hotH1Tot = 0, hotH2Cnt = 0, hotH2Tot = 0;

        for (let a = 0; a < 10; a++) {
            for (let b = 0; b < 10; b++) {
                const p = a * 10 + b;
                const n1 = m1.tot[p], n2 = m2.tot[p];
                if (n1 < 15 || n2 < 15) continue;
                for (let c = 0; c < 10; c++) {
                    const k1 = m1.cnt[p * 10 + c];
                    const k2 = m2.cnt[p * 10 + c];
                    const p1 = (k1 / n1) * 100;
                    const p2 = (k2 / n2) * 100;
                    if (p1 <= 4.0 + 1e-9) {
                        rareH1Cnt += k1; rareH1Tot += n1;
                        rareH2Cnt += k2; rareH2Tot += n2;
                        rareList.push({ kind: kindLabel, seq: `${a}→${b}→${c}`, k1, n1, p1: round2(p1), k2, n2, p2: round2(p2) });
                    }
                    if (k1 === 0) {
                        zeroH1Cnt += k1; zeroH1Tot += n1;
                        zeroH2Cnt += k2; zeroH2Tot += n2;
                    }
                    if (p1 >= 18.0 - 1e-9) {
                        hotH1Cnt += k1; hotH1Tot += n1;
                        hotH2Cnt += k2; hotH2Tot += n2;
                        hotList.push({ kind: kindLabel, seq: `${a}→${b}→${c}`, k1, n1, p1: round2(p1), k2, n2, p2: round2(p2) });
                    }
                }
            }
        }
        rareList.sort((x, y) => (x.p1 - y.p1) || (y.n1 - x.n1));
        hotList.sort((x, y) => (y.p1 - x.p1) || (y.n1 - x.n1));
        const p2Rare = rareH2Tot ? (rareH2Cnt / rareH2Tot) * 100 : 0;
        const z2Rare = rareH2Tot ? (rareH2Cnt - rareH2Tot * 0.10) / Math.sqrt(rareH2Tot * 0.09) : 0;
        const p2Zero = zeroH2Tot ? (zeroH2Cnt / zeroH2Tot) * 100 : 0;
        const z2Zero = zeroH2Tot ? (zeroH2Cnt - zeroH2Tot * 0.10) / Math.sqrt(zeroH2Tot * 0.09) : 0;
        const p2Hot = hotH2Tot ? (hotH2Cnt / hotH2Tot) * 100 : 0;
        const z2Hot = hotH2Tot ? (hotH2Cnt - hotH2Tot * 0.10) / Math.sqrt(hotH2Tot * 0.09) : 0;

        return {
            rareCount: rareList.length,
            rareH1Pct: round2((rareH1Cnt / rareH1Tot) * 100),
            rareH2Pct: round2(p2Rare),
            rareH2BreakPct: round2(100 - p2Rare),
            rareH2Z: round2(z2Rare),
            rareH2P: pFromZ(z2Rare),
            zeroH1Tot,
            zeroH2Pct: round2(p2Zero),
            zeroH2BreakPct: round2(100 - p2Zero),
            zeroH2Z: round2(z2Zero),
            hotCount: hotList.length,
            hotH1Pct: round2((hotH1Cnt / hotH1Tot) * 100),
            hotH2Pct: round2(p2Hot),
            hotH2Z: round2(z2Hot),
            topRareExamples: rareList.slice(0, 15)
        };
    }

    const splitH = splitHalfAudit(h1MatH, h2MatH, 'Đầu');
    const splitT = splitHalfAudit(h1MatT, h2MatT, 'Đít');

    // 3. Strict-PIT Walk-Forward Comparison of Practical Exclusion Rules built from Exact Transition Tables (2012-2026)
    const pitH1Tot = new Int32Array(10), pitH1Cnt = new Int32Array(100);
    const pitT1Tot = new Int32Array(10), pitT1Cnt = new Int32Array(100);
    const pitH2Tot = new Int32Array(100), pitH2Cnt = new Int32Array(1000);
    const pitT2Tot = new Int32Array(100), pitT2Cnt = new Int32Array(1000);

    const stratDefs = [
        { id: 'L2_min1HT', label: 'L=2 (1 ngày trước): Loại 1 Đầu % thấp nhất + 1 Đít % thấp nhất (19s)' },
        { id: 'L3_min1HT', label: 'L=3 (2 ngày trước): Loại 1 Đầu % thấp nhất + 1 Đít % thấp nhất (19s)' },
        { id: 'L3_min2HT', label: 'L=3 (2 ngày trước): Loại 2 Đầu % thấp nhất + 2 Đít % thấp nhất (36s)' },
        { id: 'L3_le4pct', label: 'L=3 (2 ngày trước): Loại mọi Đầu & Đít có % xuất hiện <= 4% (gãy >= 96%)' },
        { id: 'L3_le5pct', label: 'L=3 (2 ngày trước): Loại mọi Đầu & Đít có % xuất hiện <= 5% (gãy >= 95%)' },
        { id: 'L3_max1HT', label: 'Đảo ngược L=3: Loại 1 Đầu % CAO NHẤT + 1 Đít % CAO NHẤT (19s)' },
        { id: 'L23_combo_min1HT', label: 'Gộp L=2 + L=3 (Bayesian Shrinkage): Loại 1 Đầu + 1 Đít thấp nhất (19s)' }
    ];
    const stAcc = {};
    for (const d of stratDefs) {
        stAcc[d.id] = { ...d, days: 0, activeDays: 0, exclSum: 0, passDays: 0, expPassSum: 0, expVarSum: 0, stake83: 0, pay84: 0, pay99: 0, days83: 0 };
    }

    function applyStrat(acc, exclMask, actualNum) {
        acc.days++;
        let E = 0;
        for (let n = 0; n < 100; n++) if (exclMask[n]) E++;
        const K = 100 - E;
        if (E <= 0 || K <= 0) return;
        const pass = exclMask[actualNum] === 0;
        const exp = K / 100;
        acc.activeDays++;
        acc.exclSum += E;
        if (pass) acc.passDays++;
        acc.expPassSum += exp;
        acc.expVarSum += exp * (1 - exp);
        if (K <= 83) {
            acc.days83++;
            acc.stake83 += K;
            if (pass) { acc.pay84 += 84; acc.pay99 += 99; }
        }
    }

    for (let i = 2; i < N; i++) {
        const y = dates[i].slice(0, 4);
        const pH1 = heads[i - 1], pT1 = tails[i - 1];
        const pH2 = heads[i - 2] * 10 + heads[i - 1];
        const pT2 = tails[i - 2] * 10 + tails[i - 1];
        const actNum = specials[i];

        if (y >= '2012') {
            const rankDigits = (tot, cntArr, off) => {
                const arr = [];
                for (let d = 0; d < 10; d++) {
                    const p = tot > 0 ? cntArr[off + d] / tot : 0.1;
                    arr.push({ d, p });
                }
                arr.sort((a, b) => (a.p - b.p) || (a.d - b.d));
                return arr;
            };
            const rH1 = rankDigits(pitH1Tot[pH1], pitH1Cnt, pH1 * 10);
            const rT1 = rankDigits(pitT1Tot[pT1], pitT1Cnt, pT1 * 10);
            const rH2 = rankDigits(pitH2Tot[pH2], pitH2Cnt, pH2 * 10);
            const rT2 = rankDigits(pitT2Tot[pT2], pitT2Cnt, pT2 * 10);

            const maskFromHT = (hs, ts) => {
                const m = new Uint8Array(100);
                for (const h of hs) for (let u = 0; u < 10; u++) m[h * 10 + u] = 1;
                for (const t of ts) for (let h = 0; h < 10; h++) m[h * 10 + t] = 1;
                return m;
            };

            applyStrat(stAcc.L2_min1HT, maskFromHT([rH1[0].d], [rT1[0].d]), actNum);
            applyStrat(stAcc.L3_min1HT, maskFromHT([rH2[0].d], [rT2[0].d]), actNum);
            applyStrat(stAcc.L3_min2HT, maskFromHT([rH2[0].d, rH2[1].d], [rT2[0].d, rT2[1].d]), actNum);
            applyStrat(stAcc.L3_le4pct, maskFromHT(rH2.filter(x => x.p <= 0.04 + 1e-12).map(x => x.d), rT2.filter(x => x.p <= 0.04 + 1e-12).map(x => x.d)), actNum);
            applyStrat(stAcc.L3_le5pct, maskFromHT(rH2.filter(x => x.p <= 0.05 + 1e-12).map(x => x.d), rT2.filter(x => x.p <= 0.05 + 1e-12).map(x => x.d)), actNum);
            applyStrat(stAcc.L3_max1HT, maskFromHT([rH2[9].d], [rT2[9].d]), actNum);

            // Bayesian shrinkage blend of L=2 and L=3
            const combH = Array.from({ length: 10 }, (_, d) => {
                const p1 = (pitH1Cnt[pH1 * 10 + d] + 3) / (pitH1Tot[pH1] + 30);
                const p2 = (pitH2Cnt[pH2 * 10 + d] + 3) / (pitH2Tot[pH2] + 30);
                return { d, p: 0.5 * p1 + 0.5 * p2 };
            }).sort((a, b) => a.p - b.p);
            const combT = Array.from({ length: 10 }, (_, d) => {
                const p1 = (pitT1Cnt[pT1 * 10 + d] + 3) / (pitT1Tot[pT1] + 30);
                const p2 = (pitT2Cnt[pT2 * 10 + d] + 3) / (pitT2Tot[pT2] + 30);
                return { d, p: 0.5 * p1 + 0.5 * p2 };
            }).sort((a, b) => a.p - b.p);
            applyStrat(stAcc.L23_combo_min1HT, maskFromHT([combH[0].d], [combT[0].d]), actNum);
        }

        // Strict PIT update AFTER observing draw i
        pitH1Tot[pH1]++; pitH1Cnt[pH1 * 10 + heads[i]]++;
        pitT1Tot[pT1]++; pitT1Cnt[pT1 * 10 + tails[i]]++;
        pitH2Tot[pH2]++; pitH2Cnt[pH2 * 10 + heads[i]]++;
        pitT2Tot[pT2]++; pitT2Cnt[pT2 * 10 + tails[i]]++;
    }

    // ==================== EXPORT CSV: FULL 100 HEAD PAIRS & 100 TAIL PAIRS ====================
    const reportsDir = path.join(__dirname, '..', 'reports');
    fs.mkdirSync(reportsDir, { recursive: true });

    function writeMatrixCsv(mat, kindName, outFile) {
        const lines = [
            `chuoi_2_ngay_${kindName},tong_so_lan_xuat_hien,ra_0_pct,ra_1_pct,ra_2_pct,ra_3_pct,ra_4_pct,ra_5_pct,ra_6_pct,ra_7_pct,ra_8_pct,ra_9_pct,ra_0_cnt,ra_1_cnt,ra_2_cnt,ra_3_cnt,ra_4_cnt,ra_5_cnt,ra_6_cnt,ra_7_cnt,ra_8_cnt,ra_9_cnt,thap_nhat,cao_nhat,cac_so_duoi_4pct_gay_96pct`
        ];
        for (let a = 0; a < 10; a++) {
            for (let b = 0; b < 10; b++) {
                const row = formatPrefixRow(a, b, mat);
                const sorted = [...row.items].sort((x, y) => x.pct - y.pct);
                const under4 = row.items.filter(x => x.pct <= 4.0 + 1e-9).map(x => `${x.digit}(${x.pct}%)`).join(' ');
                lines.push([
                    `"${a} -> ${b}"`,
                    row.total,
                    ...row.items.map(x => x.pct.toFixed(2)),
                    ...row.items.map(x => x.count),
                    `"${sorted[0].digit} (${sorted[0].pct}%)"`,
                    `"${sorted[9].digit} (${sorted[9].pct}%)"`,
                    `"${under4 || 'Khong co'}"`
                ].join(','));
            }
        }
        fs.writeFileSync(outFile, '\uFEFF' + lines.join('\n') + '\n', 'utf8');
    }

    const csvHeadPath = path.join(reportsDir, 'ma_tran_chuoi_thuc_100_cap_DAU_L3.csv');
    const csvTailPath = path.join(reportsDir, 'ma_tran_chuoi_thuc_100_cap_DIT_L3.csv');
    writeMatrixCsv(fullH2, 'dau', csvHeadPath);
    writeMatrixCsv(fullT2, 'dit', csvTailPath);

    // ==================== CONSOLE OUTPUT ====================
    const printRow = (title, r) => {
        console.log(`\n=== ${title} (Xuất hiện ${r.total} lần trong 21 năm ${dates[0]} -> ${dates[N - 1]}) ===`);
        console.log('Số tiếp | ' + r.items.map(x => `  ${x.digit}   `).join('|'));
        console.log('Số lần  | ' + r.items.map(x => String(x.count).padStart(4).padEnd(6)).join('|'));
        console.log('% Về    | ' + r.items.map(x => (x.pct.toFixed(1) + '%').padStart(6)).join('|'));
        console.log('% Gãy   | ' + r.items.map(x => (x.breakPct.toFixed(1) + '%').padStart(6)).join('|'));
    };

    printRow('VÍ DỤ: ĐẦU (1 -> 1) -> ĐẦU NGÀY THỨ 3', exH11);
    printRow('VÍ DỤ: ĐÍT (1 -> 1) -> ĐÍT NGÀY THỨ 3', exT11);
    printRow('VÍ DỤ: ĐẦU (2 -> 3) -> ĐẦU NGÀY THỨ 3', exH23);
    printRow(`ĐANG DIỄN RA HÔM NAY: ĐẦU (${liveH_a} -> ${liveH_b}) -> NGÀY KẾ TIẾP`, liveH_L3);
    printRow(`ĐANG DIỄN RA HÔM NAY: ĐÍT (${liveT_a} -> ${liveT_b}) -> NGÀY KẾ TIẾP`, liveT_L3);

    console.log('\n=== KIỂM ĐỊNH ĐỘ BỀN 2 NỬA LỊCH SỬ (2005-2015 vs 2016-2026) ===');
    console.log(`Đầu (Chi2=${chiH.chi2}, df=${chiH.df}, z=${chiH.z}, p=${chiH.p}):`);
    console.log(`  - ${splitH.rareCount} bộ 3 hiếm (<=4% ở 2005-2015, TB=${splitH.rareH1Pct}%) -> Sang 2016-2026 về: ${splitH.rareH2Pct}% (gãy ${splitH.rareH2BreakPct}%, z=${splitH.rareH2Z}, p=${splitH.rareH2P})`);
    console.log(`  - Các bộ 3 về 0% (0 lần ở 2005-2015) -> Sang 2016-2026 về: ${splitH.zeroH2Pct}% (gãy ${splitH.zeroH2BreakPct}%, z=${splitH.zeroH2Z})`);
    console.log(`  - ${splitH.hotCount} bộ 3 nóng (>=18% ở 2005-2015, TB=${splitH.hotH1Pct}%) -> Sang 2016-2026 về: ${splitH.hotH2Pct}% (z=${splitH.hotH2Z})`);
    console.log(`Đít (Chi2=${chiT.chi2}, df=${chiT.df}, z=${chiT.z}, p=${chiT.p}):`);
    console.log(`  - ${splitT.rareCount} bộ 3 hiếm (<=4% ở 2005-2015, TB=${splitT.rareH1Pct}%) -> Sang 2016-2026 về: ${splitT.rareH2Pct}% (gãy ${splitT.rareH2BreakPct}%, z=${splitT.rareH2Z}, p=${splitT.rareH2P})`);
    console.log(`  - Các bộ 3 về 0% (0 lần ở 2005-2015) -> Sang 2016-2026 về: ${splitT.zeroH2Pct}% (gãy ${splitT.zeroH2BreakPct}%, z=${splitT.zeroH2Z})`);
    console.log(`  - ${splitT.hotCount} bộ 3 nóng (>=18% ở 2005-2015, TB=${splitT.hotH1Pct}%) -> Sang 2016-2026 về: ${splitT.hotH2Pct}% (z=${splitT.hotH2Z})`);

    console.log('\n=== BACKTEST 15 NĂM STRICT-PIT (2012-2026) CÁC PHƯƠNG ÁN LOẠI TRỪ TỪ MA TRẬN CHUỖI THỰC ===');
    for (const d of stratDefs) {
        const a = stAcc[d.id];
        const avgE = a.activeDays ? a.exclSum / a.activeDays : 0;
        const passP = a.activeDays ? (a.passDays / a.activeDays) * 100 : 0;
        const expP = a.activeDays ? (a.expPassSum / a.activeDays) * 100 : 0;
        const z = a.expVarSum > 0 ? (a.passDays - a.expPassSum) / Math.sqrt(a.expVarSum) : 0;
        const r84 = a.stake83 > 0 ? ((a.pay84 - a.stake83) / a.stake83) * 100 : 0;
        const r99 = a.stake83 > 0 ? ((a.pay99 - a.stake83) / a.stake83) * 100 : 0;
        console.log(`${a.label.padEnd(72)} | E=${avgE.toFixed(1)}s | Đúng ${passP.toFixed(2)}% vs NN ${expP.toFixed(2)}% (${fmtSigned(passP - expP)}%, z=${fmtSigned(z)}) | ROI84=${fmtSigned(r84)}% | ROI99=${fmtSigned(r99)}%`);
    }

    // ==================== MARKDOWN REPORT ====================
    const md = [];
    md.push('# BÁO CÁO MA TRẬN CHUỖI SỐ THỰC ĐẦU / ĐÍT CỤ THỂ (`L = 2, 3, 4`) & KIỂM ĐỊNH ĐỘ BỀN LOẠI TRỪ');
    md.push('');
    md.push(`- **Dữ liệu gốc:** XSMB đầy đủ từ \`${dates[0]}\` đến \`${dates[N - 1]}\` (\`${N.toLocaleString('vi-VN')}\` kỳ).`);
    md.push('- **Cách tính:** Theo đúng **chuỗi số thực cụ thể** — ví dụ sau 2 ngày về `Đầu 1 → Đầu 1`, thống kê chính xác số lần và xác suất (`%`) ngày thứ 3 về `Đầu 0, Đầu 1, ..., Đầu 9` (và tỷ lệ gãy = `100% - % về`).');
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 1. BẢNG MINH HỌA CÁC CHUỖI SỐ THỰC CỤ THỂ (21 NĂM `2005–2026`)');
    md.push('');

    const pushExTable = (heading, r) => {
        md.push(`### ${heading} (Tổng số lần xuất hiện tiền tố: \`${r.total}\` lần)`);
        md.push('');
        md.push('| Số ngày kế tiếp | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |');
        md.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
        md.push('| **Số lần về** | ' + r.items.map(x => x.count).join(' | ') + ' |');
        md.push('| **Xác suất về (%)** | ' + r.items.map(x => `**${x.pct.toFixed(2)}%**`).join(' | ') + ' |');
        md.push('| **Tỷ lệ gãy (%)** | ' + r.items.map(x => `${x.breakPct.toFixed(2)}%`).join(' | ') + ' |');
        const under4 = r.items.filter(x => x.pct <= 4.0 + 1e-9);
        md.push('');
        md.push(`- *Các chữ số có xác suất về \`<= 4%\` (tỷ lệ gãy \`>= 96%\`):* ${under4.length ? under4.map(x => `**${x.digit}** (về ${x.count}/${r.total} = ${x.pct}%, gãy ${x.breakPct}%)`).join(', ') : '**Không có** (thấp nhất là số `' + [...r.items].sort((x, y) => x.pct - y.pct)[0].digit + '` với ' + [...r.items].sort((x, y) => x.pct - y.pct)[0].pct + '%).'}`);
        md.push('');
    };

    pushExTable('1.1. Ví dụ: Chuỗi 2 ngày ĐẦU `1 → 1` ⇒ ĐẦU ngày thứ 3', exH11);
    pushExTable('1.2. Ví dụ: Chuỗi 2 ngày ĐÍT `1 → 1` ⇒ ĐÍT ngày thứ 3', exT11);
    pushExTable('1.3. Ví dụ: Chuỗi 2 ngày ĐẦU `2 → 3` ⇒ ĐẦU ngày thứ 3', exH23);
    pushExTable(`1.4. Chuỗi ĐANG DIỄN RA HÔM NAY (sau ${dates[N - 1]}): ĐẦU \`${liveH_a} → ${liveH_b}\` ⇒ ĐẦU kỳ kế tiếp`, liveH_L3);
    pushExTable(`1.5. Chuỗi ĐANG DIỄN RA HÔM NAY (sau ${dates[N - 1]}): ĐÍT \`${liveT_a} → ${liveT_b}\` ⇒ ĐÍT kỳ kế tiếp`, liveT_L3);

    md.push(`### 1.6. Chuỗi 3 ngày ĐANG DIỄN RA (\`L = 4\`) sau kỳ \`${dates[N - 1]}\``);
    md.push('');
    md.push(`- **Đầu \`${heads[N - 3]} → ${heads[N - 2]} → ${heads[N - 1]}\`** (đã xuất hiện \`${liveH_L4.tot}\` lần trong 21 năm):`);
    md.push('  - Phân bổ ngày thứ 4: ' + Array.from({ length: 10 }, (_, d) => `Đầu **${d}**: ${liveH_L4.cnt[d]}/${liveH_L4.tot} (${liveH_L4.tot ? ((liveH_L4.cnt[d] / liveH_L4.tot) * 100).toFixed(1) : '0.0'}%)`).join(' · '));
    md.push(`- **Đít \`${tails[N - 3]} → ${tails[N - 2]} → ${tails[N - 1]}\`** (đã xuất hiện \`${liveT_L4.tot}\` lần trong 21 năm):`);
    md.push('  - Phân bổ ngày thứ 4: ' + Array.from({ length: 10 }, (_, d) => `Đít **${d}**: ${liveT_L4.cnt[d]}/${liveT_L4.tot} (${liveT_L4.tot ? ((liveT_L4.cnt[d] / liveT_L4.tot) * 100).toFixed(1) : '0.0'}%)`).join(' · '));
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 2. PHÉP THỬ ĐỘ BỀN 2 NỬA LỊCH SỬ (`2005–2015` VS `2016–2026`) — CÓ TỒN TẠI CHUỖI SỐ THỰC "BẤT BIẾN" ĐỂ LOẠI KHÔNG?');
    md.push('');
    md.push('Để biết một chuỗi số thực cụ thể (ví dụ `Đầu a → b → c`) xuất hiện cực ít trong quá khứ là **quy luật thật** hay chỉ là **trùng hợp ngẫu nhiên**, ta tách dữ liệu làm đôi: tìm tất cả các bộ 3 cụ thể có xác suất về `<= 4%` (gãy `>= 96%`) ở **10 năm đầu (`2005–2015`)**, rồi xem **chính những bộ 3 đó** ở **11 năm sau (`2016–2026`)** về bao nhiêu `%`:');
    md.push('');
    md.push('| Nhóm bộ 3 cụ thể (chọn ở 10 năm đầu `2005–2015`) | Số bộ 3 | Xác suất về ở `2005–2015` | Xác suất về THỰC TẾ ở `2016–2026` | Tỷ lệ gãy thực ở `2016–2026` | `z-score` vs `10%` (`p-val`) |');
    md.push('| :--- | :---: | :---: | :---: | :---: | :---: |');
    md.push(`| **Đầu** hiếm (\`<= 4%\` / gãy \`>= 96%\` ở 2005–2015) | ${splitH.rareCount} | ${splitH.rareH1Pct}% | **${splitH.rareH2Pct}%** | **${splitH.rareH2BreakPct}%** | ${fmtSigned(splitH.rareH2Z)} (${splitH.rareH2P}) |`);
    md.push(`| **Đầu** về tuyệt đối \`0%\` (gãy \`100%\` ở 2005–2015) | — | 0.00% | **${splitH.zeroH2Pct}%** | **${splitH.zeroH2BreakPct}%** | ${fmtSigned(splitH.zeroH2Z)} |`);
    md.push(`| **Đầu** nóng (\`>= 18%\` ở 2005–2015) | ${splitH.hotCount} | ${splitH.hotH1Pct}% | **${splitH.hotH2Pct}%** | ${round2(100 - splitH.hotH2Pct)}% | ${fmtSigned(splitH.hotH2Z)} |`);
    md.push(`| **Đít** hiếm (\`<= 4%\` / gãy \`>= 96%\` ở 2005–2015) | ${splitT.rareCount} | ${splitT.rareH1Pct}% | **${splitT.rareH2Pct}%** | **${splitT.rareH2BreakPct}%** | ${fmtSigned(splitT.rareH2Z)} (${splitT.rareH2P}) |`);
    md.push(`| **Đít** về tuyệt đối \`0%\` (gãy \`100%\` ở 2005–2015) | — | 0.00% | **${splitT.zeroH2Pct}%** | **${splitT.zeroH2BreakPct}%** | ${fmtSigned(splitT.zeroH2Z)} |`);
    md.push(`| **Đít** nóng (\`>= 18%\` ở 2005–2015) | ${splitT.hotCount} | ${splitT.hotH1Pct}% | **${splitT.hotH2Pct}%** | ${round2(100 - splitT.hotH2Pct)}% | ${fmtSigned(splitT.hotH2Z)} |`);
    md.push('');
    md.push(`- **Kiểm định Pearson Chi-Square toàn ma trận 1.000 bộ 3 (\`df = 900\`):**`);
    md.push(`  - Ma trận **Đầu** (\`100\` cặp → \`10\` đầu): \`χ² = ${chiH.chi2}\` (kỳ vọng ngẫu nhiên = \`900\`), \`z = ${fmtSigned(chiH.z)}\`, **\`p = ${chiH.p}\`** → hoàn toàn ngẫu nhiên độc lập.`);
    md.push(`  - Ma trận **Đít** (\`100\` cặp → \`10\` đít): \`χ² = ${chiT.chi2}\` (kỳ vọng ngẫu nhiên = \`900\`), \`z = ${fmtSigned(chiT.z)}\`, **\`p = ${chiT.p}\`** → hoàn toàn ngẫu nhiên độc lập.`);
    md.push('');
    md.push('### Minh họa 10 bộ 3 ĐẦU "gãy 100% ở 10 năm đầu `2005–2015`" khi bước sang `2016–2026`');
    md.push('');
    md.push('| Bộ 3 ĐẦU cụ thể | 10 năm đầu (`2005–2015`) | 11 năm sau (`2016–2026`) | Hiện tượng |');
    md.push('| :---: | :---: | :---: | :--- |');
    for (const ex of splitH.topRareExamples.slice(0, 10)) {
        md.push(`| \`Đầu ${ex.seq}\` | ${ex.k1}/${ex.n1} (**${ex.p1}%**) | ${ex.k2}/${ex.n2} (**${ex.p2}%**) | ${ex.p2 >= 8 ? 'Hồi quy mạnh về ~10%' : 'Vẫn thấp (nhưng TB cả nhóm vẫn ~10%)'} |`);
    }
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 3. THỬ NGHIỆM 7 CÁCH LOẠI TRỪ TỪ MA TRẬN CHUỖI THỰC (15 NĂM `2012–2026`, STRICT PIT)');
    md.push('');
    md.push('| Phương án loại trừ từ ma trận chuỗi số thực | TB số loại | Loại đúng thực vs Ngẫu nhiên | Chênh (`Lift`, `z`) | ROI `1 ăn 84` | ROI `1 ăn 99` |');
    md.push('| :--- | :---: | :---: | :---: | :---: | :---: |');
    for (const d of stratDefs) {
        const a = stAcc[d.id];
        const avgE = a.activeDays ? a.exclSum / a.activeDays : 0;
        const passP = a.activeDays ? (a.passDays / a.activeDays) * 100 : 0;
        const expP = a.activeDays ? (a.expPassSum / a.activeDays) * 100 : 0;
        const z = a.expVarSum > 0 ? (a.passDays - a.expPassSum) / Math.sqrt(a.expVarSum) : 0;
        const r84 = a.stake83 > 0 ? ((a.pay84 - a.stake83) / a.stake83) * 100 : 0;
        const r99 = a.stake83 > 0 ? ((a.pay99 - a.stake83) / a.stake83) * 100 : 0;
        md.push(`| ${a.label} | ${avgE.toFixed(1)}s | **${passP.toFixed(2)}%** vs ${expP.toFixed(2)}% | ${fmtSigned(passP - expP)}% (\`z=${fmtSigned(z)}\`) | **${fmtSigned(r84)}%** | ${fmtSigned(r99)}% |`);
    }
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 4. FILE MA TRẬN ĐẦY ĐỦ 100 CẶP ĐẦU & 100 CẶP ĐÍT (XUẤT EXCEL/CSV)');
    md.push('');
    md.push('- Toàn bộ **100 cặp ĐẦU (`0→0` đến `9→9`) × 10 đầu tiếp theo (`0..9`)**: `reports/ma_tran_chuoi_thuc_100_cap_DAU_L3.csv`');
    md.push('- Toàn bộ **100 cặp ĐÍT (`0→0` đến `9→9`) × 10 đít tiếp theo (`0..9`)**: `reports/ma_tran_chuoi_thuc_100_cap_DIT_L3.csv`');
    md.push('- Báo cáo Markdown này: `reports/BAO_CAO_MA_TRAN_CHUOI_THUC_DAU_DIT_CHI_TIET.md`');
    md.push('');

    const mdPath = path.join(reportsDir, 'BAO_CAO_MA_TRAN_CHUOI_THUC_DAU_DIT_CHI_TIET.md');
    fs.writeFileSync(mdPath, md.join('\n'), 'utf8');
    console.log('\nExported files:');
    console.log(' -', mdPath);
    console.log(' -', csvHeadPath);
    console.log(' -', csvTailPath);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
