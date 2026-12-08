/**
 * DANH MỤC LÔ–ĐỀ CÂN BẰNG RỦI RO LÃI ĐỀU 20 NĂM (STRICT PIT · /lo-de-portfolio)
 * -----------------------------------------------------------------------------
 * Kết hợp 2 động cơ tương quan gần 0 (ρ ≈ 0.014) đều đã vượt 80/80 vòng Hoán vị:
 *   - Lô Động Lượng 4 Khung EMA (22K hoặc 23K ăn 80K)
 *   - Đề 3 Trục Kim Tự Tháp 3 Tầng Có Lãi Mọi Số Trúng (1 Ăn 84)
 */
(function () {
    'use strict';

    const state = {
        data: null,
        activeMode: 'rp_65_35_p12',
        budgetScale: 1.0,    // 1.0 = 20M chuẩn | 0.5 = 10M (1/2x) | 0.1 = 2M (1/10x)
        loRate: 22,          // 22 (22K/80K chuẩn dự án) | 23 (23K/80K bảo thủ)
        ledgerPreset: '2026',
        fromDate: '',
        toDate: '',
        expandAll: false,
        expandedDates: new Set(),
        showAllRows: false
    };

    function esc(s) {
        return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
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
        return `${signed && n > 0 ? '+' : ''}${n.toFixed(dec)}%`;
    }
    function showToast(msg) {
        const el = document.getElementById('ldpToast'), txt = document.getElementById('ldpToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.classList.remove('opacity-0', 'translate-y-10');
        setTimeout(() => el.classList.add('opacity-0', 'translate-y-10'), 1800);
    }
    function copyText(text, label) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => showToast(label));
        } else showToast(label);
    }

    function applyPreset(preset) {
        const ledger = state.data?.ledger || [];
        if (!ledger.length) return;
        const newest = ledger[0].date, oldest = ledger[ledger.length - 1].date;
        state.ledgerPreset = preset;
        if (preset === '30d') { state.fromDate = ledger[Math.min(29, ledger.length - 1)].date; state.toDate = newest; }
        else if (preset === '2026') { state.fromDate = '2026-01-01'; state.toDate = newest; }
        else if (preset === '2025_2026') { state.fromDate = '2025-01-01'; state.toDate = newest; }
        else { state.fromDate = oldest; state.toDate = newest; }
    }

    function computeFilteredLedger() {
        const all = state.data?.ledger || [];
        const modeId = state.activeMode;
        const from = state.fromDate || '2024-01-01', to = state.toDate || '2099-12-31';
        const filteredDesc = all.filter(r => r.date >= from && r.date <= to && r.m?.[modeId]);
        const asc = [...filteredDesc].reverse();
        const use23 = state.loRate === 23;

        let played = 0, winDays = 0, loHitDays = 0, loTotalHits = 0, dePlayed = 0, deHits = 0;
        let stakeSum = 0, profSum = 0, cum = 0, peak = 0, maxDD = 0;
        const cumMap = new Map();

        for (const r of asc) {
            const m = r.m[modeId];
            const st = use23 ? m.s23 : m.s22;
            const pr = use23 ? m.p23 : m.p22;
            if (st > 0) {
                played++; stakeSum += st; profSum += pr;
                if (pr > 0) winDays++;
                if (m.lh > 0) { loHitDays++; loTotalHits += m.lh; }
                if (m.dp) { dePlayed++; if (m.dh) deHits++; }
                cum += pr; if (cum > peak) peak = cum; else if (peak - cum > maxDD) maxDD = peak - cum;
            }
            cumMap.set(r.date, Number(cum.toFixed(1)));
        }

        return {
            rows: filteredDesc, cumMap,
            summary: {
                played, winDays, winDayPct: played ? Number(((winDays / played) * 100).toFixed(1)) : 0,
                loHitDays, loTotalHits, dePlayed, deHits,
                stakeSum: Number(stakeSum.toFixed(1)),
                profSum: Number(profSum.toFixed(1)),
                roi: stakeSum ? Number(((profSum / stakeSum) * 100).toFixed(2)) : 0,
                maxDD: Number(maxDD.toFixed(1))
            }
        };
    }

    function renderHero(d) {
        const recent = d.recentDraws || [];
        return `
            <section class="bm-hero p-5 sm:p-6 shadow-md">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="max-w-3xl">
                        <div class="flex flex-wrap items-center gap-2 mb-2">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                                <i class="bi bi-pie-chart-fill"></i> DANH MỤC CÂN BẰNG RỦI RO LÔ + ĐỀ · LÃI ĐỀU TUẦN / THÁNG / NĂM
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                                <i class="bi bi-shield-check"></i> 20 NĂM STRICT PIT · VƯỢT 80/80 HOÁN VỊ · ρ(LÔ, ĐỀ) = ${Number(d.dailyCorrelationLoDe || 0).toFixed(3)}
                            </span>
                        </div>
                        <h1 class="text-xl sm:text-2xl font-black text-white tracking-tight">
                            Danh Mục Lô–Đề Lãi Đều (Risk-Parity 20 Năm) — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                            Kết hợp 2 nguồn lợi thế độc lập có tương quan ngày gần bằng 0 (<strong class="text-emerald-300">ρ = ${Number(d.dailyCorrelationLoDe || 0).toFixed(3)}</strong>): <strong class="text-sky-300">Lô Động Lượng 4 Khung EMA</strong> (đánh 100% ngày, tạo dòng tiền đều theo tuần/tháng) + <strong class="text-amber-300">Đề 3 Trục Kim Tự Tháp 1:84</strong> (tạo biên lợi nhuận cao). Nâng độ đều lên tới <strong class="text-white">18/20 năm lãi (90%)</strong> và <strong class="text-emerald-300">Calmar 0.306–0.331</strong>.
                        </p>
                    </div>
                    <div class="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                        <div class="flex flex-wrap gap-2 justify-end">
                            <a href="/smooth-de-184" class="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 px-3 py-1.5 text-[11px] font-black text-emerald-100 transition">
                                <i class="bi bi-graph-up-arrow"></i> Đề 3 Trục 1:84
                            </a>
                            <a href="/head-tail-chains" class="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 hover:bg-sky-500/30 px-3 py-1.5 text-[11px] font-black text-sky-100 transition">
                                <i class="bi bi-diagram-2-fill"></i> Thuần Đầu–Đít
                            </a>
                        </div>
                        <div class="text-[11px] font-mono text-slate-300 text-right">
                            Kỳ gần nhất: <b class="text-white">${fmtIsoVi(d.latestDate)}</b> · ĐB <b class="text-amber-300">${esc(d.latestSpecial)}</b> · G1 <b class="text-sky-300">${esc(d.latestPrize1)}</b> (${(d.dataRange?.totalDraws || 0).toLocaleString('vi-VN')} kỳ)
                        </div>
                    </div>
                </div>

                <!-- 7-DAY HIGH-CONTRAST RIBBON -->
                <div class="mt-4 pt-4 border-t border-slate-700/80">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <span class="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                            <i class="bi bi-clock-history mr-1 text-amber-300"></i>7 Kỳ Gần Nhất (ĐB · Giải Nhất · Lô 2+ Nháy — T &le; ${fmtIsoVi(d.latestDate)})
                        </span>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                        ${recent.map((r, idx) => {
                            const isLast = idx === recent.length - 1;
                            return `
                                <div class="rounded-xl px-2.5 py-2.5 text-center transition ${isLast ? 'htc-day-card-latest' : 'htc-day-card'}">
                                    <div class="flex items-center justify-between text-[10px] font-mono mb-1 ${isLast ? 'text-amber-200 font-bold' : 'text-slate-300'}">
                                        <span>N${idx + 1}</span><span>${fmtIsoVi(r.date).slice(0, 5)}</span>
                                    </div>
                                    <div class="flex items-baseline justify-center gap-1.5">
                                        <span class="font-mono text-2xl font-black leading-none ${isLast ? 'text-amber-300' : 'text-white'}">${esc(r.special)}</span>
                                        <span class="font-mono text-[10px] font-bold text-sky-300">G1:${esc(r.prize1)}</span>
                                    </div>
                                    <div class="mt-1.5 font-mono text-[9px] font-bold text-emerald-300 truncate" title="Lô 2+ nháy: ${(r.multiHits || []).join(', ')}">
                                        ${r.multiHits?.length ? `2+: ${r.multiHits.slice(0, 2).join(' ')}` : 'Không 2+ nháy'}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </section>
        `;
    }

    function renderLivePortfolio(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const sc = state.budgetScale;
        const use23 = state.loRate === 23;
        const s20 = mode.stats20Y || {};
        const loTk = mode.loTicket || {}, deTk = mode.deTicket || {};
        const conv = d.today?.deConviction || {};
        const top10Lo = d.today?.top10LoM4S || [];

        const activeRoi = use23 ? s20.roi23 : s20.roi22;
        const activeProf = use23 ? s20.profit23M : s20.profit22M;
        const todayTotStake = use23 ? mode.totalTodayStake23M : mode.totalTodayStake22M;

        return `
            <section class="bm-card p-5 sm:p-6 space-y-5">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">1. Chọn Danh Mục Lô–Đề &amp; Quy Mô Vốn / Giá Lô</div>
                        <h2 class="text-lg font-black text-slate-900 mt-0.5">Vé Đánh Thực Chiến Kỳ <span class="font-mono text-emerald-700">${fmtIsoVi(d.targetDate)}</span></h2>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1 text-[11px] font-black">
                            <span class="px-1.5 text-slate-500 font-bold">Vốn:</span>
                            ${[[1, '20M'], [0.5, '10M (1/2x)'], [0.1, '2M (1/10x)']].map(([v, lbl]) => `
                                <button type="button" data-action="set-scale" data-scale="${v}" class="rounded-lg px-2 py-1 cursor-pointer transition ${state.budgetScale === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}">${lbl}</button>
                            `).join('')}
                        </div>
                        <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1 text-[11px] font-black">
                            <span class="px-1.5 text-slate-500 font-bold">Lô:</span>
                            ${[[22, '22K/80K'], [23, '23K/80K']].map(([v, lbl]) => `
                                <button type="button" data-action="set-lorate" data-rate="${v}" class="rounded-lg px-2 py-1 cursor-pointer transition ${state.loRate === v ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-white'}">${lbl}</button>
                            `).join('')}
                        </div>
                        <button type="button" data-action="copy-all" class="rounded-xl bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-black text-white cursor-pointer">
                            <i class="bi bi-clipboard-check-fill mr-1"></i>Copy Tổng Hợp (${fmtM(todayTotStake, false, sc)})
                        </button>
                    </div>
                </div>

                <!-- 7 MODE BUTTONS -->
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    ${(d.modesOrder || []).map(m => {
                        const active = m.id === state.activeMode;
                        const ml = d.today?.modes?.[m.id];
                        const rVal = use23 ? ml?.stats20Y?.roi23 : ml?.stats20Y?.roi22;
                        const yrPos = ml?.stats20Y?.profitableYears ?? 0;
                        return `
                            <button type="button" data-action="set-mode" data-mode="${esc(m.id)}"
                                class="text-left rounded-xl border px-3 py-2.5 cursor-pointer transition ${active ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-emerald-400/60' : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'}">
                                <div class="flex items-center justify-between gap-1.5">
                                    <span class="text-xs font-black truncate">${esc(m.shortName)}</span>
                                    <span class="font-mono text-[11px] font-black shrink-0 ${active ? 'text-emerald-300' : (rVal >= 0 ? 'text-emerald-700' : 'text-rose-600')}">${fmtPct(rVal, true, 1)}</span>
                                </div>
                                <div class="mt-1 flex items-center justify-between text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}">
                                    <span class="truncate">${m.kind === 'LO_ONLY' ? 'Chỉ Lô 100%' : `Lô ${Math.round(m.loBudgetM * 5)}% · Đề ${Math.round(m.deBudgetM * 5)}%`}</span>
                                    <span class="font-mono font-bold shrink-0 ${active ? 'text-amber-300' : 'text-blue-700'}">${yrPos}/20 năm</span>
                                </div>
                            </button>
                        `;
                    }).join('')}
                </div>

                <!-- ACTIVE SUMMARY STRIP -->
                <div class="rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50/80 via-white to-sky-50/70 p-4 space-y-3">
                    <div>
                        <div class="text-sm font-black text-slate-900">${esc(mode.name)}</div>
                        <p class="text-xs text-slate-600 mt-1 leading-relaxed">${esc(mode.description)}</p>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-emerald-100">
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">ROI 20N (${state.loRate}K + 1:84)</div>
                            <div class="font-mono text-sm font-black ${activeRoi >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(activeRoi, true, 1)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">z=+${s20.zScore} · Lãi ${fmtM(activeProf, true, sc)}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Năm Lãi (2007–2026)</div>
                            <div class="font-mono text-sm font-black text-emerald-700">${s20.profitableYears}/${s20.totalYears} năm</div>
                            <div class="text-[10px] text-slate-400 font-mono">20–26: <b>${s20.profitable2020_2026}/${s20.total2020_2026}</b> · D:${fmtPct(s20.discRoi22,true,1)}/H:${fmtPct(s20.holdRoi22,true,1)}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Tuần / Tháng Lãi</div>
                            <div class="font-mono text-sm font-black text-blue-700">${s20.profitableWeeksPct}% W · ${s20.profitableMonthsPct}% Th</div>
                            <div class="text-[10px] text-slate-400 font-mono">Max âm: ${s20.maxLossWeeks}W · ${s20.maxLossMonths}Th</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Quý Lãi / Sharpe Tháng</div>
                            <div class="font-mono text-sm font-black text-indigo-700">${s20.profitableQuartersPct}% Quý</div>
                            <div class="text-[10px] text-slate-400 font-mono">MaxQ âm:${s20.maxLossQuarters} · MSh:${s20.monthlySharpe}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Calmar / MaxDD</div>
                            <div class="font-mono text-sm font-black text-slate-900">Cal ${Number(s20.calmarRatio || 0).toFixed(3)}</div>
                            <div class="text-[10px] text-rose-600 font-mono">DD ${fmtM(s20.maxDD22M, false, sc)} (${s20.maxDDDays}N)</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Vốn Hôm Nay (${fmtIsoVi(d.targetDate).slice(0,5)})</div>
                            <div class="font-mono text-sm font-black text-slate-900">${fmtM(todayTotStake, false, sc)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">Lô ${fmtM(use23 ? loTk.stake23M : loTk.stake22M, false, sc)} · Đề ${deTk.played ? fmtM(deTk.stakeM, false, sc) : 'Nghỉ'}</div>
                        </div>
                    </div>
                </div>

                <!-- SPLIT TICKET CARDS: LÔ LEFT + ĐỀ RIGHT -->
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <!-- LÔ TICKET -->
                    <div class="rounded-2xl border-2 border-blue-300 bg-blue-50/35 p-4 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div class="text-xs font-black text-blue-950"><i class="bi bi-dice-5-fill text-blue-600 mr-1"></i>VÉ LÔ HÔM NAY (${(loTk.nums || []).length} Con · 100% Ngày · ${fmtM(use23 ? loTk.stake23M : loTk.stake22M, false, sc)})</div>
                                <div class="text-[11px] text-slate-600">Động cơ: <b>${mode.loEngine === 'M4S_T2' ? 'Đà EMA 4 Khung (3/21+7/60+60/180+180/730)' : '85% Đà EMA 3 Khung + 15% Lô Rơi Nháy Kép'}</b></div>
                            </div>
                            <button type="button" data-action="copy-lo" class="rounded-lg bg-blue-700 hover:bg-blue-800 px-2.5 py-1.5 text-[11px] font-black text-white cursor-pointer">
                                <i class="bi bi-clipboard-check mr-1"></i>Copy Vé Lô
                            </button>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            ${(loTk.allocations || []).map(a => {
                                const pts = (a.pts * sc).toFixed(1);
                                const st = fmtM(use23 ? a.stake23M : a.stake22M, false, sc);
                                return `
                                    <div class="rounded-xl border border-blue-300 bg-white p-3 text-center shadow-xs">
                                        <div class="font-mono text-2xl font-black text-blue-900">${esc(a.num)}</div>
                                        <div class="mt-1 font-mono text-xs font-black text-emerald-700">${pts} điểm</div>
                                        <div class="text-[10px] font-mono text-slate-500">Vốn ${st}${a.prevNhay > 0 ? ` · Hôm qua ${a.prevNhay}★` : ''}</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    <!-- ĐỀ TICKET -->
                    <div class="rounded-2xl border-2 ${mode.kind === 'LO_ONLY' ? 'border-slate-200 bg-slate-50' : (deTk.played ? 'border-emerald-300 bg-emerald-50/35' : 'border-amber-300 bg-amber-50/40')} p-4 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div class="text-xs font-black text-emerald-950"><i class="bi bi-bullseye text-emerald-600 mr-1"></i>VÉ ĐỀ 1:84 HÔM NAY ${mode.kind === 'LO_ONLY' ? '(Chế độ Chỉ Lô)' : (deTk.played ? `(${(deTk.nums || []).length} Số · Vốn ${fmtM(deTk.stakeM, false, sc)})` : '(TẠM NGHỈ HÔM NAY)')}</div>
                                <div class="text-[11px] text-slate-600">
                                    ${mode.kind === 'LO_ONLY'
                                        ? 'Chế độ hiện tại chỉ đánh Lô (0% Đề).'
                                        : `Biên Tách Đa Khung: <b>${conv.multiSpread}</b> (Mốc T65:${conv.thresholdTop65} · T50:${conv.thresholdTop50} · PV ${conv.percentileRank}%)${deTk.played ? ` · Lãi khi trúng: <b class="text-emerald-700">${fmtM(deTk.minWinProfitM, true, sc)} → ${fmtM(deTk.maxWinProfitM, true, sc)}</b>` : ''}`}
                                </div>
                            </div>
                            ${mode.kind !== 'LO_ONLY' ? `
                                <button type="button" data-action="copy-de" class="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1.5 text-[11px] font-black text-white cursor-pointer">
                                    <i class="bi bi-clipboard-check mr-1"></i>Copy Vé Đề
                                </button>
                            ` : ''}
                        </div>
                        ${mode.kind === 'LO_ONLY' ? '<div class="text-xs text-slate-400 italic py-4 text-center">Chọn các danh mục 65/35 hoặc 75/25 phía trên để kết hợp cả Lô + Đề.</div>' : `
                            ${!deTk.played ? '<div class="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900"><i class="bi bi-pause-circle-fill mr-1"></i>Mảng Đề TẠM NGHỈ hôm nay do Biên Tách chưa đạt ngưỡng — chỉ đánh Vé Lô bên trái.</div>' : ''}
                            <div class="flex flex-wrap gap-1.5">
                                ${(deTk.allocations || []).map(a => {
                                    const cls = a.tier === 'CORE' ? 'bg-emerald-700 text-white border-emerald-800' : (a.tier === 'SAT' ? 'bg-teal-50 text-teal-950 border-teal-300' : 'bg-sky-50 text-sky-900 border-sky-300');
                                    const pCls = a.tier === 'CORE' ? 'bg-emerald-900/50 text-amber-200' : 'bg-white/80 text-slate-800';
                                    const tag = a.tier === 'CORE' ? 'LÕI' : (a.tier === 'SAT' ? 'VT' : 'ĐỆM');
                                    return `<span class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-black ${cls}" title="Trúng lãi ${fmtM(a.winProfit84M, true, sc)}">${esc(a.num)}<span class="text-[9px] opacity-80">${tag}</span><span class="rounded px-1 text-[10px] ${pCls}">${fmtM(a.stakeM, false, sc)}</span></span>`;
                                }).join('')}
                            </div>
                        `}
                    </div>
                </div>

                <!-- TOP 10 LÔ 4-KHUNG EMA STRIP -->
                <div class="rounded-xl border border-blue-200 bg-blue-50/35 p-3.5">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div class="text-xs font-black text-blue-950"><i class="bi bi-lightning-charge-fill text-blue-600 mr-1"></i>Top 10 Con Lô Mạnh Nhất Theo Đà EMA 4 Khung Hôm Nay (3/21 + 7/60 + 60/180 + 180/730)</div>
                        <span class="text-[10px] font-bold text-blue-700">Xanh đậm = Con Lô được chọn đánh hôm nay</span>
                    </div>
                    <div class="grid grid-cols-5 sm:grid-cols-10 gap-1.5 font-mono text-[10px]">
                        ${top10Lo.map(it => {
                            const picked = (loTk.nums || []).includes(it.num);
                            return `
                                <div class="rounded-lg border p-1.5 text-center ${picked ? 'bg-blue-700 text-white border-blue-800 shadow-xs' : 'bg-white text-slate-800 border-slate-200'}">
                                    <div class="text-[9px] ${picked ? 'text-blue-200' : 'text-slate-400'}">#${it.rank}</div>
                                    <div class="text-sm font-black">${esc(it.num)}${it.prevNhay >= 2 ? '🔥' : ''}</div>
                                    <div class="text-[9px] font-bold ${picked ? 'text-amber-300' : 'text-emerald-700'}">+${it.score.toFixed(1)}</div>
                                    <div class="text-[8px] ${picked ? 'text-blue-200' : 'text-slate-400'}">HQua:${it.prevNhay}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </section>
        `;
    }

    function renderComparisonTable(d) {
        const rows = d.comparisonSummary || [];
        const sc = state.budgetScale, use23 = state.loRate === 23;
        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70">
                    <div class="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">2. Bảng Xếp Hạng 7 Chiến Lược Lô &amp; Danh Mục Lô–Đề (20 Năm Strict PIT · 80/80 Hoán Vị)</div>
                    <h2 class="text-lg font-black text-slate-900 mt-0.5">So Sánh Độ Đều Qua Tuần / Tháng / Quý / Năm (2007–2026)</h2>
                </div>
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Chiến Lược (Bấm để chọn)</th>
                                <th class="py-2.5 px-2 text-right">ROI 20N (22K / 23K)</th>
                                <th class="py-2.5 px-2 text-center">Disc / Hold · z</th>
                                <th class="py-2.5 px-2 text-center">Tuần / Tháng / Quý Lãi</th>
                                <th class="py-2.5 px-2 text-center">Năm Lãi (20–26)</th>
                                <th class="py-2.5 px-2 text-center">Calmar · MaxDD</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lãi 20N (${state.loRate}K)</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${rows.map(r => {
                                const s = r.stats20Y || {}, active = r.id === state.activeMode;
                                const prof = use23 ? s.profit23M : s.profit22M;
                                return `
                                    <tr data-action="set-mode" data-mode="${esc(r.id)}" class="cursor-pointer transition ${active ? 'bg-emerald-50/85 font-semibold' : 'hover:bg-slate-50'}">
                                        <td class="py-2.5 pl-4 pr-2">
                                            <div class="font-black text-slate-900 flex items-center gap-1.5">${active ? '<span class="h-2 w-2 rounded-full bg-emerald-600"></span>' : ''}<span>${esc(r.shortName)}</span></div>
                                            <div class="text-[10px] text-slate-500">${esc(r.tagline)}</div>
                                        </td>
                                        <td class="py-2.5 px-2 text-right font-mono whitespace-nowrap">
                                            <span class="font-black ${s.roi22 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s.roi22, true, 1)}</span>
                                            <span class="text-slate-400"> / </span>
                                            <span class="font-bold ${s.roi23 >= 0 ? 'text-blue-700' : 'text-slate-500'}">${fmtPct(s.roi23, true, 1)}</span>
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap">${fmtPct(s.discRoi22,true,1)} / ${fmtPct(s.holdRoi22,true,1)}<div class="text-[10px] font-black text-emerald-700">z = +${s.zScore}</div></td>
                                        <td class="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap"><b>${s.profitableWeeksPct}%</b> W · <b>${s.profitableMonthsPct}%</b> Th · <b class="text-blue-700">${s.profitableQuartersPct}%</b> Q</td>
                                        <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap"><b class="${s.profitableYears >= 17 ? 'text-emerald-700' : 'text-slate-800'}">${s.profitableYears}/${s.totalYears}</b><div class="text-[10px] text-slate-500">20–26: ${s.profitable2020_2026}/${s.total2020_2026}</div></td>
                                        <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap"><b>${Number(s.calmarRatio || 0).toFixed(3)}</b><div class="text-[10px] text-rose-600">DD ${s.maxDDDays}N</div></td>
                                        <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${prof >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(prof, true, sc)}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function renderSmoothnessGrids(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || {};
        const sc = state.budgetScale, use23 = state.loRate === 23;
        const years = s20.yearlyBreakdown || [];
        const months = s20.recent36Months || [];
        const weeks = s20.recent52Weeks || [];

        return `
            <section class="bm-card p-5 sm:p-6 space-y-6">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">3. Bản Đồ Độ Đều 3 Khung Thời Gian (Năm · Tháng · Tuần)</div>
                        <h2 class="text-lg font-black text-slate-900 mt-0.5">Phân Rã 20 Năm · 36 Tháng · 52 Tuần — <span class="text-emerald-700">${esc(mode.shortName)}</span></h2>
                    </div>
                    <div class="flex flex-wrap gap-2 text-xs font-mono">
                        <span class="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-black text-emerald-800">${s20.profitableYears}/${s20.totalYears} năm lãi</span>
                        <span class="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 font-black text-blue-800">${s20.profitableMonthsPct}% tháng lãi</span>
                        <span class="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 font-black text-indigo-800">${s20.profitableWeeksPct}% tuần lãi</span>
                    </div>
                </div>

                <!-- 20-YEAR GRID -->
                <div>
                    <div class="text-xs font-black text-slate-700 mb-2"><i class="bi bi-calendar3 mr-1 text-blue-600"></i>Kết Quả Từng Năm (2007 → 2026 · Giá Lô ${state.loRate}K/80K · Đề 1:84)</div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2">
                        ${years.map(y => {
                            const prof = use23 ? y.profit23M : y.profit22M;
                            const roi = use23 ? y.roi23 : y.roi22;
                            const cls = roi >= 8 ? 'bg-emerald-600 text-white border-emerald-700' : (prof > 0 ? 'bg-emerald-50 text-emerald-900 border-emerald-300' : 'bg-rose-50 text-rose-900 border-rose-200');
                            return `
                                <div class="rounded-xl border p-2 text-center font-mono ${cls}">
                                    <div class="text-[11px] font-black">${esc(y.year)}</div>
                                    <div class="text-xs font-black mt-0.5">${fmtPct(roi, true, 1)}</div>
                                    <div class="text-[10px] ${roi >= 8 ? 'text-emerald-100' : 'opacity-80'}">${fmtM(prof, true, sc)}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- 36-MONTH HEATMAP -->
                <div>
                    <div class="text-xs font-black text-slate-700 mb-2"><i class="bi bi-grid-fill mr-1 text-emerald-600"></i>36 Tháng Gần Nhất (22K + 1:84)</div>
                    <div class="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
                        ${months.map(m => {
                            const cls = m.roi22 >= 15 ? 'bg-emerald-600 text-white border-emerald-700' : (m.profit22M > 0 ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : (m.roi22 <= -25 ? 'bg-rose-200 text-rose-950 border-rose-300' : 'bg-rose-50 text-rose-800 border-rose-200'));
                            return `
                                <div class="rounded-lg border px-1.5 py-1.5 text-center font-mono ${cls}" title="${m.ym}: Lãi ${fmtM(m.profit22M, true, sc)} (${fmtPct(m.roi22, true, 1)})">
                                    <div class="text-[9px] font-bold opacity-80">${esc(m.ym.slice(2))}</div>
                                    <div class="text-[11px] font-black">${fmtPct(m.roi22, true, 0)}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- 52-WEEK STRIP -->
                <div>
                    <div class="text-xs font-black text-slate-700 mb-2"><i class="bi bi-bar-chart-steps mr-1 text-indigo-600"></i>52 Tuần Gần Nhất (Xanh = Tuần Lãi · Đỏ = Tuần Âm)</div>
                    <div class="grid grid-cols-4 sm:grid-cols-13 lg:grid-cols-13 gap-1 font-mono text-[9px]">
                        ${weeks.map(w => {
                            const cls = w.profit22M > 0 ? 'bg-emerald-500 text-white border-emerald-600' : 'bg-rose-100 text-rose-800 border-rose-200';
                            return `<div class="rounded border py-1 text-center font-bold ${cls}" title="${w.wk}: ${fmtM(w.profit22M, true, sc)} (${fmtPct(w.roi22, true, 1)})">${esc(w.wk.slice(5))}<div class="text-[8px] opacity-90">${fmtPct(w.roi22, true, 0)}</div></div>`;
                        }).join('')}
                    </div>
                </div>

                <div class="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 leading-relaxed">
                    <i class="bi bi-shield-exclamation mr-1 text-amber-700"></i><strong>Lưu Ý Quản Trị Vốn &amp; Minh Bạch:</strong> ${esc(d.honestNote)}
                </div>
            </section>
        `;
    }

    function renderLedger(d) {
        const mode = d.today?.modes?.[state.activeMode];
        const sc = state.budgetScale, use23 = state.loRate === 23;
        const { rows, cumMap, summary } = computeFilteredLedger();
        const visibleRows = state.showAllRows ? rows : rows.slice(0, 60);

        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">4. Nhật Ký Đối Soát Lô + Đề Strict PIT (2024–2026)</div>
                            <h2 class="text-lg font-black text-slate-900 mt-0.5">Đối Soát Từng Kỳ — <span class="text-emerald-700">${esc(mode?.shortName || '')}</span></h2>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${[['30d', '30 Kỳ'], ['2026', 'Năm 2026'], ['2025_2026', '2025–2026'], ['all', '3 Năm (2024–2026)']].map(([k, lbl]) => `
                                <button type="button" data-action="set-preset" data-preset="${k}" class="rounded-lg px-2.5 py-1.5 text-xs font-black cursor-pointer ${state.ledgerPreset === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'}">${lbl}</button>
                            `).join('')}
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div class="flex flex-wrap items-center gap-2">
                            <label class="font-bold text-slate-600">Từ <input type="date" id="ldpFromDate" value="${esc(state.fromDate)}" class="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"></label>
                            <label class="font-bold text-slate-600">Đến <input type="date" id="ldpToDate" value="${esc(state.toDate)}" class="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"></label>
                        </div>
                        <button type="button" data-action="toggle-expand-all" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 cursor-pointer">
                            ${state.expandAll ? 'Thu gọn chi tiết' : 'Mở rộng chi tiết Lô & Đề'}
                        </button>
                    </div>

                    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Ngày Có Lãi</div>
                            <div class="font-mono text-sm font-black text-emerald-700">${summary.winDays}/${summary.played} (${summary.winDayPct}%)</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Lô Nổ / Đề Trúng</div>
                            <div class="font-mono text-sm font-black text-blue-700">${summary.loTotalHits} nháy · ${summary.deHits}/${summary.dePlayed} Đề</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Tổng Vốn (${state.loRate}K)</div>
                            <div class="font-mono text-sm font-black text-slate-900">${fmtM(summary.stakeSum, false, sc)}</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Lãi Ròng &amp; ROI</div>
                            <div class="font-mono text-sm font-black ${summary.profSum >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(summary.profSum, true, sc)} (${fmtPct(summary.roi, true, 1)})</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Max Drawdown</div>
                            <div class="font-mono text-sm font-black text-rose-700">-${fmtM(summary.maxDD, false, sc)}</div>
                        </div>
                    </div>
                </div>

                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                <th class="py-2.5 px-2 text-center">ĐB / G1</th>
                                <th class="py-2.5 px-2">Vé Lô (Nháy)</th>
                                <th class="py-2.5 px-2 text-center">Vé Đề (1:84)</th>
                                <th class="py-2.5 px-2 text-right">Tổng Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ Ngày</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy Kế</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${visibleRows.map(r => {
                                const m = r.m[state.activeMode];
                                const isOpen = state.expandAll || state.expandedDates.has(r.date);
                                const st = use23 ? m.s23 : m.s22;
                                const pr = use23 ? m.p23 : m.p22;
                                const cumVal = cumMap.get(r.date) ?? 0;
                                const detailHtml = isOpen ? `
                                    <tr class="bg-slate-50/95 border-b border-slate-200">
                                        <td colspan="7" class="px-4 py-3 text-[11px] space-y-1.5">
                                            <div><b class="text-blue-800">Lô đánh:</b> <span class="font-mono">${(m.ln || []).join(', ')}</span> → nổ <b>${m.lh} nháy</b> (Lãi Lô 22K: <b class="${m.lp22 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(m.lp22, true, sc)}</b>)</div>
                                            ${m.dk ? `<div><b class="text-emerald-800">Đề đánh (${m.dk}s · ${m.dp ? 'VÀO LỆNH' : 'NGHỈ'}):</b> <span class="font-mono">${(m.dn || []).join(', ')}</span> (Lõi: <span class="font-mono font-bold text-emerald-700">${(m.dc || []).join(', ')}</span>) → ${m.dp ? (m.dh ? `<b class="text-emerald-700">TRÚNG ĐB ${r.sp} (${fmtM(m.dp84, true, sc)})</b>` : `Trượt (${fmtM(m.dp84, true, sc)})`) : 'Tạm nghỉ'}</div>` : ''}
                                            ${r.mh?.length ? `<div class="text-slate-500"><b>Lô 2+ nháy trong ngày:</b> <span class="font-mono">${r.mh.join(', ')}</span></div>` : ''}
                                        </td>
                                    </tr>
                                ` : '';
                                return `
                                    <tr data-action="toggle-row" data-date="${esc(r.date)}" class="cursor-pointer transition ${pr > 0 ? 'bg-emerald-50/40 hover:bg-emerald-50/80' : 'hover:bg-slate-50'}">
                                        <td class="py-2 pl-4 pr-2 font-mono font-bold text-slate-800 whitespace-nowrap"><i class="bi ${isOpen ? 'bi-chevron-down text-emerald-600' : 'bi-chevron-right text-slate-400'} mr-1 text-[10px]"></i>${fmtIsoVi(r.date)}</td>
                                        <td class="py-2 px-2 text-center font-mono whitespace-nowrap"><span class="rounded bg-slate-900 text-amber-300 px-1.5 py-0.5 font-black">${esc(r.sp)}</span> <span class="text-[10px] text-slate-400">${esc(r.g1)}</span></td>
                                        <td class="py-2 px-2 font-mono text-[11px] whitespace-nowrap"><b class="text-blue-800">${(m.ln || []).join(', ')}</b> ${m.lh > 0 ? `<span class="rounded bg-blue-600 text-white px-1.5 py-0.2 text-[10px] font-black">${m.lh} nháy</span>` : '<span class="text-slate-400">0</span>'}</td>
                                        <td class="py-2 px-2 text-center whitespace-nowrap">
                                            ${!m.dk ? '<span class="text-slate-400">—</span>' : (!m.dp ? '<span class="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">NGHỈ</span>' : (m.dh ? `<span class="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">TRÚNG ★ (${m.dk}s)</span>` : `<span class="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600">Trượt (${m.dk}s)</span>`))}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono text-slate-700">${fmtM(st, false, sc)}</td>
                                        <td class="py-2 px-2 text-right font-mono font-black ${pr >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(pr, true, sc)}</td>
                                        <td class="py-2 pl-2 pr-4 text-right font-mono font-bold ${cumVal >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(cumVal, true, sc)}</td>
                                    </tr>
                                    ${detailHtml}
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                ${rows.length > 60 ? `
                    <div class="p-4 text-center border-t border-slate-200 bg-slate-50">
                        <button type="button" data-action="toggle-show-all" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 cursor-pointer">
                            ${state.showAllRows ? 'Thu gọn về 60 kỳ gần nhất' : `Xem toàn bộ ${rows.length} kỳ`}
                        </button>
                    </div>
                ` : ''}
            </section>
        `;
    }

    function render(preserveScroll = false) {
        const root = document.getElementById('loDePortfolioRoot');
        if (!root || !state.data) return;
        const savedY = preserveScroll ? window.scrollY : null;
        root.innerHTML = [
            renderHero(state.data),
            renderLivePortfolio(state.data),
            renderComparisonTable(state.data),
            renderSmoothnessGrids(state.data),
            renderLedger(state.data)
        ].join('');
        bindEvents();
        if (savedY !== null) window.scrollTo(0, savedY);
    }

    function bindEvents() {
        const root = document.getElementById('loDePortfolioRoot');
        if (!root) return;
        root.querySelectorAll('[data-action="set-mode"]').forEach(el => {
            el.addEventListener('click', () => {
                const m = el.getAttribute('data-mode');
                if (m && m !== state.activeMode) { state.activeMode = m; render(true); }
            });
        });
        root.querySelectorAll('[data-action="set-scale"]').forEach(el => {
            el.addEventListener('click', () => {
                const sc = parseFloat(el.getAttribute('data-scale')) || 1.0;
                if (sc !== state.budgetScale) { state.budgetScale = sc; render(true); }
            });
        });
        root.querySelectorAll('[data-action="set-lorate"]').forEach(el => {
            el.addEventListener('click', () => {
                const rt = parseInt(el.getAttribute('data-rate'), 10) || 22;
                if (rt !== state.loRate) { state.loRate = rt; render(true); }
            });
        });
        root.querySelectorAll('[data-action="set-preset"]').forEach(el => {
            el.addEventListener('click', () => { applyPreset(el.getAttribute('data-preset')); state.showAllRows = false; render(true); });
        });
        root.querySelectorAll('[data-action="toggle-row"]').forEach(el => {
            el.addEventListener('click', () => {
                const dt = el.getAttribute('data-date'); if (!dt) return;
                if (state.expandedDates.has(dt)) state.expandedDates.delete(dt); else state.expandedDates.add(dt);
                render(true);
            });
        });
        const expBtn = root.querySelector('[data-action="toggle-expand-all"]');
        if (expBtn) expBtn.addEventListener('click', () => { state.expandAll = !state.expandAll; render(true); });
        const showBtn = root.querySelector('[data-action="toggle-show-all"]');
        if (showBtn) showBtn.addEventListener('click', () => { state.showAllRows = !state.showAllRows; render(true); });

        const fInp = document.getElementById('ldpFromDate'), tInp = document.getElementById('ldpToDate');
        if (fInp) fInp.addEventListener('change', () => { state.ledgerPreset = 'custom'; state.fromDate = fInp.value; render(true); });
        if (tInp) tInp.addEventListener('change', () => { state.ledgerPreset = 'custom'; state.toDate = tInp.value; render(true); });

        const mode = state.data?.today?.modes?.[state.activeMode];
        const sc = state.budgetScale;
        const copyLo = root.querySelector('[data-action="copy-lo"]');
        if (copyLo && mode) copyLo.addEventListener('click', () => {
            const txt = (mode.loTicket.allocations || []).map(a => `${a.num} x ${(a.pts * sc).toFixed(1)}đ`).join(' | ');
            copyText(`LÔ ${fmtIsoVi(state.data.targetDate)}: ${txt}`, 'Đã sao chép Vé Lô!');
        });
        const copyDe = root.querySelector('[data-action="copy-de"]');
        if (copyDe && mode) copyDe.addEventListener('click', () => {
            const txt = (mode.deTicket.allocations || []).map(a => `${a.num} x ${fmtM(a.stakeM, false, sc)} [${a.tier === 'CORE' ? 'LÕI' : (a.tier === 'SAT' ? 'VT' : 'ĐỆM')}]`).join(' | ');
            copyText(`ĐỀ ${fmtIsoVi(state.data.targetDate)}: ${txt}`, 'Đã sao chép Vé Đề!');
        });
        const copyAll = root.querySelector('[data-action="copy-all"]');
        if (copyAll && mode) copyAll.addEventListener('click', () => {
            const loTxt = (mode.loTicket.allocations || []).map(a => `${a.num} x ${(a.pts * sc).toFixed(1)}đ`).join(' | ');
            const deTxt = mode.deTicket.played ? (mode.deTicket.allocations || []).map(a => `${a.num} x ${fmtM(a.stakeM, false, sc)}`).join(' | ') : 'TẠM NGHỈ';
            copyText(`KỲ ${fmtIsoVi(state.data.targetDate)}\nLÔ: ${loTxt}\nĐỀ: ${deTxt}`, 'Đã sao chép Tổng Hợp Lô + Đề!');
        });
    }

    async function init() {
        const root = document.getElementById('loDePortfolioRoot');
        try {
            const resp = await fetch('/api/lo-de-portfolio');
            const json = await resp.json();
            if (!json || !json.success) throw new Error(json?.error || 'Lỗi tải dữ liệu.');
            state.data = json;
            state.activeMode = json.defaultModeId || 'rp_65_35_p12';
            applyPreset('2026');
            render(false);
        } catch (err) {
            if (root) root.innerHTML = `<div class="bm-card p-8 text-center text-rose-700 font-bold text-sm"><i class="bi bi-exclamation-triangle-fill mr-1"></i>${esc(err.message)}</div>`;
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
