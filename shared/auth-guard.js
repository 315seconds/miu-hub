// 각 서브앱 진입 시 세션 확인 후 없으면 로그인으로 리디렉션.
// 사용법: <script src="/shared/config.js"></script>
//        <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
//        <script src="/shared/supabase-client.js"></script>
//        <script src="/shared/auth-guard.js"></script>
// 이 스크립트 자체는 세션 없으면 즉시 리디렉트하므로 <head>에 넣을 것.

(async function () {
  const cfg = window.MIU_CONFIG || {};
  const publicPaths = cfg.PUBLIC_PATHS || ["/miu-hub/login.html"];
  const path = window.location.pathname;

  // 로그인 페이지 자체는 가드 스킵
  if (publicPaths.some((p) => path.endsWith(p) || path === p)) return;

  // 로컬 개발 프리뷰 전용 (?demo=1): 운영 도메인에서는 절대 동작하지 않는다.
  const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  if (isLocal && new URLSearchParams(window.location.search).has("demo")) {
    const qRole = new URLSearchParams(window.location.search).get("role") || "admin";
    window.MIU_DEMO = true;
    window.MIU_USER = { id: "demo-user", email: "demo@marketinu.local" };
    window.MIU_PROFILE = {
      id: "demo-user",
      email: "demo@marketinu.local",
      name: qRole === "manager" ? "최영훈" : qRole === "store_staff" ? "전수지" : "황태훈",
      role: qRole === "admin" ? "admin" : "employee",
      job_role: qRole,
    };
    return;
  }

  if (!window.sb) {
    console.error("[auth-guard] sb 클라이언트 없음");
    return;
  }

  const { data, error } = await window.sb.auth.getSession();
  if (error) {
    console.error("[auth-guard] 세션 확인 실패:", error);
  }

  if (!data.session) {
    // 어디로 돌아올지 기억해두기. searchParams.set이 자동 인코딩하므로 수동 인코딩 X.
    const loginUrl = new URL("/miu-hub/login.html", window.location.origin);
    loginUrl.searchParams.set("returnTo", window.location.href);
    window.location.replace(loginUrl.toString());
    return;
  }

  // 세션 있으면 전역에 사용자 정보 노출
  window.MIU_USER = data.session.user;

  // 프로필(role · job_role 포함) 비동기 로드 — window.MIU_PROFILE 로 접근
  window.sb.from('profiles').select('*')
    .eq('id', data.session.user.id).single()
    .then(({ data: profile }) => { window.MIU_PROFILE = profile || null; })
    .catch(() => { window.MIU_PROFILE = null; });

  // 로그아웃 이벤트 리스너 (다른 탭에서 로그아웃 시 이 탭도 반영)
  window.sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) {
      window.location.replace("/miu-hub/login.html");
    }
  });
})();

// 담당자는 고르지 않고 로그인한 계정 이름으로 고정한다. (이동·가격수정은 서버도 같은 이름으로 기록해서 바꿀 수 없다)
// 프로필은 위에서 비동기로 불러오므로 준비될 때까지 기다린 뒤 이름을 돌려준다. 이름이 없으면 빈 문자열.
window.miuLoginName = async function () {
  for (let i = 0; i < 50 && window.MIU_PROFILE === undefined; i++) await new Promise((r) => setTimeout(r, 100));
  return window.MIU_PROFILE?.name || "";
};
// <select>를 로그인한 계정 이름 하나로 채우고 잠근다.
window.miuSetFixedName = function (sel, name) {
  const opt = document.createElement("option");
  opt.value = name;
  opt.textContent = name || "계정에 이름이 없어요 · 관리자에게 요청해 주세요";
  sel.replaceChildren(opt);
  sel.disabled = true;
};
