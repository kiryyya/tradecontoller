import { useEffect, useRef, useState } from 'react'
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'

const tradingViewWidgetsStorageKey = 'dashboard.tradingViewWidgets'
const defaultChartExchange = 'BINANCE'
const chartRefreshIntervalMs = 60_000

function normalizeTradingViewSymbol(value) {
  const input = value.trim().replace(/\s+/g, '').toUpperCase()
  if (!input) {
    return { error: 'Укажи тикер, например BTC или BINANCE:BTCUSDT.' }
  }

  const parts = input.split(':')
  if (parts.length > 2) {
    return { error: 'Формат тикера: БИРЖА:ПАРА, например BINANCE:BTCUSDT.' }
  }

  const exchange = parts.length === 2 ? parts[0] : defaultChartExchange
  const ticker = (parts.length === 2 ? parts[1] : parts[0]).replaceAll('/', '')
  if (!/^[A-Z0-9_-]{1,24}$/.test(exchange) || !/^[A-Z0-9._-]{1,40}$/.test(ticker)) {
    return { error: 'В тикере допустимы латинские буквы, цифры, точка, дефис и подчёркивание.' }
  }
  if (exchange !== defaultChartExchange) {
    return { error: 'Пока графики строятся по Binance. Укажи монету или тикер BINANCE:ПАРА.' }
  }

  const pair = parts.length === 1 && ticker.length <= 5 ? `${ticker}USDT` : ticker
  return { symbol: `${exchange}:${pair}` }
}

function createWidgetId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function loadTradingViewWidgets() {
  try {
    const storedWidgets = JSON.parse(localStorage.getItem(tradingViewWidgetsStorageKey) ?? '[]')
    if (!Array.isArray(storedWidgets)) {
      return []
    }

    return storedWidgets.flatMap((widget) => {
      if (!widget || typeof widget.id !== 'string' || typeof widget.symbol !== 'string') {
        return []
      }
      const normalized = normalizeTradingViewSymbol(widget.symbol)
      return normalized.symbol ? [{ id: widget.id, symbol: normalized.symbol }] : []
    })
  } catch {
    return []
  }
}

function PublicMarketChart({ symbol }) {
  const pair = symbol.split(':')[1]
  const [candles, setCandles] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [chartSize, setChartSize] = useState(null)
  const chartContainerRef = useRef(null)

  useEffect(() => {
    const container = chartContainerRef.current
    if (!container || typeof ResizeObserver === 'undefined') {
      return undefined
    }

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) {
        setChartSize({ width: Math.floor(width), height: Math.floor(height) })
      }
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let isMounted = true
    let controller

    const loadCandles = async () => {
      controller?.abort()
      controller = new AbortController()

      try {
        const parameters = new URLSearchParams({ symbol: pair, interval: '1h', limit: '100' })
        const response = await fetch(`https://api.binance.com/api/v3/klines?${parameters}`, {
          signal: controller.signal,
        })
        if (!response.ok) {
          throw new Error('Binance не вернула свечи')
        }

        const rows = await response.json()
        if (!Array.isArray(rows) || rows.length === 0) {
          throw new Error('Свечи для этой пары не найдены')
        }

        const nextCandles = rows.map((row) => ({
          time: new Date(Number(row[0])).toLocaleString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
          price: Number(row[4]),
        }))
        if (isMounted) {
          setCandles(nextCandles)
          setError('')
          setIsLoading(false)
        }
      } catch (fetchError) {
        if (isMounted && fetchError.name !== 'AbortError') {
          setError('Не удалось получить график с Binance. Проверь тикер или попробуй позже.')
          setIsLoading(false)
        }
      }
    }

    loadCandles()
    const intervalId = window.setInterval(loadCandles, chartRefreshIntervalMs)
    return () => {
      isMounted = false
      window.clearInterval(intervalId)
      controller?.abort()
    }
  }, [pair])

  const formatPrice = (value) =>
    new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 6 }).format(Number(value))

  return (
    <div
      ref={chartContainerRef}
      className="relative h-[360px] w-full overflow-hidden rounded-xl border border-emerald-300/10 bg-[#0b0f14] p-2 sm:h-[400px]"
    >
      {isLoading ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0b0f14] text-sm text-emerald-100/60">
          Загружаем график…
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="absolute inset-0 z-10 flex items-center justify-center px-4 text-center text-sm text-rose-200">
          {error}
        </div>
      ) : null}
      {candles.length > 0 && chartSize ? (
          <LineChart
            width={chartSize.width}
            height={chartSize.height}
            data={candles}
            margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
          >
            <CartesianGrid stroke="#173b39" strokeDasharray="3 3" />
            <XAxis
              dataKey="time"
              interval="preserveStartEnd"
              minTickGap={32}
              tick={{ fill: '#9fb5b2', fontSize: 10 }}
              tickLine={false}
              axisLine={{ stroke: '#355250' }}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={formatPrice}
              tick={{ fill: '#9fb5b2', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={68}
            />
            <Tooltip
              contentStyle={{ backgroundColor: '#07100f', border: '1px solid #2b7c67', borderRadius: '10px' }}
              labelStyle={{ color: '#d1fae5' }}
              formatter={(value) => [formatPrice(value), 'Цена закрытия']}
            />
            <Line
              type="monotone"
              dataKey="price"
              stroke="#67e8f9"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: '#a5f3fc', stroke: '#0b0f14' }}
              isAnimationActive={false}
            />
          </LineChart>
      ) : null}
    </div>
  )
}

export default function TradingViewWidgetsPanel() {
  const [widgets, setWidgets] = useState(loadTradingViewWidgets)
  const [editingWidgetId, setEditingWidgetId] = useState(null)
  const [symbolDraft, setSymbolDraft] = useState('')
  const [formError, setFormError] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem(tradingViewWidgetsStorageKey, JSON.stringify(widgets))
    } catch {
      // Keep the widgets usable for the current session when browser storage is unavailable.
    }
  }, [widgets])

  const startAddingWidget = () => {
    setEditingWidgetId('new')
    setSymbolDraft('')
    setFormError('')
  }

  const startEditingWidget = (widget) => {
    setEditingWidgetId(widget.id)
    setSymbolDraft(widget.symbol)
    setFormError('')
  }

  const cancelEditing = () => {
    setEditingWidgetId(null)
    setSymbolDraft('')
    setFormError('')
  }

  const saveWidget = (event) => {
    event.preventDefault()
    const normalized = normalizeTradingViewSymbol(symbolDraft)
    if (!normalized.symbol) {
      setFormError(normalized.error)
      return
    }

    if (editingWidgetId === 'new') {
      setWidgets((currentWidgets) => [...currentWidgets, { id: createWidgetId(), symbol: normalized.symbol }])
    } else {
      setWidgets((currentWidgets) =>
        currentWidgets.map((widget) =>
          widget.id === editingWidgetId ? { ...widget, symbol: normalized.symbol } : widget,
        ),
      )
    }
    cancelEditing()
  }

  const deleteWidget = (widgetId) => {
    setWidgets((currentWidgets) => currentWidgets.filter((widget) => widget.id !== widgetId))
    if (editingWidgetId === widgetId) {
      cancelEditing()
    }
  }

  const renderSymbolForm = (label) => (
    <form onSubmit={saveWidget} className="space-y-2">
      <label htmlFor="tradingview-symbol" className="block text-xs text-emerald-100/70">
        {label}
      </label>
      <input
        id="tradingview-symbol"
        type="text"
        value={symbolDraft}
        onChange={(event) => {
          setSymbolDraft(event.target.value)
          setFormError('')
        }}
        placeholder="BTC или BINANCE:ETHUSDT"
        autoComplete="off"
        maxLength={60}
        className="w-full rounded-xl border border-cyan-300/25 bg-[#07100f] px-3 py-2.5 text-sm text-emerald-50 outline-none placeholder:text-emerald-100/35 focus:border-cyan-300/60"
      />
      <p className="text-[11px] text-emerald-100/50">
        Берём публичные свечи Binance без API-ключа. BTC автоматически преобразуется в BINANCE:BTCUSDT.
      </p>
      {formError ? <p role="alert" className="text-xs text-rose-300">{formError}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          className="rounded-full bg-cyan-300 px-4 py-2 text-xs font-semibold text-[#04231b] transition hover:bg-cyan-200"
        >
          Сохранить график
        </button>
        <button
          type="button"
          onClick={cancelEditing}
          className="rounded-full border border-emerald-300/25 px-4 py-2 text-xs text-emerald-100 transition hover:bg-emerald-400/10"
        >
          Отмена
        </button>
      </div>
    </form>
  )

  return (
    <section className="w-full rounded-3xl border border-cyan-300/20 bg-[#081311]/80 p-5 text-emerald-50 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-3 border-b border-emerald-200/10 pb-4">
        <div>
          <p className="mb-1 text-xs uppercase tracking-[0.2em] text-cyan-200/70">Публичные данные Binance</p>
          <h2 className="text-xl font-semibold text-white">Мои графики</h2>
          <p className="mt-1 text-xs text-emerald-100/60">Добавляй монеты — графики сохранятся в этом браузере.</p>
        </div>
        <span className="rounded-full border border-cyan-300/30 px-3 py-1 text-xs text-cyan-100/75">
          {widgets.length}
        </span>
      </div>

      <div className="mb-4">
        {editingWidgetId === 'new' ? (
          <div className="rounded-2xl border border-cyan-300/20 bg-[#040b0a]/90 p-4">
            {renderSymbolForm('Монета или тикер TradingView')}
          </div>
        ) : (
          <button
            type="button"
            onClick={startAddingWidget}
            className="w-full rounded-xl border border-dashed border-cyan-300/35 px-4 py-3 text-sm font-medium text-cyan-100 transition hover:border-cyan-200/70 hover:bg-cyan-300/5"
          >
            + Добавить график
          </button>
        )}
      </div>

      {widgets.length === 0 ? (
        <div className="rounded-2xl border border-emerald-300/15 bg-[#040b0a]/70 px-4 py-8 text-center text-sm text-emerald-100/55">
          Пока нет графиков. Нажми «Добавить график» и укажи тикер монеты.
        </div>
      ) : (
        <div className="space-y-4">
          {widgets.map((widget) => (
            <article
              key={widget.id}
              className="min-w-0 rounded-2xl border border-cyan-300/20 bg-[#040b0a]/90 p-3 shadow-[0_0_0_1px_rgba(34,211,238,0.04)] sm:p-4"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-white">{widget.symbol.split(':')[1]}</h3>
                  <p className="text-[11px] text-emerald-100/50">{widget.symbol} · 1 час</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => startEditingWidget(widget)}
                    className="rounded-full border border-cyan-300/30 px-3 py-1.5 text-xs text-cyan-100 transition hover:bg-cyan-300/10"
                  >
                    Изменить
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteWidget(widget.id)}
                    className="rounded-full border border-red-400/25 px-3 py-1.5 text-xs text-red-200 transition hover:bg-red-950/40"
                  >
                    Удалить
                  </button>
                </div>
              </div>
              {editingWidgetId === widget.id ? (
                <div className="mb-3 rounded-xl border border-cyan-300/15 bg-[#07100f] p-3">
                  {renderSymbolForm('Измени монету или тикер')}
                </div>
              ) : null}
              <PublicMarketChart symbol={widget.symbol} />
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
