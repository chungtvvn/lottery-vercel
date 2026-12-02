/**
 * NGHIÊN CỨU KẾT HỢP: CHUỖI CƠ BẢN TUYẾN TÍNH (NO 9->0 WRAP) + 5 TRƯỜNG PHÁI AI ĐỘNG
 * -----------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (chỉ dùng validDraws < ngày D).
 * Kiểm chứng:
 *   - Toàn niên 2026 (~332 kỳ)
 *   - Thực chiến Live từ 2026-08-28 đến nay (~95 kỳ)
 *   - Kết hợp cả ĐỀ (Đề 5AI + Lọc Chuỗi Cơ Bản Tuyến Tính) & LÔ (5 Trường Phái AI + Tín Hiệu Chuỗi Cơ Bản Tuyến Tính)
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');
const {
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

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

function round1(v) { return Number((Number(v) || 0).toFixed(1)); }

function summarizeRows(rows) {
    const active = rows.filter(r => r.played !== false);
    let stakeK = 0, payoutK = 0, wins = 0, hitsDays = 0, hitsTotal = 0;
    let peak = 0, eq = 0, maxDD = 0;
    for (const r of active) {
        stakeK += r.stakeK;
        payoutK += r.payoutK;
        const p = r.payoutK - r.stakeK;
        eq += p;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (p > 0) wins++;
        if (r.isHit) hitsDays++;
        hitsTotal += (r.hits || (r.isHit ? 1 : 0));
    }
    const profitK = payoutK - stakeK;
    const days = active.length;
    return {
        tracked: rows.length,
        days,
        wins,
        winRate: days ? round1((wins / days) * 100) : 0,
        hitRate: days ? round1((hitsDays / days) * 100) : 0,
        hitsTotal,
        profitM: round1(profitK / 1000),
        roi: stakeK ? round1((profitK / stakeK) * 100) : 0,
        maxDDM: round1(maxDD / 1000)
    };
}

async function main() {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws(); // [[iso, int27[]], ...] ascending

    const drawsForLinear = compactDraws.map(([iso, p27]) => {
        const sp = String(p27[0]).padStart(2, '0');
        return { iso, special: sp, attr: ATTRS[sp] };
    });

    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    // Maintain exact PIT records sequentially from index 0
    const pitKeyMax = new Map();
    const pitKeyBrokenStats = new Map();

    const series = {
        lo_pure_base: [],
        lo_pure_sig_gated: [],          // Play Pure 5AI only when Linear Signal is SUPER_GOOD or GOOD
        lo_pure_super_boost: [],        // 1.5x when SUPER_GOOD, 1.0x GOOD, 0.5x INSUFFICIENT
        lo_pure_smart_skip_insuff: [],  // On INSUFFICIENT days: only keep >=3 votes; on GOOD/SUPER_GOOD: all >=2 votes
        lo_top2_base: [],
        lo_top2_lin_rerank: [],         // Borda 5AI + Linear Keep rank blend for Top 2
        lo_top6_base: [],
        lo_top6_lin_rerank: [],         // Borda 5AI + Linear Keep rank blend for Top 6
        de_5ai_core_base: [],           // Đề 5AI Hạt Nhân (từ dtgMap)
        de_5ai_lin_filter: [],          // Đề Tam Trụ / Ensemble lọc bỏ các số bị áp lực gãy tuyến tính cao
        de_lin5ai_blend40: [],          // Kết hợp điểm 5AI + Linear Keep -> Dàn Đề 40 số
        de_lin5ai_blend40_gated: []     // Dàn Đề 40 số kết hợp chỉ đánh ngày Tốt / Cực Tốt
    };

    const bySignalTier = {
        SUPER_GOOD: { loPure: [], loTop2: [], de40: [] },
        GOOD: { loPure: [], loTop2: [], de40: [] },
        INSUFFICIENT: { loPure: [], loTop2: [], de40: [] }
    };

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(x => String(x).padStart(2, '0'));
        const special = p27Strs[0];
        const p27Count = {};
        p27Strs.forEach(n => { p27Count[n] = (p27Count[n] || 0) + 1; });

        // Ongoing linear streaks ending at idx - 1 (strictly < D!)
        let evalLinear = null;
        if (idx >= 1) {
            const ongoingPrev = extractOngoingLinearStreaks(drawsForLinear, idx - 1);
            evalLinear = scoreDaySignals(ongoingPrev, pitKeyMax, pitKeyBrokenStats);

            // Update PIT records using idx-1 AFTER scoring day idx?
            // Notice ongoingPrev ONLY reads draws[0..idx-1], so updating pitKeyMax AFTER scoring D is 100% PIT!
        }

        if (idx >= 60 && dStr >= `${process.argv[2] || '2026'}-01-01` && evalLinear) {
            const validDraws = compactDraws.slice(0, idx);
            const ev = evaluateDynamicLo5AiDay(validDraws, p27Ints);
            if (ev && ev.settled) {
                const tier = evalLinear.tier; // SUPER_GOOD / GOOD / INSUFFICIENT
                const votesMap = ev.bordaRank?.votesMap || {};
                const bordaOrder = (ev.bordaRank?.ranked || []).map(x => x.number);

                // Linear Keep Rank Score (0..1): index 0 (safest to keep) -> 1.0, index 99 (highest break risk) -> 0.0
                const linRankScore = {};
                evalLinear.keep64.forEach((n, i) => { linRankScore[n] = (99 - i) / 99; });
                evalLinear.exclude36.forEach((n, i) => { linRankScore[n] = (35 - i) / 99; });

                // Re-rank all 100 numbers combining 5AI Borda position + subtle Linear Keep alignment
                const combinedSorted = [...bordaOrder].map((n, bIdx) => {
                    const bordaNorm = (99 - bIdx) / 99;
                    const linNorm = linRankScore[n] ?? 0.5;
                    const vCnt = votesMap[n]?.count || 0;
                    // 85% 5AI + 15% Linear Keep alignment
                    const comboScore = bordaNorm * 0.85 + linNorm * 0.15 + (vCnt >= 3 ? 0.08 : 0);
                    return { n, comboScore };
                }).sort((a, b) => b.comboScore - a.comboScore).map(x => x.n);

                const evalLoSet = (nums, multMap = null, multGlobal = 1) => {
                    if (!nums || !nums.length) return { date: dStr, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, hits: 0 };
                    let stakeK = 0, payoutK = 0, hits = 0;
                    for (const n of nums) {
                        const w = Math.round(((multMap ? (multMap[n] || 1) : 1) * multGlobal) * 100) / 100;
                        const h = p27Count[n] || 0;
                        stakeK += Math.round(w * 2200);
                        payoutK += Math.round(w * h * 8000);
                        hits += h;
                    }
                    const profitK = payoutK - stakeK;
                    return { date: dStr, played: true, isHit: hits > 0, isWin: profitK > 0, stakeK, payoutK, profitK, hits };
                };

                const pureMultMap = {};
                (ev.pureNums || []).forEach(n => { pureMultMap[n] = votesMap[n]?.count || 2; });

                // 1. Lô Pure Base
                const rPureBase = {
                    date: dStr, played: ev.pure.played, isHit: ev.pure.isHit, isWin: ev.pure.isWin,
                    stakeK: ev.pure.stakeK, payoutK: ev.pure.payoutK, profitK: ev.pure.profitK, hits: ev.pure.hits
                };
                series.lo_pure_base.push(rPureBase);

                // 2. Lô Pure Signal Gated (chỉ đánh ngày GOOD / SUPER_GOOD)
                series.lo_pure_sig_gated.push(
                    tier === 'INSUFFICIENT'
                        ? { date: dStr, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, hits: 0 }
                        : rPureBase
                );

                // 3. Lô Pure Boost theo Tín Hiệu (1.5x Cực Tốt, 1.0x Tốt, 0.5x Chưa Đủ)
                const factor = tier === 'SUPER_GOOD' ? 1.5 : (tier === 'GOOD' ? 1.0 : 0.5);
                series.lo_pure_super_boost.push(evalLoSet(ev.pureNums, pureMultMap, factor));

                // 4. Smart Skip on INSUFFICIENT (chỉ giữ số >= 3 AI khi tín hiệu nền yếu; giữ full >=2 AI khi Tốt/Cực Tốt)
                const smartNums = tier === 'INSUFFICIENT'
                    ? (ev.pureNums || []).filter(n => (votesMap[n]?.count || 0) >= 3)
                    : (ev.pureNums || []);
                series.lo_pure_smart_skip_insuff.push(evalLoSet(smartNums, pureMultMap, 1));

                // 5. Lô Top 2 Base vs Linear Re-rank
                const top2Base = {
                    date: dStr, played: true, isHit: ev.top2Eval.isHit, isWin: ev.top2Eval.isWin,
                    stakeK: ev.top2Eval.stakeK, payoutK: ev.top2Eval.payoutK, profitK: ev.top2Eval.profitK, hits: ev.top2Eval.hits
                };
                series.lo_top2_base.push(top2Base);
                series.lo_top2_lin_rerank.push(evalLoSet(combinedSorted.slice(0, 2)));

                // 6. Lô Top 6 Base vs Linear Re-rank
                series.lo_top6_base.push({
                    date: dStr, played: true, isHit: ev.top6Eval.isHit, isWin: ev.top6Eval.isWin,
                    stakeK: ev.top6Eval.stakeK, payoutK: ev.top6Eval.payoutK, profitK: ev.top6Eval.profitK, hits: ev.top6Eval.hits
                });
                series.lo_top6_lin_rerank.push(evalLoSet(combinedSorted.slice(0, 6)));

                // 7. ĐỀ Kết Hợp (5AI Borda + Linear Keep40 + Anti-Record Exclusion)
                const dtg = dtgMap.get(dStr);
                const deCore = dtg?.consensus?.core_intersect;
                if (deCore && deCore.count > 0) {
                    series.de_5ai_core_base.push({
                        date: dStr, played: true, isHit: Boolean(deCore.isHit), isWin: (deCore.profitK || 0) > 0,
                        stakeK: deCore.stakeK || 0, payoutK: deCore.payoutK || 0, profitK: deCore.profitK || 0,
                        hits: deCore.isHit ? 1 : 0
                    });
                } else {
                    series.de_5ai_core_base.push({ date: dStr, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, hits: 0 });
                }

                // Đề Dynamic Blend 40s (45% 5AI + 55% Linear Keep)
                const exclSet = new Set(evalLinear.exclude36.slice(0, 20)); // top 20 strongest linear break exclusions
                const deBlendList = ALL_NUMBERS.map(n => {
                    const bIdx = bordaOrder.indexOf(n);
                    const bNorm = bIdx >= 0 ? (99 - bIdx) / 99 : 0;
                    const lNorm = linRankScore[n] ?? 0.5;
                    const inCore = deCore?.numbers?.includes(n) ? 0.35 : 0;
                    const pen = exclSet.has(n) ? -0.40 : 0;
                    return { n, s: lNorm * 0.55 + bNorm * 0.45 + inCore + pen };
                }).sort((a, b) => b.s - a.s).slice(0, 40).map(x => x.n);

                const hitDe40 = deBlendList.includes(special);
                const rDe40 = {
                    date: dStr, played: true, isHit: hitDe40, isWin: hitDe40,
                    stakeK: 40000, payoutK: hitDe40 ? 84000 : 0, profitK: (hitDe40 ? 84000 : 0) - 40000, hits: hitDe40 ? 1 : 0
                };
                series.de_lin5ai_blend40.push(rDe40);
                series.de_lin5ai_blend40_gated.push(
                    tier === 'INSUFFICIENT'
                        ? { date: dStr, played: false, isHit: false, isWin: false, stakeK: 0, payoutK: 0, profitK: 0, hits: 0 }
                        : rDe40
                );

                // Also test Tam Trụ filtered by Linear Exclude20
                const ttNums = (dtg?.triCore?.filteredNumbers || dtg?.triCore?.origNumbers || []).map(x => String(x).padStart(2, '0'));
                const ttFiltered = ttNums.filter(n => !exclSet.has(n));
                if (ttFiltered.length > 0) {
                    const hitF = ttFiltered.includes(special);
                    series.de_5ai_lin_filter.push({
                        date: dStr, played: true, isHit: hitF, isWin: hitF,
                        stakeK: ttFiltered.length * 1000, payoutK: hitF ? 84000 : 0,
                        profitK: (hitF ? 84000 : 0) - ttFiltered.length * 1000, hits: hitF ? 1 : 0
                    });
                }

                bySignalTier[tier].loPure.push(rPureBase);
                bySignalTier[tier].loTop2.push(top2Base);
                bySignalTier[tier].de40.push(rDe40);
            }
        }

        // Update PIT Linear trackers strictly AFTER day idx evaluation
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

    const printTable = (title, filterFn) => {
        console.log(`\n=== ${title} ===`);
        console.log('Chiến lược'.padEnd(32), 'Kỳ'.padStart(5), 'Thắng'.padStart(7), 'Win%'.padStart(7), 'Lãi(M)'.padStart(9), 'ROI%'.padStart(8), 'MaxDD(M)'.padStart(9));
        console.log('-'.repeat(85));
        for (const [name, rows] of Object.entries(series)) {
            const s = summarizeRows(rows.filter(filterFn));
            console.log(
                name.padEnd(32),
                String(s.days).padStart(5),
                String(s.wins).padStart(7),
                `${s.winRate}%`.padStart(7),
                `${s.profitM >= 0 ? '+' : ''}${s.profitM}M`.padStart(9),
                `${s.roi >= 0 ? '+' : ''}${s.roi}%`.padStart(8),
                `${s.maxDDM}M`.padStart(9)
            );
        }
    };

    printTable(`TỪ ${process.argv[2] || '2026'} ĐẾN NAY (STRICT PIT)`, () => true);
    printTable('THỰC CHIẾN LIVE (TỪ 2026-08-28 ĐẾN NAY)', r => r.date >= '2026-08-28');

    console.log('\n=== PHÂN TÍCH LÔ 5AI & ĐỀ KẾT HỢP THEO TỪNG MỨC TÍN HIỆU TUYẾN TÍNH (2026) ===');
    for (const [tier, grp] of Object.entries(bySignalTier)) {
        const sPure = summarizeRows(grp.loPure);
        const sTop2 = summarizeRows(grp.loTop2);
        const sDe40 = summarizeRows(grp.de40);
        console.log(`  ${tier.padEnd(13)}: Lô5AI=${sPure.days}N (${sPure.profitM >= 0 ? '+' : ''}${sPure.profitM}M, ROI ${sPure.roi}%) | Top2=${sTop2.profitM >= 0 ? '+' : ''}${sTop2.profitM}M (${sTop2.roi}%) | Đề40=${sDe40.hitRate}% (${sDe40.profitM >= 0 ? '+' : ''}${sDe40.profitM}M)`);
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
