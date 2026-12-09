# Risk Engine - Server side, cannot be bypassed by frontend

def pip_size(symbol=""):
    """Approximate pip/point size used for SL/TP distance."""
    s = (symbol or "").upper()
    if "XAU" in s or "GOLD" in s:
        return 0.1
    if "JPY" in s:
        return 0.01
    if any(k in s for k in ("BTC", "ETH", "SOL", "XRP", "US30", "USTEC", "NAS")):
        return 1.0
    return 0.0001

def pip_value_per_lot(symbol=""):
    """Approximate USD value of one pip for one standard lot."""
    s = (symbol or "").upper()
    if "XAU" in s or "GOLD" in s:
        return 10.0
    if "JPY" in s:
        return 6.7  # approximate at USDJPY ~150; good enough for lot sizing
    if any(k in s for k in ("BTC", "ETH", "SOL", "XRP", "US30", "USTEC", "NAS")):
        return 1.0
    return 10.0

def contract_multiplier(symbol=""):
    """Units of the underlying moved by 1.0 price unit, for paper P/L."""
    s = (symbol or "").upper()
    if "XAU" in s or "GOLD" in s:
        return 100.0
    if "JPY" in s:
        return 100000.0
    if any(k in s for k in ("BTC", "ETH", "SOL", "XRP", "US30", "USTEC", "NAS")):
        return 1.0
    return 100000.0

def calc_lot(balance, risk_pct, sl_pips, max_lot=5.0, min_lot=0.01, symbol=""):
    risk_money = balance * (risk_pct / 100.0)
    if sl_pips <= 0:
        return {"lot": min_lot, "risk_money": risk_money, "error": "SL must be > 0"}
    loss_per_lot = sl_pips * pip_value_per_lot(symbol)
    lot = risk_money / loss_per_lot if loss_per_lot else min_lot
    lot = max(min_lot, min(max_lot, round(lot, 2)))
    return {"lot": lot, "risk_money": round(risk_money, 2), "loss_per_lot": loss_per_lot, "actual_risk": round(lot * loss_per_lot, 2)}

def check_gates(state, new_order=None):
    if state.get("kill_switch"):
        return {"ok": False, "reason": "Kill switch active"}
    if state.get("mode") == "live" and not state.get("live_unlocked"):
        return {"ok": False, "reason": "Live locked - enter LIVE_PIN to unlock"}
    if state.get("daily_loss", 0) <= -abs(state.get("daily_loss_limit", 200)):
        return {"ok": False, "reason": "Daily loss limit hit"}
    if state.get("trades_today", 0) >= state.get("max_trades", 10):
        return {"ok": False, "reason": "Max trades today hit"}
    return {"ok": True}

def tp_levels(entry, sl, side, tp1_pips=60.0, tp2_pips=80.0, pip=0.1, tp3_rr=2.0):
    """TP1/TP2 are fixed pip targets (user: 60 / 80). TP3 stays a 2R level."""
    risk = abs(entry - sl)
    d = 1.0 if side == "BUY" else -1.0
    tp1 = entry + d * tp1_pips * pip
    tp2 = entry + d * tp2_pips * pip
    # TP3 must never sit between TP1 and TP2.
    tp3_dist = max(risk * tp3_rr, tp2_pips * pip) if risk else (tp2_pips * pip)
    tp3 = entry + d * tp3_dist
    return {"TP1": round(tp1, 5), "TP2": round(tp2, 5), "TP3": round(tp3, 5), "risk": round(risk, 5)}
