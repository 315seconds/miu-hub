// ── 바코드 정규화 ─────────────────────────────────────────────────────────────
function normalizeBarcode(input) {
  const JAMO_TO_ENG = {
    'ㄱ':'r','ㄲ':'R','ㄴ':'s','ㄷ':'e','ㄸ':'E','ㄹ':'f','ㅁ':'a','ㅂ':'q','ㅃ':'Q',
    'ㅅ':'t','ㅆ':'T','ㅇ':'','ㅈ':'w','ㅉ':'W','ㅊ':'c','ㅋ':'z','ㅌ':'x','ㅍ':'v','ㅎ':'g',
    'ㅏ':'k','ㅐ':'o','ㅑ':'i','ㅒ':'O','ㅓ':'j','ㅔ':'p','ㅕ':'u','ㅖ':'P',
    'ㅗ':'h','ㅘ':'hk','ㅙ':'ho','ㅚ':'hl','ㅛ':'y',
    'ㅜ':'n','ㅝ':'nj','ㅞ':'np','ㅟ':'nl','ㅠ':'b',
    'ㅡ':'m','ㅢ':'ml','ㅣ':'l',
  };
  const INITIALS = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  const VOWELS   = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
  const FINALS   = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  let result = '';
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (code >= 0xAC00 && code <= 0xD7A3) {
      const offset = code - 0xAC00;
      const iIdx = Math.floor(offset / (21 * 28));
      const vIdx = Math.floor((offset % (21 * 28)) / 28);
      const fIdx = offset % 28;
      result += JAMO_TO_ENG[INITIALS[iIdx]] ?? '';
      result += JAMO_TO_ENG[VOWELS[vIdx]]  ?? '';
      if (fIdx > 0) result += JAMO_TO_ENG[FINALS[fIdx]] ?? '';
    } else if (code >= 0x3130 && code <= 0x318F) {
      result += JAMO_TO_ENG[ch] ?? ch;
    } else {
      result += ch;
    }
  }
  return result.toUpperCase().trim();
}

// ── 탭 전환 ───────────────────────────────────────────────────────────────────
const TABS = ['scan', 'manual', 'filter'];
let currentTab = 'scan';

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    TABS.forEach(t => {
      document.getElementById('panel-' + t).classList.toggle('active', t === currentTab);
    });
    document.querySelectorAll('.tab-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.tab === currentTab)
    );
    const isFilter = currentTab === 'filter';
    document.getElementById('scan-area').style.display = isFilter ? 'none' : 'block';
    document.getElementById('result').style.display    = isFilter ? 'none' : 'block';
    if (currentTab === 'scan')   document.getElementById('barcode-input').focus();
    if (currentTab === 'manual') document.getElementById('manual-barcode').focus();
    if (currentTab === 'filter') loadFilterOptions();
  });
});

// ── 스캔 목록 ─────────────────────────────────────────────────────────────────
const scanned = [], scannedSet = new Set();

function addBarcode(bc) {
  if (!bc || scannedSet.has(bc)) return;
  scanned.push(bc); scannedSet.add(bc); renderScanList();
}
function removeBarcode(idx) {
  const bc = scanned.splice(idx, 1)[0]; scannedSet.delete(bc); renderScanList();
}
function clearAll() {
  scanned.length = 0; scannedSet.clear(); renderScanList();
  document.getElementById('result').innerHTML = '';
}
function renderScanList() {
  const list  = document.getElementById('scan-list');
  const empty = document.getElementById('scan-empty');
  const count = scanned.length;
  document.getElementById('count').textContent = count;
  document.getElementById('search-btn').disabled = count === 0;
  document.getElementById('clear-btn').hidden = count === 0;
  document.getElementById('scan-box').classList.toggle('active', count > 0);
  if (count === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  list.innerHTML = scanned.map((bc, i) =>
    `<div class="scan-row">
      <span class="scan-row-num">${i + 1}</span>
      <span class="scan-row-bc">${escapeHtml(bc)}</span>
      <button class="scan-row-del" data-idx="${i}">×</button>
    </div>`
  ).join('');
  list.querySelectorAll('.scan-row-del').forEach(b =>
    b.addEventListener('click', () => removeBarcode(parseInt(b.dataset.idx, 10)))
  );
}

const bi = document.getElementById('barcode-input');
let scanTimer = null;
bi.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault(); clearTimeout(scanTimer);
    const v = normalizeBarcode(bi.value); bi.value = '';
    if (v) addBarcode(v);
  }
});
bi.addEventListener('input', () => {
  clearTimeout(scanTimer);
  scanTimer = setTimeout(() => {
    const v = normalizeBarcode(bi.value); bi.value = ''; if (v) addBarcode(v);
  }, 500);
});
document.getElementById('manual-barcode').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const v = normalizeBarcode(e.target.value); e.target.value = ''; if (v) addBarcode(v);
  }
});
document.getElementById('paste-btn').addEventListener('click', () => {
  const ta = document.getElementById('paste-area');
  ta.value.split(/[\n,\s]+/).map(s => normalizeBarcode(s)).filter(Boolean).forEach(addBarcode);
  ta.value = '';
});
document.getElementById('clear-btn').addEventListener('click', clearAll);

// ── URL 파라미터로 바코드 자동 로드 ──────────────────────────────────────────
(function initFromUrl() {
  const param = new URLSearchParams(location.search).get('barcodes');
  if (!param) return;
  param.split(',').map(s => normalizeBarcode(s)).filter(Boolean).forEach(addBarcode);
  document.getElementById('search-btn').click();
})();

// ── Supabase 조회 ─────────────────────────────────────────────────────────────
async function fetchItemData(bc) {
  const bcUpper = String(bc || '').trim().toUpperCase();
  const [invRes, moveRes, priceRes, soldRes, corrRes] = await Promise.all([
    sb.from('inventory_items')
      .select('*, inventory_hangers(category, submitted_by, inventory_sessions(location, barcode_prefix, session_date, created_by))')
      .eq('barcode', bc),
    sb.from('session_items')
      .select('*, move_sessions(to_location, session_date, from_location, created_by)')
      .eq('barcode', bc)
      .eq('is_submitted', true)
      .order('scanned_at', { ascending: true }),
    sb.from('price_changes')
      .select('*')
      .eq('barcode', bc)
      .order('changed_at', { ascending: true }),
    sb.from('sold_items')
      .select('*')
      .eq('barcode', bc),
    sb.from('corrections')
      .select('id,kind,barcode,related_barcode,sold_date,reason,created_by,created_at')
      .or(`barcode.eq.${bcUpper},related_barcode.eq.${bcUpper}`)
      .order('created_at', { ascending: true }),
  ]);

  const invItem     = (invRes.data || [])[0] || null;
  const moves       = moveRes.data || [];
  const prices      = priceRes.data || [];
  const sold        = (soldRes.data || [])[0] || null;
  const corrections = corrRes.data || [];

  if (!invItem) return { items: [], timeline: [], q: bc };

  const hanger  = invItem.inventory_hangers || {};
  const session = hanger.inventory_sessions || {};
  const category = hanger.category || invItem.category || '';
  const location = invItem.location || session.location || '';

  const item = {
    barcode:   invItem.barcode,
    price:     invItem.price,
    brand:     invItem.brand,
    photo_url: invItem.photo_url || null,
    color:     invItem.color || null,
    pattern:   invItem.pattern || null,
    category,
    location,
    status:    invItem.status === 'in_stock' ? 'active' : (invItem.status || 'active'),
  };

  // 타임라인 조립
  const timeline = [];
  timeline.push({
    type:     'ingest',
    ts:       session.session_date || invItem.created_at,
    price:    invItem.price,
    by:       hanger.submitted_by || session.created_by,
  });
  moves.forEach(m => {
    const ms = m.move_sessions || {};
    timeline.push({
      type:          'move',
      ts:            ms.session_date || m.created_at,
      from_location: ms.from_location || '',
      to_location:   ms.to_location || '',
      by:            m.scanned_by || ms.created_by || '',
    });
  });
  prices.forEach(p => {
    timeline.push({
      type:      'price',
      ts:        p.changed_at,
      old_price: p.old_price,
      new_price: p.new_price,
      by:        p.changed_by,
      note:      p.note,
    });
  });
  if (sold) {
    timeline.push({
      type:       'sold',
      ts:         sold.sold_date,
      store:      sold.store,
      price:      sold.price,
      list_price: invItem.price,
      note:       invItem.note,
    });
    if (sold.refund_date) {
      timeline.push({
        type:        'refund',
        ts:          sold.refund_date,
        refund_type: sold.refund_type || '환불',
      });
    }
  }
  corrections.forEach(c => {
    timeline.push({
      type:            'correction',
      ts:              c.created_at,
      kind:            c.kind,
      from_barcode:    c.barcode,
      to_barcode:      c.related_barcode,
      sold_date:       c.sold_date,
      by:              c.created_by,
      reason:          c.reason,
    });
  });
  timeline.sort((a, b) => (a.ts || '') < (b.ts || '') ? -1 : 1);

  return { items: [item], timeline, detail_item: item, q: bc };
}

// ── 조회 실행 ─────────────────────────────────────────────────────────────────
document.getElementById('search-btn').addEventListener('click', () => searchBarcodes(scanned));

const SEARCH_BATCH_SIZE = 25;

async function fetchItemDataBatched(barcodes, onProgress) {
  const results = [];
  for (let i = 0; i < barcodes.length; i += SEARCH_BATCH_SIZE) {
    const chunk = barcodes.slice(i, i + SEARCH_BATCH_SIZE);
    const chunkResults = await Promise.all(chunk.map(bc => fetchItemData(bc).catch(() => null)));
    results.push(...chunkResults);
    onProgress?.(results.length, barcodes.length);
  }
  return results;
}

async function searchBarcodes(barcodes) {
  if (barcodes.length === 0) return;
  const resultEl = document.getElementById('result');
  resultEl.innerHTML = '<div class="miu-state compact"><span class="miu-spinner"></span><div class="miu-state-desc" style="margin:8px 0 0">조회 중...</div></div>';
  clearError();
  try {
    if (barcodes.length === 1) {
      const data = await fetchItemData(barcodes[0]);
      resultEl.innerHTML = renderSingle(data);
    } else {
      const results = await fetchItemDataBatched(barcodes, (done, total) => {
        resultEl.innerHTML = `<div class="miu-state compact"><span class="miu-spinner"></span><div class="miu-state-desc" style="margin:8px 0 0">조회 중... (${done}/${total})</div></div>`;
      });
      renderBulk(barcodes, results);
    }
  } catch (e) {
    showError('조회 실패: ' + e.message);
    resultEl.innerHTML = '';
  }
}

// ── 렌더 ─────────────────────────────────────────────────────────────────────
const STATUS_LABEL = { active: '보유중', sold: '판매됨', moved: '이동중', disposed: '폐기' };

function renderSingle(data) {
  let html = '';
  if (data.timeline && data.timeline.length > 0) {
    const det = data.detail_item || {};
    html += `<div class="tl-card">
      <div class="tl-card-title"><i class="ph-bold ph-clipboard-text"></i> ${escapeHtml(det.barcode || (data.q || '').toUpperCase())} 전체 이력</div>`;
    html += data.timeline.map(ev => {
      if (ev.type === 'ingest') return `
        <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-package"></i></span>
          <div class="tl-body">
            <div class="tl-main">입고</div>
            <div class="tl-sub">₩${ev.price ? ev.price.toLocaleString() : '—'}${ev.by ? ' · ' + escapeHtml(ev.by) : ''}</div>
          </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
        </div>`;
      if (ev.type === 'move') return `
        <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-truck"></i></span>
          <div class="tl-body">
            <div class="tl-main">이동 — ${escapeHtml(ev.from_location)} → ${escapeHtml(ev.to_location)}</div>
            <div class="tl-sub">${ev.by ? escapeHtml(ev.by) + ' 스캔' : ''}</div>
          </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
        </div>`;
      if (ev.type === 'price') return `
        <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-currency-krw"></i></span>
          <div class="tl-body">
            <div class="tl-main">가격수정 — ₩${ev.old_price ? ev.old_price.toLocaleString() : '?'} → ₩${ev.new_price ? ev.new_price.toLocaleString() : '?'}</div>
            <div class="tl-sub">${[ev.by, ev.note].filter(Boolean).map(escapeHtml).join(' · ')}</div>
          </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
        </div>`;
      if (ev.type === 'sold') return `
        <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-shopping-bag"></i></span>
          <div class="tl-body">
            <div class="tl-main" style="color:var(--miu-success-text)">판매 완료 — ${escapeHtml(ev.store || '—')}</div>
            <div class="tl-sub">₩${ev.price ? ev.price.toLocaleString() : '—'}${formatSoldDiscount(ev)}${ev.note ? ' · 메모: ' + escapeHtml(ev.note) : ''}</div>
          </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
        </div>`;
      if (ev.type === 'refund') {
        const isDouble = ev.refund_type === '중복결제환불';
        return `
        <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-arrow-u-up-left"></i></span>
          <div class="tl-body">
            <div class="tl-main" style="color:${isDouble ? 'var(--miu-warning-text)' : 'var(--miu-error-text)'}">${isDouble ? '중복결제 환불' : '환불 (반납)'}</div>
          </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
        </div>`;
      }
      if (ev.type === 'correction') {
        const title = ev.kind === 'sale_barcode'
          ? `판매 바코드 정정 — ${escapeHtml(ev.from_barcode)} → ${escapeHtml(ev.to_barcode)}`
          : '판매 제외';
        const sub = [ev.sold_date ? ev.sold_date + ' 판매' : '', ev.by, ev.reason].filter(Boolean).map(escapeHtml).join(' · ');
        return `
        <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-arrows-left-right"></i></span>
          <div class="tl-body">
            <div class="tl-main" style="color:var(--miu-warning-text)">${title}</div>
            <div class="tl-sub">${sub}</div>
          </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
        </div>`;
      }
      return '';
    }).join('');
    html += '</div>';
  }
  const items = data.items || [];
  if (items.length === 0) {
    html += `<div class="empty">「${escapeHtml(data.q || '')}」 검색 결과 없음</div>`;
  } else {
    html += `<div class="muted text-sm mb8">${items.length}건</div>` + items.map(renderItemCard).join('');
  }
  return html;
}

// ── 엑셀 다운로드 ─────────────────────────────────────────────────────────────
const TL_TYPE_LABEL = { ingest: '입고', move: '이동', price: '가격수정', sold: '판매', refund: '환불', correction: '정정' };
const TL_TYPE_FILL = {
  ingest:     'FFB9DEFF', // sky
  move:       'FFF1EFFF', // light purple
  price:      'FFFFF4D1', // yellow
  sold:       'FFDFF7EC', // mint
  refund:     'FFFDE8E8', // light red
  correction: 'FFFFEDD5', // amber
};

function formatSoldDiscount(ev) {
  const soldPrice = Number(ev.price);
  const listPrice = Number(ev.list_price);
  if (!Number.isFinite(soldPrice) || !Number.isFinite(listPrice) || listPrice <= 0 || soldPrice <= 0) return '';
  if (soldPrice >= listPrice) return '';
  const pct = Math.round((1 - soldPrice / listPrice) * 100);
  if (pct <= 0) return '';
  return ` (정가 ₩${listPrice.toLocaleString()} · ${pct}% 할인)`;
}

function tlDetailText(ev) {
  if (ev.type === 'ingest') return `입고 (₩${(ev.price ?? 0).toLocaleString()})`;
  if (ev.type === 'move')   return `${ev.from_location || '?'} → ${ev.to_location || '?'}`;
  if (ev.type === 'price')  return `₩${(ev.old_price ?? 0).toLocaleString()} → ₩${(ev.new_price ?? 0).toLocaleString()}`;
  if (ev.type === 'sold')   return `${ev.store || '-'} 매장 · ₩${(ev.price ?? 0).toLocaleString()}${formatSoldDiscount(ev)}`;
  if (ev.type === 'refund') return ev.refund_type === '중복결제환불' ? '중복결제 환불' : '환불 (반납)';
  if (ev.type === 'correction') {
    const base = ev.kind === 'sale_barcode' ? `바코드 정정 (${ev.from_barcode} → ${ev.to_barcode})` : '판매 제외';
    return [base, ev.reason].filter(Boolean).join(' · ');
  }
  return '';
}

function buildLookupWorkbook(barcodes, results) {
  const wb = new ExcelJS.Workbook();
  wb.creator = '마켓인유';
  wb.created = new Date();

  const sumSheet = wb.addWorksheet('요약');
  sumSheet.columns = [
    { header: '순번',       key: 'no',       width: 6 },
    { header: '바코드',     key: 'barcode',  width: 12 },
    { header: '카테고리',   key: 'category', width: 14 },
    { header: '브랜드',     key: 'brand',    width: 12 },
    { header: '현재가격',   key: 'price',    width: 12 },
    { header: '현재위치',   key: 'location', width: 14 },
    { header: '판매여부',   key: 'status',   width: 10 },
    { header: '이동횟수',   key: 'moves',    width: 10 },
    { header: '최초입고일', key: 'ingested', width: 12 },
    { header: '최근이력일', key: 'updated',  width: 12 },
  ];

  const tlSheet = wb.addWorksheet('이력');
  tlSheet.columns = [
    { header: '바코드',   key: 'barcode', width: 12 },
    { header: '순번',     key: 'no',      width: 6 },
    { header: '날짜',     key: 'date',    width: 12 },
    { header: '구분',     key: 'type',    width: 10 },
    { header: '상세내용', key: 'detail',  width: 34 },
    { header: '담당자',   key: 'by',      width: 10 },
  ];

  barcodes.forEach((bc, i) => {
    const data = results[i];
    const item = data ? (data.items || [])[0] : null;
    const tl   = data ? (data.timeline || []) : [];
    const moves     = tl.filter(e => e.type === 'move').length;
    const ingestEv  = tl.find(e => e.type === 'ingest');
    const lastEv    = tl[tl.length - 1];

    sumSheet.addRow({
      no: i + 1,
      barcode: bc,
      category: item ? (item.category || '') : '조회결과없음',
      brand: item?.brand || '',
      price: item?.price != null ? Number(item.price) : '',
      location: item?.location || '',
      status: item ? (item.status === 'sold' ? '판매됨' : item.status === 'disposed' ? '폐기' : '보유중') : '-',
      moves,
      ingested: fmtDate(ingestEv?.ts),
      updated: fmtDate(lastEv?.ts),
    });

    if (tl.length === 0) {
      tlSheet.addRow({ barcode: bc, no: '', date: '', type: '', detail: '조회 결과 없음', by: '' });
    } else {
      tl.forEach((ev, j) => {
        const row = tlSheet.addRow({
          barcode: bc,
          no: j + 1,
          date: fmtDate(ev.ts),
          type: TL_TYPE_LABEL[ev.type] || ev.type,
          detail: tlDetailText(ev),
          by: ev.by || '-',
        });
        const fill = TL_TYPE_FILL[ev.type];
        if (fill) row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }; });
      });
    }
  });

  sumSheet.getColumn('price').numFmt = '#,##0';
  [sumSheet, tlSheet].forEach(ws => {
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7B5CFF' } };
    ws.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  });
  sumSheet.autoFilter = { from: 'A1', to: 'J1' };
  tlSheet.autoFilter = { from: 'A1', to: 'F1' };

  let prevBarcode = null;
  tlSheet.eachRow((row, idx) => {
    if (idx === 1) return;
    const rowBc = row.getCell('barcode').value;
    if (rowBc !== prevBarcode) row.eachCell(cell => { cell.border = { top: { style: 'thin', color: { argb: 'FFAFA8BC' } } }; });
    prevBarcode = rowBc;
  });

  return wb;
}

async function downloadLookupExcel(barcodes, results, btn) {
  const prevText = btn.textContent;
  btn.disabled = true; btn.textContent = '생성 중...';
  try {
    const wb  = await buildLookupWorkbook(barcodes, results);
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url; a.download = `물건조회_${today}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  } catch (e) {
    showError('엑셀 생성 실패: ' + e.message);
  } finally {
    btn.disabled = false; btn.textContent = prevText;
  }
}

function renderBulk(barcodes, results) {
  const found    = results.filter(r => r && (r.items || []).length > 0).length;
  const notFound = barcodes.length - found;
  const resultEl = document.getElementById('result');

  let html = `<div class="flex mb8" style="align-items:center; gap:8px">
    <div class="muted text-sm" style="flex:1">총 ${barcodes.length}개 조회 — 확인 ${found}건${notFound > 0 ? ` / 미확인 ${notFound}건` : ''}</div>
    <button class="btn btn-outline btn-sm" id="excel-download-btn"><i class="ph-bold ph-download-simple"></i> 엑셀 다운로드</button>
  </div>`;
  barcodes.forEach((bc, i) => {
    const data  = results[i];
    const items = data ? (data.items || []) : [];
    const item  = items[0] || null;
    if (!item) {
      html += `<div class="item-card" style="opacity:0.6">
        <div class="item-bc" style="color:var(--miu-muted)">${escapeHtml(bc)}</div>
        <div class="text-sm muted" style="margin-top:4px">조회 결과 없음</div>
      </div>`;
    } else {
      html += renderItemCard(item, true);
    }
  });

  resultEl.innerHTML = html;
  resultEl.querySelectorAll('.item-card[data-barcode]').forEach(card => {
    card.addEventListener('click', () => toggleTimeline(card));
  });
  const dlBtn = document.getElementById('excel-download-btn');
  dlBtn?.addEventListener('click', () => downloadLookupExcel(barcodes, results, dlBtn));
}

async function toggleTimeline(card) {
  const bc      = card.dataset.barcode;
  const chevron = card.querySelector('.card-chevron');
  let   tl      = card.nextElementSibling;
  const isOpen  = tl && tl.classList.contains('tl-accordion');

  if (isOpen) {
    tl.style.maxHeight = '0'; tl.style.opacity = '0';
    setTimeout(() => tl.remove(), 250);
    chevron.innerHTML = '<i class="ph-bold ph-caret-right"></i>'; card.style.borderBottomColor = '';
    return;
  }

  chevron.innerHTML = '<i class="ph-bold ph-spinner"></i>'; card.style.borderBottomColor = 'var(--miu-primary)';
  try {
    const data     = await fetchItemData(bc);
    const timeline = data.timeline || [];
    const div      = document.createElement('div');
    div.className  = 'tl-accordion';
    div.style.cssText = 'max-height:0; opacity:0; overflow:hidden; transition:max-height .3s ease, opacity .25s ease;';

    if (timeline.length === 0) {
      div.innerHTML = `<div class="tl-empty">이력 없음</div>`;
    } else {
      div.innerHTML = timeline.map(ev => {
        if (ev.type === 'ingest') return `
          <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-package"></i></span>
            <div class="tl-body">
              <div class="tl-main">입고</div>
              <div class="tl-sub">₩${ev.price ? ev.price.toLocaleString() : '—'}${ev.by ? ' · ' + escapeHtml(ev.by) : ''}</div>
            </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
          </div>`;
        if (ev.type === 'move') return `
          <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-truck"></i></span>
            <div class="tl-body">
              <div class="tl-main">이동 — ${escapeHtml(ev.from_location)} → ${escapeHtml(ev.to_location)}</div>
              <div class="tl-sub">${ev.by ? escapeHtml(ev.by) + ' 스캔' : ''}</div>
            </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
          </div>`;
        if (ev.type === 'price') return `
          <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-currency-krw"></i></span>
            <div class="tl-body">
              <div class="tl-main">가격수정 — ₩${ev.old_price ? ev.old_price.toLocaleString() : '?'} → ₩${ev.new_price ? ev.new_price.toLocaleString() : '?'}</div>
              <div class="tl-sub">${[ev.by, ev.note].filter(Boolean).map(escapeHtml).join(' · ')}</div>
            </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
          </div>`;
        if (ev.type === 'sold') return `
          <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-shopping-bag"></i></span>
            <div class="tl-body">
              <div class="tl-main" style="color:var(--miu-success-text)">판매 완료 — ${escapeHtml(ev.store || '—')}</div>
              <div class="tl-sub">₩${ev.price ? ev.price.toLocaleString() : '—'}${formatSoldDiscount(ev)}${ev.note ? ' · 메모: ' + escapeHtml(ev.note) : ''}</div>
            </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
          </div>`;
        if (ev.type === 'refund') {
          const isDouble = ev.refund_type === '중복결제환불';
          return `
          <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-arrow-u-up-left"></i></span>
            <div class="tl-body">
              <div class="tl-main" style="color:${isDouble ? 'var(--miu-warning-text)' : 'var(--miu-error-text)'}">${isDouble ? '중복결제 환불' : '환불 (반납)'}</div>
            </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
          </div>`;
        }
        if (ev.type === 'correction') {
          const title = ev.kind === 'sale_barcode'
            ? `판매 바코드 정정 — ${escapeHtml(ev.from_barcode)} → ${escapeHtml(ev.to_barcode)}`
            : '판매 제외';
          const sub = [ev.sold_date ? ev.sold_date + ' 판매' : '', ev.by, ev.reason].filter(Boolean).map(escapeHtml).join(' · ');
          return `
          <div class="tl-item"><span class="tl-icon"><i class="ph-bold ph-arrows-left-right"></i></span>
            <div class="tl-body">
              <div class="tl-main" style="color:var(--miu-warning-text)">${title}</div>
              <div class="tl-sub">${sub}</div>
            </div><span class="tl-date">${(ev.ts || '').slice(0, 10)}</span>
          </div>`;
        }
        return '';
      }).join('');
    }

    card.insertAdjacentElement('afterend', div);
    requestAnimationFrame(() => { div.style.maxHeight = div.scrollHeight + 'px'; div.style.opacity = '1'; });
    chevron.innerHTML = '<i class="ph-bold ph-caret-down"></i>';
  } catch (e) {
    chevron.innerHTML = '<i class="ph-bold ph-caret-right"></i>'; card.style.borderBottomColor = '';
    showError('이력 조회 실패: ' + e.message);
  }
}

function renderItemCard(item, clickable = false) {
  const bc   = item.barcode || '';
  const attr = clickable ? `data-barcode="${escapeHtml(bc)}" style="cursor:pointer"` : '';
  return `<div class="item-card" ${attr}>
    <div class="flex" style="align-items:center; margin-bottom:6px">
      <span class="item-bc">${escapeHtml(bc || '바코드없음')}</span>
      <span class="item-status status-${escapeHtml(item.status || 'active')}">
        ${STATUS_LABEL[item.status] || item.status || '보유중'}
      </span>
      ${(item.category || '').startsWith('온') ? '<span class="item-status" style="margin-left:6px">온라인</span>' : ''}
      ${clickable ? '<span class="card-chevron" style="margin-left:auto; color:var(--miu-muted); font-size:18px"><i class="ph-bold ph-caret-right"></i></span>' : ''}
    </div>
    <div class="flex" style="gap:12px; align-items:flex-start">
      ${item.photo_url ? `<img src="${escapeHtml(item.photo_url)}" style="width:72px; height:72px; object-fit:cover; border-radius:8px; flex-shrink:0; cursor:zoom-in" alt="사진" onclick="event.stopPropagation(); viewPhoto('${escapeHtml(item.photo_url)}')">` : ''}
      <div>
        <div style="font-size:15px; font-weight:700; color:var(--fg-primary)">
          ₩${item.price ? item.price.toLocaleString() : '—'}
          ${item.brand ? `<span style="font-size:13px; color:var(--fg-secondary); font-weight:400"> · ${escapeHtml(item.brand)}</span>` : ''}
        </div>
        <div class="text-sm muted" style="margin-top:3px">
          ${escapeHtml(item.category || '—')}${item.location ? ' · ' + escapeHtml(item.location) : ''}
        </div>
        ${(item.color || item.pattern) ? `<div class="text-sm muted" style="margin-top:2px">${[item.color, item.pattern].filter(Boolean).map(escapeHtml).join(' · ')}</div>` : ''}
      </div>
    </div>
  </div>`;
}

setTimeout(() => bi.focus(), 200);

// ── 필터 검색 ─────────────────────────────────────────────────────────────────
// 앱 도입 전엔 'PK', 이후엔 'PK셔츠'로 입고 → 같은 카테고리로 묶어서 조회
const CATEGORY_ALIASES = { 'PK셔츠': ['PK셔츠', 'PK'] };

let filterOptionsLoaded = false;
const FILTER_PAGE_SIZE = 50;
let filterOffset = 0;

async function loadFilterOptions() {
  if (filterOptionsLoaded) return;
  const loadEl   = document.getElementById('filter-loading');
  const fieldsEl = document.getElementById('filter-fields');
  try {
    const [itemsRes, locsRes, cats] = await Promise.all([
      sb.from('inventory_items').select('color, pattern').limit(20000),
      sb.from('locations').select('name').eq('is_active', true).order('created_at'),
      miuLoadCategories(),   // 과거 이름(비활성 포함)도 조회 대상이라 active 로 거르지 않는다
    ]);
    if (itemsRes.error) throw itemsRes.error;
    if (locsRes.error)  throw locsRes.error;
    const uniq = f => [...new Set((itemsRes.data || []).map(r => r[f]).filter(v => v && v.trim()))].sort((a, b) => a.localeCompare(b, 'ko'));
    const fill  = (id, vals, labelFn) => {
      const sel = document.getElementById(id);
      vals.forEach(v => {
        const o = document.createElement('option');
        o.value = v; o.textContent = labelFn ? labelFn(v) : v;
        sel.appendChild(o);
      });
    };
    fill('f-category', cats.map(c => c.name), c => c === 'C' ? 'C(균일가)' : c);
    fill('f-location', (locsRes.data || []).map(r => r.name));
    fill('f-color',    uniq('color'));
    fill('f-pattern',  uniq('pattern'));
    filterOptionsLoaded = true;
    loadEl.style.display  = 'none';
    fieldsEl.style.display = 'block';
    document.getElementById('filter-search-btn').disabled = false;
  } catch (e) {
    loadEl.textContent = '옵션 로드 실패: ' + e.message;
  }
}

async function runFilterSearch(append = false) {
  const resultEl = document.getElementById('filter-result');
  const btn      = document.getElementById('filter-search-btn');
  if (!append) { filterOffset = 0; resultEl.innerHTML = '<div class="miu-state compact"><span class="miu-spinner"></span><div class="miu-state-desc" style="margin:8px 0 0">조회 중...</div></div>'; }
  btn.disabled = true; btn.textContent = '조회 중...';
  const category = document.getElementById('f-category').value;
  const brand    = document.getElementById('f-brand').value;
  const location = document.getElementById('f-location').value;
  const color    = document.getElementById('f-color').value;
  const pattern  = document.getElementById('f-pattern').value;
  const status   = document.getElementById('f-status').value;
  const channel  = document.getElementById('f-channel').value;
  try {
    let q = sb.from('inventory_items')
      .select('barcode, price, brand, photo_url, color, pattern, category, location, status')
      .order('created_at', { ascending: false })
      .range(filterOffset, filterOffset + FILTER_PAGE_SIZE - 1);
    // 온라인(2층 입고)분은 카테고리 앞에 '온'이 붙음 → 기본 카테고리로 고르면 둘 다 매칭 (ilike: 대소문자 무시)
    if (category) {
      const names = CATEGORY_ALIASES[category] || [category];
      const pats  = channel === 'online'  ? names.map(n => '온' + n)
                  : channel === 'offline' ? names
                  : [...names, ...names.map(n => '온' + n)];
      q = q.or(pats.map(p => `category.ilike.${p}`).join(','));
    } else if (channel === 'online')  q = q.ilike('category', '온%');
    else if (channel === 'offline')   q = q.or('category.is.null,category.not.ilike.온%');
    if (brand)    q = q.ilike('brand',  `%${brand}%`);
    if (location) q = q.eq('location', location);
    if (color)    q = q.eq('color',    color);
    if (pattern)  q = q.eq('pattern',  pattern);
    if (status)   q = q.eq('status',   status);
    const { data, error } = await q;
    if (error) throw error;
    const items = (data || []).map(r => ({ ...r, status: r.status === 'in_stock' ? 'active' : (r.status || 'active') }));
    filterOffset += items.length;
    if (!append) {
      if (items.length === 0) { resultEl.innerHTML = '<div class="empty">조건에 맞는 물건이 없습니다</div>'; return; }
      resultEl.innerHTML = `<div class="muted text-sm mb8" id="filter-count">${filterOffset}건</div>` + items.map(i => renderItemCard(i, true)).join('');
    } else {
      document.getElementById('filter-load-more')?.remove();
      const countEl = document.getElementById('filter-count');
      if (countEl) countEl.textContent = filterOffset + '건';
      items.forEach(i => resultEl.insertAdjacentHTML('beforeend', renderItemCard(i, true)));
    }
    if (items.length === FILTER_PAGE_SIZE) {
      resultEl.insertAdjacentHTML('beforeend', `<button class="btn btn-outline btn-block mt8" id="filter-load-more">더 보기 (${FILTER_PAGE_SIZE}건씩)</button>`);
      document.getElementById('filter-load-more').addEventListener('click', () => runFilterSearch(true));
    }
    resultEl.querySelectorAll('.item-card[data-barcode]:not([data-tl])').forEach(card => {
      card.dataset.tl = '1';
      card.addEventListener('click', () => toggleTimeline(card));
    });
  } catch (e) {
    showError('필터 조회 실패: ' + e.message);
    if (!append) resultEl.innerHTML = '';
  } finally {
    btn.disabled = false; btn.innerHTML = '<i class="ph-bold ph-magnifying-glass"></i> 조회하기';
  }
}

document.getElementById('filter-search-btn').addEventListener('click', () => runFilterSearch(false));
