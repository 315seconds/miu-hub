(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const { esc, num, won, dateFull, status } = miuFmt;
  const colors = new Map(Object.entries({ 성수: '#1e3a8a', 건대: '#0f766e', 홍대입구: '#b45309', 공동물류: '#475569' }));
  const palette = ['#6b21a8','#075985','#9d174d','#3f6212','#3730a3','#115e59'];
  const red = '#b03a2e';
  const modes = ['음성','비프음','무음'];
  let mode = localStorage.getItem('move-sort-sound') || modes[0];
  let audio, current, locations, admin, loginName;
  const key = id => `move-sort:${MIU_USER.id}:${id}`;
  const normalize = value => String(value ?? '').trim().toUpperCase();
  const fail = error => miuToast(error.message || '연결을 확인하세요.', 'error');
  const active = () => current?.plan.status === 'active';

  async function read(request) {
    const { data, error } = await request;
    if (error) throw error;
    return data;
  }

  async function pages(query) {
    const rows = [];
    for (;;) {
      const batch = await read(query().range(rows.length, rows.length + 999));
      rows.push(...batch);
      if (batch.length < 1000) return rows;
    }
  }

  function focusInput() {
    if (document.activeElement === $('manual')) return;
    if (active() && !$('scanner').hidden && !$('modal').open && !document.querySelector('.miu-overlay')) {
      $('barcode').focus({ preventScroll: true });
    }
  }

  function modal(title, html, label, action) {
    $('heading').textContent = title;
    $('fields').innerHTML = html;
    $('error').textContent = '';
    $('accept').hidden = !label;
    $('accept').textContent = label;
    $('action').onsubmit = async event => {
      event.preventDefault();
      if ($('accept').disabled) return;
      $('accept').disabled = $('close').disabled = true;
      try {
        if (await action(new FormData($('action')), event.submitter) !== false) $('modal').close();
      } catch (e) {
        $('error').textContent = e.message;
      } finally {
        $('accept').disabled = $('close').disabled = false;
      }
    };
    $('modal').showModal();
  }
  $('close').onclick = () => $('modal').close();
  $('modal').oncancel = e => { if ($('accept').disabled) e.preventDefault(); };
  $('modal').onclose = focusInput;

  function createPlan() {
    const options = locations.map(name => `<option>${esc(name)}</option>`).join('');
    modal('새 분류표 올리기', `
      <label>분류표 이름<input name="title" required placeholder="예) 매장 철수"></label>
      <label>출발지<select name="from" required><option value="">선택</option>${options}</select></label>
      <label>기본 목적지<select name="dest" required><option value="">선택</option>${options}</select></label>
      <p class="sub">표에 없는 재고는 기본 목적지로 분류합니다.</p>
      <label>엑셀 · CSV<input name="file" type="file" required accept=".xlsx,.xls,.csv"></label>
      <p class="sub">첫 시트의 첫 행에 바코드(barcode), 목적지(target_location), 사유(reason, 선택)를 적어 주세요. 중복은 첫 행을 사용합니다.</p>`,
    '분류표 등록', async form => {
      const from = form.get('from'), dest = form.get('dest');
      if (from === dest) throw Error('출발지와 기본 목적지가 같습니다.');
      const book = XLSX.read(await form.get('file').arrayBuffer(), { type: 'array', codepage: 65001, raw: true });
      const [header, ...rows] = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, raw: false });
      const column = (...names) => header?.findIndex(h => names.includes(String(h).trim().toLowerCase())) ?? -1;
      const code = column('barcode','바코드'), target = column('target_location','목적지','도착지'), reason = column('reason','사유');
      if (code < 0 || target < 0) throw Error('바코드와 목적지 열이 필요합니다.');
      const targets = new Map();
      rows.forEach((row, i) => {
        if (!row.some(cell => String(cell).trim())) return;
        const barcode = normalize(row[code]), location = String(row[target] ?? '').trim();
        if (targets.has(barcode)) return;
        if (!barcode || !locations.includes(location) || location === from) throw Error(`${i+2}행 바코드와 목적지를 확인하세요.`);
        targets.set(barcode, { barcode, target_location: location, reason: row[reason] || null });
      });
      if (!targets.size) throw Error('등록할 항목이 없습니다.');
      const values = [...targets.values()];
      await read(sb.rpc('move_sort_create_plan', {
        p_title: form.get('title'), p_from_location: from, p_default_destination: dest,
        p_destinations: [...new Set([dest, ...values.map(t => t.target_location)])], p_targets: values
      }));
      await home();
    });
  }

  async function home() {
    if (current?.channel) sb.removeChannel(current.channel);
    current = null;
    $('back').href = './';
    $('scanner').hidden = $('sound').hidden = $('submit').parentElement.hidden = true;
    $('plans').hidden = false;
    $('plans').textContent = '분류표 불러오는 중…';
    try {
      loginName = (await miuLoginName()).trim();
      admin = window.MIU_PROFILE?.role === 'admin';
      const [plans, places] = await Promise.all([
        pages(() => sb.from('move_sort_plans').select('*').order('created_at', { ascending: false }).order('id')),
        read(sb.from('locations').select('name').eq('is_active', true).order('name'))
      ]);
      locations = places.map(l => l.name);
      let i = 0;
      for (const name of locations) if (!colors.has(name)) colors.set(name, palette[i++ % palette.length]);
      const cards = running => plans.filter(p => (p.status === 'active') === running).map(p => {
        const pending = JSON.parse(localStorage.getItem(key(p.id)) || '[]').length;
        return `<button class="card row" data-plan="${p.id}">
          <span class="grow">${esc(p.title)}<br><small>${esc(p.from_location)} → 기본 ${esc(p.default_destination)} · ${dateFull(p.created_at)}</small>
          ${pending ? `<br><small class="error">미전송 ${num(pending)}건</small>` : ''}</span>
          ${running ? '<i class="ph-bold ph-caret-right"></i>' : status(p.status).label}</button>`;
      }).join('') || '<p class="card sub">분류표가 없습니다.</p>';
      $('plans').innerHTML = `${admin ? '<button id="create" class="miu-btn miu-btn-primary">+ 새 분류표 올리기 (엑셀 · CSV)</button>' : ''}
        <h2>진행 중인 분류표</h2>${cards(true)}<h2>지난 분류표</h2>${cards(false)}`;
      if (admin) $('create').onclick = createPlan;
      $('plans').querySelectorAll('[data-plan]').forEach(button => {
        button.onclick = () => openPlan(plans.find(p => p.id === button.dataset.plan));
      });
    } catch (e) {
      $('plans').innerHTML = '<button id="reload">분류표 다시 불러오기</button>';
      $('reload').onclick = home;
      fail(e);
    }
  }

  const scans = id => pages(() => sb.from('move_sort_scans').select('*').eq('plan_id', id).order('barcode'));
  const byCode = rows => new Map(rows.map(r => [r.barcode, r]));

  async function openPlan(plan) {
    const s = current = {
      plan, queue: new Set(JSON.parse(localStorage.getItem(key(plan.id)) || '[]')),
      currentHangerCodes: JSON.parse(localStorage.getItem(key(plan.id) + ':hanger') || '[]'),
      mine: true, sending: new Map(), limit: 30, filter: null, revision: 0
    };
    $('plans').textContent = '분류표와 장부 재고 불러오는 중…';
    $('back').href = '#';
    try {
      const [targets, inventory, rows] = await Promise.all([
        pages(() => sb.from('move_sort_targets').select('barcode,target_location,reason').eq('plan_id', plan.id).order('barcode')),
        pages(() => sb.from('inventory_items').select('barcode,product_name,category,price,location')
          .eq('location', plan.from_location).eq('status','in_stock').order('barcode')),
        scans(plan.id)
      ]);
      if (current !== s) return;
      s.targets = byCode(targets);
      s.inventory = byCode(inventory);
      s.rows = byCode(rows);
      const destinations = Array.isArray(plan.destinations) ? plan.destinations.filter(d => typeof d === 'string') : [];
      s.destinations = [...new Set([plan.default_destination, ...destinations, ...targets.map(t => t.target_location)])];
      $('scanner').hidden = false;
      $('plans').hidden = true;
      $('title').textContent = plan.title;
      $('barcode').value = $('manual').value = '';
      signal();
      render();
      if (!active()) return;
      focusInput();
      s.channel = sb.channel(`sort-${plan.id}`);
      for (const event of ['INSERT','UPDATE']) {
        s.channel.on('postgres_changes', { event, schema:'public', table:'move_sort_scans', filter:`plan_id=eq.${plan.id}` },
          payload => {
            put(s, payload.new);
            if (payload.new.submitted_session_id) {
              clearTimeout(s.afterSubmit);
              s.afterSubmit = setTimeout(() => {
                if (s === current) refresh(s).catch(fail);
              }, 350);
            }
          });
      }
      // DELETE 이벤트에는 기본 키만 있어 현재 분류표의 id로 거른다.
      s.channel.on('postgres_changes', { event:'DELETE', schema:'public', table:'move_sort_scans' }, payload => {
        const row = [...s.rows.values()].find(r => r.id === payload.old.id);
        if (row) remove(s, row);
      }).subscribe(state => {
        if (state === 'SUBSCRIBED') refresh(s).catch(fail);
      });
      retry();
    } catch (e) {
      if (current === s) { fail(e); home(); }
    }
  }

  async function refresh(s) {
    const revision = s.revision;
    const [rows, plan] = await Promise.all([scans(s.plan.id),
      read(sb.from('move_sort_plans').select('status').eq('id',s.plan.id).single())]);
    if (s !== current) return;
    if (revision !== s.revision) return refresh(s);
    s.rows = byCode(rows);
    s.plan.status = plan.status;
    render();
  }

  function put(s, row) {
    s.rows.set(row.barcode, row);
    s.revision++;
    scheduleRender(s);
  }

  function scheduleRender(s) {
    if (s === current && !s.frame) {
      s.frame = requestAnimationFrame(() => {
        s.frame = null;
        if (s === current) render();
      });
    }
  }

  function remove(s, row) {
    if (s.rows.get(row.barcode)?.id === row.id) s.rows.delete(row.barcode);
    s.revision++;
    if (s === current) render();
  }

  function soundLabel() {
    $('sound').innerHTML = `<i class="ph-bold ph-${mode === '무음' ? 'speaker-slash' : mode === '음성' ? 'microphone' : 'speaker-high'}"></i> ${mode}`;
  }
  $('sound').onclick = () => {
    mode = modes[(modes.indexOf(mode)+1) % modes.length];
    localStorage.setItem('move-sort-sound', mode);
    window.speechSynthesis?.cancel();
    soundLabel();
    focusInput();
  };

  function feedback(label, warning = false) {
    navigator.vibrate?.(warning ? [100,60,100] : 40);
    if (mode === '무음') return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) {
      audio ||= new Context();
      audio.resume();
      const tone = audio.createOscillator(), volume = audio.createGain();
      tone.frequency.value = warning ? 220 : 950;
      volume.gain.value = .12;
      tone.connect(volume).connect(audio.destination);
      tone.start();
      tone.stop(audio.currentTime + (warning ? .25 : .09));
    }
    if (mode === '음성' && window.speechSynthesis && window.SpeechSynthesisUtterance) {
      speechSynthesis.cancel();
      const voice = new SpeechSynthesisUtterance(label);
      voice.lang = 'ko-KR';
      speechSynthesis.speak(voice);
    }
  }

  function preview(s, barcode) {
    const item = s.inventory.get(barcode);
    return { ...item, barcode, current_location: item?.location,
      target_location: item ? s.targets.get(barcode)?.target_location || s.plan.default_destination : null };
  }

  function persist(s) {
    localStorage.setItem(key(s.plan.id), JSON.stringify([...s.queue]));
  }

  function send(s, barcode) {
    if (s.deleting || !s.queue.has(barcode) || !navigator.onLine) return;
    if (!s.sending.has(barcode)) {
      s.sending.set(barcode, upload(s, barcode).finally(() => s.sending.delete(barcode)));
    }
    return s.sending.get(barcode);
  }

  async function upload(s, barcode) {
    let response;
    try {
      response = await sb.rpc('move_sort_scan', { p_plan_id: s.plan.id, p_barcode: barcode });
    } catch (error) {
      response = { error };
    }
    const { data, error, status: http } = response;
    if (error) {
      if (http === 400 && error.code === 'P0001') {
        s.queue.delete(barcode);
        persist(s);
        if (s === current) {
          if (s.last === barcode) {
            s.problem = error.message;
            signal();
          } else fail(error);
          render();
          feedback('저장 실패', true);
          refresh(s).catch(fail);
        }
        return;
      }
      if (s === current) miuToast('전송 실패 · 미전송 목록에서 재전송하세요.', 'warn');
      return;
    }
    s.queue.delete(barcode);
    persist(s);
    const row = data.scan || data.existing;
    put(s, row);
    const duplicate = data.status === 'duplicate';
    if (s === current && s.last === barcode) {
      s.duplicate ||= duplicate;
      signal();
      if (duplicate || row.is_exception || preview(s,barcode).target_location !== row.target_location) {
        feedback(duplicate ? '중복' : row.exception_reason || row.target_location, duplicate || row.is_exception);
      }
    } else if (duplicate || row.is_exception) {
      miuToast(`${barcode} · ${duplicate ? '중복' : row.exception_reason}`, 'warn');
      if (s === current) feedback(duplicate ? '중복' : row.exception_reason, true);
    }
  }

  async function retry() {
    const s = current;
    if (!active() || !s.rows) return;
    for (const code of [...s.queue]) {
      if (s !== current || !navigator.onLine) break;
      await send(s, code);
    }
    focusInput();
  }
  $('retry').onclick = retry;
  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && current?.rows) refresh(current).catch(fail);
  });

  function normalizeBarcode(input) {
    const JAMO_TO_ENG = {
      'ㄱ':'r','ㄲ':'R','ㄴ':'s','ㄷ':'e','ㄸ':'E','ㄹ':'f','ㅁ':'a','ㅂ':'q','ㅃ':'Q',
      'ㅅ':'t','ㅆ':'T','ㅇ':'','ㅈ':'w','ㅉ':'W','ㅊ':'c','ㅋ':'z','ㅌ':'x','ㅍ':'v','ㅎ':'g',
      'ㅏ':'k','ㅐ':'o','ㅑ':'i','ㅒ':'O','ㅓ':'j','ㅔ':'p','ㅕ':'u','ㅖ':'P',
      'ㅗ':'h','ㅘ':'hk','ㅙ':'ho','ㅚ':'hl','ㅛ':'y',
      'ㅜ':'n','ㅝ':'nj','ㅞ':'np','ㅟ':'nl','ㅠ':'b',
      'ㅡ':'m','ㅢ':'ml','ㅣ':'l',
      'ㄳ':'rt','ㄵ':'sw','ㄶ':'sg','ㄺ':'fr','ㄻ':'fa','ㄼ':'fq',
      'ㄽ':'ft','ㄾ':'fx','ㄿ':'fv','ㅀ':'fg','ㅄ':'qt'
    };
    const INITIALS = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
    const VOWELS   = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
    const FINALS   = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

    let result = '';
    for (const ch of input) {
      const code = ch.charCodeAt(0);
      if (code >= 0xAC00 && code <= 0xD7A3) {
        // 완성형 한글 음절 분해
        const offset = code - 0xAC00;
        const iIdx = Math.floor(offset / (21 * 28));
        const vIdx = Math.floor((offset % (21 * 28)) / 28);
        const fIdx = offset % 28;
        result += JAMO_TO_ENG[INITIALS[iIdx]] ?? '';   // ㅇ 초성 = 빈 문자열(무음)
        result += JAMO_TO_ENG[VOWELS[vIdx]]  ?? '';
        if (fIdx > 0) result += JAMO_TO_ENG[FINALS[fIdx]] ?? '';
      } else if (code >= 0x3130 && code <= 0x318F) {
        // 독립 자모
        result += JAMO_TO_ENG[ch] ?? ch;
      } else {
        result += ch;
      }
    }
    return result.toUpperCase().trim();
  }

  function scan(input) {
    const s = current, code = normalizeBarcode(input.value);
    input.value = '';
    if (!code || !active()) return;
    s.last = code;
    s.problem = '';
    s.duplicate = s.rows.has(code) || s.queue.has(code);
    if (!s.duplicate) {
      s.queue.add(code);
      persist(s);
      setHanger(s, [...s.currentHangerCodes, code]);
      send(s, code);
    }
    signal();
    const target = preview(s,code).target_location;
    if (s.duplicate) feedback('중복',true);
    else if (target) feedback(target);
    scheduleRender(s);
    if (input === $('manual')) input.blur();
    focusInput();
  }
  $('scanForm').onsubmit = event => { event.preventDefault(); scan($('barcode')); };
  $('manualForm').onsubmit = event => { event.preventDefault(); scan($('manual')); };
  document.addEventListener('click', e => {
    if (!e.target.closest('a,button,input,select,textarea,dialog,.miu-overlay')) focusInput();
  });

  const color = name => colors.get(name) || '#475569';
  const meta = r => [r.product_name,r.category,r.price !== '' && r.price != null ? won(r.price) : ''].filter(Boolean).join(' · ');
  const locationNote = r => !r.is_exception && r.current_location && r.current_location !== current.plan.from_location
    ? `<span class="tag note">장부 위치: ${esc(r.current_location)}</span>` : '';

  function actions(row, undo = false) {
    if (row.submitted_session_id) return '<span>제출 완료</span>';
    if (!active() || !row.id) return '';
    return `<button data-delete="${row.id}"><i class="ph-bold ph-arrow-counter-clockwise"></i> ${undo ? '실행 취소' : '삭제'}</button>
      ${row.is_exception ? '' : `<button data-change="${row.id}">목적지 변경</button>`}`;
  }

  function signal() {
    const s = current, code = s.last, box = $('signal');
    const row = s.rows.get(code) || (s.queue.has(code) && preview(s,code));
    s.signalRow = row;
    box.style.background = 'var(--miu-primary)';
    if (s.problem) {
      box.style.background = red;
      box.innerHTML = `<strong>저장 실패</strong>${esc(code)}<p>${esc(s.problem)}</p>`;
    } else if (!row) {
      box.innerHTML = active() ? '<i class="ph-bold ph-barcode"></i><h2>바코드를 스캔하세요</h2>' : `<h2>분류 ${status(s.plan.status).label}</h2>`;
    } else {
      const label = s.duplicate ? '중복 스캔' : row.exception_reason || row.target_location || '확인 중';
      box.style.background = s.duplicate || row.is_exception ? red : color(row.target_location);
      box.innerHTML = `<strong>${esc(label)}</strong>${esc(code)} ${locationNote(row)}
        <p>${esc(meta(row))}</p>
        ${s.duplicate ? `<p>${esc(row.target_location || row.exception_reason)} · ${esc(row.scanned_by || '전송 대기')}</p>` : ''}
        <p>${esc(s.targets.get(code)?.reason)}</p>
        ${row.id ? (s.duplicate ? '' : actions(row,true)) : '<p>미전송 · 서버 확인 전</p>'}`;
    }
  }

  function summary(s) {
    const groups = new Map();
    let total = 0, exceptions = 0, matched = 0;
    for (const r of s.rows.values()) {
      if (r.is_exception) { exceptions++; continue; }
      if (s.inventory.has(r.barcode)) matched++;
      if (r.submitted_session_id || !r.target_location || r.target_location === s.plan.from_location) continue;
      groups.set(r.target_location, (groups.get(r.target_location) || 0)+1);
      total++;
    }
    return { groups, total, exceptions, matched };
  }

  function render() {
    const { plan } = current;
    $('route').textContent = `${plan.from_location} → 기본 ${plan.default_destination}`;
    $('entry').hidden = $('sound').hidden = $('submit').parentElement.hidden = !active();
    $('cancel').hidden = !admin || !active();
    $('finishHanger').hidden = $('deleteHanger').hidden = !active();
    // 실시간 목록 갱신은 내 마지막 스캔과 같은 행에만 반영한다.
    const last = current.signalRow;
    const row = current.rows.get(current.last);
    if (last?.id && !current.duplicate && (!row || row.id === last.id && row !== last)) {
      if (!row) current.last = null;
      signal();
    } else if (!current.last) signal();
    renderList();
  }

  function setHanger(s, codes) {
    s.currentHangerCodes = codes;
    localStorage.setItem(key(s.plan.id) + ':hanger', JSON.stringify(codes));
  }

  function hangerRows(s) {
    const rows = [];
    const codes = s.currentHangerCodes.filter(code => {
      const row = s.rows.get(code);
      if (row) {
        if (row.scanned_by !== loginName || row.is_exception || row.submitted_session_id) return false;
        rows.push(row);
      } else if (s.queue.has(code)) {
        // 미전송 건은 임시로 포함하고 서버가 예외로 판정하면 제외한다.
        rows.push(preview(s,code));
      } else return false;
      return true;
    });
    if (codes.length !== s.currentHangerCodes.length) setHanger(s,codes);
    return rows;
  }

  function completeHanger() {
    const s = current, rows = hangerRows(s);
    focusInput();
    if (!rows.length) return miuToast('아직 찍은 물건이 없어요', 'warn');
    const groups = new Map();
    for (const row of rows) {
      const dest = row.target_location || '확인 중';
      groups.set(dest, (groups.get(dest) || 0) + 1);
    }
    const detail = [...groups].map(([dest,n]) => `${dest} ${n}`).join(' · ');
    setHanger(s, []);
    renderList();
    miuToast(`행거 완료 ${rows.length}벌 (${detail})`, 'ok');
  }

  function deleteCurrentHanger() {
    const s = current, rows = hangerRows(s);
    if (!rows.length) {
      focusInput();
      return miuToast('현재 행거에 찍은 물건이 없어요', 'warn');
    }
    modal('현재 행거 삭제', `<p>지금 행거에 찍은 ${rows.length}벌을 모두 삭제할까요? 되돌릴 수 없어요.</p>`,
      '삭제', async () => {
        s.deleting = true;
        let deleted = 0;
        try {
          await Promise.all(rows.map(r => s.sending.get(r.barcode)));
          for (const { barcode, id } of rows) {
            const row = s.rows.get(barcode);
            if (row) {
              if ((id && row.id !== id) || row.scanned_by !== loginName || row.is_exception || row.submitted_session_id) continue;
              if (!await read(sb.rpc('move_sort_delete_scan', { p_scan_id: row.id }))) {
                await refresh(s);
                continue;
              }
              remove(s,row);
            } else if (!s.queue.has(barcode)) continue;
            s.queue.delete(barcode);
            persist(s);
            deleted++;
          }
        } catch (e) {
          miuToast(`행거 ${deleted}벌 삭제됨 · ${e.message || '연결을 확인하세요.'}`, 'error');
          return;
        } finally {
          s.deleting = false;
          if (rows.some(r => r.barcode === s.last) && !s.rows.has(s.last) && !s.queue.has(s.last)) {
            s.last = null;
            signal();
          }
          renderList();
        }
        miuToast(`행거 ${deleted}벌 삭제됨`, deleted === rows.length ? 'ok' : 'warn');
      });
  }
  $('finishHanger').onclick = completeHanger;
  $('deleteHanger').onclick = deleteCurrentHanger;

  function renderList() {
    const s = current, pending = s.queue.size;
    const { groups, total, exceptions, matched } = summary(s);
    $('progress').textContent = active() ? `장부 재고 ${num(s.inventory.size)}벌 중 ${num(matched)}벌 스캔` : `총 ${num(s.rows.size)}건 스캔`;
    $('retry').hidden = !pending || !active();
    $('sent').hidden = pending && active();
    $('sent').textContent = `미전송 ${num(pending)}건`;
    $('retry').textContent = `미전송 ${num(pending)}건 (재전송)`;
    const counts = new Map(s.destinations.map(name => [name,{ team:0, mine:0 }]));
    const rows = [...s.rows.values()];
    const members = new Set();
    let mine = 0, myExceptions = 0;
    for (const row of rows) {
      members.add(row.scanned_by);
      const own = row.scanned_by === loginName;
      if (row.is_exception) { if (own) myExceptions++; continue; }
      if (!counts.has(row.target_location)) counts.set(row.target_location,{ team:0, mine:0 });
      const count = counts.get(row.target_location);
      count.team++;
      if (own) { mine++; count.mine++; }
    }
    $('members').hidden = !members.size;
    $('members').textContent = [...members].sort().join(' · ');
    $('countTotal').textContent = num(rows.length - exceptions);
    $('countMine').textContent = num(mine);
    $('countHanger').textContent = num(hangerRows(s).length);
    $('mine').setAttribute('aria-pressed', s.mine);
    $('team').setAttribute('aria-pressed', !s.mine);
    const secondary = (own,team) => `<small>${s.mine ? '전체 ' + num(team) : '내 것 ' + num(own)}</small>`;
    $('counts').innerHTML = [...counts].map(([name,n]) =>
      `<button data-filter="${esc(name)}" aria-pressed="${s.filter === name}" style="--dest:${color(name)}">${esc(name)} <b>${num(s.mine ? n.mine : n.team)}벌</b>${secondary(n.mine,n.team)}</button>`
    ).join('') + `<button class="wide" data-filter="" aria-pressed="${s.filter === ''}" style="--dest:${red}">확인 필요 (${num(s.mine ? myExceptions : exceptions)}) <b>제출 제외</b>${secondary(myExceptions,exceptions)}</button>`;
    const list = [...s.queue].reverse().filter(code => !s.rows.has(code)).map(code => preview(s,code))
      .concat(rows.filter(r => !s.mine || r.scanned_by === loginName).sort((a,b) => b.scanned_at.localeCompare(a.scanned_at)))
      .filter(r => s.filter === null || (r.is_exception ? '' : r.target_location) === s.filter);
    $('listTitle').textContent = s.filter === null ? '최근 스캔' : s.filter || '확인 필요';
    const recent = list.slice(0,s.limit).map(r => `
      <article class="card">
        <div class="row"><b>${esc(r.barcode)}</b><span class="tag" style="background:${r.is_exception ? red : color(r.target_location)}">${esc(r.exception_reason || r.target_location || '확인 중')}</span></div>
        <p class="sub">${esc(meta(r))} ${locationNote(r)}</p>
        <div class="row"><small class="grow">${esc(r.scanned_by || '미전송')}</small>${actions(r)}</div>
      </article>`).join('') || '<p class="card sub">스캔 내역이 없습니다.</p>';
    if (s.recent !== recent) {
      $('recent').innerHTML = recent;
      s.recent = recent;
    }
    $('more').hidden = list.length <= s.limit;
    $('submit').textContent = `이동 세션 일괄 제출 (${num(total)}벌 · ${num(groups.size)}개 지점)`;
    $('submit').disabled = !total && !pending;
  }
  function filter(name) {
    current.filter = name;
    current.limit = 30;
    renderList();
    focusInput();
  }
  $('mine').onclick = () => { current.mine = true; filter(current.filter); };
  $('team').onclick = () => { current.mine = false; filter(current.filter); };
  $('counts').onclick = event => {
    const button = event.target.closest('[data-filter]');
    if (button) filter(current.filter === button.dataset.filter ? null : button.dataset.filter);
  };
  $('all').onclick = () => filter(null);
  $('more').onclick = () => { current.limit += 30; renderList(); focusInput(); };

  $('scanner').addEventListener('click', async event => {
    const button = event.target.closest('[data-delete],[data-change]');
    if (!button) return;
    const s = current;
    const row = [...s.rows.values()].find(r => r.id === (button.dataset.delete || button.dataset.change));
    if (!row) return;
    if (button.dataset.delete) {
      if (await miuConfirm({ title:'스캔 삭제', message:`${row.barcode} 스캔을 취소할까요?`, danger:true })) {
        try {
          const deleted = await read(sb.rpc('move_sort_delete_scan', { p_scan_id: row.id }));
          if (deleted) remove(s,row);
          else await refresh(s);
        } catch (e) { fail(e); }
      }
      focusInput();
    } else {
      modal('목적지 변경', `<p>${esc(row.barcode)} · 현재 ${esc(row.target_location)}</p><div class="grid">
        ${locations.filter(name => name !== s.plan.from_location).map(name =>
          `<button name="target" value="${esc(name)}" style="--dest:${color(name)}">${esc(name)}</button>`).join('')}</div>`,
      '', async (_, button) => {
        const changed = await read(sb.rpc('move_sort_update_target', { p_scan_id:row.id, p_target_location:button.value }));
        put(s,changed);
      });
    }
  });

  $('cancel').onclick = async () => {
    const s = current;
    if (s.queue.size) return miuToast('미전송 항목을 먼저 전송하세요.', 'warn');
    if (!await miuConfirm({ title:'분류표 취소', message:'모든 기기에서 스캔을 종료합니다. 이미 제출한 세션은 유지됩니다. 취소할까요?', danger:true })) return;
    try {
      await read(sb.rpc('move_sort_cancel_plan', { p_plan_id:s.plan.id }));
      home();
    } catch (e) { fail(e); }
  };

  const breakdown = (from, groups, exceptions) => [...groups].map(([dest,count]) =>
    `<div class="row"><span>${esc(from)} → ${esc(dest)}</span><b>${num(count)}벌</b></div>`
  ).join('') + `<p class="sub">확인 필요 ${num(exceptions)}건은 제출에서 제외됩니다.</p>`;

  $('submit').onclick = async () => {
    const s = current;
    if (s.queue.size) return miuToast(`미전송 ${num(s.queue.size)}건을 먼저 재전송하세요.`, 'warn');
    try {
      await refresh(s);
      if (s !== current || !active() || $('modal').open) return;
      const { groups, exceptions, total } = summary(s);
      if (!total) return miuToast('제출할 정상 스캔 항목이 없습니다.', 'warn');
      const snapshot = () => JSON.stringify([...s.rows.values()].map(r => [r.id,r.target_location,r.submitted_session_id]));
      const before = snapshot();
      modal('이동 세션 일괄 제출', breakdown(s.plan.from_location,groups,exceptions) + `
        <p>다른 기기의 미전송 항목도 모두 전송했는지 확인하세요.</p>
        <label class="row"><input type="checkbox" name="complete" checked><span class="grow">분류표 완료 처리</span></label>`,
      `${num(total)}벌 제출`, async form => {
        await refresh(s);
        if (!active() || s.queue.size || snapshot() !== before) throw Error('스캔 내역이 변경되었습니다. 닫고 다시 확인하세요.');
        const result = await read(sb.rpc('move_sort_submit', { p_plan_id:s.plan.id, p_mark_complete:form.has('complete') }));
        $('modal').close();
        await home();
        modal('제출 완료', `<p>${num(result.submitted_total)}벌 · 승인 대기 ${num(result.sessions.length)}건</p>` +
          breakdown(s.plan.from_location,result.sessions.map(r => [r.to_location,r.count]),result.exception_cnt), '확인', () => {});
        return false;
      });
    } catch (e) { fail(e); }
  };

  $('back').onclick = event => {
    if (current) { event.preventDefault(); home(); }
  };
  soundLabel();
  home();
})();
