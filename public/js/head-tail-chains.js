/**
 * HEAD/TAIL ORDERED CHAIN EXCLUSION & STRICT-PIT TRACKER UI (/head-tail-chains)
 * -----------------------------------------------------------------------------
 * 1. Khối Ưu Tiên: Các chuỗi Đầu/Đít đang diễn ra (3 → 6 ngày) có tỷ lệ gãy >= mốc hòa vốn 1 ăn 84
 * 2. Dàn Số Đã Loại Trừ & Dàn Số Còn Lại Để Đánh + Ma trận 10x10 + Phân tích 15 năm Strict-PIT
 * 3. Bảng Toàn Bộ Chuỗi Có Tỷ Lệ Gãy Thấp Hơn Mốc Hòa Vốn (đủ 0 → 9 cho cả L = 3, 4, 5, 6)
 * 4. Nhật Ký Đối Soát Hàng Ngày Strict-PIT (áp dụng đúng luật loại trừ + bỏ qua ngày loại < 19 số)
 */
(function () {
    'use strict';

    const state = {
        data: null,
        activeMode: 'fb50_784m_b20',
        belowLenFilter: 'ALL', // 'ALL' | '3' | '4' | '5' | '6'
        belowOnlyBelow: true,  // true = chỉ hiện chuỗi < mốc hòa vốn; false = hiện đủ 0..9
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

    function pad2(v) {
        return String(v ?? 0).padStart(2, '0').slice(-2);
    }

    function fmtIsoVi(iso) {
        if (!iso || String(iso).length < 10) return '--/--/----';
        const [y, m, d] = String(iso).slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }

    function fmtM(m, signed = false) {
        const v = Number(m) || 0;
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
        if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} Tỷ`;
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

    function expandFromHT(heads, tails, sums = [], extraNums = []) {
        const hSet = new Set(heads || []);
        const tSet = new Set(tails || []);
        const sSet = new Set(sums || []);
        const bSet = new Set((extraNums || []).map(x => pad2(x)));
        const excluded = [];
        const bet = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10);
            const t = n % 10;
            const s = (h + t) % 10;
            const str = pad2(n);
            if (hSet.has(h) || tSet.has(t) || sSet.has(s) || bSet.has(str)) excluded.push(str);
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
        let stakeSum = 0, pay84Sum = 0, exclSum = 0, expWinSum = 0, expVarSum = 0;
        let hAct = 0, hPass = 0, hExp = 0, hVar = 0;
        let tAct = 0, tPass = 0, tExp = 0, tVar = 0;
        let sAct = 0, sPass = 0, sExp = 0, sVar = 0;
        let cum84 = 0, peak84 = 0, maxDD84 = 0;
        let curW = 0, maxW = 0, curL = 0, maxL = 0;
        const cumMap = new Map();

        for (const r of asc) {
            const m = r.m?.[modeId];
            if (m) {
                const eH = (m.h || []).length, eT = (m.t || []).length, eS = (m.x || []).length;
                if (eH > 0 && eH < 10) {
                    const eh = (10 - eH) / 10;
                    hAct++; hExp += eh; hVar += eh * (1 - eh);
                    if (m.hw !== false) hPass++;
                }
                if (eT > 0 && eT < 10) {
                    const et = (10 - eT) / 10;
                    tAct++; tExp += et; tVar += et * (1 - et);
                    if (m.tw !== false) tPass++;
                }
                if (eS > 0 && eS < 10) {
                    const es = (10 - eS) / 10;
                    sAct++; sExp += es; sVar += es * (1 - es);
                    if (m.sw !== false) sPass++;
                }
            }
            if (m && m.played) {
                played++;
                stakeSum += m.s;
                exclSum += m.e;
                const exp = m.k / 100;
                expWinSum += exp;
                expVarSum += exp * (1 - exp);
                if (m.w) {
                    wins++;
                    pay84Sum += m.s + m.p84;
                    curW++;
                    curL = 0;
                    if (curW > maxW) maxW = curW;
                } else {
                    losses++;
                    curL++;
                    curW = 0;
                    if (curL > maxL) maxL = curL;
                }
                cum84 += m.p84;
                if (cum84 > peak84) peak84 = cum84;
                else if (peak84 - cum84 > maxDD84) maxDD84 = peak84 - cum84;
            } else if (m) {
                if (m.skipReason === 'FULL_EXCL') skippedFull++;
                else if (m.skipReason === 'LOW_EXCL') skippedLow++;
                else skippedGate++;
            }
            cumMap.set(r.date, Math.round(cum84));
        }

        const winRate = played ? (wins / played) * 100 : 0;
        const expWinRate = played ? (expWinSum / played) * 100 : 0;
        const zScore = expVarSum > 0 ? (wins - expWinSum) / Math.sqrt(expVarSum) : 0;
        const prof84 = pay84Sum - stakeSum;
        const roi84 = stakeSum > 0 ? (prof84 / stakeSum) * 100 : 0;
        const headRate = hAct ? (hPass / hAct) * 100 : 0;
        const headExpRate = hAct ? (hExp / hAct) * 100 : 0;
        const tailRate = tAct ? (tPass / tAct) * 100 : 0;
        const tailExpRate = tAct ? (tExp / tAct) * 100 : 0;
        const sumRate = sAct ? (sPass / sAct) * 100 : 0;
        const sumExpRate = sAct ? (sExp / sAct) * 100 : 0;

        return {
            rows: filteredDesc,
            cumMap,
            summary: {
                totalDays: filteredDesc.length,
                played,
                skippedLow,
                skippedFull,
                skippedGate,
                wins,
                losses,
                winRate: Number(winRate.toFixed(2)),
                expWinRate: Number(expWinRate.toFixed(2)),
                liftPct: Number((winRate - expWinRate).toFixed(2)),
                zScore: Number(zScore.toFixed(2)),
                headRate: Number(headRate.toFixed(1)),
                headExpRate: Number(headExpRate.toFixed(1)),
                headLift: Number((headRate - headExpRate).toFixed(2)),
                tailRate: Number(tailRate.toFixed(1)),
                tailExpRate: Number(tailExpRate.toFixed(1)),
                tailLift: Number((tailRate - tailExpRate).toFixed(2)),
                sumActive: sAct > 0,
                sumRate: Number(sumRate.toFixed(1)),
                sumExpRate: Number(sumExpRate.toFixed(1)),
                sumLift: Number((sumRate - sumExpRate).toFixed(2)),
                avgExcl: played ? Number((exclSum / played).toFixed(1)) : 0,
                avgPlay: played ? Number((stakeSum / played).toFixed(1)) : 0,
                stakeSum: Math.round(stakeSum),
                prof84: Math.round(prof84),
                roi84: Number(roi84.toFixed(2)),
                maxDD84: Math.round(maxDD84),
                maxWinStreak: maxW,
                maxLossStreak: maxL
            }
        };
    }

    function renderNumberChips(nums, baseCls, highlightNum = null, highlightCls = '') {
        if (!nums || !nums.length) {
            return '<span class="text-xs text-slate-400 italic">Không có số nào</span>';
        }
        return `<div class="flex flex-wrap gap-1">${nums.map(n => {
            const isHi = highlightNum && n === highlightNum;
            const cls = isHi ? highlightCls : baseCls;
            return `<span class="inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-extrabold ${cls}">${esc(n)}${isHi ? '★' : ''}</span>`;
        }).join('')}</div>`;
    }

    function renderMatrix10x10(exclHeads, exclTails, exclSums = [], exclExtra = [], coreNums = []) {
        const hSet = new Set(exclHeads || []);
        const tSet = new Set(exclTails || []);
        const sSet = new Set(exclSums || []);
        const bSet = new Set((exclExtra || []).map(x => pad2(x)));
        const cSet = new Set((coreNums || []).map(x => pad2(x)));
        const hasCoreSplit = cSet.size > 0;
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
                                    const sum = (h + t) % 10;
                                    const exHT = hSet.has(h) || tSet.has(t);
                                    const exSOnly = !exHT && sSet.has(sum);
                                    const exBOnly = !exHT && !exSOnly && bSet.has(num);
                                    let cls = 'bg-emerald-50 text-emerald-900 border-emerald-300 font-black';
                                    let tip = '';
                                    if (exHT) {
                                        cls = 'bg-rose-50 text-rose-400 border-rose-200 line-through';
                                    } else if (exSOnly) {
                                        cls = 'bg-amber-50 text-amber-700 border-amber-300 line-through font-bold';
                                        tip = ` title="Loại riêng bởi trục Tổng nóng ${sum}"`;
                                    } else if (exBOnly) {
                                        cls = 'bg-violet-50 text-violet-700 border-violet-300 line-through font-bold';
                                        tip = ' title="Cắt riêng bởi Top 20 Bayes v2"';
                                    } else if (hasCoreSplit) {
                                        if (cSet.has(num)) {
                                            cls = 'bg-emerald-600 text-white border-emerald-700 font-black shadow-xs';
                                            tip = ' title="Tầng LÕI (70% ngân sách)"';
                                        } else {
                                            cls = 'bg-teal-50 text-teal-900 border-teal-300 font-bold';
                                            tip = ' title="Tầng LÓT (30% ngân sách)"';
                                        }
                                    }
                                    return `<td class="p-0.5"><span${tip} class="inline-flex w-full items-center justify-center rounded py-1 border ${cls}">${num}</span></td>`;
                                }).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderAllocationChips(mode) {
        const allocs = mode.allocations || [];
        if (!allocs.length) return '<span class="text-xs text-slate-400 italic">Không có số nào</span>';
        const isFixed = mode.sizing === 'FIXED_BUDGET' || mode.sizing === 'CORE_SAT_70_30';
        const isLayered = mode.sizing === 'CORE_SAT_70_30';
        if (!isFixed) {
            return renderNumberChips(mode.betNumbers, 'bg-white text-emerald-900 border-emerald-300');
        }
        return `<div class="flex flex-wrap gap-1.5">${allocs.map(a => {
            const isCore = a.tier === 'CORE';
            const cls = isLayered
                ? (isCore ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs' : 'bg-teal-50 text-teal-900 border-teal-300')
                : 'bg-white text-emerald-900 border-emerald-300';
            const tag = isLayered ? (isCore ? 'LÕI' : 'LÓT') : '';
            return `<span class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-black ${cls}">${esc(a.num)}${tag ? `<span class="text-[9px] opacity-80">${tag}</span>` : ''}<span class="rounded px-1 py-0.2 text-[10px] ${isLayered && isCore ? 'bg-emerald-900/50 text-amber-200' : 'bg-emerald-100 text-emerald-800'}">${a.stakeM.toFixed(2)}M</span></span>`;
        }).join('')}</div>`;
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
            return { L, q, totalAbove, br: cfg.breakevenPct, minN: cfg.minSamples };
        });

        return `
            <section class="bm-card overflow-hidden border-2 border-emerald-300 shadow-sm">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-emerald-50 via-white to-teal-50/70 border-b border-emerald-200">
                    <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                        <div class="max-w-3xl">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                                <i class="bi bi-stars text-amber-300"></i> ƯU TIÊN HIỂN THỊ · CHUỖI CÓ TỶ LỆ GÃY &ge; MỐC HÒA VỐN (1 ĂN 84)
                            </span>
                            <h2 class="mt-2 text-lg sm:text-xl font-black text-slate-900">
                                Các Chuỗi Đầu / Đít Đang Diễn Ra Đạt Ngưỡng Loại Trừ Hòa Vốn — Kỳ <span class="text-emerald-700 font-mono">${fmtIsoVi(d.targetDate)}</span>
                            </h2>
                            <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                                Sắp xếp ưu tiên theo bậc chuỗi <strong>3 → 4 → 5 → 6 ngày</strong> (chuỗi 3 ngày yêu cầu gãy <strong>&ge; 96%</strong>, 4 ngày <strong>&ge; 92%</strong>, 5 ngày <strong>&ge; 91%</strong>, 6 ngày <strong>&ge; 90.5%</strong> theo đúng biên hòa vốn <code>K / 84</code>).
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

                <!-- LIVE ONGOING PREFIX SUMMARY STRIP -->
                <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                    ${byLen.map(tier => `
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="flex items-center justify-between font-black text-slate-800 mb-1">
                                <span>Chuỗi ${tier.L} ngày (mốc &ge;${tier.breakevenPct}%)</span>
                                <span class="text-[10px] font-mono text-slate-400">m&ge;${tier.minSamples}</span>
                            </div>
                            <div class="font-mono text-slate-700">Đầu: <b class="text-blue-700">${esc(tier.head.prefix)}</b> <span class="text-slate-400">(N=${tier.head.total})</span></div>
                            <div class="font-mono text-slate-700">Đít: <b class="text-purple-700">${esc(tier.tail.prefix)}</b> <span class="text-slate-400">(N=${tier.tail.total})</span></div>
                        </div>
                    `).join('')}
                </div>

                ${pri.length === 0 ? `
                    <div class="p-6 text-center text-xs text-slate-500">
                        Hôm nay không có chuỗi Đầu/Đít nào đạt tỷ lệ gãy &ge; mốc hòa vốn trong lịch sử.
                    </div>
                ` : `
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                    <th class="py-2.5 pl-4 pr-2">Độ dài</th>
                                    <th class="py-2.5 px-2">Dạng</th>
                                    <th class="py-2.5 px-2">Chuỗi đang diễn ra → Dự đoán gãy</th>
                                    <th class="py-2.5 px-2 text-center">Lịch sử về / Tổng tiền tố</th>
                                    <th class="py-2.5 px-2 text-center">% Xuất hiện</th>
                                    <th class="py-2.5 px-2 text-center">Tỷ lệ gãy</th>
                                    <th class="py-2.5 px-2 text-center">Mốc hòa vốn (1:84)</th>
                                    <th class="py-2.5 pl-2 pr-4 text-right">Trạng thái loại trừ</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${pri.map(item => `
                                    <tr class="${item.qualifiesExclusion ? 'bg-emerald-50/35 hover:bg-emerald-50/60' : 'bg-amber-50/20 hover:bg-amber-50/40'}">
                                        <td class="py-2 pl-4 pr-2 font-mono font-black text-slate-800 whitespace-nowrap">${item.L} ngày</td>
                                        <td class="py-2 px-2 whitespace-nowrap">
                                            <span class="rounded-md px-2 py-0.5 text-[10px] font-black ${item.side === 'HEAD' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'}">${esc(item.sideLabel)} ${item.digit}</span>
                                        </td>
                                        <td class="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                                            ${esc(item.prefix)} <span class="text-slate-400">→</span> <span class="rounded bg-rose-600 text-white px-1.5 py-0.5 font-black">${item.digit}</span>
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-700">${item.cont} / <b>${item.total}</b></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-600">${item.appearPct.toFixed(2)}%</td>
                                        <td class="py-2 px-2 text-center font-mono">
                                            <span class="rounded-lg px-2 py-0.5 font-black ${item.breakPct >= 96 ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-900'}">${item.breakPct.toFixed(2)}%</span>
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-600">&ge; ${item.breakevenPct.toFixed(1)}% <span class="text-[10px] text-emerald-700 font-bold">(+${item.gapToBreakeven.toFixed(1)}%)</span></td>
                                        <td class="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                                            ${item.qualifiesExclusion
                                                ? '<span class="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-black text-white"><i class="bi bi-check-circle-fill"></i> ĐƯA VÀO LOẠI</span>'
                                                : `<span class="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-black text-amber-900"><i class="bi bi-exclamation-circle-fill"></i> Mẫu nhỏ (N=${item.total} &lt; ${item.minSamples})</span>`}
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `}
                ${lowSample.length > 0 ? `
                    <div class="px-5 py-2.5 bg-amber-50/60 border-t border-amber-200 text-[11px] text-amber-900">
                        <i class="bi bi-info-circle-fill mr-1"></i>
                        Có <strong>${qualified.length}</strong> chuỗi đạt cả mốc gãy hòa vốn lẫn cỡ mẫu tối thiểu và <strong>${lowSample.length}</strong> chuỗi đạt mốc gãy nhưng cỡ mẫu nhỏ (N &lt; ngưỡng tối thiểu) — vẫn hiển thị đầy đủ để bạn theo dõi.
                    </div>
                ` : ''}
            </section>
        `;
    }

    function renderActiveModeAndSets(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || mode.stats15Y || {};
        const s15 = mode.stats15Y || {};
        const s26 = mode.stats2026 || {};
        const conv = d.today?.convictionToday || {};
        const nSums = (mode.excludedSums || []).length;
        const isFixed = mode.sizing === 'FIXED_BUDGET' || mode.sizing === 'CORE_SAT_70_30';
        const isLayered = mode.sizing === 'CORE_SAT_70_30';
        const gateThresh = mode.gate === 'MSPD35' ? conv.thresholdTop65 : (mode.gate === 'SPD50' ? conv.thresholdV4Top50 : conv.thresholdTop50);
        const gateVal = mode.gate === 'SPD50' ? conv.bayesSpreadV4 : conv.multiSpread;
        const gateLabel = mode.gate === 'MSPD35' ? 'Top 65%' : 'Top 50%';

        let statusTitle = '';
        if (mode.played) {
            statusTitle = isFixed
                ? `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (1 ĂN 84 · NGÂN SÁCH CỐ ĐỊNH ${mode.dailyStakeM.toFixed(1)}M): Loại ${mode.excludedCount}s · Đánh ${mode.betCount} số${isLayered ? ` (${(mode.coreNums || []).length} Lõi 70% + ${mode.betCount - (mode.coreNums || []).length} Lót 30%)` : ''}`
                : `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (1 ĂN 84): Đã loại ${mode.excludedCount} số (&ge; ${d.minExcludedNumbers}s) · Còn lại ${mode.betCount} số để đánh`;
        } else if (mode.skipReason === 'LOW_CONVICTION_50' || mode.skipReason === 'LOW_CONVICTION_65') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN TÁCH ${gateLabel}): Biên Tách 3 Trục = ${gateVal} &lt; mốc ${gateLabel} (${gateThresh} · phân vị ${conv.percentileRank}%) — đứng ngoài để giữ lãi đều 1:84`;
        } else if (mode.skipReason === 'HIGH_K') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC DÀN SIÊU CHẶT): Dàn còn ${mode.betCount} số (&gt; 5 số mục tiêu) — chờ kỳ ép dàn ≤ 5 số`;
        } else if (mode.skipReason === 'FULL_EXCL') {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY: Loại hết 100/100 số (không còn số đánh)`;
        } else {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY: Chỉ loại được ${mode.excludedCount} số (&lt; ${d.minExcludedNumbers} số tối thiểu — không đủ điều kiện đánh 1 ăn 84)`;
        }

        return `
            <section class="bm-card overflow-hidden border-2 border-indigo-200">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-indigo-50/70 via-white to-blue-50/60 border-b border-indigo-100 space-y-3">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-funnel-fill"></i> BỘ LỌC LOẠI TRỪ &amp; PHÂN BỔ VỐN ĐỀU HÔM NAY (1 ĂN 84)
                            </span>
                            <h2 class="mt-1.5 text-lg sm:text-xl font-black text-slate-900">
                                Nguyên Dàn Số Đã Loại Trừ &amp; Dàn Số Còn Lại Để Đánh — Kỳ ${fmtIsoVi(d.targetDate)}
                            </h2>
                            <p class="text-xs text-slate-600 mt-0.5">${esc(mode.description)}</p>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${(d.modesOrder || []).map(m => `
                                <button type="button" data-mode-id="${esc(m.id)}" class="bm-pill-btn ${state.activeMode === m.id ? 'is-active' : ''}">${esc(m.shortName)}</button>
                            `).join('')}
                        </div>
                    </div>

                    <!-- ELIGIBILITY STATUS BANNER -->
                    <div class="rounded-2xl border-2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${mode.played ? 'border-emerald-300 bg-emerald-50/80' : 'border-amber-300 bg-amber-50/90'}">
                        <div class="text-xs space-y-1">
                            <div class="font-black text-sm ${mode.played ? 'text-emerald-900' : 'text-amber-900'}">
                                ${statusTitle}
                            </div>
                            <div class="text-slate-700 font-mono text-[11px]">
                                Đầu loại (${mode.excludedHeads.length}): <b>${mode.excludedHeads.length ? mode.excludedHeads.join(', ') : 'Không'}</b>
                                · Đít loại (${mode.excludedTails.length}): <b>${mode.excludedTails.length ? mode.excludedTails.join(', ') : 'Không'}</b>
                                ${nSums ? ` · <span class="text-amber-800 font-bold">Tổng nóng loại (${nSums}): <b>${mode.excludedSums.join(', ')}</b></span>` : ''}
                                ${(mode.excludedExtraNums || []).length ? ` · <span class="text-violet-800 font-bold">Cắt Bayes 20: <b>${mode.excludedExtraNums.join(', ')}</b></span>` : ''}
                                ${(mode.gate === 'MSPD50' || mode.gate === 'MSPD35' || mode.gate === 'SPD50') ? ` · <span class="${mode.played ? 'text-emerald-800' : 'text-amber-900'} font-bold">Biên tách: <b>${gateVal}</b> / mốc ${gateLabel} <b>${gateThresh}</b> (PV ${conv.percentileRank}%)</span>` : ''}
                                ${mode.played ? ` · Tổng vốn: <b>${mode.dailyStakeM.toFixed(1)}M</b> (1/10x: <b>${(mode.dailyStakeM * 0.1).toFixed(2)}M</b>) · Trúng lãi: <b>+${mode.minProfitIfWin84M !== mode.profitIfWin84M ? `${mode.minProfitIfWin84M}M → +${mode.profitIfWin84M}M` : `${mode.profitIfWin84M}M`}</b>` : ''}
                            </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <button type="button" data-copy-set="bet" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-black cursor-pointer">
                                <i class="bi bi-clipboard-check-fill"></i> Copy Dàn Đánh (${mode.betCount}s)
                            </button>
                            ${isFixed ? `<button type="button" data-copy-set="alloc" class="bm-pill-btn text-xs"><i class="bi bi-cash-coin"></i> Copy Kèm Tiền</button>` : ''}
                            <button type="button" data-copy-set="excl" class="bm-pill-btn text-xs">
                                <i class="bi bi-clipboard-x"></i> Copy Loại (${mode.excludedCount}s)
                            </button>
                        </div>
                    </div>
                </div>

                <!-- TWO FULL NUMBER SETS SIDE BY SIDE -->
                <div class="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white">
                    <div class="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <div class="text-xs font-black text-rose-900">
                                <i class="bi bi-x-octagon-fill text-rose-600 mr-1"></i>
                                Nguyên Dàn Số ĐÃ LOẠI TRỪ (${mode.excludedCount} số)
                            </div>
                            <span class="font-mono text-[11px] font-bold text-rose-700">${mode.excludedHeads.length} Đầu · ${mode.excludedTails.length} Đít${nSums ? ` · ${nSums} Tổng` : ''}${(mode.excludedExtraNums || []).length ? ` · +${mode.excludedExtraNums.length} Bayes` : ''}</span>
                        </div>
                        ${renderNumberChips(mode.excludedNumbers, 'bg-white text-rose-700 border-rose-200')}
                    </div>

                    <div class="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-2.5">
                        <div class="flex items-center justify-between flex-wrap gap-1">
                            <div class="text-xs font-black text-emerald-900">
                                <i class="bi bi-check-circle-fill text-emerald-600 mr-1"></i>
                                Nguyên Dàn Số CÒN LẠI ĐỂ ĐÁNH (${mode.betCount} số · Vốn ${mode.dailyStakeM.toFixed(1)}M · Trần ${d.capPerNumM || 3.5}M/số)
                            </div>
                            <span class="font-mono text-[11px] font-bold text-emerald-700">${isLayered ? 'Xanh đậm = LÕI 70% · Xanh ngọc = LÓT 30%' : `NN ${mode.randomWinRate}% · Hòa vốn 1:84 là ${mode.reqWinRate184 ?? '—'}%`}</span>
                        </div>
                        ${renderAllocationChips(mode)}
                    </div>
                </div>

                ${nSums && (d.today?.asymRanking?.hotSumsRanking || []).length ? `
                    <div class="px-5 sm:px-6 pb-4 bg-white">
                        <div class="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5">
                            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                                <div class="text-xs font-black text-amber-950">
                                    <i class="bi bi-fire text-amber-600 mr-1"></i>
                                    Trục Thứ 3 Đa Khung (EMA 5/30 + 7/60 + 10/90) · Xếp Hạng Nhiệt 10 Tổng (Loại Top ${nSums} Tổng Nóng)
                                </div>
                                <span class="font-mono text-[10px] font-bold text-amber-800">Biên tách hôm nay: ${conv.multiSpread} · Mốc Top 65%: ${conv.thresholdTop65} · Top 50%: ${conv.thresholdTop50} (PV ${conv.percentileRank}%)</span>
                            </div>
                            <div class="grid grid-cols-5 sm:grid-cols-10 gap-1.5 font-mono text-[10px]">
                                ${d.today.asymRanking.hotSumsRanking.map(sr => {
                                    const isExclS = sr.rank <= nSums;
                                    return `
                                        <div class="rounded-lg border p-1.5 text-center ${isExclS ? 'bg-amber-600 text-white border-amber-700 font-black shadow-xs' : 'bg-white text-slate-700 border-slate-200'}">
                                            <div class="text-[11px] font-black">Tổng ${sr.digit}${isExclS ? ' ✕' : ''}</div>
                                            <div class="${isExclS ? 'text-amber-100' : (sr.heatDiffPct >= 0 ? 'text-rose-600' : 'text-emerald-700')} font-bold">${sr.heatDiffPct >= 0 ? '+' : ''}${sr.heatDiffPct.toFixed(1)}%</div>
                                            <div class="text-[9px] ${isExclS ? 'text-amber-100' : 'text-slate-400'}">gan ${sr.gapDays}N</div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    </div>
                ` : ''}

                <!-- VISUAL 10x10 MATRIX + SMOOTH PROFIT 20Y ANALYTICS (1:84 ONLY) -->
                <div class="px-5 sm:px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white">
                    <div class="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
                        <div class="text-xs font-black text-slate-800">
                            <i class="bi bi-grid-3x3-gap-fill text-indigo-600 mr-1"></i>
                            Ma Trận Đầu × Đít (00 → 99): Đỏ = Loại Đầu/Đít${nSums ? ' · Cam = Cắt Tổng' : ''}${(mode.excludedExtraNums || []).length ? ' · Tím = Cắt Bayes' : ''}${isLayered ? ' · Xanh đậm = Lõi · Ngọc = Lót' : ' · Xanh = Đánh'}
                        </div>
                        ${renderMatrix10x10(mode.excludedHeads, mode.excludedTails, mode.excludedSums, mode.excludedExtraNums, mode.coreNums)}
                    </div>

                    <div class="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                        <div class="text-xs font-black text-slate-800">
                            <i class="bi bi-graph-up-arrow text-emerald-600 mr-1"></i>
                            Độ Đều Lợi Nhuận 20 Năm Strict-PIT (Chỉ Tính 1 Ăn 84)
                        </div>
                        <div class="grid grid-cols-2 gap-2 font-mono text-[11px]">
                            <div class="rounded-xl bg-white border ${s20.roi84 >= 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'} p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-500 uppercase">Lãi/Lỗ &amp; ROI 1:84 (20Y)</div>
                                <div class="font-black ${s20.profit84M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s20.profit84M, true)} (${fmtPct(s20.roi84, true)})</div>
                                <div class="text-[10px] text-slate-600">zPay=${s20.zScore} · 2026: <b class="${s26.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s26.roi84, true)}</b></div>
                            </div>
                            <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-400 uppercase">Độ đều Tháng / Quý / Năm</div>
                                <div class="font-black text-indigo-800">${s20.profitableMonthsPct}% Th · ${s20.profitableQuartersPct}% Quý</div>
                                <div class="text-[10px] text-slate-600">Năm lãi: <b>${s20.profitableYears84}/${s20.totalYears}</b> (20–26: <b>${s20.profitable2020_2026}/${s20.total2020_2026}</b>)</div>
                            </div>
                            <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-400 uppercase">Tần suất &amp; Vốn ngày</div>
                                <div class="font-black text-slate-900">${s20.playedDays}/${s20.totalDays}k (${s20.coveragePct}%)</div>
                                <div class="text-[10px] text-slate-500">TB ${s20.avgPlayNums}s · Vốn ${s20.avgDailyStakeM}M/kỳ</div>
                            </div>
                            <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-400 uppercase">Rủi ro &amp; Calmar (20Y)</div>
                                <div class="font-black text-rose-700">DD ${fmtM(s20.maxDD84M)} · ${s20.maxLossStreak}k</div>
                                <div class="text-[10px] text-slate-600">Calmar: <b class="${s20.calmarRatio >= 0.09 ? 'text-emerald-700' : 'text-slate-700'}">${s20.calmarRatio}</b> · 15Y: <b>${fmtPct(s15.roi84, true)}</b></div>
                            </div>
                            <div class="rounded-xl bg-blue-50/50 border border-blue-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-blue-700 uppercase">ĐẦU riêng (20Y)</div>
                                <div class="font-black ${(s20.headOnly?.liftPct || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${s20.headOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-400">/ ${s20.headOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-600">Lift ${fmtPct(s20.headOnly?.liftPct || 0, true, 2)} · z=${s20.headOnly?.zScore ?? 0}</div>
                            </div>
                            <div class="rounded-xl bg-purple-50/50 border border-purple-200 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-purple-700 uppercase">ĐÍT riêng (20Y)</div>
                                <div class="font-black ${(s20.tailOnly?.liftPct || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${s20.tailOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-400">/ ${s20.tailOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-600">Lift ${fmtPct(s20.tailOnly?.liftPct || 0, true, 2)} · z=${s20.tailOnly?.zScore ?? 0}</div>
                            </div>
                            ${(s20.sumOnly?.days || 0) > 0 ? `
                                <div class="col-span-2 rounded-xl bg-amber-50/70 border border-amber-200 p-2.5 flex items-center justify-between gap-2">
                                    <div>
                                        <div class="font-sans text-[10px] font-bold text-amber-800 uppercase">TỔNG riêng loại đúng (20Y · -${nSums} Tổng nóng)</div>
                                        <div class="font-black ${(s20.sumOnly?.liftPct || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${s20.sumOnly.passRate}% <span class="text-[10px] text-slate-400">vs NN ${s20.sumOnly.expectedRate}%</span></div>
                                    </div>
                                    <div class="text-right text-[10px] text-amber-900 font-bold">
                                        Lift ${fmtPct(s20.sumOnly.liftPct, true, 2)}<br>z = ${s20.sumOnly.zScore}
                                    </div>
                                </div>
                            ` : ''}
                        </div>

                        <div class="rounded-xl border border-slate-200 bg-white p-3">
                            <div class="text-[10px] font-black uppercase text-slate-500 mb-1.5">Bảng mốc hòa vốn toán học (1 ăn 84)</div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-[10px] font-mono border-collapse">
                                    <thead>
                                        <tr class="text-slate-400 border-b border-slate-100">
                                            <th class="py-1 text-left font-sans">Mức loại</th>
                                            <th class="py-1 text-center">Loại / Đánh</th>
                                            <th class="py-1 text-right">Cần thắng</th>
                                            <th class="py-1 text-right">Gãy/Trục</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${(d.breakevenTable || []).slice(0, 5).map(r => `
                                            <tr>
                                                <td class="py-1 font-sans text-slate-700">${esc(r.label.replace(' (tối thiểu vào lệnh)', ''))}</td>
                                                <td class="py-1 text-center text-slate-600">${r.excluded}s / <b>${r.remaining}s</b></td>
                                                <td class="py-1 text-right font-bold text-indigo-700">&ge;${r.reqWinPct}%</td>
                                                <td class="py-1 text-right font-black text-emerald-700">&ge;${r.reqDigitBreakPct}%</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 10-MODE COMPARISON TABLE (20Y SMOOTHNESS + 15Y + 2026 — STRICTLY 1:84 ONLY!) -->
                <div class="border-t border-slate-200 bg-slate-50/40">
                    <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-black text-slate-800">
                        <i class="bi bi-table text-indigo-600 mr-1"></i>
                        Bảng Xếp Hạng ${(d.comparisonSummary || []).length} Chế Độ Loại Trừ Lợi Nhuận Đều 1 Ăn 84 — Kiểm Toán 20 Năm (2007–2026)
                    </div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr class="bg-white border-b border-slate-200 text-slate-500">
                                    <th class="py-2 pl-4 pr-2">Chế độ loại trừ (Nhấn để xem dàn)</th>
                                    <th class="py-2 px-2 text-center">20Y Kỳ (TB dàn)</th>
                                    <th class="py-2 px-2 text-right">20Y Lãi/Lỗ 1:84 (ROI · z)</th>
                                    <th class="py-2 px-2 text-center">Độ đều (Tháng / Quý / Năm+)</th>
                                    <th class="py-2 px-2 text-center">MaxDD / Thua · Calmar</th>
                                    <th class="py-2 px-2 text-center">15Y ROI</th>
                                    <th class="py-2 pl-2 pr-4 text-right">2026 (Kỳ · Lãi/ROI 1:84)</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${(d.comparisonSummary || []).map(row => {
                                    const a = row.stats20Y || row.stats15Y;
                                    const s15r = row.stats15Y;
                                    const b = row.stats2026;
                                    const isSel = row.id === state.activeMode;
                                    const isSmooth = row.kind === 'TRI_SMOOTH';
                                    const isPro184 = row.kind === 'TRI_184';
                                    const rowCls = isSel
                                        ? 'bg-indigo-50/85 font-semibold'
                                        : (isSmooth ? 'bg-emerald-50/45 hover:bg-emerald-50/75' : (isPro184 ? 'bg-teal-50/20 hover:bg-teal-50/45' : 'hover:bg-slate-50/70'));
                                    return `
                                        <tr class="${rowCls} cursor-pointer" data-mode-id="${esc(row.id)}">
                                            <td class="py-2 pl-4 pr-2 font-black text-slate-900">${isSel ? '▶ ' : ''}${esc(row.name)}</td>
                                            <td class="py-2 px-2 text-center font-mono">${a.playedDays}k <span class="text-[10px] text-slate-500">(${a.coveragePct}% · ${a.avgPlayNums}s)</span></td>
                                            <td class="py-2 px-2 text-right font-mono font-black ${a.profit84M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(a.profit84M, true)} (${fmtPct(a.roi84, true)} · z=${a.zScore})</td>
                                            <td class="py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap">${a.profitableMonthsPct}% / <b>${a.profitableQuartersPct}%</b> / <b class="${a.profitableYears84 >= 13 ? 'text-emerald-700' : 'text-slate-700'}">${a.profitableYears84}/${a.totalYears}</b></td>
                                            <td class="py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap">${fmtM(a.maxDD84M)} / ${a.maxLossStreak}k · <b class="${a.calmarRatio >= 0.10 ? 'text-indigo-700' : 'text-slate-600'}">${a.calmarRatio}</b></td>
                                            <td class="py-2 px-2 text-center font-mono font-black ${s15r.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s15r.roi84, true)}</td>
                                            <td class="py-2 pl-2 pr-4 text-right font-mono">${b.playedDays}k · <b class="${b.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(b.profit84M, true)} (${fmtPct(b.roi84, true)})</b></td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="px-5 py-3 bg-amber-50/70 border-t border-amber-200 text-[11px] text-amber-950 leading-relaxed">
                    <i class="bi bi-shield-exclamation text-amber-700 mr-1"></i>
                    <strong>Lưu ý minh bạch &amp; quản trị rủi ro 1 ăn 84:</strong> ${esc(d.honestNote)}
                </div>
            </section>
        `;
    }

    function renderBelowBreakevenSection(d) {
        const byLen = d.today?.liveChainsByLength || [];
        const filteredTiers = state.belowLenFilter === 'ALL'
            ? byLen
            : byLen.filter(t => String(t.L) === state.belowLenFilter);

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
                        <span class="font-mono text-[11px] text-slate-500">Tổng lịch sử tiền tố: <b>${sideObj.total}</b> lần ${!sideObj.enoughSamples ? `<span class="text-amber-600 font-bold">(chưa đủ mẫu &ge;${minSamples})</span>` : ''}</span>
                    </div>
                    ${sideObj.total === 0 ? `
                        <div class="p-3 text-[11px] text-slate-400 italic">Tiền tố <b>${esc(sideObj.prefix)}</b> chưa từng xuất hiện trong lịch sử 2005–2026 (0 mẫu).</div>
                    ` : (shown.length === 0 ? `
                        <div class="p-3 text-[11px] text-emerald-700 font-semibold">Tất cả 10 chữ số đều đã đạt mốc gãy &ge; ${breakevenPct}% (đã hiển thị ở bảng Ưu Tiên phía trên).</div>
                    ` : `
                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="w-full text-center border-collapse font-mono text-[11px]">
                                <thead>
                                    <tr class="bg-slate-50/70 border-b border-slate-100 text-slate-500">
                                        <th class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px]">Chỉ số</th>
                                        ${shown.map(x => `<th class="py-1.5 px-1.5 font-black ${x.meetsBreakeven ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-800'}">${esc(sideObj.sideLabel)} ${x.digit}</th>`).join('')}
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    <tr>
                                        <td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-500 whitespace-nowrap">Số lần về</td>
                                        ${shown.map(x => `<td class="py-1.5 px-1.5 text-slate-700">${x.cont}/${x.total}</td>`).join('')}
                                    </tr>
                                    <tr>
                                        <td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-500 whitespace-nowrap">% Xuất hiện</td>
                                        ${shown.map(x => `<td class="py-1.5 px-1.5 text-slate-600">${x.appearPct.toFixed(1)}%</td>`).join('')}
                                    </tr>
                                    <tr>
                                        <td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] font-bold text-slate-700 whitespace-nowrap">% Tỷ lệ gãy</td>
                                        ${shown.map(x => `<td class="py-1.5 px-1.5 font-black ${x.meetsBreakeven ? 'bg-emerald-100 text-emerald-900' : (x.breakPct >= 93 ? 'bg-amber-50 text-amber-800' : 'text-slate-700')}">${x.breakPct.toFixed(1)}%</td>`).join('')}
                                    </tr>
                                    <tr>
                                        <td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-400 whitespace-nowrap">So mốc ${breakevenPct}%</td>
                                        ${shown.map(x => `<td class="py-1.5 px-1.5 text-[10px] ${x.gapToBreakeven >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-500'}">${x.gapToBreakeven >= 0 ? '+' : ''}${x.gapToBreakeven.toFixed(1)}%</td>`).join('')}
                                    </tr>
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
                        <h3 class="text-base font-black text-slate-900 flex items-center gap-2">
                            <i class="bi bi-layers-half text-blue-600"></i>
                            Toàn Bộ Các Chuỗi Có Thể Diễn Ra (3 → 6 Ngày) Có Tỷ Lệ Gãy Thấp Hơn Mốc Hòa Vốn
                        </h3>
                        <p class="text-xs text-slate-500 mt-0.5">
                            Theo dõi trọn bộ phân bổ lịch sử 0 → 9 cho cả Đầu &amp; Đít của chuỗi 3, 4, 5, 6 ngày (có thể bật xem đủ cả 10 số 0→9 để so sánh trực tiếp).
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${[
                            { id: 'ALL', lbl: 'Tất cả (3–6N)' },
                            { id: '3', lbl: '3 ngày' },
                            { id: '4', lbl: '4 ngày' },
                            { id: '5', lbl: '5 ngày' },
                            { id: '6', lbl: '6 ngày' }
                        ].map(f => `<button type="button" data-below-len="${f.id}" class="bm-pill-btn ${state.belowLenFilter === f.id ? 'is-active' : ''}">${f.lbl}</button>`).join('')}
                        <button type="button" id="btnToggleBelowMode" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer ml-1">
                            ${state.belowOnlyBelow ? 'Hiện đủ 10 số (0→9)' : 'Chỉ hiện < mốc hòa vốn'}
                        </button>
                    </div>
                </div>

                <div class="p-5 space-y-5 bg-slate-50/30">
                    ${filteredTiers.map(tier => `
                        <div class="space-y-2.5">
                            <div class="flex items-center justify-between flex-wrap gap-2">
                                <div class="text-xs font-black text-slate-800 uppercase tracking-wide">
                                    <span class="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-800 text-white font-mono text-[10px] mr-1">${tier.L}N</span>
                                    ${esc(tier.label)}
                                </div>
                                <span class="text-[11px] font-mono text-slate-500">Mốc hòa vốn 1:84: <b class="text-emerald-700">&ge; ${tier.breakevenPct}%</b> · Mẫu tối thiểu: <b>&ge; ${tier.minSamples}</b></span>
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
        const { rows, cumMap, summary } = computeFilteredLedger();
        const visibleRows = state.showAllRows ? rows : rows.slice(0, 35);

        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 bg-slate-50/80 border-b border-slate-200 space-y-3.5">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <h3 class="text-base font-black text-slate-900 flex items-center gap-2">
                                <i class="bi bi-journal-check text-emerald-600"></i>
                                Nhật Ký Đối Soát Strict-PIT Hàng Ngày — ${esc(modeMeta?.shortName || '')}
                            </h3>
                            <p class="text-xs text-slate-500 mt-0.5">
                                Áp dụng <strong>100% Strict PIT (T &le; D − 1)</strong> đúng quy tắc loại trừ Đầu/Đít đang chọn · Tự động <strong>BỎ QUA</strong> các ngày không loại được ít nhất <strong>${d.minExcludedNumbers} số</strong> · Nhấn vào từng ngày để mở chi tiết chuỗi &amp; nguyên dàn số loại tại chỗ.
                            </p>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" data-led-preset="30d" class="bm-pill-btn ${state.ledgerPreset === '30d' ? 'is-active' : ''}">30 ngày</button>
                            <button type="button" data-led-preset="2026" class="bm-pill-btn ${state.ledgerPreset === '2026' ? 'is-active' : ''}">Năm 2026</button>
                            <button type="button" data-led-preset="2025_2026" class="bm-pill-btn ${state.ledgerPreset === '2025_2026' ? 'is-active' : ''}">2025–2026</button>
                            <button type="button" data-led-preset="all" class="bm-pill-btn ${state.ledgerPreset === 'all' ? 'is-active' : ''}">3 Năm (2024–2026)</button>
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div class="flex flex-wrap items-center gap-2">
                            <label class="font-bold text-slate-600">Từ:</label>
                            <input type="date" id="htcFromDate" value="${esc(state.fromDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono font-bold text-slate-800">
                            <label class="font-bold text-slate-600">Đến:</label>
                            <input type="date" id="htcToDate" value="${esc(state.toDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono font-bold text-slate-800">
                            <span class="text-slate-300 mx-1">|</span>
                            ${[
                                { id: 'ALL', lbl: 'Tất cả ngày' },
                                { id: 'PLAYED', lbl: '✅ Đủ ĐK vào lệnh (≥19s)' },
                                { id: 'SKIPPED', lbl: '⏸️ Ngày bỏ qua (<19s)' }
                            ].map(f => `<button type="button" data-play-filter="${f.id}" class="bm-pill-btn ${state.ledgerPlayFilter === f.id ? 'is-active' : ''}">${f.lbl}</button>`).join('')}
                        </div>
                        <button type="button" id="btnHtcExpandAll" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 font-bold text-slate-700 cursor-pointer">
                            <i class="bi ${state.expandAll ? 'bi-chevron-bar-up' : 'bi-list-ul'}"></i>
                            ${state.expandAll ? 'Thu gọn chi tiết' : 'Mở tất cả dàn số loại'}
                        </button>
                    </div>

                    <!-- DYNAMIC KPI BAR FOR SELECTED RANGE (STRICTLY 1:84 ONLY) -->
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Vào lệnh / Tổng kỳ</div>
                            <div class="font-mono text-sm font-black text-slate-900">${summary.played}/${summary.totalDays}k</div>
                            <div class="text-[10px] text-amber-700">Tạm nghỉ: ${summary.skippedLow + summary.skippedFull + summary.skippedGate}k</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Loại đúng vs NN</div>
                            <div class="font-mono text-sm font-black ${summary.liftPct >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${summary.winRate}% <span class="text-[10px] text-slate-400">/ ${summary.expWinRate}%</span></div>
                            <div class="text-[10px] font-mono text-slate-500">Đ:${summary.headRate}% · T:${summary.tailRate}%${summary.sumActive ? ` · S:${summary.sumRate}%` : ''}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">TB Loại / Đánh</div>
                            <div class="font-mono text-sm font-black text-slate-800">${summary.avgExcl}s / ${summary.avgPlay}s</div>
                            <div class="text-[10px] font-mono text-slate-500">Tổng vốn: ${fmtM(summary.stakeSum)}</div>
                        </div>
                        <div class="rounded-xl border ${summary.prof84 >= 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'} p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-500">Lũy kế (1 ăn 84)</div>
                            <div class="font-mono text-sm font-black ${summary.prof84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(summary.prof84, true)}</div>
                            <div class="text-[10px] font-mono font-bold ${summary.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">ROI 1:84: ${fmtPct(summary.roi84, true)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">MaxDD (1:84)</div>
                            <div class="font-mono text-sm font-black text-indigo-700">${fmtM(summary.maxDD84)}</div>
                            <div class="text-[10px] font-mono text-slate-500">Thắng/Thua: ${summary.wins}/${summary.losses}</div>
                        </div>
                        <div class="rounded-xl border border-rose-200 bg-rose-50/40 p-2.5">
                            <div class="text-[10px] font-bold uppercase text-rose-600">Chuỗi thua / thắng max</div>
                            <div class="font-mono text-sm font-black text-rose-700">${summary.maxLossStreak}k <span class="text-slate-400">/</span> <span class="text-emerald-700">${summary.maxWinStreak}k</span></div>
                            <div class="text-[10px] text-slate-500">Trên kỳ vào lệnh</div>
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
                                <th class="py-2.5 px-2">Đầu / Đít / Tổng đã loại (PIT)</th>
                                <th class="py-2.5 px-2 text-center">Loại / Đánh</th>
                                <th class="py-2.5 px-2 text-center">Kết quả loại trừ</th>
                                <th class="py-2.5 px-2 text-right">Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ (1:84)</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy kế [${fmtIsoVi(state.fromDate).slice(0, 5)}→]</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${visibleRows.map(row => {
                                const m = row.m?.[state.activeMode];
                                if (!m) return '';
                                const isOpen = state.expandAll || state.expandedDates.has(row.date);
                                const cumVal = cumMap.get(row.date) ?? 0;

                                let statusBadge = '';
                                if (!m.played) {
                                    if (m.skipReason === 'LOW_CONVICTION_50') {
                                        statusBadge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">TẠM NGHỈ (Biên ${row.cv ?? '—'} &lt; Top50% ${row.cv50 ?? '—'})</span>`;
                                    } else if (m.skipReason === 'LOW_CONVICTION_65') {
                                        statusBadge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">TẠM NGHỈ (Biên ${row.cv ?? '—'} &lt; Top65% ${row.cv35 ?? '—'})</span>`;
                                    } else if (m.skipReason === 'HIGH_K') {
                                        statusBadge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-600">TẠM NGHỈ (Dàn ${m.k}s &gt; 5s)</span>`;
                                    } else if (m.skipReason === 'FULL_EXCL') {
                                        statusBadge = '<span class="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">BỎ QUA (Loại 100s)</span>';
                                    } else {
                                        statusBadge = `<span class="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">BỎ QUA (&lt;19s: ${m.e}s)</span>`;
                                    }
                                } else if (m.w) {
                                    statusBadge = '<span class="rounded bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">✓ LOẠI ĐÚNG (TRÚNG)</span>';
                                } else {
                                    statusBadge = '<span class="rounded bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-black text-rose-800">✕ LOẠI TRƯỢT (NỔ)</span>';
                                }

                                let detailHtml = '';
                                if (isOpen) {
                                    const { excluded, bet } = expandFromHT(m.h, m.t, m.x, m.b);
                                    const activeLens = new Set(modeMeta?.lens || [3, 4, 5, 6]);
                                    const minByL = modeMeta?.minSamplesByL || {};
                                    const dayTriggered = (row.ch || []).filter(t => activeLens.has(t[0]) && t[4] >= (minByL[t[0]] || 1));
                                    const pxMap = (L, side) => row.px?.[(L - 3) * 2 + side] || '';
                                    const isNonChain = modeMeta?.kind === 'TRI_SMOOTH' || modeMeta?.kind === 'TRI_184';
                                    const sumBadgeText = (m.x || []).length ? ` · Tổng ${m.sw !== false ? '✓ Đúng' : '✕ Trượt'}` : '';
                                    const coreNote = (m.c || []).length ? ` · <b class="text-emerald-800">Tầng LÕI 70%:</b> <b>${m.c.join(', ')}</b>` : '';

                                    detailHtml = `
                                        <tr class="bg-slate-50/95">
                                            <td colspan="8" class="px-4 py-3.5 border-t border-slate-100">
                                                <div class="space-y-3 text-[11px]">
                                                    <div class="rounded-xl border border-slate-200 bg-white p-3">
                                                        <div class="font-black text-slate-800 mb-1.5">
                                                            <i class="bi bi-diagram-2-fill text-indigo-600 mr-1"></i>
                                                            ${isNonChain
                                                                ? `${modeMeta.kind === 'TRI_SMOOTH' ? 'Động cơ 3 Trục Đa Khung Ngân Sách Cố Định 10M/ngày (1:84)' : 'Động cơ 3 Trục Chuyên Biệt 1 Ăn 84'} ngày ${fmtIsoVi(row.date)} (Đầu ${m.hw ? '✓ Đúng' : '✕ Trượt'} · Đít ${m.tw ? '✓ Đúng' : '✕ Trượt'}${sumBadgeText}):`
                                                                : `Các chuỗi Đầu/Đít đạt mốc gãy hòa vốn 1:84 tại ngày ${fmtIsoVi(row.date)} (Strict PIT &le; D−1 · ${dayTriggered.length} tín hiệu · Đầu ${m.hw ? '✓' : '✕'} / Đít ${m.tw ? '✓' : '✕'}):`}
                                                        </div>
                                                        ${isNonChain
                                                            ? `<div class="text-slate-600">Strict-PIT: <b>Đầu</b> loại <b>${m.h.join(', ')}</b> · <b>Đít</b> loại <b>${m.t.join(', ')}</b> · <b class="text-amber-800">Tổng nóng</b> loại <b>${(m.x || []).join(', ')}</b>${(m.b || []).length ? ` · <b class="text-violet-800">Cắt Bayes 20:</b> <b>${m.b.join(', ')}</b>` : ''}${coreNote} · Biên tách: <b>${row.cv ?? '—'}</b> (Top65%: <b>${row.cv35 ?? '—'}</b> · Top50%: <b>${row.cv50 ?? '—'}</b>) · ĐB ${esc(row.sp)} có Tổng ${row.as ?? ((row.ah + row.at) % 10)}.</div>`
                                                            : (dayTriggered.length === 0
                                                                ? '<div class="text-slate-400 italic">Không có chuỗi nào đạt mốc gãy &amp; cỡ mẫu tối thiểu của chế độ này.</div>'
                                                                : `<div class="flex flex-wrap gap-1.5 font-mono text-[10px]">
                                                                    ${dayTriggered.map(t => {
                                                                        const [L, side, digit, cont, tot] = t;
                                                                        const br = ((1 - cont / tot) * 100).toFixed(1);
                                                                        const hitThis = (side === 0 && digit === row.ah) || (side === 1 && digit === row.at);
                                                                        return `<span class="rounded-lg border px-2 py-0.5 ${hitThis ? 'bg-rose-600 text-white border-rose-700 font-black' : 'bg-slate-50 text-slate-700 border-slate-200'}"><b>${L}N</b> ${side === 0 ? 'Đầu' : 'Đít'} ${esc(pxMap(L, side))}→<b>${digit}</b> (${cont}/${tot} · gãy ${br}%)${hitThis ? ' ✕' : ''}</span>`;
                                                                    }).join('')}
                                                                  </div>`)}
                                                    </div>
                                                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                                        <div class="rounded-xl border border-rose-200 bg-white p-3 space-y-1.5">
                                                            <div class="font-black text-rose-900">🔴 Chi tiết dàn số ĐÃ LOẠI (${excluded.length} số) — ĐB ${esc(row.sp)} ${!m.w && m.e > 0 ? '<span class="text-rose-600">(BỊ NỔ VÀO DÀN LOẠI!)</span>' : ''}</div>
                                                            ${renderNumberChips(excluded, 'bg-rose-50/70 text-rose-800 border-rose-200', row.sp, 'bg-rose-600 text-white border-rose-700 ring-2 ring-rose-300')}
                                                        </div>
                                                        <div class="rounded-xl border border-emerald-200 bg-white p-3 space-y-1.5">
                                                            <div class="font-black text-emerald-900">🟢 Chi tiết dàn số CÒN LẠI ĐỂ ĐÁNH (${bet.length} số) — ĐB ${esc(row.sp)} ${m.w && m.played ? '<span class="text-emerald-700">(TRÚNG DÀN ĐÁNH!)</span>' : ''}</div>
                                                            ${renderNumberChips(bet, 'bg-emerald-50/60 text-emerald-900 border-emerald-200', row.sp, 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300')}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    `;
                                }

                                return `
                                    <tr class="hover:bg-slate-50/80 cursor-pointer ${!m.played ? 'bg-amber-50/15' : (m.w ? 'bg-emerald-50/20' : 'bg-rose-50/15')}" data-toggle-date="${esc(row.date)}">
                                        <td class="py-2.5 pl-4 pr-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                                            <i class="bi ${isOpen ? 'bi-chevron-down text-blue-600' : 'bi-chevron-right text-slate-400'} mr-1"></i>
                                            ${fmtIsoVi(row.date)}
                                        </td>
                                        <td class="py-2.5 px-2 text-center">
                                            <span class="inline-flex h-6 w-7 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-black text-amber-300">${esc(row.sp)}</span>
                                        </td>
                                        <td class="py-2.5 px-2 font-mono text-[11px] text-slate-700">
                                            <span class="text-blue-700 font-bold">Đầu:</span> ${m.h.length ? m.h.join(',') : '—'}
                                            <span class="text-slate-300 mx-1">|</span>
                                            <span class="text-purple-700 font-bold">Đít:</span> ${m.t.length ? m.t.join(',') : '—'}
                                            ${(m.x || []).length ? `<span class="text-slate-300 mx-1">|</span><span class="text-amber-700 font-bold">Tổng:</span> ${m.x.join(',')}` : ''}
                                            ${(m.b || []).length ? `<span class="text-slate-300 mx-1">|</span><span class="text-violet-700 font-bold">B20:</span> ${m.b.join(',')}` : ''}
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap">
                                            <span class="text-rose-700 font-bold">${m.e}s</span> <span class="text-slate-400">/</span> <b class="text-emerald-800">${m.k}s</b>
                                        </td>
                                        <td class="py-2.5 px-2 text-center whitespace-nowrap">${statusBadge}</td>
                                        <td class="py-2.5 px-2 text-right font-mono text-slate-700">${m.played ? `${m.s}M` : '0M'}</td>
                                        <td class="py-2.5 px-2 text-right font-mono font-black ${!m.played ? 'text-slate-400' : (m.p84 >= 0 ? 'text-emerald-700' : 'text-rose-600')}">${m.played ? fmtM(m.p84, true) : '—'}</td>
                                        <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${cumVal >= 0 ? 'text-indigo-700' : 'text-rose-600'}">${fmtM(cumVal, true)}</td>
                                    </tr>
                                    ${detailHtml}
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                ${rows.length > 35 ? `
                    <div class="p-3 bg-slate-50 border-t border-slate-200 text-center">
                        <button type="button" id="btnHtcShowAll" class="bm-pill-btn">
                            ${state.showAllRows ? 'Thu gọn còn 35 kỳ mới nhất' : `Xem toàn bộ ${rows.length} kỳ thỏa bộ lọc`}
                        </button>
                    </div>
                ` : ''}
            </section>
        `;
    }

    function render() {
        const root = document.getElementById('headTailChainsRoot');
        if (!root || !state.data) return;
        const d = state.data;
        const recent = d.recentDraws || [];

        root.innerHTML = `
            <!-- HERO BANNER -->
            <section class="bm-hero rounded-3xl p-6 sm:p-7">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="max-w-3xl">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 border border-blue-400/40 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-blue-200">
                                <i class="bi bi-diagram-2-fill"></i> CHUỖI ĐẦU / ĐÍT CỐ ĐỊNH ĐANG DIỄN RA (3 → 6 NGÀY)
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-xs font-bold text-emerald-300">
                                <i class="bi bi-shield-check"></i> Strict PIT 100% (${d.dataRange.totalDraws.toLocaleString('vi-VN')} kỳ · ${d.dataRange.from.slice(0, 4)}–${d.dataRange.to.slice(0, 4)})
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-1 text-xs font-mono text-slate-200">
                                Mới nhất: ${fmtIsoVi(d.latestDate)} (ĐB ${esc(d.latestSpecial)})
                            </span>
                        </div>
                        <h1 class="bm-hero-title mt-3 text-2xl sm:text-3xl font-black tracking-tight">
                            Thống Kê Chuỗi Đầu Đít Đang Diễn Ra &amp; Loại Trừ 1 Ăn 84 — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="bm-hero-sub mt-2 text-sm leading-relaxed">
                            Dự đoán theo thứ tự lịch sử chuỗi <strong>3, 4, 5, 6 ngày</strong> của <strong>Đầu (0–9)</strong> và <strong>Đít (0–9)</strong>, ưu tiên chuỗi có tỷ lệ gãy đạt từ mức <strong>hòa vốn 1 ăn 84</strong> trở lên, tự xuất nguyên dàn loại &amp; dàn đánh và đối soát Strict-PIT (bỏ qua ngày loại &lt; ${d.minExcludedNumbers} số).
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 shrink-0">
                        <a href="/day-edge" class="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2.5 text-xs font-extrabold text-white transition">
                            <i class="bi bi-broadcast-pin text-rose-300"></i> Radar Ngày &amp; AI
                        </a>
                        <button type="button" id="btnHtcRefresh" class="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2.5 text-xs font-black transition cursor-pointer shadow-xs">
                            <i class="bi bi-arrow-clockwise"></i> Làm mới dữ liệu
                        </button>
                    </div>
                </div>

                <!-- RECENT 7-DAY ONGOING HEAD / TAIL / SUM CHAIN RIBBON (HIGH CONTRAST) -->
                <div class="mt-5 pt-4 border-t border-slate-700/80 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div class="inline-flex items-center gap-2 font-black text-white">
                            <i class="bi bi-calendar3-week text-amber-400"></i>
                            <span>Chuỗi 7 kỳ gần nhất đang diễn ra (theo thứ tự thời gian):</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span class="htc-pill-head rounded-md px-2 py-0.5 font-bold">Đ = Đầu</span>
                            <span class="htc-pill-tail rounded-md px-2 py-0.5 font-bold">T = Đít</span>
                            <span class="htc-pill-sum rounded-md px-2 py-0.5 font-bold">S = Tổng</span>
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${recent.map((r, idx) => {
                            const isLatest = idx === recent.length - 1;
                            const sumVal = r.sum ?? ((r.head + r.tail) % 10);
                            return `
                                <div class="${isLatest ? 'htc-day-card-latest' : 'htc-day-card'} inline-flex items-center gap-2 rounded-xl px-3 py-2 font-mono">
                                    <div class="flex flex-col leading-tight">
                                        <span class="text-[10px] font-bold ${isLatest ? 'text-amber-300' : 'text-slate-300'}">${fmtIsoVi(r.date).slice(0, 5)}${isLatest ? ' ★' : ''}</span>
                                        <span class="text-base font-black tracking-tight ${isLatest ? 'text-amber-200' : 'text-white'}">${esc(r.special)}</span>
                                    </div>
                                    <div class="flex items-center gap-1 text-[11px] font-black">
                                        <span class="htc-pill-head rounded-md px-1.5 py-0.5">Đ${r.head}</span>
                                        <span class="htc-pill-tail rounded-md px-1.5 py-0.5">T${r.tail}</span>
                                        <span class="htc-pill-sum rounded-md px-1.5 py-0.5">S${sumVal}</span>
                                    </div>
                                </div>
                                ${!isLatest ? '<i class="bi bi-arrow-right text-slate-400 text-xs font-bold"></i>' : ''}
                            `;
                        }).join('')}
                    </div>
                </div>
            </section>

            ${renderPrioritySection(d)}

            ${renderActiveModeAndSets(d)}

            ${renderBelowBreakevenSection(d)}

            ${renderLedgerSection(d)}
        `;

        bindEvents();
    }

    function rerenderKeepScroll() {
        const y = typeof window.scrollY === 'number' ? window.scrollY : 0;
        render();
        if (typeof window.scrollTo === 'function') window.scrollTo(0, y);
    }

    function bindEvents() {
        const root = document.getElementById('headTailChainsRoot');
        if (!root) return;

        const btnRef = document.getElementById('btnHtcRefresh');
        if (btnRef) btnRef.addEventListener('click', () => loadData(true));

        root.querySelectorAll('[data-mode-id]').forEach(el => {
            el.addEventListener('click', () => {
                const mId = el.getAttribute('data-mode-id');
                if (!mId || mId === state.activeMode) return;
                state.activeMode = mId;
                state.expandedDates.clear();
                state.showAllRows = false;
                rerenderKeepScroll();
            });
        });

        root.querySelectorAll('[data-below-len]').forEach(el => {
            el.addEventListener('click', () => {
                state.belowLenFilter = el.getAttribute('data-below-len') || 'ALL';
                rerenderKeepScroll();
            });
        });

        const btnBelow = document.getElementById('btnToggleBelowMode');
        if (btnBelow) {
            btnBelow.addEventListener('click', () => {
                state.belowOnlyBelow = !state.belowOnlyBelow;
                rerenderKeepScroll();
            });
        }

        root.querySelectorAll('[data-led-preset]').forEach(el => {
            el.addEventListener('click', () => {
                applyPreset(el.getAttribute('data-led-preset') || '2026');
                state.showAllRows = false;
                rerenderKeepScroll();
            });
        });

        root.querySelectorAll('[data-play-filter]').forEach(el => {
            el.addEventListener('click', () => {
                state.ledgerPlayFilter = el.getAttribute('data-play-filter') || 'ALL';
                state.showAllRows = false;
                rerenderKeepScroll();
            });
        });

        const fIn = document.getElementById('htcFromDate');
        const tIn = document.getElementById('htcToDate');
        if (fIn) fIn.addEventListener('change', () => { state.fromDate = fIn.value; state.ledgerPreset = 'custom'; rerenderKeepScroll(); });
        if (tIn) tIn.addEventListener('change', () => { state.toDate = tIn.value; state.ledgerPreset = 'custom'; rerenderKeepScroll(); });

        const btnExp = document.getElementById('btnHtcExpandAll');
        if (btnExp) {
            btnExp.addEventListener('click', () => {
                state.expandAll = !state.expandAll;
                if (!state.expandAll) state.expandedDates.clear();
                rerenderKeepScroll();
            });
        }

        const btnShow = document.getElementById('btnHtcShowAll');
        if (btnShow) {
            btnShow.addEventListener('click', () => {
                state.showAllRows = !state.showAllRows;
                rerenderKeepScroll();
            });
        }

        root.querySelectorAll('[data-toggle-date]').forEach(tr => {
            tr.addEventListener('click', () => {
                const dt = tr.getAttribute('data-toggle-date');
                if (!dt) return;
                if (state.expandAll) {
                    state.expandAll = false;
                    state.expandedDates.clear();
                } else if (state.expandedDates.has(dt)) {
                    state.expandedDates.delete(dt);
                } else {
                    state.expandedDates.add(dt);
                }
                rerenderKeepScroll();
            });
        });

        root.querySelectorAll('[data-copy-set]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const kind = btn.getAttribute('data-copy-set');
                const mode = state.data?.today?.modes?.[state.activeMode];
                if (!mode) return;
                let txt = '';
                let toastMsg = '';
                if (kind === 'alloc' && (mode.allocations || []).length) {
                    txt = mode.allocations.map(a => `${a.num}:${a.stakeM.toFixed(2)}M`).join(', ');
                    toastMsg = `Đã sao chép dàn ${mode.allocations.length} số kèm mức tiền (${mode.dailyStakeM.toFixed(1)}M)!`;
                } else {
                    const nums = kind === 'excl' ? mode.excludedNumbers : mode.betNumbers;
                    txt = nums.join(', ');
                    toastMsg = kind === 'excl' ? `Đã sao chép ${nums.length} số ĐÃ LOẠI TRỪ!` : `Đã sao chép ${nums.length} số CÒN LẠI ĐỂ ĐÁNH!`;
                }
                try {
                    await navigator.clipboard.writeText(txt);
                    showToast(toastMsg);
                } catch (_) {
                    window.prompt('Sao chép dàn số:', txt);
                }
            });
        });
    }

    async function loadData(force = false) {
        const root = document.getElementById('headTailChainsRoot');
        if (root && force) {
            root.innerHTML = `<div class="bm-card p-10 text-center text-xs text-slate-500"><i class="bi bi-arrow-repeat animate-spin text-blue-600 mr-1"></i> Đang làm mới thống kê chuỗi Đầu/Đít (3 → 6 ngày) &amp; Đối soát Strict PIT...</div>`;
        }
        try {
            const url = force ? '/api/head-tail-chains?refresh=1' : '/api/head-tail-chains';
            const res = await fetch(url);
            const json = await res.json();
            if (!json || !json.success) throw new Error(json?.error || 'Không tải được dữ liệu chuỗi Đầu/Đít');
            state.data = json;
            if (json.defaultModeId && json.today?.modes?.[json.defaultModeId]) {
                state.activeMode = json.defaultModeId;
            }
            applyPreset('2026');
            render();
        } catch (err) {
            if (root) {
                root.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-700"><i class="bi bi-exclamation-triangle-fill mr-1"></i> Lỗi tải dữ liệu: ${esc(err.message)}</div>`;
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => loadData(false));
})();
