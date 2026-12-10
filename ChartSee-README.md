# ChartSee — README (source of truth)

> Local MT5 charting app. Personal use first (self, family, friends). Open-source later only if it goes well, with voluntary donations only.
> Last updated: 2026-12-10. Frontend version stamp: `FIX-2026-12-10-P1-NoImport-SymSearch-NoLeft-FastLoad`.
> GitHub: https://github.com/devsoul69-creator/ChartSee.git — public, no license for now. No `.env`, no private data, no credentials in the repo.

---

## 1. What ChartSee is

ChartSee is a self-built, unlimited charting platform that connects to MetaTrader 5. It was started because hosted charting tools cap indicators, charts, drawings, and alerts. ChartSee has no such caps.

- **Instruments:** Any broker symbol — Forex, Crypto, Metals, Indices, Commodities, Stocks. Gold (XAUUSD / GOLD#) is the primary instrument, M5 and M15 are the primary timeframes, but the app is not Gold-only.
- **Broker symbol variants:** Same instrument, different broker names. Examples: XAUUSD ↔ GOLD#, BTCUSD# (XM-style suffix) ↔ #BTCUSD (HFM-style prefix), EU50.F ↔ EU50. A translation layer maps display symbol ↔ broker symbol for ticks, candles, orders, symbol search, and tabs. When candles are empty, the frontend retries all variants (base, base#, #base, GOLD# ↔ XAUUSD) before showing “No candles”.
- **Timezone:** Times are auto-detected via `Intl` in the frontend — no hardcoded timezone in the chart code. Session / killzone logic uses exchange time.
- **Modes:** Demo by default. Live trading is PIN-gated.
- **Design reference:** a well-known hosted charting platform (its docs/UI patterns). **NEVER put that platform's name, or its scripting language name, in any source file** (`.html` / `.js` / `.py` / `.bat`). Docs avoid those names too — this README refers to them only as “paid platform” / “paid-version language”.

---

## 2. Status snapshot (2026-12-10)

### P0 — Done (2026-12-10)

SeeLang rename + 4 bug fixes, verified:

1. **Import converter deleted, not renamed.** The converter that converted paid-version code to SeeLang is deleted from `seelang.py`, its `/indicators/convert-legacy` endpoint is deleted from `main.py`, and the **Import** button is deleted from the SeeLang panel. Zero banned words in `server/` + `frontend/` (checked: paid-version language name = 0, paid platform name = 0, old SeeLang name = 0).
2. **Symbol search fixed.** Root cause: `05-Data.js` did `$('symSearch').onclick` on null (the `symSearch` input was removed in the top-bar redesign — Symbol is now a BUTTON `symbolBtn`). The throw killed Ctrl+K + dialog wiring below it, and `symbolBtn` had no `onclick`. Fix: `bindProp('symbolBtn','onclick',()=>openSymDialog(''))`, guarded old `symSearch` block with `if($('symSearch'))`, Ctrl+K now calls `openSymDialog('')`.
3. **#left permanently hidden.** Root cause: P0 files were built from the original `Index.html` with `#left` visible; the earlier NoLeft fix was in a separate file, not in P0. Fix: `<aside id="left" style="display:none !important">` in `Index.html` + `#left{display:none !important; ...}` appended at the end of `Style.css`. No left panel, chart gets full width.
4. **Charts load fast.** Root cause: `08-Init.js` did `await populateAccountsDropdown()` (waits for `/accounts` → MT5) before `loadAll()`. Chart waited for MT5. Fix: `draw(); loadAll(); loadWatchlist(); liveConnect();` immediately, accounts load in background.

### P1 — Done (2026-12-10) — Engine Bundle + Validator + Golden Tests

SeeLang Engine V1 is now a bundle, not a loose function:

- **Validator `validate_seelang(code)`** — rejects dunder `__` only, plus `import`, `exec(`, `eval(`, `open(`, `getattr` / `setattr` / `delattr`, `__import__`, `globals(`, `locals(`, `compile(`, `os.`, `sys.`, `subprocess`. Allows single `_temp` and `open` as a price value (`open[0]`). Strips comments + strings before checking, so `# __` in a comment does not fail. Returns `(ok, error, line_no, line_text)`.
- **Line map** — identity map, no fixed offset. `var` preprocessing strips `var ` but keeps line count identical. On error, the message is `… (SeeLang line N: <original line>)` for both `SyntaxError` (compile) and runtime `NameError` / etc. (exec).
- **Compile cache** — `_get_compiled(code)` caches up to 128 compiled code objects, FIFO evict. `compile(code, "<seelang>", "exec")` once, `exec` many times.
- **O(N) hotspots** — `_sma` (prefix sums), `_bb` (prefix sums for mean + sum-of-squares), `_atr` (sliding-window TR sum), `_valuewhen` (single pass, keep history). All match naive O(N²) within `1e-9` (golden tests). `_ema`, `_mom`, `_change`, `_prev`, `_barssince` were already O(N).
- **Wilder RSI** — true Wilder: first avg = SMA of first `n` gains/losses, then `avg = (prev*(n-1)+curr)/n`. Old code recomputed window SMA each bar + applied Wilder once — not Wilder, and O(N·window).
- **Barstate mode** — `run_seelang(..., mode="backtest"|"live", is_live=...)`. Backtest: `barstate_isconfirmed = [True]*N`. Live: last bar `False`, others `True`. Frontend sends `is_live:true` on `seelang-run`, backend passes it through.
- **`nz()`** — `_nz(src, default)` replaces `None` / `NaN` with `default`. Works on list or scalar. Exposed as `nz` in the engine env.
- **`var` v1 syntax only** — `var x = 5` → `x = 5`. No persistence, no `var` in v2. Preprocessing keeps line numbers.
- **Security gating** — `security(tf, field, version=1)`: v1 = fallback to chart TF + warning in `warnings[]`; v2 = error `security v2 requires HTF candles for {tf}`. `security_multi(tf, fields)` accepts explicit lengths `[('ema',50), ('rsi',14)]` or `['ema50','rsi14']` or `['close','open']` — explicit tuple is the V1 way, no guessing the length.
- **NumPy conditional** — `_sma` uses NumPy fast path when available and `len >= 1000`, pure-Python fallback gives the same result. No hard NumPy dependency.
- **Golden tests** — `server/seelang_golden_tests.py`. Run: `python seelang_golden_tests.py`. All must pass: EMA step (converges to 10, constant = constant), RSI monotonic up = 100 / down = 0 / flat = 50, SMA/BB/ATR O(N) vs naive `<1e-9`, `valuewhen` sparse 5000 bars `<20ms` (measured 0.59ms), validator (reject `__` / `import` / `exec` / `eval` / `open(` / `getattr`, allow `_temp` + `open[0]` + comment with `__`), `nz` / `var` / barstate / security v1+v2, line map (NameError → line 2).
- **Backend guard fixed** — `main.py` `/indicators/seelang-run` no longer blocks the P1 engine with an `exec(`/`eval(` source check. It now calls `validate_seelang()` from `seelang.py`, returns `line` on error, passes `is_live` to `run_seelang()`, and returns `warnings` + `seelang_version`.

### P2 — Next

- `seelang_lib/SMC_FVG_OB_Mitigation.see` in 3 stages (see §10). Stage 1: FVG + OB only. Stage 2: + BOS/CHOCH + sweep. Stage 3: + mitigation + session.
- Replay limit: raise beyond 2000 bars.
- Later (explicitly deferred): Undo toast on Connect, per-row quick-connect in the account list, Settings auto-launch toggle.
- Tauri installer: icon must be a 32038-byte BMP-format `.ico` generated locally (`generate-icons.py`), backend sidecar must auto-start without requiring `python -m server.main`.
- Open-source release (only if the app goes well).

---

## 3. Quick start (dev)

**Requirements:** Windows 11, MT5 terminal installed and logged in, Python 3.9+ (miniconda3), `MetaTrader5` Python package, FastAPI / uvicorn, pandas, numpy.

**Run:** double-click `ChartSee-Dev-Start-v8-1.bat` (starts the backend and serves the frontend).

**After replacing frontend files:** hard refresh with **Ctrl+F5** (cache-busting uses `?v=` query strings — see §14).

**MT5 must be running.** If the terminal is closed, backend `initialize` fails and the frontend shows the “Launch MT5 & retry” panel (§9).

**Golden tests:** `python server/seelang_golden_tests.py` — all P1 tests must pass before P2.

---

## 4. Project layout

```
C:\ChartSee\
  frontend\
    Index.html
    css\
      Style.css
    js\
      01-Api.js
      02-Live.js
      03-Tabs.js
      04-Core.js
      05-Data.js
      06-Drawings.js
      07-Toolbar.js
      08-Init.js
  server\
    main.py            <- LIVE backend (has accounts + seelang-run + launch-terminal)
    config.py
    local_mt5.py
    backtest.py
    indicators.py
    risk.py
    seelang.py         <- SeeLang Engine V1 (validator + line map + compile cache + O(N) + Wilder RSI)
    seelang_golden_tests.py  <- P1 golden tests
    seelang_lib\      <- .see files (P2: SMC_FVG_OB_Mitigation.see, etc.) - NOT hardcoded in seelang.py
    store.py
  .env.example.txt     <- template only. NEVER commit or share the real .env.
  ChartSee-Dev-Start-v8-1.bat
  ChartSee_TickPush.mq5.txt   <- MT5-side tick helper (check the file for its exact role)
```

> ⚠️ `main-fixed-v6.py` is an old **v5 backend snapshot WITHOUT any accounts endpoints**. Do NOT copy it over `server/main.py` — that would break the Accounts dialog (Save / Verify / Connect) and SeeLang.

---

## 5. Architecture

- **Frontend:** vanilla JS, single canvas, no framework. Talks to the backend via REST + WebSocket.
- **Backend:** FastAPI + uvicorn. Owns the single MT5 connection via the MetaTrader5 Python API. One account is connected at a time; switching accounts reconnects.
- **MT5:** the terminal must be running. The backend connects to that terminal's MT5 instance.
- **Brokers:** XMGlobal and HFM. Same instrument, different symbol names — see §1 for variants. A translation layer maps display symbol ↔ broker symbol for ticks, candles, orders, symbol search, and tabs.
- **Tabs / Workspaces:** Chart tabs are per-broker. Switching brokers saves the old broker's tabs/workspaces under that broker's key, then loads the new broker's tabs. Workspaces replace the old Supercharts concept — see §8.
- **Timezone:** auto-detected via `Intl` in the frontend. Session logic uses exchange time.

---

## 6. Backend API (confirmed from frontend calls)

Accounts:
- `GET /accounts` — list accounts (id, label, login, server, path, trade_mode). **Never passwords.**
- `POST /accounts` — create/update account `{id, label, login, password, server, path}`.
- `DELETE /accounts/{id}`.
- `POST /accounts/test` — verify credentials in an isolated process `{login, password, server, path}` → `{ok, trade_mode, trade_mode_label, balance, equity, currency, terminal_comp…}`.
- `GET /accounts/detect-terminals` → `{ok, terminals: [{name, path}]}`.
- `POST /accounts/launch-terminal` `{path, account_id}` → `{ok, path, error}`. **In the live `server/main.py`** (P0 verified).
- `POST /connect?account_id=...` — make an account active.
- `GET /account` — active account info (balance, equity, currency, trade_mode).

SeeLang:
- `GET /indicators/seelang-example` → `{example, docs, language: "SeeLang v1", extension: ".see"}`.
- `POST /indicators/seelang-run` `{name, code, symbol, timeframe, account_id, inputs_override, is_live}` → `{ok, plots, shapes, zones, tables, hlines, bg, barcolors, labels, alerts, inputs, strategy, trades, label_objs, line_objs, box_objs, table_objs, strat_cfg, candles, warnings, seelang_version}`. On validator error: `{ok:false, error, line}`.
- `POST /indicators/seelang-save` / `seelang-delete` / `GET /indicators/seelang-list` — library in `%APPDATA%/ChartSee/scripts/` + DB.

Other areas (health/status, candles, ticks/WebSocket, symbols, watchlist, settings, state, orders/positions) exist in `server/main.py` — **read that file for the exact list; do not guess**.

Auth: optional `API_TOKEN`. If set, the frontend must send the token header. Dev mode leaves it unset.

---

## 7. Frontend modules

| File | Role |
|---|---|
| `Index.html` | Shell: top bar (locked), bottom bar, dialogs (accounts, indicators, symbol search, settings), script/link tags with `?v=` cache-busting. Symbol is a BUTTON `symbolBtn` (not an input). `#left` is hidden (`display:none !important`). |
| `css/Style.css` | Theme, layout, dialog styles, toast, sticky footer (`.accFooter`), ghost button (`.accGhost`), connecting spinner. `#left` hidden at the end of the file. |
| `js/01-Api.js` | REST helpers (API base, fetch wrappers). |
| `js/02-Live.js` | Live tick / WebSocket handling, candle forming animation (dot at open → full candle). |
| `js/03-Tabs.js` | Chart tabs (per-broker, show price). |
| `js/04-Core.js` | Canvas chart engine, scales, crosshair, rendering. |
| `js/05-Data.js` | Data loading, account state, Accounts dialog logic (Verify / Save / Connect), dropdown, watchlist, per-account symbol memory, symbol search (`symbolBtn` + Ctrl+K + `symDialog`), SeeLang Run/Save. |
| `js/06-Drawings.js` | Drawing tools. |
| `js/07-Toolbar.js` | Toolbar, chart settings UI. |
| `js/08-Init.js` | Boot, version stamp, init sequence. **Fast load:** `draw(); loadAll(); loadWatchlist(); liveConnect();` immediately, `populateAccountsDropdown()` in background (P0 fix). |

---

## 8. Features

- Symbols: any broker symbol, symbol search via Symbol button / Ctrl+K, per-account symbol memory, broker variant retry.
- Timeframes: M5, M15 primary; others via toolbar.
- Chart: candles with forming animation, scales/lines, status line, crosshair.
- Indicators: via SeeLang (see §10). Built-in EMA / RSI / ATR in the chart settings panel are the only hardcoded ones — all custom indicators are `.see` files, not hardcoded in `seelang.py`.
- Drawing tools (see `06-Drawings.js`).
- Replay: 2000 bars (plan to raise), clean GUI, no scrollbar on replay.
- Alerts, events, trading panel, order panel (hidden by default, shown only on click).
- Chart settings UI: Symbols / Status line / Scales & Lines / Canvas / Trading / Alerts / Events.
- Chart tabs + infinite scroll. Watchlist.
- **Workspaces:** Save Workspace / Chart Style / Drawing Style replace the old Supercharts split. New Workspace creates a blank XAUUSD M15 tab. Workspaces are per-broker (see §5).
- **Top bar (locked):** Symbol button (compact, shows symbol + description + ▾), timeframe bar, Quick chart (always shows), Alert button, chart settings. No Account card in the top bar — account lives only in the bottom bar + Settings popup (see §9).
- Demo by default; PIN-gated live.

---

## 9. Broker Accounts (the dialog)

Master-detail dialog: account list left, form right. **No Account card in the top bar** — account is shown only in the bottom bar + Settings popup.

**Fields:** Internal ID (auto-generated from Label), Label, Account number, Password (never shown — blank keeps the stored one), Server (combobox with saved servers), MT5 path (optional, for Launch MT5).

**Verb set (kept non-overlapping on purpose):**
- **Verify** = check credentials, no side effects (isolated process).
- **Save** = persist the config.
- **Connect** = become the active account (saves first if dirty / new).

**States:**
- Verify → button shows `Checking…` → success `✓ Valid · 142 ms — LIVE — Balance …`; credentials failure → `✗ Invalid credentials` under Password + result line.
- Connect → footer shows `Connecting to HFM…`, bottom-bar MT5 dot pulses, dropdown disabled → success toast `Connected to HFM · 32.35 USD` + dropdown/list refresh; failure reverts to the previous account.
- The **dropdown switch is a Connect** (not silent): same connecting state, toast, and error/revert. On failure from the dropdown or MT5 button, the dialog opens on the failed account.
- **MT5 not running** (`mt5.initialize failed`) → panel with **Launch MT5 & retry** (calls `POST /accounts/launch-terminal`, waits ~6s, auto-retries). If no path is saved, the panel asks for the MT5 path.
- **Invalid credentials** (`login failed for…`) → error under Password + result line.

**Keyboard:** Enter in a form field = Save. Ctrl+Enter = Connect. Esc closes (dirty check).

**List badges:** LIVE / CONTEST / DEMO / Unverified.

**Backend notes:** credentials encrypted with DPAPI on Windows; passwords never returned by the API; Verify runs in an isolated process and reconnects the current account afterward. Per-broker tabs/workspaces: switching brokers saves old tabs under old key, loads new broker tabs.

---

## 10. SeeLang V1

Own scripting language for custom indicators/strategies in ChartSee. It replaced the paid-version language for legal/trademark reasons. Do not use the paid-version language name or the paid platform name in any source file.

- **Implementation:** `server/seelang.py` (Engine V1) + `server/seelang_golden_tests.py` (P1) + `server/seelang_lib/*.see` (P2 indicators, not hardcoded).
- **File extension:** `.see`. Header: `# @seelang=2` (or `# My Script - SeeLang V1` + `script "Name" on chart`).
- **Engine holds:** validator, line map, compile cache, exec, drawing, inputs, strategy, security, session, str/color/array, `nz` / `change` / `prev` / `valuewhen` / `barssince`, Wilder RSI, O(N) SMA/BB/ATR/valuewhen, barstate mode, `var` v1.
- **Indicators are NOT hardcoded in `seelang.py`.** All custom indicators live as `.see` files in `seelang_lib/`. Users can edit `.see` files. Engine only provides the primitives.
- **V1 only — no backwards compat, no v1/v2/v3 fallback.** Old scripts must be rewritten as SeeLang V1.
- **Validator:** see §2 P1. Rejects `__` / `import` / `exec(` / `eval(` / `open(` / `getattr` etc. Allows `_temp` + `open[0]`.
- **Line map:** error = `… (SeeLang line N: <original line>)`, no fixed offset.
- **Security:** v1 fallback+warning, v2 error. `security_multi` explicit lengths `[('ema',50), ('rsi',14)]`.
- **P2 indicator:** `seelang_lib/SMC_FVG_OB_Mitigation.see` in 3 stages — Stage 1: FVG + OB only. Stage 2: + BOS/CHOCH + sweep. Stage 3: + mitigation + session. Do NOT hardcode it in `seelang.py`.

---

## 11. Hard rules (do not break)

1. **NEVER** put competitor charting platform names or the paid-version scripting language name in any source file (`.html` / `.js` / `.py` / `.bat`). Docs avoid them too.
2. **Never send a live MT5 order** without the user's explicit confirmation in that turn.
3. **Never read `.env`.** Use `.env.example.txt` as the template reference.
4. **Times auto-detected via `Intl`** in the frontend. No hardcoded timezone in chart code. Session logic uses exchange time.
5. **Root-cause before coding.** No repeated patching of symptoms.
6. **Be direct and critical, not agreeable.** If the user's approach is wrong, say so and propose the correct fix.
7. Order panel hidden by default; shown only on click. No scrollbar when replay is active. Keep the GUI clean and readable. `#left` stays hidden.
8. **Work only in this chat:** user uploads files, assistant returns fixed files, user replaces them in `C:\ChartSee`. No Kilo Code / Cline / Continue / Qwen.
9. After a fix, explain what it can do now and how to verify it.
10. For MT5 EA files (separate from ChartSee): provide **both** `.ini` (strategy tester) **and** `.set` (chart loading). The backtester only uses `.ini`.
11. **SeeLang V1 only.** No backwards compat, no fallback, no hardcoded indicators in `seelang.py`. Indicators are `.see` files in `seelang_lib/`.

---

## 12. Working with the AI assistant (workflow)

1. User uploads the current files to the chat.
2. Assistant reads them, does root-cause analysis **before** coding.
3. Assistant returns fixed files.
4. User downloads, replaces in `C:\ChartSee\frontend` (or `server/`), hard-refreshes (Ctrl+F5).
5. User reports errors with: what was clicked, what was expected, what happened, console errors, screenshot.
6. Assistant iterates.

Before returning files, the assistant verifies: `node --check` for JS, Python syntax check for `.py`, `python server/seelang_golden_tests.py` for SeeLang P1.

---

## 13. Known issues & pending items

- Replay capped at 2000 bars (P2: raise).
- P2: `seelang_lib/SMC_FVG_OB_Mitigation.see` in 3 stages (see §10).
- Deferred (later): Undo toast on Connect, per-row quick-connect, Settings auto-launch toggle.
- Tauri: icon must be a 32038-byte BMP-format `.ico` generated locally; backend sidecar must auto-start.
- The code-agent project (`C:\code-agent\my-agent`, Continue/Ollama) is separate — not part of ChartSee.
- `main-fixed-v6.py` is a v5 snapshot without accounts endpoints — do not copy over the live backend.

---

## 14. Versioning / cache-busting

Frontend files carry `?v=FIX-2026-12-10-P1-NoImport-SymSearch-NoLeft-FastLoad` on script/link tags, plus the same stamp in `08-Init.js` (`window.CHARTSEE_FRONTEND_VERSION`). Bump the suffix on every frontend change set and keep the stamp in `08-Init.js` in sync. After replacing files, Ctrl+F5.

---

## 15. Security notes

- Credentials encrypted with DPAPI on Windows. Never log passwords. Never return them from the API.
- PIN gates live trading; demo by default.
- `.env` holds secrets — never read, share, or commit it.
- API token (if set) travels via header; dev mode leaves it unset.
- SeeLang scripts cannot access credentials or Python builtins — validator + restricted `__builtins__` + no `import` / `exec` / `eval` / `open(` / `getattr`.
