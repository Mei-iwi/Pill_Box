# Hộp thuốc thông minh

Pillbox theo dõi ba ngăn thuốc trên mỗi hộp, ghi nhận sự kiện mở ngăn, hiển thị nhiệt độ và độ ẩm, quản lý lịch nhắc và xác minh khi nạp thuốc. Trang **Tổng quan** có mô hình 3D tương tác. Docker chạy Gateway MQTT và Mosquitto để nhận dữ liệu từ mạch. Chế độ Python local có sáu hộp mô phỏng phần mềm.

## 1. Lấy mã nguồn

Trong Git Bash hoặc PowerShell, chạy các lệnh sau. Nếu đã mở terminal tại thư mục chứa `platformio.ini` và `compose.yaml`, chuyển thẳng sang bước 2.

```bash
git clone https://github.com/Mei-iwi/Pill_Box.git
cd Pill_Box
```

## 2. Chạy nhanh bằng Docker Desktop

Mở Docker Desktop, chờ Docker Engine chạy, rồi thực hiện tại thư mục dự án.

```bash
docker compose up -d --build
docker compose ps
docker compose exec gateway cat /app/gateway/data/board.initial-password
```

Gateway tự tạo bốn tài khoản và sáu hộp ngay khi khởi động. Nếu bạn đã cấu hình mật khẩu seed, bỏ qua lệnh `cat` và dùng mật khẩu đó. Nếu để mặc định, lệnh cuối hiển thị mật khẩu khởi tạo riêng cho bản cài. Mở **http://127.0.0.1:5000** để đăng nhập.

Nếu cổng 5000 đang chạy Gateway Python, chọn cổng khác trước khi chạy Compose. Trong **Git Bash**, dùng `PILLBOX_WEB_PORT=5094 docker compose up -d --build`. Trong **PowerShell**, đặt `$env:PILLBOX_WEB_PORT = "5094"` rồi chạy lại lệnh Compose. Khi đó mở **http://127.0.0.1:5094**.

| Việc cần làm | Lệnh |
|---|---|
| Xem cổng thực tế | `docker compose port gateway 5000` |
| Xem log | `docker compose logs -f gateway` |
| Dừng hệ thống | `docker compose stop` |
| Chạy lại cùng cổng và dữ liệu | `docker compose start` |
| Build lại sau khi cập nhật source | `docker compose up -d --build` |

Compose lưu dữ liệu mạch ở board.db. Các hộp đã gán thuốc sẽ ở trạng thái ngoại tuyến cho đến khi nhận bản tin từ thiết bị. Volume lưu sự kiện, cấu hình tài khoản và mật khẩu đã băm qua các lần khởi động. Bản Docker và bản Python có cơ sở dữ liệu riêng.

## 3. Đăng nhập và thử phân quyền

Mỗi hộp có ba ngăn được gán thuốc mẫu với 4–8 viên mô phỏng mỗi ngăn. Ví dụ PB01 có 5 viên vitamin C, 6 viên vitamin D3 và 7 viên canxi. Mở ngăn trên mô hình để xem. Có thể tra cứu bao bì nội bộ bằng `BOX-MED001` đến `BOX-MED004` trong mục Nạp thuốc. Số viên là dữ liệu mô phỏng, còn lịch sử lấy thuốc do thiết bị ghi nhận.

Có thể đặt `PILLBOX_LOCAL_SEED_PASSWORD` (ít nhất 12 ký tự) trong `gateway/.env` cho Python hoặc `.env` tại thư mục dự án cho Compose. Khi khởi động lại, tài khoản đã có giữ mật khẩu hiện hành. Lệnh `python -m gateway.accounts passwd NURSE_A` chỉ cần khi muốn đổi mật khẩu.

| Tài khoản local | Hộp được xem | Quyền chính |
|---|---|---|
| ADMIN01 | Tất cả | Điều khiển hộp, nạp thuốc, xử lý cảnh báo, cập nhật lịch qua API |
| NURSE_A | PB01–PB03 | Điều khiển, nạp thuốc và xử lý cảnh báo cho hộp phụ trách |
| NURSE_B | PB04–PB06 | Như NURSE_A, theo nhóm hộp được giao |
| FAMILY01 | PB01 | Xem lịch, trạng thái và lịch sử của PB01 |

1. Đăng nhập **ADMIN01**, chọn PB01 và mở **Tổng quan** để xem mô hình, bấm vào từng ngăn. Chức năng **Mô phỏng thao tác** trên mô hình dùng để thử tương tác trực quan.
2. Trên Docker, tạo sự kiện bằng nút trên mạch Wokwi rồi kiểm tra **Lịch sử**. Trong Python local, dùng bảng mô phỏng ở mục **Thiết bị**.
3. Đăng xuất, vào lại bằng **NURSE_A** để kiểm tra danh sách ba hộp và mục **Nạp thuốc**. Thử **FAMILY01** để kiểm tra danh sách một hộp và quyền chỉ xem.

**Vì sao còn có API key?** Trình duyệt dùng tài khoản và mật khẩu. Gateway kiểm tra mật khẩu đã băm và cấp cookie phiên HttpOnly. Các chương trình gọi API tự động vẫn có thể xác thực bằng header `Authorization: Bearer …` để tương thích với tích hợp cũ. Mỗi khóa gắn với một danh tính và chịu cùng giới hạn vai trò, phạm vi hộp. License Wokwi chỉ dùng cho extension mô phỏng.

## 4. Chạy trực tiếp bằng Python trên Windows

Cài Python 3.11–3.13 và Git. Các lệnh dưới đây dùng **Git Bash**, từ thư mục dự án.

```bash
python -m venv .venv
source .venv/Scripts/activate
python -m pip install -r gateway/requirements.txt
cp -n gateway/.env.local.example gateway/.env
python -m gateway
```

Giữ terminal đang chạy và mở **http://127.0.0.1:5000**. Những lần sau chỉ cần kích hoạt môi trường và chạy `python -m gateway`. Dừng bằng **Ctrl+C**. Nếu chưa cấu hình mật khẩu seed, đọc mật khẩu lần đầu bằng `cat gateway/data/pillbox.initial-password` ở terminal khác. Khi dùng Python MSYS2, nếu môi trường tạo thư mục `bin`, kích hoạt bằng `source .venv/bin/activate`.

Nếu gặp `did not find executable` trỏ đến Python đã bị di chuyển, mở Git Bash mới và tạo một môi trường với tên mới bằng `python -m venv .venv-local`, rồi dùng đường dẫn kích hoạt tương ứng và cài lại requirements.

### Quét mã trong bản local

Đăng nhập bằng tài khoản điều dưỡng hoặc quản trị. Vào **Nạp thuốc → Mở máy quét**, cho phép camera và đưa mã vạch vào khung. Có thể nhập mã rồi nhấn Enter để tra cứu khi máy thiếu camera. Thử `MED001` với **PB01, ngăn 1**. Muốn thử bằng camera, dùng nhãn Code 128 chứa đúng chuỗi `MED001`.

Với bao bì thực tế, người quản lý cần kiểm tra thuốc, hàm lượng và quy cách trước khi gắn mã bao bì với thuốc tương ứng trong danh mục. Chạy lệnh dưới đây tại máy Gateway và thay hai đối số bằng giá trị đã đối chiếu.

```bash
python -m gateway.register_barcode MA_VACH_TREN_BAO_BI MA_THUOC_TRONG_DANH_MUC
```

Trong Docker, thêm `docker compose exec gateway` trước lệnh Python. Sau khi tra cứu, chọn **Dùng mã thuốc này → Xác minh mã** để tiếp tục nạp.

## 5. Kiểm thử firmware bằng Wokwi

Chạy Docker Compose theo mục 2. Cài PlatformIO IDE và Wokwi Simulator trong VS Code, mở thư mục chứa `wokwi.toml`. Mạch PB01 kết nối Wi-Fi Wokwi-GUEST và broker `host.wokwi.internal:1883`. Mosquitto mở cổng này trên loopback của máy tính. Nếu có `include/config/Secrets.h` riêng, kiểm tra địa chỉ và cổng MQTT trong đó. Trong PlatformIO chọn **esp32s2_wokwi → Build**, hoặc chạy trong Git Bash:

```bash
"$HOME/.platformio/penv/Scripts/platformio.exe" run -e esp32s2_wokwi
```

Chờ **SUCCESS**, rồi nhấn **F1 → Wokwi: Start Simulator**. Nếu được hỏi license, dùng **Wokwi: Request a New License** với tài khoản của bạn. Mở web, đăng nhập, chọn **PB01**, chờ heartbeat. Nhập `TIME 09:00` trong **Wokwi Terminal**, nhấn Enter và bấm nút ngăn 2 trên mạch. Kiểm tra sự kiện của PB01 trong **Lịch sử**. Dùng `TIME 20:00` để thử ngăn 3. Khi Wokwi báo thiếu `firmware.bin`, kiểm tra kết quả build và thư mục `.pio/build/esp32s2_wokwi/`.

**Thử mở ngăn từ hai nguồn:** Đăng nhập bằng điều dưỡng hoặc quản trị. Khi mạch đang nhắc ngăn 2, mở ngăn 3 trên mô hình để thử *Mở sai ngăn*, sau đó bấm nút ngăn 2 trên mạch để thử *Xác nhận lấy đúng giờ*. Trong **Lịch sử**, kiểm tra kết quả và số ngăn của hai lần mở. Lệnh từ web cần firmware có hỗ trợ `OPEN_SLOT` và hộp đang trực tuyến. Thao tác đóng ngăn chỉ thay đổi góc xem trên mô hình.

## 6. Kiểm tra và triển khai

- Nếu vùng 3D trống sau khi cập nhật, khởi động lại Gateway hoặc build lại container rồi nhấn **Ctrl+Shift+R**. Dùng trình duyệt hỗ trợ WebGL 2 và bật tăng tốc đồ họa nếu trình duyệt báo lỗi WebGL.
- Chạy kiểm thử Gateway trong môi trường Python bằng `python -m unittest discover -s gateway/tests`.
- Để triển khai với broker riêng, MQTT/TLS và HTTPS, dùng cấu hình care theo [hướng dẫn triển khai](deploy/README.md). Sau khi stack chạy, đặt mật khẩu bằng `docker compose -f deploy/compose.yaml exec gateway python -m gateway.accounts passwd ADMIN01` và mở **https://localhost:8443**.
