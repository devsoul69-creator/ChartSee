// ChartSee 03-Tabs.js - P7-WORKSPACE-2026-12-09 - Per-broker tabs + Workspaces, no silent overwrite, symbol change forks Workspace.
// If this line is MISSING when you open the file in the browser, you are loading the OLD broken file.
window.CHARTSEE_TABS_VERSION = "P7-WORKSPACE-2026-12-09";
// ChartSee v42 - 03-tabs.js (file 3 of 8). Tabs + Workspaces PER-BROKER. Workspace only changes on explicit Save.
// ===== Tab State Management (P0-12) =====
// Each tab has its own isolated state
function createTabState(symbol='XAUUSD', timeframe='M15', chartType='candles') {
  return {
    id: Date.now() + Math.random(),
    kind: 'chart',
    symbol: symbol,
    timeframe: timeframe,
    chartType: chartType,
    account_id: (function(){ try{ return (typeof acc==='function'?acc():'xm'); }catch(e){ return 'xm'; } })(), /* INFO ONLY: which account this tab was saved on. NEVER used to switch backend. Account is global (bottom bar). */
    candles: [],
    customPlots: {},
    attachedScripts: {},
    drawings: [],
    view: {start: 0, end: 0},
    _viewKey: null,
    cs: (typeof CS!=='undefined'?JSON.parse(JSON.stringify(CS)):null), // V1 Workspace: full Chart Style snapshot
    // Chart theme (can be global or per-tab)
    chartBg: window.chartBg || CHART_DEFAULTS.bg,
    chartUp: window.chartUp || CHART_DEFAULTS.up,
    chartDown: window.chartDown || CHART_DEFAULTS.down,
    showGrid: window.showGrid !== false,
    chartScale: window.chartScale || CHART_DEFAULTS.scale,
    // SMC overlay states
    showFVG: true,
    showOB: true,
    showBOS: true,
    showPD: true,
    showEMA: true,
    // Replay state
    replayMode: false,
    replayIdx: 0,
    replayPhase: 3,
    layoutSym: null, layoutTf: null, // P7: symbol/timeframe the linked Workspace had when this tab opened it. Used to detect fork.
    // Drawing tool state
    activeTool: 'cross',
    magnetMode: 'off',
    selectedDrawing: -1,
    dragMode: null,
    dragOffset: null,
    pendingPoints: [],
    brushPoints: [],
  };
}

// ===== Chart tabs =====
const CHART_TAB_KEY='chartsee_tabs';
// ===== P5 PER-BROKER + P7 WORKSPACE IDENTITY =====
// Tabs + Workspaces are per-broker: chartsee_tabs_xm / chartsee_tabs_hfm, chartsee_layouts_xm / chartsee_layouts_hfm.
// Workspace identity = time (unique ID), NOT name, NOT symbol. A Tab links to a Workspace via layoutTime + layoutSym + layoutTf.
// Rule: Changing symbol/timeframe FORKS the tab - it unlinks from the old Workspace. Save then creates a NEW Workspace, never overwrites the old one.
// Rule: Workspace NEVER changes on tab switch / autosave. Only explicit Save Workspace changes it. This fixes silent overwrite of Favorites.
function getCurrentAccountId(){ try{ let a=(typeof acc==='function'?acc():'xm')||'xm'; return String(a).toLowerCase(); }catch(e){ return 'xm'; } }
function getTabsKey(accountId){ let a=String(accountId||getCurrentAccountId()||'xm').toLowerCase(); return CHART_TAB_KEY+'_'+a; }
function getLayoutsKey(accountId){ let a=String(accountId||getCurrentAccountId()||'xm').toLowerCase(); return 'chartsee_layouts_'+a; }
function getLayoutsFor(accountId){ try{ return JSON.parse(localStorage.getItem(getLayoutsKey(accountId))||'[]'); }catch(e){ return []; } }
function setLayoutsFor(accountId, arr){ try{ localStorage.setItem(getLayoutsKey(accountId), JSON.stringify(arr||[])); }catch(e){} }
function migrateLegacyStorage(){ try{ let cur=getCurrentAccountId(); // P7: Split global by account_id, not copy-all to current broker. Old copy-all made both brokers show same list.
  let _g=[]; try{ _g=JSON.parse(localStorage.getItem('chartsee_layouts')||'[]'); }catch(e){ _g=[]; }
  if(_g.length){ let _xm=_g.filter(x=>(x.account_id||'').toLowerCase()==='xm'); let _hfm=_g.filter(x=>(x.account_id||'').toLowerCase()==='hfm'); let _none=_g.filter(x=>!x.account_id);
    if(!localStorage.getItem(getLayoutsKey('xm')) && (_xm.length||_none.length)) localStorage.setItem(getLayoutsKey('xm'), JSON.stringify(_xm.concat(_none.filter((_,i)=>cur==='xm'&&i===0?true:false)))); // no-account goes to current broker only, once
    if(!localStorage.getItem(getLayoutsKey('hfm')) && _hfm.length) localStorage.setItem(getLayoutsKey('hfm'), JSON.stringify(_hfm));
    if(!localStorage.getItem(getLayoutsKey(cur)) && !_xm.length && !_hfm.length && _none.length) localStorage.setItem(getLayoutsKey(cur), JSON.stringify(_none));
  }
  if(!localStorage.getItem(getTabsKey(cur)) && localStorage.getItem(CHART_TAB_KEY)){ localStorage.setItem(getTabsKey(cur), localStorage.getItem(CHART_TAB_KEY)); } }catch(e){} }
function loadTabsForAccount(accountId){
  let want=String(accountId||getCurrentAccountId()||'xm').toLowerCase();
  let restored=null; try{ restored=JSON.parse(localStorage.getItem(getTabsKey(want))||'null'); }catch(e){ restored=null; }
  let _appSet={}; try{_appSet=JSON.parse(localStorage.getItem('chartsee_app_settings')||'{}');}catch(e){} if(_appSet.setAutoRestore===false) restored=null;
  if(restored && Array.isArray(restored.tabs) && restored.tabs.length){
    chartTabs=restored.tabs.map(s=>{
      const tab=createTabState(s.symbol||'XAUUSD', s.timeframe||'M15', s.chartType||'candles');
      tab.id=s.id||tab.id; tab.view=s.view||{start:0,end:0}; tab._viewKey=s._viewKey||null; tab.drawings=s.drawings||[];
      tab.chartBg=s.chartBg||tab.chartBg; tab.chartUp=s.chartUp||tab.chartUp; tab.chartDown=s.chartDown||tab.chartDown;
      tab.showGrid=s.showGrid!==false; tab.chartScale=s.chartScale||tab.chartScale;
      tab.showFVG=s.showFVG!==false; tab.showOB=s.showOB!==false; tab.showBOS=s.showBOS!==false; tab.showPD=s.showPD!==false; tab.showEMA=s.showEMA!==false;
      tab.hideDrawings=s.hideDrawings||false; tab.hideIndicators=s.hideIndicators||false; tab.replayMode=s.replayMode||false; tab.replayIdx=s.replayIdx||0; tab.replayPhase=s.replayPhase??3; tab.activeTool=s.activeTool||'cross'; tab.magnetMode=s.magnetMode||'off';
      tab.account_id=s.account_id||tab.account_id; tab.layoutName=s.layoutName||null; tab.layoutTime=s.layoutTime||null;
      tab.layoutSym=s.layoutSym||(s.layoutTime? (s.symbol||'XAUUSD') : null); tab.layoutTf=s.layoutTf||(s.layoutTime? (s.timeframe||'M15') : null);
      tab.cs=s.cs?JSON.parse(JSON.stringify(s.cs)):tab.cs||null; tab.candles=[]; tab.customPlots=s.customPlots||{}; tab.attachedScripts=s.attachedScripts||{}; return tab;
    });
    activeTabId=restored.activeTabId; if(!chartTabs.find(tab=>tab.id===activeTabId)) activeTabId=chartTabs[0].id;
  } else { const tab=createTabState('XAUUSD', 'M15', window.chartType||'candles'); chartTabs=[tab]; activeTabId=tab.id; }
  try{ window._chartseePrevAccount=want; }catch(e){}
  loadGlobalsFromActiveTab(); renderChartTabs(); showChartPage(); candles=[]; draw(); loadAll();
}
window.chartseeOnAccountChanged=function(newAccountId){ try{ loadTabsForAccount(newAccountId); }catch(e){} };
// P7: If linked tab's symbol/timeframe no longer matches the Workspace it came from, it is a FORK - unlink it so Save creates NEW, not overwrites old.
function unlinkTabIfSymbolChanged(tab){ try{ if(!tab || !tab.layoutTime) return false; let _sym=(tab.symbol||'').toUpperCase(); let _tf=tab.timeframe||''; let _ls=(tab.layoutSym||'').toUpperCase(); let _lt=tab.layoutTf||''; if(_ls && _sym!==_ls || _lt && _tf!==_lt){ let _old=tab.layoutName||'Workspace'; tab.layoutTime=null; tab.layoutName=null; tab.layoutSym=null; tab.layoutTf=null; try{ if(typeof updateLayoutNameLabel==='function') updateLayoutNameLabel(); }catch(e){} log('Symbol changed ('+_ls+' '+_lt+' -> '+_sym+' '+_tf+') - tab unlinked from "'+_old+'". Save Workspace will create a NEW Workspace, old one untouched.'); return true; } }catch(e){} return false; }
let chartTabs=[], activeTabId=null;
function getActiveTabState(){ return chartTabs.find(t=>t.id===activeTabId)||chartTabs[0]; }
function saveGlobalsToActiveTab(){
  const tab=getActiveTabState(); if(!tab) return; if(tab.kind==='newtab') return;
  if(window._tfLoading) return; // v42: TF switch in flight - candles do not match TF yet. Do not persist a mismatched (candles, TF) pair or the tab will keep showing 02:00.
  tab.candles=candles; tab.customPlots=customPlots; tab.attachedScripts=attachedScripts; tab.drawings=drawings; tab.view={...view}; tab._viewKey=window._viewKey;
  tab.chartType=window.chartType||'candles'; tab.timeframe=window.customTfValue||tf(); tab.symbol=sym(); try{ tab.account_id=(typeof acc==='function'?acc():'xm'); }catch(e){} /* INFO ONLY: saved account for display. Load never applies it. */
  tab.chartBg=window.chartBg; tab.chartUp=window.chartUp; tab.chartDown=window.chartDown; tab.showGrid=window.showGrid; tab.chartScale=window.chartScale;
  try{ tab.cs=(typeof CS!=='undefined'?JSON.parse(JSON.stringify(CS)):tab.cs||null); }catch(e){} // V1: full Chart Style, not just 3 colors
  tab.showFVG=$('showFVG')?.checked??true; tab.showOB=$('showOB')?.checked??true; tab.showBOS=$('showBOS')?.checked??true; tab.showPD=$('showPD')?.checked??true; tab.showEMA=$('showEMA')?.checked??true;
  tab.replayMode=replayMode; tab.replayIdx=replayIdx; tab.replayPhase=replayPhase;
  tab.activeTool=activeTool; tab.magnetMode=magnetMode; tab.selectedDrawing=selectedDrawing; tab.dragMode=dragMode; tab.dragOffset=dragOffset;
  tab.pendingPoints=[...pendingPoints]; tab.brushPoints=[...brushPoints]; tab.hideDrawings=hideDrawings; tab.hideIndicators=hideIndicators;
  tab.time=Date.now();
  // P7: NO autosave to Workspace. Workspace only changes on explicit Save Workspace. Old autosave overwrote Favorite on every tab switch / symbol change.
  try{ unlinkTabIfSymbolChanged(tab); }catch(e){}
  try{ if(tab.layoutTime){ let _all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]'); let _idx=_all.findIndex(x=>String(x.time)===String(tab.layoutTime)); if(_idx>=0){ _all[_idx].sym=tab.symbol; _all[_idx].tf=tab.timeframe; _all[_idx].chartType=tab.chartType; _all[_idx].drawings=tab.drawings||[]; _all[_idx].attachedScripts=tab.attachedScripts||{}; _all[_idx].customPlots=tab.customPlots||{}; _all[_idx].chartBg=tab.chartBg; _all[_idx].chartUp=tab.chartUp; _all[_idx].chartDown=tab.chartDown; _all[_idx].showGrid=tab.showGrid; _all[_idx].chartScale=tab.chartScale; _all[_idx].showFVG=tab.showFVG; _all[_idx].showOB=tab.showOB; _all[_idx].showBOS=tab.showBOS; _all[_idx].showPD=tab.showPD; _all[_idx].showEMA=tab.showEMA; _all[_idx].cs=tab.cs||_all[_idx].cs||null; _all[_idx].view=tab.view||_all[_idx].view||{start:0,end:0}; _all[_idx].account_id=tab.account_id||_all[_idx].account_id||null; _all[_idx].time=tab.layoutTime; localStorage.setItem(getLayoutsKey(), JSON.stringify(_all)); try{ markLayoutSaved(); updateLayoutNameLabel(); }catch(e){} } } }catch(e){}
}
function loadGlobalsFromActiveTab(){
  const tab=getActiveTabState(); if(!tab) return; if(tab.kind==='newtab') return;
  candles=tab.candles||[]; customPlots=tab.customPlots||{}; attachedScripts=tab.attachedScripts||{}; drawings=tab.drawings||[];
  /* P4 GLOBAL ACCOUNT FIX: Do NOT restore tab.account_id into the dropdown. Dropdown = global account (bottom bar). Tab account is info only.
     Old line flipped dropdown to Workspace account while backend stayed on old account, so next loadAll asked for wrong symbol format (BTCUSD# vs #BTCUSD) and showed No candles. */
  view={...(tab.view||{start:0,end:0})}; window._viewKey=tab._viewKey||null;
  window.chartType=tab.chartType||'candles'; window.customTfValue=tab.timeframe||'M15';
  $('symbol').value=tab.symbol||'XAUUSD'; setTFUI(tab.timeframe||'M15'); $('chartType').value=tab.chartType||'candles';
  window.chartBg=tab.chartBg||CHART_DEFAULTS.bg; window.chartUp=tab.chartUp||CHART_DEFAULTS.up; window.chartDown=tab.chartDown||CHART_DEFAULTS.down; window.showGrid=tab.showGrid!==false; window.chartScale=tab.chartScale||CHART_DEFAULTS.scale;
  try{ if(tab.cs && typeof CS!=='undefined'){ CS=Object.assign({}, (typeof CS_DEFAULTS!=='undefined'?CS_DEFAULTS:{}), tab.cs); if(typeof csApply==='function') csApply(false); } }catch(e){} // V1: restore full Chart Style
  let aw=$('chartWrap'); if(aw) aw.style.background=window.chartBg;
  if($('showFVG')) $('showFVG').checked=tab.showFVG!==false; if($('showOB')) $('showOB').checked=tab.showOB!==false; if($('showBOS')) $('showBOS').checked=tab.showBOS!==false; if($('showPD')) $('showPD').checked=tab.showPD!==false; if($('showEMA')) $('showEMA').checked=tab.showEMA!==false;
  replayMode=tab.replayMode||false; replayIdx=tab.replayIdx||0; replayPhase=tab.replayPhase??3;
  activeTool=tab.activeTool||'cross'; magnetMode=tab.magnetMode||'off'; selectedDrawing=tab.selectedDrawing||-1; dragMode=tab.dragMode||null; dragOffset=tab.dragOffset||null;
  pendingPoints=tab.pendingPoints||[]; brushPoints=tab.brushPoints||[]; hideDrawings=tab.hideDrawings||false; hideIndicators=tab.hideIndicators||false; window.hideDrawings=hideDrawings; window.hideIndicators=hideIndicators;
  document.querySelectorAll('#drawToolbar button').forEach(x=>x.classList.toggle('active',x.dataset.tool===activeTool));
  let lbl=document.getElementById('activeToolLabel'); if(lbl) lbl.textContent=activeTool;
  if($('magnetStrong')) $('magnetStrong').checked=magnetMode==='strong'; if($('magnetWeak')) $('magnetWeak').checked=magnetMode==='weak'; if($('lockDrawings')) $('lockDrawings').checked=false;
  renderAttached(); renderLeftIndicators(); applyChartSettingsToDialog();
}
// Call this when symbol/timeframe/chartType changes to update active tab and tab label
function updateActiveTabMeta(){
  const tab=getActiveTabState(); if(!tab) return;
  tab.symbol=sym(); tab.timeframe=tf(); tab.chartType=window.chartType||'candles';
  // P7: Symbol/TF change forks the tab immediately - unlink so Save creates NEW, not overwrites old Favorite.
  try{ unlinkTabIfSymbolChanged(tab); }catch(e){}
  renderChartTabs();
}

// ===== Task 1 fix: missing tab functions - these were called but never defined, so initChartTabs()/renderChartTabs()/openNewChartTab() threw ReferenceError =====
function persistTabs(accountId){
  try{
    // P4: Save FULL tab state. Old version dropped attachedScripts, customPlots, cs, layout link, replay, tool state,
    // so after a reload tabs lost indicators and lost their Workspace link (next Save created a duplicate Workspace).
    // Candles are intentionally NOT saved - they are reloaded fresh via loadAll() to keep localStorage small.
    const toSave=chartTabs.filter(tab=>tab.kind!=='newtab').map(tab=>({id:tab.id, symbol:tab.symbol, timeframe:tab.timeframe, chartType:tab.chartType, view:tab.view, _viewKey:tab._viewKey, drawings:tab.drawings||[], attachedScripts:tab.attachedScripts||{}, customPlots:tab.customPlots||{}, cs:tab.cs||null, layoutName:tab.layoutName||null, layoutTime:tab.layoutTime||null, chartBg:tab.chartBg, chartUp:tab.chartUp, chartDown:tab.chartDown, showGrid:tab.showGrid, chartScale:tab.chartScale, showFVG:tab.showFVG, showOB:tab.showOB, showBOS:tab.showBOS, showPD:tab.showPD, showEMA:tab.showEMA, hideDrawings:tab.hideDrawings||false, hideIndicators:tab.hideIndicators||false, replayMode:tab.replayMode||false, replayIdx:tab.replayIdx||0, replayPhase:tab.replayPhase??3, activeTool:tab.activeTool||'cross', magnetMode:tab.magnetMode||'off', account_id:tab.account_id}));
    if(!toSave.length){ localStorage.removeItem(getTabsKey()); return; } localStorage.setItem(getTabsKey(), JSON.stringify({tabs:toSave, activeTabId}));
  }catch(e){}
}
function renderChartTabs(){
  const el=$('chartTabs'); if(!el) return;
  el.innerHTML='';
  chartTabs.forEach(tab=>{
    const d=document.createElement('div');
    d.className='chartTab'+(tab.id===activeTabId?' active':'');
    if(tab.kind==='newtab'){ d.classList.add('is-newtab'); d.innerHTML='<span class="tabSym">New tab</span><span class="tabX" title="Close tab">×</span>'; d.onclick=()=>{ if(tab.id!==activeTabId) switchToTab(tab.id); }; const _x=d.querySelector('.tabX'); _x.onclick=(e)=>{ e.stopPropagation(); closeChartTab(tab.id); }; el.appendChild(d); return; }
    let _lp=(tab.candles&&tab.candles.length?tab.candles[tab.candles.length-1].close:(tab.id===activeTabId&&candles.length?candles[candles.length-1].close:null)); let _set2={}; try{_set2=JSON.parse(localStorage.getItem('chartsee_app_settings')||'{}');}catch(e){} let _isActiveTab=(tab.id===activeTabId); let _showPrice=_set2.tabLastPrice!==false, _showPct=_set2.tabChangePct!==false, _showTicker=_set2.tabTicker!==false, _showIcon=_set2.tabChangeIcon!==false, _showLogo=_set2.tabLogo!==false, _showLayout=_set2.tabLayout!==false; /* V1 Workspaces: price + change on EVERY tab, not just active. Inactive tabs use their own saved candles. P4: % uses today's open, not first candle 2000 bars ago. */ let _chg=''; if((_showPct||_showIcon) && tab.candles && tab.candles.length>1){ let _c=tab.candles[tab.candles.length-1].close; let _o=tab.candles[tab.candles.length-2].close; try{ let _today=new Date(); _today.setHours(0,0,0,0); let _dayOpen=null; for(let _i=0;_i<tab.candles.length;_i++){ let _t=tab.candles[_i].time; let _d=(_t>1e12?new Date(_t):new Date(_t*1000)); if(_d>=_today){ _dayOpen=tab.candles[_i].open!=null?tab.candles[_i].open:tab.candles[_i].close; break; } } if(_dayOpen!=null) _o=_dayOpen; }catch(e){} let _pp=((_c-_o)/_o*100); let _ic=_showIcon?(_pp>=0?'▲ ':'▼ '):''; let _pc=_showPct?Math.abs(_pp).toFixed(2)+'%':''; if(_ic||_pc) _chg='<span class="tabTf" style="color:'+(_pp>=0?'#089981':'#f23645')+'">'+_ic+_pc+'</span>'; } let _logo=_showLogo?'<span style="width:8px;height:8px;border-radius:50%;background:#2962ff;display:inline-block"></span>':''; d.innerHTML=_logo+'<span class="tabSym">'+(_showTicker?(tab.symbol||'XAUUSD'):'')+'</span>'+(_showPrice&&_lp!=null?'<span class="tabPrice">'+_lp.toFixed(2)+'</span>':'')+_chg+(_showLayout?'<span class="tabTf">'+tfLabel(tab.timeframe||'M15')+'</span>':'')+'<span class="tabX" title="Close tab">×</span>';
    d.onclick=()=>{ if(tab.id!==activeTabId) switchToTab(tab.id); };
    const x=d.querySelector('.tabX');
    x.onclick=(e)=>{ e.stopPropagation(); closeChartTab(tab.id); };
    el.appendChild(d);
  });
  persistTabs();
}
function showNewTabPage(){ let np=$('newTabPage'), cw=$('chartWrap'), ip=$('indPanes'); if(np) np.style.display='block'; if(cw) cw.style.display='none'; if(ip) ip.style.display='none'; refreshNewTabPage(); }
function showChartPage(){ let np=$('newTabPage'), cw=$('chartWrap'), ip=$('indPanes'); if(np) np.style.display='none'; if(cw) cw.style.display='block'; if(ip) ip.style.display=''; }

// Helper for explicit Connect ONLY (bottom bar / dropdown / Accounts dialog). NOT used by Workspaces or tabs - those keep the current account.
// This is the ONE place that calls POST /connect to switch the backend. Tabs and Workspaces never call it.
// Old bug: loadGlobals set dropdown to tab.account_id without calling /connect, so dropdown and backend diverged and loadAll asked for the wrong symbol format.
function switchBackendAccount(accountId, force){
  try{
    let want=(accountId||'').toLowerCase();
    if(!want) return Promise.resolve(true);
    let cur=''; try{ cur=(typeof acc==='function'?acc():'').toLowerCase(); }catch(e){}
    if(!force && cur===want) return Promise.resolve(true);
    try{ saveGlobalsToActiveTab(); persistTabs(cur); }catch(e){}
    try{ if($('account')) $('account').value=want; }catch(e){}
    let label=(want==='xm'?'XMGlobal':want==='hfm'?'HFM':want);
    log('Switching to '+label+' — loading '+label+' tabs + Workspaces…');
    return fetch(API+'/connect?account_id='+encodeURIComponent(want),{method:'POST'}).then(r=>r.json()).then(r=>{
      if(r && r.ok!==false){ log('Connected to '+label); try{ window._chartseePrevAccount=want; }catch(e){} try{ loadTabsForAccount(want); }catch(e){ try{ loadAll(); }catch(e){} } return true; }
      log('Account switch failed: '+((r&&r.error)||'unknown')+' — staying on '+(cur||'current account'));
      try{ if($('account')) $('account').value=cur; }catch(e){}
      return false;
    }).catch(e=>{ log('Account switch failed: '+e.message); try{ if($('account')) $('account').value=cur; }catch(e){} return false; });
  }catch(e){ return Promise.resolve(false); }
}

function openLayoutInCurrentTab(lay){ // v17+18: open in CURRENT tab, restore FULL snapshot, layouts stay independent
  let cur=getActiveTabState(); if(!cur) return;
  // P7 PER-BROKER: Workspaces belong to current broker. Opening one does NOT switch backend.
  // The account is chosen by the user in the bottom bar, not by the Workspace.
  // If the Workspace was saved on another account, its symbol is translated in loadAll (BTCUSD# -> #BTCUSD on HFM, XAUUSD <-> GOLD#).
  // Old behaviour (switch backend on open) broke here: XM terminal is not running while on HFM, so /connect could not give candles and the tab opened as "No candles" on the wrong broker.
  let _apply=(tab)=>{ tab.kind='chart'; tab.symbol=(lay.sym||'XAUUSD').toUpperCase(); tab.timeframe=lay.tf||'M15'; tab.chartType=lay.chartType||'candles'; tab.drawings=JSON.parse(JSON.stringify(lay.drawings||[])); tab.candles=[]; tab.customPlots=JSON.parse(JSON.stringify(lay.customPlots||{})); tab.attachedScripts=JSON.parse(JSON.stringify(lay.attachedScripts||{})); tab.layoutName=lay.name; tab.layoutTime=lay.time; tab.layoutSym=(lay.sym||'XAUUSD').toUpperCase(); tab.layoutTf=lay.tf||'M15'; tab.cs=lay.cs?JSON.parse(JSON.stringify(lay.cs)):tab.cs||null; tab.view=lay.view?JSON.parse(JSON.stringify(lay.view)):{start:0,end:0}; tab._viewKey=lay._viewKey||null; if(lay.account_id) tab.account_id=lay.account_id; /* INFO ONLY - loadGlobals never applies it, so dropdown stays on current global account */ if(lay.chartBg) tab.chartBg=lay.chartBg; if(lay.chartUp) tab.chartUp=lay.chartUp; if(lay.chartDown) tab.chartDown=lay.chartDown; if(lay.showGrid!==undefined) tab.showGrid=lay.showGrid; if(lay.chartScale) tab.chartScale=lay.chartScale; if(lay.showFVG!==undefined) tab.showFVG=lay.showFVG; if(lay.showOB!==undefined) tab.showOB=lay.showOB; if(lay.showBOS!==undefined) tab.showBOS=lay.showBOS; if(lay.showPD!==undefined) tab.showPD=lay.showPD; if(lay.showEMA!==undefined) tab.showEMA=lay.showEMA; };
  _apply(cur);
  loadGlobalsFromActiveTab(); renderChartTabs(); showChartPage(); candles=[]; draw(); loadAll(); log('Opened workspace: '+(lay.name||'')+' in this tab'); }
function refreshNewTabPage(){ try{
  // V1 Workspaces: Quick chart must bind BEFORE the empty-layout early return, otherwise it never appears with 0 workspaces.
  try{ let _q=$('newTabQuick'); if(_q && !_q.dataset.bound){ _q.dataset.bound='1'; ['XAUUSD','EURUSD','GBPUSD','USDJPY','GOLD#','BTCUSD#'].forEach(_s=>{ let _b=document.createElement('button'); _b.textContent=_s; _b.title='Open '+_s+' in this tab'; _b.onclick=()=>openQuickChart(_s); _q.appendChild(_b); }); let _blank=document.createElement('button'); _blank.textContent='Blank chart'; _blank.title='Open a blank XAUUSD chart in this tab'; _blank.onclick=()=>openQuickChart('XAUUSD'); _q.appendChild(_blank); } }catch(e){}
  try{ let _fAll=$('newTabFilterAll'), _fFav=$('newTabFilterFav'); if(_fAll && !_fAll.dataset.bound){ _fAll.dataset.bound='1'; _fAll.onclick=()=>{ window._newTabFilter='all'; refreshNewTabPage(); }; } if(_fFav && !_fFav.dataset.bound){ _fFav.dataset.bound='1'; _fFav.onclick=()=>{ window._newTabFilter='fav'; refreshNewTabPage(); }; } if(_fAll) _fAll.style.background=window._newTabFilter==='fav'?'transparent':'#1e222d'; if(_fFav) _fFav.style.background=window._newTabFilter==='fav'?'#1e222d':'transparent'; }catch(e){}
  // P7 PER-BROKER: Only this broker's Workspaces show.
  // The account shown on a card is info only (which account it was saved on). Opening it keeps the current account and translates the symbol.
  let all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]');
  if(window._newTabFilter==='fav') all=all.filter(x=>x.fav);
  all.sort((a,b)=>((b.fav?1:0)-(a.fav?1:0))||((b.time||0)-(a.time||0))); window._newTabAll=all; window._newTabSaved=all.length?all[0]:null;
  let grid=$('newTabGrid'), tpl=$('newTabSaved'), emptyEl=$('newTabEmpty');
  if(grid) grid.querySelectorAll('.newTabSavedCard').forEach(el=>el.remove());
  if(tpl) tpl.style.display='none';
  if(!all.length){ if(emptyEl){ emptyEl.style.display='block'; emptyEl.textContent='No saved workspace yet. Create one, or use Quick chart below.'; } let cnt2=$('newTabCount'); if(cnt2) cnt2.textContent='0 workspaces for '+getCurrentAccountId().toUpperCase()+' • Unlimited in ChartSee'; return; }
  if(emptyEl) emptyEl.style.display='none';
  all.forEach(lay=>{ let card=document.createElement('div'); card.className='newTabSavedCard'; card.dataset.time=String(lay.time||''); card.title='Open saved workspace in this tab — '+lay.name; card.style.cssText='border:1px solid #363c4e;border-radius:12px;height:140px;padding:18px;cursor:pointer;background:#131722;position:relative;display:flex;flex-direction:column;justify-content:space-between';
    let _dt=lay.time?new Date(lay.time).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit'}):'';
    card.innerHTML='<div style="display:flex;justify-content:space-between;align-items:flex-start"><button class="newTabFavBtn" title="Favorite — pin to top" style="background:none;border:none;color:#f5a623;font-size:18px;cursor:pointer;padding:0;line-height:1">'+(lay.fav?'★':'☆')+'</button><button class="newTabDelBtn" title="Delete this layout" style="background:none;border:none;color:#858b9b;font-size:18px;cursor:pointer;padding:0">⋮</button></div><div><div class="newTabCardName" style="color:#fff;font-size:16px;font-weight:600"></div><div style="color:#858b9b;font-size:12px;margin-top:4px"></div><div style="color:#5d6474;font-size:11px;margin-top:6px">Saved workspace — click to open in this tab</div></div>';
    card.querySelector('.newTabCardName').textContent=lay.name||'Saved Layout';
    card.querySelector('.newTabCardName').nextElementSibling.textContent=(lay.sym||'XAUUSD')+', '+(lay.tf||'M15')+(_dt?' • '+_dt:'')+(lay.fav?' • ★ Favorite':''); let _meta=card.querySelector('.newTabCardName').nextElementSibling.nextElementSibling; if(_meta){ let _sc=lay.attachedScripts?Object.keys(lay.attachedScripts).length:0; let _dr=(lay.drawings||[]).length; let _acct=lay.account_id?(' • '+(lay.account_id==='xm'?'XMGlobal':lay.account_id==='hfm'?'HFM':lay.account_id)) : ''; _meta.textContent=(_sc?_sc+' indicator'+(_sc===1?'':'s')+' • ':'')+_dr+' drawing'+(_dr===1?'':'s')+_acct; }
    card.onclick=(e)=>{ if(e.target.closest('.newTabFavBtn')||e.target.closest('.newTabDelBtn')) return; openLayoutInCurrentTab(lay); };
    card.querySelector('.newTabFavBtn').onclick=(e)=>{ e.stopPropagation(); let _all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]'); let idx=_all.findIndex(x=>String(x.time)===String(lay.time)); if(idx>=0){ _all[idx].fav=!_all[idx].fav; localStorage.setItem(getLayoutsKey(), JSON.stringify(_all)); log((_all[idx].fav?'★ Favorited: ':'☆ Unfavorited: ')+(lay.name||'')); refreshNewTabPage(); } };
    card.querySelector('.newTabDelBtn').onclick=(e)=>{ e.stopPropagation(); showLayoutCardMenu(e, lay); };
    if(grid) grid.appendChild(card); });
  let cnt=$('newTabCount'); if(cnt) cnt.textContent=all.length+' workspace'+(all.length===1?'':'s')+' • Unlimited in ChartSee';
  // Quick chart already bound at top of refreshNewTabPage, so it shows even with 0 workspaces.
  }catch(e){} }
function showLayoutCardMenu(e, lay){ let m=$('layoutCardMenu'); if(!m) return; m.innerHTML=''; let opts=[['✏️ Rename','rename'],['⧉ Duplicate','duplicate'],['★ '+(lay.fav?'Unfavorite':'Favorite'),'fav'],['🔗 Share (copy JSON)','share'],['🗑 Delete','delete']]; opts.forEach(([label, act])=>{ let b=document.createElement('button'); b.textContent=label; b.style.cssText='display:block;width:100%;text-align:left;background:transparent;border:none;color:#d1d4dc;padding:9px 10px;border-radius:8px;cursor:pointer;font-size:13px'; b.onmouseenter=()=>b.style.background='#2a2e39'; b.onmouseleave=()=>b.style.background='transparent'; b.onclick=()=>{ m.style.display='none'; handleLayoutCardAction(act, lay); }; m.appendChild(b); }); m.style.display='block'; let x=Math.min(e.clientX||200, window.innerWidth-210), y=Math.min(e.clientY||100, window.innerHeight-220); m.style.left=x+'px'; m.style.top=y+'px'; }
function handleLayoutCardAction(act, lay){ if(act==='rename'){ let nv=prompt('Rename layout', lay.name||''); if(nv && nv.trim() && nv.trim()!==lay.name){ let _all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]'); let idx=_all.findIndex(x=>String(x.time)===String(lay.time)); if(idx>=0){ _all[idx].name=nv.trim(); localStorage.setItem(getLayoutsKey(), JSON.stringify(_all)); let cur=getActiveTabState(); if(cur && String(cur.layoutTime)===String(lay.time)) cur.layoutName=nv.trim(); refreshNewTabPage(); if(typeof refreshLayoutList==='function') refreshLayoutList(); renderChartTabs(); log('Workspace renamed to: '+nv.trim()); } } }
  else if(act==='duplicate'){ let _all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]'); let copy=JSON.parse(JSON.stringify(lay)); copy.name='Copy of '+(lay.name||'Layout'); copy.time=Date.now(); copy.fav=false; _all.push(copy); localStorage.setItem(getLayoutsKey(), JSON.stringify(_all)); if(typeof refreshLayoutList==='function') refreshLayoutList(); refreshNewTabPage(); openLayoutInCurrentTab(copy); log('Workspace duplicated as: '+copy.name+' — experiment safely, original untouched'); }
  else if(act==='fav'){ let _all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]'); let idx=_all.findIndex(x=>String(x.time)===String(lay.time)); if(idx>=0){ _all[idx].fav=!_all[idx].fav; localStorage.setItem(getLayoutsKey(), JSON.stringify(_all)); log((_all[idx].fav?'★ Favorited: ':'☆ Unfavorited: ')+(lay.name||'')); refreshNewTabPage(); } }
  else if(act==='share'){ try{ navigator.clipboard.writeText(JSON.stringify(lay)).then(()=>log('Layout JSON copied — paste it to share. ChartSee stores it as a JSON copy (no cloud).')); }catch(e){ log('Share: copy this layout from localStorage chartsee_layouts'); } }
  else if(act==='delete'){ if(confirm('Delete saved layout "'+(lay.name||'')+'"?')){ let _all=JSON.parse(localStorage.getItem(getLayoutsKey())||'[]'); _all=_all.filter(x=>String(x.time)!==String(lay.time)); localStorage.setItem(getLayoutsKey(), JSON.stringify(_all)); refreshNewTabPage(); if(typeof refreshLayoutList==='function') refreshLayoutList(); log('Workspace deleted'); } } }
document.addEventListener('click', (e)=>{ let m=$('layoutCardMenu'); if(m && m.style.display==='block' && !m.contains(e.target) && !e.target.closest('.newTabDelBtn')) m.style.display='none'; });
function openNewTabPage(){ let _ex=chartTabs.find(t=>t.kind==='newtab'); if(_ex){ let cur=getActiveTabState(); if(cur && cur.kind!=='newtab') saveGlobalsToActiveTab(); activeTabId=_ex.id; renderChartTabs(); showNewTabPage(); return; } let cur=getActiveTabState(); if(cur && cur.kind!=='newtab') saveGlobalsToActiveTab(); const tab=createTabState('New tab','M15',window.chartType||'candles'); tab.kind='newtab'; tab.symbol='New tab'; chartTabs.push(tab); activeTabId=tab.id; renderChartTabs(); showNewTabPage(); }
// Landing-page helper: convert the active New Tab into a chart for one symbol.
// Keeps the tab count the same - no extra tab is created.
function openQuickChart(symbol, timeframe){
  let cur=getActiveTabState();
  if(cur && cur.kind==='newtab'){ cur.kind='chart'; cur.symbol=(symbol||'XAUUSD').toUpperCase(); cur.timeframe=timeframe||tf()||'M15'; cur.chartType=window.chartType||'candles'; cur.drawings=[]; cur.candles=[]; cur.customPlots={}; cur.attachedScripts={}; cur.view={start:0,end:0}; cur._viewKey=null; cur.layoutName=null; cur.layoutTime=null; cur.layoutSym=null; cur.layoutTf=null; cur.account_id=getCurrentAccountId(); loadGlobalsFromActiveTab(); renderChartTabs(); showChartPage(); candles=[]; draw(); loadAll(); log('Opened: '+cur.symbol+' in this tab'); return; }
  openNewChartTab(symbol, timeframe);
}
function openNewChartTab(symbol, timeframe){
  let _cur=getActiveTabState(); if(_cur && _cur.kind==='newtab'){ openQuickChart(symbol, timeframe); return; }
  saveGlobalsToActiveTab();
  const nsym=(symbol||sym()||'XAUUSD').toUpperCase();
  const ntf=timeframe||tf()||'M15';
  const tab=createTabState(nsym, ntf, window.chartType||'candles');
  chartTabs.push(tab);
  activeTabId=tab.id;
  loadGlobalsFromActiveTab();
  renderChartTabs();
  showChartPage();
  candles=[]; draw(); loadAll();
}
function switchToTab(id){
  if(id===activeTabId) return;
  let prev=getActiveTabState(); if(prev && prev.kind!=='newtab') saveGlobalsToActiveTab();
  persistTabs();
  activeTabId=id;
  let next=getActiveTabState();
  renderChartTabs();
  if(next && next.kind==='newtab'){ showNewTabPage(); return; }
  // P4: Tabs do NOT switch the backend. Account is global (bottom bar). Switching tabs keeps current account and translates symbol in loadAll.
  // loadGlobals no longer touches the dropdown, so no _keepAcc workaround is needed here.
  loadGlobalsFromActiveTab();
  showChartPage();
  candles=[]; draw(); loadAll(); /* P4: always reload fresh */
}
function closeChartTab(id){
  if(chartTabs.length<=1){ log('Cannot close last tab'); return; }
  const idx=chartTabs.findIndex(tab=>tab.id===id);
  if(idx<0) return;
  const wasActive=(id===activeTabId);
  try{ let closed=chartTabs[idx]; if(closed && closed.kind!=='newtab') localStorage.setItem('chartsee_last_closed_tab', JSON.stringify({id:closed.id, symbol:closed.symbol, timeframe:closed.timeframe, chartType:closed.chartType})); }catch(e){}
  chartTabs.splice(idx,1);
  if(wasActive){
    activeTabId=chartTabs[Math.max(0, idx-1)].id;
    let nxt=getActiveTabState();
    renderChartTabs();
    if(nxt && nxt.kind==='newtab'){ showNewTabPage(); }
    else { loadGlobalsFromActiveTab(); showChartPage(); candles=[]; draw(); loadAll(); } /* P4: always reload fresh, account stays global */
  } else {
    renderChartTabs();
  }
  persistTabs();
}
function initChartTabs(){
  migrateLegacyStorage();
  try{ let _la=localStorage.getItem('chartsee_last_account'); if(_la && $('account') && $('account').querySelector('option[value="'+_la+'"]')) $('account').value=_la; }catch(e){} try{ window._chartseePrevAccount=getCurrentAccountId(); }catch(e){}
  let restored=null;
  try{ restored=JSON.parse(localStorage.getItem(getTabsKey())||'null'); }catch(e){ restored=null; }
  let _appSet={}; try{_appSet=JSON.parse(localStorage.getItem('chartsee_app_settings')||'{}');}catch(e){} if(_appSet.setAutoRestore===false) restored=null;
    if(restored && Array.isArray(restored.tabs) && restored.tabs.length){
    chartTabs=restored.tabs.map(s=>{
      const tab=createTabState(s.symbol||'XAUUSD', s.timeframe||'M15', s.chartType||'candles');
      tab.id=s.id||tab.id;
      tab.view=s.view||{start:0,end:0};
      tab._viewKey=s._viewKey||null;
      tab.drawings=s.drawings||[];
      tab.chartBg=s.chartBg||tab.chartBg; tab.chartUp=s.chartUp||tab.chartUp; tab.chartDown=s.chartDown||tab.chartDown;
      tab.showGrid=s.showGrid!==false; tab.chartScale=s.chartScale||tab.chartScale;
      tab.showFVG=s.showFVG!==false; tab.showOB=s.showOB!==false; tab.showBOS=s.showBOS!==false; tab.showPD=s.showPD!==false; tab.showEMA=s.showEMA!==false;
      tab.hideDrawings=s.hideDrawings||false; tab.hideIndicators=s.hideIndicators||false; tab.replayMode=s.replayMode||false; tab.replayIdx=s.replayIdx||0; tab.replayPhase=s.replayPhase??3; tab.activeTool=s.activeTool||'cross'; tab.magnetMode=s.magnetMode||'off';
      tab.account_id=s.account_id||tab.account_id; /* INFO ONLY - never applied to dropdown */
      tab.layoutName=s.layoutName||null; tab.layoutTime=s.layoutTime||null; tab.layoutSym=s.layoutSym||(s.layoutTime?(s.symbol||'XAUUSD'):null); tab.layoutTf=s.layoutTf||(s.layoutTime?(s.timeframe||'M15'):null); tab.cs=s.cs?JSON.parse(JSON.stringify(s.cs)):tab.cs||null;
      tab.candles=[]; tab.customPlots=s.customPlots||{}; tab.attachedScripts=s.attachedScripts||{};
      return tab;
    });
    activeTabId=restored.activeTabId;
    if(!chartTabs.find(tab=>tab.id===activeTabId)) activeTabId=chartTabs[0].id;
  } else {
    const tab=createTabState(sym()||'XAUUSD', tf()||'M15', window.chartType||'candles');
    chartTabs=[tab];
    activeTabId=tab.id;
  }
  loadGlobalsFromActiveTab();
  renderChartTabs();
}

// V1 Workspaces: Save current chart as a Workspace - 5 groups: Chart, Indicators+params, Drawings, Full Chart Style, Account.
// If the current tab is already linked to a Workspace with the same name, update it in place. Otherwise create a new one.
function saveCurrentWorkspace(name, fav){
  try{
    saveGlobalsToActiveTab(); // P7: saveGlobals now UNLINKS if symbol changed, so this Save will create NEW, not overwrite old.
    let cur=getActiveTabState(); if(!cur || cur.kind==='newtab'){ log('Open a chart first, then Save Workspace.'); return null; }
    let _name=(name||'').trim()||((cur.symbol||'XAUUSD')+' '+(cur.timeframe||'M15'));
    let _all=getLayoutsFor(); // P7 PER-BROKER
    let _idx=-1;
    // P7: Only update if tab is STILL linked (same symbol/timeframe). NEVER overwrite by name. Name is not identity.
    if(cur.layoutTime) _idx=_all.findIndex(x=>String(x.time)===String(cur.layoutTime));
    let _lay={ name:_name, sym:cur.symbol||'XAUUSD', tf:cur.timeframe||'M15', chartType:cur.chartType||'candles', drawings:JSON.parse(JSON.stringify(cur.drawings||[])), attachedScripts:JSON.parse(JSON.stringify(cur.attachedScripts||{})), customPlots:JSON.parse(JSON.stringify(cur.customPlots||{})), chartBg:cur.chartBg, chartUp:cur.chartUp, chartDown:cur.chartDown, showGrid:cur.showGrid, chartScale:cur.chartScale, showFVG:cur.showFVG, showOB:cur.showOB, showBOS:cur.showBOS, showPD:cur.showPD, showEMA:cur.showEMA, cs:cur.cs?JSON.parse(JSON.stringify(cur.cs)):((typeof CS!=='undefined')?JSON.parse(JSON.stringify(CS)):null), view:cur.view?JSON.parse(JSON.stringify(cur.view)):{start:0,end:0}, account_id:cur.account_id||((typeof acc==='function')?acc():'xm'), time:Date.now(), fav:!!fav };
    if(_idx>=0){ _lay.time=_all[_idx].time; _lay.fav=(fav!==undefined)?!!fav:!!_all[_idx].fav; _all[_idx]=_lay; log('Workspace UPDATED: '+_name+' ('+_lay.sym+' '+_lay.tf+') - same Workspace, old symbol kept as same chart'); }
    else { _all.push(_lay); log('Workspace saved as NEW: '+_name+' ('+_lay.sym+' '+_lay.tf+') for '+getCurrentAccountId().toUpperCase()+' - previous Workspace untouched'); }
    setLayoutsFor(getCurrentAccountId(), _all);
    cur.layoutName=_lay.name; cur.layoutTime=_lay.time; cur.layoutSym=_lay.sym; cur.layoutTf=_lay.tf;
    if(typeof refreshLayoutList==='function') refreshLayoutList();
    refreshNewTabPage(); renderChartTabs();
    return _lay;
  }catch(e){ log('Save Workspace failed: '+e.message); return null; }
}
// New chart tab button handler
// PERMANENT FIX 2026-12-09: '+' opens the New Tab landing page, NOT a chart.
// Old code called openNewChartTab() here, so the landing page (openNewTabPage) was dead code
// and every + jumped straight to a chart. Explicit symbol opens (watchlist Shift-click,
// symbol dialog Shift-click, quick-start buttons) still call openNewChartTab(symbol) directly.
if($('newChartTab')) $('newChartTab').onclick=()=>openNewTabPage();
