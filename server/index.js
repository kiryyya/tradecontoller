import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import path from 'path'
import { fileURLToPath } from 'url'
import { z } from 'zod'
import { pool } from './db.js'

dotenv.config()

const app = express()
const port = Number(process.env.PORT ?? 3001)

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distPath = path.resolve(__dirname, '../dist')
const allowedListTypes = ['crypto', 'fonda']
const allowedAnalyticsPeriods = ['day', 'week', 'month', 'year']
const MAX_EMOTION_CONTEXT_LENGTH = 12000
const analyticsPeriodConfig = {
  day: {
    trunc: 'day',
    step: "INTERVAL '1 day'",
    format: 'YYYY-MM-DD',
  },
  week: {
    trunc: 'week',
    step: "INTERVAL '1 week'",
    format: 'IYYY-"W"IW',
  },
  month: {
    trunc: 'month',
    step: "INTERVAL '1 month'",
    format: 'YYYY-MM',
  },
  year: {
    trunc: 'year',
    step: "INTERVAL '1 year'",
    format: 'YYYY',
  },
}

const createItemSchema = z.object({
  pair: z.string().trim().min(2, 'Пара должна быть минимум 2 символа').max(40),
  link: z.url('Некорректная ссылка').max(300),
  exchange: z.string().trim().min(2, 'Укажите биржу').max(80),
  listType: z.enum(allowedListTypes),
  isActual: z.boolean().optional(),
})

const updateItemSchema = z
  .object({
    pair: z.string().trim().min(2, 'Пара должна быть минимум 2 символа').max(40).optional(),
    link: z.url('Некорректная ссылка').max(300).optional(),
    exchange: z.string().trim().min(2, 'Укажите биржу').max(80).optional(),
    createdAt: z.iso.datetime('Некорректная дата').optional(),
    isActual: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.pair !== undefined ||
      value.link !== undefined ||
      value.exchange !== undefined ||
      value.createdAt !== undefined ||
      value.isActual !== undefined,
    {
      message: 'Нужно передать хотя бы одно поле для обновления',
    },
  )

app.use(cors())
app.use(express.json())

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/items', async (req, res) => {
  const searchQuery = typeof req.query.search === 'string' ? req.query.search.trim() : ''
  const listTypeQueryRaw = typeof req.query.listType === 'string' ? req.query.listType.trim() : ''
  const listTypeQuery = allowedListTypes.includes(listTypeQueryRaw)
    ? listTypeQueryRaw
    : allowedListTypes[0]

  const conditions = []
  const values = []

  values.push(listTypeQuery)
  conditions.push(`list_type = $${values.length}`)

  if (searchQuery) {
    values.push(`%${searchQuery}%`)
    values.push(`%${searchQuery}%`)
    conditions.push(`(pair ILIKE $${values.length - 1} OR exchange ILIKE $${values.length})`)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const query = `
    SELECT id, pair, link, exchange, list_type, is_actual, created_at, refreshed_at
    FROM items
    ${whereClause}
    ORDER BY created_at DESC, id DESC
  `

  try {
    const result = await pool.query(query, values)
    res.json(result.rows)
  } catch (error) {
    console.error('GET /api/items failed:', error)
    res.status(500).json({ message: 'Не удалось получить список элементов' })
  }
})

app.get('/api/analytics', async (req, res) => {
  const periodRaw = typeof req.query.period === 'string' ? req.query.period.trim() : ''
  const period = allowedAnalyticsPeriods.includes(periodRaw) ? periodRaw : 'day'
  const config = analyticsPeriodConfig[period]

  try {
    const totalResult = await pool.query('SELECT COUNT(*)::int AS total FROM items')
    const byDateResult = await pool.query(
      `
      WITH bounds AS (
        SELECT
          DATE_TRUNC('${config.trunc}', COALESCE(MIN(created_at), NOW())) AS min_bucket,
          DATE_TRUNC('${config.trunc}', COALESCE(MAX(created_at), NOW())) AS max_bucket
        FROM items
      ),
      series AS (
        SELECT GENERATE_SERIES(min_bucket, max_bucket, ${config.step}) AS bucket
        FROM bounds
      ),
      aggregated AS (
        SELECT DATE_TRUNC('${config.trunc}', created_at) AS bucket, COUNT(*)::int AS count
        FROM items
        GROUP BY 1
      )
      SELECT TO_CHAR(series.bucket, '${config.format}') AS date, COALESCE(aggregated.count, 0)::int AS count
      FROM series
      LEFT JOIN aggregated ON aggregated.bucket = series.bucket
      ORDER BY series.bucket
      `,
    )

    res.json({
      period,
      totalCoins: totalResult.rows[0]?.total ?? 0,
      byDate: byDateResult.rows,
    })
  } catch (error) {
    console.error('GET /api/analytics failed:', error)
    res.status(500).json({ message: 'Не удалось получить данные аналитики' })
  }
})

const allowedPageKeys = ['prompt', 'strategy']

const pageContentSchema = z.object({
  content: z.string().max(50000),
})

app.get('/api/pages/:key', async (req, res) => {
  const key = req.params.key
  if (!allowedPageKeys.includes(key)) {
    return res.status(404).json({ message: 'Страница не найдена' })
  }

  try {
    const result = await pool.query(
      'SELECT page_key, body, updated_at FROM page_contents WHERE page_key = $1',
      [key],
    )
    if (result.rowCount === 0) {
      return res.json({ key, content: '', updatedAt: null })
    }
    const row = result.rows[0]
    return res.json({
      key: row.page_key,
      content: row.body,
      updatedAt: row.updated_at,
    })
  } catch (error) {
    console.error('GET /api/pages/:key failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить текст страницы' })
  }
})

app.put('/api/pages/:key', async (req, res) => {
  const key = req.params.key
  if (!allowedPageKeys.includes(key)) {
    return res.status(404).json({ message: 'Страница не найдена' })
  }

  const parsed = pageContentSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  try {
    const result = await pool.query(
      `
      INSERT INTO page_contents (page_key, body, updated_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (page_key) DO UPDATE
      SET body = EXCLUDED.body, updated_at = NOW()
      RETURNING page_key, body, updated_at
      `,
      [key, parsed.data.content],
    )
    const row = result.rows[0]
    return res.json({
      key: row.page_key,
      content: row.body,
      updatedAt: row.updated_at,
    })
  } catch (error) {
    console.error('PUT /api/pages/:key failed:', error)
    return res.status(500).json({ message: 'Не удалось сохранить текст страницы' })
  }
})

const chatRulesSchema = z.object({
  message: z.string().trim().min(1, 'Введите вопрос').max(8000),
})

const createEmotionDiaryEntrySchema = z.object({
  title: z.string().trim().min(1, 'Добавьте короткий заголовок').max(180),
  mood: z.string().trim().max(80).optional().default(''),
  note: z.string().max(10000).optional().default(''),
})

const updateEmotionDiaryEntrySchema = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    mood: z.string().trim().max(80).optional(),
    note: z.string().max(10000).optional(),
  })
  .refine((value) => value.title !== undefined || value.mood !== undefined || value.note !== undefined, {
    message: 'Передайте хотя бы одно поле для обновления',
  })

const emotionAnalyzeSchema = z.object({
  userPrompt: z.string().trim().max(4000).optional().default(''),
})

const createFinancialGoalSchema = z.object({
  title: z.string().trim().min(1, 'Укажите название цели').max(220),
  targetAmount: z.number().positive('Целевая сумма должна быть больше 0'),
  currentAmount: z.number().min(0, 'Текущая сумма не может быть отрицательной').optional().default(0),
  note: z.string().max(5000).optional().default(''),
})

const updateFinancialGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(220).optional(),
    targetAmount: z.number().positive().optional(),
    currentAmount: z.number().min(0).optional(),
    note: z.string().max(5000).optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.targetAmount !== undefined ||
      value.currentAmount !== undefined ||
      value.note !== undefined,
    { message: 'Передайте хотя бы одно поле для обновления' },
  )

const adjustFinancialGoalSchema = z.object({
  delta: z.number().finite('Некорректное значение').refine((n) => n !== 0, 'Изменение не должно быть нулевым'),
})

function mapEmotionDiaryRow(row) {
  return {
    id: row.id,
    title: row.title,
    mood: row.mood,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapFinancialGoalRow(row) {
  const targetAmount = Number(row.target_amount ?? 0)
  const currentAmount = Number(row.current_amount ?? 0)
  return {
    id: row.id,
    title: row.title,
    targetAmount,
    currentAmount,
    note: row.note ?? '',
    progressPercent: targetAmount > 0 ? Math.max(0, Math.min(100, (currentAmount / targetAmount) * 100)) : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

app.post('/api/chat/rules', async (req, res) => {
  const parsed = chatRulesSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return res.status(503).json({
      message: 'Чат недоступен: задайте переменную окружения OPENAI_API_KEY на сервере.',
    })
  }

  try {
    const rulesResult = await pool.query('SELECT body FROM page_contents WHERE page_key = $1', ['prompt'])
    const rulesText = rulesResult.rows[0]?.body ?? ''

    const systemContent = `Ты помогаешь пользователю понять и применить его торговые правила. Ниже текст правил. Отвечай по-русски, опираясь на эти правила. Если правил недостаточно или они пустые — скажи об этом прямо и предложи, что уточнить.

---
${rulesText || '(правила пока не заполнены)'}
---`

    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini'

    const openAiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: parsed.data.message },
        ],
      }),
    })

    const openAiPayload = await openAiResponse.json().catch(() => ({}))

    if (!openAiResponse.ok) {
      const errMsg =
        openAiPayload?.error?.message ??
        (typeof openAiPayload?.message === 'string' ? openAiPayload.message : null) ??
        'Ошибка ответа OpenAI'
      console.error('OpenAI chat error:', openAiResponse.status, errMsg)
      return res.status(502).json({ message: errMsg })
    }

    const reply =
      openAiPayload?.choices?.[0]?.message?.content?.trim() ?? 'Пустой ответ от модели.'

    return res.json({ reply })
  } catch (error) {
    console.error('POST /api/chat/rules failed:', error)
    return res.status(500).json({ message: 'Не удалось получить ответ чата' })
  }
})

app.get('/api/emotions', async (_req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT id, title, mood, note, created_at, updated_at
      FROM emotion_diary_entries
      ORDER BY updated_at DESC, id DESC
      `,
    )
    return res.json(result.rows.map(mapEmotionDiaryRow))
  } catch (error) {
    console.error('GET /api/emotions failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить записи дневника' })
  }
})

app.post('/api/emotions', async (req, res) => {
  const parsed = createEmotionDiaryEntrySchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  try {
    const result = await pool.query(
      `
      INSERT INTO emotion_diary_entries (title, mood, note, updated_at)
      VALUES ($1, $2, $3, NOW())
      RETURNING id, title, mood, note, created_at, updated_at
      `,
      [parsed.data.title, parsed.data.mood ?? '', parsed.data.note ?? ''],
    )
    return res.status(201).json(mapEmotionDiaryRow(result.rows[0]))
  } catch (error) {
    console.error('POST /api/emotions failed:', error)
    return res.status(500).json({ message: 'Не удалось добавить запись дневника' })
  }
})

app.patch('/api/emotions/:id', async (req, res) => {
  const entryId = Number(req.params.id)
  if (!Number.isInteger(entryId) || entryId <= 0) {
    return res.status(400).json({ message: 'Некорректный id записи' })
  }

  const parsed = updateEmotionDiaryEntrySchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const updateFields = []
  const updateValues = []
  if (parsed.data.title !== undefined) {
    updateValues.push(parsed.data.title)
    updateFields.push(`title = $${updateValues.length}`)
  }
  if (parsed.data.mood !== undefined) {
    updateValues.push(parsed.data.mood)
    updateFields.push(`mood = $${updateValues.length}`)
  }
  if (parsed.data.note !== undefined) {
    updateValues.push(parsed.data.note)
    updateFields.push(`note = $${updateValues.length}`)
  }
  updateFields.push('updated_at = NOW()')
  updateValues.push(entryId)

  try {
    const result = await pool.query(
      `UPDATE emotion_diary_entries
       SET ${updateFields.join(', ')}
       WHERE id = $${updateValues.length}
       RETURNING id, title, mood, note, created_at, updated_at`,
      updateValues,
    )
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Запись не найдена' })
    }
    return res.json(mapEmotionDiaryRow(result.rows[0]))
  } catch (error) {
    console.error('PATCH /api/emotions/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось обновить запись дневника' })
  }
})

app.delete('/api/emotions/:id', async (req, res) => {
  const entryId = Number(req.params.id)
  if (!Number.isInteger(entryId) || entryId <= 0) {
    return res.status(400).json({ message: 'Некорректный id записи' })
  }
  try {
    const result = await pool.query('DELETE FROM emotion_diary_entries WHERE id = $1 RETURNING id', [entryId])
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Запись не найдена' })
    }
    return res.status(204).end()
  } catch (error) {
    console.error('DELETE /api/emotions/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось удалить запись дневника' })
  }
})

app.get('/api/emotions/context', async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT context_text, last_analysis, updated_at FROM emotion_ai_context WHERE id = 1',
    )
    const row = result.rows[0]
    if (!row) {
      return res.json({ contextText: '', lastAnalysis: '', updatedAt: null })
    }
    return res.json({
      contextText: row.context_text ?? '',
      lastAnalysis: row.last_analysis ?? '',
      updatedAt: row.updated_at ?? null,
    })
  } catch (error) {
    console.error('GET /api/emotions/context failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить контекст GPT' })
  }
})

app.delete('/api/emotions/context', async (_req, res) => {
  try {
    await pool.query(
      `INSERT INTO emotion_ai_context (id, context_text, last_analysis, updated_at)
       VALUES (1, '', '', NOW())
       ON CONFLICT (id) DO UPDATE
       SET context_text = '', last_analysis = '', updated_at = NOW()`,
    )
    return res.status(204).end()
  } catch (error) {
    console.error('DELETE /api/emotions/context failed:', error)
    return res.status(500).json({ message: 'Не удалось очистить контекст GPT' })
  }
})

app.post('/api/emotions/analyze', async (req, res) => {
  const parsed = emotionAnalyzeSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return res.status(503).json({
      message: 'Анализ недоступен: задайте переменную окружения OPENAI_API_KEY на сервере.',
    })
  }

  try {
    const entriesResult = await pool.query(
      `
      SELECT id, title, mood, note, created_at, updated_at
      FROM emotion_diary_entries
      ORDER BY created_at ASC, id ASC
      `,
    )
    const entries = entriesResult.rows
    if (entries.length === 0) {
      return res.status(400).json({ message: 'Список пуст. Добавьте хотя бы одну запись для анализа.' })
    }

    const contextResult = await pool.query(
      'SELECT context_text, updated_at FROM emotion_ai_context WHERE id = 1',
    )
    const previousContext = contextResult.rows[0]?.context_text ?? ''

    const entriesText = entries
      .map((entry, index) => {
        const createdAtLabel = new Date(entry.created_at).toLocaleString('ru-RU')
        return [
          `#${index + 1}`,
          `Время: ${createdAtLabel}`,
          `Заголовок: ${entry.title}`,
          `Эмоция: ${entry.mood || 'не указана'}`,
          `Описание: ${entry.note || 'без описания'}`,
        ].join('\n')
      })
      .join('\n\n')

    const additionalPrompt = parsed.data.userPrompt?.trim()
      ? `\n\nДополнительная просьба пользователя: ${parsed.data.userPrompt.trim()}`
      : ''

    const systemContent = `Ты аналитик эмоционального дневника трейдера. Отвечай по-русски и структурируй вывод:
1) Ключевые паттерны эмоций.
2) Триггеры и риск-ситуации.
3) Что сделать в ближайших сделках (короткий план из 3-6 пунктов).
4) Мягкое предупреждение о психологических ловушках.

Используй только факты из записей. Не выдумывай события.`

    const userContent = `Предыдущий контекст анализа:
${previousContext || '(контекст пока пуст)'}

Новые записи дневника:
${entriesText}${additionalPrompt}`

    const model = process.env.OPENAI_MODEL_EMOTIONS || process.env.OPENAI_MODEL || 'gpt-4o-mini'

    const openAiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: userContent },
        ],
      }),
    })

    const openAiPayload = await openAiResponse.json().catch(() => ({}))
    if (!openAiResponse.ok) {
      const errMsg =
        openAiPayload?.error?.message ??
        (typeof openAiPayload?.message === 'string' ? openAiPayload.message : null) ??
        'Ошибка ответа OpenAI'
      console.error('OpenAI emotions analyze error:', openAiResponse.status, errMsg)
      return res.status(502).json({ message: errMsg })
    }

    const reply = openAiPayload?.choices?.[0]?.message?.content?.trim() ?? 'Пустой ответ от модели.'
    const nowIso = new Date().toISOString()
    const nextContextRaw = [previousContext, `[${nowIso}] ${reply}`].filter(Boolean).join('\n\n---\n\n')
    const nextContext = nextContextRaw.slice(-MAX_EMOTION_CONTEXT_LENGTH)

    const saveContextResult = await pool.query(
      `INSERT INTO emotion_ai_context (id, context_text, last_analysis, updated_at)
       VALUES (1, $1, $2, NOW())
       ON CONFLICT (id) DO UPDATE
       SET context_text = EXCLUDED.context_text,
           last_analysis = EXCLUDED.last_analysis,
           updated_at = NOW()
       RETURNING updated_at`,
      [nextContext, reply],
    )

    return res.json({
      reply,
      contextUpdatedAt: saveContextResult.rows[0]?.updated_at ?? null,
      contextLength: nextContext.length,
      analyzedCount: entries.length,
    })
  } catch (error) {
    console.error('POST /api/emotions/analyze failed:', error)
    return res.status(500).json({ message: 'Не удалось выполнить анализ дневника' })
  }
})

app.get('/api/goals', async (_req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT id, title, target_amount, current_amount, note, created_at, updated_at
      FROM financial_goals
      ORDER BY updated_at DESC, id DESC
      `,
    )
    return res.json(result.rows.map(mapFinancialGoalRow))
  } catch (error) {
    console.error('GET /api/goals failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить финансовые цели' })
  }
})

app.get('/api/goals/:id', async (req, res) => {
  const goalId = Number(req.params.id)
  if (!Number.isInteger(goalId) || goalId <= 0) {
    return res.status(400).json({ message: 'Некорректный id цели' })
  }

  try {
    const result = await pool.query(
      `
      SELECT id, title, target_amount, current_amount, note, created_at, updated_at
      FROM financial_goals
      WHERE id = $1
      `,
      [goalId],
    )
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Цель не найдена' })
    }
    return res.json(mapFinancialGoalRow(result.rows[0]))
  } catch (error) {
    console.error('GET /api/goals/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить цель' })
  }
})

app.post('/api/goals', async (req, res) => {
  const parsed = createFinancialGoalSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const targetAmount = Number(parsed.data.targetAmount)
  const currentAmount = Number(parsed.data.currentAmount ?? 0)
  const initialCurrentAmount = Math.max(0, currentAmount)

  try {
    const result = await pool.query(
      `
      INSERT INTO financial_goals (title, target_amount, current_amount, note, updated_at)
      VALUES ($1, $2, $3, $4, NOW())
      RETURNING id, title, target_amount, current_amount, note, created_at, updated_at
      `,
      [parsed.data.title, targetAmount, initialCurrentAmount, parsed.data.note ?? ''],
    )
    return res.status(201).json(mapFinancialGoalRow(result.rows[0]))
  } catch (error) {
    console.error('POST /api/goals failed:', error)
    return res.status(500).json({ message: 'Не удалось создать финансовую цель' })
  }
})

app.patch('/api/goals/:id', async (req, res) => {
  const goalId = Number(req.params.id)
  if (!Number.isInteger(goalId) || goalId <= 0) {
    return res.status(400).json({ message: 'Некорректный id цели' })
  }

  const parsed = updateFinancialGoalSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const updateFields = []
  const updateValues = []

  if (parsed.data.title !== undefined) {
    updateValues.push(parsed.data.title)
    updateFields.push(`title = $${updateValues.length}`)
  }
  if (parsed.data.targetAmount !== undefined) {
    updateValues.push(parsed.data.targetAmount)
    updateFields.push(`target_amount = $${updateValues.length}`)
  }
  if (parsed.data.currentAmount !== undefined) {
    updateValues.push(parsed.data.currentAmount)
    updateFields.push(`current_amount = $${updateValues.length}`)
  }
  if (parsed.data.note !== undefined) {
    updateValues.push(parsed.data.note)
    updateFields.push(`note = $${updateValues.length}`)
  }

  updateFields.push('updated_at = NOW()')
  updateValues.push(goalId)

  try {
    const result = await pool.query(
      `
      UPDATE financial_goals
      SET ${updateFields.join(', ')}
      WHERE id = $${updateValues.length}
      RETURNING id, title, target_amount, current_amount, note, created_at, updated_at
      `,
      updateValues,
    )
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Цель не найдена' })
    }
    return res.json(mapFinancialGoalRow(result.rows[0]))
  } catch (error) {
    console.error('PATCH /api/goals/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось обновить финансовую цель' })
  }
})

app.post('/api/goals/:id/adjust', async (req, res) => {
  const goalId = Number(req.params.id)
  if (!Number.isInteger(goalId) || goalId <= 0) {
    return res.status(400).json({ message: 'Некорректный id цели' })
  }

  const parsed = adjustFinancialGoalSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const delta = Number(parsed.data.delta)
  try {
    const result = await pool.query(
      `
      UPDATE financial_goals
      SET current_amount = GREATEST(0, current_amount + $1),
          updated_at = NOW()
      WHERE id = $2
      RETURNING id, title, target_amount, current_amount, note, created_at, updated_at
      `,
      [delta, goalId],
    )
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Цель не найдена' })
    }
    return res.json(mapFinancialGoalRow(result.rows[0]))
  } catch (error) {
    console.error('POST /api/goals/:id/adjust failed:', error)
    return res.status(500).json({ message: 'Не удалось изменить сумму цели' })
  }
})

app.delete('/api/goals/:id', async (req, res) => {
  const goalId = Number(req.params.id)
  if (!Number.isInteger(goalId) || goalId <= 0) {
    return res.status(400).json({ message: 'Некорректный id цели' })
  }

  try {
    const result = await pool.query('DELETE FROM financial_goals WHERE id = $1 RETURNING id', [goalId])
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Цель не найдена' })
    }
    return res.status(204).end()
  } catch (error) {
    console.error('DELETE /api/goals/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось удалить финансовую цель' })
  }
})

const createKnowledgeTopicSchema = z.object({
  title: z.string().trim().min(1, 'Укажите заголовок темы').max(300),
  description: z.string().max(100000).optional().default(''),
})

const updateKnowledgeTopicSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(100000).optional(),
  })
  .refine((v) => v.title !== undefined || v.description !== undefined, {
    message: 'Передайте title и/или description',
  })

function mapTopicRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

app.get('/api/knowledge/search', async (req, res) => {
  const raw = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (!raw) {
    return res.json({ results: [] })
  }

  const words = raw.split(/\s+/).filter((w) => w.length > 0).slice(0, 24)
  if (words.length === 0) {
    return res.json({ results: [] })
  }

  try {
    const conditions = []
    const values = []
    for (const word of words) {
      values.push(`%${word}%`)
      const n = values.length
      conditions.push(`(t.title ILIKE $${n} OR t.description ILIKE $${n})`)
    }
    const whereClause = conditions.join(' AND ')
    const query = `
      SELECT t.id, t.title, t.description, t.updated_at
      FROM knowledge_topics t
      WHERE ${whereClause}
      ORDER BY t.updated_at DESC
      LIMIT 100
    `
    const result = await pool.query(query, values)
    const results = result.rows.map((row) => {
      const desc = row.description ?? ''
      const descriptionPreview =
        desc.length > 320 ? `${desc.slice(0, 320).trim()}…` : desc
      return {
        id: row.id,
        title: row.title,
        description: desc,
        descriptionPreview,
        updatedAt: row.updated_at,
      }
    })
    return res.json({ results })
  } catch (error) {
    console.error('GET /api/knowledge/search failed:', error)
    return res.status(500).json({ message: 'Не удалось выполнить поиск' })
  }
})

app.get('/api/knowledge/topics', async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, title, description, created_at, updated_at
      FROM knowledge_topics
      ORDER BY updated_at DESC, id DESC
    `)
    return res.json(result.rows.map(mapTopicRow))
  } catch (error) {
    console.error('GET /api/knowledge/topics failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить темы' })
  }
})

app.post('/api/knowledge/topics', async (req, res) => {
  const parsed = createKnowledgeTopicSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }
  try {
    const result = await pool.query(
      `
      INSERT INTO knowledge_topics (title, description)
      VALUES ($1, $2)
      RETURNING id, title, description, created_at, updated_at
      `,
      [parsed.data.title, parsed.data.description ?? ''],
    )
    return res.status(201).json(mapTopicRow(result.rows[0]))
  } catch (error) {
    console.error('POST /api/knowledge/topics failed:', error)
    return res.status(500).json({ message: 'Не удалось создать тему' })
  }
})

app.patch('/api/knowledge/topics/:id', async (req, res) => {
  const topicId = Number(req.params.id)
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return res.status(400).json({ message: 'Некорректный id темы' })
  }
  const parsed = updateKnowledgeTopicSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }
  const updateFields = []
  const updateValues = []
  if (parsed.data.title !== undefined) {
    updateValues.push(parsed.data.title)
    updateFields.push(`title = $${updateValues.length}`)
  }
  if (parsed.data.description !== undefined) {
    updateValues.push(parsed.data.description)
    updateFields.push(`description = $${updateValues.length}`)
  }
  updateFields.push('updated_at = NOW()')
  updateValues.push(topicId)
  try {
    const result = await pool.query(
      `UPDATE knowledge_topics SET ${updateFields.join(', ')} WHERE id = $${updateValues.length}
       RETURNING id, title, description, created_at, updated_at`,
      updateValues,
    )
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Тема не найдена' })
    }
    return res.json(mapTopicRow(result.rows[0]))
  } catch (error) {
    console.error('PATCH /api/knowledge/topics/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось обновить тему' })
  }
})

app.delete('/api/knowledge/topics/:id', async (req, res) => {
  const topicId = Number(req.params.id)
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return res.status(400).json({ message: 'Некорректный id темы' })
  }
  try {
    const result = await pool.query('DELETE FROM knowledge_topics WHERE id = $1 RETURNING id', [topicId])
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Тема не найдена' })
    }
    return res.status(204).end()
  } catch (error) {
    console.error('DELETE /api/knowledge/topics/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось удалить тему' })
  }
})

app.post('/api/items', async (req, res) => {
  const parsed = createItemSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const { pair, link, exchange, listType, isActual } = parsed.data
  const actualFlag = isActual === true

  try {
    const result = await pool.query(
      'INSERT INTO items (pair, link, exchange, list_type, is_actual) VALUES ($1, $2, $3, $4, $5) RETURNING id, pair, link, exchange, list_type, is_actual, created_at, refreshed_at',
      [pair.toUpperCase(), link, exchange, listType, actualFlag],
    )
    return res.status(201).json(result.rows[0])
  } catch (error) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'Такая пара с этой ссылкой уже существует в выбранном списке' })
    }
    console.error('POST /api/items failed:', error)
    return res.status(500).json({ message: 'Не удалось добавить элемент' })
  }
})

app.patch('/api/items/:id', async (req, res) => {
  const itemId = Number(req.params.id)

  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ message: 'Некорректный идентификатор элемента' })
  }

  const parsed = updateItemSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации данных',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const updateFields = []
  const updateValues = []

  if (parsed.data.pair !== undefined) {
    updateValues.push(parsed.data.pair.toUpperCase())
    updateFields.push(`pair = $${updateValues.length}`)
  }

  if (parsed.data.link !== undefined) {
    updateValues.push(parsed.data.link)
    updateFields.push(`link = $${updateValues.length}`)
  }

  if (parsed.data.exchange !== undefined) {
    updateValues.push(parsed.data.exchange)
    updateFields.push(`exchange = $${updateValues.length}`)
  }

  if (parsed.data.createdAt !== undefined) {
    updateValues.push(parsed.data.createdAt)
    updateFields.push(`created_at = $${updateValues.length}`)
  }

  if (parsed.data.isActual !== undefined) {
    updateValues.push(parsed.data.isActual)
    updateFields.push(`is_actual = $${updateValues.length}`)
  }

  updateValues.push(itemId)

  try {
    const result = await pool.query(
      `UPDATE items SET ${updateFields.join(', ')} WHERE id = $${updateValues.length} RETURNING id, pair, link, exchange, list_type, is_actual, created_at, refreshed_at`,
      updateValues,
    )

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Элемент не найден' })
    }

    return res.json(result.rows[0])
  } catch (error) {
    if (error?.code === '23505') {
      return res.status(409).json({ message: 'Такая пара с этой ссылкой уже существует в выбранном списке' })
    }
    console.error('PATCH /api/items/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось обновить элемент' })
  }
})

app.post('/api/items/:id/actualize', async (req, res) => {
  const itemId = Number(req.params.id)

  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ message: 'Некорректный идентификатор элемента' })
  }

  try {
    const result = await pool.query(
      `UPDATE items SET refreshed_at = NOW() WHERE id = $1
       RETURNING id, pair, link, exchange, list_type, is_actual, created_at, refreshed_at`,
      [itemId],
    )

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Элемент не найден' })
    }

    return res.json(result.rows[0])
  } catch (error) {
    console.error('POST /api/items/:id/actualize failed:', error)
    return res.status(500).json({ message: 'Не удалось актуализировать элемент' })
  }
})

app.use(express.static(distPath))

app.get(/^(?!\/api).*/, (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'))
})

app.listen(port, () => {
  console.log(`API server is running at http://localhost:${port}`)
})
