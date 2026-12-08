#!/usr/bin/env node
'use strict';

/**
 * NGHIÊN CỨU CHUYÊN SÂU LÔ 20 NĂM STRICT-PIT (2007–2026 · 7.182 KỲ)
 * -----------------------------------------------------------------
 * 1) Kiểm tra không thiên kiến hòa điểm (Tie-Free Group Check): xác định rõ
 *    hiệu ứng thật của Đầu Nóng, Đít Nóng, Tổng Nóng, Lô Rơi 1 nháy, Lô Rơi 2+ nháy,
 *    Đà EMA Đa Khung, Tần Suất 730N, Markov PMI, và Khử Lô Gan.
 * 2) Kiểm tra các Tổ Hợp Đa Tín Hiệu Lô (Top 1 / Top 2 / Top 3 / Top 4 / Top 6 / Top 10
 *    + Phân Tầng Kim Tự Tháp Lô + Lọc Độ Tin Cậy Strict-PIT RollingQuantile 730)
 *    trên TỪNG TUẦN, TỪNG THÁNG, TỪNG QUÝ, TỪNG NĂM (cả 22K/80K và 23K/80K).
 * 3) Chạy ngay kiểm định 40 vòng Hoán Vị Thời Gian + 20 vòng i.i.d. cho Top ứng viên
 *    để phân tách rạch ròi:
 *      - Lợi thế ĐỘNG THEO THỜI GIAN (vượt hoán vị thời gian p_HV < 0.05)
 *      - Lợi thế TẦN SUẤT TĨNH (nếu có lệch phân phối tĩnh trong dữ liệu gốc)
 *      - Nhiễu ngẫu nhiên (loại bỏ thẳng tay!)
 */

const lotteryService = require('../lib/services/lotteryService');

const PRIZE_KEYS = [
    'special', 'prize1',
    'prize2_1', 'prize2_2',
    'prize3_1', 'prize3_2', 'prize3_3', 'prize3_4', 'prize3_5', 'prize3_6',
    'prize4_1', 'prize4_2', 'prize4_3', 'prize4_4',
    'prize5_1', 'prize5_2', 'prize5_3', 'prize5_4', 'prize5_5', 'prize5_6',
    'prize6_1', 'prize6_2', 'prize6_3',
    'prize7_1', 'prize7_2', 'prize7_3', 'prize7_4'
];

function fmtS(v, d = 2) { const n = Number(v) || 0; return `${n > 0 ? '+' : ''}${n.toFixed(d)}`; }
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
function rankDesc(arr) {
    const idx = Array.from({ length: arr.length }, (_, i) => i);
    idx.sort((a, b) => (arr[b] - arr[a]) || (a - b));
    return idx;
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
function shuffleArray(src, rng) {
    const arr = src.slice();
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
}
class RollingQuantile {
    constructor(cap = 730) { this.cap = cap; this.ring = []; this.sorted = []; }
    push(val) {
        if (this.ring.length >= this.cap) {
            const old = this.ring.shift();
            let lo = 0, hi = this.sorted.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (this.sorted[mid] < old) lo = mid + 1; else hi = mid; }
            this.sorted.splice(lo, 1);
        }
        this.ring.push(val);
        let lo = 0, hi = this.sorted.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (this.sorted[mid] < val) lo = mid + 1; else hi = mid; }
        this.sorted.splice(lo, 0, val);
    }
    q(p) {
        const n = this.sorted.length;
        if (n < 100) return Infinity;
        return this.sorted[Math.min(n - 1, Math.floor(p * n))];
    }
}
function isoWeekKey(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const CAND_IDS = [
    'TIE_FREE_HOT_HEAD10',
    'TIE_FREE_DROP1_ALL',
    'TIE_FREE_DROP2_ALL',
    'TIE_FREE_NO_DROP_ALL',
    'LO_MOM_T2_ALL',
    'LO_MOM_T4_ALL',
    'LO_MOM_T6_ALL',
    'LO_MOM_T10_ALL',
    'LO_AXIS_T2_ALL',
    'LO_AXIS_T4_ALL',
    'LO_AXIS_T6_ALL',
    'LO_ENS_V1_T2_ALL',
    'LO_ENS_V1_T4_ALL',
    'LO_ENS_V1_T6_ALL',
    'LO_ENS_V1_T6_TOP50',
    'LO_ENS_V1_T4_TOP50',
    'LO_ENS_V1_T2_TOP35',
    'LO_ENS_V1_PYR6_ALL',
    'LO_ENS_V1_PYR6_TOP50',
    'LO_LONG_T6_ALL',
    'LO_ENS_NOLONG_T6_ALL',
    'LO_ENS_NOLONG_T4_TOP50',
    'LO_ENS_NOLONG_T6_TOP50'
];

function evalLoSuite(cntArrs, p27Arr, dates, startIdx, detailed = false) {
    const N = cntArrs.length;
    const lastSeen = new Int32Array(100).fill(-5);
    const prev1 = new Uint8Array(100);
    const e3 = new Float64Array(100).fill(0.27), e7 = new Float64Array(100).fill(0.27);
    const e21 = new Float64Array(100).fill(0.27), e60 = new Float64Array(100).fill(0.27);
    const e180 = new Float64Array(100).fill(0.27), e730 = new Float64Array(100).fill(0.27);
    const allHits = new Int32Array(100);

    const mkAx = (init) => ({
        e5: new Float64Array(10).fill(init), e30: new Float64Array(10).fill(init),
        e7: new Float64Array(10).fill(init), e60: new Float64Array(10).fill(init),
        e10: new Float64Array(10).fill(init), e90: new Float64Array(10).fill(init)
    });
    const axH = mkAx(2.7), axT = mkAx(2.7), axS = mkAx(2.7);
    const a3 = 2 / 4, a5 = 2 / 6, a7 = 2 / 8, a10 = 2 / 11, a21 = 2 / 22, a30 = 2 / 31, a60 = 2 / 61, a90 = 2 / 91, a180 = 2 / 181, a730 = 2 / 731;
    const updAx = (st, vals) => {
        for (let k = 0; k < 10; k++) {
            const v = vals[k];
            st.e5[k] = (1 - a5) * st.e5[k] + a5 * v; st.e30[k] = (1 - a30) * st.e30[k] + a30 * v;
            st.e7[k] = (1 - a7) * st.e7[k] + a7 * v; st.e60[k] = (1 - a60) * st.e60[k] + a60 * v;
            st.e10[k] = (1 - a10) * st.e10[k] + a10 * v; st.e90[k] = (1 - a90) * st.e90[k] + a90 * v;
        }
    };
    const heatAx = (st) => {
        const o = new Float64Array(10);
        for (let k = 0; k < 10; k++) o[k] = 0.30 * (st.e5[k] - st.e30[k]) + 0.35 * (st.e7[k] - st.e60[k]) + 0.35 * (st.e10[k] - st.e90[k]);
        return o;
    };

    const qEns = new RollingQuantile(730), qNoL = new RollingQuantile(730);
    const mk = () => ({
        n: 0, unitBets: 0, unitHits: 0, sumSqW: 0,
        st22: 0, pay: 0, eq22: 0, pk22: 0, dd22: 0, curLD: 0, maxLD: 0, winD: 0,
        disc: detailed ? { b: 0, h: 0, st22: 0, pay: 0 } : null,
        hold: detailed ? { b: 0, h: 0, st22: 0, pay: 0 } : null,
        y26:  detailed ? { b: 0, h: 0, st22: 0, pay: 0 } : null,
        byW:  detailed ? new Map() : null,
        byM:  detailed ? new Map() : null,
        byQ:  detailed ? new Map() : null,
        byY:  detailed ? new Map() : null
    });
    const M = Object.fromEntries(CAND_IDS.map(id => [id, mk()]));

    const rec = (m, dStr, picksW, cnt) => {
        if (!picksW.length) return;
        let b = 0, h = 0, sq = 0;
        for (let k = 0; k < picksW.length; k++) {
            const [num, w] = picksW[k];
            b += w; h += w * cnt[num]; sq += w * w;
        }
        const st22 = b * 22, pay = h * 80, net = pay - st22;
        m.n++; m.unitBets += b; m.unitHits += h; m.sumSqW += sq;
        m.st22 += st22; m.pay += pay;
        if (net > 0) { m.winD++; m.curLD = 0; } else { m.curLD++; if (m.curLD > m.maxLD) m.maxLD = m.curLD; }
        m.eq22 += net; if (m.eq22 > m.pk22) m.pk22 = m.eq22; if (m.pk22 - m.eq22 > m.dd22) m.dd22 = m.pk22 - m.eq22;
        if (detailed) {
            const yr = dStr.slice(0, 4);
            const seg = yr <= '2018' ? m.disc : m.hold;
            seg.b += b; seg.h += h; seg.st22 += st22; seg.pay += pay;
            if (yr === '2026') { m.y26.b += b; m.y26.h += h; m.y26.st22 += st22; m.y26.pay += pay; }
            const bump = (mp, k) => { let o = mp.get(k); if (!o) { o = { st: 0, pay: 0 }; mp.set(k, o); } o.st += st22; o.pay += pay; };
            bump(m.byW, isoWeekKey(dStr));
            bump(m.byM, dStr.slice(0, 7));
            bump(m.byQ, `${yr}-Q${Math.floor((parseInt(dStr.slice(5, 7), 10) - 1) / 3) + 1}`);
            bump(m.byY, yr);
        }
    };

    for (let i = 0; i < N; i++) {
        const dStr = dates[i], cnt = cntArrs[i], p27 = p27Arr[i];
        if (i >= startIdx) {
            const hH = heatAx(axH), hT = heatAx(axT), hS = heatAx(axS);
            const zH = zNorm(hH), zT = zNorm(hT), zS = zNorm(hS);

            // Tie-free group checks!
            const hotHead = rankDesc(hH)[0];
            const head10 = Array.from({ length: 10 }, (_, t) => [hotHead * 10 + t, 1]);
            rec(M.TIE_FREE_HOT_HEAD10, dStr, head10, cnt);

            const drop1 = [], drop2 = [], noDrop = [];
            for (let n = 0; n < 100; n++) {
                if (prev1[n] >= 1) drop1.push([n, 1]); else noDrop.push([n, 1]);
                if (prev1[n] >= 2) drop2.push([n, 1]);
            }
            rec(M.TIE_FREE_DROP1_ALL, dStr, drop1, cnt);
            rec(M.TIE_FREE_DROP2_ALL, dStr, drop2, cnt);
            rec(M.TIE_FREE_NO_DROP_ALL, dStr, noDrop, cnt);

            // Continuous scores (zero ties!)
            const sMom = new Float64Array(100), sAxis = new Float64Array(100), sLong = new Float64Array(100);
            const sDrop = new Float64Array(100), sGanPen = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                const nh = Math.floor(n / 10), nt = n % 10, ns = (nh + nt) % 10;
                const g = i - lastSeen[n];
                sMom[n] = 0.40 * (e3[n] - e21[n]) + 0.30 * (e7[n] - e60[n]) + 0.30 * (e60[n] - e180[n]);
                sAxis[n] = 0.50 * zH[nh] + 0.25 * zT[nt] + 0.25 * zS[ns];
                sLong[n] = 0.60 * e730[n] + 0.40 * (allHits[n] / i);
                sDrop[n] = prev1[n] >= 2 ? 1.5 : (prev1[n] === 1 ? 0.6 : 0);
                sGanPen[n] = g > 12 ? -Math.min(2.5, (g - 12) / 6) : 0;
            }
            const zMom = zNorm(sMom), zAx = zNorm(sAxis), zLng = zNorm(sLong), zDrp = zNorm(sDrop), zGan = zNorm(sGanPen);
            const sEns = new Float64Array(100), sNoL = new Float64Array(100);
            for (let n = 0; n < 100; n++) {
                sEns[n] = 0.30 * zAx[n] + 0.28 * zMom[n] + 0.22 * zLng[n] + 0.12 * zDrp[n] + 0.08 * zGan[n];
                sNoL[n] = 0.38 * zAx[n] + 0.36 * zMom[n] + 0.16 * zDrp[n] + 0.10 * zGan[n];
            }
            const oMom = rankDesc(sMom), oAx = rankDesc(sAxis), oLng = rankDesc(sLong);
            const oEns = rankDesc(sEns), oNoL = rankDesc(sNoL);

            const mkFlat = (ord, k) => ord.slice(0, k).map(n => [n, 1]);
            const mkPyr6 = (ord) => [
                [ord[0], 2.0], [ord[1], 2.0],
                [ord[2], 1.0], [ord[3], 1.0],
                [ord[4], 0.5], [ord[5], 0.5]
            ];

            rec(M.LO_MOM_T2_ALL, dStr, mkFlat(oMom, 2), cnt);
            rec(M.LO_MOM_T4_ALL, dStr, mkFlat(oMom, 4), cnt);
            rec(M.LO_MOM_T6_ALL, dStr, mkFlat(oMom, 6), cnt);
            rec(M.LO_MOM_T10_ALL, dStr, mkFlat(oMom, 10), cnt);
            rec(M.LO_AXIS_T2_ALL, dStr, mkFlat(oAx, 2), cnt);
            rec(M.LO_AXIS_T4_ALL, dStr, mkFlat(oAx, 4), cnt);
            rec(M.LO_AXIS_T6_ALL, dStr, mkFlat(oAx, 6), cnt);
            rec(M.LO_LONG_T6_ALL, dStr, mkFlat(oLng, 6), cnt);

            rec(M.LO_ENS_V1_T2_ALL, dStr, mkFlat(oEns, 2), cnt);
            rec(M.LO_ENS_V1_T4_ALL, dStr, mkFlat(oEns, 4), cnt);
            rec(M.LO_ENS_V1_T6_ALL, dStr, mkFlat(oEns, 6), cnt);
            rec(M.LO_ENS_V1_PYR6_ALL, dStr, mkPyr6(oEns), cnt);
            rec(M.LO_ENS_NOLONG_T6_ALL, dStr, mkFlat(oNoL, 6), cnt);

            // Conviction spread (Top 4 mean minus Rank 20)
            const spEns = (sEns[oEns[0]] + sEns[oEns[1]] + sEns[oEns[2]] + sEns[oEns[3]]) / 4 - sEns[oEns[20]];
            const spNoL = (sNoL[oNoL[0]] + sNoL[oNoL[1]] + sNoL[oNoL[2]] + sNoL[oNoL[3]]) / 4 - sNoL[oNoL[20]];
            if (spEns >= qEns.q(0.50)) {
                rec(M.LO_ENS_V1_T4_TOP50, dStr, mkFlat(oEns, 4), cnt);
                rec(M.LO_ENS_V1_T6_TOP50, dStr, mkFlat(oEns, 6), cnt);
                rec(M.LO_ENS_V1_PYR6_TOP50, dStr, mkPyr6(oEns), cnt);
            }
            if (spEns >= qEns.q(0.65)) rec(M.LO_ENS_V1_T2_TOP35, dStr, mkFlat(oEns, 2), cnt);
            if (spNoL >= qNoL.q(0.50)) {
                rec(M.LO_ENS_NOLONG_T4_TOP50, dStr, mkFlat(oNoL, 4), cnt);
                rec(M.LO_ENS_NOLONG_T6_TOP50, dStr, mkFlat(oNoL, 6), cnt);
            }
            qEns.push(spEns); qNoL.push(spNoL);
        }

        // Strict PIT state update
        const cH = new Int32Array(10), cT = new Int32Array(10), cS = new Int32Array(10);
        for (let k = 0; k < p27.length; k++) {
            const x = p27[k], nh = Math.floor(x / 10), nt = x % 10;
            cH[nh]++; cT[nt]++; cS[(nh + nt) % 10]++;
        }
        updAx(axH, cH); updAx(axT, cT); updAx(axS, cS);
        prev1.set(cnt);
        for (let n = 0; n < 100; n++) {
            const c = cnt[n];
            allHits[n] += c;
            e3[n] = (1 - a3) * e3[n] + a3 * c; e7[n] = (1 - a7) * e7[n] + a7 * c;
            e21[n] = (1 - a21) * e21[n] + a21 * c; e60[n] = (1 - a60) * e60[n] + a60 * c;
            e180[n] = (1 - a180) * e180[n] + a180 * c; e730[n] = (1 - a730) * e730[n] + a730 * c;
            if (c > 0) lastSeen[n] = i;
        }
    }

    const fin = (m) => {
        const rate = m.unitBets ? m.unitHits / m.unitBets : 0;
        const z = m.sumSqW > 0 ? (m.unitHits - 0.27 * m.unitBets) / Math.sqrt(0.2673 * m.sumSqW) : 0;
        const roi22 = m.st22 ? ((m.pay - m.st22) / m.st22) * 100 : 0;
        const st23 = m.unitBets * 23;
        const roi23 = st23 ? ((m.pay - st23) / st23) * 100 : 0;
        const out = { n: m.n, rate, z, roi22, roi23, maxLD: m.maxLD, dd22: m.dd22 };
        if (detailed) {
            out.dR22 = m.disc.st22 ? ((m.disc.pay - m.disc.st22) / m.disc.st22) * 100 : 0;
            out.hR22 = m.hold.st22 ? ((m.hold.pay - m.hold.st22) / m.hold.st22) * 100 : 0;
            out.y26R22 = m.y26.st22 ? ((m.y26.pay - m.y26.st22) / m.y26.st22) * 100 : 0;
            const pctPos = mp => mp.size ? ([...mp.values()].filter(v => v.pay > v.st).length / mp.size) * 100 : 0;
            out.pctW = pctPos(m.byW); out.pctM = pctPos(m.byM); out.pctQ = pctPos(m.byQ);
            out.posY = [...m.byY.values()].filter(v => v.pay > v.st).length;
            out.totY = m.byY.size;
            out.pos2026 = [...m.byY.entries()].filter(([y, v]) => y >= '2020' && v.pay > v.st).length;
        }
        return out;
    };
    return Object.fromEntries(CAND_IDS.map(id => [id, fin(M[id])]));
}

(async () => {
    const t0 = Date.now();
    await lotteryService.loadRawData();
    const raw = (lotteryService.getRawData() || []).filter(r => r && r.date && r.special != null);
    raw.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const N = raw.length;
    const dates = new Array(N), p27Arr = new Array(N), cntArrs = new Array(N);
    for (let i = 0; i < N; i++) {
        dates[i] = String(raw[i].date).slice(0, 10);
        const p27 = [], cnt = new Uint8Array(100);
        for (const k of PRIZE_KEYS) {
            if (raw[i][k] == null) continue;
            const v = parseInt(String(raw[i][k]).trim().slice(-2), 10);
            if (v >= 0 && v < 100) { p27.push(v); cnt[v]++; }
        }
        p27Arr[i] = p27; cntArrs[i] = cnt;
    }
    const startIdx = dates.findIndex(d => d >= '2007-01-01');

    // Quick chi-square check on 100 numbers & 10 heads over 20Y
    const totNum = new Int32Array(100);
    let totP = 0;
    for (let i = startIdx; i < N; i++) for (const x of p27Arr[i]) { totNum[x]++; totP++; }
    let chi100 = 0;
    for (let n = 0; n < 100; n++) chi100 += (totNum[n] - totP / 100) ** 2 / (totP / 100);
    console.log(`Kiểm tra phân phối tĩnh 20Y (00..99 · ${totP} giải): Chi2(df=99) = ${chi100.toFixed(1)} (kỳ vọng ~99 ± 14)`);

    const real = evalLoSuite(cntArrs, p27Arr, dates, startIdx, true);

    // 40 Time-Order Permutations + 20 i.i.d. Nulls!
    const N_PERM = 40, N_IID = 20;
    const rngP = mulberry32(202612081), rngI = mulberry32(202612082);
    const permZs = Object.fromEntries(CAND_IDS.map(id => [id, []]));
    const iidZs = Object.fromEntries(CAND_IDS.map(id => [id, []]));

    const orderIdx = Array.from({ length: N }, (_, i) => i);
    for (let p = 0; p < N_PERM; p++) {
        const perm = shuffleArray(orderIdx, rngP);
        const pCnt = perm.map(i => cntArrs[i]);
        const p27 = perm.map(i => p27Arr[i]);
        const r = evalLoSuite(pCnt, p27, dates, startIdx, false);
        for (const id of CAND_IDS) permZs[id].push(r[id].z);
    }
    for (let p = 0; p < N_IID; p++) {
        const sCnt = new Array(N), s27 = new Array(N);
        for (let i = 0; i < N; i++) {
            const arr = new Array(27), c = new Uint8Array(100);
            for (let k = 0; k < 27; k++) { const v = Math.floor(rngI() * 100); arr[k] = v; c[v]++; }
            s27[i] = arr; sCnt[i] = c;
        }
        const r = evalLoSuite(sCnt, s27, dates, startIdx, false);
        for (const id of CAND_IDS) iidZs[id].push(r[id].z);
    }

    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    console.log('\n=== KIỂM TOÁN 20 NĂM STRICT-PIT + 40 HOÁN VỊ + 20 i.i.d. CHO LÔ (22K/80K · NGẪU NHIÊN = -1.82%) ===');
    console.log('  Phương pháp Lô          | Nháy/s | Thực z | 22K ROI (Disc/Hold/26)    | Tuần+ Tháng+ Quý+ Năm+(20-26) | Vượt HV (HV z)   | i.i.d. z');
    for (const id of CAND_IDS) {
        const r = real[id];
        const beat = permZs[id].filter(z => r.z > z).length;
        const pHV = (N_PERM - beat + 1) / (N_PERM + 1);
        console.log(
            `  ${id.padEnd(23)} | ${r.rate.toFixed(4)} | ${fmtS(r.z, 2).padStart(6)} | ${fmtS(r.roi22, 2).padStart(6)}% (${fmtS(r.dR22, 1).padStart(5)}/${fmtS(r.hR22, 1).padStart(5)}/${fmtS(r.y26R22, 1).padStart(5)}%) |  ${r.pctW.toFixed(0).padStart(2)}%   ${r.pctM.toFixed(0).padStart(2)}%   ${r.pctQ.toFixed(0).padStart(2)}%  ${String(r.posY).padStart(2)}/${r.totY}(${r.pos2026}/7) | ${String(beat).padStart(2)}/${N_PERM} (${fmtS(avg(permZs[id]), 2)}) p=${pHV.toFixed(3)} | ${fmtS(avg(iidZs[id]), 2)}`
        );
    }
    console.log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
})();
