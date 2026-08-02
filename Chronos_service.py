import time as time_module
from functools import wraps
import torch
import yfinance as yf
import pandas as pd
import numpy as np
from chronos import Chronos2Pipeline
from dataclasses import dataclass
import warnings
warnings.filterwarnings("ignore")
from Benchmarking import measure_latency


# ── Load model once ───────────────────────────────────────────
pipeline = Chronos2Pipeline.from_pretrained(
    "amazon/chronos-2",
    device_map  = "cuda",
    torch_dtype = torch.float32
)

OHLCV_COLS = ["Open", "High", "Low", "Close", "Volume"]
QUANTILES  = [0.1, 0.25, 0.5, 0.75, 0.9]


# ══════════════════════════════════════════════════════════════
# RETURN TYPE — plain Python object, no numpy
# ══════════════════════════════════════════════════════════════

@dataclass
class OHLCVForecast:
    """
    Clean Python object holding one horizon's forecast.
    All values are plain Python floats/ints — no numpy.
    """
    ticker         : str
    horizon        : str          # "10min", "1day", "1week"
    timestamps     : list[str]    # ISO timestamp strings
    forecasts      : list[dict]   # one dict per future step

    def get_step(self, step: int) -> dict:
        """Get forecast for a specific step (0-indexed)."""
        return self.forecasts[step]

    def get_series(self, col: str, quantile: str = "q50") -> list[float]:
        """Get a full series e.g. get_series('Close', 'q50')."""
        return [step[col][quantile] for step in self.forecasts]

    def summary(self) -> dict:
        """Last step summary — predicted end-of-horizon values."""
        return {
            "ticker"     : self.ticker,
            "horizon"    : self.horizon,
            "last_step"  : self.timestamps[-1],
            "open_q50"   : self.forecasts[-1]["Open"]["q50"],
            "high_q50"   : self.forecasts[-1]["High"]["q50"],
            "low_q50"    : self.forecasts[-1]["Low"]["q50"],
            "close_q50"  : self.forecasts[-1]["Close"]["q50"],
            "volume_q50" : self.forecasts[-1]["Volume"]["q50"],
            "close_q10"  : self.forecasts[-1]["Close"]["q10"],
            "close_q90"  : self.forecasts[-1]["Close"]["q90"],
        }


@dataclass
class AllHorizonsForecast:
    """Master return object holding all three horizons."""
    ticker : str
    min10  : OHLCVForecast
    day1   : OHLCVForecast
    week1  : OHLCVForecast

    def __getitem__(self, key: str) -> OHLCVForecast:
        return {"10min": self.min10, "1day": self.day1, "1week": self.week1}[key]


# ══════════════════════════════════════════════════════════════
# DATA FETCHING
# ══════════════════════════════════════════════════════════════

def fetch_ohlcv(ticker: str, interval: str, period: str) -> pd.DataFrame:
    stock = yf.Ticker(ticker)
    df    = stock.history(interval=interval, period=period)[OHLCV_COLS]
    df    = df.dropna()
    # Strip timezone for Chronos compatibility
    if isinstance(df.index, pd.DatetimeIndex) and df.index.tz is not None:
        df.index = df.index.tz_localize(None)
    return df


# ══════════════════════════════════════════════════════════════
# PREPARE INPUT FOR predict_df
# ══════════════════════════════════════════════════════════════

def prepare_input_df(df: pd.DataFrame, ticker: str) -> pd.DataFrame:
    """
    Convert OHLCV DataFrame into the long format predict_df expects:
    columns: item_id, timestamp, Open, High, Low, Close, Volume
    """
    input_df = df.copy().reset_index()
    timestamp_col = input_df.columns[0]
    input_df = input_df.rename(columns={timestamp_col: "timestamp"})
    input_df["timestamp"] = pd.to_datetime(input_df["timestamp"]).dt.tz_localize(None)
    input_df["item_id"]   = ticker
    return input_df


# ══════════════════════════════════════════════════════════════
# PARSE predict_df OUTPUT → OHLCVForecast
# ══════════════════════════════════════════════════════════════

def parse_forecast(pred_df: pd.DataFrame, ticker: str, horizon: str) -> OHLCVForecast:
    """
    Convert predict_df long-format output into a clean OHLCVForecast object.

    predict_df returns columns:
      item_id, timestamp, target_name, mean, 0.1, 0.25, 0.5, 0.75, 0.9
    """
    # Get all unique future timestamps in order
    timestamps = sorted(pred_df["timestamp"].unique())

    forecasts = []
    for ts in timestamps:
        step_df = pred_df[pred_df["timestamp"] == ts]
        step    = {}

        for col in OHLCV_COLS:
            col_row = step_df[step_df["target_name"] == col]
            if col_row.empty:
                step[col] = {f"q{int(q*100)}": None for q in QUANTILES}
                step[col]["mean"] = None
                continue

            row = col_row.iloc[0]
            step[col] = {
                f"q{int(q*100)}": float(row[str(q)]) if str(q) in row.index else None
                for q in QUANTILES
            }
            step[col]["mean"] = float(row["mean"]) if "mean" in row.index else None

        forecasts.append(step)

    return OHLCVForecast(
        ticker     = ticker,
        horizon    = horizon,
        timestamps = [str(ts)[:19] for ts in timestamps],
        forecasts  = forecasts
    )


# ══════════════════════════════════════════════════════════════
# CORE FORECAST FUNCTION
# ══════════════════════════════════════════════════════════════

def run_forecast(
    df               : pd.DataFrame,
    ticker           : str,
    horizon          : str,
    prediction_length: int,
    freq             : str
) -> OHLCVForecast:
    input_df = prepare_input_df(df, ticker)

    pred_df = pipeline.predict_df(
        df                = input_df,
        id_column         = "item_id",
        timestamp_column  = "timestamp",
        target            = OHLCV_COLS,     # all 5 series at once
        prediction_length = prediction_length,
        quantile_levels   = QUANTILES,
        freq              = freq
    )

    return parse_forecast(pred_df, ticker, horizon)


# ══════════════════════════════════════════════════════════════
# THREE HORIZON FORECASTS
# ══════════════════════════════════════════════════════════════
@measure_latency
def forecast_next_10_minutes(ticker: str) -> OHLCVForecast:
    print(f"  [{ticker}] 1-min data (last 7d)...")
    df = fetch_ohlcv(ticker, interval="1m", period="7d")
    print(f"    Context: {len(df)} bars → forecasting 10 steps")
    return run_forecast(df, ticker, "10min", prediction_length=10, freq="1min")


@measure_latency
def forecast_next_1_day(ticker: str) -> OHLCVForecast:
    print(f"  [{ticker}] 1-hour data (last 2y)...")
    df = fetch_ohlcv(ticker, interval="1h", period="730d")
    print(f"    Context: {len(df)} bars → forecasting 24 steps")
    return run_forecast(df, ticker, "1day", prediction_length=24, freq="1h")


@measure_latency
def forecast_next_1_week(ticker: str) -> OHLCVForecast:
    print(f"  [{ticker}] Daily data (last 5y)...")
    df = fetch_ohlcv(ticker, interval="1d", period="5y")
    print(f"    Context: {len(df)} bars → forecasting 5 steps")
    return run_forecast(df, ticker, "1week", prediction_length=5, freq="B")


# ══════════════════════════════════════════════════════════════
# MASTER FUNCTION
# ════════════════════════════════════

@measure_latency
def predict_all_horizons(ticker: str) -> AllHorizonsForecast:
    """
    Run all three forecasts for a ticker.

    Returns:
        AllHorizonsForecast — a plain Python object, no numpy
        Access via: result.min10, result.day1, result.week1
        Or:         result["10min"], result["1day"], result["1week"]
    """
    print(f"\n{'='*60}")
    print(f"  CHRONOS-2 FORECAST: {ticker}")
    print(f"{'='*60}")

    return AllHorizonsForecast(
        ticker = ticker,
        min10  = forecast_next_10_minutes(ticker),
        day1   = forecast_next_1_day(ticker),
        week1  = forecast_next_1_week(ticker)
    )


# ══════════════════════════════════════════════════════════════
# PRINT RESULTS
# ══════════════════════════════════════════════════════════════

def print_results(result: AllHorizonsForecast):
    last_close = yf.Ticker(result.ticker).history(period="1d")["Close"].iloc[-1]

    labels = {
        "10min": "NEXT 10 MINUTES (1-min bars)",
        "1day" : "NEXT 24 HOURS (1-hour bars)",
        "1week": "NEXT 5 TRADING DAYS (daily bars)"
    }

    for key in ["10min", "1day", "1week"]:
        fc = result[key]
        print(f"\n{'─'*65}")
        print(f"  {labels[key]}")
        print(f"{'─'*65}")
        print(f"  {'Timestamp':<22} {'Open':>8} {'High':>8} {'Low':>8} {'Close':>8} {'Volume':>12}")
        print(f"  {'─'*22} {'─'*8} {'─'*8} {'─'*8} {'─'*8} {'─'*12}")

        for ts, step in zip(fc.timestamps, fc.forecasts):
            print(
                f"  {ts:<22}"
                f" {step['Open']['q50']:>8.2f}"
                f" {step['High']['q50']:>8.2f}"
                f" {step['Low']['q50']:>8.2f}"
                f" {step['Close']['q50']:>8.2f}"
                f" {step['Volume']['q50']:>12.0f}"
            )

        s    = fc.summary()
        move = (s["close_q50"] - last_close) / last_close
        print(f"\n  End-of-horizon summary:")
        print(f"    Current close   : ${last_close:.2f}")
        print(f"    Predicted close : ${s['close_q50']:.2f}  ({move:+.2%})")
        print(f"    80% range       : ${s['close_q10']:.2f} — ${s['close_q90']:.2f}")


# ══════════════════════════════════════════════════════════════
# RUN
# ══════════════════════════════════════════════════════════════

if __name__ == "__main__":
    tickers = ["AAPL"]

    for ticker in tickers:
        result = predict_all_horizons(ticker)

        # ── Access as plain Python object ──────────────────────
        print(f"\n10-min forecast steps : {len(result.min10.forecasts)}")
        print(f"1-day  forecast steps : {len(result.day1.forecasts)}")
        print(f"1-week forecast steps : {len(result.week1.forecasts)}")

        # Get a specific value — all plain Python floats
        close_tomorrow = result.day1.forecasts[0]["Close"]["q50"]
        print(f"Predicted close (1h from now): ${close_tomorrow:.2f}")

        # Get a full series as a plain Python list
        close_series = result.week1.get_series("Close", "q50")
        print(f"Weekly close forecasts: {close_series}")

        # Get summary dict
        print(f"\n5-day summary: {result.week1.summary()}")

        print_results(result)