// TV2 - Khám phá khóa học. Đọc "chapters" vì trang giảng viên ghi vào key này.
$(async function () {
  await DB.ready;
  const page = location.pathname.split('/').pop().replace('.html', '') || 'index';
  const $main = $('main');
  const esc = s => $('<i>').text(s ?? '').html().replace(/"/g, '&quot;');
  const same = (a, b) => String(a) === String(b);
  const root = p => CONFIG.BASE_URL + p;
  const img = v => /^https?:/i.test(v || '') ? v : root(v || 'assets/img/course-1.svg');
  const LEVEL = { beginner: 'Cơ bản', intermediate: 'Trung cấp', advanced: 'Nâng cao' };
  const user = Auth.currentUser();
  const courses = DB.get('courses'), published = courses.filter(c => c.status === 'published');
  const teacher = c => DB.get('users').find(u => same(u.id, c.instructorId))?.name || 'Chưa xác định';
  const enrolled = id => !!user && DB.get('enrollments').some(e => same(e.userId, user.id) && same(e.courseId, id));
  const chapters = id => DB.get('chapters').filter(c => same(c.courseId, id)).sort((a, b) => a.order - b.order);
  const lessons = id => chapters(id).flatMap(ch => DB.get('lessons').filter(l => same(l.chapterId || l.sectionId, ch.id)).sort((a, b) => a.order - b.order));
  const detail = c => root('pages/student/course-detail.html?id=' + encodeURIComponent(c.id));
  const learn = c => root('pages/student/learn.html?courseId=' + encodeURIComponent(c.id));
  const card = (c, extra = '') => `<article class="card course-card"><img src="${esc(img(c.thumbnail))}" alt="">
    <h3><a href="${esc(detail(c))}">${esc(c.title)}</a></h3><p>${esc(teacher(c))}</p>
    <p><span class="badge">${esc(LEVEL[c.level] || c.level)}</span> <strong>${formatPrice(c.price)}</strong></p>${extra}</article>`;
  const grid = list => list.length ? `<div class="grid">${list.map(c => card(c)).join('')}</div>` : '<p class="alert">Không có khóa học phù hợp.</p>';
  const options = DB.get('categories').map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');

  if (page === 'index') {
    const count = c => DB.get('enrollments').filter(e => same(e.courseId, c.id)).length;
    $main.html(`<section class="card course-hero"><h1>Học tập theo cách của bạn</h1>
      <form class="flex mt-2" action="pages/student/courses.html"><input class="form-control course-search" name="q" placeholder="Tìm khóa học" aria-label="Tìm khóa học"><button class="btn btn-primary">Tìm kiếm</button></form></section>
      <h2 class="mt-3 mb-2">Danh mục nổi bật</h2><div class="flex">${DB.get('categories').map(c => `<a class="btn btn-outline" href="pages/student/courses.html?cat=${encodeURIComponent(c.id)}">${esc(c.name)}</a>`).join('')}</div>
      <h2 class="mt-3 mb-2">Khóa học nổi bật</h2>${grid([...published].sort((a, b) => count(b) - count(a)).slice(0, 6))}`);
  }

  if (page === 'courses') {
    let current = 1;
    const select = (id, label, opts) => `<select class="form-control course-filter" id="${id}" aria-label="${label}"><option value="">${label}</option>${opts}</select>`;
    const number = (id, label) => `<input class="form-control course-filter" id="${id}" type="number" min="0" step="1000" placeholder="${label}" aria-label="${label}">`;
    $main.html(`<h1 class="mb-2">Danh sách khóa học</h1><div class="card flex mb-3">
      <input class="form-control course-filter" id="q" placeholder="Tên khóa học" aria-label="Tên khóa học">
      ${select('cat', 'Mọi danh mục', options)}${select('level', 'Mọi trình độ', Object.entries(LEVEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''))}
      ${number('min', 'Giá từ')}${number('max', 'Giá đến')}
      ${select('sort', 'Mới nhất', '<option value="asc">Giá tăng dần</option><option value="desc">Giá giảm dần</option>')}</div>
      <div id="list"></div><div class="pagination mt-3" id="pages"></div>`);
    $('#q').val(getQueryParam('q') || ''); $('#cat').val(getQueryParam('cat') || '');
    const render = () => {
      const q = $('#q').val().trim().toLocaleLowerCase('vi'), cat = $('#cat').val(), level = $('#level').val();
      const min = Number($('#min').val()), max = $('#max').val() === '' ? Infinity : Number($('#max').val()), sort = $('#sort').val();
      const list = published.filter(c => c.title.toLocaleLowerCase('vi').includes(q) && (!cat || same(c.categoryId, cat)) && (!level || c.level === level) && c.price >= min && c.price <= max).reverse();
      if (sort) list.sort((a, b) => sort === 'asc' ? a.price - b.price : b.price - a.price);
      const total = Math.ceil(list.length / 9);
      $('#list').html(grid(list.slice((current - 1) * 9, current * 9)));
      $('#pages').html(total > 1 ? Array.from({ length: total }, (_, i) => `<button class="btn btn-sm ${i + 1 === current ? 'active' : ''}">${i + 1}</button>`).join('') : '');
    };
    $('.course-filter').on('input', () => { current = 1; render(); });
    $('#pages').on('click', 'button', function () { current = Number($(this).text()); render(); });
    render();
  }

  if (page === 'course-detail') {
    const c = courses.find(x => same(x.id, getQueryParam('id')));
    if (!c || (c.status !== 'published' && !enrolled(c.id))) return $main.html('<p class="alert">Không tìm thấy khóa học.</p>');
    const render = () => {
      const action = enrolled(c.id) ? `<a class="btn btn-primary" href="${esc(learn(c))}">Vào học</a>`
        : user && user.role !== 'student' ? '<p class="alert">Chỉ tài khoản học viên được đăng ký.</p>'
        : '<button class="btn btn-primary" id="enroll">Đăng ký học</button>';
      $main.html(`<section class="card course-detail"><img src="${esc(img(c.thumbnail))}" alt=""><h1>${esc(c.title)}</h1>
        <p>${esc(c.desc)}</p><p>Giảng viên: ${esc(teacher(c))}</p><p class="mb-2">Giá: <strong>${formatPrice(c.price)}</strong></p>${action}</section>
        <h2 class="mt-3 mb-2">Nội dung khóa học</h2>${chapters(c.id).map(ch => `<details class="card mb-1" open><summary>${esc(ch.title)}</summary><ul>${lessons(c.id).filter(l => same(l.chapterId || l.sectionId, ch.id)).map(l => `<li>${esc(l.title)}</li>`).join('')}</ul></details>`).join('')}`);
    };
    $main.on('click', '#enroll', () => {
      if (!user) return location.href = root('pages/auth/login.html');
      if (!enrolled(c.id)) DB.add('enrollments', { id: uid(), userId: user.id, courseId: c.id, date: new Date().toISOString() });
      Toast.success('Đã đăng ký khóa học.'); render();
    });
    render();
  }

  if (page === 'my-courses') {
    if (!Auth.requireRole('student')) return;
    const done = new Set(DB.get('progress').filter(p => same(p.userId, user.id) && p.completed).map(p => String(p.lessonId)));
    const list = courses.filter(c => enrolled(c.id));
    $main.html('<h1 class="mb-2">Khóa học của tôi</h1>' + (list.length ? `<div class="grid">${list.map(c => {
      const all = lessons(c.id), pct = all.length ? Math.round(all.filter(l => done.has(String(l.id))).length * 100 / all.length) : 0;
      return card(c, `<div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div><p>Hoàn thành ${pct}%</p><a class="btn btn-primary" href="${esc(learn(c))}">Tiếp tục học</a>`);
    }).join('')}</div>` : '<p class="alert">Bạn chưa đăng ký khóa nào. <a href="courses.html">Xem khóa học</a></p>'));
  }
});
