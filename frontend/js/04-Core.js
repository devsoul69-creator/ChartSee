// ChartSee v42 - 04-core.js (file 4 of 8). Core app, chart settings (CS), tfSeconds + candleClock (the ONE clock), geometry, draw(), left indicators.
// ===== Core App Functions =====
let mouse={x:-1,y:-1}; // v13: init before first draw() - was ReferenceError on load
  let activeTool='cross', magnetMode='off', selectedDrawing=-1, dragMode=null, dragOffset=null;
let pendingPoints=[], brushPoints=[];
let previewPt=null; // v23: live rubber-band cursor position while dragging a 2-point tool
let awaitingP2=false; // v28: click-click drawing - 1st click set P1, waiting for 2nd click
let drawStart=null; // v34: P1 of a 2-point drawing - was never declared, so draw() threw ReferenceError when a tool was restored without setActiveTool ever running
// PERMANENT FIX 2026-12-09: log() must NEVER throw and NEVER wipe #logPanel.
// Old code did $('logHint').textContent with no null check - #logHint does not exist
// in Index.html, so EVERY log() call threw TypeError, which broke loadAll / loadWatchlist /
// every catch block that logs. Old code also did logPanel.textContent=... which deleted
// #logPanelHead + #logBody + Clear/Close buttons. Now: write to #logBody only, null-safe.
function log(m){ try{ let body=$('logBody'); let line=new Date().toLocaleTimeString()+' '+String(m); if(body){ body.textContent=line+'\n'+body.textContent; } let hint=$('logHint'); if(hint){ hint.textContent=String(m).slice(0,90); if(window.csAutoHideToasts!==false){ try{ clearTimeout(window._logHintT); window._logHintT=setTimeout(()=>{ try{ let h2=$('logHint'); if(h2) h2.textContent=''; }catch(e){} },5000); }catch(e){} } } }catch(e){} }
function acc(){return $('account').value} function sym(){return (($('symbol').value||'XAUUSD').trim().toUpperCase())}
 // P0: Symbol button label - single place that syncs button from hidden #symbol state. Called from loadGlobals, loadAll, symDialogPick, watchlist click.
 function syncSymbolBtn(){ try{ let s=sym(); let b=$('symbolBtnSym'); if(b) b.textContent=s; let d=$('symbolBtnDesc'); if(d){ let desc=''; try{ if(typeof wlDesc==='function') desc=wlDesc(s); }catch(e){} d.textContent=desc||s; } }catch(e){} } function tf(){return window.customTfValue||document.querySelector('#tfbar button.active')?.dataset.tf||'M15'}
// ---- chart theme / render state (P0-01) ----

// v34: Chart Settings - single source of truth, live preview, Cancel restores
const CS_DEFAULTS={bg:'#0b0e14',up:'#0e9a84',down:'#e5484d',grid:true,scale:'normal',
  prevClose:false,borderOn:true,borderUp:'#0e9a84',borderDown:'#e5484d',wickOn:true,wickUp:'#0e9a84',wickDown:'#e5484d',precision:2,
  statusTitle:true,statusOHLC:true,statusChange:false,statusVolume:false,statusIndTitles:true,
  countdown:true,lastPrice:true,
  gridV:true,gridH:true,crosshair:true,watermark:false,axisText:'#6d7486',axisSize:10,axisLine:'rgba(37,44,58,.8)',nav:'hover',
  tradeControls:true,extendLines:true,alertLines:true,autoHideToasts:true};
let CS=Object.assign({},CS_DEFAULTS);
function csLoad(){ try{ let legacy=JSON.parse(localStorage.getItem('chartsee_theme')||'{}')||{}; let s=JSON.parse(localStorage.getItem('chartsee_chart_settings')||'{}')||{};
  CS=Object.assign({},CS_DEFAULTS,s);
  if(s.bg===undefined&&legacy.bg!==undefined) CS.bg=legacy.bg;
  if(s.up===undefined&&legacy.up!==undefined) CS.up=legacy.up;
  if(s.down===undefined&&legacy.down!==undefined) CS.down=legacy.down;
  if(s.grid===undefined&&legacy.grid!==undefined) CS.grid=legacy.grid;
  if(s.scale===undefined&&legacy.scale!==undefined) CS.scale=legacy.scale;
}catch(e){ CS=Object.assign({},CS_DEFAULTS); } csApply(false); }
function csApply(redraw){
  window.chartBg=CS.bg; window.chartUp=CS.up; window.chartDown=CS.down; window.showGrid=CS.grid; window.chartScale=CS.scale;
  window.csPrevClose=CS.prevClose; window.csBorderOn=CS.borderOn; window.csBorderUp=CS.borderUp; window.csBorderDown=CS.borderDown;
  window.csWickOn=CS.wickOn; window.csWickUp=CS.wickUp; window.csWickDown=CS.wickDown; window.csPrecision=CS.precision;
  window.csStatusTitle=CS.statusTitle; window.csStatusOHLC=CS.statusOHLC; window.csStatusChange=CS.statusChange; window.csStatusVolume=CS.statusVolume; window.csStatusIndTitles=CS.statusIndTitles;
  window.csCountdown=CS.countdown; window.csLastPrice=CS.lastPrice;
  window.csGridV=CS.gridV; window.csGridH=CS.gridH; window.csCrosshair=CS.crosshair; window.csWatermark=CS.watermark;
  window.csAxisText=CS.axisText; window.csAxisSize=CS.axisSize; window.csAxisLine=CS.axisLine;
  window.csTradeControls=CS.tradeControls; window.csExtendLines=CS.extendLines; window.csAlertLines=CS.alertLines; window.csAutoHideToasts=CS.autoHideToasts;
  let aw=$('chartWrap'); if(aw){ aw.style.background=CS.bg; aw.classList.remove('csNavHidden','csNavHover'); if(CS.nav==='hidden') aw.classList.add('csNavHidden'); else if(CS.nav==='hover') aw.classList.add('csNavHover'); }
  let ot=$('orderToggle'); if(ot) ot.style.display=CS.tradeControls?'':'none';
  if(CS.tradeControls===false){ let rp=$('right'); if(rp) rp.classList.remove('open'); if(ot) ot.textContent='📋 Order Ticket'; }
  csSyncDialog();
  if(redraw!==false){ try{ draw(); }catch(e){} }
}
function csSave(){ try{ localStorage.setItem('chartsee_chart_settings',JSON.stringify(CS)); localStorage.setItem('chartsee_theme',JSON.stringify({bg:CS.bg,up:CS.up,down:CS.down,grid:CS.grid,scale:CS.scale})); }catch(e){} }
function loadChartTheme(){ csLoad(); }
function saveChartTheme(){ csSave(); }
function csSyncDialog(){
  let set=(id,val)=>{ let el=$(id); if(!el) return; if(el.type==='checkbox') el.checked=!!val; else el.value=(val==null?'':val); };
  set('cs_bg',CS.bg); set('cs_bodyUp',CS.up); set('cs_bodyDown',CS.down);
  set('cs_prevClose',CS.prevClose); set('cs_borderOn',CS.borderOn); set('cs_borderUp',CS.borderUp); set('cs_borderDown',CS.borderDown);
  set('cs_wickOn',CS.wickOn); set('cs_wickUp',CS.wickUp); set('cs_wickDown',CS.wickDown); set('cs_precision',CS.precision);
  set('cs_statusTitle',CS.statusTitle); set('cs_statusOHLC',CS.statusOHLC); set('cs_statusChange',CS.statusChange); set('cs_statusVolume',CS.statusVolume); set('cs_statusIndTitles',CS.statusIndTitles);
  set('cs_countdown',CS.countdown); set('cs_lastPrice',CS.lastPrice);
  set('cs_gridV',CS.gridV); set('cs_gridH',CS.gridH); set('cs_crosshair',CS.crosshair); set('cs_watermark',CS.watermark);
  set('cs_axisText',CS.axisText); set('cs_axisSize',CS.axisSize); set('cs_axisLine',CS.axisLine); set('cs_nav',CS.nav);
  set('cs_tradeControls',CS.tradeControls); set('cs_extendLines',CS.extendLines);
  set('cs_alertLines',CS.alertLines); set('cs_autoHideToasts',CS.autoHideToasts);
  set('cs_gateway',(function(){try{return localStorage.getItem('chartsee_api_base')||''}catch(e){return ''}})()||API); set('cs_apiToken',(function(){try{return localStorage.getItem('chartsee_api_token')||''}catch(e){return ''}})());
  let _gw=$('cs_gateway'); if(_gw) _gw.onchange=()=>{ try{ localStorage.setItem('chartsee_api_base',_gw.value.trim()); }catch(e){} };
  let _tk=$('cs_apiToken'); if(_tk) _tk.onchange=()=>{ try{ localStorage.setItem('chartsee_api_token',_tk.value.trim()); }catch(e){} };
}
function applyChartSettingsToDialog(){ csSyncDialog(); }
function csBindOne(id,key,kind){ let el=$(id); if(!el) return; el.onchange=()=>{ let v=(kind==='check')?el.checked:(kind==='num'?parseFloat(el.value):el.value); CS[key]=v; csApply(); }; }
function csBind(){
  csBindOne('cs_bg','bg','color'); csBindOne('cs_bodyUp','up','color'); csBindOne('cs_bodyDown','down','color');
  csBindOne('cs_prevClose','prevClose','check'); csBindOne('cs_borderOn','borderOn','check'); csBindOne('cs_borderUp','borderUp','color'); csBindOne('cs_borderDown','borderDown','color');
  csBindOne('cs_wickOn','wickOn','check'); csBindOne('cs_wickUp','wickUp','color'); csBindOne('cs_wickDown','wickDown','color'); csBindOne('cs_precision','precision','num');
  csBindOne('cs_statusTitle','statusTitle','check'); csBindOne('cs_statusOHLC','statusOHLC','check'); csBindOne('cs_statusChange','statusChange','check'); csBindOne('cs_statusVolume','statusVolume','check'); csBindOne('cs_statusIndTitles','statusIndTitles','check');
  csBindOne('cs_countdown','countdown','check'); csBindOne('cs_lastPrice','lastPrice','check');
  csBindOne('cs_gridV','gridV','check'); csBindOne('cs_gridH','gridH','check'); csBindOne('cs_crosshair','crosshair','check'); csBindOne('cs_watermark','watermark','check');
  csBindOne('cs_axisText','axisText','color'); csBindOne('cs_axisSize','axisSize','num'); csBindOne('cs_axisLine','axisLine','color'); csBindOne('cs_nav','nav','select');
  csBindOne('cs_tradeControls','tradeControls','check'); csBindOne('cs_extendLines','extendLines','check');
  csBindOne('cs_alertLines','alertLines','check'); csBindOne('cs_autoHideToasts','autoHideToasts','check');
  document.querySelectorAll('.csNav button').forEach(b=>b.onclick=()=>csSwitch(b.dataset.cs));
  if($('csClose')) $('csClose').onclick=()=>csClose(false);
  if($('csCancel')) $('csCancel').onclick=()=>csClose(false);
  if($('csOk')) $('csOk').onclick=()=>csClose(true);
  if($('csTemplate')) $('csTemplate').onchange=()=>csTemplatePick();
}
let _csSnapshot=null;
function csOpen(){ _csSnapshot=JSON.stringify(CS); csSyncDialog(); csTemplateList(); csSwitch('symbol'); $('settingsDialog').classList.add('open'); }
function csClose(save){ if(save){ csSave(); try{ const _stored=(localStorage.getItem('chartsee_api_base')||'http://127.0.0.1:8000').replace(/\/$/,''); if(_stored!==API){ location.reload(); return; } }catch(e){} } else if(_csSnapshot){ try{ CS=JSON.parse(_csSnapshot); }catch(e){} } $('settingsDialog').classList.remove('open'); csApply(); }
function csSwitch(sec){ document.querySelectorAll('.csNav button').forEach(b=>b.classList.toggle('active',b.dataset.cs===sec)); document.querySelectorAll('.csSection').forEach(s=>s.style.display=(s.dataset.cs===sec)?'':'none'); }
function csGetTemplates(){ try{ return JSON.parse(localStorage.getItem('chartsee_chart_templates')||'{}')||{}; }catch(e){ return {}; } }
function csTemplateList(){ let sel=$('csTemplate'); if(!sel) return; let tpls=csGetTemplates();
  sel.innerHTML='<option value="">Chart Style…</option><option value="__default__">Default chart</option>'+Object.keys(tpls).map(n=>'<option value="'+n.replace(/"/g,'')+'">'+n+'</option>').join('')+'<option value="__save__">Save current as Chart Style…</option>'; }
function csTemplatePick(){ let sel=$('csTemplate'); if(!sel) return; let v=sel.value;
  if(v==='__save__'){ let name=prompt('Chart Style name — e.g. Gold Dark'); if(name){ let tpls=csGetTemplates(); tpls[name]=Object.assign({},CS); try{ localStorage.setItem('chartsee_chart_templates',JSON.stringify(tpls)); }catch(e){} csTemplateList(); sel.value=name; log('Chart Style saved: '+name); } else { csTemplateList(); } return; }
  if(v==='__default__'){ CS=Object.assign({},CS_DEFAULTS); csApply(); return; }
  if(v){ let tpls=csGetTemplates(); if(tpls[v]){ CS=Object.assign({},CS_DEFAULTS,tpls[v]); csApply(); } }
}
function tfSeconds(t){ let _t=(t==null?(typeof tf==='function'?tf():'M15'):t); let m={M1:60,M2:120,M3:180,M4:240,M5:300,M6:360,M8:480,M10:600,M12:720,M15:900,M20:1200,M30:1800,M45:2700,H1:3600,H2:7200,H3:10800,H4:14400,H5:18000,H6:21600,H8:28800,H10:36000,H12:43200,D1:86400,D2:172800,D3:259200,D5:432000,W1:604800,W2:1209600,W3:1814400,MN1:2592000,MN3:7776000,MN6:15552000,MN12:31104000}; return m[(_t||'').toUpperCase()]||900; }
function candleClock(){
  // v42: ONE OWNER for the candle countdown. The countdown (and any future rollover logic) reads from here - never recompute 'time left' inline.
  // Returns {remain}. remain=-1 means 'do not show a number' (TF loading, no candles, or a bar that cannot exist). remain=0 means the bar is done (replay, or waiting for the next tick).
  if(!candles.length) return {remain:-1};
  if(replayMode) return {remain:0}; // replay bar is historical - no live countdown, shows 00:00
  // v42-htf-timer2: time the bars you see. If a TF switch is in flight, the candles are still the OLD TF's
  // bars - time those (using the OLD TF's bar length) instead of blanking the timer for 5-13s while the new
  // TF's candles load. When the new candles arrive, _candlesForTf updates and we time them. No blank gap.
  let _tf=(window._candlesForTf!=null?window._candlesForTf:tf()), _sec=tfSeconds(_tf);
  let _last=candles[candles.length-1]; // v42: the FORMING bar, not the last visible bar. Scrolling back used to make the timer read an old bar.
  if(!_last||!isFinite(_last.time)) return {remain:-1};
  let _barLen=_sec, _mismatch=false;
  // v42: the drawn bars are the ground truth. If the candles are spaced closer than the candles' TF, the candles are for a shorter TF
  // (mismatch - e.g. a tab saved mid-TF-switch, which is how 5m candles + H2 TF produced 02:00). Use the bars' own spacing so the timer
  // counts the bar you see, and log the mismatch once. A wider spacing is left alone - it may be a market gap (weekend), and the forming bar still lasts _sec.
  if(_sec<86400 && candles.length>=2){
    let _prev=candles[candles.length-2], _spacing=_last.time-(_prev&&isFinite(_prev.time)?_prev.time:0);
    if(_spacing>0 && _spacing<_sec){
      _barLen=_spacing; _mismatch=true;
      if(!window._csClockWarned){ window._csClockWarned=true; try{ log('CLOCK: candles are spaced '+_spacing+'s apart but TF is '+_tf+' ('+_sec+'s). Timer uses the bars you see. Click the timeframe button again to reload '+_tf+' candles.'); }catch(e){} }
    }
  }
  let _now=Math.floor(Date.now()/1000+(window._csServerOffset||0)); // v42-timer-fix: candle times are SERVER time - compare against the server clock, not UTC. Until the first tick calibrates _csServerOffset, this is UTC and the guard below blanks the timer rather than showing a wrong number.
  let _remain=(_last.time+_barLen)-_now;
  if(_remain<0) _remain=0; // last bar ended, waiting for the next tick/load - shows 00:00
  if(_remain>_barLen){
    // Safety net: a forming bar cannot have more than one bar-length left. Never show a number bigger than one bar.
    if(!window._csClockWarned){ window._csClockWarned=true; try{ log('CLOCK: timer mismatch tf='+_tf+' remain='+_remain+'s > barLen='+_barLen+'s - showing blank.'); }catch(e){} }
    return {remain:-1};
  }
  if(!_mismatch) window._csClockWarned=false; // fully healthy again - the next mismatch will log once
  return {remain:_remain};
}
csBind();

function priceToY(v,lo,hi,h){
  if(window.chartScale==='log' && lo>0 && hi>0 && v>0){ let a=Math.log(lo),b=Math.log(hi); return h-(Math.log(v)-a)/(b-a)*h; }
  return (hi-v)/(hi-lo||1)*h;
}
function yToPrice(y,lo,hi,h){
  if(window.chartScale==='log' && lo>0 && hi>0){ let a=Math.log(lo),b=Math.log(hi); return Math.exp(a+(1-y/(h||1))*(b-a)); }
  return hi-(y/(h||1))*(hi-lo);
}
function tfLabel(v){ let s=String(v||'M15').toUpperCase(); let m=s.match(/^M(\d+)$/); if(m) return m[1]+'m'; let h=s.match(/^H(\d+)$/); if(h) return h[1]+'h'; let d=s.match(/^D(\d+)$/); if(d) return d[1]+'d'; let w=s.match(/^W(\d+)$/); if(w) return w[1]+'w'; let mo=s.match(/^MN(\d+)$/); if(mo) return mo[1]+'M'; return s; }
function setTFUI(value){
  window.customTfValue=value||'';
  document.querySelectorAll('#tfbar button').forEach(b=>b.classList.toggle('active',b.dataset.tf===value));
  let sel=$('customTF'); if(sel){ let has=[...sel.options].some(o=>o.value===value); sel.value=has?value:''; }
}
function chartGeometry(){
  if(!candles.length) return null;
  let r=$('chart').getBoundingClientRect(), g=priceGeom(r);
  let s=view.start,e=view.end; let _span=Math.max(20,e-s); /* v3: preserve zoom span in replay */
  if(replayMode){ e=Math.max(1,replayIdx); s=Math.max(0,e-_span); } /* v6 FIX: was min(view.end,replayIdx). When view is at start (0-11), view.end=11 capped replay at 11 forever - Play cycled same bar, never showed bar 12 forming. Now e=replayIdx, view only gives _span (zoom). */
  if(e-s<5){ if(replayMode) s=Math.max(0,e-_span); else { s=0; e=candles.length; } }
  let vis=candles.slice(s,e); if(!vis.length) return null;
  /* v7: TRUE OHLC forming. v5/v6 were linear scaling (high+low+close all growing together) - impossible, price is at one place at a time. Real path with only OHLC: Open -> first extreme -> opposite extreme -> Close. Green (C>=O): O -> L -> H -> C (dip first, then rally). Red: O -> H -> L -> C (rise first, then drop). */
  if(replayMode && vis.length && replayPhase<3){ let _o=vis[vis.length-1]; let _green=_o.close>=_o.open; vis=[...vis]; if(replayPhase===0){ vis[vis.length-1]={..._o, high:_o.open, low:_o.open, close:_o.open}; } else if(replayPhase===1){ vis[vis.length-1]=_green?{..._o, high:_o.open, low:_o.low, close:_o.low}:{..._o, high:_o.high, low:_o.open, close:_o.high}; } else if(replayPhase===2){ vis[vis.length-1]=_green?{..._o, high:_o.high, low:_o.low, close:_o.high}:{..._o, high:_o.high, low:_o.low, close:_o.low}; } }
  let lo=Math.min(...vis.map(x=>x.low)),hi=Math.max(...vis.map(x=>x.high)); let pad=(hi-lo)*0.08||1; hi+=pad; lo-=pad;
  if(window.chartScale==='log' && lo<=0) lo=Math.max(hi*1e-6,0.0000001);
  /* v4 FIX: X must use zoom span, not vis.length. When replayIdx=6, vis=6 but _span=120. Old X=i/6*W made 6 bars 200px wide. New X=i/120*W keeps bar width constant, 6 thin bars on left + empty future on right. When not in replay, denom==vis.length, no change. */
  const _denom=Math.max(vis.length,_span);
  const X=i=>i/_denom*(g.chartW-4)+2, Y=v=>priceToY(v,lo,hi,g.chartH);
  return {s,e,vis,lo,hi,chartW:g.chartW,chartH:g.chartH,X,Y,denom:_denom,span:_span,invertY:y=>yToPrice(y,lo,hi,g.chartH)};
}
loadChartTheme();
function ema(arr,period){let out=[],k=2/(period+1),prev=arr[0]?.close||0;arr.forEach((c,i)=>{prev=i==0?c.close:c.close*k+prev*(1-k);out.push(prev)});return out;}
function swings(arr){let highs=[],lows=[];for(let i=2;i<arr.length-2;i++){if(arr[i].high>arr[i-1].high&&arr[i].high>arr[i+1].high&&arr[i].high>arr[i-2].high&&arr[i].high>arr[i+2].high)highs.push(i);if(arr[i].low<arr[i-1].low&&arr[i].low<arr[i+1].low&&arr[i].low<arr[i-2].low&&arr[i].low<arr[i+2].low)lows.push(i)}return{highs,lows};}
// RSI / ATR get their own pane(s) below the price chart instead of being
// squeezed onto the price axis (old gap-list item #1).
function paneKind(sname,pn){
 let p=(pn||'').toUpperCase();
 if(p.includes('RSI')) return 'RSI';
 if(p.includes('ATR')) return 'ATR';
 if(p.includes('MACD')||p.includes('SIGNAL')||p.includes('HISTOGRAM')) return 'MACD';
 let s=(sname||'').toUpperCase();
 if(/\bRSI\b/.test(s)) return 'RSI';
 if(/\bATR\b/.test(s)) return 'ATR';
 if(/\bMACD\b/.test(s)) return 'MACD';
 return null;
}
function panePlots(kind){
 let out=[];
 Object.entries(attachedScripts).forEach(([sname,sobj])=>{
  if(sobj.enabled===false) return;
  Object.entries(sobj.plots||{}).forEach(([pn,pl])=>{ if(paneKind(sname,pn)===kind) out.push({sname,pn,pl}); });
 });
 return out;
}
function syncPanes(){
 let has={RSI:false,MACD:false,ATR:false};
 if(candles.length){
  Object.entries(attachedScripts).forEach(([sname,sobj])=>{
   if(sobj.enabled===false) return;
   Object.entries(sobj.plots||{}).forEach(([pn])=>{ let k=paneKind(sname,pn); if(k) has[k]=true; });
  });
 }
 let box=$('indPanes'); if(box) box.style.display=(has.RSI||has.MACD||has.ATR)?'flex':'none';
 ['RSI','MACD','ATR'].forEach(k=>{ let w=$(k.toLowerCase()+'PaneWrap'); if(w) w.classList.toggle('show',has[k]); });
 return has;
}
function drawPane(kind,drawTime){
 let plots=panePlots(kind); if(!plots.length) return;
 let cv=$(kind==='RSI'?'rsiPane':(kind==='MACD'?'macdPane':'atrPane')); if(!cv) return;
 let W=cv.clientWidth,H=cv.clientHeight; if(!W||!H) return;
 cv.width=W*devicePixelRatio; cv.height=H*devicePixelRatio;
 let ctx=cv.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.scale(devicePixelRatio,devicePixelRatio);
 ctx.clearRect(0,0,W,H); ctx.fillStyle=window.chartBg||'#0b0e14'; ctx.fillRect(0,0,W,H);
 let s=view.start,e=view.end; let _span=Math.max(20,e-s); /* v3: preserve zoom span in replay */
 if(replayMode){ e=Math.max(1,replayIdx); s=Math.max(0,e-_span); } /* v6: same fix as chartGeometry - was capped at view.end */
 if(e-s<5){ if(replayMode) s=Math.max(0,e-_span); else { s=0; e=candles.length; } }
 let vis=candles.slice(s,e); if(!vis.length) return;
 const priceW=70,chartW=W-priceW,chartH=H-(drawTime?18:6);
 const _denom=Math.max(vis.length,_span); /* v4: same fixed-width fix as chartGeometry */
 const X=i=>i/_denom*(chartW-4)+2;
 let vals=[];
 plots.forEach(p=>{ for(let gi=s;gi<e;gi++){ let v=p.pl.values[gi]; if(v!=null&&isFinite(v)) vals.push(v); } });
 let min,max;
 if(kind==='RSI'){ min=0; max=100; }
 else if(kind==='MACD'){ if(!vals.length) return; min=Math.min(0,...vals); max=Math.max(0,...vals); if(min===max){ min-=1; max+=1; } let pad=(max-min)*0.12; min-=pad; max+=pad; }
 else { if(!vals.length) return; min=Math.min(...vals); max=Math.max(...vals); if(min===max){ min-=1; max+=1; } let pad=(max-min)*0.1; min=Math.max(0,min-pad); max+=pad; }
 const Y=v=>chartH-(v-min)/(max-min)*chartH;
 // overbought / oversold tint for RSI
 if(kind==='RSI'){
  ctx.fillStyle='rgba(242,54,69,.05)'; ctx.fillRect(0,0,chartW,Y(70));
  ctx.fillStyle='rgba(8,153,129,.05)'; ctx.fillRect(0,Y(30),chartW,chartH-Y(30));
 }
 // grid + right-axis labels
 ctx.font='10px system-ui';
 for(let i=0;i<5;i++){
  let v=kind==='RSI'?i*25:min+(max-min)*(1-i/4);
  let y=kind==='RSI'?Y(v):i/4*chartH;
  ctx.strokeStyle='#1e222d'; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(chartW,y); ctx.stroke();
  ctx.fillStyle='#787b86'; ctx.fillText(v.toFixed(kind==='RSI'?0:2),chartW+6,y+3);
 }
 if(kind==='RSI'){
  [30,70].forEach(v=>{ let y=Y(v); ctx.save(); ctx.setLineDash([4,4]); ctx.strokeStyle=v===70?'rgba(242,54,69,.55)':'rgba(8,153,129,.55)'; ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(chartW,y); ctx.stroke(); ctx.restore(); });
 }
 if(kind==='MACD'){ let y=Y(0); ctx.strokeStyle='rgba(120,123,134,.55)'; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(chartW,y); ctx.stroke(); ctx.setLineDash([]); }
 // series
 plots.forEach((p,pi)=>{
  let pl=p.pl,col=pl.color||(kind==='RSI'?'#f5c518':'#2962ff');
  ctx.strokeStyle=col; ctx.lineWidth=pl.width||1.4; ctx.beginPath();
  let started=false;
  for(let gi=s;gi<e;gi++){
   let v=pl.values[gi];
   if(v==null||!isFinite(v)){ started=false; continue; }
   let x=X(gi-s),y=Y(v);
   if(!started){ ctx.moveTo(x,y); started=true; } else ctx.lineTo(x,y);
  }
  ctx.stroke();
  let last=null; for(let gi=e-1;gi>=s;gi--){ if(pl.values[gi]!=null&&isFinite(pl.values[gi])){ last=pl.values[gi]; break; } }
  if(last!=null){ ctx.fillStyle=col; ctx.font='10px system-ui'; ctx.fillText((p.pn||kind)+' '+last.toFixed(kind==='RSI'?1:2),8,13+pi*12); }
 });
 // separator
 ctx.strokeStyle='#2a2e39'; ctx.beginPath(); ctx.moveTo(chartW,0); ctx.lineTo(chartW,H); ctx.stroke();
 // time axis belongs to the bottom-most pane when panes are visible
 if(drawTime){
  ctx.fillStyle='#787b86'; ctx.font='11px system-ui';
  for(let i=0;i<vis.length;i+=Math.max(1,Math.floor(vis.length/6))){
   let d=new Date(vis[i].time*1000);
   ctx.fillText(d.toLocaleDateString()+' '+d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),X(i),H-5);
  }
 }
}
function drawIndicatorPanes(){
 let has=syncPanes(); if(!has.RSI&&!has.MACD&&!has.ATR) return;
 let last=has.ATR?'ATR':(has.MACD?'MACD':'RSI');
 if(has.RSI) drawPane('RSI',last==='RSI');
 if(has.MACD) drawPane('MACD',last==='MACD');
 if(has.ATR) drawPane('ATR',last==='ATR');
}
// Keep mouse/drawing math identical to draw(): time axis is 22px when it
// lives on the price chart, but only 4px when the bottom pane owns it.
function priceGeom(rect){
 let hasPanes=candles.length>0&&(panePlots('RSI').length>0||panePlots('MACD').length>0||panePlots('ATR').length>0);
 return {chartW:rect.width-70, chartH:rect.height-(hasPanes?4:22)};
}
function draw(){
 let _panes=syncPanes();
 const c=$('chart'),ctx=c.getContext('2d');const W=c.clientWidth,H=c.clientHeight;
 if(!W||!H){ try{ $('chartInfo').textContent='Chart size 0x0 (W='+W+' H='+H+') — layout broken. Hard refresh Ctrl+F5. If still 0, this fixed frontend was not copied to C:\\ChartSee\\frontend\\index.html'; }catch(_){} return; } c.width=W*devicePixelRatio; c.height=H*devicePixelRatio; ctx.scale(devicePixelRatio,devicePixelRatio); const w=W,h=H;
 ctx.clearRect(0,0,w,h);ctx.fillStyle=window.chartBg||CHART_DEFAULTS.bg;ctx.fillRect(0,0,w,h);
 // PERMANENT FIX 2026-12-09: ONE source for the no-candles message - the HTML #chartInfo pill ONLY.
// Old code set chartInfo AND drew the same message on canvas at (14,30). The pill wraps to
// 2 lines on narrow charts, so its 2nd line sat exactly on top of the canvas text - the
// 'No candles ... USD / GOLD#' overlap in the screenshot. Canvas text removed, never return it.
  if(!candles.length){ try{ let _ci=$('chartInfo'); if(_ci) _ci.textContent='No candles for '+sym()+' · '+tfLabel(tf())+' — check symbol or Connect MT5.'; }catch(_){} return;}
 const G=chartGeometry(); if(!G) return;
 const {s,e,vis,lo,hi,chartW,chartH,X,Y,denom}=G; const _bwDenom=denom||vis.length; /* v4: bar width denominator */
 if($('replayInfo')) $('replayInfo').textContent = replayMode ? ('Bar '+Math.min(replayIdx,candles.length)+'/'+candles.length+' • '+(vis[vis.length-1]?.close?.toFixed(2)||'—')) : ''; /* v8: no stage text - candle itself shows forming */
 const priceW=w-chartW;
 // price axis panel
 ctx.fillStyle='rgba(11,14,20,.72)';ctx.fillRect(chartW,0,priceW,chartH);
 ctx.strokeStyle=window.csAxisLine||'rgba(37,44,58,.8)';ctx.beginPath();ctx.moveTo(chartW,0);ctx.lineTo(chartW,chartH);ctx.stroke();
 if(replayMode && vis.length<_bwDenom){ let _fx=X(vis.length); ctx.fillStyle='rgba(0,0,0,0.28)'; ctx.fillRect(_fx,0,chartW-_fx,chartH); ctx.strokeStyle='rgba(245,197,24,0.6)'; ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(_fx,0); ctx.lineTo(_fx,chartH); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='#f5c518'; ctx.font='11px system-ui'; ctx.fillText('Replay head • future hidden — press ▶ Play',Math.min(_fx+8,chartW-260),16); }
 if(window.showGrid!==false){
  ctx.strokeStyle='rgba(120,130,150,.10)';ctx.lineWidth=1;
  if(window.csGridH!==false){ for(let i=0;i<=5;i++){let y=i/5*chartH;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(chartW,y);ctx.stroke();} }
  if(window.csGridV!==false){ let step=Math.max(1,Math.floor(vis.length/6)); for(let i=0;i<vis.length;i+=step){let x=X(i);ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,chartH);ctx.stroke();} }
 }
 ctx.font=(window.csAxisSize||10)+'px system-ui';
 for(let i=0;i<=5;i++){let y=i/5*chartH;ctx.fillStyle=window.csAxisText||'#6d7486';ctx.fillText((hi-(hi-lo)*i/5).toFixed(window.csPrecision??2),chartW+7,y+3);}
 ctx.strokeStyle='rgba(37,44,58,.8)';ctx.beginPath();ctx.moveTo(0,chartH);ctx.lineTo(chartW,chartH);ctx.stroke();
 if($('showPD').checked){let _pdSrc=replayMode?candles.slice(0,Math.max(1,replayIdx)):candles; let _pd=_pdSrc.slice(-100), _pdHi=Math.max(..._pd.map(c=>c.high)), _pdLo=Math.min(..._pd.map(c=>c.low)), mid=(_pdHi+_pdLo)/2; /* v41: P/D from FIXED 100-bar lookback, not visible window - old code recomputed from vis hi/lo so Equilibrium moved on every zoom */ctx.fillStyle='rgba(41,98,255,0.12)';ctx.fillRect(0,Y(_pdHi),chartW,Y(mid)-Y(_pdHi));ctx.fillStyle='rgba(8,153,129,0.10)';ctx.fillRect(0,Y(mid),chartW,Y(_pdLo)-Y(mid));ctx.setLineDash([8,4]);ctx.strokeStyle='#c9ced9';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(0,Y(mid));ctx.lineTo(chartW,Y(mid));ctx.stroke();ctx.setLineDash([]);ctx.lineWidth=1;ctx.fillStyle='#c9ced9';ctx.font='bold 11px system-ui';ctx.fillText('Premium',6,Y(_pdHi)+12);ctx.fillText('Discount',6,Y(mid)+12);ctx.fillText('50% Equilibrium',chartW-120,Y(mid)-5);ctx.font='11px system-ui';}
 if($('showFVG').checked||$('showOB').checked){
   for(let i=1;i<vis.length-1;i++){let a=vis[i-1],b=vis[i],c2=vis[i+1];if($('showFVG').checked && a.high < c2.low){ctx.fillStyle='rgba(8,153,129,0.10)';ctx.fillRect(X(i),Y(c2.low),Math.max(20,chartW/_bwDenom*2),Y(a.high)-Y(c2.low));}if($('showFVG').checked && a.low > c2.high){ctx.fillStyle='rgba(242,54,69,0.10)';ctx.fillRect(X(i),Y(a.low),Math.max(20,chartW/_bwDenom*2),Y(c2.high)-Y(a.low));}}
   let sw=swings(candles); if($('showOB').checked && sw.lows.length){let idx=sw.lows[sw.lows.length-1];if(idx>=s&&idx<e){let k=candles[idx];ctx.fillStyle='rgba(8,153,129,0.08)';ctx.fillRect(Math.max(0,X(idx-s)),Y(k.low+(hi-lo)*0.02),chartW-Math.max(0,X(idx-s)),18);ctx.fillStyle='#089981';ctx.fillText('BUY ZONE • '+k.low.toFixed(2),Math.max(0,X(idx-s))+6,Y(k.low)+14);}}
   if($('showOB').checked && sw.highs.length){let idx=sw.highs[sw.highs.length-1];if(idx>=s&&idx<e){let k=candles[idx];ctx.fillStyle='rgba(242,54,69,0.08)';ctx.fillRect(Math.max(0,X(idx-s)),Y(k.high)-18,chartW-Math.max(0,X(idx-s)),18);ctx.fillStyle='#f23645';ctx.fillText('SELL ZONE • '+k.high.toFixed(2),Math.max(0,X(idx-s))+6,Y(k.high)-6);}}
 }
 if($('showEMA').checked){let e50=ema(candles,50),e200=ema(candles,200);[[e50,'#d9a441'],[e200,'#2962ff']].forEach(([arr,col])=>{ctx.strokeStyle=col;ctx.lineWidth=1.2;ctx.beginPath();vis.forEach((_,i)=>{let gi=s+i;let x=X(i),y=Y(arr[gi]);if(i==0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke();});}
 // Attached scripts: draw plots + zones + marks + hlines + bgcolor + labels + box/line/table objects (was plots-only, so VOB zones & HOMMA tables never showed)
 function _idxOf(v){ if(v==null) return null; if(typeof v==='number' && v>1000000000000){ let idx=candles.findIndex(c=>Math.abs(c.time-v)<900000); return idx>=0?idx:null; } if(typeof v==='number' && v<10000) return Math.round(v); return null; }
 Object.entries(attachedScripts).forEach(([sname,sobj])=>{
  if(sobj.enabled===false) return;
  // bgcolor killzones: paint per-bar band behind candles
  (sobj.bg||[]).forEach(b=>{ let gi=b.index; if(gi>=s&&gi<e){ ctx.fillStyle=b.color||'#2962ff'; ctx.globalAlpha=0.12; ctx.fillRect(X(gi-s),0,Math.max(2,chartW/_bwDenom),chartH); ctx.globalAlpha=1; } });
  // zones: top/bottom rect from start to end index
  (sobj.zones||[]).forEach(z=>{ let sIdx=_idxOf(z.start); let eIdx=_idxOf(z.end); if(sIdx==null) sIdx=s; if(eIdx==null) eIdx=e-1; if(eIdx<s||sIdx>=e) return; let x1=X(Math.max(0,sIdx-s)), x2=X(Math.min(vis.length-1,eIdx-s)); ctx.fillStyle=z.color||'#089981'; ctx.globalAlpha=0.18; ctx.fillRect(Math.min(x1,x2),Y(z.top),Math.abs(x2-x1)||20,Y(z.bottom)-Y(z.top)); ctx.globalAlpha=1; ctx.strokeStyle=z.color||'#089981'; ctx.strokeRect(Math.min(x1,x2),Y(z.top),Math.abs(x2-x1)||20,Y(z.bottom)-Y(z.top)); if(z.label){ ctx.fillStyle=z.color||'#fff'; ctx.font='10px system-ui'; ctx.fillText(z.label,Math.min(x1,x2)+4,Y(z.top)-4); } });
  // box_objs from box_new (left/right may be time or index)
  (sobj.box_objs||[]).forEach(b=>{ let sIdx=_idxOf(b.left); let eIdx=_idxOf(b.right); if(sIdx==null) sIdx=s; if(eIdx==null) eIdx=e-1; if(eIdx<s||sIdx>=e) return; let x1=X(Math.max(0,sIdx-s)), x2=X(Math.min(vis.length-1,eIdx-s)); ctx.fillStyle=b.bgcolor||b.color||'#089981'; ctx.globalAlpha=0.22; ctx.fillRect(Math.min(x1,x2),Y(b.top),Math.abs(x2-x1)||20,Y(b.bottom)-Y(b.top)); ctx.globalAlpha=1; ctx.strokeStyle=b.border_color||b.color||'#089981'; ctx.strokeRect(Math.min(x1,x2),Y(b.top),Math.abs(x2-x1)||20,Y(b.bottom)-Y(b.top)); if(b.text){ ctx.fillStyle=b.text_color||'#fff'; ctx.font='10px system-ui'; ctx.fillText(b.text,Math.min(x1,x2)+4,Y(b.top)-4); } });
  // line_objs from line_new
  (sobj.line_objs||[]).forEach(ln=>{ let i1=_idxOf(ln.x1); let i2=_idxOf(ln.x2); if(i1==null||i2==null) return; let x1=X(i1-s), x2=X(i2-s); if(ln.extend==='right') x2=chartW; ctx.strokeStyle=ln.color||'#2962ff'; ctx.lineWidth=ln.width||1.5; if(ln.style==='dashed') ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(x1,Y(ln.y1)); ctx.lineTo(x2,Y(ln.y2)); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth=1; });
  // hlines
  (sobj.hlines||[]).forEach(h=>{ ctx.strokeStyle=h.color||'#787b86'; ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(0,Y(h.price)); ctx.lineTo(chartW,Y(h.price)); ctx.stroke(); ctx.setLineDash([]); if(h.label){ ctx.fillStyle=h.color||'#787b86'; ctx.font='10px system-ui'; ctx.fillText(h.label,chartW-80,Y(h.price)-4); } });
  // marks / plotshape
  (sobj.shapes||[]).forEach(m=>{ if(m.index<s||m.index>=e) return; let x=X(m.index-s), y=Y(m.price); ctx.fillStyle=m.color||'#f5c518'; ctx.beginPath(); ctx.moveTo(x,y-8); ctx.lineTo(x+6,y+4); ctx.lineTo(x-6,y+4); ctx.closePath(); ctx.fill(); if(m.label){ ctx.font='bold 10px system-ui'; ctx.fillText(m.label,x+8,y+4); } });
  // labels + label_objs
  [...(sobj.labels||[]), ...(sobj.label_objs||[])].forEach(lb=>{ let idx=lb.index!=null?lb.index:(lb.x!=null?lb.x:candles.length-1); if(idx<s||idx>=e) return; let x=X(idx-s), y=Y(lb.price); ctx.fillStyle=lb.color||lb.textcolor||'#fff'; ctx.font='11px system-ui'; ctx.fillText(lb.text||'',x+4,y-6); });
  // plots (with style)
  Object.entries(sobj.plots||{}).forEach(([pn,pl],ni)=>{ if(paneKind(sname,pn)) return; ctx.strokeStyle=pl.color||'#f5c518'; ctx.lineWidth=pl.width||1.4; ctx.fillStyle=pl.color||'#f5c518'; if(pl.style==='circles'||pl.style==='cross'){ vis.forEach((_,i)=>{ let gi=s+i; let v=pl.values[gi]; if(v==null) return; let x=X(i), y=Y(v); ctx.beginPath(); if(pl.style==='circles'){ ctx.arc(x,y,3,0,Math.PI*2); ctx.fill(); } else { ctx.moveTo(x-4,y); ctx.lineTo(x+4,y); ctx.moveTo(x,y-4); ctx.lineTo(x,y+4); ctx.stroke(); } }); } else { ctx.beginPath(); vis.forEach((_,i)=>{ let gi=s+i; let v=pl.values[gi]; if(v==null) return; let x=X(i), y=Y(v); if(i==0||pl.values[gi-1]==null) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke(); } ctx.fillText(sname+':'+pn,6,16+ni*14); });
  // tables: draw first table_obj as top-right overlay, plus legacy tables
  let _tbl=(sobj.table_objs||[])[0]; if(_tbl){ let rows=[]; Object.entries(_tbl.cells||{}).sort((a,b)=>{ let [ac,ar]=a[0].split(',').map(Number); let [bc,br]=b[0].split(',').map(Number); return ar-br||ac-bc; }).forEach(([k,cell])=>{ let [cc,rr]=k.split(',').map(Number); if(!rows[rr]) rows[rr]=[]; rows[rr][cc]=cell.text; }); let _y=30, _x=chartW-220; ctx.fillStyle='rgba(0,0,0,0.75)'; ctx.fillRect(_x,_y,210,rows.length*16+8); ctx.font='11px system-ui'; rows.forEach((r,ri)=>{ ctx.fillStyle='#fff'; ctx.fillText((r[0]||'')+' : '+(r[1]||''),_x+8,_y+16+ri*16); }); }
  else if((sobj.tables||[]).length){ let _rows=sobj.tables[0].rows||[]; let _y=30, _x=chartW-220; ctx.fillStyle='rgba(0,0,0,0.75)'; ctx.fillRect(_x,_y,210,_rows.length*16+8); ctx.font='11px system-ui'; _rows.forEach((r,ri)=>{ ctx.fillStyle='#fff'; ctx.fillText((r[0]||'')+' : '+(r[1]||''),_x+8,_y+16+ri*16); }); }
 });
 let _toDraw={}; Object.entries(customPlots).forEach(([pn,pl])=>{ if(paneKind('',pn)) return; _toDraw['Preview:'+pn]=pl; });
 if(Object.keys(_toDraw).length){Object.entries(_toDraw).forEach(([name,pl],ni)=>{ctx.strokeStyle=pl.color||'#f5c518';ctx.lineWidth=1.4;ctx.beginPath();vis.forEach((_,i)=>{let gi=s+i;let v=pl.values[gi];if(v==null)return;let x=X(i),y=Y(v);if(i==0||pl.values[gi-1]==null)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke();if(window.csStatusIndTitles!==false){ctx.fillStyle=pl.color||'#f5c518';ctx.fillText(name,6,16+ni*14);}});}
 // Chart Types (Top Toolbar): Candles / Bars / Line / Area / Heikin Ashi / Renko-approx
 let _ct=window.chartType||'candles';
 if(_ct==='line'||_ct==='area'){ ctx.strokeStyle='#2962ff'; ctx.lineWidth=1.6; ctx.beginPath(); vis.forEach((k,i)=>{ let x=X(i), y=Y(k.close); if(i==0) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke(); if(_ct==='area'){ ctx.lineTo(X(vis.length-1),chartH); ctx.lineTo(X(0),chartH); ctx.closePath(); ctx.fillStyle='rgba(41,98,255,0.15)'; ctx.fill(); } }
 else if(_ct==='bars'){ vis.forEach((k,i)=>{ let x=X(i), bw=Math.max(4,chartW/_bwDenom*0.7); let col=k.close>=k.open?'#089981':'#f23645'; ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x-bw/2,Y(k.open)); ctx.lineTo(x,Y(k.open)); ctx.moveTo(x,Y(k.high)); ctx.lineTo(x,Y(k.low)); ctx.moveTo(x,Y(k.close)); ctx.lineTo(x+bw/2,Y(k.close)); ctx.stroke(); }); }
 else if(_ct==='heikin'||_ct==='renko'){ let _ha=[]; vis.forEach((k,i)=>{ let prev=_ha[i-1]; let hc=(k.open+k.high+k.low+k.close)/4; let ho=prev?(prev.open+prev.close)/2:k.open; let hh=Math.max(k.high,ho,hc), ll=Math.min(k.low,ho,hc); _ha.push({open:ho,high:hh,low:ll,close:hc}); }); _ha.forEach((k,i)=>{ let x=X(i), bw=Math.max(2,chartW/_bwDenom*0.7); ctx.strokeStyle=k.close>=k.open?'#089981':'#f23645'; ctx.beginPath(); ctx.moveTo(x,Y(k.high)); ctx.lineTo(x,Y(k.low)); ctx.stroke(); ctx.fillStyle=ctx.strokeStyle; ctx.fillRect(x-bw/2,Y(Math.max(k.open,k.close)),bw,Math.max(1.5,Math.abs(Y(k.open)-Y(k.close)))); }); }
 else { vis.forEach((k,i)=>{let x=X(i),bw=Math.max(2,chartW/_bwDenom*0.7);
let _up=(window.csPrevClose)?(k.close>=(vis[i-1]?vis[i-1].close:k.open)):(k.close>=k.open);
let _body=_up?(window.chartUp||'#0e9a84'):(window.chartDown||'#e5484d');
if(window.csWickOn!==false){ let _wick=_up?(window.csWickUp||_body):(window.csWickDown||_body); ctx.strokeStyle=_wick; ctx.beginPath();ctx.moveTo(x,Y(k.high));ctx.lineTo(x,Y(k.low));ctx.stroke(); }
let _yTop=Y(Math.max(k.open,k.close)), _h=Math.max(1.5,Math.abs(Y(k.open)-Y(k.close)));
ctx.fillStyle=_body; ctx.fillRect(x-bw/2,_yTop,bw,_h);
if(window.csBorderOn!==false){ let _bd=_up?(window.csBorderUp||_body):(window.csBorderDown||_body); ctx.strokeStyle=_bd; ctx.strokeRect(x-bw/2,_yTop,bw,_h); }
}); }
 if($('showBOS').checked){let sw=swings(candles);ctx.font='bold 10px system-ui';sw.highs.forEach(idx=>{if(idx>=s&&idx<e){let _x=X(idx-s), /* v41: label centered on its bar */_y=Y(candles[idx].high)-12;ctx.fillStyle='rgba(0,0,0,0.65)';ctx.fillRect(_x-14,_y-10,28,13);ctx.fillStyle='#f5c518';ctx.fillText('BOS',_x-11,_y);}});sw.lows.forEach(idx=>{if(idx>=s&&idx<e){let _x=X(idx-s), /* v41: label centered on its bar */_y=Y(candles[idx].low)+22;ctx.fillStyle='rgba(0,0,0,0.65)';ctx.fillRect(_x-14,_y-10,28,13);ctx.fillStyle='#2962ff';ctx.fillText('BOS',_x-11,_y);}});}
 // v23: live preview - render the in-progress drag through drawDrawings, then remove it (never saved, never persisted)
 let _previewPushed=false;
 if(previewPt && drawStart && !dragMode && !MULTI_POINTS[activeTool] && !['brush','highlighter','zoom','select','cross','dot','arrowCursor','demo','eraser','text','priceNote','pin','callout','tableDraw','emoji'].includes(activeTool)){
   let _pts=[{i:drawStart.idx,p:drawStart.price},{i:previewPt.idx,p:previewPt.price}];
   if(activeTool==='longPos'||activeTool==='shortPos'){ _pts.push({i:previewPt.idx,p:2*drawStart.price-previewPt.price}); /* provisional TP mirrored across Entry = 1:1 preview until the real TP click */ }
   drawings.push({id:-1,type:activeTool,points:_pts,i1:_pts[0].i,p1:_pts[0].p,i2:_pts[_pts.length-1].i,p2:_pts[_pts.length-1].p,text:'',color:drawColor(),width:drawWidth(),extend:drawExtend(),style:drawStyle()});
   _previewPushed=true;
 }
 drawDrawings(ctx, X, Y, chartW, chartH);
 if(_previewPushed) drawings.pop();
 if(previewPt && drawStart && activeTool==='zoom'){ ctx.strokeStyle='#fff'; ctx.setLineDash([4,3]); ctx.strokeRect(Math.min(X(drawStart.idx-view.start),X(previewPt.idx-view.start)),Math.min(Y(drawStart.price),Y(previewPt.price)),Math.abs(X(previewPt.idx-view.start)-X(drawStart.idx-view.start)),Math.abs(Y(previewPt.price)-Y(drawStart.price))); ctx.setLineDash([]); }
 if(window.csCrosshair!==false&&!['arrowCursor','eraser','demo'].includes(activeTool)&&mouse.x>=0&&mouse.x<chartW){ctx.strokeStyle='rgba(209,212,220,.4)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(mouse.x,0);ctx.lineTo(mouse.x,chartH);ctx.stroke();ctx.beginPath();ctx.moveTo(0,mouse.y);ctx.lineTo(chartW,mouse.y);ctx.stroke();ctx.setLineDash([]);}
 if(mouse.x>=0&&mouse.x<chartW&&activeTool==='dot'){ctx.fillStyle='#e5e7eb';ctx.beginPath();ctx.arc(mouse.x,mouse.y,3.5,0,Math.PI*2);ctx.fill();}
 if(mouse.x>=0&&mouse.x<chartW&&activeTool==='demo'){ctx.strokeStyle='#2962ff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(mouse.x,mouse.y,18,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#2962ff';ctx.beginPath();ctx.arc(mouse.x,mouse.y,3,0,Math.PI*2);ctx.fill();}
// v34: chart-settings overlays - watermark, last-price line, countdown, alert lines
(function(){ let _p=window.csPrecision??2;
if(window.csWatermark){ ctx.save(); ctx.globalAlpha=0.07; ctx.font='bold 52px system-ui'; ctx.textAlign='center'; ctx.fillStyle='#ffffff'; ctx.fillText(sym(), chartW/2, chartH/2); ctx.restore(); ctx.textAlign='left'; }
if(vis.length){ let _lp=vis[vis.length-1].close;
  if(window.csLastPrice!==false){ ctx.save(); ctx.setLineDash([6,4]); ctx.strokeStyle='rgba(209,212,220,.55)'; ctx.beginPath(); ctx.moveTo(0,Y(_lp)); ctx.lineTo(chartW,Y(_lp)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='rgba(11,14,20,.85)'; ctx.fillRect(chartW, Y(_lp)-9, priceW, 18); ctx.fillStyle='#d1d4dc'; ctx.font=(window.csAxisSize||10)+'px system-ui'; ctx.fillText(_lp.toFixed(_p), chartW+7, Y(_lp)+3); ctx.restore(); }
  if(window.csCountdown!==false){ let _clk=candleClock(); if(_clk.remain>=0){ let _cd; if(_clk.remain>=86400){ let _dd=Math.floor(_clk.remain/86400), _hh2=Math.floor((_clk.remain%86400)/3600); _cd=_dd+'d '+String(_hh2).padStart(2,'0')+'h'; } else { let _hh=Math.floor(_clk.remain/3600), _mm=Math.floor((_clk.remain%3600)/60), _ss=_clk.remain%60; _cd=(_hh>0?String(_hh).padStart(2,'0')+':':'')+String(_mm).padStart(2,'0')+':'+String(_ss).padStart(2,'0'); } let _cdY=Math.min(Y(_lp)+18, chartH-6); ctx.save(); ctx.fillStyle='rgba(0,0,0,.55)'; ctx.fillRect(chartW, _cdY-10, priceW, 16); ctx.fillStyle='#f5c518'; ctx.font='bold 11px system-ui'; ctx.fillText(_cd, chartW+7, _cdY+2); ctx.restore(); } }
}
if(window.csAlertLines!==false && typeof alertsList!=='undefined'){ alertsList.forEach(a=>{ let _s=(a.symbol||a.symb||'').toUpperCase(); if(_s!==sym()) return; if(a.price==null||!isFinite(a.price)) return; let _y=Y(a.price); if(_y<0||_y>chartH) return; ctx.save(); ctx.setLineDash([6,4]); ctx.strokeStyle='#f5c518'; ctx.beginPath(); ctx.moveTo(0,_y); ctx.lineTo(chartW,_y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='#f5c518'; ctx.font='10px system-ui'; ctx.fillText('Alert '+a.price, 8, _y-4); ctx.restore(); }); }
})();
 if(!_panes.RSI&&!_panes.MACD&&!_panes.ATR){ ctx.fillStyle='#6d7486';ctx.font='10px system-ui';for(let i=0;i<vis.length;i+=Math.max(1,Math.floor(vis.length/6))){let d=new Date(vis[i].time*1000);ctx.fillText(d.toLocaleDateString()+' '+d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),X(i),h-6);} }
 $('chartInfo').innerHTML=(function(){ let _lb=vis[vis.length-1]; let _p=window.csPrecision??2; let _parts=[];
if(window.csStatusTitle!==false) _parts.push('<b>'+sym()+'</b>');
_parts.push(tfLabel(tf()));
if(window.csStatusOHLC!==false&&_lb) _parts.push('O '+_lb.open.toFixed(_p)+' H '+_lb.high.toFixed(_p)+' L '+_lb.low.toFixed(_p)+' C '+_lb.close.toFixed(_p));
if(window.csStatusChange&&_lb&&vis.length>1){ let _pc=vis[vis.length-2].close; let _ch=(_lb.close-_pc)/_pc*100; _parts.push((_ch>=0?'+':'')+_ch.toFixed(2)+'%'); }
if(window.csStatusVolume&&_lb&&_lb.volume!=null) _parts.push('Vol '+_lb.volume);
_parts.push('<span style="color:#6d7486">· '+vis.length+' bars · last</span> <b>'+(_lb?_lb.close.toFixed(_p):'—')+'</b>');
return _parts.join(' · '); })();
 try{ if(typeof renderChartLegend==='function') renderChartLegend(vis); }catch(e){}
 drawIndicatorPanes();
}
let leftRegistry=[];
const LEFT_IND_DESC={EMA:'Overlay • EMA 50/200 on price',RSI:'Pane • RSI 14 momentum',ATR:'Pane • ATR 14 volatility',SMC_BOS:'Overlay • BOS/CHOCH',SMC_FVG:'Overlay • FVG gaps'};
const LEFT_CODE_MAP={
 EMA:`script "EMA 50/200" on chart\nfast = ema(close, 50)\nslow = ema(close, 200)\nline(fast, color="#f5c518", name="EMA50")\nline(slow, color="#2962ff", name="EMA200")`,
 RSI:`script "RSI 14" on chart\nr = rsi(close, 14)\nline(r, color="#f5c518", name="RSI14")`,
 ATR:`script "ATR 14" on chart\na = atr(14)\nline(a, color="#2962ff", name="ATR14")`,
};
function leftSmcId(n){ return n==='SMC_BOS'?'showBOS':(n==='SMC_FVG'?'showFVG':null); }
function isIndAttached(n){ let sid=leftSmcId(n); if(sid) return $(sid).checked; return !!attachedScripts[n]; }
// ===== Chart legend 2026-12-09: Attached indicators live ON the chart, like reference screenshot =====
let _legendCollapsed=false;
function renderChartLegend(vis){
  let el=$('chartLegend'); if(!el) return;
  try{
    let names=[]; try{ names=Object.keys(attachedScripts||{}); }catch(e){ names=[]; }
    let smc=[]; try{ if($('showFVG') && $('showFVG').checked) smc.push('FVG'); if($('showOB') && $('showOB').checked) smc.push('OB'); if($('showBOS') && $('showBOS').checked) smc.push('BOS/CHOCH'); if($('showPD') && $('showPD').checked) smc.push('PD'); if($('showEMA') && $('showEMA').checked) smc.push('EMA'); }catch(e){}
    let total=names.length+smc.length;
    let last=null; try{ let _v=vis||candles||[]; if(_v.length) last=_v[_v.length-1]; }catch(e){}
    let volHtml=''; if(last && last.volume!=null){ let v=Number(last.volume); let vs=v>=1000000?(v/1000000).toFixed(2)+'M':(v>=1000?(v/1000).toFixed(2)+'K':v.toFixed(0)); volHtml='<div class="lgVol">Vol '+vs+'</div>'; }
    let head='<div class="lgHead" id="lgHead"><span>'+total+' indicator'+(total===1?'':'s')+'</span><span class="lgCount">'+(total?'':' - no script attached')+'</span><span style="margin-left:auto"><button id="lgHideAll" title="Hide / show all indicators">👁️</button><button id="lgCollapse" title="Collapse">'+(_legendCollapsed?'▸':'▾')+'</button></span></div>';
    if(_legendCollapsed){ el.innerHTML=volHtml+head; bindLegendHead(); return; }
    let rows='';
    names.forEach(n=>{
      let s=null; try{ s=attachedScripts[n]||{}; }catch(e){}
      let off=s && s.enabled===false;
      let vals=''; try{ let plots=s.plots||{}; let parts=[]; Object.keys(plots).forEach(pk=>{ let arr=plots[pk]; if(!Array.isArray(arr)) return; let v=null; for(let i=arr.length-1;i>=0;i--){ if(arr[i]!=null && isFinite(arr[i])){ v=Number(arr[i]); break; } } if(v!=null) parts.push(pk+' <b>'+v.toFixed(2)+'</b>'); }); vals=parts.join(' • '); if(!vals && s.zones) vals=(s.zones||[]).length+' zones'; }catch(e){}
      rows+='<div class="lgInd'+(off?' off':'')+'"><span class="lgEye" data-lg="toggle" data-n="'+String(n).replace(/"/g,'&quot;')+'" title="Hide / show">'+(off?'👁️‍🗨️':'👁️')+'</span><span class="lgName">'+String(n).replace(/</g,'&lt;')+'</span><span class="lgVals">'+vals+'</span><button data-lg="settings" data-n="'+String(n).replace(/"/g,'&quot;')+'" title="Settings">⚙️</button><button data-lg="detach" data-n="'+String(n).replace(/"/g,'&quot;')+'" title="Detach">✕</button></div>';
    });
    smc.forEach(n=>{ rows+='<div class="lgInd"><span class="lgEye">👁️</span><span class="lgName">'+n+'</span><span class="lgVals">Overlay</span></div>'; });
    let foot='<div class="lgFoot"><button id="lgDrawings" title="All Drawings">Drawings (<span id="lgDrawCount">0</span>)</button><button id="lgAddInd" title="Add indicator">+ Indicator</button></div>';
    el.innerHTML=volHtml+head+'<div class="lgBody">'+rows+'</div>'+foot;
    try{ let _dc=$('lgDrawCount'); if(_dc) _dc.textContent=String((typeof drawings!=='undefined'?drawings.length:0)); }catch(e){}
    bindLegendHead();
    el.querySelectorAll('[data-lg]').forEach(b=>{ b.onclick=(e)=>{ e.stopPropagation(); let n=b.dataset.n; let act=b.dataset.lg; if(act==='toggle'){ try{ attachedScripts[n].enabled=!attachedScripts[n].enabled; }catch(e){} renderAttached(); draw(); } else if(act==='detach'){ try{ delete attachedScripts[n]; }catch(e){} renderAttached(); draw(); } else if(act==='settings'){ try{ if(typeof openIndicatorSettings==='function') openIndicatorSettings(n); }catch(e){} } }; });
    let _ad=$('lgAddInd'); if(_ad) _ad.onclick=()=>{ try{ let _b=$('indDialogBtn'); if(_b) _b.click(); }catch(e){} };
    let _dr=$('lgDrawings'); if(_dr) _dr.onclick=()=>{ try{ if(typeof openDrawingsManager==='function') openDrawingsManager(); }catch(e){} };
  }catch(e){}
  function bindLegendHead(){ try{ let h=$('lgHead'); if(h) h.onclick=(e)=>{ if(e.target.closest('button')){ if(e.target.id==='lgCollapse'){ _legendCollapsed=!_legendCollapsed; renderChartLegend(vis); } else if(e.target.id==='lgHideAll'){ try{ Object.keys(attachedScripts||{}).forEach(k=>{ attachedScripts[k].enabled=!(attachedScripts[k].enabled!==false); }); }catch(e){} renderAttached(); draw(); } return; } _legendCollapsed=!_legendCollapsed; renderChartLegend(vis); }; }catch(e){} }
}
function renderLeftIndicators(reg){
 if(reg) leftRegistry=reg;
 if(!leftRegistry.length) return; if(!$('indList')) return; $('indList').innerHTML=leftRegistry.map(n=>{
   let attached=isIndAttached(n);
   return `<div style="display:flex;gap:4px;align-items:center;padding:4px 0;border-bottom:1px solid #2a2e39"><span style="flex:1"><b>${n}</b><br><span style="font-size:11px;color:#787b86">${LEFT_IND_DESC[n]||'Overlay'}</span></span><button data-ind="${n}" style="padding:3px 8px" class="${attached?'':'primary'}">${attached?'✓ Added':'＋ Add'}</button></div>`;
 }).join('') || '<div style="color:#787b86">No indicators</div>';
 document.querySelectorAll('#indList button[data-ind]').forEach(b=>b.onclick=()=>toggleLeftIndicator(b.dataset.ind));
}
async function toggleLeftIndicator(n){
  let sid=leftSmcId(n);
  if(sid){ $(sid).checked=!$(sid).checked; draw(); renderLeftIndicators(); log('Indicator '+n+' '+($(sid).checked?'added':'removed')); saveGlobalsToActiveTab(); return; }
  if(isIndAttached(n)){
    delete attachedScripts[n];
    renderAttached(); draw(); renderLeftIndicators(); log('Removed indicator '+n); saveGlobalsToActiveTab(); return;
  }
  let code=LEFT_CODE_MAP[n]||`script "${n}" on chart\nline(ema(close, 14), color="#2962ff", name="${n}")`;
  try{
    let r=await (await fetch(API+'/indicators/seescript-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n,code,symbol:sym(),timeframe:tf(),account_id:acc()})})).json();
    if(r.ok){ attachScript(n,r); renderLeftIndicators(); log('Indicator '+n+' added to chart'); } else { log('Indicator '+n+' failed: '+(r.error||'unknown')); if($('seescriptOut')) $('seescriptOut').textContent='Indicator error: '+r.error; }
  }catch(e){ log('Indicator '+n+' fetch failed: '+e.message); if($('seescriptOut')) $('seescriptOut').textContent='Indicator fetch error: '+e.message; }
}

