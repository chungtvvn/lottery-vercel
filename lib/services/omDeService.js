/**
 * "ÔM" ĐỀ (< 36 SỐ) SERVICE — DỰ ĐOÁN CÁC CON ĐỀ KHÔNG VỀ (/om-de)
 * ---------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1) trên toàn bộ lịch sử XSMB (2007–2026).
 * Tỷ lệ duy nhất: 1 ăn 84 (phía Ôm bảng / dự đoán KHÔNG về):
 *   - Thu vào: E × 1M (với 1 <= E <= 35, bắt buộc dưới 36 số)
 *   - Nếu ĐB KHÔNG về trong E số (Ôm THẮNG): Lãi = +E M (ăn trọn tiền ôm)
 *   - Nếu ĐB về đúng 1 số trong E (Ôm THUA):  Lỗ  = E - 84 M (đền 84M trừ E triệu thu vào)
 *   - Mốc ngẫu nhiên (baseline nhà cái):     WR = (100 - E)%, ROI trên tiền ôm = +16.0%
 *   - Kỹ năng thực (True Skill):             missRate > (100 - E)%, z_miss > 0, ROI_E > +16.0%
 */

'use strict';

const lotteryService = require('./lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('./basicLinearStreakSignalService');

const PAYOUT_84 = 84;
const MAX_OM_COUNT = 35; // Bắt buộc < 36 số

const OM_METHODS = Object.freeze([
    {
        id: 'super_om_35_t65',
        type: 'SUPER_OM', E: 35, gate: 'T65',
        shortName: '👑 Siêu Ôm 35s (T65)',
        name: 'Siêu Ôm 35 Số · Top 65% Biên Tách',
        badge: 'CÂN BẰNG · SKILL #2',
        badgeCls: 'amber',
        recommendedFor: 'Cân bằng hoàn hảo giữa Skill thật cao (+1.65%, z=+2.38), Drawdown thấp nhất nhóm top & ROI vốn rủi ro cao nhất (+14.3%).',
        howItWorks: 'Hợp nhất 58% rủi ro 3-Trục (Đầu + Đít + Tổng Đa Khung EMA) + 24% điểm rủi ro Linear Bayesian Log-Survival v2 + 18% Đít Nóng EMA/Bùng nổ 4N + phạt nhẹ số vừa về kỳ trước (D−1). Chỉ Ôm trong Top 65% ngày có biên phân tách 3 trục rõ ràng nhất (lướt 730 ngày Strict-PIT).'
    },
    {
        id: 'super_om_30_t65',
        type: 'SUPER_OM', E: 30, gate: 'T65',
        shortName: '🎯 Siêu Ôm 30s (T65)',
        name: 'Siêu Ôm 30 Số · Top 65% Biên Tách',
        badge: 'SKILL CAO NHẤT',
        badgeCls: 'indigo',
        recommendedFor: 'Tốt nhất nếu bạn ưu tiên độ chính xác dự đoán không về cao nhất so với ngẫu nhiên (z=+2.45, +1.64% vượt NN, 2026: +41.9%).',
        howItWorks: 'Cùng công thức Siêu Ôm đa trục nhưng cô đọng đúng 30 số có xác suất về thấp nhất vào Top 65% ngày có biên tách cao. Mỗi ngày thắng +30M, thua -54M.'
    },
    {
        id: 'pure_hot_tail3_30',
        type: 'HOT_TAIL', cT: 3, E: 30, gate: 'ALL',
        shortName: '🛡️ Ôm 3 Đít Nóng (30s)',
        name: 'Ôm Thuần 3 Đít Nóng EMA & Bùng Nổ 4N (30s · 100% kỳ)',
        badge: 'BỀN VỮNG NHẤT',
        badgeCls: 'emerald',
        recommendedFor: 'Bền vững số 1 toàn lịch sử 20 năm: Calmar 3.26, 20/20 năm lãi, 81.3% tháng lãi, chơi đều 100% ngày và rất dễ theo dõi (chỉ cần nhìn 3 chữ số Đít).',
        howItWorks: 'Tính độ nóng Đa Khung EMA (5/30 + 7/60 + 10/90) kết hợp tần suất bùng nổ 4 ngày gần nhất cho 10 chữ số Đít (0→9). Chọn 3 Đít nóng nhất (quá nhiệt, dễ hạ nhiệt/nghỉ ở kỳ tới) → tạo đúng 30 số Ôm mỗi ngày.'
    },
    {
        id: 'super_om_35_all',
        type: 'SUPER_OM', E: 35, gate: 'ALL',
        shortName: '💰 Siêu Ôm 35s (100%)',
        name: 'Siêu Ôm 35 Số · Chơi 100% Kỳ',
        badge: 'PROFIT CAO NHẤT',
        badgeCls: 'rose',
        recommendedFor: 'Tối đa hóa tổng lợi nhuận tuyệt đối (+43.6 Tỷ / 20 năm ở mức 1M/số) nhờ tối ưu cả số lượng ôm (35s) lẫn tần suất chơi (100% kỳ).',
        howItWorks: 'Lấy đúng 35 số có điểm Siêu Ôm cao nhất (xác suất nổ thấp nhất) mỗi ngày không lọc biên. Đổi lại tỷ lệ vượt ngẫu nhiên nhẹ hơn bản T65 (+0.55%, z=+0.99).'
    },
    {
        id: 'super_om_25_all',
        type: 'SUPER_OM', E: 25, gate: 'ALL',
        shortName: '📅 Siêu Ôm 25s (100%)',
        name: 'Siêu Ôm 25 Số · Chơi 100% Kỳ',
        badge: 'TUẦN LÃI CAO NHẤT',
        badgeCls: 'sky',
        recommendedFor: 'Tỷ lệ tuần dương lãi cao nhất (77.7% tuần lãi, 79.2% tháng lãi), MaxDD rất thấp (~631M), phù hợp người thích dòng tiền về đều mỗi tuần.',
        howItWorks: 'Chọn đúng 25 số rủi ro nổ thấp nhất từ mô hình Siêu Ôm mỗi ngày. Mỗi ngày thắng +25M (tỉ lệ ~75.7%), thua -59M.'
    },
    {
        id: 'super_om_25_t65',
        type: 'SUPER_OM', E: 25, gate: 'T65',
        shortName: '⚡ Siêu Ôm 25s (T65)',
        name: 'Siêu Ôm 25 Số · Top 65% Biên Tách',
        badge: 'ROI TIỀN ÔM +20.7%',
        badgeCls: 'violet',
        recommendedFor: 'Độ tinh lọc cao: WR 76.41% (+1.41%, z=+2.24), ROI trên tiền ôm đạt +20.7% (Discovery +20.3% / Holdout +21.4%, 2026: +48.9%).',
        howItWorks: 'Lấy 25 số Siêu Ôm nhưng chỉ ra kèo vào Top 65% ngày có biên phân tách 3 trục rõ ràng nhất.'
    },
    {
        id: 'tri_om_35_all',
        type: 'TRIAXIS', E: 35, gate: 'ALL',
        shortName: '🔥 3-Trục Ôm 35s (100%)',
        name: 'Đề 3 Trục Đáy · Ôm 35 Số (100% kỳ)',
        badge: 'PROFIT #2 · CAL 2.92',
        badgeCls: 'rose',
        recommendedFor: 'Lựa chọn Profit cao #2 (+43.4 Tỷ) với MaxDD thấp hơn Siêu Ôm 35s (742M vs 868M) và Calmar 2.92.',
        howItWorks: 'Dùng đúng hệ chấm điểm 3 trục trực giao của /smooth-de-184 (Đầu × Đít × Tổng Đa Khung + Bayes20), lấy 35 số đứng CUỐI BẢNG (điểm thấp nhất) để Ôm.'
    },
    {
        id: 'tri_om_30_all',
        type: 'TRIAXIS', E: 30, gate: 'ALL',
        shortName: '🌿 3-Trục Ôm 30s (100%)',
        name: 'Đề 3 Trục Đáy · Ôm 30 Số (100% kỳ)',
        badge: 'THÁNG LÃI 80.4%',
        badgeCls: 'emerald',
        recommendedFor: 'Cực kỳ êm ái (80.4% tháng lãi, 20/20 năm lãi, Calmar 2.52), là bản 3-Trục chuẩn 30 số dễ phân bổ vốn.',
        howItWorks: 'Lấy 30 số đứng cuối bảng xếp hạng 3-Trục (Đầu yếu + Đít nóng/lặp + Tổng nguội) để Ôm mỗi ngày.'
    },
    {
        id: 'tri_om_20_t50',
        type: 'TRIAXIS', E: 20, gate: 'T50',
        shortName: '💎 3-Trục Ôm 20s (T50)',
        name: 'Đề 3 Trục Đáy · Ôm 20 Số (Top 50%)',
        badge: 'ROI_E CAO NHẤT +21.4%',
        badgeCls: 'violet',
        recommendedFor: 'Tối đa hóa hiệu suất trên từng đồng tiền Ôm (+21.4% ROI_E, WR 81.30% vs 80.0%, z=+1.96, 2026: +45.3%).',
        howItWorks: 'Chỉ vào lệnh ở Top 50% ngày biên 3 trục mạnh nhất, chọn 20 số yếu nhất để Ôm. Mỗi ngày thắng +20M, thua -64M.'
    },
    {
        id: 'lin_bayes_20',
        type: 'LIN_BAYES20', E: 20, gate: 'ALL',
        shortName: '📐 Linear Bayes20 (20s)',
        name: 'Ôm 20 Số Linear Bayesian Log-Survival v2',
        badge: 'ĐỐI CHỨNG CHUẨN',
        badgeCls: 'slate',
        recommendedFor: 'Dùng làm mốc đối chứng thuần chuỗi tuyến tính (không dùng EMA 3 trục). Tỉ lệ không về ổn định quanh mốc 80–80.5%.',
        howItWorks: 'Thuật toán Bayesian Log-Survival v2 theo dõi hàng chục chuỗi tuyến tính (Chạm, Bộ Đề, Tổng TT, Kép, Chia 3, Lặp/Lộn) và chọn ra 20 số có xác suất về thấp nhất mỗi ngày.'
    }
]);

let _cached = null;
let _cachedSig = '';

const pad2 = v => String(v ?? 0).trim().slice(-2).padStart(2, '0');
const r1 = x => Math.round((Number(x) || 0) * 10) / 10;
const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const r3 = x => Math.round((Number(x) || 0) * 1000) / 1000;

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

function zNorm10(arr) {
    let s = 0; for (let i = 0; i < 10; i++) s += arr[i];
    const m = s / 10;
    let v = 0; for (let i = 0; i < 10; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 10) || 1;
    const o = new Float64Array(10);
    for (let i = 0; i < 10; i++) o[i] = (arr[i] - m) / sd;
    return o;
}

function zNorm100(arr) {
    let s = 0; for (let i = 0; i < 100; i++) s += arr[i];
    const m = s / 100;
    let v = 0; for (let i = 0; i < 100; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / 100) || 1;
    const o = new Float64Array(100);
    for (let i = 0; i < 100; i++) o[i] = (arr[i] - m) / sd;
    return o;
}

const rankAsc10 = a => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((x, y) => (a[x] - a[y]) || (x - y));
const rankDesc100 = a => Array.from({ length: 100 }, (_, i) => i).sort((x, y) => (a[y] - a[x]) || (x - y));

class RollingQuantile {
    constructor(maxLen = 730) { this.maxLen = maxLen; this.buf = []; }
    push(v) { this.buf.push(v); if (this.buf.length > this.maxLen) this.buf.shift(); }
    quantile(q) {
        if (this.buf.length < 30) return -Infinity;
        const s = [...this.buf].sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
    }
}

function createAcc() {
    return {
        totalDays: 0, n: 0, skipped: 0, wins: 0, losses: 0,
        eSum: 0, riskSum: 0, expWinSum: 0, varSum: 0,
        prof: 0, eq: 0, peak: 0, maxDD: 0,
        curType: null, curLen: 0, curStart: '', maxW: 0, maxWRange: '', maxL: 0, maxLRange: '',
        discN: 0, discW: 0, discE: 0, discP: 0, discExp: 0, discVar: 0,
        holdN: 0, holdW: 0, holdE: 0, holdP: 0, holdExp: 0, holdVar: 0,
        byY: new Map(), byM: new Map(), byW: new Map(),
        ledgerDesc: []
    };
}

function bumpPeriod(mp, key, win, E, pf) {
    let o = mp.get(key);
    if (!o) { o = { n: 0, w: 0, l: 0, e: 0, risk: 0, p: 0 }; mp.set(key, o); }
    o.n++; if (win) o.w++; else o.l++;
    o.e += E; o.risk += (PAYOUT_84 - E); o.p += pf;
}

function recordDay(acc, dStr, spStr, omNums, gatePassed, recordInLedger) {
    acc.totalDays++;
    const E = omNums.length;
    if (!gatePassed || E <= 0 || E > MAX_OM_COUNT) {
        acc.skipped++;
        if (recordInLedger) {
            acc.ledgerDesc.push({ d: dStr, sp: spStr, e: E, p: 0, w: null, skip: !gatePassed ? 'LOW_SPREAD' : 'OVER_35', nums: omNums });
        }
        return;
    }

    const hit = omNums.includes(spStr);
    const win = !hit; // Ôm thắng khi ĐB KHÔNG về trong danh sách Ôm
    const pf = win ? E : (E - PAYOUT_84);
    const pWinRand = (100 - E) / 100;

    acc.n++;
    if (win) acc.wins++; else acc.losses++;
    acc.eSum += E; acc.riskSum += (PAYOUT_84 - E);
    acc.expWinSum += pWinRand; acc.varSum += pWinRand * (1 - pWinRand);
    acc.prof += pf; acc.eq += pf;
    if (acc.eq > acc.peak) acc.peak = acc.eq;
    else if (acc.peak - acc.eq > acc.maxDD) acc.maxDD = acc.peak - acc.eq;

    const tp = win ? 'W' : 'L';
    if (acc.curType === tp) acc.curLen++;
    else { acc.curType = tp; acc.curLen = 1; acc.curStart = dStr; }
    if (win && acc.curLen > acc.maxW) { acc.maxW = acc.curLen; acc.maxWRange = `${acc.curStart}→${dStr}`; }
    if (!win && acc.curLen > acc.maxL) { acc.maxL = acc.curLen; acc.maxLRange = `${acc.curStart}→${dStr}`; }

    const yr = dStr.slice(0, 4), ym = dStr.slice(0, 7), wk = isoWeekKey(dStr);
    bumpPeriod(acc.byY, yr, win, E, pf);
    bumpPeriod(acc.byM, ym, win, E, pf);
    bumpPeriod(acc.byW, wk, win, E, pf);

    if (yr <= '2018') { acc.discN++; if (win) acc.discW++; acc.discE += E; acc.discP += pf; acc.discExp += pWinRand; acc.discVar += pWinRand * (1 - pWinRand); }
    else { acc.holdN++; if (win) acc.holdW++; acc.holdE += E; acc.holdP += pf; acc.holdExp += pWinRand; acc.holdVar += pWinRand * (1 - pWinRand); }

    if (recordInLedger) {
        acc.ledgerDesc.push({ d: dStr, sp: spStr, e: E, p: pf, w: win ? 1 : 0, skip: null, cum: Math.round(acc.eq), nums: omNums });
    }
}

function formatPeriodList(mp, limit = null) {
    const entries = [...mp.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    let cum = 0;
    const all = entries.map(([key, o]) => {
        cum += o.p;
        return {
            key, n: o.n, w: o.w, l: o.l,
            wr: o.n ? r1((o.w / o.n) * 100) : 0,
            avgE: o.n ? r1(o.e / o.n) : 0,
            volM: Math.round(o.e),
            riskM: Math.round(o.risk),
            profM: Math.round(o.p),
            cumM: Math.round(cum),
            roiE: o.e > 0 ? r1((o.p / o.e) * 100) : 0,
            roiRisk: o.risk > 0 ? r1((o.p / o.risk) * 100) : 0
        };
    });
    const pos = all.filter(x => x.profM > 0).length;
    let curLM = 0, maxLM = 0;
    for (const x of all) { if (x.profM <= 0) { curLM++; if (curLM > maxLM) maxLM = curLM; } else curLM = 0; }
    const sorted = [...all].sort((a, b) => b.profM - a.profM);
    const items = limit ? all.slice(-limit).reverse() : [...all].reverse();
    return {
        total: all.length,
        pos,
        posPct: all.length ? r1((pos / all.length) * 100) : 0,
        maxLossStreak: maxLM,
        best: sorted[0] || null,
        worst: sorted[sorted.length - 1] || null,
        items
    };
}

function finalizeMethod(cfg, acc) {
    const n = acc.n;
    const wr = n ? (acc.wins / n) * 100 : 0;
    const avgE = n ? acc.eSum / n : cfg.E;
    const expWR = n ? (acc.expWinSum / n) * 100 : (100 - cfg.E);
    const beWR = (1 - avgE / PAYOUT_84) * 100;
    const zMiss = acc.varSum > 0 ? (acc.wins - acc.expWinSum) / Math.sqrt(acc.varSum) : 0;
    const roiE = acc.eSum > 0 ? (acc.prof / acc.eSum) * 100 : 0;
    const roiRisk = acc.riskSum > 0 ? (acc.prof / acc.riskSum) * 100 : 0;

    const yearly = formatPeriodList(acc.byY, null);
    const monthly = formatPeriodList(acc.byM, 60);
    const weekly = formatPeriodList(acc.byW, 52);
    const annP = yearly.total ? acc.prof / yearly.total : 0;
    const calmar = acc.maxDD > 0 ? annP / acc.maxDD : 0;

    const y2026 = yearly.items.find(x => x.key === '2026') || null;
    const discZ = acc.discVar > 0 ? (acc.discW - acc.discExp) / Math.sqrt(acc.discVar) : 0;
    const holdZ = acc.holdVar > 0 ? (acc.holdW - acc.holdExp) / Math.sqrt(acc.holdVar) : 0;

    return {
        id: cfg.id,
        shortName: cfg.shortName,
        name: cfg.name,
        badge: cfg.badge,
        badgeCls: cfg.badgeCls,
        E: cfg.E,
        gate: cfg.gate,
        recommendedFor: cfg.recommendedFor,
        howItWorks: cfg.howItWorks,
        stats: {
            totalDays: acc.totalDays,
            playedDays: n,
            skippedDays: acc.skipped,
            coveragePct: acc.totalDays ? r1((n / acc.totalDays) * 100) : 0,
            wins: acc.wins,
            losses: acc.losses,
            avgE: r1(avgE),
            winRate: r2(wr),
            randomWinRate: r2(expWR),
            breakevenWinRate: r2(beWR),
            liftPct: r2(wr - expWR),
            marginOverBreakevenPct: r2(wr - beWR),
            zScore: r2(zMiss),
            totalVolM: Math.round(acc.eSum),
            totalRiskM: Math.round(acc.riskSum),
            profitM: Math.round(acc.prof),
            roiE: r2(roiE),
            roiRisk: r2(roiRisk),
            maxDDM: Math.round(acc.maxDD),
            calmar: r2(calmar),
            avgProfitPerDayM: n ? r2(acc.prof / n) : 0,
            discRoiE: acc.discE > 0 ? r1((acc.discP / acc.discE) * 100) : 0,
            holdRoiE: acc.holdE > 0 ? r1((acc.holdP / acc.holdE) * 100) : 0,
            discZ: r2(discZ),
            holdZ: r2(holdZ),
            roi2026: y2026 ? y2026.roiE : 0,
            profit2026M: y2026 ? y2026.profM : 0,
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
        recentLedger: acc.ledgerDesc.slice(-180).reverse()
    };
}

function selectOmNumbersForCfg(cfg, st) {
    const gatePass = cfg.gate === 'ALL' ? true : (cfg.gate === 'T65' ? st.pass65 : st.pass50);
    let nums = [];
    if (cfg.type === 'SUPER_OM') {
        nums = st.ordOm.slice(0, cfg.E).map(pad2);
    } else if (cfg.type === 'TRIAXIS') {
        nums = st.ordBest.slice(100 - cfg.E).map(pad2);
    } else if (cfg.type === 'HOT_TAIL') {
        const hotT = st.rankPureT.slice(0, cfg.cT);
        const tSet = new Set(hotT);
        for (let n = 0; n < 100; n++) if (tSet.has(n % 10)) nums.push(pad2(n));
    } else if (cfg.type === 'LIN_BAYES20') {
        nums = st.b20.slice(0, cfg.E).map(pad2);
    }
    nums.sort();
    return { nums, gatePass };
}

async function getOmDeReport(options = {}) {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    if (raw.length < 100) return { success: false, error: 'Không đủ dữ liệu lịch sử XSMB.' };
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const latestDate = String(raw[N - 1].date).slice(0, 10);
    const sig = `om-de-v1:${N}:${latestDate}`;
    if (!options.force && _cached && _cachedSig === sig) return _cached;

    const dates = raw.map(r => String(r.date).slice(0, 10));
    const specials = Int32Array.from(raw, r => parseInt(String(r.special).trim().slice(-2), 10));
    const heads = Int32Array.from(specials, s => Math.floor(s / 10));
    const tails = Int32Array.from(specials, s => s % 10);
    const sums = Int32Array.from(specials, s => (Math.floor(s / 10) + (s % 10)) % 10);
    const drawsLin = dates.map((d, i) => ({ iso: d, special: pad2(specials[i]) }));

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10);
    const burst4T = new Int32Array(10);
    const ema = {
        e5T: new Float64Array(10).fill(0.1), e30T: new Float64Array(10).fill(0.1),
        e7T: new Float64Array(10).fill(0.1), e60T: new Float64Array(10).fill(0.1),
        e10T: new Float64Array(10).fill(0.1), e90T: new Float64Array(10).fill(0.1),
        e5S: new Float64Array(10).fill(0.1), e30S: new Float64Array(10).fill(0.1),
        e7S: new Float64Array(10).fill(0.1), e60S: new Float64Array(10).fill(0.1),
        e10S: new Float64Array(10).fill(0.1), e90S: new Float64Array(10).fill(0.1)
    };
    const a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91;
    const histMSpd = new RollingQuantile(730);

    const computeState = (evLin, preH, preT, dayIdx, prevSpInt) => {
        const b20 = evLin?.exclBayes20 || [], b20Set = new Set();
        const linH = new Float64Array(10), linT = new Float64Array(10);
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
        const hotTM = new Float64Array(10), hotSM = new Float64Array(10);
        for (let d = 0; d < 10; d++) {
            chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
            chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
            gapH[d] = dayIdx - lastH[d]; gapT[d] = dayIdx - lastT[d];
            hotTM[d] = 0.30 * (ema.e5T[d] - ema.e30T[d]) + 0.35 * (ema.e7T[d] - ema.e60T[d]) + 0.35 * (ema.e10T[d] - ema.e90T[d]);
            hotSM[d] = 0.30 * (ema.e5S[d] - ema.e30S[d]) + 0.35 * (ema.e7S[d] - ema.e60S[d]) + 0.35 * (ema.e10S[d] - ema.e90S[d]);
        }
        const zChH = zNorm10(chH), zChT = zNorm10(chT);
        const zGapH = zNorm10(gapH), zGapT = zNorm10(gapT);
        const zHotTM = zNorm10(hotTM), zHotSM = zNorm10(hotSM);
        const asymH = new Float64Array(10), asymTM = new Float64Array(10), keepSM = new Float64Array(10), pureT = new Float64Array(10);
        for (let d = 0; d < 10; d++) {
            asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
            asymTM[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotTM[d] + 0.20 * zGapT[d];
            keepSM[d] = -zHotSM[d];
            pureT[d] = -0.65 * zHotTM[d] - 0.35 * (burst4T[d] >= 2 ? 1.5 : (burst4T[d] === 1 ? 0.5 : -0.5));
        }
        const rankH = rankAsc10(asymH), rankTM = rankAsc10(asymTM), sumRankM = rankAsc10(keepSM), rankPureT = rankAsc10(pureT);
        const kmH = (asymH[rankH[7]] + asymH[rankH[8]] + asymH[rankH[9]]) / 3 - asymH[rankH[6]];
        const kmTM = (asymTM[rankTM[7]] + asymTM[rankTM[8]] + asymTM[rankTM[9]]) / 3 - asymTM[rankTM[6]];
        const shM = (hotSM[sumRankM[0]] + hotSM[sumRankM[1]] + hotSM[sumRankM[2]]) / 3;
        const ms = kmH + kmTM + shM * 10;
        const q50 = histMSpd.quantile(0.50), q35 = histMSpd.quantile(0.35);

        const zH10 = zNorm10(asymH), zTM10 = zNorm10(asymTM), zSM10 = zNorm10(keepSM);
        const sc100 = new Float64Array(100);
        for (let n = 0; n < 100; n++) {
            const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
            sc100[n] = 0.38 * zH10[nh] + 0.34 * zTM10[nt] + 0.28 * zSM10[ns] + (b20Set.has(n) ? -0.35 : 0);
        }
        const ordBest = rankDesc100(sc100);
        const zLinR = (Array.isArray(evLin?.riskBayes) && evLin.riskBayes.length === 100) ? zNorm100(Float64Array.from(evLin.riskBayes)) : new Float64Array(100);
        const zScBest = zNorm100(sc100);
        const zPureT = zNorm10(pureT);
        const omSc = new Float64Array(100);
        for (let n = 0; n < 100; n++) {
            omSc[n] = -0.58 * zScBest[n] + 0.24 * zLinR[n] - 0.18 * zPureT[n % 10] + (n === prevSpInt ? 0.35 : 0);
        }
        const ordOm = rankDesc100(omSc);
        return {
            ms, q50, q35, pass50: ms >= q50, pass65: ms >= q35,
            ordBest, ordOm, omSc, rankH, rankTM, sumRankM, rankPureT, hotTM, hotSM, b20, b20Set
        };
    };

    const accs = {};
    for (const cfg of OM_METHODS) accs[cfg.id] = createAcc();

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], act = specials[i], actStr = pad2(act), actH = heads[i], actT = tails[i], actS = sums[i];
        const prev = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];

        if (i >= 5 && dStr >= '2007-01-01') {
            const evLin = scoreDaySignals(prev, pitLin, i / 365);
            const st = computeState(evLin, heads[i - 2] * 10 + heads[i - 1], tails[i - 2] * 10 + tails[i - 1], i, specials[i - 1]);
            const inLed = dStr >= '2025-01-01';
            for (const cfg of OM_METHODS) {
                const { nums, gatePass } = selectOmNumbersForCfg(cfg, st);
                recordDay(accs[cfg.id], dStr, actStr, nums, gatePass, inLed);
            }
            histMSpd.push(st.ms);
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
        burst4T[actT]++; if (i >= 4) burst4T[tails[i - 4]]--;
    }

    // Live targetDate state
    const targetDate = addOneDayIso(latestDate);
    const livePrev = extractOngoingLinearStreaks(drawsLin, N - 1);
    const liveEvLin = scoreDaySignals(livePrev, pitLin, N / 365);
    const liveSt = computeState(liveEvLin, heads[N - 2] * 10 + heads[N - 1], tails[N - 2] * 10 + tails[N - 1], N, specials[N - 1]);

    const todayMethods = {};
    const methods = OM_METHODS.map(cfg => {
        const fin = finalizeMethod(cfg, accs[cfg.id]);
        const { nums, gatePass } = selectOmNumbersForCfg(cfg, liveSt);
        const E = nums.length;
        const hotTailsTop3 = liveSt.rankPureT.slice(0, 3);
        const weakHeadsTop3 = liveSt.rankH.slice(0, 3);
        const coldSumsTop4 = liveSt.sumRankM.slice(0, 4);

        let liveReason = '';
        if (!gatePass) {
            liveReason = `Hôm nay tạm NGHỈ theo bộ lọc biên tách ${cfg.gate === 'T65' ? 'Top 65%' : 'Top 50%'} (biên hiện tại ${r2(liveSt.ms)} < mốc ${r2(cfg.gate === 'T65' ? liveSt.q35 : liveSt.q50)}). Nếu vẫn muốn theo dõi tham khảo, danh sách ${E} số bên dưới là nhóm có xác suất nổ thấp nhất.`;
        } else if (cfg.type === 'HOT_TAIL') {
            liveReason = `3 Đít quá nhiệt nhất hôm nay: Đít ${hotTailsTop3.join(', ')} (EMA đa khung 5/30+7/60+10/90 & bùng nổ 4N cao nhất). Ôm toàn bộ ${E} số có 3 Đít này.`;
        } else if (cfg.type === 'LIN_BAYES20') {
            liveReason = `Linear Bayesian Log-Survival v2 đánh dấu ${E} số dưới đây có rủi ro xuất hiện thấp nhất dựa trên các chuỗi tuyến tính đang diễn ra tới kỳ ${latestDate}.`;
        } else if (cfg.type === 'TRIAXIS') {
            liveReason = `Lấy ${E} số đứng CUỐI bảng xếp hạng 3-Trục (Đầu yếu nhất: ${weakHeadsTop3.join(', ')} · Đít dễ nghỉ nhất · Tổng lạnh: ${coldSumsTop4.join(', ')} · cắt Bayes20). Biên 3 trục hôm nay: ${r2(liveSt.ms)} (mốc T65: ${r2(liveSt.q35)}, T50: ${r2(liveSt.q50)}).`;
        } else {
            liveReason = `Mô hình Siêu Ôm tổng hợp chọn ${E} số xác suất nổ thấp nhất: giao thoa 3-Trục Đáy + Linear Bayes20 + 3 Đít Nóng (${hotTailsTop3.join(', ')}) + số vừa về kỳ trước (${pad2(specials[N - 1])}). Biên tách hôm nay: ${r2(liveSt.ms)} (${liveSt.pass65 ? 'ĐẠT Top 65%' : 'chưa đạt T65'}).`;
        }

        todayMethods[cfg.id] = {
            played: gatePass,
            skipReason: gatePass ? null : (cfg.gate === 'T65' ? 'LOW_SPREAD_65' : 'LOW_SPREAD_50'),
            omNumbers: nums,
            omCount: E,
            winIfMissM: E,
            lossIfHitM: PAYOUT_84 - E,
            randomWinRate: 100 - E,
            breakevenWinRate: r2((1 - E / PAYOUT_84) * 100),
            liveReason
        };
        return { ...fin, today: todayMethods[cfg.id] };
    });

    const recentDraws = [];
    for (let k = Math.max(0, N - 7); k < N; k++) {
        recentDraws.push({ date: dates[k], special: pad2(specials[k]), head: heads[k], tail: tails[k], sum: sums[k] });
    }

    const result = {
        success: true,
        version: 'om-de-v1',
        payout: PAYOUT_84,
        maxOmCount: MAX_OM_COUNT,
        latestDate,
        latestSpecial: pad2(specials[N - 1]),
        targetDate,
        totalDraws: N,
        evalStart: '2007-01-01',
        defaultMethodId: 'super_om_35_t65',
        recentDraws,
        contextToday: {
            spreadScore: r2(liveSt.ms),
            thresholdT65: r2(liveSt.q35),
            thresholdT50: r2(liveSt.q50),
            passT65: liveSt.pass65,
            passT50: liveSt.pass50,
            hotTailsTop3: liveSt.rankPureT.slice(0, 3),
            weakHeadsTop3: liveSt.rankH.slice(0, 3),
            coldSumsTop4: liveSt.sumRankM.slice(0, 4),
            bayes20Count: liveSt.b20.length,
            bayes20Sample: liveSt.b20.slice(0, 20).map(pad2)
        },
        picks: {
            balanced: 'super_om_35_t65',
            smooth: 'pure_hot_tail3_30',
            maxProfit: 'super_om_35_all',
            topSkill: 'super_om_30_t65',
            bestWeek: 'super_om_25_all',
            bestRoiE: 'tri_om_20_t50'
        },
        honestNote: 'Với tỷ lệ 1 ăn 84, phía Ôm bảng vốn đã có lợi thế toán học +16.0% trên tiền thu vào (vì nếu chọn bừa E số, xác suất không về là 100−E%, lãi TB = +0.16×E). Giá trị thực sự của các phương pháp trên trang này được đo bằng chỉ số Vượt Ngẫu Nhiên (liftPct & z-score > 0): Siêu Ôm 30s/35s (T65) đạt z=+2.38 → +2.45 (ROI_E +20.0% → +20.6%) và Ôm 3 Đít Nóng đạt Calmar 3.26 (z=+2.11, 81.3% tháng lãi). Luôn tính toán Vốn Dự Phòng tối thiểu theo mức đền tối đa (84 − E) triệu/đơn vị.',
        methods
    };

    _cached = result;
    _cachedSig = sig;
    return result;
}

module.exports = { getOmDeReport, OM_METHODS, MAX_OM_COUNT };
