/**
 * UNIVERSAL ĐỀ A / A' / B (≤50s) / C (≥50s) SERVICE — TOÀN BỘ CÁC DẠNG ĐỀ TRONG HỆ THỐNG
 * --------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) · Duy nhất tỷ lệ 1 ăn 84 · Tự chọn ngưỡng nghỉ > 75 hoặc ≥ 84 con.
 *
 * Quy tắc 4 phương án thống nhất toàn hệ thống:
 *   - A   (Gốc):   Bet_A, Excl_A = [00..99] \ Bet_A
 *   - A'  (Đảo):   Bet_A' = Excl_A, Excl_A' = Bet_A
 *   - B (≤50s):    CHỈ đảo những ngày A có K_A >= 50 sang thành loại (K_B <= 50), còn K_A < 50 giữ nguyên
 *   - C (≥50s):    Ngược lại hoàn toàn của B (Bet_C = Excl_B, luôn K_C >= 50)
 *
 * Phủ toàn bộ 8 nhóm Đề ngoài /head-tail-chains (tổng 81+ dạng × 4 PA = 324+ chế độ):
 *   1. SMOOTH_3AXIS   (20Y 2007–2026): 10 chế độ /smooth-de-184 + 3 chế độ mới 80/80 HV (Bot97s/92s/90s)
 *   2. AI5_LINEAR_20Y (20Y 2007–2026): 5-AI Ensemble (Top 25/50/80) + Linear PIT (Bayes20, Keep50/64/70)
 *   3. DAY_EDGE_COMB  (2025–2026):     DayEdge Modern AI (Super15/Super10) + Combined Linear+5AI (4 dạng)
 *   4. DE_FUSION      (2026):          6 chiến lược gốc + 6 chiến lược lọc Anti-Parity (/de-fusion)
 *   5. DE_TINH_GON    (2026):          TriCore gốc/lọc, SweetSpot, Consensus (/de-tinh-gon)
 *   6. DAILY_ADVISOR  (2026):          Toàn bộ Advisor Core, Research Ensemble & Best Methods (/daily-advisor)
 *   7. DE_PARITY      (2026):          6 mô hình Chẵn/Lẻ × 3 dạng (Đầu 50s, Đít 50s, Cặp 25s)
 *   8. PROB_SCORE     (Strict-PIT):    Điểm Xác Suất Score v2 (Top 30 / Top 40 / Top 50)
 */

'use strict';

const lotteryService = require('./lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');
const ai5 = require('./ai5EnsembleDeService');
const { SMOOTH_MODES } = require('./smoothDe184Service');
const { getDeFusionReportAsync, loadAdvisorDataSync } = require('./deFusionService');
const { getDeTinhGonReportAsync } = require('./deTinhGonService');
const { getCombinedLinear5AiReport } = require('./combinedLinear5AiService');
const { getDayEdgeModernAiReport } = require('./dayEdgeModernAiService');
const { buildBestMethodsReport } = require('./bestMethodsService');
const { loadJsonWithSupabaseFallback } = require('../data-access');

const PAYOUT_84 = 84;
const ALL_100 = Object.freeze(Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0')));
const CAP_OPTIONS = Object.freeze([
    { key: '75', maxCap: 75, maxExcl: 76, label: 'Nghỉ khi > 75 con' },
    { key: '83', maxCap: 83, maxExcl: 84, label: 'Nghỉ khi ≥ 84 con' }
]);

const VARIANT_META = Object.freeze([
    { code: 'A',     suffix: '',      short: 'A · Gốc',  badge: 'A · Gốc',  desc: 'Đánh trực tiếp dàn gốc A' },
    { code: 'A_INV', suffix: '_ainv', short: "A' · Đảo", badge: "A' · Đảo", desc: 'Đổi toàn bộ số loại trừ của A thành số đánh' },
    { code: 'B',     suffix: '_b',    short: 'B · ≤50s', badge: 'B · ≤50s', desc: 'Chỉ đảo ngày A có ≥50 số sang loại (thành ≤50s đánh), <50 giữ nguyên' },
    { code: 'C',     suffix: '_c',    short: 'C · ≥50s', badge: 'C · ≥50s', desc: 'Ngược lại hoàn toàn của B (luôn ≥50s đánh)' }
]);

const GROUP_CATALOG = Object.freeze([
    { id: 'SMOOTH_3AXIS',   label: '👑 Đề 3 Trục (20 Năm)',         horizon: '20Y (2007–2026)', route: '/smooth-de-184',      desc: '10 chế độ /smooth-de-184 + 3 dạng Bot97/92/90s kiểm định 80/80 hoán vị' },
    { id: 'AI5_LINEAR_20Y', label: '🤖 5-AI & Linear PIT (20 Năm)', horizon: '20Y (2007–2026)', route: '/ai-5',               desc: '5-AI Ensemble (Top 25/50/80s) & Linear Bayes20 / Keep50/64/70' },
    { id: 'DAY_EDGE_COMB',  label: '📡 Radar AI & Gộp 5AI',         horizon: '2026 (342k)',     route: '/day-edge',           desc: 'DayEdge Modern AI (Super15/10) & Combined Linear+5AI' },
    { id: 'DE_FUSION',      label: '🎯 Đề Fusion & Anti-Parity',    horizon: '2026 (342k)',     route: '/de-fusion',          desc: '6 chiến lược gốc & 6 chiến lược lọc Anti-Parity' },
    { id: 'DE_TINH_GON',    label: '💎 Đề Tinh Gọn',                horizon: '2026 (342k)',     route: '/de-tinh-gon',        desc: 'TriCore gốc/lọc, SweetSpot & Consensus' },
    { id: 'DAILY_ADVISOR',  label: '🏆 Tinh Hoa Advisor & Best',    horizon: '2026 (299–342k)', route: '/daily-advisor',      desc: 'Toàn bộ Advisor Core, Research Ensemble & Best Methods' },
    { id: 'DE_PARITY',      label: '⚖️ Đề Chẵn / Lẻ (Đầu–Đít–Cặp)', horizon: '2026 (299k)',     route: '/daily-advisor',      desc: '6 mô hình Chẵn/Lẻ × 3 dạng Đầu 50s · Đít 50s · Cặp 25s' },
    { id: 'PROB_SCORE',     label: '📊 Điểm Xác Suất (Score v2)',   horizon: 'Strict-PIT',      route: '/probability-score',  desc: 'Điểm Xác Suất Score v2 (Top 30s)' }
]);

const _groupCache = new Map();

function pad2(v) { return String(v ?? 0).trim().slice(-2).padStart(2, '0'); }
function round1(x) { return Math.round((Number(x) || 0) * 10) / 10; }
function round2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
function round3(x) { return Math.round((Number(x) || 0) * 1000) / 1000; }

function addOneDayIso(iso) {
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function uniqNums(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    for (const x of arr) {
        const v = (x && typeof x === 'object') ? (x.number ?? x.num ?? x.value) : x;
        const n = parseInt(String(v ?? '').trim().slice(-2), 10);
        if (Number.isInteger(n) && n >= 0 && n < 100) seen.add(pad2(n));
    }
    return [...seen].sort();
}

function complementNums(arr) {
    const s = new Set(arr);
    return ALL_100.filter(n => !s.has(n));
}

function headParityNums(predHead) {
    const isEven = predHead === 'CHAN' || predHead === 'C';
    return ALL_100.filter(s => (parseInt(s[0], 10) % 2 === 0) === isEven);
}

function tailParityNums(predTail) {
    const isEven = predTail === 'CHAN' || predTail === 'C';
    return ALL_100.filter(s => (parseInt(s[1], 10) % 2 === 0) === isEven);
}

function pairFormNums(predForm) {
    if (!predForm || predForm.length < 2) return [];
    const hEven = predForm[0] === 'C';
    const tEven = predForm[1] === 'C';
    return ALL_100.filter(s => ((parseInt(s[0], 10) % 2 === 0) === hEven) && ((parseInt(s[1], 10) % 2 === 0) === tEven));
}

function createAcc() {
    return {
        tot: 0, played: 0, skipCap: 0, skipZero: 0, skipGate: 0,
        wins: 0, losses: 0, kSum: 0, expSum: 0, varSum: 0,
        stake: 0, pay: 0, eq: 0, peak: 0, maxDD: 0,
        curType: null, curLen: 0, curStart: '', curLossStakeM: 0,
        maxW: 0, maxWRange: '', maxL: 0, maxLRange: '',
        winRuns: [], lossRuns: [],
        rawDays: 0, rawWins: 0, rawKSum: 0, rawExp: 0, rawVar: 0,
        byY: new Map(), byQ: new Map(), byM: new Map(),
        discSt: 0, discPay: 0, holdSt: 0, holdPay: 0, y26St: 0, y26Pay: 0, y26N: 0
    };
}

function recordDay(acc, dateStr, K, isWin, gated, maxCap) {
    acc.tot++;
    if (!gated && K > 0 && K < 100) {
        const p = K / 100;
        acc.rawDays++; acc.rawKSum += K; if (isWin) acc.rawWins++;
        acc.rawExp += p; acc.rawVar += p * (1 - p);
    }
    if (K <= 0 || K >= 100) { acc.skipZero++; return; }
    if (K > maxCap) { acc.skipCap++; return; }
    if (gated) { acc.skipGate++; return; }

    acc.played++;
    acc.kSum += K;
    const p = K / 100;
    acc.expSum += p; acc.varSum += p * (1 - p);
    const st = K;
    const pay = isWin ? PAYOUT_84 : 0;
    acc.stake += st; acc.pay += pay;
    acc.eq += (pay - st);
    if (acc.eq > acc.peak) acc.peak = acc.eq;
    else if (acc.peak - acc.eq > acc.maxDD) acc.maxDD = acc.peak - acc.eq;

    const tp = isWin ? 'W' : 'L';
    if (acc.curType === tp) {
        acc.curLen++;
        if (tp === 'L') acc.curLossStakeM += st;
    } else {
        if (acc.curType === 'W') acc.winRuns.push(acc.curLen);
        else if (acc.curType === 'L') acc.lossRuns.push(acc.curLen);
        acc.curType = tp; acc.curLen = 1; acc.curStart = dateStr;
        acc.curLossStakeM = tp === 'L' ? st : 0;
    }
    if (isWin) {
        acc.wins++;
        if (acc.curLen > acc.maxW) { acc.maxW = acc.curLen; acc.maxWRange = `${acc.curStart}→${dateStr}`; }
    } else {
        acc.losses++;
        if (acc.curLen > acc.maxL) { acc.maxL = acc.curLen; acc.maxLRange = `${acc.curStart}→${dateStr}`; }
    }

    const yr = dateStr.slice(0, 4);
    const ym = dateStr.slice(0, 7);
    const qk = `${yr}-Q${Math.floor((parseInt(dateStr.slice(5, 7), 10) - 1) / 3) + 1}`;
    const bump = (mp, key) => {
        let o = mp.get(key);
        if (!o) { o = { st: 0, pay: 0 }; mp.set(key, o); }
        o.st += st; o.pay += pay;
    };
    bump(acc.byY, yr); bump(acc.byQ, qk); bump(acc.byM, ym);

    if (yr <= '2018') { acc.discSt += st; acc.discPay += pay; }
    else { acc.holdSt += st; acc.holdPay += pay; }
    if (yr === '2026') { acc.y26N++; acc.y26St += st; acc.y26Pay += pay; }
}

function finalizeAcc(acc) {
    const n = acc.played;
    const wr = n ? (acc.wins / n) * 100 : 0;
    const exp = n ? (acc.expSum / n) * 100 : 0;
    const z = acc.varSum > 0 ? (acc.wins - acc.expSum) / Math.sqrt(acc.varSum) : 0;
    const prof = acc.pay - acc.stake;
    const roi = acc.stake > 0 ? (prof / acc.stake) * 100 : 0;

    const yArr = [...acc.byY.entries()];
    const qArr = [...acc.byQ.entries()];
    const mArr = [...acc.byM.entries()];
    const posY = yArr.filter(([, v]) => v.pay > v.st).length;
    const posQ = qArr.filter(([, v]) => v.pay > v.st).length;
    const posM = mArr.filter(([, v]) => v.pay > v.st).length;
    const annProf = yArr.length ? prof / yArr.length : 0;
    const calmar = acc.maxDD > 0 ? annProf / acc.maxDD : 0;

    const allW = [...acc.winRuns, ...(acc.curType === 'W' ? [acc.curLen] : [])];
    const allL = [...acc.lossRuns, ...(acc.curType === 'L' ? [acc.curLen] : [])];
    const runsGte2W = allW.filter(x => x >= 2).length;
    const runsGte2L = allL.filter(x => x >= 2).length;

    const rawK = acc.rawDays ? acc.rawKSum / acc.rawDays : 0;
    const rawWR = acc.rawDays ? (acc.rawWins / acc.rawDays) * 100 : 0;
    const rawZ = acc.rawVar > 0 ? (acc.rawWins - acc.rawExp) / Math.sqrt(acc.rawVar) : 0;

    return {
        totalDays: acc.tot,
        playedDays: n,
        skippedCap: acc.skipCap,
        skippedZero: acc.skipZero,
        skippedGate: acc.skipGate,
        wins: acc.wins,
        losses: acc.losses,
        avgK: n ? round1(acc.kSum / n) : 0,
        winRate: round2(wr),
        expWinRate: round2(exp),
        liftPct: round2(wr - exp),
        zScore: round2(z),
        totalStakeM: Math.round(acc.stake),
        profit84M: Math.round(prof),
        roi84: round2(roi),
        maxDD84M: Math.round(acc.maxDD),
        calmar: round3(calmar),
        posYears: posY,
        totYears: yArr.length,
        posQPct: qArr.length ? round1((posQ / qArr.length) * 100) : 0,
        posMPct: mArr.length ? round1((posM / mArr.length) * 100) : 0,
        discRoi: acc.discSt > 0 ? round1(((acc.discPay - acc.discSt) / acc.discSt) * 100) : null,
        holdRoi: acc.holdSt > 0 ? round1(((acc.holdPay - acc.holdSt) / acc.holdSt) * 100) : null,
        roi2026: acc.y26St > 0 ? round1(((acc.y26Pay - acc.y26St) / acc.y26St) * 100) : null,
        played2026: acc.y26N,
        raw: {
            days: acc.rawDays, wins: acc.rawWins, losses: acc.rawDays - acc.rawWins,
            avgK: round1(rawK), winRate: round2(rawWR), zScore: round2(rawZ)
        },
        streaks: {
            currentType: acc.curType,
            currentLen: acc.curLen,
            currentStart: acc.curStart,
            currentLossStakeM: round1(acc.curLossStakeM),
            maxWinStreak: acc.maxW, maxWinRange: acc.maxWRange,
            maxLossStreak: acc.maxL, maxLossRange: acc.maxLRange,
            avgWinStreak: allW.length ? round2(allW.reduce((a, b) => a + b, 0) / allW.length) : 0,
            avgLossStreak: allL.length ? round2(allL.reduce((a, b) => a + b, 0) / allL.length) : 0,
            totalWinRuns: allW.length, totalLossRuns: allL.length,
            runsGte2W, runsGte2L
        }
    };
}

/**
 * Compile one base Đề method into its 4 variants (A, A', B, C) across BOTH caps ('75' & '83'),
 * including live today numbers + compact recent ledger.
 *
 * spec: { baseId, group, name, shortName, horizon, route, note, series: [{ date, sp, kA, hitA, gated }], todayA: { nums: string[], gated: boolean, gateReason?: string } }
 */
function compileBaseToABC(spec, ledgerLimit = 220) {
    const series = (spec.series || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const accs = { '75': {}, '83': {} };
    for (const cap of CAP_OPTIONS) {
        for (const vm of VARIANT_META) accs[cap.key][vm.code] = createAcc();
    }

    for (const r of series) {
        const kA = r.kA;
        const hitA = !!r.hitA;
        const g = !!r.gated;
        const flipB = kA >= 50;
        const flipC = kA < 50;
        for (const cap of CAP_OPTIONS) {
            recordDay(accs[cap.key].A, r.date, kA, hitA, g, cap.maxCap);
            recordDay(accs[cap.key].A_INV, r.date, 100 - kA, !hitA, g, cap.maxCap);
            recordDay(accs[cap.key].B, r.date, flipB ? (100 - kA) : kA, flipB ? !hitA : hitA, g, cap.maxCap);
            recordDay(accs[cap.key].C, r.date, flipC ? (100 - kA) : kA, flipC ? !hitA : hitA, g, cap.maxCap);
        }
    }

    const betA = uniqNums(spec.todayA?.nums || []);
    const exclA = complementNums(betA);
    const kAToday = betA.length;
    const gatedToday = !!spec.todayA?.gated;
    const gateReasonToday = spec.todayA?.gateReason || (gatedToday ? 'FILTER_GATE' : null);

    const modes = [];
    for (const vm of VARIANT_META) {
        const id = `${spec.baseId}${vm.suffix}`;
        let flip = false;
        if (vm.code === 'A_INV') flip = true;
        else if (vm.code === 'B') flip = kAToday >= 50;
        else if (vm.code === 'C') flip = kAToday < 50;

        const betNums = flip ? exclA : betA;
        const exclNums = flip ? betA : exclA;
        const kT = betNums.length;

        const capStats = {};
        const capToday = {};
        for (const cap of CAP_OPTIONS) {
            capStats[cap.key] = finalizeAcc(accs[cap.key][vm.code]);
            let skipReason = null;
            if (kT <= 0 || kT >= 100) skipReason = 'ZERO_BET';
            else if (kT > cap.maxCap) skipReason = 'OVER_CAP';
            else if (gatedToday) skipReason = gateReasonToday;
            capToday[cap.key] = { played: skipReason === null, skipReason };
        }

        modes.push({
            id,
            baseId: spec.baseId,
            group: spec.group,
            baseName: spec.name,
            shortBase: spec.shortName,
            horizon: spec.horizon,
            route: spec.route,
            note: spec.note || '',
            variant: vm.code,
            variantShort: vm.short,
            variantBadge: vm.badge,
            isFlippedToday: flip,
            today: {
                betNumbers: betNums,
                excludedNumbers: exclNums,
                betCount: kT,
                excludedCount: 100 - kT,
                played: capToday['75'].played,
                skipReason: capToday['75'].skipReason,
                byCap: capToday
            },
            stats: capStats['75'],
            byCap: capStats
        });
    }

    // Compact descending ledger (newest first) for this base — client derives A / A' / B / C & auto-x_t cleanly
    const compactLedger = series.slice(-ledgerLimit).reverse().map(r => {
        const row = { d: r.date, sp: pad2(r.sp), k: r.kA, w: r.hitA ? 1 : 0 };
        if (r.gated) row.g = 1;
        return row;
    });

    return {
        base: {
            baseId: spec.baseId,
            group: spec.group,
            name: spec.name,
            shortName: spec.shortName,
            horizon: spec.horizon,
            route: spec.route,
            note: spec.note || '',
            todayK: kAToday
        },
        modes,
        ledger: compactLedger
    };
}

class RollingQuantile {
    constructor(maxLen = 730) { this.maxLen = maxLen; this.buf = []; }
    push(v) { this.buf.push(v); if (this.buf.length > this.maxLen) this.buf.shift(); }
    quantile(q) {
        if (this.buf.length < 30) return -Infinity;
        const s = [...this.buf].sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
    }
}

function zNorm10(arr) {
    let sum = 0; for (let i = 0; i < 10; i++) sum += arr[i];
    const m = sum / 10;
    let v = 0; for (let i = 0; i < 10; i++) v += (arr[i] - m) * (arr[i] - m);
    const sd = Math.sqrt(v / 10) || 1;
    const out = new Float64Array(10);
    for (let i = 0; i < 10; i++) out[i] = (arr[i] - m) / sd;
    return out;
}
function rankAsc10(arr) { return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (arr[a] - arr[b]) || (a - b)); }
function rankDesc100(arr) { return Array.from({ length: 100 }, (_, i) => i).sort((a, b) => (arr[b] - arr[a]) || (a - b)); }

// =========================================================================
// GROUP BUILDERS (each independently cached per latestDate)
// =========================================================================

async function loadOrderedRaw() {
    await lotteryService.loadRawData();
    const rawAll = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    rawAll.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = rawAll.length;
    const latestDate = String(rawAll[N - 1].date).slice(0, 10);
    const latestSpecial = pad2(rawAll[N - 1].special);
    const targetDate = addOneDayIso(latestDate);
    return { rawAll, N, latestDate, latestSpecial, targetDate };
}

async function buildGroupSmooth3Axis(ctx) {
    const { rawAll, N } = ctx;
    const dates = new Array(N);
    const specials = new Int32Array(N), heads = new Int32Array(N), tails = new Int32Array(N), sums = new Int32Array(N);
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(rawAll[i].date).slice(0, 10);
        const num = parseInt(String(rawAll[i].special).trim().slice(-2), 10);
        specials[i] = num; heads[i] = Math.floor(num / 10); tails[i] = num % 10; sums[i] = (heads[i] + tails[i]) % 10;
        drawsLin[i] = { iso: dates[i], special: pad2(num) };
    }

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100), o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const ema = {
        e5T: new Float64Array(10).fill(0.1), e30T: new Float64Array(10).fill(0.1),
        e7T: new Float64Array(10).fill(0.1), e60T: new Float64Array(10).fill(0.1),
        e10T: new Float64Array(10).fill(0.1), e90T: new Float64Array(10).fill(0.1),
        e5S: new Float64Array(10).fill(0.1), e30S: new Float64Array(10).fill(0.1),
        e7S: new Float64Array(10).fill(0.1), e60S: new Float64Array(10).fill(0.1),
        e10S: new Float64Array(10).fill(0.1), e90S: new Float64Array(10).fill(0.1)
    };
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const histSpd = new RollingQuantile(730), histMSpd = new RollingQuantile(730);

    const computeState = (evLin, preH, preT, dayIdx) => {
        const linH = new Float64Array(10), linT = new Float64Array(10);
        const b20 = evLin?.exclBayes20 || [], b20Set = new Set();
        for (let r = 0; r < b20.length; r++) {
            const n = parseInt(b20[r], 10);
            if (Number.isNaN(n)) continue;
            b20Set.add(n);
            const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
            linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
        }
        const zLinH = zNorm10(linH), zLinT = zNorm10(linT);
        const chH = new Float64Array(10), chT = new Float64Array(10);
        const gapH = new Float64Array(10), gapT = new Float64Array(10);
        const hotT7 = new Float64Array(10), hotTM = new Float64Array(10);
        const hotS7 = new Float64Array(10), hotSM = new Float64Array(10);
        for (let d = 0; d < 10; d++) {
            chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
            chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
            gapH[d] = dayIdx - lastH[d]; gapT[d] = dayIdx - lastT[d];
            hotT7[d] = ema.e7T[d] - ema.e60T[d];
            hotTM[d] = 0.30 * (ema.e5T[d] - ema.e30T[d]) + 0.35 * hotT7[d] + 0.35 * (ema.e10T[d] - ema.e90T[d]);
            hotS7[d] = ema.e7S[d] - ema.e60S[d];
            hotSM[d] = 0.30 * (ema.e5S[d] - ema.e30S[d]) + 0.35 * hotS7[d] + 0.35 * (ema.e10S[d] - ema.e90S[d]);
        }
        const zChH = zNorm10(chH), zChT = zNorm10(chT);
        const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
        const zHotT7 = zNorm10(hotT7), zHotTM = zNorm10(hotTM);
        const zHotS7 = zNorm10(hotS7), zHotSM = zNorm10(hotSM);
        const asymH = new Float64Array(10), asymT7 = new Float64Array(10), asymTM = new Float64Array(10);
        const keepS7 = new Float64Array(10), keepSM = new Float64Array(10);
        for (let d = 0; d < 10; d++) {
            asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
            asymT7[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT7[d] + 0.20 * zGapT[d];
            asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
            keepS7[d] = -zHotS7[d]; keepSM[d] = -zHotSM[d];
        }
        const rankH = rankAsc10(asymH), rankT7 = rankAsc10(asymT7), rankTM = rankAsc10(asymTM);
        const sumRank7 = rankAsc10(keepS7), sumRankM = rankAsc10(keepSM);
        const kmH = (asymH[rankH[7]] + asymH[rankH[8]] + asymH[rankH[9]]) / 3 - asymH[rankH[6]];
        const kmT7 = (asymT7[rankT7[7]] + asymT7[rankT7[8]] + asymT7[rankT7[9]]) / 3 - asymT7[rankT7[6]];
        const kmTM = (asymTM[rankTM[7]] + asymTM[rankTM[8]] + asymTM[rankTM[9]]) / 3 - asymTM[rankTM[6]];
        const sh7 = (hotS7[sumRank7[0]] + hotS7[sumRank7[1]] + hotS7[sumRank7[2]]) / 3;
        const shM = (hotSM[sumRankM[0]] + hotSM[sumRankM[1]] + hotSM[sumRankM[2]]) / 3;
        const zH10 = zNorm10(asymH), zTM10 = zNorm10(asymTM), zSM10 = zNorm10(keepSM);
        const sc100 = new Float64Array(100);
        for (let n = 0; n < 100; n++) {
            const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
            sc100[n] = 0.38 * zH10[nh] + 0.34 * zTM10[nt] + 0.28 * zSM10[ns] + (b20Set.has(n) ? -0.35 : 0);
        }
        return {
            rankH, rankT7, rankTM, sumRank7, sumRankM, rank100M: rankDesc100(sc100), b20Set,
            bayesSpread: kmH + kmT7 + sh7 * 8,
            multiSpread: kmH + kmTM + shM * 10
        };
    };

    const evalSmoothMode = (modeCfg, st, th) => {
        const rH = st.rankH, rT = modeCfg.multiScale ? st.rankTM : st.rankT7, rS = modeCfg.multiScale ? st.sumRankM : st.sumRank7;
        const hS = new Set(rH.slice(0, modeCfg.eH)), tS = new Set(rT.slice(0, modeCfg.eT)), sS = new Set(rS.slice(0, modeCfg.eS));
        let betNums = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), t = n % 10;
            if (hS.has(h) || tS.has(t) || sS.has((h + t) % 10)) continue;
            if (modeCfg.pruneBayes20 && st.b20Set.has(n)) continue;
            betNums.push(pad2(n));
        }
        if (modeCfg.sizing === 'PYRAMID_3TIER') {
            const core = betNums.length ? [...betNums] : st.rank100M.slice(0, 3).map(pad2);
            const used = new Set(core);
            const totalK = modeCfg.pyrTotalK || 15;
            for (let k = 0; k < 100 && used.size < totalK; k++) used.add(pad2(st.rank100M[k]));
            betNums = [...used].sort();
        }
        const K = betNums.length;
        let gated = false, gateReason = null;
        if (modeCfg.gate === 'MSPD50' && !(st.multiSpread >= th.qMSpd50)) { gated = true; gateReason = 'LOW_CONVICTION_50'; }
        else if (modeCfg.gate === 'MSPD35' && !(st.multiSpread >= th.qMSpd35)) { gated = true; gateReason = 'LOW_CONVICTION_65'; }
        else if (modeCfg.gate === 'SPD50' && !(st.bayesSpread >= th.qSpd50)) { gated = true; gateReason = 'LOW_CONVICTION_50'; }
        else if (modeCfg.gate === 'MAX_K5' && K > 5) { gated = true; gateReason = 'HIGH_K'; }
        return { betNums, gated, gateReason };
    };

    // 3 newly verified 80/80-perm High-K -> A'/B winners
    const botSpecs = [
        { id: 'tri_bot97_t65', botK: 97, name: '🥇 3-Trục Nghịch Đảo 97s → 3s (Top 65% · 80/80 HV)', shortName: '🥇 3-Trục 97s→3s (T65)', note: 'Gốc A = 97s yếu nhất 3-Trục (z=-4.34). Đảo A\'/B = Top 3s: ROI 20Y +14.2%, Disc +8%/Hold +24%, 13/20N, 80/80 HV.' },
        { id: 'tri_bot92_t65', botK: 92, name: '💎 3-Trục Nghịch Đảo 92s → 8s (Top 65% · 80/80 HV)', shortName: '💎 3-Trục 92s→8s (T65)', note: 'Gốc A = 92s yếu nhất 3-Trục (z=-4.59). Đảo A\'/B = Top 8s đều tay: ROI 20Y +3.0%, Disc +2%/Hold +4%, MaxThua 52k, 80/80 HV.' },
        { id: 'tri_bot90_t65', botK: 90, name: '🛡️ 3-Trục Nghịch Đảo 90s → 10s (Top 65% · 80/80 HV)', shortName: '🛡️ 3-Trục 90s→10s (T65)', note: 'Gốc A = 90s yếu nhất 3-Trục (z=-5.01). Đảo A\'/B = Top 10s đều tay: ROI 20Y +2.4%, 12/20N, MaxThua 52k, 80/80 HV.' }
    ];

    const seriesMap = {};
    for (const bs of botSpecs) seriesMap[bs.id] = [];
    for (const m of SMOOTH_MODES) seriesMap[`sm_${m.id}`] = [];

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], act = specials[i], actStr = pad2(act), actH = heads[i], actT = tails[i], actS = sums[i];
        const prev = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        if (i >= 5 && dStr >= '2007-01-01') {
            const evLin = scoreDaySignals(prev, pitLin, i / 365);
            const st = computeState(evLin, heads[i - 2] * 10 + heads[i - 1], tails[i - 2] * 10 + tails[i - 1], i);
            const th = { qSpd50: histSpd.quantile(0.50), qMSpd50: histMSpd.quantile(0.50), qMSpd35: histMSpd.quantile(0.35) };
            const pass65 = st.multiSpread >= th.qMSpd35;
            const actRank = st.rank100M.indexOf(act);
            for (const bs of botSpecs) {
                const hitBot = actRank >= (100 - bs.botK);
                seriesMap[bs.id].push({ date: dStr, sp: actStr, kA: bs.botK, hitA: hitBot, gated: !pass65 });
            }
            for (const m of SMOOTH_MODES) {
                const ev = evalSmoothMode(m, st, th);
                seriesMap[`sm_${m.id}`].push({ date: dStr, sp: actStr, kA: ev.betNums.length, hitA: ev.betNums.includes(actStr), gated: ev.gated });
            }
            histSpd.push(st.bayesSpread); histMSpd.push(st.multiSpread);
        }
        if (i >= 1) updatePitTracker(pitLin, prev, drawsLin[i].special, drawsLin[i - 1].iso);
        if (i >= 2) {
            o3H[(heads[i - 2] * 10 + heads[i - 1]) * 10 + actH]++; o3HTot[heads[i - 2] * 10 + heads[i - 1]]++;
            o3T[(tails[i - 2] * 10 + tails[i - 1]) * 10 + actT]++; o3TTot[tails[i - 2] * 10 + tails[i - 1]]++;
        }
        for (let d = 0; d < 10; d++) {
            const it = d === actT ? 1 : 0, is = d === actS ? 1 : 0;
            ema.e5T[d] = (1 - a5) * ema.e5T[d] + a5 * it; ema.e30T[d] = (1 - a30) * ema.e30T[d] + a30 * it;
            ema.e7T[d] = (1 - a7) * ema.e7T[d] + a7 * it; ema.e60T[d] = (1 - a60) * ema.e60T[d] + a60 * it;
            ema.e10T[d] = (1 - a10) * ema.e10T[d] + a10 * it; ema.e90T[d] = (1 - a90) * ema.e90T[d] + a90 * it;
            ema.e5S[d] = (1 - a5) * ema.e5S[d] + a5 * is; ema.e30S[d] = (1 - a30) * ema.e30S[d] + a30 * is;
            ema.e7S[d] = (1 - a7) * ema.e7S[d] + a7 * is; ema.e60S[d] = (1 - a60) * ema.e60S[d] + a60 * is;
            ema.e10S[d] = (1 - a10) * ema.e10S[d] + a10 * is; ema.e90S[d] = (1 - a90) * ema.e90S[d] + a90 * is;
        }
        lastH[actH] = i; lastT[actT] = i;
    }

    // Live targetDate state
    const livePrev = extractOngoingLinearStreaks(drawsLin, N - 1);
    const liveEvLin = scoreDaySignals(livePrev, pitLin, N / 365);
    const liveSt = computeState(liveEvLin, heads[N - 2] * 10 + heads[N - 1], tails[N - 2] * 10 + tails[N - 1], N);
    const liveTh = { qSpd50: histSpd.quantile(0.50), qMSpd50: histMSpd.quantile(0.50), qMSpd35: histMSpd.quantile(0.35) };
    const livePass65 = liveSt.multiSpread >= liveTh.qMSpd35;

    const compiled = [];
    for (const bs of botSpecs) {
        const botNums = liveSt.rank100M.slice(100 - bs.botK).map(pad2);
        compiled.push(compileBaseToABC({
            baseId: bs.id, group: 'SMOOTH_3AXIS', name: bs.name, shortName: bs.shortName,
            horizon: '20Y (2007–2026)', route: '/smooth-de-184', note: bs.note,
            series: seriesMap[bs.id],
            todayA: { nums: botNums, gated: !livePass65, gateReason: !livePass65 ? 'LOW_CONVICTION_65' : null }
        }));
    }
    for (const m of SMOOTH_MODES) {
        const liveEv = evalSmoothMode(m, liveSt, liveTh);
        compiled.push(compileBaseToABC({
            baseId: `sm_${m.id}`, group: 'SMOOTH_3AXIS', name: m.name, shortName: m.shortName,
            horizon: '20Y (2007–2026)', route: '/smooth-de-184', note: m.tagline,
            series: seriesMap[`sm_${m.id}`],
            todayA: { nums: liveEv.betNums, gated: liveEv.gated, gateReason: liveEv.gateReason }
        }));
    }
    return compiled;
}

async function buildGroupAi5Linear20Y(ctx) {
    const { rawAll, N } = ctx;
    const compact = ai5.convertRawToCompact(rawAll);
    const fState = new ai5.FastDeState(compact, 0);
    const pitLin = createPitTracker();
    const drawsLin = rawAll.map(r => ({ iso: String(r.date).slice(0, 10), special: pad2(r.special) }));

    const sMap = {
        ai5_top25: [], ai5_top50: [], ai5_top80: [],
        lin_bayes20_80s: [], lin_keep50: [], lin_keep64: [], lin_keep70: []
    };

    for (let i = 0; i < N; i++) {
        const dStr = compact[i][0];
        const act = compact[i][1][0], actStr = pad2(act);
        const prev = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        if (i >= 100 && dStr >= '2007-01-01') {
            const res = ai5.computeDe5AIScores(compact, i, fState.deAll, fState.deSeen);
            const ranked = Array.isArray(res.ranking) ? res.ranking.map(p => parseInt(p[0], 10)) : [];
            const idx = ranked.indexOf(act);
            sMap.ai5_top25.push({ date: dStr, sp: actStr, kA: 25, hitA: idx >= 0 && idx < 25, gated: false });
            sMap.ai5_top50.push({ date: dStr, sp: actStr, kA: 50, hitA: idx >= 0 && idx < 50, gated: false });
            sMap.ai5_top80.push({ date: dStr, sp: actStr, kA: 80, hitA: idx >= 0 && idx < 80, gated: false });

            const ev = scoreDaySignals(prev, pitLin, i / 365);
            const b20 = new Set(ev?.exclBayes20 || []);
            sMap.lin_bayes20_80s.push({ date: dStr, sp: actStr, kA: 100 - b20.size, hitA: !b20.has(actStr), gated: false });
            if (Array.isArray(ev?.keep50)) sMap.lin_keep50.push({ date: dStr, sp: actStr, kA: ev.keep50.length, hitA: ev.keep50.includes(actStr), gated: false });
            if (Array.isArray(ev?.keep64)) sMap.lin_keep64.push({ date: dStr, sp: actStr, kA: ev.keep64.length, hitA: ev.keep64.includes(actStr), gated: false });
            if (Array.isArray(ev?.keep70)) sMap.lin_keep70.push({ date: dStr, sp: actStr, kA: ev.keep70.length, hitA: ev.keep70.includes(actStr), gated: false });
        }
        fState.advance(i, act);
        if (i >= 1) updatePitTracker(pitLin, prev, drawsLin[i].special, drawsLin[i - 1].iso);
    }

    // Live targetDate
    const liveRes = ai5.computeDe5AIScores(compact, N, fState.deAll, fState.deSeen);
    const liveRanked = Array.isArray(liveRes.ranking) ? liveRes.ranking.map(p => pad2(p[0])) : [];
    const liveEv = scoreDaySignals(extractOngoingLinearStreaks(drawsLin, N - 1), pitLin, N / 365);
    const liveB20 = uniqNums(liveEv?.exclBayes20 || []);

    const defs = [
        { id: 'ai5_top25', name: '🤖 5-AI Ensemble · Top 25 VIP', shortName: '5-AI Top 25s', nums: liveRanked.slice(0, 25), note: 'Top 25 đồng thuận 5 trường phái AI (20 năm PIT)' },
        { id: 'ai5_top50', name: '🤖 5-AI Ensemble · Top 50 Chuẩn', shortName: '5-AI Top 50s', nums: liveRanked.slice(0, 50), note: 'Top 50 đồng thuận 5 AI — A\'/B đảo sang 50s còn lại' },
        { id: 'ai5_top80', name: '🤖 5-AI Ensemble · Top 80 (A\'=20s đáy)', shortName: '5-AI Top 80s', nums: liveRanked.slice(0, 80), note: 'Top 80 5-AI — A\'/B đánh 20s đáy 5-AI' },
        { id: 'lin_bayes20_80s', name: '📐 Linear Bayes20 · Giữ 80s (A\'=20s loại)', shortName: 'Linear Bayes20 (80s)', nums: complementNums(liveB20), note: 'Loại 20s Bayes20 → A=80s, A\'/B=20s bị loại' },
        { id: 'lin_keep50', name: '📐 Linear PIT · Dàn Giữ 50s', shortName: 'Linear Keep 50s', nums: uniqNums(liveEv?.keep50 || []), note: '50s an toàn nhất theo Linear PIT 20 năm' },
        { id: 'lin_keep64', name: '📐 Linear PIT · Dàn Giữ 64s (A\'=36s)', shortName: 'Linear Keep 64s', nums: uniqNums(liveEv?.keep64 || []), note: '64s an toàn Linear PIT — A\'/B đánh 36s loại (z=+1.22)' },
        { id: 'lin_keep70', name: '📐 Linear PIT · Dàn Giữ 70s (A\'=30s)', shortName: 'Linear Keep 70s', nums: uniqNums(liveEv?.keep70 || []), note: '70s an toàn Linear PIT — A\'/B đánh 30s loại (z=+1.10)' }
    ];

    return defs.map(d => compileBaseToABC({
        baseId: d.id, group: 'AI5_LINEAR_20Y', name: d.name, shortName: d.shortName,
        horizon: '20Y (2007–2026)', route: '/ai-5', note: d.note,
        series: sMap[d.id], todayA: { nums: d.nums, gated: false }
    }));
}

async function buildGroupDayEdgeComb() {
    const [rDe, rComb] = await Promise.all([getDayEdgeModernAiReport(), getCombinedLinear5AiReport()]);
    const extractPickNums = (o) => {
        if (!o) return [];
        if (Array.isArray(o)) return uniqNums(o);
        return uniqNums(o.numbers || o.all || o.union || [...(o.x3 || []), ...(o.x2 || []), ...(o.x1 || []), ...(o.vip || []), ...(o.lot || [])]);
    };
    const compiled = [];

    const deDefs = [
        { key: 'de_super15_modern', liveKey: 'deSuper15Modern', id: 'de_super15_modern', name: '📡 DayEdge · Đề Super 15 Modern AI', shortName: 'DayEdge Super 15s', note: 'Top 15 Đề Modern AI (2026: +11.3% ROI, z=+2.53, 58% tháng lãi)' },
        { key: 'de_super10_veto', liveKey: 'deSuper10Veto', id: 'de_super10_veto', name: '📡 DayEdge · Đề Super 10 Veto', shortName: 'DayEdge Super 10s', note: 'Top 10 Đề Modern AI có Veto (2026: +8.1% ROI, 58% tháng lãi)' }
    ];
    for (const d of deDefs) {
        const series = [];
        for (const row of (rDe.ledger || [])) {
            const o = row.strategies?.[d.key];
            if (!o) continue;
            const nums = extractPickNums(o);
            const actStr = pad2(row.actualSpecial);
            series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: !o.played });
        }
        const livePick = rDe.modernAiToday?.actionablePicks?.[d.liveKey]
            || rDe.modernAiToday?.actionablePicks?.[d.key]
            || rDe.todayRadar?.[d.key];
        const liveNums = extractPickNums(livePick);
        compiled.push(compileBaseToABC({
            baseId: d.id, group: 'DAY_EDGE_COMB', name: d.name, shortName: d.shortName,
            horizon: '2026 (342k)', route: '/day-edge', note: d.note,
            series, todayA: { nums: liveNums, gated: livePick ? (livePick.played === false) : false }
        }));
    }

    const combDefs = [
        { key: 'deCore', liveKey: 'deCore5Ai', id: 'comb_deCore', name: '⚡ Gộp 5AI · Đề Hạt Nhân (~3.5s)', shortName: 'Gộp 5AI Core ~3.5s', note: 'Giao thoa hạt nhân TriCore ∩ 5AI (2026: +12.1% ROI)' },
        { key: 'deGovPrune', liveKey: 'deGovPrune', id: 'comb_deGovPrune', name: '⚡ Gộp 5AI · Governor Cắt Lót (~15.6s)', shortName: 'Gộp 5AI GovPrune', note: 'Governor cắt X1 Bayes20 (2026: +5.7% ROI, z=+2.06)' },
        { key: 'deSuperFusion', liveKey: 'deSuperFusion', id: 'comb_deSuperFusion', name: '⚡ Gộp 5AI · Đề SuperFusion (20s)', shortName: 'Gộp 5AI SuperFus 20s', note: 'SuperFusion 20 số đồng thuận (2026: +0.7% ROI, 75% quý lãi)' },
        { key: 'deLinFilter', liveKey: 'deLinFilter', id: 'comb_deLinFilter', name: '⚡ Gộp 5AI · Đề Lọc Linear (~14.4s)', shortName: 'Gộp 5AI LinFilter', note: 'Đề lọc tín hiệu Linear PIT' }
    ];
    for (const d of combDefs) {
        const series = [];
        for (const row of (rComb.ledger || [])) {
            const o = row[d.key];
            if (!o) continue;
            const nums = extractPickNums(o);
            const actStr = pad2(row.actualSpecial);
            series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: !o.played });
        }
        const liveO = rComb.todayPrediction?.[d.liveKey] || rComb.todayPrediction?.[d.key];
        compiled.push(compileBaseToABC({
            baseId: d.id, group: 'DAY_EDGE_COMB', name: d.name, shortName: d.shortName,
            horizon: '2026 (342k)', route: '/day-edge', note: d.note,
            series, todayA: { nums: extractPickNums(liveO), gated: liveO ? (liveO.played === false) : false }
        }));
    }
    return compiled;
}

async function buildGroupDeFusion() {
    const rDf = await getDeFusionReportAsync();
    const names = {
        shadow: 'Shadow', triCore: 'TriCore', fusion: 'Fusion',
        mirofish: 'MiroFish', daily: 'Daily Advisor', ai5Ensemble: '5-AI Ensemble'
    };
    const compiled = [];
    for (const stKey of Object.keys(names)) {
        for (const mode of ['orig', 'antiP']) {
            const field = mode === 'orig' ? 'origNumbers' : 'filteredNumbers';
            const series = [];
            for (const row of (rDf.settledLedger || [])) {
                const stObj = row.strategies?.[stKey];
                if (!stObj || !Array.isArray(stObj[field])) continue;
                const nums = uniqNums(stObj[field]);
                const actStr = pad2(row.actualSpecial);
                series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: false });
            }
            const liveO = rDf.todayRecommendation?.[stKey];
            const liveNums = uniqNums(liveO?.[field] || liveO?.numbers || []);
            compiled.push(compileBaseToABC({
                baseId: `fus_${stKey}_${mode}`,
                group: 'DE_FUSION',
                name: `🎯 Đề Fusion · ${names[stKey]} (${mode === 'orig' ? 'Gốc' : 'Lọc Anti-Parity'})`,
                shortName: `${names[stKey]} (${mode === 'orig' ? 'Gốc' : 'Anti-P'})`,
                horizon: '2026 (342k)', route: '/de-fusion',
                note: mode === 'orig' ? `Dàn gốc ${names[stKey]} trên /de-fusion` : `Dàn ${names[stKey]} đã cắt bộ Chẵn/Lẻ đối nghịch`,
                series, todayA: { nums: liveNums, gated: false }
            }));
        }
    }
    return compiled;
}

async function buildGroupDeTinhGon() {
    const rDtg = await getDeTinhGonReportAsync();
    const joinTiers = (o, incRemoved = false) => o ? [...(o.x3 || []), ...(o.x2 || []), ...(o.x1 || []), ...(incRemoved ? (o.removed || []) : [])] : [];
    const defs = [
        { id: 'dtg_triCore_orig', name: '💎 Đề Tinh Gọn · TriCore Gốc (24s)', shortName: 'DTG TriCore Gốc', get: r => r.triCore?.origNumbers, getToday: t => joinTiers(t?.triCore?.base, true) },
        { id: 'dtg_triCore_filt', name: '💎 Đề Tinh Gọn · TriCore Lọc Anti-P (~18s)', shortName: 'DTG TriCore Lọc', get: r => r.triCore?.filteredNumbers, getToday: t => joinTiers(t?.triCore?.base, false) },
        { id: 'dtg_sweetSpot', name: '💎 Đề Tinh Gọn · Sweet Spot Tinh Gọn', shortName: 'DTG Sweet Spot', get: r => r.sweetSpot?.numbers || r.sweetSpot?.sweetSpotNumbers, getToday: t => joinTiers(t?.sweetSpot?.s17_base, false) },
        { id: 'dtg_consensus', name: '💎 Đề Tinh Gọn · Đồng Thuận Consensus', shortName: 'DTG Consensus', get: r => r.consensus?.numbers || r.consensus?.unionNumbers, getToday: t => t?.consensus?.union_tiered?.union || joinTiers(t?.consensus?.union_tiered, false) }
    ];
    return defs.map(d => {
        const series = [];
        for (const row of (rDtg.settledLedger || [])) {
            const arr = d.get(row);
            if (!Array.isArray(arr)) continue;
            const nums = uniqNums(arr);
            const actStr = pad2(row.actualSpecial);
            series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: false });
        }
        const liveNums = uniqNums(d.getToday(rDtg.today || {}) || []);
        return compileBaseToABC({
            baseId: d.id, group: 'DE_TINH_GON', name: d.name, shortName: d.shortName,
            horizon: '2026 (342k)', route: '/de-tinh-gon', note: 'Dạng Đề Tinh Gọn trên /de-tinh-gon',
            series, todayA: { nums: liveNums, gated: false }
        });
    });
}

async function buildGroupDailyAdvisor() {
    const adv = loadAdvisorDataSync();
    const rBm = await buildBestMethodsReport();
    const extractNums = (row) => uniqNums(
        row?.numbers || row?.all || row?.fullUnion || row?.union
        || row?.de?.numbers || row?.de?.betNumbers || row?.de?.pool
        || (row?.de?.vip18 ? [...(row.de.vip18 || []), ...(row.de.lot18 || [])] : null)
        || [...(row?.tierX3 || []), ...(row?.tierX2 || []), ...(row?.tierX1 || []), ...(row?.x3 || []), ...(row?.x2 || []), ...(row?.x1 || [])]
    );

    const coreDefs = [
        { key: 'triCoreDe', name: '🏆 Advisor · TriCore Đề (24s)', shortName: 'TriCore Đề 24s' },
        { key: 'deMarkovGapHazard', name: '🏆 Advisor · Đề Markov Hazard (~43s)', shortName: 'Markov Hazard' },
        { key: 'mirofishSwarm', name: '🏆 Advisor · MiroFish Swarm (~38s)', shortName: 'MiroFish Swarm' },
        { key: 'streakAwareDeAdvisor', name: '🏆 Advisor · Đề Streak Aware (~40s)', shortName: 'Streak Aware' },
        { key: 'pentaCoreDe', name: '🏆 Advisor · Đề Penta Core (~40s)', shortName: 'Penta Core' },
        { key: 'metaLearner', name: '🏆 Advisor · Đề Tinh Hoa MetaLearner', shortName: 'MetaLearner' },
        { key: 'dualMerge', name: '🏆 Advisor · Đề Gộp Tiêu Chuẩn (~35s)', shortName: 'Gộp Tiêu Chuẩn' },
        { key: 'adaptiveDualMerge', name: '🏆 Advisor · Đề Thích Ứng Alpha (~37s)', shortName: 'Thích Ứng Alpha' },
        { key: 'tripleMerge', name: '🏆 Advisor · Đề Tam Trụ (~36s)', shortName: 'Đề Tam Trụ' },
        { key: 'dePositionalGraphFlow', name: '🏆 Advisor · Cầu Đồ Thị Vị Trí (~43s)', shortName: 'Cầu Đồ Thị' },
        { key: 'semanticResonanceSuite', name: '🏆 Advisor · Cộng Hưởng Ngữ Nghĩa (36/40s)', shortName: 'Cộng Hưởng NN' }
    ];

    const compiled = [];
    for (const d of coreDefs) {
        const ledger = adv?.[d.key]?.settledLedger || [];
        const series = [];
        for (const row of ledger) {
            const nums = extractNums(row);
            const act = row.actualSpecial ?? row.actual;
            if (act == null || !nums.length) continue;
            const actStr = pad2(act);
            series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: !!(row.abstained || row.isAbstain) });
        }
        const lr = adv?.[d.key]?.latestRecommendation || {};
        const liveNums = extractNums(lr).length ? extractNums(lr) : uniqNums([...(lr.nums1 || []), ...(lr.nums2 || [])]);
        compiled.push(compileBaseToABC({
            baseId: `adv_${d.key}`, group: 'DAILY_ADVISOR', name: d.name, shortName: d.shortName,
            horizon: '2026 (299k)', route: '/daily-advisor', note: 'Phương pháp cốt lõi trên /daily-advisor',
            series, todayA: { nums: liveNums, gated: !!(lr.abstained || lr.isAbstain) }
        }));
    }

    const ensSubs = [
        { sub: 'goldenIntersection', name: '✨ Ensemble · Giao Thoa Vàng', shortName: 'Ens Giao Thoa Vàng' },
        { sub: 'shadowHalf', name: '✨ Ensemble · Shadow Half', shortName: 'Ens Shadow Half' },
        { sub: 'dailyAdvisor4Core', name: '✨ Ensemble · 4 Trụ Cốt Lõi', shortName: 'Ens 4 Trụ Core' },
        { sub: 'dailyAdvisorAll8', name: '✨ Ensemble · Gộp 8 Trụ', shortName: 'Ens Gộp 8 Trụ' },
        { sub: 'comprehensiveUnion', name: '✨ Ensemble · Hội Toàn Diện (~58s)', shortName: 'Ens Hội Toàn Diện' }
    ];
    for (const es of ensSubs) {
        const series = [];
        for (const row of (adv?.deResearchEnsemble?.settledLedger || [])) {
            const act = row.actualSpecial ?? row.actualStr;
            const rawN = row[es.sub]?.numbers || (Array.isArray(row[es.sub]) ? row[es.sub] : null);
            if (act == null || !rawN) continue;
            const nums = uniqNums(rawN);
            const actStr = pad2(act);
            series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: false });
        }
        const lrSub = adv?.deResearchEnsemble?.latestRecommendation?.[es.sub];
        const liveNums = uniqNums(lrSub?.numbers || (Array.isArray(lrSub) ? lrSub : []));
        compiled.push(compileBaseToABC({
            baseId: `advEns_${es.sub}`, group: 'DAILY_ADVISOR', name: es.name, shortName: es.shortName,
            horizon: '2026 (299k)', route: '/daily-advisor', note: 'Nhánh tổng hợp deResearchEnsemble',
            series, todayA: { nums: liveNums, gated: false }
        }));
    }

    const bmDefs = [
        { id: 'de_core_intersect', name: '👑 Best · Hạt Nhân Giao Thoa (TriCore ∩ 5AI)', shortName: 'Best Hạt Nhân ~3.5s' },
        { id: 'de_dynamic_governor', name: '👑 Best · Điều Chuyển Động (Skill/Thường)', shortName: 'Best Governor ~18s' },
        { id: 'de_tricore_pad2', name: '👑 Best · TriCore 24s PA D2', shortName: 'Best TriCore D2' },
        { id: 'de_consensus_union', name: '👑 Best · Đồng Thuận Nhị Trụ', shortName: 'Best Nhị Trụ' }
    ];
    for (const bd of bmDefs) {
        const series = [];
        for (const row of (rBm.dailyLedger || [])) {
            const o = row.methods?.[bd.id];
            if (!o || !Array.isArray(o.numbers)) continue;
            const nums = uniqNums(o.numbers);
            const actStr = pad2(row.actualSpecial);
            series.push({ date: row.date, sp: actStr, kA: nums.length, hitA: nums.includes(actStr), gated: !o.played });
        }
        const mObj = (rBm.methods || []).find(x => x.id === bd.id);
        const liveNums = extractNums(mObj?.today || {});
        compiled.push(compileBaseToABC({
            baseId: `bm_${bd.id}`, group: 'DAILY_ADVISOR', name: bd.name, shortName: bd.shortName,
            horizon: '2026 (342k)', route: '/daily-advisor', note: 'Nhóm Best Methods thực chiến 2026',
            series, todayA: { nums: liveNums, gated: mObj?.today?.played === false }
        }));
    }
    return compiled;
}

async function buildGroupDeParity() {
    const adv = loadAdvisorDataSync();
    const mLabels = {
        optimalHybrid: 'Quán Quân Hợp Nhất',
        streakReversion: 'Đảo Chuỗi Chẵn/Lẻ',
        deMarkovGapHazard: 'Markov Hazard',
        pentaCoreDe: 'Penta Core',
        systemConsensus: 'Đồng Thuận Hệ Thống',
        mirofishSwarm: 'MiroFish Swarm'
    };
    const ledger = adv?.deParityResearch?.settledLedger || [];
    const lrMethods = adv?.deParityResearch?.latestRecommendation?.methods || {};
    const compiled = [];

    for (const [mId, label] of Object.entries(mLabels)) {
        const sH = [], sT = [], sP = [];
        for (const row of ledger) {
            const o = row.methods?.[mId];
            if (!o) continue;
            const actStr = pad2(row.actualSpecial);
            if (o.predHead) sH.push({ date: row.date, sp: actStr, kA: 50, hitA: o.predHead === row.actualHead, gated: false });
            if (o.predTail) sT.push({ date: row.date, sp: actStr, kA: 50, hitA: o.predTail === row.actualTail, gated: false });
            if (o.predForm) sP.push({ date: row.date, sp: actStr, kA: 25, hitA: o.predForm === row.actualForm, gated: false });
        }
        const liveM = lrMethods[mId] || {};
        compiled.push(compileBaseToABC({
            baseId: `parH50_${mId}`, group: 'DE_PARITY', name: `⚖️ Đầu Chẵn/Lẻ (50s) · ${label}`, shortName: `Đầu 50s · ${label}`,
            horizon: '2026 (299k)', route: '/daily-advisor', note: 'Dự đoán Đầu Chẵn/Lẻ 50s (B đảo vì K=50s)',
            series: sH, todayA: { nums: liveM.predHead ? headParityNums(liveM.predHead) : [], gated: false }
        }));
        compiled.push(compileBaseToABC({
            baseId: `parT50_${mId}`, group: 'DE_PARITY', name: `⚖️ Đít Chẵn/Lẻ (50s) · ${label}`, shortName: `Đít 50s · ${label}`,
            horizon: '2026 (299k)', route: '/daily-advisor', note: 'Dự đoán Đít Chẵn/Lẻ 50s (B đảo vì K=50s)',
            series: sT, todayA: { nums: liveM.predTail ? tailParityNums(liveM.predTail) : [], gated: false }
        }));
        compiled.push(compileBaseToABC({
            baseId: `parP25_${mId}`, group: 'DE_PARITY', name: `⚖️ Cặp Chẵn/Lẻ (25s) · ${label}`, shortName: `Cặp 25s · ${label}`,
            horizon: '2026 (299k)', route: '/daily-advisor', note: 'Dự đoán bộ 25s (CC/CL/LC/LL) — A\'/C đánh 75s còn lại',
            series: sP, todayA: { nums: liveM.predForm ? pairFormNums(liveM.predForm) : [], gated: false }
        }));
    }
    return compiled;
}

async function buildGroupProbScore(ctx) {
    const { rawAll } = ctx;
    const rawMap = new Map(rawAll.map(r => [String(r.date).slice(0, 10), pad2(r.special)]));
    const cache = await loadJsonWithSupabaseFallback('cached_probability_score.json').catch(() => null);
    const recs = Array.isArray(cache?.records) ? cache.records.filter(r => r?.modelVersion === 'probability-score-v2') : [];
    recs.sort((a, b) => String(a.predictionDate).localeCompare(String(b.predictionDate)));

    const series30 = [];
    let latestRec = null;
    for (const r of recs) {
        latestRec = r;
        const dt = String(r.predictionDate || '').slice(0, 10);
        const sp = r.settled && r.actual != null ? pad2(r.actual) : rawMap.get(dt);
        if (!sp) continue;
        const nums = uniqNums(r.topNumbers || []);
        if (!nums.length) continue;
        series30.push({ date: dt, sp, kA: nums.length, hitA: nums.includes(sp), gated: false });
    }
    const liveNums = uniqNums(latestRec?.topNumbers || []);
    return [compileBaseToABC({
        baseId: 'prob_score_top30', group: 'PROB_SCORE',
        name: '📊 Điểm Xác Suất Score v2 · Top 30s', shortName: 'Điểm Xác Suất 30s',
        horizon: `Strict-PIT (${series30.length}k)`, route: '/probability-score',
        note: 'Top 30 số điểm xác suất cao nhất (A=30s · A\'/C=70s còn lại)',
        series: series30, todayA: { nums: liveNums, gated: false }
    })];
}

async function buildSingleGroup(groupId, ctx, force = false) {
    const cacheKey = `${groupId}:${ctx.N}:${ctx.latestDate}`;
    if (!force && _groupCache.has(cacheKey)) return _groupCache.get(cacheKey);
    let res = [];
    if (groupId === 'SMOOTH_3AXIS') res = await buildGroupSmooth3Axis(ctx);
    else if (groupId === 'AI5_LINEAR_20Y') res = await buildGroupAi5Linear20Y(ctx);
    else if (groupId === 'DAY_EDGE_COMB') res = await buildGroupDayEdgeComb();
    else if (groupId === 'DE_FUSION') res = await buildGroupDeFusion();
    else if (groupId === 'DE_TINH_GON') res = await buildGroupDeTinhGon();
    else if (groupId === 'DAILY_ADVISOR') res = await buildGroupDailyAdvisor();
    else if (groupId === 'DE_PARITY') res = await buildGroupDeParity();
    else if (groupId === 'PROB_SCORE') res = await buildGroupProbScore(ctx);
    _groupCache.set(cacheKey, res);
    return res;
}

/**
 * Main entry point for /api/de-abc-matrix?group=<GROUP_ID|ALL>&includeLedger=<0|1>
 */
async function getDeAbcUniversalReport(options = {}) {
    const reqGroup = String(options.group || 'ALL').toUpperCase();
    const force = !!options.force;
    const ctx = await loadOrderedRaw();

    const validGroupIds = GROUP_CATALOG.map(g => g.id);
    const targetGroups = (reqGroup === 'ALL' || !validGroupIds.includes(reqGroup)) ? validGroupIds : [reqGroup];
    // For single group, always include compact ledger; for ALL, omit per-base ledger unless explicitly asked to keep payload tiny!
    const includeLedger = options.includeLedger !== undefined ? !!options.includeLedger : (targetGroups.length === 1);

    const bases = [];
    const modes = [];
    const ledgers = {};
    for (const gId of targetGroups) {
        const compiled = await buildSingleGroup(gId, ctx, force);
        for (const item of compiled) {
            bases.push(item.base);
            modes.push(...item.modes);
            if (includeLedger) ledgers[item.base.baseId] = item.ledger;
        }
    }

    return {
        success: true,
        version: 'de-abc-universal-v1',
        payout: PAYOUT_84,
        latestDate: ctx.latestDate,
        latestSpecial: ctx.latestSpecial,
        targetDate: ctx.targetDate,
        totalDraws: ctx.N,
        requestedGroup: targetGroups.length === 1 ? targetGroups[0] : 'ALL',
        groups: GROUP_CATALOG,
        capOptions: CAP_OPTIONS,
        variants: VARIANT_META,
        baseCount: bases.length,
        modeCount: modes.length,
        bases,
        modes,
        ledgers: includeLedger ? ledgers : null
    };
}

module.exports = {
    getDeAbcUniversalReport,
    GROUP_CATALOG,
    VARIANT_META,
    CAP_OPTIONS
};
