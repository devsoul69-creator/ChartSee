# ChartSee — Private Unlimited Charting Terminal

**ChartSee** is a private, unlimited charting + trading terminal for Windows / macOS / Android / iOS, built around **your local MetaTrader 5** — not TradingView, not a cloud chart.

You run it yourself. No indicator limit, no drawing limit, no chart limit, no alert limit, no paywall. Demo (paper) by default. Live only if you unlock it with a PIN.

> Private use for self, family, friends. Later open-source (MIT) if all goes well. Donations are genuine-only — no donate-to-unlock, no popup, no priority support.

> **Continuing development with another AI model:** read `AGENTS.md`, `HANDOFF.md`, `NEXT_TASKS.md`, and `AUDIT_TRADINGVIEW_GAP.md` first. They contain the current state, safety rules, exact next task, and test matrix.

---

## Why ChartSee?

| TradingView limit | ChartSee |
|---|---|
| 2 indicators (free), 5 charts, 1 alert | Unlimited indicators, unlimited charts, unlimited alerts |
| Pine Script v6, read-only scripts on free plan | **SeeLang** — your own language, `.see` files, fully editable, saved locally |
| Cloud, broker not connected | Local MT5 bridge — XMGlobal + HFM, real ticks from your broker |
| No order execution (or via broker widget) | Paper + Live order ticket, kill switch, risk calc |

---

## What it does — TradingView mapping

If you know TradingView, you already know ChartSee. Same 5 panels, different names:

### 1. Chart
- Candles: XAUUSD / GOLD#, SOLUSD#, BTCUSD#, EURUSD, etc. — broker real names resolved automatically (`BTCUSD` → `BTCUSD#` on XM, `XAUUSD` on HFM)
- **Per-broker symbol memory** — each broker remembers its own last symbol (XM → `GOLD#`, HFM → `XAUUSD`). Switching the Account dropdown restores that broker's symbol instead of keeping the other broker's name. After a load, the Symbol input updates to the broker's real name via `GET /resolve` (`XAUUSD -> GOLD# on XM`).
- **Symbol search** — type in **Search** in the top toolbar. Results appear in a dropdown under the input, headed with the current broker's name, from `GET /symbols?search=...&account_id=...` (that broker's terminal). If the broker's terminal is not connected, the dropdown shows the real error instead of "No match".
- Timeframes: MT5 native intervals plus synthetic ChartSee intervals such as 45m, 2D, 3D, 5D, 2W, 3W, 3M, 6M, and 12M (aggregated from the needed base timeframe, e.g. 45m from M15).
- Scroll = zoom, Drag = pan, Hover = crosshair + OHLC label
- Price axis (right), time axis (bottom), Premium/Discount 50% line
- Chart settings: background, grid, candle colors, and linear/log scale are applied and persist.
- Hide drawings, distinct Arrow Cursor/Arrow tool behavior, and Magnet Strong/Weak snapping are fixed.
- **Chart tabs: independent charts for different forex/crypto/stocks; add, switch, close, persist, and shift-click a watchlist symbol to open a new tab. Each tab maintains its own symbol, timeframe, indicators, drawings, view position, and chart settings.**
- **Infinite scroll left: initial load fetches 2000 bars; scrolling/panning past the left edge automatically fetches older bars in 1000-bar chunks via `from_time` parameter.**

### Brokers and symbol names

Different brokers name the same instrument differently. ChartSee keeps one **canonical** name and translates it per broker at the backend, never by guessing in the frontend.

| Canonical | XMGlobal | HFM |
|-----------|----------|-----|
| XAUUSD (gold) | `GOLD#` | `XAUUSD` |
| SOLUSD | `SOLUSD` / `SOLUSD#` | `SOLUSD` / `SOLUSD.pro` |
| EURUSD | `EURUSD` | `EURUSD` |

- **Backend `resolve_symbol(symbol, account_id)`** (`server/main.py`) is the single translator. Gold is a fixed map (`GOLD_SYMBOLS = {"xm": "GOLD#", "hfm": "XAUUSD"}`). Everything else goes through the adapter's suffix search (`#`, `.pro`, `m`, `.r`, `.a`, `.b`) against the broker's real symbol list. It never silently falls back to a wrong symbol — if the symbol is not on that broker it raises and the request fails with a clear error.
- **EA ticks** — the EA sends its broker symbol + account label. The backend maps broker → canonical (`_canonical_ea_symbol`) and caches per `(account, symbol)`. WS / HTTP / watchlist prefer a fresh EA tick (<1.5s), else fall back to MT5 poll.
- **Adding a broker** — add an entry to `ACCOUNTS` in `server/config.py` (login / server / path), add its gold name to `GOLD_SYMBOLS`, add an `<option>` to the `#account` dropdown in `Index.html`. No other file needs broker-specific code.

### 2. Indicators — How to Select / Unselect (READ THIS)

There are **3 entry points**. The dialog and left panel attach a SeeLang; the SMC checkboxes toggle built-in overlays (they do **not** appear in Attached SeeLangs).

**A. Indicators Dialog (TradingView style — RECOMMENDED)**
1. Click **Indicators** in top bar
2. Dialog opens: `Indicators, metrics, and strategies`
3. Left nav: `My Scripts` (your .see files) | `Favorites` | `Technicals` (Built-in) | `SMC` | `Community (soon)`
4. Search: type `EMA`, `RSI`, `MACD`, `Bollinger`
5. Click **＋ Add** → indicator appears on chart. Button becomes **✓ Added — click to remove**
6. Click **✓ Added** again → removed from chart

`Technicals` ships 8 presets (EMA, SMA, RSI, MACD, Bollinger, ATR, Stochastic, VWAP); `SMC` ships 4 overlays. `Favorites` is a placeholder for now.

**B. Left Panel — INDICATORS list**
- Same 5 registry built-ins: EMA, RSI, ATR, SMC_BOS, SMC_FVG
- Click **＋ Add** → adds. Click **✓ Added** → removes (the button is now a real toggle).

**C. SMC Overlays (checkboxes)**
- `FVG`, `Order Blocks`, `BOS/CHOCH`, `Premium/Discount`, `EMA 50/200`
- Tick = show, Untick = hide. This is the fastest way for SMC. These are overlays only — no Attached SeeLang entry is created.

**To Hide without removing:** In left panel `📎 Attached SeeLangs`, click **Hide** (eye). Click **Show** to bring it back.
**To Remove:** Click **✕ Detach** in Attached list, or **✓ Added** in dialog.
**To Edit:** In SeeLang panel → Library → **Load**, edit code, **▶ Run on Chart**.

**What each indicator does:**
- **EMA** — Overlay. EMA 50 (yellow) vs EMA 200 (blue). Price above both = uptrend. Cross = momentum shift.
- **RSI** — Real pane below the price chart. RSI 14, 0-100, with 30/70 guides. >70 overbought, <30 oversold. Divergence = reversal hint.
- **ATR** — Real pane below the price chart with its own auto-scaled axis. ATR 14 volatility. Bigger ATR = bigger SL. Used for SL 30-35 pips sizing.
- **MACD** — Real pane with MACD line, signal line, histogram, and 12/26/9 defaults.
- **Bollinger Bands** — Real upper/middle/lower bands, SMA20 ± 2 sigma.
- **VWAP** — Volume-weighted average price for intraday fair value.
- **SMC_BOS** — Overlay. Break of Structure / CHOCH labels. Break of prior high/low = trend continues/changes.
- **SMC_FVG** — Overlay. Fair Value Gap — shaded imbalance box. Price often returns to fill it.
- **Order Blocks** — Overlay. Buy Zone / Sell Zone from last swing.
- **Premium/Discount** — Overlay. 50% Equilibrium. Premium above, Discount below.

### 3. Drawing Tools — Left Rail
TradingView-style left rail, now in ChartSee (48px rail, grouped flyouts — click a group icon):

| Group | Common tools inside |
|---|---|
| 🖱️ Cursors | Cross, Dot, Arrow, Eraser, Demo |
| 📈 Trend | Trendline, Ray, Extended Line, Info Line, H/V/Cross line, Channels, Regression, Pitchfork |
| 🌀 Fib & Gann | Fib Retracement (0 / 23.6 / 38.2 / 50 / 61.8 / 78.6 / 100%), Extension, Channel, Wedge, Time Zone, Fan, Arcs, Gann |
| 📐 Patterns | Harmonic XABCD, Head & Shoulders, Triangle, Elliott Wave, Cycle |
| 📏 Forecast | Long/Short Position, Bars Pattern, Ghost Feed, Anchored VWAP, Volume Profile, Measure |
| 🔷 Shapes & Brush | Rectangle, Circle, Ellipse, Triangle, Polyline, Path, Arc, Brush, Highlighter, Arrow |
| 📝 Annotation | Text/Note, Price Note, Pin, Callout, Table, Emoji |
| ⚙️ Utilities | Measure, Zoom, Magnet+/Magnet, Keep Drawing, Lock, Hide Drawings, Hide Indicators, Remove All |

- Colour / width / line style / extend controls are under the rail.
- **Magnet** (`Magnet+` checkbox or Utilities) snaps placement and drag to the nearest candle OHLC — endpoints included.
- **Drawings are saved per tab** in browser storage: `chartsee_draw_{tabId}`.
- **Delete one drawing:** Double-click near it, or select it and press `Del`.
- **Delete all:** Utilities → **Remove All Drawings** (confirm).
- **Undo / Redo:** top toolbar or `Ctrl+Z` / `Ctrl+Y`.

### 4. SeeLang — Pine Editor equivalent
TradingView: `Pine Editor` → `Untitled script` → `Save` → `Add to chart` → `My Scripts` / `Open script...` → `Recently Used`

ChartSee: `✨ SeeLang` button → docked editor at bottom of chart

- **Save:** Type name (e.g. `My EMA Cross`) → choose category (`My Scripts` / `SMC` / `Trend` / `Examples`) → **💾 Save** → saved to:
  - File: `%APPDATA%\ChartSee\scripts\My EMA Cross.see`
  - DB: `%APPDATA%\ChartSee\data\terminal.db` → table `custom_indicators` (auto-migrates old DBs that lack the `category` column)
- **Library:** Top of right panel in SeeLang: `📚 My Scripts — Library (N saved)` → Search + Category (All / My Scripts / SMC / Trend / Examples) → `Load` (edit) / `Attach ▶` (show) / `🗑️` (delete file + DB)
- **Run:** **▶ Run on Chart** → auto-attaches, appears in left `📎 Attached SeeLangs`
- **Detach:** Left panel → **✕ Detach** (stays saved) or Library → **Attach ▶** to re-attach
- **Example / Docs:** Buttons load example and docs JSON
- **Import Old Script:** Converts old Pine-like code to SeeLang once. Idempotent — if code is already SeeLang, it says `Already SeeLang — no conversion needed` and does nothing. Do NOT click repeatedly (old bug added 9 duplicate headers, fixed).

SeeLang is **NOT Pine Script**. No `//@version`, no `indicator()`, no `ta.*`. It has its own `plot()` / `line()` / `mark()` drawing calls — same word, different language. Own syntax on purpose (legal/trademark). See `DOCUMENTATION.md` → SeeLang spec.

### 5. Watchlist
Top-left: `📈 Watchlist — live prices`
- XAUUSD, SOLUSD, BTCUSD, EURUSD, GBPUSD, USDJPY + broker real name (`SOLUSD#`)
- Live bid, updates every 15s, click row = open that chart
- If BTC shows <1000, it flags `⚠️ wrong price` (old bug: `resolve_symbol` returned SOLUSD# for BTCUSD — fixed, now only tries candidates from requested symbol)

### 6. Order Ticket
Click **📋 Order Ticket** → right sidebar (320px, hidden until clicked)
- Side: BUY / SELL
- Balance, Risk %, SL pips, Volume (auto if empty), TP1 60 / TP2 80 — these are real pip targets now, sent as `tp1_pips` / `tp2_pips` and converted by the backend (`TP3` remains a 2R level)
- PIN for LIVE. DEMO = Paper only, never touches MT5. The PIN field on the ticket unlocks live mode when it matches `LIVE_PIN`.
- Positions table below ticket: DEMO shows **paper positions** with live mark-to-market P/L (in-memory for the current backend session); LIVE shows real MT5 positions.
- Daily-loss and max-trades gates are enforced server-side and roll over at local midnight; `Reset` also clears them and re-locks live trading.

### 7. Log
Bottom bar: **📋 Log** → hidden by default, click to show 150px drawer, click again to hide. Latest message shows as one-line preview in bottom bar.

---

## Quick Start

### Prerequisites
- Windows 11, Python 3.10+, Node 18+, Rust (for Tauri), MetaTrader 5 installed (XM + HFM)
- MT5 terminals:
  - XM: `C:\Program Files\MetaTrader 5_A\terminal64.exe` — Login `169429913`, Server `XMGlobal-MT5 2`
  - HFM: `C:\Program Files\MetaTrader 5\terminal64.exe` — Login `198725490`, Server `HFMarketsGlobal-Live16`
  - Set `XM_MT5_PATH` / `HFM_MT5_PATH` in `.env` to whichever terminal you actually use

### 1. Backend (FastAPI)
```powershell
cd C:\ChartSee
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
# .env — NEVER share, NEVER commit
# MODE=demo, LIVE_PIN=1234, DB_PATH=./data/terminal.db (or %APPDATA%\ChartSee\data\terminal.db)
python -m server.main
# → http://127.0.0.1:8000/health  should say {"ok": true, "mode": "demo"}
# → http://127.0.0.1:8000/        serves the frontend directly (no separate server needed)
```

### 2. One-click dev test (no installer)

Double-click `ChartSee-Dev-Start.bat`. It checks Python/dependencies, stops old servers on ports 8000/5173, starts the backend, waits for `/health`, probes `/candles`, and opens the backend-served UI at `http://127.0.0.1:8000/`.

- You do **not** need a second static server — FastAPI serves `frontend/index.html` itself.
- If the backend cannot serve the UI, the script falls back to static port 5173. CORS now allows any `localhost` / `127.0.0.1` port, so manual Vite or `python -m http.server` tests work too.
- If the chart is blank, the launcher prints the `/candles` result and points at the backend window, `Connect MT5`, and symbol-name issues (`XAUUSD` vs `GOLD#`).

### 3. Frontend (Tauri installer)
```powershell
cd C:\ChartSee
powershell -ExecutionPolicy Bypass -File build-installer.ps1
# → builds the ChartSee installer (NSIS + MSI); launch the installed app afterwards
```

`tauri dev` loads `devUrl` `http://127.0.0.1:8000`, so the backend must already be running.

### 4. Use
- Connect MT5 → pick account (XM / HFM) → pick symbol (type any broker symbol, or search) → timeframe → add indicators → draw → order ticket (paper)
- Kill switch: `⛔ Kill` blocks all orders; `Reset` clears the kill switch, daily loss/max trades counters, paper positions, and re-locks live mode (`/safety/reset`)

---

## Project Layout

```
C:\ChartSee\
  server/
    main.py                  # FastAPI: /health, /connect, /account, /symbols, /resolve, /tick, /candles, /positions, /orders, /watchlist, /indicators/seelang-*
    config.py                # MODE, LIVE_PIN, ACCOUNTS (XM/HFM logins, paths)
    adapters/local_mt5.py    # Local MT5 bridge — symbol resolve, tick, candles, positions, order_send
    core/
      seelang.py           # SeeLang v1 — run_seelang(), pine_to_seelang(), docs, example
      indicators.py          # REGISTRY: EMA, RSI, ATR, SMC_BOS, SMC_FVG
      risk.py                # calc_lot, check_gates, tp_levels (TP1/TP2 pip targets), pip_size, contract_multiplier
      backtest.py            # backtest_simple()
    db/store.py              # SQLite + file storage — save_script(), list_scripts(), delete_script() — thread-safe, auto-migrates old DBs
  frontend/index.html        # Tauri frontend — chart canvas + RSI/ATR panes, watchlist, indicators dialog, drawing toolbar, SeeLang, order ticket
  src-tauri/                 # Tauri packaging: Cargo.toml, tauri.conf.json, main.rs, icons/
  src-tauri/tauri.conf.json  # productName ChartSee, identifier com.chartsee.desktop
  package.json               # npm package "private-terminal" (Tauri CLI only)
  ChartSee-Dev-Start.bat     # One-click dev launcher: deps, backend on 8000, health/candles probe, open UI
  build-installer.ps1        # Build .exe installer
  README.md                  # This file
  DOCUMENTATION.md           # Full docs — API, SeeLang spec, architecture, troubleshooting
  LICENSE                    # MIT
  TRADEMARK.md               # ChartSee is own brand, not TradingView / Pine Script
  DONATE.md / .github/FUNDING.yml  # Genuine-only donations, no unlock
```

---

## What Is Still Lacking (Honest Gap List)

Help wanted — these are the next improvements:

1. **Indicator settings dialog** — RSI/ATR now have real panes, but the period/length is fixed in the preset. Need an editable period/length panel.
2. **Multi-chart grid layout** — chart tabs are implemented for independent forex/crypto/stocks charts (add/switch/close/persist, shift-click watchlist). Full split-pane grid (2/4/8/16) remains future work.
3. **Manual drawing persistence in DB** — still in browser storage per tab. Need DB + sync across devices.
4. **Alerts server-side + Telegram** — client alerts fire every 15s as a popup; backend `alerts` table is unused and there is no Telegram yet.
5. **Backtest UI** — backend `POST /backtest` works; no UI panel yet.
6. **Mobile full order entry** — planned, view-only now. Need Tauri mobile build.
7. **Built-in killzones** — the chart can already render `bg` bands and SeeLang has `in_session`, but there is no one-click Asian/London/NY preset.
8. **Community indicators** — dialog has placeholder. Need sharing / import `.see` from file.
9. **Version history** — TradingView has Version history for scripts. ChartSee has only latest file.
10. **Paper position management** — paper orders now appear with live P/L, but there is no close/modify button yet.
11. **Replay polish** — Bar Replay now works (hides future bars); needs speed control and a date picker.
12. **Symbol search polish** — DONE (v7.2 / frontend v42-broker): dropdown under the Search input, broker name in the header, debounced, stale responses dropped, real broker-connect errors shown instead of "No match". Remaining: the default `/symbols` list is still capped (200 default / 1000 on search) — a "show all" mode exists in the adapter (`search=*`) but the picker does not expose it yet.

If you build one of these, update this README + `DOCUMENTATION.md` and add a test in `server/` or `frontend/`.

---

## Safety

- `MODE=demo` by default. Paper orders never touch MT5 and appear as paper positions.
- Live requires PIN + `MODE=live` + `live_unlocked`. Never share `.env` or `data/terminal.db`.
- CORS is restricted to the Tauri webview and local dev origins (any `localhost` / `127.0.0.1` port), so random websites cannot call the trading API.
- `.gitignore` blocks `.env`, databases, build output, and installers from being committed.
- Share only installer `.exe`. Binary files (`.ico`, `.exe`) must be generated locally, never downloaded from chat.
- Kill switch: blocks all orders until reset. Reset also re-locks live trading.

## Donations

Genuine only. No donate-to-unlock, no popup/nag, no priority support. See `DONATE.md`.

## License

MIT. See `LICENSE`. ChartSee is not affiliated with TradingView. SeeLang is not Pine Script.

## Contributing

1. Fork, branch `feat/<name>`
2. Backend: `python -m server.main` (or `ChartSee-Dev-Start.bat`) → test `/health`, `/candles`, `/indicators/seelang-*`
3. Frontend: edit `frontend/index.html`, rebuild via `build-installer.ps1`
4. Update README + DOCUMENTATION if you change behaviour
5. PR with screenshot of chart before/after

See `DOCUMENTATION.md` for full API, SeeLang spec, and troubleshooting.
