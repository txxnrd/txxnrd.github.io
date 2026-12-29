const get = id => document.getElementById(id);
const form = get("rating-form");
const scores = get("scores");
const reason = get("reason");
const note = get("form-note");
const study = get("study");
const notice = get("notice");
const picker = get("case-picker");
const access = get("access-form");
const apiBase = document.querySelector('meta[name="judge-api"]')?.content ?? "";
const storageKey = "whenarena-answer-judge:evaluator-code";

let cases = [];
let ratings = new Map();
let submitted = null;
let current = 0;
let busy = false;
let accessCode = "";

try { accessCode = sessionStorage.getItem(storageKey) ?? ""; } catch {}

for (let n = 1; n <= 10; n++) {
  const label = document.createElement("label");
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "score";
  radio.value = String(n);
  radio.required = true;
  const figure = document.createElement("span");
  figure.textContent = String(n);
  label.append(radio, figure);
  scores.append(label);
}
get("standing-query").tabIndex = -1;

async function api(path, options) {
  const res = await fetch(apiBase + path, {
    ...options,
    credentials: "omit",
    headers: { ...options?.headers, "X-Judge-Code": accessCode },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new Error(body.error || "연결에 실패했어요. 잠시 후 다시 시도해 주세요.");
    error.status = res.status;
    throw error;
  }
  return res.json();
}

function showAccessPrompt(message = "받은 평가자 코드를 입력해 주세요.") {
  access.hidden = false;
  study.hidden = true;
  get("progress-panel").hidden = true;
  get("top-actions").hidden = true;
  notice.hidden = false;
  notice.textContent = message;
  get("retry").hidden = true;
}

function setNote(text = "", error = false) {
  note.textContent = text;
  note.classList.toggle("error", error);
}

function updateControls() {
  get("score-field").disabled = Boolean(submitted || busy);
  reason.disabled = Boolean(submitted || busy);
  get("save").disabled = Boolean(submitted || busy);
  get("previous").disabled = current === 0 || busy;
  get("next").disabled = current === cases.length - 1 || busy;
  get("complete").disabled = Boolean(submitted || busy);
}

function render() {
  const item = cases[current];
  const rating = ratings.get(item.case_id);
  get("case-number").textContent = "문항 " + (current + 1) + " / " + cases.length;
  get("case-status").textContent = rating ? "저장됨" : "미채점";
  get("case-status").classList.toggle("saved", Boolean(rating));
  get("standing-query").textContent = item.standing_query;
  get("reference-answer").textContent = item.reference_answer;
  get("candidate-answer").textContent = item.candidate_answer;
  for (const radio of scores.querySelectorAll("input")) radio.checked = Number(radio.value) === rating?.score;
  reason.value = rating?.reason ?? "";

  get("progress-count").textContent = ratings.size + " / " + cases.length;
  get("progress").value = ratings.size;
  get("progress").max = cases.length;
  get("download").hidden = ratings.size === 0;
  get("complete-panel").hidden = ratings.size !== cases.length;
  get("complete").hidden = Boolean(submitted);
  get("complete-title").textContent = submitted ? "최종 제출 완료" : "100문항 저장 완료";
  get("complete-text").textContent = submitted ? "저장한 채점을 CSV로 내려받을 수 있어요." : "최종 제출 후에는 점수를 수정할 수 없어요.";
  get("save").hidden = Boolean(submitted);

  const grid = get("case-grid");
  const entries = cases.map((row, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = String(index + 1);
    button.classList.toggle("rated", ratings.has(row.case_id));
    button.setAttribute("aria-label", "문항 " + (index + 1) + (ratings.has(row.case_id) ? ", 저장됨" : ", 미채점"));
    if (current === index) button.setAttribute("aria-current", "step");
    button.addEventListener("click", () => navigate(index));
    return button;
  });
  grid.replaceChildren(...entries);
  updateControls();
}

function unsaved() {
  if (!cases.length || submitted) return false;
  const rating = ratings.get(cases[current].case_id);
  const score = form.elements.score.value;
  return score !== (rating ? String(rating.score) : "") || reason.value.trim() !== (rating?.reason ?? "");
}

function navigate(index) {
  if (busy || index < 0 || index >= cases.length || index === current) return;
  if (unsaved() && !window.confirm("이 문항에 저장하지 않은 변경이 있어요. 문항을 이동할까요?")) return;
  current = index;
  picker.open = false;
  setNote();
  render();
  get("standing-query").focus({ preventScroll: true });
}

async function init() {
  if (!accessCode) return showAccessPrompt();
  get("access-submit").disabled = true;
  notice.hidden = false;
  notice.textContent = "평가 문항을 불러오는 중입니다.";
  get("retry").hidden = true;
  try {
    const data = await api("/api/study");
    cases = data.cases;
    ratings = new Map(data.ratings.map(row => [row.case_id, row]));
    submitted = data.submitted_at;
    current = Math.max(0, cases.findIndex(item => !ratings.has(item.case_id)));
    try { sessionStorage.setItem(storageKey, accessCode); } catch {}
    notice.hidden = true;
    access.hidden = true;
    get("access-code").value = "";
    study.hidden = false;
    get("progress-panel").hidden = false;
    get("top-actions").hidden = false;
    render();
  } catch (error) {
    if (error.status === 401) {
      accessCode = "";
      try { sessionStorage.removeItem(storageKey); } catch {}
      showAccessPrompt(error.message);
    } else {
      notice.textContent = error.message;
      get("retry").hidden = false;
    }
  } finally {
    get("access-submit").disabled = false;
  }
}

access.addEventListener("submit", event => {
  event.preventDefault();
  accessCode = get("access-code").value.trim();
  init();
});
get("sign-out").addEventListener("click", () => {
  if (unsaved() && !window.confirm("이 문항에 저장하지 않은 변경이 있어요. 평가자 코드를 변경할까요?")) return;
  accessCode = "";
  cases = [];
  ratings = new Map();
  submitted = null;
  try { sessionStorage.removeItem(storageKey); } catch {}
  showAccessPrompt();
  get("access-code").focus();
});
get("download").addEventListener("click", async () => {
  try {
    const result = await fetch(apiBase + "/api/ratings.csv", {
      credentials: "omit", headers: { "X-Judge-Code": accessCode },
    });
    if (!result.ok) throw new Error("채점 결과를 다운로드하지 못했어요.");
    const href = URL.createObjectURL(await result.blob());
    const link = document.createElement("a");
    link.href = href;
    link.download = "whenarena-human-ratings.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } catch (error) {
    setNote(error.message, true);
  }
});
get("retry").addEventListener("click", init);
get("previous").addEventListener("click", () => navigate(current - 1));
get("next").addEventListener("click", () => navigate(current + 1));
form.addEventListener("input", () => setNote());
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy || submitted) return;
  const explanation = reason.value.trim();
  if (!explanation) {
    reason.focus();
    return setNote("채점 근거를 짧게 입력해 주세요.", true);
  }
  const body = JSON.stringify({ case_id: cases[current].case_id, score: Number(form.elements.score.value), reason: explanation });
  busy = true;
  updateControls();
  setNote("저장 중입니다.");
  let focusAfterSave;
  try {
    const saved = await api("/api/rating", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    ratings.set(saved.case_id, saved);
    const later = cases.findIndex((item, index) => index > current && !ratings.has(item.case_id));
    const remaining = cases.findIndex(item => !ratings.has(item.case_id));
    if (later >= 0 || remaining >= 0) current = later >= 0 ? later : remaining;
    render();
    setNote(remaining < 0 ? "마지막 채점을 저장했어요." : "이전 문항을 저장했어요.");
    focusAfterSave = remaining < 0 ? get("complete") : get("standing-query");
  } catch (error) {
    setNote(error.message, true);
  } finally {
    busy = false;
    updateControls();
    focusAfterSave?.focus({ preventScroll: true });
  }
});

get("complete").addEventListener("click", async () => {
  if (busy || submitted || !window.confirm("저장한 100문항을 최종 제출할까요?")) return;
  busy = true;
  updateControls();
  try {
    const data = await api("/api/complete", { method: "POST" });
    submitted = data.submitted_at;
    ratings = new Map(data.ratings.map(row => [row.case_id, row]));
    render();
    setNote("최종 제출을 완료했어요.");
  } catch (error) {
    setNote(error.message, true);
  } finally {
    busy = false;
    updateControls();
  }
});

window.addEventListener("beforeunload", event => {
  if (unsaved()) event.preventDefault();
});

init();
