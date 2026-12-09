# Local MT5 Adapter - v7 (full symbol list for picker + v6)
# v7: symbols() gains all_symbols + search="*" = ALL broker symbols, no filter, no 200 cap.
#      Picker uses this for "show all"; search-as-you-type still filters, cap 1000.
#      Empty search keeps the old default (major + crypto + gold, cap 200) so existing
#      callers (watchlist, backend /symbols default) are unchanged. Each entry now also
#      carries digits + description so the picker can show "Gold Spot" and format prices.
# Tries real MetaTrader5 package (Windows only). Falls back to Mock for UI dev.
import random, time, threading, re, os
from datetime import datetime as _dt
from datetime import datetime, timedelta, timezone

try:
    import MetaTrader5 as mt5
    HAS_MT5 = True
except Exception:
    mt5 = None
    HAS_MT5 = False

def _broker_of(text):
    # P2.3: broker from a server name or a terminal company name (mirrors test_login.py).
    t = (text or "").lower()
    if "hfmarkets" in t or "hfm" in t or "hf markets" in t: return "HFM"
    if "xmglobal" in t or "trading point" in t or " xm" in t or t.startswith("xm"): return "XM"
    return ""

class LocalMT5Adapter:
    def __init__(self, login=0, password="", server="", path=""):
        self.login = login
        self.password = password
        self.server = server
        self.path = path
        self.connected = False
        self._mock_price = 3650.0
        self.current_account = None
        self._lock = threading.RLock()  # v5 DeepSeek #3: RLock, actually used. Was Lock never used.
        self._hb_last = 0.0
        self._hb_val = False
        self.last_error = None
        self.SYNTHETIC = {
            "M2": ("M1", 2), "M3": ("M1", 3), "M4": ("M1", 4), "M6": ("M1", 6), "M8": ("M1", 8),
            "M10": ("M1", 10), "M12": ("M1", 12), "M45": ("M15", 3),
            "H5": ("H1", 5), "H10": ("H1", 10),
            "D2": ("D1", 2), "D3": ("D1", 3), "D5": ("D1", 5),
            "W2": ("W1", 2), "W3": ("W1", 3),
            "MN3": ("MN1", 3), "MN6": ("MN1", 6), "MN12": ("MN1", 12),
        }

    def status(self):
        # v4 Qwen #12: honest status - mock vs disconnected vs live
        return {"mt5_installed": HAS_MT5, "connected": bool(self.connected), "current_account": self.current_account, "last_error": self.last_error, "mode": "mock" if not HAS_MT5 else ("live_mt5" if self.connected else "disconnected")}

    def heartbeat(self):
        # v5: cache 5s (DeepSeek minor) - avoids mt5.account_info() on every /tick
        if not HAS_MT5:
            return True
        _now = time.time()
        if _now - self._hb_last < 5.0:
            return self._hb_val
        try:
            self._hb_val = mt5.account_info() is not None
        except Exception:
            self._hb_val = False
        self._hb_last = _now
        return self._hb_val

    def has_symbol(self, symbol):
        if not HAS_MT5:
            return True
        try:
            return mt5.symbol_info(symbol) is not None
        except Exception:
            return False

    def realized_daily_loss(self):
        # v5 DeepSeek #5: realized P/L today via history_deals_get. Paper returns 0 (tracked in STATE realized_today).
        if not HAS_MT5:
            return 0.0
        try:
            _start = _dt.now().replace(hour=0, minute=0, second=0, microsecond=0)
            deals = mt5.history_deals_get(_start, _dt.now())
            if not deals:
                return 0.0
            return round(sum(float(getattr(d, "profit", 0) or 0) + float(getattr(d, "swap", 0) or 0) + float(getattr(d, "commission", 0) or 0) for d in deals), 2)
        except Exception:
            return 0.0

    def close_position(self, ticket, symbol=None, volume=None, side=None):
        # v5 DeepSeek #25: flatten / close. Live: DEAL with position=ticket, opposite side.
        with self._lock:
            if not HAS_MT5:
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
                req = {"action": mt5.TRADE_ACTION_DEAL, "symbol": _sym, "volume": _vol, "type": _otype, "price": _price, "position": int(ticket), "deviation": 20, "magic": 20261206, "comment": "ChartSee close", "type_time": mt5.ORDER_TIME_GTC, "type_filling": _filling}
                res = mt5.order_send(req)
                if res is None:
                    # v5 #8: None -> reconcile via positions_get
                    _still = mt5.positions_get(ticket=int(ticket))
                    if not _still:
                        return {"ok": True, "ticket": ticket, "comment": "close sent but res None - position gone, assume closed"}
                    return {"ok": False, "unknown": True, "error": "order_send returned None, position still open - reconcile manually"}
                return {"ok": res.retcode == 10009, "retcode": res.retcode, "ticket": res.order, "comment": res.comment}
            except Exception as e:
                return {"ok": False, "error": str(e)}

    def _pick_filling_mode(self, symbol):
        # v4 Qwen #5: do NOT hardcode IOC - query broker's filling_mode bitmask (FOK=1, IOC=2, RETURN=4)
        if not HAS_MT5:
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

    def connect(self, account=None, require_live=False):
        # v5 DeepSeek #2: current_account ONLY after login succeeds. #15: id must not be None.
        # v5 #1: mock must never claim live fill - if require_live and no MT5, fail.
        with self._lock:
            _pending_id = None
            if account is not None:
                _pending_id = account.get("id")
                # Caller in main.py now injects account_id into acc["id"] - never None
                _login = account.get("login", 0) or self.login
                _pwd = account.get("password", "") or self.password
                _srv = account.get("server", "") or self.server
                _path = account.get("path", "") or self.path
            else:
                _pending_id = self.current_account
                _login, _pwd, _srv, _path = self.login, self.password, self.server, self.path
            if not HAS_MT5:
                if require_live:
                    return {"ok": False, "error": "MT5 not installed - cannot trade live. Mock would fabricate a fill, refused."}
                self.connected = True
                # Mock: keep pending id so get_adapter does not reconnect every request (#15)
                if _pending_id is not None:
                    self.current_account = _pending_id
                return {"ok": True, "mode": "mock", "reason": "MetaTrader5 package not found - using mock feed for UI dev"}
            # v4 #14: only shutdown if switching to DIFFERENT terminal
            if self.connected and _pending_id is not None and _pending_id == self.current_account:
                if self.heartbeat():
                    return {"ok": True, "mode": "live_mt5", "account": self.current_account, "note": "already connected - no shutdown"}
            # Switching: shutdown first, clear current until login succeeds
            try:
                mt5.shutdown()
            except Exception:
                pass
            self.connected = False
            self.current_account = None
            time.sleep(1.0)
            # Apply pending creds only after shutdown, before initialize
            self.login, self.password, self.server, self.path = _login, _pwd, _srv, _path
            # P2.4: the MT5 Python API cannot reliably SWITCH terminals in the same
            # process (shutdown + initialize leaves stale state). After XM connects,
            # switching to HFM fails at initialize with -6 even though a fresh
            # subprocess (the Test) connects fine. Retry 3x with shutdown + 2s sleeps:
            # 1) initialize(path)  2) initialize() no-path (attach to running terminal)
            # 3) initialize(path) again after a full shutdown. If all fail, it is a
            # process-state switch failure, not a password failure.
            ok_init = False
            try:
                ok_init = mt5.initialize(path=self.path) if self.path else mt5.initialize()
            except Exception:
                ok_init = False
            if not ok_init:
                try: mt5.shutdown()
                except Exception: pass
                time.sleep(2.0)
                try:
                    ok_init = mt5.initialize()
                except Exception:
                    ok_init = False
            if not ok_init:
                try: mt5.shutdown()
                except Exception: pass
                time.sleep(2.0)
                try:
                    ok_init = mt5.initialize(path=self.path) if self.path else mt5.initialize()
                except Exception:
                    ok_init = False
            if not ok_init:
                err = mt5.last_error() if hasattr(mt5, "last_error") else None
                self.last_error = str(err)
                return {"ok": False, "error": f"mt5.initialize failed path={self.path} last_error={err}"}
            # P2.3: terminal mismatch - if we attached to the WRONG broker's terminal
            # (e.g. XM terminal while connecting HFM), the login would fail with -6.
            # Say so clearly instead of blaming the password.
            try:
                _ti = mt5.terminal_info()
                _company = getattr(_ti, "company", "") or "" if _ti is not None else ""
                _tpath = getattr(_ti, "path", "") or self.path if _ti is not None else self.path
            except Exception:
                _company, _tpath = "", self.path
            _want = _broker_of(self.server)
            _got = _broker_of(_company)
            if _want and _got and _want != _got:
                try: mt5.shutdown()
                except Exception: pass
                _msg = f"Terminal mismatch: this terminal belongs to {_company} ({_tpath}) but server {self.server} is for {_want}. Use the {_want} terminal - click Detect terminals... and pick the {_want} one, then Connect again."
                self.last_error = _msg
                return {"ok": False, "error": _msg}
            if self.login:
                ok = mt5.login(self.login, password=self.password, server=self.server)
                if not ok:
                    err = mt5.last_error() if hasattr(mt5, "last_error") else None
                    self.last_error = str(err)
                    # v5 #2: on failure, stay disconnected, current_account stays None
                    try:
                        mt5.shutdown()
                    except Exception:
                        pass
                    return {"ok": False, "error": f"login failed for {_pending_id} server={self.server} last_error={err}"}
            # Success ONLY here:
            self.connected = True
            self.current_account = _pending_id
            return {"ok": True, "mode": "live_mt5", "account": self.current_account}

    def account(self):
        with self._lock:
            return self._account_locked()
    def _account_locked(self):
        if not HAS_MT5:
            return {"login": 999999, "balance": 10000.0, "equity": 10120.5, "margin": 120.0, "free_margin": 10000.5, "currency": "USD", "leverage": 500, "mode": "mock", "trade_mode": 0, "trade_mode_label": "demo"}
        info = mt5.account_info()
        if info is None:
            return {"error": "no account"}
        _tm = int(getattr(info, "trade_mode", 2))
        return {"login": info.login, "balance": info.balance, "equity": info.equity, "margin": info.margin, "free_margin": info.margin_free, "currency": info.currency, "leverage": info.leverage, "trade_mode": _tm, "trade_mode_label": {0: "demo", 1: "contest", 2: "real"}.get(_tm, "unknown")}

    def positions(self):
        with self._lock:
            return self._positions_locked()
    def _positions_locked(self):
        if not HAS_MT5:
            return [{"ticket": 101, "symbol": "XAUUSD", "type": "BUY", "volume": 0.05, "price_open": 3648.2, "price_current": self._mock_price, "sl": 3635.0, "tp": 3710.0, "profit": 85.0, "time": int(time.time())}]
        pos = mt5.positions_get()
        if pos is None:
            return []
        out = []
        for p in pos:
            out.append({"ticket": p.ticket, "symbol": p.symbol, "type": "BUY" if p.type == 0 else "SELL", "volume": p.volume, "price_open": p.price_open, "price_current": p.price_current, "sl": p.sl, "tp": p.tp, "profit": p.profit, "time": int(p.time)})
        return out

    def _aggregate_candles(self, candles, factor=2):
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

    def candles(self, symbol="XAUUSD", timeframe="M15", count=5000, from_time=0):
        if not HAS_MT5:
            now = datetime.now()
            if from_time > 0:
                # Generate older candles before from_time
                # v6: mock uses UTC-aware time - naive fromtimestamp() would shift mock bars by local offset (MYT +8)
                start_time = datetime.fromtimestamp(from_time, tz=timezone.utc)
                candles = []
                price = 3640.0
                for i in range(count):
                    t = start_time - timedelta(minutes=15 * (count - i))
                    o = price
                    h = o + random.uniform(0, 8)
                    l = o - random.uniform(0, 8)
                    c = l + random.uniform(0, (h - l) or 1)
                    price = c
                    candles.append({"time": int(t.timestamp()), "open": round(o, 2), "high": round(h, 2), "low": round(l, 2), "close": round(c, 2), "volume": random.randint(50, 400)})
                return candles
            candles = []
            price = 3640.0
            for i in range(count):
                t = now - timedelta(minutes=15 * (count - i))
                o = price
                h = o + random.uniform(0, 8)
                l = o - random.uniform(0, 8)
                c = l + random.uniform(0, (h - l) or 1)
                price = c
                candles.append({"time": int(t.timestamp()), "open": round(o, 2), "high": round(h, 2), "low": round(l, 2), "close": round(c, 2), "volume": random.randint(50, 400)})
            return candles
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
                # v5 DeepSeek #16: copy_rates_from(from_time) goes FORWARD, not backward.
                # Infinite scroll wants bars ENDING at from_time. Use copy_rates_range [from_time - count*tf_sec, from_time].
                _tf_sec = {"M1":60,"M2":120,"M3":180,"M4":240,"M5":300,"M6":360,"M8":480,"M10":600,"M12":720,"M15":900,"M20":1200,"M30":1800,"H1":3600,"H2":7200,"H3":10800,"H4":14400,"H6":21600,"H8":28800,"H12":43200,"D1":86400,"W1":604800,"MN1":2592000}.get((timeframe or "").upper(), 900)
                # v6 CRITICAL: was datetime.fromtimestamp() (LOCAL). In MYT (UTC+8) vs broker Cyprus (UTC+2)
                # that fetched bars 6h off. MT5 expects UTC - use utcfromtimestamp(). No manual broker offset:
                # MT5 already returns bar times as UTC epoch; adding +2/+3 here would double-shift.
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
            return [{"time": int(r[0]), "open": float(r[1]), "high": float(r[2]), "low": float(r[3]), "close": float(r[4]), "volume": int(r[7])} for r in rates]
        synthetic = self.SYNTHETIC.get((timeframe or "").upper())
        if synthetic:
            base_name, factor = synthetic
            base_count = min(count * factor + factor * 2, 50000)  # v3: was 10000, M12 with 5000 bars needs 60000 base, capped at 50000
            base_c = self.candles(symbol, base_name, base_count, from_time)
            return self._aggregate_candles(base_c, factor)[-count:]
        return []  # never silently substitute a different timeframe

    def tick(self, symbol="XAUUSD"):
        if not HAS_MT5:
            self._mock_price += random.uniform(-1.2, 1.2)
            return {"symbol": symbol, "bid": round(self._mock_price - 0.35, 2), "ask": round(self._mock_price + 0.35, 2), "time": int(time.time()), "spread": 0.7}
        try:
            mt5.symbol_select(symbol, True)
        except Exception:
            pass
        t = mt5.symbol_info_tick(symbol)
        if t is None:
            return {"error": "no tick", "symbol": symbol, "hint": "symbol not in Market Watch or wrong name - check /symbols"}
        return {"symbol": symbol, "bid": t.bid, "ask": t.ask, "time": int(t.time), "spread": round(t.ask - t.bid, 2)}

    def symbols(self, search="", all_symbols=False):
        with self._lock:
            return self._symbols_locked(search, all_symbols=all_symbols)
    def _symbols_locked(self, search="", all_symbols=False):
        # v7: three modes. (1) all_symbols=True or search="*" -> ALL broker symbols, no
        # filter, no 200 cap, sorted by name (picker "show all"). Works with backend v7.1
        # unchanged: frontend calls /symbols?search=* and v7.1 passes "*" through.
        # (2) search="EUR" -> all matches, cap 1000 (picker search-as-you-type).
        # (3) search="" -> old default (major + crypto + gold, cap 200) - existing callers unchanged.
        if not HAS_MT5:
            return [{"name": "XAUUSD", "bid": 3650.0, "ask": 3650.7}, {"name": "SOLUSD", "bid": 58.9, "ask": 59.1}, {"name": "BTCUSD", "bid": 97000.0, "ask": 97020.0}, {"name": "EURUSD", "bid": 1.08, "ask": 1.0802}]
        all_syms = mt5.symbols_get()
        if all_syms is None:
            return []
        out = []
        q = (search or "").upper().strip()
        _all = bool(all_symbols) or q == "*"
        for s in all_syms:
            name = s.name.upper()
            if _all:
                pass  # no filter - every symbol the broker offers
            elif q:
                if q not in name:
                    continue
            else:
                # default list: show major + crypto + gold, not 2000 symbols
                if not any(k in name for k in ["XAU", "GOLD", "EURUSD", "GBPUSD", "USDJPY", "SOL", "BTC", "ETH", "US30", "USTEC"]):
                    continue
            out.append({"name": s.name, "bid": s.bid, "ask": s.ask, "visible": bool(s.visible),
                        "digits": getattr(s, "digits", None), "description": getattr(s, "description", "") or ""})
            if not _all and len(out) >= (1000 if q else 200):
                break
        if _all:
            out.sort(key=lambda d: d["name"])
        return out

    def resolve_symbol(self, symbol):
        # FIX crypto: XM/HFM name crypto as SOLUSD, SOLUSD#, SOLUSD.pro, SOLUSDm, etc.
        # Try exact, then search for best match containing the base name.
        if not HAS_MT5:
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
                # v5 DeepSeek #13: NEVER .replace("m","") - XMRUSD -> XRUSD. Strip suffix ONLY at end.
                base = re.sub(r'(\.pro|#|\.r|\.a|\.b|m)$', '', symbol.upper())
                for cand in [symbol + "#", symbol + ".pro", symbol + "m", symbol + ".r", symbol + ".a", symbol + ".b"]:
                    try:
                        if mt5.symbol_info(cand) is not None:
                            return cand
                    except Exception:
                        pass
                for s in all_syms:
                    n = s.name.upper()
                    # SOLUSD -> match SOLUSD* but not SOLUSD_xxx
                    if n.startswith(base) and len(n) - len(base) <= 4:
                        return s.name
        except Exception:
            pass
        return symbol

    def order_send(self, req):
        # v5: lock the whole send (DeepSeek #3) + N4 side normalize as defence-in-depth
        with self._lock:
            return self._order_send_locked(req)
    def _order_send_locked(self, req):
        _side_raw = str(req.get("side", "BUY") or "BUY").upper().strip()
        if _side_raw not in ("BUY", "SELL"):
            return {"ok": False, "error": "side must be BUY or SELL"}
        if not HAS_MT5:
            if req.get("live"):
                return {"ok": False, "error": "MT5 not installed - live order refused, mock would fabricate fill"}
            return {"ok": True, "mode": "mock", "ticket": random.randint(100000, 999999), "retcode": 10009, "comment": "mock order accepted - demo/paper, NOT a real fill"}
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
        # v4 Qwen #10: deviation configurable, clamped 0..100 (was hardcoded 20)
        try:
            _dev = float(req.get("deviation", 20) or 20)
        except Exception:
            _dev = 20.0
        _dev = max(0, min(100, _dev))
        # v4 Qwen #5: filling mode from broker, not hardcoded IOC
        _filling = self._pick_filling_mode(symbol)
        request = {"action": mt5.TRADE_ACTION_DEAL, "symbol": symbol, "volume": volume, "type": order_type, "price": price, "sl": float(req.get("sl", 0) or 0), "tp": float(req.get("tp", 0) or 0), "deviation": int(_dev), "magic": 20261206, "comment": "PrivateTerminal v1", "type_time": mt5.ORDER_TIME_GTC, "type_filling": _filling}
        check = mt5.order_check(request)
        if check is None or check.retcode != 0:
            return {"ok": False, "retcode": check.retcode if check else -1, "comment": check.comment if check else "order_check failed"}
        res = mt5.order_send(request)
        if res is None:
            # v5 DeepSeek #8: order_send can return None - reconcile via positions_get, never crash on .retcode
            try:
                _pos = mt5.positions_get(symbol=symbol)
                if _pos:
                    return {"ok": True, "retcode": 10009, "ticket": _pos[-1].ticket, "comment": "order_send None but position exists - assumed filled, reconcile manually", "unknown": True}
            except Exception:
                pass
            return {"ok": False, "unknown": True, "error": "order_send returned None - position status unknown, check MT5 terminal before retrying"}
        return {"ok": res.retcode == 10009, "retcode": res.retcode, "ticket": res.order, "comment": res.comment}
