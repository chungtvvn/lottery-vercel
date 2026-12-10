#!/usr/bin/env node
'use strict';

/**
 * KIỂM ĐỊNH 20 NĂM STRICT-PIT (2007–2026) CHO 4 PHƯƠNG ÁN A / A' / B / C
 * TRÊN 4 DẠNG CHUỖI ĐẦU–ĐÍT THUẦN (all_3456, l3_l4, l3_only, l4_only)
 * ---------------------------------------------------------------------
 * Quy tắc:
 *   - A  (Gốc) : Đánh dàn còn lại sau khi loại Đầu/Đít đạt ngưỡng chuỗi
 *   - A' (Đảo) : Đổi toàn bộ số loại trừ của A thành số đánh (Bet_A' = Excl_A)
 *   - B  (≤50s): Chỉ đảo những ngày A có số đánh >= 50 sang thành loại (lấy phần <= 50 làm đánh), < 50 giữ nguyên
 *   - C  (≥50s): Ngược lại hoàn toàn của B (đổi số đánh của B thành loại và phần còn lại làm số đánh, >= 50s)
 *   - BẮT BUỘC BỎ QUA mọi ngày có số lượng số đánh >= 84 (hoặc = 0) vì 1 ăn 84 không thể có lãi!
 *
 * Đồng thời kiểm định:
 *   1. Thống kê đầy đủ chuỗi thắng / chuỗi thua (maxWin, maxLoss, avgWin, avgLoss, histogram, chuỗi đang diễn ra).
 *   2. Xác suất thực nghiệm thắng ngay sau L kỳ thua liên tiếp P(Win | L).
 *   3. Kiểm định thực tế chiến thuật gỡ chuỗi thua (Gấp thếp hòa vốn/lãi nhẹ: không trần vốn tối đa cần bao nhiêu? có trần MaxStep & K_cap lãi/lỗ ra sao?).
 */

const lotteryService = require('../lib/services/lotteryService');

const PAYOUT = 84;
const BASE_MODES = [
    { id: 'all_3456', name: 'Chuỗi Gộp 3–6N', lens: [3, 4, 5, 6], minN: { 3: 20, 4: 5, 5: 2, 6: 2 }, br: { 3: 96, 4: 92, 5: 91, 6: 90.5 } },
    { id: 'l3_l4',    name: 'Chuỗi 3 + 4N',   lens: [3, 4],       minN: { 3: 20, 4: 5 },             br: { 3: 96, 4: 92 } },
    { id: 'l3_only',  name: 'Chỉ 3N (≥96%)',  lens: [3],          minN: { 3: 20 },                   br: { 3: 96 } },
    { id: 'l4_only',  name: 'Chỉ 4N (≥92%)',  lens: [4],          minN: { 4: 5 },                    br: { 4: 92 } }
];

class OrderedCounter {
    constructor() { this.map = new Map(); }
    get(k) { return this.map.get(k) || null; }
    inc(k, d) { let b = this.map.get(k); if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; this.map.set(k, b); } b.tot++; b.cnt[d]++; }
}
function encodePrefix(arr, endIdx, pLen) { let c = 0; for (let i = endIdx - pLen + 1; i <= endIdx; i++) c = c * 10 + arr[i]; return c; }
function fmtS(v, d = 1) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }

function createTracker() {
    return {
        totalDays: 0, played: 0, skipGe84: 0, skipZero: 0,
        wins: 0, losses: 0, kSum: 0, stSum: 0, paySum: 0, expW: 0, expV: 0,
        eq: 0, pk: 0, dd: 0,
        curType: null, curLen: 0, curStart: '',
        maxW: 0, maxWRange: '', maxL: 0, maxLRange: '',
        winStreaks: [], lossStreaks: [],
        afterLoss: Array.from({ length: 12 }, () => ({ n: 0, w: 0, kSum: 0 })),
        y26: { n: 0, w: 0, st: 0, pay: 0 },
        // Recovery simulations (1M base unit or target +5M/cycle):
        // R1: Uncapped breakeven + 5M profit per cycle (tracks maxSingleDayStake & maxCycleExposure!)
        recUncap: { cumLoss: 0, step: 0, maxStep: 0, maxDayStake: 0, maxCycleExp: 0, cyclesWon: 0, totalSt: 0, totalPay: 0, curExp: 0 },
        // R2: Capped K<=70 & MaxStep=4 (target +2M/cycle, stop-loss reset after 4 losses, max unit 25x)
        recCap4: { cumLoss: 0, step: 0, cyclesWon: 0, cyclesStop: 0, totalSt: 0, totalPay: 0, eq: 0, pk: 0, dd: 0, maxDaySt: 0 }
    };
}

function recordDay(tr, dStr, K, isWin) {
    tr.totalDays++;
    if (K <= 0) { tr.skipZero++; return; }
    if (K >= 84) { tr.skipGe84++; return; }

    // Record conditional win prob given current consecutive loss streak BEFORE today
    const prevL = tr.curType === 'L' ? Math.min(11, tr.curLen) : 0;
    tr.afterLoss[prevL].n++;
    tr.afterLoss[prevL].kSum += K;
    if (isWin) tr.afterLoss[prevL].w++;

    tr.played++; tr.kSum += K; tr.stSum += K;
    const pay = isWin ? PAYOUT : 0;
    tr.paySum += pay;
    const p = K / 100;
    tr.expW += p; tr.expV += p * (1 - p);
    tr.eq += pay - K; if (tr.eq > tr.pk) tr.pk = tr.eq; if (tr.pk - tr.eq > tr.dd) tr.dd = tr.pk - tr.eq;
    if (dStr.startsWith('2026')) { tr.y26.n++; tr.y26.st += K; tr.y26.pay += pay; if (isWin) tr.y26.w++; }

    // Streak tracking
    const t = isWin ? 'W' : 'L';
    if (tr.curType === t) {
        tr.curLen++;
    } else {
        if (tr.curType === 'W') tr.winStreaks.push(tr.curLen);
        else if (tr.curType === 'L') tr.lossStreaks.push(tr.curLen);
        tr.curType = t; tr.curLen = 1; tr.curStart = dStr;
    }
    if (t === 'W' && tr.curLen > tr.maxW) { tr.maxW = tr.curLen; tr.maxWRange = `${tr.curStart}→${dStr}`; }
    if (t === 'L' && tr.curLen > tr.maxL) { tr.maxL = tr.curLen; tr.maxLRange = `${tr.curStart}→${dStr}`; }
    if (isWin) tr.wins++; else tr.losses++;

    // R1: Uncapped Breakeven + 5M profit (only on K <= 75 to avoid 1/(84-83)=83x spikes; if K > 75 and in recovery, pause!)
    const r1 = tr.recUncap;
    if (K <= 75) {
        const u = (r1.cumLoss + 5.0) / (PAYOUT - K);
        const st = K * u;
        const py = isWin ? PAYOUT * u : 0;
        r1.totalSt += st; r1.totalPay += py;
        r1.curExp += st;
        if (st > r1.maxDayStake) r1.maxDayStake = st;
        if (r1.curExp > r1.maxCycleExp) r1.maxCycleExp = r1.curExp;
        if (isWin) {
            r1.cyclesWon++; r1.cumLoss = 0; r1.step = 0; r1.curExp = 0;
        } else {
            r1.cumLoss += st; r1.step++;
            if (r1.step > r1.maxStep) r1.maxStep = r1.step;
        }
    }

    // R2: Capped Recovery (K <= 70, MaxStep = 4, target +2M/cycle, stop-loss reset at step 4)
    const r2 = tr.recCap4;
    if (K <= 70) {
        const u = Math.min(25.0, (r2.cumLoss + 2.0) / (PAYOUT - K));
        const st = K * u;
        const py = isWin ? PAYOUT * u : 0;
        r2.totalSt += st; r2.totalPay += py;
        if (st > r2.maxDaySt) r2.maxDaySt = st;
        r2.eq += py - st; if (r2.eq > r2.pk) r2.pk = r2.eq; if (r2.pk - r2.eq > r2.dd) r2.dd = r2.pk - r2.eq;
        if (isWin) {
            r2.cyclesWon++; r2.cumLoss = 0; r2.step = 0;
        } else {
            r2.step++;
            if (r2.step >= 4) { r2.cyclesStop++; r2.cumLoss = 0; r2.step = 0; }
            else r2.cumLoss += st;
        }
    }
}

(async () => {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const H = new Int32Array(N), T = new Int32Array(N);
    for (let i = 0; i < N; i++) {
        const num = parseInt(String(raw[i].special).trim().slice(-2), 10);
        H[i] = Math.floor(num / 10); T[i] = num % 10;
    }

    const cH = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const cT = { 3: new OrderedCounter(), 4: new OrderedCounter(), 5: new OrderedCounter(), 6: new OrderedCounter() };
    const trackers = {};
    for (const m of BASE_MODES) {
        for (const v of ['A', 'A_INV', 'B', 'C']) trackers[`${m.id}__${v}`] = createTracker();
    }

    for (let i = 5; i < N; i++) {
        const dStr = dates[i], yr = dStr.slice(0, 4);
        const actH = H[i], actT = T[i];
        const pH = {}, pT = {};
        for (const L of [3, 4, 5, 6]) {
            pH[L] = encodePrefix(H, i - 1, L - 1);
            pT[L] = encodePrefix(T, i - 1, L - 1);
        }

        if (yr >= '2007') {
            for (const m of BASE_MODES) {
                const exH = new Set(), exT = new Set();
                for (const L of m.lens) {
                    const bH = cH[L].get(pH[L]);
                    if (bH && bH.tot >= m.minN[L]) {
                        for (let d = 0; d < 10; d++) if ((1 - bH.cnt[d] / bH.tot) * 100 >= m.br[L] - 1e-9) exH.add(d);
                    }
                    const bT = cT[L].get(pT[L]);
                    if (bT && bT.tot >= m.minN[L]) {
                        for (let d = 0; d < 10; d++) if ((1 - bT.cnt[d] / bT.tot) * 100 >= m.br[L] - 1e-9) exT.add(d);
                    }
                }
                const K_A = (10 - exH.size) * (10 - exT.size);
                const E_A = 100 - K_A;
                const winA = !exH.has(actH) && !exT.has(actT);

                // A: Original
                recordDay(trackers[`${m.id}__A`], dStr, K_A, winA);
                // A': Inverse of A
                recordDay(trackers[`${m.id}__A_INV`], dStr, E_A, !winA);
                // B: Chỉ đảo khi K_A >= 50 (thành <= 50s đánh); nếu K_A < 50 vẫn giữ nguyên
                const invB = K_A >= 50;
                const K_B = invB ? E_A : K_A;
                const winB = invB ? !winA : winA;
                recordDay(trackers[`${m.id}__B`], dStr, K_B, winB);
                // C: Ngược lại hoàn toàn của B (đổi số đánh của B thành loại và ngược lại -> >= 50s)
                const K_C = 100 - K_B;
                const winC = !winB;
                recordDay(trackers[`${m.id}__C`], dStr, K_C, winC);
            }
        }

        for (const L of [3, 4, 5, 6]) { cH[L].inc(pH[L], actH); cT[L].inc(pT[L], actT); }
    }

    console.log('=== KIỂM ĐỊNH 20 NĂM STRICT-PIT (2007–2026) — 4 PHƯƠNG ÁN A / A\' / B (≤50s) / C (≥50s) · BỎ QUA K ≥ 84 ===');
    console.log('  Dạng & PA          | Đánh/Tổng (Bỏ≥84) | TB K  | Đúng% / NN% (z)    | 20Y 1:84 | 2026  | MaxW / MaxL (AvgW/L) | Đang | R1(KhôngTrần MaxVốn) | R2(Trần4N ROI/W/SL)');
    for (const m of BASE_MODES) {
        for (const [v, vLbl] of [['A', 'A (Gốc)'], ['A_INV', "A' (Đảo)"], ['B', 'B (≤50s)'], ['C', 'C (≥50s)']]) {
            const tr = trackers[`${m.id}__${v}`];
            const wr = tr.played ? (tr.wins / tr.played) * 100 : 0;
            const er = tr.played ? (tr.expW / tr.played) * 100 : 0;
            const z = tr.expV > 0 ? (tr.wins - tr.expW) / Math.sqrt(tr.expV) : 0;
            const roi = tr.stSum ? ((tr.paySum - tr.stSum) / tr.stSum) * 100 : 0;
            const r26 = tr.y26.st ? ((tr.y26.pay - tr.y26.st) / tr.y26.st) * 100 : 0;
            const avgW = tr.winStreaks.length ? (tr.winStreaks.reduce((a, b) => a + b, 0) / tr.winStreaks.length) : 0;
            const avgL = tr.lossStreaks.length ? (tr.lossStreaks.reduce((a, b) => a + b, 0) / tr.lossStreaks.length) : 0;
            const r1 = tr.recUncap, r2 = tr.recCap4;
            const r2Roi = r2.totalSt ? ((r2.totalPay - r2.totalSt) / r2.totalSt) * 100 : 0;
            console.log(
                `  ${(m.id + ' ' + vLbl).padEnd(18)} | ${String(tr.played).padStart(4)}/${tr.totalDays} (${String(tr.skipGe84).padStart(4)}) | ${ (tr.played ? tr.kSum / tr.played : 0).toFixed(1).padStart(4)}s | ${wr.toFixed(1).padStart(5)}%/${er.toFixed(1).padStart(4)}% (${fmtS(z,2).padStart(5)}) | ${fmtS(roi,1).padStart(6)}%  | ${fmtS(r26,0).padStart(4)}% | ${String(tr.maxW).padStart(3)}W / ${String(tr.maxL).padStart(3)}L (${avgW.toFixed(1)}/${avgL.toFixed(1)}) | ${tr.curLen}${tr.curType}  | ${r1.maxCycleExp > 1e6 ? (r1.maxCycleExp/1e6).toFixed(1)+'Tỷ' : r1.maxCycleExp.toFixed(0)+'M'} (${r1.maxStep}b) | ${fmtS(r2Roi,1)}% (${r2.cyclesWon}W/${r2.cyclesStop}SL)`
            );
        }
        console.log('  ' + '-'.repeat(148));
    }

    console.log('\n=== XÁC SUẤT THỰC NGHIỆM THẮNG SAU L KỲ THUA LIÊN TIẾP (all_3456 · B ≤50s & C ≥50s) ===');
    for (const key of ['all_3456__B', 'all_3456__C', 'l4_only__B', 'l4_only__C']) {
        const tr = trackers[key];
        const parts = [];
        for (let L = 0; L <= 6; L++) {
            const o = tr.afterLoss[L];
            if (o.n >= 10) parts.push(`L=${L}:${((o.w/o.n)*100).toFixed(1)}%/${(o.kSum/o.n).toFixed(1)}%(n=${o.n})`);
        }
        console.log(`  ${key.padEnd(14)}: ${parts.join(' | ')}`);
    }
})();
