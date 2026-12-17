"use strict";

/* Quiz ôn tập — Công nghệ thông tin trong chuyển đổi số
   Ba chế độ: ôn từng bài (đúng/sai ngay), thi thử 50 câu/60 phút, ôn câu sai.
   Tiến độ lưu ở localStorage. Dữ liệu câu hỏi nằm trong data.js (QUIZ_DATA). */

const STORAGE_KEY = "quiz-on-tap-v1";
const EXAM_QUESTIONS = 50;
const EXAM_MINUTES = 60;
const LETTERS = ["A", "B", "C", "D"];

const ALL_QUESTIONS = QUIZ_DATA.sets.flatMap((set) => set.questions);
const QUESTION_BY_ID = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));
const SET_BY_ID = new Map(QUIZ_DATA.sets.map((set) => [set.id, set]));

const appEl = document.getElementById("app");
const modalRoot = document.getElementById("modal-root");

/* ---------------- Trạng thái lưu trữ ---------------- */

function defaultStore() {
  return { practice: {}, wrong: [], exam: null, history: [], best: null, examCount: null };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    return Object.assign(defaultStore(), JSON.parse(raw));
  } catch {
    return defaultStore();
  }
}

const store = loadStore();

function saveStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* Trình duyệt chặn lưu trữ: web vẫn chạy, chỉ không nhớ tiến độ. */
  }
}

/* ---------------- Tiện ích ---------------- */

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shuffled(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function newOptionOrder() {
  return shuffled([0, 1, 2, 3]);
}

function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function formatScore(score) {
  return score.toFixed(2).replace(".", ",").replace(/,?0+$/, "");
}

function normalizeQuestion(text) {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function markWrong(qid) {
  // Một câu chỉ xuất hiện một lần trong danh sách câu sai, kể cả khi
  // cùng nội dung nằm ở hai bộ đề khác nhau.
  const key = normalizeQuestion(QUESTION_BY_ID.get(qid)?.question ?? "");
  const exists = store.wrong.some(
    (id) => id === qid || normalizeQuestion(QUESTION_BY_ID.get(id)?.question ?? "") === key,
  );
  if (!exists) {
    store.wrong.push(qid);
    saveStore();
  }
}

function dedupeWrong() {
  const seenIds = new Set();
  const seenTexts = new Set();
  store.wrong = store.wrong.filter((id) => {
    const question = QUESTION_BY_ID.get(id);
    if (!question || seenIds.has(id)) return false;
    const key = normalizeQuestion(question.question);
    if (seenTexts.has(key)) return false;
    seenIds.add(id);
    seenTexts.add(key);
    return true;
  });
}

function clearWrong(qid) {
  const before = store.wrong.length;
  store.wrong = store.wrong.filter((id) => id !== qid);
  if (store.wrong.length !== before) saveStore();
}

/* ---------------- Âm thanh đúng / sai ---------------- */

let audioCtx = null;

function playTone(freq, startOffset, duration, type = "sine", volume = 0.16) {
  const start = audioCtx.currentTime + startOffset;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(start);
  osc.stop(start + duration);
}

function playAnswerSound(isCorrect) {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    if (isCorrect) {
      playTone(659.25, 0, 0.16, "sine", 0.5); // E5
      playTone(987.77, 0.12, 0.3, "sine", 0.5); // B5
      playTone(1318.51, 0.24, 0.34, "sine", 0.42); // E6
    } else {
      playTone(220, 0, 0.22, "triangle", 0.45); // A3
      playTone(164.81, 0.15, 0.34, "triangle", 0.45); // E3
    }
  } catch {
    /* Trình duyệt không hỗ trợ âm thanh: bỏ qua, không chặn làm bài. */
  }
}

/* ---------------- Hộp xác nhận ---------------- */

function confirmDialog({ title, body, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
          <h3>${escapeHtml(title)}</h3>
          <p>${escapeHtml(body)}</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-action="cancel">Quay lại</button>
            <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-action="confirm">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>
      </div>`;
    const close = (value) => {
      modalRoot.innerHTML = "";
      resolve(value);
    };
    modalRoot.querySelector('[data-action="cancel"]').addEventListener("click", () => close(false));
    modalRoot.querySelector('[data-action="confirm"]').addEventListener("click", () => close(true));
    modalRoot.querySelector(".modal-backdrop").addEventListener("click", (event) => {
      if (event.target === event.currentTarget) close(false);
    });
    modalRoot.querySelector('[data-action="confirm"]').focus();
  });
}

/* ---------------- Trang chủ ---------------- */

function practiceStats(setId) {
  const session = store.practice[setId];
  const set = SET_BY_ID.get(setId);
  if (!session) return { done: 0, correct: 0, wrong: 0, total: set.questions.length };
  let correct = 0;
  let wrong = 0;
  for (const q of set.questions) {
    const chosen = session.answers[q.id];
    if (chosen == null) continue;
    if (chosen === q.answer) correct += 1;
    else wrong += 1;
  }
  return { done: correct + wrong, correct, wrong, total: set.questions.length };
}

function renderHome() {
  appEl.classList.remove("quiz-mode");
  stopTimer();
  currentSession = null;

  const setCards = QUIZ_DATA.sets
    .map((set) => {
      const stats = practiceStats(set.id);
      const percent = Math.round((stats.done / stats.total) * 100);
      const meta =
        stats.done === 0
          ? `${stats.total} câu · chưa làm`
          : `Đã làm ${stats.done}/${stats.total} · <span class="ok">đúng ${stats.correct}</span> · <span class="bad">sai ${stats.wrong}</span>`;
      const mainLabel = stats.done === 0 ? "Ôn bài này" : stats.done >= stats.total ? "Xem lại bài" : "Làm tiếp";
      return `
        <article class="set-card">
          <div class="set-card-head">
            <div>
              <h3>${escapeHtml(set.title)}</h3>
              <div class="set-sub">${escapeHtml(set.subtitle)}</div>
            </div>
            <span class="set-badge">${stats.total} câu</span>
          </div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-fill" style="width:${percent}%"></div>
          </div>
          <div class="set-meta">${meta}</div>
          <div class="set-actions">
            <button type="button" class="btn btn-primary btn-grow" data-practice="${set.id}">${mainLabel}</button>
            ${stats.done > 0 ? `<button type="button" class="btn btn-ghost" data-restart="${set.id}">Làm lại</button>` : ""}
          </div>
        </article>`;
    })
    .join("");

  const wrongCount = store.wrong.length;
  const examInProgress = store.exam != null;
  const historyRows = store.history
    .slice(0, 5)
    .map((entry) => {
      const when = new Date(entry.at).toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
      return `
        <div class="history-row">
          <span class="when">${when}</span>
          <span>Đúng ${entry.correct}/${entry.total} câu · ${formatClock(entry.seconds)}</span>
          <span class="score">${formatScore(entry.score)}<small>/10</small></span>
        </div>`;
    })
    .join("");

  appEl.innerHTML = `
    <section class="hero">
      <h1>Ôn thi Công nghệ thông tin<br>trong chuyển đổi số</h1>
      <p>Ngân hàng đề Luyện tập 1–5 và các đề bổ sung tích lũy thêm, kèm đáp án và giải thích từng câu. Ôn từng bộ để nhớ chắc, rồi thi thử 50 câu bấm giờ như bài thật.</p>
      <div class="hero-stats">
        <span class="hero-stat">${ALL_QUESTIONS.length} câu hỏi</span>
        <span class="hero-stat">${QUIZ_DATA.sets.length} bộ đề</span>
        <span class="hero-stat">Thi thử 50 câu · 60 phút</span>
      </div>
    </section>

    <h2 class="section-title">Ôn từng bài</h2>
    <div class="set-grid">${setCards}</div>

    <h2 class="section-title">Luyện thi</h2>
    <div class="mode-grid">
      <article class="mode-card">
        <span class="mode-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2.5h6"/></svg>
        </span>
        <div>
          <h3>Thi thử</h3>
          <p>Random ${EXAM_QUESTIONS} câu từ toàn bộ ngân hàng, trộn đáp án, đếm ngược ${EXAM_MINUTES} phút. Nộp bài mới chấm điểm và xem lại câu sai.</p>
          <p class="exam-stats">${store.best == null
            ? "Chưa thi thử lần nào."
            : `Đã làm ${store.examCount ?? store.history.length} lần · Điểm cao nhất <strong>${formatScore(store.best)}/10</strong>`}</p>
          <button type="button" class="btn btn-primary" id="start-exam">${examInProgress ? "Làm tiếp bài thi thử" : "Bắt đầu thi thử"}</button>
        </div>
      </article>
      <article class="mode-card wrong">
        <span class="mode-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 2.6-6.4"/><path d="M3 4v5h5"/></svg>
        </span>
        <div>
          <h3>Ôn câu sai</h3>
          <p>${wrongCount > 0 ? `Đang có ${wrongCount} câu bạn làm sai. Làm đúng câu nào, câu đó rời khỏi danh sách.` : "Chưa có câu sai nào. Câu làm sai khi ôn bài và thi thử sẽ tự gom vào đây."}</p>
          <button type="button" class="btn ${wrongCount > 0 ? "btn-primary" : "btn-ghost"}" id="start-wrong" ${wrongCount === 0 ? "disabled" : ""}>Ôn ${wrongCount} câu sai</button>
        </div>
      </article>
    </div>

    ${historyRows ? `<h2 class="section-title">Lịch sử thi thử</h2><div class="history-list">${historyRows}</div>` : ""}

    <footer class="home-footer">
      <p>© ${new Date().getFullYear()} Đinh Gia Phú. Bảo lưu mọi quyền.</p>
    </footer>
  `;

  appEl.querySelectorAll("[data-practice]").forEach((btn) => {
    btn.addEventListener("click", () => startPractice(Number(btn.dataset.practice), false));
  });
  appEl.querySelectorAll("[data-restart]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const setId = Number(btn.dataset.restart);
      const ok = await confirmDialog({
        title: `Làm lại ${SET_BY_ID.get(setId).title}?`,
        body: "Tiến độ hiện tại của bài này sẽ bị xóa và thứ tự đáp án được trộn lại.",
        confirmLabel: "Làm lại từ đầu",
      });
      if (ok) startPractice(setId, true);
    });
  });
  document.getElementById("start-exam").addEventListener("click", startExam);
  const wrongBtn = document.getElementById("start-wrong");
  if (wrongBtn && wrongCount > 0) wrongBtn.addEventListener("click", startWrongReview);
  window.scrollTo({ top: 0 });
}

/* ---------------- Phiên làm bài dùng chung ----------------
   session = {
     mode: "practice" | "exam" | "wrong",
     title, questionIds, order: {qid: [chỉ số phương án gốc theo vị trí hiển thị]},
     answers: {qid: chỉ số phương án gốc đã chọn}, current: vị trí câu đang xem,
     deadline: mốc hết giờ (exam), startedAt
   } */

let currentSession = null;
let timerId = null;

function stopTimer() {
  if (timerId != null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function persistSession() {
  if (!currentSession) return;
  if (currentSession.mode === "practice") {
    store.practice[currentSession.setId] = {
      order: currentSession.order,
      answers: currentSession.answers,
      current: currentSession.current,
    };
  } else if (currentSession.mode === "exam") {
    store.exam = {
      questionIds: currentSession.questionIds,
      order: currentSession.order,
      answers: currentSession.answers,
      current: currentSession.current,
      deadline: currentSession.deadline,
      startedAt: currentSession.startedAt,
    };
  }
  saveStore();
}

function startPractice(setId, restart) {
  const set = SET_BY_ID.get(setId);
  const saved = restart ? null : store.practice[setId];
  const order = {};
  for (const q of set.questions) {
    order[q.id] = saved?.order?.[q.id] ?? newOptionOrder();
  }
  currentSession = {
    mode: "practice",
    setId,
    title: `${set.title} · ${set.subtitle}`,
    questionIds: set.questions.map((q) => q.id),
    order,
    answers: saved ? { ...saved.answers } : {},
    current: saved?.current ?? 0,
  };
  persistSession();
  renderQuiz();
}

function startExam() {
  if (store.exam) {
    currentSession = { mode: "exam", title: "Thi thử", ...store.exam };
    if (Date.now() >= currentSession.deadline) {
      submitExam(true);
      return;
    }
    renderQuiz();
    return;
  }
  const seen = new Set();
  const pool = [];
  for (const q of shuffled(ALL_QUESTIONS)) {
    const key = normalizeQuestion(q.question);
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(q);
    if (pool.length === EXAM_QUESTIONS) break;
  }
  const order = {};
  for (const q of pool) order[q.id] = newOptionOrder();
  const now = Date.now();
  currentSession = {
    mode: "exam",
    title: "Thi thử",
    questionIds: pool.map((q) => q.id),
    order,
    answers: {},
    current: 0,
    startedAt: now,
    deadline: now + EXAM_MINUTES * 60 * 1000,
  };
  persistSession();
  renderQuiz();
}

function startWrongReview() {
  const ids = shuffled(store.wrong.filter((id) => QUESTION_BY_ID.has(id)));
  if (ids.length === 0) {
    renderHome();
    return;
  }
  const order = {};
  for (const id of ids) order[id] = newOptionOrder();
  currentSession = {
    mode: "wrong",
    title: "Ôn câu sai",
    questionIds: ids,
    order,
    answers: {},
    current: 0,
  };
  renderQuiz();
}

/* ---------------- Màn hình làm bài ---------------- */

function sessionStats(session) {
  let answered = 0;
  let correct = 0;
  let wrong = 0;
  for (const id of session.questionIds) {
    const chosen = session.answers[id];
    if (chosen == null) continue;
    answered += 1;
    if (chosen === QUESTION_BY_ID.get(id).answer) correct += 1;
    else wrong += 1;
  }
  return { answered, correct, wrong, total: session.questionIds.length };
}

function renderQuiz() {
  appEl.classList.add("quiz-mode");
  stopTimer();
  const session = currentSession;
  const qid = session.questionIds[session.current];
  const question = QUESTION_BY_ID.get(qid);
  const chosen = session.answers[qid];
  const instant = session.mode !== "exam";
  const revealed = instant && chosen != null;
  const stats = sessionStats(session);

  const optionsHtml = session.order[qid]
    .map((originalIndex, position) => {
      const classes = ["option"];
      if (revealed) {
        if (originalIndex === question.answer) classes.push("correct");
        else if (originalIndex === chosen) classes.push("wrong");
        else classes.push("dim");
      } else if (originalIndex === chosen) {
        classes.push("selected");
      }
      return `
        <button type="button" class="${classes.join(" ")}" data-option="${originalIndex}" ${revealed ? "disabled" : ""}>
          <span class="letter">${LETTERS[position]}</span>
          <span>${escapeHtml(question.options[originalIndex])}</span>
        </button>`;
    })
    .join("");

  let feedbackHtml = "";
  if (revealed) {
    const isCorrect = chosen === question.answer;
    feedbackHtml = `
      <div class="feedback ${isCorrect ? "ok" : "bad"}" role="status">
        <strong>${isCorrect ? "Đúng rồi" : "Chưa đúng"}</strong>
        ${question.explanation ? `<p>${escapeHtml(question.explanation)}</p>` : ""}
      </div>`;
  }

  const navCells = session.questionIds
    .map((id, index) => {
      const q = QUESTION_BY_ID.get(id);
      const picked = session.answers[id];
      const classes = ["nav-cell"];
      if (picked != null) {
        if (instant) classes.push(picked === q.answer ? "correct" : "wrong");
        else classes.push("answered");
      }
      if (index === session.current) classes.push("current");
      return `<button type="button" class="${classes.join(" ")}" data-goto="${index}" aria-label="Tới câu ${index + 1}">${index + 1}</button>`;
    })
    .join("");

  const navSummary = instant
    ? `Đã làm ${stats.answered}/${stats.total} · <span class="ok">đúng ${stats.correct}</span> · <span class="bad">sai ${stats.wrong}</span>`
    : `Đã trả lời ${stats.answered}/${stats.total} câu`;

  const isLast = session.current === session.questionIds.length - 1;
  const footRight =
    session.mode === "exam"
      ? `<button type="button" class="btn btn-danger" id="submit-exam">Nộp bài</button>`
      : isLast && stats.answered === stats.total
        ? `<button type="button" class="btn btn-primary" id="finish-session">Hoàn thành</button>`
        : "";

  appEl.innerHTML = `
    <div class="quiz-head">
      <h2>${escapeHtml(session.title)}</h2>
      <span class="spacer"></span>
      ${session.mode === "exam" ? `<span class="timer" id="exam-timer">${formatClock((session.deadline - Date.now()) / 1000)}</span>` : ""}
    </div>
    <nav class="nav-strip" aria-label="Danh sách câu">
      <div class="nav-scroll" id="nav-scroll">${navCells}</div>
      <p class="nav-summary">${navSummary}</p>
    </nav>
    <div class="quiz-layout">
      <section class="question-card">
        <div class="question-meta">
          <span class="qnum">Câu ${session.current + 1}/${stats.total}</span>
          <span>${escapeHtml(SET_BY_ID.get(question.set).title)}</span>
          ${question.code ? `<span>Mã ${escapeHtml(question.code)}</span>` : ""}
        </div>
        <p class="question-text">${escapeHtml(question.question)}</p>
        <div class="options">${optionsHtml}</div>
        ${feedbackHtml}
        <div class="quiz-foot">
          <button type="button" class="btn btn-ghost" id="prev-q" ${session.current === 0 ? "disabled" : ""}>← Câu trước</button>
          <button type="button" class="btn btn-primary" id="next-q" ${isLast ? "disabled" : ""}>Câu tiếp →</button>
          <span class="spacer"></span>
          ${footRight}
        </div>
        <p class="key-hint">Phím tắt: 1–4 hoặc A–D để chọn đáp án, Enter sang câu tiếp.</p>
      </section>
    </div>`;

  document.getElementById("prev-q").addEventListener("click", () => goTo(session.current - 1));
  document.getElementById("next-q").addEventListener("click", () => goTo(session.current + 1));
  appEl.querySelectorAll("[data-goto]").forEach((cell) => {
    cell.addEventListener("click", () => goTo(Number(cell.dataset.goto)));
  });
  appEl.querySelectorAll("[data-option]").forEach((btn) => {
    btn.addEventListener("click", () => chooseOption(Number(btn.dataset.option)));
  });
  attachSwipe();
  const currentCell = appEl.querySelector(".nav-cell.current");
  if (currentCell) {
    currentCell.scrollIntoView({ block: "nearest", inline: "center" });
  }
  const submitBtn = document.getElementById("submit-exam");
  if (submitBtn) submitBtn.addEventListener("click", askSubmitExam);
  const finishBtn = document.getElementById("finish-session");
  if (finishBtn) finishBtn.addEventListener("click", renderHome);

  if (session.mode === "exam") startTimer();
}


/* Vuốt thẻ câu hỏi kiểu flash card trên điện thoại:
   vuốt trái sang câu tiếp, vuốt phải về câu trước. */
function attachSwipe() {
  const card = appEl.querySelector(".question-card");
  if (!card) return;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let dragging = false;
  let horizontal = false;

  card.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.changedTouches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      dx = 0;
      dragging = true;
      horizontal = false;
      card.style.transition = "none";
    },
    { passive: true },
  );

  card.addEventListener(
    "touchmove",
    (event) => {
      if (!dragging) return;
      const touch = event.changedTouches[0];
      dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!horizontal && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        horizontal = true;
      }
      if (horizontal) {
        event.preventDefault();
        card.style.transform = `translateX(${dx}px) rotate(${dx / 60}deg)`;
        card.style.opacity = String(Math.max(0.55, 1 - Math.abs(dx) / 420));
      }
    },
    { passive: false },
  );

  const finish = () => {
    if (!dragging) return;
    dragging = false;
    const session = currentSession;
    const threshold = 70;
    if (horizontal && session && Math.abs(dx) > threshold) {
      const direction = dx < 0 ? 1 : -1;
      const target = session.current + direction;
      if (target >= 0 && target < session.questionIds.length) {
        card.style.transition = "transform 0.18s ease, opacity 0.18s ease";
        card.style.transform = `translateX(${-direction * 110}%) rotate(${-direction * 4}deg)`;
        card.style.opacity = "0";
        setTimeout(() => goTo(target), 170);
        return;
      }
    }
    card.style.transition = "transform 0.2s ease, opacity 0.2s ease";
    card.style.transform = "";
    card.style.opacity = "";
  };

  card.addEventListener("touchend", finish);
  card.addEventListener("touchcancel", finish);

  // Vuốt xong thì không tính là bấm chọn đáp án.
  card.addEventListener(
    "click",
    (event) => {
      if (horizontal && Math.abs(dx) > 12) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
}

function goTo(index) {
  const session = currentSession;
  if (!session) return;
  session.current = Math.min(Math.max(index, 0), session.questionIds.length - 1);
  persistSession();
  renderQuiz();
}

function chooseOption(originalIndex) {
  const session = currentSession;
  if (!session) return;
  const qid = session.questionIds[session.current];
  if (session.mode !== "exam" && session.answers[qid] != null) return;
  session.answers[qid] = originalIndex;

  if (session.mode !== "exam") {
    playAnswerSound(originalIndex === QUESTION_BY_ID.get(qid).answer);
  }
  if (session.mode === "practice") {
    if (originalIndex === QUESTION_BY_ID.get(qid).answer) clearWrong(qid);
    else markWrong(qid);
  } else if (session.mode === "wrong") {
    if (originalIndex === QUESTION_BY_ID.get(qid).answer) clearWrong(qid);
  }
  persistSession();
  renderQuiz();
}

/* ---------------- Thi thử: đồng hồ và nộp bài ---------------- */

function startTimer() {
  const tick = () => {
    const session = currentSession;
    if (!session || session.mode !== "exam") {
      stopTimer();
      return;
    }
    const remain = (session.deadline - Date.now()) / 1000;
    const timerEl = document.getElementById("exam-timer");
    if (timerEl) {
      timerEl.textContent = formatClock(remain);
      timerEl.classList.toggle("low", remain < 5 * 60);
    }
    if (remain <= 0) {
      stopTimer();
      submitExam(true);
    }
  };
  tick();
  timerId = setInterval(tick, 500);
}

async function askSubmitExam() {
  const stats = sessionStats(currentSession);
  const unanswered = stats.total - stats.answered;
  const ok = await confirmDialog({
    title: "Nộp bài thi thử?",
    body:
      unanswered > 0
        ? `Bạn còn ${unanswered} câu chưa trả lời. Nộp bài sẽ chấm điểm ngay và không sửa được nữa.`
        : "Bạn đã trả lời đủ 50 câu. Nộp bài để xem điểm và đáp án.",
    confirmLabel: "Nộp bài",
    danger: unanswered > 0,
  });
  if (ok) submitExam(false);
}

function submitExam(timeUp) {
  stopTimer();
  const session = currentSession;
  const stats = sessionStats(session);
  const score = (stats.correct / stats.total) * 10;
  const seconds = Math.min(
    EXAM_MINUTES * 60,
    Math.round((Date.now() - session.startedAt) / 1000),
  );

  for (const id of session.questionIds) {
    const picked = session.answers[id];
    if (picked != null && picked === QUESTION_BY_ID.get(id).answer) clearWrong(id);
    else markWrong(id);
  }

  store.history.unshift({
    at: Date.now(),
    score,
    correct: stats.correct,
    total: stats.total,
    seconds,
  });
  store.history = store.history.slice(0, 20);
  store.examCount = (store.examCount ?? store.history.length) + 1;
  if (store.best == null || score > store.best) store.best = score;
  store.exam = null;
  saveStore();

  renderResult({ session, stats, score, seconds, timeUp, showAll: false });
}

/* ---------------- Màn hình kết quả ---------------- */

function renderResult(result) {
  appEl.classList.remove("quiz-mode");
  currentSession = null;
  const { session, stats, score, seconds, timeUp, showAll } = result;

  const reviewItems = session.questionIds
    .map((id, index) => ({ question: QUESTION_BY_ID.get(id), picked: session.answers[id], index }))
    .filter((item) => showAll || item.picked !== item.question.answer)
    .map(({ question, picked, index }) => {
      const isCorrect = picked === question.answer;
      const pickedText =
        picked == null ? "Chưa trả lời" : escapeHtml(question.options[picked]);
      return `
        <article class="review-card ${isCorrect ? "ok" : ""}">
          <div class="question-meta">
            <span class="qnum">Câu ${index + 1}</span>
            <span>${escapeHtml(SET_BY_ID.get(question.set).title)} · câu ${question.number}</span>
            ${question.code ? `<span>Mã ${escapeHtml(question.code)}</span>` : ""}
          </div>
          <h4>${escapeHtml(question.question)}</h4>
          ${isCorrect ? "" : `<p class="review-line"><span class="tag bad">Bạn chọn:</span> ${pickedText}</p>`}
          <p class="review-line"><span class="tag ok">Đáp án đúng:</span> ${escapeHtml(question.options[question.answer])}</p>
          ${question.explanation ? `<p class="review-explain">${escapeHtml(question.explanation)}</p>` : ""}
        </article>`;
    })
    .join("");

  appEl.innerHTML = `
    <section class="result-hero">
      <p class="label">${timeUp ? "Hết giờ — kết quả thi thử" : "Kết quả thi thử"}</p>
      <p class="result-score">${formatScore(score)}<small>/10</small></p>
      <div class="result-meta">
        <span>Đúng ${stats.correct}/${stats.total} câu</span>
        <span>Thời gian ${formatClock(seconds)}</span>
        <span>Cao nhất ${formatScore(store.best)}/10</span>
      </div>
    </section>
    <div class="result-actions">
      <button type="button" class="btn btn-primary" id="exam-again">Thi thử lại</button>
      ${store.wrong.length > 0 ? `<button type="button" class="btn btn-ghost" id="review-wrong">Ôn ${store.wrong.length} câu sai</button>` : ""}
      <button type="button" class="btn btn-ghost" id="toggle-all">${showAll ? "Chỉ xem câu sai" : "Xem tất cả 50 câu"}</button>
    </div>
    <h2 class="section-title">${showAll ? "Xem lại toàn bộ bài thi" : "Các câu làm sai"}</h2>
    ${reviewItems || `<div class="empty-state"><h3>Đúng hết cả 50 câu</h3><p>Không có câu sai nào để xem lại. Giữ phong độ này vào phòng thi nhé.</p></div>`}
  `;

  document.getElementById("exam-again").addEventListener("click", startExam);
  document.getElementById("toggle-all").addEventListener("click", () =>
    renderResult({ ...result, showAll: !showAll }),
  );
  const reviewWrong = document.getElementById("review-wrong");
  if (reviewWrong) reviewWrong.addEventListener("click", startWrongReview);
  window.scrollTo({ top: 0 });
}

/* ---------------- Phím tắt ---------------- */

document.addEventListener("keydown", (event) => {
  if (tourState) {
    const key = event.key.toLowerCase();
    const scrollKeys = ["arrowup", "arrowdown", "arrowleft", "arrowright", "pageup", "pagedown", "home", "end", " "];
    const inTourBox = event.target.closest?.(".tour-box");
    if (key === "tab" || (scrollKeys.includes(key) && !(key === " " && inTourBox))) {
      event.preventDefault();
    }
    return;
  }
  if (!currentSession || modalRoot.innerHTML !== "") return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const session = currentSession;
  const qid = session.questionIds[session.current];

  const byNumber = ["1", "2", "3", "4"].indexOf(key);
  const byLetter = ["a", "b", "c", "d"].indexOf(key);
  const position = byNumber >= 0 ? byNumber : byLetter;
  if (position >= 0) {
    chooseOption(session.order[qid][position]);
    return;
  }
  if (key === "enter" || key === "arrowright") {
    event.preventDefault();
    goTo(session.current + 1);
  } else if (key === "arrowleft") {
    event.preventDefault();
    goTo(session.current - 1);
  }
});


/* ---------------- Hướng dẫn sử dụng ---------------- */

const TOUR_SEEN_KEY = "quiz-on-tap-tour-seen";
let tourState = null;
let tourRaf = 0;

function preventTourScroll(event) {
  if (tourState) event.preventDefault();
}
document.addEventListener("wheel", preventTourScroll, { passive: false });
document.addEventListener("touchmove", preventTourScroll, { passive: false });

function tourSteps() {
  const mobile = window.matchMedia("(max-width: 640px)").matches;
  const steps = [
    {
      selector: "#brand-home",
      title: "Logo về trang chủ",
      body: "Bấm vào logo Quiz ôn tập ở góc trên bất cứ lúc nào để quay về trang chủ.",
    },
    {
      selector: "[data-practice]",
      title: "Ôn từng bộ đề",
      body: "Bấm \u201cÔn bài này\u201d để luyện một bộ 50 câu. Chọn đáp án là biết đúng hay sai ngay, kèm giải thích và âm thanh.",
    },
    {
      selector: "#start-exam",
      title: "Thi thử",
      body: "Thi thử random 50 câu từ toàn bộ ngân hàng, đếm ngược 60 phút. Nộp bài mới chấm điểm và xem lại câu sai.",
      action: () => startPractice(QUIZ_DATA.sets[0].id, false),
    },
    {
      selector: ".nav-strip",
      title: "Dải số câu",
      body: "50 ô số câu nằm ngang phía trên, lướt ngang để xem hết. Bấm vào ô số để nhảy tới câu đó. Làm đúng ô hiện xanh, làm sai ô hiện đỏ.",
    },
    {
      selector: ".options",
      title: "Chọn đáp án",
      body: "Bấm vào phương án để trả lời. Câu làm sai tự được gom vào mục Ôn câu sai ở trang chủ, mỗi câu chỉ hiện một lần.",
    },
  ];
  if (mobile) {
    steps.push({
      selector: ".question-card",
      title: "Trượt thẻ để chuyển câu",
      body: "Trên điện thoại, vuốt trái trên thẻ để sang câu tiếp, vuốt phải để về câu trước, như lật flash card. Nút Câu trước / Câu tiếp ở dưới vẫn dùng được.",
    });
  } else {
    steps.push({
      selector: ".quiz-foot",
      title: "Chuyển câu",
      body: "Bấm Câu trước / Câu tiếp để chuyển câu, hoặc dùng phím 1–4, A–D để chọn đáp án và Enter để sang câu tiếp.",
    });
  }
  return steps;
}

function startTour() {
  renderHome();
  tourState = { steps: tourSteps(), index: 0 };
  document.documentElement.classList.add("tour-lock");
  document.body.classList.add("tour-lock");
  showTourStep();
}

function endTour() {
  tourState = null;
  cancelAnimationFrame(tourRaf);
  document.documentElement.classList.remove("tour-lock");
  document.body.classList.remove("tour-lock");
  document.getElementById("tour-root").innerHTML = "";
  try {
    localStorage.setItem(TOUR_SEEN_KEY, "1");
  } catch {
    /* bỏ qua nếu trình duyệt chặn lưu trữ */
  }
  renderHome();
}

function showTourStep() {
  const { steps, index } = tourState;
  const step = steps[index];
  const target = document.querySelector(step.selector);
  if (!target) {
    nextTourStep();
    return;
  }
  target.scrollIntoView({ block: "center", behavior: "smooth" });

  const root = document.getElementById("tour-root");
  const isLast = index === steps.length - 1;
  root.innerHTML = `
    <div class="tour-block"></div>
    <div class="tour-spot" id="tour-spot"></div>
    <div class="tour-box" id="tour-box" role="dialog" aria-label="Hướng dẫn sử dụng">
      <p class="tour-count">Bước ${index + 1}/${steps.length}</p>
      <h3>${escapeHtml(step.title)}</h3>
      <p>${escapeHtml(step.body)}</p>
      <div class="tour-actions">
        ${isLast
          ? `<button type="button" class="btn btn-primary" id="tour-skip">Đã hiểu</button>`
          : `<button type="button" class="btn btn-primary" id="tour-next">Tiếp</button>`}
      </div>
    </div>`;

  const setStyle = (el, prop, value) => {
    const px = `${Math.round(value)}px`;
    if (el.style[prop] !== px) el.style[prop] = px;
  };
  const place = () => {
    const spot = document.getElementById("tour-spot");
    const box = document.getElementById("tour-box");
    if (!spot || !box) return;
    const rect = target.getBoundingClientRect();
    const pad = 6;
    setStyle(spot, "left", rect.left - pad);
    setStyle(spot, "top", rect.top - pad);
    setStyle(spot, "width", rect.width + pad * 2);
    setStyle(spot, "height", rect.height + pad * 2);

    const boxWidth = Math.min(340, window.innerWidth - 24);
    setStyle(box, "width", boxWidth);
    const boxHeight = box.offsetHeight;
    let top = rect.bottom + 14;
    if (top + boxHeight > window.innerHeight - 12) {
      top = rect.top - boxHeight - 14;
    }
    top = Math.min(
      Math.max(12, top),
      Math.max(12, window.innerHeight - boxHeight - 12),
    );
    const left = Math.min(
      Math.max(12, rect.left + rect.width / 2 - boxWidth / 2),
      Math.max(12, window.innerWidth - boxWidth - 12),
    );
    setStyle(box, "top", top);
    setStyle(box, "left", left);
  };
  cancelAnimationFrame(tourRaf);
  const syncTourPlace = () => {
    if (!tourState) return;
    place();
    tourRaf = requestAnimationFrame(syncTourPlace);
  };
  place();
  tourRaf = requestAnimationFrame(syncTourPlace);

  document.getElementById("tour-skip")?.addEventListener("click", endTour);
  document.getElementById("tour-next")?.addEventListener("click", nextTourStep);
  document.querySelector("#tour-next, #tour-skip")?.focus({ preventScroll: true });
}

function nextTourStep() {
  if (!tourState) return;
  const step = tourState.steps[tourState.index];
  tourState.index += 1;
  if (tourState.index >= tourState.steps.length) {
    endTour();
    return;
  }
  if (step.action) step.action();
  showTourStep();
}


/* ---------------- Giao diện sáng / tối ---------------- */

const THEME_KEY = "quiz-on-tap-theme";
const themeToggle = document.getElementById("theme-toggle");

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function renderThemeToggle() {
  themeToggle.textContent = currentTheme() === "dark" ? "☀ Sáng" : "☾ Tối";
}

themeToggle.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* bỏ qua nếu trình duyệt chặn lưu trữ */
  }
  renderThemeToggle();
});
renderThemeToggle();

document.getElementById("brand-home").addEventListener("click", renderHome);
document.getElementById("tour-open").addEventListener("click", startTour);

dedupeWrong();
saveStore();
renderHome();
try {
  if (!localStorage.getItem(TOUR_SEEN_KEY)) startTour();
} catch {
  /* bỏ qua nếu trình duyệt chặn lưu trữ */
}
