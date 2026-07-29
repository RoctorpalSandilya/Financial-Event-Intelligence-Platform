import torch
import yfinance as yf
import pandas as pd
import numpy as np
from chronos import BaseChronosPipeline, Chronos2Pipeline
import warnings
warnings.filterwarnings("ignore")

# ── Load model once ───────────────────────────────────────────
pipeline = Chronos2Pipeline.from_pretrained(
    "amazon/chronos-2",
    device_map  = "cuda",
    torch_dtype = torch.float32
)

OHLCV_COLS = ["Open", "High", "Low", "Close", "Volume"]


# ══════════════════════════════════════════════════════════════
# DATA FETCHING
# ══════════════════════════════════════════════════════════════

def fetch_ohlcv(ticker: str, interval: str, period: str) -> pd.DataFrame:
    """
    Fetch OHLCV data for a given interval and period.

    interval/period combinations supported by yfinance:
      "1m"  → period max "7d"
      "1h"  → period max "730d"
      "1d"  → period max "max"
    """
    stock = yf.Ticker(ticker)
    df    = stock.history(interval=interval, period=period)[OHLCV_COLS]
    df    = df.dropna()
    return df


# ══════════════════════════════════════════════════════════════
# CORE FORECAST FUNCTION
# ══════════════════════════════════════════════════════════════

def run_forecast(
    df              : pd.DataFrame,
    prediction_length: int,
    ticker          : str = "asset",
    freq            : str | None = None,
    quantiles       : list = [0.1, 0.25, 0.5, 0.75, 0.9]
) -> pd.DataFrame:
    """
    Run Chronos multivariate forecast on OHLCV data using predict_df.
    """
    # Prepare input DataFrame for pipeline.predict_df
    input_df = df.copy()
    if isinstance(input_df.index, pd.DatetimeIndex):
        input_df.index = input_df.index.tz_localize(None)
    input_df = input_df.reset_index()
    
    timestamp_col = input_df.columns[0]
    input_df = input_df.rename(columns={timestamp_col: "timestamp"})
    input_df["timestamp"] = pd.to_datetime(input_df["timestamp"]).dt.tz_localize(None)
    input_df["item_id"] = ticker

    # Run predictions using the official predict_df interface
    pred_df = pipeline.predict_df(
        df=input_df,
        id_column="item_id",
        timestamp_column="timestamp",
        target=OHLCV_COLS,
        prediction_length=prediction_length,
        quantile_levels=quantiles,
        freq=freq
    )

    # Pivot / restructure the long-format output back into the expected wide format
    forecast_cols = {}
    for col in OHLCV_COLS:
        col_df = pred_df[pred_df["target_name"] == col].set_index("timestamp")
        for q in quantiles:
            forecast_cols[f"{col}_q{int(q*100)}"] = col_df[str(q)]
        forecast_cols[f"{col}_mean"] = col_df["predictions"]

    wide_df = pd.DataFrame(forecast_cols)
    return wide_df


# ══════════════════════════════════════════════════════════════
# THREE HORIZON FORECASTS
# ══════════════════════════════════════════════════════════════

def forecast_next_10_minutes(ticker: str) -> pd.DataFrame:
    """
    Forecast next 10 minutes at 1-minute resolution.
    Uses last 7 days of 1-minute data as context.
    """
    print(f"\n[{ticker}] Fetching 1-min data (last 7d)...")
    df = fetch_ohlcv(ticker, interval="1m", period="7d")
    print(f"  Context: {len(df)} 1-min bars")

    result = run_forecast(df, prediction_length=10, ticker=ticker, freq="1min")
    print(f"  Forecast: next 10 minutes")
    return result


def forecast_next_1_day(ticker: str) -> pd.DataFrame:
    """
    Forecast next 24 hours at 1-hour resolution.
    Uses last 2 years of hourly data as context.
    """
    print(f"\n[{ticker}] Fetching 1-hour data (last 2y)...")
    df = fetch_ohlcv(ticker, interval="1h", period="730d")
    print(f"  Context: {len(df)} 1-hour bars")

    result = run_forecast(df, prediction_length=24, ticker=ticker, freq="1h")
    print(f"  Forecast: next 24 hours")
    return result


def forecast_next_1_week(ticker: str) -> pd.DataFrame:
    """
    Forecast next 5 trading days (1 week) at 1-day resolution.
    Uses full available daily history as context.
    """
    print(f"\n[{ticker}] Fetching daily data (full history)...")
    df = fetch_ohlcv(ticker, interval="1d", period="5y")
    print(f"  Context: {len(df)} daily bars")

    result = run_forecast(df, prediction_length=5, ticker=ticker, freq="B")
    print(f"  Forecast: next 5 trading days")
    return result


# ══════════════════════════════════════════════════════════════
# MASTER FUNCTION — ALL THREE HORIZONS AT ONCE
# ══════════════════════════════════════════════════════════════

def predict_all_horizons(ticker: str) -> dict:
    """
    Run all three forecasts for a ticker and return results.

    Returns:
        dict with keys: "10min", "1day", "1week"
        each value is a DataFrame with OHLCV quantile columns
    """
    print(f"\n{'='*60}")
    print(f"  CHRONOS FORECAST: {ticker}")
    print(f"{'='*60}")

    results = {
        "10min": forecast_next_10_minutes(ticker),
        "1day" : forecast_next_1_day(ticker),
        "1week": forecast_next_1_week(ticker)
    }

    return results


# ══════════════════════════════════════════════════════════════
# PRINT RESULTS CLEANLY
# ══════════════════════════════════════════════════════════════

def print_results(ticker: str, results: dict):
    last_close = yf.Ticker(ticker).history(period="1d")["Close"].iloc[-1]

    for horizon, df in results.items():
        label = {"10min": "NEXT 10 MINUTES (1-min bars)",
                 "1day" : "NEXT 24 HOURS (1-hour bars)",
                 "1week": "NEXT 5 TRADING DAYS (daily bars)"}[horizon]

        print(f"\n{'─'*60}")
        print(f"  {label}")
        print(f"{'─'*60}")
        print(f"  {'Timestamp':<25} {'Open':>8} {'High':>8} {'Low':>8} {'Close':>8} {'Volume':>12}")
        print(f"  {'─'*25} {'─'*8} {'─'*8} {'─'*8} {'─'*8} {'─'*12}")

        for ts, row in df.iterrows():
            # Use median (q50) as the point forecast for display
            print(
                f"  {str(ts)[:19]:<25}"
                f" {row['Open_q50']:>8.2f}"
                f" {row['High_q50']:>8.2f}"
                f" {row['Low_q50']:>8.2f}"
                f" {row['Close_q50']:>8.2f}"
                f" {row['Volume_q50']:>12.0f}"
            )

        # Summary for the last step of each horizon
        final_close = df["Close_q50"].iloc[-1]
        final_low   = df["Close_q10"].iloc[-1]
        final_high  = df["Close_q90"].iloc[-1]
        move        = (final_close - last_close) / last_close

        print(f"\n  Summary at end of horizon:")
        print(f"    Current close   : ${last_close:.2f}")
        print(f"    Predicted close : ${final_close:.2f}  ({move:+.2%})")
        print(f"    80% range       : ${final_low:.2f} — ${final_high:.2f}")


# ══════════════════════════════════════════════════════════════
# RUN
# ══════════════════════════════════════════════════════════════

if __name__ == "__main__":
    tickers = ["AAPL", "NVDA", "MSFT"]

    for ticker in tickers:
        results = predict_all_horizons(ticker)
        print(f"Forecasts completed for {ticker}.\n")
        print_results(ticker, results)

        # Save each horizon to CSV
        # for horizon, df in results.items():
        #     filename = f"{ticker}_{horizon}_forecast.csv"
        #     df.to_csv(filename)
        #     print(f"  Saved: {filename}")