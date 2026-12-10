// ChartSee v42 - 08-init.js (file 8 of 8). Layout list + startup: initChartTabs, first loadAll, watchlist timer, liveConnect. Loads LAST.
function refreshLayoutList(){ /* layout menu removed — layouts live on the New Tab page */ }
refreshLayoutList();

// v19 top bar helpers
try{ $('profileBtn').onclick=()=>{ $('appMenu').classList.toggle('open'); }; }catch(e){}
try{ let _ch=$('acctChips'); if(_ch) _ch.onclick=()=>{ $('appMenu').classList.add('open'); }; }catch(e){}
try{ let _cm=$('appMenuConnect'); if(_cm) _cm.onclick=()=>{ $('appMenu').classList.remove('open'); let _c=$('connect'); if(_c) _c.click(); }; }catch(e){}
try{ let _k=$('appMenuKill'); if(_k) _k.onclick=()=>{ $('appMenu').classList.remove('open'); let _kk=$('killInSettings'); if(_kk) _kk.click(); }; }catch(e){} try{ let _a=$('appMenuAccounts'); if(_a) _a.onclick=()=>{ $('appMenu').classList.remove('open'); openAccountsDialog(); }; }catch(e){}


try{ $('killInSettings').onclick=async()=>{ if(!confirm('Kill switch? This will stop trading / close positions via backend safety endpoint. Are you sure?')) return; try{ const r=await (await fetch(API+'/safety/kill-switch?account_id='+acc(),{method:'POST'})).json(); log('Kill (from Settings): '+JSON.stringify(r)); }catch(e){ log('Kill failed: '+e.message); } }; }catch(e){}
try{ $('connect').onclick=async()=>{ const r=await (await fetch(API+'/connect?account_id='+acc(),{method:'POST'})).json(); log('Connect: '+JSON.stringify(r)); loadAll(); }; }catch(e){}

$('quickSearchBtn').onclick=()=>{ $('quickDialog').classList.add('open'); $('quickInput').focus(); };
$('quickInput').oninput=()=>{ let q=($('quickInput').value||'').toLowerCase(); let results=[]; Object.entries(TOOL_GROUPS).forEach(([g,items])=>items.forEach(x=>{ if(!q||x.name.toLowerCase().includes(q)||x.desc.toLowerCase().includes(q)) results.push({kind:'Tool', grp:g, ...x}); })); ['EMA','SMA','RSI','MACD','Bollinger','ATR','Stochastic','VWAP'].forEach(n=>{ if(!q||n.toLowerCase().includes(q)) results.push({kind:'Indicator', name:n, desc:'Built-in indicator'}); }); $('quickResults').innerHTML=results.slice(0,20).map(r=>'<div style="padding:8px;border-bottom:1px solid #2a2e39;cursor:pointer" data-id="'+r.id+'" data-kind="'+r.kind+'"><b>'+r.name+'</b> <span style="color:#787b86">'+r.kind+' • '+(r.grp||'')+' — '+r.desc+'</span></div>').join('')||'<div style="color:#787b86">No matches.</div>'; $('quickResults').querySelectorAll('div').forEach(d=>d.onclick=()=>{ if(d.dataset.kind==='Tool'&&d.dataset.id) setActiveTool(d.dataset.id, d.querySelector('b').textContent); $('quickDialog').classList.remove('open'); }); };

$('fullscreenBtn').onclick=()=>{ document.getElementById('chartWrap').requestFullscreen?.(); };
$('snapshotBtn').onclick=async()=>{ let c=$('chart'); try{ let _as={}; try{_as=JSON.parse(localStorage.getItem('chartsee_app_settings')||'{}');}catch(e){} let url=c.toDataURL('image/png'); if(_as.setAlwaysAsk && window.showSaveFilePicker){ try{ let h=await window.showSaveFilePicker({suggestedName:'chartsee-'+Date.now()+'.png', types:[{description:'PNG', accept:{'image/png':['.png']}}]}); let w=await h.createWritable(); let blob=await (await fetch(url)).blob(); await w.write(blob); await w.close(); log('Snapshot saved via Save dialog'); return; }catch(e){ if(e.name==='AbortError'){ log('Snapshot save cancelled'); return; } } } let a=document.createElement('a'); a.href=url; a.download='chartsee-'+Date.now()+'.png'; a.click(); log('Snapshot saved to Downloads'); }catch(e){ log('Snapshot failed: '+e.message); } };
$('drawTplDoSave').onclick=()=>{ let d=drawings[selectedDrawing]; if(!d){ alert('Select a drawing first (↖ Select, then click it).'); return; } let name=$('drawTplName').value.trim()||'Drawing Template'; let all=JSON.parse(localStorage.getItem('chartsee_draw_tpls')||'[]'); all.push({name, color:d.color, width:d.width, style:d.style, extend:d.extend}); localStorage.setItem('chartsee_draw_tpls', JSON.stringify(all)); $('drawTemplateDialog').classList.remove('open'); log('Drawing template saved: '+name); };

// Startup initialization (MUST be at end, after all functions defined)
/* v11: menu + Settings */
  function getAppSettings(){ try{ return JSON.parse(localStorage.getItem('chartsee_app_settings')||'{}'); }catch(e){ return {}; } }
  function saveAppSettings(s){ localStorage.setItem('chartsee_app_settings', JSON.stringify(s)); }
  function applyTheme(th){ th=th||getAppSettings().theme||'dark'; let eff=th; if(th==='system'){ try{ eff=window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'; }catch(e){ eff='dark'; } } document.documentElement.setAttribute('data-theme', eff); document.querySelectorAll('.themeBtn').forEach(b=>b.classList.toggle('active', b.dataset.theme===th)); document.querySelectorAll('.themeThumb').forEach(b=>b.classList.toggle('active', b.dataset.theme===th)); } try{ window.matchMedia('(prefers-color-scheme: light)').addEventListener('change',()=>{ if((getAppSettings().theme||'dark')==='system') applyTheme('system'); }); }catch(e){}
  function applyAppZoom(z){ z=Math.max(50, Math.min(200, z||100)); saveAppSettings(Object.assign({}, getAppSettings(), {zoom:z})); document.getElementById('app').style.zoom=String(z/100); let l=$('appZoomLabel'); if(l) l.textContent=z+'%'; }
  try{ let _s=getAppSettings(); if(_s.theme) applyTheme(_s.theme); if(_s.zoom) applyAppZoom(_s.zoom); }catch(e){}
  function toggleAppMenu(e){ if(e) e.stopPropagation(); $('appMenu').classList.toggle('open'); }
  if($('appMenuBtn')) $('appMenuBtn').onclick=toggleAppMenu;
  if($('appMenuBtnTab')) $('appMenuBtnTab').onclick=toggleAppMenu;
  if($('winMin')) $('winMin').onclick=()=>log('Minimize is a desktop window control - not available in the browser tab. Use the browser minimize.');
  if($('winMax')) $('winMax').onclick=()=>{ if(document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen(); };
  if($('winClose')) $('winClose').onclick=()=>{ try{ window.close(); }catch(e){} log('Close this browser tab to exit ChartSee (Ctrl+W)'); };
  if($('winLayoutBtn')) $('winLayoutBtn').onclick=()=>{ $('layoutDialog').classList.add('open'); };
  document.addEventListener('click',e=>{ if(!$('appMenu').contains(e.target) && e.target.id!=='appMenuBtn' && e.target.id!=='appMenuBtnTab') $('appMenu').classList.remove('open'); });
  function openAppSettings(panel){ $('appMenu').classList.remove('open'); $('appSettingsDialog').classList.add('open'); if(panel) switchAppSetPanel(panel); }
  function switchAppSetPanel(name){ document.querySelectorAll('.appSetNav button').forEach(b=>b.classList.toggle('active', b.dataset.panel===name)); document.querySelectorAll('.appSetPanel').forEach(p=>p.style.display=(p.id==='appSet-'+name?'block':'none')); if(name==='video'){ try{ listMedia(); }catch(e){} } }
  document.querySelectorAll('.appSetNav button').forEach(b=>b.onclick=()=>switchAppSetPanel(b.dataset.panel));
  $('appSetClose').onclick=()=>$('appSettingsDialog').classList.remove('open');
  $('appMenuSettings').onclick=()=>openAppSettings('general');
  $('chartSettingsBtn').onclick=()=>csOpen();
  $('setOpenChartColors').onclick=()=>{ $('appSettingsDialog').classList.remove('open'); csOpen(); };
  
  
  $('appMenuReopen').onclick=()=>{ try{ let last=JSON.parse(localStorage.getItem('chartsee_last_closed_tab')||'null'); if(last){ chartTabs.push(last); activeTabId=last.id; loadGlobalsFromActiveTab(); renderChartTabs(); candles=[]; draw(); loadAll(); log('Reopened tab '+last.symbol); } else log('No closed tab to reopen'); }catch(e){ log('Reopen failed: '+e.message); } $('appMenu').classList.remove('open'); };   $('appZoomOut').onclick=()=>applyAppZoom((getAppSettings().zoom||100)-10);   $('appZoomIn').onclick=()=>applyAppZoom((getAppSettings().zoom||100)+10);   $('appMenuExit').onclick=()=>{ try{ window.close(); }catch(e){} log('Close this browser tab to exit ChartSee (Ctrl+W)'); };
  
  
  
  document.querySelectorAll('.themeBtn').forEach(b=>b.onclick=()=>{ saveAppSettings(Object.assign({}, getAppSettings(), {theme:b.dataset.theme})); applyTheme(b.dataset.theme); });
  document.querySelectorAll('.themeThumb').forEach(b=>b.onclick=()=>{ saveAppSettings(Object.assign({}, getAppSettings(), {theme:b.dataset.theme})); applyTheme(b.dataset.theme); });
  
  ['setAutoFill','setSyncCrosshair','setAlwaysAsk','setAutoRestore','setTabLogo','setTabTicker','setTabChangeIcon','setTabLastPrice','setTabChangePct','setTabLayout','setSysNotif','setDisableHW','setUseProxy'].forEach(id=>{ let el=$(id); if(el) el.onchange=()=>{ let s=getAppSettings(); s[id]=el.checked; saveAppSettings(s); if(id.indexOf('setTab')===0) renderChartTabs(); }; });
  $('setAlertVol').oninput=()=>{ let v=$('setAlertVol').value; $('setAlertVolLabel').textContent=v+'%'; saveAppSettings(Object.assign({}, getAppSettings(), {alertVol:Number(v)})); };
  $('setAlertTest').onclick=()=>{ try{ let ctx=new (window.AudioContext||window.webkitAudioContext)(); let o=ctx.createOscillator(), g=ctx.createGain(); o.frequency.value=880; g.gain.value=((getAppSettings().alertVol!=null?getAppSettings().alertVol:80)/100)*0.2; o.connect(g); g.connect(ctx.destination); o.start(); setTimeout(()=>{o.stop(); ctx.close();}, 250); }catch(e){} };
  $('setTabReset').onclick=()=>{ saveAppSettings(Object.assign({}, getAppSettings(), {tabLogo:true, tabTicker:true, tabChangeIcon:true, tabLastPrice:true, tabChangePct:true, tabLayout:true})); ['setTabLogo','setTabTicker','setTabChangeIcon','setTabLastPrice','setTabChangePct','setTabLayout'].forEach(id=>{ let el=$(id); if(el) el.checked=true; }); renderChartTabs(); };
  
  function refreshProxyInputs(){ let on=$('setUseProxy')?$('setUseProxy').checked:false; ['setProxyProto','setProxyHost','setProxyPort','setProxyUser','setProxyPass'].forEach(id=>{ let el=$(id); if(el) el.disabled=!on; }); }
  if($('setUseProxy')) $('setUseProxy').onchange=()=>{ let s=getAppSettings(); s.setUseProxy=$('setUseProxy').checked; saveAppSettings(s); refreshProxyInputs(); log('Proxy '+(s.setUseProxy?'ON — '+($('setProxyHost').value||'')+':'+($('setProxyPort').value||'')+' (browser handles proxy in web view)':'OFF')); };
  refreshProxyInputs();
  // Restore all Settings checkboxes / inputs from saved settings on load
  try{ let _s=getAppSettings(); ['setAutoFill','setSyncCrosshair','setAlwaysAsk','setAutoRestore','setTabLogo','setTabTicker','setTabChangeIcon','setTabLastPrice','setTabChangePct','setTabLayout','setSysNotif','setDisableHW','setUseProxy'].forEach(id=>{ let el=$(id); if(el && _s[id]!=null) el.checked=!!_s[id]; }); ['setProxyProto','setProxyHost','setProxyPort','setProxyUser','setProxyPass'].forEach(id=>{ let el=$(id); if(el && _s[id]!=null) el.value=_s[id]; }); if(_s.alertVol!=null){ let v=$('setAlertVol'); if(v){ v.value=_s.alertVol; let lab=$('setAlertVolLabel'); if(lab) lab.textContent=_s.alertVol+'%'; } } refreshProxyInputs(); }catch(e){}
  // Sync crosshair across windows - BroadcastChannel
  try{ window._csChannel=new BroadcastChannel('chartsee-crosshair'); window._csChannel.onmessage=(ev)=>{ if(getAppSettings().setSyncCrosshair) log('Crosshair synced from other window: '+JSON.stringify(ev.data).slice(0,120)); }; }catch(e){}
  // Snapshot: Always Ask uses Save File Picker when available
  let _origSnap=$('snapshotBtn').onclick; // placeholder - snapshot handler is defined earlier, we wrap download below via patch in draw()
$('setDlChange').onclick=()=>log('Downloads folder is set by your browser - change it in browser Settings > Downloads');
  $('setClearCache').onclick=()=>{ let _keep={}; try{ for(let i=0;i<localStorage.length;i++){ let k=localStorage.key(i); if(k && (k.startsWith('chartsee_tabs') || k.startsWith('chartsee_layouts') || k==='chartsee_last_account')) _keep[k]=localStorage.getItem(k); } }catch(e){} localStorage.clear(); try{ Object.entries(_keep).forEach(([k,v])=>localStorage.setItem(k,v)); }catch(e){} log('Cache cleared - per-broker tabs + Workspaces kept. Reloading...'); setTimeout(()=>location.reload(), 600); };
  $('setFactoryReset').onclick=()=>{ if(!confirm('Factory reset? This clears tabs, templates, drawings and settings.')) return; localStorage.clear(); location.reload(); };
  ['setProxyProto','setProxyHost','setProxyPort','setProxyUser','setProxyPass'].forEach(id=>{ let el=$(id); if(el) el.onchange=()=>{ let s=getAppSettings(); s[id]=el.value; saveAppSettings(s); }; });
  async function listMedia(){
    try{
      let devs=await navigator.mediaDevices.enumerateDevices();
      let cams=devs.filter(d=>d.kind==='videoinput'), mics=devs.filter(d=>d.kind==='audioinput');
      let cs=$('setCamera'), ms=$('setMic'), st=$('setMediaStatus');
      let hasLabels = (cams.concat(mics)).some(d=>d.label);
      if(!cams.length && !mics.length){
        if(cs) cs.innerHTML='<option value="">No camera found</option>';
        if(ms) ms.innerHTML='<option value="">No mic found</option>';
        if(st) st.textContent='No camera / mic found. If you have one plugged in, click Request access and Allow in the browser.';
        return {cams:[], mics:[], hasLabels:false};
      }
      if(cs) cs.innerHTML=cams.map((d,i)=>'<option value="'+d.deviceId+'">'+(d.label||('Camera '+(i+1)+' (allow to see name)'))+'</option>').join('')||'<option value="">No camera</option>';
      if(ms) ms.innerHTML=mics.map((d,i)=>'<option value="'+d.deviceId+'">'+(d.label||('Mic '+(i+1)+' (allow to see name)'))+'</option>').join('')||'<option value="">No mic</option>';
      if(st) st.textContent = hasLabels ? ('Detected: '+(cams.length?cams[0].label+' ('+cams.length+' camera(s)) ':'No camera ')+'• '+(mics.length?mics[0].label+' ('+mics.length+' mic(s))':'No mic')) : 'Devices found but names hidden — click Request access and Allow, then names appear.';
      return {cams, mics, hasLabels};
    }catch(e){ let st=$('setMediaStatus'); if(st) st.textContent='Camera / mic check failed: '+e.message; return {cams:[], mics:[], hasLabels:false}; }
  }
  listMedia();
  if(navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', listMedia);
  let _camStream=null, _micStream=null, _micCtx=null, _micAnalyser=null, _micRAF=null;
  function stopMicTest(){ if(_micRAF) cancelAnimationFrame(_micRAF); _micRAF=null; if(_micStream) _micStream.getTracks().forEach(tr=>tr.stop()); _micStream=null; if(_micCtx) try{_micCtx.close();}catch(e){} _micCtx=null; document.querySelectorAll('.levelDots span').forEach(s=>s.classList.remove('lit')); }
  $('setMediaRequest').onclick=async()=>{
    let st=$('setMediaStatus'); if(st) st.textContent='Requesting camera + mic permission… Allow in the browser popup.';
    try{ let s=await navigator.mediaDevices.getUserMedia({video:true, audio:true}); s.getTracks().forEach(tr=>tr.stop()); let r=await listMedia(); if(st) st.textContent='Access granted. '+ (r.hasLabels?'Real device names loaded above.':'Devices listed — names still hidden, reload and Allow again.'); log('Camera/mic access granted'); }catch(e){ if(st) st.textContent='Access denied / blocked: '+e.message+' — click the camera icon in the address bar → Allow, then click Request access again.'; log('Camera/mic blocked: '+e.message); }
  };
  let _camStream2=null;
  $('setCamStart').onclick=async()=>{ try{ let devId=$('setCamera')?$('setCamera').value:''; let cons=devId?{video:{deviceId:{exact:devId}}}:{video:true}; _camStream2=await navigator.mediaDevices.getUserMedia(cons); let v=document.createElement('video'); v.autoplay=true; v.muted=true; v.playsInline=true; v.srcObject=_camStream2; v.style.cssText='width:100%;height:100%;object-fit:cover'; let pv=$('setCamPreview'); pv.innerHTML=''; pv.appendChild(v); let st=$('setMediaStatus'); if(st) st.textContent='Camera live — '+($('setCamera')?$('setCamera').selectedOptions[0].textContent:''); }catch(e){ log('Camera blocked: '+e.message); let st=$('setMediaStatus'); if(st) st.textContent='Camera failed: '+e.message; } };
  $('setCamStop').onclick=()=>{ if(_camStream2) _camStream2.getTracks().forEach(tr=>tr.stop()); _camStream2=null; let pv=$('setCamPreview'); if(pv) pv.textContent='Camera preview — click Start to test'; };
  $('setMicTest').onclick=async()=>{ try{ stopMicTest(); let devId=$('setMic')?$('setMic').value:''; let cons=devId?{audio:{deviceId:{exact:devId}}}:{audio:true}; _micStream=await navigator.mediaDevices.getUserMedia(cons); _micCtx=new (window.AudioContext||window.webkitAudioContext)(); let src=_micCtx.createMediaStreamSource(_micStream); _micAnalyser=_micCtx.createAnalyser(); _micAnalyser.fftSize=512; src.connect(_micAnalyser); let data=new Uint8Array(_micAnalyser.fftSize); let dots=document.querySelectorAll('.levelDots span'); function tick(){ if(!_micAnalyser) return; _micAnalyser.getByteTimeDomainData(data); let sum=0; for(let i=0;i<data.length;i++){ let v=(data[i]-128)/128; sum+=v*v; } let rms=Math.sqrt(sum/data.length); let lit=Math.min(12, Math.round(rms*40)); dots.forEach((d,i)=>d.classList.toggle('lit', i<lit)); _micRAF=requestAnimationFrame(tick); } tick(); let st=$('setMediaStatus'); if(st) st.textContent='Mic test live — speak, the dots should move. If they stay dark, speak louder or pick another mic.'; }catch(e){ log('Mic blocked: '+e.message); } };
  $('setMicStop').onclick=()=>{ stopMicTest(); let st=$('setMediaStatus'); if(st) st.textContent='Mic test stopped.'; };
  document.addEventListener('keydown',e=>{ if((e.ctrlKey||e.metaKey) && e.key===','){ e.preventDefault(); openAppSettings('general'); } if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='t' && !e.shiftKey){ e.preventDefault(); openNewTabPage(); } /* FIX: Ctrl+T = landing page, not instant chart */ if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='n'){ e.preventDefault(); window.open(location.href,'_blank'); } });
  let _origClose=closeChartTab; closeChartTab=function(id){ try{ let tab=chartTabs.find(x=>x.id===id); if(tab) localStorage.setItem('chartsee_last_closed_tab', JSON.stringify({id:Date.now()+Math.random(), symbol:tab.symbol, timeframe:tab.timeframe, chartType:tab.chartType})); }catch(e){} return _origClose(id); };
  try{ let _s=getAppSettings(); if(_s.setAutoFill!==false){ let _la=localStorage.getItem('chartsee_last_account'); if(_la && $('account') && $('account').querySelector('option[value="'+_la+'"]')) $('account').value=_la; } }catch(e){} // v14: New Tab page wiring - only New Layout + Saved Layout
  if($('newTabCreate')) $('newTabCreate').onclick=()=>{ let dlg=$('createLayoutDialog'); if(dlg){ let inp=$('newLayoutName'); if(inp) inp.value=''; let btn=$('createLayoutDo'); if(btn){ btn.disabled=true; btn.style.opacity='.45'; btn.style.cursor='not-allowed'; } dlg.classList.add('open'); if(inp) inp.focus(); } };
  if($('newLayoutName')) $('newLayoutName').oninput=()=>{ let v=($('newLayoutName').value||'').trim(); let btn=$('createLayoutDo'); if(btn){ btn.disabled=!v; btn.style.opacity=v?'1':'.45'; btn.style.cursor=v?'pointer':'not-allowed'; } };
  if($('newLayoutName')) $('newLayoutName').onkeydown=(e)=>{ if(e.key==='Enter' && ($('newLayoutName').value||'').trim()) $('createLayoutDo').click(); };
  if($('createLayoutCancel')) $('createLayoutCancel').onclick=()=>$('createLayoutDialog').classList.remove('open');
  if($('createLayoutDo')) $('createLayoutDo').onclick=()=>{ let name=($('newLayoutName').value||'').trim(); if(!name) return; $('createLayoutDialog').classList.remove('open');
    let lay={name, sym:'XAUUSD', tf:'M15', chartType:'candles', drawings:[], attachedScripts:{}, customPlots:{}, chartBg:window.chartBg, chartUp:window.chartUp, chartDown:window.chartDown, showGrid:window.showGrid, chartScale:window.chartScale, showFVG:true, showOB:true, showBOS:true, showPD:true, showEMA:true, cs:(typeof CS!=='undefined'?JSON.parse(JSON.stringify(CS)):null), view:{start:0,end:0}, account_id:(typeof acc==='function'?acc():'xm'), time:Date.now(), fav:false}; // P6 PER-BROKER: save to this broker's Workspace list, not global - old code saved to global, then New Tab page (per-broker) did not show it. let _lk=(typeof getLayoutsKey==='function'?getLayoutsKey():'chartsee_layouts'); let all=JSON.parse(localStorage.getItem(_lk)||'[]'); all.push(lay); localStorage.setItem(_lk, JSON.stringify(all)); localStorage.setItem('chartsee_layout_autosave', JSON.stringify(lay)); if(typeof refreshLayoutList==='function') refreshLayoutList();
    let cur=getActiveTabState(); if(cur && cur.kind==='newtab'){ cur.kind='chart'; cur.symbol='XAUUSD'; cur.timeframe='M15'; cur.chartType='candles'; cur.drawings=[]; cur.candles=[]; cur.view={start:0,end:0}; cur._viewKey=null; cur.layoutName=name; cur.layoutTime=lay.time; loadGlobalsFromActiveTab(); renderChartTabs(); showChartPage(); candles=[]; draw(); loadAll(); }
    else { if(cur) saveGlobalsToActiveTab(); let tab=createTabState('XAUUSD','M15','candles'); tab.layoutName=name; tab.layoutTime=lay.time; chartTabs.push(tab); activeTabId=tab.id; loadGlobalsFromActiveTab(); renderChartTabs(); showChartPage(); candles=[]; draw(); loadAll(); }
    refreshNewTabPage(); log('Workspace created: '+name+' — opened in this tab as blank XAUUSD. It is saved, you can now set it up.'); };

  // v17: saved cards are dynamic (.newTabSavedCard) — old single-card handler removed, template #newTabSaved is hidden
  // v17: delete is on each dynamic card
  // v17: fav is on each dynamic card
  if($('newTabSearch')) $('newTabSearch').oninput=()=>{ let q=($('newTabSearch').value||'').toLowerCase(); document.querySelectorAll('.newTabSavedCard').forEach(card=>{ let nm=(card.querySelector('.newTabCardName')?.textContent||'').toLowerCase(); card.style.display=(q && nm.indexOf(q)===-1)?'none':''; }); };
  if($('newTabSort')) $('newTabSort').onclick=()=>log('Sort: most recent saved layout first (only New + Saved shown for now)');
  initChartTabs(); draw(); loadAll(); loadWatchlist(); setInterval(loadWatchlist,15000); liveConnect(); (async()=>{ try{ await populateAccountsDropdown(); }catch(e){} })(); // FIX 2026-12-10: Chart must NOT wait for /accounts (MT5) - draw empty grid + loadAll immediately, accounts load in background // v35: live WS stream
  // v25: version stamp - proves WHICH index.html the app actually loaded. If this line is missing from your log, you are running an older copy.
  window.CHARTSEE_FRONTEND_VERSION='v42-ACCOUNTS-2026-12-09b';
  setTimeout(()=>{ try{ log('ChartSee frontend v42-split-clock loaded - Chart Settings: Symbol/Status/Scales/Canvas/Trading/Alerts/Events + chart templates'); }catch(e){} }, 400);


   

// Watchlist panel on the right - toggleable, state persists
try{
  let _applyWl=()=>{ let _ws=$('workspace'); if(_ws) _ws.classList.toggle('wl-hidden', localStorage.getItem('chartsee_wl_hidden')==='1'); };
  _applyWl();
  let _wlc=$('wlCollapse'); if(_wlc) _wlc.onclick=()=>{ try{ localStorage.setItem('chartsee_wl_hidden','1'); }catch(e){} _applyWl(); };
  let _wle=$('wlExpand'); if(_wle) _wle.onclick=()=>{ try{ localStorage.setItem('chartsee_wl_hidden','0'); }catch(e){} _applyWl(); };
}catch(e){}

/* BACKUP-FIX1 2026-12-10: Ctrl+K backup in 08-Init (last file, always runs). */
document.addEventListener('keydown',e=>{ try{ if((e.ctrlKey||e.metaKey) && e.key && e.key.toLowerCase()==='k'){ e.preventDefault(); let _d=document.getElementById('symDialog'); if(_d && _d.classList.contains('open')){ if(typeof closeSymDialog==='function') closeSymDialog(); } else if(typeof openSymDialog==='function'){ let _v=document.getElementById('symbol'); openSymDialog(_v?_v.value:''); } } }catch(err){} });

/* FIX-Close-Display 2026-12-10 (locked at 8d526c4): panel visible even when open=false, so set style.display directly. */
document.addEventListener('keydown',function(e){ if(e.key==='Escape'){ var pp=document.getElementById('seescriptPanel'); var rl=document.getElementById('seescriptRail'); if(pp){ pp.classList.remove('open'); pp.style.display='none'; } if(rl){ rl.classList.add('show'); rl.style.display='flex'; } } });
/* FIX-Toggle-Delegation 2026-12-10 (locked at 8d526c4): Toggle button recreated after Init, so direct handler lost. Use document delegation. */
/* FIX3 2026-12-10: Hide = rail, Close = fully close, Toggle = open/rail, Rail = reopen. */
document.addEventListener('mousedown',function(e){
  var tg=e.target&&e.target.closest?e.target.closest('#seescriptToggle'):null;
  var rlBtn=e.target&&e.target.closest?e.target.closest('#seescriptRail'):null;
  var cl=e.target&&e.target.closest?e.target.closest('#seescriptClose'):null;
  var hd=e.target&&e.target.closest?e.target.closest('#seescriptHide'):null;
  var pp=document.getElementById('seescriptPanel');
  var rl=document.getElementById('seescriptRail');
  function showRail(){ if(rl){ rl.classList.add('show'); rl.style.display='flex'; } }
  function hideRail(){ if(rl){ rl.classList.remove('show'); rl.style.display='none'; } }
  function openPanel(){ if(pp){ pp.classList.add('open'); pp.style.display='flex'; } hideRail(); }
  function hideToRail(){ if(pp){ pp.classList.remove('open'); pp.style.display='none'; } showRail(); }
  function closePanel(){ if(pp){ pp.classList.remove('open'); pp.style.display='none'; } hideRail(); }
  if(rlBtn){ openPanel(); e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return; }
  if(tg){ if(!pp) return; var isOpen=pp.classList.contains('open')&&pp.style.display!=='none'; if(isOpen){ hideToRail(); } else { openPanel(); } e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return; }
  if(hd){ hideToRail(); e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return; }
  if(cl){ closePanel(); e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return; }
},true);
