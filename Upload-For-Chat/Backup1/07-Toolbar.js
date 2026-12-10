// ChartSee v42 - 07-toolbar.js (file 7 of 8). Toolbar v5, tools, alerts, replay, layouts, custom TF.
// ===== ChartSee Toolbar v5 =====
window.chartType=window.chartType||'candles'; window.chartUp=window.chartUp||'#0e9a84'; window.chartDown=window.chartDown||'#e5484d';
let undoStack=[], redoStack=[], alertsList=JSON.parse(localStorage.getItem('chartsee_alerts')||'[]'), replayMode=false, replayIdx=0, replayPhase=3, replayTimer=null /* v5: 0=open only, 1=33%, 2=67%, 3=full bar */, hideDrawings=false, hideIndicators=false;
// Task 1 fix: pendingPoints/brushPoints already declared above (Core App Functions). Re-declaring them here was a second SyntaxError masked by the wheel await error.
function pushHistory(){ try{ undoStack.push(JSON.stringify({drawings, attached:Object.keys(attachedScripts)})); if(undoStack.length>80) undoStack.shift(); redoStack=[]; try{ markLayoutDirty(); }catch(e){} }catch(e){} } function _v19markDirty(){ try{ markLayoutDirty(); }catch(e){} }
function doUndo(){ if(!undoStack.length) return; redoStack.push(JSON.stringify({drawings})); let prev=JSON.parse(undoStack.pop()); drawings=prev.drawings||drawings; saveDrawings(); draw(); log('Undo'); }
function doRedo(){ if(!redoStack.length) return; undoStack.push(JSON.stringify({drawings})); let nxt=JSON.parse(redoStack.pop()); drawings=nxt.drawings||drawings; saveDrawings(); draw(); log('Redo'); }
const TOOL_GROUPS={
 cursors:[{id:'cross',name:'Cross',desc:'Crosshair pointer — select & drag drawings'},{id:'dot',name:'Dot Cursor',desc:'Crosshair with a dot at the intersection'},{id:'arrowCursor',name:'Arrow Cursor',desc:'Plain arrow pointer — no crosshair lines'},{id:'eraser',name:'Eraser',desc:'Click a drawing to delete it'},{id:'demo',name:'Demonstration',desc:'Big ring cursor for recording — places nothing'}],
 trend:[{id:'trend',name:'Trendline',desc:'Line connecting 2+ price points'},{id:'ray',name:'Ray',desc:'Starts at point, extends right infinitely'},{id:'extline',name:'Extended Line',desc:'Extends both directions infinitely'},{id:'info',name:'Info Line',desc:'Angle, price change, % change'},{id:'angle',name:'Trend Angle',desc:'Line by geometric angle'},{id:'hline',name:'Horizontal Line',desc:'Support / resistance level'},{id:'hray',name:'Horizontal Ray',desc:'Level from a bar, extends right'},{id:'vline',name:'Vertical Line',desc:'Mark a date / time'},{id:'crossline',name:'Crossline',desc:'Price + time at intersection'},{id:'channel',name:'Parallel Channel',desc:'3 clicks: base + offset'},{id:'regression',name:'Regression Trend',desc:'Linear-regression channel'},{id:'flatChannel',name:'Flat Top/Bottom',desc:'3 clicks: flat line + angled line'},{id:'disjoint',name:'Disjoint Channel',desc:'2 independent lines grouped'},{id:'pitchfork',name:'Pitchfork (Classic)',desc:'3 clicks: anchor + 2 pivots'}],
 fib:[{id:'fib',name:'Fib Retracement',desc:'0.382 / 0.5 / 0.618 levels'},{id:'fibExt',name:'Trend-Based Fib Extension',desc:'Targets beyond trend: 1.272 / 1.618 / 2.0'},{id:'fibChannel',name:'Fib Channel',desc:'Fib levels in a channel'},{id:'fibWedge',name:'Fib Wedge',desc:'Fib in wedge structure'},{id:'fibTimezone',name:'Fib Time Zone',desc:'Vertical lines at Fib time'},{id:'fibFan',name:'Fib Speed Fan',desc:'Fan lines from swing'},{id:'fibArc',name:'Fib Arcs / Circles',desc:'Curved / radial levels'},{id:'fibSpiral',name:'Fib Spiral',desc:'Spiral projection'},{id:'gannFan',name:'Gann Fan',desc:'1x1, 1x2, 2x1 angles'},{id:'gannBox',name:'Gann Box / Square',desc:'Price + time square'}],
 patterns:[{id:'harmonic',name:'Harmonic XABCD',desc:'4 clicks: X-A-B-C-D'},{id:'hs',name:'Head & Shoulders',desc:'5 clicks: L-S-H-S-L'},{id:'trianglePat',name:'Triangle',desc:'3 clicks: Asc / Desc / Sym'},{id:'elliott',name:'Elliott Wave',desc:'8 clicks: 1-5 + A-B-C'},{id:'cycle',name:'Cycle / Time Cycles',desc:'Repeating vertical lines'}],
 forecast:[{id:'longPos',name:'Long Position',desc:'Entry / SL / TP — RR, risk, profit'},{id:'shortPos',name:'Short Position',desc:'Entry / SL / TP — RR, risk, profit'},{id:'barsPattern',name:'Bars Pattern',desc:'Copy range, project forward'},{id:'ghost',name:'Ghost Feed',desc:'Extrapolate recent action forward'},{id:'anchoredVWAP',name:'Anchored VWAP',desc:'VWAP from clicked candle'},{id:'volumeProfile',name:'Fixed Range Volume Profile',desc:'Volume histogram by price'},{id:'measurePrice',name:'Price Range',desc:'Absolute + % difference'},{id:'measureDate',name:'Date Range',desc:'Bars / days between points'},{id:'measureBoth',name:'Date + Price Range',desc:'Price + % + time'}],
 shapes:[{id:'rect',name:'Rectangle',desc:'Highlight zone'},{id:'rotatedRect',name:'Rotated Rectangle',desc:'Rotated zone'},{id:'circle',name:'Circle',desc:'Circle zone'},{id:'ellipse',name:'Ellipse',desc:'Ellipse zone'},{id:'triangleShape',name:'Triangle Shape',desc:'Triangle zone'},{id:'polyline',name:'Polyline',desc:'Multi-click line — double-click to finish'},{id:'path',name:'Path / Curve',desc:'Smooth curve'},{id:'arc',name:'Arc',desc:'Arc from 2 points'},{id:'curve',name:'Double Curve',desc:'Curve with control point'},{id:'brush',name:'Brush (Freehand)',desc:'Drag to draw freehand'},{id:'highlighter',name:'Highlighter',desc:'Semi-transparent freehand'},{id:'arrow',name:'Arrow',desc:'Entry / exit arrow'},{id:'arrowMark',name:'Arrow Marker',desc:'Small arrow marker'}],
 annotation:[{id:'text',name:'Text / Note',desc:'Editable text box'},{id:'priceNote',name:'Price Note / Label',desc:'Text attached to price scale'},{id:'pin',name:'Pin / Signpost',desc:'Event marker, e.g. CPI'},{id:'callout',name:'Callout',desc:'Box + pointer + text'},{id:'tableDraw',name:'Table',desc:'Data table on chart'},{id:'emoji',name:'Emoji / Icon',desc:'Emoji marker'}],
 utils:[{id:'measure',name:'Measure',desc:'Drag to see price + bars'},{id:'zoom',name:'Zoom In',desc:'Drag to magnify section'},{id:'magnetStrong',name:'Strong Magnet',desc:'Snap exactly to OHLC'},{id:'magnetWeak',name:'Weak Magnet',desc:'Snap near candle'},{id:'keepDrawing',name:'Keep Drawing',desc:'Tool stays active'},{id:'lock',name:'Lock All Drawings',desc:'Prevent dragging'},{id:'hideDrawings',name:'Hide Drawings',desc:'Toggle drawings visibility'},{id:'hideIndicators',name:'Hide Indicators',desc:'Toggle indicators visibility'},{id:'removeAll',name:'Remove All Drawings',desc:'Clear all drawings'}]
};
const MULTI_POINTS={channel:3,pitchfork:3,flatChannel:3,harmonic:5,hs:5,trianglePat:3,elliott:8,polyline:99,path:3,curve:3,disjoint:4};
// v36 Cursor group - Cross/Dot keep crosshair lines (Dot shows a dot at the
// intersection, painted in canvas), Arrow is a plain arrow with NO crosshair lines, Eraser deletes
// on click, Demo is a big ring cursor for recording. None of them place drawings.
const ERASER_CURSOR='url("data:image/svg+xml,'+encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M7 21l-4.5-4.5L14 5l5 5L7 21z' fill='white' stroke='black' stroke-width='1.5'/><path d='M13 7l4 4' stroke='black'/></svg>")+'") 7 21, pointer';
function cursorForTool(id){
  if(id==='dot'||id==='demo') return 'none'; // native cursor hidden - dot / ring painted in canvas
  if(id==='arrowCursor') return 'default';
  if(id==='eraser') return ERASER_CURSOR;
  return 'crosshair';
}
function setActiveTool(id, label){ if(id==='select'){ id='cross'; label='Cross'; } awaitingP2=false; drawStart=null; activeTool=id; try{ let _cv=$('chart'); if(_cv) _cv.style.cursor=cursorForTool(id); }catch(e){} try{ let _g=Object.entries(TOOL_GROUPS).find(([k,v])=>v.some(x=>x.id===id)); if(_g&&_g[0]==='cursors'){ let _b=document.querySelector('#drawToolbar .toolGrpBtn[data-group="cursors"]'); if(_b) _b.innerHTML=toolSVG(id); } }catch(e){} document.querySelectorAll('#drawToolbar .toolGrpBtn').forEach(b=>b.classList.remove('active')); let g=Object.entries(TOOL_GROUPS).find(([k,v])=>v.some(x=>x.id===id)); if(g){ let btn=document.querySelector('#drawToolbar .toolGrpBtn[data-group="'+g[0]+'"]'); if(btn) btn.classList.add('active'); } let lbl=document.getElementById('activeToolLabel'); if(lbl) lbl.textContent=label||id; log('Tool: '+(label||id)); if(id==='magnetStrong'){ magnetMode='strong'; $('magnetStrong').checked=true; $('magnetWeak').checked=false; } if(id==='magnetWeak'){ magnetMode='weak'; $('magnetWeak').checked=true; $('magnetStrong').checked=false; }
 // v29: floating drawing palette - show only for drawing tools; rail icon toggles sync
 syncRailButtons();
 let _dp=false; for(let k of ['trend','fib','patterns','forecast','shapes','annotation']){ if((TOOL_GROUPS[k]||[]).some(x=>x.id===id)) _dp=true; } if(id==='measure') _dp=true;
 let _pal=$('drawPalette'); if(_pal){ if(!_dp) _pal.style.display='none'; /* v38: palette NO LONGER auto-opens on tool pick - it popped up on every tool click and got in the way. Open it on demand via the tool-name label under the rail. */ }
 if(_dp && $('lockDrawings')?.checked) log('Tool '+(label||id)+' picked, but drawings are LOCKED - click the lock icon to unlock');
 }
// v29: SVG icons for every drawing tool (replaces emoji icons in the flyout)
const TOOL_SVG={
 cross:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
 dot:'<circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>',
 arrowCursor:'<path d="M5 3l7 17 2.5-7.5L22 10z"/>',
 eraser:'<path d="M7 21l-4.5-4.5L14 5l5 5L7 21z"/><path d="M13 7l4 4"/><path d="M7 21h13"/>',
 demo:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
 trend:'<circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="5" r="2.5"/><path d="M7.5 16.5l9-9"/>',
 ray:'<circle cx="4" cy="20" r="2"/><path d="M6 18l12-12"/><path d="M13 6h5v5"/>',
 extline:'<path d="M2 20L22 4"/><path d="M2 20L8 20M2 20L2 14M22 4L16 4M22 4L22 10"/>',
 info:'<path d="M3 21L21 3"/><path d="M12 9v.01"/><path d="M12 13v4"/>',
 angle:'<path d="M3 21h18"/><path d="M3 21L19 5"/><path d="M11 21c0-3 2-5 4-6"/>',
 hline:'<path d="M3 12h18"/>',
 hray:'<path d="M3 12h13"/><path d="M13 8l5 4-5 4"/>',
 vline:'<path d="M12 3v18"/>',
 crossline:'<path d="M3 12h18M12 3v18"/>',
 channel:'<path d="M3 17L21 7M3 21L21 11"/>',
 regression:'<path d="M3 18L21 6"/><path d="M3 14L21 2M3 22L21 10" stroke-dasharray="2 2"/>',
 flatChannel:'<path d="M3 8h18"/><path d="M3 8L21 18"/>',
 disjoint:'<path d="M3 10L15 4"/><path d="M9 20L21 14"/>',
 pitchfork:'<path d="M4 12h10"/><path d="M14 12L21 4M14 12H21M14 12L21 20"/><circle cx="4" cy="12" r="1.5"/>',
 fib:'<path d="M21 3H3v18"/><path d="M3 9h18"/><path d="M3 15h18"/>',
 fibExt:'<path d="M21 3H3v18"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M16 20l4-4"/>',
 fibChannel:'<path d="M3 18L21 8M3 22L21 12"/><path d="M3 9h18"/>',
 fibWedge:'<path d="M3 4L21 12L3 20"/><path d="M3 12h12"/>',
 fibTimezone:'<path d="M5 3v18M10 3v18M16 3v18M21 3v18"/>',
 fibFan:'<path d="M4 20L20 4M4 20L20 12M4 20L20 20"/>',
 fibArc:'<path d="M3 21h18"/><path d="M6 21a9 9 0 0 1 12 0"/><path d="M9 21a6 6 0 0 1 6 0"/>',
 fibSpiral:'<path d="M12 12a1 1 0 0 1 1-1 2 2 0 0 1 2 2 3 3 0 0 1-3 3 4 4 0 0 1-4-4 5 5 0 0 1 5-5 6 6 0 0 1 6 6"/>',
 gannFan:'<path d="M4 20L20 4M4 20L14 4M4 20L20 12"/>',
 gannBox:'<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 20L20 4"/>',
 harmonic:'<path d="M3 20L8 8L13 15L17 5L21 12"/>',
 hs:'<path d="M3 18L7 18L9 10L12 5L15 10L17 18L21 18"/>',
 trianglePat:'<path d="M12 2L2 22h20L12 2z"/>',
 elliott:'<path d="M3 20L7 8L11 16L15 6L19 14L21 10"/>',
 cycle:'<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/>',
 longPos:'<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
 shortPos:'<path d="M3 7l6 6 4-4 8 8"/><path d="M14 17h7v-7"/>',
 barsPattern:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
 ghost:'<path d="M5 21V11a7 7 0 0 1 14 0v10" stroke-dasharray="2 2"/><path d="M9 15h.01M15 15h.01" stroke-linecap="round"/>',
 anchoredVWAP:'<path d="M3 6L12 18L21 6"/><path d="M3 20h18"/>',
 volumeProfile:'<path d="M4 20V10M9 20V6M14 20V12M19 20V8"/><path d="M2 20h20"/>',
 measurePrice:'<path d="M4 12h16M8 8l-3 4 3 4M16 8l3 4-3 4"/>',
 measureDate:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 measureBoth:'<path d="M3 21h18V3"/><path d="M7 21v-4M11 21v-4M15 21v-4"/>',
 rect:'<rect x="3" y="3" width="18" height="18" rx="2"/>',
 rotatedRect:'<rect x="7" y="7" width="10" height="10" rx="1" transform="rotate(45 12 12)"/>',
 circle:'<circle cx="12" cy="12" r="9"/>',
 ellipse:'<ellipse cx="12" cy="12" rx="10" ry="6"/>',
 triangleShape:'<path d="M12 4L21 20H3z"/>',
 polyline:'<path d="M3 20L8 12L13 17L18 6L21 10"/>',
 path:'<path d="M3 20C8 8 16 8 21 4"/>',
 arc:'<path d="M4 20A8 8 0 0 1 20 20"/>',
 curve:'<path d="M3 20C8 6 12 20 21 8"/>',
 brush:'<path d="M16.5 3.5a2 2 0 0 1 3 3L7 19l-4 1 1-4z"/><path d="M12 20h9"/>',
 highlighter:'<path d="M4 20h16"/><path d="M6 16l10-10a2 2 0 0 1 3 3L9 19l-5 1z"/>',
 arrow:'<path d="M3 12h16"/><path d="M13 6l6 6-6 6"/>',
 arrowMark:'<path d="M12 5l7 14H5z"/>',
 text:'<path d="M6 4h12M12 4v16M9 20h6"/>',
 priceNote:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 8v4M10 12h4"/><path d="M8 20h8"/>',
 pin:'<path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
 callout:'<path d="M4 5h16v10h-9l-3 4v-4H4z"/>',
 tableDraw:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
 emoji:'<circle cx="12" cy="12" r="9"/><path d="M8 10h.01M16 10h.01"/><path d="M8 14a4 4 0 0 0 8 0"/>',
 measure:'<path d="M2 20h20V8"/><path d="M6 20v-3M10 20v-3M14 20v-3M18 20v-3"/>',
 zoom:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>',
 magnetStrong:'<path d="M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3H6z"/>',
 magnetWeak:'<path d="M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3H6z"/>',
 keepDrawing:'<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/>',
 lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
 hideDrawings:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
 hideIndicators:'<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><path d="M3 3l18 18"/>',
 removeAll:'<path d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14"/>'
};
function toolSVG(id){ let inner=TOOL_SVG[id]||'<circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>'; return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'+inner+'</svg>'; }
// Flyout
document.querySelectorAll('#drawToolbar .toolGrpBtn').forEach(btn=>{
 btn.onclick=(e)=>{ e.stopPropagation(); let grp=btn.dataset.group; let fly=$('toolFlyout'); let items=TOOL_GROUPS[grp]||[]; fly.innerHTML='<div class="grp">'+grp+' — click a tool</div>'+items.map(x=>'<button data-tool="'+x.id+'" data-name="'+x.name+'"><span class="flyIcon">'+toolSVG(x.id)+'</span><span style="flex:1"><b>'+x.name+'</b><div style="font-size:11px;color:#787b86">'+x.desc+'</div></span></button>').join(''); let r=btn.getBoundingClientRect(); fly.style.left=(r.right+6)+'px'; fly.style.top=r.top+'px'; fly.style.display='block'; fly.querySelectorAll('button').forEach(b=>b.onclick=()=>{ let id=b.dataset.tool, nm=b.dataset.name; fly.style.display='none'; if(id==='magnetStrong'){ magnetMode='strong'; $('magnetStrong').checked=true; $('magnetWeak').checked=false; setActiveTool('cross','Cross'); return; } if(id==='magnetWeak'){ magnetMode='weak'; $('magnetWeak').checked=true; $('magnetStrong').checked=false; setActiveTool('cross','Cross'); return; } if(id==='keepDrawing'){ $('keepDrawing').checked=!$('keepDrawing').checked; syncRailButtons(); return; } if(id==='lock'){ $('lockDrawings').checked=!$('lockDrawings').checked; log('Lock '+( $('lockDrawings').checked?'ON':'OFF')); syncRailButtons(); return; } if(id==='hideDrawings'){ hideDrawings=!hideDrawings; window.hideDrawings=hideDrawings; draw(); syncRailButtons(); return; } if(id==='hideIndicators'){ hideIndicators=!hideIndicators; window.hideIndicators=hideIndicators; Object.values(attachedScripts).forEach(s=>s.enabled=!hideIndicators); renderAttached(); draw(); return; } if(id==='removeAll'){ if(confirm('Remove ALL drawings?')){ pushHistory(); drawings=[]; selectDrawing(-1); saveDrawings(); draw(); } return; } if(id==='zoom'){ setActiveTool('zoom','Zoom'); return; } if(id==='measure'){ setActiveTool('measure','Measure'); return; } if(id==='eraser'){ setActiveTool('eraser','Eraser'); return; } setActiveTool(id,nm); pendingPoints=[]; }); };
});
document.addEventListener('click',e=>{ if(!e.target.closest('#toolFlyout') && !e.target.closest('#drawToolbar')) $('toolFlyout').style.display='none'; });
// v29: bottom rail icon toggles (magnet cycles Off -> Weak -> Strong)
function syncRailButtons(){
 let m=$('railMagnet'); if(m){ m.classList.toggle('active', magnetMode!=='off'); m.title='Magnet: '+(magnetMode==='off'?'Off':magnetMode==='weak'?'Weak - snap near candle':'Strong - snap to OHLC')+' (click to cycle)'; }
 let k=$('railKeep'); if(k) k.classList.toggle('active', !!$('keepDrawing')?.checked);
 let l=$('railLock'); if(l) l.classList.toggle('active', !!$('lockDrawings')?.checked);
 let _pal=$('drawPalette'); if(_pal) _pal.classList.toggle('locked', !!$('lockDrawings')?.checked);
 let h=$('railHide'); if(h){ h.classList.toggle('active', !!hideDrawings); h.title='Hide Drawings: '+(hideDrawings?'ON':'OFF'); }
}
$('railMagnet').onclick=()=>{ magnetMode = magnetMode==='off'?'weak':(magnetMode==='weak'?'strong':'off'); $('magnetStrong').checked=(magnetMode==='strong'); $('magnetWeak').checked=(magnetMode==='weak'); log('Magnet: '+magnetMode); syncRailButtons(); };
$('railKeep').onclick=()=>{ $('keepDrawing').checked=!$('keepDrawing').checked; log('Keep Drawing '+( $('keepDrawing').checked?'ON':'OFF')); syncRailButtons(); };
$('railLock').onclick=()=>{ $('lockDrawings').checked=!$('lockDrawings').checked; log('Lock '+( $('lockDrawings').checked?'ON':'OFF')); syncRailButtons(); };
$('railHide').onclick=()=>{ hideDrawings=!hideDrawings; window.hideDrawings=hideDrawings; draw(); syncRailButtons(); };
$('railDelete').onclick=()=>{ if(confirm('Remove ALL drawings?')){ pushHistory(); drawings=[]; selectDrawing(-1); saveDrawings(); draw(); } };
// v38: click the tool-name label under the rail to show/hide the drawing-style palette on demand.
(function(){ let _lbl=$('activeToolLabel'); if(!_lbl) return; _lbl.style.cursor='pointer'; _lbl.title='Click to show/hide drawing style (color / width / extend)'; _lbl.onclick=()=>{ let _pal=$('drawPalette'); if(!_pal) return; if(_pal.style.display==='flex'){ _pal.style.display='none'; } else { let r=$('drawToolbar').getBoundingClientRect(); _pal.style.left=(r.right+6)+'px'; _pal.style.top=(r.top+8)+'px'; _pal.style.display='flex'; } }; })();

syncRailButtons();
// Top toolbar wiring
$('chartType').onchange=()=>{ window.chartType=$('chartType').value; draw(); updateActiveTabMeta(); };
$('customTF').onchange=()=>{ window.customTfValue=$('customTF').value||''; if(window.customTfValue){ document.querySelectorAll('#tfbar button').forEach(b=>b.classList.remove('active')); } else { document.querySelector('#tfbar button[data-tf="M15"]')?.classList.add('active'); } window._tfLoading=true; loadAll(); updateActiveTabMeta(); };
$('tplSave').onclick=()=>{ $('tplDialog').classList.add('open'); };
$('tplDoSave').onclick=()=>{ let name=$('tplName').value.trim()||('Chart Style '+(new Date().toLocaleTimeString())); let tpl={name, attached:Object.keys(attachedScripts), drawings, chartType:window.chartType, tf:tf(), sym:sym()}; let all=JSON.parse(localStorage.getItem('chartsee_templates')||'[]'); all.push(tpl); localStorage.setItem('chartsee_templates', JSON.stringify(all)); refreshTplList(); $('tplDialog').classList.remove('open'); log('Chart Style saved: '+name); };
function refreshTplList(){ let all=JSON.parse(localStorage.getItem('chartsee_templates')||'[]'); $('tplLoad').innerHTML='<option value="">Chart Style ▾</option><option value="__save">💾 Save Current Chart Style…</option>'+all.map((x,i)=>'<option value="'+i+'">'+x.name+'</option>').join(''); }
refreshTplList();
$('tplLoad').onchange=()=>{ if($('tplLoad').value==='__save'){ $('tplLoad').value=''; $('tplDialog').classList.add('open'); return; } let all=JSON.parse(localStorage.getItem('chartsee_templates')||'[]'); let tpl=all[+$('tplLoad').value]; if(!tpl) return; if(tpl.chartType){ window.chartType=tpl.chartType; $('chartType').value=tpl.chartType; } if(tpl.drawings){ pushHistory(); drawings=tpl.drawings; saveDrawings(); } draw(); log('Chart Style loaded: '+tpl.name+' — re-attach scripts from Library (scripts are not auto-run for safety)'); };
$('alertBtn').onclick=()=>{ $('alertDialog').classList.add('open'); $('alertSym').value=sym(); $('alertPrice').value=candles[candles.length-1]?.close||''; renderAlertList(); };
function renderAlertList(){ $('alertList').innerHTML = alertsList.length? alertsList.map((a,i)=>'<div style="padding:6px;border-bottom:1px solid #2a2e39">'+a.symbol+' '+a.cond+' '+a.price+' — '+a.msg+' <button data-i="'+i+'" style="padding:2px 6px">Del</button></div>').join('') : '<div style="color:#787b86">No alerts yet.</div>'; $('alertCount').textContent = alertsList.length? '('+alertsList.length+')':''; $('alertList').querySelectorAll('button').forEach(b=>b.onclick=()=>{ alertsList.splice(+b.dataset.i,1); localStorage.setItem('chartsee_alerts', JSON.stringify(alertsList)); renderAlertList(); }); }
renderAlertList();
function alertDoSave(){ let a={symbol:$('alertSym').value.toUpperCase(), cond:$('alertCond').value, price:parseFloat($('alertPrice').value), msg:$('alertMsg').value||'Price alert', action:$('alertAction').value}; if(candles.length) a.last=candles[candles.length-1].close; alertsList.push(a); localStorage.setItem('chartsee_alerts', JSON.stringify(alertsList)); renderAlertList(); $('alertDialog').classList.remove('open'); log('Alert created: '+$('alertSym').value+' '+$('alertCond').value+' '+$('alertPrice').value); }
$('alertDoSave').onclick=alertDoSave;
function checkAlerts(){ return (async function(){ try{ let i=alertsList.length-1; while(i>=0){ let a=alertsList[i]; if(!a||!a.symbol){ i--; continue; } let t=await (await fetch(API+'/tick?symbol='+encodeURIComponent(a.symbol)+'&account_id='+acc())).json(); let last=t.bid!=null?t.bid:(t.ask!=null?t.ask:null); if(last!=null){ let prev=a.last!=null?a.last:(a.price!=null?a.price:null); if(prev!=null){ let hit=(a.cond==='above'&&prev<a.price&&last>=a.price)||(a.cond==='below'&&prev>a.price&&last<=a.price)||(a.cond==='cross'&&((prev<a.price&&last>=a.price)||(prev>a.price&&last<=a.price))); if(hit){ log('🔔 ALERT: '+a.symbol+' '+a.msg+' @ '+last); try{ let _as={}; try{_as=JSON.parse(localStorage.getItem('chartsee_app_settings')||'{}');}catch(e){} let _vol=(_as.alertVol!=null?_as.alertVol:80); try{ let ctx=new (window.AudioContext||window.webkitAudioContext)(); let o=ctx.createOscillator(), g=ctx.createGain(); o.frequency.value=880; g.gain.value=(_vol/100)*0.25; o.connect(g); g.connect(ctx.destination); o.start(); setTimeout(()=>{o.stop(); ctx.close();}, 400); }catch(e){} if(_as.setSysNotif!==false && 'Notification' in window){ if(Notification.permission==='granted'){ new Notification('ChartSee Alert — '+a.symbol, {body: a.msg+' @ '+last+' crossed '+a.price}); } else if(Notification.permission!=='denied'){ Notification.requestPermission().then(p=>{ if(p==='granted') new Notification('ChartSee Alert — '+a.symbol, {body: a.msg+' @ '+last}); }); } else { alert('🔔 ChartSee Alert\n'+a.symbol+' '+a.msg+'\nPrice '+last+' crossed '+a.price); } } else { alert('🔔 ChartSee Alert\n'+a.symbol+' '+a.msg+'\nPrice '+last+' crossed '+a.price); } }catch(e){} alertsList.splice(i,1); localStorage.setItem('chartsee_alerts',JSON.stringify(alertsList)); renderAlertList(); i=alertsList.length; } else { a.last=last; } } else { a.last=last; } } i--; } }catch(e){} })(); }
setInterval(()=>{checkAlerts()},15000);
$('replayToggle').onclick=()=>{ replayMode=!replayMode; replayIdx=replayMode? Math.max(1, (view.end||candles.length)):0; replayPhase=replayMode?3:replayPhase /* v5: start full, then Next/Play forms next bar from open */; if(!replayMode&&replayTimer){ clearInterval(replayTimer); replayTimer=null; } $('replayToggle').classList.toggle('active',replayMode); draw(); log('Replay '+(replayMode?'ON':'OFF')); };
$('replayPrev').onclick=()=>{ if(!replayMode){ replayMode=true; $('replayToggle').classList.add('active'); } if(replayPhase>0){ replayPhase--; } else if(replayIdx>1){ replayIdx=Math.max(1,replayIdx-1); replayPhase=3; } draw(); }; /* v5: ◀ steps 1/4 bar, not 1 bar - so you see the candle un-form */
$('replayNext').onclick=()=>{ if(!replayMode){ replayMode=true; $('replayToggle').classList.add('active'); } if(replayPhase<3){ replayPhase++; } else if(replayIdx<candles.length){ replayIdx=Math.min(candles.length,replayIdx+1); replayPhase=0; } draw(); }; /* v5: ▶▶ steps 1/4 bar - new bar starts as dot at open */
$('replayPlay').onclick=()=>{ if(!replayMode){ replayMode=true; $('replayToggle').classList.add('active'); } if(replayTimer){ clearInterval(replayTimer); replayTimer=null; } replayTimer=setInterval(()=>{ if(replayPhase<3){ replayPhase++; } else if(replayIdx<candles.length){ replayIdx++; replayPhase=0; } draw(); if((replayIdx>=candles.length&&replayPhase>=3)||!replayMode){ clearInterval(replayTimer); replayTimer=null; } }, 250); /* v7: ▶ plays OHLC, 4x250ms = O -> L/H -> H/L -> C per bar */ };
$('undoBtn').onclick=doUndo; $('redoBtn').onclick=doRedo;
document.addEventListener('keydown',e=>{ if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey){ e.preventDefault(); doUndo(); } if(((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y')||((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='z')){ e.preventDefault(); doRedo(); } if((e.ctrlKey||e.metaKey)&&e.key==='/'){ e.preventDefault(); $('quickDialog').classList.add('open'); $('quickInput').focus(); } if(e.shiftKey&&e.key.toLowerCase()==='f'){ document.getElementById('chartWrap').requestFullscreen?.(); } if(e.key==='Escape'){ $('quickDialog').classList.remove('open'); } });

// v19: Layout Save = Save current workspace into current layout. If no layout yet, name a new one.
function updateLayoutNameLabel(){ try{ let tab=getActiveTabState(); let name=(tab && tab.layoutName) || 'No layout'; if(tab && tab.layoutTime && tab.layoutSym && (tab.symbol||'').toUpperCase()!==String(tab.layoutSym).toUpperCase()) name=name+' • Symbol changed - will save as NEW'; let el=$('layoutNameLabel'); if(el) el.textContent=name; }catch(e){} }
function markLayoutDirty(){ let el=$('layoutSaveState'); if(el){ el.textContent='● Save'; el.className='dirty'; } let _b=$('layoutSave'); if(_b) _b.classList.add('dirty'); }
function markLayoutSaved(){ let el=$('layoutSaveState'); if(el){ el.textContent='✓ Saved'; el.className='saved'; } let _b=$('layoutSave'); if(_b) _b.classList.remove('dirty'); }

$('layoutDoSave').onclick=()=>{ let name=$('layoutName').value.trim()||('Layout '+(new Date().toLocaleTimeString())); saveCurrentWorkspace(name, false); }; // P7: Was direct write to GLOBAL chartsee_layouts with partial snapshot (no indicators/drawings/style). Now uses saveCurrentWorkspace - per-broker, full snapshot, fork-aware.

// V1 Workspaces: Save Workspace button - opens dialog, pre-fills name from current tab / workspace.
try{
  if($('saveWorkspaceBtn')) $('saveWorkspaceBtn').onclick=()=>{
    let cur=getActiveTabState(); if(!cur || cur.kind==='newtab'){ log('Open a chart first, then Save Workspace.'); return; }
    let dlg=$('saveWorkspaceDialog'); if(!dlg) return;
    let inp=$('saveWorkspaceName'); if(inp){ let _forked=!!(cur.layoutTime && cur.layoutSym && (cur.symbol||'').toUpperCase()!==String(cur.layoutSym).toUpperCase()); inp.value=_forked? ((cur.symbol||'XAUUSD')+' '+(cur.timeframe||'M15')+' (from '+(cur.layoutName||'')+')') : (cur.layoutName||((cur.symbol||'XAUUSD')+' '+(cur.timeframe||'M15'))); }
    let fav=$('saveWorkspaceFav'); if(fav) fav.checked=false;
    let meta=$('saveWorkspaceMeta'); if(meta){ let _sc=Object.keys(cur.attachedScripts||{}).length; let _dr=(cur.drawings||[]).length; let _mode=''; if(cur.layoutTime){ let _same=((cur.symbol||'').toUpperCase()===String(cur.layoutSym||cur.symbol).toUpperCase() && (cur.timeframe||'')===String(cur.layoutTf||cur.timeframe)); _mode=_same?(' • Will UPDATE "'+(cur.layoutName||'')+'"') : (' • Symbol changed from '+(cur.layoutSym||'')+' - will save as NEW, "'+(cur.layoutName||'')+'" untouched'); } else { _mode=' • Will save as NEW Workspace'; } meta.textContent=(cur.symbol||'')+' '+(cur.timeframe||'')+' • '+_sc+' indicator'+(_sc===1?'':'s')+' • '+_dr+' drawing'+(_dr===1?'':'s')+' • '+(cur.account_id||'')+_mode; }
    dlg.classList.add('open'); if(inp) inp.focus();
  };
  if($('saveWorkspaceDo')) $('saveWorkspaceDo').onclick=()=>{
    let name=($('saveWorkspaceName')||{}).value||''; let fav=!!($('saveWorkspaceFav')||{}).checked;
    let dlg=$('saveWorkspaceDialog'); if(dlg) dlg.classList.remove('open');
    saveCurrentWorkspace(name, fav);
  };
}catch(e){}
