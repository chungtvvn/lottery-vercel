/**
 * BÁO CÁO STRICT POINT-IN-TIME 15 NĂM (2012–2026) — KỶ LỤC LỊCH SỬ
 * -----------------------------------------------------------------
 * Cam kết 100% Strict Point-In-Time (D-1):
 *   - Tại ngày D, mọi tín hiệu chuỗi tuyến tính, kỷ lục PIT, Bayesian Log-Survival v2,
 *     5AI Ensemble Đề, Markov Gap Hazard, Chẵn/Lẻ optimalHybrid và xếp hạng dàn số
 *     CHỈ đọc dữ liệu lịch sử <= D-1.
 *   - Tuyệt đối KHÔNG lấy dữ liệu của ngày D hoặc các ngày sau D đưa vào dự đoán.
 *   - Cập nhật PIT Tracker & trạng thái lịch sử CHỈ thực hiện SAU KHI đã chốt đối soát ngày D.
 *
 * 3 Phương pháp đánh giá theo từng tháng, từng năm và lũy kế 15 năm (2012-01-01 -> nay):
 *   1. 🏆 Siêu Dàn Đề Hội Tụ 20s (3 X3 + 7 X2 + 10 X1 · Lọc Linear v2) — Vốn 33M/ngày (X3: 252M, X2: 168M, X1: 84M)
 *   2. 🔥 Đề Dynamic Governor + Cắt Lót X1 (Top 20 Bayesian v2) — SKILL: X3+X2+X1 lọc | NORMAL: Pool15 lọc
 *   3. 🎲 Đánh 15 số Lô phẳng theo Top 15 Loại Bayesian v2 (2.2M/1 con = 33M/ngày, mỗi nháy 27 giải ăn 8M)
 *
 * Xuất file báo cáo:
 *   - reports/BAO_CAO_STRICT_PIT_15_NAM_KY_LUC_LICH_SU.md
 *   - reports/bao_cao_15_nam_theo_thang_strict_pit.csv
 *   - data/records_15y_strict_pit_summary.json
 */

'use strict';

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws, FastDeState, computeDe5AIScores } = require('../lib/services/ai5EnsembleDeService');
const { predictDeMarkovGapHazard, extract27Prizes } = require('../lib/services/aiLotteryResearchService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals,
    buildSuperFusionSelection
} = require('../lib/services/basicLinearStreakSignalService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');

const START_DATE = '2012-01-01'; // Đúng 15 năm: 2012, 2013, ..., 2026
const OPP = { LL: 'CC', CC: 'LL', CL: 'LC', LC: 'CL' };
const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((Number(v) || 0).toFixed(1));
const r2 = v => Number((Number(v) || 0).toFixed(2));
const formOf = s => (parseInt(s[0], 10) % 2 === 0 ? 'C' : 'L') + (parseInt(s[1], 10) % 2 === 0 ? 'C' : 'L');
const fmtM = v => {
    const n = r1(v);
    return `${n > 0 ? '+' : ''}${n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M`;
};

function wilsonLB(wins, total, z = 1.96) {
    if (!total || wins <= 0) return 0;
    const p = wins / total;
    const z2 = z * z;
    return r1(Math.max(0, ((p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / (1 + z2 / total)) * 100));
}

function coldest6PIT(specials, idxBefore) {
    // Strictly reads indices <= idxBefore (i.e. <= D-1)
    const gaps = new Array(100).fill(9999);
    let found = 0;
    for (let step = 0; step < 100 && idxBefore - step >= 0; step++) {
        const sp = specials[idxBefore - step];
        if (gaps[sp] === 9999) {
            gaps[sp] = step;
            if (++found === 100) break;
        }
    }
    return new Set(
        Array.from({ length: 100 }, (_, n) => n)
            .sort((a, b) => (gaps[b] - gaps[a]) || (a - b))
            .slice(0, 6)
    );
}

function parityOptimalHybridPIT(specials, idxBefore, markovNums) {
    // Strictly reads indices <= idxBefore (i.e. <= D-1)
    const prev = pad2(specials[idxBefore]);
    const prevH = parseInt(prev[0], 10) % 2 === 0;
    let sh = 1;
    for (let k = idxBefore - 1; k >= 0; k--) {
        if ((Math.floor(specials[k] / 10) % 2 === 0) === prevH) sh++;
        else break;
    }
    const streakPredHead = sh >= 2 ? !prevH : prevH;
    let hC = 0, hL = 0, tC = 0, tL = 0;
    for (const n of markovNums.map(pad2)) {
        if (parseInt(n[0], 10) % 2 === 0) hC++; else hL++;
        if (parseInt(n[1], 10) % 2 === 0) tC++; else tL++;
    }
    const predHead = sh >= 3 ? streakPredHead : (hC >= hL);
    const predTail = tC >= tL;
    return (predHead ? 'C' : 'L') + (predTail ? 'C' : 'L');
}

function buildStrictPitDeComponents(triNums24, ai5Top25, ai5Bot25, predForm) {
    const opp = OPP[predForm] || 'CC';
    const anti = arr => arr.map(pad2).filter(n => formOf(n) !== opp);
    const triTop = anti(triNums24.slice(0, 12));
    const triBot = anti(triNums24.slice(12, 24));
    const triFiltered = [...triTop, ...triBot];

    const aTop = anti(ai5Top25);
    const aBot = anti(ai5Bot25);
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

    return {
        isSkill,
        govX3: isSkill ? t1 : [],
        govX2: isSkill ? t2 : [],
        govX1: isSkill ? sameTail : pool15,
        coreNums: intersect,
        paBX2: sameHead,
        paBX1: sameTail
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
        isWin: profitK > 0,
        hitTier,
        stakeK,
        payoutK,
        profitK,
        hits: payoutK > 0 ? 1 : 0
    };
}

function evalLoBayes15(nums15, prizes27) {
    const list = nums15.map(pad2);
    const p27Count = {};
    for (const p of prizes27) p27Count[p] = (p27Count[p] || 0) + 1;
    let hits = 0;
    for (const n of list) hits += (p27Count[n] || 0);
    const stakeK = list.length * 2200; // 15 * 2.2M = 33M
    const payoutK = hits * 8000;       // 8M / nháy
    const profitK = payoutK - stakeK;
    return {
        played: list.length > 0,
        isHit: hits > 0,
        isWin: profitK > 0, // >= 5 nháy (40M > 33M) mới có lãi
        hits,
        stakeK,
        payoutK,
        profitK
    };
}

function summarizeSeries(rows = []) {
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    let stakeK = 0, payoutK = 0, wins = 0, hitDays = 0, totalHits = 0;
    let eq = 0, peak = 0, maxDD = 0, curLoss = 0, maxLossStreak = 0;
    for (const r of active) {
        stakeK += r.stakeK;
        payoutK += r.payoutK;
        const p = r.payoutK - r.stakeK;
        eq += p;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (p > 0) { wins++; curLoss = 0; }
        else { curLoss++; if (curLoss > maxLossStreak) maxLossStreak = curLoss; }
        if (r.isHit) hitDays++;
        totalHits += Number(r.hits || 0);
    }
    const profitK = payoutK - stakeK;
    return {
        days,
        wins,
        hitDays,
        totalHits,
        avgHits: days ? r2(totalHits / days) : 0,
        winRate: days ? r1((wins / days) * 100) : 0,
        hitRate: days ? r1((hitDays / days) * 100) : 0,
        lb95: wilsonLB(wins, days),
        avgStakeM: days ? r1((stakeK / days) / 1000) : 0,
        stakeM: r1(stakeK / 1000),
        payoutM: r1(payoutK / 1000),
        profitM: r1(profitK / 1000),
        roi: stakeK > 0 ? r1((profitK / stakeK) * 100) : 0,
        maxDDM: r1(maxDD / 1000),
        maxLossStreak
    };
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || [])
        .map(row => {
            const iso = String(row.isoDate || (row.date ? row.date.split('/').reverse().join('-') : '')).slice(0, 10);
            const sp = pad2(row.special ?? row.giaiDacBiet ?? '');
            const p27 = extract27Prizes(row);
            if (!iso || !/^\d{2}$/.test(sp) || p27.length < 27) return null;
            return { ...row, iso, date: iso, special: sp, specialInt: parseInt(sp, 10), prizes27: p27 };
        })
        .filter(Boolean)
        .sort((a, b) => a.iso.localeCompare(b.iso));

    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    if (compactDraws.length !== raw.length) {
        throw new Error(`Lệch số kỳ raw (${raw.length}) vs compactDraws (${compactDraws.length})`);
    }

    // Dữ liệu 2026 Production để đối chiếu minh bạch
    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const drawsLinear = raw.map(r => ({ iso: r.iso, special: r.special }));
    const specials = raw.map(r => r.specialInt);

    const pit = createPitTracker();
    const deState = new FastDeState(compactDraws, 0);

    // 15-year strict-PIT series (2012-01-01 -> latest)
    const series15Y = {
        super20: [],
        govPrune20: [],
        loBayes15: []
    };

    // 2026 Production comparison series
    const series2026Prod = {
        super20: [],
        govPrune20: [],
        loBayes15: []
    };

    // Warm up deState for idx = 0 before loop starts (idx predicts idx+1)
    for (let idx = 0; idx < raw.length - 1; idx++) {
        // After processing draw idx, advance deState so deState contains draws [0..idx] (<= D-1!)
        deState.advance(idx, specials[idx]);

        const nextDraw = raw[idx + 1]; // Ngày D cần dự đoán & đối soát
        const targetDate = nextDraw.iso;
        const yearsElapsed = (idx + 1) / 365;

        // STRICT PIT D-1: chỉ đọc draws[0..idx] và pit tích lũy từ trước D!
        const ongoing = extractOngoingLinearStreaks(drawsLinear, idx);
        const evalDay = scoreDaySignals(ongoing, pit, yearsElapsed);

        if (targetDate >= START_DATE) {
            // 1) Lô 15 số Top 15 Loại Bayesian v2 (2.2M/con) — 100% đồng nhất production suốt 15 năm!
            const loRes = evalLoBayes15(evalDay.exclBayes15 || [], nextDraw.prizes27);
            series15Y.loBayes15.push({ date: targetDate, ...loRes });

            // 2) Tái tạo 100% Strict-PIT thuần dữ liệu thô (D-1) cho Siêu Dàn 20s & Gov Cắt X1 Bayes20
            const histPrior = raw.slice(0, idx + 1); // STRICTLY [0..idx] <= D-1
            const mk = predictDeMarkovGapHazard(histPrior, 43);
            const markovNums = mk.numbers.map(Number);
            const cold = coldest6PIT(specials, idx);
            const tri24 = markovNums.filter(n => !cold.has(n)).slice(0, 24);
            const ai5Res = computeDe5AIScores(compactDraws, idx + 1, deState.deAll, deState.deSeen);
            const predForm = parityOptimalHybridPIT(specials, idx, markovNums);

            const comp = buildStrictPitDeComponents(tri24, ai5Res.top25, ai5Res.bot25, predForm);
            const sel = buildSuperFusionSelection(
                comp.govX3, comp.govX2, comp.govX1,
                comp.coreNums, comp.paBX2, comp.paBX1,
                evalDay
            );

            const superEval = evalTieredDe(sel.superFusion.x3, sel.superFusion.x2, sel.superFusion.x1, nextDraw.special);
            const govEval = evalTieredDe(sel.govPruneBayes20.x3, sel.govPruneBayes20.x2, sel.govPruneBayes20.x1, nextDraw.special);

            series15Y.super20.push({ date: targetDate, ...superEval });
            series15Y.govPrune20.push({ date: targetDate, ...govEval });

            // 3) Đối chiếu riêng bản Production 2026 (nếu có trong dtgMap)
            if (targetDate >= '2026-01-01' && dtgMap.has(targetDate)) {
                const dtg = dtgMap.get(targetDate);
                const isSkill = Boolean(dtg.governor?.isSkill);
                const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);
                const prodSel = buildSuperFusionSelection(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalDay);

                series2026Prod.super20.push({
                    date: targetDate,
                    ...evalTieredDe(prodSel.superFusion.x3, prodSel.superFusion.x2, prodSel.superFusion.x1, nextDraw.special)
                });
                series2026Prod.govPrune20.push({
                    date: targetDate,
                    ...evalTieredDe(prodSel.govPruneBayes20.x3, prodSel.govPruneBayes20.x2, prodSel.govPruneBayes20.x1, nextDraw.special)
                });
                series2026Prod.loBayes15.push({ date: targetDate, ...loRes });
            }
        }

        // STRICT PIT UPDATE: chỉ cập nhật pit SAU KHI đã đối soát xong ngày D (nextDraw)!
        updatePitTracker(pit, ongoing, nextDraw.special, raw[idx].iso);
    }

    const total15Y = {
        super20: summarizeSeries(series15Y.super20),
        govPrune20: summarizeSeries(series15Y.govPrune20),
        loBayes15: summarizeSeries(series15Y.loBayes15)
    };
    const total2026Prod = {
        super20: summarizeSeries(series2026Prod.super20),
        govPrune20: summarizeSeries(series2026Prod.govPrune20),
        loBayes15: summarizeSeries(series2026Prod.loBayes15)
    };

    // Group by Year (2012..2026) with running cumulative profit across 15 years
    const years = [...new Set(series15Y.loBayes15.map(r => r.date.slice(0, 4)))].sort();
    let cumY_S = 0, cumY_G = 0, cumY_L = 0;
    const byYear = years.map(y => {
        const s = summarizeSeries(series15Y.super20.filter(r => r.date.startsWith(y)));
        const g = summarizeSeries(series15Y.govPrune20.filter(r => r.date.startsWith(y)));
        const l = summarizeSeries(series15Y.loBayes15.filter(r => r.date.startsWith(y)));
        cumY_S = r1(cumY_S + s.profitM);
        cumY_G = r1(cumY_G + g.profitM);
        cumY_L = r1(cumY_L + l.profitM);
        return { year: y, super20: { ...s, cumM: cumY_S }, govPrune20: { ...g, cumM: cumY_G }, loBayes15: { ...l, cumM: cumY_L } };
    });

    // Group by Month (2012-01..2026-12) with running cumulative profit across 15 years
    const months = [...new Set(series15Y.loBayes15.map(r => r.date.slice(0, 7)))].sort();
    let cumM_S = 0, cumM_G = 0, cumM_L = 0;
    const byMonth = months.map(m => {
        const s = summarizeSeries(series15Y.super20.filter(r => r.date.startsWith(m)));
        const g = summarizeSeries(series15Y.govPrune20.filter(r => r.date.startsWith(m)));
        const l = summarizeSeries(series15Y.loBayes15.filter(r => r.date.startsWith(m)));
        cumM_S = r1(cumM_S + s.profitM);
        cumM_G = r1(cumM_G + g.profitM);
        cumM_L = r1(cumM_L + l.profitM);
        return { month: m, super20: { ...s, cumM: cumM_S }, govPrune20: { ...g, cumM: cumM_G }, loBayes15: { ...l, cumM: cumM_L } };
    });

    // 2026 Production by Month
    const months26 = [...new Set(series2026Prod.loBayes15.map(r => r.date.slice(0, 7)))].sort();
    let c26S = 0, c26G = 0, c26L = 0;
    const byMonth2026Prod = months26.map(m => {
        const s = summarizeSeries(series2026Prod.super20.filter(r => r.date.startsWith(m)));
        const g = summarizeSeries(series2026Prod.govPrune20.filter(r => r.date.startsWith(m)));
        const l = summarizeSeries(series2026Prod.loBayes15.filter(r => r.date.startsWith(m)));
        c26S = r1(c26S + s.profitM);
        c26G = r1(c26G + g.profitM);
        c26L = r1(c26L + l.profitM);
        return { month: m, super20: { ...s, cumM: c26S }, govPrune20: { ...g, cumM: c26G }, loBayes15: { ...l, cumM: c26L } };
    });

    const firstDate = series15Y.loBayes15[0]?.date || START_DATE;
    const lastDate = series15Y.loBayes15.at(-1)?.date || '';

    // ==================== XUẤT FILE BÁO CÁO MARKDOWN ====================
    const md = [];
    md.push(`# BÁO CÁO STRICT PIT 15 NĂM (${firstDate} → ${lastDate}) — KỶ LỤC LỊCH SỬ`);
    md.push('');
    md.push(`- **Thời điểm xuất báo cáo:** ${new Date().toISOString()}`);
    md.push(`- **Tổng số kỳ kiểm chứng 15 năm:** **${total15Y.loBayes15.days.toLocaleString('en-US')} kỳ** (${years.length} năm · ${months.length} tháng), sử dụng 2005–2011 (~2.200 kỳ) làm giai đoạn khởi động PIT.`);
    md.push(`- **Nguyên tắc Strict Point-In-Time (D-1):** Tại mỗi ngày $D$, toàn bộ chuỗi đang diễn ra, kỷ lục PIT, xác suất Bayesian Log-Survival v2, 5AI Đề, Markov Gap và Chẵn/Lẻ chỉ được tính từ dữ liệu $\\le D-1$. Tuyệt đối không có rò rỉ tương lai.`);
    md.push(`- **Lưu ý minh bạch nguồn dữ liệu Đề:**`);
    md.push(`  - **Lô 15 số Top 15 Loại Bayesian v2 (2.2M/con = 33M/ngày, ăn 8M/nháy):** chạy **chính xác 100% y hệt hệ thống sản xuất** trên toàn bộ 15 năm (${firstDate} → ${lastDate}).`);
    md.push('  - **Siêu Dàn Đề 20s** & **Gov Cắt X1 Bayes20:** trên chuỗi 15 năm (2012–2026) dùng bản **tái tạo 100% Strict PIT thuần dữ liệu thô** (Markov Gap + 5AI Đề + Chẵn/Lẻ optimalHybrid + lọc Linear v2 — không phụ thuộc snapshot chỉ có ở 2026). Ngoài ra, **Mục 3** đối chiếu thêm riêng **năm 2026 bản Sản Xuất (`dtg`)** theo từng tháng để so sánh trực tiếp.');
    md.push('');

    md.push('## 1. Tổng Hợp 15 Năm Liên Tiếp (2012–2026 · Strict PIT Thuần Dữ Liệu Thô)');
    md.push('');
    md.push('| Phương Pháp | Số Kỳ | TB Vốn/Ngày | Tổng Vốn | Ngày Có Lãi (LB95) | Tần Suất Nổ / TB Nháy | Lũy Kế 15 Năm | ROI (%) | MaxDD | Chuỗi Thua Max |');
    md.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    const rowSum = (name, s, extraHit) => `| ${name} | ${s.days} | ${s.avgStakeM}M | ${s.stakeM.toLocaleString('en-US')}M | ${s.wins} (${s.winRate}% · LB ${s.lb95}%) | ${extraHit} | **${fmtM(s.profitM)}** | **${s.roi >= 0 ? '+' : ''}${s.roi}%** | -${s.maxDDM.toLocaleString('en-US')}M | ${s.maxLossStreak}N |`;
    md.push(rowSum('🏆 Siêu Dàn Đề Hội Tụ 20s (3X3+7X2+10X1)', total15Y.super20, `${total15Y.super20.hitDays} kỳ (${total15Y.super20.hitRate}%)`));
    md.push(rowSum('🔥 Đề Dynamic Governor + Cắt X1 (Bayes20)', total15Y.govPrune20, `${total15Y.govPrune20.hitDays} kỳ (${total15Y.govPrune20.hitRate}%)`));
    md.push(rowSum('🎲 Lô 15s Top 15 Loại Bayesian v2 (2.2M/con)', total15Y.loBayes15, `${total15Y.loBayes15.totalHits.toLocaleString('en-US')} nháy (${total15Y.loBayes15.avgHits} nháy/N)`));
    md.push('');
    md.push('> **Đối chiếu kỳ vọng lý thuyết ngẫu nhiên:**');
    md.push('> - Đề (1 ăn 84): kỳ vọng ngẫu nhiên **−16.0% ROI** (tỷ lệ trúng 20 số = 20.0%).');
    md.push('> - Lô phẳng 15 số (2.2M ăn 8M/nháy, 27 giải/100 số): kỳ vọng TB **4.05 nháy/ngày**, ROI ngẫu nhiên **−1.82%** (cần $\\ge 5$ nháy/ngày để có lãi kỳ).');
    md.push('');

    md.push('## 2. Thống Kê & Lũy Kế Theo Từng Năm (2012 → 2026 · Strict PIT)');
    md.push('');
    md.push('| Năm | Kỳ | 🏆 Siêu Dàn 20s (Lãi · ROI) | 🏆 LK 20s | 🔥 Gov Cắt X1 (Lãi · ROI) | 🔥 LK Gov | 🎲 Lô 15s Bayes20 (Nháy · Lãi · ROI) | 🎲 LK Lô 15s |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const y of byYear) {
        md.push(`| **${y.year}** | ${y.loBayes15.days} | ${fmtM(y.super20.profitM)} (${y.super20.roi}%) | ${fmtM(y.super20.cumM)} | ${fmtM(y.govPrune20.profitM)} (${y.govPrune20.roi}%) | ${fmtM(y.govPrune20.cumM)} | ${y.loBayes15.avgHits}n · ${fmtM(y.loBayes15.profitM)} (${y.loBayes15.roi}%) | ${fmtM(y.loBayes15.cumM)} |`);
    }
    md.push('');

    md.push('## 3. Đối Chiếu Riêng Năm 2026 — Bản Sản Xuất Trên Trang `/records` (Theo Từng Tháng)');
    md.push('');
    md.push(`- **🏆 Siêu Dàn 20s (Production 2026):** ${total2026Prod.super20.days} kỳ · Trúng ${total2026Prod.super20.wins} (${total2026Prod.super20.winRate}%) · Tổng vốn ${total2026Prod.super20.stakeM.toLocaleString('en-US')}M · **Lũy kế ${fmtM(total2026Prod.super20.profitM)} (ROI ${total2026Prod.super20.roi >= 0 ? '+' : ''}${total2026Prod.super20.roi}%)** · MaxDD -${total2026Prod.super20.maxDDM}M`);
    md.push(`- **🔥 Gov Cắt X1 Bayes20 (Production 2026):** ${total2026Prod.govPrune20.days} kỳ · Trúng ${total2026Prod.govPrune20.wins} (${total2026Prod.govPrune20.winRate}%) · Tổng vốn ${total2026Prod.govPrune20.stakeM.toLocaleString('en-US')}M · **Lũy kế ${fmtM(total2026Prod.govPrune20.profitM)} (ROI ${total2026Prod.govPrune20.roi >= 0 ? '+' : ''}${total2026Prod.govPrune20.roi}%)** · MaxDD -${total2026Prod.govPrune20.maxDDM}M`);
    md.push(`- **🎲 Lô 15s Top 15 Loại Bayes v2 (2026):** ${total2026Prod.loBayes15.days} kỳ · ${total2026Prod.loBayes15.totalHits} nháy (${total2026Prod.loBayes15.avgHits} nháy/N) · Có lãi ${total2026Prod.loBayes15.wins} kỳ (${total2026Prod.loBayes15.winRate}%) · **Lũy kế ${fmtM(total2026Prod.loBayes15.profitM)} (ROI ${total2026Prod.loBayes15.roi >= 0 ? '+' : ''}${total2026Prod.loBayes15.roi}%)** · MaxDD -${total2026Prod.loBayes15.maxDDM}M`);
    md.push('');
    md.push('| Tháng (2026 Prod) | Kỳ | 🏆 Siêu Dàn 20s (Lãi) | 🏆 LK 2026 | 🔥 Gov Cắt X1 (Lãi) | 🔥 LK 2026 | 🎲 Lô 15s Bayes v2 (Nháy · Lãi) | 🎲 LK 2026 |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const m of byMonth2026Prod) {
        md.push(`| **${m.month}** | ${m.loBayes15.days} | ${fmtM(m.super20.profitM)} | ${fmtM(m.super20.cumM)} | ${fmtM(m.govPrune20.profitM)} | ${fmtM(m.govPrune20.cumM)} | ${m.loBayes15.totalHits}n · ${fmtM(m.loBayes15.profitM)} | ${fmtM(m.loBayes15.cumM)} |`);
    }
    md.push('');

    md.push(`## 4. Bảng Chi Tiết Theo Từng Tháng Suốt 15 Năm (${months.length} Tháng: ${months[0]} → ${months.at(-1)})`);
    md.push('');
    md.push('| Tháng | Kỳ | 🏆 20s Vốn / Lãi | 🏆 LK 20s | 🔥 Gov Vốn / Lãi | 🔥 LK Gov | 🎲 Lô 15s Nháy · Vốn / Lãi | 🎲 LK Lô 15s |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const m of byMonth) {
        md.push(`| ${m.month} | ${m.loBayes15.days} | ${m.super20.stakeM}M / ${fmtM(m.super20.profitM)} | ${fmtM(m.super20.cumM)} | ${m.govPrune20.stakeM}M / ${fmtM(m.govPrune20.profitM)} | ${fmtM(m.govPrune20.cumM)} | ${m.loBayes15.totalHits}n · ${m.loBayes15.stakeM}M / ${fmtM(m.loBayes15.profitM)} | ${fmtM(m.loBayes15.cumM)} |`);
    }
    md.push('');

    const reportsDir = path.join(__dirname, '..', 'reports');
    fs.mkdirSync(reportsDir, { recursive: true });
    const mdPath = path.join(reportsDir, 'BAO_CAO_STRICT_PIT_15_NAM_KY_LUC_LICH_SU.md');
    fs.writeFileSync(mdPath, md.join('\n'), 'utf8');

    // ==================== XUẤT FILE CSV THEO THÁNG ====================
    const csvLines = [
        'month,days,super20_stakeM,super20_wins,super20_profitM,super20_cumM,super20_roiPct,govPrune_stakeM,govPrune_wins,govPrune_profitM,govPrune_cumM,govPrune_roiPct,lo15_stakeM,lo15_hits,lo15_wins,lo15_profitM,lo15_cumM,lo15_roiPct'
    ];
    for (const m of byMonth) {
        csvLines.push([
            m.month, m.loBayes15.days,
            m.super20.stakeM, m.super20.wins, m.super20.profitM, m.super20.cumM, m.super20.roi,
            m.govPrune20.stakeM, m.govPrune20.wins, m.govPrune20.profitM, m.govPrune20.cumM, m.govPrune20.roi,
            m.loBayes15.stakeM, m.loBayes15.totalHits, m.loBayes15.wins, m.loBayes15.profitM, m.loBayes15.cumM, m.loBayes15.roi
        ].join(','));
    }
    const csvPath = path.join(reportsDir, 'bao_cao_15_nam_theo_thang_strict_pit.csv');
    fs.writeFileSync(csvPath, csvLines.join('\n') + '\n', 'utf8');

    // ==================== LƯU JSON TÓM TẮT CHO UI /records ====================
    const jsonSummary = {
        generatedAt: new Date().toISOString(),
        startDate: firstDate,
        endDate: lastDate,
        totalDays: total15Y.loBayes15.days,
        totalMonths: months.length,
        totalYears: years.length,
        reportFile: 'reports/BAO_CAO_STRICT_PIT_15_NAM_KY_LUC_LICH_SU.md',
        csvFile: 'reports/bao_cao_15_nam_theo_thang_strict_pit.csv',
        summary15Y: total15Y,
        summary2026Prod: total2026Prod,
        byYear,
        byMonth2026Prod
    };
    const jsonPath = path.join(__dirname, '..', 'data', 'records_15y_strict_pit_summary.json');
    fs.writeFileSync(jsonPath, JSON.stringify(jsonSummary), 'utf8');

    console.log(`Hoàn tất báo cáo Strict PIT 15 năm (${firstDate} → ${lastDate}, ${total15Y.loBayes15.days} kỳ) trong ${((Date.now() - t0) / 1000).toFixed(1)}s!`);
    console.log('\n=== TỔNG HỢP 15 NĂM (2012–2026 · STRICT PIT THUẦN DỮ LIỆU THÔ) ===');
    console.log('1. 🏆 Siêu Dàn 20s:     ', total15Y.super20);
    console.log('2. 🔥 Gov Cắt X1 B20:   ', total15Y.govPrune20);
    console.log('3. 🎲 Lô 15s Top15 Bv2: ', total15Y.loBayes15);
    console.log('\n=== ĐỐI CHIẾU RIÊNG NĂM 2026 (BẢN PRODUCTION TRÊN /records) ===');
    console.log('1. 🏆 Siêu Dàn 20s 2026:', total2026Prod.super20);
    console.log('2. 🔥 Gov Cắt X1 2026:  ', total2026Prod.govPrune20);
    console.log('3. 🎲 Lô 15s 2026:      ', total2026Prod.loBayes15);
    console.log('\n=== THEO TỪNG NĂM (2012–2026) ===');
    for (const y of byYear) {
        console.log(`${y.year} (${y.loBayes15.days}k) | 20s: ${fmtM(y.super20.profitM).padStart(9)} (LK ${fmtM(y.super20.cumM).padStart(10)}) | Gov: ${fmtM(y.govPrune20.profitM).padStart(9)} (LK ${fmtM(y.govPrune20.cumM).padStart(10)}) | Lô15: ${y.loBayes15.avgHits}n ${fmtM(y.loBayes15.profitM).padStart(9)} (LK ${fmtM(y.loBayes15.cumM).padStart(10)})`);
    }
    console.log(`\nĐã xuất:\n - ${mdPath}\n - ${csvPath}\n - ${jsonPath}`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
