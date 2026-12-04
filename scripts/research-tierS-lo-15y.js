/**
 * NGHIÊN CỨU STRICT PIT 15 NĂM (2012–2026): DÙNG CẤM ĐỊA HẠNG S (10S) ĐÁNH LÔ
 * ----------------------------------------------------------------------------
 * 100% Strict Point-In-Time (D-1): chỉ đọc dữ liệu <= D-1 trước khi chốt dàn ngày D.
 * Quy tắc Lô phẳng chuẩn: 2.2M / 1 con (100đ), mỗi nháy xuất hiện trong 27 giải ăn 8.0M.
 * Kỳ vọng ngẫu nhiên: 0.2700 nháy/con/ngày -> ROI ngẫu nhiên = (0.27 * 8 / 2.2 - 1) = -1.82%.
 *
 * Kiểm chứng 6 biến thể rõ ràng:
 *   1. tierS_exact_dyn   : Đánh nguyên danh sách Cấm Địa Hạng S (chỉ ngày có Tier S, số lượng động)
 *   2. tierS_cap10       : Đánh Cấm Địa Hạng S tối đa 10 số (chỉ ngày có Tier S, xếp theo độ rủi ro Bayesian)
 *   3. tierS_only_ge10   : Chỉ đánh khi Cấm Địa Hạng S có >= 10 số (lấy top 10)
 *   4. tierS_only_le10   : Chỉ đánh khi Cấm Địa Hạng S có 1..10 số (hẹp tinh gọn)
 *   5. tierS_fill10_b15  : Luôn đánh đủ 10 số/ngày (ưu tiên Cấm Địa Hạng S, thiếu bù từ Top 10 Bayesian v2)
 *   6. bayes10_flat      : Top 10 Loại Bayesian v2 thuần (22M/ngày mọi ngày)
 */
'use strict';

const lotteryService = require('../lib/services/lotteryService');
const { extract27Prizes } = require('../lib/services/aiLotteryResearchService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

const START_DATE = '2012-01-01';
const LIVE_START = '2026-08-28';
const LO_BASE = (0.27 * 8000) / 2200 - 1; // -0.0181818...

const pad2 = v => String(v ?? '').padStart(2, '0').slice(-2);
const r1 = v => Number((Number(v) || 0).toFixed(1));
const r2 = v => Number((Number(v) || 0).toFixed(2));
const r4 = v => Number((Number(v) || 0).toFixed(4));

function erfc(x) {
    const t = 1 / (1 + 0.5 * Math.abs(x));
    const y = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? y : 2 - y;
}
const pOne = z => 0.5 * erfc(z / Math.SQRT2);

function wilsonLB(wins, total, z = 1.96) {
    if (!total || wins <= 0) return 0;
    const p = wins / total, z2 = z * z;
    return r1(Math.max(0, ((p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / (1 + z2 / total)) * 100));
}

function evalLo(date, nums, p27Count) {
    const list = [...new Set(nums.map(pad2))];
    if (!list.length) return { date, played: false, count: 0, hits: 0, stakeK: 0, payoutK: 0 };
    let hits = 0;
    for (const n of list) hits += (p27Count[n] || 0);
    return {
        date,
        played: true,
        count: list.length,
        hits,
        stakeK: list.length * 2200,
        payoutK: hits * 8000
    };
}

function summarize(rows) {
    const act = rows.filter(r => r.played && r.stakeK > 0);
    const days = act.length;
    if (!days) return { days: 0 };
    let stakeK = 0, payoutK = 0, totalNums = 0, totalHits = 0, wins = 0;
    let eq = 0, peak = 0, maxDD = 0, curLoss = 0, maxLoss = 0;
    const rets = [];
    for (const r of act) {
        stakeK += r.stakeK;
        payoutK += r.payoutK;
        totalNums += r.count;
        totalHits += r.hits;
        const prof = r.payoutK - r.stakeK;
        rets.push(r.payoutK / r.stakeK - 1);
        eq += prof;
        if (eq > peak) peak = eq;
        else if (peak - eq > maxDD) maxDD = peak - eq;
        if (prof > 0) { wins++; curLoss = 0; }
        else { curLoss++; if (curLoss > maxLoss) maxLoss = curLoss; }
    }
    const mean = rets.reduce((a, b) => a + b, 0) / days;
    const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, days - 1)) || 1e-9;
    const z = (mean - LO_BASE) / (sd / Math.sqrt(days));
    const profK = payoutK - stakeK;
    return {
        days,
        avgCount: r1(totalNums / days),
        totalHits,
        hitsPerNum: r4(totalHits / totalNums),
        wins,
        winRate: r1((wins / days) * 100),
        lb95: wilsonLB(wins, days),
        avgStakeM: r1((stakeK / days) / 1000),
        stakeM: r1(stakeK / 1000),
        profitM: r1(profK / 1000),
        roi: r1((profK / stakeK) * 100),
        z: r2(z),
        p: Number(pOne(z).toExponential(2)),
        maxDDM: r1(maxDD / 1000),
        maxLoss
    };
}

async function main() {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || [])
        .map(row => {
            const iso = String(row.isoDate || (row.date ? row.date.split('/').reverse().join('-') : '')).slice(0, 10);
            const sp = pad2(row.special ?? row.giaiDacBiet ?? '');
            const p27 = extract27Prizes(row);
            if (!iso || !/^\d{2}$/.test(sp) || p27.length < 27) return null;
            return { iso, special: sp, prizes27: p27 };
        })
        .filter(Boolean)
        .sort((a, b) => a.iso.localeCompare(b.iso));

    const drawsLinear = raw.map(r => ({ iso: r.iso, special: r.special }));
    const pit = createPitTracker();

    const S = {
        '1. Cấm Địa Hạng S nguyên bản (động)': [],
        '2. Cấm Địa Hạng S cắt tối đa 10s': [],
        '3. Cấm Địa Hạng S khi có 1..10s (hẹp)': [],
        '4. Cấm Địa Hạng S khi có >=10s (top 10)': [],
        '5. Hạng S ưu tiên + bù đủ 10s (22M/N)': [],
        '6. Top 10 Bayesian v2 thuần (22M/N)': [],
        '7. [Đối chiếu] Top 15 Bayesian v2 (33M/N)': []
    };

    for (let idx = 0; idx < raw.length - 1; idx++) {
        const nextDraw = raw[idx + 1];
        const ongoing = extractOngoingLinearStreaks(drawsLinear, idx);
        const evalDay = scoreDaySignals(ongoing, pit, (idx + 1) / 365);

        if (nextDraw.iso >= START_DATE) {
            const p27Count = {};
            for (const p of nextDraw.prizes27) p27Count[p] = (p27Count[p] || 0) + 1;

            // Sắp xếp Cấm Địa Hạng S theo đúng thứ tự rủi ro Bayesian cao nhất trước
            const risk = evalDay.riskBayes || [];
            const tierSSorted = [...(evalDay.tierSNarrowList || [])]
                .sort((a, b) => (risk[parseInt(b, 10)] || 0) - (risk[parseInt(a, 10)] || 0) || a.localeCompare(b));
            const b15 = evalDay.exclBayes15 || [];
            const b10 = b15.slice(0, 10);
            const fill10 = [...tierSSorted.slice(0, 10)];
            for (const n of b15) {
                if (fill10.length >= 10) break;
                if (!fill10.includes(n)) fill10.push(n);
            }

            S['1. Cấm Địa Hạng S nguyên bản (động)'].push(evalLo(nextDraw.iso, tierSSorted, p27Count));
            S['2. Cấm Địa Hạng S cắt tối đa 10s'].push(evalLo(nextDraw.iso, tierSSorted.slice(0, 10), p27Count));
            S['3. Cấm Địa Hạng S khi có 1..10s (hẹp)'].push(
                (tierSSorted.length >= 1 && tierSSorted.length <= 10)
                    ? evalLo(nextDraw.iso, tierSSorted, p27Count)
                    : { date: nextDraw.iso, played: false, count: 0, hits: 0, stakeK: 0, payoutK: 0 }
            );
            S['4. Cấm Địa Hạng S khi có >=10s (top 10)'].push(
                tierSSorted.length >= 10
                    ? evalLo(nextDraw.iso, tierSSorted.slice(0, 10), p27Count)
                    : { date: nextDraw.iso, played: false, count: 0, hits: 0, stakeK: 0, payoutK: 0 }
            );
            S['5. Hạng S ưu tiên + bù đủ 10s (22M/N)'].push(evalLo(nextDraw.iso, fill10, p27Count));
            S['6. Top 10 Bayesian v2 thuần (22M/N)'].push(evalLo(nextDraw.iso, b10, p27Count));
            S['7. [Đối chiếu] Top 15 Bayesian v2 (33M/N)'].push(evalLo(nextDraw.iso, b15, p27Count));
        }

        updatePitTracker(pit, ongoing, nextDraw.special, raw[idx].iso);
    }

    const printTable = (title, filterFn) => {
        console.log(`\n=== ${title} ===`);
        console.log('Biến thể đánh Lô (2.2M/con)'.padEnd(42), 'Kỳ'.padStart(5), 'TB số'.padStart(6), 'Nháy/con'.padStart(9), 'Win%'.padStart(6), 'Lãi/Lỗ'.padStart(10), 'ROI%'.padStart(7), 'z'.padStart(6), 'MaxDD'.padStart(8), 'ThuaMax'.padStart(7));
        console.log('-'.repeat(114));
        for (const [k, arr] of Object.entries(S)) {
            const s = summarize(arr.filter(filterFn));
            if (!s.days) { console.log(k.padEnd(42), '0 kỳ'); continue; }
            console.log(
                k.padEnd(42),
                String(s.days).padStart(5),
                String(s.avgCount).padStart(6),
                String(s.hitsPerNum).padStart(9),
                `${s.winRate}%`.padStart(6),
                `${s.profitM >= 0 ? '+' : ''}${s.profitM}M`.padStart(10),
                `${s.roi >= 0 ? '+' : ''}${s.roi}%`.padStart(7),
                String(s.z).padStart(6),
                `-${s.maxDDM}M`.padStart(8),
                `${s.maxLoss}N`.padStart(7)
            );
        }
    };

    printTable('15 NĂM STRICT PIT (2012–2026: 5.369 KỲ · NGẪU NHIÊN: 0.2700 nháy/con, ROI -1.82%)', () => true);
    printTable('NĂM 2026 (333 KỲ)', r => r.date >= '2026-01-01');
    printTable('THỰC CHIẾN LIVE (28/08/2026 → NAY)', r => r.date >= LIVE_START);

    // Yearly breakdown for #2 (Cấm Địa Hạng S cắt tối đa 10s) & #5 (Hạng S bù đủ 10s)
    console.log('\n=== CHI TIẾT TỪNG NĂM (2012–2026) ===');
    const years = [...new Set(S['6. Top 10 Bayesian v2 thuần (22M/N)'].map(r => r.date.slice(0, 4)))].sort();
    let cum2 = 0, cum5 = 0;
    for (const y of years) {
        const s2 = summarize(S['2. Cấm Địa Hạng S cắt tối đa 10s'].filter(r => r.date.startsWith(y)));
        const s5 = summarize(S['5. Hạng S ưu tiên + bù đủ 10s (22M/N)'].filter(r => r.date.startsWith(y)));
        cum2 = r1(cum2 + (s2.profitM || 0));
        cum5 = r1(cum5 + (s5.profitM || 0));
        console.log(
            `${y} | Hạng S ≤10s (${String(s2.days).padStart(3)}k, TB ${s2.avgCount}s): ${(s2.profitM >= 0 ? '+' : '') + s2.profitM}M (${s2.roi}%, LK ${cum2}M, Max ${s2.maxLoss}N)  |  Hạng S bù 10s (${s5.days}k): ${(s5.profitM >= 0 ? '+' : '') + s5.profitM}M (${s5.roi}%, LK ${cum5}M, Max ${s5.maxLoss}N)`
        );
    }
}

main().catch(e => { console.error(e); process.exit(1); });
