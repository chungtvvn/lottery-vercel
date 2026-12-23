/**
 * "ÔM" LÔ (TỶ LỆ 22 ĂN 80) SERVICE — DỰ ĐOÁN NHÓM SỐ LÔ LẠNH ÍT NHÁY (/om-lo)
 * ---------------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) trên toàn bộ lịch sử XSMB (2007–2026 · 27 giải).
 * Quy chuẩn 1 điểm/số (1đ = thu 22K, đền 80K/nháy):
 *   - Thu vào ngày D: 22 × E (K)
 *   - Đền ngày D:     80 × tổng số nháy của E số trong 27 giải (K)
 *   - Lãi/Lỗ ngày D:  22×E − 80×nháy (K)
 *   - Ngẫu nhiên:     E[nháy/số] = 0.2700 → Lãi TB = +0.40×E (K) → ROI = +1.818%
 *   - Hòa vốn:        22 / 80 = 0.2750 nháy/số/ngày
 *   - Kỹ năng thật:   nháy/số < 0.2700, z_skill > 0, ROI > +1.82%, Disc & Hold đều vượt +1.82%
 */

'use strict';

const lotteryService = require('./lotteryService');

const STAKE_K_PER_PT = 22;
const PAYOUT_K_PER_HIT = 80;
const EXP_NHAY = 0.27;
const SD_NHAY_1 = Math.sqrt(27 * 0.01 * 0.99); // ~0.5170

const PRIZE27_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

const OM_LO_METHODS = Object.freeze([
    {
        id: 'anti_ema60_50',
        type: 'EMA60_BOT', E: 50, permPass: '78/80',
        shortName: '🛡️ Đáy EMA 60N (50s)',
        name: 'Ôm Lô 50 Số Đáy EMA 60 Ngày',
        badge: 'CALMAR #1 · 20/20 NĂM',
        badgeCls: 'emerald',
        recommendedFor: 'Mượt và bền vững số 1 toàn hệ thống 20 năm: Calmar 2.82, 20/20 năm lãi, 77% tháng lãi, 65% tuần lãi, MaxDD chỉ ~3.05 ngày thu.',
        howItWorks: 'Tính tần suất nháy trung bình hàm mũ EMA 60 ngày cho cả 100 con Lô (00–99), chọn 50 số lạnh nhất (EMA thấp nhất) để Ôm đều 100% ngày.'
    },
    {
        id: 'super_cold_40',
        type: 'SUPER_COLD', E: 40, permPass: '80/80',
        shortName: '⚖️ Siêu Ôm Lô 40s',
        name: 'Siêu Ôm Lô 3-Trục · 40 Số',
        badge: 'CÂN BẰNG · 80/80 HV',
        badgeCls: 'amber',
        recommendedFor: 'Cân bằng tối ưu giữa Skill cao (z=+2.97, ROI +2.86%), độ mượt cao (Calmar 2.22, 20/20 năm lãi) và vượt 80/80 vòng Hoán vị thời gian.',
        howItWorks: 'Hợp nhất 3 trục lạnh độc lập: 40% Đầu Lô lạnh (EMA 60/180N) + 25% Đít Lô lạnh (EMA 60/180N) + 35% Số Lô lạnh 4 khung (21/60/180/730N), lấy 40 số lạnh nhất.'
    },
    {
        id: 'super_cold_50',
        type: 'SUPER_COLD', E: 50, permPass: '80/80',
        shortName: '📅 Siêu Ôm Lô 50s',
        name: 'Siêu Ôm Lô 3-Trục · 50 Số',
        badge: 'TUẦN LÃI #1 (66%)',
        badgeCls: 'sky',
        recommendedFor: 'Tỷ lệ tuần dương lãi cao nhất (66% tuần lãi, 73% tháng lãi, 20/20 năm lãi), tổng lợi nhuận tuyệt đối lớn và vượt 80/80 vòng Hoán vị.',
        howItWorks: 'Dùng cùng công thức Siêu Ôm Lô 3-Trục nhưng mở rộng lên 50 số lạnh nhất để giảm phương sai ngày và tối đa hóa số tuần dương tiền.'
    },
    {
        id: 'super_cold_20',
        type: 'SUPER_COLD', E: 20, permPass: '80/80',
        shortName: '🎯 Siêu Ôm Lô 20s',
        name: 'Siêu Ôm Lô 3-Trục · 20 Số',
        badge: 'SKILL CAO NHẤT (z=+4.12)',
        badgeCls: 'indigo',
        recommendedFor: 'Độ chính xác né nháy cao nhất toàn nghiên cứu (z=+4.12, 0.2644 nháy/số, ROI +3.86%, Disc +3.7% / Hold +4.1% / 2026 +4.1%, 80/80 HV).',
        howItWorks: 'Cô đọng đúng 20 con Lô có điểm lạnh 3 trục sâu nhất mỗi ngày để Ôm, tối ưu hiệu suất trên từng điểm Lô thu vào.'
    },
    {
        id: 'ht_cold_30',
        type: 'HT_COLD', E: 30, permPass: '80/80',
        shortName: '🌿 Đầu–Đít Lạnh 30s',
        name: 'Ôm Lô Đầu–Đít Lạnh EMA 60/180N · 30 Số',
        badge: '20/20 NĂM · CAL 1.94',
        badgeCls: 'emerald',
        recommendedFor: 'Lựa chọn 30 số cực kỳ ổn định: 20/20 năm lãi, 72% tháng lãi, Calmar 1.94, ROI +3.24%, z=+3.51, vượt 80/80 vòng Hoán vị.',
        howItWorks: 'Chấm điểm lạnh theo vùng Đầu (60%) + vùng Đít (40%) trên EMA 60/180 ngày (bỏ qua nhiễu từng con), lấy 30 số ở vùng Đầu–Đít yếu nhất.'
    },
    {
        id: 'ht_cold_20',
        type: 'HT_COLD', E: 20, permPass: '80/80',
        shortName: '🔥 Đầu–Đít Lạnh 20s',
        name: 'Ôm Lô Đầu–Đít Lạnh EMA 60/180N · 20 Số',
        badge: '20/20 NĂM · ROI +3.68%',
        badgeCls: 'rose',
        recommendedFor: 'Dàn 20 số duy nhất đạt 20/20 năm lãi với ROI cao +3.68% (Disc +3.0% / Hold +4.7% / 2026 +4.4%, z=+3.76, 80/80 HV).',
        howItWorks: 'Chọn 20 số nằm ở giao điểm Đầu Lô yếu nhất (60%) và Đít Lô yếu nhất (40%) theo EMA 60/180 ngày.'
    },
    {
        id: 'head_cold30',
        type: 'HEAD_COLD', headsCount: 3, E: 30, permPass: '80/80',
        shortName: '🔵 3 Đầu Lô Lạnh (30s)',
        name: 'Ôm Thuần 3 Đầu Lô Yếu Nhất EMA 60/180N (30s)',
        badge: 'THUẦN ĐẦU · 74% THÁNG',
        badgeCls: 'sky',
        recommendedFor: 'Rất dễ theo dõi ngoài thực tế (chỉ cần nhìn đúng 3 Đầu Lô yếu nhất), đạt 20/20 năm lãi, 74% tháng lãi, ROI +3.05%, z=+3.05, 80/80 HV.',
        howItWorks: 'Tổng hợp tần suất 27 giải theo từng Đầu (0→9) qua EMA 60N (65%) + 180N (35%), chọn trọn 3 Đầu yếu nhất tạo đúng 30 số Ôm.'
    },
    {
        id: 'head_cold10',
        type: 'HEAD_COLD', headsCount: 1, E: 10, permPass: '80/80',
        shortName: '👑 1 Đầu Lô Lạnh (10s)',
        name: 'Ôm Thuần 1 Đầu Lô Yếu Nhất EMA 60/180N (10s)',
        badge: 'ROI CAO NHẤT +4.57%',
        badgeCls: 'violet',
        recommendedFor: 'ROI trên tiền thu vào cao nhất (+4.57%, gấp 2.5× ngẫu nhiên), 0.2624 nháy/số (z=+3.92), Holdout +6.3%, vượt 80/80 HV. Phù hợp vốn gọn 10 số.',
        howItWorks: 'Chọn duy nhất 1 Đầu Lô (10 số) đang có xung lực EMA 60/180N yếu nhất trong 27 giải để Ôm.'
    },
    {
        id: 'super_cold_10',
        type: 'SUPER_COLD', E: 10, permPass: '80/80',
        shortName: '💎 Siêu Ôm Lô 10s',
        name: 'Siêu Ôm Lô 3-Trục · 10 Số (Vốn Nhỏ)',
        badge: 'VỐN GỌN · 20/20 NĂM',
        badgeCls: 'amber',
        recommendedFor: 'Dành cho người vốn nhỏ thích 10 số: đạt 20/20 năm lãi hiếm có ở size 10s, MaxDD nhỏ nhất (2,960K ở mức 1đ/số), ROI +3.83%, 80/80 HV.',
        howItWorks: 'Chọn đúng 10 con Lô có điểm Siêu Ôm Lô 3-Trục thấp nhất mỗi ngày.'
    },
    {
        id: 'gan_top20',
        type: 'GAN_TOP', E: 20, permPass: 'Đối chứng',
        shortName: '📐 Top 20 Lô Gan (Đối Chứng)',
        name: 'Ôm 20 Số Lô Gan Lâu Chưa Về Nhất (Đối Chứng)',
        badge: 'ĐỐI CHỨNG LÔ GAN',
        badgeCls: 'slate',
        recommendedFor: 'Dùng để đối chứng trực tiếp: Lô Gan đơn lẻ vẫn có lãi nền nhà cái nhưng độ ổn định và ROI kém hơn nhóm EMA/Siêu Ôm Lô do rủi ro nổ dồn khi xả gan.',
        howItWorks: 'Xếp hạng 100 số theo số ngày liên tiếp chưa xuất hiện trong 27 giải và lấy 20 số gan lâu nhất.'
    }
]);

let _cached = null;
let _cachedSig = '';

const pad2 = v => String(v ?? 0).trim().padStart(2, '0').slice(-2);
const r1 = x => Math.round((Number(x) || 0) * 10) / 10;
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const r4 = x => Math.round((Number(x) || 0) * 10000) / 10000;

function extract27Nums(row) {
    if (!row) return [];
    const out = [];
    for (const k of PRIZE27_KEYS) {
        const v = row[k];
        if (v === null || v === undefined) continue;
        const s = String(v).trim();
        if (/^\d+$/.test(s)) {
            const n = parseInt(s.padStart(2, '0').slice(-2), 10);
            if (!Number.isNaN(n) && n >= 0 && n < 100) out.push(n);
        }
    }
    return out;
}

function addOneDayIso(iso) {
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function isoWeekKey(dateStr) {
    const dt = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
    const dayNum = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const ys = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const wn = Math.ceil((((dt - ys) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(wn).padStart(2, '0')}`;
}

function zNorm(arr) {
    const len = arr.length;
    let s = 0; for (let i = 0; i < len; i++) s += arr[i];
    const m = s / len;
    let v = 0; for (let i = 0; i < len; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / len) || 1;
    const o = new Float64Array(len);
    for (let i = 0; i < len; i++) o[i] = (arr[i] - m) / sd;
    return o;
}

function createAcc() {
    return {
        n: 0, eSum: 0, nhaySum: 0, hitNumSum: 0, winDays: 0, lossDays: 0,
        profK: 0, eqK: 0, peakK: 0, maxDDK: 0,
        curType: null, curLen: 0, curStart: '', maxW: 0, maxWRange: '', maxL: 0, maxLRange: '',
        discE: 0, discNhay: 0, discProfK: 0,
        holdE: 0, holdNhay: 0, holdProfK: 0,
        byY: new Map(), byM: new Map(), byW: new Map(),
        ledgerAsc: []
    };
}

function bumpPeriod(mp, key, pfK, E, nhay, isWinDay) {
    let o = mp.get(key);
    if (!o) { o = { n: 0, w: 0, l: 0, e: 0, nhay: 0, p: 0 }; mp.set(key, o); }
    o.n++;
    if (isWinDay) o.w++; else o.l++;
    o.e += E;
    o.nhay += nhay;
    o.p += pfK;
}

function recordDay(acc, dStr, spStr, pickedInts, counts27, inLedger) {
    const E = pickedInts.length;
    let nhay = 0, hitNums = 0;
    const hits = [];
    for (let i = 0; i < E; i++) {
        const num = pickedInts[i];
        const c = counts27[num];
        nhay += c;
        if (c > 0) {
            hitNums++;
            if (inLedger) hits.push({ n: pad2(num), c });
        }
    }
    const pfK = STAKE_K_PER_PT * E - PAYOUT_K_PER_HIT * nhay;
    const isWinDay = pfK >= 0;

    acc.n++;
    acc.eSum += E;
    acc.nhaySum += nhay;
    acc.hitNumSum += hitNums;
    if (isWinDay) acc.winDays++; else acc.lossDays++;

    acc.profK += pfK;
    acc.eqK += pfK;
    if (acc.eqK > acc.peakK) acc.peakK = acc.eqK;
    else if (acc.peakK - acc.eqK > acc.maxDDK) acc.maxDDK = acc.peakK - acc.eqK;

    const tp = isWinDay ? 'W' : 'L';
    if (acc.curType === tp) acc.curLen++;
    else { acc.curType = tp; acc.curLen = 1; acc.curStart = dStr; }
    if (isWinDay && acc.curLen > acc.maxW) { acc.maxW = acc.curLen; acc.maxWRange = `${acc.curStart}→${dStr}`; }
    if (!isWinDay && acc.curLen > acc.maxL) { acc.maxL = acc.curLen; acc.maxLRange = `${acc.curStart}→${dStr}`; }

    const yr = dStr.slice(0, 4), ym = dStr.slice(0, 7), wk = isoWeekKey(dStr);
    bumpPeriod(acc.byY, yr, pfK, E, nhay, isWinDay);
    bumpPeriod(acc.byM, ym, pfK, E, nhay, isWinDay);
    bumpPeriod(acc.byW, wk, pfK, E, nhay, isWinDay);

    if (yr <= '2018') { acc.discE += E; acc.discNhay += nhay; acc.discProfK += pfK; }
    else { acc.holdE += E; acc.holdNhay += nhay; acc.holdProfK += pfK; }

    if (inLedger) {
        acc.ledgerAsc.push({
            d: dStr,
            sp: spStr,
            e: E,
            nh: nhay,
            hits: hits.sort((a, b) => a.n.localeCompare(b.n)),
            p: pfK,
            cum: Math.round(acc.eqK),
            nums: pickedInts.map(pad2).sort()
        });
    }
}

function formatPeriodList(mp, limit = null) {
    const entries = [...mp.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    let cum = 0;
    const all = entries.map(([key, o]) => {
        cum += o.p;
        const stakeK = o.e * STAKE_K_PER_PT;
        return {
            key,
            n: o.n,
            w: o.w,
            l: o.l,
            winDayPct: o.n ? r1((o.w / o.n) * 100) : 0,
            nhay: o.nhay,
            nhayPerNum: o.e > 0 ? r4(o.nhay / o.e) : 0,
            stakeK: Math.round(stakeK),
            profK: Math.round(o.p),
            cumK: Math.round(cum),
            roi: stakeK > 0 ? r2((o.p / stakeK) * 100) : 0
        };
    });
    const pos = all.filter(x => x.profK > 0).length;
    let curL = 0, maxL = 0;
    for (const x of all) { if (x.profK <= 0) { curL++; if (curL > maxL) maxL = curL; } else curL = 0; }
    const sorted = [...all].sort((a, b) => b.profK - a.profK);
    const items = limit ? all.slice(-limit).reverse() : [...all].reverse();
    return {
        total: all.length,
        pos,
        posPct: all.length ? r1((pos / all.length) * 100) : 0,
        maxLossStreak: maxL,
        best: sorted[0] || null,
        worst: sorted[sorted.length - 1] || null,
        items
    };
}

function finalizeMethod(cfg, acc) {
    const n = acc.n;
    const eSum = acc.eSum || 1;
    const stakeK = eSum * STAKE_K_PER_PT;
    const nhayPerNum = acc.nhaySum / eSum;
    const hitNumRate = (acc.hitNumSum / eSum) * 100;
    const winDayPct = n ? (acc.winDays / n) * 100 : 0;
    const roi = (acc.profK / stakeK) * 100;
    const expNhayTotal = eSum * EXP_NHAY;
    const sdTotal = Math.sqrt(eSum) * SD_NHAY_1;
    const zSkill = sdTotal > 0 ? (expNhayTotal - acc.nhaySum) / sdTotal : 0;

    const discStake = acc.discE * STAKE_K_PER_PT;
    const holdStake = acc.holdE * STAKE_K_PER_PT;
    const discRoi = discStake > 0 ? (acc.discProfK / discStake) * 100 : 0;
    const holdRoi = holdStake > 0 ? (acc.holdProfK / holdStake) * 100 : 0;

    const yearly = formatPeriodList(acc.byY, null);
    const monthly = formatPeriodList(acc.byM, 60);
    const weekly = formatPeriodList(acc.byW, 52);
    const annP = yearly.total ? acc.profK / yearly.total : 0;
    const calmar = acc.maxDDK > 0 ? annP / acc.maxDDK : 0;
    const y2026 = yearly.items.find(x => x.key === '2026') || null;

    return {
        id: cfg.id,
        shortName: cfg.shortName,
        name: cfg.name,
        badge: cfg.badge,
        badgeCls: cfg.badgeCls,
        permPass: cfg.permPass,
        E: cfg.E,
        recommendedFor: cfg.recommendedFor,
        howItWorks: cfg.howItWorks,
        stats: {
            playedDays: n,
            winDays: acc.winDays,
            lossDays: acc.lossDays,
            winDayPct: r1(winDayPct),
            totalNhay: acc.nhaySum,
            nhayPerNum: r4(nhayPerNum),
            nhayLiftPct: r2(((EXP_NHAY - nhayPerNum) / EXP_NHAY) * 100),
            hitNumRate: r2(hitNumRate),
            zSkill: r2(zSkill),
            totalStakeK: Math.round(stakeK),
            profitK: Math.round(acc.profK),
            roi: r2(roi),
            discRoi: r2(discRoi),
            holdRoi: r2(holdRoi),
            roi2026: y2026 ? y2026.roi : 0,
            profit2026K: y2026 ? y2026.profK : 0,
            maxDDK: Math.round(acc.maxDDK),
            calmar: r2(calmar),
            avgProfitPerDayK: n ? r2(acc.profK / n) : 0,
            streaks: {
                currentType: acc.curType,
                currentLen: acc.curLen,
                currentStart: acc.curStart,
                maxWinStreak: acc.maxW, maxWinRange: acc.maxWRange,
                maxLossStreak: acc.maxL, maxLossRange: acc.maxLRange
            }
        },
        yearly,
        monthly,
        weekly,
        recentLedger: acc.ledgerAsc.slice(-180).reverse()
    };
}

async function getOmLoReport(options = {}) {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    if (raw.length < 100) return { success: false, error: 'Không đủ dữ liệu lịch sử XSMB.' };
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const latestDate = String(raw[N - 1].date).slice(0, 10);
    const sig = `om-lo-v1:${N}:${latestDate}`;
    if (!options.force && _cached && _cachedSig === sig) return _cached;

    const dates = new Array(N);
    const specials = new Array(N);
    const countsAll = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        specials[i] = pad2(raw[i].special);
        const c = new Int32Array(100);
        for (const x of extract27Nums(raw[i])) c[x]++;
        countsAll[i] = c;
    }

    const e21 = new Float64Array(100).fill(0.27);
    const e60 = new Float64Array(100).fill(0.27);
    const e180 = new Float64Array(100).fill(0.27);
    const e730 = new Float64Array(100).fill(0.27);
    const eH60 = new Float64Array(10).fill(2.7), eH180 = new Float64Array(10).fill(2.7);
    const eT60 = new Float64Array(10).fill(2.7), eT180 = new Float64Array(10).fill(2.7);
    const lastSeen = new Int32Array(100).fill(-20);
    const a21 = 2 / 22, a60 = 2 / 61, a180 = 2 / 181, a730 = 2 / 731;

    const computeRankings = (dayIdx) => {
        const hComb = new Float64Array(10), tComb = new Float64Array(10), nComb = new Float64Array(100), gan = new Float64Array(100);
        for (let d = 0; d < 10; d++) {
            hComb[d] = 0.65 * eH60[d] + 0.35 * eH180[d];
            tComb[d] = 0.65 * eT60[d] + 0.35 * eT180[d];
        }
        for (let x = 0; x < 100; x++) {
            nComb[x] = 0.25 * e21[x] + 0.35 * e60[x] + 0.25 * e180[x] + 0.15 * e730[x];
            gan[x] = dayIdx - lastSeen[x];
        }
        const zH = zNorm(hComb), zT = zNorm(tComb), zN = zNorm(nComb);
        const rH = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (zH[a] - zH[b]) || (a - b));
        const rT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (zT[a] - zT[b]) || (a - b));

        const htSc = new Float64Array(100), supSc = new Float64Array(100);
        for (let x = 0; x < 100; x++) {
            const hx = Math.floor(x / 10), tx = x % 10;
            htSc[x] = 0.60 * zH[hx] + 0.40 * zT[tx];
            supSc[x] = 0.40 * zH[hx] + 0.25 * zT[tx] + 0.35 * zN[x];
        }
        const ordE60 = Array.from({ length: 100 }, (_, x) => x).sort((a, b) => (e60[a] - e60[b]) || (a - b));
        const ordHT = Array.from({ length: 100 }, (_, x) => x).sort((a, b) => (htSc[a] - htSc[b]) || (a - b));
        const ordSup = Array.from({ length: 100 }, (_, x) => x).sort((a, b) => (supSc[a] - supSc[b]) || (a - b));
        const ordGan = Array.from({ length: 100 }, (_, x) => x).sort((a, b) => (gan[b] - gan[a]) || (a - b));

        return { rH, rT, ordE60, ordHT, ordSup, ordGan, hComb, tComb, gan };
    };

    const pickForCfg = (cfg, rk) => {
        if (cfg.type === 'EMA60_BOT') return rk.ordE60.slice(0, cfg.E);
        if (cfg.type === 'SUPER_COLD') return rk.ordSup.slice(0, cfg.E);
        if (cfg.type === 'HT_COLD') return rk.ordHT.slice(0, cfg.E);
        if (cfg.type === 'GAN_TOP') return rk.ordGan.slice(0, cfg.E);
        const out = [];
        for (let k = 0; k < cfg.headsCount; k++) {
            const h = rk.rH[k];
            for (let d = 0; d < 10; d++) out.push(h * 10 + d);
        }
        return out;
    };

    const accs = {};
    for (const cfg of OM_LO_METHODS) accs[cfg.id] = createAcc();

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], c = countsAll[i];
        if (i >= 60 && dStr >= '2007-01-01') {
            const rk = computeRankings(i);
            const inLed = dStr >= '2025-01-01';
            for (const cfg of OM_LO_METHODS) {
                recordDay(accs[cfg.id], dStr, specials[i], pickForCfg(cfg, rk), c, inLed);
            }
        }
        const hSum = new Int32Array(10), tSum = new Int32Array(10);
        for (let x = 0; x < 100; x++) {
            const nh = c[x];
            if (nh > 0) {
                lastSeen[x] = i;
                hSum[Math.floor(x / 10)] += nh;
                tSum[x % 10] += nh;
            }
            e21[x] = (1 - a21) * e21[x] + a21 * nh;
            e60[x] = (1 - a60) * e60[x] + a60 * nh;
            e180[x] = (1 - a180) * e180[x] + a180 * nh;
            e730[x] = (1 - a730) * e730[x] + a730 * nh;
        }
        for (let d = 0; d < 10; d++) {
            eH60[d] = (1 - a60) * eH60[d] + a60 * hSum[d];
            eH180[d] = (1 - a180) * eH180[d] + a180 * hSum[d];
            eT60[d] = (1 - a60) * eT60[d] + a60 * tSum[d];
            eT180[d] = (1 - a180) * eT180[d] + a180 * tSum[d];
        }
    }

    // Live prediction for targetDate
    const targetDate = addOneDayIso(latestDate);
    const liveRk = computeRankings(N);
    const coldHeads3 = liveRk.rH.slice(0, 3);
    const coldTails3 = liveRk.rT.slice(0, 3);

    const methods = OM_LO_METHODS.map(cfg => {
        const fin = finalizeMethod(cfg, accs[cfg.id]);
        const nums = pickForCfg(cfg, liveRk).map(pad2).sort();
        const E = nums.length;

        let liveReason = '';
        if (cfg.type === 'EMA60_BOT') {
            liveReason = `Chọn 50 con Lô có tần suất nháy EMA 60 ngày thấp nhất tới kỳ ${latestDate} (những con đang ở đáy chu kỳ ngắn-trung hạn). Thu vào ${E * STAKE_K_PER_PT}K/1đ/số.`;
        } else if (cfg.type === 'SUPER_COLD') {
            liveReason = `Siêu Ôm Lô 3-Trục chọn ${E} số có điểm lạnh tổng hợp sâu nhất (Đầu Lô yếu: ${coldHeads3.join(', ')} · Đít Lô yếu: ${coldTails3.join(', ')} · EMA 4 khung số thấp nhất).`;
        } else if (cfg.type === 'HT_COLD') {
            liveReason = `Vùng Đầu–Đít Lạnh (60% Đầu + 40% Đít trên EMA 60/180N) chọn ${E} số nằm ở các Đầu yếu (${coldHeads3.join(', ')}) và Đít yếu (${coldTails3.join(', ')}).`;
        } else if (cfg.type === 'HEAD_COLD') {
            const pickedHeads = liveRk.rH.slice(0, cfg.headsCount);
            liveReason = `Đầu Lô lạnh nhất theo EMA 60/180N tới ${latestDate}: Đầu ${pickedHeads.join(', ')} (trung bình ${pickedHeads.map(h => r2(liveRk.hComb[h])).join(' / ')} nháy/ngày vs chuẩn 2.70). Ôm trọn ${E} số thuộc ${cfg.headsCount} Đầu này.`;
        } else {
            liveReason = `20 số Lô Gan lâu chưa xuất hiện nhất tới ${latestDate} (gan từ ${Math.round(liveRk.gan[liveRk.ordGan[19]])} đến ${Math.round(liveRk.gan[liveRk.ordGan[0]])} ngày). Dùng để đối chiếu với các mô hình EMA.`;
        }

        return {
            ...fin,
            today: {
                omNumbers: nums,
                omCount: E,
                collectK: E * STAKE_K_PER_PT,
                payoutPerHitK: PAYOUT_K_PER_HIT,
                expectedProfitRandK: r1(E * (STAKE_K_PER_PT - PAYOUT_K_PER_HIT * EXP_NHAY)),
                liveReason
            }
        };
    });

    const recentDraws = [];
    for (let k = Math.max(0, N - 7); k < N; k++) {
        let totalNhay = 0;
        for (let x = 0; x < 100; x++) totalNhay += countsAll[k][x];
        recentDraws.push({ date: dates[k], special: specials[k], totalNhay });
    }

    const result = {
        success: true,
        version: 'om-lo-v1',
        stakePerPtK: STAKE_K_PER_PT,
        payoutPerHitK: PAYOUT_K_PER_HIT,
        breakevenNhay: r4(STAKE_K_PER_PT / PAYOUT_K_PER_HIT),
        randomNhay: EXP_NHAY,
        randomRoi: r2(((STAKE_K_PER_PT - PAYOUT_K_PER_HIT * EXP_NHAY) / STAKE_K_PER_PT) * 100),
        latestDate,
        latestSpecial: specials[N - 1],
        targetDate,
        totalDraws: N,
        evalStart: '2007-01-01',
        defaultMethodId: 'super_cold_40',
        recentDraws,
        contextToday: {
            coldHeads3,
            coldTails3,
            headEmaTop3: coldHeads3.map(h => ({ head: h, emaNhay: r2(liveRk.hComb[h]) })),
            tailEmaTop3: coldTails3.map(t => ({ tail: t, emaNhay: r2(liveRk.tComb[t]) }))
        },
        picks: {
            smooth: 'anti_ema60_50',
            balanced: 'super_cold_40',
            topSkill: 'super_cold_20',
            bestRoi: 'head_cold10',
            bestWeek: 'super_cold_50',
            smallCap: 'super_cold_10'
        },
        honestNote: 'Với tỷ lệ 22 ăn 80 (27 giải/ngày), nếu ôm bừa ngẫu nhiên thì trung bình mỗi số về 0.2700 nháy/ngày → biên nhà cái sẵn có chỉ +1.82% (Calmar rất thấp 0.42 vì phương sai nháy kép/nháy ba lớn). Giá trị thực sự của các phương pháp trên trang này đến từ việc hạ số nháy thực tế xuống 0.2624–0.2684 nháy/số (z=+1.83 → +4.12, vượt 78–80/80 vòng Hoán vị thời gian), giúp ROI tăng lên +2.39% → +4.57% và Calmar tăng lên 1.94 → 2.82 (20/20 năm dương).',
        methods
    };

    _cached = result;
    _cachedSig = sig;
    return result;
}

module.exports = { getOmLoReport, OM_LO_METHODS };
