# ChartSee P3 - MT5 worker. ONE process per broker account. Never switches terminals.
#
# WHY THIS EXISTS:
#   Test login (test_login.py) always worked because it runs as a FRESH subprocess -
#   one clean mt5.initialize() for one broker, then exits.
#   The chart ran MT5 in the MAIN backend process and did mt5.shutdown() +
#   mt5.initialize(path=OTHER terminal) in the SAME process to switch brokers.
#   The MetaTrader5 Python API cannot cleanly re-attach to a different terminal in
#   the same process - the switch fails silently, the frontend shows "No candles"
#   with no reason, and fixing HFM broke XM (and vice versa) because the process
#   could only cleanly hold one terminal.
#   This worker gives EVERY broker the Test-login treatment: its own process, its
#   own terminal, initialized ONCE. XM and HFM can never break each other again.
#
# PROTOCOL: stdin/stdout, one JSON object per line.
#   Parent -> worker, FIRST line: {"account": {"id","login","password","server","path"}}
#   Worker -> parent, startup: {"id": 0, "ok": true, "result": {...}} | {"id": 0, "ok": false, "error": "..."} (then exits on failure)
#   Parent -> worker, commands: {"id": N, "cmd": "...", ...params}
#   Worker -> parent: {"id": N, "ok": true, "result": ...} | {"id": N, "ok": false, "error": "..."}
#   Parent -> worker: {"id": N, "cmd": "shutdown"} -> worker shuts down MT5 and exits.
import sys, json, time, re, random
from datetime import datetime, timezone, timedelta

SYNTHETIC = {
    "M2": ("M1", 2), "M3": ("M1", 3), "M4": ("M1", 4), "M6": ("M1", 6), "M8": ("M1", 8),
    "M10": ("M1", 10), "M12": ("M1", 12), "M45": ("M15", 3),
    "H5": ("H1", 5), "H10": ("H1", 10),
    "D2": ("D1", 2), "D3": ("D1", 3), "D5": ("D1", 5),
    "W2": ("W1", 2), "W3": ("W1", 3),
    "MN3": ("MN1", 3), "MN6": ("MN1", 6), "MN12": ("MN1", 12),
}
_TF_SEC = {"M1": 60, "M2": 120, "M3": 180, "M4": 240, "M5": 300, "M6": 360, "M8": 480, "M10": 600,
           "M12": 720, "M15": 900, "M20": 1200, "M30": 1800, "H1": 3600, "H2": 7200, "H3": 10800,
           "H4": 14400, "H6": 21600, "H8": 28800, "H12": 43200, "D1": 86400, "W1": 604800, "MN1": 2592000}

def _agg(candles, factor=2):
    out = []
    for i in range(0, max(0, len(candles) - factor + 1), factor):
        g = candles[i:i + factor]
        out.append({
            "time": int(g[0]["time"]),
            "open": float(g[0]["open"]),
            "high": float(max(x["high"] for x in g)),
            "low": float(min(x["low"] for x in g)),
            "close": float(g[-1]["close"]),
            "volume": int(sum(x.get("volume") or 0 for x in g)),
        })
    return out

class _W:
    """Holds the MT5 module + mock state for this worker. One instance per process."""
    def __init__(self, mt5, has_mt5):
        self.mt5 = mt5
        self.has = has_mt5
        self.mock_price = 3650.0

    def _pick_filling_mode(self, symbol):
        mt5 = self.mt5
        if not self.has:
            return None
        try:
            info = mt5.symbol_info(symbol)
            if info is None:
                return mt5.ORDER_FILLING_IOC
            fm = int(getattr(info, "filling_mode", 2) or 2)
            if fm & 2:
                return mt5.ORDER_FILLING_IOC
            if fm & 1:
                return mt5.ORDER_FILLING_FOK
            if fm & 4:
                return mt5.ORDER_FILLING_RETURN
            return mt5.ORDER_FILLING_IOC
        except Exception:
            return mt5.ORDER_FILLING_IOC

    def candles(self, symbol="XAUUSD", timeframe="M15", count=5000, from_time=0):
        mt5 = self.mt5
        if not self.has:
            now = datetime.now()
            if from_time > 0:
                start_time = datetime.fromtimestamp(from_time, tz=timezone.utc)
                out = []
                price = 3640.0
                for i in range(count):
                    t = start_time - timedelta(minutes=15 * (count - i))
                    o = price
                    h = o + random.uniform(0, 8)
                    l = o - random.uniform(0, 8)
                    c = l + random.uniform(0, (h - l) or 1)
                    price = c
                    out.append({"time": int(t.timestamp()), "open": round(o, 2), "high": round(h, 2),
                                "low": round(l, 2), "close": round(c, 2), "volume": random.randint(50, 400)})
                return out
            out = []
            price = 3640.0
            for i in range(count):
                t = now - timedelta(minutes=15 * (count - i))
                o = price
                h = o + random.uniform(0, 8)
                l = o - random.uniform(0, 8)
                c = l + random.uniform(0, (h - l) or 1)
                price = c
                out.append({"time": int(t.timestamp()), "open": round(o, 2), "high": round(h, 2),
                            "low": round(l, 2), "close": round(c, 2), "volume": random.randint(50, 400)})
            return out
        try:
            mt5.symbol_select(symbol, True)
        except Exception:
            pass
        tf_map = {}
        for name in ("M1", "M2", "M3", "M4", "M5", "M6", "M8", "M10", "M12", "M15", "M20", "M30",
                     "H1", "H2", "H3", "H4", "H6", "H8", "H12", "D1", "W1", "MN1"):
            const = getattr(mt5, "TIMEFRAME_" + name, None)
            if const is not None:
                tf_map[name] = const
        tf = tf_map.get((timeframe or "").upper())
        if tf is not None:
            if from_time > 0:
                _tf_sec = _TF_SEC.get((timeframe or "").upper(), 900)
                _to = datetime.utcfromtimestamp(from_time)
                _frm = datetime.utcfromtimestamp(max(0, from_time - int(count) * _tf_sec))
                try:
                    rates = mt5.copy_rates_range(symbol, tf, _frm, _to)
                except Exception:
                    rates = mt5.copy_rates_from(symbol, tf, _frm, count)
                if rates is not None and len(rates) > count:
                    rates = rates[-count:]
            else:
                rates = mt5.copy_rates_from_pos(symbol, tf, 0, count)
            if rates is None:
                return []
            return [{"time": int(r[0]), "open": float(r[1]), "high": float(r[2]), "low": float(r[3]),
                     "close": float(r[4]), "volume": int(r[7])} for r in rates]
        synthetic = SYNTHETIC.get((timeframe or "").upper())
        if synthetic:
            base_name, factor = synthetic
            base_count = min(count * factor + factor * 2, 50000)
            base_c = self.candles(symbol, base_name, base_count, from_time)
            return _agg(base_c, factor)[-count:]
        return []

    def tick(self, symbol="XAUUSD"):
        mt5 = self.mt5
        if not self.has:
            self.mock_price += random.uniform(-1.2, 1.2)
            return {"symbol": symbol, "bid": round(self.mock_price - 0.35, 2),
                    "ask": round(self.mock_price + 0.35, 2), "time": int(time.time()), "spread": 0.7}
        try:
            mt5.symbol_select(symbol, True)
        except Exception:
            pass
        t = mt5.symbol_info_tick(symbol)
        if t is None:
            return {"error": "no tick", "symbol": symbol, "hint": "symbol not in Market Watch or wrong name - check /symbols"}
        return {"symbol": symbol, "bid": t.bid, "ask": t.ask, "time": int(t.time),
                "spread": round(t.ask - t.bid, 2)}

    def account(self):
        mt5 = self.mt5
        if not self.has:
            return {"login": 999999, "balance": 10000.0, "equity": 10120.5, "margin": 120.0,
                    "free_margin": 10000.5, "currency": "USD", "leverage": 500, "mode": "mock"}
        info = mt5.account_info()
        if info is None:
            return {"error": "no account"}
        return {"login": info.login, "balance": info.balance, "equity": info.equity,
                "margin": info.margin, "free_margin": info.margin_free,
                "currency": info.currency, "leverage": info.leverage}

    def symbols(self, search="", all_symbols=False):
        mt5 = self.mt5
        if not self.has:
            return [{"name": "XAUUSD", "bid": 3650.0, "ask": 3650.7},
                    {"name": "SOLUSD", "bid": 58.9, "ask": 59.1},
                    {"name": "BTCUSD", "bid": 97000.0, "ask": 97020.0},
                    {"name": "EURUSD", "bid": 1.08, "ask": 1.0802}]
        all_syms = mt5.symbols_get()
        if all_syms is None:
            return []
        out = []
        q = (search or "").upper().strip()
        _all = bool(all_symbols) or q == "*"
        for s in all_syms:
            name = s.name.upper()
            if _all:
                pass
            elif q:
                if q not in name:
                    continue
            else:
                if not any(k in name for k in ["XAU", "GOLD", "EURUSD", "GBPUSD", "USDJPY", "SOL", "BTC", "ETH", "US30", "USTEC"]):
                    continue
            out.append({"name": s.name, "bid": s.bid, "ask": s.ask, "visible": bool(s.visible),
                        "digits": getattr(s, "digits", None), "description": getattr(s, "description", "") or ""})
            if not _all and len(out) >= (1000 if q else 200):
                break
        if _all:
            out.sort(key=lambda d: d["name"])
        return out

    def positions(self):
        mt5 = self.mt5
        if not self.has:
            return [{"ticket": 101, "symbol": "XAUUSD", "type": "BUY", "volume": 0.05,
                     "price_open": 3648.2, "price_current": self.mock_price, "sl": 3635.0,
                     "tp": 3710.0, "profit": 85.0, "time": int(time.time())}]
        pos = mt5.positions_get()
        if pos is None:
            return []
        out = []
        for p in pos:
            out.append({"ticket": p.ticket, "symbol": p.symbol, "type": "BUY" if p.type == 0 else "SELL",
                        "volume": p.volume, "price_open": p.price_open, "price_current": p.price_current,
                        "sl": p.sl, "tp": p.tp, "profit": p.profit, "time": int(p.time)})
        return out

    def heartbeat(self):
        if not self.has:
            return True
        try:
            return self.mt5.account_info() is not None
        except Exception:
            return False

    def has_symbol(self, symbol):
        if not self.has:
            return True
        try:
            return self.mt5.symbol_info(symbol) is not None
        except Exception:
            return False

    def resolve_symbol(self, symbol):
        mt5 = self.mt5
        if not self.has:
            return symbol
        try:
            info = mt5.symbol_info(symbol)
            if info is not None:
                return symbol
        except Exception:
            pass
        try:
            all_syms = mt5.symbols_get()
            if all_syms:
                base = re.sub(r'(\.pro|#|\.r|\.a|\.b|m)$', '', symbol.upper())
                for cand in [symbol + "#", symbol + ".pro", symbol + "m", symbol + ".r", symbol + ".a", symbol + ".b"]:
                    try:
                        if mt5.symbol_info(cand) is not None:
                            return cand
                    except Exception:
                        pass
                for s in all_syms:
                    n = s.name.upper()
                    if n.startswith(base) and len(n) - len(base) <= 4:
                        return s.name
        except Exception:
            pass
        return symbol

    def order_send(self, req):
        mt5 = self.mt5
        _side_raw = str(req.get("side", "BUY") or "BUY").upper().strip()
        if _side_raw not in ("BUY", "SELL"):
            return {"ok": False, "error": "side must be BUY or SELL"}
        if not self.has:
            if req.get("live"):
                return {"ok": False, "error": "MT5 not installed - live order refused, mock would fabricate fill"}
            return {"ok": True, "mode": "mock", "ticket": random.randint(100000, 999999),
                    "retcode": 10009, "comment": "mock order accepted - demo/paper, NOT a real fill"}
        symbol = req.get("symbol", "XAUUSD")
        side = _side_raw
        volume = float(req.get("volume", 0.01))
        try:
            mt5.symbol_select(symbol, True)
        except Exception:
            pass
        tick = mt5.symbol_info_tick(symbol)
        if tick is None:
            return {"ok": False, "error": f"no tick for {symbol} - symbol not in Market Watch"}
        price = tick.ask if side == "BUY" else tick.bid
        order_type = mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL
        try:
            _dev = float(req.get("deviation", 20) or 20)
        except Exception:
            _dev = 20.0
        _dev = max(0, min(100, _dev))
        _filling = self._pick_filling_mode(symbol)
        request = {"action": mt5.TRADE_ACTION_DEAL, "symbol": symbol, "volume": volume, "type": order_type,
                   "price": price, "sl": float(req.get("sl", 0) or 0), "tp": float(req.get("tp", 0) or 0),
                   "deviation": int(_dev), "magic": 20261206, "comment": "PrivateTerminal v1",
                   "type_time": mt5.ORDER_TIME_GTC, "type_filling": _filling}
        check = mt5.order_check(request)
        if check is None or check.retcode != 0:
            return {"ok": False, "retcode": check.retcode if check else -1,
                    "comment": check.comment if check else "order_check failed"}
        res = mt5.order_send(request)
        if res is None:
            try:
                _pos = mt5.positions_get(symbol=symbol)
                if _pos:
                    return {"ok": True, "retcode": 10009, "ticket": _pos[-1].ticket,
                            "comment": "order_send None but position exists - assumed filled, reconcile manually", "unknown": True}
            except Exception:
                pass
            return {"ok": False, "unknown": True,
                    "error": "order_send returned None - position status unknown, check MT5 terminal before retrying"}
        return {"ok": res.retcode == 10009, "retcode": res.retcode, "ticket": res.order, "comment": res.comment}

    def close_position(self, ticket, symbol=None, volume=None, side=None):
        mt5 = self.mt5
        if not self.has:
            return {"ok": True, "mode": "mock", "ticket": ticket, "comment": "mock close - no real MT5 position closed"}
        try:
            _pos = None
            _all = mt5.positions_get(ticket=int(ticket)) if ticket else None
            if _all:
                _pos = _all[0]
            if _pos is None:
                return {"ok": False, "error": f"position {ticket} not found"}
            _sym = symbol or _pos.symbol
            _vol = float(volume or _pos.volume)
            _is_buy = (_pos.type == 0)
            _close_side = "SELL" if _is_buy else "BUY"
            try:
                mt5.symbol_select(_sym, True)
            except Exception:
                pass
            _tick = mt5.symbol_info_tick(_sym)
            if _tick is None:
                return {"ok": False, "error": f"no tick for {_sym}"}
            _price = _tick.bid if _close_side == "SELL" else _tick.ask
            _otype = mt5.ORDER_TYPE_SELL if _close_side == "SELL" else mt5.ORDER_TYPE_BUY
            _filling = self._pick_filling_mode(_sym)
            req = {"action": mt5.TRADE_ACTION_DEAL, "symbol": _sym, "volume": _vol, "type": _otype,
                   "price": _price, "position": int(ticket), "deviation": 20, "magic": 20261206,
                   "comment": "ChartSee close", "type_time": mt5.ORDER_TIME_GTC, "type_filling": _filling}
            res = mt5.order_send(req)
            if res is None:
                _still = mt5.positions_get(ticket=int(ticket))
                if not _still:
                    return {"ok": True, "ticket": ticket, "comment": "close sent but res None - position gone, assume closed"}
                return {"ok": False, "unknown": True, "error": "order_send returned None, position still open - reconcile manually"}
            return {"ok": res.retcode == 10009, "retcode": res.retcode, "ticket": res.order, "comment": res.comment}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def realized_daily_loss(self):
        mt5 = self.mt5
        if not self.has:
            return 0.0
        try:
            _start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
            deals = mt5.history_deals_get(_start, datetime.now())
            if not deals:
                return 0.0
            return round(sum(float(getattr(d, "profit", 0) or 0) + float(getattr(d, "swap", 0) or 0) +
                             float(getattr(d, "commission", 0) or 0) for d in deals), 2)
        except Exception:
            return 0.0

def _dispatch(w, cmd, req):
    if cmd == "ping":
        return {"worker": "mt5_worker", "account_id": req.get("account_id"), "has_mt5": w.has,
                "connected": True}
    if cmd == "account":
        return w.account()
    if cmd == "tick":
        return w.tick(req.get("symbol", "XAUUSD"))
    if cmd == "candles":
        return w.candles(req.get("symbol", "XAUUSD"), req.get("timeframe", "M15"),
                         int(req.get("count", 5000) or 5000), int(req.get("from_time", 0) or 0))
    if cmd == "symbols":
        return w.symbols(req.get("search", ""), bool(req.get("all_symbols", False)))
    if cmd == "positions":
        return w.positions()
    if cmd == "heartbeat":
        return w.heartbeat()
    if cmd == "has_symbol":
        return w.has_symbol(req.get("symbol", ""))
    if cmd == "resolve_symbol":
        return w.resolve_symbol(req.get("symbol", ""))
    if cmd == "order_send":
        return w.order_send(req.get("req") or {})
    if cmd == "close_position":
        return w.close_position(req.get("ticket"), req.get("symbol"), req.get("volume"), req.get("side"))
    if cmd == "realized_daily_loss":
        return w.realized_daily_loss()
    if cmd == "shutdown":
        return {"ok": True, "shutdown": True}
    return {"error": f"unknown cmd {cmd}"}

def main():
    line = sys.stdin.readline()
    if not line:
        return
    try:
        first = json.loads(line)
    except Exception:
        return
    acc = first.get("account") or {}
    login = acc.get("login", 0) or 0
    password = acc.get("password", "") or ""
    server = acc.get("server", "") or ""
    path = acc.get("path", "") or ""
    try:
        import MetaTrader5 as mt5
        has = True
    except ImportError:
        mt5 = None
        has = False
    if has:
        # Initialize ONCE in this process. 3 attempts (shutdown + retry) + a final
        # attach-to-running-terminal fallback - the same sequence test_login.py uses.
        ok = False
        last_err = ""
        for _attempt in range(3):
            try:
                ok = mt5.initialize(path=path) if path else mt5.initialize()
            except Exception as e:
                ok = False
                last_err = str(e)
            if ok:
                break
            try:
                mt5.shutdown()
            except Exception:
                pass
            time.sleep(1.0)
        if not ok:
            try:
                ok = mt5.initialize()
            except Exception as e:
                last_err = str(e)
                ok = False
        if not ok:
            try:
                last_err = str(mt5.last_error())
            except Exception:
                pass
            print(json.dumps({"id": 0, "ok": False,
                              "error": f"MT5 initialize failed: {last_err}. No running terminal accepted the connection and the given path did not start one - check the MT5 path is your broker terminal, or leave it blank to use the running terminal."}), flush=True)
            return
        # Login - the terminal this worker owns is now locked to THIS broker.
        try:
            ok_login = mt5.login(int(login), password=password, server=server)
        except Exception as e:
            ok_login = False
            last_err = str(e)
        if not ok_login:
            try:
                last_err = str(mt5.last_error())
            except Exception:
                pass
            print(json.dumps({"id": 0, "ok": False,
                              "error": f"MT5 login failed for {login} on {server}: {last_err}. The terminal started but the broker rejected the login - re-type the password in Accounts and Save."}), flush=True)
            try:
                mt5.shutdown()
            except Exception:
                pass
            return
    w = _W(mt5, has)
    print(json.dumps({"id": 0, "ok": True,
                      "result": {"worker": "ready", "account_id": acc.get("id"),
                                 "login": login, "server": server, "has_mt5": has}}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        rid = req.get("id")
        cmd = req.get("cmd")
        try:
            res = _dispatch(w, cmd, req)
            print(json.dumps({"id": rid, "ok": True, "result": res}), flush=True)
        except Exception as e:
            print(json.dumps({"id": rid, "ok": False, "error": str(e)}), flush=True)
        if cmd == "shutdown":
            break
    if has:
        try:
            mt5.shutdown()
        except Exception:
            pass

if __name__ == "__main__":
    main()
