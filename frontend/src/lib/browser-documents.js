import { unzipSync } from 'fflate'

const CHOICE = /^([A-H])\s*[.、:)]\s*(.*)$/i
const QUESTION = /^(?:第\s*\d+\s*题\s*[:：.、]?|\d+\s*[.．、)）:：])\s*/
const ANSWER = /^(?:参考答案|正确答案|标准答案|答案|(?:correct\s+)?answer\b)\s*[:：]?\s*(.*)$/i
const EXPLANATION = /^(?:答案解析|参考解析|解析|解答说明|explanation\b)\s*[:：]?\s*(.*)$/i
const JUDGEMENT = new Map([
  ...['对', '正确', '√', '✓', 'TRUE', 'T', 'YES', '是'].map(text => [text, '对']),
  ...['错', '错误', '×', '✗', 'FALSE', 'F', 'NO', '否'].map(text => [text, '错'])
])

export function normalizeAnswer(answer, type) {
  const clean = answer.normalize('NFKC').trim().toUpperCase().replace(/^[\[(]|[)\]]$/g, '')
  if (JUDGEMENT.has(clean) && !(clean === 'F' && type !== 'judgement')) return JUDGEMENT.get(clean)
  const letters = clean.replace(/[\s,、;\/]/g, '')
  return /^[A-H]{1,8}$/.test(letters) ? [...new Set(letters)].sort().join(',') : ''
}

export function parseQuestions(text, sourceName) {
  const lines = text.replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+(?=[A-HＡ-Ｈ][.．、:：)）]\s*\S)/g, '\n')
    .replace(/[^\S\n]+(?=(?:参考答案|正确答案|标准答案|答案解析|答案|解析)\s*[:：])/g, '\n')
    .split('\n')
  const questions = []
  let skipped = 0
  let block = freshBlock()

  function freshBlock() {
    return { stem: [], options: new Map(), answer: '', explanation: [], section: 'stem' }
  }

  function finish() {
    if (!block.stem.length) return
    const normalized = normalizeAnswer(block.answer, block.options.has('F') ? 'choice' : 'judgement')
    const judgement = normalized === '对' || normalized === '错'
    const keys = [...block.options.keys()].sort()
    const valid = judgement || (keys.length >= 2 && keys.every((key, index) => key.charCodeAt(0) === 65 + index)
      && normalized && normalized.split(',').every(key => keys.includes(key)))
    const stem = block.stem.join('\n').trim()
    const explanation = block.explanation.join('\n').trim()
    const options = judgement ? [] : keys.map(key => `${key}. ${block.options.get(key)}`)
    if (!valid || !stem || stem.length + explanation.length + options.join('').length > 12000) {
      skipped += 1
      return
    }
    questions.push({
      stem, options, explanation, sourceName,
      questionType: judgement ? 'judgement' : normalized.includes(',') ? 'multiple_choice' : 'single_choice',
      answer: normalized, subject: '', chapter: '', tags: []
    })
  }

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (QUESTION.test(line)) {
      if (block.stem.length && (block.options.size || block.answer || block.numbered)) finish()
      block = freshBlock()
      block.numbered = true
      const stem = line.replace(QUESTION, '')
      if (stem) block.stem.push(stem)
      continue
    }
    if (!block.stem.length && (ANSWER.test(line) || EXPLANATION.test(line))) continue
    const explanation = line.match(EXPLANATION)
    if (explanation) {
      block.explanation.push(explanation[1])
      block.section = 'explanation'
      continue
    }
    const answer = line.match(ANSWER)
    if (answer) {
      block.answer = answer[1]
      block.section = 'answer'
      continue
    }
    const option = line.normalize('NFKC').match(CHOICE)
    if (option && block.stem.length) {
      const key = option[1].toUpperCase()
      block.options.set(key, option[2])
      block.section = `option:${key}`
      continue
    }
    if (block.section === 'explanation') {
      block.explanation.push(line)
    } else if (block.section.startsWith('option:')) {
      const key = block.section.at(-1)
      block.options.set(key, `${block.options.get(key)}\n${line}`)
    } else if (block.section === 'answer' && !block.answer) {
      block.answer = line
    } else if (block.section === 'answer') {
      finish()
      block = freshBlock()
      block.stem.push(line)
    } else if (block.section === 'stem') {
      block.stem.push(line)
    }
  }
  finish()
  return { questions, skipped }
}

function readText(data) {
  if (data[0] === 255 && data[1] === 254) return new TextDecoder('utf-16le').decode(data)
  if (data[0] === 254 && data[1] === 255) return new TextDecoder('utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('gb18030').decode(data)
  }
}

function readDocx(data) {
  let xml
  try {
    xml = unzipSync(data, { filter: file => file.name === 'word/document.xml' && file.originalSize <= 5 * 1024 * 1024 })['word/document.xml']
  } catch {
    throw new Error('无法读取 Word 文件，请重新另存为 .docx 后再试')
  }
  if (!xml) throw new Error('没有找到 Word 正文，或正文太大，请拆分后再导入')
  const document = new DOMParser().parseFromString(readText(xml), 'application/xml')
  if (document.getElementsByTagName('parsererror').length) throw new Error('Word 正文格式不正确')
  return Array.from(document.getElementsByTagNameNS('*', 'p'), paragraph =>
    Array.from(paragraph.getElementsByTagNameNS('*', '*'), element => {
      if (element.localName === 't') return element.textContent
      if (element.localName === 'tab') return '\t'
      if (element.localName === 'br' || element.localName === 'cr') return '\n'
      return ''
    }).join('')
  ).join('\n')
}

export async function readBrowserDocument(file) {
  if (!file?.size) throw new Error('请选择非空题目文件')
  if (file.size > 12 * 1024 * 1024) throw new Error('单个文件不能超过 12 MB，请拆分后再导入')
  const data = new Uint8Array(await file.arrayBuffer())
  const extension = file.name.split('.').at(-1).toLowerCase()
  let text
  if (extension === 'txt') {
    text = readText(data)
  } else if (extension === 'docx') {
    text = readDocx(data)
  } else if (extension === 'pdf') {
    const { readPdfText } = await import('./browser-pdf.js')
    text = await readPdfText(data)
  } else {
    throw new Error('仅支持 TXT、DOCX 和 PDF 文件')
  }
  if (!text.trim()) throw new Error('没有可提取的文字。扫描版 PDF 请先做文字识别（OCR）')
  if (text.length > 1_500_000) throw new Error('文档文字太长，请拆分后再导入')
  const result = parseQuestions(text, file.name.slice(0, 255))
  if (!result.questions.length) throw new Error('没有识别出带答案的题目。请用“1. 题干”“A. 选项”“答案：A”的格式分行编写')
  if (result.questions.length > 1000) throw new Error('单次最多导入 1000 道题，请拆分后重试')
  return result
}
