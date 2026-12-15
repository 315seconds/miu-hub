/* ============================================================================
 * MIU 허브 공통 UI 유틸 (shared/ui.js)
 * miuToast · miuConfirm · miuRenderStepper · miuRenderBottomNav · miuOpenMenuSheet
 * ============================================================================ */
(function (global) {
  'use strict';

  function esc(s) {
    return global.miuFmt ? global.miuFmt.esc(s) : String(s ?? '');
  }

  /** 하단 스낵바 토스트 (window.alert 대체) */
  let _toastTimer = null;
  function miuToast(message, opts) {
    const options = typeof opts === 'string' ? { type: opts } : (opts || {});
    const duration = options.duration || 2600;
    const old = document.getElementById('miu-global-toast');
    if (old) old.remove();
    if (_toastTimer) clearTimeout(_toastTimer);

    const el = document.createElement('div');
    el.id = 'miu-global-toast';
    el.className = 'miu-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');

    const iconMap = {
      ok: '<i class="ph-bold ph-check-circle" style="color:#4ade80;margin-right:6px;vertical-align:-2px"></i>',
      error: '<i class="ph-bold ph-warning-circle" style="color:#f87171;margin-right:6px;vertical-align:-2px"></i>',
      warn: '<i class="ph-bold ph-warning" style="color:#fbbf24;margin-right:6px;vertical-align:-2px"></i>',
    };
    el.innerHTML = (iconMap[options.type] || '') + esc(message);
    document.body.appendChild(el);

    _toastTimer = setTimeout(() => {
      el.remove();
      _toastTimer = null;
    }, duration);
  }

  /** 공통 확인 모달 (window.confirm 대체) */
  function miuConfirm(opts) {
    const o = typeof opts === 'string' ? { message: opts } : (opts || {});
    const title = o.title || '확인';
    const message = o.message || '';
    const confirmText = o.confirmText || '확인';
    const cancelText = o.cancelText || '취소';
    const danger = Boolean(o.danger);

    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'miu-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `
        <div class="miu-modal">
          <div class="miu-modal-head">
            <div class="miu-modal-title">${esc(title)}</div>
            <button type="button" class="miu-icon-btn" data-act="cancel" aria-label="닫기">
              <i class="ph-bold ph-x"></i>
            </button>
          </div>
          <div class="miu-modal-body">
            <p class="miu-body-md" style="white-space:pre-line">${esc(message)}</p>
          </div>
          <div class="miu-modal-actions">
            <button type="button" class="miu-btn miu-btn-ghost" data-act="cancel">${esc(cancelText)}</button>
            <button type="button" class="miu-btn ${danger ? 'miu-btn-danger' : 'miu-btn-primary'}" data-act="ok">${esc(confirmText)}</button>
          </div>
        </div>
      `;

      function close(val) {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(val);
      }
      function onKey(e) {
        if (e.key === 'Escape') close(false);
      }
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) return close(false);
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        close(btn.dataset.act === 'ok');
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      overlay.querySelector('[data-act="ok"]')?.focus();
    });
  }

  /** 문서 상단 표준 단계 막대 (Stepper) */
  function miuRenderStepper(target, steps, currentIndex) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el || !Array.isArray(steps)) return;
    el.innerHTML = `<div class="miu-stepper">${steps.map((label, idx) => {
      const state = idx < currentIndex ? 'done' : idx === currentIndex ? 'now' : '';
      const dot = idx < currentIndex ? '✓' : String(idx + 1);
      const sep = idx < steps.length - 1 ? '<span class="miu-step-sep">›</span>' : '';
      return `<span class="miu-step ${state}"><span class="miu-step-dot">${dot}</span>${esc(label)}</span>${sep}`;
    }).join('')}</div>`;
  }

  /** 공통 하단 탭 네비게이션 */
  function miuRenderBottomNav(items, activeKey, onMenuClick) {
    const old = document.getElementById('miu-global-bnav');
    if (old) old.remove();
    if (!Array.isArray(items) || !items.length) return;

    document.body.classList.add('miu-has-bnav');
    const nav = document.createElement('nav');
    nav.id = 'miu-global-bnav';
    nav.className = 'miu-bnav';
    nav.setAttribute('aria-label', '주요 이동');

    nav.innerHTML = `<div class="miu-bnav-inner">${items.map((it) => {
      const isOn = it.key === activeKey;
      if (it.action === 'menu') {
        return `<button type="button" class="miu-bnav-item ${isOn ? 'on' : ''}" data-bnav-menu="1">
          <i class="ph-bold ${esc(it.icon)}"></i><span>${esc(it.label)}</span>
        </button>`;
      }
      return `<a href="${esc(it.href)}" class="miu-bnav-item ${isOn ? 'on' : ''}">
        <i class="ph-bold ${esc(it.icon)}"></i><span>${esc(it.label)}</span>
      </a>`;
    }).join('')}</div>`;

    nav.addEventListener('click', (e) => {
      if (e.target.closest('[data-bnav-menu]') && typeof onMenuClick === 'function') {
        onMenuClick();
      }
    });
    document.body.appendChild(nav);
  }

  async function miuMountBottomNav(activeKey) {
    const roles = global.miuRoles;
    if (!roles) return;
    for (let i = 0; i < 50 && global.MIU_PROFILE === undefined; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const profile = global.MIU_PROFILE;
    const sb = global.sb;
    const menuCtx = {
      rawRole: profile?.role || 'employee',
      canLogistics: roles.MANAGER_NAMES.includes(profile?.name),
      canCorrection: ['김민지', '최영훈', '황태훈'].includes(profile?.name),
    };

    // 직군 폴백에는 매장 직원 여부만 필요하다. 메뉴에서도 같은 요청을 재사용한다.
    let manualRole;
    function getManualRole() {
      return manualRole ??= Promise.resolve(sb.rpc('store_manual_role')).catch(() => null);
    }
    if (!profile?.job_role) menuCtx.storeManualRole = (await getManualRole())?.data;
    menuCtx.role = roles.resolveRole(profile, menuCtx);

    async function loadMenu() {
      const letter = (table) => sb.from(table).select('read_at')
        .order('read_at', { nullsFirst: true }).limit(1);
      const [manual, admin, weekly, sales, lost] = await Promise.allSettled([
        getManualRole(),
        sb.rpc('is_letter_admin'),
        letter('weekly_letters'),
        letter('sales_letters'),
        menuCtx.rawRole === 'admin'
          ? sb.from('lost_tag_items').select('reported_at').in('status', ['registered', 'received'])
          : null,
      ]);
      menuCtx.storeManualRole = manual.value?.data;
      menuCtx.isLetterAdmin = admin.value?.data === true;
      menuCtx.hasWeeklyLetter = !!weekly.value?.data?.length;
      menuCtx.unreadWeeklyLetter = menuCtx.hasWeeklyLetter && !weekly.value.data[0].read_at;
      menuCtx.hasSalesLetter = !!sales.value?.data?.length;
      menuCtx.unreadSalesLetter = menuCtx.hasSalesLetter && !sales.value.data[0].read_at;
      const list = lost.value?.data || [];
      if (list.length) {
        const late = list.filter((r) => Date.now() - new Date(r.reported_at).getTime() > 7 * 86400000).length;
        menuCtx.lostTagBadge = late ? `7일 초과 ${late} · 대기 ${list.length}` : `대기 ${list.length}`;
        menuCtx.lostTagLate = late > 0;
      }
      return roles.getMenuGroups(menuCtx);
    }

    let menu;
    async function openMenu() {
      menu ??= loadMenu();
      global.miuOpenMenuSheet(await menu);
    }
    global.miuRenderBottomNav(roles.getBottomNav(menuCtx.role), activeKey, openMenu);
  }

  /** 전체 메뉴 · 빠른 검색 시트 */
  function miuOpenMenuSheet(groups) {
    const old = document.getElementById('miu-menu-overlay');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = 'miu-menu-overlay';
    overlay.className = 'miu-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '전체 메뉴');

    overlay.innerHTML = `
      <div class="miu-modal" style="max-width:520px;max-height:86dvh">
        <div class="miu-modal-head">
          <div class="miu-modal-title">전체 메뉴</div>
          <button type="button" class="miu-icon-btn" data-close="1" aria-label="닫기">
            <i class="ph-bold ph-x"></i>
          </button>
        </div>
        <div class="miu-modal-body">
          <div class="miu-menu-search">
            <i class="ph-bold ph-magnifying-glass"></i>
            <input type="search" id="miu-menu-q" placeholder="기능 이름 검색 (예: 입고, 세탁, 사입, 매뉴얼)">
          </div>
          <div id="miu-menu-list"></div>
        </div>
      </div>
    `;

    const listEl = overlay.querySelector('#miu-menu-list');
    const inputEl = overlay.querySelector('#miu-menu-q');

    function draw(q) {
      const term = (q || '').trim().toLowerCase();
      let html = '';
      for (const g of groups) {
        const items = g.items.filter((it) => {
          if (!term) return true;
          const hay = `${it.title} ${it.desc || ''} ${(it.keywords || []).join(' ')}`.toLowerCase();
          return hay.includes(term);
        });
        if (!items.length) continue;
        html += `<div class="miu-menu-group">
          <div class="miu-menu-group-title">${esc(g.label)}</div>
          ${items.map((it) => `
            <a href="${esc(it.href)}" class="miu-menu-item">
              <div class="miu-menu-item-ico"><i class="ph-bold ${esc(it.icon)}"></i></div>
              <div class="miu-menu-item-main">
                <div class="miu-menu-item-title">${esc(it.title)}</div>
                ${it.desc ? `<div class="miu-menu-item-desc">${esc(it.desc)}</div>` : ''}
              </div>
              ${it.badge ? `<span class="miu-chip ${esc(it.badgeCls || 'warn')}">${esc(it.badge)}</span>` : ''}
              <i class="ph-bold ph-caret-right" style="color:var(--miu-muted-soft);font-size:14px"></i>
            </a>
          `).join('')}
        </div>`;
      }
      listEl.innerHTML = html || '<div class="miu-state compact"><div class="miu-state-desc">검색 결과가 없습니다.</div></div>';
    }

    function close() {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-close]')) close();
    });
    inputEl.addEventListener('input', () => draw(inputEl.value));
    document.addEventListener('keydown', onKey);

    draw('');
    document.body.appendChild(overlay);
    setTimeout(() => inputEl.focus(), 50);
  }

  global.miuToast = miuToast;
  global.miuConfirm = miuConfirm;
  global.miuRenderStepper = miuRenderStepper;
  global.miuRenderBottomNav = miuRenderBottomNav;
  global.miuMountBottomNav = miuMountBottomNav;
  global.miuOpenMenuSheet = miuOpenMenuSheet;
})(window);
