// TV3 - Phòng học, tiến độ, bảng điểm.
$(async function () {
  await DB.ready;
  const user = Auth.requireRole('student');
  if (!user) return;
  const page = location.pathname.split('/').pop().replace('.html', '');
  const $main = $('main');
  const esc = s => $('<i>').text(s ?? '').html().replace(/"/g, '&quot;');
  const same = (a, b) => String(a) === String(b);
  const url = v => /^https?:\/\//i.test(v || '') ? v : /^assets\//.test(v || '') ? CONFIG.BASE_URL + v : '';
  const courses = DB.get('courses');
  const mine = courses.filter(c => DB.get('enrollments').some(e => same(e.userId, user.id) && same(e.courseId, c.id)));
  const chapters = id => DB.get('chapters').filter(c => same(c.courseId, id)).sort((a, b) => a.order - b.order);
  const inChapter = ch => DB.get('lessons').filter(l => same(l.chapterId || l.sectionId, ch.id)).sort((a, b) => a.order - b.order);
  const lessons = id => chapters(id).flatMap(inChapter);
  const doneSet = () => new Set(DB.get('progress').filter(p => same(p.userId, user.id) && p.completed).map(p => String(p.lessonId)));
  const stats = id => { const all = lessons(id), d = doneSet(), n = all.filter(l => d.has(String(l.id))).length; return { n, total: all.length, pct: all.length ? Math.round(n * 100 / all.length) : 0 }; };
  const bar = s => `<div class="progress"><div class="progress-bar" style="width:${s.pct}%"></div></div><p>${s.n}/${s.total} bài (${s.pct}%)</p>`;
  const attempts = DB.get('attempts').filter(a => same(a.userId, user.id));

  if (page === 'dashboard') {
    const stat = (n, label) => `<div class="card col-4 text-center"><h2>${n}</h2><p>${label}</p></div>`;
    $main.html(`<h1 class="mb-2">Chào ${esc(user.name)}</h1><div class="row mb-3">
      ${stat(mine.length, 'Khóa đang học')}${stat(mine.reduce((t, c) => t + stats(c.id).n, 0), 'Bài đã xong')}${stat(new Set(attempts.map(a => a.quizId)).size, 'Bài kiểm tra đã làm')}</div>
      ${mine.length ? `<div class="grid">${mine.map(c => `<article class="card"><h3>${esc(c.title)}</h3>${bar(stats(c.id))}<a class="btn btn-primary" href="learn.html?courseId=${encodeURIComponent(c.id)}">Tiếp tục học</a></article>`).join('')}</div>` : '<p class="alert">Bạn chưa đăng ký khóa nào. <a href="courses.html">Xem khóa học</a></p>'}`);
  }

  if (page === 'grades') {
    const quizzes = DB.get('quizzes');
    const rows = attempts.slice().sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)).map(a => {
      const q = quizzes.find(x => same(x.id, a.quizId));
      if (!q) return '';
      return `<tr><td>${esc(courses.find(c => same(c.id, q.courseId))?.title)}</td><td>${esc(q.title)}</td><td>${esc(a.score)}</td>
        <td>${a.score >= (q.passScore ?? 5) ? 'Đạt' : 'Không đạt'}</td><td>${formatDate(a.submittedAt)}</td><td>${attempts.filter(x => same(x.quizId, q.id)).length}</td>
        <td><a href="quiz-result.html?attemptId=${encodeURIComponent(a.id)}">Xem lại</a></td></tr>`;
    }).join('');
    $main.html(`<h1 class="mb-2">Bảng điểm</h1>${rows ? `<table class="table"><thead><tr><th>Khóa học</th><th>Bài kiểm tra</th><th>Điểm</th><th>Kết quả</th><th>Ngày làm</th><th>Số lần làm</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="alert">Bạn chưa làm bài kiểm tra nào.</p>'}`);
  }

  if (page === 'learn') {
    const courseId = getQueryParam('courseId');
    if (!mine.some(c => same(c.id, courseId))) return location.replace('course-detail.html?id=' + encodeURIComponent(courseId || ''));
    const course = mine.find(c => same(c.id, courseId)), all = lessons(courseId);
    if (!all.length) return $main.html('<p class="alert">Khóa học chưa có bài giảng.</p>');
    let lesson = all.find(l => same(l.id, getQueryParam('lessonId'))) || all.find(l => !doneSet().has(String(l.id))) || all[0];
    const video = v => {
      const yt = (v || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
      if (yt) { const st = (v.match(/[?&](?:t|start)=(\d+)/) || [])[1]; return `<iframe class="learn-video" src="https://www.youtube.com/embed/${yt[1]}${st ? '?start=' + st : ''}" title="Video bài giảng" allowfullscreen></iframe>`; }
      return url(v) ? `<video class="learn-video" src="${esc(url(v))}" controls></video>` : '<p class="alert">Bài này chưa có video.</p>';
    };
    const render = () => {
      const done = doneSet(), i = all.findIndex(l => same(l.id, lesson.id));
      const link = (l, text, cls) => `<a class="${cls}" href="?courseId=${encodeURIComponent(courseId)}&lessonId=${encodeURIComponent(l.id)}">${text}</a>`;
      const materials = DB.get('materials').filter(m => same(m.lessonId, lesson.id) && url(m.fileUrl));
      const quizzes = DB.get('quizzes').filter(q => same(q.courseId, courseId) && q.questions?.length);
      $main.html(`<h1 class="mb-2">${esc(course.title)}</h1><div class="learn-layout">
        <aside class="card">${chapters(courseId).map(ch => `<h3 class="mt-2">${esc(ch.title)}</h3>${inChapter(ch).map(l => link(l, (done.has(String(l.id)) ? '✓ ' : '') + esc(l.title), 'learn-item' + (l === undefined || !same(l.id, lesson.id) ? '' : ' learn-active'))).join('')}`).join('')}</aside>
        <section class="card"><h2 class="mb-2">${esc(lesson.title)}</h2>${video(lesson.videoUrl)}<p class="mt-2 learn-content">${esc(lesson.content)}</p>
        ${materials.length ? `<h3 class="mt-3">Tài liệu</h3><ul>${materials.map(m => `<li><a href="${esc(url(m.fileUrl))}" download target="_blank" rel="noopener">${esc(m.name)}</a></li>`).join('')}</ul>` : ''}
        <div class="flex mt-3">${i > 0 ? link(all[i - 1], 'Bài trước', 'btn btn-outline') : ''}
          <button class="btn btn-primary" id="done" ${done.has(String(lesson.id)) ? 'disabled' : ''}>${done.has(String(lesson.id)) ? 'Đã hoàn thành' : 'Đánh dấu hoàn thành'}</button>
          ${i < all.length - 1 ? link(all[i + 1], 'Bài sau', 'btn btn-outline') : ''}</div>
        <div class="mt-3">${bar(stats(courseId))}</div>
        <div class="flex">${quizzes.map(q => `<a class="btn btn-outline" href="quiz.html?quizId=${encodeURIComponent(q.id)}">Làm bài kiểm tra: ${esc(q.title)}</a>`).join('')}</div></section></div>`);
    };
    $main.on('click', '#done', () => {
      DB.add('progress', { id: uid(), userId: user.id, lessonId: lesson.id, completed: true });
      Toast.success('Đã đánh dấu hoàn thành.'); render();
    });
    render();
  }
});
