// ChartSee v42 - 02-live.js (file 2 of 8). Live WS stream, tick -> forming-bar upsert, HTTP fallback poller, shared state (candles/view/drawings).
// ---- v35 live stream: subscribe to /ws/stream, upsert the last bar from ticks ----
let liveWS=null, liveRetry=1000, liveFails=0, liveEverConnected=false, liveDrawPending=false, lastLiveTickAt=0, liveFallbackActive=false; // v39: fallback watches lastLiveTickAt
// v42: DELETED duplicate tfSeconds() - two definitions existed and the second one (04-core.js) overwrote this one,
// so every no-arg call (live tick bucketing, indexToTime) always got 900 (15m) regardless of TF. One tfSeconds() now
// lives in 04-core.js and defaults to tf() when no argument is given.
function liveSymbols(){ const s=new Set(); try{ if(typeof sym==='function'&&sym()) s.add(sym()); }catch(e){} try{ document.querySelectorAll('#watchlist .sym').forEach(el=>{ if(el.dataset&&el.dataset.n) s.add(el.dataset.n); }); }catch(e){} if(!s.size) s.add('XAUUSD'); return [...s]; }
function liveConnect(){
  if(liveWS&&(liveWS.readyState===0||liveWS.readyState===1)) return;
  let _u=API.replace(/^http/i,'ws')+'/ws/stream?symbols='+encodeURIComponent(liveSymbols().join(','))+'&account_id='+encodeURIComponent((typeof acc==='function'?acc():'xm'));
  const _tok=csToken(); if(_tok) _u+='&token='+encodeURIComponent(_tok);
  try{ liveWS=new WebSocket(_u); }catch(e){ liveWS=null; return; }
  liveWS.onopen=()=>{ liveRetry=1000; liveFails=0; liveEverConnected=true; };
  liveWS.onmessage=e=>{ try{ liveOnTick(JSON.parse(e.data)); }catch(err){} };
  liveWS.onclose=()=>{
    liveWS=null;
    if(liveEverConnected||liveFails<5){ liveFails++; if(!document.hidden) setTimeout(liveConnect,liveRetry); liveRetry=Math.min(15000,liveRetry*2); }
    else { try{ log('Live stream unavailable - HTTP fallback polling /tick every 2s'); }catch(e){} }
  };
  liveWS.onerror=()=>{ try{ liveWS.close(); }catch(e){} };
}
function liveResubscribe(){
  if(liveWS&&liveWS.readyState===1){ try{ liveWS.send(JSON.stringify({type:'subscribe',account_id:(typeof acc==='function'?acc():'xm'),symbols:liveSymbols()})); }catch(e){} }
  else liveConnect();
}
function liveOnTick(j){
  if(!j||j.type!=='tick'||!j.data||j.data.bid==null) return;
  const d=j.data, sName=String(j.symbol||d.symbol||'').toUpperCase();
  try{ const row=document.querySelector('#watchlist .sym[data-n="'+sName+'"]'); if(row){ const pr=row.querySelector('.symPrice'); if(pr) pr.textContent=Number(d.bid).toFixed(2); } }catch(e){}
  // v42-timer-fix: calibrate the BROKER SERVER clock offset from EVERY tick (any symbol - the offset is broker-global, not per-symbol).
  // Candle times are MT5 SERVER time (broker timezone, e.g. XM = UTC+2), but Date.now() is UTC. Without this, candleClock()
  // compares server-time bars to a UTC clock and is off by ~2h, so its guard blanks the timer (00:00) on every TF.
  // Recalibrated on every tick, so an account switch or DST change is picked up within a tick.
  if(d.time!=null){ const _tt=Number(d.time); if(isFinite(_tt)&&_tt>0){ const _off=_tt-Date.now()/1000; if(_off>=-43200&&_off<=50400) window._csServerOffset=_off; } } // sanity: broker offsets are -12h..+14h; outside that = stale/bad tick, ignore.
  if(sName!==sym()||replayMode) return; // live ticks never move a replay
  lastLiveTickAt=Date.now(); if(liveFallbackActive){ liveFallbackActive=false; try{ log('Live WS resumed - back to streaming ticks'); }catch(e){} }
  if(!candles.length) return;
  const bid=Number(d.bid), tSec=tfSeconds(), last=candles[candles.length-1];
  if(!last||!isFinite(bid)) return;
  // New bar only for intraday TFs (D1/W1/MN1 buckets depend on broker day start - never guess them, let loadAll roll them over)
  if(tSec<86400 && d.time!=null){
    const bucket=Math.floor(Number(d.time)/tSec)*tSec;
    if(bucket>last.time){ candles.push({time:bucket,open:bid,high:bid,low:bid,close:bid,volume:0}); }
    else if(bucket<last.time){ return; } // stale tick - ignore
  }
  const cur=candles[candles.length-1];
  cur.close=bid; if(bid>cur.high) cur.high=bid; if(bid<cur.low) cur.low=bid;
  if(!liveDrawPending){ liveDrawPending=true; setTimeout(()=>{ liveDrawPending=false; try{ draw(); }catch(e){} },250); }
}
// v39: REAL polling fallback - the old 'using 15s polling' log was a lie, no poller existed, so a dead WS froze the chart.
// If no WS tick for the active symbol in 1.5s, poll /tick over HTTP every 2s. WS healthy => this never fires.
setInterval(async ()=>{ try{
  if(replayMode || !candles.length) return;
  if(Date.now()-lastLiveTickAt < 1500) return; // WS is delivering - do not double-poll
  const r=await (await fetch(API+'/tick?symbol='+encodeURIComponent(sym())+'&account_id='+acc())).json();
  if(r && r.bid!=null){
    if(!liveFallbackActive){ liveFallbackActive=true; try{ log('Live WS silent - HTTP fallback polling /tick every 2s'); }catch(e){} }
    liveOnTick({type:'tick', symbol: sym(), data: r});
  }
}catch(e){} }, 2000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) liveResubscribe(); });
// PERMANENT FIX 2026-12-09: error handlers NEVER touch chartInfo and NEVER set
// logPanel.textContent (that wiped logPanelHead + logBody + buttons). They only
// prepend one line to #logBody. chartInfo is owned ONLY by draw().
window.addEventListener('error',e=>{ try{ let b=document.getElementById('logBody'); if(b) b.textContent='JS ERROR: '+(e.message||e.error)+'\n'+b.textContent; }catch(_){} });
window.addEventListener('unhandledrejection',e=>{ try{ let b=document.getElementById('logBody'); if(b) b.textContent='PROMISE ERROR: '+((e.reason&&e.reason.message)||e.reason)+'\n'+b.textContent; }catch(_){} }); 

// $ is defined in 01-Api.js - do NOT redeclare it here (would throw 'already declared').
const CHART_DEFAULTS={bg:'#0b0e14',up:'#0e9a84',down:'#e5484d',grid:true,scale:'normal'};
// Task 1 fix: declare shared globals once. Previously candles/view/drawings/customPlots/attachedScripts were implicit globals, so startup `if(!candles.length)` threw ReferenceError when no tab had assigned them yet.
let candles=[], view={start:0,end:0}, drawings=[], customPlots={}, attachedScripts={};

