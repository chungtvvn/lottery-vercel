/**
 * RESEARCH: ÔM LÔ (TỶ LỆ 22 ĂN 80) — 20 NĂM STRICT PIT (2007–2026)
 * -----------------------------------------------------------------
 * Mô hình Ôm Lô:
 *   - Mỗi ngày chọn E số (00..99) để Ôm (1 điểm/số = thu 22 đơn vị/số).
 *   - Thu vào ngày D: 22 × E
 *   - Đền ngày D:     80 × (tổng số nháy của E số trong 27 giải ngày D)
 *   - Lãi/Lỗ ngày D:  22×E − 80×nháy
 *   - Ngẫu nhiên:     E[nháy/số] = 0.270 → Lãi TB = +0.40×E/ngày → ROI_rand = +1.818%
 *   - Hòa vốn:        0.275 nháy/số/ngày (22 / 80 = 0.275)
 *   - Kỹ năng thật:   nháy/số < 0.270, z_skill > 0, ROI > +1.82%, Disc & Hold đều vượt +1.82%
 */

'use strict';

const lotteryService = require('../lib/services/lotteryService');

const PRIZE27_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

function extract27FromRaw(row) {
    if (!row) return [];
    const out = [];
    for (const k of PRIZE27_KEYS) {
        const v = row[k];
        if (v === null || v === undefined) continue;
        const s = String(v).trim();
        if (/^\d+$/.test(s)) out.push(s.padStart(2, '0').slice(-2));
    }
    return out;
}

const STAKE_PER_PT = 22;
const PAYOUT_PER_HIT = 80;
const EXP_NHAY = 0.27;
const SD_NHAY_1 = Math.sqrt(27 * 0.01 * 0.99); // ~0.5170 per number per day (hypergeometric/binomial approx)

function isoWeekKey(dateStr) {
    const dt = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
    const dayNum = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const ys = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const wn = Math.ceil((((dt - ys) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(wn).padStart(2, '0')}`;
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

function rankAsc100(arr) {
    return Array.from({ length: 100 }, (_, i) => i).sort((a, b) => (arr[a] - arr[b]) || (a - b));
}

function rankDesc100(arr) {
    return Array.from({ length: 100 }, (_, i) => i).sort((a, b) => (arr[b] - arr[a]) || (a - b));
}

function rankAsc10(arr) {
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (arr[a] - arr[b]) || (a - b));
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

function createTracker(name) {
    return {
        name,
        n: 0, totalDays: 0,
        eSum: 0, nhaySum: 0, hitNumSum: 0, winDays: 0,
        prof: 0, eq: 0, peak: 0, maxDD: 0,
        discE: 0, discNhay: 0, discProf: 0,
        holdE: 0, holdNhay: 0, holdProf: 0,
        y26E: 0, y26Nhay: 0, y26Prof: 0,
        byY: new Map(), byM: new Map(), byW: new Map()
    };
}

function record(tr, dStr, pickedNums, counts27) {
    tr.totalDays++;
    if (!pickedNums || pickedNums.length === 0) return;
    const E = pickedNums.length;
    let nhay = 0, hitNums = 0;
    for (let i = 0; i < E; i++) {
        const c = counts27[pickedNums[i]];
        nhay += c;
        if (c > 0) hitNums++;
    }
    const pf = STAKE_PER_PT * E - PAYOUT_PER_HIT * nhay;

    tr.n++;
    tr.eSum += E;
    tr.nhaySum += nhay;
    tr.hitNumSum += hitNums;
    if (pf > 0) tr.winDays++;
    tr.prof += pf;
    tr.eq += pf;
    if (tr.eq > tr.peak) tr.peak = tr.eq;
    else if (tr.peak - tr.eq > tr.maxDD) tr.maxDD = tr.peak - tr.eq;

    const yr = dStr.slice(0, 4), ym = dStr.slice(0, 7), wk = isoWeekKey(dStr);
    tr.byY.set(yr, (tr.byY.get(yr) || 0) + pf);
    tr.byM.set(ym, (tr.byM.get(ym) || 0) + pf);
    tr.byW.set(wk, (tr.byW.get(wk) || 0) + pf);

    if (yr <= '2018') { tr.discE += E; tr.discNhay += nhay; tr.discProf += pf; }
    else { tr.holdE += E; tr.holdNhay += nhay; tr.holdProf += pf; }
    if (yr === '2026') { tr.y26E += E; tr.y26Nhay += nhay; tr.y26Prof += pf; }
}

function summarize(tr) {
    if (tr.n === 0 || tr.eSum === 0) return null;
    const avgE = tr.eSum / tr.n;
    const nhayPerNum = tr.nhaySum / tr.eSum;
    const hitRate = (tr.hitNumSum / tr.eSum) * 100;
    const winDayPct = (tr.winDays / tr.n) * 100;
    const stake = tr.eSum * STAKE_PER_PT;
    const roi = (tr.prof / stake) * 100;
    const discRoi = tr.discE > 0 ? (tr.discProf / (tr.discE * STAKE_PER_PT)) * 100 : 0;
    const holdRoi = tr.holdE > 0 ? (tr.holdProf / (tr.holdE * STAKE_PER_PT)) * 100 : 0;
    const y26Roi = tr.y26E > 0 ? (tr.y26Prof / (tr.y26E * STAKE_PER_PT)) * 100 : 0;

    // z-score: positive when nhay < expected (0.27 * eSum)
    const expTotalNhay = tr.eSum * EXP_NHAY;
    const sdTotal = Math.sqrt(tr.eSum) * SD_NHAY_1;
    const zSkill = sdTotal > 0 ? (expTotalNhay - tr.nhaySum) / sdTotal : 0;

    const yVals = [...tr.byY.values()], mVals = [...tr.byM.values()], wVals = [...tr.byW.values()];
    const posY = yVals.filter(v => v > 0).length;
    const posM = mVals.filter(v => v > 0).length;
    const posW = wVals.filter(v => v > 0).length;
    const annP = yVals.length ? tr.prof / yVals.length : 0;
    const calmar = tr.maxDD > 0 ? annP / tr.maxDD : 0;

    return {
        name: tr.name,
        n: tr.n,
        cov: (tr.n / tr.totalDays) * 100,
        avgE,
        nhayPerNum,
        hitRate,
        winDayPct,
        zSkill,
        prof: tr.prof,
        roi,
        discRoi,
        holdRoi,
        y26Roi,
        maxDD: tr.maxDD,
        calmar,
        posY, totY: yVals.length,
        posMPct: mVals.length ? (posM / mVals.length) * 100 : 0,
        posWPct: wVals.length ? (posW / wVals.length) * 100 : 0
    };
}

async function main() {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    console.log(`Loaded ${N} draws: ${raw[0].date} -> ${raw[N - 1].date}`);

    const dates = new Array(N);
    const countsAll = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const arr27 = extract27FromRaw(raw[i]);
        const c = new Int32Array(100);
        for (const s of arr27) {
            const num = parseInt(s, 10);
            if (!Number.isNaN(num) && num >= 0 && num < 100) c[num]++;
        }
        countsAll[i] = c;
    }

    // Trackers
    const ema3 = new Float64Array(100).fill(0.27);
    const ema7 = new Float64Array(100).fill(0.27);
    const ema21 = new Float64Array(100).fill(0.27);
    const ema60 = new Float64Array(100).fill(0.27);
    const ema180 = new Float64Array(100).fill(0.27);
    const ema730 = new Float64Array(100).fill(0.27);
    const a3 = 2 / 4, a7 = 2 / 8, a21 = 2 / 22, a60 = 2 / 61, a180 = 2 / 181, a730 = 2 / 731;

    const emaH7 = new Float64Array(10).fill(2.7), emaH60 = new Float64Array(10).fill(2.7);
    const emaT7 = new Float64Array(10).fill(2.7), emaT60 = new Float64Array(10).fill(2.7);

    const lastSeen = new Int32Array(100).fill(-20);
    const win5 = new Int32Array(100);
    const win14 = new Int32Array(100);
    const win30 = new Int32Array(100);

    // Markov 1-step (prev hit -> today nhay)
    const mkCnt = new Float64Array(100 * 100);
    const mkTot = new Float64Array(100);

    const qSpread = new RollingQuantile(730);
    const qGanSpread = new RollingQuantile(730);

    const T = {};
    const addT = (k) => { T[k] = createTracker(k); return T[k]; };
    for (const E of [10, 15, 20, 25, 30, 40, 50]) {
        addT(`anti_m4s_bot${E}`);
        addT(`anti_ema7_bot${E}`);
        addT(`anti_ema21_bot${E}`);
        addT(`anti_ema60_bot${E}`);
        addT(`anti_ema180_bot${E}`);
        addT(`anti_ema730_bot${E}`);
        addT(`gan_top${E}`);
        addT(`hot3_top${E}`);
        addT(`hot5_top${E}`);
        addT(`hot14_top${E}`);
        addT(`cold_combo_bot${E}`);
        addT(`anti_markov_bot${E}`);
    }
    for (const E of [10, 20, 30]) {
        addT(`anti_m4s_bot${E}_t65`);
        addT(`anti_m4s_bot${E}_t50`);
        addT(`cold_combo_bot${E}_t65`);
        addT(`cold_combo_bot${E}_t50`);
        addT(`head_cold${E}`);
        addT(`tail_cold${E}`);
    }
    addT('gan_gte10');
    addT('gan_gte15');
    addT('roi_prev0_bot20');
    addT('roi_prev1plus_bot20');
    addT('rand_first20');
    addT('rand_first30');

    const prevZero20 = Array.from({ length: 20 }, (_, i) => i);
    const prevFirst30 = Array.from({ length: 30 }, (_, i) => i);

    for (let i = 0; i < N; i++) {
        const dStr = dates[i];
        const c = countsAll[i];

        if (i >= 60 && dStr >= '2007-01-01') {
            const m4s = new Float64Array(100);
            const gap = new Float64Array(100);
            const mkScore = new Float64Array(100);
            const prevC = countsAll[i - 1];

            // Compute Markov expected nhay given yesterday's hits
            let activePrev = 0;
            for (let x = 0; x < 100; x++) if (prevC[x] > 0) activePrev++;
            for (let y = 0; y < 100; y++) {
                if (activePrev > 0) {
                    let sumP = 0;
                    for (let x = 0; x < 100; x++) {
                        if (prevC[x] > 0) {
                            sumP += (mkCnt[x * 100 + y] + 2.7) / (mkTot[x] + 10);
                        }
                    }
                    mkScore[y] = sumP / activePrev;
                } else mkScore[y] = 0.27;
            }

            for (let x = 0; x < 100; x++) {
                m4s[x] = 0.25 * (ema3[x] - ema21[x]) + 0.25 * (ema7[x] - ema60[x]) + 0.25 * (ema60[x] - ema180[x]) + 0.25 * (ema180[x] - ema730[x]);
                gap[x] = i - lastSeen[x];
            }

            const zM4s = zNorm100(m4s);
            const zE60 = zNorm100(ema60);
            const zE180 = zNorm100(ema180);
            const zE730 = zNorm100(ema730);
            const zGap = zNorm100(gap);
            const zMk = zNorm100(mkScore);
            const zRoi = new Float64Array(100);
            for (let x = 0; x < 100; x++) zRoi[x] = prevC[x] >= 2 ? 1.5 : (prevC[x] === 1 ? 0.5 : -0.4);

            // Cold combo: low M4S + low EMA180/730 + high Gan + low prevRoi + low Markov
            const coldCombo = new Float64Array(100);
            for (let x = 0; x < 100; x++) {
                coldCombo[x] = -0.35 * zM4s[x] - 0.25 * zE180[x] - 0.15 * zE730[x] + 0.15 * zGap[x] - 0.15 * zRoi[x] - 0.15 * zMk[x];
                // Wait: higher coldCombo = MORE cold/safe to Om!
            }

            const ordM4sAsc = rankAsc100(m4s);
            const ordE7Asc = rankAsc100(ema7);
            const ordE21Asc = rankAsc100(ema21);
            const ordE60Asc = rankAsc100(ema60);
            const ordE180Asc = rankAsc100(ema180);
            const ordE730Asc = rankAsc100(ema730);
            const ordGanDesc = rankDesc100(gap);
            const ordHot5Desc = rankDesc100(win5);
            const ordHot14Desc = rankDesc100(win14);
            const ordColdComboDesc = rankDesc100(coldCombo); // highest coldCombo = safest to Om
            const ordMkAsc = rankAsc100(mkScore);

            // Hot 3 days
            const h3 = new Float64Array(100);
            for (let k = 1; k <= 3; k++) {
                const pc = countsAll[i - k];
                for (let x = 0; x < 100; x++) h3[x] += pc[x];
            }
            const ordHot3Desc = rankDesc100(h3);

            // Spread for gating
            let bot10 = 0, top10 = 0;
            for (let k = 0; k < 10; k++) {
                bot10 += m4s[ordM4sAsc[k]];
                top10 += m4s[ordM4sAsc[99 - k]];
            }
            const spread = (top10 - bot10) / 10;
            const pass65 = spread >= qSpread.quantile(0.35);
            const pass50 = spread >= qSpread.quantile(0.50);
            qSpread.push(spread);

            for (const E of [10, 15, 20, 25, 30, 40, 50]) {
                record(T[`anti_m4s_bot${E}`], dStr, ordM4sAsc.slice(0, E), c);
                record(T[`anti_ema7_bot${E}`], dStr, ordE7Asc.slice(0, E), c);
                record(T[`anti_ema21_bot${E}`], dStr, ordE21Asc.slice(0, E), c);
                record(T[`anti_ema60_bot${E}`], dStr, ordE60Asc.slice(0, E), c);
                record(T[`anti_ema180_bot${E}`], dStr, ordE180Asc.slice(0, E), c);
                record(T[`anti_ema730_bot${E}`], dStr, ordE730Asc.slice(0, E), c);
                record(T[`gan_top${E}`], dStr, ordGanDesc.slice(0, E), c);
                record(T[`hot3_top${E}`], dStr, ordHot3Desc.slice(0, E), c);
                record(T[`hot5_top${E}`], dStr, ordHot5Desc.slice(0, E), c);
                record(T[`hot14_top${E}`], dStr, ordHot14Desc.slice(0, E), c);
                record(T[`cold_combo_bot${E}`], dStr, ordColdComboDesc.slice(0, E), c);
                record(T[`anti_markov_bot${E}`], dStr, ordMkAsc.slice(0, E), c);
            }

            for (const E of [10, 20, 30]) {
                if (pass65) record(T[`anti_m4s_bot${E}_t65`], dStr, ordM4sAsc.slice(0, E), c);
                if (pass50) record(T[`anti_m4s_bot${E}_t50`], dStr, ordM4sAsc.slice(0, E), c);
                if (pass65) record(T[`cold_combo_bot${E}_t65`], dStr, ordColdComboDesc.slice(0, E), c);
                if (pass50) record(T[`cold_combo_bot${E}_t50`], dStr, ordColdComboDesc.slice(0, E), c);

                // Cold Head / Tail
                const rH = rankAsc10(emaH60), rT = rankAsc10(emaT60);
                const hc = [], tc = [];
                const cntD = E / 10;
                for (let k = 0; k < cntD; k++) {
                    for (let d2 = 0; d2 < 10; d2++) { hc.push(rH[k] * 10 + d2); tc.push(d2 * 10 + rT[k]); }
                }
                record(T[`head_cold${E}`], dStr, hc, c);
                record(T[`tail_cold${E}`], dStr, tc, c);
            }

            const g10 = [], g15 = [];
            for (let x = 0; x < 100; x++) { if (gap[x] >= 10) g10.push(x); if (gap[x] >= 15) g15.push(x); }
            if (g10.length) record(T.gan_gte10, dStr, g10, c);
            if (g15.length) record(T.gan_gte15, dStr, g15, c);

            // Prev = 0 vs Prev >= 1 filtered from cold_combo_bot20
            const bot20NotPrev = [], bot20Prev = [];
            for (let k = 0; k < 100; k++) {
                const x = ordColdComboDesc[k];
                if (prevC[x] === 0 && bot20NotPrev.length < 20) bot20NotPrev.push(x);
                if (prevC[x] > 0 && bot20Prev.length < 20) bot20Prev.push(x);
            }
            record(T.roi_prev0_bot20, dStr, bot20NotPrev, c);
            if (bot20Prev.length >= 10) record(T.roi_prev1plus_bot20, dStr, bot20Prev, c);

            record(T.rand_first20, dStr, prevZero20, c);
            record(T.rand_first30, dStr, prevFirst30, c);
        }

        // Update state strictly AFTER day i
        if (i >= 1) {
            const pc = countsAll[i - 1];
            for (let x = 0; x < 100; x++) {
                if (pc[x] > 0) {
                    mkTot[x]++;
                    for (let y = 0; y < 100; y++) if (c[y] > 0) mkCnt[x * 100 + y] += c[y];
                }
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
            ema3[x] = (1 - a3) * ema3[x] + a3 * nh;
            ema7[x] = (1 - a7) * ema7[x] + a7 * nh;
            ema21[x] = (1 - a21) * ema21[x] + a21 * nh;
            ema60[x] = (1 - a60) * ema60[x] + a60 * nh;
            ema180[x] = (1 - a180) * ema180[x] + a180 * nh;
            ema730[x] = (1 - a730) * ema730[x] + a730 * nh;

            win5[x] += nh; if (i >= 5) win5[x] -= countsAll[i - 5][x];
            win14[x] += nh; if (i >= 14) win14[x] -= countsAll[i - 14][x];
            win30[x] += nh; if (i >= 30) win30[x] -= countsAll[i - 30][x];
        }
        for (let d = 0; d < 10; d++) {
            emaH7[d] = (1 - a7) * emaH7[d] + a7 * hSum[d];
            emaH60[d] = (1 - a60) * emaH60[d] + a60 * hSum[d];
            emaT7[d] = (1 - a7) * emaT7[d] + a7 * tSum[d];
            emaT60[d] = (1 - a60) * emaT60[d] + a60 * tSum[d];
        }
    }

    const results = Object.values(T).map(summarize).filter(Boolean);
    results.sort((a, b) => b.zSkill - a.zSkill);

    console.log('\n=== TOP 30 BY Z-SKILL (LOWEST NHAY/NUM, 20Y STRICT PIT 2007-2026) ===');
    console.log('Name'.padEnd(26) + ' | Days |  E  | Nhay/s |  zSkill |    ROI% | Disc%  | Hold%  |  2026% |  Prof(pts) | MaxDD |  Cal | Yrs  |  Mo% |  Wk%');
    console.log('-'.repeat(145));
    for (const r of results.slice(0, 30)) {
        console.log(
            r.name.padEnd(26) + ' | ' +
            String(r.n).padStart(4) + ' | ' +
            r.avgE.toFixed(1).padStart(4) + '| ' +
            r.nhayPerNum.toFixed(4).padStart(6) + ' | ' +
            (r.zSkill >= 0 ? '+' : '') + r.zSkill.toFixed(2).padStart(6) + ' | ' +
            (r.roi >= 0 ? '+' : '') + r.roi.toFixed(2).padStart(6) + '% | ' +
            (r.discRoi >= 0 ? '+' : '') + r.discRoi.toFixed(1).padStart(5) + '% | ' +
            (r.holdRoi >= 0 ? '+' : '') + r.holdRoi.toFixed(1).padStart(5) + '% | ' +
            (r.y26Roi >= 0 ? '+' : '') + r.y26Roi.toFixed(1).padStart(5) + '% | ' +
            Math.round(r.prof).toString().padStart(10) + ' | ' +
            Math.round(r.maxDD).toString().padStart(5) + ' | ' +
            r.calmar.toFixed(2).padStart(4) + ' | ' +
            `${r.posY}/${r.totY}`.padStart(4) + ' | ' +
            r.posMPct.toFixed(0).padStart(3) + '% | ' +
            r.posWPct.toFixed(0).padStart(3) + '%'
        );
    }

    console.log('\n=== TOP 15 BY CALMAR (SMOOTHNESS) ===');
    const byCal = [...results].filter(r => r.n >= 2000).sort((a, b) => b.calmar - a.calmar);
    for (const r of byCal.slice(0, 15)) {
        console.log(`${r.name.padEnd(26)} | E=${r.avgE.toFixed(1)} | Nhay=${r.nhayPerNum.toFixed(4)} | z=${r.zSkill.toFixed(2)} | ROI=${r.roi.toFixed(2)}% (D:${r.discRoi.toFixed(1)}% H:${r.holdRoi.toFixed(1)}% 26:${r.y26Roi.toFixed(1)}%) | Cal=${r.calmar.toFixed(2)} | Yrs=${r.posY}/${r.totY} | Mo=${r.posMPct.toFixed(0)}% | Wk=${r.posWPct.toFixed(0)}%`);
    }

    console.log('\n=== BASELINES ===');
    for (const r of results.filter(x => x.name.startsWith('rand_'))) {
        console.log(`${r.name.padEnd(26)} | E=${r.avgE.toFixed(1)} | Nhay=${r.nhayPerNum.toFixed(4)} | z=${r.zSkill.toFixed(2)} | ROI=${r.roi.toFixed(2)}% | Cal=${r.calmar.toFixed(2)} | Yrs=${r.posY}/${r.totY} | Mo=${r.posMPct.toFixed(0)}% | Wk=${r.posWPct.toFixed(0)}%`);
    }
}

main().catch(e => { console.error(e); process.exit(1); });
