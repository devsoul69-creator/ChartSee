# ChartSee P0 - Encrypted broker credential store.
# DPAPI (Windows) - the file can only be decrypted by the same Windows user
# on the same machine. NEVER falls back to plaintext: if decryption fails,
# the backend starts with an empty account list and the UI tells the user
# to re-add logins. Reinstall Windows / change user -> re-add logins.
import ctypes, json, os, pathlib, threading
from ctypes import wintypes

_APPDATA = pathlib.Path(os.getenv("APPDATA", "")) or pathlib.Path.home() / "AppData" / "Roaming"
ACCOUNTS_DIR = _APPDATA / "ChartSee"
ACCOUNTS_FILE = ACCOUNTS_DIR / "accounts.json"
_LOCK = threading.Lock()

# In-memory accounts, keyed by id. main.py imports this dict and uses it
# exactly like the old config.ACCOUNTS. Always mutated in place, never
# rebound, so every importer sees updates.
ACCOUNTS = {}
STORE_ERROR = None  # set if the store file exists but cannot be decrypted

class _DataBlob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

def _dpapi_encrypt(data: bytes) -> bytes:
    if os.name != "nt":
        raise RuntimeError("DPAPI requires Windows")
    crypt32, kernel32 = ctypes.windll.crypt32, ctypes.windll.kernel32
    blob_in = _DataBlob(len(data), ctypes.create_string_buffer(data, len(data)))
    blob_out = _DataBlob()
    if not crypt32.CryptProtectData(ctypes.byref(blob_in), None, None, None, None, 0, ctypes.byref(blob_out)):
        raise OSError("CryptProtectData failed")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        kernel32.LocalFree(blob_out.pbData)

def _dpapi_decrypt(blob: bytes) -> bytes:
    if os.name != "nt":
        raise RuntimeError("DPAPI requires Windows")
    crypt32, kernel32 = ctypes.windll.crypt32, ctypes.windll.kernel32
    blob_in = _DataBlob(len(blob), ctypes.create_string_buffer(blob, len(blob)))
    blob_out = _DataBlob()
    if not crypt32.CryptUnprotectData(ctypes.byref(blob_in), None, None, None, None, 0, ctypes.byref(blob_out)):
        raise OSError("CryptUnprotectData failed - wrong Windows user/profile, or file corrupted")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        kernel32.LocalFree(blob_out.pbData)

def _read_store_raw():
    """Decrypted store dict, None if no file, or {"_error": ...} if decrypt/parse failed."""
    try:
        blob = ACCOUNTS_FILE.read_bytes()
    except FileNotFoundError:
        return None
    except Exception as e:
        return {"_error": str(e)}
    try:
        return json.loads(_dpapi_decrypt(blob).decode("utf-8"))
    except Exception as e:
        return {"_error": str(e)}

def load_store():
    """(Re)populate ACCOUNTS from disk. True / False (no file) / 'decrypt_failed'."""
    global STORE_ERROR
    with _LOCK:
        raw = _read_store_raw()
        if raw is None:
            STORE_ERROR = None
            return False
        if raw.get("_error"):
            STORE_ERROR = raw["_error"]
            ACCOUNTS.clear()
            return "decrypt_failed"
        STORE_ERROR = None
        ACCOUNTS.clear()
        for a in raw.get("accounts", []):
            if a.get("id"):
                ACCOUNTS[a["id"]] = a
        return True

def save_store(live_pin=None):
    """Encrypt + write current ACCOUNTS + live_pin. Preserves the existing PIN unless one is passed."""
    with _LOCK:
        if live_pin is None:
            live_pin = get_live_pin()
        payload = {"version": 1, "accounts": [dict(v) for v in ACCOUNTS.values()], "live_pin": live_pin or ""}
        ACCOUNTS_DIR.mkdir(parents=True, exist_ok=True)
        ACCOUNTS_FILE.write_bytes(_dpapi_encrypt(json.dumps(payload).encode("utf-8")))

def get_live_pin():
    """Fresh PIN from the store (or .env fallback if no store yet). Request-time, never cached."""
    raw = _read_store_raw()
    if raw and not raw.get("_error"):
        return raw.get("live_pin", "") or ""
    return os.getenv("LIVE_PIN", "") or ""

def upsert_account(acct: dict):
    _id = (acct.get("id") or "").strip().lower()
    if not _id:
        raise ValueError("account id required")
    ACCOUNTS[_id] = {"id": _id, "label": acct.get("label") or _id, "login": int(acct.get("login") or 0),
                     "password": acct.get("password") or "", "server": acct.get("server") or "",
                     "path": acct.get("path") or ""}
    save_store()
    return ACCOUNTS[_id]

def remove_account(account_id: str):
    _id = (account_id or "").strip().lower()
    if _id not in ACCOUNTS:
        return False
    del ACCOUNTS[_id]
    save_store()
    return True

def _parse_dotenv(path: pathlib.Path):
    out = {}
    try:
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    except FileNotFoundError:
        pass
    return out

def migrate_from_env():
    """One-time migration: .env (XM_*/HFM_*/LIVE_PIN) -> encrypted accounts.json. Returns accounts migrated."""
    if ACCOUNTS_FILE.exists():
        return 0
    _here = pathlib.Path(__file__).resolve().parent
    env = {}
    for p in [_here.parent / ".env", _here / ".env", ACCOUNTS_DIR / ".env", pathlib.Path.cwd() / ".env"]:
        env.update(_parse_dotenv(p))
    for k in ("XM_LOGIN", "XM_PASSWORD", "XM_SERVER", "XM_MT5_PATH", "HFM_LOGIN", "HFM_PASSWORD",
              "HFM_SERVER", "HFM_MT5_PATH", "MT5_LOGIN", "MT5_PASSWORD", "MT5_SERVER", "LIVE_PIN"):
        if os.getenv(k):
            env[k] = os.getenv(k)
    migrated = 0
    def _acct(prefix, fallback_prefix, _id, label):
        try:
            login = int(env.get(prefix + "_LOGIN", env.get(fallback_prefix + "_LOGIN", "0") or "0") or 0)
        except ValueError:
            login = 0
        if not login:
            return None
        return {"id": _id, "label": label, "login": login,
                "password": env.get(prefix + "_PASSWORD", env.get(fallback_prefix + "_PASSWORD", "") or "") or "",
                "server": env.get(prefix + "_SERVER", env.get(fallback_prefix + "_SERVER", "") or "") or "",
                "path": env.get(prefix + "_MT5_PATH", "") or ""}
    for args in [("XM", "MT5", "xm", "XMGlobal"), ("HFM", "HFM", "hfm", "HFM")]:
        a = _acct(*args)
        if a:
            ACCOUNTS[a["id"]] = a
            migrated += 1
    if migrated:
        # Old config default was LIVE_PIN=1234 - preserve it so migration never locks you out.
        save_store(live_pin=env.get("LIVE_PIN", "") or "1234")
    return migrated

# Load at import (best-effort). Missing file -> ACCOUNTS stays empty and
# migrate_from_env() fills it on first startup.
try:
    load_store()
except Exception:
    pass
