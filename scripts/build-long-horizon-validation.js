/**
 * KIỂM CHỨNG DÀI HẠN BỘ ĐÈN DAY-EDGE (Vàng/Tốt/Trung tính/Đỏ) — 2010–2026, Strict PIT
 * Lưu kết quả tổng hợp ra data/long_horizon_validation.json để giao diện hiển thị.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws, FastDeState, computeDe5AIScores } = require('../lib/services/ai5EnsembleDeService');
const { evaluateDynamicLo5AiDay } = require('../lib/services/ai5DynamicLoEngine');
const { createPitTracker, updatePitTracker, extractOngoingLinearStreaks, scoreDaySignals } = require('../lib/services/basicLinearStreakSignalService');

const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((+v || 0).toFixed(1));
const r2 = v => Number((+v || 0).toFixed(2));
const LO_B = 0.27 * 8000 / 2200 - 1;
const PA = 1 - Math.pow(0.99, 27);
const X2_B = PA * PA * 17 - 1;

function st(rows, base) {
    const a = rows.filter(r => r.stakeK > 0);
    const n = a.length;
    if (n < 15) return { n, roi: null, z: null, win: null, profitM: 0 };
    const rets = a.map(r => r.payoutK / r.stakeK - 1);
    const m = rets.reduce((x, y) => x + y, 0) / n;
    const sd = Math.sqrt(rets.reduce((x, y) => x + (y - m) ** 2, 0) / (n - 1)) || 1e-9;
    const s = a.reduce((x, r) => x + r.stakeK, 0), p = a.reduce((x, r) => x + r.payoutK, 0);
    return { n, roi: r1((p - s) / s * 100), z: r2((m - base) / (sd / Math.sqrt(n))), win: r1(a.filter(r => r.payoutK > r.stakeK).length / n * 100), profitM: r1((p - s) / 1000) };
}

async function main() {
    await lotteryService.loadRawData();
    setLiveDrawsFromRaw(lotteryService.getRawData() || []);
    const cd = loadCompactDraws();
    const dl = cd.map(([iso, p]) => ({ iso: String(iso).slice(0, 10), special: pad2(p[0]) }));
    const pit = createPitTracker();
    const deState = new FastDeState(cd, 0);
    const rows = [];

    for (let i = 0; i < cd.length; i++) {
        const d = String(cd[i][0]).slice(0, 10);
        const p27 = cd[i][1].map(pad2), sp = p27[0];
        const cnt = {}; p27.forEach(n => { cnt[n] = (cnt[n] || 0) + 1; });
        let og = null, lin = null;
        if (i >= 1) { og = extractOngoingLinearStreaks(dl, i - 1); lin = scoreDaySignals(og, pit, i / 365); }
        if (d >= '2008-01-01' && i >= 600 && lin) {
            const ev = evaluateDynamicLo5AiDay(cd.slice(0, i), cd[i][1]);
            if (ev && ev.settled) {
                const vm = ev.bordaRank?.votesMap || {};
                const t2 = ev.top2 || [], t6 = ev.top6 || [], pure = ev.pureNums || [];
                const prev = new Set(cd[i - 1][1].map(pad2));
                const drop = t2.filter(n => prev.has(n)).length;
                const vs = (vm[t2[0]]?.count || 0) + (vm[t2[1]]?.count || 0);
                let level = 'NEUTRAL';
                if (drop === 2 || vs <= 3) level = 'RED';
                else if (lin.tier === 'SUPER_GOOD' && drop === 0 && vs >= 4) level = 'GOLD';
                else if (lin.tier !== 'INSUFFICIENT' && (lin.tier === 'SUPER_GOOD' || drop === 0) && vs >= 4) level = 'GOOD';
                const L = nums => { let s = 0, p = 0; for (const n of nums) { s += 2200; p += (cnt[n] || 0) * 8000; } return { stakeK: s, payoutK: p }; };
                const xh = t2.length === 2 && cnt[t2[0]] && cnt[t2[1]];
                const res = computeDe5AIScores(cd, i, deState.deAll, deState.deSeen);
                const rk = res.ranking.map(x => x[0]);
                rows.push({
                    date: d, level,
                    top2: L(t2), top6: L(t6), pure: L(pure),
                    xien: { stakeK: 1000, payoutK: xh ? 17000 : 0 },
                    deTop25: { stakeK: 25000, payoutK: rk.slice(0, 25).includes(sp) ? 84000 : 0 }
                });
            }
        }
        deState.advance(i, cd[i][1][0]);
        if (og) updatePitTracker(pit, og, sp, dl[i - 1].iso);
    }

    const periods = [
        { id: 'p2008_2019', label: '2008–2019', f: r => r.date < '2020-01-01' },
        { id: 'p2020_2025', label: '2020–2025', f: r => r.date >= '2020-01-01' && r.date < '2026-01-01' },
        { id: 'p2026', label: '2026', f: r => r.date >= '2026-01-01' },
        { id: 'pAll', label: '2008–2026', f: () => true }
    ];
    const strategies = [
        { id: 'top2', name: 'Lô Song Thủ Top 2 5AI', base: LO_B },
        { id: 'top6', name: 'Lô Lục Thủ Top 6 5AI', base: LO_B },
        { id: 'pure', name: 'Lô 5AI Phẳng ≥2 AI', base: LO_B },
        { id: 'xien', name: 'Xiên 2 Top 2 5AI', base: X2_B },
        { id: 'deTop25', name: 'Đề 5AI Ensemble Top 25 (dữ liệu thô)', base: -0.16 }
    ];

    console.log('=== BỘ ĐÈN DAY-EDGE QUA 19 NĂM ===');
    const edgeTable = [];
    for (const lv of ['GOLD', 'GOOD', 'NEUTRAL', 'RED']) {
        const out = { level: lv, periods: {} };
        for (const p of periods) {
            const sub = rows.filter(r => r.level === lv && p.f(r));
            out.periods[p.id] = { top2: st(sub.map(r => r.top2), LO_B), pure: st(sub.map(r => r.pure), LO_B), xien: st(sub.map(r => r.xien), X2_B) };
        }
        edgeTable.push(out);
        console.log(lv.padEnd(8) + periods.map(p => {
            const o = out.periods[p.id];
            return `| ${p.label} n=${o.top2.n} T2 ${o.top2.roi}% Pure ${o.pure.roi}% X2 ${o.xien.roi}%`.padEnd(52);
        }).join(''));
    }

    console.log('\n=== CHIẾN LƯỢC CHÍNH THEO GIAI ĐOẠN & TỪNG NĂM ===');
    const years = [...new Set(rows.map(r => r.date.slice(0, 4)))].sort();
    const stratTable = strategies.map(s => {
        const byPeriod = {};
        for (const p of periods) byPeriod[p.id] = st(rows.filter(p.f).map(r => r[s.id]), s.base);
        const byYear = years.map(y => ({ year: y, ...st(rows.filter(r => r.date.startsWith(y)).map(r => r[s.id]), s.base) }));
        const posYears = byYear.filter(y => y.roi != null && y.roi > s.base * 100).length;
        console.log(`${s.name.padEnd(36)} ${periods.map(p => `${p.label}: ${byPeriod[p.id].roi}% (z ${byPeriod[p.id].z})`).join(' | ')} | Năm vượt ngẫu nhiên: ${posYears}/${years.length}`);
        return { ...s, randomRoi: r1(s.base * 100), byPeriod, byYear, yearsBeatRandom: posYears, totalYears: years.length };
    });

    const out = {
        generatedAt: new Date().toISOString(),
        dataThrough: rows[rows.length - 1].date,
        totalDays: rows.length,
        periods: periods.map(({ id, label }) => ({ id, label })),
        strategies: stratTable,
        edgeTable,
        notes: [
            'Toàn bộ tính 100% Strict PIT (chỉ dùng dữ liệu trước ngày quay), chạy lại engine Lô 5AI Động trên 19 năm.',
            'Engine được thiết kế & tinh chỉnh năm 2026 → giai đoạn 2008–2019 là kiểm chứng ngoài mẫu thật sự.',
            'z-score so với dàn ngẫu nhiên cùng cấu trúc: Lô −1.8%, Xiên 2 −3.9%, Đề −16%. |z| ≥ 2 mới đáng chú ý.'
        ]
    };
    const outPath = path.join(__dirname, '..', 'data', 'long_horizon_validation.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(out));
    console.log(`\nĐã lưu ${outPath}`);
}

main().catch(e => { console.error(e); process.exit(1); });
