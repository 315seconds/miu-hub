// 카테고리 기준(item_categories 테이블) 로더. shared/supabase-client.js 다음에 로드(전역 `sb` 필요).
// 입력 목록·행거 외 분류 등 화면의 카테고리 규칙은 이 테이블 하나가 기준이다(코드에 이름 목록을 두지 않는다).
//   active=false 행은 입력 목록에서 숨기는 과거 데이터용 이름. hanger=false 는 행거에 안 거는 물건(잡화).
// 사용: const rows = await miuLoadCategories();   // sort_order 순. 실패하면 throw (하드코딩 목록으로 대체하지 않는다)
(function () {
  let cached = null;
  window.miuLoadCategories = function () {
    if (!cached) {
      cached = sb.from("item_categories")
        .select("name,excel_name,online_prefix,hanger,active,sort_order")
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (error) throw error;
          if (!data || !data.length) throw new Error("item_categories 가 비어 있음");
          return data;
        })
        .catch((e) => { cached = null; throw e; });
    }
    return cached;
  };
})();
