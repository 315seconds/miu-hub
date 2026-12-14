/* ============================================================================
 * MIU 허브 공통 표기 유틸 (shared/fmt.js)
 * 날짜 · 금액 · 수량 · 등락 · 문서 상태 사전의 단일 기준
 * ============================================================================ */
(function (global) {
  'use strict';

  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function toDate(input) {
    if (!input) return new Date();
    if (input instanceof Date) return input;
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
      const [y, m, d] = input.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date(input);
  }

  /** "12월 14일 (월)" */
  function date(input) {
    const d = toDate(input);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAYS[d.getDay()]})`;
  }

  /** "12/14(월)" */
  function dateShort(input) {
    const d = toDate(input);
    return `${d.getMonth() + 1}/${d.getDate()}(${DAYS[d.getDay()]})`;
  }

  /** "2026.12.14 (월)" */
  function dateFull(input) {
    const d = toDate(input);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}.${mm}.${dd} (${DAYS[d.getDay()]})`;
  }

  /** "3,039" */
  function num(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    return v.toLocaleString('ko-KR');
  }

  /** "7,458,200원" */
  function won(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    return Math.round(v).toLocaleString('ko-KR') + '원';
  }

  /** 큰 요약 카드용: 10만 원 이상은 "5,254만원", 미만은 "85,000원" */
  function wonCompact(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    if (Math.abs(v) >= 100000) {
      return Math.round(v / 10000).toLocaleString('ko-KR') + '만원';
    }
    return won(v);
  }

  /** 한국식 등락 표시: 상승 빨강 ▲, 하락 파랑 ▼ */
  function deltaInfo(cur, prev) {
    const c = Number(cur), p = Number(prev);
    if (!(p > 0) || !Number.isFinite(c)) {
      return { pct: null, dir: 'flat', text: '—' };
    }
    const pct = Math.round(((c - p) / p) * 100);
    if (pct > 0) return { pct, dir: 'up', text: `▲${pct}%` };
    if (pct < 0) return { pct, dir: 'down', text: `▼${Math.abs(pct)}%` };
    return { pct: 0, dir: 'flat', text: '0%' };
  }

  function deltaHtml(cur, prev, extraClass) {
    const info = deltaInfo(cur, prev);
    const cls = extraClass ? `${extraClass} ${info.dir}` : `sd ${info.dir}`;
    return `<span class="${cls}">${info.text}</span>`;
  }

  /** 공통 문서 상태 사전 */
  const STATUS_MAP = {
    draft:       { label: '초안',    cls: 'muted' },
    pending:     { label: '대기',    cls: 'warn' },
    registered:  { label: '등록',    cls: 'warn' },
    received:    { label: '수령',    cls: 'warn' },
    in_progress: { label: '진행 중', cls: 'muted' },
    open:        { label: '진행 중', cls: 'muted' },
    submitted:   { label: '제출',    cls: 'warn' },
    approved:    { label: '승인',    cls: 'success' },
    processed:   { label: '완료',    cls: 'success' },
    completed:   { label: '완료',    cls: 'success' },
    done:        { label: '완료',    cls: 'success' },
    matched:     { label: '완료',    cls: 'success' },
    new_entry:   { label: '신규입고', cls: 'success' },
    cancelled:   { label: '취소',    cls: 'danger' },
    rejected:    { label: '반려',    cls: 'danger' },
  };

  function status(code) {
    return STATUS_MAP[code] || { label: String(code || '—'), cls: 'muted' };
  }

  function statusChipHtml(code) {
    const st = status(code);
    return `<span class="miu-chip ${st.cls}">${esc(st.label)}</span>`;
  }

  global.miuFmt = {
    esc,
    date,
    dateShort,
    dateFull,
    num,
    won,
    wonCompact,
    deltaInfo,
    deltaHtml,
    status,
    statusChipHtml,
    STATUS_MAP,
  };
})(window);
