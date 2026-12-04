/**
 * DAY-EDGE RADAR & MODERN AI FORECASTING LAB — STANDALONE TRACKER UI (/day-edge)
 * ------------------------------------------------------------------------------
 * Theo dõi độc lập:
 *   1. Đèn Tín Hiệu Chất Lượng Ngày (Lô & Xiên 2: 3 năm OOS | Đề 10s: Tham khảo 2026)
 *   2. Phòng Lab 4 Mô Hình AI Hiện Đại (FTRL · ALiBi Transformer · GNN Diffusion · Hawkes) & Hợp Nhất 9-AI
 *   3. Nhật Ký Đối Soát Độc Lập (Chọn Từ ngày – Đến ngày + Lọc Cấp Đèn + Xem chi tiết số đã đánh)
 */
(function () {
    'use strict';

    const state = {
        data: null,
        champTab: 'primary', // 'primary' | 'runnerUp' | 'fixedBackup'
        benchTab: 'lo3y', // 'lo3y' | 'de2026'
        ledgerStrategy: 'lo_10ai_clean_veto',
        ledgerEdgeFilter: 'ALL', // 'ALL' | 'GOLD' | 'GOOD' | 'NEUTRAL' | 'RED'
        fromDate: '',
        toDate: '',
        activePreset: 'live',
        expandAll: false,
        expandedDates: new Set(),
        showAllRows: false
    };

    const STRATEGY_OPTIONS = [
        { id: 'lo_10ai_clean_veto', label: '🏆 [Đề Xuất #1] Lô 10-AI Pure Không Rơi + Veto 25 Đáy (~6.1M · 7Y z=+3.85)', type: 'LO' },
        { id: 'lo_5ai_pure_nodrop', label: '🥈 [Đề Xuất #2] Lô 5AI Pure ≥2 AI Không Lô Rơi (~7.2M · 3Y 27/36 tháng)', type: 'LO' },
        { id: 'lo_10ai_top6', label: '🛡️ [Cố Định 6s] Lô 10-AI (+Cầu Vị Trí 54s) Top 6 (13.2M · 15Y 94/180 tháng)', type: 'LO' },
        { id: 'lo_top2_nored', label: '⚡ Lô Top 2 Bỏ Ngày Đỏ (~3.8M · 3Y +9.3%)', type: 'LO' },
        { id: 'xien2_gold_good', label: '🌟 Xiên 2 Chỉ Vàng & Tốt (~0.4M · 3Y +38.2%)', type: 'XIEN' },
        { id: 'lo_9ai_top6', label: '🔥 Lô 9-AI Super Fusion Top 6 (13.2M · 3Y +594M)', type: 'LO' },
        { id: 'lo_9ai_pure', label: '🤖 Lô 9-AI Fusion Pure (~9M · 3Y +6.4%)', type: 'LO' },
        { id: 'de_super15_modern', label: '🚀 Đề 15s + 4 AI Hiện Đại (18M · 2026 +1,752M)', type: 'DE' },
        { id: 'de_super10_veto', label: '👑 Đề 10s + Veto Đáy Modern AI (13M · Live +79.9%)', type: 'DE' },
        { id: 'lo_top2_base', label: '📌 [Gốc] Lô Song Thủ Top 2 Mọi Ngày (4.4M)', type: 'LO' },
        { id: 'lo_5ai_flat', label: '📌 [Gốc] Lô 5AI Phẳng ≥2 AI (~8.5M)', type: 'LO' }
    ];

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

    function fmtM(m, signed = false) {
        const v = Number(m) || 0;
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
        if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} Tỷ`;
        return `${sign}${abs.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}M`;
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
        return Math.max(0, ((p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / (1 + z2 / total)) * 100);
    }

    function showToast(msg) {
        const el = document.getElementById('deToast');
        const txt = document.getElementById('deToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.classList.remove('opacity-0', 'translate-y-10');
        setTimeout(() => { el.classList.add('opacity-0', 'translate-y-10'); }, 1800);
    }

    function edgeStyle(level) {
        if (level === 'GOLD') return { card: 'border-amber-400 bg-gradient-to-br from-amber-50 via-white to-yellow-50/70', badge: 'bg-amber-500 text-white border-amber-600', pill: 'bg-amber-100 text-amber-900 border-amber-300' };
        if (level === 'GOOD') return { card: 'border-emerald-400 bg-gradient-to-br from-emerald-50 via-white to-teal-50/60', badge: 'bg-emerald-600 text-white border-emerald-700', pill: 'bg-emerald-100 text-emerald-900 border-emerald-300' };
        if (level === 'RED' || level === 'NOISE_WARN') return { card: 'border-rose-400 bg-gradient-to-br from-rose-50 via-white to-red-50/60', badge: 'bg-rose-600 text-white border-rose-700', pill: 'bg-rose-100 text-rose-800 border-rose-300' };
        if (level === 'POSITIVE_REF') return { card: 'border-amber-300 bg-gradient-to-br from-amber-50/60 via-white to-slate-50', badge: 'bg-amber-500 text-white border-amber-600', pill: 'bg-amber-100 text-amber-900 border-amber-300' };
        return { card: 'border-slate-300 bg-white', badge: 'bg-slate-700 text-white border-slate-800', pill: 'bg-slate-100 text-slate-700 border-slate-300' };
    }

    function renderChips(nums, baseCls, hitList = null) {
        if (!nums || !nums.length) return '<span class="text-xs text-slate-400 italic">Không có</span>';
        return `<div class="flex flex-wrap gap-1.5">${nums.map(n => {
            const isHit = hitList && (Array.isArray(hitList) ? hitList.includes(n) : hitList === n);
            const cls = isHit ? 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300' : baseCls;
            return `<span class="inline-flex items-center rounded-lg border px-2 py-0.5 font-mono text-xs font-extrabold ${cls}">${esc(n)}${isHit ? ' ✓' : ''}</span>`;
        }).join('')}</div>`;
    }

    function applyPreset(preset) {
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
            state.fromDate = ledger[Math.min(29, ledger.length - 1)].date;
            state.toDate = newest;
        } else if (preset === '2026') {
            state.fromDate = '2026-01-01';
            state.toDate = newest;
        } else {
            state.fromDate = oldest;
            state.toDate = newest;
        }
    }

    function computeFilteredLedger() {
        const all = state.data?.ledger || [];
        const stratId = state.ledgerStrategy;
        const from = state.fromDate || '2025-01-01';
        const to = state.toDate || '2099-12-31';

        const filteredDesc = all.filter(r => {
            if (r.date < from || r.date > to) return false;
            if (state.ledgerEdgeFilter !== 'ALL' && r.loEdge?.level !== state.ledgerEdgeFilter) return false;
            const s = r.strategies?.[stratId];
            return Boolean(s);
        });

        const asc = [...filteredDesc].reverse();
        let cumM = 0, peakM = 0, maxDDM = 0, totalStakeM = 0, totalPayoutM = 0, wins = 0, hits = 0, played = 0;
        let curLossDays = 0, maxLossDays = 0;
        const cumMap = new Map();

        for (const r of asc) {
            const s = r.strategies?.[stratId];
            if (s && s.played) {
                played++;
                totalStakeM += (s.stakeK || 0) / 1000;
                totalPayoutM += (s.payoutK || 0) / 1000;
                const prof = (s.profitK || 0) / 1000;
                cumM += prof;
                if (cumM > peakM) peakM = cumM;
                else if (peakM - cumM > maxDDM) maxDDM = peakM - cumM;
                if (prof > 0) {
                    wins++;
                    curLossDays = 0;
                } else {
                    curLossDays++;
                    if (curLossDays > maxLossDays) maxLossDays = curLossDays;
                }
                if (s.isHit) hits++;
            }
            cumMap.set(r.date, Number(cumM.toFixed(1)));
        }

        const netM = Number((totalPayoutM - totalStakeM).toFixed(1));
        const roi = totalStakeM > 0 ? Number(((netM / totalStakeM) * 100).toFixed(1)) : 0;
        const calmar = maxDDM > 0 ? Number((netM / maxDDM).toFixed(2)) : (netM > 0 ? 99 : 0);

        return {
            rows: filteredDesc,
            cumMap,
            summary: {
                totalDays: filteredDesc.length,
                played,
                wins,
                hits,
                winRate: played ? Number(((wins / played) * 100).toFixed(1)) : 0,
                lb95: Number(wilsonLB(wins, played).toFixed(1)),
                avgStakeM: played ? Number((totalStakeM / played).toFixed(1)) : 0,
                totalStakeM: Number(totalStakeM.toFixed(1)),
                netM,
                roi,
                maxDDM: Number(maxDDM.toFixed(1)),
                calmar,
                maxLossDays
            }
        };
    }

    function renderBenchTable(data) {
        if (state.benchTab === 'lo3y') {
            const rows = data.benchmarks?.lo3Years || [];
            return `
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Chiến Lược Lô / Xiên 2 (3 Năm OOS · 1.055 Kỳ)</th>
                                <th class="py-2.5 px-2 text-center">Kỳ chơi · Vốn/N</th>
                                <th class="py-2.5 px-2 text-center">Win% · LB95</th>
                                <th class="py-2.5 px-2 text-right">Lãi 3 Năm</th>
                                <th class="py-2.5 px-2 text-center">ROI 3N · P/DD</th>
                                <th class="py-2.5 px-2 text-right">2024–25 ROI</th>
                                <th class="py-2.5 px-2 text-right">2026 ROI</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Live 28/8+</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${rows.map(r => {
                                const isBench = r.category === 'BENCH';
                                const isTop = r.category === 'DAY_EDGE' || r.category === 'MODERN_FUSION';
                                const s3 = r.stats3Y;
                                return `
                                    <tr class="${isBench ? 'bg-slate-50/80' : (isTop ? 'bg-emerald-50/20 hover:bg-emerald-50/40' : 'hover:bg-slate-50/70')}">
                                        <td class="py-2.5 pl-4 pr-2 font-black ${isBench ? 'text-slate-600' : 'text-slate-900'}">${esc(r.name)}</td>
                                        <td class="py-2.5 px-2 text-center font-mono text-slate-700">${s3.days}k · ${s3.avgStakeDayM}M</td>
                                        <td class="py-2.5 px-2 text-center font-mono">${s3.winRate}% <span class="text-[10px] text-slate-400">(${s3.lb95}%)</span></td>
                                        <td class="py-2.5 px-2 text-right font-mono font-black ${s3.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s3.profitM, true)}</td>
                                        <td class="py-2.5 px-2 text-center font-mono">
                                            <span class="font-black ${s3.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s3.roi, true)}</span>
                                            <div class="text-[10px] font-bold text-indigo-700">${s3.calmar}x</div>
                                        </td>
                                        <td class="py-2.5 px-2 text-right font-mono font-bold ${r.stats24_25.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(r.stats24_25.roi, true)}</td>
                                        <td class="py-2.5 px-2 text-right font-mono font-bold ${r.stats2026.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(r.stats2026.roi, true)}</td>
                                        <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${r.statsLive.roi >= 0 ? 'text-amber-700' : 'text-rose-600'}">${fmtPct(r.statsLive.roi, true)}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        const rows = data.benchmarks?.de2026 || [];
        return `
            <div class="overflow-x-auto custom-scrollbar">
                <table class="bm-table w-full text-left border-collapse text-xs">
                    <thead>
                        <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th class="py-2.5 pl-4 pr-2">Chiến Lược Đề Hợp Nhất AI Hiện Đại (Năm 2026 · 332 Kỳ)</th>
                            <th class="py-2.5 px-2 text-center">Vốn/Ngày</th>
                            <th class="py-2.5 px-2 text-center">Win% · LB95</th>
                            <th class="py-2.5 px-2 text-right">Lãi 2026</th>
                            <th class="py-2.5 px-2 text-center">ROI · P/DD</th>
                            <th class="py-2.5 px-2 text-right">H1 (01/01–27/08)</th>
                            <th class="py-2.5 pl-2 pr-4 text-right">Thực chiến Live 28/08+</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                        ${rows.map(r => {
                            const isBench = r.category === 'BENCH';
                            const s26 = r.stats2026;
                            return `
                                <tr class="${isBench ? 'bg-slate-50/80' : 'bg-indigo-50/15 hover:bg-indigo-50/35'}">
                                    <td class="py-2.5 pl-4 pr-2 font-black ${isBench ? 'text-slate-600' : 'text-slate-900'}">${esc(r.name)}</td>
                                    <td class="py-2.5 px-2 text-center font-mono">${s26.avgStakeDayM}M</td>
                                    <td class="py-2.5 px-2 text-center font-mono">${s26.winRate}% <span class="text-[10px] text-slate-400">(${s26.lb95}%)</span></td>
                                    <td class="py-2.5 px-2 text-right font-mono font-black ${s26.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s26.profitM, true)}</td>
                                    <td class="py-2.5 px-2 text-center font-mono">
                                        <span class="font-black ${s26.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(s26.roi, true)}</span>
                                        <div class="text-[10px] font-bold text-indigo-700">${s26.calmar}x</div>
                                    </td>
                                    <td class="py-2.5 px-2 text-right font-mono font-bold ${r.statsH1.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(r.statsH1.profitM, true)} (${fmtPct(r.statsH1.roi, true)})</td>
                                    <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${r.statsLive.roi >= 0 ? 'text-amber-700' : 'text-rose-600'}">${fmtM(r.statsLive.profitM, true)} (${fmtPct(r.statsLive.roi, true)})</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function zCell(stat, base) {
        if (!stat || stat.roi == null) return '<span class="text-slate-300">—</span>';
        const z = Number(stat.z) || 0;
        const cls = z >= 2 ? 'bg-emerald-600 text-white' : z >= 1 ? 'bg-emerald-100 text-emerald-900' : z <= -2 ? 'bg-rose-600 text-white' : z <= -1 ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600';
        return `<span class="inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${cls}" title="z = ${z} (so với ngẫu nhiên ${base}%)">${stat.roi > 0 ? '+' : ''}${stat.roi}%</span>`;
    }

    function renderLoMonthlyChampion(d) {
        const c = d.loMonthlyChampion;
        if (!c || !c.primary) return '';
        const tabs = [
            { key: 'primary', short: '🏆 #1 · 10-AI Không Rơi + Veto 25 Đáy (~6.1M)', obj: c.primary },
            { key: 'runnerUp', short: '🥈 #2 · 5AI Pure Không Rơi (~7.2M)', obj: c.runnerUp },
            { key: 'fixedBackup', short: '🛡️ #3 · 10-AI Top 6 Cố Định (13.2M)', obj: c.fixedBackup }
        ];
        const activeTab = tabs.find(t => t.key === state.champTab) || tabs[0];
        const active = activeTab.obj;
        const s3 = active.stats3Y || {};
        const s26 = active.stats2026 || {};
        const sLv = active.statsLive || {};
        const v7 = active.validation7Y || null;
        const v15 = active.validation15Y || null;
        const vPre = active.validationPre20 || null;

        const monthsByYear = {};
        for (const m of (s3.months || [])) {
            const yr = String(m.month || '').slice(0, 4);
            if (!monthsByYear[yr]) monthsByYear[yr] = {};
            monthsByYear[yr][Number(String(m.month).slice(5, 7))] = m;
        }
        const yearsList = Object.keys(monthsByYear).sort();

        const pri = c.primary;
        const run = c.runnerUp;
        const fix = c.fixedBackup;
        const schoolLabelMap = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini', grok: 'Grok', muse: 'Muse' };

        return `
            <section class="bm-card overflow-hidden border-2 border-emerald-300 shadow-sm">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-emerald-50 via-white to-teal-50/70 border-b border-emerald-200">
                    <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div class="max-w-3xl">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                                <i class="bi bi-trophy-fill text-amber-300"></i> ĐỀ XUẤT TỐT NHẤT DÀNH CHO LÔ · LÃI ĐỀU NHẤT THEO THÁNG (10-AI STRICT PIT)
                            </span>
                            <h2 class="mt-2 text-xl sm:text-2xl font-black text-slate-900">
                                Quán Quân Lô Đa AI Lãi Đều Theo Tháng — Kỳ <span class="text-emerald-700 font-mono">${fmtIsoVi(c.targetDate)}</span>
                            </h2>
                            <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                                Tuyển chọn từ <strong>55 cấu hình kết hợp 10 động cơ AI</strong> (5 AI Động + 4 AI Hiện Đại Hedge + Cầu Vị Trí 54 chữ số) kiểm định 100% Strict-PIT suốt <strong>15 năm (2012–2026 · 180 tháng)</strong>, tối ưu hóa <strong>% tháng có lãi, chuỗi tháng lỗ ngắn nhất và tỷ số Sharpe/Calmar</strong>.
                            </p>
                        </div>
                        <div class="flex flex-wrap gap-2 shrink-0">
                            <button type="button" data-copy-block="lo_champ_1" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-black transition cursor-pointer shadow-xs">
                                <i class="bi bi-clipboard-check-fill"></i> Copy Đề Xuất #1
                            </button>
                            <button type="button" data-copy-block="lo_champ_all" class="bm-pill-btn text-xs">
                                <i class="bi bi-copy"></i> Copy cả 3 phương án
                            </button>
                        </div>
                    </div>
                </div>

                <!-- 3 LIVE RECOMMENDATION CARDS FOR TODAY -->
                <div class="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white">
                    <!-- #1 PRIMARY CHAMPION (6 cols) -->
                    <div class="lg:col-span-6 rounded-2xl border-2 border-emerald-400 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 p-4 sm:p-5 space-y-3">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-[10px] font-black uppercase tracking-wider text-emerald-700">${esc(pri.badge)}</div>
                                <div class="text-sm sm:text-base font-black text-slate-900 mt-0.5">${esc(pri.name)}</div>
                            </div>
                            <span class="rounded-lg bg-emerald-700 text-white px-2.5 py-1 font-mono text-[11px] font-black shrink-0">${pri.today.numbers.length} số · ${pri.today.stakeM}M</span>
                        </div>
                        <p class="text-[11px] text-slate-600 leading-relaxed">${esc(pri.formula)}</p>
                        <div class="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
                            <div class="flex items-center justify-between text-[11px]">
                                <span class="font-black text-emerald-900">🎯 Số chốt kỳ ${fmtIsoVi(c.targetDate)} (Đánh phẳng 100đ/con):</span>
                                <span class="font-mono text-slate-500">Vốn 1/10x: <b>${pri.today.scale10StakeM}M</b></span>
                            </div>
                            ${pri.today.played
                                ? `<div class="flex flex-wrap gap-2">
                                    ${(pri.today.votes || []).map(v => `
                                        <div class="inline-flex items-center gap-1.5 rounded-xl border-2 border-emerald-500 bg-emerald-600 px-3 py-1.5 text-white shadow-xs">
                                            <span class="font-mono text-base font-black">${esc(v.number)}</span>
                                            <span class="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">${v.count} AI</span>
                                            ${v.models?.length ? `<span class="text-[9px] text-emerald-100 hidden sm:inline">${v.models.map(m => schoolLabelMap[m] || m).join('+')}</span>` : ''}
                                        </div>
                                    `).join('')}
                                  </div>`
                                : `<div class="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Hôm nay không có số nào vượt qua đủ 3 tầng lọc (≥2 AI + Không Rơi + Veto 25 Đáy) → Tạm nghỉ bảo toàn vốn.</div>`}
                            <div class="pt-2 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                                <span><i class="bi bi-funnel-fill text-rose-500"></i> Đã lọc Lô rơi D-1: <b class="font-mono text-rose-700">${pri.today.removedDrops.length ? pri.today.removedDrops.join(', ') : 'Không có'}</b></span>
                                <span><i class="bi bi-shield-x text-indigo-500"></i> Bị Veto 25% Đáy 10-AI: <b class="font-mono text-indigo-700">${pri.today.vetoedByModBridge.length ? pri.today.vetoedByModBridge.join(', ') : 'Không có'}</b></span>
                            </div>
                        </div>
                        <div class="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                            <div class="rounded-xl bg-white border border-emerald-200 p-2">
                                <div class="font-sans text-[10px] font-bold text-slate-500">7 Năm (84m)</div>
                                <div class="font-black text-emerald-700">${v7 ? `${v7.posMonths}/${v7.totalMonths} (${v7.posMonthPct}%)` : '—'}</div>
                                <div class="text-[10px] text-slate-500">${v7 ? `ROI +${v7.roi}% · z=${v7.zScore}` : ''}</div>
                            </div>
                            <div class="rounded-xl bg-white border border-emerald-200 p-2">
                                <div class="font-sans text-[10px] font-bold text-slate-500">3 Năm (36m)</div>
                                <div class="font-black text-emerald-700">${pri.stats3Y.posMonths}/${pri.stats3Y.totalMonths} (${pri.stats3Y.posMonthPct}%)</div>
                                <div class="text-[10px] text-slate-500">ROI ${fmtPct(pri.stats3Y.roi, true)} · ${pri.stats3Y.calmar}x</div>
                            </div>
                            <div class="rounded-xl bg-white border border-emerald-200 p-2">
                                <div class="font-sans text-[10px] font-bold text-slate-500">Live 28/08+</div>
                                <div class="font-black text-amber-700">${fmtPct(pri.statsLive.roi, true)}</div>
                                <div class="text-[10px] text-slate-500">${fmtM(pri.statsLive.profitM, true)}</div>
                            </div>
                        </div>
                    </div>

                    <!-- #2 RUNNER-UP & #3 FIXED BACKUP (6 cols stacked) -->
                    <div class="lg:col-span-6 grid grid-cols-1 gap-3.5">
                        <div class="rounded-2xl border border-teal-200 bg-teal-50/30 p-4 space-y-2.5">
                            <div class="flex items-start justify-between gap-2">
                                <div>
                                    <div class="text-[10px] font-black uppercase text-teal-700">${esc(run.badge)}</div>
                                    <div class="text-sm font-black text-slate-900">${esc(run.name)}</div>
                                </div>
                                <button type="button" data-copy-block="lo_champ_2" class="bm-pill-btn text-[11px] shrink-0"><i class="bi bi-clipboard"></i> Copy (${run.today.stakeM}M)</button>
                            </div>
                            ${renderChips(run.today.numbers, 'bg-white text-teal-900 border-teal-300')}
                            <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-600">
                                <span>3Y: <b class="text-emerald-700">${run.stats3Y.posMonths}/${run.stats3Y.totalMonths} tháng (${run.stats3Y.posMonthPct}%)</b> · <b>${fmtM(run.stats3Y.profitM, true)}</b> (${fmtPct(run.stats3Y.roi, true)})</span>
                                <span>2026: <b class="text-emerald-700">${run.stats2026.posMonths}/${run.stats2026.totalMonths} tháng</b></span>
                                <span>Chuỗi thua max: <b class="text-rose-700">${run.stats3Y.maxLossDays} ngày / ${run.stats3Y.maxLossMonths} tháng</b></span>
                            </div>
                        </div>

                        <div class="rounded-2xl border border-indigo-200 bg-indigo-50/25 p-4 space-y-2.5">
                            <div class="flex items-start justify-between gap-2">
                                <div>
                                    <div class="text-[10px] font-black uppercase text-indigo-700">${esc(fix.badge)}</div>
                                    <div class="text-sm font-black text-slate-900">${esc(fix.name)}</div>
                                </div>
                                <button type="button" data-copy-block="lo_champ_3" class="bm-pill-btn text-[11px] shrink-0"><i class="bi bi-clipboard"></i> Copy (${fix.today.stakeM}M)</button>
                            </div>
                            ${renderChips(fix.today.numbers, 'bg-white text-indigo-900 border-indigo-300')}
                            <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-600">
                                <span>15Y: <b class="text-indigo-700">${fix.validation15Y ? `${fix.validation15Y.posMonths}/${fix.validation15Y.totalMonths} tháng (${fix.validation15Y.posMonthPct}%)` : '—'}</b></span>
                                <span>7Y: <b class="text-emerald-700">${fix.validation7Y ? `${fix.validation7Y.posMonths}/${fix.validation7Y.totalMonths} (+${fix.validation7Y.roi}%)` : '—'}</b></span>
                                <span>Live: <b class="text-amber-700">${fmtPct(fix.statsLive.roi, true)}</b></span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- INTERACTIVE 36-MONTH CONSISTENCY HEATMAP (2024-01 -> 2026-12) -->
                <div class="border-t border-slate-200 bg-slate-50/60 p-5 sm:p-6 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        <div>
                            <h3 class="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                <i class="bi bi-calendar3 text-emerald-600"></i>
                                Bản Đồ Lãi/Lỗ Từng Tháng (36 Tháng OOS: 01/2024 → 12/2026 · Strict PIT)
                            </h3>
                            <p class="text-[11px] text-slate-500 mt-0.5">Di chuột vào từng ô tháng để xem số kỳ, tổng nháy, vốn, lãi/lỗ, lũy kế và chuỗi ngày thua dài nhất trong tháng.</p>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            ${tabs.map(t => `<button type="button" data-champ-tab="${t.key}" class="bm-pill-btn ${state.champTab === t.key ? 'is-active' : ''}">${esc(t.short)}</button>`).join('')}
                        </div>
                    </div>

                    <!-- 6 KPI TILES FOR ACTIVE TAB -->
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Tháng lãi (7Y · 2020–26)</div>
                            <div class="font-mono text-sm font-black text-emerald-700">${v7 ? `${v7.posMonths}/${v7.totalMonths} (${v7.posMonthPct}%)` : '—'}</div>
                            <div class="text-[10px] font-mono text-slate-500">${v7 ? `ROI +${v7.roi}% · z=${v7.zScore}` : ''}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Tháng lãi (3Y · 2024–26)</div>
                            <div class="font-mono text-sm font-black text-emerald-700">${s3.posMonths}/${s3.totalMonths} (${s3.posMonthPct}%)</div>
                            <div class="text-[10px] font-mono text-slate-500">Sharpe/tháng: ${s3.monthlySharpe}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Lãi 3 Năm · P/DD</div>
                            <div class="font-mono text-sm font-black ${s3.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s3.profitM, true)}</div>
                            <div class="text-[10px] font-mono text-indigo-700">ROI ${fmtPct(s3.roi, true)} · ${s3.calmar}x</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Chuỗi tháng lỗ max</div>
                            <div class="font-mono text-sm font-black text-rose-700">${s3.maxLossMonths} tháng <span class="text-[10px] font-normal text-slate-400">(7Y: ${v7?.maxLossMonths ?? '—'}m)</span></div>
                            <div class="text-[10px] font-mono text-slate-500">Tháng sâu nhất: ${fmtM(s3.worstMonthM, true)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Chuỗi ngày thua max</div>
                            <div class="font-mono text-sm font-black text-rose-700">${s3.maxLossDays} ngày</div>
                            <div class="text-[10px] font-mono text-slate-500">TB ${s3.avgNums} số · ${s3.avgStakePlayM}M/kỳ</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">2026 · Live 28/08+</div>
                            <div class="font-mono text-sm font-black text-amber-700">${s26.posMonths}/${s26.totalMonths}m (${fmtPct(s26.roi, true)})</div>
                            <div class="text-[10px] font-mono text-emerald-700">Live: ${fmtM(sLv.profitM, true)} (${fmtPct(sLv.roi, true)})</div>
                        </div>
                    </div>

                    <!-- 36-MONTH MATRIX (YEAR x 12 MONTHS) -->
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="w-full text-center border-collapse text-[11px] font-mono">
                            <thead>
                                <tr class="text-slate-500">
                                    <th class="py-1.5 pr-2 text-left font-sans text-[10px] uppercase">Năm</th>
                                    ${Array.from({ length: 12 }, (_, i) => `<th class="py-1.5 px-1">T${String(i + 1).padStart(2, '0')}</th>`).join('')}
                                    <th class="py-1.5 pl-2 text-right font-sans text-[10px] uppercase">Tổng năm</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-200/70">
                                ${yearsList.map(yr => {
                                    let yrProfit = 0, yrPos = 0, yrCnt = 0;
                                    const cells = Array.from({ length: 12 }, (_, i) => {
                                        const m = monthsByYear[yr][i + 1];
                                        if (!m) return '<td class="p-1"><div class="rounded-lg bg-slate-100 text-slate-300 py-1.5">—</div></td>';
                                        yrProfit += m.profitM;
                                        yrCnt++;
                                        if (m.profitM > 0) yrPos++;
                                        const cls = m.profitM >= 30
                                            ? 'bg-emerald-600 text-white border-emerald-700'
                                            : (m.profitM > 0
                                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                                : (m.profitM <= -30
                                                    ? 'bg-rose-600 text-white border-rose-700'
                                                    : 'bg-rose-100 text-rose-900 border-rose-300'));
                                        const tip = `${m.month}: ${m.days} kỳ · ${m.hits} nháy · Vốn ${m.stakeM}M · Lãi/Lỗ ${m.profitM > 0 ? '+' : ''}${m.profitM}M (${m.roi > 0 ? '+' : ''}${m.roi}%) · Lũy kế ${m.cumM > 0 ? '+' : ''}${m.cumM}M · Chuỗi thua max ${m.maxLossDays} ngày`;
                                        return `<td class="p-1"><div class="rounded-lg border px-1 py-1 leading-tight ${cls}" title="${esc(tip)}"><div class="font-black text-[10px]">${m.profitM > 0 ? '+' : ''}${m.profitM}M</div><div class="text-[9px] opacity-85">${m.roi > 0 ? '+' : ''}${m.roi}%</div></div></td>`;
                                    }).join('');
                                    return `
                                        <tr>
                                            <td class="py-1.5 pr-2 text-left font-black text-slate-800">${yr}<div class="text-[9px] font-normal text-slate-500">${yrPos}/${yrCnt}m+</div></td>
                                            ${cells}
                                            <td class="py-1.5 pl-2 text-right font-black ${yrProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'} whitespace-nowrap">${fmtM(yrProfit, true)}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- 15-YEAR MULTI-AI COMPARISON TABLE -->
                ${Array.isArray(c.comparison7Y15Y) && c.comparison7Y15Y.length ? `
                    <div class="border-t border-slate-200 bg-white">
                        <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-black text-slate-800 flex items-center justify-between flex-wrap gap-2">
                            <span><i class="bi bi-table text-emerald-600 mr-1"></i> Bảng Đối Chiếu Top 10 Phương Pháp Lô Đa AI — 15 Năm Strict-PIT (2012–2026 · Ngẫu nhiên = -1.82%)</span>
                            <span class="font-mono text-[10px] font-bold text-slate-500">Pre-2020 (96m) · 7Y (84m) · 3Y (36m) · 2026 (12m)</span>
                        </div>
                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="bm-table w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr class="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                                        <th class="py-2 pl-4 pr-2">Phương pháp Lô Đa AI</th>
                                        <th class="py-2 px-2 text-center">TB số</th>
                                        <th class="py-2 px-2 text-center">7Y (84m) +M% · ROI · z</th>
                                        <th class="py-2 px-2 text-center">3Y (36m) +M% · ROI · P/DD</th>
                                        <th class="py-2 px-2 text-center">Chuỗi lỗ max (3Y)</th>
                                        <th class="py-2 px-2 text-center">2026 · Live</th>
                                        <th class="py-2 pl-2 pr-4 text-center">15Y (180m) · Pre-20</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${c.comparison7Y15Y.slice(0, 8).map((row, idx) => `
                                        <tr class="${idx === 0 ? 'bg-emerald-50/45' : (idx === 1 ? 'bg-teal-50/25' : 'hover:bg-slate-50/70')}">
                                            <td class="py-2 pl-4 pr-2 font-black text-slate-900">${idx === 0 ? '🏆 ' : (idx === 1 ? '🥈 ' : `${idx + 1}. `)}${esc(row.name)}</td>
                                            <td class="py-2 px-2 text-center font-mono text-slate-600">${row.avgNums}s</td>
                                            <td class="py-2 px-2 text-center font-mono">
                                                <b class="text-emerald-700">${row.s7Y.posMonths}/${row.s7Y.totalMonths} (${row.s7Y.posMonthPct}%)</b>
                                                <div class="text-[10px] text-slate-500">+${row.s7Y.roi}% · z=${row.s7Y.zScore}</div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono">
                                                <b class="text-emerald-700">${row.s3Y.posMonths}/${row.s3Y.totalMonths} (${row.s3Y.posMonthPct}%)</b>
                                                <div class="text-[10px] text-indigo-700">+${row.s3Y.roi}% · ${row.s3Y.calmar}x</div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono text-[11px]">
                                                <b class="text-rose-700">${row.s3Y.maxLossMonths}m</b> · ${row.s3Y.maxLossDays}d
                                                <div class="text-[10px] text-slate-400">Worst ${fmtM(row.s3Y.worstMonthM, true)}</div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono">
                                                <span class="font-bold text-emerald-700">${row.s26.posMonths}/${row.s26.totalMonths} (+${row.s26.roi}%)</span>
                                                <div class="text-[10px] font-black text-amber-700">Live +${row.sLv.roi}%</div>
                                            </td>
                                            <td class="py-2 pl-2 pr-4 text-center font-mono text-[11px]">
                                                <span class="font-bold text-slate-700">${row.s15Y.posMonthPct}% (${row.s15Y.roi}%)</span>
                                                <div class="text-[10px] text-rose-600">Pre20: ${row.sPre.roi}%</div>
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ` : ''}

                <!-- HONEST SCIENTIFIC CAVEAT -->
                <div class="px-5 py-3.5 bg-amber-50/70 border-t border-amber-200 text-[11px] text-amber-950 leading-relaxed">
                    <i class="bi bi-shield-exclamation text-amber-700 mr-1"></i>
                    <strong>Minh bạch khoa học:</strong> ${esc(c.honestCaveat)}
                    ${vPre ? ` <span class="font-mono text-rose-700">(Pre-2020 của phương án đang chọn: ${vPre.posMonths}/${vPre.totalMonths} tháng dương · ROI ${vPre.roi}% · 15Y tổng: ${v15?.posMonths}/${v15?.totalMonths} tháng · ROI ${v15?.roi}%).</span>` : ''}
                </div>
            </section>
        `;
    }

    function renderLongHorizon(d) {
        const lh = d.longHorizon;
        if (!lh || !Array.isArray(lh.strategies)) return '';
        const periods = lh.periods || [];
        const years = (lh.strategies[0]?.byYear || []).map(y => y.year);
        const verdictOf = s => {
            const a = s.byPeriod.p2008_2019, b = s.byPeriod.p2020_2025, c = s.byPeriod.p2026;
            if ((a?.z || 0) >= 1.5 && (b?.z || 0) >= 1.5) return { t: '✅ Có lợi thế dài hạn', c: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
            if ((b?.z || 0) >= 2 && (c?.z || 0) >= 2) return { t: '🟡 Dương từ 2020, không có 2008–2019', c: 'bg-amber-100 text-amber-900 border-amber-300' };
            if ((c?.z || 0) >= 2) return { t: '⚠️ Chỉ tốt riêng năm 2026', c: 'bg-orange-100 text-orange-800 border-orange-300' };
            return { t: '❌ Không khác ngẫu nhiên', c: 'bg-rose-100 text-rose-800 border-rose-300' };
        };
        const lvMeta = { GOLD: '🌟 Vàng Đỉnh', GOOD: '🟢 Tốt', NEUTRAL: '⚪ Trung Tính', RED: '🔴 Đỏ' };

        return `
            <section class="bm-card overflow-hidden border-2 border-blue-200">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-blue-50 via-white to-slate-50 border-b border-blue-100">
                    <span class="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                        <i class="bi bi-hourglass-split"></i> KIỂM ĐỊNH DÀI HẠN ${esc(periods.find(p => p.id === 'pAll')?.label || '2008–2026')} · ${lh.totalDays} KỲ · STRICT PIT
                    </span>
                    <h2 class="mt-2 text-lg sm:text-xl font-black text-slate-900">Chiến lược nào có lợi thế thật qua 19 năm, chiến lược nào chỉ đẹp riêng năm 2026?</h2>
                    <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                        Engine được tinh chỉnh trong năm 2026, nên giai đoạn <strong>2008–2019</strong> là phép thử ngoài mẫu thật sự. Ô màu xanh đậm/đỏ đậm là |z| ≥ 2 so với dàn ngẫu nhiên cùng cấu trúc. Cập nhật lần cuối: ${fmtIsoVi(lh.dataThrough)}.
                    </p>
                </div>
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Chiến lược</th>
                                <th class="py-2.5 px-2 text-center">Ngẫu nhiên</th>
                                ${periods.map(p => `<th class="py-2.5 px-2 text-center">${esc(p.label)}</th>`).join('')}
                                <th class="py-2.5 px-2 text-center">Năm vượt NN</th>
                                <th class="py-2.5 pl-2 pr-4">Kết luận</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${lh.strategies.map(s => {
                                const v = verdictOf(s);
                                return `
                                    <tr class="hover:bg-slate-50/70">
                                        <td class="py-2.5 pl-4 pr-2 font-black text-slate-900">${esc(s.name)}</td>
                                        <td class="py-2.5 px-2 text-center font-mono text-slate-500">${s.randomRoi}%</td>
                                        ${periods.map(p => `<td class="py-2.5 px-2 text-center">${zCell(s.byPeriod[p.id], s.randomRoi)}<div class="text-[9px] text-slate-400 font-mono">z ${s.byPeriod[p.id]?.z ?? '—'}</div></td>`).join('')}
                                        <td class="py-2.5 px-2 text-center font-mono font-bold">${s.yearsBeatRandom}/${s.totalYears}</td>
                                        <td class="py-2.5 pl-2 pr-4"><span class="inline-block rounded-lg border px-2 py-0.5 text-[10px] font-black ${v.c}">${v.t}</span></td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
                <div class="px-5 py-4 border-t border-slate-100">
                    <div class="text-[11px] font-black uppercase text-slate-500 mb-2">ROI từng năm (di chuột để xem z)</div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="text-[10px] border-collapse">
                            <thead><tr><th class="pr-2 text-left text-slate-500"></th>${years.map(y => `<th class="px-0.5 font-mono text-slate-500">${y.slice(2)}</th>`).join('')}</tr></thead>
                            <tbody>
                                ${lh.strategies.map(s => `<tr><td class="pr-2 py-0.5 font-bold text-slate-700 whitespace-nowrap">${esc(s.name.replace(' (dữ liệu thô)', ''))}</td>${s.byYear.map(y => `<td class="px-0.5 py-0.5">${zCell(y, s.randomRoi)}</td>`).join('')}</tr>`).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
                <div class="px-5 py-4 border-t border-slate-100 bg-slate-50/60">
                    <div class="text-[11px] font-black uppercase text-slate-500 mb-2">Bộ đèn Day-Edge qua các giai đoạn (ROI Lô Top 2 / Xiên 2)</div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="bm-table w-full text-left border-collapse text-xs">
                            <thead><tr class="text-slate-500"><th class="py-1.5 pr-2">Đèn</th>${periods.map(p => `<th class="py-1.5 px-2 text-center">${esc(p.label)}</th>`).join('')}</tr></thead>
                            <tbody class="divide-y divide-slate-100">
                                ${(lh.edgeTable || []).map(e => `
                                    <tr>
                                        <td class="py-1.5 pr-2 font-bold whitespace-nowrap">${lvMeta[e.level] || e.level}</td>
                                        ${periods.map(p => { const o = e.periods[p.id]; return `<td class="py-1.5 px-2 text-center whitespace-nowrap"><span class="text-[10px] text-slate-400">${o.top2.n}k</span> ${zCell(o.top2, -1.8)} / ${zCell(o.xien, -3.9)}</td>`; }).join('')}
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    <p class="mt-2 text-[11px] text-rose-700 font-semibold">
                        <i class="bi bi-exclamation-triangle-fill"></i> Thứ tự Vàng &gt; Tốt &gt; Trung tính &gt; Đỏ chỉ đúng trong năm 2026. Ở 2008–2019 ngày Đỏ còn tốt hơn ngày Tốt → đèn chỉ dùng để theo dõi, không dùng để tăng/giảm vốn.
                    </p>
                </div>
            </section>
        `;
    }

    function renderSuperRebuild(d) {
        const sr = d.superRebuild;
        if (!sr || !sr.results) return '';
        const cols = ['2008–2019', '2020–2025', '2026 H1', '2026 Live'];
        const rowsMeta = [
            { key: 'PROD', name: 'Siêu Dàn Đề sản xuất (hệ thống thật)', note: 'chỉ có dữ liệu từ 2026' },
            { key: 'R1a', name: 'Siêu Dàn dựng lại từ dữ liệu thô (R1a)', note: 'TriCore ≈ Markov Gap' },
            { key: 'R1b', name: 'Siêu Dàn dựng lại (R1b)', note: 'TriCore ≈ Markov + Bayes + Đồ Thị' },
            { key: 'MARKOV', name: 'Đề Markov Gap Top 15', note: 'engine thành phần' },
            { key: 'AI5', name: 'Đề 5AI Ensemble Top 15', note: 'engine thành phần' }
        ];
        const cell = s => {
            if (!s) return '<span class="text-slate-300">—</span>';
            const z = Number(s.z) || 0;
            const cls = z >= 2 ? 'bg-emerald-600 text-white' : z >= 1 ? 'bg-emerald-100 text-emerald-900' : z <= -1 ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600';
            return `<span class="inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${cls}">${s.hitRate}%</span><div class="text-[9px] text-slate-400 font-mono">z ${s.z} · ROI ${s.roi}%</div>`;
        };
        const years = sr.r1aByYear || [];
        const rp = sr.reproduction || {};
        return `
            <section class="bm-card overflow-hidden border-2 border-indigo-200">
                <div class="p-5 sm:p-6 bg-gradient-to-r from-indigo-50 via-white to-slate-50 border-b border-indigo-100">
                    <span class="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                        <i class="bi bi-arrow-repeat"></i> DỰNG LẠI SIÊU DÀN ĐỀ 2008–2026 · STRICT PIT
                    </span>
                    <h2 class="mt-2 text-lg sm:text-xl font-black text-slate-900">Siêu Dàn Đề 15s có giữ được lợi thế trước năm 2026 không?</h2>
                    <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                        Bản dựng lại khớp hệ thống thật <strong>${rp.top15OverlapWithProd?.R0 ?? '—'}/15 số</strong> khi dùng cùng đầu vào, Chẵn/Lẻ tính lại khớp <strong>${rp.parityMatchPct ?? '—'}%</strong>.
                        Phần MetaLearner/DualMerge (chỉ có từ snapshot sống 2026) được thay bằng engine tính từ dữ liệu thô. Ô số là tỷ lệ trúng Top 15 (ngẫu nhiên = 15%).
                    </p>
                </div>
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Phiên bản</th>
                                ${cols.map(c => `<th class="py-2.5 px-2 text-center">${c}</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${rowsMeta.map(m => `
                                <tr class="${m.key === 'R1a' ? 'bg-indigo-50/40' : ''}">
                                    <td class="py-2.5 pl-4 pr-2"><div class="font-black text-slate-900">${esc(m.name)}</div><div class="text-[10px] text-slate-500">${esc(m.note)}</div></td>
                                    ${cols.map(c => `<td class="py-2.5 px-2 text-center">${cell(sr.results[m.key]?.[c]?.top15)}</td>`).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                <div class="px-5 py-4 border-t border-slate-100">
                    <div class="text-[11px] font-black uppercase text-slate-500 mb-2">R1a — tỷ lệ trúng Top 15 từng năm (ngẫu nhiên 15%)</div>
                    <div class="flex flex-wrap gap-1">
                        ${years.map(y => { const z = Number(y.z) || 0; const cls = z >= 2 ? 'bg-emerald-600 text-white' : z >= 1 ? 'bg-emerald-100 text-emerald-900' : z <= -1 ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'; return `<span class="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${cls}" title="z = ${y.z}">${y.year.slice(2)}: ${y.hitRate}%</span>`; }).join('')}
                    </div>
                    <p class="mt-3 text-[11px] font-semibold text-rose-700">
                        <i class="bi bi-exclamation-triangle-fill"></i> Cùng một pipeline: trúng 20.7% năm 2026 nhưng 14.6% suốt 2008–2025 (đúng bằng ngẫu nhiên). Dữ liệu 2026 kiểm tra không có gì bất thường → lợi thế Đề năm 2026 nhiều khả năng đến từ việc các tham số được chọn sau khi đã thấy kết quả 2026.
                    </p>
                </div>
            </section>
        `;
    }

    function render() {
        const root = document.getElementById('dayEdgeRoot');
        if (!root || !state.data) return;
        const d = state.data;
        const loE = d.todayRadar.loEdge;
        const deR = d.todayRadar.deRef;
        const loSt = edgeStyle(loE.level);
        const deSt = edgeStyle(deR.level);
        const hm = loE.historicalMatch || {};
        const picks = d.modernAiToday.actionablePicks;
        const hwLo = d.modernAiToday.hedgeWeightsLo;
        const hwDe = d.modernAiToday.hedgeWeightsDe;

        const { rows: ledgerRows, cumMap, summary: ledSum } = computeFilteredLedger();
        const visibleRows = state.showAllRows ? ledgerRows : ledgerRows.slice(0, 30);
        const activeStratMeta = STRATEGY_OPTIONS.find(x => x.id === state.ledgerStrategy) || STRATEGY_OPTIONS[0];

        root.innerHTML = `
            <!-- HERO BANNER -->
            <section class="bm-hero rounded-3xl p-6 sm:p-7">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="max-w-3xl">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-rose-200">
                                <i class="bi bi-broadcast-pin"></i> THEO DÕI ĐỘC LẬP · DAY-EDGE RADAR &amp; MODERN AI LAB
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-xs font-bold text-emerald-300">
                                <i class="bi bi-shield-check"></i> Strict PIT 100% (3 năm · ${d.total3YDraws} kỳ)
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-1 text-xs font-mono text-slate-200">
                                Nguồn: ${fmtIsoVi(d.latestDataDate)} (ĐB ${esc(d.latestSpecial)})
                            </span>
                        </div>
                        <h1 class="bm-hero-title mt-3 text-2xl sm:text-3xl font-black tracking-tight">
                            Radar Tín Hiệu Ngày &amp; Phòng Lab AI Hiện Đại — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="bm-hero-sub mt-2 text-sm leading-relaxed">
                            Nhìn rõ <strong>hôm nay rơi vào nhóm tín hiệu nào trong lịch sử</strong> (tách riêng <strong>Lô &amp; Xiên 2</strong> đã chứng minh 3 năm vs <strong>Đề</strong> mang tính tham khảo), kết hợp 4 thuật toán ML hiện đại (<em>FTRL Online ML · ALiBi Transformer · GNN Diffusion · Hawkes Process</em>).
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 shrink-0">
                        <a href="/daily-advisor" class="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2.5 text-xs font-extrabold text-white transition">
                            <i class="bi bi-trophy-fill text-amber-300"></i> Về Tinh Hoa 4 Gói
                        </a>
                        <button type="button" id="btnDayEdgeRefresh" class="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2.5 text-xs font-black transition cursor-pointer shadow-xs">
                            <i class="bi bi-arrow-clockwise"></i> Làm mới dữ liệu
                        </button>
                    </div>
                </div>
            </section>

            ${renderLoMonthlyChampion(d)}

            ${renderLongHorizon(d)}

            ${renderSuperRebuild(d)}

            <!-- PHẦN 1: RADAR ĐÈN TÍN HIỆU HÔM NAY -->
            <section class="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <!-- CARD 1A: LÔ & XIÊN 2 -->
                <div class="rounded-3xl border-2 p-5 sm:p-6 shadow-xs space-y-4 ${loSt.card}">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <div class="text-[11px] font-black uppercase tracking-wider text-slate-500">1. RADAR LÔ &amp; XIÊN 2 · THỬ NGHIỆM (CHƯA XÁC NHẬN QUA 19 NĂM)</div>
                            <h2 class="mt-1 text-xl font-black text-slate-900 flex items-center gap-2">
                                <span>${loE.icon}</span>
                                <span>${esc(loE.label)}</span>
                            </h2>
                        </div>
                        <span class="rounded-xl border px-3 py-1.5 text-xs font-black uppercase ${loSt.badge}">${esc(loE.level)}</span>
                    </div>

                    <div class="rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 text-xs space-y-1.5">
                        <div class="font-black text-slate-800"><i class="bi bi-signpost-split-fill text-rose-600 mr-1"></i> Khuyến nghị hành động vốn hôm nay:</div>
                        <div class="font-bold text-slate-900 text-sm">${esc(loE.action)}</div>
                        <ul class="mt-2 space-y-1 text-slate-600">
                            ${(loE.reasons || []).map(r => `<li class="flex items-start gap-1.5"><i class="bi bi-dot text-base leading-none text-slate-500"></i><span>${esc(r)}</span></li>`).join('')}
                        </ul>
                    </div>

                    <!-- THỐNG KÊ ĐÚNG NHÓM NGÀY CÙNG TRẠNG THÁI TRONG 3 NĂM -->
                    <div class="rounded-2xl border border-slate-200 bg-white p-3.5">
                        <div class="text-[11px] font-black uppercase text-slate-500 mb-2">
                            <i class="bi bi-clock-history text-indigo-600"></i>
                            Lịch sử 3 năm của ${hm.days || 0} kỳ cùng trạng thái "${esc(loE.label)}" (${hm.sharePct || 0}% số ngày):
                        </div>
                        <div class="grid grid-cols-3 gap-2.5 text-center font-mono">
                            <div class="rounded-xl bg-slate-50 border border-slate-100 p-2">
                                <div class="text-[10px] font-sans font-bold text-slate-500">Lô Top 2</div>
                                <div class="text-sm font-black ${(hm.loTop2?.roi || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(hm.loTop2?.roi, true)}</div>
                                <div class="text-[10px] text-slate-500">Win ${hm.loTop2?.winRate}%</div>
                            </div>
                            <div class="rounded-xl bg-slate-50 border border-slate-100 p-2">
                                <div class="text-[10px] font-sans font-bold text-slate-500">Lô 5AI Phẳng</div>
                                <div class="text-sm font-black ${(hm.loFlat?.roi || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(hm.loFlat?.roi, true)}</div>
                                <div class="text-[10px] text-slate-500">Win ${hm.loFlat?.winRate}% (p=${hm.loFlat?.pVal})</div>
                            </div>
                            <div class="rounded-xl bg-slate-50 border border-slate-100 p-2">
                                <div class="text-[10px] font-sans font-bold text-slate-500">Xiên 2 Top 2</div>
                                <div class="text-sm font-black ${(hm.xien2?.roi || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(hm.xien2?.roi, true)}</div>
                                <div class="text-[10px] text-slate-500">Win ${hm.xien2?.winRate}% (p=${hm.xien2?.pVal})</div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- CARD 1B: ĐỀ 10S THAM KHẢO -->
                <div class="rounded-3xl border-2 p-5 sm:p-6 shadow-xs space-y-4 ${deSt.card}">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <div class="text-[11px] font-black uppercase tracking-wider text-slate-500">2. CHỈ BÁO MẢNG ĐỀ · THAM KHẢO ĐỊNH HƯỚNG (2026)</div>
                            <h2 class="mt-1 text-xl font-black text-slate-900 flex items-center gap-2">
                                <span>${deR.icon}</span>
                                <span>${esc(deR.label)}</span>
                            </h2>
                        </div>
                        <span class="rounded-xl border px-3 py-1.5 text-xs font-black uppercase ${deSt.badge}">${esc(deR.level)}</span>
                    </div>

                    <div class="rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 text-xs space-y-1.5">
                        <div class="font-black text-slate-800"><i class="bi bi-compass-fill text-amber-600 mr-1"></i> Định hướng vốn Đề hôm nay:</div>
                        <div class="font-bold text-slate-900 text-sm">${esc(deR.action)}</div>
                        <ul class="mt-2 space-y-1 text-slate-600">
                            ${(deR.reasons || []).map(r => `<li class="flex items-start gap-1.5"><i class="bi bi-dot text-base leading-none text-slate-500"></i><span>${esc(r)}</span></li>`).join('')}
                        </ul>
                    </div>

                    <div class="rounded-2xl border border-blue-200/80 bg-blue-50/60 p-3.5 text-[11px] text-blue-900 leading-relaxed">
                        <div class="font-black mb-1"><i class="bi bi-info-circle-fill mr-1"></i> Minh bạch thống kê (Chống ảo giác):</div>
                        Trên <strong>19 năm lịch sử giải ĐB (6.814 kỳ)</strong> và <strong>332 kỳ 2026</strong>, chưa có tín hiệu ngày đơn lẻ nào của Đề đạt ý nghĩa thống kê <code>p &lt; 0.05</code>. Do đó chỉ báo Đề chỉ dùng làm <strong>tham khảo quản trị cảm xúc</strong> — còn lợi thế thực sự đến từ kỷ luật vốn gọn 10s/15s và lọc kết hợp AI Hiện Đại bên dưới.
                    </div>
                </div>
            </section>

            <!-- BẢNG 4 CẤP ĐÈN QUA 3 NĂM -->
            <section class="bm-card overflow-hidden">
                <div class="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h3 class="text-base font-black text-slate-900 flex items-center gap-2">
                            <i class="bi bi-traffic-cone text-amber-500"></i>
                            Bảng Đối Chiếu 4 Cấp Đèn Tín Hiệu Qua 3 Năm Lịch Sử (2024–2026 · ${d.total3YDraws} Kỳ)
                        </h3>
                        <p class="text-xs text-slate-500 mt-0.5">Dòng tô viền là trạng thái của chính ngày hôm nay (${fmtIsoVi(d.targetDate)}).</p>
                    </div>
                </div>
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th class="py-2.5 pl-4 pr-2">Cấp Đèn &amp; Quy Tắc Trước Giờ Quay</th>
                                <th class="py-2.5 px-2 text-center">Số kỳ (%)</th>
                                <th class="py-2.5 px-2 text-center">Lô Top 2 (Win · ROI)</th>
                                <th class="py-2.5 px-2 text-center">Top 2 (24–25 / 2026)</th>
                                <th class="py-2.5 px-2 text-center">Lô 5AI Phẳng (Win · p)</th>
                                <th class="py-2.5 pl-2 pr-4 text-center">Xiên 2 Top 2 (Win · ROI · p)</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${(d.edgeTiersTable || []).map(row => {
                                const isToday = row.level === loE.level;
                                return `
                                    <tr class="${isToday ? 'bg-amber-50/70 ring-2 ring-inset ring-amber-400' : 'hover:bg-slate-50/70'}">
                                        <td class="py-2.5 pl-4 pr-2">
                                            <div class="font-black text-slate-900 flex items-center gap-1.5">
                                                <span>${row.icon} ${esc(row.label)}</span>
                                                ${isToday ? '<span class="rounded bg-slate-900 px-1.5 py-0.5 text-[9px] font-black text-amber-300">HÔM NAY</span>' : ''}
                                            </div>
                                            <div class="text-[11px] text-slate-500 mt-0.5">${esc(row.rule)}</div>
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono font-bold text-slate-700">${row.days}k <span class="text-[10px] text-slate-400">(${row.sharePct}%)</span></td>
                                        <td class="py-2.5 px-2 text-center font-mono">
                                            <span class="font-black ${row.loTop2.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(row.loTop2.roi, true)}</span>
                                            <div class="text-[10px] text-slate-500">Win ${row.loTop2.winRate}%</div>
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono text-[11px]">
                                            <span class="${row.loTop2.roi24_25 >= 0 ? 'text-emerald-700' : 'text-rose-600'} font-bold">${fmtPct(row.loTop2.roi24_25, true)}</span>
                                            <span class="text-slate-300 mx-1">/</span>
                                            <span class="${row.loTop2.roi2026 >= 0 ? 'text-emerald-700' : 'text-rose-600'} font-bold">${fmtPct(row.loTop2.roi2026, true)}</span>
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono">
                                            <span class="font-bold text-slate-800">${row.loFlat.winRate}%</span>
                                            <div class="text-[10px] ${row.loFlat.pVal <= 0.08 ? 'font-black text-rose-600' : 'text-slate-400'}">ROI ${fmtPct(row.loFlat.roi, true)} · p=${row.loFlat.pVal}</div>
                                        </td>
                                        <td class="py-2.5 pl-2 pr-4 text-center font-mono">
                                            <span class="font-black ${row.xien2.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${row.xien2.winRate}% · ${fmtPct(row.xien2.roi, true)}</span>
                                            <div class="text-[10px] text-slate-400">p = ${row.xien2.pVal} (chỉ 2024–26)</div>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </section>

            <!-- PHẦN 2: PHÒNG LAB AI HIỆN ĐẠI & PHIẾU GỢI Ý SỐNG HÔM NAY -->
            <section class="bm-card overflow-hidden">
                <div class="p-5 sm:p-6 border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 via-white to-emerald-50/60">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-cpu-fill"></i> PHÒNG LAB AI/ML HIỆN ĐẠI (WALK-FORWARD STRICT PIT)
                            </span>
                            <h2 class="mt-2 text-xl font-black text-slate-900">
                                Phiếu Chốt Hợp Nhất Day-Edge &amp; 9-AI Hiện Đại — Kỳ ${fmtIsoVi(d.targetDate)}
                            </h2>
                            <p class="text-xs text-slate-600 mt-0.5">
                                Kết hợp <strong>5 AI Động</strong> với <strong>4 thuật toán hiện đại (FTRL Online ML · ALiBi Transformer · GNN Diffusion · Hawkes Process)</strong> qua trọng số Adaptive Hedge trực tuyến.
                            </p>
                        </div>
                        <div class="rounded-2xl border border-indigo-200 bg-white p-3 text-[11px] font-mono shrink-0">
                            <div class="font-sans font-black text-slate-700 mb-1">Trọng số Hedge hiện tại (Tự học):</div>
                            <div>Lô: FTRL <b>${hwLo.ftrl}</b> · Trans <b>${hwLo.transformer}</b> · GNN <b>${hwLo.gnn}</b> · Hawk <b>${hwLo.hawkes}</b></div>
                            <div>Đề: FTRL <b>${hwDe.ftrl}</b> · Trans <b>${hwDe.transformer}</b> · GNN <b>${hwDe.gnn}</b> · Hawk <b>${hwDe.hawkes}</b></div>
                        </div>
                    </div>
                </div>

                <!-- 4 ACTION CARDS -->
                <div class="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <!-- ACTION 1: DAY-EDGE LỌC LÔ TOP 2 & XIÊN 2 -->
                    <div class="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-black text-slate-900">🛡️ 1. Lô Top 2 Bỏ Ngày Đỏ &amp; Xiên 2 Vàng/Tốt</span>
                            <button type="button" data-copy-block="dayedge_lo" class="bm-pill-btn text-[11px]"><i class="bi bi-clipboard"></i> Copy</button>
                        </div>
                        <div class="rounded-xl border ${picks.loTop2NoRed.played ? 'border-emerald-200 bg-emerald-50/60' : 'border-rose-200 bg-rose-50/80'} p-3 space-y-1.5 text-xs">
                            <div class="font-bold ${picks.loTop2NoRed.played ? 'text-emerald-900' : 'text-rose-800'}">${esc(picks.loTop2NoRed.reason)}</div>
                            ${picks.loTop2NoRed.played
                                ? renderChips(picks.loTop2NoRed.numbers, 'bg-white text-emerald-900 border-emerald-300')
                                : `<div class="text-[11px] text-rose-700">Số gốc bị lọc bỏ hôm nay: <span class="font-mono font-black line-through">${picks.loTop2NoRed.rawTop2.join(', ')}</span></div>`}
                        </div>
                        <div class="rounded-xl border ${picks.xien2GoldGood.played ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-white'} p-3 text-xs space-y-1">
                            <div class="font-bold text-slate-800">${esc(picks.xien2GoldGood.reason)}</div>
                            ${picks.xien2GoldGood.played
                                ? `<div class="font-mono font-black text-amber-900 text-sm">⚡ ${picks.xien2GoldGood.pair.join(' × ')} (1M ăn 17M)</div>`
                                : `<div class="text-[11px] text-slate-500">Cặp gốc tạm nghỉ: <span class="font-mono">${picks.xien2GoldGood.rawPair.join(' - ')}</span></div>`}
                        </div>
                    </div>

                    <!-- ACTION 2: LÔ 9-AI SUPER FUSION -->
                    <div class="rounded-2xl border border-emerald-200 bg-emerald-50/25 p-4 space-y-3">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-black text-emerald-950">🔥 2. Lô 9-AI Super Fusion (5AI + 4 AI Hiện Đại)</span>
                            <button type="button" data-copy-block="lo9ai" class="bm-pill-btn text-[11px]"><i class="bi bi-clipboard"></i> Copy</button>
                        </div>
                        <div>
                            <div class="text-[11px] font-bold text-emerald-800 mb-1">Lục Thủ 9-AI Top 6 (13.2M · 3 năm +594M · Live +10.6%):</div>
                            ${renderChips(picks.lo9AiTop6.numbers, 'bg-white text-emerald-900 border-emerald-300')}
                        </div>
                        <div class="pt-2 border-t border-emerald-200/70">
                            <div class="text-[11px] font-bold text-teal-800 mb-1">9-AI Fusion Pure (${picks.lo9AiPure.numbers.length} số · ${picks.lo9AiPure.stakeM}M · 3Y P/DD 3.48x):</div>
                            ${renderChips(picks.lo9AiPure.numbers, 'bg-teal-100 text-teal-950 border-teal-300')}
                        </div>
                    </div>

                    <!-- ACTION 3: ĐỀ 15S + 4 AI HIỆN ĐẠI -->
                    <div class="rounded-2xl border border-indigo-200 bg-indigo-50/25 p-4 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-black text-indigo-950">🚀 3. Đề 15s Hợp Nhất Siêu Dàn + 4 AI Hiện Đại (18M)</span>
                            <button type="button" data-copy-block="de15mod" class="bm-pill-btn text-[11px]"><i class="bi bi-clipboard"></i> Copy</button>
                        </div>
                        <div class="text-[11px] text-indigo-700 font-semibold">2026: <b>+1,752M (+29.3% ROI)</b> · H1 +15.2% · Live <b>+63.6%</b> (+252M so với 15s gốc)</div>
                        <div>
                            <div class="text-[10px] font-black uppercase text-indigo-800 mb-1">3 Số VIP X2 (2M/số):</div>
                            ${renderChips(picks.deSuper15Modern.x2, 'bg-indigo-100 text-indigo-950 border-indigo-300')}
                        </div>
                        <div>
                            <div class="text-[10px] font-black uppercase text-slate-600 mb-1">12 Số Bọc Lót X1 (1M/số):</div>
                            ${renderChips(picks.deSuper15Modern.x1, 'bg-white text-slate-800 border-slate-300')}
                        </div>
                    </div>

                    <!-- ACTION 4: ĐỀ 10S + VETO ĐÁY MODERN AI -->
                    <div class="rounded-2xl border border-amber-200 bg-amber-50/30 p-4 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-black text-amber-950">👑 4. Đề 10s Siêu Dàn + Veto Đáy Modern AI (13M)</span>
                            <button type="button" data-copy-block="de10veto" class="bm-pill-btn text-[11px]"><i class="bi bi-clipboard"></i> Copy</button>
                        </div>
                        <div class="text-[11px] text-amber-800 font-semibold">2026: <b>+1,396M (+32.3% ROI · P/DD 2.71x)</b> · Live <b>+79.9%</b> (cắt 15 số yếu nhất của 4 AI)</div>
                        <div>
                            <div class="text-[10px] font-black uppercase text-amber-800 mb-1">3 Số VIP X2 (2M/số):</div>
                            ${renderChips(picks.deSuper10Veto.x2, 'bg-amber-100 text-amber-950 border-amber-300')}
                        </div>
                        <div>
                            <div class="text-[10px] font-black uppercase text-slate-600 mb-1">7 Số Bọc Lót X1 (1M/số):</div>
                            ${renderChips(picks.deSuper10Veto.x1, 'bg-white text-slate-800 border-slate-300')}
                        </div>
                    </div>
                </div>

                <!-- 4 ĐỘNG CƠ HIỆN ĐẠI ĐỘC LẬP -->
                <div class="px-5 sm:px-6 pb-5">
                    <div class="text-xs font-black text-slate-700 uppercase tracking-wide mb-2.5">
                        <i class="bi bi-diagram-3-fill text-indigo-600 mr-1"></i> Dàn Số Hôm Nay Của Từng Mô Hình AI Hiện Đại Độc Lập (Tham Khảo)
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        ${(d.modernAiToday.individualEngines || []).map(eng => `
                            <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 space-y-2 text-[11px]">
                                <div class="font-black text-slate-900">${esc(eng.name)}</div>
                                <div class="text-[10px] text-slate-500">${esc(eng.role)}</div>
                                <div>
                                    <span class="font-bold text-emerald-700">Lô Top 6:</span>
                                    <div class="mt-1 font-mono font-bold text-slate-800">${eng.loTop6.join(', ')}</div>
                                </div>
                                ${eng.deTop10 && eng.deTop10.length ? `
                                    <div class="pt-1 border-t border-slate-200/70">
                                        <span class="font-bold text-indigo-700">Đề Top 10:</span>
                                        <div class="mt-1 font-mono font-bold text-slate-700">${eng.deTop10.join(', ')}</div>
                                    </div>
                                ` : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>

                <!-- BẢNG SO SÁNH HIỆU QUẢ STRICT PIT -->
                <div class="border-t border-slate-200">
                    <div class="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="text-xs font-black text-slate-900">
                            <i class="bi bi-bar-chart-line-fill text-emerald-600 mr-1"></i>
                            Bảng Xếp Hạng Backtest Strict PIT — Độc Lập vs Hợp Nhất (Minh Bạch Cả Mô Hình Âm)
                        </div>
                        <div class="flex items-center gap-1.5">
                            <button type="button" data-bench-tab="lo3y" class="bm-pill-btn ${state.benchTab === 'lo3y' ? 'is-active' : ''}">Lô &amp; Xiên 2 (3 Năm OOS)</button>
                            <button type="button" data-bench-tab="de2026" class="bm-pill-btn ${state.benchTab === 'de2026' ? 'is-active' : ''}">Đề Hợp Nhất (2026)</button>
                        </div>
                    </div>
                    ${renderBenchTable(d)}
                </div>
            </section>

            <!-- PHẦN 3: NHẬT KÝ ĐỐI SOÁT ĐỘC LẬP (CHỌN NGÀY + LỌC CẤP ĐÈN + XEM CHI TIẾT SỐ) -->
            <section class="bm-card overflow-hidden">
                <div class="p-5 bg-slate-50/80 border-b border-slate-200 space-y-3.5">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <h3 class="text-base font-black text-slate-900 flex items-center gap-2">
                                <i class="bi bi-calendar2-range-fill text-rose-600"></i>
                                Nhật Ký Đối Soát Độc Lập Theo Cấp Đèn &amp; Chiến Lược AI Hiện Đại
                            </h3>
                            <p class="text-xs text-slate-500 mt-0.5">
                                Chọn bất kỳ khoảng ngày &amp; cấp đèn tín hiệu nào để tự tính lũy kế động · Nhấn từng dòng hoặc mở tất cả để xem chi tiết từng số đã đánh.
                            </p>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" data-preset="live" class="bm-pill-btn ${state.activePreset === 'live' ? 'is-active' : ''}">Live 28/08+</button>
                            <button type="button" data-preset="30d" class="bm-pill-btn ${state.activePreset === '30d' ? 'is-active' : ''}">30 ngày</button>
                            <button type="button" data-preset="2026" class="bm-pill-btn ${state.activePreset === '2026' ? 'is-active' : ''}">Năm 2026</button>
                            <button type="button" data-preset="all" class="bm-pill-btn ${state.activePreset === 'all' ? 'is-active' : ''}">2025–2026</button>
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3">
                        <div class="flex flex-wrap items-center gap-2 text-xs">
                            <select id="selDeStrategy" class="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800">
                                ${STRATEGY_OPTIONS.map(o => `<option value="${esc(o.id)}" ${o.id === state.ledgerStrategy ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                            </select>
                            <label class="font-bold text-slate-600">Từ:</label>
                            <input type="date" id="deFromDate" value="${esc(state.fromDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono font-bold text-slate-800">
                            <label class="font-bold text-slate-600">Đến:</label>
                            <input type="date" id="deToDate" value="${esc(state.toDate)}" class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono font-bold text-slate-800">
                        </div>
                        <button type="button" id="btnDeExpandAll" class="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                            <i class="bi ${state.expandAll ? 'bi-chevron-bar-up' : 'bi-list-ul'}"></i>
                            ${state.expandAll ? 'Thu gọn chi tiết số' : 'Mở tất cả số đã đánh'}
                        </button>
                    </div>

                    <!-- FILTER BY EDGE LEVEL -->
                    <div class="flex flex-wrap items-center gap-1.5 text-xs">
                        <span class="font-bold text-slate-500 mr-1">Lọc theo đèn Lô/Xiên:</span>
                        ${[
                            { id: 'ALL', lbl: 'Tất cả đèn' },
                            { id: 'GOLD', lbl: '🌟 Vàng Đỉnh' },
                            { id: 'GOOD', lbl: '🟢 Tín Hiệu Tốt' },
                            { id: 'NEUTRAL', lbl: '⚪ Trung Tính' },
                            { id: 'RED', lbl: '🔴 Cảnh Báo Đỏ' }
                        ].map(f => `<button type="button" data-edge-filter="${f.id}" class="bm-pill-btn ${state.ledgerEdgeFilter === f.id ? 'is-active' : ''}">${f.lbl}</button>`).join('')}
                    </div>

                    <!-- DYNAMIC KPI SUMMARY -->
                    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Số kỳ vào lệnh</div>
                            <div class="font-mono text-sm font-black text-slate-900">${ledSum.played}/${ledSum.totalDays} kỳ</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Có lãi (W95⁻)</div>
                            <div class="font-mono text-sm font-black text-slate-900">${ledSum.winRate}% <span class="text-[11px] font-normal text-slate-500">(${ledSum.lb95}%)</span></div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Tổng vốn khoảng</div>
                            <div class="font-mono text-sm font-black text-slate-800">${fmtM(ledSum.totalStakeM)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">Lũy kế khoảng chọn</div>
                            <div class="font-mono text-sm font-black ${ledSum.netM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(ledSum.netM, true)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">ROI khoảng chọn</div>
                            <div class="font-mono text-sm font-black ${ledSum.roi >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtPct(ledSum.roi, true)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-200 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-400">MaxDD · P/DD</div>
                            <div class="font-mono text-sm font-black text-indigo-700">${ledSum.maxDDM}M · ${ledSum.calmar}x</div>
                        </div>
                        <div class="rounded-xl border border-rose-200 bg-rose-50/40 p-2.5">
                            <div class="text-[10px] font-bold uppercase text-rose-600">Chuỗi thua max</div>
                            <div class="font-mono text-sm font-black text-rose-700">${ledSum.maxLossDays} ngày</div>
                        </div>
                    </div>
                </div>

                <div class="overflow-x-auto custom-scrollbar">
                    <table class="bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr class="bg-white border-b border-slate-200 text-slate-500">
                                <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                <th class="py-2.5 px-2 text-center">Đèn Lô/Xiên</th>
                                <th class="py-2.5 px-2 text-center">ĐB</th>
                                <th class="py-2.5 px-2 text-center">Trạng thái kỳ</th>
                                <th class="py-2.5 px-2 text-right">Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ kỳ</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy kế [${fmtIsoVi(state.fromDate).slice(0, 5)}→]</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${visibleRows.map(row => {
                                const s = row.strategies?.[state.ledgerStrategy];
                                if (!s) return '';
                                const isOpen = state.expandAll || state.expandedDates.has(row.date);
                                const cumVal = cumMap.get(row.date) ?? 0;
                                const eSt = edgeStyle(row.loEdge?.level);
                                const statusLabel = !s.played
                                    ? '<span class="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">TẠM NGHỈ (Lọc Đèn)</span>'
                                    : (activeStratMeta.type === 'DE'
                                        ? (s.isHit ? `<span class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">NỔ ĐỀ ${s.hitTier}!</span>` : '<span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">Xịt Đề</span>')
                                        : (activeStratMeta.type === 'XIEN'
                                            ? (s.isHit ? '<span class="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-black text-amber-950">NỔ XIÊN 2 (×17)!</span>' : '<span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">Trượt X2</span>')
                                            : (s.hits > 0 ? `<span class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">${s.hits} nháy (${(s.hitNumbers || []).join(',')})</span>` : '<span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">0 nháy</span>')));
                                return `
                                    <tr class="hover:bg-slate-50/80 cursor-pointer ${s.profitM > 0 ? 'bg-emerald-50/20' : ''}" data-toggle-date="${esc(row.date)}">
                                        <td class="py-2.5 pl-4 pr-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                                            <i class="bi ${isOpen ? 'bi-chevron-down text-rose-600' : 'bi-chevron-right text-slate-400'} mr-1"></i>
                                            ${fmtIsoVi(row.date)}
                                            ${row.isLive ? '<span class="ml-1 rounded bg-emerald-100 px-1 text-[9px] font-black text-emerald-700">LIVE</span>' : ''}
                                        </td>
                                        <td class="py-2.5 px-2 text-center whitespace-nowrap">
                                            <span class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black ${eSt.pill}">
                                                ${row.loEdge.icon} ${esc(row.loEdge.label)}
                                            </span>
                                        </td>
                                        <td class="py-2.5 px-2 text-center">
                                            <span class="inline-flex h-6 w-7 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-black text-amber-300">${esc(row.actualSpecial)}</span>
                                        </td>
                                        <td class="py-2.5 px-2 text-center whitespace-nowrap">${statusLabel}</td>
                                        <td class="py-2.5 px-2 text-right font-mono text-slate-700">${s.stakeM}M</td>
                                        <td class="py-2.5 px-2 text-right font-mono font-black ${s.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s.profitM, true)}</td>
                                        <td class="py-2.5 pl-2 pr-4 text-right font-mono font-black ${cumVal >= 0 ? 'text-indigo-700' : 'text-rose-600'}">${fmtM(cumVal, true)}</td>
                                    </tr>
                                    ${isOpen ? `
                                        <tr class="bg-slate-50/95">
                                            <td colspan="7" class="px-4 py-3 border-t border-slate-100">
                                                <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 text-[11px]">
                                                    <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                                                        <div class="font-black text-slate-800">🎯 Chi tiết số đã đánh (${esc(activeStratMeta.label.split('(')[0].trim())})</div>
                                                        ${!s.played ? '<div class="text-amber-700 font-semibold italic">Hệ thống lọc đèn chủ động TẠM NGHỈ kỳ này.</div>' : ''}
                                                        ${s.played && activeStratMeta.type === 'DE' ? `
                                                            <div><span class="font-bold text-indigo-700">X2:</span> ${renderChips(s.x2, 'bg-indigo-50 text-indigo-900 border-indigo-200', row.actualSpecial)}</div>
                                                            <div><span class="font-bold text-slate-600">X1:</span> ${renderChips(s.x1, 'bg-slate-50 text-slate-800 border-slate-200', row.actualSpecial)}</div>
                                                        ` : ''}
                                                        ${s.played && activeStratMeta.type === 'LO' ? renderChips(s.numbers, 'bg-slate-50 text-slate-800 border-slate-200', s.hitNumbers) : ''}
                                                        ${s.played && activeStratMeta.type === 'XIEN' ? renderChips(s.pair, 'bg-amber-50 text-amber-900 border-amber-200', row.prizes27) : ''}
                                                    </div>
                                                    <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                                                        <div class="font-black text-slate-800">📡 Hồ sơ tín hiệu ngày ${fmtIsoVi(row.date)}</div>
                                                        <div>• Linear v2: <b>${esc(row.loEdge.linearTier)}</b> (${row.loEdge.linearScore}đ)</div>
                                                        <div>• Lô rơi trên Top 2: <b>${row.loEdge.dropCount} con</b> ${row.loEdge.dropNums?.length ? `(${row.loEdge.dropNums.join(', ')})` : ''}</div>
                                                        <div>• Tổng phiếu AI Top 2: <b>${row.loEdge.top2VotesSum} phiếu</b></div>
                                                        ${row.deRef ? `<div>• Tham khảo Đề: <b>${row.deRef.icon} ${esc(row.deRef.label)}</b></div>` : ''}
                                                    </div>
                                                    <div class="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                                                        <div class="font-black text-slate-700">📋 27 Giải XSMB (${fmtIsoVi(row.date)})</div>
                                                        <div class="flex flex-wrap gap-1 font-mono text-[10px]">
                                                            ${(row.prizes27 || []).map((n, i) => `<span class="rounded px-1.5 py-0.5 border ${i === 0 ? 'bg-slate-900 text-amber-300 border-slate-900 font-black' : ((s.hitNumbers || []).includes(n) ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-black' : 'bg-slate-50 text-slate-600 border-slate-200')}">${esc(n)}</span>`).join('')}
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
                        <button type="button" id="btnDeShowAll" class="bm-pill-btn">
                            ${state.showAllRows ? 'Thu gọn còn 30 kỳ mới nhất' : `Xem toàn bộ ${ledgerRows.length} kỳ thỏa bộ lọc`}
                        </button>
                    </div>
                ` : ''}
            </section>
        `;

        bindEvents();
    }

    function bindEvents() {
        const root = document.getElementById('dayEdgeRoot');
        if (!root) return;

        const btnRef = document.getElementById('btnDayEdgeRefresh');
        if (btnRef) btnRef.addEventListener('click', () => loadData(true));

        root.querySelectorAll('[data-champ-tab]').forEach(el => {
            el.addEventListener('click', () => {
                const y = window.scrollY;
                state.champTab = el.getAttribute('data-champ-tab') || 'primary';
                render();
                if (typeof window.scrollTo === 'function') window.scrollTo(0, y);
            });
        });

        root.querySelectorAll('[data-bench-tab]').forEach(el => {
            el.addEventListener('click', () => {
                const y = window.scrollY;
                state.benchTab = el.getAttribute('data-bench-tab') || 'lo3y';
                render();
                if (typeof window.scrollTo === 'function') window.scrollTo(0, y);
            });
        });

        root.querySelectorAll('[data-preset]').forEach(el => {
            el.addEventListener('click', () => {
                applyPreset(el.getAttribute('data-preset') || 'live');
                state.showAllRows = false;
                render();
            });
        });

        root.querySelectorAll('[data-edge-filter]').forEach(el => {
            el.addEventListener('click', () => {
                state.ledgerEdgeFilter = el.getAttribute('data-edge-filter') || 'ALL';
                state.showAllRows = false;
                render();
            });
        });

        const selStrat = document.getElementById('selDeStrategy');
        if (selStrat) {
            selStrat.addEventListener('change', () => {
                state.ledgerStrategy = selStrat.value;
                render();
            });
        }

        const fIn = document.getElementById('deFromDate');
        const tIn = document.getElementById('deToDate');
        if (fIn) fIn.addEventListener('change', () => { state.fromDate = fIn.value; state.activePreset = 'custom'; render(); });
        if (tIn) tIn.addEventListener('change', () => { state.toDate = tIn.value; state.activePreset = 'custom'; render(); });

        const btnExp = document.getElementById('btnDeExpandAll');
        if (btnExp) btnExp.addEventListener('click', () => {
            state.expandAll = !state.expandAll;
            if (!state.expandAll) state.expandedDates.clear();
            render();
        });

        const btnShow = document.getElementById('btnDeShowAll');
        if (btnShow) btnShow.addEventListener('click', () => {
            state.showAllRows = !state.showAllRows;
            render();
        });

        root.querySelectorAll('[data-toggle-date]').forEach(tr => {
            tr.addEventListener('click', () => {
                const dt = tr.getAttribute('data-toggle-date');
                if (!dt) return;
                const y = window.scrollY;
                if (state.expandAll) { state.expandAll = false; state.expandedDates.clear(); }
                else if (state.expandedDates.has(dt)) state.expandedDates.delete(dt);
                else state.expandedDates.add(dt);
                render();
                if (typeof window.scrollTo === 'function') window.scrollTo(0, y);
            });
        });

        root.querySelectorAll('[data-copy-block]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const k = btn.getAttribute('data-copy-block');
                const d = state.data;
                const p = d.modernAiToday.actionablePicks;
                const c = d.loMonthlyChampion;
                let txt = '';
                if (k === 'lo_champ_1' && c?.primary) {
                    const t = c.primary.today;
                    txt = `[Đề Xuất #1 Lô Đa AI Lãi Đều Tháng · Kỳ ${d.targetDate}]\n- 10-AI Pure Không Rơi + Veto 25 Đáy (${t.stakeM}M · 1/10x=${t.scale10StakeM}M): ${t.played ? t.numbers.join(', ') : 'TẠM NGHỈ'}`;
                } else if (k === 'lo_champ_2' && c?.runnerUp) {
                    const t = c.runnerUp.today;
                    txt = `[Đề Xuất #2 Lô 5AI Pure Không Lô Rơi · Kỳ ${d.targetDate}]\n- Số chốt (${t.stakeM}M): ${t.played ? t.numbers.join(', ') : 'TẠM NGHỈ'}`;
                } else if (k === 'lo_champ_3' && c?.fixedBackup) {
                    const t = c.fixedBackup.today;
                    txt = `[Đề Xuất #3 Lô 10-AI Top 6 Cố Định · Kỳ ${d.targetDate}]\n- Số chốt (13.2M): ${t.numbers.join(', ')}`;
                } else if (k === 'lo_champ_all' && c) {
                    txt = `[Đề Xuất Lô Đa AI Lãi Đều Tháng · Kỳ ${d.targetDate}]\n` +
                        `1. #1 10-AI Pure Không Rơi + Veto 25 Đáy (${c.primary.today.stakeM}M): ${c.primary.today.played ? c.primary.today.numbers.join(', ') : 'TẠM NGHỈ'}\n` +
                        `2. #2 5AI Pure Không Lô Rơi (${c.runnerUp.today.stakeM}M): ${c.runnerUp.today.played ? c.runnerUp.today.numbers.join(', ') : 'TẠM NGHỈ'}\n` +
                        `3. #3 10-AI Top 6 Cố Định (13.2M): ${c.fixedBackup.today.numbers.join(', ')}`;
                } else if (k === 'dayedge_lo') {
                    txt = `[Day-Edge Radar ${d.targetDate}] ${d.todayRadar.loEdge.label}\n- Lô Top 2 Bỏ Ngày Đỏ: ${p.loTop2NoRed.played ? p.loTop2NoRed.numbers.join(', ') : 'TẠM NGHỈ'}\n- Xiên 2 Vàng/Tốt: ${p.xien2GoldGood.played ? p.xien2GoldGood.pair.join('-') : 'TẠM NGHỈ'}`;
                } else if (k === 'lo9ai') {
                    txt = `[Lô 9-AI Super Fusion ${d.targetDate}]\n- 9-AI Top 6: ${p.lo9AiTop6.numbers.join(', ')}\n- 9-AI Pure: ${p.lo9AiPure.numbers.join(', ')}`;
                } else if (k === 'de15mod') {
                    txt = `[Đề 15s + 4 AI Hiện Đại ${d.targetDate}]\n- X2: ${p.deSuper15Modern.x2.join(', ')}\n- X1: ${p.deSuper15Modern.x1.join(', ')}`;
                } else if (k === 'de10veto') {
                    txt = `[Đề 10s + Veto Modern AI ${d.targetDate}]\n- X2: ${p.deSuper10Veto.x2.join(', ')}\n- X1: ${p.deSuper10Veto.x1.join(', ')}`;
                }
                try {
                    await navigator.clipboard.writeText(txt);
                    showToast('Đã sao chép phiếu đánh!');
                } catch (_) {
                    window.prompt('Sao chép phiếu đánh:', txt);
                }
            });
        });
    }

    async function loadData(force = false) {
        const root = document.getElementById('dayEdgeRoot');
        if (root && force) {
            root.innerHTML = `<div class="bm-card p-10 text-center text-xs text-slate-500"><i class="bi bi-arrow-repeat animate-spin text-rose-600 mr-1"></i> Đang làm mới Radar Tín Hiệu Ngày &amp; 4 AI Hiện Đại...</div>`;
        }
        try {
            const url = force ? '/api/day-edge-radar?refresh=1' : '/api/day-edge-radar';
            const res = await fetch(url);
            const json = await res.json();
            if (!json || !json.success) throw new Error(json?.error || 'Không tải được dữ liệu Day-Edge Radar');
            state.data = json;
            applyPreset('live');
            render();
        } catch (err) {
            if (root) {
                root.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-700"><i class="bi bi-exclamation-triangle-fill mr-1"></i> Lỗi tải dữ liệu: ${esc(err.message)}</div>`;
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => loadData(false));
})();
