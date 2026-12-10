//+------------------------------------------------------------------+
//|                                             ChartSee_TickPush.mq5 |
//|  ChartSee - multi-symbol tick push (one EA, Market Watch scope)  |
//|  - Attaches to ANY chart. NEVER trades. Tick push only.          |
//|  - Every 200ms: loops Market Watch, sends ONLY changed ticks     |
//|    in ONE batch POST to ChartSee backend /ticks.                 |
//|  - Broker-agnostic: sends the broker symbol as-is (GOLD#,        |
//|    EURUSD.pro, ...). Backend maps it to XAUUSD, EURUSD, ...      |
//|  - Verify: http://127.0.0.1:8000/ticks/status                     |
//+------------------------------------------------------------------+
#property copyright "ChartSee"
#property link      "http://127.0.0.1:8000/ticks/status"
#property version   "1.02" // v1.02: EventSetMillisecondTimer (int ms) - kills double->int warning

input string ChartSeeAccount = "xm";      // ChartSee account: xm or hfm (must match ChartSee)
input string ChartSeeURL     = "http://127.0.0.1:8000/ticks"; // ChartSee backend /ticks
input string ChartSeeToken   = "";        // CHARTSEE_API_TOKEN - leave empty if no token set
input int    TimerMs         = 200;       // Timer interval, ms (100-500)
input bool   SendOnlyChanged = true;      // Send only ticks that changed since last POST
input bool   ShowComment     = true;      // Show status text on chart

string   g_account  = "xm";
int      g_sent     = 0;     // ticks sent so far
int      g_fail     = 0;     // consecutive POST failures
int      g_lastCode = 0;     // last HTTP code (200 = OK, -1 = WebRequest failed)
string   g_lastErr  = "";
datetime g_lastPost = 0;

// Last bid/ask per symbol, tracked by NAME (Market Watch order can change).
string g_syms[];
double g_lastBid[];
double g_lastAsk[];

//+------------------------------------------------------------------+
//| Find symbol in tracking arrays, -1 if new                        |
//+------------------------------------------------------------------+
int FindSymIdx(const string sym)
{
   int n = ArraySize(g_syms);
   for(int i = 0; i < n; i++)
   {
      if(g_syms[i] == sym)
         return i;
   }
   return -1;
}

//+------------------------------------------------------------------+
//| JSON-escape a symbol name (symbols are normally plain, be safe)   |
//+------------------------------------------------------------------+
string JsonEscape(const string s)
{
   string r = s;
   StringReplace(r, "\\", "\\\\");
   StringReplace(r, "\"", "\\\"");
   return r;
}

//+------------------------------------------------------------------+
//| Chart status text (throttled to ~1/sec when idle)                |
//+------------------------------------------------------------------+
void UpdateComment(int mwTotal, int sentNow)
{
   if(!ShowComment)
      return;
   static datetime lastComment = 0;
   datetime now = TimeCurrent();
   if(now == lastComment && sentNow == 0)
      return;
   lastComment = now;
   string status = "ChartSee TickPush\nAccount: " + g_account +
                   "\nMarket Watch: " + IntegerToString(mwTotal) + " symbols" +
                   "\nLast POST: " + (g_lastCode == 200 ? "200 OK" : ("FAIL " + g_lastErr)) +
                   "\nTicks sent: " + IntegerToString(g_sent);
   Comment(status);
}

//+------------------------------------------------------------------+
//| Expert initialization                                            |
//+------------------------------------------------------------------+
int OnInit()
{
   g_account = ChartSeeAccount;
   StringToLower(g_account);
   if(g_account != "xm" && g_account != "hfm")
      g_account = "xm";
   int ms = TimerMs;
   if(ms < 100)  ms = 100;
   if(ms > 1000) ms = 1000;
   EventSetMillisecondTimer(ms); // int ms - no conversion, 200ms timer
   Print("ChartSee TickPush started | account=", g_account, " | URL=", ChartSeeURL,
         " | If POST fails with 4060, add http://127.0.0.1:8000 to Tools > Options > Expert Advisors > Allow WebRequest.");
   if(ShowComment)
      Comment("ChartSee TickPush starting...");
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization                                          |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
   Comment("");
}

//+------------------------------------------------------------------+
//| Timer: collect changed Market Watch ticks, batch POST them       |
//+------------------------------------------------------------------+
void OnTimer()
{
   int total = SymbolsTotal(true); // true = Market Watch (selected) symbols only
   if(total <= 0)
      return;

   string json = "{\"account_id\":\"" + g_account + "\",\"ticks\":[";
   int added = 0;

   for(int i = 0; i < total; i++)
   {
      string sym = SymbolName(i, true);
      if(StringLen(sym) == 0)
         continue;
      MqlTick tk;
      if(!SymbolInfoTick(sym, tk))
         continue; // no tick yet (market closed / symbol stale)
      int idx = FindSymIdx(sym);
      if(idx >= 0 && SendOnlyChanged)
      {
         if(tk.bid == g_lastBid[idx] && tk.ask == g_lastAsk[idx])
            continue; // unchanged - skip, saves bandwidth
      }
      // Track (new symbol, or changed tick)
      if(idx < 0)
      {
         int n = ArraySize(g_syms);
         ArrayResize(g_syms, n + 1);
         ArrayResize(g_lastBid, n + 1);
         ArrayResize(g_lastAsk, n + 1);
         g_syms[n]    = sym;
         g_lastBid[n] = tk.bid;
         g_lastAsk[n] = tk.ask;
      }
      else
      {
         g_lastBid[idx] = tk.bid;
         g_lastAsk[idx] = tk.ask;
      }
      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      if(digits < 0) digits = 5;
      if(digits > 8) digits = 8;
      if(added > 0)
         json += ",";
      json += "{\"broker_symbol\":\"" + JsonEscape(sym) + "\",\"bid\":" + DoubleToString(tk.bid, digits) +
              ",\"ask\":" + DoubleToString(tk.ask, digits) +
              ",\"time\":" + IntegerToString(tk.time_msc) + "}";
      added++;
   }
   json += "]}";

   if(added == 0)
   {
      UpdateComment(total, 0); // nothing changed - no POST, no spam
      return;
   }

   // --- POST batch to ChartSee ---
   uchar data[];
   StringToCharArray(json, data, 0, WHOLE_ARRAY, CP_UTF8);
   int sz = ArraySize(data);
   if(sz > 0)
      ArrayResize(data, sz - 1); // drop trailing NUL
   uchar result[];
   string headers = "Content-Type: application/json\r\n";
   if(StringLen(ChartSeeToken) > 0)
      headers += "X-ChartSee-Token: " + ChartSeeToken + "\r\n";
   string result_headers;
   ResetLastError();
   int code = WebRequest("POST", ChartSeeURL, headers, 5000, data, result, result_headers);

   if(code == 200)
   {
      g_sent += added;
      g_lastCode = 200;
      g_lastErr  = "";
      g_fail     = 0;
      g_lastPost = TimeCurrent();
   }
   else
   {
      g_fail++;
      g_lastCode = code;
      int err = GetLastError();
      if(code == -1 && err == 4060)
         g_lastErr = "URL not allowed - add http://127.0.0.1:8000 in Tools > Options > Expert Advisors";
      else if(code == 401)
         g_lastErr = "401 - wrong ChartSeeToken";
      else if(code == -1)
         g_lastErr = "WebRequest failed, error " + IntegerToString(err);
      else
         g_lastErr = "HTTP " + IntegerToString(code);
      // Throttle log spam: first failure + every 50th
      if(g_fail == 1 || g_fail % 50 == 0)
         Print("ChartSee TickPush POST failed: ", g_lastErr, " | fails=", g_fail);
   }
   UpdateComment(total, added);
}
//+------------------------------------------------------------------+
