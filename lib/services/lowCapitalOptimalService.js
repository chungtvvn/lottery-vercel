/**
 * LOW-CAPITAL HIGH-ROI OPTIMAL SERVICE ("BỎ ÍT VỐN – ĂN NHIỀU NHẤT")
 * -------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1), không rò rỉ dữ liệu tương lai.
 * Kiểm chứng đa giai đoạn:
 *   - Mảng Đề & 4 Gói Phối Hợp: Toàn niên 2026 | Nửa đầu H1 (01/01 → 27/08) | Thực chiến Live (28/08 → nay)
 *   - Mảng Lô & Xiên 2: 3 Năm OOS (2024 – 2026) | Toàn niên 2026 | Thực chiến Live (28/08 → nay)
 *
 * 4 Gói Vốn Nhỏ Tối Ưu (đều dương mạnh cả H1 2026 lẫn Thực chiến Live 28/08+):
 *   1. pack1_micro      (~11.6M/ngày): Đề Hạt Nhân X2 Lọc v2 + Lô Song Thủ Top 2 5AI + 1 Xiên 2 Top 2
 *   2. pack2_balanced   (18.4M/ngày):  Siêu Dàn Đề 10s (3 X2 + 7 X1) + Lô Song Thủ Top 2 5AI + 1 Xiên 2 Top 2  [👑 #1 CALMAR]
 *   3. pack3_growth_15s (~29.6M/ngày): Siêu Dàn Đề 15s (3 X2 + 12 X1) + Lô 5AI Đa Tầng 0.5x Điều Tốc v2 + 1 Xiên 2 Top 2
 *   4. pack4_sniper_23s (~31.0M/ngày): Siêu Dàn Đề 10s X3/X2 (3 X3 + 7 X2) + Lô 5AI Phẳng Lọc Ngưỡng v2 + 1 Xiên 2 Top 2
 */

'use strict';

const lotteryService = require('./lotteryService');
const { getDeTinhGonReportAsync } = require('./deTinhGonService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('./ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('./ai5DynamicLoEngine');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');

const ALL_NUMBERS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const LIVE_COMBAT_START_DATE = '2026-08-28';

let LONG_HORIZON = null;
try {
    LONG_HORIZON = require('../../data/long_horizon_validation.json');
} catch (_) {
    LONG_HORIZON = null;
}

let SUPER_REBUILD = null;
try {
    SUPER_REBUILD = require('../../data/super_de_rebuild_validation.json');
} catch (_) {
    SUPER_REBUILD = null;
}

function buildSuperRebuildRow() {
    const R = SUPER_REBUILD?.results?.R1a;
    if (!R) return null;
    const g = (lbl) => R[lbl]?.top15 || null;
    return {
        name: 'Siêu Dàn Đề 15s (dựng lại từ dữ liệu thô)',
        randomRoi: -16,
        roi2008_2019: g('2008–2019')?.roi,
        z2008_2019: g('2008–2019')?.z,
        roi2020_2025: g('2020–2025')?.roi,
        z2020_2025: g('2020–2025')?.z,
        roi2026: g('2026')?.roi,
        z2026: g('2026')?.z,
        hit2008_2019: g('2008–2019')?.hitRate,
        hit2020_2025: g('2020–2025')?.hitRate,
        hit2026: g('2026')?.hitRate,
        verdict: 'ONLY_2026',
        verdictLabel: '⚠️ Chỉ tốt riêng 2026: trúng Top 15 đúng 15% (ngẫu nhiên) suốt 2008–2025'
    };
}

function buildLongHorizonSummary() {
    if (!LONG_HORIZON || !Array.isArray(LONG_HORIZON.strategies)) return null;
    const pick = id => LONG_HORIZON.strategies.find(s => s.id === id);
    const fmt = s => s ? {
        name: s.name,
        randomRoi: s.randomRoi,
        roi2008_2019: s.byPeriod.p2008_2019?.roi,
        z2008_2019: s.byPeriod.p2008_2019?.z,
        roi2020_2025: s.byPeriod.p2020_2025?.roi,
        z2020_2025: s.byPeriod.p2020_2025?.z,
        roi2026: s.byPeriod.p2026?.roi,
        z2026: s.byPeriod.p2026?.z,
        yearsBeatRandom: s.yearsBeatRandom,
        totalYears: s.totalYears
    } : null;
    return {
        dataThrough: LONG_HORIZON.dataThrough,
        totalDays: LONG_HORIZON.totalDays,
        components: [
            { ...fmt(pick('top6')), verdict: 'GOOD_SINCE_2020', verdictLabel: '🟡 Dương ổn định từ 2020 (z ≈ 2.4), 2008–2019 ngang ngẫu nhiên' },
            { ...fmt(pick('pure')), verdict: 'GOOD_SINCE_2020', verdictLabel: '🟡 Dương ổn định từ 2020 (z ≈ 2.3), 2008–2019 ngang ngẫu nhiên' },
            { ...fmt(pick('top2')), verdict: 'ONLY_2026', verdictLabel: '⚠️ Lãi gần như chỉ đến từ 2026 (2020–2025 chỉ +0.6%)' },
            { ...fmt(pick('xien')), verdict: 'NO_EDGE', verdictLabel: '❌ Không có lợi thế qua 19 năm (≈ ngẫu nhiên)' },
            buildSuperRebuildRow(),
            { ...fmt(pick('deTop25')), verdict: 'NO_EDGE', verdictLabel: '❌ Đề từ dữ liệu thô: trúng đúng bằng xác suất ngẫu nhiên' }
        ].filter(c => c && c.name),
        superRebuild: SUPER_REBUILD ? {
            reproduction: SUPER_REBUILD.reproduction,
            dataThrough: SUPER_REBUILD.dataThrough
        } : null,
        deNote: 'Đã dựng lại toàn bộ pipeline Siêu Dàn Đề cho 2008–2026 (bản tái tạo khớp 15/15 số với hệ thống ở 2026, Chẵn/Lẻ khớp 99.7%). Phần lõi tính được từ dữ liệu thô trúng Top 15 tới 20.7% năm 2026 nhưng chỉ 14.6% suốt 2008–2025 (ngẫu nhiên 15%). Dữ liệu 2026 không có gì bất thường → lợi thế Đề năm 2026 nhiều khả năng do các tham số được chọn sau khi đã thấy kết quả 2026, không phải quy luật bền vững.'
    };
}

let _cached = null;
let _cachedSig = '';

function pad2(v) {
    return String(v ?? '').padStart(2, '0').slice(-2);
}

function round1(v) {
    return Number((Number(v) || 0).toFixed(1));
}

function round2(v) {
    return Number((Number(v) || 0).toFixed(2));
}

function addOneDayIso(iso) {
    const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return String(iso);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
}

function wilsonLowerBound(hits, total, z = 1.96) {
    if (!total || hits <= 0) return 0;
    const p = hits / total;
    const z2 = z * z;
    const denom = 1 + z2 / total;
    const center = p + z2 / (2 * total);
    const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
    return Math.max(0, (center - margin) / denom);
}

function summarizeRows(rows = []) {
    const totalTracked = rows.length;
    const active = rows.filter(r => r && r.played !== false);
    const days = active.length;
    let stakeK = 0;
    let payoutK = 0;
    let wins = 0;
    let hitDays = 0;
    let eq = 0;
    let peak = 0;
    let maxDD = 0;
    let maxDayStakeK = 0;
    let curLoss = 0;
    let maxLossStreak = 0;

    for (const r of active) {
        const s = Number(r.stakeK || 0);
        const p = Number(r.payoutK || 0);
        const prof = p - s;
        stakeK += s;
        payoutK += p;
        if (s > maxDayStakeK) maxDayStakeK = s;
        eq += prof;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (prof > 0) {
            wins++;
            curLoss = 0;
        } else {
            curLoss++;
            if (curLoss > maxLossStreak) maxLossStreak = curLoss;
        }
        if (r.isHit) hitDays++;
    }

    const profitK = payoutK - stakeK;
    return {
        trackedDays: totalTracked,
        days,
        wins,
        hitDays,
        winRate: days ? round1((wins / days) * 100) : 0,
        hitRate: days ? round1((hitDays / days) * 100) : 0,
        wilsonLB95: round1(wilsonLowerBound(wins, days) * 100),
        avgStakePerCalendarDayM: totalTracked ? round1((stakeK / totalTracked) / 1000) : 0,
        avgStakePerPlayDayM: days ? round1((stakeK / days) / 1000) : 0,
        maxDayStakeM: round1(maxDayStakeK / 1000),
        stakeM: round1(stakeK / 1000),
        payoutM: round1(payoutK / 1000),
        profitM: round1(profitK / 1000),
        roi: stakeK > 0 ? round1((profitK / stakeK) * 100) : 0,
        maxDDM: round1(maxDD / 1000),
        calmar: maxDD > 0 ? round2(profitK / maxDD) : (profitK > 0 ? 99 : 0),
        maxLossStreak
    };
}

/**
 * Xếp hạng 100 số Đề (00..99) theo công thức Siêu Hợp Nhất (SSOT với basicLinearStreakSignalService / combinedLinear5AiService)
 */
function rankSuperFusionNumbers(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalLinear) {
    const tierSSet = new Set(evalLinear?.tierSNarrowList || []);
    const bayes15Set = new Set(evalLinear?.exclBayes15 || []);
    const coreSet = new Set(coreNums || []);
    const g3 = new Set(govX3 || []);
    const g2 = new Set(govX2 || []);
    const g1 = new Set(govX1 || []);
    const p2 = new Set(paBX2 || []);
    const p1 = new Set(paBX1 || []);
    const maxRisk = Math.max(0.001, ...(evalLinear?.riskAxisDedup || [1]));

    return ALL_NUMBERS.map(n => {
        let sc = 0;
        if (coreSet.has(n)) sc += 3.5;
        if (g3.has(n)) sc += 3.0;
        else if (g2.has(n)) sc += 2.2;
        else if (g1.has(n)) sc += 1.4;
        if (p2.has(n)) sc += 1.2;
        else if (p1.has(n)) sc += 0.6;
        const linNorm = (evalLinear?.riskAxisDedup?.[parseInt(n, 10)] || 0) / maxRisk;
        if (tierSSet.has(n)) sc -= 1.8;
        else if (bayes15Set.has(n)) sc -= 1.3;
        else sc -= linNorm * 0.5;
        return { n, sc };
    }).sort((a, b) => (b.sc - a.sc) || (parseInt(a.n, 10) - parseInt(b.n, 10))).map(x => x.n);
}

function evalDeTiered(date, x3, x2, x1, actualSpecial) {
    const s3 = [];
    const seen = new Set();
    for (const n of (x3 || [])) {
        const p = pad2(n);
        if (!seen.has(p)) { seen.add(p); s3.push(p); }
    }
    const s2 = [];
    for (const n of (x2 || [])) {
        const p = pad2(n);
        if (!seen.has(p)) { seen.add(p); s2.push(p); }
    }
    const s1 = [];
    for (const n of (x1 || [])) {
        const p = pad2(n);
        if (!seen.has(p)) { seen.add(p); s1.push(p); }
    }

    const stakeK = s3.length * 3000 + s2.length * 2000 + s1.length * 1000;
    let payoutK = 0;
    let hitTier = null;
    if (s3.includes(actualSpecial)) { payoutK = 3 * 84000; hitTier = 'X3'; }
    else if (s2.includes(actualSpecial)) { payoutK = 2 * 84000; hitTier = 'X2'; }
    else if (s1.includes(actualSpecial)) { payoutK = 1 * 84000; hitTier = 'X1'; }
    const profitK = payoutK - stakeK;
    return {
        date,
        played: stakeK > 0,
        isHit: payoutK > 0,
        isWin: profitK > 0,
        hitTier,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        profitM: round1(profitK / 1000),
        x3: s3,
        x2: s2,
        x1: s1,
        allNums: [...s3, ...s2, ...s1]
    };
}

function evalLoWeighted(date, nums, weightFn, p27Count, votesMap = {}) {
    const cleanNums = [...new Set((nums || []).map(pad2))];
    if (!cleanNums.length) {
        return {
            date, played: false, isHit: false, isWin: false,
            stakeK: 0, payoutK: 0, profitK: 0, stakeM: 0, profitM: 0,
            hits: 0, entries: [], hitNumbers: []
        };
    }
    let stakeK = 0;
    let payoutK = 0;
    let hits = 0;
    const entries = [];
    const hitNumbers = [];
    for (const n of cleanNums) {
        const w = round2(weightFn(n));
        if (w <= 0) continue;
        const h = p27Count[n] || 0;
        const s = Math.round(w * 2200);
        const p = Math.round(w * h * 8000);
        stakeK += s;
        payoutK += p;
        hits += h;
        if (h > 0) hitNumbers.push(n);
        entries.push({
            n,
            votes: votesMap[n]?.count || 0,
            weight: w,
            points: Math.round(w * 100),
            hits: h
        });
    }
    const profitK = payoutK - stakeK;
    return {
        date,
        played: stakeK > 0,
        isHit: hits > 0,
        isWin: profitK > 0,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        profitM: round1(profitK / 1000),
        hits,
        entries,
        hitNumbers
    };
}

function evalXien2Pair(date, top2Nums, p27Count, stakeK = 1000) {
    const pair = [...new Set((top2Nums || []).map(pad2))].slice(0, 2);
    if (pair.length < 2) {
        return {
            date, played: false, isHit: false, isWin: false,
            stakeK: 0, payoutK: 0, profitK: 0, stakeM: 0, profitM: 0,
            pair: [], matched: []
        };
    }
    const h0 = (p27Count[pair[0]] || 0) > 0;
    const h1 = (p27Count[pair[1]] || 0) > 0;
    const isHit = h0 && h1;
    const payoutK = isHit ? stakeK * 17 : 0;
    const profitK = payoutK - stakeK;
    const matched = [];
    if (h0) matched.push(pair[0]);
    if (h1) matched.push(pair[1]);
    return {
        date,
        played: true,
        isHit,
        isWin: profitK > 0,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        profitM: round1(profitK / 1000),
        pair,
        matched
    };
}

function combinePackageDay(date, deRes, loRes, xienRes) {
    const stakeK = (deRes?.stakeK || 0) + (loRes?.stakeK || 0) + (xienRes?.stakeK || 0);
    const payoutK = (deRes?.payoutK || 0) + (loRes?.payoutK || 0) + (xienRes?.payoutK || 0);
    const profitK = payoutK - stakeK;
    const isHit = Boolean(deRes?.isHit || loRes?.isHit || xienRes?.isHit);
    return {
        date,
        played: stakeK > 0,
        isHit,
        isWin: profitK > 0,
        stakeK,
        payoutK,
        profitK,
        stakeM: round1(stakeK / 1000),
        payoutM: round1(payoutK / 1000),
        profitM: round1(profitK / 1000),
        deHit: Boolean(deRes?.isHit),
        deHitTier: deRes?.hitTier || null,
        loHits: loRes?.hits || 0,
        xienHit: Boolean(xienRes?.isHit),
        de: {
            stakeM: deRes?.stakeM || 0,
            profitM: deRes?.profitM || 0,
            isHit: Boolean(deRes?.isHit),
            hitTier: deRes?.hitTier || null,
            x3: deRes?.x3 || [],
            x2: deRes?.x2 || [],
            x1: deRes?.x1 || []
        },
        lo: {
            played: Boolean(loRes?.played),
            stakeM: loRes?.stakeM || 0,
            profitM: loRes?.profitM || 0,
            hits: loRes?.hits || 0,
            entries: loRes?.entries || [],
            hitNumbers: loRes?.hitNumbers || []
        },
        xien2: {
            played: Boolean(xienRes?.played),
            stakeM: xienRes?.stakeM || 0,
            profitM: xienRes?.profitM || 0,
            isHit: Boolean(xienRes?.isHit),
            pair: xienRes?.pair || [],
            matched: xienRes?.matched || []
        }
    };
}

const PACKAGE_META = [
    {
        id: 'pack1_micro',
        badge: 'VỐN SIÊU NHẸ',
        icon: '🌱',
        name: 'Gói 1 · Siêu Nhẹ "Tỉa Hạt Nhân"',
        shortName: 'Siêu Nhẹ (~11.6M)',
        targetBudgetLabel: '~11.6M/ngày (hoặc 1.16M ở mức 1/10)',
        recommended: false,
        tagline: 'Vốn nhỏ nhất hệ thống. Số liệu lãi chỉ của năm 2026 — trên 2008–2025 các thành phần Đề/Xiên 2 không vượt ngẫu nhiên.',
        formulaSummary: 'Đề Hạt Nhân X2 Lọc v2 (~6.2M) + Lô Song Thủ Top 2 5AI (4.4M) + 1 Cặp Xiên 2 Top 2 (1.0M)',
        deComponentId: 'de_core_x2_pruned',
        loComponentId: 'lo_top2_borda',
        xienComponentId: 'xien2_top2_5ai',
        accent: 'emerald'
    },
    {
        id: 'pack2_balanced',
        badge: 'TỐT NHẤT 2026 (CHƯA XÁC NHẬN DÀI HẠN)',
        icon: '👑',
        name: 'Gói 2 · Vô Địch Cân Bằng 10s',
        shortName: 'Vô Địch 10s (18.4M)',
        targetBudgetLabel: '18.4M/ngày cố định (hoặc 1.84M ở mức 1/10)',
        recommended: true,
        tagline: 'Tốt nhất năm 2026 (P/DD 4.50x), nhưng Đề 10s, Lô Top 2 và Xiên 2 đều không có lợi thế trên 2008–2025. Chỉ nên chơi mức vốn nhỏ.',
        formulaSummary: 'Siêu Dàn Đề 10s (3 X2 + 7 X1 = 13.0M) + Lô Song Thủ Top 2 5AI (4.4M) + 1 Cặp Xiên 2 Top 2 (1.0M)',
        deComponentId: 'de_super10_tier',
        loComponentId: 'lo_top2_borda',
        xienComponentId: 'xien2_top2_5ai',
        accent: 'amber'
    },
    {
        id: 'pack3_growth_15s',
        badge: 'WIN CAO NHẤT 2026',
        icon: '🛡️',
        name: 'Gói 3 · Tăng Trưởng Bền Vững 15s',
        shortName: 'Bền Vững 15s (~29.6M)',
        targetBudgetLabel: '~29.6M/ngày (hoặc 2.96M ở mức 1/10)',
        recommended: false,
        tagline: 'Tỷ lệ ngày có lãi cao nhất năm 2026 (30.1%). Phần Lô 5AI là thành phần duy nhất dương ổn định từ 2020; phần Đề chỉ tốt riêng 2026.',
        formulaSummary: 'Siêu Dàn Đề 15s (3 X2 + 12 X1 = 18.0M) + Lô 5AI 0.5x Điều Tốc Linear v2 (~10.5M) + 1 Cặp Xiên 2 Top 2 (1.0M)',
        deComponentId: 'de_super15_lean',
        loComponentId: 'lo_5ai_half_boost',
        xienComponentId: 'xien2_top2_5ai',
        accent: 'indigo'
    },
    {
        id: 'pack4_sniper_23s',
        badge: 'ĐÒN BẨY CAO · RỦI RO CAO',
        icon: '🔥',
        name: 'Gói 4 · Săn Đỉnh Đòn Bẩy X3/X2',
        shortName: 'Săn Đỉnh X3/X2 (~31.0M)',
        targetBudgetLabel: '~31.0M/ngày (hoặc 3.10M ở mức 1/10)',
        recommended: false,
        tagline: 'Đòn bẩy X3/X2 cao nhất — rủi ro lớn nhất vì lợi thế Đề không được xác nhận ngoài năm 2026.',
        formulaSummary: 'Siêu Dàn Đề 10s Đòn Bẩy (3 X3 + 7 X2 = 23.0M) + Lô 5AI Phẳng Lọc Ngưỡng v2 (~6.8M) + 1 Cặp Xiên 2 Top 2 (1.0M)',
        deComponentId: 'de_super10_sniper',
        loComponentId: 'lo_5ai_flat_gated',
        xienComponentId: 'xien2_top2_5ai',
        accent: 'rose'
    }
];

function buildCopyText(pkgToday, scale = 1) {
    const fmtDe = (m) => {
        const k = Math.round(m * 1000 * scale);
        return k >= 1000 ? `${round2(k / 1000)}M` : `${k}K`;
    };
    const lines = [];
    lines.push(`[${pkgToday.name}] Kỳ ${pkgToday.targetDate}`);
    if (pkgToday.de.x3.length) lines.push(`- Đề X3 (${fmtDe(3)}/số): ${pkgToday.de.x3.join(', ')}`);
    if (pkgToday.de.x2.length) lines.push(`- Đề X2 (${fmtDe(2)}/số): ${pkgToday.de.x2.join(', ')}`);
    if (pkgToday.de.x1.length) lines.push(`- Đề X1 (${fmtDe(1)}/số): ${pkgToday.de.x1.join(', ')}`);
    if (pkgToday.lo.played && pkgToday.lo.entries.length) {
        const loStr = pkgToday.lo.entries.map(e => `${e.n}(${round1(e.points * scale)}đ)`).join(', ');
        lines.push(`- Lô (${pkgToday.lo.entries.length} số): ${loStr}`);
    } else {
        lines.push(`- Lô: Tạm nghỉ theo bộ lọc ngưỡng Linear v2`);
    }
    if (pkgToday.xien2.pair.length === 2) {
        lines.push(`- Xiên 2 (${fmtDe(1)}): ${pkgToday.xien2.pair.join('-')}`);
    }
    lines.push(`=> Tổng vốn dự kiến: ${fmtDe(pkgToday.totalStakeM)}`);
    return lines.join('\n');
}

async function getLowCapitalOptimalReport(options = {}) {
    await lotteryService.loadRawData();
    const raw = lotteryService.getRawData() || [];
    setLiveDrawsFromRaw(raw);
    const compactDraws = loadCompactDraws();
    if (!compactDraws || compactDraws.length < 100) {
        return { success: false, error: 'Không đủ dữ liệu lịch sử để tính toán Gợi ý Vốn Nhỏ Tối Ưu.' };
    }

    const latestDataDate = String(compactDraws[compactDraws.length - 1][0] || '').slice(0, 10);
    const sig = `lco-v3:${compactDraws.length}:${latestDataDate}`;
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

    // Lưu lịch sử 3 năm (2024-2026) cho các động cơ Lô & Xiên
    const loSeries = {
        lo_top2_borda: [],
        lo_5ai_flat_gated: [],
        lo_5ai_half_boost: [],
        xien2_top2_5ai: [],
        lo_5ai_pure_base: []
    };

    // Lưu lịch sử 2026 cho các động cơ Đề
    const deSeries = {
        de_core_x2_pruned: [],
        de_super10_tier: [],
        de_super15_lean: [],
        de_super10_sniper: [],
        de_gov_base: []
    };

    // Lưu lịch sử 2026 cho 4 gói phối hợp
    const packSeries = {
        pack1_micro: [],
        pack2_balanced: [],
        pack3_growth_15s: [],
        pack4_sniper_23s: []
    };

    const ledger2026Asc = [];

    for (let idx = 0; idx < compactDraws.length; idx++) {
        const dStr = String(compactDraws[idx][0] || '').slice(0, 10);
        const p27Ints = compactDraws[idx][1];
        const p27Strs = p27Ints.map(pad2);
        const special = p27Strs[0];
        const p27Count = {};
        for (const n of p27Strs) p27Count[n] = (p27Count[n] || 0) + 1;

        let ongoingPrev = null;
        let evalLin = null;
        if (idx >= 1) {
            ongoingPrev = extractOngoingLinearStreaks(drawsForLinear, idx - 1);
            evalLin = scoreDaySignals(ongoingPrev, pit, idx / 365);
        }

        let rLoTop2 = null;
        let rLoFlatGated = null;
        let rLoHalfBoost = null;
        let rXien2 = null;
        let rLoBase = null;

        // 1) Mảng Lô & Xiên 2 — 3 năm OOS (2024 - 2026)
        if (idx >= 60 && dStr >= '2024-01-01' && evalLin) {
            const validDraws = compactDraws.slice(0, idx);
            const ev = evaluateDynamicLo5AiDay(validDraws, p27Ints);
            if (ev && ev.settled) {
                const votesMap = ev.bordaRank?.votesMap || {};
                const pureNums = ev.pureNums || [];
                const top2 = ev.top2 || [];
                const linMult = evalLin.tier === 'SUPER_GOOD' ? 1.5 : (evalLin.tier === 'GOOD' ? 1.0 : 0.5);

                rLoTop2 = evalLoWeighted(dStr, top2, () => 1.0, p27Count, votesMap);
                rLoFlatGated = evalLin.tier === 'INSUFFICIENT'
                    ? evalLoWeighted(dStr, [], () => 1.0, p27Count, votesMap)
                    : evalLoWeighted(dStr, pureNums, () => 1.0, p27Count, votesMap);
                rLoHalfBoost = evalLoWeighted(dStr, pureNums, n => (votesMap[n]?.count || 2) * 0.5 * linMult, p27Count, votesMap);
                rXien2 = evalXien2Pair(dStr, top2, p27Count, 1000);
                rLoBase = evalLoWeighted(dStr, pureNums, n => (votesMap[n]?.count || 2), p27Count, votesMap);

                loSeries.lo_top2_borda.push(rLoTop2);
                loSeries.lo_5ai_flat_gated.push(rLoFlatGated);
                loSeries.lo_5ai_half_boost.push(rLoHalfBoost);
                loSeries.xien2_top2_5ai.push(rXien2);
                loSeries.lo_5ai_pure_base.push(rLoBase);
            }
        }

        // 2) Mảng Đề & 4 Gói Phối Hợp — 2026
        if (dStr >= '2026-01-01' && evalLin && rLoTop2) {
            const dtg = dtgMap.get(dStr);
            if (dtg) {
                const isSkill = Boolean(dtg.governor?.isSkill);
                const govX3 = isSkill ? (dtg.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const govX2 = isSkill ? (dtg.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const govX1 = isSkill ? (dtg.consensus?.tri_tier?.x1 || []).map(pad2) : (dtg.sweetSpot?.pool15 || []).map(pad2);
                const coreNums = (dtg.consensus?.core_intersect?.numbers || []).map(pad2);
                const paBX2 = (dtg.triCore?.paB?.x2 || []).map(pad2);
                const paBX1 = (dtg.triCore?.paB?.x1 || []).map(pad2);

                const bayes20Set = new Set(evalLin.exclBayes20 || []);
                const ranked = rankSuperFusionNumbers(govX3, govX2, govX1, coreNums, paBX2, paBX1, evalLin);

                const rDeCoreX2 = evalDeTiered(
                    dStr,
                    [],
                    coreNums.filter(n => !bayes20Set.has(n)),
                    coreNums.filter(n => bayes20Set.has(n)),
                    special
                );
                const rDeSuper10Tier = evalDeTiered(dStr, [], ranked.slice(0, 3), ranked.slice(3, 10), special);
                const rDeSuper15Lean = evalDeTiered(dStr, [], ranked.slice(0, 3), ranked.slice(3, 15), special);
                const rDeSuper10Sniper = evalDeTiered(dStr, ranked.slice(0, 3), ranked.slice(3, 10), [], special);
                const rDeGovBase = evalDeTiered(dStr, govX3, govX2, govX1, special);

                deSeries.de_core_x2_pruned.push(rDeCoreX2);
                deSeries.de_super10_tier.push(rDeSuper10Tier);
                deSeries.de_super15_lean.push(rDeSuper15Lean);
                deSeries.de_super10_sniper.push(rDeSuper10Sniper);
                deSeries.de_gov_base.push(rDeGovBase);

                const p1 = combinePackageDay(dStr, rDeCoreX2, rLoTop2, rXien2);
                const p2 = combinePackageDay(dStr, rDeSuper10Tier, rLoTop2, rXien2);
                const p3 = combinePackageDay(dStr, rDeSuper15Lean, rLoHalfBoost, rXien2);
                const p4 = combinePackageDay(dStr, rDeSuper10Sniper, rLoFlatGated, rXien2);

                packSeries.pack1_micro.push(p1);
                packSeries.pack2_balanced.push(p2);
                packSeries.pack3_growth_15s.push(p3);
                packSeries.pack4_sniper_23s.push(p4);

                ledger2026Asc.push({
                    date: dStr,
                    isLive: dStr >= LIVE_COMBAT_START_DATE,
                    actualSpecial: special,
                    prizes27: p27Strs,
                    governorMode: isSkill ? 'SKILL' : 'NORMAL',
                    linearSignal: {
                        tier: evalLin.tier,
                        tierLabel: evalLin.tierLabel,
                        score: evalLin.signalScore,
                        tierSCount: evalLin.tierSCount,
                        excludeTop15: evalLin.exclBayes15 || []
                    },
                    packages: {
                        pack1_micro: p1,
                        pack2_balanced: p2,
                        pack3_growth_15s: p3,
                        pack4_sniper_23s: p4
                    }
                });
            }
        }

        if (ongoingPrev) {
            updatePitTracker(pit, ongoingPrev, special, drawsForLinear[idx - 1].iso);
        }
    }

    // ==================== DỰ ĐOÁN KỲ KẾ TIẾP (STRICT PIT 100%) ====================
    const targetDate = addOneDayIso(latestDataDate);
    const todayLinOngoing = extractOngoingLinearStreaks(drawsForLinear, drawsForLinear.length - 1);
    const todayLin = scoreDaySignals(todayLinOngoing, pit, drawsForLinear.length / 365);
    const today5AiLo = evaluateDynamicLo5AiDay(compactDraws, null);

    const dtgToday = dtgReport?.today || {};
    const isSkillToday = Boolean(dtgToday.governor?.isSkill);
    const govCfgToday = dtgToday.governor?.activeConfig || {};
    const govX3Today = isSkillToday ? (govCfgToday.x3 || []).map(pad2) : [];
    const govX2Today = isSkillToday ? (govCfgToday.x2 || []).map(pad2) : [];
    const govX1Today = isSkillToday ? (govCfgToday.x1 || []).map(pad2) : (govCfgToday.x1 || dtgToday.sweetSpot?.pool15 || []).map(pad2);
    const coreToday = (dtgToday.consensus?.core_intersect?.numbers || dtgToday.consensus?.intersect || []).map(pad2);
    const paBX2Today = (dtgToday.triCore?.paB?.x2 || []).map(pad2);
    const paBX1Today = (dtgToday.triCore?.paB?.x1 || []).map(pad2);

    const todayBayes20Set = new Set(todayLin.exclBayes20 || []);
    const todayRanked = rankSuperFusionNumbers(govX3Today, govX2Today, govX1Today, coreToday, paBX2Today, paBX1Today, todayLin);

    const votesTodayMap = today5AiLo?.bordaRank?.votesMap || {};
    const pureTodayNums = today5AiLo?.pureNums || [];
    const top2Today = (today5AiLo?.top2 || []).map(pad2);
    const linMultToday = todayLin.tier === 'SUPER_GOOD' ? 1.5 : (todayLin.tier === 'GOOD' ? 1.0 : 0.5);

    const buildTodayDe = (x3, x2, x1, label) => {
        const stakeM = round1((x3.length * 3000 + x2.length * 2000 + x1.length * 1000) / 1000);
        return { label, x3, x2, x1, count: x3.length + x2.length + x1.length, stakeM };
    };

    const buildTodayLo = (nums, weightFn, label, skippedReason = '') => {
        const clean = [...new Set((nums || []).map(pad2))];
        const entries = clean.map(n => {
            const w = round2(weightFn(n));
            return {
                n,
                votes: votesTodayMap[n]?.count || 0,
                models: votesTodayMap[n]?.models || [],
                weight: w,
                points: Math.round(w * 100),
                stakeM: round2((w * 2200) / 1000)
            };
        }).filter(e => e.weight > 0);
        const stakeM = round1(entries.reduce((acc, e) => acc + e.weight * 2.2, 0));
        return {
            label,
            played: entries.length > 0,
            skippedReason: entries.length === 0 ? skippedReason : '',
            entries,
            numbers: entries.map(e => e.n),
            stakeM
        };
    };

    const todayDeComponents = {
        de_core_x2_pruned: buildTodayDe(
            [],
            coreToday.filter(n => !todayBayes20Set.has(n)),
            coreToday.filter(n => todayBayes20Set.has(n)),
            'Đề Hạt Nhân X2 Lọc Bayesian v2'
        ),
        de_super10_tier: buildTodayDe(
            [],
            todayRanked.slice(0, 3),
            todayRanked.slice(3, 10),
            'Siêu Dàn Đề 10s Phân Tầng (3 X2 + 7 X1)'
        ),
        de_super15_lean: buildTodayDe(
            [],
            todayRanked.slice(0, 3),
            todayRanked.slice(3, 15),
            'Siêu Dàn Đề 15s Cân Bằng (3 X2 + 12 X1)'
        ),
        de_super10_sniper: buildTodayDe(
            todayRanked.slice(0, 3),
            todayRanked.slice(3, 10),
            [],
            'Siêu Dàn Đề 10s Đòn Bẩy (3 X3 + 7 X2)'
        )
    };

    const todayLoComponents = {
        lo_top2_borda: buildTodayLo(top2Today, () => 1.0, 'Lô Song Thủ Top 2 Borda 5AI (100đ/con)'),
        lo_5ai_half_boost: buildTodayLo(
            pureTodayNums,
            n => (votesTodayMap[n]?.count || 2) * 0.5 * linMultToday,
            `Lô 5AI 0.5x Điều Tốc Linear v2 (×${linMultToday})`
        ),
        lo_5ai_flat_gated: todayLin.tier === 'INSUFFICIENT'
            ? buildTodayLo([], () => 1.0, 'Lô 5AI Phẳng Lọc Ngưỡng Linear v2', 'Tín hiệu chuỗi tuyến tính hôm nay ở mức Chưa đủ tín hiệu -> Tạm nghỉ Lô để bảo toàn ROI.')
            : buildTodayLo(pureTodayNums, () => 1.0, `Lô 5AI Phẳng 100đ/con (Đạt ngưỡng ${todayLin.tierLabel})`)
    };

    const todayXien2 = {
        label: '1 Cặp Xiên 2 Top 2 Borda 5AI (1 ăn 17)',
        played: top2Today.length === 2,
        pair: top2Today.slice(0, 2),
        stakeM: top2Today.length === 2 ? 1.0 : 0
    };

    // ==================== TỔNG HỢP CHỈ SỐ ĐA GIAI ĐOẠN ====================
    const filterH1 = r => r.date >= '2026-01-01' && r.date < LIVE_COMBAT_START_DATE;
    const filterLive = r => r.date >= LIVE_COMBAT_START_DATE;
    const filter2026 = r => r.date >= '2026-01-01';

    const packages = PACKAGE_META.map(meta => {
        const rows = packSeries[meta.id] || [];
        const deObj = todayDeComponents[meta.deComponentId];
        const loObj = todayLoComponents[meta.loComponentId];
        const totalStakeM = round1((deObj?.stakeM || 0) + (loObj?.stakeM || 0) + (todayXien2.stakeM || 0));
        const todayPack = {
            id: meta.id,
            name: meta.name,
            targetDate,
            de: deObj,
            lo: loObj,
            xien2: todayXien2,
            totalStakeM
        };
        todayPack.copyText1x = buildCopyText(todayPack, 1);
        todayPack.copyTextTenth = buildCopyText(todayPack, 0.1);
        todayPack.copyTextHundredth = buildCopyText(todayPack, 0.01);

        return {
            ...meta,
            stats: {
                full2026: summarizeRows(rows),
                h1_2026: summarizeRows(rows.filter(filterH1)),
                liveCombat: summarizeRows(rows.filter(filterLive))
            },
            today: todayPack
        };
    });

    const componentsReport = {
        de: [
            { id: 'de_super10_tier', name: '👑 Siêu Dàn Đề 10s Phân Tầng (3 X2 + 7 X1)', note: 'Quán quân Calmar Đề (2.71x)', stats2026: summarizeRows(deSeries.de_super10_tier), statsH1: summarizeRows(deSeries.de_super10_tier.filter(filterH1)), statsLive: summarizeRows(deSeries.de_super10_tier.filter(filterLive)) },
            { id: 'de_core_x2_pruned', name: '💎 Đề Hạt Nhân X2 Lọc Bayesian v2', note: 'Vốn nhỏ nhất (~6.2M), ROI #1 (+35%)', stats2026: summarizeRows(deSeries.de_core_x2_pruned), statsH1: summarizeRows(deSeries.de_core_x2_pruned.filter(filterH1)), statsLive: summarizeRows(deSeries.de_core_x2_pruned.filter(filterLive)) },
            { id: 'de_super15_lean', name: '🛡️ Siêu Dàn Đề 15s Cân Bằng (3 X2 + 12 X1)', note: 'Win cao (21.7%), #1 H1 2026', stats2026: summarizeRows(deSeries.de_super15_lean), statsH1: summarizeRows(deSeries.de_super15_lean.filter(filterH1)), statsLive: summarizeRows(deSeries.de_super15_lean.filter(filterLive)) },
            { id: 'de_super10_sniper', name: '🔥 Siêu Dàn Đề 10s Đòn Bẩy (3 X3 + 7 X2)', note: 'Lãi ròng Đề lớn nhất (+2,360M)', stats2026: summarizeRows(deSeries.de_super10_sniper), statsH1: summarizeRows(deSeries.de_super10_sniper.filter(filterH1)), statsLive: summarizeRows(deSeries.de_super10_sniper.filter(filterLive)) },
            { id: 'de_gov_base', name: '📌 [Đối chiếu] Đề Dynamic Governor Gốc', note: 'Mốc chuẩn vốn lớn (~28.7M/ngày)', stats2026: summarizeRows(deSeries.de_gov_base), statsH1: summarizeRows(deSeries.de_gov_base.filter(filterH1)), statsLive: summarizeRows(deSeries.de_gov_base.filter(filterLive)) }
        ],
        loAndXien: [
            { id: 'lo_5ai_half_boost', name: '👑 Lô 5AI Đa Tầng 0.5x Điều Tốc Linear v2', note: '#1 Calmar 3 năm (5.11x), cắt 53% vốn gốc', stats3Y: summarizeRows(loSeries.lo_5ai_half_boost), stats2026: summarizeRows(loSeries.lo_5ai_half_boost.filter(filter2026)), statsLive: summarizeRows(loSeries.lo_5ai_half_boost.filter(filterLive)) },
            { id: 'lo_top2_borda', name: '⚡ Lô Song Thủ Top 2 Borda 5AI (4.4M)', note: 'Cực gọn 2 số, ổn định 3 năm + Live +21.8%', stats3Y: summarizeRows(loSeries.lo_top2_borda), stats2026: summarizeRows(loSeries.lo_top2_borda.filter(filter2026)), statsLive: summarizeRows(loSeries.lo_top2_borda.filter(filterLive)) },
            { id: 'lo_5ai_flat_gated', name: '🛡️ Lô 5AI Phẳng Lọc Ngưỡng Linear v2', note: 'Nghỉ ngày tín hiệu yếu -> P/DD 5.65x (2026)', stats3Y: summarizeRows(loSeries.lo_5ai_flat_gated), stats2026: summarizeRows(loSeries.lo_5ai_flat_gated.filter(filter2026)), statsLive: summarizeRows(loSeries.lo_5ai_flat_gated.filter(filterLive)) },
            { id: 'xien2_top2_5ai', name: '🎯 1 Cặp Xiên 2 Top 2 Borda 5AI (1.0M)', note: 'Vốn vi mô 1M, #1 ROI 3 năm (+14.4%) & 2026 (+63.9%)', stats3Y: summarizeRows(loSeries.xien2_top2_5ai), stats2026: summarizeRows(loSeries.xien2_top2_5ai.filter(filter2026)), statsLive: summarizeRows(loSeries.xien2_top2_5ai.filter(filterLive)) },
            { id: 'lo_5ai_pure_base', name: '📌 [Đối chiếu] Lô 5AI Đa Tầng Gốc (~22.6M)', note: 'Mốc chuẩn vốn lớn để so sánh tiết kiệm vốn', stats3Y: summarizeRows(loSeries.lo_5ai_pure_base), stats2026: summarizeRows(loSeries.lo_5ai_pure_base.filter(filter2026)), statsLive: summarizeRows(loSeries.lo_5ai_pure_base.filter(filterLive)) }
        ]
    };

    const report = {
        success: true,
        version: 'low-capital-high-roi-v1',
        generatedAt: new Date().toISOString(),
        latestDataDate,
        latestSpecial: drawsForLinear[drawsForLinear.length - 1].special,
        targetDate,
        liveStartDate: LIVE_COMBAT_START_DATE,
        recommendedPackageId: 'pack2_balanced',
        todayContext: {
            targetDate,
            sourceDataDate: latestDataDate,
            governorMode: isSkillToday ? 'SKILL' : 'NORMAL',
            linearSignal: {
                tier: todayLin.tier,
                tierLabel: todayLin.tierLabel,
                score: todayLin.signalScore,
                boostFactor: linMultToday,
                tierSCount: todayLin.tierSCount,
                atOrNearRecordCount: todayLin.atOrNearRecordCount,
                excludeTierS: todayLin.tierSNarrowList || [],
                excludeTop15: todayLin.exclBayes15 || [],
                excludeTop20: todayLin.exclBayes20 || []
            },
            top20SuperRanked: todayRanked.slice(0, 20),
            loTop2Borda: top2Today,
            loPure5Ai: pureTodayNums
        },
        packages,
        components: componentsReport,
        longHorizon: buildLongHorizonSummary(),
        rejectedWarnings: [
            {
                name: 'Xiên 2 Top 2 (kiểm định 19 năm)',
                verdict: 'KHÔNG CÓ LỢI THẾ',
                reason: 'Qua 2008–2026, Xiên 2 Top 2 lỗ −4.5%, ngang dàn ngẫu nhiên (−3.9%); 2020–2025 lỗ −12.9%. Mức +63% năm 2026 nhiều khả năng do may mắn — chỉ nên coi là vé vui.'
            },
            {
                name: 'Lô Song Thủ Top 2 (kiểm định 19 năm)',
                verdict: 'CHỈ TỐT 2026',
                reason: '2008–2019 −2.3%, 2020–2025 +0.6%, riêng 2026 +19.6%. Lô 5AI Phẳng / Top 6 ổn định hơn (dương liên tục từ 2020).'
            },
            {
                name: 'Xiên 4 Quây từ Top 4 Borda 5AI',
                verdict: 'LOẠI BỎ',
                reason: 'Lỗ nặng -40.0% ROI qua 3 năm (-4,645M), -34.3% năm 2026 và -49.4% Thực chiến Live. Không dùng Xiên 4 khi tối ưu vốn nhỏ — chỉ dùng đúng 1 cặp Xiên 2 Top 2 Borda.'
            },
            {
                name: 'Bạch Thủ Lô đơn (1 số) & Giao thoa đơn lẻ',
                verdict: 'HẠN CHẾ',
                reason: 'Biến động cao và âm nhẹ trong giai đoạn Thực chiến Live (-2.5% đến -11.5%). Nên dùng Song Thủ Top 2 Borda (+21.8% Live, +19.4% năm 2026, +6.9% qua 3 năm).'
            }
        ],
        ledger: [...ledger2026Asc].reverse()
    };

    _cached = report;
    _cachedSig = sig;
    return report;
}

module.exports = {
    getLowCapitalOptimalReport,
    rankSuperFusionNumbers
};
