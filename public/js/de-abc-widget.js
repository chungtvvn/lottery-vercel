/**
 * UNIVERSAL ĐỀ A / A' / B (≤50s) / C (≥50s) WIDGET & COMMAND CENTER (/de-abc-matrix & all Đề pages)
 * --------------------------------------------------------------------------------------------------
 * Tự động gắn lên mọi phần tử [id="deAbcUniversalMount"] với thuộc tính:
 *   - data-abc-group="ALL" | "SMOOTH_3AXIS" | "AI5_LINEAR_20Y" | "DAY_EDGE_COMB" | "DE_FUSION" |
 *                    "DE_TINH_GON" | "DAILY_ADVISOR" | "DE_PARITY" | "PROB_SCORE" | "DAILY_ADVISOR,DE_PARITY"
 *   - data-abc-mode="full" | "embed"
 *
 * 100% Strict Point-In-Time (T <= D - 1) · Duy nhất tỷ lệ 1 ăn 84 · Tự chọn ngưỡng nghỉ > 75 hoặc ≥ 84 con
 * Tự động bù vốn x_t = (L_lỗ + π) / (84 − K_t) sau ngày thua trong Nhật Ký Đối Soát & Dự Đoán Hôm Nay.
 */
(function () {
    'use strict';

    const PAYOUT_84 = 84;
    const VARIANT_DEFS = [
        { code: 'A',     suffix: '',      short: 'A · Gốc',   tip: 'Đánh trực tiếp dàn gốc A' },
        { code: 'A_INV', suffix: '_ainv', short: "A' · Đảo",  tip: 'Đổi toàn bộ số loại trừ của A thành số đánh' },
        { code: 'B',     suffix: '_b',    short: 'B · ≤50s',  tip: 'Chỉ đảo ngày A có ≥50 số sang loại (thành ≤50s đánh), <50 giữ nguyên' },
        { code: 'C',     suffix: '_c',    short: 'C · ≥50s',  tip: 'Ngược lại hoàn toàn của B (luôn ≥50s đánh)' }
    ];

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function fmtIsoVi(iso) {
        if (!iso || String(iso).length < 10) return '--/--/----';
        const [y, m, d] = String(iso).slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }

    function fmtM(m, signed = false) {
        const v = Number(m) || 0;
        if (!Number.isFinite(v)) return '—';
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
        if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} Tỷ`;
        if (abs < 10 && abs > 0) return `${sign}${abs.toFixed(2)}M`;
        return `${sign}${abs.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}M`;
    }

    function fmtPct(v, signed = false, dec = 1) {
        if (v === null || v === undefined || !Number.isFinite(Number(v))) return '—';
        const n = Number(v);
        return `${signed && n > 0 ? '+' : ''}${n.toFixed(dec)}%`;
    }

    function fmtMultX(x) {
        const n = Number(x);
        if (!Number.isFinite(n)) return '∞×';
        if (n >= 100) return `${n.toFixed(0)}×`;
        if (n >= 10) return `${n.toFixed(1)}×`;
        return `${n.toFixed(2)}×`;
    }

    function ensureStyles() {
        if (document.getElementById('deAbcWidgetCss')) return;
        const st = document.createElement('style');
        st.id = 'deAbcWidgetCss';
        st.textContent = `
            .dabc-card { background:#ffffff; color:#0f172a; border:1px solid #cbd5e1; border-radius:1rem; box-shadow:0 4px 16px rgba(15,23,42,.06); }
            .dabc-table { width:100%; border-collapse:collapse; background:#ffffff; color:#0f172a; }
            .dabc-table thead th { background:#f1f5f9; color:#334155; border-bottom:1px solid #cbd5e1; font-weight:800; }
            .dabc-table tbody td { border-bottom:1px solid #e2e8f0; color:#0f172a; }
            .dabc-table tbody tr:hover { background:#f8fafc; }
            .dabc-pill { border:1px solid #cbd5e1; background:#ffffff; color:#1e293b; border-radius:.55rem; padding:.3rem .65rem; font-size:11px; font-weight:800; cursor:pointer; transition:all .15s; }
            .dabc-pill:hover { background:#f1f5f9; }
            .dabc-pill.is-active { background:#3730a3; color:#ffffff; border-color:#312e81; }
            .dabc-badge-A { background:#e2e8f0; color:#0f172a; border:1px solid #cbd5e1; }
            .dabc-badge-A_INV { background:#ede9fe; color:#4c1d95; border:1px solid #c4b5fd; }
            .dabc-badge-B { background:#d1fae5; color:#065f46; border:1px solid #6ee7b7; }
            .dabc-badge-C { background:#e0f2fe; color:#075985; border:1px solid #7dd3fc; }
        `;
        document.head.appendChild(st);
    }

    function copyText(text, toastEl, msg) {
        const done = () => {
            if (!toastEl) return;
            toastEl.textContent = msg;
            toastEl.style.opacity = '1';
            setTimeout(() => { toastEl.style.opacity = '0'; }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(done);
        } else done();
    }

    function mountWidget(root) {
        ensureStyles();
        const rawAttr = String(root.getAttribute('data-abc-group') || 'ALL').toUpperCase();
        const isFullPage = root.getAttribute('data-abc-mode') === 'full' || rawAttr === 'ALL';
        const reqGroups = rawAttr === 'ALL' ? ['ALL'] : rawAttr.split(',').map(s => s.trim()).filter(Boolean);

        const state = {
            data: null,
            ledgersByBase: {},
            loadingLedgerGroup: null,
            capKey: '75',
            activeGroupFilter: reqGroups.length === 1 && reqGroups[0] !== 'ALL' ? reqGroups[0] : 'ALL',
            variantFilter: 'ALL',     // 'ALL' | 'A' | 'A_INV' | 'B' | 'C'
            sortBy: 'DEFAULT',        // 'DEFAULT' | 'ROI_DESC' | 'Z_DESC' | 'PROFIT_ONLY'
            searchQuery: '',
            activeModeId: '',
            stakingPolicy: 'AUTO_REC', // 'AUTO_REC' | 'FLAT'
            recTargetM: 0,
            recMaxSteps: 5,
            showLedger: false,
            showAllTableRows: false,
            showAllLedgerRows: false
        };

        try {
            const saved = window.localStorage && window.localStorage.getItem('htcCapKey');
            if (saved === '75' || saved === '83') state.capKey = saved;
        } catch (e) { /* ignore */ }

        const getCapMax = () => (state.capKey === '83' ? 83 : 75);
        const capSkipTxt = () => (state.capKey === '83' ? '≥ 84' : '> 75');
        const capShort = () => (state.capKey === '83' ? '≥84s' : '>75s');

        function getModeById(id) {
            return (state.data?.modes || []).find(m => m.id === id) || null;
        }

        function getModeStats(mode) {
            return mode?.byCap?.[state.capKey] || mode?.stats || {};
        }

        function getModeTodayCap(mode) {
            return mode?.today?.byCap?.[state.capKey] || { played: mode?.today?.played, skipReason: mode?.today?.skipReason };
        }

        function simulateLedgerForMode(mode) {
            if (!mode) return null;
            const rawLed = state.ledgersByBase[mode.baseId] || [];
            const asc = [...rawLed].reverse();
            const maxCap = getCapMax();
            const isAuto = state.stakingPolicy === 'AUTO_REC';
            const piGoal = Math.max(0, Number(state.recTargetM) || 0);
            const maxSteps = Math.max(0, Math.round(Number(state.recMaxSteps) || 0));

            let played = 0, wins = 0, losses = 0, skippedCap = 0, skippedGate = 0;
            let stakeSum = 0, paySum = 0, cum = 0, peak = 0, maxDD = 0;
            let recCumLoss = 0, recStep = 0, maxAppliedX = 1.0;
            const rowsDesc = [];

            for (const r of asc) {
                const kA = r.k;
                let flip = false;
                if (mode.variant === 'A_INV') flip = true;
                else if (mode.variant === 'B') flip = kA >= 50;
                else if (mode.variant === 'C') flip = kA < 50;

                const k = flip ? (100 - kA) : kA;
                const w = flip ? !r.w : !!r.w;
                let skipReason = null;
                if (k <= 0 || k >= 100) skipReason = 'ZERO_BET';
                else if (k > maxCap) skipReason = 'OVER_CAP';
                else if (r.g) skipReason = 'FILTER_GATE';
                const isPlayed = skipReason === null;

                const prevLoss = recCumLoss, stepBefore = recStep;
                let effX = 1.0, stake = 0, pay = 0, profit = 0, hitStop = false;

                if (isPlayed) {
                    played++;
                    const margin1x = PAYOUT_84 - k;
                    if (isAuto && recCumLoss > 0 && margin1x > 0) {
                        effX = Math.max(1.0, (recCumLoss + piGoal) / margin1x);
                    }
                    if (effX > maxAppliedX) maxAppliedX = effX;
                    stake = k * effX;
                    pay = w ? PAYOUT_84 * effX : 0;
                    profit = pay - stake;
                    stakeSum += stake; paySum += pay;
                    cum += profit;
                    if (cum > peak) peak = cum;
                    else if (peak - cum > maxDD) maxDD = peak - cum;

                    if (w) {
                        wins++; recCumLoss = 0; recStep = 0;
                    } else {
                        losses++;
                        recCumLoss += stake;
                        recStep++;
                        if (isAuto && maxSteps > 0 && recStep >= maxSteps) {
                            hitStop = true; recCumLoss = 0; recStep = 0;
                        }
                    }
                } else {
                    if (skipReason === 'OVER_CAP') skippedCap++;
                    else skippedGate++;
                }

                rowsDesc.push({
                    d: r.d, sp: r.sp, k, e: 100 - k, w, flip, played: isPlayed, skipReason,
                    prevLoss, stepBefore, x: effX, stake, pay, profit, cum, hitStop
                });
            }
            rowsDesc.reverse();

            // Live Today Plan
            const tCap = getModeTodayCap(mode);
            const kT = mode.today?.betCount || 0;
            let todayX = 1.0, todayStake = 0, todayGross = 0, todayNetAfterLoss = 0;
            if (tCap.played && kT > 0 && kT <= maxCap) {
                const m1x = PAYOUT_84 - kT;
                if (isAuto && recCumLoss > 0 && m1x > 0) {
                    todayX = Math.max(1.0, (recCumLoss + piGoal) / m1x);
                }
                todayStake = kT * todayX;
                todayGross = PAYOUT_84 * todayX;
                todayNetAfterLoss = todayGross - todayStake - recCumLoss;
            }

            return {
                hasLedger: rawLed.length > 0,
                rows: rowsDesc,
                summary: {
                    total: rowsDesc.length, played, wins, losses, skippedCap, skippedGate,
                    stakeSum, prof: paySum - stakeSum,
                    roi: stakeSum > 0 ? ((paySum - stakeSum) / stakeSum) * 100 : 0,
                    maxDD, maxAppliedX, recCumLoss, recStep
                },
                todayPlan: {
                    played: tCap.played, skipReason: tCap.skipReason, k: kT,
                    x: todayX, unitM: todayX, stakeM: todayStake, grossM: todayGross,
                    prevLossM: recCumLoss, step: recStep, netAfterLossM: todayNetAfterLoss
                }
            };
        }

        async function ensureLedgerForGroup(groupId) {
            if (!groupId || groupId === 'ALL') return;
            const anyBase = (state.data?.bases || []).find(b => b.group === groupId);
            if (!anyBase || state.ledgersByBase[anyBase.baseId]) return;
            state.loadingLedgerGroup = groupId;
            render(true);
            try {
                const resp = await fetch(`/api/de-abc-matrix?group=${encodeURIComponent(groupId)}&includeLedger=1`);
                const json = await resp.json();
                if (json && json.success && json.ledgers) {
                    Object.assign(state.ledgersByBase, json.ledgers);
                }
            } catch (e) { /* ignore */ }
            state.loadingLedgerGroup = null;
            render(true);
        }

        function renderStreakBadge(st) {
            if (!st || !st.currentType) return '<span class="text-slate-400">—</span>';
            const isW = st.currentType === 'W';
            return `<span class="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${isW ? 'bg-emerald-100 text-emerald-900 border border-emerald-400' : 'bg-rose-100 text-rose-900 border border-rose-400'}">${isW ? '▲W' : '▼L'}${st.currentLen}</span>`;
        }

        function getFilteredModes() {
            let list = (state.data?.modes || []).slice();
            if (state.activeGroupFilter !== 'ALL') {
                list = list.filter(m => m.group === state.activeGroupFilter);
            }
            if (state.variantFilter !== 'ALL') {
                list = list.filter(m => m.variant === state.variantFilter);
            }
            if (state.searchQuery.trim()) {
                const q = state.searchQuery.trim().toLowerCase();
                list = list.filter(m =>
                    m.baseName.toLowerCase().includes(q) ||
                    m.shortBase.toLowerCase().includes(q) ||
                    m.id.toLowerCase().includes(q)
                );
            }
            if (state.sortBy === 'PROFIT_ONLY') {
                list = list.filter(m => {
                    const s = getModeStats(m);
                    return (s.playedDays || 0) > 0 && (s.roi84 || 0) > 0;
                }).sort((a, b) => (getModeStats(b).roi84 || -999) - (getModeStats(a).roi84 || -999));
            } else if (state.sortBy === 'ROI_DESC') {
                list.sort((a, b) => {
                    const sa = getModeStats(a), sb = getModeStats(b);
                    const ra = (sa.playedDays || 0) > 0 ? sa.roi84 : -999;
                    const rb = (sb.playedDays || 0) > 0 ? sb.roi84 : -999;
                    return rb - ra;
                });
            } else if (state.sortBy === 'Z_DESC') {
                list.sort((a, b) => {
                    const sa = getModeStats(a), sb = getModeStats(b);
                    const za = (sa.playedDays || 0) > 0 ? sa.zScore : (sa.raw?.zScore ?? -99);
                    const zb = (sb.playedDays || 0) > 0 ? sb.zScore : (sb.raw?.zScore ?? -99);
                    return zb - za;
                });
            }
            return list;
        }

        function renderActiveDetail(d, activeMode) {
            if (!activeMode) return '';
            const baseModes = VARIANT_DEFS.map(v => getModeById(activeMode.baseId + v.suffix)).filter(Boolean);
            const sim = simulateLedgerForMode(activeMode);
            const st = getModeStats(activeMode);
            const streaks = st.streaks || {};
            const tCap = getModeTodayCap(activeMode);
            const tp = sim?.todayPlan;
            const isAuto = state.stakingPolicy === 'AUTO_REC';
            const betNums = activeMode.today?.betNumbers || [];
            const exclNums = activeMode.today?.excludedNumbers || [];

            return `
                <div class="p-4 sm:p-5 bg-indigo-50/50 border-y border-indigo-200 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <div class="flex flex-wrap items-center gap-1.5 mb-1">
                                <span class="rounded px-2 py-0.5 text-[10px] font-black dabc-badge-${activeMode.variant}">${esc(activeMode.variantBadge)}</span>
                                <span class="rounded bg-slate-800 text-white px-2 py-0.5 text-[10px] font-mono font-bold">${esc(activeMode.horizon)}</span>
                                ${activeMode.isFlippedToday ? '<span class="rounded bg-violet-700 text-white px-2 py-0.5 text-[10px] font-black">🔄 ĐÃ ĐẢO LOẠI ↔ ĐÁNH</span>' : ''}
                            </div>
                            <h3 class="text-base sm:text-lg font-black text-slate-900">${esc(activeMode.baseName)} — <span class="text-indigo-700">${esc(activeMode.variantShort)}</span></h3>
                            ${activeMode.note ? `<p class="text-xs text-slate-700 mt-0.5">${esc(activeMode.note)}</p>` : ''}
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button type="button" data-dabc-copy="bet" class="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-black cursor-pointer">
                                <i class="bi bi-clipboard-check-fill mr-1"></i>Copy Đánh (${betNums.length}s)
                            </button>
                            <button type="button" data-dabc-copy="excl" class="dabc-pill">
                                <i class="bi bi-clipboard-x mr-1"></i>Copy Loại (${exclNums.length}s)
                            </button>
                            <button type="button" data-dabc-toggle-ledger="1" class="dabc-pill ${state.showLedger ? 'is-active' : ''}">
                                <i class="bi bi-journal-check mr-1"></i>${state.showLedger ? 'Ẩn Nhật Ký Đối Soát' : 'Mở Nhật Ký & Bù Vốn x_t'}
                            </button>
                        </div>
                    </div>

                    <!-- 4-VARIANT LIVE TODAY STRIP -->
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        ${baseModes.map(vm => {
                            const vs = getModeStats(vm);
                            const vCap = getModeTodayCap(vm);
                            const vSim = simulateLedgerForMode(vm);
                            const isSel = vm.id === activeMode.id;
                            const hasP = (vs.playedDays || 0) > 0;
                            return `
                                <div data-dabc-mode="${esc(vm.id)}" class="cursor-pointer rounded-xl border-2 bg-white p-3 transition ${isSel ? 'border-indigo-600 shadow-sm' : 'border-slate-300 hover:border-indigo-400'}">
                                    <div class="flex items-center justify-between gap-1 mb-1">
                                        <span class="rounded px-1.5 py-0.5 text-[10px] font-black dabc-badge-${vm.variant}">${isSel ? '▶ ' : ''}${esc(vm.variantBadge)}</span>
                                        <span class="font-mono text-[10px] font-black ${vCap.played ? 'text-emerald-700' : 'text-amber-800'}">${vCap.played ? `${vm.today.betCount}s đánh` : `NGHỈ (${vm.today.betCount}s)`}</span>
                                    </div>
                                    <div class="font-mono text-[11px] text-slate-800 space-y-0.5 mt-1.5">
                                        <div>
                                            ${hasP
                                                ? `ROI 1:84: <b class="${vs.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(vs.roi84, true)}</b> · z=<b>${vs.zScore >= 0 ? '+' : ''}${vs.zScore}</b>`
                                                : `Gốc ${vs.raw?.avgK || 0}s: ${vs.raw?.winRate || 0}% (z=${vs.raw?.zScore >= 0 ? '+' : ''}${vs.raw?.zScore || 0})`}
                                        </div>
                                        <div class="text-[10px] text-slate-600">
                                            ${hasP
                                                ? `<b class="text-emerald-700">${vs.wins}W</b>/<b class="text-rose-700">${vs.losses}L</b>/${vs.playedDays}k · Max ${vs.streaks?.maxWinStreak || 0}W/${vs.streaks?.maxLossStreak || 0}L`
                                                : `Bị cắt bởi ngưỡng ${capShort()}`}
                                        </div>
                                        ${vSim?.hasLedger ? `
                                            <div class="text-[10px] pt-1 border-t border-slate-100">
                                                Hôm nay (${isAuto ? 'x_t' : '1×'}): <b class="text-indigo-800">${vCap.played ? `${fmtMultX(vSim.todayPlan.x)} · ${fmtM(vSim.todayPlan.stakeM)}` : 'Nghỉ'}</b>
                                            </div>
                                        ` : ''}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>

                    <!-- TODAY BET & EXCLUDED NUMBERS -->
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <div class="rounded-xl border border-emerald-300 bg-white p-3 space-y-2">
                            <div class="flex items-center justify-between gap-2 text-xs">
                                <span class="font-black text-emerald-900">
                                    <i class="bi bi-check-circle-fill text-emerald-600 mr-1"></i>Dàn Đánh Kỳ ${fmtIsoVi(d.targetDate)} (${betNums.length} số${tCap.played ? '' : ` · ⏸️ NGHỈ ${tCap.skipReason === 'OVER_CAP' ? capShort() : 'lọc'}`})
                                </span>
                                ${tCap.played && tp ? `<span class="font-mono text-[10px] font-black text-indigo-800">${fmtMultX(tp.x)} · ${fmtM(tp.stakeM)}</span>` : ''}
                            </div>
                            <div class="flex flex-wrap gap-1">
                                ${betNums.length ? betNums.map(n => `<span class="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-black text-emerald-950">${esc(n)}</span>`).join('') : '<span class="text-xs text-slate-500 italic">Trống</span>'}
                            </div>
                        </div>
                        <div class="rounded-xl border border-rose-300 bg-white p-3 space-y-2">
                            <div class="flex items-center justify-between gap-2 text-xs">
                                <span class="font-black text-rose-900"><i class="bi bi-x-octagon-fill text-rose-600 mr-1"></i>Dàn Loại Trừ (${exclNums.length} số)</span>
                                <span class="font-mono text-[10px] text-slate-600">Chuỗi: ${renderStreakBadge(streaks)} · ≥2N: <b class="text-emerald-700">${streaks.runsGte2W || 0}W</b>/<b class="text-rose-700">${streaks.runsGte2L || 0}L</b></span>
                            </div>
                            <div class="flex flex-wrap gap-1 max-h-28 overflow-y-auto custom-scrollbar">
                                ${exclNums.length ? exclNums.map(n => `<span class="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-800">${esc(n)}</span>`).join('') : '<span class="text-xs text-slate-500 italic">Không loại số nào</span>'}
                            </div>
                        </div>
                    </div>

                    ${state.showLedger ? renderActiveLedger(d, activeMode, sim) : ''}
                </div>
            `;
        }

        function renderActiveLedger(d, activeMode, sim) {
            if (state.loadingLedgerGroup === activeMode.group) {
                return '<div class="rounded-xl border border-indigo-200 bg-white p-4 text-center text-xs font-bold text-indigo-800">Đang tải Nhật Ký Đối Soát cho nhóm này...</div>';
            }
            if (!sim || !sim.hasLedger) {
                return '<div class="rounded-xl border border-slate-300 bg-white p-4 text-center text-xs text-slate-600">Chưa có dữ liệu nhật ký chi tiết cho dạng này.</div>';
            }
            const isAuto = state.stakingPolicy === 'AUTO_REC';
            const sum = sim.summary, tp = sim.todayPlan;
            const visible = state.showAllLedgerRows ? sim.rows : sim.rows.slice(0, 35);

            return `
                <div class="rounded-2xl border-2 border-slate-300 bg-white overflow-hidden">
                    <div class="p-3.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                            <b class="text-slate-900">Nhật Ký Đối Soát (${sum.total} kỳ gần nhất) — ${esc(activeMode.shortBase)} [${esc(activeMode.variantBadge)}]</b>
                            <div class="text-[11px] font-mono text-slate-700 mt-0.5">
                                <b class="text-emerald-700">${sum.wins}W</b>/<b class="text-rose-700">${sum.losses}L</b>/${sum.played}k ·
                                Lũy kế (${isAuto ? 'Tự động x_t' : 'Đều 1×'}): <b class="${sum.prof >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(sum.prof, true)} (${fmtPct(sum.roi, true)})</b> ·
                                MaxDD: <b>-${fmtM(sum.maxDD)}</b> · Max gấp: <b class="text-indigo-800">${fmtMultX(sum.maxAppliedX)}</b>
                            </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" data-dabc-policy="${isAuto ? 'FLAT' : 'AUTO_REC'}" class="rounded-lg border px-2.5 py-1 text-[11px] font-black cursor-pointer ${isAuto ? 'bg-indigo-700 text-white border-indigo-800' : 'bg-white text-slate-800 border-slate-400'}">
                                ${isAuto ? '🔄 Tự động bù x_t: BẬT' : '📏 Đều tay 1× (Bật bù x_t)'}
                            </button>
                            ${[4, 5, 6, 0].map(stN => `
                                <button type="button" data-dabc-steps="${stN}" class="dabc-pill ${state.recMaxSteps === stN ? 'is-active' : ''}">${stN === 0 ? 'Không trần' : `Trần ${stN}b`}</button>
                            `).join('')}
                        </div>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="dabc-table text-xs">
                            <thead>
                                <tr>
                                    <th class="py-2 pl-3 pr-2 text-left">Ngày</th>
                                    <th class="py-2 px-2 text-center">ĐB</th>
                                    <th class="py-2 px-2 text-center">Loại / Đánh</th>
                                    <th class="py-2 px-2 text-center">Kết quả</th>
                                    <th class="py-2 px-2 text-center">Tỷ lệ x_t</th>
                                    <th class="py-2 px-2 text-right">Vốn</th>
                                    <th class="py-2 px-2 text-right">Lãi/Lỗ (1:84)</th>
                                    <th class="py-2 pl-2 pr-3 text-right">Lũy kế</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr class="bg-amber-50 font-semibold">
                                    <td class="py-2 pl-3 pr-2 font-mono font-black text-amber-950 whitespace-nowrap">${fmtIsoVi(d.targetDate)} <span class="rounded bg-amber-600 text-white px-1 text-[9px]">HÔM NAY</span></td>
                                    <td class="py-2 px-2 text-center font-mono"><span class="rounded bg-amber-200 px-1.5 py-0.5 font-black text-amber-950">??</span></td>
                                    <td class="py-2 px-2 text-center font-mono">${100 - tp.k}s / <b>${tp.k}s</b></td>
                                    <td class="py-2 px-2 text-center">${tp.played ? '<span class="rounded bg-amber-100 border border-amber-500 px-1.5 py-0.5 text-[10px] font-black text-amber-950">⏳ CHỜ KQ</span>' : `<span class="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">⏸️ NGHỈ (${tp.k}s)</span>`}</td>
                                    <td class="py-2 px-2 text-center font-mono font-black text-indigo-800">${tp.played ? fmtMultX(tp.x) : '—'}</td>
                                    <td class="py-2 px-2 text-right font-mono font-black text-sky-900">${tp.played ? fmtM(tp.stakeM) : '—'}</td>
                                    <td class="py-2 px-2 text-right font-mono text-[11px] text-emerald-800">${tp.played ? `Trúng ${fmtM(tp.grossM - tp.stakeM, true)}` : '—'}</td>
                                    <td class="py-2 pl-2 pr-3 text-right font-mono text-[11px] ${tp.prevLossM > 0 ? 'text-rose-700' : 'text-emerald-700'}">${tp.prevLossM > 0 ? `Chờ bù -${fmtM(tp.prevLossM)}` : fmtM(sum.prof, true)}</td>
                                </tr>
                                ${visible.map(r => `
                                    <tr>
                                        <td class="py-1.5 pl-3 pr-2 font-mono font-bold text-slate-900 whitespace-nowrap">${fmtIsoVi(r.d)}</td>
                                        <td class="py-1.5 px-2 text-center font-mono"><span class="rounded bg-slate-900 text-amber-300 px-1.5 py-0.5 font-black">${esc(r.sp)}</span></td>
                                        <td class="py-1.5 px-2 text-center font-mono">${r.e}s / <b>${r.k}s</b>${r.flip ? ' <span class="text-[9px] font-black text-violet-700">ĐẢO</span>' : ''}</td>
                                        <td class="py-1.5 px-2 text-center whitespace-nowrap">
                                            ${!r.played
                                                ? `<span class="rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 text-[10px] font-bold">NGHỈ (${r.skipReason === 'OVER_CAP' ? capShort() : 'lọc'})</span>`
                                                : (r.w ? '<span class="rounded bg-emerald-100 text-emerald-900 border border-emerald-400 px-1.5 py-0.5 text-[10px] font-black">✓ TRÚNG</span>' : '<span class="rounded bg-rose-100 text-rose-900 border border-rose-300 px-1.5 py-0.5 text-[10px] font-black">✕ TRƯỢT</span>')}
                                        </td>
                                        <td class="py-1.5 px-2 text-center font-mono">${r.played ? `<b class="${r.x > 1.05 ? 'text-indigo-800' : 'text-slate-700'}">${fmtMultX(r.x)}</b>${r.hitStop ? ' ✂️' : ''}` : '—'}</td>
                                        <td class="py-1.5 px-2 text-right font-mono">${r.played ? fmtM(r.stake) : '—'}</td>
                                        <td class="py-1.5 px-2 text-right font-mono font-black ${!r.played ? 'text-slate-400' : (r.profit >= 0 ? 'text-emerald-700' : 'text-rose-700')}">${r.played ? fmtM(r.profit, true) : '—'}</td>
                                        <td class="py-1.5 pl-2 pr-3 text-right font-mono font-bold ${r.cum >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(r.cum, true)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    ${sim.rows.length > 35 ? `
                        <div class="p-2.5 text-center bg-slate-50 border-t border-slate-200">
                            <button type="button" data-dabc-all-led="1" class="dabc-pill">${state.showAllLedgerRows ? 'Thu gọn 35 kỳ' : `Xem đủ ${sim.rows.length} kỳ`}</button>
                        </div>
                    ` : ''}
                </div>
            `;
        }

        function render(preserveScroll = false) {
            if (!state.data) return;
            const d = state.data;
            const savedY = preserveScroll ? window.scrollY : null;
            const filtered = getFilteredModes();
            if (!state.activeModeId || !getModeById(state.activeModeId)) {
                state.activeModeId = filtered[0]?.id || d.modes?.[0]?.id || '';
            }
            const activeMode = getModeById(state.activeModeId);
            const showGroupTabs = reqGroups[0] === 'ALL' || reqGroups.length > 1;
            const visibleGroups = reqGroups[0] === 'ALL'
                ? d.groups
                : d.groups.filter(g => reqGroups.includes(g.id));

            const maxRows = state.showAllTableRows ? filtered.length : (isFullPage ? 60 : 32);
            const displayRows = filtered.slice(0, maxRows);
            const profitableCount = (d.modes || []).filter(m => {
                const s = getModeStats(m);
                return (state.activeGroupFilter === 'ALL' || m.group === state.activeGroupFilter) && (s.playedDays || 0) > 0 && (s.roi84 || 0) > 0;
            }).length;

            root.innerHTML = `
                <section class="dabc-card overflow-hidden">
                    <div class="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white">
                        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div>
                                <div class="flex flex-wrap items-center gap-2 mb-1.5">
                                    <span class="rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-200">
                                        <i class="bi bi-shuffle mr-1"></i>PHƯƠNG ÁN A · A' (ĐẢO) · B (≤50s) · C (≥50s) · DUY NHẤT 1 ĂN 84
                                    </span>
                                    <span class="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-black text-emerald-200">
                                        ${d.baseCount} Dạng Đề × 4 PA = ${d.modeCount} Chế Độ · ${profitableCount} PA Đang Dương Lãi
                                    </span>
                                </div>
                                <h2 class="text-lg sm:text-xl font-black tracking-tight text-white">
                                    ${isFullPage
                                        ? `Ma Trận Đề A / A' / B / C Toàn Hệ Thống — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>`
                                        : `So Sánh &amp; Theo Dõi Đầy Đủ A / A' / B (≤50s) / C (≥50s) — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>`}
                                </h2>
                                <p class="text-xs text-slate-300 mt-1">
                                    <b class="text-white">A</b>: Gốc · <b class="text-violet-300">A'</b>: Đảo loại ↔ đánh · <b class="text-emerald-300">B (≤50s)</b>: chỉ đảo ngày A ≥50s, &lt;50s giữ nguyên · <b class="text-sky-300">C (≥50s)</b>: ngược lại của B · Bỏ qua ngày đánh <b class="text-amber-300">${capSkipTxt()} con</b>.
                                </p>
                            </div>
                            <div class="flex flex-wrap items-center gap-2 shrink-0">
                                ${isFullPage
                                    ? `<a href="/head-tail-chains" class="rounded-xl border border-sky-400/60 bg-sky-500/20 hover:bg-sky-500/30 px-3 py-1.5 text-xs font-black text-sky-100">+ 56 Chế Độ Chuỗi Đầu–Đít →</a>`
                                    : `<a href="/de-abc-matrix" class="rounded-xl border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1.5 text-xs font-black text-amber-100">Mở Toàn Bộ 324 Chế Độ Hệ Thống →</a>`}
                                <span id="dabcToast" class="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white transition-opacity" style="opacity:0"></span>
                            </div>
                        </div>
                    </div>

                    <!-- CONTROLS BAR -->
                    <div class="p-3.5 sm:p-4 bg-slate-50 border-b border-slate-200 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="inline-flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-black">
                                <span class="text-amber-950"><i class="bi bi-sign-stop-fill text-amber-700 mr-1"></i>Ngưỡng nghỉ:</span>
                                ${[['75', 'Nghỉ > 75 con'], ['83', 'Nghỉ ≥ 84 con']].map(([k, lbl]) => `
                                    <button type="button" data-dabc-cap="${k}" class="rounded-lg border px-2.5 py-1 cursor-pointer ${state.capKey === k ? 'bg-amber-600 text-white border-amber-700' : 'bg-white text-slate-800 border-slate-300'}">${lbl}</button>
                                `).join('')}
                            </div>

                            <div class="flex flex-wrap items-center gap-1.5">
                                ${[['ALL', 'Tất cả PA'], ['A', 'Chỉ A'], ['A_INV', "Chỉ A'"], ['B', 'Chỉ B (≤50s)'], ['C', 'Chỉ C (≥50s)']].map(([vk, vlbl]) => `
                                    <button type="button" data-dabc-vfilter="${vk}" class="dabc-pill ${state.variantFilter === vk ? 'is-active' : ''}">${vlbl}</button>
                                `).join('')}
                            </div>

                            <div class="flex flex-wrap items-center gap-1.5">
                                ${[['DEFAULT', 'Theo dạng'], ['ROI_DESC', 'ROI cao ↓'], ['Z_DESC', 'z-score ↓'], ['PROFIT_ONLY', `Chỉ lãi (${profitableCount})`]].map(([sk, slbl]) => `
                                    <button type="button" data-dabc-sort="${sk}" class="dabc-pill ${state.sortBy === sk ? 'is-active' : ''}">${slbl}</button>
                                `).join('')}
                                <input type="text" id="dabcSearchInp" value="${esc(state.searchQuery)}" placeholder="Tìm tên dạng..." class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 w-36">
                            </div>
                        </div>

                        ${showGroupTabs ? `
                            <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200">
                                <button type="button" data-dabc-group-tab="ALL" class="dabc-pill ${state.activeGroupFilter === 'ALL' ? 'is-active' : ''}">📋 Tất cả (${d.modeCount})</button>
                                ${visibleGroups.map(g => {
                                    const cnt = (d.modes || []).filter(m => m.group === g.id).length;
                                    return `<button type="button" data-dabc-group-tab="${esc(g.id)}" class="dabc-pill ${state.activeGroupFilter === g.id ? 'is-active' : ''}">${esc(g.label)} (${cnt})</button>`;
                                }).join('')}
                            </div>
                        ` : ''}
                    </div>

                    <!-- ACTIVE BASE DETAIL + 4-VARIANT LIVE TODAY CARDS + LEDGER -->
                    ${renderActiveDetail(d, activeMode)}

                    <!-- COMPARISON TABLE -->
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="dabc-table text-xs">
                            <thead>
                                <tr>
                                    <th class="py-2.5 pl-4 pr-2 text-left">Dạng Đề &amp; Phương Án</th>
                                    <th class="py-2.5 px-2 text-center">Khung</th>
                                    <th class="py-2.5 px-2 text-center">Thắng / Thua / Kỳ Chơi</th>
                                    <th class="py-2.5 px-2 text-center">Đúng vs NN (z)</th>
                                    <th class="py-2.5 px-2 text-right">Lãi / ROI (1:84)</th>
                                    <th class="py-2.5 px-2 text-center">Độ Đều (Năm · Quý · Tháng)</th>
                                    <th class="py-2.5 px-2 text-center">Chuỗi (Đang · Max W/L)</th>
                                    <th class="py-2.5 px-2 text-center">Hệ số bù x</th>
                                    <th class="py-2.5 pl-2 pr-4 text-right">Hôm nay (${fmtIsoVi(d.targetDate).slice(0, 5)})</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${displayRows.length ? displayRows.map((row, idx) => {
                                    const s = getModeStats(row);
                                    const st = s.streaks || {};
                                    const raw = s.raw || {};
                                    const tCap = getModeTodayCap(row);
                                    const hasP = (s.playedDays || 0) > 0;
                                    const kAvg = Math.max(1, Math.min(83, Math.round(Number(s.avgK) || 40)));
                                    const xBe = hasP ? (kAvg / (PAYOUT_84 - kAvg)) : Infinity;
                                    const isSel = row.id === state.activeModeId;
                                    const isGroupSep = state.sortBy === 'DEFAULT' && state.variantFilter === 'ALL' && idx > 0 && displayRows[idx - 1].baseId !== row.baseId;
                                    return `
                                        <tr data-dabc-mode="${esc(row.id)}" class="cursor-pointer transition ${isGroupSep ? 'border-t-2 border-slate-400' : ''} ${isSel ? 'ring-2 ring-inset ring-indigo-600 bg-indigo-50/40 font-semibold' : ''}">
                                            <td class="py-2 pl-4 pr-2 whitespace-nowrap">
                                                <div class="flex items-center gap-1.5">
                                                    <span class="rounded px-1.5 py-0.5 text-[10px] font-black dabc-badge-${row.variant}">${esc(row.variantBadge)}</span>
                                                    <span class="font-black text-slate-900">${isSel ? '▶ ' : ''}${esc(row.shortBase)}</span>
                                                </div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono text-[10px] text-slate-600 whitespace-nowrap">${esc(row.horizon.split(' ')[0])}</td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasP ? `
                                                    <div><b class="text-emerald-700">${s.wins}W</b>/<b class="text-rose-700">${s.losses}L</b>/<b>${s.playedDays}k</b></div>
                                                    <div class="text-[10px] text-slate-600">TB ${s.avgK}s${s.skippedCap ? ` · <span class="text-amber-800">Bỏ ${s.skippedCap}k</span>` : ''}</div>
                                                ` : `
                                                    <div class="text-amber-800 font-bold">0k (Bỏ ${s.skippedCap}k)</div>
                                                    ${raw.days ? `<div class="text-[10px] text-slate-600">Gốc ${raw.avgK}s (${raw.days}k)</div>` : ''}
                                                `}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasP ? `
                                                    ${s.winRate}% <span class="text-slate-500">/ ${s.expWinRate}%</span>
                                                    <b class="${s.zScore >= 1.5 ? 'text-emerald-700' : (s.zScore <= -1.5 ? 'text-rose-700' : 'text-slate-700')}">(${s.zScore >= 0 ? '+' : ''}${s.zScore})</b>
                                                ` : (raw.days ? `<span class="text-[10px] text-slate-500">Gốc:</span> ${raw.winRate}% <b class="${raw.zScore <= -1.5 ? 'text-rose-700' : 'text-slate-700'}">(${raw.zScore >= 0 ? '+' : ''}${raw.zScore})</b>` : '—')}
                                            </td>
                                            <td class="py-2 px-2 text-right font-mono font-black whitespace-nowrap ${!hasP ? 'text-slate-500' : (s.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700')}">
                                                ${hasP ? `${fmtM(s.profit84M, true)} (${fmtPct(s.roi84, true)})` : `<span class="text-[10px]">Nghỉ ${capShort()}</span>`}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono text-[10px] whitespace-nowrap text-slate-700">
                                                ${hasP ? `<b>${s.posYears}/${s.totYears}N</b> · Q:${s.posQPct}% · T:${s.posMPct}%` : '—'}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasP ? `${renderStreakBadge(st)} <span class="text-[10px] text-slate-700 ml-1"><b class="text-emerald-700">${st.maxWinStreak || 0}W</b>/<b class="text-rose-700">${st.maxLossStreak || 0}L</b></span>` : '—'}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasP ? `<b class="${xBe <= 1.2 ? 'text-emerald-700' : (xBe >= 3 ? 'text-rose-700' : 'text-indigo-800')}">${fmtMultX(xBe)}</b>` : '—'}
                                            </td>
                                            <td class="py-2 pl-2 pr-4 text-right font-mono whitespace-nowrap">
                                                ${tCap.played
                                                    ? `<span class="rounded bg-emerald-100 text-emerald-900 border border-emerald-400 px-1.5 py-0.5 text-[10px] font-black">${row.today.betCount}s đánh</span>`
                                                    : `<span class="rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 text-[10px] font-bold">Nghỉ (${row.today.betCount}s)</span>`}
                                            </td>
                                        </tr>
                                    `;
                                }).join('') : '<tr><td colspan="9" class="py-6 text-center text-slate-500 italic">Không có chế độ nào khớp bộ lọc.</td></tr>'}
                            </tbody>
                        </table>
                    </div>

                    ${filtered.length > maxRows ? `
                        <div class="p-3 text-center bg-slate-50 border-t border-slate-200">
                            <button type="button" data-dabc-show-all="1" class="dabc-pill">Xem toàn bộ ${filtered.length} chế độ đang lọc</button>
                        </div>
                    ` : (state.showAllTableRows && filtered.length > (isFullPage ? 60 : 32) ? `
                        <div class="p-3 text-center bg-slate-50 border-t border-slate-200">
                            <button type="button" data-dabc-show-all="1" class="dabc-pill">Thu gọn bảng</button>
                        </div>
                    ` : '')}
                </section>
            `;

            bindEvents(activeMode);
            if (savedY !== null) window.scrollTo(0, savedY);
        }

        function bindEvents(activeMode) {
            const toastEl = root.querySelector('#dabcToast');
            root.querySelectorAll('[data-dabc-cap]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const k = btn.getAttribute('data-dabc-cap');
                    if ((k === '75' || k === '83') && k !== state.capKey) {
                        state.capKey = k;
                        try { window.localStorage && window.localStorage.setItem('htcCapKey', k); } catch (e) { /* ignore */ }
                        render(true);
                    }
                });
            });
            root.querySelectorAll('[data-dabc-group-tab]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.activeGroupFilter = btn.getAttribute('data-dabc-group-tab') || 'ALL';
                    state.showAllTableRows = false;
                    const first = getFilteredModes()[0];
                    if (first) state.activeModeId = first.id;
                    render(true);
                });
            });
            root.querySelectorAll('[data-dabc-vfilter]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.variantFilter = btn.getAttribute('data-dabc-vfilter') || 'ALL';
                    render(true);
                });
            });
            root.querySelectorAll('[data-dabc-sort]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.sortBy = btn.getAttribute('data-dabc-sort') || 'DEFAULT';
                    render(true);
                });
            });
            const sInp = root.querySelector('#dabcSearchInp');
            if (sInp) {
                sInp.addEventListener('input', () => {
                    state.searchQuery = sInp.value;
                    render(true);
                    const nextInp = root.querySelector('#dabcSearchInp');
                    if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length); }
                });
            }
            root.querySelectorAll('[data-dabc-mode]').forEach(el => {
                el.addEventListener('click', () => {
                    const id = el.getAttribute('data-dabc-mode');
                    if (id && id !== state.activeModeId) {
                        state.activeModeId = id;
                        state.showAllLedgerRows = false;
                        const m = getModeById(id);
                        render(true);
                        if (state.showLedger && m) ensureLedgerForGroup(m.group);
                    }
                });
            });
            root.querySelectorAll('[data-dabc-toggle-ledger]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.showLedger = !state.showLedger;
                    render(true);
                    if (state.showLedger && activeMode) ensureLedgerForGroup(activeMode.group);
                });
            });
            root.querySelectorAll('[data-dabc-policy]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.stakingPolicy = btn.getAttribute('data-dabc-policy') || 'AUTO_REC';
                    render(true);
                });
            });
            root.querySelectorAll('[data-dabc-steps]').forEach(btn => {
                btn.addEventListener('click', () => {
                    state.recMaxSteps = parseInt(btn.getAttribute('data-dabc-steps'), 10) || 0;
                    render(true);
                });
            });
            root.querySelectorAll('[data-dabc-show-all]').forEach(btn => {
                btn.addEventListener('click', () => { state.showAllTableRows = !state.showAllTableRows; render(true); });
            });
            root.querySelectorAll('[data-dabc-all-led]').forEach(btn => {
                btn.addEventListener('click', () => { state.showAllLedgerRows = !state.showAllLedgerRows; render(true); });
            });
            root.querySelectorAll('[data-dabc-copy]').forEach(btn => {
                btn.addEventListener('click', () => {
                    if (!activeMode) return;
                    const kind = btn.getAttribute('data-dabc-copy');
                    const nums = kind === 'bet' ? (activeMode.today?.betNumbers || []) : (activeMode.today?.excludedNumbers || []);
                    copyText(nums.join(', '), toastEl, `Đã copy ${nums.length} số (${kind === 'bet' ? 'Đánh' : 'Loại'})!`);
                });
            });
        }

        async function load() {
            root.innerHTML = `
                <div class="dabc-card p-6 text-center text-xs text-slate-600">
                    <i class="bi bi-shuffle text-indigo-600 text-lg mr-1"></i>
                    <b>Đang tải Ma Trận Đề A / A' / B (≤50s) / C (≥50s) (1 ăn 84)...</b>
                </div>
            `;
            try {
                if (reqGroups.length === 1) {
                    const g = reqGroups[0];
                    const resp = await fetch(`/api/de-abc-matrix?group=${encodeURIComponent(g)}`);
                    const json = await resp.json();
                    if (!json || !json.success) throw new Error(json?.error || 'Không tải được dữ liệu A/A\'/B/C.');
                    state.data = json;
                    if (json.ledgers) Object.assign(state.ledgersByBase, json.ledgers);
                } else {
                    const responses = await Promise.all(reqGroups.map(g => fetch(`/api/de-abc-matrix?group=${encodeURIComponent(g)}`).then(r => r.json())));
                    const valid = responses.filter(r => r && r.success);
                    if (!valid.length) throw new Error('Không tải được dữ liệu A/A\'/B/C.');
                    const first = valid[0];
                    state.data = {
                        ...first,
                        requestedGroup: reqGroups.join(','),
                        bases: valid.flatMap(r => r.bases || []),
                        modes: valid.flatMap(r => r.modes || []),
                        baseCount: valid.reduce((a, r) => a + (r.baseCount || 0), 0),
                        modeCount: valid.reduce((a, r) => a + (r.modeCount || 0), 0)
                    };
                    for (const r of valid) if (r.ledgers) Object.assign(state.ledgersByBase, r.ledgers);
                }
                // Pick the highest-ROI playable mode as initial selection
                const modes = state.data.modes || [];
                const best = [...modes].sort((a, b) => {
                    const sa = getModeStats(a), sb = getModeStats(b);
                    const ra = (sa.playedDays || 0) > 0 ? sa.roi84 : -999;
                    const rb = (sb.playedDays || 0) > 0 ? sb.roi84 : -999;
                    return rb - ra;
                })[0];
                state.activeModeId = best?.id || modes[0]?.id || '';
                render(false);
            } catch (err) {
                root.innerHTML = `<div class="dabc-card p-5 text-center text-xs font-bold text-rose-700"><i class="bi bi-exclamation-triangle-fill mr-1"></i>${esc(err.message)}</div>`;
            }
        }

        load();
    }

    function boot() {
        document.querySelectorAll('#deAbcUniversalMount, [data-abc-group]').forEach(el => {
            if (el.__dabcMounted) return;
            el.__dabcMounted = true;
            mountWidget(el);
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
