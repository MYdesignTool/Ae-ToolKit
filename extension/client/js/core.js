/* Shared panel state. Shipped defaults are read once from data/ by the host. */
window.AELT = {};
var state = {
  ready: false, startupError: false, startupPending: false, rules: null, organizerSchemes: [], selectedSchemeId: 'preset-default',
  organizerProgressFolder: '',
  changelog: null, defaultExpressions: [], expressions: [], selectedExpressionId: null, selection: null,
  expressionBusy: false, debugEntries: [], quietMode: false, debugMode: false, animationScale: 1,
  scriptFolder: '', scripts: [], favFilterOn: false, selectedScriptFsName: null, scriptBusy: false
};
var els = {};
function $(id) { return document.getElementById(id); }
AELT.state = state;
