/**
 * PURE HEAD / TAIL EXCLUSION PRO V3 & ORDERED CHAIN UI (/head-tail-chains)
 * ------------------------------------------------------------------------
 * Đã tách riêng nghiên cứu 3 Trục có Tổng sang /smooth-de-184.
 * Trang này tập trung 100% vào ĐẦU và ĐÍT (0% Tổng · chỉ tính tỷ lệ 1 ăn 84):
 *   1. Hero + Chuỗi 7 kỳ gần nhất độ tương phản cao (Đầu · Đít) + Nút chuyển sang /smooth-de-184
 *   2. Ưu Tiên Chuỗi Đầu / Đít Đang Diễn Ra (3 → 6 ngày) Đạt Mốc Hòa Vốn 1:84
 *   3. Bộ Lọc Loại Trừ Thuần Đầu / Đít Pro V3 (9 Chế Độ: Thuần Đ–T · Chỉ Đầu · Chỉ Đít · Chuỗi 3–6N),
 *      Bảng Xếp Hạng Riêng 10 Đầu & 10 Đít Pro V3, Nguyên Dàn Loại & Dàn Đánh, Ma trận 10×10 & So Sánh 20 Năm
 *   4. Toàn Bộ Chuỗi Có Tỷ Lệ Gãy Thấp Hơn Mốc Hòa Vốn (đủ 0 → 9 cho L = 3, 4, 5, 6)
 *   5. Nhật Ký Đối Soát Hàng Ngày Strict-PIT (2024–2026, không thanh cuộn trong, giữ nguyên scrollY)
 */
(function () {
    'use strict';

    const state = {
        data: null,
        activeMode: 'ht_v3_88b_50_fb',
        budgetScale: 1.0,      // 1.0 = 10M/ngày | 0.1 = 1M/ngày (1/10x) cho chế độ FIXED_BUDGET
        belowLenFilter: 'ALL', // 'ALL' | '3' | '4' | '5' | '6'
        belowOnlyBelow: true,
        ledgerPreset: '2026',  // '30d' | '2026' | '2025_2026' | 'all' | 'custom'
        fromDate: '',
        toDate: '',
        ledgerPlayFilter: 'ALL', // 'ALL' | 'PLAYED' | 'SKIPPED'
        expandAll: false,
        expandedDates: new Set(),
        showAllRows: false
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

    function fmtM(m, signed = false, scale = 1.0) {
        const v = (Number(m) || 0) * scale;
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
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

    function expandFromHT(heads, tails, extraNums = []) {
        const hSet = new Set(heads || []);
        const tSet = new Set(tails || []);
        const bSet = new Set((extraNums || []).map(x => pad2(x)));
        const excluded = [], bet = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), t = n % 10, str = pad2(n);
            if (hSet.has(h) || tSet.has(t) || bSet.has(str)) excluded.push(str);
            else bet.push(str);
        }
        return { excluded, bet };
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
        const modeId = state.activeMode;
        const from = state.fromDate || '2024-01-01';
        const to = state.toDate || '2099-12-31';

        const filteredDesc = all.filter(r => {
            if (r.date < from || r.date > to) return false;
            const m = r.m?.[modeId];
            if (!m) return false;
            if (state.ledgerPlayFilter === 'PLAYED' && !m.played) return false;
            if (state.ledgerPlayFilter === 'SKIPPED' && m.played) return false;
            return true;
        });

        const asc = [...filteredDesc].reverse();
        let played = 0, skippedLow = 0, skippedFull = 0, skippedGate = 0, wins = 0, losses = 0;
        let stakeSum = 0, pay84Sum = 0, exclSum = 0, kSum = 0, expWinSum = 0, expVarSum = 0;
        let hAct = 0, hPass = 0, hExp = 0, tAct = 0, tPass = 0, tExp = 0;
        let cum84 = 0, peak84 = 0, maxDD84 = 0;
        let curW = 0, maxW = 0, curL = 0, maxL = 0;
        const cumMap = new Map();

        for (const r of asc) {
            const m = r.m?.[modeId];
            if (m) {
                const eH = (m.h || []).length, eT = (m.t || []).length;
                if (eH > 0 && eH < 10) { hAct++; hExp += (10 - eH) / 10; if (m.hw !== false) hPass++; }
                if (eT > 0 && eT < 10) { tAct++; tExp += (10 - eT) / 10; if (m.tw !== false) tPass++; }
            }
            if (m && m.played) {
                played++; stakeSum += m.s; exclSum += m.e; kSum += m.k;
                const exp = m.k / 100;
                expWinSum += exp; expVarSum += exp * (1 - exp);
                if (m.w) {
                    wins++; pay84Sum += m.s + m.p84;
                    curW++; curL = 0; if (curW > maxW) maxW = curW;
                } else {
                    losses++; curL++; curW = 0; if (curL > maxL) maxL = curL;
                }
                cum84 += m.p84;
                if (cum84 > peak84) peak84 = cum84;
                else if (peak84 - cum84 > maxDD84) maxDD84 = peak84 - cum84;
            } else if (m) {
                if (m.skipReason === 'FULL_EXCL') skippedFull++;
                else if (m.skipReason === 'LOW_EXCL') skippedLow++;
                else skippedGate++;
            }
            cumMap.set(r.date, Number(cum84.toFixed(1)));
        }

        const winRate = played ? (wins / played) * 100 : 0;
        const expWinRate = played ? (expWinSum / played) * 100 : 0;
        const zScore = expVarSum > 0 ? (wins - expWinSum) / Math.sqrt(expVarSum) : 0;
        const prof84 = pay84Sum - stakeSum;
        const roi84 = stakeSum > 0 ? (prof84 / stakeSum) * 100 : 0;

        return {
            rows: filteredDesc,
            cumMap,
            summary: {
                totalDays: filteredDesc.length,
                played, skippedLow, skippedFull, skippedGate, wins, losses,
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
                maxWinStreak: maxW, maxLossStreak: maxL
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

    function renderMatrix10x10(exclHeads, exclTails, exclExtra = []) {
        const hSet = new Set(exclHeads || []);
        const tSet = new Set(exclTails || []);
        const bSet = new Set((exclExtra || []).map(x => pad2(x)));
        return `
            <div class="overflow-x-auto custom-scrollbar">
                <table class="w-full text-center border-collapse font-mono text-[11px]">
                    <thead>
                        <tr>
                            <th class="p-1 text-[10px] font-sans text-slate-400">Đầu\\Đít</th>
                            ${Array.from({ length: 10 }, (_, t) => `<th class="p-1 ${tSet.has(t) ? 'bg-rose-100 text-rose-700 rounded-t-md font-black' : 'text-slate-500'}">Đít ${t}${tSet.has(t) ? ' ✕' : ''}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${Array.from({ length: 10 }, (_, h) => `
                            <tr>
                                <th class="p-1 text-left whitespace-nowrap ${hSet.has(h) ? 'bg-rose-100 text-rose-700 rounded-l-md font-black' : 'text-slate-600'}">Đầu ${h}${hSet.has(h) ? ' ✕' : ''}</th>
                                ${Array.from({ length: 10 }, (_, t) => {
                                    const num = `${h}${t}`;
                                    const exHT = hSet.has(h) || tSet.has(t);
                                    const exB = !exHT && bSet.has(num);
                                    let cls = 'bg-emerald-50 text-emerald-900 border-emerald-300 font-black';
                                    let tip = '';
                                    if (exHT) cls = 'bg-rose-50 text-rose-400 border-rose-200 line-through';
                                    else if (exB) { cls = 'bg-violet-50 text-violet-700 border-violet-300 line-through font-bold'; tip = ' title="Cắt riêng bởi Top 20 Bayes v2"'; }
                                    return `<td class="p-0.5"><span${tip} class="inline-flex w-full items-center justify-center rounded py-1 border ${cls}">${num}</span></td>`;
                                }).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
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
                                <i class="bi bi-shield-check"></i> PRO V3 + CHUỖI 3–6N · STRICT PIT 20 NĂM
                            </span>
                        </div>
                        <h1 class="text-xl sm:text-2xl font-black text-white tracking-tight">
                            Chuỗi Đầu / Đít Đang Diễn Ra &amp; Loại Trừ Thuần Đầu–Đít Pro V3 — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                            Trang chuyên biệt <strong class="text-white">100% ĐẦU &amp; ĐÍT (không pha trục Tổng)</strong> gồm: Chuỗi theo thứ tự 3→6 ngày, <strong class="text-sky-300">Chỉ Đầu riêng Pro V3</strong>, <strong class="text-fuchsia-300">Chỉ Đít riêng Pro V3</strong> và <strong class="text-emerald-300">Gộp Thuần Đầu–Đít Pro V3</strong>. Nghiên cứu Đề 3 Trục có Tổng (+12.6%) đã được tách riêng sang <a href="/smooth-de-184" class="text-emerald-300 underline font-bold hover:text-emerald-200">Đề Lợi Nhuận Đều 1:84</a>.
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
        const conv = d.today?.convictionToday || {};
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;

        let statusTitle = '';
        if (mode.played) {
            statusTitle = isFixed
                ? `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (THUẦN ĐẦU–ĐÍT PRO V3 · NGÂN SÁCH ${fmtM(mode.dailyStakeM, false, sc)}): Loại ${mode.excludedCount}s · Đánh ${mode.betCount} số`
                : `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (1 ĂN 84 · 0% TỔNG): Đã loại ${mode.excludedCount} số · Còn lại ${mode.betCount} số để đánh`;
        } else if (mode.skipReason === 'LOW_CONVICTION_50') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN Đ–T TOP 50%): Biên Đ–T = ${conv.htMargin} < mốc Top 50% (${conv.thresholdHT50} · PV ${conv.htPercentileRank}%)`;
        } else if (mode.skipReason === 'LOW_CONVICTION_25') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN Đ–T TOP 25%): Biên Đ–T = ${conv.htMargin} < mốc Top 25% (${conv.thresholdHT25} · PV ${conv.htPercentileRank}%)`;
        } else if (mode.skipReason === 'LOW_HEAD_MARGIN_25') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN ĐẦU TOP 25%): Biên Đầu = ${conv.hMargin} < mốc Top 25% (${conv.thresholdH25} · PV ${conv.hPercentileRank}%)`;
        } else if (mode.skipReason === 'FULL_EXCL') {
            statusTitle = '⏸️ BỎ QUA KỲ NÀY: Loại hết 100/100 số';
        } else {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY: Chỉ loại được ${mode.excludedCount} số (< ${d.minExcludedNumbers} số tối thiểu)`;
        }

        const headRank = d.today?.headRankingV3 || [];
        const tailRank = d.today?.tailRankingV3 || [];
        const exclHSet = new Set(mode.excludedHeads || []);
        const exclTSet = new Set(mode.excludedTails || []);

        return `
            <section class="bm-card overflow-hidden border-2 border-indigo-200">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-indigo-50/70 via-white to-sky-50/60 border-b border-indigo-100 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-funnel-fill"></i> NGHIÊN CỨU CẢI TIẾN THUẦN ĐẦU / ĐÍT PRO V3 (0% TỔNG · 1 ĂN 84)
                            </span>
                            <h2 class="mt-1.5 text-lg sm:text-xl font-black text-slate-900">
                                Nguyên Dàn Số Loại Trừ &amp; Dàn Đánh Thuần Đầu–Đít — Kỳ ${fmtIsoVi(d.targetDate)}
                            </h2>
                            <p class="text-xs text-slate-600 mt-0.5">${esc(mode.description)}</p>
                        </div>
                        <div class="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 text-[11px] font-black shrink-0">
                            <span class="px-2 text-slate-500 font-bold">Mức 10M/N:</span>
                            <button type="button" data-scale="1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 1 ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}">10M/ngày</button>
                            <button type="button" data-scale="0.1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 0.1 ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-100'}">1M (1/10x)</button>
                        </div>
                    </div>

                    <!-- 9 PURE HEAD/TAIL MODE PILLS -->
                    <div class="flex flex-wrap gap-1.5">
                        ${(d.modesOrder || []).map(m => {
                            const active = state.activeMode === m.id;
                            return `<button type="button" data-mode-id="${esc(m.id)}" class="bm-pill-btn ${active ? 'is-active' : ''}">${esc(m.shortName)}</button>`;
                        }).join('')}
                    </div>

                    <!-- STATUS BANNER -->
                    <div class="rounded-2xl border-2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${mode.played ? 'border-emerald-300 bg-emerald-50/80' : 'border-amber-300 bg-amber-50/90'}">
                        <div class="text-xs space-y-1">
                            <div class="font-black text-sm ${mode.played ? 'text-emerald-900' : 'text-amber-900'}">${statusTitle}</div>
                            <div class="text-slate-700 font-mono text-[11px]">
                                Đầu loại (${mode.excludedHeads.length}): <b class="text-blue-800">${mode.excludedHeads.length ? mode.excludedHeads.join(', ') : 'Không'}</b>
                                · Đít loại (${mode.excludedTails.length}): <b class="text-purple-800">${mode.excludedTails.length ? mode.excludedTails.join(', ') : 'Không'}</b>
                                ${(mode.excludedExtraNums || []).length ? ` · <span class="text-violet-800 font-bold">Cắt Bayes20: <b>${mode.excludedExtraNums.join(', ')}</b></span>` : ''}
                                · Biên Đ–T: <b>${conv.htMargin}</b> (T50: ${conv.thresholdHT50} · T25: ${conv.thresholdHT25})
                                · Biên Đầu: <b>${conv.hMargin}</b> (T25: ${conv.thresholdH25})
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
                                const isEx = exclHSet.has(h.digit);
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
                                const isEx = exclTSet.has(t.digit);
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
                            <span class="font-mono text-[11px] font-bold text-rose-700">${mode.excludedHeads.length} Đầu · ${mode.excludedTails.length} Đít${(mode.excludedExtraNums || []).length ? ` · +${mode.excludedExtraNums.length} Bayes20` : ''}</span>
                        </div>
                        ${renderNumberChips(mode.excludedNumbers, 'bg-white text-rose-700 border-rose-200')}
                    </div>

                    <div class="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-2.5">
                        <div class="flex items-center justify-between flex-wrap gap-1">
                            <div class="text-xs font-black text-emerald-900"><i class="bi bi-check-circle-fill text-emerald-600 mr-1"></i>Nguyên Dàn Số CÒN LẠI ĐỂ ĐÁNH (${mode.betCount} số · Vốn ${fmtM(mode.dailyStakeM, false, sc)})</div>
                            <span class="font-mono text-[11px] font-bold text-emerald-700">NN ${mode.randomWinRate}% · Hòa vốn 1:84 là ${mode.reqWinRate184 ?? '—'}%</span>
                        </div>
                        ${renderAllocationChips(mode)}
                    </div>
                </div>

                <!-- 10x10 MATRIX + 20Y ANALYTICS -->
                <div class="px-5 sm:px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white">
                    <div class="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
                        <div class="text-xs font-black text-slate-800">
                            <i class="bi bi-grid-3x3-gap-fill text-indigo-600 mr-1"></i>Ma Trận Thuần Đầu × Đít (00 → 99): Đỏ = Loại Đầu/Đít${(mode.excludedExtraNums || []).length ? ' · Tím = Cắt Bayes20' : ''} · Xanh = Số Đánh
                        </div>
                        ${renderMatrix10x10(mode.excludedHeads, mode.excludedTails, mode.excludedExtraNums)}
                    </div>

                    <div class="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                        <div class="text-xs font-black text-slate-800"><i class="bi bi-graph-up-arrow text-emerald-600 mr-1"></i>Kiểm Toán 20 Năm Strict-PIT (1 Ăn 84 · 0% Tổng)</div>
                        <div class="grid grid-cols-2 gap-2 font-mono text-[11px]">
                            <div class="rounded-xl bg-white border ${s20.roi84 >= 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'} p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-500 uppercase">Lãi/Lỗ &amp; ROI 1:84 (20Y)</div>
                                <div class="font-black ${s20.profit84M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s20.profit84M, true, sc)} (${fmtPct(s20.roi84, true)})</div>
                                <div class="text-[10px] text-slate-600">z=${s20.zScore >= 0 ? '+' : ''}${s20.zScore} · 2026: <b class="${s26.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s26.roi84, true)}</b></div>
                            </div>
                            <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-400 uppercase">Độ Đều 20 Năm</div>
                                <div class="font-black text-indigo-800">${s20.profitableYears84}/${s20.totalYears} năm lãi</div>
                                <div class="text-[10px] text-slate-600">Quý: <b>${s20.profitableQuartersPct}%</b> · 15Y: <b>${fmtPct(s15.roi84, true)}</b></div>
                            </div>
                            <div class="rounded-xl bg-blue-50/60 border border-blue-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-blue-700 uppercase">ĐẦU riêng loại đúng</div>
                                <div class="font-black ${(s20.headOnly?.liftPct || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${s20.headOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-400">/ ${s20.headOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-600">Lift ${fmtPct(s20.headOnly?.liftPct || 0, true, 2)} · z=${s20.headOnly?.zScore ?? 0}</div>
                            </div>
                            <div class="rounded-xl bg-purple-50/60 border border-purple-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-purple-700 uppercase">ĐÍT riêng loại đúng</div>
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

                <!-- 9-MODE COMPARISON TABLE -->
                <div class="border-t border-slate-200 bg-slate-50/40">
                    <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-black text-slate-800">
                        <span><i class="bi bi-table text-indigo-600 mr-1"></i>So Sánh Toàn Bộ 9 Chế Độ Thuần Đầu / Đít (20 Năm Strict PIT · 1 Ăn 84 · 0% Tổng)</span>
                        <a href="/smooth-de-184" class="text-[11px] font-black text-emerald-700 hover:underline">Đối chiếu với 3 Trục có Tổng (+12.6%) →</a>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr class="bg-white border-b border-slate-200 text-slate-500">
                                    <th class="py-2 pl-4 pr-2">Nhóm &amp; Chế Độ (Nhấn để xem dàn)</th>
                                    <th class="py-2 px-2 text-center">Kỳ (Dàn TB)</th>
                                    <th class="py-2 px-2 text-center">Đúng vs NN (z)</th>
                                    <th class="py-2 px-2 text-right">20Y Lãi / ROI (1:84)</th>
                                    <th class="py-2 px-2 text-center">Năm Lãi / Quý</th>
                                    <th class="py-2 px-2 text-center">MaxThua</th>
                                    <th class="py-2 pl-2 pr-4 text-right">2026 (1:84)</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${(d.comparisonSummary || []).map(row => {
                                    const a = row.stats20Y || {}, b = row.stats2026 || {};
                                    const isSel = row.id === state.activeMode;
                                    const rSc = row.sizing === 'FIXED_BUDGET' ? state.budgetScale : 1.0;
                                    const badgeCls = row.kind === 'PURE_HT_V3' ? 'bg-emerald-100 text-emerald-800' : (row.kind === 'HEAD_ONLY_V3' ? 'bg-blue-100 text-blue-800' : (row.kind === 'TAIL_ONLY_V3' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-600'));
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
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap"><b>${a.profitableYears84}/${a.totalYears}</b> <span class="text-slate-400">· Q:${a.profitableQuartersPct}%</span></td>
                                            <td class="py-2 px-2 text-center font-mono text-slate-700">${a.maxLossStreak}k</td>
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
                    <strong>Kết Luận Khoa Học Minh Bạch (Thuần Đầu / Đít vs 3 Trục):</strong> ${esc(d.honestNote)}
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
        const modeMeta = (d.modesOrder || []).find(x => x.id === state.activeMode) || d.modesOrder?.[0];
        const isFixed = modeMeta?.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;
        const { rows, cumMap, summary } = computeFilteredLedger();
        const visibleRows = state.showAllRows ? rows : rows.slice(0, 45);

        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 bg-slate-50/80 border-b border-slate-200 space-y-3.5">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <h3 class="text-base font-black text-slate-900 flex items-center gap-2"><i class="bi bi-journal-check text-emerald-600"></i>Nhật Ký Đối Soát Strict-PIT Hàng Ngày — ${esc(modeMeta?.shortName || '')}</h3>
                            <p class="text-xs text-slate-500 mt-0.5">100% Strict PIT (T &le; D − 1) · Chuyên biệt 1 ăn 84 · Nhấn từng ngày để xem nguyên dàn số loại trừ &amp; chuỗi kích hoạt.</p>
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
                            ${[['ALL', 'Tất cả'], ['PLAYED', 'Chỉ ngày đánh'], ['SKIPPED', 'Chỉ ngày nghỉ']].map(([id, lbl]) => `
                                <button type="button" data-play-filter="${id}" class="bm-pill-btn ${state.ledgerPlayFilter === id ? 'is-active' : ''}">${lbl}</button>
                            `).join('')}
                        </div>
                        <button type="button" id="btnHtcExpandAll" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 font-bold text-slate-700 cursor-pointer">
                            <i class="bi ${state.expandAll ? 'bi-chevron-bar-up' : 'bi-list-ul'}"></i> ${state.expandAll ? 'Thu gọn chi tiết' : 'Mở tất cả dàn số loại'}
                        </button>
                    </div>

                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Đánh / Tổng kỳ</div>
                            <div class="font-mono text-sm font-black text-slate-900">${summary.played}/${summary.totalDays}k</div>
                            <div class="text-[10px] text-amber-700">Nghỉ: ${summary.skippedLow + summary.skippedFull + summary.skippedGate}k</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Loại đúng vs NN</div>
                            <div class="font-mono text-sm font-black ${summary.liftPct >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${summary.winRate}% <span class="text-[10px] text-slate-400">/ ${summary.expWinRate}%</span></div>
                            <div class="text-[10px] font-mono text-slate-500">Đ:${summary.headRate}% · T:${summary.tailRate}%</div>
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
                            <div class="text-[10px] font-mono text-slate-500">W/L: ${summary.wins}/${summary.losses}</div>
                        </div>
                        <div class="rounded-xl border border-rose-200 bg-rose-50/40 p-2.5">
                            <div class="text-[10px] font-bold uppercase text-rose-600">Chuỗi thua / thắng</div>
                            <div class="font-mono text-sm font-black text-rose-700">${summary.maxLossStreak}k <span class="text-slate-400">/</span> <span class="text-emerald-700">${summary.maxWinStreak}k</span></div>
                            <div class="text-[10px] text-slate-500">z = ${summary.zScore >= 0 ? '+' : ''}${summary.zScore}</div>
                        </div>
                    </div>
                </div>

                <!-- FULL-HEIGHT TABLE (NO INNER VERTICAL SCROLL BOX) -->
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-white border-b border-slate-200 text-slate-500">
                                <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                <th class="py-2.5 px-2 text-center">ĐB</th>
                                <th class="py-2.5 px-2">Đầu / Đít đã loại (PIT)</th>
                                <th class="py-2.5 px-2 text-center">Loại / Đánh</th>
                                <th class="py-2.5 px-2 text-center">Kết quả</th>
                                <th class="py-2.5 px-2 text-right">Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ (1:84)</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy kế</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${visibleRows.map(row => {
                                const m = row.m?.[state.activeMode];
                                if (!m) return '';
                                const isOpen = state.expandAll || state.expandedDates.has(row.date);
                                const cumVal = cumMap.get(row.date) ?? 0;
                                let badge = '';
                                if (!m.played) {
                                    if (m.skipReason === 'LOW_CONVICTION_50') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ (Biên ${row.htm ?? '—'} &lt; T50 ${row.ht50 ?? '—'})</span>`;
                                    else if (m.skipReason === 'LOW_CONVICTION_25') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ (Biên ${row.htm ?? '—'} &lt; T25 ${row.ht25 ?? '—'})</span>`;
                                    else if (m.skipReason === 'LOW_HEAD_MARGIN_25') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ (BiênĐ ${row.hm ?? '—'} &lt; T25 ${row.h25 ?? '—'})</span>`;
                                    else if (m.skipReason === 'FULL_EXCL') badge = '<span class="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">BỎ QUA (Loại 100s)</span>';
                                    else badge = `<span class="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">BỎ QUA (&lt;19s: ${m.e}s)</span>`;
                                } else if (m.w) {
                                    badge = '<span class="rounded bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">✓ TRÚNG ★</span>';
                                } else {
                                    badge = '<span class="rounded bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-black text-rose-700">✕ TRƯỢT</span>';
                                }

                                let detailHtml = '';
                                if (isOpen) {
                                    const { excluded, bet } = expandFromHT(m.h, m.t, m.b);
                                    const chList = (row.ch || []).slice(0, 14);
                                    detailHtml = `
                                        <tr class="bg-slate-50/95 border-b border-slate-200">
                                            <td colspan="8" class="px-4 py-3 space-y-2.5">
                                                ${chList.length ? `
                                                    <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                                                        <span class="font-bold text-slate-500">Chuỗi đạt mốc hòa vốn ngày ${fmtIsoVi(row.date)}:</span>
                                                        ${chList.map(c => `<span class="rounded border px-1.5 py-0.5 font-mono font-bold ${c[1] === 0 ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-purple-50 border-purple-200 text-purple-800'}">${c[0]}N ${c[1] === 0 ? 'Đầu' : 'Đít'} ${c[2]} (${c[3]}/${c[4]})</span>`).join('')}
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

                ${rows.length > 45 ? `
                    <div class="p-4 text-center border-t border-slate-200 bg-slate-50">
                        <button type="button" id="btnHtcShowAll" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 cursor-pointer">
                            ${state.showAllRows ? 'Thu gọn về 45 kỳ gần nhất' : `Xem toàn bộ ${rows.length} kỳ trong khoảng lọc`}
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
                if (m && m !== state.activeMode) { state.activeMode = m; render(true); }
            });
        });

        root.querySelectorAll('[data-scale]').forEach(el => {
            el.addEventListener('click', () => {
                const sc = parseFloat(el.getAttribute('data-scale')) || 1.0;
                if (sc !== state.budgetScale) { state.budgetScale = sc; render(true); }
            });
        });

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
            state.activeMode = json.defaultModeId || 'ht_v3_88b_50_fb';
            applyPreset('2026');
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
