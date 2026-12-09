# Indicator Registry - Unlimited by design
# Every indicator is a function(candles, inputs) -> plots. No cap.

def ema(candles, period=20):
    closes = [c["close"] for c in candles]
    out = []
    k = 2 / (period + 1)
    e = None
    for c in closes:
        e = c if e is None else c * k + e * (1 - k)
        out.append(e)
    return out

def _rma(values, period=14):
    out = [None] * len(values)
    if not values:
        return out
    if len(values) > 1:
        out[0] = values[0]
        k = 1 / (period + 1)
        for i in range(1, len(values)):
            out[i] = values[i] * k + out[i - 1] * (1 - k)
    return out

def rsi(candles, period=14):
    closes = [c["close"] for c in candles]
    out = [50] * len(closes)
    for i in range(period, len(closes)):
        gains = []
        losses = []
        for j in range(i - period + 1, i + 1):
            d = closes[j] - closes[j - 1]
            gains.append(max(d, 0))
            losses.append(max(-d, 0))
        avg_g = sum(gains) / period
        avg_l = sum(losses) / period
        if i == period:
            avg_g = sum(gains) / period
            avg_l = sum(losses) / period
        else:
            avg_g = (avg_g * (period - 1) + gains[-1]) / period
            avg_l = (avg_l * (period - 1) + losses[-1]) / period
        rs = avg_g / avg_l if avg_l else 100
        out[i] = 100 - (100 / (1 + rs))
    return out

def atr(candles, period=14):
    tr = []
    for i, c in enumerate(candles):
        if i == 0:
            tr.append(c["high"] - c["low"])
        else:
            tr.append(max(c["high"] - c["low"], abs(c["high"] - candles[i - 1]["close"]), abs(c["low"] - candles[i - 1]["close"])))
    out = []
    for i in range(len(tr)):
        out.append(sum(tr[max(0, i - period + 1):i + 1]) / min(period, i + 1))
    return out


def detect_bos_choch(candles):
    events = []
    for i in range(2, len(candles) - 1):
        if candles[i]["high"] > candles[i - 1]["high"] and candles[i]["high"] > candles[i + 1]["high"]:
            events.append({"time": candles[i]["time"], "type": "SwingHigh", "price": candles[i]["high"]})
        if candles[i]["low"] < candles[i - 1]["low"] and candles[i]["low"] < candles[i + 1]["low"]:
            events.append({"time": candles[i]["time"], "type": "SwingLow", "price": candles[i]["low"]})
    return events

def detect_fvg(candles):
    fvgs = []
    for i in range(1, len(candles) - 1):
        prev, cur, nxt = candles[i - 1], candles[i], candles[i + 1]
        if nxt["low"] > prev["high"]:
            fvgs.append({"time": cur["time"], "type": "BullishFVG", "top": nxt["low"], "bottom": prev["high"]})
        if nxt["high"] < prev["low"]:
            fvgs.append({"time": cur["time"], "type": "BearishFVG", "top": prev["low"], "bottom": nxt["high"]})
    return fvgs

REGISTRY = {
    "EMA": {"fn": ema, "inputs": {"period": 20}, "pane": "overlay"},
    "RSI": {"fn": rsi, "inputs": {"period": 14}, "pane": "separate"},
    "ATR": {"fn": atr, "inputs": {"period": 14}, "pane": "separate"},
    "SMC_BOS": {"fn": detect_bos_choch, "inputs": {}, "pane": "overlay"},
    "SMC_FVG": {"fn": detect_fvg, "inputs": {}, "pane": "overlay"},
}
