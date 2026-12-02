/**
 * Combined Non-Circular Linear Basic Streaks + 5 AI Dynamic Engine (Strict PIT)
 * ---------------------------------------------------------------------------
 * Kết hợp:
 *   1. Chuỗi cơ bản tuyến tính (NO 9->0 / 0->9 wrap) -> chấm điểm ngày (CỰC TỐT / TỐT / CHƯA ĐỦ) & top-20 số áp lực gãy Đề.
 *   2. 5 Trường phái AI động v2 (Markov D-1, Cầu Vị Trí/Rơi/Lộn, EMA Ngắn, Weibull Hazard, Nhịp 60/180 & Lag-2)
 *      + Đề Tam Trụ / Đề 5AI Hạt Nhân.
 *
 * Cung cấp đầy đủ:
 *   - Backtest Strict-PIT đa khung thời gian (3 năm 2024-2026, Toàn niên 2026)
 *   - Thống kê Thực Chiến Live (từ 2026-08-28 đến nay)
 *   - Dự đoán kỳ kế tiếp hàng ngày để theo dõi
 *   - Sổ cái đối soát chi tiết từng ngày kèm toàn bộ số đã đánh (Strict PIT)
 */

'use strict';

const lotteryService = require('./lotteryService');
const { evaluateDynamicLo5AiDay } = require('./ai5DynamicLoEngine');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('./ai5EnsembleDeService');
const { getDeTinhGonReportAsync } = require('./deTinhGonService');
const {
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const LIVE_COMBAT_START_DATE = '2026-08-28';

function buildAttrs(numStr) {
    const n = parseInt(numStr, 10);
    const dau = Math.floor(n / 10);
    const dit = n % 10;
    const tongMoi = dau + dit;
    const hieu = Math.abs(dau - dit);
    const numEven = n % 2 === 0;
    const dauEven = dau % 2 === 0;
    const ditEven = dit % 2 === 0;
    return {
        numStr, n, dau, dit, tongMoi, hieu,
        numEven, dauEven, ditEven,
        parity4: `${dauEven ? 'C' : 'L'}${ditEven ? 'C' : 'L'}`,
        numBig: n >= 50, dauBig: dau >= 5, ditBig: dit >= 5,
        size4: `${dau >= 5 ? 'T' : 'N'}${dit >= 5 ? 'T' : 'N'}`,
        tongEven: tongMoi % 2 === 0,
        isKepBang: dau === dit
    };
}
const ATTRS = Object.fromEntries(ALL_NUMBERS.map(s => [s, buildAttrs(s)]));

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
    const sig = `${compactDraws.length}:${latestDataDate}`;
    if (!options.force && _cached && _cachedSig === sig) {
        return _cached;
    }

    const drawsForLinear = compactDraws.map(([iso, p27]) => {
        const sp = pad2(p27[0]);
        return { iso: String(iso).slice(0, 10), special: sp, attr: ATTRS[sp] };
    });

    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: Boolean(options.force) });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const pitKeyMax = new Map();
    const pitKeyBrokenStats = new Map();

    const loBoostSeries = [];
    const loGatedSeries = [];
    const loSmartSeries = [];
    const loBaseSeries = [];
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

        let evalLinear = null;
        if (idx >= 1) {
            const ongoingPrev = extractOngoingLinearStreaks(drawsForLinear, idx - 1);
            evalLinear = scoreDaySignals(ongoingPrev, pitKeyMax, pitKeyBrokenStats);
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
                            numbers: [], hitNumbers: [], stakeM: 0, profitM: 0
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

                // Đề: năm 2026 (có dữ liệu dtgMap từ R2/Strict-PIT DeTinhGon)
                const dtg = dtgMap.get(dStr);
                const exclTop20 = evalLinear.exclude36.slice(0, 20);
                const exclSet = new Set(exclTop20);

                let rDeLinFilter = null;
                let rDeCore = null;
                if (dtg) {
                    const ttNums = (dtg.triCore?.filteredNumbers || dtg.triCore?.origNumbers || []).map(pad2);
                    const filteredDeNums = ttNums.filter(n => !exclSet.has(n));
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
                        removedByLinear: ttNums.filter(n => exclSet.has(n)),
                        stakeM: round1(sK / 1000),
                        profitM: round1((pK - sK) / 1000)
                    };
                    deLinFilterSeries.push(rDeLinFilter);

                    const core = dtg.consensus?.core_intersect;
                    const coreNums = (core?.numbers || []).map(pad2);
                    const corePlayed = coreNums.length > 0;
                    const cStake = corePlayed ? (core.stakeK || coreNums.length * 1000) : 0;
                    const cPay = corePlayed ? (core.payoutK || 0) : 0;
                    rDeCore = {
                        date: dStr,
                        played: corePlayed,
                        isHit: Boolean(corePlayed && core.isHit),
                        isWin: corePlayed && (cPay - cStake) > 0,
                        stakeK: cStake,
                        payoutK: cPay,
                        profitK: cPay - cStake,
                        hits: (corePlayed && core.isHit) ? 1 : 0,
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
                            atOrNearRecordCount: evalLinear.atOrNearRecordCount,
                            boostFactor,
                            topStreakTitle: evalLinear.signals[0]?.title || '--',
                            topStreakLen: evalLinear.signals[0]?.length || 0,
                            topStreakRecord: evalLinear.signals[0]?.pitRecord || 0,
                            excludeTop20: exclTop20
                        },
                        lo5AiBoost: rLoBoost,
                        lo5AiGated: rLoGated,
                        lo5AiSmart: rLoSmart,
                        lo5AiBase: rLoBase,
                        loTop2: ev.top2 || [],
                        loTop6: ev.top6 || [],
                        deLinFilter: rDeLinFilter,
                        deCore: rDeCore
                    });
                }
            }
        }

        // Cập nhật kỷ lục PIT tuyến tính SAU KHI đối soát ngày idx
        if (idx >= 1) {
            const ongoingPrev = extractOngoingLinearStreaks(drawsForLinear, idx - 1);
            for (const s of ongoingPrev) {
                const broke = !s.contNums.includes(special);
                const emp = pitKeyBrokenStats.get(s.key) || { total: 0, broken: 0 };
                emp.total++;
                if (broke) emp.broken++;
                pitKeyBrokenStats.set(s.key, emp);
                if (s.length > (pitKeyMax.get(s.key) || 0)) pitKeyMax.set(s.key, s.length);
            }
        }
    }

    // Dự đoán cho NGÀY KẾ TIẾP (strict PIT dùng toàn bộ draws đến latestDataDate)
    const todayLinearOngoing = extractOngoingLinearStreaks(drawsForLinear, drawsForLinear.length - 1);
    const todayLinear = scoreDaySignals(todayLinearOngoing, pitKeyMax, pitKeyBrokenStats);
    const today5AiLo = evaluateDynamicLo5AiDay(compactDraws, null);

    const boostNext = todayLinear.tier === 'SUPER_GOOD' ? 1.5 : (todayLinear.tier === 'GOOD' ? 1.0 : 0.5);
    const exclNextTop20 = todayLinear.exclude36.slice(0, 20);
    const exclNextSet = new Set(exclNextTop20);

    const dtgToday = dtgReport?.today || {};
    const dtgTodayTriNums = [...new Set([
        ...(dtgToday.triCore?.filteredNumbers || dtgToday.triCore?.origNumbers || []),
        ...(dtgToday.triCore?.paB?.x2 || []),
        ...(dtgToday.triCore?.paB?.x1 || []),
        ...(dtgToday.paB?.numbers || [])
    ])].map(pad2);
    const deLinFilteredToday = dtgTodayTriNums.filter(n => !exclNextSet.has(n));
    const deCoreToday = (dtgToday.consensus?.core_intersect?.numbers || dtgToday.coreIntersect?.numbers || []).map(pad2);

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
        deLinFilter: summarizeRows(filterRange(deLinFilterSeries, startIso)),
        deCore: summarizeRows(filterRange(deCoreSeries, startIso))
    });

    const report = {
        success: true,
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
                atOrNearRecordCount: todayLinear.atOrNearRecordCount,
                boundaryCount: todayLinear.boundaryCount,
                boostFactor: boostNext,
                topStreaks: todayLinear.signals.slice(0, 6),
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
                    ? 'Tín hiệu chuỗi cơ bản ở vùng Chưa Đủ Tín Hiệu -> Tạm nghỉ bảo toàn ROI.'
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
            deLinFilter: {
                numbers: deLinFilteredToday,
                removedByLinear: dtgTodayTriNums.filter(n => exclNextSet.has(n)),
                baseTriCount: dtgTodayTriNums.length
            },
            deCore5Ai: deCoreToday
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
