'use strict';

(() => {
  const { esc, id, totals, fixtures } = Popup;
  const $ = selector => document.querySelector(selector);
  const root = $('#app'), dialog = $('#modal');
  const desktop = matchMedia('(min-width: 1024px)');
  const icon = name => `<i class="ph-bold ph-${name}" aria-hidden="true"></i>`;
  const dot = color => `<span class="dot" style="background:${esc(color || '#e5e7eb')}"></span>`;
  const button = (action, label, symbol, cls = '', value = '') =>
    `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(value)}">${symbol ? icon(symbol) : ''}${label}</button>`;
  const field = (name, label, value = '', attrs = 'required maxlength="80"') =>
    `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const number = (name, label, value) => field(name, label, value, 'type="number" required min="0.1" max="100000" step="any"');
  const memo = value => `<label>메모<textarea name="memo" rows="4">${esc(value)}</textarea></label>`;
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', month: 'numeric',
    day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function when(time) {
    const parts = Object.fromEntries(clock.formatToParts(new Date(time)).map(p => [p.type, p.value]));
    return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
  }
  const period = s => `${miuFmt.dateFull(s.start).slice(0, 10)} ~ ${miuFmt.dateFull(s.end).slice(5, 10)}`;
  const status = s => `<span class="badge state-${s.status}">${s.status}</span>`;
  const fail = error => {
    console.error(error);
    miuToast('처리하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.', 'error');
  };
  function modal(title, body, submit = '저장', validate) {
    dialog.className = '';
    dialog.innerHTML = `<form><div class="row between"><h2 id="modal-title">${esc(title)}</h2>
      <button type="button" class="plain square" aria-label="닫기">${icon('x')}</button></div>
      ${body}<p role="alert" hidden></p>
      <div class="row end"><button type="button" data-close>취소</button><button class="primary">${submit}</button></div></form>`;
    return new Promise(resolve => {
      const form = dialog.querySelector('form');
      let result;
      dialog.onclose = () => resolve(result);
      form.querySelectorAll('.square,[data-close]').forEach(b => b.onclick = () => dialog.close());
      form.onsubmit = event => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(form));
        for (const key in values) values[key] = values[key].trim();
        const message = [...form.elements].some(el => el.required && !values[el.name])
          ? '필수 항목을 입력해 주세요.' : validate?.(values);
        const error = form.querySelector('[role=alert]');
        if (message) {
          error.hidden = false;
          error.textContent = message;
          return;
        }
        result = values;
        dialog.close();
      };
      dialog.showModal();
      form.querySelector('input,textarea')?.focus();
    });
  }

  Object.assign(Popup, { button, dot, icon, field, number, modal, fail });

  let data, venue, session, editor, floorIndex = 0, tab = 'plan', manager = false, editing = false;
  const tabs = { plan: '배치도', pick: '카테고리 피킹', load: '준비물 상차 체크', photos: '장소 메모 & 철수 사진' };
  const current = () => session.floors[floorIndex];
  const tally = () => totals(session.floors);
  const colors = () => new Map(data.categories);
  const photos = kind => (kind === 'survey' ? venue : session).photos;
  const canEdit = () => manager && desktop.matches;

  // Serialize saves and skip snapshots superseded while a write was in flight.
  const floorWrites = new WeakMap();
  function saveFloors(target) {
    const floors = structuredClone(target.floors);
    const previous = floorWrites.get(target) || Promise.resolve();
    const write = previous.catch(() => {}).then(() => {
      if (floorWrites.get(target) === write) return popupStore.updateSession(target.id, { floors });
    });
    floorWrites.set(target, write);
    return write;
  }

  function latestSession(s) {
    if (!s) return '<p class="empty">등록된 회차가 없습니다.</p>';
    const t = totals(s.floors);
    return `<a class="session" href="#${s.id}">
      <div class="thumbnail"><canvas data-preview="${s.id}" aria-label="${esc(s.floors[0].name)} 배치도"></canvas>
      <span class="badge floor-label">${s.floors.map(f => esc(f.name)).join(' · ')}</span></div>
      <div class="inset"><div class="row"><strong>${esc(s.name)}</strong>${status(s)}${icon('caret-right')}</div>
        <p class="muted">${period(s)}</p>
        <div class="stats">${icon('coat-hanger')} 행거 ${t.racks}개 <span>카테고리 ${t.groups.size}종</span>
        <span>준비물 ${Object.keys(t.counts).length + s.supplies.length}항목</span></div></div>
    </a>`;
  }
  function historyList(sessions) {
    if (sessions.length < 2) return '';
    return `<details class="history"><summary>이전 회차 ${sessions.length - 1}개 보기 ${icon('caret-down')}</summary>
      ${sessions.slice(1).map(s => `<a class="session compact" href="#${s.id}">
        <strong title="${esc(s.name)}">${esc(s.name)}</strong>
        <span class="muted" title="${period(s)}"><span class="year">${s.start.slice(0, 4)}.</span>${period(s).slice(5)}</span>${status(s)}
        <span>행거 ${totals(s.floors).racks}개</span>${icon('caret-right')}</a>`).join('')}</details>`;
  }
  function archive() {
    root.innerHTML = `<div class="row between page-head">
      <h2>지점별 팝업 <small id="count" aria-live="polite"></small></h2>
      ${manager ? button('venue', '지점 추가', 'plus', 'primary') : ''}
      </div><label class="search">${icon('magnifying-glass')}
        <input type="search" id="search" aria-label="지점 검색" placeholder="지점명, 주소, 메모 검색"></label>
      <div class="archive">${data.venues.map(v => `
      <section class="card venue">
        <div class="row between inset"><div class="grow"><h3>${esc(v.name)}</h3>
          <p class="muted">${icon('map-pin')} ${esc(v.address || '위치 미등록')}</p></div>
          ${manager ? button('venue', '수정', 'pencil-simple', 'plain', v.id) +
            button('delete-venue', '지점 삭제', '', 'plain danger', v.id) : ''}</div>
        ${latestSession(v.sessions[0])}
        ${manager ? `<div class="venue-add">${button('new', '새 회차 만들기', 'plus', '', v.id)}</div>` : ''}
        ${historyList(v.sessions)}
      </section>`).join('')}</div>
      <p class="empty" id="no-results">${data.venues.length ? '검색 결과가 없습니다.' : '등록된 지점이 없습니다.'}</p>`;
    const cards = root.querySelectorAll('.venue');
    const search = $('#search');
    search.oninput = () => {
      const query = search.value.trim().toLowerCase();
      let count = 0;
      data.venues.forEach((v, i) => {
        const card = cards[i];
        card.hidden = ![v.name, v.address, v.memo].some(text => text.toLowerCase().includes(query));
        if (card.hidden) return;
        count++;
        const canvas = card.querySelector('canvas');
        if (canvas && !canvas.dataset.busy && !canvas.dataset.drawn) {
          canvas.dataset.busy = '1';
          Popup.thumbnail(canvas, v.sessions[0].floors[0], colors()).catch(fail)
            .finally(() => { delete canvas.dataset.busy; });
        }
      });
      $('#count').textContent = count + '곳';
      $('#no-results').hidden = count > 0;
    };
    search.oninput();
  }

  function floorTabs() {
    return `<div class="row floors">${session.floors.map((f, i) =>
      button('floor', esc(f.name), '', i === floorIndex ? 'active' : 'plain', i)).join('')}
      ${editing ? button('add-floor', '층 추가', 'plus', 'plain') + button('rename', '이름 변경', 'pencil-simple', 'plain')
      + (session.floors.length > 1 ? button('remove-floor', '층 삭제', 'trash', 'plain danger') : '') : ''}
      <div class="row push">${button('png', 'PNG 저장', 'download-simple')}
      ${canEdit() ? (editing ? button('done', '편집 완료', 'check', 'primary') :
        button('edit', '배치도 편집', 'pencil-simple', 'primary')) : ''}</div></div>`;
  }
  function plan() {
    $('#content').innerHTML = `<section class="card">${floorTabs()}<div id="drawing"></div></section>`;
    const target = session;
    editor = Popup.editor($('#drawing'), {
      floor: current(), editing, categories: data.categories, save: () => saveFloors(target),
      title: `${venue.name} · ${session.name} · ${current().name}`,
      onViewHit: () => {
        if (canEdit()) miuToast('집기를 이동하거나 수정하려면 우측 상단의 "배치도 편집" 버튼을 눌러주세요.');
      }
    });
    if (!editing) {
      const t = totals([current()]);
      $('#content').insertAdjacentHTML('beforeend', `
        <section class="card inset legend"><h3>${esc(current().name)} · 행거 ${t.racks}개</h3>
        <div class="row">${[...t.groups].map(([name, g]) =>
          `<span>${dot(colors().get(name))}${esc(name)} ${g.high + g.low}</span>`).join('')}</div>
        <p class="muted">${Object.entries(t.counts).map(([k, n]) => fixtures[k][0] + ' ' + n + '개').join(' · ') || '배치된 집기가 없습니다.'}</p></section>`);
    }
  }

  function checklists() {
    const { counts, groups, racks } = tally();
    const pick = tab === 'pick', checks = pick ? session.picking : session.loading;
    let done = 0, total = 0;
    function row(key, name, amount, note = '', controls = '') {
      total++;
      const check = checks[key];
      if (check) done++;
      return `<div class="check-row"><label>
        <input type="checkbox" data-check="${esc(key)}" ${check ? 'checked' : ''}>
        <span class="grow"><strong>${name}</strong>${note}
          ${check ? `<small class="time">${when(typeof check === 'object' ? check.at : check)}${check.by ? ' · ' + esc(check.by) : ''} 완료</small>` : ''}</span>
        <span class="amount">${amount}</span></label>${controls}</div>`;
    }
    let body;
    if (pick) {
      body = `<section class="card"><h3 class="inset">카테고리별 행거 · 총 ${racks}개</h3>` +
        [...groups].map(([name, g]) => row('cat-' + name, dot(colors().get(name)) + esc(name),
          `${g.high + g.low}개 <small>(높은 ${g.high} · 낮은 ${g.low})</small>`)).join('') +
        (racks ? '' : '<p class="empty">배치도에 행거를 추가해 주세요.</p>') + '</section>' +
        (counts.etc_table ? `<p class="card inset">${icon('info')} ETC 잡화 있음 (테이블 ${counts.etc_table}개 · 자유 준비)</p>` : '');
    } else {
      body = `<section class="card"><h3 class="inset">배치도 집기 <small>전체 층 자동 합산</small></h3>
        ${Object.keys(fixtures).filter(k => counts[k]).map(k => row(k, fixtures[k][0], counts[k] + '개')).join('') ||
          '<p class="empty">배치된 집기가 없습니다.</p>'}</section>
        <section class="card"><div class="row between inset"><h3>비도면 준비물</h3>
        ${manager ? button('supply', '항목 직접 추가', 'plus') : ''}</div>
        ${session.supplies.map(s => row(s.id, esc(s.name), esc(s.qty) + '개',
          (s.id === 'base2' ? `<small class="badge">카테고리 ${groups.size}종 / 행거 ${racks}개</small>` : '') +
          (s.memo ? `<small class="note">${esc(s.memo)}</small>` : ''),
          manager ? `<div class="row">${button('supply', '수정', '', 'plain', s.id)}${button('remove-supply', '삭제', '', 'plain danger', s.id)}</div>` : '')).join('')}</section>`;
    }
    const percent = total ? Math.round(done * 100 / total) : 0;
    $('#content').innerHTML = `<section class="card inset"><div class="row between"><h3>${pick ? '피킹' : '상차'} 진행률</h3>
      <strong>${done} / ${total} · ${percent}%</strong></div><progress value="${percent}" max="100"></progress></section>${body}`;
  }

  function gallery() {
    function album(kind, name) {
      const survey = kind === 'survey';
      return `<section class="card inset"><div class="row between"><h3>${name} <small>${photos(kind).length}장</small></h3>
        ${manager || !survey ? `<label class="upload">${icon('camera-plus')} 사진 업로드
          <input type="file" accept="image/*" multiple data-album="${kind}"></label>` : ''}</div>
        <div class="gallery">${photos(kind).map(key => `<div>
          <button class="photo" data-action="zoom-photo" data-value="${esc(key)}"><img data-photo="${esc(key)}" alt="${name} 확대"></button>
          ${manager ? button('delete-photo', '삭제', 'trash', 'plain danger', kind + '/' + key) : ''}</div>`).join('') ||
          '<p class="muted">등록된 사진이 없습니다.</p>'}</div></section>`;
    }
    $('#content').innerHTML = `<section class="card inset">
      <div class="row between"><h3>${esc(venue.name)} · 장소 고정 메모</h3>
      ${manager ? button('venue', '수정', 'pencil-simple', 'plain', venue.id) : ''}</div>
      <p class="muted">${icon('map-pin')} ${esc(venue.address)}</p>
      <p class="note">${esc(venue.memo || '등록된 메모가 없습니다.')}</p></section>
      ${album('survey', '현장 답사 사진')}${album('teardown', '철수 완료 사진')}`;
    root.querySelectorAll('[data-photo]').forEach(async img => {
      try {
        img.src = await popupStore.getSignedUrl(img.dataset.photo);
      } catch (error) { fail(error); }
    });
  }

  function render() {
    editor?.destroy();
    editor = null;
    root.className = editing ? 'workspace' : 'miu-app-body';
    const back = $('.miu-header-back');
    back.href = session ? '#' : '/miu-hub/';
    back.setAttribute('aria-label', session ? '팝업 목록' : '허브로');
    $('.miu-header-eyebrow').textContent = session ? '팝업 셋업 › ' + venue.name : '물류 › 팝업 관리';
    $('.miu-header-h1').textContent = session ? session.name : '팝업 셋업';
    if (!session) return archive();
    root.innerHTML = (editing ? '' : `<div class="page-head row between">
      <div><div class="row"><h2>${esc(venue.name)}</h2>${status(session)}</div>
      <p class="muted">${period(session)}${session.notified ? ' · 세팅 완료 ' + when(session.notified) : ''}</p></div>
      ${manager ? `<div class="row actions">${button('settings', '회차 수정', 'pencil-simple', 'plain')}
        ${button('delete-session', '회차 삭제', 'trash', 'plain danger')}
        ${button('clone', '이 회차 복제', 'copy')}
        ${button('slack', '세팅 완료 · 슬랙 문구 복사', 'paper-plane-tilt', 'primary')}</div>` : ''}</div>
      <nav class="tabs">${Object.entries(tabs).map(([k, name]) =>
        button('tab', name, '', tab === k ? 'active' : '', k)).join('')}</nav>`) +
      `<div id="content" class="${tab === 'plan' ? '' : 'narrow'}"></div>`;
    if (tab === 'plan') plan();
    else if (tab === 'photos') gallery();
    else checklists();
  }
  function route() {
    const key = location.hash.slice(1);
    venue = data.venues.find(v => v.sessions.some(s => s.id === key));
    session = venue?.sessions.find(s => s.id === key);
    floorIndex = 0;
    tab = 'plan';
    editing = false;
    if (dialog.open) dialog.close();
    render();
    scrollTo(0, 0);
  }

  async function patchSession(target, patch) {
    await popupStore.updateSession(target.id, patch);
    Object.assign(target, patch);
  }
  async function editSession(action, value) {
    const copying = action === 'clone', updating = action === 'settings';
    const owner = data.venues.find(v => v.id === value) || venue;
    const source = copying ? session : owner.sessions[0];
    const result = await modal(updating ? '회차 수정' : copying ? '이 회차 복제' : '새 회차 만들기',
      `<p class="muted">${esc(owner.name)}</p>` +
      field('name', '회차명', updating ? session.name : copying ? session.name + ' 복사본' : '') +
      `<div class="pair">${field('start', '시작일', session?.start, 'required type="date"')}
      ${field('end', '종료일', session?.end, 'required type="date"')}</div>` +
      (updating ? `<label>상태<select name="status">${['준비중', '세팅완료', '철수완료'].map(s =>
        `<option ${s === session.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>` :
        source ? `<p class="muted">‘${esc(source.name)}’의 층별 도면과 축척을 가져옵니다. 체크 기록과 철수 사진은 비웁니다.</p>
        <label class="row"><input type="checkbox" name="copy" ${copying ? 'checked' : ''}>지난 회차의 집기 배치·준비물도 함께 복사</label>` : ''),
      updating ? '저장' : '새 회차 만들기', v => v.end < v.start && '종료일을 시작일 이후로 지정해 주세요.');
    if (!result) return;
    let fresh;
    if (updating) {
      await patchSession(session, result);
    } else {
      const { copy, ...fields } = result;
      const draft = { ...Popup.session(), ...fields, venue_id: owner.id };
      if (source) {
        draft.floors = structuredClone(source.floors);
        if (copy) draft.supplies = structuredClone(source.supplies);
        else for (const floor of draft.floors) floor.items = [];
      }
      fresh = await popupStore.createSession(draft);
      owner.sessions.push(fresh);
    }
    owner.sessions.sort((a, b) => b.start.localeCompare(a.start) || b.created_at.localeCompare(a.created_at));
    if (fresh) location.hash = fresh.id;
    else render();
  }

  async function slack() {
    const target = session;
    const { racks, groups, counts } = tally();
    const message = `[팝업 셋업] ${venue.name} 셋업 세팅이 올라왔습니다.
기간: ${period(target)}
구성: 행거 ${racks}개 (카테고리 ${groups.size}종) · 준비물 ${Object.keys(counts).length + target.supplies.length}항목
확인: ${location.href}`;
    const answer = modal('슬랙 문구 미리보기', `<textarea readonly rows="7" aria-label="슬랙 문구">${esc(message)}</textarea>
      <button type="button" id="copy">${icon('copy')} 문구만 복사</button>`, '세팅 완료 &amp; 문구 복사');
    async function copyText() {
      try {
        await navigator.clipboard.writeText(message);
        return true;
      } catch {
        return false;
      }
    }
    $('#copy').onclick = async event => {
      const b = event.currentTarget;
      const copied = await copyText();
      b.textContent = copied ? '복사 완료' : '선택한 문구를 직접 복사해 주세요';
      if (!copied) dialog.querySelector('textarea').select();
    };
    // Start copying during the submit gesture, before the database round trip.
    let copying;
    dialog.querySelector('form').addEventListener('submit', () => { copying = copyText(); });
    if (!await answer) return;
    await patchSession(target, { status: '세팅완료', notified: new Date().toISOString() });
    render();
    if (await copying) miuToast('세팅 완료 · 슬랙 문구를 복사했습니다.', 'ok');
    else if (session === target) {
      modal('세팅 완료 · 문구를 직접 복사해 주세요', `<textarea readonly rows="7">${esc(message)}</textarea>`, '닫기');
      dialog.querySelector('textarea').select();
    }
  }

  async function act(action, value) {
    if (action === 'tab') {
      tab = value;
      return render();
    }
    if (action === 'floor') {
      floorIndex = Number(value);
      return render();
    }
    if (action === 'png') return editor.download();
    if (action === 'zoom-photo') {
      const img = new Image();
      img.src = await popupStore.getSignedUrl(value);
      img.alt = '사진 확대';
      dialog.className = 'lightbox';
      dialog.innerHTML = '<button aria-label="닫기" id="modal-title">닫기</button>';
      dialog.prepend(img);
      dialog.querySelector('button').onclick = () => dialog.close();
      dialog.showModal();
      return;
    }
    if (!manager) return;
    const target = session;
    if (action === 'slack') return slack();
    if (['new', 'clone', 'settings'].includes(action)) return editSession(action, value);
    if (action === 'venue') {
      const v = data.venues.find(v => v.id === value);
      const result = await modal(v ? '지점 수정' : '지점 추가',
        field('name', '지점명', v?.name) + field('address', '주소 / 위치', v?.address, 'maxlength="200"') +
        memo(v?.memo).replace('메모', '공간 고정 메모 · 콘센트, 하역 동선, 층 정보'));
      if (!result) return;
      if (v) {
        await popupStore.updateVenue(v.id, result);
        Object.assign(v, result);
      } else {
        const created = await popupStore.createVenue(result);
        data.venues.unshift({ ...created, sessions: [] });
      }
    } else if (action === 'delete-venue') {
      const v = data.venues.find(v => v.id === value);
      if (!await miuConfirm({ title: '지점 삭제', danger: true, confirmText: '삭제',
        message: `‘${v.name}’ 지점과 소속 회차 전체(${v.sessions.length}개)를 삭제할까요? 삭제 후에는 복구할 수 없습니다.` })) return;
      await popupStore.deleteVenue(v.id);
      data.venues = data.venues.filter(item => item !== v);
    } else if (action === 'delete-session') {
      const owner = venue;
      if (!await miuConfirm({ title: '회차 삭제', danger: true, confirmText: '삭제',
        message: `‘${target.name}’ 회차와 배치도, 체크 기록을 삭제할까요? 삭제 후에는 복구할 수 없습니다.` })) return;
      await popupStore.deleteSession(target.id);
      owner.sessions = owner.sessions.filter(s => s !== target);
      location.hash = '';
      return;
    } else if (action === 'edit' || action === 'done') {
      if (action === 'done') await floorWrites.get(target)?.catch(() => saveFloors(target));
      editing = action === 'edit' && canEdit();
      scrollTo(0, 0);
    } else if (['add-floor', 'rename', 'remove-floor'].includes(action)) {
      const floors = target.floors.slice();
      let index = floorIndex;
      if (action === 'remove-floor') {
        if (floors.length < 2 || !await miuConfirm({ message: current().name + ' 배치도를 삭제할까요?', danger: true })) return;
        floors.splice(index, 1);
        index = Math.max(0, index - 1);
      } else {
        const adding = action === 'add-floor';
        const result = await modal(adding ? '층 추가' : '층 이름 변경',
          field('name', '층 이름', adding ? floors.length + 1 + 'F' : current().name, 'required maxlength="16"'),
          '저장', v => floors.some((f, i) => (adding || i !== index) && f.name === v.name) && '이미 있는 층입니다.');
        if (!result) return;
        if (adding) index = floors.push(Popup.floor(result.name)) - 1;
        else floors[index] = { ...floors[index], name: result.name };
      }
      await floorWrites.get(target)?.catch(() => {});
      await patchSession(target, { floors });
      if (session === target) floorIndex = index;
    } else if (action === 'supply') {
      const item = target.supplies.find(s => s.id === value);
      const result = await modal(item ? '준비물 수정' : '항목 직접 추가',
        field('name', '준비물 이름', item?.name) +
        field('qty', '수량', item?.qty ?? 1, 'required type="number" min="0" step="1"') + memo(item?.memo));
      if (!result) return;
      result.qty = Number(result.qty);
      const supplies = item ? target.supplies.map(s => s === item ? { ...s, ...result } : s)
        : [...target.supplies, { ...result, id: id() }];
      await patchSession(target, { supplies });
    } else if (action === 'remove-supply') {
      if (!await miuConfirm({ message: '준비물 항목을 삭제할까요?', danger: true })) return;
      await patchSession(target, { supplies: target.supplies.filter(s => s.id !== value) });
      if (target.loading[value]) {
        render();
        target.loading = await popupStore.setCheck(target.id, 'loading', value, false);
      }
    } else if (action === 'delete-photo') {
      const survey = value.startsWith('survey/');
      const owner = survey ? venue : target;
      const path = value.slice(value.indexOf('/') + 1);
      if (!await miuConfirm({ message: '이 사진을 삭제할까요?', danger: true })) return;
      const next = owner.photos.filter(p => p !== path);
      const update = survey ? popupStore.updateVenue : popupStore.updateSession;
      await update(owner.id, { photos: next }, owner.photos);
      owner.photos = next;
      render();
      return popupStore.deleteFile(path);
    }
    render();
  }

  root.onclick = async event => {
    const b = event.target.closest('[data-action]');
    if (!b || !root.contains(b) || b.closest('#drawing')) return;
    root.inert = true;
    try { await act(b.dataset.action, b.dataset.value); }
    catch (error) { fail(error); }
    finally { root.inert = false; }
  };
  root.onchange = async event => {
    const input = event.target;
    const { check, album } = input.dataset;
    const target = session, owner = venue;
    if (check) {
      const kind = tab === 'pick' ? 'picking' : 'loading';
      const list = $('#content');
      list.inert = true;
      try {
        target[kind] = await popupStore.setCheck(target.id, kind, check, input.checked);
      } catch (error) { fail(error); }
      finally {
        list.inert = false;
        if (list.isConnected) {
          checklists();
          [...list.querySelectorAll('[data-check]')].find(b => b.dataset.check === check)?.focus({ preventScroll: true });
        }
      }
    } else if (album && (manager || album === 'teardown')) {
      const files = [...input.files];
      input.disabled = true;
      try {
        for (const file of files) {
          if (album === 'survey') {
            const path = await popupStore.uploadPhoto('survey', file);
            const next = [...owner.photos, path];
            await popupStore.updateVenue(owner.id, { photos: next }, owner.photos);
            owner.photos = next;
          } else {
            target.photos = await popupStore.addTeardownPhoto(target.id, file);
          }
        }
      } catch (error) { fail(error); }
      finally { if (session === target && tab === 'photos') gallery(); }
    }
  };

  async function init() {
    try {
      await popupStore.waitProfile();
      [data, manager] = await Promise.all([popupStore.load(), popupStore.canManage()]);
      route();
      window.addEventListener('hashchange', route);
      desktop.onchange = () => {
        editing = editing && canEdit();
        render();
      };
    } catch (error) {
      console.error(error);
      root.innerHTML = `<div class="miu-fail"><p class="miu-alert" role="alert">팝업 정보를 불러오지 못했습니다.</p>
        <button type="button" class="primary">다시 시도</button></div>`;
      root.querySelector('button').onclick = () => location.reload();
    }
  }
  init();
})();
