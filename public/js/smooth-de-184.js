/**
 * ĐỀ 3 TRỤC LỢI NHUẬN ĐỀU (1 ĂN 84 · 20 NĂM STRICT PIT) — STANDALONE UI (/smooth-de-184)
 * --------------------------------------------------------------------------------------
 * Giao diện theo dõi riêng biệt cho nghiên cứu Đề 3 Trục (Đầu × Đít × Tổng Nóng Đa Khung EMA):
 *   1. Hero + Chuỗi 7 kỳ gần nhất độ tương phản cao + Nút chuyển nhanh sang /head-tail-chains
 *   2. Bảng Phân Tích Phiên Hôm Nay: Độ tin cậy Đa Khung EMA, Bộ chuyển 6 chế độ, Tỉ lệ vốn 10M/ngày hoặc 1M/ngày (1/10x),
 *      Dàn số đánh (phân tầng LÕI 70% / LÓT 30%), Dải 10 Tổng Nóng Đa Khung & Ma trận 10×10
 *   3. Bảng So Sánh 6 Chế Độ (20 năm Strict-PIT · Tháng/Quý/Năm lãi · Calmar · MaxDD · MaxThua)
 *   4. Phân Rã Lợi Nhuận Theo Từng Năm (2007 → 2026) & Bản Đồ Nhiệt 36 Tháng Gần Nhất
 *   5. Nhật Ký Đối Soát Hàng Ngày Strict-PIT (2024–2026, không thanh cuộn trong, giữ nguyên scrollY khi mở chi tiết)
 */
(function () {
    'use strict';

    const state = {
        data: null,
        activeMode: 'fb50_784m_b20',
        budgetScale: 1.0,      // 1.0 = 10M/ngày chuẩn | 0.1 = 1M/ngày (1/10x)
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
        const el = document.getElementById('sdeToast');
        const txt = document.getElementById('sdeToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.classList.remove('opacity-0', 'translate-y-10');
        setTimeout(() => { el.classList.add('opacity-0', 'translate-y-10'); }, 1800);
    }

    function expandNumbers(heads, tails, sums, extra) {
        const hS = new Set(heads || []);
        const tS = new Set(tails || []);
        const sS = new Set(sums || []);
        const bS = new Set((extra || []).map(x => pad2(x)));
        const excluded = [], bet = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), t = n % 10, str = pad2(n);
            if (hS.has(h) || tS.has(t) || sS.has((h + t) % 10) || bS.has(str)) excluded.push(str);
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
        let played = 0, skipped = 0, wins = 0, losses = 0;
        let stakeSum = 0, pay84Sum = 0, exclSum = 0, kSum = 0, expWinSum = 0, expVarSum = 0;
        let cum84 = 0, peak84 = 0, maxDD84 = 0;
        let curW = 0, maxW = 0, curL = 0, maxL = 0;
        const cumMap = new Map();

        for (const r of asc) {
            const m = r.m?.[modeId];
            if (m && m.played) {
                played++;
                stakeSum += m.s;
                exclSum += m.e;
                kSum += m.k;
                const exp = m.k / 100;
                expWinSum += exp;
                expVarSum += exp * (1 - exp);
                if (m.w) {
                    wins++;
                    pay84Sum += m.s + m.p84;
                    curW++; curL = 0;
                    if (curW > maxW) maxW = curW;
                } else {
                    losses++;
                    curL++; curW = 0;
                    if (curL > maxL) maxL = curL;
                }
                cum84 += m.p84;
                if (cum84 > peak84) peak84 = cum84;
                else if (peak84 - cum84 > maxDD84) maxDD84 = peak84 - cum84;
            } else if (m) {
                skipped++;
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
                played, skipped, wins, losses,
                winRate: Number(winRate.toFixed(2)),
                expWinRate: Number(expWinRate.toFixed(2)),
                liftPct: Number((winRate - expWinRate).toFixed(2)),
                zScore: Number(zScore.toFixed(2)),
                avgExcl: played ? Number((exclSum / played).toFixed(1)) : 0,
                avgK: played ? Number((kSum / played).toFixed(1)) : 0,
                avgStake: played ? Number((stakeSum / played).toFixed(2)) : 0,
                stakeSum: Number(stakeSum.toFixed(1)),
                prof84: Number(prof84.toFixed(1)),
                roi84: Number(roi84.toFixed(2)),
                maxDD84: Number(maxDD84.toFixed(1)),
                maxWinStreak: maxW,
                maxLossStreak: maxL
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
        const sc = state.budgetScale;
        const isPyramid = mode.sizing === 'PYRAMID_3TIER';
        const isLayered = mode.sizing === 'CORE_SAT_70_30' || isPyramid;
        const isFixed = mode.sizing === 'FIXED_BUDGET' || isLayered;
        return `<div class="flex flex-wrap gap-1.5">${allocs.map(a => {
            const isCore = a.tier === 'CORE', isSat = a.tier === 'SAT';
            let cls = 'bg-white text-emerald-900 border-emerald-300';
            let pillCls = 'bg-emerald-100 text-emerald-800';
            let tag = '';
            if (isLayered) {
                if (isCore) { cls = 'bg-emerald-700 text-white border-emerald-800 shadow-xs'; pillCls = 'bg-emerald-900/50 text-amber-200'; tag = 'LÕI'; }
                else if (isSat) { cls = 'bg-teal-50 text-teal-900 border-teal-300'; pillCls = 'bg-teal-100 text-teal-900'; tag = isPyramid ? 'VT' : 'LÓT'; }
                else { cls = 'bg-sky-50 text-sky-900 border-sky-300'; pillCls = 'bg-sky-100 text-sky-900'; tag = 'ĐỆM'; }
            }
            const stText = fmtM(a.stakeM, false, isFixed ? sc : 1.0);
            return `<span class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-black ${cls}" title="Trúng số ${a.num}: lãi ròng ${fmtM(a.winProfit84M, true, isFixed ? sc : 1.0)}">${esc(a.num)}${tag ? `<span class="text-[9px] opacity-80">${tag}</span>` : ''}<span class="rounded px-1 py-0.2 text-[10px] ${pillCls}">${stText}</span></span>`;
        }).join('')}</div>`;
    }

    function renderMatrix10x10(exclHeads, exclTails, exclSums, exclExtra, coreNums, satNums = [], bufNums = [], isPyramid = false) {
        const hS = new Set(exclHeads || []), tS = new Set(exclTails || []), sS = new Set(exclSums || []);
        const bS = new Set((exclExtra || []).map(x => pad2(x)));
        const cS = new Set((coreNums || []).map(x => pad2(x)));
        const vS = new Set((satNums || []).map(x => pad2(x)));
        const dS = new Set((bufNums || []).map(x => pad2(x)));
        const hasCore = cS.size > 0;
        return `
            <div class="overflow-x-auto custom-scrollbar">
                <table class="w-full text-center border-collapse font-mono text-[11px]">
                    <thead>
                        <tr>
                            <th class="p-1 text-[10px] font-sans text-slate-400">Đầu\\Đít</th>
                            ${Array.from({ length: 10 }, (_, t) => `<th class="p-1 ${!isPyramid && tS.has(t) ? 'bg-rose-100 text-rose-700 rounded-t-md font-black' : 'text-slate-500'}">Đít ${t}${!isPyramid && tS.has(t) ? ' ✕' : ''}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${Array.from({ length: 10 }, (_, h) => `
                            <tr>
                                <th class="p-1 text-left whitespace-nowrap ${!isPyramid && hS.has(h) ? 'bg-rose-100 text-rose-700 rounded-l-md font-black' : 'text-slate-600'}">Đầu ${h}${!isPyramid && hS.has(h) ? ' ✕' : ''}</th>
                                ${Array.from({ length: 10 }, (_, t) => {
                                    const num = `${h}${t}`, sum = (h + t) % 10;
                                    let cls = 'bg-emerald-50 text-emerald-900 border-emerald-300 font-black';
                                    let tip = '';
                                    if (isPyramid) {
                                        if (cS.has(num)) { cls = 'bg-emerald-700 text-white border-emerald-800 font-black shadow-xs'; tip = ' title="Tầng 1 LÕI"'; }
                                        else if (vS.has(num)) { cls = 'bg-teal-100 text-teal-950 border-teal-400 font-black'; tip = ' title="Tầng 2 VỆ TINH"'; }
                                        else if (dS.has(num)) { cls = 'bg-sky-100 text-sky-900 border-sky-300 font-bold'; tip = ' title="Tầng 3 ĐỆM LÃI"'; }
                                        else cls = 'bg-rose-50/70 text-rose-300 border-rose-100 line-through';
                                    } else {
                                        const exHT = hS.has(h) || tS.has(t);
                                        const exS = !exHT && sS.has(sum);
                                        const exB = !exHT && !exS && bS.has(num);
                                        if (exHT) cls = 'bg-rose-50 text-rose-400 border-rose-200 line-through';
                                        else if (exS) { cls = 'bg-amber-50 text-amber-700 border-amber-300 line-through font-bold'; tip = ` title="Loại bởi trục Tổng nóng ${sum}"`; }
                                        else if (exB) { cls = 'bg-violet-50 text-violet-700 border-violet-300 line-through font-bold'; tip = ' title="Cắt riêng bởi Top 20 Bayes v2"'; }
                                        else if (hasCore) {
                                            if (cS.has(num)) { cls = 'bg-emerald-600 text-white border-emerald-700 font-black shadow-xs'; tip = ' title="Tầng LÕI (70% ngân sách)"'; }
                                            else { cls = 'bg-teal-50 text-teal-900 border-teal-300 font-bold'; tip = ' title="Tầng LÓT (30% ngân sách)"'; }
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

    function renderHero(d) {
        const recent = d.recentDraws || [];
        const conv = d.today?.conviction || {};
        return `
            <section class="bm-hero p-5 sm:p-6 shadow-md">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="max-w-3xl">
                        <div class="flex flex-wrap items-center gap-2 mb-2">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                                <i class="bi bi-graph-up-arrow"></i> CHUYÊN BIỆT 1 ĂN 84 · 3 TRỤC LỢI NHUẬN ĐỀU (ĐỘC LẬP)
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                                <i class="bi bi-shield-check"></i> 100% STRICT PIT · 20 NĂM (2007–2026) · VƯỢT 80/80 HOÁN VỊ
                            </span>
                        </div>
                        <h1 class="text-xl sm:text-2xl font-black text-white tracking-tight">
                            Hệ Thống Đề 3 Trục Lợi Nhuận Đều (1 Ăn 84) — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                            Giao diện tách riêng cho kiến trúc <strong class="text-white">Đầu × Đít × Tổng Nóng Đa Khung EMA (5/30+7/60+10/90)</strong> kết hợp <strong class="text-emerald-300">Ngân Sách Cố Định 10M/ngày (trần 3.5M/số)</strong> &amp; <strong class="text-cyan-300">Phân Tầng Lõi 70% + Lót 30%</strong>. Nếu bạn muốn theo dõi riêng chuỗi Đầu/Đít thuần (không dùng Tổng), hãy chuyển sang trang <a href="/head-tail-chains" class="text-amber-300 underline font-bold hover:text-amber-200">Chuỗi Đầu Đít Thuần</a>.
                        </p>
                    </div>
                    <div class="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                        <div class="flex flex-wrap gap-2 justify-end">
                            <a href="/lo-de-portfolio" class="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-500/25 hover:bg-emerald-500/35 px-3 py-2 text-xs font-black text-emerald-100 transition">
                                <i class="bi bi-pie-chart-fill"></i>
                                <span>Danh Mục Lô–Đề (18/20 Năm)</span>
                            </a>
                            <a href="/head-tail-chains" class="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 hover:bg-sky-500/30 px-3 py-2 text-xs font-black text-sky-100 transition">
                                <i class="bi bi-diagram-2-fill"></i>
                                <span>Thuần Đầu–Đít</span>
                            </a>
                        </div>
                        <div class="rounded-xl border border-slate-600/80 bg-slate-900/80 px-3.5 py-2 text-right">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Độ Tin Cậy Đa Khung Hôm Nay</div>
                            <div class="font-mono text-sm font-black ${conv.passesTop50 ? 'text-emerald-300' : (conv.passesTop65 ? 'text-amber-300' : 'text-rose-300')}">
                                ${Number(conv.multiSpread || 0).toFixed(2)} <span class="text-[11px] font-bold text-slate-300">(Top ${Math.max(0, Math.round(100 - (conv.percentileRank || 0)))}%)</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 7-DAY HIGH-CONTRAST ONGOING RIBBON -->
                <div class="mt-4 pt-4 border-t border-slate-700/80">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <span class="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                            <i class="bi bi-clock-history mr-1 text-amber-300"></i>7 Kỳ Gần Nhất Làm Đầu Vào (Đầu · Đít · Tổng — T &le; ${fmtIsoVi(d.latestDate)})
                        </span>
                        <span class="text-[11px] font-semibold text-slate-300">
                            Dữ liệu: <b class="text-white font-mono">${fmtIsoVi(d.dataRange?.from)} → ${fmtIsoVi(d.latestDate)}</b> (${(d.dataRange?.totalDraws || 0).toLocaleString('vi-VN')} kỳ)
                        </span>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                        ${recent.map((r, idx) => {
                            const isLast = idx === recent.length - 1;
                            const dayNum = idx + 1;
                            return `
                                <div class="rounded-xl px-2.5 py-2.5 text-center transition ${isLast ? 'htc-day-card-latest' : 'htc-day-card'}">
                                    <div class="flex items-center justify-between text-[10px] font-mono mb-1 ${isLast ? 'text-amber-200 font-bold' : 'text-slate-300'}">
                                        <span>N${dayNum}</span>
                                        <span>${fmtIsoVi(r.date).slice(0, 5)}</span>
                                    </div>
                                    <div class="font-mono text-2xl font-black leading-none tracking-wider ${isLast ? 'text-amber-300' : 'text-white'}">${esc(r.special)}</div>
                                    <div class="mt-2 flex items-center justify-center gap-1 font-mono text-[10px] font-black">
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-head">Đ${r.head}</span>
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-tail">T${r.tail}</span>
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-sum">S${r.sum}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </section>
        `;
    }

    function renderActiveModeLive(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const conv = d.today?.conviction || {};
        const hotSums = d.today?.hotSumsRanking || [];
        const isPyramid = mode.sizing === 'PYRAMID_3TIER';
        const isLayered = mode.sizing === 'CORE_SAT_70_30' || isPyramid;
        const isFixed = mode.sizing === 'FIXED_BUDGET' || isLayered;
        const sc = isFixed ? state.budgetScale : 1.0;
        const s20 = mode.stats20Y || {};
        const s26 = mode.stats2026 || {};

        const statusBadge = mode.played
            ? `<span class="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-black text-white shadow-xs"><i class="bi bi-check-circle-fill"></i> ĐỦ ĐIỀU KIỆN VÀO LỆNH · CÒN ${mode.betCount} SỐ · VỐN ${fmtM(mode.dailyStakeM, false, sc)}</span>`
            : `<span class="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-[11px] font-black text-white shadow-xs"><i class="bi bi-pause-circle-fill"></i> TẠM NGHỈ HÔM NAY (${mode.skipReason === 'HIGH_K' ? `DÀN ${mode.betCount}S > 5S` : 'BIÊN TÁCH THẤP HƠN NGƯỠNG'})</span>`;

        return `
            <section class="bm-card p-5 sm:p-6 space-y-5">
                <!-- MODE SWITCHER & SCALE TOGGLE -->
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">1. Chọn Chế Độ 3 Trục (1 Ăn 84) &amp; Quy Mô Vốn Ngày</div>
                        <h2 class="text-lg font-black text-slate-900 mt-0.5">Phân Tích Dàn Số &amp; Phân Bổ Tiền Kỳ <span class="font-mono text-emerald-700">${fmtIsoVi(d.targetDate)}</span></h2>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1 text-[11px] font-black">
                            <span class="px-2 text-slate-500 font-bold">Mức vốn ngày:</span>
                            <button type="button" data-action="set-scale" data-scale="1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 1 ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}">10M/ngày</button>
                            <button type="button" data-action="set-scale" data-scale="0.1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 0.1 ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}">1M/ngày (1/10x)</button>
                        </div>
                        ${statusBadge}
                    </div>
                </div>

                <!-- 6 MODE PILLS -->
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    ${(d.modesOrder || []).map(m => {
                        const active = m.id === state.activeMode;
                        const mLive = d.today?.modes?.[m.id];
                        const r20 = mLive?.stats20Y?.roi84 ?? 0;
                        const cal = mLive?.stats20Y?.calmarRatio ?? 0;
                        return `
                            <button type="button" data-action="set-mode" data-mode="${esc(m.id)}"
                                class="text-left rounded-xl border px-3.5 py-2.5 cursor-pointer transition ${active ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-emerald-400/50' : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50 hover:border-slate-300'}">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="text-xs font-black truncate">${esc(m.shortName)}</span>
                                    <span class="font-mono text-[11px] font-black shrink-0 ${active ? 'text-emerald-300' : (r20 >= 0 ? 'text-emerald-700' : 'text-rose-600')}">${fmtPct(r20, true, 1)}</span>
                                </div>
                                <div class="mt-1 flex items-center justify-between gap-2 text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}">
                                    <span class="truncate">${esc(m.tagline || '')}</span>
                                    <span class="font-mono shrink-0 ${mLive?.played ? (active ? 'text-amber-300' : 'text-emerald-700 font-bold') : 'text-rose-400'}">${mLive?.played ? `Đánh ${mLive.betCount}s` : 'Nghỉ'} · Cal ${cal.toFixed(2)}</span>
                                </div>
                            </button>
                        `;
                    }).join('')}
                </div>

                <!-- ACTIVE MODE DESCRIPTION + CONVICTION BAR -->
                <div class="rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50/80 via-white to-teal-50/70 p-4 space-y-3">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-2">
                        <div>
                            <div class="text-sm font-black text-slate-900">${esc(mode.name)}</div>
                            <p class="text-xs text-slate-600 mt-1 leading-relaxed">${esc(mode.description)}</p>
                        </div>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-2 border-t border-emerald-100">
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Biên Tách Đa Khung</div>
                            <div class="font-mono text-sm font-black ${conv.passesTop50 ? 'text-emerald-700' : (conv.passesTop65 ? 'text-amber-700' : 'text-rose-700')}">${Number(conv.multiSpread || 0).toFixed(2)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">T50:${Number(conv.thresholdTop50 || 0).toFixed(2)} · T65:${Number(conv.thresholdTop65 || 0).toFixed(2)}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">ROI 20 Năm (1:84)</div>
                            <div class="font-mono text-sm font-black ${s20.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(s20.roi84, true, 1)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">z=${s20.zScore >= 0 ? '+' : ''}${s20.zScore} · Lãi ${fmtM(s20.profit84M, true, sc)}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Độ Đều 20 Năm</div>
                            <div class="font-mono text-sm font-black text-blue-700">${s20.profitableYears84}/${s20.totalYears} năm</div>
                            <div class="text-[10px] text-slate-400 font-mono">20–26: <b>${s20.profitable2020_2026}/${s20.total2020_2026}</b> · Q:${s20.profitableQuartersPct}%</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Rủi Ro / Chuỗi Thua</div>
                            <div class="font-mono text-sm font-black text-slate-900">Cal ${Number(s20.calmarRatio || 0).toFixed(3)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">DD ${fmtM(s20.maxDD84M, false, sc)} · MaxL ${s20.maxLossStreak}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Thực Chiến 2026</div>
                            <div class="font-mono text-sm font-black ${s26.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(s26.roi84, true, 1)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">${s26.wins}/${s26.playedDays} kỳ · ${fmtM(s26.profit84M, true, sc)}</div>
                        </div>
                        <div class="rounded-lg bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Nếu Trúng Hôm Nay</div>
                            <div class="font-mono text-sm font-black text-emerald-700">${mode.betCount ? (mode.minProfitIfWin84M !== mode.profitIfWin84M ? `${fmtM(mode.minProfitIfWin84M, true, sc)}→${fmtM(mode.profitIfWin84M, true, sc)}` : fmtM(mode.profitIfWin84M, true, sc)) : '0M'}</div>
                            <div class="text-[10px] text-slate-400 font-mono">Vốn ${fmtM(mode.dailyStakeM, false, sc)} (${mode.betCount}s${mode.minProfitIfWin84M > 0 ? ' · 100% lãi' : ''})</div>
                        </div>
                    </div>
                </div>

                <!-- SIDE-BY-SIDE BET VS EXCLUDED -->
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <!-- BET ALLOCATION BOX -->
                    <div class="rounded-2xl border-2 ${mode.played ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50'} p-4 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div class="text-xs font-black ${mode.played ? 'text-emerald-900' : 'text-slate-600'}">
                                    <i class="bi bi-cash-coin mr-1"></i>Dàn Số Đánh &amp; Phân Bổ Tiền (${mode.betCount} số · ${fmtM(mode.dailyStakeM, false, sc)})
                                </div>
                                <div class="text-[11px] text-slate-500 mt-0.5">
                                    ${isPyramid ? `Kim Tự Tháp 3 Tầng (${(mode.coreNums || []).length} LÕI đậm · ${(mode.satNums || []).length} VT ngọc · ${(mode.bufNums || []).length} ĐỆM xanh trời) — 100% số trúng đều LÃI RÒNG ${fmtM(mode.minProfitIfWin84M, true, sc)} → ${fmtM(mode.profitIfWin84M, true, sc)}!` : (isLayered ? '70% ngân sách vào LÕI (xanh đậm) + 30% vào LÓT (xanh ngọc) · trần ' + fmtM(3.5, false, sc) + '/số' : (isFixed ? 'Chia đều ngân sách cố định · trần ' + fmtM(3.5, false, sc) + '/số' : 'Đánh phẳng 1M/số (1 Ăn 84)'))}
                                </div>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                <button type="button" data-action="copy-bet" class="rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1.5 text-[11px] font-black text-white cursor-pointer">
                                    <i class="bi bi-clipboard-check mr-1"></i>Copy Dàn
                                </button>
                                <button type="button" data-action="copy-alloc" class="rounded-lg bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-black text-white cursor-pointer">
                                    <i class="bi bi-currency-exchange mr-1"></i>Copy Kèm Tiền
                                </button>
                            </div>
                        </div>
                        ${!mode.played ? `
                            <div class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-800">
                                <i class="bi bi-shield-exclamation mr-1"></i>Chế độ này đang <strong>TẠM NGHỈ</strong> hôm nay để bảo toàn biên lợi nhuận. Dàn tham khảo bên dưới chỉ để theo dõi:
                            </div>
                        ` : ''}
                        ${renderAllocationChips(mode)}
                    </div>

                    <!-- EXCLUDED SUMMARY BOX -->
                    <div class="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-3">
                        <div class="flex items-center justify-between gap-2">
                            <div class="text-xs font-black text-rose-900">
                                <i class="bi bi-slash-circle mr-1"></i>Các Trục Đã Loại Trừ (${mode.excludedCount} số bị loại)
                            </div>
                            <button type="button" data-action="copy-excl" class="rounded-lg border border-rose-300 bg-white hover:bg-rose-50 px-2.5 py-1 text-[11px] font-black text-rose-700 cursor-pointer">
                                <i class="bi bi-clipboard mr-1"></i>Copy ${mode.excludedCount} Số Loại
                            </button>
                        </div>
                        <div class="space-y-2 text-xs">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="w-24 font-bold text-slate-600">Loại ${mode.excludedHeads.length} Đầu:</span>
                                ${mode.excludedHeads.map(h => `<span class="rounded-md bg-blue-100 text-blue-900 border border-blue-200 px-2 py-0.5 font-mono font-black">Đầu ${h}</span>`).join('')}
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="w-24 font-bold text-slate-600">Loại ${mode.excludedTails.length} Đít:</span>
                                ${mode.excludedTails.map(t => `<span class="rounded-md bg-purple-100 text-purple-900 border border-purple-200 px-2 py-0.5 font-mono font-black">Đít ${t}</span>`).join('')}
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="w-24 font-bold text-slate-600">Loại ${mode.excludedSums.length} Tổng:</span>
                                ${mode.excludedSums.map(s => `<span class="rounded-md bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 font-mono font-black">Tổng ${s}</span>`).join('')}
                            </div>
                            ${mode.excludedExtraNums?.length ? `
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <span class="w-24 font-bold text-slate-600">Cắt Bayes 20:</span>
                                    ${mode.excludedExtraNums.map(n => `<span class="rounded-md bg-violet-100 text-violet-900 border border-violet-300 px-2 py-0.5 font-mono font-black">${esc(n)}</span>`).join('')}
                                </div>
                            ` : ''}
                        </div>
                    </div>
                </div>

                <!-- 10-SUM MULTI-SCALE HEAT STRIP -->
                <div class="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div class="text-xs font-black text-amber-900">
                            <i class="bi bi-fire mr-1"></i>Xếp Hạng 10 Tổng Nóng Đa Khung EMA (5/30 + 7/60 + 10/90) — Nóng nhất ở bên trái (ưu tiên loại)
                        </div>
                        <span class="text-[10px] font-bold text-amber-700">Đỏ cam = Tổng bị loại ở chế độ hiện tại (${mode.excludedSums.length} Tổng)</span>
                    </div>
                    <div class="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                        ${hotSums.map(s => {
                            const isEx = (mode.excludedSums || []).includes(s.digit);
                            return `
                                <div class="rounded-lg border px-2 py-1.5 text-center font-mono ${isEx ? 'bg-amber-600 text-white border-amber-700 shadow-xs' : 'bg-white text-slate-700 border-slate-200'}">
                                    <div class="text-[10px] font-sans font-bold ${isEx ? 'text-amber-100' : 'text-slate-400'}">#${s.rank}</div>
                                    <div class="text-sm font-black">T${s.digit}</div>
                                    <div class="text-[10px] font-bold ${isEx ? 'text-white' : (s.heatDiffPct > 0 ? 'text-rose-600' : 'text-emerald-700')}">${s.heatDiffPct > 0 ? '+' : ''}${s.heatDiffPct.toFixed(1)}%</div>
                                    <div class="text-[9px] ${isEx ? 'text-amber-200' : 'text-slate-400'}">Gan ${s.gapDays}N</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- 10x10 MATRIX -->
                <div class="rounded-xl border border-slate-200 bg-white p-4">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div class="text-xs font-black text-slate-800"><i class="bi bi-grid-3x3-gap-fill mr-1 text-emerald-600"></i>Ma Trận 100 Số Đề (00–99) — Kỳ ${fmtIsoVi(d.targetDate)}</div>
                        <div class="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                            <span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-emerald-700"></span>${isPyramid ? 'T1 LÕI' : (isLayered ? 'LÕI 70%' : 'Số Đánh')}</span>
                            ${isPyramid ? '<span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-teal-200 border border-teal-500"></span>T2 VỆ TINH</span><span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-sky-100 border border-sky-400"></span>T3 ĐỆM LÃI</span>' : (isLayered ? '<span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-teal-200 border border-teal-400"></span>LÓT 30%</span>' : '')}
                            ${!isPyramid ? '<span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-rose-100 border border-rose-300"></span>Loại Đầu/Đít</span><span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-amber-100 border border-amber-400"></span>Loại Tổng Nóng</span><span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-violet-100 border border-violet-400"></span>Cắt Bayes 20</span>' : '<span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded bg-rose-50 border border-rose-200"></span>Số Loại (' + mode.excludedCount + 's)</span>'}
                        </div>
                    </div>
                    ${renderMatrix10x10(mode.excludedHeads, mode.excludedTails, mode.excludedSums, mode.excludedExtraNums, mode.coreNums, mode.satNums, mode.bufNums, isPyramid)}
                </div>
            </section>
        `;
    }

    function renderComparisonTable(d) {
        const rows = d.comparisonSummary || [];
        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70">
                    <div class="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">2. Bảng So Sánh Kiểm Toán 20 Năm Strict PIT (2007–2026 · 7.181 Kỳ)</div>
                    <h2 class="text-lg font-black text-slate-900 mt-0.5">Toàn Bộ ${(rows || []).length} Kiến Trúc Đề 3 Trục (Dàn Chặt 3.5s → Tháp Mở Rộng 24s) — 1 Ăn 84</h2>
                    <p class="text-xs text-slate-600 mt-1">Tất cả ${(rows || []).length} chế độ đều vượt <strong>80/80 vòng Hoán vị thời gian</strong> và có <strong>z ≈ 0</strong> trên 40 vòng ngẫu nhiên i.i.d. Các chế độ <strong>Tháp Mở Rộng 12s–24s</strong> phân tầng 3 lớp sao cho <strong>100% số trúng đều có lãi ròng</strong>. Bấm vào dòng bất kỳ để chuyển chế độ.</p>
                </div>
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Chế Độ 3 Trục (1:84)</th>
                                <th class="py-2.5 px-2 text-center">Kỳ Đánh / Dàn TB</th>
                                <th class="py-2.5 px-2 text-center">Trúng vs Kỳ Vọng (z)</th>
                                <th class="py-2.5 px-2 text-right">ROI 20N (1:84)</th>
                                <th class="py-2.5 px-2 text-right">Lãi 20N</th>
                                <th class="py-2.5 px-2 text-center">Tháng / Quý Lãi</th>
                                <th class="py-2.5 px-2 text-center">Năm Lãi (20–26)</th>
                                <th class="py-2.5 px-2 text-center">Calmar / MaxDD</th>
                                <th class="py-2.5 px-2 text-center">Max Thua</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">ROI 2026</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${rows.map(r => {
                                const s20 = r.stats20Y || {}, s26 = r.stats2026 || {};
                                const active = r.id === state.activeMode;
                                const isFixed = r.sizing === 'FIXED_BUDGET' || r.sizing === 'CORE_SAT_70_30' || r.sizing === 'PYRAMID_3TIER';
                                const sc = isFixed ? state.budgetScale : 1.0;
                                return `
                                    <tr data-action="set-mode" data-mode="${esc(r.id)}" class="cursor-pointer transition ${active ? 'bg-emerald-50/80 font-semibold' : 'hover:bg-slate-50'}">
                                        <td class="py-2.5 pl-4 pr-2">
                                            <div class="font-black text-slate-900 flex items-center gap-1.5">
                                                ${active ? '<span class="h-2 w-2 rounded-full bg-emerald-600 shrink-0"></span>' : ''}
                                                <span>${esc(r.shortName)}</span>
                                            </div>
                                            <div class="text-[10px] text-slate-500">${esc(r.tagline || '')}</div>
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">${s20.playedDays} <span class="text-slate-400">(${s20.coveragePct}%)</span><div class="text-[10px] text-slate-400">~${s20.avgPlayNums}s · ${fmtM(s20.avgDailyStakeM, false, sc)}/N</div></td>
                                        <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap">${s20.winRate.toFixed(2)}% <span class="text-slate-400">vs ${s20.expectedWinRate.toFixed(2)}%</span><div class="text-[10px] font-black text-emerald-700">z = +${s20.zScore.toFixed(2)}</div></td>
                                        <td class="py-2.5 px-2 text-right font-mono font-black ${s20.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(s20.roi84, true, 1)}</td>
                                        <td class="py-2.5 px-2 text-right font-mono font-bold ${s20.profit84M >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(s20.profit84M, true, sc)}</td>
                                        <td class="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">${s20.profitableMonthsPct}% Th<div class="text-[10px] font-bold text-blue-700">${s20.profitableQuartersPct}% Quý</div></td>
                                        <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap"><b>${s20.profitableYears84}/${s20.totalYears}</b><div class="text-[10px] font-black text-emerald-700">20–26: ${s20.profitable2020_2026}/${s20.total2020_2026}</div></td>
                                        <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap"><b>${Number(s20.calmarRatio || 0).toFixed(3)}</b><div class="text-[10px] text-rose-600">DD ${fmtM(s20.maxDD84M, false, sc)}</div></td>
                                        <td class="py-2.5 px-2 text-center font-mono font-bold ${s20.maxLossStreak <= 70 ? 'text-emerald-700' : 'text-slate-700'}">${s20.maxLossStreak} kỳ</td>
                                        <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${s26.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(s26.roi84, true, 1)}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function renderYearlyAndMonthlySmoothness(d) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || {};
        const years = s20.yearlyBreakdown || [];
        const months = s20.recent36Months || [];
        const isFixed = mode.sizing === 'FIXED_BUDGET' || mode.sizing === 'CORE_SAT_70_30' || mode.sizing === 'PYRAMID_3TIER';
        const sc = isFixed ? state.budgetScale : 1.0;

        return `
            <section class="bm-card p-5 sm:p-6 space-y-6">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">3. Kiểm Chứng Độ Đều Theo Năm &amp; Tháng (1 Ăn 84)</div>
                        <h2 class="text-lg font-black text-slate-900 mt-0.5">Phân Rã 20 Năm (2007–2026) &amp; 36 Tháng Gần Nhất — <span class="text-emerald-700">${esc(mode.shortName)}</span></h2>
                    </div>
                    <div class="flex flex-wrap gap-2 text-xs font-mono">
                        <span class="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-black text-emerald-800">${s20.profitableYears84}/${s20.totalYears} năm lãi</span>
                        <span class="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 font-black text-blue-800">${s20.profitableQuartersPct}% quý lãi</span>
                        <span class="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1 font-bold text-slate-700">Max tháng âm liên tiếp: ${s20.maxLossMonths}</span>
                    </div>
                </div>

                <!-- 20-YEAR GRID -->
                <div>
                    <div class="text-xs font-black text-slate-700 mb-2.5"><i class="bi bi-calendar3 mr-1 text-blue-600"></i>Kết Quả Từng Năm (2007 → 2026 · Mức vốn ${isFixed ? (state.budgetScale === 1 ? '10M/ngày' : '1M/ngày') : '1M/số'})</div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2">
                        ${years.map(y => {
                            const pos = y.profit84M > 0;
                            const strong = y.roi84 >= 15;
                            const cls = strong
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : (pos ? 'bg-emerald-50 text-emerald-900 border-emerald-300' : 'bg-rose-50 text-rose-900 border-rose-200');
                            return `
                                <div class="rounded-xl border p-2 text-center font-mono ${cls}">
                                    <div class="text-[11px] font-black">${esc(y.year)}</div>
                                    <div class="text-xs font-black mt-0.5">${fmtPct(y.roi84, true, 1)}</div>
                                    <div class="text-[10px] ${strong ? 'text-emerald-100' : 'opacity-80'}">${fmtM(y.profit84M, true, sc)}</div>
                                    <div class="text-[9px] ${strong ? 'text-emerald-200' : 'opacity-60'}">${y.wins}/${y.played} kỳ</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- 36-MONTH HEATMAP -->
                <div>
                    <div class="text-xs font-black text-slate-700 mb-2.5"><i class="bi bi-grid-fill mr-1 text-emerald-600"></i>Bản Đồ Nhiệt 36 Tháng Gần Nhất (Độ Đều Thực Chiến)</div>
                    <div class="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
                        ${months.map(m => {
                            const pos = m.profit84M > 0;
                            const bigPos = m.roi84 >= 30;
                            const bigNeg = m.roi84 <= -50;
                            const cls = bigPos
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : (pos ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : (bigNeg ? 'bg-rose-200 text-rose-950 border-rose-300' : 'bg-rose-50 text-rose-800 border-rose-200'));
                            return `
                                <div class="rounded-lg border px-1.5 py-1.5 text-center font-mono ${cls}" title="${m.ym}: ${m.wins}/${m.played} kỳ · Vốn ${fmtM(m.stakeM, false, sc)} · Lãi ${fmtM(m.profit84M, true, sc)} (${fmtPct(m.roi84, true, 1)})">
                                    <div class="text-[9px] font-bold opacity-80">${esc(m.ym.slice(2))}</div>
                                    <div class="text-[11px] font-black">${fmtPct(m.roi84, true, 0)}</div>
                                    <div class="text-[9px] opacity-75">${m.wins}/${m.played}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- HONEST RISK NOTE -->
                <div class="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 leading-relaxed">
                    <i class="bi bi-shield-exclamation mr-1 text-amber-700"></i><strong>Lưu Ý Quản Trị Vốn Thực Chiến:</strong> ${esc(d.honestNote || '')}
                </div>
            </section>
        `;
    }

    function renderLedger(d) {
        const mode = d.today?.modes?.[state.activeMode];
        const isFixed = mode && (mode.sizing === 'FIXED_BUDGET' || mode.sizing === 'CORE_SAT_70_30' || mode.sizing === 'PYRAMID_3TIER');
        const sc = isFixed ? state.budgetScale : 1.0;
        const { rows, cumMap, summary } = computeFilteredLedger();
        const visibleRows = state.showAllRows ? rows : rows.slice(0, 90);

        return `
            <section class="bm-card overflow-hidden">
                <div class="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">4. Nhật Ký Đối Soát Hàng Ngày Strict PIT (2024–2026)</div>
                            <h2 class="text-lg font-black text-slate-900 mt-0.5">Đối Soát Từng Kỳ — <span class="text-emerald-700">${esc(mode?.shortName || '')}</span></h2>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            ${[['30d', '30 Kỳ'], ['2026', 'Năm 2026'], ['2025_2026', '2025–2026'], ['all', 'Toàn Bộ (2024–2026)']].map(([k, lbl]) => `
                                <button type="button" data-action="set-preset" data-preset="${k}" class="rounded-lg px-2.5 py-1.5 text-xs font-black cursor-pointer transition ${state.ledgerPreset === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'}">${lbl}</button>
                            `).join('')}
                        </div>
                    </div>

                    <!-- DATE & STATUS FILTERS -->
                    <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div class="flex flex-wrap items-center gap-2">
                            <label class="flex items-center gap-1.5 font-bold text-slate-600">Từ <input type="date" id="sdeFromDate" value="${esc(state.fromDate)}" class="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"></label>
                            <label class="flex items-center gap-1.5 font-bold text-slate-600">Đến <input type="date" id="sdeToDate" value="${esc(state.toDate)}" class="rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs"></label>
                            <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                                ${[['ALL', 'Tất cả'], ['PLAYED', 'Chỉ ngày đánh'], ['SKIPPED', 'Chỉ ngày nghỉ']].map(([k, lbl]) => `
                                    <button type="button" data-action="set-play-filter" data-filter="${k}" class="rounded-md px-2 py-1 text-[11px] font-black cursor-pointer ${state.ledgerPlayFilter === k ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-100'}">${lbl}</button>
                                `).join('')}
                            </div>
                        </div>
                        <button type="button" data-action="toggle-expand-all" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 cursor-pointer">
                            <i class="bi ${state.expandAll ? 'bi-arrows-collapse' : 'bi-arrows-expand'} mr-1"></i>${state.expandAll ? 'Thu gọn chi tiết' : 'Mở rộng chi tiết dàn'}
                        </button>
                    </div>

                    <!-- FILTERED SUMMARY KPIs -->
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Số Kỳ Đánh / Nghỉ</div>
                            <div class="font-mono text-sm font-black text-slate-900">${summary.played} <span class="text-xs font-normal text-slate-400">/ ${summary.skipped} nghỉ</span></div>
                            <div class="text-[10px] text-slate-400 font-mono">Dàn TB: ${summary.avgK}s</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Trúng / Trượt</div>
                            <div class="font-mono text-sm font-black text-emerald-700">${summary.wins} <span class="text-slate-400">/</span> <span class="text-rose-600">${summary.losses}</span></div>
                            <div class="text-[10px] text-slate-400 font-mono">${summary.winRate}% vs ${summary.expWinRate}%</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Tổng Vốn (${isFixed ? (state.budgetScale === 1 ? '10M' : '1M') : '1M/s'})</div>
                            <div class="font-mono text-sm font-black text-slate-900">${fmtM(summary.stakeSum, false, sc)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">TB ${fmtM(summary.avgStake, false, sc)}/kỳ</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Lợi Nhuận (1:84)</div>
                            <div class="font-mono text-sm font-black ${summary.prof84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(summary.prof84, true, sc)}</div>
                            <div class="text-[10px] font-mono font-bold ${summary.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-600'}">ROI ${fmtPct(summary.roi84, true, 1)}</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Max Drawdown</div>
                            <div class="font-mono text-sm font-black text-rose-700">-${fmtM(summary.maxDD84, false, sc)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">z = ${summary.zScore >= 0 ? '+' : ''}${summary.zScore}</div>
                        </div>
                        <div class="rounded-xl bg-white border border-slate-200 p-2.5">
                            <div class="text-[10px] font-bold text-slate-500">Chuỗi Thắng / Thua</div>
                            <div class="font-mono text-sm font-black text-slate-900"><span class="text-emerald-700">${summary.maxWinStreak}W</span> / <span class="text-rose-600">${summary.maxLossStreak}L</span></div>
                            <div class="text-[10px] text-slate-400 font-mono">Đang xem ${rows.length} kỳ</div>
                        </div>
                    </div>
                </div>

                <!-- LEDGER TABLE (NO INNER VERTICAL SCROLL BOX) -->
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                <th class="py-2.5 px-2 text-center">ĐB Thực</th>
                                <th class="py-2.5 px-2 text-center">Biên Tách</th>
                                <th class="py-2.5 px-2">Trục Loại (Đ · T · Tổng)</th>
                                <th class="py-2.5 px-2 text-center">Dàn / Vốn</th>
                                <th class="py-2.5 px-2 text-center">Kết Quả</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ (1:84)</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy Kế</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${visibleRows.map(r => {
                                const m = r.m?.[state.activeMode];
                                if (!m) return '';
                                const isOpen = state.expandAll || state.expandedDates.has(r.date);
                                const cumVal = cumMap.get(r.date) ?? 0;
                                const rowCls = !m.played
                                    ? 'bg-slate-50/70 text-slate-500'
                                    : (m.w ? 'bg-emerald-50/45 hover:bg-emerald-50/80' : 'hover:bg-slate-50');
                                let detailHtml = '';
                                if (isOpen) {
                                    let excluded, bet;
                                    if (Array.isArray(m.bt)) {
                                        bet = m.bt;
                                        const bs = new Set(bet);
                                        excluded = [];
                                        for (let n = 0; n < 100; n++) { const s = pad2(n); if (!bs.has(s)) excluded.push(s); }
                                    } else {
                                        ({ excluded, bet } = expandNumbers(m.h, m.t, m.x, m.b));
                                    }
                                    const coreSet = new Set(m.c || []);
                                    const satSet = new Set(m.sv || []);
                                    const tierDesc = satSet.size
                                        ? ` · ${coreSet.size} LÕI + ${satSet.size} VT + ${Math.max(0, bet.length - coreSet.size - satSet.size)} ĐỆM`
                                        : (coreSet.size ? ` · ${coreSet.size} LÕI + ${bet.length - coreSet.size} LÓT` : '');
                                    detailHtml = `
                                        <tr class="bg-slate-50/90 border-b border-slate-200">
                                            <td colspan="8" class="px-4 py-3 space-y-2.5">
                                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                                    <div class="rounded-xl border border-emerald-200 bg-white p-3">
                                                        <div class="text-[11px] font-black text-emerald-800 mb-1.5">Dàn Số Đánh (${bet.length} số${tierDesc})</div>
                                                        ${renderNumberChips(bet, 'bg-emerald-50 text-emerald-900 border-emerald-300', r.sp, 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-amber-300')}
                                                    </div>
                                                    <div class="rounded-xl border border-rose-200 bg-white p-3">
                                                        <div class="text-[11px] font-black text-rose-800 mb-1.5">Dàn Số Loại Trừ (${excluded.length} số${m.b?.length ? ` · Bayes20 cắt ${m.b.join(',')}` : ''})</div>
                                                        ${renderNumberChips(excluded, 'bg-rose-50 text-rose-700 border-rose-200', r.sp, 'bg-rose-600 text-white border-rose-700 ring-2 ring-amber-300')}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    `;
                                }
                                return `
                                    <tr data-action="toggle-row" data-date="${esc(r.date)}" class="cursor-pointer transition ${rowCls}">
                                        <td class="py-2 pl-4 pr-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                                            <i class="bi ${isOpen ? 'bi-chevron-down text-emerald-600' : 'bi-chevron-right text-slate-400'} mr-1 text-[10px]"></i>${fmtIsoVi(r.date)}
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                            <span class="inline-flex items-center justify-center rounded-md bg-slate-900 text-amber-300 px-2 py-0.5 font-black">${esc(r.sp)}</span>
                                            <span class="ml-1 text-[10px] text-slate-400">S${r.as}</span>
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono text-[11px] text-slate-600">${r.cv != null ? Number(r.cv).toFixed(2) : '-'}</td>
                                        <td class="py-2 px-2 font-mono text-[11px] text-slate-700">
                                            <span class="text-blue-700 font-bold">Đ:${(m.h || []).join('')}</span> ·
                                            <span class="text-purple-700 font-bold">T:${(m.t || []).join('')}</span> ·
                                            <span class="text-amber-700 font-bold">S:${(m.x || []).join('')}</span>
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono whitespace-nowrap">${m.k}s <span class="text-slate-400">(${fmtM(m.s, false, sc)})</span></td>
                                        <td class="py-2 px-2 text-center whitespace-nowrap">
                                            ${!m.played
                                                ? '<span class="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600">NGHỈ</span>'
                                                : (m.w ? '<span class="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black text-white">TRÚNG ★</span>' : '<span class="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black text-rose-700">TRƯỢT</span>')}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono font-black ${!m.played ? 'text-slate-400' : (m.p84 >= 0 ? 'text-emerald-700' : 'text-rose-600')}">${!m.played ? '—' : fmtM(m.p84, true, sc)}</td>
                                        <td class="py-2 pl-2 pr-4 text-right font-mono font-bold ${cumVal >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(cumVal, true, sc)}</td>
                                    </tr>
                                    ${detailHtml}
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                ${rows.length > 90 ? `
                    <div class="p-4 text-center border-t border-slate-200 bg-slate-50">
                        <button type="button" data-action="toggle-show-all" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 cursor-pointer">
                            ${state.showAllRows ? 'Thu gọn về 90 kỳ gần nhất' : `Xem toàn bộ ${rows.length} kỳ trong khoảng lọc`}
                        </button>
                    </div>
                ` : ''}
            </section>
        `;
    }

    function render(preserveScroll = false) {
        const root = document.getElementById('smoothDe184Root');
        if (!root || !state.data) return;
        const savedY = preserveScroll ? window.scrollY : null;
        root.innerHTML = [
            renderHero(state.data),
            renderActiveModeLive(state.data),
            renderComparisonTable(state.data),
            renderYearlyAndMonthlySmoothness(state.data),
            renderLedger(state.data)
        ].join('');
        bindEvents();
        if (savedY !== null) {
            window.scrollTo(0, savedY);
        }
    }

    function copyText(text, label) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => showToast(label));
        } else {
            showToast(label);
        }
    }

    function bindEvents() {
        const root = document.getElementById('smoothDe184Root');
        if (!root) return;

        root.querySelectorAll('[data-action="set-mode"]').forEach(el => {
            el.addEventListener('click', () => {
                const m = el.getAttribute('data-mode');
                if (m && m !== state.activeMode) {
                    state.activeMode = m;
                    render(true);
                }
            });
        });

        root.querySelectorAll('[data-action="set-scale"]').forEach(el => {
            el.addEventListener('click', () => {
                const sc = parseFloat(el.getAttribute('data-scale')) || 1.0;
                if (sc !== state.budgetScale) {
                    state.budgetScale = sc;
                    render(true);
                }
            });
        });

        root.querySelectorAll('[data-action="set-preset"]').forEach(el => {
            el.addEventListener('click', () => {
                applyPreset(el.getAttribute('data-preset'));
                state.showAllRows = false;
                render(true);
            });
        });

        root.querySelectorAll('[data-action="set-play-filter"]').forEach(el => {
            el.addEventListener('click', () => {
                state.ledgerPlayFilter = el.getAttribute('data-filter') || 'ALL';
                render(true);
            });
        });

        root.querySelectorAll('[data-action="toggle-row"]').forEach(el => {
            el.addEventListener('click', () => {
                const dt = el.getAttribute('data-date');
                if (!dt) return;
                if (state.expandedDates.has(dt)) state.expandedDates.delete(dt);
                else state.expandedDates.add(dt);
                render(true);
            });
        });

        const expAllBtn = root.querySelector('[data-action="toggle-expand-all"]');
        if (expAllBtn) {
            expAllBtn.addEventListener('click', () => {
                state.expandAll = !state.expandAll;
                render(true);
            });
        }

        const showAllBtn = root.querySelector('[data-action="toggle-show-all"]');
        if (showAllBtn) {
            showAllBtn.addEventListener('click', () => {
                state.showAllRows = !state.showAllRows;
                render(true);
            });
        }

        const fromInp = document.getElementById('sdeFromDate');
        const toInp = document.getElementById('sdeToDate');
        if (fromInp) {
            fromInp.addEventListener('change', () => {
                state.ledgerPreset = 'custom';
                state.fromDate = fromInp.value;
                render(true);
            });
        }
        if (toInp) {
            toInp.addEventListener('change', () => {
                state.ledgerPreset = 'custom';
                state.toDate = toInp.value;
                render(true);
            });
        }

        const mode = state.data?.today?.modes?.[state.activeMode];
        const isFixed = mode && (mode.sizing === 'FIXED_BUDGET' || mode.sizing === 'CORE_SAT_70_30' || mode.sizing === 'PYRAMID_3TIER');
        const sc = isFixed ? state.budgetScale : 1.0;

        const copyBetBtn = root.querySelector('[data-action="copy-bet"]');
        if (copyBetBtn && mode) {
            copyBetBtn.addEventListener('click', () => {
                copyText((mode.betNumbers || []).join(', '), `Đã sao chép ${mode.betNumbers.length} số đánh!`);
            });
        }
        const copyAllocBtn = root.querySelector('[data-action="copy-alloc"]');
        if (copyAllocBtn && mode) {
            copyAllocBtn.addEventListener('click', () => {
                const txt = (mode.allocations || []).map(a => {
                    const tLbl = mode.sizing === 'PYRAMID_3TIER'
                        ? (a.tier === 'CORE' ? ' [LÕI]' : (a.tier === 'SAT' ? ' [VT]' : ' [ĐỆM]'))
                        : (mode.sizing === 'CORE_SAT_70_30' ? (a.tier === 'CORE' ? ' [LÕI]' : ' [LÓT]') : '');
                    return `${a.num} x ${fmtM(a.stakeM, false, sc)}${tLbl}`;
                }).join(' | ');
                copyText(txt, 'Đã sao chép dàn số kèm tiền!');
            });
        }
        const copyExclBtn = root.querySelector('[data-action="copy-excl"]');
        if (copyExclBtn && mode) {
            copyExclBtn.addEventListener('click', () => {
                copyText((mode.excludedNumbers || []).join(', '), `Đã sao chép ${mode.excludedNumbers.length} số loại trừ!`);
            });
        }
    }

    async function init() {
        const root = document.getElementById('smoothDe184Root');
        try {
            const resp = await fetch('/api/smooth-de-184');
            const json = await resp.json();
            if (!json || !json.success) {
                throw new Error(json?.error || 'Không tải được báo cáo Đề 3 Trục 1:84');
            }
            state.data = json;
            state.activeMode = json.defaultModeId || 'fb50_784m_b20';
            applyPreset('2026');
            render(false);
        } catch (err) {
            if (root) {
                root.innerHTML = `<div class="bm-card p-8 text-center text-rose-700 font-bold text-sm"><i class="bi bi-exclamation-triangle-fill mr-1"></i>${esc(err.message)}</div>`;
            }
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
