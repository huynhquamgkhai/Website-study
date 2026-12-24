/* DB dùng trực tiếp tên key đã thống nhất.
   Seed migration chỉ bổ sung bản ghi mẫu mới, không ghi đè dữ liệu người dùng. */
const DB = {
  get(key) {
    const raw = localStorage.getItem(key);
    if (raw === null) return [];
    try {
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.error('Dữ liệu localStorage không hợp lệ:', key, error);
      return [];
    }
  },
  set(key, val) {
    if (!Array.isArray(val)) throw Error('Dữ liệu phải là một mảng: ' + key);
    localStorage.setItem(key, JSON.stringify(val));
    return val;
  },
  add(key, item) {
    const rows = this.get(key);
    if (rows.some(x => String(x.id) === String(item.id))) throw Error('ID đã tồn tại');
    rows.push(item);
    this.set(key, rows);
    return item;
  },
  update(key, id, data) {
    const rows = this.get(key);
    const i = rows.findIndex(x => String(x.id) === String(id));
    if (i < 0) return null;
    rows[i] = { ...rows[i], ...data, id: rows[i].id };
    this.set(key, rows);
    return rows[i];
  },
  remove(key, id) {
    const rows = this.get(key);
    const next = rows.filter(x => String(x.id) !== String(id));
    this.set(key, next);
    return next.length !== rows.length;
  },
  async init() {
    const seedData = {};
    await Promise.all(CONFIG.DATA_KEYS.map(async key => {
      const res = await fetch(CONFIG.BASE_URL + 'assets/data/' + key + '.json');
      if (!res.ok) {
        if (localStorage.getItem(key) === null) throw Error('Không tải được dữ liệu ' + key);
        return;
      }
      const data = await res.json();
      if (!Array.isArray(data)) throw Error('Dữ liệu không hợp lệ: ' + key);
      seedData[key] = data;
      if (localStorage.getItem(key) === null) this.set(key, data);
    }));

    // Chạy một lần khi cập nhật bộ dữ liệu mẫu. Chỉ thêm ID chưa tồn tại.
    const seedVersion = '2026-12-lesson-videos-1';
    if (localStorage.getItem('elearning_seed_version') !== seedVersion) {
      const mergeKeys = ['categories', 'courses', 'sections', 'chapters', 'lessons', 'materials', 'quizzes'];
      mergeKeys.forEach(key => {
        const incoming = seedData[key] || [];
        const current = this.get(key);
        const ids = new Set(current.map(item => String(item.id)));
        incoming.forEach(item => {
          if (!ids.has(String(item.id))) {
            current.push(item);
            ids.add(String(item.id));
          }
        });
        this.set(key, current);
      });

      // Bổ sung video cho bài học đã có sẵn nhưng chưa có link; không ghi đè link do giảng viên nhập.
      const seedLessons = new Map((seedData.lessons || []).map(item => [String(item.id), item]));
      this.set('lessons', this.get('lessons').map(item => {
        const seed = seedLessons.get(String(item.id));
        return !item.videoUrl && seed && seed.videoUrl ? { ...item, videoUrl: seed.videoUrl } : item;
      }));

      // Tương thích đồng thời TV3 (sections/sectionId) và TV4 (chapters/chapterId).
      const sectionsById = new Map(this.get('sections').map(section => [String(section.id), section]));
      const normalizedLessons = this.get('lessons').map(lesson => {
        const section = sectionsById.get(String(lesson.sectionId || lesson.chapterId || ''));
        if (!section) return lesson;
        return {
          ...lesson,
          courseId: lesson.courseId || section.courseId,
          chapterId: lesson.chapterId || section.id,
          chapterTitle: lesson.chapterTitle || section.title,
          chapterOrder: lesson.chapterOrder || section.order
        };
      });
      this.set('lessons', normalizedLessons);
      localStorage.setItem('elearning_seed_version', seedVersion);
    }
  }
};
// Các trang cần chờ DB.ready trước khi đọc dữ liệu lần đầu.
DB.ready = DB.init();
DB.ready.catch(err => console.error(err));
