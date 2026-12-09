import sqlite3, pathlib, os, tempfile, threading, json
_lock = threading.Lock()
def writable_db_path(explicit=None):
    candidates=[]
    if explicit: candidates.append(pathlib.Path(explicit))
    if os.getenv("DB_PATH"): candidates.append(pathlib.Path(os.getenv("DB_PATH")))
    appdata=os.getenv("APPDATA") or os.getenv("LOCALAPPDATA")
    if appdata: candidates.append(pathlib.Path(appdata)/"ChartSee"/"data"/"terminal.db")
    candidates.append(pathlib.Path.home()/"ChartSee"/"data"/"terminal.db")
    candidates.append(pathlib.Path(tempfile.gettempdir())/"ChartSee"/"terminal.db")
    candidates.append(pathlib.Path("./data/terminal.db"))
    for p in candidates:
        try:
            p.parent.mkdir(parents=True, exist_ok=True)
            test=p.parent/".wtest"; test.write_text("ok"); test.unlink(); return str(p)
        except Exception: continue
    return str(candidates[1]) if len(candidates)>1 else "./data/terminal.db"

def scripts_dir():
    appdata=os.getenv("APPDATA") or os.getenv("LOCALAPPDATA")
    base=pathlib.Path(appdata)/"ChartSee"/"scripts" if appdata else pathlib.Path.home()/"ChartSee"/"scripts"
    base.mkdir(parents=True, exist_ok=True)
    return base

def _safe_name(name):
    return (name or "Untitled").replace("/", "_").replace("\\", "_")

def _ensure_custom_indicators(con):
    """CREATE if missing, and migrate old DBs that predate the category column."""
    con.execute("CREATE TABLE IF NOT EXISTS custom_indicators(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, code TEXT, category TEXT DEFAULT 'My Scripts', created_at INTEGER)")
    cols = [r[1] for r in con.execute("PRAGMA table_info(custom_indicators)").fetchall()]
    if "category" not in cols:
        con.execute("ALTER TABLE custom_indicators ADD COLUMN category TEXT DEFAULT 'My Scripts'")
        con.commit()

def init_db(path=None):
    real=writable_db_path(path)
    try:
        # FIX: check_same_thread=False + lock - FastAPI uses different threads per request
        con=sqlite3.connect(real, check_same_thread=False)
        con.execute("CREATE TABLE IF NOT EXISTS candles(symbol TEXT, timeframe TEXT, time INTEGER, open REAL, high REAL, low REAL, close REAL, volume INTEGER, PRIMARY KEY(symbol,timeframe,time))")
        con.execute("CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT, side TEXT, entry REAL, exit_price REAL, pnl REAL, setup TEXT, session TEXT, note TEXT, created_at INTEGER)")
        con.execute("CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT, condition_json TEXT, action_json TEXT, is_active INTEGER DEFAULT 1)")
        _ensure_custom_indicators(con)
        con.commit()
        print(f"[ChartSee] DB at {real}", flush=True)
        return con
    except Exception as e:
        print(f"[ChartSee] DB init failed ({e}) - in-memory", flush=True)
        con=sqlite3.connect(":memory:", check_same_thread=False)
        con.execute("CREATE TABLE IF NOT EXISTS custom_indicators(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, code TEXT, category TEXT DEFAULT 'My Scripts', created_at INTEGER)")
        return con

def db_lock():
    return _lock

# Thread-safe helpers - open fresh connection per call, never reuse global DB across threads
def save_script(name, code, category="My Scripts"):
    # 1) File: %APPDATA%/ChartSee/scripts/<name>.see - portable, survives DB issues, easy to share
    try:
        f=scripts_dir() / f"{_safe_name(name)}.see"
        f.write_text(code, encoding="utf-8")
    except Exception as e:
        print(f"[ChartSee] File save failed {e}", flush=True)
    # 2) DB for fast list
    try:
        import time as _t
        con=sqlite3.connect(writable_db_path(), check_same_thread=False, timeout=10)
        with _lock:
            _ensure_custom_indicators(con)
            con.execute("INSERT OR REPLACE INTO custom_indicators(name, code, category, created_at) VALUES(?,?,?,?)", (name, code, category, int(_t.time())))
            con.commit(); con.close()
        return True
    except Exception as e:
        print(f"[ChartSee] DB save failed {e} - file still saved", flush=True)
        return True  # file saved is enough

def list_scripts():
    out={}  # name -> {name, code, category, source}
    # Files first (source of truth)
    try:
        for f in scripts_dir().glob("*.see"):
            try: out[f.stem]={"name": f.stem, "code": f.read_text(encoding="utf-8"), "category": "My Scripts", "source": "file"}
            except Exception: pass
    except Exception: pass
    # DB merges (may have older)
    try:
        con=sqlite3.connect(writable_db_path(), check_same_thread=False, timeout=10)
        with _lock:
            _ensure_custom_indicators(con)
            rows=con.execute("SELECT name, code, category FROM custom_indicators").fetchall()
            con.close()
        for name, code, cat in rows:
            if name in out:
                # File is the source of truth for code, but DB keeps the category.
                out[name]["category"] = cat or out[name].get("category") or "My Scripts"
            else:
                out[name]={"name": name, "code": code, "category": cat or "My Scripts", "source": "db"}
    except Exception as e:
        print(f"[ChartSee] list_scripts DB failed {e}", flush=True)
    return list(out.values())

def delete_script(name):
    try:
        f=scripts_dir() / f"{_safe_name(name)}.see"
        if f.exists(): f.unlink()
    except Exception: pass
    try:
        con=sqlite3.connect(writable_db_path(), check_same_thread=False, timeout=10)
        with _lock:
            con.execute("DELETE FROM custom_indicators WHERE name=?", (name,)); con.commit(); con.close()
    except Exception: pass
    return True
