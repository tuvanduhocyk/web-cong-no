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
 "CREATE TABLE IF NOT EXISTS pay_schedule ( id INTEGER PRIMARY KEY AUTOINCREMENT, customer_code TEXT NOT NULL, contract_no TEXT NOT NULL, period_label TEXT NOT NULL, used_amount REAL NOT NULL DEFAULT 0, sent_date TEXT, due_date TEXT, note TEXT )"
];
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const key = request.headers.get("X-App-Key") || url.searchParams.get("k");
    if (env.APP_KEY && key !== env.APP_KEY) return json({ error: "Sai mã truy cập" }, 401);

    const db = env.DB;
    if (!db) return json({ error: "Chưa gắn cơ sở dữ liệu D1 (binding tên DB)." }, 500);
    try { await ensureSchema(db); } catch (e) { return json({ error: "Lỗi tạo bảng: " + (e.message || e) }, 500); }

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
