// ChartSee 06-Drawings.js - FIX 2026-12-10 FLOATING-v3 TF-RERUN - If you do NOT see this log, you are on cached old file. Replace C:\ChartSee\frontend\js\06-Drawings.js and bump ?v= in Index.html
try{ console.log('ChartSee 06-Drawings FIX 2026-12-10 v3 LOADED - floating in chartWrap below status - TF re-run + floating below status'); try{ if(typeof log==='function') log('06-Drawings FIX 2026-12-10 v3 LOADED - floating in chartWrap below status - TF re-run + floating below status'); }catch(e){} }catch(e){}
window._drawingsFixVersion='2026-12-10-FLOATING-v3';
// ChartSee v42 - 06-drawings.js (file 6 of 8). Drawings, index<->time, indicator dialog, chart mouse/scroll handlers, infinite scroll.
function chartCoords(e){
 let r=$('chart').getBoundingClientRect(); let x=e.clientX-r.left, y=e.clientY-r.top; const G=chartGeometry();
 if(!G) return {idx:0,i:0,t:0,price:0,x,y};
 let idx=Math.floor((x-2)/(G.chartW-4)*(G.denom||G.vis.length))+G.s; /* v4: was vis.length, clicked middle of replay-empty space mapped to wrong bar */
 idx=Math.max(0,Math.min(candles.length-1,idx));
 let price=G.invertY(y);
 if(magnetMode!=='off' && candles[idx]){
   let c=candles[idx], opts=[c.high,c.low,c.open,c.close];
   let best=opts.reduce((a,b)=>Math.abs(a-price)<Math.abs(b-price)?a:b);
   let snapPx=Math.abs(priceToY(best,G.lo,G.hi,G.chartH)-y);
   if(magnetMode==='strong'||snapPx<8) price=best;
 }
 return {idx, i:idx, t:indexToTime(idx), price, x, y};
}
function _drawingXY(d){ const G=chartGeometry(); if(!G) return {x1:0,y1:0,x2:0,y2:0,X:()=>0,Y:()=>0}; const _pts=drawingPts(d); const x1=_pts[0]?G.X(_pts[0].i-G.s):0, y1=_pts[0]?G.Y(_pts[0].p):0, x2=_pts[1]?G.X(_pts[1].i-G.s):x1, y2=_pts[1]?G.Y(_pts[1].p):y1; return {x1,y1,x2,y2,X:G.X,Y:G.Y}; }
function _segDist(px,py,ax,ay,bx,by){ let A=px-ax, B=py-ay, C=bx-ax, D=by-ay; let l2=C*C+D*D||1; let tt=Math.max(0,Math.min(1,(A*C+B*D)/l2)); return Math.hypot(px-(ax+tt*C),py-(ay+tt*D)); }
function _pickDrawing(px,py){
 const G=chartGeometry(); if(!G) return null;
 for(let i=drawings.length-1;i>=0;i--){
  let d=drawings[i]; if(d.hidden||d.locked) continue;
  if(d.visibleIntervals&&d.visibleIntervals.length&&!d.visibleIntervals.includes(tf())) continue;
  let g=_drawingXY(d), pts=drawingPts(d);
  for(let hi=0;hi<pts.length;hi++){ let hx=G.X(pts[hi].i-G.s), hy=G.Y(pts[hi].p); /* relative */ if(Math.hypot(px-hx,py-hy)<10) return {idx:i,part:'h'+(hi+1),handleIdx:hi}; }
  let d1=Math.hypot(px-g.x1,py-g.y1), d2=Math.hypot(px-g.x2,py-g.y2); if(d1<10) return {idx:i,part:'h1',handleIdx:0}; if(d2<10) return {idx:i,part:'h2',handleIdx:1};
  // v24: body hit-test must use the DRAWN (extended) segment, not just P1-P2 - else a Ray's tail past P2 can't be grabbed
  let _bx1=g.x1, _by1=g.y1, _bx2=g.x2, _by2=g.y2;
  if(d.type==='ray'){
    if(g.x2>g.x1){ _bx2=G.chartW; _by2=g.y1+(g.y2-g.y1)*(G.chartW-g.x1)/(g.x2-g.x1); }
    else if(g.x2<g.x1){ _bx2=0; _by2=g.y1+(g.y2-g.y1)*(0-g.x1)/(g.x2-g.x1); }
    else { _bx2=g.x1; _by2=(g.y2>g.y1)?G.chartH:0; }
  } else if(d.type==='extline'){ if(g.x1===g.x2){ _bx1=g.x1; _by1=0; _bx2=g.x1; _by2=G.chartH; } else { let _sl=(g.y2-g.y1)/(g.x2-g.x1); _bx1=0; _by1=g.y1+_sl*(0-g.x1); _bx2=G.chartW; _by2=g.y1+_sl*(G.chartW-g.x1); } }
  else if(d.type==='trend'&&d.extend){ if(g.x1===g.x2){ if(d.extend==='both'){ _by1=0; _by2=G.chartH; } else if(d.extend==='right'){ if(g.y2>g.y1) _by2=G.chartH; else _by1=0; } } else { let _sl=(g.y2-g.y1)/(g.x2-g.x1); if(d.extend==='right'){ _bx2=G.chartW; _by2=g.y1+_sl*(G.chartW-g.x1); } if(d.extend==='both'){ _bx1=0; _by1=g.y1+_sl*(0-g.x1); _bx2=G.chartW; _by2=g.y1+_sl*(G.chartW-g.x1); } } }
  let dist=999;
  if(d.type==='rect'){ let minX=Math.min(g.x1,g.x2), maxX=Math.max(g.x1,g.x2), minY=Math.min(g.y1,g.y2), maxY=Math.max(g.y1,g.y2); if(px>=minX-6&&px<=maxX+6&&py>=minY-6&&py<=maxY+6) dist=0; }
  else if(d.type==='hline'){ dist=Math.abs(py-g.y1); }
  else if(d.type==='vline'){ dist=Math.abs(px-g.x1); }
  else if(d.type==='hray'){ dist=(px>=g.x1-8)?Math.abs(py-g.y1):999; }
  else if(d.type==='crossline'){ dist=Math.min(Math.abs(py-g.y1), Math.abs(px-g.x1)); }
  else { dist=_segDist(px,py,_bx1,_by1,_bx2,_by2); }
  if(d.type==='channel'&&pts.length>=3){ let _ox=G.X(pts[2].i-G.s), _oy=G.Y(pts[2].p); dist=Math.min(dist,_segDist(px,py,_ox,_oy,_ox+(g.x2-g.x1),_oy+(g.y2-g.y1))); }
  else if(d.type==='disjoint'&&pts.length>=4){ dist=Math.min(dist,_segDist(px,py,G.X(pts[2].i-G.s),G.Y(pts[2].p),G.X(pts[3].i-G.s),G.Y(pts[3].p))); }
  else if(d.type==='flatChannel'){ if(pts.length>=3){ dist=Math.min(dist,_segDist(px,py,g.x1,g.y1,G.X(pts[2].i-G.s),G.Y(pts[2].p))); } else { dist=Math.min(dist,Math.abs(py-g.y1)); } }
  else if(d.type==='pitchfork'&&pts.length>=3){ let _mx=(G.X(pts[1].i-G.s)+G.X(pts[2].i-G.s))/2, _my=(G.Y(pts[1].p)+G.Y(pts[2].p))/2; let _sl=(_mx-g.x1)?(_my-g.y1)/(_mx-g.x1):0; let _ex=(_mx>=g.x1)?G.chartW:0; dist=Math.min(dist,_segDist(px,py,g.x1,g.y1,_ex,g.y1+_sl*(_ex-g.x1)),_segDist(px,py,G.X(pts[1].i-G.s),G.Y(pts[1].p),_ex,G.Y(pts[1].p)+_sl*(_ex-G.X(pts[1].i-G.s))),_segDist(px,py,G.X(pts[2].i-G.s),G.Y(pts[2].p),_ex,G.Y(pts[2].p)+_sl*(_ex-G.X(pts[2].i-G.s)))); }
  if(dist<8) return {idx:i,part:'body'};
 }
 return null;
}
function selectDrawing(i){ selectedDrawing=i; let el=$('drawProps'); if(i<0||!drawings[i]){ el.style.display='none'; draw(); return; } let d=drawings[i]; el.style.display='block'; $('drawPropsName').textContent=d.type+' #'+(i+1); $('drawPropsColor').value=d.color||'#2962ff'; $('drawPropsWidth').value=String(d.width||2); $('drawPropsStyle').value=d.style||'solid'; $('drawPropsExtend').value=d.extend||'none'; $('drawPropsText').value=d.text||''; draw(); }
function _bindDrawProps(){ let c=$('drawPropsColor'); if(!c||c.dataset.bound) return; c.dataset.bound='1'; ['drawPropsColor','drawPropsWidth','drawPropsStyle','drawPropsExtend','drawPropsText'].forEach(id=>{ $(id).oninput=()=>{ let d=drawings[selectedDrawing]; if(!d) return; d.color=$('drawPropsColor').value; d.width=parseFloat($('drawPropsWidth').value); d.style=$('drawPropsStyle').value; d.extend=$('drawPropsExtend').value; d.text=$('drawPropsText').value; saveDrawings(); draw(); }; }); $('drawDel').onclick=()=>{ if(selectedDrawing>=0){ drawings.splice(selectedDrawing,1); selectDrawing(-1); saveDrawings(); draw(); } }; $('drawDup').onclick=()=>{ let d=drawings[selectedDrawing]; if(!d) return; let copy={...d, id:Date.now(), points:drawingPts(d).map(pt=>({t:indexToTime(pt.i+5),p:pt.p}))}; delete copy.i1; delete copy.p1; delete copy.i2; delete copy.p2; drawings.push(copy); selectDrawing(drawings.length-1); saveDrawings(); draw(); };
 // v27: Flip swaps P1 and P2, so a ray drawn the wrong way round extends the other way instead of being redrawn.
 $('drawFlip').onclick=()=>{ let d=drawings[selectedDrawing]; if(!d) return; let pts=drawingPts(d); if(pts.length<2) return; pushHistory(); pts.reverse(); d.points=pts.map(pt=>({t:pt.t,p:pt.p})); delete d.i1; delete d.p1; delete d.i2; delete d.p2; selectDrawing(selectedDrawing); saveDrawings(); draw(); log('Flipped drawing #'+(selectedDrawing+1)+' - ray now extends the other way'); };
 // v26: Drawings Manager - the PROOF list. Every row shows the real saved type + points.
 // v36 Step 2: drawings are TIME-anchored. A stored point is {t, p} where t = the bar's epoch time.
// The chart view stays index-based, so this is the ONE place that converts time <-> index.
// Every render / pick / measure path reads points through drawingPts() and uses .i;
// every write path (create / drag / convert) stores .t. Legacy {i,p} and i1/p1 drawings
// pass through drawingPts() until migrateDrawings() upgrades them (first loadDrawings/save).
function indexToTime(i){
  if(!candles.length||i==null||!isFinite(i)) return 0;
  const n=candles.length, ts=tfSeconds();
  if(i<=0) return candles[0].time + i*ts;
  if(i>=n-1) return candles[n-1].time + (i-(n-1))*ts;
  const lo=Math.floor(i), frac=i-lo;
  return candles[lo].time + frac*(candles[lo+1].time-candles[lo].time);
}
function timeToIndex(t){
  if(!candles.length||t==null||!isFinite(t)) return 0;
  const n=candles.length, ts=tfSeconds();
  if(t<=candles[0].time) return (t-candles[0].time)/ts;
  if(t>=candles[n-1].time) return (n-1)+(t-candles[n-1].time)/ts;
  let lo=0, hi=n-1;
  while(lo<hi-1){ const mid=(lo+hi)>>1; if(candles[mid].time<=t) lo=mid; else hi=mid; }
  const span=candles[lo+1].time-candles[lo].time;
  return lo+(span>0?(t-candles[lo].time)/span:0);
}
function drawingPts(d){
  let raw=(d.points&&d.points.length)?d.points:(d.i1!=null?[{i:d.i1,p:d.p1},{i:d.i2,p:d.p2}]:[]);
  return raw.map(pt=>{
    if(pt.t!=null) return {t:pt.t,p:pt.p,i:timeToIndex(pt.t)};
    if(pt.i!=null) return {t:indexToTime(pt.i),p:pt.p,i:pt.i};
    if(pt.idx!=null) return {t:indexToTime(pt.idx),p:(pt.price!=null?pt.price:pt.p),i:pt.idx}; // v36: old brush points were raw chartCoords {idx,price}
    return {t:0,p:pt.p,i:0};
  });
}
function migrateDrawings(arr){
  if(!arr||!arr.length||!candles.length) return false;
  let changed=false;
  arr.forEach(d=>{
    if(!d) return;
    if(d.i1!=null && (!d.points||!d.points.length)){
      d.points=[{t:indexToTime(d.i1),p:d.p1},{t:indexToTime(d.i2),p:d.p2}];
      delete d.i1; delete d.p1; delete d.i2; delete d.p2; changed=true;
    }
    (d.points||[]).forEach(pt=>{
      if(pt && pt.i!=null && pt.t==null){ pt.t=indexToTime(pt.i); delete pt.i; changed=true; }
      if(pt && pt.idx!=null && pt.t==null){ pt.t=indexToTime(pt.idx); pt.p=(pt.price!=null?pt.price:pt.p); delete pt.idx; delete pt.price; delete pt.x; delete pt.y; changed=true; }
    });
  });
  return changed;
}
 function drawingsProofText(){ let out=['ChartSee drawings - '+sym()+' '+tf()+' - '+drawings.length+' drawings:']; drawings.forEach((d,i)=>{ let pts=drawingPts(d); let p1=pts[0]?('bar '+pts[0].i+' @ '+pts[0].p):'?'; let p2=pts[1]?('bar '+pts[1].i+' @ '+pts[1].p):'?'; out.push('#'+(i+1)+' '+d.type+': P1 '+p1+' -> P2 '+p2); }); return out.join('\n'); }
 function renderDrawingsList(){ let el=$('drawingsList'); if(!el) return; $('drawingsCount').textContent=String(drawings.length); if(!drawings.length){ el.innerHTML='<div class="hint" style="margin-top:8px">No drawings on this tab yet.</div>'; return; } el.innerHTML=drawings.map((d,i)=>{ let pts=drawingPts(d); let p1=pts[0]?('P1 bar '+pts[0].i+' @ '+pts[0].p):'P1 ?'; let p2=pts[1]?('P2 bar '+pts[1].i+' @ '+pts[1].p):'P2 ?'; let two=pts.length===2; let sel=(i===selectedDrawing)?' sel':''; let typeCtl=two?('<select data-conv="'+i+'"><option value="trend"'+(d.type==='trend'?' selected':'')+'>Trendline</option><option value="ray"'+(d.type==='ray'?' selected':'')+'>Ray</option><option value="extline"'+(d.type==='extline'?' selected':'')+'>Extended Line</option><option value="hline"'+(d.type==='hline'?' selected':'')+'>Horizontal</option><option value="vline"'+(d.type==='vline'?' selected':'')+'>Vertical</option><option value="info"'+(d.type==='info'?' selected':'')+'>Info Line</option><option value="angle"'+(d.type==='angle'?' selected':'')+'>Trend Angle</option></select>'):('<span>'+d.type+' (multi-point)</span>'); return '<div class="drow'+sel+'" data-row="'+i+'"><b>#'+(i+1)+'</b>'+typeCtl+'<span class="pts">'+p1+' -> '+p2+'</span><button data-del="'+i+'" class="miniBtn danger">X</button></div>'; }).join('');
  el.querySelectorAll('[data-row]').forEach(row=>{ row.onclick=(e)=>{ if(e.target.closest('select')||e.target.closest('button')) return; let i=parseInt(row.dataset.row); selectDrawing(i); renderDrawingsList(); }; });
  el.querySelectorAll('[data-conv]').forEach(sel=>{ sel.onchange=()=>{ let i=parseInt(sel.dataset.conv); let d=drawings[i]; if(!d) return; pushHistory(); d.type=sel.value; let pts=drawingPts(d); if(pts.length){ d.points=[{t:pts[0].t,p:pts[0].p},{t:pts[pts.length-1].t,p:pts[pts.length-1].p}]; delete d.i1; delete d.p1; delete d.i2; delete d.p2; } saveDrawings(); draw(); renderDrawingsList(); log('Converted drawing #'+(i+1)+' to '+sel.value); }; });
  el.querySelectorAll('[data-del]').forEach(btn=>{ btn.onclick=()=>{ let i=parseInt(btn.dataset.del); pushHistory(); drawings.splice(i,1); selectDrawing(-1); saveDrawings(); draw(); renderDrawingsList(); }; }); }
 function openDrawingsManager(){ renderDrawingsList(); $('drawingsDialog').classList.add('open'); }
 $('drawingsMgrBtn').onclick=openDrawingsManager;
 $('drawingsCopyProof').onclick=async()=>{ let txt=drawingsProofText(); try{ await navigator.clipboard.writeText(txt); $('drawingsProofHint').textContent='Copied - paste it as proof.'; }catch(e){ let ta=document.createElement('textarea'); ta.value=txt; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); $('drawingsProofHint').textContent='Copied - paste it as proof.'; }catch(e2){ $('drawingsProofHint').textContent='Copy failed - screenshot the list instead.'; } ta.remove(); } }; $('drawDone').onclick=()=>selectDrawing(-1); }
function saveDrawings(){ const tab=getActiveTabState(); if(!tab) return; try{ migrateDrawings(drawings); localStorage.setItem('chartsee_draw_'+tab.id, JSON.stringify(drawings)); }catch(e){} }
function loadDrawings(){ const tab=getActiveTabState(); if(!tab) return; try{ drawings=JSON.parse(localStorage.getItem('chartsee_draw_'+tab.id)||'[]'); if(migrateDrawings(drawings)) saveDrawings(); }catch(e){ drawings=[]; } }
/* v22: dead handler removed - #drawToolbar clicks are owned by the .toolGrpBtn flyout handler + setActiveTool() below. The old handler set activeTool=undefined (group buttons have data-group, not data-tool) and was overwritten by the flyout handler anyway. */
function drawDrawings(ctx, X, Y, chartW, chartH){
  _bindDrawProps();
  if(hideDrawings) return;
  // Helper: get points for any drawing (new points[] or legacy i1/p1/i2/p2)
  function ptsOf(d){ return drawingPts(d); }
  function ptXY(pt){ return {x:X(pt.i-view.start), y:Y(pt.p)}; }
  // Replay: dim future? not needed
  if(brushPoints && brushPoints.length>1){ ctx.strokeStyle=drawColor(); ctx.lineWidth=2; ctx.beginPath(); brushPoints.forEach((pt,ii)=>{ let q={x:X(pt.i-view.start), y:Y(pt.price!=null?pt.price:pt.p)}; if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.stroke(); }
  drawings.forEach((d,di)=>{
    if(d.hidden) return;
    let pts=ptsOf(d); if(!pts.length && !['tableDraw','emoji','anchoredVWAP','volumeProfile','ghost','barsPattern'].includes(d.type)) return;
    let col=d.color||'#2962ff', w=d.width||1.5, isSel=(di===selectedDrawing);
    let x1=pts[0]?X(pts[0].i-view.start):0, y1=pts[0]?Y(pts[0].p):0, x2=pts[1]?X(pts[1].i-view.start):x1, y2=pts[1]?Y(pts[1].p):y1;
    if(d.style==='dashed') ctx.setLineDash([6,4]); else ctx.setLineDash([]);
    // --- Legacy + basic ---
    if(d.type==='trend'){ let _sx1=x1, _sy1=y1, _sx2=x2, _sy2=y2; if(x1===x2){ if(d.extend==='both'){ _sy1=0; _sy2=chartH||600; } else if(d.extend==='right'){ if(y2>y1) _sy2=chartH||600; else _sy1=0; } } else { let _sl=(y2-y1)/(x2-x1); if(d.extend==='right'){ _sx2=chartW; _sy2=y1+_sl*(chartW-x1); } if(d.extend==='both'){ _sx1=0; _sy1=y1+_sl*(0-x1); _sx2=chartW; _sy2=y1+_sl*(chartW-x1); } } ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(_sx1,_sy1); ctx.lineTo(_sx2,_sy2); ctx.stroke(); if(d.text){ ctx.fillStyle=col; ctx.font='11px system-ui'; ctx.fillText(d.text,(x1+x2)/2,y1-6); } }
    else if(d.type==='ray'){
  // v24: Ray = start at P1, pass through P2, keep going in the AIMED direction only.
  // Aim right -> right edge. Aim left -> left edge. Straight up/down -> vertical to top/bottom edge.
  let _ex, _ey;
  if(x1===x2 && y1===y2){ /* v28: degenerate P1==P2 ray (old click-click) - draw nothing, not a phantom vertical line */ }
  else if(x2>x1){ _ex=chartW; _ey=y1+(y2-y1)*(chartW-x1)/(x2-x1); }
  else if(x2<x1){ _ex=0; _ey=y1+(y2-y1)*(0-x1)/(x2-x1); }
  else { _ex=x1; _ey=(y2>y1)?(chartH||600):0; }
  ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(_ex,_ey); ctx.stroke(); }
    else if(d.type==='extline'){ ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); if(x1===x2){ ctx.moveTo(x1,0); ctx.lineTo(x1,chartH||600); } else { ctx.moveTo(0,y1+(y2-y1)*(0-x1)/(x2-x1)); ctx.lineTo(chartW,y1+(y2-y1)*(chartW-x1)/(x2-x1)); } ctx.stroke(); }
    else if(d.type==='info'||d.type==='angle'){ ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); let _mp1=pts[0]?pts[0].p:0, _mp2=pts[1]?pts[1].p:0, dp=Math.abs(_mp2-_mp1), pct=_mp1?dp/Math.abs(_mp1)*100:0, bars=Math.round(Math.abs((pts[1]?pts[1].i:0)-(pts[0]?pts[0].i:0))); let ang=Math.atan2(y2-y1,x2-x1)*180/Math.PI; ctx.fillStyle=col; ctx.font='11px system-ui'; ctx.fillText((d.type==='angle'?'Angle '+ang.toFixed(1)+'°  ':'')+'Δ '+dp.toFixed(2)+'  '+pct.toFixed(2)+'%  '+bars+' bars', (x1+x2)/2, Math.min(y1,y2)-6); }
    else if(d.type==='hline'){ ctx.strokeStyle=col; ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(0,y1); ctx.lineTo(chartW,y1); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle=col; ctx.fillText((d.text||'')+' '+(pts[0]?pts[0].p:0).toFixed(2), chartW-110, y1-4); }
    else if(d.type==='hray'){ ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(chartW,y1); ctx.stroke(); ctx.fillStyle=col; ctx.font='11px system-ui'; ctx.fillText((d.text||'')+' '+(pts[0]?pts[0].p:0).toFixed(2), chartW-110, y1-4); }
    else if(d.type==='vline'){ ctx.strokeStyle=col; ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(x1,0); ctx.lineTo(x1,chartH||1000); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle=col; ctx.fillText(d.text||new Date((pts[0]?pts[0].t:0)*1000||0).toLocaleString(), x1+4, 14); }
    else if(d.type==='crossline'){ ctx.strokeStyle=col; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(0,y1); ctx.lineTo(chartW,y1); ctx.moveTo(x1,0); ctx.lineTo(x1,chartH||1000); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle=col; ctx.fillText((pts[0]?pts[0].p:0).toFixed(2)+' @ '+new Date((pts[0]?pts[0].t:0)*1000||0).toLocaleString(), x1+4, y1-4); }
    else if(d.type==='rect'){ ctx.fillStyle=col+'33'; ctx.strokeStyle=col; ctx.lineWidth=w; ctx.fillRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1)); ctx.strokeRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1)); if(d.text){ ctx.fillStyle=col; ctx.font='11px system-ui'; ctx.fillText(d.text,Math.min(x1,x2)+4,Math.min(y1,y2)-4); } }
    else if(d.type==='rotatedRect'){ let ang=Math.atan2(y2-y1,x2-x1); ctx.save(); ctx.translate((x1+x2)/2,(y1+y2)/2); ctx.rotate(ang); let ww=Math.hypot(x2-x1,y2-y1), hh=ww*0.4; ctx.fillStyle=col+'33'; ctx.strokeStyle=col; ctx.fillRect(-ww/2,-hh/2,ww,hh); ctx.strokeRect(-ww/2,-hh/2,ww,hh); ctx.restore(); }
    else if(d.type==='circle'||d.type==='ellipse'){ let rx=Math.abs(x2-x1), ry=d.type==='circle'?rx:Math.abs(y2-y1); ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.ellipse((x1+x2)/2,(y1+y2)/2,rx||10,ry||10,0,0,Math.PI*2); ctx.stroke(); ctx.fillStyle=col+'22'; ctx.fill(); }
    else if(d.type==='triangleShape'||d.type==='trianglePat'){ if(pts.length>=3){ ctx.fillStyle=col+'33'; ctx.strokeStyle=col; ctx.beginPath(); pts.slice(0,3).forEach((pt,ii)=>{ let q=ptXY(pt); if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
    else if(d.type==='fib'||d.type==='fibExt'){ let levels=d.type==='fib'?[[0,'0%'],[0.236,'23.6%'],[0.382,'38.2%'],[0.5,'50%'],[0.618,'61.8%'],[0.786,'78.6%'],[1,'100%']]:[[0,'0%'],[0.382,'38.2%'],[0.618,'61.8%'],[1,'100%'],[1.272,'127.2%'],[1.618,'161.8%'],[2,'200%']]; levels.forEach(([lv,lab])=>{ let y=y1+(y2-y1)*lv; ctx.strokeStyle=col; ctx.setLineDash([4,3]); ctx.beginPath(); ctx.moveTo(Math.min(x1,x2),y); ctx.lineTo(Math.max(x1,x2),y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='#d1d4dc'; ctx.textAlign='right'; ctx.fillText(lab+'  '+(((pts[0]?pts[0].p:0)+((pts[1]?pts[1].p:0)-(pts[0]?pts[0].p:0))*lv)).toFixed(2), Math.max(x1,x2)-4, y-3); ctx.textAlign='left'; }); }
    else if(d.type==='fibChannel'){ let dx=x2-x1, dy=y2-y1; [0,0.382,0.5,0.618,1].forEach(lv=>{ ctx.strokeStyle=col; ctx.setLineDash([4,3]); ctx.beginPath(); ctx.moveTo(x1, y1+dy*lv); ctx.lineTo(x2, y2+dy*lv); ctx.stroke(); ctx.setLineDash([]); }); }
    else if(d.type==='fibWedge'){ let dx=x2-x1, dy=y2-y1; [0,0.5,1].forEach(lv=>{ ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2, y1+dy*lv); ctx.stroke(); }); }
    else if(d.type==='fibTimezone'){ let base=pts[0]?.i||0, span=(pts[1]?.i||base+10)-base; [0,1,2,3,5,8,13,21].forEach(f=>{ let xx=X(base+span*f-view.start); ctx.strokeStyle=col; ctx.setLineDash([4,3]); ctx.beginPath(); ctx.moveTo(xx,0); ctx.lineTo(xx,chartH||1000); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle=col; ctx.fillText('Fib '+f, xx+2, 12); }); }
    else if(d.type==='fibFan'){ [0.382,0.5,0.618,1].forEach(lv=>{ ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2, y1+(y2-y1)*lv); ctx.stroke(); }); }
    else if(d.type==='fibArc'||d.type==='fibSpiral'){ let r=Math.hypot(x2-x1,y2-y1); [0.382,0.5,0.618,1].forEach(lv=>{ ctx.strokeStyle=col; ctx.beginPath(); ctx.arc(x1,y1,r*lv,0,Math.PI*2); ctx.stroke(); }); }
    else if(d.type==='gannFan'){ let _s0=(x2-x1)?(y2-y1)/(x2-x1):-1; if(!isFinite(_s0)||_s0===0) _s0=-1; [[1,1,'1x1'],[1,2,'1x2'],[2,1,'2x1'],[1,4,'1x4'],[4,1,'4x1']].forEach(([a,b,lab])=>{ let _sl=_s0*(a/b); let _ye=y1+_sl*(chartW-x1); ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(chartW,_ye); ctx.stroke(); ctx.fillStyle=col; ctx.fillText(lab, chartW-40, Math.max(10,Math.min((chartH||600)-4,_ye-4))); }); }
    else if(d.type==='gannBox'){ ctx.strokeStyle=col; ctx.strokeRect(Math.min(x1,x2),Math.min(y1,y2),Math.abs(x2-x1),Math.abs(y2-y1)); ctx.beginPath(); ctx.moveTo(Math.min(x1,x2),Math.max(y1,y2)); ctx.lineTo(Math.max(x1,x2),Math.min(y1,y2)); ctx.stroke(); }
    else if(d.type==='channel'){ if(pts.length>=3){ let a=ptXY(pts[0]), b=ptXY(pts[1]), c=ptXY(pts[2]); let dx=b.x-a.x, dy=b.y-a.y; let offX=c.x-a.x, offY=c.y-a.y; ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.moveTo(a.x+offX,a.y+offY); ctx.lineTo(b.x+offX,b.y+offY); ctx.stroke(); } }
    else if(d.type==='regression'){ if(pts.length>=2){ let sIdx=Math.min(pts[0]?pts[0].i:0,pts[1]?pts[1].i:0), eIdx=Math.max(pts[0]?pts[0].i:0,pts[1]?pts[1].i:0); let seg=candles.slice(sIdx,eIdx+1); if(seg.length>2){ let n=seg.length, sx=0, sy=0, sxx=0, sxy=0; seg.forEach((c,ii)=>{ sx+=ii; sy+=c.close; sxx+=ii*ii; sxy+=ii*c.close; }); let slope=(n*sxy-sx*sy)/(n*sxx-sx*sx||1), inter=(sy-slope*sx)/n; let sd=Math.sqrt(seg.reduce((acc,c,ii)=>acc+Math.pow(c.close-(inter+slope*ii),2),0)/n); [0,-1,1].forEach(m=>{ ctx.strokeStyle=col; ctx.setLineDash(m? [4,3]:[]); ctx.beginPath(); ctx.moveTo(X(sIdx-view.start), Y(inter+m*sd)); ctx.lineTo(X(eIdx-view.start), Y(inter+slope*(n-1)+m*sd)); ctx.stroke(); ctx.setLineDash([]); }); } } }
    else if(d.type==='flatChannel'){ if(pts.length>=3){ let a=ptXY(pts[0]), b=ptXY(pts[1]), c=ptXY(pts[2]); ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,a.y); ctx.moveTo(a.x,a.y); ctx.lineTo(c.x,c.y); ctx.stroke(); } else { ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(0,y1); ctx.lineTo(chartW,y1); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); } }
    else if(d.type==='disjoint'){ if(pts.length>=4){ ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(X(pts[0].i-view.start),Y(pts[0].p)); ctx.lineTo(X(pts[1].i-view.start),Y(pts[1].p)); ctx.moveTo(X(pts[2].i-view.start),Y(pts[2].p)); ctx.lineTo(X(pts[3].i-view.start),Y(pts[3].p)); ctx.stroke(); } }
    else if(d.type==='pitchfork'){ if(pts.length>=3){ let a=ptXY(pts[0]), b=ptXY(pts[1]), c=ptXY(pts[2]); let mx=(b.x+c.x)/2, my=(b.y+c.y)/2; let _sl=(mx-a.x)?(my-a.y)/(mx-a.x):0; let _ex=(mx>=a.x)?chartW:0; let _lx=(mx>=a.x)?Math.min(chartW-50,a.x+4):Math.max(4,a.x-50); ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(_ex, a.y+_sl*(_ex-a.x)); ctx.moveTo(b.x,b.y); ctx.lineTo(_ex, b.y+_sl*(_ex-b.x)); ctx.moveTo(c.x,c.y); ctx.lineTo(_ex, c.y+_sl*(_ex-c.x)); ctx.stroke(); ctx.fillStyle=col; ctx.fillText('Median', _lx, a.y+_sl*(_lx-a.x)-4); } }
    else if(d.type==='harmonic'){ if(pts.length>=2){ ctx.strokeStyle=col; ctx.beginPath(); pts.forEach((pt,ii)=>{ let q=ptXY(pt); if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.stroke(); ['X','A','B','C','D'].forEach((L,ii)=>{ if(pts[ii]){ let q=ptXY(pts[ii]); ctx.fillStyle=col; ctx.fillText(L, q.x+4, q.y-4); } }); } }
    else if(d.type==='hs'){ if(pts.length>=2){ ctx.strokeStyle=col; ctx.beginPath(); pts.forEach((pt,ii)=>{ let q=ptXY(pt); if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.stroke(); ['L','S','H','S','L'].forEach((L,ii)=>{ if(pts[ii]){ let q=ptXY(pts[ii]); ctx.fillStyle=col; ctx.fillText(L, q.x+4, q.y-4); } }); } }
    else if(d.type==='elliott'){ if(pts.length>=2){ ctx.strokeStyle=col; ctx.beginPath(); pts.forEach((pt,ii)=>{ let q=ptXY(pt); if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.stroke(); ['1','2','3','4','5','A','B','C'].forEach((L,ii)=>{ if(pts[ii]){ let q=ptXY(pts[ii]); ctx.fillStyle=col; ctx.fillText(L, q.x+4, q.y-4); } }); } }
    else if(d.type==='cycle'){ let span=Math.abs((pts[1]?pts[1].i:0)-(pts[0]?pts[0].i:0))||10; for(let k=0;k<8;k++){ let xx=X((pts[0]?pts[0].i:0)+k*span-view.start); ctx.strokeStyle=col; ctx.setLineDash([4,3]); ctx.beginPath(); ctx.moveTo(xx,0); ctx.lineTo(xx,chartH||1000); ctx.stroke(); ctx.setLineDash([]); } }
    else if(d.type==='longPos'||d.type==='shortPos'){ if(pts.length>=3){ let entry=pts[0].p, sl=pts[1].p, tp=pts[2].p; let isLong=d.type==='longPos'; let risk=Math.abs(entry-sl), reward=Math.abs(tp-entry), rr=reward/(risk||1); ctx.fillStyle=isLong?'rgba(8,153,129,0.25)':'rgba(242,54,69,0.25)'; ctx.fillRect(0,Math.min(Y(tp),Y(entry)),chartW,Math.abs(Y(entry)-Y(tp))); ctx.fillStyle=isLong?'rgba(242,54,69,0.25)':'rgba(8,153,129,0.25)'; ctx.fillRect(0,Math.min(Y(entry),Y(sl)),chartW,Math.abs(Y(sl)-Y(entry))); ctx.fillStyle='#fff'; ctx.font='bold 11px system-ui'; ctx.fillText((isLong?'LONG':'SHORT')+'  RR 1:'+rr.toFixed(2)+'  Entry '+entry.toFixed(2)+'  SL '+sl.toFixed(2)+'  TP '+tp.toFixed(2), 8, Y(entry)-6); [entry,sl,tp].forEach(v=>{ ctx.strokeStyle=col; ctx.beginPath(); let _x0=(window.csExtendLines===false)?Math.max(0,chartW-140):0; ctx.moveTo(_x0,Y(v)); ctx.lineTo(chartW,Y(v)); ctx.stroke(); }); } }
    else if(d.type==='barsPattern'){ if(pts.length>=2){ let sIdx=Math.min(pts[0]?pts[0].i:0,pts[1]?pts[1].i:0), eIdx=Math.max(pts[0]?pts[0].i:0,pts[1]?pts[1].i:0); let seg=candles.slice(sIdx,eIdx+1); seg.forEach((c,ii)=>{ let x=X(eIdx+ii-view.start); if(x>chartW) return; ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x,Y(c.high)); ctx.lineTo(x,Y(c.low)); ctx.stroke(); }); ctx.fillStyle=col; ctx.fillText('Bars Pattern (projected)', X(eIdx-view.start)+4, 14); } }
    else if(d.type==='ghost'){ let n=Math.min(20, candles.length); for(let ii=0;ii<n;ii++){ let c=candles[candles.length-n+ii]; let x=X(view.end-view.start+ii); /* ghost projects past right edge */ if(x>chartW) break; ctx.strokeStyle=col; ctx.globalAlpha=0.5; ctx.beginPath(); ctx.moveTo(x,Y(c.high)); ctx.lineTo(x,Y(c.low)); ctx.stroke(); ctx.globalAlpha=1; } }
    else if(d.type==='anchoredVWAP'){ let aIdx=(pts[0]?pts[0].i:0); let cumPV=0, cumV=0; candles.forEach((c,ii)=>{ if(ii<aIdx) return; let tp=(c.high+c.low+c.close)/3; cumPV+=tp*(c.volume||1000); cumV+=(c.volume||1000); let vwap=cumPV/(cumV||1); let x=X(ii-view.start); if(ii>=view.start&&ii<view.end){ ctx.fillStyle=col; ctx.fillRect(x-1, Y(vwap)-1, 2, 2); } }); ctx.fillStyle=col; ctx.fillText('Anchored VWAP from bar '+aIdx, X(Math.min(aIdx,view.end-1)-view.start)+4, 14); }
    else if(d.type==='volumeProfile'){ if(pts.length>=2){ let lo=Math.min(pts[0].p,pts[1].p), hi=Math.max(pts[0].p,pts[1].p); let bins=12; for(let b=0;b<bins;b++){ let bp=lo+(hi-lo)*b/bins; let vol=50+Math.random()*100; ctx.fillStyle=col; ctx.globalAlpha=0.6; ctx.fillRect(0, Y(bp+(hi-lo)/bins), vol, (Y(lo)-Y(hi))/bins); ctx.globalAlpha=1; } ctx.fillStyle=col; ctx.fillText('Volume Profile (range) — live volume needs MT5 tick history', 8, 14); } }
    else if(d.type==='measurePrice'||d.type==='measureDate'||d.type==='measureBoth'||d.type==='measure'){ ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); let _mp1=pts[0]?pts[0].p:0, _mp2=pts[1]?pts[1].p:0, dp=Math.abs(_mp2-_mp1), pct=_mp1?dp/Math.abs(_mp1)*100:0, bars=Math.round(Math.abs((pts[1]?pts[1].i:0)-(pts[0]?pts[0].i:0))); ctx.fillStyle=col; ctx.fillText('Δ '+dp.toFixed(2)+' ('+pct.toFixed(2)+'%)  '+bars+' bars', (x1+x2)/2, Math.min(y1,y2)-6); }
    else if(d.type==='polyline'){ if(pts.length>=2){ ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); pts.forEach((pt,ii)=>{ let q=ptXY(pt); if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.stroke(); } }
    else if(d.type==='path'||d.type==='curve'){ if(pts.length>=3){ ctx.strokeStyle=col; ctx.beginPath(); let a=ptXY(pts[0]), b=ptXY(pts[1]), c=ptXY(pts[2]); ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(b.x,b.y,c.x,c.y); ctx.stroke(); } }
    else if(d.type==='arc'){ if(pts.length>=2){ ctx.strokeStyle=col; ctx.beginPath(); ctx.arc((x1+x2)/2,(y1+y2)/2, Math.hypot(x2-x1,y2-y1)/2, 0, Math.PI); ctx.stroke(); } }
    else if(d.type==='brush'||d.type==='highlighter'){ if(d.points&&d.points.length>1){ ctx.strokeStyle=col; ctx.lineWidth=d.type==='highlighter'?10:w; ctx.globalAlpha=d.type==='highlighter'?0.35:1; ctx.beginPath(); d.points.forEach((pt,ii)=>{ let q=ptXY(pt); if(ii==0) ctx.moveTo(q.x,q.y); else ctx.lineTo(q.x,q.y); }); ctx.stroke(); ctx.globalAlpha=1; ctx.lineWidth=w; } }
    else if(d.type==='arrow'||d.type==='arrowMark'){ ctx.strokeStyle=col; ctx.lineWidth=w; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); let ang=Math.atan2(y2-y1,x2-x1); ctx.fillStyle=col; ctx.beginPath(); ctx.moveTo(x2,y2); ctx.lineTo(x2-12*Math.cos(ang-0.4), y2-12*Math.sin(ang-0.4)); ctx.lineTo(x2-12*Math.cos(ang+0.4), y2-12*Math.sin(ang+0.4)); ctx.closePath(); ctx.fill(); }
    else if(d.type==='dot'){ ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x1,y1,4,0,Math.PI*2); ctx.fill(); }
    else if(d.type==='arrowCursor'){ ctx.fillStyle=col; ctx.beginPath(); ctx.moveTo(x1,y1-10); ctx.lineTo(x1+6,y1+6); ctx.lineTo(x1,y1+2); ctx.lineTo(x1-6,y1+6); ctx.closePath(); ctx.fill(); }
    else if(d.type==='demo'){ ctx.strokeStyle=col; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x1,y1,18,0,Math.PI*2); ctx.stroke(); ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x1,y1,3,0,Math.PI*2); ctx.fill(); }
    else if(d.type==='text'){ ctx.fillStyle=col; ctx.font='bold 12px system-ui'; ctx.fillText(d.text||'', x1, y1); }
    else if(d.type==='priceNote'){ ctx.strokeStyle=col; ctx.setLineDash([6,4]); ctx.beginPath(); ctx.moveTo(0,y1); ctx.lineTo(chartW,y1); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle=col; ctx.fillRect(chartW-110, y1-10, 110, 18); ctx.fillStyle='#fff'; ctx.fillText((d.text||'Note')+' '+(pts[0]?pts[0].p:0).toFixed(2), chartW-105, y1+3); }
    else if(d.type==='pin'){ ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x1,y1-8,8,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x1-6,y1-12); ctx.lineTo(x1+6,y1-12); ctx.closePath(); ctx.fill(); ctx.fillStyle='#fff'; ctx.fillText('📍 '+(d.text||'Pin'), x1+10, y1-10); }
    else if(d.type==='callout'){ ctx.fillStyle='rgba(0,0,0,0.8)'; ctx.fillRect(x1, y1-30, 160, 28); ctx.fillStyle='#fff'; ctx.font='11px system-ui'; ctx.fillText(d.text||'Callout', x1+6, y1-12); ctx.strokeStyle=col; ctx.beginPath(); ctx.moveTo(x1+10,y1-2); ctx.lineTo(x2,y2); ctx.stroke(); }
    else if(d.type==='tableDraw'){ ctx.fillStyle='rgba(0,0,0,0.85)'; ctx.fillRect(x1,y1,180,70); ctx.fillStyle='#fff'; ctx.font='11px system-ui'; ctx.fillText(d.text||'Table: Entry / SL / TP', x1+8, y1+16); ctx.fillText('RR 1:2  •  TP1 60  TP2 80', x1+8, y1+34); ctx.fillText('SL 30-35  •  Risk 1%', x1+8, y1+52); }
    else if(d.type==='emoji'){ ctx.font='22px system-ui'; ctx.fillText(d.text||'😀', x1, y1); }
    ctx.setLineDash([]);
    if(isSel){ let handles=pts.map(pt=>ptXY(pt)); handles.forEach((h,hi)=>{ ctx.fillStyle=hi===0?'#2962ff':'#fff'; ctx.strokeStyle='#2962ff'; ctx.fillRect(h.x-5,h.y-5,10,10); ctx.strokeRect(h.x-5,h.y-5,10,10); }); } // v27: P1 handle is blue so the ray start / direction is visible
    if(isSel){ ctx.font='bold 10px system-ui'; let _tl=d.type.toUpperCase(); let _tw=ctx.measureText(_tl).width+10; ctx.fillStyle='rgba(0,0,0,0.72)'; ctx.fillRect(x1+8,y1-22,_tw,15); ctx.fillStyle='#fff'; ctx.fillText(_tl,x1+13,y1-11); } // v26: selected drawing prints its REAL type on the chart
  });
  // v23: multi-point guide - dashed line from last clicked point to cursor (Channel / Pitchfork / Harmonic / etc.)
  if(previewPt && pendingPoints.length && MULTI_POINTS[activeTool] && !drawStart){
    let _lp=(activeTool==='flatChannel'&&pendingPoints.length>=2)?pendingPoints[0]:pendingPoints[pendingPoints.length-1]; // flatChannel: 3rd click ends the ANGLED line from P1, so the guide must start at P1
    ctx.strokeStyle=drawColor(); ctx.setLineDash([4,3]); ctx.beginPath();
    ctx.moveTo(X(timeToIndex(_lp.t)-view.start), Y(_lp.p)); ctx.lineTo(X(previewPt.i-view.start), Y(previewPt.p)); ctx.stroke(); ctx.setLineDash([]);
  } // v34: close v23 block here - v30 below must NOT be nested inside v23's !drawStart guard
  // v30: 2-point rubber-band preview (ray / trend / fib / shapes / ...) - was missing: 2-point tools use drawStart, not pendingPoints, so the v23 guide never ran for them. Dashed P1->cursor; ray extends in the AIMED direction, same math as the real ray render.
  if(previewPt && drawStart && !dragMode && !MULTI_POINTS[activeTool] && !['brush','highlighter','zoom','longPos','shortPos','hline','vline'].includes(activeTool)){
    let _x1=X(drawStart.idx-view.start), _y1=Y(drawStart.price), _x2=X(previewPt.idx-view.start), _y2=Y(previewPt.price);
    ctx.strokeStyle=drawColor(); ctx.lineWidth=drawWidth(); ctx.setLineDash([5,5]); ctx.beginPath();
    if(activeTool==='ray'){
      if(_x1===_x2 && _y1===_y2){ /* zero length - nothing to preview */ }
      else if(_x2>_x1){ ctx.moveTo(_x1,_y1); ctx.lineTo(chartW, _y1+(_y2-_y1)*(chartW-_x1)/(_x2-_x1)); }
      else if(_x2<_x1){ ctx.moveTo(_x1,_y1); ctx.lineTo(0, _y1+(_y2-_y1)*(0-_x1)/(_x2-_x1)); }
      else { ctx.moveTo(_x1,_y1); ctx.lineTo(_x1, (_y2>_y1)?chartH:0); }
    } else {
      ctx.moveTo(_x1,_y1); ctx.lineTo(_x2,_y2);
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
}
let indCat='myscripts';
const BUILTIN=[
  {n:'EMA', d:'Exponential Moving Average - trend, 50/200 cross', cat:'technicals', code:'script "EMA 50/200" on chart\nfastLen = input_int("Fast Length", 50, 1, 500)\nslowLen = input_int("Slow Length", 200, 1, 500)\nfast = ema(close, fastLen)\nslow = ema(close, slowLen)\nline(fast, color="#f5c518", name="EMA50")\nline(slow, color="#2962ff", name="EMA200")', inputs:[{name:"Fast Length", type:"int", default:50, min:1, max:500},{name:"Slow Length", type:"int", default:200, min:1, max:500}]},
  {n:'SMA', d:'Simple Moving Average - 20 / 50', cat:'technicals', code:'script "SMA 20/50" on chart\nfastLen = input_int("Fast Length", 20, 1, 500)\nslowLen = input_int("Slow Length", 50, 1, 500)\nline(sma(close, fastLen), color="#f5c518", name="SMA20")\nline(sma(close, slowLen), color="#2962ff", name="SMA50")', inputs:[{name:"Fast Length", type:"int", default:20, min:1, max:500},{name:"Slow Length", type:"int", default:50, min:1, max:500}]},
  {n:'RSI', d:'RSI 14 - momentum 0-100, >70 overbought, <30 oversold', cat:'technicals', code:'script "RSI 14" on chart\nrsiLen = input_int("Length", 14, 1, 100)\nr = rsi(close, rsiLen)\nline(r, color="#f5c518", name="RSI14")', inputs:[{name:"Length", type:"int", default:14, min:1, max:100}]},
  {n:'MACD', d:'MACD - trend + momentum (EMA 12/26 signal 9)', cat:'technicals', code:'script "MACD" on chart\nfastLen = input_int("Fast Length", 12, 1, 100)\nslowLen = input_int("Slow Length", 26, 1, 100)\nsigLen = input_int("Signal Length", 9, 1, 100)\nm = macd(close, fastLen, slowLen, sigLen)\nline(m["macd"], color="#2962ff", name="MACD")\nline(m["signal"], color="#f23645", name="MACD Signal")\nline(m["hist"], color="#787b86", name="MACD Histogram")', inputs:[{name:"Fast Length", type:"int", default:12, min:1, max:100},{name:"Slow Length", type:"int", default:26, min:1, max:100},{name:"Signal Length", type:"int", default:9, min:1, max:100}]},
  {n:'Bollinger Bands', d:'Volatility bands - SMA 20 +/- 2 sigma', cat:'technicals', code:'script "Bollinger" on chart\nbbLen = input_int("Length", 20, 1, 100)\nbbMult = input_float("Multiplier", 2.0, 0.1, 5.0, step=0.1)\nb = bb(close, bbLen, bbMult)\nline(b["mid"], color="#f5c518", name="BB Mid")\nline(b["upper"], color="#089981", name="BB Upper")\nline(b["lower"], color="#f23645", name="BB Lower")', inputs:[{name:"Length", type:"int", default:20, min:1, max:100},{name:"Multiplier", type:"float", default:2.0, min:0.1, max:5.0, step:0.1}]},
  {n:'ATR', d:'Average True Range 14 - volatility, for SL sizing', cat:'technicals', code:'script "ATR 14" on chart\natrLen = input_int("Length", 14, 1, 100)\na = atr(atrLen)\nline(a, color="#2962ff", name="ATR14")', inputs:[{name:"Length", type:"int", default:14, min:1, max:100}]},
  {n:'Stochastic', d:'Stochastic 14 - momentum', cat:'technicals', code:'script "Stoch 14" on chart\nkLen = input_int("%K Length", 14, 1, 100)\ndLen = input_int("%D Length", 3, 1, 100)\ns = stoch(close, high, low, kLen, dLen)\nline(s, color="#2962ff", name="Stoch")', inputs:[{name:"%K Length", type:"int", default:14, min:1, max:100},{name:"%D Length", type:"int", default:3, min:1, max:100}]},
  {n:'VWAP', d:'Volume Weighted Average Price - intraday fair value', cat:'technicals', code:'script "VWAP" on chart\nvwapLen = input_int("Session Length", 20, 1, 500)\nline(vwap(vwapLen), color="#f5c518", name="VWAP")', inputs:[{name:"Session Length", type:"int", default:20, min:1, max:500}]},
  {n:'SMC BOS/CHOCH', d:'Break of Structure - trend change', cat:'smc', action:'bos'},
  {n:'SMC FVG', d:'Fair Value Gap - imbalance, price often fills', cat:'smc', action:'fvg'},
  {n:'SMC Order Blocks', d:'Order Blocks - Buy/Sell Zones from last swing', cat:'smc', action:'ob'},
  {n:'Premium / Discount', d:'50% Equilibrium - Premium above, Discount below', cat:'smc', action:'pd'},
];
// FIX Attach/Detach - 2026-12-10 - Root cause: detach buttons lived in #left (hidden) + #indList (does not exist in Index.html) + SMC overlays were hidden checkboxes in #smcState (display:none).
// Old BOS flood is NOT a SeeLang script - it is SMC overlay controlled by showBOS checkbox (checked by default). Deleting attachedScripts does NOT remove it.
// This fix makes Indicators dialog the single source of truth: Attached + SMC overlays + My Scripts, all visible, all detachable. Plus a floating Attached card on the chart so you can detach without opening any dialog.
// #left stays hidden - this fix does NOT bring back #left.
async function renderIndDialog(){
  let q=($('indSearch').value||'').toLowerCase();
  let list=[];
  if(indCat==='myscripts'){
    try{
      let raw=null;
      try{ raw=await (await fetch(API+'/indicators/seelang-list')).json(); }catch(e){}
      if(!raw || raw.ok===false){ try{ raw=await (await fetch(API+'/indicators/seescript-list')).json(); }catch(e){} }
      list=(Array.isArray(raw)?raw:(raw&&raw.scripts?raw.scripts:[])).map(x=>({n:x.name, d:'My Script - '+(x.category||'My Scripts')+' - click to add', cat:'myscripts', code:x.code}));
    }catch(e){ list=[]; }
  } else if(indCat==='favorites'){ list=BUILTIN.slice(0,3); }
  else if(indCat==='community'){ list=[{n:'Community - coming soon', d:'Community script sharing will be added later. For now use My Scripts.', cat:'community'}]; }
  else { list=BUILTIN.filter(b=>b.cat===indCat); }
  if(q) list=list.filter(x=>x.n.toLowerCase().includes(q)||x.d.toLowerCase().includes(q));
  // --- Attached section - always at top, regardless of filter - this is the detach function ---
  let attachedNames=Object.keys(attachedScripts||{});
  let smcDefs=[
    {n:'FVG', id:'showFVG', d:'Fair Value Gap overlay - SMC'},
    {n:'OB', id:'showOB', d:'Order Block overlay - SMC'},
    {n:'BOS', id:'showBOS', d:'Break of Structure overlay - SMC - this is the 26 BOS flood in your screenshots'},
    {n:'PD', id:'showPD', d:'Premium / Discount overlay - SMC'},
    {n:'EMA', id:'showEMA', d:'EMA overlay'},
  ];
  let smcOn=smcDefs.filter(x=>{ try{ return $(x.id) && $(x.id).checked; }catch(e){ return false; } }).length;
  let attachedHtml='';
  if(attachedNames.length || smcOn){
    attachedHtml='<div style="padding:12px 16px;border-bottom:1px solid #e0e3eb;background:#fff8e1"><div style="display:flex;justify-content:space-between;align-items:center"><b>Attached - '+attachedNames.length+' scripts + '+smcOn+' SMC overlays</b><button id="indDetachAll" style="background:#f23645;color:#fff;border:none;padding:6px 12px;border-radius:6px;cursor:pointer">Detach All</button></div>';
    attachedNames.forEach(n=>{
      attachedHtml+='<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #f0f3fa"><span style="flex:1"><b>'+n+'</b> <span style="color:#787b86;font-size:11px">SeeLang script</span></span><button data-detach="'+n+'" style="background:#fff;border:1px solid #e0e3eb;padding:4px 10px;border-radius:6px;cursor:pointer">Detach</button></div>';
    });
    smcDefs.forEach(x=>{
      let on=false; try{ on=$(x.id) && $(x.id).checked; }catch(e){}
      if(on){
        attachedHtml+='<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #f0f3fa"><span style="flex:1"><b>'+x.n+'</b> <span style="color:#787b86;font-size:11px">SMC overlay - ON - uncheck to remove BOS/FVG/OB</span></span><button data-smc-off="'+x.id+'" style="background:#fff;border:1px solid #e0e3eb;padding:4px 10px;border-radius:6px;cursor:pointer">Turn Off</button></div>';
      }
    });
    attachedHtml+='<div style="font-size:11px;color:#787b86;margin-top:6px">If BOS stays after Detach All, it is the SMC overlay above - click Turn Off on BOS. Deleting scripts alone does NOT remove BOS.</div></div>';
  } else {
    attachedHtml='<div style="padding:12px 16px;border-bottom:1px solid #e0e3eb;background:#f0f3fa"><b>No indicator attached</b> <span style="color:#787b86;font-size:12px">- chart is clean. Add one below.</span></div>';
  }
  // --- SMC overlays section - always visible, so you can turn BOS off even when it is not in My Scripts ---
  let smcHtml='<div style="padding:12px 16px;border-bottom:1px solid #e0e3eb"><b>SMC Overlays</b> <span style="color:#787b86;font-size:12px">- these are NOT scripts, they are checkboxes. This is where the BOS flood lives.</span>';
  smcDefs.forEach(x=>{
    let on=false; try{ on=$(x.id) && $(x.id).checked; }catch(e){}
    smcHtml+='<div style="display:flex;gap:8px;align-items:center;padding:6px 0"><span style="flex:1"><b>'+x.n+'</b> <span style="color:#787b86;font-size:11px">'+x.d+'</span></span><button data-smc-toggle="'+x.id+'" style="background:'+(on?'#e0e3eb':'#2962ff')+';color:'+(on?'#111':'#fff')+';border:none;padding:4px 12px;border-radius:6px;cursor:pointer">'+(on?'✓ ON - click to turn off':'＋ OFF - click to turn on')+'</button></div>';
  });
  smcHtml+='</div>';
  // --- Main list ---
  let listHtml = list.map(x=>{
    let smcChecked=(x.action==='bos'&&$('showBOS')&&$('showBOS').checked)||(x.action==='fvg'&&$('showFVG')&&$('showFVG').checked)||(x.action==='ob'&&$('showOB')&&$('showOB').checked)||(x.action==='pd'&&$('showPD')&&$('showPD').checked);
    let attached = Object.keys(attachedScripts||{}).includes(x.n) || smcChecked;
    return '<div class="indRow" data-n="'+x.n+'"><span style="font-size:18px">📈</span><div style="flex:1"><b>'+x.n+'</b><div style="font-size:12px;color:#787b86">'+x.d+'</div></div><button data-add="'+x.n+'" style="background:'+(attached?'#e0e3eb':'#2962ff')+';color:'+(attached?'#111':'#fff')+';border:none;padding:6px 12px;border-radius:6px;cursor:pointer">'+(attached?'✓ Added - click to remove':'＋ Add')+'</button></div>';
  }).join('') || '<div style="padding:20px;color:#787b86">No indicators match. Try a different search, or create one in SeeLang.</div>';
  $('indDialogList').innerHTML = attachedHtml + smcHtml + '<div style="padding:8px 16px 0"><b>All Indicators</b></div>' + listHtml;
  try{ if($('indAttachedCount')) $('indAttachedCount').textContent = attachedNames.length + ' attached + ' + smcOn + ' SMC overlays'; }catch(e){}
  // Wire Detach All
  let da=$('indDetachAll');
  if(da) da.onclick=()=>{ detachAllIndicators(); renderIndDialog(); renderAttachedCard(); };
  // Wire per-script Detach
  document.querySelectorAll('#indDialogList button[data-detach]').forEach(b=>b.onclick=()=>{ let n=b.dataset.detach; delete attachedScripts[n]; renderAttached(); draw(); renderIndDialog(); renderAttachedCard(); log('Detached: '+n); saveGlobalsToActiveTab(); });
  // Wire SMC Turn Off / Toggle
  document.querySelectorAll('#indDialogList button[data-smc-off]').forEach(b=>b.onclick=()=>{ let id=b.dataset.smcOff; if($(id)) $(id).checked=false; draw(); renderLeftIndicators(); renderIndDialog(); renderAttachedCard(); log('SMC '+id+' turned off'); saveGlobalsToActiveTab(); });
  document.querySelectorAll('#indDialogList button[data-smc-toggle]').forEach(b=>b.onclick=()=>{ let id=b.dataset.smcToggle; if($(id)) $(id).checked=!$(id).checked; draw(); renderLeftIndicators(); renderIndDialog(); renderAttachedCard(); log('SMC '+id+' ' + ($(id).checked?'shown':'hidden')); saveGlobalsToActiveTab(); });
  document.querySelectorAll('#indDialogList button[data-add]').forEach(b=>b.onclick=async(e)=>{
    e.stopPropagation(); let item=list.find(y=>y.n===b.dataset.add); if(!item) return;
    if(Object.keys(attachedScripts||{}).includes(item.n)){ delete attachedScripts[item.n]; renderAttached(); draw(); renderIndDialog(); renderAttachedCard(); log('Removed: '+item.n); saveGlobalsToActiveTab(); return; }
    if(item.action){ let id={bos:'showBOS',fvg:'showFVG',ob:'showOB',pd:'showPD'}[item.action]; if(id && $(id)){ $(id).checked=!$(id).checked; draw(); renderLeftIndicators(); renderIndDialog(); renderAttachedCard(); log('SMC '+item.n+' '+($(id).checked?'shown':'hidden')); saveGlobalsToActiveTab(); return; } }
    if(item.code){
      let overrides = {};
      if(item.inputs){ item.inputs.forEach(inp=>{ overrides[inp.name]=inp.default; }); }
      let r=null;
      try{ r=await (await fetch(API+'/indicators/seelang-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:item.n,code:item.code,symbol:sym(),timeframe:tf(),account_id:acc(),inputs_override:overrides,is_live:true})})).json(); }catch(e){}
      if(!r || !r.ok){
        try{ r=await (await fetch(API+'/indicators/seescript-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:item.n,code:item.code,symbol:sym(),timeframe:tf(),account_id:acc(),inputs_override:overrides})})).json(); }catch(e){}
      }
      if(r && r.ok){ attachScript(item.n, r); if(attachedScripts[item.n]) attachedScripts[item.n]._code = item.code; renderIndDialog(); renderAttachedCard(); } else { alert('Indicator error: '+(r&&r.error||'unknown')); }
    }
  });
}
// Detach All - clears SeeLang scripts + SMC overlays, redraws, saves tab. This is the one-click clean chart.
function detachAllIndicators(){
  try{
    Object.keys(attachedScripts||{}).forEach(n=>{ delete attachedScripts[n]; });
    ['showFVG','showOB','showBOS','showPD','showEMA'].forEach(id=>{ try{ if($(id)) $(id).checked=false; }catch(e){} });
    if(typeof renderAttached==='function') renderAttached();
    if(typeof draw==='function') draw();
    if(typeof renderLeftIndicators==='function') renderLeftIndicators();
    if(typeof saveGlobalsToActiveTab==='function') saveGlobalsToActiveTab();
    log('Detached All - chart clean, 0 scripts + 0 SMC overlays');
  }catch(e){ log('Detach All error: '+e.message); }
}
// Floating Attached card - always visible on chart, NOT in #left. Shows attached count + Detach All + list. Created by JS so no Index.html change needed.
function renderAttachedCard(){
  try{
    let card=$('attachedCard');
    if(!card){
      card=document.createElement('div');
      card.id='attachedCard';
      card.style.cssText='position:absolute;top:36px;left:56px;z-index:50;background:rgba(19,23,34,0.92);border:1px solid #2a2e39;border-radius:10px;padding:8px 10px;min-width:210px;max-width:280px;color:#d1d4dc;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,0.4)';
      // FIX 2026-12-10 FLOATING v3: Old code appended to #workspace (whole middle area, starts at top bar).
      // top:8px/36px/60px in #workspace = inside top bar, covering status line (GBPUSD - 30m - O/H/L/C).
      // New: append to #chartWrap (the chart canvas container). Status line is drawn at chart top 0-24px.
      // Card at top:36px in #chartWrap = 12px gap below status line bottom (24px), never overlapping.
      // If #chartWrap missing, fall back to #center with top:84px (top bar 48px + status 24px + gap 12px).
      let _chartHost = document.getElementById('chartWrap') || document.getElementById('chartContainer') || document.getElementById('chartArea');
      let _host, _top;
      if(_chartHost){ _host=_chartHost; _top='36px'; }
      else { _host=$('center')||document.body; _top='84px'; }
      _host.style.position=_host.style.position||'relative';
      card.style.top=_top;
      _host.appendChild(card);
      // Drag to move - click header to drag
      let dragging=false, sx=0, sy=0, ox=0, oy=0;
      card.addEventListener('mousedown',e=>{ if(e.target.dataset.drag!=='1') return; dragging=true; sx=e.clientX; sy=e.clientY; ox=parseInt(card.style.left||'56'); oy=parseInt(card.style.top||'60'); });
      document.addEventListener('mousemove',e=>{ if(!dragging) return; card.style.left=(ox+e.clientX-sx)+'px'; card.style.top=(oy+e.clientY-sy)+'px'; });
      document.addEventListener('mouseup',()=>{ dragging=false; });
    }
    let attachedNames=Object.keys(attachedScripts||{});
    let smcOn=[];
    ['showFVG','showOB','showBOS','showPD','showEMA'].forEach(id=>{ try{ if($(id) && $(id).checked) smcOn.push(id.replace('show','')); }catch(e){} });
    if(attachedNames.length===0 && smcOn.length===0){
      card.innerHTML='<div data-drag="1" style="cursor:move;display:flex;justify-content:space-between;align-items:center"><b>Attached</b><span style="color:#787b86">0 - clean</span></div><div style="color:#787b86;font-size:11px;margin-top:4px">No indicator attached. Click Indicators to add.</div>';
      card.style.display='block';
      return;
    }
    let html='<div data-drag="1" style="cursor:move;display:flex;justify-content:space-between;align-items:center"><b>Attached - '+attachedNames.length+' scripts + '+smcOn.length+' SMC</b><button id="attachedCardDetachAll" style="background:#f23645;color:#fff;border:none;padding:3px 8px;border-radius:6px;cursor:pointer;font-size:11px">Detach All</button></div>';
    attachedNames.forEach(n=>{ html+='<div style="display:flex;gap:6px;align-items:center;padding:3px 0"><span style="flex:1">📈 '+n+'</span><button data-card-detach="'+n+'" style="background:#fff;border:1px solid #e0e3eb;padding:2px 8px;border-radius:6px;cursor:pointer;font-size:11px">Detach</button></div>'; });
    smcOn.forEach(s=>{ let id='show'+s; html+='<div style="display:flex;gap:6px;align-items:center;padding:3px 0"><span style="flex:1">SMC '+s+' - ON</span><button data-card-smc="'+id+'" style="background:#fff;border:1px solid #e0e3eb;padding:2px 8px;border-radius:6px;cursor:pointer;font-size:11px">Turn Off</button></div>'; });
    html+='<div style="color:#787b86;font-size:11px;margin-top:4px">Drag header to move. Detach All = clean chart.</div>';
    card.innerHTML=html;
    let da=$('attachedCardDetachAll');
    if(da) da.onclick=()=>{ detachAllIndicators(); renderAttachedCard(); renderIndDialog(); };
    card.querySelectorAll('button[data-card-detach]').forEach(b=>b.onclick=()=>{ delete attachedScripts[b.dataset.cardDetach]; renderAttached(); draw(); renderAttachedCard(); renderIndDialog(); saveGlobalsToActiveTab(); });
    card.querySelectorAll('button[data-card-smc]').forEach(b=>b.onclick=()=>{ if($(b.dataset.cardSmc)) $(b.dataset.cardSmc).checked=false; draw(); renderAttachedCard(); renderIndDialog(); saveGlobalsToActiveTab(); });
    card.style.display='block';
  }catch(e){ /* card is best-effort, never break chart */ }
}
// Keep floating card in sync - call after every attach/detach/draw
try{
  let _origRenderAttached = typeof renderAttached==='function' ? renderAttached : null;
  if(_origRenderAttached && !window._attachedCardHooked){
    window._attachedCardHooked=true;
    // Wrap renderAttached to also refresh card - do not replace original logic
    let _orig = _origRenderAttached;
    // Note: renderAttached is a function declaration, we hook via setInterval fallback instead - safer than reassigning
  }
}catch(e){}
setInterval(()=>{ try{ renderAttachedCard(); }catch(e){} }, 2000);

// dialog wiring
$('indDialogBtn').onclick=()=>{ $('indDialog').classList.add('open'); renderIndDialog(); };
$('indDialogClose').onclick=()=>$('indDialog').classList.remove('open');
$('indDialog').onclick=e=>{ if(e.target.id==='indDialog') $('indDialog').classList.remove('open'); };
$('indSearch').oninput=renderIndDialog; $('indSearchClear').onclick=()=>{ $('indSearch').value=''; renderIndDialog(); };
document.querySelectorAll('.indNav div[data-cat]').forEach(d=>d.onclick=()=>{ document.querySelectorAll('.indNav div').forEach(x=>x.classList.remove('active')); d.classList.add('active'); indCat=d.dataset.cat; renderIndDialog(); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape'){ $('indDialog').classList.remove('open'); activeTool='cross'; awaitingP2=false; drawStart=null; let _pal=$('drawPalette'); if(_pal) _pal.style.display='none'; syncRailButtons(); } });
const cv=$('chart');
// drawing mouse
cv.addEventListener('mousedown',e=>{
 previewPt=null; // v23: fresh drag, no stale preview
 if($('lockDrawings')?.checked){ let _n=Date.now(); if(_n-(window._lockWarnT||0)>2500){ window._lockWarnT=_n; log('Drawings are LOCKED - click the lock icon in the rail to unlock'); } return; }
 let r=cv.getBoundingClientRect(); let px=e.clientX-r.left, py=e.clientY-r.top;
 if(activeTool==='select'||activeTool==='cross'||activeTool==='dot'||activeTool==='arrowCursor'||activeTool==='demo'){
   let pick=_pickDrawing(px,py);
   if(pick){ selectDrawing(pick.idx); dragMode=pick.part; let c=chartCoords(e); let d=drawings[pick.idx]; let pts=drawingPts(d); dragOffset={dt:c.t-pts[0].t, dy:c.price-pts[0].p}; }
   else { selectDrawing(-1); dragMode=null; }
   return;
 }
 if(activeTool==='eraser'){ let pick=_pickDrawing(px,py); if(pick){ pushHistory(); drawings.splice(pick.idx,1); selectDrawing(-1); saveDrawings(); draw(); } return; }
 if((activeTool==='longPos'||activeTool==='shortPos')&&pendingPoints.length===2){ return; /* 3rd click is handled by the click listener - do NOT set drawStart, it would overwrite Entry/SL on mouseup */ }
 // v36: cursor tools never place drawings - cross/dot/arrow/demo are handled by the pointer branch above.
 if(activeTool==='zoom'){ drawStart=chartCoords(e); return; }
 if(activeTool==='brush'||activeTool==='highlighter'){ brushPoints=[chartCoords(e)]; drawStart={idx:brushPoints[0].idx, price:brushPoints[0].price}; return; }
 // Multi-point tools: accumulate clicks
 if(MULTI_POINTS[activeTool]){
   let c=chartCoords(e); pendingPoints.push({t:c.t,p:c.price});
   if(pendingPoints.length>= (MULTI_POINTS[activeTool]===99? 2 : MULTI_POINTS[activeTool]) ){
     let pts=[...pendingPoints]; let d={id:Date.now(), type:activeTool, points:pts, text:'', color:drawColor(), width:drawWidth(), extend:drawExtend(), style:drawStyle()};
     pushHistory(); drawings.push(d); pendingPoints=[]; if(!$('keepDrawing')?.checked) setActiveTool('select','Select'); selectDrawing(drawings.length-1); saveDrawings(); draw();
   } else { draw(); log('Click point '+(pendingPoints.length+1)+' for '+activeTool+' — double-click to finish for polyline'); }
   return;
 }
 // Single-text / annotation tools that need prompt
 if(['text','priceNote','pin','callout','tableDraw','emoji'].includes(activeTool)){
   let c=chartCoords(e); let txt=prompt('Label for '+activeTool+':', activeTool==='emoji'?'😀':(activeTool==='text'?'Buy Zone':'CPI'))||''; if(activeTool==='text'&&!txt) txt='Buy Zone';
   let d={id:Date.now(), type:activeTool, points:[{t:c.t,p:c.price},{t:indexToTime(c.idx+5),p:c.price}], text:txt, color:drawColor(), width:drawWidth(), extend:'none', style:'solid'};
   pushHistory(); drawings.push(d); if(!$('keepDrawing')?.checked) setActiveTool('select','Select'); selectDrawing(drawings.length-1); saveDrawings(); draw(); return;
 }
 // 2-point tools
 if(!awaitingP2) drawStart=chartCoords(e); // v28: 2nd click keeps P1
});
cv.addEventListener('mouseup',e=>{
 previewPt=null; // v23: drag ended, preview is done
 if(dragMode){ dragMode=null; dragOffset=null; saveDrawings(); draw(); return; }
 if(activeTool==='brush'||activeTool==='highlighter'){
   if(brushPoints.length>1){ let d={id:Date.now(), type:activeTool, points:brushPoints.map(pt=>({t:(pt.t!=null?pt.t:indexToTime(pt.idx)),p:pt.price})), text:'', color:drawColor(), width:drawWidth(), extend:'none', style:'solid'}; pushHistory(); drawings.push(d); selectDrawing(drawings.length-1); saveDrawings(); }
   brushPoints=[]; drawStart=null; draw(); return;
 }
 if(activeTool==='zoom'&&drawStart){ let end=chartCoords(e); let s=Math.min(drawStart.idx,end.idx), en=Math.max(drawStart.idx,end.idx); if(en-s>5){ view={start:s,end:en}; draw(); } drawStart=null; return; }
 if(!drawStart) return; if((activeTool==='longPos'||activeTool==='shortPos')&&pendingPoints.length===2){ drawStart=null; return; /* 3rd click: click listener finalises - mouseup must not overwrite pending Entry/SL */ }
 let end=chartCoords(e);
 // v28: click-click drawing. A click with no drag = P1 set, wait for 2nd click. hline/vline are 1-point tools - a single click places them.
 let _zeroLen=(end.idx===drawStart.idx && end.price===drawStart.price);
 if(_zeroLen && !['hline','vline','hray'].includes(activeTool)){ if(awaitingP2){ log('Same point - click a different second point to finish the '+activeTool); draw(); return; } awaitingP2=true; log('Click the second point to finish the '+activeTool+' - or pick another tool to cancel'); draw(); return; }
 if(awaitingP2) awaitingP2=false; // 2nd click with a real P2 - create the drawing below
 // Measure tools are also 2-point but show stats in text
 let txt=''; if(activeTool==='measure'||activeTool==='measurePrice'||activeTool==='measureDate'||activeTool==='measureBoth'){ txt='Measure'; }
 let d={id:Date.now(),type:activeTool,points:[{t:drawStart.t,p:drawStart.price},{t:end.t,p:end.price}],text:txt,color:drawColor(),width:drawWidth(),extend:drawExtend(),style:drawStyle()};
 // Long/Short needs 3rd click - store as pending with 2 points, next click adds TP
 if(activeTool==='longPos'||activeTool==='shortPos'){ pendingPoints=[{t:drawStart.t,p:drawStart.price},{t:end.t,p:end.price}]; log('Long/Short: click TP level to finish (3rd click)'); drawStart=null; draw(); return; }
 pushHistory(); drawings.push(d); if(activeTool==='longPos'||activeTool==='shortPos'){ /* handled above */ }
 if(!$('keepDrawing')?.checked && !['cross','dot','arrowCursor'].includes(activeTool)) setActiveTool('select','Select');
 selectDrawing(drawings.length-1); drawStart=null; saveDrawings(); draw();
});
cv.addEventListener('click',e=>{
 // 3rd click for Long/Short
 if((activeTool==='longPos'||activeTool==='shortPos')&&pendingPoints.length===2){
   let c=chartCoords(e); let pts=[...pendingPoints,{t:c.t,p:c.price}]; let d={id:Date.now(), type:activeTool, points:pts, text:'', color:drawColor(), width:drawWidth(), extend:'none', style:'solid'}; pushHistory(); drawings.push(d); pendingPoints=[]; if(!$('keepDrawing')?.checked) setActiveTool('select','Select'); selectDrawing(drawings.length-1); saveDrawings(); draw();
 }
});
cv.addEventListener('dblclick',e=>{ if(MULTI_POINTS[activeTool]===99 && pendingPoints.length>=2){ let _pts=[...pendingPoints]; while(_pts.length>=2 && _pts[_pts.length-1].t===_pts[_pts.length-2].t && _pts[_pts.length-1].p===_pts[_pts.length-2].p) _pts.pop(); /* dblclick fires 2 mousedowns = duplicate last point */ if(_pts.length>=2){ let d={id:Date.now(), type:activeTool, points:_pts, text:'', color:drawColor(), width:drawWidth(), extend:'none', style:'solid'}; pushHistory(); drawings.push(d); pendingPoints=[]; if(!$('keepDrawing')?.checked) setActiveTool('select','Select'); selectDrawing(drawings.length-1); saveDrawings(); draw(); return; } } let r=cv.getBoundingClientRect(); let pick=_pickDrawing(e.clientX-r.left, e.clientY-r.top); if(pick){ pushHistory(); drawings.splice(pick.idx,1); selectDrawing(-1); saveDrawings(); draw(); } });
cv.addEventListener('mousemove',e=>{ try{ if(getAppSettings().setSyncCrosshair && window._csChannel){ let r=cv.getBoundingClientRect(); window._csChannel.postMessage({x:e.clientX-r.left, y:e.clientY-r.top, sym:sym(), tf:tf(), t:Date.now()}); } }catch(err){}
 if((activeTool==='brush'||activeTool==='highlighter')&&brushPoints.length){ brushPoints.push(chartCoords(e)); draw(); return; }
 if(dragMode && selectedDrawing>=0){ let c=chartCoords(e); let d=drawings[selectedDrawing]; if(!d.points||!d.points.length){ d.points=drawingPts(d).map(pt=>({t:pt.t,p:pt.p})); delete d.i1; delete d.p1; delete d.i2; delete d.p2; } if(dragMode.startsWith('h')){ let hi=parseInt(dragMode.slice(1))-1; if(d.points[hi]) d.points[hi]={t:c.t,p:c.price}; } else if(dragMode==='body'){ let pts=d.points; let dt=c.t-dragOffset.dt-pts[0].t, dy=c.price-dragOffset.dy-pts[0].p; pts.forEach(pt=>{ pt.t+=dt; pt.p+=dy; }); } saveDrawings(); draw(); return; }
 let r=cv.getBoundingClientRect(); mouse={x:e.clientX-r.left,y:e.clientY-r.top}; if((drawStart||pendingPoints.length)&&!dragMode&&!['brush','highlighter'].includes(activeTool)) previewPt=chartCoords(e); if(['select','cross','dot','arrowCursor','demo'].includes(activeTool)&&!dragMode&&!drawStart){ let _pk=_pickDrawing(mouse.x,mouse.y); cv.style.cursor=_pk?(_pk.part.startsWith('h')?'pointer':'move'):cursorForTool(activeTool); } draw(); let idx=Math.floor((mouse.x-2)/(r.width-74)*(view.end-view.start))+view.start; let k=candles[idx]; if(k){ $('crossLabel').style.display='block'; $('crossLabel').textContent='O '+k.open+' H '+k.high+' L '+k.low+' C '+k.close; }
});
document.addEventListener('keydown',e=>{ if((e.key==='Delete'||e.key==='Backspace') && selectedDrawing>=0 && document.activeElement?.tagName!=='INPUT' && document.activeElement?.tagName!=='TEXTAREA'){ pushHistory(); drawings.splice(selectedDrawing,1); selectDrawing(-1); saveDrawings(); draw(); } });



cv.addEventListener('mouseleave',()=>{previewPt=null; mouse={x:-1,y:-1};$('crossLabel').style.display='none';draw();});

// Infinite scroll left: fetch older bars when user scrolls/drags past start
let loadingOlder=false;
async function fetchOlderCandles(){
  if(loadingOlder || !candles.length) return;
  loadingOlder=true;
  try{
    const firstTime=candles[0].time;
    const accId=acc();
    const url=API+'/candles?symbol='+encodeURIComponent(sym())+'&timeframe='+tf()+'&count=1000&from_time='+firstTime+'&account_id='+accId;
    const r=await fetch(url);
    const data=await r.json();
    const arr=Array.isArray(data)?data:(data.candles||data.data||[]);
    // Backend copy_rates_from is INCLUSIVE of from_time, so arr ends with a duplicate of candles[0]. Drop it and any overlap.
    const filtered=arr.filter(c=>c && c.time < firstTime);
    if(!filtered.length){
      log('No older candles before '+new Date(firstTime*1000).toLocaleString()+' (already at earliest history)');
      return;
    }
    filtered.sort((a,b)=>a.time-b.time);
    const seen=new Set(candles.map(c=>c.time));
    const unique=filtered.filter(c=>!seen.has(c.time));
    if(!unique.length){ log('No new older candles (all duplicates)'); return; }
    candles=unique.concat(candles);
    // Adjust view to keep same visual position
    view.start+=unique.length;
    view.end+=unique.length;
    log('Loaded '+unique.length+' older candles (total '+candles.length+')');
    draw();
  }catch(e){
    log('Fetch older error: '+e.message);
  }finally{
    loadingOlder=false;
  }
}

cv.addEventListener('wheel',async e=>{
  e.preventDefault();
  let span=view.end-view.start;
  let delta=e.deltaY>0?10:-10;
  let ns=Math.max(20,span+delta);
  // If zooming out (delta > 0) and at start, fetch older. fetchOlder already shifts view to keep visual position.
  if(delta>0 && view.start===0){
    const before=candles.length;
    await fetchOlderCandles();
    const added=candles.length-before;
    if(added>0){
      view.end=Math.min(candles.length, view.end);
      view.start=Math.max(0, view.end-ns);
      draw();
      return;
    }
  }
  view.start=Math.max(0,candles.length-ns);
  view.end=candles.length;
  draw();
},{passive:false});

let dragging=false,lastX=0;
cv.addEventListener('mousedown',e=>{ if(!['select','cross','dot','arrowCursor','demo'].includes(activeTool)) return; /* v22: a second mousedown listener used to pan WHILE drawing - trendline drags moved the chart under the cursor */ if(dragMode) return; /* dragging a drawing handle/body, not panning */ dragging=true;lastX=e.clientX});
window.addEventListener('mouseup',()=>dragging=false);
window.addEventListener('mousemove',async e=>{
  if(!dragging)return;
  let dx=e.clientX-lastX;
  lastX=e.clientX;
  let shift=Math.floor(-dx/5);
  // If dragging left (shift < 0) and at start, fetch older
  if(shift<0 && view.start===0){
    await fetchOlderCandles();
  }
  let _span=view.end-view.start; view.start=Math.max(0,Math.min(candles.length-20,view.start+shift));
  view.end=Math.min(candles.length,view.start+_span);
  draw();
});
window.addEventListener('resize',draw);
  /* v10: floating nav - zoom / scroll / reset */
  function navZoom(dir){ if(!candles.length) return; let span=Math.max(20, view.end-view.start); let ns=Math.max(20, Math.min(candles.length, span + (dir>0?12:-12))); let total=replayMode?Math.min(replayIdx,candles.length):candles.length; view.start=Math.max(0, total-ns); view.end=total; draw(); }
  function navScroll(dir){ if(!candles.length) return; let span=view.end-view.start; let shift=Math.max(1, Math.floor(span/10))*dir; view.start=Math.max(0, Math.min(candles.length-span, view.start+shift)); view.end=view.start+span; draw(); }
  function navReset(){ if(!candles.length) return; let total=replayMode?Math.min(replayIdx,candles.length):candles.length; let ns=Math.min(120, total); view={start:Math.max(0,total-ns), end:total}; draw(); }
  $('navZoomIn').onclick=()=>navZoom(-1); $('navZoomOut').onclick=()=>navZoom(1);
  $('navLeft').onclick=()=>navScroll(-1); $('navRight').onclick=()=>navScroll(1);
  $('navReset').onclick=navReset;
  window.addEventListener('keydown',e=>{ if(e.altKey && (e.key==='r'||e.key==='R')){ e.preventDefault(); navReset(); } });



// FIX TF re-run - 2026-12-10 - Root cause: TF switch calls loadAll() which reloads candles but NEVER re-runs SeeLang.
// Zones are bar-index based (start=i-2, end=lastBar). 15M has 5000 bars, 30M has 2500 bars (4500000/tfSeconds). Old 15M zones have start ~4980, which is >= 30M view end (2500), so draw() skips them -> 0 zones on 30M+.
// 1M/5M also have 5000 bars, so old zones still overlap view and appear (wrong TF, but visible). That is why it looked like "only works below 15M".
// Fix: Watch tf() - when TF or symbol changes and attached scripts exist, re-run each script for the new TF/symbol, then re-attach. Zones are recomputed for new bars.
let _lastRerunKey = null;
async function rerunAttachedScripts(){
  try{
    let names = Object.keys(attachedScripts||{});
    if(!names.length) return;
    let curTF = (typeof tf==='function'?tf():'M15');
    let curSym = (typeof sym==='function'?sym():'XAUUSD');
    let key = curSym+'|'+curTF;
    if(_lastRerunKey===key) return; // already re-ran for this TF/symbol
    _lastRerunKey = key;
    log('Re-running '+names.length+' script(s) for '+curSym+' '+curTF+' - TF changed, zones are TF-specific');
    // Fetch code for each attached script from live library
    let lib = [];
    try{ let r1 = await (await fetch(API+'/indicators/seelang-list')).json(); lib = Array.isArray(r1)?r1:(r1&&r1.scripts?r1.scripts:[]); }catch(e){}
    if(!lib.length){ try{ let r2 = await (await fetch(API+'/indicators/seescript-list')).json(); lib = Array.isArray(r2)?r2:(r2&&r2.scripts?r2.scripts:[]); }catch(e){} }
    for(let n of names){
      try{
        let entry = lib.find(x=>x.name===n);
        // If code not in library (pasted via editor, not saved), use stored code if attachScript saved it
        let code = entry ? entry.code : (attachedScripts[n] && attachedScripts[n]._code ? attachedScripts[n]._code : null);
        if(!code){ log('Re-run skipped for '+n+' - code not in library, please Save it in SeeLang panel first'); continue; }
        let overrides = (attachedScripts[n] && attachedScripts[n].inputs_override) ? attachedScripts[n].inputs_override : {};
        // Inputs: if script has inputs, use stored overrides, else use defaults from code (backend will use defaults if overrides empty)
        let r = null;
        try{ r = await (await fetch(API+'/indicators/seelang-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n,code:code,symbol:curSym,timeframe:curTF,account_id:(typeof acc==='function'?acc():'xm'),inputs_override:overrides,is_live:true})})).json(); }catch(e){}
        if(!r || !r.ok){
          try{ r = await (await fetch(API+'/indicators/seescript-run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n,code:code,symbol:curSym,timeframe:curTF,account_id:(typeof acc==='function'?acc():'xm'),inputs_override:overrides})})).json(); }catch(e){}
        }
        if(r && r.ok){
          // Preserve _code and inputs_override across re-attach
          let _code = code, _ov = overrides;
          attachScript(n, r);
          if(attachedScripts[n]){ attachedScripts[n]._code = _code; attachedScripts[n].inputs_override = _ov; }
          log('Re-ran '+n+' for '+curTF+' - zones '+(r.zones||[]).length);
        } else {
          log('Re-run failed for '+n+' on '+curTF+': '+((r&&r.error)||'unknown'));
        }
      }catch(e){ log('Re-run error for '+n+': '+e.message); }
    }
    if(typeof draw==='function') draw();
    if(typeof renderAttachedCard==='function') renderAttachedCard();
    if(typeof renderIndDialog==='function' && document.getElementById('indDialog') && document.getElementById('indDialog').classList.contains('open')) renderIndDialog();
  }catch(e){ log('Re-run attached error: '+e.message); }
}
// Watch TF/symbol - poll every 800ms, re-run when TF/symbol changes AND candles have loaded for new TF
setInterval(()=>{
  try{
    if(!window._tfWatchInit){ window._tfWatchInit = true; window._lastTFWatch = (typeof tf==='function'?tf():'M15')+'|'+(typeof sym==='function'?sym():'XAUUSD'); }
    let cur = (typeof tf==='function'?tf():'M15')+'|'+(typeof sym==='function'?sym():'XAUUSD');
    if(cur !== window._lastTFWatch){
      // TF/symbol changed - wait 600ms for candles to load, then re-run
      window._lastTFWatch = cur;
      _lastRerunKey = null; // allow re-run for new TF
      setTimeout(()=>{ rerunAttachedScripts(); }, 600);
    }
  }catch(e){}
}, 800);
// Also hook TF buttons directly - immediate re-run after loadAll finishes (loadAll takes ~500ms)
try{
  document.querySelectorAll('#tfbar button').forEach(b=>{
    if(!b.dataset._rerunHooked){
      b.dataset._rerunHooked = '1';
      b.addEventListener('click', ()=>{ _lastRerunKey = null; setTimeout(()=>{ rerunAttachedScripts(); }, 900); });
    }
  });
  let _ctf = document.getElementById('customTF');
  if(_ctf && !_ctf.dataset._rerunHooked){
    _ctf.dataset._rerunHooked = '1';
    _ctf.addEventListener('change', ()=>{ _lastRerunKey = null; setTimeout(()=>{ rerunAttachedScripts(); }, 900); });
  }
}catch(e){}
