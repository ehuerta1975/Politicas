/* ============================================================
   ESCALA — Motor del curso unificado
   ============================================================
   - Vista de índice (TOC) + 6 módulos navegables
   - Cada módulo: 5 pantallas (intro → contenido → caso → examen → resultados)
   - Persiste progreso en localStorage Y en cmi.suspend_data
   - Reporta progreso acumulado a SCORM
   ============================================================ */
(function () {
  "use strict";

  // ---- Estado global ----
  var COURSE = window.COURSE_DATA || {};
  var MODULES = COURSE.modules || [];
  var MASTERY = 70;
  var STORAGE_KEY = "escala_curso_progreso_v1";

  // progress[moduleId] = { score: 0-100, passed: bool, attempts: n }
  var progress = loadProgress();

  // Estado de la vista
  var view = "toc";        // "toc" | "module"
  var currentModule = null;
  var currentScreen = 0;
  var caseAnswered = false;
  var caseCorrect = false;
  var examAnswers = {};
  var examSubmitted = false;
  var currentScore = 0;
  var currentPassed = false;

  // ---- Util ----
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.from((ctx || document).querySelectorAll(sel)); }
  function letter(i) { return String.fromCharCode(65 + i); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) {
    return ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[c];
  }); }

  // ---- Persistencia ----
  function loadProgress() {
    try {
      // Intentar primero desde SCORM suspend_data
      if (window.SCORM && window.SCORM.initialized) {
        var sd = window.SCORM.getValue("cmi.suspend_data");
        if (sd) {
          try { return JSON.parse(sd); } catch (e) {}
        }
      }
    } catch (e) {}
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {};
  }

  function saveProgress() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (e) {}
    try {
      if (window.SCORM && window.SCORM.initialized) {
        window.SCORM.setValue("cmi.suspend_data", JSON.stringify(progress));
        window.SCORM.commit();
      }
    } catch (e) {}
  }

  // ---- Score acumulado ----
  function computeGlobalScore() {
    var sum = 0, n = 0;
    MODULES.forEach(function (m) {
      var p = progress[m.id];
      if (p && p.passed) { sum += p.score; n++; }
    });
    return n === 0 ? 0 : Math.round(sum / n);
  }

  function modulesPassed() {
    return MODULES.filter(function (m) {
      return progress[m.id] && progress[m.id].passed;
    }).length;
  }

  function allModulesPassed() {
    return modulesPassed() === MODULES.length;
  }

  // ---- Reportar a SCORM ----
  function reportToSCORM() {
    if (!window.SCORM || !window.SCORM.initialized) return;
    var pct = computeGlobalScore();
    var done = allModulesPassed();
    try {
      window.SCORM.setValue("cmi.core.score.raw", pct);
      window.SCORM.setValue("cmi.core.score.min", 0);
      window.SCORM.setValue("cmi.core.score.max", 100);
      window.SCORM.setValue("cmi.core.lesson_status", done ? "passed" : "incomplete");
      window.SCORM.commit();
    } catch (e) {}
  }

  // ============================================================
  // VISTA: ÍNDICE (TOC)
  // ============================================================
  function renderTOC() {
    view = "toc";
    document.body.setAttribute("data-view", "toc");
    $("#topbar-module-name").style.display = "none";

    var passed = modulesPassed();
    var pct = Math.round((passed / MODULES.length) * 100);

    var html = '<div class="course-cover">' +
      '<div>' +
        '<h1 class="course-cover__title">' + COURSE.title_html + '</h1>' +
        '<p class="course-cover__lede">' + esc(COURSE.lede) + '</p>' +
        '<div class="course-cover__stats">' +
          '<div>' +
            '<div class="course-cover__stat-label">Módulos</div>' +
            '<div class="course-cover__stat-value">05</div>' +
          '</div>' +
          '<div>' +
            '<div class="course-cover__stat-label">Duración</div>' +
            '<div class="course-cover__stat-value">~55 min</div>' +
          '</div>' +
          '<div>' +
            '<div class="course-cover__stat-label">Aprobación</div>' +
            '<div class="course-cover__stat-value">70%</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<aside class="course-cover__side">' +
        '<h3>Cómo funciona el curso</h3>' +
        '<p>Cada módulo consiste en una introducción, contenido con tarjetas y avisos, un caso práctico y un examen de cinco preguntas.</p>' +
        '<p>Necesitas obtener al menos 70% en cada módulo para aprobarlo. Puedes repetir un módulo si no apruebas.</p>' +
        '<p>El curso se marca como completado cuando hayas aprobado los cinco módulos.</p>' +
      '</aside>' +
    '</div>';

    // Progreso global
    html +=
      '<div class="global-progress">' +
        '<span class="global-progress__label">Progreso del curso</span>' +
        '<div class="global-progress__bar"><div class="global-progress__fill" style="width:' + pct + '%"></div></div>' +
        '<span class="global-progress__count">' + passed + ' / ' + MODULES.length + ' módulos aprobados</span>' +
      '</div>';

    // TOC
    html += '<div class="toc">' +
      '<h2 class="toc__title">Contenido del curso</h2>' +
      '<div class="toc__list">';

    MODULES.forEach(function (m) {
      var p = progress[m.id];
      var statusClass = "toc__status--pending";
      var statusText = "Pendiente";
      var itemClass = "";
      if (p && p.passed) {
        statusClass = "toc__status--done";
        statusText = "Aprobado · " + p.score + "%";
        itemClass = "toc__item--done";
      } else if (p && p.score !== undefined) {
        statusClass = "toc__status--fail";
        statusText = "Reintentar · " + p.score + "%";
      }

      html +=
        '<button class="toc__item ' + itemClass + '" data-mod="' + m.id + '">' +
          '<div class="toc__num">' + m.num + '</div>' +
          '<div class="toc__body">' +
            '<div class="toc__name">' + esc(m.title_plain) + '</div>' +
            '<div class="toc__desc">' + esc(m.short_desc) + '</div>' +
          '</div>' +
          '<div class="toc__status ' + statusClass + '">' + statusText + '</div>' +
          '<div class="toc__arrow">→</div>' +
        '</button>';
    });

    html += '</div></div>';

    // Banner final
    if (allModulesPassed()) {
      html +=
        '<div class="course-final">' +
          '<div class="course-final__eyebrow">Curso completado</div>' +
          '<h2 class="course-final__title">Has terminado el <em>Código de Ética</em> y Políticas ESCALA</h2>' +
          '<p class="course-final__lede">Aprobaste los cinco módulos. Tu cumplimiento ha sido registrado y forma parte del compromiso institucional de los Escalos.</p>' +
          '<div class="course-final__score">' +
            '<span class="course-final__score-val">' + computeGlobalScore() + '</span>' +
            '<span class="course-final__score-label">/ 100 promedio</span>' +
          '</div>' +
          '<div><button class="btn btn--on-dark btn--lg" id="btn-finish-course">Finalizar curso ✓</button></div>' +
        '</div>';
    }

    $("#main-content").innerHTML = html;
    $("#footer-nav").style.display = "none";

    // Listeners
    $$(".toc__item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openModule(btn.getAttribute("data-mod"));
      });
    });

    var finishBtn = $("#btn-finish-course");
    if (finishBtn) finishBtn.addEventListener("click", finishCourse);

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // ============================================================
  // VISTA: MÓDULO
  // ============================================================
  function openModule(modId) {
    var m = MODULES.find(function (x) { return x.id === modId; });
    if (!m) return;

    currentModule = m;
    currentScreen = 0;
    caseAnswered = false;
    caseCorrect = false;
    examAnswers = {};
    examSubmitted = false;
    currentScore = 0;
    currentPassed = false;

    view = "module";
    document.body.setAttribute("data-view", "module");
    $("#topbar-module-name").textContent = "Módulo " + m.num;
    $("#topbar-module-name").style.display = "inline";

    renderModule(m);
    showScreen(0);
  }

  function renderModule(m) {
    // Construir las 5 pantallas como HTML completo
    var html =
      '<button class="back-to-toc" id="back-to-toc">← Volver al índice</button>' +

      '<div class="progress" style="padding:0 0 20px 0;background:transparent;border:0;">' +
        Array.from({length: 5}).map(function () { return '<div class="progress__step"></div>'; }).join("") +
      '</div>' +

      // Pantalla 1: hero
      '<section class="screen" id="screen-0">' +
        '<div class="hero">' +
          '<div>' +
            '<div class="hero__module-num">Módulo ' + m.num + '</div>' +
            '<h1 class="hero__title">' + m.title_html + '</h1>' +
            '<p class="hero__lede">' + esc(m.lede) + '</p>' +
            '<div class="hero__meta">' +
              m.meta.map(function (kv) {
                return '<div class="hero__meta-item">' +
                  '<span class="hero__meta-label">' + esc(kv[0]) + '</span>' +
                  '<span class="hero__meta-value">' + esc(kv[1]) + '</span>' +
                '</div>';
              }).join("") +
            '</div>' +
          '</div>' +
          '<aside class="objectives">' +
            '<h2 class="objectives__title">Objetivos del módulo</h2>' +
            '<ul class="objectives__list">' +
              m.objectives.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join("") +
            '</ul>' +
          '</aside>' +
        '</div>' +
      '</section>' +

      // Pantalla 2: contenido
      '<section class="screen" id="screen-1">' +
        '<div class="section-eyebrow">' + esc(m.content_eyebrow) + '</div>' +
        '<h2 class="section-title">' + esc(m.content_title) + '</h2>' +
        '<p class="section-intro">' + esc(m.content_intro) + '</p>' +
        '<div class="card-grid">' +
          m.cards.map(function (c) {
            return '<div class="card card--' + c.color + '">' +
              '<div class="card__label">' + esc(c.label) + '</div>' +
              '<h3 class="card__title">' + esc(c.title) + '</h3>' +
              '<p class="card__body">' + esc(c.body) + '</p>' +
            '</div>';
          }).join("") +
        '</div>' +
        m.alerts.map(function (a) {
          return '<div class="alert alert--' + a.kind + '">' +
            '<div class="alert__label">' + esc(a.label) + '</div>' +
            '<p class="alert__body">' + esc(a.body) + '</p>' +
          '</div>';
        }).join("") +
      '</section>' +

      // Pantalla 3: caso práctico
      '<section class="screen" id="screen-2">' +
        '<div class="case">' +
          '<div class="case__eyebrow">Caso práctico</div>' +
          '<h2 class="case__title">' + esc(m.case.title) + '</h2>' +
          '<p class="case__narrative">' + m.case.narrative + '</p>' +
        '</div>' +
        '<div class="case-question">' +
          '<h3 class="case-question__title">' + esc(m.case.question) + '</h3>' +
          '<div class="options" id="case-options"></div>' +
          '<div class="feedback" id="case-feedback">' +
            '<div class="feedback__label" id="case-feedback-label"></div>' +
            '<p class="feedback__body" id="case-feedback-body"></p>' +
          '</div>' +
        '</div>' +
      '</section>' +

      // Pantalla 4: examen
      '<section class="screen" id="screen-3">' +
        '<div class="section-eyebrow">Evaluación</div>' +
        '<h2 class="section-title">Examen del módulo</h2>' +
        '<div class="exam-header">' +
          '<p class="section-intro" style="margin:0;max-width:520px;">' +
            'Cinco preguntas para verificar tu comprensión. Se requiere 70% para aprobar.' +
          '</p>' +
          '<div class="exam-header__counter">' +
            'Respondidas <span id="exam-counter-answered">0</span> de <span id="exam-counter-total">' + m.exam.length + '</span>' +
          '</div>' +
        '</div>' +
        '<div id="exam-list"></div>' +
      '</section>' +

      // Pantalla 5: resultados
      '<section class="screen" id="screen-4">' +
        '<div class="results-header">' +
          '<div class="score-circle">' +
            '<svg viewBox="0 0 180 180">' +
              '<circle class="score-circle__track" cx="90" cy="90" r="80"></circle>' +
              '<circle class="score-circle__bar" id="score-bar" cx="90" cy="90" r="80"></circle>' +
            '</svg>' +
            '<div class="score-circle__label">' +
              '<div class="score-circle__number" id="score-number">0</div>' +
              '<div class="score-circle__pct">de 100</div>' +
            '</div>' +
          '</div>' +
          '<div class="results-status" id="results-status"></div>' +
          '<h2 class="results-title" id="results-title"></h2>' +
          '<p class="results-lede" id="results-lede"></p>' +
        '</div>' +
        '<div class="scorm-report">' +
          '<h3 class="scorm-report__title">Reporte SCORM</h3>' +
          '<div class="scorm-report__row">' +
            '<span class="scorm-report__key">Estado de la API</span>' +
            '<span class="scorm-report__val" id="scorm-init">—</span>' +
          '</div>' +
          '<div class="scorm-report__row">' +
            '<span class="scorm-report__key">Score del módulo</span>' +
            '<span class="scorm-report__val" id="scorm-score">—</span>' +
          '</div>' +
          '<div class="scorm-report__row">' +
            '<span class="scorm-report__key">cmi.core.score.raw (curso)</span>' +
            '<span class="scorm-report__val" id="scorm-global-score">—</span>' +
          '</div>' +
          '<div class="scorm-report__row">' +
            '<span class="scorm-report__key">cmi.core.lesson_status</span>' +
            '<span class="scorm-report__val" id="scorm-status">—</span>' +
          '</div>' +
        '</div>' +
        '<div class="review">' +
          '<h3 class="review__title">Revisión de respuestas</h3>' +
          '<div id="review-list"></div>' +
        '</div>' +
        '<div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">' +
          '<button class="btn btn--ghost btn--lg" id="btn-retry" style="display:none;">↩ Repetir módulo</button>' +
          '<button class="btn btn--primary btn--lg" id="btn-to-toc">Volver al índice →</button>' +
        '</div>' +
      '</section>';

    $("#main-content").innerHTML = html;
    $("#footer-nav").style.display = "flex";

    // Listeners de navegación
    $("#back-to-toc").addEventListener("click", function () {
      if (confirm("¿Volver al índice? Tu progreso en este módulo no se guardará si no terminas el examen.")) {
        renderTOC();
      }
    });

    $("#nav-next").onclick = goNext;
    $("#nav-back").onclick = goBack;

    // Render dinámico de caso + examen
    renderCase(m);
    renderExam(m);
  }

  // ---- Navegación de pantallas dentro del módulo ----
  function showScreen(idx) {
    $$("#main-content .screen").forEach(function (s, i) {
      s.classList.toggle("screen--active", i === idx);
    });
    $$("#main-content .progress__step").forEach(function (step, i) {
      step.classList.remove("progress__step--done", "progress__step--active");
      if (i < idx) step.classList.add("progress__step--done");
      else if (i === idx) step.classList.add("progress__step--active");
    });

    updateFooterNav(idx);
    window.scrollTo({ top: 0, behavior: "smooth" });
    currentScreen = idx;
  }

  function updateFooterNav(idx) {
    var back = $("#nav-back");
    var next = $("#nav-next");
    back.style.display = idx === 0 ? "none" : "inline-flex";

    if (idx === 2) {
      next.disabled = !caseAnswered;
      next.textContent = "Continuar al examen";
      next.style.display = "inline-flex";
    } else if (idx === 3) {
      next.disabled = false;
      next.textContent = "Calificar examen";
      next.style.display = "inline-flex";
    } else if (idx === 4) {
      next.style.display = "none";
      back.style.display = "none";
    } else {
      next.disabled = false;
      next.textContent = "Continuar";
      next.style.display = "inline-flex";
    }
  }

  function goNext() {
    if (currentScreen === 3 && !examSubmitted) {
      gradeExam();
      return;
    }
    if (currentScreen < 4) showScreen(currentScreen + 1);
  }

  function goBack() {
    if (currentScreen > 0) showScreen(currentScreen - 1);
  }

  // ---- Caso práctico ----
  function renderCase(m) {
    var opts = $("#case-options");
    opts.innerHTML = "";
    m.case.options.forEach(function (opt, i) {
      var btn = document.createElement("button");
      btn.className = "option";
      btn.innerHTML =
        '<span class="option__letter">' + letter(i) + '</span>' +
        '<span class="option__text">' + esc(opt) + '</span>';
      btn.addEventListener("click", function () { answerCase(m, i); });
      opts.appendChild(btn);
    });
  }

  function answerCase(m, idx) {
    if (caseAnswered) return;
    caseAnswered = true;
    caseCorrect = (idx === m.case.correct);

    $$("#case-options .option").forEach(function (btn, i) {
      btn.disabled = true;
      if (i === m.case.correct) btn.classList.add("option--correct");
      else if (i === idx) btn.classList.add("option--incorrect");
    });

    var fb = $("#case-feedback");
    fb.classList.add("feedback--show", caseCorrect ? "feedback--correct" : "feedback--incorrect");
    $("#case-feedback-label").textContent = caseCorrect ? "Respuesta correcta" : "Revisión";
    $("#case-feedback-body").innerHTML = caseCorrect ? m.case.feedbackCorrect : m.case.feedbackIncorrect;

    updateFooterNav(currentScreen);
  }

  // ---- Examen ----
  function renderExam(m) {
    var list = $("#exam-list");
    list.innerHTML = "";
    m.exam.forEach(function (q, qi) {
      var typeLabel = q.type === "tf" ? "Verdadero / Falso" : "Opción múltiple";
      var card = document.createElement("div");
      card.className = "question";
      card.innerHTML =
        '<div class="question__num">Pregunta ' + (qi + 1) + ' de ' + m.exam.length +
        ' <span class="question__type">' + typeLabel + '</span></div>' +
        '<h3 class="question__text">' + esc(q.text) + '</h3>' +
        '<div class="options" id="q-' + qi + '-opts"></div>';
      list.appendChild(card);

      var choices = q.type === "tf" ? ["Verdadero", "Falso"] : q.options;
      var optsCt = $("#q-" + qi + "-opts");
      choices.forEach(function (opt, oi) {
        var btn = document.createElement("button");
        btn.className = "option";
        btn.setAttribute("data-q", qi);
        btn.setAttribute("data-opt", oi);
        btn.innerHTML =
          '<span class="option__letter">' + letter(oi) + '</span>' +
          '<span class="option__text">' + esc(opt) + '</span>';
        btn.addEventListener("click", function () { selectExamAnswer(qi, oi); });
        optsCt.appendChild(btn);
      });
    });
  }

  function selectExamAnswer(qi, oi) {
    if (examSubmitted) return;
    examAnswers[qi] = oi;
    $$('[data-q="' + qi + '"]').forEach(function (btn, i) {
      btn.classList.toggle("option--selected", parseInt(btn.getAttribute("data-opt")) === oi);
    });
    $("#exam-counter-answered").textContent = Object.keys(examAnswers).length;
  }

  function gradeExam() {
    var m = currentModule;
    var unanswered = m.exam.length - Object.keys(examAnswers).length;
    if (unanswered > 0) {
      if (!confirm("Te falta" + (unanswered === 1 ? "" : "n") + " " + unanswered + " pregunta" + (unanswered === 1 ? "" : "s") + " por responder. ¿Deseas calificar de todos modos?")) return;
    }

    examSubmitted = true;
    var correct = 0;
    m.exam.forEach(function (q, qi) {
      var ans = examAnswers[qi];
      var isCorrect = (ans === q.correct);
      if (isCorrect) correct++;
      $$('[data-q="' + qi + '"]').forEach(function (btn) {
        btn.disabled = true;
        btn.classList.remove("option--selected");
        var oi = parseInt(btn.getAttribute("data-opt"));
        if (oi === q.correct) btn.classList.add("option--correct");
        else if (oi === ans) btn.classList.add("option--incorrect");
      });
    });

    currentScore = Math.round((correct / m.exam.length) * 100);
    currentPassed = currentScore >= MASTERY;

    // Guardar progreso (solo si mejora o es el primer intento)
    var prev = progress[m.id] || { attempts: 0 };
    progress[m.id] = {
      score: currentScore,
      passed: currentPassed,
      attempts: (prev.attempts || 0) + 1
    };
    saveProgress();
    reportToSCORM();

    renderResults(m, correct);
    showScreen(4);
  }

  function renderResults(m, correctCount) {
    var pct = currentScore;
    var passed = currentPassed;

    var bar = $("#score-bar");
    var circumference = 2 * Math.PI * 80;
    bar.setAttribute("stroke-dasharray", circumference);
    bar.setAttribute("stroke-dashoffset", circumference);
    bar.classList.remove("score-circle__bar--pass", "score-circle__bar--fail");
    bar.classList.add(passed ? "score-circle__bar--pass" : "score-circle__bar--fail");

    setTimeout(function () {
      bar.setAttribute("stroke-dashoffset", circumference - (pct / 100) * circumference);
    }, 100);

    $("#score-number").textContent = pct;

    var status = $("#results-status");
    status.className = "results-status " + (passed ? "results-status--pass" : "results-status--fail");
    status.textContent = passed ? "Aprobado" : "No aprobado";

    $("#results-title").textContent = passed ? "Módulo completado" : "No alcanzaste la calificación mínima";
    $("#results-lede").textContent = passed
      ? "Obtuviste " + correctCount + " de " + m.exam.length + " respuestas correctas. Has cumplido con los lineamientos de este módulo."
      : "Obtuviste " + correctCount + " de " + m.exam.length + " respuestas correctas. Se requiere " + MASTERY + "% para aprobar. Repasa el contenido y vuelve a intentarlo.";

    // Revisión
    var review = $("#review-list");
    review.innerHTML = "";
    m.exam.forEach(function (q, qi) {
      var ans = examAnswers[qi];
      var isCorrect = (ans === q.correct);
      var choices = q.type === "tf" ? ["Verdadero", "Falso"] : q.options;
      var yourAns = (typeof ans === "number") ? choices[ans] : "Sin respuesta";
      var rightAns = choices[q.correct];

      var item = document.createElement("div");
      item.className = "review-item";
      item.innerHTML =
        '<div class="review-item__header">' +
          '<span class="review-item__num">Pregunta ' + (qi + 1) + '</span>' +
          '<span class="review-item__status ' + (isCorrect ? "review-item__status--correct" : "review-item__status--incorrect") + '">' +
            (isCorrect ? "Correcta" : "Incorrecta") +
          '</span>' +
        '</div>' +
        '<p class="review-item__q">' + esc(q.text) + '</p>' +
        '<p class="review-item__answer">' +
          '<strong>Tu respuesta:</strong> ' + esc(yourAns) +
          (isCorrect ? "" : '<br><strong>Respuesta correcta:</strong> ' + esc(rightAns)) +
          (q.rationale ? '<br><span style="color:var(--gray-500)">' + esc(q.rationale) + '</span>' : "") +
        '</p>';
      review.appendChild(item);
    });

    // Reporte SCORM
    var scormInit = window.SCORM && window.SCORM.initialized;
    $("#scorm-init").textContent = scormInit ? "Conectado" : "Standalone (sin LMS)";
    $("#scorm-score").textContent = pct + " / 100";
    $("#scorm-global-score").textContent = computeGlobalScore() + " / 100";
    $("#scorm-status").textContent = allModulesPassed() ? "passed" : "incomplete";

    // Botones
    var retryBtn = $("#btn-retry");
    var tocBtn = $("#btn-to-toc");
    if (passed) {
      retryBtn.style.display = "none";
      tocBtn.style.display = "inline-flex";
      tocBtn.textContent = allModulesPassed() ? "Ver finalización del curso →" : "Volver al índice →";
    } else {
      retryBtn.style.display = "inline-flex";
      tocBtn.style.display = "inline-flex";
      tocBtn.textContent = "Volver al índice";
    }

    retryBtn.onclick = function () { openModule(m.id); };
    tocBtn.onclick = function () { renderTOC(); };
  }

  // ---- Finalizar curso ----
  function finishCourse() {
    var btn = $("#btn-finish-course");
    if (btn) { btn.disabled = true; btn.textContent = "Cerrando…"; }

    if (window.SCORM) {
      try { window.SCORM.close(); } catch (e) {}
    }

    setTimeout(function () {
      if (btn) {
        btn.textContent = "Curso finalizado";
      }
      // Mensaje si el navegador bloquea el cierre
      var p = document.createElement("p");
      p.className = "course-final__lede";
      p.style.marginTop = "var(--space-6)";
      p.textContent = "El curso ha sido completado. Puedes cerrar esta ventana manualmente.";
      var parent = $(".course-final");
      if (parent && !parent.querySelector(".final-msg")) {
        p.classList.add("final-msg");
        parent.appendChild(p);
      }
    }, 400);
  }

  // ---- Init ----
  document.addEventListener("DOMContentLoaded", function () {
    // Reportar inicio
    if (window.SCORM && window.SCORM.initialized) {
      var st = window.SCORM.getValue("cmi.core.lesson_status");
      if (!st || st === "not attempted") {
        window.SCORM.setValue("cmi.core.lesson_status", "incomplete");
        window.SCORM.commit();
      }
    }
    renderTOC();
  });
})();
