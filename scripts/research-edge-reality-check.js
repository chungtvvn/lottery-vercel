/**
 * KIỂM ĐỊNH "LỢI THẾ THẬT HAY MAY MẮN" — REALITY CHECK (Strict PIT)
 * ------------------------------------------------------------------
 * 1. So sánh từng chiến lược với ĐƯỜNG CƠ SỞ NGẪU NHIÊN có cùng cấu trúc (kỳ vọng toán học thuần):
 *    - Đề: mỗi số có xác suất 1% là ĐB -> kỳ vọng hit = k/100
 *    - Lô: kỳ vọng số nháy / con = 27/100 = 0.27 -> ROI ngẫu nhiên = 0.27*8000/2200 - 1 = -1.8%
 *    Dùng z-test trên ROI/ngày (CLT) + hiệu chỉnh Bonferroni cho ~65 biến thể đã thử trong toàn bộ nghiên cứu.
 * 2. Walk-forward META-SELECTION: mỗi tháng chỉ dùng dữ liệu QUÁ KHỨ để chọn chiến lược tốt nhất (trailing 180 ngày),
 *    đánh tháng kế tiếp -> loại bỏ hoàn toàn thiên lệch "chọn người thắng sau khi đã biết kết quả".
 */
'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { getDeTinhGonReportAsync } = require('../lib/services/deTinhGonService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');
const { createPitTracker, updatePitTracker, extractOngoingLinearStreaks, scoreDaySignals } = require('../lib/services/basicLinearStreakSignalService');
const { rankSuperFusionNumbers } = require('../lib/services/lowCapitalOptimalService');

const N_TESTED = 65; // tổng số biến thể đã thử qua các vòng nghiên cứu
const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((+v || 0).toFixed(1));
const r2 = v => Number((+v || 0).toFixed(2));

function erfc(x) {
    const t = 1 / (1 + 0.5 * Math.abs(x));
    const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? y : 2 - y;
}
const pOneSided = z => 0.5 * erfc(z / Math.SQRT2);

// rows: [{date, stakeK, payoutK, played, isHit}] ; baseRoi: ROI kỳ vọng ngẫu nhiên
function testVsRandom(rows, baseRoi) {
    const act = rows.filter(r => r.played !== false && r.stakeK > 0);
    const n = act.length;
    if (n < 20) return null;
    const rets = act.map(r => r.payoutK / r.stakeK - 1);
    const mean = rets.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) || 1e-9;
    const z = (mean - baseRoi) / (sd / Math.sqrt(n));
    const p = pOneSided(z);
    const sK = act.reduce((a, r) => a + r.stakeK, 0), pK = act.reduce((a, r) => a + r.payoutK, 0);
    return { n, roi: r1(((pK - sK) / sK) * 100), baseRoi: r1(baseRoi * 100), z: r2(z), p: Number(p.toExponential(2)), pBonf: Number(Math.min(1, p * N_TESTED).toExponential(2)), profitM: r1((pK - sK) / 1000) };
}

function evalLo(date, nums, cnt, w = () => 1) {
    let s = 0, p = 0, h = 0;
    for (const n of nums) { const k = w(n); if (k <= 0) continue; s += k * 2200; p += k * (cnt[n] || 0) * 8000; h += cnt[n] || 0; }
    return { date, played: s > 0, isHit: h > 0, stakeK: s, payoutK: p };
}
function evalDe(date, x2, x1, sp, x3 = []) {
    const s = x3.length * 3000 + x2.length * 2000 + x1.length * 1000;
    const p = x3.includes(sp) ? 252000 : x2.includes(sp) ? 168000 : x1.includes(sp) ? 84000 : 0;
    return { date, played: s > 0, isHit: p > 0, stakeK: s, payoutK: p };
}

async function main() {
    await lotteryService.loadRawData();
    setLiveDrawsFromRaw(lotteryService.getRawData() || []);
    const cd = loadCompactDraws();
    const dl = cd.map(([iso, p]) => ({ iso: String(iso).slice(0, 10), special: pad2(p[0]) }));
    const dtg = await getDeTinhGonReportAsync({ forceRefresh: false });
    const dtgMap = new Map((dtg?.settledLedger || []).map(r => [String(r.date).slice(0, 10), r]));
    const pit = createPitTracker();

    const LO = { 'Lô Top2 Borda': [], 'Lô Top6 Borda': [], 'Lô Pure Phẳng ≥2AI': [], 'Lô Pure Đa Tầng': [], 'Lô Pure 0.5x Linear': [], 'Lô Pure Lọc Ngưỡng': [], 'Lô Top2 Bỏ Ngày Đỏ': [], 'Xiên2 Top2': [], 'Xiên2 Vàng/Tốt': [] };
    const DE = { 'Đề Super10 (3X2+7X1)': [], 'Đề Super15 (3X2+12X1)': [], 'Đề Super10 X3/X2': [], 'Đề Core X2 lọc': [], 'Đề Governor gốc': [] };
    const deHits = { 'Đề Super10 (3X2+7X1)': [10, 0], 'Đề Super15 (3X2+12X1)': [15, 0], 'Đề Super10 X3/X2': [10, 0] };

    for (let i = 0; i < cd.length; i++) {
        const d = String(cd[i][0]).slice(0, 10);
        const p27 = cd[i][1].map(pad2), sp = p27[0];
        const cnt = {}; p27.forEach(n => { cnt[n] = (cnt[n] || 0) + 1; });
        let og = null, lin = null;
        if (i >= 1) { og = extractOngoingLinearStreaks(dl, i - 1); lin = scoreDaySignals(og, pit, i / 365); }

        if (i >= 60 && d >= '2024-01-01' && lin) {
            const ev = evaluateDynamicLo5AiDay(cd.slice(0, i), cd[i][1]);
            if (ev && ev.settled) {
                const vm = ev.bordaRank?.votesMap || {}, pure = ev.pureNums || [], t2 = ev.top2 || [], t6 = ev.top6 || [];
                const m = lin.tier === 'SUPER_GOOD' ? 1.5 : lin.tier === 'GOOD' ? 1 : 0.5;
                const prev = new Set(cd[i - 1][1].map(pad2));
                const drop = t2.filter(n => prev.has(n)).length;
                const vs = (vm[t2[0]]?.count || 0) + (vm[t2[1]]?.count || 0);
                const red = drop === 2 || vs <= 3;
                const good = !red && lin.tier !== 'INSUFFICIENT' && (lin.tier === 'SUPER_GOOD' || drop === 0);
                const xh = t2.length === 2 && cnt[t2[0]] && cnt[t2[1]];
                const x = { date: d, played: true, isHit: !!xh, stakeK: 1000, payoutK: xh ? 17000 : 0 };
                LO['Lô Top2 Borda'].push(evalLo(d, t2, cnt));
                LO['Lô Top6 Borda'].push(evalLo(d, t6, cnt));
                LO['Lô Pure Phẳng ≥2AI'].push(evalLo(d, pure, cnt));
                LO['Lô Pure Đa Tầng'].push(evalLo(d, pure, cnt, n => vm[n]?.count || 2));
                LO['Lô Pure 0.5x Linear'].push(evalLo(d, pure, cnt, n => (vm[n]?.count || 2) * 0.5 * m));
                LO['Lô Pure Lọc Ngưỡng'].push(lin.tier === 'INSUFFICIENT' ? { date: d, played: false, stakeK: 0, payoutK: 0 } : evalLo(d, pure, cnt));
                LO['Lô Top2 Bỏ Ngày Đỏ'].push(red ? { date: d, played: false, stakeK: 0, payoutK: 0 } : evalLo(d, t2, cnt));
                LO['Xiên2 Top2'].push(x);
                LO['Xiên2 Vàng/Tốt'].push(good ? x : { date: d, played: false, stakeK: 0, payoutK: 0 });
            }
        }
        if (d >= '2026-01-01' && lin) {
            const r = dtgMap.get(d);
            if (r) {
                const sk = !!r.governor?.isSkill;
                const g3 = sk ? (r.consensus?.tri_tier?.x3 || []).map(pad2) : [];
                const g2 = sk ? (r.consensus?.tri_tier?.x2 || []).map(pad2) : [];
                const g1 = sk ? (r.consensus?.tri_tier?.x1 || []).map(pad2) : (r.sweetSpot?.pool15 || []).map(pad2);
                const core = (r.consensus?.core_intersect?.numbers || []).map(pad2);
                const rk = rankSuperFusionNumbers(g3, g2, g1, core, (r.triCore?.paB?.x2 || []).map(pad2), (r.triCore?.paB?.x1 || []).map(pad2), lin);
                const b20 = new Set(lin.exclBayes20 || []);
                DE['Đề Super10 (3X2+7X1)'].push(evalDe(d, rk.slice(0, 3), rk.slice(3, 10), sp));
                DE['Đề Super15 (3X2+12X1)'].push(evalDe(d, rk.slice(0, 3), rk.slice(3, 15), sp));
                DE['Đề Super10 X3/X2'].push(evalDe(d, rk.slice(3, 10), [], sp, rk.slice(0, 3)));
                DE['Đề Core X2 lọc'].push(evalDe(d, core.filter(n => !b20.has(n)), core.filter(n => b20.has(n)), sp));
                DE['Đề Governor gốc'].push(evalDe(d, g2, g1, sp, g3));
                if (rk.slice(0, 10).includes(sp)) { deHits['Đề Super10 (3X2+7X1)'][1]++; deHits['Đề Super10 X3/X2'][1]++; }
                if (rk.slice(0, 15).includes(sp)) deHits['Đề Super15 (3X2+12X1)'][1]++;
            }
        }
        if (og) updatePitTracker(pit, og, sp, dl[i - 1].iso);
    }

    // ---------- PHẦN 1: SO VỚI NGẪU NHIÊN ----------
    console.log(`=== PHẦN 1: LỢI THẾ SO VỚI DÀN NGẪU NHIÊN CÙNG CẤU TRÚC (Bonferroni × ${N_TESTED}) ===`);
    console.log('Chiến lược'.padEnd(24), 'Kỳ'.padStart(5), 'ROI%'.padStart(7), 'NgẫuN%'.padStart(7), 'z'.padStart(6), 'p'.padStart(9), 'p·Bonf'.padStart(9), 'Kết luận');
    const verdict = t => t.pBonf < 0.05 ? '✅ Lợi thế thật (qua Bonferroni)' : t.p < 0.05 ? '🟡 Dương nhưng có thể do chọn lọc' : '❌ Chưa phân biệt được với may mắn';
    const LO_BASE = 0.27 * 8000 / 2200 - 1; // -1.8%
    const pAppear = 1 - Math.pow(0.99, 27); // ≈23.8% một số bất kỳ có mặt trong 27 giải
    const X2_BASE = pAppear * pAppear * 17 - 1; // ≈ -3.9%
    for (const [k, rows] of Object.entries(LO)) {
        for (const [lbl, f] of [['3N', () => true], ['24-25', r => r.date < '2026'], ['2026', r => r.date >= '2026']]) {
            const t = testVsRandom(rows.filter(f), k.startsWith('Xiên') ? X2_BASE : LO_BASE);
            if (!t) continue;
            console.log(`${k} [${lbl}]`.padEnd(24), String(t.n).padStart(5), `${t.roi}`.padStart(7), `${t.baseRoi}`.padStart(7), `${t.z}`.padStart(6), String(t.p).padStart(9), String(t.pBonf).padStart(9), verdict(t));
        }
    }
    console.log('');
    for (const [k, rows] of Object.entries(DE)) {
        const sz = rows[0] ? 0 : 0;
        // ROI ngẫu nhiên của Đề luôn = 84/100*(tổng hệ số)/(tổng vốn) - 1 = -16%
        const t = testVsRandom(rows, 0.84 - 1);
        const t1 = testVsRandom(rows.filter(r => r.date < '2026-08-28'), -0.16);
        const t2 = testVsRandom(rows.filter(r => r.date >= '2026-08-28'), -0.16);
        console.log(`${k}`.padEnd(24), String(t.n).padStart(5), `${t.roi}`.padStart(7), `${t.baseRoi}`.padStart(7), `${t.z}`.padStart(6), String(t.p).padStart(9), String(t.pBonf).padStart(9), verdict(t), `| H1 z=${t1?.z} | Live z=${t2?.z}`);
    }
    console.log('\nKiểm định tần suất trúng Đề (nhị thức, kỳ vọng k/100):');
    for (const [k, [sz, hits]] of Object.entries(deHits)) {
        const n = DE[k].length, p0 = sz / 100, mu = n * p0, sd = Math.sqrt(n * p0 * (1 - p0));
        const z = (hits - mu) / sd;
        console.log(`  ${k}: ${hits}/${n} = ${r1(hits / n * 100)}% vs ngẫu nhiên ${sz}% | z=${r2(z)} p=${pOneSided(z).toExponential(2)} p·Bonf=${Math.min(1, pOneSided(z) * N_TESTED).toExponential(2)}`);
    }

    // ---------- PHẦN 2: WALK-FORWARD META-SELECTION ----------
    console.log('\n=== PHẦN 2: WALK-FORWARD TỰ CHỌN CHIẾN LƯỢC (chỉ dùng quá khứ, chọn lại mỗi tháng) ===');
    const metaSelect = (pool, startMonth, lookbackDays, scoreFn, label) => {
        const names = Object.keys(pool);
        const byDate = new Map();
        for (const k of names) for (const r of pool[k]) { if (!byDate.has(r.date)) byDate.set(r.date, {}); byDate.get(r.date)[k] = r; }
        const dates = [...byDate.keys()].sort();
        const months = [...new Set(dates.map(d => d.slice(0, 7)))].filter(m => m >= startMonth);
        const out = []; const picks = [];
        for (const m of months) {
            const past = dates.filter(d => d < `${m}-01`).slice(-lookbackDays);
            let best = null, bestSc = -Infinity;
            for (const k of names) {
                const rows = past.map(d => byDate.get(d)[k]).filter(Boolean).filter(r => r.played !== false && r.stakeK > 0);
                if (rows.length < 40) continue;
                const sc = scoreFn(rows);
                if (sc > bestSc) { bestSc = sc; best = k; }
            }
            picks.push(`${m}:${best ? best.slice(0, 18) : '—'}`);
            for (const d of dates.filter(x => x.startsWith(m))) {
                const r = best ? byDate.get(d)[best] : null;
                if (r) out.push(r);
            }
        }
        const act = out.filter(r => r.played !== false && r.stakeK > 0);
        const s = act.reduce((a, r) => a + r.stakeK, 0), p = act.reduce((a, r) => a + r.payoutK, 0);
        let eq = 0, pk = 0, dd = 0; for (const r of act) { eq += r.payoutK - r.stakeK; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
        console.log(`\n▶ ${label}: ${act.length} kỳ | Lãi ${r1((p - s) / 1000)}M | ROI ${r1((p - s) / s * 100)}% | MaxDD ${r1(dd / 1000)}M | P/DD ${dd ? r2((p - s) / dd) : '-'}`);
        console.log('   Lịch sử lựa chọn:', picks.join(' · '));
        return out;
    };
    const roiScore = rows => { const s = rows.reduce((a, r) => a + r.stakeK, 0); return (rows.reduce((a, r) => a + r.payoutK, 0) - s) / s; };
    const calmarScore = rows => { let eq = 0, pk = 0, dd = 1; for (const r of rows) { eq += r.payoutK - r.stakeK; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); } return eq / dd; };
    metaSelect(LO, '2024-07', 180, roiScore, 'Lô/Xiên — chọn theo ROI 180 ngày (từ 07/2024)');
    metaSelect(LO, '2024-07', 180, calmarScore, 'Lô/Xiên — chọn theo Calmar 180 ngày (từ 07/2024)');
    metaSelect(DE, '2026-04', 90, roiScore, 'Đề — chọn theo ROI 90 ngày (từ 04/2026)');
    metaSelect(DE, '2026-04', 90, calmarScore, 'Đề — chọn theo Calmar 90 ngày (từ 04/2026)');
}

main().catch(e => { console.error(e); process.exit(1); });
