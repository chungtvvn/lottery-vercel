/**
 * PURE HEAD / TAIL EXCLUSION PRO V3, ORDERED CHAINS & HIGH-K ANTI-WINRATE A / A' / B / C UI (/head-tail-chains)
 * -------------------------------------------------------------------------------------------------------------
 * 100% THUẦN ĐẦU & ĐÍT (0% Tổng · Duy nhất tỷ lệ 1 ăn 84 · Tự chọn ngưỡng nghỉ > 75 hoặc ≥ 84 số).
 *
 * Nâng cấp v11:
 *   1. Bổ sung 5 dạng nghiên cứu 20 năm Strict-PIT "K-Lớn · Trúng Thấp Nhất" (anti_ht_94b_t50, anti_ht_96b_t50,
 *      anti_head_80_t25, anti_ht_75_t50, anti_hotT_coldH_var) vào nhóm 1.
 *   2. Phủ toàn bộ 4 phương án A (Gốc) · A' (Đảo) · B (≤50s) · C (≥50s) lên TẤT CẢ 14 dạng gốc = 60 chế độ.
 *   3. Tự động bù vốn x_t = (L_lỗ + π) / (84 − K_t) sau ngày thua, bảng so sánh 60 chế độ có tab lọc nhóm &
 *      hiển thị số liệu gốc chưa cắt cho các PA A có K > 75 / ≥ 84.
 */
(function () {
    'use strict';

    // Ngưỡng nghỉ do người dùng chọn: '75' = nghỉ khi > 75 con (mặc định) · '83' = nghỉ khi ≥ 84 con
    function getCapMax() { return state.capKey === '83' ? 83 : 75; }
    function getMaxExcl() { return getCapMax() + 1; }
    function capSkipTxt() { return state.capKey === '83' ? '≥ 84' : '> 75'; }
    function capShort() { return state.capKey === '83' ? '≥84s' : '>75s'; }
    function capRuleTxt() { return state.capKey === '83' ? 'chỉ vào lệnh khi dàn ≤ 83 con (nghỉ khi ≥ 84 con vì 1 ăn 84 không thể có lãi)' : 'chỉ vào lệnh khi dàn ≤ 75 con (nghỉ khi > 75 con vì lãi khi trúng quá mỏng, rủi ro vốn cao)'; }
    const PAYOUT_84 = 84;

    const VARIANT_DEFS = [
        { code: 'A',     suffix: '',      short: 'A · Gốc',   tip: 'Đánh dàn còn lại sau khi loại Đầu/Đít (nghỉ khi vượt ngưỡng số con)' },
        { code: 'A_INV', suffix: '_ainv', short: "A' · Đảo",  tip: 'Đổi toàn bộ số loại trừ của A thành số đánh' },
        { code: 'B',     suffix: '_b',    short: 'B · ≤50s',  tip: 'Chỉ đảo những ngày A có ≥50 số đánh sang loại (thành ≤50s đánh), <50 giữ nguyên' },
        { code: 'C',     suffix: '_c',    short: 'C · ≥50s',  tip: 'Ngược lại của B: số đánh của B thành loại và ngược lại (luôn ≥50s đánh, nghỉ khi vượt ngưỡng số con)' }
    ];

    const state = {
        data: null,
        activeMode: 'anti_ht_94b_t50_b',
        compGroupFilter: 'ANTI_HIGH_K', // 'ANTI_HIGH_K' | 'CHAIN' | 'PRO_V3' | 'ALL'
        capKey: '75',              // Ngưỡng nghỉ: '75' (> 75 con) | '83' (≥ 84 con)
        budgetScale: 1.0,          // Chỉ cho Pro V3 FIXED_BUDGET (1.0 = 10M/ngày, 0.1 = 1M/ngày)
        belowLenFilter: 'ALL',     // 'ALL' | '3' | '4' | '5' | '6'
        belowOnlyBelow: true,
        ledgerPreset: '2026',      // '30d' | '2026' | '2025_2026' | 'all' | 'custom'
        fromDate: '',
        toDate: '',
        ledgerPlayFilter: 'ALL',   // 'ALL' | 'PLAYED' | 'SKIPPED'
        expandAll: false,
        expandedDates: new Set(),
        pendingExpanded: true,     // Dòng dự đoán ngày hiện tại mở sẵn chi tiết để xem ngay
        showAllRows: false,
        showMetricGuide: true,
        // Chính sách vào tiền tự động bù vốn x_t sau ngày thua
        stakingPolicy: 'AUTO_REC', // 'AUTO_REC' | 'FLAT'
        recTargetM: 0,             // 0 = Hòa vốn, +2, +5, +10...
        recMaxSteps: 5,            // 0 = Không trần (bù tới khi trúng), hoặc 3/4/5/6 bước cắt lỗ
        recMin1x: true,            // Giữ tối thiểu 1.00× (1M/số) ngay cả khi công thức < 1
        recCapK: 75,               // Bù tối đa tới K <= 75 (trần vào lệnh)
        // Tham số giả lập thủ công trong bộ tính
        recLossM: 0,
        recK: 30,
        recUserEditedLoss: false,
        recUserEditedK: false
    };

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function pad2(v) { return String(v ?? 0).padStart(2, '0').slice(-2); }

    function fmtIsoVi(iso) {
        if (!iso || String(iso).length < 10) return '--/--/----';
        const [y, m, d] = String(iso).slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }

    function fmtRangeVi(rangeStr) {
        if (!rangeStr) return '—';
        const parts = String(rangeStr).split('→');
        if (parts.length !== 2) return esc(rangeStr);
        return `${fmtIsoVi(parts[0])} → ${fmtIsoVi(parts[1])}`;
    }

    function fmtM(m, signed = false, scale = 1.0) {
        const v = (Number(m) || 0) * scale;
        if (!Number.isFinite(v)) return '—';
        const abs = Math.abs(v);
        const sign = signed ? (v > 0 ? '+' : (v < 0 ? '-' : '')) : (v < 0 ? '-' : '');
        if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)} Triệu Tỷ`;
        if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)} Nghìn Tỷ`;
        if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} Tỷ`;
        if (abs < 10 && abs > 0) return `${sign}${abs.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`;
        return `${sign}${abs.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}M`;
    }

    function fmtPct(v, signed = false, dec = 1) {
        const n = Number(v) || 0;
        const sign = signed && n > 0 ? '+' : '';
        return `${sign}${n.toFixed(dec)}%`;
    }

    function fmtMultX(x) {
        const n = Number(x);
        if (!Number.isFinite(n)) return '∞×';
        if (n >= 100) return `${n.toFixed(0)}×`;
        if (n >= 10) return `${n.toFixed(1)}×`;
        return `${n.toFixed(2)}×`;
    }

    function countRunsGte2(hist) {
        if (!hist) return 0;
        return (hist['2'] || 0) + (hist['3'] || 0) + (hist['4'] || 0) + (hist['5'] || 0) + (hist['6_10'] || 0) + (hist['11+'] || 0);
    }

    function showToast(msg) {
        const el = document.getElementById('htcToast');
        const txt = document.getElementById('htcToastMsg');
        if (!el || !txt) return;
        txt.textContent = msg;
        el.classList.remove('opacity-0', 'translate-y-10');
        setTimeout(() => { el.classList.add('opacity-0', 'translate-y-10'); }, 1800);
    }

    function getModeMeta(modeId) {
        return (state.data?.modesOrder || []).find(x => x.id === modeId) || null;
    }

    function getModeEntryForRow(row, modeMeta) {
        if (!row || !row.m || !modeMeta || !modeMeta.baseId) return null;
        const base = row.m[modeMeta.baseId];
        if (!base) return null;

        const kA = base.k;
        const eA = 100 - kA;
        let flipA = false;
        if (modeMeta.variant === 'A_INV') flipA = true;
        else if (modeMeta.variant === 'B') flipA = kA >= 50;
        else if (modeMeta.variant === 'C') flipA = kA < 50;

        const k = flipA ? eA : kA;
        const e = 100 - k;
        const baseW = !!base.w;
        const w = flipA ? !baseW : baseW;
        const gs = base.gs || null;
        const skipReason = k <= 0 ? 'ZERO_BET' : (k >= getMaxExcl() ? 'OVER_CAP' : gs);
        const played = skipReason === null;
        const isUnionBet = modeMeta.baseInverted ? !flipA : flipA;
        const useFixed = modeMeta.baseSizing === 'FIXED_BUDGET' && !flipA;
        const hasBaseFixed = useFixed && base.s != null && base.s > 0;
        const s = played ? (hasBaseFixed ? base.s : k) : 0;
        const p84 = played ? (hasBaseFixed && base.p84 != null ? base.p84 : (w ? (PAYOUT_84 - k) : -k)) : 0;
        const baseH = base.h || [];
        const baseT = base.t || [];

        return {
            played, skipReason,
            h: baseH, t: baseT, b: base.b || [],
            e, k, w,
            hw: flipA ? !base.hw : !!base.hw,
            tw: flipA ? !base.tw : !!base.tw,
            eHCount: isUnionBet ? (10 - baseH.length) : baseH.length,
            eTCount: isUnionBet ? (10 - baseT.length) : baseT.length,
            s, p84,
            isInverted: isUnionBet,
            flippedFromA: flipA
        };
    }

    function expandForModeEntry(entry) {
        const hSet = new Set(entry.h || []);
        const tSet = new Set(entry.t || []);
        const bSet = new Set((entry.b || []).map(x => pad2(x)));
        const exclA = [], betA = [];
        for (let n = 0; n < 100; n++) {
            const h = Math.floor(n / 10), t = n % 10, str = pad2(n);
            if (hSet.has(h) || tSet.has(t) || bSet.has(str)) exclA.push(str);
            else betA.push(str);
        }
        return entry.isInverted
            ? { excluded: betA, bet: exclA }
            : { excluded: exclA, bet: betA };
    }

    /**
     * Simulate chronological trajectory across ledger[fromDate..toDate] for any modeId,
     * applying either FLAT (1x) or AUTO_REC (automatic next-day x_t multiplier after losses)
     * plus computing Today's live recommendation for targetDate.
     */
    function simulateModeLedger(modeId, overrideFrom = null, overrideTo = null) {
        const all = state.data?.ledger || [];
        const modeMeta = getModeMeta(modeId);
        const liveMode = state.data?.today?.modes?.[modeId];
        if (!modeMeta) return null;

        const isFixed = modeMeta.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;
        const from = overrideFrom || state.fromDate || '2024-01-01';
        const to = overrideTo || state.toDate || '2099-12-31';

        const rangeDesc = all.filter(r => r.date >= from && r.date <= to);
        const asc = [...rangeDesc].reverse();

        let played = 0, skippedGt75 = 0, skippedZero = 0, skippedGate = 0, wins = 0, losses = 0;
        let stakeSum = 0, pay84Sum = 0, exclSum = 0, kSum = 0, expWinSum = 0, expVarSum = 0;
        let hAct = 0, hPass = 0, hExp = 0, tAct = 0, tPass = 0, tExp = 0;
        let cum84 = 0, peak84 = 0, maxDD84 = 0;
        let curType = null, curLen = 0, curStart = '', curNaturalLossM = 0;
        let maxW = 0, maxWRange = '', maxL = 0, maxLRange = '';
        let recCumLoss = 0, recStep = 0, maxAppliedX = 1.0, cyclesWon = 0, cyclesStopped = 0;
        const winRuns = [], lossRuns = [];
        const enrichedDesc = [];

        const isAuto = state.stakingPolicy === 'AUTO_REC';
        const piGoal = Math.max(0, Number(state.recTargetM) || 0);
        const maxSteps = Math.max(0, Math.round(Number(state.recMaxSteps) || 0));
        const safeCapK = getCapMax();

        for (const row of asc) {
            const m = getModeEntryForRow(row, modeMeta);
            if (!m) continue;

            if (m.eHCount > 0 && m.eHCount < 10) {
                hAct++; hExp += (10 - m.eHCount) / 10;
                if (m.hw !== false) hPass++;
            }
            if (m.eTCount > 0 && m.eTCount < 10) {
                tAct++; tExp += (10 - m.eTCount) / 10;
                if (m.tw !== false) tPass++;
            }

            let effX = 1.0, effStake = 0, effPay = 0, effProfit = 0;
            let prevLossBeforeDay = recCumLoss, stepBeforeDay = recStep;
            let hitStopReset = false, heldHighK = false;

            if (m.played) {
                played++; exclSum += m.e; kSum += m.k;
                const exp = m.k / 100;
                expWinSum += exp; expVarSum += exp * (1 - exp);

                const baseStakeDay = m.s * sc;
                const netPer1xWin = baseStakeDay * (PAYOUT_84 / m.k - 1);

                if (isAuto && recCumLoss > 0) {
                    if (m.k <= safeCapK && netPer1xWin > 0) {
                        const rawX = (recCumLoss + piGoal) / netPer1xWin;
                        effX = state.recMin1x ? Math.max(1.0, rawX) : Math.max(0.1, rawX);
                    } else {
                        effX = 1.0;
                        heldHighK = true;
                    }
                } else {
                    effX = 1.0;
                }

                if (effX > maxAppliedX) maxAppliedX = effX;
                effStake = baseStakeDay * effX;
                effPay = m.w ? (baseStakeDay * effX * (PAYOUT_84 / m.k)) : 0;
                effProfit = effPay - effStake;

                stakeSum += effStake;
                pay84Sum += effPay;
                cum84 += effProfit;
                if (cum84 > peak84) peak84 = cum84;
                else if (peak84 - cum84 > maxDD84) maxDD84 = peak84 - cum84;

                const tp = m.w ? 'W' : 'L';
                if (curType === tp) {
                    curLen++;
                    if (tp === 'L') curNaturalLossM += effStake;
                } else {
                    if (curType === 'W') winRuns.push(curLen);
                    else if (curType === 'L') lossRuns.push(curLen);
                    curType = tp; curLen = 1; curStart = row.date;
                    curNaturalLossM = tp === 'L' ? effStake : 0;
                }
                if (m.w) {
                    wins++;
                    if (curLen > maxW) { maxW = curLen; maxWRange = `${curStart}→${row.date}`; }
                    if (recCumLoss > 0) cyclesWon++;
                    recCumLoss = 0;
                    recStep = 0;
                } else {
                    losses++;
                    if (curLen > maxL) { maxL = curLen; maxLRange = `${curStart}→${row.date}`; }
                    if (isAuto) {
                        recCumLoss += effStake;
                        recStep++;
                        if (maxSteps > 0 && recStep >= maxSteps) {
                            hitStopReset = true;
                            cyclesStopped++;
                            recCumLoss = 0;
                            recStep = 0;
                        }
                    } else {
                        recCumLoss += effStake;
                        recStep++;
                    }
                }
            } else {
                if (m.skipReason === 'OVER_CAP') skippedGt75++;
                else if (m.skipReason === 'ZERO_BET' || m.skipReason === 'FULL_EXCL') skippedZero++;
                else skippedGate++;
            }

            enrichedDesc.push({
                row, m,
                eval: {
                    prevLossBeforeDay, stepBeforeDay,
                    x: effX, u: (m.played && m.k > 0) ? (effStake / m.k) : 0,
                    stake: effStake, pay: effPay, profit: effProfit,
                    cumAfter: cum84,
                    hitStopReset, heldHighK
                }
            });
        }

        enrichedDesc.reverse(); // descending (newest first)
        const visibleItems = enrichedDesc.filter(it => {
            if (state.ledgerPlayFilter === 'PLAYED' && !it.m.played) return false;
            if (state.ledgerPlayFilter === 'SKIPPED' && it.m.played) return false;
            return true;
        });

        // Today live plan derived from trailing state
        const liveNeedRecovery = isAuto && recCumLoss > 0;
        let todayX = 1.0, todayUnitM = 0, todayStakeM = 0, todayWinNetAfterRecM = 0, todayGrossM = 0;
        let todayHeldHighK = false;
        if (liveMode && liveMode.played && liveMode.betCount > 0) {
            const baseTodayStake = liveMode.dailyStakeM * sc;
            const netPer1xToday = baseTodayStake * (PAYOUT_84 / liveMode.betCount - 1);
            if (liveNeedRecovery) {
                if (liveMode.betCount <= safeCapK && netPer1xToday > 0) {
                    const rawX = (recCumLoss + piGoal) / netPer1xToday;
                    todayX = state.recMin1x ? Math.max(1.0, rawX) : Math.max(0.1, rawX);
                } else {
                    todayX = 1.0;
                    todayHeldHighK = true;
                }
            }
            todayStakeM = baseTodayStake * todayX;
            todayUnitM = todayStakeM / liveMode.betCount;
            todayGrossM = todayStakeM * (PAYOUT_84 / liveMode.betCount);
            todayWinNetAfterRecM = todayGrossM - todayStakeM - recCumLoss;
        }

        const allW = [...winRuns, ...(curType === 'W' ? [curLen] : [])];
        const allL = [...lossRuns, ...(curType === 'L' ? [curLen] : [])];
        const winRate = played ? (wins / played) * 100 : 0;
        const expWinRate = played ? (expWinSum / played) * 100 : 0;
        const zScore = expVarSum > 0 ? (wins - expWinSum) / Math.sqrt(expVarSum) : 0;
        const prof84 = pay84Sum - stakeSum;
        const roi84 = stakeSum > 0 ? (prof84 / stakeSum) * 100 : 0;

        return {
            items: visibleItems,
            summary: {
                totalDays: enrichedDesc.length,
                played, skippedGt75, skippedZero, skippedGate, wins, losses,
                winRate: Number(winRate.toFixed(2)),
                expWinRate: Number(expWinRate.toFixed(2)),
                liftPct: Number((winRate - expWinRate).toFixed(2)),
                zScore: Number(zScore.toFixed(2)),
                headRate: hAct ? Number(((hPass / hAct) * 100).toFixed(1)) : 0,
                headExpRate: hAct ? Number(((hExp / hAct) * 100).toFixed(1)) : 0,
                tailRate: tAct ? Number(((tPass / tAct) * 100).toFixed(1)) : 0,
                tailExpRate: tAct ? Number(((tExp / tAct) * 100).toFixed(1)) : 0,
                avgExcl: played ? Number((exclSum / played).toFixed(1)) : 0,
                avgK: played ? Number((kSum / played).toFixed(1)) : 0,
                stakeSum: Number(stakeSum.toFixed(1)),
                prof84: Number(prof84.toFixed(1)),
                roi84: Number(roi84.toFixed(2)),
                maxDD84: Number(maxDD84.toFixed(1)),
                curType, curLen, curStart,
                curNaturalLossM: Number(curNaturalLossM.toFixed(1)),
                maxWinStreak: maxW, maxWinRange: maxWRange,
                maxLossStreak: maxL, maxLossRange: maxLRange,
                avgWinStreak: allW.length ? Number((allW.reduce((a, b) => a + b, 0) / allW.length).toFixed(1)) : 0,
                avgLossStreak: allL.length ? Number((allL.reduce((a, b) => a + b, 0) / allL.length).toFixed(1)) : 0,
                recCumLossM: Number(recCumLoss.toFixed(2)),
                recStep,
                maxAppliedX: Number(maxAppliedX.toFixed(2)),
                cyclesWon, cyclesStopped
            },
            todayPlan: {
                mode: liveMode,
                modeMeta,
                sc,
                cumLossBeforeToday: Number(recCumLoss.toFixed(2)),
                recStepBeforeToday: recStep,
                curType, curLen,
                x: todayX,
                unitM: todayUnitM,
                stakeM: todayStakeM,
                grossM: todayGrossM,
                netProfitIfWinAfterLoss: todayWinNetAfterRecM,
                heldHighK: todayHeldHighK
            }
        };
    }

    function syncRecoveryDefaultsFromMode(force = false) {
        const sim = simulateModeLedger(state.activeMode);
        const mode = state.data?.today?.modes?.[state.activeMode];
        if (!mode) return;
        if (force || !state.recUserEditedLoss) {
            state.recLossM = sim ? Number(sim.summary.recCumLossM || 0) : 0;
        }
        if (force || !state.recUserEditedK) {
            const liveK = Number(mode.betCount || 0);
            const fallbackK = Math.round(Number(mode.stats20Y?.avgPlayNums || 30));
            state.recK = liveK > 0 ? liveK : Math.max(1, Math.min(getCapMax(), fallbackK));
        }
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

    function renderNumberChips(nums, baseCls, highlightNum = null, highlightCls = '') {
        if (!nums || !nums.length) return '<span class="text-xs text-slate-500 italic">Không có số nào</span>';
        return `<div class="flex flex-wrap gap-1">${nums.map(n => {
            const isHi = highlightNum && n === highlightNum;
            return `<span class="inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-extrabold ${isHi ? highlightCls : baseCls}">${esc(n)}${isHi ? '★' : ''}</span>`;
        }).join('')}</div>`;
    }

    function renderAllocationChips(mode, multX = 1.0) {
        const allocs = mode.allocations || [];
        if (!allocs.length) return '<span class="text-xs text-slate-500 italic">Không có số nào</span>';
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        const sc = (isFixed ? state.budgetScale : 1.0) * multX;
        if (!isFixed && Math.abs(multX - 1.0) < 0.001) {
            return renderNumberChips(mode.betNumbers, 'bg-white text-emerald-900 border-emerald-400');
        }
        return `<div class="flex flex-wrap gap-1.5">${allocs.map(a => `
            <span class="inline-flex items-center gap-1 rounded-lg border border-emerald-400 bg-white px-2 py-1 font-mono text-[11px] font-black text-emerald-950">
                ${esc(a.num)}<span class="rounded bg-emerald-100 px-1 py-0.2 text-[10px] text-emerald-900">${fmtM(a.stakeM, false, sc)}</span>
            </span>
        `).join('')}</div>`;
    }

    function renderMatrix10x10(mode) {
        const betSet = new Set((mode.betNumbers || []).map(x => pad2(x)));
        const bSet = new Set((mode.excludedExtraNums || []).map(x => pad2(x)));
        const hSet = new Set(mode.excludedHeads || []);
        const tSet = new Set(mode.excludedTails || []);
        const inv = !!mode.isInvertedToday;

        return `
            <div class="overflow-x-auto custom-scrollbar">
                <table class="htc-clean-table w-full text-center border-collapse font-mono text-[11px]">
                    <thead>
                        <tr>
                            <th class="p-1 text-[10px] font-sans text-slate-600">Đầu\\Đít</th>
                            ${Array.from({ length: 10 }, (_, t) => {
                                const hit = tSet.has(t);
                                const cls = hit
                                    ? (inv ? 'bg-emerald-100 text-emerald-900 font-black' : 'bg-rose-100 text-rose-800 font-black')
                                    : 'text-slate-700';
                                return `<th class="p-1 ${cls}">Đít ${t}${hit ? (inv ? ' ✓' : ' ✕') : ''}</th>`;
                            }).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${Array.from({ length: 10 }, (_, h) => {
                            const hitH = hSet.has(h);
                            const hCls = hitH
                                ? (inv ? 'bg-emerald-100 text-emerald-900 font-black' : 'bg-rose-100 text-rose-800 font-black')
                                : 'text-slate-700';
                            return `
                                <tr>
                                    <th class="p-1 text-left whitespace-nowrap ${hCls}">Đầu ${h}${hitH ? (inv ? ' ✓' : ' ✕') : ''}</th>
                                    ${Array.from({ length: 10 }, (_, t) => {
                                        const num = `${h}${t}`;
                                        const isBet = betSet.has(num);
                                        const isB20 = !isBet && bSet.has(num);
                                        let cls = 'bg-emerald-50 text-emerald-950 border-emerald-400 font-black';
                                        let tip = ' title="Số trong dàn ĐÁNH"';
                                        if (!isBet) {
                                            if (isB20) {
                                                cls = 'bg-violet-100 text-violet-900 border-violet-400 line-through font-bold';
                                                tip = ' title="Cắt riêng bởi Top 20 Bayes v2"';
                                            } else {
                                                cls = 'bg-rose-50 text-rose-600 border-rose-300 line-through';
                                                tip = ' title="Số bị LOẠI TRỪ"';
                                            }
                                        }
                                        return `<td class="p-0.5"><span${tip} class="inline-flex w-full items-center justify-center rounded py-1 border ${cls}">${num}</span></td>`;
                                    }).join('')}
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function renderStreakBadge(streaks) {
        if (!streaks || !streaks.currentType) return '<span class="text-slate-500">—</span>';
        const isW = streaks.currentType === 'W';
        return `<span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${isW ? 'bg-emerald-100 text-emerald-900 border border-emerald-400' : 'bg-rose-100 text-rose-900 border border-rose-400'}">${isW ? '▲ Thắng' : '▼ Thua'} ${streaks.currentLen}k</span>`;
    }

    function renderHero(d) {
        const recent = d.recentDraws || [];
        return `
            <section class="bm-hero p-5 sm:p-6 shadow-md">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="max-w-3xl">
                        <div class="flex flex-wrap items-center gap-2 mb-2">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 border border-sky-400/40 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-200">
                                <i class="bi bi-diagram-2-fill"></i> THUẦN ĐẦU &amp; ĐÍT (0% TỔNG) · CHUYÊN BIỆT 1 ĂN 84
                            </span>
                            <span class="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                                <i class="bi bi-shield-check"></i> A / A' / B (≤50s) / C (≥50s) · TỰ ĐỘNG BÙ VỐN x_t
                            </span>
                        </div>
                        <h1 class="text-xl sm:text-2xl font-black text-white tracking-tight">
                            K-Lớn Trúng Thấp · Chuỗi Đầu/Đít &amp; Thuần Đ–T Pro V3 (60 Chế Độ A · A' · B · C) — Kỳ <span class="text-amber-300 font-mono">${fmtIsoVi(d.targetDate)}</span>
                        </h1>
                        <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                            Gồm <strong class="text-amber-300">5 dạng mới K-Lớn Trúng Thấp Nhất</strong> (nghiên cứu 20 năm Strict-PIT, đảo sang A'/B đạt <strong class="text-emerald-300">+1.63% đến +3.31% ROI 1:84 · 80/80 hoán vị</strong>), 4 dạng Chuỗi 3–6N và 5 dạng Thuần Đ–T Pro V3 — tất cả 14 dạng đều áp dụng đủ 4 phương án <strong class="text-white">A (Gốc) · A' (Đảo) · B (≤50s) · C (≥50s)</strong>, tùy chọn <strong class="text-amber-300">nghỉ khi dàn ${capSkipTxt()} số</strong> và tự động bù vốn <strong class="text-emerald-300">x_t</strong>.
                        </p>
                    </div>
                    <div class="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                        <a href="/smooth-de-184" class="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/25 hover:bg-emerald-500/35 px-3.5 py-2 text-xs font-black text-emerald-100 transition shadow-sm">
                            <i class="bi bi-graph-up-arrow text-emerald-300"></i>
                            <span>Sang Đề 3 Trục Lợi Nhuận Đều (+12.6%)</span>
                            <i class="bi bi-arrow-right"></i>
                        </a>
                        <div class="text-[11px] text-slate-300 font-mono text-right">
                            Cập nhật: <b class="text-white">${fmtIsoVi(d.latestDate)}</b> (ĐB <b class="text-amber-300">${esc(d.latestSpecial)}</b> · ${(d.dataRange?.totalDraws || 0).toLocaleString('vi-VN')} kỳ)
                        </div>
                    </div>
                </div>

                <!-- 7-DAY HIGH-CONTRAST ONGOING HEAD/TAIL RIBBON -->
                <div class="mt-4 pt-4 border-t border-slate-700/80">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <span class="text-[11px] font-extrabold uppercase tracking-wider text-slate-200">
                            <i class="bi bi-clock-history mr-1 text-amber-300"></i>Chuỗi 7 Ngày Đang Diễn Ra (Đầu · Đít — T &le; ${fmtIsoVi(d.latestDate)})
                        </span>
                        <span class="text-[11px] font-semibold text-slate-300">
                            Đầu: <b class="font-mono text-sky-300">${recent.map(r => r.head).join(' → ')}</b>
                            <span class="mx-1.5 text-slate-500">|</span>
                            Đít: <b class="font-mono text-fuchsia-300">${recent.map(r => r.tail).join(' → ')}</b>
                        </span>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                        ${recent.map((r, idx) => {
                            const isLast = idx === recent.length - 1;
                            return `
                                <div class="rounded-xl px-2.5 py-2.5 text-center transition ${isLast ? 'htc-day-card-latest' : 'htc-day-card'}">
                                    <div class="flex items-center justify-between text-[10px] font-mono mb-1 ${isLast ? 'text-amber-200 font-bold' : 'text-slate-300'}">
                                        <span>N${idx + 1}</span>
                                        <span>${fmtIsoVi(r.date).slice(0, 5)}</span>
                                    </div>
                                    <div class="font-mono text-2xl font-black leading-none tracking-wider ${isLast ? 'text-amber-300' : 'text-white'}">${esc(r.special)}</div>
                                    <div class="mt-2 flex items-center justify-center gap-1.5 font-mono text-[10px] font-black">
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-head">Đầu ${r.head}</span>
                                        <span class="rounded-md px-1.5 py-0.5 htc-pill-tail">Đít ${r.tail}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </section>
        `;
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
            return { L, q, totalAbove, br: cfg.breakevenPct };
        });

        return `
            <section class="bm-card htc-light-card overflow-hidden border-2 border-emerald-400">
                <div class="p-5 sm:p-6 bg-emerald-50/70 border-b border-emerald-200">
                    <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                        <div class="max-w-3xl">
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                                <i class="bi bi-stars text-amber-300"></i> ƯU TIÊN HIỂN THỊ · CHUỖI ĐẦU / ĐÍT ĐẠT MỐC HÒA VỐN (1 ĂN 84)
                            </span>
                            <h2 class="mt-2 text-lg sm:text-xl font-black text-slate-900">
                                Các Chuỗi Đầu / Đít Đang Diễn Ra (3 → 6 Ngày) Có Tỷ Lệ Gãy &ge; Mốc Hòa Vốn — Kỳ <span class="text-emerald-700 font-mono">${fmtIsoVi(d.targetDate)}</span>
                            </h2>
                            <p class="text-xs text-slate-700 mt-1 leading-relaxed">
                                Theo đúng thứ tự lịch sử 2005–2026: chuỗi 3 ngày yêu cầu gãy <strong>&ge; 96%</strong>, 4 ngày <strong>&ge; 92%</strong>, 5 ngày <strong>&ge; 91%</strong>, 6 ngày <strong>&ge; 90.5%</strong>.
                            </p>
                        </div>
                        <div class="flex flex-wrap gap-2 shrink-0">
                            ${countByL.map(x => `
                                <div class="rounded-xl border ${x.q > 0 ? 'border-emerald-400 bg-white' : 'border-slate-300 bg-slate-50'} px-3 py-1.5 text-center font-mono text-[11px]">
                                    <div class="font-sans text-[10px] font-black text-slate-600">Chuỗi ${x.L}N (&ge;${x.br}%)</div>
                                    <div class="font-black ${x.q > 0 ? 'text-emerald-700' : 'text-slate-500'}">${x.q} đạt chuẩn${x.totalAbove > x.q ? ` <span class="text-[9px] text-amber-700">(+${x.totalAbove - x.q} mẫu nhỏ)</span>` : ''}</div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <div class="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                    ${byLen.map(tier => `
                        <div class="rounded-xl border border-slate-300 bg-white p-2.5">
                            <div class="flex items-center justify-between font-black text-slate-900 mb-1">
                                <span>Chuỗi ${tier.L} ngày (&ge;${tier.breakevenPct}%)</span>
                                <span class="text-[10px] font-mono text-slate-500">m&ge;${tier.minSamples}</span>
                            </div>
                            <div class="font-mono text-slate-800">Đầu: <b class="text-blue-700">${esc(tier.head.prefix)}</b> <span class="text-slate-500">(N=${tier.head.total})</span></div>
                            <div class="font-mono text-slate-800">Đít: <b class="text-purple-700">${esc(tier.tail.prefix)}</b> <span class="text-slate-500">(N=${tier.tail.total})</span></div>
                        </div>
                    `).join('')}
                </div>

                ${pri.length === 0 ? `
                    <div class="p-6 text-center text-xs text-slate-600">Hôm nay không có chuỗi Đầu/Đít nào đạt tỷ lệ gãy &ge; mốc hòa vốn trong lịch sử.</div>
                ` : `
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="htc-clean-table bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr>
                                    <th class="py-2.5 pl-4 pr-2">Độ dài</th>
                                    <th class="py-2.5 px-2">Dạng</th>
                                    <th class="py-2.5 px-2">Chuỗi đang diễn ra → Dự đoán gãy</th>
                                    <th class="py-2.5 px-2 text-center">Lịch sử về / Tổng</th>
                                    <th class="py-2.5 px-2 text-center">% Xuất hiện</th>
                                    <th class="py-2.5 px-2 text-center">Tỷ lệ gãy</th>
                                    <th class="py-2.5 px-2 text-center">Mốc hòa vốn (1:84)</th>
                                    <th class="py-2.5 pl-2 pr-4 text-right">Trạng thái</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${pri.map(item => `
                                    <tr>
                                        <td class="py-2 pl-4 pr-2 font-mono font-black text-slate-900 whitespace-nowrap">${item.L} ngày</td>
                                        <td class="py-2 px-2 whitespace-nowrap"><span class="rounded-md px-2 py-0.5 text-[10px] font-black ${item.side === 'HEAD' ? 'bg-blue-100 text-blue-900' : 'bg-purple-100 text-purple-900'}">${esc(item.sideLabel)} ${item.digit}</span></td>
                                        <td class="py-2 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">${esc(item.prefix)} <span class="text-slate-400">→</span> <span class="rounded bg-rose-600 text-white px-1.5 py-0.5 font-black">${item.digit}</span></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-800">${item.cont} / <b>${item.total}</b></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-700">${item.appearPct.toFixed(2)}%</td>
                                        <td class="py-2 px-2 text-center font-mono"><span class="rounded-lg px-2 py-0.5 font-black ${item.breakPct >= 96 ? 'bg-emerald-700 text-white' : 'bg-emerald-100 text-emerald-950'}">${item.breakPct.toFixed(2)}%</span></td>
                                        <td class="py-2 px-2 text-center font-mono text-slate-700">&ge; ${item.breakevenPct.toFixed(1)}% <span class="text-[10px] text-emerald-700 font-bold">(+${item.gapToBreakeven.toFixed(1)}%)</span></td>
                                        <td class="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                                            ${item.qualifiesExclusion
                                                ? '<span class="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-black text-white"><i class="bi bi-check-circle-fill"></i> ĐƯA VÀO LOẠI</span>'
                                                : `<span class="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-400 px-2.5 py-0.5 text-[10px] font-black text-amber-950">Mẫu nhỏ (N=${item.total}&lt;${item.minSamples})</span>`}
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `}
                ${lowSample.length > 0 ? `
                    <div class="px-5 py-2.5 bg-amber-50 border-t border-amber-200 text-[11px] text-amber-950">
                        <i class="bi bi-info-circle-fill mr-1"></i>Có <strong>${qualified.length}</strong> chuỗi đạt đủ chuẩn và <strong>${lowSample.length}</strong> chuỗi mẫu nhỏ vẫn hiển thị để tham khảo.
                    </div>
                ` : ''}
            </section>
        `;
    }

    // Tỉ lệ GÃY dàn loại trừ so với điểm hòa vốn 1:84 (win = số ĐB không rơi vào dàn loại → hòa vốn khi tỉ lệ gãy ≥ K/84)
    function renderBreakEvenPanel(mode, s20) {
        const modeMeta = getModeMeta(state.activeMode);
        if (!modeMeta) return '';
        const rows = state.data?.ledger || [];
        const byMonth = new Map();
        let nPlayed = 0, wins = 0, kSum = 0, exclSum = 0;
        for (const row of rows) {
            const m = getModeEntryForRow(row, modeMeta);
            if (!m || !m.played) continue;
            nPlayed++; kSum += m.k; exclSum += m.e; if (m.w) wins++;
            const key = row.date.slice(0, 7);
            const o = byMonth.get(key) || { n: 0, w: 0, k: 0 };
            o.n++; o.k += m.k; if (m.w) o.w++;
            byMonth.set(key, o);
        }
        const avgK = s20.playedDays > 0 ? Number(s20.avgPlayNums) : (nPlayed ? kSum / nPlayed : 0);
        const be = avgK > 0 ? (avgK / PAYOUT_84) * 100 : 0;                // điểm hòa vốn (% gãy cần đạt)
        const rate20 = s20.playedDays > 0 ? Number(s20.winRate) : null;     // tỉ lệ gãy 20Y thực tế
        const rnd = avgK;                                                    // ngẫu nhiên = K%
        let above = 0, below = 0;
        const months = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        for (const [, o] of months) {
            const r = (o.w / o.n) * 100, b = (o.k / o.n / PAYOUT_84) * 100;
            if (r >= b) above++; else below++;
        }
        const rateLed = nPlayed ? (wins / nPlayed) * 100 : null;
        const beLed = nPlayed ? (kSum / nPlayed / PAYOUT_84) * 100 : 0;
        const badge = (r, b) => r === null ? '<span class="text-slate-500">—</span>'
            : (r >= b
                ? `<span class="rounded bg-emerald-700 text-white px-1.5 py-0.5 font-black">LỚN HƠN hòa vốn (+${(r - b).toFixed(2)}%)</span>`
                : `<span class="rounded bg-rose-700 text-white px-1.5 py-0.5 font-black">NHỎ HƠN hòa vốn (${(r - b).toFixed(2)}%)</span>`);
        return `
            <div class="rounded-xl border-2 border-indigo-300 bg-white p-3 space-y-2">
                <div class="text-[10px] font-black uppercase text-indigo-900"><i class="bi bi-bullseye mr-1"></i>Tỉ lệ gãy dàn loại trừ (${Math.round(exclSum / Math.max(1, nPlayed)) || (100 - Math.round(avgK))}s) so với điểm hòa vốn 1:84</div>
                <div class="grid grid-cols-3 gap-1.5 font-mono text-[11px] text-center">
                    <div class="rounded-lg bg-slate-50 border border-slate-200 p-1.5"><div class="font-sans text-[9px] font-bold text-slate-600">Ngẫu nhiên</div><b class="text-slate-900">${rnd.toFixed(1)}%</b></div>
                    <div class="rounded-lg bg-amber-50 border border-amber-300 p-1.5"><div class="font-sans text-[9px] font-bold text-amber-900">Hòa vốn = K/84</div><b class="text-amber-900">${be.toFixed(2)}%</b></div>
                    <div class="rounded-lg bg-indigo-50 border border-indigo-300 p-1.5"><div class="font-sans text-[9px] font-bold text-indigo-900">Thực tế 20Y</div><b class="text-indigo-900">${rate20 === null ? '—' : rate20.toFixed(2) + '%'}</b></div>
                </div>
                <div class="text-[10px] text-slate-800 space-y-1">
                    <div>20 năm: ${badge(rate20, be)}</div>
                    <div>Nhật ký ${nPlayed}k gần đây (${rateLed === null ? '—' : rateLed.toFixed(2)}% vs ${beLed.toFixed(2)}%): ${badge(rateLed, beLed)}</div>
                    <div>Theo tháng (${months.length}T): <b class="text-emerald-700">${above} tháng lớn hơn hòa vốn</b> · <b class="text-rose-700">${below} tháng nhỏ hơn hòa vốn</b></div>
                </div>
            </div>`;
    }

    function renderActiveModeAndSets(d, activeSim) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || {}, s26 = mode.stats2026 || {};
        const st20 = s20.streaks || {};
        const conv = d.today?.convictionToday || {};
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        const tp = activeSim?.todayPlan;
        const todayX = (state.stakingPolicy === 'AUTO_REC' && tp) ? tp.x : 1.0;
        const todayStakeDisp = (mode.played && tp) ? tp.stakeM : mode.dailyStakeM * (isFixed ? state.budgetScale : 1.0);
        const todayUnitDisp = (mode.played && tp) ? tp.unitM : (mode.betCount ? todayStakeDisp / mode.betCount : 0);

        const curGroup = mode.group || 'ANTI_HIGH_K';
        const curBaseId = mode.baseId || 'anti_ht_94b_t50';
        const curVariant = mode.variant || 'B';
        const curVDef = VARIANT_DEFS.find(v => v.code === curVariant) || VARIANT_DEFS[2];

        let statusTitle = '';
        if (mode.played) {
            statusTitle = isFixed
                ? `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (NGÂN SÁCH ${fmtM(todayStakeDisp)}): Loại ${mode.excludedCount}s · Đánh ${mode.betCount} số`
                : `✅ ĐỦ ĐIỀU KIỆN VÀO LỆNH (${esc(mode.shortName)} · ${fmtMultX(todayX)}): Loại ${mode.excludedCount} số · Đánh ${mode.betCount} số (${fmtM(todayUnitDisp)}/số)`;
        } else if (mode.skipReason === 'OVER_CAP') {
            statusTitle = `⏸️ NGHỈ KỲ NÀY (ĐÁNH ${mode.betCount} SỐ ${capSkipTxt()}): Quy tắc ${capRuleTxt()}.`;
        } else if (mode.skipReason === 'ZERO_BET' || mode.skipReason === 'FULL_EXCL') {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY (0 SỐ ĐÁNH): Dàn đánh hôm nay trống (loại ${mode.excludedCount}/100 số).`;
        } else if (mode.skipReason === 'LOW_CONVICTION_50') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN Đ–T TOP 50%): Biên Đ–T = ${conv.htMargin} < mốc Top 50% (${conv.thresholdHT50} · PV ${conv.htPercentileRank}%)`;
        } else if (mode.skipReason === 'LOW_CONVICTION_25') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN Đ–T TOP 25%): Biên Đ–T = ${conv.htMargin} < mốc Top 25% (${conv.thresholdHT25} · PV ${conv.htPercentileRank}%)`;
        } else if (mode.skipReason === 'LOW_HEAD_MARGIN_25') {
            statusTitle = `⏸️ TẠM NGHỈ KỲ NÀY (LỌC BIÊN ĐẦU TOP 25%): Biên Đầu = ${conv.hMargin} < mốc Top 25% (${conv.thresholdH25} · PV ${conv.hPercentileRank}%)`;
        } else {
            statusTitle = `⏸️ BỎ QUA KỲ NÀY: Chưa đủ điều kiện vào lệnh (${mode.betCount} số đánh).`;
        }

        const headRank = d.today?.headRankingV3 || [];
        const tailRank = d.today?.tailRankingV3 || [];
        const exclHSet = new Set(mode.excludedHeads || []);
        const exclTSet = new Set(mode.excludedTails || []);

        const allCompRows = d.comparisonSummary || [];
        const compRows = state.compGroupFilter === 'ALL'
            ? allCompRows
            : allCompRows.filter(r => r.group === state.compGroupFilter);
        const compGroupCounts = {
            ANTI_HIGH_K: allCompRows.filter(r => r.group === 'ANTI_HIGH_K').length,
            CHAIN: allCompRows.filter(r => r.group === 'CHAIN').length,
            PRO_V3: allCompRows.filter(r => r.group === 'PRO_V3').length,
            LINEAR_KEEP: allCompRows.filter(r => r.group === 'LINEAR_KEEP').length,
            ALL: allCompRows.length
        };

        return `
            <section class="bm-card htc-light-card overflow-hidden border-2 border-indigo-300">
                <div class="p-5 sm:p-6 bg-indigo-50/70 border-b border-indigo-200 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-funnel-fill"></i> TOÀN BỘ ${d.allBaseSpecs?.length || 18} DẠNG × 4 PHƯƠNG ÁN A / A' / B (≤50s) / C (≥50s) = ${allCompRows.length} CHẾ ĐỘ (1 ĂN 84)
                            </span>
                            <h2 class="mt-1.5 text-lg sm:text-xl font-black text-slate-900">
                                ${esc(mode.name)} — Kỳ ${fmtIsoVi(d.targetDate)}
                            </h2>
                            <p class="text-xs text-slate-700 mt-0.5">${esc(mode.description)}</p>
                        </div>
                        ${isFixed ? `
                            <div class="inline-flex items-center rounded-xl border border-slate-300 bg-white p-1 text-[11px] font-black shrink-0">
                                <span class="px-2 text-slate-600 font-bold">Mức gốc:</span>
                                <button type="button" data-scale="1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 1 ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}">10M/ngày</button>
                                <button type="button" data-scale="0.1" class="rounded-lg px-2.5 py-1 cursor-pointer transition ${state.budgetScale === 0.1 ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:bg-slate-100'}">1M (1/10x)</button>
                            </div>
                        ` : `
                            <div class="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-mono font-bold text-slate-800 shrink-0">
                                <span>Đang chuỗi:</span> ${renderStreakBadge(st20)}
                            </div>
                        `}
                    </div>

                    <div class="flex flex-wrap items-center gap-2">${renderCapSelector(false)}<span class="text-[10px] font-semibold text-slate-600">Áp dụng đồng bộ cho toàn bộ ${allCompRows.length} chế độ, bảng 20 năm, nhật ký đối soát &amp; dự đoán hôm nay.</span></div>

                    <!-- 4-GROUP MODE PICKER (18 BASES) -->
                    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                        <div class="rounded-2xl border-2 ${curGroup === 'ANTI_HIGH_K' ? 'border-rose-500 bg-white shadow-sm' : 'border-slate-300 bg-white'} p-3.5 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[10px] font-black uppercase tracking-wider text-rose-800">
                                    <i class="bi bi-fire mr-1"></i>1. Nghiên Cứu Mới: K-Lớn · Trúng Thấp Nhất
                                </span>
                                <span class="text-[10px] font-mono text-slate-500">5×4 = 20</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                ${(d.antiBaseSpecs || []).map(sp => {
                                    const activeBase = curBaseId === sp.baseId;
                                    return `<button type="button" data-mode-id="${esc(sp.baseId + curVDef.suffix)}" class="bm-pill-btn ${activeBase ? 'is-active' : ''}">${esc(sp.shortBase)}</button>`;
                                }).join('')}
                            </div>
                        </div>

                        <div class="rounded-2xl border-2 ${curGroup === 'CHAIN' ? 'border-indigo-500 bg-white shadow-sm' : 'border-slate-300 bg-white'} p-3.5 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[10px] font-black uppercase tracking-wider text-indigo-800">
                                    <i class="bi bi-layers-fill mr-1"></i>2. Chuỗi Đầu–Đít Thuần (3–6N)
                                </span>
                                <span class="text-[10px] font-mono text-slate-500">4×4 = 16</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                ${(d.chainBaseSpecs || []).map(sp => {
                                    const activeBase = curBaseId === sp.baseId;
                                    return `<button type="button" data-mode-id="${esc(sp.baseId + curVDef.suffix)}" class="bm-pill-btn ${activeBase ? 'is-active' : ''}">${esc(sp.shortBase)}</button>`;
                                }).join('')}
                            </div>
                        </div>

                        <div class="rounded-2xl border-2 ${curGroup === 'PRO_V3' ? 'border-emerald-500 bg-white shadow-sm' : 'border-slate-300 bg-white'} p-3.5 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                                    <i class="bi bi-award-fill mr-1"></i>3. Thuần Đ–T Pro V3 (0% Tổng)
                                </span>
                                <span class="text-[10px] font-mono text-slate-500">6×4 = 24</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                ${(d.proBaseSpecs || []).map(sp => {
                                    const activeBase = curBaseId === sp.baseId;
                                    return `<button type="button" data-mode-id="${esc(sp.baseId + curVDef.suffix)}" class="bm-pill-btn ${activeBase ? 'is-active' : ''}">${esc(sp.shortBase)}</button>`;
                                }).join('')}
                            </div>
                        </div>

                        <div class="rounded-2xl border-2 ${curGroup === 'LINEAR_KEEP' ? 'border-amber-500 bg-white shadow-sm' : 'border-slate-300 bg-white'} p-3.5 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[10px] font-black uppercase tracking-wider text-amber-800">
                                    <i class="bi bi-rulers mr-1"></i>4. Linear Keep (Ma Trận Đề)
                                </span>
                                <span class="text-[10px] font-mono text-slate-500">3×4 = 12</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                ${(d.linearBaseSpecs || []).map(sp => {
                                    const activeBase = curBaseId === sp.baseId;
                                    return `<button type="button" data-mode-id="${esc(sp.baseId + curVDef.suffix)}" class="bm-pill-btn ${activeBase ? 'is-active' : ''}">${esc(sp.shortBase)}</button>`;
                                }).join('')}
                            </div>
                        </div>
                    </div>

                    <!-- UNIVERSAL 4-VARIANT SELECTOR FOR ACTIVE BASE -->
                    <div class="rounded-2xl border-2 border-indigo-300 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[11px] font-black text-slate-800"><i class="bi bi-shuffle text-indigo-700 mr-1"></i>Phương án cho <b class="text-indigo-800">${esc(mode.shortBase || mode.baseName)}</b>:</span>
                            ${VARIANT_DEFS.map(v => {
                                const targetId = curBaseId + v.suffix;
                                const activeV = curVariant === v.code;
                                const pillCls = v.code === 'B'
                                    ? (activeV ? 'bg-emerald-700 text-white border-emerald-800 shadow-sm' : 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100')
                                    : (v.code === 'C'
                                        ? (activeV ? 'bg-sky-700 text-white border-sky-800 shadow-sm' : 'bg-sky-50 text-sky-900 border-sky-300 hover:bg-sky-100')
                                        : (v.code === 'A_INV'
                                            ? (activeV ? 'bg-violet-700 text-white border-violet-800 shadow-sm' : 'bg-violet-50 text-violet-900 border-violet-300 hover:bg-violet-100')
                                            : (activeV ? 'bg-slate-900 text-white border-slate-900 shadow-sm' : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200')));
                                return `<button type="button" title="${esc(v.tip)}" data-mode-id="${esc(targetId)}" class="rounded-lg border px-3 py-1.5 text-xs font-black cursor-pointer transition ${pillCls}">${esc(v.short)}</button>`;
                            }).join('')}
                        </div>
                        <span class="text-[10px] font-mono text-slate-600">B: đảo ngày A≥50s → ≤50s · C: ngược của B (≥50s)</span>
                    </div>

                    <!-- STATUS BANNER -->
                    <div class="rounded-2xl border-2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${mode.played ? 'htc-panel-emerald' : 'htc-panel-amber'}">
                        <div class="text-xs space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="font-black text-sm text-slate-900">${statusTitle}</span>
                                ${mode.isInvertedToday ? '<span class="inline-flex items-center gap-1 rounded-full bg-violet-700 text-white px-2.5 py-0.5 text-[10px] font-black"><i class="bi bi-arrow-left-right"></i> ĐÃ ĐẢO LOẠI ↔ ĐÁNH</span>' : ''}
                            </div>
                            <div class="text-slate-800 font-mono text-[11px]">
                                ${curGroup === 'LINEAR_KEEP'
                                    ? `Dàn Linear Keep: <b class="text-emerald-800">Đánh ${mode.betCount}s</b> · <b class="text-rose-800">Loại ${mode.excludedCount}s</b>${mode.isInvertedToday ? ' <span class="text-violet-800 font-bold">(đã đảo từ A sang dàn loại)</span>' : ''}`
                                    : `${mode.isInvertedToday
                                        ? `Nhóm Đầu gốc (${mode.excludedHeads.length}): <b class="text-emerald-800">${mode.excludedHeads.length ? mode.excludedHeads.join(', ') : 'Không'}</b> · Nhóm Đít gốc (${mode.excludedTails.length}): <b class="text-emerald-800">${mode.excludedTails.length ? mode.excludedTails.join(', ') : 'Không'}</b> <span class="text-violet-800 font-bold">(đã đổi thành Dàn Đánh ${mode.betCount}s)</span>`
                                        : `Đầu loại (${mode.excludedHeads.length}): <b class="text-blue-800">${mode.excludedHeads.length ? mode.excludedHeads.join(', ') : 'Không'}</b> · Đít loại (${mode.excludedTails.length}): <b class="text-purple-800">${mode.excludedTails.length ? mode.excludedTails.join(', ') : 'Không'}</b>`}
                                    ${(mode.excludedExtraNums || []).length ? ` · <span class="text-violet-800 font-bold">Cắt Bayes20: <b>${mode.excludedExtraNums.join(', ')}</b></span>` : ''}`}
                                ${mode.played ? ` · Vốn hôm nay (${fmtMultX(todayX)}): <b>${fmtM(todayStakeDisp)}</b> · Nếu trúng thu <b>${fmtM(tp?.grossM || 0)}</b>` : ''}
                            </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <button type="button" data-copy-set="bet" class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-black cursor-pointer">
                                <i class="bi bi-clipboard-check-fill"></i> Copy Dàn Đánh (${mode.betCount}s)
                            </button>
                            <button type="button" data-copy-set="alloc" class="bm-pill-btn text-xs"><i class="bi bi-cash-coin"></i> Copy Kèm Tiền (${fmtMultX(todayX)})</button>
                            <button type="button" data-copy-set="excl" class="bm-pill-btn text-xs"><i class="bi bi-clipboard-x"></i> Copy Loại (${mode.excludedCount}s)</button>
                        </div>
                    </div>
                </div>

                <!-- LIVE PRO V3 HEAD-ONLY & TAIL-ONLY 10-DIGIT RANKING STRIP -->
                <div class="px-5 sm:px-6 pt-5 bg-white grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div class="rounded-2xl border border-blue-300 bg-blue-50/40 p-3.5">
                        <div class="flex items-center justify-between gap-2 mb-2">
                            <div class="text-xs font-black text-blue-950"><i class="bi bi-arrow-up-circle-fill text-blue-700 mr-1"></i>Xếp Hạng 10 ĐẦU Pro V3 (Trái = LOẠI · Phải = GIỮ ĐÁNH)</div>
                            <span class="font-mono text-[10px] font-bold text-blue-800">Biên Đầu: ${conv.hMargin}</span>
                        </div>
                        <div class="grid grid-cols-5 sm:grid-cols-10 gap-1 font-mono text-[10px]">
                            ${headRank.map(h => {
                                const isMarked = exclHSet.has(h.digit);
                                const isEx = mode.isInvertedToday ? !isMarked : isMarked;
                                return `
                                    <div class="rounded-lg border p-1 text-center ${isEx ? 'bg-rose-50 text-rose-800 border-rose-300' : 'bg-blue-700 text-white border-blue-800 font-black'}">
                                        <div class="text-[11px] font-black">Đ${h.digit}${isEx ? '' : '★'}</div>
                                        <div class="text-[9px] ${isEx ? 'text-slate-600' : 'text-blue-100'}">${h.score > 0 ? '+' : ''}${h.score.toFixed(1)}</div>
                                        <div class="text-[8px] ${isEx ? 'text-slate-500' : 'text-amber-200'}">G${h.gapDays}</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    <div class="rounded-2xl border border-purple-300 bg-purple-50/40 p-3.5">
                        <div class="flex items-center justify-between gap-2 mb-2">
                            <div class="text-xs font-black text-purple-950"><i class="bi bi-fire text-purple-700 mr-1"></i>Xếp Hạng 10 ĐÍT Pro V3 (Trái = ĐÍT NÓNG LOẠI · Phải = ĐÍT MÁT)</div>
                            <span class="font-mono text-[10px] font-bold text-purple-800">Top3 Nóng: ${conv.top3HotT > 0 ? '+' : ''}${conv.top3HotT}%</span>
                        </div>
                        <div class="grid grid-cols-5 sm:grid-cols-10 gap-1 font-mono text-[10px]">
                            ${tailRank.map(t => {
                                const isMarked = exclTSet.has(t.digit);
                                const isEx = mode.isInvertedToday ? !isMarked : isMarked;
                                return `
                                    <div class="rounded-lg border p-1 text-center ${isEx ? 'bg-rose-50 text-rose-800 border-rose-300' : 'bg-purple-700 text-white border-purple-800 font-black'}">
                                        <div class="text-[11px] font-black">T${t.digit}${isEx ? '' : '★'}</div>
                                        <div class="text-[9px] ${isEx ? 'text-slate-600' : 'text-purple-100'}">${t.score > 0 ? '+' : ''}${t.score.toFixed(1)}</div>
                                        <div class="text-[8px] ${isEx ? 'text-slate-500' : 'text-amber-200'}">B4:${t.burst4}</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>

                <!-- SIDE-BY-SIDE NUMBER SETS -->
                <div class="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white">
                    <div class="rounded-2xl border border-rose-300 htc-panel-rose p-4 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <div class="text-xs font-black text-rose-950"><i class="bi bi-x-octagon-fill text-rose-700 mr-1"></i>Nguyên Dàn Số ĐÃ LOẠI TRỪ (${mode.excludedCount} số)</div>
                            <span class="font-mono text-[11px] font-bold text-rose-800">${mode.isInvertedToday ? 'Phần đảo loại trừ' : `${mode.excludedHeads.length} Đầu · ${mode.excludedTails.length} Đít`}${(mode.excludedExtraNums || []).length ? ` · +${mode.excludedExtraNums.length} Bayes20` : ''}</span>
                        </div>
                        ${renderNumberChips(mode.excludedNumbers, 'bg-white text-rose-800 border-rose-300')}
                    </div>

                    <div class="rounded-2xl border border-emerald-300 htc-panel-emerald p-4 space-y-2.5">
                        <div class="flex items-center justify-between flex-wrap gap-1">
                            <div class="text-xs font-black text-emerald-950"><i class="bi bi-check-circle-fill text-emerald-700 mr-1"></i>Nguyên Dàn Số ĐỂ ĐÁNH (${mode.betCount} số · Vốn ${mode.played ? fmtM(todayStakeDisp) : 'Bỏ qua'} · ${fmtMultX(todayX)})</div>
                            <span class="font-mono text-[11px] font-bold text-emerald-800">NN ${mode.randomWinRate}% · Hòa vốn 1:84 là ${mode.reqWinRate184 ?? '—'}%</span>
                        </div>
                        ${renderAllocationChips(mode, todayX)}
                    </div>
                </div>

                <!-- 10x10 MATRIX + 20Y ANALYTICS -->
                <div class="px-5 sm:px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white">
                    <div class="lg:col-span-7 rounded-2xl htc-panel-soft p-4 space-y-2">
                        <div class="text-xs font-black text-slate-900">
                            <i class="bi bi-grid-3x3-gap-fill text-indigo-700 mr-1"></i>Ma Trận 00 → 99 (${esc(mode.shortName)}): Xanh = Số Đánh (${mode.betCount}s) · Đỏ = Loại Trừ (${mode.excludedCount}s)${(mode.excludedExtraNums || []).length ? ' · Tím = Cắt Bayes20' : ''}
                        </div>
                        ${renderMatrix10x10(mode)}
                    </div>

                    <div class="lg:col-span-5 rounded-2xl htc-panel-soft p-4 space-y-3">
                        <div class="text-xs font-black text-slate-900"><i class="bi bi-graph-up-arrow text-emerald-700 mr-1"></i>Kiểm Toán 20 Năm Strict-PIT (1 Ăn 84 · Nghỉ ${capShort()})</div>
                        <div class="grid grid-cols-2 gap-2 font-mono text-[11px]">
                            <div class="rounded-xl bg-white border ${s20.roi84 >= 0 ? 'border-emerald-400' : 'border-slate-300'} p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-600 uppercase">Lãi/Lỗ &amp; ROI 1:84 (20Y)</div>
                                ${s20.playedDays === 0 && s20.raw20Y?.days > 0 ? `
                                    <div class="font-black text-amber-800">0k chơi (cắt ${capShort()})</div>
                                    <div class="text-[10px] text-rose-700 font-bold">Gốc ${s20.raw20Y.avgK}s: ${s20.raw20Y.winRate}% (z=${s20.raw20Y.zScore >= 0 ? '+' : ''}${s20.raw20Y.zScore})</div>
                                ` : `
                                    <div class="font-black ${s20.profit84M >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(s20.profit84M, true, isFixed ? state.budgetScale : 1)} (${fmtPct(s20.roi84, true)})</div>
                                    <div class="text-[10px] text-slate-700">z=${s20.zScore >= 0 ? '+' : ''}${s20.zScore} · 2026: <b class="${s26.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtPct(s26.roi84, true)}</b></div>
                                `}
                            </div>
                            <div class="rounded-xl bg-white border border-slate-300 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-slate-600 uppercase">Thắng / Thua / Kỳ Chơi (20Y)</div>
                                <div class="font-black text-slate-900">
                                    <span class="text-emerald-700">${s20.wins}W</span> / <span class="text-rose-700">${s20.losses}L</span> / <span class="text-indigo-800">${s20.playedDays}k</span>
                                </div>
                                <div class="text-[10px] text-slate-700">${s20.playedDays === 0 && s20.raw20Y?.days > 0 ? `Gốc chưa cắt: ${s20.raw20Y.wins}W/${s20.raw20Y.losses}L/${s20.raw20Y.days}k` : `Tổng ${s20.totalDays}k · Nghỉ ${capShort()}: ${s20.skippedGt75}k · Lãi: ${s20.profitableYears84}/${s20.totalYears}N`}</div>
                            </div>
                            <div class="rounded-xl bg-blue-50 border border-blue-300 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-blue-900 uppercase">ĐẦU riêng đúng / NN</div>
                                <div class="font-black ${(s20.headOnly?.liftPct || 0) >= 0 ? 'text-emerald-800' : 'text-rose-700'}">${s20.headOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-600">/ ${s20.headOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-700">Lift ${fmtPct(s20.headOnly?.liftPct || 0, true, 2)} · z=${s20.headOnly?.zScore ?? 0}</div>
                            </div>
                            <div class="rounded-xl bg-purple-50 border border-purple-300 p-2.5">
                                <div class="font-sans text-[10px] font-bold text-purple-900 uppercase">ĐÍT riêng đúng / NN</div>
                                <div class="font-black ${(s20.tailOnly?.liftPct || 0) >= 0 ? 'text-emerald-800' : 'text-rose-700'}">${s20.tailOnly?.passRate ?? 0}% <span class="text-[10px] text-slate-600">/ ${s20.tailOnly?.expectedRate ?? 0}%</span></div>
                                <div class="text-[10px] text-slate-700">Lift ${fmtPct(s20.tailOnly?.liftPct || 0, true, 2)} · z=${s20.tailOnly?.zScore ?? 0}</div>
                            </div>
                        </div>

                        ${renderBreakEvenPanel(mode, s20)}

                        <div class="rounded-xl border border-slate-300 bg-white p-3">
                            <div class="text-[10px] font-black uppercase text-slate-700 mb-1.5">Mốc Hòa Vốn Toán Học Thuần Đầu–Đít (1 Ăn 84)</div>
                            <table class="htc-clean-table w-full text-[10px] font-mono border-collapse">
                                <thead>
                                    <tr>
                                        <th class="py-1 text-left font-sans">Mức loại</th>
                                        <th class="py-1 text-center">Đánh</th>
                                        <th class="py-1 text-right">Cần thắng</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${(d.breakevenTable || []).map(r => `
                                        <tr>
                                            <td class="py-1 font-sans text-slate-800">${esc(r.label)}</td>
                                            <td class="py-1 text-center font-bold text-slate-800">${r.remaining}s</td>
                                            <td class="py-1 text-right font-black text-indigo-800">&ge;${r.reqWinPct}%</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- UNIFIED 56-MODE COMPARISON TABLE WITH 4 GROUP FILTER TABS -->
                <div class="border-t border-slate-300 bg-white">
                    <div class="px-5 py-3 bg-indigo-50 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2.5 text-xs font-black text-indigo-950">
                        <div>
                            <i class="bi bi-table text-indigo-700 mr-1"></i>Bảng So Sánh ${allCompRows.length} Chế Độ (${d.allBaseSpecs?.length || 18} Dạng × A · A' · B ≤50s · C ≥50s) — 20 Năm Strict PIT · Nghỉ ${capShort()}
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            ${[
                                ['ANTI_HIGH_K', `🔥 K-Lớn Trúng Thấp (${compGroupCounts.ANTI_HIGH_K})`],
                                ['CHAIN', `🔗 Chuỗi 3–6N (${compGroupCounts.CHAIN})`],
                                ['PRO_V3', `🏆 Pro V3 (${compGroupCounts.PRO_V3})`],
                                ['LINEAR_KEEP', `📐 Linear Keep (${compGroupCounts.LINEAR_KEEP})`],
                                ['ALL', `📋 Tất cả (${compGroupCounts.ALL})`]
                            ].map(([gk, glbl]) => `
                                <button type="button" data-comp-group="${gk}" class="rounded-lg border px-2.5 py-1 text-[11px] font-black cursor-pointer transition ${state.compGroupFilter === gk ? 'bg-indigo-700 text-white border-indigo-800' : 'bg-white text-slate-800 border-slate-300 hover:bg-indigo-100'}">${glbl}</button>
                            `).join('')}
                        </div>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar">
                        <table class="htc-clean-table bm-table w-full text-left border-collapse text-xs">
                            <thead>
                                <tr>
                                    <th class="py-2 pl-4 pr-2">Dạng &amp; Phương Án</th>
                                    <th class="py-2 px-2 text-center">Thắng / Thua / Kỳ Chơi</th>
                                    <th class="py-2 px-2 text-center">Đúng vs NN (z)</th>
                                    <th class="py-2 px-2 text-right">20Y Lãi / ROI (1:84)</th>
                                    <th class="py-2 px-2 text-center">Đang Chuỗi</th>
                                    <th class="py-2 px-2 text-center">Thắng Max / Thua Max</th>
                                    <th class="py-2 px-2 text-center">Chuỗi ≥2N (W / L)</th>
                                    <th class="py-2 px-2 text-center">Hệ số bù x (Hòa / Lãi1N)</th>
                                    <th class="py-2 pl-2 pr-4 text-right">2026 (1:84)</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${compRows.map((row, idx) => {
                                    const a = row.stats20Y || {}, b = row.stats2026 || {}, st = a.streaks || {};
                                    const raw = a.raw20Y || {};
                                    const wGte2 = countRunsGte2(st.winHistogram);
                                    const lGte2 = countRunsGte2(st.lossHistogram);
                                    const hasPlayed = (a.playedDays || 0) > 0;
                                    const kAvg = Math.max(1, Math.min(83, Math.round(Number(a.avgPlayNums) || 40)));
                                    const xBe = hasPlayed ? (kAvg / (PAYOUT_84 - kAvg)) : Infinity;
                                    const xWin1 = hasPlayed ? (PAYOUT_84 / (PAYOUT_84 - kAvg)) : Infinity;
                                    const isSel = row.id === state.activeMode;
                                    const isGroupStart = idx % 4 === 0 && idx > 0;
                                    const rSc = row.sizing === 'FIXED_BUDGET' ? state.budgetScale : 1.0;
                                    const vCls = row.variant === 'B' ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                        : (row.variant === 'C' ? 'bg-sky-100 text-sky-900 border border-sky-300'
                                            : (row.variant === 'A_INV' ? 'bg-violet-100 text-violet-900 border border-violet-300' : 'bg-slate-200 text-slate-900 border border-slate-300'));
                                    const gTag = row.group === 'ANTI_HIGH_K' ? 'bg-rose-100 text-rose-900' : (row.group === 'PRO_V3' ? 'bg-emerald-100 text-emerald-900' : (row.group === 'LINEAR_KEEP' ? 'bg-amber-100 text-amber-900' : 'bg-indigo-100 text-indigo-900'));
                                    return `
                                        <tr data-mode-id="${esc(row.id)}" class="cursor-pointer transition ${isGroupStart ? 'border-t-2 border-slate-400' : ''} ${isSel ? 'ring-2 ring-inset ring-indigo-600 font-semibold' : ''}">
                                            <td class="py-2 pl-4 pr-2 whitespace-nowrap">
                                                <div class="flex items-center gap-1.5">
                                                    <span class="rounded px-1.5 py-0.5 text-[10px] font-black ${vCls}">${esc(row.variantBadge)}</span>
                                                    ${state.compGroupFilter === 'ALL' ? `<span class="rounded px-1 py-0.2 text-[9px] font-black ${gTag}">${row.group === 'ANTI_HIGH_K' ? 'K-LỚN' : (row.group === 'PRO_V3' ? 'PRO V3' : (row.group === 'LINEAR_KEEP' ? 'LINEAR' : 'CHUỖI'))}</span>` : ''}
                                                    <span class="font-black text-slate-900">${isSel ? '▶ ' : ''}${esc(row.shortBase || row.baseName)}</span>
                                                </div>
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasPlayed ? `
                                                    <div>
                                                        <b class="text-emerald-700">${a.wins}W</b>
                                                        <span class="text-slate-400">/</span>
                                                        <b class="text-rose-700">${a.losses}L</b>
                                                        <span class="text-slate-400">trên</span>
                                                        <b>${a.playedDays}k</b>
                                                    </div>
                                                    <div class="text-[10px] text-slate-600">TB ${a.avgPlayNums}s · <span class="text-amber-800">Bỏ ${a.skippedGt75}k</span></div>
                                                ` : `
                                                    <div class="text-amber-800 font-bold">0k chơi (Bỏ ${a.skippedGt75}k)</div>
                                                    ${raw.days > 0 ? `<div class="text-[10px] text-slate-600">Gốc TB ${raw.avgK}s (${raw.days}k)</div>` : ''}
                                                `}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasPlayed ? `
                                                    ${a.winRate}% <span class="text-slate-500">/ ${a.expectedWinRate}%</span>
                                                    <b class="${a.zScore >= 1.5 ? 'text-emerald-700' : (a.zScore <= -1.5 ? 'text-rose-700' : 'text-slate-700')}">(${a.zScore >= 0 ? '+' : ''}${a.zScore})</b>
                                                ` : (raw.days > 0 ? `
                                                    <span class="text-[10px] text-slate-500">Gốc:</span> ${raw.winRate}% <span class="text-slate-500">/ ${raw.avgK}%</span>
                                                    <b class="${raw.zScore <= -1.5 ? 'text-rose-700' : (raw.zScore >= 1.5 ? 'text-emerald-700' : 'text-slate-700')}">(${raw.zScore >= 0 ? '+' : ''}${raw.zScore})</b>
                                                ` : '—')}
                                            </td>
                                            <td class="py-2 px-2 text-right font-mono font-black ${!hasPlayed ? 'text-slate-500' : (a.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700')}">
                                                ${hasPlayed ? `${fmtM(a.profit84M, true, rSc)} (${fmtPct(a.roi84, true)})` : `<span class="text-[10px] font-bold">Nghỉ ${capShort()}</span>`}
                                            </td>
                                            <td class="py-2 px-2 text-center whitespace-nowrap">${hasPlayed ? renderStreakBadge(st) : '<span class="text-slate-400">—</span>'}</td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasPlayed ? `
                                                    <b class="text-emerald-700">${st.maxWinStreak ?? a.maxWinStreak}W</b>
                                                    <span class="text-slate-400">/</span>
                                                    <b class="text-rose-700">${st.maxLossStreak ?? a.maxLossStreak}L</b>
                                                    <span class="text-[10px] text-slate-600">· ${a.profitableYears84}/${a.totalYears}N</span>
                                                ` : '<span class="text-slate-400">—</span>'}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasPlayed ? `<b class="text-emerald-700">${wGte2}</b><span class="text-slate-400">/</span><b class="text-rose-700">${lGte2}</b>` : '<span class="text-slate-400">—</span>'}
                                            </td>
                                            <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                                ${hasPlayed ? `<b class="${xBe <= 1.2 ? 'text-emerald-700' : (xBe >= 3 ? 'text-rose-700' : 'text-indigo-800')}">${fmtMultX(xBe)}</b><span class="text-slate-400">/</span><span class="text-slate-700">${fmtMultX(xWin1)}</span>` : '<span class="text-slate-400">—</span>'}
                                            </td>
                                            <td class="py-2 pl-2 pr-4 text-right font-mono font-black ${!hasPlayed || (b.playedDays || 0) === 0 ? 'text-slate-500' : (b.roi84 >= 0 ? 'text-emerald-700' : 'text-rose-700')}">
                                                ${(b.playedDays || 0) > 0 ? fmtPct(b.roi84, true) : '—'}
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="px-5 py-3 bg-amber-50 border-t border-amber-300 text-[11px] text-amber-950 leading-relaxed">
                    <i class="bi bi-shield-exclamation text-amber-800 mr-1"></i>
                    <strong>Kết Luận Khoa Học Minh Bạch (Strict PIT 20 Năm):</strong> ${esc(d.honestNote)}
                </div>
            </section>
        `;
    }

    function renderStreakAndRecoverySection(d, activeSim) {
        const mode = d.today?.modes?.[state.activeMode];
        if (!mode) return '';
        const s20 = mode.stats20Y || {};
        const st = s20.streaks || {};
        const audit = st.recoveryAudit || {};
        const simSum = activeSim?.summary || {};
        const tp = activeSim?.todayPlan;
        const isFixed = mode.sizing === 'FIXED_BUDGET';
        const sc = isFixed ? state.budgetScale : 1.0;

        const buckets = [['1', '1k'], ['2', '2k'], ['3', '3k'], ['4', '4k'], ['5', '5k'], ['6_10', '6–10k'], ['11+', '11+k']];
        const wHist = st.winHistogram || {};
        const lHist = st.lossHistogram || {};
        const maxWVal = Math.max(1, ...buckets.map(([k]) => wHist[k] || 0));
        const maxLVal = Math.max(1, ...buckets.map(([k]) => lHist[k] || 0));
        const wGte2Count = countRunsGte2(wHist);
        const lGte2Count = countRunsGte2(lHist);
        const wGte2Pct = st.totalWinRuns ? ((wGte2Count / st.totalWinRuns) * 100).toFixed(1) : '0.0';
        const lGte2Pct = st.totalLossRuns ? ((lGte2Count / st.totalLossRuns) * 100).toFixed(1) : '0.0';
        const condRows = st.conditionalWinAfterLoss || [];

        const Lprev = Math.max(0, Number(state.recLossM) || 0);
        const targetPi = Math.max(0, Number(state.recTargetM) || 0);
        const Kt = Math.max(0, Math.min(100, Math.round(Number(state.recK) || 0)));
        const maxSteps = Math.max(0, Math.min(12, Math.round(Number(state.recMaxSteps) || 0)));

        const canRecoverToday = Kt >= 1 && Kt < getMaxExcl();
        const margin = canRecoverToday ? (PAYOUT_84 - Kt) : 0;
        const blowupFactor = canRecoverToday ? (PAYOUT_84 / margin) : Infinity;
        const needProfit = Lprev + targetPi;
        let xToday = 0;
        if (canRecoverToday) {
            if (needProfit > 0) {
                const rawX = needProfit / margin;
                xToday = state.recMin1x ? Math.max(1.0, rawX) : Math.max(0.1, rawX);
            } else {
                xToday = 1.0;
            }
        }
        const stakeTodayM = canRecoverToday ? (Kt * xToday) : 0;
        const grossPayoutM = canRecoverToday ? (PAYOUT_84 * xToday) : 0;
        const netAfterPrevM = canRecoverToday ? (grossPayoutM - stakeTodayM - Lprev) : 0;

        const displaySteps = maxSteps > 0 ? maxSteps : 6;
        const ladder = [];
        if (canRecoverToday) {
            let cumLoss = Lprev;
            for (let step = 1; step <= displaySteps; step++) {
                const effGoal = cumLoss + targetPi;
                const rawX = effGoal > 0 ? (effGoal / margin) : 1.0;
                const x = state.recMin1x ? Math.max(1.0, rawX) : (effGoal > 0 ? Math.max(0.1, rawX) : 1.0);
                const sDay = Kt * x;
                const gross = PAYOUT_84 * x;
                const netWin = gross - sDay - cumLoss;
                const nextCumLoss = cumLoss + sDay;
                ladder.push({ step, startLoss: cumLoss, u: x, sDay, gross, netWin, nextCumLoss });
                cumLoss = nextCumLoss;
            }
        }

        const isAuto = state.stakingPolicy === 'AUTO_REC';

        return `
            <section class="bm-card htc-light-card overflow-hidden border-2 border-indigo-300">
                <div class="p-5 sm:p-6 bg-indigo-50/70 border-b border-indigo-200">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1.5 rounded-full bg-rose-700 px-3 py-0.5 text-[10px] font-black uppercase text-white">
                                <i class="bi bi-activity"></i> PHÂN TÍCH CHUỖI THẮNG / THUA &amp; TỰ ĐỘNG BÙ VỐN x_t (1 ĂN 84)
                            </span>
                            <h2 class="mt-1.5 text-lg sm:text-xl font-black text-slate-900">
                                Chuỗi Thắng–Thua 20 Năm &amp; Bộ Tính Tăng Tỷ Lệ Đánh x_t — <span class="text-indigo-700">${esc(mode.shortName)}</span>
                            </h2>
                            <p class="text-xs text-slate-700 mt-0.5">
                                Đo chuỗi thắng/thua ≥ 2 ngày liên tiếp, tự động áp dụng hệ số bù vốn <b>x_t</b> sau mọi ngày thua và đồng bộ thẳng vào <b>Nhật Ký Đối Soát + Dự Đoán Ngày Hiện Tại</b>.
                            </p>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                            ${renderStreakBadge(st)}
                            ${st.currentStart ? `<span class="font-mono text-[11px] font-bold text-slate-700">từ ${fmtIsoVi(st.currentStart)}</span>` : ''}
                        </div>
                    </div>
                </div>

                <!-- 4 STREAK KPI CARDS (HIGH CONTRAST LIGHT) -->
                <div class="p-5 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div class="rounded-2xl p-3.5 ${st.currentType === 'W' ? 'htc-panel-emerald' : 'htc-panel-rose'}">
                        <div class="text-[10px] font-black uppercase text-slate-700">Chuỗi Hiện Tại (Gốc 20Y / Bộ Lọc)</div>
                        <div class="mt-1 font-mono text-xl font-black ${st.currentType === 'W' ? 'text-emerald-800' : 'text-rose-800'}">
                            ${st.currentType === 'W' ? `THẮNG ${st.currentLen} kỳ` : (st.currentType === 'L' ? `THUA ${st.currentLen} kỳ` : 'Chưa có')}
                        </div>
                        <div class="mt-1 text-[11px] text-slate-800 font-mono space-y-0.5">
                            <div>
                                ${simSum.recCumLossM > 0
                                    ? `Lỗ đang chờ bù (${isAuto ? 'Tự động x_t' : 'Đều 1×'}): <b class="text-rose-700">-${fmtM(simSum.recCumLossM)}</b> (bước ${simSum.recStep})`
                                    : (st.currentType === 'L' ? `Lỗ chuỗi gốc: <b class="text-rose-700">-${fmtM(st.currentLossRunStakeM, false, sc)}</b>` : `Bắt đầu từ: <b>${fmtIsoVi(st.currentStart)}</b>`)}
                            </div>
                            <div class="text-[10px]">
                                20Y: <b class="text-emerald-800">${s20.wins ?? 0}W</b> / <b class="text-rose-800">${s20.losses ?? 0}L</b> / <b>${s20.playedDays ?? 0}k</b>
                            </div>
                        </div>
                    </div>

                    <div class="rounded-2xl htc-panel-emerald p-3.5">
                        <div class="text-[10px] font-black uppercase text-emerald-900">Chuỗi Thắng Dài Nhất &amp; ≥ 2 Ngày</div>
                        <div class="mt-1 font-mono text-xl font-black text-emerald-800">${st.maxWinStreak ?? 0} kỳ liên tiếp</div>
                        <div class="mt-1 text-[10px] text-slate-800 font-mono leading-snug">
                            Tổng thắng: <b class="text-emerald-800">${s20.wins ?? 0}/${s20.playedDays ?? 0}k</b> (${s20.winRate ?? 0}%)<br>
                            Chuỗi &ge;2N: <b class="text-emerald-800">${wGte2Count}/${st.totalWinRuns ?? 0}</b> (${wGte2Pct}%) · TB: <b>${st.avgWinStreak ?? 0}k</b><br>
                            Mốc max: ${fmtRangeVi(st.maxWinRange)}
                        </div>
                    </div>

                    <div class="rounded-2xl htc-panel-rose p-3.5">
                        <div class="text-[10px] font-black uppercase text-rose-900">Chuỗi Thua Dài Nhất &amp; ≥ 2 Ngày</div>
                        <div class="mt-1 font-mono text-xl font-black text-rose-800">${st.maxLossStreak ?? 0} kỳ liên tiếp</div>
                        <div class="mt-1 text-[10px] text-slate-800 font-mono leading-snug">
                            Tổng thua: <b class="text-rose-800">${s20.losses ?? 0}/${s20.playedDays ?? 0}k</b> (${(100 - (s20.winRate ?? 0)).toFixed(1)}%)<br>
                            Chuỗi &ge;2N: <b class="text-rose-800">${lGte2Count}/${st.totalLossRuns ?? 0}</b> (${lGte2Pct}%) · TB: <b>${st.avgLossStreak ?? 0}k</b><br>
                            Mốc max: ${fmtRangeVi(st.maxLossRange)}
                        </div>
                    </div>

                    <div class="rounded-2xl htc-panel-indigo p-3.5">
                        <div class="text-[10px] font-black uppercase text-indigo-900">Kiểm Định Gỡ 20Y (1:84)</div>
                        <div class="mt-1 font-mono text-sm font-black ${audit.cap4Roi84 >= 0 ? 'text-emerald-800' : 'text-rose-800'}">
                            Trần 4 bước: ROI ${fmtPct(audit.cap4Roi84, true)}
                        </div>
                        <div class="mt-1 text-[10px] text-slate-800 font-mono leading-snug">
                            Chốt lãi: <b class="text-emerald-800">${audit.cap4CyclesWon ?? 0}</b> · Cắt lỗ: <b class="text-rose-700">${audit.cap4CyclesStop ?? 0}</b><br>
                            Không trần (${audit.uncapMaxStep ?? 0} bước): <b class="text-amber-900">${fmtM(audit.uncapMaxCycleExpM || 0)}</b>
                        </div>
                    </div>
                </div>

                <!-- STREAK HISTOGRAMS + CONDITIONAL P(WIN | LOSS L) -->
                <div class="px-5 pb-5 bg-white grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div class="lg:col-span-6 rounded-2xl htc-panel-soft p-4 space-y-3">
                        <div class="text-xs font-black text-slate-900">
                            <i class="bi bi-bar-chart-fill text-indigo-700 mr-1"></i>Phân Phối Độ Dài Chuỗi Thắng &amp; Chuỗi Thua (2007–2026)
                        </div>
                        <div class="grid grid-cols-2 gap-3 text-[11px] font-mono">
                            <div class="space-y-1.5">
                                <div class="font-sans text-[10px] font-black uppercase text-emerald-800">Chuỗi Thắng (${st.totalWinRuns ?? 0} lần · ${s20.wins ?? 0}/${s20.playedDays ?? 0} kỳ)</div>
                                ${buckets.map(([k, lbl]) => {
                                    const v = wHist[k] || 0;
                                    const wPct = Math.round((v / maxWVal) * 100);
                                    return `
                                        <div class="flex items-center gap-1.5">
                                            <span class="w-10 text-slate-700 font-bold text-right">${lbl}</span>
                                            <div class="flex-1 h-4 bg-white rounded border border-slate-300 overflow-hidden">
                                                <div class="h-full bg-emerald-600" style="width:${wPct}%"></div>
                                            </div>
                                            <span class="w-9 font-black text-slate-900 text-right">${v}</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                            <div class="space-y-1.5">
                                <div class="font-sans text-[10px] font-black uppercase text-rose-800">Chuỗi Thua (${st.totalLossRuns ?? 0} lần · ${s20.losses ?? 0}/${s20.playedDays ?? 0} kỳ)</div>
                                ${buckets.map(([k, lbl]) => {
                                    const v = lHist[k] || 0;
                                    const wPct = Math.round((v / maxLVal) * 100);
                                    return `
                                        <div class="flex items-center gap-1.5">
                                            <span class="w-10 text-slate-700 font-bold text-right">${lbl}</span>
                                            <div class="flex-1 h-4 bg-white rounded border border-slate-300 overflow-hidden">
                                                <div class="h-full bg-rose-600" style="width:${wPct}%"></div>
                                            </div>
                                            <span class="w-9 font-black text-slate-900 text-right">${v}</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    </div>

                    <div class="lg:col-span-6 rounded-2xl htc-panel-soft p-4 space-y-2.5">
                        <div class="text-xs font-black text-slate-900">
                            <i class="bi bi-percent text-emerald-700 mr-1"></i>Xác Suất Thắng Kỳ Tiếp Theo Khi Đang Thua L Kỳ Liên Tiếp
                        </div>
                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="htc-clean-table w-full text-center border-collapse font-mono text-[11px] rounded-xl overflow-hidden border border-slate-300">
                                <thead>
                                    <tr>
                                        <th class="py-1.5 px-2 text-left font-sans text-[10px]">Đang thua</th>
                                        <th class="py-1.5 px-2">Số mẫu</th>
                                        <th class="py-1.5 px-2">Thắng thực tế</th>
                                        <th class="py-1.5 px-2">NN lý thuyết</th>
                                        <th class="py-1.5 px-2 text-right">Chênh lệch</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${condRows.length ? condRows.map(c => {
                                        const diff = Number((c.winRate - c.expRate).toFixed(1));
                                        return `
                                            <tr>
                                                <td class="py-1.5 px-2 text-left font-bold text-slate-900">${c.afterL === 0 ? 'Sau khi Thắng (0L)' : (c.afterL >= 7 ? '≥ 7 kỳ thua' : `Thua ${c.afterL} kỳ`)}</td>
                                                <td class="py-1.5 px-2 text-slate-700">${c.samples}</td>
                                                <td class="py-1.5 px-2 font-black text-slate-950">${c.winRate.toFixed(1)}%</td>
                                                <td class="py-1.5 px-2 text-slate-600">${c.expRate.toFixed(1)}%</td>
                                                <td class="py-1.5 px-2 text-right font-black ${diff >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%</td>
                                            </tr>
                                        `;
                                    }).join('') : '<tr><td colspan="5" class="py-3 text-slate-600 italic">Chưa đủ mẫu thống kê</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- CLEAN HIGH-CONTRAST LIGHT RECOVERY PLANNER (AUTO-SYNCED TO LEDGER!) -->
                <div class="p-5 sm:p-6 bg-slate-50 border-t-2 border-indigo-200 space-y-4 text-slate-900">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="inline-flex items-center gap-1.5 rounded-full bg-indigo-700 px-3 py-0.5 text-[10px] font-black uppercase text-white">
                                    <i class="bi bi-calculator-fill"></i> TỰ ĐỘNG BÙ VỐN CHUỖI THUA · 1 ĂN 84
                                </span>
                                <span class="inline-flex items-center gap-1 rounded-full ${isAuto ? 'bg-emerald-100 text-emerald-900 border border-emerald-400' : 'bg-slate-200 text-slate-800 border border-slate-300'} px-2.5 py-0.5 text-[10px] font-black">
                                    ${isAuto ? '✓ ĐANG ÁP DỤNG VÀO NHẬT KÝ ĐỐI SOÁT' : 'CHỈ XEM MÔ PHỎNG (NHẬT KÝ ĐANG 1×)'}
                                </span>
                            </div>
                            <h3 class="mt-1.5 text-base sm:text-lg font-black text-slate-950">
                                Hệ Số Tăng Tỷ Lệ Đánh <span class="font-mono text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded">x_t = (L_lỗ + π) / (84 − K_t)</span> (Lần Mức Gốc 1M/Số)
                            </h3>
                            <p class="text-[11px] text-slate-700 mt-1">
                                Bất cứ khi nào hôm trước thua để lại lỗ lũy kế <b>L_lỗ</b>, hệ thống tự động tính hệ số <b>x_t</b> cho ngày tiếp theo (cược <b>u_t = x_t × 1M/số</b>, tổng vốn <b>S_t = K_t × u_t</b>) và <b>ghi thẳng vào từng ngày trong Nhật Ký Đối Soát</b>.
                            </p>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <div class="inline-flex rounded-xl border-2 border-indigo-300 bg-white p-1 text-xs font-black">
                                <button type="button" data-staking-policy="AUTO_REC" class="rounded-lg px-3 py-1.5 cursor-pointer transition ${isAuto ? 'bg-indigo-700 text-white' : 'text-slate-700 hover:bg-slate-100'}">🔄 Tự động bù x_t</button>
                                <button type="button" data-staking-policy="FLAT" class="rounded-lg px-3 py-1.5 cursor-pointer transition ${!isAuto ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}">📏 Đều tay 1× gốc</button>
                            </div>
                            <button type="button" id="btnHtcRecReset" class="rounded-xl border border-slate-400 bg-white hover:bg-slate-100 px-3 py-2 text-[11px] font-black text-slate-800 cursor-pointer">
                                <i class="bi bi-arrow-counterclockwise mr-1"></i>Đồng bộ thực tế
                            </button>
                        </div>
                    </div>

                    <!-- Controls: Explicit crisp light boxes -->
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div class="rounded-2xl bg-white border-2 border-slate-300 p-3.5 space-y-1.5">
                            <label class="block text-[10px] font-black uppercase text-slate-700">Tổng lỗ đang chờ bù L_lỗ (Triệu)</label>
                            <input type="number" step="0.5" min="0" id="htcRecLoss" value="${Lprev}" class="htc-light-input w-full rounded-xl px-3 py-2 font-mono font-black text-base">
                            <div class="text-[10px] text-slate-700">
                                Thực tế cuối kỳ (${esc(mode.shortName)}): <b class="${simSum.recCumLossM > 0 ? 'text-rose-700' : 'text-emerald-700'}">${simSum.recCumLossM > 0 ? `-${fmtM(simSum.recCumLossM)} (bước ${simSum.recStep})` : '0M (Sạch lỗ)'}</b>
                            </div>
                        </div>

                        <div class="rounded-2xl bg-white border-2 border-slate-300 p-3.5 space-y-1.5">
                            <label class="block text-[10px] font-black uppercase text-slate-700">Mục tiêu lãi khi bù trúng +π (Triệu)</label>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <input type="number" step="0.5" min="0" id="htcRecTarget" value="${targetPi}" class="htc-light-input w-20 rounded-xl px-2.5 py-1.5 font-mono font-black text-sm">
                                <div class="flex flex-wrap gap-1">
                                    ${[[0, 'Hòa vốn'], [canRecoverToday ? margin : 20, `Lãi 1N (+${canRecoverToday ? margin : 20}M)`], [2, '+2M'], [5, '+5M'], [10, '+10M']].map(([v, lbl]) => `
                                        <button type="button" data-rec-target="${v}" class="rounded-lg border px-2 py-1 text-[10px] font-black cursor-pointer ${targetPi === v ? 'bg-emerald-700 text-white border-emerald-800' : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'}">${lbl}</button>
                                    `).join('')}
                                </div>
                            </div>
                        </div>

                        <div class="rounded-2xl bg-white border-2 border-slate-300 p-3.5 space-y-1.5">
                            <label class="block text-[10px] font-black uppercase text-slate-700">Số đánh kỳ tới K_t (Hôm nay: ${mode.betCount}s)</label>
                            <input type="number" step="1" min="1" max="100" id="htcRecK" value="${Kt}" class="htc-light-input w-full rounded-xl px-3 py-2 font-mono font-black text-base">
                            <div class="text-[10px] text-slate-700">
                                Hệ số phình vốn 84/(84−K): <b class="${blowupFactor > 6 ? 'text-rose-700' : (blowupFactor > 3 ? 'text-amber-700' : 'text-emerald-700')}">${Number.isFinite(blowupFactor) ? `${blowupFactor.toFixed(2)}× / bước` : '∞ (BỎ ≥84)'}</b>
                            </div>
                        </div>

                        <div class="rounded-2xl bg-white border-2 border-slate-300 p-3.5 space-y-1.5">
                            <label class="block text-[10px] font-black uppercase text-slate-700">Quy tắc tự động (Áp dụng Nhật Ký)</label>
                            <div class="flex flex-wrap gap-1">
                                ${[[3, '3 bước'], [4, '4 bước'], [5, '5 bước'], [6, '6 bước'], [0, 'Không trần']].map(([n, lbl]) => `
                                    <button type="button" data-rec-steps="${n}" class="rounded-lg border px-2 py-1 font-mono text-[10px] font-black cursor-pointer ${maxSteps === n ? 'bg-amber-600 text-white border-amber-700' : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'}">${lbl}</button>
                                `).join('')}
                            </div>
                            <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer pt-1">
                                <input type="checkbox" id="chkHtcMin1x" ${state.recMin1x ? 'checked' : ''} class="rounded border-slate-400">
                                <span>Giữ tối thiểu <b>1.00×</b> gốc (không hạ &lt;1M/số)</span>
                            </label>
                        </div>
                    </div>

                    <!-- 4 Output Cards: Ultra-High Contrast Light -->
                    ${!canRecoverToday ? `
                        <div class="rounded-2xl border-2 border-rose-400 htc-panel-rose p-4 text-xs">
                            <strong class="text-sm text-rose-900"><i class="bi bi-slash-circle-fill mr-1"></i>K_t = ${Kt} số (${capSkipTxt()} hoặc = 0) — NGHỈ KỲ NÀY!</strong>
                            <p class="mt-1 text-slate-800">Quy tắc ${capRuleTxt()}. Hệ thống giữ nguyên số lỗ <b>${fmtM(Lprev)}</b> và tự động tính lại hệ số <b>x_t</b> ngay khi có ngày tiếp theo K &lt; 84.</p>
                        </div>
                    ` : `
                        ${Kt > 70 ? `
                            <div class="rounded-xl border-2 border-amber-400 htc-panel-amber px-4 py-2.5 text-xs">
                                <i class="bi bi-exclamation-triangle-fill text-amber-800 mr-1"></i>
                                <strong>Lưu ý K_t = ${Kt} &gt; 70 (hệ số phình ${blowupFactor.toFixed(2)}×/bước):</strong> Vốn gấp thếp tăng rất nhanh ở vùng K sát 84; nên đặt trần 3–5 bước để tránh rủi ro vốn lớn.
                            </div>
                        ` : ''}

                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
                            <div class="rounded-2xl htc-panel-emerald p-3.5">
                                <div class="font-sans text-[10px] font-black uppercase text-emerald-900">Tăng Tỷ Lệ Đánh Hôm Sau (x_t)</div>
                                <div class="mt-1 text-xl font-black text-emerald-800">${fmtMultX(xToday)} <span class="text-xs font-bold text-slate-800">(${fmtM(xToday)}/số)</span></div>
                                <div class="text-[10px] text-slate-700 mt-0.5">${needProfit === 0 ? 'Chưa có lỗ → vào gốc 1.00×' : `(${fmtM(Lprev)} + ${fmtM(targetPi)}) / (84 − ${Kt})`}</div>
                            </div>
                            <div class="rounded-2xl htc-panel-sky p-3.5">
                                <div class="font-sans text-[10px] font-black uppercase text-sky-900">Tổng Vốn Ngày Tiếp Theo (S_t)</div>
                                <div class="mt-1 text-xl font-black text-sky-900">${fmtM(stakeTodayM)}</div>
                                <div class="text-[10px] text-slate-700 mt-0.5">${Kt} số × ${fmtM(xToday)}/số</div>
                            </div>
                            <div class="rounded-2xl htc-panel-amber p-3.5">
                                <div class="font-sans text-[10px] font-black uppercase text-amber-900">Nếu TRÚNG → Bù Xong Còn</div>
                                <div class="mt-1 text-xl font-black text-emerald-800">${fmtM(netAfterPrevM, true)}</div>
                                <div class="text-[10px] text-slate-800 mt-0.5">Thu ${fmtM(grossPayoutM)} − Vốn ${fmtM(stakeTodayM)} − Lỗ ${fmtM(Lprev)}</div>
                            </div>
                            <div class="rounded-2xl htc-panel-rose p-3.5">
                                <div class="font-sans text-[10px] font-black uppercase text-rose-900">Nếu TRƯỢT → Tổng Lỗ Mới</div>
                                <div class="mt-1 text-xl font-black text-rose-800">-${fmtM(Lprev + stakeTodayM)}</div>
                                <div class="text-[10px] text-slate-800 mt-0.5">Bước tiếp cần nhân ~<b>${blowupFactor.toFixed(2)}×</b></div>
                            </div>
                        </div>

                        <!-- Multi-step ladder (Crisp Light Table) -->
                        <div class="rounded-2xl border border-slate-300 bg-white overflow-hidden">
                            <div class="px-4 py-2.5 bg-indigo-50 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs font-black text-indigo-950">
                                <span><i class="bi bi-list-ol mr-1 text-indigo-700"></i>Bảng Hệ Số Bù Vốn ${displaySteps} Bước Tiếp Theo (K_t = ${Kt}s · Mục tiêu ${targetPi === 0 ? 'Hòa vốn' : `+${fmtM(targetPi)}`})</span>
                                <span class="font-mono text-amber-900">XS trượt cả ${displaySteps} bước (NN): ${(Math.pow(1 - Kt / 100, displaySteps) * 100).toFixed(2)}%</span>
                            </div>
                            <div class="overflow-x-auto custom-scrollbar">
                                <table class="htc-clean-table w-full text-right border-collapse font-mono text-xs">
                                    <thead>
                                        <tr>
                                            <th class="py-2 pl-4 pr-2 text-left font-sans">Bước</th>
                                            <th class="py-2 px-2">Lỗ trước bước</th>
                                            <th class="py-2 px-2">Tăng đánh (× gốc)</th>
                                            <th class="py-2 px-2">Tổng vốn ngày (S_t)</th>
                                            <th class="py-2 px-2">Nếu TRÚNG → Lãi ròng</th>
                                            <th class="py-2 pl-2 pr-4">Nếu TRƯỢT → Lỗ mới</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${ladder.map(row => `
                                            <tr>
                                                <td class="py-2 pl-4 pr-2 text-left font-black text-indigo-800">Bước ${row.step}</td>
                                                <td class="py-2 px-2 text-slate-800">${fmtM(row.startLoss)}</td>
                                                <td class="py-2 px-2 font-black text-emerald-800">${fmtMultX(row.u)} <span class="text-[10px] font-semibold text-slate-600">(${fmtM(row.u)}/s)</span></td>
                                                <td class="py-2 px-2 font-black text-sky-900">${fmtM(row.sDay)}</td>
                                                <td class="py-2 px-2 font-black text-emerald-700">${fmtM(row.netWin, true)}</td>
                                                <td class="py-2 pl-2 pr-4 font-bold text-rose-700">-${fmtM(row.nextCumLoss)}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    `}
                </div>
            </section>
        `;
    }

    function renderBelowBreakevenSection(d) {
        const byLen = d.today?.liveChainsByLength || [];
        const filteredTiers = state.belowLenFilter === 'ALL' ? byLen : byLen.filter(t => String(t.L) === state.belowLenFilter);

        const renderSideMatrix = (sideObj, breakevenPct, minSamples) => {
            const digits = sideObj.digits || [];
            const shown = state.belowOnlyBelow ? digits.filter(x => !x.meetsBreakeven) : digits;
            return `
                <div class="rounded-xl border border-slate-300 bg-white overflow-hidden">
                    <div class="px-3.5 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                        <div>
                            <span class="rounded px-1.5 py-0.5 text-[10px] font-black mr-1.5 ${sideObj.side === 'HEAD' ? 'bg-blue-100 text-blue-900' : 'bg-purple-100 text-purple-900'}">${esc(sideObj.sideLabel.toUpperCase())}</span>
                            <span class="font-mono font-black text-slate-900">${esc(sideObj.prefix)} → ?</span>
                        </div>
                        <span class="font-mono text-[11px] text-slate-600">Tổng: <b>${sideObj.total}</b> lần ${!sideObj.enoughSamples ? `<span class="text-amber-700 font-bold">(&lt;${minSamples})</span>` : ''}</span>
                    </div>
                    ${sideObj.total === 0 ? '<div class="p-3 text-[11px] text-slate-500 italic">Tiền tố chưa từng xuất hiện trong lịch sử.</div>'
                    : (shown.length === 0 ? `<div class="p-3 text-[11px] text-emerald-800 font-semibold">Cả 10 chữ số đều đã đạt &ge; ${breakevenPct}%.</div>` : `
                        <div class="overflow-x-auto custom-scrollbar">
                            <table class="htc-clean-table w-full text-center border-collapse font-mono text-[11px]">
                                <thead>
                                    <tr>
                                        <th class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px]">Chỉ số</th>
                                        ${shown.map(x => `<th class="py-1.5 px-1.5 font-black ${x.meetsBreakeven ? 'text-emerald-800 bg-emerald-50' : 'text-slate-900'}">${esc(sideObj.sideLabel)} ${x.digit}</th>`).join('')}
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-600">Số lần về</td>${shown.map(x => `<td class="py-1.5 px-1.5 text-slate-800">${x.cont}/${x.total}</td>`).join('')}</tr>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-600">% Xuất hiện</td>${shown.map(x => `<td class="py-1.5 px-1.5 text-slate-700">${x.appearPct.toFixed(1)}%</td>`).join('')}</tr>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] font-bold text-slate-800">% Tỷ lệ gãy</td>${shown.map(x => `<td class="py-1.5 px-1.5 font-black ${x.meetsBreakeven ? 'bg-emerald-100 text-emerald-950' : (x.breakPct >= 93 ? 'bg-amber-50 text-amber-900' : 'text-slate-800')}">${x.breakPct.toFixed(1)}%</td>`).join('')}</tr>
                                    <tr><td class="py-1.5 pl-3 pr-2 text-left font-sans text-[10px] text-slate-600">So ${breakevenPct}%</td>${shown.map(x => `<td class="py-1.5 px-1.5 text-[10px] ${x.gapToBreakeven >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-700'}">${x.gapToBreakeven >= 0 ? '+' : ''}${x.gapToBreakeven.toFixed(1)}%</td>`).join('')}</tr>
                                </tbody>
                            </table>
                        </div>
                    `)}
                </div>
            `;
        };

        return `
            <section class="bm-card htc-light-card overflow-hidden">
                <div class="p-5 bg-slate-100 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <h3 class="text-base font-black text-slate-900 flex items-center gap-2"><i class="bi bi-layers-half text-blue-700"></i>Toàn Bộ Các Chuỗi (3 → 6 Ngày) Có Tỷ Lệ Gãy Thấp Hơn Mốc Hòa Vốn</h3>
                        <p class="text-xs text-slate-600 mt-0.5">Phân bổ lịch sử 0 → 9 cho cả Đầu &amp; Đít theo thứ tự diễn ra.</p>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${[['ALL', 'Tất cả (3–6N)'], ['3', '3 ngày'], ['4', '4 ngày'], ['5', '5 ngày'], ['6', '6 ngày']].map(([id, lbl]) => `
                            <button type="button" data-below-len="${id}" class="bm-pill-btn ${state.belowLenFilter === id ? 'is-active' : ''}">${lbl}</button>
                        `).join('')}
                        <button type="button" id="btnToggleBelowMode" class="rounded-xl border border-slate-400 bg-white hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer ml-1">
                            ${state.belowOnlyBelow ? 'Hiện đủ 10 số (0→9)' : 'Chỉ hiện < mốc hòa vốn'}
                        </button>
                    </div>
                </div>
                <div class="p-5 space-y-5 bg-white">
                    ${filteredTiers.map(tier => `
                        <div class="space-y-2.5">
                            <div class="flex items-center justify-between flex-wrap gap-2">
                                <div class="text-xs font-black text-slate-900 uppercase"><span class="inline-flex h-5 w-5 items-center justify-center rounded-md bg-slate-900 text-white font-mono text-[10px] mr-1">${tier.L}N</span>${esc(tier.label)}</div>
                                <span class="text-[11px] font-mono text-slate-600">Mốc 1:84: <b class="text-emerald-800">&ge; ${tier.breakevenPct}%</b> · Mẫu &ge; ${tier.minSamples}</span>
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

    function renderPendingPredictionRowAndCards(d, activeSim) {
        const tp = activeSim?.todayPlan;
        const m = tp?.mode;
        const modeMeta = tp?.modeMeta;
        if (!m || !modeMeta) return '';

        // Compare all 4 variants A / A' / B / C of the currently active base (across ALL 14 bases!)
        const baseIdForStrip = modeMeta.baseId || 'anti_ht_94b_t50';
        const stripPlans = VARIANT_DEFS.map(v => {
            const vid = baseIdForStrip + v.suffix;
            const vSim = vid === state.activeMode ? activeSim : simulateModeLedger(vid);
            return { v, vid, vSim, vp: vSim?.todayPlan };
        });

        const baseTitleStrip = modeMeta.shortBase || modeMeta.baseName || baseIdForStrip;
        return `
            <!-- 4-VARIANT LIVE QUICK SUMMARY STRIP INSIDE LEDGER -->
            <div class="rounded-2xl border-2 border-amber-400 bg-amber-50/70 p-3.5 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="text-xs font-black text-amber-950 flex items-center gap-1.5">
                        <i class="bi bi-broadcast text-rose-600 animate-pulse"></i>
                        DỰ ĐOÁN NGÀY HIỆN TẠI (${fmtIsoVi(d.targetDate)} · TỪ ĐB ${esc(d.latestSpecial)} NGÀY ${fmtIsoVi(d.latestDate)}) — 4 PA CỦA ${esc(baseTitleStrip)}
                    </div>
                    <span class="font-mono text-[10px] font-black text-slate-700">Nhấn vào thẻ để xem chi tiết dàn &amp; nhật ký từng phương án</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    ${stripPlans.map(({ v, vid, vSim, vp }) => {
                        if (!vp || !vp.mode) return '';
                        const vm = vp.mode;
                        const isSel = vid === state.activeMode;
                        const curL = vSim?.summary?.recCumLossM || 0;
                        return `
                            <div data-mode-id="${esc(vid)}" class="cursor-pointer rounded-xl border-2 p-2.5 bg-white transition ${isSel ? 'border-indigo-600 shadow-sm' : 'border-slate-300 hover:border-indigo-400'}">
                                <div class="flex items-center justify-between gap-1 mb-1">
                                    <span class="text-[11px] font-black text-slate-900">${isSel ? '▶ ' : ''}${esc(v.short)}</span>
                                    <span class="font-mono text-[10px] font-black ${vm.played ? 'text-emerald-700' : 'text-amber-800'}">${vm.played ? `${vm.betCount}s đánh` : `BỎ (${vm.betCount}s)`}</span>
                                </div>
                                <div class="font-mono text-[11px] text-slate-800 space-y-0.5">
                                    <div>Tỷ lệ hôm nay: <b class="text-indigo-800">${vm.played ? fmtMultX(vp.x) : '—'}</b> ${vm.played ? `(<b class="text-slate-900">${fmtM(vp.unitM)}</b>/s)` : ''}</div>
                                    <div>Vốn hôm nay: <b class="text-sky-900">${vm.played ? fmtM(vp.stakeM) : '0M'}</b></div>
                                    <div class="text-[10px] text-slate-600">Lỗ chờ bù: <b class="${curL > 0 ? 'text-rose-700' : 'text-emerald-700'}">${curL > 0 ? `-${fmtM(curL)}` : '0M (Sạch)'}</b></div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    function renderLedgerSection(d, activeSim) {
        const modeMeta = getModeMeta(state.activeMode) || d.modesOrder?.[0];
        const { items, summary, todayPlan } = activeSim;
        const visibleItems = state.showAllRows ? items : items.slice(0, 45);
        const totalSkipped = summary.skippedGt75 + summary.skippedZero + summary.skippedGate;
        const isAuto = state.stakingPolicy === 'AUTO_REC';
        const isFixed = modeMeta?.sizing === 'FIXED_BUDGET';
        const tp = todayPlan;
        const tm = tp?.mode;

        const baseIdForText = modeMeta?.kind === 'CHAIN' ? modeMeta.baseId : 'all_3456';
        const priChains = (d.today?.priorityChainsAboveBreakeven || []).filter(x => x.qualifiesExclusion);

        // Build detailed pending explanation strings (for ALL 3 groups × 4 variants A / A' / B / C)
        let chainExplain = '';
        if (tm) {
            if (modeMeta.group === 'ANTI_HIGH_K') {
                chainExplain = `<b>Dạng K-Lớn Trúng Thấp Nhất (Gốc A):</b> Gom tập hợp <b>${tm.excludedHeads.length} Đầu yếu/gan</b> (${tm.excludedHeads.join(', ') || 'Không'}) ∪ <b>${tm.excludedTails.length} Đít nóng</b> (${tm.excludedTails.join(', ') || 'Không'})${tm.excludedExtraNums?.length ? ` ∪ <b>${tm.excludedExtraNums.length} số Bayes20</b>` : ''} làm dàn gốc A đông số nhất &amp; tỷ lệ trúng thấp nhất so với ngẫu nhiên. `;
            } else if (modeMeta.group === 'LINEAR_KEEP') {
                chainExplain = `<b>Dạng Linear Keep (từ Ma Trận Đề A/A'/B/C):</b> Xếp hạng 100 số theo <b>Linear Bayesian Log-Survival v2</b> (Strict PIT) — Gốc A giữ nhóm số an toàn nhất (${tm.isInverted ? tm.excludedCount : tm.betCount}s), phần còn lại (${tm.isInverted ? tm.betCount : tm.excludedCount}s) là dàn loại rủi ro cao. `;
            } else if (modeMeta.group === 'CHAIN') {
                chainExplain = `Lấy chuỗi Đầu & Đít từ 2→5 ngày gần nhất tới ĐB <b>${esc(d.latestSpecial)}</b> (${fmtIsoVi(d.latestDate)}), lọc các chữ số có tỷ lệ gãy ≥ mốc hòa vốn 1:84 (3N ≥96%, 4N ≥92%, 5N ≥91%, 6N ≥90.5%) → được <b>${tm.excludedHeads.length} Đầu</b> (${tm.excludedHeads.join(', ') || 'Không'}) và <b>${tm.excludedTails.length} Đít</b> (${tm.excludedTails.join(', ') || 'Không'}). `;
            } else {
                chainExplain = `Hệ thống chấm điểm <b>Thuần Đ–T Pro V3</b> trên <b>${tm.excludedHeads.length} Đầu loại</b> (${tm.excludedHeads.join(', ') || 'Không'}) và <b>${tm.excludedTails.length} Đít loại</b> (${tm.excludedTails.join(', ') || 'Không'})${tm.excludedExtraNums?.length ? ` + cắt ${tm.excludedExtraNums.length} số Bayes20` : ''}. `;
            }
            if (modeMeta.variant === 'A') chainExplain += `<b>PA A (Gốc)</b> giữ trực tiếp dàn gốc A: đánh <b>${tm.betCount} số</b>, loại <b>${tm.excludedCount} số</b>.`;
            else if (modeMeta.variant === 'A_INV') chainExplain += `<b>PA A' (Đảo)</b> đổi ngược toàn bộ số bị loại ở A thành <b>Dàn Đánh (${tm.betCount}s)</b> và số đánh của A thành <b>Dàn Loại (${tm.excludedCount}s)</b>.`;
            else if (modeMeta.variant === 'B') chainExplain += `<b>PA B (≤50s)</b> chỉ đảo khi dàn gốc A có ≥50 số đánh (${tm.flippedFromA ? 'hôm nay dàn gốc A ≥50s nên ĐẢO thành ≤50s đánh' : 'hôm nay dàn gốc A <50s nên GIỮ NGUYÊN'}): đánh <b>${tm.betCount} số</b>, loại <b>${tm.excludedCount} số</b>.`;
            else chainExplain += `<b>PA C (≥50s)</b> là bản ngược lại hoàn toàn của B (đổi số đánh của B thành loại và ngược lại): đánh <b>${tm.betCount} số</b>, loại <b>${tm.excludedCount} số</b>.`;
        }

        let moneyExplain = '';
        if (tm) {
            if (!tm.played) {
                moneyExplain = tm.skipReason === 'OVER_CAP'
                    ? `<b>Bắt buộc bỏ qua kỳ này</b> vì số đánh K = <b>${tm.betCount} (${capSkipTxt()})</b> (quy tắc ${capRuleTxt()}). Giữ nguyên lỗ chờ bù <b>${fmtM(tp.cumLossBeforeToday)}</b> cho ngày sau.`
                    : `<b>Tạm nghỉ kỳ này</b> theo điều kiện bộ lọc (K = ${tm.betCount}s), giữ nguyên vốn và bảo lưu trạng thái chuỗi.`;
            } else if (!isAuto) {
                moneyExplain = `Đang chọn đánh <b>Đều tay 1.00× gốc</b>: đánh <b>${fmtM(tp.unitM)}/số</b> × ${tm.betCount} số = Tổng vốn <b>${fmtM(tp.stakeM)}</b>. Nếu trúng thu <b>${fmtM(tp.grossM)}</b> (lãi +${fmtM(tp.grossM - tp.stakeM)}).`;
            } else if (tp.cumLossBeforeToday <= 0) {
                moneyExplain = `Chuỗi trước đang <b>sạch lỗ (0M)</b> → hệ thống vào mức gốc <b>1.00×</b>: đánh <b>${fmtM(tp.unitM)}/số</b> × ${tm.betCount} số = Tổng vốn <b>${fmtM(tp.stakeM)}</b>. Nếu trúng thu <b>${fmtM(tp.grossM)}</b> (+${fmtM(tp.grossM - tp.stakeM)}).`;
            } else {
                moneyExplain = `Đang có lỗ chờ bù <b>L_lỗ = ${fmtM(tp.cumLossBeforeToday)}</b> (chuỗi thua bước ${tp.recStepBeforeToday}), mục tiêu lãi +π = <b>+${fmtM(state.recTargetM)}</b>. Hệ số tự động tính: <b>x_t = ${fmtMultX(tp.x)}</b> → đánh <b>${fmtM(tp.unitM)}/số</b> × ${tm.betCount} số = Tổng vốn <b>${fmtM(tp.stakeM)}</b>. Nếu hôm nay <b>TRÚNG ĐB</b> sẽ thu về <b>${fmtM(tp.grossM)}</b>, bù sạch toàn bộ vốn thua trước đó (<b>-${fmtM(tp.cumLossBeforeToday)}</b>) và ${tp.netProfitIfWinAfterLoss >= 0 ? `<b class="text-emerald-700">dương ròng ${fmtM(tp.netProfitIfWinAfterLoss, true)}</b>` : `còn ${fmtM(tp.netProfitIfWinAfterLoss, true)}`}!`;
            }
        }

        return `
            <section class="bm-card htc-light-card overflow-hidden">
                <div class="p-5 bg-slate-100 border-b border-slate-200 space-y-3.5">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                            <h3 class="text-base font-black text-slate-900 flex items-center gap-2"><i class="bi bi-journal-check text-emerald-700"></i>Nhật Ký Đối Soát Strict-PIT &amp; Dự Đoán Hiện Tại — ${esc(modeMeta?.shortName || '')}</h3>
                            <p class="text-xs text-slate-600 mt-0.5">100% Strict PIT (T &le; D − 1) · Chuyên biệt 1 ăn 84 · Tự động nghỉ ngày ${capShort()} · ${isAuto ? '<b class="text-indigo-800">ĐANG ÁP DỤNG TỰ ĐỘNG BÙ VỐN x_t SAU NGÀY THUA</b>' : '<b>ĐANG XEM MỨC ĐỀU TAY 1×</b>'}.</p>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            ${[['30d', '30 ngày'], ['2026', 'Năm 2026'], ['2025_2026', '2025–2026'], ['all', '3 Năm (2024–2026)']].map(([k, lbl]) => `
                                <button type="button" data-led-preset="${k}" class="bm-pill-btn ${state.ledgerPreset === k ? 'is-active' : ''}">${lbl}</button>
                            `).join('')}
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div class="flex flex-wrap items-center gap-2">
                            <label class="font-bold text-slate-700">Từ:</label>
                            <input type="date" id="htcFromDate" value="${esc(state.fromDate)}" class="htc-light-input rounded-lg px-2.5 py-1 font-mono font-bold text-xs">
                            <label class="font-bold text-slate-700">Đến:</label>
                            <input type="date" id="htcToDate" value="${esc(state.toDate)}" class="htc-light-input rounded-lg px-2.5 py-1 font-mono font-bold text-xs">
                            <span class="text-slate-400 mx-1">|</span>
                            ${[['ALL', 'Tất cả'], ['PLAYED', 'Chỉ ngày đánh'], ['SKIPPED', `Ngày nghỉ (${capShort()} / lọc)`]].map(([id, lbl]) => `
                                <button type="button" data-play-filter="${id}" class="bm-pill-btn ${state.ledgerPlayFilter === id ? 'is-active' : ''}">${lbl}</button>
                            `).join('')}
                            <span class="text-slate-400 mx-1">|</span>
                            ${renderCapSelector(true)}
                            <span class="text-slate-400 mx-1">|</span>
                            <button type="button" data-staking-policy="${isAuto ? 'FLAT' : 'AUTO_REC'}" class="rounded-lg border px-2.5 py-1.5 text-xs font-black cursor-pointer ${isAuto ? 'bg-indigo-700 text-white border-indigo-800' : 'bg-white text-slate-800 border-slate-400'}">
                                ${isAuto ? '🔄 Tự động bù x_t: BẬT' : '📏 Đều tay 1× (Nhấn bật bù x_t)'}
                            </button>
                        </div>
                        <button type="button" id="btnHtcExpandAll" class="rounded-lg border border-slate-400 bg-white hover:bg-slate-100 px-3 py-1.5 font-bold text-slate-800 cursor-pointer">
                            <i class="bi ${state.expandAll ? 'bi-chevron-bar-up' : 'bi-list-ul'}"></i> ${state.expandAll ? 'Thu gọn chi tiết' : 'Mở tất cả dàn số'}
                        </button>
                    </div>

                    <!-- 6 KPI CARDS -->
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div class="rounded-xl border border-slate-300 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-600">Thắng / Thua / Kỳ chơi</div>
                            <div class="font-mono text-sm font-black text-slate-900">
                                <span class="text-emerald-700">${summary.wins}W</span> / <span class="text-rose-700">${summary.losses}L</span> / <span class="text-indigo-800">${summary.played}k</span>
                            </div>
                            <div class="text-[10px] text-amber-800">Tổng: ${summary.totalDays}k · Bỏ: ${totalSkipped}k ${summary.skippedGt75 ? `(${capShort()}: ${summary.skippedGt75})` : ''}</div>
                        </div>
                        <div class="rounded-xl border border-indigo-300 bg-white p-2.5">
                            <div class="flex items-center justify-between text-[10px] font-bold uppercase text-indigo-800">
                                <span>Loại đúng vs NN</span>
                                <button type="button" id="btnToggleMetricGuide" title="Xem giải thích chi tiết" class="text-indigo-700 hover:text-indigo-950 cursor-pointer"><i class="bi bi-question-circle-fill"></i></button>
                            </div>
                            <div class="font-mono text-sm font-black ${summary.liftPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${summary.winRate}% <span class="text-[10px] text-slate-500">/ ${summary.expWinRate}%</span></div>
                            <div class="text-[10px] font-mono text-slate-700">Đ:${summary.headRate}% · T:${summary.tailRate}%</div>
                        </div>
                        <div class="rounded-xl border border-slate-300 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-600">TB Dàn / Hệ số max</div>
                            <div class="font-mono text-sm font-black text-slate-900">${summary.avgExcl}s / ${summary.avgK}s</div>
                            <div class="text-[10px] font-mono text-slate-700">Max gấp: <b class="text-indigo-800">${fmtMultX(summary.maxAppliedX)}</b> · Vốn: ${fmtM(summary.stakeSum)}</div>
                        </div>
                        <div class="rounded-xl border ${summary.prof84 >= 0 ? 'border-emerald-400 htc-panel-emerald' : 'border-slate-300 bg-white'} p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-700">Lũy kế (${isAuto ? 'Tự động x_t' : '1×'})</div>
                            <div class="font-mono text-sm font-black ${summary.prof84 >= 0 ? 'text-emerald-800' : 'text-rose-700'}">${fmtM(summary.prof84, true)}</div>
                            <div class="text-[10px] font-mono font-bold ${summary.roi84 >= 0 ? 'text-emerald-800' : 'text-rose-700'}">ROI ${fmtPct(summary.roi84, true)}</div>
                        </div>
                        <div class="rounded-xl border border-slate-300 bg-white p-2.5">
                            <div class="text-[10px] font-bold uppercase text-slate-600">MaxDD (1:84)</div>
                            <div class="font-mono text-sm font-black text-indigo-800">-${fmtM(summary.maxDD84)}</div>
                            <div class="text-[10px] font-mono text-slate-700">W/L: ${summary.wins}/${summary.losses} · z=${summary.zScore >= 0 ? '+' : ''}${summary.zScore}</div>
                        </div>
                        <div class="rounded-xl border border-rose-300 htc-panel-rose p-2.5">
                            <div class="text-[10px] font-bold uppercase text-rose-900">Chuỗi Thắng / Thua</div>
                            <div class="font-mono text-sm font-black">
                                <span class="text-emerald-800">Max ${summary.maxWinStreak}W</span>
                                <span class="text-slate-400">/</span>
                                <span class="text-rose-800">${summary.maxLossStreak}L</span>
                            </div>
                            <div class="text-[10px] font-mono text-slate-800">
                                Đang: <b class="${summary.curType === 'W' ? 'text-emerald-800' : 'text-rose-800'}">${summary.curType === 'W' ? `▲${summary.curLen}W` : (summary.curType === 'L' ? `▼${summary.curLen}L` : '—')}</b> (TB ${summary.avgWinStreak}/${summary.avgLossStreak})
                            </div>
                        </div>
                    </div>

                    ${renderPendingPredictionRowAndCards(d, activeSim)}

                    ${state.showMetricGuide ? `
                        <div class="rounded-2xl border border-indigo-300 bg-white p-3.5 text-[11px] text-slate-800 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <div class="font-black text-indigo-950">
                                    <i class="bi bi-info-circle-fill text-indigo-700 mr-1"></i>Giải Thích Chi Tiết Ô "Loại đúng vs NN" (<span class="font-mono">${summary.winRate}% / ${summary.expWinRate}% · Đ:${summary.headRate}% · T:${summary.tailRate}%</span>)
                                </div>
                                <button type="button" id="btnCloseMetricGuide" class="text-[10px] font-bold text-slate-500 hover:text-slate-900 cursor-pointer">Ẩn ✕</button>
                            </div>
                            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 leading-relaxed">
                                <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                                    <div class="font-black text-slate-900 mb-0.5">1. Tỷ lệ đầu (<span class="font-mono text-indigo-800">${summary.winRate}%</span>) — Thực tế</div>
                                    Tỷ lệ % số ngày giải ĐB rơi đúng vào <b>Dàn Đánh</b> (không dính vào Dàn Loại): <span class="font-mono font-bold">${summary.wins}/${summary.played}</span> kỳ.
                                </div>
                                <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                                    <div class="font-black text-slate-900 mb-0.5">2. Tỷ lệ sau (<span class="font-mono text-slate-700">/ ${summary.expWinRate}%</span>) — Ngẫu nhiên (NN)</div>
                                    Tỷ lệ trúng lý thuyết nếu <b>chọn bừa</b> đúng kích cỡ dàn TB (<b>${summary.avgK} số/100</b>). Thực tế &gt; NN = vượt ngẫu nhiên.
                                </div>
                                <div class="rounded-xl bg-blue-50 border border-blue-200 p-2.5">
                                    <div class="font-black text-blue-950 mb-0.5">3. <span class="font-mono">Đ:${summary.headRate}%</span> — Trục ĐẦU riêng</div>
                                    % số ngày chữ số <b>Đầu</b> đi đúng chiều dự đoán (mốc NN trục Đầu là <b class="font-mono">${summary.headExpRate}%</b>).
                                </div>
                                <div class="rounded-xl bg-purple-50 border border-purple-200 p-2.5">
                                    <div class="font-black text-purple-950 mb-0.5">4. <span class="font-mono">T:${summary.tailRate}%</span> — Trục ĐÍT riêng</div>
                                    % số ngày chữ số <b>Đít</b> đi đúng chiều dự đoán (mốc NN trục Đít là <b class="font-mono">${summary.tailExpRate}%</b>). Tỷ lệ trúng chung ≈ tích <b>Đ × T</b>.
                                </div>
                            </div>
                        </div>
                    ` : ''}
                </div>

                <!-- FULL-HEIGHT TABLE WITH PENDING TODAY PREDICTION ROW ON TOP -->
                <div class="overflow-x-auto custom-scrollbar">
                    <table class="htc-clean-table bm-table w-full text-left border-collapse text-xs">
                        <thead>
                            <tr>
                                <th class="py-2.5 pl-4 pr-2">Ngày</th>
                                <th class="py-2.5 px-2 text-center">ĐB</th>
                                <th class="py-2.5 px-2">Đầu / Đít kích hoạt (PIT)</th>
                                <th class="py-2.5 px-2 text-center">Loại / Đánh</th>
                                <th class="py-2.5 px-2 text-center">Kết quả</th>
                                <th class="py-2.5 px-2 text-center">Tỷ lệ (x)</th>
                                <th class="py-2.5 px-2 text-right">Vốn</th>
                                <th class="py-2.5 px-2 text-right">Lãi/Lỗ (1:84)</th>
                                <th class="py-2.5 pl-2 pr-4 text-right">Lũy kế</th>
                            </tr>
                        </thead>
                        <tbody>
                            <!-- TODAY PENDING PREDICTION ROW (ALWAYS TOP OF LEDGER) -->
                            ${tm ? `
                                <tr id="htcPendingRow" class="htc-pending-row cursor-pointer">
                                    <td class="py-2.5 pl-4 pr-2 font-mono font-black text-amber-950 whitespace-nowrap">
                                        <i class="bi ${state.pendingExpanded ? 'bi-chevron-down text-amber-800' : 'bi-chevron-right text-amber-700'} mr-1 text-[10px]"></i>
                                        ${fmtIsoVi(d.targetDate)} <span class="rounded bg-amber-600 text-white px-1.5 py-0.2 text-[9px] font-black ml-1">HÔM NAY</span>
                                    </td>
                                    <td class="py-2.5 px-2 text-center font-mono"><span class="rounded-md bg-amber-200 border border-amber-500 text-amber-950 px-2 py-0.5 font-black">??</span></td>
                                    <td class="py-2.5 px-2 font-mono text-[11px]">
                                        <span class="text-blue-800 font-bold">Đ:${(tm.excludedHeads || []).length ? tm.excludedHeads.join('') : '—'}</span>
                                        <span class="mx-1 text-slate-400">·</span>
                                        <span class="text-purple-800 font-bold">T:${(tm.excludedTails || []).length ? tm.excludedTails.join('') : '—'}</span>
                                        ${tm.isInvertedToday ? '<span class="ml-1 rounded bg-violet-200 text-violet-900 px-1 py-0.2 text-[9px] font-black">ĐẢO</span>' : ''}
                                        ${tm.excludedExtraNums?.length ? `<span class="ml-1 text-violet-800 font-bold">+B20(${tm.excludedExtraNums.length})</span>` : ''}
                                    </td>
                                    <td class="py-2.5 px-2 text-center font-mono whitespace-nowrap">${tm.excludedCount}s / <b>${tm.betCount}s</b></td>
                                    <td class="py-2.5 px-2 text-center whitespace-nowrap">
                                        ${tm.played
                                            ? '<span class="rounded bg-amber-100 border border-amber-500 px-2 py-0.5 text-[10px] font-black text-amber-950">⏳ CHỜ KẾT QUẢ</span>'
                                            : `<span class="rounded bg-slate-200 border border-slate-400 px-2 py-0.5 text-[10px] font-black text-slate-800">⏸️ BỎ QUA (${tm.betCount}s)</span>`}
                                    </td>
                                    <td class="py-2.5 px-2 text-center font-mono font-black whitespace-nowrap">
                                        ${tm.played
                                            ? `<span class="rounded px-1.5 py-0.5 ${tp.x > 1.05 ? 'bg-indigo-700 text-white' : 'bg-emerald-100 text-emerald-900 border border-emerald-300'}">${fmtMultX(tp.x)}</span>`
                                            : '<span class="text-slate-500">—</span>'}
                                    </td>
                                    <td class="py-2.5 px-2 text-right font-mono font-black text-sky-900 whitespace-nowrap">${tm.played ? fmtM(tp.stakeM) : '—'}</td>
                                    <td class="py-2.5 px-2 text-right font-mono text-[11px] font-bold whitespace-nowrap">
                                        ${tm.played ? `<span class="text-emerald-800">Trúng ${fmtM(tp.grossM - tp.stakeM, true)}</span>` : '—'}
                                    </td>
                                    <td class="py-2.5 pl-2 pr-4 text-right font-mono font-bold ${summary.prof84 >= 0 ? 'text-emerald-800' : 'text-rose-800'} whitespace-nowrap">
                                        ${tp.cumLossBeforeToday > 0 ? `<span class="text-[10px] text-rose-700">Chờ bù -${fmtM(tp.cumLossBeforeToday)}</span>` : fmtM(summary.prof84, true)}
                                    </td>
                                </tr>
                                ${state.pendingExpanded ? `
                                    <tr class="htc-pending-detail">
                                        <td colspan="9" class="px-4 py-3.5 space-y-3">
                                            <div class="rounded-xl border border-amber-300 bg-white p-3 text-xs text-slate-800 space-y-1.5 leading-relaxed">
                                                <div class="font-black text-amber-950 flex flex-wrap items-center justify-between gap-2">
                                                    <span><i class="bi bi-lightbulb-fill text-amber-600 mr-1"></i>Giải Thích Cụ Thể Dự Đoán Kỳ ${fmtIsoVi(d.targetDate)} (${esc(modeMeta.name)})</span>
                                                    <span class="font-mono text-[10px] text-slate-600">Tiền mỗi con: <b class="text-indigo-800">${tm.played ? fmtM(tp.unitM) : '0M'}</b> · Hệ số: <b class="text-indigo-800">${tm.played ? fmtMultX(tp.x) : 'Bỏ qua'}</b></span>
                                                </div>
                                                <div><b>1. Cách ra dàn số:</b> ${chainExplain}</div>
                                                <div><b>2. Cách tính tiền &amp; hệ số x_t:</b> ${moneyExplain}</div>
                                                ${priChains.length ? `
                                                    <div class="flex flex-wrap items-center gap-1.5 pt-1 text-[10px]">
                                                        <span class="font-bold text-slate-600">Chuỗi đạt chuẩn hôm nay:</span>
                                                        ${priChains.slice(0, 12).map(c => `<span class="rounded border px-1.5 py-0.5 font-mono font-bold ${c.side === 'HEAD' ? 'bg-blue-50 border-blue-300 text-blue-900' : 'bg-purple-50 border-purple-300 text-purple-900'}">${c.L}N ${c.sideLabel} ${c.digit} (${c.cont}/${c.total} · Gãy ${c.breakPct.toFixed(1)}%)</span>`).join('')}
                                                    </div>
                                                ` : ''}
                                            </div>
                                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                                <div class="rounded-xl border border-emerald-300 bg-white p-3">
                                                    <div class="flex items-center justify-between gap-2 mb-1.5">
                                                        <span class="text-[11px] font-black text-emerald-900">Dàn Số Đánh Hôm Nay (${tm.betCount} số · ${fmtM(tp.unitM)}/con · Tổng ${fmtM(tp.stakeM)})</span>
                                                        <button type="button" data-copy-set="bet" class="text-[10px] font-black text-emerald-700 hover:underline cursor-pointer">Copy dàn đánh</button>
                                                    </div>
                                                    ${renderAllocationChips(tm, tp.x)}
                                                </div>
                                                <div class="rounded-xl border border-rose-300 bg-white p-3">
                                                    <div class="flex items-center justify-between gap-2 mb-1.5">
                                                        <span class="text-[11px] font-black text-rose-900">Dàn Số Loại Trừ Hôm Nay (${tm.excludedCount} số${tm.excludedExtraNums?.length ? ` · +Bayes20 ${tm.excludedExtraNums.join(',')}` : ''})</span>
                                                        <button type="button" data-copy-set="excl" class="text-[10px] font-black text-rose-700 hover:underline cursor-pointer">Copy dàn loại</button>
                                                    </div>
                                                    ${renderNumberChips(tm.excludedNumbers, 'bg-rose-50 text-rose-800 border-rose-300')}
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                ` : ''}
                            ` : ''}

                            <!-- SETTLED HISTORICAL LEDGER ROWS -->
                            ${visibleItems.map(({ row, m, eval: ev }) => {
                                const isOpen = state.expandAll || state.expandedDates.has(row.date);
                                let badge = '';
                                if (!m.played) {
                                    if (m.skipReason === 'OVER_CAP') badge = `<span class="rounded bg-amber-100 border border-amber-400 px-2 py-0.5 text-[10px] font-bold text-amber-950">NGHỈ (${m.k}s ${capSkipTxt()})</span>`;
                                    else if (m.skipReason === 'ZERO_BET' || m.skipReason === 'FULL_EXCL') badge = '<span class="rounded bg-slate-200 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-800">BỎ QUA (0s)</span>';
                                    else if (m.skipReason === 'LOW_CONVICTION_50') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-700">NGHỈ (Biên ${row.htm ?? '—'} &lt; T50)</span>`;
                                    else if (m.skipReason === 'LOW_CONVICTION_25') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-700">NGHỈ (Biên ${row.htm ?? '—'} &lt; T25)</span>`;
                                    else if (m.skipReason === 'LOW_HEAD_MARGIN_25') badge = `<span class="rounded bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-bold text-slate-700">NGHỈ (BiênĐ ${row.hm ?? '—'} &lt; T25)</span>`;
                                    else badge = `<span class="rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">BỎ QUA (${m.k}s)</span>`;
                                } else if (m.w) {
                                    badge = '<span class="rounded bg-emerald-100 border border-emerald-400 px-2 py-0.5 text-[10px] font-black text-emerald-900">✓ TRÚNG ★</span>';
                                } else {
                                    badge = '<span class="rounded bg-rose-100 border border-rose-400 px-2 py-0.5 text-[10px] font-black text-rose-900">✕ TRƯỢT</span>';
                                }

                                let detailHtml = '';
                                if (isOpen) {
                                    const { excluded, bet } = expandForModeEntry(m);
                                    const chList = (row.ch || []).slice(0, 14);
                                    detailHtml = `
                                        <tr class="bg-slate-50 border-b border-slate-300">
                                            <td colspan="9" class="px-4 py-3 space-y-2.5">
                                                <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white rounded-lg border border-slate-200 px-3 py-1.5">
                                                    <span>
                                                        <b>Kỳ ${fmtIsoVi(row.date)}:</b>
                                                        ${m.played
                                                            ? `Lỗ trước kỳ: <b class="text-rose-700">-${fmtM(ev.prevLossBeforeDay)}</b> (bước ${ev.stepBeforeDay}) → Hệ số <b class="text-indigo-800">${fmtMultX(ev.x)}</b> (${fmtM(ev.u)}/số × ${m.k}s = <b>${fmtM(ev.stake)}</b>)${ev.hitStopReset ? ' · <span class="rounded bg-amber-100 text-amber-900 px-1.5 font-bold">✂️ Đạt trần cắt lỗ (reset bước)</span>' : ''}`
                                                            : `Bỏ qua (${m.skipReason}), bảo lưu lỗ trước kỳ <b>-${fmtM(ev.prevLossBeforeDay)}</b>.`}
                                                    </span>
                                                    ${m.isInverted ? '<span class="rounded bg-violet-100 border border-violet-300 px-1.5 py-0.5 text-[10px] font-bold text-violet-900">🔄 Đã đảo loại ↔ đánh</span>' : ''}
                                                </div>
                                                ${chList.length ? `
                                                    <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                                                        <span class="font-bold text-slate-600">Chuỗi đạt mốc hòa vốn ngày ${fmtIsoVi(row.date)}:</span>
                                                        ${chList.map(c => `<span class="rounded border px-1.5 py-0.5 font-mono font-bold ${c[1] === 0 ? 'bg-blue-50 border-blue-300 text-blue-900' : 'bg-purple-50 border-purple-300 text-purple-900'}">${c[0]}N ${c[1] === 0 ? 'Đầu' : 'Đít'} ${c[2]} (${c[3]}/${c[4]})</span>`).join('')}
                                                    </div>
                                                ` : ''}
                                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                                    <div class="rounded-xl border border-emerald-300 bg-white p-3">
                                                        <div class="text-[11px] font-black text-emerald-900 mb-1.5">Dàn Số Đánh (${bet.length} số)</div>
                                                        ${renderNumberChips(bet, 'bg-emerald-50 text-emerald-900 border-emerald-300', row.sp, 'bg-emerald-700 text-white border-emerald-800 ring-2 ring-amber-400')}
                                                    </div>
                                                    <div class="rounded-xl border border-rose-300 bg-white p-3">
                                                        <div class="text-[11px] font-black text-rose-900 mb-1.5">Dàn Số Loại Trừ (${excluded.length} số${m.b?.length ? ` · Bayes20 cắt ${m.b.join(',')}` : ''})</div>
                                                        ${renderNumberChips(excluded, 'bg-rose-50 text-rose-800 border-rose-300', row.sp, 'bg-rose-700 text-white border-rose-800 ring-2 ring-amber-400')}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    `;
                                }

                                return `
                                    <tr data-row-date="${esc(row.date)}" class="cursor-pointer transition">
                                        <td class="py-2 pl-4 pr-2 font-mono font-bold text-slate-900 whitespace-nowrap"><i class="bi ${isOpen ? 'bi-chevron-down text-emerald-700' : 'bi-chevron-right text-slate-500'} mr-1 text-[10px]"></i>${fmtIsoVi(row.date)}</td>
                                        <td class="py-2 px-2 text-center font-mono"><span class="rounded-md bg-slate-900 text-amber-300 px-2 py-0.5 font-black">${esc(row.sp)}</span></td>
                                        <td class="py-2 px-2 font-mono text-[11px]">
                                            ${modeMeta.group === 'LINEAR_KEEP'
                                                ? `<span class="text-amber-800 font-bold">Linear</span>${m.isInverted ? ' <span class="rounded bg-violet-100 text-violet-900 px-1 py-0.2 text-[9px] font-black">ĐẢO A\'/B</span>' : ''}`
                                                : `<span class="text-blue-800 font-bold">Đ:${(m.h || []).length ? m.h.join('') : '—'}</span>
                                                   <span class="mx-1 text-slate-400">·</span>
                                                   <span class="text-purple-800 font-bold">T:${(m.t || []).length ? m.t.join('') : '—'}</span>
                                                   ${m.isInverted ? '<span class="ml-1 rounded bg-violet-100 text-violet-900 px-1 py-0.2 text-[9px] font-black">ĐẢO</span>' : ''}
                                                   ${m.b?.length ? `<span class="ml-1 text-violet-800 font-bold">+B20(${m.b.length})</span>` : ''}`}
                                        </td>
                                        <td class="py-2 px-2 text-center font-mono whitespace-nowrap">${m.e}s / <b>${m.k}s</b></td>
                                        <td class="py-2 px-2 text-center whitespace-nowrap">${badge}</td>
                                        <td class="py-2 px-2 text-center font-mono whitespace-nowrap">
                                            ${m.played
                                                ? `<span class="rounded px-1.5 py-0.5 font-bold ${ev.x > 1.05 ? 'bg-indigo-100 text-indigo-900 border border-indigo-300' : 'text-slate-700'}">${fmtMultX(ev.x)}</span>${ev.hitStopReset ? ' <span title="Chạm trần cắt lỗ, reset về bước 0">✂️</span>' : ''}`
                                                : '—'}
                                        </td>
                                        <td class="py-2 px-2 text-right font-mono text-slate-800">${m.played ? fmtM(ev.stake) : '—'}</td>
                                        <td class="py-2 px-2 text-right font-mono font-black ${!m.played ? 'text-slate-500' : (ev.profit >= 0 ? 'text-emerald-700' : 'text-rose-700')}">${m.played ? fmtM(ev.profit, true) : '—'}</td>
                                        <td class="py-2 pl-2 pr-4 text-right font-mono font-bold ${ev.cumAfter >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${fmtM(ev.cumAfter, true)}</td>
                                    </tr>
                                    ${detailHtml}
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                ${items.length > 45 ? `
                    <div class="p-4 text-center border-t border-slate-200 bg-slate-50">
                        <button type="button" id="btnHtcShowAll" class="rounded-xl border border-slate-400 bg-white hover:bg-slate-100 px-4 py-2 text-xs font-black text-slate-800 cursor-pointer">
                            ${state.showAllRows ? 'Thu gọn về 45 kỳ gần nhất' : `Xem toàn bộ ${items.length} kỳ trong khoảng lọc`}
                        </button>
                    </div>
                ` : ''}
            </section>
        `;
    }

    function render(preserveScroll = false) {
        const root = document.getElementById('headTailChainsRoot');
        if (!root || !state.data) return;
        const savedY = preserveScroll ? window.scrollY : null;
        const activeSim = simulateModeLedger(state.activeMode);
        if (!state.recUserEditedLoss && activeSim) {
            state.recLossM = Number(activeSim.summary.recCumLossM || 0);
        }
        root.innerHTML = [
            renderHero(state.data),
            renderPrioritySection(state.data),
            renderActiveModeAndSets(state.data, activeSim),
            renderStreakAndRecoverySection(state.data, activeSim),
            renderBelowBreakevenSection(state.data),
            renderLedgerSection(state.data, activeSim)
        ].join('');
        bindEvents(activeSim);
        if (savedY !== null) window.scrollTo(0, savedY);
    }

    function copyText(text, label) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast(label)).catch(() => showToast(label));
        } else showToast(label);
    }

    function bindEvents(activeSim) {
        const root = document.getElementById('headTailChainsRoot');
        if (!root) return;

        root.querySelectorAll('[data-mode-id]').forEach(el => {
            el.addEventListener('click', () => {
                const m = el.getAttribute('data-mode-id');
                if (m && m !== state.activeMode) {
                    state.activeMode = m;
                    const mm = getModeMeta(m);
                    if (mm && state.compGroupFilter !== 'ALL') state.compGroupFilter = mm.group || 'ANTI_HIGH_K';
                    state.recUserEditedLoss = false;
                    state.recUserEditedK = false;
                    syncRecoveryDefaultsFromMode(true);
                    render(true);
                }
            });
        });

        root.querySelectorAll('[data-comp-group]').forEach(el => {
            el.addEventListener('click', () => {
                const g = el.getAttribute('data-comp-group');
                if (g && g !== state.compGroupFilter) {
                    state.compGroupFilter = g;
                    render(true);
                }
            });
        });

        root.querySelectorAll('[data-cap-key]').forEach(el => {
            el.addEventListener('click', () => {
                const k = el.getAttribute('data-cap-key');
                if ((k === '75' || k === '83') && k !== state.capKey) {
                    state.capKey = k;
                    try { window.localStorage && window.localStorage.setItem('htcCapKey', k); } catch (e) { /* ignore */ }
                    applyCapToData();
                    state.recUserEditedLoss = false;
                    state.recUserEditedK = false;
                    syncRecoveryDefaultsFromMode(true);
                    render(true);
                }
            });
        });

        root.querySelectorAll('[data-scale]').forEach(el => {
            el.addEventListener('click', () => {
                const sc = parseFloat(el.getAttribute('data-scale')) || 1.0;
                if (sc !== state.budgetScale) { state.budgetScale = sc; render(true); }
            });
        });

        root.querySelectorAll('[data-staking-policy]').forEach(el => {
            el.addEventListener('click', () => {
                const p = el.getAttribute('data-staking-policy');
                if (p && p !== state.stakingPolicy) {
                    state.stakingPolicy = p;
                    state.recUserEditedLoss = false;
                    render(true);
                }
            });
        });

        const recLossInp = document.getElementById('htcRecLoss');
        if (recLossInp) recLossInp.addEventListener('change', () => {
            state.recLossM = Math.max(0, parseFloat(recLossInp.value) || 0);
            state.recUserEditedLoss = true;
            render(true);
        });
        const recTargetInp = document.getElementById('htcRecTarget');
        if (recTargetInp) recTargetInp.addEventListener('change', () => {
            state.recTargetM = Math.max(0, parseFloat(recTargetInp.value) || 0);
            render(true);
        });
        const recKInp = document.getElementById('htcRecK');
        if (recKInp) recKInp.addEventListener('change', () => {
            state.recK = Math.max(1, Math.min(100, parseInt(recKInp.value, 10) || 1));
            state.recUserEditedK = true;
            render(true);
        });
        root.querySelectorAll('[data-rec-target]').forEach(el => {
            el.addEventListener('click', () => {
                state.recTargetM = Math.max(0, parseFloat(el.getAttribute('data-rec-target')) || 0);
                render(true);
            });
        });
        root.querySelectorAll('[data-rec-steps]').forEach(el => {
            el.addEventListener('click', () => {
                state.recMaxSteps = Math.max(0, Math.min(12, parseInt(el.getAttribute('data-rec-steps'), 10) || 0));
                state.recUserEditedLoss = false;
                render(true);
            });
        });
        const chkMin1x = document.getElementById('chkHtcMin1x');
        if (chkMin1x) chkMin1x.addEventListener('change', () => {
            state.recMin1x = !!chkMin1x.checked;
            state.recUserEditedLoss = false;
            render(true);
        });
        const recResetBtn = document.getElementById('btnHtcRecReset');
        if (recResetBtn) recResetBtn.addEventListener('click', () => {
            state.recUserEditedLoss = false;
            state.recUserEditedK = false;
            syncRecoveryDefaultsFromMode(true);
            render(true);
        });

        const toggleGuideBtn = document.getElementById('btnToggleMetricGuide');
        if (toggleGuideBtn) toggleGuideBtn.addEventListener('click', () => { state.showMetricGuide = !state.showMetricGuide; render(true); });
        const closeGuideBtn = document.getElementById('btnCloseMetricGuide');
        if (closeGuideBtn) closeGuideBtn.addEventListener('click', () => { state.showMetricGuide = false; render(true); });

        root.querySelectorAll('[data-below-len]').forEach(el => {
            el.addEventListener('click', () => {
                state.belowLenFilter = el.getAttribute('data-below-len') || 'ALL';
                render(true);
            });
        });

        const toggleBelowBtn = document.getElementById('btnToggleBelowMode');
        if (toggleBelowBtn) toggleBelowBtn.addEventListener('click', () => { state.belowOnlyBelow = !state.belowOnlyBelow; render(true); });

        root.querySelectorAll('[data-led-preset]').forEach(el => {
            el.addEventListener('click', () => {
                applyPreset(el.getAttribute('data-led-preset'));
                state.showAllRows = false;
                state.recUserEditedLoss = false;
                render(true);
            });
        });

        root.querySelectorAll('[data-play-filter]').forEach(el => {
            el.addEventListener('click', () => { state.ledgerPlayFilter = el.getAttribute('data-play-filter') || 'ALL'; render(true); });
        });

        const pendingRowEl = document.getElementById('htcPendingRow');
        if (pendingRowEl) pendingRowEl.addEventListener('click', () => { state.pendingExpanded = !state.pendingExpanded; render(true); });

        root.querySelectorAll('[data-row-date]').forEach(el => {
            el.addEventListener('click', () => {
                const dt = el.getAttribute('data-row-date');
                if (!dt) return;
                if (state.expandedDates.has(dt)) state.expandedDates.delete(dt);
                else state.expandedDates.add(dt);
                render(true);
            });
        });

        const expBtn = document.getElementById('btnHtcExpandAll');
        if (expBtn) expBtn.addEventListener('click', () => { state.expandAll = !state.expandAll; render(true); });

        const showAllBtn = document.getElementById('btnHtcShowAll');
        if (showAllBtn) showAllBtn.addEventListener('click', () => { state.showAllRows = !state.showAllRows; render(true); });

        const fromInp = document.getElementById('htcFromDate');
        const toInp = document.getElementById('htcToDate');
        if (fromInp) fromInp.addEventListener('change', () => { state.ledgerPreset = 'custom'; state.fromDate = fromInp.value; state.recUserEditedLoss = false; render(true); });
        if (toInp) toInp.addEventListener('change', () => { state.ledgerPreset = 'custom'; state.toDate = toInp.value; state.recUserEditedLoss = false; render(true); });

        const mode = state.data?.today?.modes?.[state.activeMode];
        const tp = activeSim?.todayPlan;
        const sc = (mode?.sizing === 'FIXED_BUDGET' ? state.budgetScale : 1.0) * ((state.stakingPolicy === 'AUTO_REC' && tp) ? tp.x : 1.0);
        root.querySelectorAll('[data-copy-set]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!mode) return;
                const kind = btn.getAttribute('data-copy-set');
                if (kind === 'bet') copyText((mode.betNumbers || []).join(', '), `Đã sao chép ${mode.betNumbers.length} số đánh!`);
                else if (kind === 'excl') copyText((mode.excludedNumbers || []).join(', '), `Đã sao chép ${mode.excludedNumbers.length} số loại trừ!`);
                else if (kind === 'alloc') {
                    const txt = (mode.allocations || []).map(a => `${a.num} x ${fmtM(a.stakeM, false, sc)}`).join(' | ');
                    copyText(txt, `Đã sao chép dàn số kèm tiền (${fmtMultX((state.stakingPolicy === 'AUTO_REC' && tp) ? tp.x : 1)})!`);
                }
            });
        });
    }

    // Ghép số liệu thống kê theo ngưỡng nghỉ đang chọn vào dữ liệu hiển thị
    function applyCapToData() {
        const d = state.data;
        const cv = d?.capVariants?.[state.capKey];
        if (!cv) return;
        for (const id of Object.keys(cv)) {
            const v = cv[id];
            const m = d.today?.modes?.[id];
            if (m) Object.assign(m, { played: v.played, skipReason: v.skipReason, stats20Y: v.stats20Y, stats3Y: v.stats3Y, stats2026: v.stats2026 });
            const row = (d.comparisonSummary || []).find(r => r.id === id);
            if (row) Object.assign(row, { stats20Y: v.stats20Y, stats3Y: v.stats3Y, stats2026: v.stats2026 });
        }
    }

    function renderCapSelector(compact = false) {
        const opts = [['75', 'Nghỉ khi > 75 con', 'Đánh tối đa 75 con'], ['83', 'Nghỉ khi ≥ 84 con', 'Đánh tối đa 83 con']];
        return `
            <div class="inline-flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-black">
                <span class="text-amber-900"><i class="bi bi-sign-stop-fill mr-1 text-amber-700"></i>${compact ? 'Ngưỡng nghỉ:' : 'Ngưỡng nghỉ không đánh:'}</span>
                ${opts.map(([k, lbl, tip]) => `<button type="button" data-cap-key="${k}" title="${tip}" class="rounded-lg border px-2.5 py-1 cursor-pointer transition ${state.capKey === k ? 'bg-amber-600 text-white border-amber-700' : 'bg-white text-slate-800 border-slate-300 hover:bg-amber-100'}">${lbl}</button>`).join('')}
            </div>
        `;
    }

    async function init() {
        const root = document.getElementById('headTailChainsRoot');
        try {
            const resp = await fetch('/api/head-tail-chains');
            const json = await resp.json();
            if (!json || !json.success) throw new Error(json?.error || 'Không tải được dữ liệu chuỗi Đầu/Đít.');
            state.data = json;
            state.activeMode = json.defaultModeId || 'anti_ht_94b_t50_b';
            const initMeta = getModeMeta(state.activeMode);
            state.compGroupFilter = initMeta?.group || 'ANTI_HIGH_K';
            try { const saved = window.localStorage && window.localStorage.getItem('htcCapKey'); if (saved === '75' || saved === '83') state.capKey = saved; } catch (e) { /* ignore */ }
            applyCapToData();
            applyPreset('2026');
            syncRecoveryDefaultsFromMode(true);
            render(false);
        } catch (err) {
            if (root) {
                root.innerHTML = `<div class="bm-card p-8 text-center text-rose-700 font-bold text-sm"><i class="bi bi-exclamation-triangle-fill mr-1"></i>${esc(err.message)}</div>`;
            }
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
