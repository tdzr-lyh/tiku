import { normalizeAnswer } from './browser-documents.js'

export const BACKUP_FORMAT = 'tiku-pages-backup'
export const BACKUP_VERSION = 1

const tables = ['profiles', 'libraries', 'questions', 'attempts', 'rounds']
const types = ['single_choice', 'multiple_choice', 'judgement']
const text = (value, max) => typeof value === 'string' && value.length <= max
const name = (value, max) => text(value, max) && Boolean(value.trim())
const key = value => text(value, 100) && /^[\w-]+$/.test(value)
const natural = value => Number.isSafeInteger(value) && value >= 0
const rowId = value => natural(value) && value > 0
const object = value => value && typeof value === 'object' && !Array.isArray(value)

function check(condition) {
  if (!condition) throw new Error('备份格式不正确或数据不完整，本机进度未修改')
}

function index(rows, field, valid) {
  const indexed = new Map()
  for (const row of rows) {
    check(object(row) && !indexed.has(row[field]) && valid(row))
    indexed.set(row[field], row)
  }
  return indexed
}

function validQuestion(question, libraries) {
  if (!(rowId(question.id) && libraries.has(question.librarySetId) && name(question.stem, 12000) &&
    text(question.subject, 200) && text(question.chapter, 200) && text(question.sourceName, 255) &&
    text(question.explanation, 12000) && text(question.answer, 30) && types.includes(question.questionType) &&
    Array.isArray(question.tags) && question.tags.length <= 20 && question.tags.every(tag => text(tag, 200)) &&
    Array.isArray(question.options) && question.options.length <= 8 && question.options.every(option => text(option, 12000)) &&
    question.answer === normalizeAnswer(question.answer, question.questionType))) return false
  if (question.questionType === 'judgement') return ['对', '错'].includes(question.answer)
  const keys = question.answer.split(',')
  return question.options.length >= 2 && keys.every(letter => /^[A-H]$/.test(letter) && letter.charCodeAt(0) - 65 < question.options.length) &&
    (keys.length > 1) === (question.questionType === 'multiple_choice')
}

export function readBackup(value) {
  let backup
  try { backup = JSON.parse(value) } catch { throw new Error('请选择 tiku 导出的 JSON 备份文件') }
  check(object(backup) && backup.format === BACKUP_FORMAT && backup.version === BACKUP_VERSION &&
    tables.every(table => Array.isArray(backup[table])))

  const profiles = index(backup.profiles, 'id', row => key(row.id) && name(row.username, 40) &&
    name(row.label, 40) && key(row.librarySetId) && typeof row.isDefault === 'boolean')
  check(profiles.has(backup.activeProfileId))
  const libraries = index(backup.libraries, 'id', row => key(row.id) && profiles.has(row.accountId) &&
    name(row.name, 80) && name(row.label, 80) && typeof row.isDefault === 'boolean')
  for (const row of profiles.values()) check(libraries.get(row.librarySetId)?.accountId === row.id)
  const questions = index(backup.questions, 'id', row => validQuestion(row, libraries))
  index(backup.attempts, 'id', row => rowId(row.id) && libraries.has(row.librarySetId) &&
    questions.get(row.questionId)?.librarySetId === row.librarySetId && typeof row.isCorrect === 'boolean' &&
    text(row.answer, 30) && text(row.answeredAt, 40))

  index(backup.rounds, 'librarySetId', row => {
    if (!(libraries.has(row.librarySetId) && key(row.sessionId) && object(row.filters) &&
      ['subject', 'chapter', 'tag'].every(filter => text(row.filters[filter], 200)) &&
      Array.isArray(row.questionIds) && new Set(row.questionIds).size === row.questionIds.length &&
      row.questionIds.every(id => questions.get(id)?.librarySetId === row.librarySetId) &&
      ['currentIndex', 'answered', 'correct', 'wrong'].every(field => natural(row[field])) &&
      row.currentIndex <= row.questionIds.length && row.answered === row.correct + row.wrong &&
      row.answered === row.currentIndex + (row.pending ? 1 : 0))) return false
    if (row.pending === null) return true
    const current = questions.get(row.questionIds[row.currentIndex])
    return object(row.pending) && current && row.pending.questionId === current.id && row.pending.isCorrect === false &&
      name(row.pending.answer, 30) && row.pending.correctAnswer === current.answer &&
      text(row.pending.explanation, 12000) && text(row.pending.message, 40)
  })

  const wrongByLibrary = new Map()
  for (const library of libraries.values()) {
    Object.assign(library, { totalQuestions: 0, attempts: 0, correct: 0 })
    wrongByLibrary.set(library.id, new Set())
  }
  for (const question of questions.values()) {
    const library = libraries.get(question.librarySetId)
    library.totalQuestions += 1
    check(library.totalQuestions <= 5000)
  }
  for (const attempt of backup.attempts.sort((a, b) => a.id - b.id)) {
    const library = libraries.get(attempt.librarySetId)
    library.attempts += 1
    if (attempt.isCorrect) {
      library.correct += 1
    } else {
      const wrong = wrongByLibrary.get(library.id)
      wrong.delete(attempt.questionId)
      wrong.add(attempt.questionId)
    }
  }
  for (const library of libraries.values()) library.wrongIds = [...wrongByLibrary.get(library.id)].reverse()
  return backup
}
