/**
 * NGHIÊN CỨU CHUYÊN SÂU: PHƯƠNG ÁN GỢI Ý HÀNG NGÀY "BỎ ÍT VỐN – ĂN NHIỀU NHẤT" (ĐỀ & LÔ)
 * --------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1), kiểm chứng chéo đa giai đoạn:
 *   - Đề: Toàn niên 2026 (332 kỳ) | Nửa đầu 2026 (01/01 - 27/08) | Thực chiến Live (28/08 - nay)
 *   - Lô & Xiên: 3 Năm OOS (2024 - 2026: 1.055 kỳ) | Toàn niên 2026 (332 kỳ) | Thực chiến Live (28/08 - nay)
 *
 * Thước đo tối ưu hóa "bỏ ít vốn ăn nhiều nhất":
 *   1. TB Vốn/ngày (M) — càng thấp càng tốt (mục tiêu Đề <= 18M, Lô <= 12M, Combo <= 20M)
 *   2. ROI (%) = Lãi Ròng / Tổng Vốn — càng cao càng tốt
 *   3. Profit / MaxDD (Calmar Ratio) — hiệu quả sinh lời trên mỗi đồng rủi ro sụt vốn
 *   4. Độ ổn định liên giai đoạn (dương cả H1 2026 lẫn Live H2 2026, và dương 3 năm với Lô)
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

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const LIVE_START = '2026-08-28';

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

function summarize(rows = []) {
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    const totalTracked = rows.length;
    let stakeK = 0, payoutK = 0, wins = 0, hitsDays = 0, eq = 0, peak = 0, maxDD = 0, maxDayStake = 0;
    let curLoss = 0, maxLossStreak = 0;
    for (const r of active) {
        const s = Number(r.stakeK || 0);
        const p = Number(r.payoutK || 0);
        const prof = p - s;
        stakeK += s;
        payoutK += p;
        if (s > maxDayStake) maxDayStake = s;
        eq += prof;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (prof > 0) { wins++; curLoss = 0; }
        else { curLoss++; if (curLoss > maxLossStreak) maxLossStreak = curLoss; }
        if (r.isHit) hitsDays++;
    }
    const profitK = payoutK - stakeK;
    return {
        tracked: totalTracked,
        days,
        wins,
        winRate: days ? round1((wins / days) * 100) : 0,
        hitRate: days ? round1((hitsDays / days) * 100) : 0,
        lb95: round1(wilsonLowerBound(wins, days) * 100),
        avgStakeDayM: totalTracked ? round1((stakeK / totalTracked) / 1000) : 0,
        avgStakePlayM: days ? round1((stakeK / days) / 1000) : 0,
        maxDayStakeM: round1(maxDayStake / 1000),
        stakeM: round1(stakeK / 1000),
        profitM: round1(profitK / 1000),
        roi: stakeK ? round1((profitK / stakeK) * 100) : 0,
        maxDDM: round1(maxDD / 1000),
        calmar: maxDD > 0 ? round2(profitK / maxDD) : (profitK > 0 ? 99 : 0),
        maxLossStreak
    };
}

function evalDeTiered(date, x3, x2, x1, actualSpecial, mult = 1) {
    const s3 = new Set(x3);
    const s2 = new Set(x2.filter(n => !s3.has(n)));
    const s1 = new Set(x1.filter(n => !s3.has(n) && !s2.has(n)));
    const stakeK = Math.round((s3.size * 3000 + s2.size * 2000 + s1.size * 1000) * mult);
    let payoutK = 0;
    if (s3.has(actualSpecial)) payoutK = Math.round(3 * 84000 * mult);
    else if (s2.has(actualSpecial)) payoutK = Math.round(2 * 84000 * mult);
    else if (s1.has(actualSpecial)) payoutK = Math.round(1 * 84000 * mult);
    return { date, played: stakeK > 0, isHit: payoutK > 0, stakeK, payoutK };
}

function evalLoFlat(date, nums, p27Count, unitK = 2200) {
    if (!nums || !nums.length) return { date, played: false, isHit: false, stakeK: 0, payoutK: 0 };
    let stakeK = 0, payoutK = 0, hits = 0;
    for (const n of nums) {
        const h = p27Count[n] || 0;
        stakeK += unitK;
        payoutK += Math.round(h * (unitK / 2200) * 8000);
        hits += h;
    }
    return { date, played: true, isHit: hits > 0, stakeK, payoutK };
}

function evalLoWeighted(date, nums, weightFn, p27Count) {
    if (!nums || !nums.length) return { date, played: false, isHit: false, stakeK: 0, payoutK: 0 };
    let stakeK = 0, payoutK = 0, hits = 0;
    for (const n of nums) {
        const w = weightFn(n);
        if (w <= 0) continue;
        const h = p27Count[n] || 0;
        stakeK += Math.round(w * 2200);
        payoutK += Math.round(w * h * 8000);
        hits += h;
    }
    return { date, played: stakeK > 0, isHit: hits > 0, stakeK, payoutK };
}

// Xiên 2: 1M / cặp, trúng khi CẢ 2 số đều về trong 27 giải -> ăn 17M (tỷ lệ chuẩn 1 ăn 17)
function evalXien2Pairs(date, nums, p27Count, stakePerPairK = 1000) {
    if (!nums || nums.length < 2) return { date, played: false, isHit: false, stakeK: 0, payoutK: 0 };
    let pairs = 0, winPairs = 0;
    for (let i = 0; i < nums.length; i++) {
        for (let j = i + 1; j < nums.length; j++) {
            pairs++;
            if ((p27Count[nums[i]] || 0) > 0 && (p27Count[nums[j]] || 0) > 0) winPairs++;
        }
    }
    return {
        date,
        played: pairs > 0,
        isHit: winPairs > 0,
        stakeK: pairs * stakePerPairK,
        payoutK: winPairs * stakePerPairK * 17
    };
}

// Xiên 4 Quây Mini (chuẩn 11 đơn vị: 6 X2×100K + 4 X3×100K + 1 X4×100K = 1.1M, hoặc x10 = 11M):
// 2/4 về -> 1 X2 (12x), 3/4 về -> 3 X2 + 1 X3 (84x), 4/4 về -> 6 X2 + 4 X3 + 1 X4 (384x) -> chuẩn hệ thống 11M ăn 12M/84M/384M
function evalXien4Quay(date, nums4, p27Count, scale = 1) {
    if (!nums4 || nums4.length < 4) return { date, played: false, isHit: false, stakeK: 0, payoutK: 0 };
    const hits = nums4.slice(0, 4).filter(n => (p27Count[n] || 0) > 0).length;
    const stakeK = Math.round(11000 * scale);
    const payBase = hits === 4 ? 384000 : (hits === 3 ? 84000 : (hits === 2 ? 12000 : 0));
    const payoutK = Math.round(payBase * scale);
    return { date, played: true, isHit: hits >= 2, stakeK, payoutK };
}

async function main() {
    console.log('=== NGHIÊN CỨU CHUYÊN SÂU: BỎ ÍT VỐN – ĂN NHIỀU NHẤT (STRICT PIT 100%) ===\n');
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();

    const drawsLinear = compactDraws.map(([iso, p27]) => ({
        iso: String(iso).slice(0, 10),
        special: pad2(p27[0])
    }));

    const dtgReport = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtgReport?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));
    const dtgLoMap = new Map((dtgReport?.loto?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));

    const pit = createPitTracker();

    // ==================== KHO PHƯƠNG ÁN ĐỀ (2026) ====================
    const deStrategies = {
        'DE_0_GovBase (~28.7M)': [],
        'DE_1_CoreIntersect (~3.5M)': [],
        'DE_2_Core_X2_Pruned (~6.5M)': [],
        'DE_3_SkillOnly_Full (~18M)': [],
        'DE_4_SkillOnly_X3X2 (~12M)': [],
        'DE_5_SkillFull_NormCore (~19M)': [],
        'DE_6_SkillX3X2_NormCore (~13M)': [],
        'DE_7_Super_Top8_Flat (8M)': [],
        'DE_8_Super_Top10_Flat (10M)': [],
        'DE_9_Super_Top12_Flat (12M)': [],
        'DE_10_Super_Top10_Tier (13M)': [],        // 3 X2 + 7 X1 = 13M
        'DE_11_Super_Top12_Tier (18M)': [],        // 3 X3 + 3 X2 + 6 X1 = 21M hoặc 2 X3 + 4 X2 + 6 X1 = 20M -> test 3 X2 + 9 X1 = 15M & 3 X3 + 5 X2 + 4 X1
        'DE_12_Super_Top12_X3X2 (19M)': [],        // 2 X3 + 5 X2 + 5 X1 = 21M -> 3 X2 + 9 X1 = 15M
        'DE_13_Super_Top15_Lean (18M)': [],        // 3 X2 + 12 X1 = 18M
        'DE_14_Super_Top10_Sniper (16M)': [],      // 3 X3 + 3 X2 + 4 X1 = 19M -> 2 X3 + 4 X2 + 4 X1 = 18M
        'DE_15_Super_10s_X3X2_Only (23M)': [],     // 3 X3 + 7 X2 = 23M (chỉ đánh Top 10 VIP của Siêu Dàn 20s!)
        'DE_16_Super_10s_1X_Half (11.5M)': [],     // 3 X1.5 + 7 X1 = 11.5M (giảm nửa biên độ vốn!)
        'DE_17_Super_20s_Full (33M)': [],
        'DE_18_GovPruneX1_B20 (~26.9M)': [],
        'DE_19_GovSkillX3X2_Pruned (~12M)': [],    // Ngày SKILL: chỉ đánh X3+X2 của Governor (bỏ X1!), ngày NORMAL: chỉ đánh Core Intersect!
        'DE_20_Super10_Gated_Linear': []           // Chỉ đánh Super Top10 Tier (15M) vào ngày SKILL hoặc Linear GOOD/SUPER
    };

    // ==================== KHO PHƯƠNG ÁN LÔ & XIÊN (3 NĂM 2024-2026) ====================
    const loStrategies = {
        'LO_0_5AI_PureBase (~22.6M)': [],
        'LO_1_5AI_PureFlat_100d (~8.5M)': [],      // Mọi số >=2 AI đánh phẳng 100đ (2.2M/số) thay vì nhân bậc!
        'LO_2_5AI_Top1_Borda (2.2M)': [],          // Bạch thủ Top 1 Borda (2.2M)
        'LO_3_5AI_Top1_Vote2Plus (~2.1M)': [],     // Bạch thủ Top 1 CHỈ khi đạt >=2 AI
        'LO_4_5AI_Top1_Vote3Plus (~0.8M)': [],     // Bạch thủ Siêu Đồng Thuận (>=3/5 AI)
        'LO_5_5AI_Top2_Borda (4.4M)': [],          // Song thủ Top 2 Borda (4.4M)
        'LO_6_5AI_Top2_CapPure (~4.1M)': [],       // Tối đa 2 số thuộc nhóm >=2 AI, phẳng 2.2M/con
        'LO_7_5AI_Top2_VoteBoost (~5.2M)': [],     // Top 2 Borda: x1.5 nếu số đạt >=3 AI, x1.0 nếu 2 AI, x0.5 nếu 1 AI
        'LO_8_5AI_Top3_CapPureFlat (~5.9M)': [],   // Tối đa 3 số thuộc nhóm >=2 AI, phẳng 2.2M/con
        'LO_9_5AI_Top3_CapPureTier (~12M)': [],    // Tối đa 3 số thuộc nhóm >=2 AI, giữ bậc vote (X2..X5)
        'LO_10_5AI_Vote3Plus_Flat (~2.3M)': [],    // Chỉ đánh số >=3/5 AI, phẳng 2.2M/con
        'LO_11_5AI_Vote3Plus_Tier (~7.3M)': [],    // Chỉ đánh số >=3/5 AI, nhân bậc vote
        'LO_12_5AI_PureFlat_LinGated (~6M)': [],   // PureFlat chỉ chơi ngày Linear v2 Tốt / Cực Tốt
        'LO_13_5AI_Top2_LinBoost (~4.3M)': [],     // Top 2 Borda x 1.5 ngày Cực Tốt / 1.0 Tốt / 0.5 Yếu
        'LO_14_5AI_PureHalf_LinBoost (~10.6M)': [],// Pure đa tầng hạ nửa tỷ trọng (1.1M/bậc) + Điều tốc Linear v2
        'LO_15_LoGov_BachThu (~4.0M · 2026)': [],  // Lô Dynamic Governor Bạch Thủ (riêng 2026)
        'LO_16_GiaoThoa_5AI_LoGov (~1.5M · 2026)': [], // Giao thoa Bạch thủ LoGov nằm trong Top 6 5AI!
        'XIEN_1_X2_Top2_5AI (1M)': [],             // 1 cặp Xiên 2 từ Top 2 Borda (1M/ngày)
        'XIEN_2_X2_Top3_Pure (<=3M)': [],          // Tối đa 3 cặp Xiên 2 từ Top 3 số >=2 AI
        'XIEN_3_X4_Top4_Mini (1.1M)': [],          // 1 dàn Xiên 4 Quây Mini (1.1M/ngày) từ Top 4 Borda
        'XIEN_4_X4_Top4_Std (11M)': []             // 1 dàn Xiên 4 Quây chuẩn (11M/ngày) từ Top 4 Borda
    };

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(pad2);
        const special = p27Strs[0];
        const p27Count = {};
        p27Strs.forEach(n => { p27Count[n] = (p27Count[n] || 0) + 1; });

        let ongoingPrev = null;
        let evalLin = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsLinear, idx - 1);
            evalLin = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        // 1) Đánh giá LÔ & XIÊN từ 2024-01-01 đến nay (3 năm = 1,055 kỳ)
        if (idx >= 60 && dStr >= '2024-01-01' && evalLin) {
            const validDraws = compactDraws.slice(0, idx);
            const ev = evaluateDynamicLo5AiDay(validDraws, p27Ints);
            if (ev && ev.settled) {
                const votesMap = ev.bordaRank?.votesMap || {};
                const pureNums = ev.pureNums || [];
                const top6 = ev.top6 || [];
                const top2 = ev.top2 || [];
                const top1 = top2.slice(0, 1);
                const vote3Nums = pureNums.filter(n => (votesMap[n]?.count || 0) >= 3);
                const linMult = evalLin.tier === 'SUPER_GOOD' ? 1.5 : (evalLin.tier === 'GOOD' ? 1.0 : 0.5);

                loStrategies['LO_0_5AI_PureBase (~22.6M)'].push({
                    date: dStr, played: ev.pure.played, isHit: ev.pure.isHit,
                    stakeK: ev.pure.stakeK, payoutK: ev.pure.payoutK
                });
                loStrategies['LO_1_5AI_PureFlat_100d (~8.5M)'].push(evalLoFlat(dStr, pureNums, p27Count, 2200));
                loStrategies['LO_2_5AI_Top1_Borda (2.2M)'].push(evalLoFlat(dStr, top1, p27Count, 2200));
                loStrategies['LO_3_5AI_Top1_Vote2Plus (~2.1M)'].push(evalLoFlat(dStr, pureNums.slice(0, 1), p27Count, 2200));
                loStrategies['LO_4_5AI_Top1_Vote3Plus (~0.8M)'].push(evalLoFlat(dStr, vote3Nums.slice(0, 1), p27Count, 2200));
                loStrategies['LO_5_5AI_Top2_Borda (4.4M)'].push(evalLoFlat(dStr, top2, p27Count, 2200));
                loStrategies['LO_6_5AI_Top2_CapPure (~4.1M)'].push(evalLoFlat(dStr, pureNums.slice(0, 2), p27Count, 2200));
                loStrategies['LO_7_5AI_Top2_VoteBoost (~5.2M)'].push(evalLoWeighted(dStr, top2, n => {
                    const v = votesMap[n]?.count || 1;
                    return v >= 3 ? 1.5 : (v === 2 ? 1.0 : 0.5);
                }, p27Count));
                loStrategies['LO_8_5AI_Top3_CapPureFlat (~5.9M)'].push(evalLoFlat(dStr, pureNums.slice(0, 3), p27Count, 2200));
                loStrategies['LO_9_5AI_Top3_CapPureTier (~12M)'].push(evalLoWeighted(dStr, pureNums.slice(0, 3), n => votesMap[n]?.count || 2, p27Count));
                loStrategies['LO_10_5AI_Vote3Plus_Flat (~2.3M)'].push(evalLoFlat(dStr, vote3Nums, p27Count, 2200));
                loStrategies['LO_11_5AI_Vote3Plus_Tier (~7.3M)'].push(evalLoWeighted(dStr, vote3Nums, n => votesMap[n]?.count || 3, p27Count));
                loStrategies['LO_12_5AI_PureFlat_LinGated (~6M)'].push(
                    evalLin.tier === 'INSUFFICIENT'
                        ? { date: dStr, played: false, isHit: false, stakeK: 0, payoutK: 0 }
                        : evalLoFlat(dStr, pureNums, p27Count, 2200)
                );
                loStrategies['LO_13_5AI_Top2_LinBoost (~4.3M)'].push(evalLoWeighted(dStr, top2, () => linMult, p27Count));
                loStrategies['LO_14_5AI_PureHalf_LinBoost (~10.6M)'].push(evalLoWeighted(dStr, pureNums, n => (votesMap[n]?.count || 2) * 0.5 * linMult, p27Count));

                // Xiên siêu vốn nhẹ
                loStrategies['XIEN_1_X2_Top2_5AI (1M)'].push(evalXien2Pairs(dStr, top2, p27Count, 1000));
                loStrategies['XIEN_2_X2_Top3_Pure (<=3M)'].push(evalXien2Pairs(dStr, pureNums.slice(0, 3), p27Count, 1000));
                loStrategies['XIEN_3_X4_Top4_Mini (1.1M)'].push(evalXien4Quay(dStr, top6.slice(0, 4), p27Count, 0.1));
                loStrategies['XIEN_4_X4_Top4_Std (11M)'].push(evalXien4Quay(dStr, top6.slice(0, 4), p27Count, 1.0));

                // 2026-only LoGov & Giao Thoa
                const dtgLo = dtgLoMap.get(dStr);
                if (dtgLo) {
                    const g = dtgLo.dynamicGovernor || dtgLo.governor || {};
                    const gNums = (g.numbers || dtgLo.triCore?.top1?.x1 || []).map(pad2);
                    loStrategies['LO_15_LoGov_BachThu (~4.0M · 2026)'].push({
                        date: dStr, played: true, isHit: (g.totalHits || 0) > 0,
                        stakeK: g.stakeK || 2200, payoutK: g.payoutK || 0
                    });
                    const overlap = gNums.filter(n => top6.includes(n));
                    loStrategies['LO_16_GiaoThoa_5AI_LoGov (~1.5M · 2026)'].push(evalLoFlat(dStr, overlap, p27Count, g.isSkill ? 4400 : 2200));
                }
            }
        }

        // 2) Đánh giá ĐỀ năm 2026 (332 kỳ)
        if (dStr >= '2026-01-01' && evalLin) {
            const dtg = dtgMap.get(dStr);
            if (dtg) {
                const isSkill = Boolean(dtg.governor?.isSkill);
                const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);

                const tierSSet = new Set(evalLin.tierSNarrowList || []);
                const bayes15Set = new Set(evalLin.exclBayes15 || []);
                const bayes20Set = new Set(evalLin.exclBayes20 || []);
                const coreSet = new Set(coreNums);
                const g3 = new Set(govX3), g2 = new Set(govX2), g1 = new Set(govX1);
                const p2 = new Set(paBX2), p1 = new Set(paBX1);
                const maxRisk = Math.max(0.001, ...(evalLin.riskAxisDedup || [1]));

                const ranked = ALL_NUMBERS.map(n => {
                    let sc = 0;
                    if (coreSet.has(n)) sc += 3.5;
                    if (g3.has(n)) sc += 3.0;
                    else if (g2.has(n)) sc += 2.2;
                    else if (g1.has(n)) sc += 1.4;
                    if (p2.has(n)) sc += 1.2;
                    else if (p1.has(n)) sc += 0.6;
                    const linNorm = (evalLin.riskAxisDedup?.[parseInt(n, 10)] || 0) / maxRisk;
                    if (tierSSet.has(n)) sc -= 1.8;
                    else if (bayes15Set.has(n)) sc -= 1.3;
                    else sc -= linNorm * 0.5;
                    return { n, sc };
                }).sort((a, b) => (b.sc - a.sc) || (parseInt(a.n, 10) - parseInt(b.n, 10))).map(x => x.n);

                deStrategies['DE_0_GovBase (~28.7M)'].push(evalDeTiered(dStr, govX3, govX2, govX1, special));
                deStrategies['DE_1_CoreIntersect (~3.5M)'].push(evalDeTiered(dStr, [], [], coreNums, special));
                // Core X2 nếu không thuộc Bayes20, X1 nếu thuộc Bayes20
                deStrategies['DE_2_Core_X2_Pruned (~6.5M)'].push(evalDeTiered(
                    dStr, [], coreNums.filter(n => !bayes20Set.has(n)), coreNums.filter(n => bayes20Set.has(n)), special
                ));
                deStrategies['DE_3_SkillOnly_Full (~18M)'].push(
                    isSkill ? evalDeTiered(dStr, govX3, govX2, govX1, special) : { date: dStr, played: false, isHit: false, stakeK: 0, payoutK: 0 }
                );
                deStrategies['DE_4_SkillOnly_X3X2 (~12M)'].push(
                    isSkill ? evalDeTiered(dStr, govX3, govX2, [], special) : { date: dStr, played: false, isHit: false, stakeK: 0, payoutK: 0 }
                );
                deStrategies['DE_5_SkillFull_NormCore (~19M)'].push(
                    isSkill ? evalDeTiered(dStr, govX3, govX2, govX1, special) : evalDeTiered(dStr, [], [], coreNums, special)
                );
                deStrategies['DE_6_SkillX3X2_NormCore (~13M)'].push(
                    isSkill ? evalDeTiered(dStr, govX3, govX2, [], special) : evalDeTiered(dStr, [], [], coreNums, special)
                );
                deStrategies['DE_7_Super_Top8_Flat (8M)'].push(evalDeTiered(dStr, [], [], ranked.slice(0, 8), special));
                deStrategies['DE_8_Super_Top10_Flat (10M)'].push(evalDeTiered(dStr, [], [], ranked.slice(0, 10), special));
                deStrategies['DE_9_Super_Top12_Flat (12M)'].push(evalDeTiered(dStr, [], [], ranked.slice(0, 12), special));
                deStrategies['DE_10_Super_Top10_Tier (13M)'].push(evalDeTiered(dStr, [], ranked.slice(0, 3), ranked.slice(3, 10), special));
                deStrategies['DE_11_Super_Top12_Tier (18M)'].push(evalDeTiered(dStr, [], ranked.slice(0, 6), ranked.slice(6, 12), special));
                deStrategies['DE_12_Super_Top12_X3X2 (19M)'].push(evalDeTiered(dStr, ranked.slice(0, 2), ranked.slice(2, 7), ranked.slice(7, 12), special));
                deStrategies['DE_13_Super_Top15_Lean (18M)'].push(evalDeTiered(dStr, [], ranked.slice(0, 3), ranked.slice(3, 15), special));
                deStrategies['DE_14_Super_Top10_Sniper (16M)'].push(evalDeTiered(dStr, ranked.slice(0, 2), ranked.slice(2, 6), ranked.slice(6, 10), special));
                deStrategies['DE_15_Super_10s_X3X2_Only (23M)'].push(evalDeTiered(dStr, ranked.slice(0, 3), ranked.slice(3, 10), [], special));
                deStrategies['DE_16_Super_10s_1X_Half (11.5M)'].push(evalDeTiered(dStr, ranked.slice(0, 3), ranked.slice(3, 10), [], special, 0.5));
                deStrategies['DE_17_Super_20s_Full (33M)'].push(evalDeTiered(dStr, ranked.slice(0, 3), ranked.slice(3, 10), ranked.slice(10, 20), special));
                deStrategies['DE_18_GovPruneX1_B20 (~26.9M)'].push(evalDeTiered(dStr, govX3, govX2, govX1.filter(n => !bayes20Set.has(n)), special));
                deStrategies['DE_19_GovSkillX3X2_Pruned (~12M)'].push(
                    isSkill
                        ? evalDeTiered(dStr, govX3, govX2.filter(n => !tierSSet.has(n)), govX2.filter(n => tierSSet.has(n)), special)
                        : evalDeTiered(dStr, [], [], coreNums.filter(n => !bayes20Set.has(n)), special)
                );
                deStrategies['DE_20_Super10_Gated_Linear'].push(
                    (isSkill || evalLin.tier !== 'INSUFFICIENT')
                        ? evalDeTiered(dStr, [], ranked.slice(0, 3), ranked.slice(3, 10), special)
                        : { date: dStr, played: false, isHit: false, stakeK: 0, payoutK: 0 }
                );
            }
        }

        if (ongoingPrev) {
            updatePitTracker(pit, ongoingPrev, special, drawsLinear[idx - 1].iso);
        }
    }

    const printDe = (title, filterFn) => {
        console.log(`\n=== MẢNG ĐỀ — ${title} ===`);
        console.log('Chiến lược'.padEnd(34), 'Chơi'.padStart(5), 'Win%'.padStart(6), 'LB95%'.padStart(6), 'TB/Ngày'.padStart(8), 'Lãi(M)'.padStart(9), 'ROI%'.padStart(8), 'MaxDD'.padStart(8), 'P/DD'.padStart(6));
        console.log('-'.repeat(98));
        const list = Object.entries(deStrategies).map(([k, rows]) => ({ k, s: summarize(rows.filter(filterFn)) }))
            .sort((a, b) => b.s.roi - a.s.roi);
        for (const { k, s } of list) {
            console.log(
                k.padEnd(34),
                String(s.days).padStart(5),
                `${s.winRate}%`.padStart(6),
                `${s.lb95}%`.padStart(6),
                `${s.avgStakeDayM}M`.padStart(8),
                `${s.profitM >= 0 ? '+' : ''}${s.profitM}M`.padStart(9),
                `${s.roi >= 0 ? '+' : ''}${s.roi}%`.padStart(8),
                `${s.maxDDM}M`.padStart(8),
                `${s.calmar}x`.padStart(6)
            );
        }
    };

    const printLo = (title, filterFn) => {
        console.log(`\n=== MẢNG LÔ & XIÊN — ${title} ===`);
        console.log('Chiến lược'.padEnd(38), 'Chơi'.padStart(5), 'Win%'.padStart(6), 'LB95%'.padStart(6), 'TB/Ngày'.padStart(8), 'Lãi(M)'.padStart(9), 'ROI%'.padStart(8), 'MaxDD'.padStart(8), 'P/DD'.padStart(6));
        console.log('-'.repeat(102));
        const list = Object.entries(loStrategies).map(([k, rows]) => ({ k, s: summarize(rows.filter(filterFn)) }))
            .filter(x => x.s.days > 0)
            .sort((a, b) => b.s.roi - a.s.roi);
        for (const { k, s } of list) {
            console.log(
                k.padEnd(38),
                String(s.days).padStart(5),
                `${s.winRate}%`.padStart(6),
                `${s.lb95}%`.padStart(6),
                `${s.avgStakeDayM}M`.padStart(8),
                `${s.profitM >= 0 ? '+' : ''}${s.profitM}M`.padStart(9),
                `${s.roi >= 0 ? '+' : ''}${s.roi}%`.padStart(8),
                `${s.maxDDM}M`.padStart(8),
                `${s.calmar}x`.padStart(6)
            );
        }
    };

    printDe('TOÀN NIÊN 2026 (332 KỲ)', () => true);
    printDe('NỬA ĐẦU 2026 (01/01 → 27/08)', r => r.date < LIVE_START);
    printDe('THỰC CHIẾN LIVE (28/08 → NAY)', r => r.date >= LIVE_START);

    printLo('3 NĂM OOS (2024 – 2026: 1.055 KỲ)', () => true);
    printLo('TOÀN NIÊN 2026 (332 KỲ)', r => r.date >= '2026-01-01');
    printLo('THỰC CHIẾN LIVE (28/08 → NAY)', r => r.date >= LIVE_START);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
