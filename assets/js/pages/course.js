// pages/course.js - TV2: khám phá khóa học
// Dùng chung cho 4 trang, phân biệt bằng <body data-page="home|courses|course-detail|my-courses">
$(async function () {
  'use strict';
  try {
    await DB.ready;   // chờ nạp dữ liệu mẫu vào localStorage (xem README-TV1)
  } catch (e) { Toast.error(e.message); return; }

  const PAGE = document.body.dataset.page;
  const PER_PAGE = 9;
  const STUDENT_URL = CONFIG.BASE_URL + 'pages/student/';
  const LOGIN_URL = CONFIG.BASE_URL + 'pages/auth/login.html';

  /* ---------- Hàm hỗ trợ ---------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const same = (a, b) => String(a) === String(b);
  const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
  const assetUrl = p => !p ? '' : (/^(https?:|data:)/.test(p) ? p : CONFIG.BASE_URL + String(p).replace(/^\//, ''));

  const LEVELS = { beginner: 'Cơ bản', intermediate: 'Trung bình', advanced: 'Nâng cao' };
  const levelLabel = l => LEVELS[String(l).toLowerCase()] || l || '';

  const publishedCourses = () => DB.get('courses').filter(c => c.status === 'published');
  const findById = (key, id) => DB.get(key).find(x => same(x.id, id)) || null;
  const instructorName = id => (findById('users', id) || {}).name || 'Giảng viên';
  const categoryName = id => (findById('categories', id) || {}).name || 'Khác';

  const priceHtml = price => Number(price) > 0
    ? `<span class="course-price">${esc(formatPrice(price))}</span>`
    : '<span class="course-price course-price-free">Miễn phí</span>';

  // Chương (key "chapters") và bài học (key "lessons", có sẵn courseId + chapterId)
  const courseChapters = courseId => DB.get('chapters').filter(c => same(c.courseId, courseId)).sort(byOrder);
  const courseLessons = courseId => {
    const lessons = DB.get('lessons').filter(l => same(l.courseId, courseId));
    const chapters = courseChapters(courseId);
    const pos = l => { const i = chapters.findIndex(c => same(c.id, l.chapterId)); return i < 0 ? 999 : i; };
    return lessons.sort((a, b) => pos(a) - pos(b) || byOrder(a, b));   // đúng thứ tự học
  };

  // Tiến độ = số bài đã hoàn thành / tổng số bài
  function progressOf(userId, courseId) {
    const lessons = courseLessons(courseId);
    const doneIds = DB.get('progress')
      .filter(p => same(p.userId, userId) && p.completed)
      .map(p => String(p.lessonId));
    const done = lessons.filter(l => doneIds.includes(String(l.id)));
    const next = lessons.find(l => !doneIds.includes(String(l.id))) || lessons[0] || null;
    return { total: lessons.length, done: done.length, percent: lessons.length ? Math.round(done.length / lessons.length * 100) : 0, nextLessonId: next ? next.id : null };
  }
  const isEnrolled = (userId, courseId) => DB.get('enrollments').some(e => same(e.userId, userId) && same(e.courseId, courseId));

  // Thẻ khóa học dùng chung cho trang chủ, danh sách, khóa học của tôi
  function cardHtml(c, footHtml) {
    const url = STUDENT_URL + 'course-detail.html?id=' + encodeURIComponent(c.id);
    const img = c.thumbnail ? `<img src="${esc(assetUrl(c.thumbnail))}" alt="" loading="lazy">` : '';
    return `<div class="col-4"><article class="card course-card">
      <a class="course-thumb" href="${url}" aria-label="${esc(c.title)}">${img}</a>
      <div class="course-card-body">
        <span class="badge">${esc(levelLabel(c.level))}</span>
        <h3 class="course-card-title"><a href="${url}">${esc(c.title)}</a></h3>
        <div class="course-meta">${esc(instructorName(c.instructorId))} · ${esc(categoryName(c.categoryId))}</div>
        ${footHtml || `<div class="course-card-foot">${priceHtml(c.price)}<a class="btn btn-outline btn-sm" href="${url}">Xem chi tiết</a></div>`}
      </div></article></div>`;
  }
  const emptyBox = html => `<div class="col-12"><div class="alert">${html}</div></div>`;

  /* ---------- Trang chủ ---------- */
  function initHome() {
    const courses = publishedCourses();
    const cats = DB.get('categories').map(cat => ({ cat, n: courses.filter(c => same(c.categoryId, cat.id)).length })).filter(x => x.n > 0);
    $('#homeCategories').html(cats.length
      ? cats.map(x => `<a class="course-cat-item" href="${STUDENT_URL}courses.html?categoryId=${encodeURIComponent(x.cat.id)}">${esc(x.cat.name)}<span class="course-cat-count">${x.n} khóa</span></a>`).join('')
      : '<p>Chưa có danh mục nào.</p>');

    const featured = courses.slice().reverse().slice(0, 6);   // 6 khóa published mới nhất
    $('#homeCourses').html(featured.length ? featured.map(c => cardHtml(c)).join('') : emptyBox('Chưa có khóa học nào được xuất bản.'));

    $('#homeSearchForm').on('submit', function (e) {
      e.preventDefault();
      const q = $.trim($('#homeSearchInput').val());
      location.href = STUDENT_URL + 'courses.html' + (q ? '?q=' + encodeURIComponent(q) : '');
    });
  }

  /* ---------- Danh sách khóa học ---------- */
  let currentPage = 1;

  function initCourses() {
    const courses = publishedCourses();
    DB.get('categories').forEach(cat => $('#filterCategory').append(`<option value="${esc(cat.id)}">${esc(cat.name)}</option>`));
    [...new Set(courses.map(c => c.level).filter(Boolean))]
      .forEach(l => $('#filterLevel').append(`<option value="${esc(l)}">${esc(levelLabel(l))}</option>`));

    const q = getQueryParam('q'), cat = getQueryParam('categoryId');
    if (q) $('#searchInput').val(q);
    if (cat) $('#filterCategory').val(cat);

    $('#searchInput').on('input', () => { currentPage = 1; renderCourses(); });
    $('#filterCategory, #filterPrice, #filterLevel, #sortBy').on('change', () => { currentPage = 1; renderCourses(); });
    $('#pagination').on('click', '[data-page]', function () {
      currentPage = Number(this.dataset.page);
      renderCourses();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    renderCourses();
  }

  function renderCourses() {
    const kw = $.trim($('#searchInput').val()).toLowerCase();
    const cat = $('#filterCategory').val(), price = $('#filterPrice').val(), level = $('#filterLevel').val(), sort = $('#sortBy').val();

    const all = publishedCourses().map((c, i) => ({ ...c, _idx: i }));   // _idx: thứ tự thêm vào, dùng cho "mới nhất"
    const result = all.filter(c => {
      if (kw && !String(c.title).toLowerCase().includes(kw)) return false;   // không phân biệt hoa thường
      if (cat && !same(c.categoryId, cat)) return false;
      if (level && c.level !== level) return false;
      const p = Number(c.price) || 0;
      if (price === 'free') return p === 0;
      if (price) { const [min, max] = price.split('-'); if (p <= 0 || p < Number(min) || (max !== 'max' && p >= Number(max))) return false; }
      return true;
    });
    if (sort === 'price-asc') result.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') result.sort((a, b) => b.price - a.price);
    else result.sort((a, b) => b._idx - a._idx);

    const totalPages = Math.max(1, Math.ceil(result.length / PER_PAGE));
    currentPage = Math.min(currentPage, totalPages);
    const items = result.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);

    $('#resultCount').text(`Tìm thấy ${result.length} khóa học`);
    $('#courseList').html(items.length ? items.map(c => cardHtml(c)).join('') : emptyBox('Không có khóa học phù hợp. Hãy thử bỏ bớt bộ lọc.'));

    let html = '';
    if (totalPages > 1) {
      html += `<button class="btn btn-sm btn-outline" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>Trước</button>`;
      for (let i = 1; i <= totalPages; i++) html += `<button class="btn btn-sm btn-outline ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
      html += `<button class="btn btn-sm btn-outline" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>Sau</button>`;
    }
    $('#pagination').html(html);
  }

  /* ---------- Chi tiết khóa học ---------- */
  function initDetail() {
    const course = findById('courses', getQueryParam('id'));
    const $box = $('#courseDetail');
    if (!course || course.status !== 'published') {
      $box.html(`<div class="alert">Không tìm thấy khóa học. <a href="${STUDENT_URL}courses.html">Quay lại danh sách</a></div>`);
      return;
    }
    document.title = course.title;

    const lessons = courseLessons(course.id);
    const chapters = courseChapters(course.id);
    const minutes = lessons.reduce((s, l) => s + (Number(l.duration) || 0), 0);
    const secHtml = chapters.map((ch, i) => {
      const ls = lessons.filter(l => same(l.chapterId, ch.id));
      return `<div class="course-sec ${i === 0 ? 'is-open' : ''}">
        <button type="button" class="course-sec-toggle" aria-expanded="${i === 0}"><span>${esc(ch.title)}</span><span class="course-sec-count">${ls.length} bài</span></button>
        <ul class="course-sec-lessons">${ls.length ? ls.map(l => `<li><span>${esc(l.title)}</span><span class="course-meta">${l.duration ? l.duration + ' phút' : ''}</span></li>`).join('') : '<li>Chưa có bài học.</li>'}</ul>
      </div>`;
    }).join('');

    $box.html(`
      <div class="course-detail-head">
        <div class="course-detail-info">
          <span class="badge">${esc(categoryName(course.categoryId))}</span>
          <h1>${esc(course.title)}</h1>
          <div class="course-facts">
            <span>Giảng viên: ${esc(instructorName(course.instructorId))}</span>
            <span>Trình độ: ${esc(levelLabel(course.level))}</span>
            <span>${chapters.length} chương, ${lessons.length} bài${minutes ? ', ' + minutes + ' phút' : ''}</span>
          </div>
          <h2 class="mb-1">Mô tả khóa học</h2>
          <p>${esc(course.desc)}</p>
        </div>
        <aside class="card course-detail-side">
          <div class="course-thumb">${course.thumbnail ? `<img src="${esc(assetUrl(course.thumbnail))}" alt="">` : ''}</div>
          <div class="course-side-body">${priceHtml(course.price)}<div id="enrollArea"></div></div>
        </aside>
      </div>
      <div class="course-curriculum-head"><h2>Nội dung khóa học</h2>
        <button type="button" id="toggleAll" class="btn btn-outline btn-sm">Mở rộng tất cả</button></div>
      ${secHtml || '<div class="alert">Khóa học chưa có nội dung.</div>'}`);

    $box.on('click', '.course-sec-toggle', function () {
      const open = $(this).closest('.course-sec').toggleClass('is-open').hasClass('is-open');
      $(this).attr('aria-expanded', open);
    });
    let allOpen = false;
    $('#toggleAll').on('click', function () {
      allOpen = !allOpen;
      $('.course-sec').toggleClass('is-open', allOpen).find('.course-sec-toggle').attr('aria-expanded', allOpen);
      $(this).text(allOpen ? 'Thu gọn tất cả' : 'Mở rộng tất cả');
    });
    renderEnroll(course);
  }

  function renderEnroll(course) {
    const user = Auth.currentUser();
    const $a = $('#enrollArea');
    if (user && user.role === 'student' && isEnrolled(user.id, course.id)) {
      $a.html(`<a class="btn btn-primary" href="${STUDENT_URL}learn.html?courseId=${encodeURIComponent(course.id)}">Vào học</a>`);
      return;
    }
    $a.html('<button type="button" id="btnEnroll" class="btn btn-primary">Đăng ký học</button>');
    $('#btnEnroll').on('click', function () {
      const u = Auth.currentUser();
      if (!u) { location.href = LOGIN_URL; return; }                       // chưa đăng nhập -> login
      if (u.role !== 'student') { Toast.error('Chỉ tài khoản học viên mới đăng ký được khóa học.'); return; }
      try {
        if (!isEnrolled(u.id, course.id))                                   // không đăng ký trùng
          DB.add('enrollments', { id: uid(), userId: u.id, courseId: course.id, date: new Date().toISOString() });
        Toast.success('Đăng ký khóa học thành công!');
        renderEnroll(course);
      } catch (err) { Toast.error(err.message); }
    });
  }

  /* ---------- Khóa học của tôi ---------- */
  function initMyCourses() {
    const user = Auth.requireRole('student');   // chuyển về login nếu sai role
    if (!user) return;
    const html = DB.get('enrollments').filter(e => same(e.userId, user.id)).map(e => {
      const c = findById('courses', e.courseId);
      if (!c) return '';
      const p = progressOf(user.id, c.id);
      const learn = `${STUDENT_URL}learn.html?courseId=${encodeURIComponent(c.id)}` + (p.nextLessonId != null ? `&lessonId=${encodeURIComponent(p.nextLessonId)}` : '');
      return cardHtml(c, `<div class="progress" role="progressbar" aria-valuenow="${p.percent}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar" style="width:${p.percent}%"></div></div>
        <div class="course-progress-text">${p.done}/${p.total} bài, hoàn thành ${p.percent}%</div>
        <div class="course-card-foot"><span></span><a class="btn btn-primary btn-sm" href="${learn}">Tiếp tục học</a></div>`);
    }).join('');
    $('#myCourses').html(html || emptyBox(`Bạn chưa đăng ký khóa học nào. <a href="${STUDENT_URL}courses.html">Tìm khóa học</a>`));
  }

  /* ---------- Khởi chạy theo trang ---------- */
  ({ home: initHome, courses: initCourses, 'course-detail': initDetail, 'my-courses': initMyCourses }[PAGE] || (() => {}))();
});
