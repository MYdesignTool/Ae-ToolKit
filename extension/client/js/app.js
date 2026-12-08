// ============================================================================
// AE Local Toolkit — 前端入口 (client/js/app.js)
// 缓存 DOM 元素、绑定整理/表达式面板事件、初始化数据加载；并调用 scripts.js
// 暴露的 bindScriptEvents()/restoreScriptFolder()，统一在一个 DOMContentLoaded
// 中完成启动，保证 els 就绪后再绑定脚本事件。本文件必须最后加载。
// ============================================================================

  // 顶部 Tab 的滑动高亮指示器：把宽度与水平位移同步到当前激活的 tab。
  // 首次定位不做过渡（避免从 0 滑入）；之后切换 / 显隐 / 缩放时平滑滑动。
  function positionTabIndicator(animate) {
    var tabsEl = document.querySelector(".tabs");
    if (!tabsEl) return;
    var indicator = tabsEl.querySelector(".tab-indicator");
    var active = tabsEl.querySelector(".tab.active");
    if (!indicator || !active) return;
    var tabsRect = tabsEl.getBoundingClientRect();
    var activeRect = active.getBoundingClientRect();
    if (!animate) indicator.style.transition = "none";
    indicator.style.width = activeRect.width + "px";
    // 相对 .tabs 的 padding box 左边缘（扣除边框宽度），与指示器的 left:0 基准一致
    var offsetX = activeRect.left - tabsRect.left - tabsEl.clientLeft;
    indicator.style.transform = "translateX(" + offsetX + "px)";
    tabsEl.classList.add("tabs-ready");
    if (!animate) {
      // 下一帧恢复过渡，保证后续切换具备滑动动画
      setTimeout(function () { indicator.style.transition = ""; }, 0);
    }
  }

  var cancelViewExit = null;
  function bindEvents() {
    document.querySelectorAll(".tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var previous=document.querySelector('.tab.active');
        if (previous===tab) { if (tab.dataset.view==='expressions') refreshSelection(); return; }
        var outgoing = document.querySelector('.view.active'), incoming = $(tab.dataset.view + 'View');
        var tabs = Array.from(document.querySelectorAll('.tab'));
        var direction = tabs.indexOf(tab) > tabs.indexOf(previous) ? 1 : -1;
        var interrupted = !!cancelViewExit;
        if (cancelViewExit) { cancelViewExit(); cancelViewExit = null; }
        tabs.forEach(function (item) {
          item.classList.toggle('active', item === tab);
          item.setAttribute('aria-selected', String(item === tab)); item.tabIndex = item === tab ? 0 : -1;
        });
        positionTabIndicator(true);
        function showIncoming() {
          cancelViewExit = null;
          document.querySelectorAll('.view').forEach(function (item) { item.classList.toggle('active', item === incoming); });
          if (tab.dataset.view === 'expressions') refreshSelection();
          animateViewEntrance(incoming);
        }
        // A new click during exit takes precedence immediately; never queue page switches.
        if (!interrupted && outgoing && outgoing !== incoming) cancelViewExit = animateViewExit(outgoing, direction, showIncoming);
        else showIncoming();
      });
    });

    els.organizeBtn.addEventListener("click", organizeProject);
    els.animationScaleSelect.addEventListener('change', function () {
      setAnimationScale(Number(els.animationScaleSelect.value));
      AELT.settings.set('animationScale', state.animationScale);
      AELT.settings.persist();
    });
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', function () { setAnimationScale(state.animationScale); });
    AELT.organizer.bindEvents();
    bindGlobalFolderInputs();
    els.pingHostBtn.addEventListener('click', pingHost);
    els.debugModeToggle.addEventListener("change", function () {
      state.debugMode = els.debugModeToggle.checked;
      AELT.settings.set("debugMode", state.debugMode);
      syncDebugTabVisibility();
    });
    els.quietModeToggle.addEventListener("change", function () {
      state.quietMode = els.quietModeToggle.checked;
      AELT.settings.set("quietMode", state.quietMode);
      syncDebugTabVisibility();
    });
    els.expressionCompletionToggle.addEventListener('change', function () {
      var enabled = els.expressionCompletionToggle.checked;
      AELT.editor.setCompletionEnabled(enabled);
      AELT.settings.set('expressionCompletion', enabled);
      AELT.settings.persist();
    });
    els.expressionHelpToggle.addEventListener('change', function () {
      var enabled = els.expressionHelpToggle.checked;
      AELT.editor.setCompletionHelpEnabled(enabled);
      AELT.settings.set('expressionHelp', enabled);
      AELT.settings.persist();
    });
    els.expressionCompletionKeySelect.addEventListener('change', function () {
      var key = els.expressionCompletionKeySelect.value;
      AELT.editor.setCompletionAcceptKey(key);
      AELT.settings.set('expressionCompletionKey', key);
      AELT.settings.persist();
    });
    els.ignoreMainCompToggle.addEventListener("change", function () {
      state.ignoreMainComp = els.ignoreMainCompToggle.checked;
      AELT.settings.set("ignoreMainComp", state.ignoreMainComp);
      var off = !state.ignoreMainComp;
      if (els.ignoreMainCompField) els.ignoreMainCompField.style.display = off ? "none" : "";
      AELT.organizer.enableIgnoreNames(!off);
      if (els.ignoreMainCompFuzzyToggle) {
        els.ignoreMainCompFuzzyToggle.disabled = off;
        var fzLbl = els.ignoreMainCompFuzzyToggle.closest(".inline-check");
        if (fzLbl) fzLbl.classList.toggle("disabled", off);
      }
    });
    AELT.organizer.bindIgnoreNames();
    els.ignoreMainCompFuzzyToggle.addEventListener("change", function () {
      state.ignoreMainCompFuzzy = els.ignoreMainCompFuzzyToggle.checked;
      AELT.settings.set("ignoreMainCompFuzzy", state.ignoreMainCompFuzzy);
    });
    els.clearDebugBtn.addEventListener("click", function () {
      state.debugEntries = [];
      renderDebug();
      els.statusBar.textContent = t("Debug 已清空");
    });
  }

  function cacheEls() {
    [
      "dataLocation", "exportDataBtn", "importDataBtn",
      "versionLabel",
      "statusBar",
      "ruleGrid",
      "organizeBtn",
      "schemeSelect",
      "newSchemeBtn",
      "saveSchemeBtn",
      "discardSchemeBtn",
      "deleteSchemeBtn",
      "schemeMenuBtn", "schemeMenu", "renameSchemeBtn", "copySchemeBtn", "schemeSaveStatus",
      "compFolderInput",
      "solidFolderInput",
      "fallbackFolderInput",
      "addRuleBtn",
      "refreshSelectionBtn",
      "selectionStatus",
      "transformTargetsBtn",
      "expressionSearch",
      "expressionTagFilter", "expressionTags", "editExpressionTagsBtn", "animationScaleSelect",
      "expressionList",
      "expressionCode",
      "formatExpressionBtn", "expressionCompletionToggle", "expressionHelpToggle", "expressionCompletionKeySelect", "editorStatus", "languageSelect",
      "applyExpressionBtn",
      "removeExpressionBtn",
      "saveExpressionBtn",
      "deleteExpressionBtn",
      "pingHostBtn",
      "clearDebugBtn",
      "updateExpressionBtn",
      "quietModeToggle",
      "debugModeToggle",
      "ignoreMainCompToggle",
      "ignoreMainCompNames",
      "ignoreMainCompFuzzyToggle",
      "ignoreMainCompField",
      "debugLog",
      "scriptFolderBtn",
      "refreshScriptsBtn",
      "scriptFolderStatus",
      "scriptSearch",
      "favFilterBtn",
      "scriptList"
    ].forEach(function (id) {
      els[id] = $(id);
    });
  }

  function getExtensionRoot() {
    if (window.AeltNativeBridge) return window.AeltNativeBridge.extensionRoot;
    var url = new URL(window.location.href);
    var path = decodeURIComponent(url.pathname).replace(/\/client\/index\.html$/i, '');
    return url.hostname ? '//' + url.hostname + path : path.replace(/^\/([A-Za-z]:)/, '$1');
  }
  function reportStartupFailure(stage, result) {
    state.ready = false; state.startupError = true; state.startupPending = false;
    syncDebugTabVisibility();
    addDebug('startup', { stage:stage, extensionRoot:getExtensionRoot(), result:result }, true);
    setStatus(t('扩展启动失败，详细原因见 Debug。'));
    showToast(t('扩展启动失败，详细原因见 Debug'), 'error');
    document.querySelector('.tab[data-view="debug"]').click();
  }
  function callStartupHost(name, args, callback) {
    var retries = 0;
    function attempt() {
      var waiting = setTimeout(function () { setStatus(t('正在等待 AE 就绪，其他扩展或面板可能仍在加载…')); }, 1500);
      callHost(name, args, function (result) {
        clearTimeout(waiting);
        var queueTimeout = result.error && result.error.code === 'host_timeout';
        // Bootstrap only reads shipped defaults. AE can report this host error
        // during startup and succeed once its other startup work has settled.
        var bootstrapNotReady = name === 'AELT_bootstrap' && (!result.error || !result.error.code) &&
          result.messages && result.messages.length === 1 &&
          /^(?:Error:\s*)?After Effects error:\s*layer does not have a source\.?$/i.test(String(result.messages[0]).trim());
        if (!result.ok && (queueTimeout && retries < 1 || bootstrapNotReady && retries < 3)) {
          var delay = 1000 * Math.pow(2, retries++);
          addDebug('startup-retry', { method:name, retry:retries, delay:delay, result:result }, true);
          setStatus(t('正在等待 AE 就绪，其他扩展或面板可能仍在加载…'));
          setTimeout(attempt, delay); return;
        }
        callback(result);
      });
    }
    attempt();
  }
  function init() {
    cacheEls(); AELT.imeFocus.init(); AELT.i18n.init(); bindEvents(); bindScriptEvents(); bindExpressionEvents(); AELT.editor.init(); AELT.selects.init();
    positionTabIndicator(false);
    window.addEventListener('resize', function () { positionTabIndicator(false); });
    window.addEventListener('focus', function () { if ($('expressionsView').classList.contains('active')) refreshSelection(); });
    document.querySelector('.tabs').addEventListener('keydown', function (event) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      var tabs = Array.from(document.querySelectorAll('.tab')).filter(function (tab) { return tab.style.display !== 'none'; });
      var index = tabs.indexOf(document.activeElement);
      index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault(); tabs[index].click(); tabs[index].focus();
    });
    function bootstrap() {
      callStartupHost('AELT_bootstrap', [], function (result) {
        if (!result.ok) { reportStartupFailure('bootstrap', result); return; }
        state.rules = normalizeScheme(result.rules);
        state.organizerProgressFolder = result.organizerProgressFolder || '';
        state.organizerSchemes = [cloneData(state.rules)]; state.selectedSchemeId = state.rules.id;
        state.defaultExpressions = result.expressions;
        state.expressions = visibleExpressions(); state.changelog = result.changelog;
        renderRules(); renderExpressions(); loadSettings(); renderChangelog();
        state.ready = true; state.startupPending = false; state.startupError = false; syncDebugTabVisibility();
        loadOrganizerSchemesFromHost(); restoreScriptFolder(); refreshSelection();
      });
    }
    function startHost() {
      if (state.startupPending) return;
      state.startupPending = true;
      setStatus(t('正在连接 AE…'));
      callStartupHost('AELT_setModuleBase', [getExtensionRoot(), true], function (result) {
        if (!result.ok) { reportStartupFailure('host-loader', result); return; }
        AELT.settings.load(function (loaded, settingsResult) {
          if (!loaded) { reportStartupFailure('settings', settingsResult); return; }
          AELT.i18n.setLanguage(AELT.settings.get('language', 'zh-CN'), false);
          bootstrap();
        });
      });
    }
    AELT.app.retryStartup = startHost;
    startHost();
    els.exportDataBtn.addEventListener('click', function () {
      AELT.settings.persist(function (saved) {
        if (!saved.ok) return;
        callHost('AELT_exportUserData', [AELT.i18n.getLanguage()], function (result) { if (!result.cancelled) showToast(result.ok ? t('备份已导出') : result.messages.join(' '), result.ok ? 'success' : 'error'); });
      });
    });
    els.importDataBtn.addEventListener('click', function () {
      showConfirmDialog(t('导入将替换当前设置并合并整理方案。未保存的表达式草稿会丢失，原数据会自动备份。继续？'), function (ok) {
        if (!ok) return;
        function importBackup() {
          callHost('AELT_importUserData', [AELT.i18n.getLanguage()], function (result) {
            if (result.cancelled) return;
            if (!result.ok) { showToast(result.messages.join(' '), 'error'); return; }
            window.location.reload();
          });
        }
        if (AELT.settings.isLoaded()) AELT.settings.persist(function (saved) { if (saved.ok) importBackup(); });
        else importBackup();
      });
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) AELT.settings.persist(); });
    window.addEventListener('beforeunload', function () { AELT.settings.persist(); });
  }

// 应用启动：DOM 就绪后执行 init（此时所有模块脚本均已加载完成）。
document.addEventListener("DOMContentLoaded", init);

AELT.app = {
  cacheEls: cacheEls,
  bindEvents: bindEvents,
  init: init,
  positionTabIndicator: positionTabIndicator,
};
