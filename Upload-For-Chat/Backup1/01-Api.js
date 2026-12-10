// ChartSee v42 - 01-api.js (file 1 of 8). API base, token, fetch wrapper. Loads first.
// PERMANENT FIX 2026-12-09: $ + safe wiring helpers live HERE (file 1), so no later file
// can hit TDZ / ReferenceError for $ if an earlier file aborts. Every later file must use
// bindProp() / onSafe() for top-level .onclick/.onchange wiring - one missing element
// must NEVER abort a whole file (that is what killed login / search / watchlist).
const $=id=>document.getElementById(id);
function onSafe(id, ev, fn){ try{ let el=document.getElementById(id); if(el) el.addEventListener(ev, fn); return el; }catch(e){ return null; } }
function bindProp(id, prop, fn){ try{ let el=document.getElementById(id); if(el) el[prop]=fn; return el; }catch(e){ return null; } }


 
const API=(window.CHARTSEE_API||(function(){try{return localStorage.getItem('chartsee_api_base')||''}catch(e){return ''}})()||'http://127.0.0.1:8000').replace(/\/$/,'');
// v35 Step 1 (bridge mode): the client no longer assumes localhost. Gateway URL + token come from
// Settings > Gateway (localStorage) or window.CHARTSEE_API / window.CHARTSEE_TOKEN injected by Tauri.
// Changing the gateway reloads the page (API is a const); changing only the token takes effect immediately.
function csToken(){ try{ return window.CHARTSEE_TOKEN||localStorage.getItem('chartsee_api_token')||''; }catch(e){ return ''; } }
// v35: every REST call to the backend carries the token when one is set. Without this, a gateway
// started with CHARTSEE_API_TOKEN rejects /orders with 401 because the frontend never sent the header.
if(typeof window.fetch==='function'){
  const _origFetch=window.fetch.bind(window);
  window.fetch=async(input,init={})=>{
    try{
      const _url=typeof input==='string'?input:input.url;
      const _tok=csToken();
      if(_tok && typeof _url==='string' && _url.indexOf(API)===0){
        const _h=new Headers(init.headers||(typeof input!=='string'?input.headers:undefined));
        _h.set('x-chartsee-token',_tok);
        init={...init,headers:_h};
      }
    }catch(e){}
    return _origFetch(input,init);
  };
}
