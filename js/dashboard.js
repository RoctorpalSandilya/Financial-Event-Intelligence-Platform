/**
 * FinVision — Dashboard Controller
 * 
 * Orchestrates search, data rendering, chart interactions, AI predictions,
 * and news display. All visual transitions use staggered animations for
 * a premium, responsive feel.
 *
 * Dependencies (from utils.js): DEMO_MODE, API_BASE_URL, MOCK_DATA,
 * apiFetch, showToast, formatCurrency, formatNumber, formatPercent,
 * formatMarketCap, formatVolume, timeAgo, debounce, animateValue,
 * TICKER_STRIP_DATA, getToken, getUser
 */

const Dashboard = {
  currentTicker: null,
  currentStockData: null,
  currentFeatures: null,
  candlestickCache: {}, // Local memory cache: horizon -> history array
  heroAnimation: null,

  /* ═══════════════════════════════════════════════════════════════
   *  INITIALIZATION
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Initialize all dashboard event listeners and start welcome animations.
   */
  init() {
    // ── Search input with debounce ──
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
      const debouncedSearch = debounce((e) => {
        this.handleSearch(e.target.value.trim());
      }, 300);

      searchInput.addEventListener('input', debouncedSearch);

      // Enter key: instant search if exact ticker match
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const query = searchInput.value.trim().toUpperCase();
          if (query.length > 0) {
            this.search(query);
          }
        }
        // Escape key: close suggestions
        if (e.key === 'Escape') {
          this.hideSuggestions();
        }
      });

      // Close suggestions when clicking outside
      document.addEventListener('click', (e) => {
        const suggestions = document.getElementById('search-suggestions');
        if (suggestions && !suggestions.contains(e.target) && e.target !== searchInput) {
          this.hideSuggestions();
        }
      });
    }

    // ── Popular ticker buttons ──
    document.querySelectorAll('.popular-btn[data-ticker]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ticker = btn.getAttribute('data-ticker');
        if (ticker) this.search(ticker);
      });
    });

    // ── Chart range buttons ──
    document.querySelectorAll('.chart-btn[data-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        const range = btn.getAttribute('data-range');
        if (range) this.changeChartRange(range);
      });
    });

    // ── Logout button ──
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => this.handleLogout());
    }

    // ── Start hero candlestick animation ──
    this.startHeroAnimation();
  },


  /* ═══════════════════════════════════════════════════════════════
   *  SEARCH & SUGGESTIONS
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Handle search input: filter tickers and show suggestion dropdown.
   * @param {string} query - Current search input value
   */
  handleSearch(query) {
    const suggestionsEl = document.getElementById('search-suggestions');
    if (!suggestionsEl) return;

    if (!query || query.length === 0) {
      this.hideSuggestions();
      return;
    }

    const upperQuery = query.toUpperCase();
    const supportedTickers = [
      "AAPL", "MSFT", "GOOGL", "META", "AMZN", "NVDA", "AMD", "INTC", "QCOM", "AVGO",
      "AMAT", "MU", "ARM", "CRM", "ORCL", "NOW", "SNOW", "WDAY", "ADBE", "CRWD",
      "PANW", "FTNT", "ZS", "PLTR", "AI", "SOUN", "PATH", "CSCO", "IBM", "HPQ", "DELL"
    ];

    // Get matches
    const matches = supportedTickers.filter(ticker => {
      const companyName = this._getCompanyName(ticker).toUpperCase();
      return ticker.includes(upperQuery) || companyName.includes(upperQuery);
    }).slice(0, 8); // Max 8 suggestions

    if (matches.length === 0) {
      suggestionsEl.innerHTML = `
        <div class="suggestion-item suggestion-empty" style="
          padding: 14px 18px;
          color: rgba(255,255,255,0.4);
          font-size: 13px;
          text-align: center;
          cursor: default;
        ">No results found</div>
      `;
      suggestionsEl.style.display = 'block';
      return;
    }

    suggestionsEl.innerHTML = matches.map(ticker => {
      const company = this._getCompanyName(ticker);
      return `
        <div class="suggestion-item" data-ticker="${ticker}" style="
          padding: 12px 18px;
          cursor: pointer;
          display: flex;
          justify-content: space-between;
          align-items: center;
          transition: background 0.2s ease;
          border-bottom: 1px solid rgba(255,255,255,0.04);
        ">
          <div>
            <span style="
              font-weight: 700;
              color: #00D4FF;
              font-size: 14px;
              margin-right: 8px;
              letter-spacing: 0.5px;
            ">${ticker}</span>
            <span style="
              color: rgba(255,255,255,0.5);
              font-size: 12px;
            ">${company}</span>
          </div>
        </div>
      `;
    }).join('');

    suggestionsEl.style.display = 'block';

    // Attach click handlers to suggestions
    suggestionsEl.querySelectorAll('.suggestion-item[data-ticker]').forEach(item => {
      item.addEventListener('click', () => {
        const ticker = item.getAttribute('data-ticker');
        this.search(ticker);
      });

      item.addEventListener('mouseenter', () => {
        item.style.background = 'rgba(0, 212, 255, 0.08)';
      });
      item.addEventListener('mouseleave', () => {
        item.style.background = 'transparent';
      });
    });
  },

  /**
   * Hide the search suggestions dropdown.
   */
  hideSuggestions() {
    const suggestionsEl = document.getElementById('search-suggestions');
    if (suggestionsEl) {
      suggestionsEl.style.display = 'none';
      suggestionsEl.innerHTML = '';
    }
  },


  /* ═══════════════════════════════════════════════════════════════
   *  STOCK SEARCH & DATA LOADING
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Search for a stock ticker: fetch data (mock or API), render all sections.
   * @param {string} ticker - Stock ticker symbol
   */
  async search(ticker) {
    ticker = ticker.toUpperCase();

    // Clear search UI
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.value = '';
    this.hideSuggestions();

    // Show loading overlay
    this.showLoading(true);

    try {
      if (typeof DEMO_MODE !== 'undefined' && DEMO_MODE) {
        await this._delay(600);

        if (typeof MOCK_DATA !== 'undefined' && MOCK_DATA[ticker]) {
          const data = MOCK_DATA[ticker];
          this.currentTicker = ticker;
          this.currentStockData = data;
          this.hideWelcome();
          this.renderStockData(data);
          this.renderChart(data, '3M');
          this.renderPrediction(data.prediction, null);
          this.renderNews(data.news);
          this.renderFeatures(null);
        } else {
          showToast(`Ticker "${ticker}" not found in demo data.`, 'error');
        }
      } else {
        // Real API parallel fetches with Promise.allSettled
        const endpoints = [
          apiFetch(`/candlesticks/${ticker}/1day`),
          apiFetch(`/news/${ticker}`),
          apiFetch(`/predict/${ticker}`),
          apiFetch(`/forecast/${ticker}`),
          apiFetch(`/features/${ticker}`)
        ];

        const [candlesRes, newsRes, predictRes, forecastRes, featuresRes] = await Promise.allSettled(endpoints);

        if (candlesRes.status === 'rejected') {
          showToast(`Failed to load stock data for "${ticker}".`, 'error');
          this.showLoading(false);
          return;
        }

        const history = candlesRes.value;
        if (!history || history.length === 0) {
          showToast(`No historical data found for "${ticker}".`, 'error');
          this.showLoading(false);
          return;
        }

        // Cache historical horizons
        this.candlestickCache = {
          '1day': history
        };

        const latest = history[history.length - 1];
        const yesterday = history.length >= 2 ? history[history.length - 2] : latest;

        // Construct standard stock object
        const stockData = {
          ticker: ticker,
          company: this._getCompanyName(ticker),
          exchange: 'NASDAQ',
          price: latest.close,
          open: latest.open,
          high: latest.high,
          low: latest.low,
          volume: latest.volume,
          change: latest.close - yesterday.close,
          changePercent: ((latest.close - yesterday.close) / yesterday.close) * 100,
          history: history,
          peRatio: featuresRes.status === 'fulfilled' && featuresRes.value.PE_ratio != null ? featuresRes.value.PE_ratio : null,
          marketCap: featuresRes.status === 'fulfilled' && featuresRes.value.market_cap != null ? featuresRes.value.market_cap : null,
        };

        this.currentTicker = ticker;
        this.currentStockData = stockData;
        this.currentFeatures = featuresRes.status === 'fulfilled' ? featuresRes.value : null;

        // Transition: welcome page -> main board
        this.hideWelcome();

        // Render stock header, metrics, and chart
        this.renderStockData(stockData);
        this.renderChart(stockData, '3M');

        // Render AI predictions (XGBoost + Chronos)
        const xgboostPred = predictRes.status === 'fulfilled' ? predictRes.value : null;
        const chronosPred = forecastRes.status === 'fulfilled' ? forecastRes.value : null;
        this.renderPrediction(xgboostPred, chronosPred);

        // Render Deep NLP & Feature Matrix
        this.renderFeatures(this.currentFeatures);

        // Render News Feed
        const news = newsRes.status === 'fulfilled' ? newsRes.value : [];
        this.renderNews(news);
      }
    } catch (err) {
      console.error('[Dashboard] Search error:', err);
      showToast('An unexpected error occurred during search.', 'error');
    }

    // Hide loading
    this.showLoading(false);
  },


  /* ═══════════════════════════════════════════════════════════════
   *  RENDER: STOCK DATA (header + metrics)
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Render the stock header info and metrics with animated counters.
   * @param {Object} data - Stock data object
   */
  renderStockData(data) {
    const nameEl = document.getElementById('company-name');
    const tickerEl = document.getElementById('company-ticker');
    const exchangeEl = document.getElementById('company-exchange');

    if (nameEl) nameEl.textContent = data.company || '—';
    if (tickerEl) tickerEl.textContent = data.ticker || this.currentTicker;
    if (exchangeEl) exchangeEl.textContent = data.exchange || 'NASDAQ';

    const priceEl = document.getElementById('current-price');
    if (priceEl) {
      animateValue(priceEl, 0, data.price, 1200, formatCurrency);
    }

    const changeEl = document.getElementById('price-change');
    if (changeEl) {
      const isUp = data.change >= 0;
      const sign = isUp ? '+' : '';
      const arrow = isUp ? '▲' : '▼';

      changeEl.className = isUp ? 'up' : 'down';
      changeEl.innerHTML = `
        <span class="change-arrow">${arrow}</span>
        ${sign}${formatCurrency(Math.abs(data.change))} (${sign}${data.changePercent.toFixed(2)}%)
      `;

      changeEl.style.animation = 'none';
      void changeEl.offsetHeight; // Force reflow
      changeEl.style.animation = 'pulseFade 2s ease-in-out 3';
    }

    const metrics = [
      { id: 'metric-open-val', value: data.open, formatter: formatCurrency },
      { id: 'metric-high-val', value: data.high, formatter: formatCurrency },
      { id: 'metric-low-val', value: data.low, formatter: formatCurrency },
      { id: 'metric-volume-val', value: data.volume, formatter: formatVolume },
      { id: 'metric-mktcap-val', value: data.marketCap, formatter: formatMarketCap },
      { id: 'metric-pe-val', value: data.peRatio, formatter: (v) => formatNumber(v) },
    ];

    metrics.forEach((m, i) => {
      const el = document.getElementById(m.id);
      if (!el) return;

      const card = el.closest('.metric-card') || el.parentElement;
      if (card) {
        card.style.opacity = '0';
        card.style.transform = 'translateY(15px)';
      }

      setTimeout(() => {
        if (card) {
          card.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
          card.style.opacity = '1';
          card.style.transform = 'translateY(0)';
        }
        animateValue(el, 0, m.value, 1000, m.formatter);
      }, 100 + i * 80);
    });
  },


  /* ═══════════════════════════════════════════════════════════════
   *  RENDER: PRICE CHART
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Render the price chart and update active range button.
   * @param {Object} data  - Stock data object
   * @param {string} range - Time range
   */
  renderChart(data, range = '3M') {
    if (!data || !data.history || data.history.length === 0) return;

    document.querySelectorAll('.chart-btn[data-range]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-range') === range);
    });

    Charts.drawPriceChart('price-chart', data.history, { range, animate: true });
  },


  /* ═══════════════════════════════════════════════════════════════
   *  RENDER: AI PREDICTION
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Render the AI prediction section with animated elements.
   * @param {Object} xgboostPred - XGBoost predictions object
   * @param {Object} chronosPred - Chronos predictions object
   */
  renderPrediction(xgboostPred, chronosPred) {
    const container = document.getElementById('ai-prediction');
    if (!container) return;

    if (!xgboostPred) {
      container.innerHTML = '<p style="color:rgba(255,255,255,0.4); text-align:center;">No prediction loaded.</p>';
      return;
    }

    const prob1d = xgboostPred.outperform_market_1d_prob || 0.5;
    const prob5d = xgboostPred.outperform_market_5d_prob || 0.5;
    const prob2pct = xgboostPred.abnormal_return_gt_2pct_prob || 0.5;

    const avgProb = (prob1d + prob5d) / 2;
    let dir = 'NEUTRAL';
    let dirColor = '#FFD700';
    let dirBg = 'rgba(255, 215, 0, 0.1)';
    let dirArrow = '◆';
    let dirBounce = 'pulse';

    if (avgProb > 0.6) {
      dir = 'BULLISH';
      dirColor = '#00FF88';
      dirBg = 'rgba(0, 255, 136, 0.1)';
      dirArrow = '▲';
      dirBounce = 'bounceUp';
    } else if (avgProb < 0.4) {
      dir = 'BEARISH';
      dirColor = '#FF3366';
      dirBg = 'rgba(255, 51, 102, 0.1)';
      dirArrow = '▼';
      dirBounce = 'bounceDown';
    }

    const confColor = avgProb > 0.6 ? '#00FF88' : avgProb > 0.4 ? '#FFD700' : '#FF3366';

    let html = '';

    // 1. Overall Trend Badge
    html += `
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px;">
        <div class="prediction-section fade-in-up" style="animation-delay: 0s;">
          <div style="
            display: inline-flex;
            align-items: center;
            gap: 10px;
            padding: 8px 20px;
            background: ${dirBg};
            border: 1px solid ${dirColor}33;
            border-radius: 30px;
          ">
            <span class="direction-arrow" style="
              color: ${dirColor};
              font-size: 16px;
              animation: ${dirBounce} 1.5s ease-in-out infinite;
            ">${dirArrow}</span>
            <span style="
              color: ${dirColor};
              font-weight: 800;
              font-size: 14px;
              letter-spacing: 2px;
            ">${dir}</span>
          </div>
        </div>
        <span style="font-size: 11px; color: rgba(255,255,255,0.3); font-family: monospace;">XGBOOST ENGINE</span>
      </div>
    `;

    // 2. Probabilities
    const indicators = [
      { label: 'Outperform Market (1-Day)', val: prob1d },
      { label: 'Outperform Market (5-Day)', val: prob5d },
      { label: 'Abnormal Return > 2% (1-Day)', val: prob2pct }
    ];

    html += `
      <div style="display: flex; flex-direction: column; gap: 14px; margin-bottom: 24px;">
        ${indicators.map((ind, i) => {
          const pct = Math.round(ind.val * 100);
          const color = ind.val > 0.6 ? '#00FF88' : ind.val > 0.4 ? '#FFD700' : '#FF3366';
          return `
            <div class="prediction-section fade-in-up" style="animation-delay: ${0.1 + i * 0.05}s;">
              <div style="display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 6px;">
                <span style="color: rgba(255,255,255,0.6);">${ind.label}</span>
                <span style="color: ${color}; font-weight: 700; font-family: monospace;">${pct}%</span>
              </div>
              <div style="width:100%; height:4px; background:rgba(255,255,255,0.06); border-radius:2px; overflow:hidden;">
                <div style="width:${pct}%; height:100%; background:${color}; border-radius:2px;"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    // 3. Expected Returns (Regressors)
    const returns = [
      { label: '1-Day Forecast', raw: xgboostPred.return_1d_after || 0, ab: xgboostPred.abnormal_return_1d || 0 },
      { label: '5-Day Forecast', raw: xgboostPred.return_5d_after || 0, ab: xgboostPred.abnormal_return_5d || 0 },
      { label: '20-Day Forecast', raw: xgboostPred.return_20d_after || 0, ab: xgboostPred.abnormal_return_20d || 0 }
    ];

    html += `
      <h4 style="color: rgba(255,255,255,0.5); font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 12px;">XGBoost Expected Returns</h4>
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 30px;">
        ${returns.map((ret, i) => {
          const rawSign = ret.raw >= 0 ? '+' : '';
          const rawColor = ret.raw >= 0 ? '#00FF88' : '#FF3366';
          const abSign = ret.ab >= 0 ? '+' : '';
          const abColor = ret.ab >= 0 ? '#00FF88' : '#FF3366';
          return `
            <div style="background:rgba(255,255,255,0.02); border:1px solid rgba(255,255,255,0.05); border-radius:10px; padding:12px; text-align:center;">
              <div style="color:rgba(255,255,255,0.45); font-size:11px; margin-bottom:6px;">${ret.label}</div>
              <div style="color:${rawColor}; font-weight:700; font-size:14px; font-family:monospace; margin-bottom:3px;">${rawSign}${(ret.raw * 100).toFixed(2)}%</div>
              <div style="color:rgba(255,255,255,0.3); font-size:10px; font-family:monospace;">Abn: <span style="color:${abColor}">${abSign}${(ret.ab * 100).toFixed(2)}%</span></div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    // 4. Chronos Forecast
    if (chronosPred) {
      html += `
        <div style="border-top: 1px solid rgba(255,255,255,0.06); padding-top: 20px; margin-top: 20px;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
            <h4 style="color: rgba(255,255,255,0.5); font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; margin: 0;">🔮 Chronos-2 Candlestick Forecast</h4>
            <span style="font-size: 11px; color: rgba(255,255,255,0.3); font-family: monospace;">FOUNDATION MODEL</span>
          </div>

          <!-- Tabs -->
          <div style="display: flex; gap: 6px; margin-bottom: 16px;">
            <button class="chronos-tab active" data-horizon="10min" style="flex:1; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); border-radius:6px; color:#fff; padding:6px; font-size:11px; cursor:pointer;">10m Horizon</button>
            <button class="chronos-tab" data-horizon="1day" style="flex:1; background:rgba(255,255,255,0.01); border:1px solid rgba(255,255,255,0.04); border-radius:6px; color:rgba(255,255,255,0.5); padding:6px; font-size:11px; cursor:pointer;">24h Horizon</button>
            <button class="chronos-tab" data-horizon="1week" style="flex:1; background:rgba(255,255,255,0.01); border:1px solid rgba(255,255,255,0.04); border-radius:6px; color:rgba(255,255,255,0.5); padding:6px; font-size:11px; cursor:pointer;">5d Horizon</button>
          </div>

          <!-- Forecast Pane -->
          <div id="chronos-forecast-pane" style="background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.04); border-radius:10px; padding:16px;">
            ${this._getChronosPaneHtml(chronosPred, '10min')}
          </div>
        </div>
      `;
    }

    container.innerHTML = html;
    this._drawChronosForecastChart(chronosPred, '10min');

    // Attach click listeners to tabs
    if (chronosPred) {
      const tabs = container.querySelectorAll('.chronos-tab');
      tabs.forEach(tab => {
        tab.addEventListener('click', () => {
          tabs.forEach(t => {
            t.classList.remove('active');
            t.style.background = 'rgba(255,255,255,0.01)';
            t.style.borderColor = 'rgba(255,255,255,0.04)';
            t.style.color = 'rgba(255,255,255,0.5)';
          });
          tab.classList.add('active');
          tab.style.background = 'rgba(255,255,255,0.03)';
          tab.style.borderColor = 'rgba(255,255,255,0.08)';
          tab.style.color = '#fff';

          const horizon = tab.getAttribute('data-horizon');
          const pane = document.getElementById('chronos-forecast-pane');
          if (pane) {
            pane.innerHTML = this._getChronosPaneHtml(chronosPred, horizon);
            this._drawChronosForecastChart(chronosPred, horizon);
          }
        });
      });
    }
  },

  _getChronosPaneHtml(chronosPred, horizon) {
    const data = chronosPred[horizon];
    if (!data || data.length === 0) {
      return '<div style="color:rgba(255,255,255,0.4); text-align:center; font-size:12px;">No forecast data available.</div>';
    }

    const first = data[0];
    const last = data[data.length - 1];

    const firstClose = first.close_q50 || first.Close_q50 || 0;
    const lastClose = last.close_q50 || last.Close_q50 || 0;
    const q10 = last.close_q10 || last.Close_q10 || 0;
    const q90 = last.close_q90 || last.Close_q90 || 0;

    const move = firstClose ? (lastClose - firstClose) / firstClose : 0;
    const moveSign = move >= 0 ? '+' : '';
    const moveColor = move >= 0 ? '#00FF88' : '#FF3366';

    const horizonDesc = {
      '10min': 'Next 10 Minutes (1m intervals)',
      '1day': 'Next 24 Hours (1h intervals)',
      '1week': 'Next 5 Trading Days (1d intervals)'
    }[horizon];

    return `
      <!-- Probabilistic Forecast Visualizer -->
      <div style="width:100%; height:140px; margin-bottom:14px; background:rgba(255,255,255,0.015); border:1px solid rgba(255,255,255,0.05); border-radius:8px; overflow:hidden; position:relative;">
        <canvas id="chronos-forecast-chart" style="width:100%; height:140px;"></canvas>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; font-size:12px;">
        <span style="color:rgba(255,255,255,0.55); font-weight:600;">${horizonDesc}</span>
        <span style="color:${moveColor}; font-weight:700; font-family:monospace;">${moveSign}${(move*100).toFixed(2)}% Projection</span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.01); border-radius:6px; padding:10px 14px; font-size:13px; margin-bottom:12px;">
        <div>
          <div style="color:rgba(255,255,255,0.4); font-size:10px; text-transform:uppercase; margin-bottom:3px;">Median Target</div>
          <div style="font-weight:700; font-family:monospace; color:#fff;">${formatCurrency(lastClose)}</div>
        </div>
        <div style="text-align:right;">
          <div style="color:rgba(255,255,255,0.4); font-size:10px; text-transform:uppercase; margin-bottom:3px;">80% Confidence Range</div>
          <div style="font-family:monospace; color:rgba(255,255,255,0.65);">${formatCurrency(q10)} — ${formatCurrency(q90)}</div>
        </div>
      </div>
      <div style="max-height:100px; overflow-y:auto; font-size:11px; font-family:monospace; color:rgba(255,255,255,0.4); padding-right:4px;">
        <table style="width:100%; border-collapse:collapse;">
          <thead>
            <tr style="border-bottom:1px solid rgba(255,255,255,0.06); text-align:left; color:rgba(255,255,255,0.3);">
              <th style="padding:4px 0;">Step</th>
              <th style="padding:4px 0; text-align:right;">Low (q10)</th>
              <th style="padding:4px 0; text-align:right;">Median (q50)</th>
              <th style="padding:4px 0; text-align:right;">High (q90)</th>
            </tr>
          </thead>
          <tbody>
            ${data.map((step, idx) => {
              const sClose = step.close_q50 || step.Close_q50 || 0;
              const sQ10 = step.close_q10 || step.Close_q10 || 0;
              const sQ90 = step.close_q90 || step.Close_q90 || 0;
              return `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.02);">
                  <td style="padding:4px 0; color:rgba(255,255,255,0.5);">T+${idx+1}</td>
                  <td style="padding:4px 0; text-align:right;">${formatCurrency(sQ10)}</td>
                  <td style="padding:4px 0; text-align:right; font-weight:700; color:rgba(255,255,255,0.85);">${formatCurrency(sClose)}</td>
                  <td style="padding:4px 0; text-align:right;">${formatCurrency(sQ90)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  },

  _drawChronosForecastChart(chronosPred, horizon) {
    if (!chronosPred || !this.currentStockData || !this.currentStockData.history) return;
    const forecastData = chronosPred[horizon];
    if (!forecastData || forecastData.length === 0) return;

    requestAnimationFrame(() => {
      Charts.drawForecastChart('chronos-forecast-chart', this.currentStockData.history, forecastData);
    });
  },


  /* ═══════════════════════════════════════════════════════════════
   *  RENDER: DEEP NLP & FEATURE MATRIX
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Render the advanced Deep NLP and RAG/Market indicators.
   * @param {Object} features - Feature object returned by /features endpoint
   */
  renderFeatures(features) {
    const container = document.getElementById('nlp-features-container');
    if (!container) return;

    if (!features) {
      container.innerHTML = '<div style="color: rgba(255,255,255,0.4); text-align: center; grid-column: span 4; padding: 20px 0;">No feature analysis loaded.</div>';
      return;
    }

    // ── 1. FinBERT Sentiment Card ──
    const pos = Math.round(features.positive_prob * 100) || 0;
    const neg = Math.round(features.negative_prob * 100) || 0;
    const neu = Math.round(features.neutral_prob * 100) || 0;
    const score = features.sentiment_score || 0;
    const sentHtml = `
      <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 20px;">
        <h4 style="margin:0 0 12px; font-size:13px; text-transform:uppercase; color:rgba(255,255,255,0.5); letter-spacing:1px;">FinBERT Sentiment</h4>
        <div style="display:flex; height:18px; border-radius:9px; overflow:hidden; font-size:10px; font-weight:700; color:black; text-align:center; line-height:18px; margin-bottom:14px;">
          ${pos > 0 ? `<div style="width:${pos}%; background:#00FF88;">${pos}%</div>` : ''}
          ${neu > 0 ? `<div style="width:${neu}%; background:#FFD700;">${neu}%</div>` : ''}
          ${neg > 0 ? `<div style="width:${neg}%; background:#FF3366;">${neg}%</div>` : ''}
        </div>
        <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:10px; font-size:12px;">
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">SENTIMENT SCORE</div>
            <div style="font-weight:700; font-family:monospace; color:#00D4FF;">${score.toFixed(4)}</div>
          </div>
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">7D CONTEXT AVG</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${features.sentiment_avg_7d ? features.sentiment_avg_7d.toFixed(4) : 'N/A'}</div>
          </div>
        </div>
      </div>
    `;

    // ── 2. LLM Event Detections Card ──
    const eventKeys = [
      "earnings_beat", "earnings_miss", "guidance_raise", "guidance_cut",
      "acquisition", "merger", "buyback", "product_launch", "partnership",
      "lawsuit", "investigation", "management_change", "dividend_increase", "dividend_cut"
    ];
    const detectedEvents = eventKeys.filter(k => features[k] === 1).map(k => k.replace('_', ' ').toUpperCase());
    const eventBadges = detectedEvents.length > 0
      ? detectedEvents.map(ev => `<span style="background:rgba(0,212,255,0.08); border:1px solid rgba(0,212,255,0.25); color:#00D4FF; border-radius:4px; padding:3px 8px; font-size:10px; font-weight:600; text-transform:uppercase; letter-spacing:0.5px;">${ev}</span>`).join(' ')
      : '<span style="color:rgba(255,255,255,0.35); font-size:12px;">No corporate events detected.</span>';

    const eventsHtml = `
      <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 20px;">
        <h4 style="margin:0 0 12px; font-size:13px; text-transform:uppercase; color:rgba(255,255,255,0.5); letter-spacing:1px;">Event Extraction</h4>
        <div style="display:flex; flex-wrap:wrap; gap:6px; max-height:85px; overflow-y:auto; padding-right:2px;">
          ${eventBadges}
        </div>
      </div>
    `;

    // ── 3. Vector RAG Context Card ──
    const topSim = features.top_similarity != null ? features.top_similarity.toFixed(4) : 'N/A';
    const similarCount = features.similar_events_count != null ? features.similar_events_count : 'N/A';
    const histRet1d = features.hist_post_avg_return_1d != null ? (features.hist_post_avg_return_1d * 100).toFixed(2) + '%' : 'N/A';

    const ragHtml = `
      <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 20px;">
        <h4 style="margin:0 0 12px; font-size:13px; text-transform:uppercase; color:rgba(255,255,255,0.5); letter-spacing:1px;">RAG Historical Matches</h4>
        <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:12px 10px; font-size:12px;">
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">TOP SIMILARITY</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${topSim}</div>
          </div>
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">MATCHED ARTICLES</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${similarCount}</div>
          </div>
          <div style="grid-column: span 2;">
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">HISTORICAL POST-EVENT 1D RET</div>
            <div style="font-weight:700; font-family:monospace; color:#00FF88;">${histRet1d}</div>
          </div>
        </div>
      </div>
    `;

    // ── 4. Technical / Market Indicators Card ──
    const rsi = features.RSI != null ? features.RSI.toFixed(2) : '—';
    const macd = features.MACD != null ? features.MACD.toFixed(4) : '—';
    const relativeVol = features.relative_volume != null ? features.relative_volume.toFixed(2) + 'x' : '—';
    const vix = features.VIX_level != null ? features.VIX_level.toFixed(2) : '—';

    const techHtml = `
      <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 20px;">
        <h4 style="margin:0 0 12px; font-size:13px; text-transform:uppercase; color:rgba(255,255,255,0.5); letter-spacing:1px;">Technical Indicators</h4>
        <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:12px 10px; font-size:12px;">
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">RSI (14)</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${rsi}</div>
          </div>
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">MACD LINE</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${macd}</div>
          </div>
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">RELATIVE VOL</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${relativeVol}</div>
          </div>
          <div>
            <div style="color:rgba(255,255,255,0.3); font-size:10px;">VIX LEVEL</div>
            <div style="font-weight:700; font-family:monospace; color:#fff;">${vix}</div>
          </div>
        </div>
      </div>
    `;

    container.innerHTML = sentHtml + eventsHtml + ragHtml + techHtml;
  },


  /* ═══════════════════════════════════════════════════════════════
   *  RENDER: NEWS FEED
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Render news cards with staggered slide-in animation.
   * @param {Array} news - Array of news articles
   */
  renderNews(news) {
    const container = document.getElementById('news-list');
    if (!container) return;

    if (!news || news.length === 0) {
      container.innerHTML = '<p style="color:rgba(255,255,255,0.4); text-align:center; padding:20px;">No news available.</p>';
      return;
    }

    const articles = news.slice(0, 6);

    container.innerHTML = articles.map((item, i) => {
      const headline = item.headline || item.title || 'No Title';
      const source = item.source || 'Unknown';
      const timeStr = item.datetime ? new Date(item.datetime * 1000).toISOString() : item.time;
      const url = item.url || '#';

      // Simple heuristic for sentiment representation
      let sentiment = 'neutral';
      const text = headline.toLowerCase();
      if (text.includes('up') || text.includes('rise') || text.includes('beat') || text.includes('gain') || text.includes('surge') || text.includes('growth') || text.includes('buy') || text.includes('upgrade') || text.includes('launch') || text.includes('success')) {
        sentiment = 'positive';
      } else if (text.includes('down') || text.includes('fall') || text.includes('miss') || text.includes('decline') || text.includes('loss') || text.includes('drop') || text.includes('scrutiny') || text.includes('fine') || text.includes('lawsuit') || text.includes('investigation') || text.includes('cut')) {
        sentiment = 'negative';
      }

      // If first article, override with FinBERT if available
      if (i === 0 && this.currentFeatures) {
        const score = this.currentFeatures.positive_prob - this.currentFeatures.negative_prob;
        sentiment = score > 0.15 ? 'positive' : score < -0.15 ? 'negative' : 'neutral';
      }

      const sentimentColor = sentiment === 'positive' ? '#00FF88' : sentiment === 'negative' ? '#FF3366' : '#FFD700';
      const sentimentBg = sentiment === 'positive' ? 'rgba(0, 255, 136, 0.1)' : sentiment === 'negative' ? 'rgba(255, 51, 102, 0.1)' : 'rgba(255, 215, 0, 0.1)';
      const sentimentLabel = sentiment.charAt(0).toUpperCase() + sentiment.slice(1);

      return `
        <div class="news-card" onclick="window.open('${url}', '_blank')" style="
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 12px;
          padding: 18px 20px;
          margin-bottom: 10px;
          cursor: pointer;
          transition: all 0.3s ease;
          opacity: 0;
          transform: translateX(30px);
          animation: slideInRight 0.5s ease ${i * 0.08}s forwards;
        " onmouseenter="this.style.background='rgba(255,255,255,0.04)'; this.style.borderColor='rgba(0,212,255,0.15)'; this.style.transform='translateX(0) scale(1.01)';"
           onmouseleave="this.style.background='rgba(255,255,255,0.02)'; this.style.borderColor='rgba(255,255,255,0.05)'; this.style.transform='translateX(0) scale(1)';">
          <div class="news-meta" style="
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 10px;
          ">
            <span class="news-source" style="
              color: #00D4FF;
              font-size: 11px;
              font-weight: 600;
              text-transform: uppercase;
              letter-spacing: 0.8px;
            ">${source}</span>
            <span class="news-sentiment ${sentiment}" style="
              color: ${sentimentColor};
              background: ${sentimentBg};
              font-size: 10px;
              font-weight: 600;
              padding: 3px 10px;
              border-radius: 20px;
              letter-spacing: 0.5px;
            ">${sentimentLabel}</span>
          </div>
          <div class="news-title" style="
            color: rgba(255, 255, 255, 0.88);
            font-size: 14px;
            font-weight: 500;
            line-height: 1.5;
            margin-bottom: 8px;
          ">${headline}</div>
          <div class="news-time" style="
            color: rgba(255, 255, 255, 0.3);
            font-size: 11px;
          ">${timeAgo(timeStr)}</div>
        </div>
      `;
    }).join('');
  },


  /* ═══════════════════════════════════════════════════════════════
   *  CHART RANGE SWITCHING
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Change chart time range and re-render.
   * @param {string} range - '1W'|'1M'|'3M'|'1Y'|'5Y'
   */
  async changeChartRange(range) {
    if (!this.currentTicker) return;

    document.querySelectorAll('.chart-btn[data-range]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-range') === range);
    });

    if (typeof DEMO_MODE !== 'undefined' && DEMO_MODE) {
      const data = typeof MOCK_DATA !== 'undefined' ? MOCK_DATA[this.currentTicker] : null;
      if (data) this.renderChart(data, range);
      return;
    }

    let horizon = '1day';
    if (range === '1W') horizon = '10min';
    else if (range === '1Y' || range === '5Y') horizon = '1week';

    let data = this.candlestickCache[horizon];
    if (!data) {
      this.showLoading(true);
      try {
        data = await apiFetch(`/candlesticks/${this.currentTicker}/${horizon}`);
        this.candlestickCache[horizon] = data;
      } catch (err) {
        showToast(`Failed to load stock history for range ${range}.`, 'error');
        this.showLoading(false);
        return;
      }
      this.showLoading(false);
    }

    const tempStockData = {
      ...this.currentStockData,
      history: data
    };
    this.renderChart(tempStockData, range);
  },


  /* ═══════════════════════════════════════════════════════════════
   *  STATE MANAGEMENT: Welcome / Stock Data
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Show the welcome state, hide stock data.
   */
  showWelcome() {
    const welcomeEl = document.getElementById('welcome-state');
    const stockEl = document.getElementById('stock-data');

    if (welcomeEl) welcomeEl.style.display = '';
    if (stockEl) stockEl.style.display = 'none';

    this.currentTicker = null;
    this.currentStockData = null;
    this.currentFeatures = null;
    this.candlestickCache = {};

    this.startHeroAnimation();
  },

  /**
   * Hide the welcome state, show stock data.
   */
  hideWelcome() {
    const welcomeEl = document.getElementById('welcome-state');
    const stockEl = document.getElementById('stock-data');

    if (welcomeEl) welcomeEl.style.display = 'none';
    if (stockEl) {
      stockEl.style.display = '';
      stockEl.style.opacity = '0';
      stockEl.style.transform = 'translateY(10px)';
      requestAnimationFrame(() => {
        stockEl.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
        stockEl.style.opacity = '1';
        stockEl.style.transform = 'translateY(0)';
      });
    }

    Charts.destroyHero();
  },


  /* ═══════════════════════════════════════════════════════════════
   *  HERO ANIMATION
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Start the hero candlestick animation in the welcome state.
   */
  startHeroAnimation() {
    Charts.drawHeroCandlesticks('hero-candlesticks');
  },


  /* ═══════════════════════════════════════════════════════════════
   *  LOADING OVERLAY
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Show or hide the loading overlay.
   * @param {boolean} show - Whether to show the overlay
   */
  showLoading(show) {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) {
      overlay.style.display = show ? 'flex' : 'none';
    }
  },


  /* ═══════════════════════════════════════════════════════════════
   *  LOGOUT
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Handle user logout: clear tokens, show toast, navigate to login.
   */
  handleLogout() {
    if (typeof removeToken === 'function') removeToken();
    if (typeof removeUser === 'function') removeUser();
    showToast('Logged out successfully', 'info');
    window.location.hash = '#login';
  },


  /* ═══════════════════════════════════════════════════════════════
   *  CLEANUP
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Clean up all running animations and listeners.
   */
  cleanup() {
    Charts.destroy();
  },


  /* ═══════════════════════════════════════════════════════════════
   *  UTILITIES
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Promise-based delay utility.
   * @param {number} ms - Milliseconds to wait
   * @returns {Promise<void>}
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  },

  _getCompanyName(ticker) {
    const names = {
      AAPL: 'Apple Inc.',
      GOOGL: 'Alphabet Inc.',
      MSFT: 'Microsoft Corp.',
      TSLA: 'Tesla Inc.',
      AMZN: 'Amazon.com Inc.',
      NVDA: 'NVIDIA Corp.',
      META: 'Meta Platforms Inc.',
      AMD: 'Advanced Micro Devices Inc.',
      INTC: 'Intel Corp.',
      QCOM: 'Qualcomm Inc.',
      AVGO: 'Broadcom Inc.',
      AMAT: 'Applied Materials Inc.',
      MU: 'Micron Technology Inc.',
      ARM: 'Arm Holdings plc',
      CRM: 'Salesforce Inc.',
      ORCL: 'Oracle Corp.',
      NOW: 'ServiceNow Inc.',
      SNOW: 'Snowflake Inc.',
      WDAY: 'Workday Inc.',
      ADBE: 'Adobe Inc.',
      CRWD: 'CrowdStrike Holdings Inc.',
      PANW: 'Palo Alto Networks Inc.',
      FTNT: 'Fortinet Inc.',
      ZS: 'Zscaler Inc.',
      PLTR: 'Palantir Technologies Inc.',
      AI: 'C3.ai Inc.',
      SOUN: 'SoundHound AI Inc.',
      PATH: 'UiPath Inc.',
      CSCO: 'Cisco Systems Inc.',
      IBM: 'IBM Corp.',
      HPQ: 'HP Inc.',
      DELL: 'Dell Technologies Inc.',
    };
    return names[ticker] || ticker;
  },

  /**
   * Inject required keyframe animations into the document if not already present.
   * Called once at init or on first render.
   */
  _injectAnimations() {
    if (document.getElementById('finvision-dashboard-anims')) return;

    const style = document.createElement('style');
    style.id = 'finvision-dashboard-anims';
    style.textContent = `
      @keyframes fadeInUp {
        from { opacity: 0; transform: translateY(20px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @keyframes slideInRight {
        from { opacity: 0; transform: translateX(30px); }
        to { opacity: 1; transform: translateX(0); }
      }
      @keyframes bounceUp {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-6px); }
      }
      @keyframes bounceDown {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(6px); }
      }
      @keyframes pulse {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.15); opacity: 0.7; }
      }
      @keyframes pulseFade {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.6; }
      }
      .fade-in-up { animation: fadeInUp 0.6s ease both; }
    `;
    document.head.appendChild(style);
  }
};

// ── Auto-inject animations when script loads ──
Dashboard._injectAnimations();
