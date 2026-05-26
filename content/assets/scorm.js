/* ============================================================
   ESCALA — SCORM 1.2 API wrapper (curso unificado)
   ============================================================
   - Busca el API recorriendo window.parent (hasta 10 niveles)
     y window.opener.
   - finish(scorePct, passed): reporta score + status
   - close(): LMSFinish + intento de cierre de ventana
   ============================================================ */
(function (global) {
  "use strict";

  var API = null;
  var initialized = false;
  var finished = false;

  function findAPIInWindow(win) {
    var attempts = 0;
    while (win && attempts < 10) {
      if (win.API) return win.API;
      if (win.parent === win) break;
      win = win.parent;
      attempts++;
    }
    return null;
  }

  function locateAPI() {
    var found = findAPIInWindow(global);
    if (found) return found;
    if (global.opener && !global.opener.closed) {
      try {
        found = findAPIInWindow(global.opener);
        if (found) return found;
      } catch (e) { /* cross-origin */ }
    }
    return null;
  }

  function init() {
    if (initialized) return true;
    API = locateAPI();
    if (!API) {
      console.warn("[SCORM] API no encontrada. Modo standalone.");
      return false;
    }
    var ok = API.LMSInitialize("");
    initialized = (ok === "true" || ok === true);
    return initialized;
  }

  function setValue(key, value) {
    if (!initialized || !API) return false;
    var r = API.LMSSetValue(key, String(value));
    return (r === "true" || r === true);
  }

  function getValue(key) {
    if (!initialized || !API) return "";
    return API.LMSGetValue(key);
  }

  function commit() {
    if (!initialized || !API) return false;
    var r = API.LMSCommit("");
    return (r === "true" || r === true);
  }

  function finish(scorePct, passed) {
    if (!initialized || !API) return false;
    try {
      if (typeof scorePct === "number" && !isNaN(scorePct)) {
        setValue("cmi.core.score.raw", Math.round(scorePct));
        setValue("cmi.core.score.min", 0);
        setValue("cmi.core.score.max", 100);
      }
      setValue("cmi.core.lesson_status", passed ? "passed" : "failed");
      commit();
      return true;
    } catch (e) {
      console.warn("[SCORM] finish() error:", e);
      return false;
    }
  }

  function close() {
    if (finished) return;
    finished = true;
    try {
      if (initialized && API) {
        setValue("cmi.core.lesson_status", "completed");
        commit();
        API.LMSFinish("");
      }
    } catch (e) { console.warn("[SCORM] close() error:", e); }

    try { if (window.top && window.top.close) window.top.close(); } catch (e) {}
    try { if (window.parent && window.parent.close) window.parent.close(); } catch (e) {}
    try { window.close(); } catch (e) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  global.addEventListener("beforeunload", function () {
    if (initialized && API && !finished) {
      try {
        commit();
        API.LMSFinish("");
      } catch (e) {}
    }
  });

  global.SCORM = {
    setValue: setValue,
    getValue: getValue,
    finish: finish,
    close: close,
    commit: commit,
    get initialized() { return initialized; }
  };
})(window);
