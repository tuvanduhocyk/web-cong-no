-- Chạy 1 lần trong D1 Console để tạo bảng
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tax_code TEXT,
  opening REAL DEFAULT 0,
  contact TEXT,
  note TEXT
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  brand TEXT,
  name TEXT NOT NULL,
  price REAL,            -- giá theo bảng giá / phụ lục (gồm VAT)
  note TEXT
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_no TEXT NOT NULL UNIQUE,
  po_date TEXT NOT NULL,
  supplier_code TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  deposit_rate REAL NOT NULL DEFAULT 0.5,
  deposit_due TEXT,      -- hạn chuyển cọc (để trống = ngày đặt + 7 ngày)
  fixed INTEGER DEFAULT 0, -- 1 = chỉ nhận hàng của HĐ gắn trực tiếp (không tham gia trừ đuổi)
  note TEXT
);
CREATE TABLE IF NOT EXISTS order_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_code TEXT,
  qty REAL NOT NULL DEFAULT 0,
  price REAL NOT NULL DEFAULT 0   -- đơn giá gồm VAT
);
CREATE INDEX IF NOT EXISTS idx_olines_order ON order_lines(order_id);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inv_no TEXT NOT NULL,
  inv_date TEXT NOT NULL,
  symbol TEXT,
  supplier_code TEXT NOT NULL,
  po_no TEXT,
  amount REAL NOT NULL DEFAULT 0,
  term_days INTEGER NOT NULL DEFAULT 30,
  note TEXT
);
CREATE TABLE IF NOT EXISTS invoice_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL,
  product_code TEXT,
  qty REAL NOT NULL DEFAULT 0,
  price REAL NOT NULL DEFAULT 0   -- đơn giá gồm VAT
);
CREATE INDEX IF NOT EXISTS idx_lines_inv ON invoice_lines(invoice_id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pay_date TEXT NOT NULL,
  doc_no TEXT,
  supplier_code TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('coc','tt')),
  po_no TEXT,
  invoice_id INTEGER,
  amount REAL NOT NULL DEFAULT 0,
  note TEXT
);
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rec_no TEXT,            -- mã phiếu nhập
  rec_date TEXT NOT NULL, -- ngày hàng về
  supplier_code TEXT NOT NULL,
  kind TEXT DEFAULT 'XHD', -- XHD = hàng xuất hóa đơn, TANG = hàng tặng
  product_code TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0,
  lot TEXT,               -- số lô
  exp TEXT,               -- hạn dùng
  note TEXT
);
-- ===== PHẢI THU – KHÁCH HÀNG =====
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  short TEXT,                   -- tên ngắn dùng trong báo cáo
  name TEXT NOT NULL,
  tax_code TEXT,
  term_days INTEGER DEFAULT 90,   -- hạn thanh toán mặc định (ngày)
  opening REAL DEFAULT 0,         -- số dư đầu kỳ phải thu
  contact TEXT,
  no_report INTEGER DEFAULT 0,  -- 1 = không đưa vào báo cáo thu nợ các viện
  note TEXT
);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inv_no TEXT NOT NULL,
  inv_date TEXT NOT NULL,
  customer_code TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  term_days INTEGER,              -- để trống = theo khách hàng
  due_date TEXT,                -- hạn TT riêng (nếu có)
  contract TEXT,
  gift INTEGER DEFAULT 0,     -- 1 = hàng tặng, không tính công nợ
  note TEXT
);
CREATE TABLE IF NOT EXISTS sale_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL,
  product_code TEXT,
  qty REAL NOT NULL DEFAULT 0,
  price REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sale_lines ON sale_lines(sale_id);
CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  col_date TEXT NOT NULL,
  doc_no TEXT,
  customer_code TEXT NOT NULL,
  sale_id INTEGER,
  amount REAL NOT NULL DEFAULT 0,
  note TEXT
);

CREATE TABLE IF NOT EXISTS ar_report (     -- ghi chú báo cáo thu nợ các viện theo kỳ (2 tuần/lần)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT NOT NULL,          -- ngày cuối kỳ
  from_date TEXT,
  customer_code TEXT NOT NULL,
  contract TEXT DEFAULT '',
  label TEXT, prep TEXT, term_text TEXT, target_date TEXT,
  sale TEXT, accountant TEXT, status TEXT, next_action TEXT, ask_sale TEXT, state TEXT, bank TEXT, note TEXT
);

CREATE TABLE IF NOT EXISTS contracts (      -- hợp đồng với viện
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_code TEXT NOT NULL,
  contract_no TEXT NOT NULL,     -- ghi giống ô "Hợp đồng" trên hóa đơn bán
  sign_date TEXT, end_date TEXT, decision_no TEXT,
  pay_type TEXT DEFAULT 'hd',    -- hd = theo hóa đơn, quy = theo quý (thực dùng)
  term_text TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS contract_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contract_id INTEGER NOT NULL,
  product_code TEXT,
  qty REAL NOT NULL DEFAULT 0,   -- SL trúng thầu (0 = không có SL)
  price REAL NOT NULL DEFAULT 0  -- đơn giá trúng thầu
);
CREATE TABLE IF NOT EXISTS pay_schedule (   -- các đợt thanh toán theo quý (thực dùng)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_code TEXT NOT NULL,
  contract_no TEXT NOT NULL,
  period_label TEXT NOT NULL,
  used_amount REAL NOT NULL DEFAULT 0,
  sent_date TEXT, due_date TEXT, note TEXT
);

-- Nếu bảng sales đã được tạo trước khi có cột gift, chạy thêm 1 lần:
-- ALTER TABLE sales ADD COLUMN gift INTEGER DEFAULT 0;
-- ALTER TABLE sales ADD COLUMN due_date TEXT;
-- ALTER TABLE customers ADD COLUMN short TEXT;
-- ALTER TABLE customers ADD COLUMN no_report INTEGER DEFAULT 0;

-- Dòng tiền: số dư đầu (kind=sodu), khoản thu/chi dự kiến tự nhập (thu/chi), hẹn ngày khác (hen) hoặc bỏ qua (bo) cho khoản tự động (ref = inv:ID / po:ID / sale:ID)
CREATE TABLE IF NOT EXISTS cash_items ( id INTEGER PRIMARY KEY AUTOINCREMENT, cf_date TEXT, kind TEXT NOT NULL DEFAULT 'chi', descr TEXT, party TEXT, amount REAL NOT NULL DEFAULT 0, ref TEXT, note TEXT );
