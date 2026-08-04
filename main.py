from fastapi import Depends, FastAPI, HTTPException
from typing import Annotated
from ML_results import predict_new, prepare_features_for_new_article
import auth
from auth import get_current_user
from news_ingest import get_current_news
from Chronos_service import predict_all_horizons, fetch_ohlcv
import time
import numpy as np
from Benchmarking import measure_latency   
from redis_caching import cache

app= FastAPI()
app.include_router(auth.router)  
user_dependency= Annotated[str, Depends(get_current_user)]

@app.get("/features/{ticker}")
@measure_latency
@cache(ttl_seconds=300)
def get_features(ticker: str, user: user_dependency):
    if user is None:
        raise HTTPException(status_code=401, detail="Unauthorized")
    news= get_current_news(ticker)
    if not news:
        raise HTTPException(status_code=404, detail=f"No current news found for {ticker}.")
    return prepare_features_for_new_article(ticker, news[0]["headline"], news[0]["summary"]) 

@app.get("/news/{ticker}")
@measure_latency
@cache(ttl_seconds=300)
def get_news(ticker: str, user: user_dependency):
    if user is None:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return get_current_news(ticker)

@app.get("/predict/{token}")
@measure_latency
@cache(ttl_seconds=300)
def predict(token: str, user: user_dependency):
    if user is None:
        raise HTTPException(status_code=401, detail="Unauthorized")
    news= get_current_news(token)
    if not news:
        raise HTTPException(status_code=404, detail=f"No current news found for {token}.")
    return (predict_new(token, news[0]["headline"], news[0]["summary"]))

@app.get("/forecast/{ticker}")
@measure_latency
@cache(ttl_seconds=300)
def forecast(ticker: str, user: user_dependency):
    if user is None:
        raise HTTPException(status_code=401, detail="Unauthorized")
    results = predict_all_horizons(ticker)
    if not results:
        raise HTTPException(status_code=404, detail=f"No forecast results found for {ticker}.")
    return (results)

@app.get("/candlesticks/{ticker}/{horizon}")
@measure_latency
@cache(ttl_seconds=300)
def get_candlesticks(ticker: str, horizon: str, user: user_dependency):
    if user is None:
        raise HTTPException(status_code=401, detail="Unauthorized")
    
    valid_horizons = ["10min", "1day", "1week"]
    if horizon not in valid_horizons:
        raise HTTPException(status_code=400, detail=f"Invalid horizon. Valid options are: {valid_horizons}")

    if horizon == "10min":
        df = fetch_ohlcv(ticker, interval="10m", period="7d")  # Last 7 days for 10-minute resolution
    elif horizon == "1day":
        df = fetch_ohlcv(ticker, interval="1d", period="5y")  # Last 5 years for daily resolution
    elif horizon == "1week":
        df = fetch_ohlcv(ticker, interval="1wk", period="10y")  # Last 10 years for weekly resolution

    if df.empty:
        raise HTTPException(status_code=404, detail=f"No candlestick data found for {ticker} at {horizon} resolution.")
    
    return df.to_dict(orient="records")