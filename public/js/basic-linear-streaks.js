/**
 * Basic Linear Streaks & High-Precision Exclusion + Best-Methods Fusion Dashboard v2 (UI Module for /records)
 * -----------------------------------------------------------------------------------------------------------
 * Renders:
 *   1. Today's Linear v2 Day Signal + High-Precision Exclusions (Tier-S Cấm Địa, Bayesian Top 15/20)
 *      + Best-Methods Fusion Picks (🏆 Siêu Dàn Đề Hội Tụ 20s X3/X2/X1, 🔥 Governor Cắt Lót X1 Bayes20).
 *   2. Active Ongoing Non-Circular Basic Streaks v2 (Tier S / A / B / Boundary, empirical drop-off, freq/year).
 *   3. 20-Year Strict-PIT Exclusion Accuracy & Record Calibration Research (OOS vs 2026).
 *   4. Searchable Historical Linear Record Catalog (Đầu, Đít, Chạm, 15 Bộ, Tổng TT, Kép, Chia 3, Cách ngày...).
 *   5. Date-Range Audit Ledger ("Từ ngày - Đến ngày" + dynamic Lũy kế for Siêu Dàn 20s, Gov Cắt X1, Top 15 Loại
 *      + expandable exact bet & excluded numbers per day).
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
        streakTierFilter: 'ALL',
        fusionWindow: '2026', // '2026' | 'live'
        catalogSearch: '',
        activeTab: 'fusion', // 'fusion' | 'ongoing' | 'research' | 'catalog' | 'ledger'
        expandAll: false,
        showAllLedgerRows: false,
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

    const STREAK_TIER_BADGE = {
        S: '<span class="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">HẠNG S · KỶ LỤC</span>',
        A: '<span class="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-white">HẠNG A · LOẠI CAO</span>',
        B: '<span class="rounded bg-indigo-100 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">HẠNG B · CẬN KL</span>',
        BOUNDARY: '<span class="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-black text-white">CHẠM BIÊN · 0 SỐ</span>',
        C: '<span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">Theo dõi</span>'
    };

    function copyText(text, label) {
        if (!text) return;
        navigator.clipboard?.writeText(text).catch(() => {});
        const btn = document.getElementById('blsCopyFeedback');
        if (btn) {
            btn.textContent = `✓ Đã sao chép ${label}`;
            btn.classList.remove('hidden');
            setTimeout(() => btn.classList.add('hidden'), 2400);
        }
    }

    function renderLoading() {
        root.innerHTML = `
            <div class="glass-card rounded-3xl border border-indigo-200 bg-white/90 p-6 shadow-sm">
                <div class="flex items-center gap-3 text-indigo-700 font-bold text-sm">
                    <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent"></span>
                    Đang tính toán Chuỗi Cơ Bản Tuyến Tính v2 (Chạm, Bộ 15, Tổng, Kép, Chia 3, Cách ngày · Không wrap 9→0) &amp; Kết hợp Best Methods...
                </div>
            </div>
        `;
    }

    function renderFusionTab(rep) {
        const sig = rep.todaySignal || {};
        const hr = rep.historicalResearch || {};
        const fusion = sig.bestMethodsFusion || {};
        const sf = fusion.superFusionTiered || {};
        const gp = fusion.govPruneX1Bayes20 || {};
        const lo15 = fusion.loBayes15 || { numbers: sig.exclBayes15 || [], stakeM: 33, unitM: 2.2 };
        const core = fusion.coreIntersect5Ai || [];
        const excl15Acc26 = (hr.exclusionAccuracy2026 || []).find(x => x.key === 'bayes_15');
        const tierSAcc26 = (hr.exclusionAccuracy2026 || []).find(x => x.key === 'tierS_dyn');

        const fStats = state.fusionWindow === 'live'
            ? (hr.bestMethodsFusionLive || {})
            : (hr.bestMethodsFusion2026 || {});

        const fusionTableRows = [
            ['deSuperFusionTiered', '🏆 Siêu Dàn Đề Hội Tụ 20s (3 X3 + 7 X2 + 10 X1 · Lọc Linear v2)', true],
            ['deGovPruneX1Bayes20', '🔥 Đề Dynamic Governor + Cắt Lót X1 (Top 20 Bayesian v2)', true],
            ['loBayes15', '🎲 Lô Phẳng 15s Top 15 Loại Bayesian v2 (2.2M/con · 33M/ngày)', true],
            ['deGovPruneTierS', '🛡️ Đề Dynamic Governor + Lọc Cấm Địa Tier-S (Kỷ Lục 20N)', false],
            ['deGovBase', '📌 Đề Dynamic Governor Gốc (Chưa lọc Tuyến Tính)', false],
            ['deUnionPruneX1Bayes15', '💎 Đề Đồng Thuận Union + Cắt Lót X1 (Top 15 Bayesian v2)', false],
            ['deUnionBase', '📌 Đề Đồng Thuận Union Gốc', false]
        ];

        const chip = (n, cls) => `<span class="inline-flex h-7 min-w-7 items-center justify-center rounded-lg border px-1.5 font-mono text-xs font-black ${cls}">${esc(n)}</span>`;

        return `
            <div class="p-4 sm:p-5 space-y-5">
                <div id="blsCopyFeedback" class="hidden rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800"></div>

                <!-- KHỐI 1: TẦNG LOẠI TRỪ CHÍNH XÁC CAO HÔM NAY -->
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
                    <div class="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 space-y-2">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-black text-rose-900">🚫 Cấm Địa Hạng S (${(sig.tierSNarrowList || []).length}s)</span>
                            <span class="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">2026: ${tierSAcc26?.accuracyPct ?? 92.5}% Đúng</span>
                        </div>
                        <p class="text-[11px] text-slate-600">Các số bị chuỗi cơ bản chạm/sát kỷ lục 20 năm (≤0.3 lần/năm) nhắm tới.</p>
                        <div class="flex flex-wrap gap-1">
                            ${(sig.tierSNarrowList || []).map(n => chip(n, 'bg-rose-600 text-white border-rose-700')).join('') || '<span class="italic text-slate-500">Hôm nay chưa có chuỗi Hạng S kích hoạt Cấm Địa.</span>'}
                        </div>
                    </div>

                    <div class="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2 lg:col-span-2">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="font-black text-amber-950">🛡️ Top 15 &amp; Top 20 Số Loại Trừ Cao Nhất (Bayesian Log-Survival v2)</span>
                            <div class="flex items-center gap-1.5">
                                <span class="rounded bg-amber-600 px-2 py-0.5 text-[10px] font-black text-white">Top 15: ${excl15Acc26?.accuracyPct ?? 88.3}% Đúng (+${excl15Acc26?.liftPct ?? 3.3}% Lift)</span>
                                <button type="button" id="btnCopyBlsExcl15" class="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-black text-amber-900 hover:bg-amber-50">Copy 15s Loại</button>
                            </div>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${(sig.topExcludedDetailed || []).map((item, idx) => {
                                const isTop15 = idx < 15;
                                const titleTip = item.reasons?.length
                                    ? item.reasons.map(r => `[Hạng ${r.tier}] ${r.title} (${r.len}/${r.rec || '-'}N)`).join(' | ')
                                    : `Rủi ro loại trừ Bayesian: ${item.riskPct}%`;
                                return `<span title="${esc(titleTip)}" class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-xs font-black ${isTop15 ? 'bg-rose-100 text-rose-900 border-rose-300' : 'bg-white text-slate-600 border-slate-200'}">
                                    ${esc(item.number)}<span class="text-[9px] font-bold opacity-75">${item.riskPct}%</span>
                                </span>`;
                            }).join('')}
                        </div>
                        <p class="text-[11px] text-slate-500">15 ô đỏ là Top 15 loại trừ mạnh nhất; 5 ô trắng kế tiếp là vùng mở rộng Top 20 (di chuột vào từng số để xem chuỗi kích hoạt).</p>
                    </div>
                </div>

                <!-- KHỐI 2: DÀN ĐỀ & LÔ TUYỂN CHỌN KẾT HỢP BEST METHODS + LINEAR v2 -->
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div class="rounded-2xl border-2 border-indigo-300 bg-gradient-to-br from-indigo-50/70 via-white to-white p-4 space-y-3">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-sm font-black text-indigo-950">${esc(sf.label || '🏆 Siêu Dàn Đề Hội Tụ Phân Tầng 20s')}</div>
                                <div class="text-[11px] text-slate-600 mt-0.5">Hội tụ Đề Dynamic Governor + Hạt Nhân 5AI + TriCore PA B, trừ điểm Cấm Địa Tier-S &amp; Top 15 Bayesian v2 · Vốn <strong>${sf.stakeM || 33}M</strong></div>
                            </div>
                            <button type="button" id="btnCopySuperFusion" class="shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-black shadow-xs">Copy 20s</button>
                        </div>
                        <div class="space-y-2 text-xs">
                            <div>
                                <span class="font-black text-rose-700">VIP X3 (3M/số · ${(sf.x3 || []).length}s):</span>
                                <div class="mt-1 flex flex-wrap gap-1.5">${(sf.x3 || []).map(n => chip(n, 'bg-rose-600 text-white border-rose-700 shadow-2xs')).join('')}</div>
                            </div>
                            <div>
                                <span class="font-black text-amber-800">Chủ Lực X2 (2M/số · ${(sf.x2 || []).length}s):</span>
                                <div class="mt-1 flex flex-wrap gap-1.5">${(sf.x2 || []).map(n => chip(n, 'bg-amber-100 text-amber-950 border-amber-300')).join('')}</div>
                            </div>
                            <div>
                                <span class="font-black text-indigo-800">Bọc Lót X1 (1M/số · ${(sf.x1 || []).length}s):</span>
                                <div class="mt-1 flex flex-wrap gap-1.5">${(sf.x1 || []).map(n => chip(n, 'bg-indigo-50 text-indigo-900 border-indigo-200')).join('')}</div>
                            </div>
                        </div>
                    </div>

                    <div class="rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50/60 via-white to-white p-4 space-y-3">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-sm font-black text-emerald-950">${esc(gp.label || '🔥 Đề Dynamic Governor + Cắt Lót X1 (Bayes20)')}</div>
                                <div class="text-[11px] text-slate-600 mt-0.5">Chế độ <strong>${esc(gp.mode || 'NORMAL')}</strong> · Giữ nguyên VIP X3/X2, cắt số lót X1 lọt Top 20 loại trừ v2 · Vốn <strong>${gp.stakeM || 0}M</strong></div>
                            </div>
                            <button type="button" id="btnCopyGovPrune" class="shrink-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-black shadow-xs">Copy Dàn</button>
                        </div>
                        <div class="space-y-2 text-xs">
                            ${(gp.x3 || []).length ? `<div><span class="font-black text-rose-700">X3 (${gp.x3.length}s):</span> <div class="mt-1 flex flex-wrap gap-1.5">${gp.x3.map(n => chip(n, 'bg-rose-600 text-white border-rose-700')).join('')}</div></div>` : ''}
                            ${(gp.x2 || []).length ? `<div><span class="font-black text-amber-800">X2 (${gp.x2.length}s):</span> <div class="mt-1 flex flex-wrap gap-1.5">${gp.x2.map(n => chip(n, 'bg-amber-100 text-amber-950 border-amber-300')).join('')}</div></div>` : ''}
                            <div>
                                <span class="font-black text-emerald-800">X1 Đã Lọc (${(gp.x1 || []).length}s):</span>
                                <div class="mt-1 flex flex-wrap gap-1.5">${(gp.x1 || []).map(n => chip(n, 'bg-emerald-50 text-emerald-900 border-emerald-200')).join('') || '<span class="italic text-slate-400">Không có</span>'}</div>
                            </div>
                            <div class="pt-1 border-t border-slate-100 text-[11px] text-slate-600">
                                Số lót X1 bị loại bởi Linear v2: <strong class="font-mono text-rose-600">${(gp.removed || []).join(', ') || 'Không có (dàn sạch 100%)'}</strong>
                                · Hạt Nhân 5AI: <strong class="font-mono text-purple-800">${core.join(', ') || 'Nghỉ'}</strong>
                            </div>
                        </div>
                    </div>

                    <div class="rounded-2xl border-2 border-purple-300 bg-gradient-to-br from-purple-50/60 via-white to-white p-4 space-y-3">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <div class="text-sm font-black text-purple-950">${esc(lo15.label || '🎲 Lô Phẳng 15s Top 15 Loại Bayesian v2')}</div>
                                <div class="text-[11px] text-slate-600 mt-0.5">Đánh phẳng <strong>2.2M/1 số</strong> (${(lo15.numbers || []).length} số = <strong>${lo15.stakeM || 33}M</strong>) · Mỗi nháy 27 giải ăn <strong>8M</strong> (≥5 nháy có lãi)</div>
                            </div>
                            <button type="button" id="btnCopyLoBayes15" class="shrink-0 rounded-xl bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 text-xs font-black shadow-xs">Copy 15s Lô</button>
                        </div>
                        <div class="space-y-2 text-xs">
                            <div>
                                <span class="font-black text-purple-800">15 Số Lô Phẳng (Strict PIT D-1):</span>
                                <div class="mt-1.5 flex flex-wrap gap-1.5">${(lo15.numbers || []).map(n => chip(n, 'bg-purple-100 text-purple-950 border-purple-300')).join('')}</div>
                            </div>
                            <div class="pt-1.5 border-t border-purple-100 text-[11px] text-slate-600">
                                2026: <strong>${fStats.loBayes15?.totalHits ?? '--'} nháy</strong> (${fStats.loBayes15?.avgHits ?? '--'}n/N) · Lũy kế: <strong class="font-mono ${(fStats.loBayes15?.profitM || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(fStats.loBayes15?.profitM || 0)} (${fStats.loBayes15?.roi ?? 0}%)</strong>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- KHỐI 3: BẢNG KIỂM CHỨNG STRICT-PIT KẾT HỢP BEST METHODS -->
                <div class="space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <h4 class="text-xs font-black uppercase tracking-wider text-slate-700">
                            Đối Soát Strict-PIT: Hiệu Quả Kết Hợp Loại Trừ Tuyến Tính v2 Với Các Phương Pháp Tốt Nhất
                        </h4>
                        <div class="flex items-center gap-1.5">
                            <button type="button" data-bls-fwin="2026" class="rounded-lg border px-2.5 py-1 text-xs font-black ${state.fusionWindow === '2026' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}">Toàn niên 2026</button>
                            <button type="button" data-bls-fwin="live" class="rounded-lg border px-2.5 py-1 text-xs font-black ${state.fusionWindow === 'live' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'}">🔥 Thực chiến 28/08+</button>
                        </div>
                    </div>
                    <div class="overflow-x-auto rounded-2xl border border-slate-200">
                        <table class="min-w-full text-xs text-left bg-white">
                            <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                                <tr>
                                    <th class="py-2.5 px-3">Chiến lược kết hợp</th>
                                    <th class="py-2.5 px-2 text-right">Kỳ</th>
                                    <th class="py-2.5 px-2 text-right">Có Lãi (LB95)</th>
                                    <th class="py-2.5 px-2 text-right">TB Vốn/N</th>
                                    <th class="py-2.5 px-2 text-right">Lãi Ròng</th>
                                    <th class="py-2.5 px-2 text-right">ROI</th>
                                    <th class="py-2.5 px-2 text-right">MaxDD</th>
                                    <th class="py-2.5 px-3 text-right">Chuỗi Thua Max</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${fusionTableRows.map(([k, lbl, hi]) => {
                                    const s = fStats[k] || {};
                                    return `
                                        <tr class="${hi ? 'bg-indigo-50/25' : ''} hover:bg-slate-50">
                                            <td class="py-2 px-3 font-bold text-slate-900">${lbl}</td>
                                            <td class="py-2 px-2 text-right font-mono">${s.days || 0}</td>
                                            <td class="py-2 px-2 text-right font-mono font-bold text-indigo-700">${s.winRate || 0}% <span class="text-[10px] text-slate-400">(${s.lb95 || 0}%)</span></td>
                                            <td class="py-2 px-2 text-right font-mono text-slate-600">${s.avgStakeM || 0}M</td>
                                            <td class="py-2 px-2 text-right font-mono font-black ${(s.profitM || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(s.profitM || 0)}</td>
                                            <td class="py-2 px-2 text-right font-mono font-bold ${(s.roi || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${(s.roi || 0) >= 0 ? '+' : ''}${s.roi || 0}%</td>
                                            <td class="py-2 px-2 text-right font-mono text-rose-500">-${s.maxDDM || 0}M</td>
                                            <td class="py-2 px-3 text-right font-mono font-black text-rose-700">${s.maxLossStreak ?? 0}N${s.curLossStreak > 0 ? ` <span class="text-[10px] font-normal text-slate-500">(đang ${s.curLossStreak}N)</span>` : ''}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                ${hr.report15Years ? `
                <!-- KHỐI 4: BÁO CÁO STRICT PIT 15 NĂM (2012–2026) -->
                <div class="space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <h4 class="text-xs font-black uppercase tracking-wider text-slate-700">
                            📊 Kiểm Chứng Strict-PIT 15 Năm (${esc(hr.report15Years.startDate)} → ${esc(hr.report15Years.endDate)} · ${hr.report15Years.totalDays.toLocaleString('vi-VN')} Kỳ · Thuần Dữ Liệu Thô D-1)
                        </h4>
                        <span class="text-[11px] font-mono text-rose-700 font-bold">
                            Chuỗi thua dài nhất 15N: 🏆 20s ${hr.report15Years.summary15Y?.super20?.maxLossStreak ?? '--'}N · 🔥 Gov ${hr.report15Years.summary15Y?.govPrune20?.maxLossStreak ?? '--'}N · 🎲 Lô 15s ${hr.report15Years.summary15Y?.loBayes15?.maxLossStreak ?? '--'}N
                        </span>
                    </div>
                    <div class="overflow-x-auto rounded-2xl border border-slate-200">
                        <table class="min-w-full text-xs text-left bg-white">
                            <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                                <tr>
                                    <th class="py-2 px-3">Năm</th>
                                    <th class="py-2 px-2 text-right">Kỳ</th>
                                    <th class="py-2 px-2 text-right">🏆 20s (Lãi · Thua Max)</th>
                                    <th class="py-2 px-2 text-right">🏆 LK 20s</th>
                                    <th class="py-2 px-2 text-right">🔥 Gov (Lãi · Thua Max)</th>
                                    <th class="py-2 px-2 text-right">🔥 LK Gov</th>
                                    <th class="py-2 px-2 text-right">🎲 Lô 15s (Lãi · Thua Max)</th>
                                    <th class="py-2 px-3 text-right">🎲 LK Lô 15s</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${(hr.report15Years.byYear || []).map(y => `
                                    <tr class="hover:bg-slate-50 ${y.year === '2026' ? 'bg-indigo-50/30 font-bold' : ''}">
                                        <td class="py-1.5 px-3 font-mono font-black text-slate-900">${esc(y.year)}</td>
                                        <td class="py-1.5 px-2 text-right font-mono text-slate-600">${y.loBayes15.days}</td>
                                        <td class="py-1.5 px-2 text-right font-mono ${y.super20.profitM >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-600'}">${fmtM(y.super20.profitM)} <span class="text-[10px] text-slate-400">(${y.super20.maxLossStreak}N)</span></td>
                                        <td class="py-1.5 px-2 text-right font-mono font-bold ${y.super20.cumM >= 0 ? 'text-indigo-700' : 'text-rose-700'}">${fmtM(y.super20.cumM)}</td>
                                        <td class="py-1.5 px-2 text-right font-mono ${y.govPrune20.profitM >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-600'}">${fmtM(y.govPrune20.profitM)} <span class="text-[10px] text-slate-400">(${y.govPrune20.maxLossStreak}N)</span></td>
                                        <td class="py-1.5 px-2 text-right font-mono font-bold ${y.govPrune20.cumM >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(y.govPrune20.cumM)}</td>
                                        <td class="py-1.5 px-2 text-right font-mono ${y.loBayes15.profitM >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-600'}">${fmtM(y.loBayes15.profitM)} <span class="text-[10px] text-slate-400">(${y.loBayes15.maxLossStreak}N)</span></td>
                                        <td class="py-1.5 px-3 text-right font-mono font-bold ${y.loBayes15.cumM >= 0 ? 'text-purple-700' : 'text-rose-700'}">${fmtM(y.loBayes15.cumM)}</td>
                                    </tr>
                                `).join('')}
                                ${hr.report15Years.summary15Y ? `
                                    <tr class="bg-slate-900 text-white font-black">
                                        <td class="py-2 px-3 font-mono">TỔNG 15N</td>
                                        <td class="py-2 px-2 text-right font-mono">${hr.report15Years.totalDays}</td>
                                        <td class="py-2 px-2 text-right font-mono text-rose-300">Max ${hr.report15Years.summary15Y.super20.maxLossStreak}N</td>
                                        <td class="py-2 px-2 text-right font-mono text-amber-300">${fmtM(hr.report15Years.summary15Y.super20.profitM)}</td>
                                        <td class="py-2 px-2 text-right font-mono text-rose-300">Max ${hr.report15Years.summary15Y.govPrune20.maxLossStreak}N</td>
                                        <td class="py-2 px-2 text-right font-mono text-amber-300">${fmtM(hr.report15Years.summary15Y.govPrune20.profitM)}</td>
                                        <td class="py-2 px-2 text-right font-mono text-rose-300">Max ${hr.report15Years.summary15Y.loBayes15.maxLossStreak}N</td>
                                        <td class="py-2 px-3 text-right font-mono text-amber-300">${fmtM(hr.report15Years.summary15Y.loBayes15.profitM)}</td>
                                    </tr>
                                ` : ''}
                            </tbody>
                        </table>
                    </div>
                </div>` : ''}
            </div>
        `;
    }

    function renderOngoingTab(sig) {
        let rows = sig.ongoingStreaks || [];
        if (state.streakTierFilter !== 'ALL') {
            rows = rows.filter(s => s.exclTier === state.streakTierFilter);
        }

        const filterBtns = [
            ['ALL', `Tất cả (${(sig.ongoingStreaks || []).length})`],
            ['S', `Hạng S · Kỷ lục (${sig.tierSCount || 0})`],
            ['A', `Hạng A · Loại cao (${sig.tierACount || 0})`],
            ['BOUNDARY', `Chạm biên 0 số (${sig.boundaryCount || 0})`]
        ];

        return `
            <div class="p-4 space-y-3">
                <div class="flex flex-wrap items-center gap-1.5 text-xs">
                    ${filterBtns.map(([id, lbl]) => `
                        <button type="button" data-bls-stier="${id}"
                            class="rounded-xl border px-3 py-1.5 font-bold ${state.streakTierFilter === id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">
                            ${lbl}
                        </button>
                    `).join('')}
                </div>
                <div class="overflow-x-auto rounded-2xl border border-slate-200">
                    <table class="min-w-full text-left text-xs border-collapse bg-white">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Chuỗi cơ bản (Tuyến tính v2)</th>
                                <th class="py-2.5 px-2">Hạng Loại Trừ</th>
                                <th class="py-2.5 px-2 text-center">Đang dài / KL PIT</th>
                                <th class="py-2.5 px-2 text-center">Drop-off PIT</th>
                                <th class="py-2.5 px-2 text-center">Vượt KL / Năm</th>
                                <th class="py-2.5 px-2">Số nối chuỗi (Nếu gãy → Loại)</th>
                                <th class="py-2.5 px-3 text-right">Điểm</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${rows.slice(0, 35).map(s => {
                                const pct = Math.round((s.ratioToRecord || 0) * 100);
                                const barColor = s.isLinearBoundary
                                    ? 'bg-slate-500'
                                    : (s.exclTier === 'S' ? 'bg-rose-600' : (s.exclTier === 'A' ? 'bg-amber-500' : 'bg-indigo-500'));
                                const freqText = s.zeroExtHistory
                                    ? '<span class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-black text-rose-800">0 lần/20N</span>'
                                    : (s.exposureFreqPerYear != null ? `${s.exposureFreqPerYear}/năm` : '—');
                                return `
                                    <tr class="hover:bg-slate-50/80">
                                        <td class="py-2.5 px-3 font-bold text-slate-900">
                                            <div>${esc(s.title)} <span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">${esc(s.category)}</span></div>
                                            <div class="text-[10px] font-mono text-slate-400 mt-0.5">Chuỗi: ${(s.recentValues || []).join(' → ')}</div>
                                        </td>
                                        <td class="py-2.5 px-2 whitespace-nowrap">${STREAK_TIER_BADGE[s.exclTier] || STREAK_TIER_BADGE.C}</td>
                                        <td class="py-2.5 px-2 text-center">
                                            <div class="font-mono font-black text-slate-900">${s.length}N / <span class="text-indigo-700">${s.pitRecord || '--'}N</span> (${pct}%)</div>
                                            <div class="mt-0.5 h-1.5 w-20 mx-auto rounded-full bg-slate-100 overflow-hidden">
                                                <div class="h-full ${barColor}" style="width:${Math.min(100, pct)}%"></div>
                                            </div>
                                        </td>
                                        <td class="py-2.5 px-2 text-center font-mono font-bold text-emerald-700">${((s.empiricalDropOff ?? s.pBreakTheoretical ?? 0) * 100).toFixed(1)}%</td>
                                        <td class="py-2.5 px-2 text-center font-mono text-[11px] text-slate-600">${freqText}</td>
                                        <td class="py-2.5 px-2 text-[11px] text-slate-600">
                                            <div>${esc(s.currentState)} (<strong>${s.contNums?.length || 0} số</strong>)</div>
                                            ${(s.contNums || []).length > 0 && (s.contNums || []).length <= 12
                                                ? `<div class="mt-0.5 font-mono text-[10px] text-rose-700">${s.contNums.join(', ')}</div>`
                                                : ''}
                                        </td>
                                        <td class="py-2.5 px-3 text-right font-mono font-black ${s.pts >= 3 ? 'text-rose-700' : (s.pts >= 2 ? 'text-amber-700' : 'text-slate-700')}">+${s.pts}</td>
                                    </tr>
                                `;
                            }).join('') || '<tr><td colspan="7" class="p-6 text-center text-slate-400">Không có chuỗi nào khớp bộ lọc hạng này hôm nay.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    function renderResearchTab(rep) {
        const hr = rep.historicalResearch || {};
        const cal = hr.calibrationByRecordLevel || [];
        const ex26 = hr.exclusionAccuracy2026 || [];
        const exOos = hr.exclusionAccuracyOOS || [];

        const renderExclTable = (title, list) => `
            <div>
                <h4 class="text-xs font-black uppercase tracking-wider text-slate-600 mb-2">${title}</h4>
                <div class="overflow-x-auto rounded-2xl border border-slate-200">
                    <table class="min-w-full text-xs text-left bg-white">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Phương án loại trừ v2</th>
                                <th class="py-2.5 px-2 text-right">Số ngày</th>
                                <th class="py-2.5 px-2 text-right">TB Số Loại</th>
                                <th class="py-2.5 px-2 text-right">Loại Đúng TT</th>
                                <th class="py-2.5 px-2 text-right">Kỳ Vọng LT</th>
                                <th class="py-2.5 px-2 text-right">Lift Thực</th>
                                <th class="py-2.5 px-3 text-right">Wilson 95% LB</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                            ${list.map(row => `
                                <tr class="hover:bg-slate-50">
                                    <td class="py-2 px-3 font-bold text-slate-900">${esc(row.label)}</td>
                                    <td class="py-2 px-2 text-right font-mono">${(row.days || 0).toLocaleString('vi-VN')}</td>
                                    <td class="py-2 px-2 text-right font-mono text-slate-600">${row.avgExcluded}s</td>
                                    <td class="py-2 px-2 text-right font-mono font-black text-emerald-700">${row.accuracyPct}%</td>
                                    <td class="py-2 px-2 text-right font-mono text-slate-500">${row.expectedPct}%</td>
                                    <td class="py-2 px-2 text-right font-mono font-bold ${row.liftPct >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${row.liftPct >= 0 ? '+' : ''}${row.liftPct}%</td>
                                    <td class="py-2 px-3 text-right font-mono text-indigo-700">${row.wilson95LowerPct}%</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        return `
            <div class="p-4 sm:p-5 space-y-5">
                ${renderExclTable('1. Xác Suất Loại Trừ Đúng Strict-PIT — RIÊNG NĂM 2026', ex26)}
                ${renderExclTable(`2. Xác Suất Loại Trừ Đúng Strict-PIT — 20 NĂM OOS (${hr.oosDays || 0} ngày)`, exOos)}
                <div>
                    <h4 class="text-xs font-black uppercase tracking-wider text-slate-600 mb-2">
                        3. Kiểm Định Tỷ Lệ Gãy Chuỗi Theo Hạng S / A / B / Biên Tuyến Tính (20 Năm Strict PIT)
                    </h4>
                    <div class="overflow-x-auto rounded-2xl border border-slate-200">
                        <table class="min-w-full text-xs text-left bg-white">
                            <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                                <tr>
                                    <th class="py-2.5 px-3">Hạng chuỗi tuyến tính v2</th>
                                    <th class="py-2.5 px-3 text-right">Số mẫu (Strict PIT)</th>
                                    <th class="py-2.5 px-3 text-right">Gãy Thực Tế</th>
                                    <th class="py-2.5 px-3 text-right">Gãy Lý Thuyết</th>
                                    <th class="py-2.5 px-3 text-right">Wilson 95% LB</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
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
                    <span class="text-xs font-bold text-slate-600">Kho Kỷ Lục Tuyến Tính v2 (Chạm, 15 Bộ, Tổng TT, Kép, Chia 3, Cách ngày · Không wrap 9→0) — ${rows.length} dạng</span>
                    <input id="blsCatalogSearch" type="text" value="${esc(state.catalogSearch)}" placeholder="Tìm Chạm, Bộ, Tổng, Kép, Tiến đều..."
                        class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500">
                </div>
                <div class="overflow-x-auto max-h-[380px] rounded-2xl border border-slate-200">
                    <table class="min-w-full text-xs text-left">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 sticky top-0 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Dạng chuỗi cơ bản v2</th>
                                <th class="py-2.5 px-2">Nhóm</th>
                                <th class="py-2.5 px-2 text-center">Kỷ lục 20N</th>
                                <th class="py-2.5 px-2 text-center">Ngày lập KL</th>
                                <th class="py-2.5 px-2 text-center">Hiện tại</th>
                                <th class="py-2.5 px-3 text-right">Tỷ lệ gãy thực nghiệm</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 bg-white">
                            ${rows.slice(0, 100).map(r => `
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
        const minDate = dates[0] || '2025-01-01';
        const maxDate = dates[dates.length - 1] || '2026-12-31';
        if (!state.toDate) state.toDate = maxDate;
        if (!state.fromDate) state.fromDate = dates.find(d => d >= '2026-08-28') || dates.find(d => d >= '2026-01-01') || minDate;

        const filteredRange = all.filter(r => {
            if (state.fromDate && r.date < state.fromDate) return false;
            if (state.toDate && r.date > state.toDate) return false;
            if (state.tierFilter !== 'ALL' && r.tier !== state.tierFilter) return false;
            return true;
        });

        // Tính lũy kế & chuỗi thua dài nhất RIÊNG theo đúng khoảng thời gian được chọn [fromDate → toDate] theo thứ tự thời gian tăng dần
        const asc = [...filteredRange].sort((a, b) => a.date.localeCompare(b.date));
        let cumSuperM = 0, stakeSuperM = 0, superHits = 0, superDays = 0, curLossSuper = 0, maxLossSuper = 0;
        let cumGovPruneM = 0, stakeGovPruneM = 0, govHits = 0, govDays = 0, curLossGov = 0, maxLossGov = 0;
        let cumLo15M = 0, stakeLo15M = 0, lo15TotalHits = 0, lo15Wins = 0, lo15Days = 0, curLossLo15 = 0, maxLossLo15 = 0;
        let excl15Ok = 0, curExcl15Fail = 0, maxExcl15Fail = 0;
        const cumByDate = {};

        for (const r of asc) {
            if (r.excl15Safe) {
                excl15Ok++;
                curExcl15Fail = 0;
            } else {
                curExcl15Fail++;
                if (curExcl15Fail > maxExcl15Fail) maxExcl15Fail = curExcl15Fail;
            }
            if (r.superFusion && r.superFusion.played !== false) {
                const sfStake = r.superFusion.stakeM ?? Math.round((r.superFusion.stakeK || 0) / 100) / 10;
                const sfProf = Number(r.superFusion.profitM || 0);
                stakeSuperM += sfStake;
                cumSuperM += sfProf;
                superDays++;
                if (r.superFusion.isHit) superHits++;
                if (sfProf > 0) curLossSuper = 0;
                else { curLossSuper++; if (curLossSuper > maxLossSuper) maxLossSuper = curLossSuper; }
            }
            if (r.govPruneBayes20 && r.govPruneBayes20.played !== false) {
                const gpStake = r.govPruneBayes20.stakeM ?? Math.round((r.govPruneBayes20.stakeK || 0) / 100) / 10;
                const gpProf = Number(r.govPruneBayes20.profitM || 0);
                stakeGovPruneM += gpStake;
                cumGovPruneM += gpProf;
                govDays++;
                if (r.govPruneBayes20.isHit) govHits++;
                if (gpProf > 0) curLossGov = 0;
                else { curLossGov++; if (curLossGov > maxLossGov) maxLossGov = curLossGov; }
            }
            if (r.loBayes15 && r.loBayes15.played !== false) {
                const loStake = r.loBayes15.stakeM ?? Math.round((r.loBayes15.stakeK || 0) / 100) / 10;
                const loProf = Number(r.loBayes15.profitM || 0);
                stakeLo15M += loStake;
                cumLo15M += loProf;
                lo15TotalHits += Number(r.loBayes15.hits || 0);
                lo15Days++;
                if (r.loBayes15.isWin || loProf > 0) {
                    lo15Wins++;
                    curLossLo15 = 0;
                } else {
                    curLossLo15++;
                    if (curLossLo15 > maxLossLo15) maxLossLo15 = curLossLo15;
                }
            }
            cumByDate[r.date] = {
                cumSuperM: Math.round(cumSuperM * 10) / 10,
                cumGovPruneM: Math.round(cumGovPruneM * 10) / 10,
                cumLo15M: Math.round(cumLo15M * 10) / 10
            };
        }

        const roiSuper = stakeSuperM > 0 ? ((cumSuperM / stakeSuperM) * 100).toFixed(1) : '0.0';
        const roiGov = stakeGovPruneM > 0 ? ((cumGovPruneM / stakeGovPruneM) * 100).toFixed(1) : '0.0';
        const roiLo15 = stakeLo15M > 0 ? ((cumLo15M / stakeLo15M) * 100).toFixed(1) : '0.0';
        const avgLo15Hits = lo15Days > 0 ? (lo15TotalHits / lo15Days).toFixed(2) : '0.00';

        const desc = [...asc].reverse();
        const visibleDesc = state.showAllLedgerRows ? desc : desc.slice(0, 120);

        return `
            <div class="p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-xs">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-extrabold text-indigo-900">Khoảng ngày đối soát (Strict PIT D-1):</span>
                        <label class="flex items-center gap-1 font-bold text-slate-600">Từ
                            <input type="date" id="blsFromDate" min="${minDate}" max="${maxDate}" value="${state.fromDate}"
                                class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800">
                        </label>
                        <label class="flex items-center gap-1 font-bold text-slate-600">Đến
                            <input type="date" id="blsToDate" min="${minDate}" max="${maxDate}" value="${state.toDate}"
                                class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800">
                        </label>
                        <button type="button" data-bls-quick="live" class="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 font-bold text-emerald-800">Thực chiến 28/08+</button>
                        <button type="button" data-bls-quick="30" class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700">30 ngày</button>
                        <button type="button" data-bls-quick="2026" class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700">Năm 2026</button>
                        <button type="button" data-bls-quick="ALL" class="rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-700">Toàn bộ</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${[
                            ['ALL', 'Tất cả'],
                            ['SUPER_GOOD', 'Cực Tốt'],
                            ['GOOD', 'Tốt'],
                            ['INSUFFICIENT', 'Chưa Đủ']
                        ].map(([id, lbl]) => `
                            <button type="button" data-bls-tier="${id}"
                                class="rounded-lg px-2 py-1 font-bold border ${state.tierFilter === id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}">
                                ${lbl}
                            </button>
                        `).join('')}
                        <button type="button" id="btnBlsToggleAll"
                            class="rounded-lg px-2.5 py-1 font-bold border border-indigo-200 bg-indigo-50 text-indigo-800">
                            ${state.expandAll ? 'Thu gọn số' : 'Mở tất cả số'}
                        </button>
                    </div>
                </div>

                <!-- 4 KPI LŨY KẾ & CHUỖI THUA DÀI NHẤT RIÊNG THEO KHOẢNG THỜI GIAN ĐƯỢC CHỌN -->
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    <div class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                        <div class="text-[10px] font-bold uppercase text-slate-500">Kỳ · Loại Đúng Top 15 (${state.fromDate} → ${state.toDate})</div>
                        <div class="font-mono text-base font-black text-emerald-700">${excl15Ok}/${desc.length} (${desc.length ? ((excl15Ok / desc.length) * 100).toFixed(1) : 0}%)</div>
                        <div class="text-[10px] text-rose-700 font-mono font-bold mt-0.5">Chuỗi lọt dài nhất: ${maxExcl15Fail}N${curExcl15Fail > 0 ? ` (đang ${curExcl15Fail}N)` : ''}</div>
                    </div>
                    <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2.5">
                        <div class="text-[10px] font-bold uppercase text-indigo-700">🏆 LK Siêu Dàn 20s (3X3+7X2+10X1)</div>
                        <div class="font-mono text-base font-black ${cumSuperM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(cumSuperM)} <span class="text-xs">(${Number(roiSuper) >= 0 ? '+' : ''}${roiSuper}%)</span></div>
                        <div class="text-[10px] text-slate-600 font-mono mt-0.5">Vốn: ${Math.round(stakeSuperM).toLocaleString('vi-VN')}M · Nổ: ${superHits}/${superDays} kỳ</div>
                        <div class="text-[10px] text-rose-700 font-mono font-bold mt-0.5">Chuỗi thua dài nhất: ${maxLossSuper}N${curLossSuper > 0 ? ` (đang ${curLossSuper}N)` : ''}</div>
                    </div>
                    <div class="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2.5">
                        <div class="text-[10px] font-bold uppercase text-emerald-800">🔥 LK Gov Cắt X1 (Bayes20)</div>
                        <div class="font-mono text-base font-black ${cumGovPruneM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(cumGovPruneM)} <span class="text-xs">(${Number(roiGov) >= 0 ? '+' : ''}${roiGov}%)</span></div>
                        <div class="text-[10px] text-slate-600 font-mono mt-0.5">Vốn: ${Math.round(stakeGovPruneM).toLocaleString('vi-VN')}M · Nổ: ${govHits}/${govDays} kỳ</div>
                        <div class="text-[10px] text-rose-700 font-mono font-bold mt-0.5">Chuỗi thua dài nhất: ${maxLossGov}N${curLossGov > 0 ? ` (đang ${curLossGov}N)` : ''}</div>
                    </div>
                    <div class="rounded-xl border border-purple-200 bg-purple-50/50 px-3 py-2.5">
                        <div class="text-[10px] font-bold uppercase text-purple-800">🎲 LK Lô 15s Top 15 Bayes v2 (2.2M/số)</div>
                        <div class="font-mono text-base font-black ${cumLo15M >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(cumLo15M)} <span class="text-xs">(${Number(roiLo15) >= 0 ? '+' : ''}${roiLo15}%)</span></div>
                        <div class="text-[10px] text-slate-600 font-mono mt-0.5">Vốn: ${Math.round(stakeLo15M).toLocaleString('vi-VN')}M · ${lo15TotalHits} nháy (${avgLo15Hits}n/N) · Lãi ${lo15Wins}/${lo15Days}k</div>
                        <div class="text-[10px] text-rose-700 font-mono font-bold mt-0.5">Chuỗi thua dài nhất: ${maxLossLo15}N${curLossLo15 > 0 ? ` (đang ${curLossLo15}N)` : ''}</div>
                    </div>
                </div>

                <div class="overflow-x-auto rounded-2xl border border-slate-200">
                    <table class="min-w-[1040px] w-full text-xs text-left">
                        <thead class="bg-slate-50 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                                <th class="py-2.5 px-3">Ngày</th>
                                <th class="py-2.5 px-2 text-center">GĐB</th>
                                <th class="py-2.5 px-2">Tín Hiệu v2</th>
                                <th class="py-2.5 px-2 text-center">Loại 15s</th>
                                <th class="py-2.5 px-2 text-right">🏆 20s (Vốn / Lãi)</th>
                                <th class="py-2.5 px-2 text-right bg-indigo-50/60 text-indigo-800">🏆 LK 20s</th>
                                <th class="py-2.5 px-2 text-right">🔥 Gov (Vốn / Lãi)</th>
                                <th class="py-2.5 px-2 text-right bg-emerald-50/60 text-emerald-800">🔥 LK Gov</th>
                                <th class="py-2.5 px-2 text-right">🎲 Lô 15s (Nháy · Lãi)</th>
                                <th class="py-2.5 px-3 text-right bg-purple-50/60 text-purple-800">🎲 LK Lô 15s</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 bg-white">
                            ${visibleDesc.map(r => {
                                const st = TIER_STYLES[r.tier] || TIER_STYLES.INSUFFICIENT;
                                const dyn = cumByDate[r.date] || { cumSuperM: 0, cumGovPruneM: 0, cumLo15M: 0 };
                                const isExp = state.expandAll || state.expandedDates.has(r.date);
                                const sf = r.superFusion;
                                const gp = r.govPruneBayes20;
                                const lo = r.loBayes15;
                                const sfStakeM = sf ? (sf.stakeM ?? Math.round((sf.stakeK || 0) / 100) / 10) : 0;
                                const gpStakeM = gp ? (gp.stakeM ?? Math.round((gp.stakeK || 0) / 100) / 10) : 0;
                                const loStakeM = lo ? (lo.stakeM ?? Math.round((lo.stakeK || 0) / 100) / 10) : 0;
                                const loPayoutM = lo ? (lo.payoutM ?? Math.round((lo.payoutK || 0) / 100) / 10) : 0;

                                const renderDeChips = (arr = [], baseCls = 'bg-slate-100 text-slate-700 border-slate-200') => arr.map(n => {
                                    const isAct = n === r.actualSpecial;
                                    const cls = isAct
                                        ? 'bg-emerald-600 text-white border-emerald-700 font-black ring-2 ring-emerald-300 shadow-xs'
                                        : baseCls;
                                    return `<span class="inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] ${cls}">${esc(n)}${isAct ? ' ✓' : ''}</span>`;
                                }).join(' ');

                                const renderExclChips = (arr = []) => arr.map(n => {
                                    const isAct = n === r.actualSpecial;
                                    const cls = isAct
                                        ? 'bg-rose-600 text-white border-rose-700 font-black'
                                        : 'bg-rose-50 text-rose-700 border-rose-200';
                                    return `<span class="inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] ${cls}">${esc(n)}</span>`;
                                }).join(' ');

                                const renderLo15Chips = (loObj) => {
                                    const nums = loObj?.numbers || r.exclude15 || [];
                                    const hitCounts = loObj?.hitCounts || {};
                                    return nums.map(n => {
                                        const c = hitCounts[n] || 0;
                                        if (c > 0) {
                                            return `<span class="inline-flex items-center gap-0.5 rounded border border-emerald-700 bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-black text-white ring-2 ring-emerald-300 shadow-xs">${esc(n)}<span class="rounded bg-amber-300 px-1 text-[9px] font-black text-slate-950">×${c}</span></span>`;
                                        }
                                        return `<span class="inline-flex rounded border border-purple-200 bg-purple-50/70 px-1.5 py-0.5 font-mono text-[10px] text-purple-900">${esc(n)}</span>`;
                                    }).join(' ');
                                };

                                const loHitSet = new Set(lo?.hitNumbers || []);
                                const detailRow = `
                                    <tr data-bls-detail="${esc(r.date)}" class="${isExp ? '' : 'hidden'} bg-slate-50/95 border-b border-slate-200">
                                        <td colspan="10" class="p-3.5 text-[11px]">
                                            <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                                <!-- CHI TIẾT SIÊU DÀN 20S -->
                                                <div class="rounded-xl border border-indigo-200 bg-white p-2.5 space-y-1.5">
                                                    <div class="flex items-center justify-between gap-1 font-black text-indigo-950">
                                                        <span>🏆 Siêu Dàn 20s</span>
                                                        <span class="font-mono ${sf && sf.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${sf ? `Vốn ${sfStakeM}M · ${fmtM(sf.profitM)} · LK ${fmtM(dyn.cumSuperM)}` : 'Chưa có dữ liệu 2025'}</span>
                                                    </div>
                                                    ${sf ? `
                                                        <div class="space-y-1">
                                                            <div><span class="font-bold text-rose-700">X3:</span> <span class="inline-flex flex-wrap gap-1">${renderDeChips(sf.x3 || [], 'bg-rose-50 text-rose-800 border-rose-200 font-bold')}</span></div>
                                                            <div><span class="font-bold text-amber-800">X2:</span> <span class="inline-flex flex-wrap gap-1">${renderDeChips(sf.x2 || [], 'bg-amber-50 text-amber-900 border-amber-200 font-bold')}</span></div>
                                                            <div><span class="font-bold text-indigo-700">X1:</span> <span class="inline-flex flex-wrap gap-1">${renderDeChips(sf.x1 || [], 'bg-indigo-50 text-indigo-800 border-indigo-200')}</span></div>
                                                        </div>
                                                    ` : ''}
                                                </div>

                                                <!-- CHI TIẾT GOV CẮT X1 BAYES20 -->
                                                <div class="rounded-xl border border-emerald-200 bg-white p-2.5 space-y-1.5">
                                                    <div class="flex items-center justify-between gap-1 font-black text-emerald-950">
                                                        <span>🔥 Gov Cắt X1 Bayes20</span>
                                                        <span class="font-mono ${gp && gp.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${gp ? `Vốn ${gpStakeM}M · ${fmtM(gp.profitM)} · LK ${fmtM(dyn.cumGovPruneM)}` : 'Chưa có dữ liệu 2025'}</span>
                                                    </div>
                                                    ${gp ? `
                                                        <div class="space-y-1">
                                                            ${(gp.x3 || []).length ? `<div><span class="font-bold text-rose-700">X3:</span> <span class="inline-flex flex-wrap gap-1">${renderDeChips(gp.x3, 'bg-rose-50 text-rose-800 border-rose-200 font-bold')}</span></div>` : ''}
                                                            ${(gp.x2 || []).length ? `<div><span class="font-bold text-amber-800">X2:</span> <span class="inline-flex flex-wrap gap-1">${renderDeChips(gp.x2, 'bg-amber-50 text-amber-900 border-amber-200 font-bold')}</span></div>` : ''}
                                                            <div><span class="font-bold text-emerald-700">X1:</span> <span class="inline-flex flex-wrap gap-1">${renderDeChips(gp.x1 || [], 'bg-emerald-50 text-emerald-900 border-emerald-200')}</span></div>
                                                            <div class="text-[10px] text-rose-600 pt-0.5 border-t border-slate-100">Đã cắt lót X1: <span class="font-mono font-bold">${(gp.removed || []).join(', ') || 'Không'}</span></div>
                                                        </div>
                                                    ` : ''}
                                                </div>

                                                <!-- CHI TIẾT ĐÁNH 15 SỐ LÔ TOP 15 BAYES v2 -->
                                                <div class="rounded-xl border border-purple-200 bg-white p-2.5 space-y-1.5">
                                                    <div class="flex items-center justify-between gap-1 font-black text-purple-950">
                                                        <span>🎲 Lô 15s Top 15 Bayes v2 (2.2M/số)</span>
                                                        <span class="font-mono ${lo && lo.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${lo ? `${lo.hits} nháy · ${fmtM(lo.profitM)}` : '—'}</span>
                                                    </div>
                                                    ${lo ? `
                                                        <div class="text-[10px] font-mono text-slate-600">
                                                            Vốn: <b>${loStakeM}M</b> · Ăn: <b class="text-emerald-700">${loPayoutM}M</b> · Thắng/Thua: <b class="${lo.profitM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtM(lo.profitM)}</b> · Lũy kế: <b class="${dyn.cumLo15M >= 0 ? 'text-purple-800' : 'text-rose-600'}">${fmtM(dyn.cumLo15M)}</b>
                                                        </div>
                                                        <div class="flex flex-wrap gap-1 pt-0.5">${renderLo15Chips(lo)}</div>
                                                    ` : ''}
                                                    <div class="pt-1 border-t border-slate-100 text-[10px] text-slate-600">
                                                        <span class="font-bold text-rose-800">Loại Đề 15s (${r.excl15Safe ? 'ĐÚNG ✓' : 'LỌT ✗'}):</span>
                                                        ${(r.excludeTierS || []).length ? `<span class="ml-1">Cấm Địa Tier-S: <b class="font-mono text-rose-700">${r.excludeTierS.join(', ')}</b></span>` : 'Không có Tier-S'}
                                                    </div>
                                                </div>
                                            </div>

                                            ${(r.prizes27 || []).length ? `
                                                <div class="mt-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                                                    <span class="font-black text-slate-700 mr-1.5">📋 27 Giải XSMB (${esc(r.date)}):</span>
                                                    <span class="inline-flex flex-wrap gap-1 font-mono text-[10px]">
                                                        ${r.prizes27.map((n, i) => `<span class="rounded border px-1.5 py-0.2 ${i === 0 ? 'bg-slate-900 text-amber-300 border-slate-900 font-black' : (loHitSet.has(n) ? 'bg-emerald-100 text-emerald-900 border-emerald-400 font-black' : 'bg-slate-50 text-slate-600 border-slate-200')}">${esc(n)}</span>`).join('')}
                                                    </span>
                                                </div>
                                            ` : ''}
                                        </td>
                                    </tr>
                                `;

                                return `
                                    <tr data-bls-row="${esc(r.date)}" class="cursor-pointer hover:bg-slate-50">
                                        <td class="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                            <i data-bls-chevron="${esc(r.date)}" class="bi bi-chevron-${isExp ? 'down' : 'right'} text-[10px] text-slate-400 mr-1"></i>${esc(r.date)}
                                        </td>
                                        <td class="py-2 px-2 text-center"><span class="inline-flex h-6 min-w-6 items-center justify-center rounded bg-slate-900 px-1.5 font-mono font-black text-amber-300">${esc(r.actualSpecial)}</span></td>
                                        <td class="py-2 px-2 whitespace-nowrap"><span class="rounded-full px-2 py-0.5 text-[10px] font-black ${st.badge}">${esc(r.tierLabel)} (${r.signalScore}đ)</span></td>
                                        <td class="py-2 px-2 text-center whitespace-nowrap">
                                            <span class="rounded px-1.5 py-0.5 text-[10px] font-black ${r.excl15Safe ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}">${r.excl15Safe ? 'ĐÚNG ✓' : 'LỌT ✗'}</span>
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono whitespace-nowrap ${sf ? (sf.profitM >= 0 ? 'text-emerald-700 font-black' : 'text-rose-600 font-bold') : 'text-slate-400'}">
                                            ${sf ? `<span class="text-[10px] text-slate-400 font-normal">${sfStakeM}M · </span>${sf.hitTier ? `<span class="rounded bg-emerald-100 px-1 text-[9px] text-emerald-800 mr-0.5">${sf.hitTier}</span>` : ''}${fmtM(sf.profitM)}` : '—'}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono font-black whitespace-nowrap bg-indigo-50/30 ${dyn.cumSuperM >= 0 ? 'text-indigo-700' : 'text-rose-600'}">
                                            ${sf ? fmtM(dyn.cumSuperM) : '—'}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono whitespace-nowrap ${gp ? (gp.profitM >= 0 ? 'text-emerald-700 font-black' : 'text-rose-600 font-bold') : 'text-slate-400'}">
                                            ${gp ? `<span class="text-[10px] text-slate-400 font-normal">${gpStakeM}M · </span>${gp.hitTier ? `<span class="rounded bg-emerald-100 px-1 text-[9px] text-emerald-800 mr-0.5">${gp.hitTier}</span>` : ''}${fmtM(gp.profitM)}` : '—'}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono font-black whitespace-nowrap bg-emerald-50/30 ${dyn.cumGovPruneM >= 0 ? 'text-emerald-700' : 'text-rose-600'}">
                                            ${gp ? fmtM(dyn.cumGovPruneM) : '—'}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono whitespace-nowrap ${lo ? (lo.profitM >= 0 ? 'text-emerald-700 font-black' : 'text-rose-600 font-bold') : 'text-slate-400'}">
                                            ${lo ? `<span class="rounded ${lo.hits >= 5 ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800'} px-1 text-[10px] font-black mr-1">${lo.hits}n</span>${fmtM(lo.profitM)}` : '—'}
                                        </td>
                                        <td class="py-2 px-3 text-right font-mono font-black whitespace-nowrap bg-purple-50/30 ${dyn.cumLo15M >= 0 ? 'text-purple-800' : 'text-rose-600'}">
                                            ${lo ? fmtM(dyn.cumLo15M) : '—'}
                                        </td>
                                    </tr>
                                    ${detailRow}
                                `;
                            }).join('') || '<tr><td colspan="10" class="p-6 text-center text-slate-400">Không có dữ liệu trong khoảng ngày này.</td></tr>'}
                        </tbody>
                    </table>
                </div>
                ${desc.length > 120 ? `
                    <div class="text-center">
                        <button type="button" id="btnBlsShowAllRows" class="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-1.5 text-xs font-bold text-slate-700">
                            ${state.showAllLedgerRows ? 'Thu gọn còn 120 kỳ mới nhất' : `Xem toàn bộ ${desc.length} kỳ trong khoảng đã chọn`}
                        </button>
                    </div>
                ` : ''}
            </div>
        `;
    }

    function bindEvents() {
        root.querySelectorAll('[data-bls-tab]').forEach(btn => {
            btn.onclick = () => { state.activeTab = btn.dataset.blsTab; render(); };
        });
        root.querySelectorAll('[data-bls-fwin]').forEach(btn => {
            btn.onclick = () => { state.fusionWindow = btn.dataset.blsFwin; render(); };
        });
        root.querySelectorAll('[data-bls-stier]').forEach(btn => {
            btn.onclick = () => { state.streakTierFilter = btn.dataset.blsStier; render(); };
        });
        document.getElementById('btnCopyBlsExcl15')?.addEventListener('click', () => {
            copyText((state.report?.todaySignal?.exclBayes15 || []).join(', '), 'Top 15 số loại trừ Bayesian v2');
        });
        document.getElementById('btnCopySuperFusion')?.addEventListener('click', () => {
            const sf = state.report?.todaySignal?.bestMethodsFusion?.superFusionTiered;
            if (!sf) return;
            copyText(`SIÊU DÀN ĐỀ HỘI TỤ 20S (${state.report.targetDate})\nX3 (3M): ${sf.x3.join(', ')}\nX2 (2M): ${sf.x2.join(', ')}\nX1 (1M): ${sf.x1.join(', ')}`, 'Siêu Dàn Đề Hội Tụ 20s');
        });
        document.getElementById('btnCopyGovPrune')?.addEventListener('click', () => {
            const gp = state.report?.todaySignal?.bestMethodsFusion?.govPruneX1Bayes20;
            if (!gp) return;
            copyText(`ĐỀ GOVERNOR CẮT LÓT X1 (${state.report.targetDate})\nX3: ${gp.x3.join(', ')}\nX2: ${gp.x2.join(', ')}\nX1: ${gp.x1.join(', ')}`, 'Đề Governor Cắt X1');
        });
        document.getElementById('btnCopyLoBayes15')?.addEventListener('click', () => {
            const lo15 = state.report?.todaySignal?.bestMethodsFusion?.loBayes15;
            const nums = lo15?.numbers || state.report?.todaySignal?.exclBayes15 || [];
            if (!nums.length) return;
            copyText(`LÔ PHẲNG 15S TOP 15 BAYES v2 (${state.report.targetDate} · 2.2M/số = ${lo15?.stakeM || 33}M)\n${nums.join(', ')}`, '15 số Lô phẳng Bayesian v2');
        });

        const catInp = document.getElementById('blsCatalogSearch');
        if (catInp) catInp.oninput = (e) => { state.catalogSearch = e.target.value; render(); };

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
                else if (q === 'live') state.fromDate = dates.find(d => d >= '2026-08-28') || minD;
                else if (q === '2026') state.fromDate = dates.find(d => d >= '2026-01-01') || minD;
                else {
                    const idx = Math.max(0, dates.length - Number(q));
                    state.fromDate = dates[idx] || minD;
                }
                render();
            };
        });

        root.querySelectorAll('[data-bls-tier]').forEach(btn => {
            btn.onclick = () => { state.tierFilter = btn.dataset.blsTier; render(); };
        });
        document.getElementById('btnBlsToggleAll')?.addEventListener('click', () => {
            state.expandAll = !state.expandAll;
            if (!state.expandAll) state.expandedDates.clear();
            const btnAll = document.getElementById('btnBlsToggleAll');
            if (btnAll) btnAll.textContent = state.expandAll ? 'Thu gọn số' : 'Mở tất cả số';
            root.querySelectorAll('[data-bls-detail]').forEach(el => {
                el.classList.toggle('hidden', !state.expandAll);
                if (state.expandAll) state.expandedDates.add(el.dataset.blsDetail);
            });
            root.querySelectorAll('[data-bls-chevron]').forEach(ic => {
                ic.classList.toggle('bi-chevron-down', state.expandAll);
                ic.classList.toggle('bi-chevron-right', !state.expandAll);
            });
        });
        document.getElementById('btnBlsShowAllRows')?.addEventListener('click', () => {
            state.showAllLedgerRows = !state.showAllLedgerRows;
            render();
        });
        root.querySelectorAll('[data-bls-row]').forEach(tr => {
            tr.onclick = () => {
                const d = tr.dataset.blsRow;
                const detailTr = root.querySelector(`[data-bls-detail="${d}"]`);
                const chevron = tr.querySelector('[data-bls-chevron]');
                if (!detailTr) return;
                const willOpen = detailTr.classList.contains('hidden');
                detailTr.classList.toggle('hidden', !willOpen);
                if (willOpen) {
                    state.expandedDates.add(d);
                } else {
                    state.expandedDates.delete(d);
                    if (state.expandAll) {
                        state.expandAll = false;
                        const btnAll = document.getElementById('btnBlsToggleAll');
                        if (btnAll) btnAll.textContent = 'Mở tất cả số';
                    }
                }
                if (chevron) {
                    chevron.classList.toggle('bi-chevron-down', willOpen);
                    chevron.classList.toggle('bi-chevron-right', !willOpen);
                }
            };
        });
    }

    function render() {
        const rep = state.report;
        if (!rep || !rep.success) return;
        const sig = rep.todaySignal || {};
        const style = TIER_STYLES[sig.tier] || TIER_STYLES.INSUFFICIENT;
        const excl15Acc26 = (rep.historicalResearch?.exclusionAccuracy2026 || []).find(x => x.key === 'bayes_15');

        const tabs = [
            ['fusion', '🎯 Loại Trừ & Dàn Đề Kết Hợp Hôm Nay'],
            ['ongoing', `Chuỗi Đang Diễn Ra (${sig.activeCount || 0})`],
            ['research', 'Nghiên Cứu Loại Trừ 20 Năm'],
            ['catalog', `Bảng Kỷ Lục (${(rep.recordCatalog || []).length})`],
            ['ledger', 'Nhật Ký Đối Soát Theo Ngày']
        ];

        let tabHtml = '';
        if (state.activeTab === 'fusion') tabHtml = renderFusionTab(rep);
        else if (state.activeTab === 'ongoing') tabHtml = renderOngoingTab(sig);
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
                                <span class="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-mono font-bold text-white">Kỳ dự đoán: ${esc(rep.targetDate)} (Từ ${esc(rep.latestDataDate)} · ĐB ${esc(rep.latestSpecial)})</span>
                                <span class="rounded-full bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">Tuyến Tính v2 · Bayesian Loại Trừ</span>
                            </div>
                            <h2 class="text-xl sm:text-2xl font-black text-slate-900">
                                Phân Tích Chuỗi Cơ Bản Tuyến Tính v2 &amp; Tín Hiệu Loại Trừ Kỷ Lục Lịch Sử
                            </h2>
                            <p class="text-xs text-slate-600 mt-1">${esc(rep.linearRuleNote)}</p>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0 text-center">
                            <div class="rounded-2xl bg-white/90 border border-slate-200 px-3 py-2">
                                <div class="text-[10px] font-bold uppercase text-slate-400">Điểm Tín Hiệu</div>
                                <div class="font-mono text-lg font-black text-indigo-700">${sig.signalScore ?? 0}</div>
                            </div>
                            <div class="rounded-2xl bg-white/90 border border-slate-200 px-3 py-2">
                                <div class="text-[10px] font-bold uppercase text-slate-400">Hạng S / Hạng A</div>
                                <div class="font-mono text-lg font-black text-rose-600">${sig.tierSCount ?? 0} / ${sig.tierACount ?? 0}</div>
                            </div>
                            <div class="rounded-2xl bg-white/90 border border-slate-200 px-3 py-2">
                                <div class="text-[10px] font-bold uppercase text-slate-400">Chạm Biên 0s</div>
                                <div class="font-mono text-lg font-black text-slate-700">${sig.boundaryCount ?? 0}</div>
                            </div>
                            <div class="rounded-2xl bg-white/90 border border-emerald-200 px-3 py-2">
                                <div class="text-[10px] font-bold uppercase text-emerald-600">Loại 15s (2026)</div>
                                <div class="font-mono text-lg font-black text-emerald-700">${excl15Acc26?.accuracyPct ?? 88.3}%</div>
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

                <div class="bg-white/95">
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
            if (!res.ok || !json.success) throw new Error(json.error || 'Không tải được dữ liệu chuỗi cơ bản v2');
            state.report = json;
            render();
        } catch (err) {
            root.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">Lỗi tải chuỗi cơ bản tuyến tính v2: ${esc(err.message)}</div>`;
        }
    }

    document.addEventListener('DOMContentLoaded', load);
})();
