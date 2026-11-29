# 🥭 Vườn Xoài Chú Bảy — Chạy Chó Mực (Game Live TikTok Việt)

Game tương tác livestream dọc 9:16 lấy cảm hứng tuổi thơ Việt Nam: **30–60 người xem xuất hiện thẳng trên sân vườn** với tên riêng, bong bóng chat, ném dép tổ ong rung xoài, gạt giò troll nhau, gọi Chú Bảy & Chó Mực, kèm **giọng đọc AI tiếng Việt tự nhiên** và sẵn sàng deploy lên **Ubuntu VPS**.

## Cách chơi trên Live
- **Comment bất kỳ**: Nhân vật chibi mang tên người xem nhảy vào vườn và hiện bong bóng thoại trên đầu.
- **Lệnh tương tác nhanh**:
  - `ném` / `dép` / `1`: Ném dép tổ ong lên cây rung rụng xoài.
  - `gạt` / `gạt @tên` / `2`: Gạt giò đối thủ té sấp mặt làm rơi hết xoài đang ôm.
  - `chạy` / `cất` / `3`: Chạy tốc biến về hàng rào tre cất giỏ an toàn.
  - `la` / `mách` / `4`: Hét **"CHÚ BẢY ƠI!"** tăng mạnh Độ Ồn để gọi Chú Bảy & Chó Mực lao ra rượt cả sân.
- **Quà tặng**:
  - 🌹 **1 xu (Hoa Hồng)**: Phóng Dép Khóa Mục Tiêu trả đũa + rụng xoài.
  - 🎵 **5 xu (TikTok / Tim)**: Lên skin **Nón Lá + Kính Râm VIP** + khiên chống gạt.
  - 🧋 **30 xu (Trà Sữa / Donut)**: Gọi **Chó Mực mắt lửa rượt riêng Top 1** + rụng **Xoài Hoàng Kim (+500đ)**.
  - 🏮 **100 xu (Đèn Lồng / Tim Tay)**: Mở toang cổng thả **3 Chó Mực + Chú Bảy**, tặng người gửi khiên vàng & mưa 20 quả xoài.
  - 🐉 **500+ xu (Rồng / Sư Tử / Vũ Trụ)**: **Đại Gia Mua Đứt Vườn** — pháo hoa phủ trời, Chú Bảy cúi chào, cưỡi **Xe Đạp Điện Neon**.

## Chạy nhanh trên máy cá nhân / OBS
```sh
npm install
node server.mjs
```
- Mở trình duyệt: `http://localhost:3000`
- Đưa vào **OBS / TikTok LIVE Studio** (Browser Source `540x960` hoặc `1080x1920`): `http://localhost:3000/?obs=1`
- Nhập `@ten_kenh_tiktok` ngay trên bảng điều khiển bên phải rồi bấm **Kết nối**.

## Deploy lên Ubuntu VPS (1 lệnh)
### Cách 1: Docker Compose (Khuyên dùng — hỗ trợ Dokploy / Portainer)
```sh
docker compose up -d --build
```
Hoặc chạy script tự động trên Ubuntu VPS:
```sh
chmod +x deploy/setup-ubuntu.sh
./deploy/setup-ubuntu.sh
```
Mở port `3000` (hoặc dùng `deploy/Caddyfile` để tự cấp HTTPS + WSS qua domain riêng).
