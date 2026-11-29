# Hộp thuốc thông minh

Pillbox quản lý hộp thuốc ba ngăn qua giao diện web. Người dùng có thể theo dõi lịch nhắc, xem lịch sử mở ngăn và kiểm tra mã thuốc trước khi nạp. Chọn **Docker** để kết nối mạch ESP32/Wokwi hoặc **Python local** để thử với sáu hộp mô phỏng.

## Lấy mã nguồn

```bash
git clone https://github.com/Mei-iwi/Pill_Box.git
cd Pill_Box
```

Chạy các lệnh sau tại thư mục chứa `compose.yaml`.

## Chạy bằng Docker

Mở Docker Desktop rồi chạy:

```bash
docker compose up -d --build
docker compose port gateway 5000
```

Mở **http://127.0.0.1:5000**. Nếu lệnh thứ hai trả về cổng khác, dùng cổng đó. Gateway tạo tài khoản khi container khởi động lần đầu. Hộp chuyển sang **Đã kết nối** khi nhận được bản tin từ mạch.

Dừng bằng `docker compose stop`, chạy lại bằng `docker compose start`. Sau khi cập nhật mã nguồn, chạy lại `docker compose up -d --build`.

## Chạy bằng Python local

Trên Windows, mở **Git Bash** và dùng Python 3.11–3.13:

```bash
python -m venv .venv
source .venv/Scripts/activate       # Với Python MSYS2, dùng .venv/bin/activate
python -m pip install -r gateway/requirements.txt
cp -n gateway/.env.local.example gateway/.env
python -m gateway --mode local
```

Mở **http://127.0.0.1:5000**. Nếu Docker đang dùng cổng này, chạy `python -m gateway --mode local --port 5001` rồi mở **http://127.0.0.1:5001**. Lần sau chỉ cần kích hoạt `.venv` và chạy lại lệnh khởi động. Nhấn **Ctrl+C** để dừng.

## Tài khoản đăng nhập

Cả hai cách chạy đều tự tạo bốn tài khoản. Chọn **Tài khoản** trên thanh menu và đăng nhập bằng tên trong bảng.

| Tên đăng nhập | Vai trò | Phạm vi |
|---|---|---|
| `quantri` | Quản trị | Tất cả hộp, quản lý lịch, nạp thuốc và xử lý cảnh báo |
| `dieuduong.khu_a` | Điều dưỡng khu A | Nạp thuốc và xử lý cảnh báo cho PB01–PB03 |
| `dieuduong.khu_b` | Điều dưỡng khu B | Nạp thuốc và xử lý cảnh báo cho PB04–PB06 |
| `thannhan.p001` | Thân nhân hồ sơ P001 | Xem trạng thái, lịch nhắc và lịch sử của PB01 |

**Mật khẩu ban đầu.** Nếu đã đặt `PILLBOX_LOCAL_SEED_PASSWORD`, dùng giá trị đó cho bốn tài khoản mới. Có thể đặt biến này trước lần chạy đầu trong `gateway/.env` (Python) hoặc `.env` cạnh `compose.yaml` (Docker). Mật khẩu cần ít nhất 12 ký tự. Nếu bỏ trống, hệ thống tự tạo mật khẩu riêng cho bản cài. Đọc mật khẩu bằng lệnh tương ứng:

| Python local (Git Bash, terminal thứ hai) | Docker |
|---|---|
| `cat gateway/data/pillbox.initial-password` | `docker compose exec gateway cat /app/gateway/data/board.initial-password` |

Khi nâng cấp từ bản cũ, dùng tên đăng nhập mới với mật khẩu hiện tại. Để đổi mật khẩu một tài khoản, chạy `python -m gateway.accounts passwd quantri` hoặc `docker compose exec gateway python -m gateway.accounts passwd quantri`. Mật khẩu đã đổi được giữ qua các lần khởi động.

## Thử các chức năng

- **Nhắc thuốc trên local:** đăng nhập `dieuduong.khu_a`, chọn PB01 → **Tổng quan → Thiết bị → Nhắc ngăn 1**. Bấm **Mở ngăn 1**, rồi xem **Lịch sử → Hoạt động**.
- **Xác minh thuốc:** chọn PB01 → **Nạp thuốc → Xác minh thuốc**, chọn ngăn 1 và tra mã `BOX-MED001`. Chọn **Dùng mã thuốc này → Xác minh mã**. Thử `BOX-MED002` để xem kết quả khi thuốc sai ngăn.
- **Kết nối Wokwi với Docker:** cài PlatformIO IDE và Wokwi Simulator trong VS Code. Build môi trường `esp32s2_wokwi`, sau đó nhấn **F1 → Wokwi: Start Simulator**. Mạch PB01 dùng broker `host.wokwi.internal:1883`. Nếu được hỏi license, kích hoạt bằng tài khoản Wokwi của bạn.
- **Thử nhắc từ mạch:** trong Wokwi Terminal, nhập `TIME 09:00`, nhấn Enter và bấm nút ngăn 2. Mở **Lịch sử → Hoạt động** của PB01 trên web để xem kết quả. Dùng `TIME 20:00` với ngăn 3.

Cấu hình MQTT/TLS và HTTPS cho triển khai riêng có trong [hướng dẫn triển khai](deploy/README.md).
