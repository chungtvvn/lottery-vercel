/**
 * Combined Non-Circular Linear Basic Streaks v2 + Best Methods & 5 AI Dynamic Engine (Strict PIT)
 * -----------------------------------------------------------------------------------------------
 * Kết hợp đồng bộ v2:
 *   1. Chuỗi cơ bản tuyến tính v2 (NO 9->0 / 0->9 wrap · Chạm, 15 Bộ Đề, Tổng TT, Kép, Chia 3, Lặp/Lộn,
 *      Tiến-Lùi cách 1 ngày) + Loại trừ Bayesian Log-Survival v2 (Top 15 loại đúng 88.25% năm 2026).
 *   2. 5 Trường phái AI động v2 (Markov D-1, Cầu Vị Trí/Rơi/Lộn, EMA Ngắn, Weibull Hazard, Nhịp 60/180 & Lag-2)
 *      + Đề Dynamic Governor + TriCore + Đề 5AI Hạt Nhân.
 *
 * Cung cấp đầy đủ:
 *   - Backtest Strict-PIT đa khung thời gian (3 năm 2024-2026, Toàn niên 2026)
 *   - Thống kê Thực Chiến Live (từ 2026-08-28 đến nay)
 *   - Dự đoán kỳ kế tiếp hàng ngày để theo dõi (Lô 5AI Điều Tốc/Lọc Ngưỡng + Siêu Dàn Đề Hội Tụ 20s + Governor Cắt Lót X1)
 *   - Sổ cái đối soát chi tiết từng ngày kèm toàn bộ số đã đánh & số bị loại trừ (Strict PIT)
 */

'use strict';

const lotteryService = require('./lotteryService');
const { evaluateDynamicLo5AiDay } = require('./ai5DynamicLoEngine');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('./ai5EnsembleDeService');
const { getDeTinhGonReportAsync } = require('./deTinhGonService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals,
    buildSuperFusionSelection
} = require('./basicLinearStreakSignalService');

const LIVE_COMBAT_START_DATE = '2026-08-28';

function pad2(v) {
    return String(v ?? '').padStart(2, '0').slice(-2);
}

function round1(v) {
    return Number((Number(v) || 0).toFixed(1));
}

function addOneDayIso(dateStr) {
    if (!dateStr || dateStr.length < 10) return '';
    const dt = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return '';
    dt.setUTCDate(dt.getUTCDate() + 1);
    return dt.toISOString().slice(0, 10);
}

function wilsonLower95(wins, days) {
    if (!days || wins <= 0) return 0;
    const p = wins / days;
    const z = 1.96;
    const z2 = z * z;
    const denom = 1 + z2 / days;
    const center = p + z2 / (2 * days);
    const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * days)) / days);
    return round1(Math.max(0, (center - margin) / denom) * 100);
}

function summarizeRows(rows = []) {
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    let wins = 0, hitDays = 0, totalHits = 0, stakeK = 0, payoutK = 0;
    let peakK = 0, eqK = 0, maxDDK = 0;

    for (const r of active) {
        const sK = Number(r.stakeK || 0);
        const pK = Number(r.payoutK || 0);
        const profK = pK - sK;
        stakeK += sK;
        payoutK += pK;
        eqK += profK;
        if (eqK > peakK) peakK = eqK;
        else if (peakK - eqK > maxDDK) maxDDK = peakK - eqK;
        if (profK > 0) wins++;
        if (r.isHit) hitDays++;
        totalHits += Number(r.hits ?? (r.isHit ? 1 : 0));
    }
    const profitK = payoutK - stakeK;
    return {
        trackedDays: rows.length,
        days,
        skippedDays: Math.max(0, rows.length - days),
        wins,
        losses: Math.max(0, days - wins),
        hitDays,
        totalHits,
        hitRate: days ? round1((hitDays / days) * 100) : 0,
        profitableRate: days ? round1((wins / days) * 100) : 0,
        wilsonLow95: wilsonLower95(wins, days),
        stakeM: round1(stakeK / 1000),
        payoutM: round1(payoutK / 1000),
        profitM: round1(profitK / 1000),
        roi: stakeK ? round1((profitK / stakeK) * 100) : 0,
        maxDrawdownM: round1(maxDDK / 1000)
    };
}

function evalTieredDeDay(dStr, x3, x2, x1, actualSpecial, removed = []) {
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
        date: dStr,
        played: stakeK > 0,
        isHit: payoutK > 0,
        isWin: profitK > 0,
        hitTier,
        hits: payoutK > 0 ? 1 : 0,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        profitM: round1(profitK / 1000),
        x3: [...s3],
        x2: [...s2],
        x1: [...s1],
        numbers: [...s3, ...s2, ...s1],
        removedByLinear: removed
    };
}

let _cached = null;
let _cachedSig = '';

async function getCombinedLinear5AiReport(options = {}) {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    if (!compactDraws.length) {
        return { success: false, error: 'Chưa có dữ liệu XSMB hợp lệ.' };
    }

    const latestDataDate = String(compactDraws[compactDraws.length - 1][0] || '').slice(0, 10);
    const sig = `v2:${compactDraws.length}:${latestDataDate}`;
    if (!options.force && _cached && _cachedSig === sig) {
        return _cached;
    }

    const drawsForLinear = compactDraws.map(([iso, p27]) => ({
        iso: String(iso).slice(0, 10),
        special: pad2(p27[0])
    }));

    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: Boolean(options.force) });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const pit = createPitTracker();

    const loBoostSeries = [];
    const loGatedSeries = [];
    const loSmartSeries = [];
    const loBaseSeries = [];
    const deSuperFusionSeries = [];
    const deGovPruneBayes20Series = [];
    const deLinFilterSeries = [];
    const deCoreSeries = [];

    const ledgerAsc = [];

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(pad2);
        const special = p27Strs[0];
        const p27Count = {};
        p27Strs.forEach(n => { p27Count[n] = (p27Count[n] || 0) + 1; });

        let ongoingPrev = null;
        let evalLinear = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsForLinear, idx - 1);
            evalLinear = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        if (idx >= 60 && dStr >= '2024-01-01' && evalLinear) {
            const validDraws = compactDraws.slice(0, idx);
            const ev = evaluateDynamicLo5AiDay(validDraws, p27Ints);
            if (ev && ev.settled) {
                const tier = evalLinear.tier;
                const votesMap = ev.bordaRank?.votesMap || {};
                const pureNums = ev.pureNums || [];

                const evalLo = (nums, multGlobal = 1) => {
                    if (!nums.length) {
                        return {
                            date: dStr, played: false, isHit: false, isWin: false,
                            stakeK: 0, payoutK: 0, profitK: 0, hits: 0,
                            numbers: [], numEntries: [], hitNumbers: [], stakeM: 0, profitM: 0
                        };
                    }
                    let stakeK = 0, payoutK = 0, hits = 0;
                    const hitNumbers = [];
                    const numEntries = [];
                    for (const n of nums) {
                        const baseV = votesMap[n]?.count || 2;
                        const w = Math.round((baseV * multGlobal) * 100) / 100;
                        const h = p27Count[n] || 0;
                        stakeK += Math.round(w * 2200);
                        payoutK += Math.round(w * h * 8000);
                        hits += h;
                        if (h > 0) hitNumbers.push(n);
                        numEntries.push({ n, votes: baseV, weight: w, hits: h });
                    }
                    const profitK = payoutK - stakeK;
                    return {
                        date: dStr,
                        played: true,
                        isHit: hits > 0,
                        isWin: profitK > 0,
                        stakeK,
                        payoutK,
                        profitK,
                        hits,
                        numbers: nums,
                        numEntries,
                        hitNumbers,
                        stakeM: round1(stakeK / 1000),
                        profitM: round1(profitK / 1000)
                    };
                };

                const boostFactor = tier === 'SUPER_GOOD' ? 1.5 : (tier === 'GOOD' ? 1.0 : 0.5);
                const rLoBase = evalLo(pureNums, 1.0);
                const rLoBoost = evalLo(pureNums, boostFactor);
                const rLoGated = tier === 'INSUFFICIENT' ? evalLo([], 1.0) : rLoBase;
                const smartNums = tier === 'INSUFFICIENT'
                    ? pureNums.filter(n => (votesMap[n]?.count || 0) >= 3)
                    : pureNums;
                const rLoSmart = evalLo(smartNums, 1.0);

                loBaseSeries.push(rLoBase);
                loBoostSeries.push(rLoBoost);
                loGatedSeries.push(rLoGated);
                loSmartSeries.push(rLoSmart);

                const dtg = dtgMap.get(dStr);
                const exclBayes20 = evalLinear.exclBayes20 || evalLinear.exclude36.slice(0, 20);
                const exclSet20 = new Set(exclBayes20);

                let rDeSuperFusion = null;
                let rDeGovPrune = null;
                let rDeLinFilter = null;
                let rDeCore = null;
                if (dtg) {
                    const isSkill = Boolean(dtg.governor?.isSkill);
                    const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                    const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                    const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                    const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                    const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                    const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);

                    const sel = buildSuperFusionSelection(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalLinear);
                    rDeSuperFusion = evalTieredDeDay(dStr, sel.superFusion.x3, sel.superFusion.x2, sel.superFusion.x1, special, evalLinear.tierSNarrowList);
                    rDeGovPrune = evalTieredDeDay(dStr, sel.govPruneBayes20.x3, sel.govPruneBayes20.x2, sel.govPruneBayes20.x1, special, sel.govPruneBayes20.removed);
                    deSuperFusionSeries.push(rDeSuperFusion);
                    deGovPruneBayes20Series.push(rDeGovPrune);

                    const ttNums = (dtg.triCore?.filteredNumbers || dtg.triCore?.origNumbers || []).map(pad2);
                    const filteredDeNums = ttNums.filter(n => !exclSet20.has(n));
                    const hitF = filteredDeNums.includes(special);
                    const sK = filteredDeNums.length * 1000;
                    const pK = hitF ? 84000 : 0;
                    rDeLinFilter = {
                        date: dStr,
                        played: filteredDeNums.length > 0,
                        isHit: hitF,
                        isWin: (pK - sK) > 0,
                        stakeK: sK,
                        payoutK: pK,
                        profitK: pK - sK,
                        hits: hitF ? 1 : 0,
                        numbers: filteredDeNums,
                        removedByLinear: ttNums.filter(n => exclSet20.has(n)),
                        stakeM: round1(sK / 1000),
                        profitM: round1((pK - sK) / 1000)
                    };
                    deLinFilterSeries.push(rDeLinFilter);

                    const core = dtg.consensus?.core_intersect;
                    const corePlayed = coreNums.length > 0;
                    const cStake = corePlayed ? (core?.stakeK || coreNums.length * 1000) : 0;
                    const cPay = corePlayed ? (core?.payoutK || 0) : 0;
                    rDeCore = {
                        date: dStr,
                        played: corePlayed,
                        isHit: Boolean(corePlayed && core?.isHit),
                        isWin: corePlayed && (cPay - cStake) > 0,
                        stakeK: cStake,
                        payoutK: cPay,
                        profitK: cPay - cStake,
                        hits: (corePlayed && core?.isHit) ? 1 : 0,
                        numbers: coreNums,
                        stakeM: round1(cStake / 1000),
                        profitM: round1((cPay - cStake) / 1000)
                    };
                    deCoreSeries.push(rDeCore);
                }

                if (dStr >= '2025-01-01') {
                    ledgerAsc.push({
                        date: dStr,
                        isLive: dStr >= LIVE_COMBAT_START_DATE,
                        actualSpecial: special,
                        prizes27: p27Strs,
                        linearSignal: {
                            tier: evalLinear.tier,
                            tierLabel: evalLinear.tierLabel,
                            score: evalLinear.signalScore,
                            tierSCount: evalLinear.tierSCount,
                            tierACount: evalLinear.tierACount,
                            atOrNearRecordCount: evalLinear.atOrNearRecordCount,
                            boostFactor,
                            topStreakTitle: evalLinear.signals[0]?.title || '--',
                            topStreakLen: evalLinear.signals[0]?.length || 0,
                            topStreakRecord: evalLinear.signals[0]?.pitRecord || 0,
                            excludeTierS: evalLinear.tierSNarrowList || [],
                            excludeTop15: evalLinear.exclBayes15 || [],
                            excludeTop20: exclBayes20
                        },
                        lo5AiBoost: rLoBoost,
                        lo5AiGated: rLoGated,
                        lo5AiSmart: rLoSmart,
                        lo5AiBase: rLoBase,
                        loTop2: ev.top2 || [],
                        loTop6: ev.top6 || [],
                        deSuperFusion: rDeSuperFusion,
                        deGovPrune: rDeGovPrune,
                        deLinFilter: rDeLinFilter,
                        deCore: rDeCore
                    });
                }
            }
        }

        if (ongoingPrev) {
            updatePitTracker(pit, ongoingPrev, special, drawsForLinear[idx - 1].iso);
        }
    }

    // Dự đoán kỳ kế tiếp (Strict PIT 100%)
    const todayLinearOngoing = extractOngoingLinearStreaks(drawsForLinear, drawsForLinear.length - 1);
    const todayLinear = scoreDaySignals(todayLinearOngoing, pit, drawsForLinear.length / 365);
    const today5AiLo = evaluateDynamicLo5AiDay(compactDraws, null);

    const boostNext = todayLinear.tier === 'SUPER_GOOD' ? 1.5 : (todayLinear.tier === 'GOOD' ? 1.0 : 0.5);
    const exclNextTop20 = todayLinear.exclBayes20 || todayLinear.exclude36.slice(0, 20);
    const exclNextSet = new Set(exclNextTop20);

    const dtgToday = dtgReport?.today || {};
    const isSkillToday = Boolean(dtgToday.governor?.isSkill);
    const govCfgToday = dtgToday.governor?.activeConfig || {};
    const govX3Today = isSkillToday ? (govCfgToday.x3 || []).map(pad2) : [];
    const govX2Today = isSkillToday ? (govCfgToday.x2 || []).map(pad2) : [];
    const govX1Today = isSkillToday ? (govCfgToday.x1 || []).map(pad2) : (govCfgToday.x1 || dtgToday.sweetSpot?.pool15 || []).map(pad2);
    const coreToday = (dtgToday.consensus?.core_intersect?.numbers || dtgToday.consensus?.intersect || []).map(pad2);
    const paBX2Today = (dtgToday.triCore?.paB?.x2 || []).map(pad2);
    const paBX1Today = (dtgToday.triCore?.paB?.x1 || []).map(pad2);
    const todayFusionSel = buildSuperFusionSelection(govX3Today, govX2Today, govX1Today, coreToday, paBX2Today, paBX1Today, todayLinear);

    const dtgTodayTriNums = [...new Set([...paBX2Today, ...paBX1Today])];
    const deLinFilteredToday = dtgTodayTriNums.filter(n => !exclNextSet.has(n));

    const votesTodayMap = today5AiLo?.bordaRank?.votesMap || {};
    const pureTodayNums = today5AiLo?.pureNums || [];
    const smartTodayNums = todayLinear.tier === 'INSUFFICIENT'
        ? pureTodayNums.filter(n => (votesTodayMap[n]?.count || 0) >= 3)
        : pureTodayNums;

    const filterRange = (arr, startIso) => arr.filter(r => r.date >= startIso);

    const buildWindowStats = (startIso) => ({
        lo5AiBase: summarizeRows(filterRange(loBaseSeries, startIso)),
        lo5AiBoost: summarizeRows(filterRange(loBoostSeries, startIso)),
        lo5AiGated: summarizeRows(filterRange(loGatedSeries, startIso)),
        lo5AiSmart: summarizeRows(filterRange(loSmartSeries, startIso)),
        deSuperFusion: summarizeRows(filterRange(deSuperFusionSeries, startIso)),
        deGovPrune: summarizeRows(filterRange(deGovPruneBayes20Series, startIso)),
        deLinFilter: summarizeRows(filterRange(deLinFilterSeries, startIso)),
        deCore: summarizeRows(filterRange(deCoreSeries, startIso))
    });

    const report = {
        success: true,
        version: 'v2-linear-bayesian-fusion',
        generatedAt: new Date().toISOString(),
        latestDataDate,
        latestSpecial: drawsForLinear[drawsForLinear.length - 1].special,
        targetDate: addOneDayIso(latestDataDate),
        liveStartDate: LIVE_COMBAT_START_DATE,
        backtest: {
            threeYears2024_2026: buildWindowStats('2024-01-01'),
            year2026: buildWindowStats('2026-01-01'),
            liveCombat: buildWindowStats(LIVE_COMBAT_START_DATE)
        },
        todayPrediction: {
            targetDate: addOneDayIso(latestDataDate),
            sourceDataDate: latestDataDate,
            linearSignal: {
                tier: todayLinear.tier,
                tierLabel: todayLinear.tierLabel,
                score: todayLinear.signalScore,
                tierSCount: todayLinear.tierSCount,
                tierACount: todayLinear.tierACount,
                atOrNearRecordCount: todayLinear.atOrNearRecordCount,
                boundaryCount: todayLinear.boundaryCount,
                boostFactor: boostNext,
                topStreaks: todayLinear.signals.slice(0, 6),
                excludeTierS: todayLinear.tierSNarrowList || [],
                excludeTop15: todayLinear.exclBayes15 || [],
                excludeTop20: exclNextTop20,
                keep64: todayLinear.keep64
            },
            lo5AiBoost: {
                actionLabel: todayLinear.tier === 'SUPER_GOOD'
                    ? `TĂNG TỐC 1.5X (${pureTodayNums.length} số ≥2 AI)`
                    : (todayLinear.tier === 'GOOD'
                        ? `CHUẨN 1.0X (${pureTodayNums.length} số ≥2 AI)`
                        : `GIẢM TỐC 0.5X (${pureTodayNums.length} số ≥2 AI)`),
                numbers: pureTodayNums.map(n => ({
                    number: n,
                    votes: votesTodayMap[n]?.count || 2,
                    weight: round1((votesTodayMap[n]?.count || 2) * boostNext),
                    models: votesTodayMap[n]?.models || []
                })),
                flatNumbers: pureTodayNums
            },
            lo5AiGated: {
                played: todayLinear.tier !== 'INSUFFICIENT' && pureTodayNums.length > 0,
                reason: todayLinear.tier === 'INSUFFICIENT'
                    ? 'Tín hiệu chuỗi cơ bản v2 ở vùng Chưa Đủ Tín Hiệu -> Tạm nghỉ bảo toàn ROI.'
                    : `Đạt ngưỡng ${todayLinear.tierLabel} -> Vào lệnh đủ ${pureTodayNums.length} số ≥2 AI.`,
                numbers: todayLinear.tier === 'INSUFFICIENT' ? [] : pureTodayNums
            },
            lo5AiSmart: {
                numbers: smartTodayNums,
                note: todayLinear.tier === 'INSUFFICIENT'
                    ? 'Chỉ giữ các số đồng thuận cao ≥3 AI'
                    : 'Giữ toàn bộ số đồng thuận ≥2 AI'
            },
            loTop2Borda: today5AiLo?.top2 || [],
            loTop6Borda: today5AiLo?.top6 || [],
            deSuperFusion: {
                stakeM: 33,
                ...todayFusionSel.superFusion
            },
            deGovPrune: {
                mode: isSkillToday ? 'SKILL' : 'NORMAL',
                stakeM: todayFusionSel.govPruneBayes20.x3.length * 3 + todayFusionSel.govPruneBayes20.x2.length * 2 + todayFusionSel.govPruneBayes20.x1.length,
                ...todayFusionSel.govPruneBayes20
            },
            deLinFilter: {
                numbers: deLinFilteredToday,
                removedByLinear: dtgTodayTriNums.filter(n => exclNextSet.has(n)),
                baseTriCount: dtgTodayTriNums.length
            },
            deCore5Ai: coreToday
        },
        ledger: [...ledgerAsc].reverse()
    };

    _cached = report;
    _cachedSig = sig;
    return report;
}

module.exports = {
    getCombinedLinear5AiReport
};
