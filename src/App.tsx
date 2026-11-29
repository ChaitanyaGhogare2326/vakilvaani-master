import { Component, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useT } from './i18n'
import { clearPersonalData, daysLeftNow, discardUnsyncedAccountEditsAndReload, forgetClosedAccount, getLegacyCacheForExport, getState, getSyncStatus, hydrateUserWorkspace, removeReviewedLegacyCache, retryCloudSync, setState, subscribeSyncStatus, switchLocalAccount, useStore } from './store'
import type { Lang } from './lib/text'
import { aiAvailable } from './lib/ai'
import { reminderCandidates } from './lib/reminders'
import { authConfigured, clearLocalAuthSession, demoModeAllowed, getAccessToken, getAuthSession, getMyProfile, isApprovedProfile, signOutAccount, supabase, type AccountRole, type UserProfile } from './lib/auth'
import { ChecklistScreen, DocumentScreen, ResetLink, SendScreen, SpeakScreen } from './pages/Citizen'
import { CalendarScreen, InboxScreen, MatterScreen, MattersScreen } from './pages/Advocate'
import Welcome from './Welcome'

/** The citizen's four steps as a progress tracker: done steps get a tick, the current one is highlighted. */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

type StepErrorBoundaryProps = { lang: Lang; children: ReactNode }
type StepErrorBoundaryState = { failed: boolean }

class StepErrorBoundary extends Component<StepErrorBoundaryProps, StepErrorBoundaryState> {
  state: StepErrorBoundaryState = { failed: false }
  static getDerivedStateFromError(): StepErrorBoundaryState { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    const copy = {
      en: { title: 'This screen could not open', body: 'Your saved information is still here. Return to the first step and try again.', home: 'Back to citizen home' },
      hi: { title: 'यह स्क्रीन नहीं खुली', body: 'आपकी सहेजी जानकारी यहीं है। पहले चरण पर लौटकर फिर कोशिश करें।', home: 'नागरिक होम पर जाएँ' },
      mr: { title: 'हे पान उघडता आले नाही', body: 'तुमची जतन केलेली माहिती इथेच आहे. पहिल्या टप्प्यावर जाऊन पुन्हा प्रयत्न करा.', home: 'नागरिक मुख्य पानावर जा' },
    }[this.props.lang]
    return <section className="card" role="alert"><h1>{copy.title}</h1><p>{copy.body}</p><NavLink className="btn primary" to="/citizen">{copy.home}</NavLink></section>
  }
}

function Journey() {
  const { t } = useT()
  const location = useLocation()
  const draft = useStore((s) => s.draft)
  const sent = useStore((s) => s.briefs.length > 0)
  const steps: Array<[string, 'voice' | 'document' | 'check' | 'send', string, boolean]> = [
    ['/citizen', 'voice', t('navSpeak'), draft.confirmed],
    ['/citizen/document', 'document', t('navDoc'), draft.docs.length > 0],
    ['/citizen/checklist', 'check', t('navChecklist'), Object.values(draft.ticks).some(Boolean)],
    ['/citizen/send', 'send', t('navSend'), sent],
  ]
  const activeIndex = Math.max(0, steps.findIndex(([to]) => location.pathname === to))
  const progress = ((activeIndex + 1) / steps.length) * 100
  return (
    <nav className="journey" aria-label="Citizen steps">
      <div className="journey-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
      <div className="journey-steps">
        {steps.map(([to, icon, label, done], i) => (
          <NavLink key={to} to={to} end className={({ isActive }) => [done ? 'done' : '', isActive ? 'current' : ''].filter(Boolean).join(' ')}>
            <span className="dot" aria-hidden="true">
              {done ? <svg viewBox="0 0 20 20"><path d="m4 10 4 4 8-8" /></svg> : <JourneyIcon icon={icon} />}
            </span>
            <span className="label">{label}</span>
            <span className="journey-number">0{i + 1}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function JourneyIcon({ icon }: { icon: 'voice' | 'document' | 'check' | 'send' }) {
  if (icon === 'voice') return <svg viewBox="0 0 20 20"><rect x="7" y="2.5" width="6" height="10" rx="3"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v3M7 18h6" /></svg>
  if (icon === 'document') return <svg viewBox="0 0 20 20"><path d="M5 2.5h7l4 4v11H5zM12 2.5v4h4M8 11h5M8 14h5" /></svg>
  if (icon === 'check') return <svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="4"/><path d="m6.5 10 2.2 2.2 4.8-5" /></svg>
  return <svg viewBox="0 0 20 20"><path d="M2.5 4.5h15v11h-15zM3 5l7 6 7-6" /></svg>
}

function ReminderSettings() {
  const { t } = useT()
  const enabled = useStore((s) => s.remindersEnabled)
  const [, setPermissionChecked] = useState(false)
  const supported = typeof window !== 'undefined' && 'Notification' in window
  const denied = supported && Notification.permission === 'denied'
  const enable = async () => {
    if (!supported) return
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
    if (permission === 'granted') setState((s) => ({ ...s, remindersEnabled: true }))
    setPermissionChecked((value) => !value)
  }
  return (
    <div className="reminder-settings">
      <div><b>{t('remindersTitle')}</b><p className="muted small">{t('remindersHelp')}</p></div>
      {supported ? <button className="btn ghost small" onClick={() => enabled ? setState((s) => ({ ...s, remindersEnabled: false })) : void enable()}>{enabled ? t('remindersDisable') : t('remindersEnable')}</button> : <span className="muted small">{t('remindersUnsupported')}</span>}
      {denied && <span className="muted small">{t('remindersDenied')}</span>}
      {enabled && <span className="ok-text small" role="status">{t('remindersEnabled')}</span>}
    </div>
  )
}

function PrivacyControls({ onClear }: { onClear: () => void }) {
  const { t } = useT()
  const [clearError, setClearError] = useState(false)
  const [closeError, setCloseError] = useState(false)
  const [closingAccount, setClosingAccount] = useState(false)
  const exportData = async () => {
    const state = getState()
    const legacyDeviceCopy = getLegacyCacheForExport()
    let profile: unknown = null
    if (authConfigured) {
      try {
        const { id, display_name, requested_role, role, verification_status } = await getMyProfile()
        profile = { id, display_name, requested_role, role, verification_status }
      } catch { /* workspace export remains available if profile lookup fails */ }
    } else {
      try { profile = JSON.parse(localStorage.getItem('vakilvaani:session') || 'null') } catch { /* omit corrupt profile data */ }
    }
    const payload = {
      product: 'VakilVaani prototype',
      exportedAt: new Date().toISOString(),
      profile,
      language: state.lang,
      citizenName: state.citizenName,
      citizenWorkspace: state.draft,
      ...(legacyDeviceCopy ? { legacyDeviceCopy } : {}),
      briefs: state.briefs,
      matters: state.matters.filter((matter) => !matter.sample),
      hearings: state.hearings.filter((hearing) => !hearing.sample),
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `vakilvaani-data-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const deleteData = async () => {
    if (!window.confirm(t('confirmDataDelete'))) return
    const deleted = await clearPersonalData()
    if (!deleted) { setClearError(true); return }
    try { localStorage.removeItem('vakilvaani:session') } catch { /* session storage may be unavailable */ }
    if (authConfigured) await signOutAccount().catch(() => {})
    onClear()
  }
  const closeAccount = async () => {
    if (!authConfigured || closingAccount || !window.confirm(t('confirmCloseAccount'))) return
    setClosingAccount(true)
    setCloseError(false)
    try {
      const token = await getAccessToken()
      if (!token) throw new Error('No active account session')
      const response = await fetch('/api/close-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirmation: 'DELETE_MY_ACCOUNT' }),
      })
      if (!response.ok) throw new Error('Account closure failed')
      forgetClosedAccount()
      await clearLocalAuthSession().catch(() => {})
      try { localStorage.removeItem('vakilvaani:session') } catch { /* account closure has already succeeded remotely */ }
      onClear()
    } catch {
      setCloseError(true)
    } finally {
      setClosingAccount(false)
    }
  }
  return (
    <div className="privacy-controls">
      <div><b>{t('privacyToolsTitle')}</b><p className="muted small">{t('privacyToolsHelp')}</p>{clearError && <p className="warn small" role="alert">{t('deleteDataFailed')}</p>}{closeError && <p className="warn small" role="alert">{t('closeAccountFailed')}</p>}</div>
      <div className="row"><button className="btn ghost small" onClick={exportData}>{t('exportData')}</button><button className="btn ghost small danger" onClick={deleteData}>{t('deleteData')}</button>{authConfigured && <button className="btn ghost small danger" disabled={closingAccount} onClick={() => void closeAccount()}>{t('closeAccount')}</button>}</div>
    </div>
  )
}

function CloudSyncStatus() {
  const { t } = useT()
  const status = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus)
  if (!authConfigured) return null
  const message = status === 'syncing' ? t('cloudSyncing') : status === 'saved' ? t('cloudSaved') : status === 'error' ? t('cloudError') : status === 'review-cache' ? t('cloudLegacyReview') : status === 'review-session' ? t('cloudSessionReview') : ''
  return <><p className={'small cloud-sync cloud-sync--' + status} role="status">{message}</p>{status === 'error' && <button className="btn ghost small" onClick={() => void retryCloudSync()}>{t('retrySync')}</button>}{status === 'review-session' && <button className="btn ghost small" onClick={() => { if (window.confirm(t('confirmReloadCloud'))) void discardUnsyncedAccountEditsAndReload() }}>{t('reloadCloudCopy')}</button>}{status === 'review-cache' && <button className="btn ghost small" onClick={() => { if (window.confirm(t('confirmRemoveLegacyCache'))) removeReviewedLegacyCache() }}>{t('removeLegacyCache')}</button>}</>
}

function checkDueReminders(lang: Lang, signedIn: boolean) {
  const current = getState()
  if (!signedIn || !current.remindersEnabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const items = reminderCandidates(
    current.draft.docs,
    current.draft.confirmed ? current.draft.summary?.dates ?? null : null,
    current.hearings,
  )
  const due = items.flatMap((item) => {
    const left = daysLeftNow(item.date)
    if (left !== 7 && left !== 1 && left !== 0) return []
    const offset = left === 7 ? '7d' : left === 1 ? '1d' : 'today'
    return [{ ...item, left, key: `${item.id}:${offset}` }]
  }).filter((item) => !current.reminderSent.includes(item.key))
  if (!due.length) return
  const phrases = {
    en: { deadline: ['Deadline in 7 days', 'Deadline tomorrow', 'Deadline today'], hearing: ['Hearing in 7 days', 'Hearing tomorrow', 'Hearing today'] },
    hi: { deadline: ['7 दिन में समय-सीमा', 'कल समय-सीमा', 'आज समय-सीमा'], hearing: ['7 दिन में सुनवाई', 'कल सुनवाई', 'आज सुनवाई'] },
    mr: { deadline: ['७ दिवसांत अंतिम तारीख', 'उद्या अंतिम तारीख', 'आज अंतिम तारीख'], hearing: ['७ दिवसांत सुनावणी', 'उद्या सुनावणी', 'आज सुनावणी'] },
  }[lang]
  const delivered: string[] = []
  for (const item of due) {
    const index = item.left === 7 ? 0 : item.left === 1 ? 1 : 2
    try { new Notification('VakilVaani', { body: phrases[item.kind][index], tag: item.key }); delivered.push(item.key) } catch { /* some installed browsers require service-worker notifications */ }
  }
  if (delivered.length) setState((s) => ({ ...s, reminderSent: [...s.reminderSent, ...delivered].slice(-500) }))
}

const LANGS: Array<[Lang, string]> = [['mr', 'मराठी'], ['hi', 'हिंदी'], ['en', 'English']]

function AccountAccessGate({ state, lang, onRetry, onSignOut }: {
  state: 'checking' | 'unavailable' | 'suspended'
  lang: Lang
  onRetry: () => void
  onSignOut: () => void
}) {
  const copy = {
    en: {
      checking: ['Checking account access', 'Please wait while we confirm this account.'],
      unavailable: ['Account access could not be checked', 'Reconnect to the internet and try again. Your account data stays hidden until access is confirmed.'],
      suspended: ['Account access is paused', 'This account is suspended or no longer approved. Contact the administrator for help.'],
      retry: 'Try again', signOut: 'Log out',
    },
    hi: {
      checking: ['खाते की पहुँच जाँची जा रही है', 'कृपया खाते की पुष्टि होने तक प्रतीक्षा करें।'],
      unavailable: ['खाते की पहुँच की जाँच नहीं हो सकी', 'इंटरनेट से जुड़कर फिर कोशिश करें। पहुँच की पुष्टि होने तक आपका खाता डेटा छिपा रहेगा।'],
      suspended: ['खाते की पहुँच रोक दी गई है', 'यह खाता निलंबित है या इसकी मंज़ूरी नहीं है। मदद के लिए व्यवस्थापक से संपर्क करें।'],
      retry: 'फिर कोशिश करें', signOut: 'लॉग आउट',
    },
    mr: {
      checking: ['खात्याचा प्रवेश तपासत आहोत', 'खात्याची खात्री होईपर्यंत कृपया थांबा.'],
      unavailable: ['खात्याचा प्रवेश तपासता आला नाही', 'इंटरनेटशी जोडून पुन्हा प्रयत्न करा. प्रवेशाची खात्री होईपर्यंत खात्यातील माहिती लपवली जाईल.'],
      suspended: ['खात्याचा प्रवेश थांबवला आहे', 'हे खाते निलंबित आहे किंवा त्याला मंजुरी नाही. मदतीसाठी प्रशासकाशी संपर्क करा.'],
      retry: 'पुन्हा प्रयत्न करा', signOut: 'लॉग आउट',
    },
  }[lang]
  const message = copy[state]
  return (
    <main className="welcome-shell">
      <section className="card account-access-gate" role={state === 'checking' ? 'status' : 'alert'} aria-live="polite">
        <h1>{message[0]}</h1>
        <p>{message[1]}</p>
        {state !== 'suspended' && <button className="btn primary" onClick={onRetry}>{copy.retry}</button>}
        <button className="btn ghost" onClick={onSignOut}>{copy.signOut}</button>
      </section>
    </main>
  )
}

export default function App() {
  const { t, lang } = useT()
  const loc = useLocation()
  const nav = useNavigate()
  const advocate = loc.pathname.startsWith('/advocate')
  const [ai, setAi] = useState(false)
  const [entered, setEntered] = useState(() => {
    if (authConfigured) return false
    try { return !!localStorage.getItem('vakilvaani:session') } catch { return false }
  })
  const [authRole, setAuthRole] = useState<AccountRole | null>(() => {
    if (authConfigured) return null
    try { return (JSON.parse(localStorage.getItem('vakilvaani:session') || 'null')?.role as AccountRole) ?? null } catch { return null }
  })
  const [authReady, setAuthReady] = useState(!authConfigured)
  const [accountAccess, setAccountAccess] = useState<'ready' | 'checking' | 'unavailable' | 'suspended'>('ready')
  const [accountAccessRetry, setAccountAccessRetry] = useState(0)
  const aiOn = useStore((s) => s.aiOptIn)
  useEffect(() => {
    aiAvailable().then(setAi)
  }, [])
  useEffect(() => {
    if (!authConfigured || !supabase || !entered) return
    let live = true
    let checking = false
    const verifyCurrentAccount = async () => {
      if (checking || document.visibilityState === 'hidden') return
      checking = true
      setAccountAccess('checking')
      try {
        const session = await getAuthSession()
        if (!live) return
        if (!session) {
          try { localStorage.removeItem('vakilvaani:session') } catch { /* ignore */ }
          switchLocalAccount(null)
          setAuthRole(null)
          setEntered(false)
          setAccountAccess('ready')
          return
        }
        const profile = await getMyProfile()
        if (!live) return
        if (!isApprovedProfile(profile)) {
          setAuthRole(null)
          setEntered(false)
          setAccountAccess('suspended')
          await clearLocalAuthSession().catch(() => {})
          void signOutAccount().catch(() => {})
          try { localStorage.removeItem('vakilvaani:session') } catch { /* ignore */ }
          switchLocalAccount(null)
          return
        }
        if (profile.role === 'citizen') setState((current) => ({ ...current, citizenName: profile.display_name }))
        if (live) { setAuthRole(profile.role); setAccountAccess('ready') }
      } catch {
        if (live) setAccountAccess('unavailable')
      } finally {
        checking = false
      }
    }
    const recheck = () => { void verifyCurrentAccount() }
    recheck()
    const interval = window.setInterval(recheck, 120_000)
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      live = false
      window.clearInterval(interval)
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [entered, accountAccessRetry])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    if (!authConfigured || !supabase) return
    let live = true
    const initialize = async () => {
      try { localStorage.removeItem('vakilvaani:session') } catch { /* hosted identity is loaded from Supabase */ }
      try {
        const session = await getAuthSession()
        if (session) {
          const profile = await getMyProfile()
          if (isApprovedProfile(profile)) {
            switchLocalAccount(profile.id)
            await hydrateUserWorkspace(profile.id)
            if (profile.role === 'citizen') setState((s) => ({ ...s, citizenName: profile.display_name }))
            if (live) setAuthRole(profile.role)
            if (live) setEntered(true)
          } else {
            await signOutAccount()
            localStorage.removeItem('vakilvaani:session')
          }
        } else {
          localStorage.removeItem('vakilvaani:session')
          switchLocalAccount(null)
        }
      } catch {
        // Fail closed if an authenticated profile cannot be loaded or verified.
        try { localStorage.removeItem('vakilvaani:session') } catch { /* ignore */ }
        switchLocalAccount(null)
      } finally {
        if (live) setAuthReady(true)
      }
    }
    void initialize()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        switchLocalAccount(null)
        try { localStorage.removeItem('vakilvaani:session') } catch { /* ignore */ }
        if (live) setAuthRole(null)
        if (live) setEntered(false)
      }
    })
    return () => { live = false; subscription.unsubscribe() }
  }, [])
  useEffect(() => {
    const run = () => checkDueReminders(lang, entered)
    run()
    const id = window.setInterval(run, 60_000)
    window.addEventListener('focus', run)
    return () => { window.clearInterval(id); window.removeEventListener('focus', run) }
  }, [lang, entered])

  const onEnter = async (profile?: UserProfile) => {
    if (profile) {
      setAuthRole(profile.role)
      switchLocalAccount(profile.id)
      await hydrateUserWorkspace(profile.id)
      if (profile.role === 'citizen') setState((s) => ({ ...s, citizenName: profile.display_name }))
    } else { setAuthRole(null); switchLocalAccount(null) }
    setEntered(true)
  }

  if (!authConfigured && !demoModeAllowed) return <SetupRequired lang={lang} />
  if (!authReady) return <div className="splash-screen"><div className="splash-brandmark"><span>व</span></div><div className="splash-name">Vakil<span>Vaani</span></div><p>{lang === 'en' ? 'Checking your account…' : lang === 'hi' ? 'आपका खाता जाँच रहे हैं…' : 'तुमचे खाते तपासत आहोत…'}</p></div>
  if (authConfigured && (accountAccess === 'suspended' || (entered && accountAccess !== 'ready'))) return <AccountAccessGate state={accountAccess === 'suspended' ? 'suspended' : accountAccess === 'checking' ? 'checking' : 'unavailable'} lang={lang} onRetry={() => setAccountAccessRetry((count) => count + 1)} onSignOut={() => { void clearLocalAuthSession().catch(() => {}); try { localStorage.removeItem('vakilvaani:session') } catch { /* ignore */ } switchLocalAccount(null); setAuthRole(null); setEntered(false); setAccountAccess('ready') }} />
  if (!entered) return <Welcome onEnter={onEnter} />
  if (authConfigured && authRole && authRole === 'citizen' && advocate) return <Navigate to="/citizen" replace />
  if (authConfigured && authRole === 'advocate' && !advocate) return <Navigate to="/advocate" replace />

  return (
    <div className={'app ' + (advocate ? 'app--advocate' : 'app--citizen')}>
      <ScrollToTop />
      <header className="topbar">
        <div className="brand" onClick={() => nav('/citizen')}><span className="brand-mark" aria-hidden>व</span><span>{t('appName')}</span></div>
        <div className="langs" role="group" aria-label="Language">
          {LANGS.map(([code, label]) => (
            <button key={code} className={code === lang ? 'on' : ''} onClick={() => setState((s) => ({ ...s, lang: code }))}>{label}</button>
          ))}
        </div>
        <div className="modes">
          {(!authConfigured || authRole === 'citizen') && <button className={!advocate ? 'on' : ''} onClick={() => nav('/citizen')}><svg className="mode-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.3"/><path d="M5.5 20v-1.2a6.5 6.5 0 0 1 13 0V20z"/></svg>{t('citizen')}</button>}
          {(!authConfigured || authRole === 'advocate') && <button className={advocate ? 'on' : ''} onClick={() => nav('/advocate')}><svg className="mode-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v16M6 7h12M7 7l-3 6h6L7 7zm10 0-3 6h6l-3-6zM8 21h8M9 19h6"/></svg>{t('advocate')}</button>}
          <button onClick={() => { void signOutAccount().catch(() => {}); try { localStorage.removeItem('vakilvaani:session') } catch { /* ignore */ } switchLocalAccount(null); setAuthRole(null); setEntered(false) }}>{lang === 'en' ? 'Log out' : lang === 'hi' ? 'लॉग आउट' : 'लॉग आउट'}</button>
        </div>
      </header>

      <main>
        {!advocate && <Journey />}
        <div key={loc.pathname} className="route-stage">
          <StepErrorBoundary lang={lang}>
          <Routes>
            <Route path="/" element={<Navigate to="/citizen" replace />} />
            <Route path="/citizen" element={<SpeakScreen />} />
            <Route path="/citizen/document" element={<DocumentScreen />} />
            <Route path="/citizen/checklist" element={<ChecklistScreen />} />
            <Route path="/citizen/send" element={<SendScreen />} />
            <Route path="/advocate" element={<InboxScreen />} />
            <Route path="/advocate/calendar" element={<CalendarScreen />} />
            <Route path="/advocate/matters" element={<MattersScreen />} />
            <Route path="/advocate/matter/:id" element={<MatterScreen />} />
            <Route path="*" element={<Navigate to="/citizen" replace />} />
          </Routes>
          </StepErrorBoundary>
        </div>
        <footer>
          <ReminderSettings />
          <PrivacyControls onClear={() => { switchLocalAccount(null); setAuthRole(null); setEntered(false) }} />
          <CloudSyncStatus />
          {ai ? (
            <label className="check small"><input type="checkbox" checked={!!aiOn} onChange={() => setState((s) => ({ ...s, aiOptIn: !s.aiOptIn }))} /><span>{t(authConfigured ? 'aiToggle' : 'aiToggleDemo')}</span></label>
          ) : (
            <span className="muted small">Rule-based mode, works offline · Prototype with sample data</span>
          )}
          <ResetLink />
        </footer>
      </main>

      <nav className={'bottom' + (advocate ? '' : ' hidden')}>
        {advocate ? (
          <>
            <NavLink to="/advocate" end>📥<span>{t('navInbox')}</span></NavLink>
            <NavLink to="/advocate/calendar">📅<span>{t('navCalendar')}</span></NavLink>
            <NavLink to="/advocate/matters">📁<span>{t('navMatters')}</span></NavLink>
          </>
        ) : null}
      </nav>
    </div>
  )
}

function SetupRequired({ lang }: { lang: Lang }) {
  const copy = {
    en: { title: 'Pilot setup is incomplete', body: 'The secure account service is not configured for this deployment. VakilVaani is unavailable until the project administrator connects it. Do not enter case or personal information here.' },
    hi: { title: 'पायलट की तैयारी अधूरी है', body: 'इस ऐप के लिए सुरक्षित खाता सेवा चालू नहीं है। प्रोजेक्ट व्यवस्थापक इसे जोड़ने तक VakilVaani उपलब्ध नहीं है। यहाँ केस या निजी जानकारी न भरें।' },
    mr: { title: 'पायलटची तयारी अपूर्ण आहे', body: 'या ॲपसाठी सुरक्षित खाते सेवा सुरू केलेली नाही. प्रकल्प प्रशासक ती जोडत नाही तोपर्यंत VakilVaani उपलब्ध नाही. येथे केस किंवा वैयक्तिक माहिती भरू नका.' },
  }[lang]
  return <main className="splash-screen" role="alert"><div className="splash-brandmark"><span>व</span></div><div className="splash-name">Vakil<span>Vaani</span></div><h1>{copy.title}</h1><p>{copy.body}</p></main>
}
