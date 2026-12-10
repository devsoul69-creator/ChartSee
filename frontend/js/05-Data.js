// ChartSee v42 - 05-data.js (file 5 of 8). Data: loadAll, symbol search, watchlist, order ticket, indicator scripts.
// PERMANENT FIX 2026-12-09 - WL TDZ: WL_DEFAULTS / WL_KEY are declared HERE at the TOP,
// before ANY function that uses them. Old code declared them at line ~186, after
// symWatchlistBrokerNames()/symDialogRender() which call wlFavorites(). When files were
// mixed (old + new copied to different folders) or a call ran during evaluation, JS threw
// "Cannot access 'WL_DEFAULTS' before initialization" and the whole watchlist died.
// Declaring at the top makes TDZ impossible. wlFavorites() also has a hardcoded fallback.
const WL_DEFAULTS=['XAUUSD','EURUSD','GBPUSD','USDJPY'];
const WL_KEY='chartsee_watchlist';
// Fallback if 01-Api.js was not copied (mixed old/new files) - never let wiring abort.
if(typeof bindProp==='undefined'){ var bindProp=function(id,prop,fn){ try{ let el=document.getElementById(id); if(el) el[prop]=fn; return el; }catch(e){ return null; } }; }
if(typeof onSafe==='undefined'){ var onSafe=function(id,ev,fn){ try{ let el=document.getElementById(id); if(el) el.addEventListener(ev,fn); return el; }catch(e){ return null; } }; }
async function loadAll(){
  try{
    let _loadTabId=activeTabId; // v42: the tab this load belongs to - if the user switches tabs mid-load, do not save these candles to the new tab.
    liveResubscribe(); // v35: WS follows the active tab
    const h=await (await fetch(API+'/health')).json();$('health').textContent='Backend • '+h.mode; $('health').className='statusText ok'; var _hd=$('healthDot'); if(_hd){ _hd.className='statusDot ok'; _hd.title='Backend OK • '+h.mode+' • '+new Date(h.time*1000).toLocaleTimeString(); } $('health').title='Backend OK • '+h.mode+' • '+new Date(h.time*1000).toLocaleTimeString();
    let _live=(h.mode==='live' && (h.live_unlocked&&h.live_unlocked[acc()])); window._modeLabel=_live?'LIVE • REAL MONEY':(h.mode==='live'?'LIVE LOCKED • ENTER PIN':'DEMO • PAPER ONLY');
    const a=await (await fetch(API+'/account?account_id='+acc())).json();updateAccountUI(a);
    const t=await (await fetch(API+'/tick?symbol='+encodeURIComponent(sym())+'&account_id='+acc())).json();
    if(t.error){log('Tick error '+sym()+': '+t.hint);} 
    // v42-htf-timer: HTF does not need 5000 bars - the chart shows ~120, indicators need a few hundred.
    // 5000 D1 bars = 13 years of history is what made HTF switches take 30s+. Scale the count so the
    // time span stays ~52 days (5000 x M15) with a 500-bar floor. Infinite scroll still loads older bars.
    let _cnt=Math.min(5000,Math.max(500,Math.round(4500000/tfSeconds())));
    let cs=await (await fetch(API+'/candles?symbol='+encodeURIComponent(sym())+'&timeframe='+tf()+'&count='+_cnt+'&account_id='+acc())).json();
    let arr=Array.isArray(cs)?cs:(cs.candles||cs.data||[]);
    // BUG FIX 2026-12-09: BTCUSD# on HFM showed "No candles" even though HFM has #BTCUSD.
    // Old code only tried sym+'#' when sym did NOT end with '#'. So BTCUSD# never retried, and it never tried '#'+base (HFM prefix) or XAUUSD <-> GOLD#.
    // Fix: try every broker variant in order, then keep the one that worked and rename the tab to it.
    if(!arr.length){
      let _orig=sym(); let _base=_orig.replace(/^#+|#+$/g,'').toUpperCase();
      let _variants=[_orig, _base, _base+'#', '#'+_base];
      if(_base==='XAUUSD') _variants.push('GOLD#','GOLD');
      if(_base==='GOLD') _variants.push('XAUUSD','XAUUSD#');
      _variants=[...new Set(_variants)].filter(v=>v && v!==_orig);
      for(let _v of _variants){
        try{ log('No candles for '+_orig+' — retrying as '+_v+' (broker symbol)'); const _cs2=await (await fetch(API+'/candles?symbol='+encodeURIComponent(_v)+'&timeframe='+tf()+'&count='+_cnt+'&account_id='+acc())).json(); let _arr2=Array.isArray(_cs2)?_cs2:(_cs2.candles||_cs2.data||[]); if(_arr2.length){ arr=_arr2; log('Found '+_arr2.length+' candles as '+_v+' — showing '+_orig+' as '+_v+' on this account'); try{ if($('symbol')) $('symbol').value=_v; let _tab=getActiveTabState(); if(_tab) _tab.symbol=_v; }catch(e){} break; } }catch(e){ log('Retry '+_v+' failed: '+e.message); }
      }
    }
    if(!arr.length){log('No candles '+sym()+' — broker name may be '+sym()+'#');const sr=await (await fetch(API+'/symbols?search='+sym().replace('#','').slice(0,4)+'&account_id='+acc())).json();log('Symbols: '+JSON.stringify(sr).slice(0,300));}
    // Keep the user's zoom/pan across the 15s auto-refresh; only reset on symbol/TF/account change.
    let _viewKey=sym()+'|'+tf()+'|'+acc(); let _hadCandles=!!candles.length;
    candles=arr; window._candlesForTf=tf(); // v42-htf-timer: the timer gates on this, not on _tfLoading
    if(!_hadCandles || window._viewKey!==_viewKey){ view={start:Math.max(0,arr.length-120),end:arr.length}; window._viewKey=_viewKey; resolveBrokerSymbol(); }
    loadDrawings();draw();
    const pos=await (await fetch(API+'/positions?account_id='+acc())).json();let list=Array.isArray(pos)?pos:(pos.positions||[]);
    $('posBody').innerHTML=list.length?list.map(p=>`<tr><td>${p.ticket||''}</td><td>${p.symbol}</td><td>${p.type||p.side||''}</td><td>${p.volume}</td><td>${(p.profit??'').toString().slice(0,7)}</td></tr>`).join(''):'<tr><td colspan="5">No positions</td></tr>';
    const inds=await (await fetch(API+'/indicators')).json();
    renderLeftIndicators(inds.registry||[]);
    if(activeTabId===_loadTabId) saveGlobalsToActiveTab(); window._tfLoading=false; renderChartTabs();
    loadWatchlist(); log('Refreshed '+sym()+' '+tf()+' candles='+arr.length);
  }catch(e){ window._tfLoading=false; log('Error: '+e.message);$('health').textContent='Backend offline'; $('health').className='statusText bad'; var _hd2=$('healthDot'); if(_hd2){ _hd2.className='statusDot bad'; _hd2.title='Backend offline - is python -m server.main running?'; } $('health').title='Backend error - is python -m server.main running? Check ChartSee-Dev-Start.bat / http://127.0.0.1:8000/health';}
}
// v42-broker: per-account last symbol. XM remembers GOLD#, HFM remembers XAUUSD -
// switching brokers restores THAT broker's last symbol instead of keeping the other broker's name.
function rememberSymbolForAccount(a,s){ try{ localStorage.setItem('chartsee_last_symbol_'+a,(s||'').trim().toUpperCase()); }catch(e){} }
function restoreSymbolForAccount(a){ try{ let _s=localStorage.getItem('chartsee_last_symbol_'+a); if(_s){ $('symbol').value=_s; return _s; } }catch(e){} return null; }
// v42-broker: show the broker's REAL symbol in the input (XAUUSD -> GOLD# on XM, XAUUSD on HFM).
// Backend /resolve does the mapping. Setting .value does not fire onchange, so no loop.
async function resolveBrokerSymbol(){ try{ const r=await (await fetch(API+'/resolve?symbol='+encodeURIComponent(sym())+'&account_id='+acc())).json(); if(r && r.broker_symbol && r.broker_symbol!==sym()){ log(sym()+' -> '+r.broker_symbol+' on '+acc().toUpperCase()); $('symbol').value=r.broker_symbol; rememberSymbolForAccount(acc(),r.broker_symbol); } }catch(e){} }
// v42-symdialog: full symbol search dialog (search + category tabs + description + broker).
// The dropdown was only name+bid, 30 rows, no categories. This is the picker:
// search matches symbol + description, categories filter client-side (one fetch of the
// broker's full list via /symbols?search=*), click = current chart, Shift+click = new tab,
// Ctrl+K opens it. The right column shows the broker (XMGlobal / HFM), not an exchange -
// ChartSee's source IS the broker.
let _symAll=[], _symAllAcct='', _symCat='All', _symSel=0;
const SYM_CATS=['All','Watchlist','Forex','Crypto','Metals','Indices','Commodities','Stocks'];
function symCategory(name, desc){
  // Split into base + quote first (strip broker suffixes like # / .pro), so USDCHF
  // is base USD + quote CHF (Forex), not a false "USDC" crypto prefix match.
  let _raw=(name||'').toUpperCase().replace(/#$/,'').replace(/\.(PRO|R|A|B|E|C|M)$/,'');
  let _clean=_raw.replace(/[^A-Z0-9]/g,''); // keep digits: US30/NAS100 need them for the Indices match
  let d=(desc||'').toUpperCase();
  let _cur=['EUR','GBP','USD','JPY','CHF','AUD','CAD','NZD','SEK','NOK','DKK','PLN','CZK','HUF','TRY','ZAR','MXN','SGD','HKD','CNH','INR','BRL','KRW','ILS','PHP','THB','IDR','MYR'];
  let _base=_clean, _quote='';
  if(_clean.length>=6 && _cur.includes(_clean.slice(-3))){ _quote=_clean.slice(-3); _base=_clean.slice(0,-3); }
  let _crypto=['BTC','ETH','SOL','USDT','USDC','XRP','DOGE','ADA','AVAX','LINK','DOT','LTC','BCH','BNB','TRX','NEAR','ATOM','MATIC','ARB','OP','PEPE','SHIB','TON','APT','SUI','TAO','KAS','FIL','ETC','XLM','HBAR','CRO','MKR','AAVE','UNI','ALGO','VET','ICP','RUNE','INJ','SEI','TIA','WIF','BONK','FLOKI','DASH','XMR','ZEC'];
  if(['XAU','XAG','XPT','XPD'].includes(_base) || /^(GOLD|SILVER|PLAT|PALL)/.test(_clean) || /GOLD|SILVER|PLATINUM|PALLADIUM/.test(d)) return 'Metals';
  if(_crypto.includes(_base) || /BITCOIN|ETHEREUM|SOLANA|CRYPTO|DOGECOIN|CARDANO|LITECOIN|RIPPLE|POLKADOT|CHAINLINK|USD COIN/.test(d)) return 'Crypto';
  if(/^(US30|US100|NAS100|USTEC|US500|SPX500|SPX|GER40|DE40|UK100|JP225|JPN225|AUS200|FRA40|EU50|STOXX|VIX|US2000|NAS|DOW)/.test(_clean) || /INDEX|DOW JONES|S&P|NASDAQ|FTSE|DAX|NIKKEI|STOXX/.test(d)) return 'Indices';
  if(/^(USOIL|UKOIL|WTI|BRENT|NGAS|NATGAS|XCU|COPPER|WHEAT|CORN|SOY|COFFEE|SUGAR|COCOA|COTTON)/.test(_clean) || /CRUDE|PETROLEUM|NATURAL GAS|COPPER|WHEAT|CORN|SOYBEAN|COFFEE|SUGAR|COCOA|COTTON|COMMODITY/.test(d)) return 'Commodities';
  let _stocks=['AAPL','MSFT','GOOGL','GOOG','AMZN','META','NVDA','TSLA','NFLX','AMD','INTC','BABA','JPM','V','MA','JNJ','WMT','PG','DIS','PYPL','ADBE','CRM','ORCL','UBER','ABNB','COIN','SHOP','SPOT','SQ','PLTR','NKE','XOM','CVX','BAC','T','VZ','MCD','COST','HD','LOW','SBUX','AVGO','QCOM','TXN','MU','AMAT','LRCX','KLAC','MRVL','SNOW','DDOG','CRWD','NET','ZS','PANW','FTNT'];
  if(/STOCK|ETF|SHARE|EQUITY|FUND ETP/.test(d) || /\./.test((name||'')) || _stocks.includes(_base)) return 'Stocks';
  if(_quote && _cur.includes(_base) && _cur.includes(_quote)) return 'Forex';
  return 'Other';
}
function symCatColor(cat){ return {Forex:'#2962ff',Crypto:'#f7931a',Metals:'#c9a227',Indices:'#0e9a84',Commodities:'#8d6e63',Stocks:'#26a69a',Other:'#787b86'}[cat]||'#787b86'; }
function symIconBase(name){ let _b=(name||'').replace(/[^A-Z]/g,'').slice(0,3); return _b || (name||'').slice(0,3); }
function symDesc(name, desc){
  if(desc && desc.trim()) return desc.trim();
  let _b=(name||'').replace(/[^A-Z]/g,'');
  if(_b.length===6 && symCategory(name,'')==='Forex') return _b.slice(0,3)+' / '+_b.slice(3);
  return name||'';
}
function symBrokerName(){ try{ let _t=$('account').selectedOptions[0]?.text||''; let _n=_t.split('•')[0].trim(); return _n || acc().toUpperCase(); }catch(e){ return acc().toUpperCase(); } }
function symResolveLoose(canon){
  let _c=(canon||'').toUpperCase();
  let _hit=_symAll.find(s=>s.name===_c); if(_hit) return _hit.name;
  if(_c==='XAUUSD'){ let _g=_symAll.find(s=>/^(GOLD#?|XAUUSD)$/i.test(s.name)); if(_g) return _g.name; }
  let _hit2=_symAll.find(s=>s.name.replace(/#|\.pro$/i,'')===_c); if(_hit2) return _hit2.name;
  return _c;
}
function symWatchlistBrokerNames(){
  let _names=[];
  try{ document.querySelectorAll('#watchlist .sym').forEach(el=>{ if(el.dataset&&el.dataset.n) _names.push(el.dataset.n); }); }catch(e){}
  if(_names.length) return _names;
  return wlFavorites().map(symResolveLoose);
}
function openSymDialog(q){
  let _d=$('symDialog'); if(!_d) return;
  /* STEP2-CORRECTED: Dialog opens with EXISTING symbol prefilled (e.g. Sugar), not typed. Set category from that symbol, not stale last category. Empty = New Tab = All. */
  if(q!=null && String(q).trim()!==''){
    try{ let _cat=symCategory(String(q).trim(),''); if(_cat && _cat!=='Other') _symCat=_cat; }catch(e){}
  } else {
    _symCat='All';
  }
  _d.classList.add('open'); _d.style.display='flex';
  /* Rebuild cats every open so active pill matches _symCat above (was only built once, so stale pill stayed). */
  $('symDialogCats').innerHTML=SYM_CATS.map(c=>'<button class="symCat'+(c===_symCat?' active':'')+'" data-c="'+c+'">'+c+'</button>').join('');
  document.querySelectorAll('#symDialogCats .symCat').forEach(b=>b.onclick=()=>{ _symCat=b.dataset.c; document.querySelectorAll('#symDialogCats .symCat').forEach(x=>x.classList.toggle('active',x===b)); _symSel=0; symDialogRender(); });
  if(q!=null) $('symDialogSearch').value=q;
  setTimeout(()=>{ try{ $('symDialogSearch').focus(); $('symDialogSearch').select(); }catch(e){} },30);
  if(_symAllAcct!==acc() || !_symAll.length) symDialogFetch(); else symDialogRender();
}
function closeSymDialog(){ let _d=$('symDialog'); if(_d){ _d.classList.remove('open'); _d.style.display='none'; } }
async function symDialogFetch(){
  $('symDialogList').innerHTML='<div style="padding:16px;color:#787b86">Loading '+acc().toUpperCase()+' symbols…</div>';
  try{
    const r=await (await fetch(API+'/symbols?search=*&account_id='+acc())).json();
    if(r && r.error){ $('symDialogList').innerHTML='<div style="padding:16px;color:#ff8b95">'+r.error+'</div>'; return; }
    let list=Array.isArray(r)?r:(r.symbols||[]);
    _symAll=list; _symAllAcct=acc(); _symSel=0; symDialogRender();
  }catch(e){ $('symDialogList').innerHTML='<div style="padding:16px;color:#ff8b95">Symbol search: '+e.message+'</div>'; }
}
function symDialogRender(){
  let _q=($('symDialogSearch').value||'').trim().toUpperCase();
  /* STEP2-Clear: Show red Clear when typing or category != All */
  try{ var _cl=$('symDialogClear'); if(_cl){ var _show=!!_q || (typeof _symCat!=='undefined' && _symCat!=='All'); _cl.style.display=_show?'':'none'; } }catch(e){}
  let _list=_symAll.slice();
  if(_symCat==='Watchlist'){ let _w=new Set(symWatchlistBrokerNames()); _list=_list.filter(s=>_w.has(s.name)); }
  else if(_symCat!=='All'){ _list=_list.filter(s=>symCategory(s.name,s.description)===_symCat); }
  if(_q){ _list=_list.filter(s=>(s.name||'').toUpperCase().includes(_q) || (s.description||'').toUpperCase().includes(_q)); }
  _list.sort((a,b)=>((b.visible?1:0)-(a.visible?1:0)) || (a.name||'').localeCompare(b.name||''));
  _symSel=Math.max(0,Math.min(_symSel,_list.length-1));
  let _broker=symBrokerName();
  if(!_list.length){ $('symDialogList').innerHTML='<div style="padding:16px;color:#787b86">No match on this broker</div>'; return; }
  $('symDialogList').innerHTML=_list.slice(0,200).map((s,i)=>{
    let _cat=symCategory(s.name,s.description);
    let _price=(s.bid!=null && s.bid!=='')? Number(s.bid).toLocaleString(undefined,{maximumFractionDigits:5}) : '';
    let _canon=wlCanonOfBroker(s.name);
    let _fav=wlIsFavorite(_canon);
    return '<div class="symRow'+(i===_symSel?' sel':'')+'" data-n="'+s.name+'"><span class="symIcon" style="background:'+symCatColor(_cat)+'">'+symIconBase(s.name)+'</span><div class="symRowMain"><div class="symRowName">'+s.name+'</div><div class="symRowDesc">'+symDesc(s.name,s.description).replace(/</g,'&lt;')+'</div></div><button class="symRowStar'+(_fav?'':' off')+'" data-canon="'+_canon+'" title="'+(_fav?'Remove from watchlist':'Add to watchlist')+'">'+(_fav?'★':'☆')+'</button><span class="symBadge">'+_cat.toUpperCase()+'</span><div class="symRowRight"><div class="symRowBroker">'+_broker+'</div><div class="symRowPrice">'+_price+'</div></div></div>';
  }).join('');
  document.querySelectorAll('#symDialogList .symRow').forEach((el,i)=>{ el.onclick=(e)=>{ _symSel=i; symDialogPick(el.dataset.n,e.shiftKey); }; });
  document.querySelectorAll('#symDialogList .symRowStar').forEach(b=>b.onclick=(e)=>{ e.stopPropagation(); let _c=b.dataset.canon; if(wlIsFavorite(_c)){ wlRemoveFavorite(_c); log('Removed from watchlist: '+_c); } else { wlAddFavorite(_c); log('Added to watchlist: '+_c); } symDialogRender(); loadWatchlist(); });
  let _selEl=document.querySelector('#symDialogList .symRow.sel'); if(_selEl) _selEl.scrollIntoView({block:'nearest'});
}
function symDialogPick(name, shift){
  closeSymDialog();
  rememberSymbolForAccount(acc(),name);
  // P6 Ctrl+K FIX: If active tab is a New Tab, convert THAT tab via openQuickChart. Old code set $('symbol') + loadAll() while tab.kind stayed 'newtab',
  // so landing page stayed visible and chart never appeared - looked like "not loading on new tab".
  // If Shift on a CHART tab, open in a NEW tab. If no Shift on a CHART tab, change symbol in THIS tab and KEEP indicators (old code wiped customPlots={}).
  let _cur=null; try{ _cur=getActiveTabState(); }catch(e){}
  if(_cur && _cur.kind==='newtab'){ openQuickChart(name); return; }
  if(shift){ openNewChartTab(name); return; }
  $('symbol').value=name; candles=[]; draw(); loadAll(); loadWatchlist(); updateActiveTabMeta();
}

// Toggles - all hidden until click
bindProp('wlAdd','onclick',()=>openSymDialog(''));
bindProp('orderToggle','onclick',()=>{let el=$('right'); if(!el) return; el.classList.toggle('open'); let _b=$('orderToggle'); if(_b) _b.textContent=el.classList.contains('open')?'📋 Hide Order':'📋 Order Ticket';});
bindProp('orderClose','onclick',()=>{let _r=$('right'); if(_r) _r.classList.remove('open'); let _b=$('orderToggle'); if(_b) _b.textContent='📋 Order Ticket';});
bindProp('seescriptToggle','onclick',()=>{let _s=$('seescriptPanel'); if(_s) _s.classList.toggle('open'); loadSeescriptList(); setTimeout(draw,50);});
bindProp('seescriptClose','onclick',()=>{let _s=$('seescriptPanel'); if(_s) _s.classList.remove('open'); setTimeout(draw,50);});
bindProp('logToggle','onclick',()=>{let el=$('logPanel'); if(!el) return; el.classList.toggle('open'); let _b=$('logToggle'); if(_b) _b.classList.toggle('active',el.classList.contains('open'));});
if($('logClear')) $('logClear').onclick=()=>{let b=$('logBody');if(b)b.textContent='';};
if($('logClose')) $('logClose').onclick=()=>{let el=$('logPanel');el.classList.remove('open');$('logToggle').classList.remove('active');};
$('account').onchange=()=>{ if($('account').value==='__manage__'){ let _pv=localStorage.getItem('chartsee_last_account')||''; if(_pv && $('account').querySelector('option[value="'+_pv+'"]')) $('account').value=_pv; else $('account').selectedIndex=0; openAccountsDialog(); return; } let _want=$('account').value; try{ let _s=getAppSettings(); if(_s.setAutoFill!==false) localStorage.setItem('chartsee_last_account', _want); }catch(e){} /* P6 PER-BROKER: Dropdown already changed to _want, so acc()==_want. Restore dropdown to OLD broker first, then call switchBackendAccount(_want) which saves OLD tabs under OLD key, POST /connect, loads NEW broker tabs (XM 1,4,6,23,33 / HFM 12,34,6). Old code did restoreSymbol+loadAll with NO /connect and NO tab switch, so same tabs showed on both brokers. */ let _old=window._chartseePrevAccount||localStorage.getItem('chartsee_last_account')||_want; try{ if($('account')) $('account').value=_old; }catch(e){} try{ window._chartseePrevAccount=_want; }catch(e){} switchBackendAccount(_want); };$('symbol').onchange=()=>{ let _cur3=null; try{ _cur3=getActiveTabState(); }catch(e){} if(_cur3 && _cur3.kind==='newtab'){ openQuickChart($('symbol').value); return; } rememberSymbolForAccount(acc(),$('symbol').value); candles=[]; draw(); loadAll(); loadWatchlist(); updateActiveTabMeta(); };
$('symbol').addEventListener('keydown',e=>{ if(e.key==='Enter'){ rememberSymbolForAccount(acc(),$('symbol').value); candles=[]; customPlots={}; draw(); loadAll(); loadWatchlist(); } });
document.querySelectorAll('#tfbar button').forEach(b=>b.onclick=()=>{window.customTfValue=''; if($('customTF')) $('customTF').value=''; document.querySelectorAll('#tfbar button').forEach(x=>x.classList.remove('active'));b.classList.add('active');view={start:Math.max(0,candles.length-120),end:candles.length};window._tfLoading=true; loadAll(); updateActiveTabMeta();});
$('magnetStrong').onchange=()=>{magnetMode=$('magnetStrong').checked?'strong':'off'; if(magnetMode==='strong') $('magnetWeak').checked=false; draw();};
$('magnetWeak').onchange=()=>{magnetMode=$('magnetWeak').checked?'weak':'off'; if(magnetMode==='weak') $('magnetStrong').checked=false; draw();};
// Symbol search: the toolbar input opens the full dialog (typing happens there).
/* HOTFIX 2026-12-10: symSearch was removed in top-bar redesign (now symbolBtn). Old code did $('symSearch').onclick on null -> threw, killed Close/Clear wiring below. Guard it. */
  if($('symSearch')){ $('symSearch').onclick=()=>{ openSymDialog($('symSearch').value); }; $('symSearch').addEventListener('keydown',e=>{ if(e.key==='Enter'){ openSymDialog($('symSearch').value); } }); }
  if($('symbolBtn')){ $('symbolBtn').onclick=()=>{ try{ let _cur=($('symbol')&&$('symbol').value)?$('symbol').value:(typeof sym==='function'?sym():''); openSymDialog(_cur||''); }catch(e){ openSymDialog(''); } }; }
// Dialog wiring + Ctrl+K
$('symDialogSearch').oninput=()=>{ _symSel=0; symDialogRender(); };
  /* STEP2-Clear: Clear text + reset category to All, so NZDUSD (Forex) is not stuck on Commodities filter */
  if($('symDialogClear')) $('symDialogClear').onclick=()=>{ try{ $('symDialogSearch').value=''; }catch(e){} _symCat='All'; try{ document.querySelectorAll('#symDialogCats .symCat').forEach(x=>x.classList.toggle('active',x.dataset.c==='All')); }catch(e){} _symSel=0; symDialogRender(); try{ $('symDialogSearch').focus(); }catch(e){} };
$('symDialogSearch').addEventListener('keydown',e=>{
  if(e.key==='Escape'){ closeSymDialog(); }
  else if(e.key==='ArrowDown'){ e.preventDefault(); _symSel++; symDialogRender(); }
  else if(e.key==='ArrowUp'){ e.preventDefault(); _symSel=Math.max(0,_symSel-1); symDialogRender(); }
  else if(e.key==='Enter'){ let _el=document.querySelector('#symDialogList .symRow.sel'); if(_el) symDialogPick(_el.dataset.n,e.shiftKey); }
});
if($('symDialogClose')) $('symDialogClose').onclick=closeSymDialog;
  /* STEP2: New Tab / Workspaces page - Search symbol button opens dialog empty + All */
  if($('newTabSymSearch')) $('newTabSymSearch').onclick=()=>{ try{ openSymDialog(''); }catch(e){} };
$('symDialog').addEventListener('click',e=>{ if(e.target===$('symDialog')) closeSymDialog(); });
document.addEventListener('keydown',e=>{ if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){ e.preventDefault(); if($('symDialog') && $('symDialog').classList.contains('open')) closeSymDialog(); else { /* STEP2-CORRECTED: symSearch was removed in top-bar redesign - use current symbol from hidden #symbol / sym(). New Tab = empty + All. Ctrl+K must always work, even on Workspaces page. */ let _cur=''; try{ _cur=($('symbol')&&$('symbol').value)?$('symbol').value:(typeof sym==='function'?sym():''); }catch(err){} openSymDialog(_cur||''); } } });
let side='BUY'; // v34: default side - was never declared, Place Order threw ReferenceError before BUY/SELL was clicked
$('sideBuy').onclick=()=>{side='BUY';log('Side BUY')};$('sideSell').onclick=()=>{side='SELL';log('Side SELL')};
$('connect').onclick=async()=>{const r=await (await fetch(API+'/connect?account_id='+acc(),{method:'POST'})).json();log('Connect: '+JSON.stringify(r));loadAll();};
$('kill').onclick=async()=>{const r=await (await fetch(API+'/safety/kill-switch?account_id='+acc(),{method:'POST'})).json();log('Kill: '+JSON.stringify(r));};
$('place').onclick=async()=>{const body={symbol:sym(),side,risk_pct:parseFloat($('riskPct').value),sl_pips:parseFloat($('slPips').value),tp1_pips:parseFloat($('tp1').value)||60,tp2_pips:parseFloat($('tp2').value)||80,pin:$('pin').value||null,account_id:acc()};const v=parseFloat($('vol').value);if(v)body.volume=v;const r=await (await fetch(API+'/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();$('orderOut').textContent=JSON.stringify(r,null,2);log('Order: '+JSON.stringify(r).slice(0,300));loadAll();};
['showFVG','showOB','showBOS','showPD','showEMA'].forEach(id=>$(id).onchange=()=>{ draw(); updateActiveTabMeta(); });
$('seescriptExample').onclick=async()=>{let r=await (await fetch(API+'/indicators/seelang-example')).json();$('seescriptCode').value=r.example;$('seescriptStatus').textContent='Example loaded';};
$('seescriptDocs').onclick=async()=>{let r=await (await fetch(API+'/indicators/seelang-example')).json();$('seescriptOut').textContent=JSON.stringify(r.docs,null,2);};
$('seescriptConvert').onclick=async()=>{let _code=$('seescriptCode').value; if((_code.includes('script "')||_code.includes("script '")) && !_code.includes('ta.') && !_code.includes('indicator(') && !_code.includes('//@version')){ $('seescriptStatus').textContent='Already SeeScript — no conversion needed'; return; } let r=await (await fetch(API+'/indicators/convert-legacy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:$('seescriptCode').value})})).json();if(r.ok){$('seescriptCode').value=r.seescript;$('seescriptStatus').textContent='Converted — please review';}};
$('seescriptRun').onclick=async()=>{try{let r=await (await fetch(API+'/indicators/seelang-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:$('seescriptName').value,code:$('seescriptCode').value,symbol:sym(),timeframe:tf(),account_id:acc()})})).json();if(!r.ok){$('seescriptOut').textContent='Error: '+r.error;return;}attachScript($('seescriptName').value||'Untitled', r);$('seescriptOut').textContent='OK Attached: '+Object.keys(r.plots||{}).join(', ')+' | zones '+(r.zones||[]).length+' | marks '+(r.shapes||[]).length+' | labels '+((r.labels||[]).length+(r.label_objs||[]).length)+' | tables '+((r.tables||[]).length+(r.table_objs||[]).length)+' | strategy '+(r.strategy?JSON.stringify(r.strategy):'—');}catch(e){$('seescriptOut').textContent='Fetch error: '+e.message}};
$('seescriptSave').onclick=async()=>{let r=await (await fetch(API+'/indicators/seelang-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:$('seescriptName').value,code:$('seescriptCode').value,category:$('seescriptCatSave')?.value||'My Scripts'})})).json();$('seescriptOut').textContent='Saved: '+r.name+' → %APPDATA%/ChartSee/scripts/'+r.name+'.see';$('seescriptStatus').textContent='Saved ✓ — see Library below';loadSeescriptList();};

// Watchlist - fixes crypto sidebar price not changing
// ---- Watchlist favorites: per-broker, canonical symbols ----
// Favorites are canonical instruments (XAUUSD, EURUSD...) keyed by account_id,
// so the same favorite resolves to GOLD# on XM and XAUUSD on HFM. The backend
// /watchlist call already takes account_id; the old code sent the same hardcoded
// 6 symbols for every broker, which is why SOL/BTC sat at --.
function wlCanonOfBroker(brokerSym){
  let s=String(brokerSym||'').toUpperCase().replace(/\.PRO$/,'').replace(/#$/,'');
  if(s==='GOLD') return 'XAUUSD';
  return s;
}
function wlGetAll(){
  try{ let _k=(typeof WL_KEY!=='undefined' && WL_KEY)?WL_KEY:'chartsee_watchlist'; let o=JSON.parse(localStorage.getItem(_k)||'null'); if(o&&typeof o==='object') return o; }catch(e){}
  return {};
}
function wlFavorites(){
  let _defs=(typeof WL_DEFAULTS!=='undefined' && Array.isArray(WL_DEFAULTS) && WL_DEFAULTS.length)?WL_DEFAULTS:['XAUUSD','EURUSD','GBPUSD','USDJPY'];
  let _key=(typeof WL_KEY!=='undefined' && WL_KEY)?WL_KEY:'chartsee_watchlist';
  let all=wlGetAll(); let a=acc();
  if(!Array.isArray(all[a])||!all[a].length){ all[a]=_defs.slice(); try{ localStorage.setItem(_key,JSON.stringify(all)); }catch(e){} }
  return all[a].slice();
}
function wlSetFavorites(list){
  let all=wlGetAll(); all[acc()]=list.slice();
  try{ localStorage.setItem(WL_KEY,JSON.stringify(all)); }catch(e){}
}
function wlAddFavorite(canon){
  canon=wlCanonOfBroker(canon); if(!canon) return false;
  let f=wlFavorites(); if(f.indexOf(canon)===-1){ f.push(canon); wlSetFavorites(f); return true; }
  return false;
}
function wlRemoveFavorite(canon){
  canon=wlCanonOfBroker(canon);
  wlSetFavorites(wlFavorites().filter(x=>x!==canon));
}
function wlIsFavorite(canon){ return wlFavorites().indexOf(wlCanonOfBroker(canon))!==-1; }
function wlBrokerLabel(){
  try{ let o=$('account'); if(o&&o.selectedOptions&&o.selectedOptions[0]) return o.selectedOptions[0].textContent.trim(); }catch(e){}
  return acc().toUpperCase();
}
// ---- Watchlist v2: Symbol | Last | Chg | Chg% grouped by category + selected-symbol detail card ----
const WL_GROUP_ORDER=['Forex','Metals','Indices','Crypto','Stocks'];
const WL_DESC={XAUUSD:'Gold Spot / U.S. Dollar',XAGUSD:'Silver Spot / U.S. Dollar',XPTUSD:'Platinum Spot / U.S. Dollar',XPDUSD:'Palladium Spot / U.S. Dollar',PALLADIUM:'Palladium',PLATINUM:'Platinum',GOLD:'Gold',SILVER:'Silver',EURUSD:'Euro / U.S. Dollar',GBPUSD:'British Pound / U.S. Dollar',USDJPY:'U.S. Dollar / Japanese Yen',USDCHF:'U.S. Dollar / Swiss Franc',AUDUSD:'Australian Dollar / U.S. Dollar',USDCAD:'U.S. Dollar / Canadian Dollar',NZDUSD:'New Zealand Dollar / U.S. Dollar',EURJPY:'Euro / Japanese Yen',GBPJPY:'British Pound / Japanese Yen',EURGBP:'Euro / British Pound',EURCHF:'Euro / Swiss Franc',EURAUD:'Euro / Australian Dollar',GBPCHF:'British Pound / Swiss Franc',AUDJPY:'Australian Dollar / Japanese Yen',BTCUSD:'Bitcoin / U.S. Dollar',ETHUSD:'Ethereum / U.S. Dollar',SOLUSD:'Solana / U.S. Dollar',XRPUSD:'Ripple / U.S. Dollar',DOGEUSD:'Dogecoin / U.S. Dollar',LTCUSD:'Litecoin / U.S. Dollar',US30:'US Wall St 30',US100:'US Tech 100',US500:'US SPX 500',USTEC:'US Tech 100',DE40:'Germany 40',UK100:'UK 100',JP225:'Japan 225',HK50:'Hong Kong 50',AU200:'Australia 200',EU50:'Euro 50',NVIDIA:'NVIDIA Corp',AAPL:'Apple Inc',MSFT:'Microsoft Corp',TSLA:'Tesla Inc',AMZN:'Amazon.com Inc',META:'Meta Platforms',GOOGL:'Alphabet Inc',AMD:'Advanced Micro Devices',NFLX:'Netflix Inc'};
function wlCat(canon){ let s=String(canon||'').toUpperCase().replace(/[#\s]/g,''); if(/^(XAU|XAG|XPT|XPD|GOLD|SILVER|PALLADIUM|PLATINUM)/.test(s)) return 'Metals'; if(/^(BTC|ETH|SOL|XRP|DOGE|LTC|ADA|DOT|AVAX|LINK|BNB|USDT|USDC)/.test(s)) return 'Crypto'; if(/^(US30|US100|US500|USTEC|NAS100|SPX500|DJ30|DE40|DAX40|UK100|FTSE100|JP225|NIKKEI|HK50|AU200|EU50|US2000)/.test(s)) return 'Indices'; if(/^[A-Z]{3}(USD|EUR|GBP|JPY|CHF|AUD|CAD|NZD|CNY|HKD|SGD|SEK|NOK|DKK|PLN|TRY|ZAR|MXN)$/.test(s)) return 'Forex'; return 'Stocks'; }
function wlDesc(canon){ let s=String(canon||''); let base=s.replace(/247$/,''); if(WL_DESC[base]) return WL_DESC[base]; if(WL_DESC[s]) return WL_DESC[s]; if(/^[A-Z]{6}$/.test(s)) return s.slice(0,3)+' / '+s.slice(3); return s.charAt(0).toUpperCase()+s.slice(1).toLowerCase(); }
let wlDayRefs={};
async function wlEnsureDayRefs(favs){ let now=Date.now(); let need=favs.filter(c=>{ let r=wlDayRefs[c]; return !r||(now-r.fetchedAt)>3600000; }); if(!need.length) return; await Promise.all(need.map(async c=>{ try{ let cs=await (await fetch(API+'/candles?symbol='+encodeURIComponent(c)+'&timeframe=D1&count=2&account_id='+acc())).json(); let arr=Array.isArray(cs)?cs:(cs.candles||cs.data||[]); if(arr.length>=2) wlDayRefs[c]={ref:Number(arr[arr.length-2].close),fetchedAt:now}; else if(arr.length===1) wlDayRefs[c]={ref:Number(arr[0].open),fetchedAt:now}; }catch(e){} })); }
function wlCollapsedGroups(){ try{ return JSON.parse(localStorage.getItem('chartsee_wl_groups')||'[]'); }catch(e){ return []; } }
function wlToggleGroup(cat){ let s=new Set(wlCollapsedGroups()); if(s.has(cat)) s.delete(cat); else s.add(cat); try{ localStorage.setItem('chartsee_wl_groups',JSON.stringify([...s])); }catch(e){} }
function wlChgHtml(last,ref){ if(ref==null||last==null) return '<span class="symChg flat">—</span><span class="symChgPct flat">—</span>'; let chg=last-ref, pct=ref?(chg/ref*100):0; let cls=chg>0?'up':(chg<0?'down':'flat'); let sgn=v=>(v>0?'+':''); return '<span class="symChg '+cls+'">'+sgn(chg)+chg.toFixed(2)+'</span><span class="symChgPct '+cls+'">'+sgn(pct)+pct.toFixed(2)+'%</span>'; }
async function wlRenderDetail(byCanon){ let det=$('wlDetail'); if(!det) return; let c=sym(); let x=byCanon[c]; let last=null, src=null; if(x){ last=x.bid!=null?x.bid:(x.price!=null?x.price:(x.last!=null?x.last:null)); src=x.source; } if(last==null){ try{ let t=await (await fetch(API+'/tick?symbol='+encodeURIComponent(c)+'&account_id='+acc())).json(); if(t&&t.bid!=null){ last=t.bid; src=t.source; } }catch(e){} if(last==null){ det.innerHTML=''; return; } await wlEnsureDayRefs([c]); } let ref=(wlDayRefs[c]||{}).ref; let chg=(ref!=null&&last!=null)?(last-ref):null; let pct=(chg!=null&&ref)?(chg/ref*100):null; let cls=chg==null?'flat':(chg>0?'up':(chg<0?'down':'flat')); let cur=(/^[A-Z]{6}$/.test(c)&&wlCat(c)==='Forex')?c.slice(3):'USD'; let status=(src==='ea')?'<span class="wlDetDot open"></span> Market open':'<span class="wlDetDot"></span> Market data'; det.innerHTML='<div class="wlDetName">'+wlDesc(c)+'</div><div class="wlDetCat">'+wlCat(c)+' • Cfd</div><div class="wlDetPrice '+cls+'">'+Number(last).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+' <span style="font-size:13px;font-weight:600;color:#787b86">'+cur+'</span></div><div class="wlDetChg '+cls+'">'+(chg==null?'—':((chg>0?'+':'')+chg.toFixed(2)+' &nbsp; '+((pct>0?'+':'')+pct.toFixed(2)+'%')))+'</div><div class="wlDetStatus">'+status+'</div>'; }
async function loadWatchlist(){
  try{
    let favs=wlFavorites();
    let brokerLabel=wlBrokerLabel();
    let wlB=$('wlBroker'); if(wlB) wlB.textContent=brokerLabel;
    let r=await (await fetch(API+'/watchlist?symbols='+encodeURIComponent(favs.join(','))+'&account_id='+acc())).json();
    if(r&&r.error){ $('watchlist').innerHTML='<div style="font-size:12px;color:#ff8b95;line-height:1.5">Watchlist error: '+String(r.error).replace(/</g,'&lt;')+'<br><button id="wlRetry" style="margin-top:6px">Retry</button></div>'; let b=$('wlRetry'); if(b) b.onclick=loadWatchlist; let det=$('wlDetail'); if(det) det.innerHTML=''; log('Watchlist error: '+r.error); return; }
    let arr = Array.isArray(r) ? r : (r.watchlist||r.data||r.symbols||r.items||r.result||[]);
    if(!arr.length && r && typeof r==='object' && !Array.isArray(r)){ let keys = Object.keys(r).filter(k=>/^[A-Z]{3,}/.test(k) && typeof r[k]==='object'); if(keys.length) arr = keys.map(k=>({symbol:k, bid:r[k] && r[k].bid!=null ? r[k].bid : (r[k] && r[k].price!=null ? r[k].price : null), broker_symbol:r[k] && r[k].broker_symbol ? r[k].broker_symbol : ''})); }
    let byCanon={};
    arr.forEach(x=>{ let bSym=x.broker_symbol||x.symbol||''; let c=wlCanonOfBroker(bSym||x.symbol); if(c&&!byCanon[c]) byCanon[c]=x; let raw=String(x.symbol||'').toUpperCase(); if(raw&&!byCanon[raw]) byCanon[raw]=x; });
    if(!favs.length){ $('watchlist').innerHTML='<div style="font-size:12px;color:#787b86;line-height:1.5">Watchlist is empty.<br><button id="wlEmptyAdd" style="margin-top:6px">+ Add symbol</button></div>'; $('watchlistCount').textContent=''; let det=$('wlDetail'); if(det) det.innerHTML=''; let b=$('wlEmptyAdd'); if(b) b.onclick=()=>openSymDialog(''); return; }
    await wlEnsureDayRefs(favs);
    let groups={}; favs.forEach(canon=>{ let cat=wlCat(canon); (groups[cat]=groups[cat]||[]).push(canon); });
    let collapsed=new Set(wlCollapsedGroups());
    let html='';
    WL_GROUP_ORDER.forEach(cat=>{ let list=groups[cat]; if(!list||!list.length) return; let open=!collapsed.has(cat); html+='<div class="wlGroup" data-cat="'+cat+'"><span class="wlGroupArrow">'+(open?'▾':'▸')+'</span>'+cat+' <span class="wlGroupCount">'+list.length+'</span></div>'; html+='<div class="wlGroupRows" data-cat="'+cat+'"'+(open?'':' style="display:none"')+'>'; list.forEach(canon=>{ let x=byCanon[canon]; let bSym=x?(x.broker_symbol||x.symbol||canon):canon; let bid=x?(x.bid!=null?x.bid:(x.price!=null?x.price:(x.last!=null?x.last:null))):null; if(x&&bid!=null){ let pc=Number(bid).toFixed(2); let warn=(canon==='BTCUSD'&&bid<1000); let ref=(wlDayRefs[canon]||{}).ref; html+='<div class="sym" data-n="'+bSym+'" data-canon="'+canon+'"><span class="symDot wlDot'+cat+'"></span><span class="symName"'+(warn?' title="Wrong price"':'')+'>'+bSym+(warn?' ⚠':'')+'</span><span class="symPrice">'+pc+'</span>'+wlChgHtml(Number(bid),ref)+'<button class="symStar" data-canon="'+canon+'" title="Remove from watchlist">★</button></div>'; } else { html+='<div class="sym symOff" data-n="'+canon+'" data-canon="'+canon+'"><span class="symDot wlDot'+cat+'"></span><span class="symName">'+canon+' <span class="symNotOn">Not on '+brokerLabel+'</span></span><button class="symStar" data-canon="'+canon+'" title="Remove from watchlist">★</button></div>'; } }); html+='</div>'; });
    $('watchlist').innerHTML=html;
    $('watchlistCount').textContent=String(favs.length);
    document.querySelectorAll('#watchlist .wlGroup').forEach(g=>g.onclick=()=>{ wlToggleGroup(g.dataset.cat); loadWatchlist(); });
    document.querySelectorAll('#watchlist .sym').forEach(el=>el.onclick=(e)=>{ let st=e.target.closest?e.target.closest('.symStar'):null; if(st){ e.stopPropagation(); wlRemoveFavorite(st.dataset.canon); log('Removed from watchlist: '+st.dataset.canon); loadWatchlist(); return; } if(el.classList.contains('symOff')) return; let _cur2=null; try{ _cur2=getActiveTabState(); }catch(e){} if(_cur2 && _cur2.kind==='newtab'){ openQuickChart(el.dataset.n); return; } if(e.shiftKey){ openNewChartTab(el.dataset.n); return; } let nm=el.dataset.n; if(nm){ $('symbol').value=nm; candles=[]; draw(); loadAll(); } });
    await wlRenderDetail(byCanon);
    liveResubscribe();
  }catch(e){ $('watchlist').innerHTML='Watchlist error: '+e.message+' <button id="wlRetry">Retry</button>'; let b=$('wlRetry'); if(b) b.onclick=loadWatchlist; let det=$('wlDetail'); if(det) det.innerHTML=''; log('Watchlist error: '+e.message); }
}

// ---- Broker Accounts dialog (Master-Detail): Add / Edit / Delete / Test login, any broker ----
let _currentEditingId=null;
let _acctDirty=false;
let _acctMeta={}; // id -> {balance, equity, currency, trade_mode} from last test / /account (never passwords)
let _lastAccountsList=[];
function _acctModeLabel(m){ return m===2?'LIVE':m===1?'CONTEST':m===0?'DEMO':''; }
function _acctOptionText(a){
  let m=_acctMeta[a.id]||{};
  let mode=_acctModeLabel(a.trade_mode);
  if(!mode && m.trade_mode!=null) mode=_acctModeLabel(m.trade_mode);
  let bal=(m.balance!=null)?(' • Bal '+Number(m.balance).toLocaleString(undefined,{maximumFractionDigits:2})+(m.currency?' '+m.currency:'')):'';
  return (a.label||a.id)+' • '+a.login+(mode?' • '+mode:'')+bal;
}
function _refreshAccountOptionTexts(){
  let sel=$('account'); if(!sel||!_lastAccountsList.length) return;
  for(let o of sel.options){
    if(!o.value||o.value==='__manage__'||o.disabled) continue;
    let a=_lastAccountsList.find(x=>x.id===o.value);
    if(a) o.text=_acctOptionText(a);
  }
}
// PERMANENT FIX 2026-12-09: dropdown must NEVER stay on the static 2-option HTML.
// Old code: if /accounts failed, it left the static XM/HFM options with NO "Manage accounts…"
// option, so the login box was unreachable and looked "missing". Now: even on fetch failure,
// keep the static options AND always append Manage, so Add/Edit/Delete/Login is always reachable.
async function populateAccountsDropdown(){
  let sel=$('account'); if(!sel) return;
  let list=[]; try{ let _r=await (await fetch(API+'/accounts')).json(); if(Array.isArray(_r)) list=_r; }catch(e){ log('Accounts fetch failed - using saved/static list: '+e.message); }
  if(!Array.isArray(list)) list=[];
  _lastAccountsList=list;
  let prev=''; try{ prev=localStorage.getItem('chartsee_last_account')||sel.value||''; }catch(e){}
  if(list.length){
    sel.innerHTML=list.map(a=>'<option value="'+a.id+'">'+_acctOptionText(a)+'</option>').join('')+'<option disabled>──────────</option><option value="__manage__">Manage accounts…</option>';
    if(prev && list.some(a=>a.id===prev)) sel.value=prev; else sel.value=list[0].id;
  } else {
    // Backend gave nothing - do NOT wipe the static XM/HFM options. Just ensure Manage exists.
    if(!sel.querySelector('option[value="__manage__"]')){
      let _sep=document.createElement('option'); _sep.disabled=true; _sep.textContent='──────────'; sel.appendChild(_sep);
      let _m=document.createElement('option'); _m.value='__manage__'; _m.textContent='Manage accounts…'; sel.appendChild(_m);
    }
    if(prev && sel.querySelector('option[value="'+prev+'"]')) sel.value=prev;
    log('No accounts from backend - showing saved/static accounts. Use Manage accounts… to add one.');
  }
}
function markAcctDirty(){ _acctDirty=true; let p=$('acctDirtyPill'); if(p) p.style.display=''; }
function clearAcctDirty(){ _acctDirty=false; let p=$('acctDirtyPill'); if(p) p.style.display='none'; }
function acctFieldChanged(){ markAcctDirty(); updateAcctTestBtn(); }
function autoAcctId(){
  if(_currentEditingId) return; // editing: ID is fixed
  let label=($('acctLabel').value||'').trim();
  $('acctId').value=label.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
}
function updateAcctTestBtn(){
  let b=$('acctTestBtn'); if(!b) return;
  let ok=(parseInt($('acctLogin').value,10)||0)>0 && ($('acctPassword').value||'')!=='' && ($('acctServer').value||'').trim()!=='';
  b.disabled=!ok;
  b.title=ok?'':'Fill Login, Password and Server first';
}
async function openAccountsDialog(){
  let dlg=$('accountsDialog'); if(dlg) dlg.style.display='flex';
  let box=document.querySelector('.accMD'); if(box) box.classList.remove('detailOpen');
  await renderAccountsList();
  let cur=$('account')?$('account').value:'';
  if(cur==='__manage__') cur='';
  if(!cur) cur=localStorage.getItem('chartsee_last_account')||'';
  if(cur) await editAccount(cur); else newAccountForm();
}
function closeAccountsDialog(){
  if(_acctDirty && !confirm('You have unsaved changes — close without saving?')) return;
  clearAcctDirty();
  let dlg=$('accountsDialog'); if(dlg) dlg.style.display='none';
  let box=document.querySelector('.accMD'); if(box) box.classList.remove('detailOpen');
}
function showAccountsList(){
  let box=document.querySelector('.accMD'); if(box) box.classList.remove('detailOpen');
}
async function renderAccountsList(){
  let el=$('accountsList'); if(!el) return;
  let list=[]; try{ list=await (await fetch(API+'/accounts')).json(); }catch(e){}
  if(!Array.isArray(list)||!list.length){
    el.innerHTML='<div style="text-align:center;padding:28px 12px"><div style="font-size:28px">👥</div><div style="margin:8px 0 4px;font-weight:600">No accounts yet</div><div style="font-size:12px;color:#8B8B93;margin-bottom:12px">Connect your first broker account to start trading.</div><button onclick="newAccountForm()">+ Add your first account</button></div>';
    return;
  }
  // Server suggestions for the combobox: servers the user already has.
  let _dl=$('acctServerList'); if(_dl){ let _sv=[...new Set(list.map(x=>x.server).filter(Boolean))]; _dl.innerHTML=_sv.map(s=>'<option value="'+s+'">').join(''); }
  el.innerHTML=list.map(a=>{
    let mode=a.trade_mode===2?'LIVE':a.trade_mode===1?'CONTEST':a.trade_mode===0?'DEMO':'?';
    let mc=a.trade_mode===2?'#f44336':a.trade_mode===1?'#ff9800':a.trade_mode===0?'#2962ff':'#8B8B93';
    let badgeTitle=(mode==='?')?'Not tested yet — open this account and click Test login to check LIVE / DEMO':'Trade mode from last login test';
    let m=_acctMeta[a.id]||{};
    let bal=(m.balance!=null)?'<div style="font-size:12px;color:#8B8B93">Balance '+Number(m.balance).toLocaleString(undefined,{maximumFractionDigits:2})+(m.currency?' '+m.currency:'')+'</div>':'';
    let isActive=(a.id===acc());
    let dot=isActive?'●':'○';
    let dc=isActive?'#26a69a':'#8B8B93';
    let dotTitle=isActive?'Currently loaded in chart':'Not the loaded account';
    let sel=(_currentEditingId===a.id)?' accRowSel':'';
    return '<div class="accRow'+sel+'" data-id="'+a.id+'" onclick="editAccount(\''+a.id+'\')"><div style="display:flex;justify-content:space-between;align-items:center"><span><span style="color:'+dc+'" title="'+dotTitle+'">'+dot+'</span> <b>'+(a.label||a.id)+'</b></span><span style="font-size:11px;color:'+mc+'" title="'+badgeTitle+'">'+mode+'</span></div><div style="font-size:12px;color:#8B8B93">'+(a.login||'')+' • '+(a.server||'')+'</div>'+bal+'</div>';
  }).join('');
}
async function editAccount(id){
  if(_acctDirty && _currentEditingId!==id && !confirm('You have unsaved changes — switch without saving?')) return;
  _currentEditingId=id;
  clearAcctDirty();
  let box=document.querySelector('.accMD'); if(box) box.classList.add('detailOpen');
  await renderAccountsList();
  let list=[]; try{ list=await (await fetch(API+'/accounts')).json(); }catch(e){}
  let a=(Array.isArray(list)?list:[]).find(x=>x.id===id);
  if(!a) return;
  $('acctFormTitle').textContent='Edit Account — '+(a.label||a.id);
  $('acctId').value=a.id; $('acctId').disabled=true;
  $('acctLabel').value=a.label||''; $('acctLogin').value=a.login||'';
  $('acctPassword').value=''; // passwords are never returned - blank keeps the stored one
  $('acctServer').value=a.server||''; $('acctPath').value=a.path||'';
  $('acctTestResult').textContent='';
  $('acctDetectResult').textContent='';
  $('acctPathDetect').style.display='none';
  $('acctDangerZone').style.display='';
  updateAcctTestBtn();
}
function newAccountForm(){
  if(_acctDirty && !confirm('You have unsaved changes — start a new account without saving?')) return;
  _currentEditingId=null;
  clearAcctDirty();
  let box=document.querySelector('.accMD'); if(box) box.classList.add('detailOpen');
  renderAccountsList();
  $('acctFormTitle').textContent='Add New Account';
  $('acctId').value=''; $('acctId').disabled=true; // ID is auto-generated from Label, never typed
  $('acctLabel').value=''; $('acctLogin').value=''; $('acctPassword').value='';
  $('acctServer').value=''; $('acctPath').value=''; $('acctTestResult').textContent='';
  $('acctDetectResult').textContent='';
  $('acctPathDetect').style.display='none';
  $('acctDangerZone').style.display='none';
  updateAcctTestBtn();
}
function deleteAccountForm(){
  if(!_currentEditingId) return;
  deleteAccount(_currentEditingId);
}
async function deleteAccount(id){
  let _wasActive=(acc()===id);
  if(!confirm('Delete broker account "'+id+'"? This removes the saved login.')) return;
  let r={}; try{ r=await (await fetch(API+'/accounts/'+encodeURIComponent(id),{method:'DELETE'})).json(); }catch(e){ r={ok:false,error:String(e)}; }
  if(!r.ok){ alert('Delete failed: '+(r.error||'unknown')); return; }
  clearAcctDirty();
  await populateAccountsDropdown();
  await renderAccountsList();
  if(_currentEditingId===id){
    let _list=[]; try{ _list=await (await fetch(API+'/accounts')).json(); }catch(e){}
    if(Array.isArray(_list)&&_list.length) await editAccount(_list[0].id); else newAccountForm();
  }
  if(_wasActive){ candles=[]; customPlots={}; draw(); loadAll(); loadWatchlist(); } // deleted the active account - reload on the new one
  log('Account deleted: '+id);
}
async function detectTerminals(){
  let btn=$('acctDetectBtn'); let res=$('acctDetectResult');
  if(btn){ btn.disabled=true; btn.textContent='📡 Scanning…'; }
  if(res) res.textContent='';
  let r={}; try{ r=await (await fetch(API+'/accounts/detect-terminals')).json(); }catch(e){ r={ok:false,error:String(e)}; }
  if(btn){ btn.disabled=false; btn.textContent='📡 Detect terminals'; }
  if(!r.ok||!Array.isArray(r.terminals)||!r.terminals.length){ if(res) res.textContent='✗ No terminals found — type the path in manually.'; return; }
  let sel=$('acctPathDetect');
  sel.innerHTML='<option value="">Pick a terminal…</option>'+r.terminals.map(x=>'<option value="'+x.path+'">'+(x.name||'')+' — '+x.path+'</option>').join('');
  sel.style.display='';
  if(res) res.textContent='✓ Found '+r.terminals.length+' terminal'+(r.terminals.length>1?'s':'')+' — pick one above.';
}
function pickDetectedTerminal(){
  let v=$('acctPathDetect').value;
  if(v){ $('acctPath').value=v; $('acctPathDetect').style.display='none'; markAcctDirty(); if($('acctDetectResult')) $('acctDetectResult').textContent='✓ Terminal selected.'; }
}
async function saveAccountForm(){
  let id=($('acctId').value||'').trim().toLowerCase();
  let label=($('acctLabel').value||'').trim();
  if(!id && label) id=label.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'';
  let login=parseInt($('acctLogin').value,10)||0;
  let password=$('acctPassword').value||'';
  let server=($('acctServer').value||'').trim();
  let path=($('acctPath').value||'').trim();
  if(!id){ alert('Fill Label first — the ID is generated from it.'); return; }
  if(!login || !server){ alert('Login and Server are required.'); return; }
  if(!password && !_currentEditingId){ alert('Password is required for a new account.'); return; }
  // A new account must not silently overwrite an existing ID.
  if(!_currentEditingId){
    let _list=[]; try{ _list=await (await fetch(API+'/accounts')).json(); }catch(e){}
    if(Array.isArray(_list) && _list.some(x=>x.id===id)){ alert('An account with ID "'+id+'" already exists — change the Label to make a different ID.'); return; }
  }
  let r={}; try{ r=await (await fetch(API+'/accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:id,label:label,login:login,password:password,server:server,path:path})})).json(); }catch(e){ r={ok:false,error:String(e)}; }
  if(!r.ok){ alert('Save failed: '+(r.error||'unknown')); return; }
  clearAcctDirty();
  $('acctTestResult').textContent='Saved. Now Test login to verify it.';
  await populateAccountsDropdown();
  await renderAccountsList();
  await editAccount(id);
  log('Account saved: '+id);
}
async function testAccountForm(){
  let login=parseInt($('acctLogin').value,10)||0;
  let password=$('acctPassword').value||'';
  let server=($('acctServer').value||'').trim();
  let path=($('acctPath').value||'').trim();
  if(!login || !password || !server){ $('acctTestResult').textContent='Login, Password and Server are required for a test.'; return; }
  let btn=$('acctTestBtn'); if(btn) btn.disabled=true;
  $('acctTestResult').textContent='⏳ Testing login… (your current account reconnects afterwards)';
  let r={}; try{ r=await (await fetch(API+'/accounts/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:login,password:password,server:server,path:path})})).json(); }catch(e){ r={ok:false,error:String(e)}; }
  updateAcctTestBtn();
  if(r.ok){
    let _lbl=(r.trade_mode_label||'').toUpperCase();
    $('acctTestResult').textContent='✓ Login OK — '+_lbl+' — Balance '+(r.balance!=null?r.balance:'?')+' '+(r.currency||'')+(r.terminal_company?' — terminal: '+r.terminal_company:'');
    // Cache the verified balance + mode so the list and the switcher show it without reconnecting.
    let _id=(($('acctId').value||'').trim().toLowerCase())||_currentEditingId||'';
    if(_id){ let m=_acctMeta[_id]||{}; if(r.balance!=null) m.balance=r.balance; if(r.equity!=null) m.equity=r.equity; if(r.currency) m.currency=r.currency; if(r.trade_mode!=null) m.trade_mode=r.trade_mode; _acctMeta[_id]=m; }
    await populateAccountsDropdown(); // refresh the switcher badge + balance
    await renderAccountsList(); // refresh the LIVE / DEMO badge + balance
  } else {
    $('acctTestResult').textContent='✗ '+(r.error||'login failed');
  }
}
// Esc closes the Accounts dialog (dirty check inside closeAccountsDialog).
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    let dlg=$('accountsDialog');
    if(dlg && dlg.style.display==='flex') closeAccountsDialog();
  }
});

// ---- Account UI: full detail lives in the profile menu (appMenu), live
// Equity + Margin stay glanceable as chips in the top bar. The old sidebar
// account card is gone. Called from loadAll() after /account returns. ----
function updateAccountUI(a){
  a=a||{};
  // Cache the current account's balance so the Accounts list + switcher show it without reconnecting.
  try{ let _id=acc(); if(_id && a && a.balance!=null){ let m=_acctMeta[_id]||{}; m.balance=a.balance; if(a.equity!=null) m.equity=a.equity; if(a.currency) m.currency=a.currency; _acctMeta[_id]=m; _refreshAccountOptionTexts(); } }catch(e){}
  let fmt=v=>(v==null||v==='')?'—':Number(v).toLocaleString(undefined,{maximumFractionDigits:2});
  let free=a.free_margin??a.freeMargin??a.margin_free??a.free??null;
  if(free==null&&a.equity!=null&&a.margin!=null) free=Number(a.equity)-Number(a.margin);
  let ce=$('chipEquity'); if(ce) ce.textContent='Eq '+fmt(a.equity);
  let cm=$('chipMargin'); if(cm) cm.textContent='Margin '+fmt(a.margin);
  let bl=wlBrokerLabel();
  let set=(id,v)=>{ let el=$(id); if(el) el.textContent=v; };
  set('amBroker',bl);
  set('amBal',fmt(a.balance)); set('amEq',fmt(a.equity)); set('amMarg',fmt(a.margin)); set('amFree',fmt(free));
  set('amMode',window._modeLabel||'DEMO • PAPER ONLY');
  set('amLogin',(a.login||a.account)?('Login '+(a.login||a.account)):'');
  let au=$('appMenuUser'); if(au) au.textContent=bl+' • '+(window._modeLabel||'DEMO • PAPER ONLY');
}
  function renderAttached(){
  let names=Object.keys(attachedScripts);
  if(!names.length){ $('attachedList').innerHTML='No script attached — Run a script to attach it.'; renderLeftIndicators(); return; }
  $('attachedList').innerHTML=names.map(n=>{
    let s=attachedScripts[n]; let eye=s.enabled!==false?'👁️':'👁️‍🗨️';
    let _zc=(s.zones||[]).length, _mc=(s.shapes||[]).length, _lc=(s.labels||[]).length+(s.label_objs||[]).length, _tc=(s.tables||[]).length+(s.table_objs||[]).length;
    return `<div style="display:flex;gap:4px;align-items:center;padding:4px 0;border-bottom:1px solid #2a2e39"><span style="flex:1">${eye} ${n} <span style="color:#787b86">(${Object.keys(s.plots||{}).length} lines, ${_zc} zones, ${_mc} marks, ${_lc} labels, ${_tc} tables)</span></span><button data-act="settings" data-n="${n}" style="padding:2px 6px" title="Settings">⚙️</button><button data-act="toggle" data-n="${n}" style="padding:2px 6px">${s.enabled!==false?'Hide':'Show'}</button><button data-act="detach" data-n="${n}" style="padding:2px 6px">✕ Detach</button></div>`;
  }).join('');
  document.querySelectorAll('#attachedList button').forEach(b=>b.onclick=()=>{
    let n=b.dataset.n; if(b.dataset.act==='toggle'){ attachedScripts[n].enabled=!attachedScripts[n].enabled; } else if(b.dataset.act==='detach'){ delete attachedScripts[n]; } else if(b.dataset.act==='settings'){ openIndicatorSettings(n); }
    renderAttached(); draw(); saveGlobalsToActiveTab();
  });
  renderLeftIndicators();
}
function attachScript(name, result){
  // FIX: was attachScript(name, plots) - dropped zones/marks/labels/tables/boxes/lines, so HOMMA_MINI (0 plots) showed 0 lines and VOB zones never drew.
  // Accepts full seescript-run result OR legacy plots dict.
  let r = result||{};
  let plots = r.plots||r||{};
  /* v3 FIX: backend used 500 candles, chart has 5000. values[0..499] drew at bars 0..499, invisible in last-120 window. Pad front with nulls so backend last bar aligns with chart last bar. Backend now returns 5000 too, this is a safety net. */
  Object.values(plots||{}).forEach(pl=>{ if(pl && Array.isArray(pl.values) && candles.length){ if(pl.values.length < candles.length){ let _pad=candles.length-pl.values.length; pl.values=[...Array(_pad).fill(null), ...pl.values]; } else if(pl.values.length > candles.length){ pl.values=pl.values.slice(pl.values.length-candles.length); } } });
  let full = {plots, zones:r.zones||[], shapes:r.shapes||[], tables:r.tables||[], hlines:r.hlines||[], bg:r.bg||[], barcolors:r.barcolors||[], labels:r.labels||[], alerts:r.alerts||[], inputs:r.inputs||[], strategy:r.strategy||null, trades:r.trades||[], label_objs:r.label_objs||[], line_objs:r.line_objs||[], box_objs:r.box_objs||[], table_objs:r.table_objs||[], strat_cfg:r.strat_cfg||{}};
  attachedScripts[name]={...full, enabled:true, inputs_override:{}}; customPlots={}; renderAttached(); draw(); log('Attached: '+name+' - '+Object.keys(plots).length+' lines, '+full.zones.length+' zones, '+full.shapes.length+' marks, '+full.labels.length+' labels');
  saveGlobalsToActiveTab();
}

let currentIndSettingsName=null;
function openIndicatorSettings(name){
  currentIndSettingsName=name;
  let s=attachedScripts[name];
  if(!s) return;
  let inputs = s.inputs || [];
  let overrides = s.inputs_override || {};
  let html = '<div style="font-size:11px;color:#787b86;margin-bottom:12px">Adjust parameters for <b>'+name+'</b>. Changes apply on Apply.</div>';
  if(!inputs.length){
    html += '<div style="color:#787b86">This indicator has no configurable inputs.</div>';
  } else {
    inputs.forEach(inp=>{
      let val = overrides[inp.name] !== undefined ? overrides[inp.name] : inp.default;
      let type = inp.type || 'int';
      if(type === 'int'){
        html += `<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:#787b86;margin-bottom:4px">${inp.name} <span style="color:#5d6474">(default ${inp.default})</span></label><input type="number" data-inp="${inp.name}" value="${val}" min="${inp.min||''}" max="${inp.max||''}" step="${inp.step||1}" style="width:100%;padding:6px 8px;background:var(--panel2);border:1px solid var(--line2);border-radius:6px;color:var(--text)"></div>`;
      } else if(type === 'float'){
        html += `<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:#787b86;margin-bottom:4px">${inp.name} <span style="color:#5d6474">(default ${inp.default})</span></label><input type="number" data-inp="${inp.name}" value="${val}" min="${inp.min||''}" max="${inp.max||''}" step="${inp.step||0.1}" style="width:100%;padding:6px 8px;background:var(--panel2);border:1px solid var(--line2);border-radius:6px;color:var(--text)"></div>`;
      } else if(type === 'bool'){
        html += `<div style="margin-bottom:10px"><label style="display:flex;align-items:center;gap:8px;font-size:11px;color:var(--text)"><input type="checkbox" data-inp="${inp.name}" ${val?'checked':''} style="width:14px;height:14px;accent-color:var(--accent)">${inp.name} <span style="color:#5d6474">(default ${inp.default?'On':'Off'})</span></label></div>`;
      } else if(type === 'string'){
        let opts = inp.options ? inp.options.map(o=>`<option value="${o}" ${val===o?'selected':''}>${o}</option>`).join('') : '';
        html += `<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:#787b86;margin-bottom:4px">${inp.name} <span style="color:#5d6474">(default ${inp.default})</span></label><select data-inp="${inp.name}" style="width:100%;padding:6px 8px;background:var(--panel2);border:1px solid var(--line2);border-radius:6px;color:var(--text)">${opts}</select></div>`;
      } else if(type === 'color'){
        html += `<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:#787b86;margin-bottom:4px">${inp.name} <span style="color:#5d6474">(default ${inp.default})</span></label><input type="color" data-inp="${inp.name}" value="${val}" style="width:60px;height:28px;border:none;background:none;cursor:pointer"></div>`;
      } else if(type === 'timeframe'){
        html += `<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:#787b86;margin-bottom:4px">${inp.name} <span style="color:#5d6474">(default ${inp.default||'Chart TF'})</span></label><input type="text" data-inp="${inp.name}" value="${val||''}" placeholder="e.g. H1, D1" style="width:100%;padding:6px 8px;background:var(--panel2);border:1px solid var(--line2);border-radius:6px;color:var(--text)"></div>`;
      } else if(type === 'session'){
        html += `<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:#787b86;margin-bottom:4px">${inp.name} <span style="color:#5d6474">(default ${inp.default})</span></label><input type="text" data-inp="${inp.name}" value="${val||''}" placeholder="e.g. 0930-1600" style="width:100%;padding:6px 8px;background:var(--panel2);border:1px solid var(--line2);border-radius:6px;color:var(--text)"></div>`;
      }
    });
  }
  $('indSettingsContent').innerHTML = html;
  $('indSettingsDialog').classList.add('open');
}
$('indSettingsApply').onclick=async()=>{
  if(!currentIndSettingsName) return;
  let s=attachedScripts[currentIndSettingsName];
  if(!s) return;
  let overrides={};
  document.querySelectorAll('#indSettingsContent [data-inp]').forEach(el=>{
    let name=el.dataset.inp;
    let type=el.type;
    if(type==='checkbox') overrides[name]=el.checked;
    else if(type==='number') overrides[name]=parseFloat(el.value);
    else if(el.tagName==='SELECT') overrides[name]=el.value;
    else overrides[name]=el.value;
  });
  s.inputs_override = overrides;
  // Re-run the indicator with new inputs
  let item=BUILTIN.find(b=>b.n===currentIndSettingsName);
  if(item && item.code){
    let r=await (await fetch(API+'/indicators/seelang-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:item.n,code:item.code,symbol:sym(),timeframe:tf(),account_id:acc(),inputs_override:overrides})})).json();
    if(r.ok){
      attachScript(currentIndSettingsName, r);
      log('Indicator '+currentIndSettingsName+' updated with new settings');
    } else {
      alert('Error updating indicator: '+r.error);
    }
  } else {
    // For custom scripts, we need to get the code from the attached script or re-run
    log('Settings saved for '+currentIndSettingsName+' (re-run manually from SeeScript panel)');
  }
  $('indSettingsDialog').classList.remove('open');
  draw();
};
$('indSettingsDialog').onclick=e=>{ if(e.target.id==='indSettingsDialog') $('indSettingsDialog').classList.remove('open'); };

function _bindSeescriptSearch(){ let el=$('seescriptSearch'); if(el && !el.dataset.bound){ el.dataset.bound='1'; el.oninput=()=>loadSeescriptList(); let c=$('seescriptCat'); if(c) c.onchange=()=>loadSeescriptList(); } }
async function loadSeescriptList(){ _bindSeescriptSearch();
 try{
  let _resp=await fetch(API+'/indicators/seelang-list'); let _raw=await _resp.json(); /* SEELANG-FIX 2026-12-10: backend may return array OR {list:[...]}; 404 now shows clear text, not raw {detail:Not Found} */ let list=Array.isArray(_raw)?_raw:(_raw.list||_raw.scripts||_raw.items||_raw.data||[]); if(!_resp.ok){ $('seescriptList').innerHTML='<div style="color:#f23645">List error: '+(_raw.detail||_raw.error||('HTTP '+_resp.status))+'</div>'; return; } if(_raw && _raw.ok===false){ $('seescriptList').innerHTML='<div style="color:#f23645">List error: '+(_raw.error||'Unknown')+'</div>'; return; } if($('seescriptCount')) $('seescriptCount').textContent='('+list.length+' saved)';
  let q=($('seescriptSearch')?.value||'').toLowerCase(); let cat=$('seescriptCat')?.value||'All';
  let filtered=list.filter(x=> (!q||x.name.toLowerCase().includes(q)||(x.code||'').toLowerCase().includes(q)) && (cat==='All'||(x.category||'My Scripts')===cat) );
  $('seescriptList').innerHTML=filtered.map(x=>`<div style="padding:6px;border-bottom:1px solid #2a2e39"><div style="display:flex;justify-content:space-between"><b>${x.name}</b><span style="font-size:11px;color:#787b86">${x.category||'My Scripts'} • ${x.source||''}</span></div><div style="display:flex;gap:4px;margin-top:4px"><button data-act="load" data-n="${x.name}" style="padding:3px 8px">Load</button><button data-act="attach" data-n="${x.name}" style="padding:3px 8px" class="primary">Attach ▶</button><button data-act="del" data-n="${x.name}" style="padding:3px 8px">🗑️</button></div></div>`).join('')||'<div style="color:#787b86">No scripts match. Save one to create it.</div>';
  // wire buttons
  document.querySelectorAll('#seescriptList button').forEach(b=>b.onclick=async()=>{
    let item=list.find(y=>y.name===b.dataset.n); if(!item) return;
    if(b.dataset.act==='load'){ $('seescriptName').value=item.name; $('seescriptCode').value=item.code; if($('seescriptCatSave')) $('seescriptCatSave').value=item.category||'My Scripts'; }
    if(b.dataset.act==='attach'){
      // attach by running it on current chart
      let r=await (await fetch(API+'/indicators/seelang-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:item.name,code:item.code,symbol:sym(),timeframe:tf(),account_id:acc()})})).json();
      if(r.ok) attachScript(item.name, r); else $('seescriptOut').textContent='Attach error: '+r.error;
    }
    if(b.dataset.act==='del'){ if(confirm('Delete '+item.name+'?')){ await fetch(API+'/indicators/seelang-delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:item.name,code:item.code})}); loadSeescriptList(); } }
  });
 }catch(e){ $('seescriptList').textContent='List error: '+e.message; }
}

/* DRAWING TOOLS + INDICATORS DIALOG - ChartSee v4 */
function drawColor(){ return $('drawColor')?.value||'#2962ff'; } function drawWidth(){ return parseFloat($('drawWidth')?.value||'2'); } function drawExtend(){ return $('drawExtend')?.value||'none'; } function drawStyle(){ return $('drawStyle')?.value||'solid'; }
