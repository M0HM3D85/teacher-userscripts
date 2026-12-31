// ==UserScript==
// @name         M85 Noor Grades Assistant v3.0.0-beta28
// @namespace    https://greasyfork.org/users/1636459
// @version      3.0.0-beta28
// @description  مساعد نور: استيراد مرن، قوالب Excel، تحقق، تحليل وتقارير، ورصد جماعي تجريبي عبر أزرار نور.
// @author       Mohammed Almalki (M0HM3D85)
// @homepageURL  https://greasyfork.org/en/users/1636459-m0hm3d85
// @supportURL   https://github.com/M0HM3D85/teacher-userscripts/issues
// @copyright    2026, Mohammed Almalki (M0HM3D85)
// @license      All Rights Reserved
// @match        https://noor.moe.gov.sa/Noor/EduWaveEducational/DegreesEducationalPathSystem.aspx*
// @match        https://*.noor.moe.gov.sa/Noor/EduWaveEducational/DegreesEducationalPathSystem.aspx*
// @require      https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js
// @run-at       document-idle
// @grant        none
// © 2026 Mohammed Almalki (M0HM3D85) — جميع الحقوق محفوظة.
// ==/UserScript==

/*
 * M85 Noor Grades Assistant
 * Copyright (c) 2026 Mohammed Almalki (M0HM3D85)
 * X:          https://x.com/M0HM3D85
 * Snapchat:   https://www.snapchat.com/add/M0HM3D85
 * GreasyFork: https://greasyfork.org/users/1636459
 *
 * هذه النسخة لا تفترض عدداً ثابتاً لأعمدة الدرجات. يتم اكتشاف بنية جدول نور
 * في كل مرة، ثم ربطها بأعمدة الملف المستورد قبل أي تعبئة.
 * beta28: منع تكرار ملفات المصدر وتوضيح تداخل السجلات قبل الرصد الجماعي.
 * beta27: اختيار القوالب مستقل عن الفحص، وتصدير اللقطات المكتملة أثناء الانتظار أو التوقف.
 * beta26: قوالب Excel ذكية من الكشوف المكتملة، مع سياق محفوظ يمنع استخدام القالب في كشف مختلف.
 * beta25: دعم كشوف نهاية الفصل للاختبارات المفردة عند تطابق عنوان العمود وعدم وجود حقول إدخال.
 * beta24: التعرف على كشوف نهاية الفصل للعرض فقط وتجاوزها دون رصد أو حفظ.
 * beta23: تنقل صفحات الفحص آلياً بإذن صريح لتأكيد نافذة نور الأصلية، مع حارس عدم تغير الحقول.
 * beta22: فحص الكشوف المتسلسل للقراءة فقط مع ذاكرة الجلسة وانتظار التنقل اليدوي بين الصفحات.
 * beta21: خريطة التكليفات الهرمية وفصل المسارات غير المتاحة للرصد عن أخطاء الاكتشاف.
 * beta20: اكتشاف علاقات التكليفات وفحص الكشوف للقراءة فقط.
 * beta19: واجهة محسنة، ترتيب آمن، تقارير متعددة الفصول، ودليل.
 * beta18: عرض أسماء الطلاب المتجاوزين مباشرة، واختيار قسم نور من الخيارات الأصلية.
 * beta17: خيار صريح لتجاوز الطلاب غير الموجودين في المصدر دون تعديلهم، مع بيانهم والتحقق من التغطية.
 * beta16: معالج الرصد الجماعي التجريبي، تحقّق من الحفظ عبر إعادة القراءة، وتوقف آمن.
 * لا يُعتمد للإنتاج قبل اختبار الحفظ والانتقال على نور.
 */

(function () {
  'use strict';

  const VERSION = '3.0.0-beta28';
  const APP_ID = 'm85-noor-grades-v3';
  const STYLE_ID = 'm85-noor-grades-v3-style';
  const ROW_STYLE_ID = 'm85-noor-grades-v3-row-style';
  const SESSION_KEY = 'm85_noor_grades_v3_session';
  const SESSION_BACKUP_KEY = 'm85_noor_grades_v3_session_backup';
  const RUN_KEY = 'm85_noor_grades_v3_run';
  const REPORT_KEY = 'm85_noor_grades_v3_report';
  const UI_KEY = 'm85_noor_grades_v3_ui';
  const CATALOG_KEY = 'm85_noor_grades_v3_catalog';
  const DISCOVERY_KEY = 'm85_noor_grades_v3_discovery';
  const DIAG_KEY = 'm85_noor_grades_v3_diagnostics';
  const ANALYSIS_KEY = 'm85_noor_grades_v3_analysis';
  const PAGER_FLOW_KEY = 'm85_noor_grades_v3_pager_flow';
  const CLASS_FLOW_KEY = 'm85_noor_grades_v3_class_flow';
  const TEMPLATE_KEY = 'm85_noor_grades_v3_templates_v1';
  const DIGITS_RE = /^\d{8,14}$/;

  let runtimeTimer = null;
  let runtimeBusy = false;

  const runtime = {
    loadToken: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    grid: null,
    lastPlan: null,
    lastFillResult: null,
    analysis: null,
    originals: [],
    status: '',
    statusType: 'info'
  };

  // ---------- Utilities ----------

  const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();

  function toLatinDigits(value) {
    return String(value ?? '')
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  }

  function digitsOnly(value) {
    return toLatinDigits(value).replace(/\D/g, '');
  }

  function normalizeStudentId(value) {
    const raw = toLatinDigits(value).trim().replace(/[\s-]/g, '');
    if (!DIGITS_RE.test(raw)) return '';
    return raw.replace(/^0+/, '') || '0';
  }

  function normalizeName(value) {
    return clean(value)
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/ـ/g, '')
      .replace(/[إأآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/[“”"'`،,.;:؛!?؟()\[\]{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function normalizeHeader(value) {
    return normalizeName(
      toLatinDigits(value)
        .replace(/\s*\/\s*\d+(?:\.\d+)?\s*$/g, '')
        .replace(/--\s*الكل\s*--/g, '')
        .replace(/حاضر|غائب|غاش|صفر/g, '')
    ).replace(/\s+/g, ' ').trim();
  }


  function isAutoIgnoredSourceHeader(value) {
    const h = normalizeHeader(value);
    return value===SMART_MARK || /^(المجموع|مجموع|المجموع الكلي|المجموع النهائي|ملاحظات|ملاحظة|ملاحظات المعلم|التقدير|النتيجة|الحالة|total|notes?|comments?)$/i.test(h);
  }

  function isNonGradeNoorHeader(value) {
    const h = normalizeHeader(value);
    return /^(المجموع|مجموع|المجموع الكلي|المجموع النهائي|ملاحظات|ملاحظة|التقدير|النتيجة|الحالة)$/i.test(h);
  }

  function normalizeGrade(value) {
    const s = toLatinDigits(value).replace(/[٫،,]/g, '.').trim();
    return /^\d+(?:\.\d{1,2})?$/.test(s) ? s : '';
  }

  function gradeNumber(value) {
    const s = normalizeGrade(value);
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function sameNumericValue(a, b) {
    const na = gradeNumber(a);
    const nb = gradeNumber(b);
    if (na === null || nb === null) return clean(a) === clean(b);
    return Math.abs(na - nb) < 1e-9;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeJsonParse(value, fallback) {
    try { return JSON.parse(value); } catch (_) { return fallback; }
  }

  function hashString(str) {
    let h = 2166136261;
    const s = String(str ?? '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function unique(arr) {
    return [...new Set(arr)];
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function maskId(value) {
    const d = digitsOnly(value);
    if (!d) return '';
    if (d.length <= 4) return d;
    return `${d.slice(0, 2)}${'•'.repeat(Math.max(2, d.length - 6))}${d.slice(-4)}`;
  }

  function visible(el) {
    if (!el) return false;
    try {
      const s = (el.ownerDocument.defaultView || window).getComputedStyle(el);
      return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0' && el.getClientRects().length > 0;
    } catch (_) {
      return false;
    }
  }

  function directCells(row) {
    if (!row) return [];
    return Array.from(row.children).filter(el => el.tagName === 'TD' || el.tagName === 'TH');
  }

  function optionIsPlaceholder(text, value, kind = '') {
    const t = clean(text);
    if (kind === 'exam' && /الكل/.test(t)) return false;
    return value === '-99' || /^--/.test(t) || /لا يوجد/.test(t) || (!t && !value);
  }

  function setStatus(message, type = 'info') {
    runtime.status = message;
    runtime.statusType = type;
    const el = document.querySelector(`#${APP_ID} [data-role="status"]`);
    if (el) {
      el.className = `m85-status ${type}`;
      el.textContent = message;
    }
  }

  // ---------- Persistent data ----------

  function defaultSession() {
    return {
      version: VERSION,
      files: [],
      identityMappings: {},
      groupMappings: {},
      gradeMappings: {},
      settings: {
        singleGroupId: '',
        useAllExam: true,
        analysisScale: 'auto',
        reportEducationAdministration: '',
        reportSchoolName: '',
        reportTeacherName: '',
        autoFinalSave: true
      },
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
  }

  function defaultRun() {
    return {
      version: VERSION,
      active: false,
      paused: false,
      completed: false,
      mode: '',
      scope: 'all',
      startedAt: '',
      finishedAt: '',
      academicYearValue: '',
      academicYearText: '',
      semesterValue: '',
      semesterText: '',
      courseValue: '',
      courseText: '',
      periodValue: '',
      periodText: '',
      examValue: '',
      examText: '',
      tasks: [],
      taskIndex: 0,
      stage: 'idle',
      waitKey: '',
      waitAttempts: 0,
      pendingResultIndex: -1,
      pageNumber: 1,
      taskReportIndex: -1,
      taskUsedCandidateIds: [],
      taskPagesProcessed: 0,
      taskPagesNeedingSave: 0,
      taskPagesSaved: 0,
      taskSaveWarnings: [],
      lastMessage: 'جاهز'
    };
  }

  function defaultReport() {
    return {
      version: VERSION,
      startedAt: '',
      finishedAt: '',
      mode: '',
      taskResults: []
    };
  }

  function loadSession() {
    // الملف نفسه لا يمكن أن يبقى مختاراً داخل input[type=file] بعد PostBack لأسباب أمنية في المتصفح،
    // لذلك نحفظ البيانات التي تم تحليلها، وليس كائن File، ونقرأها من التخزين المحلي أو الاحتياطي الخاص بالتبويب.
    const read = (storage, key) => { try { return safeJsonParse(storage.getItem(key) || 'null', null); } catch (_) { return null; } };
    const stored = read(localStorage, SESSION_KEY), backup = read(sessionStorage, SESSION_BACKUP_KEY);
    let s = [stored, backup].filter(x => x && typeof x === 'object').sort((a,b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
    if (!s) return defaultSession();
    const compatible = [
      VERSION, '3.0.0-beta1', '3.0.0-beta2', '3.0.0-beta3', '3.0.0-beta4',
      '3.0.0-beta5', '3.0.0-beta6', '3.0.0-beta7-diag', '3.0.0-beta8-simple', '3.0.0-beta9-analysis',
      '3.0.0-beta10', '3.0.0-beta11', '3.0.0-beta12', '3.0.0-beta13', '3.0.0-beta14', '3.0.0-beta15', '3.0.0-beta16', '3.0.0-beta17', '3.0.0-beta18', '3.0.0-beta19', '3.0.0-beta20', '3.0.0-beta21', '3.0.0-beta22', '3.0.0-beta23', '3.0.0-beta24', '3.0.0-beta25', '3.0.0-beta26', '3.0.0-beta27'
    ];
    if (compatible.includes(s.version)) {
      const base = defaultSession();
      return {
        ...base,
        ...s,
        version: VERSION,
        files: Array.isArray(s.files) ? s.files : [],
        identityMappings: s.identityMappings || {},
        groupMappings: s.groupMappings || {},
        gradeMappings: s.gradeMappings || {},
        settings: { ...base.settings, ...(s.settings || {}) }
      };
    }
    return defaultSession();
  }

  function saveSession(session, quiet = false) {
    session.updatedAt = nowIso();
    session.version = VERSION;
    const raw = JSON.stringify(session);
    let localOk = false;
    let tabOk = false;

    try {
      sessionStorage.setItem(SESSION_BACKUP_KEY, raw);
      tabOk = true;
    } catch (err) {
      console.warn('[M85 Noor] sessionStorage backup failed', err);
    }

    try {
      localStorage.setItem(SESSION_KEY, raw);
      localOk = true;
    } catch (err) {
      // تقارير التشخيص القديمة قد تستهلك مساحة كبيرة. نحذفها فقط ثم نعيد محاولة حفظ الاستيراد.
      try {
        localStorage.removeItem(DIAG_KEY);
        localStorage.setItem(SESSION_KEY, raw);
        localOk = true;
      } catch (err2) {
        console.error('[M85 Noor] saveSession', err2);
      }
    }

    if (!quiet) {
      if (localOk || tabOk) {
        const where = localOk && tabOk ? 'محلياً + نسخة احتياطية للتبويب' : localOk ? 'محلياً' : 'في نسخة التبويب الاحتياطية';
        setStatus(`تم حفظ بيانات الاستيراد ${where} — ${(raw.length / 1024).toFixed(0)} KB`, 'good');
      } else {
        setStatus('تعذر حفظ بيانات الاستيراد. لا تنتقل إلى صفحة أخرى قبل إعادة رفع الملف أو تفريغ مساحة التخزين.', 'bad');
      }
    }
    return localOk || tabOk;
  }

  function loadRun() {
    const r = safeJsonParse(localStorage.getItem(RUN_KEY) || 'null', null);
    return r && r.version === VERSION ? r : defaultRun();
  }

  function saveRun(run) {
    try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch (_) {}
    renderRunBar();
  }

  function loadReport() {
    const r = safeJsonParse(localStorage.getItem(REPORT_KEY) || 'null', null);
    return r && r.version === VERSION ? r : defaultReport();
  }

  function saveReport(report) {
    try { localStorage.setItem(REPORT_KEY, JSON.stringify(report)); } catch (_) {}
  }

  function loadUi() {
    const raw = safeJsonParse(localStorage.getItem(UI_KEY) || '{}', {});
    const legacyMap = {
      guide:'setup', assigned:'setup', import:'setup', groups:'setup', columns:'setup',
      fill:'entry', analysis:'entry', report:'report'
    };
    let tab = raw.tab || 'setup';
    tab = legacyMap[tab] || tab;
    const allowed = new Set(['setup','entry','batch','report','help','preflight']);
    if (!allowed.has(tab)) tab = 'setup';
    return {
      collapsed: false,
      tab,
      studentQuery: '',
      studentGradeFilter: '',
      studentSort:'native', studentMin:'', studentMax:'',
      reportKey:'',reportSort:'name',reportMin:'',reportMax:'',
      reportQuery: '',
      reportGradeFilter: '',
      ...raw,
      tab
    };
  }

  function saveUi(ui) {
    try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (_) {}
  }

  function defaultAnalysisStore() {
    return { version: 1, groups: {}, updatedAt: nowIso() };
  }

  function loadAnalysisStore() {
    const a = safeJsonParse(localStorage.getItem(ANALYSIS_KEY) || 'null', null);
    if (!a || typeof a !== 'object') return defaultAnalysisStore();
    return { ...defaultAnalysisStore(), ...a, groups: a.groups || {} };
  }

  function saveAnalysisStore(store) {
    store.updatedAt = nowIso();
    try { localStorage.setItem(ANALYSIS_KEY, JSON.stringify(store)); return true; }
    catch (_) { return false; }
  }


  // ---------- Integrated diagnostics ----------

  function defaultDiagnostics() {
    return {
      version: VERSION,
      active: false,
      sessionId: '',
      startedAt: '',
      stoppedAt: '',
      events: [],
      lastStructureKey: '',
      note: 'لا يتم تخزين أسماء الطلاب أو أرقام هوياتهم أو قيم الدرجات أو محتويات ViewState/EventValidation.'
    };
  }

  function loadDiagnostics() {
    const d = safeJsonParse(localStorage.getItem(DIAG_KEY) || 'null', null);
    if (!d) return defaultDiagnostics();
    return {
      ...defaultDiagnostics(),
      ...d,
      version: VERSION,
      events: Array.isArray(d.events) ? d.events : []
    };
  }

  function saveDiagnostics(d) {
    try {
      if (d.events.length > 700) d.events = d.events.slice(-700);
      localStorage.setItem(DIAG_KEY, JSON.stringify(d));
    } catch (err) {
      // لو امتلأ التخزين نحتفظ بآخر الأحداث فقط.
      try {
        d.events = d.events.slice(-180);
        localStorage.setItem(DIAG_KEY, JSON.stringify(d));
      } catch (_) {}
    }
  }

  function diagVisibleMessageTexts() {
    const selectors = [
      '[id*="lblValidation"]', '[id*="lblMSG"]', '[id*="lblMessage"]',
      '.validation-summary-errors', '[class*="validation-summary" i]',
      '[class*="alert" i]', '[class*="error" i]'
    ];
    const out = [];
    selectors.forEach(sel => {
      try {
        document.querySelectorAll(sel).forEach(el => {
          if (!visible(el) || el.closest(`#${APP_ID}`)) return;
          const t = clean(el.innerText || el.textContent || '');
          if (!t || t.length > 260) return;
          // لا نأخذ صفوف الجدول أو أي نص يحتمل أن يكون اسم طالب.
          if (el.closest('#ctl00_PlaceHolderMain_gvDynamicStudentsMark')) return;
          out.push(t);
        });
      } catch (_) {}
    });
    return unique(out).slice(0, 8);
  }

  function diagStructureSnapshot() {
    const grid = document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
    const saveBtn = document.getElementById('ctl00_PlaceHolderMain_btnSave');
    const searchBtn = document.getElementById('ctl00_PlaceHolderMain_btnSearch');
    const form = document.getElementById('aspnetForm') || document.forms[0] || null;
    const gradeInputs = grid ? [...grid.querySelectorAll('input[id*="tbMark"],textarea[id*="tbMark"]')] : [];
    const visibleGradeInputs = gradeInputs.filter(visible);
    const absenceSelects = grid ? [...grid.querySelectorAll('select[id*="ddlAbsenceType"]')] : [];
    const rows = grid ? Array.from(grid.rows || []) : [];
    const header = rows.find(row => directCells(row).some(c => /رقم الهوية|السجل/i.test(clean(c.innerText || c.textContent || ''))));
    const headerTexts = header ? directCells(header).map(c => clean(c.innerText || c.textContent || '')).filter(Boolean).slice(0, 12) : [];
    const sampleControlIds = grid ? [...grid.querySelectorAll('input,select,textarea')]
      .filter(el => !/^hidden$/i.test(el.type || '') || /hdnHeader|hdnDynamic/.test(el.id || ''))
      .map(el => el.id || el.name || '')
      .filter(Boolean)
      .slice(0, 24) : [];
    const run = loadRun();
    let ctx = {};
    try {
      const c = currentNoorContext();
      ctx = {
        academicYear: c.academicYear?.text || '', semester: c.semester?.text || '',
        class: c.class?.text || '', section: c.section?.text || c.section?.value || '',
        course: c.course?.text || '', period: c.period?.text || '', exam: c.exam?.text || ''
      };
    } catch (_) {}
    const eventTarget = document.getElementById('__EVENTTARGET');
    return {
      page: {
        readyState: document.readyState,
        path: location.pathname,
        visibility: document.visibilityState,
        activeElement: document.activeElement ? (document.activeElement.id || document.activeElement.name || document.activeElement.tagName) : ''
      },
      run: {
        active: !!run.active, paused: !!run.paused, stage: run.stage || '',
        taskIndex: Number(run.taskIndex || 0), taskCount: Array.isArray(run.tasks) ? run.tasks.length : 0,
        pageNumber: Number(run.pageNumber || 1), waitKey: run.waitKey || '', waitAttempts: Number(run.waitAttempts || 0),
        lastMessage: run.lastMessage || ''
      },
      context: ctx,
      grid: {
        exists: !!grid,
        visible: !!(grid && visible(grid)),
        rowCount: rows.length,
        gradeInputCount: gradeInputs.length,
        visibleGradeInputCount: visibleGradeInputs.length,
        absenceSelectCount: absenceSelects.length,
        pagerPages: (() => { try { return pagerPages(); } catch (_) { return []; } })(),
        headerTexts,
        sampleControlIds,
        structureHash: grid ? hashString(grid.innerHTML.replace(/value=["'][^"']*["']/gi, 'value=""')) : ''
      },
      controls: {
        search: { exists: !!searchBtn, visible: !!(searchBtn && visible(searchBtn)), disabled: !!searchBtn?.disabled },
        save: { exists: !!saveBtn, visible: !!(saveBtn && visible(saveBtn)), disabled: !!saveBtn?.disabled }
      },
      form: {
        exists: !!form,
        method: form?.method || '',
        actionPath: (() => { try { return form ? new URL(form.action, location.href).pathname : ''; } catch (_) { return ''; } })(),
        eventTarget: eventTarget?.value || ''
      },
      messages: diagVisibleMessageTexts()
    };
  }

  function diagRecord(type, extra = {}) {
    const d = loadDiagnostics();
    if (!d.active && type !== 'diagnostics-started' && type !== 'diagnostics-stopped') return;
    const snapshot = diagStructureSnapshot();
    d.events.push({ at: nowIso(), type, ...extra, snapshot });
    saveDiagnostics(d);
    renderDiagnosticLiveBadge();
  }

  function startDiagnostics(reason = 'manual') {
    const d = defaultDiagnostics();
    d.active = true;
    d.sessionId = `diag_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
    d.startedAt = nowIso();
    saveDiagnostics(d);
    diagRecord('diagnostics-started', { reason });
    installDiagnosticsHooks();
    setStatus('بدأ الفاحص التشخيصي. الآن نفّذ «تعبئة + حفظ» أو «إدخال الكل» حتى تظهر المشكلة، ثم نزّل تقرير التشخيص.', 'info');
    renderAll();
  }

  function stopDiagnostics() {
    const d = loadDiagnostics();
    if (!d.active) return;
    diagRecord('diagnostics-stopped');
    const latest = loadDiagnostics();
    latest.active = false;
    latest.stoppedAt = nowIso();
    saveDiagnostics(latest);
    renderAll();
  }

  function clearDiagnostics() {
    localStorage.removeItem(DIAG_KEY);
    setStatus('تم مسح سجل التشخيص.', 'good');
    renderAll();
  }

  function diagnosticsExportPayload() {
    const d = loadDiagnostics();
    return {
      tool: 'M85 Noor Grades Assistant Diagnostics',
      version: VERSION,
      exportedAt: nowIso(),
      privacy: {
        studentNamesStored: false,
        studentIdsStored: false,
        gradeValuesStored: false,
        viewStateStored: false,
        eventValidationStored: false,
        queryStringStored: false
      },
      diagnostics: d
    };
  }

  function downloadDiagnostics() {
    const payload = diagnosticsExportPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `M85-Noor-Grades-Diagnostics-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  async function copyDiagnostics() {
    const raw = JSON.stringify(diagnosticsExportPayload(), null, 2);
    try {
      await navigator.clipboard.writeText(raw);
      setStatus('تم نسخ تقرير التشخيص.', 'good');
    } catch (_) {
      setStatus('تعذر النسخ التلقائي؛ استخدم تنزيل تقرير التشخيص.', 'warn');
    }
  }

  function renderDiagnosticLiveBadge() {
    const el = document.querySelector(`#${APP_ID} [data-role="diag-live"]`);
    if (!el) return;
    const d = loadDiagnostics();
    el.textContent = d.active ? `التشخيص نشط — ${d.events.length} حدث` : `التشخيص متوقف — ${d.events.length} حدث`;
  }

  let diagHooksInstalled = false;
  let diagMutationTimer = null;
  let diagLastStructureKey = '';

  function installDiagnosticsHooks() {
    if (diagHooksInstalled) return;
    diagHooksInstalled = true;

    document.addEventListener('click', event => {
      const d = loadDiagnostics();
      if (!d.active) return;
      const el = event.target?.closest?.('button,input,a');
      if (!el || el.closest?.(`#${APP_ID}`)) return;
      const idName = `${el.id || ''} ${el.name || ''}`;
      const code = `${el.getAttribute?.('onclick') || ''} ${el.getAttribute?.('href') || ''}`;
      let role = '';
      if (/btnSearch/i.test(idName)) role = 'noor-search-click';
      else if (/btnSave/i.test(idName)) role = 'noor-save-click';
      else if (/PageIndexChanging|gvDynamicStudentsMark.*lbtn|lbtn\d+/i.test(`${idName} ${code}`)) role = 'noor-pager-click';
      if (role) diagRecord(role, { control: el.id || el.name || '', defaultPrevented: !!event.defaultPrevented });
    }, true);

    const form = document.getElementById('aspnetForm') || document.forms[0];
    if (form) {
      form.addEventListener('submit', event => {
        const d = loadDiagnostics();
        if (!d.active) return;
        const submitter = event.submitter;
        diagRecord('form-submit', {
          submitter: submitter ? (submitter.id || submitter.name || submitter.value || submitter.tagName) : '',
          defaultPrevented: !!event.defaultPrevented
        });
      }, true);
    }

    window.addEventListener('beforeunload', () => {
      if (loadDiagnostics().active) diagRecord('beforeunload');
    }, true);
    window.addEventListener('pageshow', event => {
      if (loadDiagnostics().active) diagRecord('pageshow', { persisted: !!event.persisted });
    }, true);
    window.addEventListener('error', event => {
      if (loadDiagnostics().active) diagRecord('window-error', { message:String(event.message || ''), filename:String(event.filename || '').split('/').pop(), line:event.lineno || 0, column:event.colno || 0 });
    }, true);
    window.addEventListener('unhandledrejection', event => {
      if (loadDiagnostics().active) diagRecord('unhandled-rejection', { message:String(event.reason?.message || event.reason || '').slice(0,300) });
    });

    const observer = new MutationObserver(() => {
      if (!loadDiagnostics().active) return;
      clearTimeout(diagMutationTimer);
      diagMutationTimer = setTimeout(() => {
        const s = diagStructureSnapshot();
        const key = [s.grid.exists, s.grid.visible, s.grid.rowCount, s.grid.gradeInputCount, s.grid.visibleGradeInputCount, s.grid.pagerPages.join(','), s.controls.search.exists, s.controls.save.exists, s.run.stage, s.run.pageNumber].join('|');
        if (key !== diagLastStructureKey) {
          diagLastStructureKey = key;
          diagRecord('dom-structure-changed', { structureKey:key });
        }
      }, 180);
    });
    observer.observe(document.documentElement, { subtree:true, childList:true, attributes:true, attributeFilter:['style','class','disabled'] });
  }

  function defaultCatalog() {
    return {
      version: VERSION,
      academicYearValue: '',
      academicYearText: '',
      semesterValue: '',
      semesterText: '',
      items: [],
      completed: false,
      updatedAt: ''
    };
  }

  function loadCatalog() {
    const c = safeJsonParse(localStorage.getItem(CATALOG_KEY) || 'null', null);
    if (!c) return defaultCatalog();
    return { ...defaultCatalog(), ...c, version: VERSION, items: Array.isArray(c.items) ? c.items : [] };
  }

  function saveCatalog(catalog) {
    catalog.version = VERSION;
    catalog.updatedAt = nowIso();
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(catalog)); } catch (_) {}
  }

  function defaultDiscovery() {
    return {
      version: VERSION,
      active: false,
      completed: false,
      startedAt: '',
      academicYearValue: '',
      academicYearText: '',
      semesterValue: '',
      semesterText: '',
      classOptions: [],
      classIndex: 0,
      waitKey: '',
      waitAttempts: 0,
      originalClassValue: '',
      originalClassText: '',
      originalSectionValue: '',
      originalSectionText: '',
      stage: 'idle',
      lastMessage: ''
    };
  }

  function loadDiscovery() {
    const d = safeJsonParse(localStorage.getItem(DISCOVERY_KEY) || 'null', null);
    return d && d.version === VERSION ? d : defaultDiscovery();
  }

  function saveDiscovery(d) {
    try { localStorage.setItem(DISCOVERY_KEY, JSON.stringify(d)); } catch (_) {}
  }

  // ---------- Spreadsheet import ----------

  function makeUniqueHeaders(rawHeaders) {
    const used = new Map();
    return rawHeaders.map((h, i) => {
      let base = clean(h) || `عمود ${i + 1}`;
      const count = (used.get(base) || 0) + 1;
      used.set(base, count);
      return count === 1 ? base : `${base} (${count})`;
    });
  }

  function headerRowIndex(matrix) {
    const limit = Math.min(15, matrix.length);
    let best = { index: 0, score: -1 };
    for (let i = 0; i < limit; i++) {
      const row = matrix[i] || [];
      const cells = row.map(clean).filter(Boolean);
      if (cells.length < 2) continue;
      const textCells = cells.filter(v => /[A-Za-z\u0600-\u06FF]/.test(v)).length;
      const identityHints = cells.filter(v => /سجل|هوية|طالب|اسم|صف|فصل|شعبة|درجة|تقييم|اختبار|مهام|تقويم/i.test(v)).length;
      const score = cells.length + textCells * 2 + identityHints * 5;
      if (score > best.score) best = { index: i, score };
    }
    return best.index;
  }

  function autoIdentity(headers) {
    const normalized = headers.map(h => normalizeHeader(h));
    const pick = patterns => {
      let idx = normalized.findIndex(h => patterns.some(p => p.test(h)));
      return idx >= 0 ? headers[idx] : '';
    };

    return {
      idCol: pick([/السجل المدني/, /رقم الهوية/, /الهوية/, /رقم الطالب/, /السجل/]),
      nameCol: pick([/اسم الطالب/, /^الطالب$/, /^الاسم$/, /اسم/]),
      classCol: pick([/^الصف$/, /الصف الدراسي/, /المرحلة الصفية/]),
      sectionCol: pick([/^الفصل$/, /^الشعبة$/, /الفصل الدراسي للطالب/, /رقم الفصل/, /رقم الشعبة/])
    };
  }

  function sheetHeaderSignature(headers) {
    return hashString(headers.map(h => normalizeHeader(h)).join('||'));
  }

  async function parseInputFile(file) {
    if (typeof XLSX === 'undefined') throw new Error('مكتبة قراءة Excel لم تُحمّل. أعد تحميل الصفحة وحاول مرة أخرى.');
    const ab = await file.arrayBuffer();
    const book = XLSX.read(ab, { type: 'array', cellDates: false });
    const fileId = `f_${hashString(`${file.name}|${file.size}|${file.lastModified}`)}`;
    const parsed = {
      id: fileId,
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
      addedAt: nowIso(),
      sheets: []
    };

    for (const sheetName of book.SheetNames) {
      const ws = book.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      if (!matrix.length) continue;
      const smartRow=matrix.findIndex(row=>row.includes(SMART_MARK));
      const hIndex = smartRow>=0?smartRow:headerRowIndex(matrix);
      const maxCols = Math.max(...matrix.slice(0, Math.min(matrix.length, hIndex + 50)).map(r => (r || []).length), 0);
      const rawHeaders = Array.from({ length: maxCols }, (_, i) => matrix[hIndex]?.[i] ?? '');
      const headers = makeUniqueHeaders(rawHeaders);
      const rows = [];

      for (let ri = hIndex + 1; ri < matrix.length; ri++) {
        const row = matrix[ri] || [];
        if (!row.some(v => clean(v) !== '')) continue;
        const values = {};
        headers.forEach((h, ci) => { values[h] = row[ci] ?? ''; });
        rows.push({ rowNumber: ri + 1, values });
      }

      const smartScope=smartValidateSheet(headers,rows);
      if(/^M85-Noor-Smart-/i.test(file.name)&&!smartScope)throw new Error('فقد القالب الذكي عمود السياق.');
      const headerSig = sheetHeaderSignature(headers);
      parsed.sheets.push({
        ...(smartScope?{smartScope}:{}),
        id: `${fileId}::${hashString(sheetName)}`,
        fileId,
        fileName: file.name,
        name: sheetName,
        headerRowNumber: hIndex + 1,
        headers,
        headerSig,
        rows
      });
    }
    return parsed;
  }

  function importNameKey(name){return String(name??'').normalize('NFC').trim().toLowerCase();}
  function mergeImportedFile(session,parsed,approve){
    const same=session.files.filter(f=>f.id===parsed.id||importNameKey(f.name)===importNameKey(parsed.name));
    if(!same.length){session.files.push(parsed);return 'added';}
    if(same.length===1&&same[0].id===parsed.id){session.files[session.files.indexOf(same[0])]=parsed;return 'updated';}
    if(!approve(same))return 'cancelled';
    const victims=new Set(same.map(f=>f.id));
    session.files=session.files.filter(f=>!victims.has(f.id));session.files.push(parsed);
    return 'updated';
  }
  function repeatedImportNames(files){
    const counts=new Map();
    for(const f of files){const k=importNameKey(f.name);counts.set(k,(counts.get(k)||0)+1);}
    return new Set([...counts].filter(([,n])=>n>1).map(([k])=>k));
  }
  function importDate(v){
    const d=new Date(v);return v&&Number.isFinite(d.getTime())?d.toLocaleString('ar-SA-u-nu-latn',{calendar:'gregory'}):'—';
  }
  async function importFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const session = loadSession();
    let added = 0;
    let skipped = 0;
    const rejected=[];

    setStatus(`جاري تحليل ${files.length} ملف/ملفات...`, 'info');

    for (const file of files) {
      try {
        const parsed = await parseInputFile(file);
        const outcome=mergeImportedFile(session,parsed,same=>confirm('يوجد '+same.length+' ملف محفوظ بنفس الاسم: '+parsed.name+'\nهل تستبدل النسخ المستوردة السابقة بهذا الملف الجديد؟ لن يتغير ملفك على الجهاز أو درجات نور. اختر إلغاء للاحتفاظ بالنسخ السابقة وعدم إضافة الملف.'));
        if(outcome==='cancelled'){rejected.push(parsed.name+' — تم إلغاء الاستبدال');continue;}
        if(outcome==='added')added++;else skipped++;
        parsed.sheets.forEach(sheet => {
          if (sheet.smartScope||!session.identityMappings[sheet.headerSig]) {
            session.identityMappings[sheet.headerSig] = autoIdentity(sheet.headers);
          }
        });
      } catch (err) {
        rejected.push(file.name+': '+(err.message||err));
        console.error('[M85 Noor] import', file.name, err);
        setStatus(`تعذر قراءة ${file.name}: ${err.message || err}`, 'bad');
      }
    }

    autoSuggestAllGroupMappings(session);
    if (!saveSession(session, true)) { setStatus('تعذر حفظ بيانات الاستيراد؛ لا تبدأ الرصد.', 'bad'); return; }
    setStatus(rejected.length?'لم تُقبل بعض الملفات: '+rejected.join('؛ ')+' — الملفات السابقة لم تُحذف.':`تم تحليل الملفات وحفظ بياناتها للتنقل بين صفحات نور. جديد: ${added} | محدث/مكرر: ${skipped} | أوراق: ${allSheets(session).length}`, rejected.length?'warn':'good');
    renderAll();
  }

  function allSheets(session = loadSession()) {
    return (session.files || []).flatMap(f => f.sheets || []);
  }

  function sheetById(session, id) {
    return allSheets(session).find(s => s.id === id) || null;
  }

  function uniqueSchemas(session = loadSession()) {
    const map = new Map();
    allSheets(session).forEach(sheet => {
      if (!map.has(sheet.headerSig)) map.set(sheet.headerSig, { headerSig: sheet.headerSig, headers: sheet.headers, sheets: [] });
      map.get(sheet.headerSig).sheets.push(sheet);
    });
    return [...map.values()];
  }

  // ---------- Source grouping + class/section mapping ----------

  function noorClassOptions() {
    const el = document.getElementById('ctl00_PlaceHolderMain_ddlClass');
    if (!el) return [];
    return [...el.options]
      .map((o, index) => ({ index, value: String(o.value ?? ''), text: clean(o.textContent), disabled: !!o.disabled }))
      .filter(o => !optionIsPlaceholder(o.text, o.value, 'class'));
  }

  function inferClassTarget(hint, options = noorClassOptions()) {
    const n = normalizeName(hint);
    const exact = options.find(o => n.includes(normalizeName(o.text)));
    if (exact) return exact;
    const ordinalPatterns = [
      { re:/الأول|اول|1/, words:['الأول'] },
      { re:/الثاني|ثاني|2/, words:['الثاني'] },
      { re:/الثالث|ثالث|3/, words:['الثالث'] },
      { re:/الرابع|رابع|4/, words:['الرابع'] },
      { re:/الخامس|خامس|5/, words:['الخامس'] },
      { re:/السادس|سادس|6/, words:['السادس'] }
    ];
    const p = ordinalPatterns.find(x => x.re.test(n));
    if (!p) return null;
    return options.find(o => p.words.some(w => normalizeName(o.text).includes(normalizeName(w)))) || null;
  }

  function inferSectionTarget(hint, fromRawColumn = false) {
    const s = clean(toLatinDigits(hint));
    if (!s) return '';
    const direct = s.match(/^\s*(\d{1,2})\s*$/);
    if (direct) return direct[1];
    const explicit = s.match(/(?:فصل|الشعبة|شعبة|section)\s*[:\-]?\s*(\d{1,2})/i);
    if (explicit) return explicit[1];
    const letterMap = { 'أ':'1', 'ا':'1', 'A':'1', 'a':'1', 'ب':'2', 'B':'2', 'b':'2', 'ج':'3', 'C':'3', 'c':'3', 'د':'4', 'D':'4', 'd':'4', 'هـ':'5', 'ه':'5', 'E':'5', 'e':'5' };
    if (letterMap[s]) return letterMap[s];
    if (!fromRawColumn) {
      const last = s.split(/\s+/).pop();
      if (letterMap[last]) return letterMap[last];
      const suffixNum = s.match(/[-_\s](\d{1,2})\s*$/);
      if (suffixNum) return suffixNum[1];
    }
    return '';
  }

  function deriveSourceGroups(session = loadSession()) {
    const groups = [];
    allSheets(session).forEach(sheet => {
      const identity = session.identityMappings[sheet.headerSig] || autoIdentity(sheet.headers);
      const classCol = identity.classCol;
      const sectionCol = identity.sectionCol;

      if (classCol && sectionCol && sheet.headers.includes(classCol) && sheet.headers.includes(sectionCol)) {
        const buckets = new Map();
        sheet.rows.forEach(row => {
          const rawClass = clean(row.values[classCol]);
          const rawSection = clean(row.values[sectionCol]);
          if (!rawClass && !rawSection) return;
          const key = `${rawClass}|||${rawSection}`;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(row);
        });

        for (const [bucketKey, rows] of buckets) {
          const [rawClass, rawSection] = bucketKey.split('|||');
          const id = `g_${hashString(`${sheet.id}|${rawClass}|${rawSection}`)}`;
          groups.push({
            id,
            sheetId: sheet.id,
            smartScope:sheet.smartScope,
            headerSig: sheet.headerSig,
            fileName: sheet.fileName,
            sheetName: sheet.name,
            label: `${sheet.name} — ${rawClass || 'بدون صف'} / ${rawSection || 'بدون فصل'}`,
            rawClass,
            rawSection,
            rows
          });
        }
      } else {
        const id = `g_${hashString(`${sheet.id}|ALL`)}`;
        groups.push({
          id,
          sheetId: sheet.id,
          headerSig: sheet.headerSig,
          fileName: sheet.fileName,
          sheetName: sheet.name,
          label: sheet.name,
          rawClass: '',
          rawSection: '',
          rows: sheet.rows
        });
      }
    });
    return groups;
  }

  function autoSuggestedGroupMapping(group) {
    if(group.smartScope){const p=group.smartScope.path;return {enabled:true,targetClassValue:p[0].value,targetClassText:p[0].text,targetSectionText:p[2].text,autoSuggested:true};}
    const classHint = group.rawClass || group.sheetName || group.label;
    const sectionHint = group.rawSection || group.sheetName || group.label;
    const classTarget = inferClassTarget(classHint);
    const sectionTarget = inferSectionTarget(sectionHint, !!group.rawSection);
    return {
      enabled: true,
      targetClassValue: classTarget?.value || '',
      targetClassText: classTarget?.text || '',
      targetSectionText: sectionTarget,
      autoSuggested: true
    };
  }

  function autoSuggestAllGroupMappings(session) {
    const groups = deriveSourceGroups(session);
    const validIds = new Set(groups.map(g => g.id));
    Object.keys(session.groupMappings || {}).forEach(k => {
      if (!validIds.has(k)) delete session.groupMappings[k];
    });
    groups.forEach(group => {
      const current = session.groupMappings[group.id];
      if (!current) {
        session.groupMappings[group.id] = autoSuggestedGroupMapping(group);
      } else if (current.autoSuggested && (!current.targetClassValue || !clean(current.targetSectionText))) {
        session.groupMappings[group.id] = { ...current, ...autoSuggestedGroupMapping(group), enabled: current.enabled !== false };
      }
    });
  }

  function normalizeSection(value) {
    const d = toLatinDigits(value).match(/\d+/);
    return d ? String(Number(d[0])) : normalizeName(value);
  }

  function groupsForTarget(session, classValue, sectionText) {
    const groups = deriveSourceGroups(session);
    const targetSec = normalizeSection(sectionText);
    return groups.filter(g => {
      const m = session.groupMappings[g.id];
      if (!m || m.enabled === false) return false;
      return String(m.targetClassValue) === String(classValue) && normalizeSection(m.targetSectionText) === targetSec;
    });
  }

  function buildAllTasks(session = loadSession()) {
    const groups = deriveSourceGroups(session);
    const catalog = loadCatalog();
    const catalogClasses = unique(catalog.items.map(i => String(i.classValue)));
    const classOrder = new Map((catalogClasses.length ? catalogClasses : noorClassOptions().map(o => String(o.value))).map((v, i) => [String(v), i]));
    const catalogTargets = new Set(catalog.items.map(i => `${String(i.classValue)}::${normalizeSection(i.sectionText)}`));
    const map = new Map();

    groups.forEach(group => {
      const m = session.groupMappings[group.id];
      if (!m || m.enabled === false || !m.targetClassValue || !clean(m.targetSectionText)) return;
      const key = `${m.targetClassValue}::${normalizeSection(m.targetSectionText)}`;
      if (catalog.completed && catalog.items.length && !catalogTargets.has(key)) return;
      if (!map.has(key)) {
        const catalogItem = catalog.items.find(i => String(i.classValue) === String(m.targetClassValue));
        map.set(key, {
          id: `t_${hashString(key)}`,
          classValue: String(m.targetClassValue),
          classText: m.targetClassText || catalogItem?.classText || noorClassOptions().find(o => String(o.value) === String(m.targetClassValue))?.text || String(m.targetClassValue),
          sectionText: clean(m.targetSectionText),
          groupIds: []
        });
      }
      map.get(key).groupIds.push(group.id);
    });

    return [...map.values()].sort((a, b) => {
      const ca = classOrder.get(String(a.classValue)) ?? 999;
      const cb = classOrder.get(String(b.classValue)) ?? 999;
      if (ca !== cb) return ca - cb;
      const sa = Number(normalizeSection(a.sectionText));
      const sb = Number(normalizeSection(b.sectionText));
      if (Number.isFinite(sa) && Number.isFinite(sb)) return sa - sb;
      return a.sectionText.localeCompare(b.sectionText, 'ar');
    });
  }

  // ---------- Noor controls ----------

  function radioLabel(input) {
    if (!input) return '';
    if (input.id) {
      try {
        const label = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
        if (label) return clean(label.innerText || label.textContent);
      } catch (_) {}
    }
    const wrapped = input.closest('label');
    if (wrapped) return clean(wrapped.innerText || wrapped.textContent);
    if (input.nextElementSibling) {
      const t = clean(input.nextElementSibling.innerText || input.nextElementSibling.textContent);
      if (t) return t;
    }
    return clean(input.parentElement?.innerText || input.value);
  }

  function radioGroupBySuffix(suffix, kind = '') {
    const inputs = [...document.querySelectorAll(`input[type="radio"][name$="${suffix}"]`)];
    const options = inputs.map((el, index) => ({
      index,
      element: el,
      id: el.id || '',
      name: el.name || '',
      value: String(el.value ?? ''),
      text: radioLabel(el),
      checked: !!el.checked,
      disabled: !!el.disabled
    }));
    const semantic = options.filter(o => !optionIsPlaceholder(o.text, o.value, kind));
    const enabled = semantic.filter(o => !o.disabled);
    let valid = enabled.length ? enabled : semantic.filter(o => o.checked);
    if (!valid.length && semantic.length === 1) valid = semantic;
    return { kind, inputs, options, valid };
  }

  function selectedRadio(group) {
    return group.options.find(o => o.checked) || (group.valid.length === 1 ? group.valid[0] : null);
  }

  function currentNoorContext() {
    const academic = document.getElementById('ctl00_PlaceHolderMain_ddlAcademicYear');
    const semester = document.getElementById('ctl00_PlaceHolderMain_ddlSemesterCode');
    const cls = document.getElementById('ctl00_PlaceHolderMain_ddlClass');
    const specialty = document.getElementById('ctl00_PlaceHolderMain_ddlSpecialty');
    const section = selectedRadio(radioGroupBySuffix('$rblSection', 'section'));
    const course = selectedRadio(radioGroupBySuffix('$rblCourse', 'course'));
    const period = selectedRadio(radioGroupBySuffix('$rblPeriod', 'period'));
    const exam = selectedRadio(radioGroupBySuffix('$rblExam', 'exam'));

    const selectData = el => ({
      value: el ? String(el.value ?? '') : '',
      text: el ? clean(el.options?.[el.selectedIndex]?.textContent || '') : ''
    });

    return {
      academicYear: selectData(academic),
      semester: selectData(semester),
      class: selectData(cls),
      specialty: selectData(specialty),
      section: section ? { value: section.value, text: section.text } : { value:'', text:'' },
      course: course ? { value: course.value, text: course.text } : { value:'', text:'' },
      period: period ? { value: period.value, text: period.text } : { value:'', text:'' },
      exam: exam ? { value: exam.value, text: exam.text } : { value:'', text:'' }
    };
  }

  // ---------- Automatic assigned-classes discovery ----------

  function catalogMatchesCurrent(catalog = loadCatalog()) {
    const ctx = currentNoorContext();
    return !!(
      catalog.completed &&
      ctx.academicYear.value && ctx.semester.value &&
      String(catalog.academicYearValue) === String(ctx.academicYear.value) &&
      String(catalog.semesterValue) === String(ctx.semester.value)
    );
  }

  function scheduleDiscovery(ms = 650) {
    setTimeout(() => discoveryTick(), ms);
  }

  function discoveryWait(d, key, message, max = 7) {
    if (d.waitKey === key) d.waitAttempts += 1;
    else { d.waitKey = key; d.waitAttempts = 1; }
    d.lastMessage = `${message} (${d.waitAttempts}/${max})`;
    saveDiscovery(d);
    setStatus(d.lastMessage, 'info');
    if (d.waitAttempts >= max) return false;
    scheduleDiscovery(650);
    return true;
  }

  function clearDiscoveryWait(d) {
    d.waitKey = '';
    d.waitAttempts = 0;
  }

  function currentSpecialtyInfo() {
    const el = document.getElementById('ctl00_PlaceHolderMain_ddlSpecialty');
    if (!el) return { value:'', text:'' };
    const opt = el.options?.[el.selectedIndex];
    return { value:String(el.value ?? ''), text:clean(opt?.textContent || '') };
  }

  function recordAssignedSections(d, targetClass) {
    const group = radioGroupBySuffix('$rblSection', 'section');
    const options = group.valid.length ? group.valid : group.options.filter(o => !optionIsPlaceholder(o.text, o.value, 'section'));
    if (!options.length) return 0;
    const catalog = loadCatalog();
    const specialty = currentSpecialtyInfo();
    const existing = new Set(catalog.items.map(x => `${x.classValue}::${normalizeSection(x.sectionText)}::${x.specialtyValue || ''}`));
    options.forEach(o => {
      const key = `${targetClass.value}::${normalizeSection(o.text)}::${specialty.value || ''}`;
      if (existing.has(key)) return;
      catalog.items.push({
        classValue: String(targetClass.value),
        classText: clean(targetClass.text),
        specialtyValue: specialty.value,
        specialtyText: specialty.text,
        sectionValue: String(o.value ?? ''),
        sectionText: clean(o.text),
        discoveredAt: nowIso()
      });
      existing.add(key);
    });
    saveCatalog(catalog);
    return options.length;
  }

  function finishDiscovery(d, message = 'اكتمل اكتشاف الفصول المسندة') {
    const catalog = loadCatalog();
    catalog.completed = true;
    saveCatalog(catalog);
    d.active = false;
    d.completed = true;
    d.stage = 'done';
    d.lastMessage = message;
    clearDiscoveryWait(d);
    saveDiscovery(d);
    const ui = loadUi();
    if (!ui.tab || ui.tab === 'import') ui.tab = 'assigned';
    saveUi(ui);
    setStatus(`${message} — ${catalog.items.length} فصل/فصول`, 'good');
    renderAll();
  }

  function startAssignedDiscovery(force = false) {
    const run = loadRun();
    if (run.active) {
      if (force) setStatus('أنه عملية التنقل الحالية في نور ثم أعد اكتشاف الفصول.', 'warn');
      return false;
    }
    const ctx = currentNoorContext();
    if (!ctx.academicYear.value || optionIsPlaceholder(ctx.academicYear.text, ctx.academicYear.value)) return false;
    if (!ctx.semester.value || optionIsPlaceholder(ctx.semester.text, ctx.semester.value)) return false;
    const classes = noorClassOptions();
    if (!classes.length) return false;
    if (!force && catalogMatchesCurrent()) return true;

    const d = defaultDiscovery();
    d.active = true;
    d.startedAt = nowIso();
    d.academicYearValue = ctx.academicYear.value;
    d.academicYearText = ctx.academicYear.text;
    d.semesterValue = ctx.semester.value;
    d.semesterText = ctx.semester.text;
    d.classOptions = classes.map(o => ({ value:String(o.value), text:o.text }));
    d.classIndex = 0;
    d.originalClassValue = ctx.class.value;
    d.originalClassText = ctx.class.text;
    d.originalSectionValue = ctx.section.value;
    d.originalSectionText = ctx.section.text;
    d.stage = 'class';
    d.lastMessage = `بدء اكتشاف الفصول المسندة — ${classes.length} صف/صفوف`;
    saveDiscovery(d);

    const catalog = defaultCatalog();
    catalog.academicYearValue = ctx.academicYear.value;
    catalog.academicYearText = ctx.academicYear.text;
    catalog.semesterValue = ctx.semester.value;
    catalog.semesterText = ctx.semester.text;
    saveCatalog(catalog);

    const ui = loadUi();
    ui.tab = 'assigned';
    saveUi(ui);
    setStatus(d.lastMessage, 'info');
    renderAll();
    scheduleDiscovery(300);
    return true;
  }

  function discoveryTick() {
    if(invActive())return;
    try {
      const d = loadDiscovery();
      if (!d.active || d.completed) return;
      if (loadRun().active) return;

      const year = document.getElementById('ctl00_PlaceHolderMain_ddlAcademicYear');
      const semester = document.getElementById('ctl00_PlaceHolderMain_ddlSemesterCode');
      if (!year || !semester) {
        if (discoveryWait(d, 'root-controls', 'انتظار قوائم السنة والفصل الدراسي')) return;
        finishDiscovery(d, 'تعذر اكتشاف الفصول تلقائياً');
        return;
      }

      if (String(year.value) !== String(d.academicYearValue)) {
        const opt = [...year.options].find(o => String(o.value) === String(d.academicYearValue));
        if (!opt) return finishDiscovery(d, 'تغيرت السنة الدراسية؛ أعد الاكتشاف');
        year.value = opt.value;
        year.dispatchEvent(new Event('change', { bubbles:true }));
        d.lastMessage = `استعادة السنة الدراسية: ${clean(opt.textContent)}`;
        saveDiscovery(d);
        scheduleDiscovery(900);
        return;
      }
      if (String(semester.value) !== String(d.semesterValue)) {
        const opt = [...semester.options].find(o => String(o.value) === String(d.semesterValue));
        if (!opt) return finishDiscovery(d, 'تغير الفصل الدراسي؛ أعد الاكتشاف');
        semester.value = opt.value;
        semester.dispatchEvent(new Event('change', { bubbles:true }));
        d.lastMessage = `استعادة الفصل الدراسي: ${clean(opt.textContent)}`;
        saveDiscovery(d);
        scheduleDiscovery(900);
        return;
      }

      if (d.stage === 'restore') {
        const cls = document.getElementById('ctl00_PlaceHolderMain_ddlClass');
        if (d.originalClassValue && cls && String(cls.value) !== String(d.originalClassValue)) {
          const opt = [...cls.options].find(o => String(o.value) === String(d.originalClassValue));
          if (opt) {
            cls.value = opt.value;
            cls.dispatchEvent(new Event('change', { bubbles:true }));
            scheduleDiscovery(900);
            return;
          }
        }
        if (d.originalSectionText) {
          const group = radioGroupBySuffix('$rblSection', 'section');
          const targetSection = findRadioTarget(group, d.originalSectionValue, d.originalSectionText);
          if (targetSection && !targetSection.checked && !targetSection.disabled) {
            d.originalSectionText = '';
            saveDiscovery(d);
            activateRadioReliable(targetSection.element);
            scheduleDiscovery(800);
            return;
          }
        }
        finishDiscovery(d);
        return;
      }

      const target = d.classOptions[d.classIndex];
      if (!target) {
        if (d.originalClassValue) {
          d.stage = 'restore';
          d.lastMessage = `اكتمل الفحص، جاري إعادة الصف السابق: ${d.originalClassText}`;
          saveDiscovery(d);
          scheduleDiscovery(150);
          return;
        }
        finishDiscovery(d);
        return;
      }

      const cls = document.getElementById('ctl00_PlaceHolderMain_ddlClass');
      if (!cls) {
        if (discoveryWait(d, `class-control:${d.classIndex}`, 'انتظار قائمة الصف')) return;
        d.classIndex += 1; clearDiscoveryWait(d); saveDiscovery(d); scheduleDiscovery(300); return;
      }

      if (String(cls.value) !== String(target.value)) {
        const opt = [...cls.options].find(o => String(o.value) === String(target.value));
        if (!opt) {
          d.classIndex += 1; clearDiscoveryWait(d); saveDiscovery(d); scheduleDiscovery(250); return;
        }
        d.lastMessage = `اكتشاف فصول ${target.text}...`;
        clearDiscoveryWait(d);
        saveDiscovery(d);
        setStatus(d.lastMessage, 'info');
        cls.value = opt.value;
        cls.dispatchEvent(new Event('change', { bubbles:true }));
        scheduleDiscovery(900);
        return;
      }

      const specialty = document.getElementById('ctl00_PlaceHolderMain_ddlSpecialty');
      if (specialty) {
        const validSpecs = [...specialty.options].filter(o => !optionIsPlaceholder(clean(o.textContent), String(o.value ?? ''), 'specialty'));
        const cur = specialty.options[specialty.selectedIndex];
        const curValid = cur && !optionIsPlaceholder(clean(cur.textContent), String(cur.value ?? ''), 'specialty');
        if (!curValid && validSpecs.length === 1 && !specialty.disabled) {
          specialty.value = validSpecs[0].value;
          d.lastMessage = `اختيار القسم تلقائياً: ${clean(validSpecs[0].textContent)}`;
          saveDiscovery(d);
          specialty.dispatchEvent(new Event('change', { bubbles:true }));
          scheduleDiscovery(800);
          return;
        }
      }

      const group = radioGroupBySuffix('$rblSection', 'section');
      if (!group.inputs.length || !group.valid.length) {
        if (discoveryWait(d, `sections:${target.value}`, `انتظار فصول ${target.text}`)) return;
        // عدم وجود فصول في هذا الصف لا يوقف الفحص؛ ننتقل للصف التالي.
        d.classIndex += 1; clearDiscoveryWait(d); saveDiscovery(d); scheduleDiscovery(300); return;
      }

      const count = recordAssignedSections(d, target);
      d.lastMessage = `${target.text}: تم اكتشاف ${count} فصل/فصول`;
      d.classIndex += 1;
      clearDiscoveryWait(d);
      saveDiscovery(d);
      setStatus(d.lastMessage, 'info');
      renderAll();
      scheduleDiscovery(350);
    } catch (err) {
      console.error('[M85 Noor] discoveryTick', err);
      const d = loadDiscovery();
      d.active = false;
      d.lastMessage = `توقف اكتشاف الفصول: ${err.message || err}`;
      saveDiscovery(d);
      setStatus(d.lastMessage, 'warn');
    }
  }

  function discoverySelectionReady() {
    const ctx = currentNoorContext();
    const yearOk = !!ctx.academicYear.value && !optionIsPlaceholder(ctx.academicYear.text, ctx.academicYear.value);
    const semesterOk = !!ctx.semester.value && !optionIsPlaceholder(ctx.semester.text, ctx.semester.value);
    return { ok: yearOk && semesterOk, yearOk, semesterOk, ctx };
  }

  function ensureAutoAssignedDiscovery() {
    if(invActive())return;
    if (['running','paused'].includes(batchRun()?.status)) return;
    // نتابع فقط اكتشافاً بدأه المستخدم بالفعل بعد أي PostBack.
    // لا نبدأ اكتشافاً جديداً تلقائياً لأن المستخدم يجب أن يختار/يؤكد السنة والفصل الدراسي أولاً.
    const d = loadDiscovery();
    if (d.active && !d.completed) {
      if (detectNoorGrid()) { d.active=false; saveDiscovery(d); setStatus('توقف اكتشاف الفصول لأن كشف الدرجات مفتوح.', 'warn'); return; }
      scheduleDiscovery(350);
      return;
    }

    const sel = discoverySelectionReady();
    if (catalogMatchesCurrent()) {
      setStatus('فصول نور مكتشفة وجاهزة لهذه السنة والفصل الدراسي.', 'good');
      return;
    }

    if (!sel.ok) {
      setStatus('قبل اكتشاف الفصول: اختر السنة الدراسية والفصل الدراسي من قوائم نور، ثم اضغط «اعتماد وبدء اكتشاف الفصول».', 'warn');
      return;
    }

    setStatus(`تم تحديد ${sel.ctx.academicYear.text} — ${sel.ctx.semester.text}. اضغط «اعتماد وبدء اكتشاف الفصول».`, 'info');
  }

  function bindNoorSelectionWatcher() {
    ['ctl00_PlaceHolderMain_ddlAcademicYear', 'ctl00_PlaceHolderMain_ddlSemesterCode'].forEach(id => {
      const el = document.getElementById(id);
      if (!el || el.dataset.m85GradesWatch === '1') return;
      el.dataset.m85GradesWatch = '1';
      el.addEventListener('change', () => {
        setTimeout(() => {
          ensureAutoAssignedDiscovery();
          renderAll();
        }, 120);
      });
    });
  }

  function activateRadioReliable(el) {
    if (!el || el.disabled || !el.isConnected) return false;
    if (el.checked) return true;
    try { el.click(); return true; } catch (_) { return false; }
  }

  function gradeInputInCell(cell, headerText = '') {
    if (!cell || isNonGradeNoorHeader(headerText)) return null;
    const inputs = [...cell.querySelectorAll('input[type="text"],input[type="number"],textarea')]
      .filter(el => !/tbHeader/i.test(el.id || '') && !/Header/i.test(el.name || ''));
    // نعتمد نمط خانات الدرجات في نور أولاً، ولا نعتبر أي حقل نصي مثل «ملاحظات» درجة.
    const mark = inputs.find(el => /tbMark/i.test(`${el.id} ${el.name}`));
    if (mark) return mark;
    // احتياط للمخططات المستقبلية: الحقل يجب أن يكون مرتبطاً بدالة تحقق الدرجات نفسها.
    return inputs.find(el => /ShowHideValidationMSG|ValidationMSG/i.test(el.getAttribute('onchange') || '')) || null;
  }

  function absenceSelectInCell(cell) {
    if (!cell) return null;
    return [...cell.querySelectorAll('select')].find(el => /ddlAbsenceType/i.test(`${el.id} ${el.name}`)) || null;
  }

  function cleanGradeHeaderText(text) {
    return clean(toLatinDigits(text))
      .replace(/--\s*الكل\s*--.*$/i, '')
      .replace(/\s+(?:حاضر|غائب|غاش|صفر)(?:\s+.*)?$/i, '')
      .trim();
  }

  function cellTextWithoutM85(cell) {
    if (!cell) return '';
    const clone = cell.cloneNode(true);
    clone.querySelectorAll?.('.m85-analysis-badge,.m85-analysis-inline').forEach(el => el.remove());
    return clean(clone.innerText || clone.textContent || '');
  }

  function inferGradeMax(headerCell, colIndex, dataRows, rawText) {
    const fromHeader = clean(toLatinDigits(rawText || '')).match(/\/\s*(\d+(?:\.\d+)?)/);
    if (fromHeader) return Number(fromHeader[1]);

    const directMax = [...(headerCell?.querySelectorAll?.('input[max]') || [])]
      .map(el => Number(toLatinDigits(el.getAttribute('max') || '')))
      .find(n => Number.isFinite(n) && n > 0);
    if (directMax) return directMax;

    for (const row of dataRows.slice(0, 5)) {
      const cell = directCells(row)[colIndex];
      if (!cell) continue;
      const mark = gradeInputInCell(cell);
      const attrMax = Number(toLatinDigits(mark?.getAttribute?.('max') || ''));
      if (Number.isFinite(attrMax) && attrMax > 0) return attrMax;

      const hidden = [...cell.querySelectorAll('input[type="hidden"]')].find(el => /hdnDynamic/i.test(`${el.id} ${el.name}`));
      if (hidden?.value) {
        const first = Number(toLatinDigits(String(hidden.value).split(',')[0] || ''));
        if (Number.isFinite(first) && first > 0 && first <= 1000) return first;
      }
    }
    return null;
  }

  function detectNoorGrid() {
    const table = document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
    if (!table || !visible(table)) return null;
    const rows = Array.from(table.rows || []);
    if (!rows.length) return null;

    const headerRow = rows.slice(0, 6).find(row => {
      const texts = directCells(row).map(c => clean(c.innerText || c.textContent));
      return texts.some(t => /رقم الهوية|السجل/i.test(t)) && texts.some(t => /الطالب|الاسم/i.test(t));
    }) || rows[0];

    const headerCells = directCells(headerRow);
    let idCol = headerCells.findIndex(c => /رقم الهوية|السجل/i.test(clean(c.innerText || c.textContent)));
    let nameCol = headerCells.findIndex(c => /الطالب|الاسم/i.test(clean(c.innerText || c.textContent)));
    if (idCol < 0) idCol = 0;
    if (nameCol < 0) nameCol = 1;

    const dataRows = rows.filter(row => {
      if (row === headerRow) return false;
      const cells = directCells(row);
      if (!cells[idCol]) return false;
      const d = digitsOnly(cells[idCol].innerText || cells[idCol].textContent);
      return DIGITS_RE.test(d);
    });

    if (!dataRows.length) return null;

    const sample = dataRows.find(r => directCells(r).some(c => gradeInputInCell(c))) || dataRows[0];
    const sampleCells = directCells(sample);
    const gradeColumns = [];

    headerCells.forEach((cell, colIndex) => {
      if (colIndex === idCol || colIndex === nameCol) return;
      const rawText = cleanGradeHeaderText(cell.innerText || cell.textContent || '');
      if (isNonGradeNoorHeader(rawText)) return;
      const hasGradeInput = dataRows.slice(0, Math.min(5, dataRows.length)).some(r => gradeInputInCell(directCells(r)[colIndex], rawText));
      if (!hasGradeInput) return;
      const max = inferGradeMax(cell, colIndex, dataRows, rawText);
      const label = clean(rawText.replace(/\/\s*\d+(?:\.\d+)?/g, '')) || `عمود درجة ${colIndex + 1}`;
      const examHidden = [...cell.querySelectorAll('input[type="hidden"]')].find(el => /hdnHeader/i.test(el.id || ''));
      const examId = (examHidden?.id || '').match(/hdnHeader(\d+)/i)?.[1] || '';
      const key = `c${gradeColumns.length}:${normalizeHeader(label)}:${max ?? ''}`;
      gradeColumns.push({
        key,
        colIndex,
        label,
        rawHeader: rawText,
        max,
        examId
      });
    });

    if (!gradeColumns.length) return null;

    const students = dataRows.map(row => {
      const cells = directCells(row);
      const rawId = digitsOnly(cells[idCol]?.innerText || cells[idCol]?.textContent || '');
      const rawName = cellTextWithoutM85(cells[nameCol]);
      const gradeCells = {};
      gradeColumns.forEach(col => {
        const cell = cells[col.colIndex];
        gradeCells[col.key] = {
          cell,
          input: gradeInputInCell(cell, col.label),
          absence: absenceSelectInCell(cell)
        };
      });
      return {
        row,
        rawId,
        id: normalizeStudentId(rawId),
        name: rawName,
        nameNorm: normalizeName(rawName),
        gradeCells
      };
    }).filter(s => s.id);

    const signature = hashString(gradeColumns.map(c => `${normalizeHeader(c.label)}|${c.max ?? ''}`).join('||'));
    ensureRowStyles();

    return {
      table,
      headerRow,
      idCol,
      nameCol,
      gradeColumns,
      students,
      signature,
      signatureText: gradeColumns.map(c => `${c.label}${c.max != null ? ` / ${c.max}` : ''}`).join(' | ')
    };
  }


  // ---------- Noor grid pagination ----------

  function pagerPageNumber(el) {
    if (!el) return null;
    const label = clean(toLatinDigits(el.innerText || el.textContent || el.value || el.title || ''));
    if (/^\d+$/.test(label)) return Number(label);
    const idName = `${el.id || ''} ${el.name || ''}`;
    const m = idName.match(/lbtn(\d+)\b/i);
    return m ? Number(m[1]) : null;
  }

  function pagerCandidates() {
    const table = document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
    if (!table) return [];
    return [...table.querySelectorAll('a,button,input[type="submit"],input[type="button"]')]
      .filter(el => {
        const code = `${el.getAttribute('onclick') || ''} ${el.getAttribute('href') || ''} ${el.id || ''} ${el.name || ''}`;
        return /PageIndexChanging|gvDynamicStudentsMark.*lbtn\d+|lbtn\d+/i.test(code) && pagerPageNumber(el) != null;
      });
  }

  function pagerButtonForPage(pageNumber) {
    const n = Number(pageNumber);
    if (!Number.isFinite(n) || n < 1) return null;
    return pagerCandidates().find(el => pagerPageNumber(el) === n) || null;
  }

  function pagerPages() {
    return unique(pagerCandidates().map(pagerPageNumber).filter(Number.isFinite)).sort((a,b) => a-b);
  }


  function nextGridPageNumber() {
    const current = currentGridPageNumber();
    const candidates = pagerPages().filter(n => Number(n) > Number(current)).sort((a,b) => a-b);
    return candidates.length ? candidates[0] : null;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity || 1) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function pagerSaveConfirmationReady() {
    const yes = document.getElementById('ctl00_ibtnYes');
    const title = clean(document.getElementById('ctl00_lblConfirmTitleText')?.textContent || '');
    const msg = clean(document.getElementById('ctl00_lblMSG')?.textContent || '');
    const titleOk = /تأكيد\s*عملية\s*الحفظ/.test(title);
    const msgOk = /سيتم\s*حفظ/.test(msg) && /(?:الانتقال|الأنتقال)/.test(msg) && /صفحة/.test(msg);
    return isElementVisible(yes) && titleOk && msgOk ? yes : null;
  }

  function nativeSaveAndGoNextPage(options = {}) {
    const autoContinue = options.autoContinue !== false;
    const grid = detectNoorGrid();
    if (!grid) { setStatus('لا يوجد جدول درجات مفتوح للانتقال منه.', 'warn'); return false; }
    const current = currentGridPageNumber();
    const next = nextGridPageNumber();
    if (!next) { setStatus('هذه آخر صفحة في الفصل الحالي. راجع الدرجات ثم استخدم زر «حفظ» من نور.', 'good'); return false; }
    const pager = pagerButtonForPage(next);
    if (!pager) { setStatus(`تعذر العثور على زر صفحة ${next} الأصلي في نور.`, 'warn'); return false; }

    // نحفظ لقطة التحليل قبل مغادرة الصفحة حتى يبقى تقرير الفصل شاملاً لكل الصفحات.
    const analysis = analyzeCurrentPage({ persist:true, paint:true, quiet:true });
    // ونتأكد من بقاء بيانات الاستيراد بعد PostBack.
    const session = loadSession();
    if (!saveSession(session, true)) { setStatus('تعذر حفظ بيانات الاستيراد؛ لم يبدأ الانتقال.', 'bad'); return false; }

    const flow = {
      fromPage: current,
      toPage: next,
      at: Date.now(),
      contextKey: analysisContextKey(analysisContextMeta(grid)),
      sourceRevision:sourceRevision(session, grid, currentMappedGroups(session, grid)),
      autoContinue,
      autoFinalSave: options.autoFinalSave !== false,
      workflow: !!options.workflow,
      autoConfirm: true
    };
    try { sessionStorage.setItem(PAGER_FLOW_KEY, JSON.stringify(flow)); } catch (_) { setStatus('تعذر حفظ تقدم العملية.', 'bad'); return false; }

    setStatus(`راجع تأكيد الحفظ الأصلي في نور للانتقال إلى الصفحة ${next}. لن يضغط المساعد «نعم» في الإصدار الاختباري.`, 'warn');
    pager.click();
    return true;
  }

  function autoFillArrivedPagerPage(flow) {
    const grid = detectNoorGrid();
    const session = loadSession();
    if (!grid || analysisContextKey(analysisContextMeta(grid)) !== flow.contextKey ||
        currentGridPageNumber() !== Number(flow.toPage) ||
        sourceRevision(session, grid, currentMappedGroups(session, grid)) !== flow.sourceRevision ||
        collectPostSaveErrors().length) {
      sessionStorage.removeItem(PAGER_FLOW_KEY);
      clearClassFlow();
      setStatus('توقف آمن: تعذر تأكيد سياق الصفحة التالية أو تغيّر الملف. راجع نور قبل إعادة الرصد.', 'warn');
      renderAll();
      return;
    }
    // Arrival proves navigation, not persisted grades. In the pilot, review each page
    // before submitting the next save; don't risk continuing on an unverified save.
    sessionStorage.removeItem(PAGER_FLOW_KEY);
    clearClassFlow();
    const ui = loadUi(); ui.tab = 'entry'; saveUi(ui);
    setStatus(`تم الوصول إلى الصفحة ${flow.toPage}. حفظ الصفحة السابقة غير مؤكد؛ راجعها عند الحاجة. ابدأ الرصد لهذه الصفحة بعد التحقق.`, 'warn');
    renderAll();
  }

  function restorePagerFlowStatus() {
    let flow = null;
    try { flow = safeJsonParse(sessionStorage.getItem(PAGER_FLOW_KEY) || 'null', null); } catch (_) {}
    if (!flow) return;
    if (!flow.at || Date.now() - Number(flow.at) > 10 * 60 * 1000) {
      try { sessionStorage.removeItem(PAGER_FLOW_KEY); } catch (_) {}
      return;
    }
    const grid = detectNoorGrid();
    if (!grid) {
      if (Date.now() - Number(flow.at) < 15000) setTimeout(restorePagerFlowStatus, 400);
      return;
    }
    const current = currentGridPageNumber();
    if (Number(current) === Number(flow.toPage)) {
      const ui = loadUi(); ui.tab = 'entry'; saveUi(ui);
      setStatus(`تم الوصول إلى الصفحة ${current}. لم يُتحقق من حفظ الصفحة السابقة بعد.`, 'warn');
      renderAll();
      if (flow.autoContinue) autoFillArrivedPagerPage(flow);
      else {
        try { sessionStorage.removeItem(PAGER_FLOW_KEY); } catch (_) {}
      }
    }
  }


  function loadClassFlow() {
    try { return safeJsonParse(sessionStorage.getItem(CLASS_FLOW_KEY) || 'null', null); }
    catch (_) { return null; }
  }

  function saveClassFlow(flow) {
    try { sessionStorage.setItem(CLASS_FLOW_KEY, JSON.stringify(flow)); } catch (_) {}
  }

  function clearClassFlow() {
    try { sessionStorage.removeItem(CLASS_FLOW_KEY); } catch (_) {}
  }

  function finalSaveCurrentPage() {
    const grid = detectNoorGrid();
    const btn = document.getElementById('ctl00_PlaceHolderMain_btnSave');
    if (!grid || !btn) {
      clearClassFlow();
      setStatus('تمت التعبئة لكن تعذر العثور على زر حفظ نور في الصفحة الأخيرة.', 'warn');
      renderAll();
      return false;
    }

    const analysis = analyzeCurrentPage({ persist:true, paint:true, quiet:true });
    saveSession(loadSession(), true);
    const ctx = currentNoorContext();
    saveClassFlow({
      active:true,
      phase:'final-save',
      at:Date.now(),
      originToken:runtime.loadToken,
      pageNumber:currentGridPageNumber(),
      contextKey:analysis?.ok ? analysisContextKey(analysis.meta) : '',
      classText:ctx.class.text,
      sectionText:ctx.section.text,
      courseText:ctx.course.text
    });

    setStatus('اكتملت تعبئة جميع صفحات الفصل. جاري تنفيذ الحفظ النهائي من زر نور الأصلي...', 'warn');
    setTimeout(() => btn.click(), 120);
    return true;
  }

  function restoreClassFlowStatus() {
    const flow = loadClassFlow();
    if (!flow?.active) return;
    if (!flow.at || Date.now() - Number(flow.at) > 10 * 60 * 1000) {
      clearClassFlow();
      return;
    }
    if (flow.phase === 'final-save' && flow.originToken && flow.originToken !== runtime.loadToken) {
      clearClassFlow();
      const ui = loadUi(); ui.tab = 'entry'; saveUi(ui);
      setStatus('عاد نور بعد طلب الحفظ؛ الحفظ غير مؤكد. راجع الكشف مجدداً قبل متابعة الرصد.', 'warn');
      renderAll();
    }
  }

  function startCurrentClassWorkflow() {
    const plan = prepareCurrentPlan();
    if (!plan) return false;
    const review = pageRunReview(plan);
    const ctx = currentNoorContext();
    const page = currentGridPageNumber();
    // Clear previous plan result before surfacing current review.
    renderSinglePreview(plan);
    if (!review.ok) {
      setStatus('توقف آمن: راجع تطابق الفصل والهويات والحدود والحالات قبل الرصد. لم تُعدّل درجات.', 'warn');
      return false;
    }
    if (!plan.fillableCells) {
      analyzeCurrentPage({persist:true,paint:true,quiet:true});
      setStatus('الدرجات المستهدفة مطابقة مسبقاً؛ لا حاجة لإعادة التعبئة.', 'good');
      return true;
    }
    if (!confirm(`تعبئة ${plan.fillableCells} خانة في ${ctx.class.text} / فصل ${ctx.section.text} — ${ctx.course.text} — الصفحة ${page}؟\nستبقى في نور للمراجعة؛ الحفظ النهائي من أزرار نور الأصلية.${review.nameWarnings ? `\nاختلاف اسم مع سجل مطابق وفريد: ${review.nameWarnings} (تنبيه فقط).` : ''}`)) {
      setStatus('اجتاز التحقق؛ تم إلغاء التعبئة قبل تعديل أي درجة.', 'good');
      return false;
    }
    const result = applyPlan(plan);
    renderSinglePreview(plan, result);
    if (result.verifiedCells !== result.expectedCells) {
      setStatus('تغيرت بعض القيم أو لم تتأكد بعد التعبئة المحلية. لا تحفظ قبل المراجعة.', 'bad');
      return false;
    }
    analyzeCurrentPage({persist:true,paint:true,quiet:true});
    setStatus(`تم التحقق من ${result.verifiedCells} خانة بعد التعبئة. ${review.unchanged} مطابقة مسبقاً. راجع القيم ثم احفظ أو انتقل من زر نور الأصلي.`, 'good');
    return true;
  }

  function postBackTargetFromElement(el) {
    if (!el) return '';
    const code = `${el.getAttribute('href') || ''}\n${el.getAttribute('onclick') || ''}`;
    let m = code.match(/WebForm_PostBackOptions\(\s*["']([^"']+)["']/i);
    if (m) return m[1];
    m = code.match(/__doPostBack\(\s*["']([^"']+)["']/i);
    if (m) return m[1];
    if (el.name && /\$/.test(el.name)) return el.name;
    if (el.id) return el.id.replace(/_/g, '$');
    return '';
  }

  function hasNextGridPage(run) {
    const next = Number(run?.pageNumber || 1) + 1;
    return !!pagerButtonForPage(next);
  }

  function goToGridPage() {
    // Legacy batch engine deliberately disabled; use the visible Noor UI only.
    return false;
  }

  function ensureRowStyles() {
    if (document.getElementById(ROW_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = ROW_STYLE_ID;
    style.textContent = `
      tr.m85-row-ok > td { background: rgba(16,185,129,.12) !important; }
      tr.m85-row-warn > td { background: rgba(245,158,11,.12) !important; }
      tr.m85-row-bad > td { background: rgba(239,68,68,.12) !important; }
      tr.m85-row-filled > td { box-shadow: inset 4px 0 0 #059669 !important; }
      tr.m85-level-excellent-high > td { background: rgba(22,101,52,.15) !important; }
      tr.m85-level-excellent > td { background: rgba(21,128,61,.13) !important; }
      tr.m85-level-verygood-high > td { background: rgba(15,118,110,.13) !important; }
      tr.m85-level-verygood > td { background: rgba(8,145,178,.11) !important; }
      tr.m85-level-good-high > td { background: rgba(101,163,13,.12) !important; }
      tr.m85-level-good > td { background: rgba(202,138,4,.13) !important; }
      tr.m85-level-pass-high > td { background: rgba(217,119,6,.12) !important; }
      tr.m85-level-pass > td { background: rgba(234,88,12,.11) !important; }
      tr.m85-level-weak > td { background: rgba(249,115,22,.15) !important; }
      tr.m85-level-fail > td { background: rgba(220,38,38,.14) !important; }
      tr.m85-level-incomplete > td { background: rgba(100,116,139,.08) !important; }
      tr.m85-filter-hidden { display:none !important; }
      tr.m85-search-hit > td { box-shadow: inset 0 0 0 2px rgba(11,106,168,.55) !important; }
      .m85-analysis-badge { display:inline-flex; position:relative; overflow:hidden; gap:6px; align-items:center; margin-inline-start:8px; padding:4px 9px 7px; border-radius:7px; background:#fff; border:1px solid var(--m85-grade,#94a3b8); color:var(--m85-grade,#475569); font-size:11px; font-weight:700; white-space:nowrap; vertical-align:middle; } .m85-analysis-badge b{font-size:12px;font-variant-numeric:tabular-nums} .m85-analysis-badge i{height:3px;background:var(--m85-grade);position:absolute;bottom:0;right:0} .m85-analysis-badge span{font-weight:600}
    `;
    document.head.appendChild(style);
  }

  function clearRowMarks(grid = runtime.grid) {
    if (!grid) return;
    grid.students.forEach(s => s.row.classList.remove('m85-row-ok','m85-row-warn','m85-row-bad','m85-row-filled'));
  }

  // ---------- Level analysis, grading scales and page aggregation ----------

  const ANALYSIS_ROW_CLASSES = [
    'm85-level-excellent-high','m85-level-excellent','m85-level-verygood-high','m85-level-verygood',
    'm85-level-good-high','m85-level-good','m85-level-pass-high','m85-level-pass','m85-level-weak','m85-level-fail',
    'm85-level-incomplete'
  ];

  function analysisScaleKey(classText, forced = '') {
    if (forced && forced !== 'auto') return forced;
    const t = clean(classText);
    if (/الثانوي/.test(t)) return 'secondary';
    if (/المتوسط/.test(t)) return 'basic';
    if (/(الثالث|الرابع|الخامس|السادس)\s+الابتدائي/.test(t)) return 'basic';
    return '';
  }

  function scaleDefinition(key) {
    if (key === 'basic') return {
      key:'basic',
      title:'من الثالث الابتدائي حتى الثالث المتوسط',
      bands:[
        { min:90, max:100, label:'ممتاز', code:'أ', css:'m85-level-excellent', color:'#15803d' },
        { min:80, max:90, label:'جيد جداً', code:'ب', css:'m85-level-verygood', color:'#0f766e' },
        { min:70, max:80, label:'جيد', code:'ج', css:'m85-level-good', color:'#ca8a04' },
        { min:50, max:70, label:'مقبول', code:'د', css:'m85-level-pass', color:'#ea580c' },
        { min:0, max:50, label:'راسب', code:'ر', css:'m85-level-fail', color:'#dc2626' }
      ]
    };
    if (key === 'secondary') return {
      key:'secondary',
      title:'المرحلة الثانوية',
      bands:[
        { min:95, max:100, label:'ممتاز مرتفع', code:'أ+', css:'m85-level-excellent-high', color:'#166534' },
        { min:90, max:95, label:'ممتاز', code:'أ', css:'m85-level-excellent', color:'#15803d' },
        { min:85, max:90, label:'جيد جداً مرتفع', code:'ب+', css:'m85-level-verygood-high', color:'#0f766e' },
        { min:80, max:85, label:'جيد جداً', code:'ب', css:'m85-level-verygood', color:'#0891b2' },
        { min:75, max:80, label:'جيد مرتفع', code:'ج+', css:'m85-level-good-high', color:'#65a30d' },
        { min:70, max:75, label:'جيد', code:'ج', css:'m85-level-good', color:'#ca8a04' },
        { min:65, max:70, label:'مقبول مرتفع', code:'د+', css:'m85-level-pass-high', color:'#d97706' },
        { min:60, max:65, label:'مقبول', code:'د', css:'m85-level-pass', color:'#ea580c' },
        { min:50, max:60, label:'ضعيف', code:'ض', css:'m85-level-weak', color:'#f97316' },
        { min:0, max:50, label:'راسب', code:'ر', css:'m85-level-fail', color:'#dc2626' }
      ]
    };
    return null;
  }

  function classifyPercent(percent, scale) {
    if (!scale || !Number.isFinite(percent)) return null;
    const p = Math.max(0, Math.min(100, percent));
    return scale.bands.find((b, i) => i === 0 ? p >= b.min && p <= b.max : p >= b.min && p < b.max) || scale.bands[scale.bands.length - 1];
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function currentGridPageNumber() {
    const links = pagerCandidates();
    if (!links.length) return 1;
    const row = links[0].closest('tr');
    if (row) {
      const candidates = [...row.querySelectorAll('span,strong,b,td')].filter(el => !el.closest('a') && !(el.tagName === 'TD' && el.querySelector('a')));
      for (const el of candidates) {
        const t = clean(toLatinDigits(el.textContent || ''));
        if (/^\d+$/.test(t)) {
          const n = Number(t);
          if (n >= 1 && n <= 100) return n;
        }
      }
    }
    const linked = pagerPages();
    if (linked.length === 1) return linked[0] === 1 ? 2 : 1;
    if (linked.length) {
      const max = Math.max(...linked);
      for (let n = 1; n <= max + 1; n++) if (!linked.includes(n)) return n;
    }
    return 1;
  }

  function analysisContextMeta(grid = runtime.grid) {
    const ctx = currentNoorContext();
    return {
      academicYearValue:ctx.academicYear.value, academicYearText:ctx.academicYear.text,
      semesterValue:ctx.semester.value, semesterText:ctx.semester.text,
      specialtyValue:ctx.specialty?.value || '', specialtyText:ctx.specialty?.text || '',
      classValue:ctx.class.value, classText:ctx.class.text,
      sectionValue:ctx.section.value, sectionText:ctx.section.text,
      courseValue:ctx.course.value, courseText:ctx.course.text,
      periodValue:ctx.period.value, periodText:ctx.period.text,
      examValue:ctx.exam.value, examText:ctx.exam.text,
      gridSignature:grid?.signature || ''
    };
  }

  function analysisContextKey(meta) {
    return hashString([
      meta.academicYearValue, meta.semesterValue, meta.specialtyValue, meta.specialtyText, meta.classValue, meta.sectionValue,
      meta.courseValue, meta.periodValue, meta.examValue, meta.gridSignature
    ].join('|'));
  }

  function clearAnalysisDecorations(grid = runtime.grid) {
    if (!grid) return;
    grid.students.forEach(s => {
      ANALYSIS_ROW_CLASSES.forEach(c => s.row.classList.remove(c));
      directCells(s.row)[grid.nameCol]?.querySelectorAll?.('.m85-analysis-badge').forEach(el => el.remove());
      s.row.removeAttribute('data-m85-percent');
      s.row.removeAttribute('data-m85-grade');
    });
  }

  function studentGradeValue(student, col) {
    const cellInfo = student.gradeCells[col.key];
    const input = cellInfo?.input;
    const absence = cellInfo?.absence;
    let raw = clean(input?.value || '');
    if (!raw && absence && String(absence.value) !== '1') raw = '0';
    const n = gradeNumber(raw);
    return { raw, number:n, absenceValue:absence ? String(absence.value) : '' };
  }

  function analyzeNoorGrid(grid = detectNoorGrid(), options = {}) {
    if (!grid) return { ok:false, message:'لا يوجد جدول درجات مفتوح.' };
    const session = loadSession();
    const meta = analysisContextMeta(grid);
    const scaleKey = analysisScaleKey(meta.classText, session.settings.analysisScale || 'auto');
    const scale = scaleDefinition(scaleKey);
    if (!scale) return { ok:false, grid, meta, message:'لم أستطع تحديد سلم التقدير لهذه المرحلة تلقائياً. اختر السلم يدوياً من تبويب تحليل المستوى.' };

    const unknownMax = grid.gradeColumns.filter(c => !Number.isFinite(c.max) || c.max <= 0);
    if (unknownMax.length) {
      return { ok:false, grid, meta, scale, message:`تعذر حساب النسبة لأن الحد الأعلى غير معروف للعمود/الأعمدة: ${unknownMax.map(c=>c.label).join('، ')}` };
    }
    const maxTotal = round2(grid.gradeColumns.reduce((a,c) => a + Number(c.max || 0), 0));
    if (!(maxTotal > 0)) return { ok:false, grid, meta, scale, message:'مجموع الدرجات العظمى للأعمدة يساوي صفراً.' };

    const students = grid.students.map(student => {
      const fields = grid.gradeColumns.map(col => ({ col, ...studentGradeValue(student, col) }));
      const invalid = fields.some(f => f.raw !== '' && (f.number === null || f.number < 0 || f.number > Number(f.col.max)));
      const missing = fields.some(f => f.raw === '' || f.number === null);
      const complete = !missing && !invalid;
      const total = complete ? round2(fields.reduce((a,f) => a + Number(f.number || 0), 0)) : null;
      const percent = complete ? round2((total / maxTotal) * 100) : null;
      const band = complete ? classifyPercent(percent, scale) : null;
      return {
        id:student.id,
        rawId:student.rawId,
        name:student.name,
        row:student.row,
        complete,
        invalid,
        missing,
        total,
        maxTotal,
        percent,
        gradeLabel:band?.label || 'غير مكتمل',
        gradeCode:band?.code || '',
        css:band?.css || 'm85-level-incomplete',
        color:band?.color || '#64748b',
        fields:fields.map(f => ({ label:f.col.label, value:f.number, max:f.col.max, raw:f.raw }))
      };
    });

    const completeStudents = students.filter(s => s.complete);
    const percentages = completeStudents.map(s => s.percent);
    const counts = {};
    scale.bands.forEach(b => counts[b.label] = 0);
    completeStudents.forEach(s => counts[s.gradeLabel] = (counts[s.gradeLabel] || 0) + 1);
    const result = {
      ok:true, grid, meta, scale, maxTotal, students,
      pageNumber:currentGridPageNumber(),
      completeCount:completeStudents.length,
      incompleteCount:students.length - completeStudents.length,
      average:percentages.length ? round2(percentages.reduce((a,b)=>a+b,0)/percentages.length) : null,
      highest:percentages.length ? Math.max(...percentages) : null,
      lowest:percentages.length ? Math.min(...percentages) : null,
      counts,
      capturedAt:nowIso()
    };
    if (options.paint !== false) applyAnalysisDecorations(result);
    return result;
  }

  function applyAnalysisDecorations(analysis) {
    if (!analysis?.ok) return;
    clearAnalysisDecorations(analysis.grid);
    analysis.students.forEach(item => {
      item.row.classList.add(item.css);
      if (item.percent != null) item.row.dataset.m85Percent = String(item.percent);
      item.row.dataset.m85Grade = item.gradeLabel;
      const nameCell = directCells(item.row)[analysis.grid.nameCol];
      if (nameCell) {
        const badge = document.createElement('span');
        badge.className = 'm85-analysis-badge';
        badge.style.setProperty('--m85-grade',item.color);
        badge.innerHTML = item.complete ? `<b dir="ltr">${item.percent}%</b><span>${escapeHtml(item.gradeLabel)}</span><i style="width:${Math.max(0,Math.min(100,item.percent))}%"></i>` : '<span>غير مكتمل</span>';
        badge.title = item.complete ? `${item.total} من ${item.maxTotal} — ${item.gradeLabel} (${item.gradeCode})` : 'هناك درجة ناقصة أو غير صالحة';
        nameCell.appendChild(badge);
      }
    });
  }

  function saveAnalysisCapture(analysis) {
    if (!analysis?.ok) return null;
    const store = loadAnalysisStore();
    const key = analysisContextKey(analysis.meta);
    const active=batchRun();
    const generation=active?.status==='running' ? String(active.started) : '';
    let group = store.groups[key] || { key, meta:analysis.meta, scaleKey:analysis.scale.key, pages:{}, createdAt:nowIso() };
    if ((generation && group.batchGeneration!==generation) || group.scaleKey!==analysis.scale.key) group={key,meta:analysis.meta,scaleKey:analysis.scale.key,pages:{},createdAt:nowIso()};
    if(generation) group.batchGeneration=generation;
    group.verified=false;
    group.expectedPages=unique([analysis.pageNumber,...pagerPages()]).sort((a,b)=>a-b);
    group.meta = analysis.meta;
    group.scaleKey = analysis.scale.key;
    group.pages[String(analysis.pageNumber)] = {
      pageNumber:analysis.pageNumber,
      capturedAt:analysis.capturedAt,
      maxTotal:analysis.maxTotal,
      students:analysis.students.map(s => ({
        id:s.id, name:s.name, complete:s.complete, total:s.total, maxTotal:s.maxTotal,
        percent:s.percent, gradeLabel:s.gradeLabel, gradeCode:s.gradeCode, css:s.css, color:s.color, fields:s.fields
      }))
    };
    group.updatedAt = nowIso();
    store.groups[key] = group;
    saveAnalysisStore(store);
    return group;
  }

  function currentAnalysisGroup(grid = runtime.grid) {
    if (!grid) return null;
    const meta = analysisContextMeta(grid);
    return loadAnalysisStore().groups[analysisContextKey(meta)] || null;
  }


  function latestAnalysisGroupForCurrentContext() {
    const ctx = currentNoorContext();
    const wanted = {
      academicYearValue:ctx.academicYear.value,
      semesterValue:ctx.semester.value,
      specialtyValue:ctx.specialty?.value || '',
      classValue:ctx.class.value,
      sectionValue:ctx.section.value,
      courseValue:ctx.course.value,
      periodValue:ctx.period.value,
      examValue:ctx.exam.value
    };
    const groups = Object.values(loadAnalysisStore().groups || {}).filter(g => {
      const m = g?.meta || {};
      return Object.entries(wanted).every(([k,v]) => !v || String(m[k] || '') === String(v));
    });
    groups.sort((a,b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
    return groups[0] || null;
  }

  function mergedAnalysisStudents(group) {
    if (!group) return [];
    const map = new Map();
    Object.values(group.pages || {}).sort((a,b)=>Number(a.pageNumber)-Number(b.pageNumber)).forEach(page => {
      (page.students || []).forEach(s => {
        const key = s.id || `name:${normalizeName(s.name)}`;
        map.set(key, s);
      });
    });
    return [...map.values()];
  }

  function analysisSummaryFromGroup(group) {
    if (!group) return null;
    const scale = scaleDefinition(group.scaleKey);
    const students = mergedAnalysisStudents(group);
    const complete = students.filter(s => s.complete && Number.isFinite(s.percent));
    const counts = {};
    (scale?.bands || []).forEach(b => counts[b.label] = 0);
    complete.forEach(s => counts[s.gradeLabel] = (counts[s.gradeLabel] || 0) + 1);
    const ps = complete.map(s => Number(s.percent));
    return {
      group, scale, students, complete,
      pages:Object.keys(group.pages || {}).map(Number).sort((a,b)=>a-b),
      counts,
      average:ps.length ? round2(ps.reduce((a,b)=>a+b,0)/ps.length) : null,
      highest:ps.length ? Math.max(...ps) : null,
      lowest:ps.length ? Math.min(...ps) : null
    };
  }

  function analyzeCurrentPage({ persist=true, paint=true, quiet=false } = {}) {
    const grid = detectNoorGrid();
    runtime.grid = grid;
    const analysis = analyzeNoorGrid(grid, { paint });
    runtime.analysis = analysis;
    if (!analysis.ok) {
      if (!quiet) setStatus(analysis.message || 'تعذر تحليل الصفحة الحالية.', 'warn');
      return analysis;
    }
    if (persist) saveAnalysisCapture(analysis);
    if (!quiet) setStatus(`تم تحليل الصفحة ${analysis.pageNumber}: ${analysis.completeCount} طالب مكتمل، متوسط ${analysis.average ?? '—'}%، وتم حفظها ضمن تقرير الفصل.`, 'good');
    return analysis;
  }

  function clearCurrentAnalysisCapture() {
    const grid = detectNoorGrid();
    if (!grid) return;
    clearAnalysisDecorations(grid);
    const meta = analysisContextMeta(grid);
    const key = analysisContextKey(meta);
    const store = loadAnalysisStore();
    delete store.groups[key];
    saveAnalysisStore(store);
    runtime.analysis = null;
  }

  function compareArabicNames(a, b) {
    return clean(a || '').localeCompare(clean(b || ''), 'ar-SA', { sensitivity:'base', numeric:true, ignorePunctuation:true });
  }


  function filterAnalysisStudents(students, query = '', gradeFilter = '') {
    const q = clean(query);
    const qName = normalizeName(q);
    const qDigits = digitsOnly(q);
    return (students || []).filter(s => {
      const nameOk = !q || normalizeName(s.name).includes(qName) || (qDigits && String(s.id || '').includes(qDigits));
      const gradeOk = !gradeFilter || String(s.gradeLabel || '') === String(gradeFilter);
      return nameOk && gradeOk;
    });
  }

  function applyCurrentStudentFilter() {
    const grid = detectNoorGrid();
    if (!grid) return 0;
    const ui = loadUi();
    if(ui.tab!=='entry'){grid.students.forEach(st=>st.row.classList.remove('m85-filter-hidden','m85-search-hit'));return grid.students.length;}
    let analysis = runtime.analysis;
    if (!analysis?.ok || analysis.grid?.table !== grid.table || analysis.students.length!==grid.students.length || analysis.students.some((st,i)=>st.row!==grid.students[i].row || st.id!==grid.students[i].id)) {
      analysis = analyzeNoorGrid(grid, { paint:true });
      if (analysis.ok) runtime.analysis = analysis;
    }
    const byRow = new Map((analysis?.students || []).map(s => [s.row, s]));
    const q = clean(ui.studentQuery || '');
    const qName = normalizeName(q);
    const qDigits = digitsOnly(q);
    const gradeFilter = clean(ui.studentGradeFilter || '');
    let visibleCount = 0;
    let singleRow = null;

    grid.students.forEach(student => {
      const a = byRow.get(student.row);
      const nameOk = !q || normalizeName(student.name).includes(qName) ||
        (qDigits && (String(student.id || '').includes(qDigits) || digitsOnly(student.rawId).includes(qDigits)));
      const grade = a?.gradeLabel || student.row.dataset.m85Grade || '';
      const gradeOk = !gradeFilter || grade === gradeFilter;
      const show = nameOk && gradeOk && reportRangeMatches(a,ui.studentMin,ui.studentMax);
      student.row.classList.toggle('m85-filter-hidden', !show);
      student.row.classList.remove('m85-search-hit');
      if (show) { visibleCount++; singleRow = visibleCount === 1 ? student.row : null; }
    });

    if (visibleCount === 1 && singleRow && q) singleRow.classList.add('m85-search-hit');
    const counter = document.querySelector(`#${APP_ID} [data-role="current-filter-count"]`);
    if (counter) counter.textContent = `${visibleCount} من ${grid.students.length}`;
    const list=document.querySelector(`#${APP_ID} [data-role="student-sort-list"]`);
    if(list) list.innerHTML=renderSortedPageList(grid,analysis,ui);
    return visibleCount;
  }

  function applyReportStudentFilter() {
    const root = document.getElementById(APP_ID);
    if (!root) return 0;
    const ui = loadUi();
    const q = clean(ui.reportQuery || '');
    const qName = normalizeName(q);
    const qDigits = digitsOnly(q);
    const gradeFilter = clean(ui.reportGradeFilter || '');
    const rows = [...root.querySelectorAll('[data-report-student-row]')];
    let shown = 0;
    rows.forEach(row => {
      const name = row.dataset.reportName || '';
      const id = row.dataset.reportId || '';
      const grade = row.dataset.reportGrade || '';
      const nameOk = !q || normalizeName(name).includes(qName) || (qDigits && String(id).includes(qDigits));
      const gradeOk = !gradeFilter || grade === gradeFilter;
      const pct=row.dataset.reportPercent===''?null:Number(row.dataset.reportPercent);
      const show = nameOk && gradeOk && reportRangeMatches({complete:pct!==null,percent:pct},ui.reportMin,ui.reportMax);
      row.style.display = show ? '' : 'none';
      if (show) shown++;
    });
    const counter = root.querySelector('[data-role="report-filter-count"]');
    if (counter) counter.textContent = `${shown} طالب`;
    return shown;
  }

  // ---------- Mapping ----------

  function gradeMappingKey(noorSignature, headerSig) {
    return `${noorSignature}::${headerSig}`;
  }

  function headerSimilarity(a, b) {
    const na = normalizeHeader(a);
    const nb = normalizeHeader(b);
    if (!na || !nb) return 0;
    if (na === nb) return 100;
    if (na.includes(nb) || nb.includes(na)) return 88;
    const ta = new Set(na.split(' ').filter(x => x.length > 1));
    const tb = new Set(nb.split(' ').filter(x => x.length > 1));
    const inter = [...ta].filter(x => tb.has(x)).length;
    const union = new Set([...ta, ...tb]).size;
    return union ? Math.round((inter / union) * 80) : 0;
  }

  function inferGradeMapping(grid, headers) {
    const grades = {};
    const used = new Set();
    let complete = true;

    grid.gradeColumns.forEach(col => {
      const ranked = headers
        .filter(h => !isAutoIgnoredSourceHeader(h) && !Object.values(autoIdentity(headers)).includes(h))
        .map(h => ({ h, score: headerSimilarity(col.label, h) }))
        .filter(x => x.score >= 78)
        .sort((a, b) => b.score - a.score);
      const best = ranked.find(x => !used.has(x.h));
      if (best && (!ranked[1] || best.score > ranked[1].score || best.score === 100)) {
        grades[col.key] = best.h;
        used.add(best.h);
      } else {
        complete = false;
      }
    });

    return { grades, configured: complete, auto: true, updatedAt: nowIso() };
  }

  function getOrCreateGradeMapping(session, grid, schema) {
    const key = gradeMappingKey(grid.signature, schema.headerSig);
    let map = session.gradeMappings[key];
    if (!map) {
      map = inferGradeMapping(grid, schema.headers);
      session.gradeMappings[key] = map;
      saveSession(session, true);
    }
    return map;
  }

  function mappingComplete(map, grid) {
    if (!map) return false;
    const grades = map.grades || {};
    const mapped = grid.gradeColumns.map(c => grades[c.key]).filter(v => v && v !== '__IGNORE__');
    return grid.gradeColumns.every(c => Object.prototype.hasOwnProperty.call(grades, c.key)) &&
      mapped.length === new Set(mapped).size && mapped.every(h => !isAutoIgnoredSourceHeader(h));
  }

  function mappingsReadyForGroups(session, grid, groups) {
    const schemas = unique(groups.map(g => g.headerSig));
    const missing = [];
    schemas.forEach(sig => {
      const schema = uniqueSchemas(session).find(s => s.headerSig === sig);
      if (!schema) return;
      const map = getOrCreateGradeMapping(session, grid, schema);
      if (!mappingComplete(map, grid)) missing.push(sig);
    });
    return { ok: missing.length === 0, missing };
  }

  // ---------- Matching and fill plan ----------

  function sourceCandidates(session, groups) {
    const candidates = [];
    groups.forEach(group => {
      const sheet = sheetById(session, group.sheetId);
      if (!sheet) return;
      const identity = session.identityMappings[sheet.headerSig] || autoIdentity(sheet.headers);
      group.rows.forEach(row => {
        const rawId = identity.idCol ? row.values[identity.idCol] : '';
        const rawName = identity.nameCol ? row.values[identity.nameCol] : '';
        candidates.push({
          candidateId: `${group.id}:${row.rowNumber}`,
          groupId: group.id,
          sheetId: sheet.id,
          headerSig: sheet.headerSig,
          fileName: sheet.fileName,
          sheetName: sheet.name,
          rowNumber: row.rowNumber,
          values: row.values,
          rawId: clean(rawId),
          id: normalizeStudentId(rawId),
          name: clean(rawName),
          nameNorm: normalizeName(rawName)
        });
      });
    });
    return candidates;
  }

  function bundleIdentityCompatible(cands) {
    const ids = unique(cands.map(c => c.id).filter(Boolean));
    return ids.length <= 1;
  }

  function issue(type, student, message, severity = 'warn', extra = {}) {
    return {
      type,
      severity,
      studentName: student?.name || extra.studentName || '',
      noorId: student?.rawId || extra.noorId || '',
      sourceId: extra.sourceId || '',
      message,
      gradeLabel: extra.gradeLabel || '',
      source: extra.source || '',
      ...extra
    };
  }

  function sourceGradeValue(session, grid, candidate, gradeCol) {
    if (!candidate.headerSig) return { mapped:false };
    const map = session.gradeMappings[gradeMappingKey(grid.signature, candidate.headerSig)];
    if (!map || !mappingComplete(map, grid)) return { mapped:false };
    const sourceHeader = map.grades[gradeCol.key];
    if (sourceHeader === null || sourceHeader === '__IGNORE__') return { mapped:true, ignored:true };
    if (!sourceHeader) return { mapped:false };
    return { mapped:true, ignored:false, sourceHeader, value:candidate.values[sourceHeader] };
  }

  function buildFillPlan(session, grid, groups, contextLabel = {}) {
    clearRowMarks(grid);
    if(!smartGroupContext(session,groups,currentNoorContext(),grid))return {ok:false,grid,groups,contextLabel,students:[],candidates:[],issues:[issue('smart_scope',null,'سياق القالب الذكي أو أعمدته لا تطابق الكشف الحالي.','error')],matchedById:0,matchedByName:0,unmatchedNoor:0,sourceOutside:0,usedCandidateIds:[],fillableCells:0,fillableStudents:0};
    const candidates = sourceCandidates(session, groups);
    const idMap = new Map();
    const nameMap = new Map();
    candidates.forEach(c => {
      if (c.id) {
        if (!idMap.has(c.id)) idMap.set(c.id, []);
        idMap.get(c.id).push(c);
      }
      if (c.nameNorm) {
        if (!nameMap.has(c.nameNorm)) nameMap.set(c.nameNorm, []);
        nameMap.get(c.nameNorm).push(c);
      }
    });

    const noorNameCounts = new Map();
    grid.students.forEach(s => {
      if (!s.nameNorm) return;
      noorNameCounts.set(s.nameNorm, (noorNameCounts.get(s.nameNorm) || 0) + 1);
    });

    const usedCandidates = new Set();
    const students = [];
    const issues = [];
    let matchedById = 0;
    let matchedByName = 0;

    for (const student of grid.students) {
      let bundle = idMap.get(student.id) || [];
      let matchType = '';

      if (bundle.length) {
        matchType = 'id';
        matchedById++;
      } else if (student.nameNorm && (noorNameCounts.get(student.nameNorm) || 0) === 1) {
        const byName = (nameMap.get(student.nameNorm) || []).filter(c => !clean(c.rawId));
        if (byName.length && bundleIdentityCompatible(byName)) {
          bundle = byName;
          matchType = 'name';
          matchedByName++;
          issues.push(issue('name_match', student, '🟡 تمت المطابقة بالاسم فقط', 'warn', {
            sourceId: byName[0]?.rawId || '',
            source: `${byName[0]?.fileName || ''} / ${byName[0]?.sheetName || ''}`
          }));
        }
      }

      if (!bundle.length) {
        issues.push(issue('unmatched_noor', student, '🔴 غير مطابق في ملف الاستيراد', 'error'));
        student.row.classList.add('m85-row-bad');
        students.push({ student, matchType:'none', bundle:[], fields:[] });
        continue;
      }

      bundle.forEach(c => usedCandidates.add(c.candidateId));
      if (bundle.length > 1) {
        issues.push(issue('duplicate_identity', student, 'تكرار هوية الطالب في المصادر المرتبطة بالفصل؛ راجع الربط قبل الرصد.', 'error'));
      }

      if (matchType === 'id') {
        const sourceNames = unique(bundle.map(c => c.nameNorm).filter(Boolean));
        if (student.nameNorm && sourceNames.length && !sourceNames.includes(student.nameNorm)) {
          issues.push(issue('name_diff', student, 'السجل مطابق — اختلاف الاسم (تنبيه غير مانع)', 'warn', {
            sourceId: bundle[0]?.rawId || '',
            source: `${bundle[0]?.fileName || ''} / ${bundle[0]?.sheetName || ''}`
          }));
        }
      }

      const fields = [];
      let hasProblem = matchType === 'name';

      for (const col of grid.gradeColumns) {
        const cellInfo = student.gradeCells[col.key];
        const values = [];
        let intentionallyIgnored = true;

        for (const candidate of bundle) {
          const sv = sourceGradeValue(session, grid, candidate, col);
          if (!sv.mapped) continue;
          if (sv.ignored) continue;
          intentionallyIgnored = false;
          if (clean(sv.value) === '') continue;
          values.push({
            value: sv.value,
            sourceHeader: sv.sourceHeader,
            candidate
          });
        }

        if (intentionallyIgnored) {
          fields.push({ col, action:'ignore', value:'', cellInfo });
          continue;
        }

        if (!values.length) {
          issues.push(issue('missing_grade', student, `⚠️ ${col.label}: درجة ناقصة`, 'warn', { gradeLabel:col.label, source: unique(bundle.map(c => `${c.fileName} / ${c.sheetName}`)).join(' | ') }));
          fields.push({ col, action:'skip', reason:'missing', value:'', cellInfo });
          hasProblem = true;
          continue;
        }

        const first = values[0];
        const conflicts = values.filter(v => !sameNumericValue(v.value, first.value));
        if (conflicts.length) {
          issues.push(issue('grade_conflict', student, `🟠 ${col.label}: تعارض بين المصادر`, 'error', { gradeLabel:col.label, source: unique(values.map(v => `${v.candidate.fileName} / ${v.candidate.sheetName} / ${v.sourceHeader}`)).join(' | ') }));
          fields.push({ col, action:'skip', reason:'conflict', value:'', cellInfo });
          hasProblem = true;
          continue;
        }

        const normalizedValue = normalizeGrade(first.value);
        const n = gradeNumber(first.value);
        const formatOk = /^\d+(?:\.\d{1,2})?$/.test(normalizedValue);
        if (n === null || n < 0 || !formatOk || (col.max != null && n > col.max)) {
          issues.push(issue('invalid_grade', student, `⛔ ${col.label}: درجة غير صالحة${col.max != null ? ` (الحد ${col.max})` : ''}`, 'error', { gradeLabel:col.label, source: `${first.candidate.fileName} / ${first.candidate.sheetName} / ${first.sourceHeader}` }));
          fields.push({ col, action:'skip', reason:'invalid', value:first.value, cellInfo });
          hasProblem = true;
          continue;
        }

        // نور يعامل الصفر في أعمدة الحضور كحالة مستقلة (صفر = value 4)،
        // ولا يقبل كتابة 0 مباشرة عندما تكون الحالة "حاضر".
        if (n === 0 && cellInfo?.absence && [...cellInfo.absence.options].some(o => String(o.value) === '4')) {
          const currentStatus = String(cellInfo.absence.value);
          if ((currentStatus === '1' || currentStatus === '4') && !cellInfo.absence.disabled) {
            fields.push({ col, action:currentStatus === '4' && sameNumericValue(cellInfo.input?.value, '0') ? 'unchanged' : 'zero-status', value:'0', cellInfo, source:first.candidate });
          } else {
            issues.push(issue('absence_status', student, `⚠️ ${col.label}: حالة الطالب ليست حاضر أو صفر`, 'warn', { gradeLabel:col.label }));
            fields.push({ col, action:'skip', reason:'absence', value:'0', cellInfo });
          }
          continue;
        }

        if (!cellInfo?.input || cellInfo.input.disabled || cellInfo.input.readOnly) {
          issues.push(issue('locked_grade', student, `⚠️ ${col.label}: الحقل مقفل في نور`, 'warn', { gradeLabel:col.label }));
          fields.push({ col, action:'skip', reason:'locked', value:first.value, cellInfo });
          hasProblem = true;
          continue;
        }

        if (cellInfo.absence && String(cellInfo.absence.value) !== '1') {
          issues.push(issue('absence_status', student, `⚠️ ${col.label}: حالة الطالب ليست حاضر`, 'warn', { gradeLabel:col.label }));
          fields.push({ col, action:'skip', reason:'absence', value:first.value, cellInfo });
          hasProblem = true;
          continue;
        }

        fields.push({ col, action:sameNumericValue(cellInfo.input.value, normalizedValue) ? 'unchanged' : 'fill', value:normalizedValue, cellInfo, source:first.candidate });
      }

      student.row.classList.add(hasProblem ? 'm85-row-warn' : 'm85-row-ok');
      students.push({ student, matchType, bundle, fields });
    }

    if (!contextLabel.suppressSourceOutside) {
      candidates.filter(c => !usedCandidates.has(c.candidateId)).forEach(c => {
        issues.push(issue('source_outside', null, '🔵 موجود في الملف ولم يوجد ضمن طلاب هذا الفصل', 'info', {
          studentName:c.name,
          sourceId:c.rawId,
          source:`${c.fileName} / ${c.sheetName}`
        }));
      });
    }

    const fillableCells = students.reduce((n, s) => n + s.fields.filter(f => f.action === 'fill' || f.action === 'zero-status').length, 0);
    const fillableStudents = students.filter(s => s.fields.some(f => f.action === 'fill' || f.action === 'zero-status')).length;

    return {
      ok: true,
      grid,
      groups,
      contextLabel,
      students,
      candidates,
      issues,
      matchedById,
      matchedByName,
      unmatchedNoor: issues.filter(i => i.type === 'unmatched_noor').length,
      sourceOutside: issues.filter(i => i.type === 'source_outside').length,
      usedCandidateIds: [...usedCandidates],
      fillableCells,
      fillableStudents
    };
  }

  function setInputValue(input, value) {
    if (!input) return '';
    const old = input.value;
    const win = input.ownerDocument.defaultView || window;
    try {
      const proto = input.tagName.toLowerCase() === 'textarea' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, value);
      else input.value = value;
    } catch (_) {
      input.value = value;
    }
    input.dispatchEvent(new Event('input', { bubbles:true }));
    input.dispatchEvent(new Event('change', { bubbles:true }));
    input.dispatchEvent(new Event('blur', { bubbles:true }));
    return old;
  }

  function setSelectValue(select, value) {
    if (!select) return '';
    const old = select.value;
    select.value = String(value);
    select.dispatchEvent(new Event('input', { bubbles:true }));
    select.dispatchEvent(new Event('change', { bubbles:true }));
    return old;
  }

  function applyPlan(plan) {
    runtime.originals = [];
    let filledCells = 0;
    let filledStudents = 0;

    plan.students.forEach(item => {
      let studentFilled = false;
      item.fields.forEach(field => {
        if (!['fill','zero-status'].includes(field.action)) return;
        const input = field.cellInfo?.input || null;
        const absence = field.cellInfo?.absence || null;
        const original = {
          input,
          oldValue: input ? input.value : '',
          absence,
          oldAbsence: absence ? absence.value : '',
          row:item.student.row
        };

        if (field.action === 'zero-status') {
          if (!absence) return;
          setSelectValue(absence, '4');
          // AbsenceTypeChanged في نور يضع 0.00 ويقفل الحقل. إن بقي قابلاً للكتابة نضمن الصفر.
          if (input && !input.disabled && !input.readOnly) setInputValue(input, '0');
        } else {
          if (!input) return;
          setInputValue(input, field.value);
        }

        runtime.originals.push(original);
        filledCells++;
        studentFilled = true;
      });
      if (studentFilled) {
        filledStudents++;
        item.student.row.classList.add('m85-row-filled');
      }
    });

    const expected = plan.students.flatMap(item => item.fields).filter(f => ['fill','zero-status'].includes(f.action));
    const verifiedCells = expected.filter(f => f.action === 'zero-status'
      ? String(f.cellInfo?.absence?.value) === '4' && sameNumericValue(f.cellInfo?.input?.value, '0')
      : sameNumericValue(f.cellInfo?.input?.value, f.value)).length;
    return { filledCells, filledStudents, verifiedCells, expectedCells:expected.length };
  }

  function undoCurrentFill() {
    if (!runtime.originals.length) {
      setStatus('لا توجد تعبئة حالية يمكن التراجع عنها.', 'bad');
      return;
    }
    [...runtime.originals].reverse().forEach(x => {
      if (x.absence && x.oldAbsence !== '') setSelectValue(x.absence, x.oldAbsence);
      if (x.input) setInputValue(x.input, x.oldValue);
      x.row?.classList.remove('m85-row-filled');
    });
    const count = runtime.originals.length;
    runtime.originals = [];
    setStatus(`تم التراجع عن ${count} خلية قبل الحفظ.`, 'good');
  }

  // ---------- Reports ----------

  function shortIssueLabel(issue) {
    return issue.message || issue.type;
  }

  function taskResultFromPlan(task, plan, fillResult = null, status = 'preview') {
    return {
      taskId: task.id,
      classText: task.classText,
      sectionText: task.sectionText,
      pathLabel: `${task.classText} — الفصل ${task.sectionText}`,
      sourceLabels: plan.groups.map(g => `${g.fileName} / ${g.sheetName}`),
      noorStudents: plan.grid.students.length,
      sourceRows: plan.candidates.length,
      matchedById: plan.matchedById,
      matchedByName: plan.matchedByName,
      unmatchedNoor: plan.unmatchedNoor,
      sourceOutside: plan.sourceOutside,
      fillableStudents: plan.fillableStudents,
      fillableCells: plan.fillableCells,
      filledStudents: fillResult?.filledStudents || 0,
      filledCells: fillResult?.filledCells || 0,
      saved: false,
      status,
      issues: plan.issues,
      capturedAt: nowIso()
    };
  }

  function aggregateStudentIssues(issues, includeInfo = false) {
    const map = new Map();
    (issues || []).filter(i => includeInfo || i.severity !== 'info').forEach(i => {
      const key = `${normalizeStudentId(i.noorId || i.sourceId)}|${normalizeName(i.studentName)}`;
      if (!map.has(key)) map.set(key, {
        studentName:i.studentName || 'بدون اسم',
        id:i.noorId || i.sourceId || '',
        messages:[],
        severities:new Set()
      });
      const row = map.get(key);
      if (!row.messages.includes(shortIssueLabel(i))) row.messages.push(shortIssueLabel(i));
      row.severities.add(i.severity);
    });
    return [...map.values()].map(x => ({ ...x, severities:[...x.severities] }));
  }

  function exportReportXlsx() {
    if (typeof XLSX === 'undefined') {
      setStatus('مكتبة Excel غير متاحة.', 'bad');
      return;
    }
    const report = loadReport();
    if (!report.taskResults.length) {
      setStatus('لا يوجد تقرير لتصديره.', 'bad');
      return;
    }

    const summary = report.taskResults.map(r => ({
      'الصف': r.classText,
      'الفصل': r.sectionText,
      'طلاب نور': r.noorStudents,
      'مطابق بالسجل': r.matchedById,
      'مطابق بالاسم': r.matchedByName,
      'غير مطابق': r.unmatchedNoor,
      'طلاب تم تعبئتهم': r.filledStudents,
      'خلايا تم تعبئتها': r.filledCells,
      'تم الحفظ': r.saved ? 'نعم' : 'لا',
      'الحالة': r.status
    }));

    const issueRows = [];
    report.taskResults.forEach(r => {
      (r.issues || []).forEach(i => {
        issueRows.push({
          'الصف': r.classText,
          'الفصل': r.sectionText,
          'اسم الطالب': i.studentName,
          'السجل في نور': i.noorId,
          'السجل في المصدر': i.sourceId,
          'نوع المشكلة': i.type,
          'المشكلة': i.message,
          'عمود الدرجة': i.gradeLabel,
          'المصدر': i.source,
          'الشدة': i.severity
        });
      });
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'ملخص الفصول');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(issueRows), 'المشاكل');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    XLSX.writeFile(wb, `M85-Noor-Grades-Report-${stamp}.xlsx`);
    setStatus('تم تصدير تقرير Excel.', 'good');
  }

  // ---------- Single-class actions ----------

  function currentMappedGroups(session, grid) {
    if (session.settings.singleGroupId) {
      const forced = deriveSourceGroups(session).find(x => x.id === session.settings.singleGroupId);
      if (forced && session.groupMappings[forced.id]?.enabled !== false) return [forced];
    }
    const ctx = currentNoorContext();
    return groupsForTarget(session, ctx.class.value, ctx.section.text || ctx.section.value);
  }

  function sourceRevision(session, grid, groups) {
    return hashString(JSON.stringify({
      groups: groups.map(g => [g.id, g.rows, session.groupMappings[g.id], session.identityMappings[g.headerSig], session.gradeMappings[gradeMappingKey(grid.signature, g.headerSig)]]),
      forced:session.settings.singleGroupId || '',
    }));
  }

  function blocksPageRun(issue) {
    return issue.severity !== 'info' && !['missing_grade','name_diff'].includes(issue.type);
  }

  function pageRunReview(plan, {allowUnmatched=false}={}) {
    const ctx = currentNoorContext();
    const issues = plan.issues.filter(i=>blocksPageRun(i)&&!(allowUnmatched&&i.type==='unmatched_noor'));
    const nameWarnings = aggregateStudentIssues(plan.issues.filter(x=>x.type==='name_diff')).length;
    const knownMax = plan.grid.gradeColumns.every(c => Number.isFinite(c.max) && c.max > 0);
    const uniqueIds = new Set(plan.grid.students.map(s => s.id)).size === plan.grid.students.length;
    const matching = plan.students.every(s => (s.matchType === 'id' && s.bundle.length === 1 && s.bundle[0].id === s.student.id) || (allowUnmatched && s.matchType==='none' && s.bundle.length===0 && s.fields.length===0));
    const targetMatches = plan.groups.every(g => {
      const m = loadSession().groupMappings[g.id];
      return m && m.enabled !== false && String(m.targetClassValue) === String(ctx.class.value) && normalizeSection(m.targetSectionText) === normalizeSection(ctx.section.text || ctx.section.value);
    });
    const allContext = ['academicYear','semester','class','section','course','period','exam'].every(k=>ctx[k]?.value && !optionIsPlaceholder(ctx[k].text, ctx[k].value, k));
    const unchanged = plan.students.flatMap(s=>s.fields).filter(f=>f.action==='unchanged').length;
    return { ok:allContext && uniqueIds && targetMatches && matching && knownMax && !issues.length && (plan.fillableCells + unchanged > 0 || (allowUnmatched && plan.students.length>0 && plan.students.every(s=>s.matchType==='none'))), issues, unchanged, nameWarnings };
  }

  function prepareCurrentPlan() {
    const session = loadSession();
    const grid = detectNoorGrid();
    runtime.grid = grid;
    if (!grid) {
      setStatus('لم أتعرف على جدول الدرجات. اختر الصف والفصل والمادة والفترة ثم اضغط «ابحث» في نور.', 'bad');
      return null;
    }
    const groups = currentMappedGroups(session, grid);
    if (!groups.length) {
      setStatus('لا يوجد مصدر مستورد مرتبط بالصف والفصل الحاليين. اربط الصفوف والفصول أولاً أو اختر مصدر الفصل الحالي.', 'bad');
      return null;
    }
    if(!smartGroupContext(session,groups,currentNoorContext(),grid)){setStatus('القالب الذكي لا يطابق سياق الكشف أو أعمدته.','warn');return null;}
    const ready = mappingsReadyForGroups(session, grid, groups);
    if (!ready.ok) {
      setStatus('تحتاج إلى إكمال ربط أعمدة الدرجات قبل المعاينة.', 'warn');
      const ui = loadUi(); ui.tab = 'setup'; saveUi(ui); renderAll();
      return null;
    }
    const ctx = currentNoorContext();
    const plan = buildFillPlan(session, grid, groups, {
      classText:ctx.class.text,
      sectionText:ctx.section.text,
      courseText:ctx.course.text,
      periodText:ctx.period.text,
      examText:ctx.exam.text,
      suppressSourceOutside:true
    });
    runtime.lastPlan = plan;
    return plan;
  }

  function fillCurrent(saveAfter = false) {
    const plan = prepareCurrentPlan();
    if (!plan) return null;
    const result = applyPlan(plan);
    setStatus(`تمت تعبئة ${result.filledCells} خلية لعدد ${result.filledStudents} طالب. ${saveAfter ? 'جاري الحفظ...' : 'راجع القيم ثم احفظ من نور أو استخدم زر الحفظ.'}`, 'good');
    renderSinglePreview(plan, result);
    // بعد التعبئة نحسب المستوى فوراً حتى يرى المعلم النسبة والتقدير مباشرة،
    // ونحفظ لقطة الصفحة لتجميع التقرير إذا كان الفصل موزعاً على أكثر من صفحة.
    if (result.filledCells > 0) analyzeCurrentPage({ persist:true, paint:true, quiet:true });
    if (saveAfter && result.filledCells > 0) {
      const btn = document.getElementById('ctl00_PlaceHolderMain_btnSave');
      if (btn) setTimeout(() => btn.click(), 250);
      else setStatus('تمت التعبئة لكن لم أجد زر حفظ نور.', 'warn');
    }
    return { plan, result };
  }

  // ---------- All-classes state machine ----------

  function addReportResult(result) {
    const report = loadReport();
    report.taskResults.push(result);
    saveReport(report);
    return report.taskResults.length - 1;
  }

  function updateReportResult(index, patch) {
    const report = loadReport();
    if (report.taskResults[index]) Object.assign(report.taskResults[index], patch);
    saveReport(report);
  }


  function issueKeyForReport(i) {
    return [i.type || '', normalizeStudentId(i.noorId || i.sourceId || ''), normalizeName(i.studentName || ''), i.gradeLabel || '', i.message || '', i.source || ''].join('|');
  }

  function mergeIssueLists(a = [], b = []) {
    const map = new Map();
    [...a, ...b].forEach(i => {
      const key = issueKeyForReport(i);
      if (!map.has(key)) map.set(key, i);
    });
    return [...map.values()];
  }

  function mergeTaskReportPage(run, task, plan, fillResult = null, status = 'processing') {
    const report = loadReport();
    let index = Number(run.taskReportIndex ?? -1);
    let row = index >= 0 ? report.taskResults[index] : null;

    if (!row || row.taskId !== task.id) {
      row = taskResultFromPlan(task, plan, fillResult, status);
      row.sourceOutside = 0;
      row.pagesProcessed = 1;
      row.pagesNeedingSave = fillResult?.filledCells ? 1 : 0;
      row.pagesSaved = 0;
      row.pageNumbers = [Number(run.pageNumber || 1)];
      row.issues = mergeIssueLists([], plan.issues.filter(i => i.type !== 'source_outside'));
      report.taskResults.push(row);
      index = report.taskResults.length - 1;
    } else {
      row.sourceLabels = unique([...(row.sourceLabels || []), ...plan.groups.map(g => `${g.fileName} / ${g.sheetName}`)]);
      row.noorStudents = Number(row.noorStudents || 0) + plan.grid.students.length;
      row.sourceRows = Math.max(Number(row.sourceRows || 0), plan.candidates.length);
      row.matchedById = Number(row.matchedById || 0) + plan.matchedById;
      row.matchedByName = Number(row.matchedByName || 0) + plan.matchedByName;
      row.unmatchedNoor = Number(row.unmatchedNoor || 0) + plan.unmatchedNoor;
      row.fillableStudents = Number(row.fillableStudents || 0) + plan.fillableStudents;
      row.fillableCells = Number(row.fillableCells || 0) + plan.fillableCells;
      row.filledStudents = Number(row.filledStudents || 0) + Number(fillResult?.filledStudents || 0);
      row.filledCells = Number(row.filledCells || 0) + Number(fillResult?.filledCells || 0);
      row.pagesProcessed = Number(row.pagesProcessed || 0) + 1;
      row.pagesNeedingSave = Number(row.pagesNeedingSave || 0) + (fillResult?.filledCells ? 1 : 0);
      row.pageNumbers = unique([...(row.pageNumbers || []), Number(run.pageNumber || 1)]).sort((a,b)=>a-b);
      row.issues = mergeIssueLists(row.issues || [], plan.issues.filter(i => i.type !== 'source_outside'));
      row.status = status;
    }

    report.taskResults[index] = row;
    saveReport(report);

    run.taskReportIndex = index;
    run.pendingResultIndex = index;
    run.taskPagesProcessed = Number(run.taskPagesProcessed || 0) + 1;
    if (fillResult?.filledCells) run.taskPagesNeedingSave = Number(run.taskPagesNeedingSave || 0) + 1;
    run.taskUsedCandidateIds = unique([...(run.taskUsedCandidateIds || []), ...(plan.usedCandidateIds || [])]);
    saveRun(run);
    return index;
  }

  function markCurrentPageSaveResult(run, errors = []) {
    const report = loadReport();
    const index = Number(run.taskReportIndex ?? -1);
    const row = index >= 0 ? report.taskResults[index] : null;
    if (!row) return;

    if (!errors.length) {
      run.taskPagesSaved = Number(run.taskPagesSaved || 0) + 1;
      row.pagesSaved = Number(row.pagesSaved || 0) + 1;
      row.status = 'page-saved';
    } else {
      run.taskSaveWarnings = unique([...(run.taskSaveWarnings || []), ...errors]);
      row.saveMessages = unique([...(row.saveMessages || []), ...errors]);
      row.status = 'save-warning';
    }
    report.taskResults[index] = row;
    saveReport(report);
    saveRun(run);
  }

  function finalizeCurrentTask(run, task, session, groups) {
    const report = loadReport();
    const index = Number(run.taskReportIndex ?? -1);
    const row = index >= 0 ? report.taskResults[index] : null;

    if (row) {
      const used = new Set(run.taskUsedCandidateIds || []);
      const candidates = sourceCandidates(session, groups);
      const outside = candidates.filter(c => !used.has(c.candidateId));
      const outsideIssues = outside.map(c => issue('source_outside', null, '🔵 موجود في الملف ولم يوجد ضمن طلاب هذا الفصل', 'info', {
        studentName:c.name,
        sourceId:c.rawId,
        source:`${c.fileName} / ${c.sheetName}`
      }));

      row.sourceOutside = outside.length;
      row.issues = mergeIssueLists(row.issues || [], outsideIssues);
      row.pagesProcessed = Number(run.taskPagesProcessed || row.pagesProcessed || 1);
      row.pagesNeedingSave = Number(run.taskPagesNeedingSave || row.pagesNeedingSave || 0);
      row.pagesSaved = Number(run.taskPagesSaved || row.pagesSaved || 0);
      row.saveMessages = unique([...(row.saveMessages || []), ...(run.taskSaveWarnings || [])]);

      if (run.mode === 'preview') {
        row.status = 'preview';
        row.saved = false;
      } else if (!row.pagesNeedingSave) {
        row.status = 'no-fill';
        row.saved = false;
      } else if (row.pagesSaved === row.pagesNeedingSave && !(row.saveMessages || []).length) {
        row.status = 'saved';
        row.saved = true;
      } else {
        row.status = 'save-warning';
        row.saved = false;
      }

      report.taskResults[index] = row;
      saveReport(report);
    }

    advanceTask(run);
  }

  function resetReport(mode) {
    const report = defaultReport();
    report.startedAt = nowIso();
    report.mode = mode;
    saveReport(report);
  }

  function finishRun(message = 'اكتمل التنفيذ') {
    const run = loadRun();
    run.active = false;
    run.paused = false;
    run.completed = true;
    run.finishedAt = nowIso();
    run.stage = 'done';
    run.lastMessage = message;
    saveRun(run);
    const report = loadReport();
    report.finishedAt = nowIso();
    saveReport(report);
    setStatus(message, 'good');
    const ui = loadUi(); ui.tab = 'report'; saveUi(ui); renderAll();
  }

  function startAllRun() {
    setStatus('الرصد الجماعي غير مفعّل في هذه النسخة الاختبارية؛ راجع خطة الفصول.', 'warn');
    return false;
  }

  function startCurrentClassRun() {
    return startCurrentClassWorkflow();
  }

  function currentTask(run) {
    return run.tasks[run.taskIndex] || null;
  }

  function waitOrSkip(run, key, message, maxAttempts = 5) {
    if (run.waitKey === key) run.waitAttempts += 1;
    else { run.waitKey = key; run.waitAttempts = 1; }
    run.lastMessage = `${message} (${run.waitAttempts}/${maxAttempts})`;
    saveRun(run);
    if (run.waitAttempts >= maxAttempts) return false;
    scheduleRun(550);
    return true;
  }

  function clearRunWait(run) {
    run.waitKey = '';
    run.waitAttempts = 0;
  }

  function ensureSelectForRun(run, id, value, label) {
    const el = document.getElementById(id);
    if (!el) return { ready:false, missing:true };
    if (String(el.value ?? '') === String(value)) return { ready:true };
    if (el.disabled) return { ready:false, blocked:true };
    const opt = [...el.options].find(o => String(o.value ?? '') === String(value));
    if (!opt) return { ready:false, missing:true };
    run.lastMessage = `اختيار ${label}: ${clean(opt.textContent)}`;
    saveRun(run);
    el.value = opt.value;
    el.dispatchEvent(new Event('change', { bubbles:true }));
    return { ready:false, changed:true };
  }

  function findRadioTarget(group, targetValue, targetText) {
    return group.options.find(o => String(o.value) === String(targetValue) && normalizeName(o.text) === normalizeName(targetText)) ||
      group.options.find(o => normalizeName(o.text) === normalizeName(targetText)) ||
      group.options.find(o => String(o.value) === String(targetValue));
  }

  function ensureRadioForRun(run, suffix, kind, targetValue, targetText, label) {
    const group = radioGroupBySuffix(suffix, kind);
    if (!group.inputs.length) return { ready:false, missing:true };
    const target = findRadioTarget(group, targetValue, targetText);
    if (!target) return { ready:false, missing:true };
    if (target.checked) return { ready:true };
    if (target.disabled) {
      if (group.valid.length === 1 && normalizeName(group.valid[0].text) === normalizeName(target.text)) return { ready:true, locked:true };
      return { ready:false, blocked:true };
    }
    run.lastMessage = `اختيار ${label}: ${target.text}`;
    saveRun(run);
    activateRadioReliable(target.element);
    return { ready:false, changed:true };
  }

  function ensureSpecialtyForRun(run) {
    const el = document.getElementById('ctl00_PlaceHolderMain_ddlSpecialty');
    if (!el) return { ready:false, missing:true };
    const valid = [...el.options].filter(o => !optionIsPlaceholder(clean(o.textContent), String(o.value ?? ''), 'specialty'));
    const current = el.options[el.selectedIndex];
    if (current && !optionIsPlaceholder(clean(current.textContent), String(current.value ?? ''), 'specialty')) return { ready:true };
    if (valid.length === 1 && !el.disabled) {
      run.lastMessage = `اختيار القسم: ${clean(valid[0].textContent)}`;
      saveRun(run);
      el.value = valid[0].value;
      el.dispatchEvent(new Event('change', { bubbles:true }));
      return { ready:false, changed:true };
    }
    return { ready:false, blocked:true };
  }

  function skipCurrentTask(run, reason, status = 'skipped') {
    const task = currentTask(run);
    if (!task) return finishRun();

    const errIssue = { type:'task_error', severity:'error', studentName:'', noorId:'', sourceId:'', message:`🔴 ${reason}`, gradeLabel:'', source:'' };
    const report = loadReport();
    const idx = Number(run.taskReportIndex ?? -1);

    if (idx >= 0 && report.taskResults[idx] && report.taskResults[idx].taskId === task.id) {
      report.taskResults[idx].status = status;
      report.taskResults[idx].saved = false;
      report.taskResults[idx].issues = mergeIssueLists(report.taskResults[idx].issues || [], [errIssue]);
      saveReport(report);
    } else {
      report.taskResults.push({
        taskId:task.id,
        classText:task.classText,
        sectionText:task.sectionText,
        pathLabel:`${task.classText} — الفصل ${task.sectionText}`,
        sourceLabels:[],
        noorStudents:0,
        sourceRows:0,
        matchedById:0,
        matchedByName:0,
        unmatchedNoor:0,
        sourceOutside:0,
        fillableStudents:0,
        fillableCells:0,
        filledStudents:0,
        filledCells:0,
        pagesProcessed:Number(run.taskPagesProcessed || 0),
        pagesNeedingSave:Number(run.taskPagesNeedingSave || 0),
        pagesSaved:Number(run.taskPagesSaved || 0),
        saved:false,
        status,
        issues:[errIssue],
        capturedAt:nowIso()
      });
      saveReport(report);
    }

    run.lastMessage = `تم تجاوز ${task.classText} / ${task.sectionText}: ${reason}`;
    advanceTask(run);
  }

  function advanceTask(run) {
    run.taskIndex += 1;
    run.stage = 'navigate';
    run.pendingResultIndex = -1;
    run.pageNumber = 1;
    run.taskReportIndex = -1;
    run.taskUsedCandidateIds = [];
    run.taskPagesProcessed = 0;
    run.taskPagesNeedingSave = 0;
    run.taskPagesSaved = 0;
    run.taskSaveWarnings = [];
    clearRunWait(run);
    saveRun(run);
    if (run.taskIndex >= run.tasks.length) finishRun();
    else scheduleRun(250);
  }

  function collectPostSaveErrors() {
    const selectors = [
      '[class*="validation" i]', '[id*="validation" i]',
      '[class*="error" i]', '[id*="error" i]'
    ];
    const texts = [];
    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        if (!visible(el)) return;
        const t = clean(el.innerText || el.textContent);
        if (!t || t.length > 350) return;
        if (/حقول إجبارية/.test(t) && t.length < 40) return;
        if (/خطأ|غير صحيح|غير صالحة|تجاوز|يجب|لا يمكن|فشل/i.test(t)) texts.push(t);
      });
    });
    return unique(texts).slice(0, 8);
  }

  function clickSearchForRun(run, stage = 'awaitSearch') {
    diagRecord('run-search-requested', { stage, taskIndex:Number(run?.taskIndex || 0), pageNumber:Number(run?.pageNumber || 1) });
    const task = currentTask(run);
    const searchBtn = document.getElementById('ctl00_PlaceHolderMain_btnSearch');
    if (!searchBtn) return false;

    // مهم: زر البحث في نور من نوع submit، و WebForm_DoPostBackWithOptions في onclick
    // يعتمد على الإرسال الافتراضي للزر. استدعاء الدالة وحدها لا يضمن إرسال النموذج.
    // لذلك نستخدم النقر الأصلي على زر نور نفسه بدلاً من محاكاة PostBack ناقص.
    run.stage = stage;
    if (stage === 'awaitSearch') run.pageNumber = 1;
    run.lastMessage = stage === 'awaitRestore'
      ? `إعادة عرض جدول الفصل بعد الحفظ: ${task?.classText || ''} — الفصل ${task?.sectionText || ''}`
      : `بحث نور: ${task?.classText || ''} — الفصل ${task?.sectionText || ''}`;
    saveRun(run);

    let submitted = false;
    try {
      diagRecord('run-search-before-click', { control:searchBtn.id || searchBtn.name || '' });
      searchBtn.click();
      submitted = true;
      diagRecord('run-search-after-click');
    } catch (err) {
      console.warn('[M85 Noor] native search click failed', err);
    }
    if (!submitted) return false;

    // إذا حدث انتقال ناجح تُلغى هذه المهلة مع الصفحة القديمة. بقاؤها يعني أن نور
    // لم ينتقل غالباً بسبب تحقق/رسالة داخل الصفحة أو مشكلة في الطلب.
    setTimeout(() => {
      const r = loadRun();
      if (r.active && !r.paused && r.stage === stage && r.taskIndex === run.taskIndex) {
        r.paused = true;
        r.stage = stage === 'awaitRestore' ? 'retryRestore' : 'retrySearch';
        const validation = collectPostSaveErrors();
        r.lastMessage = validation.length
          ? `منع نور الانتقال أثناء البحث: ${validation[0]}`
          : 'لم ينتقل نور بعد الضغط على «ابحث» خلال 45 ثانية. راجع الصفحة ثم اضغط استئناف لإعادة المحاولة.';
        saveRun(r);
        setStatus(r.lastMessage, 'warn');
        renderAll();
      }
    }, 45000);
    return true;
  }

  function clickSaveForRun(run) {
    diagRecord('run-save-requested', { taskIndex:Number(run?.taskIndex || 0), pageNumber:Number(run?.pageNumber || 1) });
    const task = currentTask(run);
    const saveBtn = document.getElementById('ctl00_PlaceHolderMain_btnSave');
    if (!saveBtn) return false;
    run.stage = 'awaitSave';
    run.lastMessage = `حفظ ${task?.classText || ''} — الفصل ${task?.sectionText || ''}`;
    saveRun(run);
    diagRecord('run-save-before-click', { control:saveBtn.id || saveBtn.name || '' });
    saveBtn.click();
    diagRecord('run-save-after-click');

    // إذا منع تحقق نور الإرسال فلن يحدث reload. بعد مهلة نوقف العملية ونسمح بإعادة المحاولة.
    setTimeout(() => {
      const r = loadRun();
      if (r.active && !r.paused && r.stage === 'awaitSave' && r.taskIndex === run.taskIndex) {
        r.paused = true;
        r.stage = 'retrySave';
        r.lastMessage = 'لم يبدأ/يكتمل حفظ نور خلال 60 ثانية. راجع رسائل نور ثم اضغط استئناف إذا لزم.';
        saveRun(r);
        setStatus(r.lastMessage, 'warn');
        renderAll();
      }
    }, 60000);
    return true;
  }


  function taskGroups(session, task) {
    const allGroups = deriveSourceGroups(session);
    return task.groupIds.map(id => allGroups.find(g => g.id === id)).filter(Boolean);
  }

  function continueOrFinishTaskPages(run, task, session, groups, saveCurrentPage = false) {
    if (hasNextGridPage(run)) {
      const nextPage = Number(run.pageNumber || 1) + 1;
      if (goToGridPage(run, nextPage, saveCurrentPage)) return true;
      run.taskSaveWarnings = unique([...(run.taskSaveWarnings || []), `تعذر الانتقال إلى الصفحة ${nextPage}`]);
    }
    if (saveCurrentPage) {
      // الصفحة الأخيرة تُحفظ بزر نور العادي؛ بعد الحفظ ننهي الفصل أو نعيد عرضه في الوضع المفرد.
      run.lastMessage = `تمت تعبئة الصفحة الأخيرة ${run.pageNumber || 1}; جاري حفظ الفصل.`;
      saveRun(run);
      if (clickSaveForRun(run)) return true;
      run.taskSaveWarnings = unique([...(run.taskSaveWarnings || []), 'تعذر العثور على زر حفظ نور في الصفحة الأخيرة']);
    }
    finalizeCurrentTask(run, task, session, groups);
    return true;
  }

  function processCurrentGridPage(run, task) {
    diagRecord('process-grid-page-enter', { pageNumber:Number(run?.pageNumber || 1), taskIndex:Number(run?.taskIndex || 0) });
    const session = loadSession();
    const grid = detectNoorGrid();
    runtime.grid = grid;

    if (!grid) {
      const key = `${task.id}:grid:p${run.pageNumber || 1}`;
      if (waitOrSkip(run, key, `انتظار جدول الدرجات — الصفحة ${run.pageNumber || 1}`, 8)) return;
      skipCurrentTask(run, `لم يظهر جدول درجات في الصفحة ${run.pageNumber || 1}`);
      return;
    }

    clearRunWait(run);
    const groups = taskGroups(session, task);
    const ready = mappingsReadyForGroups(session, grid, groups);
    if (!ready.ok) {
      run.paused = true;
      run.stage = 'mapping';
      run.lastMessage = `توقف مؤقتاً في الصفحة ${run.pageNumber || 1}: اربط أعمدة الملف بالأعمدة التي اكتشفها نور ثم اضغط استئناف.`;
      saveRun(run);
      const ui = loadUi(); ui.tab = 'setup'; saveUi(ui);
      setStatus(run.lastMessage, 'warn');
      renderAll();
      return;
    }

    const plan = buildFillPlan(session, grid, groups, {
      classText:task.classText,
      sectionText:task.sectionText,
      courseText:run.courseText,
      periodText:run.periodText,
      examText:run.examText,
      suppressSourceOutside:true,
      pageNumber:Number(run.pageNumber || 1)
    });
    runtime.lastPlan = plan;

    if (run.mode === 'preview') {
      mergeTaskReportPage(run, task, plan, null, 'previewing');
      run.lastMessage = `تمت معاينة الصفحة ${run.pageNumber || 1} من ${task.classText} — الفصل ${task.sectionText}`;
      saveRun(run);
      continueOrFinishTaskPages(run, task, session, groups);
      return;
    }

    diagRecord('apply-plan-before', { fillableStudents:Number(plan.fillableStudents || 0), fillableCells:Number(plan.fillableCells || 0) });
    const fill = applyPlan(plan);
    diagRecord('apply-plan-after', { filledStudents:Number(fill.filledStudents || 0), filledCells:Number(fill.filledCells || 0) });
    mergeTaskReportPage(run, task, plan, fill, fill.filledCells ? 'saving' : 'no-fill-page');

    if (!fill.filledCells) {
      run.lastMessage = `الصفحة ${run.pageNumber || 1}: لا توجد خلايا تحتاج تعبئة؛ الانتقال للصفحة التالية إن وجدت.`;
      saveRun(run);
      continueOrFinishTaskPages(run, task, session, groups, false);
      return;
    }

    // إذا كان للفصل صفحة أخرى فلا نضغط «حفظ» أولاً لأن نور بعد الحفظ قد يعيد
    // الجدول بلا خانات ديناميكية. بدلاً من ذلك نستخدم انتقال الصفحات نفسه، وهو في نور
    // مصمم لحفظ الصفحة الحالية ثم فتح الصفحة التالية.
    run.lastMessage = hasNextGridPage(run)
      ? `تمت تعبئة الصفحة ${run.pageNumber || 1}; حفظها والانتقال للصفحة التالية.`
      : `تمت تعبئة الصفحة الأخيرة ${run.pageNumber || 1}; جاري حفظ الفصل.`;
    saveRun(run);
    continueOrFinishTaskPages(run, task, session, groups, true);
  }

  async function runTick() {
    if (runtimeBusy) return;
    runtimeBusy = true;
    try {
      const run = loadRun();
      if (!run.active || run.paused || run.completed) return;
      const task = currentTask(run);
      if (!task) { finishRun(); return; }

      if (run.stage === 'retrySearch') {
        if (!clickSearchForRun(run)) {
          run.paused = true;
          run.lastMessage = 'لم أجد زر البحث لإعادة المحاولة.';
          saveRun(run);
        }
        return;
      }

      if (run.stage === 'retrySave') {
        if (!clickSaveForRun(run)) {
          run.paused = true;
          run.lastMessage = 'لم أجد زر الحفظ لإعادة المحاولة.';
          saveRun(run);
        }
        return;
      }

      if (run.stage === 'retryPage') {
        if (!goToGridPage(run, run.pageNumber || 1, false)) {
          run.paused = true;
          run.lastMessage = `لم أجد رابط الصفحة ${run.pageNumber || 1} لإعادة المحاولة.`;
          saveRun(run);
        }
        return;
      }

      if (run.stage === 'retryPageSave') {
        if (!goToGridPage(run, run.pageNumber || 1, true)) {
          run.paused = true;
          run.lastMessage = `لم أجد رابط الصفحة ${run.pageNumber || 1} لإعادة محاولة الحفظ والانتقال.`;
          saveRun(run);
        }
        return;
      }

      if (run.stage === 'retryRestore') {
        if (!clickSearchForRun(run, 'awaitRestore')) {
          run.paused = true;
          run.lastMessage = 'لم أجد زر البحث لإعادة عرض الجدول.';
          saveRun(run);
        }
        return;
      }

      if (run.stage === 'awaitSave') {
        const session = loadSession();
        const groups = taskGroups(session, task);
        const errs = collectPostSaveErrors();
        markCurrentPageSaveResult(run, errs);
        if (run.scope === 'single') {
          run.lastMessage = 'تم حفظ الفصل؛ جاري إعادة عرض الجدول بخاناته.';
          saveRun(run);
          if (!clickSearchForRun(run, 'awaitRestore')) {
            finalizeCurrentTask(run, task, session, groups);
          }
        } else {
          finalizeCurrentTask(run, task, session, groups);
        }
        return;
      }

      if (run.stage === 'awaitRestore') {
        const session = loadSession();
        const groups = taskGroups(session, task);
        finalizeCurrentTask(run, task, session, groups);
        return;
      }

      if (run.stage === 'awaitPageSave') {
        // الوصول للصفحة التالية يعني أن PostBack الخاص بالتنقل نجح؛ نور استخدم
        // البيانات التي جمعها CheckAndCollectData من الصفحة السابقة.
        markCurrentPageSaveResult(run, collectPostSaveErrors());
        processCurrentGridPage(run, task);
        return;
      }

      if (run.stage === 'awaitSearch' || run.stage === 'awaitPage') {
        processCurrentGridPage(run, task);
        return;
      }

      // Navigation stage: year -> semester -> class -> specialty -> section -> course -> period -> exam -> search.
      const steps = [
        () => ensureSelectForRun(run, 'ctl00_PlaceHolderMain_ddlAcademicYear', run.academicYearValue, 'السنة الدراسية'),
        () => ensureSelectForRun(run, 'ctl00_PlaceHolderMain_ddlSemesterCode', run.semesterValue, 'الفصل الدراسي'),
        () => ensureSelectForRun(run, 'ctl00_PlaceHolderMain_ddlClass', task.classValue, 'الصف'),
        () => ensureSpecialtyForRun(run),
        () => ensureRadioForRun(run, '$rblSection', 'section', task.sectionText, task.sectionText, 'الفصل'),
        () => ensureRadioForRun(run, '$rblCourse', 'course', run.courseValue, run.courseText, 'المادة'),
        () => ensureRadioForRun(run, '$rblPeriod', 'period', run.periodValue, run.periodText, 'الفترة'),
        () => ensureRadioForRun(run, '$rblExam', 'exam', run.examValue, run.examText, 'الاختبار')
      ];

      for (let i = 0; i < steps.length; i++) {
        const res = steps[i]();
        if (res.ready) { clearRunWait(run); continue; }
        if (res.changed) { clearRunWait(run); saveRun(run); scheduleRun(650); return; }
        const key = `${task.id}:step:${i}`;
        if (res.missing) {
          if (waitOrSkip(run, key, `انتظار ظهور ${['السنة','الفصل الدراسي','الصف','القسم','الفصل','المادة','الفترة','الاختبار'][i]}`)) return;
          skipCurrentTask(run, `لم يتوفر ${['السنة','الفصل الدراسي','الصف','القسم','الفصل','المادة','الفترة','الاختبار'][i]} المطلوب`);
          return;
        }
        if (res.blocked) {
          skipCurrentTask(run, `تعذر اختيار ${['السنة','الفصل الدراسي','الصف','القسم','الفصل','المادة','الفترة','الاختبار'][i]}`);
          return;
        }
      }

      clearRunWait(run);
      const searchBtn = document.getElementById('ctl00_PlaceHolderMain_btnSearch');
      if (!searchBtn) {
        if (waitOrSkip(run, `${task.id}:search`, 'انتظار زر البحث')) return;
        skipCurrentTask(run, 'زر البحث غير موجود');
        return;
      }
      clickSearchForRun(run);
    } catch (err) {
      console.error('[M85 Noor] runTick', err);
      const run = loadRun();
      run.paused = true;
      run.lastMessage = `توقف بسبب خطأ: ${err.message || err}`;
      saveRun(run);
      setStatus(run.lastMessage, 'bad');
    } finally {
      runtimeBusy = false;
    }
  }

  function scheduleRun(ms = 250) {
    clearTimeout(runtimeTimer);
    runtimeTimer = setTimeout(runTick, ms);
  }

  function pauseRun() {
    const run = loadRun();
    if (!run.active) return;
    run.paused = true;
    run.lastMessage = 'تم الإيقاف المؤقت.';
    saveRun(run);
    renderAll();
  }

  function resumeRun() {
    setStatus('لا يمكن استئناف التشغيل الجماعي القديم. افتح الفصل المطلوب وابدأ من الكشف الصحيح.', 'warn');
    return false;
  }

  function stopRun() {
    const run = loadRun();
    run.active = false;
    run.paused = false;
    run.completed = false;
    run.stage = 'stopped';
    run.finishedAt = nowIso();
    run.lastMessage = 'تم إيقاف العملية.';
    saveRun(run);
    setStatus('تم إيقاف إدخال الكل.', 'warn');
    renderAll();
  }

  // ---------- UI ----------

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${APP_ID} { direction:rtl; font-family:Tahoma,Arial,sans-serif; margin:16px 0; color:#18352f; --m85-accent:#087e70; }
      #${APP_ID} * { box-sizing:border-box; }
      #${APP_ID} .m85-card { border:1px solid #d7dde5; border-radius:12px; background:#fff; box-shadow:0 3px 14px rgba(15,23,42,.08); overflow:hidden; }
      #${APP_ID} .m85-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 15px; background:#eaf6f1; border-bottom:1px solid #cce6dd; border-inline-start:5px solid #087e70; }
      #${APP_ID} .m85-title { font-size:18px; font-weight:800; color:#164b40; }
      #${APP_ID} .m85-sub { font-size:11px; color:#64748b; margin-top:3px; }
      #${APP_ID} .m85-head-actions { display:flex; gap:6px; flex-wrap:wrap; }
      #${APP_ID} button { font-family:inherit; }
      #${APP_ID} button:focus-visible, #${APP_ID} select:focus-visible, #${APP_ID} input:focus-visible { outline:3px solid #72c9af; outline-offset:2px; }
      @media(max-width:720px){#${APP_ID} .m85-grid {grid-template-columns:repeat(2,minmax(0,1fr))} #${APP_ID} .m85-section-body{overflow-x:auto}}
      #${APP_ID} .m85-btn { border:0; border-radius:7px; padding:8px 11px; cursor:pointer; font-weight:700; font-size:12px; }
      #${APP_ID} .primary { background:#087e70; color:#fff; }
      #${APP_ID} .success { background:#198754; color:#fff; }
      #${APP_ID} .warn { background:#d97706; color:#fff; }
      #${APP_ID} .danger { background:#b91c1c; color:#fff; }
      #${APP_ID} .light { background:#eef2f7; color:#334155; border:1px solid #d6dde7; }
      #${APP_ID} .m85-body { padding:13px 15px 15px; }
      #${APP_ID}.collapsed .m85-body { display:none; }
      #${APP_ID} .m85-tabs { display:flex; gap:5px; flex-wrap:wrap; margin-bottom:12px; border-bottom:1px solid #e5e7eb; padding-bottom:8px; }
      #${APP_ID} .m85-tab { border:0; background:#f1f5f9; color:#475569; padding:7px 10px; border-radius:7px; cursor:pointer; font-weight:700; font-size:12px; }
      #${APP_ID} .m85-tab.active { background:#087e70; color:#fff; }
      #${APP_ID} .m85-pane { display:none; }
      #${APP_ID} .m85-pane.active { display:block; }
      #${APP_ID} .m85-status { margin:8px 0 12px; border-radius:8px; padding:8px 10px; font-size:12px; line-height:1.65; }
      #${APP_ID} .m85-status.info { background:#eff6ff; color:#1d4ed8; }
      #${APP_ID} .m85-status.good { background:#ecfdf5; color:#047857; }
      #${APP_ID} .m85-status.warn { background:#fffbeb; color:#a16207; }
      #${APP_ID} .m85-status.bad { background:#fef2f2; color:#b91c1c; }
      #${APP_ID} .m85-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin:8px 0; }
      #${APP_ID} .m85-stat { background:#f8fafc; border:1px solid #e5e7eb; border-radius:9px; padding:8px; text-align:center; }
      #${APP_ID} .m85-stat b { display:block; font-size:18px; color:#164b40; }
      #${APP_ID} .m85-stat span { font-size:10px; color:#64748b; }
      #${APP_ID} .m85-section { border:1px solid #e5e7eb; border-radius:10px; margin:9px 0; overflow:hidden; }
      #${APP_ID} .m85-section-title { padding:8px 10px; font-size:12px; font-weight:800; background:#f8fafc; border-bottom:1px solid #e5e7eb; }
      #${APP_ID} .m85-section-body { padding:9px 10px; }
      #${APP_ID} table { width:100%; border-collapse:collapse; font-size:11px; }
      #${APP_ID} th, #${APP_ID} td { border-bottom:1px solid #edf0f3; padding:6px 7px; text-align:right; vertical-align:middle; }
      #${APP_ID} th { background:#f8fafc; color:#475569; font-weight:800; }
      #${APP_ID} select, #${APP_ID} input[type="text"] { width:100%; min-height:30px; border:1px solid #cbd5e1; border-radius:6px; padding:4px 6px; background:#fff; color:#1f2937; font-family:inherit; font-size:11px; }
      #${APP_ID} input[type="file"] { font-size:12px; }
      #${APP_ID} .m85-inline { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
      #${APP_ID} .m85-note { font-size:11px; color:#64748b; line-height:1.7; }
      #${APP_ID} .m85-note.m85-ok { margin:8px 0; padding:8px 10px; border:1px solid #a7f3d0; border-radius:8px; background:#ecfdf5; color:#065f46; }
      #${APP_ID} .m85-note.m85-warn { margin:8px 0; padding:8px 10px; border:1px solid #fde68a; border-radius:8px; background:#fffbeb; color:#92400e; }
      #${APP_ID} .m85-btn:disabled { opacity:.5; cursor:not-allowed; }
      #${APP_ID} .m85-chip { display:inline-flex; padding:3px 7px; border-radius:999px; font-size:10px; background:#eef2f7; color:#475569; margin:2px; }
      #${APP_ID} .m85-runbar { display:flex; gap:8px; align-items:center; flex-wrap:wrap; padding:8px 10px; margin-bottom:10px; background:#f8fafc; border:1px solid #e5e7eb; border-radius:8px; font-size:11px; }
      #${APP_ID} .m85-problem { color:#b91c1c; font-weight:700; }
      #${APP_ID} .m85-ok { color:#047857; font-weight:700; }
      #${APP_ID} details summary { cursor:pointer; font-weight:700; color:#334155; }
      #${APP_ID} .m85-footer { margin-top:12px; padding-top:10px; border-top:1px solid #e5e7eb; font-size:10px; color:#94a3b8; text-align:center; line-height:1.7; }
      #${APP_ID} .m85-footer a { color:#64748b; text-decoration:none; }
      #${APP_ID} .m85-bars { display:flex; align-items:flex-end; justify-content:center; gap:10px; min-height:190px; padding:14px 8px 0; border-bottom:1px solid #cbd5e1; overflow-x:auto; }
      #${APP_ID} .m85-bar-item { min-width:64px; height:175px; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; text-align:center; }
      #${APP_ID} .m85-bar { width:36px; min-height:4px; border-radius:6px 6px 0 0; }
      #${APP_ID} .m85-bar-count { font-size:11px; font-weight:800; color:#334155; margin-bottom:3px; }
      #${APP_ID} .m85-bar-label { font-size:9px; color:#64748b; margin-top:4px; line-height:1.3; min-height:25px; }
      #${APP_ID} .m85-grade-pill { display:inline-flex; padding:2px 6px; border-radius:999px; font-size:9px; font-weight:800; border:1px solid currentColor; }
      #${APP_ID} .m85-main-action { width:100%; min-height:48px; font-size:15px; border-radius:10px; }
      #${APP_ID} .m85-filterbar { display:grid; grid-template-columns:minmax(220px,2fr) minmax(160px,1fr) auto; gap:8px; align-items:end; margin:10px 0; }
      #${APP_ID} .m85-step-summary { display:flex; align-items:center; gap:8px; justify-content:space-between; padding:9px 10px; cursor:pointer; font-weight:800; }
      #${APP_ID} .m85-step-ok { color:#047857; }
      #${APP_ID} .m85-step-warn { color:#a16207; }
      #${APP_ID} .m85-ready { padding:10px 12px; border-radius:9px; border:1px solid #a7f3d0; background:#ecfdf5; color:#065f46; line-height:1.75; margin-bottom:10px; }
      @media(max-width:900px){ #${APP_ID} .m85-filterbar{grid-template-columns:1fr;} }
      @media(max-width:900px){ #${APP_ID} .m85-grid{grid-template-columns:repeat(2,minmax(0,1fr));} #${APP_ID} table{font-size:10px;} }
    `;
    style.textContent += `
      #${APP_ID}{--m85-accent:#087c72;--m85-ink:#173e3a;--m85-line:#dce8e5;font-size:13px}
      #${APP_ID} .m85-card{border:1px solid var(--m85-line);border-radius:15px;box-shadow:0 6px 22px #153b3710}
      #${APP_ID} .m85-head{background:linear-gradient(110deg,#075e58,#087d72);border:0;color:white;padding:18px 21px}
      #${APP_ID} .m85-title{color:#fff;font-size:21px}#${APP_ID} .m85-sub{color:#e0f4ed;font-size:12px}
      #${APP_ID} .m85-head .m85-chip{background:#ffffff20;color:#fff;border:1px solid #ffffff4a}
      #${APP_ID} .m85-body{padding:16px 18px;background:#f8fbfa}
      #${APP_ID} .m85-tabs{gap:7px;border-bottom:1px solid var(--m85-line);padding:0 0 10px}
      #${APP_ID} .m85-tab{font-size:13px;padding:10px 16px;background:#e9f1ef;color:#365b55;border-radius:8px}
      #${APP_ID} .m85-tab.active{background:#087c72;color:#fff;box-shadow:0 2px 6px #087c7233}
      #${APP_ID} .m85-section{border-color:var(--m85-line);border-radius:12px;background:white;margin:12px 0}
      #${APP_ID} .m85-section-title{background:#f2f8f6;color:var(--m85-ink);font-size:14px;padding:12px 14px}
      #${APP_ID} .m85-section-body{padding:13px 14px}
      #${APP_ID} .m85-stat{text-align:right;background:white;border:1px solid var(--m85-line);border-radius:12px;padding:13px 14px;border-inline-start:3px solid #159384}
      #${APP_ID} .m85-stat b{font-size:23px;font-variant-numeric:tabular-nums}#${APP_ID} .m85-stat span{font-size:12px}
      #${APP_ID} .m85-btn{min-height:34px;border-radius:8px;font-size:12px}#${APP_ID} .m85-btn:hover:not(:disabled){filter:brightness(.96)}
      #${APP_ID} .m85-main-action{font-size:15px;min-height:48px;background:#087c72;color:white}
      #${APP_ID} select,#${APP_ID} input[type=text],#${APP_ID} input[type=number]{width:100%;min-height:36px;border:1px solid #cbded9;border-radius:7px;padding:6px 9px;font:inherit;background:white;color:#173e3a}
      #${APP_ID} .m85-filterbar{grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px}
      #${APP_ID} th,#${APP_ID} td{font-size:12px;padding:9px 8px}#${APP_ID} tbody tr:nth-child(even){background:#f8fbfa}
      #${APP_ID} .m85-grade-pill{border:0;background:#f1f6f4;padding:5px 9px;font-size:11px}
      #${APP_ID} .m85-table-wrap{overflow-x:auto}#${APP_ID} .m85-report-bar{height:8px;background:#e3eeeb;border-radius:5px;overflow:hidden;min-width:65px}
      #${APP_ID} .m85-report-bar i{display:block;height:100%;background:#0b8578;border-radius:5px}
      #${APP_ID} .m85-guide-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
      #${APP_ID} .m85-guide-item{padding:14px;border:1px solid #dce8e5;border-radius:10px;background:#fff;line-height:1.8}
      #${APP_ID} .m85-guide-item b{display:block;color:#087c72;font-size:14px;margin-bottom:4px}
      #${APP_ID} .m85-inv-group{border:1px solid #dbe7e4;border-radius:10px;margin:9px 0;overflow:hidden;background:white}
      #${APP_ID} .m85-inv-group>summary{cursor:pointer;padding:12px;background:#f0f7f5;font-weight:700;color:#164b40;list-style-position:inside}
      #${APP_ID} .m85-inv-body{padding:9px 12px}
      #${APP_ID} .m85-inv-row{border-bottom:1px solid #e4eeeb;padding:10px 4px}
      #${APP_ID} .m85-inv-row:last-child{border-bottom:0}
      #${APP_ID} .m85-inv-pill{display:inline-block;border-radius:20px;padding:4px 10px;background:#e6f0ed;color:#385a52;font-size:12px;white-space:normal}
      #${APP_ID} .m85-inv-pill.good{color:#096747;background:#d9f5e6}#${APP_ID} .m85-inv-pill.warn{color:#875716;background:#fff1d4}#${APP_ID} .m85-inv-pill.bad{color:#991b1b;background:#fee2e2}
      #${APP_ID} [data-inv-row][hidden],#${APP_ID} [data-inv-group][hidden]{display:none!important}
      #${APP_ID} .m85-inv-grade{border:1px solid #d7e5e1;border-radius:12px;background:#fff;margin:12px 0;overflow:hidden}
      #${APP_ID} .m85-inv-grade>summary{display:flex;gap:12px;align-items:center;justify-content:space-between;cursor:pointer;background:#eaf4f1;padding:11px 14px;color:#164b40;list-style:none}
      #${APP_ID} .m85-inv-grade>summary::before{content:"‹";font-size:18px;font-weight:bold}#${APP_ID} .m85-inv-grade[open]>summary::before{content:"⌄"}
      #${APP_ID} .m85-inv-grade-title{font-size:15px;font-weight:750;margin-inline-end:auto}
      #${APP_ID} .m85-inv-grade-progress{display:flex;gap:8px;align-items:center;color:#547069;font-size:12px}#${APP_ID} .m85-inv-grade-progress progress{width:74px;height:8px;accent-color:#087c72}
      #${APP_ID} .m85-inv-grade-body{padding:0 12px 10px}#${APP_ID} .m85-inv-section{padding:12px 0;border-bottom:1px solid #dae8e4}#${APP_ID} .m85-inv-section:last-child{border-bottom:0}
      #${APP_ID} .m85-inv-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;color:#174b42}#${APP_ID} .m85-inv-specialty{margin-inline-start:10px;color:#647a75;font-size:12px}#${APP_ID} .m85-inv-count{font-size:12px;color:#52706a}
      #${APP_ID} .m85-inv-table{overflow-x:auto;border:1px solid #e1ebe8;border-radius:8px}#${APP_ID} .m85-inv-line{display:grid;grid-template-columns:minmax(115px,1.1fr) minmax(90px,.8fr) minmax(125px,1.5fr) minmax(130px,1fr) minmax(105px,.9fr) 66px;align-items:center;gap:8px;padding:9px 10px;min-width:740px;list-style:none}
      #${APP_ID} .m85-inv-labels{font-size:11px;color:#58726d;background:#f3f7f6;font-weight:700}
      #${APP_ID} .m85-inv-result{border-top:1px solid #e3eeeb;color:#294640;font-size:12px}#${APP_ID} .m85-inv-result:nth-child(odd){background:#fafcfb}#${APP_ID} .m85-inv-result>summary{cursor:pointer}#${APP_ID} .m85-inv-result>summary::-webkit-details-marker{display:none}
      #${APP_ID} .m85-inv-course{font-weight:650}#${APP_ID} .m85-inv-coverage{font-variant-numeric:tabular-nums;color:#547069}#${APP_ID} .m85-inv-detail-label{color:#087c72;font-weight:700;text-align:center}#${APP_ID} .m85-inv-detail-label::after{content:" +"}#${APP_ID} .m85-inv-result[open] .m85-inv-detail-label::after{content:" −"}
      #${APP_ID} .m85-inv-result[open]>summary{background:#eaf4f1}#${APP_ID} .m85-inv-result-body{padding:8px 13px 12px;line-height:1.7;color:#344d47;background:#fff;border-top:1px solid #e1ebe8}
      #${APP_ID} .m85-inv-result-body p{margin:5px 0}#${APP_ID} .m85-inv-result-body details{margin:8px 0}
      @media(max-width:650px){#${APP_ID} .m85-body{padding:9px}#${APP_ID} .m85-head{padding:13px}#${APP_ID} .m85-tabs{gap:4px}#${APP_ID} .m85-tab{padding:8px 9px}}
    `;
    document.head.appendChild(style);
  }

  function mountApp() {
    if (document.getElementById(APP_ID)) return;
    installStyle();
    const root = document.createElement('div');
    root.id = APP_ID;
    root.innerHTML = '<div class="m85-card"><div class="m85-head"></div><div class="m85-body"></div></div>';

    const grid = document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
    const search = document.getElementById('ctl00_PlaceHolderMain_btnSearch');
    if (grid?.parentNode) grid.parentNode.insertBefore(root, grid);
    else if (search) {
      const table = search.closest('table');
      if (table?.parentNode) table.parentNode.insertBefore(root, table.nextSibling);
      else search.parentNode?.insertBefore(root, search.nextSibling);
    } else {
      document.forms[0]?.prepend(root);
    }

    root.addEventListener('click', handleClick);
    root.addEventListener('change', handleChange);
    root.addEventListener('input', handleInput);
    renderAll();
  }

  function renderHeader() {
    const root = document.getElementById(APP_ID);
    if (!root) return;
    const ui = loadUi();
    root.classList.toggle('collapsed', !!ui.collapsed);
    const head = root.querySelector('.m85-head');
    head.innerHTML = `
      <div>
        <div class="m85-title">مساعد نور <span class="m85-chip">M85 · ${VERSION}</span></div>
        <div class="m85-sub">استيراد · رصد · تحليل · تقارير</div>
      </div>
      <div class="m85-head-actions">
        <button class="m85-btn light" data-act="collapse">${ui.collapsed ? 'فتح' : 'طي'}</button>
      </div>`;
  }

  function renderRunBar() {
    // أزيل التشغيل الجماعي والحفظ الآلي في النسخة المبسطة.
  }

  function setupState() {
    const session = loadSession();
    const ctx = currentNoorContext();
    const catalog = loadCatalog();
    const filesOk = !!session.files?.length;
    const groups = deriveSourceGroups(session).filter(g => session.groupMappings[g.id]?.enabled !== false);
    const groupsOk = !!groups.length && groups.every(g => {
      const m = session.groupMappings[g.id] || {};
      return !!m.targetClassValue && !!clean(m.targetSectionText);
    });
    const selectionOk = !!ctx.academicYear.value && !!ctx.semester.value &&
      !optionIsPlaceholder(ctx.academicYear.text, ctx.academicYear.value, 'year') &&
      !optionIsPlaceholder(ctx.semester.text, ctx.semester.value, 'semester');
    const catalogOk = !!catalog.completed &&
      String(catalog.academicYearValue || '') === String(ctx.academicYear.value || '') &&
      String(catalog.semesterValue || '') === String(ctx.semester.value || '');
    const grid = detectNoorGrid();
    let columnsOk = false;
    if (grid) {
      const mappedGroups = currentMappedGroups(session, grid);
      columnsOk = !!mappedGroups.length && mappingsReadyForGroups(session, grid, mappedGroups).ok;
    }
    return { session, ctx, catalog, filesOk, groupsOk, selectionOk, catalogOk, grid, columnsOk };
  }

  function renderSetupPane() {
    const s = setupState();
    const stateLine = (ok, label) => `<span class="m85-chip ${ok ? 'm85-step-ok' : 'm85-step-warn'}">${ok ? '✓' : '○'} ${escapeHtml(label)}</span>`;
    const step = (n, title, ok, body, open=false) => `<details class="m85-section" ${(open || !ok) ? 'open' : ''}><summary class="m85-step-summary"><span>${n}) ${escapeHtml(title)}</span><span class="${ok?'m85-step-ok':'m85-step-warn'}">${ok?'مكتمل':'يحتاج إجراء'}</span></summary><div class="m85-section-body">${body}</div></details>`;
    return `
      <div class="m85-ready"><b>المعالج المبسّط:</b> أكمل الإعداد ثم راجع خطة الفصول. الإصدار التجريبي يعبئ الصفحة بعد التحقق؛ الحفظ من نور.</div>
      <div class="m85-inline" style="margin-bottom:10px">
        ${stateLine(s.selectionOk,'السنة والفصل الدراسي')}
        ${stateLine(s.catalogOk,'فصول نور')}
        ${stateLine(s.filesOk,'ملف الاستيراد')}
        ${stateLine(s.groupsOk,'ربط الصفوف والفصول')}
        ${stateLine(s.columnsOk,'ربط الأعمدة للجدول الحالي')}
      </div>
      ${step(1,'اختر السنة والفصل الدراسي ثم اكتشف فصول نور',s.selectionOk && s.catalogOk,renderAssignedPane(),!(s.selectionOk&&s.catalogOk))}
      ${step(2,'ارفع ملف الدرجات مرة واحدة',s.filesOk,renderImportPane(),!s.filesOk)}
      ${step(3,'راجع ربط أوراق الملف بالصفوف والفصول',s.groupsOk,renderGroupsPane(),s.filesOk&&!s.groupsOk)}
      ${step(4,'افتح جدول الدرجات واربط الأعمدة عند الحاجة',s.columnsOk,renderColumnsPane(),!!s.grid&&!s.columnsOk)}
      ${renderSmartTemplatePane()}
      ${renderTemplatePane()}
      ${renderBatchPlan()}
    `;
  }

  // ---------- Local, read-only roster templates / batch planning ----------
  function templateStore() {
    try {
      const value = safeJsonParse(sessionStorage.getItem(TEMPLATE_KEY) || 'null', null);
      return value && value.groups && typeof value.groups === 'object' ? value : {groups:{}};
    } catch (_) { return {groups:{}}; }
  }

  function captureTemplatePage() {
    const grid = detectNoorGrid();
    if (!grid) { setStatus('افتح كشف نور أولاً.', 'warn'); return null; }
    const meta = analysisContextMeta(grid);
    if (!meta.classValue || !meta.sectionValue || !meta.courseValue || !meta.periodValue ||
        !grid.gradeColumns.every(c=>Number.isFinite(c.max) && c.max>0)) {
      setStatus('تعذر تأكيد سياق الكشف أو حدود الدرجات؛ لم تُجمع الصفحة.', 'warn'); return null;
    }
    const page = currentGridPageNumber();
    const expected = unique([page,...pagerPages()]).sort((a,b)=>a-b);
    const store = templateStore();
    const key = analysisContextKey(meta);
    const group = store.groups[key] || {meta, columns:grid.gradeColumns.map(c=>({label:c.label,max:c.max})), expected:[],pages:{}};
    group.expected = unique([...group.expected,...expected]).sort((a,b)=>a-b);
    group.pages[page] = grid.students.map(s=>({id:String(s.rawId),name:String(s.name)}));
    store.groups[key] = group;
    try { sessionStorage.setItem(TEMPLATE_KEY,JSON.stringify(store)); }
    catch (_) { setStatus('تعذر حفظ القالب في التبويب.', 'bad'); return null; }
    setStatus(`تم جمع أسماء وهويات ${grid.students.length} طالب للصفحة ${page} في قالب فارغ. لم تُقرأ أو تُصدر درجاتهم في القالب.`, 'good');
    return store;
  }

  function templateGroupStatus(group) {
    const pages=Object.keys(group.pages || {}).map(Number).sort((a,b)=>a-b);
    const rows=Object.values(group.pages || {}).flat();
    const ids=new Set(rows.map(s=>String(s.id)));
    const missing=(group.expected || []).filter(p=>!pages.includes(p));
    return {pages,rows,missing,duplicate:ids.size!==rows.length};
  }

  function templateExportRows(group) {
    const status=templateGroupStatus(group);
    const seen=new Set();
    return [['السجل المدني','اسم الطالب','الصف','الفصل',...group.columns.map(c=>`${c.label} / ${c.max}`)],...status.rows
      .filter(s=>{if(seen.has(s.id))return false;seen.add(s.id);return true;})
      .sort((a,b)=>compareArabicNames(a.name,b.name))
      .map(s=>[String(s.id),s.name,group.meta.classText,group.meta.sectionText,...group.columns.map(()=>'')])];
  }

  function exportEmptyTemplate() {
    if (typeof XLSX === 'undefined') { setStatus('مكتبة Excel غير متاحة.', 'bad'); return; }
    const grid=detectNoorGrid();
    const store=grid ? captureTemplatePage() : templateStore();
    if (!store) return;
    const all=Object.values(store.groups);
    if (!all.length) { setStatus('اجمع صفحة واحدة على الأقل قبل تنزيل القالب.', 'warn'); return; }
    // A single workbook may represent one subject/context, even across grades.
    const active=grid ? analysisContextMeta(grid) : all[all.length-1].meta;
    const scopeKey=m=>[m.academicYearText,m.semesterText,m.courseText,m.periodText,m.examText].map(normalizeName).join('|');
    const groups=all.filter(g=>scopeKey(g.meta)===scopeKey(active));
    const incomplete=groups.filter(g=>{const x=templateGroupStatus(g);return x.missing.length || x.duplicate;});
    if (incomplete.some(g=>templateGroupStatus(g).duplicate)) { setStatus('توجد هوية مكررة بين صفحات قالب الفصل، راجع الصفحات المجموعة قبل التنزيل.', 'warn');return; }
    if (incomplete.length && !confirm(`القالب يضم ${groups.length} فصل/فصول، لكن بعض الصفحات لم تُجمع بعد. تنزيل قالب جزئي للطلاب الذين تم جمعهم فقط؟`)) return;
    const wb=XLSX.utils.book_new();
    const names=new Set();
    groups.forEach((group,i)=>{
      const data=templateExportRows(group);
      const ws=XLSX.utils.aoa_to_sheet(data);
      ws['!cols']=[{wch:17},{wch:37},{wch:24},{wch:12},...group.columns.map(()=>({wch:35}))];
      const base=`${group.meta.classText} - ${group.meta.sectionText}`.replace(/[\\/:?*\[\]]/g,' ').trim().slice(0,27)||`فصل ${i+1}`;
      let name=base, n=2; while(names.has(name))name=`${base.slice(0,27)} ${n++}`; names.add(name);
      XLSX.utils.book_append_sheet(wb,ws,name);
    });
    XLSX.writeFile(wb,`M85-Noor-Template-${incomplete.length?'partial':'collected'}-${new Date().toISOString().slice(0,10)}.xlsx`);
    setStatus(`تم إنشاء قالب ${incomplete.length?'جزئي':'للصفحات المجموعة'} من ${groups.length} فصل/فصول، وخانات الدرجات فارغة. لا يمثل بالضرورة جميع الفصول المسندة.`, 'good');
  }

  function renderTemplatePane() {
    const groups=Object.values(templateStore().groups);
    const rows=groups.map(g=>{const t=templateGroupStatus(g);return `<tr><td>${escapeHtml(g.meta.classText)} / ${escapeHtml(g.meta.sectionText)}</td><td>${escapeHtml(g.meta.courseText)}</td><td>${t.pages.join('، ')} / ${g.expected.length}</td><td>${t.rows.length}</td><td>${t.duplicate?'تكرار — راجع':t.missing.length?'جزئي':'الصفحات المعروفة مجمعة'}</td></tr>`;}).join('');
    return `<details class="m85-section"><summary class="m85-step-summary">قالب Excel فارغ من كشف نور</summary><div class="m85-section-body">
      <div class="m85-note">اجمع الصفحة الظاهرة ثم انتقل من نور بالطريقة المعتادة واجمع بقية الصفحات والفصول. القالب يتضمن الاسم والهوية والأعمدة المكتشفة فقط؛ لا يعبئ درجات. يحفظ الجمع في التبويب الحالي.</div>
      <div class="m85-inline"><button type="button" class="m85-btn light" data-act="capture-template">جمع الصفحة الحالية</button><button type="button" class="m85-btn primary" data-act="export-template">تنزيل القالب المجمع</button><button type="button" class="m85-btn light" data-act="clear-template">مسح الجمع</button></div>
      ${rows?`<table><thead><tr><th>الفصل</th><th>المادة</th><th>صفحات</th><th>طلاب</th><th>الحالة</th></tr></thead><tbody>${rows}</tbody></table>`:''}</div></details>`;
  }

  function batchPlanRows(session,grid) {
    const catalog=loadCatalog();
    const validCatalog=catalogMatchesCurrent(catalog);
    const seen=new Map();
    const groups=deriveSourceGroups(session).filter(g=>session.groupMappings[g.id]?.enabled!==false);
    for(const g of groups) {
      const m=session.groupMappings[g.id]||{};
      for(const c of sourceCandidates(session,[g])) {
        if(!c.id)continue;
        const t=`${m.targetClassValue||''}|${normalizeSection(m.targetSectionText)}`;
        if(!seen.has(c.id))seen.set(c.id,new Set());
        seen.get(c.id).add(t);
      }
    }
    return groups.map(g=>{
      const m=session.groupMappings[g.id]||{};
      const candidates=sourceCandidates(session,[g]);
      const ids=candidates.map(c=>c.id).filter(Boolean);
      const problems=[];
      if(!m.targetClassValue||!clean(m.targetSectionText))problems.push('ربط الفصل ناقص');
      if(validCatalog&&!catalog.items.some(i=>String(i.classValue)===String(m.targetClassValue)&&normalizeSection(i.sectionText)===normalizeSection(m.targetSectionText)))problems.push('غير موجود في قائمة الفصول المكتشفة');
      if(ids.length!==candidates.length)problems.push('هوية ناقصة/غير صالحة');
      if(new Set(ids).size!==ids.length)problems.push('هويات متكررة داخل المصدر');
      if(ids.some(id=>seen.get(id)?.size>1))problems.push('هوية مرتبطة بأكثر من فصل');
      let valid=0,blank=0,invalid=0,expected=0;
      if(grid){
        const schema=uniqueSchemas(session).find(x=>x.headerSig===g.headerSig);
        const map=schema && (session.gradeMappings[gradeMappingKey(grid.signature,g.headerSig)] || inferGradeMapping(grid,schema.headers));
        if(!mappingComplete(map,grid))problems.push('ربط الأعمدة غير مكتمل');
        else for(const candidate of candidates)for(const col of grid.gradeColumns){
          const h=map.grades[col.key];
          if(h===null||h==='__IGNORE__')continue;
          expected++;
          const raw=candidate.values[h];
          if(clean(raw)==='')blank++;
          else {const n=gradeNumber(raw);if(n===null||!Number.isFinite(col.max)||n>col.max)invalid++;else valid++;}
        }
        if(invalid)problems.push(`${invalid} درجة غير صالحة/حد مجهول`);
      } else problems.push('افتح كشف نور لفحص الأعمدة');
      return {label:g.label,target:`${m.targetClassText||'—'} / ${m.targetSectionText||'—'}`,students:candidates.length,valid,blank,invalid,expected,problems};
    });
  }

  function renderBatchPlan() {
    const session=loadSession(),grid=detectNoorGrid(),rows=batchPlanRows(session,grid);
    if(!rows.length)return '';
    return `<details class="m85-section"><summary class="m85-step-summary">خطة رصد جميع الفصول · ${rows.length} مصادر</summary><div class="m85-section-body">
      <div class="m85-note m85-warn">فحص محلي استرشادي على أعمدة الكشف الحالي. لا يعني تطابق أسماء الطلاب أو حدود الدرجات في بقية الفصول، ولا يرسل أي درجات إلى نور. افتح تبويب «الرصد الجماعي» لتحديد المادة والفترة والاختبار والفصول.</div>
      <table><thead><tr><th>المصدر</th><th>الفصل المستهدف</th><th>طلاب</th><th>درجات صالحة</th><th>فارغة</th><th>المراجعة</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.label)}</td><td>${escapeHtml(r.target)}</td><td>${r.students}</td><td>${r.valid}/${r.expected}</td><td>${r.blank}</td><td>${escapeHtml(r.problems.join('، ')||'اجتاز فحص الملف فقط')}</td></tr>`).join('')}</tbody></table>
      </div></details>`;
  }

  function renderEntryPane() {
    const session = loadSession();
    const grid = detectNoorGrid();
    runtime.grid = grid;
    const ctx = currentNoorContext();
    const flow = loadClassFlow();
    if (!grid) {
      const stored = latestAnalysisGroupForCurrentContext();
      const sum = analysisSummaryFromGroup(stored);
      return `<div class="m85-note m85-warn"><b>لا توجد خانات درجات ظاهرة الآن.</b><br>من نور اختر الصف والفصل والمادة والفترة ونوع الاختبار ثم اضغط «ابحث».</div>
        ${flow?.phase==='final-save' ? '<div class="m85-note">إذا كنت وصلت بعد طلب الحفظ، أعد البحث للتأكد من النتيجة.</div>' : ''}
        ${sum ? `<div class="m85-note m85-ok">يوجد تقرير محفوظ لهذا الفصل يضم ${sum.students.length} طالباً من الصفحات: ${sum.pages.join('، ')}. افتح تبويب «التقرير» لمراجعته.</div>` : ''}`;
    }

    const allGroups = deriveSourceGroups(session);
    const mappedGroups = currentMappedGroups(session, grid);
    const selectedGroup = session.settings.singleGroupId ? allGroups.find(g => g.id === session.settings.singleGroupId) : null;
    const effectiveGroups = selectedGroup ? [selectedGroup] : mappedGroups;
    const ready = effectiveGroups.length ? mappingsReadyForGroups(session, grid, effectiveGroups) : {ok:false};
    const groupOptions = `<option value="">— تلقائي حسب ربط الصف والفصل —</option>${allGroups.map(g => `<option value="${g.id}" ${session.settings.singleGroupId===g.id?'selected':''}>${escapeHtml(g.label)}</option>`).join('')}`;
    const analysis = analyzeNoorGrid(grid, {paint:true});
    if (analysis.ok) runtime.analysis = analysis;
    const currentPage = currentGridPageNumber();
    const allPages = unique([currentPage, ...pagerPages()]).sort((a,b)=>a-b);
    const gradeOptions = analysis.ok ? analysis.scale.bands.map(b => `<option value="${escapeHtml(b.label)}" ${loadUi().studentGradeFilter===b.label?'selected':''}>${escapeHtml(b.label)}</option>`).join('') : '';
    const ui = loadUi();
    const disabled = !effectiveGroups.length || !ready.ok ? 'disabled' : '';
    const reason = !effectiveGroups.length ? 'لا يوجد مصدر محدد أو مرتبط بهذا الصف والفصل.' : !ready.ok ? 'ربط أعمدة الدرجات غير مكتمل للمصدر المحدد.' : '';
    const pageSummary = allPages.length > 1 ? `${allPages.length} صفحات` : 'صفحة واحدة';

    setTimeout(applyCurrentStudentFilter, 0);
    return `
      <div class="m85-ready"><b>الكشف الحالي:</b> ${escapeHtml(ctx.class.text || '—')} / فصل ${escapeHtml(ctx.section.text || '—')} — <b>${escapeHtml(ctx.course.text || '—')}</b> — ${escapeHtml(ctx.period.text || '—')} — ${escapeHtml(ctx.exam.text || '—')}<br>
      تم اكتشاف <b>${grid.students.length}</b> طالباً في الصفحة الحالية، والفصل يظهر على ${pageSummary}. الرصد التجريبي يعبئ الصفحة للتحقق قبل الحفظ.</div>

      <div class="m85-section"><div class="m85-section-title">مصدر الفصل من ملف الاستيراد</div><div class="m85-section-body">
        <div class="m85-inline"><label>الفصل المصدر:</label><select style="max-width:460px" data-role="single-group">${groupOptions}</select></div>
        <div class="m85-note">اتركه على «تلقائي» إذا كان ربط أوراق الملف بالصفوف والفصول صحيحاً. ويمكنك اختيار ورقة/مجموعة محددة يدوياً عند الحاجة. الاختيار يبقى محفوظاً أثناء الانتقال بين صفحات الفصل.</div>
        ${selectedGroup ? `<div class="m85-note m85-ok">المصدر المحدد يدوياً: <b>${escapeHtml(selectedGroup.label)}</b></div>` : mappedGroups.length ? `<div class="m85-note m85-ok">المصدر التلقائي الحالي: <b>${mappedGroups.map(g=>escapeHtml(g.label)).join('، ')}</b></div>` : ''}
      </div></div>

      ${reason ? `<div class="m85-note m85-warn">${escapeHtml(reason)} افتح «الإعداد» لإكماله أو اختر «الفصل المصدر» أعلاه.</div>` : ''}
      <button class="m85-btn success m85-main-action" data-act="run-current-class" ${disabled}>تحقق ورصد الصفحة</button>
      <div class="m85-note">لا يُحفظ الرصد تلقائياً في الاختبار. استخدم زر نور الأصلي بعد مراجعة الدرجات.</div>
      ${renderTemplatePane()}
      ${renderBatchPlan()}

      <div class="m85-section"><div class="m85-section-title">البحث والتصفية داخل صفحة نور</div><div class="m85-section-body">
        <div class="m85-filterbar">
          <label>ابحث عن طالب بالاسم أو السجل<input type="text" data-role="student-search" value="${escapeHtml(ui.studentQuery || '')}" placeholder="اكتب الاسم أو رقم السجل..."></label>
          <label>التقدير<select data-role="student-grade-filter"><option value="">كل التقديرات</option>${gradeOptions}${analysis.ok?`<option value="غير مكتمل" ${ui.studentGradeFilter==='غير مكتمل'?'selected':''}>غير مكتمل</option>`:''}</select></label>
          <label>من نسبة %<input type="number" min="0" max="100" data-role="student-min" value="${escapeHtml(ui.studentMin)}" placeholder="0"></label><label>إلى نسبة %<input type="number" min="0" max="100" data-role="student-max" value="${escapeHtml(ui.studentMax)}" placeholder="100"></label><label>ترتيب قائمة التنقل<select data-role="student-sort">${sortOptions(ui.studentSort,true)}</select></label><div><span class="m85-chip" data-role="current-filter-count">${grid.students.length} من ${grid.students.length}</span><button type="button" class="m85-btn light" data-act="reset-student-filter">إعادة ضبط</button></div>
        </div>
        <div class="m85-note">التصفية تخفي الصفوف بصرياً فقط ولا تغيّر ترتيب أو بيانات نور. عند ظهور طالب واحد في البحث يتم إبراز صفه. ترتيب القائمة أدناه لا يغيّر تسلسل خانات نور.<div data-role="student-sort-list"></div></div>
      </div></div>

      <div class="m85-inline"><label>سلم التقدير</label><select style="max-width:340px" data-role="analysis-scale"><option value="auto" ${session.settings.analysisScale==='auto'?'selected':''}>تلقائي حسب الصف</option><option value="basic" ${session.settings.analysisScale==='basic'?'selected':''}>الثالث الابتدائي إلى الثالث المتوسط</option><option value="secondary" ${session.settings.analysisScale==='secondary'?'selected':''}>الثانوية</option></select><button type="button" class="m85-btn light" data-act="analyze-current">جمع تحليل الصفحة للتقرير</button></div>
      ${analysis.ok ? `<div class="m85-grid"><div class="m85-stat"><b>${analysis.average ?? '—'}%</b><span>متوسط الصفحة</span></div><div class="m85-stat"><b>${analysis.highest ?? '—'}%</b><span>أعلى نسبة</span></div><div class="m85-stat"><b>${analysis.completeCount}</b><span>مكتمل</span></div><div class="m85-stat"><b>${analysis.incompleteCount}</b><span>غير مكتمل</span></div></div>` : `<div class="m85-note m85-warn">${escapeHtml(analysis.message || 'سيظهر التحليل بعد اكتمال الدرجات.')}</div>`}
      ${runtime.lastPlan ? renderPlanSummary(runtime.lastPlan, runtime.lastFillResult) : ''}
    `;
  }

  function renderAll() {
    const root = document.getElementById(APP_ID);
    if (!root) return;
    renderHeader();
    if (root.classList.contains('collapsed')) return;
    const ui = loadUi();
    const body = root.querySelector('.m85-body');
    body.innerHTML = `
      <div class="m85-tabs">
        ${[['setup','الإعداد'],['preflight','الفحص الشامل'],['entry','الإدخال والتحليل'],['batch','الرصد الجماعي'],['report','التقارير'],['help','دليل الاستخدام']].map(([id,label]) => `<button class="m85-tab ${ui.tab===id?'active':''}" data-tab="${id}">${label}</button>`).join('')}
      </div>
      <div class="m85-status ${runtime.statusType || 'info'}" data-role="status">${escapeHtml(runtime.status || 'أكمل الإعداد، ثم استخدم «تحقق ورصد الصفحة».')}</div>
      <div class="m85-pane active" data-pane="${ui.tab}">${({preflight:renderPreflightPane,setup:renderSetupPane,entry:renderEntryPane,batch:renderBatchPane,report:renderReportPane,help:renderHelpPane}[ui.tab] || renderSetupPane)()}</div>
      <div class="m85-footer">© 2026 Mohammed Almalki (M0HM3D85) — <a href="https://x.com/M0HM3D85" target="_blank">X</a> · <a href="https://www.snapchat.com/add/M0HM3D85" target="_blank">Snapchat</a> · <a href="https://greasyfork.org/users/1636459" target="_blank">GreasyFork</a></div>
    `;
    setTimeout(() => { applyCurrentStudentFilter(); applyReportStudentFilter(); applyInvFilter(); }, 0);
  }

  function renderGuidePane() {
    const session = loadSession();
    const catalog = loadCatalog();
    const ctx = currentNoorContext();
    const sheets = allSheets(session);
    const groups = deriveSourceGroups(session);
    const enabledGroups = groups.filter(g => session.groupMappings[g.id]?.enabled !== false);
    const groupsReady = enabledGroups.length > 0 && enabledGroups.every(g => {
      const m = session.groupMappings[g.id];
      return !!(m && m.targetClassValue && clean(m.targetSectionText));
    });
    const grid = detectNoorGrid();
    const schemas = uniqueSchemas(session);
    let mapsReady = false;
    if (grid && schemas.length) {
      mapsReady = schemas.every(schema => mappingComplete(getOrCreateGradeMapping(session, grid, schema), grid));
    }
    const yearReady = !!ctx.academicYear.value && !optionIsPlaceholder(ctx.academicYear.text, ctx.academicYear.value);
    const semesterReady = !!ctx.semester.value && !optionIsPlaceholder(ctx.semester.text, ctx.semester.value);
    const catalogReady = catalogMatchesCurrent(catalog) && catalog.items.length > 0;
    const importReady = session.files.length > 0 && sheets.length > 0;

    const step = (n, title, ok, body, actionTab, actionLabel) => `
      <div class="m85-section">
        <div class="m85-section-title">${ok ? '✅' : '⬜'} الخطوة ${n}: ${title}</div>
        <div class="m85-section-body">
          <div class="m85-note">${body}</div>
          ${actionTab ? `<button class="m85-btn ${ok?'light':'primary'}" data-tab="${actionTab}">${actionLabel}</button>` : ''}
        </div>
      </div>`;

    return `
      <div class="m85-note m85-ok"><b>طريقة العمل:</b> هذه النسخة لا تنتقل بين الفصول ولا تحفظ الدرجات آلياً. أنت تتنقل وتحفظ من نور بالطريقة المعتادة، والسكربت يختص بالاستيراد والمطابقة وتعبئة الصفحة الظاهرة فقط.</div>
      ${step(1,'اختر السنة والفصل الدراسي',yearReady&&semesterReady, yearReady&&semesterReady ? `المحدد الآن: <b>${escapeHtml(ctx.academicYear.text)}</b> — <b>${escapeHtml(ctx.semester.text)}</b>.` : 'اختر السنة الدراسية والفصل الدراسي من قوائم نور الموجودة أعلى الصفحة أولاً.', 'assigned','فتح فصول نور')}
      ${step(2,'اكتشف الفصول المسندة',catalogReady, catalogReady ? `تم اكتشاف <b>${catalog.items.length}</b> فصل/فصول مسندة.` : 'بعد اختيار السنة والفصل الدراسي اضغط «اعتماد وبدء اكتشاف الفصول».', 'assigned', catalogReady?'مراجعة الفصول':'اكتشاف الفصول')}
      ${step(3,'ارفع ملف الدرجات مرة واحدة',importReady, importReady ? `محفوظ الآن: <b>${session.files.length}</b> ملف، <b>${sheets.length}</b> ورقة، <b>${sheets.reduce((n,s)=>n+s.rows.length,0)}</b> صف بيانات. لن تحتاج إعادة اختيار الملف عند الانتقال بين صفحات نور.` : 'ارفع Excel/CSV. بعد التحليل تُحفظ البيانات محلياً؛ ظهور خانة اختيار الملف فارغة بعد PostBack أمر طبيعي ولا يعني ضياع البيانات.', 'import', importReady?'مراجعة الاستيراد':'رفع الملف')}
      ${step(4,'راجع ربط الصفوف والفصول',groupsReady, groupsReady ? `الربط جاهز لعدد <b>${enabledGroups.length}</b> مصدر/مصادر.` : 'اربط كل ورقة أو مجموعة بالصف والفصل الصحيحين في نور.', 'groups','مراجعة الربط')}
      ${step(5,'افتح الفصل المطلوب في نور',!!grid, grid ? `الجدول ظاهر وفيه <b>${grid.students.length}</b> طالب و<b>${grid.gradeColumns.length}</b> عمود/أعمدة درجات مكتشفة.` : 'اختر الصف والفصل والمادة والفترة ونوع الاختبار من نور ثم اضغط «ابحث». إذا كان الفصل موزعاً على صفحتين، نفّذ هذه الخطوة لكل صفحة يدوياً.', 'columns', grid?'ربط الأعمدة':'بعد ظهور الجدول: ربط الأعمدة')}
      ${step(6,'راجع ربط أعمدة الدرجات',mapsReady, mapsReady ? 'ربط أعمدة الدرجات جاهز لهذه البنية.' : 'عند ظهور الجدول سيقترح السكربت ربط أعمدة نور بأعمدة الملف. راجعها واحفظ الربط مرة واحدة.', 'columns','مراجعة ربط الأعمدة')}
      ${step(7,'عاين ثم عبّئ الصفحة الحالية',false,'اضغط «معاينة الصفحة» ثم «تعبئة الصفحة الحالية». إذا ظهر للفصل صفحة ثانية سيظهر زر «حفظ ومتابعة للصفحة التالية»؛ يستخدم السكربت تنقل نور الأصلي ثم يؤكد رسالة الحفظ تلقائياً، يحفظ الصفحة الحالية، ثم يعبئ الصفحة التالية تلقائياً. في آخر صفحة فقط راجع القيم واضغط «حفظ» من نور.', 'fill','فتح التعبئة الحالية')}
      ${step(8,'حلّل مستوى الفصل',false,'يتم حفظ لقطة تحليل الصفحة تلقائياً عند استخدام زر «حفظ ومتابعة للصفحة التالية»، ويمكنك أيضاً الضغط «تحليل وتلوين الصفحة» يدوياً. بعد جمع صفحات الفصل افتح التقرير، وأدخل بيانات الإدارة والمدرسة والمعلم مرة واحدة ثم اطبع.', 'analysis','فتح تحليل المستوى')}
    `;
  }

  function renderAssignedPane() {
    const catalog = loadCatalog();
    const d = loadDiscovery();
    const ctx = currentNoorContext();
    const grouped = new Map();
    catalog.items.forEach(item => {
      const key = `${item.classValue}::${item.classText}`;
      if (!grouped.has(key)) grouped.set(key, { classValue:item.classValue, classText:item.classText, sections:[] });
      grouped.get(key).sections.push(item);
    });
    const rows = [...grouped.values()].map(g => {
      const secs = g.sections
        .slice()
        .sort((a,b) => Number(normalizeSection(a.sectionText)) - Number(normalizeSection(b.sectionText)))
        .map(x => `<span class="m85-chip">الفصل ${escapeHtml(x.sectionText)}</span>`).join(' ');
      return `<tr><td>${escapeHtml(g.classText)}</td><td>${secs || '—'}</td><td>${g.sections.length}</td></tr>`;
    }).join('');
    const sameContext = catalogMatchesCurrent(catalog);
    const selection = discoverySelectionReady();
    const progress = d.active
      ? `<div class="m85-note">⏳ ${escapeHtml(d.lastMessage || 'جارٍ اكتشاف الفصول...')} — ${Math.min(d.classIndex + 1, d.classOptions.length)}/${d.classOptions.length}</div>`
      : catalog.completed && sameContext
        ? `<div class="m85-note m85-ok">✅ تم اكتشاف الفصول المسندة للسنة والفصل الدراسي المعتمدين.</div>`
        : !selection.ok
          ? `<div class="m85-note m85-warn"><b>قبل البدء:</b> اختر السنة الدراسية ثم الفصل الدراسي من قوائم نور أعلى الصفحة. بعد ذلك ارجع هنا واضغط «اعتماد وبدء اكتشاف الفصول».</div>`
          : `<div class="m85-note"><b>جاهز للاكتشاف:</b> ${escapeHtml(ctx.academicYear.text)} — ${escapeHtml(ctx.semester.text)}. اضغط الزر التالي لاعتماد الاختيار وفحص الفصول المسندة.</div>`;
    const actionLabel = catalog.completed && sameContext ? 'إعادة اكتشاف الفصول' : 'اعتماد وبدء اكتشاف الفصول';
    const disabled = selection.ok ? '' : 'disabled';
    return `
      <div class="m85-section"><div class="m85-section-title">الفصول المسندة في نور</div><div class="m85-section-body">
        <div class="m85-inline"><span class="m85-chip">السنة: ${escapeHtml(ctx.academicYear.text || 'غير محددة')}</span><span class="m85-chip">الفصل الدراسي: ${escapeHtml(ctx.semester.text || 'غير محدد')}</span><button class="m85-btn light" data-act="discover-assigned" ${disabled}>${actionLabel}</button></div>
        ${progress}
        ${catalog.items.length ? `<div class="m85-grid"><div class="m85-stat"><b>${grouped.size}</b><span>صفوف</span></div><div class="m85-stat"><b>${catalog.items.length}</b><span>فصول مسندة</span></div></div><table><thead><tr><th>الصف</th><th>الفصول</th><th>العدد</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="m85-note" style="margin-top:8px">لم تكتمل قائمة الفصول بعد.</div>'}
      </div></div>
      <div class="m85-note">هذه القائمة هي خريطة نور الأساسية التي يستخدمها السكربت لاحقاً لربط أوراق Excel ومنع محاولة الإدخال في فصل غير مسند.</div>
    `;
  }

  function renderImportPane() {
    const session = loadSession();
    const sheets = allSheets(session);
    const schemas = uniqueSchemas(session);
    const rowCount = sheets.reduce((n, s) => n + s.rows.length, 0);
    const repeated=repeatedImportNames(session.files);
    const fileRows = session.files.map(f => `<tr><td>${escapeHtml(f.name)}${repeated.has(importNameKey(f.name))?' <span class="m85-chip m85-step-warn">اسم مكرر</span>':''}</td><td>${f.sheets.length}</td><td>${f.sheets.reduce((n,s)=>n+s.rows.length,0)}</td><td>${escapeHtml(importDate(f.addedAt))}</td><td>${escapeHtml(importDate(f.lastModified))}</td><td><button class="m85-btn danger" data-act="remove-file" data-file="${escapeHtml(f.id)}">حذف</button></td></tr>`).join('');

    const schemaHtml = schemas.map(schema => {
      const identity = session.identityMappings[schema.headerSig] || autoIdentity(schema.headers);
      const options = header => `<option value="">— بدون —</option>${schema.headers.map(h => `<option value="${escapeHtml(h)}" ${identity[header]===h?'selected':''}>${escapeHtml(h)}</option>`).join('')}`;
      return `
        <div class="m85-section">
          <div class="m85-section-title">مخطط أعمدة ${escapeHtml(schema.headerSig)} — مستخدم في ${schema.sheets.length} ورقة</div>
          <div class="m85-section-body">
            <div class="m85-note">${schema.headers.map(h=>`<span class="m85-chip">${escapeHtml(h)}</span>`).join('')}</div>
            <table><thead><tr><th>السجل/الهوية</th><th>اسم الطالب</th><th>عمود الصف (اختياري)</th><th>عمود الفصل/الشعبة (اختياري)</th></tr></thead><tbody><tr>
              <td><select data-identity="idCol" data-schema="${schema.headerSig}">${options('idCol')}</select></td>
              <td><select data-identity="nameCol" data-schema="${schema.headerSig}">${options('nameCol')}</select></td>
              <td><select data-identity="classCol" data-schema="${schema.headerSig}">${options('classCol')}</select></td>
              <td><select data-identity="sectionCol" data-schema="${schema.headerSig}">${options('sectionCol')}</select></td>
            </tr></tbody></table>
          </div>
        </div>`;
    }).join('');

    return `
      <div class="m85-note ${session.files.length ? 'm85-ok' : ''}">${session.files.length ? `<b>✅ بيانات الاستيراد محفوظة:</b> ${session.files.map(f=>escapeHtml(f.name)).join('، ')}. ستبقى متاحة عند الانتقال بين صفحات نور، حتى لو ظهرت خانة اختيار الملف فارغة.` : '<b>الخطوة:</b> اختر ملف Excel/CSV. بعد التحليل يحفظ السكربت نسخة البيانات المستخرجة محلياً.'}</div>
      <div class="m85-inline">
        <input type="file" data-role="files" multiple accept=".xlsx,.xls,.csv,.tsv,.txt">
        <button class="m85-btn danger" data-act="clear-session">مسح بيانات الاستيراد</button>
      </div>
      <div class="m85-grid">
        <div class="m85-stat"><b>${session.files.length}</b><span>ملفات</span></div>
        <div class="m85-stat"><b>${sheets.length}</b><span>أوراق</span></div>
        <div class="m85-stat"><b>${rowCount}</b><span>صف بيانات</span></div>
        <div class="m85-stat"><b>${schemas.length}</b><span>مخططات أعمدة</span></div>
      </div>
      ${repeated.size?'<p class="m85-note m85-warn">توجد ملفات بالاسم نفسه. احتفظ بالنسخة الصحيحة بحسب تاريخ التعديل والاستيراد، أو ارفع الملف الصحيح مجدداً ووافق على استبدال النسخ السابقة.</p>':''}
      ${session.files.length ? `<table><thead><tr><th>الملف</th><th>الأوراق</th><th>الطلاب/الصفوف</th><th>تاريخ الاستيراد</th><th>تعديل الملف</th><th></th></tr></thead><tbody>${fileRows}</tbody></table>` : '<div class="m85-note">ارفع ملف Excel/CSV واحداً أو عدة ملفات. بعد التحليل تُحفظ البيانات؛ لا تعتمد على بقاء اسم الملف داخل خانة الاختيار نفسها.</div>'}
      ${schemaHtml}
    `;
  }

  function renderGroupsPane() {
    const session = loadSession();
    autoSuggestAllGroupMappings(session);
    saveSession(session, true);
    const groups = deriveSourceGroups(session);
    const catalog = loadCatalog();
    const catalogClasses = [];
    const seenClasses = new Set();
    catalog.items.forEach(i => {
      if (!seenClasses.has(String(i.classValue))) {
        seenClasses.add(String(i.classValue));
        catalogClasses.push({ value:String(i.classValue), text:i.classText });
      }
    });
    const classes = catalogClasses.length ? catalogClasses : noorClassOptions();
    const classOptions = (current) => `<option value="">— اختر الصف —</option>${classes.map(c => `<option value="${escapeHtml(c.value)}" ${String(current)===String(c.value)?'selected':''}>${escapeHtml(c.text)}</option>`).join('')}`;
    const sectionOptions = (classValue, current) => {
      const sections = unique(catalog.items.filter(i => String(i.classValue) === String(classValue)).map(i => clean(i.sectionText))).filter(Boolean);
      if (!sections.length) return `<input type="text" data-group-section="__GROUP__" value="${escapeHtml(current || '')}" placeholder="مثال: 1">`;
      return `<select data-group-section="__GROUP__"><option value="">— اختر الفصل —</option>${sections.map(sec => `<option value="${escapeHtml(sec)}" ${normalizeSection(current)===normalizeSection(sec)?'selected':''}>${escapeHtml(sec)}</option>`).join('')}</select>`;
    };

    const rows = groups.map(g => {
      const m = session.groupMappings[g.id] || autoSuggestedGroupMapping(g);
      const secControl = sectionOptions(m.targetClassValue, m.targetSectionText).replace('__GROUP__', g.id);
      return `<tr>
        <td><input type="checkbox" data-group-enabled="${g.id}" ${m.enabled!==false?'checked':''}></td>
        <td>${escapeHtml(g.label)}<div class="m85-note">${escapeHtml(g.fileName)}</div></td>
        <td>${g.rows.length}</td>
        <td><select data-group-class="${g.id}">${classOptions(m.targetClassValue)}</select></td>
        <td>${secControl}</td>
      </tr>`;
    }).join('');

    return `
      <div class="m85-inline"><button class="m85-btn light" data-act="auto-groups">إعادة اقتراح الربط</button></div>
      <div class="m85-note">الفصول هنا مأخوذة من قائمة نور المكتشفة تلقائياً. إذا كانت كل ورقة تمثل فصلاً فراجع الاقتراح فقط، وإذا كان الملف شاملاً فحدد عمودي الصف والفصل في تبويب الاستيراد.</div>
      ${groups.length ? `<table><thead><tr><th>استخدام</th><th>المصدر</th><th>طلاب</th><th>الصف في نور</th><th>الفصل في نور</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="m85-note">لا توجد بيانات مستوردة.</div>'}
    `;
  }

  function renderColumnsPane() {
    const session = loadSession();
    const grid = detectNoorGrid();
    runtime.grid = grid;
    if (!grid) return '<div class="m85-note">لربط أعمدة الدرجات: افتح الفصل والمادة والفترة ونوع الاختبار الذي تريد إدخاله في نور ثم اضغط «ابحث». بمجرد ظهور جدول الدرجات سيكتشف السكربت خانات الدرجات تلقائياً. أعمدة مثل «المجموع» و«ملاحظات» لا تُعامل كدرجات.</div>';

    const schemas = uniqueSchemas(session);
    if (!schemas.length) return '<div class="m85-note">ارفع ملف الدرجات أولاً.</div>';

    const cards = schemas.map(schema => {
      const map = getOrCreateGradeMapping(session, grid, schema);
      const rows = grid.gradeColumns.map(col => {
        const selected = Object.prototype.hasOwnProperty.call(map.grades || {}, col.key) ? map.grades[col.key] : '__UNSET__';
        const eligibleHeaders = schema.headers.filter(h => !isAutoIgnoredSourceHeader(h));
        const opts = [`<option value="__UNSET__" ${selected==='__UNSET__'?'selected':''}>— اختر عمود الملف —</option>`, `<option value="__IGNORE__" ${selected===null||selected==='__IGNORE__'?'selected':''}>تجاهل عمود الدرجة هذا</option>`]
          .concat(eligibleHeaders.map(h => `<option value="${escapeHtml(h)}" ${selected===h?'selected':''}>${escapeHtml(h)}</option>`)).join('');
        return `<tr><td>${escapeHtml(col.label)}${col.max!=null?` <span class="m85-chip">الحد ${col.max}</span>`:''}</td><td><select data-grade-map="${escapeHtml(col.key)}" data-schema="${schema.headerSig}">${opts}</select></td></tr>`;
      }).join('');
      const ignored = schema.headers.filter(h => isAutoIgnoredSourceHeader(h));
      return `<div class="m85-section"><div class="m85-section-title">مخطط الملف ${schema.headerSig} — ${schema.sheets.length} ورقة</div><div class="m85-section-body">${ignored.length ? `<div class="m85-note m85-ok">يُستبعد تلقائياً من الدرجات: ${ignored.map(h=>`<span class="m85-chip">${escapeHtml(h)}</span>`).join(' ')}</div>` : ''}<table><thead><tr><th>عمود نور المكتشف</th><th>عمود الملف المستورد</th></tr></thead><tbody>${rows}</tbody></table><div class="m85-inline" style="margin-top:8px"><button class="m85-btn primary" data-act="save-grade-map" data-schema="${schema.headerSig}">حفظ الربط</button><span class="m85-note">${mappingComplete(map,grid)?'✅ الربط مكتمل':'⚠️ الربط يحتاج مراجعة'}</span></div></div></div>`;
    }).join('');

    return `<div class="m85-note">نور اكتشف ${grid.gradeColumns.length} عمود/أعمدة قابلة للإدخال: ${escapeHtml(grid.signatureText)}</div>${cards}`;
  }

  function renderFillPane() {
    const session = loadSession();
    const grid = detectNoorGrid();
    runtime.grid = grid;
    const ctx = currentNoorContext();
    const groups = deriveSourceGroups(session);
    const currentGroups = grid ? currentMappedGroups(session, grid) : [];
    const groupOptions = `<option value="">— تلقائي حسب الصف والفصل —</option>${groups.map(g => `<option value="${g.id}" ${session.settings.singleGroupId===g.id?'selected':''}>${escapeHtml(g.label)}</option>`).join('')}`;

    if (!grid) {
      return `<div class="m85-note m85-warn"><b>لا يوجد جدول درجات مفتوح.</b><br>من نور اختر الصف → الفصل → المادة → الفترة → نوع الاختبار، ثم اضغط «ابحث». بعد ظهور خانات الدرجات ارجع إلى هذا التبويب.</div>`;
    }

    const ignoredNoor = directCells(grid.headerRow).map(c => cleanGradeHeaderText(c.innerText || c.textContent || '')).filter(h => isNonGradeNoorHeader(h));
    return `
      <div class="m85-section"><div class="m85-section-title">تعبئة الصفحة الحالية فقط</div><div class="m85-section-body">
        <div class="m85-note">نور الآن: <b>${escapeHtml(ctx.class.text || '—')}</b> / فصل <b>${escapeHtml(ctx.section.text || '—')}</b> / ${escapeHtml(ctx.course.text || '—')} / ${escapeHtml(ctx.period.text || '—')} / ${escapeHtml(ctx.exam.text || '—')}</div>
        <div class="m85-note m85-ok">اكتشف السكربت ${grid.students.length} طالب و${grid.gradeColumns.length} عمود/أعمدة درجات قابلة للإدخال.${ignoredNoor.length ? ` وتجاهل تلقائياً: ${ignoredNoor.map(escapeHtml).join('، ')}.` : ''}</div>
        <div class="m85-inline" style="margin:8px 0"><label>مصدر الفصل:</label><select style="max-width:420px" data-role="single-group">${groupOptions}</select></div>
        <div class="m85-inline"><button class="m85-btn light" data-act="preview-current">1) معاينة الصفحة</button><button class="m85-btn primary" data-act="fill-current">2) تعبئة الصفحة الحالية</button><button class="m85-btn warn" data-act="undo-current">تراجع قبل الحفظ</button>${nextGridPageNumber() ? `<button class="m85-btn success" data-act="save-next-native">3) حفظ ومتابعة للصفحة ${nextGridPageNumber()}</button>` : ''}</div>
        <div class="m85-note" style="margin-top:8px"><b>بعد التعبئة:</b> ${nextGridPageNumber() ? `إذا كانت القيم صحيحة اضغط «حفظ ومتابعة للصفحة ${nextGridPageNumber()}». السكربت يستخدم زر الصفحة الأصلي في نور، ويؤكد نافذة «نعم» تلقائياً، ثم يعبئ الصفحة التالية ويكرر ذلك حتى آخر صفحة.` : 'هذه آخر صفحة في الفصل؛ راجع القيم ثم اضغط «حفظ» من نور بنفسك.'} بيانات ملف الاستيراد تبقى محفوظة بعد الانتقال.</div>
        ${runtime.lastPlan ? renderPlanSummary(runtime.lastPlan, runtime.lastFillResult) : `<div class="m85-note" style="margin-top:8px">المصدر التلقائي المطابق حالياً: ${currentGroups.length ? currentGroups.map(g=>escapeHtml(g.label)).join('، ') : 'لا يوجد — راجع ربط الصف والفصل'}</div>`}
      </div></div>
    `;
  }

  function renderAnalysisBars(summary) {
    if (!summary?.scale) return '';
    const values = summary.counts || {};
    const maxCount = Math.max(1, ...Object.values(values).map(Number));
    const denominator=Object.values(values).reduce((a,b)=>a+Number(b),0);
    return `<div class="m85-bars">${summary.scale.bands.map(b => {
      const count = Number(values[b.label] || 0);
      const h = count?Math.max(4, Math.round((count / maxCount) * 112)):0;
      return `<div class="m85-bar-item"><div class="m85-bar-count">${count}<br><small>${denominator?round2(100*count/denominator):0}%</small></div><div class="m85-bar" style="height:${h}px;min-height:0;background:${b.color}"></div><div class="m85-bar-label">${escapeHtml(b.label)}</div></div>`;
    }).join('')}</div>`;
  }

  function renderAnalysisPane() {
    const session = loadSession();
    const grid = detectNoorGrid();
    runtime.grid = grid;
    const ctx = currentNoorContext();
    const forced = session.settings.analysisScale || 'auto';
    const autoKey = analysisScaleKey(ctx.class.text, 'auto');
    const scaleKey = analysisScaleKey(ctx.class.text, forced);
    const scale = scaleDefinition(scaleKey);
    const select = `<select data-role="analysis-scale" style="max-width:320px"><option value="auto" ${forced==='auto'?'selected':''}>تلقائي حسب الصف${autoKey ? ` — ${escapeHtml(scaleDefinition(autoKey)?.title || '')}` : ''}</option><option value="basic" ${forced==='basic'?'selected':''}>الثالث الابتدائي حتى الثالث المتوسط</option><option value="secondary" ${forced==='secondary'?'selected':''}>المرحلة الثانوية</option></select>`;

    if (!grid) {
      const storedGroup = latestAnalysisGroupForCurrentContext();
      const storedSummary = analysisSummaryFromGroup(storedGroup);
      const reportSettings = session.settings || {};
      const storedRows = storedSummary ? [...storedSummary.students].sort((a,b)=>compareArabicNames(a.name,b.name)).map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${s.complete ? `${s.percent}%` : 'غير مكتمل'}</td><td><span class="m85-grade-pill" style="color:${s.color || '#64748b'}">${escapeHtml(s.gradeLabel)}</span></td></tr>`).join('') : '';
      return `<div class="m85-note m85-warn"><b>لا توجد خانات درجات ظاهرة الآن.</b><br>يمكنك فتح الجدول مجدداً للتحليل، أو استخدام التقرير المجمّع المحفوظ أدناه إذا كنت قد جمعت صفحات الفصل قبل الحفظ.</div><div class="m85-inline" style="margin-top:8px"><label>سلم التقدير:</label>${select}</div>
      <div class="m85-section"><div class="m85-section-title">بيانات التقرير</div><div class="m85-section-body"><div class="m85-grid" style="grid-template-columns:repeat(3,minmax(180px,1fr))"><label>الإدارة التعليمية<input type="text" data-role="report-administration" value="${escapeHtml(reportSettings.reportEducationAdministration || '')}" placeholder="مثال: الإدارة العامة للتعليم بـ..."></label><label>اسم المدرسة<input type="text" data-role="report-school" value="${escapeHtml(reportSettings.reportSchoolName || '')}" placeholder="اسم المدرسة"></label><label>اسم المعلم<input type="text" data-role="report-teacher" value="${escapeHtml(reportSettings.reportTeacherName || '')}" placeholder="اختياري"></label></div></div></div>
      <div class="m85-section"><div class="m85-section-title">تقرير الفصل المجمّع</div><div class="m85-section-body">${storedSummary ? `<div class="m85-note m85-ok">التقرير المحفوظ يحتوي الصفحات: <b>${storedSummary.pages.join('، ')}</b> — عدد الطلاب: <b>${storedSummary.students.length}</b>.</div>${renderAnalysisBars(storedSummary)}<div class="m85-inline" style="margin:10px 0"><button class="m85-btn success" data-act="print-analysis">فتح التقرير القابل للطباعة</button></div><details><summary>قائمة الطلاب المجمعة أبجدياً</summary><table><thead><tr><th>الطالب</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>${storedRows}</tbody></table></details>` : '<div class="m85-note">لا يوجد تقرير محفوظ يطابق الاختيارات الحالية.</div>'}</div></div>`;
    }

    const analysis = analyzeNoorGrid(grid, { paint:false });
    const group = currentAnalysisGroup(grid);
    const summary = analysisSummaryFromGroup(group);
    const currentPage = currentGridPageNumber();
    const pageRows = analysis.ok ? analysis.students.map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${s.complete ? `${s.total} / ${s.maxTotal}` : '—'}</td><td>${s.complete ? `${s.percent}%` : 'غير مكتمل'}</td><td><span class="m85-grade-pill" style="color:${s.color}">${escapeHtml(s.gradeLabel)}${s.gradeCode ? ` (${escapeHtml(s.gradeCode)})` : ''}</span></td></tr>`).join('') : '';
    const pages = summary?.pages || [];
    const fullRows = summary ? [...summary.students].sort((a,b)=>compareArabicNames(a.name,b.name)).map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${s.complete ? `${s.percent}%` : 'غير مكتمل'}</td><td><span class="m85-grade-pill" style="color:${s.color || '#64748b'}">${escapeHtml(s.gradeLabel)}</span></td></tr>`).join('') : '';

    const nextPage = nextGridPageNumber();
    const reportSettings = session.settings || {};
    return `
      <div class="m85-section"><div class="m85-section-title">تحليل النسبة والتقدير</div><div class="m85-section-body">
        <div class="m85-note">الحساب يعتمد على <b>مجموع درجات الأعمدة الظاهرة ÷ مجموع نهاياتها العظمى × 100</b>. لا تُحتسب «الملاحظات» أو «المجموع» كأعمدة درجات مستقلة.</div>
        <div class="m85-inline" style="margin:8px 0"><label>سلم التقدير:</label>${select}<span class="m85-chip">الصف الحالي: ${escapeHtml(ctx.class.text || '—')}</span><span class="m85-chip">صفحة ${currentPage}</span></div>
        ${analysis.ok ? `<div class="m85-grid"><div class="m85-stat"><b>${analysis.students.length}</b><span>طلاب الصفحة</span></div><div class="m85-stat"><b>${analysis.average ?? '—'}%</b><span>متوسط الصفحة</span></div><div class="m85-stat"><b>${analysis.highest ?? '—'}%</b><span>أعلى نسبة</span></div><div class="m85-stat"><b>${analysis.incompleteCount}</b><span>غير مكتمل</span></div></div>` : `<div class="m85-note m85-warn">${escapeHtml(analysis.message || 'تعذر التحليل.')}</div>`}
        <div class="m85-inline"><button class="m85-btn primary" data-act="analyze-current">تحليل وتلوين الصفحة</button>${nextPage ? `<button class="m85-btn success" data-act="save-next-native">حفظ ومتابعة للصفحة ${nextPage}</button>` : ''}<button class="m85-btn light" data-act="clear-analysis-paint">مسح التلوين فقط</button><button class="m85-btn danger" data-act="clear-analysis-capture">مسح تجميع هذا الفصل</button></div>
        ${analysis.ok ? `<details style="margin-top:10px"><summary>تفاصيل الصفحة الحالية</summary><table><thead><tr><th>الطالب</th><th>المجموع</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>${pageRows}</tbody></table></details>` : ''}
      </div></div>
      <div class="m85-section"><div class="m85-section-title">بيانات التقرير</div><div class="m85-section-body">
        <div class="m85-note">تُحفظ هذه البيانات محلياً وتظهر في رأس التقرير. اسم المادة والصف والفصل والفترة ونوع التقييم تُسحب تلقائياً من نور.</div>
        <div class="m85-grid" style="grid-template-columns:repeat(3,minmax(180px,1fr))">
          <label>الإدارة التعليمية<input type="text" data-role="report-administration" value="${escapeHtml(reportSettings.reportEducationAdministration || '')}" placeholder="مثال: الإدارة العامة للتعليم بـ..."></label>
          <label>اسم المدرسة<input type="text" data-role="report-school" value="${escapeHtml(reportSettings.reportSchoolName || '')}" placeholder="اسم المدرسة"></label>
          <label>اسم المعلم<input type="text" data-role="report-teacher" value="${escapeHtml(reportSettings.reportTeacherName || '')}" placeholder="اختياري"></label>
        </div>
      </div></div>
      <div class="m85-section"><div class="m85-section-title">تقرير الفصل المجمّع</div><div class="m85-section-body">
        ${summary ? `<div class="m85-note m85-ok">تم تجميع الصفحات: <b>${pages.join('، ')}</b> — عدد الطلاب الموحّد: <b>${summary.students.length}</b>. القائمة والتقرير يرتبان الطلاب أبجدياً.</div><div class="m85-grid"><div class="m85-stat"><b>${summary.students.length}</b><span>طلاب الفصل</span></div><div class="m85-stat"><b>${summary.average ?? '—'}%</b><span>متوسط الفصل</span></div><div class="m85-stat"><b>${summary.highest ?? '—'}%</b><span>أعلى نسبة</span></div><div class="m85-stat"><b>${summary.lowest ?? '—'}%</b><span>أقل نسبة</span></div></div>${renderAnalysisBars(summary)}<div class="m85-inline" style="margin:10px 0"><button class="m85-btn success" data-act="print-analysis">فتح التقرير القابل للطباعة</button></div><details><summary>قائمة الطلاب المجمعة أبجدياً</summary><table><thead><tr><th>الطالب</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>${fullRows}</tbody></table></details>` : '<div class="m85-note">لا توجد صفحات محفوظة لهذا الفصل بعد. حلّل الصفحة الحالية أو استخدم «حفظ والانتقال للصفحة التالية» ليتم التقاط التحليل قبل الانتقال.</div>'}
      </div></div>
    `;
  }

  function renderPlanSummary(plan, fillResult = null) {
    const problems = aggregateStudentIssues(plan.issues.filter(blocksPageRun)).length;
    const nameWarnings = aggregateStudentIssues(plan.issues.filter(i=>i.type==='name_diff')).length;
    return `<div class="m85-grid">
      <div class="m85-stat"><b>${plan.grid.students.length}</b><span>طلاب نور</span></div>
      <div class="m85-stat"><b>${plan.matchedById}</b><span>مطابق بالسجل</span></div>
      <div class="m85-stat"><b>${plan.matchedByName}</b><span>مطابق بالاسم</span></div>
      <div class="m85-stat"><b>${problems}</b><span>طلاب يتطلبون إيقاف الرصد</span></div>
      <div class="m85-stat"><b>${nameWarnings}</b><span>تنبيهات اختلاف الاسم</span></div>
      <div class="m85-stat"><b>${fillResult?.filledStudents ?? plan.fillableStudents}</b><span>طلاب قابلون للتعبئة</span></div>
      <div class="m85-stat"><b>${fillResult?.filledCells ?? plan.fillableCells}</b><span>خلايا درجات</span></div>
    </div>${renderIssuesTable(plan.issues)}`;
  }

  function renderSinglePreview(plan, fillResult = null) {
    runtime.lastPlan = plan;
    runtime.lastFillResult = fillResult;
    const ui = loadUi();
    if (ui.tab !== 'entry') { ui.tab = 'entry'; saveUi(ui); }
    renderAll();
  }

  function renderIssuesTable(issues, includeInfo = false) {
    const rows = aggregateStudentIssues(issues, includeInfo);
    if (!rows.length) return '<div class="m85-note">لا توجد مشاكل تحتاج مراجعة.</div>';
    return `<table><thead><tr><th>الطالب</th><th>السجل</th><th>الملاحظات والتنبيهات</th></tr></thead><tbody>${rows.map(r => `<tr><td>${escapeHtml(r.studentName)}</td><td>${escapeHtml(maskId(r.id))}</td><td>${r.messages.map(m=>escapeHtml(m)).join(' · ')}</td></tr>`).join('')}</tbody></table>`;
  }

  function renderDiagnosticsPane() {
    const d = loadDiagnostics();
    const rows = d.events.slice(-80).reverse().map(e => {
      const s = e.snapshot || {};
      const g = s.grid || {};
      const r = s.run || {};
      return `<tr><td>${escapeHtml((e.at || '').slice(11,19))}</td><td>${escapeHtml(e.type || '')}</td><td>${escapeHtml(r.stage || '')}</td><td>${Number(r.pageNumber || 1)}</td><td>${g.exists ? 'نعم' : 'لا'}</td><td>${Number(g.visibleGradeInputCount || 0)}/${Number(g.gradeInputCount || 0)}</td><td>${escapeHtml((g.pagerPages || []).join(','))}</td></tr>`;
    }).join('');
    const latest = d.events[d.events.length - 1]?.snapshot || diagStructureSnapshot();
    const g = latest.grid || {};
    return `
      <div class="m85-section"><div class="m85-section-title">فاحص دورة البحث والحفظ والتنقل</div><div class="m85-section-body">
        <div class="m85-note m85-warn"><b>الغرض:</b> نريد معرفة لماذا تختفي خانات الإدخال بعد الحفظ أو لماذا لا ينتقل «إدخال الكل». الفاحص يسجل البنية والأحداث فقط، ولا يخزن أسماء الطلاب أو أرقام هوياتهم أو درجاتهم أو ViewState.</div>
        <div class="m85-inline" style="margin:8px 0">
          <button class="m85-btn ${d.active ? 'warn' : 'primary'}" data-act="${d.active ? 'stop-diagnostics' : 'start-diagnostics'}">${d.active ? 'إيقاف التشخيص' : 'بدء التشخيص'}</button>
          <button class="m85-btn light" data-act="diag-snapshot">لقطة الآن</button>
          <button class="m85-btn success" data-act="download-diagnostics">تنزيل تقرير التشخيص</button>
          <button class="m85-btn light" data-act="copy-diagnostics">نسخ التقرير</button>
          <button class="m85-btn danger" data-act="clear-diagnostics">مسح التشخيص</button>
          <span class="m85-chip" data-role="diag-live">${d.active ? `التشخيص نشط — ${d.events.length} حدث` : `التشخيص متوقف — ${d.events.length} حدث`}</span>
        </div>
        <div class="m85-grid">
          <div class="m85-stat"><b>${g.exists ? 'نعم' : 'لا'}</b><span>جدول نور</span></div>
          <div class="m85-stat"><b>${Number(g.visibleGradeInputCount || 0)}</b><span>خانات إدخال ظاهرة</span></div>
          <div class="m85-stat"><b>${Number(g.rowCount || 0)}</b><span>صفوف الجدول</span></div>
          <div class="m85-stat"><b>${escapeHtml((g.pagerPages || []).join(', ') || '—')}</b><span>صفحات مكتشفة</span></div>
        </div>
        <div class="m85-note">ابدأ التشخيص، ثم جرّب <b>«تعبئة + حفظ الفصل كاملًا»</b> في فصل تظهر فيه المشكلة. بمجرد ظهور الجدول بلا خانات أو توقف العملية، لا تعدّل شيئًا؛ افتح هذا التبويب واضغط <b>«لقطة الآن»</b> ثم <b>«تنزيل تقرير التشخيص»</b> وارفع ملف JSON لي.</div>
        ${rows ? `<table><thead><tr><th>الوقت</th><th>الحدث</th><th>المرحلة</th><th>الصفحة</th><th>الجدول</th><th>خانات ظاهرة/كلية</th><th>صفحات</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="m85-note">لا توجد أحداث تشخيصية بعد.</div>'}
      </div></div>`;
  }

  function saveGradeMapFromUi(schemaSig) {
    const session = loadSession();
    const grid = detectNoorGrid();
    if (!grid) { setStatus('لا يوجد جدول نور حالياً.', 'bad'); return; }
    const selects = [...document.querySelectorAll(`#${APP_ID} select[data-grade-map][data-schema="${CSS.escape(schemaSig)}"]`)];
    const grades = {};
    let unset = 0;
    selects.forEach(sel => {
      const key = sel.dataset.gradeMap;
      if (sel.value === '__UNSET__') { unset++; return; }
      grades[key] = sel.value === '__IGNORE__' ? null : sel.value;
    });
    if (unset) {
      setStatus(`بقي ${unset} عمود/أعمدة بدون قرار. اربطها أو اختر «تجاهل».`, 'bad');
      return;
    }
    if (!mappingComplete({grades}, grid)) { setStatus('لا يجوز ربط عمود واحد من الملف بأكثر من حقل درجات.', 'warn'); return; }
    session.gradeMappings[gradeMappingKey(grid.signature, schemaSig)] = { grades, configured:true, auto:false, updatedAt:nowIso() };
    saveSession(session, true);
    setStatus('تم حفظ ربط أعمدة الدرجات.', 'good');
    renderAll();
  }

  function handleClick(event) {
    const btn = event.target.closest('button');
    if (!btn) return;
    // أزرار الأداة ليست أزرار submit لنموذج ASP.NET؛ نمنع أي إرسال غير مقصود للنموذج.
    event.preventDefault();
    const tab = btn.dataset.tab;
    if (tab) {
      const ui = loadUi(); ui.tab = tab; saveUi(ui); renderAll(); return;
    }
    const act = btn.dataset.act;
    if (!act) return;
    if(act.startsWith('inv-')){invControl(act);return;}
    if(act==='smart-export'){smartExport();return;}
    if(invActive()&&act!=='collapse'){setStatus('أوقف الفحص الشامل أولاً.','warn');return;}

    if (act && ['running','paused'].includes(batchRun()?.status) && !['batch-pause','batch-resume','batch-stop','collapse'].includes(act)) {
      setStatus('أوقف الرصد الجماعي أولاً قبل استخدام إجراء آخر.', 'warn'); return;
    }
    if (act === 'batch-start') batchStart();
    else if (act === 'batch-pause') { const run=batchRun(); if(run?.status==='running')batchPause(run,'تم الإيقاف مؤقتاً؛ الإجراء المرسل سابقاً قد يكتمل.'); }
    else if (act === 'batch-resume') batchResume();
    else if (act === 'batch-stop') batchStop();
    else if (act === 'batch-all' || act === 'batch-none' || act === 'batch-current') {
      const cfg=batchConfig(),jobs=batchJobs(loadSession()),ctx=currentNoorContext();cfg.selected=act==='batch-all'?jobs.map(j=>j.id):act==='batch-current'?jobs.filter(j=>j.classValue===String(ctx.class.value)&&normalizeSection(j.sectionText)===normalizeSection(ctx.section.text)).map(j=>j.id):[];
      if(batchWrite(BATCH_CONFIG_KEY,cfg))renderAll();
    }
    else if (act === 'collapse') { const ui=loadUi(); ui.collapsed=!ui.collapsed; saveUi(ui); renderAll(); }
    else if (act === 'discover-assigned') {
      if (detectNoorGrid()) { setStatus('افتح شاشة اختيار السنة والصف بدون كشف درجات قبل اكتشاف الفصول؛ حتى لا نغادر كشفاً غير محفوظ.', 'warn'); return; }
      const sel = discoverySelectionReady();
      if (!sel.ok) {
        setStatus('اختر السنة الدراسية والفصل الدراسي في نور أولاً، ثم اضغط زر اعتماد وبدء اكتشاف الفصول.', 'warn');
        renderAll();
        return;
      }
      localStorage.removeItem(DISCOVERY_KEY);
      localStorage.removeItem(CATALOG_KEY);
      startAssignedDiscovery(true);
    }
    else if (act === 'scan') {
      runtime.grid = detectNoorGrid();
      if (runtime.grid) setStatus(`تم تحديث اكتشاف أعمدة الصفحة: ${runtime.grid.gradeColumns.length} عمود/أعمدة و${runtime.grid.students.length} طالب.`, 'good');
      else setStatus('لا توجد الآن نتيجة درجات مفتوحة. الأعمدة تُكتشف تلقائياً بعد «ابحث».', 'warn');
      renderAll();
    }
    else if (act === 'save-session') saveSession(loadSession());
    else if (act === 'clear-session') {
      if (!confirm('مسح الملفات والروابط المحفوظة لهذه الأداة؟')) return;
      localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_BACKUP_KEY); runtime.lastPlan=null; runtime.grid=null; setStatus('تم مسح جلسة الاستيراد.', 'good'); renderAll();
    }
    else if (act === 'remove-file') {
      const session=loadSession(); session.files=session.files.filter(f=>f.id!==btn.dataset.file); autoSuggestAllGroupMappings(session); saveSession(session,true); renderAll();
    }
    else if (act === 'auto-groups') {
      const session=loadSession(); session.groupMappings={}; autoSuggestAllGroupMappings(session); saveSession(session,true); setStatus('تمت إعادة اقتراح ربط الصفوف والفصول. راجعها قبل التنفيذ.', 'good'); renderAll();
    }
    else if (act === 'save-grade-map') saveGradeMapFromUi(btn.dataset.schema);
    else if (act === 'capture-template') { captureTemplatePage(); renderAll(); }
    else if (act === 'export-template') exportEmptyTemplate();
    else if (act === 'clear-template') { if (confirm('مسح صفحات القالب المجمعة في هذا التبويب؟')) { sessionStorage.removeItem(TEMPLATE_KEY); renderAll(); } }
    else if (act === 'run-current-class') startCurrentClassWorkflow();
    else if (act === 'preview-current') prepareCurrentPlan();
    else if (act === 'fill-current') startCurrentClassWorkflow();
    else if (act === 'save-next-native') setStatus('استخدم رابط الصفحة من نور وراجع تأكيد الحفظ بنفسك.', 'warn');
    else if (act === 'undo-current') undoCurrentFill();
    else if (act === 'analyze-current') { analyzeCurrentPage({persist:true,paint:true,quiet:false}); renderAll(); }
    else if (act === 'clear-analysis-paint') { const g=detectNoorGrid(); if (g) clearAnalysisDecorations(g); runtime.analysis=null; setStatus('تم مسح تلوين التحليل من الصفحة فقط، وبقي تجميع التقرير محفوظاً.', 'good'); renderAll(); }
    else if (act === 'clear-analysis-capture') { if (confirm('مسح الصفحات المجمعة لتقرير هذا الفصل؟')) { clearCurrentAnalysisCapture(); setStatus('تم مسح تجميع تقرير الفصل الحالي.', 'good'); renderAll(); } }
    else if (act === 'print-analysis') printCurrentAnalysisReport();
    else if (act === 'print-comparison') printComparisonReport();
    else if (act === 'reset-report-filter') {const ui=loadUi();Object.assign(ui,{reportQuery:'',reportGradeFilter:'',reportMin:'',reportMax:'',reportSort:'name'});saveUi(ui);renderAll();}
    else if (act === 'reset-student-filter') {const ui=loadUi();Object.assign(ui,{studentQuery:'',studentGradeFilter:'',studentMin:'',studentMax:'',studentSort:'native'});saveUi(ui);renderAll();}
    else if (act === 'student-jump') {const g=detectNoorGrid();const st=g?.students[Number(btn.dataset.row)];if(st&&!st.row.classList.contains('m85-filter-hidden')){st.row.scrollIntoView({block:'center',behavior:'smooth'});st.row.classList.add('m85-search-hit');}}
    else if (act === 'pause-run') pauseRun();
    else if (act === 'resume-run') resumeRun();
    else if (act === 'stop-run') stopRun();
    else if (act === 'export-report') exportReportXlsx();
    else if (act === 'clear-report') { localStorage.removeItem(REPORT_KEY); renderAll(); }
    else if (act === 'start-diagnostics') startDiagnostics('manual');
    else if (act === 'stop-diagnostics') stopDiagnostics();
    else if (act === 'diag-snapshot') { diagRecord('manual-snapshot'); setStatus('تم أخذ لقطة تشخيصية.', 'good'); renderAll(); }
    else if (act === 'download-diagnostics') downloadDiagnostics();
    else if (act === 'copy-diagnostics') copyDiagnostics();
    else if (act === 'clear-diagnostics') { if (confirm('مسح سجل التشخيص؟')) clearDiagnostics(); }
  }

  function handleChange(event) {
    const el = event.target;
    if(el.dataset.role==='smart-scope'){smartSelected=el.value;renderAll();return;}
    if(el.dataset.role==='inv-filter'){invFilter=el.value;applyInvFilter();return;}
    if(el.dataset.role==='inv-auto-scope'&&!invActive()){invAutoScope=el.value;renderAll();return;}
    if(el.dataset.role==='inv-auto-reuse'&&!invActive()){invAutoReuse=el.checked;renderAll();return;}
    if(el.dataset.role==='inv-auto-nav'&&!invActive()){invAutoNav=el.checked;renderAll();return;}
    if(invActive()){setStatus('أوقف الفحص الشامل قبل تغيير الإعدادات.','warn');renderAll();return;}
    if (['running','paused'].includes(batchRun()?.status)) {
      setStatus('لا تغيّر الإعدادات أثناء الرصد الجماعي.', 'warn'); renderAll(); return;
    }
    if (el.dataset.batchOption === 'skip-extra') { const cfg=batchConfig();cfg.skipExtra=el.checked;batchWrite(BATCH_CONFIG_KEY,cfg);renderAll();return; }
    if (el.dataset.batchChoice) {
      const cfg=batchConfig();const key=el.dataset.batchChoice;
      if(['specialty','course','period','exam'].includes(key)){cfg[key]=el.value;batchWrite(BATCH_CONFIG_KEY,cfg);renderAll();}
      return;
    }
    if (el.dataset.batchJob) {
      const cfg=batchConfig(),ids=new Set(cfg.selected);
      if(el.checked)ids.add(el.dataset.batchJob);else ids.delete(el.dataset.batchJob);
      cfg.selected=[...ids];batchWrite(BATCH_CONFIG_KEY,cfg);renderAll();return;
    }
    if (el.matches('input[data-role="files"]')) { importFiles(el.files); return; }

    if (el.dataset.identity) {
      const session=loadSession();
      const sig=el.dataset.schema;
      session.identityMappings[sig] = session.identityMappings[sig] || {};
      session.identityMappings[sig][el.dataset.identity] = el.value;
      // هوية المخطط مشتركة لكل الأوراق ذات الأعمدة نفسها.
      autoSuggestAllGroupMappings(session);
      saveSession(session,true);
      setStatus('تم تحديث ربط أعمدة الهوية/التجميع لكل الأوراق ذات المخطط نفسه.', 'good');
      renderAll();
      return;
    }

    if (el.dataset.groupClass) {
      const session=loadSession(); const id=el.dataset.groupClass; const opt=el.options[el.selectedIndex];
      session.groupMappings[id]=session.groupMappings[id]||{};
      session.groupMappings[id].targetClassValue=el.value;
      session.groupMappings[id].targetClassText=clean(opt?.textContent || '');
      session.groupMappings[id].autoSuggested=false;
      saveSession(session,true); renderAll(); return;
    }

    if (el.dataset.groupSection) {
      const session=loadSession(); const id=el.dataset.groupSection;
      session.groupMappings[id]=session.groupMappings[id]||{};
      session.groupMappings[id].targetSectionText=clean(el.value);
      session.groupMappings[id].autoSuggested=false;
      saveSession(session,true); return;
    }

    if (el.dataset.groupEnabled) {
      const session=loadSession(); const id=el.dataset.groupEnabled;
      session.groupMappings[id]=session.groupMappings[id]||{};
      session.groupMappings[id].enabled=!!el.checked;
      saveSession(session,true); return;
    }

    if (el.dataset.role === 'single-group') {
      const session=loadSession(); session.settings.singleGroupId=el.value; saveSession(session,true); runtime.lastPlan=null; runtime.lastFillResult=null; renderAll(); return;
    }

    if (el.dataset.role === 'auto-final-save') {
      const session=loadSession(); session.settings.autoFinalSave=!!el.checked; saveSession(session,true);
      setStatus(el.checked ? 'سيتم حفظ الصفحة الأخيرة تلقائياً.' : 'سيتم ترك حفظ الصفحة الأخيرة لك.', 'good');
      return;
    }

    if (['student-sort','student-min','student-max','report-sort','report-min','report-max','report-key'].includes(el.dataset.role)) {
      const key={'student-sort':'studentSort','student-min':'studentMin','student-max':'studentMax','report-sort':'reportSort','report-min':'reportMin','report-max':'reportMax','report-key':'reportKey'}[el.dataset.role];const ui=loadUi();ui[key]=el.value;if(key==='reportKey'){ui.reportGradeFilter='';ui.reportQuery='';ui.reportMin='';ui.reportMax='';}saveUi(ui);if(key.startsWith('student'))applyCurrentStudentFilter();else renderAll();return;
    }
    if (el.dataset.role === 'student-grade-filter') {
      const ui=loadUi(); ui.studentGradeFilter=el.value; saveUi(ui); applyCurrentStudentFilter(); return;
    }

    if (el.dataset.role === 'report-grade-filter') {
      const ui=loadUi(); ui.reportGradeFilter=el.value; saveUi(ui); applyReportStudentFilter(); return;
    }

    if (el.dataset.role === 'analysis-scale') {
      const session=loadSession(); session.settings.analysisScale=el.value || 'auto'; saveSession(session,true);
      const g=detectNoorGrid(); if (g) clearAnalysisDecorations(g); runtime.analysis=null;
      setStatus('تم تحديث سلم التقدير. أعد تحليل الصفحة لتطبيقه.', 'good'); renderAll(); return;
    }


    if (el.dataset.role === 'report-administration' || el.dataset.role === 'report-school' || el.dataset.role === 'report-teacher') {
      const session = loadSession();
      if (el.dataset.role === 'report-administration') session.settings.reportEducationAdministration = clean(el.value);
      if (el.dataset.role === 'report-school') session.settings.reportSchoolName = clean(el.value);
      if (el.dataset.role === 'report-teacher') session.settings.reportTeacherName = clean(el.value);
      saveSession(session, true);
      setStatus('تم حفظ بيانات رأس التقرير محلياً.', 'good');
      return;
    }

    if (el.dataset.role === 'use-all-exam') {
      const session=loadSession(); session.settings.useAllExam=!!el.checked; saveSession(session,true); return;
    }
  }


  function handleInput(event) {
    const el = event.target;
    if(el.dataset.role==='inv-search'){invQuery=el.value;applyInvFilter();return;}
    if (el.dataset.role === 'student-search') {
      const ui = loadUi(); ui.studentQuery = el.value; saveUi(ui); applyCurrentStudentFilter(); return;
    }
    if (el.dataset.role === 'report-search') {
      const ui = loadUi(); ui.reportQuery = el.value; saveUi(ui); applyReportStudentFilter(); return;
    }
  }

  // ---------- Experimental native-UI batch runner ----------
  // The teacher explicitly starts the run. Persist checkpoints only in this tab.
  // A click or a navigation is never treated as proof of a saved grade.
  const BATCH_KEY = 'm85_noor_batch26_run';
  const BATCH_CONFIG_KEY = 'm85_noor_batch26_config';
  let batchTimer = null, batchBusy = false, batchRefs = null;

  function batchRead(key, fallback) {
    try { return safeJsonParse(sessionStorage.getItem(key) || 'null', fallback) || fallback; }
    catch (_) { return fallback; }
  }
  function batchWrite(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (_) { setStatus('تعذر حفظ نقطة تقدم الرصد؛ توقفت العملية.', 'bad'); return false; }
  }
  function batchRun() {
    const current=batchRead(BATCH_KEY,null);if(current)return current;
    const previous=batchRead('m85_noor_batch24_run',null)||batchRead('m85_noor_batch23_run',null)||batchRead('m85_noor_batch22_run',null)||batchRead('m85_noor_batch21_run',null)||batchRead('m85_noor_batch20_run',null)||batchRead('m85_noor_batch19_run',null)||batchRead('m85_noor_batch18_run',null)||batchRead('m85_noor_batch17_run',null);
    return ['3.0.0-beta17','3.0.0-beta18','3.0.0-beta19','3.0.0-beta20','3.0.0-beta21','3.0.0-beta22','3.0.0-beta23','3.0.0-beta24','3.0.0-beta25'].includes(previous?.version)&&previous.status==='done'?previous:null; // display only; never resume an old run
  }
  function batchLabel(value) { return normalizeName(toLatinDigits(value)).replace(/\s+/g,' ').trim(); }
  function batchSpecialtyOptions(el=document.getElementById('ctl00_PlaceHolderMain_ddlSpecialty')) {
    return Array.from(el?.options||[]).filter(o=>!o.disabled&&!optionIsPlaceholder(clean(o.textContent),String(o.value),'specialty')&&clean(o.textContent)).map(o=>({text:clean(o.textContent),value:String(o.value),element:o}));
  }
  function batchFindSpecialty(label,el) {
    const key=batchLabel(label);if(!key)return null;
    const opts=batchSpecialtyOptions(el).filter(o=>batchLabel(o.text)===key);return opts.length===1?opts[0]:null;
  }
  function batchRadioOptions(kind) {
    const suffix = {section:'$rblSection',course:'$rblCourse',period:'$rblPeriod',exam:'$rblExam'}[kind];
    return radioGroupBySuffix(suffix,kind).options.filter(o=>o.text && !optionIsPlaceholder(o.text,o.value,kind));
  }
  function batchFindRadio(kind, label) {
    const key = kind==='section' ? normalizeSection(label) : batchLabel(label);
    const options=batchRadioOptions(kind).filter(o=>(kind==='section'?normalizeSection(o.text):batchLabel(o.text))===key);
    return options.length===1?options[0]:null;
  }
  function batchJobs(session) {
    const map=new Map();
    const groups=deriveSourceGroups(session);
    for(const g of groups) {
      const m=session.groupMappings[g.id];
      if(!m || m.enabled===false || !m.targetClassValue || !clean(m.targetSectionText))continue;
      const key=String(m.targetClassValue)+'|'+normalizeSection(m.targetSectionText);
      if(!map.has(key))map.set(key,{id:'bj_'+hashString(key),classValue:String(m.targetClassValue),classText:m.targetClassText||String(m.targetClassValue),sectionText:clean(m.targetSectionText),groupIds:[],students:0});
      const job=map.get(key);job.groupIds.push(g.id);job.students+=g.rows.length;
    }
    const order=new Map(noorClassOptions().map((x,i)=>[String(x.value),i]));
    return [...map.values()].sort((a,b)=>(order.get(a.classValue)??999)-(order.get(b.classValue)??999)||a.classText.localeCompare(b.classText,'ar')||a.sectionText.localeCompare(b.sectionText,'ar',{numeric:true}));
  }
  function batchConfig(session=loadSession()) {
    const ctx=currentNoorContext(),jobs=batchJobs(session),raw=batchRead(BATCH_CONFIG_KEY,batchRead('m85_noor_batch24_config',batchRead('m85_noor_batch23_config',batchRead('m85_noor_batch22_config',batchRead('m85_noor_batch21_config',batchRead('m85_noor_batch20_config',batchRead('m85_noor_batch19_config',batchRead('m85_noor_batch18_config',batchRead('m85_noor_batch17_config',{})))))))));
    const valid=new Set(jobs.map(j=>j.id));
    return {specialty:raw.specialty??ctx.specialty.text,course:raw.course??ctx.course.text,period:raw.period??ctx.period.text,exam:raw.exam??ctx.exam.text,
      skipExtra:raw.skipExtra===true, selected:Array.isArray(raw.selected)?raw.selected.filter(x=>valid.has(x)):jobs.map(j=>j.id)};
  }
  function batchDigest(session) {
    // Grade mapping is evaluated independently on each live grid. Snapshot explicit mapping
    // decisions separately to prevent silently replacing a teacher's manual choices.
    const manual=Object.fromEntries(Object.entries(session.gradeMappings||{}).filter(([,v])=>v && v.auto===false));
    return hashString(JSON.stringify([session.files,session.identityMappings,session.groupMappings,manual]));
  }
  function batchGroups(session,job) {
    const wanted=new Set(job.groupIds);
    return deriveSourceGroups(session).filter(g=>wanted.has(g.id));
  }
  function batchIDs(session,job) {
    const groups=batchGroups(session,job);
    if(groups.length!==job.groupIds.length)return null;
    const rows=sourceCandidates(session,groups);
    const ids=rows.map(x=>x.id);
    return ids.length===job.students&&ids.every(Boolean)&&new Set(ids).size===ids.length?ids:null;
  }
  function batchSourceIssues(session,jobs){
    const issues=[],across=new Map();
    for(const job of jobs){
      const groups=batchGroups(session,job),rows=sourceCandidates(session,groups),counts=new Map();
      let missing=0;
      for(const r of rows){
        if(!r.id){missing++;continue;}
        counts.set(r.id,(counts.get(r.id)||0)+1);
        if(!across.has(r.id))across.set(r.id,new Set());
        across.get(r.id).add(job.id);
      }
      const duplicates=[...counts.values()].filter(n=>n>1).length;
      if(missing||duplicates||groups.length!==job.groupIds.length||rows.length!==job.students){
        const files=unique(groups.map(g=>g.fileName||sheetById(session,g.sheetId)?.name||'مصدر غير معروف'));
        issues.push({label:job.classText+' / '+job.sectionText,missing,duplicates,sourceCount:groups.length,files});
      }
    }
    const cross=[...across.values()].filter(x=>x.size>1).length;
    return {issues,cross};
  }
  function batchSourceWarning(check){
    return [...check.issues.map(x=>x.label+': '+x.duplicates+' سجل مكرر، '+x.missing+' سجل ناقص؛ '+x.sourceCount+' مصدر ('+x.files.join('، ')+')'),...(check.cross?['هويات مشتركة بين الفصول: '+check.cross]:[])].join('؛ ');
  }
  function batchContextMatches(run, job, ctx=currentNoorContext()) {
    return String(ctx.academicYear.value)===run.year && String(ctx.semester.value)===run.term &&
      String(ctx.class.value)===job.classValue && normalizeSection(ctx.section.text || ctx.section.value)===normalizeSection(job.sectionText) &&
      batchLabel(ctx.specialty.text)===batchLabel(run.specialty) &&
      batchLabel(ctx.course.text)===batchLabel(run.config.course) &&
      batchLabel(ctx.period.text)===batchLabel(run.config.period) && batchLabel(ctx.exam.text)===batchLabel(run.config.exam);
  }
  function batchPageInfo(grid) {
    if(!grid)return null;
    const links=pagerPages(),p=currentGridPageNumber(),pages=unique([p,...links]).sort((a,b)=>a-b);
    if(!Number.isInteger(p)||p<1||pages.length>100||pages.some((x,i)=>x!==i+1))return null;
    return {page:p,pages,ids:grid.students.map(s=>s.id).sort()};
  }
  function batchIdentityKey(ids) {return JSON.stringify([...ids].sort());}
  function batchLivePlan(run,job,grid,session) {
    if(!batchContextMatches(run,job)||!grid)return {ok:false,reason:'لم يتأكد سياق الكشف (السنة/الفصل/المادة/الفترة/الاختبار).'};
    const groups=batchGroups(session,job);
    if(!groups.length||groups.length!==job.groupIds.length)return {ok:false,reason:'تغيّر ربط مصدر الفصل.'};
    if(!smartGroupContext(session,groups,currentNoorContext(),grid))return {ok:false,reason:'القالب الذكي لا يطابق سياق الكشف أو أعمدته.'};
    // No fuzzy automatic mapping in a batch: exact normalized header or explicit manual choice.
    const schemas=uniqueSchemas(session);
    for(const sig of unique(groups.map(g=>g.headerSig))) {
      const schema=schemas.find(s=>s.headerSig===sig);
      if(!schema)return {ok:false,reason:'مخطط الملف غير متاح.'};
      const key=gradeMappingKey(grid.signature,sig);
      const map=session.gradeMappings[key]||inferGradeMapping(grid,schema.headers);
      if(!mappingComplete(map,grid))return {ok:false,reason:'ربط أعمدة الدرجات غير مكتمل؛ افتح الإعداد وراجعه.'};
      for(const c of grid.gradeColumns) {
        const h=map.grades[c.key];
        if(h===null||h==='__IGNORE__')continue;
        if(!schema.headers.includes(h)||isAutoIgnoredSourceHeader(h)||Object.values(autoIdentity(schema.headers)).includes(h)||
          (map.auto!==false&&normalizeHeader(h)!==normalizeHeader(c.label)))return {ok:false,reason:'الربط التلقائي غير قطعي؛ اعتمد ربط الأعمدة يدوياً.'};
      }
      session.gradeMappings[key]=map;
    }
    const plan=buildFillPlan(session,grid,groups,{suppressSourceOutside:true});
    const review=pageRunReview(plan,{allowUnmatched:run.config.skipExtra===true});
    if(!review.ok)return {ok:false,reason:'يوجد مانع رصد في هذا الكشف؛ راجع نتيجة التحقق.',plan,review};
    return {ok:true,plan,review};
  }
  function batchTask(run){return run.jobs[run.index];}
  function batchSchedule(ms=250) {
    clearTimeout(batchTimer);
    batchTimer=setTimeout(batchTick,ms);
  }
  function batchCommit(run) {
    if(!batchWrite(BATCH_KEY,run)){clearTimeout(batchTimer);try{sessionStorage.removeItem(BATCH_KEY);}catch(_){}return false;}
    return true;
  }
  function batchShow(run,type='info') {
    setStatus(run.message,type);
    const ui=loadUi();ui.tab='batch';ui.collapsed=false;saveUi(ui);renderAll();
  }
  function batchPause(run,reason) {
    run.status='paused';run.message=reason;run.pausedAt=Date.now();
    batchCommit(run);clearTimeout(batchTimer);batchShow(run,'warn');
  }
  function batchFreshRefs() {
    const t=document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
    return {token:runtime.loadToken,table:t,row:t?.rows?.[1]||null,
      controls:['ctl00_PlaceHolderMain_ddlClass','ctl00_PlaceHolderMain_ddlSpecialty','ctl00_PlaceHolderMain_btnSearch'].map(x=>document.getElementById(x)),
      radios:['section','course','period','exam'].map(k=>batchRadioOptions(k).map(o=>o.element))};
  }
  function batchFresh(pending,requireGrid=false) {
    if(pending.origin!==runtime.loadToken)return true;
    if(!batchRefs||batchRefs.id!==pending.id)return false;
    const cur=batchFreshRefs(),old=batchRefs.refs;
    if(old.table!==cur.table||old.row!==cur.row)return true;
    if(requireGrid)return false;
    return old.controls.some((x,i)=>x!==cur.controls[i])||old.radios.some((list,i)=>list.length!==cur.radios[i].length||list.some((el,j)=>el!==cur.radios[i][j]));
  }
  function batchAction(run,kind,label,fn,extra={}) {
    const pending={id:`${Date.now()}-${Math.random().toString(36).slice(2)}`,origin:runtime.loadToken,at:Date.now(),kind,label,...extra};
    batchRefs={id:pending.id,refs:batchFreshRefs()};
    run.pending=pending;run.message=label;
    if(!batchCommit(run))return false;
    setStatus(label,'info');
    try{fn();}catch(e){batchPause(run,'تعذر تنفيذ إجراء نور؛ لم تتم إعادة المحاولة تلقائياً.');return false;}
    batchSchedule();return true;
  }
  function batchTrySelect(run,el,opt,label) {
    if(!el||el.disabled||!opt||opt.disabled)return false;
    return batchAction(run,'control',label,()=>{el.value=opt.value;el.dispatchEvent(new Event('change',{bubbles:true}));},{controlId:el.id,expectedValue:String(opt.value)});
  }
  function batchTryRadio(run,kind,label) {
    const opt=batchFindRadio(kind,label);
    if(!opt||opt.disabled)return false;
    return batchAction(run,'control',`اختيار ${label}`,()=>opt.element.click(),{radioKind:kind,expectedText:label});
  }
  function batchGoPage(run,grid,target,nextPhase) {
    const pager=pagerButtonForPage(target);
    if(!pager||!isElementVisible(pager))return batchPause(run,`رابط الصفحة ${target} غير متاح.`);
    return batchAction(run,'pager',`انتقال نور إلى الصفحة ${target}؛ سيُراجع الحفظ لاحقاً`,()=>pager.click(),{target,nextPhase,confirmed:false});
  }
  function batchSearch(run,nextPhase='scan') {
    const b=document.getElementById('ctl00_PlaceHolderMain_btnSearch');
    if(!b||b.disabled||!isElementVisible(b))return batchPause(run,'زر البحث في نور غير جاهز.');
    return batchAction(run,'search','جاري فتح كشف الفصل من نور',()=>b.click(),{nextPhase});
  }
  function batchSave(run) {
    const b=document.getElementById('ctl00_PlaceHolderMain_btnSave');
    if(!b||b.disabled||!isElementVisible(b))return batchPause(run,'لم يظهر زر حفظ نور؛ راجع الكشف دون إعادة التعبئة.');
    return batchAction(run,'save','طلب الحفظ من زر نور الأصلي؛ الحفظ غير مؤكد بعد',()=>b.click());
  }
  function batchCompleteTask(run,kind) {
    const job=batchTask(run);
    const records=Object.values(run.scanned||{});
    const skipped=records.flatMap(p=>p.skipped||[]);
    try { markReportVerified(run,records); } catch(_) {}
    run.results.push({id:job.id,label:`${job.classText} / ${job.sectionText}`,status:kind,students:job.students,pages:records.length,changed:records.reduce((a,p)=>a+p.changed,0),skipped});
    run.index++;
    run.pending=null;run.scanned={};run.verified={};run.touched=false;run.phase='configure';
    if(run.index>=run.jobs.length){
      run.status='done';run.finishedAt=Date.now();const n=run.results.reduce((sum,r)=>sum+(r.skipped?.length||0),0);run.message=n?`اكتمل رصد الطلاب الموجودين في الملف والتحقق منهم؛ تم تجاوز ${n} طالب غير موجود في الملف دون تعديل.`:'اكتمل الرصد والتحقق من الفصول المحددة.';batchCommit(run);batchShow(run,n?'warn':'good');return;
    }
    run.message='جاري الانتقال إلى الفصل التالي';if(batchCommit(run)){batchShow(run);batchSchedule();}
  }
  function batchAllIDs(records) {return Object.values(records||{}).flatMap(r=>r.ids);}
  function batchCoverage(records, expected, allowExtra=false) {
    const ids=batchAllIDs(records),expectedSet=new Set(expected);
    const matched=allowExtra?ids.filter(id=>expectedSet.has(id)):ids;
    return new Set(ids).size===ids.length&&matched.length===expected.length&&batchIdentityKey(matched)===batchIdentityKey(expected);
  }
  function batchPendingTick(run,job) {
    const p=run.pending;
    if(!p)return false;
    if(p.kind==='pager'&&!p.confirmed&&p.origin===runtime.loadToken) {
      const yes=pagerSaveConfirmationReady();
      if(yes){
        if(!batchContextMatches(run,job))return void batchPause(run,'تغيّر السياق قبل تأكيد نافذة حفظ الصفحة.');
        p.confirmed=true;p.at=Date.now();
        if(!batchCommit(run))return true;
        yes.click();batchSchedule();return true;
      }
    }
    const grid=detectNoorGrid();
    const fresh=batchFresh(p,['pager','search','save'].includes(p.kind));
    if(fresh&&p.kind==='control'){
      const selected=p.controlId?String(document.getElementById(p.controlId)?.value)===p.expectedValue:batchFindRadio(p.radioKind,p.expectedText)?.checked;
      if(!selected){batchPause(run,'لم يثبت اختيار نور المطلوب؛ راجع الاختيار ثم استأنف.');return true;}
      run.pending=null;if(batchCommit(run))batchSchedule(250);return true;
    }
    if(fresh&&p.kind==='pager'&&grid&&batchContextMatches(run,job)&&batchPageInfo(grid)?.page===p.target){
      run.pending=null;run.phase=p.nextPhase;if(batchCommit(run))batchSchedule();return true;
    }
    if(fresh&&p.kind==='search'&&grid&&batchContextMatches(run,job)){
      run.pending=null;run.phase=p.nextPhase;if(batchCommit(run))batchSchedule();return true;
    }
    if(fresh&&p.kind==='save'){
      run.pending=null;run.phase='verify-open';if(batchCommit(run))batchSchedule();return true;
    }
    if(Date.now()-p.at>25000){
      batchPause(run,p.kind==='save'?'لم يظهر تحديث مؤكد بعد طلب الحفظ. أعد فتح كشف الفصل ثم اضغط استئناف للتحقق فقط.':
        'لم يتأكد انتقال نور. لا يُعاد الإجراء تلقائياً؛ راجع الصفحة ثم استأنف.');
      return true;
    }
    batchSchedule(350);return true;
  }
  function batchTick() {
    if(batchBusy)return;
    batchBusy=true;
    try {
      const run=batchRun();
      if(!run||run.status!=='running')return;
      const job=batchTask(run),session=loadSession(),ctx=currentNoorContext();
      if(!job||run.version!==VERSION||Date.now()-run.started>45*60*1000)return batchPause(run,'انتهت صلاحية التشغيل؛ راجع آخر فصل قبل بدء تشغيل جديد.');
      if(batchDigest(session)!==run.digest)return batchPause(run,'تغير ملف الاستيراد أو الربط أثناء التشغيل؛ أوقفنا الرصد لحماية البيانات.');
      if(String(ctx.academicYear.value)!==run.year||String(ctx.semester.value)!==run.term)return batchPause(run,'تغيرت السنة أو الفصل الدراسي.');
      if(collectPostSaveErrors().length)return batchPause(run,'ظهر تنبيه تحقق من نور؛ راجعه قبل الاستئناف.');
      if(run.pending){batchPendingTick(run,job);return;}
      if(run.phase==='configure'){
        const cls=document.getElementById('ctl00_PlaceHolderMain_ddlClass');
        if(String(ctx.class.value)!==job.classValue){
          const opt=[...(cls?.options||[])].find(o=>String(o.value)===job.classValue);
          if(!batchTrySelect(run,cls,opt,`اختيار ${job.classText}`))batchPause(run,'الصف المطلوب غير متاح.');return;
        }
        if(batchLabel(ctx.specialty.text)!==batchLabel(run.specialty)){
          const spec=document.getElementById('ctl00_PlaceHolderMain_ddlSpecialty');
          const option=batchFindSpecialty(run.specialty,spec);
          if(!option||!batchTrySelect(run,spec,option.element,'اختيار '+run.specialty))batchPause(run,'القسم المحدد غير متاح لهذا الصف.');return;
        }
        for(const [kind,label] of [['section',job.sectionText],['course',run.config.course],['period',run.config.period],['exam',run.config.exam]]){
          const option=batchFindRadio(kind,label);
          if(!option)return batchPause(run,`الخيار «${label}» غير متاح أو غير فريد في ${job.classText} / ${job.sectionText}.`);
          if(!option.checked){if(!batchTryRadio(run,kind,label))batchPause(run,`تعذر اختيار «${label}».`);return;}
        }
        const currentGrid=detectNoorGrid(), info=batchPageInfo(currentGrid);
        if(currentGrid&&info&&info.page>1&&batchContextMatches(run,job))return batchGoPage(run,currentGrid,1,'scan');
        return batchSearch(run,'scan');
      }
      if(run.phase==='verify-open'){
        if(!batchContextMatches(run,job))return batchPause(run,'أعد فتح الكشف نفسه للتحقق من الحفظ.');
        return batchSearch(run,'verify');
      }
      const grid=detectNoorGrid(),pageInfo=batchPageInfo(grid);
      if(!grid||!pageInfo||!batchContextMatches(run,job))return batchPause(run,'لم يتأكد الكشف أو ترقيم الصفحات؛ توقف الرصد.');
      const first=pageInfo.page===1;
      const records=run.phase==='verify'?run.verified:run.scanned;
      if(!Object.keys(records).length&&!first)return batchGoPage(run,grid,1,run.phase);
      const p=pageInfo.page,expected=batchIDs(session,job);
      if(!expected)return batchPause(run,'الملف يحتوي هوية ناقصة أو مكررة في الفصل.');
      if(records[p])return batchPause(run,'تكرر الوصول إلى صفحة سبقت معالجتها؛ لم يُعاد الرصد.');
      const seen=new Set(batchAllIDs(records));
      if(new Set(pageInfo.ids).size!==pageInfo.ids.length||pageInfo.ids.some(id=>seen.has(id)))return batchPause(run,'تكررت هوية في الصفحة أو بين الصفحات؛ توقف الرصد دون إعادة التعبئة.');
      const expectedSet=new Set(expected),extra=grid.students.filter(st=>!expectedSet.has(st.id));
      if(extra.length&&!run.config.skipExtra)return batchPause(run,`توجد ${extra.length} هوية في نور غير موجودة في ملف الفصل. راجع الطلاب أو أوقف التشغيل وفعل خيار تجاوز غير الموجودين.`);
      if(run.phase==='verify'){
        const before=run.scanned[p];
        if(!before||batchIdentityKey(before.ids)!==batchIdentityKey(pageInfo.ids))return batchPause(run,'تغيرت قائمة الطلاب أو الصفحات عند إعادة التحقق.');
      }
      const check=batchLivePlan(run,job,grid,session);
      if(!check.ok){runtime.lastPlan=check.plan||null;return batchPause(run,check.reason);}
      const {plan}=check;
      if(run.phase==='verify'){
        if(plan.fillableCells!==0)return batchPause(run,'بقيت درجات مختلفة بعد الحفظ؛ لا تُعد التعبئة آلياً. راجع نور.');
        records[p]={ids:pageInfo.ids,changed:0,skipped:extra.map(st=>st.name)};
      }else if(run.phase==='scan'){
        // Mark an in-flight write before mutating fields, to forbid silent repeats after reload.
        const changed=plan.fillableCells;
        if(changed){
          run.touched=true;run.phase='writing';run.message=`تعبئة محلية للصفحة ${p}`;
          if(!batchCommit(run))return;
          const res=applyPlan(plan);
          const recheck=batchLivePlan(run,job,grid,loadSession());
          if(res.verifiedCells!==res.expectedCells||!recheck.ok||recheck.plan.fillableCells!==0)return batchPause(run,'تعذر التحقق من القيم بعد التعبئة. لا تحفظ قبل المراجعة.');
          run.phase='scan';
        }
        records[p]={ids:pageInfo.ids,changed,skipped:extra.map(st=>st.name)};
      } else return batchPause(run,'حالة رصد غير مؤكدة. لا يُعاد التنفيذ تلقائياً.');
      analyzeCurrentPage({persist:true,paint:true,quiet:true});
      if(!batchCommit(run))return;
      if(pageInfo.pages.includes(p+1))return batchGoPage(run,grid,p+1,run.phase);
      if(!batchCoverage(records,expected,run.config.skipExtra===true))return batchPause(run,'بقي طلاب من ملف الاستيراد لم يظهروا في كشف نور؛ راجع الفصل قبل المتابعة.');
      if(run.phase==='verify'){
        if(Object.keys(run.scanned).length!==Object.keys(run.verified).length)return batchPause(run,'عدد الصفحات اختلف عند التحقق.');
        return batchCompleteTask(run,'تم الحفظ والتحقق');
      }
      if(!run.touched)return batchCompleteTask(run,'مطابق مسبقاً');
      // For multiple pages the native pager saves the last page while returning to page 1.
      // Then re-read all pages; a confirmation alone is not proof of persistence.
      if(p>1){run.phase='verify';run.verified={};return batchGoPage(run,grid,1,'verify');}
      run.phase='verify-open';run.verified={};return batchSave(run);
    }catch(e){const run=batchRun();if(run?.status==='running')batchPause(run,'توقف آمن بسبب خطأ غير متوقع؛ راجع الكشف قبل متابعة الرصد.');}
    finally{batchBusy=false;}
  }
  function batchStart() {
    const session=loadSession(),ctx=currentNoorContext(),cfg=batchConfig(session),old=batchRun();
    if(old?.status==='running'||old?.status==='paused'){setStatus('يوجد تشغيل سابق؛ استأنفه أو أوقفه أولاً.', 'warn');return;}
    const jobs=batchJobs(session).filter(j=>cfg.selected.includes(j.id));
    if(!jobs.length||!discoverySelectionReady().ok||!cfg.specialty||!cfg.course||!cfg.period||!cfg.exam){setStatus('حدد السنة والفصل الدراسي والقسم والمادة والفترة والاختبار والفصول أولاً.', 'warn');return;}
    if(!batchFindSpecialty(cfg.specialty)){setStatus('القسم المحدد غير متاح في خيارات نور الحالية؛ اختر قسمًا صالحًا.', 'warn');return;}
    if(['course','period','exam'].some(k=>!batchFindRadio(k,cfg[k]))){setStatus('أحد الخيارات المحددة غير متاح في الكشف الحالي؛ اختره من نور ثم أعد الإعداد.', 'warn');return;}
    if(loadDiscovery().active){setStatus('أوقف اكتشاف الفصول قبل الرصد الجماعي.', 'warn');return;}
    if(!smartBatchScopeOK(session,jobs,cfg,ctx)){setStatus('خيارات الرصد لا تطابق سياق القالب الذكي. اختر القسم والمادة والفترة والاختبار المطابقة.','warn');return;}
    const check=batchSourceIssues(session,jobs);
    if(check.issues.length||check.cross){setStatus('توقف قبل الرصد — '+batchSourceWarning(check)+'؛ راجع الملفات المستوردة والربط في الإعداد.','warn');return;}
    const all=[];
    for(const job of jobs){const ids=batchIDs(session,job);if(!ids){setStatus('توجد هوية ناقصة أو مكررة في مصدر فصل محدد.', 'warn');return;}all.push(...ids);}
    if(new Set(all).size!==all.length){setStatus('هناك هوية واحدة مرتبطة بأكثر من فصل محدد.', 'warn');return;}
    if(!confirm(`بدء الرصد التجريبي لـ ${jobs.length} فصل/فصول (${all.length} طالب)؟\n${ctx.academicYear.text} — ${ctx.semester.text}\nالقسم: ${cfg.specialty}\n${cfg.course} — ${cfg.period} — ${cfg.exam}\nسيعبئ المساعد القيم المختلفة ويحفظ باستخدام أزرار نور الأصلية، ثم يتحقق من إعادة قراءة الدرجات. احفظ أو ألغِ أي تعديلات يدوية معلقة من نور قبل البدء. ${cfg.skipExtra?'سيتم تجاوز أي طالب في نور غير موجود في الملف دون تعديل درجاته، مع تسجيله في النتيجة.':'سيتوقف عند أي طالب غير موجود في الملف.'}
توقف عند أي مشكلة.`))return;
    const run={version:VERSION,status:'running',started:Date.now(),year:String(ctx.academicYear.value),term:String(ctx.semester.value),yearText:ctx.academicYear.text,termText:ctx.semester.text,specialty:cfg.specialty,config:cfg,digest:batchDigest(session),jobs,index:0,phase:'configure',pending:null,scanned:{},verified:{},results:[],touched:false,message:'البدء باختيار الفصل الأول'};
    const ui=loadUi();ui.studentQuery='';ui.studentGradeFilter='';ui.studentMin='';ui.studentMax='';ui.studentSort='native';saveUi(ui);applyCurrentStudentFilter();
    if(!batchWrite(BATCH_CONFIG_KEY,cfg)||!batchCommit(run))return;batchShow(run);batchSchedule();
  }
  function batchResume() {
    const run=batchRun();if(!run||run.status!=='paused')return;
    const job=batchTask(run);
    if(run.pending){
      const p=run.pending;
      // Never retry a save whose outcome is uncertain. Allow resuming only from a fresh UI.
      if(!batchFresh(p,false)){setStatus('أعد فتح الكشف أو أكمل التنقل من نور أولاً؛ لن يُعاد الإرسال تلقائياً.', 'warn');return;}
      if(p.kind==='save'){
        if(!batchContextMatches(run,job)){setStatus('أعد فتح نفس الفصل وفترته واختباره للتحقق.', 'warn');return;}
        run.pending=null;run.phase='verify';run.verified={};
      }else if(p.kind==='pager'){
        if(!batchContextMatches(run,job)||batchPageInfo(detectNoorGrid())?.page!==p.target){setStatus('افتح الصفحة المطلوبة من نور أولاً.', 'warn');return;}
        run.pending=null;run.phase=p.nextPhase;
      }else if(p.kind==='search'){
        if(!batchContextMatches(run,job)||!detectNoorGrid()){setStatus('افتح الكشف المستهدف أولاً.', 'warn');return;}
        run.pending=null;run.phase=p.nextPhase;
      }else run.pending=null;
    }else if(run.touched){
      setStatus('يوجد رصد جزئي غير مؤكد. أوقف التشغيل وراجع الكشف ثم ابدأ تشغيل جديد؛ لن يُعاد رصد تلقائي.', 'warn');return;
    }else{run.phase='configure';run.scanned={};run.verified={};}
    run.status='running';run.message='استئناف التحقق من الحالة الحالية';
    if(batchCommit(run)){batchShow(run);batchSchedule();}
  }
  function batchStop() {
    const run=batchRun();if(!run||!['running','paused'].includes(run.status))return;
    if(!confirm('إيقاف الرصد الجماعي؟ قد تكون الصفحة الحالية معبأة أو محفوظة جزئياً. راجع نور قبل بدء تشغيل جديد.'))return;
    run.status='stopped';run.message='توقف التشغيل بأمر المعلم؛ راجع آخر فصل.';batchCommit(run);clearTimeout(batchTimer);batchShow(run,'warn');
  }
  function renderBatchPane() {
    const session=loadSession(),ctx=currentNoorContext(),cfg=batchConfig(session),jobs=batchJobs(session),run=batchRun();
    const active=run&&['running','paused'].includes(run.status);
    const sel=(kind,label)=>{const opts=kind==='specialty'?batchSpecialtyOptions():batchRadioOptions(kind),values=unique(opts.map(o=>o.text));if(cfg[kind]&&!values.includes(cfg[kind]))values.push(cfg[kind]);
      return `<label>${label}<select data-batch-choice="${kind}" ${active?'disabled':''}><option value="">— اختر —</option>${values.map(t=>`<option value="${escapeHtml(t)}" ${t===cfg[kind]?'selected':''}>${escapeHtml(t)}</option>`).join('')}</select></label>`;};
    const selectedJobs=jobs.filter(j=>cfg.selected.includes(j.id)),targetCount=selectedJobs.reduce((n,j)=>n+j.students,0);
    const sourceCheck=active?{issues:[],cross:0}:batchSourceIssues(session,selectedJobs),sourceBlocked=!!(sourceCheck.issues.length||sourceCheck.cross);
    const results=run?.results||[],job=run&&batchTask(run);
    const completedStudents=results.reduce((n,r)=>n+r.students,0),completedPages=results.reduce((n,r)=>n+r.pages,0),changedCount=results.reduce((n,r)=>n+(r.changed||0),0),skippedCount=results.reduce((n,r)=>n+(r.skipped?.length||0),0);
    const duration=run?.finishedAt&&run.started?Math.round((run.finishedAt-run.started)/1000):null;
    return `<div class="m85-ready"><b>الرصد الجماعي — نسخة تجريبية</b><br>السنة: ${escapeHtml(ctx.academicYear.text||'—')} · الفصل الدراسي: ${escapeHtml(ctx.semester.text||'—')} · القسم الحالي في نور: ${escapeHtml(ctx.specialty.text||'—')}</div>
    <div class="m85-section"><div class="m85-section-title">1. خيارات الرصد</div><div class="m85-section-body"><div class="m85-grid" style="grid-template-columns:repeat(auto-fit,minmax(165px,1fr))">${sel('specialty','القسم')}${sel('course','المادة')}${sel('period','الفترة')}${sel('exam','الاختبار')}</div><div class="m85-note">تُقرأ الخيارات من نور. يطبّق القسم المحدد على الفصول المختارة ويعاد التحقق منه قبل الرصد. إذا اختلفت المواد أو الفترات بحسب القسم، اختر القسم في نور أولاً لتحديث الخيارات. لا يختار المساعد بديلاً تلقائياً.</div><label class="m85-inline" style="margin-top:10px"><input type="checkbox" data-batch-option="skip-extra" ${cfg.skipExtra?'checked':''} ${active?'disabled':''}> تجاوز الطلاب الموجودين في نور وغير الموجودين في الملف (تبقى درجاتهم كما هي)</label></div></div>
    <div class="m85-section"><div class="m85-section-title">2. الفصول المستهدفة</div><div class="m85-section-body"><div class="m85-inline"><button type="button" class="m85-btn light" data-act="batch-all" ${active?'disabled':''}>تحديد الكل</button><button type="button" class="m85-btn light" data-act="batch-current" ${active?'disabled':''}>الفصل الحالي فقط</button><button type="button" class="m85-btn light" data-act="batch-none" ${active?'disabled':''}>إلغاء التحديد</button></div>
    <table><thead><tr><th>اختيار</th><th>الصف / الفصل</th><th>طلاب الملف</th></tr></thead><tbody>${jobs.map(j=>`<tr><td><input type="checkbox" data-batch-job="${escapeHtml(j.id)}" ${cfg.selected.includes(j.id)?'checked':''} ${active?'disabled':''}></td><td>${escapeHtml(j.classText)} / ${escapeHtml(j.sectionText)}</td><td>${j.students}</td></tr>`).join('')}</tbody></table><div class="m85-note">الفصول المعروضة مرتبطة بالمصادر؛ ستُطابق مع كشوف القسم المحدد في نور. استخدم ملف القسم الصحيح.</div></div></div>
    ${run?`<div class="m85-section"><div class="m85-section-title">تقدم ${run.version!==VERSION?'التشغيل السابق':'التشغيل'}: ${run.index}/${run.jobs.length} فصول</div><div class="m85-section-body"><div style="height:7px;background:#e9efed;border-radius:8px;overflow:hidden"><div style="height:100%;background:#087f70;width:${Math.max(0,Math.min(100,100*run.index/Math.max(1,run.jobs.length)))}%"></div></div><p class="m85-note">القسم: ${escapeHtml(run.specialty||'—')}${duration!=null?' · مدة التشغيل '+Math.floor(duration/60)+' د '+duration%60+' ث':''}</p><div class="m85-grid"><div class="m85-stat"><b>${completedStudents}</b><span>طلاب الملف المكتملون</span></div><div class="m85-stat"><b>${completedPages}</b><span>صفحات مكتملة</span></div><div class="m85-stat"><b>${changedCount}</b><span>خلايا معدلة</span></div><div class="m85-stat"><b>${skippedCount}</b><span>طلاب متجاوزون</span></div></div><p>${escapeHtml(run.message||'')}${job?' — '+escapeHtml(job.classText+' / '+job.sectionText):''}</p><table><thead><tr><th>الفصل</th><th>الطلاب</th><th>الصفحات</th><th>خلايا معدلة</th><th>طلاب غير موجودين في الملف</th><th>الحالة</th></tr></thead><tbody>${results.map(x=>`<tr><td>${escapeHtml(x.label)}</td><td>${x.students}</td><td>${x.pages}</td><td>${x.changed}</td><td>${x.skipped?.length?`<div style="text-align:right;color:#875b12"><strong>${x.skipped.length} — تم التجاوز</strong><ul style="margin:4px 0;padding-inline-start:18px">${x.skipped.map(n=>`<li>${escapeHtml(n||'طالب غير معروف الاسم')}</li>`).join('')}</ul></div>`:'0'}</td><td><span class="m85-grade-pill" style="color:${x.skipped?.length?'#92570c':x.status==='مطابق مسبقاً'?'#2563a3':'#087c72'}">${escapeHtml(x.status)}${x.skipped?.length?' (مع تجاوز)':''}</span></td></tr>`).join('')}</tbody></table></div></div>`:''}
    ${sourceBlocked?`<div class="m85-note m85-warn"><b>تعارض في مصادر الرصد — لم يُرسل شيء إلى نور.</b><p>${escapeHtml(batchSourceWarning(sourceCheck))}</p><button type="button" class="m85-btn light" data-tab="setup">مراجعة الملفات والربط</button></div>`:''}
    <div class="m85-inline">${active?`<button type="button" class="m85-btn warn" data-act="batch-pause" ${run.status==='paused'?'disabled':''}>إيقاف مؤقت</button><button type="button" class="m85-btn primary" data-act="batch-resume" ${run.status!=='paused'?'disabled':''}>استئناف</button><button type="button" class="m85-btn danger" data-act="batch-stop">إيقاف</button>`:`<button type="button" class="m85-btn success m85-main-action" data-act="batch-start" ${!targetCount||sourceBlocked?'disabled':''}>بدء الرصد والتحقق · ${cfg.selected.length} فصل / ${targetCount} ${sourceBlocked?'صف بيانات':'طالب'}</button>`}</div>
    <div class="m85-note m85-warn">ابدأ بفصل واحد لاختبار التنقل والحفظ. لا تعتبر الدرجة محفوظة حتى تعاد قراءة الكشف ومطابقتها. لا تترك تعديلات يدوية معلقة ولا تغيّر اختيارات نور أثناء التشغيل.</div>`;
  }

  // ---------- Presentation-only tools and report studio ----------
  function sortOptions(value,native=false){
    return (native?[['native','ترتيب نور']]:[]).concat([['name','الاسم أبجدياً'],['high','أعلى نسبة أولاً'],['low','أقل نسبة أولاً'],['incomplete','غير المكتمل أولاً']]).map(([v,t])=>`<option value="${v}" ${value===v?'selected':''}>${t}</option>`).join('');
  }
  function reportRangeMatches(s,min='',max=''){
    if(min===''&&max==='')return true;
    const lo=min===''?0:Number(min),hi=max===''?100:Number(max);
    return !!s?.complete&&Number.isFinite(s.percent)&&Number.isFinite(lo)&&Number.isFinite(hi)&&lo>=0&&hi<=100&&lo<=hi&&s.percent>=lo&&s.percent<=hi;
  }
  function orderedStudents(rows,sort='name'){
    if(sort==='native')return [...rows];
    const name=(a,b)=>compareArabicNames(a.name,b.name);
    return [...rows].sort((a,b)=>{
      if(sort==='incomplete')return Number(a.complete)-Number(b.complete)||name(a,b);
      if(sort==='high'||sort==='low'){
        if(!!a.complete!==!!b.complete)return a.complete?-1:1;
        if(a.complete&&b.complete){const d=sort==='high'?b.percent-a.percent:a.percent-b.percent;if(d)return d;}
      }
      return name(a,b);
    });
  }
  function renderSortedPageList(grid,analysis,ui){
    if(ui.studentSort==='native')return '';
    const byRow=new Map(grid.students.map((s,i)=>[s.row,i]));const rows=(analysis?.students||[]).filter(s=>byRow.has(s.row)).map(s=>({...s,rowIndex:byRow.get(s.row)})).filter(s=>!s.row.classList.contains('m85-filter-hidden'));
    return `<div style="margin-top:12px"><b>قائمة تنقل مرتبة — الصفحة الحالية</b><div class="m85-table-wrap" style="max-height:265px;overflow:auto"><table><thead><tr><th>الطالب</th><th>النسبة</th><th>التقدير</th><th>فتح الخانة</th></tr></thead><tbody>${orderedStudents(rows,ui.studentSort).map(s=>`<tr><td>${escapeHtml(s.name)}</td><td>${s.complete?s.percent+'%':'—'}</td><td>${escapeHtml(s.gradeLabel)}</td><td><button type="button" class="m85-btn light" data-act="student-jump" data-row="${s.rowIndex}">انتقال للطالب</button></td></tr>`).join('')||'<tr><td colspan="4">لا نتائج مطابقة.</td></tr>'}</tbody></table></div></div>`;
  }
  function markReportVerified(run,records){
    const grid=detectNoorGrid();if(!grid)return false;
    const store=loadAnalysisStore(),key=analysisContextKey(analysisContextMeta(grid)),g=store.groups[key];
    if(!g||g.batchGeneration!==String(run.started))return false;
    const expected=records.flatMap(r=>r.ids),actual=Object.values(g.pages||{}).flatMap(p=>p.students.map(s=>s.id));
    if(expected.length!==actual.length||new Set(actual).size!==actual.length||batchIdentityKey(expected)!==batchIdentityKey(actual)||Object.keys(g.pages).length!==records.length)return false;
    g.verified=true;g.verifiedAt=nowIso();g.expectedPages=Object.keys(g.pages).map(Number).sort((a,b)=>a-b);g.skippedCount=records.reduce((n,r)=>n+(r.skipped?.length||0),0);
    return saveAnalysisStore(store);
  }
  function reportGroups(){
    return Object.values(loadAnalysisStore().groups||{}).filter(g=>g?.key&&g.meta&&Object.keys(g.pages||{}).length).sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  }
  function reportGroupLabel(g){
    const m=g.meta||{};return [m.classText+' / '+m.sectionText,m.courseText,m.periodText,m.examText,m.specialtyText||'قسم غير محفوظ',m.academicYearText,m.semesterText].filter(Boolean).join(' — ');
  }
  function selectedReportGroup(ui=loadUi(),groups=reportGroups()){
    return groups.find(g=>g.key===ui.reportKey)||currentAnalysisGroup(detectNoorGrid())||latestAnalysisGroupForCurrentContext()||groups[0]||null;
  }
  function reportCoverage(g){
    const pages=Object.keys(g.pages||{}).map(Number).sort((a,b)=>a-b),expected=g.expectedPages;
    const ids=Object.values(g.pages||{}).flatMap(p=>(p.students||[]).map(s=>s.id));
    const uniqueIds=ids.every(Boolean)&&new Set(ids).size===ids.length;
    const complete=Array.isArray(expected)&&expected.length>0&&JSON.stringify(pages)===JSON.stringify(expected)&&uniqueIds;
    return {pages,expected,complete,verified:complete&&g.verified===true,label:!uniqueIds?'تكرار أو نقص هويات — راجع الكشف':g.verified===true&&complete?'تم التحقق من الحفظ أو المطابقة':complete?'صفحات مجمعة — الحفظ غير مؤكد':'تغطية الصفحات غير مكتملة أو غير مؤكدة'};
  }
  function reportStats(students,scale){
    const complete=students.filter(s=>s.complete&&Number.isFinite(s.percent)),ps=complete.map(s=>s.percent);
    const counts=Object.fromEntries((scale?.bands||[]).map(b=>[b.label,0]));
    complete.forEach(s=>{counts[s.gradeLabel]=(counts[s.gradeLabel]||0)+1;});
    const fail=complete.filter(s=>s.gradeLabel==='راسب').length;
    const weak=complete.filter(s=>s.gradeLabel==='راسب'||s.gradeLabel==='ضعيف').length;
    const avg=ps.length?round2(ps.reduce((a,b)=>a+b,0)/ps.length):null;
    const sorted=[...ps].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
    return {scale,counts,students,complete,average:avg,median:sorted.length?round2(sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2):null,highest:ps.length?Math.max(...ps):null,lowest:ps.length?Math.min(...ps):null,fail,weak,nonFailRate:complete.length?round2(100*(complete.length-fail)/complete.length):null,incomplete:students.length-complete.length};
  }
  function reportKpis(sum){
    const pct=n=>n==null?'—':n+'%';
    return [['الطلاب',sum.students.length],['مكتمل',sum.complete.length],['غير مكتمل',sum.incomplete],['متوسط النسبة',pct(sum.average)],['الوسيط',pct(sum.median)],['أعلى نسبة',pct(sum.highest)],['أقل نسبة',pct(sum.lowest)],['ضعيف / راسب',sum.weak],['غير الراسبين من المكتملين',pct(sum.nonFailRate)]].map(([l,v])=>`<div class="m85-stat"><b>${v}</b><span>${l}</span></div>`).join('');
  }
  function comparableReportGroups(base,groups=reportGroups()){
    const m=base?.meta||{};
    if(!m.specialtyText||!m.academicYearValue||!m.semesterValue||!m.courseText||!m.periodText||!m.examText)return [];
    const keys=['academicYearValue','semesterValue','specialtyText','courseText','periodText','examText'];
    const seen=new Set();
    return groups.filter(g=>g.scaleKey===base.scaleKey&&keys.every(k=>batchLabel(g.meta[k])===batchLabel(m[k]))&&reportCoverage(g).complete).filter(g=>{
      const key=[g.meta.classValue,g.meta.sectionValue].join('|');if(seen.has(key))return false;seen.add(key);return true;
    });
  }
  function reportComponentRows(students){
    const groups=new Map();
    for(const s of students){
      for(const f of s.fields||[]){
        if(!Number.isFinite(f.value)||!Number.isFinite(f.max)||f.max<=0||f.value<0||f.value>f.max)continue;
        const key=f.label+'|'+f.max, g=groups.get(key)||{label:f.label,max:f.max,sum:0,n:0};g.sum+=f.value;g.n++;groups.set(key,g);
      }
    }
    return [...groups.values()].map(g=>({...g,average:round2(g.sum/g.n),percent:round2(g.sum/(g.n*g.max)*100)}));
  }
  function reportComparisonRows(groups){
    return groups.map(g=>{
      const sum=reportStats(mergedAnalysisStudents(g),scaleDefinition(g.scaleKey)),c=reportCoverage(g);
      return {label:g.meta.classText+' / '+g.meta.sectionText,...sum,pages:c.pages.length,verified:c.verified};
    }).sort((a,b)=>compareArabicNames(a.label,b.label));
  }
  function reportSettingsHTML(settings){
    return `<div class="m85-section"><div class="m85-section-title">بيانات رأس التقرير</div><div class="m85-section-body"><div class="m85-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))"><label>الإدارة التعليمية<input type="text" data-role="report-administration" value="${escapeHtml(settings.reportEducationAdministration||'')}" placeholder="الإدارة"></label><label>المدرسة<input type="text" data-role="report-school" value="${escapeHtml(settings.reportSchoolName||'')}" placeholder="اسم المدرسة"></label><label>المعلم<input type="text" data-role="report-teacher" value="${escapeHtml(settings.reportTeacherName||'')}" placeholder="اسم المعلم"></label></div></div></div>`;
  }
  function reportComponentTable(rows){
    return rows.length?`<div class="m85-table-wrap"><table><thead><tr><th>مكون التقييم</th><th>عدد القيم</th><th>متوسط الدرجة</th><th>متوسط النسبة</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.label)}</td><td>${r.n}</td><td>${r.average} / ${r.max}</td><td>${r.percent}%</td></tr>`).join('')}</tbody></table></div>`:'<p class="m85-note">تفاصيل المكونات غير محفوظة في هذه اللقطة القديمة؛ اجمع الصفحات مجدداً لإظهارها.</p>';
  }
  function comparisonTable(rows){
    return `<div class="m85-table-wrap"><table><thead><tr><th>الفصل</th><th>الطلاب</th><th>المكتمل</th><th>المتوسط</th><th>ضعيف / راسب</th><th>التغطية</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.label)}</td><td>${r.students.length}</td><td>${r.complete.length}</td><td>${r.average==null?'—':r.average+'%'} <div class="m85-report-bar"><i style="width:${r.average||0}%"></i></div></td><td>${r.weak}</td><td>${r.verified?'متحقق':'لقطات مجمعة'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function comparisonGrades(rows,scale){
    const bands=scale?.bands||[];
    return `<div class="m85-table-wrap"><table><thead><tr><th>الفصل</th>${bands.map(b=>`<th>${escapeHtml(b.label)}</th>`).join('')}<th>غير مكتمل</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.label)}</td>${bands.map(b=>`<td>${r.counts[b.label]||0}</td>`).join('')}<td>${r.incomplete}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function renderReportPane(){
    const ui=loadUi(),groups=reportGroups(),g=selectedReportGroup(ui,groups),settings=loadSession().settings||{};
    if(!g)return reportSettingsHTML(settings)+'<div class="m85-note m85-warn">لا يوجد تقرير محفوظ. اجمع تحليل الصفحات أو أكمل الرصد الجماعي أولاً.</div>';
    const coverage=reportCoverage(g),sum=reportStats(mergedAnalysisStudents(g),scaleDefinition(g.scaleKey)),meta=g.meta;
    const ordered=orderedStudents(sum.students,ui.reportSort),comp=comparableReportGroups(g,groups);
    const options=groups.map(x=>`<option value="${escapeHtml(x.key)}" ${x.key===g.key?'selected':''}>${escapeHtml(reportGroupLabel(x))}</option>`).join('');
    const gradeOptions=(sum.scale?.bands||[]).map(b=>`<option ${ui.reportGradeFilter===b.label?'selected':''}>${escapeHtml(b.label)}</option>`).join('');
    const rows=ordered.map((s,i)=>`<tr data-report-student-row data-report-name="${escapeHtml(s.name)}" data-report-id="${escapeHtml(s.id||'')}" data-report-grade="${escapeHtml(s.gradeLabel)}" data-report-percent="${s.complete?s.percent:''}"><td>${i+1}</td><td>${escapeHtml(s.name)}</td><td>${s.complete?s.total+' / '+s.maxTotal:'—'}</td><td>${s.complete?s.percent+'%':'—'}</td><td><span class="m85-grade-pill" style="color:${(sum.scale?.bands||[]).find(b=>b.label===s.gradeLabel)?.color||'#64748b'}">${escapeHtml(s.gradeLabel)}</span></td></tr>`).join('');
    return `${reportSettingsHTML(settings)}<div class="m85-section"><div class="m85-section-title">اختر تقريراً محفوظاً</div><div class="m85-section-body"><select data-role="report-key">${options}</select><div class="m85-note">${escapeHtml(coverage.label)} · صفحات ${coverage.pages.join('، ')}${coverage.expected?' من '+coverage.expected.length:''} · آخر لقطة ${escapeHtml(g.updatedAt||'')}</div>${!meta.specialtyText?'<div class="m85-note m85-warn">هذا تقرير قديم لا يتضمن القسم؛ يمكن طباعته منفرداً ولا يدمج مع تقارير أقسام أخرى.</div>':''}</div></div>
    <div class="m85-ready"><b>${escapeHtml(reportGroupLabel(g))}</b><br>${escapeHtml(coverage.label)}${g.skippedCount?' · '+g.skippedCount+' طالب خارج المصدر (يظهر في كشف نور إن كانت له درجات)':''}</div>
    <div class="m85-grid">${reportKpis(sum)}</div><div class="m85-section"><div class="m85-section-title">توزيع التقديرات — الطلاب مكتملو الدرجات</div><div class="m85-section-body">${renderAnalysisBars(sum)}</div></div>
    <div class="m85-section"><div class="m85-section-title">تحليل مكونات التقييم</div><div class="m85-section-body">${reportComponentTable(reportComponentRows(sum.students))}</div></div>
    <div class="m85-section"><div class="m85-section-title">مقارنة الفصول — السياق والسلم نفسيهما</div><div class="m85-section-body">${comp.length>1?comparisonTable(reportComparisonRows(comp))+comparisonGrades(reportComparisonRows(comp),sum.scale)+'<button type="button" class="m85-btn primary" data-act="print-comparison">طباعة مقارنة الفصول</button>':'<p class="m85-note">اجمع تقارير فصلين أو أكثر بالقسم والمادة والفترة والاختبار والسلم نفسها، مع تغطية الصفحات، لعرض المقارنة.</p>'}</div></div>
    <div class="m85-section"><div class="m85-section-title">كشف الطلاب</div><div class="m85-section-body"><div class="m85-filterbar"><label>الاسم أو السجل<input type="text" data-role="report-search" value="${escapeHtml(ui.reportQuery)}" placeholder="ابحث عن طالب"></label><label>التقدير<select data-role="report-grade-filter"><option value="">كل التقديرات</option>${gradeOptions}<option ${ui.reportGradeFilter==='غير مكتمل'?'selected':''}>غير مكتمل</option></select></label><label>من %<input type="number" min="0" max="100" data-role="report-min" value="${escapeHtml(ui.reportMin)}"></label><label>إلى %<input type="number" min="0" max="100" data-role="report-max" value="${escapeHtml(ui.reportMax)}"></label><label>الترتيب<select data-role="report-sort">${sortOptions(ui.reportSort)}</select></label><span class="m85-chip" data-role="report-filter-count">${sum.students.length} طالب</span></div><div class="m85-inline"><button type="button" class="m85-btn primary" data-act="print-analysis">معاينة وطباعة الكشف المصفّى</button><button type="button" class="m85-btn light" data-act="reset-report-filter">إعادة ضبط التصفية</button></div><div class="m85-table-wrap"><table><thead><tr><th>#</th><th>الطالب</th><th>المجموع</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>${rows}</tbody></table></div></div></div>`;
  }
  function printableReport(title,context,content){
    const settings=loadSession().settings||{},w=window.open('','_blank');
    if(!w){setStatus('اسمح بالنوافذ المنبثقة لفتح معاينة التقرير.','warn');return;}
    const safe=escapeHtml;
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${safe(title)}</title><style>
    @page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:12px Tahoma,Arial,sans-serif;color:#173d39;margin:24px;background:white}h1{font-size:23px;margin:8px 0}h2{font-size:15px;margin:18px 0 8px;color:#075e58}header{border-top:7px solid #087c72;border-bottom:1px solid #c9dcd7;padding:14px 0;display:grid;grid-template-columns:1.5fr 1fr;gap:14px}header aside{padding:10px;border:1px solid #dce8e5;border-radius:8px;line-height:1.8}header p{line-height:1.8;margin:4px 0}.m85-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}.m85-stat{border:1px solid #dce8e5;border-inline-start:3px solid #087c72;border-radius:8px;padding:9px}.m85-stat b{display:block;font-size:20px}.m85-stat span{font-size:10px;color:#536d68}.m85-bars{display:flex;align-items:flex-end;justify-content:center;gap:8px;height:164px;border-bottom:1px solid #b9cfcb;padding:6px 0}.m85-bar-item{flex:1;min-width:0;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:156px}.m85-bar{width:60%;max-width:34px;border-radius:5px 5px 0 0}.m85-bar-count{font-weight:bold;font-size:11px}.m85-bar-label{font-size:9px;height:24px;margin-top:3px;color:#475569}table{width:100%;border-collapse:collapse;font-size:10px;table-layout:auto}th,td{padding:7px 6px;border:1px solid #dce8e5;text-align:right;vertical-align:middle}th{background:#e8f4f0;color:#075e58}tr:nth-child(even){background:#f7faf9}thead{display:table-header-group}tr{break-inside:avoid}.m85-report-bar{height:6px;background:#dce8e5;border-radius:3px;overflow:hidden}.m85-report-bar i{height:100%;display:block;background:#087c72}.m85-note{font-size:10px;color:#526964;line-height:1.7}.m85-grade-pill{font-weight:700}.actions{margin-bottom:14px}.actions button{background:#087c72;color:white;border:0;border-radius:7px;padding:10px 16px;font:inherit;cursor:pointer}.footer{border-top:1px solid #dde8e5;margin-top:14px;padding-top:8px;font-size:9px;color:#536d68;display:flex;justify-content:space-between}@media print{body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.actions{display:none}header,.m85-grid,.m85-bars,h2{break-inside:avoid}h2{break-after:avoid}}
    </style></head><body><div class="actions"><button onclick="window.print()">طباعة / حفظ PDF</button></div><header><div><h1>${safe(title)}</h1><p>${safe(context)}</p><p>تاريخ إصدار التقرير: ${safe(new Date().toLocaleString('ar-SA',{numberingSystem:'latn'}))}</p></div><aside><b>الإدارة التعليمية:</b> ${safe(settings.reportEducationAdministration||'—')}<br><b>المدرسة:</b> ${safe(settings.reportSchoolName||'—')}<br><b>المعلم:</b> ${safe(settings.reportTeacherName||'—')}</aside></header>${content}<div class="footer"><span>توقيع المعلم: __________________</span><span>M85 Noor Grades Assistant — M0HM3D85</span></div></body></html>`);
    w.document.close();
  }
  function printCurrentAnalysisReport(){
    const ui=loadUi(),g=selectedReportGroup(ui);if(!g)return setStatus('لا يوجد تقرير محفوظ.','warn');
    const students=orderedStudents(filterAnalysisStudents(mergedAnalysisStudents(g),ui.reportQuery,ui.reportGradeFilter).filter(s=>reportRangeMatches(s,ui.reportMin,ui.reportMax)),ui.reportSort);
    if(!students.length)return setStatus('لا توجد نتائج مطابقة للطباعة.','warn');
    const sum=reportStats(students,scaleDefinition(g.scaleKey)),c=reportCoverage(g);
    const rows=students.map((s,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(s.name)}</td><td>${s.complete?s.total+' / '+s.maxTotal:'—'}</td><td>${s.complete?s.percent+'%':'—'}</td><td>${escapeHtml(s.gradeLabel)}</td></tr>`).join('');
    const filters=[ui.reportQuery?'بحث مفعّل':'',ui.reportGradeFilter,ui.reportMin!==''?'من '+ui.reportMin+'%':'',ui.reportMax!==''?'إلى '+ui.reportMax+'%':''].filter(Boolean).join(' — ');
    printableReport('تقرير التحصيل الدراسي',reportGroupLabel(g),`<p class="m85-note">${escapeHtml(c.label)} · الصفحات: ${c.pages.join('، ')} · المعروض: ${students.length} من ${mergedAnalysisStudents(g).length}${filters?' · التصفية: '+escapeHtml(filters):''}. الإحصاءات محسوبة على الطلاب الظاهرين فقط، والنسب للدرجات المكتملة.</p><div class="m85-grid">${reportKpis(sum)}</div><h2>توزيع التقديرات</h2>${renderAnalysisBars(sum)}<h2>تحليل مكونات التقييم</h2>${reportComponentTable(reportComponentRows(students))}<h2>كشف الطلاب</h2><table><thead><tr><th>#</th><th>الطالب</th><th>المجموع</th><th>النسبة</th><th>التقدير</th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  function printComparisonReport(){
    const g=selectedReportGroup(),groups=comparableReportGroups(g);
    if(groups.length<2)return setStatus('لا توجد تقارير فصول قابلة للمقارنة.','warn');
    const m=g.meta,rows=reportComparisonRows(groups);
    printableReport('تقرير مقارنة الفصول',[m.academicYearText,m.semesterText,m.specialtyText,m.courseText,m.periodText,m.examText].join(' — '),`<p class="m85-note">المقارنة تشمل ${groups.length} فصول لها صفحات مجمعة ضمن السياق نفسه. المتوسط للطلاب مكتملو الدرجات فقط. اللقطات غير المتحققة لا تثبت الحفظ.</p>${comparisonTable(rows)}<h2>توزيع التقديرات حسب الفصل</h2>${comparisonGrades(rows,scaleDefinition(g.scaleKey))}`);
  }
  function renderHelpPane(){
    const items=[
      ['١. تجهيز نور','اختر السنة والفصل الدراسي في نور. اعتمد اكتشاف الفصول من الإعداد قبل الرصد الجماعي.'],
      ['٢. استيراد الملف','ارفع ملف Excel أو CSV. تأكد من رقم السجل واسم الطالب؛ عمود الملاحظات يُتجاهل تلقائياً. يمكنك تنزيل قالب فارغ بعد جمع صفحات الكشف.'],
      ['٣. الربط','راجع ربط أوراق المصدر بالفصول، ثم افتح كشفًا حقيقيًا واربط أعمدة الدرجات.'],
      ['٤. الرصد الجماعي','اختر القسم والمادة والفترة والاختبار والفصول. ابدأ بفصل واحد. تحقق من الخيارات قبل التأكيد.'],
      ['٥. معالجة الاستثناءات','فعّل تجاوز الطلاب غير الموجودين في الملف فقط إن كنت تريد إبقاء درجاتهم دون تغيير. التكرار أو نقص طلاب الملف يوقف الرصد.'],
      ['٦. التصفية والتحليل','ابحث بالاسم أو السجل، واختر التقدير أو نطاق النسبة. قائمة التنقل المرتبة تقودك إلى خانات نور دون تغيير ترتيبها.'],
      ['٧. التقارير','اختر لقطة الفصل من التقارير، أدخل المدرسة والإدارة والمعلم، ثم صفّ الكشف أو اطبع مقارنة الفصول. اللقطات القديمة قد لا تثبت الحفظ أو تغطية الصفحات.'],
      ['٨. عند توقف الرصد','راجع رسالة الحالة وآخر كشف. لا تعد إرسال الحفظ غير المؤكد. قارن الدرجات في نور قبل بدء تشغيل جديد.']
    ];
    return `<div class="m85-section"><div class="m85-section-title">دليل الاستخدام</div><div class="m85-section-body"><div class="m85-guide-grid">${items.map(([h,t])=>`<div class="m85-guide-item"><b>${h}</b>${t}</div>`).join('')}</div><p class="m85-note">الملفات والتحليلات تحفظ محلياً في المتصفح. احمِ بيانات الطلاب ولا تشارك التقارير إلا مع المخولين.</p><div class="m85-inline"><button type="button" class="m85-btn primary" data-tab="setup">فتح الإعداد</button><button type="button" class="m85-btn light" data-tab="entry">فتح الرصد الفردي</button><button type="button" class="m85-btn light" data-tab="batch">فتح الرصد الجماعي</button></div></div></div>`;
  }

  // ---------- Assignment inventory / read-only roster inspection ----------
  const INV_KEY='m85_noor_preflight28', INV_KINDS=['class','specialty','section','course','period','exam'];
  const INV_NAMES=['الصف','القسم','الفصل','المادة','الفترة','الاختبار'];
  let invTimer, invRefs, invBusy=false, invQuery='',invFilter='all';
  function invState(){
    const now=batchRead(INV_KEY,null);if(now)return now;
    const old=batchRead('m85_noor_preflight27',null)||batchRead('m85_noor_preflight26',null)||batchRead('m85_noor_preflight25',null)||batchRead('m85_noor_preflight24',null)||batchRead('m85_noor_preflight23',null)||batchRead('m85_noor_preflight22',null)||batchRead('m85_noor_preflight21',null)||batchRead('m85_noor_preflight20',null);
    if(!old)return null;
    // Keep completed snapshots; never resume a pending native action from a previous script.
    const next={...old,version:VERSION,blocked:old.blocked||[],displayOnly:old.displayOnly||[],current:null,pending:null,queue:[],auto:null,afterInventory:null,
      status:['running','paused','waiting'].includes(old.status)?'stopped':old.status,
      message:'تم استيراد نتائج الفحص السابقة لهذه الجلسة؛ يمكن بدء فحص الكشوف أو تحديث التكليفات.'};
    if(!batchWrite(INV_KEY,next))return null;
    return next;
  }
  function invActive(){return ['running','paused','waiting'].includes(invState()?.status);}
  function invSame(a,b){return !!a&&!!b&&String(a.value)===String(b.value)&&batchLabel(a.text)===batchLabel(b.text);}
  function invKey(path){return JSON.stringify(path.map(x=>[x.kind,String(x.value),batchLabel(x.text)]));}
  function invTerm(ctx=currentNoorContext()){return [ctx.academicYear,ctx.semester].map(x=>({value:String(x.value),text:x.text}));}
  function invTermMatches(s){return !!s?.term&&invTerm().every((x,i)=>invSame(x,s.term[i]));}
  function invOptions(kind){
    const suffix={class:'ddlClass',specialty:'ddlSpecialty'}[kind];
    let list;
    if(suffix){
      const el=document.getElementById('ctl00_PlaceHolderMain_'+suffix);
      if(!el)return [];
      list=Array.from(el.options||[]).filter(o=>!o.disabled&&(!el.disabled||o.selected)).map(o=>({value:String(o.value),text:clean(o.textContent),checked:o.selected,element:el,disabled:el.disabled}));
    }else{
      const suffix={section:'$rblSection',course:'$rblCourse',period:'$rblPeriod',exam:'$rblExam'}[kind];
      if(!suffix)return [];
      list=radioGroupBySuffix(suffix,kind).options.filter(o=>!o.disabled||o.checked);
    }
    return list.filter(o=>o.text&&o.value&&!optionIsPlaceholder(o.text,o.value,kind)).map(o=>({...o,kind}));
  }
  // Only explicit native "لا يوجد" placeholders count as unavailable.
  // Missing controls, disabled genuine options, and ambiguous choices remain unresolved.
  function invExplicitNone(options){
    return !!options.length&&options.every(o=>batchLabel(o.text).replace(/[-–—]+/g,' ').trim()==='لا يوجد');
  }
  function invUnavailable(kind){
    const suffix={period:'$rblPeriod',exam:'$rblExam'}[kind];if(!suffix)return false;
    return invExplicitNone(radioGroupBySuffix(suffix,kind).options);
  }
  function invPlain(o){return {kind:o.kind,value:String(o.value),text:o.text};}
  function invDistinct(list){return list.length===new Set(list.map(o=>String(o.value))).size;}
  function invCurrentPath(){
    const ctx=currentNoorContext();
    return INV_KINDS.map(kind=>({kind,...ctx[kind]}));
  }
  function invValidPath(path){return path.length===INV_KINDS.length&&path.every((o,i)=>o.kind===INV_KINDS[i]&&o.value&&o.text&&!optionIsPlaceholder(o.text,o.value,o.kind));}
  function invPrefixMatches(path){const ctx=currentNoorContext();return path.every(o=>invSame(o,ctx[o.kind]));}
  function invStore(s){
    if(batchWrite(INV_KEY,s))return true;
    clearTimeout(invTimer);try{sessionStorage.removeItem(INV_KEY);}catch(_){}return false;
  }
  function invShow(s){if(!invStore(s))return;setStatus(s.message,s.status==='paused'?'warn':s.status==='done'?'good':'info');renderAll();}
  function invPause(s,msg){clearTimeout(invTimer);s.status='paused';s.message=msg;invShow(s);}
  function invSchedule(ms=450){clearTimeout(invTimer);invTimer=setTimeout(invTick,ms);}
  function invStart(afterInventory=null){
    if(invActive()||['running','paused'].includes(batchRun()?.status)||loadDiscovery().active)return setStatus('أوقف العملية الأخرى أولاً.','warn');
    if(!discoverySelectionReady().ok||invNativeTableVisible())return setStatus('اختر السنة والفصل الدراسي وافتح شاشة اختيارات نور دون كشف درجات أولاً.','warn');
    const classes=invOptions('class');
    if(!classes.length||!invDistinct(classes))return setStatus('لم تتأكد خيارات الصفوف.','warn');
    if(!confirm(afterInventory?invStartPrompt(afterInventory,true):'سيغيّر الفحص اختيارات نور لاكتشاف التكليفات، دون رصد أو حفظ درجات. هل تبدأ؟'))return;
    const old=invState();
    const s={version:VERSION,term:invTerm(),status:'running',mode:'inventory',afterInventory,queue:classes.map(o=>[invPlain(o)]),map:[],issues:[],blocked:[],displayOnly:invTermMatches(old)?old.displayOnly||[]:[],results:invTermMatches(old)?old.results||[]:[],inventoryComplete:false,visited:0,started:Date.now(),message:'بدء اكتشاف التكليفات من قوائم نور.'};
    invShow(s);invSchedule();
  }
  function invFresh(p){
    if(p.origin!==runtime.loadToken)return true;
    if(!invRefs||invRefs.id!==p.id)return false;
    const a=invRefs.refs,b=batchFreshRefs();
    return a.controls.some((x,i)=>x!==b.controls[i])||a.radios.some((list,i)=>list.length!==b.radios[i].length||list.some((x,j)=>x!==b.radios[i][j]));
  }
  function invTick(){
    if(invBusy)return;invBusy=true;
    try{
      const s=invState();if(s?.mode==='auto-roster'&&['running','waiting'].includes(s.status))return invAutoTick(s);
      if(s?.status!=='running'||s.mode!=='inventory')return;
      if(!invTermMatches(s)||invNativeTableVisible()||pagerSaveConfirmationReady())return invPause(s,'تغير سياق نور أو ظهر كشف/طلب حفظ؛ أوقف الفحص وراجع الصفحة.');
      if(s.pending){
        if(!invFresh(s.pending)||!invPrefixMatches(s.pending.prefix)){
          if(Date.now()-s.pending.at>25000)return invPause(s,'لم يتأكد تحديث القوائم بعد اختيار '+s.pending.prefix.at(-1).text+'؛ لن نكرر الطلب تلقائياً.');
          invSchedule();return;
        }
        s.pending=null;if(!invStore(s))return;
      }
      if(!s.queue.length){s.inventoryComplete=true;s.inventoryAt=Date.now();if(s.afterInventory)return invAutoBegin(s,s.afterInventory);s.status='done';s.message='انتهى اكتشاف التكليفات؛ ابدأ الفحص الشامل للكشوف أو افحص الكشف الحالي.';invShow(s);return;}
      if(s.visited>=2000||Date.now()-s.started>30*60*1000)return invPause(s,'بلغ الفحص حد الأمان؛ النتائج جزئية.');
      const path=s.queue[0],ctx=currentNoorContext();
      for(let i=0;i<path.length;i++){
        const target=path[i],options=invOptions(target.kind),matches=options.filter(o=>invSame(o,target));
        if(matches.length!==1||!invDistinct(options))return invPause(s,'تعذر تأكيد خيار '+target.text+' في سياقه.');
        const opt=matches[0];
        if(invSame(target,ctx[target.kind])&&opt.checked)continue;
        if(opt.disabled)return invPause(s,'الخيار غير متاح: '+target.text);
        const p={id:String(Date.now())+'-'+Math.random(),origin:runtime.loadToken,at:Date.now(),prefix:path.slice(0,i+1)};
        s.pending=p;s.message='اكتشاف '+path.slice(0,i+1).map(x=>x.text).join(' / ');invRefs={id:p.id,refs:batchFreshRefs()};
        if(!invStore(s))return;setStatus(s.message);
        if(['class','specialty'].includes(target.kind)){opt.element.value=opt.value;opt.element.dispatchEvent(new Event('change',{bubbles:true}));}
        else opt.element.click();
        invSchedule();return;
      }
      const kind=INV_KINDS[path.length],opts=invOptions(kind);
      s.queue.shift();s.visited++;
      if(!opts.length&&invUnavailable(kind)){
        s.blocked??=[];
        s.blocked.push({path,kind,reason:'لا يوجد خيار '+INV_NAMES[path.length]+' في نور حالياً'});
      }else if(!opts.length||!invDistinct(opts))s.issues.push({path,reason:'لا توجد خيارات مؤكدة لـ '+INV_NAMES[path.length]});
      else if(kind==='exam'){
        for(const o of opts){const leaf=[...path,invPlain(o)];if(!s.map.some(x=>invKey(x)===invKey(leaf)))s.map.push(leaf);}
      }else s.queue.unshift(...opts.map(o=>[...path,invPlain(o)]));
      s.message='تمت قراءة '+s.map.length+' مسار من القوائم؛ متبقٍ '+s.queue.length+' فرع قيد الاستكشاف.';
      invShow(s);invSchedule();
    }catch(e){const s=invState();if(s)invPause(s,'تعذر متابعة الفحص؛ راجع نور. لم يُعد إرسال أي إجراء.');}
    finally{invBusy=false;}
  }
  function invCoverage(record){
    const keys=Object.keys(record.pages).map(Number);
    const rows=Object.values(record.pages).flatMap(p=>p.rows);
    const ids=rows.map(r=>r.id);
    const missingPages=record.expected.filter(n=>!keys.includes(n));
    const duplicate=ids.some(x=>!x)||new Set(ids).size!==ids.length;
    return {count:new Set(ids.filter(Boolean)).size,missingPages,duplicate,complete:!missingPages.length&&!duplicate&&keys.every(n=>record.expected.includes(n))};
  }
  function invCompare(record,source){
    const coverage=invCoverage(record),rows=Object.values(record.pages).flatMap(p=>p.rows);
    if(!source)return {available:false,coverage};
    const ids=new Set(source.map(r=>r.id)),seen=new Set(rows.map(r=>r.id));
    const valid=source.length>0&&source.every(x=>x.id)&&ids.size===source.length;
    return {available:true,valid,coverage,matched:rows.filter(r=>ids.has(r.id)).length,
      extra:rows.filter(r=>!ids.has(r.id)).map(r=>r.name),missing:coverage.complete&&valid?source.filter(r=>!seen.has(r.id)).map(r=>r.name):null,
      nameWarnings:valid?rows.filter(r=>{const match=source.find(x=>x.id===r.id);return match&&normalizeName(match.name)!==normalizeName(r.name);}).length:null,
      nameDifferences:valid?rows.flatMap(r=>{const match=source.find(x=>x.id===r.id);return match&&normalizeName(match.name)!==normalizeName(r.name)?[{noor:r.name,source:match.name}]:[];}):null};
  }
  function invPageData(grid,path,session){
    const rows=grid.students.map(({id,name})=>({id,name}));
    const job=batchJobs(session).find(j=>j.classValue===String(path[0].value)&&normalizeSection(j.sectionText)===normalizeSection(path[2].text));
    const columns=grid.gradeColumns.map(c=>({label:c.label,max:c.max}));
    let source=null,review=null;
    if(job){
      source=sourceCandidates(session,batchGroups(session,job)).map(({id,name})=>({id,name}));
      const shadow={...grid,students:grid.students.map(st=>({...st,row:{classList:{add(){},remove(){}}}}))};
      const run={year:String(currentNoorContext().academicYear.value),term:String(currentNoorContext().semester.value),specialty:path[1].text,config:{course:path[3].text,period:path[4].text,exam:path[5].text,skipExtra:true}};
      const check=batchLivePlan(run,job,shadow,session);
      review={ok:check.ok,reason:check.reason||'',changes:check.plan?.fillableCells??null,unchanged:check.review?.unchanged??null,issues:check.review?.issues?.length??null};
    }
    return {rows,columns,source,review};
  }
  function invCapture(){
    if(invState()?.mode==='auto-roster'&&invActive())return setStatus('الفحص الشامل يتابع الصفحة تلقائياً؛ أوقفه قبل الفحص الفردي.','warn');
    if(['running','paused'].includes(batchRun()?.status)||loadDiscovery().active)return setStatus('أوقف العملية الأخرى أولاً.','warn');
    const grid=detectNoorGrid(),path=invCurrentPath(),page=batchPageInfo(grid);
    if(!grid&&!invActive()&&discoverySelectionReady().ok&&!invModalVisible()){
      const display=invDetectDisplayOnly(path);
      if(display){
        const old=invState(),state=invTermMatches(old)?old:{version:VERSION,term:invTerm(),mode:'roster',map:[],issues:[],blocked:[],results:[],displayOnly:[]};
        invRecordDisplay(state,path,display);state.status='done';state.message=display.reason;invShow(state);return;
      }
    }
    if(!discoverySelectionReady().ok||!grid||!page||!invValidPath(path)||pagerSaveConfirmationReady())return setStatus('افتح كشفاً واضحاً من نور وتأكد من اختياراته قبل الفحص.','warn');
    let s=invState();
    if(s?.status==='running'||s?.status==='paused')return setStatus('أوقف اكتشاف القوائم أولاً.','warn');
    if(s?.status==='waiting'&&(!invTermMatches(s)||invKey(s.current.path)!==invKey(path)))return setStatus('الكشف لا يطابق المسار الجاري؛ أوقف الفحص قبل تغيير المسار.','warn');
    if(!invTermMatches(s))s={version:VERSION,term:invTerm(),mode:'roster',map:[],issues:[],blocked:[],displayOnly:[],results:[],queue:[],visited:0};
    const session=loadSession(),revision=batchDigest(session);
    if(s.status!=='waiting'){
      s.mode='roster';s.current={path,expected:page.pages,pages:{},revision};
    }
    const r=s.current;
    if(r.revision!==revision||JSON.stringify(r.expected)!==JSON.stringify(page.pages))return invPause(s,'تغير ملف الاستيراد أو ترقيم صفحات الكشف؛ أوقف الفحص وابدأ من جديد.');
    const data=invPageData(grid,path,session);
    if(Object.values(r.pages).some(p=>JSON.stringify(p.columns)!==JSON.stringify(data.columns)))return invPause(s,'تغيرت أعمدة الكشف بين الصفحات؛ أعد الفحص.');
    r.pages[page.page]={rows:data.rows,columns:data.columns,review:data.review};
    const result=invCompare(r,data.source);
    if(result.coverage.duplicate)return invPause(s,'تكرر سجل طالب بين الصفحات أو تعذر التعرف عليه؛ لم يعتمد الكشف.');
    if(!result.coverage.complete){
      s.status='waiting';s.message='تم فحص الصفحة '+page.page+'؛ افتح الصفحة '+result.coverage.missingPages[0]+' بنفسك من نور، ثم اضغط فحص الصفحة. الأداة لا تؤكد الحفظ.';
    }else{
      s.results=(s.results||[]).filter(x=>invKey(x.path)!==invKey(path));
      s.results.push({...r,comparison:result,at:Date.now()});s.current=null;s.status='done';s.message='اكتمل فحص صفحات الكشف دون تعديل الدرجات.';
    }
    invShow(s);
  }
  function invControl(act){
    const s=invState();
    if(act==='inv-start')return invStart();
    if(act==='inv-auto-start')return invAutoStart();
    if(act==='inv-auto-resume'&&s)return invAutoResume(s);
    if(act==='inv-auto-poll'&&s?.mode==='auto-roster'&&s.status==='waiting'){invSchedule(0);return;}
    if(act==='inv-capture'&&!(s?.mode==='auto-roster'&&invActive()))return invCapture();
    if(!s)return;
    if(act==='inv-stop'){clearTimeout(invTimer);s.status='stopped';s.afterInventory=null;s.message='تم إيقاف الفحص؛ نتائج الكشوف المكتملة محفوظة لهذه الجلسة.';invShow(s);}
    if(act==='inv-resume'&&s.status==='paused'&&s.mode==='inventory'){
      if(s.pending&&(!invFresh(s.pending)||!invPrefixMatches(s.pending.prefix)))return setStatus('لم يتأكد الطلب السابق. أوقف الفحص ثم أعده من شاشة الاختيارات.','warn');
      s.started=Date.now();s.status='running';invShow(s);invSchedule();
    }
    if(act==='inv-clear'&&!invActive()&&confirm('حذف نتائج الفحص المحلية لهذه الجلسة؟')){sessionStorage.removeItem(INV_KEY);sessionStorage.removeItem('m85_noor_preflight27');sessionStorage.removeItem('m85_noor_preflight26');sessionStorage.removeItem('m85_noor_preflight25');sessionStorage.removeItem('m85_noor_preflight24');sessionStorage.removeItem('m85_noor_preflight23');sessionStorage.removeItem('m85_noor_preflight22');sessionStorage.removeItem('m85_noor_preflight21');sessionStorage.removeItem('m85_noor_preflight20');renderAll();}
  }
  // Inspection never fills grades or clicks the standalone Save control.
  // Optional explicitly enabled native pager confirmation is guarded by an in-memory
  // snapshot of the current grid, exact scope/page, and one durable in-flight checkpoint.
  let invAutoScope='all',invAutoReuse=true,invAutoNav=false,invPagerGuard=null;
  function invStartPrompt(spec,discover=false){
    const action=discover?'سيكتشف التكليفات ثم يفتح الكشوف المتاحة للفحص.':'سيُفتح كل كشف محدد للفحص.';
    return action+(spec.autoNav?' اخترت التنقل التلقائي: نور قد يحفظ القيم الحالية عند تغيير الصفحة، وسنؤكد نافذة التنقل الأصلية فقط عند التحقق من عدم تغير الحقول. الأداة لن تعبي الدرجات أو تضغط زر حفظ مستقل. هل توافق؟':' التنقل بين صفحات الكشف يدوي، والأداة لا تؤكد الحفظ. هل تبدأ؟');
  }
  function invPagerSnapshot(grid){
    if(!grid?.table||!grid.students?.length||!grid.gradeColumns?.length)return null;
    const controls=[...grid.table.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="image"]),select,textarea')];
    if(!controls.length)return null;
    // Keep raw values only in runtime memory; never persist them in the checkpoint.
    return JSON.stringify([grid.students.map(x=>x.id),grid.gradeColumns.map(x=>[x.key,x.max]),
      controls.map(el=>[el.id||'',el.name||'',el.type||el.tagName,String(el.value??''),!!el.checked,!!el.disabled,!!el.readOnly])]);
  }
  function invPagerSnapshotMatches(guard,grid){
    return !!guard&&guard.signature!==null&&guard.signature===invPagerSnapshot(grid);
  }
  function invPagerCanConfirm(s,p,grid,guard=invPagerGuard){
    const info=batchPageInfo(grid);
    return s?.status==='running'&&s.auto?.autoNav===true&&p?.kind==='auto-page'&&!p.confirmed&&p.origin===runtime.loadToken&&
      guard?.id===p.id&&invTermMatches(s)&&invPrefixMatches(p.prefix)&&
      info?.page===p.from&&JSON.stringify(info.pages)===JSON.stringify(s.current?.expected)&&
      invPagerSnapshotMatches(guard,grid)&&!collectPostSaveErrors().length;
  }
  function invAutoPager(s,path,grid,page,target,baseline){
    if(!s.auto?.autoNav||!invPrefixMatches(path)||!baseline||baseline!==invPagerSnapshot(grid)||invModalVisible()||collectPostSaveErrors().length)
      return invPause(s,'تعذر تأكيد أن حقول الكشف لم تتغير؛ لم يُطلب انتقال أو حفظ. راجع الكشف.');
    const link=pagerButtonForPage(target);
    if(!link||!isElementVisible(link))return invPause(s,'رابط الصفحة '+target+' غير متاح؛ راجع نور.');
    const p=invAutoCheckpoint(s,'auto-page',path,{target,from:page.page,confirmed:false});
    invPagerGuard={id:p.id,signature:baseline};
    s.status='running';s.message='جاري الانتقال تلقائياً إلى الصفحة '+target+' من نور.';
    if(!invStore(s))return;
    setStatus(s.message);
    try{link.click();}catch(_){return invPause(s,'تعذر الانتقال؛ لن يُعاد طلبه تلقائياً.');}
    invSchedule();
  }
  function invScopeKey(path){return JSON.stringify(path.slice(3).map(x=>batchLabel(x.text)));}
  function invScopeOptions(map){
    const out=new Map();
    for(const p of map.filter(invValidPath)){
      const k=invScopeKey(p),v=out.get(k)||{key:k,label:p.slice(3).map(x=>x.text).join(' / '),count:0};
      v.count++;out.set(k,v);
    }
    return [...out.values()];
  }
  function invAutoPlan(map,results,scope,reuse,revision){
    const paths=[...new Map(map.filter(invValidPath).filter(p=>scope==='all'||invScopeKey(p)===scope).map(p=>[invKey(p),p])).values()];
    const cached=new Map(results.filter(r=>r.revision===revision&&r.comparison?.coverage?.complete&&invCoverage(r).complete).map(r=>[invKey(r.path),r]));
    const prior=reuse?paths.filter(p=>cached.has(invKey(p))):[];
    const keys=new Set(prior.map(invKey));
    return {paths:paths.filter(p=>!keys.has(invKey(p))),total:paths.length,prior:prior.map(invKey)};
  }
  function invAutoStart(){
    if(invActive()||['running','paused'].includes(batchRun()?.status)||loadDiscovery().active)return setStatus('أوقف العملية الأخرى أولاً.','warn');
    if(!discoverySelectionReady().ok||invNativeTableVisible()||invModalVisible())return setStatus('ابدأ من شاشة اختيارات نور دون كشف درجات أو نافذة حفظ.','warn');
    const s=invState(),spec={scope:invAutoScope,reuse:invAutoReuse,autoNav:invAutoNav};
    if(!invTermMatches(s)||!s.inventoryComplete)return invStart({...spec,scope:'all'});
    if(!confirm(invStartPrompt(spec)))return;
    invAutoBegin(s,spec);
  }
  function invAutoBegin(s,spec){
    const revision=batchDigest(loadSession()),plan=invAutoPlan(s.map||[],s.results||[],spec.scope,spec.reuse,revision);
    s.afterInventory=null;s.pending=null;s.current=null;s.mode='auto-roster';s.version=VERSION;
    s.auto={scope:spec.scope,reuse:spec.reuse,autoNav:spec.autoNav===true,confirmations:0,revision,paths:plan.paths,total:plan.total,prior:plan.prior,index:0,completed:[],displaySkipped:[],started:Date.now(),phase:'configure'};
    s.status=plan.paths.length?'running':'done';
    s.message=plan.paths.length?'بدأ فحص الكشوف المحددة دون تعبئة درجات.':plan.total?'كل المسارات المحددة لها نتائج سابقة؛ لم تعد قراءة نور. أزل خيار إعادة الاستخدام لإعادة الفحص.':'لا توجد مسارات متاحة لهذا النطاق.';
    invShow(s);if(s.status==='running')invSchedule();
  }
  function invModalVisible(){
    return !!pagerSaveConfirmationReady()||['ctl00_ibtnYes','ctl00_ibtnNo'].some(id=>isElementVisible(document.getElementById(id)));
  }
  function invGridFresh(p){
    if(p.origin!==runtime.loadToken)return true;
    if(!invRefs||invRefs.id!==p.id)return false;
    const a=invRefs.refs,b=batchFreshRefs();
    return a.table!==b.table||a.row!==b.row;
  }
  function invAutoCheckpoint(s,kind,path,extra={}){
    const p={id:String(Date.now())+'-'+Math.random(),kind,origin:runtime.loadToken,at:Date.now(),prefix:path,...extra};
    invRefs={id:p.id,refs:batchFreshRefs()};s.pending=p;
    return p;
  }
  function invAutoAction(s,kind,path,fn,msg){
    invAutoCheckpoint(s,kind,path);s.message=msg;
    if(!invStore(s))return;
    setStatus(msg);
    try{fn();}catch(_){return invPause(s,'لم يُنفذ إجراء نور؛ لن يُعاد الطلب تلقائياً.');}
    invSchedule();
  }
  function invNativeTableVisible(){
    const table=document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
    return !!detectNoorGrid()||!!(table&&visible(table));
  }
  function invSummaryEvidence(headers,rowCount,hasGradeFields,hasOtherEditable,period,exam=''){
    const labels=headers.map(normalizeHeader), selected=normalizeHeader(exam);
    const single=!!selected&&labels.some(t=>t===selected)&&headers.some(h=>normalizeHeader(h)===selected&&/\/\s*\d+(?:\.\d+)?\s*$/.test(toLatinDigits(h)));
    return /نهاية\s*(?:ال)?فصل/.test(batchLabel(period))&&rowCount>0&&!hasGradeFields&&!hasOtherEditable&&
      labels.some(t=>/^(?:المجموع|مجموع|المجموع الكلي|المجموع النهائي)$/.test(t))&&
      (single||labels.some(t=>/تقييم مستمر|متوسط الفترتين|متوسط الفترات|متوسط الفتره|متوسط الفترة/.test(t)));
  }
  function invDetectDisplayOnly(path,table=document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark')){
    if(!invValidPath(path)||!table||!visible(table))return null;
    const rows=Array.from(table.rows||[]),header=rows.find(r=>{
      const labels=directCells(r).map(c=>clean(c.innerText||c.textContent));
      return labels.some(t=>/رقم الهوية|السجل/.test(t))&&labels.some(t=>/الطالب|الاسم/.test(t));
    });
    if(!header)return null;
    const headers=directCells(header).map(c=>cleanGradeHeaderText(c.innerText||c.textContent));
    const idCol=headers.findIndex(x=>/رقم الهوية|السجل/.test(x)),nameCol=headers.findIndex(x=>/الطالب|الاسم/.test(x));
    const studentRows=rows.filter(r=>r!==header&&directCells(r).length>=headers.length&&
      DIGITS_RE.test(digitsOnly(directCells(r)[idCol]?.innerText||directCells(r)[idCol]?.textContent||'')));
    if(!studentRows.length)return null;
    const cells=studentRows.flatMap(r=>directCells(r).filter((_,i)=>i!==idCol&&i!==nameCol));
    const hasGrade=cells.some(c=>!!gradeInputInCell(c)||!!absenceSelectInCell(c));
    const hasOther=cells.some(c=>[...c.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="image"]),select,textarea')]
      .some(el=>!el.disabled&&!el.readOnly)||c.querySelectorAll('[contenteditable]:not([contenteditable="false"])').length>0);
    if(!invSummaryEvidence(headers,studentRows.length,hasGrade,hasOther,path[4].text,path[5].text))return null;
    // Only headers and observed page count; no identities or display values.
    return {headers:headers.filter((_,i)=>i!==idCol&&i!==nameCol),rowsOnPage:studentRows.length,reason:'كشف نتائج نهاية الفصل للعرض فقط؛ لم تظهر حقول رصد قابلة للتعرف. لم تُفحص بقية صفحاته ولم يُطلب حفظ.'};
  }
  function invRecordDisplay(s,path,display){
    s.displayOnly=(s.displayOnly||[]).filter(x=>invKey(x.path)!==invKey(path));
    s.displayOnly.push({path,...display,at:Date.now()});
    // Do not retain a contradictory older editable snapshot.
    s.results=(s.results||[]).filter(x=>invKey(x.path)!==invKey(path));
  }
  function invAutoAcceptDisplay(s,p,path,display){
    if(!display||p?.kind!=='search'||!invPrefixMatches(path)||!invGridFresh(p))return false;
    invRecordDisplay(s,path,display);
    const a=s.auto;a.displaySkipped??=[];a.displaySkipped.push(invKey(path));a.index++;a.phase='configure';
    s.current=null;s.pending=null;invPagerGuard=null;s.message='كشف عرض فقط: '+path.map(x=>x.text).join(' / ')+'؛ جاري الانتقال إلى المسار التالي.';
    invShow(s);invSchedule();return true;
  }
  function invAutoPendingReady(p,grid=detectNoorGrid()){
    if(!p||!invPrefixMatches(p.prefix))return false;
    if(p.kind==='control')return invFresh(p);
    const info=batchPageInfo(grid);
    return !!info&&invGridFresh(p)&&(p.kind==='search'||(['manual-page','auto-page'].includes(p.kind)&&info.page===p.target));
  }
  function invAutoTick(s){
    const a=s.auto;
    if(!a||!invTermMatches(s)||batchDigest(loadSession())!==a.revision)return invPause(s,'تغيرت السنة أو الفصل الدراسي أو ملف المصدر؛ أوقف الفحص وابدأ من جديد.');
    if(Date.now()-a.started>60*60*1000)return invPause(s,'توقف الفحص عند حد مدة التشغيل؛ راجع الصفحة ثم استأنف.');
    const path=a.paths[a.index];
    if(!path){s.status='done';s.message='اكتمل فحص '+a.completed.length+' كشف جديد؛ '+a.prior.length+' من الذاكرة؛ '+(a.displaySkipped?.length||0)+' كشف عرض فقط تم تجاوزه.';invShow(s);return;}
    const p=s.pending;
    if(invModalVisible()){
      if(p?.kind==='auto-page'){
        if(p.confirmed){if(Date.now()-p.at>25000)return invPause(s,'لم تُغلق نافذة نور بعد التأكيد؛ لن نكرر التأكيد.');invSchedule();return;}
        const yes=pagerSaveConfirmationReady(),grid=detectNoorGrid();
        if(!yes||!invPagerCanConfirm(s,p,grid))return invPause(s,'نافذة أو حالة الحقول غير مؤكدة؛ لم نؤكد الحفظ تلقائياً. راجع نور.');
        // Journal before clicking: never repeat a confirmation on reload or timeout.
        p.confirmed=true;p.at=Date.now();a.confirmations=(a.confirmations||0)+1;
        s.message='تم التحقق من ثبات الحقول؛ تأكيد نافذة انتقال نور الأصلية للصفحة '+p.target+'.';
        if(!invStore(s))return;
        setStatus(s.message);
        try{yes.click();}catch(_){return invPause(s,'تعذر تأكيد النافذة؛ لن يُعاد التأكيد تلقائياً.');}
        invSchedule();return;
      }
      if(p?.kind==='manual-page'){
        if(s.message!=='نور يعرض نافذة الحفظ؛ تعامل معها بنفسك. الفحص لا يضغط حفظاً.'){
          s.message='نور يعرض نافذة الحفظ؛ تعامل معها بنفسك. الفحص لا يضغط حفظاً.';invShow(s);
        }
        invSchedule(1000);return;
      }
      return invPause(s,'ظهر طلب تأكيد من نور؛ الأداة لن تضغط أي زر حفظ أو تأكيد. راجع الصفحة.');
    }
    if(p){
      const grid=detectNoorGrid();
      if(!grid&&p.kind==='search'&&invPrefixMatches(path)&&invGridFresh(p)){
        if(invAutoAcceptDisplay(s,p,path,invDetectDisplayOnly(path)))return;
      }
      if(!invAutoPendingReady(p,grid)){
        if(p.kind==='manual-page'){
          if(!invPrefixMatches(p.prefix))return invPause(s,'تغير سياق الكشف أثناء انتظار الصفحة. لا يمكن اعتماد كشف آخر.');
          invSchedule(1000);return;
        }
        if(Date.now()-p.at>25000)return invPause(s,p.kind==='search'&&invNativeTableVisible()?'ظهر جدول غير معروف للفاحص أو بلا خانات مؤكدة؛ لم نعتمده للرصد ولم نعد البحث. راجع الكشف.':'لم يتأكد انتقال نور؛ لا يُعاد الطلب تلقائياً. راجع الصفحة ثم استأنف إذا اكتمل الانتقال.');
        invSchedule();return;
      }
      s.pending=null;s.status='running';invPagerGuard=null;
      if(p.kind!=='control')a.phase='capture';
      if(!invStore(s))return;
    }
    if(a.phase==='configure'){
      const ctx=currentNoorContext();
      for(let i=0;i<path.length;i++){
        const target=path[i],options=invOptions(target.kind),matches=options.filter(o=>invSame(o,target));
        if(matches.length!==1||!invDistinct(options))return invPause(s,'لم يعد الخيار '+target.text+' مؤكداً في نور؛ راجع التكليف.');
        const opt=matches[0];
        if(invSame(target,ctx[target.kind])&&opt.checked)continue;
        if(opt.disabled)return invPause(s,'خيار '+target.text+' غير قابل للتغيير؛ راجع شاشة اختيارات نور.');
        return invAutoAction(s,'control',path.slice(0,i+1),()=>{
          if(['class','specialty'].includes(target.kind)){opt.element.value=opt.value;opt.element.dispatchEvent(new Event('change',{bubbles:true}));}
          else opt.element.click();
        },'اختيار '+target.text);
      }
      if(!invPrefixMatches(path))return invPause(s,'تعذر تأكيد المسار الكامل قبل البحث.');
      const search=document.getElementById('ctl00_PlaceHolderMain_btnSearch');
      if(!search||search.disabled||!isElementVisible(search))return invPause(s,'زر بحث نور غير جاهز.');
      return invAutoAction(s,'search',path,()=>search.click(),'فتح كشف '+path.map(x=>x.text).join(' / '));
    }
    if(a.phase!=='capture'||!invPrefixMatches(path))return invPause(s,'لم يتأكد سياق الكشف الجاري.');
    const grid=detectNoorGrid(),page=batchPageInfo(grid);
    if(!grid||!page)return invPause(s,'تعذر التعرف على الكشف أو الصفحات؛ لا يُعتمد.');
    const session=loadSession();
    if(!s.current)s.current={path,expected:page.pages,pages:{},revision:a.revision};
    const r=s.current;
    if(invKey(r.path)!==invKey(path)||JSON.stringify(r.expected)!==JSON.stringify(page.pages)||r.pages[page.page])return invPause(s,'تغيرت الصفحات أو تكررت صفحة؛ لم يُعتمد الكشف.');
    const baseline=a.autoNav?invPagerSnapshot(grid):null;
    const data=invPageData(grid,path,session);
    if(Object.values(r.pages).some(x=>JSON.stringify(x.columns)!==JSON.stringify(data.columns)))return invPause(s,'تغيرت أعمدة الكشف بين الصفحات.');
    r.pages[page.page]={rows:data.rows,columns:data.columns,review:data.review};
    const comparison=invCompare(r,data.source);
    if(comparison.coverage.duplicate)return invPause(s,'سجل مكرر أو ناقص في الكشف؛ لا يمكن اعتماد التغطية.');
    if(!comparison.coverage.complete){
      const target=comparison.coverage.missingPages[0];
      if(a.autoNav)return invAutoPager(s,path,grid,page,target,baseline);
      invAutoCheckpoint(s,'manual-page',path,{target});s.status='waiting';
      s.message='تم فحص الصفحة '+page.page+'. افتح الصفحة '+target+' بنفسك في نور؛ يتابع الفحص تلقائياً عند ظهورها.';
      invShow(s);invSchedule(1000);return;
    }
    s.results=(s.results||[]).filter(x=>invKey(x.path)!==invKey(path));
    s.results.push({...r,comparison,at:Date.now()});s.displayOnly=(s.displayOnly||[]).filter(x=>invKey(x.path)!==invKey(path));s.current=null;s.pending=null;
    a.completed.push(invKey(path));a.index++;a.phase='configure';
    s.message='تم فحص '+a.completed.length+' من '+a.paths.length+' كشوف جديدة؛ جاري الانتقال.';
    invShow(s);invSchedule();
  }
  function invAutoResume(s){
    if(s.mode!=='auto-roster'||s.status!=='paused')return;
    if(!invTermMatches(s)||batchDigest(loadSession())!==s.auto?.revision||invModalVisible())return setStatus('راجع السياق والملف وأغلق نافذة نور بنفسك أولاً.','warn');
    if(s.pending?.kind==='search'&&invGridFresh(s.pending)&&invPrefixMatches(s.pending.prefix)&&invDetectDisplayOnly(s.pending.prefix)){s.status='running';s.auto.started=Date.now();invShow(s);invSchedule();return;}
    if(s.pending&&s.pending.kind!=='manual-page'&&!invAutoPendingReady(s.pending))return setStatus('لم يتأكد الطلب السابق بعد. أوقف التشغيل وأعد البدء من شاشة الاختيارات؛ لن نعيد الطلب تلقائياً.','warn');
    s.status=s.pending?.kind==='manual-page'?'waiting':'running';s.auto.started=Date.now();s.message='استئناف الفحص دون تعبئة درجات.';
    invShow(s);invSchedule();
  }
  function invAutoProgress(s){
    if(s?.mode!=='auto-roster'||!s.auto)return '';
    const a=s.auto,done=a.completed.length+a.prior.length+(a.displaySkipped?.length||0),percent=a.total?Math.round(done/a.total*100):0,path=a.paths[a.index];
    return '<div class="m85-section"><div class="m85-section-title">تقدم الفحص: '+done+' / '+a.total+' مسارات</div><div class="m85-section-body"><progress max="100" value="'+percent+'" style="width:100%;accent-color:#087c72"></progress><p>كشوف جديدة: '+a.completed.length+' · عرض فقط: '+(a.displaySkipped?.length||0)+' · نتائج سابقة: '+a.prior.length+' (لم تُقرأ مجدداً)'+(a.autoNav?' · تأكيدات انتقال نور: '+(a.confirmations||0):'')+'</p>'+
      (path&&s.status!=='done'?'<p>'+escapeHtml(path.map(x=>x.text).join(' / '))+'</p>':'')+'</div></div>';
  }

  function invResultStatus(r,revision){
    if(r.revision!==revision)return 'stale';
    const c=r.comparison,checks=Object.values(r.pages).map(p=>p.review);
    if(!c.coverage.complete)return 'review';
    if(!c.available)return 'roster';
    if(!c.valid||c.missing===null||c.missing.length||checks.some(x=>!x?.ok))return 'review';
    if(c.extra.length||c.nameWarnings)return 'notice';
    return 'verified';
  }
  const INV_STATUS={verified:['تم الفحص والمطابقة','good'],notice:['تم الفحص مع ملاحظات','warn'],roster:['تم فحص الكشف دون مصدر','warn'],review:['يحتاج مراجعة','bad'],stale:['تغير المصدر — أعد الفحص','warn'],pending:['لم يُفحص',''],blocked:['غير متاح للرصد حالياً','warn'],display:['عرض فقط — لا رصد',''],unknown:['لم يتأكد المسار','bad']};
  function invEntries(map,results,blocked,issues,revision,display=[]){
    const out=new Map(map.map(path=>[invKey(path),{path,status:'pending'}]));
    for(const r of results)out.set(invKey(r.path),{path:r.path,status:invResultStatus(r,revision),result:r});
    for(const x of display)out.set(invKey(x.path),{...x,status:'display',reason:x.reason+' الأعمدة: '+x.headers.join('، ')+'؛ طلاب الصفحة الظاهرة: '+x.rowsOnPage+'.'});
    for(const x of blocked)out.set(invKey(x.path),{...x,status:'blocked'});
    for(const x of issues)out.set(invKey(x.path),{...x,status:'unknown'});
    return [...out.values()];
  }
  function invStats(entries){
    const paths=entries.map(e=>e.path),names=k=>new Set(paths.filter(p=>p[k]).map(p=>batchLabel(p[k].text))).size;
    return {classes:names(0),specialties:names(1),specialtyKeys:new Set(paths.filter(p=>p[1]).map(p=>invKey(p.slice(0,2)))).size,
      sections:new Set(paths.filter(p=>p[2]).map(p=>invKey(p.slice(0,3)))).size,subjects:names(3),
      blocked:entries.filter(e=>e.status==='blocked').length,display:entries.filter(e=>e.status==='display').length,unknown:entries.filter(e=>e.status==='unknown').length};
  }
  function invResultDetails(r){
    const h=escapeHtml,c=r.comparison,ps=Object.values(r.pages),checks=ps.map(p=>p.review).filter(Boolean);
    const changes=checks.length===ps.length&&checks.every(x=>Number.isFinite(x.changes))?checks.reduce((n,x)=>n+x.changes,0):null;
    return '<p><b>التغطية:</b> '+c.coverage.count+' طالب · '+Object.keys(r.pages).length+' / '+r.expected.length+' صفحات</p>'+
      '<p>الأعمدة: '+(ps[0]?.columns||[]).map(x=>h(x.label)+' ('+h(String(x.max??'غير معروف'))+')').join('، ')+'</p>'+
      (c.available?'<p>مطابق بالسجل: '+c.matched+' | في نور فقط: '+c.extra.length+' | في الملف ولم يظهر: '+(c.missing?.length??'غير مؤكد')+' | اختلاف الاسم: '+(c.nameWarnings??'غير مؤكد')+(c.valid?'':' — هويات مصدر غير صالحة أو مكررة')+'</p>':'<p>لا يوجد مصدر مرتبط؛ تم فحص الكشف فقط.</p>')+
      (c.extra?.length?'<p><b>في نور فقط:</b> '+c.extra.map(h).join('، ')+'</p>':'')+
      (c.missing?.length?'<p><b>في الملف فقط:</b> '+c.missing.map(h).join('، ')+'</p>':'')+
      (c.nameDifferences?.length?'<details><summary>اختلافات الاسم ('+c.nameDifferences.length+') — السجل مطابق</summary><table><thead><tr><th>الاسم في نور</th><th>الاسم في الملف</th></tr></thead><tbody>'+c.nameDifferences.map(x=>'<tr><td>'+h(x.noor)+'</td><td>'+h(x.source)+'</td></tr>').join('')+'</tbody></table></details>':c.nameWarnings>0?'<p class="m85-note">تفاصيل الأسماء تحتاج إعادة فحص الكشف بهذه النسخة.</p>':'')+
      (changes!==null?'<p>خلايا مختلفة: '+changes+'</p>':'<p>عدد الخلايا المختلفة غير مؤكد.</p>')+
      (checks.some(x=>!x.ok)?'<p class="m85-note">موانع تحقق: '+checks.filter(x=>!x.ok).map(x=>h(x.reason||'راجع الربط')).join('، ')+'</p>':'')+
      '<p class="m85-note">النتيجة تخص المسار والملف وقت الفحص، وليست إذناً للرصد. راجع صحة مصدر القسم والمادة والفترة.</p>';
  }
  function invEntryHtml(e){
    const h=escapeHtml,p=e.path,status=INV_STATUS[e.status],r=e.result;
    const labels=p.map(x=>x.text).join(' / ');
    const meta=' data-inv-row data-inv-status="'+e.status+'" data-inv-text="'+h(batchLabel(labels+' '+status[0]))+'"';
    const coverage=r?r.comparison.coverage.count+' طالب · '+Object.keys(r.pages).length+'/'+r.expected.length+' صفحات':'—';
    const item='<span class="m85-inv-course">'+h(p[3]?.text||'—')+'</span><span>'+h(p[4]?.text||'—')+'</span><span>'+h(p[5]?.text||'—')+'</span><span><span class="m85-inv-pill '+status[1]+'">'+h(status[0])+'</span></span><span class="m85-inv-coverage">'+h(coverage)+'</span>';
    if(r||e.reason)return '<details class="m85-inv-result"'+meta+'><summary class="m85-inv-line">'+item+'<span class="m85-inv-detail-label">التفاصيل</span></summary><div class="m85-inv-result-body">'+(r?invResultDetails(r):'<p>'+h(e.reason)+'</p>')+'</div></details>';
    return '<div class="m85-inv-result m85-inv-line"'+meta+'>'+item+'<span></span></div>';
  }
  function invTree(entries){
    const classes=new Map();
    for(const e of entries){
      const p=e.path,ck=invKey(p.slice(0,1)),sk=invKey(p.slice(0,3));
      if(!classes.has(ck))classes.set(ck,{label:p[0]?.text||'صف غير مؤكد',sections:new Map(),entries:[]});
      const g=classes.get(ck);g.entries.push(e);
      if(!g.sections.has(sk))g.sections.set(sk,{section:p[2]?.text||'غير محدد',specialty:p[1]?.text||'قسم غير مؤكد',entries:[]});
      g.sections.get(sk).entries.push(e);
    }
    const count=items=>({done:items.filter(e=>e.result).length,total:items.filter(e=>!['blocked','unknown','display'].includes(e.status)).length});
    return [...classes.values()].map(g=>{
      const n=count(g.entries),pct=n.total?Math.round(n.done/n.total*100):0;
      return '<details class="m85-inv-grade" data-inv-group open><summary><span class="m85-inv-grade-title">'+escapeHtml(g.label)+'</span><span class="m85-inv-grade-progress"><progress value="'+pct+'" max="100"></progress><span>'+n.done+' من '+n.total+' مسار مفحوص</span></span></summary>'+
        '<div class="m85-inv-grade-body">'+[...g.sections.values()].map(sec=>{
          const n=count(sec.entries);
          return '<section class="m85-inv-section" data-inv-group><div class="m85-inv-section-head"><div><strong>فصل '+escapeHtml(sec.section)+'</strong><span class="m85-inv-specialty">'+escapeHtml(sec.specialty)+'</span></div><span class="m85-inv-count">'+n.done+' من '+n.total+' مفحوص</span></div><div class="m85-inv-table"><div class="m85-inv-line m85-inv-labels"><span>المادة</span><span>الفترة</span><span>الاختبار</span><span>الحالة</span><span>التغطية</span><span></span></div>'+sec.entries.map(invEntryHtml).join('')+'</div></section>';
        }).join('')+'</div></details>';
    }).join('');
  }
  function invFilterMatches(text,status,query,filter){
    return (!query||batchLabel(text).includes(batchLabel(query)))&&(filter==='all'||(filter==='inspected'?['verified','notice','roster','review','stale'].includes(status):filter==='attention'?['review','stale','unknown'].includes(status):status===filter));
  }
  function applyInvFilter(){
    const pane=document.querySelector('#'+APP_ID+' [data-pane="preflight"]');if(!pane)return;
    const rows=[...pane.querySelectorAll('[data-inv-row]')];
    for(const row of rows)row.hidden=!invFilterMatches(row.dataset.invText,row.dataset.invStatus,invQuery,invFilter);
    const filtering=!!invQuery.trim()||invFilter!=='all';
    for(const group of [...pane.querySelectorAll('[data-inv-group]')].reverse()){
      group.hidden=![...group.querySelectorAll('[data-inv-row]')].some(r=>!r.hidden);
      if(filtering&&!group.hidden&&group.tagName==='DETAILS')group.open=true;
    }
    const empty=pane.querySelector('[data-inv-empty]');if(empty)empty.hidden=rows.some(r=>!r.hidden);
  }
  function renderPreflightPane(){
    const s=invState(),same=invTermMatches(s),active=invActive(),h=escapeHtml;
    const map=same?s.map||[]:[],results=same?s.results||[]:[],issues=same?s.issues||[]:[],blocked=same?s.blocked||[]:[];
    const revision=batchDigest(loadSession()),entries=invEntries(map,results,blocked,issues,revision,same?s.displayOnly||[]:[]),stats=invStats(entries);
    const button=(act,t,disabled=false,primary=false)=>'<button type="button" class="m85-btn '+(primary?'primary':'light')+'" data-act="'+act+'" '+(disabled?'disabled':'')+'>'+t+'</button>';
    const metric=(n,label)=>'<div class="m85-stat"><b>'+n+'</b><span>'+label+'</span></div>';
    const scopes=invScopeOptions(map);if(invAutoScope!=='all'&&!scopes.some(x=>x.key===invAutoScope))invAutoScope='all';
    const shownScope=active?(s?.auto?.scope||s?.afterInventory?.scope||'all'):invAutoScope,shownReuse=active?(s?.auto?.reuse??s?.afterInventory?.reuse??invAutoReuse):invAutoReuse,shownNav=active?(s?.auto?.autoNav??s?.afterInventory?.autoNav??false):invAutoNav;
    const opts=[['all','جميع الحالات'],['pending','لم يُفحص'],['inspected','كشوف مفحوصة'],['verified','مطابق'],['notice','مع ملاحظات'],['attention','يحتاج مراجعة'],['display','عرض فقط'],['blocked','غير متاح للرصد']];
    return '<div class="m85-section"><div class="m85-section-title">خريطة التكليفات والفحص الشامل</div><div class="m85-section-body">'+
      '<p class="m85-note">ابدأ من شاشة اختيارات نور دون كشف. حدد نطاق الفحص، ثم ابدأ. سيُفتح الكشف آلياً. فعّل التنقل التلقائي إذا وافقت على تأكيد نافذة حفظ نور الأصلية بعد التحقق من ثبات الحقول. الفحص لا يعبي درجات.</p>'+
      '<div class="m85-filterbar"><label>نطاق الفحص الشامل<select data-role="inv-auto-scope" '+(active?'disabled':'')+'><option value="all">كل المسارات المتاحة</option>'+scopes.map(x=>'<option value="'+h(x.key)+'" '+(x.key===shownScope?'selected':'')+'>'+h(x.label)+' ('+x.count+')</option>').join('')+'</select></label><label><input type="checkbox" data-role="inv-auto-reuse" '+(shownReuse?'checked':'')+' '+(active?'disabled':'')+'> استخدام نتائج الفحص السابقة لنفس المسار والمصدر (لا تعني تحديثاً حياً)</label></div>'+
      '<div class="m85-note"><label><input type="checkbox" data-role="inv-auto-nav" '+(shownNav?'checked':'')+' '+(active?'disabled':'')+'> تنقل تلقائي بين الصفحات (السماح بتأكيد نافذة الحفظ الأصلية عند ثبات الحقول)</label></div>'+
      '<div class="m85-inline">'+button('inv-auto-start','بدء الفحص الشامل',active,true)+button('inv-start','اكتشاف التكليفات',active,true)+button('inv-capture',s?.status==='waiting'?'فحص الصفحة المفتوحة':'فحص الكشف الحالي',active&&(s?.status!=='waiting'||s?.mode==='auto-roster'),false)+(s?.mode==='auto-roster'&&s.status==='waiting'?button('inv-auto-poll','تحقق من الصفحة'): '')+(active?button('inv-stop','إيقاف الفحص'):'')+(s?.status==='paused'&&s.mode==='inventory'?button('inv-resume','استئناف'):s?.status==='paused'&&s.mode==='auto-roster'?button('inv-auto-resume','استئناف الفحص'):'')+button('inv-clear','حذف النتائج',active)+'</div>'+
      (s?'<p>'+h(s.message||'')+(!same?' — النتائج من سنة/فصل دراسي مختلف.':'')+'</p>':'')+
      (same?invAutoProgress(s):'')+
      '<div class="m85-grid">'+metric(stats.classes,'صفوف')+metric(stats.specialties,'مسميات الأقسام')+metric(stats.sections,'فصول بحسب القسم')+metric(stats.subjects,'مسميات المواد')+metric(map.length,'مسارات القوائم')+metric(results.length,'كشوف مفحوصة')+metric(stats.display,'كشوف عرض فقط')+metric(stats.blocked,'غير متاح للرصد')+metric(stats.unknown,'مسارات غير مؤكدة')+'</div>'+
      '<p class="m85-note">مسميات الأقسام تحسب دون تكرار، مع حفظ المعرّف الأصلي لكل صف وقسم. الخيارات الظاهرة ليست إثباتاً لإسناد فعلي حتى يُفتح الكشف. كشوف العرض فقط تُصنف دون فحص بقية صفحاتها.</p>'+
      (s?.current&&same?'<p>التغطية الحالية: '+Object.keys(s.current.pages).length+' / '+s.current.expected.length+' صفحات.</p>':'')+
      '<div class="m85-filterbar"><label>بحث في التكليفات<input type="text" data-role="inv-search" value="'+h(invQuery)+'" placeholder="الصف، القسم، الفصل أو المادة"></label><label>الحالة<select data-role="inv-filter">'+opts.map(([v,t])=>'<option value="'+v+'" '+(v===invFilter?'selected':'')+'>'+t+'</option>').join('')+'</select></label></div>'+
      renderSmartTemplatePane()+invTree(entries)+'<p data-inv-empty '+(entries.length?'hidden':'')+'>لا توجد تكليفات مطابقة لهذا العرض.</p>'+
      '<p class="m85-note">بيانات الفحص محفوظة محلياً في تبويب المتصفح، ولا تحفظ قيم الدرجات أو ترسل بيانات الطلاب إلى GitHub.</p></div></div>';
  }

  // Smart templates: use only completed, local, read-only roster snapshots.
  const SMART_MARK='M85_SCOPE_V1';
  let smartSelected='';
  function smartScopeKey(path){return JSON.stringify([1,3,4,5].map(i=>batchLabel(path[i].text)));}
  function smartHeaderList(columns){return ['السجل المدني','اسم الطالب','الصف','الفصل',...columns.map(c=>c.label+' / '+c.max),SMART_MARK];}
  function smartColumnsValid(columns){
    return Array.isArray(columns)&&columns.length>0&&columns.every(c=>typeof c.label==='string'&&clean(c.label)&&Number.isFinite(c.max)&&c.max>0&&!isAutoIgnoredSourceHeader(c.label))&&new Set(columns.map(c=>normalizeHeader(c.label))).size===columns.length&&new Set(smartHeaderList(columns)).size===smartHeaderList(columns).length;
  }
  function smartRecord(r){
    if(!r||!invValidPath(r.path)||!Array.isArray(r.expected)||!r.expected.length||r.expected.some((p,i)=>p!==i+1)||!r.pages)return null;
    const cover=invCoverage(r),pages=Object.values(r.pages),columns=pages[0]?.columns;
    if(!cover.complete||!cover.count||!smartColumnsValid(columns)||pages.some(p=>!p.rows.length||JSON.stringify(p.columns)!==JSON.stringify(columns)))return null;
    const rows=pages.flatMap(p=>p.rows);
    if(rows.some(x=>!normalizeStudentId(x.id)||!clean(x.name))||new Set(rows.map(x=>normalizeStudentId(x.id))).size!==rows.length)return null;
    return {path:r.path,columns,rows,at:r.at};
  }
  function smartTemplateScopes(s){
    if(!s||!invTermMatches(s))return [];
    const map=new Map(),results=new Map((s.results||[]).map(r=>[invKey(r.path),r])),non=new Set([...(s.displayOnly||[]),...(s.blocked||[])].map(x=>invKey(x.path)));
    for(const path of [...(s.map||[]),...(s.results||[]).map(r=>r.path)]){
      if(!invValidPath(path)||non.has(invKey(path)))continue;
      map.set(invKey(path),path);
    }
    const scopes=new Map();
    for(const [key,path] of map){
      const k=smartScopeKey(path);
      if(!scopes.has(k))scopes.set(k,{key:k,label:[1,3,4,5].map(i=>path[i].text).join(' — '),paths:[],records:[],missing:[]});
      const g=scopes.get(k);g.paths.push(path);
      const record=smartRecord(results.get(key));
      if(record)g.records.push(record);else g.missing.push(path);
    }
    return [...scopes.values()].map(g=>{
      const classSections=g.records.map(r=>JSON.stringify([String(r.path[0].value),normalizeSection(r.path[2].text)]));
      const ids=g.records.flatMap(r=>r.rows.map(x=>normalizeStudentId(x.id)));
      g.conflict=new Set(classSections).size!==classSections.length||new Set(ids).size!==ids.length;
      g.students=ids.length;return g;
    }).sort((a,b)=>a.label.localeCompare(b.label,'ar'));
  }
  function smartMeta(term,record){
    return {v:1,term,path:record.path.map(({kind,value,text})=>({kind,value:String(value),text})),columns:record.columns};
  }
  function smartExportRows(term,r){
    const meta=JSON.stringify(smartMeta(term,r));
    return [smartHeaderList(r.columns),...r.rows.slice().sort((a,b)=>compareArabicNames(a.name,b.name)).map(st=>[String(st.id),st.name,r.path[0].text,r.path[2].text,...r.columns.map(()=>''),meta])];
  }
  function smartValidateSheet(headers,rows){
    if(!headers.includes(SMART_MARK))return null;
    const fail=()=>{throw new Error('بيانات سياق القالب الذكي غير صالحة؛ أعد تنزيل القالب ولا تعدّل عمود السياق المخفي.');};
    if(!rows.length||headers.filter(h=>h===SMART_MARK).length!==1)fail();
    const raw=rows[0].values[SMART_MARK],m=safeJsonParse(raw,null);
    if(!m||m.v!==1||!Array.isArray(m.term)||m.term.length!==2||!m.term.every(x=>x?.value&&x?.text)||!Array.isArray(m.path)||!invValidPath(m.path)||!smartColumnsValid(m.columns)||JSON.stringify(headers)!==JSON.stringify(smartHeaderList(m.columns)))fail();
    const ids=new Set();
    for(const row of rows){
      const v=row.values,id=normalizeStudentId(v['السجل المدني']);
      if(v[SMART_MARK]!==raw||!id||ids.has(id)||!clean(v['اسم الطالب'])||batchLabel(v['الصف'])!==batchLabel(m.path[0].text)||normalizeSection(v['الفصل'])!==normalizeSection(m.path[2].text))fail();
      ids.add(id);
    }
    return m;
  }
  function smartGroupContext(session,groups,ctx=currentNoorContext(),grid=null){
    const scoped=groups.filter(g=>sheetById(session,g.sheetId)?.smartScope);
    if(scoped.length&&scoped.length!==groups.length)return false;
    for(const group of groups){
      const sheet=sheetById(session,group.sheetId),m=sheet?.smartScope;
      if(!m)continue;
      if(!m.term.every((x,i)=>invSame(x,[ctx.academicYear,ctx.semester][i]))||!m.path.every(x=>invSame(x,ctx[x.kind])))return false;
      const identity=session.identityMappings[group.headerSig]||autoIdentity(sheet.headers);
      if(identity.idCol!=='السجل المدني'||identity.nameCol!=='اسم الطالب'||identity.classCol!=='الصف'||identity.sectionCol!=='الفصل')return false;
      if(grid){
        const cols=grid.gradeColumns.map(c=>[normalizeHeader(c.label),c.max]);
        const expected=m.columns.map(c=>[normalizeHeader(c.label),c.max]);
        if(JSON.stringify(cols)!==JSON.stringify(expected))return false;
        const binding=session.gradeMappings[gradeMappingKey(grid.signature,group.headerSig)];
        if(binding&&grid.gradeColumns.some((c,i)=>binding.grades[c.key]!==smartHeaderList(m.columns)[4+i]))return false;
      }
    }
    return true;
  }
  function smartBatchScopeOK(session,jobs,cfg,ctx){
    const selected=jobs.flatMap(job=>batchGroups(session,job));
    const scoped=selected.filter(g=>sheetById(session,g.sheetId)?.smartScope);
    if(scoped.length&&scoped.length!==selected.length)return false;
    for(const job of jobs)for(const group of batchGroups(session,job)){
      const m=sheetById(session,group.sheetId)?.smartScope;if(!m)continue;
      if(!m.term.every((x,i)=>invSame(x,[ctx.academicYear,ctx.semester][i]))||String(m.path[0].value)!==job.classValue||normalizeSection(m.path[2].text)!==normalizeSection(job.sectionText)||[1,3,4,5].some(i=>batchLabel(m.path[i].text)!==batchLabel(cfg[m.path[i].kind])))return false;
    }
    return true;
  }
  function smartExportBusy(s,run,discovery){return s?.status==='running'||['running','paused'].includes(run?.status)||!!discovery?.active;}
  function smartDefaultScope(scopes){
    return scopes.slice().sort((a,b)=>Number(!!b.records.length&&!b.missing.length&&!b.conflict)-Number(!!a.records.length&&!a.missing.length&&!a.conflict)||b.students-a.students||b.records.length-a.records.length||Number(b.paths[0]?.[5]?.text.includes('الكل'))-Number(a.paths[0]?.[5]?.text.includes('الكل'))||a.label.localeCompare(b.label,'ar'))[0]?.key||'';
  }
  function smartExport(){
    if(smartExportBusy(invState(),batchRun(),loadDiscovery()))return setStatus('أوقف العمليات الجارية أولاً.','warn');
    if(typeof XLSX==='undefined')return setStatus('مكتبة Excel غير متاحة.','bad');
    const s=invState(),scope=smartTemplateScopes(s).find(x=>x.key===smartSelected);
    if(!scope||!scope.records.length||scope.conflict)return setStatus('اختر نطاقاً مكتملاً دون تداخل في الفصول أو الهويات.','warn');
    if(scope.missing.length)return setStatus('بعض كشوف النطاق غير مكتملة؛ أكمل الفحص أولاً.','warn');
    const wb=XLSX.utils.book_new(),names=new Set();
    wb.Workbook={Views:[{RTL:true}]};
    for(const [i,r] of scope.records.entries()){
      const data=smartExportRows(s.term,r),ws=XLSX.utils.aoa_to_sheet(data);
      ws['!cols']=[{wch:17},{wch:38},{wch:23},{wch:12},...r.columns.map(()=>({wch:32})),{hidden:true}];
      // Identity values are emitted as text; only the empty grade cells are for entry.
      ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:data.length-1,c:data[0].length-2}})};
      const base=(r.path[0].text+' - '+r.path[2].text).replace(/[\\/:?*\[\]]/g,' ').slice(0,27)||'فصل '+(i+1);
      let name=base,n=2;while(names.has(name))name=base.slice(0,27)+' '+n++;names.add(name);
      XLSX.utils.book_append_sheet(wb,ws,name);
    }
    XLSX.writeFile(wb,'M85-Noor-Smart-'+scope.label.replace(/[\\/:?*"<>|]/g,' ').slice(0,90)+'.xlsx');
    setStatus('تم إنشاء قالب فارغ لـ '+scope.records.length+' فصل و'+scope.students+' طالب من نتائج الفحص المحلية.','good');
  }
  function renderSmartTemplatePane(){
    const scopes=smartTemplateScopes(invState()),h=escapeHtml;
    if(!scopes.some(x=>x.key===smartSelected))smartSelected=smartDefaultScope(scopes);
    const g=scopes.find(x=>x.key===smartSelected),busy=smartExportBusy(invState(),batchRun(),loadDiscovery()),disabled=busy||!g||!g.records.length||g.missing.length||g.conflict;
    return '<div class="m85-section"><div class="m85-section-title">القوالب الذكية — من نتائج الفحص الشامل</div><div class="m85-section-body">'+
      '<p class="m85-note">اختر نطاقاً واحداً ثم نزّل ملفاً بأوراق الفصول المكتملة. املأ الدرجات فقط وأعد رفعه من الإعداد. لا تغيّر أعمدة الهوية أو سياق القالب المخفي، وأزل ملفات المصدر الأخرى لتجنب التداخل. النتائج لقطة سابقة وليست كشفاً حياً.</p>'+
      (!scopes.length?'<p>أكمل الفحص الشامل للسنة والفصل الحاليين أولاً.</p>':'<label>القسم / المادة / الفترة / الاختبار<select data-role="smart-scope">'+scopes.map(x=>'<option value="'+h(x.key)+'" '+(x.key===smartSelected?'selected':'')+'>'+h(x.label)+' — '+x.records.length+'/'+x.paths.length+'</option>').join('')+'</select></label>')+
      (g?'<div class="m85-grid"><div class="m85-stat"><b>'+g.records.length+'</b><span>فصول مكتملة</span></div><div class="m85-stat"><b>'+g.students+'</b><span>طلاب</span></div><div class="m85-stat"><b>'+g.missing.length+'</b><span>كشوف تحتاج فحصاً</span></div></div>'+
      (g.conflict?'<p class="m85-note">تداخل هويات أو فصول؛ لا يمكن تصدير هذا النطاق.</p>':'')+
      (busy?'<p class="m85-note">يمكن تغيير نطاق القالب الآن؛ لإتاحة التنزيل أوقف العملية الجارية أو انتظر اكتمالها.</p>':g.missing.length?'<p class="m85-note">التنزيل غير متاح حتى يكتمل فحص جميع كشوف هذا النطاق.</p>':invActive()?'<p class="m85-note">الفحص بانتظار إجراء؛ يمكنك تنزيل اللقطات المكتملة السابقة دون التأثير في الفحص.</p>':'')+
      '<table><thead><tr><th>الصف / الفصل</th><th>الطلاب</th><th>أعمدة الدرجات وحدودها</th></tr></thead><tbody>'+g.records.map(r=>'<tr><td>'+h(r.path[0].text+' / '+r.path[2].text)+'</td><td>'+r.rows.length+'</td><td>'+r.columns.map(c=>h(c.label+' ('+c.max+')')).join('، ')+'</td></tr>').join('')+'</tbody></table>':'')+
      '<button type="button" class="m85-btn primary" data-act="smart-export" '+(disabled?'disabled':'')+'>تنزيل قالب Excel فارغ</button></div></div>';
  }

  // ---------- Start ----------

  function init() {
    const uiOnStart = loadUi();
    if (uiOnStart.guideVersion !== VERSION) {
      uiOnStart.tab = 'setup';
      uiOnStart.guideVersion = VERSION;
      saveUi(uiOnStart);
    }
    const savedBatch=batchRun();
    if(savedBatch&&savedBatch.version===VERSION&&['running','paused'].includes(savedBatch.status)){
      const ui=loadUi();ui.tab='batch';ui.collapsed=false;saveUi(ui);
    }
    if(invActive()){const ui=loadUi();ui.tab='preflight';ui.collapsed=false;saveUi(ui);}
    mountApp();
    // النسخة المبسطة لا تستخدم فاحصاً أو تشغيلًا جماعياً؛ نحذف سجل التشخيص القديم لتوفير مساحة التخزين.
    localStorage.removeItem(DIAG_KEY);
    localStorage.removeItem(RUN_KEY);
    runtime.grid = detectNoorGrid();
    const session = loadSession();
    autoSuggestAllGroupMappings(session);
    saveSession(session, true);
    // Do not continue a write started by an older script/version on reload.
    const previousPager = safeJsonParse(sessionStorage.getItem(PAGER_FLOW_KEY) || 'null', null);
    if (previousPager && !previousPager.sourceRevision) sessionStorage.removeItem(PAGER_FLOW_KEY);
    clearClassFlow();
    if(!invActive())setTimeout(restorePagerFlowStatus, 450);
    bindNoorSelectionWatcher();
    if(savedBatch?.version===VERSION&&savedBatch.status==='running'){
      setStatus(savedBatch.message,'info');batchSchedule(350);
    } else if(savedBatch?.version===VERSION&&savedBatch.status==='paused') {
      setStatus(savedBatch.message,'warn');
    } else if(invActive()){const s=invState();setStatus(s.message,s.status==='paused'?'warn':'info');if(s.status==='running'||(s.mode==='auto-roster'&&s.status==='waiting'))invSchedule();} else ensureAutoAssignedDiscovery();

    // إذا عدّل المستخدم درجة يدوياً بعد التحليل، نحدث النسبة واللون عند انتهاء التعديل.
    let analysisTimer;
    document.addEventListener('change', (event) => {
      const el = event.target;
      if (!el || !/tbMark|ddlAbsenceType/i.test(`${el.id || ''} ${el.name || ''}`)) return;
      if(invActive()){const s=invState();clearTimeout(invTimer);s.status='stopped';s.message='تم تعديل درجة أثناء الفحص؛ توقف الفحص. راجع الكشف قبل أي تشغيل جديد.';invShow(s);return;}
      if (!runtime.analysis?.ok || batchRun()?.status==='running') return;
      clearTimeout(analysisTimer);
      analysisTimer = setTimeout(() => {analyzeCurrentPage({persist:true,paint:true,quiet:true});applyCurrentStudentFilter();}, 180);
    }, true);


    // Catch edits before blur; do not proceed away from a grade changed during inspection.
    document.addEventListener('input',event=>{
      const el=event.target;
      if(!el||!invActive())return;
      const table=document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
      if(!/tbMark|ddlAbsenceType/i.test(`${el.id||''} ${el.name||''}`)&&!(table?.contains(el)&&el.matches('input:not([type=hidden]):not([type=button]):not([type=submit]),select,textarea')))return;
      const s=invState();clearTimeout(invTimer);s.status='stopped';s.message='توقف الفحص بسبب تعديل درجة؛ راجع كشف نور.';invShow(s);
    },true);
    document.addEventListener('change',event=>{
      const el=event.target,table=document.getElementById('ctl00_PlaceHolderMain_gvDynamicStudentsMark');
      if(!invActive()||!table?.contains(el)||!el.matches('input:not([type=hidden]):not([type=button]):not([type=submit]),select,textarea'))return;
      const s=invState();clearTimeout(invTimer);s.status='stopped';s.message='توقف الفحص بسبب تعديل حقل في كشف نور؛ راجع الصفحة.';invShow(s);
    },true);
    // Only actual user interactions, not programmatic clicks used by the read-only queue.
    document.addEventListener('pointerdown',event=>{
      if(!event.isTrusted||!invActive())return;
      const s=invState(),el=event.target.closest('input,select,button,a');
      if(s?.mode!=='auto-roster'||s.status!=='running'||!el)return;
      if(/ddlAcademicYear|ddlSemesterCode|ddlClass|ddlSpecialty|rblSection|rblCourse|rblPeriod|rblExam|btnSearch|btnSave/i.test(`${el.id||''} ${el.name||''}`)){
        clearTimeout(invTimer);s.status='stopped';s.message='تم تغيير اختيارات نور يدوياً أثناء الفحص؛ توقف التشغيل.';invShow(s);
      }
    },true);
    // إعادة التثبيت لو أعاد نور بناء أجزاء الصفحة ديناميكياً دون reload كامل.
    const observer = new MutationObserver(() => {
      if (!document.getElementById(APP_ID)) mountApp();
    });
    observer.observe(document.documentElement, { childList:true, subtree:true });

    window.M85_NOOR_GRADES = Object.freeze({version:VERSION});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 120), { once:true });
  else setTimeout(init, 120);
})();
