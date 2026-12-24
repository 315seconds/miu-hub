// ─── Constants ────────────────────────────────────────────────────────────────
// 위치 종류(store/warehouse/final/temp)는 DB locations.kind 가 원본이다. 창고 이름은 fetchLocations 가 채운다.
let WAREHOUSE = [];
const SOLD_PFX  = '공동판매';
const ADMIN_PIN = '1357';

// 연령 구간 색(채도 낮춤). 신선 → 오래됨 순서로 읽히는 상태 표시 용도
const AGE_COLORS = { '0-30일': '#7c9a6d', '31-60일': '#c8a04a', '61-90일': '#cf8a4f', '90일+': '#b4503f' };
// 차트(canvas)는 CSS 변수를 못 읽어 토큰 값을 복사해 둔다: --miu-primary / 중립 / --miu-hairline / --miu-muted
const CHART = { primary: '#1e3a8a', neutral: '#cbd5e1', grid: '#e2e6ec', text: '#5b6472' };
if (typeof Chart !== 'undefined') Chart.defaults.color = CHART.text;
const chartH = n => Math.max(160, n * 34 + 48);


// ─── State ────────────────────────────────────────────────────────────────────
let allLocations    = [];
let closedLocations = [];
let activeCharts    = {};
let expandedCat     = null;
let pinBuffer       = '';
let closedItems     = [];

// ─── Init ─────────────────────────────────────────────────────────────────────
async function init() {
  [allLocations, closedLocations] = await Promise.all([fetchLocations(), fetchClosedLocations()]);
  renderSidebar();
  window.addEventListener('hashchange', route);
  await route();
}

// ─── Router ───────────────────────────────────────────────────────────────────
async function route() {
  showLoading(true);
  destroyCharts();
  expandedCat = null;
  const hash = location.hash || '#home';
  try {
    if (hash === '#home') {
      await renderHome();
    } else if (hash === '#closed') {
      await renderClosed();
    } else if (hash.startsWith('#loc/')) {
      await renderLocation(decodeURIComponent(hash.slice(5)));
    }
    updateFooter();
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="miu-state compact">
      <div class="miu-state-icon"><i class="ph-bold ph-warning-circle"></i></div>
      <div class="miu-state-title">불러오지 못했어요</div>
      <div class="miu-state-desc">${miuFmt.esc(e.message)}</div>
      <button class="miu-btn miu-btn-primary" onclick="route()">다시 시도</button>
    </div>`;
  } finally {
    showLoading(false);
  }
  highlightNav();
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
function renderSidebar() {
  const stores = allLocations.filter(l => !WAREHOUSE.includes(l.name));
  const wh     = allLocations.filter(l =>  WAREHOUSE.includes(l.name));

  document.getElementById('nav').innerHTML = `
    <div class="sidebar-section">
      ${navItem('#home', iconHome(), '전체 현황')}
    </div>
    <div class="sidebar-section">
      <div class="sidebar-section-label">매장</div>
      ${stores.map(l => navItem(`#loc/${enc(l.name)}`, iconDot(), l.name)).join('')}
    </div>
    ${wh.length ? `<div class="sidebar-section">
      <div class="sidebar-section-label">창고</div>
      ${wh.map(l => navItem(`#loc/${enc(l.name)}`, iconDot(), l.name + '<span class="tag-warehouse">창고</span>')).join('')}
    </div>` : ''}
    ${closedLocations.length ? `<div class="sidebar-section">
      <div class="sidebar-section-label">철수</div>
      ${navItem('#closed', iconClosed(), '철수 후 남은 재고')}
    </div>` : ''}
  `;

  // 모바일 탭 바 렌더링
  const bar = document.getElementById('mobile-tab-bar');
  if (bar) {
    bar.innerHTML = [
      `<a class="mob-tab miu-tab" href="#home">전체</a>`,
      ...stores.map(l => `<a class="mob-tab miu-tab" href="#loc/${enc(l.name)}">${l.name}</a>`),
      ...wh.map(l => `<a class="mob-tab miu-tab" href="#loc/${enc(l.name)}">${l.name} 창고</a>`),
      ...(closedLocations.length ? [`<a class="mob-tab miu-tab" href="#closed">철수 재고</a>`] : []),
    ].join('');
  }
}

function navItem(href, icon, label) {
  return `<a class="nav-item" href="${href}">${icon}${label}</a>`;
}

function highlightNav() {
  const cur = location.hash || '#home';
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.getAttribute('href') === cur);
  });
  document.querySelectorAll('.mob-tab').forEach(el => {
    const active = el.getAttribute('href') === cur;
    el.classList.toggle('active', active);
    el.classList.toggle('on', active);
    if (active) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  });
}

// 차트 범례(차트 옵션은 그대로 두고 DOM으로): [색 클래스, 라벨]
function chartLegend(items) {
  return `<div class="chart-legend">${items.map(([c, t]) => `<span><i class="lg-dot ${c}"></i>${t}</span>`).join('')}</div>`;
}

// ─── Home page ────────────────────────────────────────────────────────────────
async function renderHome() {
  const names  = allLocations.map(l => l.name);
  const stores = allLocations.filter(l => !WAREHOUSE.includes(l.name)).map(l => l.name);

  const [counts, oldCounts, sales, stBanner] = await Promise.all([
    fetchCounts(names),
    fetchOldCounts(names, 365),
    fetchMonthlySales(null),
    fetchStocktakeBanner(),
  ]);

  const totalStock   = counts.reduce((s, c) => s + c.count, 0);
  const totalRevenue = Object.values(sales).reduce((s, v) => s + v.revenue, 0);
  const totalOld     = oldCounts.reduce((s, c) => s + c.count, 0);
  const totalSold    = Object.values(sales).reduce((s, v) => s + v.count, 0);

  document.getElementById('content').innerHTML = `
    ${stBanner}
    <div class="dash-section">
      <div class="miu-section-head" style="padding:0">
        <span class="miu-section-num">01</span>
        <span class="miu-section-label">전체 요약</span>
        <span class="miu-section-divider"></span>
        <button class="miu-icon-btn dash-refresh-desk" onclick="route()" aria-label="새로고침" style="margin-left:6px">
          <i class="ph-bold ph-arrow-clockwise"></i>
        </button>
      </div>
      <div class="dash-stats">
        <div class="miu-stat">
          <div class="miu-stat-label">전체 재고</div>
          <div class="miu-stat-value">${fmt(totalStock)}</div>
          <div class="dash-stat-sub">모든 위치 합산</div>
        </div>
        <div class="miu-stat">
          <div class="miu-stat-label">이달 매출</div>
          <div class="miu-stat-value">${fmtMoney(totalRevenue)}</div>
          <div class="dash-stat-sub">${thisMonth()} · ${fmt(totalSold)}건</div>
        </div>
        <div class="miu-stat">
          <div class="miu-stat-label">장기재고 365일+</div>
          <div class="miu-stat-value">${fmt(totalOld)}</div>
          <div class="dash-stat-sub">전체 대비 ${totalStock ? pct(totalOld, totalStock) : '0%'}</div>
        </div>
        <div class="miu-stat">
          <div class="miu-stat-label">운영 매장</div>
          <div class="miu-stat-value">${stores.length}</div>
          <div class="dash-stat-sub">창고 ${WAREHOUSE.filter(w => names.includes(w)).length}개 별도</div>
        </div>
      </div>
    </div>

    <div class="dash-section">
      <div class="miu-section-head" style="padding:0">
        <span class="miu-section-num">02</span>
        <span class="miu-section-label">위치별 현재 재고</span>
        <span class="miu-section-divider"></span>
      </div>
      <div class="dash-panel">
        ${chartLegend([['primary', '매장'], ...(WAREHOUSE.some(w => names.includes(w)) ? [['neutral', '창고']] : [])])}
        <div class="chart-wrap" style="height:${chartH(names.length)}px"><canvas id="chart-stock"></canvas></div>
      </div>
    </div>

    <div class="dash-section">
      <div class="miu-section-head" style="padding:0">
        <span class="miu-section-num">03</span>
        <span class="miu-section-label">이달 매장별 매출</span>
        <span class="miu-section-divider"></span>
      </div>
      <div class="dash-panel">
        ${chartLegend([['primary', '운영 매장'], ...(closedLocations.some(l => sales[l.name]?.revenue > 0) ? [['neutral', '철수']] : [])])}
        <div class="chart-wrap" style="height:${chartH(stores.length + closedLocations.filter(l => sales[l.name]?.revenue > 0).length)}px"><canvas id="chart-sales"></canvas></div>
      </div>
    </div>

    <div class="dash-section">
      <div class="miu-section-head" style="padding:0">
        <span class="miu-section-num">04</span>
        <span class="miu-section-label">장기재고 · 365일 이상</span>
        <span class="miu-section-divider"></span>
      </div>
      <div class="dash-panel">
        ${renderOldTable(counts, oldCounts)}
      </div>
    </div>
  `;

  drawStockChart(counts);
  drawSalesChart(stores, sales, closedLocations.map(l => l.name));
}

function renderOldTable(counts, oldCounts) {
  const rows = allLocations
    .map(l => ({
      name:  l.name,
      total: counts.find(c => c.name === l.name)?.count || 0,
      old:   oldCounts.find(c => c.name === l.name)?.count || 0,
    }))
    .filter(r => r.old > 0)
    .sort((a, b) => b.old - a.old);

  if (!rows.length) return '<div class="empty">90일 이상 장기재고 없음</div>';

  return `<div style="overflow-x:auto"><table>
    <thead><tr><th>위치</th><th>장기재고</th><th>전체 재고</th><th>비율</th><th class="viz-col">시각화</th></tr></thead>
    <tbody>${rows.map(r => `<tr>
      <td>${r.name}${WAREHOUSE.includes(r.name) ? '<span class="tag-warehouse">창고</span>' : ''}</td>
      <td><span class="badge badge-red">${fmt(r.old)}</span></td>
      <td>${fmt(r.total)}</td>
      <td>${pct(r.old, r.total)}</td>
      <td class="viz-col" style="width:140px">
        <div class="old-bar-bg">
          <div class="old-bar-fill" style="width:${Math.min(r.old/r.total*100,100)}%"></div>
        </div>
      </td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

// ─── Location detail ──────────────────────────────────────────────────────────
async function renderLocation(name) {
  const isWh = WAREHOUSE.includes(name);
  if (!allLocations.find(l => l.name === name)) {
    document.getElementById('content').innerHTML = '<div class="empty">위치를 찾을 수 없습니다.</div>';
    return;
  }

  const items = await fetchItems(name);

  // Fetch in parallel; store-specific data only for non-warehouses
  const fetches = [fetchPriceChangeMap(items)];
  if (!isWh) {
    fetches.push(fetchStoreSales(name));
    fetches.push(fetchArrivalMap(name));
    fetches.push(fetchYesterdayCatSales(name));
    fetches.push(fetchMonthlyCatSales(name));
  }
  const [priceChangeMap, sales = [], arrivalMap = {}, yestSales = {}, monthlyCatSales = {}] = await Promise.all(fetches);

  const cats    = buildCategoryStats(items, arrivalMap, priceChangeMap);
  const buckets = calcAgeBuckets(items, arrivalMap);
  const monthRev  = (sales || []).reduce((s, i) => s + (i.price || 0), 0);
  const oldCount  = items.filter(i => getArrivalAge(i, arrivalMap) > 90).length;
  const yestTotal = Object.values(yestSales).reduce((s, v) => s + v, 0);

  window.__currentLocationName = name;
  document.getElementById('content').innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">${miuFmt.esc(name)}${isWh ? '<span class="tag-warehouse" style="font-size:14px;padding:3px 10px">창고</span>' : ''}</div>
        <div class="page-sub">${isWh ? '보관 재고 현황' : '매장 재고 · 매출 현황'}</div>
      </div>
      <div class="page-actions">
        ${!isWh ? `<button class="btn-closure" onclick="initiateClosure(window.__currentLocationName)">철수완료</button>` : ''}
        <button class="btn-refresh refresh-dup" onclick="route()">${iconRefresh()} 새로고침</button>
      </div>
    </div>

    <div class="cards-row ${isWh ? 'cards-row-2' : ''}">
      <div class="miu-stat">
        <div class="miu-stat-label">현재 재고</div>
        <div class="miu-stat-value">${fmt(items.length)}</div>
        <div class="dash-stat-sub">${cats.length}개 카테고리</div>
      </div>
      ${!isWh ? `
      <div class="miu-stat">
        <div class="miu-stat-label">이달 매출</div>
        <div class="miu-stat-value">${fmtMoney(monthRev)}</div>
        <div class="dash-stat-sub">${thisMonth()} · ${fmt((sales||[]).length)}건</div>
      </div>
      <div class="miu-stat">
        <div class="miu-stat-label">어제 판매</div>
        <div class="miu-stat-value">${fmt(yestTotal)}</div>
        <div class="dash-stat-sub">건 · ${yesterday()}</div>
      </div>` : ''}
      <div class="miu-stat">
        <div class="miu-stat-label">장기재고 90일+</div>
        <div class="miu-stat-value">${fmt(oldCount)}</div>
        <div class="dash-stat-sub">${items.length ? pct(oldCount, items.length) : '0%'} (매장 도착 기준)</div>
      </div>
    </div>

    ${!isWh ? renderDeadStockAlert(cats) : ''}

    <div class="section-card">
      <h3>카테고리별 재고 현황 <span class="h3-sub">(눌러서 연령 분포 확인)</span></h3>
      <div class="cat-grid" id="cat-grid">
        ${renderCatGrid(cats, yestSales, monthlyCatSales)}
      </div>
    </div>

    <div class="section-card">
      <h3>전체 재고 연령 분포 <span class="h3-sub">매장 도착일 기준</span></h3>
      <div class="chart-wrap" style="height:150px"><canvas id="chart-age"></canvas></div>
    </div>
  `;

  drawAgeChart(buckets);
  document.getElementById('cat-grid').addEventListener('click', onCatClick);
}

function renderCatGrid(cats, yestSales = {}, monthlyCatSales = {}) {
  if (!cats.length) return '<div class="empty">재고 없음</div>';
  const total = cats.reduce((s, c) => s + c.total, 0);

  return cats.map((c, i) => {
    const sold30 = monthlyCatSales[c.name] || 0;
    const strDenom = sold30 + c.total;
    const str = strDenom > 0 ? Math.round(sold30 / strDenom * 100) : 0;
    const strColor = str >= 50 ? 'var(--miu-success-text)' : str >= 20 ? 'var(--miu-warning-text)' : 'var(--miu-error-text)';
    const strLabel = str >= 50 ? '빠름' : str >= 20 ? '보통' : '느림';

    const ySold = yestSales[c.name] || 0;
    const yestHtml = ySold > 0
      ? `<div class="cat-yest-badge">어제 ${ySold}건</div>`
      : `<div class="cat-yest-zero">어제 0건</div>`;

    return `
      <div class="cat-card" data-cat-idx="${i}">
        <div class="cat-card-name" title="${c.name}">${c.name}</div>
        <div class="cat-card-count">${fmt(c.total)}</div>
        <div class="cat-age-bar">
          ${mkAgeSeg(c.d30, c.total, AGE_COLORS['0-30일'])}
          ${mkAgeSeg(c.d60, c.total, AGE_COLORS['31-60일'])}
          ${mkAgeSeg(c.d90, c.total, AGE_COLORS['61-90일'])}
          ${mkAgeSeg(c.old, c.total, AGE_COLORS['90일+'])}
        </div>
        <div class="cat-str">
          <span style="color:${strColor};font-weight:600">${str}%</span>
          <span style="color:var(--miu-muted)"> 소진 · ${strLabel}</span>
        </div>
        ${yestHtml}
      </div>
    `;
  }).join('');
}

function mkAgeSeg(n, total, color) {
  if (!n) return '';
  const w = Math.max(Math.round(n / total * 100), 2);
  return `<div class="cat-age-seg" style="width:${w}%;background:${color}" title="${n}개"></div>`;
}

function onCatClick(e) {
  const card = e.target.closest('.cat-card');
  if (!card) return;

  const idx  = parseInt(card.dataset.catIdx);
  const grid = document.getElementById('cat-grid');

  grid.querySelectorAll('.cat-expand').forEach(el => el.remove());
  grid.querySelectorAll('.cat-card').forEach(el => el.classList.remove('expanded'));

  if (expandedCat === idx) { expandedCat = null; return; }
  expandedCat = idx;
  card.classList.add('expanded');

  const cats = window.__cats || [];
  const cat  = cats[idx];
  if (!cat) return;

  const panel = document.createElement('div');
  panel.className = 'cat-expand show';
  panel.innerHTML = `
    <div class="cat-expand-title" style="display:flex;align-items:center;justify-content:space-between">
      <span>${cat.name} — 매장 도착일 기준 연령 분포</span>
      <button class="btn-csv-dl" onclick="downloadCatCSV(${idx})">CSV 다운로드</button>
    </div>
    <div class="age-breakdown">
      ${ageBox('0–30일',  cat.d30,  AGE_COLORS['0-30일'], 'd30')}
      ${ageBox('31–60일', cat.d60,  AGE_COLORS['31-60일'], 'd60')}
      ${ageBox('61–90일', cat.d90,  AGE_COLORS['61-90일'], 'd90')}
      ${ageBox('90일+',   cat.old,  AGE_COLORS['90일+'], 'old')}
    </div>
    <div class="barcode-list-wrap"></div>
  `;

  panel.querySelector('.age-breakdown').addEventListener('click', e => {
    const box = e.target.closest('[data-bucket]');
    if (!box) return;
    const bucket = box.dataset.bucket;
    const wrap = panel.querySelector('.barcode-list-wrap');
    const barcodes = (cat.barcodes || {})[bucket] || [];
    const isActive = wrap.dataset.activeBucket === bucket;
    panel.querySelectorAll('[data-bucket]').forEach(b => b.classList.remove('active'));
    if (isActive) {
      wrap.innerHTML = '';
      wrap.dataset.activeBucket = '';
    } else {
      box.classList.add('active');
      wrap.dataset.activeBucket = bucket;
      wrap.innerHTML = renderBarcodeList(barcodes, bucket);
    }
  });

  card.after(panel);
}

function ageBox(label, val, color, bucket) {
  const clickable = val > 0 && bucket;
  return `<div class="age-bucket${clickable ? ' age-bucket-clickable' : ''}" style="background:color-mix(in srgb, ${color} 18%, var(--miu-canvas));border-top:3px solid ${color}"${clickable ? ` data-bucket="${bucket}"` : ''}>
    <div class="bk-label">${label}</div>
    <div class="bk-val">${fmt(val)}</div>
    ${clickable ? `<div class="bk-hint">목록 보기 <i class="ph-bold ph-caret-down"></i></div>` : ''}
  </div>`;
}

function renderBarcodeList(barcodes, bucket) {
  if (!barcodes.length) return '<div class="empty" style="padding:10px 0">바코드 없음</div>';
  return `<div class="barcode-list">${barcodes.map(b => {
    if (typeof b === 'string') return `<span class="barcode-chip">${b}</span>`;
    const hasPriceChange = b.priceChangedDaysAgo != null;
    const urgent = bucket === 'old' && hasPriceChange;
    const badge = hasPriceChange ? `<span class="chip-badge"><i class="ph-bold ph-coins"></i> ${b.priceChangedDaysAgo}일 전</span>` : '';
    return `<span class="barcode-chip${urgent ? ' barcode-chip-urgent' : ''}">${b.barcode}${badge}</span>`;
  }).join('')}</div>`;
}

function downloadCatCSV(idx) {
  const cat = (window.__cats || [])[idx];
  const loc = window.__currentLocationName || '';
  if (!cat) return;
  const buckets = [
    ['d30', '0-30일'], ['d60', '31-60일'], ['d90', '61-90일'], ['old', '90일+']
  ];
  const rows = [['바코드', '카테고리', '위치', '가격', '연령구간', '체류일수(일)']];
  for (const [key, label] of buckets) {
    for (const item of (cat.barcodes[key] || [])) {
      rows.push([item.barcode, cat.name, loc, item.price, label, item.age]);
    }
  }
  const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${loc}_${cat.name}_재고현황.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Dead stock alert ─────────────────────────────────────────────────────────
function renderDeadStockAlert(cats) {
  const alerts = cats
    .filter(c => c.old > 0)
    .sort((a, b) => (b.old / b.total) - (a.old / a.total));

  if (!alerts.length) {
    return `
    <div class="section-card ok">
      <h3>장기재고 처리 권장</h3>
      <div class="empty" style="color:var(--miu-success-text);padding:12px 0">90일 이상 장기재고 없음</div>
    </div>`;
  }

  const rows = alerts.map(c => {
    const ratio = Math.round(c.old / c.total * 100);
    const urgency = ratio >= 50 ? { color: 'var(--miu-error)', text: 'var(--miu-error-text)', cls: 'danger', label: '긴급' }
                  : ratio >= 25 ? { color: 'var(--miu-warning)', text: 'var(--miu-warning-text)', cls: 'warn', label: '주의' }
                  :               { color: 'var(--miu-muted-soft)', text: 'var(--miu-muted)', cls: 'muted', label: '모니터링' };
    return `
      <div class="dead-stock-row">
        <div class="ds-name">${c.name}</div>
        <div class="ds-bar-wrap">
          <div class="ds-bar-bg">
            <div class="ds-bar-fill" style="width:${ratio}%;background:${urgency.color}"></div>
          </div>
          <span class="ds-pct" style="color:${urgency.text}">${ratio}%</span>
        </div>
        <div class="ds-detail">${fmt(c.old)}개 / 전체 ${fmt(c.total)}개</div>
        <span class="ds-badge miu-chip ${urgency.cls}">${urgency.label}</span>
      </div>`;
  }).join('');

  return `
  <div class="section-card bad">
    <h3>장기재고 처리 권장 <span class="h3-sub">90일 이상 · 매장 도착일 기준 · 비율 순</span></h3>
    <div class="dead-stock-list">${rows}</div>
  </div>`;
}

// ─── Charts ───────────────────────────────────────────────────────────────────
function drawStockChart(counts) {
  const ctx = document.getElementById('chart-stock');
  if (!ctx) return;
  const sorted = [...counts].sort((a, b) => b.count - a.count);
  activeCharts.stock = new Chart(ctx, {
    type: 'bar',
    data: {
      labels:   sorted.map(c => c.name),
      datasets: [{ data: sorted.map(c => c.count),
        backgroundColor: sorted.map(c => WAREHOUSE.includes(c.name) ? CHART.neutral : CHART.primary),
        borderRadius: 5 }]
    },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: CHART.grid }, ticks: { font: { size: 12 } } },
        y: { grid: { display: false }, ticks: { font: { size: 13 }, autoSkip: false } },
      }
    }
  });
}

function drawSalesChart(stores, sales, closedNames = []) {
  const ctx = document.getElementById('chart-sales');
  if (!ctx) return;

  const activeData = stores
    .map(n => ({ name: n, rev: sales[n]?.revenue || 0, closed: false }))
    .sort((a, b) => b.rev - a.rev);

  const closedData = closedNames
    .map(n => ({ name: n + ' (철수)', rev: sales[n]?.revenue || 0, closed: true }))
    .filter(d => d.rev > 0)
    .sort((a, b) => b.rev - a.rev);

  const data = [...activeData, ...closedData];

  activeCharts.sales = new Chart(ctx, {
    type: 'bar',
    data: {
      labels:   data.map(d => d.name),
      datasets: [{ data: data.map(d => d.rev), backgroundColor: data.map(d => d.closed ? CHART.neutral : CHART.primary), borderRadius: 5 }]
    },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: CHART.grid }, ticks: { font: { size: 12 }, callback: v => fmtShort(v) } },
        y: { grid: { display: false }, ticks: { font: { size: 13 }, autoSkip: false } }
      }
    }
  });
}

function drawAgeChart(buckets) {
  const ctx = document.getElementById('chart-age');
  if (!ctx) return;
  const labels = Object.keys(AGE_COLORS);
  activeCharts.age = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['재고 연령'],
      datasets: labels.map(k => ({
        label: k, data: [buckets[k] || 0],
        backgroundColor: AGE_COLORS[k], borderRadius: 4
      }))
    },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { font: { size: 12 }, boxWidth: 12 } } },
      scales: {
        x: { stacked: true, grid: { color: CHART.grid }, ticks: { font: { size: 12 } } },
        y: { stacked: true, grid: { display: false }, ticks: { display: false } }
      }
    }
  });
}

// ─── Closure ──────────────────────────────────────────────────────────────────
function initiateClosure(name) {
  pinBuffer = '';
  const overlay = document.createElement('div');
  overlay.id = 'pin-overlay';
  overlay.className = 'pin-overlay';
  overlay.innerHTML = `
    <div class="pin-modal">
      <div class="pin-title">관리자 인증</div>
      <div class="pin-subtitle"><strong>${miuFmt.esc(name)}</strong> 철수 처리</div>
      <div class="pin-dots" id="pin-dots">
        <span class="pin-dot"></span><span class="pin-dot"></span>
        <span class="pin-dot"></span><span class="pin-dot"></span>
      </div>
      <div class="pin-error" id="pin-error"></div>
      <div class="pin-pad">
        ${[1,2,3,4,5,6,7,8,9].map(n => `<button class="pin-key" onclick="pinPress('${n}')">${n}</button>`).join('')}
        <button class="pin-key pin-key-empty"></button>
        <button class="pin-key" onclick="pinPress('0')">0</button>
        <button class="pin-key pin-key-del" onclick="pinDel()" aria-label="지우기"><i class="ph-bold ph-backspace"></i></button>
      </div>
      <button class="pin-cancel" onclick="closePinModal()">취소</button>
    </div>
  `;
  document.body.appendChild(overlay);
}

function pinPress(digit) {
  if (pinBuffer.length >= 4) return;
  pinBuffer += digit;
  updatePinDots();
  if (pinBuffer.length === 4) setTimeout(checkPin, 150);
}

function pinDel() {
  pinBuffer = pinBuffer.slice(0, -1);
  updatePinDots();
  const el = document.getElementById('pin-error');
  if (el) el.textContent = '';
}

function updatePinDots() {
  document.querySelectorAll('.pin-dot').forEach((d, i) => d.classList.toggle('filled', i < pinBuffer.length));
}

function closePinModal() {
  const overlay = document.getElementById('pin-overlay');
  if (overlay) overlay.remove();
  pinBuffer = '';
}

async function checkPin() {
  if (pinBuffer !== ADMIN_PIN) {
    const el = document.getElementById('pin-error');
    if (el) el.textContent = '핀번호가 올바르지 않습니다';
    pinBuffer = '';
    updatePinDots();
    return;
  }
  const name = window.__currentLocationName;
  closePinModal();
  showLoading(true);
  try {
    const { error } = await sb.from('locations').update({ is_active: false }).eq('name', name);
    if (error) throw error;
    closedLocations.push({ name });
    allLocations = allLocations.filter(l => l.name !== name);
    renderSidebar();
    location.hash = '#closed';
    await route();
  } catch (e) {
    window.miuToast('철수 처리 중 오류가 발생했습니다: ' + e.message, 'error');
    return;
  } finally {
    showLoading(false);
  }
  openPopupReport(name);
}

async function openPopupReport(name) {
  const dialog = document.getElementById('popup-report');
  const form = dialog.querySelector('form');
  const fields = form.querySelector('.report-fields');
  const notice = form.querySelector('[role="status"]');
  const later = form.querySelector('[type="button"]');
  const submit = form.querySelector('[type="submit"]');
  const { start, end, address, kiosks, qty } = form.elements;
  const controller = new AbortController();

  form.reset();
  dialog.querySelector('h2').textContent = `${name} 팝업 매출 리포트를 생성할까요?`;
  fields.hidden = true;
  submit.disabled = true;
  later.disabled = false;
  later.onclick = () => dialog.close();
  dialog.oncancel = e => { if (later.disabled) e.preventDefault(); };
  dialog.onclose = () => controller.abort();
  notice.textContent = '최근 판매 기간과 지점 정보를 불러오는 중입니다.';
  dialog.showModal();

  let defaults = {};
  try {
    const { data, error } = await sb.rpc('popup_report_defaults', { p_store: name })
      .abortSignal(controller.signal);
    if (error) throw error;
    defaults = data || {};
    notice.textContent = '';
  } catch {
    notice.textContent = '기본값을 불러오지 못했습니다. 직접 입력해 주세요.';
  }
  if (!dialog.open || controller.signal.aborted) return;
  if (defaults.has_pending) {
    notice.textContent = '이미 매출 리포트 생성 요청이 접수되어 대기 중이거나 처리 중입니다.';
    return;
  }
  start.value = defaults.start_date || '';
  end.value = defaults.end_date || '';
  address.value = defaults.location || '';
  kiosks.value = (defaults.kiosks || []).join(', ');
  qty.value = defaults.input_qty ?? '';
  const qtyHint = form.querySelector('.report-qty-hint');
  if (qtyHint) {
    const hasAutoQty = Number(defaults.input_qty) > 0;
    qtyHint.hidden = !hasAutoQty;
    qtyHint.textContent = hasAutoQty
      ? `이동 이력 자동 계산: 총 투입 ${Number(defaults.input_in_qty || 0).toLocaleString()} − 중간 회수 ${Number(defaults.input_out_qty || 0).toLocaleString()} = ${Number(defaults.input_qty).toLocaleString()}벌`
      : '';
  }
  form.querySelector('.miu-badge').hidden = !defaults.is_known_store;
  fields.hidden = false;
  submit.disabled = false;

  form.onsubmit = async e => {
    e.preventDefault();
    if (submit.disabled) return;
    const days = (end.valueAsNumber - start.valueAsNumber) / 86400000;
    if (days < 0 || days > 92) {
      notice.textContent = '시작일과 종료일의 차이는 0~92일이어야 합니다.';
      end.focus();
      return;
    }
    const codes = kiosks.value.split(/[,\s]+/).filter(Boolean);
    if (codes.some(code => !/^\d{4}$/.test(code))) {
      notice.textContent = '키오스크 코드는 네 자리 숫자로 입력하고 여러 대는 쉼표로 구분해 주세요.';
      kiosks.focus();
      return;
    }
    submit.disabled = later.disabled = true;
    notice.textContent = '리포트 생성을 요청하는 중입니다.';
    try {
      const { error } = await sb.rpc('request_popup_report', {
        p_store: name, p_start_date: start.value, p_end_date: end.value,
        p_location: address.value.trim() || null, p_kiosks: codes.length ? codes : null,
        p_input_qty: qty.value ? qty.valueAsNumber : null,
      });
      if (error) throw error;
      dialog.close();
      window.miuToast('매출 리포트 생성을 요청했습니다. 완료 시 텔레그램으로 알려드립니다.', 'ok');
    } catch (error) {
      notice.textContent = error.code === 'P0001' ? error.message : '철수 처리는 완료됐습니다. 리포트 요청을 다시 시도해 주세요.';
      later.disabled = false;
      submit.disabled = error.message === '이미 생성 요청이 진행 중입니다';
    }
  };
}

// ─── Closed locations page ────────────────────────────────────────────────────
async function renderClosed() {
  if (!closedLocations.length) {
    document.getElementById('content').innerHTML = `
      <div class="page-header">
        <div><div class="page-title">철수 후 남은 재고</div>
        <div class="page-sub">철수된 매장에 전산상 남아있는 바코드</div></div>
      </div>
      <div class="empty">철수된 매장이 없습니다.</div>`;
    return;
  }

  const results = await Promise.all(
    closedLocations.map(l => fetchItems(l.name).then(items => ({ name: l.name, items })))
  );
  const withItems = results.filter(r => r.items.length > 0);
  closedItems = results.flatMap(r => r.items.map(i => ({ ...i, storeName: r.name })));
  window.__closedStores = withItems;

  const totalCount = closedItems.length;

  document.getElementById('content').innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">철수 후 남은 재고</div>
        <div class="page-sub">철수된 매장 전산 잔여 바코드 · 총 ${fmt(totalCount)}건</div>
      </div>
      <div class="page-actions">
        ${withItems.length ? `<label class="closed-select-all-label"><input type="checkbox" id="chk-all-stores" checked onchange="toggleAllClosedStores(this.checked)"> 전체 선택</label>` : ''}
        <button class="btn-refresh" onclick="copyClosedBarcodes()">바코드 복사</button>
        <button class="btn-refresh" id="btn-closed-csv" onclick="downloadClosedCSV()">CSV 다운로드 (전체)</button>
        <button class="btn-refresh" id="btn-closed-lookup" onclick="openClosedInLookup()">물건조회에서 보기</button>
      </div>
    </div>
    ${!withItems.length
      ? '<div class="empty">모든 철수 매장의 재고가 정리됐습니다.</div>'
      : withItems.map(loc => `
        <div class="section-card">
          <div class="closed-store-header">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1">
              <input type="checkbox" class="store-chk" data-store="${miuFmt.esc(loc.name)}" checked onchange="updateClosedCSVBtn()">
              <span class="closed-store-title">${miuFmt.esc(loc.name)}</span>
            </label>
            <span class="closed-store-count">${fmt(loc.items.length)}건 남음</span>
          </div>
          <div class="barcode-chip-list">
            ${loc.items.map(i => `<span class="barcode-chip" title="${miuFmt.esc(i.category)}">${miuFmt.esc(i.barcode)}</span>`).join('')}
          </div>
        </div>`).join('')}
  `;
}

function copyClosedBarcodes() {
  if (!closedItems.length) return;
  navigator.clipboard.writeText(closedItems.map(i => i.barcode).join('\n'))
    .then(() => window.miuToast(`${closedItems.length}건 복사됐습니다.`, 'ok'));
}

function updateClosedCSVBtn() {
  const all = document.querySelectorAll('.store-chk');
  const checked = document.querySelectorAll('.store-chk:checked');
  const isAll = checked.length === all.length;
  const btn = document.getElementById('btn-closed-csv');
  if (btn) btn.textContent = isAll ? 'CSV 다운로드 (전체)' : `CSV 다운로드 (${checked.length}개 매장)`;
  const lBtn = document.getElementById('btn-closed-lookup');
  if (lBtn) lBtn.textContent = isAll ? '물건조회에서 보기' : `물건조회에서 보기 (${checked.length}개 매장)`;
  const allChk = document.getElementById('chk-all-stores');
  if (allChk) {
    allChk.indeterminate = checked.length > 0 && checked.length < all.length;
    allChk.checked = isAll;
  }
}

function toggleAllClosedStores(checked) {
  document.querySelectorAll('.store-chk').forEach(c => c.checked = checked);
  updateClosedCSVBtn();
}

function downloadClosedCSV() {
  const checkedNames = [...document.querySelectorAll('.store-chk:checked')].map(c => c.dataset.store);
  if (!checkedNames.length) { window.miuToast('다운받을 매장을 선택해주세요.', 'warn'); return; }
  const stores = (window.__closedStores || []).filter(s => checkedNames.includes(s.name));
  const rows = [['매장', '바코드', '카테고리', '가격']];
  stores.forEach(s => s.items.forEach(i => rows.push([s.name, i.barcode, i.category || '', i.price || 0])));
  const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  const d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `철수후잔여재고_${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}.csv`;
  a.click();
}

function openClosedInLookup() {
  const checkedNames = [...document.querySelectorAll('.store-chk:checked')].map(c => c.dataset.store);
  if (!checkedNames.length) { window.miuToast('매장을 선택해주세요.', 'warn'); return; }
  const stores = (window.__closedStores || []).filter(s => checkedNames.includes(s.name));
  const barcodes = stores.flatMap(s => s.items.map(i => i.barcode));
  if (!barcodes.length) { window.miuToast('조회할 물건이 없습니다.', 'warn'); return; }
  window.location.href = '../receiving/items.html?barcodes=' + barcodes.join(',');
}

// ─── Data ─────────────────────────────────────────────────────────────────────
async function fetchLocations() {
  const { data, error } = await sb.from('locations').select('id,name,is_active,kind').eq('is_active', true).in('kind', ['store', 'warehouse']).order('created_at');
  if (error) throw new Error('위치 목록을 불러오지 못했어요: ' + error.message);
  WAREHOUSE = (data || []).filter(l => l.kind === 'warehouse').map(l => l.name);
  return data || [];
}

async function fetchClosedLocations() {
  const { data, error } = await sb.from('locations').select('id,name').eq('is_active', false).eq('kind', 'store').order('created_at');
  if (error) throw new Error('철수 위치 목록을 불러오지 못했어요: ' + error.message);
  return data || [];
}

async function fetchCounts(names) {
  return Promise.all(names.map(async name => {
    const { count } = await sb.from('inventory_items').select('*', { count: 'exact', head: true })
      .eq('location', name).neq('status', 'sold');
    return { name, count: count || 0 };
  }));
}

async function fetchOldCounts(names, days) {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days);
  return Promise.all(names.map(async name => {
    const { count } = await sb.from('inventory_items').select('*', { count: 'exact', head: true })
      .eq('location', name).neq('status', 'sold').lt('created_at', cutoff.toISOString());
    return { name, count: count || 0 };
  }));
}

async function fetchMonthlySales(locationNames) {
  let storeNames = null;
  if (locationNames) {
    storeNames = locationNames.filter(n => !WAREHOUSE.includes(n)).map(n => SOLD_PFX + n);
    if (!storeNames.length) return {};
  }
  // 서버 응답 상한(5,000행)을 넘는 달이 있어(2026-05: 5,883건) 페이지로 나눠 받는다.
  const data = [];
  for (let from = 0; ; from += 1000) {
    let query = sb.from('sold_items').select('store,price').gte('sold_date', monthStart()).order('id').range(from, from + 999);
    if (storeNames) query = query.in('store', storeNames);
    const { data: page, error } = await query;
    if (error || !page?.length) break;
    data.push(...page);
    if (page.length < 1000) break;
  }
  const r = {};
  (data || []).forEach(item => {
    const loc = item.store.replace(SOLD_PFX, '');
    if (!r[loc]) r[loc] = { revenue: 0, count: 0 };
    r[loc].revenue += item.price || 0;
    r[loc].count++;
  });
  return r;
}

async function fetchItems(locationName) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('inventory_items')
      .select('barcode,category,price,created_at').eq('location', locationName).neq('status', 'sold').range(from, from + 999);
    if (error || !data?.length) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  return all;
}

async function fetchStoreSales(locationName) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('sold_items').select('sold_date,price')
      .eq('store', SOLD_PFX + locationName).gte('sold_date', monthStart())
      .order('sold_date', { ascending: false }).range(from, from + 999);
    if (error || !data?.length) break;
    all.push(...data);
    if (data.length < 1000) break;
  }
  return all;
}

// Returns barcode → session_date (latest arrival at this location via move sessions)
async function fetchArrivalMap(locationName) {
  try {
    // Step 1: get all approved move_sessions where to_location = this store
    const { data: sessions } = await sb.from('move_sessions')
      .select('id,session_date')
      .eq('to_location', locationName)
      .eq('status', 'approved');

    if (!sessions?.length) return {};

    const sessionDateMap = Object.fromEntries(sessions.map(s => [s.id, s.session_date]));
    const sessionIds = sessions.map(s => s.id);
    const map = {}; // barcode → latest session_date

    // Step 2: fetch session_items for those sessions in chunks
    const chunkSize = 50;
    for (let ci = 0; ci < sessionIds.length; ci += chunkSize) {
      const chunk = sessionIds.slice(ci, ci + chunkSize);
      let from = 0;
      while (true) {
        const { data, error } = await sb.from('session_items')
          .select('barcode,session_id')
          .in('session_id', chunk)
          .range(from, from + 999);
        if (error || !data?.length) break;
        data.forEach(row => {
          const date = sessionDateMap[row.session_id];
          if (date && (!map[row.barcode] || date > map[row.barcode])) {
            map[row.barcode] = date;
          }
        });
        if (data.length < 1000) break;
        from += 1000;
      }
    }
    return map;
  } catch {
    return {};
  }
}

// Returns { categoryName: count } for last 30 days sales at this store
async function fetchMonthlyCatSales(locationName) {
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const { data: sold } = await sb.from('sold_items')
      .select('barcode')
      .eq('store', SOLD_PFX + locationName)
      .gte('sold_date', cutoffStr);

    if (!sold?.length) return {};

    const barcodes = [...new Set(sold.map(s => s.barcode))];
    const catCounts = {};
    for (let i = 0; i < barcodes.length; i += 200) {
      const chunk = barcodes.slice(i, i + 200);
      const { data: items } = await sb.from('inventory_items')
        .select('barcode,category')
        .in('barcode', chunk);
      (items || []).forEach(item => {
        const cat = normalizeCatName(item.category);
        catCounts[cat] = (catCounts[cat] || 0) + 1;
      });
    }
    return catCounts;
  } catch {
    return {};
  }
}

// Returns { categoryName: count } for yesterday's sales at this store
async function fetchYesterdayCatSales(locationName) {
  try {
    const ymd = yesterdayStr();
    const { data: sold } = await sb.from('sold_items')
      .select('barcode')
      .eq('store', SOLD_PFX + locationName)
      .eq('sold_date', ymd);

    if (!sold?.length) return {};

    const barcodes = [...new Set(sold.map(s => s.barcode))];
    const catCounts = {};

    // Fetch categories in chunks
    for (let i = 0; i < barcodes.length; i += 200) {
      const chunk = barcodes.slice(i, i + 200);
      const { data: items } = await sb.from('inventory_items')
        .select('barcode,category')
        .in('barcode', chunk);
      (items || []).forEach(item => {
        const cat = normalizeCatName(item.category);
        catCounts[cat] = (catCounts[cat] || 0) + 1;
      });
    }
    return catCounts;
  } catch {
    return {};
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Pure-alpha category names (e.g. "pk", "Pk", "c") → uppercase to merge duplicates
function normalizeCatName(name) {
  if (!name) return '미분류';
  return name.replace(/[A-Za-z]+/g, m => m.toUpperCase());
}

// How many days has this item been at this location?
function getArrivalAge(item, arrivalMap) {
  const arrivedAt = arrivalMap[item.barcode] || item.created_at;
  return Math.floor((Date.now() - new Date(arrivedAt)) / 86400000);
}

// Returns { barcode: latest changed_at } for items currently held
async function fetchPriceChangeMap(items) {
  try {
    const barcodes = [...new Set(items.map(i => i.barcode))];
    if (!barcodes.length) return {};
    const map = {};
    for (let i = 0; i < barcodes.length; i += 200) {
      const chunk = barcodes.slice(i, i + 200);
      const { data } = await sb.from('price_changes').select('barcode,changed_at').in('barcode', chunk);
      (data || []).forEach(r => {
        if (!map[r.barcode] || r.changed_at > map[r.barcode]) map[r.barcode] = r.changed_at;
      });
    }
    return map;
  } catch {
    return {};
  }
}

function buildCategoryStats(items, arrivalMap = {}, priceChangeMap = {}) {
  const map = {};
  items.forEach(item => {
    const k   = normalizeCatName(item.category);
    const age = getArrivalAge(item, arrivalMap);
    if (!map[k]) map[k] = { total: 0, d30: 0, d60: 0, d90: 0, old: 0, barcodes: { d30: [], d60: [], d90: [], old: [] } };
    map[k].total++;
    const lastPriceChangeAt = priceChangeMap[item.barcode] || null;
    const priceChangedDaysAgo = lastPriceChangeAt
      ? Math.floor((Date.now() - new Date(lastPriceChangeAt)) / 86400000)
      : null;
    const entry = { barcode: item.barcode, price: item.price || 0, age, priceChangedDaysAgo };
    if      (age <= 30) { map[k].d30++; map[k].barcodes.d30.push(entry); }
    else if (age <= 60) { map[k].d60++; map[k].barcodes.d60.push(entry); }
    else if (age <= 90) { map[k].d90++; map[k].barcodes.d90.push(entry); }
    else                { map[k].old++;  map[k].barcodes.old.push(entry); }
  });
  const cats = Object.entries(map)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([name, s]) => ({ name, ...s }));
  window.__cats = cats;
  return cats;
}

function calcAgeBuckets(items, arrivalMap = {}) {
  const b = { '0-30일': 0, '31-60일': 0, '61-90일': 0, '90일+': 0 };
  items.forEach(i => {
    const d = getArrivalAge(i, arrivalMap);
    if      (d <= 30) b['0-30일']++;
    else if (d <= 60) b['31-60일']++;
    else if (d <= 90) b['61-90일']++;
    else              b['90일+']++;
  });
  return b;
}

function monthStart() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`;
}
function yesterdayStr() {
  const d = new Date(); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function yesterday() {
  const d = new Date(); d.setDate(d.getDate() - 1);
  return `${d.getMonth()+1}월 ${d.getDate()}일`;
}
function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}년 ${d.getMonth()+1}월`;
}
function fmt(n)       { return (n||0).toLocaleString('ko-KR'); }
function fmtMoney(n)  {
  return `₩${fmt(n)}`;
}
function fmtShort(n) {
  if (n >= 100000000) return `${(n/100000000).toFixed(0)}억`;
  if (n >= 10000)     return `${Math.round(n/10000)}만`;
  return fmt(n);
}
function pct(a, b)    { return b ? `${Math.round(a/b*100)}%` : '0%'; }
function enc(s)       { return encodeURIComponent(s); }

function destroyCharts() { Object.values(activeCharts).forEach(c => c.destroy()); activeCharts = {}; }
function showLoading(on) { document.getElementById('loading').style.display = on ? 'flex' : 'none'; }
function updateFooter()  {
  const t = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  const el = document.getElementById('footer-time');
  if (el) el.textContent = `마지막 업데이트\n${t}`;
}

// ─── Icons ────────────────────────────────────────────────────────────────────
function iconHome()    { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`; }
function iconDot()     { return `<span class="nav-dot"></span>`; }
function iconRefresh() { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`; }
function iconClosed()     { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>`; }

// ─── 재고조사 진행 배너 (관리·스캔은 stocktake/ 로 분리됨) ─────────────────────
async function fetchStocktakeBanner() {
  try {
    const { data } = await sb.from('stocktake_sessions').select('session_date').eq('status', 'in_progress').maybeSingle();
    if (!data) return '';
    const [, m, d] = String(data.session_date).split('-');
    return `<a href="/miu-hub/stocktake/" class="miu-alert warn" style="align-items:center;justify-content:space-between;margin-bottom:16px;font-weight:600;text-decoration:none;min-height:var(--miu-tap)"><span>${+m}월 ${+d}일 재고조사 진행 중</span><span>이동 <i class="ph-bold ph-arrow-right"></i></span></a>`;
  } catch (e) { return ''; }
}

// ─── Start ────────────────────────────────────────────────────────────────────
init();
