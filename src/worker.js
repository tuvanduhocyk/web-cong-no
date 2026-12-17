// Worker cho web công nợ (giống web nhân sự): phục vụ trang trong public/ và API /api/... đọc/ghi D1 (binding tên DB).
// Đặt secret APP_KEY trên Cloudflare thì mọi yêu cầu API phải gửi đúng mã này (trang sẽ hỏi mã ở lần mở đầu tiên).
// Lần đầu chạy, Worker tự tạo các bảng (giống schema.sql) nên không cần chạy schema.sql bằng tay.
const TABLES = {
  suppliers: ["code", "name", "tax_code", "opening", "contact", "note"],
  products: ["code", "brand", "name", "price", "note"],
  orders: ["po_no", "po_date", "supplier_code", "amount", "deposit_rate", "deposit_due", "fixed", "note"],
  invoices: ["inv_no", "inv_date", "symbol", "supplier_code", "po_no", "amount", "term_days", "note"],
  payments: ["pay_date", "doc_no", "supplier_code", "type", "po_no", "invoice_id", "amount", "note"],
  receipts: ["rec_no", "rec_date", "supplier_code", "kind", "product_code", "qty", "lot", "exp", "note"],
  customers: ["code", "short", "name", "tax_code", "term_days", "opening", "contact", "no_report", "note"],
  sales: ["inv_no", "inv_date", "customer_code", "amount", "term_days", "due_date", "contract", "gift", "note"],
  collections: ["col_date", "doc_no", "customer_code", "sale_id", "amount", "note"],
  contracts: ["customer_code", "contract_no", "sign_date", "end_date", "decision_no", "pay_type", "term_text", "note"],
  pay_schedule: ["customer_code", "contract_no", "period_label", "used_amount", "sent_date", "due_date", "note"],
  cash_items: ["cf_date", "kind", "descr", "party", "amount", "ref", "note"],
  ar_report: ["period", "from_date", "customer_code", "contract", "label", "prep", "term_text", "target_date", "sale", "accountant", "status", "next_action", "ask_sale", "state", "bank", "note"],
};
const READ = [...Object.keys(TABLES), "invoice_lines", "order_lines", "sale_lines", "contract_lines"];
// Bảng con chứa dòng mặt hàng của hóa đơn / đơn đặt hàng
const LINES = { invoices: ["invoice_lines", "invoice_id"], orders: ["order_lines", "order_id"], sales: ["sale_lines", "sale_id"], contracts: ["contract_lines", "contract_id"] };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function saveLines(db, table, parentId, lines) {
  if (!Array.isArray(lines) || !LINES[table]) return;
  const [lt, fk] = LINES[table];
  const stmts = [db.prepare(`DELETE FROM ${lt} WHERE ${fk}=?`).bind(parentId)];
  for (const l of lines) {
    if (!l || (!l.product_code && !l.qty)) continue;
    stmts.push(
      db.prepare(`INSERT INTO ${lt} (${fk}, product_code, qty, price) VALUES (?,?,?,?)`)
        .bind(parentId, l.product_code || null, Number(l.qty) || 0, Number(l.price) || 0)
    );
  }
  await db.batch(stmts);
}


const SCHEMA = [
 "CREATE TABLE IF NOT EXISTS suppliers ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, tax_code TEXT, opening REAL DEFAULT 0, contact TEXT, note TEXT )",
 "CREATE TABLE IF NOT EXISTS products ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, brand TEXT, name TEXT NOT NULL, price REAL, note TEXT )",
 "CREATE TABLE IF NOT EXISTS orders ( id INTEGER PRIMARY KEY AUTOINCREMENT, po_no TEXT NOT NULL UNIQUE, po_date TEXT NOT NULL, supplier_code TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, deposit_rate REAL NOT NULL DEFAULT 0.5, deposit_due TEXT, fixed INTEGER DEFAULT 0, note TEXT )",
 "CREATE TABLE IF NOT EXISTS order_lines ( id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, product_code TEXT, qty REAL NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0 )",
 "CREATE INDEX IF NOT EXISTS idx_olines_order ON order_lines(order_id)",
 "CREATE TABLE IF NOT EXISTS invoices ( id INTEGER PRIMARY KEY AUTOINCREMENT, inv_no TEXT NOT NULL, inv_date TEXT NOT NULL, symbol TEXT, supplier_code TEXT NOT NULL, po_no TEXT, amount REAL NOT NULL DEFAULT 0, term_days INTEGER NOT NULL DEFAULT 30, note TEXT )",
 "CREATE TABLE IF NOT EXISTS invoice_lines ( id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL, product_code TEXT, qty REAL NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0 )",
 "CREATE INDEX IF NOT EXISTS idx_lines_inv ON invoice_lines(invoice_id)",
 "CREATE TABLE IF NOT EXISTS payments ( id INTEGER PRIMARY KEY AUTOINCREMENT, pay_date TEXT NOT NULL, doc_no TEXT, supplier_code TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('coc','tt')), po_no TEXT, invoice_id INTEGER, amount REAL NOT NULL DEFAULT 0, note TEXT )",
 "CREATE TABLE IF NOT EXISTS receipts ( id INTEGER PRIMARY KEY AUTOINCREMENT, rec_no TEXT, rec_date TEXT NOT NULL, supplier_code TEXT NOT NULL, kind TEXT DEFAULT 'XHD', product_code TEXT NOT NULL, qty REAL NOT NULL DEFAULT 0, lot TEXT, exp TEXT, note TEXT )",
 "CREATE TABLE IF NOT EXISTS customers ( id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, short TEXT, name TEXT NOT NULL, tax_code TEXT, term_days INTEGER DEFAULT 90, opening REAL DEFAULT 0, contact TEXT, no_report INTEGER DEFAULT 0, note TEXT )",
 "CREATE TABLE IF NOT EXISTS sales ( id INTEGER PRIMARY KEY AUTOINCREMENT, inv_no TEXT NOT NULL, inv_date TEXT NOT NULL, customer_code TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, term_days INTEGER, due_date TEXT, contract TEXT, gift INTEGER DEFAULT 0, note TEXT )",
 "CREATE TABLE IF NOT EXISTS sale_lines ( id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL, product_code TEXT, qty REAL NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0 )",
 "CREATE INDEX IF NOT EXISTS idx_sale_lines ON sale_lines(sale_id)",
 "CREATE TABLE IF NOT EXISTS collections ( id INTEGER PRIMARY KEY AUTOINCREMENT, col_date TEXT NOT NULL, doc_no TEXT, customer_code TEXT NOT NULL, sale_id INTEGER, amount REAL NOT NULL DEFAULT 0, note TEXT )",
 "CREATE TABLE IF NOT EXISTS ar_report ( id INTEGER PRIMARY KEY AUTOINCREMENT, period TEXT NOT NULL, from_date TEXT, customer_code TEXT NOT NULL, contract TEXT DEFAULT '', label TEXT, prep TEXT, term_text TEXT, target_date TEXT, sale TEXT, accountant TEXT, status TEXT, next_action TEXT, ask_sale TEXT, state TEXT, bank TEXT, note TEXT )",
 "CREATE TABLE IF NOT EXISTS contracts ( id INTEGER PRIMARY KEY AUTOINCREMENT, customer_code TEXT NOT NULL, contract_no TEXT NOT NULL, sign_date TEXT, end_date TEXT, decision_no TEXT, pay_type TEXT DEFAULT 'hd', term_text TEXT, note TEXT )",
 "CREATE TABLE IF NOT EXISTS contract_lines ( id INTEGER PRIMARY KEY AUTOINCREMENT, contract_id INTEGER NOT NULL, product_code TEXT, qty REAL NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0 )",
 "CREATE TABLE IF NOT EXISTS cash_items ( id INTEGER PRIMARY KEY AUTOINCREMENT, cf_date TEXT, kind TEXT NOT NULL DEFAULT 'chi', descr TEXT, party TEXT, amount REAL NOT NULL DEFAULT 0, ref TEXT, note TEXT )",
 "CREATE TABLE IF NOT EXISTS pay_schedule ( id INTEGER PRIMARY KEY AUTOINCREMENT, customer_code TEXT NOT NULL, contract_no TEXT NOT NULL, period_label TEXT NOT NULL, used_amount REAL NOT NULL DEFAULT 0, sent_date TEXT, due_date TEXT, note TEXT )"
];
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  // cột mới thêm sau khi bảng đã có trên D1 (lỗi "duplicate column" = đã có rồi, bỏ qua)
  try { await db.prepare("ALTER TABLE cash_items ADD COLUMN party TEXT").run(); } catch (e) {}
  schemaReady = true;
}

// Tách file .sql thành từng lệnh (bỏ qua dấu ; nằm trong chuỗi '...')
function splitSql(text) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === "'") { if (text[i + 1] === "'") { cur += "'"; i++; } else q = false; } continue; }
    if (c === "'") { q = true; cur += c; continue; }
    if (c === "-" && text[i + 1] === "-") { while (i < text.length && text[i] !== "\n") i++; cur += "\n"; continue; }
    if (c === ";") { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// POST /api/import: nạp file du-lieu-ncc.sql 1 lần khi kho còn trống. Chỉ nhận lệnh INSERT vào các bảng của web.
async function importSql(request, env, db) {
  if (!env.APP_KEY) return json({ error: "Cần đặt mã APP_KEY trên Cloudflare trước khi nạp dữ liệu." }, 400);
  const c = await db.prepare("SELECT (SELECT COUNT(*) FROM suppliers)+(SELECT COUNT(*) FROM customers)+(SELECT COUNT(*) FROM invoices)+(SELECT COUNT(*) FROM sales) AS n").first();
  if (c && c.n > 0) return json({ error: "Kho đã có dữ liệu, không nạp lại để tránh trùng." }, 400);
  const stmts = splitSql(await request.text());
  const ok = new Set(READ);
  for (const st of stmts) {
    const m = st.match(/^INSERT\s+INTO\s+([a-z_]+)\s*\(/i);
    if (!m || !ok.has(m[1])) return json({ error: "File có lệnh không hợp lệ: " + st.slice(0, 80) }, 400);
  }
  if (!stmts.length) return json({ error: "File trống" }, 400);
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50).map((x) => db.prepare(x)));
  return json({ ok: true, count: stmts.length });
}

// Các lần cập nhật dữ liệu theo yêu cầu (chạy 1 lần duy nhất trên kho thật, chỉ khi kho đã có dữ liệu KTM).
// Mỗi lần ghi dấu vào bảng _migrations để không chạy lại.
const MIGRATIONS = [
  { id: "2026-12-08-coc-knk-han-ktm-hd-kimthong", stmts: [
      "UPDATE invoices SET term_days=30 WHERE supplier_code='KTMED' AND (term_days IS NULL OR term_days<>30)",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-04','3055','KTMED','coc','KNK PO10',NULL,1153385000,'NH: AN DUOC THANH TOAN TIEN COC KNK T10 CHO KTM – đúng 50% của KNK PO10 (2.306.770.000)' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND type='coc' AND amount=1153385000)",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-04','Cọc KNK PO12','KTMED','coc','KNK PO12',NULL,448365000,'Cọc KNK dồn hết vào PO12: 321.985.000 (50% PO12) + 126.380.000 (cọc 71 cái R7R theo bảng nợ KNK đến PO12) · ngày và số chứng từ tạm, sửa lại theo sao kê' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND type='coc' AND amount=448365000)",
      "UPDATE orders SET note=REPLACE(note,'chưa cọc (UNC00451 chỉ là cọc PO tháng 9)','đã cọc 04/12/2026 (GD 3055, 1.153.385.000)') WHERE po_no='KNK PO10'",
      "UPDATE orders SET note=COALESCE(note,'')||' · Đã cọc 448.365.000 (gồm 126.380.000 cọc R7R chuyển từ PO10/PO11)' WHERE po_no='KNK PO12' AND COALESCE(note,'') NOT LIKE '%448.365.000%'",
      "UPDATE invoices SET note=REPLACE(REPLACE(note,' · KTM đang thu 50% (trừ vào cọc PO9) – PO10 chưa cọc',' · PO10 đã cọc 04/12'),' – PO10 chưa cọc',' – PO10 đã cọc 04/12') WHERE supplier_code='KTMED' AND note LIKE '%PO10 chưa cọc%'",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '107','2026-12-02','1C26TNK','KTMED','KNK PO9',15000000,30,'3 Thrombuster II – hàng của KNK PO9 (PO9 đặt 5 throm II)' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KTMED' AND inv_no='107')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'throm II',3,5000000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='107' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='throm II')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '109','2026-12-05','1C26TNK','KTMED','KNK PO10',101600000,30,'16 Thrombuster PRO GR – hàng của KNK PO10 (PO10 đặt 46, đã về 30 ở HĐ 92)' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KTMED' AND inv_no='109')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'throm pro',16,6350000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='109' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='throm pro')",
      "INSERT OR IGNORE INTO products (code,brand,name,price,note) VALUES ('HHK-NL','Kim Thông','Dụng cụ hút huyết khối có nòng hút cực lớn',7644000,'Giá mua từ Dược phẩm Kim Thông (gồm VAT 5%)')",
      "DELETE FROM payments WHERE supplier_code='KIMTHONG' AND doc_no IN ('UNC00146','UNC00252') AND invoice_id IN (SELECT id FROM invoices WHERE supplier_code='KIMTHONG' AND note LIKE 'Lấy từ UNC%')",
      "DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE supplier_code='KIMTHONG' AND note LIKE 'Lấy từ UNC%')",
      "DELETE FROM invoices WHERE supplier_code='KIMTHONG' AND note LIKE 'Lấy từ UNC%'",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '619','2026-03-12','1C26TKT','KIMTHONG',NULL,28938000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='619')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'HHK-NL',2,7644000 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='619' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='HHK-NL')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BTDX',30,54600 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='619' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BTDX')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'MANI',30,136500 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='619' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='MANI')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',10,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='619' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '914','2026-04-02','1C26TKT','KIMTHONG',NULL,9555000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='914')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'MANI',50,136500 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='914' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='MANI')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BTDX',50,54600 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='914' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BTDX')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '1028','2026-04-11','1C26TKT','KIMTHONG',NULL,15834000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1028')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',20,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1028' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '1141','2026-04-21','1C26TKT','KIMTHONG',NULL,9555000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào · Thay thế HĐ 1130 ngày 20/04' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1141')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'MANI',50,136500 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1141' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='MANI')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BTDX',50,54600 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1141' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BTDX')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '1348','2026-05-13','1C26TKT','KIMTHONG',NULL,107835000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1348')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'MANI',150,136500 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1348' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='MANI')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BTDX',150,54600 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1348' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BTDX')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',100,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1348' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '1384','2026-05-15','1C26TKT','KIMTHONG',NULL,3958500,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1384')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',5,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1384' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '1523','2026-05-25','1C26TKT','KIMTHONG',NULL,3958500,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1523')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',5,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1523' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '2159','2026-07-27','1C26TKT','KIMTHONG',NULL,7917000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2159')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',10,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2159' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '2191','2026-07-28','1C26TKT','KIMTHONG',NULL,15834000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2191')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',20,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2191' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '2296','2026-08-07','1C26TKT','KIMTHONG',NULL,15834000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2296')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',20,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2296' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '2560','2026-09-09','1C26TKT','KIMTHONG',NULL,15834000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2560')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',20,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2560' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '2771','2026-09-29','1C26TKT','KIMTHONG',NULL,7917000,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2771')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',10,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2771' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '2886','2026-10-13','1C26TKT','KIMTHONG',NULL,19000800,30,'Hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2886')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'BBB',24,791700 FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='2886' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='BBB')",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-06-02','UNC00146','KIMTHONG','tt',NULL,id,28938000,'NH: Thanh toán tiền hàng cho CÔNG TY CỔ PHẦN KIM THÔNG hóa đơn 619, 914, 1028, 1141' FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='619' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=invoices.id)",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-06-02','UNC00146','KIMTHONG','tt',NULL,id,9555000,'NH: Thanh toán tiền hàng cho CÔNG TY CỔ PHẦN KIM THÔNG hóa đơn 619, 914, 1028, 1141' FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='914' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=invoices.id)",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-06-02','UNC00146','KIMTHONG','tt',NULL,id,15834000,'NH: Thanh toán tiền hàng cho CÔNG TY CỔ PHẦN KIM THÔNG hóa đơn 619, 914, 1028, 1141' FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1028' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=invoices.id)",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-06-02','UNC00146','KIMTHONG','tt',NULL,id,9555000,'NH: Thanh toán tiền hàng cho CÔNG TY CỔ PHẦN KIM THÔNG hóa đơn 619, 914, 1028, 1141' FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1141' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=invoices.id)",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-08-12','UNC00252','KIMTHONG','tt',NULL,id,107835000,'NH: Thanh toán tiền hàng cho CÔNG TY CỔ PHẦN KIM THÔNG hóa đơn 1348' FROM invoices WHERE supplier_code='KIMTHONG' AND inv_no='1348' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id=invoices.id)"
    ] },
  { id: "2026-12-08-po12-them-rev", stmts: [
      "UPDATE orders SET amount=896730000, note=REPLACE(REPLACE(note,'hạn cọc 07/12/2026 (321.985.000)','hạn cọc 07/12/2026 (448.365.000) · thêm 71 bóng Rev (R7R) theo bảng nợ KNK đến PO12'),' · Đã cọc 448.365.000 (gồm 126.380.000 cọc R7R chuyển từ PO10/PO11)',' · Đã cọc 448.365.000 = 50% của 896.730.000') WHERE po_no='KNK PO12' AND amount=643970000",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'REV',71,3560000 FROM orders WHERE po_no='KNK PO12' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='REV')",
      "UPDATE payments SET note='Cọc 50% KNK PO12 (896.730.000, gồm 71 bóng Rev = 252.760.000) · ngày và số chứng từ tạm, sửa lại theo sao kê' WHERE supplier_code='KTMED' AND type='coc' AND amount=448365000 AND po_no='KNK PO12' AND note LIKE 'Cọc KNK dồn hết vào PO12%'"
    ] },
  { id: "2026-12-10-gop-hd98", stmts: [
      "UPDATE payments SET invoice_id=(SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98') WHERE invoice_id IN (SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='98')",
      "DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='98')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT (SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98'),'ZE',60,4240000 WHERE (SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98') IS NOT NULL",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT (SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98'),'REV',100,3560000 WHERE (SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98') IS NOT NULL",
      "UPDATE invoices SET po_no='Tự chia theo hàng', amount=610400000, note='60 Zero + 100 Rev – hàng tự chia: PO9 nhận 36 Zero + 71 Rev, PO10 nhận 24 Zero + 29 Rev; cọc trừ theo từng đơn' WHERE id=(SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98')",
      "DELETE FROM invoices WHERE supplier_code='KTMED' AND inv_no='98' AND id<>(SELECT MIN(id) FROM invoices WHERE supplier_code='KTMED' AND inv_no='98')"
    ] },
  { id: "2026-12-14-hd-ktm-112-117", stmts: [
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '112','2026-12-09','1C26TNK','KTMED','Tự chia theo hàng',1854000000,30,'103 Supraflex Cruz (không chịu thuế GTGT) – hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KTMED' AND inv_no='112')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'CZ',103,18000000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='112' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='CZ')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '113','2026-12-09','1C26TNK','KTMED','Tự chia theo hàng',204300000,30,'45 Zinrai – hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KTMED' AND inv_no='113')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'ZIN',45,4540000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='113' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='ZIN')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '115','2026-12-10','1C26TNK','KTMED','Tự chia theo hàng',669800000,30,'96 Zero + 71 Rev + 2 Thrombuster II – hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KTMED' AND inv_no='115')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'ZE',96,4240000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='115' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='ZE')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'REV',71,3560000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='115' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='REV')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'throm II',2,5000000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='115' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='throm II')",
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '117','2026-12-12','1C26TNK','KTMED','Tự chia theo hàng',356000000,30,'100 Rev – hóa đơn gốc trong thư mục hóa đơn đầu vào' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='KTMED' AND inv_no='117')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'REV',100,3560000 FROM invoices WHERE supplier_code='KTMED' AND inv_no='117' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='REV')"
    ] },
  { id: "2026-12-14-hd-pandora-243", stmts: [
      "INSERT INTO invoices (inv_no,inv_date,symbol,supplier_code,po_no,amount,term_days,note) SELECT '243','2026-12-11','1C26TPD','PANDORA','Tự chia theo hàng',249695000,30,'2 ống hút ĐK lớn + 5 stent + 2 ống hút ĐK nhỏ + 3 ống thông mang bóng – đúng phần còn thiếu của SL PO10 (11 cái) + 1 iNtercept 4x30 còn thiếu của SL PO8; cỡ từng loại lấy theo PO vì HĐ không ghi cỡ' WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'6F 132',2,18290000 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='6F 132')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'4F',2,18290000 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='4F')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'INT 4x30',3,28080000 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='INT 4x30')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'INT 4x20',2,28080000 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='INT 4x20')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'iNedit 125',2,12045000 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='iNedit 125')",
      "INSERT INTO invoice_lines (invoice_id,product_code,qty,price) SELECT id,'iNedit 105',1,12045000 FROM invoices WHERE supplier_code='PANDORA' AND inv_no='243' AND NOT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id=invoices.id AND l.product_code='iNedit 105')"
    ] },
  { id: "2026-12-14-thu-kimthong-coc-po11", stmts: [
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-11','NH 3085','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='85'),237650000,'Sao kê NH 11/12 · NH: CTY KIM THONG TT HOA DON 91 85 89 93 CHO CTY AN DUOC (464.050.000 chia HĐ 85, 89, 91)' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3085' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='85'))",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-11','NH 3085','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='89'),218250000,'Sao kê NH 11/12 · NH: CTY KIM THONG TT HOA DON 91 85 89 93 CHO CTY AN DUOC (464.050.000 chia HĐ 85, 89, 91)' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3085' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='89'))",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-11','NH 3085','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='91'),8150000,'Sao kê NH 11/12 · NH: CTY KIM THONG TT HOA DON 91 85 89 93 CHO CTY AN DUOC (464.050.000 chia HĐ 85, 89, 91)' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3085' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='91'))",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-11','NH 3086','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='91'),46170000,'Sao kê NH 11/12 · NH: CTY KIM THONG TT HOA DON SO 91 85 89 93 CHO CTY AN DUOC (264.440.000 chia HĐ 91, 93)' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3086' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='91'))",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-11','NH 3086','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='93'),218250000,'Sao kê NH 11/12 · NH: CTY KIM THONG TT HOA DON SO 91 85 89 93 CHO CTY AN DUOC (264.440.000 chia HĐ 91, 93)' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3086' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='93'))",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-11','NH 3086','KIMTHONG',NULL,20000,'Thu thừa 20.000 so với tổng 4 HĐ 85+89+91+93 (728.470.000) – chưa gắn HĐ · Sao kê NH 11/12 · NH: CTY KIM THONG TT HOA DON SO 91 85 89 93 CHO CTY AN DUOC' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3086' AND sale_id IS NULL)",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-14','NH 3088','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='90'),310000000,'Sao kê NH 14/12 · NH: KIM THONG TT TIEN HANG CHO CONG TY CO PHAN PHAT TRIEN Y SINH AN DUOC HD90' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3088' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='90'))",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-14','NH 3089','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='90'),225000000,'Sao kê NH 14/12 · NH: KIM THONG TT TIEN HANG CHO CONG TY CO PHAN PHAT TRIEN Y SINH AN DUOC HD90' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3089' AND sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='90'))",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-12','NH 3087','KTMED','coc','KNK PO11',NULL,714462500,'Cọc lần 1: 1/2 tiền cọc KNK PO T11 (cọc 50% = 1.428.925.000) · NH: AN DUOC THANH TOAN 1/2 TIEN COC PO T11 KNK CHO KTM' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3087')",
    ] },
  { id: "2026-12-14-thu-kimthong-3090", stmts: [
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-14','NH 3090','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='90'),490000000,'Sao kê NH 14/12 · NH: KIM THONG TT TIEN HANG CHO CONG TY CO PHAN PHAT TRIEN Y SINH AN DUOC HD90' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3090')",
    ] },
  { id: "2026-12-15-thu-kimthong-coc-po11-not", stmts: [
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-15','NH 3092','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='90'),63340000,'Sao kê NH 15/12 · NH: CTY KIM THONG TT HOA DON SO 90 CHO CTY Y SINH AN DUOC' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3092')",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-15','NH 3093','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='96'),475300000,'Sao kê NH 15/12 · NH: THANH TOAN TIEN HANG CHO CONG TY AN DUOC THEO HOA DON 96 - LAN 2' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3093')",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-15','NH 3094','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='96'),436500000,'Sao kê NH 15/12 · NH: THANH TOAN TIEN HANG CHO CONG TY AN DUOC THEO HOA DON 96' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3094')",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-15','NH 3095','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='95'),244420000,'Sao kê NH 15/12 · NH: THANH TOAN TIEN HANG CHO CONG TY AN DUOC THEO HOA DON 95' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3095')",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-15','NH 3096','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='97'),339500000,'Sao kê NH 15/12 · NH: THANH TOAN TIEN HANG CHO CONG TY AN DUOC THEO HOA DON 97' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3096')",
      "INSERT INTO collections (col_date,doc_no,customer_code,sale_id,amount,note) SELECT '2026-12-15','NH 3097','KIMTHONG',(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='98'),145500000,'Sao kê NH 15/12 · NH: THANH TOAN TIEN HANG CHO CONG TY AN DUOC THEO HOA DON 98' WHERE NOT EXISTS (SELECT 1 FROM collections WHERE customer_code='KIMTHONG' AND doc_no='NH 3097')",
      "UPDATE collections SET sale_id=(SELECT id FROM sales WHERE customer_code='KIMTHONG' AND inv_no='95'), note='Phần thừa 20.000 của NH 3086 (11/12) – gán HĐ 95 vì NH 3095 trả HĐ 95 thiếu đúng 20.000' WHERE customer_code='KIMTHONG' AND doc_no='NH 3086' AND sale_id IS NULL AND amount=20000",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-14','NH 3091','KTMED','coc','KNK PO11',NULL,714462500,'Cọc lần 2 (nốt): 1/2 còn lại tiền cọc KNK PO T11 · NH: AN DUOC THANH TOAN NOT TIEN COC KNK PO T11 CHO KTM' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3091')",
    ] },
  { id: "2026-12-15-po-smt12-cruz19-wilma38", stmts: [
      "INSERT INTO orders (po_no,po_date,supplier_code,amount,deposit_rate,deposit_due,note,fixed) SELECT 'SMT PO12','2026-12-15','KTMED',2970000000,0.5,'2026-12-17','67 Cruz + 105 Star; cọc 50% = 1.485.000.000, hạn cọc 17/12/2026',0 WHERE NOT EXISTS (SELECT 1 FROM orders WHERE po_no='SMT PO12')",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'CZ',67,18000000 FROM orders WHERE po_no='SMT PO12' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='CZ')",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'STA',105,16800000 FROM orders WHERE po_no='SMT PO12' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='STA')",
      "INSERT INTO orders (po_no,po_date,supplier_code,amount,deposit_rate,deposit_due,note,fixed) SELECT 'SMT PO11 hãng nợ','2026-12-15','KTMED',342000000,0.5,'2026-12-17','19 Cruz hãng còn nợ của PO11; cọc 50% = 171.000.000, hạn cọc 17/12/2026',0 WHERE NOT EXISTS (SELECT 1 FROM orders WHERE po_no='SMT PO11 hãng nợ')",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'CZ',19,18000000 FROM orders WHERE po_no='SMT PO11 hãng nợ' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='CZ')",
      "INSERT INTO orders (po_no,po_date,supplier_code,amount,deposit_rate,deposit_due,note,fixed) SELECT 'SMT bổ sung Wilma','2026-12-15','KTMED',75240000,0.5,'2026-12-17','PO bổ sung thiếu hàng: 38 Wilma NC; cọc 50% = 37.620.000, hạn cọc 17/12/2026',0 WHERE NOT EXISTS (SELECT 1 FROM orders WHERE po_no='SMT bổ sung Wilma')",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'WIL NC',38,1980000 FROM orders WHERE po_no='SMT bổ sung Wilma' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='WIL NC')",
    ] },
  { id: "2026-12-15-tt-ktm-69-71-79-81-83", stmts: [
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-15','NH 3098','KTMED','tt',NULL,(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='81'),173400000,'Sao kê NH 15/12 · NH: AN DUOC THANH TOAN TIEN THEO HOA DON 81 CHO KIM THONG MED' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3098' AND invoice_id=(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='81'))",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-15','NH 3099','KTMED','tt',NULL,(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='71'),34680000,'Sao kê NH 15/12 · NH: AN DUOC THANH TOAN 3 HOA DON 71, 79, 83 CHO KTM (368.280.000)' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3099' AND invoice_id=(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='71'))",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-15','NH 3099','KTMED','tt',NULL,(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='79'),270000000,'Sao kê NH 15/12 · NH: AN DUOC THANH TOAN 3 HOA DON 71, 79, 83 CHO KTM (368.280.000)' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3099' AND invoice_id=(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='79'))",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-15','NH 3099','KTMED','tt',NULL,(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='83'),63600000,'Sao kê NH 15/12 · NH: AN DUOC THANH TOAN 3 HOA DON 71, 79, 83 CHO KTM (368.280.000)' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3099' AND invoice_id=(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='83'))",
      "INSERT INTO payments (pay_date,doc_no,supplier_code,type,po_no,invoice_id,amount,note) SELECT '2026-12-15','NH 3100','KTMED','tt',NULL,(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='69'),1206000000,'Sao kê NH 15/12 · NH: AN DUOC THANH TOAN HOA DON 69 CHO KIM THONG MED' WHERE NOT EXISTS (SELECT 1 FROM payments WHERE supplier_code='KTMED' AND doc_no='NH 3100' AND invoice_id=(SELECT id FROM invoices WHERE supplier_code='KTMED' AND inv_no='69'))",
    ] },
  { id: "2026-12-15-po-smt12-02-03", stmts: [
      "INSERT INTO orders (po_no,po_date,supplier_code,amount,deposit_rate,deposit_due,note,fixed) SELECT 'SMT PO12-02','2026-12-15','KTMED',1314000000,0.5,'2026-12-22','73 Cruz; cọc 50% = 657.000.000, hạn cọc 22/12/2026',0 WHERE NOT EXISTS (SELECT 1 FROM orders WHERE po_no='SMT PO12-02')",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'CZ',73,18000000 FROM orders WHERE po_no='SMT PO12-02' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='CZ')",
      "INSERT INTO orders (po_no,po_date,supplier_code,amount,deposit_rate,deposit_due,note,fixed) SELECT 'SMT PO12-03','2026-12-15','KTMED',2448000000,0.5,'2026-12-22','136 Cruz; cọc 50% = 1.224.000.000, hạn cọc 22/12/2026',0 WHERE NOT EXISTS (SELECT 1 FROM orders WHERE po_no='SMT PO12-03')",
      "INSERT INTO order_lines (order_id,product_code,qty,price) SELECT id,'CZ',136,18000000 FROM orders WHERE po_no='SMT PO12-03' AND NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id=orders.id AND l.product_code='CZ')",
    ] },
  { id: "2026-12-15-dong-tien-mau", stmts: [
      "INSERT INTO cash_items (cf_date,kind,descr,amount,ref,note) SELECT '2026-12-15','sodu','Số dư tài khoản ngân hàng',310236935,NULL,'Số dư sao kê sau giao dịch 3100 ngày 15/12/2026' WHERE NOT EXISTS (SELECT 1 FROM cash_items WHERE kind='sodu' AND descr='Số dư tài khoản ngân hàng' AND cf_date='2026-12-15')",
      "INSERT INTO cash_items (cf_date,kind,descr,amount,ref,note) SELECT '2027-01-05','chi','Trả lương',500000000,NULL,'Theo file Dòng tiền tháng 12' WHERE NOT EXISTS (SELECT 1 FROM cash_items WHERE kind='chi' AND descr='Trả lương' AND cf_date='2027-01-05')",
      "INSERT INTO cash_items (cf_date,kind,descr,amount,ref,note) SELECT '2027-01-06','chi','Trả tiền thuê nhà (6 tháng × 15.000.000)',90000000,NULL,'Theo file Dòng tiền tháng 12' WHERE NOT EXISTS (SELECT 1 FROM cash_items WHERE kind='chi' AND descr='Trả tiền thuê nhà (6 tháng × 15.000.000)' AND cf_date='2027-01-06')",
      "INSERT INTO cash_items (cf_date,kind,descr,amount,ref,note) SELECT '2027-01-12','chi','Cọc PO KNK tháng 1',500000000,NULL,'Dự kiến – chưa có ĐĐH trên web' WHERE NOT EXISTS (SELECT 1 FROM cash_items WHERE kind='chi' AND descr='Cọc PO KNK tháng 1' AND cf_date='2027-01-12')",
      "INSERT INTO cash_items (cf_date,kind,descr,amount,ref,note) SELECT '2027-01-12','chi','Cọc PO NC tháng 1',18810000,NULL,'Dự kiến – chưa có ĐĐH trên web' WHERE NOT EXISTS (SELECT 1 FROM cash_items WHERE kind='chi' AND descr='Cọc PO NC tháng 1' AND cf_date='2027-01-12')",
      "INSERT INTO cash_items (cf_date,kind,descr,amount,ref,note) SELECT '2027-01-12','chi','Cọc PO Simek tháng 1',51000000,NULL,'Dự kiến – chưa có ĐĐH trên web' WHERE NOT EXISTS (SELECT 1 FROM cash_items WHERE kind='chi' AND descr='Cọc PO Simek tháng 1' AND cf_date='2027-01-12')",
    ] },
  { id: "2026-12-17-po12-01-pi-thu-tu-coc", stmts: [
      "UPDATE order_lines SET qty=50 WHERE product_code='CZ' AND qty=67 AND order_id IN (SELECT order_id FROM order_lines WHERE product_code='STA' AND qty=105 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15'))",
      "UPDATE orders SET amount=2664000000, note='PO12-01 (điều chỉnh theo PI hãng 17/12): 50 Cruz + 105 Star; cọc 50% = 1.332.000.000' WHERE id IN (SELECT order_id FROM order_lines WHERE product_code='STA' AND qty=105 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')) AND amount=2970000000",
      "UPDATE cash_items SET cf_date='2026-12-17' WHERE kind='hen' AND ref IN (SELECT 'po:'||order_id FROM (SELECT order_id FROM order_lines WHERE product_code='CZ' AND qty=73 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')))",
      "INSERT INTO cash_items (cf_date,kind,descr,party,amount,ref,note) SELECT '2026-12-17','hen',NULL,NULL,0,'po:'||order_id,'Thứ tự cọc theo Ninh 17/12' FROM (SELECT order_id FROM order_lines WHERE product_code='CZ' AND qty=73 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')) WHERE NOT EXISTS (SELECT 1 FROM cash_items c WHERE c.ref='po:'||order_id AND c.kind IN ('hen','bo'))",
      "UPDATE cash_items SET cf_date='2026-12-17' WHERE kind='hen' AND ref IN (SELECT 'po:'||order_id FROM (SELECT order_id FROM order_lines WHERE product_code='CZ' AND qty=136 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')))",
      "INSERT INTO cash_items (cf_date,kind,descr,party,amount,ref,note) SELECT '2026-12-17','hen',NULL,NULL,0,'po:'||order_id,'Thứ tự cọc theo Ninh 17/12' FROM (SELECT order_id FROM order_lines WHERE product_code='CZ' AND qty=136 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')) WHERE NOT EXISTS (SELECT 1 FROM cash_items c WHERE c.ref='po:'||order_id AND c.kind IN ('hen','bo'))",
      "UPDATE cash_items SET cf_date='2026-12-18' WHERE kind='hen' AND ref IN (SELECT 'po:'||order_id FROM (SELECT order_id FROM order_lines WHERE product_code='STA' AND qty=105 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')))",
      "INSERT INTO cash_items (cf_date,kind,descr,party,amount,ref,note) SELECT '2026-12-18','hen',NULL,NULL,0,'po:'||order_id,'Thứ tự cọc theo Ninh 17/12' FROM (SELECT order_id FROM order_lines WHERE product_code='STA' AND qty=105 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')) WHERE NOT EXISTS (SELECT 1 FROM cash_items c WHERE c.ref='po:'||order_id AND c.kind IN ('hen','bo'))",
      "UPDATE cash_items SET cf_date='2026-12-18' WHERE kind='hen' AND ref IN (SELECT 'po:'||order_id FROM (SELECT order_id FROM order_lines WHERE product_code='CZ' AND qty=19 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')))",
      "INSERT INTO cash_items (cf_date,kind,descr,party,amount,ref,note) SELECT '2026-12-18','hen',NULL,NULL,0,'po:'||order_id,'Thứ tự cọc theo Ninh 17/12' FROM (SELECT order_id FROM order_lines WHERE product_code='CZ' AND qty=19 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')) WHERE NOT EXISTS (SELECT 1 FROM cash_items c WHERE c.ref='po:'||order_id AND c.kind IN ('hen','bo'))",
      "UPDATE cash_items SET cf_date='2026-12-18' WHERE kind='hen' AND ref IN (SELECT 'po:'||order_id FROM (SELECT order_id FROM order_lines WHERE product_code='WIL NC' AND qty=38 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')))",
      "INSERT INTO cash_items (cf_date,kind,descr,party,amount,ref,note) SELECT '2026-12-18','hen',NULL,NULL,0,'po:'||order_id,'Thứ tự cọc theo Ninh 17/12' FROM (SELECT order_id FROM order_lines WHERE product_code='WIL NC' AND qty=38 AND order_id IN (SELECT id FROM orders WHERE supplier_code='KTMED' AND po_date='2026-12-15')) WHERE NOT EXISTS (SELECT 1 FROM cash_items c WHERE c.ref='po:'||order_id AND c.kind IN ('hen','bo'))",
    ] },
];
let migDone = false;
async function runMigrations(db) {
  if (migDone) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, at TEXT)").run();
  const has = await db.prepare("SELECT 1 AS x FROM suppliers WHERE code='KTMED'").first();
  if (!has) return;                       // kho còn trống: chờ nạp dữ liệu xong mới chạy
  const done = new Set(((await db.prepare("SELECT id FROM _migrations").all()).results || []).map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    // dòng đánh dấu đứng đầu: nếu 2 yêu cầu chạy cùng lúc, yêu cầu sau bị lỗi khóa chính và không chạy lặp
    try { await db.batch([db.prepare("INSERT INTO _migrations (id, at) VALUES (?, datetime('now'))").bind(m.id), ...m.stmts.map((x) => db.prepare(x))]); }
    catch (e) { if (!String(e.message || e).includes("UNIQUE")) throw e; }
  }
  migDone = true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const key = request.headers.get("X-App-Key") || url.searchParams.get("k");
    if (env.APP_KEY && key !== env.APP_KEY) return json({ error: "Sai mã truy cập" }, 401);

    const db = env.DB;
    if (!db) return json({ error: "Chưa gắn cơ sở dữ liệu D1 (binding tên DB)." }, 500);
    try { await ensureSchema(db); await runMigrations(db); } catch (e) { return json({ error: "Lỗi cập nhật dữ liệu: " + (e.message || e) }, 500); }

    const path = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    const method = request.method;


  try {
    if (path[0] === "import" && method === "POST") return await importSql(request, env, db);
    if (path[0] === "data" && method === "GET") {
      const out = {};
      for (const t of READ) out[t] = (await db.prepare(`SELECT * FROM ${t} ORDER BY id`).all()).results;
      return json(out);
    }

    const table = path[0];
    const cols = TABLES[table];
    if (!cols) return json({ error: "Không tìm thấy" }, 404);
    const id = path[1] ? Number(path[1]) : null;

    if (method === "POST" || method === "PUT") {
      const body = await request.json();
      const keys = cols.filter((k) => k in body);
      const vals = keys.map((k) => (body[k] === "" ? null : body[k]));
      if (!keys.length) return json({ error: "Không có dữ liệu" }, 400);

      let row;
      if (method === "POST") {
        const sql = `INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")}) RETURNING *`;
        row = await db.prepare(sql).bind(...vals).first();
      } else {
        if (!id) return json({ error: "Thiếu id" }, 400);
        const sql = `UPDATE ${table} SET ${keys.map((k) => k + "=?").join(",")} WHERE id=? RETURNING *`;
        row = await db.prepare(sql).bind(...vals, id).first();
      }
      if (row) await saveLines(db, table, row.id, body.lines);
      return json(row);
    }

    if (method === "DELETE" && id) {
      const stmts = [db.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id)];
      if (LINES[table]) stmts.push(db.prepare(`DELETE FROM ${LINES[table][0]} WHERE ${LINES[table][1]}=?`).bind(id));
      await db.batch(stmts);
      return json({ ok: true });
    }

    return json({ error: "Phương thức không hỗ trợ" }, 405);
  } catch (e) {
    const msg = String(e.message || e);
    if (msg.includes("UNIQUE")) return json({ error: "Mã/số này đã tồn tại, vui lòng kiểm tra lại." }, 400);
    return json({ error: msg }, 400);
  }
  },
};
