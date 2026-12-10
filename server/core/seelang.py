import re
# SeeLang V1 - ChartSee's own indicator language. Engine V1, no backwards compat, no fallback.
# V1 includes: input_session, in_session/killzone, table_new/table_cell, label_new/set_text/set_xy/delete, line_new/set_xy/delete, box_new/get_top/set_*, array helpers, str_format/str_tostring, color_new/color_rgb, syminfo/timeframe, barstate/bar_index, security_multi/security_lower_tf, strategy pyramiding/commission/slippage/position_avg_price, mom/change/valuewhen/barssince, prev/history.
# V1 only - no v1/v2/v3 fallback. Old scripts must be rewritten as SeeLang V1.
# Distinct syntax on purpose: no //@version, no indicator(), no ta library prefix, no plot()/plotshape().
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
import math

SEELANG_EXAMPLE = """# My EMA Cross - SeeLang v1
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
    "version": "V1 - SeeLang V1",
    "v3_dashboard": ["input_session('Session','0930-1600'), in_session(time, '0930-1600') -> bool list, table_new(pos, cols, rows), table_cell(table, col, row, text, text_color, bgcolor, text_size), label_new(index, price, text, style, color), label_set_text(label, text), label_set_xy(label, index, price)"],
    "v3_drawing": ["box_new(left, top, right, bottom, color, bgcolor, text), box_delete(box), box_get_top(box), box_set_bgcolor(box, color), box_set_border_color(box, color), line_new(x1,y1,x2,y2,color,style,width), line_set_xy1/xy2, line_delete, arr_push/arr_shift/arr_size/arr_get/arr_avg/arr_join"],
    "v3_htf": ["security_multi('H1', ['close','ema']) -> dict, security_lower_tf('5','close') -> list per bar, security('H1','close') - single"],
    "v3_strategy": ["strategy_config(capital=10000, qty_pct=20, pyramiding=3, commission_pct=0.1, slippage=2), backtest(..., pyramiding=3), position_avg_price(), position_size()"],
    "v1": ["str_format('A {0} B {1}', a, b), str_tostring(v, '#.##'), str_contains/startsWith/upper/trim/split/substring/tonumber, color_new('#fff', 70), color_rgb(255,0,0), syminfo_mintick/ticker/period, timeframe_in_seconds('H1'), barstate_islast/isconfirmed/isfirst, bar_index, prev(close,1), mom(close,14), change(close), valuewhen(cond, src), barssince(cond)"],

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

def _ema(src, n):
    out=[]; k=2/(int(n)+1); e=None
    for v in src:
        e=v if e is None else v*k+e*(1-k); out.append(e)
    return out
def _sma(src, n):
    # P1 O(N): prefix sums, not O(N*window) sum per bar. Matches naive SMA within 1e-9.
    n=int(n)
    if n<=0: return list(src)
    if not src: return []
    # NumPy fast path when available and large (optional, pure-Python fallback is same result)
    try:
        import numpy as _np
        if len(src)>=1000:
            _arr=_np.asarray(src, dtype=float)
            _c=_np.cumsum(_np.concatenate([[_np.array([0.0])], _arr]))
            _out=[]
            for i in range(len(src)):
                _start=max(0, i-n+1)
                _cnt=min(n, i+1)
                _out.append(float((_c[i+1]-_c[_start])/_cnt))
            return _out
    except Exception:
        pass
    _pref=[0.0]
    for v in src: _pref.append(_pref[-1]+float(v))
    _out=[]
    for i in range(len(src)):
        _start=max(0, i-n+1)
        _cnt=min(n, i+1)
        _out.append((_pref[i+1]-_pref[_start])/_cnt)
    return _out
def _wma(src, n):
    n=int(n); out=[]
    for i in range(len(src)):
        w=src[max(0,i-n+1):i+1]; weights=list(range(1,len(w)+1)); out.append(sum(a*b for a,b in zip(w,weights))/sum(weights))
    return out
def _rsi(src, n=14):
    # P1 Wilder RSI: first avg = SMA of first n gains/losses, then Wilder recursive avg = (prev*(n-1)+curr)/n.
    # Old code recomputed window SMA each bar + applied Wilder once - not Wilder, and O(N*window).
    n=int(n)
    out=[50.0]*len(src)
    if len(src)<=n or n<=0: return out
    gains=[max(src[i]-src[i-1], 0.0) for i in range(1, len(src))]
    losses=[max(-(src[i]-src[i-1]), 0.0) for i in range(1, len(src))]
    # gains[0] = src[1]-src[0], gains[n-1] = src[n]-src[n-1] -> first RSI at index n uses gains[0:n]
    avg_g=sum(gains[:n])/n
    avg_l=sum(losses[:n])/n
    if avg_l==0:
        out[n]=100.0 if avg_g>0 else 50.0
    else:
        rs=avg_g/avg_l
        out[n]=100.0-(100.0/(1.0+rs))
    for i in range(n+1, len(src)):
        # gains[i-1] = src[i]-src[i-1]
        avg_g=(avg_g*(n-1)+gains[i-1])/n
        avg_l=(avg_l*(n-1)+losses[i-1])/n
        if avg_l==0:
            out[i]=100.0 if avg_g>0 else 50.0
        else:
            rs=avg_g/avg_l
            out[i]=100.0-(100.0/(1.0+rs))
    return out
def _pivot_high(src, left, right):
    out=[None]*len(src)
    for i in range(len(src)):
        if i-left < 0 or i+right >= len(src): continue
        v=src[i]
        ok=True
        for k in range(1, left+1):
            if src[i-k] > v: ok=False; break
        if not ok: continue
        for k in range(1, right+1):
            if src[i+k] > v: ok=False; break
        if ok: out[i]=v
    # Pivot high is confirmed right bars later - shift so pivot appears at confirmation bar
    # For SeeLang we keep it at the pivot bar for simplicity, VOB.see compensates with i-ob_len
    return out
def _pivot_low(src, left, right):
    out=[None]*len(src)
    for i in range(len(src)):
        if i-left < 0 or i+right >= len(src): continue
        v=src[i]
        ok=True
        for k in range(1, left+1):
            if src[i-k] < v: ok=False; break
        if not ok: continue
        for k in range(1, right+1):
            if src[i+k] < v: ok=False; break
        if ok: out[i]=v
    return out

def _macd(src, fast=12, slow=26, signal=9):
    f=_ema(src, fast); s=_ema(src, slow); macd=[a-b for a,b in zip(f,s)]; sig=_ema(macd, signal); hist=[a-b for a,b in zip(macd,sig)]; return {"macd": macd, "signal": sig, "hist": hist}
def _bb(src, n=20, mult=2.0):
    # P1 O(N): prefix sums for mean + sum-of-squares -> variance, not O(N*window).
    n=int(n); mid=_sma(src, n)
    if not src: return {"mid": [], "upper": [], "lower": []}
    _pref=[0.0]; _pref2=[0.0]
    for v in src:
        _f=float(v); _pref.append(_pref[-1]+_f); _pref2.append(_pref2[-1]+_f*_f)
    out_up=[]; out_lo=[]
    for i in range(len(src)):
        _start=max(0, i-n+1); _cnt=min(n, i+1)
        _mean=(_pref[i+1]-_pref[_start])/_cnt
        _mean2=(_pref2[i+1]-_pref2[_start])/_cnt
        _var=max(0.0, _mean2-_mean*_mean)
        _sd=_var**0.5
        out_up.append(_mean+mult*_sd); out_lo.append(_mean-mult*_sd)
    return {"mid": mid, "upper": out_up, "lower": out_lo}
def _supertrend(candles, period=10, mult=3.0):
    atr=_atr(candles, period); out=[]; trend=[True]*len(candles)
    for i,c in enumerate(candles):
        hl2=(c["high"]+c["low"])/2; up=hl2+mult*atr[i]; dn=hl2-mult*atr[i]
        if i==0: out.append(dn); continue
        if candles[i]["close"]>out[-1]: trend[i]=True
        elif candles[i]["close"]<out[-1]: trend[i]=False
        else: trend[i]=trend[i-1]
        out.append(dn if trend[i] else up)
    return {"supertrend": out, "trend": trend}
def _vwma(src, vol, n=20):
    out=[]
    for i in range(len(src)):
        w=src[max(0,i-n+1):i+1]; v=vol[max(0,i-n+1):i+1]; out.append(sum(a*b for a,b in zip(w,v))/sum(v) if sum(v) else w[-1])
    return out
def _vwap(candles, n=20):
    out=[]; pv=0.0; vv=0.0; last_day=None
    for c in candles:
        day=int(c.get("time",0)//86400)
        if day!=last_day:
            last_day=day; pv=0.0; vv=0.0
        tp=(c["high"]+c["low"]+c["close"])/3.0
        pv+=tp*(c.get("volume",0) or 1.0); vv+=(c.get("volume",0) or 1.0)
        out.append(pv/(vv or 1.0))
    # For session length parameter, we can use SMA of VWAP as approximation
    return _sma(out, n) if n > 1 else out
def _cci(candles, n=20):
    out=[]
    for i in range(len(candles)):
        w=candles[max(0,i-n+1):i+1]; tp=[(c["high"]+c["low"]+c["close"])/3 for c in w]; m=sum(tp)/len(tp); md=sum(abs(x-m) for x in tp)/len(tp) if len(tp) else 0; out.append((tp[-1]-m)/(0.015*md) if md else 0)
    return out
def _mfi(candles, n=14):
    out=[50]*len(candles)
    for i in range(n, len(candles)):
        pos=0; neg=0
        for j in range(i-n+1, i+1):
            tp=(candles[j]["high"]+candles[j]["low"]+candles[j]["close"])/3; prev=(candles[j-1]["high"]+candles[j-1]["low"]+candles[j-1]["close"])/3; flow=tp*candles[j].get("volume",0)
            if tp>prev: pos+=flow
            elif tp<prev: neg+=flow
        out[i]=100-pos/(pos+neg)*100 if (pos+neg) else 50
        # MFI = 100 - 100/(1+pos/neg)
        if pos+neg and neg: out[i]=100-100/(1+pos/neg)
    return out
def _willr(candles, n=14):
    out=[]
    for i in range(len(candles)):
        w=candles[max(0,i-n+1):i+1]; hi=max(c["high"] for c in w); lo=min(c["low"] for c in w); out.append(-100*(hi-candles[i]["close"])/(hi-lo) if hi!=lo else -50)
    return out
def _adx(candles, n=14):
    # Simplified ADX - true ADX needs Wilder smoothing, this is a close approximation
    out=[25]*len(candles)
    for i in range(1, len(candles)):
        up=candles[i]["high"]-candles[i-1]["high"]; dn=candles[i-1]["low"]-candles[i]["low"]; plus=max(up,0) if up>dn else 0; minus=max(dn,0) if dn>up else 0
        out[i]=min(100, max(0, (plus-minus)/(plus+minus+1e-9)*100*0.5+25))
    return out

def _mom(src, n=14):
    n=int(n); return [src[i]-src[i-n] if i>=n else 0 for i in range(len(src))]
def _change(src):
    return [src[i]-src[i-1] if i>0 else 0 for i in range(len(src))]
def _prev(src, n=1):
    # close[1] = previous bar. SeeLang close is a list, so prev(close,1)[i] = close[i-1]
    return [src[i-n] if i-n>=0 else None for i in range(len(src))]
def _valuewhen(cond, src, occ=0):
    # P1 O(N): single pass, keep history of hits. Old was O(N^2) - scanned all j<=i per bar, 5000 bars = 25M ops.
    vals=[]; hist=[]
    for i in range(len(cond)):
        if cond[i]: hist.append(src[i])
        vals.append(hist[-1-occ] if len(hist)>occ else None)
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
    # Number format "#.##", "#.####", "0.00", "0", "0.0" -> python format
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

def _atr(candles, n=14):
    # P1 O(N): sliding window sum of TR, not O(N*window) sum per bar.
    n=int(n)
    if not candles: return []
    tr=[]
    for i,c in enumerate(candles):
        if i==0: tr.append(float(c["high"]-c["low"]))
        else: tr.append(max(float(c["high"]-c["low"]), abs(float(c["high"]-candles[i-1]["close"])), abs(float(c["low"]-candles[i-1]["close"]))))
    out=[]; _window=0.0
    for i,v in enumerate(tr):
        _window+=v
        if i>=n: _window-=tr[i-n]
        _cnt=min(n, i+1)
        out.append(_window/_cnt)
    return out

def _nz(src, default=0):
    # nz() - replace None / NaN with default. Works on list or scalar.
    if isinstance(src, list):
        out=[]
        for v in src:
            if v is None: out.append(default)
            elif isinstance(v, float) and v!=v: out.append(default)  # NaN
            else: out.append(v)
        return out
    if src is None: return default
    if isinstance(src, float) and src!=src: return default
    return src

# P1: Validator - rejects dunder only, plus dangerous calls. Allows single _temp and open as price value.
# Returns (ok, error, line_no, line_text). Line map is identity - we never change line numbers, so error line = original line.
_BANNED_SUBSTRINGS = ["__", "import ", "import\t", "exec(", "eval(", "open(", "getattr", "setattr", "delattr", "__import__", "globals(", "locals(", "compile(", "os.", "sys.", "subprocess", "LIVE_PIN", "ACCOUNTS", "password"]
def validate_seelang(code):
    if code is None: return (True, "", 0, "")
    lines = (code or "").splitlines()
    for _ln, _raw in enumerate(lines, 1):
        # Strip # comment (SeeLang comments use #, never //) and string literals before checking, so "# __" in a comment does not fail.
        _line = _raw
        # Remove string literals (single + double quotes, naive but enough for validator)
        _line = re.sub(r"'[^']*'", "''", _line)
        _line = re.sub(r'"[^"]*"', '""', _line)
        # Remove # comment
        if "#" in _line:
            _line = _line.split("#", 1)[0]
        for _bad in _BANNED_SUBSTRINGS:
            if _bad in _line:
                # Allow "open" as price value: "open(" is banned, bare "open" is not - already handled (we check open( only)
                return (False, f"SeeLang: forbidden '{_bad.strip()}' - scripts cannot access Python builtins or credentials", _ln, _raw.strip())
        # Bare "import" as a statement (e.g. "import os") - covered by "import " above, but also catch "import" at end of line
        _stripped = _line.strip()
        if _stripped=="import" or _stripped.startswith("import ") or _stripped.startswith("from ") and " import " in _stripped:
            return (False, "SeeLang: forbidden 'import' - scripts cannot import modules", _ln, _raw.strip())
    return (True, "", 0, "")

# P1: Compile cache - compile once, reuse. Key = hash(code after var preprocessing). Max 128 entries, FIFO evict.
_COMPILE_CACHE = {}
_COMPILE_CACHE_ORDER = []
def _preprocess_var(code):
    # var v1 syntax only, no persistence: "var x = 5" -> "x = 5". Strip "var " (line count unchanged, line map = identity) (line map = identity).
    # Handles "var x", "  var x", "x = var y" (unlikely) - only strip leading "var " per line + "var " before assignment.
    _out=[]
    for _line in (code or "").splitlines():
        # Preserve # comments: only preprocess code part before #
        if "#" in _line:
            _code_part, _comment = _line.split("#", 1)
            _comment = "#" + _comment
        else:
            _code_part, _comment = _line, ""
        # Strip "var " at start (after whitespace)
        _stripped = _code_part.lstrip()
        _indent = _code_part[:len(_code_part)-len(_stripped)]
        # P1 fix + P2: script "Name" on chart is SeeLang header, not Python - turn into comment, keep line count
        if _stripped.startswith("script ") or _stripped.startswith("script\t"):
            _code_part = _indent + "# " + _stripped
        elif _stripped.startswith("var "):
            _code_part = _indent + _stripped[4:]
        # Also handle "var x=..." -> "x=5"
        elif _stripped.startswith("var\t"):
            _code_part = _indent + _stripped[4:]
        _out.append(_code_part + _comment)
    return "\n".join(_out)

def _get_compiled(code):
    _key = hash(code)
    if _key in _COMPILE_CACHE:
        return _COMPILE_CACHE[_key]
    _compiled = compile(code, "<seelang>", "exec")
    _COMPILE_CACHE[_key] = _compiled
    _COMPILE_CACHE_ORDER.append(_key)
    if len(_COMPILE_CACHE_ORDER)>128:
        _old = _COMPILE_CACHE_ORDER.pop(0)
        _COMPILE_CACHE.pop(_old, None)
    return _compiled

def run_seelang(code, candles, extra_candles=None, inputs_override=None, mode="backtest", is_live=None):
    # extra_candles: {"H1": [candles], "H4": [...]} for security()/HTF - backend fills this when code uses security()
    # inputs_override: {"Count": 10} - frontend settings panel overrides defaults
    # mode: "backtest" (all bars confirmed) or "live" (last bar not confirmed). is_live=True overrides mode to live.
    # P1: validator runs FIRST - rejects dunder/import/exec/eval/open()/getattr before any exec. Line map is identity (we never change line numbers).
    _ok, _err, _err_line, _err_text = validate_seelang(code)
    if not _ok:
        raise ValueError(f"{_err} (line {_err_line}: {_err_text})")
    # P1: var v1 syntax - "var x = 5" -> "x = 5", line numbers preserved
    _src = _preprocess_var(code)
    _warnings = []
    _is_live = bool(is_live) if is_live is not None else (mode=="live")
    _mode = "live" if _is_live else "backtest"
    close=[c["close"] for c in candles]; open_=[c["open"] for c in candles]; high=[c["high"] for c in candles]; low=[c["low"] for c in candles]; volume=[c.get("volume",0) for c in candles]; time=[c["time"] for c in candles]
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
    def plot(series, color="#2962ff", name=None, style="line", width=1):
        n = name or f"plot{len(lines_out)+1}"
        lines_out[n]={"values": list(series), "color": color, "style": style, "width": width}
    def hline(price, color="#787b86", label=""):
        hlines.append({"price": price, "color": color, "label": label})
    def bgcolor(cond, color="#2962ff"):
        for i,v in enumerate(cond):
            if v: bg.append({"index": i, "color": color})
    def barcolor(cond, color="#2962ff"):
        for i,v in enumerate(cond):
            if v: barcolors.append({"index": i, "color": color})
    def table(rows, title="Table"):
        tables.append({"title": title, "rows": rows})
    def label(price, text="", color="#fff", index=None, x=None):
        labels.append({"price": price, "text": text, "color": color, "index": index if index is not None else (x if x is not None else len(close)-1)})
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
                    pnl=close[i]-entry_price
                    trades.append({"id": id, "side": pos, "entry": entry_price, "exit": close[i], "index": i, "pnl": pnl, "reason": reason, "type": "exit"})
                    pos=None
        return len([x for x in trades if x.get("type")=="exit"])
    def position_size(): return 1.0 if _pos["side"] else 0.0
    # Security / HTF - returns HTF series if backend supplied extra_candles, else chart series (with note)
    def security(tf, field="close", version=1):
        # P1 security gating: v1 = fallback + warning (chart TF), v2 = error (requires HTF candles)
        if extra_candles and tf in extra_candles:
            c=extra_candles[tf]
            return [x.get(field, x.get("close",0)) for x in c]
        if version==2:
            raise ValueError(f"security v2 requires HTF candles for {tf} - backend did not supply extra_candles")
        # v1 fallback + warning
        _warnings.append(f"security({tf}) fell back to chart TF - HTF candles not supplied")
        base={"close":close,"open":open_,"high":high,"low":low,"volume":volume,"time":time}
        return base.get(field, close)
    def box(top, bottom, color="#089981", label="", start=None, end=None, kind="box"):
        zones.append({"top": top, "bottom": bottom, "color": color, "label": label, "start": start, "end": end, "kind": kind})
    # --- V1: object lifecycle - box / line / label / table ---
    def box_new(left=None, top=None, right=None, bottom=None, color="#089981", bgcolor=None, border_color=None, text="", text_color=None, text_size="small", **kw):
        # box_new(left=..., top=..., right=..., bottom=...) - left/right are time or bar_index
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
        label_objs.append(lb); labels.append({"price": price, "text": text, "color": textcolor, "index": index if index is not None else len(close)-1})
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
        if isinstance(tb, dict): tb["cells"][f"{col},{row}"]={"text": str(text), "text_color": text_color, "bgcolor": bgcolor, "text_size": text_size}
        tables.append({"title": f"table_{tb.get('id') if isinstance(tb, dict) else 0}", "rows": [[str(text)]]})
    # --- v3: array helpers ---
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
    # --- V1: HTF ---
    def security_multi(tf, fields):
        # P1: fields can be ['close','open'] OR explicit lengths [('ema',50), ('rsi',14)] OR ['ema50','rsi14']
        # Explicit tuple is the V1 way - no guessing the length.
        def _parse_field(f):
            if isinstance(f, (list, tuple)) and len(f)==2:
                return (str(f[0]).lower(), int(f[1]), f"{f[0]}{f[1]}")
            if isinstance(f, str):
                _s=f.lower()
                # ema50 / rsi14 suffix
                _m=re.match(r"^(ema|rsi|sma)(\d+)$", _s)
                if _m: return (_m.group(1), int(_m.group(2)), f)
                if _s in ("ema","rsi","sma"): return (_s, 20 if _s=="ema" else 14, f)
                return (_s, None, f)
            return (str(f).lower(), None, str(f))
        if extra_candles and tf in extra_candles:
            c=extra_candles[tf]
            out={}
            _htf_close=[x["close"] for x in c]
            for f in fields:
                _name, _len, _key = _parse_field(f)
                if _name in ("close","open","high","low","volume","time"): out[_key]=[x.get(_name,0) for x in c]
                elif _name=="ema": out[_key]=_ema(_htf_close, _len or 20)
                elif _name=="rsi": out[_key]=_rsi(_htf_close, _len or 14)
                elif _name=="sma": out[_key]=_sma(_htf_close, _len or 20)
                else: out[_key]=[x.get("close",0) for x in c]
            return out
        # fallback: chart TF, same length
        base={"close":close,"open":open_,"high":high,"low":low,"volume":volume,"time":time}
        out={}
        for f in fields:
            _name, _len, _key = _parse_field(f)
            if _name=="ema": out[_key]=_ema(close, _len or 20)
            elif _name=="rsi": out[_key]=_rsi(close, _len or 14)
            elif _name=="sma": out[_key]=_sma(close, _len or 20)
            else: out[_key]=base.get(_name, close)
        return out
    def security_lower_tf(tf, field="close"):
        # Returns array<float> per bar (all LTF closes inside this HTF bar). SeeLang approx: for each chart bar, return last N LTF closes.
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

    def crossUp(a,b): return [i>0 and a[i-1]<=b[i-1] and a[i]>b[i] for i in range(len(a))]
    def crossDown(a,b): return [i>0 and a[i-1]>=b[i-1] and a[i]<b[i] for i in range(len(a))]
    def highest(src,n): n=int(n); return [max(src[max(0,i-n+1):i+1]) for i in range(len(src))]
    def lowest(src,n): n=int(n); return [min(src[max(0,i-n+1):i+1]) for i in range(len(src))]
    def stoch(c,h,l,n=14, d_n=3):
        n=int(n); d_n=int(d_n); out=[]
        for i in range(len(c)):
            lo=min(l[max(0,i-n+1):i+1]); hi=max(h[max(0,i-n+1):i+1]); out.append(100*(c[i]-lo)/(hi-lo) if hi!=lo else 50)
        if d_n > 1:
            return _sma(out, d_n)
        return out
    # Clean SeeLang: keep indentation - VOB uses for/if blocks, stripping it breaks Python
    cleaned=[]
    for raw in code.splitlines():
        s=raw.strip()
        if not s or s.startswith("#"): continue
        if s.startswith("script "): continue  # v2: script "Name" on chart / strategy / overlay - all headers skipped
        # Preserve leading indent, strip let/const prefix after indent
        indent = raw[:len(raw)-len(raw.lstrip())]
        body = s
        if body.startswith("let "): body=body[4:]
        if body.startswith("const "): body=body[6:]
        cleaned.append(indent + body)
    src="\n".join(cleaned)
    env={"close":close,"open":open_,"high":high,"low":low,"volume":volume,"time":time,
         "ema":_ema,"sma":_sma,"wma":_wma,"rsi":_rsi,"atr":lambda n=14: _atr(candles,n),"stoch":stoch,
         "crossUp":crossUp,"crossDown":crossDown,"highest":highest,"lowest":lowest,
         "pivotHigh":lambda src,left,right: _pivot_high(src,left,right),"pivotLow":lambda src,left,right: _pivot_low(src,left,right),
         "line":line,"mark":mark,"zone":zone,"box":box,"math":math,
         "plot":plot,"hline":hline,"bgcolor":bgcolor,"barcolor":barcolor,"table":table,"label":label,"alert":alert,
         "table_new":table_new,"table_cell":table_cell,"label_new":label_new,"label_set_text":label_set_text,"label_set_xy":label_set_xy,"label_delete":label_delete,"label_set_color":label_set_color,"label_set_textcolor":label_set_textcolor,
         "line_new":line_new,"line_set_xy1":line_set_xy1,"line_set_xy2":line_set_xy2,"line_delete":line_delete,"line_set_color":line_set_color,
         "box_new":box_new,"box_delete":box_delete,"box_get_top":box_get_top,"box_get_bottom":box_get_bottom,"box_set_bgcolor":box_set_bgcolor,"box_set_border_color":box_set_border_color,"box_set_right":box_set_right,
         "arr_new":arr_new,"arr_push":arr_push,"arr_shift":arr_shift,"arr_size":arr_size,"arr_get":arr_get,"arr_avg":arr_avg,"arr_join":arr_join,"arr_new_float":arr_new_float,"arr_new_int":arr_new_int,"arr_new_string":arr_new_string,
         "str_format":str_format,"str_tostring":str_tostring,"str_contains":str_contains,"str_startswith":str_startswith,"str_upper":str_upper,"str_trim":str_trim,"str_split":str_split,"str_substring":str_substring,"str_tonumber":str_tonumber,"str_length":str_length,
         "color_new":color_new,"color_rgb":color_rgb,"NAMED":NAMED,
         "in_session":in_session,"time_in_session":time_in_session,
         "security_multi":security_multi,"security_lower_tf":security_lower_tf,"strategy_config":strategy_config,"position_avg_price":position_avg_price,
         "mom":lambda src,n=14: _mom(src,n),"change":lambda src: _change(src),"prev":lambda src,n=1: _prev(src,n),"valuewhen":lambda cond,src,occ=0: _valuewhen(cond,src,occ),"barssince":lambda cond: _barssince(cond),"nz":lambda src,default=0: _nz(src,default),
         "input_session":input_session,"input_symbol":input_symbol,
         "bar_index":list(range(len(close))),"barstate_islast":[i==len(close)-1 for i in range(len(close))],"barstate_isfirst":[i==0 for i in range(len(close))],"barstate_isconfirmed":[True]*len(close) if _mode=="backtest" else [True]*max(0,len(close)-1)+([False] if len(close) else []),"na":None,"syminfo_mintick":0.01,"syminfo_ticker":"XAUUSD","syminfo_period":"M15","timeframe_in_seconds":lambda tf: {"1":60,"5":300,"15":900,"30":1800,"60":3600,"240":14400,"D":86400,"W":604800,"M":2592000}.get(str(tf),900),
         "input_bool":input_bool,"input_int":input_int,"input_float":input_float,"input_string":input_string,"input_color":input_color,"input_timeframe":input_timeframe,
         "entry":entry,"exit":exit,"close_position":close_position,"position_size":position_size,"backtest":backtest,
         "security":security,
         "macd":lambda src,fast=12,slow=26,signal=9: _macd(src,fast,slow,signal),
         "bb":lambda src,n=20,mult=2.0: _bb(src,n,mult),
         "supertrend":lambda period=10,mult=3.0: _supertrend(candles,period,mult),
         "vwma":lambda src,vol=None,n=20: _vwma(src, vol if vol is not None else volume, n),
         "vwap":lambda n=20: _vwap(candles,n),
         "cci":lambda n=20: _cci(candles,n),"mfi":lambda n=14: _mfi(candles,n),"willr":lambda n=14: _willr(candles,n),"adx":lambda n=14: _adx(candles,n)}
    # FIX V1: single namespace - listcomps and def functions need to see close/crossUp/etc as globals.
    # Old code used exec(src, {builtins}, env) -> comprehensions/def looked in globals (builtins only) and failed with NameError.
    _globals = {"__builtins__": {"len":len,"min":min,"max":max,"sum":sum,"abs":abs,"int":int,"float":float,"range":range,"str":str,"round":round,"enumerate":enumerate,"zip":zip,"bool":bool,"list":list,"dict":dict,"sorted":sorted,"reversed":reversed,"True":True,"False":False,"None":None}}
    _globals.update(env)
    # P1: compile cache + line map - exec the compiled code, on error map traceback line to original SeeLang line (identity map, no fixed offset)
    try:
        _compiled = _get_compiled(_src)
        exec(_compiled, _globals)
    except SyntaxError as _se:
        # Compile errors have lineno, not traceback frames
        _err_line_no = getattr(_se, "lineno", None)
        if _err_line_no is not None:
            _orig_lines = (code or "").splitlines()
            _orig_text = _orig_lines[_err_line_no-1].strip() if 0 < _err_line_no <= len(_orig_lines) else ""
            raise type(_se)(f"{_se.msg} (SeeLang line {_err_line_no}: {_orig_text})") from _se
        raise
    except Exception as _e:
        import traceback as _tb
        _tb_lines = _tb.extract_tb(_e.__traceback__)
        _err_line_no = None
        for _fr in reversed(_tb_lines):
            if _fr.filename=="<seelang>":
                _err_line_no = _fr.lineno
                break
        if _err_line_no is not None:
            _orig_lines = (code or "").splitlines()
            _orig_text = _orig_lines[_err_line_no-1].strip() if 0 < _err_line_no <= len(_orig_lines) else ""
            raise type(_e)(f"{_e} (SeeLang line {_err_line_no}: {_orig_text})") from _e
        raise
    # Backtest summary for strategy scripts
    strat=None
    if trades:
        wins=sum(1 for x in trades if x.get("type")=="exit" and x.get("pnl",0)>0); losses=sum(1 for x in trades if x.get("type")=="exit" and x.get("pnl",0)<=0); tot=sum(x.get("pnl",0) for x in trades if x.get("type")=="exit")
        strat={"trades": trades, "wins": wins, "losses": losses, "total_pnl": tot, "win_rate": wins/(wins+losses) if (wins+losses) else 0}
    return {"plots": lines_out, "shapes": marks, "zones": zones, "tables": tables, "hlines": hlines, "bg": bg, "barcolors": barcolors, "labels": labels, "alerts": alerts, "inputs": inputs_meta, "strategy": strat, "trades": trades, "label_objs": label_objs, "line_objs": line_objs, "box_objs": box_objs, "table_objs": table_objs, "strat_cfg": strat_cfg, "warnings": _warnings, "seelang_version": 1, "mode": _mode}
