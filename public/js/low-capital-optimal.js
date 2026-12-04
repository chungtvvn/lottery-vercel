/**
 * LOW-CAPITAL HIGH-ROI OPTIMAL WIDGET ("BỎ ÍT VỐN – ĂN NHIỀU NHẤT")
 * -----------------------------------------------------------------
 * Gắn trực tiếp lên /daily-advisor (#lowCapitalOptimalMount)
 * Hiển thị:
 *  - 4 Gói Vốn Nhỏ Tối Ưu (100% Strict PIT 2026 + H1 + Live 28/08+ & 3 năm Lô/Xiên)
 *  - Bộ quy đổi tỷ lệ vốn thực tế (1/100x · 1/10x · 1x chuẩn hệ thống)
 *  - Phiếu chốt thực chiến hôm nay (Đề + Lô + 1 Xiên 2 + Copy 1 chạm)
 *  - Bảng kiểm chứng đa giai đoạn & cảnh báo phương án bị loại (Xiên 4 Quây)
 *  - Nhật ký đối soát chọn Từ ngày – Đến ngày, lũy kế động & mở chi tiết toàn bộ số đã đánh
 */
(function () {
    'use strict';

    const state = {
        data: null,
        selectedPkgId: 'pack2_balanced',
        budgetScale: 1, // 1 | 0.1 | 0.01
        compareTab: 'packages', // 'packages' | 'de' | 'lo3y'
        fromDate: '',
        toDate: '',
        activePreset: 'live',
        expandedDates: new Set(),
        expandAll: false,
        showAllRows: false
    };

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function fmtIsoVi(iso) {
        if (!iso || String(iso).length < 10) return '--/--/----';
        const [y, m, d] = String(iso).slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }

    function fmtMoneyM(m, signed = false) {
        const v = Number(m) || 0;
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
        if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} Tỷ`;
        return `${sign}${abs.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}M`;
    }

    function fmtScaledMoney(baseM, scale, signed = false) {
        const k = (Number(baseM) || 0) * 1000 * scale;
        const absK = Math.abs(k);
        const sign = signed ? (k > 0 ? '+' : (k < 0 ? '-' : '')) : (k < 0 ? '-' : '');
        if (absK >= 1000000) return `${sign}${(absK / 1000000).toFixed(2)} Tỷ`;
        if (absK >= 1000) return `${sign}${(absK / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}M`;
        return `${sign}${Math.round(absK).toLocaleString('vi-VN')}K`;
    }

    function fmtPct(v, signed = false) {
        const n = Number(v) || 0;
        const sign = signed && n > 0 ? '+' : '';
        return `${sign}${n.toFixed(1)}%`;
    }

    function wilsonLB(wins, total, z = 1.96) {
        if (!total || wins <= 0) return 0;
        const p = wins / total;
        const z2 = z * z;
        const denom = 1 + z2 / total;
        const center = p + z2 / (2 * total);
        const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
        return Math.max(0, ((center - margin) / denom) * 100);
    }

    function tierBadgeHtml(sig) {
        if (!sig) return '';
        if (sig.tier === 'SUPER_GOOD') {
            return `<span class="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-black text-emerald-800">🔥 ${esc(sig.tierLabel)} (${sig.score}đ)</span>`;
        }
        if (sig.tier === 'GOOD') {
            return `<span class="inline-flex items-center gap-1 rounded-full bg-blue-100 border border-blue-300 px-2.5 py-0.5 text-[11px] font-black text-blue-800">✅ ${esc(sig.tierLabel)} (${sig.score}đ)</span>`;
        }
        return `<span class="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-black text-amber-800">⏸️ ${esc(sig.tierLabel)} (${sig.score}đ)</span>`;
    }

    function getSelectedPkg() {
        const pkgs = state.data?.packages || [];
        return pkgs.find(p => p.id === state.selectedPkgId) || pkgs[1] || pkgs[0] || null;
    }

    function applyDatePreset(preset) {
        const ledger = state.data?.ledger || [];
        if (!ledger.length) return;
        const newest = ledger[0].date;
        const oldest = ledger[ledger.length - 1].date;
        const liveStart = state.data?.liveStartDate || '2026-08-28';
        state.activePreset = preset;

        if (preset === 'live') {
            state.fromDate = liveStart;
            state.toDate = newest;
        } else if (preset === '30d') {
            const idx = Math.min(29, ledger.length - 1);
            state.fromDate = ledger[idx].date;
            state.toDate = newest;
        } else if (preset === 'h1') {
            state.fromDate = oldest;
            state.toDate = '2026-08-27';
        } else {
            state.fromDate = oldest;
            state.toDate = newest;
        }
    }

    function computeFilteredLedger() {
        const all = state.data?.ledger || [];
        const pkgId = state.selectedPkgId;
        const from = state.fromDate || '2026-01-01';
        const to = state.toDate || '2099-12-31';

        const filteredDesc = all.filter(r => r.date >= from && r.date <= to);
        const asc = [...filteredDesc].reverse();

        let cumM = 0;
        let peakM = 0;
        let maxDDM = 0;
        let totalStakeM = 0;
        let totalPayoutM = 0;
        let wins = 0;
        let hits = 0;
        let playedDays = 0;

        const cumMap = new Map();
        for (const row of asc) {
            const p = row.packages?.[pkgId];
            if (!p) continue;
            if (p.played) {
                playedDays++;
                totalStakeM += p.stakeM;
                totalPayoutM += p.payoutM;
                cumM += p.profitM;
                if (cumM > peakM) peakM = cumM;
                else if (peakM - cumM > maxDDM) maxDDM = peakM - cumM;
                if (p.profitM > 0) wins++;
                if (p.isHit) hits++;
            }
            cumMap.set(row.date, Number(cumM.toFixed(1)));
        }

        const netM = Number((totalPayoutM - totalStakeM).toFixed(1));
        const roi = totalStakeM > 0 ? Number(((netM / totalStakeM) * 100).toFixed(1)) : 0;
        const calmar = maxDDM > 0 ? Number((netM / maxDDM).toFixed(2)) : (netM > 0 ? 99 : 0);

        return {
            rows: filteredDesc,
            cumMap,
            summary: {
                totalDays: filteredDesc.length,
                playedDays,
                wins,
                hits,
                winRate: playedDays ? Number(((wins / playedDays) * 100).toFixed(1)) : 0,
                hitRate: playedDays ? Number(((hits / playedDays) * 100).toFixed(1)) : 0,
                wilsonLB95: Number(wilsonLB(wins, playedDays).toFixed(1)),
                avgStakeM: playedDays ? Number((totalStakeM / playedDays).toFixed(1)) : 0,
                totalStakeM: Number(totalStakeM.toFixed(1)),
                netM,
                roi,
                maxDDM: Number(maxDDM.toFixed(1)),
                calmar
            }
        };
    }

    function renderChips(nums, styleClass, actualHighlight = null) {
        if (!nums || !nums.length) return '<span class="text-xs text-slate-400 italic">Không có</span>';
        return `<div class="flex flex-wrap gap-1.5">${nums.map(n => {
            const isWin = actualHighlight && (Array.isArray(actualHighlight) ? actualHighlight.includes(n) : actualHighlight === n);
            const cls = isWin
                ? 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300 shadow-xs'
                : styleClass;
            return `<span class="inline-flex items-center justify-center rounded-lg border px-2 py-0.5 font-mono text-xs font-extrabold ${cls}">${esc(n)}${isWin ? ' ✓' : ''}</span>`;
        }).join('')}</div>`;
    }

    function renderCompareTable(data) {
        if (state.compareTab === 'packages') {
            return `
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-3">Gói Vốn Nhỏ Tối Ưu</th>
                                <th class="py-2.5 px-2.5 text-center">Vốn TB/Ngày</th>
                                <th class="py-2.5 px-2.5 text-right">Toàn niên 2026 (332K)</th>
                                <th class="py-2.5 px-2.5 text-center">ROI · P/DD</th>
                                <th class="py-2.5 px-2.5 text-right">Nửa đầu H1 (01/01–27/08)</th>
                                <th class="py-2.5 px-2.5 text-right">Thực chiến Live (28/08+)</th>
                                <th class="py-2.5 pl-2.5 pr-4 text-center">Win · W95⁻</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${(data.packages || []).map(p => {
                                const s26 = p.stats.full2026;
                                const sH1 = p.stats.h1_2026;
                                const sLv = p.stats.liveCombat;
                                const isSel = p.id === state.selectedPkgId;
                                return `
                                    <tr class="${isSel ? 'bg-amber-50/60' : 'hover:bg-slate-50/70'} transition-colors cursor-pointer" data-lco-select-pkg="${esc(p.id)}">
                                        <td class="py-2.5 pl-4 pr-3">
                                            <div class="font-black text-slate-900">${p.icon} ${esc(p.name)}</div>
                                            <div class="text-[11px] text-slate-500 mt-0.5">${esc(p.formulaSummary)}</div>
                                        </td>
                                        <td class="py-2.5 px-2.5 text-center font-mono font-bold text-slate-800">
                                            ${fmtScaledMoney(s26.avgStakePerCalendarDayM, state.budgetScale)}
                                            ${state.budgetScale !== 1 ? `<div class="text-[10px] text-slate-400">(${s26.avgStakePerCalendarDayM}M HT)</div>` : ''}
                                        </td>
                                        <td class="py-2.5 px-2.5 text-right font-mono font-black text-emerald-700">${fmtMoneyM(s26.profitM, true)}</td>
                                        <td class="py-2.5 px-2.5 text-center font-mono">
                                            <span class="font-black text-emerald-700">${fmtPct(s26.roi, true)}</span>
                                            <div class="text-[11px] font-bold text-indigo-700">P/DD ${s26.calmar}x</div>
                                        </td>
                                        <td class="py-2.5 px-2.5 text-right font-mono">
                                            <div class="font-bold text-emerald-700">${fmtMoneyM(sH1.profitM, true)}</div>
                                            <div class="text-[11px] text-slate-500">${fmtPct(sH1.roi, true)}</div>
                                        </td>
                                        <td class="py-2.5 px-2.5 text-right font-mono">
                                            <div class="font-black text-emerald-700">${fmtMoneyM(sLv.profitM, true)}</div>
                                            <div class="text-[11px] font-bold text-amber-700">${fmtPct(sLv.roi, true)} · ${sLv.calmar}x</div>
                                        </td>
                                        <td class="py-2.5 pl-2.5 pr-4 text-center font-mono">
                                            <div class="font-bold text-slate-800">${s26.winRate}%</div>
                                            <div class="text-[10px] text-slate-500">LB ${s26.wilsonLB95}%</div>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (state.compareTab === 'de') {
            return `
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-3">Động Cơ Đề Tối Ưu Vốn (2026)</th>
                                <th class="py-2.5 px-2.5 text-center">TB Vốn/Ngày</th>
                                <th class="py-2.5 px-2.5 text-right">2026 (Lãi · ROI)</th>
                                <th class="py-2.5 px-2.5 text-center">MaxDD · P/DD</th>
                                <th class="py-2.5 px-2.5 text-right">H1 2026</th>
                                <th class="py-2.5 pl-2.5 pr-4 text-right">Thực chiến Live 28/08+</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${(data.components?.de || []).map(c => {
                                const isRef = c.id === 'de_gov_base';
                                return `
                                    <tr class="${isRef ? 'bg-slate-50/90 text-slate-600' : 'hover:bg-slate-50/70'}">
                                        <td class="py-2.5 pl-4 pr-3">
                                            <div class="font-black ${isRef ? 'text-slate-600' : 'text-slate-900'}">${esc(c.name)}</div>
                                            <div class="text-[11px] text-slate-500">${esc(c.note)}</div>
                                        </td>
                                        <td class="py-2.5 px-2.5 text-center font-mono font-bold">${c.stats2026.avgStakePerCalendarDayM}M</td>
                                        <td class="py-2.5 px-2.5 text-right font-mono">
                                            <div class="font-black text-emerald-700">${fmtMoneyM(c.stats2026.profitM, true)}</div>
                                            <div class="text-[11px] font-bold text-emerald-600">${fmtPct(c.stats2026.roi, true)}</div>
                                        </td>
                                        <td class="py-2.5 px-2.5 text-center font-mono">
                                            <div>${c.stats2026.maxDDM}M</div>
                                            <div class="font-bold text-indigo-700">${c.stats2026.calmar}x</div>
                                        </td>
                                        <td class="py-2.5 px-2.5 text-right font-mono">
                                            <div class="font-bold ${c.statsH1.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(c.statsH1.profitM, true)}</div>
                                            <div class="text-[11px] text-slate-500">${fmtPct(c.statsH1.roi, true)}</div>
                                        </td>
                                        <td class="py-2.5 pl-2.5 pr-4 text-right font-mono">
                                            <div class="font-black ${c.statsLive.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(c.statsLive.profitM, true)}</div>
                                            <div class="text-[11px] font-bold text-amber-700">${fmtPct(c.statsLive.roi, true)} · ${c.statsLive.calmar}x</div>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        // lo3y
        return `
            <div class="overflow-x-auto custom-scrollbar">
                <table class="bm-table w-full text-left border-collapse text-xs">
                    <thead>
                        <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th class="py-2.5 pl-4 pr-3">Động Cơ Lô &amp; Xiên 2 (Kiểm Chứng 3 Năm OOS 2024–2026)</th>
                            <th class="py-2.5 px-2.5 text-center">TB Vốn/Ngày</th>
                            <th class="py-2.5 px-2.5 text-right">3 Năm (1.055K)</th>
                            <th class="py-2.5 px-2.5 text-center">P/DD 3N</th>
                            <th class="py-2.5 px-2.5 text-right">Năm 2026</th>
                            <th class="py-2.5 pl-2.5 pr-4 text-right">Thực chiến Live 28/08+</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                        ${(data.components?.loAndXien || []).map(c => {
                            const isRef = c.id === 'lo_5ai_pure_base';
                            return `
                                <tr class="${isRef ? 'bg-slate-50/90 text-slate-600' : 'hover:bg-slate-50/70'}">
                                    <td class="py-2.5 pl-4 pr-3">
                                        <div class="font-black ${isRef ? 'text-slate-600' : 'text-slate-900'}">${esc(c.name)}</div>
                                        <div class="text-[11px] text-slate-500">${esc(c.note)}</div>
                                    </td>
                                    <td class="py-2.5 px-2.5 text-center font-mono font-bold">${c.stats3Y.avgStakePerCalendarDayM}M</td>
                                    <td class="py-2.5 px-2.5 text-right font-mono">
                                        <div class="font-black text-emerald-700">${fmtMoneyM(c.stats3Y.profitM, true)}</div>
                                        <div class="text-[11px] font-bold text-emerald-600">${fmtPct(c.stats3Y.roi, true)}</div>
                                    </td>
                                    <td class="py-2.5 px-2.5 text-center font-mono font-bold text-indigo-700">${c.stats3Y.calmar}x</td>
                                    <td class="py-2.5 px-2.5 text-right font-mono">
                                        <div class="font-bold text-emerald-700">${fmtMoneyM(c.stats2026.profitM, true)}</div>
                                        <div class="text-[11px] text-slate-500">${fmtPct(c.stats2026.roi, true)} · ${c.stats2026.calmar}x</div>
                                    </td>
                                    <td class="py-2.5 pl-2.5 pr-4 text-right font-mono">
                                        <div class="font-black text-emerald-700">${fmtMoneyM(c.statsLive.profitM, true)}</div>
                                        <div class="text-[11px] font-bold text-amber-700">${fmtPct(c.statsLive.roi, true)}</div>
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderLongHorizonStrip(lh) {
        if (!lh || !Array.isArray(lh.components) || !lh.components.length) return '';
        const cell = (roi, z) => {
            if (roi == null) return '<span class="text-slate-300">—</span>';
            const zz = Number(z) || 0;
            const cls = zz >= 2 ? 'text-emerald-700 font-black' : zz <= -1 ? 'text-rose-600 font-bold' : 'text-slate-600';
            return `<span class="${cls}">${roi > 0 ? '+' : ''}${roi}%</span> <span class="text-[9px] text-slate-400">z${zz}</span>`;
        };
        return `
            <div class="px-5 sm:px-6 py-4 bg-blue-50/50 border-b border-blue-100">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                    <div class="text-xs font-black text-blue-900 flex items-center gap-1.5">
                        <i class="bi bi-hourglass-split"></i>
                        Kiểm định dài hạn 19 năm (${lh.totalDays} kỳ, Strict PIT) — thành phần nào có lợi thế thật?
                    </div>
                    <a href="/day-edge" class="text-[11px] font-bold text-blue-700 hover:underline">Xem chi tiết từng năm →</a>
                </div>
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="w-full text-left text-[11px] font-mono">
                        <thead>
                            <tr class="text-slate-500 font-sans">
                                <th class="py-1 pr-2">Thành phần</th>
                                <th class="py-1 px-2 text-center">Ngẫu nhiên</th>
                                <th class="py-1 px-2 text-center">2008–2019</th>
                                <th class="py-1 px-2 text-center">2020–2025</th>
                                <th class="py-1 px-2 text-center">2026</th>
                                <th class="py-1 pl-2 font-sans">Kết luận</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-blue-100/70">
                            ${lh.components.map(c => `
                                <tr>
                                    <td class="py-1 pr-2 font-sans font-bold text-slate-800 whitespace-nowrap">${esc(c.name)}</td>
                                    <td class="py-1 px-2 text-center text-slate-500">${c.randomRoi}%</td>
                                    <td class="py-1 px-2 text-center whitespace-nowrap">${cell(c.roi2008_2019, c.z2008_2019)}</td>
                                    <td class="py-1 px-2 text-center whitespace-nowrap">${cell(c.roi2020_2025, c.z2020_2025)}</td>
                                    <td class="py-1 px-2 text-center whitespace-nowrap">${cell(c.roi2026, c.z2026)}</td>
                                    <td class="py-1 pl-2 font-sans text-[10px] font-semibold text-slate-700">${esc(c.verdictLabel)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                <p class="mt-2 text-[11px] text-slate-600"><i class="bi bi-info-circle-fill text-blue-600"></i> ${esc(lh.deNote)}</p>
            </div>
        `;
    }

    function render() {
        const mount = document.getElementById('lowCapitalOptimalMount');
        if (!mount) return;
        const data = state.data;
        if (!data || !data.success) {
            mount.innerHTML = '';
            return;
        }

        const pkg = getSelectedPkg();
        if (!pkg) return;

        const scale = state.budgetScale;
        const t = pkg.today;
        const ctx = data.todayContext || {};
        const lin = ctx.linearSignal || {};

        const { rows: ledgerRows, cumMap, summary: ledSum } = computeFilteredLedger();
        const visibleRows = state.showAllRows ? ledgerRows : ledgerRows.slice(0, 30);

        const accentMap = {
            emerald: { ring: 'border-emerald-500 ring-2 ring-emerald-200 bg-emerald-50/40', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
            amber: { ring: 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/45', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
            indigo: { ring: 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
            rose: { ring: 'border-rose-500 ring-2 ring-rose-200 bg-rose-50/40', badge: 'bg-rose-100 text-rose-800 border-rose-200' }
        };

        mount.innerHTML = `
            <div class="bm-card overflow-hidden border-2 border-amber-300/70 shadow-sm">
                <!-- HEADER -->
                <div class="bg-gradient-to-r from-amber-50/90 via-white to-emerald-50/70 p-5 sm:p-6 border-b border-amber-200/70">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div class="space-y-1.5">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-white shadow-xs">
                                    <i class="bi bi-gem"></i> NGHIÊN CỨU MỚI · BỎ ÍT VỐN – ĂN NHIỀU NHẤT
                                </span>
                                <span class="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 font-mono">
                                    Kỳ ${fmtIsoVi(data.targetDate)}
                                </span>
                                <span class="inline-flex items-center gap-1 rounded-full ${ctx.governorMode === 'SKILL' ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' : 'bg-slate-100 text-slate-700 border border-slate-200'} px-2.5 py-0.5 text-[11px] font-bold">
                                    Governor: ${esc(ctx.governorMode || 'NORMAL')}
                                </span>
                                ${tierBadgeHtml(lin)}
                                <a href="/day-edge" class="inline-flex items-center gap-1 rounded-full bg-rose-600 hover:bg-rose-700 px-2.5 py-0.5 text-[11px] font-black text-white transition shadow-2xs">
                                    <i class="bi bi-broadcast-pin"></i> Mở Radar Ngày &amp; 9-AI Hiện Đại →
                                </a>
                            </div>
                            <h2 class="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                                Phương Án Gợi Ý Hàng Ngày Tối Ưu Vốn (Đề + Lô + Xiên 2)
                            </h2>
                            <p class="text-xs text-slate-600 max-w-3xl leading-relaxed">
                                Tuyển chọn từ 41 biến thể Đề, Lô &amp; Xiên (100% Strict PIT): chỉ giữ các gói đạt <strong>lãi dương đồng thời cả Nửa đầu 2026 (H1), Thực chiến Live (28/08+) và 3 năm OOS Lô (2024–2026)</strong> với mức vốn gọn nhất và hiệu suất sinh lời trên rủi ro (Calmar P/DD) cao nhất.
                                <span class="block mt-1 font-bold text-rose-700"><i class="bi bi-exclamation-triangle-fill"></i> Lưu ý: kiểm định 19 năm (bảng xanh bên dưới) cho thấy phần lớn lợi thế này chỉ xuất hiện trong năm 2026. Hãy chơi ở mức vốn nhỏ nhất.</span>
                            </p>
                        </div>

                        <!-- BỘ QUY ĐỔI TỶ LỆ VỐN -->
                        <div class="shrink-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                            <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
                                <i class="bi bi-sliders text-amber-600"></i> Quy đổi mức vốn chơi thực tế
                            </div>
                            <div class="flex items-center gap-1.5">
                                <button type="button" data-lco-scale="0.01" class="bm-pill-btn ${scale === 0.01 ? 'is-active' : ''}">1/100x (~184K)</button>
                                <button type="button" data-lco-scale="0.1" class="bm-pill-btn ${scale === 0.1 ? 'is-active' : ''}">1/10x (~1.84M)</button>
                                <button type="button" data-lco-scale="1" class="bm-pill-btn ${scale === 1 ? 'is-active' : ''}">1x Chuẩn HT</button>
                            </div>
                        </div>
                    </div>

                    <!-- 4 PACKAGE CARDS -->
                    <div class="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                        ${(data.packages || []).map(p => {
                            const isSel = p.id === state.selectedPkgId;
                            const ac = accentMap[p.accent] || accentMap.amber;
                            const s26 = p.stats.full2026;
                            const sH1 = p.stats.h1_2026;
                            const sLv = p.stats.liveCombat;
                            return `
                                <button type="button" data-lco-select-pkg="${esc(p.id)}"
                                    class="text-left rounded-2xl border p-4 transition-all cursor-pointer ${isSel ? ac.ring : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-xs'}">
                                    <div class="flex items-center justify-between gap-2 mb-2">
                                        <span class="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${ac.badge}">
                                            ${esc(p.badge)}
                                        </span>
                                        ${isSel ? '<span class="text-[11px] font-black text-amber-700"><i class="bi bi-check-circle-fill"></i> Đang chọn</span>' : ''}
                                    </div>
                                    <div class="text-sm font-black text-slate-900 leading-snug">${p.icon} ${esc(p.name)}</div>
                                    <div class="mt-2.5 flex items-baseline justify-between border-t border-slate-100 pt-2">
                                        <div>
                                            <div class="text-[10px] font-bold uppercase text-slate-400">Vốn hôm nay</div>
                                            <div class="text-base font-black font-mono text-slate-900">${fmtScaledMoney(p.today.totalStakeM, scale)}</div>
                                        </div>
                                        <div class="text-right">
                                            <div class="text-[10px] font-bold uppercase text-slate-400">Lãi 2026 · ROI</div>
                                            <div class="text-sm font-black font-mono text-emerald-700">${fmtMoneyM(s26.profitM, true)} <span class="text-xs">(${fmtPct(s26.roi, true)})</span></div>
                                        </div>
                                    </div>
                                    <div class="mt-2 grid grid-cols-3 gap-1.5 text-[11px] font-mono bg-slate-50/90 rounded-xl p-2 border border-slate-100">
                                        <div>
                                            <div class="text-[9px] text-slate-400 font-sans">Calmar</div>
                                            <div class="font-black text-indigo-700">${s26.calmar}x</div>
                                        </div>
                                        <div>
                                            <div class="text-[9px] text-slate-400 font-sans">H1 2026</div>
                                            <div class="font-bold text-emerald-700">${fmtPct(sH1.roi, true)}</div>
                                        </div>
                                        <div>
                                            <div class="text-[9px] text-slate-400 font-sans">Live 28/8+</div>
                                            <div class="font-black text-amber-700">${fmtPct(sLv.roi, true)}</div>
                                        </div>
                                    </div>
                                </button>
                            `;
                        }).join('')}
                    </div>
                </div>

                ${renderLongHorizonStrip(data.longHorizon)}

                <!-- PHIẾU CHỐT HÔM NAY CHO GÓI ĐANG CHỌN -->
                <div class="p-5 sm:p-6 space-y-5 bg-white">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div>
                            <div class="flex flex-wrap items-center gap-2">
                                <h3 class="text-base sm:text-lg font-black text-slate-900">
                                    ${pkg.icon} Phiếu Gợi Ý Kỳ ${fmtIsoVi(data.targetDate)} — ${esc(pkg.name)}
                                </h3>
                                <span class="rounded-lg bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-black text-amber-300">
                                    Tổng vốn: ${fmtScaledMoney(t.totalStakeM, scale)}
                                </span>
                            </div>
                            <p class="text-xs text-slate-500 mt-1">${esc(pkg.tagline)}</p>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                            <button type="button" id="btnLcoCopySlip"
                                class="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-extrabold transition cursor-pointer shadow-xs">
                                <i class="bi bi-clipboard-check"></i> Copy Phiếu (${scale === 1 ? '1x' : (scale === 0.1 ? '1/10x' : '1/100x')})
                            </button>
                        </div>
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <!-- ĐỀ -->
                        <div class="rounded-2xl border border-indigo-200/80 bg-indigo-50/30 p-4 space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="text-xs font-black text-indigo-900 uppercase tracking-wide"><i class="bi bi-bullseye"></i> 1. Mảng Đề (${t.de.count} số)</span>
                                <span class="font-mono text-xs font-black text-indigo-700">${fmtScaledMoney(t.de.stakeM, scale)}</span>
                            </div>
                            <div class="text-[11px] text-slate-600 font-semibold">${esc(t.de.label)}</div>
                            ${t.de.x3.length ? `
                                <div>
                                    <div class="text-[10px] font-black uppercase text-rose-700 mb-1">Tầng VIP X3 (${fmtScaledMoney(3, scale)}/số · ${t.de.x3.length} số)</div>
                                    ${renderChips(t.de.x3, 'bg-rose-100 text-rose-900 border-rose-300')}
                                </div>` : ''}
                            ${t.de.x2.length ? `
                                <div>
                                    <div class="text-[10px] font-black uppercase text-indigo-700 mb-1">Tầng Trọng Tâm X2 (${fmtScaledMoney(2, scale)}/số · ${t.de.x2.length} số)</div>
                                    ${renderChips(t.de.x2, 'bg-indigo-100 text-indigo-900 border-indigo-300')}
                                </div>` : ''}
                            ${t.de.x1.length ? `
                                <div>
                                    <div class="text-[10px] font-black uppercase text-slate-600 mb-1">Tầng Bọc Lót X1 (${fmtScaledMoney(1, scale)}/số · ${t.de.x1.length} số)</div>
                                    ${renderChips(t.de.x1, 'bg-white text-slate-800 border-slate-300')}
                                </div>` : ''}
                        </div>

                        <!-- LÔ -->
                        <div class="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="text-xs font-black text-emerald-900 uppercase tracking-wide"><i class="bi bi-rocket-takeoff-fill"></i> 2. Mảng Lô (${t.lo.entries.length} số)</span>
                                <span class="font-mono text-xs font-black text-emerald-700">${fmtScaledMoney(t.lo.stakeM, scale)}</span>
                            </div>
                            <div class="text-[11px] text-slate-600 font-semibold">${esc(t.lo.label)}</div>
                            ${t.lo.played ? `
                                <div class="flex flex-wrap gap-2">
                                    ${t.lo.entries.map(e => `
                                        <div class="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 shadow-2xs">
                                            <div class="flex items-center gap-1.5">
                                                <span class="font-mono text-base font-black text-emerald-800">${esc(e.n)}</span>
                                                <span class="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-800">${Number((e.points * scale).toFixed(1))}đ</span>
                                            </div>
                                            <div class="text-[10px] text-slate-500 mt-0.5">${e.votes ? `${e.votes}/5 AI` : 'Top Borda'} · ${fmtScaledMoney(e.stakeM, scale)}</div>
                                        </div>
                                    `).join('')}
                                </div>
                            ` : `
                                <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                                    <i class="bi bi-shield-check"></i> ${esc(t.lo.skippedReason || 'Tạm nghỉ Lô hôm nay để bảo toàn vốn.')}
                                </div>
                            `}
                        </div>

                        <!-- XIÊN 2 + BỘ LỌC LOẠI BAYES -->
                        <div class="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4 space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="text-xs font-black text-amber-900 uppercase tracking-wide"><i class="bi bi-lightning-fill"></i> 3. Xiên 2 Siêu Vi Mô</span>
                                <span class="font-mono text-xs font-black text-amber-800">${fmtScaledMoney(t.xien2.stakeM, scale)}</span>
                            </div>
                            <div class="text-[11px] text-slate-600 font-semibold">${esc(t.xien2.label)}</div>
                            <div class="flex items-center gap-2">
                                ${t.xien2.pair.length === 2 ? `
                                    <span class="inline-flex items-center gap-1.5 rounded-xl border-2 border-amber-400 bg-white px-3.5 py-1.5 font-mono text-base font-black text-amber-900 shadow-2xs">
                                        ${esc(t.xien2.pair[0])} <span class="text-amber-500">×</span> ${esc(t.xien2.pair[1])}
                                    </span>
                                    <span class="text-[11px] font-bold text-emerald-700">Ăn ${fmtScaledMoney(17, scale)} (1 ăn 17)</span>
                                ` : '<span class="text-xs text-slate-400">Chưa đủ cặp</span>'}
                            </div>
                            <div class="pt-2 border-t border-amber-200/60">
                                <div class="text-[10px] font-black uppercase text-rose-700 mb-1">
                                    <i class="bi bi-funnel-fill"></i> Top 15 Số Bị Loại (Bayesian v2 · 88.25% loại đúng)
                                </div>
                                <div class="flex flex-wrap gap-1">
                                    ${(lin.excludeTop15 || []).map(n => `<span class="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 line-through">${esc(n)}</span>`).join('')}
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- BẢNG KIỂM CHỨNG ĐA GIAI ĐOẠN -->
                    <div class="rounded-2xl border border-slate-200 overflow-hidden">
                        <div class="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div class="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                <i class="bi bi-patch-check-fill text-emerald-600"></i>
                                Bằng Chứng Kiểm Chứng Đa Giai Đoạn (Chống Overfitting · Strict PIT 100%)
                            </div>
                            <div class="flex flex-wrap items-center gap-1">
                                <button type="button" data-lco-tab="packages" class="bm-pill-btn ${state.compareTab === 'packages' ? 'is-active' : ''}">4 Gói Tổng Hợp</button>
                                <button type="button" data-lco-tab="de" class="bm-pill-btn ${state.compareTab === 'de' ? 'is-active' : ''}">Động Cơ Đề (2026)</button>
                                <button type="button" data-lco-tab="lo3y" class="bm-pill-btn ${state.compareTab === 'lo3y' ? 'is-active' : ''}">Lô &amp; Xiên 2 (3 Năm)</button>
                            </div>
                        </div>
                        ${renderCompareTable(data)}
                        <div class="bg-rose-50/60 border-t border-rose-100 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 text-[11px] text-rose-800">
                            <span class="font-black shrink-0"><i class="bi bi-exclamation-octagon-fill"></i> Cảnh báo đã loại bỏ:</span>
                            <span>${(data.rejectedWarnings || []).map(w => `<strong>${esc(w.name)}</strong> (${esc(w.reason)})`).join(' · ')}</span>
                        </div>
                    </div>

                    <!-- NHẬT KÝ ĐỐI SOÁT VỐN NHỎ (CHỌN TỪ NGÀY – ĐẾN NGÀY & XEM CHI TIẾT SỐ) -->
                    <div class="rounded-2xl border border-slate-200 overflow-hidden">
                        <div class="p-4 bg-slate-50/80 border-b border-slate-200 space-y-3">
                            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div>
                                    <h4 class="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                        <i class="bi bi-journal-check text-amber-600"></i>
                                        Nhật Ký Đối Soát — ${pkg.icon} ${esc(pkg.shortName)} (Mốc Chuẩn Hệ Thống 1x)
                                    </h4>
                                    <p class="text-[11px] text-slate-500 mt-0.5">
                                        Chọn khoảng ngày bất kỳ để tính lũy kế động · Nhấn vào từng dòng hoặc nút <strong>Mở tất cả số</strong> để kiểm tra chi tiết Đề, Lô, Xiên 2 &amp; 27 giải.
                                    </p>
                                </div>
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <button type="button" data-lco-preset="live" class="bm-pill-btn ${state.activePreset === 'live' ? 'is-active' : ''}">Thực chiến 28/08+</button>
                                    <button type="button" data-lco-preset="30d" class="bm-pill-btn ${state.activePreset === '30d' ? 'is-active' : ''}">30 ngày</button>
                                    <button type="button" data-lco-preset="h1" class="bm-pill-btn ${state.activePreset === 'h1' ? 'is-active' : ''}">H1 2026</button>
                                    <button type="button" data-lco-preset="all" class="bm-pill-btn ${state.activePreset === 'all' ? 'is-active' : ''}">Cả năm 2026</button>
                                </div>
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2.5">
                                <div class="flex flex-wrap items-center gap-2 text-xs">
                                    <label class="font-bold text-slate-600">Từ ngày:</label>
                                    <input type="date" id="lcoFromDate" value="${esc(state.fromDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono font-bold text-slate-800">
                                    <label class="font-bold text-slate-600">Đến ngày:</label>
                                    <input type="date" id="lcoToDate" value="${esc(state.toDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono font-bold text-slate-800">
                                </div>
                                <button type="button" id="btnLcoExpandAll" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 cursor-pointer">
                                    <i class="bi ${state.expandAll ? 'bi-chevron-bar-up' : 'bi-list-ul'}"></i>
                                    ${state.expandAll ? 'Thu gọn chi tiết số' : 'Mở tất cả số đã đánh'}
                                </button>
                            </div>

                            <!-- DYNAMIC KPI BAR FOR SELECTED RANGE -->
                            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                                <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                                    <div class="text-[10px] font-bold text-slate-400 uppercase">Số kỳ chơi</div>
                                    <div class="font-mono text-sm font-black text-slate-900">${ledSum.playedDays}/${ledSum.totalDays} kỳ</div>
                                </div>
                                <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                                    <div class="text-[10px] font-bold text-slate-400 uppercase">Có lãi (W95⁻)</div>
                                    <div class="font-mono text-sm font-black text-slate-900">${ledSum.winRate}% <span class="text-[11px] font-normal text-slate-500">(${ledSum.wilsonLB95}%)</span></div>
                                </div>
                                <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                                    <div class="text-[10px] font-bold text-slate-400 uppercase">TB Vốn / Kỳ</div>
                                    <div class="font-mono text-sm font-black text-slate-800">${ledSum.avgStakeM}M</div>
                                </div>
                                <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                                    <div class="text-[10px] font-bold text-slate-400 uppercase">Lũy kế khoảng chọn</div>
                                    <div class="font-mono text-sm font-black ${ledSum.netM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(ledSum.netM, true)}</div>
                                </div>
                                <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                                    <div class="text-[10px] font-bold text-slate-400 uppercase">ROI khoảng chọn</div>
                                    <div class="font-mono text-sm font-black ${ledSum.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(ledSum.roi, true)}</div>
                                </div>
                                <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                                    <div class="text-[10px] font-bold text-slate-400 uppercase">MaxDD · P/DD</div>
                                    <div class="font-mono text-sm font-black text-indigo-700">${ledSum.maxDDM}M · ${ledSum.calmar}x</div>
                                </div>
                            </div>
                        </div>

                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="bm-table w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr class="bg-white border-b border-slate-200 text-slate-500">
                                        <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                        <th class="py-2.5 px-2 text-center">ĐB</th>
                                        <th class="py-2.5 px-2 text-center">Kết quả Đề / Lô / X2</th>
                                        <th class="py-2.5 px-2 text-right">Vốn</th>
                                        <th class="py-2.5 px-2 text-right">Lãi/Lỗ kỳ</th>
                                        <th class="py-2.5 pl-2 pr-4 text-right">Lũy kế [${fmtIsoVi(state.fromDate).slice(0, 5)}→]</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${visibleRows.map(row => {
                                        const p = row.packages?.[state.selectedPkgId];
                                        if (!p) return '';
                                        const isOpen = state.expandAll || state.expandedDates.has(row.date);
                                        const cumVal = cumMap.get(row.date) ?? 0;
                                        return `
                                            <tr class="hover:bg-slate-50/80 cursor-pointer ${p.profitM > 0 ? 'bg-emerald-50/25' : ''}" data-lco-toggle-date="${esc(row.date)}">
                                                <td class="py-2.5 pl-4 pr-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                                                    <i class="bi ${isOpen ? 'bi-chevron-down text-amber-600' : 'bi-chevron-right text-slate-400'} mr-1"></i>
                                                    ${fmtIsoVi(row.date)}
                                                    ${row.isLive ? '<span class="ml-1 rounded bg-emerald-100 px-1 py-0.2 text-[9px] font-black text-emerald-700">LIVE</span>' : ''}
                                                </td>
                                                <td class="py-2.5 px-2 text-center">
                                                    <span class="inline-flex h-6 w-7 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-black text-amber-300">${esc(row.actualSpecial)}</span>
                                                </td>
                                                <td class="py-2.5 px-2 text-center whitespace-nowrap">
                                                    <span class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold ${p.de.isHit ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}">
                                                        Đề: ${p.de.isHit ? `NỔ ${p.de.hitTier}` : 'Xịt'}
                                                    </span>
                                                    <span class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold ml-1 ${p.lo.hits > 0 ? 'bg-emerald-100 text-emerald-800' : (p.lo.played ? 'bg-slate-100 text-slate-500' : 'bg-amber-50 text-amber-700')}">
                                                        Lô: ${!p.lo.played ? 'Nghỉ' : (p.lo.hits > 0 ? `${p.lo.hits} nháy` : '0')}
                                                    </span>
                                                    <span class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold ml-1 ${p.xien2.isHit ? 'bg-amber-200 text-amber-950' : 'bg-slate-100 text-slate-500'}">
                                                        X2: ${p.xien2.isHit ? 'NỔ ×17!' : '0'}
                                                    </span>
                                                </td>
                                                <td class="py-2.5 px-2 text-right font-mono text-slate-700">${p.stakeM}M</td>
                                                <td class="py-2.5 px-2 text-right font-mono font-black ${p.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(p.profitM, true)}</td>
                                                <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${cumVal >= 0 ? 'text-indigo-700' : 'text-rose-600'}">${fmtMoneyM(cumVal, true)}</td>
                                            </tr>
                                            ${isOpen ? `
                                                <tr class="bg-slate-50/90">
                                                    <td colspan="6" class="px-4 py-3 border-t border-slate-100">
                                                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[11px]">
                                                            <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                                                                <div class="font-black text-indigo-800 flex justify-between">
                                                                    <span>🎯 Đề đã đánh (${p.de.x3.length + p.de.x2.length + p.de.x1.length} số)</span>
                                                                    <span class="font-mono ${p.de.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(p.de.profitM, true)}</span>
                                                                </div>
                                                                ${p.de.x3.length ? `<div><span class="text-[10px] font-bold text-rose-700">X3:</span> ${renderChips(p.de.x3, 'bg-rose-50 text-rose-800 border-rose-200', row.actualSpecial)}</div>` : ''}
                                                                ${p.de.x2.length ? `<div><span class="text-[10px] font-bold text-indigo-700">X2:</span> ${renderChips(p.de.x2, 'bg-indigo-50 text-indigo-800 border-indigo-200', row.actualSpecial)}</div>` : ''}
                                                                ${p.de.x1.length ? `<div><span class="text-[10px] font-bold text-slate-500">X1:</span> ${renderChips(p.de.x1, 'bg-slate-50 text-slate-700 border-slate-200', row.actualSpecial)}</div>` : ''}
                                                            </div>
                                                            <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                                                                <div class="font-black text-emerald-800 flex justify-between">
                                                                    <span>🚀 Lô đã đánh (${p.lo.entries.length} số)</span>
                                                                    <span class="font-mono ${p.lo.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(p.lo.profitM, true)}</span>
                                                                </div>
                                                                ${p.lo.played ? `
                                                                    <div class="flex flex-wrap gap-1.5">
                                                                        ${p.lo.entries.map(e => `
                                                                            <span class="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-bold ${e.hits > 0 ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-slate-50 text-slate-700 border-slate-200'}">
                                                                                ${esc(e.n)} <span class="opacity-80">(${e.points}đ)</span>${e.hits > 0 ? ` ×${e.hits}` : ''}
                                                                            </span>
                                                                        `).join('')}
                                                                    </div>
                                                                ` : '<div class="text-amber-700 font-semibold italic">Nghỉ Lô (Linear v2 ở mức Chưa đủ tín hiệu)</div>'}
                                                                <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between">
                                                                    <span class="font-black text-amber-800">⚡ Xiên 2: <span class="font-mono">${p.xien2.pair.join(' - ')}</span></span>
                                                                    <span class="font-mono font-bold ${p.xien2.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtMoneyM(p.xien2.profitM, true)}</span>
                                                                </div>
                                                            </div>
                                                            <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                                                                <div class="font-black text-slate-700">📋 27 Giải XSMB (${fmtIsoVi(row.date)})</div>
                                                                <div class="flex flex-wrap gap-1 font-mono text-[10px]">
                                                                    ${(row.prizes27 || []).map((n, idx) => `
                                                                        <span class="rounded px-1.5 py-0.5 border ${idx === 0 ? 'bg-slate-900 text-amber-300 border-slate-900 font-black' : (p.lo.hitNumbers.includes(n) ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-black' : 'bg-slate-50 text-slate-600 border-slate-200')}">${esc(n)}</span>
                                                                    `).join('')}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ` : ''}
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                        ${ledgerRows.length > 30 ? `
                            <div class="p-3 bg-slate-50 border-t border-slate-200 text-center">
                                <button type="button" id="btnLcoShowAllRows" class="bm-pill-btn">
                                    ${state.showAllRows ? `Thu gọn còn 30 kỳ mới nhất` : `Xem toàn bộ ${ledgerRows.length} kỳ trong khoảng đã chọn`}
                                </button>
                            </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;

        bindEvents();
    }

    function bindEvents() {
        const mount = document.getElementById('lowCapitalOptimalMount');
        if (!mount) return;

        mount.querySelectorAll('[data-lco-select-pkg]').forEach(el => {
            el.addEventListener('click', () => {
                const id = el.getAttribute('data-lco-select-pkg');
                if (id && id !== state.selectedPkgId) {
                    state.selectedPkgId = id;
                    render();
                }
            });
        });

        mount.querySelectorAll('[data-lco-scale]').forEach(el => {
            el.addEventListener('click', () => {
                state.budgetScale = Number(el.getAttribute('data-lco-scale')) || 1;
                render();
            });
        });

        mount.querySelectorAll('[data-lco-tab]').forEach(el => {
            el.addEventListener('click', () => {
                state.compareTab = el.getAttribute('data-lco-tab') || 'packages';
                render();
            });
        });

        mount.querySelectorAll('[data-lco-preset]').forEach(el => {
            el.addEventListener('click', () => {
                applyDatePreset(el.getAttribute('data-lco-preset') || 'live');
                state.showAllRows = false;
                render();
            });
        });

        const fromInput = document.getElementById('lcoFromDate');
        const toInput = document.getElementById('lcoToDate');
        if (fromInput) {
            fromInput.addEventListener('change', () => {
                state.fromDate = fromInput.value;
                state.activePreset = 'custom';
                render();
            });
        }
        if (toInput) {
            toInput.addEventListener('change', () => {
                state.toDate = toInput.value;
                state.activePreset = 'custom';
                render();
            });
        }

        const btnExpandAll = document.getElementById('btnLcoExpandAll');
        if (btnExpandAll) {
            btnExpandAll.addEventListener('click', () => {
                state.expandAll = !state.expandAll;
                if (!state.expandAll) state.expandedDates.clear();
                render();
            });
        }

        const btnShowAll = document.getElementById('btnLcoShowAllRows');
        if (btnShowAll) {
            btnShowAll.addEventListener('click', () => {
                state.showAllRows = !state.showAllRows;
                render();
            });
        }

        mount.querySelectorAll('[data-lco-toggle-date]').forEach(tr => {
            tr.addEventListener('click', () => {
                const d = tr.getAttribute('data-lco-toggle-date');
                if (!d) return;
                if (state.expandAll) {
                    state.expandAll = false;
                    state.expandedDates.clear();
                } else if (state.expandedDates.has(d)) {
                    state.expandedDates.delete(d);
                } else {
                    state.expandedDates.add(d);
                }
                render();
            });
        });

        const btnCopy = document.getElementById('btnLcoCopySlip');
        if (btnCopy) {
            btnCopy.addEventListener('click', async () => {
                const pkg = getSelectedPkg();
                if (!pkg) return;
                const txt = state.budgetScale === 1
                    ? pkg.today.copyText1x
                    : (state.budgetScale === 0.1 ? pkg.today.copyTextTenth : pkg.today.copyTextHundredth);
                try {
                    await navigator.clipboard.writeText(txt);
                    const oldHtml = btnCopy.innerHTML;
                    btnCopy.innerHTML = '<i class="bi bi-check2-all text-emerald-300"></i> Đã Copy Phiếu!';
                    setTimeout(() => { btnCopy.innerHTML = oldHtml; }, 1800);
                } catch (_) {
                    window.prompt('Sao chép phiếu đánh:', txt);
                }
            });
        }
    }

    async function loadLowCapitalOptimal(force = false) {
        const mount = document.getElementById('lowCapitalOptimalMount');
        if (!mount) return;
        mount.innerHTML = `
            <div class="bm-card p-5 text-center text-xs text-slate-500">
                <i class="bi bi-arrow-repeat animate-spin text-amber-600 mr-1"></i>
                Đang tải phương án tối ưu "Bỏ Ít Vốn – Ăn Nhiều Nhất" (Strict PIT 100%)...
            </div>
        `;
        try {
            const url = force ? '/api/low-capital-optimal?refresh=1' : '/api/low-capital-optimal';
            const res = await fetch(url);
            const json = await res.json();
            if (!json || !json.success) throw new Error(json?.error || 'Không tải được dữ liệu Gợi ý Vốn Nhỏ');
            state.data = json;
            state.selectedPkgId = json.recommendedPackageId || 'pack2_balanced';
            applyDatePreset('live');
            render();
        } catch (err) {
            mount.innerHTML = `
                <div class="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">
                    <i class="bi bi-exclamation-triangle-fill mr-1"></i> Lỗi tải Gợi ý Vốn Nhỏ Tối Ưu: ${esc(err.message)}
                </div>
            `;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (!document.getElementById('lowCapitalOptimalMount')) return;
        loadLowCapitalOptimal(false);
        const btnRefresh = document.getElementById('btnBmRefresh');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => loadLowCapitalOptimal(true));
        }
    });
})();
