/**
 * PURE HEAD / TAIL EXCLUSION PRO V3 & ORDERED CHAIN A / A' / B / C UI (/head-tail-chains)
 * ---------------------------------------------------------------------------------------
 * 100% THUẦN ĐẦU & ĐÍT (0% Tổng · Duy nhất tỷ lệ 1 ăn 84 · Bỏ qua tất cả ngày đánh ≥ 84 số).
 *
 * Tính năng v7:
 *   1. Hero + Chuỗi 7 kỳ gần nhất độ tương phản cao (Đầu · Đít) + Link sang /smooth-de-184
 *   2. Ưu Tiên Chuỗi Đầu / Đít Đang Diễn Ra (3 → 6 ngày) Đạt Mốc Hòa Vốn 1:84
 *   3. Bộ Chọn 21 Chế Độ Thuần Đầu–Đít:
 *      - 4 Dạng Chuỗi Theo Thứ Tự (Gộp 3–6N, 3+4N, Chỉ 3N, Chỉ 4N) × 4 Phương Án (A Gốc · A' Đảo · B ≥50s · C ≤50s)
 *      - 5 Chế Độ Cải Tiến Pro V3 (Thuần Đ–T · Chỉ Đầu · Chỉ Đít)
 *      + Bảng xếp hạng 10 Đầu & 10 Đít Pro V3, Nguyên Dàn Loại & Dàn Đánh, Ma trận 10×10, Bảng so sánh 20Y
 *   4. Thống Kê Chuỗi Thắng / Thua Chi Tiết & Công Cụ Gỡ Chuỗi Thua Hòa Vốn / Dương Tiền (1:84)
 *   5. Toàn Bộ Chuỗi Có Tỷ Lệ Gãy Thấp Hơn Mốc Hòa Vốn (đủ 0 → 9 cho L = 3, 4, 5, 6)
 *   6. Nhật Ký Đối Soát Strict-PIT Hàng Ngày (2024–2026) + Giải thích trực quan "Loại đúng vs NN (Đ · T)"
 */
(function () {
    'use strict';

    const MAX_BET_EXCLUSIVE = 84;
    const PAYOUT_84 = 84;

    const VARIANT_DEFS = [
        { code: 'A',     suffix: '',      short: 'A · Gốc',   tip: 'Đánh dàn còn lại sau khi loại Đầu/Đít (bỏ ≥84s)' },
        { code: 'A_INV', suffix: '_ainv', short: "A' · Đảo",  tip: 'Đổi toàn bộ số loại trừ của A thành số đánh' },
        { code: 'B',     suffix: '_b',    short: 'B · ≥50s',  tip: 'Luôn chọn phía có ≥50 số làm dàn đánh (50–83s)' },
        { code: 'C',     suffix: '_c',    short: 'C · ≤50s',  tip: 'Đổi phần loại trừ của B thành dàn đánh (≤50s)' }
    ];

    const state = {
        data: null,
        activeMode: 'all_3456_c',
        budgetScale: 1.0,          // 1.0 = 10M/ngày | 0.1 = 1M/ngày (chỉ cho FIXED_BUDGET Pro V3)
        belowLenFilter: 'ALL',     // 'ALL' | '3' | '4' | '5' | '6'
        belowOnlyBelow: true,
        ledgerPreset: '2026',      // '30d' | '2026' | '2025_2026' | 'all' | 'custom'
        fromDate: '',
        toDate: '',
        ledgerPlayFilter: 'ALL',   // 'ALL' | 'PLAYED' | 'SKIPPED'
        expandAll: false,
        expandedDates: new Set(),
        showAllRows: false,
        showMetricGuide: true,
        // Interactive Loss-Streak Recovery Planner state
        recLossM: 0,
        recTargetM: 0,             // 0 = Hòa vốn, +2, +5, +10...
        recK: 30,
        recMaxSteps: 4,
        recUserEditedLoss: false,
        recUserEditedK: false
    };

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function pad2(v) { return String(v ?? 0).padStart(2, '0').slice(-2); }

    function fmtIsoVi(iso) {
        if (!iso || String(iso).length < 10) return '--/--/----';
        const [y, m, d] = String(iso).slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }

    function fmtRangeVi(rangeStr) {
        if (!rangeStr) return '—';
        const parts = String(rangeStr).split('→');
        if (parts.length !== 2) return esc(rangeStr);
        return `${fmtIsoVi(parts[0])} → ${fmtIsoVi(parts[1])}`;
    }

    function fmtM(m, signed = false, scale = 1.0) {
        const v = (Number(m) || 0) * scale;
        if (!Number.isFinite(v)) return '—';
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
        if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)} Triệu Tỷ`;
        if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)} Nghìn Tỷ`;
        if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} Tỷ`;
        if (abs < 10 && abs > 0) return `${sign}${abs.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`;
        return `${sign}${abs.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}M`;
    }

    function fmtPct(v, signed = false, dec = 1) {
        const n = Number(v) || 0;
        const sign = signed && n > 0 ? '+' : '';
        return `${sign}${n.toFixed(dec)}%`;
    }

    function showToast(msg) {
        const el = document.getElementById('htcToast');
        const txt = document.getElementById('htcToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.classList.remove('opacity-0', 'translate-y-10');
        setTimeout(() => { el.classList.add('opacity-0', 'translate-y-10'); }, 1800);
    }

    function getModeMeta(modeId) {
        return (state.data?.modesOrder || []).find(x => x.id === modeId) || null;
    }

    /**
     * Deterministically derive ledger entry for any of the 21 modes.
     * Backend stores 5 Pro modes + 4 base A chain modes in row.m to keep payload compact (~2 MB);
     * A', B (>=50s), C (<=50s) are derived bit-for-bit identically to backend deriveChainVariant().
     */
    function getModeEntryForRow(row, modeMeta) {
        if (!row || !row.m || !modeMeta) return null;
        if (row.m[modeMeta.id]) {
            const raw = row.m[modeMeta.id];
            return {
                ...raw,
                isInverted: false,
                eHCount: (raw.h || []).length,
                eTCount: (raw.t || []).length
            };
        }
        if (modeMeta.kind !== 'CHAIN' || !modeMeta.baseId) return null;
        const base = row.m[modeMeta.baseId];
        if (!base) return null;

        const kA = base.k;
        let useInverted = false;
        if (modeMeta.variant === 'A_INV') useInverted = true;
        else if (modeMeta.variant === 'B') useInverted = kA < 50;
        else if (modeMeta.variant === 'C') useInverted = kA >= 50;

        const k = useInverted ? base.e : base.k;
        const e = useInverted ? base.k : base.e;
        const w = useInverted ? !base.w : base.w;
        const skipReason = k <= 0 ? 'ZERO_BET' : (k >= MAX_BET_EXCLUSIVE ? 'GE_84' : null);
        const played = skipReason === null;
        const s = played ? k : 0;
        const p84 = played ? (w ? (PAYOUT_84 - k) : -k) : 0;
        const baseH = base.h || [];
        const baseT = base.t || [];

        return {
            played,
            skipReason,
            h: baseH,
            t: baseT,
            b: base.b || [],
            e,
            k,
            w,
            hw: useInverted ? !base.hw : base.hw,
            tw: useInverted ? !base.tw : base.tw,
            eHCount: useInverted ? (10 - baseH.length) : baseH.length,
            eTCount: useInverted ? (10 - baseT.length) : baseT.length,
            s,
            p84,
            isInverted: useInverted
        };
    }

    function expandForModeEntry(entry) {
        const hSet = new Set(entry.h || []);
        const tSet = new Set(entry.t || []);
        const bSet = new Set((entry.b || []).map(x => pad2(x)));
        const exclA = [], betA = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), t = n % 10, str = pad2(n);
            if (hSet.has(h) || tSet.has(t) || bSet.has(str)) exclA.push(str);
            else betA.push(str);
        }
        return entry.isInverted
            ? { excluded: betA, bet: exclA }
            : { excluded: exclA, bet: betA };
    }

    function syncRecoveryDefaultsFromMode(force = false) {
        const mode = state.data?.today?.modes?.[state.activeMode];
        if (!mode) return;
        const st = mode.stats20Y?.streaks || {};
        if (force || !state.recUserEditedLoss) {
            state.recLossM = st.currentType === 'L' ? Number(st.currentLossRunStakeM || 0) : 0;
        }
        if (force || !state.recUserEditedK) {
            const liveK = Number(mode.betCount || 0);
            const fallbackK = Math.round(Number(mode.stats20Y?.avgPlayNums || 30));
            state.recK = liveK > 0 ? liveK : Math.max(1, Math.min(83, fallbackK));
        }
    }

    function applyPreset(preset) {
        const ledger = state.data?.ledger || [];
        if (!ledger.length) return;
        const newest = ledger[0].date;
        const oldest = ledger[ledger.length - 1].date;
        state.ledgerPreset = preset;
        if (preset === '30d') {
            state.fromDate = ledger[Math.min(29, ledger.length - 1)].date;
            state.toDate = newest;
        } else if (preset === '2026') {
            state.fromDate = '2026-01-01';
            state.toDate = newest;
        } else if (preset === '2025_2026') {
            state.fromDate = '2025-01-01';
            state.toDate = newest;
        } else {
            state.fromDate = oldest;
            state.toDate = newest;
        }
    }

    function computeFilteredLedger() {
        const all = state.data?.ledger || [];
        const modeMeta = getModeMeta(state.activeMode);
        const from = state.fromDate || '2024-01-01';
        const to = state.toDate || '2099-12-31';

        const filteredDesc = [];
        for (const r of all) {
            if (r.date < from || r.date > to) continue;
            const m = getModeEntryForRow(r, modeMeta);
            if (!m) continue;
            if (state.ledgerPlayFilter === 'PLAYED' && !m.played) continue;
            if (state.ledgerPlayFilter === 'SKIPPED' && m.played) continue;
            filteredDesc.push({ row: r, m });
        }

        const asc = [...filteredDesc].reverse();
        let played = 0, skippedGe84 = 0, skippedZero = 0, skippedGate = 0, wins = 0, losses = 0;
        let stakeSum = 0, pay84Sum = 0, exclSum = 0, kSum = 0, expWinSum = 0, expVarSum = 0;
        let hAct = 0, hPass = 0, hExp = 0, tAct = 0, tPass = 0, tExp = 0;
        let cum84 = 0, peak84 = 0, maxDD84 = 0;
        let curType = null, curLen = 0, curStart = '', curLossStake = 0;
        let maxW = 0, maxWRange = '', maxL = 0, maxLRange = '';
        const winRuns = [], lossRuns = [];
        const cumMap = new Map();

        for (const { row: r, m } of asc) {
            if (m.eHCount > 0 && m.eHCount < 10) {
                hAct++; hExp += (10 - m.eHCount) / 10;
                if (m.hw !== false) hPass++;
            }
            if (m.eTCount > 0 && m.eTCount < 10) {
                tAct++; tExp += (10 - m.eTCount) / 10;
                if (m.tw !== false) tPass++;
            }
            if (m.played) {
                played++; stakeSum += m.s; exclSum += m.e; kSum += m.k;
                const exp = m.k / 100;
                expWinSum += exp; expVarSum += exp * (1 - exp);
                const tp = m.w ? 'W' : 'L';
                if (curType === tp) {
                    curLen++;
                    if (tp === 'L') curLossStake += m.s;
                } else {
                    if (curType === 'W') winRuns.push(curLen);
                    else if (curType === 'L') lossRuns.push(curLen);
                    curType = tp; curLen = 1; curStart = r.date;
                    curLossStake = tp === 'L' ? m.s : 0;
                }
                if (m.w) {
                    wins++; pay84Sum += m.s + m.p84;
                    if (curLen > maxW) { maxW = curLen; maxWRange = `${curStart}→${r.date}`; }
                } else {
                    losses++;
                    if (curLen > maxL) { maxL = curLen; maxLRange = `${curStart}→${r.date}`; }
                }
                cum84 += m.p84;
                if (cum84 > peak84) peak84 = cum84;
                else if (peak84 - cum84 > maxDD84) maxDD84 = peak84 - cum84;
            } else {
                if (m.skipReason === 'GE_84') skippedGe84++;
                else if (m.skipReason === 'ZERO_BET' || m.skipReason === 'FULL_EXCL') skippedZero++;
                else skippedGate++;
            }
            cumMap.set(r.date, Number(cum84.toFixed(1)));
        }

        const allW = [...winRuns, ...(curType === 'W' ? [curLen] : [])];
        const allL = [...lossRuns, ...(curType === 'L' ? [curLen] : [])];
        const winRate = played ? (wins / played) * 100 : 0;
        const expWinRate = played ? (expWinSum / played) * 100 : 0;
        const zScore = expVarSum > 0 ? (wins - expWinSum) / Math.sqrt(expVarSum) : 0;
        const prof84 = pay84Sum - stakeSum;
        const roi84 = stakeSum > 0 ? (prof84 / stakeSum) * 100 : 0;

        return {
            items: filteredDesc,
            cumMap,
            summary: {
                totalDays: filteredDesc.length,
                played, skippedGe84, skippedZero, skippedGate, wins, losses,
                winRate: Number(winRate.toFixed(2)),
                expWinRate: Number(expWinRate.toFixed(2)),
                liftPct: Number((winRate - expWinRate).toFixed(2)),
                zScore: Number(zScore.toFixed(2)),
                headRate: hAct ? Number(((hPass / hAct) * 100).toFixed(1)) : 0,
                headExpRate: hAct ? Number(((hExp / hAct) * 100).toFixed(1)) : 0,
                tailRate: tAct ? Number(((tPass / tAct) * 100).toFixed(1)) : 0,
                tailExpRate: tAct ? Number(((tExp / tAct) * 100).toFixed(1)) : 0,
                avgExcl: played ? Number((exclSum / played).toFixed(1)) : 0,
                avgK: played ? Number((kSum / played).toFixed(1)) : 0,
                stakeSum: Number(stakeSum.toFixed(1)),
                prof84: Number(prof84.toFixed(1)),
                roi84: Number(roi84.toFixed(2)),
                maxDD84: Number(maxDD84.toFixed(1)),
                curType, curLen, curStart, curLossStake: Number(curLossStake.toFixed(1)),
                maxWinStreak: maxW, maxWinRange: maxWRange,
                maxLossStreak: maxL, maxLossRange: maxLRange,
                avgWinStreak: allW.length ? Number((allW.reduce((a, b) => a + b, 0) / allW.length).toFixed(1)) : 0,
                avgLossStreak: allL.length ? Number((allL.reduce((a, b) => a + b, 0) / allL.length).toFixed(1)) : 0
            }
        };
    }

    function renderNumberChips(nums, baseCls, highlightNum = null, highlightCls = '') {
        if (!nums || !nums.length) return '<span class="text-xs text-slate-400 italic">Không có số nào</span>';
        return `<div class="flex flex-wrap gap-1">${nums.map(n => {
            const isHi = highlightNum && n === highlightNum;
            return `<span class="inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-extrabold ${isHi ? highlightCls : baseCls}">${esc(n)}${isHi ? '★' : ''}</span>`;
        }).join('')}</div>`;
    }

    function renderAllocationChips(mode) {
        const allocs = mode.allocations || [];
        if (!allocs.length) return '<span class="text-xs text-slate-400 italic">Không có số nào</span>';
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        if (!isFixed) return renderNumberChips(mode.betNumbers, 'bg-white text-emerald-900 border-emerald-300');
        const sc = state.budgetScale;
        return `<div class="flex flex-wrap gap-1.5">${allocs.map(a => `
            <span class="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1 font-mono text-[11px] font-black text-emerald-900">
                ${esc(a.num)}<span class="rounded bg-emerald-100 px-1 py-0.2 text-[10px] text-emerald-800">${fmtM(a.stakeM, false, sc)}</span>
            </span>
        `).join('')}</div>`;
    }

    function renderMatrix10x10(mode) {
        const betSet = new Set((mode.betNumbers || []).map(x => pad2(x)));
        const bSet = new Set((mode.excludedExtraNums || []).map(x => pad2(x)));
        const hSet = new Set(mode.excludedHeads || []);
        const tSet = new Set(mode.excludedTails || []);
        const inv = !!mode.isInvertedToday;

        return `
            <div class="overflow-x-auto custom-scrollbar">
                <table class="w-full text-center border-collapse font-mono text-[11px]">
                    <thead>
                        <tr>
                            <th class="p-1 text-[10px] font-sans text-slate-400">Đầu\\Đít</th>
                            ${Array.from({ length: 10 }, (_, t) => {
                                const hit = tSet.has(t);
                                const cls = hit
                                    ? (inv ? 'bg-emerald-100 text-emerald-800 rounded-t-md font-black' : 'bg-rose-100 text-rose-700 rounded-t-md font-black')
                                    : 'text-slate-500';
                                return `<th class="p-1 ${cls}">Đít ${t}${hit ? (inv ? ' ✓' : ' ✕') : ''}</th>`;
                            }).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${Array.from({ length: 10 }, (_, h) => {
                            const hitH = hSet.has(h);
                            const hCls = hitH
                                ? (inv ? 'bg-emerald-100 text-emerald-800 rounded-l-md font-black' : 'bg-rose-100 text-rose-700 rounded-l-md font-black')
                                : 'text-slate-600';
                            return `
                                <tr>
                                    <th class="p-1 text-left whitespace-nowrap ${hCls}">Đầu ${h}${hitH ? (inv ? ' ✓' : ' ✕') : ''}</th>
                                    ${Array.from({ length: 10 }, (_, t) => {
                                        const num = `${h}${t}`;
                                        const isBet = betSet.has(num);
                                        const isB20 = !isBet && bSet.has(num);
                                        let cls = 'bg-emerald-50 text-emerald-900 border-emerald-300 font-black';
                                        let tip = ' title="Số trong dàn ĐÁNH"';
                                        if (!isBet) {
                                            if (isB20) {
                                                cls = 'bg-violet-50 text-violet-700 border-violet-300 line-through font-bold';
                                                tip = ' title="Cắt riêng bởi Top 20 Bayes v2"';
                                            } else {
                                                cls = 'bg-rose-50 text-rose-400 border-rose-200 line-through';
                                                tip = ' title="Số bị LOẠI TRỪ"';
                                            }
                                        }
                                        return `<td class="p-0.5"><span${tip} class="inline-flex w-full items-center justify-center rounded py-1 border ${cls}">${num}</span></td>`;
                                    }).join('')}
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function countRunsGte2(hist) {
        if (!hist) return 0;
        return (hist['2'] || 0) + (hist['3'] || 0) + (hist['4'] || 0) + (hist['5'] || 0) + (hist['6_10'] || 0) + (hist['11+'] || 0);
    }

    function fmtMultX(x) {
        const n = Number(x);
        if (!Number.isFinite(n)) return '∞×';
        if (n >= 100) return `${n.toFixed(0)}×`;
        if (n >= 10) return `${n.toFixed(1)}×`;
        return `${n.toFixed(2)}×`;
    }

    function renderStreakBadge(streaks) {
        if (!streaks || !streaks.currentType) return '<span class="text-slate-400">—</span>';
        const isW = streaks.currentType === 'W';
        return `<span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${isW ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-700 border border-rose-300'}">${isW ? '▲ Thắng' : '▼ Thua'} ${streaks.currentLen}k</span>`;
    }

    function renderHero(d) {
        const recent = d.recentDraws || [];
        return `
            <section class="bm-hero p-5 sm:p-6 shadow-md">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="max-w-3xl">
                        <div class="flex flex-wrap items-center gap-2 mb-2">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 border border-sky-400/40 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-200">
                                <i class="bi bi-diagram-2-fill"></i> THUẦN ĐẦU &amp; ĐÍT (0% TỔNG) · CHUYÊN BIỆT 1 ĂN 84
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                                <i class="bi bi-shield-check"></i> A / A' / B (≥50s) / C (≤50s) · BỎ QUA NGÀY ≥ 84 SỐ
                            </span>
                        </div>
                        <h1 class="text-xl sm:text-2xl font-black text-white tracking-tight">
                            Chuỗi Đầu / Đít Đang Diễn Ra (A · A' · B · C) &amp; Thuần Đ–T Pro V3 — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                            Mỗi dạng chuỗi Đầu/Đít thuần (3–6N, 3+4N, Chỉ 3N, Chỉ 4N) gồm đủ 4 phương án <strong class="text-white">A (Gốc) · A' (Đảo) · B (≥50s) · C (≤50s)</strong>, bắt buộc <strong class="text-amber-300">bỏ qua tất cả ngày đánh ≥ 84 số</strong>, thống kê đầy đủ chuỗi thắng/thua liên tiếp và bộ tính gỡ chuỗi thua (hòa vốn / dương tiền 1:84).
                        </p>
                    </div>
                    <div class="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                        <a href="/smooth-de-184" class="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/25 hover:bg-emerald-500/35 px-3.5 py-2 text-xs font-black text-emerald-100 transition shadow-sm">
                            <i class="bi bi-graph-up-arrow text-emerald-300"></i>
                            <span>Sang Đề 3 Trục Lợi Nhuận Đều (+12.6%)</span>
                            <i class="bi bi-arrow-right"></i>
                        </a>
                        <div class="text-[11px] text-slate-300 font-mono text-right">
                            Cập nhật: <b class="text-white">${fmtIsoVi(d.latestDate)}</b> (ĐB <b class="text-amber-300">${esc(d.latestSpecial)}</b> · ${(d.dataRange?.totalDraws || 0).toLocaleString('vi-VN')} kỳ)
                        </div>
                    </div>
                </div>

                <!-- 7-DAY HIGH-CONTRAST ONGOING HEAD/TAIL RIBBON -->
                <div class="mt-4 pt-4 border-t border-slate-700/80">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <span class="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                            <i class="bi bi-clock-history mr-1 text-amber-300"></i>Chuỗi 7 Ngày Đang Diễn Ra (Đầu · Đít — T &le; ${fmtIsoVi(d.latestDate)})
                        </span>
                        <span class="text-[11px] font-semibold text-slate-300">
                            Đầu: <b class="font-mono text-sky-300">${recent.map(r => r.head).join(' → ')}</b>
                            <span class="mx-1.5 text-slate-500">|</span>
                            Đít: <b class="font-mono text-fuchsia-300">${recent.map(r => r.tail).join(' → ')}</b>
                        </span>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                        ${recent.map((r, idx) => {
                            const isLast = idx === recent.length - 1;
                            return `
                                <div class="rounded-xl px-2.5 py-2.5 text-center transition ${isLast ? 'htc-day-card-latest' : 'htc-day-card'}">
                                    <div class="flex items-center justify-between text-[10px] font-mono mb-1 ${isLast ? 'text-amber-200 font-bold' : 'text-slate-300'}">
                                        <span>N${idx + 1}</span>
                                        <span>${fmtIsoVi(r.date).slice(0, 5)}</span>
                                    </div>
                                    <div class="font-mono text-2xl font-black leading-none tracking-wider ${isLast ? 'text-amber-300' : 'text-white'}">${esc(r.special)}</div>
                                    <div class="mt-2 flex items-center justify-center gap-1.5 font-mono text-[10px] font-black">
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-head">Đầu ${r.head}</span>
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-tail">Đít ${r.tail}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </section>
        `;
    }

    function renderPrioritySection(d) {
        const pri = d.today?.priorityChainsAboveBreakeven || [];
        const byLen = d.today?.liveChainsByLength || [];
        const qualified = pri.filter(x => x.qualifiesExclusion);
        const lowSample = pri.filter(x => !x.qualifiesExclusion);

        const countByL = [3, 4, 5, 6].map(L => {
            const q = qualified.filter(x => x.L === L).length;
            const totalAbove = pri.filter(x => x.L === L).length;
            const cfg = d.tierConfigs?.[L] || {};
            return { L, q, totalAbove, br: cfg.breakevenPct };
        });

        return `
            <section class="bm-card overflow-hidden border-2 border-emerald-300 shadow-sm">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-emerald-50 via-white to-teal-50/70 border-b border-emerald-200">
                    <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                        <div class="max-w-3xl">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                                <i class="bi bi-stars text-amber-300"></i> ƯU TIÊN HIỂN THỊ · CHUỖI ĐẦU / ĐÍT ĐẠT MỐC HÒA VỐN (1 ĂN 84)
                            </span>
                            <h2 class="mt-2 text-lg sm:text-xl font-black text-slate-900">
                                Các Chuỗi Đầu / Đít Đang Diễn Ra (3 → 6 Ngày) Có Tỷ Lệ Gãy &ge; Mốc Hòa Vốn — Kỳ <span class="text-emerald-700 font-mono">${fmtIsoVi(d.targetDate)}</span>
                            </h2>
                            <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                                Theo đúng thứ tự lịch sử 2005–2026: chuỗi 3 ngày yêu cầu gãy <strong>&ge; 96%</strong>, 4 ngày <strong>&ge; 92%</strong>, 5 ngày <strong>&ge; 91%</strong>, 6 ngày <strong>&ge; 90.5%</strong>.
                            </p>
                        </div>
                        <div class="flex flex-wrap gap-2 shrink-0">
                            ${countByL.map(x => `
                                <div class="rounded-xl border ${x.q > 0 ? 'border-emerald-300 bg-white' : 'border-slate-200 bg-slate-50'} px-3 py-1.5 text-center font-mono text-[11px]">
                                    <div class="font-sans text-[10px] font-black text-slate-500">Chuỗi ${x.L}N (&ge;${x.br}%)</div>
                                    <div class="font-black ${x.q > 0 ? 'text-emerald-700' : 'text-slate-400'}">${x.q} đạt chuẩn${x.totalAbove > x.q ? ` <span class="text-[9px] text-amber-600">(+${x.totalAbove - x.q} mẫu nhỏ)</span>` : ''}</div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                    ${byLen.map(tier => `
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="flex items-center justify-between font-black text-slate-800 mb-1">
                                <span>Chuỗi ${tier.L} ngày (&ge;${tier.breakevenPct}%)</span>
                                <span class="text-[10px] font-mono text-slate-400">m&ge;${tier.minSamples}</span>
                            </div>
                            <div class="font-mono text-slate-700">Đầu: <b class="text-blue-700">${esc(tier.head.prefix)}</b> <span class="text-slate-400">(N=${tier.head.total})</span></div>
                            <div class="font-mono text-slate-700">Đít: <b class="text-purple-700">${esc(tier.tail.prefix)}</b> <span class="text-slate-400">(N=${tier.tail.total})</span></div>
                        </div>
                    `).join('')}
                </div>

                ${pri.length === 0 ? `
                    <div class="p-6 text-center text-xs text-slate-500">Hôm nay không có chuỗi Đầu/Đít nào đạt tỷ lệ gãy &ge; mốc hòa vốn trong lịch sử.</div>
                ` : `
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                    <th class="py-2.5 pl-4 pr-2">Độ dài</th>
                                    <th class="py-2.5 px-2">Dạng</th>
                                    <th class="py-2.5 px-2">Chuỗi đang diễn ra → Dự đoán gãy</th>
                                    <th class="py-2.5 px-2 text-center">Lịch sử về / Tổng</th>
                                    <th class="py-2.5 px-2 text-center">% Xuất hiện</th>
                                    <th class="py-2.5 px-2 text-center">Tỷ lệ gãy</th>
                                    <th class="py-2.5 px-2 text-center">Mốc hòa vốn (1:84)</th>
                                    <th class="py-2.5 pl-2 pr-4 text-right">Trạng thái</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${pri.map(item => `
                                    <tr class="${item.qualifiesExclusion ? 'bg-emerald-50/35 hover:bg-emerald-50/60' : 'bg-amber-50/20 hover:bg-amber-50/40'}">
                                        <td class="py-2 pl-4 pr-2 font-mono font-black text-slate-800 whitespace-nowrap">${item.L} ngày</td>
                                        <td class="py-2 px-2 whitespace-nowrap"><span class="rounded-md px-2 py-0.5 text-[10px] font-black ${item.side === 'HEAD' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'}">${esc(item.sideLabel)} ${item.digit}</span></td>
                                        <td class="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">${esc(item.prefix)} <span class="text-slate-400">→</span> <span class="rounded bg-rose-600 text-white px-1.5 py-0.5 font-black">${item.digit}</span></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-700">${item.cont} / <b>${item.total}</b></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-600">${item.appearPct.toFixed(2)}%</td>
                                        <td class="py-2 px-2 text-center font-mono"><span class="rounded-lg px-2 py-0.5 font-black ${item.breakPct >= 96 ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-900'}">${item.breakPct.toFixed(2)}%</span></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-600">&ge; ${item.breakevenPct.toFixed(1)}% <span class="text-[10px] text-emerald-700 font-bold">(+${item.gapToBreakeven.toFixed(1)}%)</span></td>
                                        <td class="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                                            ${item.qualifiesExclusion
                                                ? '<span class="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-black text-white"><i class="bi bi-check-circle-fill"></i> ĐƯA VÀO LOẠI</span>'
                                                : `<span class="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-black text-amber-900">Mẫu nhỏ (N=${item.total}&lt;${item.minSamples})</span>`}
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `}
                ${lowSample.length > 0 ? `
                    <div class="px-5 py-2.5 bg-amber-50/60 border-t border-amber-200 text-[11px] text-amber-900">
                        <i class="bi bi-info-circle-fill mr-1"></i>Có <strong>${qualified.length}</strong> chuỗi đạt đủ chuẩn và <strong>${lowSample.length}</strong> chuỗi mẫu nhỏ vẫn hiển thị để tham khảo.
                    </div>
                ` : ''}
            </section>
        `;
    }

    function renderActiveModeAndSets(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || {}, s15 = mode.stats15Y || {}, s26 = mode.stats2026 || {};
        const st20 = s20.streaks || {};
        const conv = d.today?.convictionToday || {};
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;

        const isChain = mode.kind === 'CHAIN';
        const curChainBase = isChain ? mode.baseId : 'all_3456';
        const curVariant = isChain ? mode.variant : 'C';

        let statusTitle = '';
        if (mode.played) {
            statusTitle = isFixed
                ? `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (PRO V3 · NGÂN SÁCH ${fmtM(mode.dailyStakeM, false, sc)}): Loại ${mode.excludedCount}s · Đánh ${mode.betCount} số`
                : `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (1 ĂN 84 · ${esc(mode.shortName)}): Loại ${mode.excludedCount} số · Đánh ${mode.betCount} số`;
        } else if (mode.skipReason === 'GE_84') {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY (ĐÁNH ${mode.betCount} SỐ ≥ 84): Ở tỷ lệ 1 ăn 84, đánh từ 84 số trở lên KHÔNG THỂ CÓ LÃI — bắt buộc bỏ qua!`;
        } else if (mode.skipReason === 'ZERO_BET' || mode.skipReason === 'FULL_EXCL') {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY (0 SỐ ĐÁNH): Dàn đánh hôm nay trống (loại ${mode.excludedCount}/100 số).`;
        } else if (mode.skipReason === 'LOW_CONVICTION_50') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN Đ–T TOP 50%): Biên Đ–T = ${conv.htMargin} < mốc Top 50% (${conv.thresholdHT50} · PV ${conv.htPercentileRank}%)`;
        } else if (mode.skipReason === 'LOW_CONVICTION_25') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN Đ–T TOP 25%): Biên Đ–T = ${conv.htMargin} < mốc Top 25% (${conv.thresholdHT25} · PV ${conv.htPercentileRank}%)`;
        } else if (mode.skipReason === 'LOW_HEAD_MARGIN_25') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN ĐẦU TOP 25%): Biên Đầu = ${conv.hMargin} < mốc Top 25% (${conv.thresholdH25} · PV ${conv.hPercentileRank}%)`;
        } else {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY: Chưa đủ điều kiện vào lệnh (${mode.betCount} số đánh).`;
        }

        const headRank = d.today?.headRankingV3 || [];
        const tailRank = d.today?.tailRankingV3 || [];
        const exclHSet = new Set(mode.excludedHeads || []);
        const exclTSet = new Set(mode.excludedTails || []);

        const chainRows = (d.comparisonSummary || []).filter(r => r.kind === 'CHAIN');
        const proRows = (d.comparisonSummary || []).filter(r => r.kind !== 'CHAIN');
        const proModesOrder = (d.modesOrder || []).filter(m => m.kind !== 'CHAIN');

        return `
            <section class="bm-card overflow-hidden border-2 border-indigo-200">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-indigo-50/70 via-white to-sky-50/60 border-b border-indigo-100 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-funnel-fill"></i> BỘ LỌC THUẦN ĐẦU / ĐÍT · 4 PHƯƠNG ÁN A / A' / B (≥50s) / C (≤50s) + PRO V3
                            </span>
                            <h2 class="mt-1.5 text-lg sm:text-xl font-black text-slate-900">
                                ${esc(mode.name)} — Kỳ ${fmtIsoVi(d.targetDate)}
                            </h2>
                            <p class="text-xs text-slate-600 mt-0.5">${esc(mode.description)}</p>
                        </div>
                        ${isFixed ? `
                            <div class="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 text-[11px] font-black shrink-0">
                                <span class="px-2 text-slate-500 font-bold">Mức 10M/N:</span>
                                <button type="button" data-scale="1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 1 ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}">10M/ngày</button>
                                <button type="button" data-scale="0.1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 0.1 ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-100'}">1M (1/10x)</button>
                            </div>
                        ` : `
                            <div class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-mono font-bold text-slate-700 shrink-0">
                                <span>Đang chuỗi:</span> ${renderStreakBadge(st20)}
                            </div>
                        `}
                    </div>

                    <!-- GROUPED MODE SELECTOR -->
                    <div class="grid grid-cols-1 lg:grid-cols-12 gap-3">
                        <!-- Group 1: 4 Pure Chain Forms × 4 Variants A/A'/B/C -->
                        <div class="lg:col-span-7 rounded-2xl border ${isChain ? 'border-indigo-300 bg-white shadow-xs' : 'border-slate-200 bg-white/80'} p-3 space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="text-[10px] font-black uppercase tracking-wider text-indigo-800">
                                    <i class="bi bi-layers-fill mr-1"></i>1. Chuỗi Đầu–Đít Thuần (3–6N) × 4 Phương Án (Bỏ ≥ 84s)
                                </span>
                                <span class="text-[10px] font-mono text-slate-400">16 biến thể</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                ${(d.chainBaseSpecs || []).map(sp => {
                                    const activeBase = isChain && curChainBase === sp.baseId;
                                    const vDef = VARIANT_DEFS.find(v => v.code === curVariant) || VARIANT_DEFS[3];
                                    return `<button type="button" data-mode-id="${esc(sp.baseId + vDef.suffix)}" class="bm-pill-btn ${activeBase ? 'is-active' : ''}">${esc(sp.baseName)}</button>`;
                                }).join('')}
                            </div>
                            <div class="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                                <span class="text-[10px] font-bold text-slate-500 mr-1">Phương án:</span>
                                ${VARIANT_DEFS.map(v => {
                                    const targetId = curChainBase + v.suffix;
                                    const activeV = isChain && curVariant === v.code;
                                    const pillExtra = v.code === 'C'
                                        ? (activeV ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100')
                                        : (v.code === 'B'
                                            ? (activeV ? 'bg-sky-700 text-white border-sky-700' : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100')
                                            : (v.code === 'A_INV'
                                                ? (activeV ? 'bg-violet-700 text-white border-violet-700' : 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100')
                                                : (activeV ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200')));
                                    return `<button type="button" title="${esc(v.tip)}" data-mode-id="${esc(targetId)}" class="rounded-lg border px-2.5 py-1 text-[11px] font-black cursor-pointer transition ${pillExtra}">${esc(v.short)}</button>`;
                                }).join('')}
                            </div>
                        </div>

                        <!-- Group 2: 5 Pro V3 Positive-Edge Pure H/T Modes -->
                        <div class="lg:col-span-5 rounded-2xl border ${!isChain ? 'border-emerald-300 bg-white shadow-xs' : 'border-slate-200 bg-white/80'} p-3 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                                    <i class="bi bi-award-fill mr-1"></i>2. Thuần Đ–T Pro V3 (Dương 20Y · 0% Tổng)
                                </span>
                                <span class="text-[10px] font-mono text-slate-400">5 chế độ</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                ${proModesOrder.map(m => {
                                    const active = state.activeMode === m.id;
                                    return `<button type="button" data-mode-id="${esc(m.id)}" class="bm-pill-btn ${active ? 'is-active' : ''}">${esc(m.shortName)}</button>`;
                                }).join('')}
                            </div>
                        </div>
                    </div>

                    <!-- STATUS BANNER -->
                    <div class="rounded-2xl border-2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${mode.played ? 'border-emerald-300 bg-emerald-50/80' : 'border-amber-300 bg-amber-50/90'}">
                        <div class="text-xs space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="font-black text-sm ${mode.played ? 'text-emerald-900' : 'text-amber-900'}">${statusTitle}</span>
                                ${mode.isInvertedToday ? '<span class="inline-flex items-center gap-1 rounded-full bg-violet-700 text-white px-2.5 py-0.5 text-[10px] font-black"><i class="bi bi-arrow-left-right"></i> ĐÃ ĐẢO LOẠI ↔ ĐÁNH</span>' : ''}
                            </div>
                            <div class="text-slate-700 font-mono text-[11px]">
                                ${mode.isInvertedToday
                                    ? `Nhóm Đầu gốc (${mode.excludedHeads.length}): <b class="text-emerald-800">${mode.excludedHeads.length ? mode.excludedHeads.join(', ') : 'Không'}</b> · Nhóm Đít gốc (${mode.excludedTails.length}): <b class="text-emerald-800">${mode.excludedTails.length ? mode.excludedTails.join(', ') : 'Không'}</b> <span class="text-violet-700 font-bold">(đã đổi thành Dàn Đánh ${mode.betCount}s)</span>`
                                    : `Đầu loại (${mode.excludedHeads.length}): <b class="text-blue-800">${mode.excludedHeads.length ? mode.excludedHeads.join(', ') : 'Không'}</b> · Đít loại (${mode.excludedTails.length}): <b class="text-purple-800">${mode.excludedTails.length ? mode.excludedTails.join(', ') : 'Không'}</b>`}
                                ${(mode.excludedExtraNums || []).length ? ` · <span class="text-violet-800 font-bold">Cắt Bayes20: <b>${mode.excludedExtraNums.join(', ')}</b></span>` : ''}
                                ${mode.played ? ` · Vốn: <b>${fmtM(mode.dailyStakeM, false, sc)}</b> · Trúng lãi: <b class="text-emerald-700">${fmtM(mode.profitIfWin84M, true, sc)}</b>` : ''}
                            </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <button type="button" data-copy-set="bet" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-black cursor-pointer">
                                <i class="bi bi-clipboard-check-fill"></i> Copy Dàn Đánh (${mode.betCount}s)
                            </button>
                            ${isFixed ? '<button type="button" data-copy-set="alloc" class="bm-pill-btn text-xs"><i class="bi bi-cash-coin"></i> Copy Kèm Tiền</button>' : ''}
                            <button type="button" data-copy-set="excl" class="bm-pill-btn text-xs"><i class="bi bi-clipboard-x"></i> Copy Loại (${mode.excludedCount}s)</button>
                        </div>
                    </div>
                </div>

                <!-- LIVE PRO V3 HEAD-ONLY & TAIL-ONLY 10-DIGIT RANKING STRIP -->
                <div class="px-5 sm:px-6 pt-5 bg-white grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div class="rounded-2xl border border-blue-200 bg-blue-50/35 p-3.5">
                        <div class="flex items-center justify-between gap-2 mb-2">
                            <div class="text-xs font-black text-blue-950"><i class="bi bi-arrow-up-circle-fill text-blue-600 mr-1"></i>Xếp Hạng 10 ĐẦU Pro V3 (Trái = Ưu tiên LOẠI · Phải = ĐẦU MẠNH GIỮ LẠI)</div>
                            <span class="font-mono text-[10px] font-bold text-blue-700">Biên Đầu: ${conv.hMargin}</span>
                        </div>
                        <div class="grid grid-cols-5 sm:grid-cols-10 gap-1 font-mono text-[10px]">
                            ${headRank.map(h => {
                                const isMarked = exclHSet.has(h.digit);
                                const isEx = mode.isInvertedToday ? !isMarked : isMarked;
                                return `
                                    <div class="rounded-lg border p-1 text-center ${isEx ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-blue-700 text-white border-blue-800 shadow-xs font-black'}">
                                        <div class="text-[11px] font-black">Đ${h.digit}${isEx ? '' : '★'}</div>
                                        <div class="text-[9px] ${isEx ? 'text-slate-500' : 'text-blue-100'}">${h.score > 0 ? '+' : ''}${h.score.toFixed(1)}</div>
                                        <div class="text-[8px] ${isEx ? 'text-slate-400' : 'text-amber-200'}">G${h.gapDays}</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    <div class="rounded-2xl border border-purple-200 bg-purple-50/35 p-3.5">
                        <div class="flex items-center justify-between gap-2 mb-2">
                            <div class="text-xs font-black text-purple-950"><i class="bi bi-fire text-purple-600 mr-1"></i>Xếp Hạng 10 ĐÍT Pro V3 (Trái = ĐÍT NÓNG LOẠI · Phải = ĐÍT MÁT GIỮ LẠI)</div>
                            <span class="font-mono text-[10px] font-bold text-purple-700">Top3 Nóng: ${conv.top3HotT > 0 ? '+' : ''}${conv.top3HotT}%</span>
                        </div>
                        <div class="grid grid-cols-5 sm:grid-cols-10 gap-1 font-mono text-[10px]">
                            ${tailRank.map(t => {
                                const isMarked = exclTSet.has(t.digit);
                                const isEx = mode.isInvertedToday ? !isMarked : isMarked;
                                return `
                                    <div class="rounded-lg border p-1 text-center ${isEx ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-purple-700 text-white border-purple-800 shadow-xs font-black'}">
                                        <div class="text-[11px] font-black">T${t.digit}${isEx ? '' : '★'}</div>
                                        <div class="text-[9px] ${isEx ? 'text-slate-500' : 'text-purple-100'}">${t.score > 0 ? '+' : ''}${t.score.toFixed(1)}</div>
                                        <div class="text-[8px] ${isEx ? 'text-slate-400' : 'text-amber-200'}">B4:${t.burst4}</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>

                <!-- SIDE-BY-SIDE NUMBER SETS -->
                <div class="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white">
                    <div class="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <div class="text-xs font-black text-rose-900"><i class="bi bi-x-octagon-fill text-rose-600 mr-1"></i>Nguyên Dàn Số ĐÃ LOẠI TRỪ (${mode.excludedCount} số)</div>
                            <span class="font-mono text-[11px] font-bold text-rose-700">${mode.isInvertedToday ? 'Phần đảo loại trừ' : `${mode.excludedHeads.length} Đầu · ${mode.excludedTails.length} Đít`}${(mode.excludedExtraNums || []).length ? ` · +${mode.excludedExtraNums.length} Bayes20` : ''}</span>
                        </div>
                        ${renderNumberChips(mode.excludedNumbers, 'bg-white text-rose-700 border-rose-200')}
                    </div>

                    <div class="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-2.5">
                        <div class="flex items-center justify-between flex-wrap gap-1">
                            <div class="text-xs font-black text-emerald-900"><i class="bi bi-check-circle-fill text-emerald-600 mr-1"></i>Nguyên Dàn Số ĐỂ ĐÁNH (${mode.betCount} số · ${mode.played ? `Vốn ${fmtM(mode.dailyStakeM, false, sc)}` : 'Bỏ qua kỳ này'})</div>
                            <span class="font-mono text-[11px] font-bold text-emerald-700">NN ${mode.randomWinRate}% · Hòa vốn 1:84 là ${mode.reqWinRate184 ?? '—'}%</span>
                        </div>
                        ${renderAllocationChips(mode)}
                    </div>
                </div>

                <!-- 10x10 MATRIX + 20Y ANALYTICS -->
                <div class="px-5 sm:px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white">
                    <div class="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
                        <div class="text-xs font-black text-slate-800">
                            <i class="bi bi-grid-3x3-gap-fill text-indigo-600 mr-1"></i>Ma Trận 00 → 99 (${esc(mode.shortName)}): Xanh = Số Đánh (${mode.betCount}s) · Đỏ = Loại Trừ (${mode.excludedCount}s)${(mode.excludedExtraNums || []).length ? ' · Tím = Cắt Bayes20' : ''}
                        </div>
                        ${renderMatrix10x10(mode)}
                    </div>

                    <div class="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                        <div class="text-xs font-black text-slate-800"><i class="bi bi-graph-up-arrow text-emerald-600 mr-1"></i>Kiểm Toán 20 Năm Strict-PIT (1 Ăn 84 · Bỏ ≥ 84s)</div>
                        <div class="grid grid-cols-2 gap-2 font-mono text-[11px]">
                            <div class="rounded-xl bg-white border ${s20.roi84 >= 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'} p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-500 uppercase">Lãi/Lỗ &amp; ROI 1:84 (20Y)</div>
                                <div class="font-black ${s20.profit84M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s20.profit84M, true, sc)} (${fmtPct(s20.roi84, true)})</div>
                                <div class="text-[10px] text-slate-600">z=${s20.zScore >= 0 ? '+' : ''}${s20.zScore} · 2026: <b class="${s26.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s26.roi84, true)}</b></div>
                            </div>
                            <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-400 uppercase">Kỳ Đánh / Bỏ ≥84s</div>
                                <div class="font-black text-indigo-800">${s20.playedDays}k <span class="text-[10px] text-slate-400">/ ${s20.totalDays}k</span></div>
                                <div class="text-[10px] text-slate-600">Bỏ ≥84s: <b class="text-amber-700">${s20.skippedGe84}k</b> · Năm lãi: <b>${s20.profitableYears84}/${s20.totalYears}</b></div>
                            </div>
                            <div class="rounded-xl bg-blue-50/60 border border-blue-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-blue-700 uppercase">ĐẦU riêng đúng / NN</div>
                                <div class="font-black ${(s20.headOnly?.liftPct || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${s20.headOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-400">/ ${s20.headOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-600">Lift ${fmtPct(s20.headOnly?.liftPct || 0, true, 2)} · z=${s20.headOnly?.zScore ?? 0}</div>
                            </div>
                            <div class="rounded-xl bg-purple-50/60 border border-purple-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-purple-700 uppercase">ĐÍT riêng đúng / NN</div>
                                <div class="font-black ${(s20.tailOnly?.liftPct || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${s20.tailOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-400">/ ${s20.tailOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-600">Lift ${fmtPct(s20.tailOnly?.liftPct || 0, true, 2)} · z=${s20.tailOnly?.zScore ?? 0}</div>
                            </div>
                        </div>

                        <div class="rounded-xl border border-slate-200 bg-white p-3">
                            <div class="text-[10px] font-black uppercase text-slate-500 mb-1.5">Mốc Hòa Vốn Toán Học Thuần Đầu–Đít (1 Ăn 84)</div>
                            <table class="w-full text-[10px] font-mono border-collapse">
                                <thead>
                                    <tr class="text-slate-400 border-b border-slate-100">
                                        <th class="py-1 text-left font-sans">Mức loại</th>
                                        <th class="py-1 text-center">Đánh</th>
                                        <th class="py-1 text-right">Cần thắng</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${(d.breakevenTable || []).map(r => `
                                        <tr>
                                            <td class="py-1 font-sans text-slate-700">${esc(r.label)}</td>
                                            <td class="py-1 text-center font-bold text-slate-700">${r.remaining}s</td>
                                            <td class="py-1 text-right font-black text-indigo-700">&ge;${r.reqWinPct}%</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- TABLE 1: 16 CHAIN VARIANTS (4 FORMS × A / A' / B / C) -->
                <div class="border-t border-slate-200 bg-slate-50/40">
                    <div class="px-5 py-3 bg-indigo-50/70 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs font-black text-indigo-950">
                        <span><i class="bi bi-table text-indigo-600 mr-1"></i>So Sánh 16 Biến Thể Chuỗi Đầu–Đít Thuần: A (Gốc) · A' (Đảo) · B (≥50s) · C (≤50s) — 20 Năm Strict PIT · Bỏ ≥ 84s</span>
                        <span class="font-mono text-[10px] text-indigo-700">Nhấn vào bất kỳ dòng nào để xem dàn &amp; nhật ký lũy kế</span>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr class="bg-white border-b border-slate-200 text-slate-500">
                                    <th class="py-2 pl-4 pr-2">Dạng Chuỗi &amp; Phương Án</th>
                                    <th class="py-2 px-2 text-center">Kỳ đánh (Bỏ ≥84s · TB Dàn)</th>
                                    <th class="py-2 px-2 text-center">Đúng vs NN (z)</th>
                                    <th class="py-2 px-2 text-right">20Y Lãi / ROI (1:84)</th>
                                    <th class="py-2 px-2 text-center">Đang Chuỗi</th>
                                    <th class="py-2 px-2 text-center">Thắng Max / Thua Max</th>
                                    <th class="py-2 px-2 text-center">Chuỗi ≥2N (W / L)</th>
                                    <th class="py-2 px-2 text-center">Hệ số bù x (Hòa / Lãi1N)</th>
                                    <th class="py-2 pl-2 pr-4 text-right">2026 (1:84)</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${chainRows.map((row, idx) => {
                                    const a = row.stats20Y || {}, b = row.stats2026 || {}, st = a.streaks || {};
                                    const wGte2 = countRunsGte2(st.winHistogram);
                                    const lGte2 = countRunsGte2(st.lossHistogram);
                                    const kAvg = Math.max(1, Math.min(83, Math.round(Number(a.avgPlayNums) || 40)));
                                    const xBe = kAvg / (PAYOUT_84 - kAvg);
                                    const xWin1 = PAYOUT_84 / (PAYOUT_84 - kAvg);
                                    const isSel = row.id === state.activeMode;
                                    const isGroupStart = idx % 4 === 0 && idx > 0;
                                    const vCls = row.variant === 'C' ? 'bg-emerald-100 text-emerald-800'
                                        : (row.variant === 'B' ? 'bg-sky-100 text-sky-800'
                                            : (row.variant === 'A_INV' ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-700'));
                                    return `
                                        <tr data-mode-id="${esc(row.id)}" class="cursor-pointer transition ${isGroupStart ? 'border-t-2 border-slate-300' : ''} ${isSel ? 'bg-indigo-50/90 font-semibold' : 'hover:bg-slate-50'}">
                                            <td class="py-2 pl-4 pr-2 whitespace-nowrap">
                                                <div class="flex items-center gap-1.5">
                                                    <span class="rounded px-1.5 py-0.5 text-[10px] font-black ${vCls}">${esc(row.variantBadge)}</span>
                                                    <span class="font-black text-slate-900">${isSel ? '▶ ' : ''}${esc(row.baseName)}</span>
                                                </div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                <b>${a.playedDays}k</b> <span class="text-[10px] text-amber-700">(bỏ ${a.skippedGe84})</span> · <span class="text-[10px] text-slate-500">${a.avgPlayNums}s</span>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${a.winRate}% <span class="text-slate-400">/ ${a.expectedWinRate}%</span>
                                                <b class="${a.zScore >= 1.5 ? 'text-emerald-700' : (a.zScore < 0 ? 'text-rose-600' : 'text-slate-600')}">(${a.zScore >= 0 ? '+' : ''}${a.zScore})</b>
                                            </td>
                                            <td class="py-2 px-2 text-right font-mono font-black ${a.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(a.profit84M, true, 1.0)} (${fmtPct(a.roi84, true)})</td>
                                            <td class="py-2 px-2 text-center whitespace-nowrap">${renderStreakBadge(st)}</td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                <b class="text-emerald-700">${st.maxWinStreak ?? a.maxWinStreak}W</b>
                                                <span class="text-slate-300">/</span>
                                                <b class="text-rose-700">${st.maxLossStreak ?? a.maxLossStreak}L</b>
                                                <span class="text-[10px] text-slate-500">(${st.avgWinStreak ?? 0}/${st.avgLossStreak ?? 0})</span>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                <b class="text-emerald-700">${wGte2}</b>
                                                <span class="text-slate-300">/</span>
                                                <b class="text-rose-700">${lGte2}</b>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                <b class="${xBe <= 1.2 ? 'text-emerald-700' : (xBe >= 3 ? 'text-rose-600' : 'text-indigo-700')}">${fmtMultX(xBe)}</b>
                                                <span class="text-slate-300">/</span>
                                                <span class="text-slate-600">${fmtMultX(xWin1)}</span>
                                            </td>
                                            <td class="py-2 pl-2 pr-4 text-right font-mono font-black ${b.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(b.roi84, true)}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- TABLE 2: 5 PRO V3 POSITIVE-EDGE MODES -->
                <div class="border-t border-slate-200 bg-slate-50/40">
                    <div class="px-5 py-3 bg-emerald-50/60 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs font-black text-emerald-950">
                        <span><i class="bi bi-award-fill text-emerald-600 mr-1"></i>Đối Chiếu: 5 Chế Độ Thuần Đầu–Đít Pro V3 (Dương Kỳ Vọng 20 Năm · 0% Tổng · 1 Ăn 84)</span>
                        <a href="/smooth-de-184" class="text-[11px] font-black text-emerald-700 hover:underline">Xem thêm Đề 3 Trục có Tổng (+12.6%) →</a>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr class="bg-white border-b border-slate-200 text-slate-500">
                                    <th class="py-2 pl-4 pr-2">Nhóm &amp; Chế Độ Pro V3</th>
                                    <th class="py-2 px-2 text-center">Kỳ (Dàn TB)</th>
                                    <th class="py-2 px-2 text-center">Đúng vs NN (z)</th>
                                    <th class="py-2 px-2 text-right">20Y Lãi / ROI (1:84)</th>
                                    <th class="py-2 px-2 text-center">Chuỗi Đang Diễn Ra</th>
                                    <th class="py-2 px-2 text-center">Thắng Max / Thua Max</th>
                                    <th class="py-2 pl-2 pr-4 text-right">2026 (1:84)</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${proRows.map(row => {
                                    const a = row.stats20Y || {}, b = row.stats2026 || {}, st = a.streaks || {};
                                    const isSel = row.id === state.activeMode;
                                    const rSc = row.sizing === 'FIXED_BUDGET' ? state.budgetScale : 1.0;
                                    const badgeCls = row.kind === 'PURE_HT_V3' ? 'bg-emerald-100 text-emerald-800' : (row.kind === 'HEAD_ONLY_V3' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800');
                                    return `
                                        <tr data-mode-id="${esc(row.id)}" class="cursor-pointer transition ${isSel ? 'bg-indigo-50/90 font-semibold' : 'hover:bg-slate-50'}">
                                            <td class="py-2 pl-4 pr-2">
                                                <div class="flex items-center gap-1.5">
                                                    <span class="rounded px-1.5 py-0.5 text-[9px] font-black ${badgeCls}">${esc(row.axisGroup)}</span>
                                                    <span class="font-black text-slate-900">${isSel ? '▶ ' : ''}${esc(row.shortName)}</span>
                                                </div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">${a.playedDays}k <span class="text-[10px] text-slate-500">(${a.avgPlayNums}s)</span></td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">${a.winRate}% <span class="text-slate-400">/ ${a.expectedWinRate}%</span> <b class="${a.zScore >= 2 ? 'text-emerald-700' : 'text-slate-600'}">(${a.zScore >= 0 ? '+' : ''}${a.zScore})</b></td>
                                            <td class="py-2 px-2 text-right font-mono font-black ${a.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(a.profit84M, true, rSc)} (${fmtPct(a.roi84, true)})</td>
                                            <td class="py-2 px-2 text-center whitespace-nowrap">${renderStreakBadge(st)}</td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                <b class="text-emerald-700">${st.maxWinStreak ?? a.maxWinStreak}W</b>
                                                <span class="text-slate-300">/</span>
                                                <b class="text-rose-700">${st.maxLossStreak ?? a.maxLossStreak}L</b>
                                                <span class="text-[10px] text-slate-400">· ${a.profitableYears84}/${a.totalYears}N</span>
                                            </td>
                                            <td class="py-2 pl-2 pr-4 text-right font-mono font-black ${b.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(b.roi84, true)}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="px-5 py-3 bg-amber-50/70 border-t border-amber-200 text-[11px] text-amber-950 leading-relaxed">
                    <i class="bi bi-shield-exclamation text-amber-700 mr-1"></i>
                    <strong>Kết Luận Khoa Học Minh Bạch (Strict PIT 20 Năm):</strong> ${esc(d.honestNote)}
                </div>
            </section>
        `;
    }

    function renderStreakAndRecoverySection(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || {};
        const st = s20.streaks || {};
        const audit = st.recoveryAudit || {};
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;

        const buckets = [
            ['1', '1k'], ['2', '2k'], ['3', '3k'], ['4', '4k'], ['5', '5k'], ['6_10', '6–10k'], ['11+', '11+k']
        ];
        const wHist = st.winHistogram || {};
        const lHist = st.lossHistogram || {};
        const maxWVal = Math.max(1, ...buckets.map(([k]) => wHist[k] || 0));
        const maxLVal = Math.max(1, ...buckets.map(([k]) => lHist[k] || 0));

        // Interactive Loss-Streak Recovery computation
        const Lprev = Math.max(0, Number(state.recLossM) || 0);
        const targetPi = Math.max(0, Number(state.recTargetM) || 0);
        const Kt = Math.max(0, Math.min(100, Math.round(Number(state.recK) || 0)));
        const maxSteps = Math.max(1, Math.min(8, Math.round(Number(state.recMaxSteps) || 4)));

        const canRecoverToday = Kt >= 1 && Kt < PAYOUT_84;
        const margin = canRecoverToday ? (PAYOUT_84 - Kt) : 0;
        const blowupFactor = canRecoverToday ? (PAYOUT_84 / margin) : Infinity;
        const needProfit = Lprev + targetPi;
        const unitTodayM = canRecoverToday ? (needProfit > 0 ? needProfit / margin : 1.0) : 0;
        const stakeTodayM = canRecoverToday ? (Kt * unitTodayM) : 0;
        const grossPayoutM = canRecoverToday ? (PAYOUT_84 * unitTodayM) : 0;
        const netAfterPrevM = canRecoverToday ? (grossPayoutM - stakeTodayM - Lprev) : 0;

        // Multi-step ladder projection assuming constant Kt
        const ladder = [];
        if (canRecoverToday) {
            let cumLoss = Lprev;
            for (let step = 1; step <= maxSteps; step++) {
                const effGoal = cumLoss + targetPi;
                const u = effGoal > 0 ? (effGoal / margin) : 1.0;
                const sDay = Kt * u;
                const gross = PAYOUT_84 * u;
                const netWin = gross - sDay - cumLoss;
                const nextCumLoss = cumLoss + sDay;
                ladder.push({ step, startLoss: cumLoss, u, sDay, gross, netWin, nextCumLoss });
                cumLoss = nextCumLoss;
            }
        }

        const wGte2Count = countRunsGte2(wHist);
        const lGte2Count = countRunsGte2(lHist);
        const wGte2Pct = st.totalWinRuns ? ((wGte2Count / st.totalWinRuns) * 100).toFixed(1) : '0.0';
        const lGte2Pct = st.totalLossRuns ? ((lGte2Count / st.totalLossRuns) * 100).toFixed(1) : '0.0';
        const condRows = st.conditionalWinAfterLoss || [];

        return `
            <section class="bm-card overflow-hidden border-2 border-rose-200/90 shadow-sm">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-rose-50/70 via-white to-amber-50/60 border-b border-rose-200">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-rose-700 px-3 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-activity"></i> PHÂN TÍCH CHUỖI THẮNG / THUA &amp; PHƯƠNG PHÁP GỠ CHUỖI THUA (1 ĂN 84)
                            </span>
                            <h2 class="mt-1.5 text-lg sm:text-xl font-black text-slate-900">
                                Thống Kê Chuỗi Thắng–Thua 20 Năm &amp; Bộ Tính Gỡ Hòa Vốn / Dương Tiền — <span class="text-indigo-700">${esc(mode.shortName)}</span>
                            </h2>
                            <p class="text-xs text-slate-600 mt-0.5">
                                Đo chính xác chuỗi thắng/thua liên tiếp (dài nhất, trung bình, phân phối, xác suất thắng sau khi thua L kỳ) và tính mức tiền ngày tiếp theo để gỡ sạch chuỗi thua hiện tại.
                            </p>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                            ${renderStreakBadge(st)}
                            ${st.currentStart ? `<span class="font-mono text-[11px] text-slate-500">từ ${fmtIsoVi(st.currentStart)}</span>` : ''}
                        </div>
                    </div>
                </div>

                <!-- 4 STREAK KPI CARDS -->
                <div class="p-5 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div class="rounded-2xl border-2 p-3.5 ${st.currentType === 'W' ? 'border-emerald-300 bg-emerald-50/40' : 'border-rose-300 bg-rose-50/40'}">
                        <div class="text-[10px] font-black uppercase text-slate-500">Chuỗi Đang Diễn Ra</div>
                        <div class="mt-1 font-mono text-xl font-black ${st.currentType === 'W' ? 'text-emerald-700' : 'text-rose-700'}">
                            ${st.currentType === 'W' ? `THẮNG ${st.currentLen} kỳ` : (st.currentType === 'L' ? `THUA ${st.currentLen} kỳ` : 'Chưa có')}
                        </div>
                        <div class="mt-1 text-[11px] text-slate-600 font-mono">
                            ${st.currentType === 'L'
                                ? `Tổng lỗ chuỗi: <b class="text-rose-700">-${fmtM(st.currentLossRunStakeM, false, sc)}</b>`
                                : `Bắt đầu từ: <b>${fmtIsoVi(st.currentStart)}</b>`}
                        </div>
                    </div>

                    <div class="rounded-2xl border border-emerald-200 bg-emerald-50/25 p-3.5">
                        <div class="text-[10px] font-black uppercase text-emerald-700">Chuỗi Thắng Dài Nhất &amp; Số Chuỗi ≥ 2N</div>
                        <div class="mt-1 font-mono text-xl font-black text-emerald-700">${st.maxWinStreak ?? 0} kỳ liên tiếp</div>
                        <div class="mt-1 text-[10px] text-slate-600 font-mono leading-snug">
                            Chuỗi &ge;2N: <b class="text-emerald-700">${wGte2Count}/${st.totalWinRuns ?? 0}</b> (${wGte2Pct}%) · TB: <b>${st.avgWinStreak ?? 0}k</b><br>
                            Mốc max: ${fmtRangeVi(st.maxWinRange)}
                        </div>
                    </div>

                    <div class="rounded-2xl border border-rose-200 bg-rose-50/25 p-3.5">
                        <div class="text-[10px] font-black uppercase text-rose-700">Chuỗi Thua Dài Nhất &amp; Số Chuỗi ≥ 2N</div>
                        <div class="mt-1 font-mono text-xl font-black text-rose-700">${st.maxLossStreak ?? 0} kỳ liên tiếp</div>
                        <div class="mt-1 text-[10px] text-slate-600 font-mono leading-snug">
                            Chuỗi &ge;2N: <b class="text-rose-700">${lGte2Count}/${st.totalLossRuns ?? 0}</b> (${lGte2Pct}%) · TB: <b>${st.avgLossStreak ?? 0}k</b><br>
                            Mốc max: ${fmtRangeVi(st.maxLossRange)}
                        </div>
                    </div>

                    <div class="rounded-2xl border border-indigo-200 bg-indigo-50/25 p-3.5">
                        <div class="text-[10px] font-black uppercase text-indigo-700">Kiểm Định Gỡ Chuỗi 20Y</div>
                        <div class="mt-1 font-mono text-sm font-black ${audit.cap4Roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">
                            Trần 4 bước: ROI ${fmtPct(audit.cap4Roi84, true)}
                        </div>
                        <div class="mt-1 text-[10px] text-slate-600 font-mono leading-snug">
                            Chốt lãi: <b class="text-emerald-700">${audit.cap4CyclesWon ?? 0}</b> · Cắt lỗ: <b class="text-rose-600">${audit.cap4CyclesStop ?? 0}</b><br>
                            Không trần (${audit.uncapMaxStep ?? 0} bước): <b class="text-amber-800">${fmtM(audit.uncapMaxCycleExpM || 0)}</b>
                        </div>
                    </div>
                </div>

                <!-- STREAK HISTOGRAMS + CONDITIONAL P(WIN | LOSS L) -->
                <div class="px-5 pb-5 bg-white grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div class="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                        <div class="text-xs font-black text-slate-800">
                            <i class="bi bi-bar-chart-fill text-indigo-600 mr-1"></i>Phân Phối Độ Dài Chuỗi Thắng &amp; Chuỗi Thua (2007–2026)
                        </div>
                        <div class="grid grid-cols-2 gap-3 text-[11px] font-mono">
                            <div class="space-y-1.5">
                                <div class="font-sans text-[10px] font-black uppercase text-emerald-700">Chuỗi Thắng (${st.totalWinRuns ?? 0} lần)</div>
                                ${buckets.map(([k, lbl]) => {
                                    const v = wHist[k] || 0;
                                    const wPct = Math.round((v / maxWVal) * 100);
                                    return `
                                        <div class="flex items-center gap-1.5">
                                            <span class="w-10 text-slate-500 text-right">${lbl}</span>
                                            <div class="flex-1 h-4 bg-white rounded border border-slate-200 overflow-hidden">
                                                <div class="h-full bg-emerald-500/80" style="width:${wPct}%"></div>
                                            </div>
                                            <span class="w-9 font-bold text-slate-700 text-right">${v}</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                            <div class="space-y-1.5">
                                <div class="font-sans text-[10px] font-black uppercase text-rose-700">Chuỗi Thua (${st.totalLossRuns ?? 0} lần)</div>
                                ${buckets.map(([k, lbl]) => {
                                    const v = lHist[k] || 0;
                                    const wPct = Math.round((v / maxLVal) * 100);
                                    return `
                                        <div class="flex items-center gap-1.5">
                                            <span class="w-10 text-slate-500 text-right">${lbl}</span>
                                            <div class="flex-1 h-4 bg-white rounded border border-slate-200 overflow-hidden">
                                                <div class="h-full bg-rose-500/80" style="width:${wPct}%"></div>
                                            </div>
                                            <span class="w-9 font-bold text-slate-700 text-right">${v}</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    </div>

                    <div class="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
                        <div class="text-xs font-black text-slate-800">
                            <i class="bi bi-percent text-emerald-600 mr-1"></i>Xác Suất Thắng Kỳ Tiếp Theo Khi Đang Thua L Kỳ Liên Tiếp
                        </div>
                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="w-full text-center border-collapse font-mono text-[11px] bg-white rounded-xl overflow-hidden border border-slate-200">
                                <thead>
                                    <tr class="bg-slate-50 border-b border-slate-200 text-slate-500 font-sans text-[10px]">
                                        <th class="py-1.5 px-2 text-left">Đang thua</th>
                                        <th class="py-1.5 px-2">Số mẫu</th>
                                        <th class="py-1.5 px-2">Thắng thực tế</th>
                                        <th class="py-1.5 px-2">NN lý thuyết</th>
                                        <th class="py-1.5 px-2 text-right">Chênh lệch</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${condRows.length ? condRows.map(c => {
                                        const diff = Number((c.winRate - c.expRate).toFixed(1));
                                        return `
                                            <tr>
                                                <td class="py-1.5 px-2 text-left font-bold text-slate-700">${c.afterL === 0 ? 'Sau khi Thắng (0L)' : (c.afterL >= 7 ? '≥ 7 kỳ thua' : `Thua ${c.afterL} kỳ`)}</td>
                                                <td class="py-1.5 px-2 text-slate-500">${c.samples}</td>
                                                <td class="py-1.5 px-2 font-black text-slate-900">${c.winRate.toFixed(1)}%</td>
                                                <td class="py-1.5 px-2 text-slate-500">${c.expRate.toFixed(1)}%</td>
                                                <td class="py-1.5 px-2 text-right font-black ${diff >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%</td>
                                            </tr>
                                        `;
                                    }).join('') : '<tr><td colspan="5" class="py-3 text-slate-400 italic">Chưa đủ mẫu thống kê</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- INTERACTIVE LOSS-STREAK RECOVERY PLANNER -->
                <div class="p-5 sm:p-6 bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-200">
                                <i class="bi bi-calculator-fill"></i> BỘ TÍNH GỠ CHUỖI THUA HÒA VỐN / DƯƠNG TIỀN (1 ĂN 84)
                            </span>
                            <h3 class="mt-1.5 text-base sm:text-lg font-black text-white">
                                Hệ Số Tăng Tỷ Lệ Đánh <span class="font-mono text-amber-300">x_t = (L_lỗ + π) / (84 − K_t)</span> (Lần Mức Gốc 1M/Số)
                            </h3>
                            <p class="text-[11px] text-slate-300 mt-0.5">
                                Nếu thua liên tiếp tổng <b>L_lỗ</b> và ngày mai dàn có <b>K_t</b> số (K_t &lt; 84), chỉ cần nhân tỷ lệ cược ngày mai lên <b>x_t lần</b> (đánh <b>u_t = x_t × 1M/số</b>, tổng vốn <b>S_t = K_t × x_t</b>): khi trúng thu về <b>84 × x_t</b>, đảm bảo <b>bù sạch 100% vốn các ngày thua trước đó</b> và lãi thêm <b>+π</b>!
                            </p>
                        </div>
                        <button type="button" id="btnHtcRecReset" class="rounded-xl border border-slate-500 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-[11px] font-black text-slate-200 cursor-pointer shrink-0">
                            <i class="bi bi-arrow-counterclockwise mr-1"></i>Lấy dữ liệu thực tế (${esc(mode.shortName)})
                        </button>
                    </div>

                    <!-- Controls -->
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div class="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1">
                            <label class="block text-[10px] font-bold uppercase text-slate-300">Tổng lỗ chuỗi hiện tại L_lỗ (Triệu)</label>
                            <input type="number" step="0.5" min="0" id="htcRecLoss" value="${Lprev}" class="w-full rounded-lg bg-slate-950/80 border border-slate-600 px-2.5 py-1.5 font-mono font-black text-amber-300 text-sm">
                            <div class="text-[10px] text-slate-400">Chuỗi hiện tại của ${esc(mode.shortName)}: <b class="text-white">${st.currentType === 'L' ? `${st.currentLen}L (-${fmtM(st.currentLossRunStakeM, false, sc)})` : '0L (Đang thắng)'}</b></div>
                        </div>

                        <div class="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1.5">
                            <label class="block text-[10px] font-bold uppercase text-slate-300">Mục tiêu lãi khi trúng +π (Triệu)</label>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <input type="number" step="0.5" min="0" id="htcRecTarget" value="${targetPi}" class="w-20 rounded-lg bg-slate-950/80 border border-slate-600 px-2 py-1 font-mono font-black text-emerald-300 text-sm">
                                <div class="flex flex-wrap gap-1">
                                    ${[[0, 'Hòa vốn'], [canRecoverToday ? margin : 20, `Lãi 1N (+${canRecoverToday ? margin : 20}M)`], [2, '+2M'], [5, '+5M'], [10, '+10M']].map(([v, lbl]) => `
                                        <button type="button" data-rec-target="${v}" class="rounded-md px-1.5 py-1 text-[10px] font-black cursor-pointer ${targetPi === v ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'}">${lbl}</button>
                                    `).join('')}
                                </div>
                            </div>
                        </div>

                        <div class="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1">
                            <label class="block text-[10px] font-bold uppercase text-slate-300">Số đánh kỳ tới K_t (Hôm nay: ${mode.betCount}s)</label>
                            <input type="number" step="1" min="1" max="100" id="htcRecK" value="${Kt}" class="w-full rounded-lg bg-slate-950/80 border border-slate-600 px-2.5 py-1.5 font-mono font-black text-sky-300 text-sm">
                            <div class="text-[10px] text-slate-400">Hệ số phình vốn 84/(84−K): <b class="${blowupFactor > 6 ? 'text-rose-400' : (blowupFactor > 3 ? 'text-amber-300' : 'text-emerald-300')}">${Number.isFinite(blowupFactor) ? `${blowupFactor.toFixed(2)}× / bước` : '∞ (BỎ QUA)'}</b></div>
                        </div>

                        <div class="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1.5">
                            <label class="block text-[10px] font-bold uppercase text-slate-300">Giới hạn trần cắt lỗ (Stop-Loss)</label>
                            <div class="flex flex-wrap gap-1.5 pt-1">
                                ${[3, 4, 5, 6].map(n => `
                                    <button type="button" data-rec-steps="${n}" class="rounded-lg px-2.5 py-1.5 font-mono text-xs font-black cursor-pointer ${maxSteps === n ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'}">${n} bước</button>
                                `).join('')}
                            </div>
                            <div class="text-[10px] text-slate-400">Khuyến nghị: tối đa 3–4 bước &amp; chỉ gỡ khi K &le; 65–70</div>
                        </div>
                    </div>

                    <!-- Live Output Card -->
                    ${!canRecoverToday ? `
                        <div class="rounded-2xl border-2 border-rose-400/70 bg-rose-950/70 p-4 text-xs text-rose-100">
                            <strong class="text-sm text-rose-200"><i class="bi bi-slash-circle-fill mr-1"></i>K_t = ${Kt} số (≥ 84 hoặc = 0) — BẮT BUỘC BỎ QUA KỲ NÀY!</strong>
                            <p class="mt-1">Theo tỷ lệ 1 ăn 84, không tồn tại mức tiền nào để hòa vốn hay có lãi khi K &ge; 84. Hãy giữ nguyên số lỗ L_lỗ = <b>${fmtM(Lprev)}</b> và chờ ngày tiếp theo có dàn gọn (ưu tiên K &le; 65).</p>
                        </div>
                    ` : `
                        ${Kt > 70 ? `
                            <div class="rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2.5 text-xs text-amber-100">
                                <i class="bi bi-exclamation-triangle-fill text-amber-300 mr-1"></i>
                                <strong>Cảnh báo hệ số phình vốn cực cao (${blowupFactor.toFixed(2)}× mỗi kỳ thua) vì K_t = ${Kt} &gt; 70:</strong> Chỉ nên dùng công thức gỡ trên ngày có <b>K &le; 65–70</b> (như PA <b>C · ≤50s</b> chỉ phình ~1.47×/bước). Nếu ngày mai K &gt; 70, nên tạm nghỉ gỡ hoặc giữ đều tay 1M!
                            </div>
                        ` : ''}

                        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
                            <div class="rounded-xl bg-emerald-500/20 border border-emerald-400/40 p-3">
                                <div class="font-sans text-[10px] font-bold uppercase text-emerald-200">Tăng Tỷ Lệ Đánh (x_t · Tiền/số)</div>
                                <div class="mt-1 text-lg font-black text-emerald-300">${fmtMultX(unitTodayM)} <span class="text-xs font-bold text-emerald-100">(${fmtM(unitTodayM)}/s)</span></div>
                                <div class="text-[10px] text-emerald-100/80">${needProfit === 0 ? 'Chưa có lỗ (vào gốc 1.00× = 1M/s)' : `(${fmtM(Lprev)} + ${fmtM(targetPi)}) / (84 − ${Kt})`}</div>
                            </div>
                            <div class="rounded-xl bg-sky-500/20 border border-sky-400/40 p-3">
                                <div class="font-sans text-[10px] font-bold uppercase text-sky-200">Tổng Vốn Ngày Mai (S_t)</div>
                                <div class="mt-1 text-lg font-black text-sky-200">${fmtM(stakeTodayM)}</div>
                                <div class="text-[10px] text-sky-100/80">${Kt} số × ${fmtM(unitTodayM)} (${fmtMultX(unitTodayM)} gốc)</div>
                            </div>
                            <div class="rounded-xl bg-white/10 border border-white/20 p-3">
                                <div class="font-sans text-[10px] font-bold uppercase text-slate-300">Nếu TRÚNG ngày mai</div>
                                <div class="mt-1 text-lg font-black text-amber-300">${fmtM(netAfterPrevM, true)}</div>
                                <div class="text-[10px] text-slate-300">Thu ${fmtM(grossPayoutM)} − Vốn ${fmtM(stakeTodayM)} − Lỗ ${fmtM(Lprev)}</div>
                            </div>
                            <div class="rounded-xl bg-rose-500/20 border border-rose-400/40 p-3">
                                <div class="font-sans text-[10px] font-bold uppercase text-rose-200">Nếu TRƯỢT (Lỗ lũy kế mới)</div>
                                <div class="mt-1 text-lg font-black text-rose-300">-${fmtM(Lprev + stakeTodayM)}</div>
                                <div class="text-[10px] text-rose-100/80">Phình vốn: <b>${blowupFactor.toFixed(2)}×</b> mỗi bước thua</div>
                            </div>
                        </div>

                        <!-- Multi-step ladder -->
                        <div class="rounded-xl border border-white/15 bg-slate-950/50 overflow-hidden">
                            <div class="px-4 py-2 bg-white/5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-200">
                                <span>Bảng Mô Phỏng Chuỗi Gỡ ${maxSteps} Bước Liên Tiếp (Giả định K_t = ${Kt}s · Mục tiêu ${targetPi === 0 ? 'Hòa vốn' : `+${fmtM(targetPi)}`})</span>
                                <span class="font-mono text-amber-300">Xác suất trượt cả ${maxSteps} bước (NN): ${(Math.pow(1 - Kt / 100, maxSteps) * 100).toFixed(2)}%</span>
                            </div>
                            <div class="overflow-x-auto custom-scrollbar">
                                <table class="w-full text-right border-collapse font-mono text-[11px]">
                                    <thead>
                                        <tr class="text-slate-400 border-b border-white/10 font-sans text-[10px]">
                                            <th class="py-1.5 pl-4 pr-2 text-left">Bước</th>
                                            <th class="py-1.5 px-2">Lỗ trước bước</th>
                                            <th class="py-1.5 px-2">Tăng đánh (× gốc)</th>
                                            <th class="py-1.5 px-2">Tổng vốn ngày (S_t)</th>
                                            <th class="py-1.5 px-2">Trúng → Lãi ròng</th>
                                            <th class="py-1.5 pl-2 pr-4">Trượt → Tổng lỗ mới</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-white/10">
                                        ${ladder.map(row => `
                                            <tr class="hover:bg-white/5">
                                                <td class="py-1.5 pl-4 pr-2 text-left font-bold text-amber-300">Bước ${row.step}</td>
                                                <td class="py-1.5 px-2 text-slate-300">${fmtM(row.startLoss)}</td>
                                                <td class="py-1.5 px-2 text-emerald-300 font-bold">${fmtMultX(row.u)} <span class="text-[10px] text-slate-400">(${fmtM(row.u)}/s)</span></td>
                                                <td class="py-1.5 px-2 text-sky-300 font-bold">${fmtM(row.sDay)}</td>
                                                <td class="py-1.5 px-2 text-emerald-400 font-black">${fmtM(row.netWin, true)}</td>
                                                <td class="py-1.5 pl-2 pr-4 text-rose-300">-${fmtM(row.nextCumLoss)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    `}

                    <div class="rounded-xl bg-white/5 border border-white/10 p-3 text-[11px] text-slate-300 leading-relaxed">
                        <strong class="text-amber-300"><i class="bi bi-lightbulb-fill mr-1"></i>Nguyên Tắc Thực Chiến &amp; Trung Thực Toán Học:</strong>
                        (1) <b>Bỏ qua K ≥ 84</b> và tránh gấp thếp khi <b>K &gt; 70</b> (vì mỗi bước thua vốn phình &gt; 6×, chỉ cần chuỗi thua 7–8 kỳ ở PA B là vượt hàng trăm tỷ);
                        (2) Ưu tiên <b>Vào trễ (Delayed Entry)</b>: chỉ bật chế độ gỡ sau khi phương pháp đã thua tự nhiên 2–3 kỳ, hoặc dùng dàn gọn <b>C (≤50s)</b> để hệ số phình vốn nhỏ (~1.47×/bước);
                        (3) Bắt buộc đặt <b>Trần Cắt Lỗ 3–4 bước</b>. Về mặt toán học (Định lý Dừng Tùy Chọn), gỡ gấp thếp trên tín hiệu kỳ vọng âm vẫn không biến kỳ vọng âm thành dương vô hạn — muốn dương vốn bền vững nhất, hãy kết hợp quản lý vốn đều tay trên nhóm <b>Thuần Đ–T Pro V3 (+2.8%..+8.5%)</b> hoặc trang <a href="/smooth-de-184" class="text-emerald-300 underline font-bold">/smooth-de-184</a>.
                    </div>
                </div>
            </section>
        `;
    }

    function renderBelowBreakevenSection(d) {
        const byLen = d.today?.liveChainsByLength || [];
        const filteredTiers = state.belowLenFilter === 'ALL' ? byLen : byLen.filter(t => String(t.L) === state.belowLenFilter);

        const renderSideMatrix = (sideObj, breakevenPct, minSamples) => {
            const digits = sideObj.digits || [];
            const shown = state.belowOnlyBelow ? digits.filter(x => !x.meetsBreakeven) : digits;
            return `
                <div class="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div class="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                        <div>
                            <span class="rounded px-1.5 py-0.5 text-[10px] font-black mr-1.5 ${sideObj.side === 'HEAD' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'}">${esc(sideObj.sideLabel.toUpperCase())}</span>
                            <span class="font-mono font-black text-slate-900">${esc(sideObj.prefix)} → ?</span>
                        </div>
                        <span class="font-mono text-[11px] text-slate-500">Tổng: <b>${sideObj.total}</b> lần ${!sideObj.enoughSamples ? `<span class="text-amber-600 font-bold">(&lt;${minSamples})</span>` : ''}</span>
                    </div>
                    ${sideObj.total === 0 ? '<div class="p-3 text-[11px] text-slate-400 italic">Tiền tố chưa từng xuất hiện trong lịch sử.</div>'
                    : (shown.length === 0 ? `<div class="p-3 text-[11px] text-emerald-700 font-semibold">Cả 10 chữ số đều đã đạt &ge; ${breakevenPct}%.</div>` : `
                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="w-full text-center border-collapse font-mono text-[11px]">
                                <thead>
                                    <tr class="bg-slate-50/70 border-b border-slate-100 text-slate-500">
                                        <th class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px]">Chỉ số</th>
                                        ${shown.map(x => `<th class="py-1.5 px-1.5 font-black ${x.meetsBreakeven ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-800'}">${esc(sideObj.sideLabel)} ${x.digit}</th>`).join('')}
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-500">Số lần về</td>${shown.map(x => `<td class="py-1.5 px-1.5 text-slate-700">${x.cont}/${x.total}</td>`).join('')}</tr>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-500">% Xuất hiện</td>${shown.map(x => `<td class="py-1.5 px-1.5 text-slate-600">${x.appearPct.toFixed(1)}%</td>`).join('')}</tr>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] font-bold text-slate-700">% Tỷ lệ gãy</td>${shown.map(x => `<td class="py-1.5 px-1.5 font-black ${x.meetsBreakeven ? 'bg-emerald-100 text-emerald-900' : (x.breakPct >= 93 ? 'bg-amber-50 text-amber-800' : 'text-slate-700')}">${x.breakPct.toFixed(1)}%</td>`).join('')}</tr>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-400">So ${breakevenPct}%</td>${shown.map(x => `<td class="py-1.5 px-1.5 text-[10px] ${x.gapToBreakeven >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-500'}">${x.gapToBreakeven >= 0 ? '+' : ''}${x.gapToBreakeven.toFixed(1)}%</td>`).join('')}</tr>
                                </tbody>
                            </table>
                        </div>
                    `)}
                </div>
            `;
        };

        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <h3 class="text-base font-black text-slate-900 flex items-center gap-2"><i class="bi bi-layers-half text-blue-600"></i>Toàn Bộ Các Chuỗi (3 → 6 Ngày) Có Tỷ Lệ Gãy Thấp Hơn Mốc Hòa Vốn</h3>
                        <p class="text-xs text-slate-500 mt-0.5">Phân bổ lịch sử 0 → 9 cho cả Đầu &amp; Đít theo thứ tự diễn ra.</p>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${[['ALL', 'Tất cả (3–6N)'], ['3', '3 ngày'], ['4', '4 ngày'], ['5', '5 ngày'], ['6', '6 ngày']].map(([id, lbl]) => `
                            <button type="button" data-below-len="${id}" class="bm-pill-btn ${state.belowLenFilter === id ? 'is-active' : ''}">${lbl}</button>
                        `).join('')}
                        <button type="button" id="btnToggleBelowMode" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer ml-1">
                            ${state.belowOnlyBelow ? 'Hiện đủ 10 số (0→9)' : 'Chỉ hiện < mốc hòa vốn'}
                        </button>
                    </div>
                </div>
                <div class="p-5 space-y-5 bg-slate-50/30">
                    ${filteredTiers.map(tier => `
                        <div class="space-y-2.5">
                            <div class="flex items-center justify-between flex-wrap gap-2">
                                <div class="text-xs font-black text-slate-800 uppercase"><span class="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-800 text-white font-mono text-[10px] mr-1">${tier.L}N</span>${esc(tier.label)}</div>
                                <span class="text-[11px] font-mono text-slate-500">Mốc 1:84: <b class="text-emerald-700">&ge; ${tier.breakevenPct}%</b> · Mẫu &ge; ${tier.minSamples}</span>
                            </div>
                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                ${renderSideMatrix(tier.head, tier.breakevenPct, tier.minSamples)}
                                ${renderSideMatrix(tier.tail, tier.breakevenPct, tier.minSamples)}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </section>
        `;
    }

    function renderLedgerSection(d) {
        const modeMeta = getModeMeta(state.activeMode) || d.modesOrder?.[0];
        const isFixed = modeMeta?.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;
        const { items, cumMap, summary } = computeFilteredLedger();
        const visibleItems = state.showAllRows ? items : items.slice(0, 45);
        const totalSkipped = summary.skippedGe84 + summary.skippedZero + summary.skippedGate;

        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 bg-slate-50/80 border-b border-slate-200 space-y-3.5">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <h3 class="text-base font-black text-slate-900 flex items-center gap-2"><i class="bi bi-journal-check text-emerald-600"></i>Nhật Ký Đối Soát Strict-PIT Hàng Ngày — ${esc(modeMeta?.shortName || '')}</h3>
                            <p class="text-xs text-slate-500 mt-0.5">100% Strict PIT (T &le; D − 1) · Chuyên biệt 1 ăn 84 · Tự động bỏ qua ngày đánh ≥ 84 số · Nhấn từng ngày để xem nguyên dàn số loại trừ &amp; dàn đánh.</p>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            ${[['30d', '30 ngày'], ['2026', 'Năm 2026'], ['2025_2026', '2025–2026'], ['all', '3 Năm (2024–2026)']].map(([k, lbl]) => `
                                <button type="button" data-led-preset="${k}" class="bm-pill-btn ${state.ledgerPreset === k ? 'is-active' : ''}">${lbl}</button>
                            `).join('')}
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div class="flex flex-wrap items-center gap-2">
                            <label class="font-bold text-slate-600">Từ:</label>
                            <input type="date" id="htcFromDate" value="${esc(state.fromDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono font-bold text-slate-800">
                            <label class="font-bold text-slate-600">Đến:</label>
                            <input type="date" id="htcToDate" value="${esc(state.toDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono font-bold text-slate-800">
                            <span class="text-slate-300 mx-1">|</span>
                            ${[['ALL', 'Tất cả'], ['PLAYED', 'Chỉ ngày đánh'], ['SKIPPED', 'Ngày bỏ qua (≥84s / nghỉ)']].map(([id, lbl]) => `
                                <button type="button" data-play-filter="${id}" class="bm-pill-btn ${state.ledgerPlayFilter === id ? 'is-active' : ''}">${lbl}</button>
                            `).join('')}
                        </div>
                        <button type="button" id="btnHtcExpandAll" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 font-bold text-slate-700 cursor-pointer">
                            <i class="bi ${state.expandAll ? 'bi-chevron-bar-up' : 'bi-list-ul'}"></i> ${state.expandAll ? 'Thu gọn chi tiết' : 'Mở tất cả dàn số'}
                        </button>
                    </div>

                    <!-- 6 KPI CARDS -->
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Đánh / Tổng kỳ</div>
                            <div class="font-mono text-sm font-black text-slate-900">${summary.played}/${summary.totalDays}k</div>
                            <div class="text-[10px] text-amber-700">Bỏ qua: ${totalSkipped}k ${summary.skippedGe84 ? `(≥84s: ${summary.skippedGe84})` : ''}</div>
                        </div>
                        <div class="rounded-xl border border-indigo-200 bg-indigo-50/30 p-2.5">
                            <div class="flex items-center justify-between text-[10px] font-bold uppercase text-indigo-700">
                                <span>Loại đúng vs NN</span>
                                <button type="button" id="btnToggleMetricGuide" title="Xem giải thích chi tiết" class="text-indigo-600 hover:text-indigo-900 cursor-pointer"><i class="bi bi-question-circle-fill"></i></button>
                            </div>
                            <div class="font-mono text-sm font-black ${summary.liftPct >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${summary.winRate}% <span class="text-[10px] text-slate-400">/ ${summary.expWinRate}%</span></div>
                            <div class="text-[10px] font-mono text-slate-600">Đ:${summary.headRate}% · T:${summary.tailRate}%</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">TB Loại / Đánh</div>
                            <div class="font-mono text-sm font-black text-slate-800">${summary.avgExcl}s / ${summary.avgK}s</div>
                            <div class="text-[10px] font-mono text-slate-500">Vốn: ${fmtM(summary.stakeSum, false, sc)}</div>
                        </div>
                        <div class="rounded-xl border ${summary.prof84 >= 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'} p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-500">Lũy kế (1:84)</div>
                            <div class="font-mono text-sm font-black ${summary.prof84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(summary.prof84, true, sc)}</div>
                            <div class="text-[10px] font-mono font-bold ${summary.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">ROI ${fmtPct(summary.roi84, true)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">MaxDD (1:84)</div>
                            <div class="font-mono text-sm font-black text-indigo-700">-${fmtM(summary.maxDD84, false, sc)}</div>
                            <div class="text-[10px] font-mono text-slate-500">W/L: ${summary.wins}/${summary.losses} · z=${summary.zScore >= 0 ? '+' : ''}${summary.zScore}</div>
                        </div>
                        <div class="rounded-xl border border-rose-200 bg-rose-50/40 p-2.5">
                            <div class="text-[10px] font-bold uppercase text-rose-700">Chuỗi Thắng / Thua</div>
                            <div class="font-mono text-sm font-black">
                                <span class="text-emerald-700">Max ${summary.maxWinStreak}W</span>
                                <span class="text-slate-300">/</span>
                                <span class="text-rose-700">${summary.maxLossStreak}L</span>
                            </div>
                            <div class="text-[10px] font-mono text-slate-600">
                                Đang: <b class="${summary.curType === 'W' ? 'text-emerald-700' : 'text-rose-700'}">${summary.curType === 'W' ? `▲${summary.curLen}W` : (summary.curType === 'L' ? `▼${summary.curLen}L` : '—')}</b> (TB ${summary.avgWinStreak}/${summary.avgLossStreak})
                            </div>
                        </div>
                    </div>

                    <!-- CRYSTAL-CLEAR EXPLANATION PANEL FOR "LOẠI ĐÚNG VS NN" -->
                    ${state.showMetricGuide ? `
                        <div class="rounded-2xl border border-indigo-200 bg-white p-3.5 text-[11px] text-slate-700 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <div class="font-black text-indigo-900">
                                    <i class="bi bi-info-circle-fill text-indigo-600 mr-1"></i>Giải Thích Chi Tiết Ô "Loại đúng vs NN" (<span class="font-mono">${summary.winRate}% / ${summary.expWinRate}% · Đ:${summary.headRate}% · T:${summary.tailRate}%</span>)
                                </div>
                                <button type="button" id="btnCloseMetricGuide" class="text-[10px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer">Ẩn ✕</button>
                            </div>
                            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 leading-relaxed">
                                <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                                    <div class="font-black text-slate-900 mb-0.5">1. Tỷ lệ đầu (<span class="font-mono text-indigo-700">${summary.winRate}%</span>) — Thực tế</div>
                                    Tỷ lệ % số ngày giải ĐB rơi đúng vào <b>Dàn Đánh</b> (không bị dính vào Dàn Loại): <span class="font-mono font-bold">${summary.wins}/${summary.played}</span> kỳ.
                                </div>
                                <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                                    <div class="font-black text-slate-900 mb-0.5">2. Tỷ lệ sau (<span class="font-mono text-slate-600">/ ${summary.expWinRate}%</span>) — Ngẫu nhiên (NN)</div>
                                    Tỷ lệ trúng lý thuyết nếu <b>chọn bừa</b> đúng bằng kích cỡ dàn đánh TB (<b>${summary.avgK} số/100</b>). Thực tế &gt; NN (chữ xanh) = tốt hơn chọn bừa; Thực tế &lt; NN (chữ đỏ) = kém hơn ngẫu nhiên.
                                </div>
                                <div class="rounded-xl bg-blue-50/50 border border-blue-200 p-2.5">
                                    <div class="font-black text-blue-900 mb-0.5">3. <span class="font-mono">Đ:${summary.headRate}%</span> — Trục ĐẦU riêng</div>
                                    % số ngày chữ số <b>Đầu</b> của ĐB đi đúng chiều dự đoán (thoát Đầu loại với PA gốc, hoặc rơi vào Đầu đánh với PA đảo). Mốc NN trục Đầu là <b class="font-mono">${summary.headExpRate}%</b>.
                                </div>
                                <div class="rounded-xl bg-purple-50/50 border border-purple-200 p-2.5">
                                    <div class="font-black text-purple-900 mb-0.5">4. <span class="font-mono">T:${summary.tailRate}%</span> — Trục ĐÍT riêng</div>
                                    % số ngày chữ số <b>Đít</b> của ĐB đi đúng chiều dự đoán (thoát Đít loại / rơi vào Đít đánh). Mốc NN trục Đít là <b class="font-mono">${summary.tailExpRate}%</b>. Khi gộp cả 2 trục, tỷ lệ đúng chung gần bằng tích <b>Đ × T</b>.
                                </div>
                            </div>
                        </div>
                    ` : ''}
                </div>

                <!-- FULL-HEIGHT TABLE (NO INNER VERTICAL SCROLL BOX) -->
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-white border-b border-slate-200 text-slate-500">
                                <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                <th class="py-2.5 px-2 text-center">ĐB</th>
                                <th class="py-2.5 px-2">Đầu / Đít kích hoạt (PIT)</th>
                                <th class="py-2.5 px-2 text-center">Loại / Đánh</th>
                                <th class="py-2.5 px-2 text-center">Kết quả</th>
                                <th class="py-2.5 px-2 text-right">Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ (1:84)</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy kế</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${visibleItems.map(({ row, m }) => {
                                const isOpen = state.expandAll || state.expandedDates.has(row.date);
                                const cumVal = cumMap.get(row.date) ?? 0;
                                let badge = '';
                                if (!m.played) {
                                    if (m.skipReason === 'GE_84') badge = `<span class="rounded bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">BỎ QUA (${m.k}s ≥ 84: không lãi)</span>`;
                                    else if (m.skipReason === 'ZERO_BET' || m.skipReason === 'FULL_EXCL') badge = '<span class="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">BỎ QUA (0 số đánh)</span>';
                                    else if (m.skipReason === 'LOW_CONVICTION_50') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ (Biên ${row.htm ?? '—'} &lt; T50 ${row.ht50 ?? '—'})</span>`;
                                    else if (m.skipReason === 'LOW_CONVICTION_25') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ (Biên ${row.htm ?? '—'} &lt; T25 ${row.ht25 ?? '—'})</span>`;
                                    else if (m.skipReason === 'LOW_HEAD_MARGIN_25') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ (BiênĐ ${row.hm ?? '—'} &lt; T25 ${row.h25 ?? '—'})</span>`;
                                    else badge = `<span class="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">BỎ QUA (${m.k}s)</span>`;
                                } else if (m.w) {
                                    badge = '<span class="rounded bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">✓ TRÚNG ★</span>';
                                } else {
                                    badge = '<span class="rounded bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-black text-rose-700">✕ TRƯỢT</span>';
                                }

                                let detailHtml = '';
                                if (isOpen) {
                                    const { excluded, bet } = expandForModeEntry(m);
                                    const chList = (row.ch || []).slice(0, 14);
                                    detailHtml = `
                                        <tr class="bg-slate-50/95 border-b border-slate-200">
                                            <td colspan="8" class="px-4 py-3 space-y-2.5">
                                                ${chList.length ? `
                                                    <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                                                        <span class="font-bold text-slate-500">Chuỗi đạt mốc hòa vốn ngày ${fmtIsoVi(row.date)}:</span>
                                                        ${chList.map(c => `<span class="rounded border px-1.5 py-0.5 font-mono font-bold ${c[1] === 0 ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-purple-50 border-purple-200 text-purple-800'}">${c[0]}N ${c[1] === 0 ? 'Đầu' : 'Đít'} ${c[2]} (${c[3]}/${c[4]})</span>`).join('')}
                                                        ${m.isInverted ? '<span class="rounded bg-violet-100 border border-violet-300 px-1.5 py-0.5 font-bold text-violet-800">🔄 Đã đảo loại ↔ đánh</span>' : ''}
                                                    </div>
                                                ` : ''}
                                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                                    <div class="rounded-xl border border-emerald-200 bg-white p-3">
                                                        <div class="text-[11px] font-black text-emerald-800 mb-1.5">Dàn Số Đánh (${bet.length} số)</div>
                                                        ${renderNumberChips(bet, 'bg-emerald-50 text-emerald-900 border-emerald-300', row.sp, 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-amber-300')}
                                                    </div>
                                                    <div class="rounded-xl border border-rose-200 bg-white p-3">
                                                        <div class="text-[11px] font-black text-rose-800 mb-1.5">Dàn Số Loại Trừ (${excluded.length} số${m.b?.length ? ` · Bayes20 cắt ${m.b.join(',')}` : ''})</div>
                                                        ${renderNumberChips(excluded, 'bg-rose-50 text-rose-700 border-rose-200', row.sp, 'bg-rose-600 text-white border-rose-700 ring-2 ring-amber-300')}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    `;
                                }

                                return `
                                    <tr data-row-date="${esc(row.date)}" class="cursor-pointer transition ${!m.played ? 'bg-slate-50/70 text-slate-500' : (m.w ? 'bg-emerald-50/40 hover:bg-emerald-50/75' : 'hover:bg-slate-50')}">
                                        <td class="py-2 pl-4 pr-2 font-mono font-bold text-slate-800 whitespace-nowrap"><i class="bi ${isOpen ? 'bi-chevron-down text-emerald-600' : 'bi-chevron-right text-slate-400'} mr-1 text-[10px]"></i>${fmtIsoVi(row.date)}</td>
                                        <td class="py-2 px-2 text-center font-mono"><span class="rounded-md bg-slate-900 text-amber-300 px-2 py-0.5 font-black">${esc(row.sp)}</span></td>
                                        <td class="py-2 px-2 font-mono text-[11px]">
                                            <span class="text-blue-700 font-bold">Đ:${(m.h || []).length ? m.h.join('') : '—'}</span>
                                            <span class="mx-1 text-slate-300">·</span>
                                            <span class="text-purple-700 font-bold">T:${(m.t || []).length ? m.t.join('') : '—'}</span>
                                            ${m.isInverted ? '<span class="ml-1 rounded bg-violet-100 text-violet-800 px-1 py-0.2 text-[9px] font-black">ĐẢO</span>' : ''}
                                            ${m.b?.length ? `<span class="ml-1 text-violet-700 font-bold">+B20(${m.b.length})</span>` : ''}
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono whitespace-nowrap">${m.e}s / <b>${m.k}s</b></td>
                                        <td class="py-2 px-2 text-center whitespace-nowrap">${badge}</td>
                                        <td class="py-2 px-2 text-right font-mono text-slate-700">${m.played ? fmtM(m.s, false, sc) : '—'}</td>
                                        <td class="py-2 px-2 text-right font-mono font-black ${!m.played ? 'text-slate-400' : (m.p84 >= 0 ? 'text-emerald-700' : 'text-rose-600')}">${m.played ? fmtM(m.p84, true, sc) : '—'}</td>
                                        <td class="py-2 pl-2 pr-4 text-right font-mono font-bold ${cumVal >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(cumVal, true, sc)}</td>
                                    </tr>
                                    ${detailHtml}
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                ${items.length > 45 ? `
                    <div class="p-4 text-center border-t border-slate-200 bg-slate-50">
                        <button type="button" id="btnHtcShowAll" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 cursor-pointer">
                            ${state.showAllRows ? 'Thu gọn về 45 kỳ gần nhất' : `Xem toàn bộ ${items.length} kỳ trong khoảng lọc`}
                        </button>
                    </div>
                ` : ''}
            </section>
        `;
    }

    function render(preserveScroll = false) {
        const root = document.getElementById('headTailChainsRoot');
        if (!root || !state.data) return;
        const savedY = preserveScroll ? window.scrollY : null;
        root.innerHTML = [
            renderHero(state.data),
            renderPrioritySection(state.data),
            renderActiveModeAndSets(state.data),
            renderStreakAndRecoverySection(state.data),
            renderBelowBreakevenSection(state.data),
            renderLedgerSection(state.data)
        ].join('');
        bindEvents();
        if (savedY !== null) window.scrollTo(0, savedY);
    }

    function copyText(text, label) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => showToast(label));
        } else showToast(label);
    }

    function bindEvents() {
        const root = document.getElementById('headTailChainsRoot');
        if (!root) return;

        root.querySelectorAll('[data-mode-id]').forEach(el => {
            el.addEventListener('click', () => {
                const m = el.getAttribute('data-mode-id');
                if (m && m !== state.activeMode) {
                    state.activeMode = m;
                    state.recUserEditedLoss = false;
                    state.recUserEditedK = false;
                    syncRecoveryDefaultsFromMode(true);
                    render(true);
                }
            });
        });

        root.querySelectorAll('[data-scale]').forEach(el => {
            el.addEventListener('click', () => {
                const sc = parseFloat(el.getAttribute('data-scale')) || 1.0;
                if (sc !== state.budgetScale) { state.budgetScale = sc; render(true); }
            });
        });

        // Recovery planner events
        const recLossInp = document.getElementById('htcRecLoss');
        if (recLossInp) recLossInp.addEventListener('change', () => {
            state.recLossM = Math.max(0, parseFloat(recLossInp.value) || 0);
            state.recUserEditedLoss = true;
            render(true);
        });
        const recTargetInp = document.getElementById('htcRecTarget');
        if (recTargetInp) recTargetInp.addEventListener('change', () => {
            state.recTargetM = Math.max(0, parseFloat(recTargetInp.value) || 0);
            render(true);
        });
        const recKInp = document.getElementById('htcRecK');
        if (recKInp) recKInp.addEventListener('change', () => {
            state.recK = Math.max(1, Math.min(100, parseInt(recKInp.value, 10) || 1));
            state.recUserEditedK = true;
            render(true);
        });
        root.querySelectorAll('[data-rec-target]').forEach(el => {
            el.addEventListener('click', () => {
                state.recTargetM = Math.max(0, parseFloat(el.getAttribute('data-rec-target')) || 0);
                render(true);
            });
        });
        root.querySelectorAll('[data-rec-steps]').forEach(el => {
            el.addEventListener('click', () => {
                state.recMaxSteps = Math.max(1, Math.min(8, parseInt(el.getAttribute('data-rec-steps'), 10) || 4));
                render(true);
            });
        });
        const recResetBtn = document.getElementById('btnHtcRecReset');
        if (recResetBtn) recResetBtn.addEventListener('click', () => {
            state.recUserEditedLoss = false;
            state.recUserEditedK = false;
            syncRecoveryDefaultsFromMode(true);
            render(true);
        });

        // Metric guide toggle
        const toggleGuideBtn = document.getElementById('btnToggleMetricGuide');
        if (toggleGuideBtn) toggleGuideBtn.addEventListener('click', () => { state.showMetricGuide = !state.showMetricGuide; render(true); });
        const closeGuideBtn = document.getElementById('btnCloseMetricGuide');
        if (closeGuideBtn) closeGuideBtn.addEventListener('click', () => { state.showMetricGuide = false; render(true); });

        root.querySelectorAll('[data-below-len]').forEach(el => {
            el.addEventListener('click', () => {
                state.belowLenFilter = el.getAttribute('data-below-len') || 'ALL';
                render(true);
            });
        });

        const toggleBelowBtn = document.getElementById('btnToggleBelowMode');
        if (toggleBelowBtn) toggleBelowBtn.addEventListener('click', () => { state.belowOnlyBelow = !state.belowOnlyBelow; render(true); });

        root.querySelectorAll('[data-led-preset]').forEach(el => {
            el.addEventListener('click', () => { applyPreset(el.getAttribute('data-led-preset')); state.showAllRows = false; render(true); });
        });

        root.querySelectorAll('[data-play-filter]').forEach(el => {
            el.addEventListener('click', () => { state.ledgerPlayFilter = el.getAttribute('data-play-filter') || 'ALL'; render(true); });
        });

        root.querySelectorAll('[data-row-date]').forEach(el => {
            el.addEventListener('click', () => {
                const dt = el.getAttribute('data-row-date');
                if (!dt) return;
                if (state.expandedDates.has(dt)) state.expandedDates.delete(dt);
                else state.expandedDates.add(dt);
                render(true);
            });
        });

        const expBtn = document.getElementById('btnHtcExpandAll');
        if (expBtn) expBtn.addEventListener('click', () => { state.expandAll = !state.expandAll; render(true); });

        const showAllBtn = document.getElementById('btnHtcShowAll');
        if (showAllBtn) showAllBtn.addEventListener('click', () => { state.showAllRows = !state.showAllRows; render(true); });

        const fromInp = document.getElementById('htcFromDate');
        const toInp = document.getElementById('htcToDate');
        if (fromInp) fromInp.addEventListener('change', () => { state.ledgerPreset = 'custom'; state.fromDate = fromInp.value; render(true); });
        if (toInp) toInp.addEventListener('change', () => { state.ledgerPreset = 'custom'; state.toDate = toInp.value; render(true); });

        const mode = state.data?.today?.modes?.[state.activeMode];
        const sc = mode?.sizing === 'FIXED_BUDGET' ? state.budgetScale : 1.0;
        root.querySelectorAll('[data-copy-set]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!mode) return;
                const kind = btn.getAttribute('data-copy-set');
                if (kind === 'bet') copyText((mode.betNumbers || []).join(', '), `Đã sao chép ${mode.betNumbers.length} số đánh!`);
                else if (kind === 'excl') copyText((mode.excludedNumbers || []).join(', '), `Đã sao chép ${mode.excludedNumbers.length} số loại trừ!`);
                else if (kind === 'alloc') {
                    const txt = (mode.allocations || []).map(a => `${a.num} x ${fmtM(a.stakeM, false, sc)}`).join(' | ');
                    copyText(txt, 'Đã sao chép dàn số kèm tiền!');
                }
            });
        });
    }

    async function init() {
        const root = document.getElementById('headTailChainsRoot');
        try {
            const resp = await fetch('/api/head-tail-chains');
            const json = await resp.json();
            if (!json || !json.success) throw new Error(json?.error || 'Không tải được dữ liệu chuỗi Đầu/Đít.');
            state.data = json;
            state.activeMode = json.defaultModeId || 'all_3456_c';
            applyPreset('2026');
            syncRecoveryDefaultsFromMode(true);
            render(false);
        } catch (err) {
            if (root) {
                root.innerHTML = `<div class="bm-card p-8 text-center text-rose-700 font-bold text-sm"><i class="bi bi-exclamation-triangle-fill mr-1"></i>${esc(err.message)}</div>`;
            }
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
