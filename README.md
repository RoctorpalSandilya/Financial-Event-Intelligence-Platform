# Financial Event Intelligence Platform

## Overview

The Financial Event Intelligence Platform is an advanced machine learning system designed to analyze financial news and market events to predict stock price movements. By combining natural language processing, sentiment analysis, and gradient boosting algorithms, the platform delivers real-time insights into market-moving financial events and provides accurate price forecasting.

**Version: V1**

---

## Key Features

### 1. Real-Time News Intelligence and Sentiment Analysis

- **Live News Ingestion**: Continuously retrieves financial news from Finnhub and multiple financial data APIs
- **Sentiment Analysis**: Utilizes FinBERT transformer model to extract precise sentiment signals (positive, negative, neutral) from financial news articles
- **Event Extraction**: Powered by Ollama LLM, automatically identifies and extracts market-critical events (earnings reports, regulatory changes, mergers, leadership changes)
- **Importance**: Sentiment and event extraction serve as primary indicators of market sentiment shifts before price movements occur

### 2. Intelligent Document Retrieval and Context Augmentation

- **RAG (Retrieval-Augmented Generation)**: Implements semantic similarity search using HuggingFace embeddings to find contextually relevant historical news articles
- **Company Context Service**: Enriches predictions with relevant company-specific information and historical context
- **Importance**: Contextual information significantly improves prediction accuracy by providing historical patterns and company-specific market behaviors

### 3. Advanced Feature Engineering and Market Analysis

- **OHLC Calculations**: Generates Open, High, Low, Close prices and daily returns for comprehensive market analysis
- **Technical Indicators**: Computes volatility, moving averages, and other market microstructure features
- **Embedding Generation**: Converts news text into dense vector representations using HuggingFace models for machine learning pipelines
- **Importance**: Rich feature sets enable the ML model to capture non-linear market relationships and improve predictive power

### 4. Dual-Horizon Price Forecasting

- **Chronos Time Series Forecasting**: Predicts stock prices across multiple horizons (10 minutes, 1 day, 1 week)
- **Flexible Timeframes**: Supports intraday and multi-day forecasting for different trading strategies
- **Importance**: Multiple time horizons allow traders to optimize strategies for both short-term and medium-term trading

### 5. XGBoost Classification and Regression Models

- **Direction Prediction**: Classification model predicts whether stock price will move up or down
- **Price Movement Regression**: Regression model estimates the magnitude of price changes
- **Feature Integration**: Incorporates sentiment scores, extracted events, embeddings, and market features for comprehensive predictions
- **Importance**: Ensemble approach combines statistical rigor with machine learning sophistication

### 6. Authentication and User Management

- **JWT-Based Authentication**: Implements secure token-based authentication for API endpoints
- **User Account Management**: Supports signup, login, and profile management
- **Session Management**: Maintains secure user sessions across the platform

### 7. Performance Optimization and Scalability

- **Redis Caching Layer**: Caches computed features, prediction results, and news articles to dramatically improve response times
- **Asynchronous Processing**: Kafka-based pipeline for non-blocking news ingestion and NLP processing
- **Database Optimization**: PostgreSQL backend with optimized indexing for fast queries
- **Importance**: Caching and optimization enable the system to handle concurrent users and provide sub-second responses for cached queries

---

## System Architecture

```
                     Financial Event Intelligence Platform
================================================================================

                           +----------------------+
                           |   Streamlit Frontend |
                           |  Dashboard / Charts  |
                           +----------+-----------+
                                      |
                                      | REST APIs + JWT
                                      |
                           +----------v-----------+
                           |    FastAPI Backend   |
                           | Authentication Layer |
                           +----------+-----------+
                                      |
    -------------------------------------------------------------------
    |                 |                    |                 |          |
    |                 |                    |                 |          |
+-------v------+  +-------v-------+   +--------v------+  +-------v------+  |
| News Service |  | Prediction API |   | Forecast API  |  | User Service |  |
| Finnhub/API  |  | Feature Build  |   | Chronos       |  | Login/Signup |  |
+-------+------+  +-------+-------+   +--------+------+  +-------+------+  |
        |                 |                    |                 |          |
        |                 |                    |                 |          |
        |                 |                    |                 |          |
        |         -----------------------------                  |          |
        |         |            |            |                     |          |
        |         |            |            |                     |          |
+-------v------+  +v----------+ +v---------+ +v----------------+  |          |
| FinBERT      |  | Event      | |Embedding | | Market Features |  |          |
| Sentiment    |  | Extraction | | Generation| | OHLC / Returns |  |          |
+-------+------+  | Ollama LLM | | HuggingFace| +-------+--------+  |          |
        |         +------+-----+ +-----+-----+         |           |          |
        |                |             |               |           |          |
        |                +-------------+---------------+-----------+----------+
        |                              |
        |                     +--------v--------+
        |                     | RAG Retrieval   |
        |                     | Similar News    |
        |                     | Company Context |
        |                     +--------+--------+
        |                              |
        |                     +--------v--------+
        |                     | XGBoost Models  |
        |                     | Classification  |
        |                     | Regression      |
        |                     +--------+--------+
        |                              |
        |                     +--------v--------+
        |                     | Prediction      |
        |                     | Response        |
        |                     +-----------------+
        |
        |
+-------v---------------------------------------------------------------+
|                           PostgreSQL Database                         |
|  Users | News | Market Data | Events | Embeddings | Features | Models |
+-------------------------------+---------------------------------------+
                                |
                    +-----------v-----------+
                    | Redis Cache           |
                    | News / Features / RAG |
                    | Prediction Results    |
                    +-----------+-----------+
                                |
                    +-----------v-----------+
                    | Kafka (Async Pipeline)|
                    | News -> NLP -> Embed  |
                    | -> Feature Generation |
                    +-----------+-----------+
                                |
                    +-----------v-----------+
                    | Docker / Docker Compose|
                    +------------------------+

================================================================================
```

### Architecture Components

**Frontend Layer**
- Streamlit-based dashboard for data visualization and interactive analysis
- Real-time charts and performance metrics display

**API Gateway**
- FastAPI backend providing RESTful endpoints with JWT authentication
- Request validation and rate limiting

**Core Services**
- News Ingestion: Fetches and processes financial news from external APIs
- Prediction Service: Generates price movement predictions using ML models
- Forecast Service: Provides multi-horizon price forecasts using Chronos
- User Service: Manages authentication and user profiles

**NLP & ML Pipeline**
- FinBERT Sentiment Analysis: Extracts emotional signals from news
- Event Extraction: Identifies key financial events using LLM processing
- Embedding Generation: Creates vector representations for semantic search
- Feature Engineering: Computes technical indicators and market statistics

**Data Processing**
- RAG System: Retrieves contextually similar news for enrichment
- XGBoost Models: Classifies price direction and predicts price movements

**Data Layer**
- PostgreSQL: Primary data store for users, news, market data, and predictions
- Redis: High-performance cache for frequent queries
- Kafka: Asynchronous message queue for scalable news processing pipeline

**Deployment**
- Docker containerization for all services
- Docker Compose orchestration for simplified deployment

---

## Technology Stack

### Backend
- **Framework**: FastAPI 0.104.1 (Python)
- **Language**: Python 3.9+
- **API Authentication**: JWT (JSON Web Tokens)

### Machine Learning and NLP
- **Sentiment Analysis**: FinBERT (transformer-based model)
- **Event Extraction**: Ollama LLM (local language model)
- **Embedding Models**: HuggingFace Transformers
- **ML Algorithms**: XGBoost (classification and regression)
- **Time Series Forecasting**: Chronos forecasting model

### Data Management
- **Database**: PostgreSQL 13+
- **Caching**: Redis 7.0+
- **Message Queue**: Apache Kafka
- **ORM**: SQLAlchemy

### Frontend
- **Dashboard**: Streamlit (Python)
- **Visualization**: Plotly, Matplotlib
- **Web Technologies**: HTML5, CSS3, JavaScript

### DevOps and Infrastructure
- **Containerization**: Docker
- **Orchestration**: Docker Compose
- **Load Testing**: Locust
- **Version Control**: Git

### External APIs and Data Sources
- **Financial Data**: Finnhub API, Alpha Vantage
- **Market Data**: Real-time ticker data
- **News APIs**: Multiple financial news aggregators

---

## Performance Results

### Benchmarking Analysis (Before Optimization)

The system underwent comprehensive performance testing with the following baseline results:

| Endpoint | Median Response | 95th Percentile | Average Time |
|----------|-----------------|-----------------|--------------|
| `/features/{ticker}` | 29.0s | 39.0s | 27.0s |
| `/predict/{ticker}` | 34.0s | 46.0s | 35.4s |
| `/news/{ticker}` | 4.6s | 8.0s | 4.9s |
| `/forecast/{ticker}` | 8.6s | 9.1s | 7.4s |
| `/candlesticks/{ticker}/1day` | 0.54s | 0.74s | 0.59s |

### Load Testing Results (10 Concurrent Users)

System performance under low concurrency:
- **Overall Throughput**: ~0.5 requests/sec
- **Failure Rate**: 0%
- **Response Times**: Acceptable for single-threaded usage
- **Bottleneck**: `/features` and `/predict` endpoints

### Load Testing Results (100 Concurrent Users - Before Caching)

System performance under high concurrency:
- **Overall Throughput**: ~0.5 requests/sec
- **Failure Rate**: ~2.9%
- **Median Response**: 13 seconds
- **95th Percentile**: 141 seconds
- **Max Response**: 191 seconds
- **Status**: System degradation with failures observed

### Performance Optimization with Redis Caching

After implementing Redis caching layer:

| Endpoint | Before Cache | After Cache | Improvement |
|----------|--------------|-------------|-------------|
| `/features/{ticker}` | Median: 122s | Median: 56ms | ~2000x faster |
| `/predict/{ticker}` | Median: 56s | Median: 2.0s | 28x faster |
| `/news/{ticker}` | Median: 5.0s | Median: 63ms | ~80x faster |
| `/forecast/{ticker}` | Median: 62s | Median: 59s | Minimal improvement |
| Overall Throughput | 0.5 RPS | 4.6 RPS | 9x improvement |
| Failure Rate | 6 failures | 0 failures | Perfect reliability |

### Key Performance Insights

- Redis caching delivered dramatic improvements for computed features and predictions
- Heavy ML operations (/predict, /features) now return cached results in milliseconds
- System throughput increased 9x under high concurrency
- Zero failures achieved after optimization
- News retrieval benefited significantly from caching (80x improvement)
- Time series forecasting shows opportunity for further optimization

---

## Future Roadmap

### V1 Current State
- Core prediction and forecasting capabilities implemented
- Basic caching layer deployed
- Single-instance deployment architecture

### V2 Planned Improvements

#### Enhanced ML Model Performance
- Implement advanced hyperparameter tuning for XGBoost models
- Integration of ensemble methods combining multiple model architectures
- Improved training data with extended historical period and broader feature engineering
- Cross-validation framework for robust model evaluation

#### Data Quality and Processing
- Implement comprehensive data validation and cleaning pipelines
- Expand data scraping to include multiple financial news sources
- Enhanced preprocessing techniques for text normalization and feature extraction
- Real-time data quality monitoring and alerting

#### Real-Time Processing Architecture
- Full Kafka integration for streaming news ingestion
- Real-time NLP pipeline for immediate event extraction
- Stream processing framework for continuous feature calculation
- Event-driven architecture for sub-second prediction updates

#### Notification System
- Real-time alerts for significant price predictions and market events
- Multi-channel notification delivery (email, SMS, push notifications)
- Customizable alert thresholds and user preferences
- Historical notification tracking and analytics

#### Scalability and Reliability
- Horizontal scaling with load balancing
- Distributed model serving for inference scaling
- Database sharding for handling larger datasets
- High-availability deployment with failover capabilities

---

## Installation and Setup

### Prerequisites
- Docker and Docker Compose
- Python 3.9+
- PostgreSQL 13+
- Redis 7.0+
- Apache Kafka (optional for asynchronous processing)

### Quick Start

1. Clone the repository
```bash
git clone https://github.com/RoctorpalSandilya/Financial-Event-Intelligence-Platform.git
cd Financial-Event-Intelligence-Platform
```

2. Configure environment variables
```bash
cp .env.example .env
# Edit .env with your API keys and database credentials
```

3. Deploy with Docker Compose
```bash
docker-compose up -d
```

4. Initialize the database
```bash
docker-compose exec backend python db_models.py
```

5. Access the application
- Frontend: http://localhost:8501 (Streamlit)
- API: http://localhost:8000 (FastAPI)

---

## API Endpoints

### Authentication
- `POST /auth/login` - User login and token generation
- `POST /auth/signup` - New user registration
- `POST /auth/logout` - User logout

### Market Data
- `GET /candlesticks/{ticker}/{timeframe}` - OHLC candlestick data
- `GET /news/{ticker}` - Latest financial news for ticker

### Predictions and Forecasts
- `GET /predict/{ticker}` - Price direction and movement magnitude prediction
- `GET /forecast/{ticker}` - Multi-horizon price forecasts (10min, 1day, 1week)
- `GET /features/{ticker}` - Complete feature set for analysis

---

## Development

### Running Tests
```bash
pytest tests/ -v
```

### Load Testing
```bash
locust -f locustfile.py --host http://localhost:8000
```

### Performance Profiling
```bash
python Benchmarking.py
```

---

## Contributing

Contributions are welcome. Please follow these guidelines:
1. Create a feature branch (`git checkout -b feature/YourFeature`)
2. Commit your changes (`git commit -am 'Add YourFeature'`)
3. Push to the branch (`git push origin feature/YourFeature`)
4. Submit a Pull Request

---

## License

This project is licensed under the MIT License - see the LICENSE file for details.

---

## Contact and Support

For questions, issues, or suggestions, please open a GitHub issue or contact the development team.

**Project Status**: Active Development (V1 Release)

**Last Updated**: August 2026

---

## Acknowledgments

- FinBERT team for the sentiment analysis model
- HuggingFace for transformer-based embeddings
- XGBoost development team
- Chronos forecasting model contributors
- Financial data providers (Finnhub, Alpha Vantage)
