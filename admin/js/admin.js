// 통합 관리 스크립트 — 매장 · 직원 · 거래처

const $ = id => document.getElementById(id);

function toast(msg, type='ok') {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (type==='error' ? ' error' : '');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ────────────────────────────────────────────────────────────
// 접근 권한 게이트
// ────────────────────────────────────────────────────────────
async function checkAdmin() {
  // auth-guard가 세션 확인 후 window.MIU_PROFILE 세팅 (비동기)
  // 최대 3초 대기
  for (let i = 0; i < 30; i++) {
    if (window.MIU_PROFILE !== undefined) break;
    await new Promise(r => setTimeout(r, 100));
  }
  const role = window.MIU_PROFILE?.role;
  if (role !== 'admin') {
    $('gate').style.display = 'block';
    return false;
  }
  $('body').style.display = 'block';
  return true;
}

// ────────────────────────────────────────────────────────────
// 탭 전환
// ────────────────────────────────────────────────────────────
document.querySelectorAll('.admin-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.admin-tab').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.admin-section').forEach(s => s.classList.toggle('active', s.dataset.section === tab));
  });
});

// ────────────────────────────────────────────────────────────
// 매장 관리
// ────────────────────────────────────────────────────────────
const KIND_LABEL = { store: '매장', warehouse: '창고·물류', final: '최종 처리', temp: '임시(옛 값)' };
async function loadLocations() {
  const { data, error } = await sb.from('locations').select('*').order('is_active', { ascending: false }).order('name');
  if (error) { toast('매장 로드 실패: ' + error.message, 'error'); return; }
  const list = $('loc-list');
  if (!data.length) { list.innerHTML = '<div class="section-hint">등록된 매장이 없어요.</div>'; return; }
  list.innerHTML = data.map(l => {
    const kindCtl = (l.kind === 'store' || l.kind === 'warehouse')
      ? `<select class="miu-select" data-loc-kind="${esc(l.id)}" aria-label="종류"><option value="store"${l.kind === 'store' ? ' selected' : ''}>매장</option><option value="warehouse"${l.kind === 'warehouse' ? ' selected' : ''}>창고·물류</option></select>`
      : `<span class="role-badge">${esc(KIND_LABEL[l.kind] || l.kind)}</span>`;
    const protectedLoc = l.kind === 'final';
    return `
    <div class="list-item ${l.is_active ? '' : 'inactive'}">
      <div class="name">${esc(l.name)}${l.is_active ? '' : '<div class="name-sub">비활성</div>'}</div>
      <div class="actions">
        ${kindCtl}
        ${protectedLoc ? '' : `<button data-loc-toggle="${esc(l.id)}" data-active="${l.is_active}">${l.is_active ? '비활성화' : '활성화'}</button>
        <button class="danger" data-loc-delete="${esc(l.id)}" data-name="${esc(l.name)}">삭제</button>`}
      </div>
    </div>`;
  }).join('');
  list.querySelectorAll('[data-loc-toggle]').forEach(b => b.onclick = () => toggleLocation(b.dataset.locToggle, b.dataset.active === 'true'));
  list.querySelectorAll('[data-loc-delete]').forEach(b => b.onclick = () => deleteLocation(b.dataset.locDelete, b.dataset.name));
  list.querySelectorAll('[data-loc-kind]').forEach(s => s.onchange = () => setLocationKind(s.dataset.locKind, s.value));
}
async function setLocationKind(id, kind) {
  const { error } = await sb.from('locations').update({ kind }).eq('id', id);
  if (error) toast('종류 변경 실패: ' + error.message, 'error'); else toast('종류를 바꿨어요');
  loadLocations();
}
async function toggleLocation(id, currActive) {
  const { error } = await sb.from('locations').update({ is_active: !currActive }).eq('id', id);
  if (error) { toast(error.message, 'error'); return; }
  loadLocations();
}
async function deleteLocation(id, name) {
  if (!await window.miuConfirm({ title: '위치 삭제', message: `'${name}' 위치를 정말 삭제하시겠어요?\n과거 이동 기록은 유지됩니다.`, confirmText: '삭제', danger: true })) return;
  const { error } = await sb.from('locations').delete().eq('id', id);
  if (error) { toast('삭제 실패: ' + error.message, 'error'); return; }
  toast('삭제됨');
  loadLocations();
}
async function addLocation(name, kind) {
  const { error } = await sb.from('locations').insert({ name, kind });
  if (error) { toast('추가 실패: ' + (/duplicate|unique/i.test(error.message) ? '이미 있는 이름이에요' : error.message), 'error'); return; }
  toast(`'${name}' 위치 추가됨`);
  loadLocations();
}
$('loc-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('loc-name').value.trim();
  if (!name) return;
  addLocation(name, $('loc-kind').value);
  $('loc-name').value = '';
});

// ────────────────────────────────────────────────────────────
// 직원 관리 (profiles 기반)
// ────────────────────────────────────────────────────────────
const JOB_ROLE_LABELS = {
  '': '자동 (기존 기준)',
  admin: '관리자',
  logistics: '물류팀',
  online: '온라인팀',
  manager: '매장매니저',
  store_staff: '매장스탭',
};

async function loadStaff() {
  const { data, error } = await sb.from('profiles').select('*').order('role', { ascending: false }).order('name');
  if (error) { toast('직원 로드 실패: ' + error.message, 'error'); return; }
  const list = $('staff-list');
  if (!data.length) { list.innerHTML = '<div class="section-hint">등록된 직원이 없어요.</div>'; return; }
  list.innerHTML = data.map(p => {
    const jr = p.job_role ? JOB_ROLE_LABELS[p.job_role] || p.job_role : '';
    return `
    <div class="list-item">
      <div class="name">${esc(p.name || '(이름 미설정)')}<div class="name-sub">${esc(p.email)}${jr ? ` · 홈 직군: ${esc(jr)}` : ''}</div></div>
      <span class="role-badge ${p.role === 'admin' ? 'admin' : ''}">${p.role === 'admin' ? '관리자' : '일반'}</span>
      <div class="actions">
        <button data-edit="${p.id}">편집</button>
        <button class="danger" data-remove="${p.id}" data-name="${esc(p.name || p.email)}">삭제</button>
      </div>
    </div>`;
  }).join('');
  list.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editStaff(b.dataset.edit, data.find(x => x.id === b.dataset.edit)));
  list.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => removeStaff(b.dataset.remove, b.dataset.name));
}

async function editStaff(id, cur) {
  const hasJobRoleCol = Object.prototype.hasOwnProperty.call(cur, 'job_role');
  const overlay = document.createElement('div');
  overlay.className = 'miu-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="miu-modal">
      <div class="miu-modal-head">
        <div class="miu-modal-title">직원 정보 편집</div>
        <button type="button" class="miu-icon-btn" data-close="1" aria-label="닫기"><i class="ph-bold ph-x"></i></button>
      </div>
      <div class="miu-modal-body">
        <div class="miu-field">
          <label class="miu-field-label" for="ef-name">이름</label>
          <input class="miu-input" id="ef-name" value="${esc(cur.name || '')}">
        </div>
        <div class="miu-field">
          <label class="miu-field-label" for="ef-role">시스템 권한</label>
          <select class="miu-select" id="ef-role">
            <option value="employee" ${cur.role === 'employee' ? 'selected' : ''}>일반 (employee)</option>
            <option value="admin" ${cur.role === 'admin' ? 'selected' : ''}>관리자 (admin)</option>
          </select>
        </div>
        ${hasJobRoleCol ? `
        <div class="miu-field">
          <label class="miu-field-label" for="ef-job-role">홈 화면 직군</label>
          <select class="miu-select" id="ef-job-role">
            ${Object.entries(JOB_ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${(cur.job_role || '') === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>` : ''}
        <label class="miu-check">
          <input type="checkbox" id="ef-handler" ${cur.is_handler ? 'checked' : ''}>
          <span>담당자 리스트에 표시</span>
        </label>
      </div>
      <div class="miu-modal-actions">
        <button type="button" class="miu-btn miu-btn-ghost" data-close="1">취소</button>
        <button type="button" class="miu-btn miu-btn-primary" id="ef-save">저장</button>
      </div>
    </div>
  `;
  const close = () => overlay.remove();
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-close]')) close(); });
  overlay.querySelector('#ef-save').addEventListener('click', async () => {
    const patch = {
      name: overlay.querySelector('#ef-name').value.trim(),
      role: overlay.querySelector('#ef-role').value,
      is_handler: overlay.querySelector('#ef-handler').checked,
    };
    if (hasJobRoleCol) {
      patch.job_role = overlay.querySelector('#ef-job-role').value || null;
    }
    const { error } = await sb.from('profiles').update(patch).eq('id', id);
    if (error) { toast(error.message, 'error'); return; }
    close();
    toast('수정됨');
    loadStaff();
  });
  document.body.appendChild(overlay);
  overlay.querySelector('#ef-name').focus();
}

async function removeStaff(id, name) {
  await window.miuConfirm({
    title: '직원 삭제 안내',
    message: `직원 '${name}' 완전 삭제는 Supabase 대시보드에서 진행해주세요.\n(로그인 계정과 함께 제거되어야 해요)\n\n임시로 담당자 리스트에서만 빼려면 '편집' 후 담당자 표시를 해제하세요.`,
    confirmText: '확인',
    cancelText: '닫기',
  });
}

// ────────────────────────────────────────────────────────────
// 거래처 관리
// ────────────────────────────────────────────────────────────
async function loadSources() {
  const { data, error } = await sb.from('sources').select('*').order('is_active', { ascending: false }).order('name');
  if (error) { toast('거래처 로드 실패: ' + error.message, 'error'); return; }
  const list = $('src-list');
  if (!data.length) { list.innerHTML = '<div class="section-hint">등록된 거래처가 없어요.</div>'; return; }
  list.innerHTML = data.map(s => `
    <div class="list-item ${s.is_active ? '' : 'inactive'}">
      <div class="name">${esc(s.name)}${s.is_active ? '' : '<div class="name-sub">비활성</div>'}</div>
      <div class="actions">
        <button data-src-toggle="${s.id}" data-active="${s.is_active}">${s.is_active ? '비활성화' : '활성화'}</button>
        <button class="danger" data-src-delete="${s.id}" data-name="${esc(s.name)}">삭제</button>
      </div>
    </div>
  `).join('');
  list.querySelectorAll('[data-src-toggle]').forEach(b => b.onclick = () => toggleSource(b.dataset.srcToggle, b.dataset.active === 'true'));
  list.querySelectorAll('[data-src-delete]').forEach(b => b.onclick = () => deleteSource(b.dataset.srcDelete, b.dataset.name));
}
async function addSource(name) {
  const { error } = await sb.from('sources').insert({ name });
  if (error) { toast(error.code === '23505' ? '이미 등록된 거래처예요' : '추가 실패: ' + error.message, 'error'); return; }
  toast(`'${name}' 거래처 추가됨`);
  loadSources();
}
async function toggleSource(id, currActive) {
  const { error } = await sb.from('sources').update({ is_active: !currActive }).eq('id', id);
  if (error) { toast(error.message, 'error'); return; }
  loadSources();
}
async function deleteSource(id, name) {
  if (!await window.miuConfirm({ title: '거래처 삭제', message: `'${name}' 거래처를 삭제하시겠어요?`, confirmText: '삭제', danger: true })) return;
  const { error } = await sb.from('sources').delete().eq('id', id);
  if (error) { toast('삭제 실패: ' + error.message, 'error'); return; }
  toast('삭제됨');
  loadSources();
}
$('src-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('src-name').value.trim();
  if (!name) return;
  addSource(name);
  $('src-name').value = '';
});

// ────────────────────────────────────────────────────────────
// 진입
// ────────────────────────────────────────────────────────────
const sb = window.sb;
(async () => {
  if (!await checkAdmin()) return;
  loadLocations();
  loadStaff();
  loadSources();
})();
