// analyze.js — app.py 로직 이관
// 해외판정 · 온라인판정 · 매출배분 · 시간대집계 · TOP3

const DEFAULT_FOREIGN_KEYWORDS = ['해외', '오렌지스퀘어', '알리페이', '위챗페이', '중국', '아이오로라', '한패스'];   // 한패스·한패스체크카드: 외국인 대상 선불카드(2026-11-04 추가)
const EXCLUDED_CATEGORIES = new Set(['C', '위탁']);

// ─── 해외 판정 (normalize_tx) ─────────────────────────────────
function makeForeignDetector(keywords) {
  const kws = (keywords || []).map(k => String(k).trim()).filter(Boolean);
  if (kws.length === 0) return () => false;
  // 정규식 특수문자 이스케이프
  const pattern = kws
    .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const re = new RegExp(pattern);
  return (cardIssuer) => re.test(String(cardIssuer || ''));
}

// ─── 온라인 판정 (cat_flags) ──────────────────────────────────
// 소분류 앞글자가 '온'이면 온라인
// 반환: { base: 온 제거된 카테고리, isOnline: bool }
function catFlags(raw) {
  const c = String(raw || '').trim();
  const isOnline = c.startsWith('온');
  const base = (isOnline ? c.slice(1) : c).trim();
  return { base, isOnline };
}

// ─── 카테고리 제외 (is_excluded_category) ─────────────────────
function isExcludedCategory(base) {
  return EXCLUDED_CATEGORIES.has(String(base || '').trim());
}

// ─── 소모품 제외: 바코드 pb숫자 ────────────────────────────────
function isConsumable(barcode) {
  return /^pb\d+$/i.test(String(barcode || '').trim());
}

// ─── 필터/집계 대상 items 만들기 (explode_items 축소판) ───────
// 각 트랜잭션을 아이템별로 펼치고 매출 배분
function explodeItems(transactions, priceMap, categoryMap, isForeign) {
  const out = [];

  for (const tx of transactions) {
    const items = (tx.resolvedItems || []).filter(v => v && !String(v).startsWith('[미매칭]'));
    if (items.length === 0) continue;

    const approved = Number(tx.승인금액 || 0);
    const foreign = isForeign(tx.카드발급사명);

    // 각 바코드의 입고 단가
    const prices = items.map(bc => priceMap.get(String(bc).toUpperCase()));
    const known = prices.filter(p => p != null);
    const unknownCnt = prices.filter(p => p == null).length;
    const knownSum = known.reduce((s, p) => s + p, 0);

    let amounts;
    if (unknownCnt === 0) {
      // 전부 매칭 → 비율 스케일링
      if (knownSum === 0) {
        amounts = items.map(() => approved / items.length);
      } else {
        const scale = approved / knownSum;
        amounts = prices.map(p => p * scale);
      }
    } else {
      // 미매칭 있음 → 매칭된 것은 입고금액 그대로, 나머지는 잔액 균등배분
      const remainder = approved - knownSum;
      const fallback = unknownCnt ? (remainder / unknownCnt) : 0;
      amounts = prices.map(p => (p != null) ? p : fallback);
    }

    // 아이템별로 record 생성
    for (let i = 0; i < items.length; i++) {
      const bc = items[i];
      if (isConsumable(bc)) continue;  // 소모품 제외 (pb숫자)
      const rawCat = categoryMap.get(String(bc).toUpperCase()) || '미매칭';
      const { base, isOnline } = catFlags(rawCat);
      if (isExcludedCategory(base)) continue;  // C, 위탁 제외

      out.push({
        transaction_time: tx.거래일시,
        barcode: String(bc).toUpperCase(),
        category: rawCat,
        category_base: base,
        is_online: isOnline,
        is_foreign: foreign,
        item_amount: Number(amounts[i].toFixed(2)),
        approved_amount: approved,
        card_issuer: tx.카드발급사명,
      });
    }
  }

  return out;
}

// ─── 시간대별 집계 (build_hourly) ─────────────────────────────
// 반환: [{hour, 총매출, 국내매출, 해외매출, 거래건수}, ...]
function buildHourly(transactions, isForeign) {
  const byHour = {};
  for (let h = 0; h < 24; h++) {
    byHour[h] = { hour: h, 총매출: 0, 국내매출: 0, 해외매출: 0, 거래건수: 0 };
  }

  for (const tx of transactions) {
    const h = new Date(tx.거래일시).getHours();
    if (h < 0 || h > 23 || isNaN(h)) continue;
    const amt = Number(tx.승인금액 || 0);
    const foreign = isForeign(tx.카드발급사명);
    byHour[h].총매출 += amt;
    byHour[h].거래건수 += 1;
    if (foreign) byHour[h].해외매출 += amt;
    else         byHour[h].국내매출 += amt;
  }

  return Object.values(byHour);
}

// ─── 피크타임 (peak_hour) ─────────────────────────────────────
// 국내/해외/전체 각각의 시간대별 매출 최대인 시각
function peakHour(hourly, mode) {
  const key = mode === 'dom' ? '국내매출'
            : mode === 'for' ? '해외매출'
            : '총매출';
  let best = { hour: null, sales: 0 };
  for (const h of hourly) {
    if (h[key] > best.sales) best = { hour: h.hour, sales: h[key] };
  }
  return best;
}

// ─── 카테고리 TOP3 (top3_categories) ──────────────────────────
// items를 필터링 후 카테고리(base)별 count/추정매출 집계, 상위 3
function top3Categories(items, filter) {
  const filtered = items.filter(it => {
    if (filter.overseas != null && it.is_foreign !== filter.overseas) return false;
    if (filter.online != null && it.is_online !== filter.online) return false;
    return true;
  });

  const map = new Map();
  for (const it of filtered) {
    const cat = it.category_base;
    if (!map.has(cat)) map.set(cat, { 카테고리: cat, 수량: 0, 추정매출: 0 });
    const m = map.get(cat);
    m.수량 += 1;
    m.추정매출 += it.item_amount || 0;
  }

  return [...map.values()]
    .sort((a, b) => b.수량 - a.수량 || b.추정매출 - a.추정매출)
    .slice(0, 3)
    .map(r => ({ ...r, 추정매출: Math.round(r.추정매출) }));
}

// 같은 금액·상품 구성의 가장 가까운 앞선 결제와 1:1 대응한다.
// QR은 시각이 모두 정오이므로 같은 시각이면 전표번호 순으로 처리한다.
function cancelledPairs(transactions) {
  const ordered = [...transactions].sort((a, b) =>
    new Date(a.거래일시) - new Date(b.거래일시) || (a.전표번호 || 0) - (b.전표번호 || 0));
  const pending = new Map();
  const cancelled = new Set();
  for (const tx of ordered) {
    const codes = tx.itemCodes?.length ? tx.itemCodes : tx.items || [];
    const key = JSON.stringify([Math.abs(tx.승인금액), [...codes].sort()]);
    if (tx.승인금액 > 0) {
      if (!pending.has(key)) pending.set(key, []);
      pending.get(key).push(tx);
    } else if (tx.승인금액 < 0) {
      const sale = pending.get(key)?.pop();
      if (sale) {
        cancelled.add(sale);
        cancelled.add(tx);
      }
    }
  }
  return cancelled;
}

function localDateKey(d) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

// 순객단가는 카드·QR 기준이고 일별 현금은 주문 집계 후 더한다.
function buildOrderStats(transactions, start, end, isForeign, item_cnt, card_sales, dom_sales, for_sales) {
  const daily = new Map();
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const date = localDateKey(d);
    daily.set(date, { date, weekday: d.getDay(), total_sales: 0, dom_sales: 0, for_sales: 0, net_cnt: 0, refund_cnt: 0 });
  }
  const cancelled = cancelledPairs(transactions);
  let refund_cnt = 0, refund_sales = 0, bag_only_cnt = 0, test_cnt = 0;
  let dom_net_cnt = 0, for_net_cnt = 0;
  for (const tx of transactions) {
    const day = daily.get(localDateKey(new Date(tx.거래일시)));
    const amount = Number(tx.승인금액 || 0);
    const foreign = isForeign(tx.카드발급사명);
    day.total_sales += amount;
    day[foreign ? 'for_sales' : 'dom_sales'] += amount;
    if (amount < 0) {
      day.refund_cnt++;
      refund_cnt++;
      refund_sales += amount;
    }
    if (amount <= 0 || cancelled.has(tx)) continue;

    const codes = tx.itemCodes || [];
    const resolved = tx.resolvedItems || [];
    const lines = tx.items?.length ? tx.items : codes.length ? codes : resolved;
    const bagOnly = lines.length > 0 && lines.every((_, i) => codes[i] === '130693' || isConsumable(resolved[i]));
    const test = tx.items?.some(name => name.startsWith('테스트'));
    if (bagOnly) bag_only_cnt++;
    if (test) test_cnt++;
    if (bagOnly || test) continue;
    day.net_cnt++;
    if (foreign) for_net_cnt++;
    else dom_net_cnt++;
  }
  const net_cnt = dom_net_cnt + for_net_cnt;
  const order_stats = {
    raw_cnt: transactions.length, refund_cnt, refund_sales: Math.round(refund_sales),
    bag_only_cnt, test_cnt, net_cnt, dom_net_cnt, for_net_cnt,
    net_aov: net_cnt ? Math.round(card_sales / net_cnt) : 0,
    dom_net_aov: dom_net_cnt ? Math.round(dom_sales / dom_net_cnt) : 0,
    for_net_aov: for_net_cnt ? Math.round(for_sales / for_net_cnt) : 0,
    item_cnt, upt: net_cnt ? Number((item_cnt / net_cnt).toFixed(2)) : 0,
  };
  return { order_stats, daily_data: [...daily.values()] };
}

function buildWeekdays(daily) {
  const weekday_data = ['월', '화', '수', '목', '금', '토', '일'].map((label, i) => ({
    weekday: (i + 1) % 7, label, days: 0, total_sales: 0, avg_sales: 0, net_cnt: 0,
  }));
  let weekday_sales = 0, weekend_sales = 0, weekendDays = 0;
  for (const day of daily) {
    const row = weekday_data[(day.weekday + 6) % 7];
    row.days++;
    row.total_sales += day.total_sales;
    row.net_cnt += day.net_cnt;
    if (day.weekday === 0 || day.weekday === 6) {
      weekend_sales += day.total_sales;
      weekendDays++;
    } else {
      weekday_sales += day.total_sales;
    }
  }
  for (const row of weekday_data) {
    if (row.days) row.avg_sales = Math.round(row.total_sales / row.days);
  }
  const total = weekday_sales + weekend_sales;
  const weekdays = daily.length - weekendDays;
  const weekday_split = {
    weekday_sales, weekend_sales,
    weekday_share: total ? Number((weekday_sales / total).toFixed(4)) : 0,
    weekend_share: total ? Number((weekend_sales / total).toFixed(4)) : 0,
    weekday_avg: weekdays ? Math.round(weekday_sales / weekdays) : 0,
    weekend_avg: weekendDays ? Math.round(weekend_sales / weekendDays) : 0,
  };
  return { weekday_data, weekday_split };
}

function buildItemStats(items, brandMap) {
  const price_bands = ['~3만원', '3~5만원', '5~10만원', '10~20만원', '20만원+']
    .map(label => ({ label, cnt: 0, sales: 0 }));
  const brands = new Map();
  for (const { barcode, item_amount } of items) {
    if (item_amount > 0) {
      const index = [30000, 50000, 100000, 200000, Infinity].findIndex(limit => item_amount < limit);
      price_bands[index].cnt++;
      price_bands[index].sales += item_amount;
    }
    const rawBrand = brandMap.get(barcode);
    if (!rawBrand) continue;
    const normKey = rawBrand.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!normKey) continue;
    if (!brands.has(normKey)) brands.set(normKey, { brand: rawBrand, cnt: 0, sales: 0, labels: new Map() });
    const row = brands.get(normKey);
    row.cnt++;
    row.sales += item_amount;
    row.labels.set(rawBrand, (row.labels.get(rawBrand) || 0) + 1);
  }
  const top_brands = [...brands.values()]
    .map(({ cnt, sales, labels }) => {
      const brand = [...labels.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return { brand, cnt, sales: Math.round(sales) };
    })
    .sort((a, b) => b.cnt - a.cnt || b.sales - a.sales)
    .slice(0, 10);
  for (const row of price_bands) row.sales = Math.round(row.sales);
  return { price_bands, top_brands };
}

// ─── KPI 집계 (메인 진입점) ───────────────────────────────────
function analyzeReport({
  transactions,
  ingoItems,
  storeLabel,
  startDate,
  endDate,
  foreignKeywords,
  location,
  reportType,
  cashSales = 0,
  dailyCash = null,
  inputQty = null,
}) {
  const isForeign = makeForeignDetector(foreignKeywords);
  const priceMap = buildPriceMap(ingoItems);
  const categoryMap = buildCategoryMap(ingoItems);

  // 기간 필터
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T23:59:59');
  const filteredTx = transactions.filter(t => {
    const d = new Date(t.거래일시);
    return d >= start && d <= end;
  });

  if (filteredTx.length === 0) {
    throw new Error('선택한 기간에 해당하는 거래가 없어요.');
  }

  // 매출 KPI — 국내/해외 비중은 카드매출 기준, total_sales에는 현금 포함
  const card_sales = filteredTx.reduce((s, t) => s + Number(t.승인금액 || 0), 0);
  const total_sales = card_sales + (cashSales || 0);
  const total_cnt = filteredTx.length;
  const for_txs = filteredTx.filter(t => isForeign(t.카드발급사명));
  const for_sales = for_txs.reduce((s, t) => s + Number(t.승인금액 || 0), 0);
  const for_cnt = for_txs.length;
  // 해외 매출을 결제 방식별로 쪼갠다: 알리페이·위챗페이는 QR 결제수단이 카드발급사명 자리에 들어오므로 그 이름으로 가르고, 나머지는 해외 카드
  const foreign_breakdown = ['알리페이', '위챗페이', '해외 카드'].map(label => {
    const txs = for_txs.filter(t => {
      const k = String(t.카드발급사명 || '');
      const bucket = k.includes('알리페이') ? '알리페이' : k.includes('위챗페이') ? '위챗페이' : '해외 카드';
      return bucket === label;
    });
    return { label, sales: Math.round(txs.reduce((s, t) => s + Number(t.승인금액 || 0), 0)), cnt: txs.length };
  });
  const dom_sales = card_sales - for_sales;
  const dom_cnt = total_cnt - for_cnt;
  const for_share = card_sales > 0 ? for_sales / card_sales : 0;
  const dom_share = card_sales > 0 ? dom_sales / card_sales : 0;

  // 시간대
  const hourly = buildHourly(filteredTx, isForeign);
  const peak_all = peakHour(hourly, 'all');
  const peak_dom = peakHour(hourly, 'dom');
  const peak_for = peakHour(hourly, 'for');

  // 아이템 explode + TOP3
  const barcode_unmatched_cnt = filteredTx.reduce((n, tx) =>
    n + (tx.resolvedItems || []).filter(bc => String(bc).startsWith('[미매칭]')).length, 0);
  const items = explodeItems(filteredTx, priceMap, categoryMap, isForeign);
  const category_unmatched_cnt = items.filter(it => it.category === '미매칭').length;
  const input_qty = Number.isSafeInteger(inputQty) && inputQty > 0 ? inputQty : null;
  const { order_stats, daily_data } = buildOrderStats(filteredTx, start, end, isForeign, items.length, card_sales, dom_sales, for_sales);
  const applyCash = dailyCash !== null && typeof dailyCash === 'object' &&
    daily_data.reduce((sum, day) => sum + Math.round(Number(dailyCash[day.date] || 0)), 0) === Math.round(cashSales);
  if (applyCash) {
    for (const day of daily_data) {
      day.cash_sales = Math.round(Number(dailyCash[day.date] || 0));
      day.total_sales += day.cash_sales;
    }
  }
  const extended_metrics = {
    daily_cash_included: cashSales === 0 || applyCash,
    order_stats,
    unmatched_stats: {
      barcode_unmatched_cnt, category_unmatched_cnt,
      total_unmatched_cnt: barcode_unmatched_cnt + category_unmatched_cnt,
    },
    daily_data,
    ...buildWeekdays(daily_data),
    ...buildItemStats(items, buildBrandMap(ingoItems)),
    input_qty,
    sell_through_rate: input_qty ? Number((items.length / input_qty).toFixed(4)) : null,
  };
  const top = {
    all_gen: top3Categories(items, { overseas: null, online: false }),
    all_on : top3Categories(items, { overseas: null, online: true }),
    dom_gen: top3Categories(items, { overseas: false, online: false }),
    dom_on : top3Categories(items, { overseas: false, online: true }),
    for_gen: top3Categories(items, { overseas: true, online: false }),
    for_on : top3Categories(items, { overseas: true, online: true }),
  };

  // 일수 계산
  const days = Math.max(1, Math.floor((end - start) / 86400000) + 1);
  const daily_avg_sales = Math.round(total_sales / days);

  // top_category (전체 일반 TOP1)
  const top_category = (top.all_gen && top.all_gen[0]) ? top.all_gen[0].카테고리 : null;

  return {
    // 기본 메타
    store: storeLabel,
    report_type: reportType,
    start_date: startDate,
    end_date: endDate,
    location: location || null,
    label: reportType === 'main'
      ? startDate.slice(0, 7)  // "2026-08"
      : storeLabel,

    // KPI
    total_sales: Math.round(total_sales),
    cash_sales: Math.round(cashSales || 0),
    total_cnt,
    daily_avg_sales,
    dom_sales: Math.round(dom_sales),
    dom_cnt,
    dom_share: Number(dom_share.toFixed(4)),
    for_sales: Math.round(for_sales),
    for_cnt,
    foreign_share: Number(for_share.toFixed(4)),
    foreign_breakdown,
    peak_hour: peak_all.hour,
    peak_sales: peak_all.sales,
    top_category,

    // 상세 (JSONB)
    hourly_data: hourly,
    top_categories: top,
    extended_metrics,

    // 스냅샷
    foreign_keywords: foreignKeywords,

    // 별도 반환 (인서트용)
    _items: items,
  };
}
