# ChartSee — README (source of truth)

> Local MT5 charting app. Personal use first (self, family, friends). Open-source later only if it goes well, with voluntary donations only.
> Last updated: 2026-12-09 evening. Timezone is auto-detected from the browser / system, not fixed to MYT. See §1 and §11.
> How to read this file: **Verified from frontend code** means the behaviour was checked in `frontend/js/*.js` / `Index.html` in this chat. **Backend — read the file** means the backend endpoint exists in `server/main.py` in your `C:\ChartSee` copy, but it was not re-verified from the backend file in this turn. Do not guess endpoint names beyond what is listed here.

---

## 1. What ChartSee is

ChartSee is a self-built, unlimited charting platform that connects to MetaTrader 5. It was started because hosted charting tools cap indicators, charts, drawings, and alerts. ChartSee has no artificial limits on indicators, charts, drawings, or alerts.

- **Instruments:** ChartSee is general charting, not limited to XAUUSD. It started on XAUUSD / GOLD# (Gold), mainly M5 and M15, but now it charts any symbol the broker offers — Forex, Gold, BTC, indices, any symbol in symbol search. Do not describe ChartSee as “XAUUSD-only” or “primary instrument XAUUSD”. XAUUSD is the default / starting symbol, not a limit.
- **Timezone:** auto-detected from the browser / system (`Intl.DateTimeFormat().resolvedOptions().timeZone`). Do NOT hardcode MYT (UTC+8) in code or docs. ChartSee is meant to be used all over the world once live, so timestamps, killzones, and scheduling must follow the user's local timezone. The old README line “MYT everywhere” was wrong and is removed.
- **Modes:** Demo by default. Live trading is PIN-gated.
- **Design reference:** a well-known hosted charting platform (its docs/UI patterns). **NEVER put that platform's name, or Pine Script, in any source file** (`.html` / `.js` / `.py` / `.bat`). Use SeeLang and generic wording in code. This README (docs) may mention it for comparison only.
- **Workspaces are the V1 unit:** one Workspace = one complete chart. A grid of charts inside one Workspace is V2, explicitly deferred. See §8A. Do not claim ChartSee already does multi-chart Workspaces.

---

## 2. Status snapshot (2026-12-09)

**Done — verified from frontend code**

- Canvas chart engine, candles with forming animation (dot at open → full candle), scales/lines, status line, crosshair.
- Built-in overlays: FVG, OB, BOS, PD, EMA checkboxes. Left indicators panel includes EMA, SMA, RSI, MACD, Bollinger, ATR, Stochastic, VWAP via the indicator dialog / SeeLang scripts. The old README line “EMA, RSI, ATR only” was wrong.
- Drawing tools (see `06-Drawings.js`), chart settings UI (Symbols / Status line / Scales & Lines / Canvas / Trading / Alerts / Events). The settings state is the `CS` object in `04-Core.js`.
- Chart tabs, infinite scroll, watchlist, symbol search, per-account symbol memory.
- **Workspaces V1 (new):** Save Workspace from the top bar, Workspaces page as the New Tab page, Quick chart always visible, price + change on every top tab. Workspaces are **global**, not per-account. No account filter, no “HFM only” button, no hidden note. See §8A.
- **Top tabs:** `+` and `Ctrl+T` open the Workspaces page, not a chart. Shift-click in watchlist / symbol search still opens a chart directly, because a symbol was already picked.
- Replay: 2000 bars, clean GUI with no scrollbar on replay.
- Order panel (hidden by default, shown only on click).
- Broker Accounts dialog: Test login + Save account, Danger zone Delete, Detect terminals. See §9 for the exact verb set — the old “Verify / Save / Connect in the dialog” description was wrong.
- Backend v4 features (from backend file, not re-verified here): STATE persistence, WebSocket multi-symbol, MT5 status, rate limit / token. Frontend sends the token as header `x-chartsee-token` when `CHARTSEE_API_TOKEN` / `chartsee_api_token` is set. See `01-Api.js`.
- SeeLang: language spec is §10. Frontend still calls the endpoint as `/indicators/seescript-run` and the panel is still named SeeScript in `Index.html` / `05-Data.js`. That legacy name is tech debt, not a Pine Script violation. The backend endpoint name in §10 must be reconciled with the frontend before calling it “done”. See §10.7.
- Dev start batch file. Demo mode + PIN-gated live.

**Pending / in progress**

- **Workspaces V2:** one Workspace holding 2 or 4 charts. Deferred until V1 save is solid. Do not start it yet.
- **Replay limit:** raise beyond 2000 bars.
- **SeeLang SMC proof:** `SMC_FVG_OB_Mitigation.see` Stage 1 FVG → Stage 2 OB → Stage 3 Mitigation. Frontend `05-Data.js` must send `is_live` and show `warnings`. Endpoint name mismatch (see §10.7) must be fixed first.
- **Launch MT5:** there is **no Launch MT5 button in the frontend** (verified: 0 hits for `launch` in `Index.html` / `05-Data.js` / `08-Init.js`). The old README claimed a “Launch MT5 & retry” panel. That panel does not exist. If MT5 is closed, the backend `initialize` fails and the frontend shows a backend / MT5 error, not a Launch panel. A Launch flow is a future feature, not a pending paste. Do not claim it exists.
- Later (explicitly deferred): Undo toast on Connect, per-row quick-connect in the account list, Settings auto-launch toggle.
- Tauri installer: icon must be a 32038-byte BMP-format `.ico` generated locally (`generate-icons.py`), backend sidecar must auto-start without requiring `python -m server.main`.
- Open-source release (only if the app goes well).

---

## 3. Quick start (dev)

**Requirements:** Windows 11, MT5 terminal installed and logged in, Python 3.9+ (miniconda3), `MetaTrader5` Python package, FastAPI / uvicorn, pandas, numpy.

**Run:** double-click `ChartSee-Dev-Start-v8-1.bat` (starts the backend and serves the frontend).

**After replacing frontend files:** hard refresh with **Ctrl+F5** (cache-busting uses `?v=FIX-2026-12-09-permanent` on script/link tags — see §14).

**MT5 must be running.** If the terminal is closed, backend `initialize` fails. There is no frontend Launch button yet (see §2).

---

## 4. Project layout

```text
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
    main.py            <- LIVE backend (has the accounts endpoints)
    config.py
    local_mt5.py
    backtest.py
    indicators.py
    risk.py
    seelang.py
    store.py
  .env.example.txt     <- template only. NEVER commit or share the real .env.
  ChartSee-Dev-Start-v8-1.bat
  ChartSee_TickPush.mq5.txt   <- MT5-side tick helper (check the file for its exact role)
```

> Correction: the old README showed a flat `frontend/` with `Style.css` and `*.js` next to `Index.html`. The real layout is `frontend/css/` and `frontend/js/` as above. Copy files to those subfolders, not to the flat paths.
>
> ⚠️ `main-fixed-v6.py` is an old **v5 backend snapshot WITHOUT any accounts endpoints**. Do NOT copy it over `server/main.py` — that would break the Accounts dialog (Save / Test login / Detect would 404).

---

## 5. Architecture

- **Frontend:** vanilla JS, single canvas, no framework. Talks to the backend via REST + WebSocket.
- **Backend:** FastAPI + uvicorn. Owns the single MT5 connection via the MetaTrader5 Python API. One account is connected at a time; switching accounts reconnects.
- **MT5:** the terminal must be running. The backend connects to that terminal's MT5 instance.
- **Brokers:** XMGlobal and HFM. Same instrument, different symbol names — **XM = XAUUSD, HFM = GOLD#**. A translation layer maps display symbol ↔ broker symbol for ticks, candles, orders, and symbol search. Never assume one broker's symbol name works on the other. Per-account last symbol is remembered: XM remembers GOLD#, HFM remembers XAUUSD.
- **Timezone:** auto-detected from the browser / system (`Intl.DateTimeFormat().resolvedOptions().timeZone`). Do NOT hardcode MYT (UTC+8) in code or docs. ChartSee is meant to be used all over the world once live, so timestamps, killzones, and scheduling must follow the user's local timezone. The old README line “MYT everywhere” was wrong and is removed.
- **Storage:** Workspaces and tabs live in `localStorage` in the browser (`chartsee_layouts`, `chartsee_tabs`). They are per browser + per origin, not files, not synced. Clearing storage or changing port / profile loses them. See §8A.

---

## 6. Backend API (confirmed from frontend calls)

**Verified from frontend code** — these endpoints are actually called by `05-Data.js` / `01-Api.js`:

Accounts:
- `GET /accounts` — list accounts (id, label, login, server, path, trade_mode). **Never passwords.**
- `POST /accounts` — create/update account `{id, label, login, password, server, path}`.
- `DELETE /accounts/{id}`.
- `POST /accounts/test` — verify credentials in an isolated process `{login, password, server, path}` → `{ok, trade_mode, trade_mode_label, balance, equity, currency, terminal_company, error}`. Reconnects the current account afterwards.
- `GET /accounts/detect-terminals` → `{ok, terminals: [{name, path}]}`.
- `POST /connect?account_id=...` — make an account active. Called by the bottom-bar MT5 button and by the account dropdown switch.
- `GET /account` — active account info (balance, equity, currency, trade_mode).
- `POST /indicators/seescript-run` — frontend SeeLang / SeeScript run. See §10.7 for the name mismatch.

**Backend — read the file before using:**
- `POST /accounts/launch-terminal` — **not called by the frontend.** If it exists in `server/main.py`, it is backend-only until a frontend button is built. Do not document it as a working frontend flow.
- Other areas (health/status, candles, ticks/WebSocket, symbols, watchlist, settings, state, orders/positions) exist in `server/main.py` — **read that file for the exact list; do not guess endpoint names.**

Auth: optional `API_TOKEN`. Frontend sends it as header `x-chartsee-token` when set. Dev mode leaves it unset.

---

## 7. Frontend modules

| File | Role |
|---|---|
| `Index.html` | Shell: top bar, bottom bar, Workspaces page, dialogs (accounts, indicators, symbol search, settings, Save Workspace), script/link tags with `?v=` cache-busting. Panel is still named `seescriptPanel` in the HTML — legacy name, see §10.7. |
| `css/Style.css` | Theme, layout, dialog styles, toast. There is **no** `.accFooter`, `.accGhost`, or connecting spinner in this file. The old README claimed them. The Accounts dialog uses inline flex layout, not a sticky footer. |
| `01-Api.js` | REST helpers (API base, `x-chartsee-token` fetch wrapper), `$` / `onSafe` / `bindProp` helpers. Loads first. |
| `02-Live.js` | Live tick / WebSocket handling, candle forming animation, broker server clock offset calibration. |
| `03-Tabs.js` | Chart tabs + Workspaces. `saveGlobalsToActiveTab`, `loadGlobalsFromActiveTab`, `saveCurrentWorkspace`, `refreshNewTabPage`, `openLayoutInCurrentTab`, price + change on every tab. |
| `04-Core.js` | Canvas chart engine, `CS` chart settings object, scales, crosshair, rendering, left indicators, candle countdown clock (one owner). |
| `05-Data.js` | Data loading, account state, Accounts dialog logic (Test login / Save / Delete / Detect), account dropdown, watchlist, per-account symbol memory, order ticket, SeeLang / SeeScript run calls. |
| `06-Drawings.js` | Drawing tools, index ↔ time, indicator dialog, chart mouse / scroll handlers, infinite scroll. |
| `07-Toolbar.js` | Toolbar, Save Workspace dialog wiring, Chart Style dropdown, alerts, replay, layouts, custom TF. |
| `08-Init.js` | Boot, version stamp `v42-ACCOUNTS-2026-12-09b`, init sequence, Create new workspace wiring. Loads LAST. |

---

## 8. Features

- Symbols: any broker symbol. XAUUSD / GOLD# is the default / starting symbol, not a limit. Symbol search, per-account symbol memory, broker symbol translation (see §5).
- Timeframes: M5, M15 primary; others via toolbar, including custom TF.
- Chart: candles with forming animation, scales/lines, status line, crosshair.
- Indicators: built-in overlays FVG / OB / BOS / PD / EMA, plus left indicators EMA, SMA, RSI, MACD, Bollinger, ATR, Stochastic, VWAP via dialog / SeeLang scripts. See §10.
- Drawing tools (see `06-Drawings.js`). Drawing Style saves one drawing's look.
- Replay: 2000 bars (plan to raise), clean GUI, no scrollbar on replay.
- Alerts, events, trading panel, order panel (hidden by default, shown only on click).
- Chart settings UI: Symbols / Status line / Scales & Lines / Canvas / Trading / Alerts / Events. Stored as `CS`.
- Chart tabs + infinite scroll. Watchlist.
- Workspaces V1. See §8A.
- Demo by default; PIN-gated live.

---

## 8A. Workspaces — V1 (source of truth, 2026-12-09)

**What “Workspaces” means in ChartSee:** the title of the New Tab page. It is not a chart type, not an indicator, not a feature. It is the start page for one tab. The old name `Supercharts` was removed from `Index.html` to keep the no-copy rule in source.

**What a Workspace is:** a saved snapshot of **one** chart. V2 (grid of 2–4 charts inside one Workspace) is deferred.
**Workspaces are global, not per-account.** There is no “HFM only” filter and no “X workspaces hidden” note — those were removed as not required. All Workspaces show on any account. The account saved on a card is info only (which account it was saved on). Opening a Workspace does **not** switch the backend account. It keeps the current account (chosen in the bottom bar) and translates the symbol (see §5). The old behaviour that tried to `/connect` to the Workspace's account broke when that account's terminal was not running, and left a broken tab with “No candles”. Do not restore it.

**A Workspace saves 5 groups:**

1. **Chart:** symbol, timeframe, chart type, view (zoom + scroll).
2. **Indicators + params:** attached SeeLang scripts with their inputs, `customPlots`, `showFVG`, `showOB`, `showBOS`, `showPD`, `showEMA`.
3. **Drawings:** all drawings, with color, width, style.
4. **Full Chart Style:** the whole `CS` object (Symbol, Status, Scales, Canvas, Trading, Alerts, Events), not just 3 colors.
5. **Account:** which broker account this Workspace belonged to (`xm` / `hfm`).

**How it works:**

- **Workspaces page:** `+` in the top bar and `Ctrl+T` open the Workspaces page, not a chart. It shows `Create new workspace`, `All | ★ Favorites` filter, saved Workspace cards (favorites pinned first), and a `Quick chart` row that **always** shows, even with 0 Workspaces. Each card shows symbol + timeframe + date, plus indicator count, drawing count, and account. Click a card to open it in the current tab. `⋮` on a card = Rename / Duplicate / Favorite / Share (copy JSON) / Delete.
- **Create new workspace:** from the Workspaces page. Name first, then a blank `XAUUSD M15` chart opens in that tab and is saved immediately with the 5 groups. XAUUSD is the default, not a limit — any symbol can be a Workspace.
- **Save Workspace:** from the top bar. Saves the current chart as a Workspace with the 5 groups. If the current tab is already linked to a Workspace with the same name, it updates that Workspace in place. Otherwise it creates a new one.
- **Autosave:** switching tabs, toggling an indicator, or loading new data writes the tab state back into its linked Workspace (matched by `layoutTime`). Duplicate makes a new `time` ID, so autosave writes to the copy, not the original.
- **Open:** a Workspace is deep-copied into the current tab. It keeps the current account. If the Workspace was saved on another account, its symbol is translated (see §5), not switched. After that, tab and saved Workspace are two copies until autosave syncs them.
- **Storage:** `localStorage` key `chartsee_layouts`. Per browser + per origin. Not a file, not synced.
- **Chart Style vs Workspace vs Drawing Style:** do not merge them. Workspace = remember this exact chart. Chart Style = reusable preset you can apply to any chart. Drawing Style = one drawing's look. The top bar has Save Workspace + Chart Style dropdown. Drawing Style stays in the drawing menu.

**Top tabs (related):** every tab shows its own last price + change from its own saved candles. Active tab is full brightness, inactive tabs are slightly dimmed but still readable. Before this fix, only the active tab showed a price.

**What a Workspace does NOT save:** alerts, watchlist order, order ticket balance / risk / SL / TP. Those are global, not per Workspace.

---

## 9. Broker Accounts (the dialog)

Master-detail dialog: account list left, form right. No sticky footer in the current code.

**Fields:** Internal ID (auto-generated from Label), Label, Account number, Password (never shown — blank keeps the stored one), Server (combobox with saved servers), MT5 path (optional — Detect terminals fills it).

**Verb set (verified from `Index.html` + `05-Data.js`):**

- **Test login** = check credentials, no side effects (isolated process). Button label is `Test login`, not `Verify`. It shows `✓ Login OK — LIVE — Balance …` on success, `✗ …` on failure.
- **Save account** = persist the config. New account with a duplicate ID is rejected — change the Label to make a different ID.
- **Connect** = **not a button in this dialog.** Connect is the bottom-bar MT5 button and the account dropdown switch. Both call `POST /connect?account_id=...`. On failure, the dropdown reverts to the previous account.
- **Delete** = Danger zone, `Delete this account`.
- **Detect terminals** = lists real terminal paths to pick for MT5 path. The browser cannot browse for a real `.exe` path.

**States:**

- Test login → button disabled, result line shows `⏳ Testing login…` → success `✓ Login OK — LIVE — Balance … — terminal: …`; failure → `✗ …` in the result line. Verified balance / mode are cached so the list and switcher show them without reconnecting.
- Save → result line `Saved. Now Test login to verify it.` + dropdown / list refresh + form stays on the saved account.
- Connect (bottom bar / dropdown) → bottom-bar MT5 dot pulses, dropdown disabled → success toast `Connected to …` + dropdown / list refresh; failure reverts the dropdown to the previous account.
- **MT5 not running:** there is **no Launch MT5 panel in the frontend.** See §2. Do not claim it.

**Keyboard (verified):**

- **Esc** closes the Accounts dialog (dirty check inside `closeAccountsDialog`).
- **Enter / Ctrl+Enter in the Accounts form are NOT wired.** The old README claimed `Enter = Save`, `Ctrl+Enter = Connect`. That wiring does not exist in `05-Data.js`. Enter in the symbol input does load the symbol — that is a different input. Do not claim Accounts Enter shortcuts until they are built.

**List badges:** `LIVE` / `DEMO` / `CONTEST` from `trade_mode` / `trade_mode_label`. There is no `Unverified` badge in the current code. The old README claimed it.

**Backend notes:** credentials encrypted with DPAPI on Windows; passwords never returned by the API; Test login runs in an isolated process and reconnects the current account afterwards.

---

## 10. SeeLang — Master Specification (source of truth, 2026-12-09)

Own scripting language for custom indicators/strategies in ChartSee. It is the language to write logics in. If it cannot write SMC and other logics, there is no point building it. SMC is the proof, not the goal — the language must stay general.

- Implementation: `server/seelang.py` + `server/main.py` endpoint + frontend caller in `05-Data.js`. **Correction:** the old README said `server/core/seelang.py`. The real path is `server/seelang.py` (same folder as `main.py`).
- Extension: `.see`. Header: `# @seelang=2` detected on raw source before cleaning. Absent = v1.
- Comments: `#` only, never `//`.
- Rule: NEVER put competitor charting platform names or Pine Script in any source file (`.html` / `.js` / `.py` / `.bat`). Use SeeLang and generic wording in code. This README (docs) may mention them for comparison only.

### 10.1 Identity and syntax

- Name: SeeLang. Extension: `.see`.
- Header: `# @seelang=2`. Absent = v1. v1 scripts keep running, v2 scripts can use new behaviour.
- Comments: `#` only.

### 10.2 Execution model (hybrid)

- Vector (math): `ema(close)`, `rsi(close)` operate on full arrays. Keep this. Do NOT change the vector model to bar-by-bar iteration.
- State (logic): `var x = 0` initializes once. `x := newVal` updates.
- v1 `var` = syntax rewrite only (`var x = 0` -> `x = 0`, `x := y` -> `x = y` outside strings). No cross-run persistence yet. SMC Stage 1 (FVG) is vector-style and does not need `var` persistence. True persistence is a separate v2 engine change.

### 10.3 Locked plan (do in this order)

1. **AST Validator:** Reject `__` dunder attributes, `import`, `exec`, `eval`, `open()` call, `getattr`, etc. Allow single `_` (e.g. `_temp = 5`). Allow price array `open` as a value, block `open()` as a call. Validator runs on cleaned source, returns `SeeLang line X` via line map.
2. **Engine Bundle:** Version header detection (`# @seelang=N` on raw source). Line map: cleaned line -> original SeeLang line during cleaning, no fixed offsets. O(N) hotspots: `_valuewhen`, `_rsi` (Wilder), `_sma`, `_bb` (O(N) via cumsum). Fixes: `barstate_isconfirmed` (mode flag: backtest = all True, live = last False), `pivotHigh` / `pivotLow` (delay visibility, do not shift position). Add: `nz()`, `change(src, length=1)`.
3. **`var` Syntax:** v1 = syntax rewrite only, no persistence yet (see §10.2).
4. **Security Gating:** `security()`: v1 = fallback to chart TF + warning (warning must reach UI), v2 = `SeeLangError` if HTF not supplied. `security_multi()`: Accept explicit lengths as tuple `('ema', 50)`, `('rsi', 14)`, plus plain `'close'` for price fields. No string guessing. Plain `'ema'` without length warns in v2.
5. **NumPy and Cache:** Only if O(N) Python is still too slow. O(N) already passes valuewhen sparse in <20ms, so NumPy is out for now. Cache key (if added later) must be hash of code + version + inputs, not just code.

### 10.4 Backend wiring (`main.py`)

- `SeeReq` has `is_live: bool = False`. Frontend sends `is_live=True` for live attach, `False` for backtest.
- `POST /indicators/seelang-run` does NOT do a blunt `"__"` / `"exec("` / `"open("` string filter. Only secrets (`LIVE_PIN`, `ACCOUNTS`, `password`) are filtered in `main.py`. AST validator in `seelang.py` gives line numbers.
- HTF fetch: `main.py` scans code for `security("H1")` / `security_multi("H1")` / `security_lower_tf("H1")`, fetches those TF candles via `get_adapter(...).candles(...)`, passes as `extra_candles`. If fetch fails, leave missing — v1 warns, v2 raises.
- Response returns `warnings: [...]` and `seelang_version: 1|2`. Frontend must show `warnings` in Log / Attach result, otherwise v1 fallback is still silent.

### 10.5 First proof file

After Engine Bundle, build `SMC_FVG_OB_Mitigation.see` in stages: Stage 1 (FVG) -> Stage 2 (OB) -> Stage 3 (Mitigation). This file proves `var`, `security`, `box_new`, and pivot delay work together.

- FVG definition (locked): bullish FVG = gap between `high[i-2]` and `low[i]`, bearish FVG = gap between `low[i-2]` and `high[i]`. Drawn with `box_new`.
- OB and mitigation definitions are locked before Stage 2 / 3 coding, not during.

### 10.6 Golden tests (must pass)

- EMA Step: Input `[1,1,1,10,10...]` period 2. Expected: `[1, 1, 1, 7, 9, 9.66...]`.
- RSI Monotonic: Strictly increasing input -> RSI = 100.0 after warmup (bars `n` onwards, not bar 0). Strictly decreasing -> 0.0. Requires Wilder fix.
- Valuewhen Sparse: 5000 bars, 1 hit, `occ=0`, timed in isolation, must return correct value in <20ms.
- Validator: `close.__class__` errors with `SeeLang line X`, `_temp = 5` works, `open` as value works, `open()` call errors.
- Line map: error on original line 6 with comments/blanks above must say `SeeLang line 6`, not `line 2`.
- Security: v2 `security("H1")` with no HTF raises `HTF H1 data not available`, v1 falls back + warning.

### 10.7 Endpoint + panel name mismatch (must fix before calling SeeLang “done”)

- **Frontend calls:** `POST /indicators/seescript-run` in `05-Data.js`. Panel IDs in `Index.html` are `seescriptPanel`, `seescriptCode`, `seescriptName`, `seescriptRun`, etc. Button label is `SeeScript`.
- **README §10.4 says:** `POST /indicators/seelang-run`.
- **Fix:** pick one name and change the other side to match. Either rename the frontend calls + panel IDs to `seelang`, or rename the backend endpoint to `seescript-run`. Do not leave both names and call it done. The language name stays SeeLang in docs. The legacy `SeeScript` panel name is tech debt, not a rule violation for Pine Script. Do not put Pine Script in source to “fix” it.

---

## 11. Hard rules (do not break)

1. **NEVER** put competitor charting platform names or Pine Script in any source file (`.html` / `.js` / `.py` / `.bat`). Docs may reference them for comparison only.
2. **Never send a live MT5 order** without the user's explicit confirmation in that turn.
3. **Never read `.env`.** Use `.env.example.txt` as the template reference.
4. **Timezone is auto-detected** from the browser / system. Never hardcode MYT (UTC+8) for timestamps, killzones, sessions. ChartSee must work worldwide.
5. **Root-cause before coding.** No repeated patching of symptoms.
6. **Be direct and critical, not agreeable.** If the user's approach is wrong, say so and propose the correct fix.
7. Order panel hidden by default; shown only on click. No scrollbar when replay is active. Keep the GUI clean and readable.
8. **Work only in this chat:** user uploads files, assistant returns fixed files, user replaces them in `C:\ChartSee`. No Kilo Code / Cline / Continue / Qwen.
9. After a fix, explain what it can do now and how to verify it.
10. For MT5 EA files (separate from ChartSee): provide **both** `.ini` (strategy tester) **and** `.set` (chart loading). The backtester only uses `.ini`.

---

## 12. Working with the AI assistant (workflow)

1. User uploads the current files to the chat.
2. Assistant reads them, does root-cause analysis **before** coding.
3. Assistant returns fixed files.
4. User downloads, replaces in `C:\ChartSee\frontend` (or `server/`), hard-refreshes (Ctrl+F5).
5. User reports errors with: what was clicked, what was expected, what happened, console errors, screenshot.
6. Assistant iterates.

Before returning files, the assistant verifies: `node --check` for JS, Python syntax check for `.py`.

---

## 13. Known issues & pending items

- **No Launch MT5 button in frontend** — see §2. Do not claim it exists.
- **Fixed 2026-12-09:** `BTCUSD#` on HFM showed “No candles” — `loadAll` only tried `sym+'#'` and never tried `#base` or `XAUUSD <-> GOLD#`. Now it tries all variants and renames the tab to the variant that worked. Workspaces / tabs no longer try to switch the backend account on open.
- `main-fixed-v6.py` is a v5 snapshot without accounts endpoints — do not copy over the live backend.
- **SeeLang endpoint name mismatch** — frontend `seescript-run` vs README `seelang-run`. See §10.7.
- Replay capped at 2000 bars.
- Workspaces V2 (grid inside one Workspace) deferred.
- Deferred (later): Undo toast on Connect, per-row quick-connect, Settings auto-launch toggle, Accounts Enter / Ctrl+Enter shortcuts (not wired yet).
- Tauri: icon must be a 32038-byte BMP-format `.ico` generated locally; backend sidecar must auto-start.
- The code-agent project (`C:\code-agent\my-agent`, Continue/Ollama) is separate — not part of ChartSee.

---

## 14. Versioning / cache-busting

- **Cache-buster in `Index.html`:** `?v=FIX-2026-12-09-permanent` on every `<script>` / `<link>` tag. Bump it on every frontend change set.
- **Log stamp in `08-Init.js`:** `window.CHARTSEE_FRONTEND_VERSION='v42-ACCOUNTS-2026-12-09b'`. Bump it on every frontend change set.
- These two strings are **not** the same, and that is now intentional. Do not force them to match. The old README rule “keep the stamp identical in Index.html and 08-Init.js” was wrong for the current code.

---

## 15. Security notes

- Credentials encrypted with DPAPI on Windows. Never log passwords. Never return them from the API.
- PIN gates live trading; demo by default.
- `.env` holds secrets — never read, share, or commit it.
- API token (if set) travels via header `x-chartsee-token`; dev mode leaves it unset.