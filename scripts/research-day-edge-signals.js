/**
 * NGHIÊN CỨU CHUYÊN SÂU: TÍN HIỆU PHÂN LOẠI NGÀY XÁC SUẤT TRÚNG CAO HƠN NGÀY THƯỜNG
 * ----------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1).
 * Mục tiêu: Kiểm chứng khách quan các yếu tố có thể quan sát TRƯỚC GIỜ QUAY để trả lời:
 *   "Hôm nào dựa vào lịch sử thì tín hiệu đánh trúng & ROI cao hơn hẳn các ngày khác?"
 *
 * Kiểm chứng chống Overfitting (Out-Of-Sample Split):
 *   - Mảng Lô & Xiên 2: 3 Năm OOS (1.055 kỳ) — tách riêng [2024–2025 (723 kỳ)] vs [2026 (332 kỳ)] vs [Live 28/08+ (97 kỳ)]
 *   - Mảng Đề 10s & Gói 2: Năm 2026 (332 kỳ) — tách riêng [H1: 01/01–27/08 (235 kỳ)] vs [Live: 28/08–nay (97 kỳ)]
 *   - Tính đủ: Số kỳ, Hit Rate, Win Rate (có lãi), Wilson 95% LB, ROI%, Lift vs Baseline, Two-Proportion Z-score & p-value.
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');
const { rankSuperFusionNumbers } = require('../lib/services/lowCapitalOptimalService');

const LIVE_START = '2026-08-28';
function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }

function wilsonLB(k, n, z = 1.96) {
    if (!n || k <= 0) return 0;
    const p = k / n;
    const z2 = z * z;
    return Math.max(0, ((p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n)) * 100);
}

// Two-proportion Z-test (group vs rest of sample)
function twoPropZ(k1, n1, k2, n2) {
    if (!n1 || !n2) return { z: 0, p: 1 };
    const p1 = k1 / n1;
    const p2 = k2 / n2;
    const pPool = (k1 + k2) / (n1 + n2);
    const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
    if (se <= 0) return { z: 0, p: 1 };
    const z = (p1 - p2) / se;
    // Approx two-sided p-value using erf
    const erf = (x) => {
        const s = x >= 0 ? 1 : -1;
        x = Math.abs(x);
        const t = 1 / (1 + 0.3275911 * x);
        const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
        return s * y;
    };
    const p = Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2)));
    return { z: round2(z), p: Number(p.toFixed(4)) };
}

function summarize(rows) {
    const n = rows.length;
    if (!n) return { n: 0, wins: 0, hits: 0, winRate: 0, hitRate: 0, lb95: 0, stakeM: 0, profitM: 0, roi: 0 };
    let wins = 0, hits = 0, sK = 0, pK = 0;
    for (const r of rows) {
        sK += r.stakeK;
        pK += r.payoutK;
        if (r.payoutK > r.stakeK) wins++;
        if (r.isHit) hits++;
    }
    const profK = pK - sK;
    return {
        n,
        wins,
        hits,
        winRate: round1((wins / n) * 100),
        hitRate: round1((hits / n) * 100),
        lb95: round1(wilsonLB(wins, n)),
        stakeM: round1(sK / 1000),
        profitM: round1(profK / 1000),
        roi: sK ? round1((profK / sK) * 100) : 0
    };
}

function evalBuckets(rows, label, bucketFn, splitFn, splitLabels = ['Split A', 'Split B']) {
    const groups = new Map();
    for (const r of rows) {
        const b = bucketFn(r);
        if (!groups.has(b)) groups.set(b, []);
        groups.get(b).push(r);
    }
    const base = summarize(rows);
    console.log(`\n▶ [${label}] (Baseline: n=${base.n}, Win=${base.winRate}%, ROI=${base.roi >= 0 ? '+' : ''}${base.roi}%)`);
    console.log(
        '  Nhóm tín hiệu'.padEnd(32),
        'N'.padStart(5),
        'Win%'.padStart(6),
        'LB95'.padStart(6),
        'ROI%'.padStart(8),
        'z(vsCòn)'.padStart(9),
        'p-val'.padStart(7),
        ` | ${splitLabels[0]} (W%/ROI)`.padEnd(23),
        ` | ${splitLabels[1]} (W%/ROI)`
    );
    console.log('  ' + '-'.repeat(118));
    for (const [k, arr] of [...groups.entries()].sort((a, b) => summarize(b[1]).roi - summarize(a[1]).roi)) {
        const s = summarize(arr);
        const rest = rows.filter(r => bucketFn(r) !== k);
        const sRest = summarize(rest);
        const zp = twoPropZ(s.wins, s.n, sRest.wins, sRest.n);
        const sA = summarize(arr.filter(r => splitFn(r) === 0));
        const sB = summarize(arr.filter(r => splitFn(r) === 1));
        const consistent = (sA.roi > 0 && sB.roi > 0 && sA.winRate >= summarize(rows.filter(r => splitFn(r) === 0)).winRate && sB.winRate >= summarize(rows.filter(r => splitFn(r) === 1)).winRate) ? '★' : ' ';
        console.log(
            ` ${consistent}${String(k).padEnd(30)}`,
            String(s.n).padStart(5),
            `${s.winRate}%`.padStart(6),
            `${s.lb95}%`.padStart(6),
            `${s.roi >= 0 ? '+' : ''}${s.roi}%`.padStart(8),
            `${zp.z >= 0 ? '+' : ''}${zp.z}`.padStart(9),
            String(zp.p).padStart(7),
            ` | ${String(sA.n).padStart(3)}k ${sA.winRate}% / ${sA.roi >= 0 ? '+' : ''}${sA.roi}%`.padEnd(23),
            ` | ${String(sB.n).padStart(3)}k ${sB.winRate}% / ${sB.roi >= 0 ? '+' : ''}${sB.roi}%`
        );
    }
}

async function main() {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    const drawsLinear = compactDraws.map(([iso, p27]) => ({ iso: String(iso).slice(0, 10), special: pad2(p27[0]) }));

    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));
    const pit = createPitTracker();

    const loRows3Y = [];   // Lô Song Thủ Top 2 Borda (4.4M) + Xiên 2 (1M) qua 3 năm (2024-2026)
    const loPure3Y = [];   // Lô 5AI Đa Tầng 0.5x phẳng/tier qua 3 năm
    const xien2Rows3Y = [];
    const de10Rows2026 = []; // Siêu Dàn Đề 10s (3 X2 + 7 X1 = 13M) năm 2026
    const pack2Rows2026 = []; // Gói 2 Vô Địch Cân Bằng (18.4M) năm 2026

    let prevLoTop2Hits = 0;
    let loLossStreak = 0;
    let deLossStreak = 0;
    let recentDeHits5 = [];
    let recentLoWins5 = [];

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const dow = new Date(`${dStr}T00:00:00Z`).getUTCDay(); // 0=CN..6=T7
        const dowName = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][dow];
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(pad2);
        const special = p27Strs[0];
        const p27Count = {};
        p27Strs.forEach(n => { p27Count[n] = (p27Count[n] || 0) + 1; });

        const prevP27Set = idx >= 1 ? new Set(compactDraws[idx - 1][1].map(pad2)) : new Set();
        const prevSpecial = idx >= 1 ? pad2(compactDraws[idx - 1][1][0]) : '00';

        let ongoingPrev = null;
        let evalLin = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsLinear, idx - 1);
            evalLin = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        let rLo2 = null;
        let rXien2 = null;

        if (idx >= 60 && dStr >= '2024-01-01' && evalLin) {
            const validDraws = compactDraws.slice(0, idx);
            const ev = evaluateDynamicLo5AiDay(validDraws, p27Ints);
            if (ev && ev.settled) {
                const votesMap = ev.bordaRank?.votesMap || {};
                const pureNums = ev.pureNums || [];
                const top2 = (ev.top2 || []).map(pad2);
                const top6 = (ev.top6 || []).map(pad2);
                const rankedBorda = ev.bordaRank?.ranked || [];

                const v0 = votesMap[top2[0]]?.count || 0;
                const v1 = votesMap[top2[1]]?.count || 0;
                const top2VotesSum = v0 + v1;
                const maxVotes = Math.max(0, ...pureNums.map(n => votesMap[n]?.count || 0), v0, v1);
                const vote3Count = pureNums.filter(n => (votesMap[n]?.count || 0) >= 3).length;
                const bScore0 = rankedBorda[0]?.borda || 0;
                const bScore1 = rankedBorda[1]?.borda || 0;
                const bScore2 = rankedBorda[2]?.borda || 0;
                const bordaGap23 = round1(bScore1 - bScore2);
                const top2HasDrop = top2.some(n => prevP27Set.has(n));
                const top2DropCount = top2.filter(n => prevP27Set.has(n)).length;
                const top2InExcl15 = top2.filter(n => (evalLin.exclBayes15 || []).includes(n)).length;

                // Evaluate Top2 Song Thủ (4.4M)
                let sK = 0, pK = 0, hits = 0;
                for (const n of top2) {
                    const h = p27Count[n] || 0;
                    sK += 2200;
                    pK += h * 8000;
                    hits += h;
                }

                // Evaluate PureFlat (>=2 AI, 2.2M/số)
                let psK = 0, ppK = 0, phits = 0;
                for (const n of pureNums) {
                    const h = p27Count[n] || 0;
                    psK += 2200;
                    ppK += h * 8000;
                    phits += h;
                }

                // Evaluate Xiên 2 (1M -> 17M)
                const xHit = top2.length === 2 && (p27Count[top2[0]] || 0) > 0 && (p27Count[top2[1]] || 0) > 0;
                const xsK = 1000, xpK = xHit ? 17000 : 0;

                const loRecentWinCount = recentLoWins5.reduce((a, b) => a + b, 0);

                const commonFeat = {
                    date: dStr,
                    dowName,
                    year: dStr.slice(0, 4),
                    isLive: dStr >= LIVE_START,
                    linearTier: evalLin.tier,
                    linearScore: evalLin.signalScore,
                    tierSCount: evalLin.tierSCount,
                    nearRecCount: evalLin.atOrNearRecordCount,
                    maxVotes,
                    v0,
                    v1,
                    top2VotesSum,
                    pureCount: pureNums.length,
                    vote3Count,
                    bordaTop2Avg: round1((bScore0 + bScore1) / 2),
                    bordaGap23,
                    top2HasDrop,
                    top2DropCount,
                    top2InExcl15,
                    prevLoTop2Hits,
                    loLossStreak,
                    loRecentWinCount
                };

                rLo2 = { ...commonFeat, stakeK: sK, payoutK: pK, isHit: hits > 0, hits };
                rXien2 = { ...commonFeat, stakeK: xsK, payoutK: xpK, isHit: xHit };
                loRows3Y.push(rLo2);
                xien2Rows3Y.push(rXien2);
                if (pureNums.length > 0) {
                    loPure3Y.push({ ...commonFeat, stakeK: psK, payoutK: ppK, isHit: phits > 0, hits: phits });
                }

                prevLoTop2Hits = hits;
                const wonLo = pK > sK;
                loLossStreak = wonLo ? 0 : loLossStreak + 1;
                recentLoWins5.push(wonLo ? 1 : 0);
                if (recentLoWins5.length > 5) recentLoWins5.shift();
            }
        }

        if (dStr >= '2026-01-01' && evalLin && rLo2 && rXien2) {
            const dtg = dtgMap.get(dStr);
            if (dtg) {
                const isSkill = Boolean(dtg.governor?.isSkill);
                const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);

                const ranked = rankSuperFusionNumbers(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalLin);
                const top3 = ranked.slice(0, 3);
                const top7 = ranked.slice(3, 10);
                const top10 = ranked.slice(0, 10);

                // Feature engineering (100% pre-draw!)
                const coreSet = new Set(coreNums);
                const g3Set = new Set(govX3), g2Set = new Set(govX2), paB2Set = new Set(paBX2);
                const bayes15Set = new Set(evalLin.exclBayes15 || []);
                const tierSSet = new Set(evalLin.tierSNarrowList || []);

                const top10InCore = top10.filter(n => coreSet.has(n)).length;
                const top10InGovVip = top10.filter(n => g3Set.has(n) || g2Set.has(n)).length;
                const top10InPaBVip = top10.filter(n => paB2Set.has(n)).length;
                const top10CleanFromBayes15 = top10.filter(n => !bayes15Set.has(n)).length;
                const coreCleanCount = coreNums.filter(n => !bayes15Set.has(n)).length;
                const prevSpecTens = Math.floor(parseInt(prevSpecial, 10) / 10);
                const prevSpecUnits = parseInt(prevSpecial, 10) % 10;
                const prevWasKep = prevSpecTens === prevSpecUnits;
                const recentDeHitsCount = recentDeHits5.reduce((a, b) => a + b, 0);
                // Số lượng trùng giữa Top 10 Đề và Top 6 Lô 5AI (liên thông Đề-Lô!)
                const evToday = evaluateDynamicLo5AiDay(compactDraws.slice(0, idx), null);
                const loTop6Set = new Set((evToday?.top6 || []).map(pad2));
                const deLoCrossCount = top10.filter(n => loTop6Set.has(n)).length;

                // Evaluate De10 Tier (3 X2 + 7 X1 = 13M)
                const deStakeK = 13000;
                let dePayoutK = 0;
                if (top3.includes(special)) dePayoutK = 2 * 84000;
                else if (top7.includes(special)) dePayoutK = 1 * 84000;
                const deHit = dePayoutK > 0;

                const deFeat = {
                    date: dStr,
                    dowName,
                    isLive: dStr >= LIVE_START,
                    isSkill,
                    linearTier: evalLin.tier,
                    linearScore: evalLin.signalScore,
                    tierSCount: evalLin.tierSCount,
                    nearRecCount: evalLin.atOrNearRecordCount,
                    coreSize: coreNums.length,
                    coreCleanCount,
                    govX3Size: govX3.length,
                    top10InCore,
                    top10InGovVip,
                    top10InPaBVip,
                    top10CleanFromBayes15,
                    deLoCrossCount,
                    prevWasKep,
                    deLossStreak,
                    recentDeHitsCount,
                    top2VotesSum: rLo2.top2VotesSum,
                    maxVotes: rLo2.maxVotes,
                    pureCount: rLo2.pureCount
                };

                de10Rows2026.push({ ...deFeat, stakeK: deStakeK, payoutK: dePayoutK, isHit: deHit });
                const p2StakeK = deStakeK + rLo2.stakeK + rXien2.stakeK;
                const p2PayoutK = dePayoutK + rLo2.payoutK + rXien2.payoutK;
                pack2Rows2026.push({ ...deFeat, stakeK: p2StakeK, payoutK: p2PayoutK, isHit: deHit || rLo2.isHit || rXien2.isHit });

                deLossStreak = deHit ? 0 : deLossStreak + 1;
                recentDeHits5.push(deHit ? 1 : 0);
                if (recentDeHits5.length > 5) recentDeHits5.shift();
            }
        }

        if (ongoingPrev) {
            updatePitTracker(pit, ongoingPrev, special, drawsLinear[idx - 1].iso);
        }
    }

    console.log('=========================================================================================');
    console.log('PHẦN 1: MẢNG LÔ SONG THỦ TOP 2 BORDA 5AI (4.4M) — 3 NĂM OOS (2024–2026: 1.055 KỲ)');
    console.log('Tách kiểm chứng: [2024–2025 (723 kỳ)] vs [2026 (332 kỳ)]');
    console.log('=========================================================================================');
    const splitLo = r => (r.year === '2026' ? 1 : 0);
    evalBuckets(loRows3Y, '1.1 Tổng số AI bầu cho cặp Top 2 (top2VotesSum)', r => r.top2VotesSum >= 6 ? 'Cực mạnh (>=6 phiếu AI)' : (r.top2VotesSum === 5 ? 'Mạnh (5 phiếu AI)' : (r.top2VotesSum === 4 ? 'Chuẩn (4 phiếu = 2+2)' : 'Yếu (<=3 phiếu AI)')), splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.2 Số AI cao nhất trên Top 1 (v0)', r => r.v0 >= 4 ? 'Siêu đồng thuận >=4/5 AI' : (r.v0 === 3 ? 'Đồng thuận 3/5 AI' : 'Bình thường <=2/5 AI'), splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.3 Số lượng số >=2 AI trong ngày (pureCount)', r => r.pureCount >= 5 ? 'Nhiều (>=5 số)' : (r.pureCount >= 3 ? 'Vừa (3-4 số)' : 'Ít (0-2 số)'), splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.4 Tín hiệu Chuỗi Cơ Bản Tuyến Tính v2 (linearTier)', r => r.linearTier, splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.5 Điểm Chuỗi Linear v2 (linearScore)', r => r.linearScore >= 18 ? 'Cao (>=18đ)' : (r.linearScore >= 10 ? 'Tốt (10-17.9đ)' : 'Thấp (<10đ)'), splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.6 Khoảng cách Borda Top2 vs Top3 (bordaGap23)', r => r.bordaGap23 >= 2 ? 'Tách top rõ (>=2đ)' : (r.bordaGap23 >= 1 ? 'Vừa (1-1.9đ)' : 'Sát nút (<1đ)'), splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.7 Lô Rơi (Top 2 có chứa số vừa về hôm qua)', r => r.top2DropCount >= 1 ? `Có Lô rơi (${r.top2DropCount} con)` : 'Không có Lô rơi', splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.8 Chuỗi thua Lô trước đó (loLossStreak)', r => r.loLossStreak >= 3 ? 'Đang xịt >=3 ngày' : (r.loLossStreak >= 1 ? 'Vừa xịt 1-2 ngày' : 'Hôm qua vừa thắng'), splitLo, ['2024-25', '2026']);
    evalBuckets(loRows3Y, '1.9 Thứ trong tuần (dow)', r => r.dowName, splitLo, ['2024-25', '2026']);

    console.log('\n=========================================================================================');
    console.log('PHẦN 2: MẢNG LÔ 5AI PHẲNG (>=2 AI) — 3 NĂM OOS (2024–2026)');
    console.log('=========================================================================================');
    evalBuckets(loPure3Y, '2.1 Tín hiệu Linear v2 trên Lô 5AI Phẳng', r => r.linearTier, splitLo, ['2024-25', '2026']);
    evalBuckets(loPure3Y, '2.2 Số AI cao nhất ngày (maxVotes)', r => r.maxVotes >= 4 ? '>=4/5 AI' : (r.maxVotes === 3 ? '3/5 AI' : '2/5 AI'), splitLo, ['2024-25', '2026']);
    evalBuckets(loPure3Y, '2.3 Có số đạt >=3/5 AI (vote3Count)', r => r.vote3Count >= 2 ? '>=2 số mạnh (>=3 AI)' : (r.vote3Count === 1 ? '1 số mạnh (>=3 AI)' : 'Chỉ có số 2 AI'), splitLo, ['2024-25', '2026']);

    console.log('\n=========================================================================================');
    console.log('PHẦN 3: MẢNG XIÊN 2 TOP 2 BORDA (1M ăn 17M) — 3 NĂM OOS (2024–2026)');
    console.log('=========================================================================================');
    evalBuckets(xien2Rows3Y, '3.1 Tổng phiếu AI cặp Top 2', r => r.top2VotesSum >= 5 ? '>=5 phiếu AI' : (r.top2VotesSum === 4 ? '4 phiếu AI' : '<=3 phiếu AI'), splitLo, ['2024-25', '2026']);
    evalBuckets(xien2Rows3Y, '3.2 Tín hiệu Linear v2', r => r.linearTier, splitLo, ['2024-25', '2026']);
    evalBuckets(xien2Rows3Y, '3.3 Có Lô rơi trong cặp Top 2', r => r.top2HasDrop ? 'Có Lô rơi' : 'Không Lô rơi', splitLo, ['2024-25', '2026']);

    console.log('\n=========================================================================================');
    console.log('PHẦN 4: MẢNG ĐỀ SIÊU DÀN 10S (3 X2 + 7 X1 = 13M) — NĂM 2026 (332 KỲ)');
    console.log('Tách kiểm chứng: [H1: 01/01–27/08 (235 kỳ)] vs [Live: 28/08–nay (97 kỳ)]');
    console.log('=========================================================================================');
    const split26 = r => (r.isLive ? 1 : 0);
    evalBuckets(de10Rows2026, '4.1 Chế độ Dynamic Governor (SKILL vs NORMAL)', r => r.isSkill ? 'Chế độ SKILL' : 'Chế độ NORMAL', split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.2 Số lượng số Hạt Nhân Core (coreSize)', r => r.coreSize >= 4 ? 'Core dày (>=4 số)' : (r.coreSize >= 2 ? 'Core vừa (2-3 số)' : 'Core mỏng (0-1 số)'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.3 Tín hiệu Chuỗi Linear v2 (linearTier)', r => r.linearTier, split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.4 Số chuỗi Tier S (cận/đạt kỷ lục lịch sử)', r => r.tierSCount >= 2 ? '>=2 chuỗi Tier S' : (r.tierSCount === 1 ? '1 chuỗi Tier S' : '0 chuỗi Tier S'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.5 Độ sạch Top 10 khỏi Top 15 Loại Bayes v2', r => r.top10CleanFromBayes15 === 10 ? 'Sạch 10/10 số' : `Dính ${10 - r.top10CleanFromBayes15} số loại`, split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.6 Số lượng giao thoa Đề 10s với Lô Top 6 5AI', r => r.deLoCrossCount >= 2 ? 'Trùng >=2 số Lô 5AI' : (r.deLoCrossCount === 1 ? 'Trùng 1 số Lô 5AI' : 'Không trùng'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.7 Nhịp gần đây của Đề 10s (deLossStreak)', r => r.deLossStreak >= 8 ? 'Đang xịt >=8 ngày' : (r.deLossStreak >= 4 ? 'Đang xịt 4-7 ngày' : 'Mới nổ trong 0-3 ngày'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.8 Số lần nổ trong 5 ngày gần nhất (recentDeHits5)', r => r.recentDeHitsCount >= 2 ? 'Đang nóng (>=2/5 ngày)' : (r.recentDeHitsCount === 1 ? 'Bình thường (1/5)' : 'Đang nguội (0/5)'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.9 Số lượng số Gov VIP (X3+X2) trong Top 10', r => r.top10InGovVip >= 6 ? 'VIP dày (>=6 số)' : (r.top10InGovVip >= 1 ? 'VIP vừa (1-5 số)' : 'Không có Gov VIP (NORMAL)'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(de10Rows2026, '4.10 Thứ trong tuần (dow)', r => r.dowName, split26, ['H1 2026', 'Live 28/8+']);

    console.log('\n=========================================================================================');
    console.log('PHẦN 5: GÓI 2 VÔ ĐỊCH CÂN BẰNG (18.4M = ĐỀ 10S + LÔ TOP 2 + XIÊN 2) — NĂM 2026');
    console.log('=========================================================================================');
    evalBuckets(pack2Rows2026, '5.1 Governor SKILL vs NORMAL', r => r.isSkill ? 'SKILL' : 'NORMAL', split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(pack2Rows2026, '5.2 Tín hiệu Linear v2', r => r.linearTier, split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(pack2Rows2026, '5.3 Core Size + SKILL', r => (r.isSkill && r.coreSize >= 3) ? 'SKILL + Core>=3' : (r.isSkill ? 'SKILL + Core<3' : 'NORMAL'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(pack2Rows2026, '5.4 Tổng phiếu AI Lô Top 2 trên Gói 2', r => r.top2VotesSum >= 5 ? 'Lô Top2 >=5 AI' : (r.top2VotesSum === 4 ? 'Lô Top2 = 4 AI' : 'Lô Top2 <=3 AI'), split26, ['H1 2026', 'Live 28/8+']);
    evalBuckets(pack2Rows2026, '5.5 Tổ hợp đa tín hiệu (SKILL + Linear >=GOOD + Lô >=4 AI)', r => {
        let pts = 0;
        if (r.isSkill) pts += 2;
        if (r.linearTier === 'SUPER_GOOD') pts += 2;
        else if (r.linearTier === 'GOOD') pts += 1;
        if (r.top2VotesSum >= 5) pts += 2;
        else if (r.top2VotesSum >= 4) pts += 1;
        if (r.coreSize >= 3) pts += 1;
        if (pts >= 5) return 'A: NGÀY VÀNG (>=5 điểm)';
        if (pts >= 3) return 'B: NGÀY TỐT (3-4 điểm)';
        return 'C: NGÀY THƯỜNG (0-2 điểm)';
    }, split26, ['H1 2026', 'Live 28/8+']);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
