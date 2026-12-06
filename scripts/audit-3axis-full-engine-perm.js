#!/usr/bin/env node
'use strict';

/**
 * KIỂM ĐỊNH ĐỘNG CƠ ĐẦY ĐỦ 3 TRỤC (ĐẦU ASYM + ĐÍT ASYM + TỔNG NÓNG) & BỘ 15 TRÊN 20 NĂM (2007–2026)
 * ---------------------------------------------------------------------------------------------------
 * Dùng CHÍNH XÁC trọng số production của headTailChainService.js:
 *   asymH = -0.45*zLinH + 0.25*zChH - 0.30*zGapH
 *   asymT = -0.40*zLinT + 0.20*zChT - 0.20*zHotT + 0.20*zGapT
 *   keepS = -zHotS  (hoặc 0.35*zGapS - zHotS)
 *
 * Quét toàn bộ thang sâu loại trừ:
 *   - Pure 3-Trục (-3Đ Gan · -3T Nóng/Vừa về · -3Tổng Nóng) ~34.8s
 *   - Asym 3Đ+3T + -3 Tổng (~34.8s)
 *   - Asym 4Đ+4T + -3 Tổng (~25.2s)
 *   - Asym 5Đ+5T + -3 Tổng (~17.5s)
 *   - Asym 6Đ+6T + -3 Tổng (~11.2s)
 *   - Asym 7Đ+7T + -3 Tổng (~6.3s)
 *   - Asym 7Đ+7T + -4 Tổng (~5.4s)
 *   - Asym 8Đ+8T + -3 Tổng (~2.8s)
 *   - Soft 3-Trục (giữ cố định K = 35, 25, 15, 9, 6, 4)
 *   - Kiểm định độc lập trục Bộ 15 (loại 3 Bộ nóng) + Hoán vị thời gian (60 vòng) trên ĐÚNG động cơ đầy đủ!
 */

const lotteryService = require('../lib/services/lotteryService');
const {
    createPitTracker,
    updatePitTracker,
    extractOngoingLinearStreaks,
    scoreDaySignals
} = require('../lib/services/basicLinearStreakSignalService');

function erf(x) {
    const s = x >= 0 ? 1 : -1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}
function pFromZ(z) { return Number(Math.max(0, Math.min(1, 1 - erf(Math.abs(z) / Math.SQRT2))).toFixed(5)); }
function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
function pad2(n) { return String(n).padStart(2, '0'); }

function zNorm(arr) {
    const n = arr.length;
    let s = 0; for (let i = 0; i < n; i++) s += arr[i];
    const m = s / n;
    let v = 0; for (let i = 0; i < n; i++) v += (arr[i] - m) ** 2;
    const sd = Math.sqrt(v / n) || 1;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = (arr[i] - m) / sd;
    return out;
}
function rankAsc(arr) {
    const idx = Array.from({ length: arr.length }, (_, i) => i);
    idx.sort((a, b) => (arr[a] - arr[b]) || (a - b));
    return idx;
}
function getBoIndex(n) {
    const a = Math.floor(n / 10) % 5, b = (n % 10) % 5;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return (lo * (9 - lo)) / 2 + (hi - lo);
}
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function shuffleInt32(src, rng) {
    const arr = new Int32Array(src);
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
}

function runFullEngine(sp, dates, startIdx, trackYearly = false) {
    const N = sp.length;
    const drawsLin = new Array(N);
    for (let i = 0; i < N; i++) drawsLin[i] = { iso: dates[i], special: pad2(sp[i]) };

    const pitLin = createPitTracker();
    const o3H = new Int32Array(1000), o3HTot = new Int32Array(100);
    const o3T = new Int32Array(1000), o3TTot = new Int32Array(100);
    const lastH = new Int32Array(10).fill(-10), lastT = new Int32Array(10).fill(-10), lastS = new Int32Array(10).fill(-10);
    const ema7T = new Float64Array(10).fill(0.1), ema60T = new Float64Array(10).fill(0.1);
    const ema7S = new Float64Array(10).fill(0.1), ema60S = new Float64Array(10).fill(0.1);
    const ema7Bo = new Float64Array(15).fill(1 / 15), ema60Bo = new Float64Array(15).fill(1 / 15);
    const a7 = 2 / 8, a60 = 2 / 61;

    const mk = () => ({
        n: 0, skip0: 0, w: 0, exp: 0, vari: 0, st: 0, p84: 0, p99: 0,
        curL: 0, maxL: 0, cum84: 0, pk84: 0, dd84: 0, cum99: 0, pk99: 0, dd99: 0,
        byYear: trackYearly ? {} : null,
        byEra: trackYearly ? { '07-11': { n:0,w:0,exp:0,vari:0,st:0,p84:0,p99:0 }, '12-19': { n:0,w:0,exp:0,vari:0,st:0,p84:0,p99:0 }, '20-25': { n:0,w:0,exp:0,vari:0,st:0,p84:0,p99:0 }, '2026': { n:0,w:0,exp:0,vari:0,st:0,p84:0,p99:0 } } : null
    });

    const M = {
        Bo3_hotOnly:   mk(),
        Asym2_77:      mk(),
        Asym2_88:      mk(),
        Pure333:       mk(),
        Pure333_SR:    mk(),
        Asym33_S3:     mk(),
        Asym44_S3:     mk(),
        Asym55_S3:     mk(),
        Asym66_S3:     mk(),
        Asym77_S3:     mk(),
        Asym77_S3R:    mk(),
        Asym77_S4:     mk(),
        Asym88_S3:     mk(),
        Asym88_S3R:    mk(),
        Asym88_S4:     mk(),
        Soft3_K35:     mk(),
        Soft3_K15:     mk(),
        Soft3_K9:      mk(),
        Soft3_K6:      mk(),
        Soft3_K4:      mk(),
        Quad_77_S3_B3: mk()
    };

    const rec = (m, yr, K, win) => {
        if (K <= 0 || K > 81) { m.skip0++; return; }
        const p = K / 100;
        m.n++; m.exp += p; m.vari += p * (1 - p); m.st += K;
        if (win) { m.w++; m.p84 += 84; m.p99 += 99; m.curL = 0; }
        else { m.curL++; if (m.curL > m.maxL) m.maxL = m.curL; }
        m.cum84 += (win ? 84 : 0) - K; if (m.cum84 > m.pk84) m.pk84 = m.cum84; if (m.pk84 - m.cum84 > m.dd84) m.dd84 = m.pk84 - m.cum84;
        m.cum99 += (win ? 99 : 0) - K; if (m.cum99 > m.pk99) m.pk99 = m.cum99; if (m.pk99 - m.cum99 > m.dd99) m.dd99 = m.pk99 - m.cum99;
        if (trackYearly) {
            if (!m.byYear[yr]) m.byYear[yr] = { n:0,w:0,exp:0,vari:0,st:0,p84:0,p99:0 };
            const y = m.byYear[yr]; y.n++; y.exp += p; y.vari += p*(1-p); y.st += K; if (win) { y.w++; y.p84 += 84; y.p99 += 99; }
            const ek = yr <= '2011' ? '07-11' : yr <= '2019' ? '12-19' : yr <= '2025' ? '20-25' : '2026';
            const e = m.byEra[ek]; e.n++; e.exp += p; e.vari += p*(1-p); e.st += K; if (win) { e.w++; e.p84 += 84; e.p99 += 99; }
        }
    };

    for (let i = 0; i < N; i++) {
        const x = sp[i], h = Math.floor(x / 10), t = x % 10, s = (h + t) % 10, bo = getBoIndex(x);
        const yr = dates[i].slice(0, 4);
        const ongoing = i >= 1 ? extractOngoingLinearStreaks(drawsLin, i - 1) : [];
        const evLin = scoreDaySignals(ongoing, pitLin);

        if (i >= startIdx) {
            const linH = new Float64Array(10), linT = new Float64Array(10);
            const b20 = evLin?.exclBayes20 || [];
            for (let r = 0; r < b20.length; r++) {
                const n = parseInt(b20[r], 10);
                if (Number.isNaN(n)) continue;
                const w = r < 15 ? (20 - r) : (20 - r) * 0.5;
                linH[Math.floor(n / 10)] += w; linT[n % 10] += w;
            }
            const zLinH = zNorm(linH), zLinT = zNorm(linT);
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            const chH = new Float64Array(10), chT = new Float64Array(10);
            const gapH = new Float64Array(10), gapT = new Float64Array(10), gapS = new Float64Array(10);
            const hotT = new Float64Array(10), hotS = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                chH[d] = (o3H[preH * 10 + d] + 3) / (o3HTot[preH] + 30);
                chT[d] = (o3T[preT * 10 + d] + 3) / (o3TTot[preT] + 30);
                gapH[d] = i - lastH[d];
                gapT[d] = i - lastT[d];
                gapS[d] = i - lastS[d];
                hotT[d] = ema7T[d] - ema60T[d];
                hotS[d] = ema7S[d] - ema60S[d];
            }
            const zChH = zNorm(chH), zChT = zNorm(chT);
            const zGapH = zNorm(gapH), zGapT = zNorm(gapT), zGapS = zNorm(gapS);
            const zHotT = zNorm(hotT), zHotS = zNorm(hotS);

            // EXACT production headTailChainService.js Asym formula!
            const asymH = new Float64Array(10), asymT = new Float64Array(10);
            const pureH = new Float64Array(10), pureT = new Float64Array(10);
            const keepS = new Float64Array(10), keepSR = new Float64Array(10);
            for (let d = 0; d < 10; d++) {
                asymH[d] = -0.45 * zLinH[d] + 0.25 * zChH[d] - 0.30 * zGapH[d];
                asymT[d] = -0.40 * zLinT[d] + 0.20 * zChT[d] - 0.20 * zHotT[d] + 0.20 * zGapT[d];
                pureH[d] = -zGapH[d];
                pureT[d] = zGapT[d] - zHotT[d];
                keepS[d] = -zHotS[d];
                keepSR[d] = 0.35 * zGapS[d] - zHotS[d];
            }
            const rAH = rankAsc(asymH), rAT = rankAsc(asymT);
            const rPH = rankAsc(pureH), rPT = rankAsc(pureT);
            const rS = rankAsc(keepS), rSR = rankAsc(keepSR);

            const hotBo = new Float64Array(15);
            for (let b = 0; b < 15; b++) hotBo[b] = ema7Bo[b] - ema60Bo[b];
            const rBo = rankAsc(Array.from(hotBo, v => -v));
            const eb3 = new Set(rBo.slice(0, 3));
            let kBo = 0; for (let n = 0; n < 100; n++) if (!eb3.has(getBoIndex(n))) kBo++;
            rec(M.Bo3_hotOnly, yr, kBo, !eb3.has(bo));

            const runH = (m, eHA, eTA, eSA, eBA = null) => {
                const eh = new Set(eHA), et = new Set(eTA), es = new Set(eSA), eb = eBA ? new Set(eBA) : null;
                let K = 0;
                for (let n = 0; n < 100; n++) {
                    const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                    if (!eh.has(nh) && !et.has(nt) && !es.has(ns) && (!eb || !eb.has(getBoIndex(n)))) K++;
                }
                rec(m, yr, K, !eh.has(h) && !et.has(t) && !es.has(s) && (!eb || !eb.has(bo)));
            };

            runH(M.Asym2_77, rAH.slice(0, 7), rAT.slice(0, 7), []);
            runH(M.Asym2_88, rAH.slice(0, 8), rAT.slice(0, 8), []);
            runH(M.Pure333, rPH.slice(0, 3), rPT.slice(0, 3), rS.slice(0, 3));
            runH(M.Pure333_SR, rPH.slice(0, 3), rPT.slice(0, 3), rSR.slice(0, 3));
            runH(M.Asym33_S3, rAH.slice(0, 3), rAT.slice(0, 3), rS.slice(0, 3));
            runH(M.Asym44_S3, rAH.slice(0, 4), rAT.slice(0, 4), rS.slice(0, 3));
            runH(M.Asym55_S3, rAH.slice(0, 5), rAT.slice(0, 5), rS.slice(0, 3));
            runH(M.Asym66_S3, rAH.slice(0, 6), rAT.slice(0, 6), rS.slice(0, 3));
            runH(M.Asym77_S3, rAH.slice(0, 7), rAT.slice(0, 7), rS.slice(0, 3));
            runH(M.Asym77_S3R, rAH.slice(0, 7), rAT.slice(0, 7), rSR.slice(0, 3));
            runH(M.Asym77_S4, rAH.slice(0, 7), rAT.slice(0, 7), rS.slice(0, 4));
            runH(M.Asym88_S3, rAH.slice(0, 8), rAT.slice(0, 8), rS.slice(0, 3));
            runH(M.Asym88_S3R, rAH.slice(0, 8), rAT.slice(0, 8), rSR.slice(0, 3));
            runH(M.Asym88_S4, rAH.slice(0, 8), rAT.slice(0, 8), rS.slice(0, 4));
            runH(M.Quad_77_S3_B3, rAH.slice(0, 7), rAT.slice(0, 7), rS.slice(0, 3), rBo.slice(0, 3));

            const zAH = zNorm(asymH), zAT = zNorm(asymT), zKS = zNorm(keepS);
            const sc100 = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                sc100[n] = zAH[nh] + zAT[nt] + 0.90 * zKS[ns];
            }
            const ord = Array.from({ length: 100 }, (_, k) => k).sort((a, b) => (sc100[b] - sc100[a]) || (a - b));
            const pos = ord.indexOf(x);
            rec(M.Soft3_K35, yr, 35, pos < 35);
            rec(M.Soft3_K15, yr, 15, pos < 15);
            rec(M.Soft3_K9, yr, 9, pos < 9);
            rec(M.Soft3_K6, yr, 6, pos < 6);
            rec(M.Soft3_K4, yr, 4, pos < 4);
        }

        updatePitTracker(pitLin, ongoing, pad2(x));
        if (i >= 2) {
            const preH = Math.floor(sp[i - 2] / 10) * 10 + Math.floor(sp[i - 1] / 10);
            const preT = (sp[i - 2] % 10) * 10 + (sp[i - 1] % 10);
            o3H[preH * 10 + h]++; o3HTot[preH]++;
            o3T[preT * 10 + t]++; o3TTot[preT]++;
        }
        lastH[h] = i; lastT[t] = i; lastS[s] = i;
        for (let d = 0; d < 10; d++) {
            ema7T[d] = (1 - a7) * ema7T[d] + a7 * (d === t ? 1 : 0);
            ema60T[d] = (1 - a60) * ema60T[d] + a60 * (d === t ? 1 : 0);
            ema7S[d] = (1 - a7) * ema7S[d] + a7 * (d === s ? 1 : 0);
            ema60S[d] = (1 - a60) * ema60S[d] + a60 * (d === s ? 1 : 0);
        }
        for (let b = 0; b < 15; b++) {
            ema7Bo[b] = (1 - a7) * ema7Bo[b] + a7 * (b === bo ? 1 : 0);
            ema60Bo[b] = (1 - a60) * ema60Bo[b] + a60 * (b === bo ? 1 : 0);
        }
    }

    const out = {};
    for (const [k, m] of Object.entries(M)) {
        const z = m.vari > 0 ? (m.w - m.exp) / Math.sqrt(m.vari) : 0;
        out[k] = {
            ...m, z, p: pFromZ(z),
            rate: (m.w / m.n) * 100, expRate: (m.exp / m.n) * 100,
            lift: ((m.w - m.exp) / m.n) * 100,
            avgK: m.st / m.n,
            roi84: ((m.p84 - m.st) / m.st) * 100,
            roi99: ((m.p99 - m.st) / m.st) * 100
        };
    }
    return out;
}

async function main() {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const N = raw.length;
    const dates = raw.map(r => String(r.date).slice(0, 10));
    const sp = new Int32Array(raw.map(r => parseInt(String(r.special).trim().slice(-2), 10)));
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    const real = runFullEngine(sp, dates, startIdx, true);
    console.log(`=== KẾT QUẢ CHÍNH XÁC ĐỘNG CƠ PRODUCTION + 3 TRỤC (20 NĂM: ${dates[startIdx]} -> ${dates[N - 1]}) ===`);
    for (const [k, v] of Object.entries(real)) {
        const yrs = Object.keys(v.byYear).sort();
        const yBeat = yrs.filter(y => v.byYear[y].w > v.byYear[y].exp).length;
        const y99 = yrs.filter(y => v.byYear[y].p99 > v.byYear[y].st).length;
        const y84 = yrs.filter(y => v.byYear[y].p84 > v.byYear[y].st).length;
        const eras = ['07-11', '12-19', '20-25', '2026'].map(ek => {
            const e = v.byEra[ek];
            const ez = e.vari > 0 ? (e.w - e.exp) / Math.sqrt(e.vari) : 0;
            return `${ek}:${fmtS(ez, 2)}`;
        }).join(' ');
        console.log(`  ${k.padEnd(14)} | n=${v.n}(s0=${String(v.skip0).padStart(2)}) | K=${v.avgK.toFixed(2).padStart(5)} | ${v.rate.toFixed(2).padStart(5)}% vs ${v.expRate.toFixed(2).padStart(5)}% (${fmtS(v.lift).padStart(6)}%) | z=${fmtS(v.z).padStart(6)} (p=${String(v.p).padEnd(7)}) | 1:84=${fmtS(v.roi84,1).padStart(6)}% (${String(y84).padStart(2)}/20) | 1:99=${fmtS(v.roi99,1).padStart(6)}% (${String(y99).padStart(2)}/20) | VượtNN=${String(yBeat).padStart(2)}/20 | MaxL=${String(v.maxL).padStart(3)} | ${eras}`);
    }

    // Run 60 full-engine time-order permutations to test whether Asym77_S3 / Asym88_S3 / Soft3_K9 / Pure333 are truly temporal!
    const PERMS = 60;
    const permKeys = ['Bo3_hotOnly', 'Asym2_77', 'Asym2_88', 'Pure333', 'Pure333_SR', 'Asym33_S3', 'Asym55_S3', 'Asym77_S3', 'Asym77_S4', 'Asym88_S3', 'Soft3_K9', 'Soft3_K6', 'Soft3_K4', 'Quad_77_S3_B3'];
    const pZ = Object.fromEntries(permKeys.map(k => [k, []]));
    const rng = mulberry32(2026120601);
    for (let r = 0; r < PERMS; r++) {
        const shuf = shuffleInt32(sp, rng);
        const out = runFullEngine(shuf, dates, startIdx, false);
        for (const k of permKeys) pZ[k].push(out[k].z);
    }

    console.log(`\n=== KIỂM ĐỊNH HOÁN VỊ THỜI GIAN (${PERMS} VÒNG XÁO TRỘN TOÀN BỘ ĐỘNG CƠ ĐẦY ĐỦ) ===`);
    console.log('  Chiến lược     | Thực tế z | Hoán vị (mean ± sd) | Số vòng >= Thực tế | p_hoán_vị');
    for (const k of permKeys) {
        const arr = pZ[k];
        const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
        const sd = Math.sqrt(arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length);
        const rz = real[k].z;
        const ge = arr.filter(v => v >= rz).length;
        const empP = (ge + 1) / (arr.length + 1);
        console.log(`  ${k.padEnd(14)} | ${fmtS(rz).padStart(9)} | ${fmtS(mean).padStart(7)} ± ${sd.toFixed(2).padEnd(9)} | ${String(ge).padStart(3)}/${PERMS}              | ${empP.toFixed(4)}`);
    }

    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
}

main().catch(err => { console.error(err); process.exit(1); });
