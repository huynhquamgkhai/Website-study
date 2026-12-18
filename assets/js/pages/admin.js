/* TV5 - Quản trị viên. Chỉ dùng DB/Auth và các thư viện chung của nhóm. */
(function () {
  'use strict';

  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const same = (a, b) => String(a) === String(b);
  const ROLE_LABEL = { student: 'Học viên', instructor: 'Giảng viên', admin: 'Quản trị viên' };
  const STATUS_LABEL = { active: 'Đang hoạt động', pending: 'Chờ duyệt', locked: 'Đã khóa' };
  const COURSE_STATUS = { draft: 'Nháp', pending: 'Chờ duyệt', published: 'Đã xuất bản', hidden: 'Đã ẩn' };
  const levelLabel = level => ({ beginner: 'Cơ bản', intermediate: 'Trung cấp', advanced: 'Nâng cao' }[level] || level || '—');
  const dateLabel = value => value ? (formatDate(value) || '—') : '—';

  function showError(error) {
    console.error(error);
    Toast.error(error && error.message ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.');
  }

  function renderDashboard() {
    const users = DB.get('users');
    const courses = DB.get('courses');
    const enrollments = DB.get('enrollments');
    const categories = DB.get('categories');
    const userById = new Map(users.map(user => [String(user.id), user]));
    const courseById = new Map(courses.map(course => [String(course.id), course]));
    const revenue = enrollments.reduce((sum, enrollment) => {
      const course = courseById.get(String(enrollment.courseId));
      return sum + (course ? Number(course.price) || 0 : 0);
    }, 0);

    const stats = [
      { label: 'Tổng người dùng', value: users.length, detail: `${users.filter(u => u.role === 'student').length} học viên · ${users.filter(u => u.role === 'instructor').length} giảng viên`, icon: '👥' },
      { label: 'Khóa học', value: courses.length, detail: `${courses.filter(c => c.status === 'published').length} khóa đang xuất bản`, icon: '📚' },
      { label: 'Lượt đăng ký', value: enrollments.length, detail: 'Tổng lượt ghi danh vào khóa học', icon: '📝' },
      { label: 'Doanh thu mô phỏng', value: formatPrice(revenue), detail: 'Tổng giá khóa học theo lượt đăng ký', icon: '💰' }
    ];
    $('#adm-dashboard-stats').html(stats.map(stat => `
      <article class="card adm-stat-card"><div class="adm-stat-top"><span>${esc(stat.label)}</span><span class="adm-stat-icon" aria-hidden="true">${stat.icon}</span></div>
      <strong>${esc(stat.value)}</strong><small>${esc(stat.detail)}</small></article>`).join(''));

    // 6 tháng gần nhất, bao gồm cả tháng không phát sinh đăng ký.
    const now = new Date();
    const months = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('vi-VN', { month: 'short', year: '2-digit' }), count: 0 });
    }
    const monthMap = new Map(months.map(item => [item.key, item]));
    enrollments.forEach(item => {
      const d = new Date(item.date);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthMap.has(key)) monthMap.get(key).count += 1;
    });

    const categoryCounts = categories.map(category => ({
      label: category.name,
      count: courses.filter(course => same(course.categoryId, category.id)).length
    })).filter(item => item.count > 0);

    if (window.Chart) {
      const enrollmentCanvas = document.getElementById('adm-enrollment-chart');
      const categoryCanvas = document.getElementById('adm-category-chart');
      if (enrollmentCanvas) {
        if (enrollmentCanvas._chart) enrollmentCanvas._chart.destroy();
        enrollmentCanvas._chart = new Chart(enrollmentCanvas, {
          type: 'line',
          data: { labels: months.map(x => x.label), datasets: [{ label: 'Lượt đăng ký', data: months.map(x => x.count), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.12)', fill: true, tension: .3, pointRadius: 4 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
      }
      if (categoryCanvas) {
        if (categoryCanvas._chart) categoryCanvas._chart.destroy();
        categoryCanvas._chart = new Chart(categoryCanvas, {
          type: 'doughnut',
          data: { labels: categoryCounts.map(x => x.label), datasets: [{ data: categoryCounts.map(x => x.count), backgroundColor: ['#2563eb', '#0f766e', '#7c3aed', '#ea580c', '#0891b2', '#65a30d'] }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
        });
      }
    } else {
      $('#adm-enrollment-fallback, #adm-category-fallback').removeClass('hidden');
      $('#adm-enrollment-chart, #adm-category-chart').addClass('hidden');
    }

    const recent = enrollments.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 7);
    $('#adm-recent-enrollments').html(recent.length ? recent.map(item => {
      const user = userById.get(String(item.userId));
      const course = courseById.get(String(item.courseId));
      return `<tr><td>${esc(user ? user.name : 'Tài khoản không còn tồn tại')}</td><td>${esc(course ? course.title : 'Khóa học không còn tồn tại')}</td><td>${esc(dateLabel(item.date))}</td><td>${esc(course ? formatPrice(course.price) : '—')}</td></tr>`;
    }).join('') : '<tr><td colspan="4" class="adm-empty">Chưa có lượt đăng ký nào.</td></tr>');
  }

  function renderUsers() {
    const search = String($('#adm-user-search').val() || '').trim().toLocaleLowerCase('vi');
    const role = $('#adm-user-role').val() || '';
    const status = $('#adm-user-status').val() || '';
    const current = Auth.currentUser();
    const users = DB.get('users').filter(user => {
      const haystack = `${user.name || ''} ${user.email || ''}`.toLocaleLowerCase('vi');
      return (!search || haystack.includes(search)) && (!role || user.role === role) && (!status || user.status === status);
    }).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    $('#adm-user-count').text(`Hiển thị ${users.length} tài khoản`);
    $('#adm-users-body').html(users.length ? users.map(user => {
      let actions = '';
      if (user.role === 'instructor' && user.status === 'pending') {
        actions += `<button class="btn btn-primary btn-sm" data-user-action="approve" data-id="${esc(user.id)}">Duyệt giảng viên</button>`;
      }
      if (user.status === 'active' && !(current && same(current.id, user.id))) {
        actions += `<button class="btn btn-danger btn-sm" data-user-action="lock" data-id="${esc(user.id)}">Khóa</button>`;
      } else if (user.status === 'locked') {
        actions += `<button class="btn btn-outline btn-sm" data-user-action="unlock" data-id="${esc(user.id)}">Mở khóa</button>`;
      }
      if (!actions) actions = '<span class="adm-muted">Không có thao tác</span>';
      return `<tr><td><strong>${esc(user.name)}</strong><small class="adm-cell-sub">${esc(user.email)}</small>${current && same(current.id, user.id) ? '<span class="adm-you-tag">Bạn</span>' : ''}</td>
        <td>${esc(ROLE_LABEL[user.role] || user.role)}</td><td>${esc(dateLabel(user.createdAt))}</td>
        <td><span class="adm-status adm-status-${esc(user.status)}">${esc(STATUS_LABEL[user.status] || user.status)}</span></td><td><div class="adm-actions">${actions}</div></td></tr>`;
    }).join('') : '<tr><td colspan="5" class="adm-empty">Không tìm thấy tài khoản phù hợp.</td></tr>');
  }

  function handleUserAction(action, id) {
    const user = DB.get('users').find(item => same(item.id, id));
    if (!user) return Toast.error('Không tìm thấy tài khoản.');
    const current = Auth.currentUser();
    try {
      if (action === 'approve') {
        if (user.role !== 'instructor' || user.status !== 'pending') throw Error('Tài khoản này không ở trạng thái chờ duyệt.');
        DB.update('users', user.id, { status: 'active' });
        Toast.success('Đã duyệt tài khoản giảng viên.');
      } else if (action === 'lock') {
        if (current && same(current.id, user.id)) throw Error('Bạn không thể tự khóa tài khoản của mình.');
        if (user.status !== 'active') throw Error('Chỉ có thể khóa tài khoản đang hoạt động.');
        if (!window.confirm(`Bạn có chắc muốn khóa tài khoản ${user.name}?`)) return;
        DB.update('users', user.id, { status: 'locked' });
        Toast.success('Đã khóa tài khoản.');
      } else if (action === 'unlock') {
        if (user.status !== 'locked') throw Error('Tài khoản này không bị khóa.');
        DB.update('users', user.id, { status: 'active' });
        Toast.success('Đã mở khóa tài khoản.');
      }
      renderUsers();
    } catch (error) { showError(error); }
  }

  function renderCourses() {
    const search = String($('#adm-course-search').val() || '').trim().toLocaleLowerCase('vi');
    const status = $('#adm-course-status').val() || '';
    const users = new Map(DB.get('users').map(user => [String(user.id), user]));
    const categories = new Map(DB.get('categories').map(category => [String(category.id), category]));
    const courses = DB.get('courses').filter(course => {
      return (!search || String(course.title || '').toLocaleLowerCase('vi').includes(search)) && (!status || course.status === status);
    }).sort((a, b) => String(a.title).localeCompare(String(b.title), 'vi'));

    $('#adm-course-count').text(`Hiển thị ${courses.length}/${DB.get('courses').length} khóa học`);
    $('#adm-courses-body').html(courses.length ? courses.map(course => {
      let actions = `<button class="btn btn-outline btn-sm" data-course-action="detail" data-id="${esc(course.id)}">Chi tiết</button>`;
      if (course.status === 'pending') actions += `<button class="btn btn-primary btn-sm" data-course-action="approve" data-id="${esc(course.id)}">Duyệt</button>`;
      if (course.status === 'published') actions += `<button class="btn btn-danger btn-sm" data-course-action="hide" data-id="${esc(course.id)}">Ẩn</button>`;
      if (course.status === 'hidden') actions += `<button class="btn btn-primary btn-sm" data-course-action="show" data-id="${esc(course.id)}">Hiện</button>`;
      return `<tr><td><strong>${esc(course.title)}</strong><small class="adm-cell-sub">${esc(levelLabel(course.level))}</small></td>
        <td>${esc(users.get(String(course.instructorId))?.name || 'Chưa xác định')}</td>
        <td>${esc(categories.get(String(course.categoryId))?.name || 'Chưa phân loại')}</td>
        <td>${esc(formatPrice(course.price))}</td><td><span class="adm-status adm-course-status-${esc(course.status)}">${esc(COURSE_STATUS[course.status] || course.status)}</span></td>
        <td><div class="adm-actions">${actions}</div></td></tr>`;
    }).join('') : '<tr><td colspan="6" class="adm-empty">Không tìm thấy khóa học phù hợp.</td></tr>');
  }

  function showCourseDetail(course) {
    const instructor = DB.get('users').find(user => same(user.id, course.instructorId));
    const category = DB.get('categories').find(item => same(item.id, course.categoryId));
    const sections = DB.get('sections').filter(item => same(item.courseId, course.id)).sort((a, b) => (a.order || 0) - (b.order || 0));
    const chapters = DB.get('chapters').filter(item => same(item.courseId, course.id));
    const unitIds = new Set([...sections, ...chapters].map(item => String(item.id)));
    const lessons = DB.get('lessons').filter(item => unitIds.has(String(item.sectionId || item.chapterId)));
    const lessonCount = lessons.length;
    const html = `<div class="adm-modal-backdrop" role="presentation"><section class="card adm-modal" role="dialog" aria-modal="true" aria-labelledby="adm-modal-title">
      <div class="adm-modal-head"><h2 id="adm-modal-title">Chi tiết khóa học</h2><button type="button" class="adm-modal-close" aria-label="Đóng">×</button></div>
      <h3>${esc(course.title)}</h3><p class="adm-muted">${esc(course.desc || 'Chưa có mô tả.')}</p>
      <dl class="adm-detail-grid"><div><dt>Giảng viên</dt><dd>${esc(instructor?.name || 'Chưa xác định')}</dd></div><div><dt>Danh mục</dt><dd>${esc(category?.name || 'Chưa phân loại')}</dd></div><div><dt>Giá</dt><dd>${esc(formatPrice(course.price))}</dd></div><div><dt>Trình độ</dt><dd>${esc(levelLabel(course.level))}</dd></div><div><dt>Trạng thái</dt><dd>${esc(COURSE_STATUS[course.status] || course.status)}</dd></div><div><dt>Nội dung</dt><dd>${sections.length || chapters.length} chương · ${lessonCount} bài học</dd></div></dl>
      <div class="adm-modal-actions"><button type="button" class="btn btn-primary adm-modal-close">Đóng</button></div>
    </section></div>`;
    $('body').append(html);
  }

  function handleCourseAction(action, id) {
    const course = DB.get('courses').find(item => same(item.id, id));
    if (!course) return Toast.error('Không tìm thấy khóa học.');
    if (action === 'detail') return showCourseDetail(course);
    try {
      if (action === 'approve') {
        if (course.status !== 'pending') throw Error('Khóa học không ở trạng thái chờ duyệt.');
        DB.update('courses', course.id, { status: 'published' });
        Toast.success('Đã duyệt và xuất bản khóa học.');
      } else if (action === 'hide') {
        if (course.status !== 'published') throw Error('Chỉ có thể ẩn khóa học đã xuất bản.');
        if (!window.confirm(`Ẩn khóa học "${course.title}"? Học viên sẽ không thấy khóa học này trong danh sách công khai.`)) return;
        DB.update('courses', course.id, { status: 'hidden' });
        Toast.success('Đã ẩn khóa học.');
      } else if (action === 'show') {
        if (course.status !== 'hidden') throw Error('Khóa học này không ở trạng thái đã ẩn.');
        DB.update('courses', course.id, { status: 'published' });
        Toast.success('Đã hiển thị lại khóa học.');
      }
      renderCourses();
    } catch (error) { showError(error); }
  }

  function resetCategoryForm() {
    $('#adm-category-id').val('');
    $('#adm-category-name').val('');
    $('#adm-category-form-title').text('Thêm danh mục');
    $('#adm-category-save').text('Thêm danh mục');
    $('#adm-category-cancel').addClass('hidden');
  }

  function renderCategories() {
    const courses = DB.get('courses');
    const categories = DB.get('categories').slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));
    $('#adm-categories-body').html(categories.length ? categories.map(category => {
      const count = courses.filter(course => same(course.categoryId, category.id)).length;
      return `<tr><td><strong>${esc(category.name)}</strong></td><td>${count}</td><td><div class="adm-actions"><button class="btn btn-outline btn-sm" data-category-action="edit" data-id="${esc(category.id)}">Sửa</button><button class="btn btn-danger btn-sm" data-category-action="delete" data-id="${esc(category.id)}">Xóa</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="3" class="adm-empty">Chưa có danh mục nào.</td></tr>');
  }

  function saveCategory(event) {
    event.preventDefault();
    const id = $('#adm-category-id').val();
    const name = String($('#adm-category-name').val() || '').trim();
    if (!name) return Toast.error('Vui lòng nhập tên danh mục.');
    const duplicate = DB.get('categories').some(category => String(category.id) !== String(id) && String(category.name).trim().toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'));
    if (duplicate) return Toast.error('Tên danh mục đã tồn tại.');
    try {
      if (id) {
        DB.update('categories', id, { name });
        Toast.success('Đã cập nhật danh mục.');
      } else {
        DB.add('categories', { id: uid(), name });
        Toast.success('Đã thêm danh mục.');
      }
      resetCategoryForm();
      renderCategories();
    } catch (error) { showError(error); }
  }

  function handleCategoryAction(action, id) {
    const category = DB.get('categories').find(item => same(item.id, id));
    if (!category) return Toast.error('Không tìm thấy danh mục.');
    if (action === 'edit') {
      $('#adm-category-id').val(category.id);
      $('#adm-category-name').val(category.name).trigger('focus');
      $('#adm-category-form-title').text('Chỉnh sửa danh mục');
      $('#adm-category-save').text('Lưu thay đổi');
      $('#adm-category-cancel').removeClass('hidden');
      return;
    }
    if (action === 'delete') {
      const used = DB.get('courses').some(course => same(course.categoryId, category.id));
      if (used) return Toast.error('Không thể xóa danh mục đang có khóa học.');
      if (!window.confirm(`Xóa danh mục "${category.name}"?`)) return;
      DB.remove('categories', category.id);
      if (same($('#adm-category-id').val(), category.id)) resetCategoryForm();
      Toast.success('Đã xóa danh mục.');
      renderCategories();
    }
  }

  $(async function () {
    try {
      await DB.ready;
      const me = Auth.requireRole('admin');
      if (!me) return;
      const page = document.body.dataset.page || location.pathname.split('/').pop().replace('.html', '');
      if (page === 'dashboard') renderDashboard();
      if (page === 'users') {
        renderUsers();
        $('#adm-user-search').on('input', renderUsers);
        $('#adm-user-role, #adm-user-status').on('change', renderUsers);
        $('#adm-user-reset').on('click', () => { $('#adm-user-search').val(''); $('#adm-user-role, #adm-user-status').val(''); renderUsers(); });
        $('#adm-users-body').on('click', '[data-user-action]', function () { handleUserAction($(this).data('user-action'), $(this).data('id')); });
      }
      if (page === 'courses') {
        renderCourses();
        $('#adm-course-search').on('input', renderCourses);
        $('#adm-course-status').on('change', renderCourses);
        $('#adm-course-reset').on('click', () => { $('#adm-course-search').val(''); $('#adm-course-status').val(''); renderCourses(); });
        $('#adm-courses-body').on('click', '[data-course-action]', function () { handleCourseAction($(this).data('course-action'), $(this).data('id')); });
        $(document).on('click', '.adm-modal-close', function () { $(this).closest('.adm-modal-backdrop').remove(); });
        $(document).on('click', '.adm-modal-backdrop', function (event) { if (event.target === this) $(this).remove(); });
        $(document).on('keydown', event => { if (event.key === 'Escape') $('.adm-modal-backdrop').remove(); });
      }
      if (page === 'categories') {
        renderCategories();
        $('#adm-category-form').on('submit', saveCategory);
        $('#adm-category-cancel').on('click', resetCategoryForm);
        $('#adm-categories-body').on('click', '[data-category-action]', function () { handleCategoryAction($(this).data('category-action'), $(this).data('id')); });
      }
    } catch (error) { showError(error); }
  });
})();
