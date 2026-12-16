from Benchmarking import measure_latency
import yfinance as yf
import pandas as pd
import numpy as np
from datetime import datetime, time, timedelta
import db_models
from redis_caching import cache

def safe(val):
        """Convert NaN/None to None for clean DB storage."""
        if val is None:
            return None
        if isinstance(val, float) and np.isnan(val):
            return None
        return round(float(val), 6)

def pct_return(df, n_days):
        """Return % change n_days before the last row."""
        if len(df) < n_days + 1:
            return None
        return (df.iloc[-1] - df.iloc[-(n_days+1)]) / df.iloc[-(n_days+1)]

def get_market_return(market_ticker, start, end, n_days=1):
        mdf = yf.Ticker(market_ticker).history(start=start, end=end)
        if len(mdf) < n_days + 1:
            return None
        return (mdf["Close"].iloc[-1] - mdf["Close"].iloc[-(n_days+1)]) / mdf["Close"].iloc[-(n_days+1)]

@measure_latency
@cache(ttl_seconds=300)
def get_post_market_return(ticker, news_date):
    """
    news_date should be the actual news published date (YYYY-MM-DD)
    We calculate returns starting from the next trading day.
    """
    target_date = datetime.strptime(news_date, "%Y-%m-%d")

    # Fetch data from news date to +35 days (to safely cover 20 trading days)
    start = news_date
    end   = (target_date + timedelta(days=35)).strftime("%Y-%m-%d")

    stock = yf.Ticker(ticker)
    df = stock.history(start=start, end=end, interval="1d")

    if df.empty or len(df) < 2:
        print(f"No post-news data for {ticker} after {news_date}")
        return {}

    # Use the first available close as day 0 (usually the news day or next trading day)
    close = df["Close"]
    features = {"ticker": ticker, "date": news_date}

    def forward_return(n_days):
        if len(close) <= n_days:
            return None
        return (close.iloc[n_days] - close.iloc[0]) / close.iloc[0]

    # Raw returns
    features["return_1d"]  = safe(forward_return(1))
    features["return_5d"]  = safe(forward_return(5))
    features["return_20d"] = safe(forward_return(20))

    def market_forward_return(market_ticker, n_days):
        mdf = yf.Ticker(market_ticker).history(start=start, end=end)
        if len(mdf) <= n_days:
            return None
        return (mdf["Close"].iloc[n_days] - mdf["Close"].iloc[0]) / mdf["Close"].iloc[0]

    # Abnormal returns
    mkt_1d  = market_forward_return("^IXIC", 1)
    mkt_5d  = market_forward_return("^IXIC", 5)
    mkt_20d = market_forward_return("^IXIC", 20)

    features["abnormal_return_1d"]  = safe(features["return_1d"]  - mkt_1d)  if features["return_1d"]  is not None and mkt_1d  is not None else None
    features["abnormal_return_5d"]  = safe(features["return_5d"]  - mkt_5d)  if features["return_5d"]  is not None and mkt_5d  is not None else None
    features["abnormal_return_20d"] = safe(features["return_20d"] - mkt_20d) if features["return_20d"] is not None and mkt_20d is not None else None

    # Labels
    features["outperform_market_1d"]  = (features["abnormal_return_1d"]  > 0) if features["abnormal_return_1d"]  is not None else None
    features["outperform_market_5d"]  = (features["abnormal_return_5d"]  > 0) if features["abnormal_return_5d"]  is not None else None
    features["outperform_market_20d"] = (features["abnormal_return_20d"] > 0) if features["abnormal_return_20d"] is not None else None

    features["abnormal_return_gt_2pct_1d"]  = (features["abnormal_return_1d"]  > 0.02) if features["abnormal_return_1d"]  is not None else None
    features["abnormal_return_gt_2pct_5d"]  = (features["abnormal_return_5d"]  > 0.02) if features["abnormal_return_5d"]  is not None else None
    features["abnormal_return_gt_2pct_20d"] = (features["abnormal_return_20d"] > 0.02) if features["abnormal_return_20d"] is not None else None

    return features

def _as_of(df, target_date):
    """Return columns of a yfinance statement DataFrame reported on/before target_date."""
    if df is None or df.empty:
        return []
    idx = df.columns
    target = pd.Timestamp(target_date)
    cols = []
    for c in idx:
        c_naive = c.tz_localize(None) if getattr(c, "tzinfo", None) is not None else c
        if c_naive <= target:
            cols.append(c)
    return sorted(cols, key=lambda c: (c.tz_localize(None) if getattr(c, "tzinfo", None) is not None else c))

def get_point_in_time_fundamentals(stock, target_date, close_price):
    """
    Approximate fundamentals as they stood on target_date, instead of
    stock.info (which always reflects TODAY regardless of the date being
    featurized). Historical statement coverage from yfinance is limited
    (typically the last several quarters), so for older rows some or all
    of these legitimately come back as None — that's intentional: a
    missing value that gets median-imputed is far safer for training than
    silently substituting today's current fundamentals for a past event.
    """
    fundamentals = {
        "market_cap": None, "PE_ratio": None, "debt_to_equity": None,
        "current_ratio": None, "revenue_growth": None,
    }

    # Market cap: historical shares outstanding * historical close price.
    try:
        shares_df = stock.get_shares_full(
            start=(target_date - timedelta(days=400)).strftime("%Y-%m-%d"),
            end=(target_date + timedelta(days=1)).strftime("%Y-%m-%d"),
        )
        if shares_df is not None and len(shares_df) and close_price is not None:
            idx = shares_df.index
            target = pd.Timestamp(target_date)
            idx_naive = idx.tz_localize(None) if getattr(idx, "tz", None) is not None else idx
            mask = idx_naive <= target
            if mask.any():
                shares_asof = shares_df[mask].iloc[-1]
                fundamentals["market_cap"] = safe(close_price * shares_asof)
    except Exception as e:
        print(f"  get_shares_full lookup failed for {target_date}: {e}")

    # Debt-to-equity / current ratio: most recent quarterly balance sheet as of target_date.
    try:
        bs = stock.quarterly_balance_sheet
        cols = _as_of(bs, target_date)
        if cols:
            col = cols[-1]
            total_debt = bs.loc["Total Debt", col] if "Total Debt" in bs.index else None
            equity     = bs.loc["Stockholders Equity", col] if "Stockholders Equity" in bs.index else None
            cur_assets = bs.loc["Current Assets", col] if "Current Assets" in bs.index else None
            cur_liab   = bs.loc["Current Liabilities", col] if "Current Liabilities" in bs.index else None

            if pd.notna(total_debt) and pd.notna(equity) and equity != 0:
                fundamentals["debt_to_equity"] = safe(total_debt / equity)
            if pd.notna(cur_assets) and pd.notna(cur_liab) and cur_liab != 0:
                fundamentals["current_ratio"] = safe(cur_assets / cur_liab)
    except Exception as e:
        print(f"  quarterly_balance_sheet lookup failed for {target_date}: {e}")

    # Revenue growth: YoY vs. the same quarter one year prior.
    try:
        fin = stock.quarterly_financials
        cols = _as_of(fin, target_date)
        if fin is not None and "Total Revenue" in fin.index and len(cols) >= 5:
            rev_now   = fin.loc["Total Revenue", cols[-1]]
            rev_prior = fin.loc["Total Revenue", cols[-5]]
            if pd.notna(rev_now) and pd.notna(rev_prior) and rev_prior != 0:
                fundamentals["revenue_growth"] = safe((rev_now - rev_prior) / abs(rev_prior))
    except Exception as e:
        print(f"  quarterly_financials lookup failed for {target_date}: {e}")

    # PE ratio: price / trailing-4-quarter reported EPS as of target_date.
    try:
        eps_hist = stock.get_earnings_dates(limit=40)
        if eps_hist is not None and not eps_hist.empty and "Reported EPS" in eps_hist.columns:
            idx = eps_hist.index
            target = pd.Timestamp(target_date)
            idx_naive = idx.tz_localize(None) if getattr(idx, "tz", None) is not None else idx
            past_eps = eps_hist[(idx_naive <= target) & eps_hist["Reported EPS"].notna()]
            if len(past_eps) >= 4 and close_price is not None:
                ttm_eps = past_eps["Reported EPS"].iloc[:4].sum()
                if ttm_eps:
                    fundamentals["PE_ratio"] = safe(close_price / ttm_eps)
    except Exception as e:
        print(f"  get_earnings_dates lookup failed for {target_date}: {e}")

    return fundamentals

@measure_latency
@cache(ttl_seconds=300)
def get_all_features(ticker: str, date: str) -> dict:
    target_date = datetime.strptime(date, "%Y-%m-%d")

    start = (target_date - timedelta(days=120)).strftime("%Y-%m-%d")
    end   = (target_date + timedelta(days=1)).strftime("%Y-%m-%d")

    stock = yf.Ticker(ticker)
    df    = stock.history(start=start, end=end, interval="1d")

    if df.empty:
        print(f"No data for {ticker} on {date}")
        return {}

    features = {"ticker": ticker, "date": date}

    close = df["Close"]

    features["return_1d_before"]  = safe(pct_return(close, 1))
    features["return_5d_before"]  = safe(pct_return(close, 5))
    features["return_20d_before"] = safe(pct_return(close, 20))

    daily_returns = close.pct_change()

    features["volatility_5d"]  = safe(daily_returns.tail(5).std()  * np.sqrt(252))
    features["volatility_20d"] = safe(daily_returns.tail(20).std() * np.sqrt(252))
    features["volatility_60d"] = safe(daily_returns.tail(60).std() * np.sqrt(252))

    high  = df["High"]
    low   = df["Low"]
    prev_close = close.shift(1)

    tr = pd.concat([
        high - low,                        # high - low
        (high - prev_close).abs(),         # high - prev close
        (low  - prev_close).abs()          # low  - prev close
    ], axis=1).max(axis=1)

    features["ATR"] = safe(tr.tail(14).mean())

    volume = df["Volume"]

    features["volume_today"]    = safe(volume.iloc[-1])
    features["avg_volume_20d"]  = safe(volume.tail(20).mean())
    features["relative_volume"] = safe(
        volume.iloc[-1] / volume.tail(20).mean()
        if volume.tail(20).mean() != 0 else None
    )

    features["SMA10"] = safe(close.tail(10).mean())
    features["SMA20"] = safe(close.tail(20).mean())
    features["SMA50"] = safe(close.tail(50).mean())

    features["EMA20"] = safe(close.ewm(span=20, adjust=False).mean().iloc[-1])

    delta     = close.diff()
    gain      = delta.clip(lower=0)
    loss      = (-delta).clip(lower=0)
    avg_gain  = gain.tail(14).mean()
    avg_loss  = loss.tail(14).mean()
    rs        = avg_gain / avg_loss if avg_loss != 0 else 0
    rsi       = 100 - (100 / (1 + rs))
    features["RSI"] = safe(rsi)

    ema12           = close.ewm(span=12, adjust=False).mean()
    ema26           = close.ewm(span=26, adjust=False).mean()
    macd_line       = ema12 - ema26
    signal_line     = macd_line.ewm(span=9, adjust=False).mean()
    features["MACD"]        = safe(macd_line.iloc[-1])
    features["MACD_signal"] = safe(signal_line.iloc[-1])
    features["MACD_hist"]   = safe((macd_line - signal_line).iloc[-1])

    features["SP500_return"]   = safe(get_market_return("^GSPC",  start, end))
    features["NASDAQ_return"]  = safe(get_market_return("^IXIC",  start, end))

    vix_df = yf.Ticker("^VIX").history(start=start, end=end)
    features["VIX_level"] = safe(vix_df["Close"].iloc[-1] if not vix_df.empty else None)

    pit_fundamentals = get_point_in_time_fundamentals(
        stock, target_date, close_price=close.iloc[-1]
    )
    features["market_cap"]      = pit_fundamentals["market_cap"]
    features["PE_ratio"]        = pit_fundamentals["PE_ratio"]
    features["debt_to_equity"]  = pit_fundamentals["debt_to_equity"]
    features["current_ratio"]   = pit_fundamentals["current_ratio"]
    features["revenue_growth"]  = pit_fundamentals["revenue_growth"]

    return features

if __name__ == "__main__":
    conn, cursor = db_models.get_db_connection()
    db_models.create_market_table(cursor)
    db_models.create_market_table2(cursor)
    cursor.execute("SELECT COUNT(*) FROM news")
    total_rows = cursor.fetchone()[0]

    cursor.execute("SELECT DISTINCT news_id FROM market")
    already_done = set(row[0] for row in cursor.fetchall())
    print(f"Already processed: {len(already_done)} rows — skipping these")

    for row in range(1, total_rows + 1):
        if row in already_done:
            continue
        cursor.execute("SELECT Company_id, Published_date FROM news WHERE id= %s", (row,))
        result = cursor.fetchone()
        if result is None:
            print(f"No news found for row {row}. Skipping.")
            continue
        ticker, published_date = result
        date_before = (published_date - timedelta(days=1)).strftime("%Y-%m-%d")  # pre-news features
        date_after  = (published_date + timedelta(days=1)).strftime("%Y-%m-%d")  # post-news returns

        features_before = get_all_features(ticker, date_before)
        features_after  = get_post_market_return(ticker, date_after)
        db_models.insert_market(cursor, row, ticker, date_before, features_before)
        db_models.insert_market2(cursor, row, ticker, date_after, features_after)
        if row % 100 == 0:
            conn.commit()
            print(f"Processed {row} out of {total_rows} rows.")