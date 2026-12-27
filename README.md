# ORACLE — Bitcoin Forecasting Intelligence

[Launch ORACLE](https://tbenitz.github.io/bitcoin-risk-sentinel/) · [Open the original Forecast Lab](https://tbenitz.github.io/bitcoin-risk-sentinel/classic.html)

ORACLE is a static research application. Use the same browser profile and URL to build a local track record. No account, wallet or paid API is required. The original app and its background public archive are independent of ORACLE. Existing shared review links still open the original viewer.

## First run

1. Open `index.html` on GitHub Pages. ORACLE imports a compressed snapshot of completed Coinbase Exchange BTC-USD candles and requests newer and missing observations. It rejects malformed candles, deduplicates UTC close timestamps and excludes origins that cross gaps.
2. Let the Balanced research queue finish. Each of the six horizons must save its own study before the first live batch. Pause and resume from the header. The browser checkpoints work during a study and keeps completed studies.
3. Read **Improve** to compare the benchmark and challenger on the final segment. A flat median is an intentional outcome whenever the unchanged-price reference wins the promotion rule. The most probable return category can still be bullish, bearish or sideways.
4. Use **History** to inspect exact inputs. **Accuracy** uses resolved live rolling forecasts. **Backtesting** runs isolated explorations. **Revisions** separately tracks a fixed future minute. **Data** exports and merges trusted database backups. Keep backups because private browsing, browser cleanup and eviction can erase IndexedDB.

## Data

The bundled snapshot contains 3,650 daily, 8,758 hourly, 5,369 quarter-hour, 864 five-minute and 1,440 minute bars fetched on December 27, 2026. It is an offline historical input, never a substitute for confirming a recent live close. Rows are [UTC close in seconds, open, high, low, close, BTC volume]. The embedded gzip file decodes through DecompressionStream. Supplementary ticker, market-cap and futures snapshots are displayed separately. They have no aligned historical features in this build.

- [Coinbase Exchange candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) and [rate limits](https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits). Requests use short UTC ranges, throttling and a bounded retry. Coinbase can omit intervals without trades.
- [Coinbase ticker](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker), [CoinGecko](https://docs.coingecko.com/reference/simple-price), [Deribit](https://docs.deribit.com/api-reference/market-data/public-ticker). A CoinGecko demo key is optional, session-only, and excluded from backups.
- Price references are fully closed Coinbase minutes. Target minutes are measured from those references. No nearest-candle or current-price substitution occurs. Missing outcomes remain unresolved and retry when the application next runs.

## Validation design

| Horizon | Input resolution | Target steps |
| --- | --- | --- |
| 1 hour | 15 minutes | 4 |
| 24 hours | Hourly | 24 |
| 3, 5, 7, 30 days | Daily | 3, 5, 7, 30 |

A training prefix supplies causal features. Subsequent forecast origins have non-overlapping return windows. Chronological sections select configurations, fit ensemble weights, estimate a residual scale, then compare locked candidates. A fit only consumes training labels observed by its origin. A rolling fit may use earlier completed evaluations. Later production reviews require at least 16 fresh horizon periods after the previous cutoff. After three unsuccessful reviews the wait doubles. Changing settings does not unlock a second independent test on an old period.

Each family has its own implementation and configuration grid. Variants advance on validation MAPE or risk loss. Similar output vectors are grouped before comparing singles, equal, inverse-error, recency, constrained and eligible regime-dependent blends. The stack uses a bounded forward search. The point channel uses MAPE. Risk uses multiclass Brier or quantile loss. A selected single model can have 100% weight. Historical ranking alone cannot promote it.

Both channels use a conservative, review-count-adjusted paired standard-error hurdle and a relative improvement threshold. This heuristic is sensitive to sample size and serial dependence. It is not a formal guarantee against selection bias. The selected policy's score on the promotion period is descriptive. Live results and the challenger’s locked test results are labeled separately.

Risk forecasts moment-match model means and variances in log-return space. The mean, three classes and intervals use this distribution. A separate point estimator can disagree. The calibration segment scales standardized residuals with ten prior observations of unit variance and a minimum sample of 20. Non-overlapping live residuals from matching policies enter after 20 observations. Fixed targets scale the nearest model’s log drift and variance by remaining time. Touch estimates use seeded discrete paths. Fat tails, changes in volatility and unobserved intrabar moves can make these estimates unreliable.

## Run and verify

Serve the repository root with `npm run serve` or GitHub Pages. Use Chrome on HTTPS or localhost with IndexedDB, Web Workers and DecompressionStream enabled. WebAssembly accelerates sums of squares. The Maximum preset can run tanh feature projections in WebGPU. The readout is trained on CPU. Larger recurrent and transformer models are excluded. The research queue runs sequentially. Idle mode rotates parameter candidates within the configured search budget. Training-period diagnostics use up to twelve early walk-forward origins and do not affect model selection. Historical replays can request additional observations for the selected range. Older audits load on demand. Memory settings are estimates, not browser-enforced caps. Scheduled checks require an open, awake browser. Saved research is stored on the device and is never pushed by the foreground app.

Run `npm test` on Node 22 or later. The tests include replay of real candles, comparison of full-history and truncated-history model forecasts, checkpoint replay, non-overlap, promotion checks, exact-close settlement, legacy behavior and the publication gate. The legacy archive continues on its existing schedule.

## Original Forecast Lab

### One chart, automatic predictions

**Open** [Classic](https://tbenitz.github.io/bitcoin-risk-sentinel/classic.html)

The app is intentionally simple: **the computer predicts automatically** using *real, completed BTC/USD market candles*; you can optionally draw a purple prediction **one time** and leave it on screen. The app then watches Bitcoin, verifies each forecast against **actual future completed candles**, records the results, and adjusts **future** method weights after enough completed results exist. There is **only one graph**. Previous results are one click away in a separate window.

## What you'll see

- **Gold:** the model's forecast, frozen before the later prices are known.
- **Blue:** live/verified BTC price movement after the forecast, at original timestamps.
- **Purple:** optional line you draw over the *remaining future* portion of that existing model forecast. **Your line is saved and pinned** to the chart on mouse release. It stays there even if the system makes additional automatic predictions. You never need to draw again to keep automatic forecasting running.
- **Green:** the actual, historical Coinbase/Kraken prices used as input.
- **Four small numbers:** predicted move, observed move, verified error, completed-forecast learning count.

The chart stays on your pinned drawing even after the prediction ends, so you can see the outcome. Press **Go to newest forecast** when **you** want to return to live automatic forecasts. Previous predictions are accessible via **See all results**, not an endless scrolling page.

## How it actually predicts and scores

1. Gets **real, completed** public BTC/USD candles (Coinbase Exchange, Kraken fallback) at the selected horizon (1h/6h/24h/7d). Historical candles are fetched in batches smaller than Coinbase's 300-row maximum.
2. Generates a frozen prediction using a real on-device Timestral-5M ONNX model (if initialized) combined with price-history analog and momentum methods, never invented market observations. Timestral downloads about 21 MB for local WASM inference; if it fails, history-based methods are clearly indicated.
3. Once the subsequent candles **actually close**, it saves exact matching observed prices and scores mean absolute percentage error and directional accuracy; future samples are never counted as correct or incorrect prematurely.
4. Recalibrates **only later forecasts** after at least 8 completed and independently scored forecasts per method. The forecasts already saved are never changed. A no-change baseline may outperform fancier methods, and the app can shrink toward it.
5. Keeps your saved records (including drawings) in your browser. Selecting history *does not* stop automatic background forecasts. Drawings are attached to one existing model record, **not** created as a separate new prediction that gets replaced when the next market candle closes.

This is a probability/forecasting experiment and **cannot promise profitable predictions**.

## Automatic public history, including when the site is closed

A new GitHub Actions workflow (`.github/workflows/public-forecast.yml`) tries to run at **:17 and :47 every hour** (best effort; GitHub may delay or suspend scheduled jobs). It independently fetches completed Coinbase candles, creates one public **historical-pattern + momentum** forecast, grades outcomes that have since closed, and commits the append-only **frozen prediction ledger** at `data/public-history.json` with a maximum of 350 recent records. It does **not** claim that Timestral ran on GitHub. There is no account, wallet, cloud Worker, or API key required.

Anyone visiting the site can open **See all results → Public archive** to review these public forecasts and see their actual outcomes. The public archive initially has no entries until GitHub Actions successfully runs. If scheduled actions are disabled or repository `GITHUB_TOKEN` lacks `contents: write`, go to **Actions → Public BTC forecast history**, enable workflows/permissions as needed, and run it once using **Run workflow**.

Browser forecasts can run every newly completed market candle while the tab is open; **scheduled public forecasts run separately**. Opening your saved results later backfills real prices to score them. A closed browser cannot keep its on-device Timestral session running, but the public GitHub Actions job can keep its simpler historical-model archive updated.

GitHub Pages is public and static. Locally drawn predictions stay *private to that browser* unless you use **Share selected**, which copies a read-only link containing the frozen prediction; others opening it can verify its results. Public results are shared automatically by the scheduled workflow.

## Optional DeepSeek web sentiment

Settings include an optional direct DeepSeek key and scheduled live news searches. **News analysis does not secretly alter the price forecast.** It is a separate sentiment signal, with per-check token estimates, total session projections, actual token counts, and best-effort budget caps. No proxy/Cloudflare Worker is required. Some browsers/providers may block direct requests with CORS; the app will report this honestly rather than fake a result. The key lives in `sessionStorage` only and never enters GitHub or shared links.

Risk alerts for a 24h drop or a fast candle jump also live under Settings.

## Deployment & files

- `classic.html` — the single-screen, single-chart user interface.
- `app.js` — live exchange feeds, automatic forecasting, pinned drawings, persistence, optional DeepSeek, and review dialogs.
- `forecast-core.js` — deterministic preprocessing, on-device forecast blending, frozen results, closed-candle scoring and adaptation.
- `timestral-worker.js` and `timestral-prep.js` — client-only Timestral-5M ONNX inference.
- `scripts/publish-forecasts.cjs` — GitHub Actions public archive job, no secrets.
- `data/public-history.json` — publicly reviewable, timestamped forecasts; empty until the first workflow success.
- `.github/workflows/ci.yml`, `.github/workflows/public-forecast.yml` — tests and the scheduled public archive.

Set GitHub **Settings → Pages → Deploy from main branch `/`**. The static dashboard works without installing Node; the scheduled archiver runs in GitHub Actions with Node 22.

Run local tests: `npm test`. These verify pinned-sketch logic, non-retroactive scoring, real-data-only public archive, model preprocessing, and UI integrity. A browser smoke test uses **intercepted/mock market prices and model replies** to verify interaction, not live-market forecasting skill.

**Research only, not financial advice. No automated trading or wallet access.** Predictions are uncertain and can underperform a simple unchanged-price baseline.
