# Simple Backtest + Replay Engine
def backtest_simple(candles, fast=9, slow=21):
    from .indicators import ema
    f = ema(candles, fast)
    s = ema(candles, slow)
    trades = []
    pos = None
    balance = 10000
    equity = [10000]
    for i in range(1, len(candles)):
        price = candles[i]["close"]
        if pos is None and f[i] > s[i] and f[i - 1] <= s[i - 1]:
            pos = {"entry": price, "time": candles[i]["time"]}
        elif pos is not None and f[i] < s[i]:
            pnl = (price - pos["entry"]) * 10 * 0.05
            balance += pnl
            trades.append({"entry": pos["entry"], "exit": price, "pnl": round(pnl, 2), "side": "BUY"})
            pos = None
        equity.append(balance)
    wins = sum(1 for t in trades if t["pnl"] > 0)
    return {"trades": trades, "total": len(trades), "win_rate": (wins / len(trades) * 100 if trades else 0), "final_balance": round(balance, 2), "equity": equity}
