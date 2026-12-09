# Private Terminal v1 - FastAPI Backend - v7.2 (broker-aware /symbols + /resolve, batch /ticks for multi-symbol EA + v7)
# v7.1: POST /ticks accepts single tick OR batch {ticks: [...]} from the multi-symbol EA
#       (one EA, OnTimer, Market Watch scope). /symbols search passthrough already works
#       for the picker; full unfiltered list comes in adapter v7.
# v7: MT5 terminal + EA push. EA (ChartSee_TickPush.mq5) POSTs each tick to /ticks.
#      Backend caches it, WS / HTTP / watchlist prefer the fresh EA tick over polling MT5.
#      EA off -> falls back to MT5 poll (v6 behaviour). /ticks NEVER places orders - tick-only.
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from urllib.parse import urlparse
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import time, asyncio, json, pathlib, os, threading, inspect
from contextlib import asynccontextmanager
# PyInstaller-safe imports: try server.* (bundled package) -> relative (python -m) -> plain (script)
try:
    from server.config import MODE, LIVE_PIN
    from server.adapters.local_mt5 import LocalMT5Adapter
    from server.core.risk import calc_lot, check_gates, tp_levels, pip_size, contract_multiplier
    from server.core.indicators import REGISTRY
    from server.core.backtest import backtest_simple
    from server.db.store import init_db, save_script, list_scripts, delete_script
    from server.core.seelang import run_seelang, SEELANG_EXAMPLE, SEELANG_DOCS
except ImportError:
    try:
        from .config import MODE, LIVE_PIN
        from .adapters.local_mt5 import LocalMT5Adapter
        from .core.risk import calc_lot, check_gates, tp_levels, pip_size, contract_multiplier
        from .core.indicators import REGISTRY
        from .core.backtest import backtest_simple
        from .db.store import init_db, save_script, list_scripts, delete_script
        from .core.seelang import run_seelang, SEELANG_EXAMPLE, SEELANG_DOCS
    except ImportError:
        import sys, pathlib as _pl
        sys.path.insert(0, str(_pl.Path(__file__).parent))
        from config import MODE, LIVE_PIN
        from adapters.local_mt5 import LocalMT5Adapter
        from core.risk import calc_lot, check_gates, tp_levels, pip_size, contract_multiplier
        from core.indicators import REGISTRY
        from core.backtest import backtest_simple
        from db.store import init_db, save_script, list_scripts, delete_script
        from core.seelang import run_seelang, SEELANG_EXAMPLE, SEELANG_DOCS

# ===== Accounts store (DPAPI-encrypted, server/accounts.py) =====
# ACCOUNTS now lives in the encrypted store, not in config.py. Falls back to the
# legacy env-based config.ACCOUNTS so the backend still starts if accounts.py
# was not copied (Add/Edit/Delete then return a clear error instead of crashing).
try:
    from server.accounts import ACCOUNTS, STORE_ERROR, get_live_pin, migrate_from_env, save_store, upsert_account, remove_account
    _ACCOUNTS_STORE = True
except ImportError:
    try:
        from .accounts import ACCOUNTS, STORE_ERROR, get_live_pin, migrate_from_env, save_store, upsert_account, remove_account
        _ACCOUNTS_STORE = True
    except ImportError:
        try:
            from accounts import ACCOUNTS, STORE_ERROR, get_live_pin, migrate_from_env, save_store, upsert_account, remove_account
            _ACCOUNTS_STORE = True
        except ImportError:
            _ACCOUNTS_STORE = False
            STORE_ERROR = "server/accounts.py missing - copy it to enable Add/Edit/Delete accounts"
            ACCOUNTS = {}
            try:
                from server.config import ACCOUNTS as _LEGACY_ACCOUNTS
                ACCOUNTS = _LEGACY_ACCOUNTS
            except ImportError:
                pass
            def get_live_pin():
                return LIVE_PIN
            def migrate_from_env():
                return 0
            def save_store(live_pin=None):
                pass
            def upsert_account(acct):
                raise RuntimeError("server/accounts.py missing - copy it to enable Add/Edit/Delete accounts")
            def remove_account(account_id):
                raise RuntimeError("server/accounts.py missing - copy it to enable Add/Edit/Delete accounts")
def _live_pin():
    """PIN, read fresh from the encrypted store at request time - never the import-time value."""
    try:
        return get_live_pin()
    except Exception:
        return LIVE_PIN

# v5: lifespan instead of deprecated @app.on_event("startup") (DeepSeek minor)
@asynccontextmanager
async def lifespan(app):
    # v5 N6: fail LOUD at startup if token is set - frontend must send header or orders 401
    if API_TOKEN:
        print("[ChartSee] !!! API_TOKEN IS SET - frontend MUST send X-ChartSee-Token header or /orders will 401. If frontend is v19 (no header), leave token UNSET for local use. !!!", flush=True)
    else:
        print("[ChartSee] API token NOT set - local-only dev mode.", flush=True)
    # P0: one-time migration - .env credentials -> encrypted accounts.json
    try:
        _migrated = migrate_from_env()
        if _migrated:
            print(f"[ChartSee] P0 migrated {_migrated} broker account(s) from .env to encrypted accounts.json - remove XM/HFM/LIVE_PIN from .env, keep MODE + CHARTSEE_API_TOKEN.", flush=True)
    except Exception as _me:
        print(f"[ChartSee] P0 migration skipped: {_me}", flush=True)
    if STORE_ERROR:
        print(f"[ChartSee] !!! Credential store error: {STORE_ERROR} - accounts not loaded. Re-add logins in ChartSee. !!!", flush=True)
    # All-broker support: every stored account gets a STATE entry, plus the "xm" fallback bucket.
    for _aid in list(ACCOUNTS):
        _ensure_state_entry(_aid)
    _ensure_state_entry("xm")
    asyncio.create_task(_daily_loss_watcher())
    print("[ChartSee] Daily-loss watcher started (5s, current-account only, to_thread)", flush=True)
    yield

app = FastAPI(title="Private Terminal v1", lifespan=lifespan)
# SECURITY: do not expose this trading API to every website. Only the Tauri
# webview origins and the local dev origins may call it.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ],
    # v4: Tightened from any localhost port -> allowlist only.
    # Tauri webview (tauri://) + backend 8000 + Vite 5173/5174 + common dev 3000/8080/5500.
    # If you serve UI on another port, add it here - do NOT open to any port.
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1):(8000|5173|5174|3000|8080|5500)$",
    allow_methods=["*"],
    allow_headers=["*"],
)
adapter = LocalMT5Adapter()
# NOTE: mt5_worker.py + worker_adapter.py exist but are NOT wired (future work for simultaneous brokers).
# Current design is single-adapter, one active account at a time, with allow_switch=False for watchers.
# Do NOT import WorkerPool here without a full migration of get_adapter(), /health and /diag.

# ===== v4: API TOKEN =====
API_TOKEN = os.environ.get("CHARTSEE_API_TOKEN", "").strip() or None
if API_TOKEN:
    print("[ChartSee] API token REQUIRED for orders/safety/unlock", flush=True)
else:
    print("[ChartSee] API token NOT set - local-only dev mode. Set CHARTSEE_API_TOKEN for live use.", flush=True)

# ===== v7: EA TICK PUSH (MT5 terminal + EA push - direct pipe, no polling) =====
# EA sends POST /ticks every ~100ms (OnTimer). Backend caches the latest tick per
# (account, canonical symbol). WS / /tick / /watchlist read the cache first when fresh,
# so the forming candle moves at EA speed (~10/sec). EA off -> MT5 poll fallback.
# SECURITY: /ticks is tick-only, NEVER places orders. Localhost only (uvicorn binds
# 127.0.0.1). If CHARTSEE_API_TOKEN is set, EA must send it (header / body / query).
EA_TICKS: dict = {}  # (account, canonical_symbol) -> {"tick": {...}, "received_at": float}
EA_STATS = {"ticks_received": 0, "last_tick_at": 0.0, "last_symbol": "", "last_account": ""}
_ea_lock = threading.Lock()
EA_FRESH_SECS = 1.5  # EA tick younger than this beats MT5 poll

def _canonical_ea_symbol(sym: str) -> str:
    """Broker symbol (GOLD#, XAUUSD.pro, SOLUSD#) -> canonical ChartSee symbol (XAUUSD, SOLUSD)."""
    s = (sym or "").strip().upper()
    s = s.replace("#", "")
    for _suf in (".PRO", ".ECN", ".RAW", ".STD", ".CENT"):
        if s.endswith(_suf):
            s = s[: -len(_suf)]
            break
    if s in ("XAUUSD", "GOLD", "XAU"):
        return "XAUUSD"
    return s

def _ea_tick_for(account_id: str, canonical_symbol: str):
    """Fresh EA tick for (account, canonical) or None. Thread-safe, returns a copy."""
    _acct = account_id if account_id in ACCOUNTS else "xm"
    _key = (_acct, _canonical_ea_symbol(canonical_symbol))
    with _ea_lock:
        _entry = EA_TICKS.get(_key)
        if not _entry:
            return None
        if time.time() - _entry["received_at"] > EA_FRESH_SECS:
            return None
        return dict(_entry["tick"])


# ===== v4: STATE PERSISTENCE (Qwen #1 - CRITICAL) =====
# v5 DeepSeek N8: STATE must NOT live in code dir (read-only installs, wipe on reinstall, git leak).
# New home: %APPDATA%\ChartSee\chartsee_state.json (Windows) or ~/.chartsee/ (fallback). Old file migrated once.
def _state_file_path():
    _base = os.environ.get("APPDATA")
    if _base:
        return pathlib.Path(_base) / "ChartSee" / "chartsee_state.json"
    return pathlib.Path.home() / ".chartsee" / "chartsee_state.json"
_STATE_FILE = _state_file_path()
try:
    _STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
except Exception:
    pass
_AUDIT_FILE = _STATE_FILE.parent / "chartsee_orders.jsonl"
_LEGACY_STATE_FILE = pathlib.Path(__file__).resolve().parent / "chartsee_state.json"
_state_lock = threading.Lock()
_order_rate: dict = {}
_rate_lock = threading.Lock()

def _default_state():
    today = time.strftime("%Y-%m-%d")
    return {
        "xm": {"mode": MODE, "live_unlocked": False, "kill_switch": False, "daily_loss": 0, "daily_loss_limit": 200, "trades_today": 0, "paper_trades_today": 0, "realized_today": 0, "pin_fail_count": 0, "pin_locked_until": 0, "max_trades": 10, "max_paper_trades": 999, "paper_positions": [], "day": today},
        "hfm": {"mode": MODE, "live_unlocked": False, "kill_switch": False, "daily_loss": 0, "daily_loss_limit": 200, "trades_today": 0, "paper_trades_today": 0, "realized_today": 0, "pin_fail_count": 0, "pin_locked_until": 0, "max_trades": 10, "max_paper_trades": 999, "paper_positions": [], "day": today},
    }

def save_state():
    try:
        with _state_lock:
            tmp = _STATE_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(STATE, indent=2), encoding="utf-8")
            tmp.replace(_STATE_FILE)
    except Exception as e:
        print(f"[ChartSee] STATE save failed: {e}", flush=True)

def load_state():
    try:
        # v5 N8 migration: if new APPDATA file missing but legacy server/ file exists, migrate it once
        if not _STATE_FILE.exists() and _LEGACY_STATE_FILE.exists():
            try:
                _STATE_FILE.write_text(_LEGACY_STATE_FILE.read_text(encoding="utf-8"), encoding="utf-8")
                print(f"[ChartSee] STATE migrated {_LEGACY_STATE_FILE} -> {_STATE_FILE}", flush=True)
            except Exception as _me:
                print(f"[ChartSee] STATE migration failed: {_me}", flush=True)
        if not _STATE_FILE.exists():
            return
        data = json.loads(_STATE_FILE.read_text(encoding="utf-8"))
        today = time.strftime("%Y-%m-%d")
        for k, saved in (data or {}).items():
            if isinstance(saved, dict):
                _ensure_state_entry(k, save=False).update(saved)
                # v5 N3: env is last word on MODE. Disk can NEVER promote demo -> live.
                if MODE != "live":
                    STATE[k]["mode"] = "demo"
                # v5: ensure new v5 keys exist on old state files
                for _nk, _dv in (("paper_trades_today", 0), ("realized_today", 0), ("pin_fail_count", 0), ("pin_locked_until", 0), ("max_paper_trades", 999)):
                    if _nk not in STATE[k]:
                        STATE[k][_nk] = _dv
                STATE[k]["live_unlocked"] = False
                if STATE[k].get("day") != today:
                    STATE[k]["day"] = today
                    STATE[k]["trades_today"] = 0
                    STATE[k]["daily_loss"] = 0
                for req in ("mode", "kill_switch", "daily_loss", "daily_loss_limit", "trades_today", "paper_trades_today", "realized_today", "pin_fail_count", "pin_locked_until", "max_trades", "max_paper_trades", "paper_positions", "day"):
                    if req not in STATE[k]:
                        STATE[k][req] = _default_state()[k][req]
        print(f"[ChartSee] STATE loaded from {_STATE_FILE} - kill={ {k: v['kill_switch'] for k,v in STATE.items()} } daily_loss={ {k: v['daily_loss'] for k,v in STATE.items()} }", flush=True)
    except Exception as e:
        print(f"[ChartSee] STATE load failed (starting fresh): {e}", flush=True)

def _ensure_state_entry(account_id, save=True):
    """Create a STATE entry for a broker id (all-broker support). Idempotent.
    save=False during load_state: the file is still being read, writing now would clobber not-yet-loaded accounts."""
    _id = (account_id or "").strip().lower()
    if not _id or _id in STATE:
        return STATE.get(_id)
    STATE[_id] = {"mode": MODE, "live_unlocked": False, "kill_switch": False, "daily_loss": 0, "daily_loss_limit": 200, "trades_today": 0, "max_trades": 10, "max_paper_trades": 999, "paper_positions": [], "day": time.strftime("%Y-%m-%d")}
    if save:
        try:
            save_state()
        except Exception:
            pass
    return STATE[_id]
def _normalize_account(account_id: str):
    _id = (account_id or "xm")
    if _id in STATE:
        return _id
    if _id in ACCOUNTS:
        _ensure_state_entry(_id)
        return _id
    if "xm" in ACCOUNTS or "xm" in STATE:
        return "xm"
    return next(iter(ACCOUNTS), None) or next(iter(STATE), None) or "xm"

def _check_rate_limit(account_id: str, client_ip: str = "127.0.0.1"):
    # v5 N5: key by IP + NORMALIZED account. Old code keyed by user-supplied account_id - send foo/bar/baz to bypass.
    _acct = _normalize_account(account_id or "xm")
    _key = f"{client_ip}:{_acct}:orders"
    now = time.time()
    with _rate_lock:
        lst = _order_rate.setdefault(_key, [])
        lst[:] = [x for x in lst if now - x < 0.5]
        if len(lst) >= 1:
            return False
        lst.append(now)
        return True

def _check_ip_rate_limit(client_ip: str, endpoint: str, window: float = 2.0):
    # v6: window is 0.5s for /orders (double-click safe), 2s for unlock/kill/reset (brute-force safe)
    _key = f"{client_ip}:{endpoint}"
    now = time.time()
    with _rate_lock:
        lst = _order_rate.setdefault(_key, [])
        lst[:] = [x for x in lst if now - x < window]
        if len(lst) >= 1:
            return False
        lst.append(now)
        return True

def _client_ip(request):
    try:
        if request is not None and getattr(request, "client", None) is not None:
            return request.client.host or "127.0.0.1"
    except Exception:
        pass
    return "127.0.0.1"

def _audit_order(entry: dict):
    # v5 #21: order audit log - JSONL in APPDATA, one line per order attempt
    try:
        entry["ts"] = int(time.time())
        with open(_AUDIT_FILE, "a", encoding="utf-8") as _f:
            _f.write(json.dumps(entry) + "\n")
    except Exception:
        pass

# Per-broker safety state, so XM loss limit does not block HFM
STATE = {
    "xm": {"mode": MODE, "live_unlocked": False, "kill_switch": False, "daily_loss": 0, "daily_loss_limit": 200, "trades_today": 0, "max_trades": 10, "max_paper_trades": 999, "paper_positions": [], "day": time.strftime("%Y-%m-%d")},
    "hfm": {"mode": MODE, "live_unlocked": False, "kill_switch": False, "daily_loss": 0, "daily_loss_limit": 200, "trades_today": 0, "max_trades": 10, "max_paper_trades": 999, "paper_positions": [], "day": time.strftime("%Y-%m-%d")},
}
load_state()  # v4: restore kill/daily_loss/paper_positions from disk


def _roll_day(st):
    """Reset once-per-day counters at local midnight (or after a manual reset)."""
    today = time.strftime("%Y-%m-%d")
    if st.get("day") != today:
        st["day"] = today
        st["trades_today"] = 0
        st["paper_trades_today"] = 0  # v5: paper counter must also roll, else it sticks forever
        st["daily_loss"] = 0
        st["realized_today"] = 0
        st["pin_fail_count"] = 0
        st["pin_locked_until"] = 0
        save_state()
try:
    DB = init_db()
except Exception as _e:
    print(f'[ChartSee] DB skipped: {_e}', flush=True)
    DB = None

# Per-broker Gold symbol: XM uses GOLD#, HFM uses XAUUSD
# Crypto: resolve via MT5 symbol search (SOLUSD -> SOLUSD# / SOLUSD.pro etc.)
GOLD_SYMBOLS = {"xm": "GOLD#", "hfm": "XAUUSD"}
def resolve_symbol(symbol: str, account_id: str):
    # v4 Qwen #6: NEVER silently fall back to a wrong symbol.
    if symbol in ("XAUUSD", "GOLD", "GOLD#", "XAUUSD#"):
        _gold = GOLD_SYMBOLS.get(account_id, symbol)
        # v5 #14: gold short-circuit never validated - now check has_symbol on real MT5
        try:
            _has = getattr(adapter, "status", lambda: {})()
            _mock = (not _has.get("mt5_installed", True))
        except Exception:
            _mock = False
        if not _mock:
            try:
                if hasattr(adapter, "has_symbol") and not adapter.has_symbol(_gold):
                    raise ValueError(f"Gold symbol {_gold} not found on broker {account_id} - check Market Watch")
            except ValueError:
                raise
            except Exception:
                pass
        return _gold
    resolved = adapter.resolve_symbol(symbol)
    try:
        _has = getattr(adapter, "status", lambda: {})()
        _mock = (not _has.get("mt5_installed", True))
    except Exception:
        _mock = False
    if _mock:
        return resolved
    if resolved == symbol:
        try:
            has = adapter.has_symbol(symbol) if hasattr(adapter, "has_symbol") else True
        except Exception:
            has = False
        if not has:
            raise ValueError(f"Symbol {symbol} not found on broker {account_id} - order rejected, not falling back to wrong symbol")
    return resolved


def get_adapter(account_id="xm", allow_switch=True):
    # v5 N1: allow_switch=False means DO NOT switch terminal - caller is watcher, must not thrash XM/HFM.
    # If adapter is on another account and switching is not allowed, caller must use cached data.
    _acct_id = _normalize_account(account_id)
    _acc_fallback = ACCOUNTS.get("xm") or (next(iter(ACCOUNTS.values())) if ACCOUNTS else {})
    acc = dict(ACCOUNTS.get(_acct_id, _acc_fallback))
    acc["id"] = _acct_id  # v5 #15: ACCOUNTS may lack "id" - inject it so connect() never gets None
    try:
        if adapter.connected and hasattr(adapter, "heartbeat") and not adapter.heartbeat():
            print(f"[ChartSee] MT5 heartbeat failed for {_acct_id} - marking disconnected, will reconnect", flush=True)
            adapter.connected = False
    except Exception:
        pass
    if adapter.current_account != _acct_id or not adapter.connected:
        if not allow_switch and adapter.connected:
            # Watcher path: do not switch, raise so caller falls back to cached price
            raise RuntimeError(f"Adapter on {adapter.current_account}, switching to {_acct_id} not allowed in watcher (N1)")
        _st = STATE.get(_acct_id, STATE["xm"])
        _req_live = (_st.get("mode") == "live")
        try:
            adapter.connect(acc, require_live=_req_live)
        except TypeError:
            adapter.connect(acc)
    return adapter


def _paper_positions(account_id="xm", mark=True, allow_switch=True):
    # v6 fix: _sync_daily_loss calls with allow_switch=... - missing param raised TypeError, swallowed by bare except, so paper daily-loss never computed and the kill switch never fired. When allow_switch=False (watcher), never call get_adapter - it could switch terminals - so ticks stay unmarked and profit falls back to price_open.
    """Live mark-to-market for paper positions. Demo never sends an order to MT5.
    v4 Qwen #8: batch ticks by unique symbol, not per-position.
    NOTE: asyncio.gather does NOT help - MT5 Python is sync + single-terminal, parallel calls would race. Dedup is correct.
    """
    st = STATE.get(account_id, STATE["xm"])
    out = []
    _tick_cache = {}
    if mark and allow_switch:
        _syms = list({p.get("symbol", "XAUUSD") for p in st.get("paper_positions", [])})
        for _s in _syms:
            try:
                _tick_cache[_s] = get_adapter(account_id).tick(resolve_symbol(_s, account_id))
            except Exception:
                _tick_cache[_s] = {}
    for p in st.get("paper_positions", []):
        row = dict(p)
        if mark:
            try:
                t = _tick_cache.get(p["symbol"], {})
                price = t.get("bid") if p.get("type") == "BUY" else t.get("ask")
                if price is None:
                    price = p.get("price_open")
                mult = contract_multiplier(p["symbol"])
                direction = 1.0 if p.get("type") == "BUY" else -1.0
                row["price_current"] = price
                row["profit"] = round((float(price) - float(p["price_open"])) * float(p["volume"]) * mult * direction, 2)
            except Exception:
                row["profit"] = row.get("profit", 0)
        out.append(row)
    return out


def _sync_daily_loss(account_id="xm", allow_switch=True):
    # v5 N1: watcher calls with allow_switch=False - never switch terminal. If adapter is on other broker, return cached daily_loss.
    # v5 #5: daily_loss = unrealized + realized (history deals for live, realized_today for paper). Closing a position no longer clears the gate.
    st = STATE.get(account_id, STATE["xm"])
    try:
        if st.get("mode") == "live":
            if not allow_switch and adapter.connected and adapter.current_account not in (None, account_id):
                return st.get("daily_loss", 0)
            plist = get_adapter(account_id, allow_switch=allow_switch).positions()
            _unreal = sum(float(p.get("profit", 0) or 0) for p in plist)
            try:
                _real = float(adapter.realized_daily_loss()) if hasattr(adapter, "realized_daily_loss") else 0.0
            except Exception:
                _real = 0.0
            _total = _unreal + _real
        else:
            # Demo/paper: watcher must NOT call get_adapter at all if it would switch (N1). _paper_positions with allow_switch=False uses cached prices.
            plist = _paper_positions(account_id, allow_switch=allow_switch)
            _unreal = sum(float(p.get("profit", 0) or 0) for p in plist)
            _real = float(st.get("realized_today", 0) or 0)
            _total = _unreal + _real
        _new = min(0.0, round(_total, 2))
        # v5 minor: only write to disk if moved > 0.01 or kill changed - avoids disk churn every 5s
        if abs(_new - float(st.get("daily_loss", 0) or 0)) > 0.01:
            st["daily_loss"] = _new
            save_state()
            if _new <= -float(st.get("daily_loss_limit", 200)):
                if not st.get("kill_switch"):
                    st["kill_switch"] = True
                    save_state()
                    print(f"[ChartSee] DAILY LOSS LIMIT HIT {account_id}: {_new} - kill switch ON", flush=True)
        elif _new <= -float(st.get("daily_loss_limit", 200)) and not st.get("kill_switch"):
            st["kill_switch"] = True
            save_state()
            print(f"[ChartSee] DAILY LOSS LIMIT HIT {account_id}: {_new} - kill switch ON", flush=True)
    except Exception:
        pass
    return st["daily_loss"]

async def _daily_loss_watcher():
    # v5 N1+N2: ONLY sync the account the adapter is currently on - never thrash XM<->HFM.
    # v5 N2: blocking MT5 work runs in to_thread, event loop never freezes for 1s.
    while True:
        try:
            _cur = getattr(adapter, "current_account", None) or "xm"
            # If user has paper positions on other account, that account's daily_loss stays cached until user switches to it - correct, no switch.
            await asyncio.to_thread(_sync_daily_loss, _cur, False)
        except Exception:
            pass
        await asyncio.sleep(5)



@app.middleware("http")
async def _token_middleware(request: Request, call_next):
    # v5 N5: rate-limit sensitive endpoints by IP, not by user-supplied account_id
    if request.url.path in ("/orders", "/safety/kill-switch", "/safety/reset", "/unlock-live") and request.method != "OPTIONS":
        _ip = "127.0.0.1"
        try:
            _ip = request.client.host if request.client else "127.0.0.1"
        except Exception:
            pass
        # v6: /orders 1 req / 0.5s, unlock/kill/reset 1 req / 2s - applied in middleware so unlock/kill also protected
        _win = 0.5 if request.url.path == "/orders" else 2.0
        if not _check_ip_rate_limit(_ip, request.url.path, window=_win):
            return JSONResponse(status_code=429, content={"ok": False, "error": f"Rate limited - 1 request per {_win} seconds per IP for this endpoint"})
    if API_TOKEN and request.url.path in ("/orders", "/safety/kill-switch", "/safety/reset", "/unlock-live", "/positions/close", "/positions/close-all") and request.method != "OPTIONS":
        if request.headers.get("x-chartsee-token") != API_TOKEN:
            return JSONResponse(status_code=401, content={"ok": False, "error": "Missing or wrong X-ChartSee-Token - set CHARTSEE_API_TOKEN and send header. Frontend must send header (v19 does not - leave token UNSET for local use)."})
    return await call_next(request)

@app.get("/auth/status")
def auth_status():
    return {"ok": True, "api_token_required": bool(API_TOKEN), "note": "If token_required is True, frontend must send X-ChartSee-Token header or /orders will 401. v19 frontend does not send it - leave token unset for local use."}


class OrderReq(BaseModel):
    symbol: str = "XAUUSD"
    side: str = "BUY"
    volume: Optional[float] = None
    sl: Optional[float] = None
    tp: Optional[float] = None
    risk_pct: float = 1.0
    sl_pips: float = 30
    tp1_pips: float = 60
    tp2_pips: float = 80
    pin: Optional[str] = None
    account_id: str = "xm"
    deviation: Optional[float] = 20  # v4 Qwen #10: configurable

class PinReq(BaseModel):
    pin: str
    account_id: str = "xm"

@app.get("/health")
def health():
    for _st in STATE.values():
        _roll_day(_st)
    try:
        _st = adapter.status() if hasattr(adapter, "status") else {"mt5_installed": True, "connected": adapter.connected, "mode": "live_mt5" if adapter.connected else "disconnected"}
    except Exception:
        _st = {"mt5_installed": False, "connected": False, "mode": "unknown"}
    return {"ok": True, "mode": MODE, "bridge": "local_mt5",
            "mt5_installed": _st.get("mt5_installed", False),
            "mt5_connected": _st.get("connected", False),
            "mt5_mode": _st.get("mode", "unknown"),
            "mt5_status": "MT5 not installed - mock feed" if not _st.get("mt5_installed") else ("MT5 Connected" if _st.get("connected") else "MT5 Disconnected"),
            "mt5_last_error": _st.get("last_error"),
            "api_token_required": bool(API_TOKEN),
            "state_file": str(_STATE_FILE),
            "accounts": [{"id": k, "label": v["label"], "login": v["login"], "server": v["server"], "has_path": bool(v["path"])} for k, v in ACCOUNTS.items()],
            "current_adapter": adapter.current_account,
            "kill_switch": {k: v["kill_switch"] for k, v in STATE.items()},
            "live_unlocked": {k: v["live_unlocked"] for k, v in STATE.items()},
            "daily_loss": {k: v.get("daily_loss", 0) for k, v in STATE.items()},
            "trades_today": {k: v.get("trades_today", 0) for k, v in STATE.items()},
            "paper_positions": {k: len(v.get("paper_positions", [])) for k, v in STATE.items()},
            "ea_ticks_received": EA_STATS["ticks_received"],
            "ea_live": bool(EA_STATS["last_tick_at"] and (time.time() - EA_STATS["last_tick_at"]) < 2.0),
            "ea_last_tick_age_secs": round(time.time() - EA_STATS["last_tick_at"], 2) if EA_STATS["last_tick_at"] else None,
            "ea_last_symbol": EA_STATS["last_symbol"], "ea_last_account": EA_STATS["last_account"],
            "time": int(time.time())}

@app.get("/mt5/status")
def mt5_status():
    try:
        return adapter.status() if hasattr(adapter, "status") else {"ok": True, "connected": adapter.connected}
    except Exception as e:
        return {"ok": False, "error": str(e)}

@app.get("/safety/state")
def safety_state():
    return {k: {"kill_switch": v["kill_switch"], "daily_loss": v.get("daily_loss", 0), "daily_loss_limit": v.get("daily_loss_limit", 200), "trades_today": v.get("trades_today", 0), "paper_trades_today": v.get("paper_trades_today", 0), "realized_today": v.get("realized_today", 0), "max_trades": v.get("max_trades", 10), "day": v.get("day"), "live_unlocked": v["live_unlocked"]} for k, v in STATE.items()}

_LAST_TRADE_MODE = {}
_TESTING = {"active": False}

@app.get("/accounts")
def list_accounts():
    return [{"id": k, "label": v["label"], "login": v["login"], "server": v["server"], "has_path": bool(v["path"]), "path": v.get("path", ""), "trade_mode": _LAST_TRADE_MODE.get(k)} for k, v in ACCOUNTS.items()]

class AccountIn(BaseModel):
    id: str
    label: str = ""
    login: int = 0
    password: str = ""
    server: str = ""
    path: str = ""

@app.post("/accounts")
def add_account(acct: AccountIn):
    # Add/update a broker login. Validates, saves encrypted (DPAPI). No live
    # connection test here (it would disturb the current MT5 connection) -
    # verify with Verify, then Connect in the UI after adding.
    _id = (acct.id or "").strip().lower()
    if not _id:
        return {"ok": False, "error": "id required (e.g. xm, hfm, exness)"}
    # Editing with an empty password keeps the stored password (passwords are never returned by GET /accounts).
    if not acct.password and _id in ACCOUNTS:
        acct.password = ACCOUNTS[_id].get("password", "")
    if not acct.login or not acct.password or not acct.server:
        return {"ok": False, "error": "login, password and server are required"}
    try:
        upsert_account({"id": _id, "label": acct.label or _id, "login": int(acct.login), "password": acct.password, "server": acct.server, "path": acct.path or ""})
    except Exception as e:
        return {"ok": False, "error": str(e)}
    _ensure_state_entry(_id)  # new broker gets a STATE entry so _normalize_account accepts it
    return {"ok": True, "id": _id, "label": acct.label or _id}

@app.delete("/accounts/{account_id}")
def delete_account(account_id: str):
    _id = (account_id or "").strip().lower()
    if _id not in ACCOUNTS:
        return {"ok": False, "error": f"account {account_id} not found"}
    if len(ACCOUNTS) <= 1:
        return {"ok": False, "error": "cannot delete the last account - add another one first"}
    try:
        if not remove_account(_id):
            return {"ok": False, "error": f"account {account_id} not found"}
    except Exception as e:
        return {"ok": False, "error": str(e)}
    STATE.pop(_id, None)
    try:
        save_state()
    except Exception:
        pass
    # If the adapter was on the deleted account, force a reconnect on next use.
    try:
        if getattr(adapter, "current_account", None) == _id:
            adapter.connected = False
    except Exception:
        pass
    return {"ok": True, "id": _id}

@app.get("/accounts/detect-terminals")
def detect_terminals():
    import pathlib
    found = []; seen = set()
    for base in ["C:/Program Files", "C:/Program Files (x86)"]:
        try:
            p = pathlib.Path(base)
            if p.exists():
                for term in p.glob("*/terminal64.exe"):
                    s = str(term)
                    if s not in seen:
                        seen.add(s); found.append({"path": s, "name": term.parent.name})
        except Exception:
            pass
    for a in ACCOUNTS.values():
        pp = (a.get("path") or "").strip()
        if pp and pp not in seen:
            seen.add(pp); found.append({"path": pp, "name": pathlib.Path(pp).parent.name + " (saved)"})
    return {"ok": True, "terminals": found}

class LaunchIn(BaseModel):
    account_id: str = ""
    # Any 'path' sent by the client is IGNORED on purpose - saved path only (README 9).

@app.post("/accounts/launch-terminal")
def launch_terminal(req: LaunchIn):
    # Saved-path-only launch. Never launch a client-supplied path.
    # Returns {ok, launched, path} so the frontend can decide whether to wait before Connect.
    # No saved path -> launched False, ok True: Connect should attach to the already-running terminal.
    _aid = (req.account_id or "").strip().lower()
    if not _aid:
        return {"ok": False, "error": "account_id required"}
    _acct = ACCOUNTS.get(_aid)
    if _acct is None:
        return {"ok": False, "error": f"account {_aid} not found"}
    _path = (_acct.get("path") or "").strip()
    if not _path:
        return {"ok": True, "launched": False, "path": "", "reason": "no saved MT5 path - using running terminal"}
    import pathlib as _pl
    _p = _pl.Path(_path)
    if _p.suffix.lower() != ".exe":
        return {"ok": False, "error": "saved MT5 path must end in .exe - run Detect terminals to pick a real terminal"}
    if not _p.exists():
        return {"ok": False, "error": f"saved MT5 path not found: {_path} - run Detect terminals"}
    try:
        import subprocess as _sp
        _kwargs = {}
        try:
            import sys as _sys
            if _sys.platform == "win32":
                _kwargs["creationflags"] = 0x00000008  # DETACHED_PROCESS
        except Exception:
            pass
        _sp.Popen([str(_p)], **_kwargs)
        return {"ok": True, "launched": True, "path": str(_p)}
    except Exception as e:
        return {"ok": False, "error": f"launch failed: {e}"}

class AccountTestIn(BaseModel):
    login: int = 0
    password: str = ""
    server: str = ""
    path: str = ""

@app.post("/accounts/test")
def test_account(acct: AccountTestIn):
    # Isolated login test in a subprocess (test_login.py). MT5 uses ONE shared
    # terminal per broker, so the test may switch the terminal - the backend
    # restores the original account afterwards, and /orders refuse while the
    # test runs.
    if not acct.login or not acct.password or not acct.server:
        return {"ok": False, "error": "login, password and server are required"}
    import pathlib
    _script = pathlib.Path(__file__).resolve().parent / "test_login.py"
    if not _script.exists():
        return {"ok": False, "error": "test_login.py not found on the backend - copy server/test_login.py"}
    _orig = getattr(adapter, "current_account", None)
    _res = {"ok": False, "error": "test did not run"}
    _TESTING["active"] = True
    try:
        import subprocess as _sp, sys as _sys
        _payload = json.dumps({"login": int(acct.login), "password": acct.password, "server": acct.server, "path": acct.path or ""})
        _r = _sp.run([_sys.executable, str(_script)], input=_payload, capture_output=True, text=True, timeout=25)
        _out = (_r.stdout or "").strip()
        try:
            _res = json.loads(_out)
        except Exception:
            _res = {"ok": False, "error": f"test subprocess returned non-JSON: {_out[:200]} (stderr: {(_r.stderr or '')[:200]})"}
    except _sp.TimeoutExpired:
        _res = {"ok": False, "error": "Login test timed out (25s) - MT5 terminal may be busy or the server unreachable"}
    except Exception as e:
        _res = {"ok": False, "error": f"test failed: {e}"}
    finally:
        _TESTING["active"] = False
        # Restore the original account's connection (the test may have switched the shared terminal).
        try:
            time.sleep(0.5)
            if _orig and _orig in ACCOUNTS:
                _restore = dict(ACCOUNTS[_orig])
                # Testing the SAME broker account with a new password that succeeded: the stored password is stale - restore with the tested one.
                if _res.get("ok") and int(_res.get("login", 0) or 0) == int(ACCOUNTS[_orig].get("login", 0) or 0) and (_res.get("server") or "") == ACCOUNTS[_orig].get("server", ""):
                    _restore["password"] = acct.password
                get_adapter(_orig).connect(_restore)
        except Exception:
            pass
    # A successful test tells us this account's real trade_mode - cache it so the dialog list shows DEMO/REAL instead of '?'.
    if _res.get("ok") and _res.get("trade_mode") is not None:
        for _aid, _a in ACCOUNTS.items():
            if int(_a.get("login", 0) or 0) == int(_res.get("login", 0) or 0) and (_a.get("server") or "") == (_res.get("server") or ""):
                _LAST_TRADE_MODE[_aid] = _res["trade_mode"]
    return _res

@app.post("/connect")
def connect(account_id: str = "xm"):
    return get_adapter(account_id).connect(ACCOUNTS.get(account_id) or ACCOUNTS.get("xm") or (next(iter(ACCOUNTS.values())) if ACCOUNTS else {}))

@app.get("/account")
def account(account_id: str = "xm"):
    ad = get_adapter(account_id)
    info = ad.account()
    info["account_id"] = account_id
    info["broker"] = ACCOUNTS.get(account_id, {}).get("label", account_id)
    return info

@app.get("/positions")
def positions(account_id: str = "xm"):
    st = STATE.get(account_id, STATE["xm"])
    # v5 #17: key on live_unlocked, not mode. MODE=live but locked must still show paper positions user just placed.
    _is_live = (st.get("mode") == "live" and st.get("live_unlocked"))
    if not _is_live:
        return _paper_positions(account_id)
    _sync_daily_loss(account_id)
    return get_adapter(account_id).positions()

@app.get("/candles")
def candles(symbol: str = "XAUUSD", timeframe: str = "M15", count: int = 5000, from_time: int = 0, account_id: str = "xm"):
    # v5 #24: count unbounded was memory DoS - cap 1..5000
    try:
        count = max(1, min(int(count), 5000))
    except Exception:
        count = 5000
    try:
        return get_adapter(account_id).candles(resolve_symbol(symbol, account_id), timeframe, count, from_time)
    except ValueError as ve:
        return {"ok": False, "error": str(ve)}

@app.get("/tick")
def tick(symbol: str = "XAUUSD", account_id: str = "xm"):
    # v7: EA tick first (fresh = <1.5s). EA off -> MT5 poll as before.
    try:
        _ea = _ea_tick_for(account_id, symbol)
        if _ea is not None:
            return _ea
        _t = get_adapter(account_id).tick(resolve_symbol(symbol, account_id))
        if isinstance(_t, dict):
            _t["source"] = "mt5_poll"
        return _t
    except ValueError as ve:
        return {"ok": False, "error": str(ve)}

class TickPushReq(BaseModel):
    # v7.1: EA tick push payload (single tick). EA sends broker symbol (GOLD# on XM) + account label.
    # Batch uses {"ticks": [TickPushReq, ...]} - see ticks_push below.
    symbol: str = "XAUUSD"
    account_id: str = "xm"
    bid: Optional[float] = None
    ask: Optional[float] = None
    time: Optional[int] = None  # seconds (EA TimeCurrent) or ms (tick time_msc) - auto-detected
    broker_symbol: Optional[str] = None
    token: Optional[str] = None  # EA may send token in body if headers are hard in MQL5

def _store_ea_tick(account_id, broker_sym, bid, ask, t):
    """Validate + store ONE EA tick. Returns (ok, canon, broker_sym, acct, error)."""
    try:
        _bid = float(bid) if bid is not None else None
        _ask = float(ask) if ask is not None else None
    except Exception:
        return (False, "", "", "xm", "bid/ask must be numbers")
    if _bid is None or _ask is None or _bid <= 0 or _ask <= 0:
        return (False, "", "", "xm", "bid/ask missing or <= 0")
    _acct = account_id if account_id in ACCOUNTS else "xm"
    _broker_sym = (broker_sym or "XAUUSD").strip() or "XAUUSD"
    _canon = _canonical_ea_symbol(_broker_sym)
    # EA time: seconds (TimeCurrent) or ms (time_msc). > year 2100 in seconds => ms.
    _t = t or int(time.time())
    try:
        _t = int(_t)
        if _t > 4102444800:
            _t = _t // 1000
    except Exception:
        _t = int(time.time())
    _tick = {"symbol": _canon, "broker_symbol": _broker_sym, "bid": _bid, "ask": _ask,
             "time": _t, "spread": round(_ask - _bid, 2), "source": "ea"}
    with _ea_lock:
        EA_TICKS[(_acct, _canon)] = {"tick": _tick, "received_at": time.time()}
        EA_STATS["ticks_received"] += 1
        EA_STATS["last_tick_at"] = time.time()
        EA_STATS["last_symbol"] = _canon
        EA_STATS["last_account"] = _acct
    return (True, _canon, _broker_sym, _acct, None)

@app.post("/ticks")
async def ticks_push(request: Request):
    # v7.1: EA tick ingest - single tick OR batch {"ticks": [...]}.
    # TICK-ONLY - never places orders, never touches positions.
    # Token: if API_TOKEN set, EA must send it via X-ChartSee-Token header,
    # ?token= query, top-level body token, or per-tick token. No token set = local dev, no auth.
    try:
        _body = await request.json()
    except Exception:
        return {"ok": False, "error": "body must be JSON"}
    if not isinstance(_body, dict):
        return {"ok": False, "error": "body must be a JSON object (single tick or {ticks: [...]})"}
    if API_TOKEN:
        _tok = (request.headers.get("x-chartsee-token") or "") or (request.query_params.get("token") or "") or (_body.get("token") or "")
        if not _tok and isinstance(_body.get("ticks"), list) and _body["ticks"]:
            _first = _body["ticks"][0] if isinstance(_body["ticks"][0], dict) else {}
            _tok = _first.get("token") or ""
        if _tok != API_TOKEN:
            return JSONResponse(status_code=401, content={"ok": False, "error": "Missing or wrong X-ChartSee-Token for /ticks"})
    if isinstance(_body.get("ticks"), list):
        # Batch: one POST per timer loop from the multi-symbol EA (Market Watch scope).
        _ticks = _body["ticks"]
        if len(_ticks) > 2000:
            return {"ok": False, "error": "batch too large - max 2000 ticks per POST"}
        _stored = 0
        _errors = []
        for _it in _ticks:
            if not isinstance(_it, dict):
                _errors.append("tick is not an object")
                continue
            _ok, _canon, _bsym, _acct, _err = _store_ea_tick(
                _it.get("account_id") or _body.get("account_id") or "xm",
                _it.get("broker_symbol") or _it.get("symbol") or "XAUUSD",
                _it.get("bid"), _it.get("ask"), _it.get("time"))
            if _ok:
                _stored += 1
            else:
                _errors.append(f"{_it.get('symbol') or _it.get('broker_symbol') or '?'}: {_err}")
        return {"ok": True, "stored": _stored, "received": len(_ticks), "errors": _errors[:10], "source": "ea"}
    # Single tick (v7 shape, still supported)
    _ok, _canon, _bsym, _acct, _err = _store_ea_tick(
        _body.get("account_id") or "xm",
        _body.get("broker_symbol") or _body.get("symbol") or "XAUUSD",
        _body.get("bid"), _body.get("ask"), _body.get("time"))
    if not _ok:
        return {"ok": False, "error": _err}
    return {"ok": True, "symbol": _canon, "broker_symbol": _bsym, "account_id": _acct, "source": "ea"}

@app.get("/ticks/status")
def ticks_status():
    # v7: EA health - open http://127.0.0.1:8000/ticks/status to see if EA is connected.
    _now = time.time()
    _syms = {}
    with _ea_lock:
        for (_acct, _canon), _entry in list(EA_TICKS.items()):
            _age = _now - _entry["received_at"]
            _syms[f"{_acct}:{_canon}"] = {"bid": _entry["tick"].get("bid"), "ask": _entry["tick"].get("ask"),
                                        "time": _entry["tick"].get("time"), "age_secs": round(_age, 2),
                                        "live": _age < 2.0, "source": "ea"}
        _recv = EA_STATS["ticks_received"]
        _last = EA_STATS["last_tick_at"]
    _age_last = (_now - _last) if _last else None
    return {"ok": True, "ea_live": bool(_age_last is not None and _age_last < 2.0),
            "ticks_received": _recv, "last_tick_at": _last,
            "last_age_secs": round(_age_last, 2) if _age_last is not None else None,
            "last_symbol": EA_STATS["last_symbol"], "last_account": EA_STATS["last_account"],
            "fresh_secs": EA_FRESH_SECS, "symbols": _syms}

@app.get("/symbols")
def symbols(search: str = "XAU", account_id: str = "xm"):
    # v7.2: surface broker-connect failures instead of silently returning [].
    # Before: get_adapter ignores connect()'s result, so a dead terminal / failed login
    # made symbols() return [] and the frontend showed "No match" - indistinguishable
    # from "no symbols found". Now the frontend gets a real error to display.
    try:
        _acct = _normalize_account(account_id)
        ad = get_adapter(account_id)
        if not getattr(ad, "connected", False) or getattr(ad, "current_account", None) != _acct:
            return {"error": f"Broker {account_id} terminal not connected - start the MT5 terminal for this account and retry."}
        return ad.symbols(search)
    except Exception as e:
        return {"error": f"Symbol search failed for {account_id}: {e}"}
@app.get("/resolve")
def resolve(symbol: str = "XAUUSD", account_id: str = "xm"):
    # v7.2: canonical -> broker name (XAUUSD -> GOLD# on XM, XAUUSD on HFM).
    # Frontend uses it to show the broker's REAL symbol in the input after a switch.
    try:
        return {"symbol": symbol, "broker_symbol": resolve_symbol(symbol, account_id), "account_id": _normalize_account(account_id)}
    except ValueError as ve:
        return {"ok": False, "error": str(ve)}


@app.get("/watchlist")
def watchlist(symbols: str = "XAUUSD,SOLUSD,BTCUSD,EURUSD,GBPUSD,USDJPY", account_id: str = "xm"):
    # Live prices for sidebar watchlist - fixes "sidebar price doesnt change when I change crypto"
    out=[]
    ad=get_adapter(account_id)
    for s in [x.strip() for x in symbols.split(",") if x.strip()]:
        try:
            _rs = resolve_symbol(s, account_id)
            # v7: EA tick first (fresh = <1.5s), else MT5 poll.
            _ea = _ea_tick_for(account_id, s)
            if _ea is not None:
                out.append({"symbol": s, "broker_symbol": _rs, "bid": _ea.get("bid"), "ask": _ea.get("ask"), "source": "ea"})
                continue
            t=ad.tick(_rs)
            out.append({"symbol": s, "broker_symbol": _rs, "bid": t.get("bid"), "ask": t.get("ask"), "error": t.get("error"), "source": "mt5_poll"})
        except Exception as e:
            out.append({"symbol": s, "error": str(e)})
    return out
@app.get("/indicators")
def indicators():
    return {"registry": list(REGISTRY.keys()), "note": "Unlimited - add to REGISTRY, no cap"}

@app.post("/risk/calc")
def risk_calc(balance: float = 10000, risk_pct: float = 1.0, sl_pips: float = 30, symbol: str = "XAUUSD"):
    return calc_lot(balance, risk_pct, sl_pips, symbol=symbol)

@app.post("/unlock-live")
def unlock_live(req: PinReq, request: Request):
    # v5 N5: PIN brute-force - exponential lockout after 3 wrong, persisted so restart does not clear it
    _acct = _normalize_account(req.account_id)
    st = STATE.get(_acct, STATE["xm"])
    _now = time.time()
    if float(st.get("pin_locked_until", 0) or 0) > _now:
        _wait = int(float(st.get("pin_locked_until", 0)) - _now)
        return {"ok": False, "error": f"PIN locked - too many wrong attempts. Wait {_wait}s."}
    if req.pin == _live_pin():
        st["live_unlocked"] = True
        st["pin_fail_count"] = 0
        st["pin_locked_until"] = 0
        save_state()
        return {"ok": True, "account_id": _acct, "mode": st.get("mode", MODE)}
    # Wrong PIN
    st["pin_fail_count"] = int(st.get("pin_fail_count", 0) or 0) + 1
    if st["pin_fail_count"] >= 3:
        _backoff = 60 * (2 ** (st["pin_fail_count"] - 3))  # 60s, 120s, 240s...
        st["pin_locked_until"] = _now + _backoff
        save_state()
        return {"ok": False, "error": f"Wrong PIN - locked for {_backoff}s after {st['pin_fail_count']} failures."}
    save_state()
    return {"ok": False, "error": "Wrong PIN"}

@app.post("/safety/kill-switch")
def kill_switch(account_id: str = "xm", confirm: bool = False, request: Request = None):
    # v4 Qwen #13: frontend MUST show confirm dialog (v19 already does in Settings > Service).
    # If frontend is old and omits confirm, still kill but warn so you update frontend.
    st = STATE.get(account_id, STATE["xm"])
    st["kill_switch"] = True
    save_state()
    _warn = None if confirm else "Frontend should send confirm=true after user confirms - v19 already shows confirm dialog, update frontend to send confirm=true"
    return {"ok": True, "kill_switch": True, "account_id": account_id, "warning": _warn}

@app.post("/safety/reset")
def reset_safety(account_id: str = "xm", request: Request = None):
    st = STATE.get(account_id, STATE["xm"])
    st["kill_switch"] = False
    st["trades_today"] = 0
    st["paper_trades_today"] = 0
    st["daily_loss"] = 0
    st["realized_today"] = 0
    st["pin_fail_count"] = 0
    st["pin_locked_until"] = 0
    st["paper_positions"] = []
    st["day"] = time.strftime("%Y-%m-%d")
    st["live_unlocked"] = False
    save_state()
    return {"ok": True, "account_id": account_id}

@app.post("/orders")
def place_order(req: OrderReq, request: Request):
    # P1: orders refuse while a login test runs (the test may switch the shared MT5 terminal).
    if _TESTING.get("active"):
        return {"ok": False, "error": "A login test is running - orders pause until it finishes (a few seconds)."}
    # v5 N4: side MUST be normalized - "buy" must not become SELL
    _side = (req.side or "").upper().strip()
    if _side not in ("BUY", "SELL"):
        return {"ok": False, "error": "side must be BUY or SELL"}
    req.side = _side
    _acct = _normalize_account(req.account_id)
    req.account_id = _acct
    # v5 N5: rate limit by IP + normalized account (middleware also does IP, this is per-account)
    if not _check_rate_limit(_acct, _client_ip(request)):
        return {"ok": False, "error": "Rate limited - max 1 order per 0.5 seconds per account per IP. Wait 0.5s and try again."}
    st = STATE.get(_acct, STATE["xm"])
    _roll_day(st)
    # v5 N7: wrong PIN must ERROR, never silently downgrade to paper
    if req.pin:
        if req.pin == _live_pin():
            st["live_unlocked"] = True
            st["pin_fail_count"] = 0
            st["pin_locked_until"] = 0
            save_state()
        else:
            _audit_order({"account_id": _acct, "symbol": req.symbol, "side": _side, "volume": req.volume, "result": "wrong_pin"})
            return {"ok": False, "error": "Wrong PIN - order NOT placed, not downgraded to paper"}
    _sync_daily_loss(_acct)
    # v5 #10: check_gates in risk.py checks live trades_today only. Paper needs its own cap, else paper is uncapped.
    _is_live_preview = (st.get("mode", MODE) == "live" and (st.get("live_unlocked") or (req.pin == _live_pin())))
    if not _is_live_preview and int(st.get("paper_trades_today", 0) or 0) >= int(st.get("max_paper_trades", 999)):
        return {"ok": False, "error": f"Paper max trades reached ({st.get('max_paper_trades', 999)}/day) - reset safety or wait for new day"}
    gate = check_gates(st)
    if not gate["ok"]:
        return gate
    try:
        req.symbol = resolve_symbol(req.symbol, _acct)
    except ValueError as ve:
        return {"ok": False, "error": str(ve)}
    ad = get_adapter(_acct)
    # v5 #9: account check at order time - adapter must be on the requested broker
    if getattr(ad, "current_account", None) not in (None, _acct):
        return {"ok": False, "error": f"Adapter on {ad.current_account}, order requested {_acct} - wrong broker, refused"}
    vol = req.volume
    if vol is None:
        acc = ad.account()
        vol = calc_lot(acc.get("balance", 10000), req.risk_pct, req.sl_pips, symbol=req.symbol)["lot"]
    # v5 #19: server-side max lot - buggy frontend cannot send 1000 lots. calc_lot caps at 5.0, explicit volume must too.
    try:
        vol = float(vol)
    except Exception:
        return {"ok": False, "error": "volume must be a number"}
    if vol <= 0 or vol > 5.0:
        return {"ok": False, "error": f"volume {vol} out of range - must be 0 < lot <= 5.0"}
    tick = ad.tick(req.symbol)
    # v5 #28: NO hardcoded 3650 fallback - if no tick, refuse. For BTCUSD paper, 3650 made P/L nonsense.
    _ask = tick.get("ask") if isinstance(tick, dict) else None
    _bid = tick.get("bid") if isinstance(tick, dict) else None
    if _ask is None or _bid is None:
        return {"ok": False, "error": f"No tick for {req.symbol} - cannot price order. Check Market Watch / symbol."}
    entry = _ask if req.side == "BUY" else _bid
    pip = pip_size(req.symbol)
    direction = 1.0 if req.side == "BUY" else -1.0
    sl = req.sl if req.sl else entry - direction * req.sl_pips * pip
    tps = tp_levels(entry, sl, req.side, req.tp1_pips, req.tp2_pips, pip)
    is_live = (st.get("mode", MODE) == "live" and st.get("live_unlocked"))
    # v5 #1: live + MT5 not installed must refuse, never mock-fill
    if is_live:
        try:
            _stt = adapter.status() if hasattr(adapter, "status") else {"mt5_installed": True}
            if not _stt.get("mt5_installed", True):
                return {"ok": False, "error": "MT5 not installed - live order refused, mock would fabricate a fill"}
        except Exception:
            pass
    if not is_live:
        ticket = int(time.time() * 1000) % 1000000
        st.setdefault("paper_positions", []).append({
            "ticket": ticket, "symbol": req.symbol, "type": req.side, "volume": vol,
            "price_open": entry, "price_current": entry, "sl": sl, "tp": tps["TP2"], "tp1": tps.get("TP1"), "tp2": tps.get("TP2"),
            "profit": 0.0, "time": int(time.time()), "paper": True,
        })
        save_state()
        res = {"ok": True, "mode": "paper", "ticket": ticket, "retcode": 10009, "comment": "paper order - demo mode, no real MT5 order sent"}
    else:
        # v5 #20: MT5 supports ONE TP per position. TP2 is sent to MT5, TP1 is alert/manual - returned explicitly so UI does not imply both are on broker.
        res = ad.order_send({"symbol": req.symbol, "side": req.side, "volume": vol, "sl": sl, "tp": tps["TP2"], "deviation": req.deviation or 20, "live": True})
    _audit_order({"account_id": _acct, "symbol": req.symbol, "side": req.side, "volume": vol, "entry": entry, "sl": sl, "tps": tps, "live": bool(is_live), "result": res})
    if res.get("ok"):
        # v5 #10: paper and live trades counted separately - 10 paper orders must not block a real order
        if is_live:
            st["trades_today"] = int(st.get("trades_today", 0) or 0) + 1
        else:
            st["paper_trades_today"] = int(st.get("paper_trades_today", 0) or 0) + 1
        save_state()
    return {"gate": gate, "volume": vol, "entry_est": entry, "sl": sl, "tps": tps, "mt5_tp": tps.get("TP2"), "tp1_note": "TP1 is alert/manual - MT5 supports one TP per position, TP2 was sent to broker", "broker": res, "account_id": _acct}

def _require_close_pin(pin, st, _acct):
    # v6 CRITICAL: live close needs PIN unless already unlocked via /unlock-live (same rule as /orders).
    # Paper needs no PIN. Wrong PIN errors, never silently closes. Live_unlocked is False on startup (load_state).
    if (st.get("mode", MODE) != "live"):
        return None
    if st.get("live_unlocked"):
        return None
    if not pin:
        return {"ok": False, "error": "PIN required to close live positions - unlock live first or pass ?pin=XXXX"}
    # Lockout checked BEFORE PIN verify, same as /unlock-live - correct PIN does not bypass a lockout
    _now = time.time()
    if float(st.get("pin_locked_until", 0) or 0) > _now:
        return {"ok": False, "error": "PIN locked - too many failed attempts, try again later"}
    if pin == _live_pin():
        st["live_unlocked"] = True
        st["pin_fail_count"] = 0
        st["pin_locked_until"] = 0
        save_state()
        return None
    # Wrong PIN: same exponential lockout as /unlock-live (N5)
    _fail = int(st.get("pin_fail_count", 0) or 0) + 1
    st["pin_fail_count"] = _fail
    if _fail >= 3:
        st["pin_locked_until"] = _now + 60 * (2 ** (_fail - 3))
    save_state()
    _audit_order({"account_id": _acct, "action": "close_wrong_pin", "result": "wrong_pin"})
    return {"ok": False, "error": "Wrong PIN - position NOT closed"}

@app.post("/positions/close")
def close_position(ticket: int, account_id: str = "xm", pin: Optional[str] = None, request: Request = None):
    # v5 #25: flatten / close - entry-only kill switch is not enough
    _acct = _normalize_account(account_id)
    st = STATE.get(_acct, STATE["xm"])
    _pin_err = _require_close_pin(pin, st, _acct)
    if _pin_err is not None:
        return _pin_err
    _is_live = (st.get("mode") == "live" and st.get("live_unlocked"))
    if not _is_live:
        # Paper: remove, add realized to realized_today so daily-loss gate does not clear (#5)
        _found = None
        for _p in list(st.get("paper_positions", [])):
            if int(_p.get("ticket", -1)) == int(ticket):
                _found = _p
                break
        if _found is None:
            return {"ok": False, "error": f"paper ticket {ticket} not found"}
        try:
            _tick = get_adapter(_acct).tick(resolve_symbol(_found["symbol"], _acct))
            _price = _tick.get("bid") if _found.get("type") == "BUY" else _tick.get("ask")
            if _price is None:
                _price = _found.get("price_current", _found.get("price_open"))
            _mult = contract_multiplier(_found["symbol"])
            _dir = 1.0 if _found.get("type") == "BUY" else -1.0
            _profit = round((float(_price) - float(_found["price_open"])) * float(_found["volume"]) * _mult * _dir, 2)
        except Exception:
            _profit = float(_found.get("profit", 0) or 0)
        st["paper_positions"] = [p for p in st.get("paper_positions", []) if int(p.get("ticket", -1)) != int(ticket)]
        st["realized_today"] = round(float(st.get("realized_today", 0) or 0) + _profit, 2)
        save_state()
        _audit_order({"account_id": _acct, "action": "close_paper", "ticket": ticket, "profit": _profit})
        return {"ok": True, "ticket": ticket, "realized": _profit, "realized_today": st["realized_today"]}
    # Live: adapter close
    try:
        res = get_adapter(_acct).close_position(ticket)
        _audit_order({"account_id": _acct, "action": "close_live", "ticket": ticket, "result": res})
        return res
    except Exception as e:
        return {"ok": False, "error": str(e)}

@app.post("/positions/close-all")
def close_all(account_id: str = "xm", pin: Optional[str] = None):
    _acct = _normalize_account(account_id)
    st = STATE.get(_acct, STATE["xm"])
    _pin_err = _require_close_pin(pin, st, _acct)
    if _pin_err is not None:
        return _pin_err
    _is_live = (st.get("mode") == "live" and st.get("live_unlocked"))
    if not _is_live:
        _total = 0.0
        _tickets = [p.get("ticket") for p in list(st.get("paper_positions", []))]
        for _tk in _tickets:
            _r = close_position(int(_tk), _acct, pin=pin)
            if _r.get("ok"):
                _total += float(_r.get("realized", 0) or 0)
        return {"ok": True, "closed": len(_tickets), "realized_total": round(_total, 2), "realized_today": st.get("realized_today", 0)}
    try:
        _plist = get_adapter(_acct).positions()
        _out = []
        for _p in _plist:
            _r = get_adapter(_acct).close_position(int(_p.get("ticket")))
            _out.append(_r)
        return {"ok": True, "closed": len(_out), "results": _out}
    except Exception as e:
        return {"ok": False, "error": str(e)}

@app.post("/backtest")
def backtest(symbol: str = "XAUUSD", timeframe: str = "M15", account_id: str = "xm"):
    candles_data = get_adapter(account_id).candles(resolve_symbol(symbol, account_id), timeframe, 1000)
    return backtest_simple(candles_data)


class SeeReq(BaseModel):
    name: str = "MyIndicator"
    category: str = "My Scripts"
    code: str = ""
    symbol: str = "XAUUSD"
    timeframe: str = "M15"
    account_id: str = "xm"
    inputs_override: Optional[dict] = None
    is_live: bool = False  # V1: True = live forming bar (barstate_isconfirmed last = False), False = backtest (all True)

@app.get("/indicators/seelang-example")
def seelang_example():
    return {"example": SEELANG_EXAMPLE, "docs": SEELANG_DOCS, "language": "SeeLang", "extension": ".see", "seelang_version": 1}

@app.post("/indicators/seelang-run")
def seelang_run(req: SeeReq):
    # SeeLang is exec-based by design: seelang.py execs with restricted builtins + AST validator.
    # Do NOT re-add a blunt "__" / "exec(" / "open(" string filter here - it gives a generic error
    # with no line number and blocks legitimate code. AST validator in seelang.py gives SeeLang line X.
    # Only secrets are filtered here.
    _code = (req.code or "")
    for _bad in ("LIVE_PIN", "ACCOUNTS", "password"):
        if _bad in _code:
            return {"ok": False, "error": f"SeeLang: forbidden keyword '{_bad}' - scripts cannot access credentials"}
    try:
        _sym = resolve_symbol(req.symbol, req.account_id)
    except ValueError as ve:
        return {"ok": False, "error": str(ve)}
    candles_data = get_adapter(req.account_id).candles(_sym, req.timeframe, 5000)  # v3: was 500, chart has 5000
    # V1: HTF fetch for security(). If code uses security("H1") / security_multi("H1") /
    # security_lower_tf("H1"), fetch those TF candles and pass as extra_candles. Without this,
    # security() raises if HTF data missing.
    _extra = {}
    try:
        import re as _re
        _tfs = set(_re.findall(r"security(?:_multi|_lower_tf)?\s*\(\s*[\'\"]([^\'\"]+)[\'\"]", _code))
        for _tf in _tfs:
            if _tf and str(_tf).upper() != str(req.timeframe).upper():
                try:
                    _extra[str(_tf)] = get_adapter(req.account_id).candles(_sym, str(_tf), 5000)
                except Exception:
                    pass  # Leave missing - V1 raises with clear HTF error
    except Exception:
        pass
    try:
        out = run_seelang(req.code or SEELANG_EXAMPLE, candles_data, extra_candles=_extra if _extra else None, inputs_override=req.inputs_override, is_live=bool(getattr(req, "is_live", False)))
        # FIX: was only returning plots/shapes/zones - frontend never saw tables/hlines/labels/boxes/lines/strategy.
        # HOMMA_MINI has 0 plots (table+labels only) so it showed "(0 lines)" and nothing drew.
        return {"ok": True, "plots": out.get("plots", {}), "shapes": out.get("shapes", []), "zones": out.get("zones", []),
                "tables": out.get("tables", []), "hlines": out.get("hlines", []), "bg": out.get("bg", []), "barcolors": out.get("barcolors", []),
                "labels": out.get("labels", []), "alerts": out.get("alerts", []), "inputs": out.get("inputs", []),
                "strategy": out.get("strategy", {}), "trades": out.get("trades", []),
                "label_objs": out.get("label_objs", []), "line_objs": out.get("line_objs", []), "box_objs": out.get("box_objs", []),
                "table_objs": out.get("table_objs", []), "strat_cfg": out.get("strat_cfg", {}), "candles": len(candles_data),
                "warnings": out.get("warnings", []), "seelang_version": out.get("seelang_version", 1)}
    except Exception as e:
        return {"ok": False, "error": str(e)}

@app.post("/indicators/seelang-save")
def seelang_save(req: SeeReq):
    # FIX: thread-safe save to file + DB, never uses global DB object across threads
    try:
        cat = getattr(req, 'category', 'My Scripts') or 'My Scripts'
        save_script(req.name, req.code, cat)
        return {"ok": True, "name": req.name, "saved_to": "scripts folder + DB"}
    except Exception as e: return {"ok": False, "error": str(e)}

@app.post("/indicators/seelang-delete")
def seelang_delete(req: SeeReq):
    try:
        delete_script(req.name)
        return {"ok": True, "name": req.name}
    except Exception as e: return {"ok": False, "error": str(e)}

@app.get("/indicators/seelang-list")
def seelang_list():
    # FIX: list from files + DB, thread-safe, no global DB
    try:
        return list_scripts()
    except Exception as e:
        return {"ok": False, "error": str(e)}

@app.websocket("/ws/stream")
async def ws_stream(ws: WebSocket):
    # v5 N6 + #26: WS was NOT behind CORS or token middleware - any local page could read tick+positions.
    # Now: Origin check + token check (?token= or subprotocol). Tauri has no Origin, allowed. Browser must be localhost allowlist.
    _origin = ws.headers.get("origin", "")
    if _origin:
        # v6 fix: startswith() accepted http://localhost.attacker.com - exact host+port match only.
        try:
            _po = urlparse(_origin); _ph, _pp = _po.hostname, _po.port
        except Exception:
            _ph, _pp, _po = None, None, None
        _ok_origin = (
            (_po is not None and _po.scheme in ("http", "https") and _ph in ("localhost", "127.0.0.1") and _pp in (None, 8000, 5173, 5174, 3000, 8080, 5500))
            or (_po is not None and _po.scheme == "tauri" and _ph == "localhost")
            or (_po is not None and _po.scheme in ("http", "https") and _ph == "tauri.localhost")
        )
        if not _ok_origin:
            await ws.close(code=1008)
            return
    if API_TOKEN:
        _qp0 = ws.query_params
        _tok = _qp0.get("token", "") or ws.headers.get("x-chartsee-token", "")
        if _tok != API_TOKEN:
            await ws.close(code=1008)
            return
    await ws.accept()
    _qp = ws.query_params
    _account = _normalize_account(_qp.get("account_id", "xm"))
    _syms = [s.strip().upper() for s in (_qp.get("symbols", "") or _qp.get("symbol", "XAUUSD")).split(",") if s.strip()]
    if not _syms:
        _syms = ["XAUUSD"]
    def _fetch_tick(_acct, _sym):
        # v7: EA tick first (fresh = <1.5s, no MT5 call). EA off -> MT5 poll as before.
        # v5 N2: blocking MT5 in to_thread, not on event loop
        try:
            _ea = _ea_tick_for(_acct, _sym)
            if _ea is not None:
                return {"ok": True, "tick": _ea}
            _rs = resolve_symbol(_sym, _acct)
            # v6 CRITICAL: allow_switch=False - WS is background polling. If terminal is on the other broker,
            # do NOT shutdown/reconnect it (that would break the other broker\'s live order). Return error instead.
            _mt = get_adapter(_acct, allow_switch=False).tick(_rs)
            if isinstance(_mt, dict):
                _mt["source"] = "mt5_poll"
            return {"ok": True, "tick": _mt}
        except RuntimeError as _re:
            return {"ok": False, "error": f"Terminal is on another account - {_re}"}
        except Exception as e:
            return {"ok": False, "error": str(e)}
    def _fetch_positions(_acct):
        try:
            return get_adapter(_acct, allow_switch=False).positions()
        except RuntimeError as _re:
            return {"error": f"Terminal is on another account - {_re}"}
        except Exception as e:
            return {"error": str(e)}
    try:
        while True:
            try:
                _msg = await asyncio.wait_for(ws.receive_text(), timeout=0.1)
                try:
                    _j = json.loads(_msg)
                    if _j.get("type") == "subscribe":
                        _account = _normalize_account(_j.get("account_id", _account))
                        _new = [str(s).strip().upper() for s in (_j.get("symbols") or [_j.get("symbol", "XAUUSD")]) if str(s).strip()]
                        if _new:
                            _syms = _new
                except Exception:
                    pass
            except asyncio.TimeoutError:
                pass
            except WebSocketDisconnect:
                break
            for _s in _syms:
                _r = await asyncio.to_thread(_fetch_tick, _account, _s)
                if _r.get("ok"):
                    await ws.send_text(json.dumps({"type": "tick", "symbol": _s, "account_id": _account, "data": _r["tick"]}))
                else:
                    await ws.send_text(json.dumps({"type": "error", "symbol": _s, "error": _r.get("error")}))
            try:
                _pos = await asyncio.to_thread(_fetch_positions, _account)
                await ws.send_text(json.dumps({"type": "positions", "account_id": _account, "data": _pos}))
            except Exception:
                pass
            # v7: EA live -> 0.1s loop (cache reads are cheap, ticks reach browser at ~10/sec).
            # EA off -> 0.5s loop (v6 MT5 poll rate, no extra MT5 load).
            _ea_active = any(_ea_tick_for(_account, _s) is not None for _s in _syms)
            await asyncio.sleep(0.1 if _ea_active else 0.5)
    except WebSocketDisconnect:
        pass


@app.get("/favicon.ico")
def favicon():
    # Browser auto-requests /favicon.ico on every load. No file -> 404 in console, harmless but noisy.
    # Return 204 so console stays clean. No file needed.
    from fastapi.responses import Response as _Resp
    return _Resp(status_code=204)

# Serve the frontend from the backend too. This makes `tauri dev` (devUrl
# http://127.0.0.1:8000) work and lets you open the UI in a browser.
_frontend_dir = pathlib.Path(__file__).resolve().parent.parent / "frontend"
if _frontend_dir.exists():
    try:
        from fastapi.staticfiles import StaticFiles
        app.mount("/", StaticFiles(directory=str(_frontend_dir), html=True), name="frontend")
    except Exception as _e:
        print(f"[ChartSee] Frontend mount skipped: {_e}", flush=True)


if __name__ == "__main__":
    import uvicorn, sys
    host = "127.0.0.1"
    port = 8000
    args = sys.argv[1:]
    for i, a in enumerate(args):
        if a == "--host" and i+1 < len(args):
            host = args[i+1]
        if a == "--port" and i+1 < len(args):
            try: port = int(args[i+1])
            except: pass
    print(f"[ChartSee backend] Starting on http://{host}:{port} MODE={MODE}", flush=True)
    uvicorn.run(app, host=host, port=port)