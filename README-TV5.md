# TV5 — Admin và bài kiểm tra học viên

## Phạm vi đã triển khai

### Quản trị viên
- Dashboard: tổng người dùng, khóa học, lượt đăng ký và doanh thu mô phỏng.
- Biểu đồ lượt đăng ký theo 6 tháng gần nhất và số khóa học theo danh mục (Chart.js CDN).
- Quản lý người dùng: tìm kiếm, lọc role/status, duyệt giảng viên, khóa/mở khóa tài khoản. Không cho admin tự khóa chính mình.
- Quản lý khóa học: xem chi tiết, duyệt `pending` thành `published`, ẩn `published` và hiển thị lại `hidden`.
- Quản lý danh mục: thêm/sửa/xóa; không cho xóa danh mục đang được khóa học sử dụng.

### Bài kiểm tra học viên
- Chỉ tài khoản `student` đã đăng ký khóa tương ứng mới được làm bài.
- Đọc câu hỏi theo schema `id`, `content`, `options`, `correct`.
- Đồng hồ đếm ngược theo `duration` (phút); thời điểm bắt đầu và câu trả lời được lưu thành bản nháp trong localStorage để không đặt lại thời gian khi refresh.
- Có xác nhận trước khi nộp; tự động nộp khi hết giờ.
- Chấm điểm thang 10, lưu `attempts`, hiển thị số câu đúng/sai và đáp án chi tiết.
- Trang kết quả chỉ cho chủ sở hữu lượt làm xem.

## Dữ liệu mẫu
- 15 khóa học, 6 danh mục.
- 30 chương, 60 bài học, 15 bài kiểm tra (mỗi bài 5 câu hỏi).
- Có tài liệu ghi chú Markdown tải cục bộ cho 10 khóa học bổ sung.
- Dữ liệu chương được cung cấp ở cả `sections` và `chapters`; bài học giữ `sectionId` cho phần học viên và có thêm `chapterId` để tương thích code giảng viên.

## Cập nhật localStorage ở bản đã chạy trước đó

`assets/js/common/storage.js` có migration seed phiên bản `2026-12-tv5-catalog-2`. Khi mở bản cập nhật bằng HTTP lần đầu, ứng dụng bổ sung những ID mẫu mới chưa có vào các key categories/courses/sections/chapters/lessons/materials/quizzes. Bản ghi người dùng đã có không bị ghi đè. Nếu người dùng đã xóa một bản ghi mẫu từ trước, migration một lần này có thể thêm lại bản ghi đó.

Không cần xóa toàn bộ localStorage để nhận 10 khóa học mới. Chỉ khi muốn quay về dữ liệu demo sạch mới xóa các key dữ liệu và `elearning_seed_version` trong DevTools > Application > Local Storage.

## Tài khoản và kiểm thử

- Admin: `admin@elearning.com` / `Admin@123`
- Giảng viên: `instructor1@elearning.com` / `Teacher@123`
- Học viên: `student1@elearning.com` / `Student@123`

Các lượt ghi danh mẫu hiện có để thử quiz: học viên `student1` đã đăng ký khóa `c1` và `c3`; học viên `student2` đã đăng ký `c1`; học viên `student3` đã đăng ký `c2`.

## Cách chạy

Trong thư mục project, chạy:

```bash
python -m http.server 8000
```

Mở `http://localhost:8000/`. Không mở trực tiếp `index.html` bằng `file://` vì ứng dụng dùng `fetch` và `jQuery.load`.

## Giới hạn của đồ án

Dữ liệu và quyền truy cập được mô phỏng bằng localStorage ở phía trình duyệt, không phải cơ chế bảo mật production. Người dùng có kiến thức kỹ thuật có thể xem hoặc chỉnh dữ liệu localStorage và mã JavaScript. Chart.js lấy từ CDN nên cần kết nối mạng để hiện biểu đồ; nếu CDN không tải được, phần thống kê số vẫn hoạt động. VideoUrl của các bài học mẫu để trống để giảng viên bổ sung liên kết video thực tế.
