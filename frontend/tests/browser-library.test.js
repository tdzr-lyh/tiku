import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { File } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { parseQuestions } from '../src/lib/browser-documents.js'
import { createBrowserLibrary } from '../src/lib/browser-library.js'

const exercise = `
1. 第一题，选 A。
A. 甲
B. 乙
答案：A
解析：示例解析。
2. 第二题，选 A。
A. 甲
B. 乙
答案：A
3. 第三题，选 A。
A. 甲
B. 乙
答案：A
`

function open(name = randomUUID()) {
  return createBrowserLibrary({ name })
}

async function importText(api, source = exercise, target) {
  const state = target || await api.bootstrap()
  const form = new FormData()
  form.set('file', new File([source], '题库.txt', { type: 'text/plain' }))
  form.set('account_id', state.currentAccount.id)
  form.set('library_set_id', state.currentLibrarySet.id)
  return api.importQuestions(form)
}

function params(practice, answer) {
  return {
    session_id: practice.session.sessionId, library_set_id: practice.session.librarySetId,
    question_id: practice.question?.id, user_answer: answer
  }
}

test('parser recognizes inline choices, multiple answers, judgement and incomplete questions', () => {
  const result = parseQuestions(`
  1. 哪项合适？ Ａ．一个 Ｂ．两个 参考答案：Ａ
  2. 哪些合适？
  A. 一
  B. 二
  C. 三
  答案：Ｃ、Ａ
  答案解析：方案说明
  3. 这是判断题。
  答案：×
  4. 这个题没有答案
  A. 一
  B. 二
  5. 超过四个选项也可以
  A. 一
  B. 二
  C. 三
  D. 四
  E. 五
  F. 六
  Answer: F
  `, '习题.docx')
  assert.deepEqual(result.questions.map(item => item.questionType), ['single_choice', 'multiple_choice', 'judgement', 'single_choice'])
  assert.deepEqual(result.questions.map(item => item.answer), ['A', 'A,C', '错', 'F'])
  assert.equal(result.questions[1].explanation, '方案说明')
  assert.equal(result.skipped, 1)
})

test('picker includes all 204 ids beyond the preview limit and preserves the active round', async () => {
  const api = open()
  await importText(api, Array.from({ length: 204 }, (_, i) => `${i + 1}. 测试题${i + 1}\n答案：对`).join('\n'))
  const round = await api.practice()
  const { items, ids } = await api.questions({ limit: 6 })
  assert.equal(items.length, 6)
  assert.deepEqual(ids, Array.from({ length: 204 }, (_, i) => i + 1))
  const last = await api.practice({ session_id: round.session.sessionId, question_id: ids.at(-1) })
  assert.equal(last.question.stem, '测试题204')
  assert.equal((await api.practice()).question.id, round.question.id)
  assert.deepEqual((await api.questions({ subject: '未匹配' })).ids, [])
  await api.createLibrary({ name: '新题库' })
  assert.deepEqual((await api.questions()).ids, [])
  await api.close()
})

test('refresh resumes a wrong answer without repeating questions or losing statistics', async () => {
  const database = randomUUID()
  const first = open(database)
  await first.practice()
  assert.equal((await importText(first)).importedCount, 3)
  const opening = await first.practice()
  const afterRight = await first.submit(params(opening, 'A'))
  assert.notEqual(afterRight.question.id, opening.question.id)
  const afterWrong = await first.submit(params(afterRight, 'B'))
  assert.equal(afterWrong.question.id, afterRight.question.id)
  await assert.rejects(first.submit(params(afterWrong, 'B')), /已判分/)
  await first.close()

  const reopened = open(database)
  const resumed = await reopened.practice()
  assert.equal(resumed.session.sessionId, opening.session.sessionId)
  assert.equal(resumed.question.id, afterWrong.question.id)
  assert.equal(resumed.feedback.isCorrect, false)
  assert.equal(resumed.feedback.answer, 'B')
  assert.equal(resumed.session.answered, 2)
  assert.equal(resumed.stats.wrongQuestions, 1)

  const review = await reopened.practice({ ...params(resumed), question_id: opening.question.id })
  assert.equal(review.review, true)
  assert.equal(review.question.id, opening.question.id)
  assert.equal((await reopened.practice()).question.id, resumed.question.id)
  const last = await reopened.next(params(resumed))
  assert.equal(new Set([opening.question.id, resumed.question.id, last.question.id]).size, 3)
  assert.equal((await reopened.submit(params(last, 'A'))).session.finished, true)
  const reset = await reopened.practice({ reset: 1 })
  assert.equal(reset.session.answered, 0)
  assert.equal(reset.stats.practiceRecords, 3)
  assert.equal(reset.stats.correctRecords, 2)
  await reopened.close()
})

test('imports stay in the selected library and duplicate questions are ignored', async () => {
  const api = open()
  const original = await api.bootstrap()
  await importText(api)
  assert.equal((await importText(api)).duplicates, 3)
  const originalRound = await api.practice()
  const nextSet = await api.createLibrary({ name: '第二题库集' })
  assert.equal(nextSet.questionCount, 0)
  await assert.rejects(importText(api, exercise, original), /已在其他页面变化/)
  assert.equal((await importText(api)).importedCount, 3)
  const other = await api.createAccount({ username: '另一位同学' })
  assert.equal(other.questionCount, 0)
  await assert.rejects(api.switchLibrary({ library_set_id: original.currentLibrarySet.id }), /已在其他页面变化/)
  const restored = await api.switchAccount({ account_id: original.currentAccount.id })
  assert.equal(restored.currentLibrarySet.id, nextSet.currentLibrarySet.id)
  await api.switchLibrary({ library_set_id: original.currentLibrarySet.id })
  assert.equal((await api.practice()).session.sessionId, originalRound.session.sessionId)
  await api.close()
})

test('backup restores the exact current round and rejects orphan records before replacing data', async () => {
  const source = open()
  const destination = open()
  await importText(source)
  const wrong = await source.submit(params(await source.practice(), 'B'))
  const backup = await source.exportBackup()
  await destination.restoreBackup(backup)
  let resumed = await destination.practice()
  assert.equal(resumed.session.sessionId, wrong.session.sessionId)
  assert.equal(resumed.question.id, wrong.question.id)
  assert.equal(resumed.feedback.correctAnswer, 'A')
  assert.equal(resumed.stats.practiceRecords, 1)

  const corrupt = JSON.parse(backup)
  corrupt.attempts[0].questionId = 99999
  await assert.rejects(destination.restoreBackup(JSON.stringify(corrupt)), /本机进度未修改/)
  resumed = await destination.practice()
  assert.equal(resumed.question.id, wrong.question.id)
  assert.equal(resumed.stats.practiceRecords, 1)
  await source.close()
  await destination.close()
})

test('two browser tabs cannot record the same answer twice', async () => {
  const name = randomUUID()
  const left = open(name)
  const right = open(name)
  await importText(left)
  const practice = await left.practice()
  const results = await Promise.allSettled([left.submit(params(practice, 'A')), right.submit(params(practice, 'A'))])
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected'])
  assert.equal((await right.bootstrap()).stats.practiceRecords, 1)
  await left.close()
  await right.close()
})

test('two-way sync is scoped, additive and idempotent, without transferring attempts', async () => {
  const pc = open()
  const phone = open()
  const account = (await pc.bootstrap()).currentAccount.id
  await pc.createLibrary({ name: '审计学' })
  await importText(pc, Array.from({ length: 204 }, (_, i) => `${i + 1}. 练习${i + 1}\n答案：对`).join('\n'))
  const wrong = await pc.submit(params(await pc.practice(), '错'))
  await phone.practice()
  const first = await phone.mergeSnapshot(account, await pc.syncSnapshot(account))
  assert.equal(first.added, 204)
  assert.equal(first.bootstrap.currentLibrarySet.name, '审计学')
  assert.equal(first.bootstrap.stats.practiceRecords, 0)
  assert.equal((await phone.practice()).session.total, 204)
  await importText(phone)
  await phone.createLibrary({ name: '另外一科' })
  await importText(phone, exercise)
  const incoming = await phone.syncSnapshot(account)
  assert.equal(JSON.stringify(incoming).includes('题库.txt'), false)
  const result = await pc.mergeSnapshot(account, incoming)
  assert.equal(result.added, 6)
  assert.equal(result.bootstrap.questionCount, 207)
  assert.equal(result.bootstrap.librarySets.length, 3)
  assert.equal((await pc.mergeSnapshot(account, incoming)).added, 0)
  assert.equal((await phone.mergeSnapshot(account, await pc.syncSnapshot(account))).added, 0)
  const resumed = await pc.practice()
  assert.equal(resumed.session.sessionId, wrong.session.sessionId)
  assert.equal(resumed.feedback.answer, '错')
  assert.equal(resumed.stats.wrongQuestions, 1)
  const other = await pc.createAccount({ username: '独立空间' })
  await assert.rejects(pc.syncSnapshot(account), /已在其他页面变化/)
  await assert.rejects(pc.mergeSnapshot(account, incoming), /已在其他页面变化/)
  assert.deepEqual(await pc.syncSnapshot(other.currentAccount.id), [])
  await pc.close()
  await phone.close()
})

test('sync discards the entire incoming batch if a later library is damaged', async () => {
  const api = open()
  await importText(api)
  const account = (await api.bootstrap()).currentAccount.id
  const [set] = await api.syncSnapshot(account)
  await assert.rejects(api.mergeSnapshot(account, [
    { ...set, name: '新增' }, { name: '损坏', questions: [{}] }
  ]), /格式不正确/)
  assert.deepEqual(await api.syncSnapshot(account), [set])
  await api.close()
})
