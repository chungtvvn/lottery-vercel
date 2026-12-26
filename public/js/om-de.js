/**
 * Ôm Đề (< 36 Số · 1 Ăn 84) — Client UI Controller
 * High-contrast light theme matching /head-tail-chains & unified-nav.js
 */
(function () {
    'use strict';

    const root = document.getElementById('omDeRoot');
    if (!root) return;

    const state = {
        data: null,
        activeMethodId: null,
        unitScale: 1,       // 0.1 = 100K/số, 1 = 1M/số, 10 = 10M/số
        histTab: 'yearly',  // 'yearly' | 'monthly' | 'weekly' | 'ledger'
        showAllLedger: false,
        expandedDate: null
    };

    const UNIT_OPTIONS = [
        { scale: 0.1, label: '100K/số' },
        { scale: 1, label: '1M/số' },
        { scale: 10, label: '10M/số' }
    ];

    const BADGE_MAP = {
        amber: 'bg-amber-100 text-amber-800 border-amber-300',
        indigo: 'bg-indigo-100 text-indigo-800 border-indigo-300',
        emerald: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        rose: 'bg-rose-100 text-rose-800 border-rose-300',
        sky: 'bg-sky-100 text-sky-800 border-sky-300',
        violet: 'bg-violet-100 text-violet-800 border-violet-300',
        slate: 'bg-slate-100 text-slate-700 border-slate-300'
    };

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function fmtNum(n, dec = 1) {
        const v = Number(n);
        if (!Number.isFinite(v)) return '0';
        return v.toLocaleString('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }

    function fmtPct(n, dec = 1, withSign = false) {
        const v = Number(n);
        if (!Number.isFinite(v)) return '0%';
        const s = withSign && v > 0 ? '+' : '';
        return `${s}${v.toFixed(dec)}%`;
    }

    function fmtZ(z) {
        const v = Number(z);
        if (!Number.isFinite(v)) return '0.00';
        return `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
    }

    function fmtMoney(valM, withSign = false) {
        const scaled = (Number(valM) || 0) * state.unitScale;
        const abs = Math.abs(scaled);
        const sign = scaled < 0 ? '-' : (withSign && scaled > 0 ? '+' : '');
        if (abs >= 1000) return `${sign}${fmtNum(abs / 1000, abs >= 10000 ? 1 : 2)} Tỷ`;
        if (abs >= 1) return `${sign}${fmtNum(abs, abs >= 100 ? 0 : 1)}M`;
        if (abs > 0) return `${sign}${fmtNum(abs * 1000, 0)}K`;
        return '0M';
    }

    function fmtShortDate(iso) {
        if (!iso || iso.length < 10) return String(iso || '');
        const p = iso.slice(0, 10).split('-');
        return `${p[2]}/${p[1]}/${p[0]}`;
    }

    function fmtDayMonth(iso) {
        if (!iso || iso.length < 10) return String(iso || '');
        const p = iso.slice(0, 10).split('-');
        return `${p[2]}/${p[1]}`;
    }

    function showToast(msg) {
        const el = document.getElementById('omToast');
        const txt = document.getElementById('omToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.classList.remove('translate-y-10', 'opacity-0', 'pointer-events-none');
        clearTimeout(el._t);
        el._t = setTimeout(() => {
            el.classList.add('translate-y-10', 'opacity-0', 'pointer-events-none');
        }, 2200);
    }

    function copyText(text, label) {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast(label || 'Đã sao chép!')).catch(() => fallbackCopy(text, label));
        } else {
            fallbackCopy(text, label);
        }
    }

    function fallbackCopy(text, label) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            showToast(label || 'Đã sao chép!');
        } catch (_) {
            showToast('Không thể sao chép tự động');
        }
    }

    function badgeCls(tone) {
        return BADGE_MAP[tone] || BADGE_MAP.slate;
    }

    function getActiveMethod() {
        const methods = state.data?.methods || [];
        return methods.find(m => m.id === state.activeMethodId) || methods[0] || null;
    }

    function renderHero(d) {
        const draws = d.recentDraws || [];
        const ribbonHtml = draws.map((dr, idx) => {
            const isLatest = idx === draws.length - 1;
            return `
                <div class="htc-day-card ${isLatest ? 'htc-day-card-latest' : ''} px-3 py-2 min-w-[78px] text-center">
                    <div class="text-[10px] font-bold ${isLatest ? 'text-amber-300' : 'text-slate-300'}">${esc(fmtDayMonth(dr.date))}</div>
                    <div class="font-mono text-base font-black text-white leading-tight mt-0.5">${esc(dr.special)}</div>
                    <div class="flex items-center justify-center gap-1 mt-1">
                        <span class="htc-pill-head text-[10px] px-1.5 py-0.2">Đ${dr.head}</span>
                        <span class="htc-pill-tail text-[10px] px-1.5 py-0.2">T${dr.tail}</span>
                    </div>
                </div>
            `;
        }).join('');

        return `
        <section class="bm-hero rounded-3xl p-6 sm:p-7 text-white shadow-xl border border-slate-700/60">
            <div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                <div class="space-y-3 max-w-2xl">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 text-[11px] font-extrabold text-emerald-200">
                            <i class="bi bi-shield-fill-check"></i>Strict PIT 2007–2026 (${fmtNum(d.totalDraws, 0)} kỳ)
                        </span>
                        <span class="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 px-3 py-1 text-[11px] font-extrabold text-rose-200">
                            Ôm &lt; 36 số (tối đa ${d.maxOmCount}s)
                        </span>
                        <span class="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-[11px] font-extrabold text-amber-200">
                            Tỷ lệ duy nhất: 1 Ăn ${d.payout}
                        </span>
                    </div>
                    <h1 class="text-2xl sm:text-3xl font-black tracking-tight text-white">
                        Ôm Đề &lt; 36 Số — Dự Đoán Các Con <span class="text-emerald-300">KHÔNG Về</span>
                    </h1>
                    <p class="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        Thống kê toàn bộ <strong>10 phương pháp Ôm Đề (20–35 số)</strong> theo Strict Point-In-Time (chỉ dùng dữ liệu trước ngày đánh).
                        Gồm dự đoán hôm nay <strong class="text-amber-300">${esc(fmtShortDate(d.targetDate))}</strong>, phân tích vượt ngẫu nhiên trung thực (lift/z-score) và thống kê đầy đủ theo Năm · Tháng · Tuần · Nhật ký từng ngày.
                    </p>
                </div>

                <div class="flex flex-col gap-2 lg:items-end">
                    <div class="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                        7 kỳ ĐB gần nhất (mới nhất: ${esc(fmtShortDate(d.latestDate))})
                    </div>
                    <div class="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1 max-w-full">
                        ${ribbonHtml}
                    </div>
                </div>
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6 pt-5 border-t border-white/15">
                <div class="rounded-2xl bg-white/10 border border-white/15 p-3">
                    <div class="text-[11px] font-bold text-slate-300">Thu vào / ngày</div>
                    <div class="font-mono text-base sm:text-lg font-black text-white mt-0.5">E × đơn vị</div>
                    <div class="text-[10px] text-slate-300 mt-0.5">Với 1 ≤ E ≤ 35 số</div>
                </div>
                <div class="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 p-3">
                    <div class="text-[11px] font-bold text-emerald-200">Ôm THẮNG (Không về)</div>
                    <div class="font-mono text-base sm:text-lg font-black text-emerald-300 mt-0.5">+E × đơn vị</div>
                    <div class="text-[10px] text-emerald-100/80 mt-0.5">Ăn trọn 100% tiền ôm</div>
                </div>
                <div class="rounded-2xl bg-rose-500/15 border border-rose-400/30 p-3">
                    <div class="text-[11px] font-bold text-rose-200">Ôm THUA (Bị trúng)</div>
                    <div class="font-mono text-base sm:text-lg font-black text-rose-300 mt-0.5">−(${d.payout} − E)</div>
                    <div class="text-[10px] text-rose-100/80 mt-0.5">Đền ${d.payout} trừ tiền thu vào</div>
                </div>
                <div class="rounded-2xl bg-amber-500/15 border border-amber-400/30 p-3">
                    <div class="text-[11px] font-bold text-amber-200">Mốc ngẫu nhiên (Baseline)</div>
                    <div class="font-mono text-base sm:text-lg font-black text-amber-300 mt-0.5">+16.0% ROI_E</div>
                    <div class="text-[10px] text-amber-100/80 mt-0.5">Skill thật: ROI_E &gt; 16% &amp; z &gt; 0</div>
                </div>
            </div>
        </section>`;
    }

    function renderSmartPicks(d) {
        const byId = new Map((d.methods || []).map(m => [m.id, m]));
        const cards = [
            { key: 'smooth', title: 'Bền Vững Nhất', icon: 'bi-shield-check', panel: 'htc-panel-emerald', accent: 'text-emerald-800', note: 'Calmar & % tháng lãi cao nhất' },
            { key: 'maxProfit', title: 'Profit Cao Nhất', icon: 'bi-cash-stack', panel: 'htc-panel-rose', accent: 'text-rose-800', note: 'Tổng lợi nhuận 20 năm lớn nhất' },
            { key: 'topSkill', title: 'Skill Thật Cao Nhất', icon: 'bi-bullseye', panel: 'htc-panel-indigo', accent: 'text-indigo-800', note: 'Z-score vượt ngẫu nhiên cao nhất' },
            { key: 'bestRoiE', title: 'ROI / Tiền Ôm #1', icon: 'bi-gem', panel: 'htc-panel-amber', accent: 'text-amber-800', note: 'Hiệu suất mỗi đồng thu vào cao nhất' }
        ];

        const cardHtml = cards.map(c => {
            const m = byId.get(d.picks?.[c.key]);
            if (!m) return '';
            const st = m.stats;
            const active = m.id === state.activeMethodId;
            return `
            <button type="button" data-pick-method="${esc(m.id)}"
                class="text-left rounded-2xl p-4 transition-all border-2 ${c.panel} ${active ? 'ring-2 ring-slate-900 border-slate-900 shadow-lg scale-[1.01]' : 'border-transparent hover:border-slate-400 shadow-sm'}">
                <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide ${c.accent}">
                        <i class="bi ${c.icon}"></i>${esc(c.title)}
                    </span>
                    <span class="font-mono text-[11px] font-black px-2 py-0.5 rounded-full bg-white/80 text-slate-800 border border-slate-300">
                        ${m.E}s
                    </span>
                </div>
                <div class="text-sm font-black text-slate-900 mt-1.5 truncate">${esc(m.shortName)}</div>
                <div class="text-[11px] text-slate-600 mt-0.5">${esc(c.note)}</div>
                <div class="grid grid-cols-3 gap-1.5 mt-3 pt-2.5 border-t border-slate-300/60 text-center">
                    <div>
                        <div class="text-[10px] font-bold text-slate-500">ROI_E</div>
                        <div class="font-mono text-xs font-black text-emerald-700">${fmtPct(st.roiE, 1, true)}</div>
                    </div>
                    <div>
                        <div class="text-[10px] font-bold text-slate-500">Tổng lãi</div>
                        <div class="font-mono text-xs font-black text-slate-900">${fmtMoney(st.profitM, true)}</div>
                    </div>
                    <div>
                        <div class="text-[10px] font-bold text-slate-500">Cal / z</div>
                        <div class="font-mono text-xs font-black text-indigo-700">${fmtNum(st.calmar, 2)} / ${fmtZ(st.zScore)}</div>
                    </div>
                </div>
            </button>`;
        }).join('');

        const quickIds = [
            { id: d.picks?.balanced, label: 'Cân bằng nhất' },
            { id: d.picks?.bestWeek, label: 'Tuần lãi cao nhất' }
        ].filter(x => x.id && byId.has(x.id));

        const quickHtml = quickIds.map(q => {
            const m = byId.get(q.id);
            const active = m.id === state.activeMethodId;
            return `
            <button type="button" data-pick-method="${esc(m.id)}"
                class="bm-pill-btn px-3 py-1.5 rounded-full text-xs font-bold border transition ${active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'}">
                <span class="text-[10px] uppercase opacity-75 mr-1">${esc(q.label)}:</span>${esc(m.shortName)}
                <span class="font-mono ml-1 ${active ? 'text-emerald-300' : 'text-emerald-700'}">(${m.weekly.posPct}%W)</span>
            </button>`;
        }).join('');

        return `
        <section class="htc-light-card p-5 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                    <h2 class="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                        <i class="bi bi-stars text-amber-500"></i>Gợi Ý Chọn Nhanh Theo Mục Tiêu
                    </h2>
                    <p class="text-xs text-slate-600">Bấm vào từng thẻ để xem dự đoán hôm nay, giải thích chi tiết và thống kê Năm / Tháng / Tuần / Từng ngày.</p>
                </div>
                <div class="flex flex-wrap items-center gap-2">${quickHtml}</div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">${cardHtml}</div>
        </section>`;
    }

    function renderComparisonTable(d) {
        const rows = (d.methods || []).map(m => {
            const st = m.stats;
            const active = m.id === state.activeMethodId;
            const liftCls = st.liftPct >= 1 ? 'text-emerald-700 font-black' : (st.liftPct > 0 ? 'text-emerald-600 font-bold' : 'text-rose-700 font-bold');
            const zCls = st.zScore >= 1.96 ? 'text-emerald-700 font-black' : (st.zScore > 0 ? 'text-indigo-700 font-bold' : 'text-slate-600');
            const r26Cls = st.roi2026 >= 20 ? 'text-emerald-700 font-black' : (st.roi2026 >= 0 ? 'text-slate-800 font-bold' : 'text-rose-700 font-black');
            const playBadge = m.today?.played
                ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">ĐỦ ĐK</span>'
                : '<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black">NGHỈ</span>';

            return `
            <tr data-pick-method="${esc(m.id)}"
                class="cursor-pointer transition ${active ? 'bg-indigo-50/90 ring-1 ring-inset ring-indigo-400' : 'hover:bg-slate-50'}">
                <td class="py-3 px-3">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-black text-slate-900 text-xs sm:text-sm">${esc(m.shortName)}</span>
                        <span class="px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${badgeCls(m.badgeCls)}">${esc(m.badge)}</span>
                        ${playBadge}
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5">${esc(m.name)}</div>
                </td>
                <td class="py-3 px-2.5 text-center font-mono text-xs font-black text-slate-900">
                    ${m.E}s
                    <div class="text-[10px] text-slate-500 font-semibold">${m.gate === 'ALL' ? '100%' : m.gate}</div>
                </td>
                <td class="py-3 px-2.5 text-center font-mono text-xs">
                    <span class="font-black text-emerald-700">${st.wins}</span>/<span class="font-bold text-rose-700">${st.losses}</span>
                    <div class="text-[10px] text-slate-500">${st.playedDays}k (${fmtPct(st.coveragePct, 0)})</div>
                </td>
                <td class="py-3 px-2.5 text-center font-mono text-xs">
                    <div class="font-black text-slate-900">${fmtPct(st.winRate, 2)} <span class="text-slate-400 font-normal">/ ${fmtPct(st.randomWinRate, 1)}</span></div>
                    <div class="text-[10px]"><span class="${liftCls}">${fmtPct(st.liftPct, 2, true)}</span> · <span class="${zCls}">z=${fmtZ(st.zScore)}</span></div>
                </td>
                <td class="py-3 px-2.5 text-center font-mono text-xs">
                    <div class="font-black text-emerald-700">${fmtPct(st.roiE, 1, true)}</div>
                    <div class="text-[10px] text-slate-600">R: ${fmtPct(st.roiRisk, 1, true)}</div>
                </td>
                <td class="py-3 px-2.5 text-right font-mono text-xs">
                    <div class="font-black text-slate-900">${fmtMoney(st.profitM, true)}</div>
                    <div class="text-[10px] text-slate-500">DD ${fmtMoney(st.maxDDM)} · Cal ${fmtNum(st.calmar, 2)}</div>
                </td>
                <td class="py-3 px-2.5 text-center font-mono text-[11px]">
                    <div class="font-black text-slate-900">${m.yearly.pos}/${m.yearly.total} năm</div>
                    <div class="text-[10px] text-slate-600">T:${fmtPct(m.monthly.posPct, 0)} · Tu:${fmtPct(m.weekly.posPct, 0)}</div>
                </td>
                <td class="py-3 px-3 text-right font-mono text-xs">
                    <div class="${r26Cls}">${fmtPct(st.roi2026, 1, true)}</div>
                    <div class="text-[10px] text-slate-500">${fmtMoney(st.profit2026M, true)}</div>
                </td>
            </tr>`;
        }).join('');

        return `
        <section class="htc-light-card p-5 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                    <h2 class="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                        <i class="bi bi-table text-indigo-600"></i>Bảng So Sánh 10 Phương Pháp Ôm Đề (&lt; 36 Số · 1 Ăn 84)
                    </h2>
                    <p class="text-xs text-slate-600">Đơn vị tiền hiện tại: <strong>${esc(UNIT_OPTIONS.find(u => u.scale === state.unitScale)?.label || '1M/số')}</strong> · Bấm bất kỳ dòng nào để xem chi tiết &amp; danh sách số Ôm hôm nay.</p>
                </div>
                <div class="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200">
                    ${UNIT_OPTIONS.map(u => `
                        <button type="button" data-unit-scale="${u.scale}"
                            class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition ${state.unitScale === u.scale ? 'bg-slate-900 text-white shadow' : 'text-slate-700 hover:bg-white'}">
                            ${esc(u.label)}
                        </button>
                    `).join('')}
                </div>
            </div>
            <div class="overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200">
                <table class="htc-clean-table w-full min-w-[920px] text-left border-collapse">
                    <thead>
                        <tr class="bg-slate-100 text-slate-700 text-[11px] uppercase tracking-wider font-extrabold border-b border-slate-200">
                            <th class="py-2.5 px-3">Phương pháp &amp; Nhãn</th>
                            <th class="py-2.5 px-2.5 text-center">Số Ôm (E)</th>
                            <th class="py-2.5 px-2.5 text-center">W / L / Kỳ</th>
                            <th class="py-2.5 px-2.5 text-center">Không về vs NN (z)</th>
                            <th class="py-2.5 px-2.5 text-center">ROI_E / ROI_R</th>
                            <th class="py-2.5 px-2.5 text-right">Tổng Lãi / MaxDD</th>
                            <th class="py-2.5 px-2.5 text-center">Năm / Tháng / Tuần</th>
                            <th class="py-2.5 px-3 text-right">2026</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200 bg-white">${rows}</tbody>
                </table>
            </div>
        </section>`;
    }

    function renderActiveMethodDetail(d, m) {
        if (!m) return '';
        const t = m.today || {};
        const st = m.stats || {};
        const nums = t.omNumbers || [];
        const omSet = new Set(nums);
        const E = nums.length;
        const unitLabel = UNIT_OPTIONS.find(u => u.scale === state.unitScale)?.label || '1M/số';
        const reserveSuggestedM = Math.max((d.payout - E) * 8, st.maxDDM || 0);

        const statusBanner = t.played
            ? `<div class="rounded-2xl bg-emerald-50 border border-emerald-300 p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5">
                        <span class="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white"><i class="bi bi-check-lg text-lg"></i></span>
                        <div>
                            <div class="text-xs sm:text-sm font-black text-emerald-900">ĐỦ ĐIỀU KIỆN ÔM HÔM NAY (${esc(fmtShortDate(d.targetDate))})</div>
                            <div class="text-[11px] text-emerald-800">Danh sách gồm đúng <strong>${E} số</strong> (&lt; 36 số) · Tỷ lệ thắng ngẫu nhiên ${fmtPct(t.randomWinRate, 0)} · Hòa vốn ${fmtPct(t.breakevenWinRate, 2)}</div>
                        </div>
                    </div>
                    <button type="button" id="btnCopyOmNums" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-black transition shadow-sm">
                        <i class="bi bi-clipboard-check"></i>Sao chép ${E} số Ôm
                    </button>
               </div>`
            : `<div class="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5">
                        <span class="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white"><i class="bi bi-pause-fill text-lg"></i></span>
                        <div>
                            <div class="text-xs sm:text-sm font-black text-amber-950">TẠM NGHỈ LỌC BIÊN (${esc(fmtShortDate(d.targetDate))})</div>
                            <div class="text-[11px] text-amber-900">Kỳ này chưa đạt ngưỡng biên tách <strong>${m.gate}</strong>. Dưới đây vẫn hiển thị ${E} số tham khảo yếu nhất để bạn theo dõi.</div>
                        </div>
                    </div>
                    <button type="button" id="btnCopyOmNums" class="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 text-xs font-black transition shadow-sm">
                        <i class="bi bi-clipboard"></i>Copy ${E} số tham khảo
                    </button>
               </div>`;

        const chipsHtml = nums.map(n => `
            <span class="inline-flex items-center justify-center font-mono text-xs font-black rounded-lg px-2 py-1 bg-rose-100 text-rose-900 border border-rose-300">${esc(n)}</span>
        `).join('');

        let matrixRows = '';
        for (let r = 0; r < 10; r++) {
            let cells = '';
            for (let c = 0; c < 10; c++) {
                const code = `${r}${c}`;
                const isOm = omSet.has(code);
                cells += `<div class="font-mono text-[11px] font-bold text-center py-1 rounded ${isOm ? 'bg-rose-600 text-white shadow-sm ring-1 ring-rose-700' : 'bg-slate-100 text-slate-400'}">${code}</div>`;
            }
            matrixRows += `<div class="grid grid-cols-10 gap-1">${cells}</div>`;
        }

        const stCur = st.streaks || {};
        const curBadge = stCur.currentType === 'W'
            ? `<span class="text-emerald-700 font-black">THẮNG ${stCur.currentLen} kỳ</span>`
            : `<span class="text-rose-700 font-black">THUA ${stCur.currentLen} kỳ</span>`;

        return `
        <section class="htc-light-card p-5 space-y-5">
            <div class="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                <div>
                    <div class="flex items-center gap-2 flex-wrap">
                        <h2 class="text-lg sm:text-xl font-black text-slate-900">${esc(m.shortName)}</h2>
                        <span class="px-2 py-0.5 rounded-full border text-[10px] font-black uppercase ${badgeCls(m.badgeCls)}">${esc(m.badge)}</span>
                        <span class="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">${E} số · ${m.gate === 'ALL' ? 'Chơi 100% kỳ' : `Lọc ${m.gate}`}</span>
                    </div>
                    <div class="text-xs text-slate-600 mt-1">${esc(m.name)}</div>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[11px] font-bold text-slate-500 mr-1">Mức ôm:</span>
                    ${UNIT_OPTIONS.map(u => `
                        <button type="button" data-unit-scale="${u.scale}"
                            class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${state.unitScale === u.scale ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'}">
                            ${esc(u.label)}
                        </button>
                    `).join('')}
                </div>
            </div>

            ${statusBanner}

            <!-- Exposure & Money Flow -->
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div class="htc-panel-sky rounded-2xl p-3.5 border border-sky-200">
                    <div class="text-[11px] font-bold text-sky-900">Tiền thu vào (${esc(unitLabel)})</div>
                    <div class="font-mono text-lg font-black text-sky-950 mt-0.5">${fmtMoney(E)}</div>
                    <div class="text-[10px] text-sky-800">${E} số × ${esc(unitLabel)}</div>
                </div>
                <div class="htc-panel-emerald rounded-2xl p-3.5 border border-emerald-200">
                    <div class="text-[11px] font-bold text-emerald-900">Nếu ĐB KHÔNG về (Thắng)</div>
                    <div class="font-mono text-lg font-black text-emerald-800 mt-0.5">${fmtMoney(E, true)}</div>
                    <div class="text-[10px] text-emerald-800">Tỉ lệ LS: ${fmtPct(st.winRate, 2)} (NN ${fmtPct(st.randomWinRate, 0)})</div>
                </div>
                <div class="htc-panel-rose rounded-2xl p-3.5 border border-rose-200">
                    <div class="text-[11px] font-bold text-rose-900">Nếu ĐB trúng 1 số (Thua)</div>
                    <div class="font-mono text-lg font-black text-rose-800 mt-0.5">${fmtMoney(-(d.payout - E), true)}</div>
                    <div class="text-[10px] text-rose-800">Đền ${fmtMoney(d.payout)} − thu ${fmtMoney(E)}</div>
                </div>
                <div class="htc-panel-amber rounded-2xl p-3.5 border border-amber-200">
                    <div class="text-[11px] font-bold text-amber-900">Vốn dự phòng gợi ý</div>
                    <div class="font-mono text-lg font-black text-amber-950 mt-0.5">${fmtMoney(reserveSuggestedM)}</div>
                    <div class="text-[10px] text-amber-900">Theo MaxDD 20Y (${fmtMoney(st.maxDDM)})</div>
                </div>
            </div>

            <!-- Detailed Explanation -->
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div class="htc-panel-indigo rounded-2xl p-4 border border-indigo-200">
                    <div class="text-[11px] font-black uppercase text-indigo-900 flex items-center gap-1.5 mb-1.5">
                        <i class="bi bi-lightbulb-fill"></i>Lý do chọn hôm nay (${esc(fmtShortDate(d.targetDate))})
                    </div>
                    <p class="text-xs text-slate-800 leading-relaxed">${esc(t.liveReason)}</p>
                </div>
                <div class="htc-panel-soft rounded-2xl p-4 border border-slate-200">
                    <div class="text-[11px] font-black uppercase text-slate-800 flex items-center gap-1.5 mb-1.5">
                        <i class="bi bi-cpu-fill text-indigo-600"></i>Cách phương pháp hoạt động
                    </div>
                    <p class="text-xs text-slate-700 leading-relaxed">${esc(m.howItWorks)}</p>
                </div>
                <div class="htc-panel-emerald rounded-2xl p-4 border border-emerald-200">
                    <div class="text-[11px] font-black uppercase text-emerald-900 flex items-center gap-1.5 mb-1.5">
                        <i class="bi bi-award-fill"></i>Phù hợp với ai?
                    </div>
                    <p class="text-xs text-slate-800 leading-relaxed">${esc(m.recommendedFor)}</p>
                </div>
            </div>

            <!-- Numbers & 10x10 Matrix -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div class="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div class="flex items-center justify-between">
                        <div class="text-xs font-black text-slate-900 uppercase">
                            <i class="bi bi-shield-x text-rose-600 mr-1"></i>Danh sách ${E} số ÔM (dự đoán KHÔNG về)
                        </div>
                        <span class="text-[11px] font-mono text-slate-500">Đã sắp tăng dần</span>
                    </div>
                    <div class="flex flex-wrap gap-1.5">${chipsHtml}</div>
                    <div class="rounded-xl bg-white border border-slate-200 p-2.5 text-[11px] font-mono text-slate-700 break-all">
                        ${esc(nums.join(', '))}
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-center">
                        <div>
                            <div class="text-[10px] font-bold text-slate-500">Disc 07–18</div>
                            <div class="font-mono text-xs font-black text-slate-900">${fmtPct(st.discRoiE, 1, true)} <span class="text-[10px] text-slate-500">(z=${fmtZ(st.discZ)})</span></div>
                        </div>
                        <div>
                            <div class="text-[10px] font-bold text-slate-500">Hold 19–26</div>
                            <div class="font-mono text-xs font-black text-emerald-700">${fmtPct(st.holdRoiE, 1, true)} <span class="text-[10px] text-slate-500">(z=${fmtZ(st.holdZ)})</span></div>
                        </div>
                        <div>
                            <div class="text-[10px] font-bold text-slate-500">Chuỗi max W/L</div>
                            <div class="font-mono text-xs font-black text-slate-900"><span class="text-emerald-700">${stCur.maxWinStreak || 0}W</span> / <span class="text-rose-700">${stCur.maxLossStreak || 0}L</span></div>
                        </div>
                        <div>
                            <div class="text-[10px] font-bold text-slate-500">Chuỗi hiện tại</div>
                            <div class="font-mono text-xs">${curBadge}</div>
                        </div>
                    </div>
                </div>

                <div class="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <div class="flex items-center justify-between flex-wrap gap-2">
                        <div class="text-xs font-black text-slate-900 uppercase">Ma trận 00–99 (${E} số Ôm / ${100 - E} số ngoài)</div>
                        <div class="flex items-center gap-2 text-[10px] font-bold">
                            <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded bg-rose-600 inline-block"></span>Ôm (không về)</span>
                            <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded bg-slate-200 inline-block"></span>Số còn lại</span>
                        </div>
                    </div>
                    <div class="space-y-1">${matrixRows}</div>
                </div>
            </div>
        </section>`;
    }

    function renderPeriodSummaryStrip(periodObj, label) {
        if (!periodObj) return '';
        const best = periodObj.best;
        const worst = periodObj.worst;
        return `
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-3">
            <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <div class="text-[10px] font-bold uppercase text-emerald-800">${esc(label)} có lãi</div>
                <div class="font-mono text-base font-black text-emerald-900 mt-0.5">${periodObj.pos}/${periodObj.total} <span class="text-xs">(${fmtPct(periodObj.posPct, 1)})</span></div>
            </div>
            <div class="rounded-xl bg-rose-50 border border-rose-200 p-3">
                <div class="text-[10px] font-bold uppercase text-rose-800">Chuỗi ${esc(label.toLowerCase())} lỗ max</div>
                <div class="font-mono text-base font-black text-rose-900 mt-0.5">${periodObj.maxLossStreak} ${esc(label.toLowerCase())}</div>
            </div>
            <div class="rounded-xl bg-sky-50 border border-sky-200 p-3">
                <div class="text-[10px] font-bold uppercase text-sky-800">Tốt nhất</div>
                <div class="font-mono text-sm font-black text-sky-950 mt-0.5">${best ? `${esc(best.key)}: ${fmtMoney(best.profM, true)}` : '—'}</div>
            </div>
            <div class="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <div class="text-[10px] font-bold uppercase text-amber-800">Kém nhất</div>
                <div class="font-mono text-sm font-black text-amber-950 mt-0.5">${worst ? `${esc(worst.key)}: ${fmtMoney(worst.profM, true)}` : '—'}</div>
            </div>
        </div>`;
    }

    function renderPeriodTable(items, periodTitle) {
        const rows = (items || []).map(x => {
            const pfCls = x.profM > 0 ? 'text-emerald-700 font-black' : (x.profM < 0 ? 'text-rose-700 font-black' : 'text-slate-500');
            return `
            <tr class="hover:bg-slate-50">
                <td class="py-2 px-3 font-mono text-xs font-black text-slate-900">${esc(x.key)}</td>
                <td class="py-2 px-2.5 text-center font-mono text-xs">${x.n}</td>
                <td class="py-2 px-2.5 text-center font-mono text-xs"><span class="text-emerald-700 font-bold">${x.w}</span>/<span class="text-rose-700 font-bold">${x.l}</span></td>
                <td class="py-2 px-2.5 text-center font-mono text-xs font-bold text-slate-900">${fmtPct(x.wr, 1)}</td>
                <td class="py-2 px-2.5 text-center font-mono text-xs text-slate-700">${fmtNum(x.avgE, 1)}s</td>
                <td class="py-2 px-2.5 text-right font-mono text-xs text-slate-700">${fmtMoney(x.volM)}</td>
                <td class="py-2 px-2.5 text-right font-mono text-xs ${pfCls}">${fmtMoney(x.profM, true)}</td>
                <td class="py-2 px-2.5 text-right font-mono text-xs ${pfCls}">${fmtPct(x.roiE, 1, true)}</td>
                <td class="py-2 px-3 text-right font-mono text-xs font-bold text-slate-700">${fmtMoney(x.cumM, true)}</td>
            </tr>`;
        }).join('');

        return `
        <div class="overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200">
            <table class="htc-clean-table w-full min-w-[760px] text-left border-collapse">
                <thead>
                    <tr class="bg-slate-100 text-slate-700 text-[11px] uppercase font-extrabold border-b border-slate-200">
                        <th class="py-2.5 px-3">${esc(periodTitle)}</th>
                        <th class="py-2.5 px-2.5 text-center">Kỳ</th>
                        <th class="py-2.5 px-2.5 text-center">W / L</th>
                        <th class="py-2.5 px-2.5 text-center">Tỷ lệ thắng</th>
                        <th class="py-2.5 px-2.5 text-center">TB Số Ôm</th>
                        <th class="py-2.5 px-2.5 text-right">Tổng tiền ôm</th>
                        <th class="py-2.5 px-2.5 text-right">Lãi / Lỗ</th>
                        <th class="py-2.5 px-2.5 text-right">ROI_E</th>
                        <th class="py-2.5 px-3 text-right">Lũy kế</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 bg-white">${rows}</tbody>
            </table>
        </div>`;
    }

    function renderLedgerTable(m) {
        const all = m.recentLedger || [];
        const shown = state.showAllLedger ? all : all.slice(0, 45);
        const rows = shown.map((row, idx) => {
            let resHtml = '';
            let pfCls = 'text-slate-400';
            if (row.skip) {
                resHtml = `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">NGHỈ (${esc(row.skip === 'LOW_SPREAD' ? 'Biên yếu' : '>35s')})</span>`;
            } else if (row.w === 1) {
                resHtml = `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">ÔM THẮNG</span>`;
                pfCls = 'text-emerald-700 font-black';
            } else {
                resHtml = `<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-black">BỊ TRÚNG</span>`;
                pfCls = 'text-rose-700 font-black';
            }
            const prevRow = all[idx + 1];
            const prevSet = prevRow ? new Set(prevRow.nums || []) : null;
            const addedCount = prevSet ? (row.nums || []).filter(n => !prevSet.has(n)).length : 0;
            const diffBadge = prevSet
                ? (addedCount > 0
                    ? `<span class="ml-1.5 rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 text-[10px] font-bold">Đổi ${addedCount}s</span>`
                    : `<span class="ml-1.5 rounded bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[10px] font-bold">Giữ nguyên</span>`)
                : '';
            const numsPreview = (row.nums || []).join(' ');
            const isOpen = state.expandedDate === row.d;
            const expandRow = isOpen ? `
            <tr class="bg-slate-50/90">
                <td colspan="7" class="px-4 py-3 border-b border-slate-200">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span class="text-xs font-black text-slate-900">Đủ ${row.e} số Ôm Đề ngày ${esc(fmtShortDate(row.d))} ${diffBadge}</span>
                        <span class="text-[11px] text-slate-600">Đỏ = ĐB trúng · Viền vàng = số mới đổi so với kỳ trước</span>
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                        ${(row.nums || []).map(n => {
                            const isHit = n === row.sp;
                            const isNew = prevSet && !prevSet.has(n);
                            const cls = isHit
                                ? 'bg-rose-600 text-white border-rose-700'
                                : (isNew ? 'bg-amber-50 text-amber-950 border-amber-500 ring-1 ring-amber-400' : 'bg-white text-slate-800 border-slate-300');
                            return `<span class="inline-flex items-center font-mono text-[11px] font-black px-2 py-0.5 rounded border ${cls}">${esc(n)}</span>`;
                        }).join('')}
                    </div>
                </td>
            </tr>` : '';

            return `
            <tr data-ledger-toggle="${esc(row.d)}" class="hover:bg-slate-50 cursor-pointer">
                <td class="py-2 px-3 font-mono text-xs font-bold text-slate-900 whitespace-nowrap"><i class="bi ${isOpen ? 'bi-chevron-down text-emerald-700' : 'bi-chevron-right text-slate-400'} mr-1 text-[10px]"></i>${esc(fmtShortDate(row.d))}</td>
                <td class="py-2 px-2 text-center font-mono text-xs font-black text-indigo-800">${esc(row.sp)}</td>
                <td class="py-2 px-2 text-center font-mono text-xs font-bold text-slate-700">${row.e}s</td>
                <td class="py-2 px-2 text-center whitespace-nowrap">${resHtml}</td>
                <td class="py-2 px-2 text-right font-mono text-xs ${pfCls} whitespace-nowrap">${row.skip ? '—' : fmtMoney(row.p, true)}</td>
                <td class="py-2 px-2 text-right font-mono text-xs font-bold text-slate-700 whitespace-nowrap">${row.cum != null ? fmtMoney(row.cum, true) : '—'}</td>
                <td data-ledger-hover="${idx}" class="py-2 px-3 font-mono text-[10px] text-slate-600 max-w-[320px] truncate">${diffBadge} <span class="ml-1">${esc(numsPreview)}</span></td>
            </tr>${expandRow}`;
        }).join('');

        const toggleBtn = all.length > 45
            ? `<div class="mt-3 text-center">
                   <button type="button" id="btnToggleLedger"
                       class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition">
                       ${state.showAllLedger ? `Thu gọn còn 45 kỳ gần nhất` : `Xem đủ ${all.length} kỳ gần nhất`}
                   </button>
               </div>`
            : '';

        return `
        <div class="overflow-x-auto custom-scrollbar rounded-2xl border border-slate-200">
            <table class="htc-clean-table w-full min-w-[780px] text-left border-collapse">
                <thead>
                    <tr class="bg-slate-100 text-slate-700 text-[11px] uppercase font-extrabold border-b border-slate-200">
                        <th class="py-2.5 px-3">Ngày</th>
                        <th class="py-2.5 px-2 text-center">ĐB</th>
                        <th class="py-2.5 px-2 text-center">Số Ôm</th>
                        <th class="py-2.5 px-2 text-center">Kết quả</th>
                        <th class="py-2.5 px-2 text-right">Lãi / Lỗ</th>
                        <th class="py-2.5 px-2 text-right">Lũy kế</th>
                        <th class="py-2.5 px-3">Dàn số Ôm (di chuột hoặc bấm để xem đủ)</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 bg-white">${rows}</tbody>
            </table>
        </div>${toggleBtn}`;
    }

    function renderHistorySection(m) {
        if (!m) return '';
        const tabs = [
            { id: 'yearly', label: `Theo Năm (${m.yearly.total} năm)` },
            { id: 'monthly', label: `Theo Tháng (${m.monthly.items.length}T gần nhất)` },
            { id: 'weekly', label: `Theo Tuần (${m.weekly.items.length}W gần nhất)` },
            { id: 'ledger', label: `Nhật Ký Từng Ngày (${(m.recentLedger || []).length} kỳ)` }
        ];

        let bodyHtml = '';
        if (state.histTab === 'yearly') {
            bodyHtml = renderPeriodSummaryStrip(m.yearly, 'Năm') + renderPeriodTable(m.yearly.items, 'Năm');
        } else if (state.histTab === 'monthly') {
            bodyHtml = renderPeriodSummaryStrip(m.monthly, 'Tháng') + renderPeriodTable(m.monthly.items, 'Tháng');
        } else if (state.histTab === 'weekly') {
            bodyHtml = renderPeriodSummaryStrip(m.weekly, 'Tuần') + renderPeriodTable(m.weekly.items, 'Tuần (ISO)');
        } else {
            bodyHtml = renderLedgerTable(m);
        }

        return `
        <section class="htc-light-card p-5 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                    <h2 class="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                        <i class="bi bi-calendar3 text-emerald-600"></i>Thống Kê Lịch Sử Strict PIT — ${esc(m.shortName)}
                    </h2>
                    <p class="text-xs text-slate-600">Tất cả số liệu đã tính theo đúng tỷ lệ <strong>1 Ăn 84</strong> ở mức ôm <strong>${esc(UNIT_OPTIONS.find(u => u.scale === state.unitScale)?.label || '1M/số')}</strong>.</p>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3">
                ${tabs.map(tb => `
                    <button type="button" data-hist-tab="${tb.id}"
                        class="px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${state.histTab === tb.id ? 'bg-slate-900 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                        ${esc(tb.label)}
                    </button>
                `).join('')}
            </div>
            ${bodyHtml}
        </section>`;
    }

    function renderHonestNote(d) {
        return `
        <section class="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 sm:p-5 text-slate-900">
            <div class="flex items-start gap-3">
                <i class="bi bi-info-circle-fill text-amber-600 text-lg mt-0.5 shrink-0"></i>
                <div class="space-y-1">
                    <div class="text-xs font-black uppercase tracking-wide text-amber-900">Ghi chú khoa học &amp; trung thực toán học</div>
                    <p class="text-xs leading-relaxed text-amber-950">${esc(d.honestNote)}</p>
                </div>
            </div>
        </section>`;
    }

    function bindEvents() {
        root.querySelectorAll('[data-pick-method]').forEach(el => {
            el.addEventListener('click', () => {
                const id = el.getAttribute('data-pick-method');
                if (!id || id === state.activeMethodId) return;
                state.activeMethodId = id;
                state.showAllLedger = false;
                render(true);
            });
        });

        root.querySelectorAll('[data-unit-scale]').forEach(el => {
            el.addEventListener('click', () => {
                const sc = parseFloat(el.getAttribute('data-unit-scale'));
                if (!Number.isFinite(sc) || sc === state.unitScale) return;
                state.unitScale = sc;
                render(true);
            });
        });

        root.querySelectorAll('[data-hist-tab]').forEach(el => {
            el.addEventListener('click', () => {
                const tab = el.getAttribute('data-hist-tab');
                if (!tab || tab === state.histTab) return;
                state.histTab = tab;
                render(true);
            });
        });

        const btnCopy = document.getElementById('btnCopyOmNums');
        if (btnCopy) {
            btnCopy.addEventListener('click', () => {
                const m = getActiveMethod();
                const nums = m?.today?.omNumbers || [];
                copyText(nums.join(' '), `Đã copy ${nums.length} số Ôm (${m?.shortName || ''})`);
            });
        }

        const btnToggle = document.getElementById('btnToggleLedger');
        if (btnToggle) {
            btnToggle.addEventListener('click', () => {
                state.showAllLedger = !state.showAllLedger;
                render(true);
            });
        }

        root.querySelectorAll('[data-ledger-toggle]').forEach(el => {
            el.addEventListener('click', () => {
                const dKey = el.getAttribute('data-ledger-toggle');
                state.expandedDate = state.expandedDate === dKey ? null : dKey;
                hideHoverTip();
                render(true);
            });
        });

        root.querySelectorAll('[data-ledger-hover]').forEach(el => {
            el.addEventListener('mouseenter', (ev) => {
                const idx = parseInt(el.getAttribute('data-ledger-hover'), 10);
                showHoverTip(idx, ev);
            });
            el.addEventListener('mousemove', positionHoverTip);
            el.addEventListener('mouseleave', hideHoverTip);
        });
    }

    function getHoverTipEl() {
        let el = document.getElementById('omDeHoverTip');
        if (!el) {
            el = document.createElement('div');
            el.id = 'omDeHoverTip';
            el.style.cssText = 'position:fixed;z-index:60;pointer-events:none;max-width:420px;display:none;';
            el.className = 'rounded-2xl border border-slate-300 bg-white p-3.5 shadow-2xl text-slate-900';
            document.body.appendChild(el);
        }
        return el;
    }

    function positionHoverTip(ev) {
        const el = document.getElementById('omDeHoverTip');
        if (!el || el.style.display === 'none') return;
        const pad = 14;
        const vw = window.innerWidth || 1200;
        const vh = window.innerHeight || 800;
        const rect = el.getBoundingClientRect();
        let left = (ev.clientX || 0) - Math.min(rect.width || 380, vw - 24) - pad;
        if (left < 12) left = Math.min((ev.clientX || 0) + pad, vw - (rect.width || 380) - 12);
        let top = (ev.clientY || 0) + pad;
        if (top + (rect.height || 180) > vh - 12) top = Math.max(12, (ev.clientY || 0) - (rect.height || 180) - pad);
        el.style.left = `${Math.max(12, left)}px`;
        el.style.top = `${Math.max(12, top)}px`;
    }

    function hideHoverTip() {
        const el = document.getElementById('omDeHoverTip');
        if (el) el.style.display = 'none';
    }

    function showHoverTip(idx, ev) {
        const m = getActiveMethod();
        const all = m?.recentLedger || [];
        const row = all[idx];
        if (!row) return;
        const prevRow = all[idx + 1];
        const prevSet = prevRow ? new Set(prevRow.nums || []) : null;
        const addedCount = prevSet ? (row.nums || []).filter(n => !prevSet.has(n)).length : 0;
        const tip = getHoverTipEl();
        tip.innerHTML = `
            <div class="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-200">
                <div class="text-xs font-black text-slate-900">${esc(fmtShortDate(row.d))} · ĐB <span class="text-indigo-700">${esc(row.sp)}</span> · ${row.e}s</div>
                <span class="rounded px-1.5 py-0.5 text-[10px] font-bold ${addedCount > 0 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600'}">
                    ${prevSet ? (addedCount > 0 ? `Đổi ${addedCount}s vs kỳ trước` : 'Giữ nguyên dàn') : `${row.e}s`}
                </span>
            </div>
            <div class="flex flex-wrap gap-1">
                ${(row.nums || []).map(n => {
                    const isHit = n === row.sp;
                    const isNew = prevSet && !prevSet.has(n);
                    const cls = isHit
                        ? 'bg-rose-600 text-white border-rose-700'
                        : (isNew ? 'bg-amber-50 text-amber-950 border-amber-500 ring-1 ring-amber-400' : 'bg-slate-100 text-slate-800 border-slate-200');
                    return `<span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${cls}">${esc(n)}</span>`;
                }).join('')}
            </div>
            <div class="mt-2 pt-1.5 border-t border-slate-100 text-[10px] text-slate-500">Đỏ = ĐB trúng · Viền vàng = số mới đổi · Bấm dòng để mở cố định</div>
        `;
        tip.style.display = 'block';
        positionHoverTip(ev);
    }

    function render(preserveScroll = false) {
        const y = preserveScroll ? (window.scrollY || 0) : 0;
        const d = state.data;
        if (!d) return;
        const active = getActiveMethod();

        root.innerHTML = [
            renderHero(d),
            renderSmartPicks(d),
            renderComparisonTable(d),
            renderActiveMethodDetail(d, active),
            renderHistorySection(active),
            renderHonestNote(d)
        ].join('');

        bindEvents();

        if (preserveScroll) {
            window.scrollTo(0, y);
        }
    }

    async function init() {
        try {
            const res = await fetch('/api/om-de', { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            if (!json || !json.success) throw new Error(json?.error || 'Dữ liệu không hợp lệ');
            state.data = json;
            state.activeMethodId = json.defaultMethodId || json.methods?.[0]?.id || null;
            render(false);
        } catch (err) {
            root.innerHTML = `
                <div class="htc-light-card p-8 text-center border border-rose-200">
                    <div class="inline-flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600 mb-2">
                        <i class="bi bi-exclamation-triangle-fill text-xl"></i>
                    </div>
                    <div class="text-sm font-black text-slate-900">Không tải được dữ liệu /api/om-de</div>
                    <div class="text-xs text-slate-600 mt-1">${esc(err?.message || 'Lỗi không xác định')}</div>
                </div>`;
        }
    }

    init();
})();
