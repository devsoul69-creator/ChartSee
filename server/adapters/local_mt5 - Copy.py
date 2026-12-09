# Local MT5 Adapter - v1
# Tries real MetaTrader5 package (Windows only). Falls back to Mock for UI dev.
import random, time, threading
from datetime import datetime, timedelta

try:
    import MetaTrader5 as mt5
    HAS_MT5 = True
except Exception:
    mt5 = None
    HAS_MT5 = False

class LocalMT5Adapter:
    def __init__(self, login=0, password="", server="", path=""):
        self.login = login
        self.password = password
        self.server = server
        self.path = path
        self.connected = False
        self._mock_price = 3650.0
        self.current_account = None
        self._lock = threading.Lock()
        self.last_error = None
        self.SYNTHETIC = {
            "M2": ("M1", 2), "M3": ("M1", 3), "M4": ("M1", 4), "M6": ("M1", 6), "M8": ("M1", 8),
            "M10": ("M1", 10), "M12": ("M1", 12), "M45": ("M15", 3),
            "H5": ("H1", 5), "H10": ("H1", 10),
            "D2": ("D1", 2), "D3": ("D1", 3), "D5": ("D1", 5),
            "W2": ("W1", 2), "W3": ("W1", 3),
            "MN3": ("MN1", 3), "MN6": ("MN1", 6), "MN12": ("MN1", 12),
        }

    def connect(self, account=None):
        # account: dict from config ACCOUNTS, or None to use self login/server/path
        if account is not None:
            self.login = account.get("login", 0) or self.login
            self.password = account.get("password", "") or self.password
            self.server = account.get("server", "") or self.server
            self.path = account.get("path", "") or self.path
            self.current_account = account.get("id")
        if not HAS_MT5:
            self.connected = True
            return {"ok": True, "mode": "mock", "reason": "MetaTrader5 package not found - using mock feed for UI dev"}
        # If already connected to a different terminal, shutdown first
        try:
            mt5.shutdown()
        except Exception:
            pass
        time.sleep(1.0)
        if self.path:
            ok_init = mt5.initialize(path=self.path)
        else:
            ok_init = mt5.initialize()
        if not ok_init:
            err = mt5.last_error() if hasattr(mt5, "last_error") else None
            self.last_error = str(err)
            return {"ok": False, "error": f"mt5.initialize failed path={self.path} last_error={err}"}
        if self.login:
            ok = mt5.login(self.login, password=self.password, server=self.server)
            if not ok:
                err = mt5.last_error() if hasattr(mt5, "last_error") else None
                self.last_error = str(err)
                return {"ok": False, "error": f"login failed for {self.current_account} server={self.server} last_error={err}"}
        self.connected = True
        return {"ok": True, "mode": "live_mt5", "account": self.current_account}

    def account(self):
        if not HAS_MT5:
            return {"login": 999999, "balance": 10000.0, "equity": 10120.5, "margin": 120.0, "free_margin": 10000.5, "currency": "USD", "leverage": 500, "mode": "mock"}
        info = mt5.account_info()
        if info is None:
            return {"error": "no account"}
        return {"login": info.login, "balance": info.balance, "equity": info.equity, "margin": info.margin, "free_margin": info.margin_free, "currency": info.currency, "leverage": info.leverage}

    def positions(self):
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
                start_time = datetime.fromtimestamp(from_time)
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
                rates = mt5.copy_rates_from(symbol, tf, datetime.fromtimestamp(from_time), count)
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

    def symbols(self, search=""):
        # FIX: old code only returned XAU/GOLD, so SOLUSD/BTCUSD never showed up.
        # Now: empty search = all visible + XAU/GOLD/SOL/BTC/EUR/GBP/USD/JPY, else filter by search.
        if not HAS_MT5:
            return [{"name": "XAUUSD", "bid": 3650.0, "ask": 3650.7}, {"name": "SOLUSD", "bid": 58.9, "ask": 59.1}, {"name": "BTCUSD", "bid": 97000.0, "ask": 97020.0}, {"name": "EURUSD", "bid": 1.08, "ask": 1.0802}]
        all_syms = mt5.symbols_get()
        if all_syms is None:
            return []
        out = []
        q = (search or "").upper().strip()
        for s in all_syms:
            name = s.name.upper()
            if q:
                if q not in name:
                    continue
            else:
                # default list: show major + crypto + gold, not 2000 symbols
                if not any(k in name for k in ["XAU", "GOLD", "EURUSD", "GBPUSD", "USDJPY", "SOL", "BTC", "ETH", "US30", "USTEC"]):
                    continue
            out.append({"name": s.name, "bid": s.bid, "ask": s.ask, "visible": bool(s.visible)})
        return out[:200]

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
                base = symbol.replace("#", "").replace(".pro", "").replace("m", "").upper()
                # strip suffixes like .pro, #, m
                # FIX: only try candidates derived from REQUESTED symbol, never hardcoded SOLUSD# first.
                # Old code returned SOLUSD# for BTCUSD because SOLUSD# exists.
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
        if not HAS_MT5:
            return {"ok": True, "mode": "mock", "ticket": random.randint(100000, 999999), "retcode": 10009, "comment": "mock order accepted - demo/paper"}
        symbol = req.get("symbol", "XAUUSD")
        side = req.get("side", "BUY")
        volume = float(req.get("volume", 0.01))
        try:
            mt5.symbol_select(symbol, True)
        except Exception:
            pass
        tick = mt5.symbol_info_tick(symbol)
        price = tick.ask if side == "BUY" else tick.bid
        order_type = mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL
        request = {"action": mt5.TRADE_ACTION_DEAL, "symbol": symbol, "volume": volume, "type": order_type, "price": price, "sl": float(req.get("sl", 0) or 0), "tp": float(req.get("tp", 0) or 0), "deviation": 20, "magic": 20261206, "comment": "PrivateTerminal v1", "type_time": mt5.ORDER_TIME_GTC, "type_filling": mt5.ORDER_FILLING_IOC}
        check = mt5.order_check(request)
        if check is None or check.retcode != 0:
            return {"ok": False, "retcode": check.retcode if check else -1, "comment": check.comment if check else "order_check failed"}
        res = mt5.order_send(request)
        return {"ok": res.retcode == 10009, "retcode": res.retcode, "ticket": res.order, "comment": res.comment}
