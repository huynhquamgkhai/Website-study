/* pages/instructor.js - TV4: phía giảng viên.
   Dùng chung cho 7 trang, phân biệt bằng <body data-page="...">
   Cấu trúc dữ liệu theo seed hiện tại: chapters, lessons.chapterId (xem README-TV1). */
(function () {
  const ME = Auth.requireRole('instructor');   // phân quyền: chỉ giảng viên active
  if (!ME) return;                              // đã bị chuyển về trang đăng nhập

  /* ================= Hằng số & hàm phụ ================= */
  const STATUS = { draft: 'Nháp', pending: 'Chờ duyệt', published: 'Đã xuất bản', hidden: 'Đã ẩn' };
  const LETTERS = ['A', 'B', 'C', 'D'];
  const PASS_DEFAULT = 5;   // điểm đạt mặc định, thang 10

  // Chống XSS khi chèn dữ liệu người dùng vào HTML
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const same = (a, b) => String(a) === String(b);
  const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
  const nextOrder = list => Math.max(0, ...list.map(x => x.order || 0)) + 1;
  const isUrl = v => /^https?:\/\/\S+$/i.test(v);
  const isUrlOrAsset = v => isUrl(v) || /^assets\/\S+$/.test(v);
  // Đường dẫn assets/... là tương đối so với gốc dự án -> ghép BASE_URL
  const toHref = v => !v ? '#' : isUrl(v) ? v : isUrlOrAsset(v) ? CONFIG.BASE_URL + v : '#';
  const statusBadge = s => `<span class="badge ins-status-${esc(s)}">${esc(STATUS[s] || s)}</span>`;
  const levelLabel = l => ({ beginner: 'Cơ bản', intermediate: 'Trung cấp', advanced: 'Nâng cao' }[l] || l || '');

  /* ---- Truy vấn dữ liệu: chỉ lấy khóa học của chính mình ---- */
  const myCourses = () => DB.get('courses').filter(c => same(c.instructorId, ME.id));
  const getMyCourse = id => myCourses().find(c => same(c.id, id)) || null;
  const myCourseIds = () => myCourses().map(c => String(c.id));
  const getMyQuiz = id => DB.get('quizzes').find(q => same(q.id, id) && myCourseIds().includes(String(q.courseId))) || null;

  // Chuẩn hóa câu hỏi: đọc được cả content/correct và question/correctAnswer
  function normQ(q) {
    const opts = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
    while (opts.length < 4) opts.push('');
    const c = Number(q.correct != null ? q.correct : q.correctAnswer);
    return { id: q.id || uid(), content: q.content != null ? q.content : (q.question || ''), options: opts, correct: c >= 0 && c <= 3 ? c : 0 };
  }

  /* ---- Xóa dây chuyền ---- */
  function deleteLesson(id) {
    DB.set('materials', DB.get('materials').filter(m => !same(m.lessonId, id)));
    DB.set('progress', DB.get('progress').filter(p => !same(p.lessonId, id)));
    DB.remove('lessons', id);
  }
  function deleteChapter(id) {
    DB.get('lessons').filter(l => same(l.chapterId, id)).forEach(l => deleteLesson(l.id));
    DB.remove('chapters', id);
  }
  function deleteQuiz(id) {
    DB.set('attempts', DB.get('attempts').filter(a => !same(a.quizId, id)));
    DB.remove('quizzes', id);
  }
  function deleteCourse(id) {
    DB.get('chapters').filter(c => same(c.courseId, id)).forEach(c => deleteChapter(c.id));
    DB.get('lessons').filter(l => same(l.courseId, id)).forEach(l => deleteLesson(l.id));   // bài mồ côi (nếu có)
    DB.get('quizzes').filter(q => same(q.courseId, id)).forEach(q => deleteQuiz(q.id));
    DB.set('enrollments', DB.get('enrollments').filter(e => !same(e.courseId, id)));
    DB.remove('courses', id);
  }

  // Đổi thứ tự: đánh lại số 1..n rồi hoán đổi với phần tử kề (dir = -1 lên, +1 xuống)
  function reorder(key, siblings, id, dir) {
    const arr = siblings.slice().sort(byOrder);
    const i = arr.findIndex(x => same(x.id, id)), j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    arr.forEach((x, k) => DB.update(key, x.id, { order: k + 1 }));
  }

  // Đồng bộ chapterTitle/chapterOrder trong từng bài giảng theo chương (seed lưu kèm các trường này)
  function syncChapters(courseId) {
    const lessons = DB.get('lessons');
    DB.get('chapters').filter(c => same(c.courseId, courseId)).forEach(ch => {
      lessons.filter(l => same(l.chapterId, ch.id)).forEach(l => {
        if (l.chapterTitle !== ch.title || l.chapterOrder !== ch.order)
          DB.update('lessons', l.id, { chapterTitle: ch.title, chapterOrder: ch.order });
      });
    });
  }

  // Chuyển trang sau một chút để người dùng kịp thấy Toast
  const goLater = url => setTimeout(() => { location.href = url; }, 800);

  /* ---- Modal dựng bằng class .modal/.card dùng chung ----
     onSubmit($form) trả về chuỗi lỗi để giữ modal mở, hoặc không trả gì để đóng */
  function openModal(title, bodyHtml, onSubmit, okText, okClass) {
    const $m = $('<div class="modal" role="dialog" aria-modal="true">' +
      '<form class="card" novalidate><h3 class="mb-2"></h3><div class="ins-modal-body"></div>' +
      '<span class="form-error ins-modal-error"></span>' +
      '<div class="flex mt-2"><button type="submit" class="btn"></button>' +
      '<button type="button" class="btn btn-outline" data-close>Hủy</button></div></form></div>');
    $m.find('h3').text(title);
    $m.find('.ins-modal-body').html(bodyHtml);
    $m.find('[type=submit]').text(okText || 'Lưu').addClass(okClass || 'btn-primary');
    const close = () => { $(document).off('keydown.insmodal'); $m.remove(); };
    $m.on('click', '[data-close]', close);
    $m.on('mousedown', e => { if (e.target === $m[0]) close(); });
    $(document).on('keydown.insmodal', e => { if (e.key === 'Escape') close(); });
    $m.find('form').on('submit', e => {
      e.preventDefault();
      const err = onSubmit($(e.currentTarget));
      if (err) $m.find('.ins-modal-error').text(err); else close();
    });
    $('body').append($m);
    $m.find('input:not([type=radio]),textarea').first().trigger('focus');
  }
  const confirmBox = (title, msg, onOk) =>
    openModal(title, '<p>' + esc(msg) + '</p>', () => { onOk(); }, 'Xóa', 'btn-danger');

  // Hiện danh sách khóa học để chọn (khi trang thiếu ?courseId)
  function coursePicker($box, page) {
    const list = myCourses();
    if (!list.length) {
      $box.html('<div class="alert">Bạn chưa có khóa học nào. <a href="course-form.html">Tạo khóa học</a></div>');
      return;
    }
    $box.html('<p class="mb-2">Chọn khóa học:</p><div class="grid">' + list.map(c =>
      `<a class="card ins-pick" href="${page}?courseId=${encodeURIComponent(c.id)}"><strong>${esc(c.title)}</strong><br>${statusBadge(c.status)}</a>`).join('') + '</div>');
  }

  // Báo không có quyền / không tìm thấy rồi quay về danh sách
  function denyAndBack(msg, url) { Toast.error(msg); goLater(url); }

  /* ================= TRANG: dashboard ================= */
  function pageDashboard() {
    const courses = myCourses(), ids = courses.map(c => String(c.id));
    const students = new Set(DB.get('enrollments').filter(e => ids.includes(String(e.courseId))).map(e => String(e.userId)));
    const quizzes = DB.get('quizzes').filter(q => ids.includes(String(q.courseId)));

    $('#ins-welcome').text('Xin chào, ' + ME.name + '!');
    $('#stat-courses').text(courses.length);
    $('#stat-students').text(students.size);
    $('#stat-quizzes').text(quizzes.length);

    const recent = courses.slice(-5).reverse();   // khóa thêm sau cùng nằm cuối mảng
    $('#ins-recent').html(recent.length ? recent.map(c =>
      `<tr><td>${esc(c.title)}</td><td>${statusBadge(c.status)}</td><td>${formatPrice(c.price)}</td>
       <td><a class="btn btn-outline btn-sm" href="course-form.html?id=${encodeURIComponent(c.id)}">Sửa</a></td></tr>`).join('')
      : '<tr><td colspan="4" class="text-center">Chưa có khóa học nào.</td></tr>');
  }

  /* ================= TRANG: courses (danh sách) ================= */
  function pageCourses() {
    const catName = id => (DB.get('categories').find(c => same(c.id, id)) || {}).name || '—';
    const $body = $('#ins-course-body');

    function render() {
      const kw = $.trim($('#ins-search').val()).toLowerCase(), st = $('#ins-filter-status').val();
      const rows = myCourses().filter(c =>
        (!st || c.status === st) && (!kw || String(c.title).toLowerCase().includes(kw)));
      $body.html(rows.length ? rows.map(c => {
        const id = encodeURIComponent(c.id);
        return `<tr>
          <td>${c.thumbnail ? `<img class="ins-thumb" src="${esc(toHref(c.thumbnail))}" alt="">` : ''}</td>
          <td>${esc(c.title)}</td><td>${esc(catName(c.categoryId))}</td><td>${formatPrice(c.price)}</td>
          <td>${esc(levelLabel(c.level))}</td><td>${statusBadge(c.status)}</td>
          <td><div class="ins-actions">
            <a class="btn btn-outline btn-sm" href="course-form.html?id=${id}">Sửa</a>
            <a class="btn btn-outline btn-sm" href="curriculum.html?courseId=${id}">Nội dung</a>
            <a class="btn btn-outline btn-sm" href="students.html?courseId=${id}">Học viên</a>
            ${c.status === 'draft' ? `<button class="btn btn-primary btn-sm" data-act="submit" data-id="${esc(c.id)}">Gửi duyệt</button>` : ''}
            <button class="btn btn-danger btn-sm" data-act="delete" data-id="${esc(c.id)}">Xóa</button>
          </div></td></tr>`;
      }).join('') : '<tr><td colspan="7" class="text-center">Không có khóa học phù hợp.</td></tr>');
    }

    $('#ins-search').on('input', render);
    $('#ins-filter-status').on('change', render);

    $body.on('click', '[data-act]', function () {
      const id = $(this).data('id'), c = getMyCourse(id);
      if (!c) return Toast.error('Bạn không có quyền với khóa học này.');
      if ($(this).data('act') === 'submit') {
        DB.update('courses', c.id, { status: 'pending' });
        Toast.success('Đã gửi duyệt khóa học.');
        render();
      } else {
        const n = new Set(DB.get('enrollments').filter(e => same(e.courseId, c.id)).map(e => e.userId)).size;
        confirmBox('Xóa khóa học',
          `Xóa khóa học "${c.title}"? Toàn bộ chương, bài giảng, tài liệu, bài kiểm tra và ${n} lượt đăng ký của khóa học sẽ bị xóa. Không thể hoàn tác.`,
          () => { deleteCourse(c.id); Toast.success('Đã xóa khóa học.'); render(); });
      }
    });
    render();
  }

  /* ================= TRANG: course-form (thêm/sửa) ================= */
  function pageCourseForm() {
    const id = getQueryParam('id');
    let course = null;
    if (id) {
      course = getMyCourse(id);
      if (!course) return denyAndBack('Không tìm thấy khóa học hoặc bạn không có quyền sửa.', 'courses.html');
    }

    $('#f-category').html('<option value="">-- Chọn danh mục --</option>' +
      DB.get('categories').map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(''));

    function showPreview() {
      const v = $.trim($('#f-thumb').val()), $img = $('#ins-thumb-preview');
      if (v && isUrlOrAsset(v)) $img.attr('src', toHref(v)).removeClass('hidden'); else $img.addClass('hidden');
    }

    if (course) {
      $('#ins-form-title').text('Sửa khóa học');
      document.title = 'Sửa khóa học';
      $('#f-title').val(course.title); $('#f-desc').val(course.desc);
      $('#f-category').val(course.categoryId); $('#f-level').val(course.level);
      $('#f-price').val(course.price); $('#f-thumb').val(course.thumbnail || '');
      if (course.status !== 'draft') $('#ins-note').removeClass('hidden');
      showPreview();
    }
    $('#f-thumb').on('input', showPreview);

    function save(submitForReview) {
      $('[data-err]').text('');
      const data = {
        title: $.trim($('#f-title').val()), desc: $.trim($('#f-desc').val()),
        categoryId: $('#f-category').val(), level: $('#f-level').val(),
        price: Number($('#f-price').val()), thumbnail: $.trim($('#f-thumb').val())
      };
      const err = {};
      if (data.title.length < 3) err.title = 'Tiêu đề phải có ít nhất 3 ký tự.';
      if (!data.desc) err.desc = 'Vui lòng nhập mô tả.';
      if (!data.categoryId) err.categoryId = 'Vui lòng chọn danh mục.';
      if (!(data.price >= 0) || $('#f-price').val() === '') err.price = 'Giá phải là số không âm.';
      if (data.thumbnail && !isUrlOrAsset(data.thumbnail)) err.thumbnail = 'Ảnh bìa phải là URL bắt đầu bằng http:// hoặc https://.';
      if (Object.keys(err).length) {
        $.each(err, (k, m) => $('[data-err="' + k + '"]').text(m));
        return;
      }
      data.status = submitForReview ? 'pending' : 'draft';   // lưu xong = draft; gửi duyệt = pending
      if (course) DB.update('courses', course.id, data);
      else DB.add('courses', Object.assign({ id: uid(), instructorId: ME.id }, data));
      Toast.success(submitForReview ? 'Đã lưu và gửi duyệt khóa học.' : 'Đã lưu khóa học (Nháp).');
      $('#course-form button').prop('disabled', true);
      goLater('courses.html');
    }
    $('#btn-save-draft').on('click', () => save(false));
    $('#btn-save-submit').on('click', () => save(true));
    $('#course-form').on('submit', e => { e.preventDefault(); save(false); });
  }

  /* ================= TRANG: curriculum (chương, bài, tài liệu) ================= */
  function pageCurriculum() {
    const cid = getQueryParam('courseId'), $box = $('#ins-curriculum');
    if (!cid) {
      $('#ins-cur-title').text('Chọn khóa học');
      $('#ins-add-section').addClass('hidden');
      return coursePicker($box, 'curriculum.html');
    }
    const course = getMyCourse(cid);
    if (!course) { $('#ins-add-section').addClass('hidden'); return denyAndBack('Không tìm thấy khóa học hoặc bạn không có quyền.', 'courses.html'); }
    $('#ins-cur-title').text('Nội dung: ' + course.title);

    const chaptersOf = () => DB.get('chapters').filter(c => same(c.courseId, cid)).sort(byOrder);
    const lessonsOf = chId => DB.get('lessons').filter(l => same(l.chapterId, chId)).sort(byOrder);

    function render() {
      const chs = chaptersOf(), mats = DB.get('materials');
      if (!chs.length) { $box.html('<div class="alert">Chưa có chương nào. Hãy thêm chương đầu tiên.</div>'); return; }
      $box.html(chs.map((s, si) => {
        const ls = lessonsOf(s.id);
        return `<section class="card ins-section">
          <div class="ins-section-head">
            <h3>Chương ${si + 1}: ${esc(s.title)}</h3>
            <div class="ins-actions">
              <button class="btn btn-outline btn-sm" data-act="sec-up" data-id="${esc(s.id)}" ${si === 0 ? 'disabled' : ''} aria-label="Chuyển chương lên">↑</button>
              <button class="btn btn-outline btn-sm" data-act="sec-down" data-id="${esc(s.id)}" ${si === chs.length - 1 ? 'disabled' : ''} aria-label="Chuyển chương xuống">↓</button>
              <button class="btn btn-outline btn-sm" data-act="sec-edit" data-id="${esc(s.id)}">Sửa</button>
              <button class="btn btn-danger btn-sm" data-act="sec-del" data-id="${esc(s.id)}">Xóa</button>
              <button class="btn btn-primary btn-sm" data-act="les-add" data-id="${esc(s.id)}">+ Bài giảng</button>
            </div>
          </div>
          <div class="ins-lessons">${ls.length ? ls.map((l, li) => {
            const ms = mats.filter(m => same(m.lessonId, l.id));
            return `<div class="ins-lesson">
              <div class="ins-lesson-head">
                <span><strong>${si + 1}.${li + 1} ${esc(l.title)}</strong> ${l.videoUrl ? '<span class="badge">Có video</span>' : ''}
                  ${l.duration ? `<small class="ins-empty">· ${esc(l.duration)} phút</small>` : ''}</span>
                <div class="ins-actions">
                  <button class="btn btn-outline btn-sm" data-act="les-up" data-id="${esc(l.id)}" ${li === 0 ? 'disabled' : ''} aria-label="Chuyển bài lên">↑</button>
                  <button class="btn btn-outline btn-sm" data-act="les-down" data-id="${esc(l.id)}" ${li === ls.length - 1 ? 'disabled' : ''} aria-label="Chuyển bài xuống">↓</button>
                  <button class="btn btn-outline btn-sm" data-act="les-edit" data-id="${esc(l.id)}">Sửa</button>
                  <button class="btn btn-danger btn-sm" data-act="les-del" data-id="${esc(l.id)}">Xóa</button>
                  <button class="btn btn-outline btn-sm" data-act="mat-add" data-id="${esc(l.id)}">+ Tài liệu</button>
                </div>
              </div>
              ${ms.length ? '<ul class="ins-materials">' + ms.map(m =>
                `<li><a href="${esc(toHref(m.fileUrl))}" target="_blank" rel="noopener">${esc(m.name)}</a>
                  <button class="btn btn-outline btn-sm" data-act="mat-edit" data-id="${esc(m.id)}">Sửa</button>
                  <button class="btn btn-danger btn-sm" data-act="mat-del" data-id="${esc(m.id)}">Xóa</button></li>`).join('') + '</ul>' : ''}
            </div>`;
          }).join('') : '<p class="ins-empty">Chương này chưa có bài giảng.</p>'}</div>
        </section>`;
      }).join(''));
    }

    /* --- Modal chương --- */
    function chapterModal(ch) {
      openModal(ch ? 'Sửa chương' : 'Thêm chương',
        `<div class="form-group"><label class="form-label">Tiêu đề chương *</label>
         <input class="form-control" name="title" maxlength="150" value="${esc(ch && ch.title)}"></div>`,
        $f => {
          const title = $.trim($f.find('[name=title]').val());
          if (!title) return 'Vui lòng nhập tiêu đề chương.';
          if (ch) { DB.update('chapters', ch.id, { title }); syncChapters(cid); }
          else DB.add('chapters', { id: uid(), courseId: cid, title, order: nextOrder(chaptersOf()) });
          Toast.success('Đã lưu chương.'); render();
        });
    }

    /* --- Modal bài giảng --- */
    function lessonModal(ch, les) {
      openModal(les ? 'Sửa bài giảng' : 'Thêm bài giảng',
        `<div class="form-group"><label class="form-label">Tiêu đề *</label>
           <input class="form-control" name="title" maxlength="150" value="${esc(les && les.title)}"></div>
         <div class="form-group"><label class="form-label">Link video (videoUrl)</label>
           <input class="form-control" name="videoUrl" placeholder="https://..." value="${esc(les && les.videoUrl)}"></div>
         <div class="form-group"><label class="form-label">Thời lượng (phút)</label>
           <input class="form-control" name="duration" type="number" min="1" max="600" value="${esc((les && les.duration) || 15)}"></div>
         <div class="form-group"><label class="form-label">Nội dung</label>
           <textarea class="form-control" name="content" rows="5">${esc(les && les.content)}</textarea></div>`,
        $f => {
          const title = $.trim($f.find('[name=title]').val()),
                videoUrl = $.trim($f.find('[name=videoUrl]').val()),
                content = $.trim($f.find('[name=content]').val()),
                duration = Number($f.find('[name=duration]').val());
          if (!title) return 'Vui lòng nhập tiêu đề bài giảng.';
          if (videoUrl && !isUrlOrAsset(videoUrl)) return 'Link video phải bắt đầu bằng http:// hoặc https://.';
          if (!Number.isInteger(duration) || duration < 1 || duration > 600) return 'Thời lượng từ 1 đến 600 phút.';
          if (les) DB.update('lessons', les.id, { title, videoUrl, content, duration });
          else DB.add('lessons', {
            id: uid(), courseId: cid, chapterId: ch.id, sectionId: ch.id, chapterTitle: ch.title, chapterOrder: ch.order,
            title, content, videoUrl, duration, order: nextOrder(lessonsOf(ch.id))
          });
          Toast.success('Đã lưu bài giảng.'); render();
        });
    }

    /* --- Modal tài liệu --- */
    function materialModal(lessonId, mat) {
      openModal(mat ? 'Sửa tài liệu' : 'Thêm tài liệu',
        `<div class="form-group"><label class="form-label">Tên tài liệu *</label>
           <input class="form-control" name="name" maxlength="150" value="${esc(mat && mat.name)}"></div>
         <div class="form-group"><label class="form-label">Link file (fileUrl) *</label>
           <input class="form-control" name="fileUrl" placeholder="https://..." value="${esc(mat && mat.fileUrl)}"></div>`,
        $f => {
          const name = $.trim($f.find('[name=name]').val()), fileUrl = $.trim($f.find('[name=fileUrl]').val());
          if (!name) return 'Vui lòng nhập tên tài liệu.';
          if (!isUrlOrAsset(fileUrl)) return 'Link file phải bắt đầu bằng http:// hoặc https://.';
          if (mat) DB.update('materials', mat.id, { name, fileUrl });
          else DB.add('materials', { id: uid(), lessonId, name, fileUrl });
          Toast.success('Đã lưu tài liệu.'); render();
        });
    }

    $('#ins-add-section').on('click', () => chapterModal(null));

    // Chỉ thao tác trên dữ liệu thuộc khóa học của mình
    const findChap = id => chaptersOf().find(s => same(s.id, id));
    const findLes = id => { const l = DB.get('lessons').find(x => same(x.id, id)); return l && findChap(l.chapterId) ? l : null; };
    const findMat = id => { const m = DB.get('materials').find(x => same(x.id, id)); return m && findLes(m.lessonId) ? m : null; };

    $box.on('click', '[data-act]', function () {
      const act = $(this).data('act'), id = $(this).data('id');
      switch (act) {
        case 'sec-up': case 'sec-down':
          reorder('chapters', chaptersOf(), id, act === 'sec-up' ? -1 : 1); syncChapters(cid); render(); break;
        case 'sec-edit': { const s = findChap(id); if (s) chapterModal(s); break; }
        case 'sec-del': { const s = findChap(id); if (s) confirmBox('Xóa chương',
          `Xóa chương "${s.title}" cùng toàn bộ bài giảng và tài liệu bên trong?`,
          () => { deleteChapter(s.id); Toast.success('Đã xóa chương.'); render(); }); break; }
        case 'les-add': { const s = findChap(id); if (s) lessonModal(s, null); break; }
        case 'les-up': case 'les-down': { const l = findLes(id);
          if (l) { reorder('lessons', lessonsOf(l.chapterId), id, act === 'les-up' ? -1 : 1); render(); } break; }
        case 'les-edit': { const l = findLes(id); if (l) lessonModal(findChap(l.chapterId), l); break; }
        case 'les-del': { const l = findLes(id); if (l) confirmBox('Xóa bài giảng',
          `Xóa bài giảng "${l.title}" cùng các tài liệu đính kèm?`,
          () => { deleteLesson(l.id); Toast.success('Đã xóa bài giảng.'); render(); }); break; }
        case 'mat-add': { const l = findLes(id); if (l) materialModal(l.id, null); break; }
        case 'mat-edit': { const m = findMat(id); if (m) materialModal(m.lessonId, m); break; }
        case 'mat-del': { const m = findMat(id); if (m) confirmBox('Xóa tài liệu', `Xóa tài liệu "${m.name}"?`,
          () => { DB.remove('materials', m.id); Toast.success('Đã xóa tài liệu.'); render(); }); break; }
      }
    });
    render();
  }

  /* ================= TRANG: quizzes (danh sách) ================= */
  function pageQuizzes() {
    const courses = myCourses(), $sel = $('#ins-quiz-course'), $body = $('#ins-quiz-body');
    $sel.html('<option value="">Tất cả khóa học</option>' +
      courses.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join(''));
    const pre = getQueryParam('courseId');
    if (pre && getMyCourse(pre)) $sel.val(pre);

    function render() {
      const cid = $sel.val(), ids = courses.map(c => String(c.id));
      $('#ins-new-quiz').attr('href', 'quiz-form.html' + (cid ? '?courseId=' + encodeURIComponent(cid) : ''));
      const list = DB.get('quizzes').filter(q => ids.includes(String(q.courseId)) && (!cid || same(q.courseId, cid)));
      $body.html(list.length ? list.map(q => {
        const c = courses.find(x => same(x.id, q.courseId));
        return `<tr><td>${esc(q.title)}</td><td>${esc(c ? c.title : '')}</td><td>${esc(q.duration)} phút</td>
          <td>${q.passScore == null ? '—' : esc(q.passScore)}</td><td>${(q.questions || []).length}</td>
          <td><div class="ins-actions">
            <a class="btn btn-outline btn-sm" href="quiz-form.html?id=${encodeURIComponent(q.id)}">Sửa / Câu hỏi</a>
            <button class="btn btn-danger btn-sm" data-act="del" data-id="${esc(q.id)}">Xóa</button>
          </div></td></tr>`;
      }).join('') : '<tr><td colspan="6" class="text-center">Chưa có bài kiểm tra nào.</td></tr>');
    }
    $sel.on('change', render);
    $body.on('click', '[data-act=del]', function () {
      const q = getMyQuiz($(this).data('id'));
      if (!q) return Toast.error('Bạn không có quyền với bài kiểm tra này.');
      confirmBox('Xóa bài kiểm tra', `Xóa bài kiểm tra "${q.title}" cùng toàn bộ câu hỏi và kết quả làm bài?`,
        () => { deleteQuiz(q.id); Toast.success('Đã xóa bài kiểm tra.'); render(); });
    });
    render();
  }

  /* ================= TRANG: quiz-form (thông tin + câu hỏi) ================= */
  function pageQuizForm() {
    const courses = myCourses();
    if (!courses.length) {
      $('#quiz-form,#ins-questions-card').addClass('hidden');
      return $('#ins-form-title').after('<div class="alert">Bạn cần tạo khóa học trước khi tạo bài kiểm tra. <a href="course-form.html">Tạo khóa học</a></div>');
    }
    const id = getQueryParam('id');
    let quizId = null;
    if (id) {
      const q = getMyQuiz(id);
      if (!q) return denyAndBack('Không tìm thấy bài kiểm tra hoặc bạn không có quyền sửa.', 'quizzes.html');
      quizId = q.id;
      $('#ins-form-title').text('Sửa bài kiểm tra');
    }

    $('#q-course').html('<option value="">-- Chọn khóa học --</option>' +
      courses.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join(''));

    if (quizId) {
      const q = getMyQuiz(quizId);
      $('#q-course').val(q.courseId); $('#q-title').val(q.title);
      $('#q-duration').val(q.duration); $('#q-pass').val(q.passScore != null ? q.passScore : 5);
    } else {
      const pre = getQueryParam('courseId');
      if (pre && getMyCourse(pre)) $('#q-course').val(pre);
      $('#ins-questions-card').addClass('hidden');   // lưu bài kiểm tra xong mới thêm câu hỏi
    }

    $('#quiz-form').on('submit', function (e) {
      e.preventDefault();
      $('[data-err]').text('');
      const data = {
        courseId: $('#q-course').val(), title: $.trim($('#q-title').val()),
        duration: Number($('#q-duration').val()), passScore: Number($('#q-pass').val())
      };
      const err = {};
      if (!data.courseId || !getMyCourse(data.courseId)) err.courseId = 'Vui lòng chọn khóa học của bạn.';
      if (!data.title) err.title = 'Vui lòng nhập tên bài kiểm tra.';
      if (!Number.isInteger(data.duration) || data.duration < 1 || data.duration > 300) err.duration = 'Thời gian từ 1 đến 300 phút.';
      if ($('#q-pass').val() === '' || !(data.passScore >= 0 && data.passScore <= 10)) err.passScore = 'Điểm đạt từ 0 đến 10.';
      if (Object.keys(err).length) { $.each(err, (k, m) => $('[data-err="' + k + '"]').text(m)); return; }

      if (quizId) {
        DB.update('quizzes', quizId, data);
        Toast.success('Đã lưu bài kiểm tra.');
      } else {
        const nq = Object.assign({ id: uid(), questions: [] }, data);
        DB.add('quizzes', nq);
        Toast.success('Đã tạo bài kiểm tra. Hãy thêm câu hỏi.');
        $('#quiz-form button').prop('disabled', true);
        goLater('quiz-form.html?id=' + encodeURIComponent(nq.id));
      }
    });

    if (!quizId) return;

    /* --- Câu hỏi --- */
    const questions = () => (getMyQuiz(quizId).questions || []).map(normQ);
    const saveQuestions = arr => DB.update('quizzes', quizId, { questions: arr });

    function renderQuestions() {
      const qs = questions();
      $('#ins-q-count').text(qs.length);
      $('#ins-questions').html(qs.length ? qs.map((q, i) =>
        `<div class="ins-question">
          <div class="ins-question-head"><strong>Câu ${i + 1}.</strong> ${esc(q.content)}</div>
          <ul class="ins-options">${q.options.map((o, k) =>
            `<li class="${k === q.correct ? 'ins-option-correct' : ''}">${LETTERS[k]}. ${esc(o)}${k === q.correct ? ' ✓' : ''}</li>`).join('')}</ul>
          <div class="ins-actions">
            <button class="btn btn-outline btn-sm" data-act="q-edit" data-idx="${i}">Sửa</button>
            <button class="btn btn-danger btn-sm" data-act="q-del" data-idx="${i}">Xóa</button>
          </div></div>`).join('') : '<div class="alert">Chưa có câu hỏi nào.</div>');
    }

    function questionModal(idx) {
      const qs = questions();
      const cur = idx >= 0 ? qs[idx] : { content: '', options: ['', '', '', ''], correct: 0 };
      openModal(idx >= 0 ? 'Sửa câu hỏi' : 'Thêm câu hỏi',
        `<div class="form-group"><label class="form-label">Nội dung câu hỏi *</label>
           <textarea class="form-control" name="content" rows="3">${esc(cur.content)}</textarea></div>
         <p class="form-label">Các đáp án (chọn nút tròn cạnh đáp án đúng) *</p>
         ${LETTERS.map((L, i) => `<div class="ins-option-row">
           <input type="radio" name="correct" value="${i}" ${i === cur.correct ? 'checked' : ''} aria-label="Đáp án ${L} là đáp án đúng">
           <strong>${L}</strong>
           <input class="form-control" name="opt${i}" maxlength="200" placeholder="Đáp án ${L}" value="${esc(cur.options[i])}"></div>`).join('')}`,
        $f => {
          const content = $.trim($f.find('[name=content]').val());
          const options = [0, 1, 2, 3].map(i => $.trim($f.find('[name=opt' + i + ']').val()));
          const correct = Number($f.find('[name=correct]:checked').val());
          if (!content) return 'Vui lòng nhập nội dung câu hỏi.';
          if (options.some(o => !o)) return 'Vui lòng nhập đủ 4 đáp án.';
          if (new Set(options).size < 4) return 'Các đáp án không được trùng nhau.';
          if (!(correct >= 0 && correct <= 3)) return 'Vui lòng chọn đáp án đúng.';
          // Ghi cả 2 cặp trường (content/correct theo phân công, question/correctAnswer theo seed)
          // để trang làm bài của TV5 đọc kiểu nào cũng chạy.
          const item = { id: cur.id || uid(), content, question: content, options, correct, correctAnswer: correct };
          if (idx >= 0) qs[idx] = item; else qs.push(item);
          // Các câu khác (cũ) cũng được chuẩn hóa thành đủ 2 cặp trường khi lưu
          saveQuestions(qs.map(q => Object.assign({ question: q.content, correctAnswer: q.correct }, q)));
          Toast.success('Đã lưu câu hỏi.'); renderQuestions();
        });
    }

    $('#ins-add-question').on('click', () => questionModal(-1));
    $('#ins-questions').on('click', '[data-act]', function () {
      const idx = Number($(this).data('idx'));
      if ($(this).data('act') === 'q-edit') return questionModal(idx);
      confirmBox('Xóa câu hỏi', `Xóa câu ${idx + 1}?`, () => {
        const qs = questions(); qs.splice(idx, 1);
        saveQuestions(qs.map(q => Object.assign({ question: q.content, correctAnswer: q.correct }, q)));
        Toast.success('Đã xóa câu hỏi.'); renderQuestions();
      });
    });
    renderQuestions();
  }

  /* ================= TRANG: students (học viên + CSV) ================= */
  function pageStudents() {
    const courses = myCourses(), $sel = $('#ins-student-course'), $body = $('#ins-student-body');
    if (!courses.length) {
      $('#ins-export').prop('disabled', true);
      $('.ins-table-wrap').closest('.card').html('<div class="alert">Bạn chưa có khóa học nào.</div>');
      return $sel.closest('.card').addClass('hidden');
    }
    let cid = getQueryParam('courseId');
    if (cid && !getMyCourse(cid)) { Toast.error('Bạn không có quyền xem khóa học này.'); cid = null; }
    if (!cid) cid = courses[0].id;   // mặc định khóa đầu tiên
    $sel.html(courses.map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')).val(cid);
    $sel.on('change', () => { location.search = '?courseId=' + encodeURIComponent($sel.val()); });

    // Tính dữ liệu từng học viên của khóa
    function buildData() {
      const chIds = DB.get('chapters').filter(c => same(c.courseId, cid)).map(c => String(c.id));
      const lessonIds = new Set(DB.get('lessons').filter(l => chIds.includes(String(l.chapterId))).map(l => String(l.id)));
      const quizzes = DB.get('quizzes').filter(q => same(q.courseId, cid));
      const attempts = DB.get('attempts'), progress = DB.get('progress'), users = DB.get('users');
      const seen = new Set();
      const rows = DB.get('enrollments').filter(e => {
        if (!same(e.courseId, cid) || seen.has(String(e.userId))) return false;
        seen.add(String(e.userId)); return true;
      }).map(e => {
        const u = users.find(x => same(x.id, e.userId));
        const done = new Set(progress.filter(p => same(p.userId, e.userId) && p.completed && lessonIds.has(String(p.lessonId)))
          .map(p => String(p.lessonId))).size;
        const total = lessonIds.size;
        const scores = quizzes.map(q => {
          const a = attempts.filter(x => same(x.userId, e.userId) && same(x.quizId, q.id));
          return a.length ? Math.max(...a.map(x => Number(x.score) || 0)) : null;   // điểm cao nhất
        });
        return { name: u ? u.name : '(tài khoản đã xóa)', email: u ? u.email : '', date: e.date,
                 done, total, pct: total ? Math.round(done * 100 / total) : 0, scores };
      });
      return { rows, quizzes };
    }

    const data = buildData();
    $body.html(data.rows.length ? data.rows.map((r, i) =>
      `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(formatDate(r.date))}</td>
        <td><div class="progress" role="progressbar" aria-valuenow="${r.pct}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar" style="width:${r.pct}%"></div></div>
          <small>${r.pct}% (${r.done}/${r.total} bài)</small></td>
        <td>${data.quizzes.length ? data.quizzes.map((q, k) => {
          const s = r.scores[k], pass = q.passScore != null ? q.passScore : 5;
          return `${esc(q.title)}: <strong>${s == null ? '—' : s}</strong>${s != null && s >= pass ? ' ✓' : ''}`;
        }).join('<br>') : '<span class="ins-empty">Chưa có bài kiểm tra</span>'}</td></tr>`).join('')
      : '<tr><td colspan="6" class="text-center">Chưa có học viên đăng ký khóa học này.</td></tr>');

    // Xuất CSV (có BOM để Excel đọc đúng tiếng Việt)
    const csvCell = v => {
      let s = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // tránh CSV injection
      return '"' + s.replace(/"/g, '""') + '"';
    };
    $('#ins-export').on('click', function () {
      if (!data.rows.length) return Toast.error('Chưa có học viên để xuất.');
      const head = ['Họ tên', 'Email', 'Ngày đăng ký', 'Số bài hoàn thành', 'Tổng số bài', 'Tiến độ (%)']
        .concat(data.quizzes.map(q => 'Điểm: ' + q.title));
      const lines = [head].concat(data.rows.map(r =>
        [r.name, r.email, formatDate(r.date), r.done, r.total, r.pct].concat(r.scores.map(s => s == null ? '' : s))));
      const csv = '\uFEFF' + lines.map(l => l.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'hoc-vien-' + cid + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      Toast.success('Đã xuất file CSV.');
    });
  }

  /* ================= Khởi chạy: chờ DB nạp dữ liệu mẫu rồi chọn trang ================= */
  const PAGES = {
    'dashboard': pageDashboard, 'courses': pageCourses, 'course-form': pageCourseForm,
    'curriculum': pageCurriculum, 'quizzes': pageQuizzes, 'quiz-form': pageQuizForm, 'students': pageStudents
  };
  DB.ready.then(() => {
    const run = PAGES[$('body').data('page')];
    if (run) run();
  }).catch(err => Toast.error(err.message));
})();