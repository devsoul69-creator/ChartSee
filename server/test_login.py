# ChartSee P2.1 - isolated MT5 login test. Runs as a SUBPROCESS so it never
# disturbs the main backend's MT5 connection (the main backend restores the
# original account after the test). Reads JSON from stdin (password via stdin,
# never argv, so it does not appear in the process list). Prints ONE JSON line to stdout.
# v2 (2026-12-09): empty path no longer blindly attaches to "whatever terminal Python finds".
# With 2 brokers (XM + HFM) that picks the wrong terminal and Verify fails with a
# generic error. Now: saved path first, then scan Program Files for a terminal whose
# company matches the wanted broker. Never returns an empty error string.
import sys, json, pathlib

def _broker_of(text):
    t = (text or "").lower()
    if "hfmarkets" in t or "hfm" in t or "hf markets" in t: return "HFM"
    if "xmglobal" in t or "trading point" in t or " xm" in t or t.startswith("xm"): return "XM"
    return ""

def _fail(msg, extra=None):
    # Never return an empty error - the frontend falls back to "verify failed" and hides the cause.
    if not msg or not str(msg).strip():
        msg = "Verify failed with empty error - see extra for details"
    out = {"ok": False, "error": str(msg)}
    if extra:
        out.update(extra)
    print(json.dumps(out)); return

def _scan_terminals():
    found = []; seen = set()
    for base in ["C:/Program Files", "C:/Program Files (x86)"]:
        try:
            p = pathlib.Path(base)
            if p.exists():
                for term in p.glob("*/terminal64.exe"):
                    s = str(term)
                    if s not in seen:
                        seen.add(s); found.append(s)
        except Exception:
            pass
    return found

def main():
    try:
        req = json.load(sys.stdin)
    except Exception as e:
        _fail(f"bad input: {e}"); return
    login, password, server, path = req.get("login"), req.get("password"), req.get("server"), req.get("path") or ""
    login = login or 0
    if not login or not password or not server:
        _fail("login, password and server are required", {"login": login, "server": server}); return
    try:
        import MetaTrader5 as mt5
    except ImportError:
        _fail("MetaTrader5 Python package not installed"); return
    want = _broker_of(server)
    # Candidate terminals in order: saved path first, then scan for matching broker.
    candidates = []
    if path:
        candidates.append(path)
    # If path is empty, we must find the RIGHT broker terminal, not just any terminal.
    # Scan all terminals and try each one until company matches want (or until we run out).
    scanned = _scan_terminals()
    for s in scanned:
        if s not in candidates:
            candidates.append(s)
    # Last resort: bare initialize() with no path (attaches to running terminal).
    # Only used if no candidate worked - kept for single-terminal setups.
    last_err = None
    tried = []
    company = ""
    term_path = path or ""
    ok = False
    for cand in candidates:
        tried.append(cand)
        try:
            ok = mt5.initialize(path=cand)
        except Exception as e:
            last_err = str(e) or repr(e); ok = False
        if not ok:
            try:
                last_err = str(mt5.last_error())
            except Exception:
                pass
            try: mt5.shutdown()
            except Exception: pass
            continue
        # We attached to this terminal - is it the right broker?
        try:
            ti = mt5.terminal_info()
            if ti is not None:
                company = getattr(ti, "company", "") or ""
                term_path = getattr(ti, "path", "") or cand
        except Exception:
            pass
        got = _broker_of(company)
        if want and got and want != got:
            # Wrong broker terminal - shut down and try next candidate.
            try: mt5.shutdown()
            except Exception: pass
            ok = False
            last_err = f"terminal belongs to {company} ({term_path}), not {want}"
            continue
        # Right broker (or company unknown, accept it) - stop scanning.
        break
    if not ok:
        # Try bare initialize() once as last resort (running terminal, no path).
        try:
            ok = mt5.initialize()
            if ok:
                try:
                    ti = mt5.terminal_info()
                    if ti is not None:
                        company = getattr(ti, "company", "") or ""
                        term_path = getattr(ti, "path", "") or term_path
                except Exception:
                    pass
                tried.append("(running terminal, no path)")
        except Exception as e:
            last_err = str(e) or repr(e); ok = False
    if not ok:
        _fail(f"MT5 initialize failed: {last_err or mt5.last_error()}. Tried: {tried}. Saved path was: {path or '(empty - no path saved)'} - click Detect terminals, pick C:\\Program Files\\XM MT5\\terminal64.exe for XM, Save, then Verify again. Found terminals: {scanned}",
              {"terminal_path": term_path, "tried": tried, "found_terminals": scanned, "saved_path": path, "server": server})
        return
    # Company check again after final attach (covers the bare-initialize path).
    got = _broker_of(company)
    if want and got and want != got:
        _fail(f"Terminal mismatch: this terminal belongs to {company} ({term_path}) but server {server} is for {want}. Use the {want} terminal - click Detect terminals and pick the {want} one, Save, then Verify again.",
              {"terminal_company": company, "terminal_path": term_path, "server": server})
        try: mt5.shutdown()
        except Exception: pass
        return
    try:
        if not mt5.login(login=int(login), password=str(password), server=str(server)):
            err = mt5.last_error()
            _fail(f"Login failed: {err}. Terminal: {company or 'unknown'} ({term_path}) - server tried: {server} - login tried: {login}. The server rejected the login, so the password, the server name, or the terminal is wrong. Check the server in MT5 > File > Login to Trade Account (it must match exactly), and confirm the terminal above is the {want or 'right broker'} one. If your MT5 path is empty in ChartSee, Save the real path first: C:\\Program Files\\XM MT5\\terminal64.exe",
                  {"terminal_company": company, "terminal_path": term_path, "server": server, "login": login, "last_error": str(err)})
            return
        info = mt5.account_info()
        if info is None:
            _fail("Login ok but account_info() returned None", {"terminal_company": company, "terminal_path": term_path}); return
        tm = int(getattr(info, "trade_mode", 2))
        print(json.dumps({"ok": True, "login": info.login, "server": server,
                          "balance": info.balance, "equity": info.equity,
                          "currency": info.currency, "leverage": info.leverage,
                          "trade_mode": tm, "trade_mode_label": {0: "demo", 1: "contest", 2: "real"}.get(tm, "unknown"),
                          "terminal_company": company, "terminal_path": term_path}))
    except Exception as e:
        _msg = str(e) or repr(e) or "unknown exception in test_login"
        _fail(f"Verify exception: {_msg} - terminal: {company} ({term_path}) - server: {server} - login: {login}",
              {"terminal_company": company, "terminal_path": term_path, "server": server, "login": login})
    finally:
        try: mt5.shutdown()
        except Exception: pass
if __name__ == "__main__":
    main()
