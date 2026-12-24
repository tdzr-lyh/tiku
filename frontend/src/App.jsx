import { useEffect, useMemo, useState } from 'react'
import GlassSurface from './components/GlassSurface'
import ShinyText from './components/ShinyText'
import CardNav from './components/CardNav'
import DeviceSync from './components/DeviceSync'
import { QuestionPicker, StudyNavigation } from './components/StudyNavigation'
import Magnet from './components/Magnet'
import HeroBackdrop from './components/HeroBackdrop'
import GlassSelect from './components/GlassSelect'
import {
  authenticateHosted,
  createAccount,
  createLibrarySet,
  exportBrowserBackup,
  importQuestions,
  loadBootstrap,
  loadPractice,
  loadQuestions,
  nextPractice,
  restoreBrowserBackup,
  submitPractice,
  switchAccount,
  switchLibrarySet
} from './lib/api'

const defaultFilters = {
  subject: '',
  chapter: '',
  tag: ''
}

function letterFor(index) {
  return String.fromCharCode(65 + index)
}

function stripOptionLabel(optionText) {
  return `${optionText || ''}`.replace(/^[A-H][\.．、\s]*/, '').trim()
}

function GlassButton({ children, className = '', onClick, type = 'button', disabled = false }) {
  return (
    <Magnet
      magnetStrength={12}
      disabled={disabled}
      wrapperClassName="glass-button-wrap"
      style={{ display: 'block' }}
    >
      <button type={type} className={`glass-button ${className}`} onClick={onClick} disabled={disabled}>
        <span className="glass-button__glow" aria-hidden="true" />
        <span className="glass-button__text">{children}</span>
      </button>
    </Magnet>
  )
}

function Pill({ children, tone = 'blue' }) {
  return <span className={`pill pill--${tone}`}>{children}</span>
}

function Panel({ title, subtitle, children, id, className = '' }) {
  return (
    <section id={id} className={`panel ${className}`}>
      <div className="panel__head">
        <div>
          <div className="panel__eyebrow">{subtitle}</div>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="panel__body">{children}</div>
    </section>
  )
}

function Loading({ message = '正在加载题库' }) {
  return (
    <div className="app-loading" role="status">
      <div className="app-loading__card">
        <ShinyText text="tiku" speed={2.2} color="#b9d7f5" shineColor="#ffffff" />
        <div>{message}</div>
      </div>
    </div>
  )
}

function AccountGate({ onAuthenticated, initialNotice }) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleAuth(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      await onAuthenticated(register ? 'register' : 'login', fields)
    } catch (err) {
      setError(err.message || '暂时无法登录，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="hosted-landing">
      <HeroBackdrop className="hosted-landing__backdrop" />
      <div className="hosted-landing__content">
        <section className="hosted-intro">
          <div className="hosted-intro__label">TIKU / 在线题库</div>
          <h1>把资料<span>练成自己的知识</span></h1>
          <p>导入 TXT、Word 或 PDF，把散落的题目放进自己的题库集。随时在线练习，下次登录接着复习错题。</p>
          <ul aria-label="网站功能">
            <li>文档转题库</li><li>随机练习</li><li>错题复习</li>
          </ul>
        </section>
        <section className="hosted-access" aria-labelledby="hosted-access-title">
          <div className="hosted-access__label">个人空间</div>
          <h2 id="hosted-access-title">{register ? '创建在线账号' : '登录在线题库'}</h2>
          <p>{register ? '向网站管理员获取邀请码。' : '在任意设备登录，访问自己的题库与练习历史。'}</p>
          {initialNotice && <p className="hosted-access__notice" role="status">{initialNotice}</p>}
          <form className="stack-form" onSubmit={handleAuth}>
            <label>账号<input className="field" name="username" autoComplete="username" maxLength={40} required /></label>
            <label>密码<input className="field" key={register ? 'register' : 'login'} name="password" type="password"
              autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 10 : undefined}
              maxLength={128} required /></label>
            {register && <label>邀请码<input className="field" name="invite" autoComplete="off" required /></label>}
            {error && <p className="hosted-access__error" role="alert">{error}</p>}
            <GlassButton type="submit" disabled={busy}>{busy ? '提交中' : register ? '创建账号' : '登录'}</GlassButton>
          </form>
          <button className="hosted-access__toggle" type="button" disabled={busy}
            onClick={() => { setRegister(!register); setError('') }}>
            {register ? '已有账号？返回登录' : '初次使用？使用邀请码注册'}
          </button>
        </section>
      </div>
    </main>
  )
}

function App() {
  const [connection, setConnection] = useState(null)

  useEffect(() => {
    let active = true
    const expired = () => setConnection({ notice: '登录已过期，请重新登录。' })
    window.addEventListener('tiku:session-expired', expired)
    loadBootstrap().then(bootstrap => {
      if (active) setConnection({ bootstrap })
    }).catch(error => {
      if (!active) return
      setConnection(error.status === 401 && error.payload?.hosted ? {} : { error: error.message })
    })
    return () => {
      active = false
      window.removeEventListener('tiku:session-expired', expired)
    }
  }, [])

  if (!connection) return <Loading />
  if (connection.error) return <Loading message={`无法连接题库服务：${connection.error}`} />
  if (!connection.bootstrap) {
    return <AccountGate initialNotice={connection.notice} onAuthenticated={async (action, fields) => {
      await authenticateHosted(action, fields)
      setConnection({ bootstrap: await loadBootstrap() })
    }} />
  }
  return <Workspace initialBootstrap={connection.bootstrap} onLogout={async () => {
    await authenticateHosted('logout', {})
    setConnection({})
  }} />
}

function Workspace({ initialBootstrap, onLogout }) {
  const hosted = Boolean(initialBootstrap.hosted)
  const browserOnly = Boolean(initialBootstrap.browserOnly)
  const [bootstrap, setBootstrap] = useState(initialBootstrap)
  const [practice, setPractice] = useState(null)
  const [questions, setQuestions] = useState([])
  const [questionIds, setQuestionIds] = useState([])
  const [picking, setPicking] = useState(false)
  const [syncOpen, setSyncOpen] = useState(() => browserOnly && location.hash.startsWith('#sync='))
  useEffect(() => {
    if (!browserOnly) return
    const openInvite = () => {
      if (location.hash.startsWith('#sync=')) setSyncOpen(true)
    }
    window.addEventListener('hashchange', openInvite)
    return () => window.removeEventListener('hashchange', openInvite)
  }, [browserOnly])
  const [filters, setFilters] = useState(defaultFilters)
  const [selectedAnswer, setSelectedAnswer] = useState([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [accountName, setAccountName] = useState('')
  const [accountPassword, setAccountPassword] = useState('')
  const [libraryName, setLibraryName] = useState('')
  const [importFile, setImportFile] = useState(null)
  const [backupFile, setBackupFile] = useState(null)
  const [replaceBackup, setReplaceBackup] = useState(false)

  const currentAccount = bootstrap?.currentAccount
  const currentLibrarySet = bootstrap?.currentLibrarySet
  const practiceQuestion = practice?.question
  const reviewing = Boolean(practice?.review)
  const practiceSession = practice?.session
  const currentStats = practice?.stats || bootstrap?.stats || {}
  const queue = practice?.queue || []
  const wrongQuestions = currentStats?.recentWrongQuestions || []

  const cardNavItems = useMemo(
    () => [
      {
        label: browserOnly ? '本地空间' : '账号空间',
        bgColor: 'rgba(244, 251, 255, 0.92)',
        textColor: '#0b5e8c',
        links: [
          { label: currentAccount?.label ? `当前：${currentAccount.label}` : '当前账号', href: '#settings-account' },
          ...(hosted ? [] : [{ label: browserOnly ? '新建本地空间' : '新建账号', href: '#account-create' }]),
          { label: '查看练习区', href: '#practice-stage' }
        ]
      },
      {
        label: '题库集',
        bgColor: 'rgba(240, 247, 255, 0.92)',
        textColor: '#0b5e8c',
        links: [
          { label: currentLibrarySet?.label ? `当前：${currentLibrarySet.label}` : '当前题库集', href: '#settings-library' },
          { label: '新建题库集', href: '#library-create' },
          { label: '浏览题目', href: '#library-panel' }
        ]
      },
      {
        label: '使用说明',
        bgColor: 'rgba(232, 243, 255, 0.92)',
        textColor: '#0b5e8c',
        links: [
          { label: '导入题目', href: '#import-panel' },
          { label: '答题练习', href: '#practice-stage' },
          { label: '错题回看', href: '#wrong-panel' },
          ...(browserOnly ? [{ label: '进度备份', href: '#backup-panel' }] : [])
        ]
      }
    ],
    [currentAccount?.label, currentLibrarySet?.label, hosted, browserOnly]
  )

  const heroStats = useMemo(
    () => [
      { label: '题库', value: currentStats.totalQuestions ?? 0, note: '当前题库集里的总题量' },
      { label: '错题', value: currentStats.wrongQuestions ?? 0, note: '当前空间内已记录的错题' },
      { label: '练习', value: currentStats.practiceRecords ?? 0, note: '历史作答与复盘次数' },
      { label: '正确率', value: `${currentStats.accuracy ?? 0}%`, note: '当前题库集的答题表现' }
    ],
    [currentStats]
  )

  const featureCards = useMemo(
    () => [
      {
        meta: 'Import',
        title: 'TXT / Word / PDF 一键导入',
        text: browserOnly ? '在浏览器里提取文档中的题目，无需上传原文件。导入结果只进入当前题库集。' :
          '选择目标题库集后导入，避免不同内容混在一起。'
      },
      {
        meta: 'Space',
        title: browserOnly ? '每个题库集单独续做' : '账号下再分题库集',
        text: browserOnly ? '切换题库集或关闭网页，不会清空当前轮次。下次在同一个浏览器打开就能继续。' :
          '同一账号里可以拆分多个题库集，错题和练习记录都单独保存。'
      },
      {
        meta: 'Practice',
        title: '选择即答，答对自动推进',
        text: '单选、多选、判断题都改成直接点选。答对自动切题，答错保留当前题目方便继续复盘。'
      },
      {
        meta: 'Insight',
        title: '错题与统计始终可见',
        text: '查看练习统计、当前队列和错题记录，方便继续练习或集中复习。'
      }
    ],
    [browserOnly]
  )

  const workflowSteps = useMemo(
    () => [
      browserOnly ? '选好浏览器内的空间与题库集。' : '先切换到正确的账号与题库集。',
      '导入 txt / docx / pdf，系统自动提取题目。',
      '开始练习，答对自动下一题。',
      '答错后查看反馈，随时打开错题区复习。'
    ],
    [browserOnly]
  )

  async function syncWorkspace(nextBootstrap = null, requestedFilters, shouldReset = !browserOnly) {
    const data = nextBootstrap || (await loadBootstrap())
    setBootstrap(data)
    const nextFilters = requestedFilters || (browserOnly ? data.practiceFilters || defaultFilters : filters)
    if (browserOnly) setFilters(nextFilters)

    const librarySetId = data.currentLibrarySet?.id
    const [practiceData, questionData] = await Promise.all([
      loadPractice({
        subject: nextFilters.subject,
        chapter: nextFilters.chapter,
        tag: nextFilters.tag,
        library_set_id: librarySetId,
        reset: shouldReset ? 1 : undefined,
        session_id: shouldReset || browserOnly ? '' : practiceSession?.sessionId
      }),
      loadQuestions({
        subject: nextFilters.subject,
        chapter: nextFilters.chapter,
        tag: nextFilters.tag,
        library_set_id: librarySetId,
        limit: browserOnly ? 6 : 60
      })
    ])

    setPractice(practiceData)
    setQuestions(questionData.items || [])
    if (browserOnly) setQuestionIds(questionData.ids)
    setSelectedAnswer(browserOnly && practiceData.result?.isCorrect === false ? practiceData.feedback.answer.split(',') : [])
    setError('')
    setNotice('')
    return { bootstrap: data, practice: practiceData, questions: questionData }
  }

  useEffect(() => {
    let mounted = true

    ;(async () => {
      try {
        setLoading(true)
        await syncWorkspace(initialBootstrap)
      } catch (err) {
        if (!mounted) return
        setError(err.message || '加载失败')
      } finally {
        if (mounted) setLoading(false)
      }
    })()

    return () => {
      mounted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleApplyFilters(event) {
    event.preventDefault()
    if (!bootstrap) return
    setBusy(true)
    try {
      await syncWorkspace(bootstrap, filters, true)
    } catch (err) {
      setError(err.message || '筛选失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleSwitchAccount(accountId) {
    if (!accountId) return
    setBusy(true)
    try {
      const data = await switchAccount({ account_id: accountId })
      await syncWorkspace(data)
      setNotice(`已切换到${browserOnly ? '空间' : '账号'}：${data.currentAccount?.label || accountId}`)
    } catch (err) {
      setError(err.message || '切换账号失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleSwitchLibrary(librarySetId) {
    if (!librarySetId) return
    setBusy(true)
    try {
      const data = await switchLibrarySet({ library_set_id: librarySetId })
      await syncWorkspace(data)
      setNotice(`已切换到题库集：${data.currentLibrarySet?.label || librarySetId}`)
    } catch (err) {
      setError(err.message || '切换题库集失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateAccount(event) {
    event.preventDefault()
    if (!accountName.trim()) return
    setBusy(true)
    try {
      const data = await createAccount({
        username: accountName.trim(),
        ...(browserOnly ? {} : { password: accountPassword.trim() || '123456' })
      })
      await syncWorkspace(data)
      setAccountName('')
      setAccountPassword('')
      setNotice(`已创建${browserOnly ? '本地空间' : '账号'}：${data.currentAccount?.label || accountName.trim()}`)
    } catch (err) {
      setError(err.message || '创建账号失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleCreateLibrary(event) {
    event.preventDefault()
    if (!libraryName.trim()) return
    setBusy(true)
    try {
      const data = await createLibrarySet({ name: libraryName.trim() })
      await syncWorkspace(data)
      setLibraryName('')
      setNotice(`已创建题库集：${data.currentLibrarySet?.label || libraryName.trim()}`)
    } catch (err) {
      setError(err.message || '创建题库集失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleImport(event) {
    event.preventDefault()
    if (!importFile || !bootstrap) return
    const form = event.currentTarget
    setBusy(true)
    try {
      const formData = new FormData()
      formData.append('file', importFile)
      formData.append('account_id', currentAccount?.id || '')
      formData.append('library_set_id', currentLibrarySet?.id || '')
      const result = await importQuestions(formData)
      await syncWorkspace(result.bootstrap)
      setImportFile(null)
      form.reset()
      if (result.importedCount) showPractice()
      const skipped = result.skipped ? `；跳过 ${result.skipped} 道缺少有效答案或选项的题` : ''
      const duplicates = result.duplicates ? `；忽略 ${result.duplicates} 道重复题` : ''
      setNotice(`已导入 ${result.importedCount} 道题，目标题库集：${result.librarySet?.label || ''}${skipped}${duplicates}`)
    } catch (err) {
      setError(err.message || '导入失败')
    } finally {
      setBusy(false)
    }
  }

  function updateSelectedAnswer(letter) {
    if (!practiceQuestion) return
    if (practiceQuestion.questionType === 'multiple_choice') {
      setSelectedAnswer(prev => (prev.includes(letter) ? prev.filter(item => item !== letter) : [...prev, letter]))
      return
    }
    setSelectedAnswer([letter])
  }

  function selectedValue() {
    return selectedAnswer.join(',')
  }

  async function handleSubmitAnswer(event) {
    event.preventDefault()
    if (!practiceQuestion || !practiceSession || reviewing || (browserOnly && practice?.result?.isCorrect === false)) return
    if (!selectedAnswer.length) {
      setNotice('请先选择一个答案再提交')
      return
    }
    setBusy(true)
    try {
      const result = await submitPractice({
        session_id: practiceSession.sessionId,
        question_id: practiceQuestion.id,
        user_answer: selectedValue(),
        subject: practiceSession.subject,
        chapter: practiceSession.chapter,
        tag: practiceSession.tag,
        library_set_id: practiceSession.librarySetId
      })
      setPractice(result)
      if (result.result?.isCorrect) {
        setSelectedAnswer([])
        showPractice()
        setNotice(result.session?.finished ? '答对了，本轮已完成' : '答对了，已经自动切到下一题')
      } else {
        setNotice('答错了，题目已保留，点击下一题继续')
        requestAnimationFrame(() => document.querySelector('.feedback')?.scrollIntoView({ block: 'nearest' }))
      }
    } catch (err) {
      setError(err.message || '提交失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleNext() {
    if (!practiceSession || practice?.result?.isCorrect !== false) return
    setBusy(true)
    try {
      const result = await nextPractice({
        session_id: practiceSession.sessionId,
        ...(browserOnly ? { question_id: practiceQuestion?.id } : {}),
        subject: practiceSession.subject,
        chapter: practiceSession.chapter,
        tag: practiceSession.tag,
        library_set_id: practiceSession.librarySetId
      })
      setPractice(result)
      setSelectedAnswer([])
      setNotice(result.session?.finished ? '本轮已完成' : '已进入下一题')
      showPractice()
    } catch (err) {
      setError(err.message || '下一题失败')
    } finally {
      setBusy(false)
    }
  }

  function showPractice() {
    requestAnimationFrame(() => document.getElementById('practice-stage')?.scrollIntoView())
  }

  async function jumpToQuestion(questionId) {
    if (!practiceSession) return
    setBusy(true)
    try {
      const result = await loadPractice({
        session_id: practiceSession.sessionId,
        question_id: questionId,
        subject: practiceSession.subject,
        chapter: practiceSession.chapter,
        tag: practiceSession.tag,
        library_set_id: practiceSession.librarySetId
      })
      setPractice(result)
      setSelectedAnswer([])
      setNotice(browserOnly ? `正在回看第 ${questionId} 题，本轮进度不变` : `已跳转到题号 #${questionId}`)
      showPractice()
    } catch (err) {
      setError(err.message || '跳转失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleResumeRound() {
    setBusy(true)
    try {
      const result = await loadPractice({ library_set_id: currentLibrarySet?.id, session_id: practiceSession?.sessionId })
      setPractice(result)
      setSelectedAnswer(result.feedback?.isCorrect === false ? result.feedback.answer.split(',') : [])
      setNotice('已返回本轮练习')
      showPractice()
      setError('')
    } catch (err) {
      setError(err.message || '未能恢复本轮练习')
    } finally {
      setBusy(false)
    }
  }

  async function handleExportBackup() {
    setBusy(true)
    try {
      const json = await exportBrowserBackup()
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `tiku-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 5000)
      setError('')
      setNotice('已导出全部本地题库和练习进度')
    } catch (err) {
      setError(err.message || '导出失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleRestoreBackup(event) {
    event.preventDefault()
    if (!backupFile || !replaceBackup) return
    const form = event.currentTarget
    setBusy(true)
    try {
      const data = await restoreBrowserBackup(backupFile)
      await syncWorkspace(data)
      setBackupFile(null)
      setReplaceBackup(false)
      form.reset()
      setNotice('备份已恢复，题库与练习进度已更新')
    } catch (err) {
      setError(err.message || '恢复失败')
    } finally {
      setBusy(false)
    }
  }

  const statsChips = [
    { label: '题库', value: currentStats.totalQuestions ?? 0 },
    { label: '错题', value: currentStats.wrongQuestions ?? 0 },
    { label: '练习', value: currentStats.practiceRecords ?? 0 },
    { label: '正确率', value: `${currentStats.accuracy ?? 0}%` }
  ]

  const currentOptions =
    practiceQuestion?.questionType === 'judgement'
      ? [
          { letter: '对', label: '正确' },
          { letter: '错', label: '错误' }
        ]
      : (practiceQuestion?.options || []).map((option, index) => ({
          letter: letterFor(index),
          label: stripOptionLabel(option)
        }))

  const feedback = practice?.feedback
  const feedbackTone = feedback?.isCorrect ? 'good' : feedback?.isCorrect === false ? 'bad' : 'blue'
  const canContinue = Boolean(!reviewing && practiceSession && !practiceSession.finished && practice?.result?.isCorrect === false)

  async function handleLogout() {
    setBusy(true)
    try {
      await onLogout()
    } catch (err) {
      setError(err.message || '退出失败，请重试')
      setBusy(false)
    }
  }

  if (loading) return <Loading />

  return (
    <div className="app-shell">
      <div className="app-aurora app-aurora--one" />
      <div className="app-aurora app-aurora--two" />
      <div className="app-grid" />

      <CardNav
        ctaLabel={currentStats.totalQuestions ? '选择题目' : '导入题目'}
        onCtaClick={() => {
          if (busy) return
          if (questionIds.length) setPicking(true)
          else document.getElementById(currentStats.totalQuestions ? 'library-panel' : 'import-panel')?.scrollIntoView()
        }}
        items={cardNavItems}
        baseColor="rgba(255,255,255,0.82)"
        menuColor="#0b5e8c"
        buttonBgColor="#55b7ff"
        buttonTextColor="#fff"
      />

      <StudyNavigation />
      {syncOpen && <DeviceSync account={currentAccount} onRefresh={syncWorkspace} onClose={() => setSyncOpen(false)} />}
      {picking && <QuestionPicker ids={questionIds} currentId={practiceQuestion?.id}
        onPick={jumpToQuestion} onClose={() => setPicking(false)} />}

      <main className="content">
        <section className="hero" id="hero">
          <div className="hero__copy">
            <div className="eyebrow">{browserOnly ? '浏览器题库 · 进度自动保存' : hosted ? '在线题库 · 蓝色极光学习舱' : 'React + Vite · 蓝色极光学习舱'}</div>
            <h1>
              <ShinyText text="tiku" speed={2.6} spread={118} color="#1b689a" shineColor="#80cef8" />
            </h1>
            <p>
              {browserOnly ? '在浏览器里把文档变成题库。刷到哪儿就存到哪儿，回来继续练；原文件不会上传。' :
                hosted ? '导入资料，建立个人题库。登录后可在线练习、回看错题和查看历史统计。' :
                '先选账号与题库集，再导入题目。练习、错题和统计都在同一个工作台。'}
            </p>

            <div className="hero__actions">
              <GlassButton onClick={() => document.getElementById('practice-stage')?.scrollIntoView()}>
                立即练习
              </GlassButton>
              <GlassButton onClick={() => document.getElementById('settings-account')?.scrollIntoView()}>
                题库设置
              </GlassButton>
              <GlassButton onClick={() => document.getElementById('import-panel')?.scrollIntoView()}>
                导入题目
              </GlassButton>
            </div>

            <div className="hero__note">答对自动跳题，答错保留当前题目和正确答案。</div>

            <div className="hero__chips">
              <Pill tone="cyan">浅蓝主调</Pill>
              <Pill tone="violet">霓虹玻璃</Pill>
              <Pill tone="green">磁吸交互</Pill>
            </div>
          </div>

          <div className="hero__visual">
            <HeroBackdrop className="hero__backdrop" />
            <div className="hero__flare hero__flare--one" />
            <div className="hero__flare hero__flare--two" />
            <div className="hero__flare hero__flare--three" />

            <GlassSurface style={{ blockSize: '100%', borderRadius: 'inherit' }} backgroundOpacity={0.18} className="hero__glass">
              <div className="hero__glass-inner">
                <div className="hero__glass-head">
                  <div>
                    <div className="hero__glass-label">Live Study Surface</div>
                    <strong>{currentLibrarySet?.label || '默认题库集'}</strong>
                  </div>
                  <Pill tone="cyan">{currentAccount?.label || '默认账号'}</Pill>
                  {browserOnly && <button type="button" className="workspace-link" disabled={busy}
                    onClick={() => setSyncOpen(true)}>同步题库</button>}
                </div>

                <div className="hero__stats">
                  {heroStats.map(chip => (
                    <div className="stat-card" key={chip.label}>
                      <span>{chip.label}</span>
                      <strong>{chip.value}</strong>
                      <small>{chip.note}</small>
                    </div>
                  ))}
                </div>

                <div className="hero__summary">
                  <div className="summary-line">
                    <span>当前账号</span>
                    <strong>{currentAccount?.label || '默认空间'}</strong>
                  </div>
                  <div className="summary-line">
                    <span>当前题库集</span>
                    <strong>{currentLibrarySet?.label || '默认题库集'}</strong>
                  </div>
                </div>

                <div className="hero__signals">
                  <div className="hero__signal hero__signal--cyan">
                    <span>导入</span>
                    <strong>TXT / Word / PDF</strong>
                    <small>自动提取并分组入库</small>
                  </div>
                  <div className="hero__signal hero__signal--violet">
                    <span>练习</span>
                    <strong>答对自动推进</strong>
                    <small>答错保留当前题目</small>
                  </div>
                  <div className="hero__signal hero__signal--pink">
                    <span>错题</span>
                    <strong>独立回看</strong>
                    <small>每个题库集单独记录</small>
                  </div>
                </div>
              </div>
            </GlassSurface>
          </div>
        </section>

        <section className="ticker" aria-label="功能亮点">
          <div className="ticker__track">
            {featureCards.map(item => (
              <span className="ticker__item" key={item.meta}>
                {item.meta} · {item.title}
              </span>
            ))}
          </div>
        </section>

        <section className="feature-grid" id="feature-grid">
          {featureCards.map(card => (
            <GlassSurface key={card.title} style={{ borderRadius: 'var(--page-radius)' }} backgroundOpacity={0.12} className="feature-card">
              <div className="feature-card__inner">
                <span className="feature-card__meta">{card.meta}</span>
                <h2>{card.title}</h2>
                <p>{card.text}</p>
              </div>
            </GlassSurface>
          ))}
        </section>

        <section className="workflow-strip">
          <GlassSurface style={{ borderRadius: 'var(--page-radius)' }} backgroundOpacity={0.16} className="workflow-card">
            <div className="workflow-card__inner">
              <div className="workflow-card__head">
                <div>
                  <div className="panel__eyebrow">Workflow</div>
                  <h2>把导入、校对和练习串成一条更流畅的路径</h2>
                </div>
                <Pill tone="cyan">本地离线</Pill>
              </div>
              <div className="workflow-list">
                {workflowSteps.map((step, index) => (
                  <div className="workflow-item" key={step}>
                    <span className="workflow-item__index">0{index + 1}</span>
                    <span className="workflow-item__text">{step}</span>
                  </div>
                ))}
              </div>
            </div>
          </GlassSurface>
        </section>

        {error || notice ? (
          <div className="toast-row">
            {error ? <div className="toast toast--error" role="alert">{error}</div> : null}
            {notice ? <div className="toast toast--good" role="status">{notice}</div> : null}
          </div>
        ) : null}

        <section className="workspace" id="practice-stage" aria-label="题库工作台">
          <div className="workspace__practice">
            <Panel title="沉浸式答题舱" subtitle="Practice Stage" className="practice-panel">
              <div className="question-shell">
                <div className="question-meta">
                  <Pill>{practiceSession?.total ? `#${Math.min(practiceSession.currentIndex + 1, practiceSession.total)}/${practiceSession.total}` : '未开始'}</Pill>
                  {practiceSession?.subject && <Pill tone="cyan">{practiceSession.subject}</Pill>}
                  {practiceSession?.tag && <Pill tone="violet">{practiceSession.tag}</Pill>}
                  {Boolean(practiceSession?.total) && (
                    <Pill tone="green">{practiceSession.finished ? '已完成' : `正确率 ${practiceSession.accuracy}%`}</Pill>
                  )}
                  {browserOnly && Boolean(currentStats.totalQuestions) && (
                    <button type="button" className="workspace-link" onClick={handleApplyFilters} disabled={busy}>开始新一轮</button>
                  )}
                </div>

                {Boolean(practiceSession?.total) && (
                  <progress className="round-progress" aria-label="本轮进度" value={practiceSession.currentIndex} max={practiceSession.total} />
                )}
                <GlassSurface style={{ borderRadius: 'var(--inset-radius)' }} backgroundOpacity={0.12} className="question-surface">
                  <div className="question-card">
                    {practiceQuestion ? (
                      <>
                        <div className="question-card__head">
                          <div className="question-card__meta">
                            <div className="question-card__id">{reviewing ? '回看' : '题号'} #{practiceQuestion.id}</div>
                            <Pill>{({ single_choice: '单选', multiple_choice: '多选', judgement: '判断' })[practiceQuestion.questionType] || practiceQuestion.questionType}</Pill>
                            {practiceQuestion.subject && <Pill tone="cyan">{practiceQuestion.subject}</Pill>}
                            {practiceQuestion.chapter && <Pill tone="violet">{practiceQuestion.chapter}</Pill>}
                          </div>
                          <h3>{practiceQuestion.stem}</h3>
                        </div>

                        <div className="options-grid">
                          {currentOptions.map(option => {
                            const selected =
                              practiceQuestion.questionType === 'multiple_choice'
                                ? selectedAnswer.includes(option.letter)
                                : selectedAnswer[0] === option.letter
                            return (
                              <button
                                key={option.letter}
                                type="button"
                                className={`option-card ${selected ? 'option-card--selected' : ''}`}
                                onClick={() => updateSelectedAnswer(option.letter)}
                                aria-pressed={selected}
                                disabled={busy || reviewing || (browserOnly && canContinue)}
                              >
                                <span className="option-card__letter">{option.letter}</span>
                                <span className="option-card__label">{option.label}</span>
                              </button>
                            )
                          })}
                        </div>

                        <div className="question-card__actions">
                          {reviewing ? (
                            <GlassButton onClick={handleResumeRound} disabled={busy}>返回本轮练习</GlassButton>
                          ) : (
                            <GlassButton onClick={handleSubmitAnswer} disabled={busy || !selectedAnswer.length || (browserOnly && canContinue)}>
                              提交答案
                            </GlassButton>
                          )}
                          {canContinue ? (
                            <GlassButton onClick={handleNext} disabled={busy}>
                              下一题
                            </GlassButton>
                          ) : null}
                        </div>

                        {feedback ? (
                          <div className={`feedback feedback--${feedbackTone}`} role="status">
                            <strong>{feedback.message}</strong>
                            <span>你的答案：{feedback.answer || '未填写'}</span>
                            <span>正确答案：{feedback.correctAnswer || '未知'}</span>
                            {feedback.explanation && <span>解析：{feedback.explanation}</span>}
                          </div>
                        ) : null}

                        {reviewing && (
                          <details className="review-answer">
                            <summary>查看答案与解析</summary>
                            <p>正确答案：{practiceQuestion.answer}</p>
                            {practiceQuestion.explanation && <p>解析：{practiceQuestion.explanation}</p>}
                          </details>
                        )}
                      </>
                    ) : (
                      <div className="empty-state">
                        {practiceSession?.finished && practiceSession.total > 0 ? (
                          <>
                            <div className="empty-state__title">本轮已完成</div>
                            <p>答对 {practiceSession.correct} / {practiceSession.answered} 道，正确率 {practiceSession.accuracy}%。</p>
                          </>
                        ) : (
                          <>
                            <div className="empty-state__title">当前没有可练习题目</div>
                            <p>先<a href="#import-panel">导入题目</a>，或<a href="#library-panel">调整筛选</a>后再开始。</p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </GlassSurface>
              </div>
            </Panel>

            <aside className="workspace__side" aria-label="练习概况">
              <Panel title="当前上下文" subtitle="Workspace" className="panel--compact">
                <div className="context-grid">
                  <div className="context-card">
                    <span>{browserOnly ? '本地空间' : '账号'}</span>
                    <strong>{currentAccount?.label || '未选择'}</strong>
                  </div>
                  <div className="context-card">
                    <span>题库集</span>
                    <strong>{currentLibrarySet?.label || '未选择'}</strong>
                  </div>
                  <div className="context-card">
                    <span>当前题量</span>
                    <strong>{currentStats.totalQuestions ?? 0}</strong>
                  </div>
                  <div className="context-card">
                    <span>错题数</span>
                    <strong>{currentStats.wrongQuestions ?? 0}</strong>
                  </div>
                </div>
              </Panel>

              <Panel title="当前队列" subtitle="Queue" className="panel--compact">
                <div className="mini-list mini-list--scroll" role="group" tabIndex={queue.length ? 0 : undefined} aria-label="当前队列">
                  {queue.length ? (
                    queue.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        className={`mini-item ${item.active ? 'queue-item--active' : ''}`}
                        onClick={() => jumpToQuestion(item.id)}
                        disabled={busy}
                      >
                        <span className="mini-item__title">{item.active ? '当前题目' : `#${item.id}`}</span>
                        <span className="mini-item__text">{item.preview}</span>
                      </button>
                    ))
                  ) : (
                    <div className="empty-inline">切换练习后，这里会显示当前队列。</div>
                  )}
                </div>
              </Panel>
            </aside>
          </div>

          <section className="workspace__tools" aria-label="题库管理与复习">
            {hosted ? (
              <Panel title="在线账号" subtitle="Account" className="panel--compact" id="settings-account">
                <GlassButton onClick={handleLogout} disabled={busy}>退出登录</GlassButton>
              </Panel>
            ) : (
              <Panel title={browserOnly ? '本地空间' : '切换账号'} subtitle={browserOnly ? 'Local Profiles' : 'Account'} className="panel--compact" id="settings-account">
                {browserOnly && <p className="field-hint">空间只用于整理这个浏览器里的题库，不需要密码，也不是云账号。</p>}
                <GlassSelect
                  label={browserOnly ? '已有空间' : '已有账号'}
                  value={currentAccount?.id || ''}
                  placeholder={browserOnly ? '请选择本地空间' : '请选择账号'}
                  disabled={busy}
                  onChange={handleSwitchAccount}
                  options={(bootstrap?.accounts || []).map(account => ({
                    value: account.id,
                    label: account.label || `账号 ${account.id}`,
                    meta: browserOnly ? '本浏览器' : account.username === 'default' ? '默认空间' : '本地账号'
                  }))}
                />
                <form id="account-create" className="stack-form" onSubmit={handleCreateAccount}>
                  <input
                    className="field"
                    placeholder={browserOnly ? '新空间名称' : '新账号名称'}
                    value={accountName}
                    onChange={event => setAccountName(event.target.value)}
                  />
                  {!browserOnly && <input
                    className="field"
                    placeholder="密码"
                    type="password"
                    value={accountPassword}
                    onChange={event => setAccountPassword(event.target.value)}
                  />}
                  <GlassButton type="submit" disabled={busy || !accountName.trim()}>
                    {browserOnly ? '新建本地空间' : '新建账号'}
                  </GlassButton>
                </form>
              </Panel>
            )}

            <Panel title="切换题库集" subtitle="Library Set" className="panel--compact" id="settings-library">
              {browserOnly && <GlassButton onClick={() => setSyncOpen(true)} disabled={busy}>同步手机与电脑</GlassButton>}
              <GlassSelect
                label="当前题库集"
                value={currentLibrarySet?.id || ''}
                placeholder="请选择题库集"
                disabled={busy}
                onChange={handleSwitchLibrary}
                options={(bootstrap?.librarySets || []).map(set => ({
                  value: set.id,
                  label: set.label || `题库集 ${set.id}`,
                  meta: set.isDefault ? '默认题库集' : '当前账号空间'
                }))}
              />
              <form id="library-create" className="stack-form" onSubmit={handleCreateLibrary}>
                <input
                  className="field"
                  placeholder="新题库集名称"
                  value={libraryName}
                  onChange={event => setLibraryName(event.target.value)}
                />
                <GlassButton type="submit" disabled={busy || !libraryName.trim()}>
                  新建题库集
                </GlassButton>
              </form>
            </Panel>

            <Panel title="导入题目" subtitle="Import" className="panel--compact" id="import-panel">
              <form className="stack-form" onSubmit={handleImport}>
                <div className="field-hint">支持 txt / docx / 文本型 PDF，导入目标为当前题库集。{browserOnly ? '原文件不会上传，单个文件最多 12 MB。' : hosted ? '单次上传不超过 8 MB。' : ''}</div>
                <input
                  className="field"
                  type="file"
                  accept=".txt,.docx,.pdf"
                  onChange={event => setImportFile(event.target.files?.[0] || null)}
                />
                <GlassButton type="submit" disabled={busy || !importFile}>
                  开始导入
                </GlassButton>
              </form>
            </Panel>

            {browserOnly && (
              <Panel title="进度与备份" subtitle="Browser Storage" className="panel--compact" id="backup-panel">
                <p className="field-hint">题库、作答和当前轮次保存在此浏览器。换手机、换浏览器或清除网站数据之前，请先导出备份。</p>
                <GlassButton onClick={handleExportBackup} disabled={busy}>导出题库和进度</GlassButton>
                <form className="stack-form backup-form" onSubmit={handleRestoreBackup}>
                  <label className="backup-file">
                    选择备份文件
                    <input className="field" type="file" accept=".json,application/json" disabled={busy}
                      onChange={event => { setBackupFile(event.target.files?.[0] || null); setReplaceBackup(false) }} />
                  </label>
                  {backupFile && (
                    <label className="backup-confirm">
                      <input type="checkbox" checked={replaceBackup} onChange={event => setReplaceBackup(event.target.checked)} />
                      <span>我确认用此备份替换浏览器内所有题库与进度。</span>
                    </label>
                  )}
                  <GlassButton type="submit" disabled={busy || !backupFile || !replaceBackup}>从备份恢复</GlassButton>
                </form>
              </Panel>
            )}

            <Panel title="筛选与浏览" subtitle="Library" className="panel--compact" id="library-panel">
              <form className="filters-grid" onSubmit={handleApplyFilters}>
                <input
                  className="field"
                  placeholder="科目"
                  value={filters.subject}
                  onChange={event => setFilters(prev => ({ ...prev, subject: event.target.value }))}
                />
                <input
                  className="field"
                  placeholder="章节"
                  value={filters.chapter}
                  onChange={event => setFilters(prev => ({ ...prev, chapter: event.target.value }))}
                />
                <input
                  className="field"
                  placeholder="标签"
                  value={filters.tag}
                  onChange={event => setFilters(prev => ({ ...prev, tag: event.target.value }))}
                />
                <GlassButton type="submit" disabled={busy}>
                  应用筛选
                </GlassButton>
              </form>
              <div className="mini-list mini-list--scroll" role="group" tabIndex={questions?.length ? 0 : undefined} aria-label="题目列表">
                {questions.map(question => (
                  <button key={question.id} type="button" className="mini-item" onClick={() => jumpToQuestion(question.id)} disabled={busy}>
                    <span className="mini-item__title">#{question.id}</span>
                    <span className="mini-item__text">{question.preview}</span>
                  </button>
                ))}
              </div>
              {questionIds.length > questions.length && (
                <button type="button" className="workspace-link" onClick={() => setPicking(true)} disabled={busy}>
                  选择题目 · 全部 {questionIds.length} 题
                </button>
              )}
            </Panel>

            <Panel title="错题回看" subtitle="Wrong Questions" className="panel--compact" id="wrong-panel">
              <div className="mini-list mini-list--scroll" role="group" tabIndex={wrongQuestions.length ? 0 : undefined} aria-label="错题列表">
                {wrongQuestions.length ? (
                  wrongQuestions.map(question => (
                    <button key={question.id} type="button" className="mini-item" onClick={() => jumpToQuestion(question.id)} disabled={busy}>
                      <span className="mini-item__title">#{question.id}</span>
                      <span className="mini-item__text">{question.preview}</span>
                    </button>
                  ))
                ) : (
                  <div className="empty-inline">当前还没有错题记录，继续练习后这里会自动出现。</div>
                )}
              </div>
            </Panel>

          </section>
        </section>
      </main>
    </div>
  )
}

export default App
