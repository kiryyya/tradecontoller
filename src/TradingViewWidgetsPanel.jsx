import { useEffect, useState } from 'react'

const tradingViewWidgetsStorageKey = 'dashboard.tradingViewWidgets'
const tradingViewEmbedUrl = 'https://www.tradingview-widget.com/embed-widget/advanced-chart/'

function normalizeTradingViewSymbol(value) {
  const input = value.trim().replace(/\s+/g, '').toUpperCase()
  if (!input) {
    return { error: 'Укажи тикер, например BTC или BINANCE:BTCUSDT.' }
  }

  const parts = input.split(':')
  if (parts.length > 2) {
    return { error: 'Формат тикера: БИРЖА:ПАРА, например BINANCE:BTCUSDT.' }
  }

  const exchange = parts.length === 2 ? parts[0] : 'BINANCE'
  const ticker = (parts.length === 2 ? parts[1] : parts[0]).replaceAll('/', '')
  if (!/^[A-Z0-9_-]{1,24}$/.test(exchange) || !/^[A-Z0-9._-]{1,40}$/.test(ticker)) {
    return { error: 'В тикере допустимы латинские буквы, цифры, точка, дефис и подчёркивание.' }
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

function TradingViewChart({ symbol }) {
  const parameters = new URLSearchParams({ locale: 'ru' })
  const configuration = {
    autosize: true,
    symbol,
    interval: '60',
    timezone: 'Etc/UTC',
    theme: 'dark',
    style: '1',
    locale: 'ru',
    allow_symbol_change: false,
    hide_top_toolbar: true,
    hide_side_toolbar: true,
    withdateranges: true,
    details: false,
    hotlist: false,
    calendar: false,
    enable_publishing: false,
    save_image: false,
    support_host: 'https://www.tradingview.com',
  }
  const src = `${tradingViewEmbedUrl}?${parameters.toString()}#${encodeURIComponent(JSON.stringify(configuration))}`

  return (
    <div className="w-full">
      <div className="h-[360px] w-full overflow-hidden rounded-xl bg-[#0b0f14] sm:h-[400px]">
        <iframe
          src={src}
          title={`График TradingView ${symbol}`}
          className="h-full w-full border-0"
          loading="lazy"
          allowFullScreen
        />
      </div>
      <a
        href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-flex text-xs text-cyan-200/75 transition hover:text-cyan-100"
      >
        Открыть график в TradingView ↗
      </a>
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
        placeholder="BTC, BTCUSDT или BYBIT:ETHUSDT"
        autoComplete="off"
        maxLength={60}
        className="w-full rounded-xl border border-cyan-300/25 bg-[#07100f] px-3 py-2.5 text-sm text-emerald-50 outline-none placeholder:text-emerald-100/35 focus:border-cyan-300/60"
      />
      <p className="text-[11px] text-emerald-100/50">
        Для тикера без биржи используется Binance и пара к USDT, например BTC → BINANCE:BTCUSDT.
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
          <p className="mb-1 text-xs uppercase tracking-[0.2em] text-cyan-200/70">TradingView</p>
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
              <TradingViewChart symbol={widget.symbol} />
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
