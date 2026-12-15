// save-report.js — 요약과 전체 품목을 한 트랜잭션으로 저장
async function saveReport(reportData) {
  const { _items = [], ...payload } = reportData;
  const normalizedItems = _items.map(item => ({
    ...item,
    transaction_time: item.transaction_time instanceof Date
      ? item.transaction_time.toISOString()
      : item.transaction_time,
  }));
  const { data, error } = await sb.rpc('upsert_sales_report', {
    p_report: payload,
    p_items: normalizedItems,
  });
  if (error) throw new Error(`리포트 저장 실패: ${error.message}`);
  return data;
}
