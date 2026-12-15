// xlsx-parse.js — SheetJS 기반 파서
// (원본 popup_report의 raw_builder.py · app.py 로직 이관)

// ─── XLSX 유틸 ─────────────────────────────────────────────────
async function readXlsx(file) {
  const buf = await file.arrayBuffer();
  return XLSX.read(buf, { type: 'array', cellDates: true });
}

function sheetToRows(sheet) {
  // 2D 배열, null 채움
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: false });
}

function firstSheetRows(wb) {
  const name = wb.SheetNames[0];
  return sheetToRows(wb.Sheets[name]);
}

// 셀 표시문자열 → 숫자 ("69,000" → 69000, "₩69,000" → 69000, null/빈칸 → null)
// raw:false로 읽으면 금액 셀이 천단위 콤마 문자열로 들어와서 parseFloat가 콤마 앞에서 끊긴다
function toNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  const s = String(v).replace(/[,\s\u00a0₩]/g, '');
  if (s === '') return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

// 숫자 판별 ("3", "3.0", 3, "1,234" 모두 true, "abc" false)
function isNumeric(v) {
  if (v == null) return false;
  const s = String(v).trim().replace(/[,\s\u00a0₩]/g, '');
  if (s === '') return false;
  return /^-?\d+(\.\d+)?$/.test(s);
}

// ─── 영수증 파서 (parse_receipt in Python) ────────────────────
function detectColPositions(rows) {
  let slipCol = 6, barcodeCol = 5;
  for (let i = 1; i < Math.min(5, rows.length); i++) {
    const row = rows[i] || [];
    const vals = row.filter(v => v != null).map(v => String(v).trim());
    if (vals.includes('전표 번호') || vals.includes('전표번호')) {
      // slip_col: "전표"가 포함된 셀 위치
      for (let ci = 0; ci < row.length; ci++) {
        if (row[ci] != null && String(row[ci]).includes('전표')) {
          slipCol = ci;
          break;
        }
      }
      // barcode_col: 다음 몇 행에서 첫 아이템 행 찾기
      for (let j = i + 1; j < Math.min(i + 10, rows.length); j++) {
        const r = rows[j] || [];
        if (isNumeric(r[1]) && isNumeric(r[2])) {
          barcodeCol = (r[4] != null && String(r[4]).trim() !== '') ? 4 : 5;
          break;
        }
      }
      break;
    }
  }
  return { slipCol, barcodeCol };
}

async function parseReceipt(file, storeLabel) {
  const wb = await readXlsx(file);
  const rows = firstSheetRows(wb);
  const { slipCol, barcodeCol } = detectColPositions(rows);

  const transactions = [];
  let cur = null;
  let amtCol = 4;   // 결제 행의 금액 열. 키오스크 파일마다 한 칸씩 밀릴 수 있어(2026-08 성수 2는 5) 머리글에서 찾는다

  const flush = () => {
    if (cur) transactions.push(cur);
    cur = null;
  };

  for (let i = 3; i < rows.length; i++) {
    const row = rows[i] || [];

    // 결제 행 머리글("번호 | 결제 수단 | … | 금액 | 거스름"): 이 아래 결제 행들의 금액 열 위치를 갱신
    if (row.some(v => v != null && String(v).replace(/\s/g, '') === '결제수단')) {
      const ai = row.findIndex(v => v != null && String(v).trim() === '금액');
      if (ai >= 0) amtCol = ai;
      continue;
    }

    // 트랜잭션 시작 행: col0=날짜, col{slipCol}=전표번호(숫자)
    if (row[0] != null && isNumeric(row[slipCol])) {
      flush();
      const dateStr = String(row[0]).trim().slice(0, 10);
      cur = {
        전표번호: toNum(row[slipCol]),
        날짜: dateStr,
        지점명: storeLabel,
        결제수단: null,
        결제금액: null,
        items: [],
        itemCodes: [],
      };
      continue;
    }

    // 아이템 행 or 결제 행 (전제: 현재 트랜잭션 있고 col1이 숫자)
    if (cur && isNumeric(row[1])) {
      if (isNumeric(row[2])) {
        // 아이템 행: col{barcodeCol}이 바코드
        const bc = row[barcodeCol] != null ? String(row[barcodeCol]).trim() : '';
        if (bc && bc !== 'nan') {
          cur.items.push(bc);
          cur.itemCodes.push(String(row[2]).trim());
        }
      } else if (row[2] != null && cur.결제수단 == null) {
        // 결제 행: col2=결제수단 텍스트, col{amtCol}=금액
        cur.결제수단 = String(row[2]).trim();
        cur.결제금액 = toNum(row[amtCol]);
      }
    }
  }
  flush();
  return transactions;
}

// ─── 카드 파서 (parse_card in Python) ──────────────────────────
async function parseCard(file) {
  const wb = await readXlsx(file);
  const rows = firstSheetRows(wb);
  const out = [];
  for (const row of rows) {
    if (!row) continue;
    // col2가 숫자 & col10(거래일시)가 있으면 거래 행
    if (isNumeric(row[2]) && row[10] != null) {
      out.push({
        전표번호: toNum(row[3]),
        날짜: String(row[10]).slice(0, 10),
        거래일시: row[10] instanceof Date ? row[10] : new Date(String(row[10])),
        카드발급사명: row[5] != null ? String(row[5]).trim() : '',
        승인금액: toNum(row[6]) || 0,
      });
    }
  }
  return out;
}

function cashDateKey(value) {
  let y, m, d;
  if (value instanceof Date) {
    y = value.getFullYear();
    m = value.getMonth() + 1;
    d = value.getDate();
  } else if (typeof value === 'number') {
    const date = XLSX.SSF.parse_date_code(value);
    if (!date) return null;
    ({ y, m, d } = date);
  } else {
    const match = String(value).trim().match(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})(?:\.?$|[ T])/);
    if (!match) return null;
    [, y, m, d] = match.map(Number);
  }
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() + 1 !== m || date.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

async function parseDailyCash(file, storeLabel, startDate, endDate) {
  const wb = await readXlsx(file);
  const sheet = wb.Sheets['전매장매출'];
  if (!sheet) return null;
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 6, raw: true });
  const dailyCash = {};
  for (const row of rows) {
    const store = String(row[0] ?? '').trim();
    if (store !== `공동판매${storeLabel}` && store !== storeLabel) continue;
    const day = cashDateKey(row[1]);
    if (!day || day < startDate || day > endDate) continue;
    dailyCash[day] = (dailyCash[day] || 0) + (toNum(row[13]) || 0) + (toNum(row[14]) || 0);
  }
  const days = Object.keys(dailyCash);
  if (!days.length) return null;
  let totalCash = 0;
  for (const day of days) {
    dailyCash[day] = Math.round(dailyCash[day]);
    totalCash += dailyCash[day];
  }
  return { dailyCash, totalCash };
}

// ─── 입고 파서 (load_ingo in Python + app.py parse_excel) ─────
async function parseIngo(file) {
  const wb = await readXlsx(file);
  // 시트명 "입고" 우선, 없으면 첫 시트
  const sheetName = wb.SheetNames.includes('입고') ? '입고' : wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rows = sheetToRows(sheet);

  if (rows.length < 2) {
    throw new Error('입고 파일이 비어있어요.');
  }

  // app.py 스키마: C=입고일(2), D=상품명(3), E=금액(4), G=바코드(6), H=소분류(7)
  const items = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const barcode = row[6] != null ? String(row[6]).trim() : '';
    if (!barcode || barcode === 'nan') continue;

    const amt = toNum(row[4]);
    let dateVal = row[2];
    if (dateVal && !(dateVal instanceof Date)) {
      const d = new Date(String(dateVal));
      if (!isNaN(d.getTime())) dateVal = d;
    }

    items.push({
      바코드: barcode,
      상품명: row[3] != null ? String(row[3]).trim() : '',
      소분류: row[7] != null ? String(row[7]).trim() : '',
      입고일: dateVal instanceof Date ? dateVal : null,
      금액: amt,
    });
  }

  if (items.length === 0) {
    throw new Error('입고 시트에서 유효한 행을 찾지 못했어요. 컬럼 위치를 확인해주세요 (C=입고일, D=상품명, E=금액, G=바코드, H=소분류).');
  }

  return items;
}
