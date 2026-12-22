// 기존 보고서와 별도로 저장된 해설과 조회 시점의 재고를 표시한다.
window.renderReportInsights = async function(r, sb, helpers) {
  const { esc, fmtMoney, num, pct, sectionHead } = helpers;
  const profile = document.getElementById('store-profile-mount');
  const decision = document.getElementById('ai-decision-mount');
  const live = document.getElementById('live-diagnostics-mount');
  if (!profile || !decision || !live) return;

  const ai = r.ai_insights || {};
  const list = value => Array.isArray(value) ? value.filter(Boolean) : [];
  const pill = text => text ? `<span class="ri-pill">${esc(text)}</span>` : '';
  const note = text => text ? `<p>${esc(text)}</p>` : '';
  const card = (title, body) => `<article>${title ? `<h3>${esc(title)}</h3>` : ''}${body}</article>`;
  const section = (title, cards, extra = '') => cards
    ? sectionHead(esc(title)) + `<div class="ri-grid ${extra}">${cards}</div>` : '';

  function bar(label, value, ratio) {
    const width = Math.min(100, Math.max(0, Number(ratio) * 100 || 0));
    return `<div class="ri-bar"><span>${esc(label)}</span><strong>${esc(value)}</strong>
      <div><div style="width:${width}%"></div></div></div>`;
  }

  function inventory(s) {
    if (!s.total_cnt) {
      return card('현재 재고', '<strong class="ri-total">0벌</strong>' + note('현재 이 매장에 보유 중인 재고가 없습니다(철수 또는 종료 매장).'));
    }
    const days = s.coverage_days == null ? '—' : `${s.coverage_days}일`;
    const bars = list(s.buckets).map(b =>
      bar(b.label, `${num(b.cnt)}벌 · ${fmtMoney(b.amt)}`, b.cnt / s.total_cnt)).join('');
    const warning = s.old_181_cnt > 0 ? `<p class="ri-warning">181일 이상 재고
      ${esc(pct(s.old_181_cnt / s.total_cnt))} · ${esc(fmtMoney(s.old_181_amt))}</p>` : '';
    return card('현재 재고', `<strong class="ri-total">${esc(num(s.total_cnt))}벌 · ${esc(fmtMoney(s.total_amt))}</strong>
      ${note('기간 일평균 판매 기준 예상 소진 기간 ' + days)}${bars}${warning}`);
  }

  function pressure(rows, brand = false) {
    const cells = list(rows).map(row => `<tr>
      <th scope="row">${esc(brand ? row.brand : row.cat)}
        ${brand ? note('평균 ' + fmtMoney(row.avg_price)) : ''}</th>
      <td>${esc(num(row.sold_cnt))}</td><td>${esc(num(row.stock_cnt))}</td>
      ${brand ? `<td>${esc(num(row.old_cnt))}</td>` : ''}
      <td>${esc(pct(row.ratio))}</td></tr>`).join('');
    if (!cells) return note('표시할 항목이 없습니다.');
    return `<table><thead><tr><th>${brand ? '브랜드' : '카테고리'}</th><th>판매</th><th>재고</th>
      ${brand ? '<th>181일+</th>' : ''}<th>판매 비중</th></tr></thead><tbody>${cells}</tbody></table>`;
  }

  function diagnostics(d) {
    const s = d.stock_summary;
    if (!s) return '';
    const attributes = list(d.attribute_response).map(a =>
      bar(a.label, `판매 ${num(a.sold_cnt)} · 재고 ${num(a.stock_cnt)} · ${pct(a.ratio)}`, a.ratio)).join('');
    return section('재고 건강도 · 카테고리별 재고 압력',
      inventory(s) + card('카테고리별 현재 재고 기준 판매 비중', pressure(d.category_pressure) +
        note('현재 재고 기준 판매 비중 = 기간 판매 ÷ (기간 판매 + 현재 재고). 매장 이동·회수로 재고가 줄어도 수치가 올라가므로 기존 소진율(판매 ÷ 투입)과 구분해 참고하세요.'))) +
      section('브랜드 · 컬러 · 패턴 반응',
        card('판매 수량 상위 브랜드', pressure(d.brand_pressure, true)) +
        card('컬러 · 패턴별 현재 재고 기준 판매 비중', note('판매와 재고 합계 10벌 이상 중 상위·하위 각 4개') +
          (attributes || note('조건에 맞는 항목이 없습니다.'))));
  }

  function photos(items, limit) {
    const images = list(items).map(item => {
      const url = typeof item === 'string' ? item : item.photo_url || item.url;
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return '';
      const label = [item.brand, item.cat, item.color, item.barcode].filter(Boolean).join(' · ') || '의류 사진';
      const caption = item.age_days != null ? `${item.age_days}일` : item.price != null ? fmtMoney(item.price) : '';
      return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">
        <img src="${esc(url)}" loading="lazy" alt="${esc(label)}">${esc(caption)}</a>`;
    }).filter(Boolean).slice(0, limit).join('');
    return images ? `<div class="ri-photos">${images}</div>` : '';
  }

  function gallery(samples) {
    const styles = list(ai.style_cards).map(item => card(item.title,
      pill(item.pill) + note(item.desc) + photos(item.photos, 4))).join('');
    const strip = (title, items) => {
      const grid = photos(items, 8);
      return grid ? card(title, grid) : '';
    };
    return section('사진 기반 스타일 분석', styles ||
      strip('상위 판매 실물', samples?.sold) + strip('181일+ 장기재고 실물', samples?.old));
  }

  const actions = list(ai.actions).slice(0, 3).map((item, index) =>
    card(`0${index + 1}  ${item.title || ''}`, note(typeof item === 'string' ? item : item.body || item.desc))).join('');
  const context = list(ai.context).map((item, index) =>
    card(item.title || (index ? '공개 지표 비교' : '날씨'),
      note(typeof item === 'string' ? item : item.body || item.desc) + note(item.source))).join('');
  const advice = section('운영 처방', actions, 'ri-actions') + section('외부 맥락', context);
  const summary = ai.decision;
  if (summary) {
    decision.innerHTML = card(summary.title || '의사결정 요약',
      `<strong class="ri-total">${esc(summary.headline)}</strong>${note(summary.body)}`);
  }
  const styles = gallery();
  live.innerHTML = styles + advice;

  try {
    const { data, error } = await sb.rpc('sales_report_live_diagnostics', { p_report_id: r.id });
    if (error || !data) return;
    const p = data.store_profile;
    if (p) profile.innerHTML = [p.mode, p.floor, p.hours].map(pill).join('') + note(p.note);
    live.insertAdjacentHTML('afterbegin', diagnostics(data) + (styles ? '' : gallery(data.sample_photos)));
  } catch (err) {
    console.warn('매출 리포트 실시간 진단을 불러오지 못했습니다.', err);
  }
};
