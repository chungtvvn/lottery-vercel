/**
 * KIỂM CHỨNG DÀI HẠN 2010–2026 (TRAIN/TEST THẬT SỰ) — 100% Strict PIT
 * --------------------------------------------------------------------
 * Vấn đề: các engine được thiết kế & tinh chỉnh trong năm 2026 -> số liệu 2026 dễ "đẹp" hơn thực tế.
 * Giải pháp: chạy lại engine chỉ dùng dữ liệu thô trên 14 năm 2010–2023 (chưa từng nhìn khi tinh chỉnh).
 *   - TRAIN (chọn biến thể): 2010–2023
 *   - TEST  (không đụng tới khi chọn): 2024–2026
 * Lô:  biến thể của Lô 5AI Động (Top2, Top4, Top6, Pure phẳng, Pure đa tầng, Vote≥3, lọc Linear, bỏ ngày đỏ, ...)
 * Đề:  5AI Ensemble Đề (tính thuần từ dữ liệu thô) ở nhiều cỡ dàn + lọc Bayes15.
 */
'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws, FastDeState, computeDe5AIScores } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');
const { createPitTracker, updatePitTracker, extractOngoingLinearStreaks, scoreDaySignals } = require('../lib/services/basicLinearStreakSignalService');

const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((+v || 0).toFixed(1));
const r2 = v => Number((+v || 0).toFixed(2));
const LO_BASE = 0.27 * 8000 / 2200 - 1;
const P_APPEAR = 1 - Math.pow(0.99, 27);
const X2_BASE = P_APPEAR * P_APPEAR * 17 - 1;
const DE_BASE = -0.16;

function erfc(x) {
    const t = 1 / (1 + 0.5 * Math.abs(x));
    const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? y : 2 - y;
}
const pOne = z => 0.5 * erfc(z / Math.SQRT2);

function stats(rows, base) {
    const a = rows.filter(r => r.played !== false && r.stakeK > 0);
    const n = a.length;
    if (n < 30) return { n, roi: 0, z: 0, p: 1, profitM: 0, dd: 0, win: 0 };
    const rets = a.map(r => r.payoutK / r.stakeK - 1);
    const m = rets.reduce((x, y) => x + y, 0) / n;
    const sd = Math.sqrt(rets.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1)) || 1e-9;
    const z = (m - base) / (sd / Math.sqrt(n));
    const s = a.reduce((x, r) => x + r.stakeK, 0), p = a.reduce((x, r) => x + r.payoutK, 0);
    let eq = 0, pk = 0, dd = 0, w = 0;
    for (const r of a) { eq += r.payoutK - r.stakeK; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); if (r.payoutK > r.stakeK) w++; }
    return { n, roi: r1((p - s) / s * 100), z: r2(z), p: Number(pOne(z).toExponential(1)), profitM: r1((p - s) / 1000), dd: r1(dd / 1000), win: r1(w / n * 100) };
}

const OFF = { played: false, stakeK: 0, payoutK: 0 };
function lo(nums, cnt, w = () => 1) {
    let s = 0, p = 0, h = 0;
    for (const n of nums) { const k = w(n); if (k <= 0) continue; s += k * 2200; p += k * (cnt[n] || 0) * 8000; h += cnt[n] || 0; }
    return s > 0 ? { played: true, stakeK: s, payoutK: p, isHit: h > 0 } : OFF;
}
function x2(pair, cnt) {
    if (pair.length < 2) return OFF;
    const h = cnt[pair[0]] && cnt[pair[1]];
    return { played: true, stakeK: 1000, payoutK: h ? 17000 : 0, isHit: !!h };
}
function deFlat(nums, sp) { return nums.length ? { played: true, stakeK: nums.length * 1000, payoutK: nums.includes(sp) ? 84000 : 0, isHit: nums.includes(sp) } : OFF; }
function deTier(x2n, x1n, sp) {
    const s = x2n.length * 2000 + x1n.length * 1000;
    const p = x2n.includes(sp) ? 168000 : x1n.includes(sp) ? 84000 : 0;
    return { played: s > 0, stakeK: s, payoutK: p, isHit: p > 0 };
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    setLiveDrawsFromRaw(lotteryService.getRawData() || []);
    const cd = loadCompactDraws();
    const dl = cd.map(([iso, p]) => ({ iso: String(iso).slice(0, 10), special: pad2(p[0]) }));
    const pit = createPitTracker();
    const firstIdx = cd.findIndex(d => String(d[0]) >= '2010-01-01');
    const deState = new FastDeState(cd, 0);

    const LO = {};
    const DE = {};
    const add = (M, k, d, r) => { (M[k] = M[k] || []).push({ date: d, ...r }); };

    for (let i = 0; i < cd.length; i++) {
        const d = String(cd[i][0]).slice(0, 10);
        const p27 = cd[i][1].map(pad2), sp = p27[0], spInt = cd[i][1][0];
        const cnt = {}; p27.forEach(n => { cnt[n] = (cnt[n] || 0) + 1; });
        let og = null, lin = null;
        if (i >= 1) { og = extractOngoingLinearStreaks(dl, i - 1); lin = scoreDaySignals(og, pit, i / 365); }

        if (i >= firstIdx && i >= 600 && lin) {
            // ---------- LÔ 5AI ĐỘNG ----------
            const ev = evaluateDynamicLo5AiDay(cd.slice(0, i), cd[i][1]);
            if (ev && ev.settled) {
                const vm = ev.bordaRank?.votesMap || {};
                const ranked = (ev.bordaRank?.ranked || []).map(x => x.number);
                const pure = ev.pureNums || [], t2 = ev.top2 || [], t6 = ev.top6 || [];
                const v3 = pure.filter(n => (vm[n]?.count || 0) >= 3);
                const prev = new Set(cd[i - 1][1].map(pad2));
                const drop = t2.filter(n => prev.has(n)).length;
                const vs = (vm[t2[0]]?.count || 0) + (vm[t2[1]]?.count || 0);
                const red = drop === 2 || vs <= 3;
                const linOk = lin.tier !== 'INSUFFICIENT';
                const linM = lin.tier === 'SUPER_GOOD' ? 1.5 : lin.tier === 'GOOD' ? 1 : 0.5;
                const pureNoDrop = pure.filter(n => !prev.has(n));
                const pureDrop = pure.filter(n => prev.has(n));
                const t2NoDrop = ranked.filter(n => !prev.has(n)).slice(0, 2);

                add(LO, 'L01 Top1 Bạch thủ', d, lo(t2.slice(0, 1), cnt));
                add(LO, 'L02 Top2 Song thủ', d, lo(t2, cnt));
                add(LO, 'L03 Top4', d, lo(ranked.slice(0, 4), cnt));
                add(LO, 'L04 Top6', d, lo(t6, cnt));
                add(LO, 'L05 Pure ≥2AI phẳng', d, lo(pure, cnt));
                add(LO, 'L06 Pure đa tầng', d, lo(pure, cnt, n => vm[n]?.count || 2));
                add(LO, 'L07 Vote≥3 phẳng', d, lo(v3, cnt));
                add(LO, 'L08 Pure lọc Linear', d, linOk ? lo(pure, cnt) : OFF);
                add(LO, 'L09 Pure 0.5x×Linear', d, lo(pure, cnt, n => (vm[n]?.count || 2) * 0.5 * linM));
                add(LO, 'L10 Top2 bỏ ngày đỏ', d, red ? OFF : lo(t2, cnt));
                add(LO, 'L11 Pure không Lô rơi', d, lo(pureNoDrop, cnt));
                add(LO, 'L12 Pure chỉ Lô rơi', d, lo(pureDrop, cnt));
                add(LO, 'L13 Top2 không Lô rơi', d, lo(t2NoDrop, cnt));
                add(LO, 'X01 Xiên2 Top2', d, x2(t2, cnt));
                add(LO, 'X02 Xiên2 Top2 không rơi', d, x2(t2NoDrop, cnt));
            }

            // ---------- ĐỀ 5AI ENSEMBLE (THÔ) ----------
            if (i >= 100) {
                const res = computeDe5AIScores(cd, i, deState.deAll, deState.deSeen);
                const rk = res.ranking.map(x => x[0]);
                const b15 = new Set(lin.exclBayes15 || []);
                const rkClean = rk.filter(n => !b15.has(n));
                for (const k of [10, 15, 25, 40, 50]) add(DE, `D Ens Top${k}`, d, deFlat(rk.slice(0, k), sp));
                add(DE, 'D Ens Bottom10 (ngược)', d, deFlat(rk.slice(90), sp));
                add(DE, 'D Ens Top10 lọc B15', d, deFlat(rkClean.slice(0, 10), sp));
                add(DE, 'D Ens Top40 lọc B15', d, deFlat(rkClean.slice(0, 40), sp));
                add(DE, 'D Ens 3X2+7X1', d, deTier(rk.slice(0, 3), rk.slice(3, 10), sp));
                add(DE, 'D Ens 3X2+12X1', d, deTier(rk.slice(0, 3), rk.slice(3, 15), sp));
                // Loại trừ thuần: đánh 85 số KHÔNG thuộc Bayes15
                add(DE, 'D Loại B15 (85s)', d, deFlat(Array.from({ length: 100 }, (_, x) => pad2(x)).filter(n => !b15.has(n)), sp));
            }
        }
        if (i >= 100 || true) deState.advance(i, spInt);
        if (og) updatePitTracker(pit, og, sp, dl[i - 1].iso);
    }
    console.log(`Hoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);

    const P = [
        ['TRAIN 2010–23', r => r.date < '2024-01-01'],
        ['TEST 2024–25', r => r.date >= '2024-01-01' && r.date < '2026-01-01'],
        ['TEST 2026', r => r.date >= '2026-01-01'],
        ['Live 28/8+', r => r.date >= '2026-08-28']
    ];
    const printBlock = (title, M, baseFn) => {
        console.log(`=== ${title} ===`);
        console.log('Biến thể'.padEnd(26) + P.map(([l]) => `| ${l.padEnd(24)}`).join(''));
        const rows = Object.entries(M).map(([k, arr]) => ({ k, s: P.map(([, f]) => stats(arr.filter(f), baseFn(k))) }));
        rows.sort((a, b) => b.s[0].z - a.s[0].z);
        for (const { k, s } of rows) {
            console.log(k.padEnd(26) + s.map(x => `| ${String(x.n).padStart(4)}k ${(x.roi >= 0 ? '+' : '') + x.roi}% z=${x.z}`.padEnd(26)).join(''));
        }
        // TRAIN-only selection -> TEST outcome
        const best = rows.filter(r => r.s[0].n >= 500).slice(0, 3);
        console.log('\n→ Top 3 chọn CHỈ dựa trên TRAIN 2010–23 (z cao nhất), kết quả ở TEST:');
        for (const b of best) {
            const all = M[b.k].filter(r => r.date >= '2024-01-01');
            const t = stats(all, baseFn(b.k));
            console.log(`   ${b.k.padEnd(26)} TRAIN z=${b.s[0].z} ROI ${b.s[0].roi}%  ==>  TEST 2024–26: ${t.n}k ROI ${t.roi}% z=${t.z} p=${t.p} Lãi ${t.profitM}M MaxDD ${t.dd}M`);
        }
        console.log('');
    };
    printBlock('LÔ & XIÊN 2 — 5AI ĐỘNG (vs ngẫu nhiên: Lô -1.8%, Xiên2 -3.9%)', LO, k => k.startsWith('X') ? X2_BASE : LO_BASE);
    printBlock('ĐỀ — 5AI ENSEMBLE THÔ (vs ngẫu nhiên -16%)', DE, () => DE_BASE);

    // Hit-rate test cho Đề Top-k (nhị thức)
    console.log('=== TẦN SUẤT TRÚNG ĐỀ TOP-K vs k% (toàn bộ 2010–2026) ===');
    for (const k of [10, 15, 25, 40, 50]) {
        const arr = DE[`D Ens Top${k}`];
        const n = arr.length, h = arr.filter(r => r.isHit).length, p0 = k / 100;
        const z = (h - n * p0) / Math.sqrt(n * p0 * (1 - p0));
        console.log(`  Top${k}: ${h}/${n} = ${r2(h / n * 100)}% vs ${k}% | z=${r2(z)}`);
    }
}

main().catch(e => { console.error(e); process.exit(1); });
