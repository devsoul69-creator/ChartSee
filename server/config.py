# ChartSee server/config.py - P0: NO broker credentials here.
# Broker logins + LIVE_PIN live in the DPAPI-encrypted store (server/accounts.py).
# MODE stays in .env (it is a mode, not a secret).
import os, pathlib
from dotenv import load_dotenv
# Find .env: CWD -> exe folder -> %APPDATA%/ChartSee/.env -> C:\chartsee\.env -> ~/ChartSee/.env
# Fixes HFM: installed backend in Program Files has no .env next to it, so it used login=0 before.
def _find_env():
    cands = [pathlib.Path.cwd() / ".env", pathlib.Path(__file__).resolve().parent.parent / ".env",
             pathlib.Path(os.getenv("APPDATA") or "") / "ChartSee" / ".env" if os.getenv("APPDATA") else None,
             pathlib.Path("C:/chartsee/.env"), pathlib.Path.home() / "ChartSee" / ".env", pathlib.Path.home() / ".chartsee" / ".env"]
    for c in cands:
        if c and c.exists():
            load_dotenv(c, override=False)
            print(f"[ChartSee] Loaded .env from {c}", flush=True)
            return str(c)
    load_dotenv()  # fallback: default search
    return None
_find_env()

try:
    from server.accounts import ACCOUNTS_FILE, get_live_pin
except ImportError:
    try:
        from .accounts import ACCOUNTS_FILE, get_live_pin
    except ImportError:
        from accounts import ACCOUNTS_FILE, get_live_pin

MODE = os.getenv("MODE", "demo")
# LIVE_PIN: main.py reads it fresh at request time via accounts.get_live_pin().
# This import-time value is only a fallback for code that reads config.LIVE_PIN.
try:
    LIVE_PIN = get_live_pin() or os.getenv("LIVE_PIN", "")
except Exception:
    LIVE_PIN = os.getenv("LIVE_PIN", "")

# DB_PATH: never default to ./data in Program Files (PermissionError). Use APPDATA.
def _default_db():
    if os.getenv("DB_PATH"):
        return os.getenv("DB_PATH")
    appdata = os.getenv("APPDATA") or os.getenv("LOCALAPPDATA")
    if appdata:
        return str(pathlib.Path(appdata) / "ChartSee" / "data" / "terminal.db")
    return str(pathlib.Path.home() / "ChartSee" / "data" / "terminal.db")
DB_PATH = _default_db()
# ACCOUNTS removed in P0 - import it from server.accounts, not from config.
