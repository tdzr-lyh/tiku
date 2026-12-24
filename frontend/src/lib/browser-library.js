import { openDB } from 'idb'
import { normalizeAnswer, readBrowserDocument } from './browser-documents.js'
import { readBackup, validQuestion, BACKUP_FORMAT, BACKUP_VERSION } from './browser-backup.js'

const STORES = ['settings', 'profiles', 'libraries', 'questions', 'attempts', 'rounds']
const SECTIONS = STORES.slice(1)
const ACTIVE = 'activeProfile'
const EMPTY_FILTERS = { subject: '', chapter: '', tag: '' }
const changed = () => new Error('题库或本轮练习已在其他页面变化，请刷新后再试')
const id = () => globalThis.crypto.randomUUID()
const percent = (correct, total) => total ? Math.round(1000 * correct / total) / 10 : 0
const cleanName = name => String(name ?? '').trim()
const signature = question => JSON.stringify([question.stem, question.options, question.answer])

function syncFields({ stem, options, answer, explanation, questionType, subject, chapter, tags }) {
  return { stem, options, answer, explanation, questionType, subject, chapter, tags }
}

async function addQuestions(store, library, questions) {
  const existing = await store('questions').index('librarySetId').getAll(library.id)
  const signatures = new Set(existing.map(signature))
  const unique = questions.filter(question => {
    const key = signature(question)
    if (signatures.has(key)) return false
    signatures.add(key)
    return true
  })
  if (library.totalQuestions + unique.length > 5000) throw new Error('每个题库集最多保存 5000 道题，请新建题库集')
  if (unique.length) {
    for (const question of unique) await store('questions').add({ ...question, librarySetId: library.id })
    const round = await store('rounds').get(library.id)
    if (round && !round.questionIds.length) await store('rounds').delete(library.id)
    library.totalQuestions += unique.length
    await store('libraries').put(library)
  }
  return unique.length
}

function newLibrary(accountId, name, isDefault = false, libraryId = id()) {
  return { id: libraryId, accountId, name, label: name, isDefault, totalQuestions: 0, attempts: 0, correct: 0, wrongIds: [] }
}

function questionSummary(question, active = false) {
  if (!question) return null
  const { id, librarySetId, subject, chapter, tags, questionType, stem } = question
  return { id, librarySetId, subject, chapter, tags, questionType, preview: stem.slice(0, 120), active }
}

function matching(question, filters) {
  return (!filters.subject || filters.subject === question.subject) &&
    (!filters.chapter || filters.chapter === question.chapter) && (!filters.tag || question.tags.includes(filters.tag))
}

function filtersOf(params = {}) {
  return {
    subject: cleanName(params.subject).slice(0, 200),
    chapter: cleanName(params.chapter).slice(0, 200),
    tag: cleanName(params.tag).slice(0, 200)
  }
}

function shuffled(ids) {
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids
}

export function createBrowserLibrary({ name = 'tiku-pages', extract = readBrowserDocument } = {}) {
  const database = openDB(name, 1, {
    upgrade(db) {
      const settings = db.createObjectStore('settings')
      const profiles = db.createObjectStore('profiles', { keyPath: 'id' })
      const libraries = db.createObjectStore('libraries', { keyPath: 'id' })
      libraries.createIndex('accountId', 'accountId')
      db.createObjectStore('questions', { keyPath: 'id', autoIncrement: true }).createIndex('librarySetId', 'librarySetId')
      db.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true })
      db.createObjectStore('rounds', { keyPath: 'librarySetId' })
      const library = newLibrary('personal', '默认题库集', true, 'personal-default')
      settings.put('personal', ACTIVE)
      profiles.add({ id: 'personal', username: '我的空间', label: '我的空间', isDefault: true, librarySetId: library.id })
      libraries.add(library)
    },
    blocking() { database.then(db => db.close()) }
  })

  async function transaction(write, operation) {
    const db = await database
    const tx = db.transaction(STORES, write ? 'readwrite' : 'readonly')
    const store = table => tx.objectStore(table)
    const done = tx.done
    // A transaction may reject before the individual operation has returned.
    done.catch(() => {})
    try {
      const result = await operation(store)
      await done
      return result
    } catch (error) {
      try { tx.abort() } catch { /* Already complete. */ }
      await done.catch(() => {})
      if (error.name === 'QuotaExceededError') throw new Error('浏览器存储空间不足，当前操作未保存')
      throw error
    }
  }

  async function current(store, params = {}) {
    const profileId = await store('settings').get(ACTIVE)
    const account = await store('profiles').get(profileId)
    const library = await store('libraries').get(account.librarySetId)
    if ((params.library_set_id && String(params.library_set_id) !== library.id) ||
        (params.account_id && params.account_id !== account.id)) throw changed()
    return { account, library }
  }

  async function stats(store, account, library) {
    const wrong = await Promise.all(library.wrongIds.slice(0, 12).map(key => store('questions').get(key)))
    return {
      totalQuestions: library.totalQuestions,
      wrongQuestions: library.wrongIds.length,
      practiceRecords: library.attempts,
      correctRecords: library.correct,
      accuracy: percent(library.correct, library.attempts),
      accountLabel: account.label,
      librarySetLabel: library.label,
      recentWrongQuestions: wrong.map(question => questionSummary(question)).filter(Boolean)
    }
  }

  async function bootstrap(store) {
    const { account, library } = await current(store)
    const round = await store('rounds').get(library.id)
    return {
      ok: true,
      browserOnly: true,
      currentAccount: account,
      currentLibrarySet: library,
      accounts: await store('profiles').getAll(),
      librarySets: await store('libraries').index('accountId').getAll(account.id),
      stats: await stats(store, account, library),
      practiceFilters: round?.filters ?? EMPTY_FILTERS,
      questionCount: library.totalQuestions
    }
  }

  async function startRound(store, library, filters) {
    const index = store('questions').index('librarySetId')
    const keys = Object.values(filters).some(Boolean)
      ? (await index.getAll(library.id)).filter(question => matching(question, filters)).map(question => question.id)
      : await index.getAllKeys(library.id)
    const round = {
      sessionId: id(), librarySetId: library.id, filters, questionIds: shuffled(keys),
      currentIndex: 0, answered: 0, correct: 0, wrong: 0, pending: null
    }
    await store('rounds').put(round)
    return round
  }

  async function practicePayload(store, account, library, round, display = {}) {
    const activeKey = round.questionIds[round.currentIndex] ?? null
    const finished = !activeKey
    const reviewId = display.reviewId
    const question = reviewId || activeKey ? await store('questions').get(reviewId || activeKey) : null
    if (reviewId && (!question || question.librarySetId !== library.id)) throw changed()
    const queueKeys = round.questionIds.slice(Math.max(0, round.currentIndex - 6), round.currentIndex + 7)
    const queue = await Promise.all(queueKeys.map(key => store('questions').get(key)))
    const feedback = reviewId ? null : display.feedback ?? round.pending
    return {
      ok: true,
      review: Boolean(reviewId),
      session: {
        ...round.filters, sessionId: round.sessionId, librarySetId: library.id, accountId: account.id,
        total: round.questionIds.length, currentIndex: round.currentIndex, currentQuestionId: activeKey,
        answered: round.answered, correct: round.correct, wrong: round.wrong,
        accuracy: percent(round.correct, round.answered), finished
      },
      question: question || null,
      feedback,
      result: feedback ? { isCorrect: feedback.isCorrect, advanced: feedback.isCorrect } : null,
      queue: queue.map(item => questionSummary(item, item?.id === activeKey)).filter(Boolean),
      stats: await stats(store, account, library)
    }
  }

  function requiredRound(round, params) {
    if (!round || params.session_id !== round.sessionId) throw changed()
    return round.questionIds[round.currentIndex]
  }

  return {
    close: async () => (await database).close(),
    bootstrap: () => transaction(false, bootstrap),

    questions: (params = {}) => transaction(false, async store => {
      const { library } = await current(store, params)
      const index = store('questions').index('librarySetId')
      const filters = filtersOf(params)
      const limit = Math.max(1, Math.min(Math.floor(Number(params.limit) || 60), 100))
      if (!Object.values(filters).some(Boolean)) {
        const [items, ids] = await Promise.all([index.getAll(library.id, limit), index.getAllKeys(library.id)])
        return { ok: true, items: items.map(item => questionSummary(item)), ids, total: ids.length }
      }
      const matches = (await index.getAll(library.id)).filter(question => matching(question, filters))
      return { ok: true, items: matches.slice(0, limit).map(item => questionSummary(item)),
        ids: matches.map(item => item.id), total: matches.length }
    }),

    practice: (params = {}) => transaction(true, async store => {
      const { account, library } = await current(store, params)
      let round = await store('rounds').get(library.id)
      if (params.session_id && round?.sessionId !== params.session_id) throw changed()
      if (!round || String(params.reset) === '1') round = await startRound(store, library, filtersOf(params))
      return practicePayload(store, account, library, round, { reviewId: Number(params.question_id) || null })
    }),

    submit: params => transaction(true, async store => {
      const { account, library } = await current(store, params)
      const round = await store('rounds').get(library.id)
      const key = requiredRound(round, params)
      if (!key || Number(params.question_id) !== key) throw changed()
      if (round.pending) throw new Error('本题已判分，请点击下一题')
      const question = await store('questions').get(key)
      const answer = normalizeAnswer(String(params.user_answer || ''), question.questionType)
      if (!answer) throw new Error('请先选择答案')
      const isCorrect = answer === question.answer
      const feedback = {
        questionId: key, isCorrect, answer, correctAnswer: question.answer,
        explanation: question.explanation, message: isCorrect ? '答对了' : '答错了'
      }
      round.answered += 1
      library.attempts += 1
      if (isCorrect) {
        round.correct += 1
        round.currentIndex += 1
        library.correct += 1
      } else {
        round.wrong += 1
        round.pending = feedback
        library.wrongIds = [key, ...library.wrongIds.filter(item => item !== key)]
      }
      await store('attempts').add({ librarySetId: library.id, questionId: key, isCorrect, answer, answeredAt: new Date().toISOString() })
      await store('libraries').put(library)
      await store('rounds').put(round)
      return practicePayload(store, account, library, round, { feedback })
    }),

    next: params => transaction(true, async store => {
      const { account, library } = await current(store, params)
      const round = await store('rounds').get(library.id)
      const key = requiredRound(round, params)
      if (!round.pending || key !== Number(params.question_id)) throw changed()
      round.pending = null
      round.currentIndex += 1
      await store('rounds').put(round)
      return practicePayload(store, account, library, round)
    }),

    switchAccount: params => transaction(true, async store => {
      if (!await store('profiles').get(params.account_id)) throw changed()
      await store('settings').put(params.account_id, ACTIVE)
      return bootstrap(store)
    }),

    switchLibrary: params => transaction(true, async store => {
      const { account } = await current(store)
      const library = await store('libraries').get(params.library_set_id)
      if (library?.accountId !== account.id) throw changed()
      await store('profiles').put({ ...account, librarySetId: library.id })
      return bootstrap(store)
    }),

    createAccount: params => transaction(true, async store => {
      const name = cleanName(params.username)
      if (!name || name.length > 40) throw new Error('空间名称需为 1 到 40 个字符')
      const profiles = await store('profiles').getAll()
      if (profiles.some(profile => profile.label === name)) throw new Error('这个空间名称已存在')
      const accountId = id()
      const library = newLibrary(accountId, '默认题库集', true)
      await store('profiles').add({ id: accountId, username: name, label: name, isDefault: false, librarySetId: library.id })
      await store('libraries').add(library)
      await store('settings').put(accountId, ACTIVE)
      return bootstrap(store)
    }),

    createLibrary: params => transaction(true, async store => {
      const name = cleanName(params.name)
      if (!name || name.length > 80) throw new Error('题库集名称需为 1 到 80 个字符')
      const { account } = await current(store)
      const libraries = await store('libraries').index('accountId').getAll(account.id)
      if (libraries.some(library => library.name === name)) throw new Error('这个题库集名称已存在')
      const library = newLibrary(account.id, name)
      await store('libraries').add(library)
      await store('profiles').put({ ...account, librarySetId: library.id })
      return bootstrap(store)
    }),

    async importQuestions(form) {
      const { questions, skipped } = await extract(form.get('file'))
      const target = { library_set_id: form.get('library_set_id'), account_id: form.get('account_id') }
      return transaction(true, async store => {
        const { library } = await current(store, target)
        const importedCount = await addQuestions(store, library, questions)
        return { ok: true, importedCount, skipped, duplicates: questions.length - importedCount,
          librarySet: library, bootstrap: await bootstrap(store) }
      })
    },

    syncSnapshot: accountId => transaction(false, async store => {
      const { account } = await current(store, { account_id: accountId })
      if (account.id !== accountId) throw changed()
      const sets = await store('libraries').index('accountId').getAll(account.id)
      const index = store('questions').index('librarySetId')
      return Promise.all(sets.filter(set => set.totalQuestions > 0).map(async set => ({
        name: set.name, questions: (await index.getAll(set.id)).map(syncFields)
      })))
    }),

    mergeSnapshot: (accountId, incoming) => transaction(true, async store => {
      const { account, library } = await current(store)
      if (account.id !== accountId) throw changed()
      const invalid = () => new Error('收到的题库格式不正确，未写入本机')
      if (!Array.isArray(incoming)) throw invalid()
      const sets = await store('libraries').index('accountId').getAll(account.id)
      const byName = new Map(sets.map(set => [set.name, set]))
      const names = new Set()
      let added = 0
      for (const set of incoming) {
        if (typeof set?.name !== 'string' || !set.name.trim() || set.name.length > 80 || names.has(set.name) ||
            !Array.isArray(set.questions) || !set.questions.length || set.questions.length > 5000) throw invalid()
        names.add(set.name)
        const target = byName.get(set.name) ?? newLibrary(account.id, set.name)
        const questions = set.questions.map(question => {
          if (!validQuestion({ ...question, sourceName: '设备同步' })) throw invalid()
          return { ...syncFields(question), sourceName: '设备同步' }
        })
        added += await addQuestions(store, target, questions)
        byName.set(target.name, target)
      }
      if (added && !byName.get(library.name).totalQuestions) {
        await store('profiles').put({ ...account, librarySetId: byName.get(incoming[0].name).id })
      }
      return { added, bootstrap: await bootstrap(store) }
    }),

    async exportBackup() {
      const backup = await transaction(false, async store => {
        const values = await Promise.all(SECTIONS.map(table => store(table).getAll()))
        return {
          format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(),
          activeProfileId: await store('settings').get(ACTIVE),
          ...Object.fromEntries(SECTIONS.map((table, index) => [table, values[index]]))
        }
      })
      return JSON.stringify(backup)
    },

    async restoreBackup(text) {
      const backup = readBackup(text)
      return transaction(true, async store => {
        for (const table of SECTIONS) {
          await store(table).clear()
          for (const value of backup[table]) await store(table).add(value)
        }
        await store('settings').put(backup.activeProfileId, ACTIVE)
        return bootstrap(store)
      })
    }
  }
}
