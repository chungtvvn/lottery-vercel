/**
 * Basic Linear Streaks & Record Signal Dashboard (UI Module for /records)
 * ----------------------------------------------------------------------
 * Renders:
 *   1. Today's Day Classification Badge (CỰC TỐT / TỐT / CHƯA ĐỦ TÍN HIỆU)
 *      computed strictly linearly without 9->0 / 0->9 circular wrap.
 *   2. Active Ongoing Basic Streaks with PIT Record, ratio %, theoretical break prob, and boundary alerts.
 *   3. 20-Year Strict-PIT Empirical Calibration & Tier Performance (OOS vs 2026).
 *   4. Searchable Historical Record Catalog & Date-Range Audit Ledger ("Từ ngày - Đến ngày" + dynamic Lũy kế).
 */
(() => {
    const mountId = 'basicLinearSignalsMount';
    const root = document.getElementById(mountId);
    if (!root) return;

    const state = {
        report: null,
        fromDate: null,
        toDate: null,
        tierFilter: 'ALL',
        catalogSearch: '',
        activeTab: 'ongoing',
        expandAll: false,
        expandedDates: new Set()
    };

    const esc = (v) => String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const fmtM = (val) => {
        const n = Math.round(Number(val || 0));
        return `${n > 0 ? '+' : ''}${n.toLocaleString('vi-VN')}M`;
    };

    const TIER_STYLES = {
        SUPER_GOOD: {
            badge: 'bg-emerald-600 text-white border-emerald-700',
            card: 'border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70',
            label: '🔥 TÍN HIỆU CỰC TỐT'
        },
        GOOD: {
            badge: 'bg-indigo-600 text-white border-indigo-700',
            card: 'border-indigo-300 bg-gradient-to-br from-indigo-50 via-white to-sky-50/70',
            label: '✨ TÍN HIỆU TỐT'
        },
        INSUFFICIENT: {
            badge: 'bg-amber-500 text-white border-amber-600',
            card: 'border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-slate-50',
            label: '🛡️ CHƯA ĐỦ TÍN HIỆU'
        }
    };

    function renderLoading() {
        root.innerHTML = `
            <div class="glass-card rounded-3xl border border-indigo-200 bg-white/90 p-6 shadow-sm">
                <div class="flex items-center gap-3 text-indigo-700 font-bold text-sm">
                    <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent"></span>
                    Đang tính toán chuỗi cơ bản tuyến tính (không vòng tròn 9→0) & kiểm định Strict-PIT 20 năm...
                </div>
            </div>
        `;
    }

    function renderOngoingTab(sig) {
        const rows = sig.ongoingStreaks || [];
        if (!rows.length) {
            return '<div class="p-6 text-center text-sm text-slate-500">Không có chuỗi cơ bản nào đang diễn ra.</div>';
        }
        return `
            <div class="overflow-x-auto">
                <table class="min-w-full text-left text-xs border-collapse">
                    <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                        <tr>
                            <th class="py-2.5 px-3">Chuỗi cơ bản (Tuyến tính)</th>
                            <th class="py-2.5 px-2">Nhóm</th>
                            <th class="py-2.5 px-2 text-center">Đang dài</th>
                            <th class="py-2.5 px-2 text-center">Kỷ lục PIT</th>
                            <th class="py-2.5 px-2 text-center">% Kỷ lục</th>
                            <th class="py-2.5 px-2 text-center">XS Gãy LT</th>
                            <th class="py-2.5 px-2">Trạng thái tiếp nối</th>
                            <th class="py-2.5 px-3 text-right">Điểm</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                        ${rows.slice(0, 24).map(s => {
                            const pct = Math.round((s.ratioToRecord || 0) * 100);
                            const barColor = s.isLinearBoundary
                                ? 'bg-slate-400'
                                : (pct >= 100 ? 'bg-rose-600' : (pct >= 75 ? 'bg-amber-500' : 'bg-indigo-500'));
                            const levelBadge = s.isLinearBoundary
                                ? '<span class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">Chạm biên tuyến tính (0 số)</span>'
                                : (s.recordLevel === 'AT_OR_ABOVE_RECORD'
                                    ? '<span class="rounded bg-rose-100 border border-rose-300 px-1.5 py-0.5 text-[10px] font-black text-rose-800">CHẠM KỶ LỤC</span>'
                                    : (s.recordLevel === 'NEAR_RECORD'
                                        ? '<span class="rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-black text-amber-800">SÁT KỶ LỤC</span>'
                                        : (s.pts > 0 ? '<span class="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">Đáng chú ý</span>' : '')));
                            return `
                                <tr class="hover:bg-slate-50/80">
                                    <td class="py-2.5 px-3 font-bold text-slate-900">
                                        <div>${esc(s.title)}</div>
                                        <div class="text-[10px] font-mono text-slate-400 mt-0.5">Chuỗi gần nhất: ${(s.recentValues || []).join(' → ')}</div>
                                    </td>
                                    <td class="py-2.5 px-2 whitespace-nowrap">
                                        <span class="rounded-lg bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">${esc(s.category)}</span>
                                    </td>
                                    <td class="py-2.5 px-2 text-center font-mono font-black text-slate-900">${s.length}N</td>
                                    <td class="py-2.5 px-2 text-center font-mono font-bold text-indigo-700">${s.pitRecord || '--'}N</td>
                                    <td class="py-2.5 px-2 text-center">
                                        <div class="font-mono font-bold text-slate-700">${pct}%</div>
                                        <div class="mt-0.5 h-1.5 w-16 mx-auto rounded-full bg-slate-100 overflow-hidden">
                                            <div class="h-full ${barColor}" style="width:${Math.min(100, pct)}%"></div>
                                        </div>
                                    </td>
                                    <td class="py-2.5 px-2 text-center font-mono font-bold text-emerald-700">${((s.pBreakTheoretical || 0) * 100).toFixed(0)}%</td>
                                    <td class="py-2.5 px-2 text-[11px] text-slate-600">
                                        ${levelBadge}
                                        <div class="mt-0.5">${esc(s.currentState)} (${s.contNums?.length || 0} số nối)</div>
                                    </td>
                                    <td class="py-2.5 px-3 text-right font-mono font-black ${s.pts >= 2 ? 'text-emerald-700' : 'text-slate-700'}">+${s.pts}</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderResearchTab(rep) {
        const hr = rep.historicalResearch || {};
        const cal = hr.calibrationByRecordLevel || [];
        const oos = hr.tierSummaryOOS || {};
        const y26 = hr.tierSummary2026 || {};
        const tierCards = [
            ['SUPER_GOOD', '🔥 Cực Tốt', 'border-emerald-300 bg-emerald-50/60'],
            ['GOOD', '✨ Tốt', 'border-indigo-300 bg-indigo-50/60'],
            ['INSUFFICIENT', '🛡️ Chưa Đủ Tín Hiệu', 'border-amber-200 bg-amber-50/60']
        ];

        return `
            <div class="p-4 space-y-5">
                <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    ${tierCards.map(([k, label, cls]) => {
                        const o = oos[k] || {};
                        const c = y26[k] || {};
                        return `
                            <div class="rounded-2xl border p-4 ${cls}">
                                <div class="text-xs font-black text-slate-900">${label}</div>
                                <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
                                    <div class="rounded-xl bg-white/80 p-2.5 border border-slate-100">
                                        <div class="text-[10px] font-bold text-slate-400 uppercase">20 Năm OOS (${o.days || 0}N)</div>
                                        <div class="font-mono font-black text-slate-900 mt-0.5">64s: ${o.hit64Rate || 0}%</div>
                                        <div class="text-[10px] text-slate-500">LB95: ${o.hit64LB95 || 0}% · 50s: ${o.hit50Rate || 0}%</div>
                                    </div>
                                    <div class="rounded-xl bg-white/80 p-2.5 border border-slate-100">
                                        <div class="text-[10px] font-bold text-indigo-500 uppercase">Năm 2026 (${c.days || 0}N)</div>
                                        <div class="font-mono font-black text-indigo-900 mt-0.5">64s: ${c.hit64Rate || 0}%</div>
                                        <div class="text-[10px] text-slate-500">LB95: ${c.hit64LB95 || 0}% · 70s: ${c.hit70Rate || 0}%</div>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>

                <div>
                    <h4 class="text-xs font-black uppercase tracking-wider text-slate-600 mb-2">
                        Kiểm định Xác suất Gãy Chuỗi Strict-PIT so với Kỳ vọng Lý thuyết (${hr.oosDays || 0} ngày)
                    </h4>
                    <div class="overflow-x-auto rounded-2xl border border-slate-200">
                        <table class="min-w-full text-xs text-left">
                            <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                                <tr>
                                    <th class="py-2.5 px-3">Ngưỡng tín hiệu chuỗi</th>
                                    <th class="py-2.5 px-3 text-right">Số mẫu (Strict PIT)</th>
                                    <th class="py-2.5 px-3 text-right">Gãy Thực Tế</th>
                                    <th class="py-2.5 px-3 text-right">Gãy Lý Thuyết</th>
                                    <th class="py-2.5 px-3 text-right">Wilson 95% LB</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 bg-white">
                                ${cal.map(row => `
                                    <tr>
                                        <td class="py-2 px-3 font-bold text-slate-800">${esc(row.label)}</td>
                                        <td class="py-2 px-3 text-right font-mono">${(row.samples || 0).toLocaleString('vi-VN')}</td>
                                        <td class="py-2 px-3 text-right font-mono font-black text-emerald-700">${row.observedBreakPct}%</td>
                                        <td class="py-2 px-3 text-right font-mono text-slate-600">${row.theoreticalBreakPct}%</td>
                                        <td class="py-2 px-3 text-right font-mono text-indigo-700">${row.wilson95LowerPct}%</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    }

    function renderCatalogTab(rep) {
        const q = (state.catalogSearch || '').trim().toLowerCase();
        const rows = (rep.recordCatalog || []).filter(r => !q || (r.title + ' ' + r.category).toLowerCase().includes(q));
        return `
            <div class="p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-xs font-bold text-slate-600">Tổng hợp kỷ lục tuyến tính 20+ năm (không nối 9→0 / 0→9) — ${rows.length} dạng</span>
                    <input id="blsCatalogSearch" type="text" value="${esc(state.catalogSearch)}" placeholder="Tìm Đầu, Đít, Tiến đều, So le..."
                        class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500">
                </div>
                <div class="overflow-x-auto max-h-[380px] rounded-2xl border border-slate-200">
                    <table class="min-w-full text-xs text-left">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 sticky top-0 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Dạng chuỗi cơ bản</th>
                                <th class="py-2.5 px-2">Nhóm</th>
                                <th class="py-2.5 px-2 text-center">Kỷ lục Lịch sử</th>
                                <th class="py-2.5 px-2 text-center">Ngày lập KL</th>
                                <th class="py-2.5 px-2 text-center">Hiện tại</th>
                                <th class="py-2.5 px-3 text-right">Tỷ lệ gãy sau ≥2N</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 bg-white">
                            ${rows.slice(0, 80).map(r => `
                                <tr class="hover:bg-slate-50">
                                    <td class="py-2 px-3 font-bold text-slate-900">${esc(r.title)}</td>
                                    <td class="py-2 px-2 text-slate-600">${esc(r.category)}</td>
                                    <td class="py-2 px-2 text-center font-mono font-black text-indigo-700">${r.maxLength}N</td>
                                    <td class="py-2 px-2 text-center font-mono text-slate-500">${esc(r.maxDate || '--')}</td>
                                    <td class="py-2 px-2 text-center font-mono font-bold ${r.currentLength > 0 ? 'text-emerald-700' : 'text-slate-300'}">${r.currentLength > 0 ? `${r.currentLength}N` : '—'}</td>
                                    <td class="py-2 px-3 text-right font-mono text-slate-700">${r.empiricalBreakRate !== null ? `${(r.empiricalBreakRate * 100).toFixed(1)}% (${r.empiricalSamples}m)` : '--'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderLedgerTab(rep) {
        const all = rep.settledLedger || [];
        const dates = all.map(r => r.date).sort();
        const minDate = dates[0] || '2026-01-01';
        const maxDate = dates[dates.length - 1] || '2026-12-31';
        if (!state.toDate) state.toDate = maxDate;
        if (!state.fromDate) state.fromDate = dates.find(d => d >= '2026-01-01') || minDate;

        const filteredRange = all.filter(r => {
            if (state.fromDate && r.date < state.fromDate) return false;
            if (state.toDate && r.date > state.toDate) return false;
            if (state.tierFilter !== 'ALL' && r.tier !== state.tierFilter) return false;
            return true;
        });

        // Dynamic cumulative strictly inside [fromDate, toDate] ascending
        const asc = [...filteredRange].sort((a, b) => a.date.localeCompare(b.date));
        let cum50M = 0;
        let cum64M = 0;
        let wins50 = 0;
        let wins64 = 0;
        const cumByDate = {};
        for (const r of asc) {
            cum50M += Number(r.profit50M || 0);
            cum64M += Number(r.profit64M || 0);
            if (r.hit50) wins50++;
            if (r.hit64) wins64++;
            cumByDate[r.date] = { cum50M, cum64M };
        }
        const desc = [...asc].reverse();

        return `
            <div class="p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-xs">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-extrabold text-indigo-900">Chọn khoảng ngày đối soát:</span>
                        <label class="flex items-center gap-1 font-bold text-slate-600">Từ
                            <input type="date" id="blsFromDate" min="${minDate}" max="${maxDate}" value="${state.fromDate}"
                                class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800">
                        </label>
                        <label class="flex items-center gap-1 font-bold text-slate-600">Đến
                            <input type="date" id="blsToDate" min="${minDate}" max="${maxDate}" value="${state.toDate}"
                                class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800">
                        </label>
                        <button type="button" data-bls-quick="7" class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50">7 ngày</button>
                        <button type="button" data-bls-quick="30" class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50">30 ngày</button>
                        <button type="button" data-bls-quick="2026" class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50">Năm 2026</button>
                        <button type="button" data-bls-quick="ALL" class="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50">Toàn bộ</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${[
                            ['ALL', 'Tất cả'],
                            ['SUPER_GOOD', 'Cực Tốt'],
                            ['GOOD', 'Tốt'],
                            ['INSUFFICIENT', 'Chưa Đủ']
                        ].map(([id, lbl]) => `
                            <button type="button" data-bls-tier="${id}"
                                class="rounded-lg px-2.5 py-1 font-bold border ${state.tierFilter === id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}">
                                ${lbl}
                            </button>
                        `).join('')}
                        <button type="button" id="btnBlsToggleAll"
                            class="rounded-lg px-2.5 py-1 font-bold border border-indigo-200 bg-indigo-50 text-indigo-800">
                            ${state.expandAll ? 'Thu gọn số' : 'Mở tất cả số'}
                        </button>
                    </div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                        <div class="text-[10px] font-bold uppercase text-slate-500">Số kỳ trong khoảng</div>
                        <div class="font-mono text-base font-black text-slate-900">${desc.length} ngày</div>
                    </div>
                    <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                        <div class="text-[10px] font-bold uppercase text-slate-500">Trúng Dàn 64s Giữ</div>
                        <div class="font-mono text-base font-black text-indigo-700">${wins64}/${desc.length} (${desc.length ? ((wins64 / desc.length) * 100).toFixed(1) : 0}%)</div>
                    </div>
                    <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                        <div class="text-[10px] font-bold uppercase text-slate-500">Lũy kế 64s (Trong khoảng)</div>
                        <div class="font-mono text-base font-black ${cum64M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(cum64M)}</div>
                    </div>
                    <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                        <div class="text-[10px] font-bold uppercase text-slate-500">Trúng 50s · Lũy kế 50s</div>
                        <div class="font-mono text-sm font-black ${cum50M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${wins50}/${desc.length} · ${fmtM(cum50M)}</div>
                    </div>
                </div>

                <div class="overflow-x-auto max-h-[380px] rounded-2xl border border-slate-200">
                    <table class="min-w-full text-xs text-left">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 sticky top-0 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Ngày</th>
                                <th class="py-2.5 px-2 text-center">GĐB</th>
                                <th class="py-2.5 px-2">Tín Hiệu Ngày</th>
                                <th class="py-2.5 px-2 text-center">Điểm</th>
                                <th class="py-2.5 px-2">Chuỗi Tiêu Biểu</th>
                                <th class="py-2.5 px-2 text-center">Dàn 64s / 50s</th>
                                <th class="py-2.5 px-3 text-right">Lũy Kế 64s</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 bg-white">
                            ${desc.slice(0, 120).map(r => {
                                const st = TIER_STYLES[r.tier] || TIER_STYLES.INSUFFICIENT;
                                const dyn = cumByDate[r.date] || { cum64M: 0, cum50M: 0 };
                                const isExp = state.expandAll || state.expandedDates.has(r.date);
                                const renderChips = (arr = [], isExclude = false) => arr.map(n => {
                                    const isAct = n === r.actualSpecial;
                                    const cls = isAct
                                        ? (isExclude ? 'bg-rose-600 text-white border-rose-700 font-black' : 'bg-emerald-600 text-white border-emerald-700 font-black')
                                        : (isExclude ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-100 text-slate-700 border-slate-200');
                                    return `<span class="inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] ${cls}">${esc(n)}</span>`;
                                }).join(' ');

                                const detailRow = isExp ? `
                                    <tr class="bg-slate-50/90 border-b border-slate-200">
                                        <td colspan="7" class="p-3 space-y-2 text-[11px]">
                                            <div><strong class="text-indigo-900">Dàn 50 số giữ (${(r.keep50 || []).length}s):</strong> <span class="flex flex-wrap gap-1 mt-1">${renderChips(r.keep50 || [], false)}</span></div>
                                            <div><strong class="text-emerald-900">Dàn 64 số giữ (${(r.keep64 || []).length}s):</strong> <span class="flex flex-wrap gap-1 mt-1">${renderChips(r.keep64 || [], false)}</span></div>
                                            <div><strong class="text-rose-800">36 số loại áp lực tuyến tính:</strong> <span class="flex flex-wrap gap-1 mt-1">${renderChips(r.exclude36 || [], true)}</span></div>
                                        </td>
                                    </tr>
                                ` : '';

                                return `
                                    <tr data-bls-row="${esc(r.date)}" class="cursor-pointer hover:bg-slate-50">
                                        <td class="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                            <i class="bi bi-chevron-${isExp ? 'down' : 'right'} text-[10px] text-slate-400 mr-1"></i>${esc(r.date)}
                                        </td>
                                        <td class="py-2 px-2 text-center"><span class="inline-flex h-6 min-w-6 items-center justify-center rounded bg-slate-900 px-1.5 font-mono font-black text-white">${esc(r.actualSpecial)}</span></td>
                                        <td class="py-2 px-2 whitespace-nowrap"><span class="rounded-full px-2 py-0.5 text-[10px] font-black ${st.badge}">${esc(r.tierLabel)}</span></td>
                                        <td class="py-2 px-2 text-center font-mono font-bold text-slate-700">${r.signalScore}</td>
                                        <td class="py-2 px-2 text-slate-600">${esc(r.topSignalTitle)} (${r.topSignalLength}/${r.topSignalRecord || '-'})</td>
                                        <td class="py-2 px-2 text-center whitespace-nowrap">
                                            <span class="rounded px-1.5 py-0.5 text-[10px] font-bold ${r.hit64 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-50 text-rose-600'}">64s:${r.hit64 ? '✓' : '✗'}</span>
                                            <span class="ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${r.hit50 ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-500'}">50s:${r.hit50 ? '✓' : '✗'}</span>
                                        </td>
                                        <td class="py-2 px-3 text-right font-mono font-black ${dyn.cum64M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(dyn.cum64M)}</td>
                                    </tr>
                                    ${detailRow}
                                `;
                            }).join('') || '<tr><td colspan="7" class="p-6 text-center text-slate-400">Không có dữ liệu trong khoảng ngày này.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function bindEvents() {
        root.querySelectorAll('[data-bls-tab]').forEach(btn => {
            btn.onclick = () => {
                state.activeTab = btn.dataset.blsTab;
                render();
            };
        });
        const catInp = document.getElementById('blsCatalogSearch');
        if (catInp) {
            catInp.oninput = (e) => {
                state.catalogSearch = e.target.value;
                render();
            };
        }
        const fromInp = document.getElementById('blsFromDate');
        const toInp = document.getElementById('blsToDate');
        if (fromInp) fromInp.onchange = (e) => { state.fromDate = e.target.value; render(); };
        if (toInp) toInp.onchange = (e) => { state.toDate = e.target.value; render(); };

        root.querySelectorAll('[data-bls-quick]').forEach(btn => {
            btn.onclick = () => {
                const dates = (state.report?.settledLedger || []).map(r => r.date).sort();
                const minD = dates[0] || '2025-01-01';
                const maxD = dates[dates.length - 1] || '2026-12-31';
                const q = btn.dataset.blsQuick;
                state.toDate = maxD;
                if (q === 'ALL') state.fromDate = minD;
                else if (q === '2026') state.fromDate = dates.find(d => d >= '2026-01-01') || minD;
                else {
                    const days = Number(q);
                    const d = new Date(`${maxD}T00:00:00Z`);
                    d.setUTCDate(d.getUTCDate() - (days - 1));
                    state.fromDate = d.toISOString().slice(0, 10);
                }
                render();
            };
        });

        root.querySelectorAll('[data-bls-tier]').forEach(btn => {
            btn.onclick = () => {
                state.tierFilter = btn.dataset.blsTier;
                render();
            };
        });
        document.getElementById('btnBlsToggleAll')?.addEventListener('click', () => {
            state.expandAll = !state.expandAll;
            render();
        });
        root.querySelectorAll('[data-bls-row]').forEach(tr => {
            tr.onclick = () => {
                const d = tr.dataset.blsRow;
                if (state.expandedDates.has(d)) state.expandedDates.delete(d);
                else state.expandedDates.add(d);
                render();
            };
        });
    }

    function render() {
        const rep = state.report;
        if (!rep || !rep.success) return;
        const sig = rep.todaySignal || {};
        const style = TIER_STYLES[sig.tier] || TIER_STYLES.INSUFFICIENT;

        const tabs = [
            ['ongoing', `Chuỗi Đang Diễn Ra (${sig.activeCount || 0})`],
            ['research', 'Nghiên Cứu Kỷ Lục 20 Năm'],
            ['catalog', `Bảng Kỷ Lục (${(rep.recordCatalog || []).length})`],
            ['ledger', 'Nhật Ký Đối Soát Theo Ngày']
        ];

        let tabHtml = '';
        if (state.activeTab === 'ongoing') tabHtml = renderOngoingTab(sig);
        else if (state.activeTab === 'research') tabHtml = renderResearchTab(rep);
        else if (state.activeTab === 'catalog') tabHtml = renderCatalogTab(rep);
        else tabHtml = renderLedgerTab(rep);

        root.innerHTML = `
            <div class="rounded-3xl border-2 ${style.card} shadow-sm overflow-hidden">
                <div class="p-5 sm:p-6 border-b border-slate-200/70">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div>
                            <div class="flex flex-wrap items-center gap-2 mb-1.5">
                                <span class="rounded-full border px-3 py-0.5 text-[11px] font-black shadow-2xs ${style.badge}">${style.label}</span>
                                <span class="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-mono font-bold text-white">Dữ liệu đến ${esc(rep.latestDataDate)} (ĐB: ${esc(rep.latestSpecial)})</span>
                                <span class="rounded-full bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">Tuyến Tính · Không Wrap 9→0</span>
                            </div>
                            <h2 class="text-xl sm:text-2xl font-black text-slate-900">
                                Phân Tích Chuỗi Cơ Bản Đang Diễn Ra &amp; Tín Hiệu Kỷ Lục Lịch Sử
                            </h2>
                            <p class="text-xs text-slate-600 mt-1">${esc(rep.linearRuleNote)}</p>
                        </div>
                        <div class="grid grid-cols-3 gap-2.5 shrink-0 text-center">
                            <div class="rounded-2xl bg-white/90 border border-slate-200 px-3.5 py-2.5">
                                <div class="text-[10px] font-bold uppercase text-slate-400">Điểm Tín Hiệu</div>
                                <div class="font-mono text-xl font-black text-indigo-700">${sig.signalScore ?? 0}</div>
                            </div>
                            <div class="rounded-2xl bg-white/90 border border-slate-200 px-3.5 py-2.5">
                                <div class="text-[10px] font-bold uppercase text-slate-400">Cận / Chạm KL</div>
                                <div class="font-mono text-xl font-black text-rose-600">${sig.atOrNearRecordCount ?? 0}</div>
                            </div>
                            <div class="rounded-2xl bg-white/90 border border-slate-200 px-3.5 py-2.5">
                                <div class="text-[10px] font-bold uppercase text-slate-400">Chạm Biên 0 Số</div>
                                <div class="font-mono text-xl font-black text-slate-700">${sig.boundaryCount ?? 0}</div>
                            </div>
                        </div>
                    </div>

                    <div class="mt-4 flex flex-wrap gap-2">
                        ${tabs.map(([id, label]) => `
                            <button type="button" data-bls-tab="${id}"
                                class="rounded-xl border px-3.5 py-2 text-xs font-black transition ${state.activeTab === id ? 'bg-slate-900 text-white border-slate-900 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">
                                ${label}
                            </button>
                        `).join('')}
                    </div>
                </div>

                <div class="bg-white/90">
                    ${tabHtml}
                </div>
            </div>
        `;
        bindEvents();
    }

    async function load() {
        renderLoading();
        try {
            const res = await fetch('/api/basic-streak-signals', { cache: 'no-store' });
            const json = await res.json();
            if (!res.ok || !json.success) throw new Error(json.error || 'Không tải được dữ liệu chuỗi cơ bản');
            state.report = json;
            render();
        } catch (err) {
            root.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">Lỗi tải chuỗi cơ bản tuyến tính: ${esc(err.message)}</div>`;
        }
    }

    document.addEventListener('DOMContentLoaded', load);
})();
