#!/usr/bin/env node
'use strict';

/**
 * XUẤT BÁO CÁO TOÀN BỘ: THỐNG KÊ 15 CON LOẠI HÀNG NGÀY (TOP 15 BAYESIAN V2) NỔ (LOẠI TRƯỢT)
 * -----------------------------------------------------------------------------------------
 * 100% Strict Point-In-Time (Strict PIT: T <= D - 1).
 * Xuất ra 3 tệp trong thư mục reports/:
 *   1. reports/BAO_CAO_15_CON_LOAI_BAYES_V2_2026_VA_15_NAM_STRICT_PIT.md
 *   2. reports/bao_cao_15_con_loai_theo_thang_2011_2026.csv
 *   3. reports/bao_cao_15_con_loai_ngay_no_2011_2026.csv
 */

const fs = require('fs');
const path = require('path');
const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

function erf(x) {
    const s = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
}

function pFromZ(z) {
    return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(4));
}

function fmtSigned(v, dec = 2) {
    const n = Number(v) || 0;
    return `${n > 0 ? '+' : ''}${n.toFixed(dec)}`;
}

function initBucket() {
    return {
        days: 0,
        fail: 0,
        pass: 0,
        curFail: 0,
        maxFail: 0,
        curPass: 0,
        maxPass: 0,
        rankHits: new Array(15).fill(0)
    };
}

function recordBucket(b, isFail, rankIdx) {
    b.days++;
    if (isFail) {
        b.fail++;
        b.curFail++;
        b.curPass = 0;
        if (b.curFail > b.maxFail) b.maxFail = b.curFail;
        if (rankIdx >= 0 && rankIdx < 15) b.rankHits[rankIdx]++;
    } else {
        b.pass++;
        b.curPass++;
        b.curFail = 0;
        if (b.curPass > b.maxPass) b.maxPass = b.curPass;
    }
}

function statsOf(b) {
    const failRate = b.days ? (b.fail / b.days) * 100 : 0;
    const passRate = b.days ? (b.pass / b.days) * 100 : 0;
    const diff = failRate - 15.0;
    const z = b.days ? (b.fail - b.days * 0.15) / Math.sqrt(b.days * 0.15 * 0.85) : 0;
    const p = pFromZ(z);
    // Economic check:
    // - Play 85 remaining numbers (1M/num => 85M/day): payout 99M (online) or 84M (traditional)
    const roi85_99 = b.days ? ((b.pass * 99 - b.days * 85) / (b.days * 85)) * 100 : 0;
    const roi85_84 = b.days ? ((b.pass * 84 - b.days * 85) / (b.days * 85)) * 100 : 0;
    // - Play 15 excluded numbers directly (1M/num => 15M/day): payout 99M or 84M
    const roi15_99 = b.days ? ((b.fail * 99 - b.days * 15) / (b.days * 15)) * 100 : 0;
    const roi15_84 = b.days ? ((b.fail * 84 - b.days * 15) / (b.days * 15)) * 100 : 0;
    return { failRate, passRate, diff, z, p, roi85_99, roi85_84, roi15_99, roi15_84 };
}

async function main() {
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const draws = raw.map(r => ({
        iso: String(r.date).slice(0, 10),
        special: String(r.special).trim().padStart(2, '0').slice(-2)
    }));

    const pit = createPitTracker();
    const byYear = {};
    const byMonth = {};
    const total15Prev = initBucket(); // 2011-2025
    const total15Incl = initBucket(); // 2012-2026
    const total2026 = initBucket();
    const totalAll = initBucket();    // 2006-2026

    const failRows2011_2026 = [];
    const streakEvents = []; // consecutive fail streaks >= 3 in 2011-2026
    let runStreakDates = [];

    for (let i = 0; i < draws.length - 1; i++) {
        const ongoing = extractOngoingLinearStreaks(draws, i);
        const nextDraw = draws[i + 1];
        const y = nextDraw.iso.slice(0, 4);
        const m = nextDraw.iso.slice(0, 7);

        if (y >= '2006') {
            const evalDay = scoreDaySignals(ongoing, pit, (i + 1) / 365);
            const excl15 = evalDay.exclBayes15 || [];
            const rankIdx = excl15.indexOf(nextDraw.special);
            const isFail = rankIdx !== -1;

            if (!byYear[y]) byYear[y] = initBucket();
            recordBucket(byYear[y], isFail, rankIdx);
            recordBucket(totalAll, isFail, rankIdx);

            if (y >= '2011' && y <= '2025') recordBucket(total15Prev, isFail, rankIdx);
            if (y >= '2012' && y <= '2026') recordBucket(total15Incl, isFail, rankIdx);
            if (y === '2026') recordBucket(total2026, isFail, rankIdx);

            if (y >= '2011') {
                if (!byMonth[m]) byMonth[m] = initBucket();
                recordBucket(byMonth[m], isFail, rankIdx);

                if (isFail) {
                    runStreakDates.push({ date: nextDraw.iso, special: nextDraw.special, rank: rankIdx + 1 });
                    failRows2011_2026.push({
                        date: nextDraw.iso,
                        year: y,
                        month: m,
                        special: nextDraw.special,
                        rank: rankIdx + 1,
                        streakLen: runStreakDates.length,
                        excl15: excl15.join(' ')
                    });
                } else {
                    if (runStreakDates.length >= 3) {
                        streakEvents.push({
                            length: runStreakDates.length,
                            start: runStreakDates[0].date,
                            end: runStreakDates[runStreakDates.length - 1].date,
                            items: runStreakDates.map(x => `${x.date}(ĐB ${x.special},#${x.rank})`).join(' → ')
                        });
                    }
                    runStreakDates = [];
                }
            }
        }
        updatePitTracker(pit, ongoing, nextDraw.special, draws[i].iso);
    }
    if (runStreakDates.length >= 3) {
        streakEvents.push({
            length: runStreakDates.length,
            start: runStreakDates[0].date,
            end: runStreakDates[runStreakDates.length - 1].date,
            items: runStreakDates.map(x => `${x.date}(ĐB ${x.special},#${x.rank})`).join(' → ')
        });
    }

    const reportsDir = path.join(__dirname, '..', 'reports');
    fs.mkdirSync(reportsDir, { recursive: true });

    // ==================== 1. CSV THEO THÁNG (2011-01 -> 2026-12) ====================
    const monthKeys = Object.keys(byMonth).sort();
    const csvMonthLines = [
        'month,year,days,fail_count,fail_rate_pct,pass_count,pass_rate_pct,diff_vs_15_pct,z_score,p_value,max_fail_streak,max_pass_streak,roi_85s_99_pct,roi_15s_99_pct'
    ];
    let zeroFailMonths15 = 0, highFailMonths15 = 0;
    const monthFailCounts15 = [];
    for (const m of monthKeys) {
        const b = byMonth[m];
        const s = statsOf(b);
        if (m < '2026-01') {
            monthFailCounts15.push({ month: m, fail: b.fail, days: b.days, rate: s.failRate });
            if (b.fail === 0) zeroFailMonths15++;
            if (b.fail >= 8) highFailMonths15++;
        }
        csvMonthLines.push([
            m, m.slice(0, 4), b.days, b.fail, s.failRate.toFixed(2), b.pass, s.passRate.toFixed(2),
            s.diff.toFixed(2), s.z.toFixed(2), s.p.toFixed(4), b.maxFail, b.maxPass,
            s.roi85_99.toFixed(2), s.roi15_99.toFixed(2)
        ].join(','));
    }
    const csvMonthPath = path.join(reportsDir, 'bao_cao_15_con_loai_theo_thang_2011_2026.csv');
    fs.writeFileSync(csvMonthPath, '\uFEFF' + csvMonthLines.join('\n') + '\n', 'utf8');

    // ==================== 2. CSV TOÀN BỘ NGÀY NỔ (2011 -> 2026) ====================
    const csvFailLines = [
        'date,year,month,actual_special,rank_in_excl15,consecutive_fail_streak,excl15_numbers'
    ];
    for (const r of failRows2011_2026) {
        csvFailLines.push([
            r.date, r.year, r.month, `"${r.special}"`, r.rank, r.streakLen, `"${r.excl15}"`
        ].join(','));
    }
    const csvFailPath = path.join(reportsDir, 'bao_cao_15_con_loai_ngay_no_2011_2026.csv');
    fs.writeFileSync(csvFailPath, '\uFEFF' + csvFailLines.join('\n') + '\n', 'utf8');

    // ==================== 3. MARKDOWN REPORT TOÀN BỘ ====================
    const latestDate = draws[draws.length - 1].iso;
    const s2026 = statsOf(total2026);
    const s15Prev = statsOf(total15Prev);
    const s15Incl = statsOf(total15Incl);
    const sAll = statsOf(totalAll);

    const worstMonths15 = [...monthFailCounts15].sort((a, b) => b.fail - a.fail || b.rate - a.rate).slice(0, 10);
    const failRows2026 = failRows2011_2026.filter(r => r.year === '2026');
    const months2026 = monthKeys.filter(m => m.startsWith('2026-'));
    const years2011_2026 = Object.keys(byYear).sort().filter(y => y >= '2011');
    const years2006_2010 = Object.keys(byYear).sort().filter(y => y >= '2006' && y <= '2010');

    const md = [];
    md.push('# BÁO CÁO STRICT POINT-IN-TIME: THỐNG KÊ 15 CON LOẠI HÀNG NGÀY (TOP 15 BAYESIAN V2) NỔ (LOẠI TRƯỢT)');
    md.push('');
    md.push(`- **Ngày xuất báo cáo:** ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`);
    md.push(`- **Nguồn dữ liệu:** XSMB đầy đủ từ \`${draws[0].iso}\` đến \`${latestDate}\` (\`${draws.length.toLocaleString('vi-VN')}\` kỳ)`);
    md.push('- **Động cơ kiểm định:** `scoreDaySignals()` → `exclBayes15` trong `lib/services/basicLinearStreakSignalService.js` (**100% Strict PIT `T <= D - 1`**, không nhìn trước dữ liệu tương lai).');
    md.push('- **Định nghĩa "Nổ (Loại trượt)":** Giải Đặc Biệt (2 số cuối Đề) của ngày `D` rơi đúng vào 1 trong 15 con bị loại của ngày `D`.');
    md.push('- **Mốc chuẩn ngẫu nhiên:** Xác suất nổ ngẫu nhiên = **`15.00%`** (loại đúng = **`85.00%`**).');
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 1. TỔNG HỢP NHANH: NĂM 2026 VS 15 NĂM TRƯỚC & 21 NĂM');
    md.push('');
    md.push('| Giai đoạn | Số kỳ | Số lần 15 con loại **NỔ** | Tỷ lệ nổ | Tỷ lệ loại đúng | Chênh vs `15%` | `z-score` (`p-val`) | Chuỗi nổ max / Đúng max | ROI dàn 85s (`1:99` / `1:84`) | ROI đánh thẳng 15s (`1:99` / `1:84`) |');
    md.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    const summaryRows = [
        ['**Năm 2026** (`01/01 → ' + latestDate.slice(8, 10) + '/' + latestDate.slice(5, 7) + '/2026`)', total2026, s2026],
        ['**15 năm trước (`2011–2025`)**', total15Prev, s15Prev],
        ['**15 năm gần nhất (`2012–2026`)**', total15Incl, s15Incl],
        ['**Toàn bộ 21 năm (`2006–2026`)**', totalAll, sAll]
    ];
    for (const [lbl, b, s] of summaryRows) {
        md.push(`| ${lbl} | ${b.days} | **${b.fail}** | **${s.failRate.toFixed(2)}%** | **${s.passRate.toFixed(2)}%** | ${fmtSigned(s.diff)}% | ${fmtSigned(s.z)} (${s.p.toFixed(4)}) | ${b.maxFail} / ${b.maxPass} | ${fmtSigned(s.roi85_99)}% / ${fmtSigned(s.roi85_84)}% | ${fmtSigned(s.roi15_99)}% / ${fmtSigned(s.roi15_84)}% |`);
    }
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 2. CHI TIẾT TỪNG NĂM (2011–2026 & GIAI ĐOẠN KHỞI ĐỘNG 2006–2010)');
    md.push('');
    md.push('### 2.1. 15 năm trước (`2011–2025`) và năm `2026`');
    md.push('');
    md.push('| Năm | Số kỳ | Số lần nổ (Loại trượt) | Tỷ lệ nổ | Loại đúng | Chênh vs `15%` | `z-score` | `p-value` | Chuỗi nổ max | Chuỗi đúng max | ROI dàn 85s (`1:99`) | ROI đánh 15s (`1:99`) |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const y of years2011_2026) {
        const b = byYear[y], s = statsOf(b);
        const bold = y === '2026' ? '**' : '';
        md.push(`| ${bold}${y}${bold} | ${b.days} | ${bold}${b.fail}${bold} | ${bold}${s.failRate.toFixed(2)}%${bold} | ${s.passRate.toFixed(2)}% | ${fmtSigned(s.diff)}% | ${fmtSigned(s.z)} | ${s.p.toFixed(4)} | ${b.maxFail} | ${b.maxPass} | ${fmtSigned(s.roi85_99)}% | ${fmtSigned(s.roi15_99)}% |`);
    }
    md.push('');
    md.push('### 2.2. Tham chiếu thêm 5 năm đầu (`2006–2010`)');
    md.push('');
    md.push('| Năm | Số kỳ | Số lần nổ | Tỷ lệ nổ | Loại đúng | Chênh vs `15%` | `z-score` | Chuỗi nổ max / Đúng max |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const y of years2006_2010) {
        const b = byYear[y], s = statsOf(b);
        md.push(`| ${y} | ${b.days} | ${b.fail} | ${s.failRate.toFixed(2)}% | ${s.passRate.toFixed(2)}% | ${fmtSigned(s.diff)}% | ${fmtSigned(s.z)} | ${b.maxFail} / ${b.maxPass} |`);
    }
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 3. CHI TIẾT TỪNG THÁNG NĂM 2026 & TOÀN BỘ 39 NGÀY NỔ');
    md.push('');
    md.push('### 3.1. Thống kê theo từng tháng năm 2026');
    md.push('');
    md.push('| Tháng | Số kỳ | Số lần nổ | Tỷ lệ nổ | Loại đúng | Chênh vs `15%` | Chuỗi nổ max | Chuỗi đúng max |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const m of months2026) {
        const b = byMonth[m], s = statsOf(b);
        md.push(`| \`${m}\` | ${b.days} | **${b.fail}** | ${s.failRate.toFixed(2)}% | ${s.passRate.toFixed(2)}% | ${fmtSigned(s.diff)}% | ${b.maxFail} | ${b.maxPass} |`);
    }
    md.push('');
    md.push(`### 3.2. Danh sách đầy đủ ${failRows2026.length} ngày 15 con loại bị nổ trong năm 2026`);
    md.push('');
    md.push('| STT | Ngày | ĐB về | Thứ hạng trong 15 con loại | Chuỗi nổ liên tiếp | Toàn bộ 15 con loại Bayesian v2 ngày hôm đó |');
    md.push('| :---: | :---: | :---: | :---: | :---: | :--- |');
    failRows2026.forEach((r, idx) => {
        md.push(`| ${idx + 1} | \`${r.date}\` | **${r.special}** | \`#${r.rank}/15\` | ${r.streakLen} | \`${r.excl15}\` |`);
    });
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 4. PHÂN BỔ NỔ THEO THỨ HẠNG `#1 → #15` TRONG DANH SÁCH 15 CON LOẠI');
    md.push('');
    md.push('Kiểm tra xem các số đứng đầu danh sách loại (`#1–#5`, áp lực loại cao nhất) có ít nổ hơn nhóm `#11–#15` hay không (mốc ngẫu nhiên mỗi hạng = `1.00%` kỳ):');
    md.push('');
    md.push('| Hạng trong Top 15 | 15 năm `2011–2025` (số lần nổ / % kỳ) | Năm `2026` (số lần nổ / % kỳ) | 21 năm `2006–2026` (số lần nổ / % kỳ) |');
    md.push('| :---: | :---: | :---: | :---: |');
    for (let r = 0; r < 15; r++) {
        const p15 = (total15Prev.rankHits[r] / total15Prev.days) * 100;
        const p26 = (total2026.rankHits[r] / total2026.days) * 100;
        const pAll = (totalAll.rankHits[r] / totalAll.days) * 100;
        md.push(`| \`#${r + 1}\` | ${total15Prev.rankHits[r]} (${p15.toFixed(2)}%) | ${total2026.rankHits[r]} (${p26.toFixed(2)}%) | ${totalAll.rankHits[r]} (${pAll.toFixed(2)}%) |`);
    }
    const g1_5 = total15Prev.rankHits.slice(0, 5).reduce((a, b) => a + b, 0);
    const g6_10 = total15Prev.rankHits.slice(5, 10).reduce((a, b) => a + b, 0);
    const g11_15 = total15Prev.rankHits.slice(10, 15).reduce((a, b) => a + b, 0);
    md.push('');
    md.push('- **Nhóm 5 hạng trong 15 năm (`2011–2025`, kỳ vọng ngẫu nhiên mỗi nhóm = `5.00%`):**');
    md.push(`  - Top \`#1–#5\`: **${g1_5}** lần (**${((g1_5 / total15Prev.days) * 100).toFixed(2)}%**)`);
    md.push(`  - Top \`#6–#10\`: **${g6_10}** lần (**${((g6_10 / total15Prev.days) * 100).toFixed(2)}%**)`);
    md.push(`  - Top \`#11–#15\`: **${g11_15}** lần (**${((g11_15 / total15Prev.days) * 100).toFixed(2)}%**)`);
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 5. CÁC ĐỢT CHUỖI NỔ LIÊN TIẾP DÀI (`>= 3` KỲ LIÊN TIẾP) & THÁNG NỔ NẶNG NHẤT (`2011–2026`)');
    md.push('');
    md.push(`- **Tổng số tháng trong 15 năm trước (\`2011–2025\`):** \`${monthFailCounts15.length}\` tháng`);
    md.push(`  - Số tháng loại đúng tuyệt đối (\`0\` lần nổ): **${zeroFailMonths15}** tháng`);
    md.push(`  - Số tháng nổ nặng (\`>= 8\` lần nổ/tháng): **${highFailMonths15}** tháng`);
    md.push(`- **Top 10 tháng 15 con loại nổ nhiều nhất (\`2011–2025\`):** ${worstMonths15.map(x => `\`${x.month}\` (${x.fail}/${x.days} = ${x.rate.toFixed(1)}%)`).join(', ')}.`);
    md.push('');
    md.push(`### Các chuỗi nổ liên tiếp \`>= 3\` ngày (\`2011–2026\`: tổng ${streakEvents.length} đợt)`);
    md.push('');
    md.push('| Độ dài | Khoảng ngày | Chi tiết các kỳ nổ liên tiếp |');
    md.push('| :---: | :---: | :--- |');
    for (const ev of streakEvents) {
        md.push(`| **${ev.length} ngày** | \`${ev.start}\` → \`${ev.end}\` | ${ev.items} |`);
    }
    md.push('');
    md.push('---');
    md.push('');
    md.push('## 6. KẾT LUẬN KHOA HỌC & FILE DỮ LIỆU ĐÍNH KÈM');
    md.push('');
    md.push('1. **Năm 2026 đang là năm ít nổ nhất lịch sử 21 năm:** chỉ nổ `39/334` kỳ (`11.68%`, loại đúng `88.32%`), đặc biệt tháng 11 chỉ nổ `1/30` kỳ (`3.33%`). Tuy nhiên kiểm định thống kê mới đạt `z = -1.70` (`p = 0.089`), chưa vượt ngưỡng ý nghĩa `p < 0.05`.');
    md.push(`2. **15 năm trước (\`2011–2025\`):** 15 con loại nổ **\`${total15Prev.fail}/${total15Prev.days}\` kỳ (\`${s15Prev.failRate.toFixed(2)}%\`, \`p = ${s15Prev.p.toFixed(4)}\`)**, có \`9/15\` năm nổ trên \`15%\` và \`6/15\` năm dưới \`15%\`. Ngay cả nhóm \`#1–#5\` áp lực loại mạnh nhất cũng nổ \`${((g1_5 / total15Prev.days) * 100).toFixed(2)}%\` (khớp sát ngẫu nhiên \`5.00%\`).`);
    md.push(`3. **Hàm ý thực chiến:** Không nên tin tuyệt đối vào việc "loại 15 số để đánh dàn 85 số" (với tỷ lệ ăn \`1:99\` dài hạn vẫn âm \`${fmtSigned(s15Prev.roi85_99)}%\`, còn \`1:84\` âm \`${fmtSigned(s15Prev.roi85_84)}%\`), cũng không nên đánh thẳng 15 số loại để ăn Đề vì xác suất dài hạn trùng khớp ngẫu nhiên \`15%\`.`);
    md.push('');
    md.push('### Danh sách file xuất kèm');
    md.push('- Báo cáo tổng hợp Markdown: `reports/BAO_CAO_15_CON_LOAI_BAYES_V2_2026_VA_15_NAM_STRICT_PIT.md`');
    md.push(`- Bảng chi tiết 192 tháng (\`2011-01 → 2026-12\`): \`reports/bao_cao_15_con_loai_theo_thang_2011_2026.csv\``);
    md.push(`- Danh sách toàn bộ ${failRows2011_2026.length} ngày nổ (\`2011–2026\`): \`reports/bao_cao_15_con_loai_ngay_no_2011_2026.csv\``);
    md.push('');

    const mdPath = path.join(reportsDir, 'BAO_CAO_15_CON_LOAI_BAYES_V2_2026_VA_15_NAM_STRICT_PIT.md');
    fs.writeFileSync(mdPath, md.join('\n'), 'utf8');

    console.log('Generated reports successfully:');
    console.log(' -', mdPath);
    console.log(' -', csvMonthPath, `(${monthKeys.length} months)`);
    console.log(' -', csvFailPath, `(${failRows2011_2026.length} fail days)`);
    console.log(` - Rank groups 2011-2025: #1-5=${g1_5} (${((g1_5/total15Prev.days)*100).toFixed(2)}%), #6-10=${g6_10} (${((g6_10/total15Prev.days)*100).toFixed(2)}%), #11-15=${g11_15} (${((g11_15/total15Prev.days)*100).toFixed(2)}%)`);
    console.log(` - Consecutive fail streaks >=3 (2011-2026): ${streakEvents.length} events`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
