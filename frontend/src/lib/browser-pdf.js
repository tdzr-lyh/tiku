import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function readPdfText(data) {
  const resources = new URL('./assets/pdf/', document.baseURI)
  const task = getDocument({
    data,
    cMapUrl: new URL('cmaps/', resources).href,
    cMapPacked: true,
    iccUrl: new URL('iccs/', resources).href,
    standardFontDataUrl: new URL('standard_fonts/', resources).href,
    wasmUrl: new URL('wasm/', resources).href,
    isEvalSupported: false
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 300) throw new Error('PDF 最多 300 页，请拆分后再导入')
    const pages = []
    let length = 0
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      let lineY
      let lineX
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        const x = item.transform[4]
        const y = item.transform[5]
        if (lineY !== undefined && Math.abs(y - lineY) > Math.max(1.5, item.height * 0.3)) text += '\n'
        else if (lineX !== undefined && x - lineX > 3 && text && !/\s$/.test(text)) text += ' '
        text += item.str + (item.hasEOL ? '\n' : '')
        lineY = item.hasEOL ? undefined : y
        lineX = item.hasEOL ? undefined : x + item.width
      }
      page.cleanup()
      pages.push(text)
      length += text.length
      if (length > 1_500_000) throw new Error('PDF 文字太长，请拆分后再导入')
    }
    return pages.join('\n')
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('请先解除 PDF 的密码保护')
    if (error.name === 'InvalidPDFException') throw new Error('PDF 文件无法读取，请确认文件格式')
    throw error
  } finally {
    await task.destroy()
  }
}
