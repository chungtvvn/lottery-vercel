/**
 * KIỂM CHỨNG CHUYÊN SÂU: TÍN HIỆU NGÀY XÁC SUẤT CAO (20 NĂM + 3 NĂM + 2026)
 * -------------------------------------------------------------------------
 * 1. Kiểm tra 20 năm (2007–2026, ~7.000 kỳ) xem ngày có chuỗi kỷ lục / Tier S thì xác suất LOẠI TRỪ ĐÚNG có cao hơn thật không (p-value chính xác).
 * 2. Kiểm tra trên Lô 5AI Đa Tầng (3 năm: 1.055 kỳ) tổ hợp tín hiệu:
 *    - Linear v2 (SUPER_GOOD / GOOD / INSUFFICIENT)
 *    - Trạng thái Lô rơi của cặp Top 2 (0 rơi vs 1 rơi vs 2 rơi)
 *    - Tổng phiếu AI (<=3 phiếu bị loại!)
 *    - Độ tách xác suất (probability concentration / margin) của 5AI Lô & Đề
 * 3. Kiểm tra Đề 2026 (Governor + Siêu Dàn 10s + Siêu Dàn 15s + Siêu Dàn 20s):
 *    - Mức độ hội tụ giữa các trụ Đề (Core, TriCore, PaB, 5AI Đề)
 *    - Trạng thái "đang nóng" vs "đang xịt" và "1 chuỗi Tier S"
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

function pad2(v) { return String(v ?? '').padStart(2, '0').slice(-2); }
function round1(v) { return Number((Number(v) || 0).toFixed(1)); }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }

function erf(x) {
    const s = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
}

function twoPropZ(k1, n1, k2, n2) {
    if (!n1 || !n2) return { z: 0, p: 1 };
    const p1 = k1 / n1, p2 = k2 / n2;
    const pp = (k1 + k2) / (n1 + n2);
    const se = Math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2));
    if (se <= 0) return { z: 0, p: 1 };
    const z = (p1 - p2) / se;
    return { z: round2(z), p: Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4)) };
}

function wilsonLB(k, n, z = 1.96) {
    if (!n || k <= 0) return 0;
    const p = k / n, z2 = z * z;
    return round1(Math.max(0, ((p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n)) * 100));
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

    // 1) 20-year exclusion stats by day signal tier
    const excl20Y = { SUPER_GOOD: { n: 0, ok15: 0, ok20: 0, ok36: 0 }, GOOD: { n: 0, ok15: 0, ok20: 0, ok36: 0 }, INSUFFICIENT: { n: 0, ok15: 0, ok20: 0, ok36: 0 } };
    const excl20YByTierS = { tierS_ge1: { n: 0, ok15: 0, okNarrow: 0, avgNarrow: 0 }, tierS_0: { n: 0, ok15: 0 } };

    // 2) 3-year Lô Multi-Factor Composite Check
    const loMulti3Y = []; // { date, year, tier, pureHits, pureStake, purePay, top2Stake, top2Pay, x2Stake, x2Pay, scoreLoEdge }

    // 3) 2026 De Composite Check (De10, De15, De20, GovBase)
    const deComp2026 = [];

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(pad2);
        const special = p27Strs[0];
        const p27Count = {};
        p27Strs.forEach(n => { p27Count[n] = (p27Count[n] || 0) + 1; });
        const prevP27Set = idx >= 1 ? new Set(compactDraws[idx - 1][1].map(pad2)) : new Set();

        let ongoingPrev = null, evalLin = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsLinear, idx - 1);
            evalLin = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        // 20-year (start from 2008 so PIT has >= 3 years warmup)
        if (dStr >= '2008-01-01' && evalLin) {
            const b = excl20Y[evalLin.tier];
            b.n++;
            if (!(evalLin.exclBayes15 || []).includes(special)) b.ok15++;
            if (!(evalLin.exclBayes20 || []).includes(special)) b.ok20++;
            if (!(evalLin.exclude36 || []).includes(special)) b.ok36++;

            if (evalLin.tierSCount >= 1) {
                excl20YByTierS.tierS_ge1.n++;
                if (!(evalLin.exclBayes15 || []).includes(special)) excl20YByTierS.tierS_ge1.ok15++;
                const narrow = evalLin.tierSNarrowList || [];
                excl20YByTierS.tierS_ge1.avgNarrow += narrow.length;
                if (!narrow.includes(special)) excl20YByTierS.tierS_ge1.okNarrow++;
            } else {
                excl20YByTierS.tierS_0.n++;
                if (!(evalLin.exclBayes15 || []).includes(special)) excl20YByTierS.tierS_0.ok15++;
            }
        }

        // 3-year Lô & Xiên
        if (idx >= 60 && dStr >= '2024-01-01' && evalLin) {
            const validDraws = compactDraws.slice(0, idx);
            const ev = evaluateDynamicLo5AiDay(validDraws, p27Ints);
            if (ev && ev.settled) {
                const votesMap = ev.bordaRank?.votesMap || {};
                const pureNums = ev.pureNums || [];
                const top2 = (ev.top2 || []).map(pad2);
                const v0 = votesMap[top2[0]]?.count || 0;
                const v1 = votesMap[top2[1]]?.count || 0;
                const top2VotesSum = v0 + v1;
                const dropCount = top2.filter(n => prevP27Set.has(n)).length;

                // Evaluate Pure Weighted (actual 5AI multi-tier) & Pure Flat & Top2 & X2
                let t2s = 0, t2p = 0, pfS = 0, pfP = 0, pwS = 0, pwP = 0;
                for (const n of top2) { t2s += 2200; t2p += (p27Count[n] || 0) * 8000; }
                for (const n of pureNums) {
                    const h = p27Count[n] || 0;
                    const v = votesMap[n]?.count || 2;
                    pfS += 2200; pfP += h * 8000;
                    pwS += v * 2200; pwP += v * h * 8000;
                }
                const x2Hit = top2.length === 2 && (p27Count[top2[0]] || 0) > 0 && (p27Count[top2[1]] || 0) > 0;
                const x2S = 1000, x2P = x2Hit ? 17000 : 0;

                // Composite Lô/Xiên Regime Score (strictly pre-draw, simple interpretable rules!)
                // +2 if Linear SUPER_GOOD, +1 if GOOD, 0 if INSUFFICIENT
                // +1 if top2 has 0 Lô rơi, 0 if 1 rơi, -1 if both 2 rơi
                // -2 if top2VotesSum <= 3 (weak consensus!)
                let edgePts = 0;
                if (evalLin.tier === 'SUPER_GOOD') edgePts += 2;
                else if (evalLin.tier === 'GOOD') edgePts += 1;
                if (dropCount === 0) edgePts += 1;
                else if (dropCount === 2) edgePts -= 1;
                if (top2VotesSum <= 3) edgePts -= 2;

                loMulti3Y.push({
                    date: dStr,
                    year: dStr.slice(0, 4),
                    isLive: dStr >= '2026-08-28',
                    tier: evalLin.tier,
                    dropCount,
                    top2VotesSum,
                    edgePts,
                    t2s, t2p, pfS, pfP, pwS, pwP, x2S, x2P, x2Hit
                });
            }
        }

        // 2026 De check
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
                const ranked = rankSuperFusionNumbers(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalLin);

                const hit10 = ranked.slice(0, 10).includes(special);
                const hit15 = ranked.slice(0, 15).includes(special);
                const hit20 = ranked.slice(0, 20).includes(special);
                const govHit = Boolean(dtg.governor?.isHit);
                const govStake = dtg.governor?.stakeK || 0;
                const govPay = dtg.governor?.payoutK || 0;
                const de10Pay = ranked.slice(0, 3).includes(special) ? 168000 : (ranked.slice(3, 10).includes(special) ? 84000 : 0);

                // Check AI probability gap / score from dtg if available
                const scoreDiffTop10 = dtg.governor?.skillTriggerReasons?.length || 0;
                deComp2026.push({
                    date: dStr,
                    isLive: dStr >= '2026-08-28',
                    isSkill,
                    tier: evalLin.tier,
                    tierSCount: evalLin.tierSCount,
                    coreSize: coreNums.length,
                    hit10, hit15, hit20,
                    govHit, govStake, govPay,
                    de10Stake: 13000, de10Pay,
                    scoreDiffTop10
                });
            }
        }

        if (ongoingPrev) {
            updatePitTracker(pit, ongoingPrev, special, drawsLinear[idx - 1].iso);
        }
    }

    console.log('=== 1. KIỂM CHỨNG 20 NĂM (2008–2026): LOẠI TRỪ ĐỀ THEO CẤP TÍN HIỆU LINEAR V2 ===');
    for (const [k, v] of Object.entries(excl20Y)) {
        const acc15 = round2((v.ok15 / v.n) * 100);
        const acc20 = round2((v.ok20 / v.n) * 100);
        const acc36 = round2((v.ok36 / v.n) * 100);
        console.log(`  ${k.padEnd(14)} n=${String(v.n).padStart(4)} | Loại 15s (ngẫu nhiên 85%): ${acc15}% | Loại 20s (80%): ${acc20}% | Loại 36s (64%): ${acc36}%`);
    }
    const z15 = twoPropZ(excl20Y.SUPER_GOOD.ok15, excl20Y.SUPER_GOOD.n, excl20Y.INSUFFICIENT.ok15, excl20Y.INSUFFICIENT.n);
    const z36 = twoPropZ(excl20Y.SUPER_GOOD.ok36, excl20Y.SUPER_GOOD.n, excl20Y.INSUFFICIENT.ok36, excl20Y.INSUFFICIENT.n);
    console.log(`  So sánh SUPER_GOOD vs INSUFFICIENT: Loại15s z=${z15.z} (p=${z15.p}) | Loại36s z=${z36.z} (p=${z36.p})`);
    const ts = excl20YByTierS.tierS_ge1;
    const avgN = round1(ts.avgNarrow / ts.n);
    const expectedNarrow = round2(100 - avgN);
    const actualNarrow = round2((ts.okNarrow / ts.n) * 100);
    console.log(`  Ngày có >=1 chuỗi Tier S (n=${ts.n}): Nhóm loại hẹp TB ${avgN} số -> Ngẫu nhiên=${expectedNarrow}% vs Thực tế=${actualNarrow}% | Loại15s=${round2((ts.ok15/ts.n)*100)}% vs Ngày 0 Tier S=${round2((excl20YByTierS.tierS_0.ok15/excl20YByTierS.tierS_0.n)*100)}%`);

    console.log('\n=== 2. KIỂM CHỨNG 3 NĂM (2024–2026: 1.055 KỲ): CHỈ BÁO CHẤT LƯỢNG NGÀY CHO LÔ + XIÊN 2 ===');
    const reportLoGroup = (name, fn) => {
        const sub = loMulti3Y.filter(fn);
        const rest = loMulti3Y.filter(r => !fn(r));
        const calc = (arr, sKey, pKey) => {
            let s = 0, p = 0, w = 0;
            for (const r of arr) { s += r[sKey]; p += r[pKey]; if (r[pKey] > r[sKey]) w++; }
            return { n: arr.length, w, wr: arr.length ? round1((w / arr.length) * 100) : 0, lb: wilsonLB(w, arr.length), roi: s ? round1(((p - s) / s) * 100) : 0, profM: round1((p - s) / 1000) };
        };
        const t2 = calc(sub, 't2s', 't2p'), t2Rest = calc(rest, 't2s', 't2p');
        const pf = calc(sub, 'pfS', 'pfP'), pfRest = calc(rest, 'pfS', 'pfP');
        const pw = calc(sub, 'pwS', 'pwP'), pwRest = calc(rest, 'pwS', 'pwP');
        const x2 = calc(sub, 'x2S', 'x2P'), x2Rest = calc(rest, 'x2S', 'x2P');
        const pf24 = calc(sub.filter(r => r.year !== '2026'), 'pfS', 'pfP');
        const pf26 = calc(sub.filter(r => r.year === '2026'), 'pfS', 'pfP');
        const t2_24 = calc(sub.filter(r => r.year !== '2026'), 't2s', 't2p');
        const t2_26 = calc(sub.filter(r => r.year === '2026'), 't2s', 't2p');
        const x2_24 = calc(sub.filter(r => r.year !== '2026'), 'x2S', 'x2P');
        const x2_26 = calc(sub.filter(r => r.year === '2026'), 'x2S', 'x2P');
        const zPf = twoPropZ(pf.w, pf.n, pfRest.w, pfRest.n);
        const zT2 = twoPropZ(t2.w, t2.n, t2Rest.w, t2Rest.n);
        const zX2 = twoPropZ(x2.w, x2.n, x2Rest.w, x2Rest.n);
        console.log(`\n▶ ${name} (n=${sub.length}/${loMulti3Y.length} kỳ = ${round1((sub.length/loMulti3Y.length)*100)}% số ngày):`);
        console.log(`   - Lô Top 2 (4.4M):    Win=${t2.wr}% (LB ${t2.lb}%, p=${zT2.p}) | ROI=${t2.roi >= 0 ? '+' : ''}${t2.roi}% (vs còn lại ${t2Rest.roi}%) | 24-25: ${t2_24.roi}% | 2026: ${t2_26.roi}%`);
        console.log(`   - Lô 5AI Phẳng:       Win=${pf.wr}% (LB ${pf.lb}%, p=${zPf.p}) | ROI=${pf.roi >= 0 ? '+' : ''}${pf.roi}% (vs còn lại ${pfRest.roi}%) | 24-25: ${pf24.roi}% | 2026: ${pf26.roi}%`);
        console.log(`   - Lô 5AI Đa Tầng:     Win=${pw.wr}% (LB ${pw.lb}%) | ROI=${pw.roi >= 0 ? '+' : ''}${pw.roi}% (vs còn lại ${pwRest.roi}%)`);
        console.log(`   - Xiên 2 Top 2 (1M):  Win=${x2.wr}% (LB ${x2.lb}%, p=${zX2.p}) | ROI=${x2.roi >= 0 ? '+' : ''}${x2.roi}% (vs còn lại ${x2Rest.roi}%) | 24-25: ${x2_24.roi}% | 2026: ${x2_26.roi}%`);
    };

    reportLoGroup('NHÓM A · NGÀY XANH / TÍN HIỆU CAO (edgePts >= 2: Linear>=GOOD + Không 2 Lô rơi + >=4 phiếu AI)', r => r.edgePts >= 2);
    reportLoGroup('NHÓM A+ · NGÀY VÀNG ĐỈNH (Linear SUPER_GOOD + Không Lô rơi)', r => r.tier === 'SUPER_GOOD' && r.dropCount === 0);
    reportLoGroup('NHÓM B · NGÀY TRUNG TÍNH (edgePts = 1)', r => r.edgePts === 1);
    reportLoGroup('NHÓM C · NGÀY YẾU / CẢNH BÁO (edgePts <= 0: Linear Yếu hoặc 2 Lô rơi hoặc <=3 phiếu AI)', r => r.edgePts <= 0);
    reportLoGroup('NHÓM D · CẢNH BÁO ĐỎ (2 Lô rơi HOẶC <=3 phiếu AI)', r => r.dropCount === 2 || r.top2VotesSum <= 3);

    console.log('\n=== 3. KIỂM CHỨNG ĐỀ 2026 (332 KỲ): DYNAMIC GOVERNOR GỐC vs SIÊU DÀN 10S ===');
    const calcDe = (arr) => {
        const n = arr.length;
        let gS = 0, gP = 0, gH = 0, dS = 0, dP = 0, dH = 0, h15 = 0, h20 = 0;
        for (const r of arr) {
            gS += r.govStake; gP += r.govPay; if (r.govHit) gH++;
            dS += r.de10Stake; dP += r.de10Pay; if (r.hit10) dH++;
            if (r.hit15) h15++;
            if (r.hit20) h20++;
        }
        return {
            n,
            govHit: round1((gH / n) * 100), govRoi: round1(((gP - gS) / gS) * 100),
            de10Hit: round1((dH / n) * 100), de10Roi: round1(((dP - dS) / dS) * 100),
            hit15: round1((h15 / n) * 100), hit20: round1((h20 / n) * 100)
        };
    };
    const sk = deComp2026.filter(r => r.isSkill), nm = deComp2026.filter(r => !r.isSkill);
    const sSk = calcDe(sk), sNm = calcDe(nm);
    console.log(`  Governor SKILL  (n=${sSk.n}): GovGốc Hit=${sSk.govHit}% ROI=${sSk.govRoi}% | Đề10s Hit=${sSk.de10Hit}% ROI=${sSk.de10Roi}% | Đề15s Hit=${sSk.hit15}% | Đề20s Hit=${sSk.hit20}%`);
    console.log(`  Governor NORMAL (n=${sNm.n}): GovGốc Hit=${sNm.govHit}% ROI=${sNm.govRoi}% | Đề10s Hit=${sNm.de10Hit}% ROI=${sNm.de10Roi}% | Đề15s Hit=${sNm.hit15}% | Đề20s Hit=${sNm.hit20}%`);
    const zGov = twoPropZ(sk.filter(r => r.govHit).length, sk.length, nm.filter(r => r.govHit).length, nm.length);
    console.log(`  Chênh lệch Hit Rate Governor SKILL vs NORMAL: z=${zGov.z}, p=${zGov.p}`);
}

main().catch(err => { console.error(err); process.exit(1); });
