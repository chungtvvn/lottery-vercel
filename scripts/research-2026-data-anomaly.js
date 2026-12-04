/**
 * KIỂM TRA DỮ LIỆU 2026 CÓ BẤT THƯỜNG? (độ đều phân phối, trùng lặp, tự tương quan)
 */
'use strict';
const lotteryService = require('../lib/services/lotteryService');
const { setLiveDrawsFromRaw, loadCompactDraws } = require('../lib/services/ai5EnsembleDeService');

const r2 = v => Number((+v || 0).toFixed(2));
// Wilson–Hilferty chuyển chi-square -> z
const chiToZ = (x, k) => ((Math.pow(x / k, 1 / 3) - (1 - 2 / (9 * k))) / Math.sqrt(2 / (9 * k)));

(async () => {
    await lotteryService.loadRawData();
    setLiveDrawsFromRaw(lotteryService.getRawData() || []);
    const cd = loadCompactDraws();
    const years = [...new Set(cd.map(d => String(d[0]).slice(0, 4)))].filter(y => y >= '2008').sort();
    console.log('Năm  | Kỳ  | χ² Lô(z) | χ² ĐB(z) | Lô lặp D-1 (TB) | Trùng nguyên kỳ | ĐB lặp ≤7 ngày (%)');
    for (const y of years) {
        const idxs = cd.map((d, i) => [d, i]).filter(([d]) => String(d[0]).startsWith(y)).map(([, i]) => i);
        const lo = new Array(100).fill(0), de = new Array(100).fill(0);
        let rep = 0, dup = 0, deRep7 = 0;
        const seen = new Set();
        for (const i of idxs) {
            const p = cd[i][1];
            p.forEach(x => lo[x]++);
            de[p[0]]++;
            const prev = new Set(cd[i - 1][1]);
            rep += new Set(p.filter(x => prev.has(x))).size;
            const key = p.join(',');
            if (seen.has(key)) dup++;
            seen.add(key);
            for (let k = 1; k <= 7; k++) if (cd[i - k][1][0] === p[0]) { deRep7++; break; }
        }
        const n = idxs.length;
        const eLo = n * 27 / 100, eDe = n / 100;
        const chiLo = lo.reduce((a, c) => a + (c - eLo) ** 2 / eLo, 0);
        const chiDe = de.reduce((a, c) => a + (c - eDe) ** 2 / eDe, 0);
        const expRep7 = (1 - Math.pow(0.99, 7)) * 100;
        const expOverlap = 100 * Math.pow(1 - Math.pow(0.99, 27), 2); // ≈5.66 số trùng kỳ trước nếu ngẫu nhiên
        console.log(`${y} | ${String(n).padStart(3)} | ${r2(chiToZ(chiLo, 99)).toString().padStart(6)}   | ${r2(chiToZ(chiDe, 99)).toString().padStart(6)}   | ${r2(rep / n)} (NN ${r2(expOverlap)})    | ${dup}              | ${r2(deRep7 / n * 100)} (NN ${r2(expRep7)})`);
    }
})();
