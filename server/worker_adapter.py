# ChartSee P3 - WorkerAdapter. Same interface as LocalMT5Adapter, but each broker
# account gets its OWN mt5_worker subprocess. No in-process terminal switching.
#
# WHY: LocalMT5Adapter did mt5.shutdown() + mt5.initialize(other terminal) in the
# MAIN backend process to switch XM <-> HFM. That switch fails silently and the
# process can only cleanly hold one terminal - so fixing one broker broke the other.
# Here, XM's worker owns XM's terminal, HFM's worker owns HFM's terminal. They never
# share a process, so they can never break each other. This is the same isolation
# Test login (test_login.py) always had.
#
# INTERFACE: WorkerPool is the global `adapter` (for /health status). get_adapter()
# returns a WorkerProxy bound to ONE account_id, so concurrent XM + HFM requests
# cannot race on a shared current_account. WorkerProxy implements the same methods
# as LocalMT5Adapter (account/tick/candles/symbols/positions/order_send/close_position/
# heartbeat/has_symbol/resolve_symbol/realized_daily_loss/connect/status), so main.py
# endpoints do not change.
import subprocess, sys, json, os, threading, time

_WORKER_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mt5_worker.py")

class _Worker:
    """One mt5_worker subprocess for one broker account."""
    def __init__(self, pool, account):
        self.pool = pool
        self.account_id = account.get("id")
        self.account = dict(account)
        self.proc = None
        self.lock = threading.RLock()
        self.next_id = 1
        self.last_error = None
        self.connected = False
        self.started_at = None

    def start(self):
        # Spawn + send account + read the startup ack (id 0). Blocks until the worker
        # has initialized + logged in, or failed - so a startup failure surfaces HERE
        # instead of silently on the next candles call.
        if self.proc is not None and self.proc.poll() is None:
            return
        exe = sys.executable or "python"
        self.proc = subprocess.Popen(
            [exe, _WORKER_FILE],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, bufsize=1,
        )
        self.started_at = time.time()
        try:
            self.proc.stdin.write(json.dumps({"account": self.account}) + "\n")
            self.proc.stdin.flush()
        except Exception as e:
            self.last_error = f"could not start worker: {e}"
            self.connected = False
            raise RuntimeError(self.last_error)
        line = self.proc.stdout.readline()
        if not line:
            self.last_error = "MT5 worker exited during startup (no startup ack) - check the MT5 path in Accounts"
            self.connected = False
            raise RuntimeError(self.last_error)
        try:
            ack = json.loads(line)
        except Exception:
            self.last_error = "MT5 worker sent unreadable startup ack"
            self.connected = False
            raise RuntimeError(self.last_error)
        if not ack.get("ok"):
            self.last_error = ack.get("error") or "MT5 worker startup failed"
            self.connected = False
            try:
                self.proc.wait(timeout=2)
            except Exception:
                pass
            raise RuntimeError(self.last_error)
        self.connected = True
        self.last_error = None

    def call(self, cmd, **params):
        with self.lock:
            if self.proc is None or self.proc.poll() is not None:
                # Worker died (or never started) - restart once, then retry the call.
                self.connected = False
                self.start()
            rid = self.next_id
            self.next_id += 1
            try:
                self.proc.stdin.write(json.dumps({"id": rid, "cmd": cmd, **params}) + "\n")
                self.proc.stdin.flush()
            except Exception as e:
                self.connected = False
                self.last_error = f"could not write to worker: {e}"
                raise RuntimeError(self.last_error)
            line = self.proc.stdout.readline()
            if not line:
                # Worker died mid-call - restart once and retry the SAME call.
                self.connected = False
                self.last_error = "MT5 worker exited mid-call - restarting"
                try:
                    self.start()
                except Exception as e:
                    raise RuntimeError(str(e))
                try:
                    self.proc.stdin.write(json.dumps({"id": rid, "cmd": cmd, **params}) + "\n")
                    self.proc.stdin.flush()
                    line = self.proc.stdout.readline()
                except Exception as e:
                    self.connected = False
                    self.last_error = f"retry write failed: {e}"
                    raise RuntimeError(self.last_error)
                if not line:
                    self.connected = False
                    self.last_error = "MT5 worker exited on retry - see /diag"
                    raise RuntimeError(self.last_error)
            try:
                resp = json.loads(line)
            except Exception:
                self.last_error = "MT5 worker sent unreadable response"
                raise RuntimeError(self.last_error)
            if resp.get("id") == 0 and not resp.get("ok"):
                # Startup error surfaced late (should not happen - start() reads it).
                self.connected = False
                self.last_error = resp.get("error")
                raise RuntimeError(self.last_error)
            if not resp.get("ok"):
                self.last_error = resp.get("error")
            return resp

    def stop(self):
        try:
            if self.proc is not None and self.proc.poll() is None:
                try:
                    self.proc.stdin.write(json.dumps({"id": 0, "cmd": "shutdown"}) + "\n")
                    self.proc.stdin.flush()
                except Exception:
                    pass
                try:
                    self.proc.wait(timeout=3)
                except Exception:
                    self.proc.kill()
        except Exception:
            pass
        self.connected = False


class WorkerPool:
    """Global `adapter` for /health + the factory for per-account WorkerProxy."""
    def __init__(self):
        self._workers = {}
        self._lock = threading.RLock()
        self._current = None
        self.last_error = None

    def proxy(self, account_id, account):
        return WorkerProxy(self, account_id, account)

    def _ensure(self, account_id, account):
        with self._lock:
            w = self._workers.get(account_id)
            if w is None or w.proc is None or w.proc.poll() is not None:
                w = _Worker(self, dict(account or {}))
                w.account_id = account_id
                w.account["id"] = account_id
                w.start()
                self._workers[account_id] = w
            self._current = account_id
            return w

    def _call(self, account_id, account, cmd, **params):
        try:
            w = self._ensure(account_id, account)
        except Exception as e:
            self.last_error = str(e)
            return {"ok": False, "error": str(e)}
        try:
            resp = w.call(cmd, **params)
        except Exception as e:
            self.last_error = str(e)
            return {"ok": False, "error": str(e)}
        if not resp.get("ok"):
            self.last_error = resp.get("error")
        return resp

    # --- compatibility: code that uses the global `adapter` ---
    @property
    def connected(self):
        return any(w.connected for w in self._workers.values())

    @connected.setter
    def connected(self, v):
        pass  # old code assigned adapter.connected; workers track it per-account now

    @property
    def current_account(self):
        return self._current

    @current_account.setter
    def current_account(self, v):
        self._current = v

    def status(self):
        return {"mt5_installed": True, "connected": self.connected,
                "current_account": self._current, "last_error": self.last_error,
                "mode": "live_mt5" if self.connected else "disconnected",
                "workers": {k: {"connected": w.connected, "last_error": w.last_error}
                            for k, w in self._workers.items()}}

    def diag(self):
        return {"ok": True, "backend": "P3",
                "workers": {k: {"running": w.proc is not None and w.proc.poll() is None,
                                "connected": w.connected, "last_error": w.last_error,
                                "pid": w.proc.pid if w.proc else None,
                                "account_id": k, "login": w.account.get("login"),
                                "server": w.account.get("server"), "path": w.account.get("path")}
                            for k, w in self._workers.items()},
                "current_account": self._current,
                "note": "Each broker has its own worker process + terminal. If one worker is down, the other still works."}

    def connect(self, account=None, require_live=False):
        if account is None:
            return {"ok": False, "error": "no account"}
        aid = account.get("id") or "xm"
        try:
            self._ensure(aid, account)
            self._current = aid
            return {"ok": True, "mode": "live_mt5", "account": aid}
        except Exception as e:
            self.last_error = str(e)
            return {"ok": False, "error": str(e)}

    def heartbeat(self):
        if self._current is None:
            return self.connected
        resp = self._call(self._current, None, "heartbeat")
        return bool(resp.get("result")) if resp.get("ok") else False

    def has_symbol(self, symbol):
        if self._current is None:
            return False
        resp = self._call(self._current, None, "has_symbol", symbol=symbol)
        return bool(resp.get("result")) if resp.get("ok") else False

    def resolve_symbol(self, symbol):
        if self._current is None:
            return symbol
        resp = self._call(self._current, None, "resolve_symbol", symbol=symbol)
        return resp.get("result") or symbol

    def realized_daily_loss(self):
        if self._current is None:
            return 0.0
        resp = self._call(self._current, None, "realized_daily_loss")
        try:
            return float(resp.get("result") or 0.0)
        except Exception:
            return 0.0


class WorkerProxy:
    """One account's view of the pool. Same methods as LocalMT5Adapter."""
    def __init__(self, pool, account_id, account):
        self._pool = pool
        self._account_id = account_id
        self._account = dict(account or {})
        self._account.setdefault("id", account_id)

    @property
    def connected(self):
        w = self._pool._workers.get(self._account_id)
        return bool(w and w.connected)

    @connected.setter
    def connected(self, v):
        pass

    @property
    def current_account(self):
        return self._account_id

    @current_account.setter
    def current_account(self, v):
        pass

    def connect(self, account=None, require_live=False):
        acc = dict(account) if account else dict(self._account)
        acc.setdefault("id", self._account_id)
        self._account = acc
        return self._pool.connect(acc, require_live=require_live)

    def _c(self, cmd, **params):
        return self._pool._call(self._account_id, self._account, cmd, **params)

    def account(self):
        r = self._c("account")
        if not r.get("ok"):
            return {"error": r.get("error") or "worker error"}
        return r.get("result") or {"error": "empty account"}

    def tick(self, symbol):
        r = self._c("tick", symbol=symbol)
        if not r.get("ok"):
            return {"error": r.get("error") or "worker error", "symbol": symbol}
        return r.get("result") or {"error": "empty tick", "symbol": symbol}

    def candles(self, symbol, timeframe="M15", count=5000, from_time=0):
        r = self._c("candles", symbol=symbol, timeframe=timeframe, count=count, from_time=from_time)
        if not r.get("ok"):
            return {"ok": False, "error": r.get("error") or "worker error"}
        return r.get("result") or []

    def symbols(self, search="", all_symbols=False):
        r = self._c("symbols", search=search, all_symbols=all_symbols)
        if not r.get("ok"):
            return []
        return r.get("result") or []

    def positions(self):
        r = self._c("positions")
        if not r.get("ok"):
            return []
        return r.get("result") or []

    def heartbeat(self):
        r = self._c("heartbeat")
        return bool(r.get("result")) if r.get("ok") else False

    def has_symbol(self, symbol):
        r = self._c("has_symbol", symbol=symbol)
        return bool(r.get("result")) if r.get("ok") else False

    def resolve_symbol(self, symbol):
        r = self._c("resolve_symbol", symbol=symbol)
        return r.get("result") or symbol

    def order_send(self, req):
        r = self._c("order_send", req=req)
        if not r.get("ok"):
            return {"ok": False, "error": r.get("error") or "worker error"}
        return r.get("result") or {"ok": False, "error": "empty order_send"}

    def close_position(self, ticket, symbol=None, volume=None, side=None):
        r = self._c("close_position", ticket=ticket, symbol=symbol, volume=volume, side=side)
        if not r.get("ok"):
            return {"ok": False, "error": r.get("error") or "worker error"}
        return r.get("result") or {"ok": False, "error": "empty close_position"}

    def realized_daily_loss(self):
        r = self._c("realized_daily_loss")
        try:
            return float(r.get("result") or 0.0)
        except Exception:
            return 0.0

    def status(self):
        return {"mt5_installed": True, "connected": self.connected,
                "current_account": self._account_id, "last_error": self._pool.last_error,
                "mode": "live_mt5" if self.connected else "disconnected"}
