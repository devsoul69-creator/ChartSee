# SeeLang V1 - Golden Tests (P1)
# Run from C:\CHARTSEE\SERVER: python Seelang-Golden-Tests.py  (file is Seelang-Golden-Tests.py with hyphens)
# All tests must pass. No network, no MT5, pure Python.
# Golden values are computed from the spec, not from the current implementation (except O(N) equivalence, which compares O(N) vs naive).

import time, random, sys, pathlib
# P1 fix: seelang.py lives in SERVER\CORE\seelang.py on this machine, not SERVER\seelang.py.
# Golden tests must try all real locations, like main.py does. When you run from SERVER,
# "from server.seelang import" fails because there is no "server" package on path - you are already inside it.
_parent = pathlib.Path(__file__).parent
for _cand in [str(_parent), str(_parent.parent), str(_parent / "core"), str(_parent.parent / "server"), str(_parent.parent / "server" / "core")]:
    if _cand not in sys.path:
        sys.path.insert(0, _cand)
try:
    from seelang import run_seelang, validate_seelang, _ema, _sma, _rsi, _bb, _atr, _valuewhen, _nz, _preprocess_var
except ImportError:
    try:
        from core.seelang import run_seelang, validate_seelang, _ema, _sma, _rsi, _bb, _atr, _valuewhen, _nz, _preprocess_var
    except ImportError:
        from server.core.seelang import run_seelang, validate_seelang, _ema, _sma, _rsi, _bb, _atr, _valuewhen, _nz, _preprocess_var

def _candles(n, close_fn):
    return [{"open": close_fn(i), "high": close_fn(i)+1, "low": close_fn(i)-1, "close": close_fn(i), "time": i*900000, "volume": 100} for i in range(n)]

def _assert(name, cond, detail=""):
    if not cond:
        print(f"FAIL {name} {detail}")
        raise SystemExit(1)
    print(f"PASS {name}")

def test_ema_step():
    # EMA step: 0*10 then 10*20, EMA(3) should converge to ~10, first value = first close (0)
    src = [0]*10 + [10]*20
    out = _ema(src, 3)
    _assert("EMA step first", out[0]==0)
    _assert("EMA step converges", abs(out[-1]-10) < 0.01, f"got {out[-1]}")
    # EMA constant = constant
    const = [5.0]*50
    out2 = _ema(const, 10)
    _assert("EMA constant", all(abs(v-5.0)<1e-9 for v in out2))

def test_rsi_monotonic():
    up = list(range(100))
    _assert("RSI monotonic up = 100", _rsi(up, 14)[-1]==100.0, f"got {_rsi(up,14)[-1]}")
    down = list(range(100, 0, -1))
    _assert("RSI monotonic down = 0", _rsi(down, 14)[-1]==0.0, f"got {_rsi(down,14)[-1]}")
    flat = [100.0]*100
    _assert("RSI flat = 50", _rsi(flat, 14)[-1]==50.0, f"got {_rsi(flat,14)[-1]}")
    # Wilder: first RSI uses SMA of first 14 gains, then recursive. Check a known sequence: 44,44.34,44.09,... (Wilder's original example, first 14 gains)
    # Simpler: RSI of alternating up/down should stay near 50
    alt = [100 if i%2==0 else 101 for i in range(100)]
    r = _rsi(alt, 14)[-1]
    _assert("RSI alternating near 50", 40 < r < 60, f"got {r}")

def test_sma_on():
    random.seed(0)
    src = [random.random()*100 for _ in range(5000)]
    fast = _sma(src, 20)
    naive = [sum(src[max(0,i-19):i+1])/min(20,i+1) for i in range(len(src))]
    diff = max(abs(a-b) for a,b in zip(fast, naive))
    _assert("SMA O(N) matches naive", diff < 1e-9, f"diff {diff}")

def test_bb_on():
    random.seed(1)
    src = [random.random()*100 for _ in range(2000)]
    out = _bb(src, 20, 2.0)
    # Naive check on a few bars
    for i in [0, 50, 500, 1999]:
        w = src[max(0,i-19):i+1]
        m = sum(w)/len(w)
        var = sum((x-m)**2 for x in w)/len(w)
        sd = var**0.5
        _assert(f"BB bar {i} upper", abs(out["upper"][i]-(m+2.0*sd)) < 1e-9, f"got {out['upper'][i]} vs {m+2.0*sd}")
        _assert(f"BB bar {i} lower", abs(out["lower"][i]-(m-2.0*sd)) < 1e-9)

def test_atr_on():
    candles = _candles(500, lambda i: 100 + (i%10))
    fast = _atr(candles, 14)
    # Naive
    tr=[]
    for i,c in enumerate(candles):
        if i==0: tr.append(c["high"]-c["low"])
        else: tr.append(max(c["high"]-c["low"], abs(c["high"]-candles[i-1]["close"]), abs(c["low"]-candles[i-1]["close"])))
    naive = [sum(tr[max(0,i-13):i+1])/min(14,i+1) for i in range(len(tr))]
    diff = max(abs(a-b) for a,b in zip(fast, naive))
    _assert("ATR O(N) matches naive", diff < 1e-9, f"diff {diff}")

def test_valuewhen_sparse():
    random.seed(2)
    src = [random.random()*100 for _ in range(5000)]
    cond = [False]*5000
    for i in [100, 1000, 2000, 3000, 4000]:
        cond[i]=True
    start = time.time()
    out = _valuewhen(cond, src, 0)
    elapsed_ms = (time.time()-start)*1000
    _assert("valuewhen sparse correct", out[-1]==src[4000], f"got {out[-1]} vs {src[4000]}")
    _assert("valuewhen sparse <20ms", elapsed_ms < 20, f"took {elapsed_ms:.2f}ms")
    print(f"  valuewhen sparse took {elapsed_ms:.2f}ms")
    # valuewhen occ=1 should give previous hit
    out1 = _valuewhen(cond, src, 1)
    _assert("valuewhen occ=1", out1[-1]==src[3000])

def test_validator():
    _assert("Validator rejects __", validate_seelang("x = a.__class__")[0]==False)
    _assert("Validator rejects import", validate_seelang("import os")[0]==False)
    _assert("Validator rejects exec", validate_seelang("exec('x')")[0]==False)
    _assert("Validator rejects eval", validate_seelang("eval('x')")[0]==False)
    _assert("Validator rejects open(", validate_seelang("x = open('f')")[0]==False)
    _assert("Validator rejects getattr", validate_seelang("x = getattr(a,'b')")[0]==False)
    _assert("Validator allows _temp", validate_seelang("_temp = 5\nx = _temp + 1")[0]==True)
    _assert("Validator allows open as price", validate_seelang("x = open[0]")[0]==True)
    _assert("Validator allows comment with __", validate_seelang("# __ is in comment\nx = 1")[0]==True)
    _ok, _err, _ln, _txt = validate_seelang("x = 1\ny = a.__class__")
    _assert("Validator line map", _ln==2 and "y =" in _txt, f"got line {_ln} txt {_txt}")

def test_nz_var_barstate_security():
    _assert("nz list", _nz([None, 1, None], 0)==[0,1,0])
    _assert("nz NaN", _nz([float('nan'), 2], 99)[0]==99)
    _assert("var preprocess", _preprocess_var("var x = 5\nline([x])")=="x = 5\nline([x])")
    candles = _candles(10, lambda i: 100+i)
    out_live = run_seelang("line(barstate_isconfirmed)", candles, mode="live")
    vals_live = list(out_live["plots"].values())[0]["values"]
    _assert("barstate live last False", vals_live[-1]==False and all(vals_live[:-1]))
    out_back = run_seelang("line(barstate_isconfirmed)", candles, mode="backtest")
    vals_back = list(out_back["plots"].values())[0]["values"]
    _assert("barstate backtest all True", all(vals_back))
    # security v1 fallback + warning
    out_v1 = run_seelang("y = security('H1')\nline(y)", candles)
    _assert("security v1 fallback + warning", len(out_v1["warnings"])==1 and "fell back" in out_v1["warnings"][0])
    # security v2 error
    try:
        run_seelang("y = security('H1', 'close', version=2)", candles)
        _assert("security v2 error", False, "should have raised")
    except Exception as e:
        _assert("security v2 error", "v2 requires" in str(e), str(e)[:100])

def test_line_map():
    candles = _candles(10, lambda i: 100)
    try:
        run_seelang("x = 1\ny = undefined_var + 1", candles)
        _assert("line map NameError", False)
    except Exception as e:
        _assert("line map NameError line 2", "SeeLang line 2" in str(e) and "undefined_var" in str(e), str(e)[:150])

if __name__=="__main__":
    test_ema_step()
    test_rsi_monotonic()
    test_sma_on()
    test_bb_on()
    test_atr_on()
    test_valuewhen_sparse()
    test_validator()
    test_nz_var_barstate_security()
    test_line_map()
    print("\nAll P1 golden tests PASS")
