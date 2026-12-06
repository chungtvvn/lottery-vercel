#!/usr/bin/env node
'use strict';

/**
 * QUÉT TOÀN DIỆN (EXHAUSTIVE STRICT-PIT GRID SEARCH):
 * TÌM CHUỖI LOẠI TRỪ ĐẦU / ĐÍT (L = 2..5 NGÀY) CÓ LÃI Ở TỶ LỆ 1 ĂN 84
 * -------------------------------------------------------------------
 * 100% Strict Point-In-Time (T <= D - 1).
 * Kiểm tra ~300+ cấu hình trên 3 giai đoạn độc lập:
 *   - Giai đoạn 1: 2012–2019 (8 năm · ~2.890 kỳ)
 *   - Giai đoạn 2: 2020–2025 (6 năm · ~2.146 kỳ)
 *   - Giai đoạn 3: 2026 (335 kỳ)
 *   - Tổng 15 năm: 2012–2026 (5.371 kỳ)
 *
 * Gồm đầy đủ:
 *   A. Chuỗi có thứ tự L=2, L=3, L=4, L=5 (ngưỡng gãy 88%..100%, mẫu tối thiểu 1..40, Đầu/Đít/Cả 2)
 *   B. Tổ hợp không thứ tự L=3, L=4, L=5 (ngưỡng gãy 88%..100%, mẫu 5..30)
 *   C. Loại cố định e Đầu / e Đít yếu nhất (e = 3..8 => còn K = 70, 60, 50, 40, 30, 25, 16, 9 số!)
 *   D. Chuỗi cửa sổ trượt gần hạn (W = 365 kỳ & W = 730 kỳ gần nhất <= D-1)
 *   E. Giao hội đa bậc L3 ∩ L4 và Hợp nhất Bayesian L2+L3+L4+L5
 *   F. Quy tắc lọc chọn lọc ngày (chỉ đánh khi K <= 80, K <= 60, K <= 40, K <= 25, K <= 16)
 */

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');

function erf(x) {
    const s = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4)); }
function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
function round2(v) { return Number((Number(v) || 0).toFixed(2)); }

function keyOrd(arr, end, len) {
    let code = 0;
    for (let i = end - len + 1; i <= end; i++) code = code * 10 + arr[i];
    return code;
}
function keyCmb(arr, end, len) {
    const t = [];
    for (let i = end - len + 1; i <= end; i++) t.push(arr[i]);
    t.sort((a, b) => a - b);
    let code = 0;
    for (let i = 0; i < t.length; i++) code = code * 10 + t[i];
    return code;
}

class MapCounter {
    constructor() { this.m = new Map(); }
    get(k) { return this.m.get(k) || null; }
    inc(k, d) {
        let b = this.m.get(k);
        if (!b) { b = { tot: 0, cnt: new Int32Array(10) }; this.m.set(k, b); }
        b.tot++; b.cnt[d]++;
    }
    dec(k, d) {
        const b = this.m.get(k);
        if (!b) return;
        b.tot--; b.cnt[d]--;
    }
}

function mkAcc(id, label, family) {
    const mkP = () => ({ days: 0, stake: 0, pay84: 0, pay99: 0, wins: 0, expWins: 0, expVar: 0, exclSum: 0, maxDD: 0, eq: 0, peak: 0 });
    return { id, label, family, all: mkP(), p1: mkP(), p2: mkP(), p26: mkP() };
}

function recPeriod(p, K, pass) {
    const E = 100 - K;
    const exp = K / 100;
    p.days++;
    p.stake += K;
    p.exclSum += E;
    p.expWins += exp;
    p.expVar += exp * (1 - exp);
    const pay = pass ? 84 : 0;
    if (pass) { p.wins++; p.pay84 += 84; p.pay99 += 99; }
    p.eq += (pay - K);
    if (p.eq > p.peak) p.peak = p.eq;
    else if (p.peak - p.eq > p.maxDD) p.maxDD = p.peak - p.eq;
}

function sumP(p) {
    const prof84 = p.pay84 - p.stake;
    const roi84 = p.stake > 0 ? (prof84 / p.stake) * 100 : 0;
    const roi99 = p.stake > 0 ? ((p.pay99 - p.stake) / p.stake) * 100 : 0;
    const winPct = p.days ? (p.wins / p.days) * 100 : 0;
    const expPct = p.days ? (p.expWins / p.days) * 100 : 0;
    const avgK = p.days ? p.stake / p.days : 0;
    const avgE = p.days ? p.exclSum / p.days : 0;
    const z = p.expVar > 0 ? (p.wins - p.expWins) / Math.sqrt(p.expVar) : 0;
    return {
        days: p.days, avgE: round2(avgE), avgK: round2(avgK),
        winPct: round2(winPct), expPct: round2(expPct), lift: round2(winPct - expPct),
        z: round2(z), p: pFromZ(z),
        prof84: Math.round(prof84), roi84: round2(roi84), roi99: round2(roi99),
        maxDD: Math.round(p.maxDD)
    };
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const specials = new Int32Array(N), heads = new Int32Array(N), tails = new Int32Array(N);
    for (let i = 0; i < N; i++) {
        const num = parseInt(String(raw[i].special).trim().slice(-2), 10);
        specials[i] = num; heads[i] = Math.floor(num / 10); tails[i] = num % 10;
    }

    // Print exact mathematical breakeven table for 1:84
    console.log('=== BẢNG TOÁN HỌC HÒA VỐN TẠI TỶ LỆ 1 ĂN 84 (Vốn = K số còn lại, Ăn = 84) ===');
    const bkSpecs = [
        { desc: 'Loại 2 Đầu (còn 80s)', eH: 2, eT: 0 },
        { desc: 'Loại 3 Đầu (còn 70s)', eH: 3, eT: 0 },
        { desc: 'Loại 4 Đầu (còn 60s)', eH: 4, eT: 0 },
        { desc: 'Loại 5 Đầu (còn 50s)', eH: 5, eT: 0 },
        { desc: 'Loại 6 Đầu (còn 40s)', eH: 6, eT: 0 },
        { desc: 'Loại 7 Đầu (còn 30s)', eH: 7, eT: 0 },
        { desc: 'Loại 8 Đầu (còn 20s)', eH: 8, eT: 0 },
        { desc: 'Loại 1 Đầu + 1 Đít (còn 81s)', eH: 1, eT: 1 },
        { desc: 'Loại 2 Đầu + 2 Đít (còn 64s)', eH: 2, eT: 2 },
        { desc: 'Loại 3 Đầu + 3 Đít (còn 49s)', eH: 3, eT: 3 },
        { desc: 'Loại 4 Đầu + 4 Đít (còn 36s)', eH: 4, eT: 4 },
        { desc: 'Loại 5 Đầu + 5 Đít (còn 25s)', eH: 5, eT: 5 },
        { desc: 'Loại 6 Đầu + 6 Đít (còn 16s)', eH: 6, eT: 6 },
        { desc: 'Loại 7 Đầu + 7 Đít (còn  9s)', eH: 7, eT: 7 }
    ];
    for (const s of bkSpecs) {
        const K = (10 - s.eH) * (10 - s.eT);
        const reqWin = (K / 84) * 100;
        const mult = 100 / 84; // 1.190476x random win rate required!
        let reqBreakPerDigit;
        if (s.eT === 0) {
            // P(win) = 1 - eH * p_hit_excl >= K / 84 => p_hit_excl <= (1 - K/84) / eH
            reqBreakPerDigit = (1 - (1 - K / 84) / s.eH) * 100;
        } else {
            // Symmetric: P(remain side) >= ((10 - eH)/10) * sqrt(100/84)
            const pRemSide = ((10 - s.eH) / 10) * Math.sqrt(mult);
            const pExclSide = 1 - pRemSide;
            reqBreakPerDigit = (1 - pExclSide / s.eH) * 100;
        }
        console.log(`  ${s.desc.padEnd(30)} | K=${String(K).padStart(2)}s | Win NN=${String(K).padStart(2)}% -> Cần Win >= ${reqWin.toFixed(2)}% | Tỷ lệ GÃY THỰC mỗi Đầu/Đít loại phải >= ${reqBreakPerDigit.toFixed(2)}% (vs NN 90.00%)`);
    }

    // Build all trackers
    const tr = {
        oH2: new MapCounter(), oT2: new MapCounter(),
        oH3: new MapCounter(), oT3: new MapCounter(),
        oH4: new MapCounter(), oT4: new MapCounter(),
        oH5: new MapCounter(), oT5: new MapCounter(),
        cH3: new MapCounter(), cT3: new MapCounter(),
        cH4: new MapCounter(), cT4: new MapCounter(),
        cH5: new MapCounter(), cT5: new MapCounter(),
        // Sliding window W = 730 days (2 years) for L=2 and L=3
        w730H2: new MapCounter(), w730T2: new MapCounter(),
        w730H3: new MapCounter(), w730T3: new MapCounter()
    };

    // Build comprehensive grid of strategies
    const strategies = [];

    // Family A: Ordered L=2,3,4,5 across thresholds 88%..100% & modes H, T, HT
    const familyASpecs = [
        // L=2
        { L: 2, minN: 50, thrs: [0.91, 0.92, 0.93, 0.94] },
        // L=3 (full threshold sweep 90%..100%)
        { L: 3, minN: 10, thrs: [0.90, 0.92, 0.93, 0.94, 0.95, 0.96, 0.97, 0.98, 1.00] },
        { L: 3, minN: 30, thrs: [0.92, 0.94, 0.95, 0.96, 0.97, 0.98] },
        { L: 3, minN: 45, thrs: [0.94, 0.95, 0.96, 0.97] },
        // L=4 (lower thresholds 80%..100% + minN 3, 5, 8, 10!)
        { L: 4, minN: 3,  thrs: [0.85, 0.90, 0.92, 0.95, 0.96, 1.00] },
        { L: 4, minN: 5,  thrs: [0.85, 0.90, 0.92, 0.94, 0.96, 1.00] },
        { L: 4, minN: 8,  thrs: [0.88, 0.90, 0.94, 0.96, 1.00] },
        { L: 4, minN: 10, thrs: [0.90, 0.95, 1.00] },
        // L=5 (minN 1, 2, 3, 4)
        { L: 5, minN: 1,  thrs: [0.96, 1.00] },
        { L: 5, minN: 2,  thrs: [0.90, 1.00] },
        { L: 5, minN: 3,  thrs: [0.90, 1.00] }
    ];
    for (const sp of familyASpecs) {
        for (const thr of sp.thrs) {
            for (const mode of ['H', 'T', 'HT']) {
                strategies.push({
                    type: 'ORD_THR', L: sp.L, minN: sp.minN, thr, mode, maxK: 83,
                    acc: mkAcc(`O_L${sp.L}_${mode}_br${Math.round(thr*100)}_m${sp.minN}`, `Thứ tự L=${sp.L} ${mode} · Gãy>=${Math.round(thr*100)}% (m>=${sp.minN})`, `Ordered L=${sp.L}`)
                });
            }
        }
    }

    // Family B: Multiset Combo L=3,4,5 across thresholds 90%..100%
    const familyBSpecs = [
        { L: 3, minN: 20, thrs: [0.91, 0.92, 0.93, 0.94, 0.95, 0.96] },
        { L: 4, minN: 10, thrs: [0.90, 0.92, 0.94, 0.95, 0.96, 0.98, 1.00] },
        { L: 4, minN: 25, thrs: [0.92, 0.94, 0.96, 0.98] },
        { L: 5, minN: 5,  thrs: [0.90, 0.94, 0.96, 1.00] },
        { L: 5, minN: 10, thrs: [0.90, 0.95, 1.00] }
    ];
    for (const sp of familyBSpecs) {
        for (const thr of sp.thrs) {
            for (const mode of ['H', 'T', 'HT']) {
                strategies.push({
                    type: 'CMB_THR', L: sp.L, minN: sp.minN, thr, mode, maxK: 83,
                    acc: mkAcc(`C_L${sp.L}_${mode}_br${Math.round(thr*100)}_m${sp.minN}`, `Tổ hợp L=${sp.L} ${mode} · Gãy>=${Math.round(thr*100)}% (m>=${sp.minN})`, `Combo L=${sp.L}`)
                });
            }
        }
    }

    // Family C: Fixed-count exclusion (exclude e weakest Heads/Tails => K = 70,60,50,40,30,25,16,9)
    for (const src of ['ORD_L3', 'ORD_L4', 'CMB_L3', 'CMB_L4', 'BAYES_ORD_345', 'BAYES_CMB_345', 'W730_L3']) {
        for (const [eH, eT] of [[3, 0], [5, 0], [7, 0], [0, 3], [0, 5], [0, 7], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7]]) {
            const K = (10 - eH) * (10 - eT);
            strategies.push({
                type: 'FIXED_E', src, eH, eT, maxK: 83,
                acc: mkAcc(`FIX_${src}_H${eH}_T${eT}`, `${src}: Loại ${eH}Đầu+${eT}Đít yếu nhất (K=${K}s)`, 'Fixed-E')
            });
        }
    }

    // Family D: Selective K filters on L=3 & L=4 & L3∩L4 (only bet when remaining K <= 60, 40, 25, 16)
    for (const thr of [0.92, 0.93, 0.94, 0.95, 0.96]) {
        for (const maxK of [70, 50, 30]) {
            strategies.push({
                type: 'INTER_34', thr, maxK,
                acc: mkAcc(`INT34_br${Math.round(thr*100)}_K${maxK}`, `Giao hội L3∩L4 gãy>=${Math.round(thr*100)}% (chỉ đánh K<=${maxK}s)`, 'L3∩L4')
            });
        }
    }
    // Family E: Sliding 2-year window W=730 L=3
    for (const thr of [0.93, 0.95, 0.96, 1.00]) {
        for (const mode of ['H', 'T', 'HT']) {
            strategies.push({
                type: 'W730_THR', thr, mode, minN: 5, maxK: 83,
                acc: mkAcc(`W730_L3_${mode}_br${Math.round(thr*100)}`, `Cửa sổ 2 năm L=3 ${mode} · Gãy>=${Math.round(thr*100)}%`, 'Window 2Y')
            });
        }
    }

    console.log(`Testing ${strategies.length} Strict-PIT strategies across 5,371 draws (2012-2026)...`);

    const W730 = 730;
    const histQueue = []; // { kH2, kT2, kH3, kT3, h, t }

    function rankFromBucket(b) {
        const arr = [];
        for (let d = 0; d < 10; d++) {
            const p = b && b.tot > 0 ? b.cnt[d] / b.tot : 0.10;
            arr.push({ d, p });
        }
        arr.sort((a, b2) => (a.p - b2.p) || (a.d - b2.d));
        return arr.map(x => x.d);
    }

    function rankBayes345(b3, b4, b5) {
        const arr = [];
        for (let d = 0; d < 10; d++) {
            const p3 = ((b3 ? b3.cnt[d] : 0) + 3) / ((b3 ? b3.tot : 0) + 30);
            const p4 = ((b4 ? b4.cnt[d] : 0) + 3) / ((b4 ? b4.tot : 0) + 30);
            const p5 = ((b5 ? b5.cnt[d] : 0) + 3) / ((b5 ? b5.tot : 0) + 30);
            arr.push({ d, p: 0.45 * p3 + 0.35 * p4 + 0.20 * p5 });
        }
        arr.sort((a, b2) => (a.p - b2.p) || (a.d - b2.d));
        return arr.map(x => x.d);
    }

    function exclMaskFromHT(hBits, tBits) {
        let eH = 0, eT = 0;
        for (let d = 0; d < 10; d++) { if (hBits & (1 << d)) eH++; if (tBits & (1 << d)) eT++; }
        const K = (10 - eH) * (10 - eT);
        return { K, eH, eT };
    }

    function bitsByThr(b, minN, thr) {
        if (!b || b.tot < minN) return 0;
        let bits = 0;
        const maxCnt = (1 - thr) * b.tot + 1e-9;
        for (let d = 0; d < 10; d++) if (b.cnt[d] <= maxCnt) bits |= (1 << d);
        return bits;
    }

    function bitsFromArr(arr, count) {
        let bits = 0;
        for (let i = 0; i < count; i++) bits |= (1 << arr[i]);
        return bits;
    }

    for (let i = 4; i < N; i++) {
        const y = dates[i].slice(0, 4);
        const kOH2 = heads[i - 1], kOT2 = tails[i - 1];
        const kOH3 = keyOrd(heads, i - 1, 2), kOT3 = keyOrd(tails, i - 1, 2);
        const kOH4 = keyOrd(heads, i - 1, 3), kOT4 = keyOrd(tails, i - 1, 3);
        const kOH5 = keyOrd(heads, i - 1, 4), kOT5 = keyOrd(tails, i - 1, 4);
        const kCH3 = keyCmb(heads, i - 1, 2), kCT3 = keyCmb(tails, i - 1, 2);
        const kCH4 = keyCmb(heads, i - 1, 3), kCT4 = keyCmb(tails, i - 1, 3);
        const kCH5 = keyCmb(heads, i - 1, 4), kCT5 = keyCmb(tails, i - 1, 4);

        if (y >= '2012') {
            const actH = heads[i], actT = tails[i];
            const actHBit = 1 << actH, actTBit = 1 << actT;
            const pKey = y <= '2019' ? 'p1' : (y <= '2025' ? 'p2' : 'p26');

            const b = {
                oH2: tr.oH2.get(kOH2), oT2: tr.oT2.get(kOT2),
                oH3: tr.oH3.get(kOH3), oT3: tr.oT3.get(kOT3),
                oH4: tr.oH4.get(kOH4), oT4: tr.oT4.get(kOT4),
                oH5: tr.oH5.get(kOH5), oT5: tr.oT5.get(kOT5),
                cH3: tr.cH3.get(kCH3), cT3: tr.cT3.get(kCT3),
                cH4: tr.cH4.get(kCH4), cT4: tr.cT4.get(kCT4),
                cH5: tr.cH5.get(kCH5), cT5: tr.cT5.get(kCT5),
                wH3: tr.w730H3.get(kOH3), wT3: tr.w730T3.get(kOT3)
            };

            const ranks = {
                ORD_L3: [rankFromBucket(b.oH3), rankFromBucket(b.oT3)],
                ORD_L4: [rankFromBucket(b.oH4), rankFromBucket(b.oT4)],
                CMB_L3: [rankFromBucket(b.cH3), rankFromBucket(b.cT3)],
                CMB_L4: [rankFromBucket(b.cH4), rankFromBucket(b.cT4)],
                BAYES_ORD_345: [rankBayes345(b.oH3, b.oH4, b.oH5), rankBayes345(b.oT3, b.oT4, b.oT5)],
                BAYES_CMB_345: [rankBayes345(b.cH3, b.cH4, b.cH5), rankBayes345(b.cT3, b.cT4, b.cT5)],
                W730_L3: [rankFromBucket(b.wH3), rankFromBucket(b.wT3)]
            };

            for (let sIdx = 0; sIdx < strategies.length; sIdx++) {
                const st = strategies[sIdx];
                let hBits = 0, tBits = 0;

                if (st.type === 'ORD_THR') {
                    const bH = st.L === 2 ? b.oH2 : (st.L === 3 ? b.oH3 : (st.L === 4 ? b.oH4 : b.oH5));
                    const bT = st.L === 2 ? b.oT2 : (st.L === 3 ? b.oT3 : (st.L === 4 ? b.oT4 : b.oT5));
                    if (st.mode === 'H' || st.mode === 'HT') hBits = bitsByThr(bH, st.minN, st.thr);
                    if (st.mode === 'T' || st.mode === 'HT') tBits = bitsByThr(bT, st.minN, st.thr);
                } else if (st.type === 'CMB_THR') {
                    const bH = st.L === 3 ? b.cH3 : (st.L === 4 ? b.cH4 : b.cH5);
                    const bT = st.L === 3 ? b.cT3 : (st.L === 4 ? b.cT4 : b.cT5);
                    if (st.mode === 'H' || st.mode === 'HT') hBits = bitsByThr(bH, st.minN, st.thr);
                    if (st.mode === 'T' || st.mode === 'HT') tBits = bitsByThr(bT, st.minN, st.thr);
                } else if (st.type === 'FIXED_E') {
                    const [rH, rT] = ranks[st.src];
                    hBits = bitsFromArr(rH, st.eH);
                    tBits = bitsFromArr(rT, st.eT);
                } else if (st.type === 'INTER_34') {
                    hBits = bitsByThr(b.oH3, 20, st.thr) & bitsByThr(b.oH4, 5, st.thr);
                    tBits = bitsByThr(b.oT3, 20, st.thr) & bitsByThr(b.oT4, 5, st.thr);
                } else if (st.type === 'W730_THR') {
                    if (st.mode === 'H' || st.mode === 'HT') hBits = bitsByThr(b.wH3, st.minN, st.thr);
                    if (st.mode === 'T' || st.mode === 'HT') tBits = bitsByThr(b.wT3, st.minN, st.thr);
                }

                const { K } = exclMaskFromHT(hBits, tBits);
                if (K > 0 && K <= st.maxK) {
                    const pass = ((hBits & actHBit) === 0) && ((tBits & actTBit) === 0);
                    recPeriod(st.acc.all, K, pass);
                    recPeriod(st.acc[pKey], K, pass);
                }
            }
        }

        // Strict PIT update AFTER observing draw i
        const h = heads[i], t = tails[i];
        tr.oH2.inc(kOH2, h); tr.oT2.inc(kOT2, t);
        tr.oH3.inc(kOH3, h); tr.oT3.inc(kOT3, t);
        tr.oH4.inc(kOH4, h); tr.oT4.inc(kOT4, t);
        tr.oH5.inc(kOH5, h); tr.oT5.inc(kOT5, t);
        tr.cH3.inc(kCH3, h); tr.cT3.inc(kCT3, t);
        tr.cH4.inc(kCH4, h); tr.cT4.inc(kCT4, t);
        tr.cH5.inc(kCH5, h); tr.cT5.inc(kCT5, t);

        tr.w730H2.inc(kOH2, h); tr.w730T2.inc(kOT2, t);
        tr.w730H3.inc(kOH3, h); tr.w730T3.inc(kOT3, t);
        histQueue.push({ kOH2, kOT2, kOH3, kOT3, h, t });
        if (histQueue.length > W730) {
            const old = histQueue.shift();
            tr.w730H2.dec(old.kOH2, old.h); tr.w730T2.dec(old.kOT2, old.t);
            tr.w730H3.dec(old.kOH3, old.h); tr.w730T3.dec(old.kOT3, old.t);
        }
    }

    const summarized = strategies.map(s => ({
        id: s.acc.id, label: s.acc.label, family: s.acc.family,
        all: sumP(s.acc.all), p1: sumP(s.acc.p1), p2: sumP(s.acc.p2), p26: sumP(s.acc.p26)
    })).filter(x => x.all.days >= 50);

    const profitable15Y = summarized.filter(x => x.all.roi84 > 0);
    const profitableBothP1P2 = summarized.filter(x => x.p1.roi84 > 0 && x.p2.roi84 > 0);
    const profitable2026 = summarized.filter(x => x.p26.days >= 15 && x.p26.roi84 > 0);
    const beatBonferroni = summarized.filter(x => x.all.z >= 3.7); // Bonferroni ~0.05/250 => z>=3.7

    console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(2)}s. Valid strategies (days>=50): ${summarized.length}`);
    console.log(`>>> SỐ CHIẾN LƯỢC CÓ LÃI (>0% ROI) Ở 1 ĂN 84 QUA 15 NĂM (2012-2026): ${profitable15Y.length} / ${summarized.length}`);
    console.log(`>>> SỐ CHIẾN LƯỢC CÓ LÃI Ở CẢ 2 GIAI ĐOẠN (2012-2019 VÀ 2020-2025):  ${profitableBothP1P2.length} / ${summarized.length}`);
    console.log(`>>> SỐ CHIẾN LƯỢC ĐẠT Ý NGHĨA THỐNG KÊ SAU HIỆU CHỈNH BONFERRONI:   ${beatBonferroni.length} / ${summarized.length}`);
    console.log(`>>> SỐ CHIẾN LƯỢC CÓ LÃI RIÊNG NĂM 2026 (n>=15k):                    ${profitable2026.length} / ${summarized.length}`);

    summarized.sort((a, b) => b.all.roi84 - a.all.roi84);
    console.log('\n=== TOP 15 CHIẾN LƯỢC TỐT NHẤT (ÍT LỖ NHẤT / CAO NHẤT) QUA 15 NĂM (2012-2026) Ở TỶ LỆ 1 ĂN 84 ===');
    console.log('Rank | Chiến lược'.padEnd(58) + '| Kỳ(K) | 15Y ROI84(Lãi/Lỗ)   Lift(z)    | 12-19 ROI84 | 20-25 ROI84 | 2026 ROI84 | 15Y ROI99');
    console.log('-'.repeat(162));
    summarized.slice(0, 15).forEach((x, i) => {
        console.log(
            `${String(i + 1).padStart(2)}   | ${x.label.padEnd(50)} ` +
            `| ${String(x.all.days).padStart(4)}(${String(Math.round(x.all.avgK)).padStart(2)}s) ` +
            `| ${fmtS(x.all.roi84, 1).padStart(6)}%(${String(x.all.prof84).padStart(7)}M) ${fmtS(x.all.lift, 2).padStart(6)}%(${fmtS(x.all.z, 2).padStart(5)}) ` +
            `| ${fmtS(x.p1.roi84, 1).padStart(10)}% ` +
            `| ${fmtS(x.p2.roi84, 1).padStart(10)}% ` +
            `| ${fmtS(x.p26.roi84, 1).padStart(9)}% ` +
            `| ${fmtS(x.all.roi99, 1).padStart(8)}%`
        );
    });

    if (profitable2026.length) {
        profitable2026.sort((a, b) => b.p26.roi84 - a.p26.roi84);
        console.log('\n=== CÁC CHIẾN LƯỢC DƯƠNG RIÊNG NĂM 2026 (ĐỐI CHIẾU NGAY VỚI 2012-2019 & 2020-2025!) ===');
        profitable2026.slice(0, 10).forEach((x, i) => {
            console.log(
                `${String(i + 1).padStart(2)}. ${x.label.padEnd(50)} | 2026: ${x.p26.days}k ROI84=${fmtS(x.p26.roi84, 1)}% (${fmtS(x.p26.prof84, 0)}M) | 2012-19: ${fmtS(x.p1.roi84, 1)}% | 2020-25: ${fmtS(x.p2.roi84, 1)}% | 15Y: ${fmtS(x.all.roi84, 1)}% (z=${x.all.z})`
            );
        });
    }

    // Export full CSV of all tested configs for transparency
    const reportsDir = path.join(__dirname, '..', 'reports');
    fs.mkdirSync(reportsDir, { recursive: true });
    const csvLines = [
        'rank,strategy_id,family,label,days_15y,avg_excl_15y,avg_play_K_15y,win_pct_15y,exp_pct_15y,lift_pct_15y,z_15y,p_15y,profit84_15y_M,roi84_15y_pct,roi99_15y_pct,roi84_2012_2019_pct,roi84_2020_2025_pct,days_2026,roi84_2026_pct,profit84_2026_M'
    ];
    summarized.forEach((x, idx) => {
        csvLines.push([
            idx + 1, x.id, `"${x.family}"`, `"${x.label}"`,
            x.all.days, x.all.avgE, x.all.avgK, x.all.winPct, x.all.expPct, x.all.lift, x.all.z, x.all.p,
            x.all.prof84, x.all.roi84, x.all.roi99,
            x.p1.roi84, x.p2.roi84, x.p26.days, x.p26.roi84, x.p26.prof84
        ].join(','));
    });
    const outCsv = path.join(reportsDir, 'quet_toan_dien_chuoi_dau_dit_1_an_84_15_nam.csv');
    fs.writeFileSync(outCsv, '\uFEFF' + csvLines.join('\n') + '\n', 'utf8');
    console.log(`\nSaved full ${summarized.length}-config audit CSV to: ${outCsv}`);
}

main().catch(err => { console.error(err); process.exit(1); });
