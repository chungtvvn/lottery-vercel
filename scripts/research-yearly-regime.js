/**
 * PHÂN TÍCH TỪNG NĂM & BỘ BÁM CHẾ ĐỘ (REGIME SWITCH) — 2008–2026, 100% Strict PIT
 * --------------------------------------------------------------------------------
 * Câu hỏi 1: Năm 2026 có bất thường so với 18 năm trước không? (đếm số năm |z|>2; kỳ vọng ngẫu nhiên ~5%)
 * Câu hỏi 2: Lợi thế có "bám dai" không? Nếu tháng trước tốt thì tháng sau có tốt không?
 *   -> Tự tương quan ROI theo tháng + quy tắc bật/tắt: chỉ đánh tháng m nếu ROI trailing K tháng > ngưỡng.
 *   -> Chọn (K, ngưỡng) trên TRAIN 2010–2019, kiểm tra trên TEST 2020–2026.
 */
'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws, FastDeState, computeDe5AIScores } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');

const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((+v || 0).toFixed(1));
const r2 = v => Number((+v || 0).toFixed(2));

function zOf(rows, base) {
    const a = rows.filter(r => r.stakeK > 0);
    const n = a.length;
    if (n < 20) return { n, roi: 0, z: 0 };
    const rets = a.map(r => r.payoutK / r.stakeK - 1);
    const m = rets.reduce((x, y) => x + y, 0) / n;
    const sd = Math.sqrt(rets.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1)) || 1e-9;
    const s = a.reduce((x, r) => x + r.stakeK, 0), p = a.reduce((x, r) => x + r.payoutK, 0);
    return { n, roi: r1((p - s) / s * 100), z: r2((m - base) / (sd / Math.sqrt(n))), profitK: p - s, stakeK: s };
}

async function main() {
    await lotteryService.loadRawData();
    setLiveDrawsFromRaw(lotteryService.getRawData() || []);
    const cd = loadCompactDraws();
    const deState = new FastDeState(cd, 0);
    const S = { loTop2: [], loPure: [], loTop6: [], deHot25: [], deCold10Excl: [], deTop40: [] };
    const LO_B = 0.27 * 8000 / 2200 - 1;

    for (let i = 0; i < cd.length; i++) {
        const d = String(cd[i][0]).slice(0, 10);
        const p27 = cd[i][1].map(pad2), sp = p27[0];
        const cnt = {}; p27.forEach(n => { cnt[n] = (cnt[n] || 0) + 1; });
        if (d >= '2008-01-01' && i >= 600) {
            const ev = evaluateDynamicLo5AiDay(cd.slice(0, i), cd[i][1]);
            if (ev && ev.settled) {
                const L = nums => { let s = 0, p = 0; for (const n of nums) { s += 2200; p += (cnt[n] || 0) * 8000; } return { date: d, stakeK: s, payoutK: p }; };
                S.loTop2.push(L(ev.top2 || []));
                S.loTop6.push(L(ev.top6 || []));
                S.loPure.push(L(ev.pureNums || []));
            }
            const res = computeDe5AIScores(cd, i, deState.deAll, deState.deSeen);
            const rk = res.ranking.map(x => x[0]);
            const D = nums => ({ date: d, stakeK: nums.length * 1000, payoutK: nums.includes(sp) ? 84000 : 0 });
            S.deHot25.push(D(rk.slice(0, 25)));
            S.deTop40.push(D(rk.slice(0, 40)));
            S.deCold10Excl.push(D(rk.slice(0, 90))); // đánh 90 số, loại 10 số lạnh nhất
        }
        deState.advance(i, cd[i][1][0]);
    }

    const BASE = { loTop2: LO_B, loPure: LO_B, loTop6: LO_B, deHot25: -0.16, deCold10Excl: -0.16, deTop40: -0.16 };
    const NAME = { loTop2: 'Lô Top2 5AI', loPure: 'Lô Pure ≥2AI', loTop6: 'Lô Top6 5AI', deHot25: 'Đề Nóng Top25', deCold10Excl: 'Đề Loại 10 Lạnh', deTop40: 'Đề Top40' };

    // ---- 1. Từng năm ----
    console.log('=== 1. ROI & z THEO TỪNG NĂM (z>2 hoặc z<-2 là bất thường; kỳ vọng ngẫu nhiên ~1/20 năm) ===');
    const years = [...new Set(S.loTop2.map(r => r.date.slice(0, 4)))].sort();
    console.log('Năm  ' + Object.keys(S).map(k => NAME[k].padEnd(18)).join(''));
    const extreme = {};
    for (const y of years) {
        const cells = Object.keys(S).map(k => {
            const t = zOf(S[k].filter(r => r.date.startsWith(y)), BASE[k]);
            if (Math.abs(t.z) >= 2) extreme[k] = (extreme[k] || []).concat(`${y}(${t.z})`);
            return `${(t.roi >= 0 ? '+' : '') + t.roi}% z${t.z}`.padEnd(18);
        });
        console.log(`${y} ` + cells.join(''));
    }
    console.log('\nSố năm |z|≥2:');
    for (const k of Object.keys(S)) console.log(`  ${NAME[k].padEnd(18)} ${(extreme[k] || []).length}/${years.length} năm: ${(extreme[k] || []).join(', ') || '—'}`);

    // ---- 2. Tự tương quan theo tháng ----
    console.log('\n=== 2. TỰ TƯƠNG QUAN ROI THEO THÁNG (tháng t vs t+1) — 2008–2026 ===');
    const monthly = k => {
        const m = new Map();
        for (const r of S[k]) { const key = r.date.slice(0, 7); const o = m.get(key) || { s: 0, p: 0, rows: [] }; o.s += r.stakeK; o.p += r.payoutK; o.rows.push(r); m.set(key, o); }
        return [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([mo, o]) => ({ mo, roi: o.s ? (o.p - o.s) / o.s : 0, s: o.s, p: o.p, rows: o.rows }));
    };
    const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb); };
    for (const k of Object.keys(S)) {
        const M = monthly(k);
        const rets = M.map(x => x.roi);
        const roll3 = [];
        for (let i = 3; i < M.length; i++) roll3.push([(M[i - 1].roi + M[i - 2].roi + M[i - 3].roi) / 3, M[i].roi]);
        const c1 = corr(rets.slice(0, -1), rets.slice(1));
        const c3 = corr(roll3.map(x => x[0]), roll3.map(x => x[1]));
        const se = 1 / Math.sqrt(rets.length);
        console.log(`  ${NAME[k].padEnd(18)} n=${rets.length} tháng | ρ(1 tháng)=${r2(c1)} | ρ(TB 3 tháng → tháng sau)=${r2(c3)} | ngưỡng ý nghĩa ±${r2(1.96 * se)}`);
    }

    // ---- 3. Regime switch: chọn K & ngưỡng trên TRAIN 2010–2019, test 2020–2026 ----
    console.log('\n=== 3. BỘ BÁM CHẾ ĐỘ: chỉ đánh tháng m nếu ROI trailing K tháng > ngưỡng (TRAIN 2010–19 → TEST 2020–26) ===');
    const evalRule = (M, K, th, from, to) => {
        let s = 0, p = 0, played = 0, total = 0, eq = 0, pk = 0, dd = 0;
        for (let i = K; i < M.length; i++) {
            if (M[i].mo < from || M[i].mo > to) continue;
            total++;
            let ts = 0, tp = 0; for (let j = i - K; j < i; j++) { ts += M[j].s; tp += M[j].p; }
            const tr = ts ? (tp - ts) / ts : 0;
            if (tr > th) { played++; s += M[i].s; p += M[i].p; eq += M[i].p - M[i].s; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
        }
        return { played, total, roi: s ? (p - s) / s : 0, profitK: p - s, ddK: dd, rows: [] };
    };
    for (const k of Object.keys(S)) {
        const M = monthly(k);
        const base = BASE[k];
        const ths = [base - 0.05, base, base + 0.03, base + 0.06, base + 0.1];
        let best = null;
        for (const K of [1, 2, 3, 6, 12]) for (const th of ths) {
            const tr = evalRule(M, K, th, '2010-01', '2019-12');
            if (tr.played < 24) continue;
            if (!best || tr.roi > best.tr.roi) best = { K, th, tr };
        }
        const alwaysTr = evalRule(M, 1, -99, '2010-01', '2019-12');
        const alwaysTe = evalRule(M, 1, -99, '2020-01', '2026-12');
        const te = evalRule(M, best.K, best.th, '2020-01', '2026-12');
        // Per-day z for TEST rule days
        const playMonths = new Set();
        for (let i = best.K; i < M.length; i++) {
            if (M[i].mo < '2020-01') continue;
            let ts = 0, tp = 0; for (let j = i - best.K; j < i; j++) { ts += M[j].s; tp += M[j].p; }
            if (ts && (tp - ts) / ts > best.th) playMonths.add(M[i].mo);
        }
        const teZ = zOf(S[k].filter(r => playMonths.has(r.date.slice(0, 7))), base);
        console.log(`  ${NAME[k].padEnd(18)} Luôn đánh: TRAIN ${r1(alwaysTr.roi * 100)}% | TEST ${r1(alwaysTe.roi * 100)}%  ||  Quy tắc tốt nhất TRAIN: K=${best.K}, ngưỡng ${r1(best.th * 100)}% → TRAIN ${r1(best.tr.roi * 100)}% (${best.tr.played}/${best.tr.total} th) → TEST ${r1(te.roi * 100)}% (${te.played}/${te.total} th, z=${teZ.z}, lãi ${r1(te.profitK / 1000)}M)`);
    }
}

main().catch(e => { console.error(e); process.exit(1); });
