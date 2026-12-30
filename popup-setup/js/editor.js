'use strict';

(() => {
  const { types, fixtures, space, hanger, esc, totals } = Popup;
  const navy = '#1e3a8a';
  const font = '"Pretendard Variable", Pretendard, sans-serif';
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const round = v => Math.round(v * 10) / 10;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const end = w => ({ x: w.x2, y: w.y2 });
  const isWall = o => o.type === 'wall';
  const radians = angle => angle * Math.PI / 180;
  function rotation(angle) {
    const a = radians(angle);
    const cos = Math.cos(a), sin = Math.sin(a);
    return angle % 90 === 0 ? [Math.round(cos), Math.round(sin)] : [cos, sin];
  }
  const point = (p, view) => ({ x: view.x + p.x * view.z, y: view.y + p.y * view.z });
  const box = (a, b) => ({ l: Math.min(a.x, b.x), r: Math.max(a.x, b.x), t: Math.min(a.y, b.y), b: Math.max(a.y, b.y) });
  function bounds(o) {
    if (isWall(o)) return box(o, end(o));
    const [cos, sin] = rotation(o.angle || 0).map(Math.abs);
    const w = (o.w * cos + o.h * sin) / 2, h = (o.w * sin + o.h * cos) / 2;
    return { l: o.x - w, r: o.x + w, t: o.y - h, b: o.y + h };
  }
  function union(rects) {
    return rects.reduce((a, b) => ({
      l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b)
    }));
  }
  function fit(floor, width, height, padding) {
    const rects = floor.items.map(bounds);
    if (floor.mode === 'image' && floor.image) {
      rects.push({ l: 0, t: 0, r: floor.image.w / floor.pxPerCm, b: floor.image.h / floor.pxPerCm });
    }
    const b = rects.length ? union(rects) : { l: 0, t: 0, r: 900, b: 600 };
    const z = Math.min((width - padding * 2) / Math.max(1, b.r - b.l),
      (height - padding * 2) / Math.max(1, b.b - b.t), 12);
    return { z, x: (width - (b.r + b.l) * z) / 2, y: (height - (b.t + b.b) * z) / 2 };
  }

  function line(c, a, b, color, width = 1, dash = []) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
    c.setLineDash([]);
  }
  function grid(c, v, width, height) {
    for (const step of [10, 100]) {
      const d = step * v.z;
      if (d < 3) continue;
      c.beginPath();
      for (let x = v.x % d; x < width; x += d) {
        c.moveTo(x, 0);
        c.lineTo(x, height);
      }
      for (let y = v.y % d; y < height; y += d) {
        c.moveTo(0, y);
        c.lineTo(width, y);
      }
      c.strokeStyle = step === 10 ? '#e8edf4' : '#cbd5e1';
      c.lineWidth = step === 10 ? 0.65 : 1;
      c.stroke();
    }
  }

  function drawBlock(c, o, v, palette, miniature) {
    const p = point(o, v), w = o.w * v.z, h = o.h * v.z;
    const [, , , color, label] = types[o.type];
    const rack = hanger(o), high = o.type === 'hanger_high';
    c.save();
    c.translate(p.x, p.y);
    let a = o.angle || 0;
    if (o.type !== 'door') {
      a = (a % 180 + 180) % 180;
      if (a > 90) a -= 180;
    }
    c.rotate(radians(a));
    c.fillStyle = rack ? palette.get(o.category) : color;
    if (o.type === 'round') {
      c.beginPath();
      c.arc(0, 0, w / 2, 0, 2 * Math.PI);
      c.fill();
    } else if (o.type === 'door') {
      c.translate(-w / 2, h / 2);
      c.fillStyle = '#fff';
      c.fillRect(0, -2, w, 4);
      c.beginPath();
      c.arc(0, 0, w, -Math.PI / 2, 0);
      c.strokeStyle = color;
      c.lineWidth = 1.5;
      c.stroke();
      line(c, { x: 0, y: 0 }, { x: 0, y: -h }, color, 3);
    } else if (o.type === 'outlet') {
      c.beginPath();
      c.arc(0, 0, w / 2, 0, 2 * Math.PI);
      c.fill();
      c.fillStyle = '#fff';
      for (const x of [-0.23, 0.1]) c.fillRect(w * x, -h * 0.2, w * 0.13, h * 0.4);
    } else {
      const mirror = o.type.startsWith('mirror');
      const dh = mirror ? Math.max(h, miniature ? 4 : 8) : h;
      c.fillRect(-w / 2, -dh / 2, w, dh);
      if (mirror) {
        c.strokeStyle = '#0284c7';
        c.lineWidth = 1.5;
        c.strokeRect(-w / 2, -dh / 2, w, dh);
      }
      let badge = 0;
      if (rack || o.type === 'hanger_empty') {
        const border = Math.min(h / 5, high ? 3 : 2);
        c.strokeStyle = high ? '#090909' : '#64748b';
        c.lineWidth = border;
        if (rack && !high) c.setLineDash([border * 2, border]);
        c.strokeRect((border - w) / 2, (border - h) / 2, w - border, h - border);
        c.setLineDash([]);
        line(c, { x: -w / 2, y: 0 }, { x: w / 2, y: 0 }, '#33415599', Math.min(2, h / 12));
        if (rack && !miniature && h >= 12) {
          badge = Math.min(19, h * 0.52);
          c.save();
          if (a === 90) c.rotate(-Math.PI / 2);
          const right = (a === 90 ? h : w) / 2, top = -(a === 90 ? w : h) / 2;
          c.fillStyle = high ? '#090909' : '#475569';
          c.fillRect(right - badge, top, badge, badge);
          c.font = `700 ${badge * 0.8}px ${font}`;
          c.fillStyle = '#fff';
          c.fillText(high ? 'H' : 'L', right - badge / 2, top + badge / 2 + 0.5);
          c.restore();
        }
      }
      const text = rack ? o.category : label;
      if (text && !miniature && h >= 12 && w >= 18) {
        const size = Math.min(21, h * 0.49, w * 0.26);
        c.font = `700 ${size}px ${font}`;
        const max = w - badge - 8;
        const x = (a === 90 ? badge : -badge) / 2;
        if (rack || o.type === 'hanger_empty') {
          const tw = Math.min(max, c.measureText(text).width) + 3;
          c.fillStyle = rack ? palette.get(text) : color;
          c.fillRect(x - tw / 2, -size / 2, tw, size);
          c.fillStyle = '#111827';
        } else c.fillStyle = '#fff';
        c.fillText(text, x, 0.5, max);
      }
    }
    c.restore();
  }

  function draw(c, floor, v, width, height, palette, image, miniature = false) {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, width, height);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (floor.mode === 'grid') grid(c, v, width, height);
    else if (image) {
      c.globalAlpha = floor.opacity;
      c.drawImage(image, v.x, v.y, image.width * v.z / floor.pxPerCm, image.height * v.z / floor.pxPerCm);
      c.globalAlpha = 1;
    }
    for (const o of floor.items) {
      if (isWall(o)) line(c, point(o, v), point(end(o), v), '#334155', miniature ? 2 : 4);
    }
    for (const o of floor.items) if (!isWall(o)) drawBlock(c, o, v, palette, miniature);
  }

  function context(canvas, width, height) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    return c;
  }
  async function background(floor) {
    if (floor.mode !== 'image' || !floor.image?.path) return null;
    const url = await popupStore.getSignedUrl(floor.image.path);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    return img;
  }
  Popup.thumbnail = async (canvas, floor, palette) => {
    const image = await background(floor);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    draw(context(canvas, w, h), floor, fit(floor, w, h, 18), w, h, palette, image, true);
    canvas.dataset.drawn = '1';
  };

  async function download(floor, palette, title) {
    const image = await background(floor);
    const { counts, groups } = totals([floor]);
    const equipment = Object.entries(counts).map(([key, n]) => [fixtures[key][3], fixtures[key][0] + '  ' + n + '개']);
    const racks = [...groups].map(([name, g]) => [palette.get(name), name + '  ' + (g.high + g.low) + '개']);
    const canvas = document.createElement('canvas');
    const w = 1440, h = 940;
    canvas.width = w * 2;
    canvas.height = (h + 180 + (Math.ceil(equipment.length / 5) + Math.ceil(racks.length / 5)) * 38) * 2;
    const c = canvas.getContext('2d');
    c.scale(2, 2);
    draw(c, floor, fit(floor, w, h, 48), w, h, palette, image);
    c.fillStyle = '#fff';
    c.fillRect(0, h, w, canvas.height / 2 - h);
    c.fillStyle = navy;
    c.textAlign = 'left';
    c.font = `700 26px ${font}`;
    c.fillText(title, 40, h + 40, w - 80);
    c.font = `600 18px ${font}`;
    let offset = h + 90;
    for (const [heading, entries] of [['배치 집기', equipment], ['카테고리별 행거', racks]]) {
      c.fillStyle = navy;
      c.fillText(heading, 40, offset);
      entries.forEach(([color, name], i) => {
        const x = 40 + i % 5 * 272, y = offset + 36 + Math.floor(i / 5) * 38;
        c.fillStyle = color;
        c.fillRect(x, y - 9, 18, 18);
        c.fillStyle = '#111827';
        c.fillText(name, x + 26, y, 230);
      });
      offset += 54 + Math.ceil(entries.length / 5) * 38;
    }
    const link = document.createElement('a');
    link.download = title + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  // Project an obstacle onto the selected edge. Clip diagonal walls to the shared span.
  function clearance(selected, items, horizontal, sign) {
    const a = bounds(selected);
    const [near, far, start, stop] = horizontal ? ['l', 'r', 't', 'b'] : ['t', 'b', 'l', 'r'];
    const edge = a[sign > 0 ? far : near];
    let best;
    for (const other of items) {
      if (other === selected) continue;
      const b = bounds(other);
      const lo = Math.max(a[start], b[start]), hi = Math.min(a[stop], b[stop]);
      if (lo > hi || (!isWall(other) && lo === hi)) continue;
      let cross = (lo + hi) / 2;
      let target = b[sign > 0 ? near : far], back = b[sign > 0 ? far : near];
      if (isWall(other) && b[stop] !== b[start]) {
        const [x, y, x2, y2] = horizontal ? [other.x, other.y, other.x2, other.y2] : [other.y, other.x, other.y2, other.x2];
        const slope = (x2 - x) / (y2 - y);
        if (slope) cross = sign * slope > 0 ? lo : hi;
        target = x + (cross - y) * slope;
        back = x + ((lo + hi - cross) - y) * slope;
      } else if (other.type === 'round') {
        const center = (b[start] + b[stop]) / 2, r = other.w / 2;
        cross = clamp(center, lo, hi);
        const half = Math.sqrt(Math.max(0, r * r - (center - cross) ** 2));
        target = (b[near] + b[far]) / 2 - sign * half;
        back = target + sign * 2 * half;
      }
      if (sign * (back - edge) < 0) continue;
      const gap = Math.max(0, sign * (target - edge));
      if (best && gap >= best.gap) continue;
      const p = x => horizontal ? { x, y: cross } : { x: cross, y: x };
      best = { gap, a: p(edge), b: p(edge + sign * gap) };
    }
    return best;
  }

  function dimensions(c, v, selected, items, width, height) {
    const labels = [];
    for (const horizontal of [true, false]) for (const sign of [-1, 1]) {
      const result = clearance(selected, items, horizontal, sign);
      if (!result) continue;
      const { gap } = result, a = point(result.a, v), b = point(result.b, v);
      const color = gap < 80 ? '#c2410c' : navy;
      line(c, a, b, color, 1.5, [4, 3]);
      c.fillStyle = color;
      for (const p of [a, b]) c.fillRect(p.x - 2, p.y - 2, 4, 4);
      const text = round(gap) + 'cm';
      c.font = `700 12px ${font}`;
      const w = c.measureText(text).width + 10;
      let x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      if (horizontal) x = a.x + sign * Math.max(w / 2 + 3, gap * v.z / 2);
      else y = a.y + sign * Math.max(14, gap * v.z / 2);
      x = clamp(x, w / 2, width - w / 2);
      y = clamp(y, 11, height - 11);
      while (labels.some(p => Math.abs(p.x - x) < (p.w + w) / 2 && Math.abs(p.y - y) < 22)) {
        y += 23;
        if (y > height - 11) y = 11;
      }
      labels.push({ x, y, w });
      c.fillStyle = color;
      c.fillRect(x - w / 2, y - 10, w, 20);
      c.fillStyle = 'white';
      c.fillText(text, x, y + 0.5);
    }
  }

  function move(item, dx, dy) {
    item.x += dx;
    item.y += dy;
    if (isWall(item)) {
      item.x2 += dx;
      item.y2 += dy;
    }
  }
  function rotate(group, step = 90) {
    const b = union(group.map(bounds)), x = (b.l + b.r) / 2, y = (b.t + b.b) / 2;
    const [cos, sin] = rotation(step);
    function turn(px, py) {
      const dx = px - x, dy = py - y;
      return [x + dx * cos - dy * sin, y + dx * sin + dy * cos];
    }
    for (const o of group) {
      if (group.length > 1 || isWall(o)) [o.x, o.y] = turn(o.x, o.y);
      if (isWall(o)) [o.x2, o.y2] = turn(o.x2, o.y2);
      else o.angle = ((o.angle || 0) + step + 360) % 360;
    }
  }
  function contains(o, p, zoom) {
    if (isWall(o)) {
      const dx = o.x2 - o.x, dy = o.y2 - o.y;
      const u = clamp(((p.x - o.x) * dx + (p.y - o.y) * dy) / (dx * dx + dy * dy), 0, 1);
      return dist(p, { x: o.x + dx * u, y: o.y + dy * u }) * zoom <= 6;
    }
    if (o.type === 'round') return dist(o, p) <= o.w / 2;
    const [cos, sin] = rotation(-(o.angle || 0));
    const dx = p.x - o.x, dy = p.y - o.y;
    const tolerance = o.type.startsWith('mirror') ? Math.max(10 / zoom, 12) : 2 / zoom;
    return Math.abs(dx * cos - dy * sin) <= o.w / 2 + tolerance &&
      Math.abs(dx * sin + dy * cos) <= o.h / 2 + tolerance;
  }

  const history = new WeakMap();
  let clipboard = [];
  Popup.editor = (root, { floor, editing, categories, save, title, onViewHit }) => {
    const { icon, button, dot, modal, field, number, fail } = Popup;
    const $ = selector => root.querySelector(selector);
    const palette = new Map(categories);
    const btn = (action, label, symbol = '', value = '') => button(action, label, symbol, '', value);
    const tool = (name, label, symbol) => btn('tool', label, symbol, name);
    const small = (action, label, symbol) => `<button class="square plain" data-action="${action}" aria-label="${label}" title="${label}">${icon(symbol)}</button>`;
    const list = options => Object.entries(options).map(([type, [label, w, h, color]]) =>
      btn('add', `${dot(color)}<span>${label}</span><small>${w}×${h}</small>`, '', type)).join('');
    const zoomBar = `<div class="row zoom">${small('minus', '축소', 'minus')}<output id="percent"></output>
      ${small('plus', '확대', 'plus')}${btn('fit', '화면에 맞추기', 'corners-out')}</div>`;
    root.innerHTML = `<div class="${editing ? 'studio' : 'viewer'}">
      ${editing ? `<aside class="left">
        <h3>도면 배경</h3><div class="segment">${btn('grid', '모눈종이')}${btn('image', '도면 이미지')}</div>
        <label class="upload">${icon('image')} 도면 이미지 업로드<input type="file" accept="image/*" id="plan-file"></label>
        <div id="image-settings"><label>투명도 <output id="opacity-value"></output>
          <input type="range" min="20" max="100" id="opacity"></label>
          ${tool('scale', '축척 맞추기', 'ruler')}<small id="scale"></small></div>
        <details open><summary>집기 <small>단위 cm</small></summary>${list(fixtures)}</details>
        <details open><summary>공간 요소</summary>${list(space)}</details>
      </aside>` : ''}
      <div class="stage">
        ${editing ? `<div class="row tools">${tool('select', '선택', 'cursor')}${tool('pan', '이동', 'hand')}
          ${btn('room', '빠른 방 만들기', 'square')}${tool('wall', '벽 그리기', 'line-segment')}
          <label><input id="snap" type="checkbox" checked>5cm 스냅</label>
          <div class="row push">${small('undo', '실행 취소', 'arrow-counter-clockwise')}${small('redo', '다시 실행', 'arrow-clockwise')}</div></div>` : ''}
        <div class="paper"><canvas aria-label="층별 실측 배치도" tabindex="0"></canvas></div>
        <div class="row between foot"><small id="hint"></small>${zoomBar}</div>
      </div>
      ${editing ? `<aside class="right">
        <div id="selection"></div>
        <h3>카테고리</h3>${tool('brush', '칠하기 모드', 'paint-brush')}
        <div id="palette"></div>${btn('category-add', '카테고리 추가', 'plus')}
        ${btn('help', '단축키 안내', 'keyboard')}
      </aside>` : ''}
    </div>`;

    const canvas = $('canvas');
    canvas.style.touchAction = 'none';
    const controller = new AbortController();
    const { signal } = controller;
    const stack = history.get(floor) || { undo: [], redo: [] };
    history.set(floor, stack);
    let width, height, c, view, image, frame;
    let selected = [], mode = editing ? 'select' : 'pan', category = categories[0]?.[0] || '미지정';
    let drag, start, cursor, spaceDown = false, snap = true, opacityBefore;
    const center = () => ({ x: width / 2, y: height / 2 });
    const world = p => ({ x: (p.x - view.x) / view.z, y: (p.y - view.y) / view.z });
    const snapValue = v => snap ? Math.round(v / 5) * 5 : round(v);
    const snapshot = () => JSON.stringify(floor);
    const saveNow = () => save().catch(fail);

    function repaint() {
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function paint() {
      frame = null;
      if (!c) return;
      draw(c, floor, view, width, height, palette, image);
      $('#percent').textContent = Math.round(view.z * 100) + '%';
      if (!editing) return;
      c.strokeStyle = '#2563eb';
      c.lineWidth = 2;
      for (const o of selected) {
        c.save();
        if (isWall(o)) line(c, point(o, view), point(end(o), view), '#2563eb', 5);
        else {
          const p = point(o, view), w = o.w * view.z, h = o.h * view.z;
          c.translate(p.x, p.y);
          c.rotate(radians(o.angle || 0));
          if (o.type === 'round') {
            c.beginPath();
            c.arc(0, 0, w / 2 + 3, 0, 2 * Math.PI);
            c.stroke();
          } else {
            const dh = o.type.startsWith('mirror') ? Math.max(h, 8) : h;
            c.strokeRect(-w / 2 - 3, -dh / 2 - 3, w + 6, dh + 6);
          }
        }
        c.restore();
      }
      if (drag?.kind === 'marquee') {
        const a = point(drag.origin, view), b = point(cursor, view);
        c.fillStyle = '#2563eb22';
        c.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      } else if (selected.length === 1 && !isWall(selected[0])) {
        dimensions(c, view, selected[0], floor.items, width, height);
      }
      if (start && cursor) {
        const a = point(start, view), b = point(cursor, view);
        line(c, a, b, navy, 3, [6, 3]);
        const label = mode === 'wall' ? round(dist(start, cursor)) + 'cm' : round(dist(start, cursor) * floor.pxPerCm) + 'px';
        c.font = `700 14px ${font}`;
        const x = clamp((a.x + b.x) / 2, 50, width - 50), y = clamp((a.y + b.y) / 2 - 18, 15, height - 15);
        c.fillStyle = navy;
        c.fillRect(x - 48, y - 12, 96, 24);
        c.fillStyle = '#fff';
        c.fillText(label, x, y, 88);
      }
    }
    function fitView() {
      view = fit(floor, width, height, width < 500 ? 20 : 44);
      repaint();
    }
    function zoom(factor, pos = center()) {
      const p = world(pos);
      view.z = clamp(view.z * factor, 0.005, 40);
      view.x = pos.x - p.x * view.z;
      view.y = pos.y - p.y * view.z;
      repaint();
    }
    const observer = new ResizeObserver(() => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      c = context(canvas, width, height);
      fitView();
    });
    observer.observe(canvas);
    async function loadBackground() {
      image = null;
      const key = floor.image?.path;
      const result = await background(floor);
      if (key === floor.image?.path && !signal.aborted) {
        image = result;
        repaint();
      }
    }
    loadBackground().catch(fail);
    document.fonts.ready.then(() => { if (!signal.aborted) repaint(); });

    function selectionPanel() {
      const o = selected[0];
      let text = '선택한 집기 없음', extra = '';
      if (selected.length > 1) text = selected.length + '개 선택';
      else if (o) {
        text = isWall(o) ? '벽 · ' + round(dist(o, end(o))) + 'cm' : types[o.type][0];
        if (isWall(o) || ['mirror_large', 'etc_table'].includes(o.type)) {
          extra = btn('resize', isWall(o) ? '벽 길이 수정' : '크기 수정', 'ruler');
        }
        if (!isWall(o)) {
          const angle = (o.angle || 0) % 360;
          extra += `<small>${o.w} × ${o.h}cm${angle ? ' · ' + angle + '°' : ''} ${esc(o.category)}</small>`;
        }
      }
      $('#selection').innerHTML = `<h3>${text}</h3>${extra}${o ? `<div class="row">
        ${btn('rotate', '45° 회전', '', '45')}${btn('rotate', '90° 회전', '', '90')}
        ${btn('duplicate', '복제')}${btn('delete', '삭제')}</div>` :
        '<small>집기를 클릭해 선택하거나 빈 곳을 드래그해 여러 개를 선택하세요.</small>'}`;
    }
    function refresh() {
      const hints = {
        select: floor.mode === 'grid' ? '도면 이미지를 끌어 놓고 축척을 맞춰 보세요. 격자 한 칸은 10cm입니다.' : '휠로 확대 · 스페이스바를 누르고 드래그하면 화면 이동',
        wall: '점을 클릭해 벽을 연결하세요. Shift 자유 각도 · Esc 종료',
        scale: '치수선의 양 끝을 차례로 클릭하세요. Esc 취소',
        pan: '드래그로 화면 이동 · + / − 로 확대·축소',
        brush: category + ' · 행거를 클릭해 연속으로 칠하세요. Esc 종료'
      };
      $('#hint').textContent = hints[mode];
      canvas.style.cursor = spaceDown || mode === 'pan' ? 'grab' : mode === 'select' ? 'default' : 'crosshair';
      if (editing) {
        selectionPanel();
        $('#palette').innerHTML = categories.map(([name, color]) =>
          button('category', dot(color) + esc(name), '', name === category ? 'active' : '', name)).join('');
        root.querySelectorAll('[data-action="tool"]').forEach(b => b.classList.toggle('active', b.dataset.value === mode));
        for (const k of ['grid', 'image']) $(`[data-action="${k}"]`).classList.toggle('active', floor.mode === k);
        for (const k of ['undo', 'redo']) $(`[data-action="${k}"]`).disabled = !stack[k].length;
        $('#image-settings').hidden = floor.mode !== 'image';
        $('#opacity').value = floor.opacity * 100;
        $('#opacity-value').textContent = Math.round(floor.opacity * 100) + '%';
        $('#scale').textContent = '현재 축척 · ' + Number(floor.pxPerCm.toPrecision(6)) + ' px/cm';
      }
      repaint();
    }
    function changeMode(next) {
      mode = next;
      start = null;
      selected = [];
      refresh();
    }
    function commit(before) {
      if (snapshot() !== before) {
        stack.undo.push(before);
        if (stack.undo.length > 60) stack.undo.shift();
        stack.redo.length = 0;
        saveNow();
      }
      refresh();
    }
    function undoRedo(key) {
      if (!stack[key].length) return;
      const oldImage = floor.image?.path, oldMode = floor.mode, oldScale = floor.pxPerCm;
      stack[key === 'undo' ? 'redo' : 'undo'].push(snapshot());
      Object.assign(floor, JSON.parse(stack[key].pop()));
      const changed = oldImage !== floor.image?.path || oldMode !== floor.mode;
      if (changed) loadBackground().catch(fail);
      if (changed || oldScale !== floor.pxPerCm) fitView();
      changeMode('select');
      saveNow();
    }
    refresh();

    async function upload(file) {
      if (!editing || !file) return;
      const card = root.parentElement;
      card.inert = true;
      $('#hint').textContent = '도면 업로드 중…';
      let plan;
      try {
        plan = await popupStore.uploadPlanImage(file);
      } finally {
        card.inert = false;
        if (!signal.aborted) refresh();
      }
      if (signal.aborted) return popupStore.deleteFile(plan.path);
      const before = snapshot();
      floor.image = plan;
      floor.mode = 'image';
      floor.pxPerCm = 1;
      changeMode('scale');
      fitView();
      commit(before);
      await loadBackground();
    }
    async function calibrate(a, b) {
      const pixels = dist(a, b) * floor.pxPerCm;
      if (pixels < 0.01) return;
      const result = await modal('축척 맞추기', `<p class="muted">기준선 ${round(pixels)}px의 실제 길이를 입력하세요.</p>
        <div class="pair">${number('length', '실제 길이', '')}
          <label>길이 단위<select name="unit"><option>mm</option><option>cm</option></select></label></div>
        <p class="muted">예시 · 7215 mm = 721.5 cm</p>`, '축척 적용');
      if (!result || signal.aborted) return;
      const before = snapshot();
      const cm = result.length / (result.unit === 'mm' ? 10 : 1);
      const newScale = pixels / cm;
      const ratio = floor.pxPerCm / newScale;
      for (const item of floor.items) {
        item.x *= ratio;
        item.y *= ratio;
        if (isWall(item)) {
          item.x2 *= ratio;
          item.y2 *= ratio;
        }
      }
      floor.pxPerCm = newScale;
      changeMode('select');
      fitView();
      commit(before);
      miuToast('기준선 ' + round(cm) + 'cm로 축척을 맞췄습니다.', 'ok');
    }
    function paste(source) {
      if (!source.length) return;
      const b = union(source.map(bounds));
      selected = structuredClone(source);
      for (const o of selected) {
        o.id = Popup.id();
        move(o, b.r - b.l + 10, 0);
      }
      floor.items.push(...selected);
      const pos = point({ x: b.r + 10, y: b.t }, view);
      if (pos.x >= width || pos.y >= height || pos.x < 0 || pos.y < 0) fitView();
    }
    async function command(action, value) {
      if (action === 'fit') return fitView();
      if (action === 'plus' || action === 'minus') return zoom(action === 'plus' ? 1.25 : 0.8);
      if (!editing || drag) return;
      if (action === 'undo' || action === 'redo') return undoRedo(action);
      if (action === 'tool') return changeMode(mode === value ? 'select' : value);
      if (action === 'help') {
        return modal('편집 단축키', `<p class="note">Shift + 클릭 또는 빈 곳 드래그 · 여러 개 선택
R · 90° 회전
Shift + R · 45° 회전
Ctrl / Cmd + D · 복제
Ctrl / Cmd + C, V · 복사, 붙여넣기
Delete / Backspace · 삭제
화살표 · 1cm 이동 (Shift와 함께 10cm)
Ctrl / Cmd + Z · 실행 취소 (Shift와 함께 다시 실행)
스페이스바 + 드래그 또는 휠 버튼 드래그 · 이동
Esc · 선택 해제, 도구 취소</p>`, '확인');
      }
      const before = snapshot(), first = selected[0];
      if (action === 'image' || action === 'grid') {
        if (action === 'image' && !floor.image) return $('#plan-file').click();
        floor.mode = action;
        changeMode('select');
        loadBackground().catch(fail);
        fitView();
      } else if (action === 'room') {
        const result = await modal('빠른 방 만들기', `<div class="pair">${number('w', '가로 (cm)', 1000)}
          ${number('h', '세로 (cm)', 700)}</div><p class="muted">기존 벽을 사각형 외곽 벽으로 교체합니다. 집기는 유지됩니다.</p>`, '방 만들기');
        if (!result || signal.aborted) return;
        floor.items = [...Popup.room(+result.w, +result.h), ...floor.items.filter(o => !isWall(o))];
        changeMode('select');
        fitView();
      } else if (action === 'add') {
        const p = world(center());
        const o = Popup.block(value, snapValue(p.x), snapValue(p.y));
        if (first && !isWall(first)) {
          const b = bounds(first);
          const x = b.r + o.w / 2 + 10;
          if (point({ x: x + o.w / 2, y: 0 }, view).x < width) {
            o.x = x;
            o.y = first.y;
          }
        }
        changeMode('select');
        floor.items.push(o);
        selected = [o];
      } else if (action === 'resize' && first) {
        const wall = isWall(first), length = wall ? dist(first, end(first)) : first.w;
        const result = await modal(wall ? '벽 길이 수정' : '집기 크기 수정',
          number('w', wall ? '길이 (cm)' : '가로 (cm)', round(length)) +
          (first.type === 'etc_table' ? number('h', '세로 (cm)', first.h) : ''));
        if (!result || signal.aborted) return;
        if (wall) {
          first.x2 = first.x + (first.x2 - first.x) * result.w / length;
          first.y2 = first.y + (first.y2 - first.y) * result.w / length;
        } else {
          first.w = +result.w;
          if (result.h) first.h = +result.h;
        }
      } else if (action === 'category' || action === 'category-add') {
        if (action === 'category-add') {
          const result = await modal('카테고리 추가', field('name', '카테고리명', '', 'required maxlength="12"'),
            '추가', v => palette.has(v.name) && '이미 있는 카테고리입니다.');
          if (!result || signal.aborted) return;
          value = result.name;
          const color = `hsl(${categories.length * 137.5 % 360} 66% 79%)`;
          await popupStore.saveCategories([...categories, [value, color]]);
          categories.push([value, color]);
          if (signal.aborted) return;
          palette.set(value, color);
        }
        category = value;
        for (const o of selected.filter(hanger)) o.category = value;
      } else if (action === 'rotate' && first) rotate(selected, Number(value) || 90);
      else if (action === 'delete') {
        floor.items = floor.items.filter(o => !selected.includes(o));
        selected = [];
      } else if (action === 'duplicate') paste(selected);
      else if (action === 'copy' && first) clipboard = structuredClone(selected);
      else if (action === 'paste' && clipboard.length) {
        changeMode('select');
        paste(clipboard);
        clipboard = structuredClone(selected);
      }
      commit(before);
    }
    root.onclick = event => {
      const b = event.target.closest('[data-action]');
      if (b) command(b.dataset.action, b.dataset.value).catch(fail);
    };
    if (editing) {
      $('#snap').onchange = e => { snap = e.target.checked; };
      $('#plan-file').onchange = e => {
        upload(e.target.files[0]).catch(fail);
        e.target.value = '';
      };
      $('#opacity').oninput = e => {
        opacityBefore ??= snapshot();
        floor.opacity = e.target.value / 100;
        $('#opacity-value').textContent = e.target.value + '%';
        repaint();
      };
      $('#opacity').onchange = () => {
        if (opacityBefore) commit(opacityBefore);
        opacityBefore = null;
      };
      canvas.ondragover = e => e.preventDefault();
      canvas.ondrop = e => {
        e.preventDefault();
        upload(e.dataTransfer.files[0]).catch(fail);
      };
    }

    function local(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function wallPoint(p, free) {
      const next = { x: snapValue(p.x), y: snapValue(p.y) };
      if (start && !free) {
        if (Math.abs(p.x - start.x) > Math.abs(p.y - start.y)) next.y = start.y;
        else next.x = start.x;
      }
      return next;
    }
    function align() {
      const b = union(selected.map(bounds));
      let dx = 0, dy = 0, thresholdX = Math.min(6, 5 / view.z), thresholdY = thresholdX;
      for (const other of floor.items) {
        if (selected.includes(other) || isWall(other)) continue;
        const a = bounds(other);
        if (a.l > b.r + 180 || b.l > a.r + 180 || a.t > b.b + 180 || b.t > a.b + 180) continue;
        for (const x of [a.l - b.l, a.r - b.r, a.r - b.l, a.l - b.r, (a.l + a.r - b.l - b.r) / 2]) {
          if (Math.abs(x) < thresholdX) {
            dx = x;
            thresholdX = Math.abs(x);
          }
        }
        for (const y of [a.t - b.t, a.b - b.b, a.b - b.t, a.t - b.b, (a.t + a.b - b.t - b.b) / 2]) {
          if (Math.abs(y) < thresholdY) {
            dy = y;
            thresholdY = Math.abs(y);
          }
        }
      }
      for (const o of selected) move(o, dx, dy);
    }
    canvas.onwheel = event => {
      event.preventDefault();
      if (!drag) zoom(Math.exp(-event.deltaY * (event.deltaMode ? 0.035 : 0.0016)), local(event));
    };
    canvas.onpointerdown = e => {
      if (drag || e.button > 1) return;
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const pixel = local(e), p = world(pixel);
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (!editing) {
        const hit = floor.items.findLast(o => !isWall(o) && contains(o, p, view.z));
        drag = { kind: 'pan', pointerId: e.pointerId, pixel, view: { ...view }, moved: false, hit };
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (mode === 'pan' || spaceDown || e.button === 1) {
        drag = { kind: 'pan', pointerId: e.pointerId, pixel, view: { ...view } };
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (mode === 'wall' || mode === 'scale') {
        cursor = mode === 'wall' ? wallPoint(p, e.shiftKey) : p;
        if (!start) start = cursor;
        else if (dist(start, cursor) > 0.01) {
          if (mode === 'wall') {
            const before = snapshot();
            floor.items.push(Popup.wall(start.x, start.y, cursor.x, cursor.y));
            start = cursor;
            commit(before);
          } else {
            calibrate(start, cursor).catch(fail);
            start = null;
          }
        }
        repaint();
        return;
      }
      const hit = floor.items.findLast(o => !isWall(o) && contains(o, p, view.z)) ||
        floor.items.findLast(o => isWall(o) && contains(o, p, view.z));
      if (mode === 'brush') {
        if (hit && hanger(hit)) {
          const before = snapshot();
          hit.category = category;
          commit(before);
        }
        return;
      }
      if (!hit) {
        if (!e.shiftKey) selected = [];
        cursor = p;
        drag = { kind: 'marquee', pointerId: e.pointerId, origin: p, previous: [...selected] };
      } else if (e.shiftKey && selected.includes(hit)) {
        selected = selected.filter(o => o !== hit);
      } else {
        if (!selected.includes(hit)) selected = e.shiftKey ? [...selected, hit] : [hit];
        drag = { kind: 'move', pointerId: e.pointerId, origin: p, before: snapshot(), initial: structuredClone(selected) };
      }
      selectionPanel();
      repaint();
    };
    function handleMove(e) {
      if (drag && drag.pointerId !== e.pointerId) return;
      const pixel = local(e), p = world(pixel);
      if (drag?.kind === 'pan') {
        if (Math.hypot(pixel.x - drag.pixel.x, pixel.y - drag.pixel.y) > 3) drag.moved = true;
        view.x = drag.view.x + pixel.x - drag.pixel.x;
        view.y = drag.view.y + pixel.y - drag.pixel.y;
      } else if (drag?.kind === 'move') {
        if (!drag.moved && dist(p, drag.origin) * view.z < 2) return;
        drag.moved = true;
        const a = drag.initial[0];
        const dx = snapValue(a.x + p.x - drag.origin.x) - a.x;
        const dy = snapValue(a.y + p.y - drag.origin.y) - a.y;
        selected.forEach((o, i) => move(Object.assign(o, drag.initial[i]), dx, dy));
        if (snap && !selected.some(isWall)) align();
      } else if (drag?.kind === 'marquee') {
        cursor = p;
        const b = box(drag.origin, p);
        selected = floor.items.filter(o => {
          const a = bounds(o);
          return drag.previous.includes(o) || (a.l >= b.l && a.t >= b.t && a.r <= b.r && a.b <= b.b);
        });
      } else if (start) cursor = mode === 'wall' ? wallPoint(p, e.shiftKey) : p;
      else return;
      repaint();
    }
    function finish(cancel) {
      const d = drag;
      drag = null;
      if (!d) return;
      if (d.kind === 'pan' && !editing && !d.moved && d.hit && onViewHit) {
        onViewHit(d.hit);
      }
      if (d.kind === 'move') {
        if (cancel) selected.forEach((o, i) => Object.assign(o, d.initial[i]));
        else commit(d.before);
      } else refresh();
    }
    window.addEventListener('pointermove', handleMove, { signal });
    window.addEventListener('pointerup', e => {
      if (drag && drag.pointerId === e.pointerId) finish(false);
    }, { signal });
    window.addEventListener('pointercancel', e => {
      if (drag && drag.pointerId === e.pointerId) finish(true);
    }, { signal });

    function keyboard(e) {
      if (root.closest('[inert]') || document.querySelector('dialog[open], .miu-overlay') || e.target.matches('input,select,textarea,[contenteditable]')) return;
      const key = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
      if (key === 'escape') {
        finish(true);
        changeMode('select');
        return;
      }
      if (key === ' ') {
        e.preventDefault();
        spaceDown = true;
        canvas.style.cursor = 'grab';
        return;
      }
      if (drag) return;
      const arrows = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
      if (Object.hasOwn(arrows, key) && selected.length) {
        e.preventDefault();
        const before = snapshot(), [x, y] = arrows[key], step = e.shiftKey ? 10 : 1;
        for (const o of selected) move(o, x * step, y * step);
        commit(before);
        return;
      }
      const actions = mod ? { d: 'duplicate', c: 'copy', v: 'paste', z: e.shiftKey ? 'redo' : 'undo' } :
        { r: 'rotate', delete: 'delete', backspace: 'delete' };
      if (Object.hasOwn(actions, key)) {
        e.preventDefault();
        command(actions[key], key === 'r' && e.shiftKey ? 45 : undefined).catch(fail);
      }
    }
    if (editing) {
      window.addEventListener('keydown', keyboard, { signal });
      window.addEventListener('keyup', e => {
        if (e.key === ' ' && spaceDown) {
          spaceDown = false;
          refresh();
        }
      }, { signal });
      window.addEventListener('blur', () => { spaceDown = false; }, { signal });
    }
    return {
      download: () => download(floor, palette, title),
      destroy() {
        controller.abort();
        observer.disconnect();
        cancelAnimationFrame(frame);
      }
    };
  };
})();
