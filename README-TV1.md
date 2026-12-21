# TV1 — Nền tảng và xác thực

 ## Chạy dự án
Mở thư mục chứa index.html bằng VS Code Live Server hoặc chạy `python -m http.server 8000` trong thư mục này và truy cập http://localhost:8000/. Không mở trực tiếp bằng file:// vì fetch và jQuery.load cần HTTP.

## Tài khoản mẫu
- admin@elearning.com / Admin@123
- instructor1@elearning.com, instructor2@elearning.com / Teacher@123
- student1@elearning.com, student2@elearning.com, student3@elearning.com / Student@123

## Hợp đồng tích hợp
Các script theo thứ tự: jQuery, config, storage, utils, auth, toast, layout, JS trang. Trong JS trang dùng `$(async function(){ await DB.ready; /* xử lý */ });` để đảm bảo dữ liệu đã được nạp. DB.get trả mảng rỗng nếu chưa có key; DB.add trả item, DB.update trả bản ghi mới hoặc null, DB.remove trả boolean. Auth.login/register trả user không có password hoặc throw Error; Auth.currentUser trả user hoặc null; Auth.requireRole trả user hoặc null và chuyển trang login nếu không hợp lệ. Dùng try/catch và Toast.error(error.message). CONFIG.BASE_URL là đường dẫn gốc; nối với thumbnail hoặc đường dẫn component. Đặt `<div id="sidebar"></div>` tại vị trí sidebar mong muốn trong trang quản lý. Layout tự bảo vệ các trang theo thư mục role, ngoại trừ student/courses và student/course-detail là trang công khai (quyết định tạm thời). TV5 đã triển khai dashboard admin, quản lý người dùng/khóa học/danh mục và làm bài kiểm tra; xem README-TV5.md để biết cách kiểm thử.

## Schema dữ liệu dùng trong project
- `users`: id, name, email, password, role, status, createdAt; giảng viên có thêm specialty, bio.
- `categories`: id, name.
- `courses`: id, instructorId, categoryId, title, desc, price, level, thumbnail, status.
- `sections` và `chapters`: id, courseId, title, order. Hai key giữ cùng ID chương để tương thích các phần đang dùng hai tên gọi.
- `lessons`: id, courseId, sectionId, chapterId, title, videoUrl, content, duration, order; `chapterTitle` và `chapterOrder` là trường hỗ trợ giao diện giảng viên.
- `materials`: id, lessonId, name, fileUrl.
- `enrollments`: id, userId, courseId, date.
- `progress`: id, userId, lessonId, completed.
- `quizzes`: id, courseId, title, duration, passScore, questions[]; mỗi câu gồm id, content, options[4], correct (chỉ số 0-3).
- `attempts`: id, userId, quizId, score (thang 10), answers[], submittedAt; có thể có correctCount và totalQuestions để hiển thị nhanh kết quả.
- `DB.init` nạp dữ liệu JSON khi key chưa có. Khi nâng phiên bản seed, migration chỉ bổ sung ID mẫu mới và không ghi đè bản ghi localStorage hiện có.

## Dữ liệu khóa học và tương thích
- Bộ dữ liệu demo hiện có 15 khóa học, 6 danh mục, 30 chương, 60 bài học và 15 bài kiểm tra.
- `sections`/`sectionId` được giữ cho luồng học viên; `chapters`/`chapterId` là bản tương thích với code giảng viên. Các ID chương tương ứng giống nhau.
- storage.js chạy seed migration một lần (`2026-12-tv5-catalog-2`) để thêm ID mẫu mới chưa có mà không ghi đè các bản ghi localStorage đã tồn tại.
- Xem README-TV5.md để biết phạm vi chức năng và kịch bản kiểm thử TV5.

## Giới hạn
jQuery 3.6.1 có sẵn được đóng gói nội bộ. Xác thực localStorage và mật khẩu dạng văn bản chỉ dành cho mô phỏng đồ án; không có bảo mật thực sự, không gửi email thật. Bài học chỉ là nội dung mẫu ngắn, videoUrl để trống. TV5 có dashboard/quản trị/bài kiểm tra theo README-TV5.md. Các chức năng front-end dùng localStorage chỉ phù hợp mô phỏng đồ án, không phải hệ thống production.
