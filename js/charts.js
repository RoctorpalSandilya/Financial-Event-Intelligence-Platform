/**
 * FinVision — Charts Module
 * 
 * Canvas-based charting for:
 *   1. Interactive candlestick chart with animated draw-in, custom wicks/bodies,
 *      crosshair tooltip, and detailed hover info.
 *   2. Advanced probabilistic forecast chart showing historical context
 *      and the Chronos confidence interval cone (q10 to q90 region).
 *   3. Animated hero candlestick chart with glow effects and infinite loop.
 *
 * Targets:
 *   - #price-chart   (responsive width × 350px, inside .chart-section)
 *   - #hero-candlesticks (800×300px container in welcome state)
 */

const Charts = {

  /* ═══════════════════════════════════════════════════════════════
   *  PRICE CHART — Interactive Candlestick Chart
   * ═══════════════════════════════════════════════════════════════ */

  /** Active crosshair listener reference (for cleanup) */
  _priceChartMouseHandler: null,
  _priceChartMouseLeaveHandler: null,
  _priceChartAnimId: null,
  _priceChartData: null,

  /**
   * Draw an animated candlestick price chart on a canvas element.
   *
   * @param {string} canvasId   - Canvas element ID (e.g. 'price-chart')
   * @param {Array}  historyData - Array of {date, open, high, low, close}
   * @param {Object} options     - { range: '1W'|'1M'|'3M'|'1Y'|'5Y', animate: true }
   */
  drawPriceChart(canvasId, historyData, options = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !historyData || historyData.length === 0) return;

    const ctx = canvas.getContext('2d');
    const range = options.range || '3M';
    const shouldAnimate = options.animate !== false;

    // ── Cancel any in-progress animation ──
    if (this._priceChartAnimId) {
      cancelAnimationFrame(this._priceChartAnimId);
      this._priceChartAnimId = null;
    }

    // ── Remove old mouse listeners ──
    if (this._priceChartMouseHandler) {
      canvas.removeEventListener('mousemove', this._priceChartMouseHandler);
      canvas.removeEventListener('mouseleave', this._priceChartMouseLeaveHandler);
    }

    // ── Sizing with device pixel ratio ──
    const dpr = window.devicePixelRatio || 1;
    const container = canvas.parentElement;
    const cssWidth = container ? container.clientWidth : canvas.clientWidth || 700;
    const cssHeight = 350;

    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    canvas.style.width = cssWidth + 'px';
    canvas.style.height = cssHeight + 'px';
    ctx.scale(dpr, dpr);

    // ── Filter data by range ──
    const data = this._filterByRange(historyData, range);
    if (data.length === 0) return;

    this._priceChartData = data;

    // ── Chart layout ──
    const padding = { top: 20, right: 70, bottom: 40, left: 15 };
    const chartW = cssWidth - padding.left - padding.right;
    const chartH = cssHeight - padding.top - padding.bottom;

    // ── Y-axis scale (covering Highs and Lows) ──
    const highs = data.map(d => d.high);
    const lows = data.map(d => d.low);
    const dataMin = Math.min(...lows);
    const dataMax = Math.max(...highs);
    const yPad = (dataMax - dataMin) * 0.08 || 1;
    const yMin = dataMin - yPad;
    const yMax = dataMax + yPad;

    const toX = (i) => padding.left + (i / Math.max(data.length - 1, 1)) * chartW;
    const toY = (val) => padding.top + (1 - (val - yMin) / (yMax - yMin)) * chartH;

    // Determine colors
    const isGain = data[data.length - 1].close >= data[0].close;
    const lineColor = isGain ? '#00D4FF' : '#FF3366';

    const points = data.map((d, i) => ({ x: toX(i), y: toY(d.close) }));

    // ── Render function ──
    const renderFrame = (progress) => {
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      // — Grid lines —
      this._drawGrid(ctx, padding, chartW, chartH, yMin, yMax, cssWidth);

      // — X-axis labels —
      this._drawXLabels(ctx, data, toX, cssHeight, padding);

      // — Clipping mask for animation progress —
      const clipX = padding.left + chartW * progress;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, clipX, cssHeight);
      ctx.clip();

      // — Candlestick Draw —
      const candleWidth = Math.max(1.5, (chartW / data.length) * 0.7);
      const visibleCount = Math.floor(progress * data.length);
      for (let i = 0; i < visibleCount && i < data.length; i++) {
        const d = data[i];
        const x = toX(i);
        const yOpen = toY(d.open);
        const yClose = toY(d.close);
        const yHigh = toY(d.high);
        const yLow = toY(d.low);

        const color = d.close >= d.open ? '#00FF88' : '#FF3366';

        // Wick line
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Body rect
        const bodyTop = Math.min(yOpen, yClose);
        const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
      }

      ctx.restore();
    };

    // ── Animation ──
    if (shouldAnimate) {
      const duration = 1500;
      const startTime = performance.now();

      const step = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(elapsed / duration, 1);
        const progress = this.easeOutCubic(t);

        renderFrame(progress);

        if (t < 1) {
          this._priceChartAnimId = requestAnimationFrame(step);
        } else {
          this._priceChartAnimId = null;
          this._attachCrosshair(canvas, ctx, data, points, padding, chartW, chartH, yMin, yMax, lineColor, cssWidth, cssHeight);
        }
      };

      this._priceChartAnimId = requestAnimationFrame(step);
    } else {
      renderFrame(1);
      this._attachCrosshair(canvas, ctx, data, points, padding, chartW, chartH, yMin, yMax, lineColor, cssWidth, cssHeight);
    }
  },

  /**
   * Draw subtle horizontal grid lines with right-aligned price labels.
   */
  _drawGrid(ctx, padding, chartW, chartH, yMin, yMax, cssWidth) {
    const gridCount = 5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.font = '10px "SF Mono", "Fira Code", monospace';
    ctx.textAlign = 'left';

    for (let i = 0; i <= gridCount; i++) {
      const val = yMax - (i / gridCount) * (yMax - yMin);
      const y = padding.top + (i / gridCount) * chartH;

      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(cssWidth - padding.right, y);
      ctx.stroke();

      // Draw price tag
      ctx.fillText(val.toFixed(2), cssWidth - padding.right + 10, y + 3);
    }
  },

  /**
   * Draw dynamic timeline dates along the bottom of the chart.
   */
  _drawXLabels(ctx, data, toX, cssHeight, padding) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.font = '10px "Inter", sans-serif';
    ctx.textAlign = 'center';

    const labelCount = Math.min(6, data.length);
    const step = Math.ceil(data.length / labelCount);

    for (let i = 0; i < data.length; i += step) {
      const x = toX(i);
      ctx.fillText(this._formatShortDate(data[i].date), x, cssHeight - padding.bottom + 20);
    }

    // Always draw final date
    if (data.length > 0) {
      const x = toX(data.length - 1);
      ctx.fillText(this._formatShortDate(data[data.length - 1].date), x, cssHeight - padding.bottom + 20);
    }
  },

  /**
   * Attach tooltip/crosshair mouse interactions.
   */
  _attachCrosshair(canvas, ctx, data, points, padding, chartW, chartH, yMin, yMax, lineColor, cssWidth, cssHeight) {
    const self = this;

    this._priceChartMouseHandler = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      // Find closest data point
      let closest = 0;
      let minDist = Infinity;
      for (let i = 0; i < points.length; i++) {
        const d = Math.abs(points[i].x - mx);
        if (d < minDist) {
          minDist = d;
          closest = i;
        }
      }

      if (minDist > 50) return;

      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      // Redraw grid & labels
      self._drawGrid(ctx, padding, chartW, chartH, yMin, yMax, cssWidth);
      self._drawXLabels(ctx, data, (i) => points[i] ? points[i].x : 0, cssHeight, padding);

      // Redraw Candlesticks
      const candleWidth = Math.max(1.5, (chartW / data.length) * 0.7);
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        const x = points[i].x;
        const yOpen = padding.top + (1 - (d.open - yMin) / (yMax - yMin)) * chartH;
        const yClose = padding.top + (1 - (d.close - yMin) / (yMax - yMin)) * chartH;
        const yHigh = padding.top + (1 - (d.high - yMin) / (yMax - yMin)) * chartH;
        const yLow = padding.top + (1 - (d.low - yMin) / (yMax - yMin)) * chartH;

        const color = d.close >= d.open ? '#00FF88' : '#FF3366';

        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const bodyTop = Math.min(yOpen, yClose);
        const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
      }

      // — Crosshair lines —
      const px = points[closest].x;
      const py = points[closest].y;
      const d = data[closest];

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px, padding.top);
      ctx.lineTo(px, padding.top + chartH);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(padding.left, py);
      ctx.lineTo(cssWidth - padding.right, py);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Glowing dot
      const isUp = d.close >= d.open;
      const dotColor = isUp ? '#00FF88' : '#FF3366';
      const dotRGB = isUp ? '0, 255, 136' : '255, 51, 102';

      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${dotRGB}, 0.3)`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();

      // — Tooltip box —
      const tooltipW = 160;
      const tooltipH = 90;
      let tx = px + 15;
      if (tx + tooltipW > cssWidth - 10) tx = px - tooltipW - 15;
      let ty = py - tooltipH / 2;
      if (ty < 10) ty = 10;
      if (ty + tooltipH > cssHeight - 10) ty = cssHeight - tooltipH - 10;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 12;
      self.roundRect(ctx, tx, ty, tooltipW, tooltipH, 8);
      ctx.fillStyle = 'rgba(15, 20, 35, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 212, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Tooltip Text
      ctx.font = '10px "Inter", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.fillText(self._formatShortDate(d.date), tx + 12, ty + 18);

      ctx.font = 'bold 13px "Inter", sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('$' + d.close.toFixed(2), tx + 12, ty + 36);

      ctx.font = '10px "Inter", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillText(`O: $${d.open.toFixed(2)}  H: $${d.high.toFixed(2)}`, tx + 12, ty + 54);
      ctx.fillText(`L: $${d.low.toFixed(2)}   C: $${d.close.toFixed(2)}`, tx + 12, ty + 70);
      ctx.restore();
    };

    this._priceChartMouseLeaveHandler = () => {
      // Redraw without crosshair
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      self._drawGrid(ctx, padding, chartW, chartH, yMin, yMax, cssWidth);
      self._drawXLabels(ctx, data, (i) => points[i] ? points[i].x : 0, cssHeight, padding);

      const candleWidth = Math.max(1.5, (chartW / data.length) * 0.7);
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        const x = points[i].x;
        const yOpen = padding.top + (1 - (d.open - yMin) / (yMax - yMin)) * chartH;
        const yClose = padding.top + (1 - (d.close - yMin) / (yMax - yMin)) * chartH;
        const yHigh = padding.top + (1 - (d.high - yMin) / (yMax - yMin)) * chartH;
        const yLow = padding.top + (1 - (d.low - yMin) / (yMax - yMin)) * chartH;

        const color = d.close >= d.open ? '#00FF88' : '#FF3366';

        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const bodyTop = Math.min(yOpen, yClose);
        const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
      }
    };

    canvas.addEventListener('mousemove', this._priceChartMouseHandler);
    canvas.addEventListener('mouseleave', this._priceChartMouseLeaveHandler);
  },


  /* ═══════════════════════════════════════════════════════════════
   *  FORECAST CHART — Chronos confidence interval cone
   * ═══════════════════════════════════════════════════════════════ */

  /**
   * Draw a probabilistic forecast chart showing historical context
   * and the Chronos confidence interval cone.
   *
   * @param {string} canvasId     - Canvas element ID
   * @param {Array}  historyData  - Last few steps of historical candlesticks
   * @param {Array}  forecastData - Chronos predicted steps
   */
  drawForecastChart(canvasId, historyData, forecastData) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !forecastData || forecastData.length === 0) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const container = canvas.parentElement;
    const cssWidth = container ? container.clientWidth : canvas.clientWidth || 350;
    const cssHeight = 160;

    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    canvas.style.width = cssWidth + 'px';
    canvas.style.height = cssHeight + 'px';
    ctx.scale(dpr, dpr);

    // Last 15 historical points for context
    const histContext = (historyData || []).slice(-15);
    const totalPoints = histContext.length + forecastData.length;

    // Bounds for scaling
    const histLows = histContext.map(d => d.low);
    const histHighs = histContext.map(d => d.high);
    const foreLows = forecastData.map(d => d.low_q10 || d.close_q10 || d.close_q50 || 0);
    const foreHighs = forecastData.map(d => d.high_q90 || d.close_q90 || d.close_q50 || 0);

    const allLows = [...histLows, ...foreLows].filter(v => v > 0);
    const allHighs = [...histHighs, ...foreHighs].filter(v => v > 0);

    const dataMin = Math.min(...allLows);
    const dataMax = Math.max(...allHighs);
    const yPad = (dataMax - dataMin) * 0.1 || 1;
    const yMin = dataMin - yPad;
    const yMax = dataMax + yPad;

    const padding = { top: 15, right: 55, bottom: 20, left: 10 };
    const chartW = cssWidth - padding.left - padding.right;
    const chartH = cssHeight - padding.top - padding.bottom;

    const toX = (i) => padding.left + (i / Math.max(totalPoints - 1, 1)) * chartW;
    const toY = (val) => padding.top + (1 - (val - yMin) / (yMax - yMin)) * chartH;

    ctx.clearRect(0, 0, cssWidth, cssHeight);

    // Grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const yVal = yMin + (i / 3) * (yMax - yMin);
      const y = toY(yVal);
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(cssWidth - padding.right, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.font = '9px monospace';
      ctx.fillText('$' + yVal.toFixed(2), cssWidth - padding.right + 6, y + 3);
    }

    // ── 1. Draw Context History ──
    const candleWidth = Math.max(2, (chartW / totalPoints) * 0.6);
    histContext.forEach((d, i) => {
      const x = toX(i);
      const yOpen = toY(d.open);
      const yClose = toY(d.close);
      const yHigh = toY(d.high);
      const yLow = toY(d.low);

      const color = d.close >= d.open ? '#00FF88' : '#FF3366';

      // Wick
      ctx.beginPath();
      ctx.moveTo(x, yHigh);
      ctx.lineTo(x, yLow);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Body
      const bodyTop = Math.min(yOpen, yClose);
      const bodyHeight = Math.max(1, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(x - candleWidth / 2, bodyTop, candleWidth, bodyHeight);
    });

    // ── 2. Now line separator ──
    const separatorX = toX(histContext.length - 0.5);
    ctx.beginPath();
    ctx.moveTo(separatorX, padding.top);
    ctx.lineTo(separatorX, padding.top + chartH);
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.4)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#00D4FF';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText('NOW', separatorX - 10, padding.top - 4);

    // ── 3. Confidence Cone (q10 to q90 region) ──
    ctx.beginPath();
    // Top boundary (q90)
    forecastData.forEach((d, i) => {
      const idx = histContext.length + i;
      const x = toX(idx);
      const yQ90 = toY(d.close_q90 || d.close_q50);
      if (i === 0) ctx.moveTo(x, yQ90);
      else ctx.lineTo(x, yQ90);
    });
    // Bottom boundary (q10)
    for (let i = forecastData.length - 1; i >= 0; i--) {
      const d = forecastData[i];
      const idx = histContext.length + i;
      const x = toX(idx);
      const yQ10 = toY(d.close_q10 || d.close_q50);
      ctx.lineTo(x, yQ10);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 212, 255, 0.08)';
    ctx.fill();

    // ── 4. Median Projections (Connected Line) ──
    ctx.beginPath();
    if (histContext.length > 0) {
      const lastHist = histContext[histContext.length - 1];
      ctx.moveTo(toX(histContext.length - 1), toY(lastHist.close));
    }
    forecastData.forEach((d, i) => {
      const idx = histContext.length + i;
      ctx.lineTo(toX(idx), toY(d.close_q50));
    });
    ctx.strokeStyle = '#00D4FF';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Median points
    forecastData.forEach((d, i) => {
      const idx = histContext.length + i;
      const x = toX(idx);
      const y = toY(d.close_q50);

      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#00D4FF';
      ctx.fill();
    });
  },

  _filterByRange(data, range) {
    if (!data || data.length === 0) return [];
    const map = { '1W': 5, '1M': 22, '3M': 65, '1Y': 252, '5Y': data.length };
    const count = map[range] || 65;
    return data.slice(-Math.min(count, data.length));
  },

  _formatShortDate(dateStr) {
    try {
      const d = new Date(dateStr);
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      return `${months[d.getMonth()]} ${d.getDate()}`;
    } catch {
      return dateStr;
    }
  },


  /* ═══════════════════════════════════════════════════════════════
   *  HERO CANDLESTICK ANIMATION — Looping spectacle
   * ═══════════════════════════════════════════════════════════════ */

  _heroCanvas: null,
  _heroCtx: null,
  _heroAnimId: null,
  _heroCycleTimeout: null,

  /**
   * Create and animate a mesmerizing candlestick chart inside a container.
   * Loops infinitely: grow → hold → fade → regenerate.
   *
   * @param {string} containerId - Container element ID (e.g. 'hero-candlesticks')
   */
  drawHeroCandlesticks(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    this.destroyHero();

    // Create canvas
    const canvas = document.createElement('canvas');
    canvas.id = 'hero-candlesticks-canvas';
    container.appendChild(canvas);

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth || 800;
    const h = container.clientHeight || 260;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    this._heroCanvas = canvas;
    this._heroCtx = ctx;

    const generateCandles = () => {
      const list = [];
      const count = 30;
      const gap = w / count;

      let lastClose = h * 0.4 + Math.random() * h * 0.2;

      for (let i = 0; i < count; i++) {
        const isUp = Math.random() > 0.4;
        const change = (Math.random() - 0.45) * h * 0.2;
        const open = lastClose;
        const close = open - change;

        const maxVal = Math.max(open, close);
        const minVal = Math.min(open, close);
        const high = maxVal + Math.random() * h * 0.08;
        const low = minVal - Math.random() * h * 0.08;

        lastClose = close;

        list.push({
          x: i * gap + gap / 2,
          open,
          close,
          high,
          low,
          isUp,
          width: gap * 0.55
        });
      }
      return list;
    };

    const loop = () => {
      const candles = generateCandles();
      const duration = 1200; // ms to grow
      const startTime = performance.now();

      const animateIn = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(elapsed / duration, 1);
        const progress = this.easeOutCubic(t);

        ctx.clearRect(0, 0, w, h);

        for (let i = 0; i < candles.length; i++) {
          this._drawHeroCandle(ctx, candles[i], progress, 1, h);
        }

        if (t < 1) {
          this._heroAnimId = requestAnimationFrame(animateIn);
        } else {
          // Hold phase (3 seconds)
          let floatOffset = 0;
          let floatDir = 1;

          const float = () => {
            floatOffset += 0.04 * floatDir;
            if (Math.abs(floatOffset) > 2) floatDir *= -1;

            ctx.clearRect(0, 0, w, h);
            for (let i = 0; i < candles.length; i++) {
              this._drawHeroCandle(ctx, candles[i], 1, 1, h, floatOffset);
            }
            self._heroAnimId = requestAnimationFrame(float);
          };

          const self = this;
          this._heroAnimId = requestAnimationFrame(float);

          this._heroCycleTimeout = setTimeout(() => {
            cancelAnimationFrame(this._heroAnimId);

            // Fade out phase
            const fadeStart = performance.now();
            const fadeDur = 800;

            const animateOut = (nowOut) => {
              const elapsedOut = nowOut - fadeStart;
              const tOut = Math.min(elapsedOut / fadeDur, 1);
              const alpha = 1 - tOut;

              ctx.clearRect(0, 0, w, h);
              for (let i = 0; i < candles.length; i++) {
                this._drawHeroCandle(ctx, candles[i], 1, alpha, h, floatOffset);
              }

              if (tOut < 1) {
                this._heroAnimId = requestAnimationFrame(animateOut);
              } else {
                generateNext();
              }
            };
            this._heroAnimId = requestAnimationFrame(animateOut);
          }, 3200);
        }
      };

      this._heroAnimId = requestAnimationFrame(animateIn);
    };

    const generateNext = () => {
      this._heroCycleTimeout = setTimeout(loop, 400);
    };

    loop();
  },

  _drawHeroCandle(ctx, c, progress, alpha, canvasH, floatOffset = 0) {
    const yOpen = c.open + floatOffset;
    const yClose = c.close + floatOffset;
    const yHigh = c.high + floatOffset;
    const yLow = c.low + floatOffset;

    const bodyH = Math.abs(yClose - yOpen);
    const bodyTop = Math.min(yOpen, yClose);

    const color = c.isUp ? '#00e5ff' : '#ff3366';
    const shadowColor = c.isUp ? 'rgba(0, 229, 255, 0.4)' : 'rgba(255, 51, 102, 0.4)';

    ctx.save();
    ctx.globalAlpha = alpha;

    // Glow shadow
    ctx.shadowBlur = 8;
    ctx.shadowColor = shadowColor;

    // Wick
    ctx.beginPath();
    ctx.moveTo(c.x, bodyTop - (bodyTop - yHigh) * progress);
    ctx.lineTo(c.x, bodyTop + bodyH + (yLow - (bodyTop + bodyH)) * progress);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Body
    const currentH = bodyH * progress;
    const currentTop = c.isUp
      ? (yOpen - currentH)
      : yOpen;

    ctx.fillStyle = color;
    ctx.fillRect(c.x - c.width / 2, currentTop, c.width, Math.max(1, currentH));
    ctx.restore();
  },

  destroyHero() {
    if (this._heroAnimId) {
      cancelAnimationFrame(this._heroAnimId);
      this._heroAnimId = null;
    }
    if (this._heroCycleTimeout) {
      clearTimeout(this._heroCycleTimeout);
      this._heroCycleTimeout = null;
    }
    if (this._heroCanvas && this._heroCanvas.parentNode) {
      this._heroCanvas.parentNode.removeChild(this._heroCanvas);
      this._heroCanvas = null;
    }
  },

  destroy() {
    this.destroyHero();
    if (this._priceChartAnimId) {
      cancelAnimationFrame(this._priceChartAnimId);
      this._priceChartAnimId = null;
    }
  },

  easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  },

  roundRect(ctx, x, y, width, height, radius) {
    if (typeof radius === 'number') {
      radius = {tl: radius, tr: radius, br: radius, bl: radius};
    }
    ctx.beginPath();
    ctx.moveTo(x + radius.tl, y);
    ctx.lineTo(x + width - radius.tr, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius.tr);
    ctx.lineTo(x + width, y + height - radius.br);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius.br, y + height);
    ctx.lineTo(x + radius.bl, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius.bl);
    ctx.lineTo(x, y + radius.tl);
    ctx.quadraticCurveTo(x, y, x + radius.tl, y);
    ctx.closePath();
  }
};
