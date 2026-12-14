/* ============================================================================
 * MIU 허브 역할 · 메뉴 단일 정의 (shared/roles.js)
 *
 * 장기 구조: profiles.job_role ('admin' | 'logistics' | 'manager' | 'store_staff')을
 * 최우선으로 사용하고, 컬럼이 아직 없는 환경에서는 기존 role·권한 플래그로 안전하게 폴백한다.
 * 로컬 개발(localhost / 127.0.0.1)에서만 ?role= 파라미터로 역할 프리뷰를 허용한다.
 * ============================================================================ */
(function (global) {
  'use strict';

  const VALID_ROLES = ['admin', 'logistics', 'online', 'manager', 'store_staff'];
  const MANAGER_NAMES = ['최영훈', '황태훈', '김민지', '이강철', '김성경'];

  function isLocalhost() {
    const h = global.location && global.location.hostname;
    return h === 'localhost' || h === '127.0.0.1';
  }

  /**
   * UI 직군 판별
   * @param {object|null} profile - MIU_PROFILE
   * @param {object} flags - { storeManualRole: 'staff'|'manager'|null, isLetterAdmin: boolean }
   * @returns {'admin'|'logistics'|'manager'|'store_staff'}
   */
  function resolveRole(profile, flags) {
    if (isLocalhost()) {
      const qRole = new URLSearchParams(global.location.search).get('role');
      if (VALID_ROLES.includes(qRole)) return qRole;
    }

    // 1순위: 장기 DB 컬럼 profiles.job_role
    if (profile && VALID_ROLES.includes(profile.job_role)) {
      return profile.job_role;
    }

    const f = flags || {};
    // 2순위: 기존 권한 체계 폴백
    if (f.storeManualRole === 'staff') return 'store_staff';
    if (profile && profile.role === 'admin') return 'admin';
    if (profile && MANAGER_NAMES.includes(profile.name)) return 'manager';
    return 'logistics';
  }

  const ROLE_LABELS = {
    admin: '관리자',
    logistics: '물류팀',
    online: '온라인팀',
    manager: '매장매니저',
    store_staff: '매장스탭',
  };

  /** 역할별 하단 탭 구성 */
  function getBottomNav(role) {
    switch (role) {
      case 'store_staff':
        return [
          { key: 'home',   label: '홈',     icon: 'ph-house',            href: '/miu-hub/' },
          { key: 'manual', label: '매장업무', icon: 'ph-list-checks',      href: '/miu-hub/manual/' },
          { key: 'move',   label: '이동',   icon: 'ph-arrows-left-right', href: '/miu-hub/move/' },
          { key: 'items',  label: '조회',   icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html' },
        ];
      case 'manager':
        return [
          { key: 'home',     label: '홈',   icon: 'ph-house',                href: '/miu-hub/' },
          { key: 'sold',     label: '판매', icon: 'ph-flame',                href: '/miu-hub/sold-report/' },
          { key: 'analysis', label: '분석', icon: 'ph-chart-bar-horizontal', href: '/miu-hub/category-analysis/' },
          { key: 'menu',     label: '전체', icon: 'ph-squares-four',         action: 'menu' },
        ];
      case 'online':
        return [
          { key: 'home',      label: '홈',   icon: 'ph-house',            href: '/miu-hub/' },
          { key: 'receiving', label: '입고', icon: 'ph-package',          href: '/miu-hub/receiving/' },
          { key: 'items',     label: '조회', icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html' },
          { key: 'move',      label: '이동', icon: 'ph-arrows-left-right', href: '/miu-hub/move/' },
          { key: 'menu',      label: '전체', icon: 'ph-squares-four',     action: 'menu' },
        ];
      case 'logistics':
        return [
          { key: 'home',      label: '홈',   icon: 'ph-house',            href: '/miu-hub/' },
          { key: 'receiving', label: '입고', icon: 'ph-package',          href: '/miu-hub/receiving/' },
          { key: 'move',      label: '이동', icon: 'ph-arrows-left-right', href: '/miu-hub/move/' },
          { key: 'items',     label: '조회', icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html' },
          { key: 'menu',      label: '전체', icon: 'ph-squares-four',     action: 'menu' },
        ];
      case 'admin':
      default:
        return [
          { key: 'home',      label: '홈',   icon: 'ph-house',            href: '/miu-hub/' },
          { key: 'receiving', label: '입고', icon: 'ph-package',          href: '/miu-hub/receiving/' },
          { key: 'move',      label: '이동', icon: 'ph-arrows-left-right', href: '/miu-hub/move/' },
          { key: 'dashboard', label: '현황', icon: 'ph-chart-bar',        href: '/miu-hub/dashboard/' },
          { key: 'menu',      label: '전체', icon: 'ph-squares-four',     action: 'menu' },
        ];
    }
  }

  /** 역할별 홈 바로가기 (4개 핵심 카드) */
  function getHomeQuickActions(role) {
    switch (role) {
      case 'store_staff':
        return [
          { title: '체크리스트 · 매뉴얼', desc: '오늘 체크 · 메모 · 대처법', icon: 'ph-list-checks', href: '/miu-hub/manual/', primary: true },
          { title: '물류 이동', desc: '매장간 이동 처리', icon: 'ph-arrows-left-right', href: '/miu-hub/move/' },
          { title: '통합 물건 조회', desc: '바코드 · 위치 · 이력 검색', icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html' },
          { title: '일정 캘린더', desc: '팝업 · 행사 · 재고조사', icon: 'ph-calendar-blank', href: '/miu-hub/calendar/' },
        ];
      case 'manager':
        return [
          { title: '카테고리 판매 분석', desc: '행거당 판매 · 재고 · 비교', icon: 'ph-chart-bar-horizontal', href: '/miu-hub/category-analysis/', primary: true },
          { title: '물류요청 판매 집계', desc: '기간·매장별 카테고리 엑셀', icon: 'ph-truck', href: '/miu-hub/logistics-request/' },
          { title: '판매 리포트', desc: '지점별 · 빠른판매', icon: 'ph-flame', href: '/miu-hub/sold-report/' },
          { title: '매장 현황판', desc: '재고 · 나이 분포 · 월매출', icon: 'ph-chart-bar', href: '/miu-hub/dashboard/' },
        ];
      case 'online':
        return [
          { title: '신규 입고', desc: '온라인 입고 · 세션 · 라벨', icon: 'ph-package', href: '/miu-hub/receiving/', primary: true },
          { title: '통합 물건 조회', desc: '입고 · 이동 · 판매 이력', icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html' },
          { title: '브랜드 · 사진', desc: '현장 입력 · 촬영', icon: 'ph-camera', href: '/miu-hub/item-scanner/' },
          { title: '물류 이동', desc: '창고 · 매장 이동', icon: 'ph-arrows-left-right', href: '/miu-hub/move/' },
        ];
      case 'logistics':
        return [
          { title: '신규 입고', desc: '바코드 등록 · 세션 · 라벨', icon: 'ph-package', href: '/miu-hub/receiving/', primary: true },
          { title: '물류 이동', desc: '매장간 이동 · 승인', icon: 'ph-arrows-left-right', href: '/miu-hub/move/', primary: true },
          { title: '가격 수정', desc: '기준일 없이 바로 스캔', icon: 'ph-currency-krw', href: '/miu-hub/longterm/index.html?direct=1' },
          { title: '통합 물건 조회', desc: '입고 · 이동 · 판매 이력', icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html' },
        ];
      case 'admin':
      default:
        return [
          { title: '매장 현황판', desc: '재고 · 나이 분포 · 월매출', icon: 'ph-chart-bar', href: '/miu-hub/dashboard/', primary: true },
          { title: '판매 리포트', desc: '지점별 · 빠른판매', icon: 'ph-flame', href: '/miu-hub/sold-report/' },
          { title: '매출 리포트', desc: '월별 · 팝업 아카이브', icon: 'ph-chart-line-up', href: '/miu-hub/report/' },
          { title: '사입 통계', desc: '차시별 회수율 · 출처별 판매', icon: 'ph-coins', href: '/miu-hub/purchase/' },
        ];
    }
  }

  /** 권한에 맞춘 전체 메뉴 카탈로그 (전체 메뉴 시트 + 검색용) */
  function getMenuGroups(ctx) {
    const c = ctx || {};
    const isAdmin = c.role === 'admin' || c.rawRole === 'admin';
    const isStaff = c.role === 'store_staff';
    const canLogistics = isAdmin || c.role === 'manager' || c.canLogistics;
    const canStoreManual = isAdmin || isStaff || c.storeManualRole === 'manager' || c.storeManualRole === 'staff';
    const canStoreAdmin = isAdmin || c.storeManualRole === 'manager';

    const groups = [];

    if (canStoreManual) {
      const storeItems = [
        { title: '업무 매뉴얼 · 체크리스트', desc: '오늘 체크 · 특이사항 메모 · 상황별 대처', icon: 'ph-list-checks', href: '/miu-hub/manual/', keywords: ['매장', '오픈', '마감', '택분실', '인스타'] },
      ];
      if (canStoreAdmin) {
        storeItems.push({ title: '체크리스트 현황', desc: '날짜별 체크 · 메모 확인 · 매뉴얼 편집', icon: 'ph-clipboard-text', href: '/miu-hub/manual/admin.html', keywords: ['매장관리', '방문자'] });
      }
      groups.push({ label: '매장 업무', items: storeItems });
    }

    const workItems = [];
    if (!isStaff) {
      workItems.push({ title: '신규 입고', desc: '바코드 등록 · 세션 · 승인 · 라벨', icon: 'ph-package', href: '/miu-hub/receiving/', keywords: ['행거', '바코드', '라벨'] });
    }
    workItems.push({ title: '물류 이동', desc: '매장간 이동 · 승인', icon: 'ph-arrows-left-right', href: '/miu-hub/move/', keywords: ['이동', '세션'] });
    if (!isStaff) {
      workItems.push({ title: '장기 재고', desc: '기준일별 가격수정 · 이동복사', icon: 'ph-tag', href: '/miu-hub/longterm/', keywords: ['할인', '장기재고'] });
      workItems.push({ title: '가격 수정', desc: '기준일 없이 바로 스캔', icon: 'ph-currency-krw', href: '/miu-hub/longterm/index.html?direct=1', keywords: ['프라이싱', '스캔'] });
    }
    workItems.push({ title: '일정 캘린더', desc: '팝업 셋업 · 철수 · 행사 · 재고조사', icon: 'ph-calendar-blank', href: '/miu-hub/calendar/', keywords: ['스케줄', '플리마켓'] });
    groups.push({ label: '정기 작업', items: workItems });

    const lookupItems = [
      { title: '통합 물건 조회', desc: '입고 · 이동 · 판매 · 가격수정 이력', icon: 'ph-magnifying-glass', href: '/miu-hub/receiving/items.html', keywords: ['검색', '바코드', '재고'] },
    ];
    if (!isStaff) {
      lookupItems.push(
        { title: '바코드 재출력', desc: '분실 · 훼손 라벨 다시 인쇄', icon: 'ph-printer', href: '/miu-hub/receiving/reprint.html', keywords: ['라벨', '지브라', '세탁'] },
        { title: '세탁실 현황', desc: '세탁 · 수선 나간 옷 · 완료 처리', icon: 'ph-washing-machine', href: '/miu-hub/laundry/', keywords: ['수선', '세탁'] },
        { title: '공동판매 엑셀', desc: '이번 달 파일 받기', icon: 'ph-file-xls', href: '/miu-hub/joint-sheet/', keywords: ['드롭박스', '엑셀'] },
      );
    }
    groups.push({ label: '조회 · 출력', items: lookupItems });

    if (!isStaff) {
      const analysisItems = [
        { title: '매장 현황판', desc: '재고 · 나이 분포 · 월매출', icon: 'ph-chart-bar', href: '/miu-hub/dashboard/', keywords: ['대시보드', '철수'] },
        { title: '판매 리포트', desc: '지점별 · 빠른판매', icon: 'ph-flame', href: '/miu-hub/sold-report/', keywords: ['일별', '판매'] },
        { title: '매출 리포트', desc: '월별 · 팝업 아카이브', icon: 'ph-chart-line-up', href: '/miu-hub/report/', keywords: ['키오스크', '엑셀'] },
        { title: '사입 통계', desc: '차시별 회수율 · 출처별 판매', icon: 'ph-coins', href: '/miu-hub/purchase/', keywords: ['원가', '회수율', '차시'] },
        { title: '정정 · 이력', desc: '판매 정정 · 제외 · 이력', icon: 'ph-pencil-simple-line', href: '/miu-hub/correction/', keywords: ['환불', '정정'] },
      ];
      if (canLogistics) {
        analysisItems.unshift(
          { title: '카테고리 판매 분석', desc: '행거당 판매액 · 재고 · 매장 비교', icon: 'ph-chart-bar-horizontal', href: '/miu-hub/category-analysis/', keywords: ['매니저', '행거'] },
          { title: '물류요청 판매 집계', desc: '기간 · 매장별 카테고리 판매수량 엑셀', icon: 'ph-truck', href: '/miu-hub/logistics-request/', keywords: ['매니저', '요청'] },
        );
      }
      if (c.hasWeeklyLetter) {
        analysisItems.push({
          title: '주간 레터', desc: '내 프라이싱 · 판매 속도', icon: 'ph-envelope-simple', href: '/miu-hub/letter/',
          badge: c.unreadWeeklyLetter ? 'NEW' : '', badgeCls: 'primary', keywords: ['레터', '프라이싱'],
        });
      }
      if (c.hasSalesLetter) {
        analysisItems.push({
          title: '판매 레터', desc: '지난 영업일 판매 · 소요 일수', icon: 'ph-receipt', href: '/miu-hub/sales-letter/',
          badge: c.unreadSalesLetter ? 'NEW' : '', badgeCls: 'primary', keywords: ['레터', '판매'],
        });
      }
      if (c.isLetterAdmin) {
        analysisItems.push({ title: '레터 열람 현황', desc: '직원별 주간 레터 열람 여부', icon: 'ph-envelope-open', href: '/miu-hub/letter/status.html', keywords: ['열람'] });
      }
      groups.push({ label: '분석 · 리포트', items: analysisItems });

      groups.push({
        label: '비정기 작업 · 사무',
        items: [
          { title: '재고조사', desc: '행거별 스캔 · 결과 처리', icon: 'ph-clipboard-text', href: '/miu-hub/stocktake/', keywords: ['실사', '스캔'] },
          { title: '브랜드 · 사진', desc: '현장 입력 (임시)', icon: 'ph-camera', href: '/miu-hub/item-scanner/', keywords: ['스캐너', '사진'] },
          { title: '사무 업무 가이드', desc: '택 · 시트지 주문, 포스터 출력 방법', icon: 'ph-book-open-text', href: '/miu-hub/office/', keywords: ['가이드', '주문'] },
        ],
      });
    }

    if (isAdmin) {
      groups.push({
        label: '관리',
        items: [
          {
            title: '택분실 처리', desc: '매장 등록 건 수령 · 바코드 매칭', icon: 'ph-tag', href: '/miu-hub/lost-tag/',
            badge: c.lostTagBadge || '', badgeCls: c.lostTagLate ? 'danger' : 'warn', keywords: ['분실', '택'],
          },
          { title: '통합 관리', desc: '매장 · 직원 · 거래처', icon: 'ph-gear-six', href: '/miu-hub/admin/', keywords: ['설정', '직원', '권한'] },
        ],
      });
    }

    return groups;
  }

  global.miuRoles = {
    VALID_ROLES,
    ROLE_LABELS,
    MANAGER_NAMES,
    isLocalhost,
    resolveRole,
    getBottomNav,
    getHomeQuickActions,
    getMenuGroups,
  };
})(window);
