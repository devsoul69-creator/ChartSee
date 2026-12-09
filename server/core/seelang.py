# SeeLang V1 - ChartSee's own indicator language. ENGINE ONLY - indicators live in seelang_lib/*.see
# No backwards compatibility. No legacy. This is V1. No released version before this.
# v5: indicators moved to seelang_lib/*.see. Engine holds only validator, exec, drawing, inputs, strategy, security.\n# v3 adds (from Dashboard/Drawing/HTF/Strategy audit): input_session, in_session/killzone, table_new/table_cell, label_new/set_text/set_xy/delete, line_new/set_xy/delete, box_new/get_top/set_*, array helpers, str_format/str_tostring, color_new/color_rgb, syminfo/timeframe, barstate/bar_index, security_multi/security_lower_tf, strategy pyramiding/commission/slippage/position_avg_price, ta.mom/change/valuewhen/barssince, prev/history.
# v1/v2 scripts still run - v3 is backwards compatible.
# Distinct syntax on purpose: no //@version, no indicator(), no ta.*, no plot()/plotshape().
# File extension: .see
# Example:
#   # My EMA Cross - SeeLang V1
#   script "My EMA Cross" on chart
#   fastLen = 12
#   slowLen = 26
#   fast = ema(close, fastLen)
#   slow = ema(close, slowLen)
#   line(fast, color="#2962ff", name="Fast")
#   line(slow, color="#f23645", name="Slow")
#   mark(crossUp(fast, slow), label="BUY", color="green")
#   mark(crossDown(fast, slow), label="SELL", color="red")
import ast
import math
import re
import traceback

SEELANG_EXAMPLE = """# My EMA Cross - SeeLang V1
script "My EMA Cross" on chart
fastLen = 12
slowLen = 26
fast = ema(close, fastLen)
slow = ema(close, slowLen)
line(fast, color="#2962ff", name="Fast")
line(slow, color="#f23645", name="Slow")
mark(crossUp(fast, slow), label="BUY", color="green")
mark(crossDown(fast, slow), label="SELL", color="red")
"""

SEELANG_DOCS = {
    "version": "V1 - engine only, indicators in seelang_lib/*.see",
    "v3_dashboard": ["input_session('Session','0930-1600'), in_session(time, '0930-1600') -> bool list, table_new(pos, cols, rows), table_cell(table, col, row, text, text_color, bgcolor, text_size), label_new(index, price, text, style, color), label_set_text(label, text), label_set_xy(label, index, price)"],
    "v3_drawing": ["box_new(left, top, right, bottom, color, bgcolor, text), box_delete(box), box_get_top(box), box_set_bgcolor(box, color), box_set_border_color(box, color), line_new(x1,y1,x2,y2,color,style,width), line_set_xy1/xy2, line_delete, arr_push/arr_shift/arr_size/arr_get/arr_avg/arr_join"],
    "v3_htf": ["security_multi('H1', ['close','ema']) -> dict, security_lower_tf('5','close') -> list per bar, security('H1','close') - single"],
    "v3_strategy": ["strategy_config(capital=10000, qty_pct=20, pyramiding=3, commission_pct=0.1, slippage=2), backtest(..., pyramiding=3), position_avg_price(), position_size()"],
    "v3_homma": ["str_format('A {0} B {1}', a, b), str_tostring(v, '#.##'), str_contains/startsWith/upper/trim/split/substring/tonumber, color_new('#fff', 70), color_rgb(255,0,0), syminfo_mintick/ticker/period, timeframe_in_seconds('H1'), barstate_islast/isconfirmed/isfirst, bar_index, prev(close,1), mom(close,14), change(close), valuewhen(cond, src), barssince(cond)"],

    "inputs": ["input_bool('Show OB', True), input_int('Count', 5, 1, 20), input_float('Min Gap', 0.15), input_string('Mitigation', 'Absolute', ['Absolute','Middle']), input_color('Bull', '#089981'), input_timeframe('Gap TF', '') - registers settings UI, returns default"],
    "strategy": ["script 'My Strat' strategy - header with strategy, entry('Long', 'BUY', when=cond), exit('Exit', 'Long', sl=..., tp=...), close_position('Long') - returns trades + backtest"],
    "security": ["security('H1', 'close') - HTF series. Backend fetches HTF candles when code contains security(). Falls back to chart TF if not supplied."],
    "more_ta": ["macd(close), bb(close), supertrend(high, low, close), vwma(close, volume), cci(high, low, close), mfi(high, low, close, volume), willr(high, low, close), adx(high, low, close)"],
    "drawing_v2": ["plot(series, color, style='line'/'area'/'histogram', name), hline(price, color, label), bgcolor(cond, color), barcolor(cond, color), table(rows, title), label(price, text, color, index)"],

    "data": ["close, open, high, low, volume, time - price arrays"],
    "averages": ["ema(source, length), sma(source, length), wma(source, length)"],
    "oscillators": ["rsi(source, length=14), atr(length=14), stoch(close, high, low, length=14)"],
    "signals": ["crossUp(a,b), crossDown(a,b), highest(source, length), lowest(source, length)"],
    "drawing": ['line(series, color="#2962ff", name="Fast"), mark(condition, label="BUY", color="green"), zone(top, bottom, color="#089981", label="BUY ZONE", start=0, end=100, kind="OB")'],
    "pivots": ["pivotHigh(high, left, right), pivotLow(low, left, right) - pivot value at pivot bar, None elsewhere"],
    "vob": ["VOB.see - Volumetric Order Blocks + FVG + Premium/Discount, see VOB.see for full inputs"],
}


# --- SeeLang v4 engine bundle (2026-12-09, locked plan) ---
# Validator: __ dunder only, not single _. No version header in V1.
# Line map: cleaned line -> original SeeLang line. O(N) hotspots. Wilder RSI. nz/change.

# --- SeeLang v5: Library loader - ALL indicators live in .see files, none in this file ---
# Engine only: validator, line map, exec, drawing, inputs, strategy, security, session, str/color/array.
# Indicators are loaded from seelang_lib/*.see into the same globals before user code runs.
# If a .see file is missing, fail loud - do NOT silently fall back to Python indicators.
import os as _os
_SEELANG_LIB_DIR = _os.path.join(_os.path.dirname(__file__), "seelang_lib")
_SEELANG_REQUIRED = ["ema","sma","wma","rsi","atr","macd","bb","supertrend","vwma","vwap","cci","mfi","willr","adx","mom","pivotHigh","pivotLow","stoch","crossUp","crossDown","highest","lowest"]
def _load_seelang_library(_globals):
    lib_dir = _SEELANG_LIB_DIR
    if not _os.path.isdir(lib_dir):
        # Also try server/seelang_lib and CWD fallback
        for _cand in ["server/core/seelang_lib", "server/seelang_lib", "seelang_lib"]:
            if _os.path.isdir(_cand):
                lib_dir = _cand
                break
    if not _os.path.isdir(lib_dir):
        raise SeeLangError(f"SeeLang library not found: {lib_dir} - copy seelang_lib/*.see to server/core/seelang_lib/")
    _files = sorted([f for f in _os.listdir(lib_dir) if f.endswith(".see")])
    if not _files:
        raise SeeLangError(f"SeeLang library empty: {lib_dir} has no .see files")
    for _fname in _files:
        _path = _os.path.join(lib_dir, _fname)
        try:
            with open(_path, "r", encoding="utf-8") as _f:
                _code = _f.read()
        except Exception as e:
            raise SeeLangError(f"SeeLang library {_fname}: cannot read: {e}")
        # Library files are trusted (shipped with app). Strip script header if present, keep defs.
        _lib_lines = []
        for _ln in _code.splitlines():
            _s = _ln.strip()
            if _s.startswith("script "):
                continue
            _lib_lines.append(_ln)
        _lib_src = "\n".join(_lib_lines)
        try:
            exec(_lib_src, _globals)
        except SeeLangError:
            raise
        except Exception as e:
            raise SeeLangError(f"SeeLang library {_fname}: {type(e).__name__}: {e}")
    _missing = [k for k in _SEELANG_REQUIRED if k not in _globals]
    if _missing:
        raise SeeLangError(f"SeeLang library missing indicators: {', '.join(_missing)} - check seelang_lib/*.see")

class SeeLangError(Exception):
    pass

_SEELANG_BLOCKED_CALLS = {"exec","eval","open","compile","__import__","getattr","setattr","delattr","globals","locals","vars","dir","breakpoint","input","help","memoryview","__build_class__","__loader__","__spec__"}

def _seelang_validate_ast(cleaned_src, line_map):
    # cleaned_src is Python after cleaning. Validate it, map Python line -> SeeLang line.
    try:
        tree = ast.parse(cleaned_src)
    except SyntaxError as e:
        # Map syntax error line via line_map
        py_line = getattr(e, "lineno", 1) or 1
        see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
        raise SeeLangError(f"SeeLang line {see_line}: syntax error: {e.msg}")
    for node in ast.walk(tree):
        # Import / ImportFrom - never allowed in SeeLang
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            py_line = getattr(node, "lineno", 1) or 1
            see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
            raise SeeLangError(f"SeeLang line {see_line}: import is not allowed in SeeLang")
        # Attribute with __ prefix - dunder only. Single _ allowed.
        if isinstance(node, ast.Attribute):
            attr = getattr(node, "attr", "") or ""
            if attr.startswith("__"):
                py_line = getattr(node, "lineno", 1) or 1
                see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
                raise SeeLangError(f"SeeLang line {see_line}: dunder attribute .{attr} is not allowed")
            if attr in _SEELANG_BLOCKED_CALLS:
                py_line = getattr(node, "lineno", 1) or 1
                see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
                raise SeeLangError(f"SeeLang line {see_line}: .{attr}() is not allowed in SeeLang")
        # Name with __ prefix - e.g. __class__, __builtins__
        if isinstance(node, ast.Name):
            nid = getattr(node, "id", "") or ""
            if nid.startswith("__"):
                py_line = getattr(node, "lineno", 1) or 1
                see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
                raise SeeLangError(f"SeeLang line {see_line}: {nid} is not allowed in SeeLang")
        # Call to blocked function - Call(func=Name(id)) only, not Name use as value.
        # This allows price array `open` as a value, but blocks open() call.
        if isinstance(node, ast.Call):
            fn = getattr(node, "func", None)
            if isinstance(fn, ast.Name) and fn.id in _SEELANG_BLOCKED_CALLS:
                py_line = getattr(node, "lineno", 1) or 1
                see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
                raise SeeLangError(f"SeeLang line {see_line}: {fn.id}() is not allowed in SeeLang")
            if isinstance(fn, ast.Attribute) and (fn.attr or "").startswith("__"):
                py_line = getattr(node, "lineno", 1) or 1
                see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
                raise SeeLangError(f"SeeLang line {see_line}: .{fn.attr}() is not allowed in SeeLang")


def _nz(src, replacement=0):
    # nz(None) -> replacement, nz(list) -> list with None replaced. Essential for SMC pivots.
    if isinstance(src, (list, tuple)):
        return [replacement if v is None else v for v in src]
    return replacement if src is None else src

def _change(src, length=1):
    # change(src) = src - src[1], change(src, length) = src - src[length]. Exposed as change() in SeeLang.
    length=int(length) if length is not None else 1
    if length<=0: return [0]*len(src)
    return [src[i]-src[i-length] if i>=length else 0 for i in range(len(src))]
def _prev(src, n=1):
    # prev(close,1)[i] = close[i-1]
    return [src[i-n] if i-n>=0 else None for i in range(len(src))]
def _valuewhen(cond, src, occ=0):
    # O(N) single pass. Old was O(N^2): rebuilt hits from scratch for every bar, froze backend on 5000 bars.
    occ=int(occ) if occ is not None else 0
    vals=[]; hits=[]
    for i in range(len(cond)):
        if cond[i]: hits.append(src[i])
        vals.append(hits[-1-occ] if len(hits)>occ else None)
    return vals
def _barssince(cond):
    out=[]; last=None
    for i,v in enumerate(cond):
        if v: last=i
        out.append(i-last if last is not None else None)
    return out
def _color_new(color, transparency=0):
    # color.new(#fff, 70) -> return hex string for frontend compat. Transparency is noted in comment, not in value.
    # Frontend draws with hex; transparency (0-100) would need rgba - kept as hex for now, v3.1 can return rgba.
    return color
def _color_rgb(r,g,b): return f"#{int(r):02x}{int(g):02x}{int(b):02x}"
def _str_tostring(v, fmt=None):
    if v is None: return "-"
    if fmt is None: return str(v)
    # "#.##", "#.####", "0.00", "0", "0.0" -> python format
    if fmt.startswith("#."):
        dec=len(fmt.split(".")[1]); return f"{float(v):.{dec}f}"
    if fmt=="format.mintick" or fmt=="mintick": return f"{float(v):.2f}"
    if fmt in ("0","0.0","0.00","#.##","#.###","#.####"): 
        dec={"0":0,"0.0":1,"0.00":2,"#.##":2,"#.###":3,"#.####":4}.get(fmt,2); return f"{float(v):.{dec}f}"
    try: return format(float(v), fmt)
    except: return str(v)
def _str_format(tmpl, *args):
    # str.format("Session: {0} | Bias: {1}", a, b) -> Python .format
    try: return tmpl.format(*args)
    except: return tmpl
def _in_session(times, session_str, tz_offset=8):
    # session "0930-1600" in exchange time. times are epoch ms. Convert to MYT hour/min for demo.
    # Returns bool list. For real exchange tz, backend should pass tz-aware times; this is a close approximation.
    import datetime
    try:
        start_s, end_s = session_str.split("-")
        sh, sm = int(start_s[:2]), int(start_s[2:]); eh, em = int(end_s[:2]), int(end_s[2:])
    except: return [True]*len(times)
    out=[]
    for tms in times:
        dt=datetime.datetime.utcfromtimestamp(tms/1000 if tms>1e12 else tms) + datetime.timedelta(hours=tz_offset)
        mins=dt.hour*60+dt.minute; s=sh*60+sm; e=eh*60+em
        out.append(s<=mins<e if s<e else (mins>=s or mins<e))
    return out

def run_seelang(code, candles, extra_candles=None, inputs_override=None, is_live=False, is_backtest=None):
    # is_live: True = live forming bar, barstate_isconfirmed last bar = False. False/backtest = all True.
    # is_backtest overrides is_live if given. V1: no version header.
    # extra_candles: {"H1": [candles], "H4": [...]} for security()/HTF - backend fills this when code uses security()
    # inputs_override: {"Count": 10} - frontend settings panel overrides defaults
    close=[c["close"] for c in candles]; open_=[c["open"] for c in candles]; high=[c["high"] for c in candles]; low=[c["low"] for c in candles]; volume=[c.get("volume",0) for c in candles]; time=[c["time"] for c in candles]
    # V1: no version parsing. No # @seelang=N. Engine is V1.
    _is_live = (not is_backtest) if is_backtest is not None else bool(is_live)
    _lib = {}  # Filled after library load: _lib['ema'], _lib['rsi'], etc.
    _warnings = []
    lines_out={}; marks=[]; zones=[]; tables=[]; hlines=[]; bg=[]; barcolors=[]; trades=[]; inputs_meta=[]; alerts=[]; labels=[]; label_objs=[]; line_objs=[]; box_objs=[]; table_objs=[]; strat_cfg={"capital":10000,"qty_pct":100,"pyramiding":1,"commission_pct":0,"slippage":0}
    def line(series, color="#2962ff", name=None):
        n = name or f"line{len(lines_out)+1}"
        lines_out[n]={"values": list(series), "color": color}
    def mark(cond, label="", color="green"):
        cmap={"green":"#089981","red":"#f23645","blue":"#2962ff","yellow":"#f5c518"}
        col=cmap.get(str(color).lower(), color if isinstance(color,str) and color.startswith("#") else "#f5c518")
        for i,v in enumerate(cond):
            if v: marks.append({"index": i, "time": time[i] if i<len(time) else 0, "price": close[i] if i<len(close) else 0, "label": label, "color": col})
    def zone(top, bottom, color="#089981", label="", start=None, end=None, kind="zone"):
        zones.append({"top": top, "bottom": bottom, "color": color, "label": label, "start": start, "end": end, "kind": kind})
    def hline(price, color="#787b86", label=""):
        hlines.append({"price": price, "color": color, "label": label})
    def bgcolor(cond, color="#2962ff"):
        for i,v in enumerate(cond):
            if v: bg.append({"index": i, "color": color})
    def barcolor(cond, color="#2962ff"):
        for i,v in enumerate(cond):
            if v: barcolors.append({"index": i, "color": color})
    def alert(cond, msg="Alert"):
        for i,v in enumerate(cond):
            if v: alerts.append({"index": i, "msg": msg})
    # Inputs - register + return default (or override from frontend settings panel)
    def _inp(name, default, kind, opts=None, minv=None, maxv=None, group=None, step=None):
        inputs_meta.append({"name": name, "default": default, "type": kind, "options": opts, "min": minv, "max": maxv, "group": group, "step": step})
        if inputs_override and name in inputs_override: return inputs_override[name]
        return default
    def input_bool(name, default=True, group=None): return bool(_inp(name, default, "bool", group=group))
    def input_int(name, default=5, minv=None, maxv=None, group=None, step=None): return int(_inp(name, default, "int", minv=minv, maxv=maxv, group=group, step=step))
    def input_float(name, default=0.0, minv=None, maxv=None, group=None, step=None): return float(_inp(name, default, "float", minv=minv, maxv=maxv, group=group, step=step))
    def input_string(name, default="", options=None, group=None): return str(_inp(name, default, "string", opts=options, group=group))
    def input_color(name, default="#2962ff", group=None): return str(_inp(name, default, "color", group=group))
    def input_timeframe(name, default="", group=None): return str(_inp(name, default, "timeframe", group=group))
    def input_session(name, default="0930-1600", group=None): return str(_inp(name, default, "session", group=group))
    def input_symbol(name, default="", group=None): return str(_inp(name, default, "symbol", group=group))
    # Strategy - entry/exit tracking, simple long/short, one position at a time
    _pos = {"side": None, "entry": 0, "index": -1, "id": None}
    def entry(id, side, when=None, qty=1.0):
        # when: bool list or None (enter on next bar after signal). If when is None, enter at bar 0.
        cond = when if when is not None else [True]*len(close)
        for i,v in enumerate(cond):
            if v and _pos["side"] is None:
                _pos.update({"side": side, "entry": close[i], "index": i, "id": id, "qty": qty})
                trades.append({"id": id, "side": side, "entry": close[i], "index": i, "type": "entry"})
                break
        return _pos["side"]
    def exit(id, from_id=None, when=None, sl=None, tp=None):
        # Simplified: exit on when, or on sl/tp hit after entry
        if _pos["side"] is None: return
        for i in range(_pos["index"]+1, len(close)):
            hit=False; reason=""
            if when is not None and i < len(when) and when[i]: hit=True; reason="signal"
            if sl is not None:
                if _pos["side"]=="BUY" and close[i]<=_pos["entry"]-sl: hit=True; reason="SL"
                if _pos["side"]=="SELL" and close[i]>=_pos["entry"]+sl: hit=True; reason="SL"
            if tp is not None:
                if _pos["side"]=="BUY" and close[i]>=_pos["entry"]+tp: hit=True; reason="TP"
                if _pos["side"]=="SELL" and close[i]<=_pos["entry"]-tp: hit=True; reason="TP"
            if hit:
                pnl=(close[i]-_pos["entry"])*(1 if _pos["side"]=="BUY" else -1)
                trades.append({"id": id, "side": _pos["side"], "entry": _pos["entry"], "exit": close[i], "index": i, "pnl": pnl, "reason": reason, "type": "exit"})
                _pos.update({"side": None, "entry": 0, "index": -1, "id": None})
                break
    def close_position(id=None, when=None):
        return exit(id or "close", when=when)
    def backtest(entry_cond, exit_cond, sl=None, tp=None, id="Strat"):
        # Proper multi-trade backtest - loop bars, track one position, entry on entry_cond, exit on exit_cond/SL/TP
        pos=None; entry_price=0; entry_idx=-1
        for i in range(len(close)):
            if pos is None and i < len(entry_cond) and entry_cond[i]:
                pos="BUY"; entry_price=close[i]; entry_idx=i
                trades.append({"id": id, "side": "BUY", "entry": entry_price, "index": entry_idx, "type": "entry"})
            elif pos is not None:
                hit=False; reason=""
                if i < len(exit_cond) and exit_cond[i]: hit=True; reason="signal"
                if sl is not None and close[i] <= entry_price - sl: hit=True; reason="SL"
                if tp is not None and close[i] >= entry_price + tp: hit=True; reason="TP"
                if hit:
                    # V1: apply strat_cfg commission + slippage (was ignored before)
                    _comm = float(strat_cfg.get("commission_pct", 0) or 0) / 100.0 * entry_price
                    _slip = float(strat_cfg.get("slippage", 0) or 0)
                    pnl=(close[i]-_slip) - (entry_price+_slip) - _comm
                    trades.append({"id": id, "side": pos, "entry": entry_price, "exit": close[i], "index": i, "pnl": pnl, "reason": reason, "type": "exit"})
                    pos=None
        return len([x for x in trades if x.get("type")=="exit"])
    def position_size(): return 1.0 if _pos["side"] else 0.0
    # Security / HTF - V1: raises if backend did not supply extra_candles
    def security(tf, field="close"):
        # V1: no fallback. If HTF data not supplied, raise. Silent fallback lies.
        if extra_candles and tf in extra_candles:
            c=extra_candles[tf]
            return [x.get(field, x.get("close",0)) for x in c]
        raise SeeLangError(f"HTF '{tf}' data not available - backend did not supply extra_candles for {tf}")
    # --- V1: object lifecycle - box / line / label / table ---
    def box_new(left=None, top=None, right=None, bottom=None, color="#089981", bgcolor=None, border_color=None, text="", text_color=None, text_size="small", **kw):
        # SeeLang: box.new(left=..., top=..., right=..., bottom=...) - left/right are time or bar_index
        b={"id": len(box_objs), "left": left, "top": top, "right": right, "bottom": bottom, "color": color, "bgcolor": bgcolor or color, "border_color": border_color or color, "text": text, "text_color": text_color, "text_size": text_size}
        box_objs.append(b); zones.append({"top": top, "bottom": bottom, "color": bgcolor or color, "label": text, "start": left, "end": right, "kind": "box", "box_id": b["id"]})
        return b
    def box_delete(b):
        if isinstance(b, dict) and b in box_objs: box_objs.remove(b)
    def box_get_top(b): return b.get("top") if isinstance(b, dict) else None
    def box_get_bottom(b): return b.get("bottom") if isinstance(b, dict) else None
    def box_set_bgcolor(b, c):
        if isinstance(b, dict): b["bgcolor"]=c
    def box_set_border_color(b, c):
        if isinstance(b, dict): b["border_color"]=c
    def box_set_right(b, r):
        if isinstance(b, dict): b["right"]=r
    def line_new(x1=None, y1=None, x2=None, y2=None, color="#2962ff", style="solid", width=1, extend="none", **kw):
        ln={"id": len(line_objs), "x1": x1, "y1": y1, "x2": x2, "y2": y2, "color": color, "style": style, "width": width, "extend": extend}
        line_objs.append(ln); return ln
    def line_delete(ln):
        if isinstance(ln, dict) and ln in line_objs: line_objs.remove(ln)
    def line_set_xy1(ln, x, y):
        if isinstance(ln, dict): ln["x1"]=x; ln["y1"]=y
    def line_set_xy2(ln, x, y):
        if isinstance(ln, dict): ln["x2"]=x; ln["y2"]=y
    def line_set_color(ln, c):
        if isinstance(ln, dict): ln["color"]=c
    def label_new(index=None, price=None, text="", style="label_down", color="#000000", textcolor="#ffffff", size="small", **kw):
        lb={"id": len(label_objs), "index": index, "price": price, "text": text, "style": style, "color": color, "textcolor": textcolor, "size": size}
        label_objs.append(lb)  # V1: only label_objs, no duplicate legacy labels list
        return lb
    def label_delete(lb):
        if isinstance(lb, dict) and lb in label_objs: label_objs.remove(lb)
    def label_set_text(lb, txt):
        if isinstance(lb, dict): lb["text"]=txt
    def label_set_xy(lb, idx, price):
        if isinstance(lb, dict): lb["index"]=idx; lb["price"]=price
    def label_set_color(lb, c):
        if isinstance(lb, dict): lb["color"]=c
    def label_set_textcolor(lb, c):
        if isinstance(lb, dict): lb["textcolor"]=c
    def table_new(pos="top_right", cols=2, rows=2, bgcolor=None, border_width=1, border_color="#787b86", frame_width=1, frame_color="#787b86", **kw):
        tb={"id": len(table_objs), "pos": pos, "cols": cols, "rows": rows, "bgcolor": bgcolor, "cells": {}}
        table_objs.append(tb); return tb
    def table_cell(tb, col, row, text="", text_color="#ffffff", bgcolor=None, text_size="small", **kw):
        if isinstance(tb, dict): tb["cells"][f"{col},{row}"]={"text": str(text), "text_color": text_color, "bgcolor": bgcolor, "text_size": text_size}  # V1: only table_objs, no per-cell tables entry
    # --- V1: array helpers (Array helpers -> Python list) ---
    def arr_new(): return []
    def arr_push(a, v): a.append(v); return a
    def arr_shift(a): return a.pop(0) if a else None
    def arr_size(a): return len(a)
    def arr_get(a, i): return a[i] if 0 <= i < len(a) else None
    def arr_avg(a): return sum(a)/len(a) if a else None
    def arr_join(a, sep=" "): return sep.join(str(x) for x in a)
    def arr_new_float(): return []
    def arr_new_int(): return []
    def arr_new_string(): return []
    # --- V1: str / color / syminfo / timeframe / barstate ---
    def str_format(tmpl, *args): return _str_format(tmpl, *args)
    def str_tostring(v, fmt=None): return _str_tostring(v, fmt)
    def str_contains(s, sub): return sub in str(s) if s is not None else False
    def str_startswith(s, pre): return str(s).startswith(pre) if s is not None else False
    def str_upper(s): return str(s).upper()
    def str_trim(s): return str(s).strip()
    def str_split(s, sep): return str(s).split(sep)
    def str_substring(s, a, b): return str(s)[a:b]
    def str_tonumber(s):
        try: return float(s)
        except: return None
    def str_length(s): return len(str(s)) if s is not None else 0
    def color_new(c, transp=0): return _color_new(c, transp)
    def color_rgb(r,g,b): return _color_rgb(r,g,b)
    # Named colors -> hex
    NAMED={"green":"#089981","red":"#f23645","blue":"#2962ff","orange":"#ff9800","purple":"#7e57c2","gray":"#787b86","black":"#000000","white":"#ffffff","lime":"#00ff00","teal":"#008080","navy":"#000080","yellow":"#f5c518","fuchsia":"#ff00ff"}
    def in_session(session_str): return _in_session(time, session_str)
    def time_in_session(session_str):
        sess=_in_session(time, session_str); return [time[i] if sess[i] else None for i in range(len(time))]
    # --- v3: HTF ---
    def security_multi(tf, fields):
        # Explicit lengths, no string guessing. fields can be:
        #  - str: 'close' / 'ema' (default length 20 / 14, warning in v2)
        #  - tuple: ('ema', 50) / ('rsi', 14)
        #  - dict: {'ema': 50, 'rsi': 14, 'close': None}
        # v1 strings keep working with warning. v2 recommended: tuples.
        def _norm_fields(fields):
            items=[]
            if isinstance(fields, dict):
                for k,v in fields.items(): items.append((str(k), v))
            elif isinstance(fields, (list, tuple)):
                for it in fields:
                    if isinstance(it, (list, tuple)) and len(it)>=1:
                        items.append((str(it[0]), it[1] if len(it)>1 else None))
                    elif isinstance(it, dict):
                        for k,v in it.items(): items.append((str(k), v))
                    else:
                        items.append((str(it), None))
            else:
                items.append((str(fields), None))
            return items
        _items = _norm_fields(fields)
        _closes_htf = None
        def _htf_closes(c):
            return [x.get("close",0) for x in c]
        if extra_candles and tf in extra_candles:
            c=extra_candles[tf]; _closes_htf=_htf_closes(c); out={}
            for fname, flen in _items:
                low_n=fname.lower()
                if fname in ("close","open","high","low","volume","time"): out[fname]=[x.get(fname,0) for x in c]
                elif low_n.startswith("ema"):
                    ln=int(flen) if flen is not None else 20
                    if flen is None: raise SeeLangError("security_multi: 'ema' needs length - pass ('ema', 50)")
                    out[fname]=_lib['ema'](_closes_htf, ln)
                elif low_n.startswith("rsi"):
                    ln=int(flen) if flen is not None else 14
                    if flen is None: raise SeeLangError("security_multi: 'rsi' needs length - pass ('rsi', 14)")
                    out[fname]=_lib['rsi'](_closes_htf, ln)
                else: out[fname]=[x.get("close",0) for x in c]
            return out
        # V1: no fallback. HTF must be supplied.
        raise SeeLangError(f"HTF '{tf}' data not available - backend did not supply extra_candles for {tf}")
    def security_lower_tf(tf, field="close"):
        # SeeLang: returns array<float> per bar (all LTF closes inside this HTF bar). SeeLang approx: for each chart bar, return last N LTF closes.
        # If backend supplied LTF candles, use them; else return [close[i]] per bar.
        if extra_candles and tf in extra_candles:
            ltf=extra_candles[tf]; return [[x.get(field,0) for x in ltf[max(0,i-3):i+1]] for i in range(len(close))]
        return [[close[i]] for i in range(len(close))]
    # --- V1: strategy config ---
    def strategy_config(capital=10000, qty_pct=100, pyramiding=1, commission_pct=0.0, slippage=0):
        strat_cfg.update({"capital":capital,"qty_pct":qty_pct,"pyramiding":pyramiding,"commission_pct":commission_pct,"slippage":slippage}); return strat_cfg
    def position_avg_price():
        # avg entry of open trades in backtest - approx from trades list
        opens=[x for x in trades if x.get("type")=="entry"]
        if not opens: return None
        return sum(x["entry"] for x in opens)/len(opens)

    # Clean SeeLang: keep indentation - VOB uses for/if blocks, stripping it breaks Python
    # Line map: cleaned line k -> original 1-based SeeLang line. Fixed offset is wrong, comments/blank/script lines are dropped.
    # V1: plain SeeLang only. No var, no :=.
    # V1 cleaning: no let/const/var, no :=, no legacy syntax. Plain SeeLang only.
    cleaned=[]; line_map=[]
    for _idx, raw in enumerate(code.splitlines(), start=1):
        s=raw.strip()
        if not s or s.startswith("#"): continue
        if s.startswith("script "): continue  # script "Name" on chart / strategy - header skipped
        indent = raw[:len(raw)-len(raw.lstrip())]
        body = s
        # V1: := is not allowed. If user writes it, validator will fail with syntax error.
        cleaned.append(indent + body); line_map.append(_idx)
    src="\n".join(cleaned)
    # Validator: __ dunder only, not single _. Runs on cleaned src, before exec.
    _seelang_validate_ast(src, line_map)
    # v5: env has NO indicators - they come from seelang_lib/*.see via _load_seelang_library.
    # Engine primitives only: data, drawing, inputs, strategy, security, session, str/color/array.
    env={"close":close,"open":open_,"high":high,"low":low,"volume":volume,"time":time,"candles":candles,
         "_is_live":_is_live,
         "nz":_nz,"change":lambda src,length=1: _change(src,length),
         "line":line,"mark":mark,"zone":zone,"math":math,
         "hline":hline,"bgcolor":bgcolor,"barcolor":barcolor,"alert":alert,
         "table_new":table_new,"table_cell":table_cell,"label_new":label_new,"label_set_text":label_set_text,"label_set_xy":label_set_xy,"label_delete":label_delete,"label_set_color":label_set_color,"label_set_textcolor":label_set_textcolor,
         "line_new":line_new,"line_set_xy1":line_set_xy1,"line_set_xy2":line_set_xy2,"line_delete":line_delete,"line_set_color":line_set_color,
         "box_new":box_new,"box_delete":box_delete,"box_get_top":box_get_top,"box_get_bottom":box_get_bottom,"box_set_bgcolor":box_set_bgcolor,"box_set_border_color":box_set_border_color,"box_set_right":box_set_right,
         "arr_new":arr_new,"arr_push":arr_push,"arr_shift":arr_shift,"arr_size":arr_size,"arr_get":arr_get,"arr_avg":arr_avg,"arr_join":arr_join,"arr_new_float":arr_new_float,"arr_new_int":arr_new_int,"arr_new_string":arr_new_string,
         "str_format":str_format,"str_tostring":str_tostring,"str_contains":str_contains,"str_startswith":str_startswith,"str_upper":str_upper,"str_trim":str_trim,"str_split":str_split,"str_substring":str_substring,"str_tonumber":str_tonumber,"str_length":str_length,
         "color_new":color_new,"color_rgb":color_rgb,"NAMED":NAMED,
         "in_session":in_session,"time_in_session":time_in_session,
         "security_multi":security_multi,"security_lower_tf":security_lower_tf,"strategy_config":strategy_config,"position_avg_price":position_avg_price,
         "change":lambda src,length=1: _change(src,length),"prev":lambda src,n=1: _prev(src,n),"valuewhen":lambda cond,src,occ=0: _valuewhen(cond,src,occ),"barssince":lambda cond: _barssince(cond),
         "input_session":input_session,"input_symbol":input_symbol,
         "bar_index":list(range(len(close))),"barstate_islast":[i==len(close)-1 for i in range(len(close))],"barstate_isfirst":[i==0 for i in range(len(close))],"barstate_isconfirmed":([i < len(close)-1 for i in range(len(close))] if _is_live else [True]*len(close)),"na":None,"syminfo_mintick":0.01,"syminfo_ticker":"XAUUSD","syminfo_period":"M15","timeframe_in_seconds":lambda tf: {"1":60,"5":300,"15":900,"30":1800,"60":3600,"240":14400,"D":86400,"W":604800,"M":2592000}.get(str(tf),900),
         "input_bool":input_bool,"input_int":input_int,"input_float":input_float,"input_string":input_string,"input_color":input_color,"input_timeframe":input_timeframe,
         "entry":entry,"exit":exit,"close_position":close_position,"position_size":position_size,"backtest":backtest,
         "security":security}
    # FIX v3: single namespace - listcomps and def functions need to see close/crossUp/etc as globals.
    # Old code used exec(src, {builtins}, env) -> comprehensions/def looked in globals (builtins only) and failed with NameError.
    _globals = {"__builtins__": {"len":len,"min":min,"max":max,"sum":sum,"abs":abs,"int":int,"float":float,"range":range,"str":str,"round":round,"enumerate":enumerate,"zip":zip,"bool":bool,"list":list,"dict":dict,"sorted":sorted,"reversed":reversed,"True":True,"False":False,"None":None}}
    _globals.update(env)
    # v5: Load ALL indicators from seelang_lib/*.see into _globals BEFORE user code runs.
    # No indicator lives in this file. If library is missing, raise - do not fall back.
    _load_seelang_library(_globals)
    # Fill _lib for security_multi (uses ema/rsi at call time)
    for _k in ["ema","sma","wma","rsi","atr","macd","bb","supertrend","vwma","vwap","cci","mfi","willr","adx","mom","pivotHigh","pivotLow","stoch","crossUp","crossDown","highest","lowest"]:
        if _k in _globals:
            _lib[_k] = _globals[_k]
    try:
        exec(src, _globals)
    except SeeLangError:
        raise
    except Exception as e:
        # Map Python traceback line -> SeeLang line via line_map
        try:
            tb = traceback.extract_tb(e.__traceback__)
            py_line = tb[-1].lineno if tb else 1
            see_line = line_map[py_line-1] if 0 <= py_line-1 < len(line_map) else py_line
        except Exception:
            see_line = 1
        raise SeeLangError(f"SeeLang line {see_line}: {type(e).__name__}: {e}")
    # Backtest summary for strategy scripts
    strat=None
    if trades:
        wins=sum(1 for x in trades if x.get("type")=="exit" and x.get("pnl",0)>0); losses=sum(1 for x in trades if x.get("type")=="exit" and x.get("pnl",0)<=0); tot=sum(x.get("pnl",0) for x in trades if x.get("type")=="exit")
        strat={"trades": trades, "wins": wins, "losses": losses, "total_pnl": tot, "win_rate": wins/(wins+losses) if (wins+losses) else 0}
    return {"plots": lines_out, "shapes": marks, "zones": zones, "tables": tables, "hlines": hlines, "bg": bg, "barcolors": barcolors, "labels": labels, "alerts": alerts, "inputs": inputs_meta, "strategy": strat, "trades": trades, "label_objs": label_objs, "line_objs": line_objs, "box_objs": box_objs, "table_objs": table_objs, "strat_cfg": strat_cfg, "seelang_version": 1, "warnings": _warnings}
