'use strict';

const Popup = (() => {
  const id = () => crypto.randomUUID();
  const { esc } = miuFmt;
  const fixtures = {
    hanger_high: ['높은행거 (검정)', 120, 40, '#111827'],
    hanger_low: ['낮은행거 (실버)', 120, 40, '#94a3b8'],
    hanger_empty: ['옷걸이용 행거', 120, 40, '#e2e8f0', '옷걸이'],
    mirror_large: ['큰 거울', 85, 7, '#38bdf8'],
    mirror_small: ['작은 거울', 30, 7, '#38bdf8'],
    fitting_room: ['간이탈의실', 85, 85, '#1e3a8a', 'Fit'],
    kiosk_table: ['키오스크 테이블', 140, 50, '#b45309', '키오스크'],
    etc_table: ['ETC 테이블/선반', 120, 60, '#0f766e', 'ETC']
  };
  const space = {
    pillar: ['사각 기둥', 60, 60, '#94a3b8'],
    round: ['원형 기둥', 60, 60, '#94a3b8'],
    door: ['출입문', 100, 100, '#475569'],
    outlet: ['콘센트', 30, 30, '#475569']
  };
  const types = { ...fixtures, ...space };
  const categories = [
    ['스웻셔츠', '#a5c9fb'], ['자켓', '#ffbc99'], ['바람막이', '#abdfcb'], ['셔츠', '#ffe196'],
    ['스웨터', '#d4c1f8'], ['후드', '#f4b4c5'], ['긴바지', '#99dfeb'], ['트랙', '#bed89c'],
    ['데님', '#98afe3'], ['코트', '#d9bda6'], ['플리스', '#f8cb8c'], ['가디건', '#d7aade'],
    ['반팔/티셔츠', '#bef0da'], ['반바지', '#faaaab'], ['원피스/스커트', '#bebff9'],
    ['온라인', '#cbd5e1'], ['WW', '#fcd34d'], ['미지정', '#e5e7eb']
  ];
  const supplies = [
    'CCTV 세트 (CCTV 3 + 공유기 1)', '랜선', '카테고리 부착물 + 행거 집게',
    '안내 포스터 / 2층 안내 부착물', '스탠드 배너 (A4)', '스탠드 배너 (A3)',
    '외부 유리 시트지', '나무 배너 (스탠드)', '홍보용 깃발', '멀티탭'
  ];
  const hanger = item => item.type === 'hanger_high' || item.type === 'hanger_low';
  function block(type, x, y, category = '미지정', angle = 0) {
    const [, w, h] = types[type];
    const item = { id: id(), type, x, y, w, h, angle };
    if (hanger(item)) item.category = category;
    return item;
  }
  function wall(x, y, x2, y2) {
    return { id: id(), type: 'wall', x, y, x2, y2 };
  }
  function room(w, h) {
    return [wall(0, 0, w, 0), wall(w, 0, w, h), wall(w, h, 0, h), wall(0, h, 0, 0)];
  }
  function floor(name = '1F') {
    return { name, items: [], mode: 'grid', opacity: 0.75, image: null, pxPerCm: 1 };
  }
  function session() {
    return {
      id: id(), status: '준비중', floors: [floor()], picking: {}, loading: {}, photos: [], notified: null,
      supplies: supplies.map((name, i) => ({ id: 'base' + i, name, qty: 1, memo: '' }))
    };
  }
  function totals(floors) {
    const counts = {}, groups = new Map();
    let racks = 0;
    for (const { items } of floors) {
      for (const item of items) {
        if (!fixtures[item.type]) continue;
        counts[item.type] = (counts[item.type] || 0) + 1;
        if (!hanger(item)) continue;
        racks++;
        const group = groups.get(item.category) || { high: 0, low: 0 };
        if (item.type === 'hanger_high') group.high++;
        else group.low++;
        groups.set(item.category, group);
      }
    }
    return { counts, groups, racks };
  }

  return { id, esc, fixtures, space, types, categories, supplies, hanger, block, wall, room, floor, session, totals };
})();
