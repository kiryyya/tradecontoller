import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { z } from 'zod'

const fontColors = [
  { label: 'Светло-серый', value: '#E5E7EB' },
  { label: 'Ледяной', value: '#BFDBFE' },
  { label: 'Мятный', value: '#A7F3D0' },
  { label: 'Песочный', value: '#FDE68A' },
  { label: 'Лавандовый', value: '#DDD6FE' },
]
const listTabs = [
  { label: 'Крипта', value: 'crypto' },
  { label: 'Фонда', value: 'fonda' },
]
const analyticsPeriods = [
  { label: 'День', value: 'day' },
  { label: 'Неделя', value: 'week' },
  { label: 'Месяц', value: 'month' },
  { label: 'Год', value: 'year' },
]
const fontColorStorageKey = 'ui.fontColor'
const themeHueStorageKey = 'ui.themeHue'
const themeHues = [
  { label: 'Изумрудный', value: '0deg' },
  { label: 'Лазурный', value: '40deg' },
  { label: 'Фиолетовый', value: '120deg' },
  { label: 'Розовый', value: '170deg' },
  { label: 'Золотой', value: '-70deg' },
]
const customCardsStorageKey = 'dashboard.customCards'
const customCardCount = 6
const customCardFieldCount = 5

function createEmptyCustomCardValues() {
  return Object.fromEntries(
    Array.from({ length: customCardFieldCount }, (_, index) => [`field${index + 1}`, '']),
  )
}

function loadCustomCards() {
  let storedCards = []
  try {
    const parsedCards = JSON.parse(localStorage.getItem(customCardsStorageKey) ?? '[]')
    storedCards = Array.isArray(parsedCards) ? parsedCards : []
  } catch {
    storedCards = []
  }

  return Array.from({ length: customCardCount }, (_, index) => {
    const storedValues = storedCards[index]
    if (!storedValues || typeof storedValues !== 'object') {
      return null
    }

    return Object.fromEntries(
      Array.from({ length: customCardFieldCount }, (_, fieldIndex) => {
        const fieldKey = `field${fieldIndex + 1}`
        return [fieldKey, typeof storedValues[fieldKey] === 'string' ? storedValues[fieldKey] : '']
      }),
    )
  })
}

const itemSchema = z.object({
  pair: z
    .string()
    .trim()
    .min(2, 'Пара должна содержать минимум 2 символа')
    .max(40, 'Пара слишком длинная'),
  link: z.string().trim().url('Введите корректную ссылку'),
  exchange: z
    .string()
    .trim()
    .min(2, 'Биржа должна содержать минимум 2 символа')
    .max(80, 'Название биржи слишком длинное'),
  listType: z.enum(['crypto', 'fonda']),
})

function toDatetimeLocalValue(isoValue) {
  const date = new Date(isoValue)
  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${year}-${month}-${day}T${hours}:${minutes}`
}

function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/'
  const isHomePage = pathname === '/' || pathname === ''
  const isListPage = pathname === '/list'
  const isAnalyticsPage = pathname === '/analytics'
  const isRulesPage = pathname === '/rules' || pathname === '/prompt'
  const isStrategyPage = pathname === '/strategy'
  const isKnowledgePage = pathname === '/knowledge'
  const isEmotionsPage = pathname === '/emotions'
  const goalDetailsMatch = pathname.match(/^\/goals\/(\d+)$/)
  const goalDetailsId = goalDetailsMatch ? Number(goalDetailsMatch[1]) : null
  const isGoalDetailsPage = goalDetailsId != null
  const isGoalsPage = pathname === '/goals'
  const textPageKey = isRulesPage ? 'prompt' : isStrategyPage ? 'strategy' : null

  const [items, setItems] = useState([])
  const [customCards, setCustomCards] = useState(loadCustomCards)
  const [editingCustomCardId, setEditingCustomCardId] = useState(null)
  const [customCardDraft, setCustomCardDraft] = useState(createEmptyCustomCardValues)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isEditSubmitting, setIsEditSubmitting] = useState(false)
  const [isActualizingItem, setIsActualizingItem] = useState(false)
  const [spinningGearId, setSpinningGearId] = useState(null)
  const [editingItemId, setEditingItemId] = useState(null)
  const [editValues, setEditValues] = useState({
    pair: '',
    link: '',
    exchange: '',
    createdAt: '',
    isActual: false,
    refreshed_at: null,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [apiError, setApiError] = useState('')
  const [activeTab, setActiveTab] = useState('crypto')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [analytics, setAnalytics] = useState({ totalCoins: 0, byDate: [] })
  const [analyticsPeriod, setAnalyticsPeriod] = useState('day')
  const [isAnalyticsLoading, setIsAnalyticsLoading] = useState(false)
  const [textPageContent, setTextPageContent] = useState('')
  const [textPageUpdatedAt, setTextPageUpdatedAt] = useState(null)
  const [isTextPageLoading, setIsTextPageLoading] = useState(false)
  const [isTextPageSaving, setIsTextPageSaving] = useState(false)
  const [rulesEditMode, setRulesEditMode] = useState(false)
  const [rulesDraft, setRulesDraft] = useState('')
  const [saveRulesConfirmOpen, setSaveRulesConfirmOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatSending, setChatSending] = useState(false)
  const [chatLastUser, setChatLastUser] = useState('')
  const [chatLastAssistant, setChatLastAssistant] = useState('')
  const [knowledgeTopics, setKnowledgeTopics] = useState([])
  const [knowledgeLoadingTopics, setKnowledgeLoadingTopics] = useState(false)
  const [knowledgeSearchDraft, setKnowledgeSearchDraft] = useState('')
  const [knowledgeDebouncedSearch, setKnowledgeDebouncedSearch] = useState('')
  const [knowledgeSearchResults, setKnowledgeSearchResults] = useState(null)
  const [knowledgeSearching, setKnowledgeSearching] = useState(false)
  const [knowledgeTopicForm, setKnowledgeTopicForm] = useState({ title: '', description: '' })
  const [knowledgeEditingTopicId, setKnowledgeEditingTopicId] = useState(null)
  const [knowledgeSaving, setKnowledgeSaving] = useState(false)
  const [emotionEntries, setEmotionEntries] = useState([])
  const [emotionLoading, setEmotionLoading] = useState(false)
  const [emotionSaving, setEmotionSaving] = useState(false)
  const [emotionAnalyzing, setEmotionAnalyzing] = useState(false)
  const [emotionContextResetting, setEmotionContextResetting] = useState(false)
  const [emotionEditingId, setEmotionEditingId] = useState(null)
  const [emotionAnalyzedCount, setEmotionAnalyzedCount] = useState(0)
  const [emotionForm, setEmotionForm] = useState({ title: '', mood: '', note: '' })
  const [emotionAnalysisPrompt, setEmotionAnalysisPrompt] = useState('')
  const [emotionAnalysisResult, setEmotionAnalysisResult] = useState('')
  const [emotionContextMeta, setEmotionContextMeta] = useState({
    updatedAt: null,
    contextLength: 0,
    hasContext: false,
  })
  const [financialGoals, setFinancialGoals] = useState([])
  const [financialGoalsLoading, setFinancialGoalsLoading] = useState(false)
  const [financialGoalsSaving, setFinancialGoalsSaving] = useState(false)
  const [financialGoalEditingId, setFinancialGoalEditingId] = useState(null)
  const [financialGoalForm, setFinancialGoalForm] = useState({
    title: '',
    targetAmount: '',
    currentAmount: '',
    note: '',
  })
  const [goalDetails, setGoalDetails] = useState(null)
  const [goalDetailsLoading, setGoalDetailsLoading] = useState(false)
  const [goalDetailsSaving, setGoalDetailsSaving] = useState(false)
  const [goalAdjusting, setGoalAdjusting] = useState(false)
  const [goalAdjustInput, setGoalAdjustInput] = useState('')
  const [selectedColor, setSelectedColor] = useState(() => {
    const savedColor = localStorage.getItem(fontColorStorageKey)
    if (savedColor && fontColors.some((color) => color.value === savedColor)) {
      return savedColor
    }
    return fontColors[0].value
  })
  const [selectedThemeHue, setSelectedThemeHue] = useState(() => {
    const savedHue = localStorage.getItem(themeHueStorageKey)
    if (savedHue && themeHues.some((hue) => hue.value === savedHue)) {
      return savedHue
    }
    return themeHues[0].value
  })

  useEffect(() => {
    try {
      localStorage.setItem(customCardsStorageKey, JSON.stringify(customCards))
    } catch {
      setApiError('Не удалось сохранить пользовательские карточки в этом браузере.')
    }
  }, [customCards])

  const defaultValues = useMemo(
    () => ({
      pair: '',
      link: '',
      exchange: '',
      listType: 'crypto',
    }),
    [],
  )

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(itemSchema),
    defaultValues,
  })

  const loadItems = useCallback(async ({ search, listType }) => {
    const params = new URLSearchParams()
    params.set('listType', listType)
    if (search.trim()) {
      params.set('search', search.trim())
    }
    const query = params.toString()

    setIsLoading(true)

    try {
      const response = await fetch(`/api/items${query ? `?${query}` : ''}`)
      if (!response.ok) {
        throw new Error('Не удалось загрузить элементы')
      }
      const data = await response.json()
      setItems(data)
    } catch (error) {
      setApiError(error.message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const loadKnowledgeTopics = useCallback(async () => {
    setKnowledgeLoadingTopics(true)
    setApiError('')
    try {
      const response = await fetch('/api/knowledge/topics')
      if (!response.ok) {
        throw new Error('Не удалось загрузить темы базы знаний')
      }
      const data = await response.json()
      setKnowledgeTopics(Array.isArray(data) ? data : [])
    } catch (error) {
      setApiError(error.message)
      setKnowledgeTopics([])
    } finally {
      setKnowledgeLoadingTopics(false)
    }
  }, [])

  const loadEmotionEntries = useCallback(async () => {
    setEmotionLoading(true)
    setApiError('')
    try {
      const response = await fetch('/api/emotions')
      if (!response.ok) {
        throw new Error('Не удалось загрузить записи дневника эмоций')
      }
      const data = await response.json()
      setEmotionEntries(Array.isArray(data) ? data : [])
    } catch (error) {
      setApiError(error.message)
      setEmotionEntries([])
    } finally {
      setEmotionLoading(false)
    }
  }, [])

  const loadEmotionContextMeta = useCallback(async () => {
    setApiError('')
    try {
      const response = await fetch('/api/emotions/context')
      if (!response.ok) {
        throw new Error('Не удалось загрузить контекст GPT для дневника')
      }
      const data = await response.json()
      setEmotionContextMeta({
        updatedAt: data.updatedAt ?? null,
        contextLength: (data.contextText ?? '').length,
        hasContext: Boolean((data.contextText ?? '').trim()),
      })
    } catch (error) {
      setApiError(error.message)
    }
  }, [])

  const loadFinancialGoals = useCallback(async () => {
    setFinancialGoalsLoading(true)
    setApiError('')
    try {
      const response = await fetch('/api/goals')
      if (!response.ok) {
        throw new Error('Не удалось загрузить финансовые цели')
      }
      const data = await response.json()
      setFinancialGoals(Array.isArray(data) ? data : [])
    } catch (error) {
      setApiError(error.message)
      setFinancialGoals([])
    } finally {
      setFinancialGoalsLoading(false)
    }
  }, [])

  const loadGoalDetails = useCallback(async (goalId) => {
    if (!goalId) {
      setGoalDetails(null)
      return
    }
    setGoalDetailsLoading(true)
    setApiError('')
    try {
      const response = await fetch(`/api/goals/${goalId}`)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось загрузить детали цели')
      }
      setGoalDetails(payload)
    } catch (error) {
      setApiError(error.message)
      setGoalDetails(null)
    } finally {
      setGoalDetailsLoading(false)
    }
  }, [])

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedSearch(searchDraft)
    }, 400)

    return () => clearTimeout(timeoutId)
  }, [searchDraft])

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setKnowledgeDebouncedSearch(knowledgeSearchDraft)
    }, 400)
    return () => clearTimeout(timeoutId)
  }, [knowledgeSearchDraft])

  useEffect(() => {
    if (!isKnowledgePage) {
      return
    }
    loadKnowledgeTopics()
  }, [isKnowledgePage, loadKnowledgeTopics])

  useEffect(() => {
    if (!isEmotionsPage) {
      return
    }
    loadEmotionEntries()
    loadEmotionContextMeta()
  }, [isEmotionsPage, loadEmotionEntries, loadEmotionContextMeta])

  useEffect(() => {
    if (!isGoalsPage) {
      return
    }
    loadFinancialGoals()
  }, [isGoalsPage, loadFinancialGoals])

  useEffect(() => {
    if (!isGoalDetailsPage || !goalDetailsId) {
      return
    }
    loadGoalDetails(goalDetailsId)
  }, [isGoalDetailsPage, goalDetailsId, loadGoalDetails])

  useEffect(() => {
    if (!isKnowledgePage) {
      return
    }
    const q = knowledgeDebouncedSearch.trim()
    if (!q) {
      setKnowledgeSearchResults(null)
      setKnowledgeSearching(false)
      return
    }
    let cancelled = false
    const run = async () => {
      setKnowledgeSearching(true)
      setApiError('')
      try {
        const response = await fetch(`/api/knowledge/search?q=${encodeURIComponent(q)}`)
        if (!response.ok) {
          throw new Error('Не удалось выполнить поиск')
        }
        const data = await response.json()
        if (!cancelled) {
          setKnowledgeSearchResults(Array.isArray(data.results) ? data.results : [])
        }
      } catch (error) {
        if (!cancelled) {
          setApiError(error.message)
          setKnowledgeSearchResults([])
        }
      } finally {
        if (!cancelled) {
          setKnowledgeSearching(false)
        }
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [isKnowledgePage, knowledgeDebouncedSearch])

  useEffect(() => {
    if (!isListPage) {
      return
    }
    loadItems({ search: debouncedSearch, listType: activeTab })
  }, [activeTab, debouncedSearch, isListPage, loadItems])

  useEffect(() => {
    if (!isAnalyticsPage) {
      return
    }

    let cancelled = false

    const loadAnalytics = async () => {
      setIsAnalyticsLoading(true)
      setApiError('')

      try {
        const response = await fetch(`/api/analytics?period=${analyticsPeriod}`)
        if (!response.ok) {
          throw new Error('Не удалось загрузить аналитику')
        }
        const data = await response.json()
        if (!cancelled) {
          setAnalytics({
            totalCoins: data.totalCoins ?? 0,
            byDate: Array.isArray(data.byDate) ? data.byDate : [],
          })
        }
      } catch (error) {
        if (!cancelled) {
          setApiError(error.message)
        }
      } finally {
        if (!cancelled) {
          setIsAnalyticsLoading(false)
        }
      }
    }

    loadAnalytics()

    return () => {
      cancelled = true
    }
  }, [analyticsPeriod, isAnalyticsPage])

  useEffect(() => {
    if (!textPageKey) {
      return
    }

    let cancelled = false

    const loadTextPage = async () => {
      setIsTextPageLoading(true)
      setApiError('')

      try {
        const response = await fetch(`/api/pages/${textPageKey}`)
        if (!response.ok) {
          throw new Error('Не удалось загрузить текст страницы')
        }
        const data = await response.json()
        if (!cancelled) {
          setTextPageContent(data.content ?? '')
          setTextPageUpdatedAt(data.updatedAt ?? null)
        }
      } catch (error) {
        if (!cancelled) {
          setApiError(error.message)
        }
      } finally {
        if (!cancelled) {
          setIsTextPageLoading(false)
        }
      }
    }

    loadTextPage()

    return () => {
      cancelled = true
    }
  }, [textPageKey])

  useEffect(() => {
    if (isRulesPage) {
      setRulesEditMode(false)
      setRulesDraft('')
      setSaveRulesConfirmOpen(false)
      setChatInput('')
      setChatLastUser('')
      setChatLastAssistant('')
    } else {
      setSaveRulesConfirmOpen(false)
      setRulesEditMode(false)
    }
  }, [isRulesPage, pathname])

  useEffect(() => {
    localStorage.setItem(fontColorStorageKey, selectedColor)
  }, [selectedColor])

  useEffect(() => {
    localStorage.setItem(themeHueStorageKey, selectedThemeHue)
  }, [selectedThemeHue])

  const onSubmit = async (values) => {
    setApiError('')
    setIsSubmitting(true)

    try {
      const response = await fetch('/api/items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(values),
      })

      const payload = await response.json()

      if (!response.ok) {
        throw new Error(payload.message ?? 'Ошибка при добавлении элемента')
      }

      await loadItems({ search: searchDraft, listType: activeTab })
      reset(defaultValues)
      setValue('listType', activeTab)
      setIsCreateModalOpen(false)
    } catch (error) {
      setApiError(error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const openEditModal = (item) => {
    setApiError('')
    setSpinningGearId(item.id)
    setTimeout(() => setSpinningGearId(null), 600)
    setEditingItemId(item.id)
    setEditValues({
      pair: item.pair,
      link: item.link,
      exchange: item.exchange,
      createdAt: toDatetimeLocalValue(item.created_at),
      isActual: Boolean(item.is_actual),
      refreshed_at: item.refreshed_at ?? null,
    })
    setIsEditModalOpen(true)
  }

  const handleSaveEdit = async () => {
    if (!editingItemId) {
      return
    }
    try {
      setApiError('')
      setIsEditSubmitting(true)
      const response = await fetch(`/api/items/${editingItemId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          pair: editValues.pair,
          link: editValues.link,
          exchange: editValues.exchange,
          createdAt: new Date(editValues.createdAt).toISOString(),
          isActual: editValues.isActual,
        }),
      })

      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось обновить элемент')
      }

      setItems((prev) => prev.map((item) => (item.id === editingItemId ? payload : item)))
      setIsEditModalOpen(false)
      setEditingItemId(null)
    } catch (error) {
      setApiError(error.message)
    } finally {
      setIsEditSubmitting(false)
    }
  }

  const handleActualizeItem = async () => {
    if (!editingItemId) {
      return
    }
    setApiError('')
    setIsActualizingItem(true)
    try {
      const response = await fetch(`/api/items/${editingItemId}/actualize`, { method: 'POST' })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось актуализировать элемент')
      }
      setItems((prev) => prev.map((item) => (item.id === editingItemId ? payload : item)))
      setEditValues((prev) => ({
        ...prev,
        refreshed_at: payload.refreshed_at ?? null,
      }))
    } catch (error) {
      setApiError(error.message)
    } finally {
      setIsActualizingItem(false)
    }
  }

  const performSaveRules = async () => {
    setApiError('')
    setIsTextPageSaving(true)

    try {
      const response = await fetch('/api/pages/prompt', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: rulesDraft }),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось сохранить текст')
      }
      setTextPageContent(payload.content ?? rulesDraft)
      setTextPageUpdatedAt(payload.updatedAt ?? null)
      setRulesEditMode(false)
      setSaveRulesConfirmOpen(false)
    } catch (error) {
      setApiError(error.message)
    } finally {
      setIsTextPageSaving(false)
    }
  }

  const handleSaveStrategyPage = async () => {
    if (textPageKey !== 'strategy') {
      return
    }
    setApiError('')
    setIsTextPageSaving(true)

    try {
      const response = await fetch('/api/pages/strategy', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content: textPageContent }),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось сохранить текст')
      }
      setTextPageUpdatedAt(payload.updatedAt ?? null)
    } catch (error) {
      setApiError(error.message)
    } finally {
      setIsTextPageSaving(false)
    }
  }

  const handleRulesChatSend = async () => {
    const trimmed = chatInput.trim()
    if (!trimmed) {
      return
    }
    setApiError('')
    setChatSending(true)
    setChatLastUser(trimmed)
    setChatLastAssistant('')
    setChatInput('')
    try {
      const response = await fetch('/api/chat/rules', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: trimmed }),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось получить ответ')
      }
      setChatLastAssistant(payload.reply ?? '')
    } catch (error) {
      setApiError(error.message)
    } finally {
      setChatSending(false)
    }
  }

  const chartData = analytics.byDate

  const resetKnowledgeTopicForm = () => {
    setKnowledgeTopicForm({ title: '', description: '' })
    setKnowledgeEditingTopicId(null)
  }

  const startEditKnowledgeTopic = (topic) => {
    setKnowledgeEditingTopicId(topic.id)
    setKnowledgeTopicForm({
      title: topic.title,
      description: topic.description ?? '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSaveKnowledgeTopic = async () => {
    const title = knowledgeTopicForm.title.trim()
    if (!title) {
      return
    }
    setKnowledgeSaving(true)
    setApiError('')
    try {
      if (knowledgeEditingTopicId != null) {
        const response = await fetch(`/api/knowledge/topics/${knowledgeEditingTopicId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description: knowledgeTopicForm.description,
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.message ?? 'Не удалось сохранить тему')
        }
      } else {
        const response = await fetch('/api/knowledge/topics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description: knowledgeTopicForm.description,
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.message ?? 'Не удалось добавить тему')
        }
      }
      resetKnowledgeTopicForm()
      await loadKnowledgeTopics()
      if (knowledgeDebouncedSearch.trim()) {
        const r = await fetch(
          `/api/knowledge/search?q=${encodeURIComponent(knowledgeDebouncedSearch.trim())}`,
        )
        if (r.ok) {
          const data = await r.json()
          setKnowledgeSearchResults(Array.isArray(data.results) ? data.results : [])
        }
      }
    } catch (error) {
      setApiError(error.message)
    } finally {
      setKnowledgeSaving(false)
    }
  }

  const handleDeleteKnowledgeTopic = async (id) => {
    if (!window.confirm('Удалить эту тему?')) {
      return
    }
    setApiError('')
    try {
      const response = await fetch(`/api/knowledge/topics/${id}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.message ?? 'Не удалось удалить тему')
      }
      if (knowledgeEditingTopicId === id) {
        resetKnowledgeTopicForm()
      }
      await loadKnowledgeTopics()
      if (knowledgeDebouncedSearch.trim()) {
        const r = await fetch(
          `/api/knowledge/search?q=${encodeURIComponent(knowledgeDebouncedSearch.trim())}`,
        )
        if (r.ok) {
          const data = await r.json()
          setKnowledgeSearchResults(Array.isArray(data.results) ? data.results : [])
        }
      }
    } catch (error) {
      setApiError(error.message)
    }
  }

  const resetEmotionForm = () => {
    setEmotionEditingId(null)
    setEmotionForm({ title: '', mood: '', note: '' })
  }

  const startEditEmotionEntry = (entry) => {
    setEmotionEditingId(entry.id)
    setEmotionForm({
      title: entry.title ?? '',
      mood: entry.mood ?? '',
      note: entry.note ?? '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSaveEmotionEntry = async () => {
    const title = emotionForm.title.trim()
    if (!title) {
      return
    }
    setApiError('')
    setEmotionSaving(true)
    try {
      if (emotionEditingId != null) {
        const response = await fetch(`/api/emotions/${emotionEditingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            mood: emotionForm.mood,
            note: emotionForm.note,
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.message ?? 'Не удалось обновить запись')
        }
      } else {
        const response = await fetch('/api/emotions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            mood: emotionForm.mood,
            note: emotionForm.note,
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.message ?? 'Не удалось добавить запись')
        }
      }
      resetEmotionForm()
      await loadEmotionEntries()
    } catch (error) {
      setApiError(error.message)
    } finally {
      setEmotionSaving(false)
    }
  }

  const handleDeleteEmotionEntry = async (id) => {
    if (!window.confirm('Удалить эту запись из дневника эмоций?')) {
      return
    }
    setApiError('')
    try {
      const response = await fetch(`/api/emotions/${id}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.message ?? 'Не удалось удалить запись')
      }
      if (emotionEditingId === id) {
        resetEmotionForm()
      }
      await loadEmotionEntries()
    } catch (error) {
      setApiError(error.message)
    }
  }

  const handleAnalyzeEmotionDiary = async () => {
    setApiError('')
    setEmotionAnalyzing(true)
    try {
      const response = await fetch('/api/emotions/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userPrompt: emotionAnalysisPrompt }),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось выполнить анализ дневника')
      }
      setEmotionAnalysisResult(payload.reply ?? '')
      setEmotionAnalyzedCount(payload.analyzedCount ?? 0)
      setEmotionContextMeta((prev) => ({
        ...prev,
        updatedAt: payload.contextUpdatedAt ?? prev.updatedAt,
        contextLength: payload.contextLength ?? prev.contextLength,
        hasContext: (payload.contextLength ?? 0) > 0,
      }))
    } catch (error) {
      setApiError(error.message)
    } finally {
      setEmotionAnalyzing(false)
    }
  }

  const handleResetEmotionContext = async () => {
    if (!window.confirm('Очистить сохранённый контекст GPT для дневника эмоций?')) {
      return
    }
    setApiError('')
    setEmotionContextResetting(true)
    try {
      const response = await fetch('/api/emotions/context', { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.message ?? 'Не удалось очистить контекст')
      }
      setEmotionContextMeta({
        updatedAt: null,
        contextLength: 0,
        hasContext: false,
      })
    } catch (error) {
      setApiError(error.message)
    } finally {
      setEmotionContextResetting(false)
    }
  }

  const formatMoney = (value) => {
    const numericValue = Number(value ?? 0)
    if (!Number.isFinite(numericValue)) {
      return '0'
    }
    return new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(numericValue)
  }

  const resetFinancialGoalForm = () => {
    setFinancialGoalEditingId(null)
    setFinancialGoalForm({
      title: '',
      targetAmount: '',
      currentAmount: '',
      note: '',
    })
  }

  const startEditFinancialGoal = (goal) => {
    setFinancialGoalEditingId(goal.id)
    setFinancialGoalForm({
      title: goal.title ?? '',
      targetAmount: String(goal.targetAmount ?? ''),
      currentAmount: String(goal.currentAmount ?? ''),
      note: goal.note ?? '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSaveFinancialGoal = async () => {
    const title = financialGoalForm.title.trim()
    const targetAmount = Number(financialGoalForm.targetAmount)
    const currentAmount = Number(financialGoalForm.currentAmount || 0)

    if (!title || !Number.isFinite(targetAmount) || targetAmount <= 0) {
      setApiError('Заполните название и корректную целевую сумму больше 0.')
      return
    }
    if (!Number.isFinite(currentAmount) || currentAmount < 0) {
      setApiError('Текущая сумма должна быть числом не меньше 0.')
      return
    }

    setApiError('')
    setFinancialGoalsSaving(true)
    try {
      if (financialGoalEditingId != null) {
        const response = await fetch(`/api/goals/${financialGoalEditingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            targetAmount,
            currentAmount,
            note: financialGoalForm.note,
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.message ?? 'Не удалось обновить цель')
        }
      } else {
        const response = await fetch('/api/goals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            targetAmount,
            currentAmount,
            note: financialGoalForm.note,
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.message ?? 'Не удалось создать цель')
        }
      }
      resetFinancialGoalForm()
      await loadFinancialGoals()
    } catch (error) {
      setApiError(error.message)
    } finally {
      setFinancialGoalsSaving(false)
    }
  }

  const handleDeleteFinancialGoal = async (goalId) => {
    if (!window.confirm('Удалить финансовую цель?')) {
      return
    }
    setApiError('')
    try {
      const response = await fetch(`/api/goals/${goalId}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.message ?? 'Не удалось удалить цель')
      }
      if (financialGoalEditingId === goalId) {
        resetFinancialGoalForm()
      }
      await loadFinancialGoals()
    } catch (error) {
      setApiError(error.message)
    }
  }

  const handleSaveGoalDetails = async () => {
    if (!goalDetails) {
      return
    }
    const title = goalDetails.title?.trim()
    const targetAmount = Number(goalDetails.targetAmount)
    const currentAmount = Number(goalDetails.currentAmount)

    if (!title || !Number.isFinite(targetAmount) || targetAmount <= 0) {
      setApiError('Проверьте название и целевую сумму: цель должна быть больше 0.')
      return
    }
    if (!Number.isFinite(currentAmount) || currentAmount < 0) {
      setApiError('Текущая сумма должна быть числом не меньше 0.')
      return
    }

    setGoalDetailsSaving(true)
    setApiError('')
    try {
      const response = await fetch(`/api/goals/${goalDetails.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          targetAmount,
          currentAmount,
          note: goalDetails.note ?? '',
        }),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось сохранить цель')
      }
      setGoalDetails(payload)
    } catch (error) {
      setApiError(error.message)
    } finally {
      setGoalDetailsSaving(false)
    }
  }

  const handleAdjustGoalAmount = async (sign) => {
    if (!goalDetails) {
      return
    }
    const amount = Number(goalAdjustInput)
    if (!Number.isFinite(amount) || amount <= 0) {
      setApiError('Введите сумму изменения больше 0.')
      return
    }
    const delta = sign === 'minus' ? -amount : amount

    setGoalAdjusting(true)
    setApiError('')
    try {
      const response = await fetch(`/api/goals/${goalDetails.id}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta }),
      })
      const payload = await response.json()
      if (!response.ok) {
        throw new Error(payload.message ?? 'Не удалось изменить сумму')
      }
      setGoalDetails(payload)
      setGoalAdjustInput('')
    } catch (error) {
      setApiError(error.message)
    } finally {
      setGoalAdjusting(false)
    }
  }

  const handleDeleteGoalDetails = async () => {
    if (!goalDetails) {
      return
    }
    if (!window.confirm('Удалить цель и вернуться к списку?')) {
      return
    }
    setApiError('')
    try {
      const response = await fetch(`/api/goals/${goalDetails.id}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.message ?? 'Не удалось удалить цель')
      }
      window.location.href = '/goals'
    } catch (error) {
      setApiError(error.message)
    }
  }

  const headerTitle = isAnalyticsPage
    ? 'Аналитика'
    : isKnowledgePage
      ? 'База знаний'
      : isEmotionsPage
        ? 'Дневник эмоций'
      : isGoalDetailsPage
        ? 'Цель: детали'
      : isGoalsPage
        ? 'Финансовые цели'
      : isRulesPage
        ? 'Правила'
        : isStrategyPage
          ? 'Стратегия торговли'
          : isListPage
            ? 'Список инструментов'
            : 'Trade Controller'
  const pageKicker = isKnowledgePage
    ? 'Knowledge Base'
    : isEmotionsPage
      ? 'Emotion Journal'
    : isGoalDetailsPage || isGoalsPage
      ? 'Financial Goals'
    : isRulesPage
      ? 'Trading Rules'
      : isStrategyPage
        ? 'Trading Strategy'
        : isAnalyticsPage
          ? 'Trading Analytics'
          : 'Trade Controller'

  return (
    <main
      className="relative min-h-screen overflow-hidden bg-[#060b0a] px-4 py-8 text-[var(--font-color)]"
      style={{ '--font-color': selectedColor }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-[-120px] h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-emerald-400/20 blur-[110px]" />
        <div className="absolute bottom-[-120px] right-[-80px] h-[360px] w-[360px] rounded-full bg-teal-500/10 blur-[120px]" />
      </div>
      <div
        className={`relative mx-auto w-full ${isHomePage ? 'max-w-[1400px]' : isRulesPage || isKnowledgePage || isEmotionsPage || isGoalsPage || isGoalDetailsPage ? 'max-w-7xl' : 'max-w-6xl'}`}
        style={{ filter: `hue-rotate(${selectedThemeHue})` }}
      >
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-[#0a1513]/75 px-4 py-3 shadow-[0_0_40px_rgba(16,185,129,0.08)] backdrop-blur-xl [animation:headerDropIn_360ms_ease-out]">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="rounded-full border border-emerald-300/40 bg-emerald-400/10 px-3 py-1 text-xs uppercase tracking-[0.2em] text-emerald-200">
              {pageKicker}
            </span>
            <h1 className="text-lg font-semibold tracking-wide text-white">{headerTitle}</h1>
            <a
              href="/"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isHomePage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Главная
            </a>
            <a
              href="/list"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isListPage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Список
            </a>
            <a
              href="/analytics"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isAnalyticsPage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Аналитика
            </a>
            <a
              href="/rules"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isRulesPage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Правила
            </a>
            <a
              href="/strategy"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isStrategyPage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Стратегия
            </a>
            <a
              href="/knowledge"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isKnowledgePage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              База знаний
            </a>
            <a
              href="/emotions"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isEmotionsPage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Дневник эмоций
            </a>
            <a
              href="/goals"
              className={`rounded-full px-3 py-2 text-sm font-medium transition ${
                isGoalsPage || isGoalDetailsPage
                  ? 'bg-emerald-400 text-[#04231b]'
                  : 'border border-emerald-300/30 bg-white/0 text-emerald-100 hover:bg-emerald-400/10'
              }`}
            >
              Фин. цели
            </a>
            {isListPage ? (
            <button
              type="button"
              onClick={() => {
                setApiError('')
                setValue('listType', activeTab)
                setIsCreateModalOpen(true)
              }}
              className="rounded-full bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300"
            >
              Добавить
            </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="fontColor" className="text-sm text-emerald-100/70">
              Цвет шрифта
            </label>
            <select
              id="fontColor"
              value={selectedColor}
              onChange={(event) => setSelectedColor(event.target.value)}
              className="rounded-full border border-emerald-200/30 bg-[#07100f] px-3 py-2 text-sm text-emerald-50 outline-none transition focus:border-emerald-300"
            >
              {fontColors.map((color) => (
                <option key={color.value} value={color.value}>
                  {color.label}
                </option>
              ))}
            </select>
            <label htmlFor="themeHue" className="text-sm text-emerald-100/70">
              Оттенок темы
            </label>
            <select
              id="themeHue"
              value={selectedThemeHue}
              onChange={(event) => setSelectedThemeHue(event.target.value)}
              className="rounded-full border border-emerald-200/30 bg-[#07100f] px-3 py-2 text-sm text-emerald-50 outline-none transition focus:border-emerald-300"
            >
              {themeHues.map((hue) => (
                <option key={hue.value} value={hue.value}>
                  {hue.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        {isHomePage ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(390px,1fr)] xl:items-start">
          <section className="w-full rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 text-emerald-50 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl sm:p-8">
            <div className="mb-8 flex flex-col items-center gap-2 text-center sm:mb-10">
              <span
                className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-emerald-300/40 text-lg text-emerald-200"
                aria-hidden
              >
                ◎
              </span>
              <h2 className="text-2xl font-semibold text-white sm:text-3xl">Trade Controller</h2>
              <p className="max-w-lg text-sm text-emerald-100/65">
                Выбери раздел — список, аналитика, правила, стратегия, база знаний, дневник эмоций или финансовые цели.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
              <a
                href="/list"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">01</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">Список</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  Пары, биржи и ссылки — веди учёт инструментов в двух списках.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
              <a
                href="/analytics"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">02</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">Аналитика</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  Динамика по датам и общая картина по сохранённым позициям.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
              <a
                href="/rules"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">03</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">Правила</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  Текст правил и вопросы к GPT по твоим формулировкам.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
              <a
                href="/strategy"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">04</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">Стратегия</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  Описание торговой стратегии в одном месте, с сохранением в базу.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
              <a
                href="/knowledge"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8 lg:col-span-1"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">05</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">База знаний</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  Темы с заголовком и описанием: форма на странице, список и поиск по всем темам.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
              <a
                href="/emotions"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8 lg:col-span-1"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">06</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">Дневник эмоций</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  CRUD-записи по состоянию в сделках и кнопка анализа через GPT по всему дневнику.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
              <a
                href="/goals"
                className="group flex min-h-[11rem] flex-col justify-end rounded-3xl border border-emerald-300/25 bg-[#040b0a]/90 p-6 shadow-[0_0_0_1px_rgba(16,185,129,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300/45 hover:shadow-[0_20px_50px_rgba(16,185,129,0.18)] md:min-h-[14rem] md:p-8 lg:col-span-1"
              >
                <span className="mb-2 text-xs uppercase tracking-[0.2em] text-emerald-200/70">07</span>
                <span className="text-2xl font-semibold text-white sm:text-3xl">Финансовые цели</span>
                <span className="mt-2 text-sm text-emerald-100/65">
                  Цели в виде прогресс-баров и отдельная страница деталей с добавлением/убавлением суммы.
                </span>
                <span className="mt-4 inline-flex text-sm font-medium text-emerald-300 group-hover:text-emerald-200">
                  Перейти →
                </span>
              </a>
            </div>
          </section>

          <section className="w-full rounded-3xl border border-cyan-300/20 bg-[#081311]/80 p-5 text-emerald-50 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-3 border-b border-emerald-200/10 pb-4">
              <div>
                <p className="mb-1 text-xs uppercase tracking-[0.2em] text-cyan-200/70">Личная область</p>
                <h2 className="text-xl font-semibold text-white">Мои карточки</h2>
                <p className="mt-1 text-xs text-emerald-100/60">6 карточек, в каждой — 5 полей</p>
              </div>
              <span className="rounded-full border border-cyan-300/30 px-3 py-1 text-xs text-cyan-100/75">06</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {customCards.map((card, cardIndex) => {
                const cardId = cardIndex + 1
                const isEditing = editingCustomCardId === cardId

                return (
                  <article
                    key={cardId}
                    className="min-w-0 rounded-2xl border border-cyan-300/20 bg-[#040b0a]/90 p-3 shadow-[0_0_0_1px_rgba(34,211,238,0.04)]"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white">Карточка {String(cardId).padStart(2, '0')}</h3>
                      {card ? <span className="text-[10px] uppercase tracking-wider text-emerald-200/60">Сохранена</span> : null}
                    </div>

                    {isEditing ? (
                      <form
                        className="space-y-2"
                        onSubmit={(event) => {
                          event.preventDefault()
                          setCustomCards((previousCards) =>
                            previousCards.map((previousCard, index) =>
                              index === cardIndex ? { ...customCardDraft } : previousCard,
                            ),
                          )
                          setEditingCustomCardId(null)
                        }}
                      >
                        {Array.from({ length: customCardFieldCount }, (_, fieldIndex) => {
                          const fieldKey = `field${fieldIndex + 1}`
                          const fieldId = `custom-card-${cardId}-${fieldKey}`
                          return (
                            <div key={fieldKey}>
                              <label htmlFor={fieldId} className="mb-1 block text-[11px] text-emerald-100/65">
                                Поле {fieldIndex + 1}
                              </label>
                              <input
                                id={fieldId}
                                type="text"
                                value={customCardDraft[fieldKey]}
                                onChange={(event) =>
                                  setCustomCardDraft((draft) => ({ ...draft, [fieldKey]: event.target.value }))
                                }
                                placeholder={`Заполните поле ${fieldIndex + 1}`}
                                className="w-full rounded-lg border border-emerald-300/20 bg-[#081311] px-2.5 py-2 text-xs text-emerald-50 outline-none transition placeholder:text-emerald-100/30 focus:border-cyan-300/60"
                              />
                            </div>
                          )
                        })}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="submit"
                            className="rounded-full bg-cyan-300 px-3 py-1.5 text-xs font-semibold text-[#04231b] transition hover:bg-cyan-200"
                          >
                            Сохранить
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCustomCardId(null)}
                            className="rounded-full border border-emerald-300/25 px-3 py-1.5 text-xs text-emerald-100 transition hover:bg-emerald-400/10"
                          >
                            Отмена
                          </button>
                          {card ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomCards((previousCards) =>
                                  previousCards.map((previousCard, index) =>
                                    index === cardIndex ? null : previousCard,
                                  ),
                                )
                                setEditingCustomCardId(null)
                              }}
                              className="rounded-full border border-red-400/25 px-3 py-1.5 text-xs text-red-200 transition hover:bg-red-950/40"
                            >
                              Удалить
                            </button>
                          ) : null}
                        </div>
                      </form>
                    ) : card ? (
                      <>
                        <dl className="space-y-2">
                          {Array.from({ length: customCardFieldCount }, (_, fieldIndex) => {
                            const fieldKey = `field${fieldIndex + 1}`
                            return (
                              <div key={fieldKey} className="min-w-0">
                                <dt className="text-[10px] uppercase tracking-wide text-emerald-100/45">
                                  Поле {fieldIndex + 1}
                                </dt>
                                <dd className="break-words text-xs text-emerald-50">
                                  {card[fieldKey] || <span className="text-emerald-100/35">—</span>}
                                </dd>
                              </div>
                            )
                          })}
                        </dl>
                        <div className="mt-3 flex gap-2 border-t border-emerald-200/10 pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              setCustomCardDraft({ ...card })
                              setEditingCustomCardId(cardId)
                            }}
                            className="rounded-full border border-cyan-300/30 px-3 py-1.5 text-xs text-cyan-100 transition hover:bg-cyan-300/10"
                          >
                            Изменить
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCustomCards((previousCards) =>
                                previousCards.map((previousCard, index) =>
                                  index === cardIndex ? null : previousCard,
                                ),
                              )
                            }
                            className="rounded-full border border-red-400/25 px-3 py-1.5 text-xs text-red-200 transition hover:bg-red-950/40"
                          >
                            Удалить
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex min-h-24 flex-col items-start justify-between gap-3">
                        <p className="text-xs text-emerald-100/50">Пока пусто. Добавь свои данные в 5 полей.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomCardDraft(createEmptyCustomCardValues())
                            setEditingCustomCardId(cardId)
                          }}
                          className="rounded-full border border-cyan-300/30 px-3 py-1.5 text-xs text-cyan-100 transition hover:bg-cyan-300/10"
                        >
                          Заполнить карточку
                        </button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </section>
          </div>
        ) : textPageKey ? (
          isRulesPage ? (
            <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
              <div className="mb-6 border-b border-emerald-200/10 pb-4">
                <p className="mb-2 inline-flex rounded-full border border-emerald-300/40 bg-emerald-400/10 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-emerald-200">
                  AI Trading Assistant
                </p>
                <h2 className="mb-2 text-3xl font-semibold leading-tight text-white">Правила торговли</h2>
                <p className="max-w-3xl text-sm text-emerald-100/70">
                  Слева хранятся твои правила: в обычном режиме это только текст. В режиме редактирования можно
                  изменить текст и сохранить в базу после подтверждения. Справа — вопросы к GPT по текущим
                  правилам (диалог на сервере не сохраняется).
                </p>
              </div>
              <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
                <div className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <h3 className="mb-2 text-base font-semibold text-emerald-50">Правила</h3>
                  <p className="mb-3 text-xs text-emerald-100/60">
                    {rulesEditMode
                      ? 'Внесите изменения и нажмите «Сохранить» — откроется подтверждение.'
                      : 'Просмотр текста. Нажмите «Редактировать», чтобы изменить.'}
                  </p>
                  {isTextPageLoading ? (
                    <p className="text-sm text-emerald-100/60">Загрузка...</p>
                  ) : rulesEditMode ? (
                    <textarea
                      value={rulesDraft}
                      onChange={(event) => setRulesDraft(event.target.value)}
                      rows={14}
                      className="w-full resize-y rounded-2xl border border-emerald-300/25 bg-[#020807] px-4 py-3 text-sm text-emerald-50 outline-none transition focus:border-emerald-300 focus:shadow-[0_0_0_3px_rgba(52,211,153,0.2)]"
                      placeholder="Опишите правила..."
                    />
                  ) : (
                    <div className="min-h-[220px] whitespace-pre-wrap rounded-2xl border border-emerald-300/15 bg-[#020807] px-4 py-3 text-sm text-emerald-100/90">
                      {textPageContent.trim()
                        ? textPageContent
                        : 'Правила пока пусты. Нажмите «Редактировать», чтобы добавить текст.'}
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-emerald-100/60">
                      {textPageUpdatedAt
                        ? `Последнее сохранение: ${new Date(textPageUpdatedAt).toLocaleString('ru-RU')}`
                        : 'Ещё не сохранялось'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {rulesEditMode ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRulesDraft(textPageContent)
                              setRulesEditMode(false)
                            }}
                            className="rounded-full border border-emerald-300/35 px-4 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            onClick={() => setSaveRulesConfirmOpen(true)}
                            disabled={isTextPageSaving}
                            className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] shadow-[0_12px_30px_rgba(16,185,129,0.3)] transition hover:bg-emerald-300 disabled:opacity-60"
                          >
                            Сохранить
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRulesDraft(textPageContent)
                            setRulesEditMode(true)
                          }}
                          className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] shadow-[0_12px_30px_rgba(16,185,129,0.3)] transition hover:bg-emerald-300"
                        >
                          Редактировать
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <h3 className="mb-2 text-base font-semibold text-emerald-50">Вопрос по правилам (GPT)</h3>
                  <p className="mb-3 text-xs text-emerald-100/60">
                    Задай вопрос — ответ строится по актуальному тексту правил из базы. История переписки нигде не
                    хранится; на экране показывается только последний обмен.
                  </p>
                  {chatLastUser ? (
                    <div className="mb-3 space-y-2 rounded-xl border border-emerald-300/15 bg-[#020807] p-3 text-sm">
                      <p className="text-xs uppercase tracking-wide text-emerald-200/70">Вопрос</p>
                      <p className="whitespace-pre-wrap text-emerald-50">{chatLastUser}</p>
                      <p className="pt-2 text-xs uppercase tracking-wide text-emerald-200/70">Ответ</p>
                      {chatSending ? (
                        <p className="text-emerald-100/60">Думаю...</p>
                      ) : (
                        <p className="whitespace-pre-wrap text-emerald-100/90">
                          {chatLastAssistant || '—'}
                        </p>
                      )}
                    </div>
                  ) : null}
                  <textarea
                    value={chatInput}
                    onChange={(event) => setChatInput(event.target.value)}
                    rows={4}
                    placeholder="Например: при каких условиях по правилам можно усреднять позицию?"
                    className="mb-2 w-full resize-y rounded-2xl border border-emerald-300/25 bg-[#020807] px-4 py-3 text-sm text-emerald-50 outline-none transition focus:border-emerald-300"
                  />
                  <button
                    type="button"
                    onClick={handleRulesChatSend}
                    disabled={chatSending || !chatInput.trim()}
                    className="w-full rounded-full bg-emerald-400/90 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:opacity-50"
                  >
                    {chatSending ? 'Отправка...' : 'Отправить'}
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
              <div className="mb-6 border-b border-emerald-200/10 pb-4">
                <p className="mb-2 inline-flex rounded-full border border-emerald-300/40 bg-emerald-400/10 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-emerald-200">
                  AI Trading Assistant
                </p>
                <h2 className="mb-2 text-3xl font-semibold leading-tight text-white">База торговой стратегии</h2>
                <p className="max-w-2xl text-sm text-emerald-100/70">
                  Храни описание стратегии в одном месте. Изменения сохраняются в базе и доступны сразу после
                  обновления страницы.
                </p>
              </div>
              <h3 className="mb-2 text-base font-semibold text-emerald-50">Стратегия торговли</h3>
              <p className="mb-4 text-xs text-emerald-100/60">
                Редактируйте текст ниже и нажмите «Сохранить». Данные хранятся в базе.
              </p>
              {isTextPageLoading ? (
                <p className="text-sm text-emerald-100/60">Загрузка...</p>
              ) : (
                <>
                  <textarea
                    value={textPageContent}
                    onChange={(event) => setTextPageContent(event.target.value)}
                    rows={16}
                    className="w-full resize-y rounded-2xl border border-emerald-300/25 bg-[#040b0a]/90 px-4 py-3 text-sm text-emerald-50 outline-none transition focus:border-emerald-300 focus:shadow-[0_0_0_3px_rgba(52,211,153,0.2)]"
                    placeholder="Опишите стратегию торговли..."
                  />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-emerald-100/60">
                      {textPageUpdatedAt
                        ? `Последнее сохранение: ${new Date(textPageUpdatedAt).toLocaleString('ru-RU')}`
                        : 'Ещё не сохранялось'}
                    </p>
                    <button
                      type="button"
                      onClick={handleSaveStrategyPage}
                      disabled={isTextPageSaving}
                      className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] shadow-[0_12px_30px_rgba(16,185,129,0.3)] transition hover:bg-emerald-300 disabled:opacity-60"
                    >
                      {isTextPageSaving ? 'Сохранение...' : 'Сохранить'}
                    </button>
                  </div>
                </>
              )}
            </section>
          )
        ) : isAnalyticsPage ? (
          <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Аналитика</h2>
              <span className="rounded-full border border-emerald-300/35 bg-emerald-400/10 px-3 py-1 text-[11px] uppercase tracking-[0.12em] text-emerald-200">
                Live Stats
              </span>
            </div>
            {isAnalyticsLoading ? (
              <p className="text-sm text-emerald-100/60">Загрузка аналитики...</p>
            ) : (
              <>
                <div className="mb-4 rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <p className="text-xs text-emerald-100/60">Общее число монет (все списки)</p>
                  <p className="mt-1 text-3xl font-semibold text-emerald-200">{analytics.totalCoins}</p>
                </div>
                <div className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-emerald-50">Динамика по датам</p>
                    <select
                      value={analyticsPeriod}
                      onChange={(event) => setAnalyticsPeriod(event.target.value)}
                      className="rounded-full border border-emerald-300/35 bg-[#07100f] px-3 py-1 text-xs text-emerald-100 outline-none transition focus:border-emerald-300"
                    >
                      {analyticsPeriods.map((period) => (
                        <option key={period.value} value={period.value}>
                          {period.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {chartData.length === 0 ? (
                    <p className="text-xs text-emerald-100/60">Пока нет данных для графика.</p>
                  ) : (
                    <>
                      <div className="h-56 w-full rounded-xl border border-emerald-300/20 bg-[#020706] p-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#15493b" />
                            <XAxis dataKey="date" stroke="#7dd3b7" tick={{ fill: '#a7f3d0', fontSize: 11 }} />
                            <YAxis
                              allowDecimals={false}
                              stroke="#7dd3b7"
                              tick={{ fill: '#a7f3d0', fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#05100e',
                                border: '1px solid #2b7c67',
                                borderRadius: '8px',
                                color: '#d1fae5',
                              }}
                              labelStyle={{ color: '#d1fae5' }}
                              formatter={(value) => [`${value}`, 'Монет']}
                              labelFormatter={(label) => `Дата: ${label}`}
                            />
                            <Line
                              type="monotone"
                              dataKey="count"
                              stroke="#34d399"
                              strokeWidth={2}
                              dot={{ r: 4, fill: '#6ee7b7' }}
                              activeDot={{ r: 6, fill: '#bbf7d0' }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {chartData.map((point) => (
                          <span
                            key={point.date}
                            className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2 py-1 text-[10px] text-emerald-100/80"
                          >
                            {point.date}: {point.count}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </section>
        ) : isKnowledgePage ? (
          <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
            <div className="mb-5 border-b border-emerald-200/10 pb-4">
              <h2 className="text-xl font-semibold text-white">База знаний</h2>
              <p className="mt-1 text-sm text-emerald-100/65">
                Добавляй темы с заголовком и описанием. Ниже — общий список; поиск по всем темам (несколько слов через
                пробел — каждое должно встретиться в заголовке или описании).
              </p>
            </div>
            <div className="mb-6 rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
              <h3 className="mb-3 text-sm font-semibold text-emerald-50">
                {knowledgeEditingTopicId != null ? 'Редактирование темы' : 'Новая тема'}
              </h3>
              <label htmlFor="kb-topic-title" className="mb-1 block text-xs text-emerald-100/65">
                Заголовок темы
              </label>
              <input
                id="kb-topic-title"
                type="text"
                value={knowledgeTopicForm.title}
                onChange={(e) =>
                  setKnowledgeTopicForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="Краткий заголовок"
                className="mb-3 w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <label htmlFor="kb-topic-desc" className="mb-1 block text-xs text-emerald-100/65">
                Описание темы
              </label>
              <textarea
                id="kb-topic-desc"
                value={knowledgeTopicForm.description}
                onChange={(e) =>
                  setKnowledgeTopicForm((prev) => ({ ...prev, description: e.target.value }))
                }
                rows={5}
                placeholder="Текст, заметки, детали…"
                className="mb-3 w-full resize-y rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveKnowledgeTopic}
                  disabled={knowledgeSaving || !knowledgeTopicForm.title.trim()}
                  className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {knowledgeSaving
                    ? 'Сохранение…'
                    : knowledgeEditingTopicId != null
                      ? 'Сохранить изменения'
                      : 'Добавить тему'}
                </button>
                {knowledgeEditingTopicId != null ? (
                  <button
                    type="button"
                    onClick={resetKnowledgeTopicForm}
                    className="rounded-full border border-emerald-300/35 px-5 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
                  >
                    Отмена
                  </button>
                ) : null}
              </div>
            </div>
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="search"
                value={knowledgeSearchDraft}
                onChange={(event) => setKnowledgeSearchDraft(event.target.value)}
                placeholder="Поиск по всем темам (слова через пробел)…"
                className="w-full flex-1 rounded-full border border-emerald-300/30 bg-[#040b0a]/90 px-4 py-2 text-sm text-emerald-50 outline-none transition focus:border-emerald-300"
              />
              {knowledgeSearchDraft.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    setKnowledgeSearchDraft('')
                    setKnowledgeDebouncedSearch('')
                    setKnowledgeSearchResults(null)
                  }}
                  className="rounded-full border border-emerald-300/35 px-4 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
                >
                  Сбросить поиск
                </button>
              ) : null}
            </div>
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-emerald-50">
                  {knowledgeDebouncedSearch.trim() ? 'Результаты поиска' : 'Все темы'}
                </h3>
                {knowledgeDebouncedSearch.trim() ? (
                  knowledgeSearching ? (
                    <span className="text-xs text-emerald-100/60">Ищем…</span>
                  ) : (
                    <span className="text-xs text-emerald-100/60">
                      {(knowledgeSearchResults ?? []).length} совпад.
                    </span>
                  )
                ) : knowledgeLoadingTopics ? (
                  <span className="text-xs text-emerald-100/60">Загрузка…</span>
                ) : (
                  <span className="text-xs text-emerald-100/60">{knowledgeTopics.length} тем</span>
                )}
              </div>
              {knowledgeDebouncedSearch.trim() ? (
                knowledgeSearching ? (
                  <p className="text-sm text-emerald-100/60">Ищем по темам…</p>
                ) : (knowledgeSearchResults ?? []).length === 0 ? (
                  <p className="text-sm text-emerald-100/60">Ничего не найдено.</p>
                ) : (
                  <ul className="space-y-2">
                    {(knowledgeSearchResults ?? []).map((hit) => (
                      <li
                        key={hit.id}
                        className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-emerald-50">{hit.title}</p>
                            <p className="mt-2 whitespace-pre-wrap text-sm text-emerald-100/75">
                              {hit.descriptionPreview ?? hit.description ?? '—'}
                            </p>
                            <p className="mt-2 text-[10px] text-emerald-100/45">
                              {hit.updatedAt
                                ? new Date(hit.updatedAt).toLocaleString('ru-RU')
                                : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                startEditKnowledgeTopic({
                                  id: hit.id,
                                  title: hit.title,
                                  description: hit.description ?? '',
                                })
                              }
                              className="rounded-lg border border-emerald-300/35 px-2 py-1 text-xs text-emerald-100 hover:bg-emerald-400/10"
                            >
                              Изм.
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteKnowledgeTopic(hit.id)}
                              className="rounded-lg border border-red-500/30 px-2 py-1 text-xs text-red-300 hover:bg-red-950/40"
                            >
                              Уд.
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : knowledgeLoadingTopics ? (
                <p className="text-sm text-emerald-100/60">Загрузка тем…</p>
              ) : knowledgeTopics.length === 0 ? (
                <p className="text-sm text-emerald-100/60">Пока нет тем — заполни форму выше.</p>
              ) : (
                <ul className="space-y-2">
                  {knowledgeTopics.map((topic) => (
                    <li
                      key={topic.id}
                      className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-emerald-50">{topic.title}</p>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-emerald-100/75">
                            {topic.description?.trim() ? topic.description : '—'}
                          </p>
                          <p className="mt-2 text-[10px] text-emerald-100/45">
                            {topic.updatedAt
                              ? new Date(topic.updatedAt).toLocaleString('ru-RU')
                              : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => startEditKnowledgeTopic(topic)}
                            className="rounded-lg border border-emerald-300/35 px-2 py-1 text-xs text-emerald-100 hover:bg-emerald-400/10"
                          >
                            Изм.
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteKnowledgeTopic(topic.id)}
                            className="rounded-lg border border-red-500/30 px-2 py-1 text-xs text-red-300 hover:bg-red-950/40"
                          >
                            Уд.
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : isEmotionsPage ? (
          <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
            <div className="mb-5 border-b border-emerald-200/10 pb-4">
              <h2 className="text-xl font-semibold text-white">Дневник эмоций</h2>
              <p className="mt-1 text-sm text-emerald-100/65">
                Веди короткие записи о состоянии в сделках, редактируй/удаляй и прогоняй весь список через GPT.
                Контекст анализа сохраняется на сервере, поэтому модель помнит предыдущие разборы.
              </p>
            </div>

            <div className="mb-6 rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
              <h3 className="mb-3 text-sm font-semibold text-emerald-50">
                {emotionEditingId != null ? 'Редактирование записи' : 'Новая запись'}
              </h3>
              <label htmlFor="emotion-title" className="mb-1 block text-xs text-emerald-100/65">
                Заголовок
              </label>
              <input
                id="emotion-title"
                type="text"
                value={emotionForm.title}
                onChange={(event) => setEmotionForm((prev) => ({ ...prev, title: event.target.value }))}
                placeholder="Например: Перед входом в сделку"
                className="mb-3 w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <label htmlFor="emotion-mood" className="mb-1 block text-xs text-emerald-100/65">
                Эмоция / состояние
              </label>
              <input
                id="emotion-mood"
                type="text"
                value={emotionForm.mood}
                onChange={(event) => setEmotionForm((prev) => ({ ...prev, mood: event.target.value }))}
                placeholder="Спокоен, тревога, FOMO, эйфория..."
                className="mb-3 w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <label htmlFor="emotion-note" className="mb-1 block text-xs text-emerald-100/65">
                Описание
              </label>
              <textarea
                id="emotion-note"
                value={emotionForm.note}
                onChange={(event) => setEmotionForm((prev) => ({ ...prev, note: event.target.value }))}
                rows={5}
                placeholder="Что произошло, почему это важно, как повлияло на решение..."
                className="mb-3 w-full resize-y rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveEmotionEntry}
                  disabled={emotionSaving || !emotionForm.title.trim()}
                  className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {emotionSaving
                    ? 'Сохранение…'
                    : emotionEditingId != null
                      ? 'Сохранить изменения'
                      : 'Добавить запись'}
                </button>
                {emotionEditingId != null ? (
                  <button
                    type="button"
                    onClick={resetEmotionForm}
                    className="rounded-full border border-emerald-300/35 px-5 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
                  >
                    Отмена
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mb-6 rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-base font-semibold text-emerald-50">Разбор дневника через GPT</h3>
                <span className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-[11px] text-emerald-100/80">
                  Записей: {emotionEntries.length}
                </span>
              </div>
              <p className="mb-3 text-xs text-emerald-100/60">
                Контекст GPT:{' '}
                {emotionContextMeta.hasContext
                  ? `есть, объём ~${emotionContextMeta.contextLength} символов`
                  : 'пока пустой'}
                {emotionContextMeta.updatedAt
                  ? `, обновлён ${new Date(emotionContextMeta.updatedAt).toLocaleString('ru-RU')}`
                  : ''}
                .
              </p>
              <textarea
                value={emotionAnalysisPrompt}
                onChange={(event) => setEmotionAnalysisPrompt(event.target.value)}
                rows={3}
                placeholder="Опционально: что подчеркнуть в анализе (например, риск-эпизоды за последнюю неделю)"
                className="mb-3 w-full resize-y rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleAnalyzeEmotionDiary}
                  disabled={emotionAnalyzing || emotionEntries.length === 0}
                  className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {emotionAnalyzing ? 'Анализируем…' : 'Анализировать весь список'}
                </button>
                <button
                  type="button"
                  onClick={handleResetEmotionContext}
                  disabled={emotionContextResetting}
                  className="rounded-full border border-emerald-300/35 px-5 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10 disabled:opacity-50"
                >
                  {emotionContextResetting ? 'Очищаем…' : 'Сбросить контекст GPT'}
                </button>
              </div>
              {emotionAnalysisResult ? (
                <div className="rounded-xl border border-emerald-300/15 bg-[#020807] p-3 text-sm text-emerald-100/90">
                  <p className="mb-2 text-xs uppercase tracking-wide text-emerald-200/70">
                    Последний разбор (записей: {emotionAnalyzedCount})
                  </p>
                  <p className="whitespace-pre-wrap">{emotionAnalysisResult}</p>
                </div>
              ) : (
                <p className="text-sm text-emerald-100/60">
                  Запусти анализ — здесь появится ответ GPT по всем текущим записям.
                </p>
              )}
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-emerald-50">Все записи</h3>
                <span className="text-xs text-emerald-100/60">{emotionEntries.length} шт.</span>
              </div>
              {emotionLoading ? (
                <p className="text-sm text-emerald-100/60">Загрузка записей…</p>
              ) : emotionEntries.length === 0 ? (
                <p className="text-sm text-emerald-100/60">Пока нет записей — добавь первую выше.</p>
              ) : (
                <ul className="space-y-2">
                  {emotionEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-emerald-50">{entry.title}</p>
                          <p className="mt-1 text-xs text-emerald-100/60">
                            Эмоция: {entry.mood?.trim() ? entry.mood : '—'}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-emerald-100/75">
                            {entry.note?.trim() ? entry.note : '—'}
                          </p>
                          <p className="mt-2 text-[10px] text-emerald-100/45">
                            Обновлено:{' '}
                            {entry.updatedAt ? new Date(entry.updatedAt).toLocaleString('ru-RU') : '—'}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => startEditEmotionEntry(entry)}
                            className="rounded-lg border border-emerald-300/35 px-2 py-1 text-xs text-emerald-100 hover:bg-emerald-400/10"
                          >
                            Изм.
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEmotionEntry(entry.id)}
                            className="rounded-lg border border-red-500/30 px-2 py-1 text-xs text-red-300 hover:bg-red-950/40"
                          >
                            Уд.
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : isGoalsPage ? (
          <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
            <div className="mb-5 border-b border-emerald-200/10 pb-4">
              <h2 className="text-xl font-semibold text-white">Финансовые цели</h2>
              <p className="mt-1 text-sm text-emerald-100/65">
                Добавляй цели, отслеживай прогресс и переходи в детали цели для точной корректировки текущей суммы.
              </p>
            </div>
            <div className="mb-6 rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
              <h3 className="mb-3 text-sm font-semibold text-emerald-50">
                {financialGoalEditingId != null ? 'Редактирование цели' : 'Новая цель'}
              </h3>
              <label htmlFor="goal-title" className="mb-1 block text-xs text-emerald-100/65">
                Название цели
              </label>
              <input
                id="goal-title"
                type="text"
                value={financialGoalForm.title}
                onChange={(event) =>
                  setFinancialGoalForm((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder="Например: Подушка безопасности"
                className="mb-3 w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <div className="mb-3 grid gap-3 md:grid-cols-2">
                <div>
                  <label htmlFor="goal-target" className="mb-1 block text-xs text-emerald-100/65">
                    Целевая сумма
                  </label>
                  <input
                    id="goal-target"
                    type="number"
                    min="0"
                    step="0.01"
                    value={financialGoalForm.targetAmount}
                    onChange={(event) =>
                      setFinancialGoalForm((prev) => ({ ...prev, targetAmount: event.target.value }))
                    }
                    placeholder="100000"
                    className="w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                  />
                </div>
                <div>
                  <label htmlFor="goal-current" className="mb-1 block text-xs text-emerald-100/65">
                    Текущая сумма
                  </label>
                  <input
                    id="goal-current"
                    type="number"
                    min="0"
                    step="0.01"
                    value={financialGoalForm.currentAmount}
                    onChange={(event) =>
                      setFinancialGoalForm((prev) => ({ ...prev, currentAmount: event.target.value }))
                    }
                    placeholder="25000"
                    className="w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                  />
                </div>
              </div>
              <label htmlFor="goal-note" className="mb-1 block text-xs text-emerald-100/65">
                Комментарий
              </label>
              <textarea
                id="goal-note"
                rows={4}
                value={financialGoalForm.note}
                onChange={(event) => setFinancialGoalForm((prev) => ({ ...prev, note: event.target.value }))}
                placeholder="Для чего цель и какие условия..."
                className="mb-3 w-full resize-y rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveFinancialGoal}
                  disabled={financialGoalsSaving || !financialGoalForm.title.trim()}
                  className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {financialGoalsSaving
                    ? 'Сохранение…'
                    : financialGoalEditingId != null
                      ? 'Сохранить изменения'
                      : 'Добавить цель'}
                </button>
                {financialGoalEditingId != null ? (
                  <button
                    type="button"
                    onClick={resetFinancialGoalForm}
                    className="rounded-full border border-emerald-300/35 px-5 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
                  >
                    Отмена
                  </button>
                ) : null}
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-emerald-50">Все цели</h3>
                <span className="text-xs text-emerald-100/60">{financialGoals.length} шт.</span>
              </div>
              {financialGoalsLoading ? (
                <p className="text-sm text-emerald-100/60">Загрузка целей…</p>
              ) : financialGoals.length === 0 ? (
                <p className="text-sm text-emerald-100/60">Пока нет целей — добавь первую выше.</p>
              ) : (
                <ul className="space-y-3">
                  {financialGoals.map((goal) => (
                    <li
                      key={goal.id}
                      className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4"
                    >
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-emerald-50">{goal.title}</p>
                          <p className="mt-1 text-xs text-emerald-100/60">
                            {formatMoney(goal.currentAmount)} / {formatMoney(goal.targetAmount)}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => startEditFinancialGoal(goal)}
                            className="rounded-lg border border-emerald-300/35 px-2 py-1 text-xs text-emerald-100 hover:bg-emerald-400/10"
                          >
                            Изм.
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFinancialGoal(goal.id)}
                            className="rounded-lg border border-red-500/30 px-2 py-1 text-xs text-red-300 hover:bg-red-950/40"
                          >
                            Уд.
                          </button>
                        </div>
                      </div>
                      <a
                        href={`/goals/${goal.id}`}
                        className="block rounded-xl border border-emerald-300/20 bg-[#081311] p-3 transition hover:border-emerald-300/45"
                      >
                        <div className="mb-2 flex items-center justify-between text-xs text-emerald-100/70">
                          <span>Прогресс</span>
                          <span>{Math.round(goal.progressPercent ?? 0)}%</span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-emerald-950/70">
                          <div
                            className="h-full rounded-full bg-emerald-400 transition-all"
                            style={{ width: `${Math.max(0, Math.min(100, goal.progressPercent ?? 0))}%` }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-emerald-300/80">Открыть детали цели →</p>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : isGoalDetailsPage ? (
          <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
            <div className="mb-5 flex items-center justify-between gap-2 border-b border-emerald-200/10 pb-4">
              <div>
                <h2 className="text-xl font-semibold text-white">Детали финансовой цели</h2>
                <p className="mt-1 text-sm text-emerald-100/65">
                  Редактируй параметры цели и увеличивай/уменьшай текущую сумму.
                </p>
              </div>
              <a
                href="/goals"
                className="rounded-full border border-emerald-300/35 px-4 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
              >
                К списку целей
              </a>
            </div>
            {goalDetailsLoading ? (
              <p className="text-sm text-emerald-100/60">Загрузка цели…</p>
            ) : !goalDetails ? (
              <p className="text-sm text-emerald-100/60">
                Цель не найдена или недоступна. Вернись к общему списку.
              </p>
            ) : (
              <div className="space-y-5">
                <div className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <h3 className="mb-3 text-sm font-semibold text-emerald-50">Основные данные</h3>
                  <label className="mb-1 block text-xs text-emerald-100/65">Название</label>
                  <input
                    type="text"
                    value={goalDetails.title ?? ''}
                    onChange={(event) =>
                      setGoalDetails((prev) => (prev ? { ...prev, title: event.target.value } : prev))
                    }
                    className="mb-3 w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                  />
                  <div className="mb-3 grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-emerald-100/65">Целевая сумма</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={goalDetails.targetAmount ?? 0}
                        onChange={(event) =>
                          setGoalDetails((prev) =>
                            prev ? { ...prev, targetAmount: Number(event.target.value) } : prev,
                          )
                        }
                        className="w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-emerald-100/65">Текущая сумма</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={goalDetails.currentAmount ?? 0}
                        onChange={(event) =>
                          setGoalDetails((prev) =>
                            prev ? { ...prev, currentAmount: Number(event.target.value) } : prev,
                          )
                        }
                        className="w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                      />
                    </div>
                  </div>
                  <label className="mb-1 block text-xs text-emerald-100/65">Комментарий</label>
                  <textarea
                    rows={4}
                    value={goalDetails.note ?? ''}
                    onChange={(event) =>
                      setGoalDetails((prev) => (prev ? { ...prev, note: event.target.value } : prev))
                    }
                    className="mb-3 w-full resize-y rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveGoalDetails}
                      disabled={goalDetailsSaving}
                      className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:opacity-50"
                    >
                      {goalDetailsSaving ? 'Сохраняем…' : 'Сохранить'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteGoalDetails}
                      className="rounded-full border border-red-500/30 px-5 py-2 text-sm text-red-300 transition hover:bg-red-950/40"
                    >
                      Удалить цель
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs text-emerald-100/70">
                    <span>Текущий прогресс</span>
                    <span>{Math.round(goalDetails.progressPercent ?? 0)}%</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-emerald-950/70">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all"
                      style={{
                        width: `${Math.max(0, Math.min(100, goalDetails.progressPercent ?? 0))}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-sm text-emerald-100/75">
                    {formatMoney(goalDetails.currentAmount)} / {formatMoney(goalDetails.targetAmount)}
                  </p>
                </div>

                <div className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-4">
                  <h3 className="mb-3 text-sm font-semibold text-emerald-50">Изменение суммы</h3>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[200px] flex-1">
                      <label className="mb-1 block text-xs text-emerald-100/65">Сумма изменения</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={goalAdjustInput}
                        onChange={(event) => setGoalAdjustInput(event.target.value)}
                        placeholder="1000"
                        className="w-full rounded-xl border border-emerald-300/30 bg-[#081311] px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-400/50"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdjustGoalAmount('plus')}
                      disabled={goalAdjusting}
                      className="rounded-full bg-emerald-400 px-4 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:opacity-50"
                    >
                      {goalAdjusting ? '...' : '+ Добавить'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdjustGoalAmount('minus')}
                      disabled={goalAdjusting}
                      className="rounded-full border border-emerald-300/35 px-4 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10 disabled:opacity-50"
                    >
                      {goalAdjusting ? '...' : '- Убавить'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        ) : (
        <section className="rounded-3xl border border-emerald-300/20 bg-[#081311]/80 p-5 shadow-[0_0_45px_rgba(20,184,166,0.12)] backdrop-blur-xl">
          <div className="mb-3 flex gap-2">
            {listTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setActiveTab(tab.value)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.value
                    ? 'bg-emerald-400 text-[#04231b]'
                    : 'border border-emerald-300/35 bg-transparent text-emerald-100/80 hover:bg-emerald-400/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Список</h2>
            <span className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-100/80">
              Всего: {items.length}
            </span>
          </div>
          <div className="mb-4 rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 p-3">
            <input
              type="text"
              placeholder="Поиск по паре или бирже"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              className="w-full rounded-full border border-emerald-300/30 bg-[#07100f] px-3 py-2 text-xs text-emerald-50 outline-none transition focus:border-emerald-300"
            />
          </div>
          {isLoading ? (
            <p className="text-sm text-emerald-100/60">Загрузка...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-emerald-100/60">Пока список пуст. Нажмите "Добавить" в шапке.</p>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-2xl border border-emerald-300/20 bg-[#040b0a]/90 px-3 py-2 transition hover:border-emerald-300/35"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-emerald-50">{item.pair}</p>
                        <span className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2 py-0.5 text-xs text-emerald-100/80">
                          {item.exchange}
                        </span>
                        {(isEditModalOpen && editingItemId === item.id
                          ? editValues.isActual
                          : Boolean(item.is_actual)) ? (
                          <span
                            className="text-base font-semibold text-emerald-400"
                            title="Актуально"
                            aria-label="Актуально"
                          >
                            ✓
                          </span>
                        ) : null}
                      </div>
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 block truncate text-xs text-emerald-300 hover:text-emerald-200"
                      >
                        {item.link}
                      </a>
                      <p className="mt-1 text-xs text-emerald-100/60">
                        Учёт: {new Date(item.created_at).toLocaleString('ru-RU')}
                      </p>
                      {item.refreshed_at ? (
                        <p className="mt-0.5 text-xs text-emerald-100/50">
                          Актуализировано: {new Date(item.refreshed_at).toLocaleString('ru-RU')}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label="Редактировать элемент"
                      onClick={() => openEditModal(item)}
                      className="rounded-full border border-emerald-300/35 p-2 text-emerald-100/80 transition hover:bg-emerald-400/10"
                    >
                      <span className={`inline-block ${spinningGearId === item.id ? 'animate-spin' : ''}`}>
                        ⚙
                      </span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        )}
        {apiError ? (
          <p className="mt-4 rounded-md border border-red-700 bg-red-950/40 px-3 py-2 text-sm text-red-300">
            {apiError}
          </p>
        ) : null}
      </div>
      {isListPage && isCreateModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md rounded-xl border border-[#3a3d46] bg-[#262931] p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Добавить элемент</h2>
              <button
                type="button"
                onClick={() => {
                  setIsCreateModalOpen(false)
                  reset(defaultValues)
                  setValue('listType', activeTab)
                }}
                className="rounded-md border border-[#4b4f5c] px-2 py-1 text-xs text-[#9ca3af] hover:bg-[#2a2d36]"
              >
                Закрыть
              </button>
            </div>
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
              <div>
                <label htmlFor="pair" className="mb-1 block text-sm text-[#9ca3af]">
                  Пара
                </label>
                <input
                  id="pair"
                  type="text"
                  placeholder="Например, BTC/USDT"
                  {...register('pair')}
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
                {errors.pair && <p className="mt-1 text-xs text-red-400">{errors.pair.message}</p>}
              </div>

              <div>
                <label htmlFor="link" className="mb-1 block text-sm text-[#9ca3af]">
                  Ссылка
                </label>
                <input
                  id="link"
                  type="url"
                  placeholder="https://example.com"
                  {...register('link')}
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
                {errors.link && <p className="mt-1 text-xs text-red-400">{errors.link.message}</p>}
              </div>

              <div>
                <label htmlFor="exchange" className="mb-1 block text-sm text-[#9ca3af]">
                  Биржа
                </label>
                <input
                  id="exchange"
                  type="text"
                  placeholder="Binance"
                  {...register('exchange')}
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
                {errors.exchange && (
                  <p className="mt-1 text-xs text-red-400">{errors.exchange.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="listType" className="mb-1 block text-sm text-[#9ca3af]">
                  Список
                </label>
                <select
                  id="listType"
                  {...register('listType')}
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                >
                  {listTabs.map((tab) => (
                    <option key={tab.value} value={tab.value}>
                      {tab.label}
                    </option>
                  ))}
                </select>
                {errors.listType && (
                  <p className="mt-1 text-xs text-red-400">{errors.listType.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-md bg-[#4b5563] px-4 py-2 font-medium transition hover:bg-[#6b7280] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? 'Сохраняем...' : 'Добавить в список'}
              </button>
            </form>
          </div>
        </div>
      ) : null}
      {isListPage && isEditModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md rounded-xl border border-[#3a3d46] bg-[#262931] p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Редактировать элемент</h2>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="rounded-md border border-[#4b4f5c] px-2 py-1 text-xs text-[#9ca3af] hover:bg-[#2a2d36]"
              >
                Закрыть
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-sm text-[#9ca3af]">Пара</label>
                <input
                  type="text"
                  value={editValues.pair}
                  onChange={(event) =>
                    setEditValues((prev) => ({
                      ...prev,
                      pair: event.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-[#9ca3af]">Ссылка</label>
                <input
                  type="url"
                  value={editValues.link}
                  onChange={(event) =>
                    setEditValues((prev) => ({
                      ...prev,
                      link: event.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-[#9ca3af]">Биржа</label>
                <input
                  type="text"
                  value={editValues.exchange}
                  onChange={(event) =>
                    setEditValues((prev) => ({
                      ...prev,
                      exchange: event.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-[#9ca3af]">Дата учёта (аналитика)</label>
                <input
                  type="datetime-local"
                  value={editValues.createdAt}
                  onChange={(event) =>
                    setEditValues((prev) => ({
                      ...prev,
                      createdAt: event.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2 outline-none transition focus:border-[#6b7280]"
                />
                <p className="mt-1 text-xs text-[#6b7280]">
                  Исходная дата для графиков и подсчётов по датам; при сохранении формы можно скорректировать
                  вручную.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={handleActualizeItem}
                  disabled={isActualizingItem}
                  className="w-full rounded-md border border-[#4b4f5c] bg-[#1e2027] px-4 py-2 text-sm font-medium text-[#e5e7eb] transition hover:bg-[#2a2d36] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isActualizingItem ? 'Актуализация…' : 'Актуализировать'}
                </button>
                <p className="mt-2 text-xs text-[#6b7280]">
                  Записывает текущее время как дату обновления (для справки в списке). Дата учёта выше не
                  меняется.
                </p>
                {editValues.refreshed_at ? (
                  <p className="mt-1 text-xs text-[#9ca3af]">
                    Сейчас в списке: актуализировано{' '}
                    {new Date(editValues.refreshed_at).toLocaleString('ru-RU')}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border border-[#4b4f5c] bg-[#1e2027] px-3 py-2">
                <span className="text-sm text-[#9ca3af]">Актуально</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editValues.isActual}
                  onClick={() =>
                    setEditValues((prev) => ({
                      ...prev,
                      isActual: !prev.isActual,
                    }))
                  }
                  className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                    editValues.isActual ? 'bg-emerald-500' : 'bg-[#374151]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${
                      editValues.isActual ? 'left-[calc(100%-1.625rem)]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              <p className="text-xs text-[#6b7280]">
                При включённом «Актуально» справа от биржи в списке отображается галочка (после сохранения
                остаётся в базе).
              </p>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={isEditSubmitting}
                className="w-full rounded-md bg-[#4b5563] px-4 py-2 font-medium transition hover:bg-[#6b7280] disabled:opacity-60"
              >
                {isEditSubmitting ? 'Сохраняем...' : 'Сохранить изменения'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {isRulesPage && saveRulesConfirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-300/25 bg-[#081311] p-5 text-emerald-50 shadow-[0_0_40px_rgba(16,185,129,0.2)]">
            <h2 className="text-lg font-semibold text-white">Сохранить правила?</h2>
            <p className="mt-2 text-sm text-emerald-100/70">
              Текст в базе будет заменён текущим содержимым редактора. Продолжить?
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveRulesConfirmOpen(false)}
                className="rounded-full border border-emerald-300/35 px-4 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/10"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={performSaveRules}
                disabled={isTextPageSaving}
                className="rounded-full bg-emerald-400 px-5 py-2 text-sm font-semibold text-[#04231b] transition hover:bg-emerald-300 disabled:opacity-60"
              >
                {isTextPageSaving ? 'Сохранение...' : 'Подтвердить'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  )
}

export default App
