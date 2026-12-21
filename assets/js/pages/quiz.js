/* TV5 - Học viên làm bài kiểm tra và xem kết quả. */
(function () {
  'use strict';
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const same = (a, b) => String(a) === String(b);
  const letter = index => ['A', 'B', 'C', 'D'][index] || '—';
  const draftKey = (userId, quizId) => `elearning_quiz_draft_${userId}_${quizId}`;
  const resultUrl = attemptId => CONFIG.BASE_URL + 'pages/student/quiz-result.html?attemptId=' + encodeURIComponent(attemptId);

  function renderMessage(target, title, message, link) {
    $(target).html(`<section class="card quiz-message"><h1>${esc(title)}</h1><p>${esc(message)}</p>${link ? `<a class="btn btn-primary mt-2" href="${esc(link.href)}">${esc(link.label)}</a>` : ''}</section>`);
  }

  function findQuiz(quizId) {
    return DB.get('quizzes').find(quiz => same(quiz.id, quizId)) || null;
  }

  function hasEnrollment(userId, courseId) {
    return DB.get('enrollments').some(item => same(item.userId, userId) && same(item.courseId, courseId));
  }

  function loadDraft(userId, quiz) {
    const key = draftKey(userId, quiz.id);
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (saved && Number.isFinite(Number(saved.startedAt)) && Array.isArray(saved.answers)) {
        const answers = quiz.questions.map((_, index) => {
          const value = Number(saved.answers[index]);
          return Number.isInteger(value) && value >= 0 && value <= 3 ? value : -1;
        });
        return { startedAt: Number(saved.startedAt), answers };
      }
    } catch (error) {
      console.warn('Không đọc được bản nháp bài kiểm tra:', error);
    }
    return { startedAt: Date.now(), answers: quiz.questions.map(() => -1) };
  }

  function startQuiz(user, quiz) {
    const course = DB.get('courses').find(item => same(item.id, quiz.courseId));
    const target = '#quiz-app';
    if (!course) return renderMessage(target, 'Không tìm thấy khóa học', 'Khóa học của bài kiểm tra không còn tồn tại.');
    if (!hasEnrollment(user.id, quiz.courseId)) {
      return renderMessage(target, 'Bạn chưa đăng ký khóa học', 'Chỉ học viên đã đăng ký khóa học mới được làm bài kiểm tra.', {
        href: CONFIG.BASE_URL + 'pages/student/course-detail.html?id=' + encodeURIComponent(course.id), label: 'Xem khóa học'
      });
    }
    const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
    if (!questions.length) return renderMessage(target, 'Bài kiểm tra chưa sẵn sàng', 'Giảng viên chưa thêm câu hỏi cho bài kiểm tra này.');

    const draft = loadDraft(user.id, quiz);
    const key = draftKey(user.id, quiz.id);
    const durationMs = Math.max(1, Number(quiz.duration) || 1) * 60 * 1000;
    const deadline = draft.startedAt + durationMs;
    let timerId = null;
    let submitting = false;
    let currentAnswers = draft.answers.slice();

    const persistDraft = () => {
      try { localStorage.setItem(key, JSON.stringify({ startedAt: draft.startedAt, answers: currentAnswers })); }
      catch (error) { Toast.error('Không thể lưu bản nháp trên trình duyệt này.'); }
    };
    persistDraft();

    $(target).html(`
      <section class="quiz-intro card">
        <div><p class="quiz-eyebrow">BÀI KIỂM TRA</p><h1>${esc(quiz.title)}</h1><p class="adm-muted">Khóa học: ${esc(course.title)} · ${questions.length} câu hỏi · ${Number(quiz.duration) || 1} phút</p></div>
        <div class="quiz-timer-wrap"><span>Thời gian còn lại</span><strong id="quiz-timer" aria-live="polite">--:--</strong></div>
      </section>
      <section class="quiz-progress-row"><div><strong id="quiz-answered-count">0/${questions.length}</strong><span> câu đã trả lời</span></div><div class="progress" aria-label="Tiến độ trả lời"><div id="quiz-progress-bar" class="progress-bar" style="width:0%"></div></div></section>
      <form id="quiz-answer-form" class="quiz-question-list" novalidate>
        ${questions.map((question, index) => {
          const options = Array.isArray(question.options) ? question.options.slice(0, 4) : [];
          return `<article class="card quiz-question" id="quiz-question-${index}"><div class="quiz-question-title"><span class="quiz-number">Câu ${index + 1}</span><h2>${esc(question.content != null ? question.content : question.question || 'Câu hỏi')}</h2></div>
            <div class="quiz-options">${options.map((option, optionIndex) => `<label class="quiz-option"><input type="radio" name="answer-${index}" value="${optionIndex}" ${currentAnswers[index] === optionIndex ? 'checked' : ''}><span class="quiz-option-letter">${letter(optionIndex)}</span><span>${esc(option)}</span></label>`).join('')}</div></article>`;
        }).join('')}
        <div class="quiz-submit-bar card"><div><strong>Trước khi nộp bài</strong><p class="adm-muted">Bạn có thể nộp khi chưa trả lời hết, câu bỏ trống sẽ không được tính điểm.</p></div><button type="submit" class="btn btn-primary" id="quiz-submit-button">Nộp bài</button></div>
      </form>`);

    function updateProgress() {
      const count = currentAnswers.filter(value => value >= 0).length;
      $('#quiz-answered-count').text(`${count}/${questions.length}`);
      $('#quiz-progress-bar').css('width', `${count * 100 / questions.length}%`);
    }

    function updateTimer() {
      const remaining = Math.max(0, deadline - Date.now());
      const seconds = Math.ceil(remaining / 1000);
      const minutesPart = Math.floor(seconds / 60);
      const secondsPart = seconds % 60;
      $('#quiz-timer').text(`${String(minutesPart).padStart(2, '0')}:${String(secondsPart).padStart(2, '0')}`);
      $('#quiz-timer').toggleClass('quiz-time-warning', seconds <= 60);
      if (remaining <= 0) submitQuiz(true);
    }

    function submitQuiz(autoSubmit) {
      if (submitting) return;
      submitting = true;
      if (!autoSubmit && !window.confirm('Bạn chắc chắn muốn nộp bài kiểm tra?')) {
        submitting = false;
        return;
      }
      if (timerId) clearInterval(timerId);
      persistDraft();
      const normalizedAnswers = currentAnswers.map(value => Number.isInteger(value) ? value : -1);
      const correctCount = questions.reduce((total, question, index) => {
        const correct = Number(question.correct != null ? question.correct : question.correctAnswer);
        return total + (normalizedAnswers[index] === correct ? 1 : 0);
      }, 0);
      const score = Math.round((correctCount / questions.length) * 1000) / 100;
      const attempt = {
        id: uid(), userId: user.id, quizId: quiz.id, score,
        answers: normalizedAnswers, correctCount, totalQuestions: questions.length,
        submittedAt: new Date().toISOString()
      };
      try {
        DB.add('attempts', attempt);
        localStorage.removeItem(key);
        if (autoSubmit) Toast.show('Đã tự động nộp bài vì hết thời gian.', 'success');
        location.href = resultUrl(attempt.id);
      } catch (error) {
        submitting = false;
        showQuizError(error);
      }
    }

    $('#quiz-answer-form').on('change', 'input[type=radio]', function () {
      const match = this.name.match(/^answer-(\d+)$/);
      if (!match) return;
      currentAnswers[Number(match[1])] = Number(this.value);
      persistDraft();
      updateProgress();
    });
    $('#quiz-answer-form').on('submit', event => { event.preventDefault(); submitQuiz(false); });
    updateProgress();
    updateTimer();
    timerId = window.setInterval(updateTimer, 1000);
  }

  function showQuizError(error) {
    console.error(error);
    Toast.error(error && error.message ? error.message : 'Không thể xử lý bài kiểm tra.');
  }

  function renderResult(user) {
    const attemptId = getQueryParam('attemptId');
    const attempt = DB.get('attempts').find(item => same(item.id, attemptId) && same(item.userId, user.id));
    if (!attempt) return renderMessage('#quiz-result-app', 'Không tìm thấy kết quả', 'Kết quả không tồn tại hoặc không thuộc tài khoản của bạn.');
    const quiz = findQuiz(attempt.quizId);
    if (!quiz) return renderMessage('#quiz-result-app', 'Không tìm thấy bài kiểm tra', 'Bài kiểm tra liên quan đến kết quả này không còn tồn tại.');
    const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
    const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
    const details = questions.map((question, index) => {
      const selected = Number.isInteger(Number(answers[index])) ? Number(answers[index]) : -1;
      const correct = Number(question.correct != null ? question.correct : question.correctAnswer);
      const isCorrect = selected === correct;
      const options = Array.isArray(question.options) ? question.options : [];
      return `<article class="card quiz-review ${isCorrect ? 'is-correct' : 'is-wrong'}"><div class="quiz-review-head"><span class="quiz-number">Câu ${index + 1}</span><span class="quiz-review-status">${isCorrect ? '✓ Chính xác' : '✕ Chưa chính xác'}</span></div>
        <h2>${esc(question.content != null ? question.content : question.question || 'Câu hỏi')}</h2>
        <p class="quiz-answer-line">Bạn chọn: <strong>${selected >= 0 && options[selected] != null ? `${letter(selected)}. ${esc(options[selected])}` : 'Chưa trả lời'}</strong></p>
        <p class="quiz-answer-line">Đáp án đúng: <strong>${letter(correct)}. ${esc(options[correct] == null ? '' : options[correct])}</strong></p></article>`;
    }).join('');
    const correctCount = Number.isFinite(Number(attempt.correctCount)) ? Number(attempt.correctCount) : questions.reduce((count, q, i) => count + (Number(answers[i]) === Number(q.correct != null ? q.correct : q.correctAnswer) ? 1 : 0), 0);
    const total = questions.length;
    const passScore = Number(quiz.passScore != null ? quiz.passScore : 5);
    const score = Number(attempt.score) || 0;
    const passed = score >= passScore;
    const course = DB.get('courses').find(item => same(item.id, quiz.courseId));
    const retakeLink = CONFIG.BASE_URL + 'pages/student/quiz.html?quizId=' + encodeURIComponent(quiz.id);

    $('#quiz-result-app').html(`<section class="card quiz-result-hero ${passed ? 'quiz-result-pass' : 'quiz-result-fail'}"><p class="quiz-eyebrow">KẾT QUẢ BÀI KIỂM TRA</p><h1>${esc(quiz.title)}</h1><div class="quiz-score">${esc(score.toFixed(1))}<span>/10</span></div><strong class="quiz-result-label">${passed ? 'Bạn đã đạt yêu cầu' : 'Bạn chưa đạt yêu cầu'}</strong><p>Điểm đạt: ${esc(passScore)} · Số câu đúng: ${correctCount}/${total}</p><p class="adm-muted">Nộp bài lúc ${esc(dateLabel(attempt.submittedAt))}</p><div class="quiz-result-actions"><a class="btn btn-primary" href="${esc(retakeLink)}">Làm lại bài kiểm tra</a>${course ? `<a class="btn btn-outline" href="${esc(CONFIG.BASE_URL + 'pages/student/course-detail.html?id=' + encodeURIComponent(course.id))}">Quay lại khóa học</a>` : ''}</div></section>
      <div class="quiz-review-title"><h2>Đáp án chi tiết</h2><p class="adm-muted">Màu xanh là câu đúng, màu đỏ là câu cần xem lại.</p></div><div class="quiz-review-list">${details}</div>`);
  }

  $(async function () {
    try {
      await DB.ready;
      const user = Auth.requireRole('student');
      if (!user) return;
      const page = document.body.dataset.page || location.pathname.split('/').pop().replace('.html', '');
      if (page === 'quiz') {
        const quizId = getQueryParam('quizId');
        const quiz = findQuiz(quizId);
        if (!quiz) return renderMessage('#quiz-app', 'Không tìm thấy bài kiểm tra', 'Vui lòng kiểm tra lại đường dẫn hoặc liên hệ giảng viên.');
        startQuiz(user, quiz);
      } else if (page === 'quiz-result') {
        renderResult(user);
      }
    } catch (error) { showQuizError(error); }
  });
})();
