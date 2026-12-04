// Smoke test: render day-edge-radar.js & low-capital-optimal.js with a stub DOM using real service data.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

async function runUi(scriptFile, mountId, apiData) {
    const nodes = {};
    const mkNode = id => (nodes[id] = nodes[id] || { id, innerHTML: '', value: '', classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelectorAll: () => [], getAttribute: () => null });
    mkNode(mountId);
    const listeners = {};
    const document = {
        readyState: 'complete',
        getElementById: id => (id === mountId || nodes[id]) ? mkNode(id) : null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: (ev, fn) => { listeners[ev] = fn; }
    };
    const ctx = {
        document, window: { location: { pathname: '/' }, prompt() {} }, navigator: { clipboard: { writeText: async () => {} } },
        fetch: async () => ({ json: async () => apiData }), console, setTimeout, Date, Number, String, Math, JSON, Map, Set, Array, Object
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', scriptFile), 'utf8'), ctx);
    if (listeners.DOMContentLoaded) await listeners.DOMContentLoaded();
    await new Promise(r => setTimeout(r, 50));
    return nodes[mountId].innerHTML;
}

(async () => {
    const { getDayEdgeModernAiReport } = require('../lib/services/dayEdgeModernAiService');
    const { getLowCapitalOptimalReport } = require('../lib/services/lowCapitalOptimalService');
    const de = await getDayEdgeModernAiReport();
    const lc = await getLowCapitalOptimalReport();
    const h1 = await runUi('day-edge-radar.js', 'dayEdgeRoot', de);
    const h2 = await runUi('low-capital-optimal.js', 'lowCapitalOptimalMount', lc);
    const checks = [
        ['day-edge renders', h1.length > 5000],
        ['day-edge has long-horizon block', h1.includes('KIỂM ĐỊNH DÀI HẠN')],
        ['day-edge has no error banner', !h1.includes('Lỗi tải dữ liệu')],
        ['day-edge radar labeled experimental', h1.includes('THỬ NGHIỆM')],
        ['day-edge no "Đạt chuẩn!" claim', !h1.includes('Đạt chuẩn!')],
        ['day-edge has Super rebuild block', h1.includes('DỰNG LẠI SIÊU DÀN ĐỀ')],
        ['day-edge has Lo Monthly Champion block', h1.includes('ĐỀ XUẤT TỐT NHẤT DÀNH CHO LÔ')],
        ['day-edge has 36-Month Heatmap', h1.includes('Bản Đồ Lãi/Lỗ Từng Tháng')],
        ['day-edge has 15Y Lo comparison', h1.includes('Bảng Đối Chiếu Top 10 Phương Pháp Lô Đa AI')],
        ['day-edge ledger has max losing streak', h1.includes('Chuỗi thua max')],
        ['low-capital has Super rebuild row', h2.includes('dựng lại từ dữ liệu thô')],
        ['low-capital no "+1.89 Tỷ!" promise', !h2.includes('lãi +1.89 Tỷ!')],
        ['low-capital renders', h2.length > 5000],
        ['low-capital has 19-year strip', h2.includes('Kiểm định dài hạn 19 năm')],
        ['low-capital no error banner', !h2.includes('Lỗi tải')]
    ];
    let ok = true;
    for (const [name, pass] of checks) { console.log(`${pass ? 'ok' : 'FAIL'} - ${name}`); if (!pass) ok = false; }
    process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
