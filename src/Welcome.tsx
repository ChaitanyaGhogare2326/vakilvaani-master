import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from './i18n'
import { setState } from './store'
import { authConfigured, demoModeAllowed, getMyProfile, isApprovedProfile, requestPasswordRecovery, setRecoveredPassword, signInAccount, signOutAccount, signUpAccount, verifyPhoneCode, type AccountRole, type UserProfile } from './lib/auth'

type Role = AccountRole
type Copy = { [key: string]: string }

export default function Welcome({ onEnter }: { onEnter: (profile?: UserProfile) => void | Promise<void> }) {
  const { lang } = useT()
  const nav = useNavigate()
  const [page, setPage] = useState<'splash' | 'home' | 'auth'>('splash')
  const [mode, setMode] = useState<'signup' | 'login'>('signup')
  const [role, setRole] = useState<Role>('citizen')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [passwordValue, setPasswordValue] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [otp, setOtp] = useState('')
  const [otpStage, setOtpStage] = useState(false)
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [busy, setBusy] = useState(false)
  // The new Hindi and Marathi demo labels are pending native-speaker review.
  const copy: Record<'en' | 'hi' | 'mr', Copy> = {
    en: { eyebrow: 'LEGAL HELP, IN EVERY VOICE', title: 'Your voice deserves to be heard.', body: 'Understand your next step, in the language you feel at home in.', start: 'Get started', tryCitizen: 'Try citizen demo', tryAdvocate: 'Try advocate demo', login: 'Log in', citizen: 'I need legal help', lawyer: 'I’m a lawyer', trust: 'Prototype on this device', trustBody: 'Demo details stay in this browser. They are not encrypted or protected by a cloud account.', step1: 'Tell your story', step2: 'Get it in plain language', step3: 'Connect with a lawyer', authTitle: mode === 'signup' ? 'Create your account' : 'Welcome back', authBody: 'Choose how you’ll use VakilVaani.', name: 'Full name', phone: 'Mobile number', password: 'Password', continue: mode === 'signup' ? 'Create account' : 'Continue', switch: mode === 'signup' ? 'Already have an account? Log in' : 'New to VakilVaani? Create an account', demo: 'Demo only · Password is not checked or stored', connected: 'Supabase account service connected', citizenRole: 'Citizen', lawyerRole: 'Lawyer', back: 'Back to home', brandLine: 'Legal support, made human.', invalid: 'Enter your name and a valid 10-digit mobile number.', otpTitle: 'Verify your mobile number', otpHelp: 'Enter the SMS code sent to your +91 number.', otpCode: '6-digit SMS code', verify: 'Verify and continue', authFailed: 'Sign-in could not be completed. Check your details and try again.', setupNeeded: 'Phone sign-in is not enabled for this Supabase project yet.', smsSent: 'A verification code was sent by SMS.', advocatePending: 'Advocate access is pending manual verification. You can sign in after an administrator verifies your Bar registration.', suspended: 'This account cannot access the app. Contact the administrator.' },
    hi: { eyebrow: 'हर आवाज़ में कानूनी मदद', title: 'आपकी बात सुनी जानी चाहिए।', body: 'अगला कदम समझें, अपनी सहज भाषा में।', start: 'शुरू करें', tryCitizen: 'नागरिक डेमो आज़माएँ', tryAdvocate: 'वकील डेमो आज़माएँ', login: 'लॉग इन', citizen: 'मुझे कानूनी मदद चाहिए', lawyer: 'मैं वकील हूँ', trust: 'इस डिवाइस पर प्रोटोटाइप', trustBody: 'डेमो की जानकारी इसी ब्राउज़र में रहती है। यह एन्क्रिप्टेड नहीं है और क्लाउड खाते से सुरक्षित नहीं है।', step1: 'अपनी बात बताइए', step2: 'आसान भाषा में समझें', step3: 'वकील से जुड़ें', authTitle: mode === 'signup' ? 'खाता बनाएँ' : 'वापस स्वागत है', authBody: 'VakilVaani का उपयोग चुनें।', name: 'पूरा नाम', phone: 'मोबाइल नंबर', password: 'पासवर्ड', continue: mode === 'signup' ? 'खाता बनाएँ' : 'आगे बढ़ें', switch: mode === 'signup' ? 'पहले से खाता है? लॉग इन करें' : 'नए हैं? खाता बनाएँ', demo: 'डेमो · पासवर्ड की जाँच या संग्रह नहीं होता', connected: 'Supabase खाता सेवा जुड़ी है', citizenRole: 'नागरिक', lawyerRole: 'वकील', back: 'मुख्य पेज पर जाएँ', brandLine: 'कानूनी मदद, इंसानियत के साथ।', invalid: 'अपना नाम और सही 10 अंकों का मोबाइल नंबर दर्ज करें।', otpTitle: 'मोबाइल नंबर सत्यापित करें', otpHelp: 'अपने +91 नंबर पर आए SMS कोड को दर्ज करें।', otpCode: '6 अंकों का SMS कोड', verify: 'सत्यापित करके आगे बढ़ें', authFailed: 'लॉग इन नहीं हो सका। जानकारी जाँचकर फिर कोशिश करें।', setupNeeded: 'इस Supabase प्रोजेक्ट में फ़ोन लॉग इन अभी चालू नहीं है।', smsSent: 'SMS से सत्यापन कोड भेजा गया है।', advocatePending: 'वकील की पहुँच मैन्युअल जाँच के बाद मिलेगी। बार पंजीकरण सत्यापित होने पर लॉग इन करें।', suspended: 'यह खाता ऐप का उपयोग नहीं कर सकता। व्यवस्थापक से संपर्क करें।' },
    mr: { eyebrow: 'प्रत्येक आवाजेत कायदेशीर मदत', title: 'तुमचा आवाज ऐकला जायला हवा.', body: 'तुमच्या भाषेत पुढचे पाऊल समजून घ्या.', start: 'सुरू करा', tryCitizen: 'नागरिक डेमो वापरा', tryAdvocate: 'वकील डेमो वापरा', login: 'लॉग इन', citizen: 'मला कायदेशीर मदत हवी', lawyer: 'मी वकील आहे', trust: 'या उपकरणावरील प्रोटोटाइप', trustBody: 'डेमोची माहिती या ब्राउझरमध्ये राहते. ती एन्क्रिप्ट केलेली नाही किंवा क्लाउड खात्याने सुरक्षित केलेली नाही.', step1: 'तुमची बाजू सांगा', step2: 'सोप्या भाषेत समजून घ्या', step3: 'वकिलांशी संपर्क करा', authTitle: mode === 'signup' ? 'खाते तयार करा' : 'पुन्हा स्वागत आहे', authBody: 'VakilVaani कसे वापराल ते निवडा.', name: 'पूर्ण नाव', phone: 'मोबाईल क्रमांक', password: 'पासवर्ड', continue: mode === 'signup' ? 'खाते तयार करा' : 'पुढे जा', switch: mode === 'signup' ? 'आधीच खाते आहे? लॉग इन करा' : 'नवीन आहात? खाते तयार करा', demo: 'डेमो · पासवर्ड तपासला किंवा साठवला जात नाही', connected: 'Supabase खाते सेवा जोडलेली आहे', citizenRole: 'नागरिक', lawyerRole: 'वकील', back: 'मुख्य पानावर जा', brandLine: 'कायदेशीर मदत, माणुसकीने.', invalid: 'तुमचे नाव आणि योग्य १० अंकी मोबाईल क्रमांक भरा.', otpTitle: 'मोबाईल क्रमांक पडताळा', otpHelp: '+91 क्रमांकावर SMS ने आलेला कोड भरा.', otpCode: '६ अंकी SMS कोड', verify: 'पडताळून पुढे जा', authFailed: 'लॉग इन झाले नाही. माहिती तपासून पुन्हा प्रयत्न करा.', setupNeeded: 'या Supabase प्रकल्पात फोन लॉग इन अजून सुरू केलेले नाही.', smsSent: 'SMS ने पडताळणी कोड पाठवला आहे.', advocatePending: 'वकिलांचा प्रवेश मॅन्युअल पडताळणीनंतर मिळेल. बार नोंदणीची खात्री झाल्यावर लॉग इन करा.', suspended: 'या खात्याला ॲप वापरता येणार नाही. प्रशासकाशी संपर्क करा.' },
  }
  const t = copy[lang]
  const showDemoEntry = !authConfigured && demoModeAllowed
  const enterDemo = async (nextRole: Role) => {
    try { localStorage.setItem('vakilvaani:session', JSON.stringify({ name: '', role: nextRole, backend: false, demo: true })) } catch { /* demo can still run for this session */ }
    await onEnter()
    nav(nextRole === 'advocate' ? '/advocate' : '/citizen')
  }
  const recovery = {
    en: { title: 'Reset your password', help: 'We’ll text a code to your +91 number. Then choose a new password.', send: 'Send recovery code', newPassword: 'New password', sent: 'If this number has an account, a recovery code was sent by SMS.', back: 'Back to login' },
    hi: { title: 'पासवर्ड बदलें', help: 'आपके +91 नंबर पर कोड भेजेंगे। फिर नया पासवर्ड चुनें।', send: 'कोड भेजें', newPassword: 'नया पासवर्ड', sent: 'अगर इस नंबर पर खाता है, तो SMS से कोड भेजा गया है।', back: 'लॉग इन पर लौटें' },
    mr: { title: 'पासवर्ड बदला', help: '+91 क्रमांकावर कोड पाठवू. त्यानंतर नवीन पासवर्ड निवडा.', send: 'कोड पाठवा', newPassword: 'नवीन पासवर्ड', sent: 'या क्रमांकावर खाते असल्यास SMS ने कोड पाठवला आहे.', back: 'लॉग इनकडे परत जा' },
  }[lang]
  const enterProfile = async (profile: UserProfile) => {
    if (profile.verification_status === 'suspended') { setError(t.suspended); await signOutAccount(); return }
    if (profile.requested_role === 'advocate' && profile.role !== 'advocate') { setError(t.advocatePending); await signOutAccount(); return }
    if (!isApprovedProfile(profile)) { setError(t.authFailed); await signOutAccount(); return }
    await onEnter(profile)
    nav(profile.role === 'advocate' ? '/advocate' : '/citizen')
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!phone || phone.length !== 10 || (!otpStage && mode === 'signup' && !name.trim()) || (recoveryMode && otpStage && passwordValue.length < 8)) { setError(t.invalid); return }
    setBusy(true)
    try {
      if (authConfigured) {
        if (otpStage) {
          if (!/^\d{6}$/.test(otp.trim())) { setError(t.invalid); return }
          const profile = await verifyPhoneCode(phone, otp)
          if (recoveryMode) await setRecoveredPassword(passwordValue)
          await enterProfile(profile)
        } else if (recoveryMode) {
          await requestPasswordRecovery(phone)
          setOtpStage(true)
          setNotice(recovery.sent)
          return
        } else if (mode === 'signup') {
          const result = await signUpAccount({ name, phone, password: passwordValue, role })
          if (result.needsPhoneVerification) { setOtpStage(true); setNotice(t.smsSent); return }
          await enterProfile(await getMyProfile())
        } else {
          await enterProfile(await signInAccount(phone, passwordValue))
        }
      } else {
        setState((s) => ({ ...s, citizenName: role === 'citizen' ? name.trim() : s.citizenName }))
        try { localStorage.setItem('vakilvaani:session', JSON.stringify({ name: name.trim(), role, backend: false })) } catch { /* in-memory demo */ }
        await onEnter()
        nav(role === 'advocate' ? '/advocate' : '/citizen')
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : ''
      if (authConfigured) await signOutAccount().catch(() => {})
      setError(/phone provider|sms provider|phone signups are disabled/i.test(message) ? t.setupNeeded : t.authFailed)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (page !== 'splash') return
    const timer = window.setTimeout(() => setPage('home'), 2650)
    return () => window.clearTimeout(timer)
  }, [page])

  if (page === 'splash') return <div className="splash-screen"><div className="splash-orbit orbit-one"/><div className="splash-orbit orbit-two"/><div className="splash-brandmark"><span>व</span><i>✦</i></div><div className="splash-name">Vakil<span>Vaani</span></div><p>{t.brandLine}</p><div className="splash-loader"><i/></div></div>

  if (page === 'auth') return (
    <div className="welcome-shell">
      <header className="welcome-nav">
        <button className="welcome-brand" onClick={() => { setOtpStage(false); setRecoveryMode(false); setPage('home') }}><span className="welcome-mark">व</span><span>VakilVaani<small>{t.brandLine}</small></span></button>
        <div className="welcome-nav-right"><LangSwitch lang={lang} /></div>
      </header>
      <main className="auth-main">
        <button className="auth-back" onClick={() => { setOtpStage(false); setRecoveryMode(false); setPage('home') }}>← {t.back}</button>
        <section className="auth-card">
          <div className="auth-aside">
            <span className="auth-brandmark">व</span><p>VakilVaani</p><h2>{t.title}</h2>
            <div className="auth-quote">“{t.body}”</div><span className="auth-aside-foot">✦ &nbsp; {t.eyebrow}</span>
          </div>
          <div className="auth-form-wrap">
            <div className="auth-mobile-brand">व <b>VakilVaani</b></div>
            <div className="auth-step">{otpStage ? (recoveryMode ? recovery.title : t.otpTitle) : recoveryMode ? recovery.title : 'ACCOUNT'} <span>{otpStage ? '02 / 02' : '01 / 02'}</span></div>
            <h1>{otpStage ? (recoveryMode ? recovery.title : t.otpTitle) : recoveryMode ? recovery.title : t.authTitle}</h1>
            <p>{otpStage ? (recoveryMode ? recovery.help : t.otpHelp) : recoveryMode ? recovery.help : t.authBody}</p>
            {!otpStage && !recoveryMode && (mode === 'signup' || !authConfigured) && (
              <div className="role-select">
                <button type="button" className={role === 'citizen' ? 'active' : ''} onClick={() => setRole('citizen')}><span>⌂</span><b>{t.citizenRole}</b></button>
                <button type="button" className={role === 'advocate' ? 'active' : ''} onClick={() => setRole('advocate')}><span>⚖</span><b>{t.lawyerRole}</b></button>
              </div>
            )}
            <form onSubmit={submit}>
              {!otpStage && !recoveryMode && mode === 'signup' && <label>{t.name}<input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ananya Sharma" /></label>}
              <label>{t.phone}<div className="phone-input"><span>🇮🇳 +91</span><input required inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} readOnly={otpStage} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="98765 43210" /></div></label>
              {otpStage && <label>{t.otpCode}<input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
              {recoveryMode && otpStage && <label>{recovery.newPassword}<input required type="password" minLength={8} autoComplete="new-password" value={passwordValue} onChange={(e) => setPasswordValue(e.target.value)} placeholder="••••••••" /></label>}
              {!otpStage && !recoveryMode && <label>{t.password}<input required={authConfigured} type="password" minLength={authConfigured ? 8 : 0} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={passwordValue} onChange={(e) => setPasswordValue(e.target.value)} placeholder="••••••••" /></label>}
              {error && <div className="auth-error" role="alert">{error}</div>}
              {notice && <p className="ok-text" role="status">{notice}</p>}
              <button className="auth-submit" type="submit" disabled={busy}>{busy ? '…' : otpStage ? t.verify : recoveryMode ? recovery.send : t.continue}<span>→</span></button>
            </form>
            {!otpStage && mode === 'login' && authConfigured && !recoveryMode && <button className="auth-switch" onClick={() => { setRecoveryMode(true); setError(''); setNotice(''); setPasswordValue('') }}>{recovery.title}?</button>}
            {recoveryMode && <button className="auth-switch" onClick={() => { setRecoveryMode(false); setOtpStage(false); setError(''); setNotice(''); setOtp(''); setPasswordValue('') }}>{recovery.back}</button>}
            {!otpStage && !recoveryMode && <button className="auth-switch" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setRecoveryMode(false); setError(''); setNotice(''); setPasswordValue('') }}>{t.switch}</button>}
            <div className="auth-demo">♧ &nbsp; {authConfigured ? t.connected : t.demo}</div>
          </div>
        </section>
      </main>
    </div>
  )

  return <div className="welcome-shell"><header className="welcome-nav"><button className="welcome-brand" onClick={() => setPage('home')}><span className="welcome-mark">व</span><span>VakilVaani<small>{t.brandLine}</small></span></button><div className="welcome-nav-right"><LangSwitch lang={lang}/><button className="welcome-login" onClick={() => { setMode('login'); setPage('auth') }}>{t.login}</button></div></header><main className="welcome-main"><section className="welcome-hero"><div className="welcome-copy"><div className="welcome-eyebrow"><span/> {t.eyebrow}</div><h1>{t.title}</h1><p className="welcome-description">{t.body}</p>{showDemoEntry ? <div className="welcome-actions welcome-demo-actions"><button className="welcome-primary" onClick={() => void enterDemo('citizen')}>{t.tryCitizen}<span>↗</span></button><button className="welcome-secondary" onClick={() => void enterDemo('advocate')}>{t.tryAdvocate}</button></div> : <div className="welcome-actions"><button className="welcome-primary" onClick={() => { setMode('signup'); setRole('citizen'); setPage('auth') }}>{t.start}<span>↗</span></button><button className="welcome-secondary" onClick={() => { setMode('login'); setPage('auth') }}>{t.login}</button></div>}<div className="welcome-social-proof"><div className="proof-avatars"><i>न</i><i>अ</i><i>व</i></div><span><b>Made for every voice</b><br/>English · हिंदी · मराठी</span></div></div><div className="welcome-art" aria-hidden="true"><div className="art-glow"/><div className="art-orbit orbit-a"/><div className="art-orbit orbit-b"/><div className="art-card card-back"><span>आपकी बात</span><b>समझी गई।</b><small>✦ in your language</small></div><div className="art-figure"><div className="figure-halo"/><div className="figure-head"/><div className="figure-body"/><div className="figure-book">⚖</div></div><div className="art-card card-front"><span className="card-mini-icon">◉</span><div><b>Clear next steps</b><small>One conversation at a time</small></div><span className="card-check">✓</span></div><span className="sparkle sparkle-one">✦</span><span className="sparkle sparkle-two">✧</span></div></section><section className="welcome-bottom"><div className="welcome-steps"><div><span className="step-icon">◉</span><span><b>{t.step1}</b><small>Speak or type, at your pace</small></span></div><span className="step-arrow">→</span><div><span className="step-icon">✦</span><span><b>{t.step2}</b><small>Simple, clear and in your language</small></span></div><span className="step-arrow">→</span><div><span className="step-icon">↗</span><span><b>{t.step3}</b><small>Share your brief when you’re ready</small></span></div></div><div className="welcome-trust"><span>♧</span><div><b>{t.trust}</b><small>{t.trustBody}</small></div></div></section><div className="welcome-role-strip"><button onClick={() => { setRole('citizen'); setMode('signup'); setPage('auth') }}><span>⌂</span>{t.citizen}<i>↗</i></button><button onClick={() => { setRole('advocate'); setMode('signup'); setPage('auth') }}><span>⚖</span>{t.lawyer}<i>↗</i></button></div></main></div>
}

function LangSwitch({ lang }: { lang: 'en' | 'hi' | 'mr' }) {
  const options = [['mr', 'मराठी'], ['hi', 'हिंदी'], ['en', 'English']] as const
  return <div className="welcome-langs">{options.map(([code, label]) => <button key={code} className={lang === code ? 'selected' : ''} onClick={() => setState((s) => ({ ...s, lang: code }))}>{label}</button>)}</div>
}
