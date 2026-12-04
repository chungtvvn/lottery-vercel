/**
 * DỰNG LẠI SIÊU DÀN ĐỀ (SUPER FUSION) CHO 2008–2026 — 100% Strict PIT
 * --------------------------------------------------------------------
 * Pipeline sản xuất (lowCapital / combinedLinear5Ai):
 *   TriCore 24s (meta 3.0 + dual 2.0 + markov 1.5 + penta 1.0, bỏ 6 số gan nhất)
 *   + 5AI Ensemble Đề 50s (25 X2 + 25 X1)
 *   + Dự đoán Chẵn/Lẻ optimalHybrid (Markov + chuỗi bệt) -> lọc Anti-Parity
 *   -> Sweet-Spot pool17/pool15, Core Intersect, Governor SKILL/NORMAL, Tri-Tier, PA-B
 *   -> rankSuperFusionNumbers (+ loại trừ Linear v2)
 *
 * R0: dùng đúng TriCore & Chẵn/Lẻ của hệ thống (chỉ có 2026) -> phải khớp Siêu Dàn sản xuất.
 * R1: thay phần không tái tạo được (MetaLearner/DualMerge/PentaCore dựa trên snapshot sống)
 *     bằng các engine tính được từ dữ liệu thô (Markov Gap, Bayes Dạng Số, Đồ Thị Vị Trí).
 *     Nếu R1 bám sát R0 ở 2026 -> chạy R1 cho 2008–2025 là phép thử ngoài mẫu có ý nghĩa.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws, FastDeState, computeDe5AIScores } = require('../lib/services/ai5EnsembleDeService');
const { createPitTracker, updatePitTracker, extractOngoingLinearStreaks, scoreDaySignals } = require('../lib/services/basicLinearStreakSignalService');
const { rankSuperFusionNumbers } = require('../lib/services/lowCapitalOptimalService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');
const { predictDeMarkovGapHazard, predictBayesFormDe, predictDePositionalGraphFlow } = require('../lib/services/aiLotteryResearchService');

const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((+v || 0).toFixed(1));
const r2 = v => Number((+v || 0).toFixed(2));
const OPP = { LL: 'CC', CC: 'LL', CL: 'LC', LC: 'CL' };
const formOf = s => (parseInt(s[0], 10) % 2 === 0 ? 'C' : 'L') + (parseInt(s[1], 10) % 2 === 0 ? 'C' : 'L');

function erfc(x) {
    const t = 1 / (1 + 0.5 * Math.abs(x));
    const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? y : 2 - y;
}
const pOne = z => 0.5 * erfc(z / Math.SQRT2);

// ---------- Pipeline Đề Tinh Gọn tái tạo ----------
function coldest6(specials, i) {
    const gaps = new Array(100).fill(9999);
    let found = 0;
    for (let step = 0; step < 100 && i - 1 - step >= 0; step++) {
        const sp = specials[i - 1 - step];
        if (gaps[sp] === 9999) { gaps[sp] = step; if (++found === 100) break; }
    }
    return new Set(Array.from({ length: 100 }, (_, n) => n).sort((a, b) => gaps[b] - gaps[a]).slice(0, 6));
}

function parityOptimalHybrid(specials, i, markovNums) {
    const prev = pad2(specials[i - 1]);
    const prevH = parseInt(prev[0], 10) % 2 === 0, prevT = parseInt(prev[1], 10) % 2 === 0;
    let sh = 1;
    for (let k = i - 2; k >= 0; k--) { if ((Math.floor(specials[k] / 10) % 2 === 0) === prevH) sh++; else break; }
    const streakPredHead = sh >= 2 ? !prevH : prevH;
    let hC = 0, hL = 0, tC = 0, tL = 0;
    for (const n of markovNums.map(pad2)) {
        if (parseInt(n[0], 10) % 2 === 0) hC++; else hL++;
        if (parseInt(n[1], 10) % 2 === 0) tC++; else tL++;
    }
    const predHead = sh >= 3 ? streakPredHead : hC >= hL;
    const predTail = tC >= tL;
    return (predHead ? 'C' : 'L') + (predTail ? 'C' : 'L');
}

function buildSuperFromComponents(triNums24, ai5Top25, ai5Bot25, predForm, evalLin) {
    const opp = OPP[predForm] || 'CC';
    const anti = arr => arr.map(pad2).filter(n => formOf(n) !== opp);
    const triTop = anti(triNums24.slice(0, 12)), triBot = anti(triNums24.slice(12, 24));
    const triFiltered = [...triTop, ...triBot];
    const aTop = anti(ai5Top25), aBot = anti(ai5Bot25);
    const x2_12 = aTop.slice(0, 12);
    const x1_all = [...aTop.slice(12), ...aBot];
    const pool17 = [...x2_12, ...x1_all.slice(0, 5)];
    const pool15 = [...x2_12, ...x1_all.slice(0, 3)];
    const triSet = new Set(triFiltered);
    const intersect = pool17.filter(n => triSet.has(n));
    const pHead = predForm[0];
    const sameHead = triFiltered.filter(n => formOf(n)[0] === pHead);
    const sameTail = triFiltered.filter(n => formOf(n)[0] !== pHead);
    const t1 = intersect.filter(n => formOf(n)[0] === pHead);
    const t2 = sameHead.filter(n => !t1.includes(n));
    const isSkill = t1.length >= 2;
    const govX3 = isSkill ? t1 : [];
    const govX2 = isSkill ? t2 : [];
    const govX1 = isSkill ? sameTail : pool15;
    const ranked = rankSuperFusionNumbers(govX3, govX2, govX1, intersect, sameHead, sameTail, evalLin);
    return { ranked, isSkill, coreSize: intersect.length };
}

function scoreTop(numsScored, order) {
    // numsScored: Map num->score ; order: tie-break rank map
    return [...numsScored.keys()].sort((a, b) => (numsScored.get(b) - numsScored.get(a)) || ((order.get(a) ?? 999) - (order.get(b) ?? 999)) || (a - b));
}

function evalDe(sp, x2, x1) {
    const s = x2.length * 2000 + x1.length * 1000;
    const p = x2.includes(sp) ? 168000 : x1.includes(sp) ? 84000 : 0;
    return { stakeK: s, payoutK: p, hit: p > 0 };
}

function summarize(rows, k) {
    const n = rows.length;
    if (!n) return null;
    const hits = rows.filter(r => r.hit).length;
    const p0 = k / 100;
    const z = (hits - n * p0) / Math.sqrt(n * p0 * (1 - p0));
    const s = rows.reduce((a, r) => a + r.stakeK, 0), p = rows.reduce((a, r) => a + r.payoutK, 0);
    let eq = 0, pk = 0, dd = 0;
    for (const r of rows) { eq += r.payoutK - r.stakeK; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
    return { n, hits, hitRate: r2(hits / n * 100), expected: k, z: r2(z), p: Number(pOne(z).toExponential(1)), roi: r1((p - s) / s * 100), profitM: r1((p - s) / 1000), maxDDM: r1(dd / 1000) };
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    setLiveDrawsFromRaw(raw);
    const cd = loadCompactDraws();
    if (cd.length !== raw.length) throw new Error(`Lệch số kỳ raw=${raw.length} compact=${cd.length}`);
    const specials = cd.map(d => d[1][0]);
    const dl = cd.map(([iso, p]) => ({ iso: String(iso).slice(0, 10), special: pad2(p[0]) }));

    // Dữ liệu sản xuất 2026 cho R0
    const { loadJsonWithSupabaseFallback } = require('../lib/data-access');
    const adv = await loadJsonWithSupabaseFallback('cached_daily_method_advisor.json');
    const prodTri = new Map((adv.triCoreDe?.allDaysLedger || []).map(r => [String(r.date).slice(0, 10), (r.numbers || []).map(Number)]));
    const prodParity = new Map((adv.deParityResearch?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r.methods?.optimalHybrid?.predForm]));
    const dtg = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtg?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const pit = createPitTracker();
    const deState = new FastDeState(cd, 0);
    const out = { R0: [], R1a: [], R1b: [], PROD: [], MARKOV: [], AI5: [] };
    let parityMatch = 0, parityTotal = 0, triMatchSum = 0, triTotal = 0;
    const overlap = { R0: [], R1a: [], R1b: [] };

    for (let i = 0; i < cd.length; i++) {
        const d = String(cd[i][0]).slice(0, 10);
        const spInt = specials[i], sp = pad2(spInt);
        let og = null, lin = null;
        if (i >= 1) { og = extractOngoingLinearStreaks(dl, i - 1); lin = scoreDaySignals(og, pit, i / 365); }

        if (d >= '2008-01-01' && lin) {
            const hist = raw.slice(0, i);
            const mk = predictDeMarkovGapHazard(hist, 43);
            const markovNums = mk.numbers.map(Number);
            const res = computeDe5AIScores(cd, i, deState.deAll, deState.deSeen);
            const predFormRaw = parityOptimalHybrid(specials, i, markovNums);
            const cold = coldest6(specials, i);

            // R1a: TriCore' = Markov theo thứ tự điểm, bỏ 6 số gan nhất
            const tri1a = markovNums.filter(n => !cold.has(n)).slice(0, 24);
            // R1b: TriCore' = 1.5·Markov + 1.0·Bayes + 1.0·Đồ Thị (đều tính từ dữ liệu thô), bỏ 6 số gan nhất
            const bayes = (predictBayesFormDe(hist, 43) || []).map(x => Number(typeof x === 'object' ? (x.num ?? x.number ?? x.n) : x));
            const graph = (predictDePositionalGraphFlow(hist, 43).numbers || []).map(Number);
            const sc = new Map(Array.from({ length: 100 }, (_, n) => [n, 0]));
            markovNums.forEach(n => sc.set(n, sc.get(n) + 1.5));
            bayes.forEach(n => { if (n >= 0 && n < 100) sc.set(n, sc.get(n) + 1.0); });
            graph.forEach(n => sc.set(n, sc.get(n) + 1.0));
            const mkOrder = new Map(markovNums.map((n, k) => [n, k]));
            const tri1b = scoreTop(sc, mkOrder).filter(n => !cold.has(n)).slice(0, 24);

            const sR1a = buildSuperFromComponents(tri1a, res.top25, res.bot25, predFormRaw, lin);
            const sR1b = buildSuperFromComponents(tri1b, res.top25, res.bot25, predFormRaw, lin);
            const push = (key, ranked, extra = {}) => {
                const top15 = ranked.slice(0, 15).map(pad2);
                const e10 = evalDe(sp, top15.slice(0, 3), top15.slice(3, 10));
                const e15 = evalDe(sp, top15.slice(0, 3), top15.slice(3, 15));
                out[key].push({ date: d, top15, h10: top15.slice(0, 10).includes(sp), h15: top15.includes(sp), e10, e15, ...extra });
            };
            push('R1a', sR1a.ranked, { isSkill: sR1a.isSkill });
            push('R1b', sR1b.ranked, { isSkill: sR1b.isSkill });
            push('MARKOV', markovNums.map(pad2));
            push('AI5', res.ranking.map(x => x[0]));

            if (d >= '2026-01-01' && prodTri.has(d) && dtgMap.has(d)) {
                const pf = prodParity.get(d);
                if (pf) { parityTotal++; if (pf === predFormRaw) parityMatch++; }
                const triProd = prodTri.get(d);
                triTotal++; triMatchSum += tri1b.filter(n => triProd.includes(n)).length / 24;
                const sR0 = buildSuperFromComponents(triProd, res.top25, res.bot25, pf || predFormRaw, lin);
                // Siêu Dàn sản xuất (giống lowCapitalOptimalService)
                const r = dtgMap.get(d);
                const sk = !!r.governor?.isSkill;
                const g3 = sk ? (r.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const g2 = sk ? (r.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const g1 = sk ? (r.consensus?.tri_tier?.x1 || []).map(pad2) : (r.sweetSpot?.pool15 || []).map(pad2);
                const core = (r.consensus?.core_intersect?.numbers || []).map(pad2);
                const prodRanked = rankSuperFusionNumbers(g3, g2, g1, core, (r.triCore?.paB?.x2 || []).map(pad2), (r.triCore?.paB?.x1 || []).map(pad2), lin);
                push('R0', sR0.ranked, { isSkill: sR0.isSkill });
                push('PROD', prodRanked, { isSkill: sk });
                const p15 = new Set(prodRanked.slice(0, 15));
                overlap.R0.push(sR0.ranked.slice(0, 15).filter(n => p15.has(n)).length);
                overlap.R1a.push(sR1a.ranked.slice(0, 15).filter(n => p15.has(n)).length);
                overlap.R1b.push(sR1b.ranked.slice(0, 15).filter(n => p15.has(n)).length);
            }
        }
        deState.advance(i, spInt);
        if (og) updatePitTracker(pit, og, sp, dl[i - 1].iso);
    }
    console.log(`Hoàn tất ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);

    const avg = a => a.length ? r2(a.reduce((x, y) => x + y, 0) / a.length) : 0;
    console.log('=== 1. KIỂM TRA TÁI TẠO TRÊN 2026 ===');
    console.log(`  Chẵn/Lẻ optimalHybrid tính lại từ dữ liệu thô khớp hệ thống: ${parityMatch}/${parityTotal} = ${r1(parityMatch / parityTotal * 100)}%`);
    console.log(`  TriCore' (R1b) trùng TriCore sản xuất: TB ${r1(triMatchSum / triTotal * 100)}% số`);
    console.log(`  Trùng Top15 với Siêu Dàn sản xuất: R0 ${avg(overlap.R0)}/15 · R1a ${avg(overlap.R1a)}/15 · R1b ${avg(overlap.R1b)}/15`);

    const periods = [
        ['2008–2013', r => r.date < '2014-01-01'],
        ['2014–2019', r => r.date >= '2014-01-01' && r.date < '2020-01-01'],
        ['2008–2019', r => r.date < '2020-01-01'],
        ['2020–2025', r => r.date >= '2020-01-01' && r.date < '2026-01-01'],
        ['2026', r => r.date >= '2026-01-01'],
        ['2026 H1', r => r.date >= '2026-01-01' && r.date < '2026-08-28'],
        ['2026 Live', r => r.date >= '2026-08-28']
    ];
    const results = {};
    console.log('\n=== 2. TẦN SUẤT TRÚNG TOP 15 (kỳ vọng ngẫu nhiên 15%) & ROI Super15 (3X2+12X1, ngẫu nhiên −16%) ===');
    for (const key of ['PROD', 'R0', 'R1b', 'R1a', 'MARKOV', 'AI5']) {
        results[key] = {};
        const cells = periods.map(([lbl, f]) => {
            const rows = out[key].filter(f);
            if (!rows.length) return `| ${lbl.padEnd(9)} —`.padEnd(40);
            const s15 = summarize(rows.map(r => ({ hit: r.h15, ...r.e15 })), 15);
            const s10 = summarize(rows.map(r => ({ hit: r.h10, ...r.e10 })), 10);
            results[key][lbl] = { top15: s15, top10: s10 };
            return `| ${lbl.padEnd(9)} ${String(s15.n).padStart(4)}k ${s15.hitRate}% z${s15.z} ROI ${s15.roi}%`.padEnd(40);
        });
        console.log(key.padEnd(7) + cells.join(''));
    }

    console.log('\n=== 3. TỔNG HỢP R1b (TÁI TẠO TỪ DỮ LIỆU THÔ) 2008–2025 — PHÉP THỬ NGOÀI MẪU ===');
    for (const [lbl, f] of [['2008–2025', r => r.date < '2026-01-01'], ['2026', r => r.date >= '2026-01-01']]) {
        for (const key of ['R1b', 'R1a']) {
            const rows = out[key].filter(f);
            const s15 = summarize(rows.map(r => ({ hit: r.h15, ...r.e15 })), 15);
            const s10 = summarize(rows.map(r => ({ hit: r.h10, ...r.e10 })), 10);
            console.log(`  ${key} ${lbl}: Top15 ${s15.hits}/${s15.n} = ${s15.hitRate}% (z ${s15.z}, p ${s15.p}) ROI15 ${s15.roi}% | Top10 ${s10.hitRate}% (z ${s10.z}) ROI10 ${s10.roi}%`);
        }
    }

    // Theo từng năm cho R1b
    const years = [...new Set(out.R1b.map(r => r.date.slice(0, 4)))].sort();
    const byYear = years.map(y => {
        const rows = out.R1b.filter(r => r.date.startsWith(y));
        return { year: y, ...summarize(rows.map(r => ({ hit: r.h15, ...r.e15 })), 15) };
    });
    console.log('\n  R1b từng năm (Top15 hit% / z):', byYear.map(y => `${y.year}:${y.hitRate}%(${y.z})`).join(' '));

    const outPath = path.join(__dirname, '..', 'data', 'super_de_rebuild_validation.json');
    fs.writeFileSync(outPath, JSON.stringify({
        generatedAt: new Date().toISOString(),
        dataThrough: out.R1b.at(-1)?.date,
        reproduction: {
            parityMatchPct: r1(parityMatch / parityTotal * 100),
            triCoreOverlapPct: r1(triMatchSum / triTotal * 100),
            top15OverlapWithProd: { R0: avg(overlap.R0), R1a: avg(overlap.R1a), R1b: avg(overlap.R1b) }
        },
        periods: periods.map(p => p[0]),
        results,
        r1bByYear: byYear,
        r1aByYear: years.map(y => {
            const rows = out.R1a.filter(r => r.date.startsWith(y));
            return { year: y, ...summarize(rows.map(r => ({ hit: r.h15, ...r.e15 })), 15) };
        })
    }));
    console.log(`\nĐã lưu ${outPath}`);
}

main().catch(e => { console.error(e); process.exit(1); });
