/**
 * public/js/combined-linear-5ai.js
 * --------------------------------
 * Giao diện theo dõi hàng ngày + Backtest Strict-PIT 3 năm + Thực chiến Live (>= 2026-08-28)
 * cho mô hình Kết hợp Chuỗi Cơ Bản Tuyến Tính (Không Wrap 9->0) + 5 Trường Phái AI Động.
 * Hiển thị trên /ai-5 (tích hợp chọn Từ ngày - Đến ngày, Lũy kế động, và chi tiết từng số đã đánh).
 */
(() => {
    const root = document.getElementById('combinedLinear5AiMount');
    if (!root) return;

    const state = {
        report: null,
        windowTab: 'liveCombat', // 'threeYears2024_2026' | 'year2026' | 'liveCombat'
        fromDate: null,
        toDate: null,
        tierFilter: 'ALL',
        expandAll: false,
        expandedDates: new Set()
    };

    const esc = (v) => String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const fmtM = (val) => {
        const n = Number(val || 0);
        return `${n > 0 ? '+' : ''}${n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}M`;
    };

    const TIER_UI = {
        SUPER_GOOD: { label: '🔥 CỰC TỐT (1.5X)', badge: 'bg-emerald-600 text-white border-emerald-700', box: 'border-emerald-300 bg-emerald-50/70' },
        GOOD: { label: '✨ TỐT (1.0X)', badge: 'bg-indigo-600 text-white border-indigo-700', box: 'border-indigo-300 bg-indigo-50/60' },
        INSUFFICIENT: { label: '🛡️ CHƯA ĐỦ TÍN HIỆU (0.5X / LỌC)', badge: 'bg-amber-500 text-white border-amber-600', box: 'border-amber-200 bg-amber-50/60' }
    };

    function copyList(nums, label) {
        const text = (nums || []).join(', ');
        if (!text) return;
        navigator.clipboard?.writeText(text).catch(() => {});
        const toast = document.getElementById('toast');
        const msg = document.getElementById('toastMessage');
        if (toast && msg) {
            msg.textContent = `Đã sao chép ${label}: ${text}`;
            toast.classList.remove('translate-y-10', 'opacity-0', 'pointer-events-none');
            setTimeout(() => toast.classList.add('translate-y-10', 'opacity-0', 'pointer-events-none'), 2200);
        }
    }

    function renderLoading() {
        root.innerHTML = `
            <div class="bm-card p-6 border border-indigo-200 bg-white/90">
                <div class="flex items-center gap-3 text-sm font-bold text-indigo-700">
                    <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent"></span>
                    Đang tổng hợp mô hình Kết hợp Chuỗi Cơ Bản Tuyến Tính + 5 AI (Backtest 3 năm, Thực chiến & Dự đoán hàng ngày)...
                </div>
            </div>
        `;
    }

    function renderTodayBox(rep) {
        const tp = rep.todayPrediction || {};
        const ls = tp.linearSignal || {};
        const tUi = TIER_UI[ls.tier] || TIER_UI.INSUFFICIENT;
        const loBoost = tp.lo5AiBoost || {};
        const loGated = tp.lo5AiGated || {};
        const loSmart = tp.lo5AiSmart || {};
        const deLin = tp.deLinFilter || {};
        const deCore = tp.deCore5Ai || [];

        return `
            <div class="rounded-2xl border-2 ${tUi.box} p-4 sm:p-5 space-y-4">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
                    <div>
                        <div class="flex flex-wrap items-center gap-2 mb-1">
                            <span class="rounded-full border px-3 py-0.5 text-[11px] font-black shadow-2xs ${tUi.badge}">${tUi.label}</span>
                            <span class="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-mono font-bold text-white">Kỳ dự đoán: ${esc(tp.targetDate)} (Từ ${esc(tp.sourceDataDate)})</span>
                            <span class="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">Điểm Tuyến Tính: ${ls.score ?? 0}đ · Chạm/Sát KL: ${ls.atOrNearRecordCount ?? 0}</span>
                        </div>
                        <h3 class="text-base sm:text-lg font-black text-slate-900">
                            Dự Đoán Hàng Ngày Kết Hợp Chuỗi Cơ Bản Tuyến Tính + 5 AI (Strict PIT)
                        </h3>
                        <div class="mt-1 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                            ${(ls.topStreaks || []).slice(0, 4).map(s => `<span class="rounded-lg bg-white/90 border border-slate-200 px-2 py-0.5 font-semibold">${esc(s.title)} (<strong>${s.length}/${s.pitRecord || '-'}N</strong>)</span>`).join('')}
                        </div>
                    </div>
                    <button type="button" id="btnCopyCombinedToday" class="shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-black shadow-xs transition">
                        <i class="bi bi-clipboard-check"></i> Copy Bộ Số Kết Hợp
                    </button>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
                    <div class="rounded-2xl border border-rose-200 bg-white p-3.5 space-y-2">
                        <div class="flex items-center justify-between">
                            <span class="font-black text-rose-900">🔥 Lô 5AI Điều Tốc</span>
                            <span class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-black text-rose-800">${esc(loBoost.actionLabel)}</span>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${(loBoost.numbers || []).map(x => `<span class="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 font-mono font-black text-rose-900">${esc(x.number)} <span class="text-[10px] text-rose-600">×${x.weight}</span></span>`).join('') || '<span class="italic text-slate-400">Không có số ≥2 AI</span>'}
                        </div>
                        <p class="text-[11px] text-slate-500">5AI Thuần ≥2 phiếu nhân hệ số tuyến tính (${ls.boostFactor}x).</p>
                    </div>

                    <div class="rounded-2xl border border-indigo-200 bg-white p-3.5 space-y-2">
                        <div class="flex items-center justify-between">
                            <span class="font-black text-indigo-900">⚡ Lô Lọc Ngưỡng / Thông Minh</span>
                            <span class="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-black text-indigo-800">${loGated.played ? 'ĐỦ TÍN HIỆU' : 'TẠM NGHỈ'}</span>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${(loSmart.numbers || []).map(n => `<span class="rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 font-mono font-black text-indigo-900">${esc(n)}</span>`).join('') || '<span class="italic text-slate-400">Nghỉ (giữ vốn)</span>'}
                        </div>
                        <p class="text-[11px] text-slate-500">${esc(loSmart.note || loGated.reason)}</p>
                    </div>

                    <div class="rounded-2xl border border-amber-200 bg-white p-3.5 space-y-2">
                        <div class="flex items-center justify-between">
                            <span class="font-black text-amber-900">💎 Đề Tam Trụ Lọc Tuyến Tính</span>
                            <span class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-900">${(deLin.numbers || []).length} số</span>
                        </div>
                        <div class="flex flex-wrap gap-1">
                            ${(deLin.numbers || []).map(n => `<span class="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] font-black text-amber-950">${esc(n)}</span>`).join('') || '<span class="italic text-slate-400">Trống</span>'}
                        </div>
                        <p class="text-[11px] text-slate-500">Đã lọc bỏ ${(deLin.removedByLinear || []).length} số kẹt áp lực kỷ lục: ${(deLin.removedByLinear || []).join(', ') || 'Không có'}</p>
                    </div>

                    <div class="rounded-2xl border border-purple-200 bg-white p-3.5 space-y-2">
                        <div class="flex items-center justify-between">
                            <span class="font-black text-purple-900">🎯 Đề 5AI Hạt Nhân &amp; Top 2</span>
                            <span class="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-black text-purple-900">Giao thoa</span>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${deCore.map(n => `<span class="rounded-lg border border-purple-300 bg-purple-50 px-2 py-1 font-mono font-black text-purple-950">Đề ${esc(n)}</span>`).join('') || '<span class="text-slate-400 italic">Đề: Nghỉ</span>'}
                            ${(tp.loTop2Borda || []).map(n => `<span class="rounded-lg border border-teal-300 bg-teal-50 px-2 py-1 font-mono font-black text-teal-900">Lô ${esc(n)}</span>`).join('')}
                        </div>
                        <p class="text-[11px] text-slate-500">Tránh 20 số gãy tuyến tính: ${(ls.excludeTop20 || []).slice(0, 10).join(', ')}...</p>
                    </div>
                </div>
            </div>
        `;
    }

    function renderBacktestTable(rep) {
        const w = rep.backtest?.[state.windowTab] || {};
        const defs = [
            ['lo5AiBoost', '🔥 Lô 5AI Điều Tốc Tuyến Tính (1.5x Cực Tốt / 1.0x Tốt / 0.5x Yếu)', 'Lô'],
            ['lo5AiGated', '⚡ Lô 5AI Lọc Ngưỡng Tuyến Tính (Chỉ đánh ngày Tốt & Cực Tốt)', 'Lô'],
            ['lo5AiSmart', '🛡️ Lô 5AI Thông Minh (Ngày Yếu chỉ giữ ≥3 AI)', 'Lô'],
            ['lo5AiBase', '📌 Lô 5AI Thuần Gốc (Đánh đều mọi ngày)', 'Lô'],
            ['deLinFilter', '💎 Đề Tam Trụ Lọc Áp Lực Kỷ Lục Tuyến Tính (~15s)', 'Đề (2026)'],
            ['deCore', '🎯 Đề 5AI Hạt Nhân Giao Thoa', 'Đề (2026)']
        ];
        const winTabs = [
            ['threeYears2024_2026', '📊 Backtest 3 Năm (2024–2026)'],
            ['year2026', '📅 Toàn Niên 2026'],
            ['liveCombat', '🔥 Thực Chiến Live (Từ 28/08/2026)']
        ];

        return `
            <div class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-sm font-black text-slate-900">So Sánh Hiệu Quả Strict-PIT: Backtest Lịch Sử vs Thực Chiến</h4>
                    <div class="flex flex-wrap gap-1.5">
                        ${winTabs.map(([id, lbl]) => `
                            <button type="button" data-comb-win="${id}"
                                class="rounded-xl border px-3 py-1.5 text-xs font-black transition ${state.windowTab === id ? 'bg-slate-900 text-white border-slate-900 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">
                                ${lbl}
                            </button>
                        `).join('')}
                    </div>
                </div>
                <div class="overflow-x-auto rounded-2xl border border-slate-200">
                    <table class="min-w-full text-xs text-left bg-white">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Phương pháp kết hợp</th>
                                <th class="py-2.5 px-2 text-center">Loại</th>
                                <th class="py-2.5 px-2 text-right">Số kỳ chơi</th>
                                <th class="py-2.5 px-2 text-right">Thắng / Kỳ</th>
                                <th class="py-2.5 px-2 text-right">Tỷ lệ lãi (LB95)</th>
                                <th class="py-2.5 px-2 text-right">Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi Ròng</th>
                                <th class="py-2.5 px-2 text-right">ROI</th>
                                <th class="py-2.5 px-3 text-right">MaxDD</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${defs.map(([k, lbl, cat]) => {
                                const s = w[k] || {};
                                const pCls = (s.profitM || 0) >= 0 ? 'text-emerald-700 font-black' : 'text-rose-600 font-bold';
                                return `
                                    <tr class="hover:bg-slate-50">
                                        <td class="py-2.5 px-3 font-bold text-slate-900">${lbl}</td>
                                        <td class="py-2.5 px-2 text-center"><span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">${cat}</span></td>
                                        <td class="py-2.5 px-2 text-right font-mono">${s.days || 0} <span class="text-slate-400">/${s.trackedDays || 0}</span></td>
                                        <td class="py-2.5 px-2 text-right font-mono">${s.wins || 0}/${s.days || 0}</td>
                                        <td class="py-2.5 px-2 text-right font-mono font-bold text-indigo-700">${s.profitableRate || 0}% <span class="text-[10px] text-slate-400">(${s.wilsonLow95 || 0}%)</span></td>
                                        <td class="py-2.5 px-2 text-right font-mono text-slate-600">${(s.stakeM || 0).toLocaleString('vi-VN')}M</td>
                                        <td class="py-2.5 px-2 text-right font-mono ${pCls}">${fmtM(s.profitM || 0)}</td>
                                        <td class="py-2.5 px-2 text-right font-mono font-bold ${(s.roi || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${(s.roi || 0) >= 0 ? '+' : ''}${s.roi || 0}%</td>
                                        <td class="py-2.5 px-3 text-right font-mono text-rose-500">-${s.maxDrawdownM || 0}M</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderChipList(nums = [], hitSet = new Set(), activeCls = 'bg-slate-100 text-slate-700 border-slate-200') {
        if (!nums || !nums.length) return '<span class="text-[11px] italic text-slate-400">Nghỉ (0đ)</span>';
        return nums.map(n => {
            const isHit = hitSet.has(n);
            return `<span class="inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${isHit ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs' : activeCls}">${esc(n)}${isHit ? '✓' : ''}</span>`;
        }).join(' ');
    }

    function renderLedger(rep) {
        const all = rep.ledger || [];
        const dates = all.map(r => r.date).sort();
        const minD = dates[0] || '2025-01-01';
        const maxD = dates[dates.length - 1] || '2026-12-31';
        if (!state.toDate) state.toDate = maxD;
        if (!state.fromDate) state.fromDate = rep.liveStartDate || '2026-08-28';

        const scoped = all.filter(r => {
            if (state.fromDate && r.date < state.fromDate) return false;
            if (state.toDate && r.date > state.toDate) return false;
            if (state.tierFilter !== 'ALL' && r.linearSignal?.tier !== state.tierFilter) return false;
            return true;
        });

        // Dynamic ascending cumulative PnL strictly inside [fromDate, toDate]
        const asc = [...scoped].sort((a, b) => a.date.localeCompare(b.date));
        let cumBoostM = 0, cumGatedM = 0, cumDeM = 0;
        const cumByDate = {};
        for (const r of asc) {
            cumBoostM += Number(r.lo5AiBoost?.profitM || 0);
            cumGatedM += Number(r.lo5AiGated?.profitM || 0);
            cumDeM += Number(r.deLinFilter?.profitM || 0);
            cumByDate[r.date] = {
                cumBoostM: Math.round(cumBoostM * 10) / 10,
                cumGatedM: Math.round(cumGatedM * 10) / 10,
                cumDeM: Math.round(cumDeM * 10) / 10
            };
        }
        const desc = [...asc].reverse();

        return `
            <div class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-black text-slate-800">Nhật Ký Đối Soát Kết Hợp:</span>
                        <label class="flex items-center gap-1 font-bold text-slate-600">Từ
                            <input id="combFromDate" type="date" min="${minD}" max="${maxD}" value="${state.fromDate}"
                                class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800">
                        </label>
                        <label class="flex items-center gap-1 font-bold text-slate-600">Đến
                            <input id="combToDate" type="date" min="${minD}" max="${maxD}" value="${state.toDate}"
                                class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800">
                        </label>
                        <button type="button" data-comb-quick="live" class="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-bold text-emerald-800">Thực chiến 28/08+</button>
                        <button type="button" data-comb-quick="2026" class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700">Cả năm 2026</button>
                        <button type="button" data-comb-quick="30" class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700">30 ngày</button>
                        <button type="button" data-comb-quick="ALL" class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700">Tất cả</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${[
                            ['ALL', 'Tất cả'],
                            ['SUPER_GOOD', 'Cực Tốt'],
                            ['GOOD', 'Tốt'],
                            ['INSUFFICIENT', 'Chưa Đủ']
                        ].map(([id, lbl]) => `
                            <button type="button" data-comb-tier="${id}"
                                class="rounded-lg border px-2 py-1 font-bold ${state.tierFilter === id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}">
                                ${lbl}
                            </button>
                        `).join('')}
                        <button type="button" id="btnCombToggleAll" class="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-bold text-indigo-800">
                            ${state.expandAll ? 'Thu gọn chi tiết' : 'Mở tất cả chi tiết'}
                        </button>
                    </div>
                </div>

                <div class="flex flex-wrap gap-2 text-xs">
                    <span class="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700">${desc.length} kỳ (${state.fromDate} → ${state.toDate})</span>
                    <span class="rounded-lg border ${cumBoostM >= 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'} px-2.5 py-1 font-mono font-black">🔥 Lô Điều Tốc LK: ${fmtM(cumBoostM)}</span>
                    <span class="rounded-lg border ${cumGatedM >= 0 ? 'bg-indigo-50 border-indigo-200 text-indigo-800' : 'bg-rose-50 border-rose-200 text-rose-800'} px-2.5 py-1 font-mono font-black">⚡ Lô Lọc Ngưỡng LK: ${fmtM(cumGatedM)}</span>
                    <span class="rounded-lg border ${cumDeM >= 0 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-rose-50 border-rose-200 text-rose-800'} px-2.5 py-1 font-mono font-black">💎 Đề Lọc Tuyến Tính LK: ${fmtM(cumDeM)}</span>
                </div>

                <div class="overflow-x-auto max-h-[540px] rounded-2xl border border-slate-200">
                    <table class="min-w-full text-xs text-left bg-white border-collapse">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 sticky top-0 z-10 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Ngày</th>
                                <th class="py-2.5 px-2 text-center">ĐB</th>
                                <th class="py-2.5 px-2">Tín Hiệu Tuyến Tính</th>
                                <th class="py-2.5 px-2">🔥 Lô 5AI Điều Tốc (Chi tiết số đánh)</th>
                                <th class="py-2.5 px-2 text-right">Lãi Điều Tốc</th>
                                <th class="py-2.5 px-2">💎 Đề Lọc Tuyến Tính</th>
                                <th class="py-2.5 px-3 text-right">Lũy Kế Điều Tốc</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${desc.slice(0, 120).map(r => {
                                const ls = r.linearSignal || {};
                                const tUi = TIER_UI[ls.tier] || TIER_UI.INSUFFICIENT;
                                const p27Set = new Set(r.prizes27 || []);
                                const spSet = new Set([r.actualSpecial]);
                                const dyn = cumByDate[r.date] || { cumBoostM: 0, cumGatedM: 0, cumDeM: 0 };
                                const isExp = state.expandAll || state.expandedDates.has(r.date);
                                const lb = r.lo5AiBoost || {};
                                const dl = r.deLinFilter || {};

                                const loInline = (lb.numEntries || []).map(x => {
                                    const hit = x.hits > 0;
                                    return `<span class="inline-flex rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${hit ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-rose-50 text-rose-900 border-rose-200'}">${esc(x.n)}<span class="ml-0.5 text-[9px] opacity-75">×${x.weight}</span></span>`;
                                }).join(' ') || '<span class="italic text-slate-400">Nghỉ</span>';

                                const deInline = dl && dl.numbers
                                    ? `${renderChipList(dl.numbers.slice(0, 10), spSet, 'bg-amber-50 text-amber-900 border-amber-200')}${dl.numbers.length > 10 ? ` <span class="text-[10px] font-bold text-slate-500">+${dl.numbers.length - 10}s</span>` : ''}`
                                    : '<span class="text-slate-400">—</span>';

                                const detailRow = isExp ? `
                                    <tr class="bg-slate-50/90">
                                        <td colspan="7" class="p-3.5 space-y-2.5 text-xs border-b border-slate-200">
                                            <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                                <div class="rounded-xl bg-white border border-rose-200 p-2.5 space-y-1.5">
                                                    <div class="font-bold text-rose-900 flex justify-between">
                                                        <span>🔥 Chi tiết Lô 5AI Điều Tốc (${(lb.numbers || []).length}s · Vốn ${lb.stakeM || 0}M)</span>
                                                        <span class="font-mono ${(lb.profitM || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${lb.hits || 0}nh · ${fmtM(lb.profitM || 0)}</span>
                                                    </div>
                                                    <div class="flex flex-wrap gap-1">${(lb.numEntries || []).map(x => `<span class="rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${x.hits > 0 ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-slate-100 text-slate-700 border-slate-200'}">${esc(x.n)} (${x.votes}AI×${ls.boostFactor}=${x.weight})</span>`).join(' ') || 'Nghỉ'}</div>
                                                    <div class="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                                                        Top 2 Borda: <strong>${(r.loTop2 || []).join(', ')}</strong> · Top 6 Borda: ${renderChipList(r.loTop6 || [], p27Set)}
                                                    </div>
                                                </div>
                                                <div class="rounded-xl bg-white border border-amber-200 p-2.5 space-y-1.5">
                                                    <div class="font-bold text-amber-900 flex justify-between">
                                                        <span>💎 Chi tiết Đề Tam Trụ Lọc Tuyến Tính (${(dl?.numbers || []).length}s)</span>
                                                        <span class="font-mono ${(dl?.profitM || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${dl ? fmtM(dl.profitM) : '—'}</span>
                                                    </div>
                                                    <div class="flex flex-wrap gap-1">${renderChipList(dl?.numbers || [], spSet, 'bg-amber-50 text-amber-900 border-amber-200')}</div>
                                                    <div class="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                                                        Bị loại tuyến tính: <span class="font-mono text-rose-600">${(dl?.removedByLinear || []).join(', ') || 'Không có'}</span> · Đề 5AI Hạt Nhân: ${renderChipList(r.deCore?.numbers || [], spSet, 'bg-purple-50 text-purple-900 border-purple-200')}
                                                    </div>
                                                </div>
                                            </div>
                                            <div class="rounded-xl bg-white border border-slate-200 px-3 py-2 text-[11px]">
                                                <span class="font-bold text-slate-500 mr-1">27 Giải (${esc(r.date)}):</span>
                                                ${(r.prizes27 || []).map((n, i) => `<span class="inline-block mr-1 mb-0.5 rounded px-1 font-mono ${i === 0 ? 'bg-slate-900 text-amber-300 font-black' : 'bg-slate-100 text-slate-700'}">${esc(n)}</span>`).join('')}
                                            </div>
                                        </td>
                                    </tr>
                                ` : '';

                                return `
                                    <tr data-comb-row="${esc(r.date)}" class="cursor-pointer hover:bg-indigo-50/40 transition">
                                        <td class="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                            <i class="bi bi-chevron-${isExp ? 'down' : 'right'} text-[10px] text-slate-400 mr-1"></i>${esc(r.date)}
                                            ${r.isLive ? '<span class="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-black text-emerald-800">LIVE</span>' : ''}
                                        </td>
                                        <td class="py-2 px-2 text-center"><span class="inline-flex h-6 min-w-6 items-center justify-center rounded bg-slate-900 px-1.5 font-mono font-black text-amber-300">${esc(r.actualSpecial)}</span></td>
                                        <td class="py-2 px-2 whitespace-nowrap">
                                            <span class="rounded-full border px-2 py-0.5 text-[10px] font-black ${tUi.badge}">${esc(ls.tierLabel)} (${ls.boostFactor}x)</span>
                                        </td>
                                        <td class="py-2 px-2"><div class="flex flex-wrap gap-1">${loInline}</div></td>
                                        <td class="py-2 px-2 text-right font-mono font-black ${(lb.profitM || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${lb.played ? fmtM(lb.profitM) : 'SKIP'}</td>
                                        <td class="py-2 px-2"><div class="flex flex-wrap gap-1">${deInline}</div></td>
                                        <td class="py-2 px-3 text-right font-mono font-black ${dyn.cumBoostM >= 0 ? 'text-blue-700' : 'text-rose-600'}">${fmtM(dyn.cumBoostM)}</td>
                                    </tr>
                                    ${detailRow}
                                `;
                            }).join('') || '<tr><td colspan="7" class="p-6 text-center text-slate-400">Không có kỳ nào trong khoảng ngày đã chọn.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function bindEvents() {
        document.getElementById('btnCopyCombinedToday')?.addEventListener('click', () => {
            const tp = state.report?.todayPrediction;
            if (!tp) return;
            const txt = `=== KẾT HỢP TUYẾN TÍNH + 5AI (${tp.targetDate}) ===\nTín hiệu: ${tp.linearSignal.tierLabel} (${tp.linearSignal.boostFactor}x)\nLô 5AI Điều Tốc: ${tp.lo5AiBoost.flatNumbers.join(', ')}\nĐề Lọc Tuyến Tính: ${tp.deLinFilter.numbers.join(', ')}\nĐề 5AI Hạt Nhân: ${tp.deCore5Ai.join(', ')}`;
            navigator.clipboard?.writeText(txt).catch(() => {});
            copyList([`${tp.targetDate}`], 'trọn bộ Kết hợp Tuyến Tính + 5AI');
        });
        root.querySelectorAll('[data-comb-win]').forEach(b => {
            b.onclick = () => { state.windowTab = b.dataset.combWin; render(); };
        });
        const fEl = document.getElementById('combFromDate');
        const tEl = document.getElementById('combToDate');
        if (fEl) fEl.onchange = (e) => { state.fromDate = e.target.value; render(); };
        if (tEl) tEl.onchange = (e) => { state.toDate = e.target.value; render(); };

        root.querySelectorAll('[data-comb-quick]').forEach(b => {
            b.onclick = () => {
                const dates = (state.report?.ledger || []).map(r => r.date).sort();
                const minD = dates[0] || '2025-01-01';
                const maxD = dates[dates.length - 1] || '2026-12-31';
                const q = b.dataset.combQuick;
                state.toDate = maxD;
                if (q === 'ALL') state.fromDate = minD;
                else if (q === 'live') state.fromDate = state.report?.liveStartDate || '2026-08-28';
                else if (q === '2026') state.fromDate = dates.find(d => d >= '2026-01-01') || minD;
                else {
                    const idx = Math.max(0, dates.length - Number(q));
                    state.fromDate = dates[idx] || minD;
                }
                render();
            };
        });
        root.querySelectorAll('[data-comb-tier]').forEach(b => {
            b.onclick = () => { state.tierFilter = b.dataset.combTier; render(); };
        });
        document.getElementById('btnCombToggleAll')?.addEventListener('click', () => {
            state.expandAll = !state.expandAll;
            render();
        });
        root.querySelectorAll('[data-comb-row]').forEach(tr => {
            tr.onclick = () => {
                const d = tr.dataset.combRow;
                if (state.expandedDates.has(d)) state.expandedDates.delete(d);
                else state.expandedDates.add(d);
                render();
            };
        });
    }

    function render() {
        const rep = state.report;
        if (!rep || !rep.success) return;
        root.innerHTML = `
            <section class="bm-card p-5 sm:p-6 space-y-5 border-2 border-indigo-200">
                ${renderTodayBox(rep)}
                ${renderBacktestTable(rep)}
                ${renderLedger(rep)}
            </section>
        `;
        bindEvents();
    }

    async function load() {
        renderLoading();
        try {
            const res = await fetch('/api/combined-linear-5ai', { cache: 'no-store' });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.error || 'Lỗi tải dữ liệu Kết hợp');
            state.report = json;
            render();
        } catch (err) {
            root.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">Lỗi tải Kết hợp Tuyến Tính + 5AI: ${esc(err.message)}</div>`;
        }
    }

    document.addEventListener('DOMContentLoaded', load);
})();
