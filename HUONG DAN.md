# Web công nợ – hướng dẫn

Cùng kiểu với web nhân sự: một **Cloudflare Worker** lấy code từ GitHub, dữ liệu nằm trong **D1**.

## Cấu trúc
- `public/index.html` – giao diện (không chứa dữ liệu thật)
- `src/worker.js` + `wrangler.jsonc` – phần máy chủ. Lần đầu chạy tự tạo các bảng, không cần chạy `schema.sql` bằng tay.
- `schema.sql` – cấu trúc bảng, để tham khảo
- Dữ liệu thật (`du-lieu-ncc.sql`) **không** đưa lên GitHub, đã chặn trong `.gitignore`.

## Đưa lên Cloudflare (làm 1 lần)
1. **GitHub:** repo `web-cong-no` (Private) chứa đúng các file trên.
2. **Tạo Worker:** Cloudflare → Workers & Pages → Create → Workers → **Import a repository** → chọn `web-cong-no` → giữ nguyên mặc định (build command để trống, deploy command `npx wrangler deploy`) → **Deploy**.
   Lần build đầu, Cloudflare tự tạo D1 tên `congno-anduoc` và gắn vào Worker với tên biến `DB`.
3. **Đặt mã truy cập:** Worker `web-cong-no` → Settings → Variables and Secrets → Add → loại **Secret**, tên `APP_KEY`, giá trị là mã bí mật bạn tự đặt → Deploy.
4. **Mở web 1 lần** (địa chỉ `web-cong-no.<tài khoản>.workers.dev`), nhập mã `APP_KEY`. Lúc này Worker tạo xong các bảng trống.
5. **Nạp dữ liệu:** Storage & Databases → D1 → `congno-anduoc` → Console → dán toàn bộ nội dung file `du-lieu-ncc.sql` (ở `D:\web công nợ\`) → Execute. **Chỉ chạy 1 lần**, chạy lại sẽ bị trùng.
6. Tải lại web (Ctrl+F5): không còn dòng vàng "chế độ xem thử" là đã dùng dữ liệu chung.

## Bảo mật
- Bắt buộc đặt `APP_KEY` (bước 3). Không có thì ai biết địa chỉ cũng xem được công nợ.
- Nên bật thêm Cloudflare Access (Zero Trust → Access → Applications) để chỉ email công ty mới vào được.

## Cập nhật sau này
Sửa file trên GitHub rồi Commit, Cloudflare tự build lại sau khoảng 1 phút. Dữ liệu trong D1 giữ nguyên.

## Sao lưu
D1 → `congno-anduoc` → **Time Travel**: khôi phục về thời điểm bất kỳ trong 30 ngày gần nhất.
