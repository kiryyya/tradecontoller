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
    SELECT id, pair, link, exchange, list_type, is_actual, created_at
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

const createKnowledgeSectionSchema = z.object({
  title: z.string().trim().min(1, 'Укажите название').max(200),
})

const createKnowledgeArticleSchema = z.object({
  sectionId: z.coerce.number().int().positive(),
  title: z.string().trim().min(1, 'Укажите заголовок').max(300),
  body: z.string().max(100000).optional(),
})

const updateKnowledgeArticleSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    body: z.string().max(100000).optional(),
  })
  .refine((v) => v.title !== undefined || v.body !== undefined, {
    message: 'Передайте title и/или body',
  })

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
      conditions.push(`(a.title ILIKE $${n} OR a.body ILIKE $${n} OR s.title ILIKE $${n})`)
    }
    const whereClause = conditions.join(' AND ')
    const query = `
      SELECT a.id, a.section_id, a.title, a.body, a.updated_at,
             s.title AS section_title
      FROM knowledge_articles a
      JOIN knowledge_sections s ON s.id = a.section_id
      WHERE ${whereClause}
      ORDER BY a.updated_at DESC
      LIMIT 100
    `
    const result = await pool.query(query, values)
    const results = result.rows.map((row) => ({
      id: row.id,
      sectionId: row.section_id,
      sectionTitle: row.section_title,
      title: row.title,
      bodyPreview:
        row.body.length > 320 ? `${row.body.slice(0, 320).trim()}…` : row.body,
      updatedAt: row.updated_at,
    }))
    return res.json({ results })
  } catch (error) {
    console.error('GET /api/knowledge/search failed:', error)
    return res.status(500).json({ message: 'Не удалось выполнить поиск' })
  }
})

app.get('/api/knowledge/sections', async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT s.id, s.title, s.sort_order, s.created_at,
        (SELECT COUNT(*)::int FROM knowledge_articles a WHERE a.section_id = s.id) AS article_count
      FROM knowledge_sections s
      ORDER BY s.sort_order ASC, s.id ASC
    `)
    const sections = result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      articleCount: row.article_count,
    }))
    return res.json(sections)
  } catch (error) {
    console.error('GET /api/knowledge/sections failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить разделы' })
  }
})

app.post('/api/knowledge/sections', async (req, res) => {
  const parsed = createKnowledgeSectionSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }
  try {
    const maxOrder = await pool.query(
      'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM knowledge_sections',
    )
    const nextOrder = maxOrder.rows[0]?.next_order ?? 0
    const result = await pool.query(
      'INSERT INTO knowledge_sections (title, sort_order) VALUES ($1, $2) RETURNING id, title, sort_order, created_at',
      [parsed.data.title, nextOrder],
    )
    const row = result.rows[0]
    return res.status(201).json({
      id: row.id,
      title: row.title,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      articleCount: 0,
    })
  } catch (error) {
    console.error('POST /api/knowledge/sections failed:', error)
    return res.status(500).json({ message: 'Не удалось создать раздел' })
  }
})

app.delete('/api/knowledge/sections/:id', async (req, res) => {
  const sectionId = Number(req.params.id)
  if (!Number.isInteger(sectionId) || sectionId <= 0) {
    return res.status(400).json({ message: 'Некорректный id раздела' })
  }
  try {
    const result = await pool.query('DELETE FROM knowledge_sections WHERE id = $1 RETURNING id', [sectionId])
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Раздел не найден' })
    }
    return res.status(204).end()
  } catch (error) {
    console.error('DELETE /api/knowledge/sections/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось удалить раздел' })
  }
})

app.get('/api/knowledge/sections/:id/articles', async (req, res) => {
  const sectionId = Number(req.params.id)
  if (!Number.isInteger(sectionId) || sectionId <= 0) {
    return res.status(400).json({ message: 'Некорректный id раздела' })
  }
  try {
    const exists = await pool.query('SELECT 1 FROM knowledge_sections WHERE id = $1', [sectionId])
    if (exists.rowCount === 0) {
      return res.status(404).json({ message: 'Раздел не найден' })
    }
    const result = await pool.query(
      `
      SELECT id, section_id, title, body, created_at, updated_at
      FROM knowledge_articles
      WHERE section_id = $1
      ORDER BY updated_at DESC, id DESC
      `,
      [sectionId],
    )
    const articles = result.rows.map((row) => ({
      id: row.id,
      sectionId: row.section_id,
      title: row.title,
      body: row.body,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
    return res.json(articles)
  } catch (error) {
    console.error('GET /api/knowledge/sections/:id/articles failed:', error)
    return res.status(500).json({ message: 'Не удалось загрузить записи' })
  }
})

app.post('/api/knowledge/articles', async (req, res) => {
  const parsed = createKnowledgeArticleSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Ошибка валидации',
      errors: parsed.error.flatten().fieldErrors,
    })
  }
  try {
    const sectionCheck = await pool.query('SELECT 1 FROM knowledge_sections WHERE id = $1', [
      parsed.data.sectionId,
    ])
    if (sectionCheck.rowCount === 0) {
      return res.status(404).json({ message: 'Раздел не найден' })
    }
    const result = await pool.query(
      `
      INSERT INTO knowledge_articles (section_id, title, body)
      VALUES ($1, $2, $3)
      RETURNING id, section_id, title, body, created_at, updated_at
      `,
      [parsed.data.sectionId, parsed.data.title, parsed.data.body ?? ''],
    )
    const row = result.rows[0]
    return res.status(201).json({
      id: row.id,
      sectionId: row.section_id,
      title: row.title,
      body: row.body,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })
  } catch (error) {
    console.error('POST /api/knowledge/articles failed:', error)
    return res.status(500).json({ message: 'Не удалось создать запись' })
  }
})

app.patch('/api/knowledge/articles/:id', async (req, res) => {
  const articleId = Number(req.params.id)
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return res.status(400).json({ message: 'Некорректный id записи' })
  }
  const parsed = updateKnowledgeArticleSchema.safeParse(req.body)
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
  if (parsed.data.body !== undefined) {
    updateValues.push(parsed.data.body)
    updateFields.push(`body = $${updateValues.length}`)
  }
  updateFields.push('updated_at = NOW()')
  updateValues.push(articleId)
  try {
    const result = await pool.query(
      `UPDATE knowledge_articles SET ${updateFields.join(', ')} WHERE id = $${updateValues.length}
       RETURNING id, section_id, title, body, created_at, updated_at`,
      updateValues,
    )
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Запись не найдена' })
    }
    const row = result.rows[0]
    return res.json({
      id: row.id,
      sectionId: row.section_id,
      title: row.title,
      body: row.body,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })
  } catch (error) {
    console.error('PATCH /api/knowledge/articles/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось обновить запись' })
  }
})

app.delete('/api/knowledge/articles/:id', async (req, res) => {
  const articleId = Number(req.params.id)
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return res.status(400).json({ message: 'Некорректный id записи' })
  }
  try {
    const result = await pool.query('DELETE FROM knowledge_articles WHERE id = $1 RETURNING id', [articleId])
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Запись не найдена' })
    }
    return res.status(204).end()
  } catch (error) {
    console.error('DELETE /api/knowledge/articles/:id failed:', error)
    return res.status(500).json({ message: 'Не удалось удалить запись' })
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
      'INSERT INTO items (pair, link, exchange, list_type, is_actual) VALUES ($1, $2, $3, $4, $5) RETURNING id, pair, link, exchange, list_type, is_actual, created_at',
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
      `UPDATE items SET ${updateFields.join(', ')} WHERE id = $${updateValues.length} RETURNING id, pair, link, exchange, list_type, is_actual, created_at`,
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

app.use(express.static(distPath))

app.get(/^(?!\/api).*/, (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'))
})

app.listen(port, () => {
  console.log(`API server is running at http://localhost:${port}`)
})
